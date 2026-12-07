//! Devices: see all your PCs from any of them.
//!
//! Each PC that has your device key writes an encrypted check-in file to a
//! folder you already sync between them (OneDrive, iCloud Drive, Dropbox,
//! Google Drive). Any PC with the key reads them all into one list. No
//! Kakusei server is involved, and the folder is useless without the key.
//!
//! Tracking is visible on purpose: each tracked PC says so on its Devices
//! page, and the background check-in is a named task in Task Scheduler. It
//! only reports; nothing can be done to a device remotely.
//!
//! Location and public IP are off unless the person at that PC turns them on
//! there; every device shows what the others share.

pub mod key;
pub mod location;
pub mod task;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub use key::DeviceKey;
pub use location::{Location, LocationSharing, LocationSource};
pub use task::TaskState;

use crate::changes::{data_dir, now_unix};
use crate::phone::checkin::{self, CheckIn};

/// Name of the device key in [`crate::secret`].
pub const KEY_SECRET: &str = "device-key";
/// Made inside the synced folder the user picks.
pub const SUBFOLDER: &str = "Kakusei Devices";
const EXT: &str = "kdev";
const MAX_FILE: u64 = 64 * 1024;
const NEW_DEVICE_ALERT_SECS: i64 = 24 * 3600;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub device_id: String,
    /// The synced folder picked by the user (check-ins go in its `Kakusei Devices`).
    pub folder: String,
    /// Name this device reports, if not the computer name.
    pub nickname: Option<String>,
    pub share_public_ip: bool,
    /// Off unless turned on at this PC.
    #[serde(default)]
    pub share_location: bool,
    pub interval_minutes: u32,
    pub last_checkin_unix: Option<i64>,
    pub last_error: Option<String>,
    /// Where this PC last was, reported again when Windows can't tell right now.
    #[serde(default)]
    pub last_location: Option<Location>,
    /// Devices this PC has seen, and when it first saw them.
    #[serde(default)]
    pub known: BTreeMap<String, i64>,
    /// Devices removed from the list, and when.
    #[serde(default)]
    pub removed: BTreeMap<String, i64>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DeviceKind {
    Desktop,
    Laptop,
}

/// What a device reports about itself (encrypted in its check-in file).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceReport {
    pub id: String,
    pub name: String,
    pub computer_name: String,
    pub user: String,
    pub kind: DeviceKind,
    pub os: String,
    pub app_version: String,
    pub at_unix: i64,
    pub interval_minutes: u32,
    pub uptime_secs: u64,
    pub cpu: String,
    pub ram_total_bytes: u64,
    pub ram_used_percent: u8,
    pub disk_total_bytes: u64,
    pub disk_free_bytes: u64,
    pub battery_percent: Option<u8>,
    pub charging: Option<bool>,
    pub network: Option<String>,
    pub local_ip: Option<String>,
    pub public_ip: Option<String>,
    pub health_score: Option<u8>,
    pub problems: u32,
    pub top_problem: Option<String>,
    /// Only when the device shares its location (`sharing.location`).
    #[serde(default)]
    pub location: Option<Location>,
    /// What this device chose to share.
    #[serde(default)]
    pub sharing: Sharing,
}

/// The permissions a device gave, shown to every device on the list.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Sharing {
    pub location: LocationSharing,
    pub public_ip: bool,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum AlertLevel {
    Critical,
    Warning,
    Info,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Alert {
    pub level: AlertLevel,
    pub text: String,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Presence {
    /// Checked in when expected.
    Online,
    /// A couple of check-ins missed (asleep, no internet, sync behind).
    Late,
    /// Not heard from in a long time.
    Offline,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceView {
    pub report: DeviceReport,
    pub this_device: bool,
    pub presence: Presence,
    pub seen_ago_secs: i64,
    pub alerts: Vec<Alert>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Dashboard {
    pub enrolled: bool,
    pub folder: Option<String>,
    pub devices: Vec<DeviceView>,
    /// Check-in files that aren't from this key (other key, damaged, or planted).
    pub unreadable: u32,
    /// iPhones reporting through the Kakusei Shortcut (not key-protected).
    pub phones: Vec<CheckIn>,
    pub phone_folder: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderChoice {
    pub path: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DevicesStatus {
    pub enrolled: bool,
    pub device_id: Option<String>,
    pub key_fingerprint: Option<String>,
    pub computer_name: String,
    pub settings: Option<Settings>,
    pub folder_choices: Vec<FolderChoice>,
    pub task: TaskState,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnrollRequest {
    pub key: String,
    pub folder: String,
    pub nickname: Option<String>,
    pub share_public_ip: bool,
    #[serde(default)]
    pub share_location: bool,
    pub interval_minutes: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsUpdate {
    pub nickname: Option<String>,
    pub share_public_ip: bool,
    #[serde(default)]
    pub share_location: bool,
    pub interval_minutes: u32,
}

// ---------------------------------------------------------------- storage

fn settings_path() -> PathBuf {
    data_dir().join("devices.json")
}

pub fn load_settings() -> Option<Settings> {
    serde_json::from_str(&fs::read_to_string(settings_path()).ok()?).ok()
}

fn save_settings(s: &Settings) -> Result<(), String> {
    let p = settings_path();
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(|e| format!("Couldn't create {}: {e}", d.display()))?;
    }
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(s).unwrap_or_default()).map_err(|e| format!("Couldn't save {}: {e}", p.display()))?;
    fs::rename(&tmp, &p).map_err(|e| format!("Couldn't save {}: {e}", p.display()))
}

fn load_key() -> Option<DeviceKey> {
    DeviceKey::parse(&crate::secret::load(KEY_SECRET)?).ok()
}

fn share_dir(folder: &str) -> PathBuf {
    Path::new(folder).join(SUBFOLDER)
}

fn valid_id(id: &str) -> bool {
    id.len() == 32 && id.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

/// Writes this device's sealed check-in.
pub fn write_checkin(dir: &Path, key: &DeviceKey, report: &DeviceReport) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    let plain = serde_json::to_vec(report).map_err(|e| e.to_string())?;
    let (nonce, data) = key.seal(&report.id, &plain)?;
    let file = serde_json::json!({ "kakusei": "device", "v": 1, "id": report.id, "nonce": nonce, "data": data });
    let path = dir.join(format!("{}.{EXT}", report.id));
    let tmp = dir.join(format!("{}.tmp", report.id));
    fs::write(&tmp, serde_json::to_vec(&file).unwrap_or_default()).map_err(|e| format!("Couldn't write to {}: {e}", dir.display()))?;
    fs::rename(&tmp, &path).map_err(|e| format!("Couldn't write to {}: {e}", dir.display()))?;
    Ok(path)
}

/// Every check-in in `dir` this key can open, and how many it couldn't.
pub fn read_checkins(dir: &Path, key: &DeviceKey) -> (Vec<DeviceReport>, u32) {
    let Ok(entries) = fs::read_dir(dir) else { return (vec![], 0) };
    let mut out = Vec::new();
    let mut unreadable = 0;
    for e in entries.flatten() {
        let path = e.path();
        if path.extension().and_then(|x| x.to_str()) != Some(EXT) {
            continue;
        }
        match read_one(&path, key) {
            Some(r) => out.push(r),
            None => unreadable += 1,
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()).then(a.id.cmp(&b.id)));
    (out, unreadable)
}

fn read_one(path: &Path, key: &DeviceKey) -> Option<DeviceReport> {
    if fs::metadata(path).ok()?.len() > MAX_FILE {
        return None;
    }
    let v: Value = serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    let s = |k: &str| v.get(k).and_then(Value::as_str);
    if s("kakusei") != Some("device") || v.get("v").and_then(Value::as_u64) != Some(1) {
        return None;
    }
    let id = s("id")?;
    // The file name, the id it claims and the id it was sealed for must all match.
    if !valid_id(id) || path.file_stem().and_then(|n| n.to_str()) != Some(id) {
        return None;
    }
    let plain = key.open(id, s("nonce")?, s("data")?)?;
    let mut report: DeviceReport = serde_json::from_slice(&plain).ok()?;
    if report.location.as_ref().is_some_and(|l| !l.is_valid()) {
        report.location = None;
    }
    (report.id == id).then_some(report)
}

// ---------------------------------------------------------------- collecting

/// Gathers this device's report (runs the 2-second PC scan, and asks Windows
/// where it is if location is shared). Also returns the location to
/// remember as "last known".
pub fn collect(settings: &Settings) -> (DeviceReport, Option<Location>) {
    let (location, location_state, keep) = location::resolve(settings.share_location, location::current, settings.last_location.as_ref());
    let scan = crate::scan();
    let s = &scan.snapshot;
    let computer_name = computer_name();
    let system_disk = s.disks.iter().find(|d| d.is_system).or(s.disks.first());
    let power = s.power.as_ref();
    let link = crate::network::current_link();
    let network = link.as_ref().map(|l| match (&l.kind, l.wifi.as_ref().and_then(|w| w.ssid.clone())) {
        (crate::network::LinkKind::Wifi, Some(ssid)) => format!("Wi-Fi \"{ssid}\""),
        (crate::network::LinkKind::Wifi, None) => "Wi-Fi".to_string(),
        (crate::network::LinkKind::Ethernet, _) => "Ethernet".to_string(),
        (crate::network::LinkKind::Vpn, _) => "VPN".to_string(),
        (crate::network::LinkKind::Other, _) => l.adapter.clone(),
    });
    let problems = scan
        .findings
        .iter()
        .filter(|f| matches!(f.severity, crate::Severity::Critical | crate::Severity::Warning))
        .collect::<Vec<_>>();
    let report = DeviceReport {
        id: settings.device_id.clone(),
        name: settings.nickname.clone().filter(|n| !n.trim().is_empty()).unwrap_or_else(|| computer_name.clone()),
        computer_name,
        user: std::env::var("USERNAME").or_else(|_| std::env::var("USER")).unwrap_or_default(),
        kind: if power.is_some_and(|p| p.has_battery) { DeviceKind::Laptop } else { DeviceKind::Desktop },
        os: format!("{} {}", s.os.name, s.os.version).trim().to_string(),
        app_version: crate::VERSION.to_string(),
        at_unix: now_unix() as i64,
        interval_minutes: settings.interval_minutes,
        uptime_secs: s.uptime_secs,
        cpu: s.cpu.brand.clone(),
        ram_total_bytes: s.memory.total_bytes,
        ram_used_percent: if s.memory.total_bytes > 0 {
            (s.memory.used_bytes as f64 / s.memory.total_bytes as f64 * 100.0).round() as u8
        } else {
            0
        },
        disk_total_bytes: system_disk.map(|d| d.total_bytes).unwrap_or(0),
        disk_free_bytes: system_disk.map(|d| d.available_bytes).unwrap_or(0),
        battery_percent: power.and_then(|p| p.battery_percent).filter(|_| power.is_some_and(|p| p.has_battery)),
        charging: power.filter(|p| p.has_battery).and_then(|p| p.on_battery.map(|b| !b)),
        network,
        local_ip: local_ip(),
        public_ip: if settings.share_public_ip { public_ip() } else { None },
        health_score: Some(scan.score),
        problems: problems.len() as u32,
        top_problem: problems.first().map(|f| f.title.clone()),
        location,
        sharing: Sharing { location: location_state, public_ip: settings.share_public_ip },
    };
    (report, keep)
}

fn computer_name() -> String {
    std::env::var("COMPUTERNAME").ok().or_else(sysinfo::System::host_name).unwrap_or_else(|| "This PC".into())
}

/// The address this PC uses on its local network. Sends nothing.
fn local_ip() -> Option<String> {
    let sock = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("1.1.1.1:80").ok()?;
    let ip = sock.local_addr().ok()?.ip();
    (!ip.is_unspecified()).then(|| ip.to_string())
}

/// Asks a public "what's my IP" service. Only when the user turned it on.
fn public_ip() -> Option<String> {
    std::thread::spawn(|| {
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().ok()?;
        rt.block_on(async {
            crate::assistant::ensure_tls();
            let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(6)).build().ok()?;
            let text = client.get("https://api.ipify.org").send().await.ok()?.text().await.ok()?;
            let ip: std::net::IpAddr = text.trim().parse().ok()?;
            Some(ip.to_string())
        })
    })
    .join()
    .ok()
    .flatten()
}

// ---------------------------------------------------------------- dashboard

fn presence(age: i64, interval_minutes: u32) -> Presence {
    let interval = interval_minutes.max(5) as i64 * 60;
    if age <= interval * 3 / 2 + 300 {
        Presence::Online
    } else if age <= (interval * 4).max(3 * 3600) {
        Presence::Late
    } else {
        Presence::Offline
    }
}

fn ago_text(secs: i64) -> String {
    let secs = secs.max(0);
    match secs {
        0..=89 => "a minute".into(),
        90..=3599 => format!("{} minutes", (secs + 30) / 60),
        3600..=5399 => "an hour".into(),
        5400..=86_399 => format!("{} hours", (secs + 1800) / 3600),
        86_400..=129_599 => "a day".into(),
        _ => format!("{} days", (secs + 43_200) / 86_400),
    }
}

fn version_tuple(v: &str) -> (u32, u32, u32) {
    let mut p = v.split('.').map(|x| x.trim().parse::<u32>().unwrap_or(0));
    (p.next().unwrap_or(0), p.next().unwrap_or(0), p.next().unwrap_or(0))
}

/// Alerts for one device, most serious first.
fn alerts_for(r: &DeviceReport, presence: Presence, age: i64, first_seen: Option<i64>, now: i64, came_back: bool) -> Vec<Alert> {
    let mut out = Vec::new();
    let mut add = |level, text: String| out.push(Alert { level, text });
    if came_back {
        add(AlertLevel::Critical, "Checked in again after you removed it, so it still has your key. If it isn't yours, change your key.".into());
    }
    match presence {
        Presence::Offline => add(AlertLevel::Warning, format!("Hasn't checked in for {}. It may be off, asleep or offline.", ago_text(age))),
        Presence::Late => add(AlertLevel::Info, format!("Last checked in {} ago.", ago_text(age))),
        Presence::Online => {}
    }
    if r.disk_total_bytes > 0 {
        let pct = r.disk_free_bytes as f64 / r.disk_total_bytes as f64 * 100.0;
        if pct < 5.0 {
            add(AlertLevel::Critical, format!("Almost out of disk space ({pct:.0}% free)."));
        } else if pct < 10.0 {
            add(AlertLevel::Warning, format!("Low on disk space ({pct:.0}% free)."));
        }
    }
    if let (Some(b), Some(false)) = (r.battery_percent, r.charging) {
        if b <= 15 {
            add(AlertLevel::Warning, format!("Battery at {b}% and not charging."));
        }
    }
    if let Some(score) = r.health_score {
        if score < 50 {
            add(AlertLevel::Warning, format!("Health score {score}. Run a scan on it to see why."));
        }
    }
    if r.sharing.location == LocationSharing::Blocked {
        add(AlertLevel::Info, "Shares its location, but Windows location is turned off on it.".into());
    }
    if version_tuple(&r.app_version) < version_tuple(crate::VERSION) {
        add(AlertLevel::Info, format!("Has an older Kakusei ({}). Open Kakusei on it to update.", r.app_version));
    }
    if let Some(first) = first_seen {
        if first > 0 && now - first < NEW_DEVICE_ALERT_SECS {
            add(AlertLevel::Info, "New: joined your device list in the last day.".into());
        }
    }
    out.sort_by_key(|a| a.level);
    out
}

/// Builds the device list from the shared folder. Updates `settings.known`.
pub fn build_dashboard(settings: &mut Settings, key: &DeviceKey, now: i64) -> Dashboard {
    let dir = share_dir(&settings.folder);
    let (reports, unreadable) = read_checkins(&dir, key);
    let mut devices = Vec::new();
    for r in reports {
        let removed_at = settings.removed.get(&r.id).copied();
        let came_back = removed_at.is_some_and(|t| r.at_unix > t);
        if removed_at.is_some() && !came_back {
            continue;
        }
        let this_device = r.id == settings.device_id;
        let first_seen = *settings.known.entry(r.id.clone()).or_insert(now);
        let age = (now - r.at_unix).max(0);
        let p = presence(age, r.interval_minutes);
        let alerts = alerts_for(&r, p, age, (!this_device).then_some(first_seen), now, came_back);
        devices.push(DeviceView { report: r, this_device, presence: p, seen_ago_secs: age, alerts });
    }
    // This device first, then the ones that need attention.
    devices.sort_by_key(|d| (!d.this_device, d.alerts.first().map(|a| a.level as u8).unwrap_or(9)));
    let phones = checkin::latest();
    Dashboard {
        enrolled: true,
        folder: Some(dir.display().to_string()),
        devices,
        unreadable,
        phones: latest_per_phone(phones.checkins),
        phone_folder: phones.folder,
    }
}

/// Newest check-in for each iPhone.
fn latest_per_phone(all: Vec<CheckIn>) -> Vec<CheckIn> {
    let mut seen = std::collections::HashSet::new();
    all.into_iter().filter(|c| seen.insert(c.device.clone().unwrap_or_default())).collect()
}

// ---------------------------------------------------------------- public API

pub fn folder_choices() -> Vec<FolderChoice> {
    let mut out: Vec<FolderChoice> = Vec::new();
    let mut push = |path: PathBuf, label: &str| {
        if path.is_dir() && !out.iter().any(|c| Path::new(&c.path) == path) {
            out.push(FolderChoice { path: path.display().to_string(), label: label.to_string() });
        }
    };
    if let Some(d) = std::env::var_os("KAKUSEI_DEVICES_DIR") {
        push(PathBuf::from(d), "Test folder");
    }
    for (var, label) in [("OneDriveConsumer", "OneDrive"), ("OneDrive", "OneDrive"), ("OneDriveCommercial", "OneDrive (work or school)")] {
        if let Some(d) = std::env::var_os(var) {
            push(PathBuf::from(d), label);
        }
    }
    if let Some(home) = dirs::home_dir() {
        push(home.join("OneDrive"), "OneDrive");
        push(home.join("iCloudDrive"), "iCloud Drive");
        push(home.join("Dropbox"), "Dropbox");
        push(home.join("Google Drive"), "Google Drive");
        push(home.join("My Drive"), "Google Drive");
    }
    #[cfg(windows)]
    for letter in b'D'..=b'Z' {
        push(PathBuf::from(format!("{}:\\My Drive", letter as char)), "Google Drive");
    }
    out
}

pub fn status(exe: Option<&str>) -> DevicesStatus {
    let settings = load_settings();
    let key = load_key();
    let enrolled = settings.is_some() && key.is_some();
    DevicesStatus {
        enrolled,
        device_id: settings.as_ref().map(|s| s.device_id.clone()),
        key_fingerprint: key.as_ref().map(DeviceKey::fingerprint),
        computer_name: computer_name(),
        settings,
        folder_choices: folder_choices(),
        task: task::state(exe),
    }
}

pub fn new_key() -> Result<String, String> {
    Ok(DeviceKey::generate()?.to_text())
}

fn check_interval(m: u32) -> Result<u32, String> {
    if [15, 30, 60, 180].contains(&m) {
        Ok(m)
    } else {
        Err("Check-in interval must be 15, 30, 60 or 180 minutes.".into())
    }
}

fn clean_nickname(n: Option<String>) -> Result<Option<String>, String> {
    let n = n.map(|n| n.trim().to_string()).filter(|n| !n.is_empty());
    if n.as_ref().is_some_and(|n| n.chars().count() > 40) {
        return Err("Keep the device name to 40 characters or fewer.".into());
    }
    Ok(n)
}

/// Turns tracking on for this device: saves the key, checks in now, and sets
/// up the background check-in (`exe` is this Kakusei.exe).
pub fn enroll(req: EnrollRequest, exe: Option<&str>) -> Result<DevicesStatus, String> {
    let key = DeviceKey::parse(&req.key)?;
    let folder = req.folder.trim().to_string();
    if folder.is_empty() || !Path::new(&folder).is_dir() {
        return Err("Pick a folder that exists and syncs between your devices (for example OneDrive).".into());
    }
    let dir = share_dir(&folder);
    let (existing, unreadable) = read_checkins(&dir, &key);
    if existing.is_empty() && unreadable > 0 {
        return Err(format!(
            "This key doesn't match the {unreadable} device(s) already in {}. Check the key for typos, or use the key from the device you set up first.",
            dir.display()
        ));
    }
    let previous = load_settings();
    let mut settings = Settings {
        device_id: previous.as_ref().map(|s| s.device_id.clone()).filter(|id| valid_id(id)).unwrap_or_else(|| uuid::Uuid::new_v4().simple().to_string()),
        folder,
        nickname: clean_nickname(req.nickname)?,
        share_public_ip: req.share_public_ip,
        share_location: req.share_location,
        interval_minutes: check_interval(req.interval_minutes)?,
        last_checkin_unix: None,
        last_error: None,
        last_location: None,
        known: BTreeMap::new(),
        removed: BTreeMap::new(),
    };
    // Devices already there aren't "new".
    for r in &existing {
        settings.known.insert(r.id.clone(), 0);
    }
    settings.known.insert(settings.device_id.clone(), 0);
    crate::secret::save(KEY_SECRET, &key.to_text())?;
    save_settings(&settings)?;
    checkin_now()?;
    if let Some(exe) = exe {
        if let Err(e) = task::register(exe, settings.interval_minutes) {
            let mut s = load_settings().unwrap_or(settings);
            s.last_error = Some(e.clone());
            save_settings(&s)?;
            return Err(format!("{e} Check-ins only happen while Kakusei is open."));
        }
    }
    Ok(status(exe))
}

pub fn update_settings(update: SettingsUpdate, exe: Option<&str>) -> Result<DevicesStatus, String> {
    let mut s = load_settings().ok_or("Devices isn't set up on this PC.")?;
    let interval_changed = s.interval_minutes != update.interval_minutes;
    s.nickname = clean_nickname(update.nickname)?;
    s.share_public_ip = update.share_public_ip;
    s.share_location = update.share_location;
    if !s.share_location {
        s.last_location = None;
    }
    s.interval_minutes = check_interval(update.interval_minutes)?;
    save_settings(&s)?;
    checkin_now()?;
    if let Some(exe) = exe {
        if interval_changed || task::state(Some(exe)).points_elsewhere || !task::state(Some(exe)).registered {
            task::register(exe, s.interval_minutes)?;
        }
    }
    Ok(status(exe))
}

/// Re-creates the background check-in for this Kakusei.exe (after it moved).
pub fn repair_task(exe: &str) -> Result<DevicesStatus, String> {
    let s = load_settings().ok_or("Devices isn't set up on this PC.")?;
    task::register(exe, s.interval_minutes)?;
    Ok(status(Some(exe)))
}

/// Writes this device's check-in now.
pub fn checkin_now() -> Result<DeviceReport, String> {
    let before = load_settings().ok_or("Devices isn't set up on this PC.")?;
    let key = load_key().ok_or("The device key is missing on this PC. Set up Devices again.")?;
    let (report, keep) = collect(&before);
    let result = write_checkin(&share_dir(&before.folder), &key, &report);
    // Collecting takes a few seconds: the settings may have changed meanwhile.
    let Some(mut s) = load_settings() else {
        // Tracking was stopped while this check-in was being made: take it back.
        let _ = fs::remove_file(share_dir(&before.folder).join(format!("{}.{EXT}", report.id)));
        return Err("Tracking was turned off on this PC.".into());
    };
    s.last_location = if s.share_location { keep } else { None };
    match &result {
        Ok(_) => {
            s.last_checkin_unix = Some(report.at_unix);
            s.last_error = None;
        }
        Err(e) => s.last_error = Some(e.clone()),
    }
    save_settings(&s)?;
    result.map(|_| report)
}

/// `Kakusei.exe --checkin`, run by the scheduled task. Returns the exit code.
pub fn background_checkin() -> i32 {
    if load_settings().is_none() || load_key().is_none() {
        // Tracking was turned off here; don't keep waking up.
        let _ = task::unregister();
        return 0;
    }
    match checkin_now() {
        Ok(_) => 0,
        Err(_) => 1,
    }
}

pub fn dashboard() -> Dashboard {
    let (Some(mut s), Some(key)) = (load_settings(), load_key()) else {
        let phones = checkin::latest();
        return Dashboard {
            enrolled: false,
            folder: None,
            devices: vec![],
            unreadable: 0,
            phones: latest_per_phone(phones.checkins),
            phone_folder: phones.folder,
        };
    };
    let before = s.known.clone();
    let d = build_dashboard(&mut s, &key, now_unix() as i64);
    if s.known != before {
        let _ = save_settings(&s);
    }
    d
}

/// Takes a device off the list by deleting its check-in. If it still has the
/// key it will come back, flagged; changing the key stops it for good.
pub fn remove_device(id: &str) -> Result<Dashboard, String> {
    if !valid_id(id) {
        return Err("That isn't a device id.".into());
    }
    let mut s = load_settings().ok_or("Devices isn't set up on this PC.")?;
    if id == s.device_id {
        return Err("To stop tracking this PC, use Stop tracking this device.".into());
    }
    let path = share_dir(&s.folder).join(format!("{id}.{EXT}"));
    match fs::remove_file(&path) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(format!("Couldn't delete {}: {e}", path.display())),
    }
    s.removed.insert(id.to_string(), now_unix() as i64);
    save_settings(&s)?;
    Ok(dashboard())
}

/// Makes a new key for this device and re-seals its check-in. Other devices
/// need the new key to stay on the list. Returns the new key.
pub fn change_key() -> Result<String, String> {
    let mut s = load_settings().ok_or("Devices isn't set up on this PC.")?;
    let old = load_key();
    let key = DeviceKey::generate()?;
    crate::secret::save(KEY_SECRET, &key.to_text())?;
    // Devices that only had the old key are no longer "known".
    if let Some(old) = old {
        let (reports, _) = read_checkins(&share_dir(&s.folder), &old);
        for r in reports.iter().filter(|r| r.id != s.device_id) {
            s.known.remove(&r.id);
        }
    }
    s.removed.clear();
    save_settings(&s)?;
    checkin_now()?;
    Ok(key.to_text())
}

/// Opens a map at a device's last shared location. Takes the device id, not
/// coordinates, so the UI can't open any other address.
pub fn open_map(id: &str) -> Result<(), String> {
    let d = dashboard();
    let dev = d.devices.iter().find(|v| v.report.id == id).ok_or("That device isn't on your list.")?;
    let url = dev.report.location.as_ref().and_then(Location::map_url).ok_or("That device isn't sharing its location.")?;
    crate::shortcuts::open_uri(&url)
}

/// Shows this device's key so it can be entered on another device.
pub fn reveal_key() -> Result<String, String> {
    Ok(load_key().ok_or("There's no device key on this PC.")?.to_text())
}

/// Stops tracking this device: removes its check-in, the background task and
/// the key from this PC. Other devices are untouched.
pub fn leave() -> Result<DevicesStatus, String> {
    if let Some(s) = load_settings() {
        let path = share_dir(&s.folder).join(format!("{}.{EXT}", s.device_id));
        let _ = fs::remove_file(path);
    }
    task::unregister()?;
    crate::secret::delete(KEY_SECRET)?;
    match fs::remove_file(settings_path()) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(format!("Couldn't remove the Devices settings: {e}")),
    }
    Ok(status(None))
}

/// A believable device list for the browser preview and screenshots.
pub fn sample_dashboard(now: i64) -> Dashboard {
    let base = |id: &str, name: &str, kind, at: i64| DeviceReport {
        id: id.repeat(32 / id.len()),
        name: name.into(),
        computer_name: name.to_uppercase().replace(' ', "-"),
        user: "alex".into(),
        kind,
        os: "Windows 11 Home 24H2".into(),
        app_version: crate::VERSION.into(),
        at_unix: at,
        interval_minutes: 30,
        uptime_secs: 3 * 3600 + 1200,
        cpu: "AMD Ryzen 7 5800H".into(),
        ram_total_bytes: 16 * 1024 * 1024 * 1024,
        ram_used_percent: 54,
        disk_total_bytes: 512_000_000_000,
        disk_free_bytes: 188_000_000_000,
        battery_percent: None,
        charging: None,
        network: Some("Ethernet".into()),
        local_ip: Some("192.168.1.20".into()),
        public_ip: None,
        health_score: Some(86),
        problems: 0,
        top_problem: None,
        location: None,
        sharing: Sharing::default(),
    };
    let mut desk = base("a1", "Gaming PC", DeviceKind::Desktop, now - 240);
    desk.cpu = "Intel Core i7-12700K".into();
    desk.ram_total_bytes = 32 * 1024 * 1024 * 1024;
    let mut laptop = base("b2", "School laptop", DeviceKind::Laptop, now - 19 * 60);
    laptop.battery_percent = Some(12);
    laptop.charging = Some(false);
    laptop.network = Some("Wi-Fi \"Library\"".into());
    laptop.local_ip = Some("10.0.4.77".into());
    laptop.disk_total_bytes = 256_000_000_000;
    laptop.disk_free_bytes = 19_000_000_000;
    laptop.health_score = Some(64);
    laptop.problems = 2;
    laptop.top_problem = Some("Windows is set to a power-saving plan".into());
    laptop.sharing = Sharing { location: LocationSharing::On, public_ip: true };
    laptop.public_ip = Some("203.0.113.42".into());
    laptop.location = Some(Location { lat: 47.60672, lon: -122.33256, accuracy_m: 28.0, at_unix: now - 19 * 60 - 40, source: LocationSource::Wifi });
    let mut old = base("c3", "Living room PC", DeviceKind::Desktop, now - 3 * 86_400 - 7200);
    old.app_version = "0.3.0".into();
    old.health_score = Some(71);
    old.cpu = "Intel Core i5-10400".into();
    old.ram_total_bytes = 8 * 1024 * 1024 * 1024;
    old.ram_used_percent = 61;
    old.disk_total_bytes = 1_000_000_000_000;
    old.disk_free_bytes = 402_000_000_000;
    old.network = Some("Wi-Fi \"Home\"".into());
    old.local_ip = Some("192.168.1.34".into());
    let mut s = Settings {
        device_id: desk.id.clone(),
        folder: String::new(),
        nickname: None,
        share_public_ip: false,
        share_location: false,
        interval_minutes: 30,
        last_checkin_unix: Some(desk.at_unix),
        last_error: None,
        last_location: None,
        known: BTreeMap::new(),
        removed: BTreeMap::new(),
    };
    s.known.insert(old.id.clone(), 0);
    s.known.insert(laptop.id.clone(), 0);
    let mut devices: Vec<DeviceView> = [desk, laptop, old]
        .into_iter()
        .map(|r| {
            let age = now - r.at_unix;
            let p = presence(age, r.interval_minutes);
            let this_device = r.id == s.device_id;
            DeviceView { alerts: alerts_for(&r, p, age, None, now, false), report: r, this_device, presence: p, seen_ago_secs: age }
        })
        .collect();
    devices.sort_by_key(|d| (!d.this_device, d.alerts.first().map(|a| a.level as u8).unwrap_or(9)));
    Dashboard {
        enrolled: true,
        folder: Some(r"C:\Users\alex\OneDrive\Kakusei Devices".into()),
        devices,
        unreadable: 0,
        phones: vec![CheckIn {
            device: Some("Alex's iPhone".into()),
            model: Some("iPhone 15".into()),
            ios_version: Some("18.2".into()),
            battery_percent: Some(81),
            charging: Some(false),
            wifi: Some("Home".into()),
            at_unix: Some(now - 50 * 60),
            file: "checkin.json".into(),
        }],
        phone_folder: Some(r"C:\Users\alex\iCloudDrive\Kakusei".into()),
    }
}

#[cfg(test)]
mod tests;
