//! The change log: every change Kakusei makes is recorded here with enough
//! information to put it back exactly as it was.
//!
//! Stored as JSON in the user's local app data folder
//! (%LOCALAPPDATA%\Kakusei\changes.json on Windows). The UI only ever refers
//! to records by id; what to restore always comes from this file.
//!
//! Before v0.2.1 the app was called LagLens and kept this file in
//! %LOCALAPPDATA%\LagLens; it is moved over the first time it's needed.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::platform::{self, DisplayMode, RawRegValue};

/// Serialises every read-modify-write of the log file.
static LOG_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeRecord {
    pub id: String,
    /// Past tense, e.g. "Turned on Game Mode".
    pub title: String,
    pub detail: Option<String>,
    pub applied_at_unix: u64,
    /// How to undo it. `None` when it can't be (a cleanup that deleted
    /// files straight away).
    pub undo: Option<UndoData>,
    pub undone_at_unix: Option<u64>,
    /// Undo only works until then (cleanups: when the kept copies are deleted).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undo_until_unix: Option<u64>,
    /// Set by `list` when undo isn't possible any more (the kept copies are gone).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub expired: bool,
}

impl ChangeRecord {
    pub fn new(title: impl Into<String>, detail: Option<String>, undo: Option<UndoData>) -> Self {
        ChangeRecord {
            id: String::new(), // assigned when logged
            title: title.into(),
            detail,
            applied_at_unix: now_unix(),
            undo,
            undone_at_unix: None,
            undo_until_unix: None,
            expired: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum UndoData {
    /// A value under HKEY_CURRENT_USER. `previous: None` = it didn't exist.
    #[serde(rename_all = "camelCase")]
    HkcuValue { path: String, name: String, previous: Option<RawRegValue> },
    #[serde(rename_all = "camelCase")]
    PowerScheme { guid: String },
    #[serde(rename_all = "camelCase")]
    PowerMode { guid: String },
    #[serde(rename_all = "camelCase")]
    DisplayMode { device: String, width: u32, height: u32, hz: u32 },
    /// A player's ban in a Roblox game, as it was before.
    #[serde(rename_all = "camelCase")]
    RobloxRestriction { universe_id: u64, user_id: u64, restriction: crate::roblox::Restriction },
    /// A Roblox data store entry's value before it was edited, and the etag
    /// Kakusei's save left it with (so undo can tell if anything saved it since).
    #[serde(rename_all = "camelCase")]
    RobloxEntry {
        universe_id: u64,
        data_store: String,
        entry: String,
        previous: serde_json::Value,
        #[serde(default)]
        etag: Option<String>,
    },
    /// Kakusei library files written into a Rojo project, and where the
    /// files they replaced were backed up.
    #[serde(rename_all = "camelCase")]
    RobloxLibrary { written: Vec<String>, backup_dir: Option<String> },
    /// Cleaned-up files waiting in the holding area (see `holding`).
    #[serde(rename_all = "camelCase")]
    CleanupHolding { batch: String },
    /// Apps Kakusei closed to free RAM: undo opens them again.
    #[serde(rename_all = "camelCase")]
    ReopenApp { app: String, exe: String },
    /// A Windows setting changed through SystemParametersInfo, as it was before.
    #[serde(rename_all = "camelCase")]
    SystemSetting { setting: platform::SystemSetting, previous: Vec<i32> },
    /// One of Windows' own VPN connections, and whether it was connected before.
    #[serde(rename_all = "camelCase")]
    VpnConnection { name: String, connected: bool },
    /// Values Kakusei changed in a game's own settings file, as they were before.
    #[serde(rename_all = "camelCase")]
    GameSettings { game: crate::games::Game, values: Vec<crate::games::GameValue> },
    /// A game save Kakusei changed (the Pokémon editor): where the copy from
    /// before is (`None`: there was no save), and a hash of what Kakusei
    /// wrote, so undo can tell if the game has saved since.
    #[serde(rename_all = "camelCase")]
    GameSave { save: String, backup: Option<String>, after_sha: String },
    /// An admin turned on the built-in emulator; undo turns it off.
    BuiltinEmulator,
}

impl UndoData {
    /// Puts the machine back the way it was before the change.
    fn restore(&self) -> Result<(), String> {
        match self {
            UndoData::HkcuValue { path, name, previous } => {
                match previous {
                    Some(v) => platform::hkcu_write(path, name, v)?,
                    None => platform::hkcu_delete(path, name)?,
                }
                if path == crate::fixes::PERSONALIZE_KEY {
                    platform::notify_setting_change("ImmersiveColorSet");
                }
                Ok(())
            }
            UndoData::PowerScheme { guid } => platform::set_power_scheme(guid),
            UndoData::PowerMode { guid } => platform::set_power_mode(guid),
            UndoData::DisplayMode { device, width, height, hz } => platform::set_display_mode(
                device,
                DisplayMode { width: *width, height: *height, hz: *hz },
            ),
            UndoData::RobloxRestriction { universe_id, user_id, restriction } => {
                crate::roblox::restore_restriction(*universe_id, *user_id, restriction)
            }
            UndoData::RobloxEntry { universe_id, data_store, entry, previous, etag } => {
                crate::roblox::restore_entry(*universe_id, data_store, entry, previous, etag.as_deref())
            }
            UndoData::RobloxLibrary { written, backup_dir } => crate::roblox::library::undo_install(written, backup_dir.as_deref()),
            UndoData::CleanupHolding { batch } => crate::holding::restore(batch).map(|_| ()),
            UndoData::ReopenApp { app, exe } => crate::apps::reopen(app, exe),
            UndoData::SystemSetting { setting, previous } => platform::set_system_setting(*setting, previous),
            UndoData::VpnConnection { name, connected } => crate::network::vpn::restore(name, *connected),
            UndoData::GameSettings { game, values } => crate::games::restore(*game, values),
            UndoData::GameSave { save, backup, after_sha } => crate::retro::pokemon::restore(save, backup.as_deref(), after_sha),
            UndoData::BuiltinEmulator => crate::retro::builtin::undo_on(),
        }
    }

    /// False once undo has become impossible on its own (not by being used).
    fn still_possible(&self) -> bool {
        match self {
            UndoData::CleanupHolding { batch } => crate::holding::exists(batch),
            UndoData::GameSave { backup, .. } => crate::retro::pokemon::backup_exists(backup.as_deref()),
            _ => true,
        }
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct LogFile {
    version: u32,
    next_id: u64,
    records: Vec<ChangeRecord>,
}

pub fn now_unix() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Where Kakusei keeps its data. `KAKUSEI_DATA_DIR` overrides it (tests).
pub fn data_dir() -> PathBuf {
    if let Some(d) = std::env::var_os("KAKUSEI_DATA_DIR") {
        return PathBuf::from(d);
    }
    dirs::data_local_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("Kakusei")
}

fn log_path() -> PathBuf {
    data_dir().join("changes.json")
}

/// Moves a LagLens-era change log to the new location, so changes made
/// before the rename can still be undone. Does nothing once moved.
fn adopt_legacy_log() {
    if std::env::var_os("KAKUSEI_DATA_DIR").is_some() {
        return; // tests use their own folder
    }
    if let Some(local) = dirs::data_local_dir() {
        // Best effort: if it fails, the old file stays where it was.
        let _ = move_log(&local.join("LagLens").join("changes.json"), &log_path());
    }
}

/// Copies `old` to `new` (only if `new` doesn't exist yet), then removes
/// `old` and its folder if that's now empty. Returns whether it moved.
fn move_log(old: &Path, new: &Path) -> std::io::Result<bool> {
    if new.exists() || !old.is_file() {
        return Ok(false);
    }
    std::fs::create_dir_all(new.parent().expect("log path has a parent"))?;
    let tmp = new.with_extension("json.tmp");
    std::fs::copy(old, &tmp)?;
    std::fs::rename(&tmp, new)?;
    std::fs::remove_file(old)?;
    if let Some(dir) = old.parent() {
        let _ = std::fs::remove_dir(dir); // only succeeds when empty
    }
    Ok(true)
}

fn load() -> Result<LogFile, String> {
    adopt_legacy_log();
    match std::fs::read_to_string(log_path()) {
        Ok(text) => serde_json::from_str(&text)
            .map_err(|e| format!("The change history file is damaged ({e}).")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(LogFile { version: 1, ..Default::default() }),
        Err(e) => Err(format!("Couldn't read the change history: {e}")),
    }
}

fn save(log: &LogFile) -> Result<(), String> {
    let path = log_path();
    let dir = path.parent().expect("log path has a parent");
    std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    // Write-then-rename so a crash never leaves a half-written history.
    let tmp = path.with_extension("json.tmp");
    let text = serde_json::to_string_pretty(log).expect("log serialises");
    std::fs::write(&tmp, text).map_err(|e| format!("Couldn't save the change history: {e}"))?;
    std::fs::rename(&tmp, &path).map_err(|e| format!("Couldn't save the change history: {e}"))
}

/// Newest first.
pub fn list() -> Result<Vec<ChangeRecord>, String> {
    let _g = LOG_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let mut records = load()?.records;
    records.reverse();
    for r in &mut records {
        r.expired = r.undone_at_unix.is_none() && r.undo.as_ref().is_some_and(|u| !u.still_possible());
    }
    Ok(records)
}

/// Adds already-applied changes to the log. If the log can't be saved, the
/// changes are rolled back so nothing is left that can't be undone.
pub fn record(mut new: Vec<ChangeRecord>) -> Result<Vec<ChangeRecord>, String> {
    let _g = LOG_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let saved = load().and_then(|mut log| {
        for r in &mut new {
            log.next_id += 1;
            r.id = format!("c{}", log.next_id);
            log.records.push(r.clone());
        }
        save(&log)
    });
    if let Err(e) = saved {
        for r in new.iter().rev() {
            if let Some(u) = &r.undo {
                let _ = u.restore();
            }
        }
        return Err(format!("{e} The change was reverted."));
    }
    Ok(new)
}

pub fn undo(id: &str) -> Result<ChangeRecord, String> {
    let _g = LOG_LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let mut log = load()?;
    let rec = log
        .records
        .iter_mut()
        .find(|r| r.id == id)
        .ok_or("That change isn't in the history any more.")?;
    if rec.undone_at_unix.is_some() {
        return Err("That change was already undone.".into());
    }
    let undo = rec.undo.clone().ok_or("This cleanup deleted the files straight away, so it can't be undone.")?;
    undo.restore()?;
    rec.undone_at_unix = Some(now_unix());
    let out = rec.clone();
    save(&log)?;
    Ok(out)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// Tests share the process env; serialise the ones that set KAKUSEI_DATA_DIR.
    pub(crate) static ENV_LOCK: Mutex<()> = Mutex::new(());

    pub(crate) fn with_temp_data_dir<T>(f: impl FnOnce() -> T) -> T {
        let _g = ENV_LOCK.lock().unwrap_or_else(|p| p.into_inner());
        let dir = tempfile::tempdir().unwrap();
        std::env::set_var("KAKUSEI_DATA_DIR", dir.path());
        let out = f();
        std::env::remove_var("KAKUSEI_DATA_DIR");
        out
    }

    #[test]
    fn moves_the_laglens_log_once_and_never_overwrites() {
        let tmp = tempfile::tempdir().unwrap();
        let old_dir = tmp.path().join("LagLens");
        let old = old_dir.join("changes.json");
        let new = tmp.path().join("Kakusei").join("changes.json");
        std::fs::create_dir_all(&old_dir).unwrap();
        std::fs::write(&old, "old history").unwrap();

        assert!(move_log(&old, &new).unwrap());
        assert_eq!(std::fs::read_to_string(&new).unwrap(), "old history");
        assert!(!old_dir.exists(), "the emptied LagLens folder is removed");
        assert!(!move_log(&old, &new).unwrap(), "nothing left to move");

        // An existing new log always wins.
        std::fs::create_dir_all(&old_dir).unwrap();
        std::fs::write(&old, "stale").unwrap();
        std::fs::write(old_dir.join("other.txt"), "x").unwrap();
        assert!(!move_log(&old, &new).unwrap());
        assert_eq!(std::fs::read_to_string(&new).unwrap(), "old history");
        assert!(old.exists(), "not touched when it wasn't moved");
    }

    #[test]
    fn records_get_ids_and_list_newest_first() {
        with_temp_data_dir(|| {
            let a = record(vec![ChangeRecord::new("First", None, None)]).unwrap();
            let b = record(vec![ChangeRecord::new("Second", None, None)]).unwrap();
            assert_eq!(a[0].id, "c1");
            assert_eq!(b[0].id, "c2");
            let all = list().unwrap();
            assert_eq!(all.iter().map(|r| r.title.as_str()).collect::<Vec<_>>(), ["Second", "First"]);
        });
    }

    #[test]
    fn cleanups_cannot_be_undone() {
        with_temp_data_dir(|| {
            let r = record(vec![ChangeRecord::new("Cleaned up", None, None)]).unwrap();
            assert!(undo(&r[0].id).unwrap_err().contains("can't be undone"));
            assert!(undo("nope").is_err());
        });
    }

    #[test]
    fn a_cleanup_whose_copies_are_gone_shows_as_expired() {
        with_temp_data_dir(|| {
            let mut rec = ChangeRecord::new("Cleaned up 1 GB", None, Some(UndoData::CleanupHolding { batch: "b1-0".into() }));
            rec.undo_until_unix = Some(1);
            record(vec![rec]).unwrap();
            let listed = &list().unwrap()[0];
            assert!(listed.expired);
            assert_eq!(listed.undo_until_unix, Some(1));
            assert!(undo(&listed.id).unwrap_err().contains("can't be undone any more"));
            // Old history files (without the new fields) still load.
            let old: ChangeRecord = serde_json::from_str(
                r#"{"id":"c1","title":"t","detail":null,"appliedAtUnix":1,"undo":null,"undoneAtUnix":null}"#,
            )
            .unwrap();
            assert!(!old.expired && old.undo_until_unix.is_none());
        });
    }

    #[test]
    fn undo_data_round_trips_through_json() {
        let u = UndoData::HkcuValue {
            path: r"Software\Microsoft\GameBar".into(),
            name: "AutoGameModeEnabled".into(),
            previous: Some(RawRegValue::dword(0)),
        };
        let json = serde_json::to_string(&u).unwrap();
        assert!(json.contains("\"type\":\"hkcuValue\""), "{json}");
        assert_eq!(serde_json::from_str::<UndoData>(&json).unwrap(), u);
    }
}
