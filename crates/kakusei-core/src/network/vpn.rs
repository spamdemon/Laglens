//! VPNs: which ones this PC has, whether one carries the traffic right now,
//! and how ping compares with it on and off.
//!
//! Windows' own VPN connections (Settings → Network & internet → VPN) can be
//! connected and disconnected from Kakusei, with `rasdial` (no admin rights
//! needed), and each switch is logged in Changes so it can be undone. VPN
//! apps (NordVPN, Proton VPN...) are only shown: they're switched in their
//! own app.
//!
//! Every network check remembers its numbers, split by whether a VPN carried
//! the traffic, so the page can say which way is faster.

use serde::{Deserialize, Serialize};

use crate::changes::{self, ChangeRecord, UndoData};

use super::{LinkKind, NetworkReport};

/// Adapter words that mean a VPN. Checked against the adapter's name and description.
#[cfg_attr(not(windows), allow(dead_code))] // used by the Windows adapter code and tests
const VPN_WORDS: [&str; 18] = [
    "vpn", "wireguard", "tap-windows", "openvpn", "nordlynx", "proton", "mullvad", "tunnel", "fortinet", "anyconnect",
    "wintun", "expressvpn", "surfshark", "windscribe", "cloudflare warp", "tailscale", "globalprotect", "pangp",
];

/// Windows' own tunnels for IPv6 and DirectAccess: not VPNs anyone turned on.
#[cfg_attr(not(windows), allow(dead_code))] // used by the Windows adapter code and tests
const SYSTEM_TUNNELS: [&str; 6] = ["teredo", "isatap", "6to4", "ip-https", "loopback", "kernel debug"];

#[cfg_attr(not(windows), allow(dead_code))] // used by the Windows adapter code and tests
pub(crate) fn is_system_tunnel(name: &str, desc: &str) -> bool {
    let text = format!("{name} {desc}").to_ascii_lowercase();
    SYSTEM_TUNNELS.iter().any(|w| text.contains(w))
}

/// Whether an adapter belongs to a VPN. 23 = PPP (Windows' own VPN
/// connections, but also dial-up and PPPoE broadband: see `broadband_names`),
/// 131 = tunnel.
#[cfg_attr(not(windows), allow(dead_code))] // used by the Windows adapter code and tests
pub(crate) fn is_vpn_adapter(if_type: u32, name: &str, desc: &str) -> bool {
    if is_system_tunnel(name, desc) {
        return false;
    }
    let text = format!("{name} {desc}").to_ascii_lowercase();
    VPN_WORDS.iter().any(|w| text.contains(w)) || matches!(if_type, 23 | 131)
}

/// The app behind a VPN adapter, when its name gives it away.
pub fn app_name(name: &str, desc: &str) -> Option<&'static str> {
    let text = format!("{name} {desc}").to_ascii_lowercase();
    const APPS: [(&str, &str); 15] = [
        ("nordlynx", "NordVPN"),
        ("nordvpn", "NordVPN"),
        ("proton", "Proton VPN"),
        ("mullvad", "Mullvad VPN"),
        ("expressvpn", "ExpressVPN"),
        ("surfshark", "Surfshark"),
        ("windscribe", "Windscribe"),
        ("cloudflare warp", "Cloudflare WARP"),
        ("tailscale", "Tailscale"),
        ("anyconnect", "Cisco Secure Client"),
        ("fortinet", "FortiClient"),
        ("globalprotect", "GlobalProtect"),
        ("pangp", "GlobalProtect"),
        ("wireguard", "WireGuard"),
        ("openvpn", "OpenVPN"),
    ];
    APPS.iter().find(|(w, _)| text.contains(w)).map(|(_, app)| *app)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnConnection {
    /// The name it has in Settings → VPN.
    pub name: String,
    pub connected: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnApp {
    /// The app ("NordVPN"), or the adapter's name when it isn't known.
    pub name: String,
    pub adapter: String,
    pub connected: bool,
}

/// One network check, boiled down for the with/without comparison.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PingSummary {
    pub at_unix: u64,
    /// What carried the traffic: the VPN's name, or the adapter without one.
    pub via: String,
    /// Average ping to the closest of the big public servers.
    pub ping_ms: f32,
    pub jitter_ms: f32,
    pub loss_percent: f32,
    #[serde(default)]
    pub roblox_ms: Option<f32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Faster {
    Vpn,
    NoVpn,
    Same,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Comparison {
    pub faster: Faster,
    /// Ping with the VPN minus ping without it (negative = the VPN is faster).
    pub difference_ms: f32,
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VpnStatus {
    /// Windows' own VPN connections; these Kakusei can switch.
    pub connections: Vec<VpnConnection>,
    /// VPN apps' adapters; switched in their own app.
    pub apps: Vec<VpnApp>,
    /// What carries the traffic right now, when it's a VPN.
    pub active: Option<String>,
    pub with_vpn: Option<PingSummary>,
    pub without_vpn: Option<PingSummary>,
    pub comparison: Option<Comparison>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct History {
    with_vpn: Option<PingSummary>,
    without_vpn: Option<PingSummary>,
}

fn history_path() -> std::path::PathBuf {
    changes::data_dir().join("network-history.json")
}

/// The last connection check with a VPN and without one.
pub(crate) struct LastChecks {
    pub with_vpn: Option<PingSummary>,
    pub without_vpn: Option<PingSummary>,
}

pub(crate) fn last_checks() -> LastChecks {
    let h = load_history();
    LastChecks { with_vpn: h.with_vpn, without_vpn: h.without_vpn }
}

fn load_history() -> History {
    std::fs::read_to_string(history_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// The numbers of a network check worth keeping; None when nothing answered.
pub fn summarize(r: &NetworkReport) -> Option<PingSummary> {
    let answered: Vec<_> = r.internet.iter().filter(|p| p.received > 0).collect();
    let best = answered.iter().min_by(|a, b| a.avg_ms.total_cmp(&b.avg_ms))?;
    let link = r.link.as_ref();
    Some(PingSummary {
        at_unix: r.scanned_at_unix,
        via: link
            .map(|l| if l.kind == LinkKind::Vpn { app_name(&l.adapter, "").unwrap_or(&l.adapter).to_string() } else { l.adapter.clone() })
            .unwrap_or_else(|| "Your connection".into()),
        ping_ms: best.avg_ms,
        jitter_ms: answered.iter().map(|p| p.jitter_ms).fold(0.0, f32::max),
        loss_percent: r.internet.iter().map(|p| p.loss_percent).fold(0.0, f32::max),
        roblox_ms: r.roblox.as_ref().filter(|p| p.received > 0).map(|p| p.min_ms),
    })
}

/// Keeps a network check's numbers for the with/without comparison. Best
/// effort: a check still works if this can't be saved.
pub fn remember(r: &NetworkReport) {
    let Some(s) = summarize(r) else { return };
    let mut h = load_history();
    if r.link.as_ref().is_some_and(|l| l.kind == LinkKind::Vpn) {
        h.with_vpn = Some(s);
    } else {
        h.without_vpn = Some(s);
    }
    let path = history_path();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(text) = serde_json::to_string_pretty(&h) {
        let _ = std::fs::write(path, text);
    }
}

fn ms(v: f32) -> String {
    format!("{v:.0} ms")
}

use super::pct;

/// Which is faster for games: with the VPN or without it.
pub fn compare(with: &PingSummary, without: &PingSummary) -> Comparison {
    let diff = with.ping_ms - without.ping_ms;
    let numbers = format!("{} with the VPN, {} without it", ms(with.ping_ms), ms(without.ping_ms));
    let (faster, title, mut detail) = if diff.abs() < 5.0 {
        (
            Faster::Same,
            "The VPN makes no real difference to ping".to_string(),
            format!("{numbers}. Use it or not as you like."),
        )
    } else if diff > 0.0 {
        (
            Faster::NoVpn,
            format!("The VPN adds {}", ms(diff)),
            format!("{numbers}. Turn it off while gaming, unless you need it."),
        )
    } else {
        (
            Faster::Vpn,
            format!("The VPN lowers ping by {}", ms(-diff)),
            format!("{numbers}. It takes a better route for you, so keep it on for games."),
        )
    };
    if let (Some(a), Some(b)) = (with.roblox_ms, without.roblox_ms) {
        detail.push_str(&format!(" Roblox: {} with it, {} without.", ms(a), ms(b)));
    }
    if with.loss_percent >= without.loss_percent + 1.0 {
        detail.push_str(&format!(" It also loses more packets ({} against {}).", pct(with.loss_percent), pct(without.loss_percent)));
    } else if without.loss_percent >= with.loss_percent + 1.0 {
        detail.push_str(&format!(" Without it, more packets are lost ({} against {}).", pct(without.loss_percent), pct(with.loss_percent)));
    }
    if with.at_unix.abs_diff(without.at_unix) > 7 * 86_400 {
        detail.push_str(" These checks are more than a week apart: check again both ways for a fair comparison.");
    }
    Comparison { faster, difference_ms: diff, title, detail }
}

/// Assembles the status from what was found (kept apart for tests).
pub fn status_from(connections: Vec<VpnConnection>, apps: Vec<VpnApp>, active: Option<String>, with_vpn: Option<PingSummary>, without_vpn: Option<PingSummary>) -> VpnStatus {
    let comparison = match (&with_vpn, &without_vpn) {
        (Some(a), Some(b)) => Some(compare(a, b)),
        _ => None,
    };
    VpnStatus { connections, apps, active, with_vpn, without_vpn, comparison }
}

/// The VPNs on this PC and the with/without comparison. Read-only.
pub fn status() -> VpnStatus {
    let connections = windows_connections();
    let apps = vpn_apps(&connections);
    let active = super::current_link().filter(|l| l.kind == LinkKind::Vpn).map(|l| {
        if connections.iter().any(|c| c.name == l.adapter) {
            l.adapter
        } else {
            app_name(&l.adapter, "").map(str::to_string).unwrap_or(l.adapter)
        }
    });
    let h = load_history();
    status_from(connections, apps, active, h.with_vpn, h.without_vpn)
}

/// Connects (`on`) or disconnects one of Windows' own VPN connections and
/// logs it in Changes, so it can be undone.
pub fn switch(name: &str, on: bool) -> Result<ChangeRecord, String> {
    let current = windows_connections()
        .into_iter()
        .find(|c| c.name == name)
        .ok_or_else(|| format!("There's no VPN connection called \"{name}\" in Windows' VPN settings."))?;
    if current.connected == on {
        return Err(format!("\"{name}\" is already {}.", if on { "connected" } else { "disconnected" }));
    }
    dial(name, on)?;
    let (title, detail) = if on {
        (format!("Connected the VPN \"{name}\""), "Undo disconnects it again.")
    } else {
        (format!("Disconnected the VPN \"{name}\""), "Undo connects it again with the sign-in Windows saved.")
    };
    let record = ChangeRecord::new(title, Some(detail.into()), Some(UndoData::VpnConnection { name: name.into(), connected: !on }));
    changes::record(vec![record]).map(|mut v| v.remove(0))
}

/// Windows' VPN connections, from the phone books Settings writes them to.
/// `Type=2` marks a VPN; dial-up and broadband (PPPoE) entries are left out.
pub fn vpn_entries(phonebook: &str) -> Vec<(String, bool)> {
    let mut out: Vec<(String, bool)> = Vec::new();
    for line in phonebook.trim_start_matches('\u{feff}').lines() {
        let line = line.trim();
        if let Some(name) = line.strip_prefix('[').and_then(|l| l.strip_suffix(']')) {
            out.push((name.to_string(), false));
        } else if let (Some(last), Some(t)) = (out.last_mut(), line.strip_prefix("Type=")) {
            last.1 = t.trim() == "2";
        }
    }
    out
}

/// Connections in the phone books that are dial-up or broadband, not VPN.
/// Their adapters look like a VPN's (PPP), so they're told apart by name.
#[cfg(windows)]
pub(crate) fn broadband_names() -> Vec<String> {
    phonebooks().iter().flat_map(|p| vpn_entries(p)).filter(|(_, vpn)| !vpn).map(|(n, _)| n).collect()
}

#[cfg(windows)]
fn phonebooks() -> Vec<String> {
    let mut paths = Vec::new();
    if let Some(d) = dirs::config_dir() {
        paths.push(d.join(r"Microsoft\Network\Connections\Pbk\rasphone.pbk"));
    }
    if let Some(d) = std::env::var_os("ProgramData") {
        paths.push(std::path::PathBuf::from(d).join(r"Microsoft\Network\Connections\Pbk\rasphone.pbk"));
    }
    paths
        .iter()
        .filter_map(|p| std::fs::read(p).ok())
        .map(|b| String::from_utf8_lossy(&b).into_owned())
        .collect()
}

#[cfg(windows)]
fn windows_connections() -> Vec<VpnConnection> {
    let up: Vec<String> = super::windows::vpn_adapters().into_iter().filter(|a| a.up).map(|a| a.name).collect();
    let mut seen = std::collections::BTreeSet::new();
    phonebooks()
        .iter()
        .flat_map(|p| vpn_entries(p))
        .filter(|(name, vpn)| *vpn && seen.insert(name.clone()))
        .map(|(name, _)| VpnConnection { connected: up.contains(&name), name })
        .collect()
}

#[cfg(not(windows))]
fn windows_connections() -> Vec<VpnConnection> {
    vec![]
}

#[cfg(windows)]
fn vpn_apps(connections: &[VpnConnection]) -> Vec<VpnApp> {
    let mut out: Vec<VpnApp> = Vec::new();
    for a in super::windows::vpn_adapters() {
        if connections.iter().any(|c| c.name == a.name) {
            continue; // one of Windows' own, listed above
        }
        let name = app_name(&a.name, &a.description).map(str::to_string).unwrap_or_else(|| a.name.clone());
        // An app with several adapters shows once, connected if any is.
        if let Some(existing) = out.iter_mut().find(|x| x.name == name) {
            existing.connected |= a.up;
            continue;
        }
        out.push(VpnApp { name, adapter: a.description, connected: a.up });
    }
    out
}

#[cfg(not(windows))]
fn vpn_apps(_: &[VpnConnection]) -> Vec<VpnApp> {
    vec![]
}

/// Undo: puts a connection back the way it was (nothing to do if it already is).
pub(crate) fn restore(name: &str, connected: bool) -> Result<(), String> {
    match windows_connections().into_iter().find(|c| c.name == name) {
        None => Err(format!("The VPN connection \"{name}\" isn't in Windows' VPN settings any more.")),
        Some(c) if c.connected == connected => Ok(()),
        Some(_) => dial(name, connected),
    }
}

/// Connects or disconnects with Windows' `rasdial`, which uses the sign-in
/// saved with the connection. Used by `switch` and by undo.
#[cfg(windows)]
pub(crate) fn dial(name: &str, on: bool) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    if name.contains('"') || name.trim().is_empty() {
        return Err("That VPN name can't be used.".into());
    }
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    let mut cmd = Command::new(format!(r"{root}\System32\rasdial.exe"));
    cmd.arg(name);
    if !on {
        cmd.arg("/disconnect");
    }
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("Couldn't start Windows' VPN dialer: {e}"))?;
    let started = Instant::now();
    let code = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s.code().unwrap_or(-1),
            Ok(None) if started.elapsed() > Duration::from_secs(60) => {
                let _ = child.kill();
                return Err("The VPN didn't answer within a minute. Try again, or connect it from Windows' VPN settings.".into());
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(200)),
            Err(e) => return Err(format!("Couldn't follow the VPN dialer: {e}")),
        }
    };
    match code {
        0 => Ok(()),
        c => Err(dial_error(c)),
    }
}

#[cfg(not(windows))]
pub(crate) fn dial(_name: &str, _on: bool) -> Result<(), String> {
    Err("Connecting a VPN needs Windows.".into())
}

/// Plain words for rasdial's exit codes (they're Windows' RAS error numbers).
pub fn dial_error(code: i32) -> String {
    match code {
        623 => "Windows can't find this VPN connection any more.".into(),
        691 => "The VPN server refused the saved user name or password. Update them in Windows' VPN settings.".into(),
        703 | 1 => "This VPN needs you to sign in. Connect it once from Windows' VPN settings with \"Remember my sign-in info\" on; after that Kakusei can switch it.".into(),
        800 => "The VPN server didn't answer. Check its address in Windows' VPN settings, or try again later.".into(),
        809 => "Something between you and the VPN server (a firewall or the router) blocked the connection.".into(),
        868 => "The VPN server's name couldn't be found. Check its address in Windows' VPN settings.".into(),
        c => format!("Windows couldn't switch the VPN (error {c})."),
    }
}

/// Browser-preview data: a Windows VPN (off) and a VPN app, with both checks done.
pub fn sample_status() -> VpnStatus {
    let with = PingSummary { at_unix: 1_796_590_000, via: "Proton VPN".into(), ping_ms: 71.0, jitter_ms: 9.0, loss_percent: 0.0, roblox_ms: Some(51.0) };
    // The network check's own sample, so the preview agrees with itself.
    let without = summarize(&super::sample_report()).expect("the sample answers");
    status_from(
        vec![VpnConnection { name: "Work VPN".into(), connected: false }],
        vec![VpnApp { name: "Proton VPN".into(), adapter: "ProtonVPN TUN".into(), connected: false }],
        None,
        Some(with),
        Some(without),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn summary(ping: f32, loss: f32, at: u64) -> PingSummary {
        PingSummary { at_unix: at, via: "x".into(), ping_ms: ping, jitter_ms: 2.0, loss_percent: loss, roblox_ms: None }
    }

    #[test]
    fn phonebook_keeps_only_vpns() {
        let pbk = "\u{feff}[Work VPN]\r\nEncoding=1\r\nType=2\r\n\r\n[Broadband Connection]\r\nType=5\r\n[Old]\r\nType=2\r\n";
        assert_eq!(
            vpn_entries(pbk),
            vec![("Work VPN".to_string(), true), ("Broadband Connection".to_string(), false), ("Old".to_string(), true)]
        );
        assert!(vpn_entries("").is_empty());
    }

    #[test]
    fn adapters_are_recognised() {
        assert!(is_vpn_adapter(53, "NordLynx", "NordLynx Tunnel"));
        assert!(is_vpn_adapter(23, "Work VPN", "WAN Miniport (IKEv2)"));
        assert!(is_vpn_adapter(131, "ProtonVPN", "Wintun Userspace Tunnel"));
        assert!(!is_vpn_adapter(131, "Teredo Tunneling Pseudo-Interface", "Teredo Tunneling Pseudo-Interface"));
        assert!(!is_vpn_adapter(6, "Ethernet", "Intel(R) Ethernet Connection"));
        assert!(!is_vpn_adapter(71, "Wi-Fi", "Intel(R) Wi-Fi 6 AX201"));
        assert_eq!(app_name("ProtonVPN", "Wintun Userspace Tunnel"), Some("Proton VPN"));
        assert_eq!(app_name("NordLynx", ""), Some("NordVPN"));
        assert_eq!(app_name("Ethernet 3", "TAP-Windows Adapter V9"), None);
    }

    #[test]
    fn comparison_says_which_is_faster() {
        let c = compare(&summary(58.0, 0.0, 0), &summary(37.0, 0.0, 0));
        assert_eq!(c.faster, Faster::NoVpn);
        assert_eq!(c.title, "The VPN adds 21 ms");
        let c = compare(&summary(30.0, 0.0, 0), &summary(55.0, 3.0, 0));
        assert_eq!(c.faster, Faster::Vpn);
        assert_eq!(c.title, "The VPN lowers ping by 25 ms");
        assert!(c.detail.contains("Without it, more packets are lost (3% against 0%)"), "{}", c.detail);
        assert!(compare(&summary(30.0, 2.5, 0), &summary(55.0, 0.0, 0)).detail.contains("(2.5% against 0%)"));
        let c = compare(&summary(40.0, 0.0, 0), &summary(37.0, 0.0, 30 * 86_400));
        assert_eq!(c.faster, Faster::Same);
        assert!(c.detail.contains("more than a week apart"), "{}", c.detail);
    }

    #[test]
    fn status_compares_only_with_both_checks() {
        assert!(status_from(vec![], vec![], None, Some(summary(40.0, 0.0, 0)), None).comparison.is_none());
        let s = sample_status();
        assert_eq!(s.comparison.as_ref().unwrap().faster, Faster::NoVpn);
        assert_eq!(s.comparison.as_ref().unwrap().title, "The VPN adds 21 ms");
        let c = s.comparison.unwrap();
        assert!(c.detail.contains("Roblox: 51 ms with it, 24 ms without."), "{}", c.detail);
    }

    #[test]
    fn summary_from_a_report() {
        let r = super::super::sample_report();
        let s = summarize(&r).unwrap();
        assert_eq!(s.via, "Wi-Fi");
        assert!(s.ping_ms > 30.0 && s.ping_ms < 60.0, "{}", s.ping_ms);
        assert_eq!(s.loss_percent, 2.5);
        assert!(s.roblox_ms.is_some());
    }

    #[test]
    fn rasdial_errors_are_plain() {
        assert!(dial_error(691).contains("password"));
        assert!(dial_error(703).contains("sign in"));
        assert_eq!(dial_error(12), "Windows couldn't switch the VPN (error 12).");
    }
}
