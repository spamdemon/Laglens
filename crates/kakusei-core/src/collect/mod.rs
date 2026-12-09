//! Gathers a `SystemSnapshot`. Read-only: nothing here changes the machine.

use std::collections::HashMap;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use sysinfo::{Disks, ProcessesToUpdate, System};

use crate::snapshot::*;

#[cfg(windows)]
mod windows;

/// How long CPU load is sampled. Longer = steadier numbers, slower scan.
const CPU_SAMPLE: Duration = Duration::from_millis(1500);

/// Process names that are bookkeeping entries, not real programs.
const IGNORED_PROCESSES: &[&str] = &["system idle process", "idle", "memory compression"];

/// The main screen, as the scan sees it (Windows only).
pub fn primary_display() -> Option<crate::snapshot::DisplayInfo> {
    #[cfg(windows)]
    {
        windows::primary_display()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

pub fn collect() -> SystemSnapshot {
    let mut snap = SystemSnapshot {
        collected_at_unix: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        ..Default::default()
    };

    collect_common(&mut snap);

    #[cfg(windows)]
    {
        windows::collect(&mut snap);
        snap.roblox = crate::roblox::pc::collect();
    }

    snap
}

fn collect_common(snap: &mut SystemSnapshot) {
    let mut sys = System::new();

    // CPU and per-process usage need two samples with a gap between them.
    sys.refresh_cpu_all();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    std::thread::sleep(CPU_SAMPLE.max(sysinfo::MINIMUM_CPU_UPDATE_INTERVAL));
    sys.refresh_cpu_all();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    sys.refresh_memory();

    snap.os = OsInfo {
        name: System::long_os_version().unwrap_or_else(|| "Unknown OS".into()),
        version: System::os_version().unwrap_or_default(),
        kernel: System::kernel_version().unwrap_or_default(),
        is_windows: cfg!(windows),
    };
    snap.uptime_secs = System::uptime();

    let cpus = sys.cpus();
    let logical = cpus.len().max(1);
    snap.cpu = CpuInfo {
        brand: cpus
            .first()
            .map(|c| c.brand().trim().to_string())
            .filter(|b| !b.is_empty())
            .unwrap_or_else(|| "Unknown CPU".into()),
        physical_cores: System::physical_core_count(),
        logical_cores: logical,
        usage_percent: sys.global_cpu_usage(),
        frequency_mhz: cpus.first().map(|c| c.frequency()).unwrap_or(0),
    };

    snap.memory = MemoryInfo {
        total_bytes: sys.total_memory(),
        used_bytes: sys.used_memory(),
        available_bytes: sys.available_memory(),
        swap_total_bytes: sys.total_swap(),
        swap_used_bytes: sys.used_swap(),
        installed_bytes: None,
        // The split between apps and Windows only means something on Windows.
        apps_bytes: cfg!(windows).then(|| apps_memory(&sys)),
    };

    snap.processes = group_processes(&sys, logical);
    snap.disks = collect_disks();
}

/// RAM used by everything that isn't Windows, a driver, security software
/// or Kakusei itself. An estimate: shared memory is counted per process.
fn apps_memory(sys: &System) -> u64 {
    sys.processes()
        .values()
        .filter(|p| p.thread_kind().is_none())
        .filter(|p| {
            let name = p.name().to_string_lossy();
            let lower = name.to_ascii_lowercase();
            !crate::apps::is_windows_process(&lower)
                && !IGNORED_PROCESSES.contains(&lower.as_str())
                && !crate::analyze::is_self(&lower)
        })
        .map(|p| p.memory())
        .sum::<u64>()
        .min(sys.used_memory())
}

/// Browsers and many apps spawn dozens of processes; users think in apps,
/// so we add them up by executable name.
fn group_processes(sys: &System, logical_cores: usize) -> Vec<ProcessGroup> {
    let mut groups: HashMap<String, ProcessGroup> = HashMap::new();
    for (pid, p) in sys.processes() {
        if pid.as_u32() == 0 {
            continue;
        }
        // Skip threads that sysinfo lists as tasks on Linux.
        if p.thread_kind().is_some() {
            continue;
        }
        let name = p.name().to_string_lossy().to_string();
        if name.is_empty() || IGNORED_PROCESSES.contains(&name.to_ascii_lowercase().as_str()) {
            continue;
        }
        let g = groups
            .entry(name.to_ascii_lowercase())
            .or_insert_with(|| ProcessGroup {
                name: name.clone(),
                ..Default::default()
            });
        g.instances += 1;
        g.cpu_percent += p.cpu_usage() / logical_cores as f32;
        g.memory_bytes += p.memory();
    }

    let mut list: Vec<ProcessGroup> = groups.into_values().collect();
    // Rank by a blend of CPU and memory so both kinds of hog surface.
    let total_mem = sys.total_memory().max(1) as f32;
    list.sort_by(|a, b| {
        let score = |g: &ProcessGroup| g.cpu_percent + g.memory_bytes as f32 / total_mem * 100.0;
        score(b).total_cmp(&score(a))
    });
    list.truncate(25);
    list
}

fn collect_disks() -> Vec<DiskInfo> {
    let system_mount = system_mount_point();
    let disks = Disks::new_with_refreshed_list();
    let mut out: Vec<DiskInfo> = disks
        .list()
        .iter()
        .filter(|d| d.total_space() > 0)
        .map(|d| {
            let mount = d.mount_point().to_string_lossy().to_string();
            DiskInfo {
                name: d.name().to_string_lossy().to_string(),
                is_system: mount.eq_ignore_ascii_case(&system_mount),
                mount_point: mount,
                kind: match d.kind() {
                    sysinfo::DiskKind::SSD => DiskKind::Ssd,
                    sysinfo::DiskKind::HDD => DiskKind::Hdd,
                    _ => DiskKind::Unknown,
                },
                total_bytes: d.total_space(),
                available_bytes: d.available_space(),
            }
        })
        .collect();
    out.sort_by(|a, b| {
        b.is_system
            .cmp(&a.is_system)
            .then(a.mount_point.cmp(&b.mount_point))
    });
    // The same volume can show up more than once (bind mounts, containers).
    out.dedup_by(|a, b| a.mount_point == b.mount_point);
    out
}

fn system_mount_point() -> String {
    if cfg!(windows) {
        let drive = std::env::var("SystemDrive").unwrap_or_else(|_| "C:".into());
        format!("{drive}\\")
    } else {
        "/".into()
    }
}
