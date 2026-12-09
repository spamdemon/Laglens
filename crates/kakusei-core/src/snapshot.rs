//! Raw facts about the machine, gathered by `collect`.
//!
//! Everything Windows-specific is an `Option`: `None` means "we could not
//! check this", which the analyzer treats as unknown rather than as a problem.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemSnapshot {
    /// Unix time (seconds) the snapshot was taken. Used for "driver is N days old".
    pub collected_at_unix: u64,
    pub os: OsInfo,
    pub uptime_secs: u64,
    pub cpu: CpuInfo,
    pub memory: MemoryInfo,
    pub disks: Vec<DiskInfo>,
    /// Processes grouped by executable name, heaviest first.
    pub processes: Vec<ProcessGroup>,
    pub gpus: Vec<GpuInfo>,
    pub displays: Vec<DisplayInfo>,
    pub power: Option<PowerInfo>,
    pub gaming: Option<GamingSettings>,
    pub startup_items: Option<Vec<StartupItem>>,
    pub pending_reboot: Option<bool>,
    /// Core isolation > Memory integrity (HVCI).
    pub memory_integrity: Option<bool>,
    /// Roblox on this PC (None = not checked).
    #[serde(default)]
    pub roblox: Option<RobloxPc>,
    /// Windows settings Kakusei can switch with one click.
    #[serde(default)]
    pub tweaks: Option<Tweaks>,
    /// Non-fatal problems hit while collecting (shown in the UI, never hidden).
    pub collection_errors: Vec<String>,
}

/// What affects how Roblox runs for a player on this PC.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxPc {
    pub installed: bool,
    /// "Bloxstrap" or "Fishstrap" when one of those launches Roblox.
    pub launcher: Option<String>,
    /// The Roblox player Windows runs now (it moves with each update).
    pub player_exe: Option<String>,
    /// Roblox's own "Maximum Frame Rate" setting, when it was set.
    pub fps_cap: Option<i32>,
    /// Roblox's graphics quality: 0 = Automatic, 1 to 10 = set by hand.
    pub graphics_quality: Option<u8>,
    /// Windows' graphics choice for Roblox: 0 = let Windows decide,
    /// 1 = power saving, 2 = high performance. None = never set.
    pub gpu_preference: Option<u8>,
    /// Roblox (and Bloxstrap) log files.
    pub log_bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OsInfo {
    pub name: String,
    pub version: String,
    pub kernel: String,
    pub is_windows: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuInfo {
    pub brand: String,
    pub physical_cores: Option<usize>,
    pub logical_cores: usize,
    /// Whole-machine CPU load over the sample window, 0–100.
    pub usage_percent: f32,
    pub frequency_mhz: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryInfo {
    /// What Windows can use (less than installed when some is reserved).
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
    /// RAM fitted in the PC, as the firmware reports it.
    #[serde(default)]
    pub installed_bytes: Option<u64>,
    /// Used by open apps (anything that isn't part of Windows, a driver or
    /// security software). The rest of `used_bytes` is Windows itself.
    #[serde(default)]
    pub apps_bytes: Option<u64>,
}

impl MemoryInfo {
    pub fn used_percent(&self) -> f64 {
        if self.total_bytes == 0 {
            return 0.0;
        }
        self.used_bytes as f64 / self.total_bytes as f64 * 100.0
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DiskKind {
    Ssd,
    Hdd,
    #[default]
    Unknown,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskInfo {
    pub name: String,
    pub mount_point: String,
    pub kind: DiskKind,
    pub total_bytes: u64,
    pub available_bytes: u64,
    /// The drive Windows (or the OS) is installed on.
    pub is_system: bool,
}

impl DiskInfo {
    pub fn free_percent(&self) -> f64 {
        if self.total_bytes == 0 {
            return 100.0;
        }
        self.available_bytes as f64 / self.total_bytes as f64 * 100.0
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessGroup {
    pub name: String,
    pub instances: usize,
    /// Share of the *whole machine's* CPU, 0–100 (already divided by core count).
    pub cpu_percent: f32,
    pub memory_bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GpuInfo {
    pub name: String,
    pub vendor: GpuVendor,
    pub driver_version: Option<String>,
    /// ISO date, YYYY-MM-DD.
    pub driver_date: Option<String>,
    pub vram_bytes: Option<u64>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GpuVendor {
    Nvidia,
    Amd,
    Intel,
    /// Microsoft Basic Display, remote-desktop and other virtual adapters.
    Virtual,
    #[default]
    Other,
}

impl GpuVendor {
    pub fn from_name(name: &str) -> Self {
        let n = name.to_ascii_lowercase();
        if n.contains("nvidia") || n.contains("geforce") || n.contains("quadro") {
            GpuVendor::Nvidia
        } else if n.contains("amd") || n.contains("radeon") {
            GpuVendor::Amd
        } else if n.contains("intel") {
            GpuVendor::Intel
        } else if n.contains("microsoft")
            || n.contains("virtual")
            || n.contains("remote")
            || n.contains("parsec")
            || n.contains("vmware")
            || n.contains("virtualbox")
        {
            GpuVendor::Virtual
        } else {
            GpuVendor::Other
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayInfo {
    pub device: String,
    pub adapter: String,
    pub width: u32,
    pub height: u32,
    pub current_hz: u32,
    /// Highest refresh rate the monitor offers at the *current* resolution.
    pub max_hz_at_resolution: u32,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PowerPlanKind {
    PowerSaver,
    Balanced,
    HighPerformance,
    UltimatePerformance,
    Custom,
    #[default]
    Unknown,
}

impl PowerPlanKind {
    pub fn from_guid(guid: &str) -> Self {
        match guid.trim().to_ascii_lowercase().as_str() {
            "a1841308-3541-4fab-bc81-f71556f20b4a" => PowerPlanKind::PowerSaver,
            "381b4222-f694-41f0-9685-ff5bb260df2e" => PowerPlanKind::Balanced,
            "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c" => PowerPlanKind::HighPerformance,
            "e9a42b02-d5df-448d-aa00-03f14749eb61" => PowerPlanKind::UltimatePerformance,
            "" => PowerPlanKind::Unknown,
            _ => PowerPlanKind::Custom,
        }
    }
}

/// Windows 10/11 "Power mode" slider, layered on top of the power plan.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PowerMode {
    BestPowerEfficiency,
    Balanced,
    BetterPerformance,
    BestPerformance,
}

impl PowerMode {
    pub fn from_overlay_guid(guid: &str) -> Option<Self> {
        match guid.trim().to_ascii_lowercase().as_str() {
            "961cc777-2547-4f9d-8174-7d86181b8a7a" => Some(PowerMode::BestPowerEfficiency),
            "00000000-0000-0000-0000-000000000000" => Some(PowerMode::Balanced),
            "3af9b8d9-7c97-431d-ad78-34a8bfea439f" => Some(PowerMode::BetterPerformance),
            "ded574b5-45a0-4f42-8737-46345c09c238" => Some(PowerMode::BestPerformance),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerInfo {
    pub plan_name: Option<String>,
    pub plan_kind: PowerPlanKind,
    pub power_mode: Option<PowerMode>,
    pub has_battery: bool,
    pub on_battery: Option<bool>,
    pub battery_percent: Option<u8>,
}

/// Windows settings with a one-click switch. None = couldn't be read.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tweaks {
    /// "Enhance pointer precision".
    pub mouse_acceleration: Option<bool>,
    /// Window and menu animations.
    pub animations: Option<bool>,
    /// See-through Start menu, taskbar and windows.
    pub transparency: Option<bool>,
    /// Windows clears temporary files by itself.
    pub storage_sense: Option<bool>,
    /// Any of the Sticky / Filter / Toggle Keys pop-up shortcuts is on.
    #[serde(default)]
    pub key_shortcuts: Option<bool>,
    /// Sticky, Filter or Toggle Keys itself is on: someone uses them.
    #[serde(default)]
    pub key_features_in_use: Option<bool>,
    /// "End task" in the taskbar menu. None: this Windows doesn't have it.
    #[serde(default)]
    pub end_task: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GamingSettings {
    pub game_mode_enabled: Option<bool>,
    /// Xbox Game Bar "Record what happened" (always-on background capture).
    pub background_recording_enabled: Option<bool>,
    /// Hardware-accelerated GPU scheduling.
    pub hags_enabled: Option<bool>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupItem {
    /// Stable id, e.g. "hkcu-run:Discord" or "user-folder:Spotify.lnk".
    pub id: String,
    pub name: String,
    pub command: String,
    pub source: String,
    pub enabled: bool,
    /// Kakusei can switch this off without admin rights (per-user entries).
    pub can_toggle: bool,
    pub advice: StartupAdvice,
    pub advice_reason: String,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StartupAdvice {
    /// Safe to turn off: you can open it yourself when you need it.
    Disable,
    /// Depends on whether you rely on it starting automatically.
    #[default]
    Optional,
    /// Drivers, security and system components: leave on.
    Keep,
}
