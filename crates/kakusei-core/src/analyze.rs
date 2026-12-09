//! Turns a `SystemSnapshot` into plain-English findings.
//!
//! Rules are pure functions of the snapshot, so they can be unit-tested on
//! any OS with hand-built snapshots. When a fact is unknown (`None`) the rule
//! stays silent instead of guessing.

use serde::{Deserialize, Serialize};

use crate::fixes::{Action, FixRequest};
use crate::shortcuts::{Shortcut, ShortcutRef};
use crate::snapshot::*;

const GIB: u64 = 1024 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Severity {
    /// Clearly hurting performance; fix first.
    Critical,
    /// Likely costing performance.
    Warning,
    /// Worth knowing; a tip or a trade-off, not a fault.
    Info,
    /// Checked and fine.
    Good,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Category {
    Display,
    Cpu,
    Memory,
    Graphics,
    Power,
    Storage,
    Gaming,
    Startup,
    Windows,
    Battery,
    Apps,
    Security,
    Network,
    Roblox,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    /// Stable id, e.g. "display.refresh-rate". Useful for telemetry-free
    /// support ("what does memory.pressure mean?") and for v0.2 auto-fixes.
    pub id: String,
    pub severity: Severity,
    pub category: Category,
    pub title: String,
    /// What we saw and why it matters.
    pub detail: String,
    /// What to do about it.
    pub fix: Option<String>,
    pub shortcut: Option<ShortcutRef>,
    /// A one-click fix or next step, when Kakusei can do more than explain.
    pub action: Option<Action>,
    /// A limit of the hardware itself (too little RAM, a hard drive).
    /// Shown on its own, and never costs points: no setting can change it,
    /// so a PC tuned as far as it goes can score 100.
    #[serde(default)]
    pub hardware: bool,
}

impl Finding {
    pub(crate) fn new(id: &str, severity: Severity, category: Category, title: impl Into<String>) -> Self {
        Finding {
            id: id.into(),
            severity,
            category,
            title: title.into(),
            detail: String::new(),
            fix: None,
            shortcut: None,
            action: None,
            hardware: false,
        }
    }
    pub(crate) fn hardware(mut self) -> Self {
        self.hardware = true;
        self
    }
    pub(crate) fn detail(mut self, d: impl Into<String>) -> Self {
        self.detail = d.into();
        self
    }
    pub(crate) fn fix(mut self, f: impl Into<String>) -> Self {
        self.fix = Some(f.into());
        self
    }
    /// Fixes only work on Windows; elsewhere the finding just explains.
    fn action_if(mut self, windows: bool, a: Action) -> Self {
        if windows {
            self.action = Some(a);
        }
        self
    }
    pub(crate) fn shortcut(mut self, s: Shortcut) -> Self {
        self.shortcut = Some(s.into());
        self
    }
}

pub fn analyze(s: &SystemSnapshot) -> Vec<Finding> {
    let mut out = Vec::new();
    display(s, &mut out);
    cpu(s, &mut out);
    memory(s, &mut out);
    processes(s, &mut out);
    graphics(s, &mut out);
    power(s, &mut out);
    storage(s, &mut out);
    gaming(s, &mut out);
    roblox(s, &mut out);
    startup(s, &mut out);
    windows(s, &mut out);
    tweaks(s, &mut out);
    out.sort_by(|a, b| {
        a.severity
            .cmp(&b.severity)
            .then(a.category.cmp(&b.category))
    });
    out
}

/// 100 = everything software can fix is fixed. Info and Good findings and
/// hardware limits never cost points.
pub fn score(findings: &[Finding]) -> u8 {
    let penalty: u32 = findings
        .iter()
        .filter(|f| !f.hardware)
        .map(|f| match f.severity {
            Severity::Critical => 22,
            Severity::Warning => 9,
            _ => 0,
        })
        .sum();
    100u32.saturating_sub(penalty) as u8
}

pub fn verdict(score: u8) -> &'static str {
    match score {
        90..=100 => "Your PC is in great shape",
        70..=89 => "A few things are holding your PC back",
        45..=69 => "Several problems are slowing your PC down",
        _ => "Your PC has serious performance problems",
    }
}

// ------------------------------------------------------------------ rules

fn display(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    for (i, d) in s.displays.iter().enumerate() {
        let label = if s.displays.len() > 1 {
            format!("Display {} ({}×{})", i + 1, d.width, d.height)
        } else {
            format!("Your display ({}×{})", d.width, d.height)
        };
        // 59 vs 60 Hz and 143 vs 144 Hz are the same mode; ignore tiny gaps.
        if d.max_hz_at_resolution >= d.current_hz + 5 {
            let big_gap = d.current_hz <= 75 && d.max_hz_at_resolution >= 120;
            out.push(
                Finding::new(
                    "display.refresh-rate",
                    if big_gap { Severity::Critical } else { Severity::Warning },
                    Category::Display,
                    format!(
                        "Monitor is running at {} Hz but supports {} Hz",
                        d.current_hz, d.max_hz_at_resolution
                    ),
                )
                .detail(if big_gap {
                    format!(
                        "{label} is set to {} Hz. You're only seeing {}% of the frames your monitor can show, \
                         so games and even the mouse cursor feel choppier than they should. \
                         This is one of the most common reasons a new monitor \"feels laggy\".",
                        d.current_hz,
                        d.current_hz * 100 / d.max_hz_at_resolution.max(1)
                    )
                } else {
                    format!(
                        "{label} is set to {} Hz. It can do {} Hz, which is a little smoother and lowers input lag slightly.",
                        d.current_hz, d.max_hz_at_resolution
                    )
                })
                .fix(format!(
                    "Settings → System → Display → Advanced display → Choose a refresh rate → {} Hz. \
                     If {} Hz isn't listed, check you're using DisplayPort or a high-speed HDMI cable.",
                    d.max_hz_at_resolution, d.max_hz_at_resolution
                ))
                .shortcut(Shortcut::DisplaySettings)
                .action_if(
                    s.os.is_windows,
                    Action::Fix {
                        request: FixRequest::SetRefreshRate {
                            device: d.device.clone(),
                            hz: d.max_hz_at_resolution,
                        },
                        label: format!("Switch to {} Hz", d.max_hz_at_resolution),
                        explain: format!(
                            "Changes {} from {} Hz to {} Hz. You'll get 15 seconds to confirm it looks right; \
                             if you don't confirm (for example, if the screen goes black), it switches back by itself.",
                            label.to_lowercase(), d.current_hz, d.max_hz_at_resolution
                        ),
                    },
                ),
            );
        } else if d.current_hz >= 100 {
            out.push(
                Finding::new(
                    "display.refresh-rate",
                    Severity::Good,
                    Category::Display,
                    format!("Monitor is running at its full {} Hz", d.current_hz),
                )
                .detail(format!(
                    "{label} is using the highest refresh rate it supports."
                )),
            );
        }
    }
}

fn cpu(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    let usage = s.cpu.usage_percent;
    let hogs = top_by_cpu(s, 3);
    if usage >= 60.0 {
        let critical = usage >= 85.0;
        out.push(
            Finding::new(
                "cpu.busy",
                if critical { Severity::Critical } else { Severity::Warning },
                Category::Cpu,
                format!("CPU was {usage:.0}% busy during the scan"),
            )
            .detail(format!(
                "If you weren't gaming or rendering during the scan, background programs are using CPU \
                 time your games need, which causes stutters and low 1% lows. {}",
                if hogs.is_empty() {
                    String::new()
                } else {
                    format!("Biggest users right now: {hogs}.")
                }
            ))
            .fix("Close or pause the programs listed above. If it's Windows Update or antivirus, let it finish once — it's temporary."),
        );
    } else {
        out.push(
            Finding::new(
                "cpu.busy",
                Severity::Good,
                Category::Cpu,
                format!("CPU has headroom ({usage:.0}% in use)"),
            )
            .detail("Nothing in the background is hammering your processor."),
        );
    }

    if s.cpu.logical_cores > 0 && s.cpu.logical_cores < 4 {
        out.push(
            Finding::new(
                "cpu.few-cores",
                Severity::Info,
                Category::Cpu,
                format!("Your CPU has only {} threads", s.cpu.logical_cores),
            )
            .detail(
                "Most current games are built for 6+ threads. Keeping background apps closed matters \
                 more on your PC than on most — but this is a hardware limit software can't remove.",
            )
            .hardware(),
        );
    }
}

fn memory(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    let m = &s.memory;
    if m.total_bytes == 0 {
        return;
    }
    let pct = m.used_percent();
    let hogs = top_by_memory(s, 3);
    // How full RAM would be with every open app closed: what Windows itself uses.
    let windows_pct = m.apps_bytes.map(|a| m.used_bytes.saturating_sub(a) as f64 / m.total_bytes as f64 * 100.0);
    if pct >= 80.0 && windows_pct.is_some_and(|w| w >= 80.0) {
        let apps = m.apps_bytes.unwrap_or(0);
        out.push(
            Finding::new(
                "memory.pressure",
                Severity::Warning,
                Category::Memory,
                format!("RAM is {pct:.0}% full, mostly by Windows itself"),
            )
            .detail(format!(
                "{} of {} is in use, and open apps account for only about {}. The rest is Windows, its \
                 drivers and security, which need 2 to 3 GB on any PC. Cleaning files doesn't change RAM, \
                 and closing apps won't lower it much more: {} is simply small for Windows today.",
                fmt_bytes(m.used_bytes),
                fmt_bytes(m.total_bytes),
                fmt_bytes(apps),
                fmt_bytes(m.total_bytes)
            ))
            .fix(
                "More RAM is the real fix: 8 GB at least, 16 GB for newer games. Until then, open only what you're \
                 using, and restart every few days. \"RAM cleaner\" tools only push data onto the disk, which makes \
                 things slower.",
            )
            .hardware(),
        );
    } else if pct >= 80.0 {
        let mut f = Finding::new(
            "memory.pressure",
            if pct >= 90.0 { Severity::Critical } else { Severity::Warning },
            Category::Memory,
            format!("RAM is {pct:.0}% full"),
        )
        .detail(format!(
            "{} of {} is in use{}. When RAM runs out, Windows pushes data onto the disk, which is \
             far slower and shows up as stutters, hitching and slow alt-tabbing. Cleaning up files doesn't \
             change this; closing programs does. {}",
            fmt_bytes(m.used_bytes),
            fmt_bytes(m.total_bytes),
            m.apps_bytes.map(|a| format!(", about {} of it by open apps", fmt_bytes(a))).unwrap_or_default(),
            if hogs.is_empty() { String::new() } else { format!("Biggest users: {hogs}.") }
        ))
        .fix(
            "Close the biggest memory users before gaming — browsers with many tabs are the usual cause. \
             \"RAM cleaner\" tools don't fix this; closing the actual programs does.",
        );
        if s.os.is_windows {
            f.action = Some(Action::CloseApps { label: "Close background apps".into(), app: None });
        }
        out.push(f);
    } else {
        out.push(
            Finding::new(
                "memory.pressure",
                Severity::Good,
                Category::Memory,
                format!("Plenty of free RAM ({pct:.0}% used)"),
            )
            .detail(format!(
                "{} free of {}. Windows itself always uses 2 to 3 GB, so used RAM never gets close to zero; \
                 that's normal.",
                fmt_bytes(m.available_bytes),
                fmt_bytes(m.total_bytes)
            )),
        );
    }

    let total_gib = m.total_bytes as f64 / GIB as f64;
    if total_gib < 7.5 {
        out.push(
            Finding::new(
                "memory.small",
                Severity::Warning,
                Category::Memory,
                format!("Only {} of RAM installed", fmt_bytes(m.total_bytes)),
            )
            .detail(
                "Most current games list 16 GB as recommended and 8 GB as the minimum. \
                 This is a hardware limit: no software setting can make up for it.",
            )
            .fix("Adding RAM is usually the cheapest upgrade with the biggest effect on stutter.")
            .hardware(),
        );
    } else if total_gib < 14.5 {
        out.push(
            Finding::new(
                "memory.small",
                Severity::Info,
                Category::Memory,
                format!("{} of RAM is tight for newer games", fmt_bytes(m.total_bytes)),
            )
            .detail(
                "Many games released since 2023 recommend 16 GB. You'll get the most out of what you \
                 have by closing browsers and launchers before playing.",
            )
            .hardware(),
        );
    }

    // RAM fitted but not usable: "Maximum memory" in msconfig, memory set
    // aside for built-in graphics, or a stick that isn't seated properly.
    if let Some(installed) = m.installed_bytes {
        let missing = installed.saturating_sub(m.total_bytes);
        if missing >= GIB && missing as f64 >= installed as f64 * 0.15 {
            let half_gone = m.total_bytes * 2 <= installed;
            out.push(
                Finding::new(
                    "memory.limited",
                    if half_gone { Severity::Warning } else { Severity::Info },
                    Category::Memory,
                    format!("{} of RAM is installed, but Windows can use only {}", fmt_bytes(installed), fmt_bytes(m.total_bytes)),
                )
                .detail(format!(
                    "{} is set aside before Windows starts. Built-in graphics normally reserve some (up to 2 GB on \
                     some PCs). {}",
                    fmt_bytes(missing),
                    if half_gone {
                        "Losing half or more usually means a setting or a loose memory stick, which is worth fixing: it's free RAM."
                    } else {
                        "If your PC has a graphics card, the BIOS may still be reserving memory for the built-in graphics."
                    }
                ))
                .fix(
                    "Press Win + R, type msconfig, then Boot → Advanced options: if \"Maximum memory\" is ticked, untick it \
                     and restart. If that wasn't it, check the BIOS setting for built-in graphics memory (UMA frame \
                     buffer), and that every memory stick is pushed fully into its slot.",
                ),
            );
        }
    }
}

/// This app's own process (current name, or LagLens before v0.2.1), which
/// is busy while it scans and must never be reported as a background hog.
pub(crate) fn is_self(process_name: &str) -> bool {
    let lower = process_name.to_ascii_lowercase();
    lower.starts_with("kakusei") || lower.starts_with("laglens")
}

fn processes(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    let total_mem = s.memory.total_bytes.max(1);
    let mut shown = 0;
    for p in &s.processes {
        if shown >= 4 {
            break;
        }
        if is_self(&p.name) {
            continue;
        }
        let lower = p.name.to_ascii_lowercase();
        let mem_share = p.memory_bytes as f64 / total_mem as f64;
        let cpu_hog = p.cpu_percent >= 15.0;
        let mem_hog = mem_share >= 0.20 && p.memory_bytes >= 2 * GIB;
        if !cpu_hog && !mem_hog {
            continue;
        }
        let friendly = friendly_process_name(&lower).unwrap_or(&p.name);
        let what = match (cpu_hog, mem_hog) {
            (true, true) => format!(
                "{:.0}% CPU and {} of RAM",
                p.cpu_percent,
                fmt_bytes(p.memory_bytes)
            ),
            (true, false) => format!("{:.0}% of your CPU", p.cpu_percent),
            _ => format!("{} of RAM", fmt_bytes(p.memory_bytes)),
        };
        let instances = if p.instances > 1 {
            format!(" across {} processes", p.instances)
        } else {
            String::new()
        };
        let mut f = Finding::new(
            "process.heavy",
            Severity::Warning,
            if cpu_hog { Category::Cpu } else { Category::Memory },
            format!("{friendly} is using {what}"),
        )
        .detail(format!(
            "{} ({}){instances}. {}",
            friendly,
            p.name,
            explain_process(&lower).unwrap_or(
                "If you don't need it while gaming, close it first — or check whether it's supposed to be running at all."
            )
        ));
        if let Some(fix) = process_fix(&lower) {
            f = f.fix(fix);
        }
        if let Some(id) = crate::apps::app_id(&lower).filter(|_| s.os.is_windows) {
            f.action = Some(Action::CloseApps { label: format!("Close {friendly}"), app: Some(id.into()) });
        }
        out.push(f);
        shown += 1;
    }
}

fn graphics(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    if s.gpus.is_empty() {
        return;
    }
    let real: Vec<&GpuInfo> = s
        .gpus
        .iter()
        .filter(|g| g.vendor != GpuVendor::Virtual)
        .collect();
    if real.is_empty() {
        out.push(
            Finding::new(
                "gpu.no-driver",
                Severity::Critical,
                Category::Graphics,
                "No proper graphics driver is installed",
            )
            .detail(
                "Windows is using a generic fallback display driver, so your graphics card is barely being \
                 used. Games will run terribly or not at all until this is fixed.",
            )
            .fix("Install the driver from your GPU maker (NVIDIA, AMD or Intel), then restart.")
            .shortcut(Shortcut::GraphicsSettings),
        );
        return;
    }

    for g in real {
        let Some(age) = g
            .driver_date
            .as_deref()
            .and_then(days_since(s.collected_at_unix))
        else {
            continue;
        };
        let months = age / 30;
        let shortcut = match g.vendor {
            GpuVendor::Nvidia => Some(Shortcut::NvidiaDrivers),
            GpuVendor::Amd => Some(Shortcut::AmdDrivers),
            GpuVendor::Intel => Some(Shortcut::IntelDrivers),
            _ => None,
        };
        // Laptop makers often ship old Intel drivers on purpose; never escalate those.
        let severity = if age > 365 && g.vendor != GpuVendor::Intel {
            Some(Severity::Warning)
        } else if age > 180 {
            Some(Severity::Info)
        } else {
            None
        };
        match severity {
            Some(sev) => {
                let mut f = Finding::new(
                    "gpu.driver-age",
                    sev,
                    Category::Graphics,
                    format!("{} driver is {months} months old", g.name),
                )
                .detail(format!(
                    "Driver {} from {}. GPU drivers regularly ship performance fixes for new games; \
                     an old driver can mean lower FPS, stutter or crashes in recent titles.",
                    g.driver_version.as_deref().unwrap_or("(unknown version)"),
                    g.driver_date.as_deref().unwrap_or("?")
                ))
                .fix("Install the latest driver from your GPU maker. On a laptop, check the laptop maker's site first.");
                if let Some(sc) = shortcut {
                    f = f.shortcut(sc);
                }
                out.push(f);
            }
            None => out.push(
                Finding::new(
                    "gpu.driver-age",
                    Severity::Good,
                    Category::Graphics,
                    format!("{} driver is up to date", g.name),
                )
                .detail(format!(
                    "Driver from {} ({} months old).",
                    g.driver_date.as_deref().unwrap_or("?"),
                    months
                )),
            ),
        }
    }
}

fn power(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    let Some(p) = &s.power else { return };

    if p.on_battery == Some(true) {
        out.push(
            Finding::new(
                "power.battery",
                Severity::Warning,
                Category::Power,
                "Running on battery",
            )
            .detail(format!(
                "Laptops cut CPU and GPU speed on battery — often by half or more{}. \
                     This alone can explain low FPS.",
                p.battery_percent
                    .map(|b| format!(" (battery at {b}%)"))
                    .unwrap_or_default()
            ))
            .fix("Plug in the charger when gaming."),
        );
    }

    let plan_name = p.plan_name.clone().unwrap_or_else(|| "Unknown".into());
    match p.plan_kind {
        PowerPlanKind::PowerSaver => out.push(
            Finding::new(
                "power.plan",
                if p.has_battery { Severity::Warning } else { Severity::Critical },
                Category::Power,
                "Power saver plan is active",
            )
            .detail("Power saver caps CPU speed to save energy. On a gaming PC this directly lowers FPS.")
            .fix("Switch to Balanced or High performance in Power settings.")
            .shortcut(Shortcut::PowerSettings)
            .action_if(
                s.os.is_windows,
                Action::Fix {
                    request: FixRequest::SwitchToBalancedPlan,
                    label: "Switch to Balanced".into(),
                    explain: "Switches your power plan from Power saver to Balanced, which lets the CPU boost when it's busy and still saves power when idle.".into(),
                },
            ),
        ),
        _ if p.power_mode == Some(PowerMode::BestPowerEfficiency) => out.push(
            Finding::new(
                "power.mode",
                Severity::Warning,
                Category::Power,
                "Power mode is set to \"Best power efficiency\"",
            )
            .detail(format!(
                "Your plan is {plan_name}, but the power mode slider is on its lowest setting, which \
                 holds back CPU boost clocks."
            ))
            .fix("Settings → System → Power → Power mode → Best performance (at least while gaming).")
            .shortcut(Shortcut::PowerSettings)
            .action_if(
                s.os.is_windows,
                Action::Fix {
                    request: FixRequest::SetBestPerformanceMode,
                    label: "Set Best performance".into(),
                    explain: "Moves the Windows power mode slider to Best performance (Settings → System → Power → Power mode). Uses a little more power and heat.".into(),
                },
            ),
        ),
        PowerPlanKind::HighPerformance | PowerPlanKind::UltimatePerformance => out.push(
            Finding::new(
                "power.plan",
                Severity::Good,
                Category::Power,
                format!("Power plan: {plan_name}"),
            )
            .detail("Your CPU is allowed to run at full speed."),
        ),
        _ if p.power_mode == Some(PowerMode::BestPerformance) => out.push(
            Finding::new(
                "power.plan",
                Severity::Good,
                Category::Power,
                "Power mode: Best performance",
            )
            .detail("Your CPU is allowed to run at full speed."),
        ),
        PowerPlanKind::Balanced => out.push(
            Finding::new(
                "power.plan",
                Severity::Info,
                Category::Power,
                "Power plan: Balanced",
            )
            .detail(
                "Balanced is fine for most modern PCs. Switching power mode to \"Best performance\" while \
                 gaming can smooth out frame times on some CPUs, at the cost of more heat and power.",
            )
            .fix("Optional: Settings → System → Power → Power mode → Best performance. (A future version will switch this on only while you game.)")
            .shortcut(Shortcut::PowerSettings)
            .action_if(
                s.os.is_windows,
                Action::Fix {
                    request: FixRequest::SetBestPerformanceMode,
                    label: "Set Best performance".into(),
                    explain: "Moves the Windows power mode slider to Best performance (Settings → System → Power → Power mode). Uses a little more power and heat.".into(),
                },
            ),
        ),
        _ => {}
    }
}

fn storage(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    if let Some(sys) = s.disks.iter().find(|d| d.is_system) {
        let free_pct = sys.free_percent();
        let free = sys.available_bytes;
        let drive = sys.mount_point.trim_end_matches('\\');
        if free_pct < 5.0 || free < 5 * GIB {
            out.push(storage_full(drive, sys, Severity::Critical, s.os.is_windows));
        } else if free_pct < 10.0 || free < 15 * GIB {
            out.push(storage_full(drive, sys, Severity::Warning, s.os.is_windows));
        }

        // sysinfo reports many Linux/VM virtual disks as rotational, so only trust it on Windows.
        if sys.kind == DiskKind::Hdd && s.os.is_windows {
            out.push(
                Finding::new(
                    "storage.system-hdd",
                    Severity::Warning,
                    Category::Storage,
                    "Windows is installed on a hard drive (HDD)",
                )
                .detail(
                    "Hard drives are many times slower than SSDs at the small random reads Windows and games \
                     do constantly. This is the most common cause of slow boot, slow app launches and \
                     texture pop-in or stutter.",
                )
                .fix("Moving Windows to an SSD is the single biggest upgrade for this PC.")
                .hardware(),
            );
        } else if sys.kind == DiskKind::Ssd && free_pct >= 10.0 && free >= 15 * GIB {
            out.push(
                Finding::new(
                    "storage.system",
                    Severity::Good,
                    Category::Storage,
                    format!("Windows drive is an SSD with {} free", fmt_bytes(free)),
                )
                .detail(format!("{drive} has {free_pct:.0}% free space.")),
            );
        }
    }

    for d in s
        .disks
        .iter()
        .filter(|d| s.os.is_windows && !d.is_system && d.kind == DiskKind::Hdd)
    {
        out.push(
            Finding::new(
                "storage.game-hdd",
                Severity::Info,
                Category::Storage,
                format!("{} is a hard drive", d.mount_point.trim_end_matches('\\')),
            )
            .detail(
                "Games installed here will load slower and some open-world games stutter while streaming \
                 textures. Keep your most-played games on an SSD.",
            )
            .hardware(),
        );
    }
}

fn storage_full(drive: &str, d: &DiskInfo, severity: Severity, windows: bool) -> Finding {
    Finding::new(
        "storage.system-full",
        severity,
        Category::Storage,
        format!("Windows drive ({drive}) is almost full"),
    )
    .detail(format!(
        "Only {} free ({:.0}%). Windows needs free space for updates, the page file and temporary \
         files; a nearly full drive slows everything down and can make games crash.",
        fmt_bytes(d.available_bytes),
        d.free_percent()
    ))
    .fix("Clean up temporary files and leftovers, then use \"What's using space\" to find big folders you don't need, like games you no longer play.")
    .shortcut(Shortcut::StorageSettings)
    .action_if(windows, Action::OpenCleanup { label: "Free up space".into() })
}

fn gaming(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    let Some(g) = &s.gaming else { return };

    match g.game_mode_enabled {
        Some(false) => out.push(
            Finding::new("gaming.game-mode", Severity::Warning, Category::Gaming, "Game Mode is off")
                .detail(
                    "Game Mode tells Windows to give your game priority and to hold off Windows Update \
                     installs and restart prompts while you play.",
                )
                .fix("Settings → Gaming → Game Mode → On.")
                .shortcut(Shortcut::GameModeSettings)
                .action_if(
                    s.os.is_windows,
                    Action::Fix {
                        request: FixRequest::EnableGameMode,
                        label: "Turn on Game Mode".into(),
                        explain: "Turns on Game Mode, the same switch as Settings → Gaming → Game Mode.".into(),
                    },
                ),
        ),
        Some(true) => out.push(
            Finding::new("gaming.game-mode", Severity::Good, Category::Gaming, "Game Mode is on")
                .detail("Windows will prioritise your game while it runs."),
        ),
        None => {}
    }

    if g.background_recording_enabled == Some(true) {
        out.push(
            Finding::new(
                "gaming.background-recording",
                Severity::Warning,
                Category::Gaming,
                "Xbox Game Bar is recording in the background",
            )
            .detail(
                "\"Record what happened\" constantly records your screen so you can save clips. That costs \
                 GPU time and a few percent of FPS in every game, even if you never save a clip.",
            )
            .fix("Turn off \"Record what happened\" unless you actually use it. (Your GPU's own clipping tool, like NVIDIA ShadowPlay, is usually lighter.)")
            .shortcut(Shortcut::CaptureSettings)
            .action_if(
                s.os.is_windows,
                Action::Fix {
                    request: FixRequest::DisableBackgroundRecording,
                    label: "Turn off background recording".into(),
                    explain: "Turns off \"Record what happened\". You can still record clips manually with Win + Alt + R. Takes effect the next time you start a game.".into(),
                },
            ),
        );
    }
}

fn roblox(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    use crate::roblox::pc::is_integrated;
    let Some(r) = &s.roblox else { return };
    if !r.installed {
        return;
    }
    let hz = s.displays.iter().find(|d| d.is_primary).or(s.displays.first()).map(|d| d.current_hz).filter(|h| *h > 0);

    if let (Some(cap), Some(hz)) = (r.fps_cap, hz) {
        if cap > 0 && hz > 60 && (cap as u32) + 5 < hz {
            let mut fix = format!(
                "In Roblox press Esc → Settings → Maximum Frame Rate and pick {hz} (or the closest option below it)."
            );
            if let Some(l) = &r.launcher {
                fix.push_str(&format!(" {l} has its own frame rate limit too; check it in {l}'s settings."));
            }
            out.push(
                Finding::new("roblox.fps-cap", Severity::Info, Category::Roblox, format!("Roblox is capped at {cap} FPS on your {hz} Hz screen"))
                    .detail("Roblox never draws more frames than its Maximum Frame Rate setting, so your screen shows fewer frames than it could and games feel less smooth.")
                    .fix(fix),
            );
        }
    }

    let real: Vec<&GpuInfo> = s.gpus.iter().filter(|g| g.vendor != GpuVendor::Virtual).collect();
    let integrated = real.iter().find(|g| is_integrated(g));
    let dedicated = real.iter().find(|g| matches!(g.vendor, GpuVendor::Nvidia | GpuVendor::Amd | GpuVendor::Intel) && !is_integrated(g));

    if let (Some(q), Some(igpu), None) = (r.graphics_quality, integrated, dedicated) {
        if q >= 7 {
            out.push(
                Finding::new(
                    "roblox.graphics-high",
                    Severity::Warning,
                    Category::Roblox,
                    format!("Roblox graphics are set to {q} of 10 on built-in graphics"),
                )
                .detail(format!(
                    "{} is built into the processor and shares its memory and power. Roblox at high graphics on it usually means low, uneven frame rates.",
                    igpu.name
                ))
                .fix("In Roblox press Esc → Settings → Graphics Mode → Automatic, or keep it on Manual and lower Graphics Quality to 3–5 bars."),
            );
        }
    }

    if let (Some(igpu), Some(dgpu), Some(_)) = (integrated, dedicated, &r.player_exe) {
        if r.gpu_preference == Some(2) {
            out.push(
                Finding::new("roblox.gpu", Severity::Good, Category::Roblox, format!("Roblox uses your {}", dgpu.name))
                    .detail("Windows is set to run Roblox on your graphics card, not the built-in graphics."),
            );
        } else {
            out.push(
                Finding::new("roblox.gpu", Severity::Warning, Category::Roblox, "Roblox may be running on your built-in graphics")
                    .detail(format!(
                        "This PC has two graphics chips: the built-in {} and the much faster {}. Windows often gives Roblox the built-in one to save power, which can cost most of your frame rate.",
                        igpu.name, dgpu.name
                    ))
                    .fix("Settings → System → Display → Graphics → Roblox → High performance.")
                    .shortcut(Shortcut::GraphicsSettings)
                    .action_if(
                        s.os.is_windows,
                        Action::Fix {
                            request: FixRequest::RobloxHighPerformanceGpu,
                            label: "Run Roblox on the graphics card".into(),
                            explain: format!(
                                "Sets Windows' graphics choice for Roblox to High performance ({}), the same switch as Settings → Display → Graphics. It takes effect the next time Roblox starts. Roblox installs each update in a new folder, so the scan may offer this again after an update.",
                                dgpu.name
                            ),
                        },
                    ),
            );
        }
    }

    if let Some(p) = s.processes.iter().find(|p| p.name.eq_ignore_ascii_case("RobloxPlayerBeta.exe")) {
        if p.instances >= 2 {
            out.push(
                Finding::new("roblox.many-windows", Severity::Info, Category::Roblox, format!("{} Roblox windows are open", p.instances))
                    .detail(format!(
                        "Each Roblox window is a whole copy of the game. Together they're using {} of memory and {:.0}% of the CPU.",
                        fmt_bytes(p.memory_bytes),
                        p.cpu_percent
                    ))
                    .fix("Close the ones you aren't playing in."),
            );
        }
    }

    if r.log_bytes >= 300 * 1024 * 1024 {
        out.push(
            Finding::new("roblox.logs", Severity::Info, Category::Roblox, format!("Roblox has {} of old log files", fmt_bytes(r.log_bytes)))
                .detail("Roblox writes a new log every time it starts and never deletes the old ones.")
                .fix("Clean up → Roblox logs (with Roblox closed).")
                .action_if(s.os.is_windows, Action::OpenCleanup { label: "Clean up Roblox logs".into() }),
        );
    }
}

fn startup(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    let Some(items) = &s.startup_items else {
        return;
    };
    let enabled: Vec<&StartupItem> = items.iter().filter(|i| i.enabled).collect();
    let n = enabled.len();
    let names: Vec<&str> = enabled.iter().take(8).map(|i| i.name.as_str()).collect();
    let list = if n > 8 {
        format!("{} and {} more", names.join(", "), n - 8)
    } else {
        names.join(", ")
    };

    let severity = match n {
        0..=5 => Severity::Good,
        6..=11 => Severity::Info,
        _ => Severity::Warning,
    };
    let mut f = Finding::new(
        "startup.count",
        severity,
        Category::Startup,
        if n == 0 {
            "No apps start with Windows".to_string()
        } else {
            format!("{n} apps start automatically with Windows")
        },
    );
    if n > 0 {
        f = f.detail(format!(
            "{list}. Each one slows down boot and many keep running in the background, quietly using RAM \
             and CPU while you game."
        ));
    }
    if severity != Severity::Good {
        f = f
            .fix("Disable anything you don't need the moment your PC starts. You can still open those apps yourself when you want them.")
            .shortcut(Shortcut::StartupApps)
            .action_if(
                s.os.is_windows,
                Action::ChooseStartupApps { label: "Choose apps to turn off".into() },
            );
    }
    out.push(f);
}

fn windows(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    if s.pending_reboot == Some(true) {
        out.push(
            Finding::new(
                "windows.pending-reboot",
                Severity::Warning,
                Category::Windows,
                "Windows is waiting for a restart to finish updates",
            )
            .detail(
                "Half-installed updates keep background update services busy and can trigger restart \
                 prompts mid-game.",
            )
            .fix("Restart once when convenient.")
            .shortcut(Shortcut::WindowsUpdate),
        );
    }

    let days = s.uptime_secs / 86_400;
    if days >= 7 {
        out.push(
            Finding::new(
                "windows.uptime",
                Severity::Info,
                Category::Windows,
                format!("Your PC hasn't restarted in {days} days"),
            )
            .detail(
                "Long uptimes let memory leaks and stuck background tasks pile up. Note: with Fast Startup \
                 (on by default), \"Shut down\" doesn't reset this — only \"Restart\" does.",
            )
            .fix("Use Restart (not Shut down) every few days."),
        );
    }

    if s.memory_integrity == Some(true) {
        out.push(
            Finding::new(
                "windows.memory-integrity",
                Severity::Info,
                Category::Windows,
                "Memory integrity (Core isolation) is on",
            )
            .detail(
                "This security feature blocks malicious drivers. It can cost a few percent of FPS in some \
                 games. We recommend leaving it on — only turn it off if you understand the security \
                 trade-off.",
            )
            .shortcut(Shortcut::CoreIsolation),
        );
    }
}

/// Windows settings with a one-click switch. All tips: they never cost points.
fn tweaks(s: &SystemSnapshot, out: &mut Vec<Finding>) {
    let Some(t) = &s.tweaks else { return };
    let win = s.os.is_windows;
    let real: Vec<&GpuInfo> = s.gpus.iter().filter(|g| g.vendor != GpuVendor::Virtual).collect();
    let built_in_only = !real.is_empty() && real.iter().all(|g| crate::roblox::pc::is_integrated(g));
    let small_ram = s.memory.total_bytes > 0 && s.memory.total_bytes < 15 * GIB / 2;
    let low_end = built_in_only || small_ram;
    let why_low_end = match (small_ram, built_in_only) {
        (true, true) => format!("only {} of RAM and built-in graphics", fmt_bytes(s.memory.total_bytes)),
        (true, false) => format!("only {} of RAM", fmt_bytes(s.memory.total_bytes)),
        _ => "built-in graphics".to_string(),
    };

    if t.mouse_acceleration == Some(true) {
        out.push(
            Finding::new("tweak.mouse-acceleration", Severity::Info, Category::Gaming, "Mouse acceleration is on")
                .detail(
                    "Windows' \"Enhance pointer precision\" moves the pointer further when you move the mouse faster, so \
                     the same hand movement doesn't always aim the same distance. Most players turn it off for \
                     shooters. It doesn't change FPS.",
                )
                .action_if(
                    win,
                    Action::Fix {
                        request: FixRequest::DisableMouseAcceleration,
                        label: "Turn off mouse acceleration".into(),
                        explain: "Turns off Enhance pointer precision (Settings → Bluetooth & devices → Mouse → Additional mouse settings). The pointer may feel slower at first; raise the pointer speed if so.".into(),
                    },
                ),
        );
    }
    if low_end && t.animations == Some(true) {
        out.push(
            Finding::new("tweak.animations", Severity::Info, Category::Windows, "Window animations are on")
                .detail(format!(
                    "On a PC with {why_low_end}, turning off animations makes Windows feel snappier: windows and \
                     menus open at once instead of fading and sliding. Games aren't affected."
                ))
                .action_if(
                    win,
                    Action::Fix {
                        request: FixRequest::TurnOffAnimations,
                        label: "Turn off animations".into(),
                        explain: "Turns off Animation effects (Settings → Accessibility → Visual effects).".into(),
                    },
                ),
        );
    }
    if low_end && t.transparency == Some(true) {
        out.push(
            Finding::new("tweak.transparency", Severity::Info, Category::Windows, "Transparency effects are on")
                .detail(format!(
                    "The see-through Start menu, taskbar and window backgrounds keep the graphics busier. On a PC with \
                     {why_low_end}, turning them off saves a little power and memory."
                ))
                .action_if(
                    win,
                    Action::Fix {
                        request: FixRequest::TurnOffTransparency,
                        label: "Turn off transparency".into(),
                        explain: "Turns off Transparency effects (Settings → Personalization → Colors). The taskbar and Start menu become solid.".into(),
                    },
                ),
        );
    }
    if t.storage_sense == Some(false) {
        out.push(
            Finding::new("tweak.storage-sense", Severity::Info, Category::Storage, "Storage Sense is off")
                .detail(
                    "Storage Sense is Windows' own cleanup: it clears temporary files by itself when the drive runs low, \
                     so the PC stays tidy between cleanups.",
                )
                .action_if(
                    win,
                    Action::Fix {
                        request: FixRequest::TurnOnStorageSense,
                        label: "Turn on Storage Sense".into(),
                        explain: "Turns on Storage Sense (Settings → System → Storage). With Windows' standard settings it also empties Recycle Bin items older than 30 days; you can change that in the same place. Files in Downloads aren't touched.".into(),
                    },
                ),
        );
    }
    // Only the shortcuts, and never for someone who uses the features.
    if t.key_shortcuts == Some(true) && t.key_features_in_use != Some(true) {
        out.push(
            Finding::new("tweak.key-shortcuts", Severity::Info, Category::Gaming, "Sticky Keys pop-ups can interrupt your games")
                .detail(
                    "Pressing Shift five times, or holding Shift or Num Lock for a few seconds, opens an accessibility \
                     pop-up that pulls you out of your game. Turning off just these shortcuts stops that; Sticky Keys and \
                     Filter Keys stay available in Settings if you ever need them.",
                )
                .action_if(
                    win,
                    Action::Fix {
                        request: FixRequest::TurnOffKeyShortcuts,
                        label: "Turn off the pop-ups".into(),
                        explain: "Turns off the keyboard shortcuts for Sticky Keys, Filter Keys and Toggle Keys (Settings → Accessibility → Keyboard). The features themselves stay available there.".into(),
                    },
                ),
        );
    }
    if t.end_task == Some(false) {
        out.push(
            Finding::new("tweak.end-task", Severity::Info, Category::Windows, "End task isn't in the taskbar menu")
                .detail(
                    "Windows 11 can add End task to the menu you get by right-clicking an app on the taskbar, so a frozen \
                     game closes in two clicks, without opening Task Manager.",
                )
                .action_if(
                    win,
                    Action::Fix {
                        request: FixRequest::TurnOnEndTask,
                        label: "Turn on End task".into(),
                        explain: "Turns on End task (Settings → System → For developers). Like Task Manager, it closes the app straight away, so only use it on an app that's stuck.".into(),
                    },
                ),
        );
    }
}

// ------------------------------------------------------------------ helpers

fn top_by_cpu(s: &SystemSnapshot, n: usize) -> String {
    let mut v: Vec<&ProcessGroup> = s
        .processes
        .iter()
        .filter(|p| p.cpu_percent >= 2.0 && !is_self(&p.name))
        .collect();
    v.sort_by(|a, b| b.cpu_percent.total_cmp(&a.cpu_percent));
    v.iter()
        .take(n)
        .map(|p| format!("{} ({:.0}%)", display_name(p), p.cpu_percent))
        .collect::<Vec<_>>()
        .join(", ")
}

fn top_by_memory(s: &SystemSnapshot, n: usize) -> String {
    let mut v: Vec<&ProcessGroup> = s
        .processes
        .iter()
        .filter(|p| p.memory_bytes >= 300 * 1024 * 1024)
        .collect();
    v.sort_by_key(|p| std::cmp::Reverse(p.memory_bytes));
    v.iter()
        .take(n)
        .map(|p| format!("{} ({})", display_name(p), fmt_bytes(p.memory_bytes)))
        .collect::<Vec<_>>()
        .join(", ")
}

fn display_name(p: &ProcessGroup) -> String {
    friendly_process_name(&p.name.to_ascii_lowercase())
        .map(str::to_string)
        .unwrap_or_else(|| p.name.clone())
}

pub fn friendly_process_name(lower: &str) -> Option<&'static str> {
    Some(match lower {
        "chrome.exe" | "chrome" => "Google Chrome",
        "msedge.exe" | "msedge" => "Microsoft Edge",
        "firefox.exe" | "firefox" => "Firefox",
        "opera.exe" | "opera_gx.exe" => "Opera",
        "brave.exe" | "brave" => "Brave",
        "discord.exe" | "discord" => "Discord",
        "steamwebhelper.exe" => "Steam (web helper)",
        "msmpeng.exe" => "Microsoft Defender",
        "searchindexer.exe" | "searchprotocolhost.exe" => "Windows Search indexer",
        "tiworker.exe" | "trustedinstaller.exe" | "mousocoreworker.exe" => "Windows Update",
        "onedrive.exe" => "OneDrive",
        "wallpaper32.exe" | "wallpaper64.exe" => "Wallpaper Engine",
        "icue.exe" => "Corsair iCUE",
        "armourycrate.service.exe" | "armourycrate.usersessionhelper.exe" => "ASUS Armoury Crate",
        "razer synapse service.exe" | "razer central.exe" | "razerappengine.exe" => "Razer Synapse",
        "dwm.exe" => "Desktop Window Manager",
        "system" => "Windows kernel & drivers",
        "teams.exe" | "ms-teams.exe" => "Microsoft Teams",
        "spotify.exe" => "Spotify",
        _ => return None,
    })
}

fn explain_process(lower: &str) -> Option<&'static str> {
    Some(match lower {
        "chrome.exe" | "msedge.exe" | "firefox.exe" | "opera.exe" | "opera_gx.exe" | "brave.exe"
        | "chrome" | "msedge" | "firefox" | "brave" => {
            "Browsers run every tab and extension as its own process, and video tabs keep using the GPU too."
        }
        "discord.exe" | "discord" => {
            "Discord's in-game overlay and hardware acceleration can cost FPS, especially on weaker GPUs."
        }
        "steamwebhelper.exe" => "This is Steam's built-in browser (store, friends list, overlay).",
        "msmpeng.exe" => {
            "Windows' antivirus is scanning. Usually temporary — it's often a scheduled scan or a scan of a freshly installed game."
        }
        "searchindexer.exe" | "searchprotocolhost.exe" => {
            "Windows is indexing files for search. It normally backs off when you're busy, but can spike after big installs."
        }
        "tiworker.exe" | "trustedinstaller.exe" | "mousocoreworker.exe" => {
            "Windows Update is installing or preparing updates in the background."
        }
        "onedrive.exe" => "OneDrive is syncing files, which uses disk, CPU and network.",
        "wallpaper32.exe" | "wallpaper64.exe" => "Animated wallpapers keep using your GPU behind your game.",
        "icue.exe" | "armourycrate.service.exe" | "armourycrate.usersessionhelper.exe"
        | "razer synapse service.exe" | "razer central.exe" | "razerappengine.exe" => {
            "RGB and peripheral software is known for heavy background CPU use."
        }
        "dwm.exe" => "Windows' compositor. High usage usually means overlays, animated effects or many high-refresh monitors.",
        "system" => {
            "This is Windows itself plus your drivers. Sustained high usage here often points to a misbehaving driver (network, audio or storage)."
        }
        _ => return None,
    })
}

fn process_fix(lower: &str) -> Option<&'static str> {
    Some(match lower {
        "chrome.exe" | "msedge.exe" | "firefox.exe" | "opera.exe" | "opera_gx.exe" | "brave.exe"
        | "chrome" | "msedge" | "firefox" | "brave" => {
            "Close the browser (or at least video tabs) before gaming."
        }
        "discord.exe" | "discord" => {
            "Discord → Settings → Game Overlay: turn it off if you don't use it."
        }
        "msmpeng.exe" | "tiworker.exe" | "trustedinstaller.exe" | "mousocoreworker.exe"
        | "searchindexer.exe" => "Let it finish — don't kill it. Rescan in a few minutes.",
        "onedrive.exe" => "Pause syncing from the OneDrive tray icon while gaming.",
        "wallpaper32.exe" | "wallpaper64.exe" => {
            "Set Wallpaper Engine to pause when another app is fullscreen."
        }
        "icue.exe" | "armourycrate.service.exe" | "armourycrate.usersessionhelper.exe"
        | "razer synapse service.exe" | "razer central.exe" | "razerappengine.exe" => {
            "Save your lighting profile to the device's onboard memory, then stop the app starting with Windows."
        }
        _ => return None,
    })
}

pub fn fmt_bytes(b: u64) -> String {
    let g = b as f64 / GIB as f64;
    if g >= 1.0 {
        format!("{g:.1} GB")
    } else {
        format!("{:.0} MB", b as f64 / (1024.0 * 1024.0))
    }
}

/// Returns a closure computing whole days between an ISO date and `now_unix`.
fn days_since(now_unix: u64) -> impl Fn(&str) -> Option<u64> {
    move |iso: &str| {
        let mut it = iso.split('-').map(|p| p.parse::<i64>().ok());
        let (y, m, d) = (it.next()??, it.next()??, it.next()??);
        let then = days_from_civil(y, m, d);
        let now = (now_unix / 86_400) as i64;
        (now >= then).then(|| (now - then) as u64)
    }
}

/// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant's algorithm).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sample::sample_snapshot;

    fn ids(f: &[Finding], sev: Severity) -> Vec<String> {
        f.iter()
            .filter(|x| x.severity == sev)
            .map(|x| x.id.clone())
            .collect()
    }

    #[test]
    fn civil_dates() {
        assert_eq!(days_from_civil(1970, 1, 1), 0);
        assert_eq!(days_from_civil(2000, 3, 1), 11_017);
        assert_eq!(days_since(86_400 * 10)("1970-01-04"), Some(7));
        assert_eq!(days_since(0)("2030-01-01"), None);
    }

    #[test]
    fn sample_pc_flags_the_expected_problems() {
        let f = analyze(&sample_snapshot());
        let crit = ids(&f, Severity::Critical);
        let warn = ids(&f, Severity::Warning);
        assert!(
            crit.contains(&"display.refresh-rate".to_string()),
            "{crit:?}"
        );
        assert!(warn.contains(&"memory.pressure".to_string()), "{warn:?}");
        assert!(warn.contains(&"gaming.background-recording".to_string()));
        assert!(warn.contains(&"startup.count".to_string()));
        assert!(warn.contains(&"gpu.driver-age".to_string()));
        assert!(warn.contains(&"storage.system-full".to_string()));
        assert!(warn.contains(&"process.heavy".to_string()));
        // Findings are ordered worst-first.
        assert!(f.windows(2).all(|w| w[0].severity <= w[1].severity));
    }

    #[test]
    fn healthy_pc_scores_high() {
        let mut s = sample_snapshot();
        s.displays[0].current_hz = 165;
        s.memory.used_bytes = s.memory.total_bytes / 3;
        s.processes.clear();
        s.cpu.usage_percent = 5.0;
        s.gaming = Some(GamingSettings {
            game_mode_enabled: Some(true),
            background_recording_enabled: Some(false),
            hags_enabled: Some(true),
        });
        s.startup_items = Some(vec![]);
        s.gpus[0].driver_date = Some("2026-11-20".into());
        s.disks[0].available_bytes = s.disks[0].total_bytes / 2;
        s.uptime_secs = 3600;
        let f = analyze(&s);
        assert!(ids(&f, Severity::Critical).is_empty(), "{f:#?}");
        assert!(ids(&f, Severity::Warning).is_empty(), "{f:#?}");
        assert_eq!(score(&f), 100);
    }

    #[test]
    fn unknown_facts_produce_no_findings() {
        // A snapshot where nothing could be read must not invent problems.
        let f = analyze(&SystemSnapshot::default());
        assert!(f.iter().all(|x| x.severity == Severity::Good), "{f:#?}");
    }

    #[test]
    fn near_identical_refresh_rates_are_ignored() {
        let mut s = SystemSnapshot::default();
        s.displays.push(DisplayInfo {
            width: 1920,
            height: 1080,
            current_hz: 59,
            max_hz_at_resolution: 60,
            ..Default::default()
        });
        let f = analyze(&s);
        assert!(!f.iter().any(|x| x.id == "display.refresh-rate"));
    }

    #[test]
    fn virtual_only_gpu_is_critical() {
        let mut s = SystemSnapshot::default();
        s.gpus.push(GpuInfo {
            name: "Microsoft Basic Display Adapter".into(),
            vendor: GpuVendor::Virtual,
            ..Default::default()
        });
        assert!(analyze(&s)
            .iter()
            .any(|x| x.id == "gpu.no-driver" && x.severity == Severity::Critical));
    }

    #[test]
    fn power_saver_on_desktop_is_critical() {
        let s = SystemSnapshot {
            power: Some(PowerInfo {
                plan_kind: PowerPlanKind::PowerSaver,
                ..Default::default()
            }),
            ..Default::default()
        };
        assert!(analyze(&s)
            .iter()
            .any(|x| x.id == "power.plan" && x.severity == Severity::Critical));
    }

    fn roblox_pc(gpus: Vec<GpuInfo>, pc: RobloxPc, hz: u32) -> SystemSnapshot {
        let mut s = sample_snapshot();
        s.gpus = gpus;
        s.roblox = Some(pc);
        for d in &mut s.displays {
            d.current_hz = hz;
        }
        s
    }

    fn gpu(vendor: GpuVendor, name: &str) -> GpuInfo {
        GpuInfo { name: name.into(), vendor, ..Default::default() }
    }

    fn roblox_ids(s: &SystemSnapshot) -> Vec<(String, Severity)> {
        analyze(s).into_iter().filter(|f| f.category == Category::Roblox).map(|f| (f.id, f.severity)).collect()
    }

    #[test]
    fn roblox_on_a_hybrid_laptop_gets_the_graphics_card() {
        let pc = RobloxPc { installed: true, player_exe: Some("C:/R/RobloxPlayerBeta.exe".into()), ..Default::default() };
        let gpus = vec![gpu(GpuVendor::Intel, "Intel(R) UHD Graphics"), gpu(GpuVendor::Nvidia, "NVIDIA GeForce RTX 4060 Laptop GPU")];
        let s = roblox_pc(gpus.clone(), pc.clone(), 144);
        let f = analyze(&s).into_iter().find(|f| f.id == "roblox.gpu").unwrap();
        assert_eq!(f.severity, Severity::Warning);
        assert!(matches!(f.action, Some(Action::Fix { request: FixRequest::RobloxHighPerformanceGpu, .. })) || !s.os.is_windows);
        let set = roblox_pc(gpus, RobloxPc { gpu_preference: Some(2), ..pc }, 144);
        assert_eq!(roblox_ids(&set), vec![("roblox.gpu".to_string(), Severity::Good)]);
    }

    #[test]
    fn roblox_settings_rules() {
        let igpu = vec![gpu(GpuVendor::Intel, "Intel(R) Iris(R) Xe Graphics")];
        let pc = RobloxPc { installed: true, fps_cap: Some(60), graphics_quality: Some(9), ..Default::default() };
        let ids = roblox_ids(&roblox_pc(igpu.clone(), pc.clone(), 144));
        assert!(ids.contains(&("roblox.fps-cap".into(), Severity::Info)), "{ids:?}");
        assert!(ids.contains(&("roblox.graphics-high".into(), Severity::Warning)), "{ids:?}");
        // A 60 Hz screen, an automatic quality, or a graphics card: nothing to say.
        assert!(roblox_ids(&roblox_pc(igpu.clone(), RobloxPc { graphics_quality: Some(0), ..pc.clone() }, 60)).is_empty());
        assert!(roblox_ids(&roblox_pc(vec![gpu(GpuVendor::Nvidia, "RTX 3070")], pc.clone(), 60)).is_empty());
        assert!(roblox_ids(&roblox_pc(igpu, RobloxPc { installed: false, ..pc }, 144)).is_empty(), "not installed");
    }

    #[test]
    fn several_roblox_windows_and_logs() {
        let mut s = roblox_pc(vec![], RobloxPc { installed: true, log_bytes: 400 * 1024 * 1024, ..Default::default() }, 60);
        s.processes.push(ProcessGroup { name: "RobloxPlayerBeta.exe".into(), instances: 3, cpu_percent: 30.0, memory_bytes: 3 * GIB });
        let ids = roblox_ids(&s);
        assert!(ids.contains(&("roblox.many-windows".into(), Severity::Info)), "{ids:?}");
        assert!(ids.contains(&("roblox.logs".into(), Severity::Info)), "{ids:?}");
    }

    fn small_pc(used_gib: f64, apps_gib: f64) -> SystemSnapshot {
        let mut s = SystemSnapshot::default();
        s.os.is_windows = true;
        s.memory.total_bytes = 4 * GIB;
        s.memory.used_bytes = (used_gib * GIB as f64) as u64;
        s.memory.available_bytes = s.memory.total_bytes - s.memory.used_bytes;
        s.memory.apps_bytes = Some((apps_gib * GIB as f64) as u64);
        s
    }

    fn find<'a>(f: &'a [Finding], id: &str) -> &'a Finding {
        f.iter().find(|x| x.id == id).unwrap_or_else(|| panic!("no {id} in {f:#?}"))
    }

    #[test]
    fn a_4gb_pc_with_nothing_left_to_close_can_score_100() {
        // 3.5 of 4 GB used, but only 0.2 GB by apps: Windows itself fills it.
        let f = analyze(&small_pc(3.5, 0.2));
        let p = find(&f, "memory.pressure");
        assert!(p.hardware && p.action.is_none(), "{p:#?}");
        assert!(p.title.contains("Windows itself"));
        assert!(find(&f, "memory.small").hardware);
        assert_eq!(score(&f), 100, "hardware limits never cost points");
        // Closing 0.3 GB of apps would bring 3.3 GB under the line: that's fixable.
        assert!(!find(&analyze(&small_pc(3.3, 0.3)), "memory.pressure").hardware);
    }

    #[test]
    fn ram_full_of_apps_is_a_problem_with_a_fix() {
        let f = analyze(&small_pc(3.4, 1.5));
        let p = find(&f, "memory.pressure");
        assert!(!p.hardware);
        assert_eq!(p.severity, Severity::Warning);
        assert!(matches!(p.action, Some(Action::CloseApps { .. })));
        assert_eq!(score(&f), 91);
        // Unknown split (not Windows): the old rule, no claims about Windows.
        let mut s = small_pc(3.4, 0.0);
        s.memory.apps_bytes = None;
        assert!(!find(&analyze(&s), "memory.pressure").hardware);
    }

    #[test]
    fn ram_windows_cant_use_is_spotted() {
        let mut s = small_pc(1.0, 0.5);
        s.memory.total_bytes = 3 * GIB + GIB / 5;
        s.memory.installed_bytes = Some(8 * GIB);
        let l = analyze(&s).into_iter().find(|f| f.id == "memory.limited").unwrap();
        assert_eq!(l.severity, Severity::Warning);
        assert!(!l.hardware, "it's a setting or a loose stick: fixable");
        for (installed, usable, expect) in [(16, 15.3, None), (16, 13.9, None), (8, 6.0, Some(Severity::Info))] {
            let mut s = small_pc(1.0, 0.5);
            s.memory.installed_bytes = Some(installed * GIB);
            s.memory.total_bytes = (usable * GIB as f64) as u64;
            let got = analyze(&s).into_iter().find(|f| f.id == "memory.limited").map(|f| f.severity);
            assert_eq!(got, expect, "{installed} GB installed, {usable} usable");
        }
    }

    #[test]
    fn tweaks_are_tips_and_only_nag_low_end_pcs_about_looks() {
        let t = Tweaks {
            mouse_acceleration: Some(true),
            animations: Some(true),
            transparency: Some(true),
            storage_sense: Some(false),
            key_shortcuts: Some(true),
            key_features_in_use: Some(false),
            end_task: Some(false),
        };
        let mut low = small_pc(1.0, 0.5);
        low.tweaks = Some(t.clone());
        let f = analyze(&low);
        for id in [
            "tweak.mouse-acceleration",
            "tweak.animations",
            "tweak.transparency",
            "tweak.storage-sense",
            "tweak.key-shortcuts",
            "tweak.end-task",
        ] {
            let x = find(&f, id);
            assert_eq!(x.severity, Severity::Info, "{id}");
            assert!(matches!(x.action, Some(Action::Fix { .. })), "{id}");
        }
        let mut high = sample_snapshot();
        high.tweaks = Some(t);
        let ids: Vec<String> = analyze(&high).into_iter().map(|f| f.id).collect();
        assert!(ids.contains(&"tweak.mouse-acceleration".into()));
        assert!(!ids.contains(&"tweak.animations".into()) && !ids.contains(&"tweak.transparency".into()), "{ids:?}");
    }

    #[test]
    fn key_shortcut_and_end_task_tips_respect_the_user() {
        let ids = |t: Tweaks| {
            let mut s = sample_snapshot();
            s.tweaks = Some(t);
            analyze(&s).into_iter().map(|f| f.id).collect::<Vec<_>>()
        };
        // Someone who uses Sticky Keys keeps the shortcut.
        let uses = ids(Tweaks { key_shortcuts: Some(true), key_features_in_use: Some(true), ..Default::default() });
        assert!(!uses.contains(&"tweak.key-shortcuts".into()), "{uses:?}");
        // Unknown or already off: nothing to say.
        assert!(!ids(Tweaks { key_shortcuts: None, ..Default::default() }).contains(&"tweak.key-shortcuts".into()));
        // End task: None means this Windows doesn't have it.
        assert!(!ids(Tweaks { end_task: None, ..Default::default() }).contains(&"tweak.end-task".into()));
        assert!(!ids(Tweaks { end_task: Some(true), ..Default::default() }).contains(&"tweak.end-task".into()));
    }

    #[test]
    fn heavy_apps_kakusei_can_close_get_a_button() {
        let f = analyze(&sample_snapshot());
        let chrome = f.iter().find(|x| x.id == "process.heavy" && x.title.contains("Chrome")).unwrap();
        assert!(matches!(&chrome.action, Some(Action::CloseApps { app: Some(id), .. }) if id == "chrome"));
    }

    #[test]
    fn score_and_verdict() {
        let f = analyze(&sample_snapshot());
        let sc = score(&f);
        assert!(sc < 70, "sample PC should look unhealthy, got {sc}");
        assert_eq!(verdict(100), "Your PC is in great shape");
        assert_eq!(verdict(0), "Your PC has serious performance problems");
    }
}
