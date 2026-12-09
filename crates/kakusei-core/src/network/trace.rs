//! Route check: where on the way to a server the lag starts, and whether a
//! gaming VPN could help. Like `tracert`, but every hop is probed at once
//! (about 3 seconds instead of a minute) and the times are turned into a
//! plain answer. Read-only: it only sends pings.
//!
//! The hops fall into three parts: your home network (private addresses at
//! the start), your provider (the next few hops), and the rest of the way.
//! Routers answer route probes at low priority, so one hop can look slow
//! while the ones after it are fast; each part is judged by the lowest time
//! from that hop onwards, which is what really reaches the server.

use std::net::{IpAddr, Ipv4Addr, ToSocketAddrs};

use serde::{Deserialize, Serialize};

/// Cloudflare's public DNS: close to almost everyone, and it answers pings.
pub const DEFAULT_TARGET: &str = "1.1.1.1";
pub const MAX_HOPS: u8 = 30;
/// Hops after the home network counted as the provider's.
const PROVIDER_HOPS: usize = 3;

/// Lag thresholds (ms).
const HOME_SLOW: f32 = 15.0;
const PROVIDER_SLOW: f32 = 30.0;
const DISTANCE_SLOW: f32 = 40.0;
const VPN_SERVER_SLOW: f32 = 40.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Zone {
    /// Your router (and any other box in the house).
    Home,
    /// Your internet provider's first hops.
    Provider,
    /// The VPN's own network, when traffic goes through a VPN.
    Vpn,
    /// Everything after that, up to the server.
    Internet,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hop {
    pub n: u8,
    /// Who answered; None = this hop doesn't answer route checks (common, and harmless).
    pub address: Option<String>,
    /// Fastest of the probes.
    pub ms: Option<f32>,
    pub zone: Zone,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LagSpot {
    Home,
    Provider,
    Distance,
    VpnServer,
    Nowhere,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VpnAdvice {
    /// The lag is before the VPN would start, so it can't help.
    CantHelp,
    /// The long part is the trip to the server: a gaming VPN might find a shorter one.
    MightHelp,
    /// The route is already fine; a VPN would add a stop.
    NotNeeded,
    /// Traffic already goes through a VPN: compare with it off.
    Compare,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RouteReport {
    pub scanned_at_unix: u64,
    /// What was checked, as the user would call it ("Cloudflare", or the name they typed).
    pub target: String,
    pub address: String,
    pub hops: Vec<Hop>,
    /// The server itself answered.
    pub reached: bool,
    pub via_vpn: bool,
    /// Time to the end of each part (lowest from there on); None = not seen.
    pub home_ms: Option<f32>,
    pub provider_ms: Option<f32>,
    pub total_ms: Option<f32>,
    pub spot: LagSpot,
    pub title: String,
    pub detail: String,
    pub vpn: VpnAdvice,
    pub vpn_detail: String,
}

/// Checks the route to `target` (a host name or IPv4 address; None = Cloudflare).
pub fn check(target: Option<&str>) -> Result<RouteReport, String> {
    let (label, ip) = resolve(target)?;
    let via_vpn = super::current_link().is_some_and(|l| l.kind == super::LinkKind::Vpn);
    let probes = probe_all(ip)?;
    Ok(build(&label, ip, probes, via_vpn, crate::changes::now_unix()))
}

/// Accepts what a user would type: a host name or an IPv4 address, nothing else.
pub fn resolve(target: Option<&str>) -> Result<(String, Ipv4Addr), String> {
    let t = target.map(str::trim).filter(|t| !t.is_empty());
    let Some(t) = t else {
        return Ok(("Cloudflare".into(), DEFAULT_TARGET.parse().expect("valid address")));
    };
    if let Ok(ip) = t.parse::<Ipv4Addr>() {
        if ip.is_unspecified() || ip.is_broadcast() || ip.is_multicast() || ip.is_loopback() {
            return Err("That address can't be checked. Enter a server's address, like 1.1.1.1.".into());
        }
        return Ok((t.to_string(), ip));
    }
    let valid = t.len() <= 253
        && t.contains('.')
        && t.split('.').all(|l| !l.is_empty() && l.len() <= 63 && !l.starts_with('-') && !l.ends_with('-'))
        && t.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-');
    if !valid {
        return Err("Enter a server name (like play.example.com) or an IPv4 address (like 1.1.1.1).".into());
    }
    let ip = (t, 443)
        .to_socket_addrs()
        .map_err(|_| format!("Couldn't find {t}. Check the spelling, or that you're online."))?
        .find_map(|a| match a.ip() {
            IpAddr::V4(v4) => Some(v4),
            IpAddr::V6(_) => None,
        })
        .ok_or_else(|| format!("{t} only has an IPv6 address; the route check works with IPv4."))?;
    Ok((t.to_string(), ip))
}

/// Raw results: for each hop number from 1, who answered and the fastest time.
type Probes = Vec<(Option<Ipv4Addr>, Option<f32>, bool)>;

#[cfg(windows)]
fn probe_all(ip: Ipv4Addr) -> Result<Probes, String> {
    use std::time::Duration;
    const PROBES: usize = 3;
    const TIMEOUT: Duration = Duration::from_millis(1000);
    let mut out: Probes = Vec::new();
    // Two waves, so a nearby server isn't sent 30 hops' worth of probes.
    for wave in [1..=15u8, 16..=MAX_HOPS] {
        let handles: Vec<_> = wave
            .map(|ttl| {
                std::thread::spawn(move || {
                    let mut best: (Option<Ipv4Addr>, Option<f32>, bool) = (None, None, false);
                    for _ in 0..PROBES {
                        if let Some((from, ms, reached)) = super::windows::hop_probe(ip, ttl, TIMEOUT) {
                            best.0 = Some(from);
                            best.1 = Some(best.1.map_or(ms, |b: f32| b.min(ms)));
                            best.2 |= reached;
                        }
                    }
                    best
                })
            })
            .collect();
        out.extend(handles.into_iter().map(|h| h.join().unwrap_or((None, None, false))));
        if out.iter().any(|p| p.2) {
            break;
        }
    }
    Ok(out)
}

#[cfg(not(windows))]
fn probe_all(_ip: Ipv4Addr) -> Result<Probes, String> {
    Err("The route check needs Windows.".into())
}

fn is_private(ip: Ipv4Addr) -> bool {
    ip.is_private() || ip.is_link_local()
}

/// Turns the raw probes into a report: hops up to the server, parts, verdict.
pub fn build(label: &str, ip: Ipv4Addr, mut probes: Probes, via_vpn: bool, now: u64) -> RouteReport {
    // Stop at the first hop where the server answered; trailing silent hops say nothing.
    let reached_at = probes.iter().position(|p| p.2);
    match reached_at {
        Some(i) => probes.truncate(i + 1),
        None => {
            while probes.last().is_some_and(|p| p.0.is_none()) {
                probes.pop();
            }
        }
    }
    let n = probes.len();

    // Home (or the VPN's network): the private addresses at the start.
    // The first hop is always the router, even when it doesn't answer.
    let first_public = probes.iter().position(|p| p.0.is_some_and(|a| !is_private(a)));
    let last_private = probes
        .iter()
        .enumerate()
        .take(first_public.unwrap_or(n))
        .filter(|(_, p)| p.0.is_some_and(is_private))
        .map(|(i, _)| i)
        .next_back();
    let last = n.saturating_sub(1);
    let home_end = last_private.unwrap_or(0).min(last);
    // The server itself is never part of the provider.
    let cap = if reached_at.is_some() { last.saturating_sub(1) } else { last };
    let provider_end = if via_vpn { home_end } else { (home_end + PROVIDER_HOPS).min(cap).max(home_end) };

    let hops: Vec<Hop> = probes
        .iter()
        .enumerate()
        .map(|(i, p)| Hop {
            n: (i + 1) as u8,
            address: p.0.map(|a| a.to_string()),
            ms: p.1,
            zone: if i <= home_end {
                if via_vpn { Zone::Vpn } else { Zone::Home }
            } else if i <= provider_end {
                Zone::Provider
            } else {
                Zone::Internet
            },
        })
        .collect();

    // Lowest time from each hop onwards: a slow answer that later hops beat
    // is the router taking its time to reply, not real delay.
    let floor = |i: usize| -> Option<f32> { probes.get(i..)?.iter().filter_map(|p| p.1).reduce(f32::min) };
    let answered = |i: usize| probes.get(i).is_some_and(|p| p.1.is_some());
    let home_ms = (n > 0 && answered(home_end)).then(|| floor(home_end)).flatten();
    let provider_ms = (n > home_end + 1 && !via_vpn)
        .then(|| (home_end + 1..=provider_end).rev().find(|&i| answered(i)).and_then(floor))
        .flatten();
    let total_ms = probes.iter().rev().find_map(|p| p.1);

    let mut r = RouteReport {
        scanned_at_unix: now,
        target: label.to_string(),
        address: ip.to_string(),
        hops,
        reached: reached_at.is_some(),
        via_vpn,
        home_ms,
        provider_ms,
        total_ms,
        spot: LagSpot::Unknown,
        title: String::new(),
        detail: String::new(),
        vpn: VpnAdvice::Unknown,
        vpn_detail: String::new(),
    };
    judge(&mut r);
    r
}

fn ms(v: f32) -> String {
    if v < 1.0 { "under 1 ms".into() } else { format!("{v:.0} ms") }
}

/// Where the lag starts, and what a VPN would do about it.
fn judge(r: &mut RouteReport) {
    let beyond_home = r.hops.iter().any(|h| h.zone != Zone::Home && h.zone != Zone::Vpn && h.ms.is_some());
    let not_reached = if r.reached {
        String::new()
    } else {
        format!(" {} doesn't answer route checks itself, so this stops at the last hop that did.", r.target)
    };
    let home = r.home_ms.unwrap_or(0.0);
    let near = r.provider_ms.or(r.home_ms).unwrap_or(0.0);
    let total = r.total_ms.unwrap_or(0.0);
    let target = &r.target;

    let (spot, title, detail, vpn, vpn_detail): (LagSpot, String, String, VpnAdvice, &str) = if r.total_ms.is_none() {
        (
            LagSpot::Unknown,
            "Nothing on the way answered".into(),
            "Not even your router replied. Check that you're online, then try again.".into(),
            VpnAdvice::Unknown,
            "",
        )
    } else if r.via_vpn {
        let slow = r.home_ms.is_some_and(|v| v >= VPN_SERVER_SLOW);
        let detail = match r.home_ms {
            Some(v) => format!(
                "Your traffic goes through a VPN, so its server is the first stop: {} to get there, {} to reach {target} in total. Your home network and provider are inside that first step.{not_reached}",
                ms(v),
                ms(total)
            ),
            None => format!("Your traffic goes through a VPN, so the hops before its server are hidden. {} in total.{not_reached}", ms(total)),
        };
        if slow {
            (
                LagSpot::VpnServer,
                format!("Reaching the VPN server takes {}", ms(home)),
                detail,
                VpnAdvice::Compare,
                "Pick a VPN server closer to you, or turn the VPN off for games. Run Check connection with it on and off, and Kakusei shows which is faster.",
            )
        } else {
            (
                LagSpot::Nowhere,
                format!("Through the VPN: {} to {target}", ms(total)),
                detail,
                VpnAdvice::Compare,
                "Run Check connection with the VPN on and off, and Kakusei shows which is faster.",
            )
        }
    } else if r.home_ms.is_some_and(|h| h >= HOME_SLOW) {
        (
            LagSpot::Home,
            "The lag starts in your home".into(),
            format!(
                "Your router takes {} to answer; it should be under 5 ms, or about 10 on Wi-Fi. Everything after it has to wait for that.{not_reached}",
                ms(home)
            ),
            VpnAdvice::CantHelp,
            "A VPN can't help: the delay happens before your traffic leaves the house, and a VPN only changes the path after that. Move closer to the router, use 5 GHz, or plug in a cable.",
        )
    } else if let Some(p) = r.provider_ms.filter(|p| p - home >= PROVIDER_SLOW) {
        (
            LagSpot::Provider,
            "The lag starts at your internet provider".into(),
            format!(
                "Your router is quick ({}), but your provider's first hops add {}. That's the line from your house, or your provider's local network.{not_reached}",
                r.home_ms.map(ms).unwrap_or_else(|| "it doesn't answer".into()),
                ms(p - home)
            ),
            VpnAdvice::CantHelp,
            "A VPN can't help: your traffic still has to cross your provider's network to reach the VPN. Restart the router; if it stays slow, tell your provider, with these numbers.",
        )
    } else if total - near >= DISTANCE_SLOW && total >= 50.0 {
        (
            LagSpot::Distance,
            format!("Most of the {} is the trip to {target}", ms(total)),
            format!(
                "Your home network and provider take {} together; the rest of the way adds {}. That's distance, or a long way round.{not_reached}",
                ms(near),
                ms(total - near)
            ),
            VpnAdvice::MightHelp,
            "A gaming VPN might help if your provider takes a long way round to this server; it can't make the server closer. Try one with a free trial, run this check again with it on, and compare.",
        )
    } else if !beyond_home {
        (
            LagSpot::Unknown,
            "Only your router answered".into(),
            format!("Nothing past your router replied to the route check, so there's nothing to compare.{not_reached}"),
            VpnAdvice::Unknown,
            "",
        )
    } else {
        (
            LagSpot::Nowhere,
            format!("The route is clean: {} to {target}", ms(total)),
            format!(
                "No part of the way adds unusual delay. This times the usual trip; lag spikes show up in the connection check, which watches for longer.{not_reached}"
            ),
            VpnAdvice::NotNeeded,
            "A VPN would add a stop on the way, so it would most likely make ping worse.",
        )
    };
    r.spot = spot;
    r.title = title;
    r.detail = detail;
    r.vpn = vpn;
    r.vpn_detail = vpn_detail.into();
}

/// The route to Cloudflare on the sample Wi-Fi connection (the same numbers
/// as the network check's sample), for the CLI demo and the browser preview.
pub fn sample_report() -> RouteReport {
    build("Cloudflare", DEFAULT_TARGET.parse().expect("valid"), sample_hops(&[("172.71.180.2", 33.0), ("1.1.1.1", 31.0)]), false, 1_796_600_000)
}

/// The same connection to a game server a long way off, under the name the
/// user typed: the case where a gaming VPN might help.
pub fn sample_far(label: &str) -> RouteReport {
    let hops = sample_hops(&[("4.68.62.118", 88.0), ("203.0.113.40", 95.0), ("203.0.113.9", 97.0)]);
    build(label, "203.0.113.9".parse().expect("valid"), hops, false, 1_796_600_000)
}

/// The same line through a VPN: the VPN server is the first stop, 21 ms
/// further than going straight out (the VPN sample's gap).
pub fn sample_via_vpn(label: &str) -> RouteReport {
    let a = |s: &str| Some(s.parse::<Ipv4Addr>().expect("sample address"));
    let probes: Probes = vec![
        (a("10.8.0.1"), Some(24.0), false),
        (a("185.159.157.1"), Some(27.0), false),
        (None, None, false),
        (a("172.71.180.2"), Some(54.0), false),
        (a("1.1.1.1"), Some(52.0), true),
    ];
    build(label, DEFAULT_TARGET.parse().expect("valid"), probes, true, 1_796_600_000)
}

fn sample_hops(tail: &[(&str, f32)]) -> Probes {
    let a = |s: &str| Some(s.parse::<Ipv4Addr>().expect("sample address"));
    let mut probes: Probes = vec![
        (a("192.168.1.1"), Some(4.0), false),
        (a("100.64.0.1"), Some(11.0), false),
        (None, None, false),
        (a("68.86.90.25"), Some(14.0), false),
        (a("68.86.85.130"), Some(47.0), false), // slow to answer, not slow to pass
        (a("4.69.219.62"), Some(19.0), false),
    ];
    probes.extend(tail.iter().map(|(ip, ms)| (a(ip), Some(*ms), false)));
    if let Some(last) = probes.last_mut() {
        last.2 = true;
    }
    probes
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(addr: Option<&str>, ms: Option<f32>) -> (Option<Ipv4Addr>, Option<f32>, bool) {
        (addr.map(|a| a.parse().unwrap()), ms, false)
    }

    fn route(hops: &[(Option<&str>, Option<f32>)], reached: bool, vpn: bool) -> RouteReport {
        let mut probes: Probes = hops.iter().map(|(a, m)| p(*a, *m)).collect();
        if reached {
            probes.last_mut().unwrap().2 = true;
        }
        build("Server", "203.0.113.9".parse().unwrap(), probes, vpn, 0)
    }

    #[test]
    fn parts_and_floor() {
        let r = route(
            &[
                (Some("192.168.1.1"), Some(2.0)),
                (Some("10.0.0.1"), Some(4.0)), // second box in the house
                (Some("100.64.0.1"), Some(12.0)),
                (Some("68.86.90.25"), Some(60.0)), // answers slowly, passes fast
                (Some("68.86.85.130"), Some(14.0)),
                (Some("4.69.219.62"), Some(16.0)),
                (Some("203.0.113.9"), Some(18.0)),
            ],
            true,
            false,
        );
        let zones: Vec<Zone> = r.hops.iter().map(|h| h.zone).collect();
        assert_eq!(zones, [Zone::Home, Zone::Home, Zone::Provider, Zone::Provider, Zone::Provider, Zone::Internet, Zone::Internet]);
        assert_eq!(r.home_ms, Some(4.0));
        assert_eq!(r.provider_ms, Some(14.0), "the 60 ms hop is beaten by the hops after it");
        assert_eq!(r.total_ms, Some(18.0));
        assert_eq!(r.spot, LagSpot::Nowhere);
        assert_eq!(r.vpn, VpnAdvice::NotNeeded);
        assert_eq!(r.title, "The route is clean: 18 ms to Server");
    }

    #[test]
    fn slow_router_means_home_and_no_vpn() {
        let r = route(&[(Some("192.168.1.1"), Some(38.0)), (Some("100.64.0.1"), Some(45.0)), (Some("203.0.113.9"), Some(120.0))], true, false);
        assert_eq!(r.spot, LagSpot::Home);
        assert_eq!(r.vpn, VpnAdvice::CantHelp);
        assert!(r.detail.contains("38 ms"), "{}", r.detail);
    }

    #[test]
    fn provider_jump_means_provider() {
        let r = route(
            &[(Some("192.168.1.1"), Some(2.0)), (Some("100.64.0.1"), Some(48.0)), (Some("68.86.90.25"), Some(50.0)), (Some("203.0.113.9"), Some(55.0))],
            true,
            false,
        );
        assert_eq!(r.spot, LagSpot::Provider);
        assert_eq!(r.vpn, VpnAdvice::CantHelp);
        assert!(r.detail.contains("add 48 ms"), "{}", r.detail);
        assert_eq!(r.hops[3].zone, Zone::Internet, "the server is never the provider");
    }

    #[test]
    fn long_last_stretch_means_a_vpn_might_help() {
        let r = route(
            &[
                (Some("192.168.1.1"), Some(2.0)),
                (Some("100.64.0.1"), Some(9.0)),
                (None, None),
                (Some("68.86.90.25"), Some(12.0)),
                (Some("4.69.219.62"), Some(95.0)),
                (Some("203.0.113.9"), Some(97.0)),
            ],
            true,
            false,
        );
        assert_eq!(r.spot, LagSpot::Distance);
        assert_eq!(r.vpn, VpnAdvice::MightHelp);
        assert!(r.title.contains("97 ms"), "{}", r.title);
        assert!(r.detail.contains("12 ms") && r.detail.contains("85 ms"), "{}", r.detail);
    }

    #[test]
    fn trailing_silence_and_unreached_server() {
        let mut probes: Probes = vec![p(Some("192.168.1.1"), Some(2.0)), p(Some("68.86.90.25"), Some(10.0))];
        probes.extend(std::iter::repeat_n(p(None, None), 28));
        let r = build("game.example.com", "203.0.113.9".parse().unwrap(), probes, false, 0);
        assert_eq!(r.hops.len(), 2);
        assert!(!r.reached);
        assert!(r.detail.contains("doesn't answer route checks"), "{}", r.detail);
    }

    #[test]
    fn hops_after_the_server_answered_are_dropped() {
        let mut probes: Probes = vec![p(Some("192.168.1.1"), Some(2.0)), (Some("203.0.113.9".parse().unwrap()), Some(9.0), true)];
        probes.extend(std::iter::repeat_n((Some("203.0.113.9".parse().unwrap()), Some(9.0), true), 13));
        let r = build("Server", "203.0.113.9".parse().unwrap(), probes, false, 0);
        assert_eq!(r.hops.len(), 2);
        assert!(r.reached);
    }

    #[test]
    fn through_a_vpn_the_first_stop_is_the_vpn_server() {
        let r = route(&[(Some("10.8.0.1"), Some(64.0)), (Some("185.1.2.3"), Some(66.0)), (Some("203.0.113.9"), Some(70.0))], true, true);
        assert_eq!(r.hops[0].zone, Zone::Vpn);
        assert_eq!(r.hops[1].zone, Zone::Internet, "no provider part inside a VPN");
        assert_eq!(r.spot, LagSpot::VpnServer);
        assert_eq!(r.vpn, VpnAdvice::Compare);
        assert!(r.title.contains("64 ms"), "{}", r.title);
    }

    #[test]
    fn nothing_answered() {
        let r = build("Server", "203.0.113.9".parse().unwrap(), vec![p(None, None); 30], false, 0);
        assert_eq!(r.spot, LagSpot::Unknown);
        assert!(r.hops.is_empty());
    }

    #[test]
    fn only_the_router_answered() {
        let mut probes: Probes = vec![p(Some("192.168.1.1"), Some(2.0))];
        probes.extend(std::iter::repeat_n(p(None, None), 29));
        let r = build("Server", "203.0.113.9".parse().unwrap(), probes, false, 0);
        assert_eq!(r.spot, LagSpot::Unknown);
        assert_eq!(r.title, "Only your router answered");
    }

    #[test]
    fn resolve_accepts_hosts_and_addresses_only() {
        assert_eq!(resolve(None).unwrap().0, "Cloudflare");
        assert_eq!(resolve(Some("  ")).unwrap().1, Ipv4Addr::new(1, 1, 1, 1));
        assert_eq!(resolve(Some("8.8.4.4")).unwrap().1, Ipv4Addr::new(8, 8, 4, 4));
        for bad in ["127.0.0.1", "0.0.0.0", "a b.com", "-x.com", "x;rm", "https://x.com", "nodots", "1.1.1.1:80"] {
            assert!(resolve(Some(bad)).is_err(), "{bad}");
        }
    }

    #[test]
    fn samples() {
        let r = sample_report();
        assert_eq!(r.spot, LagSpot::Nowhere);
        assert_eq!((r.home_ms, r.provider_ms, r.total_ms), (Some(4.0), Some(14.0), Some(31.0)));
        assert_eq!(r.hops[4].ms, Some(47.0));
        let vpn = sample_via_vpn("Cloudflare");
        assert_eq!((vpn.spot, vpn.vpn, vpn.total_ms), (LagSpot::Nowhere, VpnAdvice::Compare, Some(52.0)));
        assert_eq!(vpn.title, "Through the VPN: 52 ms to Cloudflare");
        let far = sample_far("game.example.com");
        assert_eq!(far.spot, LagSpot::Distance);
        assert_eq!(far.title, "Most of the 97 ms is the trip to game.example.com");
    }
}
