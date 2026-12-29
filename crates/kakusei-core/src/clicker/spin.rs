//! Auto-spin: presses a game's spin button again and again, reads what each
//! spin gave from a box on the screen (with Windows' own text reading, on this
//! PC), and stops when it's one on your list, or its rarity is.
//!
//! It never clicks where it would buy something: before each click it reads
//! what's under the spot, and stops if it says Buy, Robux or Purchase. When the
//! box doesn't change after a spin (out of spins, a pop-up in the way), it looks
//! for a buy prompt around the boxes before spinning again, and stops after a
//! few spins that changed nothing.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use super::engine::{End, Out, Run};
use super::{Macro, Point, Rect};

pub const SETTLE_MIN_MS: u64 = 200;
pub const SETTLE_MAX_MS: u64 = 60_000;
pub const SPINS_MAX: u32 = 10_000;
pub const LIST_MAX: usize = 50;
pub const ENTRY_MAX: usize = 60;
pub const BOX_MIN: i32 = 8;
pub const BOX_MAX: i32 = 4000;
/// Spins in a row that changed nothing in the box, then it stops.
pub const STUCK_SPINS: u32 = 3;
/// Spins shown on the page.
pub const HISTORY_MAX: usize = 50;
/// The area read under a spot before clicking it.
pub const GUARD_W: i32 = 180;
pub const GUARD_H: i32 = 64;
/// How often the box is looked at while a spin settles.
pub const LOOK_MS: u64 = 250;
/// How much of the rarity box must be the colour.
pub const COLOUR_SHARE: f64 = 0.10;
/// How near a pixel must be to the rarity colour (straight-line distance, since 0.35.2;
/// before, 40 each way let gold pass for orange).
pub const COLOUR_NEAR: i32 = 40;
/// After the wait, the longest it waits more for the box to hold still before reading (since 0.35.2).
pub const STEADY_MS: u64 = 3000;
/// Between two reads of a box that matched: a hit counts once two looks in a row agree (since 0.35.2).
pub const CONFIRM_MS: u64 = 300;
/// The longest side Windows reads in one go.
pub const READ_MAX_SIDE: u32 = 2600;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum How {
    /// Click the spin button.
    #[default]
    Click,
    /// Press a key.
    Key,
    /// Play a recording (for spins that take more than one click).
    Recording,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "lowercase")]
pub enum RarityBy {
    #[default]
    Text,
    Colour,
}

pub type Rgb = [u8; 3];

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Spin {
    pub how: How,
    /// The spin button (How::Click).
    pub at: Option<Point>,
    /// The key that spins (How::Key): a letter, a number, Space or Enter.
    pub key: String,
    /// The recording that spins (How::Recording).
    pub recording: Option<String>,
    /// How long after spinning the result is shown and can be read.
    pub settle_ms: u64,
    /// Where the game shows what you got.
    pub name_box: Option<Rect>,
    /// Stop when the box reads one of these.
    pub keep: Vec<String>,
    /// Where the game shows its rarity, if it does.
    pub rarity_box: Option<Rect>,
    pub rarity_by: RarityBy,
    /// Stop when the rarity box reads one of these.
    pub rarities: Vec<String>,
    /// Or, by colour: stop when the rarity box shows this colour.
    pub colour: Option<Rgb>,
    /// Stop after this many spins, whatever they gave.
    pub max_spins: u32,
    /// Stop after [`STUCK_SPINS`] spins in a row that changed nothing in the box.
    pub stuck_stop: bool,
    /// A sound when it gets one.
    pub sound: bool,
    /// A Windows notification when it gets one.
    pub notify: bool,
}

impl Default for Spin {
    fn default() -> Self {
        Spin {
            how: How::Click,
            at: None,
            key: "E".into(),
            recording: None,
            settle_ms: 3000,
            name_box: None,
            keep: vec![],
            rarity_box: None,
            rarity_by: RarityBy::Text,
            rarities: vec![],
            colour: None,
            max_spins: 100,
            stuck_stop: true,
            sound: true,
            notify: true,
        }
    }
}

/// Keys that can spin: (name, virtual key, scan code).
pub const SPIN_KEYS: &[(&str, u16, u16)] = &[
    ("A", 0x41, 0x1E), ("B", 0x42, 0x30), ("C", 0x43, 0x2E), ("D", 0x44, 0x20), ("E", 0x45, 0x12), ("F", 0x46, 0x21),
    ("G", 0x47, 0x22), ("H", 0x48, 0x23), ("I", 0x49, 0x17), ("J", 0x4A, 0x24), ("K", 0x4B, 0x25), ("L", 0x4C, 0x26),
    ("M", 0x4D, 0x32), ("N", 0x4E, 0x31), ("O", 0x4F, 0x18), ("P", 0x50, 0x19), ("Q", 0x51, 0x10), ("R", 0x52, 0x13),
    ("S", 0x53, 0x1F), ("T", 0x54, 0x14), ("U", 0x55, 0x16), ("V", 0x56, 0x2F), ("W", 0x57, 0x11), ("X", 0x58, 0x2D),
    ("Y", 0x59, 0x15), ("Z", 0x5A, 0x2C), ("1", 0x31, 0x02), ("2", 0x32, 0x03), ("3", 0x33, 0x04), ("4", 0x34, 0x05),
    ("5", 0x35, 0x06), ("6", 0x36, 0x07), ("7", 0x37, 0x08), ("8", 0x38, 0x09), ("9", 0x39, 0x0A), ("0", 0x30, 0x0B),
    ("Space", 0x20, 0x39), ("Enter", 0x0D, 0x1C),
];

pub fn spin_key(name: &str) -> Option<(u16, u16)> {
    SPIN_KEYS.iter().find(|(n, ..)| *n == name).map(|(_, vk, scan)| (*vk, *scan))
}

fn box_ok(r: &Rect) -> bool {
    (BOX_MIN..=BOX_MAX).contains(&r.w) && (BOX_MIN..=BOX_MAX).contains(&r.h) && r.x.abs() <= super::COORD_MAX && r.y.abs() <= super::COORD_MAX
}

fn list_ok(list: &[String], what: &str) -> Result<(), String> {
    if list.len() > LIST_MAX {
        return Err(format!("At most {LIST_MAX} {what} on the list."));
    }
    if list.iter().any(|e| e.trim().is_empty() || e.chars().count() > ENTRY_MAX || e.chars().any(char::is_control)) {
        return Err(format!("Each of the {what} on the list must be 1 to {ENTRY_MAX} characters."));
    }
    Ok(())
}

/// Checked whenever the settings are saved.
pub fn check(s: &Spin) -> Result<(), String> {
    if !(SETTLE_MIN_MS..=SETTLE_MAX_MS).contains(&s.settle_ms) {
        return Err("Wait from 0.2 to 60 seconds for the result.".into());
    }
    if !(1..=SPINS_MAX).contains(&s.max_spins) {
        return Err(format!("Spin from 1 to {SPINS_MAX} times at most."));
    }
    if spin_key(&s.key).is_none() {
        return Err(format!("{} can't spin: pick a letter, a number, Space or Enter.", s.key));
    }
    if s.at.is_some_and(|p| p.x.abs() > super::COORD_MAX || p.y.abs() > super::COORD_MAX) {
        return Err("That spot isn't on any screen.".into());
    }
    if s.name_box.iter().chain(s.rarity_box.iter()).any(|r| !box_ok(r)) {
        return Err(format!("A box must be {BOX_MIN} to {BOX_MAX} pixels each way: draw it again."));
    }
    list_ok(&s.keep, "names")?;
    list_ok(&s.rarities, "rarities")?;
    if s.recording.as_deref().is_some_and(|id| !super::id_ok(id)) {
        return Err("That recording doesn't exist.".into());
    }
    Ok(())
}

/// What's still needed before it can spin.
pub fn ready(s: &Spin) -> Result<(), String> {
    match s.how {
        How::Click if s.at.is_none() => return Err("Pick where the spin button is first.".into()),
        How::Recording if s.recording.is_none() => return Err("Choose the recording that spins first.".into()),
        _ => {}
    }
    if s.name_box.is_none() && s.rarity_box.is_none() {
        return Err("Draw the box where the game shows what you got first.".into());
    }
    if !wants_name(s) && !wants_rarity(s) {
        return Err(if s.name_box.is_some() { "Add what you're after to the list first." } else { "Add the rarity you're after first." }.into());
    }
    Ok(())
}

fn wants_name(s: &Spin) -> bool {
    s.name_box.is_some() && !s.keep.is_empty()
}

fn wants_rarity(s: &Spin) -> bool {
    s.rarity_box.is_some()
        && match s.rarity_by {
            RarityBy::Text => !s.rarities.is_empty(),
            RarityBy::Colour => s.colour.is_some(),
        }
}

// ---------------------------------------------------------------- reading

/// A letter without its accent: "Ryū" reads as "Ryu" (since 0.35.2).
fn plain(c: char) -> char {
    match c {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => 'a',
        'ç' | 'ć' | 'č' => 'c',
        'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ė' | 'ę' | 'ě' => 'e',
        'ì' | 'í' | 'î' | 'ï' | 'ī' | 'į' | 'ı' => 'i',
        'ñ' | 'ń' | 'ň' => 'n',
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ő' => 'o',
        'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' | 'ű' | 'ų' => 'u',
        'ý' | 'ÿ' => 'y',
        'ś' | 'š' => 's',
        'ź' | 'ż' | 'ž' => 'z',
        c => c,
    }
}

/// A word as it's compared: digits that reading often puts for letters in a
/// word ("Drag0n", "K1tsune", "Ma5k") and "rn" for "m" are evened out on both sides.
fn even(w: &str) -> String {
    let w = if w.chars().any(char::is_alphabetic) && w.chars().any(|c| c.is_ascii_digit()) {
        w.chars()
            .map(|c| match c {
                '0' => 'o',
                '1' => 'i',
                '5' => 's',
                c => c,
            })
            .collect()
    } else {
        w.to_string()
    };
    w.replace("rn", "m").replace("vv", "w")
}

/// Lower case, letters and numbers only, without accents, in words.
pub fn words(s: &str) -> Vec<String> {
    s.chars()
        .map(|c| if c.is_alphanumeric() { plain(c.to_lowercase().next().unwrap_or(c)) } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .map(even)
        .collect()
}

fn distance(a: &[char], b: &[char]) -> usize {
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    let mut cur = vec![0; b.len() + 1];
    for (i, ca) in a.iter().enumerate() {
        cur[0] = i + 1;
        for (j, cb) in b.iter().enumerate() {
            cur[j + 1] = (prev[j] + usize::from(ca != cb)).min(prev[j + 1] + 1).min(cur[j] + 1);
        }
        std::mem::swap(&mut prev, &mut cur);
    }
    prev[b.len()]
}

/// Whether text read off the screen has `want` in it, as whole words, letting
/// the reading get a letter wrong in six (case, spaces and marks don't count).
pub fn matches(read: &str, want: &str) -> bool {
    let w = words(want);
    if w.is_empty() {
        return false;
    }
    let target: Vec<char> = w.concat().chars().collect();
    let allowed = target.len() / 6;
    let t = words(read);
    // Reading can run two words together or split one.
    for len in [w.len().saturating_sub(1).max(1), w.len(), w.len() + 1] {
        for start in 0..t.len().saturating_sub(len - 1) {
            let cand: Vec<char> = t[start..start + len].concat().chars().collect();
            if cand.len().abs_diff(target.len()) <= allowed && distance(&cand, &target) <= allowed {
                return true;
            }
        }
    }
    false
}

/// The first entry on the list that the text has.
pub fn found_in<'a>(read: &str, list: &'a [String]) -> Option<&'a str> {
    list.iter().find(|e| matches(read, e)).map(|e| e.trim())
}

/// A word that means clicking would buy something, if the text has one.
pub fn buy_word(read: &str) -> Option<String> {
    if read.to_lowercase().contains("r$") {
        return Some("R$".into());
    }
    let w = words(read);
    ["robux", "buy", "purchase", "purchases"].iter().find(|b| w.iter().any(|x| x == *b)).map(|b| b.to_string())
}

/// Pixels in a box: blue, green, red, alpha, top row first.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Frame {
    pub w: u32,
    pub h: u32,
    pub px: Vec<u8>,
}

impl Frame {
    fn pixels(&self) -> impl Iterator<Item = (u8, u8, u8)> + '_ {
        self.px.chunks_exact(4).map(|p| (p[2], p[1], p[0]))
    }
}

/// Whether two looks at a box differ (more than a speck of it changed).
pub fn changed(a: &Frame, b: &Frame) -> bool {
    if a.w != b.w || a.h != b.h || a.px.len() != b.px.len() {
        return true;
    }
    let total = (a.px.len() / 4).max(1);
    let differ = a.px.chunks_exact(4).zip(b.px.chunks_exact(4)).filter(|(x, y)| (0..3).any(|i| x[i].abs_diff(y[i]) > 30)).count();
    differ * 200 > total
}

fn near(p: (u8, u8, u8), c: Rgb) -> bool {
    let d = |a: u8, b: u8| (a as i32 - b as i32).pow(2);
    d(p.0, c[0]) + d(p.1, c[1]) + d(p.2, c[2]) <= COLOUR_NEAR * COLOUR_NEAR
}

/// How many times bigger a box is read: letters 40 to 50 pixels high read best,
/// and Windows reads at most `max_side` pixels each way.
pub fn read_scale(f: &Frame, max_side: u32) -> u32 {
    let k = 48u32.div_ceil(f.h.max(1)).clamp(1, 4);
    k.min((max_side / f.w.max(f.h).max(1)).max(1))
}

/// The box `k` times bigger, smoothly (blocky letters read worse).
pub fn scaled(f: &Frame, k: u32) -> Frame {
    if k <= 1 || f.w == 0 || f.h == 0 || f.px.len() < (f.w * f.h * 4) as usize {
        return f.clone();
    }
    let (w, h) = (f.w * k, f.h * k);
    let mut px = Vec::with_capacity((w * h * 4) as usize);
    let at = |x: u32, y: u32, i: usize| f.px[((y.min(f.h - 1) * f.w + x.min(f.w - 1)) * 4) as usize + i] as f32;
    for y in 0..h {
        let fy = ((y as f32 + 0.5) / k as f32 - 0.5).max(0.0);
        let (y0, ty) = (fy as u32, fy.fract());
        for x in 0..w {
            let fx = ((x as f32 + 0.5) / k as f32 - 0.5).max(0.0);
            let (x0, tx) = (fx as u32, fx.fract());
            for i in 0..3 {
                let top = at(x0, y0, i) * (1.0 - tx) + at(x0 + 1, y0, i) * tx;
                let bottom = at(x0, y0 + 1, i) * (1.0 - tx) + at(x0 + 1, y0 + 1, i) * tx;
                px.push((top * (1.0 - ty) + bottom * ty).round() as u8);
            }
            px.push(255);
        }
    }
    Frame { w, h, px }
}

/// The box made easy to read (since 0.35.2): grey, dark letters on white
/// whether the game's are light or dark, coloured or glowing, with a white
/// margin. Letters are taken to be the smaller part of the box.
pub fn for_reading(f: &Frame, max_side: u32) -> Frame {
    const PAD: u32 = 12;
    if f.w == 0 || f.h == 0 || f.px.len() < (f.w * f.h * 4) as usize {
        return f.clone();
    }
    let big = scaled(f, read_scale(f, max_side.saturating_sub(PAD * 2).max(1)));
    let grey: Vec<u8> = big.px.chunks_exact(4).map(|p| ((p[2] as u32 * 299 + p[1] as u32 * 587 + p[0] as u32 * 114) / 1000) as u8).collect();
    // Otsu's split between the two kinds of pixel.
    let mut hist = [0u64; 256];
    for &g in &grey {
        hist[g as usize] += 1;
    }
    let total = grey.len() as f64;
    let sum: f64 = hist.iter().enumerate().map(|(i, &n)| i as f64 * n as f64).sum();
    let (mut below, mut below_sum, mut best, mut cut) = (0f64, 0f64, -1f64, 128u8);
    for (i, &n) in hist.iter().enumerate() {
        below += n as f64;
        below_sum += i as f64 * n as f64;
        let above = total - below;
        if below == 0.0 || above == 0.0 {
            continue;
        }
        let (m0, m1) = (below_sum / below, (sum - below_sum) / above);
        let between = below * above * (m0 - m1) * (m0 - m1);
        if between > best {
            best = between;
            cut = i as u8;
        }
    }
    let light = grey.iter().filter(|&&g| g > cut).count();
    let letters_light = light * 2 < grey.len();
    let (w, h) = (big.w + PAD * 2, big.h + PAD * 2);
    let mut px = vec![255u8; (w * h * 4) as usize];
    for y in 0..big.h {
        for x in 0..big.w {
            let g = grey[(y * big.w + x) as usize];
            let letter = if letters_light { g > cut } else { g <= cut };
            if letter {
                let i = (((y + PAD) * w + x + PAD) * 4) as usize;
                px[i..i + 3].fill(0);
            }
        }
    }
    Frame { w, h, px }
}

/// Of a few readings of one box, the one that looks most like words.
pub fn best(readings: &[String]) -> String {
    let score = |t: &str| t.chars().map(|c| if c.is_alphanumeric() { 2 } else if c.is_whitespace() { 0 } else { -3 }).sum::<i32>();
    readings.iter().max_by_key(|t| score(t)).cloned().unwrap_or_default()
}

/// The average colour of a few pixels (a colour wait looks at 3 × 3).
pub fn average(f: &Frame) -> Rgb {
    let mut sum = [0u64; 3];
    let mut n = 0u64;
    for p in f.pixels() {
        sum[0] += p.0 as u64;
        sum[1] += p.1 as u64;
        sum[2] += p.2 as u64;
        n += 1;
    }
    let n = n.max(1);
    [(sum[0] / n) as u8, (sum[1] / n) as u8, (sum[2] / n) as u8]
}

/// Whether two colours are near enough to be the same (as the rarity colour is read).
pub fn close(a: Rgb, b: Rgb) -> bool {
    near((a[0], a[1], a[2]), b)
}

/// "3 seconds", "1.5 seconds", "2 minutes".
pub fn seconds(ms: u64) -> String {
    if ms >= 120_000 && ms.is_multiple_of(60_000) {
        return format!("{} minutes", ms / 60_000);
    }
    let s = ms as f64 / 1000.0;
    let t = if ms.is_multiple_of(1000) { format!("{}", ms / 1000) } else { format!("{:.1}", s).trim_end_matches('0').trim_end_matches('.').to_string() };
    if t == "1" { "1 second".into() } else { format!("{t} seconds") }
}

/// How much of the box is near the colour, 0 to 1.
pub fn share(f: &Frame, c: Rgb) -> f64 {
    let total = f.px.len() / 4;
    if total == 0 {
        return 0.0;
    }
    f.pixels().filter(|p| near(*p, c)).count() as f64 / total as f64
}

/// The box's main colour: the commonest bright one (rarities are coloured),
/// else the commonest.
pub fn main_colour(f: &Frame) -> Option<Rgb> {
    let mut buckets: std::collections::HashMap<(u8, u8, u8), (u64, [u64; 3])> = std::collections::HashMap::new();
    for p in f.pixels() {
        let e = buckets.entry((p.0 >> 4, p.1 >> 4, p.2 >> 4)).or_default();
        e.0 += 1;
        e.1[0] += p.0 as u64;
        e.1[1] += p.1 as u64;
        e.1[2] += p.2 as u64;
    }
    let bright = |k: &(u8, u8, u8)| k.0.max(k.1).max(k.2) - k.0.min(k.1).min(k.2) >= 4;
    let best = buckets.iter().filter(|(k, _)| bright(k)).max_by_key(|(_, v)| v.0).or_else(|| buckets.iter().max_by_key(|(_, v)| v.0))?;
    let (n, sum) = best.1;
    Some([(sum[0] / n) as u8, (sum[1] / n) as u8, (sum[2] / n) as u8])
}

/// A small PNG of the box (at most 320 pixels wide), as a data URL.
pub fn picture(f: &Frame) -> String {
    use base64::Engine as _;
    if f.w == 0 || f.h == 0 || f.px.len() < (f.w * f.h * 4) as usize {
        return String::new();
    }
    let step = f.w.div_ceil(320).max(1);
    let (w, h) = (f.w.div_ceil(step), f.h.div_ceil(step));
    let mut rgba = Vec::with_capacity((w * h * 4) as usize);
    for y in 0..h {
        for x in 0..w {
            let i = (((y * step).min(f.h - 1) * f.w + (x * step).min(f.w - 1)) * 4) as usize;
            rgba.extend([f.px[i + 2], f.px[i + 1], f.px[i], 255]);
        }
    }
    let mut out = vec![];
    {
        let mut enc = png::Encoder::new(&mut out, w, h);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let Ok(mut wr) = enc.write_header() else { return String::new() };
        if wr.write_image_data(&rgba).is_err() {
            return String::new();
        }
    }
    format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(out))
}

/// Looks at and reads the screen: Windows' own screen copy and text reading.
pub trait Eyes {
    fn grab(&self, r: Rect) -> Result<Frame, String>;
    fn read(&self, f: &Frame) -> Result<String, String>;
    /// Every way it can read the box (since 0.35.2 on Windows: as it is, and made easy to read).
    fn readings(&self, f: &Frame) -> Result<Vec<String>, String> {
        self.read(f).map(|t| vec![t])
    }
    /// A sound to say it got one.
    fn chime(&self);
}

// ---------------------------------------------------------------- what it saw

/// One spin, for the page: what the boxes read.
#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Seen {
    pub n: u32,
    pub name: Option<String>,
    /// The rarity read, or for a colour: "Your colour" / "Another colour".
    pub rarity: Option<String>,
    /// What on the list it matched.
    pub hit: Option<String>,
    /// The box changed after the spin.
    pub changed: bool,
    /// The box held still before it was read (since 0.35.2); when it never did,
    /// the result may have been read while it was still moving.
    pub still: bool,
}

#[derive(Debug, Default)]
pub struct Log {
    pub spins: u32,
    pub history: VecDeque<Seen>,
    /// What each spin read, and how often.
    pub tally: Vec<(String, u32)>,
    pub found: Option<Seen>,
    /// Why it stopped early, if it stopped itself.
    pub reason: Option<String>,
}

impl Log {
    fn add(&mut self, seen: Seen) {
        self.spins = seen.n;
        let key = seen.name.clone().or_else(|| seen.rarity.clone()).unwrap_or_else(|| "(nothing read)".into());
        let key: String = key.chars().take(40).collect();
        match self.tally.iter_mut().find(|(k, _)| k.eq_ignore_ascii_case(&key)) {
            Some((_, n)) => *n += 1,
            None => self.tally.push((key, 1)),
        }
        self.tally.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        if seen.hit.is_some() {
            self.found = Some(seen.clone());
        }
        self.history.push_front(seen);
        self.history.truncate(HISTORY_MAX);
    }
}

/// For the page and the tiny bar.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub spins: u32,
    pub max: u32,
    pub last: Option<Seen>,
    pub history: Vec<Seen>,
    /// The commonest twelve.
    pub tally: Vec<(String, u32)>,
    pub found: Option<Seen>,
}

impl Log {
    pub fn status(&self, max: u32) -> Status {
        Status {
            spins: self.spins,
            max,
            last: self.history.front().cloned(),
            history: self.history.iter().cloned().collect(),
            tally: self.tally.iter().take(12).cloned().collect(),
            found: self.found.clone(),
        }
    }
}

/// What it says when it stops by itself.
pub fn ended(log: &Log) -> String {
    if let Some(f) = &log.found {
        let what = f.hit.clone().unwrap_or_default();
        let by_name = f.name.as_deref().is_some_and(|t| matches(t, &what));
        if !by_name && f.rarity.as_deref() == Some("Your colour") {
            let got = f.name.as_deref().filter(|t| !t.is_empty()).map(|t| format!(": \u{201c}{t}\u{201d}")).unwrap_or_default();
            return format!("Got your rarity colour on spin {}{got}.", f.n);
        }
        // What was read where it matched: the name, or the rarity.
        let read = if by_name { f.name.clone() } else { f.rarity.clone() }.unwrap_or_default();
        let read = if matches_exactly(&read, &what) { String::new() } else { format!(" (read \u{201c}{read}\u{201d})") };
        return format!("Got \u{201c}{what}\u{201d} on spin {}{read}.", f.n);
    }
    if let Some(r) = &log.reason {
        return r.clone();
    }
    format!("Spun {} {} without getting one on your list.", log.spins, if log.spins == 1 { "time" } else { "times" })
}

fn matches_exactly(a: &str, b: &str) -> bool {
    words(a) == words(b)
}

// ---------------------------------------------------------------- spinning

fn expand(r: Rect, by: i32, screen: Rect) -> Rect {
    let x = (r.x - by).max(screen.x);
    let y = (r.y - by).max(screen.y);
    let right = (r.x + r.w + by).min(screen.x + screen.w);
    let bottom = (r.y + r.h + by).min(screen.y + screen.h);
    Rect { x, y, w: (right - x).max(1), h: (bottom - y).max(1) }
}

fn union(a: Rect, b: Rect) -> Rect {
    let x = a.x.min(b.x);
    let y = a.y.min(b.y);
    Rect { x, y, w: (a.x + a.w).max(b.x + b.w) - x, h: (a.y + a.h).max(b.y + b.h) - y }
}

/// The area read under a spot before it's clicked.
pub fn guard_box(p: Point, screen: Rect) -> Rect {
    let x = (p.x - GUARD_W / 2).max(screen.x);
    let y = (p.y - GUARD_H / 2).max(screen.y);
    Rect { x, y, w: GUARD_W.min(screen.x + screen.w - x).max(1), h: GUARD_H.min(screen.y + screen.h - y).max(1) }
}

/// Stops instead of clicking a spot that reads like a buy button.
pub fn guard(eyes: &dyn Eyes, p: Point, screen: Rect) -> Result<(), String> {
    let text = eyes.read(&eyes.grab(guard_box(p, screen))?)?;
    match buy_word(&text) {
        Some(w) => Err(format!("Stopped before clicking: the spot says \u{201c}{w}\u{201d}. Kakusei never clicks where it might buy something.")),
        None => Ok(()),
    }
}

/// What one look at the boxes read: the name, the rarity, and what on the list it matched.
type Look = (Option<String>, Option<String>, Option<String>);

macro_rules! tri {
    ($e:expr) => {
        match $e {
            Ok(v) => v,
            Err(end) => return end,
        }
    };
}

fn eye<T>(r: Result<T, String>) -> Result<T, End> {
    r.map_err(End::Failed)
}

/// Spins until it gets one on the list, the most spins, Stop, or something
/// that looks wrong. `told` is called after each spin.
pub fn run_spin(s: &Spin, m: Option<&Macro>, run: &Run, eyes: &dyn Eyes, log: &Mutex<Log>, step: &AtomicU64, told: &dyn Fn()) -> End {
    let screen = run.screen();
    let Some(watch) = s.name_box.or(s.rarity_box) else { return End::Failed("Draw the box first.".into()) };
    let around = expand(s.rarity_box.map_or(watch, |r| union(watch, r)), 600, screen);
    let mut stuck: u32 = 0;
    let lock = || log.lock().unwrap_or_else(|p| p.into_inner());
    for n in 1..=s.max_spins {
        tri!(run.wait(0));
        let before = tri!(eye(eyes.grab(watch)));
        step.store(n as u64, Ordering::SeqCst);
        // Spin.
        match s.how {
            How::Click => {
                let p = s.at.unwrap_or_default();
                tri!(run.send(&[Out::Move(p), Out::Button { b: super::Button::Left, down: true }]));
                let held = run.wait(40);
                tri!(run.send(&[Out::Button { b: super::Button::Left, down: false }]));
                tri!(held);
            }
            How::Key => {
                let (vk, scan) = spin_key(&s.key).unwrap_or((0x45, 0x12));
                tri!(run.send(&[Out::Key { vk, scan, ext: false, down: true }]));
                let held = run.wait(50);
                tri!(run.send(&[Out::Key { vk, scan, ext: false, down: false }]));
                tri!(held);
            }
            How::Recording => {
                let Some(m) = m else { return End::Failed("The recording that spins doesn't exist anymore: choose another.".into()) };
                let (none, once) = (AtomicU64::new(0), AtomicU64::new(0));
                match super::engine::run_play(m, &super::engine::Playback::on(m, run.screen(), 1.0, 1), run, &none, &once) {
                    End::Done => {}
                    end => return end,
                }
            }
        }
        // Let it settle, looking for any change.
        let mut moved = false;
        let mut waited = 0;
        while waited < s.settle_ms {
            let slice = LOOK_MS.min(s.settle_ms - waited);
            tri!(run.wait(slice));
            waited += slice;
            if !moved && (waited >= s.settle_ms || waited % (LOOK_MS * 2) == 0) {
                moved = changed(&before, &tri!(eye(eyes.grab(watch))));
            }
        }
        // Then wait for the box to hold still, so a name still flicking past isn't read (since 0.35.2).
        let mut last = tri!(eye(eyes.grab(watch)));
        moved = moved || changed(&before, &last);
        let mut still = false;
        let mut extra = 0;
        while extra < STEADY_MS {
            tri!(run.wait(LOOK_MS));
            extra += LOOK_MS;
            let now = tri!(eye(eyes.grab(watch)));
            moved = moved || changed(&before, &now);
            if !changed(&last, &now) {
                still = true;
                break;
            }
            last = now;
        }
        // Read every way it can; a reading on the list wins, else the one most like words.
        let look = || -> Result<Look, End> {
            let tidy = |all: Vec<String>| all.into_iter().map(|t| t.split_whitespace().collect::<Vec<_>>().join(" ")).collect::<Vec<_>>();
            let pick = |all: Vec<String>, list: &[String]| -> (String, Option<String>) {
                match all.iter().find_map(|t| found_in(t, list).map(|h| (t.clone(), h.to_string()))) {
                    Some((t, h)) => (t, Some(h)),
                    None => (best(&all), None),
                }
            };
            let (name, name_hit) = match s.name_box {
                Some(r) => {
                    let (t, h) = pick(tidy(eye(eyes.grab(r).and_then(|f| eyes.readings(&f)))?), &s.keep);
                    (Some(t), h)
                }
                None => (None, None),
            };
            let (rarity, rarity_hit) = match (s.rarity_box, s.rarity_by) {
                (Some(r), RarityBy::Text) => {
                    let (t, h) = pick(tidy(eye(eyes.grab(r).and_then(|f| eyes.readings(&f)))?), &s.rarities);
                    (Some(t), h)
                }
                (Some(r), RarityBy::Colour) => {
                    let f = eye(eyes.grab(r))?;
                    let yes = s.colour.is_some_and(|c| share(&f, c) >= COLOUR_SHARE);
                    (Some(if yes { "Your colour" } else { "Another colour" }.to_string()), yes.then(|| "your rarity colour".to_string()))
                }
                (None, _) => (None, None),
            };
            Ok((name, rarity, name_hit.or(rarity_hit)))
        };
        let (mut name, mut rarity, mut hit) = tri!(look());
        // A hit counts once two looks in a row agree, so one misreading never stops it (since 0.35.2).
        if hit.is_some() {
            let mut agreed = false;
            for _ in 0..2 {
                tri!(run.wait(CONFIRM_MS));
                let again = tri!(look());
                let same = again.2.is_some() && again.2 == hit;
                (name, rarity, hit) = again;
                if same || hit.is_none() {
                    agreed = same;
                    break;
                }
            }
            if !agreed {
                hit = None;
            }
        }
        let words_seen = format!("{} {}", name.as_deref().unwrap_or(""), rarity.as_deref().unwrap_or(""));
        lock().add(Seen { n, name, rarity, hit: hit.clone(), changed: moved, still });
        told();
        if hit.is_some() {
            eyes.chime_if(s.sound);
            return End::Done;
        }
        if let Some(w) = buy_word(&words_seen) {
            lock().reason = Some(format!("Stopped: the box says \u{201c}{w}\u{201d}, so a buy prompt may be open. Nothing was bought by Kakusei."));
            return End::Done;
        }
        if moved {
            stuck = 0;
        } else {
            stuck += 1;
            // Nothing happened: is a buy prompt in the way?
            let text = tri!(eye(eyes.grab(around).and_then(|f| eyes.read(&f))));
            if let Some(w) = buy_word(&text) {
                lock().reason = Some(format!("Stopped: the spin changed nothing and the screen says \u{201c}{w}\u{201d}, so a buy prompt may be open. Kakusei never clicks to buy."));
                return End::Done;
            }
            if s.stuck_stop && stuck >= STUCK_SPINS {
                lock().reason = Some(format!("Stopped: {STUCK_SPINS} spins in a row changed nothing in the box. You may be out of spins, something may be in the way, or the box isn't over the result."));
                return End::Done;
            }
        }
    }
    End::Done
}

trait ChimeIf {
    fn chime_if(&self, on: bool);
}

impl<T: Eyes + ?Sized> ChimeIf for T {
    fn chime_if(&self, on: bool) {
        if on {
            self.chime();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reading_matches_whole_words_with_a_slip_allowed() {
        assert!(matches("KITSUNE CLAN", "Kitsune"));
        assert!(matches("You got: Kitsune!", "kitsune"));
        assert!(matches("Kltsune", "Kitsune"), "a letter wrong in seven");
        assert!(!matches("Kltsnne", "Kitsune"), "two wrong is too many");
        assert!(matches("Ember Clan", "ember clan"));
        assert!(matches("EmberClan", "Ember Clan"), "run together");
        assert!(matches("Ember  -  Clan", "Ember Clan"));
        assert!(!matches("Rarest", "Rare"), "whole words only");
        assert!(matches("Ultra Rare", "Rare"));
        assert!(!matches("Stone", "Kitsune"));
        assert!(!matches("anything", "  "));
        assert!(matches("Legendary", "LEGENDARY"));
        assert!(matches("Legendery", "Legendary"));
        assert!(matches("1/1000", "1 1000"));
        assert_eq!(found_in("Mythic", &["Legendary".into(), " Mythic ".into()]), Some("Mythic"));
    }

    #[test]
    fn accents_and_common_misreadings_are_evened_out() {
        assert!(matches("Ryu", "Ryū"), "an accent the game shows and reading drops");
        assert!(matches("RYŪ", "ryu"));
        assert!(matches("Drag0n", "Dragon"));
        assert!(matches("K1tsune", "Kitsune"));
        assert!(matches("Storrn", "Storm"));
        assert!(matches("1/1000", "1 1000"), "numbers alone stay numbers");
        assert!(!matches("Moss", "Mass"), "a different short name isn't a slip");
        assert!(!matches("Amber", "Ember"));
    }

    #[test]
    fn near_colours_are_near_and_gold_isnt_orange() {
        assert_eq!(share(&solid([255, 200, 50], 4), [255, 200, 50]), 1.0);
        assert_eq!(share(&solid([250, 195, 60], 4), [255, 200, 50]), 1.0);
        assert_eq!(share(&solid([255, 160, 40], 4), [255, 200, 50]), 0.0, "orange isn't gold");
    }

    /// Letters as squares: `on` where a letter is, `ink` on `paper`.
    fn sign(ink: Rgb, paper: Rgb) -> Frame {
        let (w, h) = (40u32, 12u32);
        let px = (0..w * h)
            .flat_map(|i| {
                let (x, y) = (i % w, i / w);
                let c = if (3..9).contains(&y) && x % 8 < 3 { ink } else { paper };
                [c[2], c[1], c[0], 255]
            })
            .collect();
        Frame { w, h, px }
    }

    #[test]
    fn boxes_are_made_easy_to_read() {
        // Light glowing letters on dark, and dark letters on light, both come out dark on white.
        for f in [sign([255, 220, 120], [30, 10, 40]), sign([20, 20, 20], [240, 240, 230])] {
            let r = for_reading(&f, READ_MAX_SIDE);
            assert_eq!(r.w, 40 * 4 + 24, "4 times bigger with a margin");
            assert_eq!(r.h, 12 * 4 + 24);
            assert_eq!(&r.px[..3], &[255, 255, 255], "the margin is white");
            let dark = r.px.chunks_exact(4).filter(|p| p[0] == 0).count();
            let all = r.px.len() / 4;
            assert!(dark > 0 && dark * 4 < all, "letters dark, the rest white: {dark} of {all}");
        }
        // Never bigger than Windows reads.
        let wide = Frame { w: 1200, h: 10, px: vec![9; 1200 * 10 * 4] };
        assert_eq!(read_scale(&wide, READ_MAX_SIDE), 2);
        assert!(scaled(&wide, read_scale(&wide, READ_MAX_SIDE)).w <= READ_MAX_SIDE);
        assert_eq!(best(&["K!tsu|\\e".into(), "Kitsune".into()]), "Kitsune");
    }

    #[test]
    fn buy_words_are_noticed() {
        assert_eq!(buy_word("Buy 10 Spins"), Some("buy".into()));
        assert_eq!(buy_word("Spin for 25 Robux"), Some("robux".into()));
        assert_eq!(buy_word("R$ 99"), Some("R$".into()));
        assert_eq!(buy_word("Confirm Purchase"), Some("purchase".into()));
        assert_eq!(buy_word("Spin (3 left)"), None);
        assert_eq!(buy_word("Buyer's luck"), None, "whole words");
    }

    fn solid(c: Rgb, n: u32) -> Frame {
        Frame { w: n, h: n, px: (0..n * n).flat_map(|_| [c[2], c[1], c[0], 255]).collect() }
    }

    #[test]
    fn colours_and_changes() {
        let gold = solid([230, 180, 30], 10);
        let dark = solid([20, 20, 24], 10);
        assert_eq!(share(&gold, [225, 175, 40]), 1.0);
        assert_eq!(share(&dark, [225, 175, 40]), 0.0);
        let mut mixed = dark.clone();
        mixed.px[..4 * 30].copy_from_slice(&gold.px[..4 * 30]);
        assert_eq!(main_colour(&mixed).unwrap(), [230, 180, 30], "the bright one, not the background");
        assert!(changed(&dark, &mixed));
        assert!(!changed(&dark, &dark.clone()));
        let big = solid([20, 20, 24], 40);
        let mut speck = big.clone();
        speck.px[0] = 255;
        assert!(!changed(&big, &speck), "a speck isn't a change");
        assert!(changed(&dark, &solid([20, 20, 24], 11)));
    }

    #[test]
    fn settings_are_checked_and_say_whats_missing() {
        let mut s = Spin::default();
        assert!(check(&s).is_ok());
        assert_eq!(ready(&s).unwrap_err(), "Pick where the spin button is first.");
        s.at = Some(Point { x: 900, y: 800 });
        assert_eq!(ready(&s).unwrap_err(), "Draw the box where the game shows what you got first.");
        s.name_box = Some(Rect { x: 700, y: 300, w: 400, h: 60 });
        assert_eq!(ready(&s).unwrap_err(), "Add what you're after to the list first.");
        s.keep = vec!["Kitsune".into()];
        assert!(ready(&s).is_ok());
        s.keep = vec![" ".into()];
        assert_eq!(check(&s).unwrap_err(), "Each of the names on the list must be 1 to 60 characters.");
        s.keep = vec![];
        s.rarity_box = Some(Rect { x: 700, y: 360, w: 200, h: 30 });
        s.rarity_by = RarityBy::Colour;
        assert_eq!(ready(&s).unwrap_err(), "Add what you're after to the list first.");
        s.colour = Some([230, 180, 30]);
        assert!(ready(&s).is_ok(), "a colour alone will do");
        s.key = "F4".into();
        assert_eq!(check(&s).unwrap_err(), "F4 can't spin: pick a letter, a number, Space or Enter.");
        s.key = "Space".into();
        s.settle_ms = 100;
        assert_eq!(check(&s).unwrap_err(), "Wait from 0.2 to 60 seconds for the result.");
        s.settle_ms = 3000;
        s.name_box = Some(Rect { x: 0, y: 0, w: 4, h: 60 });
        assert!(check(&s).unwrap_err().starts_with("A box must be"));
        s.name_box = None;
        s.how = How::Recording;
        assert_eq!(ready(&s).unwrap_err(), "Choose the recording that spins first.");
    }

    #[test]
    fn what_it_says_at_the_end() {
        let mut log = Log::default();
        log.add(Seen { n: 1, name: Some("Stone".into()), rarity: Some("Common".into()), hit: None, changed: true, still: true });
        log.add(Seen { n: 2, name: Some("stone".into()), rarity: Some("Common".into()), hit: None, changed: true, still: true });
        assert_eq!(ended(&log), "Spun 2 times without getting one on your list.");
        assert_eq!(log.tally, vec![("Stone".to_string(), 2)]);
        log.add(Seen { n: 3, name: Some("KITSUNE CLAN".into()), rarity: None, hit: Some("Kitsune".into()), changed: true, still: true });
        assert_eq!(ended(&log), "Got \u{201c}Kitsune\u{201d} on spin 3 (read \u{201c}KITSUNE CLAN\u{201d}).");
        assert_eq!(log.status(100).history[0].n, 3, "newest first");
        let mut exact = Log::default();
        exact.add(Seen { n: 1, name: Some("Kitsune".into()), rarity: None, hit: Some("Kitsune".into()), changed: true, still: true });
        assert_eq!(ended(&exact), "Got \u{201c}Kitsune\u{201d} on spin 1.");
    }
}
