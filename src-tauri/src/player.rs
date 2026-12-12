//! Kakusei's player window (`kakusei --player <ticket>`): the window, the
//! sound card, the keyboard and controllers around
//! `kakusei_core::retro::player`, which runs the game.
//!
//! Keys: arrows move, X = A, Z = B, S = X, A = Y, Q = L, W = R,
//! Enter = Start, Backspace or right Shift = Select, hold Space to go fast,
//! P pauses, F5 quick save, F8 quick load, F7 loads the quick save before
//! that, F11 full screen (Esc leaves it), M mutes, − and + set the volume.
//! Xbox and PlayStation controllers work too (see `core::Controllers`).
//! The window remembers where it was, its size, full screen and the volume
//! (`core::WindowPrefs`).

use std::collections::HashSet;
use std::fs;
use std::num::NonZeroU32;
use std::path::Path;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use kakusei_core::retro::player::{self as core, button, Session, Ticket};
use tao::dpi::{LogicalSize, PhysicalPosition};
use tao::event::{ElementState, Event, KeyEvent, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::keyboard::KeyCode;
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

/// A note in the title bar for a couple of seconds.
struct Note {
    text: String,
    until: Instant,
}

/// Keeps where the window is and how big, unless it's full screen or
/// minimized (then the last place and size stay), and saves it all.
fn remember(w: &Window, prefs: &mut core::WindowPrefs, size_key: &str) {
    prefs.full_screen = w.fullscreen().is_some();
    if !prefs.full_screen && !w.is_minimized() {
        if let Ok(at) = w.outer_position() {
            prefs.position = Some((at.x, at.y));
        }
        let size = w.inner_size().to_logical::<f64>(w.scale_factor());
        prefs.sizes.insert(size_key.to_string(), (size.width, size.height));
    }
    let _ = prefs.save();
}

fn play(title: String, session: Session) -> i32 {
    let av = session.av();
    let (bw, bh) = (av.geometry.base_width.max(1), av.geometry.base_height.max(1));
    let aspect = if av.geometry.aspect_ratio > 0.0 { av.geometry.aspect_ratio as f64 } else { bw as f64 / bh as f64 };
    let event_loop = EventLoopBuilder::<()>::with_user_event().build();
    let mut prefs = core::WindowPrefs::load();
    let size_key = core::WindowPrefs::size_key(bw, bh);
    let (width, height) = prefs.sizes.get(&size_key).copied().unwrap_or((bh as f64 * 3.0 * aspect, bh as f64 * 3.0));
    let mut builder = WindowBuilder::new()
        .with_title(format!("{title} — Kakusei"))
        .with_inner_size(LogicalSize::new(width.max(bw as f64), height.max(bh as f64)))
        .with_min_inner_size(LogicalSize::new(bw as f64, bh as f64));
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
    let mut paused = false;
    let mut note: Option<Note> = None;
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

    let set_title = move |w: &Window, note: &Option<Note>, paused: bool, muted: bool| {
        let extra = match (note, paused, muted) {
            (Some(n), _, _) => format!(" — {}", n.text),
            (None, true, _) => " — Paused (P)".to_string(),
            (None, false, true) => " — Muted (M)".to_string(),
            _ => String::new(),
        };
        w.set_title(&format!("{title} — Kakusei{extra}"));
    };
    set_title(&window, &note, paused, prefs.muted);

    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                remember(&window, &mut prefs, &size_key);
                // Saves the game as the session closes.
                session = None;
                *flow = ControlFlow::Exit;
            }
            Event::WindowEvent { event: WindowEvent::Focused(false), .. } => held.clear(),
            Event::WindowEvent { event: WindowEvent::Resized(_), .. } => window.request_redraw(),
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
                let Some(s) = session.as_mut() else { return };
                let said = match physical_key {
                    KeyCode::F5 => Some(s.save_state().map(|_| "Quick save made (F8 loads it)".to_string())),
                    KeyCode::F8 => Some(s.load_state().map(|_| "Quick save loaded".to_string())),
                    KeyCode::F7 => Some(s.load_previous_state().map(|_| "The quick save before the last one loaded".to_string())),
                    KeyCode::KeyP => {
                        paused = !paused;
                        set_title(&window, &note, paused, prefs.muted);
                        None
                    }
                    KeyCode::KeyM => Some(Ok(prefs.toggle_mute())),
                    KeyCode::Minus | KeyCode::NumpadSubtract => Some(Ok(prefs.louder(-core::VOLUME_STEP))),
                    KeyCode::Equal | KeyCode::NumpadAdd => Some(Ok(prefs.louder(core::VOLUME_STEP))),
                    KeyCode::F11 => {
                        let full = window.fullscreen().is_some();
                        window.set_fullscreen(if full { None } else { Some(Fullscreen::Borderless(None)) });
                        None
                    }
                    KeyCode::Escape if window.fullscreen().is_some() => {
                        window.set_fullscreen(None);
                        None
                    }
                    _ => None,
                };
                if matches!(physical_key, KeyCode::KeyM | KeyCode::Minus | KeyCode::NumpadSubtract | KeyCode::Equal | KeyCode::NumpadAdd) {
                    let _ = prefs.save();
                }
                if let Some(r) = said {
                    note = Some(Note { text: r.unwrap_or_else(|e| e), until: Instant::now() + Duration::from_secs(3) });
                    set_title(&window, &note, paused, prefs.muted);
                }
            }
            Event::UserEvent(()) => {
                waiting.store(false, Ordering::Release);
                let now = Instant::now();
                let Some(s) = session.as_mut() else { return };
                if s.wants_to_quit() {
                    remember(&window, &mut prefs, &size_key);
                    session = None;
                    *flow = ControlFlow::Exit;
                    return;
                }
                if note.as_ref().is_some_and(|n| now >= n.until) {
                    note = None;
                    set_title(&window, &note, paused, prefs.muted);
                }
                if paused {
                    return;
                }
                let buttons = held.iter().fold(tapped, |b, k| b | key_button(*k)) | controllers.buttons();
                tapped = 0;
                let fast = held.contains(&KeyCode::Space);
                for _ in 0..if fast { 3 } else { 1 } {
                    s.run_frame(buttons);
                }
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
                    note = Some(Note { text: m, until: now + Duration::from_secs(3) });
                    set_title(&window, &note, paused, prefs.muted);
                }
                if now.duration_since(last_save) > Duration::from_secs(5) {
                    last_save = now;
                    if let Err(e) = s.save_now() {
                        note = Some(Note { text: e, until: now + Duration::from_secs(5) });
                        set_title(&window, &note, paused, prefs.muted);
                    }
                }
                window.request_redraw();
            }
            Event::RedrawRequested(_) => {
                let size = window.inner_size();
                let (Some(w), Some(h)) = (NonZeroU32::new(size.width), NonZeroU32::new(size.height)) else { return };
                if surface.resize(w, h).is_err() {
                    return;
                }
                let Ok(mut buf) = surface.buffer_mut() else { return };
                match session.as_ref() {
                    Some(s) => s.with_frame(|px, fw, fh| core::draw(px, fw, fh, aspect as f32, &mut buf, size.width, size.height)),
                    None => buf.fill(0),
                }
                let _ = buf.present();
            }
            Event::LoopDestroyed => session = None,
            _ => {}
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
