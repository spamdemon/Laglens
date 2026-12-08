//! The Kakusei Luau library: the files that link a game to Kakusei (and
//! SafeData and RemoteGuard for the game's own code), built into the app and
//! installed into the game's Rojo project.
//!
//! Installing only ever writes inside a `Kakusei` folder next to the game's
//! server and client scripts. Every file it writes starts with a marker line
//! carrying a hash of its contents, so Kakusei can tell its own files from
//! yours, see which ones you edited, and never overwrite a file it didn't
//! write. Config.luau is yours: it's written once and never replaced.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::changes::{data_dir, now_unix};

/// The folder the library lives in, inside the server and client folders.
pub const FOLDER: &str = "Kakusei";
const MARK: &str = "-- Kakusei library ";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    Server,
    Client,
}

pub struct LibFile {
    pub side: Side,
    /// File name, e.g. "SafeData.luau".
    pub name: &'static str,
    pub about: &'static str,
    /// Written once, then left to the game's owner.
    pub yours: bool,
    pub text: &'static str,
}

macro_rules! lib {
    ($side:ident, $dir:literal, $name:literal, $yours:literal, $about:literal) => {
        LibFile {
            side: Side::$side,
            name: $name,
            about: $about,
            yours: $yours,
            text: include_str!(concat!("../../roblox-lib/", $dir, "/", $name)),
        }
    };
}

pub const FILES: &[LibFile] = &[
    lib!(Server, "server", "Start.server.luau", false, "Starts the library on each server."),
    lib!(Server, "server", "Config.luau", true, "Your settings: admins, what's turned on. Kakusei never replaces it."),
    lib!(Server, "server", "Admins.luau", false, "Who counts as an admin, decided on the server."),
    lib!(Server, "server", "Remotes.luau", false, "The remotes the library uses, made by the server."),
    lib!(Server, "server", "Link.luau", false, "Announcements and kicks sent from the Kakusei app to live servers."),
    lib!(Server, "server", "ServerStats.luau", false, "Reports each live server's players, frame rate and ping to the app."),
    lib!(Server, "server", "AdminCommands.luau", false, "In-game admin commands like ;kick, ;ban and ;announce."),
    lib!(Server, "server", "SafeData.luau", false, "Player data with session locking, retries and migrations, for your own code."),
    lib!(Server, "server", "RemoteGuard.luau", false, "Checked, rate-limited remotes for your own code."),
    lib!(Client, "client", "Start.client.luau", false, "Starts the library for each player."),
    lib!(Client, "client", "Announcement.luau", false, "Shows announcements and admin notices on screen."),
    lib!(Client, "client", "PerfTips.luau", false, "Measures frame rate and offers Smooth mode to lagging players."),
];

// ---------------------------------------------------------------- info for the UI

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub side: Side,
    pub name: String,
    pub about: String,
    pub lines: usize,
    pub yours: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryInfo {
    pub version: String,
    pub files: Vec<FileInfo>,
}

pub fn info() -> LibraryInfo {
    LibraryInfo {
        version: crate::VERSION.to_string(),
        files: FILES
            .iter()
            .map(|f| FileInfo { side: f.side, name: f.name.into(), about: f.about.into(), lines: f.text.lines().count(), yours: f.yours })
            .collect(),
    }
}

/// A library file's code, to read or copy in the app.
pub fn source(side: Side, name: &str) -> Option<&'static str> {
    FILES.iter().find(|f| f.side == side && f.name == name).map(|f| f.text)
}

// ---------------------------------------------------------------- markers

fn normalize(text: &str) -> String {
    text.replace("\r\n", "\n")
}

fn short_hash(body: &str) -> String {
    let d = Sha256::digest(normalize(body).as_bytes());
    d.iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// The file as written: its first line (`--!strict`), the marker, the rest.
pub(crate) fn with_marker(text: &str, yours: bool) -> String {
    let text = normalize(text);
    let (first, rest) = text.split_once('\n').unwrap_or((text.as_str(), ""));
    let body = format!("{first}\n{rest}");
    let what = if yours { "settings: yours to edit, never replaced" } else { "managed by the Kakusei app: updates replace this file" };
    format!("{first}\n{MARK}{} · {what} · #{}\n{rest}", crate::VERSION, short_hash(&body))
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Marker {
    pub version: String,
    /// The hash of the text as Kakusei wrote it.
    pub hash: String,
    /// The text no longer matches the hash in its marker.
    pub edited: bool,
}

/// Kakusei wrote this file from this build's copy of `f` (edited or not).
/// Your own files (Config) always count as current: they're never replaced.
fn is_current(f: &LibFile, m: &Marker) -> bool {
    f.yours || m.hash == short_hash(f.text)
}

/// Reads the marker of a file Kakusei wrote; None for anyone else's file.
pub(crate) fn marker(text: &str) -> Option<Marker> {
    let text = normalize(text);
    let mut lines = text.splitn(3, '\n');
    let first = lines.next()?;
    let mark = lines.next()?.strip_prefix(MARK)?;
    let rest = lines.next().unwrap_or("");
    let version = mark.split(' ').next()?.to_string();
    let hash = mark.rsplit_once(" · #")?.1.trim().to_string();
    let edited = hash != short_hash(&format!("{first}\n{rest}"));
    Some(Marker { version, hash, edited })
}

// ---------------------------------------------------------------- Rojo projects

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Installed {
    pub version: String,
    pub up_to_date: bool,
    pub files: usize,
    /// Library files you changed (an update backs them up first).
    pub edited: Vec<String>,
    pub missing: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RojoProject {
    pub project_file: String,
    pub name: String,
    /// Folder Rojo puts in ServerScriptService.
    pub server_dir: Option<String>,
    /// Folder Rojo puts in StarterPlayerScripts.
    pub client_dir: Option<String>,
    pub installed: Option<Installed>,
    pub notes: Vec<String>,
}

/// The project file for a path: the file itself, or default.project.json in
/// a folder.
fn project_file(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path.trim().trim_matches('"'));
    if p.is_dir() {
        let d = p.join("default.project.json");
        if d.is_file() {
            return Ok(d);
        }
        let any = fs::read_dir(&p)
            .ok()
            .and_then(|it| it.flatten().map(|e| e.path()).find(|f| f.to_string_lossy().ends_with(".project.json")));
        return any.ok_or_else(|| format!("There's no Rojo project file (default.project.json) in {}.", p.display()));
    }
    if p.is_file() && p.to_string_lossy().ends_with(".project.json") {
        return Ok(p);
    }
    Err("Pick your game's Rojo project: the folder with default.project.json in it, or the file itself.".into())
}

/// A `$path` value (a string, or Rojo's `{ "optional": ... }`).
fn path_of(node: &Value) -> Option<&str> {
    match node.get("$path")? {
        Value::String(s) => Some(s),
        other => other.get("optional")?.as_str(),
    }
}

/// The folder mapped into `service` (directly, or by its first child with a
/// folder `$path`; one called Server/Client/Scripts wins).
fn mapped_dir(root: &Path, service: &Value, preferred: &[&str]) -> Option<PathBuf> {
    let dir = |rel: &str| Some(root.join(rel)).filter(|d| d.is_dir());
    if let Some(p) = path_of(service) {
        return dir(p);
    }
    let children: Vec<(&String, &Value)> = service.as_object()?.iter().filter(|(k, v)| !k.starts_with('$') && v.is_object()).collect();
    let pick = children
        .iter()
        .filter(|(k, _)| preferred.iter().any(|p| k.eq_ignore_ascii_case(p)))
        .chain(children.iter())
        .find_map(|(_, v)| path_of(v).and_then(dir));
    pick
}

pub fn inspect(path: &str) -> Result<RojoProject, String> {
    let file = project_file(path)?;
    let text = fs::read_to_string(&file).map_err(|e| format!("Couldn't read {}: {e}", file.display()))?;
    let json: Value = serde_json::from_str(&text).map_err(|e| format!("{} isn't valid JSON ({e}).", file.display()))?;
    let root = file.parent().unwrap_or(Path::new(".")).to_path_buf();
    let tree = json.get("tree").ok_or("That project file has no \"tree\"; is it a Rojo project?")?;
    let server = tree.get("ServerScriptService").and_then(|s| mapped_dir(&root, s, &["Server", "Scripts", "Main"]));
    let client = tree
        .get("StarterPlayer")
        .and_then(|s| s.get("StarterPlayerScripts"))
        .and_then(|s| mapped_dir(&root, s, &["Client", "Scripts", "Main"]));

    let mut notes = Vec::new();
    if server.is_none() {
        notes.push("This project doesn't put a folder in ServerScriptService. Add one (like \"Server\": { \"$path\": \"src/server\" }) so the library has somewhere to go.".into());
    }
    if client.is_none() {
        notes.push("This project doesn't put a folder in StarterPlayer › StarterPlayerScripts, so announcements and Smooth mode (the player side) can't be installed.".into());
    }

    let mut found = 0;
    let mut version = None;
    let mut edited = Vec::new();
    let mut missing = Vec::new();
    let mut outdated = false;
    for f in FILES {
        let Some(dir) = (match f.side {
            Side::Server => server.as_ref(),
            Side::Client => client.as_ref(),
        }) else {
            continue;
        };
        match fs::read_to_string(dir.join(FOLDER).join(f.name)).ok().as_deref().and_then(marker) {
            Some(m) => {
                found += 1;
                if !f.yours {
                    outdated |= !is_current(f, &m);
                    if m.edited {
                        edited.push(f.name.to_string());
                    }
                    if f.name == "Start.server.luau" || version.is_none() {
                        version = Some(m.version);
                    }
                }
            }
            None => missing.push(f.name.to_string()),
        }
    }
    let installed = (found > 0).then(|| {
        let version = version.unwrap_or_default();
        // Up to date means the same Luau as this build, whichever app version wrote it.
        Installed { up_to_date: !outdated && missing.is_empty(), version, files: found, edited, missing }
    });

    Ok(RojoProject {
        project_file: file.to_string_lossy().into_owned(),
        name: json.get("name").and_then(Value::as_str).unwrap_or("Rojo project").to_string(),
        server_dir: server.map(|p| p.to_string_lossy().into_owned()),
        client_dir: client.map(|p| p.to_string_lossy().into_owned()),
        installed,
        notes,
    })
}

// ---------------------------------------------------------------- install

/// Who to fill into Config.luau on first install.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Owner {
    User(u64),
    Group(u64),
    Unknown,
}

fn config_text(text: &str, owner: Owner) -> String {
    match owner {
        Owner::User(id) => text.replacen("ownerUserId = 0,", &format!("ownerUserId = {id},"), 1),
        Owner::Group(id) => text.replacen("groupId = 0,", &format!("groupId = {id},"), 1).replacen("groupMinRank = 254,", "groupMinRank = 255,", 1),
        Owner::Unknown => text.to_string(),
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstallOutcome {
    pub project: RojoProject,
    /// Every file written (new or replaced).
    pub written: Vec<String>,
    /// Your edited library files, saved before they were replaced.
    pub backed_up: Vec<String>,
    pub backup_dir: Option<String>,
    /// Kept as they were (your Config).
    pub kept: Vec<String>,
    pub skipped_client: bool,
}

#[derive(Debug, Serialize, Deserialize)]
struct Backup {
    original: String,
    saved: String,
}

fn backup_root() -> PathBuf {
    data_dir().join("roblox-backups")
}

fn new_backup_dir() -> PathBuf {
    let base = backup_root().join(now_unix().to_string());
    let mut dir = base.clone();
    let mut n = 1;
    while dir.exists() {
        n += 1;
        dir = PathBuf::from(format!("{}-{n}", base.display()));
    }
    dir
}

fn write_file(path: &Path, text: &str) -> Result<(), String> {
    if let Some(d) = path.parent() {
        fs::create_dir_all(d).map_err(|e| format!("Couldn't create {}: {e}", d.display()))?;
    }
    let tmp = path.with_extension("luau.kakusei-tmp");
    fs::write(&tmp, text).map_err(|e| format!("Couldn't write {}: {e}", path.display()))?;
    fs::rename(&tmp, path).map_err(|e| format!("Couldn't write {}: {e}", path.display()))
}

/// Installs or updates the library in a Rojo project.
pub fn install(path: &str, owner: Owner) -> Result<InstallOutcome, String> {
    let project = inspect(path)?;
    let server = project.server_dir.clone().ok_or_else(|| project.notes.first().cloned().unwrap_or_default())?;

    struct Step {
        target: PathBuf,
        text: String,
        /// Replaces a file Kakusei wrote earlier: saved first, so undo can put it back.
        replaces: bool,
        /// That file was changed by the owner.
        edited: bool,
    }
    let mut steps = Vec::new();
    let mut kept = Vec::new();
    let mut conflicts = Vec::new();
    let skipped_client = project.client_dir.is_none();
    for f in FILES {
        let dir = match f.side {
            Side::Server => PathBuf::from(&server),
            Side::Client => match &project.client_dir {
                Some(c) => PathBuf::from(c),
                None => continue,
            },
        };
        let target = dir.join(FOLDER).join(f.name);
        let existing = fs::read_to_string(&target).ok();
        let mark = existing.as_deref().and_then(marker);
        if existing.is_some() && mark.is_none() {
            conflicts.push(target.display().to_string());
            continue;
        }
        if f.yours && mark.is_some() {
            kept.push(target.display().to_string());
            continue;
        }
        if mark.as_ref().is_some_and(|m| !m.edited && is_current(f, m)) {
            continue; // the same code, written by an earlier app version
        }
        let text = if f.yours { with_marker(&config_text(f.text, owner), true) } else { with_marker(f.text, false) };
        if existing.as_deref().map(normalize) == Some(normalize(&text)) {
            continue; // already this exact file
        }
        steps.push(Step { target, text, replaces: mark.is_some(), edited: mark.is_some_and(|m| m.edited) });
    }
    if !conflicts.is_empty() {
        return Err(format!(
            "Nothing was installed: these files already exist and weren't written by Kakusei, so they were left alone. Rename or move them first:\n{}",
            conflicts.join("\n")
        ));
    }

    // Save every file an update replaces (edited or not), so undo puts the
    // previous version back instead of leaving the project without it.
    let mut backups = Vec::new();
    let mut edited = Vec::new();
    let mut backup_dir = None;
    if steps.iter().any(|s| s.replaces) {
        let dir = new_backup_dir();
        fs::create_dir_all(&dir).map_err(|e| format!("Couldn't create a backup folder: {e}"))?;
        for (i, s) in steps.iter().filter(|s| s.replaces).enumerate() {
            let saved = dir.join(format!("{i}-{}", s.target.file_name().unwrap_or_default().to_string_lossy()));
            fs::copy(&s.target, &saved).map_err(|e| format!("Couldn't back up {}: {e}", s.target.display()))?;
            backups.push(Backup { original: s.target.display().to_string(), saved: saved.display().to_string() });
            if s.edited {
                edited.push(s.target.display().to_string());
            }
        }
        fs::write(dir.join("manifest.json"), serde_json::to_vec_pretty(&backups).unwrap_or_default())
            .map_err(|e| format!("Couldn't write the backup list: {e}"))?;
        backup_dir = Some(dir.display().to_string());
    }

    let mut written = Vec::new();
    for s in &steps {
        if let Err(e) = write_file(&s.target, &s.text) {
            // Put back what was already written so a half install isn't left behind.
            let _ = undo_install(&written, backup_dir.as_deref());
            return Err(e);
        }
        written.push(s.target.display().to_string());
    }

    Ok(InstallOutcome {
        project: inspect(&project.project_file)?,
        written,
        backed_up: edited,
        backup_dir,
        kept,
        skipped_client,
    })
}

fn remove_empty_folder(file: &Path) {
    if let Some(dir) = file.parent().filter(|d| d.file_name().is_some_and(|n| n == FOLDER)) {
        let _ = fs::remove_dir(dir); // only succeeds when empty
    }
}

/// Undo for an install: removes the files it wrote (only while they still
/// carry Kakusei's marker) and puts back every file it replaced, so undoing
/// an update leaves the previous version.
pub fn undo_install(written: &[String], backup_dir: Option<&str>) -> Result<(), String> {
    for w in written {
        let p = Path::new(w);
        if fs::read_to_string(p).ok().as_deref().and_then(marker).is_some() {
            fs::remove_file(p).map_err(|e| format!("Couldn't remove {w}: {e}"))?;
        }
    }
    if let Some(dir) = backup_dir {
        let list: Vec<Backup> = fs::read_to_string(Path::new(dir).join("manifest.json"))
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .ok_or("The backup of your edited library files is missing.")?;
        for b in &list {
            if let Some(d) = Path::new(&b.original).parent() {
                fs::create_dir_all(d).map_err(|e| format!("Couldn't restore {}: {e}", b.original))?;
            }
            fs::copy(&b.saved, &b.original).map_err(|e| format!("Couldn't restore {}: {e}", b.original))?;
        }
    }
    for w in written {
        remove_empty_folder(Path::new(w));
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UninstallOutcome {
    pub project: RojoProject,
    pub removed: Vec<String>,
    /// Your edited files (Config included), saved here before removal.
    pub backup_dir: Option<String>,
    pub backed_up: Vec<String>,
}

/// Removes every library file Kakusei wrote. Files you edited (Config too)
/// are saved to a backup folder first.
pub fn uninstall(path: &str) -> Result<UninstallOutcome, String> {
    let project = inspect(path)?;
    let mut targets = Vec::new();
    for f in FILES {
        let dir = match f.side {
            Side::Server => project.server_dir.as_ref(),
            Side::Client => project.client_dir.as_ref(),
        };
        let Some(dir) = dir else { continue };
        let p = Path::new(dir).join(FOLDER).join(f.name);
        if let Some(m) = fs::read_to_string(&p).ok().as_deref().and_then(marker) {
            // Config always counts as yours: it was filled in for your game.
            targets.push((p, m.edited || f.yours));
        }
    }
    let mut backups = Vec::new();
    let mut backup_dir = None;
    if targets.iter().any(|(_, keep)| *keep) {
        let dir = new_backup_dir();
        fs::create_dir_all(&dir).map_err(|e| format!("Couldn't create a backup folder: {e}"))?;
        for (i, (p, _)) in targets.iter().filter(|(_, keep)| *keep).enumerate() {
            let saved = dir.join(format!("{i}-{}", p.file_name().unwrap_or_default().to_string_lossy()));
            fs::copy(p, &saved).map_err(|e| format!("Couldn't back up {}: {e}", p.display()))?;
            backups.push(Backup { original: p.display().to_string(), saved: saved.display().to_string() });
        }
        fs::write(dir.join("manifest.json"), serde_json::to_vec_pretty(&backups).unwrap_or_default())
            .map_err(|e| format!("Couldn't write the backup list: {e}"))?;
        backup_dir = Some(dir.display().to_string());
    }
    let mut removed = Vec::new();
    for (p, _) in &targets {
        fs::remove_file(p).map_err(|e| format!("Couldn't remove {}: {e}", p.display()))?;
        removed.push(p.display().to_string());
        remove_empty_folder(p);
    }
    Ok(UninstallOutcome { project: inspect(&project.project_file)?, removed, backup_dir, backed_up: backups.into_iter().map(|b| b.original).collect() })
}
