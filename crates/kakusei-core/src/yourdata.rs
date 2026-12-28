//! "Your data": everything Kakusei keeps on this PC, how big it is, and a
//! way to delete all of it. Kakusei has no account and no server, so this
//! folder (plus the window's own storage, which the UI clears) is all there is.
//!
//! Deleting checks first: family controls must be off (their rules live in an
//! administrator-only folder and would otherwise outlive the data that
//! explains them), and the person is told what can't be undone afterwards.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::changes::data_dir;

/// The words the person types to confirm. Checked here too, not just in the UI.
pub const CONFIRM_WORD: &str = "DELETE";

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DataGroup {
    pub id: String,
    pub label: String,
    pub about: String,
    pub bytes: u64,
    pub files: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YourData {
    /// The folder, for "Open the folder". Shown only on this PC.
    pub folder: String,
    pub total_bytes: u64,
    pub total_files: u64,
    /// Biggest first; empty groups are left out.
    pub groups: Vec<DataGroup>,
    /// Family controls are on: delete is blocked until they're turned off.
    pub family_on: bool,
    /// Changes to Windows settings that can still be undone.
    pub undoable_changes: u32,
    /// Files from Clean up still waiting in the holding folder.
    pub held_files: u64,
    pub held_bytes: u64,
    /// This PC checks in to My devices.
    pub device_tracked: bool,
    /// A Journal exists (encrypted).
    pub journal: bool,
    /// The LagLens-era folder is still around and is deleted too.
    pub legacy_folder: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Deleted {
    pub bytes: u64,
    pub files: u64,
    /// Things that couldn't be removed (a file in use), in plain words.
    pub left: Vec<String>,
}

/// What each top-level name in the data folder is, in words people use.
/// (id, label, about, names)
const GROUPS: &[(&str, &str, &str, &[&str])] = &[
    ("journal", "Journal", "Your entries, moods and private calendar events, encrypted with your Journal password.", &["journal"]),
    ("books", "Books", "Your books, chapters, notes, versions and the Books trash.", &["books"]),
    ("calendar", "Calendar", "Your events, repeats, reminders and their backups.", &["calendar"]),
    ("games", "Games", "Retro game list, save backups, patches, creatures, cheats, the game window's settings, Roblox game link and its player-data backups.", &[
        "retro.json", "retro-patches.json", "retro-creatures.json", "retro-cheats.json", "retro-patches", "saves", "pokemon", "player", "roblox.json", "roblox-backups",
    ]),
    ("changes", "Changes and Clean up", "The list of changes Kakusei made to Windows with what's needed to undo them, and files from Clean up waiting in the holding folder.", &["changes.json", "Holding", "backups"]),
    ("looks", "Looks and music", "Themes, wallpapers and look files, your music library list (not the songs themselves) and the Spotify link.", &["looks", "music", "spotify"]),
    ("dojo", "Dojo", "Typing and mind-training scores and your own practice texts.", &["dojo"]),
    ("chess", "Chess", "Your chess game in progress and the record of games you finished.", &["chess"]),
    ("clicker", "Auto clicker", "The auto clicker's settings and your recordings of mouse and keys (encrypted so only your Windows account can read them).", &["clicker"]),
    ("life", "Life game", "The life you're playing in Kakusei Life, its graveyard of lives that ended, and your soul's legacy (worlds opened, points and perks).", &["life"]),
    ("devices", "My devices", "This PC's My devices settings. The device key is with the saved keys.", &["devices.json"]),
    ("keys", "Saved keys", "API keys, the device key and the Spotify sign-in, encrypted so only your Windows account can read them.", &["secrets"]),
    ("settings", "Settings", "Your settings, the Terms you agreed to, network check history and what Kakusei last showed you.", &["config.json", "terms.json", "window.json", "network-history.json"]),
];

fn group_of(name: &str) -> &'static str {
    GROUPS.iter().find(|g| g.3.contains(&name)).map_or("other", |g| g.0)
}

/// Bytes and files under `p` (a file or a folder). Links aren't followed.
fn measure(p: &Path) -> (u64, u64) {
    let Ok(meta) = fs::symlink_metadata(p) else { return (0, 0) };
    if meta.is_file() {
        return (meta.len(), 1);
    }
    if !meta.is_dir() {
        return (0, 0);
    }
    let mut total = (0, 0);
    if let Ok(rd) = fs::read_dir(p) {
        for e in rd.flatten() {
            let (b, f) = measure(&e.path());
            total.0 += b;
            total.1 += f;
        }
    }
    total
}

fn legacy_dir() -> Option<PathBuf> {
    if std::env::var_os("KAKUSEI_DATA_DIR").is_some() {
        return None; // tests use their own folder
    }
    dirs::data_local_dir().map(|d| d.join("LagLens")).filter(|d| d.is_dir())
}

/// Groups the data folder's contents.
pub fn groups_in(dir: &Path) -> Vec<DataGroup> {
    let mut out: Vec<DataGroup> = Vec::new();
    let Ok(rd) = fs::read_dir(dir) else { return out };
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        let (bytes, files) = measure(&e.path());
        if files == 0 {
            continue;
        }
        let id = group_of(&name);
        if let Some(g) = out.iter_mut().find(|g| g.id == id) {
            g.bytes += bytes;
            g.files += files;
            continue;
        }
        let (label, about) = GROUPS
            .iter()
            .find(|g| g.0 == id)
            .map_or(("Other", "Smaller things Kakusei keeps to work, like what was open last time."), |g| (g.1, g.2));
        out.push(DataGroup { id: id.into(), label: label.into(), about: about.into(), bytes, files });
    }
    out.sort_by(|a, b| b.bytes.cmp(&a.bytes).then(a.label.cmp(&b.label)));
    out
}

fn undoable_changes() -> u32 {
    crate::changes::list()
        .map(|l| l.iter().filter(|r| r.undo.is_some() && r.undone_at_unix.is_none() && !r.expired).count() as u32)
        .unwrap_or(0)
}

pub fn overview() -> YourData {
    let dir = data_dir();
    let groups = groups_in(&dir);
    let held = crate::holding::summary();
    YourData {
        folder: dir.to_string_lossy().into_owned(),
        total_bytes: groups.iter().map(|g| g.bytes).sum(),
        total_files: groups.iter().map(|g| g.files).sum(),
        groups,
        family_on: crate::family::load().ok().flatten().is_some(),
        undoable_changes: undoable_changes(),
        held_files: held.files,
        held_bytes: held.bytes,
        device_tracked: crate::devices::status(None).enrolled,
        journal: crate::journal::status().set_up,
        legacy_folder: legacy_dir().is_some(),
    }
}

/// Removes a folder's contents and then the folder, carrying on past files
/// that are in use. Returns (bytes, files) removed and what was left.
fn remove_all(dir: &Path, left: &mut Vec<String>) -> (u64, u64) {
    let mut done = (0, 0);
    let Ok(rd) = fs::read_dir(dir) else { return done };
    for e in rd.flatten() {
        let p = e.path();
        let (bytes, files) = measure(&p);
        let is_dir = fs::symlink_metadata(&p).map(|m| m.is_dir()).unwrap_or(false);
        let res = if is_dir { fs::remove_dir_all(&p) } else { fs::remove_file(&p) };
        match res {
            Ok(()) => {
                done.0 += bytes;
                done.1 += files;
            }
            Err(err) => {
                // A folder may be partly gone: count what went.
                let (b2, f2) = measure(&p);
                done.0 += bytes.saturating_sub(b2);
                done.1 += files.saturating_sub(f2);
                left.push(format!("{}: {err}", e.file_name().to_string_lossy()));
            }
        }
    }
    let _ = fs::remove_dir(dir);
    done
}

/// Deletes everything Kakusei keeps on this PC. `confirm` must be "DELETE".
/// Stops My devices first (its check-in file and background task), and locks
/// the Journal so nothing is open while its file goes.
pub fn delete_everything(confirm: &str) -> Result<Deleted, String> {
    if confirm.trim() != CONFIRM_WORD {
        return Err(format!("Type {CONFIRM_WORD} to confirm."));
    }
    if crate::family::load().ok().flatten().is_some() {
        return Err("Family controls are on. Turn them off in Family first (it needs the family password), then delete your data.".into());
    }
    let mut left = Vec::new();
    if crate::devices::status(None).enrolled {
        if let Err(e) = crate::devices::leave() {
            left.push(format!("My devices: {e}"));
        }
    }
    crate::journal::lock();
    let mut done = remove_all(&data_dir(), &mut left);
    if let Some(old) = legacy_dir() {
        let (b, f) = remove_all(&old, &mut left);
        done.0 += b;
        done.1 += f;
    }
    Ok(Deleted { bytes: done.0, files: done.1, left })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn write(p: &Path, bytes: usize) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, vec![b'x'; bytes]).unwrap();
    }

    #[test]
    fn groups_what_is_kept_in_plain_words() {
        let tmp = tempfile::tempdir().unwrap();
        let d = tmp.path();
        write(&d.join("journal/journal.kakusei-journal"), 500);
        write(&d.join("books/b1/book.json"), 300);
        write(&d.join("books/b1/ch1.json"), 200);
        write(&d.join("retro.json"), 40);
        write(&d.join("saves/game/1.sav"), 60);
        write(&d.join("config.json"), 10);
        write(&d.join("some-new-thing.json"), 5);
        fs::create_dir_all(d.join("calendar")).unwrap(); // empty: left out
        let g = groups_in(d);
        let ids: Vec<&str> = g.iter().map(|g| g.id.as_str()).collect();
        assert_eq!(ids, ["books", "journal", "games", "settings", "other"]);
        assert_eq!((g[0].bytes, g[0].files), (500, 2));
        assert_eq!((g[2].bytes, g[2].files), (100, 2));
        assert_eq!(g[4].label, "Other");
        assert!(g.iter().all(|g| !g.about.is_empty()));
    }

    #[test]
    fn every_known_name_belongs_to_one_group() {
        let mut seen = std::collections::HashSet::new();
        for (_, _, _, names) in GROUPS {
            for n in *names {
                assert!(seen.insert(*n), "{n} is in two groups");
            }
        }
    }

    #[test]
    fn delete_needs_the_word_then_removes_everything() {
        with_temp_data_dir(|| {
            let d = data_dir();
            write(&d.join("calendar/calendar.json"), 120);
            write(&d.join("dojo/scores.json"), 30);
            write(&d.join("secrets/ask.bin"), 50);
            let before = overview();
            assert_eq!((before.total_bytes, before.total_files), (200, 3));
            assert!(!before.family_on && !before.device_tracked && !before.journal);

            assert!(delete_everything("delete please").unwrap_err().contains("Type DELETE"));
            assert!(d.join("calendar/calendar.json").exists());

            let gone = delete_everything(" DELETE ").unwrap();
            assert_eq!((gone.bytes, gone.files), (200, 3));
            assert!(gone.left.is_empty(), "{:?}", gone.left);
            assert!(!d.exists());
            let after = overview();
            assert_eq!((after.total_bytes, after.groups.len()), (0, 0));
        });
    }
}
