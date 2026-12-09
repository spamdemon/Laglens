//! A realistic "laggy gaming PC" used by tests, `kakusei-cli --demo` and the
//! UI's browser preview. Not real data from any machine.

use crate::snapshot::*;

const GIB: u64 = 1024 * 1024 * 1024;
const MIB: u64 = 1024 * 1024;

pub fn sample_snapshot() -> SystemSnapshot {
    let startup = [
        ("Discord", true),
        ("Steam", true),
        ("EpicGamesLauncher", true),
        ("OneDrive", true),
        ("Spotify", true),
        ("iCUE", true),
        ("Razer Synapse", true),
        ("Microsoft Teams", true),
        ("Adobe Creative Cloud", true),
        ("EA app", true),
        ("Battle.net", true),
        ("Opera GX Browser Assistant", true),
        ("Wallpaper Engine", true),
        ("Zoom", true),
        ("Ubisoft Connect", false),
        ("RtkAudUService", true),
    ];

    SystemSnapshot {
        collected_at_unix: 1_796_515_200, // 2026-12-06
        os: OsInfo {
            name: "Windows 11 Home 24H2".into(),
            version: "11 (26100)".into(),
            kernel: "26100".into(),
            is_windows: true,
        },
        uptime_secs: 12 * 86_400 + 4 * 3600,
        cpu: CpuInfo {
            brand: "AMD Ryzen 5 5600X 6-Core Processor".into(),
            physical_cores: Some(6),
            logical_cores: 12,
            usage_percent: 41.0,
            frequency_mhz: 3701,
        },
        memory: MemoryInfo {
            total_bytes: 16 * GIB,
            used_bytes: 14 * GIB,
            available_bytes: 2 * GIB,
            swap_total_bytes: 8 * GIB,
            swap_used_bytes: 3 * GIB,
            installed_bytes: Some(16 * GIB),
            // Chrome, Discord, Steam, Spotify and friends.
            apps_bytes: Some(8 * GIB),
        },
        disks: vec![
            DiskInfo {
                name: "Samsung SSD 970 EVO 500GB".into(),
                mount_point: "C:\\".into(),
                kind: DiskKind::Ssd,
                total_bytes: 465 * GIB,
                available_bytes: 31 * GIB,
                is_system: true,
            },
            DiskInfo {
                name: "Games".into(),
                mount_point: "D:\\".into(),
                kind: DiskKind::Hdd,
                total_bytes: 1863 * GIB,
                available_bytes: 412 * GIB,
                is_system: false,
            },
        ],
        processes: vec![
            pg("chrome.exe", 38, 6.5, 4300 * MIB),
            pg("Discord.exe", 7, 3.1, 890 * MIB),
            pg("MsMpEng.exe", 1, 18.4, 310 * MIB),
            pg("iCUE.exe", 1, 4.2, 420 * MIB),
            pg("steamwebhelper.exe", 9, 1.2, 760 * MIB),
            pg("wallpaper64.exe", 1, 2.8, 380 * MIB),
            pg("explorer.exe", 1, 0.6, 210 * MIB),
            pg("Spotify.exe", 6, 0.9, 540 * MIB),
        ],
        gpus: vec![GpuInfo {
            name: "NVIDIA GeForce RTX 3060".into(),
            vendor: GpuVendor::Nvidia,
            driver_version: Some("31.0.15.3623".into()),
            driver_date: Some("2025-08-14".into()),
            vram_bytes: Some(12 * GIB),
        }],
        displays: vec![DisplayInfo {
            device: "\\\\.\\DISPLAY1".into(),
            adapter: "NVIDIA GeForce RTX 3060".into(),
            width: 2560,
            height: 1440,
            current_hz: 60,
            max_hz_at_resolution: 165,
            is_primary: true,
        }],
        power: Some(PowerInfo {
            plan_name: Some("Balanced".into()),
            plan_kind: PowerPlanKind::Balanced,
            power_mode: Some(PowerMode::Balanced),
            has_battery: false,
            on_battery: None,
            battery_percent: None,
        }),
        gaming: Some(GamingSettings {
            game_mode_enabled: Some(true),
            background_recording_enabled: Some(true),
            hags_enabled: Some(true),
        }),
        startup_items: Some(
            startup
                .iter()
                .map(|(n, e)| {
                    let command = format!("C:\\Program Files\\{n}\\{n}.exe");
                    let (advice, why) = crate::fixes::startup_advice(n, &command);
                    StartupItem {
                        id: format!("hkcu-run:{n}"),
                        name: n.to_string(),
                        command,
                        source: "Registry (this user)".into(),
                        enabled: *e,
                        can_toggle: true,
                        advice,
                        advice_reason: why.into(),
                    }
                })
                .collect(),
        ),
        pending_reboot: Some(false),
        memory_integrity: Some(true),
        roblox: Some(RobloxPc {
            installed: true,
            launcher: None,
            player_exe: Some(r"C:\Users\alex\AppData\Local\Roblox\Versions\version-3f1c2a9d\RobloxPlayerBeta.exe".into()),
            fps_cap: Some(60),
            graphics_quality: Some(0),
            gpu_preference: None,
            log_bytes: 612 * 1024 * 1024,
        }),
        tweaks: Some(Tweaks {
            mouse_acceleration: Some(true),
            animations: Some(true),
            transparency: Some(true),
            storage_sense: Some(false),
            key_shortcuts: Some(true),
            key_features_in_use: Some(false),
            end_task: Some(false),
        }),
        collection_errors: vec![],
    }
}

fn pg(name: &str, instances: usize, cpu: f32, mem: u64) -> ProcessGroup {
    ProcessGroup {
        name: name.into(),
        instances,
        cpu_percent: cpu,
        memory_bytes: mem,
    }
}
