//! The auto clicker (連打) and the recorder (型): Kakusei clicks for you, or
//! records what you do with the mouse and keys and plays it back, in any app
//! or game on this PC.
//!
//! This module is what's kept and checked: the settings, the recordings
//! ("macros") and their file. [`engine`] runs them; `windows` is the real
//! mouse, keyboard, hotkeys and recording hooks.
//!
//! Recording happens only between Record and Stop, with the recording light
//! on. Kakusei's own windows are never recorded, and nor is input Kakusei
//! sends itself. Recordings are encrypted on this PC (DPAPI, as the saved keys
//! are), and Ask Kakusei only ever sees counts.

pub mod awake;
pub mod engine;
pub mod spin;
#[cfg(windows)]
pub mod windows;

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::changes::{data_dir, now_unix};

/// The fastest the clicker clicks: once a millisecond.
pub const INTERVAL_MIN_MS: u64 = 1;
/// The slowest: once a day.
pub const INTERVAL_MAX_MS: u64 = 24 * 3600 * 1000;
pub const TIMES_MAX: u32 = 10_000_000;
pub const LOOPS_MAX: u32 = 100_000;
pub const SPEED_MIN: f64 = 0.1;
pub const SPEED_MAX: f64 = 100.0;
/// The most steps one recording keeps (about an hour of busy mouse work).
pub const STEPS_MAX: usize = 100_000;
pub const MACROS_MAX: usize = 200;
pub const NAME_MAX: usize = 60;
/// The longest wait between two steps: an hour.
pub const WAIT_MAX_MS: u32 = 3_600_000;
/// Screen positions beyond this are nonsense (and keep sums from overflowing).
pub const COORD_MAX: i32 = 100_000;
/// A `.kakusei-macro` file is read only up to this size.
pub const FILE_MAX: u64 = 20 * 1024 * 1024;
/// Moves closer together than this are thinned out of a recording.
pub const MOVE_GAP_MS: u64 = 8;
/// The most spots the clicker clicks in turn.
pub const SPOTS_MAX: usize = 50;
/// The longest the clicker runs with a time limit: a day.
pub const FOR_MAX_S: u64 = 24 * 3600;
/// The longest every press of a recording can be made to last.
pub const PRESS_MIN_MAX_MS: u64 = 200;
/// A colour wait in a recording waits at least this long, and at most an hour.
pub const LOOK_MIN_MS: u32 = 100;
/// The longest app file name a recording keeps.
pub const APP_MAX: usize = 120;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Button {
    Left,
    Right,
    Middle,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}

/// What the clicker presses (since 0.35.3).
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum Press {
    #[default]
    Button,
    Key,
}

/// One of the spots the clicker clicks in turn (since 0.35.3).
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Spot {
    pub x: i32,
    pub y: i32,
    pub button: Button,
    /// How long to wait after clicking here; None: the time between clicks.
    #[serde(default)]
    pub wait_ms: Option<u64>,
}

impl Spot {
    pub fn point(&self) -> Point {
        Point { x: self.x, y: self.y }
    }
}

/// Keys the clicker can press (since 0.35.3): (name, virtual key, scan code,
/// extended). Scan codes are the key's place on the keyboard, which is what games read.
pub const CLICK_KEYS: &[(&str, u16, u16, bool)] = &[
    ("A", 0x41, 0x1E, false), ("B", 0x42, 0x30, false), ("C", 0x43, 0x2E, false), ("D", 0x44, 0x20, false), ("E", 0x45, 0x12, false),
    ("F", 0x46, 0x21, false), ("G", 0x47, 0x22, false), ("H", 0x48, 0x23, false), ("I", 0x49, 0x17, false), ("J", 0x4A, 0x24, false),
    ("K", 0x4B, 0x25, false), ("L", 0x4C, 0x26, false), ("M", 0x4D, 0x32, false), ("N", 0x4E, 0x31, false), ("O", 0x4F, 0x18, false),
    ("P", 0x50, 0x19, false), ("Q", 0x51, 0x10, false), ("R", 0x52, 0x13, false), ("S", 0x53, 0x1F, false), ("T", 0x54, 0x14, false),
    ("U", 0x55, 0x16, false), ("V", 0x56, 0x2F, false), ("W", 0x57, 0x11, false), ("X", 0x58, 0x2D, false), ("Y", 0x59, 0x15, false),
    ("Z", 0x5A, 0x2C, false), ("1", 0x31, 0x02, false), ("2", 0x32, 0x03, false), ("3", 0x33, 0x04, false), ("4", 0x34, 0x05, false),
    ("5", 0x35, 0x06, false), ("6", 0x36, 0x07, false), ("7", 0x37, 0x08, false), ("8", 0x38, 0x09, false), ("9", 0x39, 0x0A, false),
    ("0", 0x30, 0x0B, false), ("Space", 0x20, 0x39, false), ("Enter", 0x0D, 0x1C, false), ("Tab", 0x09, 0x0F, false),
    ("Backspace", 0x08, 0x0E, false), ("Esc", 0x1B, 0x01, false), ("Shift", 0xA0, 0x2A, false), ("Ctrl", 0xA2, 0x1D, false),
    ("Up", 0x26, 0x48, true), ("Down", 0x28, 0x50, true), ("Left", 0x25, 0x4B, true), ("Right", 0x27, 0x4D, true),
    ("F1", 0x70, 0x3B, false), ("F2", 0x71, 0x3C, false), ("F3", 0x72, 0x3D, false), ("F4", 0x73, 0x3E, false), ("F5", 0x74, 0x3F, false),
    ("F6", 0x75, 0x40, false), ("F7", 0x76, 0x41, false), ("F8", 0x77, 0x42, false), ("F9", 0x78, 0x43, false), ("F10", 0x79, 0x44, false),
    ("F11", 0x7A, 0x57, false), ("F12", 0x7B, 0x58, false),
];

/// A key the clicker can press: (virtual key, scan code, extended).
pub fn click_key(name: &str) -> Option<(u16, u16, bool)> {
    CLICK_KEYS.iter().find(|(n, ..)| *n == name).map(|(_, vk, scan, ext)| (*vk, *scan, *ext))
}

/// The whole desktop, every screen together, in pixels.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

impl Default for Rect {
    fn default() -> Self {
        Rect { x: 0, y: 0, w: 1920, h: 1080 }
    }
}

/// A key that starts or stops something from any app, with Ctrl, Alt or Shift.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Hotkey {
    pub key: String,
    #[serde(default)]
    pub ctrl: bool,
    #[serde(default)]
    pub alt: bool,
    #[serde(default)]
    pub shift: bool,
}

impl Hotkey {
    pub(crate) fn plain(key: &str) -> Self {
        Hotkey { key: key.into(), ctrl: false, alt: false, shift: false }
    }
    /// As people write it: "Ctrl+Shift+F8".
    pub fn label(&self) -> String {
        let mut s = String::new();
        if self.ctrl {
            s.push_str("Ctrl+");
        }
        if self.alt {
            s.push_str("Alt+");
        }
        if self.shift {
            s.push_str("Shift+");
        }
        s.push_str(&self.key);
        s
    }
}

/// The keys a hotkey can use, and their Windows key codes. Letters and numbers
/// aren't here: a hotkey takes its key away from every app, and those are typed.
pub const HOTKEY_KEYS: &[(&str, u16)] = &[
    ("F1", 0x70),
    ("F2", 0x71),
    ("F3", 0x72),
    ("F4", 0x73),
    ("F5", 0x74),
    ("F6", 0x75),
    ("F7", 0x76),
    ("F8", 0x77),
    ("F9", 0x78),
    ("F10", 0x79),
    ("F11", 0x7A),
    ("F12", 0x7B),
    ("Pause", 0x13),
    ("ScrollLock", 0x91),
    ("Insert", 0x2D),
    ("Home", 0x24),
    ("End", 0x23),
    ("PageUp", 0x21),
    ("PageDown", 0x22),
];

pub fn vk_of(key: &str) -> Option<u16> {
    HOTKEY_KEYS.iter().find(|(k, _)| *k == key).map(|(_, v)| *v)
}

/// The keys that only change other keys (Shift, Ctrl, Alt and the Windows keys).
pub fn is_modifier(vk: u16) -> bool {
    matches!(vk, 0x10 | 0x11 | 0x12 | 0x5B | 0x5C | 0xA0..=0xA5)
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Hotkeys {
    /// Starts and stops the clicker.
    pub click: Hotkey,
    /// Starts and stops a recording.
    pub record: Hotkey,
    /// Plays the chosen recording, and stops it.
    pub play: Hotkey,
    /// Stops whatever is running.
    pub stop: Hotkey,
    /// Starts and stops auto-spin.
    #[serde(default = "spin_key")]
    pub spin: Hotkey,
}

fn spin_key() -> Hotkey {
    Hotkey::plain("F4")
}

impl Default for Hotkeys {
    fn default() -> Self {
        // Not F5, F7, F8, F11 or F12: Kakusei's own game window uses them.
        Hotkeys { click: Hotkey::plain("F6"), record: Hotkey::plain("F3"), play: Hotkey::plain("F9"), stop: Hotkey::plain("F10"), spin: spin_key() }
    }
}

impl Hotkeys {
    pub fn all(&self) -> [(&'static str, &Hotkey); 5] {
        [("click", &self.click), ("record", &self.record), ("play", &self.play), ("spin", &self.spin), ("stop", &self.stop)]
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Time between clicks.
    pub interval_ms: u64,
    pub button: Button,
    /// Two clicks each time instead of one.
    pub double: bool,
    /// How many clicks, then stop; 0 clicks until stopped.
    pub times: u32,
    /// Where to click; None clicks wherever the mouse is.
    pub at: Option<Point>,
    /// A random bit added to or taken from each wait, so clicks aren't evenly spaced.
    pub jitter_ms: u64,
    /// How long each click holds the button down (some games miss clicks that are too short).
    #[serde(default)]
    pub hold_ms: u64,
    /// Started from Kakusei's window (not a hotkey), wait this many seconds
    /// first, to get to the game.
    #[serde(default = "three")]
    pub delay_s: u64,
    pub hotkeys_on: bool,
    pub hotkeys: Hotkeys,
    /// Flinging the mouse into the top-left corner of the screen stops everything.
    pub corner_stop: bool,
    /// How fast a recording plays: 1 as recorded, 2 twice as fast.
    pub speed: f64,
    /// How many times a recording plays; 0 plays it until stopped.
    pub loops: u32,
    /// Record where the mouse goes, or only where it clicks.
    pub record_moves: bool,
    /// Record the keys pressed.
    pub record_keys: bool,
    /// Show the tiny bar over other windows while something runs.
    pub bar: bool,
    /// The recording the Play hotkey plays.
    pub current: Option<String>,
    /// Roblox stay-awake: keeps Roblox from disconnecting you after 20 idle minutes.
    #[serde(default)]
    pub roblox_awake: bool,
    /// Nudge Roblox when it has heard nothing for this many minutes.
    #[serde(default = "fifteen")]
    pub roblox_every_min: u64,
    #[serde(default)]
    pub roblox_nudge: awake::Nudge,
    /// Bring Roblox to the front for a moment when it's behind another window.
    #[serde(default = "yes")]
    pub roblox_switch: bool,
    /// Keep the PC from going to sleep while Roblox is open.
    #[serde(default = "yes")]
    pub roblox_no_sleep: bool,
    /// Auto-spin: spin until a box on the screen reads what you're after.
    #[serde(default)]
    pub spin: spin::Spin,
    /// 0: made by 0.35.0, whose Record hotkey (F8) was the game window's quick load.
    #[serde(default)]
    pub version: u32,
    /// Press a mouse button or a key (since 0.35.3).
    #[serde(default)]
    pub press: Press,
    /// The key it presses, by name (one of [`CLICK_KEYS`]).
    #[serde(default = "e_key")]
    pub key: String,
    /// Hold the button or key down until stopped, instead of clicking (since 0.35.3).
    #[serde(default)]
    pub hold_down: bool,
    /// Stop after this many seconds; 0: no time limit (since 0.35.3).
    #[serde(default)]
    pub for_s: u64,
    /// Click [`Settings::spots`] in turn instead of one spot (since 0.35.3).
    #[serde(default)]
    pub in_turn: bool,
    #[serde(default)]
    pub spots: Vec<Spot>,
    /// After each click at a spot, put the mouse back where it was (since 0.35.3).
    #[serde(default)]
    pub mouse_back: bool,
    /// Playing a recording, every press lasts at least this long (since
    /// 0.35.3): some games miss quicker ones.
    #[serde(default)]
    pub press_min_ms: u64,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            interval_ms: 100,
            button: Button::Left,
            double: false,
            times: 0,
            at: None,
            jitter_ms: 0,
            hold_ms: 0,
            delay_s: 3,
            hotkeys_on: true,
            hotkeys: Hotkeys::default(),
            corner_stop: true,
            speed: 1.0,
            loops: 1,
            record_moves: true,
            record_keys: true,
            bar: true,
            current: None,
            roblox_awake: false,
            roblox_every_min: 15,
            roblox_nudge: awake::Nudge::Move,
            roblox_switch: true,
            roblox_no_sleep: true,
            spin: spin::Spin::default(),
            version: SETTINGS_VERSION,
            press: Press::Button,
            key: e_key(),
            hold_down: false,
            for_s: 0,
            in_turn: false,
            spots: vec![],
            mouse_back: false,
            press_min_ms: 0,
        }
    }
}

fn e_key() -> String {
    "E".into()
}

fn three() -> u64 {
    3
}

fn fifteen() -> u64 {
    15
}

fn yes() -> bool {
    true
}

pub const SETTINGS_VERSION: u32 = 1;

/// Settings from 0.35.0: Record moves off F8 (quick load in Kakusei's own game
/// window), and the new Spin hotkey takes a key nothing else has.
pub fn migrate(s: &mut Settings) {
    if s.version >= SETTINGS_VERSION {
        return;
    }
    s.version = SETTINGS_VERSION;
    let others = |s: &Settings, me: &str| s.hotkeys.all().iter().filter(|(w, _)| *w != me).map(|(_, h)| (*h).clone()).collect::<Vec<Hotkey>>();
    if s.hotkeys.record == Hotkey::plain("F8") {
        if let Some(k) = ["F3", "F2", "Pause"].iter().map(|k| Hotkey::plain(k)).find(|k| !others(s, "record").contains(k)) {
            s.hotkeys.record = k;
        }
    }
    if others(s, "spin").contains(&s.hotkeys.spin) {
        if let Some(k) = ["F4", "F2", "F3", "Pause", "ScrollLock", "Insert"].iter().map(|k| Hotkey::plain(k)).find(|k| !others(s, "spin").contains(k)) {
            s.hotkeys.spin = k;
        }
    }
}

pub const HOLD_MAX_MS: u64 = 1000;
pub const DELAY_MAX_S: u64 = 10;

fn point_ok(p: Point) -> bool {
    p.x.abs() <= COORD_MAX && p.y.abs() <= COORD_MAX
}

pub fn check_settings(s: &Settings) -> Result<(), String> {
    if !(INTERVAL_MIN_MS..=INTERVAL_MAX_MS).contains(&s.interval_ms) {
        return Err("The time between clicks must be from 1 millisecond to 24 hours.".into());
    }
    if s.jitter_ms > s.interval_ms / 2 {
        return Err("The random bit can be at most half the time between clicks.".into());
    }
    let presses = if s.double { 2 } else { 1 };
    if s.hold_ms > HOLD_MAX_MS || (s.hold_ms > 0 && s.hold_ms * presses >= s.interval_ms) {
        return Err("Holding each click must be shorter than the time between clicks, and at most a second.".into());
    }
    if s.spots.len() > SPOTS_MAX {
        return Err(format!("At most {SPOTS_MAX} spots in turn."));
    }
    for (i, p) in s.spots.iter().enumerate() {
        if !point_ok(p.point()) {
            return Err(format!("Spot {} isn't on any screen.", i + 1));
        }
        if let Some(w) = p.wait_ms {
            if !(INTERVAL_MIN_MS..=INTERVAL_MAX_MS).contains(&w) {
                return Err(format!("The wait after spot {} must be from 1 millisecond to 24 hours.", i + 1));
            }
            if s.hold_ms > 0 && s.hold_ms * presses >= w {
                return Err(format!("The wait after spot {} must be longer than holding its click.", i + 1));
            }
        }
    }
    if s.for_s > FOR_MAX_S {
        return Err("Stop after at most 24 hours.".into());
    }
    if s.press_min_ms > PRESS_MIN_MAX_MS {
        return Err(format!("Each press can be made to last at most {PRESS_MIN_MAX_MS} ms."));
    }
    if click_key(&s.key).is_none() {
        return Err(format!("{} isn't a key the clicker can press: pick one from the list.", s.key));
    }
    if s.delay_s > DELAY_MAX_S {
        return Err(format!("Wait at most {DELAY_MAX_S} seconds before starting."));
    }
    if !(awake::EVERY_MIN_MIN..=awake::EVERY_MIN_MAX).contains(&s.roblox_every_min) {
        return Err("Nudge Roblox every 1 to 19 minutes: it disconnects after 20.".into());
    }
    if s.times > TIMES_MAX {
        return Err(format!("At most {TIMES_MAX} clicks at a time."));
    }
    if s.at.is_some_and(|p| !point_ok(p)) {
        return Err("That spot isn't on any screen.".into());
    }
    if !s.speed.is_finite() || !(SPEED_MIN..=SPEED_MAX).contains(&s.speed) {
        return Err("Play speed must be from 0.1× to 100×.".into());
    }
    if s.loops > LOOPS_MAX {
        return Err(format!("At most {LOOPS_MAX} times in a row."));
    }
    let keys = s.hotkeys.all();
    for (_, h) in keys {
        if vk_of(&h.key).is_none() {
            return Err(format!("{} can't be a hotkey: pick F1 to F12, Pause, Scroll Lock, Insert, Home, End, Page Up or Page Down.", h.key));
        }
    }
    for (i, (_, a)) in keys.iter().enumerate() {
        if keys[i + 1..].iter().any(|(_, b)| a == b) {
            return Err(format!("{} is used twice: each hotkey needs its own key.", a.label()));
        }
    }
    // Pressing a hotkey's own key would stop the clicker (or start something else).
    if s.press == Press::Key && s.hotkeys_on {
        if let Some((_, h)) = keys.iter().find(|(_, h)| !h.ctrl && !h.alt && !h.shift && h.key == s.key) {
            return Err(format!("{} is one of Kakusei's hotkeys: pressing it would stop the clicker. Pick another key, or give that hotkey another key.", h.label()));
        }
    }
    if let Some(id) = &s.current {
        if !id_ok(id) {
            return Err("That recording doesn't exist.".into());
        }
    }
    spin::check(&s.spin)
}

// ---------------------------------------------------------------- recordings

/// One thing a recording does, after waiting `wait` milliseconds since the last.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum Step {
    /// The mouse goes to a spot.
    Move { x: i32, y: i32, wait: u32 },
    /// A mouse button goes down at a spot.
    Down { b: Button, x: i32, y: i32, wait: u32 },
    Up { b: Button, x: i32, y: i32, wait: u32 },
    /// The wheel turns: 120 a notch, down is negative; `h` is the sideways wheel.
    Scroll { d: i32, h: bool, wait: u32 },
    /// A key goes down or up. `scan` is the key's place on the keyboard (what
    /// games read); `ext` marks the extended keys (arrows, right Ctrl and so on).
    Key { vk: u16, scan: u16, ext: bool, down: bool, wait: u32 },
    /// Waits until a spot shows a colour, or (`gone`) until it no longer does,
    /// for at most `max` milliseconds (since 0.35.3). If it never does, the
    /// recording stops, or (`go`) goes on.
    Look {
        x: i32,
        y: i32,
        rgb: spin::Rgb,
        #[serde(default)]
        gone: bool,
        max: u32,
        #[serde(default)]
        go: bool,
        wait: u32,
    },
}

impl Step {
    pub fn wait(&self) -> u32 {
        match self {
            Step::Move { wait, .. } | Step::Down { wait, .. } | Step::Up { wait, .. } | Step::Scroll { wait, .. } | Step::Key { wait, .. } | Step::Look { wait, .. } => *wait,
        }
    }
    pub fn set_wait(&mut self, w: u32) {
        match self {
            Step::Move { wait, .. } | Step::Down { wait, .. } | Step::Up { wait, .. } | Step::Scroll { wait, .. } | Step::Key { wait, .. } | Step::Look { wait, .. } => *wait = w,
        }
    }
    pub fn point(&self) -> Option<Point> {
        match self {
            Step::Move { x, y, .. } | Step::Down { x, y, .. } | Step::Up { x, y, .. } | Step::Look { x, y, .. } => Some(Point { x: *x, y: *y }),
            _ => None,
        }
    }
}

/// A recording: what was done, in order, and the desktop it was done on.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Macro {
    pub id: String,
    pub name: String,
    /// When it was made, in seconds since 1970.
    pub made: u64,
    /// The desktop when it was recorded; on a different one, spots are scaled to fit.
    pub screen: Rect,
    pub steps: Vec<Step>,
    #[serde(default)]
    pub plays: u32,
    /// The app window it was recorded in (since 0.35.3).
    #[serde(default)]
    pub win: Option<WinMark>,
    /// Played back, its spots move and resize with that window.
    #[serde(default = "yes")]
    pub follow: bool,
}

/// The window a recording was made in: its program's file name and where the
/// inside of the window was, on the whole desktop.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WinMark {
    pub app: String,
    pub rect: Rect,
}

impl WinMark {
    /// The app as people know it: "RobloxPlayerBeta", without ".exe".
    pub fn name(&self) -> &str {
        let a = self.app.as_str();
        a.len().checked_sub(4).filter(|&i| a.is_char_boundary(i) && a[i..].eq_ignore_ascii_case(".exe")).map_or(a, |i| &a[..i])
    }
}

/// What the recording hooks took: what was done, whether it filled up, and the
/// window the first press went into.
#[derive(Clone, Debug, Default)]
pub struct Taken {
    pub raw: Vec<Raw>,
    pub full: bool,
    pub win: Option<WinMark>,
}

/// A recording as the list shows it, without its steps.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub id: String,
    pub name: String,
    pub made: u64,
    pub steps: usize,
    /// Mouse clicks (buttons going down).
    pub clicks: usize,
    /// Keys pressed (keys going down).
    pub keys: usize,
    /// How long it takes at 1×, in milliseconds.
    pub ms: u64,
    pub plays: u32,
    /// The app it was recorded in, and whether it follows that app's window.
    pub app: Option<String>,
    pub follow: bool,
    /// Its colour waits.
    pub looks: usize,
}

impl Macro {
    pub fn summary(&self) -> Summary {
        Summary {
            id: self.id.clone(),
            name: self.name.clone(),
            made: self.made,
            steps: self.steps.len(),
            clicks: self.steps.iter().filter(|s| matches!(s, Step::Down { .. })).count(),
            keys: self.steps.iter().filter(|s| matches!(s, Step::Key { down: true, .. })).count(),
            ms: duration_ms(&self.steps),
            plays: self.plays,
            app: self.win.as_ref().map(|w| w.name().to_string()),
            follow: self.follow && self.win.is_some(),
            looks: self.steps.iter().filter(|s| matches!(s, Step::Look { .. })).count(),
        }
    }
}

pub fn duration_ms(steps: &[Step]) -> u64 {
    steps.iter().map(|s| s.wait() as u64).sum()
}

/// Ids are made by Kakusei; this keeps one from ever being a path.
pub fn id_ok(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

pub fn clean_name(name: &str) -> Result<String, String> {
    let n: String = name.chars().filter(|c| !c.is_control()).collect::<String>().trim().to_string();
    if n.is_empty() {
        return Err("Give the recording a name.".into());
    }
    if n.chars().count() > NAME_MAX {
        return Err(format!("A name can be at most {NAME_MAX} letters."));
    }
    Ok(n)
}

pub fn check_macro(m: &Macro) -> Result<(), String> {
    if !id_ok(&m.id) {
        return Err("That recording's id isn't valid.".into());
    }
    clean_name(&m.name)?;
    if m.steps.is_empty() {
        return Err("A recording needs at least one step.".into());
    }
    if m.steps.len() > STEPS_MAX {
        return Err(format!("A recording can have at most {STEPS_MAX} steps."));
    }
    let rect_ok = |r: Rect| (1..=COORD_MAX).contains(&r.w) && (1..=COORD_MAX).contains(&r.h) && point_ok(Point { x: r.x, y: r.y });
    if !rect_ok(m.screen) {
        return Err("The recording's screen size isn't valid.".into());
    }
    if let Some(w) = &m.win {
        let app_ok = !w.app.trim().is_empty() && w.app.chars().count() <= APP_MAX && !w.app.chars().any(|c| c.is_control() || matches!(c, '\\' | '/' | ':'));
        if !app_ok || !rect_ok(w.rect) {
            return Err("The window the recording was made in isn't valid.".into());
        }
    }
    for (i, s) in m.steps.iter().enumerate() {
        let n = i + 1;
        if s.wait() > WAIT_MAX_MS {
            return Err(format!("Step {n} waits more than an hour."));
        }
        if s.point().is_some_and(|p| !point_ok(p)) {
            return Err(format!("Step {n} is off every screen."));
        }
        match s {
            Step::Scroll { d, .. } if d.abs() > 120 * 100 => return Err(format!("Step {n} turns the wheel too far.")),
            Step::Key { vk, .. } if *vk == 0 || *vk > 254 => return Err(format!("Step {n} isn't a key.")),
            Step::Look { max, .. } if !(LOOK_MIN_MS..=WAIT_MAX_MS).contains(max) => return Err(format!("Step {n} must wait for its colour from a tenth of a second to an hour.")),
            _ => {}
        }
    }
    Ok(())
}

/// Moves a recorded spot onto this desktop: the same spot if it's the same
/// desktop, else the same place in proportion.
pub fn fit(p: Point, from: Rect, to: Rect) -> Point {
    if from == to {
        return p;
    }
    let sx = |v: i32| to.x as i64 + (v as i64 - from.x as i64) * to.w as i64 / from.w.max(1) as i64;
    let sy = |v: i32| to.y as i64 + (v as i64 - from.y as i64) * to.h as i64 / from.h.max(1) as i64;
    Point { x: sx(p.x) as i32, y: sy(p.y) as i32 }
}

/// A desktop spot as Windows' SendInput reads it: 0 to 65535 across the
/// whole desktop, every screen together.
pub fn absolute(p: Point, r: Rect) -> (i32, i32) {
    let n = |v: i32, o: i32, len: i32| {
        let span = (len as i64 - 1).max(1);
        (((v as i64 - o as i64) * 65535 + span / 2) / span).clamp(0, 65535) as i32
    };
    (n(p.x, r.x, r.w), n(p.y, r.y, r.h))
}

/// What the recording hooks hand over, with the time in milliseconds.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Raw {
    Move { x: i32, y: i32, t: u64 },
    Down { b: Button, x: i32, y: i32, t: u64 },
    Up { b: Button, x: i32, y: i32, t: u64 },
    Scroll { d: i32, h: bool, t: u64 },
    Key { vk: u16, scan: u16, ext: bool, down: bool, t: u64 },
}

impl Raw {
    /// The same, at another time.
    pub fn at(mut self, at: u64) -> Raw {
        match &mut self {
            Raw::Move { t, .. } | Raw::Down { t, .. } | Raw::Up { t, .. } | Raw::Scroll { t, .. } | Raw::Key { t, .. } => *t = at,
        }
        self
    }
    fn t(&self) -> u64 {
        match self {
            Raw::Move { t, .. } | Raw::Down { t, .. } | Raw::Up { t, .. } | Raw::Scroll { t, .. } | Raw::Key { t, .. } => *t,
        }
    }
}

/// What to keep of a recording.
#[derive(Clone, Debug, Default)]
pub struct Keep {
    pub moves: bool,
    pub keys: bool,
    /// The hotkeys' keys: pressing Stop isn't part of what was recorded.
    pub skip: Vec<u16>,
}

/// Turns what the hooks saw into steps: each with its wait since the last
/// (the first starts at once), moves thinned to one every [`MOVE_GAP_MS`] (and
/// always the one before a click), the hotkeys left out, and the Ctrl or Shift
/// of a hotkey at the very start or end too.
pub fn from_raw(raw: &[Raw], keep: &Keep) -> Vec<Step> {
    let wanted: Vec<&Raw> = raw
        .iter()
        .filter(|r| match r {
            Raw::Move { .. } => keep.moves,
            Raw::Key { vk, .. } => keep.keys && !keep.skip.contains(vk),
            _ => true,
        })
        .collect();
    // The modifiers of the hotkey that started or stopped the recording.
    let lone_mod = |r: &&Raw| matches!(r, Raw::Key { vk, .. } if is_modifier(*vk));
    let first = wanted.iter().position(|r| !lone_mod(r)).unwrap_or(wanted.len());
    let last = wanted.iter().rposition(|r| !lone_mod(r)).map_or(first, |i| i + 1);
    let wanted = &wanted[first..last.max(first)];

    let mut out: Vec<Step> = Vec::new();
    let Some(first) = wanted.first() else { return out };
    let mut prev = first.t();
    let mut pending: Option<(i32, i32, u64)> = None;
    let push = |out: &mut Vec<Step>, prev: &mut u64, step: Step, t: u64| {
        let mut step = step;
        step.set_wait(t.saturating_sub(*prev).min(WAIT_MAX_MS as u64) as u32);
        *prev = t.max(*prev);
        out.push(step);
    };
    for r in wanted {
        if out.len() >= STEPS_MAX {
            break;
        }
        let t = r.t();
        if let Raw::Move { x, y, t } = r {
            if (out.is_empty() && pending.is_none()) || *t >= prev + MOVE_GAP_MS {
                pending = None;
                push(&mut out, &mut prev, Step::Move { x: *x, y: *y, wait: 0 }, *t);
            } else {
                pending = Some((*x, *y, *t));
            }
            continue;
        }
        if let Some((x, y, pt)) = pending.take() {
            push(&mut out, &mut prev, Step::Move { x, y, wait: 0 }, pt);
        }
        let step = match r {
            Raw::Down { b, x, y, .. } => Step::Down { b: *b, x: *x, y: *y, wait: 0 },
            Raw::Up { b, x, y, .. } => Step::Up { b: *b, x: *x, y: *y, wait: 0 },
            Raw::Scroll { d, h, .. } => Step::Scroll { d: *d, h: *h, wait: 0 },
            Raw::Key { vk, scan, ext, down, .. } => Step::Key { vk: *vk, scan: *scan, ext: *ext, down: *down, wait: 0 },
            Raw::Move { .. } => unreachable!(),
        };
        push(&mut out, &mut prev, step, t);
    }
    if let Some((x, y, pt)) = pending {
        if out.len() < STEPS_MAX {
            push(&mut out, &mut prev, Step::Move { x, y, wait: 0 }, pt);
        }
    }
    out
}

// ---------------------------------------------------------------- what's kept

pub fn dir() -> PathBuf {
    data_dir().join("clicker")
}

fn settings_path() -> PathBuf {
    dir().join("settings.json")
}

fn macros_dir() -> PathBuf {
    dir().join("macros")
}

fn macro_path(id: &str) -> Result<PathBuf, String> {
    if !id_ok(id) {
        return Err("That recording doesn't exist.".into());
    }
    Ok(macros_dir().join(format!("{id}.bin")))
}

pub fn settings() -> Settings {
    let Some(mut s) = fs::read_to_string(settings_path()).ok().and_then(|t| serde_json::from_str::<Settings>(&t).ok()) else {
        return Settings::default();
    };
    if s.version < SETTINGS_VERSION {
        migrate(&mut s);
        let _ = save_settings(&s);
    }
    if check_settings(&s).is_ok() {
        s
    } else {
        Settings::default()
    }
}

pub fn save_settings(s: &Settings) -> Result<(), String> {
    check_settings(s)?;
    fs::create_dir_all(dir()).map_err(|e| format!("Couldn't save the auto clicker's settings: {e}"))?;
    let text = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
    let tmp = settings_path().with_extension("tmp");
    fs::write(&tmp, text).and_then(|_| fs::rename(&tmp, settings_path())).map_err(|e| format!("Couldn't save the auto clicker's settings: {e}"))
}

/// A recording, decrypted. None if it isn't there or isn't this PC's.
pub fn load(id: &str) -> Option<Macro> {
    let bytes = fs::read(macro_path(id).ok()?).ok()?;
    let plain = crate::secret::unseal(&bytes).ok()?;
    let m: Macro = serde_json::from_slice(&plain).ok()?;
    (m.id == id && check_macro(&m).is_ok()).then_some(m)
}

/// Keeps a recording, encrypted. A new one counts against [`MACROS_MAX`].
pub fn save(m: &Macro) -> Result<(), String> {
    check_macro(m)?;
    let p = macro_path(&m.id)?;
    if !p.exists() && list().len() >= MACROS_MAX {
        return Err(format!("You can keep {MACROS_MAX} recordings: delete one first."));
    }
    fs::create_dir_all(macros_dir()).map_err(|e| format!("Couldn't save the recording: {e}"))?;
    let plain = serde_json::to_vec(m).map_err(|e| e.to_string())?;
    let sealed = crate::secret::seal(&plain)?;
    let tmp = p.with_extension("tmp");
    crate::secret::write_owner_only(&tmp, &sealed)?;
    fs::rename(&tmp, &p).map_err(|e| format!("Couldn't save the recording: {e}"))
}

/// Every recording kept, newest first.
pub fn list() -> Vec<Summary> {
    let Ok(rd) = fs::read_dir(macros_dir()) else { return vec![] };
    let mut out: Vec<Summary> = rd
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let id = name.strip_suffix(".bin")?;
            load(id).map(|m| m.summary())
        })
        .collect();
    out.sort_by(|a, b| b.made.cmp(&a.made).then_with(|| a.name.cmp(&b.name)));
    out
}

/// Deletes a recording for good (the page asks first). If the Play hotkey
/// played it, it plays nothing until another is chosen.
pub fn delete(id: &str) -> Result<(), String> {
    match fs::remove_file(macro_path(id)?) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(format!("Couldn't delete the recording: {e}")),
    }
    let mut s = settings();
    if s.current.as_deref() == Some(id) {
        s.current = None;
        save_settings(&s)?;
    }
    Ok(())
}

pub fn rename(id: &str, name: &str) -> Result<(), String> {
    let mut m = load(id).ok_or("That recording doesn't exist.")?;
    m.name = clean_name(name)?;
    save(&m)
}

/// Whether a recording's spots follow the window it was made in.
pub fn set_follow(id: &str, on: bool) -> Result<(), String> {
    let mut m = load(id).ok_or("That recording doesn't exist.")?;
    if on && m.win.is_none() {
        return Err("That recording doesn't know the window it was made in: record it again to have it follow one.".into());
    }
    m.follow = on;
    save(&m)
}

/// Saves a changed recording (steps taken out, waits changed) over the old one.
pub fn replace(m: &Macro) -> Result<(), String> {
    let old = load(&m.id).ok_or("That recording doesn't exist.")?;
    let mut m = m.clone();
    m.name = clean_name(&m.name)?;
    m.made = old.made;
    m.plays = old.plays;
    save(&m)
}

pub fn played(id: &str) {
    if let Some(mut m) = load(id) {
        m.plays = m.plays.saturating_add(1);
        let _ = save(&m);
    }
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

/// A name nobody has used yet: "Recording 3".
pub fn next_name(taken: &[Summary]) -> String {
    (1..).map(|n| format!("Recording {n}")).find(|n| !taken.iter().any(|s| &s.name == n)).unwrap_or_default()
}

// ---------------------------------------------------------------- the file

/// A `.kakusei-macro` file: plain JSON, so it can be read before it's trusted.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MacroFile {
    kakusei: String,
    version: u32,
    name: String,
    screen: Rect,
    steps: Vec<Step>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    win: Option<WinMark>,
    #[serde(default = "yes")]
    follow: bool,
}

/// Version 2 files (since 0.35.3) can hold colour waits.
const FILE_VERSION: u32 = 2;

pub fn to_file(m: &Macro) -> String {
    let version = if m.steps.iter().any(|s| matches!(s, Step::Look { .. })) { FILE_VERSION } else { 1 };
    let f = MacroFile { kakusei: "macro".into(), version, name: m.name.clone(), screen: m.screen, steps: m.steps.clone(), win: m.win.clone(), follow: m.follow };
    serde_json::to_string_pretty(&f).unwrap_or_default()
}

/// Reads a `.kakusei-macro` file into a new recording, checked first.
pub fn from_file(text: &str) -> Result<Macro, String> {
    if text.len() as u64 > FILE_MAX {
        return Err("That file is too big to be a recording.".into());
    }
    let f: MacroFile = serde_json::from_str(text).map_err(|_| "That isn't a Kakusei recording.".to_string())?;
    if f.kakusei != "macro" {
        return Err("That isn't a Kakusei recording.".into());
    }
    if !(1..=FILE_VERSION).contains(&f.version) {
        return Err("That recording was made by a newer Kakusei: update Kakusei to open it.".into());
    }
    let m = Macro { id: new_id(), name: clean_name(&f.name)?, made: now_unix(), screen: f.screen, steps: f.steps, plays: 0, win: f.win, follow: f.follow };
    check_macro(&m)?;
    Ok(m)
}

pub fn export(id: &str, path: &std::path::Path) -> Result<(), String> {
    let m = load(id).ok_or("That recording doesn't exist.")?;
    fs::write(path, to_file(&m)).map_err(|e| format!("Couldn't save {}: {e}", path.display()))
}

pub fn import(path: &std::path::Path) -> Result<Summary, String> {
    let len = fs::metadata(path).map_err(|e| format!("Couldn't open {}: {e}", path.display()))?.len();
    if len > FILE_MAX {
        return Err("That file is too big to be a recording.".into());
    }
    let text = fs::read_to_string(path).map_err(|_| "That isn't a Kakusei recording.".to_string())?;
    let m = from_file(&text)?;
    save(&m)?;
    Ok(m.summary())
}

// ---------------------------------------------------------------- Ask

/// What Ask Kakusei sees: the settings and counts. Never the keys pressed,
/// where anything was clicked, or what the recordings are called.
pub fn for_claude() -> serde_json::Value {
    let s = settings();
    let all = list();
    let st = engine::global().status();
    serde_json::json!({
        "clicker": {
            "intervalMs": s.interval_ms,
            "button": s.button,
            "doubleClick": s.double,
            "clicks": if s.times == 0 { serde_json::json!("until stopped") } else { serde_json::json!(s.times) },
            "where": if s.press == Press::Key { "keys go to the window in front" } else if s.in_turn && !s.spots.is_empty() { "spots in turn" } else if s.at.is_some() { "a spot they picked" } else { "wherever the mouse is" },
            "randomMs": s.jitter_ms,
            "presses": if s.press == Press::Key { "a key" } else { "a mouse button" },
            "holdsItDown": s.hold_down,
            "spotsInTurn": s.spots.len(),
            "putsTheMouseBack": s.mouse_back,
            "stopsAfterSeconds": if s.for_s == 0 { serde_json::json!("no time limit") } else { serde_json::json!(s.for_s) },
            "lastRunClicksASecond": st.per_sec.map(|r| (r * 10.0).round() / 10.0),
        },
        "hotkeysOn": s.hotkeys_on,
        "hotkeys": s.hotkeys.all().map(|(what, h)| serde_json::json!({ "for": what, "key": h.label() })),
        "cornerStop": s.corner_stop,
        "play": { "speed": s.speed, "times": if s.loops == 0 { serde_json::json!("until stopped") } else { serde_json::json!(s.loops) }, "eachPressLastsAtLeastMs": s.press_min_ms },
        "records": { "mouseMoves": s.record_moves, "keys": s.record_keys },
        "robloxStayAwake": {
            "on": s.roblox_awake,
            "everyMinutes": s.roblox_every_min,
            "nudge": s.roblox_nudge,
            "bringsRobloxToFront": s.roblox_switch,
            "keepsPcAwake": s.roblox_no_sleep,
            "robloxWindowsOpen": st.roblox.open,
            "nudgesSinceKakuseiStarted": st.roblox.nudges,
        },
        "autoSpin": {
            "spinsBy": s.spin.how,
            "spinButtonPicked": s.spin.at.is_some(),
            "resultBoxDrawn": s.spin.name_box.is_some(),
            "rarityBoxDrawn": s.spin.rarity_box.is_some(),
            "rarityBy": s.spin.rarity_by,
            "namesOnList": s.spin.keep.len(),
            "raritiesOnList": s.spin.rarities.len(),
            "rarityColourPicked": s.spin.colour.is_some(),
            "waitForResultMs": s.spin.settle_ms,
            "mostSpins": s.spin.max_spins,
            "stopsWhenSpinsChangeNothing": s.spin.stuck_stop,
            "sound": s.spin.sound,
            "notification": s.spin.notify,
            "lastRun": { "spins": st.spin.spins, "gotOne": st.spin.found.is_some() },
        },
        "recordings": all.len(),
        "stepsInAll": all.iter().map(|m| m.steps).sum::<usize>(),
        "keysPressedInAll": all.iter().map(|m| m.keys).sum::<usize>(),
        "clicksInAll": all.iter().map(|m| m.clicks).sum::<usize>(),
        "timesPlayed": all.iter().map(|m| m.plays as u64).sum::<u64>(),
        "recordingsThatFollowTheirWindow": all.iter().filter(|m| m.follow).count(),
        "colourWaitsInAll": all.iter().map(|m| m.looks).sum::<usize>(),
        "now": st.mode,
        "blockedByFamily": blocked(),
    })
}

/// Family controls can turn the auto clicker off on this PC (Kakusei's own
/// rule: nothing outside Kakusei changes).
pub fn blocked() -> bool {
    crate::family::load().ok().flatten().is_some_and(|f| f.settings.block_auto_clicker)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn mac(steps: Vec<Step>) -> Macro {
        Macro { id: new_id(), name: "Farm loop".into(), made: 10, screen: Rect::default(), steps, plays: 0, win: None, follow: true }
    }

    #[test]
    fn settings_are_checked() {
        let ok = Settings::default();
        assert!(check_settings(&ok).is_ok());
        let bad = |f: &dyn Fn(&mut Settings)| {
            let mut s = Settings::default();
            f(&mut s);
            check_settings(&s).unwrap_err()
        };
        assert!(bad(&|s| s.interval_ms = 0).contains("1 millisecond"));
        assert!(bad(&|s| s.interval_ms = INTERVAL_MAX_MS + 1).contains("24 hours"));
        assert!(bad(&|s| s.jitter_ms = 51).contains("half"));
        assert!(bad(&|s| s.hold_ms = 100).contains("shorter"));
        assert!(bad(&|s| {
            s.double = true;
            s.hold_ms = 50;
        })
        .contains("shorter"));
        assert!(bad(&|s| s.delay_s = 11).contains("10 seconds"));
        assert!(bad(&|s| s.roblox_every_min = 20).contains("after 20"));
        assert!(bad(&|s| s.roblox_every_min = 0).contains("1 to 19"));
        assert!(bad(&|s| s.speed = 0.0).contains("0.1×"));
        assert!(bad(&|s| s.speed = f64::NAN).contains("0.1×"));
        assert!(bad(&|s| s.loops = LOOPS_MAX + 1).contains("in a row"));
        assert!(bad(&|s| s.at = Some(Point { x: 200_000, y: 0 })).contains("screen"));
        assert!(bad(&|s| s.hotkeys.play.key = "A".into()).contains("can't be a hotkey"));
        assert_eq!(bad(&|s| s.hotkeys.play = s.hotkeys.click.clone()), "F6 is used twice: each hotkey needs its own key.");
        // The same key with Ctrl is a different hotkey.
        let mut s = Settings::default();
        s.hotkeys.play = Hotkey { key: "F6".into(), ctrl: true, alt: false, shift: false };
        assert!(check_settings(&s).is_ok());
        assert_eq!(s.hotkeys.play.label(), "Ctrl+F6");
        assert!(bad(&|s| s.current = Some("../x".into())).contains("doesn't exist"));
        // Since 0.35.3: keys, spots in turn, time limits, long presses.
        assert!(bad(&|s| s.key = "Ä".into()).contains("isn't a key"));
        assert!(bad(&|s| {
            s.press = Press::Key;
            s.key = "F6".into();
        })
        .contains("one of Kakusei's hotkeys"));
        let mut s = Settings { press: Press::Key, key: "F6".into(), hotkeys_on: false, ..Settings::default() };
        assert!(check_settings(&s).is_ok(), "with the hotkeys off, any key");
        s.hotkeys_on = true;
        s.key = "Space".into();
        assert!(check_settings(&s).is_ok());
        let spot = |x: i32, wait_ms: Option<u64>| Spot { x, y: 10, button: Button::Left, wait_ms };
        assert!(bad(&|s| s.spots = vec![spot(1, None); SPOTS_MAX + 1]).contains("At most 50"));
        assert!(bad(&|s| s.spots = vec![spot(1, None), spot(300_000, None)]).contains("Spot 2 isn't on any screen"));
        assert!(bad(&|s| s.spots = vec![spot(1, Some(0))]).contains("after spot 1"));
        assert!(bad(&|s| {
            s.hold_ms = 20;
            s.spots = vec![spot(1, Some(20))];
        })
        .contains("longer than holding"));
        assert!(bad(&|s| s.for_s = FOR_MAX_S + 1).contains("24 hours"));
        assert!(bad(&|s| s.press_min_ms = 201).contains("at most 200"));
        assert_eq!(click_key("Up"), Some((0x26, 0x48, true)));
        assert_eq!(click_key("Enter"), Some((0x0D, 0x1C, false)));
        assert_eq!(CLICK_KEYS.len(), 59);
        // Old settings files read as before.
        let mut v = serde_json::to_value(Settings::default()).unwrap();
        for k in ["press", "key", "holdDown", "forS", "inTurn", "spots", "mouseBack", "pressMinMs"] {
            assert!(v.as_object_mut().unwrap().remove(k).is_some(), "{k}");
        }
        let old: Settings = serde_json::from_value(v).unwrap();
        assert_eq!((old.press, old.key.as_str(), old.for_s, old.in_turn, old.spots.len(), old.press_min_ms), (Press::Button, "E", 0, false, 0, 0));
    }

    #[test]
    fn recordings_are_checked() {
        assert!(check_macro(&mac(vec![Step::Move { x: 1, y: 2, wait: 0 }])).is_ok());
        assert!(check_macro(&mac(vec![])).unwrap_err().contains("at least one"));
        assert!(check_macro(&mac(vec![Step::Move { x: 1, y: 2, wait: WAIT_MAX_MS + 1 }])).unwrap_err().contains("Step 1 waits"));
        assert!(check_macro(&mac(vec![Step::Move { x: 1, y: 2, wait: 0 }, Step::Down { b: Button::Left, x: -200_000, y: 2, wait: 0 }])).unwrap_err().contains("Step 2 is off"));
        assert!(check_macro(&mac(vec![Step::Key { vk: 0, scan: 0, ext: false, down: true, wait: 0 }])).unwrap_err().contains("isn't a key"));
        assert!(check_macro(&mac(vec![Step::Scroll { d: 120 * 101, h: false, wait: 0 }])).unwrap_err().contains("wheel"));
        let mut m = mac(vec![Step::Move { x: 1, y: 2, wait: 0 }]);
        m.name = "  ".into();
        assert!(check_macro(&m).unwrap_err().contains("name"));
        m.name = "x".repeat(NAME_MAX + 1);
        assert!(check_macro(&m).unwrap_err().contains("at most"));
        m.name = "ok".into();
        m.id = "a/b".into();
        assert!(check_macro(&m).is_err());
        m.id = new_id();
        m.win = Some(WinMark { app: "C:\\Games\\game.exe".into(), rect: Rect::default() });
        assert!(check_macro(&m).unwrap_err().contains("window"), "the app's name, never where it lives");
        m.win = Some(WinMark { app: "game.exe".into(), rect: Rect { x: 0, y: 0, w: 0, h: 5 } });
        assert!(check_macro(&m).unwrap_err().contains("window"));
        m.win = Some(WinMark { app: "game.exe".into(), rect: Rect::default() });
        assert!(check_macro(&m).is_ok());
        assert!(check_macro(&mac(vec![Step::Look { x: 1, y: 2, rgb: [0, 0, 0], gone: false, max: 50, go: false, wait: 0 }])).unwrap_err().contains("Step 1 must wait"));
        m.screen.w = 0;
        assert!(check_macro(&m).unwrap_err().contains("screen size"));
        assert_eq!(clean_name("  Mine\u{7} run ").unwrap(), "Mine run");
    }

    #[test]
    fn steps_serialize_as_the_page_reads_them() {
        let s = Step::Key { vk: 0x41, scan: 30, ext: false, down: true, wait: 12 };
        assert_eq!(serde_json::to_string(&s).unwrap(), r#"{"t":"key","vk":65,"scan":30,"ext":false,"down":true,"wait":12}"#);
        let d = Step::Down { b: Button::Right, x: 5, y: 6, wait: 0 };
        assert_eq!(serde_json::to_string(&d).unwrap(), r#"{"t":"down","b":"right","x":5,"y":6,"wait":0}"#);
    }

    #[test]
    fn recording_becomes_steps_with_waits_thinned_moves_and_no_hotkeys() {
        let keep = Keep { moves: true, keys: true, skip: vec![0x77] };
        let raw = vec![
            // Ctrl of a Ctrl+F8 hotkey at the start is left out, and F8 itself.
            Raw::Key { vk: 0xA2, scan: 29, ext: false, down: true, t: 1000 },
            Raw::Key { vk: 0x77, scan: 66, ext: false, down: true, t: 1001 },
            Raw::Key { vk: 0xA2, scan: 29, ext: false, down: false, t: 1002 },
            Raw::Move { x: 10, y: 10, t: 1020 },
            Raw::Move { x: 11, y: 10, t: 1022 }, // too close to the last: thinned
            Raw::Move { x: 12, y: 10, t: 1024 }, // kept: the last before the click
            Raw::Down { b: Button::Left, x: 12, y: 10, t: 1100 },
            Raw::Up { b: Button::Left, x: 12, y: 10, t: 1150 },
            Raw::Key { vk: 0x41, scan: 30, ext: false, down: true, t: 1200 },
            Raw::Key { vk: 0x41, scan: 30, ext: false, down: false, t: 1260 },
            Raw::Scroll { d: -120, h: false, t: 1300 },
            // Ctrl+F8 again to stop: left out.
            Raw::Key { vk: 0xA2, scan: 29, ext: false, down: true, t: 1400 },
            Raw::Key { vk: 0x77, scan: 66, ext: false, down: true, t: 1401 },
        ];
        let steps = from_raw(&raw, &keep);
        assert_eq!(
            steps,
            vec![
                Step::Move { x: 10, y: 10, wait: 0 },
                Step::Move { x: 12, y: 10, wait: 4 },
                Step::Down { b: Button::Left, x: 12, y: 10, wait: 76 },
                Step::Up { b: Button::Left, x: 12, y: 10, wait: 50 },
                Step::Key { vk: 0x41, scan: 30, ext: false, down: true, wait: 50 },
                Step::Key { vk: 0x41, scan: 30, ext: false, down: false, wait: 60 },
                Step::Scroll { d: -120, h: false, wait: 40 },
            ]
        );
        assert_eq!(duration_ms(&steps), 280);
        // Without moves and keys: only the clicks and the wheel, the first at once.
        let only = from_raw(&raw, &Keep { moves: false, keys: false, skip: vec![] });
        assert_eq!(only.len(), 3);
        assert_eq!(only[0], Step::Down { b: Button::Left, x: 12, y: 10, wait: 0 });
        assert_eq!(only[1], Step::Up { b: Button::Left, x: 12, y: 10, wait: 50 });
        // A Shift held as part of the work (between other steps) stays.
        let shift = vec![
            Raw::Key { vk: 0xA0, scan: 42, ext: false, down: true, t: 5 },
            Raw::Key { vk: 0x41, scan: 30, ext: false, down: true, t: 6 },
            Raw::Key { vk: 0x41, scan: 30, ext: false, down: false, t: 7 },
        ];
        let kept = from_raw(&shift, &keep);
        assert_eq!(kept.len(), 2, "a lone modifier at the start is a hotkey's");
        let mid = vec![shift[1].clone(), shift[0].clone(), shift[2].clone()];
        assert_eq!(from_raw(&mid, &keep).len(), 3);
        // Nothing but hotkeys: nothing recorded.
        assert!(from_raw(&raw[..3], &keep).is_empty());
        assert!(from_raw(&[], &keep).is_empty());
    }

    #[test]
    fn spots_fit_another_desktop() {
        let from = Rect { x: 0, y: 0, w: 1920, h: 1080 };
        assert_eq!(fit(Point { x: 960, y: 540 }, from, from), Point { x: 960, y: 540 });
        let to = Rect { x: -1280, y: 0, w: 3840, h: 2160 };
        assert_eq!(fit(Point { x: 960, y: 540 }, from, to), Point { x: 640, y: 1080 });
    }

    #[test]
    fn spots_become_what_windows_reads() {
        let r = Rect { x: -1920, y: 0, w: 3840, h: 1080 };
        assert_eq!(absolute(Point { x: -1920, y: 0 }, r), (0, 0));
        assert_eq!(absolute(Point { x: 1919, y: 1079 }, r), (65535, 65535));
        assert_eq!(absolute(Point { x: 0, y: 540 }, r), (32776, 32798));
        assert_eq!(absolute(Point { x: 99_999, y: -5 }, r), (65535, 0), "off the desktop is its edge");
    }

    #[test]
    fn files_go_out_and_come_back_checked() {
        let m = mac(vec![Step::Move { x: 1, y: 2, wait: 3 }, Step::Key { vk: 0x20, scan: 57, ext: false, down: true, wait: 4 }]);
        let text = to_file(&m);
        assert!(text.contains("\"kakusei\": \"macro\""));
        assert!(!text.contains(&m.id), "the id stays on this PC");
        let back = from_file(&text).unwrap();
        assert_eq!(back.steps, m.steps);
        assert_eq!(back.name, "Farm loop");
        assert_ne!(back.id, m.id);
        assert_eq!(back.plays, 0);
        assert_eq!(from_file("{}").unwrap_err(), "That isn't a Kakusei recording.");
        assert!(from_file(&text.replace("\"version\": 1", "\"version\": 3")).unwrap_err().contains("newer Kakusei"));
        assert!(!text.contains("\"win\""), "a recording that follows no window says nothing of one");
        assert!(from_file(&text.replace("\"wait\": 3", "\"wait\": 99999999")).unwrap_err().contains("Step 1"));
        assert!(from_file(&text.replace("\"kakusei\": \"macro\"", "\"kakusei\": \"look\"")).is_err());
        // A colour wait makes it a version 2 file (older Kakusei can't play it); the window comes along.
        let mut m = mac(vec![Step::Look { x: 4, y: 5, rgb: [1, 2, 3], gone: true, max: 1500, go: false, wait: 0 }]);
        m.win = Some(WinMark { app: "Game.exe".into(), rect: Rect { x: 10, y: 20, w: 800, h: 600 } });
        m.follow = false;
        let text = to_file(&m);
        assert!(text.contains("\"version\": 2") && text.contains("\"t\": \"look\""));
        let back = from_file(&text).unwrap();
        assert_eq!((&back.steps, &back.win, back.follow), (&m.steps, &m.win, false));
        assert_eq!(back.summary().looks, 1);
        assert_eq!(back.summary().app.as_deref(), Some("Game"));
    }

    #[test]
    fn recordings_are_kept_listed_renamed_and_deleted() {
        with_temp_data_dir(|| {
            assert!(list().is_empty());
            let mut a = mac(vec![Step::Down { b: Button::Left, x: 1, y: 1, wait: 0 }, Step::Up { b: Button::Left, x: 1, y: 1, wait: 40 }]);
            a.made = 5;
            save(&a).unwrap();
            let mut b = mac(vec![Step::Key { vk: 0x41, scan: 30, ext: false, down: true, wait: 7 }]);
            b.name = "Typing".into();
            b.made = 9;
            save(&b).unwrap();
            let l = list();
            assert_eq!(l.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["Typing", "Farm loop"]);
            assert_eq!((l[1].clicks, l[1].keys, l[1].ms, l[1].steps), (1, 0, 40, 2));
            assert_eq!(next_name(&l), "Recording 1");
            // Encrypted where the system can; never plain JSON on Windows. Here
            // (not Windows) it's at least only the owner's to read.
            let raw = fs::read(macro_path(&a.id).unwrap()).unwrap();
            assert!(!raw.is_empty());
            rename(&a.id, "Mine run").unwrap();
            assert_eq!(load(&a.id).unwrap().name, "Mine run");
            assert!(set_follow(&a.id, true).unwrap_err().contains("record it again"));
            let mut made_in = load(&a.id).unwrap();
            made_in.win = Some(WinMark { app: "game.exe".into(), rect: Rect::default() });
            save(&made_in).unwrap();
            assert!(load(&a.id).unwrap().summary().follow, "a recording made in a window follows it");
            set_follow(&a.id, false).unwrap();
            let off = load(&a.id).unwrap();
            assert_eq!((off.summary().follow, off.name.as_str()), (false, "Mine run"));
            played(&a.id);
            played(&a.id);
            assert_eq!(load(&a.id).unwrap().plays, 2);
            let mut edited = load(&a.id).unwrap();
            edited.steps.remove(1);
            edited.plays = 0;
            edited.made = 1;
            replace(&edited).unwrap();
            let back = load(&a.id).unwrap();
            assert_eq!((back.steps.len(), back.plays, back.made), (1, 2, 5), "plays and when it was made are kept");
            save_settings(&Settings { current: Some(a.id.clone()), ..Settings::default() }).unwrap();
            delete(&a.id).unwrap();
            delete(&a.id).unwrap();
            assert_eq!(settings().current, None, "the Play hotkey no longer plays it");
            assert_eq!(list().len(), 1);
            assert!(load("../../etc").is_none());
            assert!(delete("../x").is_err());
        });
    }

    #[test]
    fn settings_are_kept_and_bad_ones_fall_back() {
        with_temp_data_dir(|| {
            assert_eq!(settings(), Settings::default());
            let s = Settings { interval_ms: 250, at: Some(Point { x: 100, y: 200 }), ..Settings::default() };
            save_settings(&s).unwrap();
            assert_eq!(settings(), s);
            fs::write(settings_path(), r#"{"intervalMs":0}"#).unwrap();
            assert_eq!(settings(), Settings::default());
        });
    }

    #[test]
    fn ask_sees_counts_never_keys_spots_or_names() {
        with_temp_data_dir(|| {
            save_settings(&Settings { at: Some(Point { x: 1234, y: 567 }), ..Settings::default() }).unwrap();
            let mut m = mac(vec![
                Step::Down { b: Button::Left, x: 4321, y: 765, wait: 0 },
                Step::Key { vk: 0x51, scan: 16, ext: false, down: true, wait: 5 },
                Step::Key { vk: 0x51, scan: 16, ext: false, down: false, wait: 5 },
            ]);
            m.name = "Secret boss route".into();
            save(&m).unwrap();
            let v = for_claude();
            let text = v.to_string();
            assert_eq!(v["recordings"], 1);
            assert_eq!(v["keysPressedInAll"], 1);
            assert_eq!(v["clicksInAll"], 1);
            assert_eq!(v["clicker"]["where"], "a spot they picked");
            for private in ["Secret boss route", "1234", "4321", "765", "\"vk\"", "81"] {
                assert!(!text.contains(private), "{private} must not reach Ask: {text}");
            }
        });
    }
}
