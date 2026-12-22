//! Kakusei's look: its theme, colours, corners and wallpaper. Kept in
//! `looks\look.json` in Kakusei's data folder, with the user's own wallpaper
//! pictures and videos copied next to it (the last few, so they're one click
//! away). A look file (`.kakusei-look`) carries a look, and a picture
//! wallpaper, to another PC or another person; everything in one is checked
//! before it's used.
//!
//! This is Kakusei's own setting: nothing outside Kakusei changes, so it isn't
//! in the change log. Reset puts Kakusei's own look back.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

use base64::Engine;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::changes::data_dir;

/// The themes the UI knows, each with its colours and a wallpaper to start from.
pub const THEMES: [&str; 14] = [
    "kakusei", "neon", "sakura", "awakening", "midnight", "terminal", "crimson", "lantern", "enso", "hologram", "shrine", "higanbana", "momiji", "redsun",
];
/// The live wallpapers Kakusei draws itself.
pub const SCENES: [&str; 13] = ["grid", "petals", "aura", "stars", "rain", "aurora", "eclipse", "lanterns", "enso", "torii", "higanbana", "momiji", "seigaiha"];
pub const CORNERS: [&str; 3] = ["round", "sharp", "bevel"];
/// How buttons look, how panels look, and the fonts Kakusei carries.
pub const BUTTONS: [&str; 4] = ["solid", "glass", "outline", "blade"];
pub const PANELS: [&str; 2] = ["plain", "glass"];
pub const FONTS: [&str; 9] = ["kakusei", "tech", "classic", "rounded", "mono", "mincho", "study", "clear", "book"];
/// Fonts for long reading (v0.18): "app" is the font above.
pub const READING: [&str; 5] = ["app", "study", "clear", "book", "mincho"];
pub const WALLPAPERS: [&str; 4] = ["none", "live", "picture", "video"];

/// Pictures Kakusei takes as a wallpaper, and the largest.
pub const PICTURE_TYPES: [&str; 6] = ["png", "jpg", "jpeg", "webp", "gif", "bmp"];
pub const PICTURE_MAX: u64 = 25 * 1024 * 1024;
/// Videos Kakusei takes as a wallpaper (they play muted, on a loop), and the largest.
pub const VIDEO_TYPES: [&str; 2] = ["mp4", "webm"];
pub const VIDEO_MAX: u64 = 400 * 1024 * 1024;
/// How many of the user's own wallpapers are kept to switch back to.
pub const RECENT: usize = 6;
/// A look file: at most this big, with a picture of at most `LOOK_PICTURE_MAX`.
pub const LOOK_FILE_MAX: u64 = 12 * 1024 * 1024;
pub const LOOK_PICTURE_MAX: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Look {
    pub theme: String,
    /// The two accent colours, `#rrggbb`.
    pub accent: String,
    pub accent2: String,
    pub corners: String,
    /// "none", "live" (one of `SCENES`), "picture" or "video" (`file`).
    pub wallpaper: String,
    pub scene: String,
    /// The picture or video, a file name in the looks folder.
    pub file: Option<String>,
    /// How much darker the wallpaper is made, so text stays readable (0–85 %).
    pub dim: u8,
    /// How blurred the wallpaper is (0–24 px).
    pub blur: u8,
    /// How solid the panels are over the wallpaper (40–100 %).
    pub glass: u8,
    /// Live wallpapers and videos move; off, they stand still.
    pub motion: bool,
    /// Stand still while a game is open in Kakusei's window, and on battery.
    pub pause_in_game: bool,
    pub pause_on_battery: bool,
    /// Tighter spacing, so more fits on a small screen.
    pub compact: bool,
    /// One of `BUTTONS`, `PANELS` and `FONTS`. A look saved before v0.15 has
    /// none of them: it keeps the plain ones it was made with.
    #[serde(default = "plain_buttons")]
    pub buttons: String,
    #[serde(default = "plain_panels")]
    pub panels: String,
    #[serde(default = "plain_font")]
    pub font: String,
    /// One of `READING`.
    #[serde(default = "app_font")]
    pub reading: String,
}

fn plain_buttons() -> String {
    "solid".into()
}
fn plain_panels() -> String {
    "plain".into()
}
fn plain_font() -> String {
    "kakusei".into()
}
fn app_font() -> String {
    "app".into()
}

impl Default for Look {
    fn default() -> Self {
        // Kakusei's own look since v0.18: Crimson.
        Look {
            theme: "crimson".into(),
            accent: "#ff2e43".into(),
            accent2: "#ff7a45".into(),
            corners: "sharp".into(),
            wallpaper: "live".into(),
            scene: "eclipse".into(),
            file: None,
            dim: 35,
            blur: 0,
            glass: 88,
            motion: true,
            pause_in_game: true,
            pause_on_battery: true,
            compact: false,
            buttons: "blade".into(),
            panels: "plain".into(),
            font: "mincho".into(),
            reading: app_font(),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Stored {
    look: Look,
    /// The user's own wallpapers, newest first (file names in the looks folder).
    recent: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LooksStatus {
    pub look: Look,
    /// The full path of the picture or video in use, for the page to show.
    pub wallpaper_path: Option<String>,
    /// The user's own wallpapers kept to switch back to, newest first.
    pub recent: Vec<RecentWallpaper>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentWallpaper {
    pub file: String,
    pub path: String,
    /// "picture" or "video".
    pub kind: String,
}

pub fn dir() -> PathBuf {
    data_dir().join("looks")
}

fn store_path() -> PathBuf {
    dir().join("look.json")
}

fn read_stored() -> Stored {
    let mut s: Stored = fs::read(store_path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    s.look = clean(s.look);
    s.recent.retain(|f| is_own_file(f));
    s.recent.truncate(RECENT);
    s
}

fn write_stored(s: &Stored) -> Result<(), String> {
    let d = dir();
    fs::create_dir_all(&d).map_err(|e| format!("Couldn't save the look: {e}"))?;
    let p = store_path();
    let tmp = p.with_extension("json.tmp");
    let text = serde_json::to_vec_pretty(s).map_err(|e| e.to_string())?;
    fs::write(&tmp, text).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save the look: {e}"))?;
    // Wallpapers no longer in use or recent go.
    if let Ok(entries) = fs::read_dir(&d) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if name.starts_with("wallpaper-") && s.look.file.as_deref() != Some(name.as_str()) && !s.recent.contains(&name) {
                let _ = fs::remove_file(e.path());
            }
        }
    }
    Ok(())
}

fn status_of(s: &Stored) -> LooksStatus {
    let path_of = |f: &str| dir().join(f).to_string_lossy().to_string();
    LooksStatus {
        wallpaper_path: s.look.file.as_deref().filter(|_| matches!(s.look.wallpaper.as_str(), "picture" | "video")).map(path_of),
        recent: s.recent.iter().map(|f| RecentWallpaper { file: f.clone(), path: path_of(f), kind: kind_of(f).unwrap_or("picture").into() }).collect(),
        look: s.look.clone(),
    }
}

pub fn status() -> LooksStatus {
    status_of(&read_stored())
}

/// A colour Kakusei takes: `#rrggbb`.
fn is_colour(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|ch| ch.is_ascii_hexdigit())
}

/// "picture" or "video" for a wallpaper file name, by its extension.
fn kind_of(file: &str) -> Option<&'static str> {
    let ext = file.rsplit_once('.')?.1.to_ascii_lowercase();
    if PICTURE_TYPES.contains(&ext.as_str()) {
        Some("picture")
    } else if VIDEO_TYPES.contains(&ext.as_str()) {
        Some("video")
    } else {
        None
    }
}

/// One of Kakusei's own wallpaper files: `wallpaper-<16 hex>.<ext>`, there in the looks folder.
fn is_own_file(f: &str) -> bool {
    let Some((stem, _)) = f.rsplit_once('.') else { return false };
    let Some(hex) = stem.strip_prefix("wallpaper-") else { return false };
    hex.len() == 16 && hex.chars().all(|c| c.is_ascii_hexdigit()) && kind_of(f).is_some() && dir().join(f).is_file()
}

/// Puts anything out of range back in range, and anything unknown back to Kakusei's own.
fn clean(mut l: Look) -> Look {
    let d = Look::default();
    if !THEMES.contains(&l.theme.as_str()) {
        l.theme = d.theme.clone();
    }
    if !is_colour(&l.accent) {
        l.accent = d.accent.clone();
    }
    if !is_colour(&l.accent2) {
        l.accent2 = d.accent2.clone();
    }
    l.accent = l.accent.to_ascii_lowercase();
    l.accent2 = l.accent2.to_ascii_lowercase();
    if !CORNERS.contains(&l.corners.as_str()) {
        l.corners = d.corners.clone();
    }
    if !SCENES.contains(&l.scene.as_str()) {
        l.scene = d.scene.clone();
    }
    if !BUTTONS.contains(&l.buttons.as_str()) {
        l.buttons = d.buttons.clone();
    }
    if !PANELS.contains(&l.panels.as_str()) {
        l.panels = d.panels.clone();
    }
    if !FONTS.contains(&l.font.as_str()) {
        l.font = d.font.clone();
    }
    if !READING.contains(&l.reading.as_str()) {
        l.reading = d.reading.clone();
    }
    if !WALLPAPERS.contains(&l.wallpaper.as_str()) {
        l.wallpaper = d.wallpaper.clone();
    }
    l.file = l.file.filter(|f| is_own_file(f));
    // A picture or video wallpaper needs its file, of that kind.
    if matches!(l.wallpaper.as_str(), "picture" | "video") && l.file.as_deref().and_then(kind_of) != Some(l.wallpaper.as_str()) {
        l.wallpaper = "none".into();
    }
    l.dim = l.dim.min(85);
    l.blur = l.blur.min(24);
    l.glass = l.glass.clamp(40, 100);
    l
}

/// Saves a look the page changed. A picture or video it names has to be one
/// of the user's own wallpapers already in the looks folder.
pub fn save(look: Look) -> Result<LooksStatus, String> {
    let mut s = read_stored();
    let old = s.look.file.take();
    s.look = clean(look);
    // A picture or video put aside stays in Recent, to pick again.
    if let Some(old) = old.filter(|o| s.look.file.as_deref() != Some(o.as_str())) {
        remember(&mut s.recent, &old);
    }
    write_stored(&s)?;
    Ok(status_of(&s))
}

/// Kakusei's own look again. The user's own wallpapers stay in Recent.
pub fn reset() -> Result<LooksStatus, String> {
    let mut s = read_stored();
    if let Some(f) = s.look.file.take() {
        remember(&mut s.recent, &f);
    }
    s.look = Look::default();
    write_stored(&s)?;
    Ok(status_of(&s))
}

fn remember(recent: &mut Vec<String>, f: &str) {
    recent.retain(|r| r != f);
    recent.insert(0, f.to_string());
    recent.truncate(RECENT);
}

/// What a file's first bytes say it is, if it's a picture or video Kakusei takes.
fn sniff(head: &[u8]) -> Option<&'static str> {
    if head.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some("png")
    } else if head.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("jpg")
    } else if head.starts_with(b"GIF8") {
        Some("gif")
    } else if head.len() >= 12 && &head[..4] == b"RIFF" && &head[8..12] == b"WEBP" {
        Some("webp")
    } else if head.starts_with(b"BM") {
        Some("bmp")
    } else if head.len() >= 8 && &head[4..8] == b"ftyp" {
        Some("mp4")
    } else if head.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        Some("webm")
    } else {
        None
    }
}

/// Copies the user's own picture or video into the looks folder and makes it
/// the wallpaper. Checks what the file really is, not just its name.
pub fn use_wallpaper_file(src: &Path) -> Result<LooksStatus, String> {
    let ext = src.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    let kind = kind_of(&format!("x.{ext}")).ok_or("Kakusei takes pictures (PNG, JPEG, WebP, GIF, BMP) and videos (MP4, WebM) as a wallpaper.")?;
    let size = fs::metadata(src).map_err(|e| format!("Couldn't read that file: {e}"))?.len();
    let max = if kind == "picture" { PICTURE_MAX } else { VIDEO_MAX };
    if size > max {
        return Err(format!("That {kind} is too big for a wallpaper: the most is {} MB.", max / (1024 * 1024)));
    }
    let mut f = fs::File::open(src).map_err(|e| format!("Couldn't read that file: {e}"))?;
    let mut head = [0u8; 16];
    let n = f.read(&mut head).map_err(|e| format!("Couldn't read that file: {e}"))?;
    let real = sniff(&head[..n]).ok_or(format!("That file isn't a {kind} Kakusei can show."))?;
    if kind_of(&format!("x.{real}")) != Some(kind) {
        return Err(format!("That file's name says it's a {kind}, but it isn't one."));
    }
    let mut hasher = Sha256::new();
    std::io::copy(&mut fs::File::open(src).map_err(|e| format!("Couldn't read that file: {e}"))?, &mut hasher)
        .map_err(|e| format!("Couldn't read that file: {e}"))?;
    let hash: String = hasher.finalize().iter().take(8).map(|b| format!("{b:02x}")).collect();
    let name = format!("wallpaper-{hash}.{real}");
    let d = dir();
    fs::create_dir_all(&d).map_err(|e| format!("Couldn't keep the wallpaper: {e}"))?;
    let dest = d.join(&name);
    if !dest.is_file() {
        let tmp = d.join(format!("{name}.tmp"));
        fs::copy(src, &tmp).and_then(|_| fs::rename(&tmp, &dest)).map_err(|e| format!("Couldn't keep the wallpaper: {e}"))?;
    }
    put_wallpaper(name, kind)
}

/// Makes one of the user's own wallpapers (already in the looks folder) the wallpaper.
pub fn use_recent(file: &str) -> Result<LooksStatus, String> {
    if !is_own_file(file) {
        return Err("That wallpaper isn't there any more.".into());
    }
    let kind = kind_of(file).unwrap_or("picture");
    put_wallpaper(file.to_string(), kind)
}

fn put_wallpaper(name: String, kind: &str) -> Result<LooksStatus, String> {
    let mut s = read_stored();
    if let Some(old) = s.look.file.take() {
        remember(&mut s.recent, &old);
    }
    remember(&mut s.recent, &name);
    s.look.file = Some(name);
    s.look.wallpaper = kind.into();
    s.look = clean(s.look);
    write_stored(&s)?;
    Ok(status_of(&s))
}

// ---------------------------------------------------------------- look files

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LookFile {
    /// Always 1: what kind of file this is, and its version.
    kakusei_look: u32,
    name: String,
    look: Look,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    picture: Option<LookPicture>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LookPicture {
    ext: String,
    data: String,
}

/// A look's name as Kakusei shows it: no control characters, at most 40 letters.
fn clean_name(name: &str) -> String {
    let n: String = name.chars().filter(|c| !c.is_control()).take(40).collect();
    let n = n.trim();
    if n.is_empty() { "My look".into() } else { n.into() }
}

/// Writes the current look to a look file. A picture wallpaper goes in it; a
/// video stays on this PC (the file says "none" instead).
pub fn export(dest: &Path, name: &str) -> Result<(), String> {
    let s = read_stored();
    let mut look = s.look.clone();
    let mut picture = None;
    if look.wallpaper == "picture" {
        if let Some(f) = &look.file {
            let b = fs::read(dir().join(f)).map_err(|e| format!("Couldn't read the wallpaper: {e}"))?;
            if b.len() > LOOK_PICTURE_MAX {
                return Err(format!("The wallpaper is too big to put in a look file: the most is {} MB.", LOOK_PICTURE_MAX / (1024 * 1024)));
            }
            let ext = f.rsplit_once('.').map(|(_, e)| e.to_string()).unwrap_or_default();
            picture = Some(LookPicture { ext, data: base64::engine::general_purpose::STANDARD.encode(b) });
        }
    } else if look.wallpaper == "video" {
        look.wallpaper = "none".into();
    }
    look.file = None;
    let file = LookFile { kakusei_look: 1, name: clean_name(name), look, picture };
    let text = serde_json::to_vec_pretty(&file).map_err(|e| e.to_string())?;
    fs::write(dest, text).map_err(|e| format!("Couldn't save the look file: {e}"))
}

/// Reads a look file and makes it the look. Returns the look's name too.
/// Everything in the file is checked: its size, its colours and settings,
/// and that its picture is really a picture.
pub fn import(src: &Path) -> Result<(LooksStatus, String), String> {
    let size = fs::metadata(src).map_err(|e| format!("Couldn't read that file: {e}"))?.len();
    if size > LOOK_FILE_MAX {
        return Err("That file is too big to be a look file.".into());
    }
    let b = fs::read(src).map_err(|e| format!("Couldn't read that file: {e}"))?;
    let file: LookFile = serde_json::from_slice(&b).map_err(|_| "That isn't a Kakusei look file.".to_string())?;
    if file.kakusei_look != 1 {
        return Err("That look file is from a newer Kakusei. Update Kakusei, then try again.".into());
    }
    let name = clean_name(&file.name);
    let mut look = file.look;
    look.file = None;
    let mut s = read_stored();
    if let Some(p) = file.picture {
        let bytes = base64::engine::general_purpose::STANDARD.decode(p.data.as_bytes()).map_err(|_| "The look file's picture is damaged.".to_string())?;
        if bytes.len() > LOOK_PICTURE_MAX {
            return Err("The look file's picture is too big.".into());
        }
        let real = sniff(&bytes).filter(|r| kind_of(&format!("x.{r}")) == Some("picture")).ok_or("The look file's picture isn't a picture Kakusei can show.")?;
        let hash: String = Sha256::digest(&bytes).iter().take(8).map(|b| format!("{b:02x}")).collect();
        let fname = format!("wallpaper-{hash}.{real}");
        let d = dir();
        fs::create_dir_all(&d).map_err(|e| format!("Couldn't keep the wallpaper: {e}"))?;
        fs::write(d.join(&fname), &bytes).map_err(|e| format!("Couldn't keep the wallpaper: {e}"))?;
        if let Some(old) = s.look.file.take() {
            remember(&mut s.recent, &old);
        }
        remember(&mut s.recent, &fname);
        look.file = Some(fname);
        look.wallpaper = "picture".into();
    } else {
        if let Some(old) = s.look.file.take() {
            remember(&mut s.recent, &old);
        }
        if matches!(look.wallpaper.as_str(), "picture" | "video") {
            look.wallpaper = "none".into();
        }
    }
    s.look = clean(look);
    write_stored(&s)?;
    Ok((status_of(&s), name))
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG_1X1: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/eL9zWwAAAABJRU5ErkJggg==";

    fn png() -> Vec<u8> {
        base64::engine::general_purpose::STANDARD.decode(PNG_1X1).unwrap()
    }

    #[test]
    fn a_new_pc_has_kakuseis_own_look() {
        crate::changes::tests::with_temp_data_dir(|| {
            let s = status();
            assert_eq!(s.look, Look::default());
            assert!(s.wallpaper_path.is_none() && s.recent.is_empty());
        });
    }

    #[test]
    fn anything_out_of_range_is_put_back() {
        crate::changes::tests::with_temp_data_dir(|| {
            let bad = Look {
                theme: "opera".into(),
                accent: "red".into(),
                accent2: "#ABCDEF".into(),
                corners: "wavy".into(),
                wallpaper: "picture".into(),
                scene: "../../x".into(),
                file: Some("..\\..\\Windows\\win.ini".into()),
                dim: 200,
                blur: 99,
                glass: 5,
                buttons: "<script>".into(),
                panels: "chrome".into(),
                font: "Comic Sans".into(),
                reading: "../x".into(),
                ..Look::default()
            };
            let s = save(bad).unwrap();
            let l = s.look;
            assert_eq!(l.theme, "crimson");
            assert_eq!(l.accent, "#ff2e43");
            assert_eq!(l.accent2, "#abcdef");
            assert_eq!(l.corners, "sharp");
            assert_eq!(l.scene, "eclipse");
            assert_eq!((l.wallpaper.as_str(), l.file), ("none", None));
            assert_eq!((l.dim, l.blur, l.glass), (85, 24, 40));
            assert_eq!((l.buttons.as_str(), l.panels.as_str(), l.font.as_str(), l.reading.as_str()), ("blade", "plain", "mincho", "app"));
            assert!(s.wallpaper_path.is_none());
        });
    }

    #[test]
    fn the_v015_themes_scenes_buttons_and_fonts_are_kept() {
        crate::changes::tests::with_temp_data_dir(|| {
            for (theme, scene, buttons, panels, font) in [
                ("crimson", "eclipse", "blade", "plain", "classic"),
                ("lantern", "lanterns", "solid", "plain", "kakusei"),
                ("enso", "enso", "outline", "plain", "rounded"),
                ("hologram", "stars", "glass", "glass", "tech"),
                ("terminal", "rain", "solid", "plain", "mono"),
                ("shrine", "torii", "blade", "plain", "classic"),
                ("higanbana", "higanbana", "outline", "plain", "kakusei"),
                ("momiji", "momiji", "solid", "plain", "rounded"),
                ("redsun", "seigaiha", "blade", "glass", "tech"),
            ] {
                let l = Look { theme: theme.into(), scene: scene.into(), buttons: buttons.into(), panels: panels.into(), font: font.into(), ..Look::default() };
                let saved = save(l.clone()).unwrap().look;
                assert_eq!(saved, l);
            }
            // A look.json from before v0.15 gets the plain buttons, panels and font.
            let old: Look = serde_json::from_str(r#"{"theme":"neon","scene":"grid"}"#).unwrap();
            assert_eq!((old.buttons.as_str(), old.panels.as_str(), old.font.as_str()), ("solid", "plain", "kakusei"));
        });
    }

    #[test]
    fn a_new_pc_gets_crimson_and_a_saved_look_keeps_its_own() {
        crate::changes::tests::with_temp_data_dir(|| {
            let fresh = status().look;
            assert_eq!((fresh.theme.as_str(), fresh.scene.as_str(), fresh.buttons.as_str(), fresh.font.as_str()), ("crimson", "eclipse", "blade", "mincho"));
            // Someone who picked the old default keeps it after the update.
            let old: Look = serde_json::from_str(r##"{"theme":"kakusei","accent":"#4fe3b8","accent2":"#38a8ff","corners":"round","wallpaper":"live","scene":"aurora"}"##).unwrap();
            let kept = save(old).unwrap().look;
            assert_eq!((kept.theme.as_str(), kept.scene.as_str(), kept.corners.as_str(), kept.accent.as_str()), ("kakusei", "aurora", "round", "#4fe3b8"));
            assert_eq!((kept.buttons.as_str(), kept.panels.as_str(), kept.font.as_str(), kept.reading.as_str()), ("solid", "plain", "kakusei", "app"));
            // Each new font and reading font is kept.
            for (font, reading) in [("mincho", "study"), ("study", "clear"), ("clear", "book"), ("book", "mincho")] {
                let l = Look { font: font.into(), reading: reading.into(), ..Look::default() };
                assert_eq!(save(l.clone()).unwrap().look, l);
            }
        });
    }

    #[test]
    fn own_pictures_are_checked_kept_and_remembered() {
        crate::changes::tests::with_temp_data_dir(|| {
            let src = dir().parent().unwrap().join("in");
            fs::create_dir_all(&src).unwrap();
            let pic = src.join("me.PNG");
            fs::write(&pic, png()).unwrap();
            let s = use_wallpaper_file(&pic).unwrap();
            assert_eq!(s.look.wallpaper, "picture");
            let file = s.look.file.clone().unwrap();
            assert!(file.starts_with("wallpaper-") && file.ends_with(".png"), "{file}");
            assert!(Path::new(s.wallpaper_path.as_ref().unwrap()).is_file());
            assert_eq!(s.recent.len(), 1);

            // A text file named like a picture isn't taken; nor is a program.
            let fake = src.join("fake.jpg");
            fs::write(&fake, b"hello there, not a picture").unwrap();
            assert!(use_wallpaper_file(&fake).unwrap_err().contains("isn't a picture"));
            let exe = src.join("x.exe");
            fs::write(&exe, b"MZ").unwrap();
            assert!(use_wallpaper_file(&exe).is_err());
            // A video named .png isn't taken as a picture.
            let mp4 = src.join("clip.png");
            fs::write(&mp4, b"\0\0\0\x18ftypmp42\0\0\0\0").unwrap();
            assert!(use_wallpaper_file(&mp4).unwrap_err().contains("isn't one"));

            // A video is kept too, and the picture stays in Recent.
            let vid = src.join("clip.mp4");
            fs::write(&vid, b"\0\0\0\x18ftypmp42\0\0\0\0isommp42").unwrap();
            let s = use_wallpaper_file(&vid).unwrap();
            assert_eq!(s.look.wallpaper, "video");
            assert_eq!(s.recent.len(), 2);
            assert_eq!(s.recent[1].file, file);
            assert_eq!(s.recent[1].kind, "picture");

            // Back to the picture from Recent; a made-up name isn't.
            let s = use_recent(&file).unwrap();
            assert_eq!((s.look.wallpaper.as_str(), s.look.file.as_deref()), ("picture", Some(file.as_str())));
            assert!(use_recent("wallpaper-0000000000000000.png").is_err());

            // Saving a look without it (a live wallpaper, no file) keeps it in Recent too.
            let s = save(Look { wallpaper: "live".into(), file: None, ..s.look }).unwrap();
            assert!(s.look.file.is_none() && s.recent[0].file == file && dir().join(&file).is_file());
            use_recent(&file).unwrap();

            // Reset keeps them in Recent; files not kept are deleted.
            let s = reset().unwrap();
            assert_eq!(s.look, Look::default());
            assert_eq!(s.recent.len(), 2);
            let mut st = read_stored();
            st.recent.clear();
            write_stored(&st).unwrap();
            assert_eq!(fs::read_dir(dir()).unwrap().filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().starts_with("wallpaper-")).count(), 0);
        });
    }

    #[test]
    fn look_files_carry_a_look_and_its_picture() {
        crate::changes::tests::with_temp_data_dir(|| {
            let src = dir().parent().unwrap().join("in");
            fs::create_dir_all(&src).unwrap();
            fs::write(src.join("me.png"), png()).unwrap();
            use_wallpaper_file(&src.join("me.png")).unwrap();
            let mut l = status().look;
            l.theme = "sakura".into();
            l.accent = "#ff8fc7".into();
            save(l).unwrap();
            let out = src.join("Sakura night.kakusei-look");
            export(&out, "  Sakura\u{7} night  ").unwrap();
            let text = fs::read_to_string(&out).unwrap();
            assert!(text.contains("\"kakuseiLook\": 1") && text.contains("Sakura night") && !text.contains("wallpaper-"), "{text}");

            reset().unwrap();
            let (s, name) = import(&out).unwrap();
            assert_eq!(name, "Sakura night");
            assert_eq!((s.look.theme.as_str(), s.look.accent.as_str(), s.look.wallpaper.as_str()), ("sakura", "#ff8fc7", "picture"));
            assert!(Path::new(s.wallpaper_path.as_ref().unwrap()).is_file());
        });
    }

    #[test]
    fn bad_look_files_are_refused() {
        crate::changes::tests::with_temp_data_dir(|| {
            let src = dir().parent().unwrap().join("in");
            fs::create_dir_all(&src).unwrap();
            let f = src.join("x.kakusei-look");
            fs::write(&f, b"{\"hello\": 1}").unwrap();
            assert!(import(&f).unwrap_err().contains("isn't a Kakusei look file"));
            fs::write(&f, br#"{"kakuseiLook": 2, "name": "x", "look": {}}"#).unwrap();
            assert!(import(&f).unwrap_err().contains("newer Kakusei"));
            // A "picture" that's really a program.
            let exe = base64::engine::general_purpose::STANDARD.encode(b"MZ\x90\0this is not a picture");
            fs::write(&f, format!(r#"{{"kakuseiLook": 1, "name": "x", "look": {{}}, "picture": {{"ext": "png", "data": "{exe}"}}}}"#)).unwrap();
            assert!(import(&f).unwrap_err().contains("isn't a picture"));
            // A file that names a wallpaper outside the looks folder gets none.
            fs::write(&f, br#"{"kakuseiLook": 1, "name": "x", "look": {"wallpaper": "picture", "file": "../../secret.png", "theme": "neon"}}"#).unwrap();
            let (s, _) = import(&f).unwrap();
            assert_eq!((s.look.theme.as_str(), s.look.wallpaper.as_str(), s.look.file), ("neon", "none", None));
            assert_eq!(status().look.theme, "neon");
        });
    }
}
