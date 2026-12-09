//! Emulators and GB Studio that Windows lists as installed (read-only).

use std::path::{Path, PathBuf};

use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY};
use winreg::RegKey;

use super::EmulatorId;

/// One app in Windows' Uninstall list.
struct Entry {
    name: String,
    version: Option<String>,
    folder: Option<String>,
    icon: Option<String>,
}

fn entries() -> Vec<Entry> {
    const PATH: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall";
    let sources = [
        (RegKey::predef(HKEY_LOCAL_MACHINE), KEY_WOW64_32KEY),
        (RegKey::predef(HKEY_LOCAL_MACHINE), KEY_WOW64_64KEY),
        (RegKey::predef(HKEY_CURRENT_USER), 0),
    ];
    let mut out = Vec::new();
    for (root, view) in sources {
        let Ok(list) = root.open_subkey_with_flags(PATH, KEY_READ | view) else { continue };
        for name in list.enum_keys().flatten() {
            let Ok(k) = list.open_subkey_with_flags(&name, KEY_READ | view) else { continue };
            let s = |v: &str| k.get_value::<String, _>(v).ok().map(|x| x.trim().trim_matches('"').to_string()).filter(|x| !x.is_empty());
            let Some(name) = s("DisplayName") else { continue };
            out.push(Entry { name, version: s("DisplayVersion"), folder: s("InstallLocation"), icon: s("DisplayIcon") });
        }
    }
    out
}

/// The program of an installed app that `is_program` accepts: in its install
/// folder, or the one its icon comes from.
fn program(e: &Entry, is_program: impl Fn(&str) -> bool) -> Option<PathBuf> {
    if let Some(dir) = e.folder.as_deref().map(Path::new) {
        if let Ok(list) = std::fs::read_dir(dir) {
            for f in list.flatten() {
                if is_program(&f.file_name().to_string_lossy().to_ascii_lowercase()) && f.path().is_file() {
                    return Some(f.path());
                }
            }
        }
    }
    let exe = PathBuf::from(e.icon.as_deref()?.split(',').next()?.trim());
    let file = exe.file_name()?.to_string_lossy().to_ascii_lowercase();
    (is_program(&file) && exe.is_file()).then_some(exe)
}

/// Emulators Windows lists as installed, with their version.
pub(super) fn installed() -> Vec<(EmulatorId, PathBuf, Option<String>)> {
    let mut out = Vec::new();
    for e in entries() {
        let n = e.name.to_ascii_lowercase();
        let Some(id) = EmulatorId::ALL.into_iter().find(|id| n.starts_with(&id.name().to_ascii_lowercase())) else { continue };
        if out.iter().any(|(have, _, _)| *have == id) {
            continue;
        }
        if let Some(exe) = program(&e, |f| id.is_program(f)) {
            out.push((id, exe, e.version.clone()));
        }
    }
    out
}

/// GB Studio, if Windows lists it as installed.
pub(super) fn gb_studio() -> Option<(Option<String>, PathBuf)> {
    entries().into_iter().find(|e| e.name.to_ascii_lowercase().starts_with("gb studio")).and_then(|e| {
        let exe = program(&e, |f| f == "gb studio.exe" || f == "gb-studio.exe")?;
        Some((e.version.clone(), exe))
    })
}
