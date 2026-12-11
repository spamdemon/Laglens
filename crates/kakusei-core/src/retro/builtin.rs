//! Kakusei's built-in emulator: mGBA's libretro core, built from mGBA's
//! official source at a pinned release (`scripts/build-mgba-core.sh`) and
//! embedded in the app. It plays Game Boy, Game Boy Color and Game Boy
//! Advance games in Kakusei's window without RetroArch.
//!
//! - Off until an admin turns it on with the admin password, confirming that
//!   the games played are their own (copied from their cartridges) or free
//!   homebrew. Turning it on is logged and can be undone; turning it off is
//!   logged too, and only an admin can turn it on again.
//! - mGBA is © Jeffrey Pfau and others, under the Mozilla Public License 2.0.
//!   Its license, and those of the two libraries inside it, are in
//!   THIRD-PARTY-NOTICES.md, with where the source is.
//! - Kakusei still includes and downloads no games, BIOS files or other
//!   emulators. mGBA doesn't need a BIOS: it has its own replacement.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};

use super::{load_config, player, save_config, Config, System};
use crate::changes::{self, data_dir, ChangeRecord, UndoData};

/// The mGBA release Kakusei builds in. Keep in step with MGBA_TAG in
/// scripts/build-mgba-core.sh (a test checks).
pub const MGBA_VERSION: &str = "0.10.5";
/// Where its source is, for the license notices.
pub const MGBA_SOURCE: &str = "https://github.com/mgba-emu/mgba/tree/0.10.5";
/// The systems it plays.
pub const SYSTEMS: [System; 3] = [System::GameBoy, System::GameBoyColor, System::GameBoyAdvance];

static CORE: OnceLock<&'static [u8]> = OnceLock::new();

/// The app hands over the core built into it, once at start-up. Builds
/// without one (developer builds) pass nothing.
pub fn provide(core: &'static [u8]) {
    if !core.is_empty() {
        let _ = CORE.set(core);
    }
}

/// This copy of Kakusei has the built-in emulator in it.
pub fn available() -> bool {
    CORE.get().is_some()
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinStatus {
    /// This copy of Kakusei has the core in it.
    pub available: bool,
    /// An admin turned it on.
    pub on: bool,
    /// When (Unix seconds).
    pub on_since: Option<u64>,
    pub version: String,
    /// The systems it plays.
    pub systems: Vec<String>,
}

pub fn status() -> BuiltinStatus {
    status_of(&load_config())
}

pub(crate) fn status_of(c: &Config) -> BuiltinStatus {
    BuiltinStatus {
        available: available(),
        on: available() && c.builtin_on_since.is_some(),
        on_since: c.builtin_on_since,
        version: MGBA_VERSION.to_string(),
        systems: SYSTEMS.iter().map(|s| s.name().to_string()).collect(),
    }
}

/// Turns the built-in emulator on or off. Needs the admin password. Turning
/// it on also needs the admin to confirm the games played are their own.
pub fn set(password: &str, on: bool, own_games: bool) -> Result<BuiltinStatus, String> {
    crate::family::check_admin(password)?;
    set_checked(on, own_games)
}

fn set_checked(on: bool, own_games: bool) -> Result<BuiltinStatus, String> {
    if on && !available() {
        return Err("This copy of Kakusei was built without the built-in emulator. Get Kakusei from its releases page to have it.".into());
    }
    if on && !own_games {
        return Err("Confirm that the games played here are your own (copied from your cartridges) or free homebrew first.".into());
    }
    let mut c = load_config();
    if c.builtin_on_since.is_some() == on {
        return Ok(status_of(&c));
    }
    c.builtin_on_since = on.then(changes::now_unix);
    save_config(&c)?;
    let rec = if on {
        ChangeRecord::new(
            "Turned on the built-in emulator",
            Some(format!(
                "mGBA {MGBA_VERSION} now plays Game Boy, Game Boy Color and Game Boy Advance games in Kakusei's window. An admin confirmed the games played are their own or free homebrew."
            )),
            Some(UndoData::BuiltinEmulator),
        )
    } else {
        // Not undoable: turning it back on needs the admin password.
        ChangeRecord::new("Turned off the built-in emulator", Some("Only an admin can turn it on again.".into()), None)
    };
    changes::record(vec![rec])?;
    Ok(status_of(&c))
}

/// What to add to a "needs a core" message for a system the built-in
/// emulator plays, while it's off.
pub(crate) fn hint(system: System) -> &'static str {
    if available() && SYSTEMS.contains(&system) && load_config().builtin_on_since.is_none() {
        " Or an admin can turn on Kakusei's built-in emulator."
    } else {
        ""
    }
}

/// Undo of turning it on: turns it off (safe without the password).
pub(crate) fn undo_on() -> Result<(), String> {
    let mut c = load_config();
    c.builtin_on_since = None;
    save_config(&c)
}

/// The built-in core's file, when it's on: unpacked into Kakusei's data
/// folder the first time it's needed (and again after an update changes it).
pub(crate) fn core_file(c: &Config) -> Option<PathBuf> {
    c.builtin_on_since?;
    let bytes = *CORE.get()?;
    let path = data_dir().join("player").join("builtin").join(format!("mgba{}", player::CORE_SUFFIX));
    static READY: Mutex<Option<PathBuf>> = Mutex::new(None);
    let mut ready = READY.lock().unwrap_or_else(|e| e.into_inner());
    if ready.as_deref() == Some(path.as_path()) && path.is_file() {
        return Some(path);
    }
    if unpack(&path, bytes).is_ok() {
        *ready = Some(path.clone());
        return Some(path);
    }
    // Couldn't replace it (a game is open with the old one): use the old one.
    path.is_file().then_some(path)
}

fn unpack(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if fs::read(path).is_ok_and(|have| have == bytes) {
        return Ok(());
    }
    if let Some(d) = path.parent() {
        fs::create_dir_all(d)?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path).inspect_err(|_| {
        let _ = fs::remove_file(&tmp);
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    #[test]
    fn the_version_matches_the_build_script() {
        let script = include_str!("../../../../scripts/build-mgba-core.sh");
        assert!(script.contains(&format!("MGBA_TAG={MGBA_VERSION}\n")), "MGBA_TAG in build-mgba-core.sh");
        assert!(MGBA_SOURCE.ends_with(MGBA_VERSION));
    }

    #[test]
    fn off_until_an_admin_turns_it_on_and_undo_turns_it_off() {
        with_temp_data_dir(|| {
            provide(b"stand-in core");
            let s = status();
            assert!(s.available && !s.on);
            assert_eq!(s.systems, ["Game Boy", "Game Boy Color", "Game Boy Advance"]);
            assert!(core_file(&load_config()).is_none(), "off: no core file");

            let e = set_checked(true, false).unwrap_err();
            assert!(e.contains("your own"), "{e}");
            assert!(!status().on);

            let s = set_checked(true, true).unwrap();
            assert!(s.on && s.on_since.is_some());
            let file = core_file(&load_config()).unwrap();
            assert_eq!(fs::read(&file).unwrap(), b"stand-in core");
            assert!(file.starts_with(data_dir()));
            // A core file Kakusei finds for its window.
            assert_eq!(player::core_name(&file), "mgba");

            let log = changes::list().unwrap();
            assert_eq!(log[0].title, "Turned on the built-in emulator");
            changes::undo(&log[0].id).unwrap();
            assert!(!status().on, "undo turned it off");

            set_checked(true, true).unwrap();
            set_checked(false, false).unwrap();
            let log = changes::list().unwrap();
            assert_eq!(log[0].title, "Turned off the built-in emulator");
            assert!(log[0].undo.is_none(), "only an admin turns it back on");
        });
    }

    #[test]
    fn a_changed_core_is_unpacked_again() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("cores").join("mgba_libretro.dll");
        unpack(&p, b"one").unwrap();
        unpack(&p, b"one").unwrap();
        unpack(&p, b"two").unwrap();
        assert_eq!(fs::read(&p).unwrap(), b"two");
        assert!(!p.with_extension("tmp").exists());
    }
}
