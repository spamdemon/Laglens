//! Talks to the iPhone through Apple's USB service (usbmuxd), which the Apple
//! Devices app or iTunes installs on Windows. Wi-Fi works the same way once
//! "Show this iPhone when on Wi-Fi" is on and both are on the same network.
//!
//! Everything here only reads, except `set_wifi_sync` (flips that one switch
//! on the phone) and `pair`/`forget` (create or delete this PC's pairing).

use std::collections::HashSet;
use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use idevice::afc::AfcClient;
use idevice::crashreportcopymobile::CrashReportCopyMobileClient;
use idevice::diagnostics_relay::DiagnosticsRelayClient;
use idevice::installation_proxy::InstallationProxyClient;
use idevice::lockdown::LockdownClient;
use idevice::provider::{IdeviceProvider, UsbmuxdProvider};
use idevice::usbmuxd::{Connection, UsbmuxdAddr, UsbmuxdConnection, UsbmuxdDevice};
use idevice::{IdeviceError, IdeviceService};
use plist::{Dictionary, Value};

use super::*;

const LABEL: &str = "kakusei";
const WIRELESS: &str = "com.apple.mobile.wireless_lockdown";
const NOT_PAIRED: &str = "This PC isn't trusted by the iPhone yet. Click Connect, then tap Trust on the iPhone.";
const CRASH_DAYS: u32 = 30;

/// Runs async device work on a small private runtime, so callers stay sync.
fn run<T>(fut: impl Future<Output = T>) -> T {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("tokio runtime")
        .block_on(fut)
}

pub fn driver_help() -> String {
    if cfg!(windows) {
        "Kakusei talks to iPhones through Apple's own USB driver. Install the free Apple Devices app from the \
         Microsoft Store (or iTunes), open it once, then click Look again."
    } else if cfg!(target_os = "macos") {
        "Apple's device service isn't answering. Restart the Mac, then click Look again."
    } else {
        "Install usbmuxd (for example: sudo apt install usbmuxd), plug the iPhone in again, then click Look again."
    }
    .to_string()
}

fn explain(e: IdeviceError) -> String {
    match e {
        IdeviceError::PasswordProtected => "Unlock your iPhone, then try again.".into(),
        IdeviceError::UserDeniedPairing => {
            "The iPhone answered \"Don't Trust\". Unplug it, plug it back in, and tap Trust this time.".into()
        }
        IdeviceError::PairingDialogResponsePending => "Tap Trust on your iPhone and enter your passcode.".into(),
        IdeviceError::InvalidHostID => {
            "Your iPhone no longer trusts this PC (it was reset, or trust was removed). Click Forget, then Connect to pair again."
                .into()
        }
        IdeviceError::DeviceNotFound => "The iPhone was disconnected.".into(),
        IdeviceError::Socket(_) => "Lost the connection to the iPhone. Check the cable (or Wi-Fi) and try again.".into(),
        other => format!("The iPhone didn't answer as expected ({other})."),
    }
}

/// Fails with a readable message if the phone stops answering.
async fn within<T>(secs: u64, f: impl Future<Output = Result<T, IdeviceError>>) -> Result<T, String> {
    match tokio::time::timeout(Duration::from_secs(secs), f).await {
        Ok(r) => r.map_err(explain),
        Err(_) => Err("The iPhone stopped answering. Unlock it, check the cable, and try again.".into()),
    }
}

async fn mux() -> Result<UsbmuxdConnection, String> {
    match tokio::time::timeout(Duration::from_secs(5), UsbmuxdConnection::default()).await {
        Ok(Ok(m)) => Ok(m),
        _ => Err(driver_help()),
    }
}

/// Connected phones, one entry per phone (USB preferred over Wi-Fi).
async fn devices() -> Result<Vec<UsbmuxdDevice>, String> {
    let mut list = within(10, mux().await?.get_devices()).await?;
    list.sort_by_key(|d| !matches!(d.connection_type, Connection::Usb));
    let mut seen = HashSet::new();
    list.retain(|d| seen.insert(d.udid.clone()));
    Ok(list)
}

async fn find(udid: &str) -> Result<UsbmuxdDevice, String> {
    devices()
        .await?
        .into_iter()
        .find(|d| d.udid == udid)
        .ok_or_else(|| "That iPhone isn't connected any more. Plug it in (or unlock it on the same Wi-Fi) and try again.".into())
}

fn link(d: &UsbmuxdDevice) -> PhoneLink {
    match d.connection_type {
        Connection::Usb => PhoneLink::Usb,
        _ => PhoneLink::Wifi,
    }
}

fn provider(d: &UsbmuxdDevice) -> UsbmuxdProvider {
    d.to_provider(UsbmuxdAddr::default(), LABEL)
}

async fn session(p: &UsbmuxdProvider) -> Result<LockdownClient, String> {
    let pf = p.get_pairing_file().await.map_err(|_| NOT_PAIRED.to_string())?;
    let mut l = within(10, LockdownClient::connect(p)).await?;
    within(15, l.start_session(&pf)).await?;
    Ok(l)
}

fn s(d: &Dictionary, key: &str) -> Option<String> {
    d.get(key).and_then(|v| v.as_string()).map(str::to_string)
}

fn num(d: &Dictionary, key: &str) -> Option<u64> {
    match d.get(key)? {
        Value::Integer(i) => i.as_unsigned().or_else(|| i.as_signed().map(|v| v.max(0) as u64)),
        Value::Real(r) if *r >= 0.0 => Some(*r as u64),
        Value::String(t) => t.trim().parse().ok(),
        _ => None,
    }
}

fn signed(d: &Dictionary, key: &str) -> Option<i64> {
    match d.get(key)? {
        Value::Integer(i) => i.as_signed(),
        Value::Real(r) => Some(*r as i64),
        _ => None,
    }
}

fn boolean(d: &Dictionary, key: &str) -> Option<bool> {
    match d.get(key)? {
        Value::Boolean(b) => Some(*b),
        Value::Integer(i) => i.as_signed().map(|v| v != 0),
        _ => None,
    }
}

// ------------------------------------------------------------------ list

/// Is Apple's driver there, and which phones can this PC see?
pub fn status() -> PhoneStatus {
    run(async {
        let devs = match devices().await {
            Ok(d) => d,
            Err(help) => return PhoneStatus::DriverMissing { help },
        };
        let mut phones = Vec::new();
        for d in devs {
            let paired = match mux().await {
                Ok(mut m) => within(5, m.get_pair_record(&d.udid)).await.is_ok(),
                Err(_) => false,
            };
            let info = basic_info(&d, paired).await.unwrap_or_default();
            phones.push(PhoneSummary {
                udid: d.udid.clone(),
                name: s(&info, "DeviceName").unwrap_or_else(|| "iPhone".into()),
                model: model_name(&s(&info, "ProductType").unwrap_or_default()),
                ios_version: s(&info, "ProductVersion"),
                link: link(&d),
                paired,
            });
        }
        PhoneStatus::Ready { phones }
    })
}

/// Name, model and iOS version. Works before pairing too, with fewer details.
async fn basic_info(d: &UsbmuxdDevice, paired: bool) -> Option<Dictionary> {
    let p = provider(d);
    let mut l = if paired {
        match session(&p).await {
            Ok(l) => l,
            Err(_) => within(10, LockdownClient::connect(&p)).await.ok()?,
        }
    } else {
        within(10, LockdownClient::connect(&p)).await.ok()?
    };
    let mut out = within(10, l.get_value(None, None))
        .await
        .ok()
        .and_then(Value::into_dictionary)
        .unwrap_or_default();
    // Some iOS versions refuse the all-values request before pairing.
    for key in ["DeviceName", "ProductType", "ProductVersion"] {
        if !out.contains_key(key) {
            if let Ok(v) = within(5, l.get_value(Some(key), None)).await {
                out.insert(key.into(), v);
            }
        }
    }
    Some(out)
}

// ------------------------------------------------------------------ pairing

/// Shows "Trust This Computer?" on the phone and waits (up to 2 minutes) for the answer.
pub fn pair(udid: &str) -> Result<(), String> {
    run(async {
        let d = find(udid).await?;
        if !matches!(d.connection_type, Connection::Usb) {
            return Err("Connect the iPhone with a USB cable to pair it the first time.".into());
        }
        let buid = within(5, mux().await?.get_buid()).await?;
        let p = provider(&d);
        let mut l = within(10, LockdownClient::connect(&p)).await?;
        let host_id = uuid::Uuid::new_v4().to_string().to_uppercase();
        let host = host_name();
        let mut pf = match tokio::time::timeout(Duration::from_secs(120), l.pair(host_id, buid, Some(&host))).await {
            Ok(r) => r.map_err(explain)?,
            Err(_) => return Err("Nobody tapped Trust on the iPhone. Click Connect to try again.".into()),
        };
        pf.udid = Some(d.udid.clone());
        let bytes = pf.serialize().map_err(explain)?;
        within(10, mux().await?.save_pair_record(&d.udid, bytes)).await?;
        Ok(())
    })
}

/// Deletes this PC's pairing record. The phone asks "Trust?" again next time.
pub fn forget(udid: &str) -> Result<(), String> {
    run(async { within(10, mux().await?.delete_pair_record(udid)).await })
}

fn host_name() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .map(|h| format!("Kakusei on {h}"))
        .unwrap_or_else(|_| "Kakusei".into())
}

/// Turns "Show this iPhone when on Wi-Fi" on or off, so this PC can connect without a cable.
pub fn set_wifi_sync(udid: &str, on: bool) -> Result<(), String> {
    run(async {
        let d = find(udid).await?;
        let mut l = session(&provider(&d)).await?;
        within(10, l.set_value("EnableWifiConnections", Value::Boolean(on), Some(WIRELESS))).await?;
        let now = within(10, l.get_value(Some("EnableWifiConnections"), Some(WIRELESS)))
            .await?
            .as_boolean();
        if now == Some(on) {
            Ok(())
        } else {
            Err("The iPhone didn't accept the change. Unlock it and try again.".into())
        }
    })
}

// ------------------------------------------------------------------ scan

/// Reads everything for a check-up. `include_media` counts photos and videos,
/// which takes a while on big libraries; `cancel` stops that part early.
pub fn scan(
    udid: &str,
    include_media: bool,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(PhoneProgress),
) -> Result<PhoneReport, String> {
    let started = Instant::now();
    let snap = run(scan_inner(udid, include_media, cancel, progress))?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    Ok(report_for(snap, now, started.elapsed().as_millis() as u64))
}

fn step(progress: &mut dyn FnMut(PhoneProgress), what: &str) {
    progress(PhoneProgress { step: what.into(), files: 0 });
}

async fn scan_inner(
    udid: &str,
    include_media: bool,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(PhoneProgress),
) -> Result<PhoneSnapshot, String> {
    let d = find(udid).await?;
    let p = provider(&d);
    let mut unavailable = Vec::new();

    step(progress, "Reading phone details");
    let mut l = session(&p).await?;
    let root = within(15, l.get_value(None, None))
        .await?
        .into_dictionary()
        .unwrap_or_default();
    let domain = |r: Result<Value, String>| r.ok().and_then(Value::into_dictionary).unwrap_or_default();
    let disk = domain(within(10, l.get_value(None, Some("com.apple.disk_usage"))).await);
    let batt = domain(within(10, l.get_value(None, Some("com.apple.mobile.battery"))).await);
    let wifi_sync = within(10, l.get_value(Some("EnableWifiConnections"), Some(WIRELESS)))
        .await
        .ok()
        .and_then(|v| v.as_boolean());
    let backup_encrypted = within(10, l.get_value(Some("WillEncrypt"), Some("com.apple.mobile.backup")))
        .await
        .ok()
        .and_then(|v| v.as_boolean());
    drop(l);

    let product_type = s(&root, "ProductType").unwrap_or_default();
    let device = PhoneInfo {
        udid: d.udid.clone(),
        name: s(&root, "DeviceName").unwrap_or_else(|| "iPhone".into()),
        model: model_name(&product_type),
        product_type,
        ios_version: s(&root, "ProductVersion"),
        build: s(&root, "BuildVersion"),
        serial: s(&root, "SerialNumber"),
        wifi_address: s(&root, "WiFiAddress"),
        bluetooth_address: s(&root, "BluetoothAddress"),
        link: link(&d),
    };

    let mut storage = match (num(&disk, "TotalDiskCapacity"), num(&disk, "TotalDataAvailable").or(num(&disk, "AmountDataAvailable"))) {
        (Some(total_bytes), Some(free_bytes)) if total_bytes > 0 => Some(PhoneStorage { total_bytes, free_bytes }),
        _ => None,
    };

    step(progress, "Checking the battery");
    let mut battery = PhoneBattery {
        level_percent: num(&batt, "BatteryCurrentCapacity").map(|v| v.min(100) as u8),
        charging: boolean(&batt, "BatteryIsCharging"),
        ..Default::default()
    };
    match diagnostics_battery(&p).await {
        Ok(Some(reg)) => merge_battery(&mut battery, &reg),
        _ => unavailable.push("Battery health (the iPhone didn't share it)".to_string()),
    }

    step(progress, "Measuring apps");
    let apps = match apps(&p).await {
        Ok(a) => Some(a),
        Err(_) => {
            unavailable.push("App sizes".to_string());
            None
        }
    };

    step(progress, "Reading crash reports");
    let today = (SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) / 86_400) as i64;
    let crashes = match crash_names(&p).await {
        Ok(names) => Some(summarize_crashes(&names, today, CRASH_DAYS)),
        Err(_) => {
            unavailable.push("Crash reports".to_string());
            None
        }
    };

    let mut media = None;
    if include_media || storage.is_none() {
        match within(15, AfcClient::connect(&p)).await {
            Ok(mut afc) => {
                if storage.is_none() {
                    if let Ok(info) = within(10, afc.get_device_info_raw()).await {
                        let n = |k: &str| info.get(k).and_then(|v| v.parse::<u64>().ok());
                        if let (Some(total_bytes), Some(free_bytes)) = (n("FSTotalBytes"), n("FSFreeBytes")) {
                            storage = Some(PhoneStorage { total_bytes, free_bytes });
                        }
                    }
                }
                if include_media {
                    step(progress, "Counting photos and videos");
                    media = Some(count_media(&mut afc, cancel, progress).await);
                }
            }
            Err(_) if include_media => unavailable.push("Photos and videos".to_string()),
            Err(_) => {}
        }
    }
    if storage.is_none() {
        unavailable.push("Storage".to_string());
    }

    Ok(PhoneSnapshot {
        device,
        storage,
        battery: Some(battery),
        apps,
        media,
        crashes,
        security: PhoneSecurity {
            passcode_set: boolean(&root, "PasswordProtected"),
            wifi_sync,
            backup_encrypted,
        },
        unavailable,
    })
}

async fn diagnostics_battery(p: &UsbmuxdProvider) -> Result<Option<Dictionary>, String> {
    let mut diag = within(15, DiagnosticsRelayClient::connect(p)).await?;
    let mut reg = within(15, diag.ioregistry(None, None, Some("IOPMPowerSource"))).await?;
    if reg.is_none() {
        reg = within(15, diag.ioregistry(None, Some("AppleSmartBattery"), None)).await?;
    }
    let _ = within(5, diag.goodbye()).await;
    Ok(reg)
}

/// Battery health from the battery's own registry entry. Key names vary by iOS version.
pub(crate) fn merge_battery(b: &mut PhoneBattery, reg: &Dictionary) {
    let data = reg.get("BatteryData").and_then(|v| v.as_dictionary());
    let pick = |k: &str| num(reg, k).or_else(|| data.and_then(|d| num(d, k)));
    b.cycle_count = pick("CycleCount").map(|v| v as u32);
    let design = pick("DesignCapacity").filter(|v| *v > 0);
    // MaxCapacity is a percentage on newer iPhones, mAh on older ones.
    let full = pick("NominalChargeCapacity")
        .or_else(|| pick("AppleRawMaxCapacity"))
        .or_else(|| pick("MaxCapacity").filter(|v| *v > 100))
        .filter(|v| *v > 0);
    b.design_capacity_mah = design.map(|v| v as u32);
    b.full_charge_capacity_mah = full.map(|v| v as u32);
    b.health_percent = match (full, design) {
        (Some(f), Some(d)) => Some(((f as f64 / d as f64) * 100.0).round().min(100.0) as u8),
        _ => pick("MaximumCapacityPercent").map(|v| v.min(100) as u8),
    };
    // Reported in hundredths of a degree Celsius.
    b.temperature_c = signed(reg, "Temperature")
        .filter(|t| (500..=8000).contains(t))
        .map(|t| t as f32 / 100.0);
    if b.level_percent.is_none() && num(reg, "MaxCapacity") == Some(100) {
        b.level_percent = num(reg, "CurrentCapacity").map(|cur| cur.min(100) as u8);
    }
    if b.charging.is_none() {
        b.charging = boolean(reg, "IsCharging");
    }
}

async fn apps(p: &UsbmuxdProvider) -> Result<Vec<PhoneApp>, String> {
    let mut ip = within(15, InstallationProxyClient::connect(p)).await?;
    let attrs = [
        "CFBundleIdentifier",
        "CFBundleDisplayName",
        "CFBundleName",
        "CFBundleShortVersionString",
        "StaticDiskUsage",
        "DynamicDiskUsage",
    ];
    let mut opts = Dictionary::new();
    opts.insert("ApplicationType".into(), Value::String("User".into()));
    opts.insert(
        "ReturnAttributes".into(),
        Value::Array(attrs.iter().map(|a| Value::String(a.to_string())).collect()),
    );
    let list = within(60, ip.browse(Some(Value::Dictionary(opts)))).await?;
    Ok(apps_from_browse(&list))
}

pub(crate) fn apps_from_browse(list: &[Value]) -> Vec<PhoneApp> {
    let mut apps: Vec<PhoneApp> = list
        .iter()
        .filter_map(Value::as_dictionary)
        .filter_map(|d| {
            let id = s(d, "CFBundleIdentifier")?;
            Some(PhoneApp {
                name: s(d, "CFBundleDisplayName")
                    .or_else(|| s(d, "CFBundleName"))
                    .filter(|n| !n.is_empty())
                    .unwrap_or_else(|| id.clone()),
                id,
                version: s(d, "CFBundleShortVersionString"),
                app_bytes: num(d, "StaticDiskUsage").unwrap_or(0),
                data_bytes: num(d, "DynamicDiskUsage").unwrap_or(0),
            })
        })
        .collect();
    apps.sort_by(|a, b| (b.app_bytes + b.data_bytes).cmp(&(a.app_bytes + a.data_bytes)).then(a.name.cmp(&b.name)));
    apps
}

async fn crash_names(p: &UsbmuxdProvider) -> Result<Vec<String>, String> {
    let mut c = within(15, CrashReportCopyMobileClient::connect(p)).await?;
    let names = within(30, c.afc_client.list_dir("/")).await?;
    Ok(names.into_iter().filter(|n| n != "." && n != "..").collect())
}

const PHOTO_EXT: [&str; 8] = ["heic", "heif", "jpg", "jpeg", "png", "dng", "gif", "tif"];
const VIDEO_EXT: [&str; 4] = ["mov", "mp4", "m4v", "hevc"];
const LARGEST: usize = 10;

/// Sizes of the camera roll originals under /DCIM. One request per file, so
/// big libraries take a while; progress is reported every 100 files.
async fn count_media(afc: &mut AfcClient, cancel: &AtomicBool, progress: &mut dyn FnMut(PhoneProgress)) -> MediaSummary {
    let mut m = MediaSummary { complete: true, ..Default::default() };
    let mut files = 0u64;
    let dirs = within(15, afc.list_dir("/DCIM")).await.unwrap_or_default();
    'outer: for dir in dirs.iter().filter(|d| !d.starts_with('.')) {
        let path = format!("/DCIM/{dir}");
        let Ok(entries) = within(30, afc.list_dir(path.clone())).await else { continue };
        for name in entries.iter().filter(|e| !e.starts_with('.')) {
            if cancel.load(Ordering::Relaxed) {
                m.complete = false;
                break 'outer;
            }
            let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
            let is_video = VIDEO_EXT.contains(&ext.as_str());
            if !is_video && !PHOTO_EXT.contains(&ext.as_str()) {
                continue;
            }
            let Ok(info) = within(15, afc.get_file_info_raw(format!("{path}/{name}"))).await else {
                continue;
            };
            let bytes = info.get("st_size").and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
            let modified_unix = info
                .get("st_mtime")
                .and_then(|v| v.parse::<i64>().ok())
                .map(|ns| ns / 1_000_000_000);
            if is_video {
                m.videos += 1;
                m.video_bytes += bytes;
                m.largest_videos.push(MediaFile { name: name.clone(), bytes, modified_unix });
                if m.largest_videos.len() > LARGEST * 4 {
                    trim_largest(&mut m.largest_videos);
                }
            } else {
                m.photos += 1;
                m.photo_bytes += bytes;
            }
            files += 1;
            if files.is_multiple_of(100) {
                progress(PhoneProgress { step: "Counting photos and videos".into(), files });
            }
        }
    }
    trim_largest(&mut m.largest_videos);
    m
}

fn trim_largest(v: &mut Vec<MediaFile>) {
    v.sort_by_key(|f| std::cmp::Reverse(f.bytes));
    v.truncate(LARGEST);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dict(pairs: &[(&str, Value)]) -> Dictionary {
        let mut d = Dictionary::new();
        for (k, v) in pairs {
            d.insert(k.to_string(), v.clone());
        }
        d
    }

    #[test]
    fn battery_health_from_older_registry_keys() {
        let reg = dict(&[
            ("CycleCount", Value::Integer(512.into())),
            ("DesignCapacity", Value::Integer(3200.into())),
            ("AppleRawMaxCapacity", Value::Integer(2752.into())),
            ("Temperature", Value::Integer(3050.into())),
        ]);
        let mut b = PhoneBattery::default();
        merge_battery(&mut b, &reg);
        assert_eq!(b.health_percent, Some(86));
        assert_eq!(b.cycle_count, Some(512));
        assert_eq!(b.temperature_c, Some(30.5));
    }

    #[test]
    fn battery_health_from_nested_battery_data_and_percent_max() {
        let data = dict(&[
            ("CycleCount", Value::Integer(87.into())),
            ("DesignCapacity", Value::Integer(3349.into())),
        ]);
        let reg = dict(&[
            ("BatteryData", Value::Dictionary(data)),
            ("NominalChargeCapacity", Value::Integer(3412.into())),
            ("MaxCapacity", Value::Integer(100.into())),
            ("CurrentCapacity", Value::Integer(64.into())),
        ]);
        let mut b = PhoneBattery::default();
        merge_battery(&mut b, &reg);
        assert_eq!(b.health_percent, Some(100), "new batteries can exceed design; capped");
        assert_eq!(b.cycle_count, Some(87));
        assert_eq!(b.level_percent, Some(64));
    }

    #[test]
    fn apps_are_sorted_by_total_size() {
        let app = |id: &str, name: Option<&str>, st: u64, dy: u64| {
            let mut d = dict(&[
                ("CFBundleIdentifier", Value::String(id.into())),
                ("StaticDiskUsage", Value::Integer(st.into())),
                ("DynamicDiskUsage", Value::Integer(dy.into())),
            ]);
            if let Some(n) = name {
                d.insert("CFBundleDisplayName".into(), Value::String(n.into()));
            }
            Value::Dictionary(d)
        };
        let apps = apps_from_browse(&[
            app("com.small", Some("Small"), 10, 5),
            app("com.big", None, 900, 100),
            Value::String("junk".into()),
        ]);
        assert_eq!(apps.len(), 2);
        assert_eq!(apps[0].name, "com.big", "falls back to the bundle id");
        assert_eq!(apps[0].app_bytes + apps[0].data_bytes, 1000);
    }

    #[test]
    fn missing_driver_is_reported_not_panicked() {
        // No usbmuxd in CI: status must say so instead of failing.
        if std::path::Path::new("/var/run/usbmuxd").exists() {
            return;
        }
        match status() {
            PhoneStatus::DriverMissing { help } => assert!(!help.is_empty()),
            PhoneStatus::Ready { .. } => {}
        }
    }
}
