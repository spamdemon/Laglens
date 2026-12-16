//! Kakusei's game window without the keyboard: the on-screen buttons under
//! the game, what the mouse does, the right-click menu, small text for notes
//! in full screen, and pictures of the screen. The logic lives here, where
//! it's tested; the window (`src-tauri/src/player.rs`) draws and clicks.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};

use super::player::button;

// ---------------------------------------------------------------- on-screen buttons

/// A rectangle in the window, in physical pixels.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct Rect {
    pub x: u32,
    pub y: u32,
    pub w: u32,
    pub h: u32,
}

impl Rect {
    pub fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x as f64 && y >= self.y as f64 && x < (self.x + self.w) as f64 && y < (self.y + self.h) as f64
    }
}

/// The window's pixels (0RGB), `w` × `h`.
pub struct Canvas<'a> {
    pub px: &'a mut [u32],
    pub w: u32,
    pub h: u32,
}

/// One of the on-screen buttons.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Key {
    /// A game button (`button::A` and so on).
    Button(u16),
    /// ☰: opens the menu.
    Menu,
}

impl Key {
    fn label(self) -> &'static str {
        match self {
            Key::Button(button::A) => "A",
            Key::Button(button::B) => "B",
            Key::Button(button::L) => "L",
            Key::Button(button::R) => "R",
            Key::Button(button::START) => "START",
            Key::Button(button::SELECT) => "SELECT",
            _ => "",
        }
    }

    /// How wide it is, in key heights.
    fn width(self) -> f64 {
        match self {
            Key::Button(button::SELECT) => 2.2,
            Key::Button(button::START) => 1.9,
            _ => 1.0,
        }
    }
}

/// How tall the bar of buttons is, in logical pixels.
pub const BAR_LOGICAL: f64 = 56.0;

/// The bar of buttons under the game: how tall it is for a window, in
/// physical pixels (0 when the window is too small for it).
pub fn bar_height(win_h: u32, scale: f64) -> u32 {
    let want = (BAR_LOGICAL * scale.max(0.5)).round() as u32;
    if win_h < 90 {
        return 0;
    }
    want.min(win_h / 3)
}

const SPACING: f64 = 0.15;
const MIN_GAP: f64 = 0.5;

/// The buttons on the bar, left to right: ☰ and the D-pad on the left (with
/// L), Select and Start in the middle, B, A and R on the right, like a
/// controller held in both hands. Everything shrinks to fit a narrow window.
pub fn bar_keys(win_w: u32, bar: Rect) -> Vec<(Key, Rect)> {
    use button::*;
    let left = [Key::Menu, Key::Button(L), Key::Button(LEFT), Key::Button(UP), Key::Button(DOWN), Key::Button(RIGHT)];
    let middle = [Key::Button(SELECT), Key::Button(START)];
    let right = [Key::Button(B), Key::Button(A), Key::Button(R)];
    let units = |g: &[Key]| g.iter().map(|k| k.width()).sum::<f64>() + SPACING * (g.len() as f64 - 1.0);
    // The menu stands a little apart from L.
    let (lu, mu, ru) = (units(&left) + MIN_GAP - SPACING, units(&middle), units(&right));
    let pad = (bar.h as f64 * 0.14).max(2.0);
    let avail = (win_w as f64 - 2.0 * pad).max(1.0);
    let k = (bar.h as f64 - 2.0 * pad).min(avail / (lu + mu + ru + 2.0 * MIN_GAP)).max(1.0);
    let top = bar.y as f64 + (bar.h as f64 - k) / 2.0;
    let mut out = Vec::new();
    let place = |keys: &[Key], mut x: f64, out: &mut Vec<(Key, Rect)>| {
        for (i, key) in keys.iter().enumerate() {
            let w = key.width() * k;
            out.push((*key, Rect { x: x.round() as u32, y: top.round() as u32, w: w.round().max(1.0) as u32, h: k.round().max(1.0) as u32 }));
            x += w + if i == 0 && *key == Key::Menu { MIN_GAP * k } else { SPACING * k };
        }
    };
    place(&left, pad, &mut out);
    let right_x = win_w as f64 - pad - ru * k;
    // Centred in the window, unless that would crowd the D-pad or A and B:
    // then centred between them.
    let lo = pad + (lu + MIN_GAP) * k;
    let hi = right_x - (MIN_GAP + mu) * k;
    let centred = (win_w as f64 - mu * k) / 2.0;
    let mid_x = if (lo..=hi).contains(&centred) { centred } else { (lo + hi) / 2.0 };
    place(&middle, mid_x, &mut out);
    place(&right, right_x, &mut out);
    out
}

/// The button under the pointer. A click between two buttons, or above or
/// below one on the bar, still counts for the nearest one.
pub fn key_at(keys: &[(Key, Rect)], bar: Rect, x: f64, y: f64) -> Option<Key> {
    if !bar.contains(x, y) {
        return None;
    }
    keys.iter()
        .map(|(k, r)| {
            let (l, rt) = (r.x as f64, (r.x + r.w) as f64);
            let d = if x < l { l - x } else if x >= rt { x - rt } else { 0.0 };
            (d, *k, r.h as f64)
        })
        .filter(|(d, _, h)| *d <= h * SPACING)
        .min_by(|a, b| a.0.total_cmp(&b.0))
        .map(|(_, k, _)| k)
}

const BAR_BG: u32 = 0x0012_1419;
const KEY_BG: u32 = 0x002a_2e38;
const KEY_EDGE: u32 = 0x003b_404d;
const KEY_DOWN: u32 = 0x0058_5f73;
const INK: u32 = 0x00e8_e8ec;
const INK_A: u32 = 0x00ff_8a95;
const INK_B: u32 = 0x00ff_d27a;

/// Draws the bar into the window's pixels (0RGB). `down` are the game
/// buttons held right now (any way: keys, mouse, controller), so the bar
/// shows them pressed.
pub fn draw_bar(cv: &mut Canvas, bar: Rect, keys: &[(Key, Rect)], down: u16, menu_open: bool) {
    fill(cv, bar, BAR_BG);
    for (key, r) in keys {
        let pressed = match key {
            Key::Button(b) => down & b != 0,
            Key::Menu => menu_open,
        };
        round_rect(cv, *r, KEY_EDGE);
        let inner = Rect { x: r.x + 1, y: r.y + 1, w: r.w.saturating_sub(2), h: r.h.saturating_sub(2) };
        round_rect(cv, inner, if pressed { KEY_DOWN } else { KEY_BG });
        let (cx, cy) = (r.x + r.w / 2, r.y + r.h / 2);
        let size = (r.h as f64 * 0.22).round().max(2.0) as u32;
        match key {
            Key::Button(button::UP) => triangle(cv, (cx, cy), size, Dir::Up, INK),
            Key::Button(button::DOWN) => triangle(cv, (cx, cy), size, Dir::Down, INK),
            Key::Button(button::LEFT) => triangle(cv, (cx, cy), size, Dir::Left, INK),
            Key::Button(button::RIGHT) => triangle(cv, (cx, cy), size, Dir::Right, INK),
            Key::Menu => {
                let w = (r.w as f64 * 0.46).round() as u32;
                let t = (r.h / 14).max(1);
                for i in [-1i32, 0, 1] {
                    let y = (cy as i32 + i * (size as i32)) as u32;
                    fill(cv, Rect { x: cx - w / 2, y: y.saturating_sub(t / 2), w, h: t }, INK);
                }
            }
            Key::Button(b) => {
                let label = key.label();
                let mut s = ((r.h as f64 * 0.42) / 7.0).floor().max(1.0) as u32;
                while s > 1 && text_width(label, s) + 4 > r.w {
                    s -= 1;
                }
                let ink = match *b {
                    button::A => INK_A,
                    button::B => INK_B,
                    _ => INK,
                };
                let tw = text_width(label, s);
                draw_text(cv, (cx.saturating_sub(tw / 2), cy.saturating_sub(7 * s / 2)), s, ink, label);
            }
        }
    }
}

fn fill(cv: &mut Canvas, r: Rect, c: u32) {
    let (x1, y1) = ((r.x + r.w).min(cv.w), (r.y + r.h).min(cv.h));
    for y in r.y.min(y1)..y1 {
        let row = (y * cv.w) as usize;
        if let Some(s) = cv.px.get_mut(row + r.x.min(x1) as usize..row + x1 as usize) {
            s.fill(c);
        }
    }
}

/// A rectangle with its corners cut a little.
fn round_rect(cv: &mut Canvas, r: Rect, c: u32) {
    let cut = (r.h / 8).clamp(1, 4).min(r.w / 2).min(r.h / 2);
    for i in 0..r.h {
        let inset = if i < cut { cut - i } else if i >= r.h - cut { i + 1 - (r.h - cut) } else { 0 };
        let w = r.w.saturating_sub(inset * 2);
        fill(cv, Rect { x: r.x + inset, y: r.y + i, w, h: 1 }, c);
    }
}

#[derive(Clone, Copy)]
enum Dir {
    Up,
    Down,
    Left,
    Right,
}

/// A triangle pointing `dir`, centred on (cx, cy), `size` pixels from its
/// tip to its base.
fn triangle(cv: &mut Canvas, (cx, cy): (u32, u32), size: u32, dir: Dir, c: u32) {
    let half = size / 2;
    for i in 0..=size {
        // Row i from the tip: as wide as it is far from the tip.
        match dir {
            Dir::Up => fill(cv, Rect { x: cx.saturating_sub(i), y: (cy + i).saturating_sub(half), w: 2 * i + 1, h: 1 }, c),
            Dir::Down => fill(cv, Rect { x: cx.saturating_sub(i), y: (cy + half).saturating_sub(i), w: 2 * i + 1, h: 1 }, c),
            Dir::Left => fill(cv, Rect { x: (cx + i).saturating_sub(half), y: cy.saturating_sub(i), w: 1, h: 2 * i + 1 }, c),
            Dir::Right => fill(cv, Rect { x: (cx + half).saturating_sub(i), y: cy.saturating_sub(i), w: 1, h: 2 * i + 1 }, c),
        }
    }
}

// ---------------------------------------------------------------- small text

/// A 5×7 capital-letter font: each row's low 5 bits, the left pixel first.
/// Lower case is drawn in capitals; what it doesn't have is a space.
fn glyph(c: char) -> [u8; 7] {
    match c.to_ascii_uppercase() {
        'A' => [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        'B' => [0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E],
        'C' => [0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E],
        'D' => [0x1C, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1C],
        'E' | 'É' | 'È' | 'Ê' | 'é' | 'è' | 'ê' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
        'F' => [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10],
        'G' => [0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F],
        'H' => [0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
        'I' => [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
        'J' => [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C],
        'K' => [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
        'L' => [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F],
        'M' => [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
        'N' => [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
        'O' => [0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'P' => [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10],
        'Q' => [0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D],
        'R' => [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
        'S' => [0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E],
        'T' => [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
        'U' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
        'V' => [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04],
        'W' => [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0A],
        'X' | '×' => [0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11],
        'Y' => [0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04],
        'Z' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F],
        '0' => [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
        '1' => [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
        '2' => [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
        '3' => [0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E],
        '4' => [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
        '5' => [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
        '6' => [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
        '7' => [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
        '8' => [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
        '9' => [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
        '.' => [0, 0, 0, 0, 0, 0x0C, 0x0C],
        ',' => [0, 0, 0, 0, 0x0C, 0x04, 0x08],
        ':' => [0, 0x0C, 0x0C, 0, 0x0C, 0x0C, 0],
        '!' => [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
        '?' => [0x0E, 0x11, 0x01, 0x02, 0x04, 0, 0x04],
        '-' | '−' | '–' | '—' => [0, 0, 0, 0x0E, 0, 0, 0],
        '+' => [0, 0x04, 0x04, 0x1F, 0x04, 0x04, 0],
        '=' => [0, 0, 0x1F, 0, 0x1F, 0, 0],
        '(' | '[' => [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
        ')' | ']' => [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
        '%' => [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03],
        '/' => [0, 0x01, 0x02, 0x04, 0x08, 0x10, 0],
        '\'' | '’' => [0x04, 0x04, 0x08, 0, 0, 0, 0],
        '"' | '“' | '”' => [0x0A, 0x0A, 0, 0, 0, 0, 0],
        '&' => [0x0C, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0D],
        '_' => [0, 0, 0, 0, 0, 0, 0x1F],
        '…' => [0, 0, 0, 0, 0, 0, 0x15],
        _ => [0; 7],
    }
}

/// How wide `text` is at `scale` (each font pixel is scale × scale).
pub fn text_width(text: &str, scale: u32) -> u32 {
    let n = text.chars().count() as u32;
    if n == 0 {
        0
    } else {
        (n * 6 - 1) * scale
    }
}

/// Writes `text` with its top-left corner at (x, y), clipped to the window.
pub fn draw_text(cv: &mut Canvas, (x, y): (u32, u32), scale: u32, color: u32, text: &str) {
    let s = scale.max(1);
    for (i, c) in text.chars().enumerate() {
        let gx = x + i as u32 * 6 * s;
        if gx >= cv.w {
            break;
        }
        for (row, bits) in glyph(c).iter().enumerate() {
            for col in 0..5u32 {
                if bits & (0x10 >> col) != 0 {
                    fill(cv, Rect { x: gx + col * s, y: y + row as u32 * s, w: s, h: s }, color);
                }
            }
        }
    }
}

/// A note in the top-left corner, for full screen, where the title bar that
/// usually shows it can't be seen. Cut short to fit the screen.
pub fn draw_note(cv: &mut Canvas, text: &str) {
    let s = (cv.h / 300).max(2);
    let pad = 4 * s;
    let room = (cv.w.saturating_sub(4 * pad) / (6 * s)) as usize;
    let mut t: String = text.chars().take(room).collect();
    if t.chars().count() < text.chars().count() && room > 1 {
        t = t.chars().take(room - 1).collect::<String>() + "…";
    }
    let box_ = Rect { x: pad, y: pad, w: text_width(&t, s) + 2 * pad, h: 7 * s + 2 * pad };
    fill(cv, box_, 0x0010_1216);
    draw_text(cv, (2 * pad, 2 * pad), s, INK, &t);
}

// ---------------------------------------------------------------- the mouse

/// Short presses queued for the game, one after another: the mouse wheel
/// moves through a menu one step per notch. Each tap holds its button for
/// a few frames, then lets go for a few, so the game sees every one.
#[derive(Default)]
pub struct Taps {
    queue: VecDeque<u16>,
    frame: u8,
}

const TAP_DOWN: u8 = 3;
const TAP_UP: u8 = 3;
/// Spinning the wheel fast queues at most this many steps.
const TAPS_KEPT: usize = 6;

impl Taps {
    pub fn push(&mut self, b: u16) {
        // Turning the wheel back drops the steps still queued the other way.
        if self.queue.back().is_some_and(|&last| last != b) {
            self.queue.truncate(1);
        }
        if self.queue.len() < TAPS_KEPT {
            self.queue.push_back(b);
        }
    }

    /// The buttons the taps hold this frame. Call once a frame.
    pub fn next_frame(&mut self) -> u16 {
        let Some(&b) = self.queue.front() else { return 0 };
        let down = self.frame < TAP_DOWN;
        self.frame += 1;
        if self.frame >= TAP_DOWN + TAP_UP {
            self.frame = 0;
            self.queue.pop_front();
        }
        if down {
            b
        } else {
            0
        }
    }

    pub fn clear(&mut self) {
        self.queue.clear();
        self.frame = 0;
    }
}

/// Turns wheel movement into whole notches. A mouse wheel sends whole lines;
/// a touchpad sends pixels, about 40 to a notch.
#[derive(Default)]
pub struct Wheel {
    x: f64,
    y: f64,
}

impl Wheel {
    /// `lines` is true for a mouse wheel (whole lines), false for pixels.
    /// Returns the notches right (+x) and up (+y) since the last call.
    pub fn turn(&mut self, dx: f64, dy: f64, lines: bool) -> (i32, i32) {
        let per = if lines { 1.0 } else { 40.0 };
        self.x += dx / per;
        self.y += dy / per;
        let (nx, ny) = (self.x.trunc(), self.y.trunc());
        self.x -= nx;
        self.y -= ny;
        (nx as i32, ny as i32)
    }
}

/// What a mouse button does in "Play with the mouse".
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MouseButton {
    Left,
    Right,
    Middle,
    /// The side button that goes back in a browser.
    Back,
    /// The side button that goes forward.
    Forward,
}

/// The game button a mouse button presses in "Play with the mouse": click
/// for A, right-click for B, the wheel's button for Start, the side buttons
/// for B and Select.
pub fn mouse_button(b: MouseButton) -> u16 {
    match b {
        MouseButton::Left => button::A,
        MouseButton::Right | MouseButton::Back => button::B,
        MouseButton::Middle => button::START,
        MouseButton::Forward => button::SELECT,
    }
}

/// Turbo A: while A is held it's pressed and let go over and over (on for
/// 3 frames, off for 3), for games that want A pressed again and again.
pub fn turbo(buttons: u16, frame: u64) -> u16 {
    if buttons & button::A != 0 && (frame / 3) % 2 == 1 {
        buttons & !button::A
    } else {
        buttons
    }
}

/// What the window's title says after the game's name (and what full screen
/// shows in its corner), most important first.
#[derive(Default)]
pub struct Status<'a> {
    pub note: Option<&'a str>,
    pub paused: bool,
    /// Waiting while another window is in front.
    pub background: bool,
    /// Fast forward turned on with Tab, and how fast.
    pub fast: Option<u8>,
    pub muted: bool,
}

pub fn status(s: &Status) -> Option<String> {
    if let Some(n) = s.note {
        Some(n.to_string())
    } else if s.paused {
        Some("Paused (P)".into())
    } else if s.background {
        Some("Paused while another window is in front".into())
    } else if let Some(n) = s.fast {
        Some(format!("Fast forward {n}× (Tab)"))
    } else if s.muted {
        Some("Muted (M)".into())
    } else {
        None
    }
}

/// Fast-forward speeds the menu offers.
pub const FAST_SPEEDS: [u8; 3] = [2, 3, 5];

// ---------------------------------------------------------------- the menu

/// Everything the right-click menu can do.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MenuAction {
    Pause,
    QuickSave,
    QuickLoad,
    LoadPrevious,
    FastForward,
    FastSpeed(u8),
    TurboA,
    Size(u8),
    FullScreen,
    Mute,
    Volume(u8),
    MousePlay,
    ButtonsBar,
    PauseInBackground,
    Picture,
    Help,
    Close,
    /// Kakusei's music player (in the main window).
    MusicPlayPause,
    MusicNext,
    MusicPrevious,
}

const VOLUMES: [u8; 4] = [25, 50, 75, 100];

impl MenuAction {
    /// The number a Windows menu returns for it (never 0, which means
    /// nothing was picked).
    pub fn id(self) -> u32 {
        use MenuAction::*;
        match self {
            Pause => 1,
            QuickSave => 2,
            QuickLoad => 3,
            LoadPrevious => 4,
            FastForward => 5,
            TurboA => 6,
            FullScreen => 7,
            Mute => 8,
            MousePlay => 9,
            ButtonsBar => 10,
            PauseInBackground => 11,
            Picture => 12,
            Help => 13,
            Close => 14,
            MusicPlayPause => 15,
            MusicNext => 16,
            MusicPrevious => 17,
            FastSpeed(n) => 100 + n as u32,
            Size(n) => 200 + n as u32,
            Volume(v) => 300 + v as u32,
        }
    }

    pub fn from_id(id: u32) -> Option<MenuAction> {
        use MenuAction::*;
        let simple = [
            Pause, QuickSave, QuickLoad, LoadPrevious, FastForward, TurboA, FullScreen, Mute, MousePlay, ButtonsBar, PauseInBackground, Picture, Help, Close,
            MusicPlayPause, MusicNext, MusicPrevious,
        ];
        simple
            .into_iter()
            .chain(FAST_SPEEDS.map(FastSpeed))
            .chain((1..=6).map(Size))
            .chain(VOLUMES.map(Volume))
            .find(|a| a.id() == id)
    }
}

/// What the menu shows ticked.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct MenuState {
    pub paused: bool,
    pub fast: bool,
    pub fast_speed: u8,
    pub turbo_a: bool,
    /// The window's size when it's a whole number of times the game's (1–6).
    pub size: Option<u8>,
    pub full_screen: bool,
    pub muted: bool,
    pub volume: u8,
    pub mouse_play: bool,
    pub buttons_bar: bool,
    pub pause_in_background: bool,
    /// What Kakusei's music player has on, when it has a song.
    pub music: Option<NowPlaying>,
}

/// The song in Kakusei's music player, as the main window tells the game window.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct NowPlaying {
    pub title: String,
    pub playing: bool,
}

/// What the game window prints for the main window when a music line is
/// picked (one line on its standard output).
pub fn music_command(a: MenuAction) -> Option<&'static str> {
    match a {
        MenuAction::MusicPlayPause => Some("kakusei-music:play-pause"),
        MenuAction::MusicNext => Some("kakusei-music:next"),
        MenuAction::MusicPrevious => Some("kakusei-music:previous"),
        _ => None,
    }
}

/// A command line from the game window, as the main window reads it.
pub fn parse_music_command(line: &str) -> Option<&'static str> {
    match line.trim() {
        "kakusei-music:play-pause" => Some("play-pause"),
        "kakusei-music:next" => Some("next"),
        "kakusei-music:previous" => Some("previous"),
        _ => None,
    }
}

/// The line the main window sends the game window about the song.
pub fn now_playing_line(now: Option<&NowPlaying>) -> String {
    match now {
        Some(n) => {
            let t: String = n.title.chars().filter(|c| !c.is_control()).take(80).collect();
            format!("now-playing\t{}\t{}\n", if n.playing { 1 } else { 0 }, t.trim())
        }
        None => "now-playing\t-\n".into(),
    }
}

/// Reads a line from `now_playing_line`: `Some(None)` = no song.
pub fn parse_now_playing(line: &str) -> Option<Option<NowPlaying>> {
    let rest = line.trim_end_matches(['\r', '\n']).strip_prefix("now-playing\t")?;
    if rest == "-" {
        return Some(None);
    }
    let (p, title) = rest.split_once('\t')?;
    Some(Some(NowPlaying { title: title.to_string(), playing: p == "1" }))
}

#[derive(Clone, Debug, PartialEq)]
pub enum MenuItem {
    /// A line to pick. Text after a tab shows on the right (its key).
    Action { label: String, action: MenuAction, checked: bool },
    Sub { label: String, items: Vec<MenuItem> },
    Separator,
}

fn item(label: &str, action: MenuAction, checked: bool) -> MenuItem {
    MenuItem::Action { label: label.into(), action, checked }
}

/// The right-click menu.
pub fn menu(s: &MenuState) -> Vec<MenuItem> {
    use MenuAction::*;
    use MenuItem::Separator;
    let mut items = vec![
        item("Pause\tP", Pause, s.paused),
        Separator,
        item("Quick save\tF5", QuickSave, false),
        item("Quick load\tF8", QuickLoad, false),
        item("Load the quick save before that\tF7", LoadPrevious, false),
        Separator,
        item("Fast forward\tTab", FastForward, s.fast),
        MenuItem::Sub { label: "Fast-forward speed".into(), items: FAST_SPEEDS.iter().map(|&n| item(&format!("{n}×"), FastSpeed(n), s.fast_speed == n)).collect() },
        item("Turbo A (holding A presses it again and again)", TurboA, s.turbo_a),
        Separator,
        MenuItem::Sub { label: "Window size".into(), items: (1..=6).map(|n| item(&format!("{n}×"), Size(n), !s.full_screen && s.size == Some(n))).collect() },
        item("Full screen\tF11", FullScreen, s.full_screen),
        Separator,
        item("Mute\tM", Mute, s.muted),
        MenuItem::Sub { label: "Volume".into(), items: VOLUMES.iter().map(|&v| item(&format!("{v}%"), Volume(v), !s.muted && s.volume == v)).collect() },
        Separator,
        item("Play with the mouse", MousePlay, s.mouse_play),
        item("On-screen buttons", ButtonsBar, s.buttons_bar),
        item("Pause when the window isn't in front", PauseInBackground, s.pause_in_background),
        Separator,
    ];
    if let Some(m) = &s.music {
        // A menu shows "&" as an underline: "&&" is one "&".
        let mut title: String = m.title.chars().take(40).collect();
        if m.title.chars().count() > 40 {
            title.push('…');
        }
        items.push(MenuItem::Sub {
            label: format!("Music: {}", title.replace('&', "&&")),
            items: vec![
                item(if m.playing { "Pause the music" } else { "Play the music" }, MusicPlayPause, false),
                item("Next song", MusicNext, false),
                item("Previous song", MusicPrevious, false),
            ],
        });
        items.push(Separator);
    }
    items.extend([
        item("Save a picture of the screen\tF12", Picture, false),
        item("Keys and mouse\tF1", Help, false),
        Separator,
        item("Close\tAlt+F4", Close, false),
    ]);
    items
}

/// What "Keys and mouse" shows.
pub fn help_text() -> String {
    [
        "Keyboard",
        "Arrows: move.  X: A.  Z: B.  S: X.  A: Y.  Q: L.  W: R.",
        "Enter: Start.  Backspace or right Shift: Select.",
        "Hold Space, or press Tab, to go fast.  P: pause.",
        "F5: quick save.  F8: quick load.  F7: the quick save before that.",
        "F11: full screen (Esc leaves it).  M: mute.  − and +: volume.",
        "F12: save a picture of the screen.  F1: this list.",
        "Shift+F10 or the Menu key: the menu.",
        "",
        "Mouse",
        "Right-click: the menu.",
        "With \"Play with the mouse\" on: click for A, right-click for B,",
        "the wheel moves up and down (Shift+wheel: left and right),",
        "click the wheel for Start, the side buttons are B and Select,",
        "and Ctrl+right-click opens the menu.",
        "",
        "On-screen buttons: click a button, or hold it down.",
    ]
    .join("\n")
}

/// The window size that's a whole number of times the game's, if it is one.
pub fn whole_size(inner_w: f64, inner_h: f64, game_w: f64, game_h: f64) -> Option<u8> {
    if game_w <= 0.0 || game_h <= 0.0 {
        return None;
    }
    let n = (inner_h / game_h).round();
    ((1.0..=6.0).contains(&n) && (inner_w - game_w * n).abs() < 2.0 && (inner_h - game_h * n).abs() < 2.0).then_some(n as u8)
}

// ---------------------------------------------------------------- pictures of the screen

/// A PNG of the game's picture (0RGB pixels), each pixel made `zoom` × `zoom`
/// so it stays sharp in picture viewers that blur small pictures.
pub fn picture_png(px: &[u32], w: u32, h: u32, zoom: u32) -> Result<Vec<u8>, String> {
    let z = zoom.max(1);
    if w == 0 || h == 0 || px.len() < (w * h) as usize {
        return Err("There's no picture yet.".into());
    }
    let (ow, oh) = (w * z, h * z);
    let mut rgb = Vec::with_capacity((ow * oh * 3) as usize);
    for y in 0..oh {
        let row = &px[((y / z) * w) as usize..((y / z + 1) * w) as usize];
        for x in 0..ow {
            let p = row[(x / z) as usize];
            rgb.extend_from_slice(&[(p >> 16) as u8, (p >> 8) as u8, p as u8]);
        }
    }
    let mut out = Vec::new();
    let mut enc = png::Encoder::new(&mut out, ow, oh);
    enc.set_color(png::ColorType::Rgb);
    enc.set_depth(png::BitDepth::Eight);
    let mut wr = enc.write_header().map_err(|e| e.to_string())?;
    wr.write_image_data(&rgb).map_err(|e| e.to_string())?;
    wr.finish().map_err(|e| e.to_string())?;
    Ok(out)
}

/// Where the next picture of a game goes: "<game> 1.png", "<game> 2.png"…
/// in `dir`, never over an older one.
pub fn picture_path(dir: &Path, title: &str) -> PathBuf {
    let safe: String = title.chars().map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { '_' } else { c }).collect();
    let safe = safe.trim().trim_end_matches('.');
    let safe = if safe.is_empty() { "Game" } else { safe };
    (1..).map(|n| dir.join(format!("{safe} {n}.png"))).find(|p| !p.exists()).unwrap_or_else(|| dir.join(format!("{safe}.png")))
}

/// The folder pictures go in: Pictures\Kakusei.
pub fn pictures_dir() -> PathBuf {
    dirs::picture_dir().unwrap_or_else(|| crate::changes::data_dir().join("pictures")).join("Kakusei")
}

// ---------------------------------------------------------------- Windows

/// Shows the menu where the pointer is and returns what was picked. The game
/// waits while it's open.
#[cfg(windows)]
pub fn show_menu(hwnd: isize, items: &[MenuItem]) -> Option<MenuAction> {
    use windows::Win32::Foundation::{HWND, POINT};
    use windows::Win32::UI::WindowsAndMessaging::{CreatePopupMenu, DestroyMenu, GetCursorPos, SetForegroundWindow, TrackPopupMenu, TPM_RETURNCMD, TPM_RIGHTBUTTON};
    // SAFETY: the menu is made, shown and destroyed here; `hwnd` is the
    // game window, alive while its event loop calls this.
    unsafe {
        let menu = CreatePopupMenu().ok()?;
        fill_menu(menu, items);
        let mut at = POINT::default();
        let _ = GetCursorPos(&mut at);
        let hwnd = HWND(hwnd as *mut std::ffi::c_void);
        let _ = SetForegroundWindow(hwnd);
        let picked = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_RIGHTBUTTON, at.x, at.y, None, hwnd, None);
        let _ = DestroyMenu(menu);
        MenuAction::from_id(picked.0 as u32)
    }
}

#[cfg(windows)]
unsafe fn fill_menu(menu: windows::Win32::UI::WindowsAndMessaging::HMENU, items: &[MenuItem]) {
    use windows::core::PCWSTR;
    use windows::Win32::UI::WindowsAndMessaging::{AppendMenuW, CreatePopupMenu, MF_CHECKED, MF_POPUP, MF_SEPARATOR, MF_STRING, MF_UNCHECKED};
    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    for it in items {
        // SAFETY: `menu` is a live menu; the strings outlive each call
        // (AppendMenuW copies them).
        unsafe {
            match it {
                MenuItem::Separator => {
                    let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
                }
                MenuItem::Action { label, action, checked } => {
                    let w = wide(label);
                    let _ = AppendMenuW(menu, MF_STRING | if *checked { MF_CHECKED } else { MF_UNCHECKED }, action.id() as usize, PCWSTR(w.as_ptr()));
                }
                MenuItem::Sub { label, items } => {
                    if let Ok(sub) = CreatePopupMenu() {
                        fill_menu(sub, items);
                        let w = wide(label);
                        let _ = AppendMenuW(menu, MF_STRING | MF_POPUP, sub.0 as usize, PCWSTR(w.as_ptr()));
                    }
                }
            }
        }
    }
}

#[cfg(not(windows))]
pub fn show_menu(_hwnd: isize, _items: &[MenuItem]) -> Option<MenuAction> {
    None
}

/// A message box owned by the game window.
#[cfg(windows)]
pub fn message(hwnd: isize, title: &str, text: &str) {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONINFORMATION, MB_OK};
    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let (t, x) = (wide(title), wide(text));
    // SAFETY: both strings are NUL-terminated and live for the call.
    unsafe {
        let _ = MessageBoxW(Some(HWND(hwnd as *mut std::ffi::c_void)), PCWSTR(x.as_ptr()), PCWSTR(t.as_ptr()), MB_OK | MB_ICONINFORMATION);
    }
}

#[cfg(not(windows))]
pub fn message(_hwnd: isize, _title: &str, _text: &str) {}

/// Tells Windows someone's playing, so the screen doesn't turn off. A
/// controller doesn't count as using the PC the way a keyboard or mouse
/// does, so without this the screen can go dark mid-game.
#[cfg(windows)]
pub fn still_playing() {
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};
    // SAFETY: no pointers; resets the idle timers once.
    unsafe {
        SetThreadExecutionState(ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED);
    }
}

#[cfg(not(windows))]
pub fn still_playing() {}

#[cfg(test)]
mod tests {
    use super::*;

    fn bar_for(w: u32, h: u32) -> (Rect, Vec<(Key, Rect)>) {
        let bh = bar_height(h, 1.0);
        let bar = Rect { x: 0, y: h - bh, w, h: bh };
        (bar, bar_keys(w, bar))
    }

    #[test]
    fn the_buttons_fit_the_bar_without_overlapping() {
        for (w, h) in [(160, 144), (480, 488), (720, 536), (1920, 1080), (90, 120)] {
            let (bar, keys) = bar_for(w, h);
            assert_eq!(keys.len(), 11, "{w}x{h}");
            for (i, (_, a)) in keys.iter().enumerate() {
                assert!(a.x + a.w <= w && a.y >= bar.y && a.y + a.h <= bar.y + bar.h, "{w}x{h}: {a:?} outside {bar:?}");
                for (_, b) in &keys[i + 1..] {
                    assert!(a.x + a.w <= b.x, "{w}x{h}: {a:?} overlaps {b:?}");
                }
            }
        }
    }

    #[test]
    fn a_click_finds_its_button() {
        let (bar, keys) = bar_for(720, 536);
        for (k, r) in &keys {
            let (cx, cy) = (r.x as f64 + r.w as f64 / 2.0, r.y as f64 + r.h as f64 / 2.0);
            assert_eq!(key_at(&keys, bar, cx, cy), Some(*k));
            // Just above the button, still on the bar.
            assert_eq!(key_at(&keys, bar, cx, bar.y as f64 + 1.0), Some(*k));
        }
        // Above the bar is the game, not a button.
        assert_eq!(key_at(&keys, bar, 360.0, bar.y as f64 - 1.0), None);
        // The empty middle of the bar between the D-pad and Select.
        let right = keys.iter().find(|(k, _)| *k == Key::Button(button::RIGHT)).unwrap().1;
        let select = keys.iter().find(|(k, _)| *k == Key::Button(button::SELECT)).unwrap().1;
        assert!(select.x >= right.x + right.w + 15, "{right:?} {select:?}");
        assert_eq!(key_at(&keys, bar, (right.x + right.w + select.x) as f64 / 2.0, (bar.y + bar.h / 2) as f64), None);
        // A, B and R sit on the right like a controller's; the menu on the left.
        let a = keys.iter().find(|(k, _)| *k == Key::Button(button::A)).unwrap().1;
        let b = keys.iter().find(|(k, _)| *k == Key::Button(button::B)).unwrap().1;
        assert!(b.x < a.x && a.x > 500);
        assert_eq!(keys[0].0, Key::Menu);
    }

    #[test]
    fn no_bar_in_a_tiny_window() {
        assert_eq!(bar_height(80, 1.0), 0);
        assert_eq!(bar_height(600, 1.0), 56);
        assert_eq!(bar_height(600, 1.5), 84);
        assert_eq!(bar_height(150, 1.0), 50);
    }

    #[test]
    fn the_bar_draws_inside_the_window() {
        let (w, h) = (480, 488);
        let (bar, keys) = bar_for(w, h);
        let mut px = vec![0u32; (w * h) as usize];
        draw_bar(&mut Canvas { px: &mut px, w, h }, bar, &keys, button::A, false);
        assert!(px[..(bar.y * w) as usize].iter().all(|&p| p == 0), "drew above the bar");
        assert!(px[(bar.y * w) as usize..].contains(&BAR_BG));
        assert!(px.contains(&INK_A) && px.contains(&KEY_DOWN));
        // A window too narrow for the labels still draws, clipped.
        let mut small = vec![0u32; 40 * 120];
        let (bar, keys) = (Rect { x: 0, y: 80, w: 40, h: 40 }, bar_keys(40, Rect { x: 0, y: 80, w: 40, h: 40 }));
        draw_bar(&mut Canvas { px: &mut small, w: 40, h: 120 }, bar, &keys, 0, true);
    }

    #[test]
    fn text_draws_in_capitals_and_is_cut_to_fit() {
        assert_eq!(text_width("", 2), 0);
        assert_eq!(text_width("A", 1), 5);
        assert_eq!(text_width("AB", 2), 22);
        assert_eq!(glyph('a'), glyph('A'));
        assert_eq!(glyph('é'), glyph('E'));
        assert_eq!(glyph('~'), [0; 7]);
        let (w, h) = (200, 100);
        let mut px = vec![0u32; (w * h) as usize];
        draw_note(&mut Canvas { px: &mut px, w, h }, "Quick save made (F8 loads it), and this note is far too long for the screen");
        let lit = px.iter().filter(|&&p| p == INK).count();
        assert!(lit > 50);
        // Nothing past the right edge wrapped onto the next rows' left side.
        assert!(px.iter().skip((90 * w) as usize).all(|&p| p == 0));
    }

    #[test]
    fn wheel_steps_are_taps_the_game_sees() {
        let mut t = Taps::default();
        assert_eq!(t.next_frame(), 0);
        t.push(button::DOWN);
        t.push(button::DOWN);
        let frames: Vec<u16> = (0..14).map(|_| t.next_frame()).collect();
        let d = button::DOWN;
        assert_eq!(frames, vec![d, d, d, 0, 0, 0, d, d, d, 0, 0, 0, 0, 0]);
        // A fast spin queues only so many steps.
        for _ in 0..50 {
            t.push(button::UP);
        }
        assert_eq!((0..100).filter(|_| t.next_frame() != 0).count(), TAPS_KEPT * TAP_DOWN as usize);
        // Turning back drops what's still queued the other way.
        for _ in 0..4 {
            t.push(button::DOWN);
        }
        t.push(button::UP);
        let n_down = (0..100).map(|_| t.next_frame()).filter(|&b| b == button::DOWN).count();
        assert_eq!(n_down, TAP_DOWN as usize);
        t.push(button::UP);
        t.clear();
        assert_eq!(t.next_frame(), 0);
    }

    #[test]
    fn a_touchpad_scrolls_in_notches() {
        let mut w = Wheel::default();
        assert_eq!(w.turn(0.0, -1.0, true), (0, -1));
        assert_eq!(w.turn(0.0, 25.0, false), (0, 0));
        assert_eq!(w.turn(0.0, 25.0, false), (0, 1));
        assert_eq!(w.turn(-80.0, 0.0, false), (-2, 0));
    }

    #[test]
    fn mouse_buttons_and_turbo() {
        assert_eq!(mouse_button(MouseButton::Left), button::A);
        assert_eq!(mouse_button(MouseButton::Right), button::B);
        assert_eq!(mouse_button(MouseButton::Middle), button::START);
        assert_eq!(mouse_button(MouseButton::Forward), button::SELECT);
        let held = button::A | button::UP;
        let seen: Vec<u16> = (0..12).map(|f| turbo(held, f)).collect();
        assert_eq!(seen.iter().filter(|&&b| b & button::A != 0).count(), 6);
        assert!(seen.iter().all(|&b| b & button::UP != 0));
        assert_eq!(turbo(button::B, 4), button::B);
    }

    #[test]
    fn every_menu_line_has_its_own_number() {
        let s = MenuState { fast_speed: 3, volume: 100, size: Some(3), pause_in_background: true, ..Default::default() };
        let mut seen = Vec::new();
        fn walk(items: &[MenuItem], seen: &mut Vec<(MenuAction, bool)>) {
            for i in items {
                match i {
                    MenuItem::Action { action, checked, .. } => seen.push((*action, *checked)),
                    MenuItem::Sub { items, .. } => walk(items, seen),
                    MenuItem::Separator => {}
                }
            }
        }
        walk(&menu(&s), &mut seen);
        let mut ids: Vec<u32> = seen.iter().map(|(a, _)| a.id()).collect();
        assert!(!ids.contains(&0));
        for (a, _) in &seen {
            assert_eq!(MenuAction::from_id(a.id()), Some(*a));
        }
        ids.sort();
        let n = ids.len();
        ids.dedup();
        assert_eq!(ids.len(), n);
        assert_eq!(MenuAction::from_id(0), None);
        assert_eq!(MenuAction::from_id(999), None);
        let ticked: Vec<MenuAction> = seen.iter().filter(|(_, c)| *c).map(|(a, _)| *a).collect();
        assert_eq!(ticked, vec![MenuAction::FastSpeed(3), MenuAction::Size(3), MenuAction::Volume(100), MenuAction::PauseInBackground]);
        // Muted: no volume is ticked, Mute is.
        let muted = MenuState { muted: true, ..s };
        let mut seen = Vec::new();
        walk(&menu(&muted), &mut seen);
        assert!(seen.contains(&(MenuAction::Mute, true)) && !seen.contains(&(MenuAction::Volume(100), true)));
        assert!(!seen.iter().any(|(a, _)| music_command(*a).is_some()), "no music lines without a song");

        // With a song on, its lines are there too, each with its own number.
        let playing = MenuState { music: Some(NowPlaying { title: "Rock & Roll".into(), playing: true }), ..muted };
        let items = menu(&playing);
        let sub = items.iter().find_map(|i| match i {
            MenuItem::Sub { label, items } if label.starts_with("Music") => Some((label.clone(), items.clone())),
            _ => None,
        });
        let (label, sub) = sub.expect("a Music menu");
        assert_eq!(label, "Music: Rock && Roll");
        assert!(matches!(&sub[0], MenuItem::Action { label, action: MenuAction::MusicPlayPause, .. } if label == "Pause the music"));
        let mut seen = Vec::new();
        walk(&items, &mut seen);
        let mut ids: Vec<u32> = seen.iter().map(|(a, _)| a.id()).collect();
        for (a, _) in &seen {
            assert_eq!(MenuAction::from_id(a.id()), Some(*a));
        }
        ids.sort();
        let n = ids.len();
        ids.dedup();
        assert_eq!(ids.len(), n);
    }

    #[test]
    fn the_game_window_and_the_music_player_understand_each_other() {
        for a in [MenuAction::MusicPlayPause, MenuAction::MusicNext, MenuAction::MusicPrevious] {
            let line = music_command(a).unwrap();
            assert!(parse_music_command(&format!("{line}\r\n")).is_some());
        }
        assert_eq!(music_command(MenuAction::Pause), None);
        assert_eq!(parse_music_command("kakusei-music:rm -rf"), None);
        assert_eq!(parse_music_command("hello"), None);

        let n = NowPlaying { title: "Night\tDrive\n".into(), playing: true };
        let line = now_playing_line(Some(&n));
        assert_eq!(line.matches('\n').count(), 1, "one line, whatever the title");
        assert_eq!(parse_now_playing(&line), Some(Some(NowPlaying { title: "NightDrive".into(), playing: true })));
        assert_eq!(parse_now_playing(&now_playing_line(None)), Some(None));
        assert_eq!(parse_now_playing("something else"), None);
    }

    #[test]
    fn whole_number_window_sizes() {
        assert_eq!(whole_size(720.0, 480.0, 240.0, 160.0), Some(3));
        assert_eq!(whole_size(721.0, 480.0, 240.0, 160.0), Some(3));
        assert_eq!(whole_size(700.0, 480.0, 240.0, 160.0), None);
        assert_eq!(whole_size(2400.0, 1600.0, 240.0, 160.0), None);
        assert_eq!(whole_size(1.0, 1.0, 0.0, 0.0), None);
    }

    #[test]
    fn pictures_are_sharp_pngs_that_never_overwrite() {
        let px = [0x00ff_0000, 0x0000_ff00, 0x0000_00ff, 0x00ff_ffff];
        let png = picture_png(&px, 2, 2, 3).unwrap();
        let dec = png::Decoder::new(std::io::Cursor::new(png));
        let mut r = dec.read_info().unwrap();
        let mut buf = vec![0; r.output_buffer_size().unwrap()];
        let info = r.next_frame(&mut buf).unwrap();
        assert_eq!((info.width, info.height), (6, 6));
        assert_eq!(&buf[..3], &[255, 0, 0]);
        // Row 4 (second game row), column 0: blue.
        let at = (4 * 6) * 3;
        assert_eq!(&buf[at..at + 3], &[0, 0, 255]);
        assert!(picture_png(&px, 3, 3, 1).is_err());

        let dir = tempfile::tempdir().unwrap();
        let first = picture_path(dir.path(), "Pokémon: Emerald?");
        assert_eq!(first.file_name().unwrap().to_string_lossy(), "Pokémon_ Emerald_ 1.png");
        std::fs::write(&first, b"x").unwrap();
        assert_eq!(picture_path(dir.path(), "Pokémon: Emerald?").file_name().unwrap().to_string_lossy(), "Pokémon_ Emerald_ 2.png");
        assert_eq!(picture_path(dir.path(), " ... ").file_name().unwrap().to_string_lossy(), "Game 1.png");
    }

    #[test]
    fn the_title_says_the_most_important_thing() {
        assert_eq!(status(&Status::default()), None);
        assert_eq!(status(&Status { muted: true, ..Default::default() }).unwrap(), "Muted (M)");
        assert_eq!(status(&Status { muted: true, fast: Some(3), ..Default::default() }).unwrap(), "Fast forward 3× (Tab)");
        assert_eq!(status(&Status { fast: Some(3), background: true, ..Default::default() }).unwrap(), "Paused while another window is in front");
        assert_eq!(status(&Status { background: true, paused: true, ..Default::default() }).unwrap(), "Paused (P)");
        assert_eq!(status(&Status { paused: true, note: Some("Quick save made"), ..Default::default() }).unwrap(), "Quick save made");
    }

    #[test]
    fn the_help_names_the_menu_keys() {
        let h = help_text();
        assert!(h.contains("Shift+F10") && h.contains("Ctrl+right-click") && h.contains("F12"));
    }
}
