//! Admin tools: read-only views an administrator wants. Recent crashes and
//! errors from the Windows logs, installed apps, and a security check
//! (antivirus, firewall, updates, accounts, programs open to the network).

#[cfg(windows)]
mod windows;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::Severity;

// ---------------------------------------------------------------- problems

/// One event as read from the log.
#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct RawEvent {
    pub log: String,
    pub source: String,
    pub id: u32,
    /// 1 = critical, 2 = error.
    pub level: u8,
    pub time: i64,
    #[serde(default)]
    pub msg: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProblemGroup {
    pub title: String,
    pub explain: String,
    pub severity: Severity,
    pub count: u32,
    pub last_unix: i64,
    pub source: String,
    pub event_id: u32,
    pub example: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProblemsReport {
    pub days: u32,
    pub blue_screens: u32,
    pub unexpected_shutdowns: u32,
    pub app_crashes: u32,
    pub groups: Vec<ProblemGroup>,
}

/// What a known event means, in plain English.
fn known(source: &str, id: u32) -> Option<(&'static str, &'static str, Severity)> {
    let s = source.to_ascii_lowercase();
    Some(match (s.as_str(), id) {
        ("microsoft-windows-kernel-power", 41) => (
            "Shut down without warning",
            "Windows lost power or froze and had to restart: a crash, a power cut, or holding the power button. Several of these point to overheating, a weak power supply or a driver problem.",
            Severity::Critical,
        ),
        ("microsoft-windows-wer-systemerrorreporting", 1001) | ("bugcheck", 1001) => (
            "Blue screen crash",
            "Windows hit a serious error and restarted (a \"blue screen\"). Usually a driver, faulty RAM or overheating. Updating graphics and chipset drivers is the first thing to try.",
            Severity::Critical,
        ),
        ("eventlog", 6008) => (
            "Previous shutdown was unexpected",
            "Windows noticed it wasn't shut down properly last time.",
            Severity::Warning,
        ),
        ("application error", 1000) => ("App crashed", "This app closed unexpectedly.", Severity::Warning),
        ("application hang", 1002) => ("App stopped responding", "This app froze and was closed.", Severity::Warning),
        (".net runtime", 1026) => ("App crashed (.NET)", "An app built on .NET closed because of an error.", Severity::Warning),
        ("disk", 7) | ("disk", 51) | ("disk", 153) | ("ntfs", 55) | ("ntfs", 98) | ("microsoft-windows-ntfs", 55) | ("microsoft-windows-ntfs", 98) => (
            "Disk errors",
            "Windows had trouble reading or writing a drive. Back up important files soon: the drive or its cable may be failing.",
            Severity::Critical,
        ),
        ("microsoft-windows-whea-logger", _) => (
            "Hardware error reported",
            "The processor, memory or a PCIe device reported an error. Often caused by overclocking or overheating; if it keeps happening, the hardware may be faulty.",
            Severity::Critical,
        ),
        ("display", 4101) | ("nvlddmkm", _) | ("amdkmdag", _) | ("amdwddmg", _) => (
            "Graphics driver crashed",
            "The graphics driver stopped responding and Windows restarted it (the screen may have flickered or gone black). Update or reinstall the graphics driver; check GPU temperatures.",
            Severity::Warning,
        ),
        ("service control manager", 7000 | 7001 | 7009 | 7011 | 7023 | 7024 | 7031 | 7034) => (
            "A Windows service failed",
            "A background service didn't start or stopped unexpectedly. One-off failures are common and usually harmless.",
            Severity::Info,
        ),
        ("microsoft-windows-windowsupdateclient", 20) => (
            "A Windows update failed",
            "An update didn't install. Windows usually retries; if it keeps failing, run Windows Update's troubleshooter.",
            Severity::Warning,
        ),
        ("microsoft-windows-dns-client", 1014) => (
            "Internet name lookups timed out",
            "Looking up a website's address took too long: a brief internet or router hiccup.",
            Severity::Info,
        ),
        ("microsoft-windows-distributedcom", 10016) | ("distributedcom", 10016) => (
            "Windows permission notice (harmless)",
            "A routine message Windows logs constantly. Safe to ignore.",
            Severity::Good,
        ),
        _ => return None,
    })
}

/// "Faulting application name: Game.exe, version: ..." → "Game.exe".
fn crashed_app(msg: &str) -> Option<String> {
    let rest = msg.split_once("application name:").or_else(|| msg.split_once("Program "))?.1;
    let name = rest.trim_start().split([',', ' ']).next()?.trim();
    (!name.is_empty()).then(|| name.to_string())
}

/// Groups raw events into plain-English problems, most serious and most
/// frequent first.
pub fn summarize(events: &[RawEvent], days: u32) -> ProblemsReport {
    let mut groups: BTreeMap<String, ProblemGroup> = BTreeMap::new();
    let (mut blue, mut shutdowns, mut crashes) = (0, 0, 0);
    for e in events {
        let msg = e.msg.as_deref().unwrap_or("").trim();
        let first_line = msg.lines().next().unwrap_or("").trim();
        let (mut title, explain, severity) = match known(&e.source, e.id) {
            Some((t, x, s)) => (t.to_string(), x.to_string(), s),
            None => (
                format!("{} error {}", e.source.trim_start_matches("Microsoft-Windows-"), e.id),
                if first_line.is_empty() { "Windows logged an error.".to_string() } else { first_line.chars().take(300).collect() },
                if e.level == 1 { Severity::Warning } else { Severity::Info },
            ),
        };
        let lower = e.source.to_ascii_lowercase();
        match (lower.as_str(), e.id) {
            ("microsoft-windows-kernel-power", 41) => shutdowns += 1,
            ("microsoft-windows-wer-systemerrorreporting", 1001) | ("bugcheck", 1001) => blue += 1,
            ("application error", 1000) | ("application hang", 1002) | (".net runtime", 1026) => {
                crashes += 1;
                if let Some(app) = crashed_app(msg) {
                    title = format!("{title}: {app}");
                }
            }
            _ => {}
        }
        let g = groups.entry(format!("{}|{}|{title}", e.source, e.id)).or_insert_with(|| ProblemGroup {
            title: title.clone(),
            explain,
            severity,
            count: 0,
            last_unix: e.time,
            source: e.source.clone(),
            event_id: e.id,
            example: (!first_line.is_empty()).then(|| first_line.chars().take(300).collect()),
        });
        g.count += 1;
        g.last_unix = g.last_unix.max(e.time);
    }
    let mut groups: Vec<ProblemGroup> = groups.into_values().collect();
    groups.sort_by(|a, b| a.severity.cmp(&b.severity).then(b.count.cmp(&a.count)).then(b.last_unix.cmp(&a.last_unix)));
    groups.truncate(60);
    ProblemsReport { days, blue_screens: blue, unexpected_shutdowns: shutdowns, app_crashes: crashes, groups }
}

// ---------------------------------------------------------------- apps

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledApp {
    pub name: String,
    pub publisher: Option<String>,
    pub version: Option<String>,
    /// "2026-03-14"
    pub installed: Option<String>,
    pub size_bytes: Option<u64>,
    /// Installed for everyone on this PC, or just this account.
    pub all_users: bool,
}

/// "20260314" → "2026-03-14".
pub fn install_date(raw: &str) -> Option<String> {
    let d = raw.trim();
    (d.len() == 8 && d.bytes().all(|b| b.is_ascii_digit())).then(|| format!("{}-{}-{}", &d[..4], &d[4..6], &d[6..]))
}

// ---------------------------------------------------------------- security

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Defender {
    pub antivirus: Option<bool>,
    pub realtime: Option<bool>,
    pub signature_age_days: Option<u32>,
    pub tamper: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FirewallProfile {
    pub profile: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LocalAccount {
    pub name: String,
    pub enabled: bool,
    pub admin: bool,
    pub last_logon_days_ago: Option<u32>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct OpenPort {
    pub port: u16,
    pub process: String,
    /// "anyNetwork", "thisNetwork" or "thisPcOnly".
    pub reach: Reach,
    pub what: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum Reach {
    AnyNetwork,
    ThisNetwork,
    ThisPcOnly,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub severity: Severity,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SecurityReport {
    pub defender: Option<Defender>,
    pub antivirus_products: Vec<String>,
    pub firewall: Vec<FirewallProfile>,
    pub last_update_days_ago: Option<u32>,
    pub last_update_id: Option<String>,
    pub uac_enabled: Option<bool>,
    pub accounts: Vec<LocalAccount>,
    pub open_ports: Vec<OpenPort>,
    /// Plain-English summary, most serious first.
    pub notes: Vec<Note>,
}

/// One listening socket as read from Windows.
#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct RawListen {
    pub port: u16,
    pub address: String,
    #[serde(default)]
    pub process: Option<String>,
}

fn port_name(port: u16, process: &str) -> Option<&'static str> {
    Some(match (port, process.to_ascii_lowercase().as_str()) {
        (135, _) => "Windows remote procedure calls (built in)",
        (139, _) | (445, _) => "Windows file and printer sharing",
        (3389, _) => "Remote Desktop",
        (5040, _) => "Windows device connections (built in)",
        (5357, _) => "Windows network discovery",
        (7680, _) => "Windows Update delivery (shares updates with nearby PCs)",
        (_, "lsass" | "wininit" | "services" | "spoolsv" | "svchost") if port >= 49152 => "Windows system service (built in)",
        (27036, _) | (27015..=27030, "steam") => "Steam (in-home streaming / game servers)",
        (_, "spotify") => "Spotify (finds speakers and devices on your network)",
        (5900, _) => "VNC remote control",
        (22, _) => "SSH remote login",
        (80, _) | (443, _) | (8080, _) => "A web server",
        _ => return None,
    })
}

pub fn classify_ports(raw: &[RawListen]) -> Vec<OpenPort> {
    let mut out: BTreeMap<(u16, String), OpenPort> = BTreeMap::new();
    for r in raw {
        let reach = match r.address.as_str() {
            "127.0.0.1" | "::1" => Reach::ThisPcOnly,
            "0.0.0.0" | "::" => Reach::AnyNetwork,
            a if a.starts_with("127.") => Reach::ThisPcOnly,
            _ => Reach::ThisNetwork,
        };
        let process = r.process.clone().unwrap_or_else(|| "unknown".into());
        let what = port_name(r.port, &process).map(str::to_string);
        let e = out.entry((r.port, process.clone())).or_insert(OpenPort { port: r.port, process, reach, what });
        e.reach = e.reach.min(reach);
    }
    let mut v: Vec<OpenPort> = out.into_values().collect();
    v.sort_by(|a, b| a.reach.cmp(&b.reach).then(a.port.cmp(&b.port)));
    v
}

/// Windows' own antivirus, under either of its names (not Bitdefender).
fn is_windows_av(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.contains("windows defender") || n.contains("microsoft defender")
}

pub fn security_notes(r: &SecurityReport) -> Vec<Note> {
    let mut n = Vec::new();
    let mut add = |severity, text: String| n.push(Note { severity, text });
    let third_party_av = r.antivirus_products.iter().any(|p| !is_windows_av(p));
    if let Some(d) = &r.defender {
        if d.realtime == Some(false) && !third_party_av {
            add(Severity::Critical, "Real-time virus protection is off. Turn it on in Windows Security → Virus & threat protection.".into());
        }
        if let Some(age) = d.signature_age_days.filter(|a| *a > 7) {
            add(Severity::Warning, format!("Virus definitions are {age} days old. Run Windows Update."));
        }
        if d.tamper == Some(false) && !third_party_av {
            add(Severity::Info, "Tamper Protection is off, so other apps could switch Windows Security off.".into());
        }
    }
    if third_party_av {
        let names: Vec<&str> = r.antivirus_products.iter().filter(|p| !is_windows_av(p)).map(String::as_str).collect();
        add(Severity::Good, format!("Antivirus: {}.", names.join(", ")));
    }
    for f in r.firewall.iter().filter(|f| !f.enabled) {
        add(Severity::Critical, format!("The firewall is off for {} networks.", f.profile));
    }
    if !r.firewall.is_empty() && r.firewall.iter().all(|f| f.enabled) {
        add(Severity::Good, "The firewall is on for every network type.".into());
    }
    match r.last_update_days_ago {
        Some(d) if d > 60 => add(Severity::Warning, format!("The last Windows update was installed {d} days ago. Check Windows Update.")),
        Some(d) => add(Severity::Good, format!("Windows was last updated {d} day{} ago.", if d == 1 { "" } else { "s" })),
        None => {}
    }
    if r.uac_enabled == Some(false) {
        add(Severity::Critical, "User Account Control is off, so apps can make admin changes without asking.".into());
    }
    let admins: Vec<&str> = r.accounts.iter().filter(|a| a.admin && a.enabled).map(|a| a.name.as_str()).collect();
    if !admins.is_empty() {
        add(Severity::Info, format!("Administrator accounts: {}.", admins.join(", ")));
    }
    if r.accounts.iter().any(|a| a.enabled && a.name.eq_ignore_ascii_case("guest")) {
        add(Severity::Warning, "The Guest account is turned on. Anyone can sign in to this PC without a password.".into());
    }
    if r.accounts.iter().any(|a| a.enabled && a.admin && a.name.eq_ignore_ascii_case("administrator")) {
        add(Severity::Warning, "The built-in Administrator account is turned on. It's a common target; turn it off unless you need it.".into());
    }
    for p in r.open_ports.iter().filter(|p| p.reach != Reach::ThisPcOnly) {
        match p.port {
            3389 => add(Severity::Warning, "Remote Desktop accepts connections from the network. Turn it off if you don't use it.".into()),
            5900 => add(Severity::Warning, format!("{} accepts VNC remote control from the network.", p.process)),
            22 => add(Severity::Info, format!("{} accepts SSH logins from the network.", p.process)),
            _ => {}
        }
    }
    n.sort_by_key(|x| x.severity);
    n
}

// ---------------------------------------------------------------- overview

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub computer_name: String,
    pub user: String,
    pub windows: Option<String>,
    pub build: Option<String>,
    pub installed_unix: Option<i64>,
    pub maker: Option<String>,
    pub model: Option<String>,
    pub bios: Option<String>,
    pub uptime_secs: u64,
    pub is_admin: Option<bool>,
}

pub fn overview() -> Overview {
    let mut o = Overview {
        computer_name: std::env::var("COMPUTERNAME").ok().or_else(sysinfo::System::host_name).unwrap_or_default(),
        user: std::env::var("USERNAME").or_else(|_| std::env::var("USER")).unwrap_or_default(),
        uptime_secs: sysinfo::System::uptime(),
        ..Default::default()
    };
    #[cfg(windows)]
    windows::fill_overview(&mut o);
    #[cfg(not(windows))]
    {
        o.windows = sysinfo::System::long_os_version();
    }
    o
}

// ---------------------------------------------------------------- public API

pub fn recent_problems(days: u32) -> Result<ProblemsReport, String> {
    let days = days.clamp(1, 30);
    #[cfg(windows)]
    {
        Ok(summarize(&windows::events(days)?, days))
    }
    #[cfg(not(windows))]
    {
        let _ = days;
        Err("Reading Windows' problem logs only works on Windows.".into())
    }
}

pub fn installed_apps() -> Result<Vec<InstalledApp>, String> {
    #[cfg(windows)]
    {
        Ok(windows::installed_apps())
    }
    #[cfg(not(windows))]
    {
        Err("Listing installed apps only works on Windows.".into())
    }
}

pub fn security() -> Result<SecurityReport, String> {
    #[cfg(windows)]
    {
        let mut r = windows::security()?;
        r.notes = security_notes(&r);
        Ok(r)
    }
    #[cfg(not(windows))]
    {
        Err("The security check only works on Windows.".into())
    }
}

// ---------------------------------------------------------------- samples

pub fn sample_problems(now: i64) -> ProblemsReport {
    let ev = |source: &str, id: u32, level: u8, ago: i64, msg: &str| RawEvent {
        log: "System".into(),
        source: source.into(),
        id,
        level,
        time: now - ago,
        msg: Some(msg.into()),
    };
    let mut list = vec![
        ev("Microsoft-Windows-Kernel-Power", 41, 1, 2 * 86_400, "The system has rebooted without cleanly shutting down first."),
        ev("Display", 4101, 2, 3 * 3600, "Display driver nvlddmkm stopped responding and has successfully recovered."),
        ev("Display", 4101, 2, 26 * 3600, "Display driver nvlddmkm stopped responding and has successfully recovered."),
        ev("Microsoft-Windows-DistributedCOM", 10016, 2, 600, "The application-specific permission settings do not grant Local Activation permission"),
        ev("Microsoft-Windows-DNS-Client", 1014, 2, 5 * 3600, "Name resolution for the name example.com timed out after none of the configured DNS servers responded."),
    ];
    for ago in [7200, 90_000, 200_000] {
        list.push(RawEvent {
            log: "Application".into(),
            source: "Application Error".into(),
            id: 1000,
            level: 2,
            time: now - ago,
            msg: Some("Faulting application name: FortniteClient-Win64-Shipping.exe, version: 4.5.0.0".into()),
        });
    }
    summarize(&list, 7)
}

pub fn sample_security() -> SecurityReport {
    let mut r = SecurityReport {
        defender: Some(Defender { antivirus: Some(true), realtime: Some(true), signature_age_days: Some(0), tamper: Some(true) }),
        antivirus_products: vec!["Windows Defender".into()],
        firewall: ["Domain", "Private", "Public"].iter().map(|p| FirewallProfile { profile: p.to_string(), enabled: *p != "Public" }).collect(),
        last_update_days_ago: Some(9),
        last_update_id: Some("KB5048667".into()),
        uac_enabled: Some(true),
        accounts: vec![
            LocalAccount { name: "alex".into(), enabled: true, admin: true, last_logon_days_ago: Some(0) },
            LocalAccount { name: "sam".into(), enabled: true, admin: false, last_logon_days_ago: Some(3) },
            LocalAccount { name: "Guest".into(), enabled: false, admin: false, last_logon_days_ago: None },
        ],
        open_ports: classify_ports(&[
            RawListen { port: 135, address: "0.0.0.0".into(), process: Some("svchost".into()) },
            RawListen { port: 445, address: "0.0.0.0".into(), process: Some("System".into()) },
            RawListen { port: 27036, address: "0.0.0.0".into(), process: Some("steam".into()) },
            RawListen { port: 3389, address: "0.0.0.0".into(), process: Some("svchost".into()) },
            RawListen { port: 6463, address: "127.0.0.1".into(), process: Some("Discord".into()) },
        ]),
        notes: vec![],
    };
    r.notes = security_notes(&r);
    r
}

pub fn sample_apps() -> Vec<InstalledApp> {
    let app = |name: &str, publisher: &str, version: &str, date: &str, mb: u64| InstalledApp {
        name: name.into(),
        publisher: Some(publisher.into()),
        version: Some(version.into()),
        installed: Some(date.into()),
        size_bytes: Some(mb * 1024 * 1024),
        all_users: true,
    };
    vec![
        app("Discord", "Discord Inc.", "1.0.9175", "2026-11-02", 412),
        app("Google Chrome", "Google LLC", "131.0.6778.86", "2026-08-19", 590),
        app("NVIDIA App", "NVIDIA Corporation", "11.0.1.163", "2026-10-11", 1210),
        app("Spotify", "Spotify AB", "1.2.52", "2026-09-30", 380),
        app("Steam", "Valve Corporation", "2.10.91.91", "2026-05-04", 820),
        app("Visual Studio Code", "Microsoft Corporation", "1.95.3", "2026-11-20", 395),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_events_and_names_crashed_apps() {
        let r = sample_problems(1_000_000);
        assert_eq!(r.unexpected_shutdowns, 1);
        assert_eq!(r.app_crashes, 3);
        assert_eq!(r.blue_screens, 0);
        assert_eq!(r.groups[0].severity, Severity::Critical);
        let app = r.groups.iter().find(|g| g.title.starts_with("App crashed")).unwrap();
        assert_eq!(app.title, "App crashed: FortniteClient-Win64-Shipping.exe");
        assert_eq!(app.count, 3);
        assert_eq!(app.last_unix, 1_000_000 - 7200);
        let gpu = r.groups.iter().find(|g| g.title == "Graphics driver crashed").unwrap();
        assert_eq!(gpu.count, 2);
        assert_eq!(r.groups.last().unwrap().severity, Severity::Good, "harmless noise sorts last");
    }

    #[test]
    fn unknown_events_still_read_sensibly() {
        let e = RawEvent { log: "System".into(), source: "Microsoft-Windows-Foo".into(), id: 12, level: 2, time: 5, msg: Some("Something odd\nmore".into()) };
        let r = summarize(&[e], 7);
        assert_eq!(r.groups[0].title, "Foo error 12");
        assert_eq!(r.groups[0].explain, "Something odd");
    }

    #[test]
    fn ports_are_classified_by_who_can_reach_them() {
        let p = classify_ports(&[
            RawListen { port: 445, address: "::".into(), process: Some("System".into()) },
            RawListen { port: 445, address: "0.0.0.0".into(), process: Some("System".into()) },
            RawListen { port: 6463, address: "127.0.0.1".into(), process: Some("Discord".into()) },
            RawListen { port: 9000, address: "192.168.1.5".into(), process: None },
        ]);
        assert_eq!(p.len(), 3);
        assert_eq!(p[0].port, 445);
        assert_eq!(p[0].reach, Reach::AnyNetwork);
        assert_eq!(p[0].what.as_deref(), Some("Windows file and printer sharing"));
        assert_eq!(p[1].reach, Reach::ThisNetwork);
        assert_eq!(p[1].process, "unknown");
        assert_eq!(p[2].reach, Reach::ThisPcOnly);
    }

    #[test]
    fn security_notes_flag_what_matters() {
        let r = sample_security();
        assert_eq!(r.notes[0].severity, Severity::Critical);
        assert!(r.notes[0].text.contains("Public"));
        assert!(r.notes.iter().any(|n| n.text.contains("Remote Desktop")));
        assert!(r.notes.iter().any(|n| n.text.contains("Administrator accounts: alex")));
        assert!(!r.notes.iter().any(|n| n.text.contains("Guest")), "Guest is off");

        let mut third = r.clone();
        third.defender = Some(Defender { realtime: Some(false), ..Default::default() });
        third.antivirus_products = vec!["Windows Defender".into(), "Bitdefender Antivirus".into()];
        let notes = security_notes(&third);
        assert!(!notes.iter().any(|n| n.text.contains("Real-time")), "another antivirus is in charge");
        assert!(notes.iter().any(|n| n.text.contains("Bitdefender")));
    }

    #[test]
    fn install_dates() {
        assert_eq!(install_date("20260314").as_deref(), Some("2026-03-14"));
        assert_eq!(install_date("3/14/2026"), None);
    }
}
