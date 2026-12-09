//! Network lag check: is the lag your PC, your Wi-Fi, or your internet?
//!
//! Pings the router and two big public servers at the same time for a few
//! seconds, then compares them. A slow router ping means the Wi-Fi or cable is
//! the problem; a fast router ping with a slow internet ping means it's the
//! provider. Read-only: nothing on the PC or the router is changed.

pub mod trace;
pub mod vpn;
#[cfg(windows)]
mod windows;

use std::collections::BTreeMap;
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, ToSocketAddrs};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use crate::analyze::{Category, Finding, Severity};
use crate::Shortcut;

const PINGS: usize = 40;
const INTERVAL: Duration = Duration::from_millis(100);
const TIMEOUT: Duration = Duration::from_millis(1000);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PingMethod {
    /// Real ICMP echo, like the ping command.
    Icmp,
    /// TCP connection time; used where ICMP needs admin rights.
    Tcp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LinkKind {
    Wifi,
    Ethernet,
    Vpn,
    Other,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiInfo {
    pub ssid: Option<String>,
    pub signal_percent: Option<u8>,
    pub rssi_dbm: Option<i32>,
    /// "2.4 GHz", "5 GHz" or "6 GHz".
    pub band: Option<String>,
    /// "Wi-Fi 6" etc.
    pub standard: Option<String>,
    pub rx_mbps: Option<u32>,
    pub tx_mbps: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LinkInfo {
    pub kind: LinkKind,
    pub adapter: String,
    pub speed_mbps: Option<u64>,
    pub wifi: Option<WifiInfo>,
    /// Windows hid the Wi-Fi details because Location is off for desktop apps.
    pub wifi_details_hidden: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PingStats {
    pub label: String,
    pub address: String,
    pub sent: u32,
    pub received: u32,
    pub loss_percent: f32,
    pub min_ms: f32,
    pub avg_ms: f32,
    pub max_ms: f32,
    /// Average change between one ping and the next.
    pub jitter_ms: f32,
    /// Pings far slower than usual: what feels like a lag spike in a game.
    pub spikes: u32,
    /// Every ping in order; None = no answer.
    pub samples: Vec<Option<f32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkReport {
    pub app_version: String,
    pub scanned_at_unix: u64,
    pub scan_duration_ms: u64,
    pub score: u8,
    pub verdict: String,
    pub counts: BTreeMap<Severity, usize>,
    pub findings: Vec<Finding>,
    pub method: PingMethod,
    pub link: Option<LinkInfo>,
    /// None when no router was found; Some with 100% loss when it ignores pings.
    pub router: Option<PingStats>,
    pub internet: Vec<PingStats>,
    pub dns_ms: Option<u32>,
    /// Connection time to Roblox (TCP to www.roblox.com); None = not checked.
    #[serde(default)]
    pub roblox: Option<PingStats>,
}

/// What the platform layer found out about the connection.
#[derive(Debug, Default)]
pub(crate) struct Route {
    pub gateway: Option<Ipv4Addr>,
    pub link: Option<LinkInfo>,
}

/// Runs the check. Takes about 5 seconds.
pub fn check() -> NetworkReport {
    let started = Instant::now();
    let route = route();
    let method = if cfg!(windows) { PingMethod::Icmp } else { PingMethod::Tcp };

    let mut targets: Vec<(String, IpAddr)> = vec![
        ("Cloudflare".into(), IpAddr::V4(Ipv4Addr::new(1, 1, 1, 1))),
        ("Google".into(), IpAddr::V4(Ipv4Addr::new(8, 8, 8, 8))),
    ];
    if let Some(gw) = route.gateway {
        targets.insert(0, ("Your router".into(), IpAddr::V4(gw)));
    }
    let handles: Vec<_> = targets
        .into_iter()
        .map(|(label, ip)| {
            let is_router = label == "Your router";
            thread::spawn(move || {
                let samples = ping_series(ip, is_router, method);
                stats(&label, &ip.to_string(), &samples)
            })
        })
        .collect();
    let roblox = thread::spawn(roblox_reach);
    let dns_ms = dns_time();
    let mut results: Vec<PingStats> = handles.into_iter().filter_map(|h| h.join().ok()).collect();
    let router = if route.gateway.is_some() && !results.is_empty() {
        Some(results.remove(0))
    } else {
        None
    };

    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let roblox = roblox.join().ok();
    let r = report_for(method, route.link, router, results, dns_ms, now, started.elapsed().as_millis() as u64);
    let r = with_roblox(r, roblox);
    vpn::remember(&r);
    r
}

/// How long opening a connection to Roblox takes (DNS failure counts as
/// every attempt lost).
fn roblox_reach() -> PingStats {
    const HOST: &str = "www.roblox.com";
    let ip = (HOST, 443).to_socket_addrs().ok().and_then(|mut a| a.next()).map(|a| a.ip());
    let samples: Vec<Option<f32>> = match ip {
        Some(ip) => (0..5)
            .map(|_| {
                let t = tcp_ping(ip, 443);
                thread::sleep(INTERVAL);
                t
            })
            .collect(),
        None => vec![None; 5],
    };
    stats("Roblox", HOST, &samples)
}

/// Adds the Roblox check to a report and re-scores it.
pub fn with_roblox(mut r: NetworkReport, roblox: Option<PingStats>) -> NetworkReport {
    r.roblox = roblox;
    finish(&mut r);
    r
}

fn finish(r: &mut NetworkReport) {
    r.findings = analyze(r);
    r.score = crate::analyze::score(&r.findings);
    r.verdict = verdict(r.score).to_string();
    r.counts.clear();
    for sev in [Severity::Critical, Severity::Warning, Severity::Info, Severity::Good] {
        r.counts.insert(sev, r.findings.iter().filter(|f| f.severity == sev).count());
    }
}

pub fn report_for(
    method: PingMethod,
    link: Option<LinkInfo>,
    router: Option<PingStats>,
    internet: Vec<PingStats>,
    dns_ms: Option<u32>,
    scanned_at_unix: u64,
    scan_duration_ms: u64,
) -> NetworkReport {
    let mut r = NetworkReport {
        app_version: crate::VERSION.to_string(),
        scanned_at_unix,
        scan_duration_ms,
        score: 100,
        verdict: String::new(),
        counts: BTreeMap::new(),
        findings: vec![],
        method,
        link,
        router,
        internet,
        dns_ms,
        roblox: None,
    };
    finish(&mut r);
    r
}

pub fn verdict(score: u8) -> &'static str {
    match score {
        90..=100 => "Your connection is solid for gaming",
        70..=89 => "Your connection has a few weak spots",
        45..=69 => "Your connection is causing lag",
        _ => "Your connection has serious problems",
    }
}

/// The connection this PC uses to reach the internet right now (no pings).
pub(crate) fn current_link() -> Option<LinkInfo> {
    route().link
}

fn route() -> Route {
    #[cfg(windows)]
    {
        windows::route()
    }
    #[cfg(not(windows))]
    {
        Route { gateway: linux_gateway(), link: None }
    }
}

#[cfg(not(windows))]
fn linux_gateway() -> Option<Ipv4Addr> {
    let table = std::fs::read_to_string("/proc/net/route").ok()?;
    table.lines().skip(1).find_map(|l| {
        let f: Vec<&str> = l.split_whitespace().collect();
        (f.len() > 2 && f[1] == "00000000")
            .then(|| u32::from_str_radix(f[2], 16).ok())
            .flatten()
            .filter(|g| *g != 0)
            .map(|g| Ipv4Addr::from(g.to_le_bytes()))
    })
}

fn ping_series(ip: IpAddr, is_router: bool, method: PingMethod) -> Vec<Option<f32>> {
    let mut out = Vec::with_capacity(PINGS);
    for i in 0..PINGS {
        let start = Instant::now();
        out.push(ping_once(ip, is_router, method));
        // Nothing answered at all: don't spend 40 seconds proving it.
        if i == 4 && out.iter().all(Option::is_none) {
            break;
        }
        if let Some(rest) = INTERVAL.checked_sub(start.elapsed()) {
            thread::sleep(rest);
        }
    }
    out
}

fn ping_once(ip: IpAddr, is_router: bool, method: PingMethod) -> Option<f32> {
    match method {
        #[cfg(windows)]
        PingMethod::Icmp => windows::icmp_ping(ip, TIMEOUT),
        _ => tcp_ping(ip, if is_router { 80 } else { 443 }),
    }
}

/// Time to open (or be refused) a TCP connection: one round trip.
fn tcp_ping(ip: IpAddr, port: u16) -> Option<f32> {
    let start = Instant::now();
    match TcpStream::connect_timeout(&SocketAddr::new(ip, port), TIMEOUT) {
        Ok(_) => Some(start.elapsed().as_secs_f32() * 1000.0),
        Err(e) if e.kind() == std::io::ErrorKind::ConnectionRefused => Some(start.elapsed().as_secs_f32() * 1000.0),
        Err(_) => None,
    }
}

/// Median time to look up a few well-known names.
fn dns_time() -> Option<u32> {
    let mut times: Vec<u32> = ["www.microsoft.com", "www.cloudflare.com", "www.google.com"]
        .iter()
        .filter_map(|host| {
            let start = Instant::now();
            (*host, 443).to_socket_addrs().ok()?.next()?;
            Some(start.elapsed().as_millis() as u32)
        })
        .collect();
    times.sort_unstable();
    times.get(times.len() / 2).copied()
}

pub fn stats(label: &str, address: &str, samples: &[Option<f32>]) -> PingStats {
    let ok: Vec<f32> = samples.iter().flatten().copied().collect();
    let sent = samples.len() as u32;
    let received = ok.len() as u32;
    let avg = if ok.is_empty() { 0.0 } else { ok.iter().sum::<f32>() / ok.len() as f32 };
    let jitter = if ok.len() < 2 {
        0.0
    } else {
        ok.windows(2).map(|w| (w[1] - w[0]).abs()).sum::<f32>() / (ok.len() - 1) as f32
    };
    let mut sorted = ok.clone();
    sorted.sort_by(|a, b| a.total_cmp(b));
    let median = sorted.get(sorted.len() / 2).copied().unwrap_or(0.0);
    let spikes = ok.iter().filter(|&&v| v > median * 2.0 && v > median + 40.0).count() as u32;
    PingStats {
        label: label.into(),
        address: address.into(),
        sent,
        received,
        loss_percent: if sent == 0 { 0.0 } else { (sent - received) as f32 * 100.0 / sent as f32 },
        min_ms: sorted.first().copied().unwrap_or(0.0),
        avg_ms: avg,
        max_ms: sorted.last().copied().unwrap_or(0.0),
        jitter_ms: jitter,
        spikes,
        samples: samples.to_vec(),
    }
}

/// A realistic laggy Wi-Fi connection for the CLI demo and the browser preview.
pub fn sample_report() -> NetworkReport {
    // Deterministic wobble so the preview chart looks like a real one.
    let series = |base: f32, wobble: f32, spikes: &[usize], lost: &[usize]| -> Vec<Option<f32>> {
        (0..PINGS)
            .map(|i| {
                if lost.contains(&i) {
                    None
                } else if spikes.contains(&i) {
                    Some(base + 120.0 + (i % 7) as f32 * 9.0)
                } else {
                    Some(base + ((i * 37 % 11) as f32 / 10.0) * wobble)
                }
            })
            .collect()
    };
    let router = stats("Your router", "192.168.1.1", &series(4.0, 22.0, &[], &[]));
    let internet = vec![
        stats("Cloudflare", "1.1.1.1", &series(31.0, 24.0, &[12, 29], &[17])),
        stats("Google", "8.8.8.8", &series(36.0, 26.0, &[13], &[30])),
    ];
    let link = LinkInfo {
        kind: LinkKind::Wifi,
        adapter: "Wi-Fi".into(),
        speed_mbps: Some(144),
        wifi: Some(WifiInfo {
            ssid: Some("Home-WiFi".into()),
            signal_percent: Some(58),
            rssi_dbm: Some(-67),
            band: Some("2.4 GHz".into()),
            standard: Some("Wi-Fi 4".into()),
            rx_mbps: Some(144),
            tx_mbps: Some(130),
        }),
        wifi_details_hidden: false,
    };
    let r = report_for(PingMethod::Icmp, Some(link), Some(router), internet, Some(18), 1_796_600_000, 4_600);
    let roblox = stats("Roblox", "www.roblox.com", &series(24.0, 6.0, &[], &[])[..5]);
    with_roblox(r, Some(roblox))
}

// ------------------------------------------------------------------ rules

fn ms(v: f32) -> String {
    if v < 1.0 { "under 1 ms".into() } else { format!("{v:.0} ms") }
}

/// "2.5%", "3%": one decimal only when there is one, the same as the app shows.
pub(crate) fn pct(v: f32) -> String {
    if (v - v.round()).abs() < 0.05 { format!("{v:.0}%") } else { format!("{v:.1}%") }
}

pub fn analyze(r: &NetworkReport) -> Vec<Finding> {
    let mut out = Vec::new();
    let answered: Vec<&PingStats> = r.internet.iter().filter(|p| p.received > 0).collect();
    let wifi = r.link.as_ref().is_some_and(|l| l.kind == LinkKind::Wifi);
    let router = r.router.as_ref().filter(|p| p.received > 0);

    let local_bad = router.is_some_and(|p| p.loss_percent >= 2.0 || p.avg_ms > 15.0 || p.jitter_ms > 10.0 || p.spikes >= 3);
    if let Some(p) = router.filter(|_| local_bad) {
        let numbers = format!(
            "Your router answers in {} on average (it should be under 5 ms), jumping by {} between pings{}.",
            ms(p.avg_ms),
            ms(p.jitter_ms),
            if p.loss_percent > 0.0 { format!(", and {} of pings were lost", pct(p.loss_percent)) } else { String::new() }
        );
        let f = if wifi {
            Finding::new("network.local", Severity::Warning, Category::Network, "Your Wi-Fi is adding lag")
                .detail(format!("{numbers} The delay happens before your traffic even leaves the house."))
                .fix("Move closer to the router or remove what's in between, use the 5 GHz network, or plug in an Ethernet cable for gaming.")
        } else {
            Finding::new("network.local", Severity::Warning, Category::Network, "Your home network is slow")
                .detail(numbers)
                .fix("Restart the router, and try a different cable or router port.")
        };
        out.push(f);
    }

    if r.internet.is_empty() {
        // Nothing was tested (shouldn't happen); say nothing rather than guess.
    } else if answered.is_empty() {
        out.push(
            Finding::new("network.offline", Severity::Critical, Category::Network, "Can't reach the internet")
                .detail(if router.is_some() {
                    "Your router answers, but nothing beyond it does. The internet connection itself is down."
                } else {
                    "Neither the router nor the internet answered."
                })
                .fix("Restart the router (unplug it for 30 seconds). If that doesn't help, check your provider's status page.")
                .shortcut(Shortcut::NetworkSettings),
        );
    } else {
        internet(r, &answered, router, local_bad, &mut out);
    }

    if let Some(link) = &r.link {
        link_rules(link, local_bad, &mut out);
    }
    if let Some(rb) = &r.roblox {
        if rb.received == 0 && !answered.is_empty() {
            out.push(
                Finding::new("network.roblox", Severity::Warning, Category::Roblox, "Roblox can't be reached from this network")
                    .detail("Other sites answer, but Roblox doesn't. School, work and public Wi-Fi often block it, and so can parental controls, a DNS filter or a VPN.")
                    .fix("Try another network (like a phone hotspot) to confirm. If it's your own network, check the router's or DNS filter's blocked list.")
                    .shortcut(Shortcut::NetworkSettings),
            );
        } else if rb.received > 0 {
            let f = Finding::new("network.roblox", Severity::Good, Category::Roblox, format!("Roblox answers in {}", ms(rb.min_ms)))
                .detail("That's the time to reach Roblox's front door. Your ping inside a game also depends on which server you join: turn on Performance Stats in Roblox's settings to see it.");
            out.push(f);
        }
    }
    if let Some(d) = r.dns_ms.filter(|d| *d >= 200) {
        out.push(
            Finding::new("network.dns", Severity::Info, Category::Network, "Looking up websites is slow")
                .detail(format!("Finding a website's address took {d} ms. That delays page loads and game logins, not in-game ping."))
                .fix("Use a faster DNS server such as 1.1.1.1 in Windows network settings or on your router.")
                .shortcut(Shortcut::NetworkSettings),
        );
    }
    out.sort_by_key(|f| f.severity);
    out
}

fn internet(r: &NetworkReport, answered: &[&PingStats], router: Option<&PingStats>, local_bad: bool, out: &mut Vec<Finding>) {
    let best = answered.iter().min_by(|a, b| a.avg_ms.total_cmp(&b.avg_ms)).unwrap();
    let loss = r.internet.iter().map(|p| p.loss_percent).fold(0.0, f32::max);
    let jitter = answered.iter().map(|p| p.jitter_ms).fold(0.0, f32::max);
    let spikes = answered.iter().map(|p| p.spikes).max().unwrap_or(0);
    let blame = match router {
        Some(p) if !local_bad => format!(
            " Your PC and home network are fine (the router answers in {}), so this happens between your router and the internet: your provider, or the route to the server.",
            ms(p.avg_ms)
        ),
        _ => String::new(),
    };
    let before = out.len();

    if loss >= 1.0 {
        let sev = if loss >= 5.0 { Severity::Critical } else { Severity::Warning };
        out.push(
            Finding::new("network.loss", sev, Category::Network, format!("{} packet loss", pct(loss)))
                .detail(format!(
                    "Some pings never came back. In games that's rubber-banding, teleporting players and shots that don't register.{blame}"
                ))
                .fix(if local_bad {
                    "Fix the Wi-Fi first (see above); most packet loss starts there."
                } else {
                    "Restart the router. If it keeps happening, tell your provider the line is dropping packets."
                }),
        );
    }
    if best.avg_ms >= 60.0 {
        let sev = if best.avg_ms >= 100.0 { Severity::Warning } else { Severity::Info };
        out.push(
            Finding::new("network.ping", sev, Category::Network, format!("High ping: {}", ms(best.avg_ms)))
                .detail(format!(
                    "Even the closest big server ({}) takes {} to answer; under 30 ms is typical for a wired home connection.{blame}",
                    best.label,
                    ms(best.avg_ms)
                ))
                .fix("Pause downloads, streams and cloud backups on every device while you play, and pick the closest game server region."),
        );
    }
    if jitter >= 20.0 || spikes >= 3 {
        out.push(
            Finding::new("network.jitter", Severity::Warning, Category::Network, "Ping keeps jumping")
                .detail(format!(
                    "Ping changes by {} from one moment to the next{}. Steady ping matters more than low ping for smooth games.{blame}",
                    ms(jitter),
                    match spikes {
                        0 => String::new(),
                        1 => format!(", with a lag spike in {} seconds", PINGS / 10),
                        n => format!(", with {n} lag spikes in {} seconds", PINGS / 10),
                    }
                ))
                .fix("Something is using the connection in bursts: downloads, updates, cloud sync or another device streaming video. Wi-Fi interference causes it too."),
        );
    }
    if out.len() == before {
        out.push(
            Finding::new("network.ping", Severity::Good, Category::Network, format!("Ping is good: {}", ms(best.avg_ms)))
                .detail(format!("No packet loss and steady times to {}.", best.label)),
        );
    }
}

fn link_rules(link: &LinkInfo, local_bad: bool, out: &mut Vec<Finding>) {
    match link.kind {
        LinkKind::Vpn => out.push(
            Finding::new("network.vpn", Severity::Info, Category::Network, "Your traffic goes through a VPN")
                .detail(format!(
                    "{} carries your connection. A VPN adds a stop on the way, which usually adds ping; sometimes it finds a shorter route.",
                    vpn::app_name(&link.adapter, "").unwrap_or(&link.adapter)
                ))
                .fix("Check again with the VPN off: the VPN card on this page then shows which way is faster for you."),
        ),
        LinkKind::Ethernet => {
            if let Some(s) = link.speed_mbps.filter(|s| *s > 0 && *s <= 100) {
                out.push(
                    Finding::new("network.link-speed", Severity::Info, Category::Network, format!("Cable connection runs at only {s} Mbps"))
                        .detail("Modern ports run at 1000 Mbps or more. 100 Mbps usually means a damaged or old cable.")
                        .fix("Try a different Ethernet cable (Cat 5e or newer) or another port on the router."),
                );
            }
        }
        LinkKind::Wifi => {
            let w = link.wifi.clone().unwrap_or_default();
            let weak = w.rssi_dbm.map(|r| r <= -70).or(w.signal_percent.map(|q| q < 50)).unwrap_or(false);
            if weak {
                let level = match (w.rssi_dbm, w.signal_percent) {
                    (Some(r), _) => format!("{r} dBm"),
                    (_, Some(q)) => format!("{q}%"),
                    _ => String::new(),
                };
                out.push(
                    Finding::new("network.wifi-signal", Severity::Warning, Category::Network, "Weak Wi-Fi signal")
                        .detail(format!("Signal is {level}. A weak signal means slower speeds and resent packets, which shows up as lag."))
                        .fix("Move closer to the router, raise it off the floor, or use a mesh extender or Ethernet cable."),
                );
            }
            if w.band.as_deref() == Some("2.4 GHz") {
                out.push(
                    Finding::new("network.wifi-band", Severity::Info, Category::Network, "Connected on 2.4 GHz Wi-Fi")
                        .detail("2.4 GHz reaches further but is slower and shared with neighbours, microwaves and Bluetooth.")
                        .fix("If your router has a 5 GHz network (often the same name with \"5G\"), connect to that one."),
                );
            }
            if link.wifi_details_hidden {
                out.push(
                    Finding::new("network.wifi-hidden", Severity::Info, Category::Network, "Wi-Fi signal details are hidden")
                        .detail("Windows only shares Wi-Fi signal strength with apps when Location is on for desktop apps, so Kakusei can't check it.")
                        .fix("Optional: Settings → Privacy & security → Location → Let desktop apps access your location.")
                        .shortcut(Shortcut::LocationSettings),
                );
            }
            // The generic tip only when nothing above already talks about the Wi-Fi.
            if !weak && !local_bad {
                out.push(
                    Finding::new("network.wifi", Severity::Info, Category::Network, "You're on Wi-Fi")
                        .detail("Even good Wi-Fi has more jitter than a cable.")
                        .fix("For competitive games, an Ethernet cable (or a powerline adapter) gives the steadiest ping."),
                );
            }
        }
        LinkKind::Other => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn series(v: &[f32]) -> Vec<Option<f32>> {
        v.iter().map(|&x| if x < 0.0 { None } else { Some(x) }).collect()
    }

    fn steady(label: &str, ms: f32) -> PingStats {
        stats(label, "x", &series(&[ms; 40]))
    }

    fn wifi(rssi: i32, band: &str) -> Option<LinkInfo> {
        Some(LinkInfo {
            kind: LinkKind::Wifi,
            adapter: "Wi-Fi".into(),
            speed_mbps: None,
            wifi: Some(WifiInfo { rssi_dbm: Some(rssi), band: Some(band.into()), ..Default::default() }),
            wifi_details_hidden: false,
        })
    }

    #[test]
    fn loss_reads_the_same_everywhere() {
        assert_eq!(pct(2.5), "2.5%");
        assert_eq!(pct(5.0), "5%");
        let r = sample_report();
        assert!(r.findings.iter().any(|f| f.title == "2.5% packet loss"), "{:?}", r.findings.iter().map(|f| &f.title).collect::<Vec<_>>());
    }

    #[test]
    fn stats_math() {
        let s = stats("t", "1.1.1.1", &series(&[10.0, 12.0, -1.0, 10.0, 90.0, 10.0]));
        assert_eq!((s.sent, s.received), (6, 5));
        assert!((s.loss_percent - 16.666).abs() < 0.01);
        assert_eq!((s.min_ms, s.max_ms), (10.0, 90.0));
        assert!((s.avg_ms - 26.4).abs() < 0.01);
        // |12-10| + |10-12| + |90-10| + |10-90| = 164 over 4 steps
        assert!((s.jitter_ms - 41.0).abs() < 0.01);
        assert_eq!(s.spikes, 1);
    }

    #[test]
    fn clean_wired_connection_scores_100() {
        let link = Some(LinkInfo { kind: LinkKind::Ethernet, adapter: "Ethernet".into(), speed_mbps: Some(1000), wifi: None, wifi_details_hidden: false });
        let r = report_for(PingMethod::Icmp, link, Some(steady("Your router", 0.6)), vec![steady("Cloudflare", 12.0), steady("Google", 14.0)], Some(8), 0, 0);
        assert_eq!(r.score, 100);
        assert_eq!(r.findings.len(), 1);
        assert_eq!(r.findings[0].title, "Ping is good: 12 ms");
    }

    #[test]
    fn blames_the_provider_when_the_router_is_fast() {
        let mut slow = steady("Cloudflare", 140.0);
        slow.loss_percent = 6.0;
        let r = report_for(PingMethod::Icmp, wifi(-55, "5 GHz"), Some(steady("Your router", 2.0)), vec![slow], None, 0, 0);
        let loss = r.findings.iter().find(|f| f.id == "network.loss").unwrap();
        assert_eq!(loss.severity, Severity::Critical);
        assert!(loss.detail.contains("your provider"), "{}", loss.detail);
        assert!(r.findings.iter().any(|f| f.id == "network.ping" && f.severity == Severity::Warning));
        assert!(!r.findings.iter().any(|f| f.id == "network.local"));
    }

    #[test]
    fn blames_the_wifi_when_the_router_is_slow() {
        let jumpy = stats("Your router", "192.168.1.1", &series(&[2.0, 40.0, 3.0, 55.0, 2.0, 60.0, 4.0, 2.0]));
        let r = report_for(PingMethod::Icmp, wifi(-76, "2.4 GHz"), Some(jumpy), vec![steady("Cloudflare", 70.0)], None, 0, 0);
        let ids: Vec<&str> = r.findings.iter().map(|f| f.id.as_str()).collect();
        assert!(ids.contains(&"network.local"), "{ids:?}");
        assert!(ids.contains(&"network.wifi-signal"));
        assert!(ids.contains(&"network.wifi-band"));
        assert!(!ids.contains(&"network.wifi"), "no generic tip when there's a real Wi-Fi problem");
        let ping = r.findings.iter().find(|f| f.id == "network.ping").unwrap();
        assert!(!ping.detail.contains("provider"), "don't blame the provider when the Wi-Fi is bad");
    }

    #[test]
    fn no_generic_wifi_tip_when_the_wifi_is_already_blamed() {
        let jumpy = stats("Your router", "192.168.1.1", &series(&[2.0, 40.0, 3.0, 55.0, 2.0, 60.0]));
        let r = report_for(PingMethod::Icmp, wifi(-50, "5 GHz"), Some(jumpy), vec![steady("Cloudflare", 20.0)], None, 0, 0);
        let ids: Vec<&str> = r.findings.iter().map(|f| f.id.as_str()).collect();
        assert!(ids.contains(&"network.local"));
        assert!(!ids.contains(&"network.wifi"), "{ids:?}");
        // Healthy Wi-Fi still gets the tip.
        let r = report_for(PingMethod::Icmp, wifi(-50, "5 GHz"), Some(steady("Your router", 2.0)), vec![steady("Cloudflare", 20.0)], None, 0, 0);
        assert!(r.findings.iter().any(|f| f.id == "network.wifi"));
    }

    #[test]
    fn offline_and_router_that_ignores_pings() {
        let dead = stats("Cloudflare", "1.1.1.1", &series(&[-1.0; 5]));
        let r = report_for(PingMethod::Icmp, None, Some(steady("Your router", 1.0)), vec![dead], None, 0, 0);
        assert_eq!(r.findings[0].id, "network.offline");
        assert!(r.findings[0].detail.contains("router answers"));

        // A router that drops pings isn't a problem if the internet is fine.
        let silent = stats("Your router", "192.168.1.1", &series(&[-1.0; 5]));
        let r = report_for(PingMethod::Icmp, None, Some(silent), vec![steady("Cloudflare", 20.0)], None, 0, 0);
        assert_eq!(r.score, 100);
    }

    #[test]
    fn roblox_blocked_or_reachable() {
        let base = || report_for(PingMethod::Icmp, None, Some(steady("Your router", 1.0)), vec![steady("Cloudflare", 20.0)], None, 0, 0);
        let blocked = with_roblox(base(), Some(stats("Roblox", "www.roblox.com", &[None; 5])));
        let f = blocked.findings.iter().find(|f| f.id == "network.roblox").unwrap();
        assert_eq!(f.severity, Severity::Warning);
        assert!(blocked.score < base().score);
        let fine = with_roblox(base(), Some(steady("Roblox", 30.0)));
        assert_eq!(fine.findings.iter().find(|f| f.id == "network.roblox").unwrap().severity, Severity::Good);
        assert_eq!(fine.score, base().score);
        let offline = report_for(PingMethod::Icmp, None, None, vec![stats("Cloudflare", "1.1.1.1", &[None; 5])], None, 0, 0);
        let offline = with_roblox(offline, Some(stats("Roblox", "www.roblox.com", &[None; 5])));
        assert!(offline.findings.iter().all(|f| f.id != "network.roblox"), "offline already says it all");
    }

    #[test]
    fn tcp_ping_measures_a_local_listener() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        assert!(tcp_ping(IpAddr::V4(Ipv4Addr::LOCALHOST), port).is_some());
    }
}
