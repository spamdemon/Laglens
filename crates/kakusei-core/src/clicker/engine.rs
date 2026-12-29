//! Runs the clicker and plays recordings on a thread of their own, against an
//! [`Input`]: the real mouse and keyboard on Windows, a pretend one in tests.
//!
//! Whatever runs stops at once on Stop (button or hotkey), and when the mouse
//! is flung into the top-left corner of the screen. Anything a recording held
//! down (a key, a button) is let go when it ends, however it ends.

use std::cell::Cell;
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;

use super::awake::{self, Act, Nudge, Watch, Win};
use super::spin::{self, Eyes};
use super::{click_key, fit, Button, Hotkeys, Macro, Point, Press, Rect, Settings, Step, Summary, Taken};

/// One thing to send to Windows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Out {
    Move(Point),
    Button { b: Button, down: bool },
    Scroll { d: i32, h: bool },
    Key { vk: u16, scan: u16, ext: bool, down: bool },
}

impl Out {
    /// Presses something (a button, a key, the wheel), rather than only moving or letting go.
    pub fn presses(&self) -> bool {
        matches!(self, Out::Button { down: true, .. } | Out::Key { down: true, .. } | Out::Scroll { .. })
    }
}

pub trait Input: Send + Sync {
    /// Sends these together. Ok(false) when they weren't sent because they'd
    /// have pressed something in one of Kakusei's own windows.
    fn send(&self, out: &[Out]) -> Result<bool, String>;
    fn cursor(&self) -> Point;
    fn screen(&self) -> Rect;
    /// Windows won't let Kakusei press into the window at this spot (or, None,
    /// the one in front): it runs as administrator and Kakusei doesn't. Only a
    /// sure answer is true; when Windows doesn't say, it's false.
    fn barred(&self, _at: Option<Point>) -> bool {
        false
    }
}

/// The PC's mouse, keyboard, screen, hotkeys and recording hooks.
pub trait Platform: Input + Eyes {
    fn works(&self) -> bool;
    fn record_start(&self) -> Result<(), String>;
    /// Stops recording: what was recorded, whether it filled up, and the window
    /// the first press went into.
    fn record_stop(&self) -> Taken;
    fn recorded(&self) -> usize;
    /// Uses these hotkeys (or none) in place of any before. Returns the ones
    /// another app already has.
    fn hotkeys(&self, keys: Option<&Hotkeys>) -> Vec<String>;
    /// Roblox's windows open now.
    fn roblox(&self) -> Vec<Win>;
    /// How long since the user last touched the mouse or keyboard, anywhere.
    fn idle_ms(&self) -> u64;
    /// Gives a Roblox window a tiny input; `switch`: it's behind, so bring it
    /// forward first and put the user's window back after.
    fn nudge(&self, id: isize, how: Nudge, switch: bool) -> Result<(), String>;
    /// Keeps the PC from sleeping, or lets it again.
    fn no_sleep(&self, on: bool);
    /// A window of this app (by its file name) open now: its id and where its
    /// inside is. The one in front if it's in front, else the biggest.
    fn window_of(&self, _app: &str) -> Option<(isize, Rect)> {
        None
    }
    /// Brings a window to the front (restoring it if it's minimized).
    fn to_front(&self, _id: isize) -> bool {
        false
    }
    /// One of Kakusei's own windows is at this spot.
    fn ours_at(&self, _p: Point) -> bool {
        false
    }
}

pub trait Clock: Send + Sync {
    /// Milliseconds from some start.
    fn now(&self) -> u64;
    fn sleep(&self, ms: u64);
}

pub struct RealClock(Instant);

impl Clock for RealClock {
    fn now(&self) -> u64 {
        self.0.elapsed().as_millis() as u64
    }
    fn sleep(&self, ms: u64) {
        std::thread::sleep(Duration::from_millis(ms))
    }
}

/// How a run ended.
#[derive(Debug, PartialEq, Eq)]
pub enum End {
    Done,
    Stopped,
    Corner,
    Failed(String),
}

/// Waits are cut into slices this long, to see Stop and the corner quickly.
pub const SLICE_MS: u64 = 15;
/// How often the clicker looks again whether Windows bars it from the window.
pub const BAR_CHECK_MS: u64 = 2000;
/// How often a run tells the page how it's going.
pub const TELL_MS: u64 = 500;
/// The clicks a second are counted over this long.
pub const PACE_MS: u64 = 2000;
/// A colour wait looks this often.
pub const LOOK_EVERY_MS: u64 = 50;

/// What Windows does to a window run as administrator.
pub const BARRED: &str = "That window runs as administrator, and Windows doesn't let other apps click or type into one. Start the game normally (not as administrator), or start Kakusei as administrator too.";

/// How fast the clicker really goes.
#[derive(Default)]
pub struct Pace {
    pub clicks: AtomicU64,
    /// (when, clicks so far) over the last [`PACE_MS`].
    seen: Mutex<VecDeque<(u64, u64)>>,
    first: AtomicU64,
    last: AtomicU64,
    /// It stopped because its time was up.
    pub timed_out: AtomicBool,
}

impl Pace {
    /// One more click, sent now.
    pub fn count(&self, now: u64) {
        let n = self.clicks.fetch_add(1, Ordering::SeqCst) + 1;
        if n == 1 {
            self.first.store(now, Ordering::SeqCst);
        }
        self.last.store(now, Ordering::SeqCst);
        let mut seen = self.seen.lock().unwrap_or_else(|p| p.into_inner());
        seen.push_back((now, n));
        while seen.front().is_some_and(|(t, _)| *t + PACE_MS < now) {
            seen.pop_front();
        }
    }

    /// Clicks a second over the last two seconds, measured; None until it's
    /// clicked twice in them.
    pub fn per_sec(&self, now: u64) -> Option<f64> {
        let seen = self.seen.lock().unwrap_or_else(|p| p.into_inner());
        let recent: Vec<&(u64, u64)> = seen.iter().filter(|(t, _)| *t + PACE_MS >= now).collect();
        let (a, b) = (recent.first()?, recent.last()?);
        (b.0 > a.0).then(|| (b.1 - a.1) as f64 * 1000.0 / (b.0 - a.0) as f64)
    }

    /// Clicks a second over the whole run.
    pub fn average(&self) -> Option<f64> {
        let (n, a, b) = (self.clicks.load(Ordering::SeqCst), self.first.load(Ordering::SeqCst), self.last.load(Ordering::SeqCst));
        (n >= 2 && b > a).then(|| (n - 1) as f64 * 1000.0 / (b - a) as f64)
    }
}

/// The top-left corner of the whole desktop or of the main screen.
pub fn is_corner(p: Point, screen: Rect) -> bool {
    (p.x <= screen.x + 1 && p.y <= screen.y + 1) || ((0..=1).contains(&p.x) && (0..=1).contains(&p.y))
}

/// Keeps a spot on the desktop.
pub fn clamp(p: Point, r: Rect) -> Point {
    Point { x: p.x.clamp(r.x, r.x + r.w - 1), y: p.y.clamp(r.y, r.y + r.h - 1) }
}

/// The wait between clicks, give or take up to `jitter`, from a random number.
pub fn jittered(interval: u64, jitter: u64, r: u64) -> u64 {
    if jitter == 0 {
        return interval;
    }
    (interval + r % (jitter * 2 + 1)).saturating_sub(jitter)
}

/// A recorded wait at a play speed.
pub fn scaled(wait: u32, speed: f64) -> u64 {
    (wait as f64 / speed).round() as u64
}

/// One run of the clicker or of a recording.
pub struct Run<'a> {
    input: &'a dyn Input,
    clock: &'a dyn Clock,
    stop: &'a AtomicBool,
    skipped: &'a AtomicU64,
    corner: bool,
    screen: Rect,
    /// Where this run last put the mouse: the corner there isn't the user's.
    last: Cell<Option<Point>>,
    /// Looked at before every click: an Err stops the run instead (auto-spin
    /// never clicks a buy button).
    guard: Option<&'a dyn Fn(Point) -> Result<(), String>>,
    /// The screen, for a recording's colour waits.
    eyes: Option<&'a dyn Eyes>,
}

macro_rules! tri {
    ($e:expr) => {
        match $e {
            Ok(v) => v,
            Err(end) => return end,
        }
    };
}

impl<'a> Run<'a> {
    pub fn new(input: &'a dyn Input, clock: &'a dyn Clock, stop: &'a AtomicBool, skipped: &'a AtomicU64, corner: bool) -> Self {
        Run { input, clock, stop, skipped, corner, screen: input.screen(), last: Cell::new(None), guard: None, eyes: None }
    }

    /// Lets the run look at the screen (a recording's colour waits).
    pub fn seeing(mut self, eyes: &'a dyn Eyes) -> Self {
        self.eyes = Some(eyes);
        self
    }

    pub fn now(&self) -> u64 {
        self.clock.now()
    }

    /// Looks at every spot before clicking it.
    pub fn guarded(mut self, guard: &'a dyn Fn(Point) -> Result<(), String>) -> Self {
        self.guard = Some(guard);
        self
    }

    pub fn screen(&self) -> Rect {
        self.screen
    }

    fn cornered(&self) -> bool {
        if !self.corner {
            return false;
        }
        let p = self.input.cursor();
        if self.last.get().is_some_and(|l| (l.x - p.x).abs() <= 3 && (l.y - p.y).abs() <= 3) {
            return false;
        }
        is_corner(p, self.screen)
    }

    /// Waits, watching for Stop and the corner.
    pub fn wait(&self, ms: u64) -> Result<(), End> {
        let until = self.clock.now().saturating_add(ms);
        loop {
            if self.stop.load(Ordering::SeqCst) {
                return Err(End::Stopped);
            }
            if self.cornered() {
                return Err(End::Corner);
            }
            let now = self.clock.now();
            if now >= until {
                return Ok(());
            }
            self.clock.sleep((until - now).min(SLICE_MS));
        }
    }

    /// Sends, remembering where the mouse was put. Ok(false): not sent (over Kakusei).
    pub(crate) fn send(&self, out: &[Out]) -> Result<bool, End> {
        if let Some(guard) = self.guard {
            if out.iter().any(|o| matches!(o, Out::Button { down: true, .. })) {
                let at = out.iter().rev().find_map(|o| if let Out::Move(p) = o { Some(*p) } else { None }).unwrap_or_else(|| self.input.cursor());
                guard(at).map_err(End::Failed)?;
            }
        }
        let sent = self.input.send(out).map_err(End::Failed)?;
        if sent {
            if let Some(p) = out.iter().rev().find_map(|o| if let Out::Move(p) = o { Some(*p) } else { None }) {
                self.last.set(Some(p));
            }
        } else {
            self.skipped.fetch_add(1, Ordering::SeqCst);
        }
        Ok(sent)
    }
}

/// Where the clicker clicks next: a spot (None: the mouse), the button, and
/// the wait after.
#[derive(Clone, Copy, Debug)]
struct Target {
    at: Option<Point>,
    b: Button,
    wait: u64,
}

fn targets(s: &Settings) -> Vec<Target> {
    if s.press == Press::Button && s.in_turn && !s.spots.is_empty() {
        s.spots.iter().map(|p| Target { at: Some(p.point()), b: p.button, wait: p.wait_ms.unwrap_or(s.interval_ms) }).collect()
    } else {
        vec![Target { at: if s.press == Press::Key { None } else { s.at }, b: s.button, wait: s.interval_ms }]
    }
}

/// What one press sends: down, then up.
fn press_of(s: &Settings, b: Button) -> (Out, Out) {
    match (s.press, click_key(&s.key)) {
        (Press::Key, Some((vk, scan, ext))) => (Out::Key { vk, scan, ext, down: true }, Out::Key { vk, scan, ext, down: false }),
        _ => (Out::Button { b, down: true }, Out::Button { b, down: false }),
    }
}

/// Clicks as the settings say until done, stopped or failed. `pace` counts
/// the clicks that were sent (a double click is one) and how fast they went.
///
/// Each click has its time on the clock, counted from the start, so the time
/// it takes to send a click or hold it doesn't add up: 10 a second is 10 a
/// second. If Windows or the game falls behind by more than a whole wait, it
/// picks up from now rather than rushing to catch up.
pub fn run_clicker(s: &Settings, run: &Run, pace: &Pace, rand: &mut dyn FnMut() -> u64, tick: &dyn Fn()) -> End {
    let start = run.now();
    let until = (s.for_s > 0).then(|| start + s.for_s * 1000);
    let to = targets(s);
    let key = s.press == Press::Key;
    let barred = |at: Option<Point>| run.input.barred(if key { None } else { Some(at.unwrap_or_else(|| run.input.cursor())) });
    if s.hold_down {
        return hold(s, run, pace, to[0], until, &barred);
    }
    let presses: u64 = if s.double { 2 } else { 1 };
    let mut next = start;
    let mut told = start;
    let mut checked: Option<u64> = None;
    let (mut i, mut rounds) = (0usize, 0u64);
    loop {
        if let Some(u) = until {
            if next >= u {
                tri!(run.wait(u.saturating_sub(run.now())));
                pace.timed_out.store(true, Ordering::SeqCst);
                return End::Done;
            }
        }
        tri!(run.wait(next.saturating_sub(run.now())));
        let t = to[i];
        let at = t.at.map(|p| clamp(p, run.screen));
        let now = run.now();
        if checked.is_none_or(|c| now >= c + BAR_CHECK_MS) {
            checked = Some(now);
            if barred(at) {
                return End::Failed(BARRED.into());
            }
        }
        let was = (s.mouse_back && at.is_some()).then(|| run.input.cursor());
        let (down, up) = press_of(s, t.b);
        let mut out = Vec::with_capacity(5);
        if let Some(p) = at {
            out.push(Out::Move(p));
        }
        let sent = if s.hold_ms == 0 {
            for _ in 0..presses {
                out.extend([down, up]);
            }
            tri!(run.send(&out))
        } else {
            let mut sent = true;
            for _ in 0..presses {
                out.push(down);
                if !tri!(run.send(&out)) {
                    sent = false;
                    break;
                }
                out.clear();
                let held = run.wait(s.hold_ms);
                // Always let go, even when stopped while holding.
                tri!(run.send(&[up]));
                tri!(held);
            }
            sent
        };
        if let Some(p) = was {
            tri!(run.send(&[Out::Move(p)]));
        }
        if sent {
            pace.count(run.now());
        }
        i = (i + 1) % to.len();
        if i == 0 {
            rounds += 1;
        }
        if s.times > 0 && rounds >= s.times as u64 {
            return End::Done;
        }
        next += jittered(t.wait, s.jitter_ms, rand());
        let now = run.now();
        if now > next.saturating_add(t.wait) {
            next = now;
        }
        if now >= told + TELL_MS {
            told = now;
            tick();
        }
    }
}

/// Holds the button (at its spot) or the key down until stopped or out of
/// time, then lets go.
fn hold(s: &Settings, run: &Run, pace: &Pace, t: Target, until: Option<u64>, barred: &dyn Fn(Option<Point>) -> bool) -> End {
    tri!(run.wait(0));
    let at = t.at.map(|p| clamp(p, run.screen));
    if barred(at) {
        return End::Failed(BARRED.into());
    }
    let (down, up) = press_of(s, t.b);
    let mut out: Vec<Out> = at.map(Out::Move).into_iter().collect();
    out.push(down);
    if !tri!(run.send(&out)) {
        return End::Failed("It would have held it down in Kakusei's own window: bring up your game first.".into());
    }
    pace.count(run.now());
    let held = match until {
        Some(u) => run.wait(u.saturating_sub(run.now())),
        None => loop {
            if let Err(e) = run.wait(60_000) {
                break Err(e);
            }
        },
    };
    // Always let go, however it ended.
    let _ = run.input.send(&[up]);
    match held {
        Ok(()) => {
            pace.timed_out.store(true, Ordering::SeqCst);
            End::Done
        }
        Err(e) => e,
    }
}

/// How a recording plays.
#[derive(Clone, Copy, Debug)]
pub struct Playback {
    pub speed: f64,
    /// How many times; 0: until stopped.
    pub loops: u32,
    /// Every press lasts at least this long.
    pub press_min_ms: u64,
    /// Its spots, made on `from`, go to the same place on `to`: the desktop it
    /// was recorded on and this one, or the window it was recorded in, then and now.
    pub from: Rect,
    pub to: Rect,
}

impl Playback {
    /// Played on this desktop, as recorded or fitted to its size.
    pub fn on(m: &Macro, screen: Rect, speed: f64, loops: u32) -> Self {
        Playback { speed, loops, press_min_ms: 0, from: m.screen, to: screen }
    }
}

/// Plays a recording as `p` says. `step` and `done` show how far it is.
pub fn run_play(m: &Macro, p: &Playback, run: &Run, step: &AtomicU64, done: &AtomicU64) -> End {
    let mut buttons: Vec<(Button, u64)> = vec![];
    let mut keys: Vec<((u16, u16, bool), u64)> = vec![];
    let end = play(m, p, run, step, done, &mut buttons, &mut keys);
    let mut out: Vec<Out> = buttons.into_iter().map(|(b, _)| Out::Button { b, down: false }).collect();
    out.extend(keys.into_iter().map(|((vk, scan, ext), _)| Out::Key { vk, scan, ext, down: false }));
    if !out.is_empty() {
        let _ = run.input.send(&out);
    }
    end
}

type Held<K> = Vec<(K, u64)>;

#[allow(clippy::too_many_arguments)]
fn play(m: &Macro, p: &Playback, run: &Run, step: &AtomicU64, done: &AtomicU64, buttons: &mut Held<Button>, keys: &mut Held<(u16, u16, bool)>) -> End {
    let spot = |x: i32, y: i32| clamp(fit(Point { x, y }, p.from, p.to), run.screen);
    // A press let go too soon is held until it has lasted `press_min_ms`.
    let last_out = |since: u64| -> Result<(), End> {
        let held = run.now().saturating_sub(since);
        if p.press_min_ms > held {
            run.wait(p.press_min_ms - held)?;
        }
        Ok(())
    };
    let mut n: u32 = 0;
    loop {
        if p.loops > 0 && n >= p.loops {
            return End::Done;
        }
        for (i, s) in m.steps.iter().enumerate() {
            step.store(i as u64, Ordering::SeqCst);
            tri!(run.wait(scaled(s.wait(), p.speed)));
            match s {
                Step::Move { x, y, .. } => {
                    tri!(run.send(&[Out::Move(spot(*x, *y))]));
                }
                Step::Down { b, x, y, .. } => {
                    if tri!(run.send(&[Out::Move(spot(*x, *y)), Out::Button { b: *b, down: true }])) && !buttons.iter().any(|(h, _)| h == b) {
                        buttons.push((*b, run.now()));
                    }
                }
                // Only what this run pressed is let go.
                Step::Up { b, x, y, .. } => {
                    if let Some(&(_, since)) = buttons.iter().find(|(h, _)| h == b) {
                        tri!(last_out(since));
                        tri!(run.send(&[Out::Move(spot(*x, *y)), Out::Button { b: *b, down: false }]));
                        buttons.retain(|(h, _)| h != b);
                    }
                }
                Step::Scroll { d, h, .. } => {
                    tri!(run.send(&[Out::Scroll { d: *d, h: *h }]));
                }
                Step::Key { vk, scan, ext, down, .. } => {
                    let k = (*vk, *scan, *ext);
                    if *down {
                        if tri!(run.send(&[Out::Key { vk: *vk, scan: *scan, ext: *ext, down: true }])) && !keys.iter().any(|(h, _)| *h == k) {
                            keys.push((k, run.now()));
                        }
                    } else if let Some(&(_, since)) = keys.iter().find(|(h, _)| *h == k) {
                        tri!(last_out(since));
                        tri!(run.send(&[Out::Key { vk: *vk, scan: *scan, ext: *ext, down: false }]));
                        keys.retain(|(h, _)| *h != k);
                    }
                }
                Step::Look { x, y, rgb, gone, max, go, .. } => {
                    tri!(look(run, spot(*x, *y), *rgb, *gone, *max, *go, i + 1));
                }
            }
        }
        n += 1;
        done.store(n as u64, Ordering::SeqCst);
    }
}

/// A colour wait: looks at the spot until it shows the colour (or, `gone`, no
/// longer does), for at most `max` ms of real time (play speed doesn't change it).
#[allow(clippy::too_many_arguments)]
fn look(run: &Run, at: Point, rgb: spin::Rgb, gone: bool, max: u32, go: bool, n: usize) -> Result<(), End> {
    let eyes = run.eyes.ok_or_else(|| End::Failed("This recording waits for a colour, which needs a look at the screen.".into()))?;
    let r = run.screen;
    let x = (at.x - 1).clamp(r.x, (r.x + r.w - 3).max(r.x));
    let y = (at.y - 1).clamp(r.y, (r.y + r.h - 3).max(r.y));
    let area = Rect { x, y, w: 3, h: 3 };
    let until = run.now() + max as u64;
    loop {
        let f = eyes.grab(area).map_err(End::Failed)?;
        if spin::close(spin::average(&f), rgb) != gone {
            return Ok(());
        }
        if run.now() >= until {
            if go {
                return Ok(());
            }
            let secs = spin::seconds(max as u64);
            return Err(End::Failed(if gone {
                format!("Stopped at step {n}: the spot at {}, {} still showed its colour after {secs}.", at.x, at.y)
            } else {
                format!("Stopped at step {n}: the spot at {}, {} didn't show the colour in {secs}.", at.x, at.y)
            }));
        }
        run.wait(LOOK_EVERY_MS.min(until.saturating_sub(run.now())).max(1))?;
    }
}

// ---------------------------------------------------------------- the engine

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Idle,
    Clicking,
    Recording,
    Playing,
    Spinning,
}

/// What the page and the tiny bar show.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// False where the auto clicker can't work (it's Windows only).
    pub works_here: bool,
    pub mode: Mode,
    /// Started from Kakusei's window: how long until it really starts.
    pub starts_in_ms: u64,
    pub clicks: u64,
    /// Clicks a second, measured: over the last two seconds while clicking,
    /// over the whole run after it (since 0.35.3).
    pub per_sec: Option<f64>,
    /// A time limit: how long until it stops.
    pub ends_in_ms: Option<u64>,
    /// Clicks and keys not sent because they'd have gone into Kakusei.
    pub skipped: u64,
    /// The recording playing.
    pub playing: Option<String>,
    pub step: u64,
    pub steps: usize,
    pub loops_done: u64,
    pub loops: u32,
    /// Things recorded so far.
    pub recorded: usize,
    /// Why it last stopped, or what went wrong.
    pub message: Option<String>,
    /// The recording just made.
    pub saved: Option<Summary>,
    /// Hotkeys another app already has.
    pub hotkey_problems: Vec<String>,
    pub roblox: RobloxStatus,
    /// Auto-spin: this run's spins, or the last run's.
    pub spin: spin::Status,
}

/// Roblox stay-awake, for the page.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxStatus {
    pub on: bool,
    /// Roblox windows open.
    pub open: usize,
    pub nudges: u64,
    pub last_nudge_ago_ms: Option<u64>,
    pub next_in_ms: Option<u64>,
    pub note: Option<String>,
}

#[derive(Clone, Copy)]
struct AwakeCfg {
    every_ms: u64,
    how: Nudge,
    switch: bool,
    no_sleep: bool,
}

#[derive(Default)]
struct Counters {
    stop: AtomicBool,
    pace: Pace,
    skipped: AtomicU64,
    step: AtomicU64,
    loops: AtomicU64,
}

struct State {
    mode: Mode,
    run: Arc<Counters>,
    starts_at: u64,
    ends_at: Option<u64>,
    playing: Option<(String, usize, u32)>,
    message: Option<String>,
    saved: Option<Summary>,
    problems: Vec<String>,
}

pub type Notify = Arc<dyn Fn(&Status) + Send + Sync>;

/// A box as it looks now.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Seeing {
    /// What it reads (the rarity box by colour isn't read).
    pub text: Option<String>,
    pub colour: Option<spin::Rgb>,
    /// How much of it is the rarity colour picked, 0 to 1.
    pub share: Option<f64>,
    /// A PNG, as a data URL.
    pub picture: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Peek {
    pub name: Option<Seeing>,
    pub rarity: Option<Seeing>,
}

pub struct Engine {
    platform: Arc<dyn Platform>,
    clock: Arc<dyn Clock>,
    state: Mutex<State>,
    notify: Mutex<Option<Notify>>,
    watch: Mutex<Watch>,
    awake: Mutex<Option<AwakeCfg>>,
    watching: AtomicBool,
    spins: Mutex<spin::Log>,
    spin_max: AtomicU64,
}

fn rng() -> impl FnMut() -> u64 {
    let mut x = (uuid::Uuid::new_v4().as_u128() as u64) | 1;
    move || {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        x
    }
}

const BLOCKED: &str = "Family controls turned the auto clicker off on this PC.";
/// How long a window brought to the front gets before the first press.
const FRONT_MS: u64 = 300;

fn not_open(w: &super::WinMark) -> String {
    format!("Open {} first: this recording follows its window. Or turn off \u{201c}Follow its window\u{201d} to play it on the whole screen.", w.name())
}

/// How a clicker run went: "Done: 40 clicks, 10 a second."
fn clicked(s: &Settings, pace: &Pace) -> String {
    let n = pace.clicks.load(Ordering::SeqCst);
    if s.hold_down {
        return if pace.timed_out.load(Ordering::SeqCst) { format!("Let go after {}.", spin::seconds(s.for_s * 1000)) } else { "Let go.".into() };
    }
    let what = if s.press == Press::Key { if n == 1 { "press" } else { "presses" } } else if n == 1 { "click" } else { "clicks" };
    let rate = pace.average().map(|r| format!(", {} a second", per_sec_text(r))).unwrap_or_default();
    if pace.timed_out.load(Ordering::SeqCst) {
        format!("Time's up: {n} {what} in {}{rate}.", spin::seconds(s.for_s * 1000))
    } else {
        format!("Done: {n} {what}{rate}.")
    }
}

/// 9.96 → "10", 2.25 → "2.3", 0.5 → "0.5".
pub fn per_sec_text(r: f64) -> String {
    if r >= 9.95 {
        format!("{}", r.round() as u64)
    } else {
        let t = format!("{r:.1}");
        t.strip_suffix(".0").map(str::to_string).unwrap_or(t)
    }
}

impl Engine {
    pub fn new(platform: Arc<dyn Platform>, clock: Arc<dyn Clock>) -> Self {
        let state = State { mode: Mode::Idle, run: Arc::default(), starts_at: 0, ends_at: None, playing: None, message: None, saved: None, problems: vec![] };
        Engine { platform, clock, state: Mutex::new(state), notify: Mutex::new(None), watch: Mutex::default(), awake: Mutex::new(None), watching: AtomicBool::new(false), spins: Mutex::default(), spin_max: AtomicU64::new(0) }
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Called whenever something starts or stops (never with the state locked).
    pub fn set_notify(&self, f: Notify) {
        *self.notify.lock().unwrap_or_else(|p| p.into_inner()) = Some(f);
    }

    fn tell(&self) {
        let st = self.status();
        let f = self.notify.lock().unwrap_or_else(|p| p.into_inner()).clone();
        if let Some(f) = f {
            f(&st);
        }
    }

    fn say(&self, message: String) {
        self.lock().message = Some(message);
        self.tell();
    }

    pub fn status(&self) -> Status {
        let s = self.lock();
        let c = &s.run;
        let now = self.clock.now();
        let idle = s.mode == Mode::Idle;
        Status {
            works_here: self.platform.works(),
            mode: s.mode,
            starts_in_ms: if idle { 0 } else { s.starts_at.saturating_sub(now) },
            clicks: c.pace.clicks.load(Ordering::SeqCst),
            per_sec: if s.mode == Mode::Clicking { c.pace.per_sec(now) } else { c.pace.average() },
            ends_in_ms: s.ends_at.filter(|_| !idle).map(|e| e.saturating_sub(now)),
            skipped: c.skipped.load(Ordering::SeqCst),
            playing: s.playing.as_ref().map(|p| p.0.clone()),
            step: c.step.load(Ordering::SeqCst),
            steps: s.playing.as_ref().map_or(0, |p| p.1),
            loops_done: c.loops.load(Ordering::SeqCst),
            loops: s.playing.as_ref().map_or(0, |p| p.2),
            recorded: if s.mode == Mode::Recording { self.platform.recorded() } else { 0 },
            message: s.message.clone(),
            saved: s.saved.clone(),
            hotkey_problems: s.problems.clone(),
            roblox: self.roblox_status(),
            spin: self.spins.lock().unwrap_or_else(|p| p.into_inner()).status(self.spin_max.load(Ordering::SeqCst) as u32),
        }
    }

    fn roblox_status(&self) -> RobloxStatus {
        let cfg = *self.awake.lock().unwrap_or_else(|p| p.into_inner());
        let w = self.watch.lock().unwrap_or_else(|p| p.into_inner());
        let now = self.clock.now();
        RobloxStatus {
            on: cfg.is_some(),
            open: if cfg.is_some() { w.open } else { 0 },
            nudges: w.nudges,
            last_nudge_ago_ms: w.last_nudge.map(|t| now.saturating_sub(t)),
            next_in_ms: cfg.and_then(|_| w.next_in(now)),
            note: cfg.and_then(|_| w.note.clone()),
        }
    }

    /// Takes the engine for a run, if nothing else has it.
    fn begin(&self, mode: Mode, delay_s: u64, for_s: u64, playing: Option<(String, usize, u32)>) -> Result<Arc<Counters>, String> {
        if super::blocked() {
            return Err(BLOCKED.into());
        }
        if !self.platform.works() {
            return Err("The auto clicker works on Windows.".into());
        }
        let mut s = self.lock();
        if s.mode != Mode::Idle {
            return Err(match s.mode {
                Mode::Recording => "Stop the recording first.",
                Mode::Playing => "Stop the recording that's playing first.",
                Mode::Spinning => "Stop auto-spin first.",
                _ => "Stop the clicker first.",
            }
            .into());
        }
        let run: Arc<Counters> = Arc::default();
        let problems = std::mem::take(&mut s.problems);
        let starts_at = self.clock.now() + delay_s * 1000;
        let ends_at = (for_s > 0).then(|| starts_at + for_s * 1000);
        *s = State { mode, run: run.clone(), starts_at, ends_at, playing, message: None, saved: None, problems };
        Ok(run)
    }

    fn finish(&self, run: &Arc<Counters>, end: End, done: impl FnOnce(&Counters) -> String) {
        {
            let mut s = self.lock();
            if !Arc::ptr_eq(&s.run, run) || s.mode == Mode::Idle {
                return;
            }
            let skipped = run.skipped.load(Ordering::SeqCst);
            let mut message = match end {
                End::Done => Some(done(run.as_ref())),
                End::Stopped => None,
                End::Corner => Some("Stopped: the mouse went into the top-left corner.".to_string()),
                End::Failed(e) => Some(e),
            };
            if skipped > 0 {
                let note = format!("{skipped} {} over Kakusei's own windows weren't sent.", if skipped == 1 { "press" } else { "presses" });
                message = Some(message.map_or(note.clone(), |m| format!("{m} {note}")));
            }
            s.mode = Mode::Idle;
            s.message = message;
        }
        self.tell();
    }

    /// Starts clicking. `delay`: started from Kakusei's window, so wait first.
    pub fn click(&'static self, delay: bool) -> Result<Status, String> {
        let s = super::settings();
        let run = self.begin(Mode::Clicking, if delay { s.delay_s } else { 0 }, s.for_s, None)?;
        let wait = if delay { s.delay_s * 1000 } else { 0 };
        let st = self.status();
        std::thread::spawn(move || {
            let r = Run::new(self.platform.as_ref(), self.clock.as_ref(), &run.stop, &run.skipped, s.corner_stop);
            let told = || self.tell();
            let end = match r.wait(wait) {
                Err(e) => e,
                Ok(()) => run_clicker(&s, &r, &run.pace, &mut rng(), &told),
            };
            self.finish(&run, end, |c| clicked(&s, &c.pace));
        });
        self.tell();
        Ok(st)
    }

    /// Starts recording what's done with the mouse and keys in other apps.
    pub fn record(&'static self) -> Result<Status, String> {
        self.begin(Mode::Recording, 0, 0, None)?;
        if let Err(e) = self.platform.record_start() {
            let mut s = self.lock();
            s.mode = Mode::Idle;
            s.message = Some(e.clone());
            drop(s);
            self.tell();
            return Err(e);
        }
        self.tell();
        Ok(self.status())
    }

    fn finish_recording(&self) {
        let Taken { raw, full, win } = self.platform.record_stop();
        let s = super::settings();
        let skip = if s.hotkeys_on { s.hotkeys.all().iter().filter_map(|(_, h)| super::vk_of(&h.key)).collect() } else { vec![] };
        let steps = super::from_raw(&raw, &super::Keep { moves: s.record_moves, keys: s.record_keys, skip });
        let (message, saved) = if steps.is_empty() {
            ("Nothing was recorded. Kakusei's own windows aren't recorded: do it in another app or game.".to_string(), None)
        } else {
            let m = Macro {
                id: super::new_id(),
                name: super::next_name(&super::list()),
                made: crate::changes::now_unix(),
                screen: self.platform.screen(),
                steps,
                plays: 0,
                win,
                follow: true,
            };
            match super::save(&m) {
                Ok(()) => {
                    let mut now = super::settings();
                    now.current = Some(m.id.clone());
                    let _ = super::save_settings(&now);
                    let sum = m.summary();
                    let full = if full { ", the most one recording can hold" } else { "" };
                    let app = sum.app.as_ref().map(|a| format!(" It follows the {a} window.")).unwrap_or_default();
                    (format!("Saved \u{201c}{}\u{201d}: {} steps{full}.{app}", sum.name, sum.steps), Some(sum))
                }
                Err(e) => (e, None),
            }
        };
        {
            let mut st = self.lock();
            st.mode = Mode::Idle;
            st.message = Some(message);
            st.saved = saved;
        }
        self.tell();
    }

    /// Plays a recording (the chosen one if `id` is None).
    pub fn play(&'static self, id: Option<&str>, delay: bool) -> Result<Status, String> {
        let mut s = super::settings();
        let id = id.map(str::to_string).or_else(|| s.current.clone()).ok_or("Choose a recording to play first.")?;
        let m = super::load(&id).ok_or("That recording doesn't exist.")?;
        let follow = m.win.clone().filter(|_| m.follow);
        if let Some(w) = &follow {
            if self.platform.works() && self.platform.window_of(&w.app).is_none() {
                return Err(not_open(w));
            }
        }
        let run = self.begin(Mode::Playing, if delay { s.delay_s } else { 0 }, 0, Some((id.clone(), m.steps.len(), s.loops)))?;
        if s.current.as_deref() != Some(id.as_str()) {
            s.current = Some(id.clone());
            let _ = super::save_settings(&s);
        }
        let wait = if delay { s.delay_s * 1000 } else { 0 };
        let st = self.status();
        std::thread::spawn(move || {
            let eyes: &dyn Eyes = self.platform.as_ref();
            let r = Run::new(self.platform.as_ref(), self.clock.as_ref(), &run.stop, &run.skipped, s.corner_stop).seeing(eyes);
            let end = match r.wait(wait) {
                Err(e) => e,
                Ok(()) => match self.playback(&m, follow.as_ref(), &s) {
                    Err(e) => End::Failed(e),
                    Ok(p) => {
                        super::played(&id);
                        // A window just brought up gets a moment before the first press.
                        match r.wait(if follow.is_some() { FRONT_MS } else { 0 }) {
                            Err(e) => e,
                            Ok(()) => run_play(&m, &p, &r, &run.step, &run.loops),
                        }
                    }
                },
            };
            self.finish(&run, end, |c| match c.loops.load(Ordering::SeqCst) {
                1 => "Played it once.".to_string(),
                n => format!("Played it {n} times."),
            });
        });
        self.tell();
        Ok(st)
    }

    /// How a recording plays now: on this desktop, or in its window, which is
    /// brought to the front.
    fn playback(&self, m: &Macro, follow: Option<&super::WinMark>, s: &Settings) -> Result<Playback, String> {
        let mut p = Playback::on(m, self.platform.screen(), s.speed, s.loops);
        p.press_min_ms = s.press_min_ms;
        if let Some(w) = follow {
            let (id, _) = self.platform.window_of(&w.app).ok_or_else(|| not_open(w))?;
            self.platform.to_front(id);
            // Where it is once in front (a minimized window comes back first).
            let (_, now) = self.platform.window_of(&w.app).ok_or_else(|| not_open(w))?;
            p.from = w.rect;
            p.to = now;
        }
        Ok(p)
    }

    /// Spins until a box reads what's on the list. `delay`: started from
    /// Kakusei's window, so wait first.
    pub fn spin(&'static self, delay: bool) -> Result<Status, String> {
        let s = super::settings();
        let cfg = s.spin.clone();
        spin::ready(&cfg)?;
        let m = match (cfg.how, &cfg.recording) {
            (spin::How::Recording, Some(id)) => Some(super::load(id).ok_or("The recording that spins doesn't exist anymore: choose another.")?),
            _ => None,
        };
        let run = self.begin(Mode::Spinning, if delay { s.delay_s } else { 0 }, 0, None)?;
        *self.spins.lock().unwrap_or_else(|p| p.into_inner()) = spin::Log::default();
        self.spin_max.store(cfg.max_spins as u64, Ordering::SeqCst);
        let wait = if delay { s.delay_s * 1000 } else { 0 };
        let st = self.status();
        std::thread::spawn(move || {
            let eyes: &dyn Eyes = self.platform.as_ref();
            let screen = self.platform.screen();
            let look = |p: Point| spin::guard(eyes, p, screen);
            let r = Run::new(self.platform.as_ref(), self.clock.as_ref(), &run.stop, &run.skipped, s.corner_stop).guarded(&look).seeing(eyes);
            let told = || self.tell();
            let end = match r.wait(wait) {
                Err(e) => e,
                Ok(()) => spin::run_spin(&cfg, m.as_ref(), &r, eyes, &self.spins, &run.step, &told),
            };
            self.finish(&run, end, |_| spin::ended(&self.spins.lock().unwrap_or_else(|p| p.into_inner())));
        });
        self.tell();
        Ok(st)
    }

    /// What the auto-spin boxes show now: what they read, their main colour,
    /// and a small picture of each.
    pub fn peek(&self) -> Result<Peek, String> {
        if super::blocked() {
            return Err(BLOCKED.into());
        }
        if !self.platform.works() {
            return Err("The auto clicker works on Windows.".into());
        }
        let s = super::settings().spin;
        let look = |r: Option<Rect>, text: bool| -> Result<Option<Seeing>, String> {
            let Some(r) = r else { return Ok(None) };
            let f = self.platform.grab(r)?;
            Ok(Some(Seeing {
                text: if text { Some(spin::best(&self.platform.readings(&f)?.into_iter().map(|t| t.split_whitespace().collect::<Vec<_>>().join(" ")).collect::<Vec<_>>())) } else { None },
                colour: spin::main_colour(&f),
                share: s.colour.map(|c| spin::share(&f, c)),
                picture: spin::picture(&f),
            }))
        };
        Ok(Peek { name: look(s.name_box, true)?, rarity: look(s.rarity_box, s.rarity_by == spin::RarityBy::Text)? })
    }

    /// Every screen, as one box in physical pixels.
    pub fn screen(&self) -> Rect {
        self.platform.screen()
    }

    /// Where the mouse is and the colour there: a colour wait for a recording.
    pub fn colour_spot(&self) -> Result<(Point, spin::Rgb), String> {
        if super::blocked() {
            return Err(BLOCKED.into());
        }
        let p = self.spot()?;
        if self.platform.ours_at(p) {
            return Err("That's Kakusei's own window: bring up your game and point at the spot again.".into());
        }
        let r = self.platform.screen();
        let x = (p.x - 1).clamp(r.x, (r.x + r.w - 3).max(r.x));
        let y = (p.y - 1).clamp(r.y, (r.y + r.h - 3).max(r.y));
        Ok((p, spin::average(&self.platform.grab(Rect { x, y, w: 3, h: 3 })?)))
    }

    /// Where the mouse is: the spot the clicker should click.
    pub fn spot(&self) -> Result<Point, String> {
        if !self.platform.works() {
            return Err("The auto clicker works on Windows.".into());
        }
        Ok(self.platform.cursor())
    }

    /// Stops whatever runs. A recording is kept.
    pub fn stop(&self) -> Status {
        let mode = self.lock().mode;
        match mode {
            Mode::Idle => {}
            Mode::Recording => self.finish_recording(),
            _ => self.lock().run.stop.store(true, Ordering::SeqCst),
        }
        self.status()
    }

    /// A hotkey was pressed, in any app.
    pub fn hotkey(&'static self, what: &str) {
        let mode = self.lock().mode;
        let started = match (what, mode) {
            ("click", Mode::Idle) => self.click(false).map(drop),
            ("record", Mode::Idle) => self.record().map(drop),
            ("play", Mode::Idle) => self.play(None, false).map(drop),
            ("spin", Mode::Idle) => self.spin(false).map(drop),
            ("stop", Mode::Idle) => Ok(()),
            // Any hotkey stops what runs; press it again to start.
            _ => {
                self.stop();
                Ok(())
            }
        };
        if let Err(e) = started {
            self.say(e);
        }
    }

    /// Turns the hotkeys and Roblox stay-awake on or off as the settings and
    /// Family controls say. Returns the hotkeys another app already has.
    pub fn apply(&'static self) -> Vec<String> {
        let s = super::settings();
        let allowed = !super::blocked() && self.platform.works();
        let problems = self.platform.hotkeys((s.hotkeys_on && allowed).then_some(&s.hotkeys));
        self.lock().problems = problems.clone();
        let cfg = (s.roblox_awake && allowed).then_some(AwakeCfg { every_ms: s.roblox_every_min * 60_000, how: s.roblox_nudge, switch: s.roblox_switch, no_sleep: s.roblox_no_sleep });
        *self.awake.lock().unwrap_or_else(|p| p.into_inner()) = cfg;
        if cfg.is_some() && !self.watching.swap(true, Ordering::SeqCst) {
            std::thread::spawn(move || self.watch_roblox());
        }
        problems
    }

    /// Once a second, while stay-awake is on: looks at Roblox's windows and
    /// nudges any that has gone quiet.
    fn watch_roblox(&'static self) {
        let mut looks: u64 = 0;
        loop {
            let cfg = *self.awake.lock().unwrap_or_else(|p| p.into_inner());
            // Family controls can turn it off at any time: looked at twice a minute.
            if looks % 30 == 29 && super::blocked() {
                *self.awake.lock().unwrap_or_else(|p| p.into_inner()) = None;
                continue;
            }
            looks += 1;
            let Some(cfg) = cfg else {
                self.platform.no_sleep(false);
                self.watching.store(false, Ordering::SeqCst);
                // Turned back on in the meantime: keep going.
                if self.awake.lock().unwrap_or_else(|p| p.into_inner()).is_some() && !self.watching.swap(true, Ordering::SeqCst) {
                    continue;
                }
                return;
            };
            let wins = self.platform.roblox();
            self.platform.no_sleep(cfg.no_sleep && !wins.is_empty());
            let busy = self.lock().mode != Mode::Idle;
            let now = self.clock.now();
            let (act, was_open) = {
                let mut w = self.watch.lock().unwrap_or_else(|p| p.into_inner());
                let was = w.open;
                (w.tick(now, &wins, self.platform.idle_ms(), cfg.every_ms, cfg.switch, busy), was)
            };
            if let Act::Nudge { id, switch } = act {
                let done = self.platform.nudge(id, cfg.how, switch);
                let mut w = self.watch.lock().unwrap_or_else(|p| p.into_inner());
                match done {
                    Ok(()) => w.nudged(id, self.clock.now(), cfg.every_ms),
                    Err(e) => w.failed(id, self.clock.now(), e),
                }
                drop(w);
                self.tell();
            } else if was_open != wins.len() {
                self.tell();
            }
            self.clock.sleep(awake::TICK_MS);
        }
    }
}

#[cfg(windows)]
fn platform() -> Arc<dyn Platform> {
    Arc::new(super::windows::Pc)
}

#[cfg(not(windows))]
fn platform() -> Arc<dyn Platform> {
    Arc::new(Elsewhere)
}

/// Not Windows: nothing to click.
#[cfg(not(windows))]
struct Elsewhere;

#[cfg(not(windows))]
impl Input for Elsewhere {
    fn send(&self, _: &[Out]) -> Result<bool, String> {
        Err("The auto clicker works on Windows.".into())
    }
    fn cursor(&self) -> Point {
        Point::default()
    }
    fn screen(&self) -> Rect {
        Rect::default()
    }
}

#[cfg(not(windows))]
impl Platform for Elsewhere {
    fn works(&self) -> bool {
        false
    }
    fn record_start(&self) -> Result<(), String> {
        Err("The recorder works on Windows.".into())
    }
    fn record_stop(&self) -> Taken {
        Taken::default()
    }
    fn recorded(&self) -> usize {
        0
    }
    fn hotkeys(&self, _: Option<&Hotkeys>) -> Vec<String> {
        vec![]
    }
    fn roblox(&self) -> Vec<Win> {
        vec![]
    }
    fn idle_ms(&self) -> u64 {
        0
    }
    fn nudge(&self, _: isize, _: Nudge, _: bool) -> Result<(), String> {
        Err("Roblox stay-awake works on Windows.".into())
    }
    fn no_sleep(&self, _: bool) {}
}

#[cfg(not(windows))]
impl Eyes for Elsewhere {
    fn grab(&self, _: Rect) -> Result<spin::Frame, String> {
        Err("The auto clicker works on Windows.".into())
    }
    fn read(&self, _: &spin::Frame) -> Result<String, String> {
        Err("The auto clicker works on Windows.".into())
    }
    fn chime(&self) {}
}

static GLOBAL: OnceLock<Engine> = OnceLock::new();

/// The one engine of this Kakusei.
pub fn global() -> &'static Engine {
    GLOBAL.get_or_init(|| Engine::new(platform(), Arc::new(RealClock(Instant::now()))))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;
    use super::super::{Hotkey, Raw};

    #[derive(Default)]
    struct FakeClock(AtomicU64);
    impl Clock for FakeClock {
        fn now(&self) -> u64 {
            self.0.load(Ordering::SeqCst)
        }
        fn sleep(&self, ms: u64) {
            self.0.fetch_add(ms.max(1), Ordering::SeqCst);
            // A breath of real time, so a run left going doesn't race ahead.
            std::thread::sleep(Duration::from_micros(50));
        }
    }

    /// A pretend PC: Kakusei's window is at 1000–1100 × 900–1000; the user flings the
    /// mouse into the corner at `corner_at`; Stop is pressed after `stop_after` sends.
    struct Fake {
        clock: Arc<FakeClock>,
        sent: Mutex<Vec<(u64, Out)>>,
        at: Mutex<Point>,
        corner_at: Option<u64>,
        stop_after: Option<(usize, Arc<AtomicBool>)>,
        raw: Vec<Raw>,
        recording: AtomicBool,
        wins: Vec<Win>,
        nudges: Mutex<Vec<(u64, isize, Nudge, bool)>>,
        awake: Mutex<Vec<bool>>,
        /// Auto-spin: what each spin shows in the name and rarity boxes ("=": nothing changes).
        rolls: Vec<(&'static str, &'static str)>,
        boxes: (Rect, Rect),
        /// What's under a spot about to be clicked, and around the boxes.
        under: &'static str,
        around: &'static str,
        chimes: AtomicU64,
        /// For this long after each spin the box keeps flicking (a new picture each look) and reads this name.
        flicker: Option<(u64, &'static str)>,
        /// The name box's reads so far, and one read that slips: (which read, what it reads).
        reads: AtomicU64,
        slip: Option<(u64, &'static str)>,
        /// How long each send takes, one after another (then none).
        lag: Mutex<Vec<u64>>,
        /// From then on, the window being pressed into runs as administrator.
        barred_from: Option<u64>,
        /// The app window a recording follows, and the windows brought to the front.
        window: Option<(isize, Rect)>,
        fronted: Mutex<Vec<isize>>,
        /// From then on, every spot shows this colour (before, black).
        paint: Option<(u64, spin::Rgb)>,
        win: Option<super::super::WinMark>,
    }

    const NAME_BOX: Rect = Rect { x: 700, y: 300, w: 400, h: 60 };
    const RARITY_BOX: Rect = Rect { x: 700, y: 370, w: 200, h: 30 };

    impl Fake {
        fn new(clock: Arc<FakeClock>) -> Self {
            Fake { clock, sent: Mutex::default(), at: Mutex::new(Point { x: 500, y: 500 }), corner_at: None, stop_after: None, raw: vec![], recording: AtomicBool::new(false), wins: vec![], nudges: Mutex::default(), awake: Mutex::default(), rolls: vec![], boxes: (NAME_BOX, RARITY_BOX), under: "SPIN", around: "", chimes: AtomicU64::new(0), flicker: None, reads: AtomicU64::new(0), slip: None, lag: Mutex::default(), barred_from: None, window: None, fronted: Mutex::default(), paint: None, win: None }
        }
        fn sent(&self) -> Vec<(u64, Out)> {
            self.sent.lock().unwrap().clone()
        }
        fn presses(&self) -> usize {
            self.sent().iter().filter(|(_, o)| matches!(o, Out::Button { down: true, .. } | Out::Key { down: true, .. })).count()
        }
        /// Still flicking after the last spin.
        fn flicking(&self) -> bool {
            let last = self.sent().iter().rev().find(|(_, o)| matches!(o, Out::Button { down: true, .. } | Out::Key { down: true, .. })).map(|(t, _)| *t);
            matches!((self.flicker, last), (Some((ms, _)), Some(t)) if self.clock.now() < t + ms)
        }
        /// The rolls shown so far, those that changed something.
        fn shown(&self) -> Vec<(&'static str, &'static str)> {
            self.rolls.iter().take(self.presses()).filter(|r| r.0 != "=").copied().collect()
        }
    }

    impl Eyes for Fake {
        fn grab(&self, r: Rect) -> Result<spin::Frame, String> {
            if (r.w, r.h) == (3, 3) {
                let c = self.paint.filter(|(t, _)| self.clock.now() >= *t).map_or([0, 0, 0], |p| p.1);
                return Ok(spin::Frame { w: 3, h: 3, px: [c[2], c[1], c[0], 255].repeat(9) });
            }
            let kind = if r == self.boxes.0 { 0 } else if r == self.boxes.1 { 1 } else if r.w == spin::GUARD_W { 2 } else { 3 };
            let v = (self.shown().len() * 40 % 250) as u8;
            let moving = if kind == 0 && self.flicking() { if (self.clock.now() / spin::LOOK_MS).is_multiple_of(2) { 40 } else { 220 } } else { 0 };
            Ok(spin::Frame { w: 2, h: 2, px: [v, kind, moving, 255].repeat(4) })
        }
        fn read(&self, f: &spin::Frame) -> Result<String, String> {
            let shown = self.shown();
            let last = shown.last().copied().unwrap_or(("", ""));
            if f.px[1] == 0 {
                let n = self.reads.fetch_add(1, Ordering::SeqCst) + 1;
                if let Some((at, what)) = self.slip.filter(|(at, _)| *at == n) {
                    let _ = at;
                    return Ok(what.to_string());
                }
                if let (true, Some((_, name))) = (self.flicking(), self.flicker) {
                    return Ok(name.to_string());
                }
            }
            Ok(match f.px[1] {
                0 => last.0,
                1 => last.1,
                2 => self.under,
                _ => self.around,
            }
            .to_string())
        }
        fn chime(&self) {
            self.chimes.fetch_add(1, Ordering::SeqCst);
        }
    }

    impl Input for Fake {
        fn send(&self, out: &[Out]) -> Result<bool, String> {
            let target = out.iter().rev().find_map(|o| if let Out::Move(p) = o { Some(*p) } else { None }).unwrap_or(*self.at.lock().unwrap());
            if out.iter().any(|o| o.presses()) && (1000..1100).contains(&target.x) && (900..1000).contains(&target.y) {
                return Ok(false);
            }
            let t = self.clock.now();
            let mut sent = self.sent.lock().unwrap();
            for o in out {
                if let Out::Move(p) = o {
                    *self.at.lock().unwrap() = *p;
                }
                sent.push((t, *o));
            }
            if let Some((n, stop)) = &self.stop_after {
                if sent.len() >= *n {
                    stop.store(true, Ordering::SeqCst);
                }
            }
            let mut lag = self.lag.lock().unwrap();
            if !lag.is_empty() {
                self.clock.0.fetch_add(lag.remove(0), Ordering::SeqCst);
            }
            Ok(true)
        }
        fn barred(&self, _: Option<Point>) -> bool {
            self.barred_from.is_some_and(|t| self.clock.now() >= t)
        }
        fn cursor(&self) -> Point {
            if self.corner_at.is_some_and(|c| self.clock.now() >= c) {
                return Point { x: 0, y: 0 };
            }
            *self.at.lock().unwrap()
        }
        fn screen(&self) -> Rect {
            Rect::default()
        }
    }

    impl Platform for Fake {
        fn works(&self) -> bool {
            true
        }
        fn record_start(&self) -> Result<(), String> {
            self.recording.store(true, Ordering::SeqCst);
            Ok(())
        }
        fn record_stop(&self) -> Taken {
            self.recording.store(false, Ordering::SeqCst);
            Taken { raw: self.raw.clone(), full: false, win: self.win.clone() }
        }
        fn window_of(&self, app: &str) -> Option<(isize, Rect)> {
            self.window.filter(|_| app == "game.exe")
        }
        fn to_front(&self, id: isize) -> bool {
            self.fronted.lock().unwrap().push(id);
            true
        }
        fn ours_at(&self, p: Point) -> bool {
            (1000..1100).contains(&p.x) && (900..1000).contains(&p.y)
        }
        fn recorded(&self) -> usize {
            self.raw.len()
        }
        fn hotkeys(&self, keys: Option<&Hotkeys>) -> Vec<String> {
            keys.map(|k| vec![k.play.label()]).unwrap_or_default()
        }
        fn roblox(&self) -> Vec<Win> {
            self.wins.clone()
        }
        fn idle_ms(&self) -> u64 {
            3_600_000
        }
        fn nudge(&self, id: isize, how: Nudge, switch: bool) -> Result<(), String> {
            self.nudges.lock().unwrap().push((self.clock.now(), id, how, switch));
            Ok(())
        }
        fn no_sleep(&self, on: bool) {
            let mut a = self.awake.lock().unwrap();
            if a.last() != Some(&on) {
                a.push(on);
            }
        }
    }

    const L_DOWN: Out = Out::Button { b: Button::Left, down: true };
    const L_UP: Out = Out::Button { b: Button::Left, down: false };

    /// A clicker run: how it ended, its pace, what was skipped, and how often it told the page.
    fn clicking(f: &Fake, s: &Settings) -> (End, Pace, u64, u64) {
        let stop = f.stop_after.as_ref().map(|s| s.1.clone()).unwrap_or_default();
        let skipped = AtomicU64::new(0);
        let pace = Pace::default();
        let ticks = AtomicU64::new(0);
        let run = Run::new(f, f.clock.as_ref(), &stop, &skipped, s.corner_stop);
        let end = run_clicker(s, &run, &pace, &mut || 7, &|| {
            ticks.fetch_add(1, Ordering::SeqCst);
        });
        (end, pace, skipped.load(Ordering::SeqCst), ticks.load(Ordering::SeqCst))
    }

    fn clicker(f: &Fake, s: &Settings) -> (End, u64, u64) {
        let (end, pace, skipped, _) = clicking(f, s);
        (end, pace.clicks.load(Ordering::SeqCst), skipped)
    }

    fn downs(f: &Fake) -> Vec<u64> {
        f.sent().iter().filter(|(_, o)| matches!(o, Out::Button { down: true, .. } | Out::Key { down: true, .. })).map(|(t, _)| *t).collect()
    }

    #[test]
    fn clicks_as_often_and_as_many_times_as_asked() {
        let f = Fake::new(Arc::default());
        let s = Settings { interval_ms: 100, times: 4, ..Settings::default() };
        assert_eq!(clicker(&f, &s), (End::Done, 4, 0));
        let at: Vec<u64> = f.sent().iter().filter(|(_, o)| *o == L_DOWN).map(|(t, _)| *t).collect();
        assert_eq!(at, [0, 100, 200, 300], "no wait after the last click");
        assert_eq!(f.clock.now(), 300);
    }

    #[test]
    fn double_clicks_at_a_spot_holding_each() {
        let f = Fake::new(Arc::default());
        let s = Settings { interval_ms: 100, times: 2, double: true, hold_ms: 10, button: Button::Right, at: Some(Point { x: 300, y: 40 }), ..Settings::default() };
        assert_eq!(clicker(&f, &s).0, End::Done);
        let r_down = Out::Button { b: Button::Right, down: true };
        let r_up = Out::Button { b: Button::Right, down: false };
        let spot = Out::Move(Point { x: 300, y: 40 });
        assert_eq!(f.sent(), vec![(0, spot), (0, r_down), (10, r_up), (10, r_down), (20, r_up), (100, spot), (100, r_down), (110, r_up), (110, r_down), (120, r_up)]);
    }

    #[test]
    fn random_waits_stay_within_the_range() {
        let waits: Vec<u64> = (0..200).map(|r| jittered(100, 20, r)).collect();
        assert!(waits.iter().all(|w| (80..=120).contains(w)));
        assert!(waits.contains(&80) && waits.contains(&120));
        assert_eq!(jittered(100, 0, 12345), 100);
    }

    #[test]
    fn stop_and_the_corner_stop_it() {
        let stop = Arc::new(AtomicBool::new(false));
        let mut f = Fake::new(Arc::default());
        f.stop_after = Some((6, stop.clone()));
        let s = Settings { interval_ms: 50, ..Settings::default() };
        assert_eq!(clicker(&f, &s), (End::Stopped, 3, 0), "until stopped means until stopped");

        let mut f = Fake::new(Arc::default());
        f.corner_at = Some(120);
        assert_eq!(clicker(&f, &s).0, End::Corner);
        assert_eq!(f.sent().iter().filter(|(_, o)| *o == L_DOWN).count(), 3);
        // With the corner stop off it keeps going (here, to its count).
        let mut f = Fake::new(Arc::default());
        f.corner_at = Some(120);
        assert_eq!(clicker(&f, &Settings { corner_stop: false, times: 5, ..s.clone() }).0, End::Done);
        // Clicking at a spot in the corner isn't the user flinging it there.
        let f = Fake::new(Arc::default());
        assert_eq!(clicker(&f, &Settings { at: Some(Point { x: 0, y: 0 }), times: 3, ..s.clone() }).0, End::Done);
    }

    #[test]
    fn a_held_click_is_let_go_when_stopped() {
        let stop = Arc::new(AtomicBool::new(false));
        let mut f = Fake::new(Arc::default());
        f.stop_after = Some((1, stop));
        let s = Settings { interval_ms: 500, hold_ms: 200, ..Settings::default() };
        assert_eq!(clicker(&f, &s).0, End::Stopped);
        assert_eq!(f.sent().iter().map(|(_, o)| *o).collect::<Vec<_>>(), [L_DOWN, L_UP]);
    }

    #[test]
    fn never_clicks_into_kakusei() {
        let f = Fake::new(Arc::default());
        let s = Settings { interval_ms: 10, times: 3, at: Some(Point { x: 1050, y: 950 }), ..Settings::default() };
        assert_eq!(clicker(&f, &s), (End::Done, 0, 3));
        assert!(f.sent().is_empty());
    }

    #[test]
    fn keeps_time_however_long_a_click_takes_and_never_rushes_to_catch_up() {
        let f = Fake::new(Arc::default());
        // Each click takes 20 ms to send; the third takes 350 (the game froze).
        *f.lag.lock().unwrap() = vec![20, 20, 350, 20, 20];
        let s = Settings { interval_ms: 100, times: 5, ..Settings::default() };
        assert_eq!(clicker(&f, &s).0, End::Done);
        assert_eq!(downs(&f), [0, 100, 200, 550, 650], "10 a second stays 10 a second; after the freeze it carries on from then, no burst");
    }

    #[test]
    fn stops_when_its_time_is_up_and_says_how_fast_it_went() {
        let f = Fake::new(Arc::default());
        let s = Settings { interval_ms: 100, for_s: 1, ..Settings::default() };
        let (end, pace, _, ticks) = clicking(&f, &s);
        assert_eq!(end, End::Done);
        assert_eq!(pace.clicks.load(Ordering::SeqCst), 10);
        assert!(pace.timed_out.load(Ordering::SeqCst));
        assert_eq!(f.clock.now(), 1000, "it runs out its last wait");
        assert_eq!(pace.average(), Some(10.0));
        assert_eq!(pace.per_sec(900), Some(10.0));
        assert_eq!(ticks, 1, "the page hears how it's going every half second");
        assert_eq!(clicked(&s, &pace), "Time's up: 10 clicks in 1 second, 10 a second.");
        // A count that comes first ends it first.
        let f = Fake::new(Arc::default());
        assert_eq!(clicker(&f, &Settings { times: 3, ..s.clone() }), (End::Done, 3, 0));
    }

    #[test]
    fn the_pace_is_measured_over_the_last_two_seconds() {
        let p = Pace::default();
        assert_eq!((p.per_sec(0), p.average()), (None, None));
        for t in (0..=1000).step_by(250) {
            p.count(t);
        }
        for t in (1100..=3000).step_by(100) {
            p.count(t);
        }
        assert_eq!(p.per_sec(3000), Some(10.0), "only the last two seconds count");
        assert_eq!(p.per_sec(9000), None, "nothing lately: no pace");
        assert_eq!(p.clicks.load(Ordering::SeqCst), 25);
        assert_eq!(p.average(), Some(8.0));
        assert_eq!((per_sec_text(9.96), per_sec_text(2.25), per_sec_text(0.5), per_sec_text(4.0)), ("10".into(), "2.2".into(), "0.5".into(), "4".into()));
    }

    #[test]
    fn clicks_spots_in_turn_with_their_own_waits_and_puts_the_mouse_back() {
        let f = Fake::new(Arc::default());
        let spot = |x, y, button, wait_ms| super::super::Spot { x, y, button, wait_ms };
        let s = Settings {
            interval_ms: 100,
            times: 2,
            in_turn: true,
            mouse_back: true,
            spots: vec![spot(100, 100, Button::Left, None), spot(200, 200, Button::Right, Some(50))],
            ..Settings::default()
        };
        assert_eq!(clicker(&f, &s), (End::Done, 4, 0), "two rounds of two spots");
        let (r_down, r_up) = (Out::Button { b: Button::Right, down: true }, Out::Button { b: Button::Right, down: false });
        let (a, b, back) = (Out::Move(Point { x: 100, y: 100 }), Out::Move(Point { x: 200, y: 200 }), Out::Move(Point { x: 500, y: 500 }));
        assert_eq!(
            f.sent(),
            vec![(0, a), (0, L_DOWN), (0, L_UP), (0, back), (100, b), (100, r_down), (100, r_up), (100, back), (150, a), (150, L_DOWN), (150, L_UP), (150, back), (250, b), (250, r_down), (250, r_up), (250, back)]
        );
        // Without them it clicks the one spot (or the mouse) as before.
        let f = Fake::new(Arc::default());
        assert_eq!(clicker(&f, &Settings { in_turn: false, ..s.clone() }), (End::Done, 2, 0));
        assert_eq!(f.sent().len(), 4, "no moves: it clicks where the mouse is");
    }

    #[test]
    fn presses_a_key_or_holds_it_down() {
        let f = Fake::new(Arc::default());
        let s = Settings { interval_ms: 100, times: 2, press: Press::Key, key: "Up".into(), at: Some(Point { x: 5, y: 5 }), ..Settings::default() };
        assert_eq!(clicker(&f, &s), (End::Done, 2, 0));
        let (down, up) = (Out::Key { vk: 0x26, scan: 0x48, ext: true, down: true }, Out::Key { vk: 0x26, scan: 0x48, ext: true, down: false });
        assert_eq!(f.sent(), vec![(0, down), (0, up), (100, down), (100, up)], "keys go to the window in front: no moves");
        let (_, pace, ..) = clicking(&Fake::new(Arc::default()), &s);
        assert_eq!(clicked(&s, &pace), "Done: 2 presses, 10 a second.");

        // Held for two seconds, at a spot.
        let f = Fake::new(Arc::default());
        let s = Settings { hold_down: true, for_s: 2, at: Some(Point { x: 300, y: 40 }), ..Settings::default() };
        let (end, pace, ..) = clicking(&f, &s);
        assert_eq!(end, End::Done);
        assert_eq!(f.sent(), vec![(0, Out::Move(Point { x: 300, y: 40 })), (0, L_DOWN), (2000, L_UP)]);
        assert_eq!(clicked(&s, &pace), "Let go after 2 seconds.");
        // Held until stopped: always let go.
        let stop = Arc::new(AtomicBool::new(false));
        let mut f = Fake::new(Arc::default());
        f.stop_after = Some((2, stop));
        assert_eq!(clicker(&f, &Settings { for_s: 0, ..s.clone() }).0, End::Stopped);
        assert_eq!(f.sent().last().map(|(_, o)| *o), Some(L_UP));
        // Not into Kakusei.
        let f = Fake::new(Arc::default());
        assert!(matches!(clicker(&f, &Settings { at: Some(Point { x: 1050, y: 950 }), ..s.clone() }).0, End::Failed(e) if e.contains("Kakusei's own window")));
        assert!(f.sent().is_empty());
    }

    #[test]
    fn says_so_when_windows_wont_let_it_into_an_admin_window() {
        let mut f = Fake::new(Arc::default());
        f.barred_from = Some(0);
        let s = Settings { interval_ms: 100, ..Settings::default() };
        assert_eq!(clicker(&f, &s), (End::Failed(BARRED.into()), 0, 0));
        assert!(f.sent().is_empty());
        // It looks again every two seconds: a game restarted as administrator is caught.
        let mut f = Fake::new(Arc::default());
        f.barred_from = Some(2500);
        assert_eq!(clicker(&f, &s), (End::Failed(BARRED.into()), 40, 0));
        let mut f = Fake::new(Arc::default());
        f.barred_from = Some(0);
        assert_eq!(clicker(&f, &Settings { hold_down: true, ..s.clone() }).0, End::Failed(BARRED.into()));
    }

    fn mac(steps: Vec<Step>) -> Macro {
        Macro { id: "m1".into(), name: "Loop".into(), made: 1, screen: Rect { x: 0, y: 0, w: 1000, h: 500 }, steps, plays: 0, win: None, follow: true }
    }

    fn playing(f: &Fake, m: &Macro, p: &Playback) -> (End, u64) {
        let stop = f.stop_after.as_ref().map(|s| s.1.clone()).unwrap_or_default();
        let skipped = AtomicU64::new(0);
        let (step, done) = (AtomicU64::new(0), AtomicU64::new(0));
        let run = Run::new(f, f.clock.as_ref(), &stop, &skipped, true).seeing(f);
        let end = run_play(m, p, &run, &step, &done);
        (end, done.load(Ordering::SeqCst))
    }

    fn player(f: &Fake, m: &Macro, speed: f64, loops: u32) -> (End, u64) {
        playing(f, m, &Playback::on(m, f.screen(), speed, loops))
    }

    #[test]
    fn plays_at_speed_on_this_desktop_as_many_times_as_asked() {
        let m = mac(vec![
            Step::Move { x: 500, y: 250, wait: 0 },
            Step::Down { b: Button::Left, x: 500, y: 250, wait: 100 },
            Step::Up { b: Button::Left, x: 500, y: 250, wait: 40 },
            Step::Scroll { d: -120, h: false, wait: 20 },
            Step::Key { vk: 0x41, scan: 30, ext: false, down: true, wait: 0 },
            Step::Key { vk: 0x41, scan: 30, ext: false, down: false, wait: 60 },
        ]);
        let f = Fake::new(Arc::default());
        assert_eq!(player(&f, &m, 2.0, 2), (End::Done, 2));
        let sent = f.sent();
        // Recorded on 1000×500; played on 1920×1080: the middle stays the middle.
        assert_eq!(sent[0], (0, Out::Move(Point { x: 960, y: 540 })));
        assert_eq!(sent[2], (50, L_DOWN), "100 ms at 2× is 50");
        assert_eq!(sent[4], (70, L_UP));
        assert_eq!(sent[5], (80, Out::Scroll { d: -120, h: false }));
        assert_eq!(sent[7], (110, Out::Key { vk: 0x41, scan: 30, ext: false, down: false }));
        assert_eq!(sent.len(), 16, "twice through");
        assert_eq!(f.clock.now(), 220);
    }

    #[test]
    fn stopping_lets_go_of_what_the_recording_held() {
        let m = mac(vec![
            Step::Key { vk: 0x57, scan: 17, ext: false, down: true, wait: 0 },
            Step::Down { b: Button::Right, x: 600, y: 200, wait: 10 },
            Step::Key { vk: 0x57, scan: 17, ext: false, down: false, wait: 5000 },
        ]);
        let stop = Arc::new(AtomicBool::new(false));
        let mut f = Fake::new(Arc::default());
        f.stop_after = Some((3, stop));
        assert_eq!(player(&f, &m, 1.0, 1).0, End::Stopped);
        let tail: Vec<Out> = f.sent().iter().skip(3).map(|(_, o)| *o).collect();
        assert_eq!(tail, [Out::Button { b: Button::Right, down: false }, Out::Key { vk: 0x57, scan: 17, ext: false, down: false }]);
    }

    #[test]
    fn a_recording_that_goes_to_the_corner_isnt_stopped_by_it_but_the_user_is() {
        let m = mac(vec![Step::Move { x: 0, y: 0, wait: 0 }, Step::Move { x: 0, y: 1, wait: 50 }, Step::Move { x: 300, y: 300, wait: 50 }]);
        let f = Fake::new(Arc::default());
        assert_eq!(player(&f, &m, 1.0, 1).0, End::Done);
        let mut f = Fake::new(Arc::default());
        f.corner_at = Some(30);
        let m = mac(vec![Step::Move { x: 300, y: 300, wait: 0 }, Step::Move { x: 400, y: 300, wait: 100 }]);
        assert_eq!(player(&f, &m, 1.0, 0).0, End::Corner);
    }

    #[test]
    fn presses_over_kakusei_are_skipped_and_their_letting_go_too() {
        // (550, 450) on the recording's 1000×500 is (1056, 972) here: over Kakusei.
        let m = mac(vec![Step::Down { b: Button::Left, x: 550, y: 450, wait: 0 }, Step::Up { b: Button::Left, x: 550, y: 450, wait: 10 }, Step::Move { x: 600, y: 300, wait: 10 }]);
        let f = Fake::new(Arc::default());
        assert_eq!(player(&f, &m, 1.0, 1).0, End::Done);
        assert_eq!(f.sent().iter().map(|(_, o)| *o).collect::<Vec<_>>(), [Out::Move(Point { x: 1152, y: 648 })]);
    }

    #[test]
    fn every_press_lasts_at_least_as_long_as_asked() {
        let m = mac(vec![
            Step::Down { b: Button::Left, x: 0, y: 0, wait: 0 },
            Step::Up { b: Button::Left, x: 0, y: 0, wait: 5 },
            Step::Key { vk: 0x45, scan: 0x12, ext: false, down: true, wait: 10 },
            Step::Key { vk: 0x45, scan: 0x12, ext: false, down: false, wait: 100 },
        ]);
        let f = Fake::new(Arc::default());
        let p = Playback { press_min_ms: 40, ..Playback::on(&m, f.screen(), 1.0, 1) };
        assert_eq!(playing(&f, &m, &p).0, End::Done);
        let t: Vec<u64> = f.sent().iter().filter(|(_, o)| o.presses() || matches!(o, Out::Button { down: false, .. } | Out::Key { down: false, .. })).map(|(t, _)| *t).collect();
        assert_eq!(t, [0, 40, 50, 150], "the quick click is held 40 ms; the long key press is as recorded");
    }

    #[test]
    fn a_recording_follows_its_window() {
        let m = Macro { screen: Rect::default(), ..mac(vec![Step::Down { b: Button::Left, x: 500, y: 400, wait: 0 }, Step::Up { b: Button::Left, x: 500, y: 400, wait: 10 }]) };
        // Made in an 800×600 window at 100, 100; it's now 1600×1200 at 300, 0.
        let f = Fake::new(Arc::default());
        let p = Playback { from: Rect { x: 100, y: 100, w: 800, h: 600 }, to: Rect { x: 300, y: 0, w: 1600, h: 1200 }, ..Playback::on(&m, f.screen(), 1.0, 1) };
        assert_eq!(playing(&f, &m, &p).0, End::Done);
        assert_eq!(f.sent()[0].1, Out::Move(Point { x: 1100, y: 600 }), "the middle of the window is still its middle");
        assert_eq!(super::super::WinMark { app: "RobloxPlayerBeta.exe".into(), rect: Rect::default() }.name(), "RobloxPlayerBeta");
        assert_eq!(super::super::WinMark { app: "game".into(), rect: Rect::default() }.name(), "game");
    }

    #[test]
    fn a_recording_waits_for_a_colour() {
        let red = [250, 40, 40];
        let look = |gone, max, go| Step::Look { x: 10, y: 10, rgb: red, gone, max, go, wait: 0 };
        let press = [Step::Down { b: Button::Left, x: 10, y: 10, wait: 0 }, Step::Up { b: Button::Left, x: 10, y: 10, wait: 0 }];
        let with = |l: Step| Macro { screen: Rect::default(), ..mac([vec![l], press.to_vec()].concat()) };
        // It shows up at 300 ms (near enough to the colour picked): the click follows.
        let mut f = Fake::new(Arc::default());
        f.paint = Some((300, [245, 45, 38]));
        assert_eq!(player(&f, &with(look(false, 2000, false)), 1.0, 1).0, End::Done);
        assert_eq!(downs(&f), [300]);
        // It never does: it stops, or goes on.
        let f = Fake::new(Arc::default());
        assert_eq!(player(&f, &with(look(false, 500, false)), 1.0, 1).0, End::Failed("Stopped at step 1: the spot at 10, 10 didn't show the colour in 0.5 seconds.".into()));
        assert!(f.sent().is_empty());
        let f = Fake::new(Arc::default());
        assert_eq!(player(&f, &with(look(false, 500, true)), 4.0, 1).0, End::Done);
        assert_eq!(downs(&f), [500], "the wait is real time, at any speed");
        // Until it's gone.
        let mut f = Fake::new(Arc::default());
        f.paint = Some((0, red));
        assert_eq!(player(&f, &with(look(true, 1000, false)), 1.0, 1).0, End::Failed("Stopped at step 1: the spot at 10, 10 still showed its colour after 1 second.".into()));
        let f = Fake::new(Arc::default());
        assert_eq!(player(&f, &with(look(true, 1000, false)), 1.0, 1).0, End::Done, "black isn't red");
        assert_eq!(downs(&f), [0]);
    }

    #[test]
    fn the_engine_plays_a_recording_in_its_window_or_says_to_open_it() {
        with_temp_data_dir(|| {
            let win = super::super::WinMark { app: "game.exe".into(), rect: Rect { x: 0, y: 0, w: 960, h: 540 } };
            let m = Macro { id: super::super::new_id(), screen: Rect::default(), win: Some(win), ..mac(vec![Step::Down { b: Button::Left, x: 480, y: 270, wait: 0 }, Step::Up { b: Button::Left, x: 480, y: 270, wait: 10 }]) };
            super::super::save(&m).unwrap();
            let e = engine(Fake::new(Arc::default()));
            assert_eq!(e.play(Some(&m.id), false).unwrap_err(), "Open game first: this recording follows its window. Or turn off \u{201c}Follow its window\u{201d} to play it on the whole screen.");
            let mut f = Fake::new(Arc::default());
            f.window = Some((7, Rect { x: 200, y: 100, w: 1440, h: 810 }));
            let shared = Arc::new(f);
            let clock = shared.clock.clone();
            let e: &'static Engine = Box::leak(Box::new(Engine::new(shared.clone(), clock)));
            e.play(Some(&m.id), false).unwrap();
            assert_eq!(settle(e).message.as_deref(), Some("Played it once."));
            assert_eq!(*shared.fronted.lock().unwrap(), [7], "brought to the front first");
            assert_eq!(shared.sent()[0], (FRONT_MS, Out::Move(Point { x: 920, y: 505 })));
            // Turned off, it plays on the whole screen.
            super::super::set_follow(&m.id, false).unwrap();
            let e = engine(Fake::new(Arc::default()));
            e.play(Some(&m.id), false).unwrap();
            assert_eq!(settle(e).message.as_deref(), Some("Played it once."));
        });
    }

    #[test]
    fn reads_the_colour_under_the_mouse_but_not_over_kakusei() {
        with_temp_data_dir(|| {
            let mut f = Fake::new(Arc::default());
            f.paint = Some((0, [12, 200, 90]));
            *f.at.lock().unwrap() = Point { x: 400, y: 300 };
            let e = engine(f);
            assert_eq!(e.colour_spot().unwrap(), (Point { x: 400, y: 300 }, [12, 200, 90]));
            let f = Fake::new(Arc::default());
            *f.at.lock().unwrap() = Point { x: 1050, y: 950 };
            assert!(engine(f).colour_spot().unwrap_err().contains("Kakusei's own window"));
        });
    }

    fn engine(f: Fake) -> &'static Engine {
        let clock = f.clock.clone();
        Box::leak(Box::new(Engine::new(Arc::new(f), clock)))
    }

    fn settle(e: &Engine) -> Status {
        for _ in 0..500 {
            let st = e.status();
            if st.mode == Mode::Idle {
                return st;
            }
            std::thread::sleep(Duration::from_millis(2));
        }
        panic!("still running: {:?}", e.status());
    }

    #[test]
    fn the_engine_clicks_records_and_plays() {
        with_temp_data_dir(|| {
            let s = Settings { interval_ms: 20, times: 3, ..Settings::default() };
            super::super::save_settings(&s).unwrap();
            let mut f = Fake::new(Arc::default());
            f.raw = vec![
                Raw::Key { vk: 0x72, scan: 61, ext: false, down: true, t: 5 },
                Raw::Down { b: Button::Left, x: 640, y: 360, t: 900 },
                Raw::Up { b: Button::Left, x: 640, y: 360, t: 950 },
            ];
            let e = engine(f);
            let told = Arc::new(AtomicU64::new(0));
            let t = told.clone();
            e.set_notify(Arc::new(move |_| {
                t.fetch_add(1, Ordering::SeqCst);
            }));

            let st = e.click(true).unwrap();
            assert_eq!(st.mode, Mode::Clicking);
            assert_eq!(st.starts_in_ms, 3000, "started from the window, it waits first");
            let st = settle(e);
            assert_eq!((st.clicks, st.message.as_deref()), (3, Some("Done: 3 clicks, 50 a second.")));
            assert_eq!(st.per_sec, Some(50.0), "after the run: its average");

            super::super::save_settings(&Settings { times: 0, ..s.clone() }).unwrap();
            e.click(false).unwrap();
            assert_eq!(e.record().unwrap_err(), "Stop the clicker first.");
            assert_eq!(e.click(false).unwrap_err(), "Stop the clicker first.");
            e.stop();
            assert_eq!(settle(e).message, None, "stopping isn't news");
            super::super::save_settings(&s).unwrap();

            e.record().unwrap();
            assert_eq!(e.status().recorded, 3);
            let st = e.stop();
            let saved = st.saved.clone().unwrap();
            assert_eq!((saved.name.as_str(), saved.steps, saved.clicks), ("Recording 1", 2, 1), "the F3 hotkey isn't part of it");
            assert_eq!(st.message.as_deref(), Some("Saved \u{201c}Recording 1\u{201d}: 2 steps."));
            assert_eq!(super::super::settings().current.as_deref(), Some(saved.id.as_str()));

            e.play(None, false).unwrap();
            let st = settle(e);
            assert_eq!(st.message.as_deref(), Some("Played it once."));
            assert_eq!(super::super::load(&saved.id).unwrap().plays, 1);
            assert!(told.load(Ordering::SeqCst) >= 6, "the page hears every start and stop");

            assert_eq!(e.play(Some("nope"), false).unwrap_err(), "That recording doesn't exist.");
            assert_eq!(e.apply(), ["F9"], "the fake says F9 is taken");
            assert_eq!(e.status().hotkey_problems, ["F9"]);
            super::super::save_settings(&Settings { hotkeys_on: false, ..super::super::settings() }).unwrap();
            assert!(e.apply().is_empty());
        });
    }

    #[test]
    fn hotkeys_toggle_and_say_what_went_wrong() {
        with_temp_data_dir(|| {
            super::super::save_settings(&Settings { interval_ms: 1000, ..Settings::default() }).unwrap();
            let e = engine(Fake::new(Arc::default()));
            e.hotkey("click");
            assert_eq!(e.status().mode, Mode::Clicking);
            assert_eq!(e.status().starts_in_ms, 0, "hotkeys start at once");
            e.hotkey("play");
            assert_eq!(settle(e).message, None, "any hotkey stops what runs");
            e.hotkey("play");
            assert_eq!(e.status().message.as_deref(), Some("Choose a recording to play first."));
            e.hotkey("record");
            assert_eq!(e.status().mode, Mode::Recording);
            e.hotkey("stop");
            let st = e.status();
            assert_eq!(st.mode, Mode::Idle);
            assert!(st.message.unwrap().starts_with("Nothing was recorded"));
        });
    }

    fn until(what: &str, f: impl Fn() -> bool) {
        for _ in 0..2000 {
            if f() {
                return;
            }
            std::thread::sleep(Duration::from_millis(2));
        }
        panic!("never: {what}");
    }

    #[test]
    fn roblox_stay_awake_notices_roblox_nudges_it_and_stops_when_turned_off() {
        with_temp_data_dir(|| {
            let mut f = Fake::new(Arc::default());
            f.wins = vec![Win { id: 42, front: false, minimized: true }];
            let fake = Arc::new(f);
            let e: &'static Engine = Box::leak(Box::new(Engine::new(fake.clone(), fake.clock.clone())));
            assert!(!e.status().roblox.on, "off until turned on");
            e.apply();
            assert!(fake.nudges.lock().unwrap().is_empty());

            super::super::save_settings(&Settings { roblox_awake: true, roblox_every_min: 2, roblox_nudge: Nudge::Jump, ..Settings::default() }).unwrap();
            e.apply();
            until("two nudges", || fake.nudges.lock().unwrap().len() >= 2);
            let n = fake.nudges.lock().unwrap().clone();
            assert_eq!((n[0].1, n[0].2, n[0].3), (42, Nudge::Jump, true), "behind, so brought forward");
            assert_eq!(n[1].0 - n[0].0, 2 * 60_000, "then every 2 minutes");
            let st = e.status().roblox;
            assert!(st.on && st.open == 1 && st.nudges >= 2);
            assert_eq!(fake.awake.lock().unwrap().first(), Some(&true), "the PC stays awake while Roblox is open");

            super::super::save_settings(&Settings { roblox_awake: false, ..Settings::default() }).unwrap();
            e.apply();
            until("the watch to end", || !e.watching.load(Ordering::SeqCst));
            assert_eq!(fake.awake.lock().unwrap().last(), Some(&false), "and may sleep again after");
            assert_eq!(e.status().roblox.open, 0);
        });
    }

    fn spinner(f: &Fake, s: &spin::Spin) -> (End, spin::Log) {
        let stop = AtomicBool::new(false);
        let skipped = AtomicU64::new(0);
        let screen = Rect { x: 0, y: 0, w: 1920, h: 1080 };
        let look = |p: Point| spin::guard(f, p, screen);
        let run = Run::new(f, f.clock.as_ref(), &stop, &skipped, true).guarded(&look);
        let log = Mutex::new(spin::Log::default());
        let step = AtomicU64::new(0);
        let end = spin::run_spin(s, None, &run, f, &log, &step, &|| {});
        (end, log.into_inner().unwrap())
    }

    fn spin_cfg() -> spin::Spin {
        spin::Spin { at: Some(Point { x: 960, y: 800 }), name_box: Some(NAME_BOX), keep: vec!["Kitsune".into(), "Dragon".into()], settle_ms: 1000, ..spin::Spin::default() }
    }

    #[test]
    fn auto_spin_spins_until_one_on_the_list_and_chimes() {
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""), ("Rock Clan", ""), ("KITSUNE CLAN", ""), ("Dragon", "")];
        let (end, log) = spinner(&f, &spin_cfg());
        assert_eq!(end, End::Done);
        assert_eq!(f.presses(), 3, "stops at the third spin");
        assert_eq!(spin::ended(&log), "Got \u{201c}Kitsune\u{201d} on spin 3 (read \u{201c}KITSUNE CLAN\u{201d}).");
        assert_eq!(f.chimes.load(Ordering::SeqCst), 1);
        assert_eq!(log.history.len(), 3);
        assert!(log.history.iter().all(|s| s.changed));
        let spot = f.sent().iter().find_map(|(_, o)| if let Out::Move(p) = o { Some(*p) } else { None });
        assert_eq!(spot, Some(Point { x: 960, y: 800 }));
        // Waits for each result to settle before reading it.
        let downs: Vec<u64> = f.sent().iter().filter(|(_, o)| matches!(o, Out::Button { down: true, .. })).map(|(t, _)| *t).collect();
        assert!(downs[1] - downs[0] >= 1000, "{downs:?}");
    }

    // 0.35.2: it stopped on names that were only flicking past, and on one misreading.
    #[test]
    fn auto_spin_waits_for_the_box_to_hold_still_and_checks_a_hit_twice() {
        // The game flicks through names for 2 s after each spin; the wait is only 0.5 s.
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""), ("Moss", ""), ("Dragon", "")];
        f.flicker = Some((2000, "Kitsune"));
        let (end, log) = spinner(&f, &spin::Spin { settle_ms: 500, ..spin_cfg() });
        assert_eq!(end, End::Done);
        assert_eq!(f.presses(), 3, "never stopped on a name flicking past");
        assert_eq!(spin::ended(&log), "Got \u{201c}Dragon\u{201d} on spin 3.");
        let names: Vec<_> = log.history.iter().rev().map(|s| s.name.clone().unwrap_or_default()).collect();
        assert_eq!(names, ["Stone", "Moss", "Dragon"]);
        assert!(log.history.iter().all(|s| s.still));

        // Flicking for longer than it waits: read anyway, and said so.
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""), ("Dragon", "")];
        f.flicker = Some((60_000, "Moss"));
        let (_, log) = spinner(&f, &spin::Spin { settle_ms: 500, max_spins: 1, ..spin_cfg() });
        assert!(!log.history[0].still, "the box never held still");

        // Reading slips once and reads a name on the list: checked again, it isn't.
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""), ("Moss", ""), ("Dragon", "")];
        f.slip = Some((2, "Kitsune"));
        let (_, log) = spinner(&f, &spin_cfg());
        assert_eq!(f.presses(), 3, "one slip doesn't stop it");
        assert_eq!(log.history[1].name.as_deref(), Some("Moss"));
        assert!(log.history[1].hit.is_none());
        assert_eq!(log.found.as_ref().map(|s| s.n), Some(3));
    }

    #[test]
    fn auto_spin_stops_at_the_most_spins_and_by_rarity() {
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", "Common"); 10];
        let s = spin::Spin { max_spins: 4, sound: false, ..spin_cfg() };
        let (end, log) = spinner(&f, &s);
        assert_eq!(end, End::Done);
        assert_eq!(f.presses(), 4);
        assert_eq!(spin::ended(&log), "Spun 4 times without getting one on your list.");
        assert_eq!(log.tally, vec![("Stone".to_string(), 4)]);
        assert_eq!(f.chimes.load(Ordering::SeqCst), 0);

        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", "Common"), ("Ember", "Rare"), ("Moss", "Legendery"), ("Kitsune", "Common")];
        let s = spin::Spin { rarity_box: Some(RARITY_BOX), rarities: vec!["Legendary".into(), "Mythic".into()], ..spin_cfg() };
        let (_, log) = spinner(&f, &s);
        assert_eq!(f.presses(), 3, "the rarity hit first");
        assert_eq!(spin::ended(&log), "Got \u{201c}Legendary\u{201d} on spin 3 (read \u{201c}Legendery\u{201d}).");
    }

    #[test]
    fn auto_spin_never_clicks_a_buy_button() {
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""); 5];
        f.under = "Buy 10 Spins";
        let (end, _) = spinner(&f, &spin_cfg());
        assert_eq!(end, End::Failed("Stopped before clicking: the spot says \u{201c}buy\u{201d}. Kakusei never clicks where it might buy something.".into()));
        assert_eq!(f.presses(), 0);
    }

    #[test]
    fn auto_spin_stops_when_spins_change_nothing() {
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""), ("=", ""), ("=", ""), ("=", ""), ("Kitsune", "")];
        let (end, log) = spinner(&f, &spin_cfg());
        assert_eq!(end, End::Done);
        assert_eq!(f.presses(), 4, "three spins that changed nothing");
        assert!(spin::ended(&log).starts_with("Stopped: 3 spins in a row changed nothing in the box."));
        assert!(!log.history[0].changed);

        // A buy prompt appeared: stops after the first spin that changed nothing.
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""), ("=", ""), ("Kitsune", "")];
        f.around = "Buy item  Would you like to buy 10 spins for 99 Robux?";
        let (_, log) = spinner(&f, &spin_cfg());
        assert_eq!(f.presses(), 2);
        assert_eq!(spin::ended(&log), "Stopped: the spin changed nothing and the screen says \u{201c}robux\u{201d}, so a buy prompt may be open. Kakusei never clicks to buy.");

        // Turned off, it keeps going.
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""), ("=", ""), ("=", ""), ("=", ""), ("Kitsune", "")];
        let (_, log) = spinner(&f, &spin::Spin { stuck_stop: false, ..spin_cfg() });
        assert_eq!(log.found.as_ref().map(|s| s.n), Some(5));
    }

    #[test]
    fn auto_spin_can_press_a_key_and_be_stopped_by_the_corner() {
        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""), ("Kitsune", "")];
        let (_, log) = spinner(&f, &spin::Spin { how: spin::How::Key, key: "E".into(), ..spin_cfg() });
        assert_eq!(log.found.as_ref().map(|s| s.n), Some(2));
        assert!(f.sent().iter().any(|(_, o)| *o == Out::Key { vk: 0x45, scan: 0x12, ext: false, down: true }));
        assert!(f.sent().iter().all(|(_, o)| !matches!(o, Out::Button { .. })));

        let mut f = Fake::new(Arc::default());
        f.rolls = vec![("Stone", ""); 50];
        f.corner_at = Some(2500);
        let (end, _) = spinner(&f, &spin_cfg());
        assert_eq!(end, End::Corner);
    }

    #[test]
    fn the_engine_spins_from_the_hotkey_and_family_controls_can_stop_it() {
        with_temp_data_dir(|| {
            let s = Settings { spin: spin_cfg(), ..Settings::default() };
            super::super::save_settings(&s).unwrap();
            let mut f = Fake::new(Arc::default());
            f.rolls = vec![("Stone", ""), ("Dragon", "")];
            let e = engine(f);
            e.hotkey("spin");
            let st = settle(e);
            assert_eq!(st.message.as_deref(), Some("Got \u{201c}Dragon\u{201d} on spin 2."));
            assert_eq!(st.spin.spins, 2);
            assert_eq!(st.spin.max, 100);
            assert_eq!(st.spin.found.as_ref().map(|s| s.n), Some(2));
            // Not ready: says what's missing.
            super::super::save_settings(&Settings::default()).unwrap();
            assert_eq!(e.spin(false).unwrap_err(), "Pick where the spin button is first.");
        });
    }

    #[test]
    fn settings_from_0_35_0_move_record_off_f8() {
        let mut old = Settings { version: 0, ..Settings::default() };
        old.hotkeys.record = Hotkey::plain("F8");
        super::super::migrate(&mut old);
        assert_eq!(old.hotkeys.record.key, "F3");
        assert_eq!(old.hotkeys.spin.key, "F4");
        assert_eq!(old.version, super::super::SETTINGS_VERSION);
        // Someone who already had F3 and F4: other free keys.
        let mut taken = Settings { version: 0, ..Settings::default() };
        taken.hotkeys.record = Hotkey::plain("F8");
        taken.hotkeys.click = Hotkey::plain("F3");
        taken.hotkeys.play = Hotkey::plain("F4");
        super::super::migrate(&mut taken);
        assert_eq!(taken.hotkeys.record.key, "F2");
        assert!(super::super::check_settings(&taken).is_ok(), "{:?}", super::super::check_settings(&taken));
        // A record key they chose themselves stays.
        let mut mine = Settings { version: 0, ..Settings::default() };
        mine.hotkeys.record = Hotkey::plain("Home");
        super::super::migrate(&mut mine);
        assert_eq!(mine.hotkeys.record.key, "Home");
    }

    #[test]
    fn not_on_windows_it_says_so() {
        if cfg!(windows) {
            return;
        }
        let st = global().status();
        assert!(!st.works_here);
        assert_eq!(global().record().unwrap_err(), "The auto clicker works on Windows.");
    }
}
