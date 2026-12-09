//! Windows side of the network check: ICMP ping (works without admin rights),
//! route hops, which adapter carries internet traffic, VPN adapters and Wi-Fi
//! signal details. All of it only reads.

use std::ffi::c_void;
use std::net::{IpAddr, Ipv4Addr};
use std::ptr::null_mut;
use std::time::{Duration, Instant};

use windows::core::GUID;
use windows::Win32::Foundation::{ERROR_ACCESS_DENIED, ERROR_BUFFER_OVERFLOW, HANDLE};
use windows::Win32::NetworkManagement::IpHelper::{
    GetAdaptersAddresses, GetBestRoute2, IcmpCloseHandle, IcmpCreateFile, IcmpSendEcho, GAA_FLAG_INCLUDE_GATEWAYS,
    GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER, GAA_FLAG_SKIP_MULTICAST, ICMP_ECHO_REPLY, IF_TYPE_ETHERNET_CSMACD,
    IF_TYPE_IEEE80211, IP_ADAPTER_ADDRESSES_LH, IP_OPTION_INFORMATION, IP_SUCCESS, IP_TTL_EXPIRED_TRANSIT,
    MIB_IPFORWARD_ROW2,
};
use windows::Win32::NetworkManagement::WiFi::{
    dot11_BSS_type_any, wlan_interface_state_connected, wlan_intf_opcode_current_connection, WlanCloseHandle,
    WlanEnumInterfaces, WlanFreeMemory, WlanGetNetworkBssList, WlanOpenHandle, WlanQueryInterface, DOT11_SSID,
    WLAN_BSS_LIST, WLAN_CONNECTION_ATTRIBUTES, WLAN_INTERFACE_INFO_LIST,
};
use windows::Win32::Networking::WinSock::{AF_INET, AF_UNSPEC, SOCKADDR_INET};

use super::{LinkInfo, LinkKind, Route, WifiInfo};

/// One probe of a route check: an echo that may only live for `ttl` hops.
/// Returns who answered (a router on the way, or the target itself), the time,
/// and whether it was the target. None = nobody answered within `timeout`.
pub(crate) fn hop_probe(target: Ipv4Addr, ttl: u8, timeout: Duration) -> Option<(Ipv4Addr, f32, bool)> {
    let payload = [0x4bu8; 32];
    let mut reply = vec![0u64; (std::mem::size_of::<ICMP_ECHO_REPLY>() + payload.len() + 64) / 8 + 1];
    let options = IP_OPTION_INFORMATION { Ttl: ttl, ..Default::default() };
    // SAFETY: handle is checked; buffers and options outlive the call and their sizes are passed in.
    unsafe {
        let h = IcmpCreateFile().ok()?;
        let start = Instant::now();
        // A router's "time exceeded" answer can come back with a return value
        // of 0, so the reply buffer is read either way (it stays zeroed when
        // nothing answered).
        let _ = IcmpSendEcho(
            h,
            u32::from_ne_bytes(target.octets()),
            payload.as_ptr() as *const c_void,
            payload.len() as u16,
            Some(&options),
            reply.as_mut_ptr() as *mut c_void,
            (reply.len() * 8) as u32,
            timeout.as_millis() as u32,
        );
        let elapsed = start.elapsed().as_secs_f32() * 1000.0;
        let _ = IcmpCloseHandle(h);
        let r = &*(reply.as_ptr() as *const ICMP_ECHO_REPLY);
        if r.Address == 0 || (r.Status != IP_SUCCESS && r.Status != IP_TTL_EXPIRED_TRANSIT) {
            return None;
        }
        let from = Ipv4Addr::from(r.Address.to_ne_bytes());
        let rtt = r.RoundTripTime as f32;
        let ms = if rtt < 2.0 { elapsed.min(rtt + 1.0) } else { rtt };
        Some((from, ms, r.Status == IP_SUCCESS))
    }
}

/// One ICMP echo, like `ping -n 1`. None = no answer within `timeout`.
pub(crate) fn icmp_ping(ip: IpAddr, timeout: Duration) -> Option<f32> {
    let IpAddr::V4(v4) = ip else { return None };
    let payload = [0x4bu8; 32];
    // u64 storage keeps the reply struct aligned.
    let mut reply = vec![0u64; (std::mem::size_of::<ICMP_ECHO_REPLY>() + payload.len() + 64) / 8 + 1];
    // SAFETY: handle is checked; buffers outlive the call and their sizes are passed in.
    unsafe {
        let h = IcmpCreateFile().ok()?;
        let start = Instant::now();
        let n = IcmpSendEcho(
            h,
            u32::from_ne_bytes(v4.octets()),
            payload.as_ptr() as *const c_void,
            payload.len() as u16,
            None,
            reply.as_mut_ptr() as *mut c_void,
            (reply.len() * 8) as u32,
            timeout.as_millis() as u32,
        );
        let elapsed = start.elapsed().as_secs_f32() * 1000.0;
        let _ = IcmpCloseHandle(h);
        if n == 0 {
            return None;
        }
        let r = &*(reply.as_ptr() as *const ICMP_ECHO_REPLY);
        if r.Status != 0 {
            return None; // not IP_SUCCESS: unreachable, TTL expired...
        }
        // Windows reports whole milliseconds (0 for a fast router); our own timer is finer.
        let rtt = r.RoundTripTime as f32;
        Some(if rtt < 2.0 { elapsed.min(rtt + 1.0) } else { rtt })
    }
}

pub(crate) fn route() -> Route {
    let Some((gateway, if_index)) = best_route() else { return Route::default() };
    Route { gateway, link: adapter(if_index) }
}

/// The route Windows would use to reach 1.1.1.1: its gateway and adapter.
fn best_route() -> Option<(Option<Ipv4Addr>, u32)> {
    // SAFETY: all structs are zero-initialized plain data and outlive the call.
    unsafe {
        let mut dest = SOCKADDR_INET::default();
        dest.Ipv4.sin_family = AF_INET;
        dest.Ipv4.sin_addr.S_un.S_addr = u32::from_ne_bytes([1, 1, 1, 1]);
        let mut row = MIB_IPFORWARD_ROW2::default();
        let mut src = SOCKADDR_INET::default();
        if GetBestRoute2(None, 0, None, &dest, 0, &mut row, &mut src).0 != 0 {
            return None;
        }
        let gw = row.NextHop.Ipv4.sin_addr.S_un.S_addr;
        let gateway = (row.NextHop.si_family == AF_INET && gw != 0).then(|| Ipv4Addr::from(gw.to_ne_bytes()));
        Some((gateway, row.InterfaceIndex))
    }
}

/// One network adapter, as GetAdaptersAddresses lists it.
pub(crate) struct Adapter {
    pub index: u32,
    pub name: String,
    pub description: String,
    pub if_type: u32,
    pub up: bool,
    speed: u64,
}

fn all_adapters() -> Vec<Adapter> {
    let flags = GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
    let mut size: u32 = 32 * 1024;
    let mut buf: Vec<u64>;
    let mut tries = 0;
    loop {
        buf = vec![0u64; size as usize / 8 + 1];
        // SAFETY: buf holds at least `size` bytes; Windows fills a linked list inside it.
        let r = unsafe {
            GetAdaptersAddresses(
                AF_UNSPEC.0 as u32,
                flags,
                None,
                Some(buf.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
                &mut size,
            )
        };
        tries += 1;
        if r == ERROR_BUFFER_OVERFLOW.0 && tries < 4 {
            continue;
        }
        if r != 0 {
            return vec![];
        }
        break;
    }
    let mut out = Vec::new();
    let mut p = buf.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
    while !p.is_null() {
        // SAFETY: p walks the list Windows wrote into buf, which is still alive.
        let a = unsafe { &*p };
        out.push(Adapter {
            index: unsafe { a.Anonymous1.Anonymous.IfIndex },
            name: unsafe { a.FriendlyName.to_string() }.unwrap_or_default(),
            description: unsafe { a.Description.to_string() }.unwrap_or_default(),
            if_type: a.IfType,
            up: a.OperStatus.0 == 1, // IfOperStatusUp
            speed: a.ReceiveLinkSpeed.max(a.TransmitLinkSpeed),
        });
        p = a.Next;
    }
    out
}

fn adapter(if_index: u32) -> Option<LinkInfo> {
    let a = all_adapters().into_iter().find(|a| a.index == if_index)?;
    let kind = classify(a.if_type, &a.name, &a.description);
    let (wifi, hidden) = if kind == LinkKind::Wifi { wifi_details() } else { (None, false) };
    Some(LinkInfo {
        kind,
        adapter: if a.name.is_empty() { a.description } else { a.name },
        speed_mbps: (a.speed > 0 && a.speed != u64::MAX).then_some(a.speed / 1_000_000),
        wifi,
        wifi_details_hidden: hidden,
    })
}

/// Adapters that belong to a VPN (connected or not), by name or type.
pub(crate) fn vpn_adapters() -> Vec<Adapter> {
    let broadband = super::vpn::broadband_names();
    all_adapters()
        .into_iter()
        .filter(|a| super::vpn::is_vpn_adapter(a.if_type, &a.name, &a.description) && !broadband.contains(&a.name))
        .collect()
}

fn classify(if_type: u32, name: &str, desc: &str) -> LinkKind {
    // 53 = virtual: some VPNs use it for their adapter.
    let vpn = super::vpn::is_vpn_adapter(if_type, name, desc) || (if_type == 53 && !super::vpn::is_system_tunnel(name, desc));
    if vpn && !super::vpn::broadband_names().iter().any(|b| b == name) {
        LinkKind::Vpn
    } else if if_type == IF_TYPE_IEEE80211 {
        LinkKind::Wifi
    } else if if_type == IF_TYPE_ETHERNET_CSMACD {
        LinkKind::Ethernet
    } else {
        LinkKind::Other
    }
}

/// Signal, band and speed of the connected Wi-Fi. The bool is true when
/// Windows refused because Location is off for desktop apps (Windows 11 24H2+).
fn wifi_details() -> (Option<WifiInfo>, bool) {
    let mut version = 0u32;
    let mut h = HANDLE::default();
    // SAFETY: out-parameters are valid; memory Windows returns is freed below.
    unsafe {
        if WlanOpenHandle(2, None, &mut version, &mut h) != 0 {
            return (None, false);
        }
        let mut out = (None, false);
        let mut list: *mut WLAN_INTERFACE_INFO_LIST = null_mut();
        if WlanEnumInterfaces(h, None, &mut list) == 0 && !list.is_null() {
            let n = (*list).dwNumberOfItems as usize;
            let items = std::slice::from_raw_parts((*list).InterfaceInfo.as_ptr(), n);
            for it in items.iter().filter(|i| i.isState == wlan_interface_state_connected) {
                let mut size = 0u32;
                let mut data: *mut c_void = null_mut();
                let r = WlanQueryInterface(
                    h,
                    &it.InterfaceGuid,
                    wlan_intf_opcode_current_connection,
                    None,
                    &mut size,
                    &mut data,
                    None,
                );
                if r == ERROR_ACCESS_DENIED.0 {
                    out = (None, true);
                    break;
                }
                if r != 0 || data.is_null() {
                    continue;
                }
                let c = &*(data as *const WLAN_CONNECTION_ATTRIBUTES);
                let a = &c.wlanAssociationAttributes;
                let len = (a.dot11Ssid.uSSIDLength as usize).min(32);
                let ssid = String::from_utf8_lossy(&a.dot11Ssid.ucSSID[..len]).into_owned();
                let mut info = WifiInfo {
                    ssid: (!ssid.is_empty()).then_some(ssid),
                    signal_percent: Some(a.wlanSignalQuality.min(100) as u8),
                    standard: standard(a.dot11PhyType.0),
                    rx_mbps: Some(a.ulRxRate / 1000),
                    tx_mbps: Some(a.ulTxRate / 1000),
                    ..Default::default()
                };
                let hidden = a.dot11Bssid == [0; 6] && info.ssid.is_none();
                if let Some((khz, rssi)) = bss(h, &it.InterfaceGuid, &a.dot11Ssid, a.dot11Bssid) {
                    info.band = band(khz);
                    info.rssi_dbm = Some(rssi);
                }
                WlanFreeMemory(data);
                out = (Some(info), hidden);
                break;
            }
            WlanFreeMemory(list as *const c_void);
        }
        WlanCloseHandle(h, None);
        out
    }
}

/// Frequency (kHz) and signal (dBm) of the access point we're connected to.
unsafe fn bss(h: HANDLE, guid: &GUID, ssid: &DOT11_SSID, bssid: [u8; 6]) -> Option<(u32, i32)> {
    let mut list: *mut WLAN_BSS_LIST = null_mut();
    // SAFETY: caller passes a live handle; the list is freed before returning.
    unsafe {
        if WlanGetNetworkBssList(h, guid, Some(ssid as *const DOT11_SSID), dot11_BSS_type_any, false, None, &mut list) != 0 || list.is_null() {
            return None;
        }
        let n = (*list).dwNumberOfItems as usize;
        let entries = std::slice::from_raw_parts((*list).wlanBssEntries.as_ptr(), n);
        let found = entries
            .iter()
            .find(|e| e.dot11Bssid == bssid)
            .map(|e| (e.ulChCenterFrequency, e.lRssi));
        WlanFreeMemory(list as *const c_void);
        found
    }
}

fn band(khz: u32) -> Option<String> {
    match khz {
        2_400_000..=2_500_000 => Some("2.4 GHz".into()),
        5_150_000..=5_925_000 => Some("5 GHz".into()),
        5_925_001..=7_125_000 => Some("6 GHz".into()),
        _ => None,
    }
}

fn standard(phy: i32) -> Option<String> {
    match phy {
        7 => Some("Wi-Fi 4".into()),
        8 => Some("Wi-Fi 5".into()),
        10 => Some("Wi-Fi 6".into()),
        11 => Some("Wi-Fi 7".into()),
        4..=6 => Some("Older Wi-Fi (802.11a/b/g)".into()),
        _ => None,
    }
}
