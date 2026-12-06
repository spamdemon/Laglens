//! "What's using my space": sizes up a folder or drive. Read-only.

use std::cmp::Reverse;
use std::collections::BinaryHeap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

/// Folder levels sent to the UI for drilling down.
const KEEP_DEPTH: usize = 6;
/// Largest sub-folders kept per folder; the rest are summed into `other_bytes`.
const KEEP_CHILDREN: usize = 30;
const LARGEST_FILES: usize = 30;
/// Don't descend further than this (pathological nesting).
const MAX_DEPTH: usize = 200;
const PROGRESS_EVERY: Duration = Duration::from_millis(250);

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskNode {
    pub name: String,
    pub path: String,
    pub bytes: u64,
    pub files: u64,
    /// Files sitting directly in this folder.
    pub own_files_bytes: u64,
    pub children: Vec<DiskNode>,
    /// Sub-folders too small (or too deep) to list individually.
    pub other_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BigFile {
    pub name: String,
    pub path: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskReport {
    pub root: DiskNode,
    pub largest_files: Vec<BigFile>,
    pub scanned_files: u64,
    /// Folders Windows wouldn't let us read (normal for system folders).
    pub skipped_folders: u64,
    pub duration_ms: u64,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskProgress {
    pub files: u64,
    pub bytes: u64,
    pub current: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisRoot {
    pub label: String,
    pub path: String,
}

/// Places worth analysing: the user folder, then every drive.
pub fn analysis_roots() -> Vec<AnalysisRoot> {
    let mut out = Vec::new();
    if let Some(home) = dirs::home_dir() {
        out.push(AnalysisRoot { label: "Your user folder".into(), path: home.to_string_lossy().to_string() });
    }
    let disks = sysinfo::Disks::new_with_refreshed_list();
    for d in disks.list() {
        let mount = d.mount_point().to_string_lossy().to_string();
        if out.iter().any(|r| r.path == mount) {
            continue;
        }
        out.push(AnalysisRoot {
            label: format!("Drive {}", mount.trim_end_matches('\\')),
            path: mount,
        });
    }
    out
}

/// Opens a folder in Explorer, or its parent with the file selected.
/// Never opens or runs the file itself.
pub fn reveal(path: &Path) -> Result<(), String> {
    crate::platform::reveal(path)
}

struct Ctx<'a> {
    cancel: &'a AtomicBool,
    progress: &'a mut dyn FnMut(&DiskProgress),
    files: u64,
    bytes: u64,
    skipped: u64,
    largest: BinaryHeap<Reverse<(u64, PathBuf)>>,
    last_emit: Instant,
}

impl Ctx<'_> {
    fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }
    fn add_file(&mut self, path: PathBuf, size: u64, dir: &Path) {
        self.files += 1;
        self.bytes += size;
        if self.largest.len() < LARGEST_FILES {
            self.largest.push(Reverse((size, path)));
        } else if self.largest.peek().is_some_and(|Reverse((s, _))| size > *s) {
            self.largest.pop();
            self.largest.push(Reverse((size, path)));
        }
        if self.last_emit.elapsed() >= PROGRESS_EVERY {
            self.last_emit = Instant::now();
            (self.progress)(&DiskProgress {
                files: self.files,
                bytes: self.bytes,
                current: dir.to_string_lossy().to_string(),
            });
        }
    }
}

/// Size actually used on this disk. Cloud-only files (OneDrive "online-only")
/// count as zero, and reading their size never triggers a download.
fn on_disk_size(meta: &fs::Metadata) -> u64 {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const OFFLINE: u32 = 0x1000;
        const RECALL_ON_OPEN: u32 = 0x4_0000;
        const RECALL_ON_DATA_ACCESS: u32 = 0x40_0000;
        if meta.file_attributes() & (OFFLINE | RECALL_ON_OPEN | RECALL_ON_DATA_ACCESS) != 0 {
            return 0;
        }
    }
    meta.len()
}

fn display_name(p: &Path) -> String {
    p.file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| p.to_string_lossy().to_string())
}

fn walk(dir: &Path, depth: usize, ctx: &mut Ctx) -> DiskNode {
    let mut node = DiskNode { name: display_name(dir), path: dir.to_string_lossy().to_string(), ..Default::default() };
    if depth > MAX_DEPTH || ctx.cancelled() {
        return node;
    }
    let Ok(rd) = fs::read_dir(dir) else {
        ctx.skipped += 1;
        return node;
    };
    let mut children = Vec::new();
    for e in rd.flatten() {
        if ctx.cancelled() {
            break;
        }
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_symlink() {
            continue; // links/junctions would double-count or loop
        }
        if ft.is_dir() {
            let child = walk(&e.path(), depth + 1, ctx);
            node.bytes += child.bytes;
            node.files += child.files;
            children.push(child);
        } else if let Ok(m) = e.metadata() {
            let size = on_disk_size(&m);
            node.bytes += size;
            node.own_files_bytes += size;
            node.files += 1;
            ctx.add_file(e.path(), size, dir);
        }
    }
    children.sort_by_key(|c| Reverse(c.bytes));
    let keep = if depth >= KEEP_DEPTH { 0 } else { KEEP_CHILDREN };
    if children.len() > keep {
        node.other_bytes = children[keep..].iter().map(|c| c.bytes).sum();
        children.truncate(keep);
    }
    node.children = children;
    node
}

/// Drops folders smaller than `min` so the result stays small enough to send.
fn prune(node: &mut DiskNode, min: u64) {
    let (keep, drop): (Vec<_>, Vec<_>) = std::mem::take(&mut node.children).into_iter().partition(|c| c.bytes >= min);
    node.other_bytes += drop.iter().map(|c| c.bytes).sum::<u64>();
    node.children = keep;
    for c in &mut node.children {
        prune(c, min);
    }
}

pub fn analyze(root: &Path, cancel: &AtomicBool, progress: &mut dyn FnMut(&DiskProgress)) -> Result<DiskReport, String> {
    let meta = fs::metadata(root).map_err(|e| format!("Can't open {}: {e}", root.display()))?;
    if !meta.is_dir() {
        return Err(format!("{} isn't a folder.", root.display()));
    }
    let started = Instant::now();
    let mut ctx = Ctx {
        cancel,
        progress,
        files: 0,
        bytes: 0,
        skipped: 0,
        largest: BinaryHeap::new(),
        last_emit: Instant::now(),
    };
    let mut node = walk(root, 0, &mut ctx);
    let min = (node.bytes / 1000).max(1024 * 1024);
    prune(&mut node, min);

    let mut largest: Vec<(u64, PathBuf)> = ctx.largest.into_iter().map(|Reverse(x)| x).collect();
    largest.sort_by_key(|(s, _)| Reverse(*s));
    Ok(DiskReport {
        root: node,
        largest_files: largest
            .into_iter()
            .map(|(bytes, p)| BigFile { name: display_name(&p), path: p.to_string_lossy().to_string(), bytes })
            .collect(),
        scanned_files: ctx.files,
        skipped_folders: ctx.skipped,
        duration_ms: started.elapsed().as_millis() as u64,
        cancelled: cancel.load(Ordering::Relaxed),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(p: &Path, n: usize) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, vec![0u8; n]).unwrap();
    }

    #[test]
    fn sizes_folders_and_finds_largest_files() {
        let tmp = tempfile::tempdir().unwrap();
        let r = tmp.path();
        file(&r.join("games/big.pak"), 3 * 1024 * 1024);
        file(&r.join("games/small.cfg"), 10);
        file(&r.join("docs/a.txt"), 2 * 1024 * 1024);
        file(&r.join("loose.bin"), 5);
        let cancel = AtomicBool::new(false);
        let rep = analyze(r, &cancel, &mut |_| {}).unwrap();

        assert_eq!(rep.root.bytes, 5 * 1024 * 1024 + 15);
        assert_eq!(rep.scanned_files, 4);
        assert_eq!(rep.root.own_files_bytes, 5);
        assert_eq!(rep.root.children[0].name, "games", "largest folder first");
        assert_eq!(rep.largest_files[0].name, "big.pak");
        assert!(!rep.cancelled);
    }

    #[test]
    fn cancel_stops_early() {
        let tmp = tempfile::tempdir().unwrap();
        file(&tmp.path().join("x/y.bin"), 10);
        let cancel = AtomicBool::new(true);
        let rep = analyze(tmp.path(), &cancel, &mut |_| {}).unwrap();
        assert!(rep.cancelled);
        assert_eq!(rep.scanned_files, 0);
    }

    #[test]
    fn rejects_files_and_missing_paths() {
        let tmp = tempfile::tempdir().unwrap();
        let f = tmp.path().join("f");
        file(&f, 1);
        let c = AtomicBool::new(false);
        assert!(analyze(&f, &c, &mut |_| {}).is_err());
        assert!(analyze(&tmp.path().join("nope"), &c, &mut |_| {}).is_err());
    }
}
