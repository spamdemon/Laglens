//! Windows-only checks. Everything here is a read; nothing is written.
//!
//! Registry reads are used where possible because they need no admin rights,
//! no COM/WMI setup and no child processes.

use std::path::PathBuf;

use windows::core::PCWSTR;
use windows::Win32::Graphics::Gdi::{
    EnumDisplayDevicesW, EnumDisplaySettingsW, DEVMODEW, DISPLAY_DEVICEW,
    DISPLAY_DEVICE_ATTACHED_TO_DESKTOP, DISPLAY_DEVICE_PRIMARY_DEVICE, ENUM_CURRENT_SETTINGS,
    ENUM_DISPLAY_SETTINGS_MODE,
};
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
use winreg::RegKey;

use crate::snapshot::*;

const GPU_CLASS_KEY: &str =
    r"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}";
const POWER_SCHEMES_KEY: &str = r"SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes";
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_KEY_WOW64: &str = r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";
const STARTUP_APPROVED: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved";

pub fn collect(snap: &mut SystemSnapshot) {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);

    let (displays, adapter_names) = displays();
    snap.displays = displays;

    match gpus(&hklm, &adapter_names) {
        Ok(g) => snap.gpus = g,
        Err(e) => snap.collection_errors.push(format!("GPU info: {e}")),
    }

    snap.power = Some(power(&hklm));
    snap.gaming = Some(gaming(&hkcu, &hklm));
    snap.startup_items = Some(startup_items(&hkcu, &hklm));
    snap.pending_reboot = Some(pending_reboot(&hklm));
    snap.memory_integrity = memory_integrity(&hklm);
}

// ---------------------------------------------------------------- displays

fn wide_to_string(w: &[u16]) -> String {
    let end = w.iter().position(|&c| c == 0).unwrap_or(w.len());
    String::from_utf16_lossy(&w[..end]).trim().to_string()
}

/// Returns active displays plus the names of every display adapter Windows
/// currently knows about (used to filter stale GPU entries in the registry).
fn displays() -> (Vec<DisplayInfo>, Vec<String>) {
    let mut out = Vec::new();
    let mut adapters = Vec::new();

    for i in 0.. {
        let mut dd = DISPLAY_DEVICEW {
            cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
            ..Default::default()
        };
        // SAFETY: dd is a correctly sized, initialised out-parameter.
        let ok = unsafe { EnumDisplayDevicesW(PCWSTR::null(), i, &mut dd, 0) };
        if !ok.as_bool() {
            break;
        }

        let adapter = wide_to_string(&dd.DeviceString);
        if !adapter.is_empty() && !adapters.contains(&adapter) {
            adapters.push(adapter.clone());
        }
        if (dd.StateFlags & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP).0 == 0 {
            continue;
        }

        let device_name = PCWSTR(dd.DeviceName.as_ptr());
        let mut current = DEVMODEW {
            dmSize: std::mem::size_of::<DEVMODEW>() as u16,
            ..Default::default()
        };
        // SAFETY: device_name points into dd, which outlives the call.
        if !unsafe { EnumDisplaySettingsW(device_name, ENUM_CURRENT_SETTINGS, &mut current) }
            .as_bool()
        {
            continue;
        }

        let (w, h) = (current.dmPelsWidth, current.dmPelsHeight);
        let mut max_hz = current.dmDisplayFrequency;
        for mode in 0u32.. {
            let mut m = DEVMODEW {
                dmSize: std::mem::size_of::<DEVMODEW>() as u16,
                ..Default::default()
            };
            // SAFETY: as above.
            let ok = unsafe {
                EnumDisplaySettingsW(device_name, ENUM_DISPLAY_SETTINGS_MODE(mode), &mut m)
            };
            if !ok.as_bool() {
                break;
            }
            if m.dmPelsWidth == w && m.dmPelsHeight == h {
                max_hz = max_hz.max(m.dmDisplayFrequency);
            }
        }

        out.push(DisplayInfo {
            device: wide_to_string(&dd.DeviceName),
            adapter,
            width: w,
            height: h,
            current_hz: current.dmDisplayFrequency,
            max_hz_at_resolution: max_hz,
            is_primary: (dd.StateFlags & DISPLAY_DEVICE_PRIMARY_DEVICE).0 != 0,
        });
    }
    (out, adapters)
}

// ---------------------------------------------------------------- GPUs

fn gpus(hklm: &RegKey, live_adapters: &[String]) -> std::io::Result<Vec<GpuInfo>> {
    let class = hklm.open_subkey(GPU_CLASS_KEY)?;
    let mut out: Vec<GpuInfo> = Vec::new();

    for sub in class.enum_keys().flatten() {
        if sub.len() != 4 || !sub.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let Ok(key) = class.open_subkey(&sub) else {
            continue;
        };
        let Ok(name) = key.get_value::<String, _>("DriverDesc") else {
            continue;
        };

        // Old cards leave entries behind; only report adapters Windows sees now.
        if !live_adapters.is_empty() && !live_adapters.iter().any(|a| a == &name) {
            continue;
        }
        if out.iter().any(|g| g.name == name) {
            continue;
        }

        let vram_bytes = [
            "HardwareInformation.qwMemorySize",
            "HardwareInformation.MemorySize",
        ]
        .iter()
        .find_map(|v| {
            key.get_raw_value(v)
                .ok()
                .and_then(|raw| le_uint(&raw.bytes))
        })
        .filter(|&b| b > 0);

        out.push(GpuInfo {
            vendor: GpuVendor::from_name(&name),
            driver_version: key.get_value::<String, _>("DriverVersion").ok(),
            driver_date: key
                .get_value::<String, _>("DriverDate")
                .ok()
                .and_then(|d| parse_mdy_date(&d)),
            vram_bytes,
            name,
        });
    }
    Ok(out)
}

fn le_uint(bytes: &[u8]) -> Option<u64> {
    match bytes.len() {
        8 => Some(u64::from_le_bytes(bytes.try_into().ok()?)),
        4 => Some(u32::from_le_bytes(bytes.try_into().ok()?) as u64),
        _ => None,
    }
}

/// Registry driver dates look like "9-15-2023" (month-day-year).
fn parse_mdy_date(s: &str) -> Option<String> {
    let mut parts = s.trim().split('-').map(|p| p.parse::<u32>().ok());
    let (m, d, y) = (parts.next()??, parts.next()??, parts.next()??);
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) || y < 1990 {
        return None;
    }
    Some(format!("{y:04}-{m:02}-{d:02}"))
}

// ---------------------------------------------------------------- power

fn power(hklm: &RegKey) -> PowerInfo {
    let mut info = PowerInfo::default();

    let mut status = SYSTEM_POWER_STATUS::default();
    // SAFETY: status is a valid out-parameter.
    if unsafe { GetSystemPowerStatus(&mut status) }.is_ok() {
        // BatteryFlag 128 = "no system battery", 255 = unknown.
        info.has_battery = status.BatteryFlag != 128 && status.BatteryFlag != 255;
        if info.has_battery {
            info.on_battery = match status.ACLineStatus {
                0 => Some(true),
                1 => Some(false),
                _ => None,
            };
            if status.BatteryLifePercent <= 100 {
                info.battery_percent = Some(status.BatteryLifePercent);
            }
        }
    }

    if let Ok(schemes) = hklm.open_subkey(POWER_SCHEMES_KEY) {
        if let Ok(guid) = schemes.get_value::<String, _>("ActivePowerScheme") {
            info.plan_kind = PowerPlanKind::from_guid(&guid);
            info.plan_name = schemes
                .open_subkey(&guid)
                .ok()
                .and_then(|k| k.get_value::<String, _>("FriendlyName").ok())
                .map(|n| friendly_name(&n));
        }
        let overlay_value = if info.on_battery == Some(true) {
            "ActiveOverlayDcPowerScheme"
        } else {
            "ActiveOverlayAcPowerScheme"
        };
        info.power_mode = schemes
            .get_value::<String, _>(overlay_value)
            .ok()
            .and_then(|g| PowerMode::from_overlay_guid(&g));
    }
    info
}

/// Built-in plan names are stored as "@%SystemRoot%\system32\powrprof.dll,-14,Balanced".
fn friendly_name(raw: &str) -> String {
    if raw.starts_with('@') {
        raw.rsplit(',').next().unwrap_or(raw).trim().to_string()
    } else {
        raw.trim().to_string()
    }
}

// ---------------------------------------------------------------- gaming

fn read_dword(root: &RegKey, path: &str, value: &str) -> Option<u32> {
    root.open_subkey(path).ok()?.get_value::<u32, _>(value).ok()
}

fn gaming(hkcu: &RegKey, hklm: &RegKey) -> GamingSettings {
    // Game Mode has been on by default since Windows 10 1903; the value only
    // exists once the user touches the toggle.
    let game_mode = read_dword(hkcu, r"Software\Microsoft\GameBar", "AutoGameModeEnabled")
        .map(|v| v != 0)
        .unwrap_or(true);

    let dvr = r"Software\Microsoft\Windows\CurrentVersion\GameDVR";
    let capture_allowed = read_dword(hkcu, dvr, "AppCaptureEnabled").map(|v| v != 0);
    let historical = read_dword(hkcu, dvr, "HistoricalCaptureEnabled").map(|v| v != 0);
    let background_recording = match (capture_allowed, historical) {
        (Some(false), _) => Some(false),
        (_, Some(h)) => Some(h),
        _ => Some(false), // default: off
    };

    let hags = read_dword(
        hklm,
        r"SYSTEM\CurrentControlSet\Control\GraphicsDrivers",
        "HwSchMode",
    )
    .map(|v| v == 2);

    GamingSettings {
        game_mode_enabled: Some(game_mode),
        background_recording_enabled: background_recording,
        hags_enabled: hags,
    }
}

// ---------------------------------------------------------------- startup

/// Task Manager stores enable/disable state in StartupApproved: an odd first
/// byte means the user disabled the entry.
fn is_approved(root: &RegKey, approved_subkey: &str, name: &str) -> bool {
    root.open_subkey(format!(r"{STARTUP_APPROVED}\{approved_subkey}"))
        .ok()
        .and_then(|k| k.get_raw_value(name).ok())
        .and_then(|v| v.bytes.first().copied())
        .map(|b| b & 1 == 0)
        .unwrap_or(true)
}

fn startup_items(hkcu: &RegKey, hklm: &RegKey) -> Vec<StartupItem> {
    let mut items = Vec::new();

    let sources: [(&RegKey, &str, &str, &str); 3] = [
        (hkcu, RUN_KEY, "Run", "Registry (this user)"),
        (hklm, RUN_KEY, "Run", "Registry (all users)"),
        (hklm, RUN_KEY_WOW64, "Run32", "Registry (all users, 32-bit)"),
    ];
    for (root, path, approved, label) in sources {
        let Ok(key) = root.open_subkey(path) else {
            continue;
        };
        for (name, value) in key.enum_values().flatten() {
            if name.is_empty() {
                continue;
            }
            items.push(StartupItem {
                enabled: is_approved(root, approved, &name),
                command: value.to_string().trim_matches('"').to_string(),
                source: label.to_string(),
                name,
            });
        }
    }

    let folders: [(Option<PathBuf>, &RegKey, &str); 2] = [
        (
            std::env::var_os("APPDATA")
                .map(|p| PathBuf::from(p).join(r"Microsoft\Windows\Start Menu\Programs\Startup")),
            hkcu,
            "Startup folder (this user)",
        ),
        (
            std::env::var_os("ProgramData")
                .map(|p| PathBuf::from(p).join(r"Microsoft\Windows\Start Menu\Programs\StartUp")),
            hklm,
            "Startup folder (all users)",
        ),
    ];
    for (dir, root, label) in folders {
        let Some(dir) = dir else { continue };
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let file_name = entry.file_name().to_string_lossy().to_string();
            if file_name.eq_ignore_ascii_case("desktop.ini") {
                continue;
            }
            let path = entry.path();
            items.push(StartupItem {
                name: path
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| file_name.clone()),
                command: path.to_string_lossy().to_string(),
                enabled: is_approved(root, "StartupFolder", &file_name),
                source: label.to_string(),
            });
        }
    }
    items
}

// ---------------------------------------------------------------- misc

fn pending_reboot(hklm: &RegKey) -> bool {
    [
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired",
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending",
    ]
    .iter()
    .any(|k| hklm.open_subkey(k).is_ok())
}

fn memory_integrity(hklm: &RegKey) -> Option<bool> {
    hklm.open_subkey(r"SYSTEM\CurrentControlSet\Control\DeviceGuard")
        .ok()?;
    Some(
        read_dword(
            hklm,
            r"SYSTEM\CurrentControlSet\Control\DeviceGuard\Scenarios\HypervisorEnforcedCodeIntegrity",
            "Enabled",
        )
        .unwrap_or(0)
            == 1,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_registry_driver_dates() {
        assert_eq!(parse_mdy_date("9-15-2023").as_deref(), Some("2023-09-15"));
        assert_eq!(parse_mdy_date("12-1-2024").as_deref(), Some("2024-12-01"));
        assert_eq!(parse_mdy_date("garbage"), None);
        assert_eq!(parse_mdy_date("13-1-2024"), None);
    }

    #[test]
    fn strips_indirect_power_plan_names() {
        assert_eq!(
            friendly_name(r"@%SystemRoot%\system32\powrprof.dll,-14,Balanced"),
            "Balanced"
        );
        assert_eq!(friendly_name("My Gaming Plan"), "My Gaming Plan");
    }
}
