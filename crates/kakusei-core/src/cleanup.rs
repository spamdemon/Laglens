//! Storage cleanup.
//!
//! Safety rules, enforced here rather than trusted to the UI:
//! - Only folders computed by this module are cleaned; the UI picks
//!   categories by id and Downloads files by id, both re-checked against a
//!   fresh scan.
//! - A cleanup root must be deep, absolute, not a link, and must not be (or
//!   contain) the home folder, AppData, Documents, Windows or Program Files.
//! - Links and junctions are never followed or deleted through.
//! - Temp files must be older than a day by both created and modified time.
//! - Browser and Steam leftovers are only cleaned while those apps are closed.
//! - Shader caches are never touched (deleting them causes stutter).
//! - Personal files (old installers in Downloads) go to the Recycle Bin.
//! - Caches and temp files are moved into the holding area (see `holding`)
//!   for a few days, so a cleanup can be undone, unless the user chooses to
//!   free the space straight away.

use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};

use crate::analyze::fmt_bytes;
use crate::changes::{self, ChangeRecord, UndoData};
use crate::holding::{self, Batch, HeldSummary};
use crate::platform;
use crate::shortcuts::{Shortcut, ShortcutRef};

const DAY: Duration = Duration::from_secs(86_400);
const MAX_DEPTH: usize = 64;
const OLD_DOWNLOAD_DAYS: u64 = 30;
const INSTALLER_EXTS: &[&str] = &["exe", "msi", "msix", "appx", "zip", "rar", "7z", "iso", "tar", "gz"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CleanupMethod {
    /// Regenerated caches/temp files: deleted permanently.
    Delete,
    /// Personal files: moved to the Recycle Bin.
    RecycleBin,
    EmptyRecycleBin,
    /// Needs admin; handled by Windows' own tool via `shortcut`.
    WindowsTool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupCategory {
    pub id: String,
    pub title: String,
    pub description: String,
    pub bytes: u64,
    pub files: u64,
    pub method: CleanupMethod,
    pub default_selected: bool,
    /// Why it can't be cleaned right now, e.g. "Close Google Chrome first".
    pub blocked: Option<String>,
    /// Folders involved, for transparency only (never sent back).
    pub locations: Vec<String>,
    /// Individually selectable files (old Downloads only).
    pub items: Vec<CleanupItem>,
    pub shortcut: Option<ShortcutRef>,
    /// Whether cleaning it can be undone (held for a few days, or the
    /// Recycle Bin). False for emptying the Recycle Bin and for folders on
    /// another drive than Windows' user folder.
    pub undoable: bool,
    /// Programs (lower-case .exe names) that must be closed to clean it.
    pub requires_closed: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupItem {
    pub id: String,
    pub name: String,
    pub bytes: u64,
    pub age_days: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupScan {
    pub categories: Vec<CleanupCategory>,
    pub total_bytes: u64,
    /// Files earlier cleanups are keeping so they can be undone.
    pub held: HeldSummary,
    /// False when the Windows drive is so full that the space is needed now,
    /// so keeping copies for undo shouldn't be the default.
    pub hold_recommended: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupRequest {
    pub categories: Vec<String>,
    /// Old-download item ids to move to the Recycle Bin.
    pub download_ids: Vec<String>,
    /// Keep what's cleaned for `holding::KEEP_DAYS` days so it can be undone.
    #[serde(default = "yes")]
    pub keep_for_undo: bool,
}

fn yes() -> bool {
    true
}

impl Default for CleanupRequest {
    fn default() -> Self {
        CleanupRequest { categories: Vec::new(), download_ids: Vec::new(), keep_for_undo: true }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryResult {
    pub id: String,
    pub title: String,
    pub freed_bytes: u64,
    pub deleted_files: u64,
    /// Files that were in use or protected and were left alone.
    pub skipped_files: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanupResult {
    /// Everything cleaned, including what's kept for undo.
    pub freed_bytes: u64,
    pub deleted_files: u64,
    pub skipped_files: u64,
    pub categories: Vec<CategoryResult>,
    /// The part of `freed_bytes` kept for undo: its space comes back when
    /// the copies are deleted (after a few days, or "Free the space now").
    pub held_bytes: u64,
    /// Until when Undo in Changes can bring it back.
    pub undo_until_unix: Option<u64>,
    /// The change log entry for this cleanup.
    pub change_id: Option<String>,
}

// ---------------------------------------------------------------- definitions

#[derive(Debug, Clone)]
pub(crate) struct Target {
    pub root: PathBuf,
    pub min_age: Option<Duration>,
}

struct Def {
    id: String,
    title: String,
    description: String,
    method: CleanupMethod,
    default_selected: bool,
    targets: Vec<Target>,
    /// Lower-case process names that must not be running, and the app name.
    requires_closed: Option<(&'static [&'static str], &'static str)>,
    shortcut: Option<Shortcut>,
}

impl Def {
    /// Can be undone: personal files go to the Recycle Bin, and caches can be
    /// held when they're on the same drive as the holding area (a move there
    /// is a rename; another drive would mean copying gigabytes).
    fn undoable(&self, holding: &Path) -> bool {
        match self.method {
            CleanupMethod::RecycleBin => true,
            CleanupMethod::Delete => self.targets.iter().all(|t| same_drive(&t.root, holding)),
            CleanupMethod::EmptyRecycleBin | CleanupMethod::WindowsTool => false,
        }
    }
}

/// Same drive letter on Windows. Elsewhere cleanup doesn't run, so it only
/// matters for tests, which use one temp folder.
fn same_drive(a: &Path, b: &Path) -> bool {
    if !cfg!(windows) {
        return true;
    }
    let drive = |p: &Path| match p.components().next() {
        Some(Component::Prefix(x)) => Some(x.as_os_str().to_string_lossy().to_ascii_lowercase()),
        _ => None,
    };
    matches!((drive(a), drive(b)), (Some(x), Some(y)) if x == y)
}

impl Def {
    fn new(id: impl Into<String>, title: impl Into<String>, description: impl Into<String>, method: CleanupMethod) -> Self {
        Def {
            id: id.into(),
            title: title.into(),
            description: description.into(),
            method,
            default_selected: method == CleanupMethod::Delete,
            targets: Vec::new(),
            requires_closed: None,
            shortcut: None,
        }
    }
}

fn existing(targets: Vec<Target>) -> Vec<Target> {
    targets.into_iter().filter(|t| t.root.is_dir()).collect()
}

/// Chromium keeps a "Cache" and "Code Cache" folder per profile. GPUCache
/// (compiled shaders) is deliberately left alone.
fn chromium_cache_dirs(base: &Path) -> Vec<Target> {
    let mut dirs = vec![base.to_path_buf()];
    if let Ok(rd) = fs::read_dir(base) {
        dirs.extend(rd.flatten().filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false)).map(|e| e.path()));
    }
    let mut out = Vec::new();
    for d in dirs {
        for name in ["Cache", "Code Cache"] {
            let p = d.join(name);
            if p.is_dir() {
                out.push(Target { root: p, min_age: None });
            }
        }
    }
    out
}

pub(crate) fn parse_steam_libraries(vdf: &str) -> Vec<PathBuf> {
    vdf.lines()
        .filter_map(|l| {
            let rest = l.trim().strip_prefix("\"path\"")?.trim();
            let v = rest.strip_prefix('"')?.strip_suffix('"')?;
            Some(PathBuf::from(v.replace("\\\\", "\\")))
        })
        .collect()
}

fn definitions() -> Vec<Def> {
    let mut defs = Vec::new();
    if !cfg!(windows) {
        return defs;
    }
    let local = dirs::data_local_dir();

    let mut temp = Def::new(
        "temp",
        "Temporary files",
        "Files apps left behind in your Temp folder. Only files older than a day are removed, so anything \
         in use right now is left alone.",
        CleanupMethod::Delete,
    );
    temp.targets = existing(vec![Target { root: std::env::temp_dir(), min_age: Some(DAY) }]);
    defs.push(temp);

    if let Some(local) = &local {
        let mut dumps = Def::new(
            "crash-dumps",
            "App crash dumps",
            "Memory dumps saved when apps crashed. Only useful to developers.",
            CleanupMethod::Delete,
        );
        dumps.targets = existing(vec![Target { root: local.join("CrashDumps"), min_age: None }]);
        defs.push(dumps);

        let wer = local.join(r"Microsoft\Windows\WER");
        let mut reports = Def::new(
            "error-reports",
            "Windows error reports",
            "Crash and problem reports Windows has already sent or no longer needs.",
            CleanupMethod::Delete,
        );
        reports.targets = existing(
            ["ReportArchive", "ReportQueue", "Temp"]
                .iter()
                .map(|n| Target { root: wer.join(n), min_age: None })
                .collect(),
        );
        defs.push(reports);

        const CHROMIUM: &[(&str, &str, &[&str], &str)] = &[
            ("chrome", "Google Chrome", &["chrome.exe"], r"Google\Chrome\User Data"),
            ("edge", "Microsoft Edge", &["msedge.exe"], r"Microsoft\Edge\User Data"),
            ("brave", "Brave", &["brave.exe"], r"BraveSoftware\Brave-Browser\User Data"),
            ("vivaldi", "Vivaldi", &["vivaldi.exe"], r"Vivaldi\User Data"),
            ("opera", "Opera", &["opera.exe"], r"Opera Software\Opera Stable"),
            ("opera-gx", "Opera GX", &["opera.exe"], r"Opera Software\Opera GX Stable"),
        ];
        for (id, name, exes, rel) in CHROMIUM {
            let base = local.join(rel);
            if !base.is_dir() {
                continue;
            }
            let mut d = Def::new(
                format!("browser-{id}"),
                format!("{name} cache"),
                "Saved copies of websites. Pages may load a little slower the first time afterwards. \
                 You stay logged in; history, passwords and bookmarks aren't touched.",
                CleanupMethod::Delete,
            );
            d.targets = chromium_cache_dirs(&base);
            d.requires_closed = Some((exes, name));
            defs.push(d);
        }

        let ff_profiles = local.join(r"Mozilla\Firefox\Profiles");
        if let Ok(rd) = fs::read_dir(&ff_profiles) {
            let mut d = Def::new(
                "browser-firefox",
                "Firefox cache",
                "Saved copies of websites. You stay logged in; history, passwords and bookmarks aren't touched.",
                CleanupMethod::Delete,
            );
            d.targets = existing(rd.flatten().map(|e| Target { root: e.path().join("cache2"), min_age: None }).collect());
            d.requires_closed = Some((&["firefox.exe"], "Firefox"));
            defs.push(d);
        }

        let inet = local.join(r"Microsoft\Windows\INetCache");
        if inet.is_dir() {
            let mut d = Def::new(
                "web-cache",
                "Windows web cache",
                "Web pages and pictures saved by Windows and older apps (Disk Cleanup calls these Temporary \
                 Internet Files). Anything in use is left alone.",
                CleanupMethod::Delete,
            );
            d.targets = vec![Target { root: inet, min_age: None }];
            defs.push(d);
        }

        let epic = local.join(r"EpicGamesLauncher\Saved");
        if let Ok(rd) = fs::read_dir(&epic) {
            let mut d = Def::new(
                "epic-cache",
                "Epic Games Launcher cache",
                "The launcher's saved copies of store pages and images. You stay signed in and installed games \
                 aren't touched.",
                CleanupMethod::Delete,
            );
            d.targets = rd
                .flatten()
                .filter(|e| e.file_name().to_string_lossy().to_ascii_lowercase().starts_with("webcache"))
                .flat_map(|e| chromium_cache_dirs(&e.path()))
                .collect();
            d.requires_closed = Some((&["epicgameslauncher.exe", "epicwebhelper.exe"], "the Epic Games Launcher"));
            if !d.targets.is_empty() {
                defs.push(d);
            }
        }

        let mut steam_cache = Def::new(
            "steam-cache",
            "Steam web and image cache",
            "Steam's saved copies of store pages, friends-list pictures and game artwork. Steam downloads \
             them again when it needs them. You stay signed in and games aren't touched.",
            CleanupMethod::Delete,
        );
        steam_cache.targets = chromium_cache_dirs(&local.join(r"Steam\htmlcache"));
        if let Some(root) = platform::steam_root() {
            steam_cache.targets.extend(existing(vec![Target { root: root.join(r"appcache\httpcache"), min_age: None }]));
        }
        steam_cache.requires_closed = Some((&["steam.exe", "steamwebhelper.exe"], "Steam"));
        if !steam_cache.targets.is_empty() {
            defs.push(steam_cache);
        }
    }

    if let Some(roaming) = dirs::data_dir() {
        let targets: Vec<Target> = ["discord", "discordptb", "discordcanary"]
            .iter()
            .flat_map(|n| chromium_cache_dirs(&roaming.join(n)))
            .collect();
        if !targets.is_empty() {
            let mut d = Def::new(
                "discord-cache",
                "Discord cache",
                "Pictures, videos and emoji Discord saved while you scrolled. It downloads them again when you \
                 look. You stay logged in and your messages are on Discord's servers.",
                CleanupMethod::Delete,
            );
            d.targets = targets;
            d.requires_closed = Some((&["discord.exe", "discordptb.exe", "discordcanary.exe"], "Discord"));
            defs.push(d);
        }
    }

    if let Some(local) = &local {
        let mut dirs = crate::roblox::pc::log_dirs(local);
        let downloads = local.join(r"Roblox\Downloads");
        if downloads.is_dir() {
            dirs.push(downloads);
        }
        if !dirs.is_empty() {
            let mut d = Def::new(
                "roblox",
                "Roblox logs and old downloads",
                "Log files Roblox (and Bloxstrap or Fishstrap) write every time they start, plus installer \
                 downloads Roblox no longer needs. Your games, settings and saved data are on Roblox's servers \
                 and aren't touched.",
                CleanupMethod::Delete,
            );
            d.targets = dirs.into_iter().map(|root| Target { root, min_age: None }).collect();
            d.requires_closed = Some((crate::roblox::pc::PROCESSES, "Roblox"));
            defs.push(d);
        }
    }

    if let Some(root) = platform::steam_root() {
        let mut libs = vec![root.clone()];
        if let Ok(vdf) = fs::read_to_string(root.join(r"steamapps\libraryfolders.vdf")) {
            for lib in parse_steam_libraries(&vdf) {
                if !libs.iter().any(|l| l.as_os_str().eq_ignore_ascii_case(lib.as_os_str())) {
                    libs.push(lib);
                }
            }
        }
        let mut d = Def::new(
            "steam",
            "Steam download leftovers",
            "Unfinished or paused game downloads and Steam's temporary files. A paused download starts again \
             from the beginning. Installed games are not touched.",
            CleanupMethod::Delete,
        );
        d.default_selected = false;
        d.targets = existing(
            libs.iter()
                .flat_map(|l| ["downloading", "temp"].map(|n| Target { root: l.join("steamapps").join(n), min_age: None }))
                .collect(),
        );
        d.requires_closed = Some((&["steam.exe"], "Steam"));
        defs.push(d);
    }

    defs.push(Def::new(
        "recycle-bin",
        "Recycle Bin",
        "Permanently deletes everything currently in the Recycle Bin.",
        CleanupMethod::EmptyRecycleBin,
    ));

    defs.push(Def::new(
        "old-downloads",
        "Old installers and archives in Downloads",
        format!(
            "Setup files and archives you downloaded more than {OLD_DOWNLOAD_DAYS} days ago. Pick the ones you \
             don't need; they go to the Recycle Bin, so you can still get them back."
        ),
        CleanupMethod::RecycleBin,
    ));

    let mut win = Def::new(
        "windows-cleanup",
        "Windows Update leftovers and system files",
        "Old update files, Delivery Optimization cache and previous Windows versions can take many GB, but \
         removing them needs admin rights. Windows' own cleanup does it safely.",
        CleanupMethod::WindowsTool,
    );
    win.shortcut = Some(Shortcut::StorageSettings);
    defs.push(win);

    defs
}

fn running_processes() -> HashSet<String> {
    let mut sys = sysinfo::System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    sys.processes()
        .values()
        .map(|p| p.name().to_string_lossy().to_ascii_lowercase())
        .collect()
}

fn blocked_reason(def: &Def, running: &HashSet<String>) -> Option<String> {
    let (exes, app) = def.requires_closed?;
    exes.iter().any(|e| running.contains(*e)).then(|| {
        if app == "Microsoft Edge" {
            "Close Microsoft Edge first. It often keeps running in the background; check the tray icon.".to_string()
        } else {
            format!("Close {app} first.")
        }
    })
}

struct Download {
    path: PathBuf,
    bytes: u64,
    age_days: u64,
}

fn old_downloads(now: SystemTime) -> Vec<Download> {
    let Some(dir) = dirs::download_dir() else { return Vec::new() };
    let Ok(rd) = fs::read_dir(dir) else { return Vec::new() };
    let mut out: Vec<Download> = rd
        .flatten()
        .filter_map(|e| {
            let ft = e.file_type().ok()?;
            if !ft.is_file() {
                return None;
            }
            let path = e.path();
            let ext = path.extension()?.to_string_lossy().to_ascii_lowercase();
            if !INSTALLER_EXTS.contains(&ext.as_str()) {
                return None;
            }
            let meta = e.metadata().ok()?;
            let age = age_of(&meta, now)?;
            let age_days = age.as_secs() / 86_400;
            (meta.len() >= 1024 * 1024 && age_days >= OLD_DOWNLOAD_DAYS).then_some(Download {
                path,
                bytes: meta.len(),
                age_days,
            })
        })
        .collect();
    out.sort_by_key(|d| std::cmp::Reverse(d.bytes));
    out.truncate(300);
    out
}

// ---------------------------------------------------------------- scan / run

/// Whether the Windows drive has room to keep cleaned files for a few days:
/// the same line the scan uses for "almost full".
fn room_to_hold() -> bool {
    let drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let Some(d) = disks
        .list()
        .iter()
        .find(|d| d.mount_point().to_string_lossy().trim_end_matches('\\').eq_ignore_ascii_case(&drive))
    else {
        return true;
    };
    let (free, total) = (d.available_space(), d.total_space().max(1));
    free >= 15 * GIB && free as f64 / total as f64 >= 0.10
}

const GIB: u64 = 1024 * 1024 * 1024;

/// Measures what can be cleaned. Only reads: expired copies in the holding
/// area are deleted by `purge_expired`, which the app calls itself (Ask
/// Kakusei uses this scan and must never change anything).
pub fn scan() -> CleanupScan {
    let now = SystemTime::now();
    let running = running_processes();
    let holding_dir = holding::holding_dir();
    let mut categories = Vec::new();

    for def in definitions() {
        let blocked = blocked_reason(&def, &running);
        let mut items = Vec::new();
        let (bytes, files) = match def.method {
            CleanupMethod::Delete => def.targets.iter().fold((0, 0), |(b, f), t| {
                let s = measure(t, now);
                (b + s.bytes, f + s.files)
            }),
            CleanupMethod::EmptyRecycleBin => platform::recycle_bin_usage().unwrap_or((0, 0)),
            CleanupMethod::RecycleBin => {
                let d = old_downloads(now);
                items = d
                    .iter()
                    .map(|x| CleanupItem {
                        id: x.path.to_string_lossy().to_string(),
                        name: x.path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                        bytes: x.bytes,
                        age_days: x.age_days,
                    })
                    .collect();
                (d.iter().map(|x| x.bytes).sum(), d.len() as u64)
            }
            CleanupMethod::WindowsTool => (0, 0),
        };
        if bytes == 0 && def.method != CleanupMethod::WindowsTool {
            continue;
        }
        let mut locations: Vec<String> = def.targets.iter().map(|t| t.root.to_string_lossy().to_string()).collect();
        if locations.len() > 6 {
            let more = locations.len() - 5;
            locations.truncate(5);
            locations.push(format!("…and {more} more"));
        }
        if def.method == CleanupMethod::RecycleBin {
            if let Some(d) = dirs::download_dir() {
                locations.push(d.to_string_lossy().to_string());
            }
        }
        let undoable = def.undoable(&holding_dir);
        categories.push(CleanupCategory {
            id: def.id,
            title: def.title,
            description: def.description,
            bytes,
            files,
            method: def.method,
            default_selected: def.default_selected && blocked.is_none(),
            blocked,
            locations,
            items,
            shortcut: def.shortcut.map(Into::into),
            undoable,
            requires_closed: def.requires_closed.map(|(exes, _)| exes.iter().map(|e| e.to_string()).collect()).unwrap_or_default(),
        });
    }

    let total_bytes = categories.iter().filter(|c| c.blocked.is_none()).map(|c| c.bytes).sum();
    CleanupScan { categories, total_bytes, held: holding::summary(), hold_recommended: !cfg!(windows) || room_to_hold() }
}

/// Deletes copies kept for undo whose time is up. Call when the app starts
/// and before showing the cleanup page.
pub fn purge_expired() -> (u64, u64) {
    holding::purge_expired(changes::now_unix())
}

/// "Free the space now": deletes every copy kept for undo, so those
/// cleanups can't be undone any more. The UI asks first.
pub fn free_held() -> Result<u64, String> {
    let (bytes, files) = holding::purge_all();
    if files > 0 {
        let _ = changes::record(vec![ChangeRecord::new(
            format!("Freed {} kept for undo", fmt_bytes(bytes)),
            Some("Deleted the copies earlier cleanups kept, so those cleanups can't be undone any more.".into()),
            None,
        )]);
    }
    Ok(bytes)
}

pub fn run(req: &CleanupRequest) -> Result<CleanupResult, String> {
    if !cfg!(windows) {
        return Err("Cleanup only works on Windows.".into());
    }
    let now = SystemTime::now();
    let running = running_processes();
    let defs = definitions();
    let mut result = CleanupResult::default();
    let holding_dir = holding::holding_dir();

    // One holding batch for the whole cleanup, with a folder slot per target.
    let chosen: Vec<&Def> = req.categories.iter().filter_map(|id| defs.iter().find(|d| d.id == *id)).collect();
    let held_roots: Vec<PathBuf> = chosen
        .iter()
        .filter(|d| d.method == CleanupMethod::Delete && d.undoable(&holding_dir))
        .flat_map(|d| d.targets.iter().map(|t| t.root.clone()))
        .collect();
    let mut batch = if req.keep_for_undo && !held_roots.is_empty() {
        Some(Batch::create(&held_roots).map_err(|e| {
            format!("Couldn't make room to keep the files for undo ({e}). Untick \"Keep for undo\" to delete them straight away.")
        })?)
    } else {
        None
    };
    let mut permanent = Vec::new();

    for def in chosen {
        let mut r = CategoryResult { id: def.id.clone(), title: def.title.clone(), ..Default::default() };
        if let Some(why) = blocked_reason(def, &running) {
            r.error = Some(why);
            result.categories.push(r);
            continue;
        }
        match def.method {
            CleanupMethod::Delete => {
                let hold = batch.as_mut().filter(|_| def.undoable(&holding_dir));
                if hold.is_none() {
                    permanent.push(def.title.clone());
                }
                let mut hold = hold;
                for t in &def.targets {
                    match check_safe_root(&t.root) {
                        Ok(()) => {
                            let s = match hold.as_deref_mut() {
                                Some(b) => {
                                    let slot = held_roots.iter().position(|r| r == &t.root).expect("root listed");
                                    hold_contents(t, now, b, slot)
                                }
                                None => delete_contents(t, now),
                            };
                            r.freed_bytes += s.bytes;
                            r.deleted_files += s.files;
                            r.skipped_files += s.skipped;
                        }
                        Err(e) => r.error = Some(e),
                    }
                }
            }
            CleanupMethod::EmptyRecycleBin => {
                let (bytes, items) = platform::recycle_bin_usage().unwrap_or((0, 0));
                match platform::empty_recycle_bin() {
                    Ok(()) => {
                        r.freed_bytes = bytes;
                        r.deleted_files = items;
                        permanent.push(def.title.clone());
                    }
                    Err(e) if bytes > 0 => r.error = Some(e),
                    Err(_) => {}
                }
            }
            CleanupMethod::RecycleBin => {
                let wanted: HashSet<&str> = req.download_ids.iter().map(String::as_str).collect();
                for d in old_downloads(now) {
                    if !wanted.contains(d.path.to_string_lossy().as_ref()) {
                        continue;
                    }
                    match trash::delete(&d.path) {
                        Ok(()) => {
                            r.freed_bytes += d.bytes;
                            r.deleted_files += 1;
                        }
                        Err(_) => r.skipped_files += 1,
                    }
                }
            }
            CleanupMethod::WindowsTool => continue,
        }
        result.freed_bytes += r.freed_bytes;
        result.deleted_files += r.deleted_files;
        result.skipped_files += r.skipped_files;
        result.categories.push(r);
    }

    let held = match batch.map(Batch::finish) {
        Some(Ok(b)) => b,
        Some(Err(e)) => return Err(format!("Couldn't save the list of files kept for undo: {e}")),
        None => None,
    };
    if result.deleted_files > 0 {
        let mut detail = result
            .categories
            .iter()
            .filter(|c| c.freed_bytes > 0)
            .map(|c| format!("{}: {}", c.title, fmt_bytes(c.freed_bytes)))
            .collect::<Vec<_>>()
            .join(" · ");
        if let Some(b) = &held {
            detail.push_str(&format!(
                ". {} is kept for {} days so this can be undone; the space comes back after that.",
                fmt_bytes(b.bytes()),
                holding::KEEP_DAYS
            ));
        }
        let permanent: Vec<&String> = permanent.iter().filter(|t| {
            result.categories.iter().any(|c| &c.title == *t && c.freed_bytes > 0)
        }).collect();
        if !permanent.is_empty() && held.is_some() {
            detail.push_str(&format!(
                " Undo can't bring back: {}.",
                permanent.iter().map(|t| t.as_str()).collect::<Vec<_>>().join(", ")
            ));
        }
        let mut rec = ChangeRecord::new(
            format!("Cleaned up {}", fmt_bytes(result.freed_bytes)),
            Some(detail),
            held.as_ref().map(|b| UndoData::CleanupHolding { batch: b.id.clone() }),
        );
        rec.undo_until_unix = held.as_ref().map(Batch::expires_unix);
        // If the history can't be saved, `record` puts the held files back
        // (nothing is left that can't be undone); deleted ones are gone either way.
        match changes::record(vec![rec]) {
            Ok(r) => result.change_id = r.into_iter().next().map(|r| r.id),
            Err(e) if held.is_some() => return Err(e),
            Err(_) => {}
        }
    }
    result.held_bytes = held.as_ref().map_or(0, Batch::bytes);
    result.undo_until_unix = held.as_ref().map(Batch::expires_unix);
    Ok(result)
}

// ---------------------------------------------------------------- engine

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub(crate) struct Stats {
    pub bytes: u64,
    pub files: u64,
    pub skipped: u64,
}

/// How old a file is, by its *newest* timestamp. On Windows the created time
/// counts too, so freshly extracted files with old modified dates are young.
fn age_of(meta: &fs::Metadata, now: SystemTime) -> Option<Duration> {
    let mut newest = meta.modified().ok()?;
    if cfg!(windows) {
        if let Ok(c) = meta.created() {
            newest = newest.max(c);
        }
    }
    now.duration_since(newest).ok()
}

fn old_enough(meta: &fs::Metadata, min_age: Option<Duration>, now: SystemTime) -> bool {
    match min_age {
        None => true,
        Some(min) => age_of(meta, now).is_some_and(|a| a >= min),
    }
}

pub(crate) fn check_safe_root(root: &Path) -> Result<(), String> {
    let refuse = |why: &str| Err(format!("Refused to clean {}: {why}", root.display()));
    if !root.is_absolute() {
        return refuse("not an absolute path");
    }
    if root.components().any(|c| matches!(c, Component::ParentDir)) {
        return refuse("path contains ..");
    }
    if root.components().filter(|c| matches!(c, Component::Normal(_))).count() < 3 {
        return refuse("too close to the top of the drive");
    }
    let meta = fs::symlink_metadata(root).map_err(|e| format!("{}: {e}", root.display()))?;
    if meta.file_type().is_symlink() || !meta.is_dir() {
        return refuse("not a real folder");
    }

    let env_dir = |k: &str| std::env::var_os(k).map(PathBuf::from);
    let protected = [
        dirs::home_dir(),
        dirs::data_local_dir(),
        dirs::data_dir(),
        dirs::download_dir(),
        dirs::desktop_dir(),
        dirs::document_dir(),
        dirs::picture_dir(),
        dirs::video_dir(),
        dirs::audio_dir(),
        env_dir("WINDIR"),
        env_dir("ProgramFiles"),
        env_dir("ProgramFiles(x86)"),
        env_dir("ProgramData"),
    ];
    for p in protected.into_iter().flatten() {
        if path_starts_with(&p, root) {
            return refuse("it is, or contains, an important folder");
        }
    }
    Ok(())
}

/// Case-insensitive on Windows, exact elsewhere.
fn path_starts_with(path: &Path, prefix: &Path) -> bool {
    if cfg!(windows) {
        let norm = |p: &Path| p.to_string_lossy().to_lowercase().trim_end_matches(['\\', '/']).to_string();
        let (p, pre) = (norm(path), norm(prefix));
        p == pre || p.starts_with(&format!("{pre}\\"))
    } else {
        path.starts_with(prefix)
    }
}

pub(crate) fn measure(t: &Target, now: SystemTime) -> Stats {
    fn walk(dir: &Path, t: &Target, now: SystemTime, st: &mut Stats, depth: usize) {
        if depth > MAX_DEPTH {
            return;
        }
        let Ok(rd) = fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                walk(&e.path(), t, now, st, depth + 1);
            } else if let Ok(m) = e.metadata() {
                if old_enough(&m, t.min_age, now) {
                    st.bytes += m.len();
                    st.files += 1;
                }
            }
        }
    }
    let mut st = Stats::default();
    walk(&t.root, t, now, &mut st, 0);
    st
}

fn remove_file_forcing(path: &Path) -> std::io::Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
            // Read-only files can't be deleted on Windows until the flag is cleared.
            let mut perm = fs::metadata(path)?.permissions();
            if perm.readonly() {
                #[allow(clippy::permissions_set_readonly_false)]
                perm.set_readonly(false);
                fs::set_permissions(path, perm)?;
                fs::remove_file(path)
            } else {
                Err(e)
            }
        }
        other => other,
    }
}

/// Deletes eligible files under `t.root` (never the root itself) and removes
/// folders that end up empty. Files in use just fail and are counted as skipped.
pub(crate) fn delete_contents(t: &Target, now: SystemTime) -> Stats {
    clean_with(t, now, &mut |path, _rel, _len| remove_file_forcing(path))
}

/// Like `delete_contents`, but moves each file into the holding batch (in
/// folder slot `slot`) so it can be put back. A file that can't be moved
/// (in use, or on another drive) stays where it is.
pub(crate) fn hold_contents(t: &Target, now: SystemTime, batch: &mut Batch, slot: usize) -> Stats {
    clean_with(t, now, &mut |path, rel, len| batch.take(slot, rel, path, len))
}

type Dispose<'a> = dyn FnMut(&Path, &Path, u64) -> std::io::Result<()> + 'a;

fn clean_with(t: &Target, now: SystemTime, dispose: &mut Dispose) -> Stats {
    fn clean(dir: &Path, t: &Target, now: SystemTime, st: &mut Stats, depth: usize, dispose: &mut Dispose) -> bool {
        if depth > MAX_DEPTH {
            return false;
        }
        let Ok(rd) = fs::read_dir(dir) else {
            st.skipped += 1;
            return false;
        };
        let mut empty = true;
        for e in rd.flatten() {
            let path = e.path();
            let (Ok(ft), Ok(meta)) = (e.file_type(), e.metadata()) else {
                empty = false;
                continue;
            };
            if ft.is_symlink() {
                empty = false;
                continue;
            }
            if ft.is_dir() {
                let was_old = old_enough(&meta, t.min_age, now);
                let before = st.files;
                let now_empty = clean(&path, t, now, st, depth + 1, dispose);
                let emptied_by_us = st.files > before;
                if now_empty && (was_old || emptied_by_us) && fs::remove_dir(&path).is_ok() {
                    continue;
                }
                empty = false;
            } else if old_enough(&meta, t.min_age, now) {
                let rel = path.strip_prefix(&t.root).unwrap_or(&path);
                match dispose(&path, rel, meta.len()) {
                    Ok(()) => {
                        st.bytes += meta.len();
                        st.files += 1;
                    }
                    Err(_) => {
                        st.skipped += 1;
                        empty = false;
                    }
                }
            } else {
                empty = false;
            }
        }
        empty
    }
    let mut st = Stats::default();
    if check_safe_root(&t.root).is_ok() {
        clean(&t.root, t, now, &mut st, 0, dispose);
    }
    st
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn file(path: &Path, bytes: usize, age: Duration) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut f = fs::File::create(path).unwrap();
        f.write_all(&vec![7u8; bytes]).unwrap();
        // Back-date both timestamps: on Windows age_of() also looks at the
        // created time, which would otherwise be "just now".
        let when = SystemTime::now() - age;
        let times = fs::FileTimes::new().set_modified(when);
        #[cfg(windows)]
        let times = std::os::windows::fs::FileTimesExt::set_created(times, when);
        f.set_times(times).unwrap();
    }

    fn root() -> (tempfile::TempDir, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let r = tmp.path().join("a").join("b").join("cache");
        fs::create_dir_all(&r).unwrap();
        (tmp, r)
    }

    #[test]
    fn deletes_only_old_files_and_empty_folders() {
        let (_tmp, r) = root();
        file(&r.join("old.tmp"), 1000, 3 * DAY);
        file(&r.join("new.tmp"), 500, Duration::from_secs(60));
        file(&r.join("sub/deeper/old.bin"), 2000, 2 * DAY);
        file(&r.join("mixed/new.bin"), 10, Duration::ZERO);
        file(&r.join("mixed/old.bin"), 10, 5 * DAY);
        let t = Target { root: r.clone(), min_age: Some(DAY) };
        let now = SystemTime::now();

        assert_eq!(measure(&t, now), Stats { bytes: 3010, files: 3, skipped: 0 });
        let st = delete_contents(&t, now);
        assert_eq!((st.bytes, st.files), (3010, 3));
        assert!(!r.join("old.tmp").exists());
        assert!(r.join("new.tmp").exists(), "young files survive");
        assert!(!r.join("sub").exists(), "emptied folders are removed");
        assert!(r.join("mixed/new.bin").exists());
        assert!(r.exists(), "the root itself is never removed");
    }

    #[cfg(unix)]
    #[test]
    fn never_follows_links_out_of_the_root() {
        let (tmp, r) = root();
        let outside = tmp.path().join("precious");
        file(&outside.join("photo.jpg"), 100, 10 * DAY);
        std::os::unix::fs::symlink(&outside, r.join("link-to-precious")).unwrap();
        std::os::unix::fs::symlink(outside.join("photo.jpg"), r.join("link-to-photo")).unwrap();
        let st = delete_contents(&Target { root: r.clone(), min_age: None }, SystemTime::now());
        assert_eq!(st.files, 0);
        assert!(outside.join("photo.jpg").exists());
    }

    #[test]
    fn refuses_dangerous_roots() {
        assert!(check_safe_root(Path::new("relative/path/here")).is_err());
        assert!(check_safe_root(Path::new("/")).is_err());
        #[cfg(unix)]
        assert!(check_safe_root(Path::new("/tmp")).is_err(), "too shallow");
        if let Some(home) = dirs::home_dir() {
            assert!(check_safe_root(&home).is_err(), "home");
            if let Some(parent) = home.parent() {
                assert!(check_safe_root(parent).is_err(), "ancestor of home");
            }
        }
        if let Some(local) = dirs::data_local_dir() {
            if local.is_dir() {
                assert!(check_safe_root(&local).is_err(), "AppData\\Local itself");
            }
        }
        let (_tmp, r) = root();
        assert!(check_safe_root(&r).is_ok());
        assert!(check_safe_root(&r.join("..").join("cache")).is_err(), "no .. tricks");
    }

    #[cfg(unix)]
    #[test]
    fn refuses_a_root_that_is_a_link() {
        let (tmp, r) = root();
        let link = tmp.path().join("a").join("b").join("linked");
        std::os::unix::fs::symlink(&r, &link).unwrap();
        assert!(check_safe_root(&link).is_err());
    }

    #[test]
    fn parses_steam_library_folders() {
        let vdf = r#""libraryfolders"
{
	"0"
	{
		"path"		"C:\\Program Files (x86)\\Steam"
		"label"		""
	}
	"1"
	{
		"path"		"D:\\SteamLibrary"
	}
}"#;
        assert_eq!(
            parse_steam_libraries(vdf),
            vec![PathBuf::from(r"C:\Program Files (x86)\Steam"), PathBuf::from(r"D:\SteamLibrary")]
        );
    }

    #[test]
    fn holding_moves_files_aside_and_undo_puts_them_back() {
        crate::changes::tests::with_temp_data_dir(|| {
            let (_tmp, r) = root();
            file(&r.join("old.tmp"), 1000, 3 * DAY);
            file(&r.join("new.tmp"), 500, Duration::from_secs(60));
            file(&r.join("sub/old.bin"), 2000, 2 * DAY);
            let t = Target { root: r.clone(), min_age: Some(DAY) };

            let mut b = Batch::create(std::slice::from_ref(&r)).unwrap();
            let st = hold_contents(&t, SystemTime::now(), &mut b, 0);
            assert_eq!((st.bytes, st.files), (3000, 2));
            assert!(!r.join("old.tmp").exists() && !r.join("sub").exists(), "moved aside, empty folder removed");
            assert!(r.join("new.tmp").exists(), "young files are never touched");
            let b = b.finish().unwrap().unwrap();
            assert_eq!(b.bytes(), 3000);

            let back = holding::restore(&b.id).unwrap();
            assert_eq!((back.files, back.bytes), (2, 3000));
            assert_eq!(fs::metadata(r.join("sub/old.bin")).unwrap().len(), 2000);
        });
    }

    #[test]
    fn requests_from_older_versions_keep_files_for_undo() {
        let r: CleanupRequest = serde_json::from_str(r#"{"categories":["temp"],"downloadIds":[]}"#).unwrap();
        assert!(r.keep_for_undo);
    }

    #[test]
    fn drives_compare_by_letter() {
        if cfg!(windows) {
            assert!(same_drive(Path::new(r"C:\Users\a\AppData"), Path::new(r"c:\x")));
            assert!(!same_drive(Path::new(r"D:\SteamLibrary"), Path::new(r"C:\x")));
        } else {
            assert!(same_drive(Path::new("/a"), Path::new("/b")));
        }
    }

    #[cfg(not(windows))]
    #[test]
    fn cleanup_refuses_off_windows() {
        assert!(run(&CleanupRequest { categories: vec!["temp".into()], ..Default::default() }).is_err());
        assert!(scan().categories.is_empty());
    }
}
