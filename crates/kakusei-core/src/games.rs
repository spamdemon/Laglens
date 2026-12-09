//! Pro-style game settings: each game's own settings file, set to what a
//! named source recommends for competitive play, while the game is closed.
//!
//! - Only settings a source backs: Epic's own competitive guide and
//!   ProSettings' survey of pro players for Fortnite; for Roblox, which has
//!   no pro standard, its own Maximum Frame Rate setting matched to the
//!   screen. Each setting says where its value comes from.
//! - Only keys already in the file are changed (the game wrote them, so it
//!   reads them); nothing is added. Values are written the way the game
//!   writes them, and the rest of the file is kept byte for byte.
//! - Only while the game is closed: games write their settings back when
//!   they exit, which would undo the change.
//! - Every change is logged in Changes with the old values; undo puts them
//!   back (also only while the game is closed).
//!
//! Settings the file can't safely carry (Fortnite's rendering mode, NVIDIA
//! Reflex) are listed as steps to take in the game.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::changes::{self, ChangeRecord, UndoData};
use crate::shortcuts::Shortcut;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Game {
    Fortnite,
    Roblox,
}

impl Game {
    pub const ALL: [Game; 2] = [Game::Fortnite, Game::Roblox];

    pub fn name(self) -> &'static str {
        match self {
            Game::Fortnite => "Fortnite",
            Game::Roblox => "Roblox",
        }
    }

    /// Lower-case start of the game's process name.
    fn process(self) -> &'static str {
        match self {
            Game::Fortnite => "fortniteclient",
            Game::Roblox => "robloxplayerbeta",
        }
    }
}

/// Where a recommended value comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Source {
    /// Epic Games: "Fortnite on PC: Best settings for competitive play in 2026".
    EpicGuide,
    /// ProSettings.net's Fortnite settings guide, from pro players' setups.
    ProSettings,
    /// Roblox's own Maximum Frame Rate setting, matched to the screen.
    RobloxFramerate,
}

impl Source {
    pub fn label(self) -> &'static str {
        match self {
            Source::EpicGuide => "Epic's competitive settings guide",
            Source::ProSettings => "ProSettings.net pro player survey",
            Source::RobloxFramerate => "Roblox's Maximum Frame Rate setting",
        }
    }

    pub fn shortcut(self) -> Shortcut {
        match self {
            Source::EpicGuide => Shortcut::EpicFortniteGuide,
            Source::ProSettings => Shortcut::ProSettingsFortnite,
            Source::RobloxFramerate => Shortcut::RobloxFramerate,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceRef {
    pub id: Source,
    pub label: String,
}

impl From<Source> for SourceRef {
    fn from(s: Source) -> Self {
        SourceRef { id: s, label: s.label().into() }
    }
}

/// One setting Kakusei can change in the file.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingItem {
    pub id: String,
    pub label: String,
    /// The value now, as the game shows it ("On", "Far", "60 FPS"). None = not in the file.
    pub current: Option<String>,
    /// The recommended value, as the game shows it.
    pub pro: String,
    pub reason: String,
    pub source: SourceRef,
    /// It's in the file and differs from the recommendation.
    pub can_apply: bool,
    /// Why it can't be applied, when it can't.
    pub note: Option<String>,
}

/// A setting to change in the game itself.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualStep {
    pub label: String,
    pub value: String,
    pub how: String,
    pub source: SourceRef,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameStatus {
    pub game: Game,
    pub name: String,
    /// The settings file exists (the game has run on this PC).
    pub found: bool,
    pub running: bool,
    pub read_only: bool,
    pub items: Vec<SettingItem>,
    pub manual: Vec<ManualStep>,
    pub title: String,
    pub detail: String,
}

// ---------------------------------------------------------------- files

/// A text file as the game wrote it: its encoding is kept when it's written back.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Encoding {
    Utf8,
    Utf8Bom,
    Utf16Le,
}

fn decode(bytes: &[u8]) -> Result<(String, Encoding), String> {
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        let units: Vec<u16> = rest.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        return String::from_utf16(&units).map(|s| (s, Encoding::Utf16Le)).map_err(|_| "The settings file isn't readable text.".into());
    }
    if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8(rest.to_vec()).map(|s| (s, Encoding::Utf8Bom)).map_err(|_| "The settings file isn't readable text.".into());
    }
    String::from_utf8(bytes.to_vec()).map(|s| (s, Encoding::Utf8)).map_err(|_| "The settings file isn't readable text.".into())
}

fn encode(text: &str, enc: Encoding) -> Vec<u8> {
    match enc {
        Encoding::Utf8 => text.as_bytes().to_vec(),
        Encoding::Utf8Bom => [&[0xEF, 0xBB, 0xBF][..], text.as_bytes()].concat(),
        Encoding::Utf16Le => {
            let mut out = vec![0xFF, 0xFE];
            for u in text.encode_utf16() {
                out.extend_from_slice(&u.to_le_bytes());
            }
            out
        }
    }
}

/// `key=value` in `[section]` of an ini file.
pub(crate) fn ini_get<'a>(text: &'a str, section: &str, key: &str) -> Option<&'a str> {
    let mut inside = false;
    for line in text.lines() {
        let t = line.trim();
        if t.starts_with('[') && t.ends_with(']') {
            inside = &t[1..t.len() - 1] == section;
        } else if inside {
            if let Some((k, v)) = t.split_once('=') {
                if k.trim() == key {
                    return Some(v.trim());
                }
            }
        }
    }
    None
}

/// Sets an existing `key=value` in `[section]`, keeping every other byte. None
/// when the key isn't there.
pub(crate) fn ini_set(text: &str, section: &str, key: &str, value: &str) -> Option<String> {
    let mut inside = false;
    let mut out = String::with_capacity(text.len() + 16);
    let mut done = false;
    for line in text.split_inclusive('\n') {
        let body = line.trim_end_matches(['\r', '\n']);
        let t = body.trim();
        if t.starts_with('[') && t.ends_with(']') {
            inside = &t[1..t.len() - 1] == section;
        } else if inside && !done {
            if let Some((k, _)) = body.split_once('=') {
                if k.trim() == key {
                    out.push_str(k);
                    out.push('=');
                    out.push_str(value);
                    out.push_str(&line[body.len()..]);
                    done = true;
                    continue;
                }
            }
        }
        out.push_str(line);
    }
    done.then_some(out)
}

/// The value of `<type name="key">value</type>` in Roblox's settings XML.
fn xml_set(xml: &str, key: &str, value: &str) -> Option<String> {
    let tag = format!("name=\"{key}\">");
    let start = xml.find(&tag)? + tag.len();
    let end = start + xml[start..].find('<')?;
    Some(format!("{}{}{}", &xml[..start], value, &xml[end..]))
}

// ---------------------------------------------------------------- the settings

/// Fortnite's section for its own settings.
const FN_USER: &str = "/Script/FortniteGame.FortniteGameUserSettings";
const FN_SCALABILITY: &str = "ScalabilityGroups";

/// A setting in a game's file: where it is, how to show it, what to set it to.
struct Spec {
    id: &'static str,
    label: &'static str,
    section: &'static str,
    key: &'static str,
    /// Raw value → what the game shows.
    show: fn(&str) -> String,
    /// The value to write, given the value now; None = already fine.
    pro: fn(&str) -> Option<String>,
    pro_label: &'static str,
    reason: &'static str,
    source: Source,
}

fn on_off(v: &str) -> String {
    if v.eq_ignore_ascii_case("true") { "On".into() } else { "Off".into() }
}

fn distance(v: &str) -> String {
    match v.trim().split('.').next().unwrap_or("") {
        "0" => "Near".into(),
        "1" => "Medium".into(),
        "2" => "Far".into(),
        "3" | "4" => "Epic".into(),
        o => o.to_string(),
    }
}

fn quality(v: &str) -> String {
    match v.trim().split('.').next().unwrap_or("") {
        "0" => "Low".into(),
        "1" => "Medium".into(),
        "2" => "High".into(),
        "3" | "4" => "Epic".into(),
        o => o.to_string(),
    }
}

fn shadows(v: &str) -> String {
    if v.trim().starts_with('0') { "Off".into() } else { quality(v) }
}

fn percent(v: &str) -> String {
    v.trim().parse::<f32>().map(|p| format!("{}%", p.round())).unwrap_or_else(|_| v.to_string())
}

fn off_bool(v: &str) -> Option<String> {
    (!v.eq_ignore_ascii_case("false")).then(|| "False".into())
}

fn zero(v: &str) -> Option<String> {
    (v.trim().split('.').next() != Some("0")).then(|| "0".into())
}

fn fortnite_specs() -> Vec<Spec> {
    vec![
        Spec {
            id: "vsync",
            label: "VSync",
            section: FN_USER,
            key: "bUseVSync",
            show: on_off,
            pro: off_bool,
            pro_label: "Off",
            reason: "VSync stops screen tearing but adds input delay.",
            source: Source::EpicGuide,
        },
        Spec {
            id: "motion-blur",
            label: "Motion blur",
            section: FN_USER,
            key: "bMotionBlur",
            show: on_off,
            pro: off_bool,
            pro_label: "Off",
            reason: "Blur makes it harder to see what moves.",
            source: Source::ProSettings,
        },
        Spec {
            id: "view-distance",
            label: "View distance",
            section: FN_SCALABILITY,
            key: "sg.ViewDistanceQuality",
            show: distance,
            pro: zero,
            pro_label: "Near",
            reason: "Players stay clear and visible at Near, and it saves frames.",
            source: Source::EpicGuide,
        },
        Spec {
            id: "textures",
            label: "Textures",
            section: FN_SCALABILITY,
            key: "sg.TextureQuality",
            show: quality,
            pro: zero,
            pro_label: "Low",
            reason: "Aiming for performance, not looks; frees graphics memory.",
            source: Source::EpicGuide,
        },
        Spec {
            id: "shadows",
            label: "Shadows",
            section: FN_SCALABILITY,
            key: "sg.ShadowQuality",
            show: shadows,
            pro: zero,
            pro_label: "Off",
            reason: "Shadows cost a lot of frames, and pros turn them off.",
            source: Source::ProSettings,
        },
        Spec {
            id: "3d-resolution",
            label: "3D resolution",
            section: FN_SCALABILITY,
            key: "sg.ResolutionQuality",
            show: percent,
            pro: |v| v.trim().parse::<f32>().ok().filter(|p| *p < 100.0).map(|_| "100.000000".into()),
            pro_label: "100%",
            reason: "Below 100% the game is drawn smaller and blurrier; Epic recommends at least 100%.",
            source: Source::EpicGuide,
        },
    ]
}

fn fortnite_manual() -> Vec<ManualStep> {
    let step = |label: &str, value: &str, how: &str, source: Source| ManualStep { label: label.into(), value: value.into(), how: how.into(), source: source.into() };
    vec![
        step(
            "Rendering mode",
            "Performance",
            "Settings → Video → Rendering Mode, then restart Fortnite. Most pros use it for high, steady frame rates.",
            Source::ProSettings,
        ),
        step("Meshes", "Low", "Settings → Video, once Rendering Mode is Performance.", Source::EpicGuide),
        step("Window mode", "Fullscreen", "Settings → Video → Window Mode.", Source::EpicGuide),
        step(
            "NVIDIA Reflex",
            "On + Boost",
            "Settings → Video → Latency. Only on NVIDIA graphics cards: it cuts input delay.",
            Source::EpicGuide,
        ),
    ]
}

/// Roblox's Maximum Frame Rate options.
const ROBLOX_CAPS: [u32; 5] = [60, 120, 144, 165, 240];

/// The smallest of Roblox's options that keeps up with the screen.
pub fn roblox_cap_for(hz: u32) -> u32 {
    ROBLOX_CAPS.into_iter().find(|c| *c + 5 >= hz).unwrap_or(240)
}

/// The main screen's refresh rate now, and the highest it can run at.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Screen {
    pub hz: u32,
    pub max_hz: u32,
}

impl Screen {
    fn now() -> Option<Screen> {
        crate::collect::primary_display().filter(|d| d.current_hz > 0).map(|d| Screen { hz: d.current_hz, max_hz: d.max_hz_at_resolution.max(d.current_hz) })
    }
}

fn roblox_items(xml: Option<&str>, screen: Option<Screen>) -> Vec<SettingItem> {
    let hz = screen.map(|s| s.hz);
    let cap = xml.and_then(|x| crate::roblox::pc::xml_value(x, "FramerateCap")).and_then(|v| v.trim().parse::<i32>().ok());
    let show = |c: i32| if c <= 0 { "Default".to_string() } else { format!("{c} FPS") };
    let (pro, can, mut note) = match (cap, hz) {
        (None, _) => (
            "Your screen's rate".to_string(),
            false,
            Some("Set Maximum Frame Rate once in Roblox (Esc → Settings) so Roblox saves it; then Kakusei can change it.".to_string()),
        ),
        (Some(_), None) => ("Your screen's rate".to_string(), false, Some("Kakusei couldn't read your screen's refresh rate.".to_string())),
        (Some(c), Some(hz)) => {
            let want = roblox_cap_for(hz);
            (format!("{want} FPS"), c != want as i32, None)
        }
    };
    // The screen could show more: raising its refresh rate comes first.
    if let (None, Some(s)) = (&note, screen) {
        if s.max_hz > s.hz + 5 {
            note = Some(format!(
                "Your screen can run at {} Hz but is set to {} Hz. Raise it first (Scan has a fix for it), then check again here.",
                s.max_hz, s.hz
            ));
        }
    }
    vec![SettingItem {
        id: "max-frame-rate".into(),
        label: "Maximum Frame Rate".into(),
        current: cap.map(show),
        pro,
        reason: match hz {
            Some(hz) => format!("Your screen shows {hz} frames a second; a lower cap wastes them, and Roblox's own setting is the safe way to raise it (not an unlocker)."),
            None => "Match your screen's refresh rate; Roblox's own setting is the safe way to raise it (not an unlocker).".into(),
        },
        source: Source::RobloxFramerate.into(),
        can_apply: can,
        note,
    }]
}

fn items_from(text: &str, specs: &[Spec]) -> Vec<SettingItem> {
    specs
        .iter()
        .map(|s| {
            let now = ini_get(text, s.section, s.key);
            let want = now.and_then(s.pro);
            SettingItem {
                id: s.id.into(),
                label: s.label.into(),
                current: now.map(s.show),
                pro: s.pro_label.into(),
                reason: s.reason.into(),
                source: s.source.into(),
                can_apply: want.is_some(),
                note: now.is_none().then(|| "Not in Fortnite's settings file yet: set it once in the game.".into()),
            }
        })
        .collect()
}

// ---------------------------------------------------------------- status

/// What `status_from` looks at; gathered by `status()`, or made up in tests.
pub struct Facts {
    pub text: Option<String>,
    pub running: bool,
    pub read_only: bool,
    /// The main screen; only Roblox's setting depends on it.
    pub screen: Option<Screen>,
}

pub fn status_from(game: Game, f: Facts) -> GameStatus {
    let (items, manual) = match game {
        Game::Fortnite => (f.text.as_deref().map(|t| items_from(t, &fortnite_specs())).unwrap_or_default(), fortnite_manual()),
        Game::Roblox => (if f.text.is_some() { roblox_items(f.text.as_deref(), f.screen) } else { Vec::new() }, Vec::new()),
    };
    let mut items = items;
    // Settings that differ from the recommendation; changeable only while the
    // game is closed and the file writable.
    let to_do = items.iter().filter(|i| i.can_apply).count();
    if f.running || f.read_only {
        for i in items.iter_mut() {
            i.can_apply = false;
        }
    }
    let name = game.name();
    let (title, detail) = if f.text.is_none() {
        (
            format!("{name} hasn't saved settings on this PC"),
            format!("Play {name} once on this PC; it saves its settings when you close it, and Kakusei reads them from there."),
        )
    } else if f.read_only {
        (
            format!("{name}'s settings file is read-only"),
            format!("{name} can't save its settings while the file is read-only, so Kakusei leaves it alone. Clear the Read-only box in the file's Properties to fix it."),
        )
    } else if f.running && to_do > 0 {
        (format!("Close {name} to change its settings"), format!("{name} writes its settings back when it closes, which would undo the change."))
    } else if to_do == 0 {
        (format!("{name} already matches"), "Every setting Kakusei can change is already where the sources recommend.".into())
    } else {
        (
            format!("{to_do} setting{} to change in {name}", if to_do == 1 { "" } else { "s" }),
            "Tick the ones you want. Each change is logged in Changes, and Undo puts the old values back.".into(),
        )
    };
    GameStatus { game, name: name.into(), found: f.text.is_some(), running: f.running, read_only: f.read_only, items, manual, title, detail }
}

fn settings_path(game: Game) -> Option<PathBuf> {
    let local = dirs::data_local_dir()?;
    match game {
        Game::Fortnite => Some(local.join(r"FortniteGame\Saved\Config\WindowsClient\GameUserSettings.ini")),
        Game::Roblox => crate::roblox::pc::settings_file(&local.join("Roblox")),
    }
}

fn running(game: Game) -> bool {
    let mut sys = sysinfo::System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    sys.processes().values().any(|p| p.name().to_string_lossy().to_lowercase().starts_with(game.process()))
}

fn read(path: &Path) -> Option<(String, Encoding, bool)> {
    let bytes = std::fs::read(path).ok()?;
    let (text, enc) = decode(&bytes).ok()?;
    let ro = std::fs::metadata(path).map(|m| m.permissions().readonly()).unwrap_or(false);
    Some((text, enc, ro))
}

pub fn status(game: Game) -> GameStatus {
    let file = settings_path(game).and_then(|p| read(&p));
    status_from(
        game,
        Facts {
            running: running(game),
            read_only: file.as_ref().is_some_and(|f| f.2),
            text: file.map(|f| f.0),
            screen: if game == Game::Roblox { Screen::now() } else { None },
        },
    )
}

pub fn statuses() -> Vec<GameStatus> {
    Game::ALL.into_iter().map(status).collect()
}

// ---------------------------------------------------------------- changing

/// One value Kakusei changed, and what it was.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameValue {
    pub id: String,
    pub old: String,
    pub new: String,
}

/// Where a setting lives in the file, by id.
fn locate(game: Game, id: &str) -> Option<(&'static str, &'static str)> {
    match game {
        Game::Fortnite => fortnite_specs().into_iter().find(|s| s.id == id).map(|s| (s.section, s.key)),
        Game::Roblox => (id == "max-frame-rate").then_some(("", "FramerateCap")),
    }
}

fn get(game: Game, text: &str, id: &str) -> Option<String> {
    let (section, key) = locate(game, id)?;
    match game {
        Game::Fortnite => ini_get(text, section, key).map(str::to_string),
        Game::Roblox => crate::roblox::pc::xml_value(text, key).map(|v| v.trim().to_string()),
    }
}

fn set(game: Game, text: &str, id: &str, value: &str) -> Option<String> {
    let (section, key) = locate(game, id)?;
    match game {
        Game::Fortnite => ini_set(text, section, key, value),
        Game::Roblox => xml_set(text, key, value),
    }
}

/// The new file text and what changed, for the ticked `ids`.
pub fn plan(game: Game, text: &str, ids: &[String], hz: Option<u32>) -> Result<(String, Vec<GameValue>), String> {
    let mut text = text.to_string();
    let mut changed = Vec::new();
    for id in ids {
        let old = get(game, &text, id).ok_or_else(|| format!("{} isn't in {}'s settings file.", id, game.name()))?;
        let new = match game {
            Game::Fortnite => {
                let spec = fortnite_specs().into_iter().find(|s| s.id == id).ok_or("Unknown setting.")?;
                match (spec.pro)(&old) {
                    Some(v) => v,
                    None => continue,
                }
            }
            Game::Roblox => {
                let want = roblox_cap_for(hz.ok_or("Kakusei couldn't read your screen's refresh rate.")?).to_string();
                if old == want {
                    continue;
                }
                want
            }
        };
        text = set(game, &text, id, &new).ok_or("Couldn't change the settings file.")?;
        changed.push(GameValue { id: id.clone(), old, new });
    }
    Ok((text, changed))
}

fn check_writable(game: Game) -> Result<(PathBuf, String, Encoding), String> {
    let name = game.name();
    if running(game) {
        return Err(format!("Close {name} first: it writes its settings back when it closes, which would undo the change."));
    }
    let path = settings_path(game).ok_or_else(|| format!("{name}'s settings file wasn't found."))?;
    let (text, enc, ro) = read(&path).ok_or_else(|| format!("{name}'s settings file wasn't found."))?;
    if ro {
        return Err(format!("{name}'s settings file is read-only."));
    }
    Ok((path, text, enc))
}

fn write(path: &Path, text: &str, enc: Encoding) -> Result<(), String> {
    let tmp = path.with_extension("kakusei-tmp");
    std::fs::write(&tmp, encode(text, enc)).map_err(|e| format!("Couldn't save the settings: {e}"))?;
    std::fs::rename(&tmp, path).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("Couldn't save the settings: {e}")
    })
}

fn label_of(game: Game, id: &str) -> String {
    match game {
        Game::Fortnite => fortnite_specs().into_iter().find(|s| s.id == id).map(|s| s.label.to_string()).unwrap_or_else(|| id.into()),
        Game::Roblox => "Maximum Frame Rate".into(),
    }
}

/// Changes the ticked settings and logs one change with the old values.
pub fn apply(game: Game, ids: &[String]) -> Result<ChangeRecord, String> {
    let (path, text, enc) = check_writable(game)?;
    let hz = if game == Game::Roblox { Screen::now().map(|s| s.hz) } else { None };
    let (new_text, changed) = plan(game, &text, ids, hz)?;
    if changed.is_empty() {
        return Err(format!("{} already has those settings.", game.name()));
    }
    write(&path, &new_text, enc)?;
    let list = changed.iter().map(|c| label_of(game, &c.id)).collect::<Vec<_>>().join(", ");
    let record = ChangeRecord::new(
        format!("Pro-style settings for {}: {list}", game.name()),
        Some(format!("Changed in {}'s settings file while it was closed. Undo puts the old values back (close {} first).", game.name(), game.name())),
        Some(UndoData::GameSettings { game, values: changed }),
    );
    changes::record(vec![record]).map(|mut v| v.remove(0))
}

/// Puts the old values back (undo).
pub fn restore(game: Game, values: &[GameValue]) -> Result<(), String> {
    let (path, mut text, enc) = check_writable(game)?;
    for v in values {
        text = set(game, &text, &v.id, &v.old).ok_or_else(|| format!("{} is no longer in {}'s settings file.", label_of(game, &v.id), game.name()))?;
    }
    write(&path, &text, enc)
}

// ---------------------------------------------------------------- samples

pub const SAMPLE_FORTNITE: &str = "[/Script/FortniteGame.FortniteGameUserSettings]\r\nResolutionSizeX=1920\r\nResolutionSizeY=1080\r\nbUseVSync=True\r\nbMotionBlur=True\r\nFrameRateLimit=0.000000\r\n\r\n[ScalabilityGroups]\r\nsg.ResolutionQuality=75.000000\r\nsg.ViewDistanceQuality=2\r\nsg.AntiAliasingQuality=2\r\nsg.ShadowQuality=2\r\nsg.TextureQuality=2\r\nsg.EffectsQuality=1\r\n";

pub const SAMPLE_ROBLOX: &str = "<roblox><Item class=\"UserGameSettings\"><Properties><int name=\"FramerateCap\">60</int><token name=\"SavedQualityLevel\">9</token></Properties></Item></roblox>";

/// The sample PC (`sample::sample_snapshot`): Fortnite closed with VSync on
/// and 75% 3D resolution; Roblox capped at 60 FPS, and the 165 Hz screen set
/// to 60 Hz.
pub fn sample_statuses() -> Vec<GameStatus> {
    sample_statuses_at(None)
}

/// The sample, with the screen set to `hz` (after Scan's refresh rate fix).
pub fn sample_statuses_at(hz: Option<u32>) -> Vec<GameStatus> {
    let d = crate::sample::sample_snapshot().displays.into_iter().find(|d| d.is_primary).expect("the sample has a screen");
    let screen = Screen { hz: hz.unwrap_or(d.current_hz), max_hz: d.max_hz_at_resolution };
    vec![
        status_from(Game::Fortnite, Facts { text: Some(SAMPLE_FORTNITE.into()), running: false, read_only: false, screen: None }),
        status_from(Game::Roblox, Facts { text: Some(SAMPLE_ROBLOX.into()), running: false, read_only: false, screen: Some(screen) }),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ini_edits_keep_every_other_byte() {
        let t = SAMPLE_FORTNITE;
        assert_eq!(ini_get(t, FN_SCALABILITY, "sg.ShadowQuality"), Some("2"));
        assert_eq!(ini_get(t, FN_USER, "sg.ShadowQuality"), None, "only in its own section");
        let out = ini_set(t, FN_SCALABILITY, "sg.ShadowQuality", "0").unwrap();
        assert_eq!(out, t.replace("sg.ShadowQuality=2", "sg.ShadowQuality=0"));
        assert!(out.contains("\r\n") && !out.contains("\n\n"));
        assert_eq!(ini_set(t, FN_SCALABILITY, "sg.Missing", "0"), None, "never adds a key");
    }

    #[test]
    fn encodings_round_trip() {
        for enc in [Encoding::Utf8, Encoding::Utf8Bom, Encoding::Utf16Le] {
            let bytes = encode(SAMPLE_FORTNITE, enc);
            assert_eq!(decode(&bytes).unwrap(), (SAMPLE_FORTNITE.to_string(), enc));
        }
        assert!(decode(&[0xFF, 0xFE, 0x00, 0xD8]).is_err());
    }

    #[test]
    fn fortnite_status_and_plan() {
        let s = &sample_statuses()[0];
        assert_eq!(s.title, "6 settings to change in Fortnite");
        let item = |id: &str| s.items.iter().find(|i| i.id == id).unwrap();
        assert_eq!(item("view-distance").current.as_deref(), Some("Far"));
        assert_eq!(item("view-distance").pro, "Near");
        assert_eq!(item("3d-resolution").current.as_deref(), Some("75%"));
        assert_eq!(item("vsync").source.id, Source::EpicGuide);
        assert_eq!(s.manual[0].value, "Performance");

        let ids: Vec<String> = ["vsync", "3d-resolution", "shadows"].map(String::from).to_vec();
        let (text, changed) = plan(Game::Fortnite, SAMPLE_FORTNITE, &ids, None).unwrap();
        assert_eq!(
            changed,
            vec![
                GameValue { id: "vsync".into(), old: "True".into(), new: "False".into() },
                GameValue { id: "3d-resolution".into(), old: "75.000000".into(), new: "100.000000".into() },
                GameValue { id: "shadows".into(), old: "2".into(), new: "0".into() },
            ]
        );
        assert!(text.contains("bUseVSync=False\r\n") && text.contains("sg.ResolutionQuality=100.000000\r\n") && text.contains("sg.ShadowQuality=0\r\n"));
        // Undo's values put back the file exactly.
        let mut back = text.clone();
        for v in &changed {
            back = set(Game::Fortnite, &back, &v.id, &v.old).unwrap();
        }
        assert_eq!(back, SAMPLE_FORTNITE);

        // After applying, those three match; 3D resolution above 100% is left alone.
        let s = status_from(Game::Fortnite, Facts { text: Some(text.replace("100.000000", "120.000000")), running: false, read_only: false, screen: None });
        assert_eq!(s.title, "3 settings to change in Fortnite");
        assert!(!s.items.iter().find(|i| i.id == "3d-resolution").unwrap().can_apply);
    }

    #[test]
    fn closed_game_writable_file_only() {
        let run = status_from(Game::Fortnite, Facts { text: Some(SAMPLE_FORTNITE.into()), running: true, read_only: false, screen: None });
        assert_eq!(run.title, "Close Fortnite to change its settings");
        assert!(run.items.iter().all(|i| !i.can_apply));
        let matched = status_from(Game::Roblox, Facts { text: Some(SAMPLE_ROBLOX.into()), running: true, read_only: false, screen: Some(Screen { hz: 60, max_hz: 60 }) });
        assert_eq!(matched.title, "Roblox already matches", "nothing to close the game for");
        let ro = status_from(Game::Fortnite, Facts { text: Some(SAMPLE_FORTNITE.into()), running: false, read_only: true, screen: None });
        assert_eq!(ro.title, "Fortnite's settings file is read-only");
        let none = status_from(Game::Fortnite, Facts { text: None, running: false, read_only: false, screen: None });
        assert_eq!(none.title, "Fortnite hasn't saved settings on this PC");
        assert!(none.items.is_empty() && !none.manual.is_empty());
        // A key the file doesn't have is shown, never added.
        let partial = status_from(Game::Fortnite, Facts { text: Some("[ScalabilityGroups]\nsg.ShadowQuality=0\n".into()), running: false, read_only: false, screen: None });
        let vsync = partial.items.iter().find(|i| i.id == "vsync").unwrap();
        assert!(vsync.current.is_none() && !vsync.can_apply && vsync.note.is_some());
        assert_eq!(partial.title, "Fortnite already matches");
    }

    #[test]
    fn roblox_frame_rate_matches_the_screen() {
        assert_eq!((roblox_cap_for(60), roblox_cap_for(75), roblox_cap_for(144), roblox_cap_for(165), roblox_cap_for(360)), (60, 120, 144, 165, 240));
        // The sample screen is set to 60 Hz but can do 165: raise that first.
        let s = &sample_statuses()[1];
        assert_eq!(s.items[0].current.as_deref(), Some("60 FPS"));
        assert_eq!(s.items[0].pro, "60 FPS");
        assert_eq!(s.title, "Roblox already matches");
        assert!(s.items[0].note.as_deref().unwrap().starts_with("Your screen can run at 165 Hz but is set to 60 Hz"));
        // After Scan's refresh rate fix.
        let s = &sample_statuses_at(Some(165))[1];
        assert_eq!(s.items[0].pro, "165 FPS");
        assert_eq!(s.title, "1 setting to change in Roblox");
        assert!(s.items[0].note.is_none());
        let (text, changed) = plan(Game::Roblox, SAMPLE_ROBLOX, &["max-frame-rate".into()], Some(165)).unwrap();
        assert!(text.contains(r#"<int name="FramerateCap">165</int>"#));
        assert_eq!(changed[0].old, "60");
        assert_eq!(text.replace(">165<", ">60<"), SAMPLE_ROBLOX);
        // On a 60 Hz screen 60 is already right.
        let s = status_from(Game::Roblox, Facts { text: Some(SAMPLE_ROBLOX.into()), running: false, read_only: false, screen: Some(Screen { hz: 60, max_hz: 60 }) });
        assert_eq!(s.title, "Roblox already matches");
        // No FramerateCap yet: Roblox has to save it first.
        let s = status_from(Game::Roblox, Facts { text: Some("<roblox></roblox>".into()), running: false, read_only: false, screen: Some(Screen { hz: 144, max_hz: 144 }) });
        assert!(!s.items[0].can_apply && s.items[0].note.as_deref().unwrap().starts_with("Set Maximum Frame Rate once"));
    }
}
