//! iPhone check-up over USB or Wi-Fi, without installing anything on the phone.
//!
//! The PC talks to the iPhone the same way Finder and the Apple Devices app do:
//! through Apple's USB service (usbmuxd) and the iPhone's "Trust This Computer"
//! pairing. Only this PC, once trusted, can read the phone, and everything here
//! is read-only except the Wi-Fi connection switch, which the user flips
//! explicitly.
//!
//! `device` does the talking; everything else in this module is plain data and
//! rules, so it is tested without a phone.

pub mod checkin;
pub mod device;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::analyze::{Category, Finding, Severity};

const GB: u64 = 1_000_000_000; // iPhone storage is sold and shown in decimal GB.

// ------------------------------------------------------------------ types

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PhoneLink {
    Usb,
    Wifi,
}

/// A phone the PC can see right now.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneSummary {
    pub udid: String,
    pub name: String,
    pub model: String,
    pub ios_version: Option<String>,
    pub link: PhoneLink,
    /// This PC is trusted by the phone (a pairing record exists).
    pub paired: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "status")]
pub enum PhoneStatus {
    /// Apple's USB service isn't installed or isn't running.
    DriverMissing { help: String },
    Ready { phones: Vec<PhoneSummary> },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneInfo {
    pub udid: String,
    pub name: String,
    pub model: String,
    pub product_type: String,
    pub ios_version: Option<String>,
    pub build: Option<String>,
    pub serial: Option<String>,
    pub wifi_address: Option<String>,
    pub bluetooth_address: Option<String>,
    pub link: PhoneLink,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneStorage {
    pub total_bytes: u64,
    pub free_bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneBattery {
    pub level_percent: Option<u8>,
    pub charging: Option<bool>,
    /// Charge it holds now compared to when new, like Settings → Battery → Battery Health.
    pub health_percent: Option<u8>,
    pub cycle_count: Option<u32>,
    pub design_capacity_mah: Option<u32>,
    pub full_charge_capacity_mah: Option<u32>,
    pub temperature_c: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneApp {
    pub id: String,
    pub name: String,
    pub version: Option<String>,
    pub app_bytes: u64,
    /// Documents, caches and downloads the app keeps.
    pub data_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaFile {
    pub name: String,
    pub bytes: u64,
    pub modified_unix: Option<i64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSummary {
    pub photos: u64,
    pub photo_bytes: u64,
    pub videos: u64,
    pub video_bytes: u64,
    pub largest_videos: Vec<MediaFile>,
    /// False when the count was stopped early.
    pub complete: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppCrashes {
    pub name: String,
    pub count: u32,
    pub last_day: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CrashSummary {
    pub days: u32,
    /// Apps that crashed in the last `days`, most crashes first.
    pub apps: Vec<AppCrashes>,
    /// The iPhone restarted itself (a "panic").
    pub restarts: u32,
    /// Apps were closed because memory ran low.
    pub low_memory: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneSecurity {
    pub passcode_set: Option<bool>,
    /// "Show this iPhone when on Wi-Fi": lets trusted computers connect over Wi-Fi.
    pub wifi_sync: Option<bool>,
    /// Computer backups are encrypted (and so include passwords and Health data).
    pub backup_encrypted: Option<bool>,
}

/// Everything read from the phone in one scan.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneSnapshot {
    pub device: PhoneInfo,
    pub storage: Option<PhoneStorage>,
    pub battery: Option<PhoneBattery>,
    /// None when the app list couldn't be read.
    pub apps: Option<Vec<PhoneApp>>,
    pub media: Option<MediaSummary>,
    pub crashes: Option<CrashSummary>,
    pub security: PhoneSecurity,
    /// Parts that couldn't be read, in plain words.
    pub unavailable: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneReport {
    pub app_version: String,
    pub scanned_at_unix: u64,
    pub scan_duration_ms: u64,
    pub score: u8,
    pub verdict: String,
    pub counts: BTreeMap<Severity, usize>,
    pub findings: Vec<Finding>,
    pub phone: PhoneSnapshot,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneProgress {
    pub step: String,
    /// Photos and videos looked at so far, during that step.
    pub files: u64,
}

pub fn report_for(phone: PhoneSnapshot, scanned_at_unix: u64, duration_ms: u64) -> PhoneReport {
    let findings = analyze(&phone);
    let score = crate::analyze::score(&findings);
    let mut counts = BTreeMap::new();
    for sev in [Severity::Critical, Severity::Warning, Severity::Info, Severity::Good] {
        counts.insert(sev, findings.iter().filter(|f| f.severity == sev).count());
    }
    PhoneReport {
        app_version: crate::VERSION.to_string(),
        scanned_at_unix,
        scan_duration_ms: duration_ms,
        score,
        verdict: verdict(score).to_string(),
        counts,
        findings,
        phone,
    }
}

pub fn verdict(score: u8) -> &'static str {
    match score {
        90..=100 => "Your iPhone is in great shape",
        70..=89 => "A few things are holding your iPhone back",
        45..=69 => "Several things need attention",
        _ => "Your iPhone needs some care",
    }
}

/// A realistic phone for the CLI demo and the browser preview.
pub fn sample_report() -> PhoneReport {
    let app = |id: &str, name: &str, app_mb: u64, data_mb: u64| PhoneApp {
        id: id.into(),
        name: name.into(),
        version: None,
        app_bytes: app_mb * 1_000_000,
        data_bytes: data_mb * 1_000_000,
    };
    let video = |name: &str, mb: u64, t: i64| MediaFile { name: name.into(), bytes: mb * 1_000_000, modified_unix: Some(t) };
    let snap = PhoneSnapshot {
        device: PhoneInfo {
            udid: "00008110-001A2B3C4D5E801E".into(),
            name: "Sam's iPhone".into(),
            model: "iPhone 13".into(),
            product_type: "iPhone14,5".into(),
            ios_version: Some("26.1".into()),
            build: Some("23B85".into()),
            serial: Some("F2LXK0Q1N7".into()),
            wifi_address: Some("a4:83:e7:12:9c:4f".into()),
            bluetooth_address: Some("a4:83:e7:12:9c:50".into()),
            link: PhoneLink::Usb,
        },
        storage: Some(PhoneStorage { total_bytes: 128 * GB, free_bytes: 9_800_000_000 }),
        battery: Some(PhoneBattery {
            level_percent: Some(64),
            charging: Some(true),
            health_percent: Some(84),
            cycle_count: Some(512),
            design_capacity_mah: Some(3227),
            full_charge_capacity_mah: Some(2711),
            temperature_c: Some(31.5),
        }),
        apps: Some(vec![
            app("com.burbn.instagram", "Instagram", 480, 4_100),
            app("com.zhiliaoapp.musically", "TikTok", 610, 2_900),
            app("net.whatsapp.WhatsApp", "WhatsApp", 210, 2_300),
            app("com.google.ios.youtube", "YouTube", 320, 1_400),
            app("com.spotify.client", "Spotify", 190, 1_250),
            app("com.roblox.robloxmobile", "Roblox", 980, 260),
            app("com.toyopagroup.picaboo", "Snapchat", 450, 640),
            app("com.supercell.magic", "Clash of Clans", 610, 120),
            app("com.netflix.Netflix", "Netflix", 170, 520),
            app("com.microsoft.Office.Outlook", "Outlook", 320, 180),
        ]),
        media: Some(MediaSummary {
            photos: 4_812,
            photo_bytes: 18_400_000_000,
            videos: 236,
            video_bytes: 21_700_000_000,
            largest_videos: vec![
                video("IMG_4410.MOV", 2_480, 1_752_000_000),
                video("IMG_3907.MOV", 1_910, 1_744_000_000),
                video("IMG_5021.MOV", 1_420, 1_760_000_000),
                video("IMG_2210.MOV", 1_120, 1_730_000_000),
                video("IMG_4688.MOV", 980, 1_755_000_000),
            ],
            complete: true,
        }),
        crashes: Some(CrashSummary {
            days: 30,
            apps: vec![
                AppCrashes { name: "Instagram".into(), count: 4, last_day: "2026-12-04".into() },
                AppCrashes { name: "Roblox".into(), count: 1, last_day: "2026-11-21".into() },
            ],
            restarts: 0,
            low_memory: 22,
        }),
        security: PhoneSecurity { passcode_set: Some(true), wifi_sync: Some(false), backup_encrypted: Some(false) },
        unavailable: vec![],
    };
    report_for(snap, 1_796_600_000, 9_400)
}

// ------------------------------------------------------------------ rules

pub fn analyze(p: &PhoneSnapshot) -> Vec<Finding> {
    let mut out = Vec::new();
    storage(p, &mut out);
    battery(p, &mut out);
    crashes(p, &mut out);
    apps(p, &mut out);
    media(p, &mut out);
    security(p, &mut out);
    out.sort_by_key(|f| f.severity);
    out
}

pub fn gb(bytes: u64) -> String {
    let g = bytes as f64 / GB as f64;
    if g >= 100.0 {
        format!("{g:.0} GB")
    } else if g >= 1.0 {
        format!("{g:.1} GB")
    } else {
        format!("{:.0} MB", bytes as f64 / 1e6)
    }
}

fn storage(p: &PhoneSnapshot, out: &mut Vec<Finding>) {
    let Some(s) = &p.storage else { return };
    if s.total_bytes == 0 {
        return;
    }
    let free_pct = s.free_bytes as f64 / s.total_bytes as f64 * 100.0;
    let used = s.total_bytes.saturating_sub(s.free_bytes);
    let summary = format!("{} of {} used, {} free.", gb(used), gb(s.total_bytes), gb(s.free_bytes));
    let fix = storage_fix(p);
    if free_pct < 5.0 || s.free_bytes < 2 * GB {
        out.push(
            Finding::new("phone.storage", Severity::Critical, Category::Storage, "Your iPhone is almost full")
                .detail(format!(
                    "{summary} When an iPhone runs this low it slows down, can't install updates, and starts \
                     removing apps and photos on its own."
                ))
                .fix(fix),
        );
    } else if free_pct < 12.0 {
        out.push(
            Finding::new("phone.storage", Severity::Warning, Category::Storage, "Storage is getting full")
                .detail(format!("{summary} iPhones work best with at least 10–15% free."))
                .fix(fix),
        );
    } else {
        out.push(
            Finding::new("phone.storage", Severity::Good, Category::Storage, "Plenty of free storage")
                .detail(summary),
        );
    }
}

/// Points at the biggest things this scan actually found.
fn storage_fix(p: &PhoneSnapshot) -> String {
    let mut tips = Vec::new();
    if let Some(m) = p.media.as_ref().filter(|m| m.video_bytes >= 3 * GB) {
        tips.push(format!(
            "videos use {}: copy them to this PC (Windows Photos → Import) and delete them from the phone",
            gb(m.video_bytes)
        ));
    }
    let biggest = p.apps.iter().flatten().max_by_key(|a| a.app_bytes + a.data_bytes);
    if let Some(big) = biggest.filter(|a| a.app_bytes + a.data_bytes >= GB) {
        tips.push(format!(
            "{} is your biggest app at {}",
            big.name,
            gb(big.app_bytes + big.data_bytes)
        ));
    }
    let mut fix = String::from("Settings → General → iPhone Storage shows what's using space; turn on Offload Unused Apps there.");
    if !tips.is_empty() {
        fix.push_str(&format!(" From this scan: {}.", tips.join("; ")));
    }
    fix
}

fn battery(p: &PhoneSnapshot, out: &mut Vec<Finding>) {
    let Some(b) = &p.battery else { return };
    let Some(health) = b.health_percent else { return };
    let cycles = b
        .cycle_count
        .map(|c| format!(" after {c} charge cycles"))
        .unwrap_or_default();
    if health < 80 {
        out.push(
            Finding::new("phone.battery-health", Severity::Warning, Category::Battery, "Battery is worn out")
                .detail(format!(
                    "It holds about {health}% of its original charge{cycles}. Below 80%, iPhones can slow \
                     themselves down to avoid sudden shutdowns."
                ))
                .fix(
                    "Check Settings → Battery → Battery Health & Charging. A battery replacement brings back \
                     full speed and battery life.",
                ),
        );
    } else if health < 86 {
        out.push(
            Finding::new("phone.battery-health", Severity::Info, Category::Battery, "Battery is aging")
                .detail(format!(
                    "It holds about {health}% of its original charge{cycles}. That's normal wear; it's worth \
                     replacing once it drops below 80%."
                ))
                .fix("Turning on Optimized Charging (Settings → Battery → Charging) slows further wear."),
        );
    } else {
        out.push(
            Finding::new("phone.battery-health", Severity::Good, Category::Battery, "Battery health is good")
                .detail(format!("It holds about {health}% of its original charge{cycles}.")),
        );
    }
}

fn crashes(p: &PhoneSnapshot, out: &mut Vec<Finding>) {
    let Some(c) = &p.crashes else { return };
    if c.restarts > 0 {
        let times = times(c.restarts);
        out.push(
            Finding::new("phone.restarts", Severity::Warning, Category::Apps, "Your iPhone restarted itself")
                .detail(format!(
                    "It crashed and restarted {times} in the last {} days. Once in a while is normal; \
                     repeated restarts usually mean a bug or a failing battery.",
                    c.days
                ))
                .fix("Update iOS (Settings → General → Software Update). If it keeps happening, check Battery Health or contact Apple Support."),
        );
    }
    let bad: Vec<&AppCrashes> = c.apps.iter().filter(|a| a.count >= 3).collect();
    if !bad.is_empty() {
        let list = bad
            .iter()
            .take(3)
            .map(|a| format!("{} ({}×)", a.name, a.count))
            .collect::<Vec<_>>()
            .join(", ");
        let title = if bad.len() == 1 {
            format!("{} keeps crashing", bad[0].name)
        } else {
            format!("{} apps keep crashing", bad.len())
        };
        out.push(
            Finding::new("phone.app-crashes", Severity::Warning, Category::Apps, title)
                .detail(format!("Crashes in the last {} days: {list}.", c.days))
                .fix("Update the app in the App Store. If it still crashes, delete and reinstall it."),
        );
    }
    if c.restarts == 0 && bad.is_empty() {
        out.push(
            Finding::new("phone.app-crashes", Severity::Good, Category::Apps, "Apps are running smoothly")
                .detail(format!("No repeated crashes and no unexpected restarts in the last {} days.", c.days)),
        );
    }
    if c.low_memory >= 15 {
        out.push(
            Finding::new("phone.low-memory", Severity::Info, Category::Apps, "Memory runs low often")
                .detail(format!(
                    "iOS closed background apps {} times in the last {} days to free memory, so apps \
                     reload when you switch back.",
                    c.low_memory, c.days
                ))
                .fix("Restart the iPhone now and then. Heavy games and many open browser tabs use the most memory."),
        );
    }
}

fn apps(p: &PhoneSnapshot, out: &mut Vec<Finding>) {
    let Some(apps) = &p.apps else { return };
    if let Some(a) = apps.iter().filter(|a| a.data_bytes >= 3 * GB).max_by_key(|a| a.data_bytes) {
        out.push(
            Finding::new("phone.app-data", Severity::Info, Category::Apps, format!("{} keeps {} of data", a.name, gb(a.data_bytes)))
                .detail(
                    "That's downloads, offline files and cache, not the app itself. Messaging, video and \
                     music apps grow like this over time.",
                )
                .fix(format!(
                    "Clear downloads or cache inside {}. Deleting and reinstalling it also clears it, but \
                     you may lose anything not backed up.",
                    a.name
                )),
        );
    }
}

fn media(p: &PhoneSnapshot, out: &mut Vec<Finding>) {
    let Some(m) = &p.media else { return };
    let total = p.storage.as_ref().map(|s| s.total_bytes).unwrap_or(0);
    let top: u64 = m.largest_videos.iter().map(|v| v.bytes).sum();
    if m.video_bytes >= 10 * GB || (total > 0 && m.video_bytes * 100 / total >= 20) {
        out.push(
            Finding::new("phone.videos", Severity::Info, Category::Storage, format!("Videos use {}", gb(m.video_bytes)))
                .detail(format!(
                    "{} videos. The {} biggest alone take {}.",
                    m.videos,
                    m.largest_videos.len(),
                    gb(top)
                ))
                .fix(
                    "Copy them to this PC with Windows Photos (Import → your iPhone), then delete them on the \
                     phone. Or turn on iCloud Photos with Optimize iPhone Storage.",
                )
                .shortcut(crate::Shortcut::PhotosApp),
        );
    }
}

fn security(p: &PhoneSnapshot, out: &mut Vec<Finding>) {
    if p.security.passcode_set == Some(false) {
        out.push(
            Finding::new("phone.passcode", Severity::Warning, Category::Security, "No passcode is set")
                .detail("Anyone who picks up your iPhone can open it, and Apple Pay and Face ID need one.")
                .fix("Settings → Face ID & Passcode → Turn Passcode On."),
        );
    }
    if p.security.backup_encrypted == Some(false) {
        out.push(
            Finding::new("phone.backup-encryption", Severity::Info, Category::Security, "Computer backups aren't encrypted")
                .detail(
                    "Unencrypted backups to a PC leave out saved passwords, Wi-Fi settings and Health data, \
                     so a restore won't bring those back.",
                )
                .fix("In the Apple Devices app (or iTunes), tick Encrypt local backup and choose a password you'll remember."),
        );
    }
}

fn times(n: u32) -> String {
    if n == 1 { "once".into() } else { format!("{n} times") }
}

// ------------------------------------------------------------------ crash logs

/// Turns crash report file names into per-app counts for the last `days`.
///
/// Names look like `Instagram-2026-11-30-101530.ips`, `panic-full-2026-11-30-101530.0002.ips`
/// or `JetsamEvent-2026-11-30-101530.ips`. Diagnostics that aren't crashes are ignored.
pub fn summarize_crashes(names: &[String], today_days: i64, days: u32) -> CrashSummary {
    let mut per_app: BTreeMap<String, (u32, String)> = BTreeMap::new();
    let mut s = CrashSummary { days, ..Default::default() };
    for file in names {
        if !file.contains(".ips") {
            continue;
        }
        let Some((name, date)) = split_report_name(file) else { continue };
        let Some(d) = days_from_date(date) else { continue };
        if today_days - d >= days as i64 || d > today_days + 1 {
            continue;
        }
        let lower = name.to_ascii_lowercase();
        if lower.starts_with("panic-") {
            s.restarts += 1;
        } else if lower.starts_with("jetsamevent") {
            s.low_memory += 1;
        } else if is_app_crash(name) {
            let e = per_app.entry(name.to_string()).or_insert((0, String::new()));
            e.0 += 1;
            if date > e.1.as_str() {
                e.1 = date.to_string();
            }
        }
    }
    s.apps = per_app
        .into_iter()
        .map(|(name, (count, last_day))| AppCrashes { name, count, last_day })
        .collect();
    s.apps.sort_by(|a, b| b.count.cmp(&a.count).then(a.name.cmp(&b.name)));
    s
}

/// Non-crash diagnostics iOS writes into the same folder.
fn is_app_crash(name: &str) -> bool {
    const NOT_CRASHES: [&str; 14] = [
        "analytics",
        "log-",
        "xp_amp",
        "siri",
        "resetcounter",
        "stacks",
        "lowbattery",
        "wifi",
        "excuserfault",
        "sysdiagnose",
        "awd",
        "otaupdate",
        "aggregated",
        "powerlog",
    ];
    let lower = name.to_ascii_lowercase();
    !lower.ends_with("_resource") && !NOT_CRASHES.iter().any(|p| lower.starts_with(p))
}

/// Splits `Name-YYYY-MM-DD-HHMMSS...` into ("Name", "YYYY-MM-DD").
fn split_report_name(file: &str) -> Option<(&str, &str)> {
    let b = file.as_bytes();
    let pat = b"0000-00-00-000000";
    (1..b.len()).find_map(|i| {
        if b[i - 1] != b'-' || i + pat.len() > b.len() {
            return None;
        }
        let ok = pat
            .iter()
            .zip(&b[i..i + pat.len()])
            .all(|(p, c)| if *p == b'0' { c.is_ascii_digit() } else { c == p });
        ok.then(|| (&file[..i - 1], &file[i..i + 10]))
    })
}

/// Days since 1970-01-01 for "YYYY-MM-DD" (proleptic Gregorian).
pub fn days_from_date(date: &str) -> Option<i64> {
    let mut it = date.split('-');
    let y: i64 = it.next()?.parse().ok()?;
    let m: i64 = it.next()?.parse().ok()?;
    let d: i64 = it.next()?.parse().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146097 + doe - 719468)
}

// ------------------------------------------------------------------ models

/// "iPhone15,2" → "iPhone 14 Pro". Unknown models keep their code.
pub fn model_name(product_type: &str) -> String {
    let name = match product_type {
        "iPhone10,1" | "iPhone10,4" => "iPhone 8",
        "iPhone10,2" | "iPhone10,5" => "iPhone 8 Plus",
        "iPhone10,3" | "iPhone10,6" => "iPhone X",
        "iPhone11,2" => "iPhone XS",
        "iPhone11,4" | "iPhone11,6" => "iPhone XS Max",
        "iPhone11,8" => "iPhone XR",
        "iPhone12,1" => "iPhone 11",
        "iPhone12,3" => "iPhone 11 Pro",
        "iPhone12,5" => "iPhone 11 Pro Max",
        "iPhone12,8" => "iPhone SE (2nd generation)",
        "iPhone13,1" => "iPhone 12 mini",
        "iPhone13,2" => "iPhone 12",
        "iPhone13,3" => "iPhone 12 Pro",
        "iPhone13,4" => "iPhone 12 Pro Max",
        "iPhone14,4" => "iPhone 13 mini",
        "iPhone14,5" => "iPhone 13",
        "iPhone14,2" => "iPhone 13 Pro",
        "iPhone14,3" => "iPhone 13 Pro Max",
        "iPhone14,6" => "iPhone SE (3rd generation)",
        "iPhone14,7" => "iPhone 14",
        "iPhone14,8" => "iPhone 14 Plus",
        "iPhone15,2" => "iPhone 14 Pro",
        "iPhone15,3" => "iPhone 14 Pro Max",
        "iPhone15,4" => "iPhone 15",
        "iPhone15,5" => "iPhone 15 Plus",
        "iPhone16,1" => "iPhone 15 Pro",
        "iPhone16,2" => "iPhone 15 Pro Max",
        "iPhone17,1" => "iPhone 16 Pro",
        "iPhone17,2" => "iPhone 16 Pro Max",
        "iPhone17,3" => "iPhone 16",
        "iPhone17,4" => "iPhone 16 Plus",
        "iPhone17,5" => "iPhone 16e",
        "iPhone18,1" => "iPhone 17 Pro",
        "iPhone18,2" => "iPhone 17 Pro Max",
        "iPhone18,3" => "iPhone 17",
        "iPhone18,4" => "iPhone Air",
        "" => "iPhone",
        other if other.starts_with("iPad") => "iPad",
        other if other.starts_with("iPod") => "iPod touch",
        other => return other.to_string(),
    };
    name.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot() -> PhoneSnapshot {
        PhoneSnapshot {
            device: PhoneInfo {
                udid: "00008110-000A".into(),
                name: "Test iPhone".into(),
                model: "iPhone 14 Pro".into(),
                product_type: "iPhone15,2".into(),
                ios_version: Some("26.1".into()),
                build: None,
                serial: None,
                wifi_address: None,
                bluetooth_address: None,
                link: PhoneLink::Usb,
            },
            storage: Some(PhoneStorage { total_bytes: 128 * GB, free_bytes: 40 * GB }),
            battery: Some(PhoneBattery { health_percent: Some(91), cycle_count: Some(312), ..Default::default() }),
            apps: Some(vec![]),
            media: None,
            crashes: Some(CrashSummary { days: 30, ..Default::default() }),
            security: PhoneSecurity { passcode_set: Some(true), wifi_sync: Some(false), backup_encrypted: Some(true) },
            unavailable: vec![],
        }
    }

    fn ids(f: &[Finding]) -> Vec<(String, Severity)> {
        f.iter().map(|f| (f.id.clone(), f.severity)).collect()
    }

    #[test]
    fn healthy_phone_scores_100() {
        let r = report_for(snapshot(), 0, 0);
        assert_eq!(r.score, 100, "{:?}", ids(&r.findings));
        assert!(r.findings.iter().all(|f| f.severity == Severity::Good));
    }

    #[test]
    fn almost_full_points_at_the_biggest_things() {
        let mut p = snapshot();
        p.storage = Some(PhoneStorage { total_bytes: 128 * GB, free_bytes: GB });
        p.media = Some(MediaSummary { videos: 40, video_bytes: 22 * GB, ..Default::default() });
        p.apps = Some(vec![PhoneApp {
            id: "com.burbn.instagram".into(),
            name: "Instagram".into(),
            version: None,
            app_bytes: GB / 2,
            data_bytes: 4 * GB,
        }]);
        let f = analyze(&p);
        let storage = f.iter().find(|f| f.id == "phone.storage").unwrap();
        assert_eq!(storage.severity, Severity::Critical);
        let fix = storage.fix.as_deref().unwrap();
        assert!(fix.contains("videos use 22.0 GB"), "{fix}");
        assert!(fix.contains("Instagram is your biggest app at 4.5 GB"), "{fix}");
        assert!(f.iter().any(|f| f.id == "phone.app-data" && f.title == "Instagram keeps 4.0 GB of data"));
        assert!(f.iter().any(|f| f.id == "phone.videos"));
        assert_eq!(f[0].severity, Severity::Critical, "worst first");
    }

    #[test]
    fn worn_battery_warns_below_80() {
        let mut p = snapshot();
        p.battery = Some(PhoneBattery { health_percent: Some(76), cycle_count: Some(911), ..Default::default() });
        let f = analyze(&p);
        let b = f.iter().find(|f| f.id == "phone.battery-health").unwrap();
        assert_eq!(b.severity, Severity::Warning);
        assert!(b.detail.contains("76%") && b.detail.contains("911 charge cycles"));
    }

    #[test]
    fn missing_parts_produce_no_findings() {
        let mut p = snapshot();
        p.storage = None;
        p.battery = None;
        p.apps = None;
        p.crashes = None;
        p.security = PhoneSecurity::default();
        assert!(analyze(&p).is_empty());
    }

    #[test]
    fn crash_names_are_grouped_by_app_within_the_window() {
        let today = days_from_date("2026-12-06").unwrap();
        let names: Vec<String> = [
            "Instagram-2026-12-01-101530.ips",
            "Instagram-2026-12-03-080000.ips",
            "Instagram-2026-12-05-235959.ips",
            "Instagram-2026-10-01-101530.ips", // too old
            "com.apple.WebKit.WebContent-2026-12-02-111111.ips",
            "panic-full-2026-11-20-101010.0002.ips",
            "JetsamEvent-2026-12-04-121212.ips",
            "Analytics-2026-12-04-000000.ips.ca.synced",
            "Instagram.cpu_resource-2026-12-04-000000.ips",
            "ExcUserFault_Instagram-2026-12-04-000000.ips",
            "Retired",
            "notes.txt",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        let s = summarize_crashes(&names, today, 30);
        assert_eq!(s.restarts, 1);
        assert_eq!(s.low_memory, 1);
        assert_eq!(s.apps.len(), 2);
        assert_eq!(s.apps[0].name, "Instagram");
        assert_eq!(s.apps[0].count, 3);
        assert_eq!(s.apps[0].last_day, "2026-12-05");
        assert_eq!(s.apps[1].name, "com.apple.WebKit.WebContent");

        let mut p = snapshot();
        p.crashes = Some(s);
        let f = analyze(&p);
        assert!(f.iter().any(|f| f.id == "phone.restarts" && f.detail.contains("restarted once")));
        assert!(f.iter().any(|f| f.title == "Instagram keeps crashing"));
    }

    #[test]
    fn dates_convert_to_days() {
        assert_eq!(days_from_date("1970-01-01"), Some(0));
        assert_eq!(days_from_date("2000-03-01"), Some(11017));
        assert_eq!(days_from_date("2026-12-06"), Some(20793));
        assert_eq!(days_from_date("2026-13-06"), None);
        assert_eq!(split_report_name("A-B-2026-01-02-030405.ips"), Some(("A-B", "2026-01-02")));
        assert_eq!(split_report_name("2026-01-02-030405.ips"), None);
    }

    #[test]
    fn model_names() {
        assert_eq!(model_name("iPhone15,2"), "iPhone 14 Pro");
        assert_eq!(model_name("iPhone18,4"), "iPhone Air");
        assert_eq!(model_name("iPhone99,1"), "iPhone99,1");
        assert_eq!(model_name("iPad13,1"), "iPad");
    }
}
