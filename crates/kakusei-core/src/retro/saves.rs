//! Save backups: Kakusei keeps earlier copies of every game's save, so a
//! crash, a bad save or a mistake never costs progress.
//!
//! A copy is kept before a game starts, every 15 minutes while it plays in
//! Kakusei's window, when it closes, before Play opens another emulator,
//! before the save editor or an import changes the save, before a backup is
//! put back, and whenever the user asks. Each save keeps its newest 30
//! copies in `saves/<key>/` in Kakusei's data folder, with an `index.json`,
//! plus any the user chose to keep (those are never deleted to make room).
//! A copy is skipped when it's the same as the newest one.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::changes::{data_dir, now_unix};

/// Copies kept for each save.
pub const KEEP: usize = 30;
/// Copies of one save the user can keep for good, besides those.
pub const KEPT_MAX: usize = 50;
/// The longest name a kept copy can have.
const NAME_MAX: usize = 60;
/// Saves bigger than this aren't game saves; they're left alone.
const MAX_SAVE: u64 = 4 * 1024 * 1024;
/// How often a copy is kept while a game plays in Kakusei's window.
pub const WHILE_PLAYING_EVERY: u64 = 15 * 60;

/// Why a copy was kept.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Reason {
    BeforePlaying,
    WhilePlaying,
    AfterPlaying,
    OtherEmulator,
    BeforeChange,
    BeforeRestore,
    ByHand,
}

impl Reason {
    pub fn label(self) -> &'static str {
        match self {
            Reason::BeforePlaying => "before playing",
            Reason::WhilePlaying => "while playing",
            Reason::AfterPlaying => "after playing",
            Reason::OtherEmulator => "before playing in another emulator",
            Reason::BeforeChange => "before the save editor changed it",
            Reason::BeforeRestore => "before a backup was put back",
            Reason::ByHand => "backed up by hand",
        }
    }
}

/// One kept copy.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    pub id: String,
    /// When it was kept (Unix seconds).
    pub at: u64,
    pub size: u64,
    pub sha: String,
    pub reason: Reason,
    /// The user chose to keep it: it isn't deleted to make room for newer copies.
    #[serde(default)]
    pub kept: bool,
    /// What the user called it ("Before the Elite Four").
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

/// The copies of one save file.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct History {
    /// The save file.
    save: String,
    /// The game it belongs to (its path in the games folder).
    game: String,
    /// Oldest first.
    versions: Vec<Version>,
}

/// A save file and its copies, for the Save backups window.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveView {
    /// Names the save for restore and export.
    pub key: String,
    /// The save's file name.
    pub name: String,
    /// The game without patches, or the patches it's played with.
    pub label: String,
    /// Kakusei's window uses this save when the game opens now.
    pub current: bool,
    pub exists: bool,
    pub size: u64,
    /// When the game last wrote it (Unix seconds).
    pub modified: Option<u64>,
    /// The save's SHA-256 now, to show which copy matches it.
    pub sha: Option<String>,
    /// Newest first.
    pub versions: Vec<Version>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSaves {
    pub id: String,
    pub title: String,
    pub saves: Vec<SaveView>,
    /// Copies kept for each save.
    pub keep: usize,
}

fn root() -> PathBuf {
    data_dir().join("saves")
}

/// A save's folder name: from its path, the same whichever slashes or
/// letter case Windows was given.
fn key_of(save: &Path) -> String {
    let p = save.to_string_lossy();
    #[cfg(windows)]
    let p = p.replace('/', "\\").to_lowercase();
    Sha256::digest(p.as_bytes()).iter().take(8).map(|b| format!("{b:02x}")).collect()
}

fn sha_hex(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
}

fn valid_key(key: &str) -> bool {
    key.len() == 16 && key.bytes().all(|b| b.is_ascii_hexdigit())
}

fn load(key: &str) -> Option<History> {
    if !valid_key(key) {
        return None;
    }
    fs::read(root().join(key).join("index.json")).ok().and_then(|b| serde_json::from_slice(&b).ok())
}

fn store(key: &str, h: &History) -> Result<(), String> {
    let dir = root().join(key);
    let p = dir.join("index.json");
    let tmp = dir.join(format!("index-{}.tmp", uuid::Uuid::new_v4().simple()));
    fs::write(&tmp, serde_json::to_vec_pretty(h).unwrap_or_default()).map_err(|e| format!("Couldn't keep a copy of the save: {e}"))?;
    fs::rename(&tmp, &p).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Couldn't keep a copy of the save: {e}")
    })
}

fn copy_path(key: &str, version: &str) -> PathBuf {
    root().join(key).join(format!("{version}.sav"))
}

/// Keeps a copy of a save, unless it's missing, empty, too big or the same
/// as the newest copy. Returns the new copy.
pub(crate) fn snapshot(game: &str, save: &Path, reason: Reason) -> Result<Option<Version>, String> {
    let Ok(meta) = fs::metadata(save) else {
        return Ok(None);
    };
    if !meta.is_file() || meta.len() == 0 || meta.len() > MAX_SAVE {
        return Ok(None);
    }
    let bytes = fs::read(save).map_err(|e| format!("Couldn't read the save: {e}"))?;
    keep(game, save, &bytes, reason)
}

fn keep(game: &str, save: &Path, bytes: &[u8], reason: Reason) -> Result<Option<Version>, String> {
    let key = key_of(save);
    let mut h = load(&key).unwrap_or_else(|| History { save: save.to_string_lossy().into_owned(), ..Default::default() });
    if !game.is_empty() {
        h.game = game.to_string();
    }
    let sha = sha_hex(bytes);
    if h.versions.last().is_some_and(|v| v.sha == sha && copy_path(&key, &v.id).is_file()) {
        return Ok(None);
    }
    fs::create_dir_all(root().join(&key)).map_err(|e| format!("Couldn't keep a copy of the save: {e}"))?;
    let v = Version { id: uuid::Uuid::new_v4().simple().to_string(), at: now_unix(), size: bytes.len() as u64, sha, reason, kept: false, name: None };
    fs::write(copy_path(&key, &v.id), bytes).map_err(|e| format!("Couldn't keep a copy of the save: {e}"))?;
    h.versions.push(v.clone());
    // The oldest copies the user didn't choose to keep make room.
    while h.versions.iter().filter(|v| !v.kept).count() > KEEP {
        let Some(i) = h.versions.iter().position(|v| !v.kept) else { break };
        let old = h.versions.remove(i);
        let _ = fs::remove_file(copy_path(&key, &old.id));
    }
    store(&key, &h)?;
    Ok(Some(v))
}

/// The save files a game uses: the plain one, and the one for the patches
/// that are on (a patched game saves apart).
fn current_saves(id: &str) -> Result<(PathBuf, Vec<(PathBuf, String)>), String> {
    let root = super::load_config().library.ok_or("Choose your games folder first.")?;
    let file = super::game_file(Path::new(&root), id)?;
    let mut out = vec![(super::player::save_path(&file), "The game without patches".to_string())];
    let names: Vec<String> = super::patches::on_for(id).into_iter().map(|(n, _)| n).collect();
    if !names.is_empty() {
        out.push((super::patches::save_path(&file, &names), format!("With {}", names.join(" + "))));
    }
    Ok((file, out))
}

/// Every history kept for this game, by key.
fn histories_for(id: &str) -> Vec<(String, History)> {
    let Ok(list) = fs::read_dir(root()) else {
        return Vec::new();
    };
    let mut out: Vec<(String, History)> = list
        .flatten()
        .filter_map(|e| {
            let key = e.file_name().to_string_lossy().to_string();
            load(&key).filter(|h| h.game == id).map(|h| (key, h))
        })
        .collect();
    out.sort_by(|a, b| a.1.save.cmp(&b.1.save));
    out
}

fn file_name(p: &Path) -> String {
    p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()
}

/// The game's saves and the copies kept of each. Only reads.
pub fn list(id: &str) -> Result<GameSaves, String> {
    let (file, current) = current_saves(id)?;
    let view = |key: String, save: &Path, label: String, is_current: bool, h: Option<History>| {
        let meta = fs::metadata(save).ok().filter(|m| m.is_file());
        let mut versions = h.map(|h| h.versions).unwrap_or_default();
        versions.retain(|v| copy_path(&key, &v.id).is_file());
        versions.reverse();
        SaveView {
            name: file_name(save),
            label,
            current: is_current,
            exists: meta.is_some(),
            size: meta.as_ref().map(|m| m.len()).unwrap_or(0),
            modified: meta.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()),
            sha: fs::read(save).ok().map(|b| sha_hex(&b)),
            versions,
            key,
        }
    };
    let mut saves: Vec<SaveView> = current.iter().map(|(p, label)| view(key_of(p), p, label.clone(), true, load(&key_of(p)))).collect();
    // Saves from patches that are off now, so their copies stay reachable.
    for (key, h) in histories_for(id) {
        if saves.iter().any(|s| s.key == key) {
            continue;
        }
        let p = PathBuf::from(&h.save);
        let label = match p.file_stem().map(|s| s.to_string_lossy().to_string()) {
            Some(stem) if stem.ends_with(']') && stem.contains(" [") => format!("With {} (off now)", &stem[stem.rfind(" [").unwrap_or(0) + 2..stem.len() - 1]),
            _ => "An earlier save".to_string(),
        };
        saves.push(view(key, &p, label, false, Some(h)));
    }
    // A plain save that was never made and has no copies is just noise
    // next to the patched one.
    if saves.len() > 1 && !saves[0].exists && saves[0].versions.is_empty() {
        saves.remove(0);
    }
    Ok(GameSaves { id: id.to_string(), title: super::title_of(&file), saves, keep: KEEP })
}

/// How many copies are kept for each game (by its path in the games folder).
pub fn counts() -> std::collections::BTreeMap<String, usize> {
    let mut out = std::collections::BTreeMap::new();
    if let Ok(list) = fs::read_dir(root()) {
        for e in list.flatten() {
            let key = e.file_name().to_string_lossy().to_string();
            if let Some(h) = load(&key).filter(|h| !h.game.is_empty()) {
                *out.entry(h.game).or_insert(0) += h.versions.len();
            }
        }
    }
    out
}

/// Keeps a copy of the game's saves now.
pub fn back_up_now(id: &str) -> Result<(GameSaves, String), String> {
    let (_, current) = current_saves(id)?;
    let mut made = 0;
    let mut any = false;
    for (p, _) in &current {
        any |= p.is_file();
        made += usize::from(snapshot(id, p, Reason::ByHand)?.is_some());
    }
    let said = match (any, made) {
        (false, _) => "There's no save yet. Play the game and save in it first.".to_string(),
        (true, 0) => "Already backed up: the newest copy is the same as the save.".to_string(),
        _ => "Backed up the save.".to_string(),
    };
    Ok((list(id)?, said))
}

/// Keeps a copy of every game's save in the games folder.
pub fn back_up_all() -> Result<String, String> {
    let root = super::load_config().library.ok_or("Choose your games folder first.")?;
    let lib = super::scan_library(Path::new(&root));
    let (mut made, mut saves) = (0usize, 0usize);
    for g in &lib.games {
        let Ok((_, current)) = current_saves(&g.rel) else {
            continue;
        };
        for (p, _) in &current {
            if p.is_file() {
                saves += 1;
                made += usize::from(snapshot(&g.rel, p, Reason::ByHand).ok().flatten().is_some());
            }
        }
    }
    let already = saves - made;
    let n = |k: usize| {
        if k == 1 {
            "1 save".to_string()
        } else {
            format!("{k} saves")
        }
    };
    Ok(match (saves, made) {
        (0, _) => "No game has a save yet.".to_string(),
        (1, 0) => "The save was already backed up.".to_string(),
        (_, 0) => format!("All {saves} saves were already backed up."),
        _ if already == 0 => format!("Backed up {}.", n(made)),
        _ => format!("Backed up {}; {} already backed up.", n(made), n(already)),
    })
}

const GONE: &str = "That backup isn't there any more.";

/// A save's history and one of its copies, after checking it belongs to this game.
fn locate(id: &str, key: &str, version: &str) -> Result<(History, Version), String> {
    let h = load(key).ok_or(GONE)?;
    let (_, current) = current_saves(id)?;
    if h.game != id && !current.iter().any(|(p, _)| key_of(p) == key) {
        return Err(GONE.into());
    }
    let v = h.versions.iter().find(|v| v.id == version).cloned().ok_or(GONE)?;
    Ok((h, v))
}

/// A copy and its bytes, after checking it belongs to this game and isn't
/// damaged.
fn find(id: &str, key: &str, version: &str) -> Result<(History, Version, Vec<u8>), String> {
    let gone = || GONE.to_string();
    let (h, v) = locate(id, key, version)?;
    let bytes = fs::read(copy_path(key, &v.id)).map_err(|_| gone())?;
    if sha_hex(&bytes) != v.sha {
        return Err("That backup is damaged (it changed since it was kept), so it can't be used.".into());
    }
    Ok((h, v, bytes))
}

/// Puts a kept copy back as the save. The save it replaces is kept too,
/// and the change can be undone in Changes.
pub fn restore(id: &str, key: &str, version: &str) -> Result<(GameSaves, String), String> {
    let (h, v, bytes) = find(id, key, version)?;
    let save = PathBuf::from(&h.save);
    if let Some(why) = super::pokemon::busy(&save) {
        return Err(why);
    }
    let before = fs::read(&save).ok();
    if before.as_deref() == Some(&bytes[..]) {
        return Ok((list(id)?, "The save is already the same as that backup.".into()));
    }
    if before.is_some() {
        snapshot(id, &save, Reason::BeforeRestore)?;
    }
    let title = super::title_of(Path::new(id));
    super::pokemon::commit(
        &save,
        before.as_deref(),
        &bytes,
        format!("Put back a backup of the {title} save"),
        format!("The copy kept {}. The save it replaced was kept too, so this can be undone.", v.reason.label()),
    )?;
    Ok((list(id)?, "Put the backup back.".into()))
}

/// Keeps a copy for good (with a name, if one is given), or stops keeping
/// it. A copy that isn't kept any more goes like any other once 30 newer
/// ones are made. Changes only Kakusei's list of backups, never a save.
pub fn set_kept(id: &str, key: &str, version: &str, kept: bool, name: Option<&str>) -> Result<(GameSaves, String), String> {
    let (mut h, v) = locate(id, key, version)?;
    let name: Option<String> = name
        .map(|n| n.chars().filter(|c| !c.is_control()).take(NAME_MAX).collect::<String>().trim().to_string())
        .filter(|n| !n.is_empty());
    if kept && !v.kept && h.versions.iter().filter(|v| v.kept).count() >= KEPT_MAX {
        return Err(format!("You're keeping {KEPT_MAX} copies of this save already. Stop keeping one first."));
    }
    for x in h.versions.iter_mut().filter(|x| x.id == version) {
        x.kept = kept;
        x.name = if kept { name.clone().or_else(|| x.name.take()) } else { None };
    }
    store(key, &h)?;
    let said = match (kept, &name) {
        (true, Some(n)) => format!("Kept \"{n}\" for good: it won't be deleted to make room for newer backups."),
        (true, None) => "Kept for good: it won't be deleted to make room for newer backups.".to_string(),
        (false, _) => format!("Not kept any more: like the other backups, it goes once there are {KEEP} newer ones."),
    };
    Ok((list(id)?, said))
}

/// Copies a kept copy to a file the user picked. Only reads the backups.
pub fn export(id: &str, key: &str, version: &str, to: &str) -> Result<String, String> {
    let (h, _, bytes) = find(id, key, version)?;
    let to = Path::new(to);
    if to == Path::new(&h.save) {
        return Err("Pick a different place: to use the backup as the save, choose Put back.".into());
    }
    fs::write(to, bytes).map_err(|e| format!("Couldn't save the copy: {e}"))?;
    Ok("Saved a copy of the backup.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::{self, tests::with_temp_data_dir};

    fn library() -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("GBA")).unwrap();
        fs::write(dir.path().join("GBA/Tobu Tobu.gba"), vec![0u8; 0x200]).unwrap();
        super::super::save_config(&super::super::Config { library: Some(dir.path().to_string_lossy().into_owned()), ..Default::default() }).unwrap();
        let save = dir.path().join("GBA/Tobu Tobu.sav");
        (dir, save)
    }

    const ID: &str = "GBA/Tobu Tobu.gba";

    #[cfg(windows)]
    #[test]
    fn a_save_has_one_key_whichever_slashes_or_case() {
        assert_eq!(key_of(Path::new(r"C:\Games\GBA/Tobu Tobu.sav")), key_of(Path::new(r"c:\games\gba\TOBU TOBU.sav")));
    }

    #[test]
    fn keeps_a_copy_only_when_the_save_changed_and_only_the_newest_30() {
        with_temp_data_dir(|| {
            let (_dir, save) = library();
            assert_eq!(snapshot(ID, &save, Reason::BeforePlaying).unwrap(), None, "no save yet");
            fs::write(&save, b"one").unwrap();
            assert!(snapshot(ID, &save, Reason::BeforePlaying).unwrap().is_some());
            assert_eq!(snapshot(ID, &save, Reason::AfterPlaying).unwrap(), None, "same as the newest copy");
            for i in 0..40 {
                fs::write(&save, format!("save {i}")).unwrap();
                snapshot(ID, &save, Reason::WhilePlaying).unwrap();
            }
            let l = list(ID).unwrap();
            assert_eq!(l.title, "Tobu Tobu");
            assert_eq!(l.saves.len(), 1);
            let s = &l.saves[0];
            assert_eq!((s.name.as_str(), s.current, s.exists, s.size), ("Tobu Tobu.sav", true, true, 7));
            assert_eq!(s.versions.len(), KEEP);
            assert_eq!(fs::read(copy_path(&s.key, &s.versions[0].id)).unwrap(), b"save 39", "newest first");
            assert_eq!(s.sha.as_ref(), Some(&s.versions[0].sha), "the newest copy matches the save");
            assert_eq!(fs::read_dir(root().join(&s.key)).unwrap().count(), KEEP + 1, "older copies are deleted");
            assert_eq!(counts().get(ID), Some(&KEEP));
        });
    }

    #[test]
    fn put_back_keeps_the_replaced_save_and_undo_reverses_it() {
        with_temp_data_dir(|| {
            let (dir, save) = library();
            fs::write(&save, b"good progress").unwrap();
            let (_, said) = back_up_now(ID).unwrap();
            assert_eq!(said, "Backed up the save.");
            assert!(back_up_now(ID).unwrap().1.starts_with("Already"));
            fs::write(&save, b"broken").unwrap();

            let l = list(ID).unwrap();
            let (key, good) = (l.saves[0].key.clone(), l.saves[0].versions[0].id.clone());
            let (l, said) = restore(ID, &key, &good).unwrap();
            assert_eq!(said, "Put the backup back.");
            assert_eq!(fs::read(&save).unwrap(), b"good progress");
            // The broken save was kept before it was replaced.
            let reasons: Vec<Reason> = l.saves[0].versions.iter().map(|v| v.reason).collect();
            assert_eq!(reasons, [Reason::BeforeRestore, Reason::ByHand]);
            let rec = changes::list().unwrap()[0].clone();
            assert_eq!(rec.title, "Put back a backup of the Tobu Tobu save");
            changes::undo(&rec.id).unwrap();
            assert_eq!(fs::read(&save).unwrap(), b"broken");

            // Export writes the copy elsewhere, never over the save.
            let out = dir.path().join("copy.sav");
            export(ID, &key, &good, &out.to_string_lossy()).unwrap();
            assert_eq!(fs::read(&out).unwrap(), b"good progress");
            assert!(export(ID, &key, &good, &save.to_string_lossy()).is_err());

            // A damaged copy, another game's key or a made-up one is refused.
            fs::write(copy_path(&key, &good), b"tampered").unwrap();
            assert!(restore(ID, &key, &good).unwrap_err().contains("damaged"));
            assert!(restore(ID, "../../etc", &good).unwrap_err().contains("isn't there"));
            fs::write(dir.path().join("GBA/Other.gba"), vec![0u8; 0x200]).unwrap();
            assert!(restore("GBA/Other.gba", &key, &good).unwrap_err().contains("isn't there"));
        });
    }

    #[test]
    fn a_kept_backup_is_never_deleted_to_make_room() {
        with_temp_data_dir(|| {
            let (_dir, save) = library();
            fs::write(&save, b"before the boss").unwrap();
            snapshot(ID, &save, Reason::BeforePlaying).unwrap();
            let key = list(ID).unwrap().saves[0].key.clone();
            let first = list(ID).unwrap().saves[0].versions[0].id.clone();
            let (_, said) = set_kept(ID, &key, &first, true, Some("  Before the\u{7} boss  ")).unwrap();
            assert_eq!(said, "Kept \"Before the boss\" for good: it won't be deleted to make room for newer backups.");
            for i in 0..40 {
                fs::write(&save, format!("save {i}")).unwrap();
                snapshot(ID, &save, Reason::WhilePlaying).unwrap();
            }
            let v = list(ID).unwrap().saves[0].versions.clone();
            assert_eq!(v.len(), KEEP + 1, "30 newest, and the kept one");
            let kept = v.last().unwrap();
            assert_eq!((kept.id.as_str(), kept.kept, kept.name.as_deref()), (first.as_str(), true, Some("Before the boss")));
            assert_eq!(fs::read(copy_path(&key, &first)).unwrap(), b"before the boss");
            // Keeping it again without a name keeps the name; another game can't touch it.
            set_kept(ID, &key, &first, true, None).unwrap();
            assert_eq!(list(ID).unwrap().saves[0].versions.last().unwrap().name.as_deref(), Some("Before the boss"));
            fs::write(_dir.path().join("GBA/Other.gba"), vec![0u8; 0x200]).unwrap();
            assert_eq!(set_kept("GBA/Other.gba", &key, &first, false, None).unwrap_err(), GONE);
            // Not kept any more: it stays until the next copy makes room.
            let (l, said) = set_kept(ID, &key, &first, false, None).unwrap();
            assert!(said.starts_with("Not kept any more"));
            assert_eq!(l.saves[0].versions.len(), KEEP + 1);
            assert_eq!(l.saves[0].versions.last().unwrap().name, None);
            fs::write(&save, b"newer").unwrap();
            snapshot(ID, &save, Reason::WhilePlaying).unwrap();
            let v = list(ID).unwrap().saves[0].versions.clone();
            assert_eq!(v.len(), KEEP);
            assert!(!v.iter().any(|x| x.id == first));
            assert!(!copy_path(&key, &first).exists());
        });
    }

    #[test]
    fn back_up_all_reports_what_it_did() {
        with_temp_data_dir(|| {
            let (_dir, save) = library();
            assert_eq!(back_up_all().unwrap(), "No game has a save yet.");
            fs::write(&save, b"x").unwrap();
            assert_eq!(back_up_all().unwrap(), "Backed up 1 save.");
            assert_eq!(back_up_all().unwrap(), "The save was already backed up.");
            fs::write(&save, b"y").unwrap();
            fs::write(save.with_file_name("Second.gba"), vec![0u8; 0x200]).unwrap();
            fs::write(save.with_file_name("Second.sav"), b"z").unwrap();
            assert_eq!(back_up_all().unwrap(), "Backed up 2 saves.");
            fs::write(&save, b"w").unwrap();
            assert_eq!(back_up_all().unwrap(), "Backed up 1 save; 1 save already backed up.");
        });
    }
}
