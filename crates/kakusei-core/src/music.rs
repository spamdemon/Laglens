//! Music from the user's own files: the folders they pick, the songs in them
//! (title, artist, album and length read from each file's tags), and their
//! playlists. Kept in `music\library.json` in Kakusei's data folder. Kakusei
//! only reads the songs: it never changes, moves or deletes them, and it
//! downloads nothing.
//!
//! Playlists can be saved as and read from `.m3u8` files, which other music
//! players open too.
//!
//! This is Kakusei's own setting: nothing outside Kakusei changes, so it isn't
//! in the change log.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::changes::{data_dir, now_unix};

/// Files Kakusei plays (what Windows' web view can play).
pub const AUDIO_TYPES: [&str; 9] = ["mp3", "m4a", "aac", "flac", "wav", "ogg", "oga", "opus", "weba"];
/// The most songs in the library, and how deep into folders Kakusei looks.
pub const MAX_TRACKS: usize = 20_000;
pub const MAX_DEPTH: usize = 12;
/// The most playlists, and songs in one.
pub const MAX_PLAYLISTS: usize = 200;
pub const MAX_PLAYLIST_TRACKS: usize = 5_000;
/// A playlist file Kakusei reads: at most this big.
pub const M3U_MAX: u64 = 4 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    /// From the file's path, so it stays the same when the library is read again.
    pub id: String,
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    /// Length in seconds (0 when the file doesn't say).
    pub secs: u32,
    /// The music folder it's in.
    pub folder: String,
    #[serde(default)]
    pub size: u64,
    #[serde(default)]
    pub modified: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub id: String,
    pub name: String,
    /// Song ids, in order. A song whose folder is removed stays, and is back
    /// when the folder is.
    pub tracks: Vec<String>,
    pub created: u64,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Stored {
    folders: Vec<String>,
    tracks: Vec<Track>,
    playlists: Vec<Playlist>,
    scanned: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicFolder {
    pub path: String,
    /// Its own name, for showing.
    pub name: String,
    pub tracks: usize,
    /// Not there right now (a USB drive that's out, say).
    pub missing: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicStatus {
    pub folders: Vec<MusicFolder>,
    pub tracks: Vec<Track>,
    pub playlists: Vec<Playlist>,
    /// When the folders were last read (Unix seconds; 0 = never).
    pub scanned: u64,
    /// The library stopped at `MAX_TRACKS`.
    pub capped: bool,
}

pub fn dir() -> PathBuf {
    data_dir().join("music")
}

fn store_path() -> PathBuf {
    dir().join("library.json")
}

fn read_stored() -> Stored {
    fs::read(store_path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write_stored(s: &Stored) -> Result<(), String> {
    let d = dir();
    fs::create_dir_all(&d).map_err(|e| format!("Couldn't save the music library: {e}"))?;
    let p = store_path();
    let tmp = p.with_extension("json.tmp");
    let text = serde_json::to_vec(s).map_err(|e| e.to_string())?;
    fs::write(&tmp, text).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save the music library: {e}"))
}

fn status_of(s: &Stored) -> MusicStatus {
    let folders = s
        .folders
        .iter()
        .map(|f| MusicFolder { path: f.clone(), name: folder_name(f), tracks: s.tracks.iter().filter(|t| &t.folder == f).count(), missing: !Path::new(f).is_dir() })
        .collect();
    MusicStatus { folders, tracks: s.tracks.clone(), playlists: s.playlists.clone(), scanned: s.scanned, capped: s.tracks.len() >= MAX_TRACKS }
}

pub fn status() -> MusicStatus {
    status_of(&read_stored())
}

/// The music folders, for letting the window play the songs in them.
pub fn folders() -> Vec<PathBuf> {
    read_stored().folders.into_iter().map(PathBuf::from).collect()
}

fn folder_name(f: &str) -> String {
    Path::new(f).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| f.to_string())
}

/// A song's id: the same path (whatever its letter case) gives the same id.
pub fn track_id(path: &Path) -> String {
    let key = path.to_string_lossy().replace('/', "\\").to_lowercase();
    Sha256::digest(key.as_bytes()).iter().take(8).map(|b| format!("{b:02x}")).collect()
}

fn is_audio(p: &Path) -> bool {
    p.extension().map(|e| e.to_string_lossy().to_lowercase()).is_some_and(|e| AUDIO_TYPES.contains(&e.as_str()))
}

/// A folder Kakusei won't read as a music folder: a whole drive, or Windows
/// and program folders.
fn refused(p: &Path) -> Option<&'static str> {
    if p.parent().is_none() || p.components().count() <= 1 {
        return Some("Pick the folder your music is in, not a whole drive.");
    }
    let s = p.to_string_lossy().to_lowercase();
    let windows = ["\\windows", "\\program files", "\\program files (x86)", "\\programdata"];
    if windows.iter().any(|w| s.ends_with(w) || s.contains(&format!("{w}\\"))) {
        return Some("That's a Windows or program folder. Pick the folder your music is in.");
    }
    if p.parent().and_then(|q| q.parent()).is_none() && s.ends_with("\\users") {
        return Some("That's every account's folder. Pick the folder your music is in.");
    }
    None
}

/// Adds a music folder and reads the songs in it.
pub fn add_folder(path: &Path) -> Result<MusicStatus, String> {
    if !path.is_dir() {
        return Err("That folder isn't there.".into());
    }
    let path = fs::canonicalize(path).map(strip_verbatim).unwrap_or_else(|_| path.to_path_buf());
    if let Some(why) = refused(&path) {
        return Err(why.into());
    }
    let mut s = read_stored();
    let p = path.to_string_lossy().to_string();
    let lower = p.to_lowercase();
    for f in &s.folders {
        let fl = f.to_lowercase();
        if fl == lower || lower.starts_with(&format!("{}\\", fl.trim_end_matches('\\'))) || lower.starts_with(&format!("{}/", fl.trim_end_matches('/'))) {
            return Err(format!("That's already in your music: it's in {}.", folder_name(f)));
        }
    }
    // A folder that holds music folders already added takes their place.
    s.folders.retain(|f| {
        let fl = f.to_lowercase();
        !(fl.starts_with(&format!("{}\\", lower.trim_end_matches('\\'))) || fl.starts_with(&format!("{}/", lower.trim_end_matches('/'))))
    });
    s.folders.push(p);
    rescan_stored(&mut s);
    write_stored(&s)?;
    Ok(status_of(&s))
}

/// `\\?\C:\Music` as `C:\Music`.
fn strip_verbatim(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if !rest.starts_with("UNC\\") => PathBuf::from(rest),
        _ => p,
    }
}

/// Stops reading a folder. Its songs leave the library (they stay on the PC),
/// and stay in playlists, to come back if the folder is added again.
pub fn remove_folder(path: &str) -> Result<MusicStatus, String> {
    let mut s = read_stored();
    let before = s.folders.len();
    s.folders.retain(|f| f != path);
    if s.folders.len() == before {
        return Err("That folder isn't in your music.".into());
    }
    s.tracks.retain(|t| t.folder != path);
    write_stored(&s)?;
    Ok(status_of(&s))
}

/// Reads the music folders again: new songs come in, gone ones go.
pub fn rescan() -> Result<MusicStatus, String> {
    let mut s = read_stored();
    rescan_stored(&mut s);
    write_stored(&s)?;
    Ok(status_of(&s))
}

fn rescan_stored(s: &mut Stored) {
    // A song that hasn't changed keeps what was read from it.
    let known: HashMap<String, Track> = s.tracks.drain(..).map(|t| (t.id.clone(), t)).collect();
    let mut out = Vec::new();
    for f in s.folders.clone() {
        let root = PathBuf::from(&f);
        if !root.is_dir() {
            // Out for now (a USB drive): keep what was there.
            out.extend(known.values().filter(|t| t.folder == f).cloned());
            continue;
        }
        let mut files = Vec::new();
        walk(&root, 0, &mut files, MAX_TRACKS.saturating_sub(out.len()));
        for p in files {
            let id = track_id(&p);
            let meta = fs::metadata(&p).ok();
            let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let modified = meta.and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
            match known.get(&id) {
                Some(t) if t.size == size && t.modified == modified && t.path == p.to_string_lossy() => out.push(Track { folder: f.clone(), ..t.clone() }),
                _ => out.push(read_track(&p, &f, size, modified)),
            }
        }
    }
    out.sort_by_key(|t| (t.artist.to_lowercase(), t.album.to_lowercase(), t.title.to_lowercase()));
    out.dedup_by(|a, b| a.id == b.id);
    out.truncate(MAX_TRACKS);
    s.tracks = out;
    s.scanned = now_unix();
}

fn walk(d: &Path, depth: usize, out: &mut Vec<PathBuf>, room: usize) {
    if depth > MAX_DEPTH || out.len() >= room {
        return;
    }
    let Ok(rd) = fs::read_dir(d) else { return };
    let mut entries: Vec<_> = rd.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
        if out.len() >= room {
            return;
        }
        let Ok(ft) = e.file_type() else { continue };
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name.starts_with('$') {
            continue;
        }
        // Links aren't followed, so a folder can't lead back into itself.
        if ft.is_dir() {
            walk(&e.path(), depth + 1, out, room);
        } else if ft.is_file() && is_audio(&e.path()) {
            out.push(e.path());
        }
    }
}

/// What a song's tags say, with its file name for a missing title.
fn read_track(p: &Path, folder: &str, size: u64, modified: u64) -> Track {
    use lofty::prelude::*;
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let (mut title, mut artist, mut album, mut secs) = (String::new(), String::new(), String::new(), 0u32);
    let opts = lofty::config::ParseOptions::new().read_cover_art(false);
    if let Ok(f) = lofty::probe::Probe::open(p).and_then(|pr| pr.options(opts).read()) {
        secs = f.properties().duration().as_secs().min(u32::MAX as u64) as u32;
        if let Some(t) = f.primary_tag().or_else(|| f.first_tag()) {
            title = t.title().map(|s| clean(&s)).unwrap_or_default();
            artist = t.artist().map(|s| clean(&s)).unwrap_or_default();
            album = t.album().map(|s| clean(&s)).unwrap_or_default();
        }
    }
    if title.is_empty() {
        title = clean(&stem);
    }
    Track { id: track_id(p), path: p.to_string_lossy().to_string(), title, artist, album, secs, folder: folder.to_string(), size, modified }
}

/// Text from a file's tags, as Kakusei shows it: no control characters, at most 200 letters.
fn clean(s: &str) -> String {
    let t: String = s.chars().filter(|c| !c.is_control()).take(200).collect();
    t.trim().to_string()
}

fn clean_name(name: &str) -> Result<String, String> {
    let n: String = name.chars().filter(|c| !c.is_control()).take(60).collect();
    let n = n.trim().to_string();
    if n.is_empty() { Err("Give the playlist a name.".into()) } else { Ok(n) }
}

fn new_id() -> String {
    uuid::Uuid::new_v4().simple().to_string()[..12].to_string()
}

/// Only songs in the library, each once at most where `once`, and no more than a playlist holds.
fn known_tracks(s: &Stored, ids: &[String], keep_unknown_from: Option<&Playlist>) -> Vec<String> {
    let lib: std::collections::HashSet<&str> = s.tracks.iter().map(|t| t.id.as_str()).collect();
    let old: std::collections::HashSet<&str> = keep_unknown_from.map(|p| p.tracks.iter().map(|t| t.as_str()).collect()).unwrap_or_default();
    ids.iter().filter(|id| lib.contains(id.as_str()) || old.contains(id.as_str())).take(MAX_PLAYLIST_TRACKS).cloned().collect()
}

pub fn playlist_create(name: &str, tracks: &[String]) -> Result<(MusicStatus, String), String> {
    let mut s = read_stored();
    if s.playlists.len() >= MAX_PLAYLISTS {
        return Err(format!("That's the most playlists Kakusei keeps ({MAX_PLAYLISTS}). Delete one first."));
    }
    let id = new_id();
    let tracks = known_tracks(&s, tracks, None);
    s.playlists.push(Playlist { id: id.clone(), name: clean_name(name)?, tracks, created: now_unix() });
    write_stored(&s)?;
    Ok((status_of(&s), id))
}

pub fn playlist_rename(id: &str, name: &str) -> Result<MusicStatus, String> {
    let mut s = read_stored();
    let name = clean_name(name)?;
    let p = s.playlists.iter_mut().find(|p| p.id == id).ok_or("That playlist isn't there any more.")?;
    p.name = name;
    write_stored(&s)?;
    Ok(status_of(&s))
}

/// Puts a playlist's songs in this order (adds, removes and moves them).
pub fn playlist_set(id: &str, tracks: &[String]) -> Result<MusicStatus, String> {
    let mut s = read_stored();
    let i = s.playlists.iter().position(|p| p.id == id).ok_or("That playlist isn't there any more.")?;
    let t = known_tracks(&s, tracks, Some(&s.playlists[i]));
    s.playlists[i].tracks = t;
    write_stored(&s)?;
    Ok(status_of(&s))
}

pub fn playlist_delete(id: &str) -> Result<MusicStatus, String> {
    let mut s = read_stored();
    let before = s.playlists.len();
    s.playlists.retain(|p| p.id != id);
    if s.playlists.len() == before {
        return Err("That playlist isn't there any more.".into());
    }
    write_stored(&s)?;
    Ok(status_of(&s))
}

/// A playlist as an `.m3u8` file other music players open too.
pub fn export_m3u(id: &str, dest: &Path) -> Result<(), String> {
    let s = read_stored();
    let p = s.playlists.iter().find(|p| p.id == id).ok_or("That playlist isn't there any more.")?;
    let by_id: HashMap<&str, &Track> = s.tracks.iter().map(|t| (t.id.as_str(), t)).collect();
    let mut out = String::from("#EXTM3U\r\n");
    out += &format!("#PLAYLIST:{}\r\n", p.name);
    for id in &p.tracks {
        if let Some(t) = by_id.get(id.as_str()) {
            let who = if t.artist.is_empty() { t.title.clone() } else { format!("{} - {}", t.artist, t.title) };
            out += &format!("#EXTINF:{},{}\r\n{}\r\n", t.secs, who, t.path);
        }
    }
    fs::write(dest, out).map_err(|e| format!("Couldn't save the playlist: {e}"))
}

/// Reads an `.m3u` or `.m3u8` playlist into a new playlist. Only songs that
/// are in the library come in (web addresses never do); says how many didn't.
pub fn import_m3u(src: &Path) -> Result<(MusicStatus, String, usize), String> {
    let size = fs::metadata(src).map_err(|e| format!("Couldn't read that file: {e}"))?.len();
    if size > M3U_MAX {
        return Err("That file is too big to be a playlist.".into());
    }
    let bytes = fs::read(src).map_err(|e| format!("Couldn't read that file: {e}"))?;
    let text = String::from_utf8(bytes).unwrap_or_else(|e| e.into_bytes().iter().map(|&b| b as char).collect());
    let text = text.trim_start_matches('\u{feff}');
    let base = src.parent().unwrap_or(Path::new(""));
    let s = read_stored();
    let by_id: HashMap<String, &Track> = s.tracks.iter().map(|t| (t.id.clone(), t)).collect();
    let mut name = src.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "Playlist".into());
    let (mut ids, mut missing) = (Vec::new(), 0usize);
    for line in text.lines().map(str::trim).filter(|l| !l.is_empty()) {
        if let Some(n) = line.strip_prefix("#PLAYLIST:") {
            if !n.trim().is_empty() {
                name = n.trim().to_string();
            }
            continue;
        }
        if line.starts_with('#') {
            continue;
        }
        if line.contains("://") {
            missing += 1;
            continue;
        }
        let p = Path::new(line);
        let full = if p.is_absolute() { p.to_path_buf() } else { base.join(p) };
        let id = track_id(&full);
        let full_canon = fs::canonicalize(&full).map(strip_verbatim).ok().map(|c| track_id(&c));
        match by_id.get(&id).or_else(|| full_canon.as_ref().and_then(|c| by_id.get(c))) {
            Some(t) => ids.push(t.id.clone()),
            None => missing += 1,
        }
    }
    if ids.is_empty() {
        return Err(if missing > 0 {
            "None of that playlist's songs are in your music. Add the folder they're in first, then import it again.".into()
        } else {
            "That playlist is empty.".into()
        });
    }
    let (st, _) = playlist_create(&name, &ids)?;
    let name = st.playlists.last().map(|p| p.name.clone()).unwrap_or(name);
    Ok((st, name, missing))
}

/// For Ask Kakusei: how much music there is and the playlists, never where it is.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MusicSummary {
    pub folders: usize,
    pub songs: usize,
    pub hours: f64,
    pub artists: usize,
    pub playlists: Vec<(String, usize)>,
}

pub fn summary() -> MusicSummary {
    let s = read_stored();
    let artists: std::collections::HashSet<String> = s.tracks.iter().filter(|t| !t.artist.is_empty()).map(|t| t.artist.to_lowercase()).collect();
    let secs: u64 = s.tracks.iter().map(|t| t.secs as u64).sum();
    MusicSummary {
        folders: s.folders.len(),
        songs: s.tracks.len(),
        hours: (secs as f64 / 360.0).round() / 10.0,
        artists: artists.len(),
        playlists: s.playlists.iter().map(|p| (p.name.clone(), p.tracks.len())).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A tiny real WAV file: 0.5 s of silence.
    fn wav() -> Vec<u8> {
        let rate = 8000u32;
        let n = rate / 2;
        let mut b = Vec::new();
        b.extend(b"RIFF");
        b.extend((36 + n).to_le_bytes());
        b.extend(b"WAVEfmt ");
        b.extend(16u32.to_le_bytes());
        b.extend(1u16.to_le_bytes());
        b.extend(1u16.to_le_bytes());
        b.extend(rate.to_le_bytes());
        b.extend(rate.to_le_bytes());
        b.extend(1u16.to_le_bytes());
        b.extend(8u16.to_le_bytes());
        b.extend(b"data");
        b.extend(n.to_le_bytes());
        b.extend(std::iter::repeat_n(128u8, n as usize));
        b
    }

    fn music_dir() -> PathBuf {
        let d = data_dir().join("My Music");
        fs::create_dir_all(d.join("Album")).unwrap();
        fs::write(d.join("Album").join("01 Night Drive.wav"), wav()).unwrap();
        fs::write(d.join("Album").join("02 Sakura.wav"), wav()).unwrap();
        fs::write(d.join("cover.jpg"), b"not music").unwrap();
        fs::write(d.join("notes.txt"), b"not music").unwrap();
        d
    }

    #[test]
    fn folders_are_read_for_songs_only() {
        crate::changes::tests::with_temp_data_dir(|| {
            let d = music_dir();
            let s = add_folder(&d).unwrap();
            assert_eq!(s.folders.len(), 1);
            assert_eq!(s.tracks.len(), 2, "{:?}", s.tracks);
            let t = s.tracks.iter().find(|t| t.title == "01 Night Drive").unwrap();
            assert_eq!(t.secs, 0, "half a second rounds down");
            assert_eq!(t.id, track_id(Path::new(&t.path)));
            assert_eq!(s.folders[0].tracks, 2);

            // The same folder, or one inside it, isn't added twice.
            assert!(add_folder(&d).unwrap_err().contains("already"));
            assert!(add_folder(&d.join("Album")).unwrap_err().contains("already"));

            // A new song is found when read again; a removed one goes.
            fs::write(d.join("Album").join("03 Aura.wav"), wav()).unwrap();
            fs::remove_file(d.join("Album").join("02 Sakura.wav")).unwrap();
            let s = rescan().unwrap();
            let titles: Vec<_> = s.tracks.iter().map(|t| t.title.as_str()).collect();
            assert_eq!(titles.len(), 2);
            assert!(titles.contains(&"03 Aura") && !titles.contains(&"02 Sakura"));

            // Removing the folder empties the library; the songs stay on the PC.
            let s = remove_folder(&s.folders[0].path).unwrap();
            assert!(s.tracks.is_empty() && s.folders.is_empty());
            assert!(d.join("Album").join("03 Aura.wav").is_file());
        });
    }

    #[test]
    fn drives_and_windows_folders_are_refused() {
        assert!(refused(Path::new("/")).is_some());
        if cfg!(windows) {
            assert!(refused(Path::new("C:\\")).is_some());
            assert!(refused(Path::new("C:\\Windows")).is_some());
            assert!(refused(Path::new("C:\\Program Files\\App")).is_some());
            assert!(refused(Path::new("C:\\Users")).is_some());
            assert!(refused(Path::new("C:\\Users\\me\\Music")).is_none());
        } else {
            assert!(refused(Path::new("/home/me/Music")).is_none());
        }
        crate::changes::tests::with_temp_data_dir(|| {
            assert!(add_folder(Path::new("/definitely/not/here")).unwrap_err().contains("isn't there"));
        });
    }

    #[test]
    fn playlists_keep_songs_in_order_and_survive_a_folder_going() {
        crate::changes::tests::with_temp_data_dir(|| {
            let d = music_dir();
            let s = add_folder(&d).unwrap();
            let ids: Vec<String> = s.tracks.iter().map(|t| t.id.clone()).collect();
            let (s, pid) = playlist_create("  Road trip \u{7} ", &[ids[1].clone(), ids[0].clone(), "nope".into()]).unwrap();
            let p = s.playlists.iter().find(|p| p.id == pid).unwrap();
            assert_eq!(p.name, "Road trip");
            assert_eq!(p.tracks, vec![ids[1].clone(), ids[0].clone()], "unknown songs don't go in");
            assert!(playlist_create("   ", &[]).is_err());

            let s = playlist_set(&pid, &[ids[0].clone()]).unwrap();
            assert_eq!(s.playlists[0].tracks, vec![ids[0].clone()]);
            let s = playlist_rename(&pid, "Drive").unwrap();
            assert_eq!(s.playlists[0].name, "Drive");

            // The folder goes: the playlist keeps its song, and it's back with the folder.
            let folder = s.folders[0].path.clone();
            let s = remove_folder(&folder).unwrap();
            assert_eq!(s.playlists[0].tracks.len(), 1);
            let s = playlist_set(&pid, &[ids[0].clone()]).unwrap();
            assert_eq!(s.playlists[0].tracks.len(), 1, "a song from a removed folder can stay");
            add_folder(&d).unwrap();

            let s = playlist_delete(&pid).unwrap();
            assert!(s.playlists.is_empty());
            assert!(playlist_delete(&pid).is_err());
        });
    }

    #[test]
    fn playlists_go_out_and_come_back_as_m3u8() {
        crate::changes::tests::with_temp_data_dir(|| {
            let d = music_dir();
            let s = add_folder(&d).unwrap();
            let ids: Vec<String> = s.tracks.iter().map(|t| t.id.clone()).collect();
            let (_, pid) = playlist_create("Night", &ids).unwrap();
            let out = d.join("night.m3u8");
            export_m3u(&pid, &out).unwrap();
            let text = fs::read_to_string(&out).unwrap();
            assert!(text.starts_with("#EXTM3U") && text.contains("#PLAYLIST:Night") && text.contains("Night Drive.wav"));

            let (s, name, missing) = import_m3u(&out).unwrap();
            assert_eq!((name.as_str(), missing), ("Night", 0));
            assert_eq!(s.playlists.len(), 2);
            assert_eq!(s.playlists[1].tracks, s.playlists[0].tracks);

            // Paths next to the playlist, web addresses and songs not in the library.
            let rel = d.join("rel.m3u");
            fs::write(&rel, "#EXTM3U\nAlbum/02 Sakura.wav\nhttps://example.com/song.mp3\nC:\\gone\\x.mp3\n").unwrap();
            let (s, name, missing) = import_m3u(&rel).unwrap();
            assert_eq!((name.as_str(), missing), ("rel", 2));
            assert_eq!(s.playlists[2].tracks.len(), 1);

            let none = d.join("none.m3u");
            fs::write(&none, "#EXTM3U\nhttps://example.com/a.mp3\n").unwrap();
            assert!(import_m3u(&none).unwrap_err().contains("None of"));
            let s = summary();
            assert_eq!((s.folders, s.songs, s.playlists.len()), (1, 2, 3));
        });
    }
}
