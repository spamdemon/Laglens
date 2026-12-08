//! The holding area: where cleaned-up files wait a few days before they're
//! really deleted, so a cleanup can be undone.
//!
//! A cleanup moves files (a rename, so nothing is copied) into
//! %LOCALAPPDATA%\Kakusei\Holding\<batch>\<n>\<path inside the nth folder>,
//! next to a manifest naming the folders they came from. Undo moves them back.
//! After `KEEP_DAYS` the batch is deleted for good; "Free the space now"
//! does that early.
//!
//! The space only comes back when a batch is deleted, which is why a cleanup
//! on a nearly full drive doesn't keep copies unless asked.

use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use crate::changes::{data_dir, now_unix};

pub const KEEP_DAYS: u64 = 3;
const KEEP_SECS: u64 = KEEP_DAYS * 86_400;
const MANIFEST: &str = "manifest.json";
const MAX_DEPTH: usize = 64;

/// Restores and purges never run on the same batch at once.
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    version: u32,
    created_unix: u64,
    expires_unix: u64,
    /// The folders files came from; file n/... came from roots[n].
    roots: Vec<String>,
    bytes: u64,
    files: u64,
}

/// What the holding area holds right now.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeldSummary {
    pub bytes: u64,
    pub files: u64,
    pub batches: u64,
    /// When the oldest batch is deleted for good.
    pub next_purge_unix: Option<u64>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Restored {
    pub files: u64,
    pub bytes: u64,
    /// Files an app had already made again; the new one was kept.
    pub kept_newer: u64,
}

pub fn holding_dir() -> PathBuf {
    data_dir().join("Holding")
}

/// Batch ids come back from the change log, so only ever accept ones this
/// module could have made: no separators, no dots, nothing to escape with.
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

fn batch_dir(id: &str) -> Option<PathBuf> {
    valid_id(id).then(|| holding_dir().join(id))
}

pub fn exists(id: &str) -> bool {
    batch_dir(id).is_some_and(|d| d.join(MANIFEST).is_file())
}

fn read_manifest(dir: &Path) -> Option<Manifest> {
    serde_json::from_str(&fs::read_to_string(dir.join(MANIFEST)).ok()?).ok()
}

fn write_manifest(dir: &Path, m: &Manifest) -> io::Result<()> {
    let tmp = dir.join("manifest.json.tmp");
    fs::write(&tmp, serde_json::to_string_pretty(m).expect("manifest serialises"))?;
    fs::rename(tmp, dir.join(MANIFEST))
}

/// One cleanup's worth of held files.
pub struct Batch {
    pub id: String,
    dir: PathBuf,
    manifest: Manifest,
}

impl Batch {
    /// Creates the batch folder and its manifest straight away, so files
    /// moved in can always be found again, even if the app stops halfway.
    pub fn create(roots: &[PathBuf]) -> io::Result<Batch> {
        let base = holding_dir();
        fs::create_dir_all(&base)?;
        let now = now_unix();
        let mut n = 0u32;
        let (id, dir) = loop {
            let id = format!("b{now}-{n}");
            let dir = base.join(&id);
            match fs::create_dir(&dir) {
                Ok(()) => break (id, dir),
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists && n < 1000 => n += 1,
                Err(e) => return Err(e),
            }
        };
        let manifest = Manifest {
            version: 1,
            created_unix: now,
            expires_unix: now + KEEP_SECS,
            roots: roots.iter().map(|r| r.to_string_lossy().into_owned()).collect(),
            bytes: 0,
            files: 0,
        };
        write_manifest(&dir, &manifest)?;
        Ok(Batch { id, dir, manifest })
    }

    pub fn expires_unix(&self) -> u64 {
        self.manifest.expires_unix
    }

    pub fn bytes(&self) -> u64 {
        self.manifest.bytes
    }

    /// Moves `src`, which is `rel` inside root number `root`, into the batch.
    /// Only a rename: if it would need a copy (another drive), it fails and
    /// the file stays where it was.
    pub fn take(&mut self, root: usize, rel: &Path, src: &Path, len: u64) -> io::Result<()> {
        if root >= self.manifest.roots.len() || !is_plain_relative(rel) {
            return Err(io::Error::new(io::ErrorKind::InvalidInput, "not inside a cleanup folder"));
        }
        let dest = self.dir.join(root.to_string()).join(rel);
        if let Some(parent) = dest.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::rename(src, &dest)?;
        self.manifest.bytes += len;
        self.manifest.files += 1;
        Ok(())
    }

    /// Saves the totals. An empty batch is removed and gives `None`.
    pub fn finish(self) -> io::Result<Option<Batch>> {
        if self.manifest.files == 0 {
            remove_tree(&self.dir);
            return Ok(None);
        }
        write_manifest(&self.dir, &self.manifest)?;
        Ok(Some(self))
    }
}

/// Only plain names: no root, no drive, no `..`.
fn is_plain_relative(p: &Path) -> bool {
    p.components().next().is_some() && p.components().all(|c| matches!(c, Component::Normal(_)))
}

/// Puts a batch's files back where they came from and removes the batch.
/// A file an app has already made again is left as it is (the held copy
/// is dropped), so nothing newer is ever overwritten.
pub fn restore(id: &str) -> Result<Restored, String> {
    let _g = LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let gone = || {
        "The copies kept for undo were already deleted (after 3 days, or with \"Free the space now\"), \
         so this cleanup can't be undone any more."
            .to_string()
    };
    let dir = batch_dir(id).ok_or_else(gone)?;
    let manifest = read_manifest(&dir).ok_or_else(gone)?;
    let mut out = Restored::default();
    let mut failed = 0u64;
    for (i, root) in manifest.roots.iter().enumerate() {
        let held = dir.join(i.to_string());
        if !held.is_dir() {
            continue;
        }
        let root = PathBuf::from(root);
        if fs::create_dir_all(&root).is_err() || crate::cleanup::check_safe_root(&root).is_err() {
            failed += count_files(&held);
            continue;
        }
        put_back(&held, &held, &root, &mut out, &mut failed, 0);
    }
    if failed > 0 {
        return Err(format!(
            "{} file{} couldn't be put back (a folder is missing or in use). The rest were restored; \
             try Undo again to retry.",
            failed,
            if failed == 1 { "" } else { "s" }
        ));
    }
    remove_tree(&dir);
    Ok(out)
}

fn put_back(base: &Path, dir: &Path, root: &Path, out: &mut Restored, failed: &mut u64, depth: usize) {
    if depth > MAX_DEPTH {
        return;
    }
    let Ok(rd) = fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let Ok(ft) = e.file_type() else { continue };
        let path = e.path();
        if ft.is_symlink() {
            continue; // never made by Kakusei; dropped with the batch
        }
        if ft.is_dir() {
            put_back(base, &path, root, out, failed, depth + 1);
            continue;
        }
        let Ok(rel) = path.strip_prefix(base) else { continue };
        if !is_plain_relative(rel) {
            continue;
        }
        let dest = root.join(rel);
        if fs::symlink_metadata(&dest).is_ok() {
            out.kept_newer += 1;
            continue;
        }
        let len = e.metadata().map(|m| m.len()).unwrap_or(0);
        let moved = dest
            .parent()
            .map_or(Ok(()), fs::create_dir_all)
            .and_then(|()| fs::rename(&path, &dest));
        match moved {
            Ok(()) => {
                out.files += 1;
                out.bytes += len;
            }
            Err(_) => *failed += 1,
        }
    }
}

fn count_files(dir: &Path) -> u64 {
    fn walk(d: &Path, n: &mut u64, depth: usize) {
        if depth > MAX_DEPTH {
            return;
        }
        let Ok(rd) = fs::read_dir(d) else { return };
        for e in rd.flatten() {
            match e.file_type() {
                Ok(t) if t.is_dir() => walk(&e.path(), n, depth + 1),
                Ok(t) if !t.is_symlink() => *n += 1,
                _ => {}
            }
        }
    }
    let mut n = 0;
    walk(dir, &mut n, 0);
    n
}

/// Deletes a folder Kakusei made, read-only files included, never following links.
fn remove_tree(dir: &Path) -> (u64, u64) {
    let t = crate::cleanup::Target { root: dir.to_path_buf(), min_age: None };
    let st = crate::cleanup::delete_contents(&t, std::time::SystemTime::now());
    let _ = fs::remove_dir(dir);
    (st.bytes, st.files)
}

struct Found {
    id: String,
    dir: PathBuf,
    manifest: Option<Manifest>,
    age_secs: u64,
}

fn batches() -> Vec<Found> {
    let Ok(rd) = fs::read_dir(holding_dir()) else { return Vec::new() };
    let now = std::time::SystemTime::now();
    rd.flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter_map(|e| {
            let id = e.file_name().to_str()?.to_string();
            valid_id(&id).then(|| {
                let dir = e.path();
                let age_secs = e
                    .metadata()
                    .ok()
                    .and_then(|m| m.modified().ok())
                    .and_then(|m| now.duration_since(m).ok())
                    .map_or(0, |d| d.as_secs());
                Found { manifest: read_manifest(&dir), id, dir, age_secs }
            })
        })
        .collect()
}

pub fn summary() -> HeldSummary {
    let mut s = HeldSummary::default();
    for b in batches() {
        let Some(m) = b.manifest else { continue };
        s.bytes += m.bytes;
        s.files += m.files;
        s.batches += 1;
        s.next_purge_unix = Some(s.next_purge_unix.map_or(m.expires_unix, |n| n.min(m.expires_unix)));
    }
    s
}

/// Deletes batches whose time is up. Returns (bytes, files) freed.
pub fn purge_expired(now: u64) -> (u64, u64) {
    purge(|b| match &b.manifest {
        Some(m) => m.expires_unix <= now,
        // A batch without a manifest never finished being created; once
        // it's clearly not in use any more, it goes.
        None => b.age_secs > KEEP_SECS,
    })
}

/// "Free the space now": deletes every finished batch.
pub fn purge_all() -> (u64, u64) {
    purge(|b| b.manifest.is_some() || b.age_secs > 86_400)
}

fn purge(due: impl Fn(&Found) -> bool) -> (u64, u64) {
    let _g = LOCK.lock().unwrap_or_else(|p| p.into_inner());
    let mut total = (0, 0);
    for b in batches().iter().filter(|b| due(b)) {
        debug_assert!(valid_id(&b.id));
        let removed = remove_tree(&b.dir);
        // Count what was held, not the manifest file itself.
        let (bytes, files) = b.manifest.as_ref().map_or(removed, |m| (m.bytes, m.files));
        total.0 += bytes;
        total.1 += files;
    }
    total
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn put(path: &Path, text: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    #[test]
    fn only_ids_it_could_have_made_are_accepted() {
        assert!(valid_id("b1796515200-0"));
        for bad in ["", "..", "../x", "a/b", r"a\b", "C:", "b.1", &"x".repeat(41)] {
            assert!(!valid_id(bad), "{bad:?}");
            assert!(batch_dir(bad).is_none());
        }
    }

    #[test]
    fn held_files_go_back_where_they_were() {
        with_temp_data_dir(|| {
            let tmp = tempfile::tempdir().unwrap();
            let root = tmp.path().join("a").join("b").join("cache");
            put(&root.join("x.tmp"), "one");
            put(&root.join("sub/y.tmp"), "two!");

            let mut b = Batch::create(std::slice::from_ref(&root)).unwrap();
            b.take(0, Path::new("x.tmp"), &root.join("x.tmp"), 3).unwrap();
            b.take(0, Path::new("sub/y.tmp"), &root.join("sub/y.tmp"), 4).unwrap();
            assert!(b.take(0, Path::new("../escape"), &root.join("x.tmp"), 0).is_err());
            assert!(b.take(5, Path::new("z"), &root.join("x.tmp"), 0).is_err());
            let b = b.finish().unwrap().unwrap();
            assert!(!root.join("x.tmp").exists(), "moved out");
            assert_eq!(summary(), HeldSummary { bytes: 7, files: 2, batches: 1, next_purge_unix: Some(b.expires_unix()) });

            // An app made y.tmp again meanwhile: the new one wins.
            put(&root.join("sub/y.tmp"), "newer");
            let r = restore(&b.id).unwrap();
            assert_eq!((r.files, r.bytes, r.kept_newer), (1, 3, 1));
            assert_eq!(fs::read_to_string(root.join("x.tmp")).unwrap(), "one");
            assert_eq!(fs::read_to_string(root.join("sub/y.tmp")).unwrap(), "newer");
            assert!(!exists(&b.id), "the batch is gone once restored");
            assert!(restore(&b.id).unwrap_err().contains("can't be undone"));
        });
    }

    #[test]
    fn empty_batches_leave_nothing_behind() {
        with_temp_data_dir(|| {
            let b = Batch::create(&[PathBuf::from("/x/y/z")]).unwrap();
            assert!(b.finish().unwrap().is_none());
            assert_eq!(summary(), HeldSummary::default());
            assert!(fs::read_dir(holding_dir()).unwrap().next().is_none());
        });
    }

    #[test]
    fn purges_only_what_is_due() {
        with_temp_data_dir(|| {
            let tmp = tempfile::tempdir().unwrap();
            let root = tmp.path().join("a").join("b").join("cache");
            put(&root.join("old.tmp"), "12345");
            let mut b = Batch::create(std::slice::from_ref(&root)).unwrap();
            b.take(0, Path::new("old.tmp"), &root.join("old.tmp"), 5).unwrap();
            let b = b.finish().unwrap().unwrap();

            assert_eq!(purge_expired(b.expires_unix() - 1), (0, 0), "not yet");
            assert!(exists(&b.id));
            assert_eq!(purge_expired(b.expires_unix()), (5, 1));
            assert!(!exists(&b.id));
            assert!(!root.join("old.tmp").exists(), "deleted for good, not restored");

            put(&root.join("again.tmp"), "abc");
            let mut b = Batch::create(std::slice::from_ref(&root)).unwrap();
            b.take(0, Path::new("again.tmp"), &root.join("again.tmp"), 3).unwrap();
            b.finish().unwrap().unwrap();
            assert_eq!(purge_all(), (3, 1));
            assert_eq!(summary().batches, 0);
        });
    }

    #[cfg(unix)]
    #[test]
    fn restore_never_follows_links_out_of_the_batch() {
        with_temp_data_dir(|| {
            let tmp = tempfile::tempdir().unwrap();
            let root = tmp.path().join("a").join("b").join("cache");
            fs::create_dir_all(&root).unwrap();
            let b = Batch::create(std::slice::from_ref(&root)).unwrap();
            let outside = tmp.path().join("precious.txt");
            fs::write(&outside, "keep").unwrap();
            let held = holding_dir().join(&b.id).join("0");
            fs::create_dir_all(&held).unwrap();
            std::os::unix::fs::symlink(&outside, held.join("link")).unwrap();
            let mut m = read_manifest(&holding_dir().join(&b.id)).unwrap();
            m.files = 1;
            write_manifest(&holding_dir().join(&b.id), &m).unwrap();

            restore(&b.id).unwrap();
            assert!(!root.join("link").exists(), "links aren't restored");
            assert_eq!(fs::read_to_string(&outside).unwrap(), "keep");
        });
    }
}
