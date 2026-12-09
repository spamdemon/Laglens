//! Roblox on this PC, for players: where it's installed, its own frame-rate
//! and graphics settings, which graphics chip Windows gives it, and how much
//! log clutter it left. Read-only; the one change Kakusei offers (the
//! graphics chip) goes through `fixes` and can be undone.

use std::fs;
use std::path::{Path, PathBuf};

use crate::platform::{self, RawRegValue};
use crate::snapshot::{GpuInfo, GpuVendor, RobloxPc};

/// Where Windows keeps per-app graphics choices (Settings → Display → Graphics).
pub const USER_GPU_PREFS: &str = r"Software\Microsoft\DirectX\UserGpuPreferences";
const PLAYER_EXE: &str = "RobloxPlayerBeta.exe";

/// Process names (lower case) that mean Roblox is open.
pub const PROCESSES: &[&str] = &["robloxplayerbeta.exe", "robloxstudiobeta.exe", "bloxstrap.exe", "fishstrap.exe"];

/// Launchers that keep their own copy of Roblox, and the folder they use.
const LAUNCHERS: &[(&str, &str)] = &[("Bloxstrap", "Bloxstrap"), ("Fishstrap", "Fishstrap")];

/// The text between `name="NAME">` and the next `<` in Roblox's settings XML.
pub(crate) fn xml_value<'a>(xml: &'a str, name: &str) -> Option<&'a str> {
    let key = format!("name=\"{name}\">");
    let start = xml.find(&key)? + key.len();
    let rest = &xml[start..];
    Some(rest[..rest.find('<')?].trim())
}

/// (frame-rate cap, graphics quality) from GlobalBasicSettings_*.xml.
pub(crate) fn parse_settings(xml: &str) -> (Option<i32>, Option<u8>) {
    let cap = xml_value(xml, "FramerateCap").and_then(|v| v.parse().ok());
    let quality = xml_value(xml, "SavedQualityLevel").and_then(|v| v.parse::<u8>().ok()).filter(|q| *q <= 10);
    (cap, quality)
}

/// The GpuPreference number in a value like "SwapEffectUpgradeEnable=1;GpuPreference=2;".
pub(crate) fn gpu_preference(text: &str) -> Option<u8> {
    text.split(';').find_map(|part| part.trim().strip_prefix("GpuPreference=")?.parse().ok())
}

/// The same value with GpuPreference set to 2 (high performance), keeping
/// anything else Windows stored in it.
pub(crate) fn with_high_performance(existing: Option<&str>) -> String {
    let mut parts: Vec<String> = existing
        .unwrap_or_default()
        .split(';')
        .map(str::trim)
        .filter(|p| !p.is_empty() && !p.starts_with("GpuPreference="))
        .map(str::to_string)
        .collect();
    parts.push("GpuPreference=2".into());
    format!("{};", parts.join(";"))
}

/// Built-in graphics (part of the CPU) rather than a graphics card.
pub fn is_integrated(g: &GpuInfo) -> bool {
    let n = g.name.to_ascii_uppercase();
    match g.vendor {
        GpuVendor::Intel => !n.contains("ARC"),
        GpuVendor::Amd => !n.contains(" RX ") && !n.contains("PRO W") && (n.contains("RADEON(TM) GRAPHICS") || n.contains("RADEON GRAPHICS") || n.contains("VEGA")),
        _ => false,
    }
}

fn modified(p: &Path) -> Option<std::time::SystemTime> {
    fs::metadata(p).and_then(|m| m.modified()).ok()
}

/// The newest RobloxPlayerBeta.exe under a Versions folder.
fn newest_player(versions: &Path) -> Option<PathBuf> {
    fs::read_dir(versions)
        .ok()?
        .flatten()
        .map(|e| e.path().join(PLAYER_EXE))
        .filter(|p| p.is_file())
        .max_by_key(|p| modified(p))
}

/// The player Windows runs, and which launcher (if any) owns it. A
/// launcher's copy wins when it's the most recently updated.
fn find_player(local: &Path) -> Option<(PathBuf, Option<String>)> {
    let mut found: Vec<(PathBuf, Option<String>)> = Vec::new();
    if let Some(p) = newest_player(&local.join("Roblox").join("Versions")) {
        found.push((p, None));
    }
    for (name, dir) in LAUNCHERS {
        if let Some(p) = newest_player(&local.join(dir).join("Versions")) {
            found.push((p, Some((*name).to_string())));
        }
    }
    found.into_iter().max_by_key(|(p, _)| modified(p))
}

fn dir_size(dir: &Path, depth: usize) -> u64 {
    let Ok(rd) = fs::read_dir(dir) else { return 0 };
    rd.flatten()
        .map(|e| match e.file_type() {
            Ok(t) if t.is_file() => e.metadata().map(|m| m.len()).unwrap_or(0),
            Ok(t) if t.is_dir() && depth < 4 => dir_size(&e.path(), depth + 1),
            _ => 0,
        })
        .sum()
}

/// Roblox and launcher log folders under %LOCALAPPDATA%.
pub(crate) fn log_dirs(local: &Path) -> Vec<PathBuf> {
    let mut dirs = vec![local.join("Roblox").join("logs")];
    for (_, dir) in LAUNCHERS {
        dirs.push(local.join(dir).join("Logs"));
    }
    dirs.into_iter().filter(|d| d.is_dir()).collect()
}

pub(crate) fn settings_file(roblox: &Path) -> Option<PathBuf> {
    // GlobalBasicSettings_13.xml today; take the highest number there is.
    fs::read_dir(roblox)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            let n = p.file_name().unwrap_or_default().to_string_lossy();
            n.starts_with("GlobalBasicSettings_") && n.ends_with(".xml") && !n.contains("Studio")
        })
        .max_by_key(|p| {
            let n = p.file_stem().unwrap_or_default().to_string_lossy().into_owned();
            n.rsplit('_').next().and_then(|v| v.parse::<u32>().ok()).unwrap_or(0)
        })
}

/// The Roblox player Windows runs now, if Roblox is installed.
pub fn player_exe() -> Option<String> {
    let local = dirs::data_local_dir()?;
    find_player(&local).map(|(p, _)| p.to_string_lossy().into_owned())
}

pub fn collect() -> Option<RobloxPc> {
    let local = dirs::data_local_dir()?;
    Some(collect_in(&local, |exe| platform::hkcu_read(USER_GPU_PREFS, exe)))
}

pub(crate) fn collect_in(local: &Path, read_pref: impl Fn(&str) -> Option<RawRegValue>) -> RobloxPc {
    let player = find_player(local);
    let roblox = local.join("Roblox");
    let (fps_cap, graphics_quality) = settings_file(&roblox)
        .and_then(|f| fs::read_to_string(f).ok())
        .map(|xml| parse_settings(&xml))
        .unwrap_or((None, None));
    let player_exe = player.as_ref().map(|(p, _)| p.to_string_lossy().into_owned());
    let gpu_pref = player_exe.as_deref().and_then(&read_pref).and_then(|v| v.as_string()).and_then(|t| gpu_preference(&t));
    RobloxPc {
        installed: player.is_some(),
        launcher: player.and_then(|(_, l)| l),
        player_exe,
        fps_cap,
        graphics_quality,
        gpu_preference: gpu_pref,
        log_bytes: log_dirs(local).iter().map(|d| dir_size(d, 0)).sum(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const XML: &str = r#"<roblox><Item class="UserGameSettings"><Properties>
        <int name="FramerateCap">60</int>
        <token name="SavedQualityLevel">9</token>
        <string name="Name">x</string></Properties></Item></roblox>"#;

    #[test]
    fn reads_roblox_settings() {
        assert_eq!(parse_settings(XML), (Some(60), Some(9)));
        assert_eq!(parse_settings("<roblox/>"), (None, None));
        assert_eq!(parse_settings(r#"<token name="SavedQualityLevel">42</token>"#).1, None);
        assert_eq!(parse_settings(r#"<int name="FramerateCap">-1</int>"#).0, Some(-1));
    }

    #[test]
    fn gpu_preference_text() {
        assert_eq!(gpu_preference("GpuPreference=2;"), Some(2));
        assert_eq!(gpu_preference("SwapEffectUpgradeEnable=1;GpuPreference=1;"), Some(1));
        assert_eq!(gpu_preference("SwapEffectUpgradeEnable=1;"), None);
        assert_eq!(with_high_performance(None), "GpuPreference=2;");
        assert_eq!(with_high_performance(Some("SwapEffectUpgradeEnable=1;GpuPreference=1;")), "SwapEffectUpgradeEnable=1;GpuPreference=2;");
        let v = RawRegValue::string("GpuPreference=2;");
        assert_eq!(v.as_string().as_deref(), Some("GpuPreference=2;"));
        assert_eq!(v.bytes.len(), ("GpuPreference=2;".len() + 1) * 2, "UTF-16 with a NUL");
    }

    #[test]
    fn integrated_graphics() {
        let g = |vendor, name: &str| GpuInfo { name: name.into(), vendor, ..Default::default() };
        assert!(is_integrated(&g(GpuVendor::Intel, "Intel(R) UHD Graphics 620")));
        assert!(!is_integrated(&g(GpuVendor::Intel, "Intel(R) Arc(TM) A770 Graphics")));
        assert!(is_integrated(&g(GpuVendor::Amd, "AMD Radeon(TM) Graphics")));
        assert!(!is_integrated(&g(GpuVendor::Amd, "AMD Radeon RX 7800 XT")));
        assert!(!is_integrated(&g(GpuVendor::Nvidia, "NVIDIA GeForce RTX 4060 Laptop GPU")));
    }

    #[test]
    fn finds_the_newest_player_and_its_launcher() {
        let tmp = tempfile::tempdir().unwrap();
        let local = tmp.path();
        let old = local.join(r"Roblox/Versions/version-old");
        fs::create_dir_all(&old).unwrap();
        fs::write(old.join(PLAYER_EXE), "x").unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        let blox = local.join(r"Bloxstrap/Versions/version-new");
        fs::create_dir_all(&blox).unwrap();
        fs::write(blox.join(PLAYER_EXE), "x").unwrap();
        fs::create_dir_all(local.join("Roblox/logs")).unwrap();
        fs::write(local.join("Roblox/logs/a.log"), vec![0u8; 1000]).unwrap();
        fs::write(local.join("Roblox/GlobalBasicSettings_13.xml"), XML).unwrap();
        fs::write(local.join("Roblox/GlobalBasicSettings_13_Studio.xml"), "").unwrap();

        let pc = collect_in(local, |exe| {
            assert!(exe.contains("Bloxstrap"));
            Some(RawRegValue::string("GpuPreference=1;"))
        });
        assert!(pc.installed);
        assert_eq!(pc.launcher.as_deref(), Some("Bloxstrap"));
        assert_eq!((pc.fps_cap, pc.graphics_quality, pc.gpu_preference), (Some(60), Some(9), Some(1)));
        assert_eq!(pc.log_bytes, 1000);

        let empty = tempfile::tempdir().unwrap();
        assert_eq!(collect_in(empty.path(), |_| None), RobloxPc::default());
    }
}
