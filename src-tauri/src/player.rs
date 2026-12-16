//! Kakusei's player window (`kakusei --player <ticket>`): the window, the
//! sound card, the keyboard, mouse and controllers around
//! `kakusei_core::retro::player`, which runs the game.
//!
//! Keys: arrows move, X = A, Z = B, S = X, A = Y, Q = L, W = R,
//! Enter = Start, Backspace or right Shift = Select, hold Space (or press
//! Tab) to go fast, P pauses, F5 quick save, F8 quick load, F7 loads the
//! quick save before that, F11 full screen (Esc leaves it), M mutes, − and +
//! set the volume, F12 saves a picture of the screen, F1 lists the keys.
//! Right-click (or Shift+F10, or the Menu key) opens the menu.
//! With "Play with the mouse" on, the mouse plays (`controls::mouse_button`),
//! and the on-screen buttons under the game can be clicked and held.
//! Xbox and PlayStation controllers work too (see `core::Controllers`).
//! The window remembers where it was, its size, full screen, the volume and
//! the menu's settings (`core::WindowPrefs`).

use std::collections::HashSet;
use std::fs;
use std::num::NonZeroU32;
use std::path::Path;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use kakusei_core::retro::controls::{self, Canvas, Key, MenuAction, Rect};
use kakusei_core::retro::player::{self as core, button, Session, Ticket};
use tao::dpi::{LogicalSize, PhysicalPosition, PhysicalSize};
use tao::event::{ElementState, Event, KeyEvent, MouseButton, MouseScrollDelta, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::keyboard::{KeyCode, ModifiersState};
use tao::window::{Fullscreen, Window, WindowBuilder};

/// Runs the ticket's game. Errors before the window opens go to the ticket's
/// error file for Kakusei to show; returns the process's exit code.
pub fn run(ticket: &Path) -> i32 {
    let err = core::error_file(ticket);
    let t = match Ticket::take(ticket) {
        Ok(t) => t,
        Err(e) => {
            let _ = fs::write(&err, e);
            return 1;
        }
    };
    let session = match Session::open(&t) {
        Ok(s) => s,
        Err(e) => {
            let _ = fs::write(&err, e);
            return 1;
        }
    };
    play(t.title, session)
}

/// The song in Kakusei's music player: the main window sends a line on this
/// window's standard input whenever it changes (`controls::now_playing_line`).
fn listen_for_music() -> Arc<std::sync::Mutex<Option<controls::NowPlaying>>> {
    let now = Arc::new(std::sync::Mutex::new(None));
    let set = now.clone();
    std::thread::spawn(move || {
        use std::io::BufRead;
        for line in std::io::stdin().lock().lines() {
            let Ok(line) = line else { break };
            if let (Some(n), Ok(mut m)) = (controls::parse_now_playing(&line), set.lock()) {
                *m = n;
            }
        }
    });
    now
}

fn key_button(k: KeyCode) -> u16 {
    match k {
        KeyCode::ArrowUp => button::UP,
        KeyCode::ArrowDown => button::DOWN,
        KeyCode::ArrowLeft => button::LEFT,
        KeyCode::ArrowRight => button::RIGHT,
        KeyCode::KeyX => button::A,
        KeyCode::KeyZ => button::B,
        KeyCode::KeyS => button::X,
        KeyCode::KeyA => button::Y,
        KeyCode::KeyQ => button::L,
        KeyCode::KeyW => button::R,
        KeyCode::Enter | KeyCode::NumpadEnter => button::START,
        KeyCode::Backspace | KeyCode::ShiftRight => button::SELECT,
        _ => 0,
    }
}

/// What a key does besides pressing a game button.
fn key_action(k: KeyCode, mods: ModifiersState) -> Option<MenuAction> {
    Some(match k {
        KeyCode::KeyP => MenuAction::Pause,
        KeyCode::F5 => MenuAction::QuickSave,
        KeyCode::F8 => MenuAction::QuickLoad,
        KeyCode::F7 => MenuAction::LoadPrevious,
        KeyCode::KeyM => MenuAction::Mute,
        KeyCode::F11 => MenuAction::FullScreen,
        KeyCode::Tab if !mods.alt_key() => MenuAction::FastForward,
        KeyCode::F12 => MenuAction::Picture,
        KeyCode::F1 => MenuAction::Help,
        _ => return None,
    })
}

fn mouse(b: MouseButton) -> Option<controls::MouseButton> {
    Some(match b {
        MouseButton::Left => controls::MouseButton::Left,
        MouseButton::Right => controls::MouseButton::Right,
        MouseButton::Middle => controls::MouseButton::Middle,
        MouseButton::Other(1) => controls::MouseButton::Back,
        MouseButton::Other(2) => controls::MouseButton::Forward,
        _ => return None,
    })
}

/// A note in the title bar for a few seconds.
struct Note {
    text: String,
    until: Instant,
}

/// The bar of on-screen buttons (when it's on and the window has room) and
/// its buttons.
fn bar_of(size: PhysicalSize<u32>, scale: f64, on: bool) -> (Rect, Vec<(Key, Rect)>) {
    let h = if on { controls::bar_height(size.height, scale) } else { 0 };
    let bar = Rect { x: 0, y: size.height - h, w: size.width, h };
    let keys = if h > 0 { controls::bar_keys(size.width, bar) } else { Vec::new() };
    (bar, keys)
}

/// The bar's height in logical pixels when it's on (it isn't part of the
/// game's size the window remembers).
fn bar_logical(prefs: &core::WindowPrefs) -> f64 {
    if prefs.buttons_bar {
        controls::BAR_LOGICAL
    } else {
        0.0
    }
}

/// Keeps where the window is and how big, unless it's full screen,
/// maximized or minimized (then the last place and size stay), and saves it
/// all.
fn remember(w: &Window, prefs: &mut core::WindowPrefs, size_key: &str) {
    prefs.full_screen = w.fullscreen().is_some();
    if !prefs.full_screen && !w.is_minimized() && !w.is_maximized() {
        if let Ok(at) = w.outer_position() {
            prefs.position = Some((at.x, at.y));
        }
        let size = w.inner_size().to_logical::<f64>(w.scale_factor());
        prefs.sizes.insert(size_key.to_string(), (size.width, (size.height - bar_logical(prefs)).max(1.0)));
    }
    let _ = prefs.save();
}

#[cfg(windows)]
fn hwnd_of(w: &Window) -> isize {
    use tao::platform::windows::WindowExtWindows;
    w.hwnd()
}

#[cfg(not(windows))]
fn hwnd_of(_: &Window) -> isize {
    0
}

/// The click that brings the window to the front isn't a click in the game.
const FOCUS_CLICK: Duration = Duration::from_millis(150);
/// How often a controller tells Windows someone's playing.
const STILL_PLAYING_EVERY: Duration = Duration::from_secs(20);
/// In full screen the pointer hides after this long without moving.
const HIDE_POINTER_AFTER: Duration = Duration::from_secs(2);

fn play(title: String, session: Session) -> i32 {
    let av = session.av();
    let (bw, bh) = (av.geometry.base_width.max(1), av.geometry.base_height.max(1));
    let aspect = if av.geometry.aspect_ratio > 0.0 { av.geometry.aspect_ratio as f64 } else { bw as f64 / bh as f64 };
    let (game_w, game_h) = (bh as f64 * aspect, bh as f64);
    let event_loop = EventLoopBuilder::<()>::with_user_event().build();
    let mut prefs = core::WindowPrefs::load();
    let music = listen_for_music();
    let size_key = core::WindowPrefs::size_key(bw, bh);
    let (width, height) = prefs.sizes.get(&size_key).copied().unwrap_or((game_w * 3.0, game_h * 3.0));
    let mut builder = WindowBuilder::new()
        .with_title(format!("{title} — Kakusei"))
        .with_inner_size(LogicalSize::new(width.max(bw as f64), height.max(bh as f64) + bar_logical(&prefs)))
        .with_min_inner_size(LogicalSize::new(bw as f64, bh as f64 + bar_logical(&prefs)));
    let screens: Vec<(i32, i32, u32, u32)> = event_loop
        .available_monitors()
        .map(|m| {
            let (at, size) = (m.position(), m.size());
            (at.x, at.y, size.width, size.height)
        })
        .collect();
    if let Some((x, y)) = prefs.position.filter(|&at| core::on_a_screen(at, &screens)) {
        builder = builder.with_position(PhysicalPosition::new(x, y));
    }
    let window = match builder.build(&event_loop) {
        Ok(w) => Rc::new(w),
        Err(_) => return 1,
    };
    if prefs.full_screen {
        window.set_fullscreen(Some(Fullscreen::Borderless(None)));
    }
    let hwnd = hwnd_of(&window);
    let controllers = core::Controllers::start();
    let Ok(context) = softbuffer::Context::new(window.clone()) else { return 1 };
    let Ok(mut surface) = softbuffer::Surface::new(&context, window.clone()) else { return 1 };

    let audio = audio::Output::open();
    let mut resampler = audio.as_ref().map(|a| core::Resampler::new(av.timing.sample_rate, a.rate as f64));
    let mut session = Some(session);
    let mut held: HashSet<KeyCode> = HashSet::new();
    // Buttons tapped since the last frame: a press and release between two
    // frames still reaches the game.
    let mut tapped: u16 = 0;
    // Game buttons held with the mouse: on the picture ("Play with the
    // mouse") and on the bar.
    let mut mouse_held: u16 = 0;
    let mut bar_held: Option<u16> = None;
    let mut left_on_bar = false;
    let mut taps = controls::Taps::default();
    let mut wheel = controls::Wheel::default();
    let mut cursor = (0.0f64, 0.0f64);
    let mut mods = ModifiersState::empty();
    // What the game saw last frame, for the bar to show pressed.
    let mut shown: u16 = 0;
    let mut paused = false;
    let mut fast_on = false;
    let mut focused = true;
    let mut focused_at = Instant::now();
    let mut frame_no: u64 = 0;
    let mut last_pads: u16 = 0;
    let mut told_playing = Instant::now().checked_sub(STILL_PLAYING_EVERY).unwrap_or_else(Instant::now);
    let mut moved_at = Instant::now();
    let mut pointer_hidden = false;
    let first = if prefs.mouse_play { "Click for A, right-click for B. Ctrl+right-click for the menu" } else { "Right-click for the menu" };
    let mut note: Option<Note> = Some(Note { text: first.into(), until: Instant::now() + Duration::from_secs(5) });
    let mut sound = Vec::new();
    let mut mixed = Vec::new();
    let frame_time = Duration::from_secs_f64(1.0 / if av.timing.fps > 1.0 { av.timing.fps } else { 60.0 });
    let mut last_save = Instant::now();

    // A ticker thread wakes the window once a frame (an event loop's own
    // timer doesn't wake it reliably everywhere). It skips a tick while the
    // last one hasn't run, so a slow frame never piles up a backlog.
    let waiting = Arc::new(AtomicBool::new(false));
    {
        let proxy = event_loop.create_proxy();
        let waiting = waiting.clone();
        std::thread::spawn(move || {
            let mut next = Instant::now();
            loop {
                next += frame_time;
                let now = Instant::now();
                if next > now {
                    std::thread::sleep(next - now);
                } else if now - next > frame_time * 4 {
                    next = now; // fell behind (the PC was busy): start over from now
                }
                if !waiting.swap(true, Ordering::AcqRel) && proxy.send_event(()).is_err() {
                    break;
                }
            }
        });
    }

    let status = |note: &Option<Note>, paused: bool, background: bool, fast_on: bool, prefs: &core::WindowPrefs| {
        controls::status(&controls::Status {
            note: note.as_ref().map(|n| n.text.as_str()),
            paused,
            background,
            fast: fast_on.then_some(prefs.fast_speed),
            muted: prefs.muted,
        })
    };
    let game_title = title.clone();
    let set_title = move |w: &Window, text: Option<String>| {
        w.set_title(&match text {
            Some(t) => format!("{title} — Kakusei — {t}"),
            None => format!("{title} — Kakusei"),
        });
    };
    set_title(&window, status(&note, paused, false, fast_on, &prefs));

    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        let mut act: Option<MenuAction> = None;
        let mut open_menu = false;
        let mut said: Option<Result<String, String>> = None;
        let mut retitle = false;
        let background = !focused && prefs.pause_in_background;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => act = Some(MenuAction::Close),
            Event::WindowEvent { event: WindowEvent::Focused(f), .. } => {
                focused = f;
                if f {
                    focused_at = Instant::now();
                } else {
                    // Keys and buttons let go while another window had them.
                    held.clear();
                    mouse_held = 0;
                    bar_held = None;
                    left_on_bar = false;
                    taps.clear();
                }
                retitle = true;
            }
            Event::WindowEvent { event: WindowEvent::Resized(_), .. } => window.request_redraw(),
            Event::WindowEvent { event: WindowEvent::ModifiersChanged(m), .. } => mods = m,
            Event::WindowEvent { event: WindowEvent::CursorMoved { position, .. }, .. } => {
                cursor = (position.x, position.y);
                moved_at = Instant::now();
                if pointer_hidden {
                    window.set_cursor_visible(true);
                    pointer_hidden = false;
                }
                // Sliding along the bar with the button down moves from
                // button to button, like a thumb on a D-pad.
                if left_on_bar {
                    let (bar, keys) = bar_of(window.inner_size(), window.scale_factor(), prefs.buttons_bar);
                    let now_on = match controls::key_at(&keys, bar, cursor.0, cursor.1) {
                        Some(Key::Button(b)) => Some(b),
                        _ => None,
                    };
                    if now_on != bar_held {
                        tapped |= now_on.unwrap_or(0);
                        bar_held = now_on;
                        window.request_redraw();
                    }
                }
            }
            Event::WindowEvent { event: WindowEvent::MouseInput { state, button: b, .. }, .. } => {
                let (bar, keys) = bar_of(window.inner_size(), window.scale_factor(), prefs.buttons_bar);
                let on_bar = bar.contains(cursor.0, cursor.1);
                let mapped = mouse(b);
                if state == ElementState::Released {
                    if b == MouseButton::Left {
                        bar_held = None;
                        left_on_bar = false;
                    }
                    if let Some(m) = mapped {
                        mouse_held &= !controls::mouse_button(m);
                    }
                    window.request_redraw();
                    return;
                }
                if focused_at.elapsed() < FOCUS_CLICK {
                    return;
                }
                if on_bar {
                    match (b, controls::key_at(&keys, bar, cursor.0, cursor.1)) {
                        (MouseButton::Left, Some(Key::Button(k))) => {
                            bar_held = Some(k);
                            left_on_bar = true;
                            tapped |= k;
                        }
                        (MouseButton::Left, None) => left_on_bar = true,
                        (MouseButton::Left, Some(Key::Menu)) | (MouseButton::Right, _) => open_menu = true,
                        _ => {}
                    }
                    window.request_redraw();
                } else if b == MouseButton::Right && (!prefs.mouse_play || mods.control_key()) {
                    open_menu = true;
                } else if let (true, Some(m)) = (prefs.mouse_play, mapped) {
                    let k = controls::mouse_button(m);
                    mouse_held |= k;
                    tapped |= k;
                }
            }
            Event::WindowEvent { event: WindowEvent::MouseWheel { delta, .. }, .. } if prefs.mouse_play && focused => {
                let (nx, ny) = match delta {
                    MouseScrollDelta::LineDelta(x, y) => wheel.turn(x as f64, y as f64, true),
                    MouseScrollDelta::PixelDelta(p) => wheel.turn(p.x, p.y, false),
                    _ => (0, 0),
                };
                // Shift+wheel goes left and right (a bag's pockets).
                let (nx, ny) = if mods.shift_key() { (-ny, 0) } else { (nx, ny) };
                for _ in 0..ny.unsigned_abs() {
                    taps.push(if ny > 0 { button::UP } else { button::DOWN });
                }
                for _ in 0..nx.unsigned_abs() {
                    taps.push(if nx > 0 { button::RIGHT } else { button::LEFT });
                }
            }
            Event::WindowEvent { event: WindowEvent::KeyboardInput { event: KeyEvent { physical_key, state, repeat, .. }, .. }, .. } => {
                if state == ElementState::Released {
                    held.remove(&physical_key);
                    return;
                }
                held.insert(physical_key);
                tapped |= key_button(physical_key);
                if repeat {
                    return;
                }
                match physical_key {
                    KeyCode::ContextMenu => open_menu = true,
                    KeyCode::F10 if mods.shift_key() => open_menu = true,
                    KeyCode::Escape if window.fullscreen().is_some() => window.set_fullscreen(None),
                    KeyCode::Minus | KeyCode::NumpadSubtract => {
                        said = Some(Ok(prefs.louder(-core::VOLUME_STEP)));
                        let _ = prefs.save();
                    }
                    KeyCode::Equal | KeyCode::NumpadAdd => {
                        said = Some(Ok(prefs.louder(core::VOLUME_STEP)));
                        let _ = prefs.save();
                    }
                    k => act = key_action(k, mods),
                }
            }
            Event::UserEvent(()) => {
                waiting.store(false, Ordering::Release);
                let now = Instant::now();
                let Some(s) = session.as_mut() else { return };
                if s.wants_to_quit() {
                    act = Some(MenuAction::Close);
                } else {
                    if note.as_ref().is_some_and(|n| now >= n.until) {
                        note = None;
                        retitle = true;
                    }
                    let hide = window.fullscreen().is_some() && !prefs.mouse_play && !prefs.buttons_bar && moved_at.elapsed() > HIDE_POINTER_AFTER;
                    if hide != pointer_hidden {
                        window.set_cursor_visible(!hide);
                        pointer_hidden = hide;
                    }
                    if !paused && !background {
                        // A controller only plays the window that's in front.
                        let pads = if focused { controllers.buttons() } else { 0 };
                        if (pads != 0 || pads != last_pads) && told_playing.elapsed() > STILL_PLAYING_EVERY {
                            controls::still_playing();
                            told_playing = now;
                        }
                        last_pads = pads;
                        let buttons = held.iter().fold(tapped, |b, k| b | key_button(*k)) | mouse_held | bar_held.unwrap_or(0) | pads;
                        tapped = 0;
                        let fast = fast_on || held.contains(&KeyCode::Space);
                        let mut seen = 0;
                        for _ in 0..if fast { prefs.fast_speed.max(1) } else { 1 } {
                            let mut b = buttons | taps.next_frame();
                            if prefs.turbo_a {
                                b = controls::turbo(b, frame_no);
                            }
                            s.run_frame(b);
                            seen |= b;
                            frame_no += 1;
                        }
                        shown = seen;
                        s.take_audio(&mut sound);
                        if let (Some(out), Some(r), false) = (audio.as_ref(), resampler.as_mut(), fast) {
                            mixed.clear();
                            r.process(&sound, core::rate_adjust(out.buffered(), out.target()), &mut mixed);
                            let gain = prefs.gain();
                            if gain != 1.0 {
                                mixed.iter_mut().for_each(|v| *v *= gain);
                            }
                            out.push(&mixed);
                        }
                        if let Some(m) = s.take_message() {
                            said = Some(Ok(m));
                        }
                        if now.duration_since(last_save) > Duration::from_secs(5) {
                            last_save = now;
                            if let Err(e) = s.save_now() {
                                said = Some(Err(e));
                            }
                        }
                        window.request_redraw();
                    }
                }
            }
            Event::RedrawRequested(_) => {
                let size = window.inner_size();
                let (Some(w), Some(h)) = (NonZeroU32::new(size.width), NonZeroU32::new(size.height)) else { return };
                if surface.resize(w, h).is_err() {
                    return;
                }
                let Ok(mut buf) = surface.buffer_mut() else { return };
                let (bar, keys) = bar_of(size, window.scale_factor(), prefs.buttons_bar);
                let top = size.height - bar.h;
                let game = &mut buf[..(size.width * top) as usize];
                match session.as_ref() {
                    Some(s) => s.with_frame(|px, fw, fh| core::draw(px, fw, fh, aspect as f32, game, size.width, top)),
                    None => game.fill(0),
                }
                let mut canvas = Canvas { px: &mut buf, w: size.width, h: size.height };
                if !keys.is_empty() {
                    controls::draw_bar(&mut canvas, bar, &keys, shown | bar_held.unwrap_or(0), false);
                }
                // Full screen hides the title bar, so its note shows here.
                if window.fullscreen().is_some() {
                    if let Some(t) = status(&note, paused, background, fast_on, &prefs) {
                        controls::draw_note(&mut canvas, &t);
                    }
                }
                let _ = buf.present();
            }
            Event::LoopDestroyed => session = None,
            _ => {}
        }

        if open_menu {
            // The menu takes the mouse and keys while it's open: let go of
            // everything first, so nothing stays pressed in the game.
            held.clear();
            mouse_held = 0;
            bar_held = None;
            left_on_bar = false;
            let size = window.inner_size().to_logical::<f64>(window.scale_factor());
            let state = controls::MenuState {
                paused,
                fast: fast_on,
                fast_speed: prefs.fast_speed,
                turbo_a: prefs.turbo_a,
                size: controls::whole_size(size.width, size.height - bar_logical(&prefs), game_w, game_h),
                full_screen: window.fullscreen().is_some(),
                muted: prefs.muted,
                volume: prefs.volume,
                mouse_play: prefs.mouse_play,
                buttons_bar: prefs.buttons_bar,
                pause_in_background: prefs.pause_in_background,
                music: music.lock().ok().and_then(|m| m.clone()),
            };
            act = controls::show_menu(hwnd, &controls::menu(&state));
            window.request_redraw();
        }

        if let Some(a) = act {
            let mut saved = true;
            match a {
                MenuAction::Close => {
                    remember(&window, &mut prefs, &size_key);
                    // Saves the game as the session closes.
                    session = None;
                    *flow = ControlFlow::Exit;
                    return;
                }
                MenuAction::Pause => {
                    paused = !paused;
                    saved = false;
                }
                MenuAction::QuickSave | MenuAction::QuickLoad | MenuAction::LoadPrevious => {
                    saved = false;
                    if let Some(s) = session.as_mut() {
                        said = Some(match a {
                            MenuAction::QuickSave => s.save_state().map(|_| "Quick save made (F8 loads it)".to_string()),
                            MenuAction::QuickLoad => s.load_state().map(|_| "Quick save loaded".to_string()),
                            _ => s.load_previous_state().map(|_| "The quick save before the last one loaded".to_string()),
                        });
                    }
                }
                MenuAction::FastForward => {
                    fast_on = !fast_on;
                    saved = false;
                }
                MenuAction::FastSpeed(n) => {
                    prefs.fast_speed = n;
                    said = Some(Ok(format!("Fast forward runs {n}× as fast")));
                }
                MenuAction::TurboA => {
                    prefs.turbo_a = !prefs.turbo_a;
                    said = Some(Ok(if prefs.turbo_a { "Turbo A on: holding A presses it again and again" } else { "Turbo A off" }.into()));
                }
                MenuAction::Size(n) => {
                    window.set_fullscreen(None);
                    window.set_maximized(false);
                    window.set_inner_size(LogicalSize::new(game_w * n as f64, game_h * n as f64 + bar_logical(&prefs)));
                }
                MenuAction::FullScreen => {
                    let full = window.fullscreen().is_some();
                    window.set_fullscreen(if full { None } else { Some(Fullscreen::Borderless(None)) });
                }
                MenuAction::Mute => said = Some(Ok(prefs.toggle_mute())),
                MenuAction::Volume(v) => {
                    prefs.muted = false;
                    prefs.volume = v;
                    said = Some(Ok(format!("Volume {v}%")));
                }
                MenuAction::MousePlay => {
                    prefs.mouse_play = !prefs.mouse_play;
                    mouse_held = 0;
                    taps.clear();
                    said = Some(Ok(if prefs.mouse_play {
                        "Play with the mouse: click A, right-click B, wheel up and down. Ctrl+right-click: menu"
                    } else {
                        "Mouse play off: right-click for the menu"
                    }
                    .into()));
                }
                MenuAction::ButtonsBar => {
                    let was = bar_logical(&prefs);
                    prefs.buttons_bar = !prefs.buttons_bar;
                    // The game keeps its size: the window grows or shrinks by the bar.
                    if window.fullscreen().is_none() && !window.is_maximized() {
                        let size = window.inner_size().to_logical::<f64>(window.scale_factor());
                        window.set_min_inner_size(Some(LogicalSize::new(bw as f64, bh as f64 + bar_logical(&prefs))));
                        window.set_inner_size(LogicalSize::new(size.width, size.height - was + bar_logical(&prefs)));
                    }
                }
                MenuAction::PauseInBackground => {
                    prefs.pause_in_background = !prefs.pause_in_background;
                    said = Some(Ok(if prefs.pause_in_background {
                        "The game waits while another window is in front"
                    } else {
                        "The game keeps going behind other windows (controllers only play the window in front)"
                    }
                    .into()));
                }
                MenuAction::Picture => {
                    saved = false;
                    if let Some(s) = session.as_ref() {
                        let mut png = Err("There's no picture yet.".to_string());
                        s.with_frame(|px, fw, fh| png = controls::picture_png(px, fw, fh, 3));
                        let dir = controls::pictures_dir();
                        said = Some(png.and_then(|png| {
                            fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
                            let path = controls::picture_path(&dir, &game_title);
                            fs::write(&path, png).map_err(|e| e.to_string())?;
                            Ok(format!("Picture saved: Pictures\\Kakusei\\{}", path.file_name().unwrap_or_default().to_string_lossy()))
                        })
                        .map_err(|e| format!("Couldn't save the picture: {e}")));
                    }
                }
                MenuAction::MusicPlayPause | MenuAction::MusicNext | MenuAction::MusicPrevious => {
                    saved = false;
                    if let Some(line) = controls::music_command(a) {
                        use std::io::Write;
                        let mut out = std::io::stdout();
                        let _ = writeln!(out, "{line}");
                        let _ = out.flush();
                    }
                }
                MenuAction::Help => {
                    saved = false;
                    controls::message(hwnd, "Keys and mouse — Kakusei", &controls::help_text());
                }
            }
            if saved {
                let _ = prefs.save();
            }
            retitle = true;
            window.request_redraw();
        }
        if let Some(r) = said {
            note = Some(Note { text: r.unwrap_or_else(|e| e), until: Instant::now() + Duration::from_secs(3) });
            retitle = true;
            window.request_redraw();
        }
        if retitle {
            set_title(&window, status(&note, paused, !focused && prefs.pause_in_background, fast_on, &prefs));
        }
    })
}

#[cfg(windows)]
mod audio {
    use std::collections::VecDeque;
    use std::sync::{Arc, Mutex};

    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};

    /// The sound card, fed with stereo samples at its own rate.
    pub struct Output {
        _stream: cpal::Stream,
        queue: Arc<Mutex<VecDeque<f32>>>,
        pub rate: u32,
    }

    fn fill<T: cpal::Sample + cpal::FromSample<f32>>(data: &mut [T], channels: usize, q: &Mutex<VecDeque<f32>>) {
        let mut q = q.lock().unwrap_or_else(|e| e.into_inner());
        for frame in data.chunks_mut(channels.max(1)) {
            let (l, r) = if q.len() >= 2 { (q.pop_front().unwrap_or(0.0), q.pop_front().unwrap_or(0.0)) } else { (0.0, 0.0) };
            for (i, s) in frame.iter_mut().enumerate() {
                let v = match (channels, i) {
                    (1, _) => (l + r) / 2.0,
                    (_, 0) => l,
                    (_, 1) => r,
                    _ => 0.0,
                };
                *s = T::from_sample(v);
            }
        }
    }

    impl Output {
        pub fn open() -> Option<Output> {
            let device = cpal::default_host().default_output_device()?;
            let config = device.default_output_config().ok()?;
            let rate = config.sample_rate().0;
            let channels = config.channels() as usize;
            let queue = Arc::new(Mutex::new(VecDeque::with_capacity(rate as usize)));
            let q = queue.clone();
            let cfg: cpal::StreamConfig = config.clone().into();
            let stream = match config.sample_format() {
                cpal::SampleFormat::F32 => device.build_output_stream(&cfg, move |d: &mut [f32], _| fill(d, channels, &q), |_| {}, None),
                cpal::SampleFormat::I16 => device.build_output_stream(&cfg, move |d: &mut [i16], _| fill(d, channels, &q), |_| {}, None),
                cpal::SampleFormat::U16 => device.build_output_stream(&cfg, move |d: &mut [u16], _| fill(d, channels, &q), |_| {}, None),
                _ => return None,
            }
            .ok()?;
            stream.play().ok()?;
            Some(Output { _stream: stream, queue, rate })
        }

        /// Stereo frames waiting to be played.
        pub fn buffered(&self) -> usize {
            self.queue.lock().map(|q| q.len() / 2).unwrap_or(0)
        }

        /// About 60 ms waiting: enough not to crackle, little enough not to lag.
        pub fn target(&self) -> usize {
            self.rate as usize * 6 / 100
        }

        pub fn push(&self, samples: &[f32]) {
            let mut q = self.queue.lock().unwrap_or_else(|e| e.into_inner());
            q.extend(samples.iter().copied());
            // More than a quarter second waiting: drop the oldest so sound keeps up.
            let max = self.rate as usize / 2;
            if q.len() > max {
                let extra = (q.len() - self.target() * 2) & !1;
                q.drain(..extra);
            }
        }
    }
}

/// No sound outside Windows (the player is for the Windows app; other
/// systems only build it for checks).
#[cfg(not(windows))]
mod audio {
    pub struct Output {
        pub rate: u32,
    }

    impl Output {
        pub fn open() -> Option<Output> {
            None
        }
        pub fn buffered(&self) -> usize {
            0
        }
        pub fn target(&self) -> usize {
            0
        }
        pub fn push(&self, _: &[f32]) {}
    }
}
