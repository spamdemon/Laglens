//! Finding PlayStation controllers among Windows' HID devices and reading the
//! input reports they send; finding and opening PS Remote Play.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use windows::core::PCWSTR;
use windows::Win32::Devices::DeviceAndDriverInstallation::{
    SetupDiDestroyDeviceInfoList, SetupDiEnumDeviceInterfaces, SetupDiGetClassDevsW, SetupDiGetDeviceInterfaceDetailW,
    DIGCF_DEVICEINTERFACE, DIGCF_PRESENT, SP_DEVICE_INTERFACE_DATA, SP_DEVICE_INTERFACE_DETAIL_DATA_W,
};
use windows::Win32::Devices::HumanInterfaceDevice::{
    HidD_FreePreparsedData, HidD_GetAttributes, HidD_GetHidGuid, HidD_GetPreparsedData, HidP_GetCaps, HIDD_ATTRIBUTES, HIDP_CAPS, PHIDP_PREPARSED_DATA,
};
use windows::Win32::Foundation::{CloseHandle, ERROR_IO_PENDING, GENERIC_READ, HANDLE};
use windows::Win32::Storage::FileSystem::{CreateFileW, ReadFile, FILE_FLAG_OVERLAPPED, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING};
use windows::Win32::System::Threading::CreateEventW;
use windows::Win32::System::IO::{CancelIoEx, GetOverlappedResult, GetOverlappedResultEx, OVERLAPPED};
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY};
use winreg::RegKey;

use super::{battery_note, analyze_sticks, connection_from_path, Connection, Controller, Model, Reading, RemotePlayApp, StickTest, SONY, TEST_SECONDS};

struct Pad {
    path: Vec<u16>,
    model: Model,
    connection: Connection,
}

/// A handle that closes itself.
struct Owned(HANDLE);
impl Drop for Owned {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}

fn open(path: &[u16], access: u32, overlapped: bool) -> Option<Owned> {
    let flags = if overlapped { FILE_FLAG_OVERLAPPED } else { Default::default() };
    unsafe { CreateFileW(PCWSTR(path.as_ptr()), access, FILE_SHARE_READ | FILE_SHARE_WRITE, None, OPEN_EXISTING, flags, None) }
        .ok()
        .map(Owned)
}

/// Every Sony controller among the HID devices Windows has right now.
fn pads() -> Vec<Pad> {
    let mut out = Vec::new();
    unsafe {
        let guid = HidD_GetHidGuid();
        let Ok(set) = SetupDiGetClassDevsW(Some(&guid), PCWSTR::null(), None, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE) else { return out };
        for i in 0..256 {
            let mut iface = SP_DEVICE_INTERFACE_DATA { cbSize: std::mem::size_of::<SP_DEVICE_INTERFACE_DATA>() as u32, ..Default::default() };
            if SetupDiEnumDeviceInterfaces(set, None, &guid, i, &mut iface).is_err() {
                break;
            }
            let mut need = 0u32;
            let _ = SetupDiGetDeviceInterfaceDetailW(set, &iface, None, 0, Some(&mut need), None);
            if need < 8 {
                continue;
            }
            // u32-aligned buffer for the variable-length detail struct.
            let mut buf = vec![0u32; (need as usize).div_ceil(4)];
            let detail = buf.as_mut_ptr() as *mut SP_DEVICE_INTERFACE_DETAIL_DATA_W;
            (*detail).cbSize = std::mem::size_of::<SP_DEVICE_INTERFACE_DETAIL_DATA_W>() as u32;
            if SetupDiGetDeviceInterfaceDetailW(set, &iface, Some(detail), need, None, None).is_err() {
                continue;
            }
            let start = std::ptr::addr_of!((*detail).DevicePath) as *const u16;
            let max = (need as usize - 4) / 2;
            let len = (0..max).take_while(|&k| *start.add(k) != 0).count();
            let mut path: Vec<u16> = std::slice::from_raw_parts(start, len).to_vec();
            path.push(0);
            // Access 0 is enough to read the ids, even while a game holds the device.
            let Some(h) = open(&path, 0, false) else { continue };
            let mut attrs = HIDD_ATTRIBUTES { Size: std::mem::size_of::<HIDD_ATTRIBUTES>() as u32, ..Default::default() };
            if !HidD_GetAttributes(h.0, &mut attrs) || attrs.VendorID != SONY {
                continue;
            }
            let Some(model) = Model::from_product(attrs.ProductID) else { continue };
            let text = String::from_utf16_lossy(&path[..len]);
            out.push(Pad { path, model, connection: connection_from_path(&text) });
        }
        let _ = SetupDiDestroyDeviceInfoList(set);
    }
    out
}

/// How big a read's buffer must be. Windows refuses to read into a buffer
/// shorter than the controller's longest input report (a DualShock 4 over
/// Bluetooth declares one of 547 bytes), so ask the controller.
fn report_len(h: HANDLE) -> usize {
    unsafe {
        let mut data = PHIDP_PREPARSED_DATA::default();
        if !HidD_GetPreparsedData(h, &mut data) {
            return 1024;
        }
        let mut caps: HIDP_CAPS = std::mem::zeroed();
        let _ = HidP_GetCaps(data, &mut caps);
        let _ = HidD_FreePreparsedData(data);
        match caps.InputReportByteLength {
            0 => 1024,
            n => n as usize,
        }
    }
}

/// Reads input reports from `pad` until `stop` returns true or `limit` passes.
/// Err when the device can't be opened for reading.
fn read(pad: &Pad, limit: Duration, mut stop: impl FnMut(Reading) -> bool) -> Result<u32, String> {
    let h = open(&pad.path, GENERIC_READ.0, true).ok_or("Kakusei couldn't open the controller.")?;
    let event = unsafe { CreateEventW(None, true, false, PCWSTR::null()) }.map(Owned).map_err(|e| e.to_string())?;
    let mut buf = vec![0u8; report_len(h.0)];
    let mut count = 0;
    let end = Instant::now() + limit;
    while Instant::now() < end {
        let mut ov = OVERLAPPED { hEvent: event.0, ..Default::default() };
        let mut got = 0u32;
        unsafe {
            let _ = ReadFile(h.0, Some(&mut buf[..]), None, Some(&mut ov));
            let wait = (end.saturating_duration_since(Instant::now()).as_millis() as u32).clamp(1, 500);
            if GetOverlappedResultEx(h.0, &ov, &mut got, wait, false).is_err() {
                // Nothing arrived in time (or the read failed): cancel it and wait for the cancel,
                // so the buffer isn't written after this function returns.
                let _ = CancelIoEx(h.0, Some(&ov));
                let _ = GetOverlappedResult(h.0, &ov, &mut got, true);
                continue;
            }
        }
        if let Some(r) = super::parse_report(pad.model, pad.connection, &buf[..got as usize]) {
            count += 1;
            if stop(r) {
                break;
            }
        }
    }
    Ok(count)
}

/// Follows `pad` until it goes away (unplugged, switched off) or `stop` is
/// set, handing over each report it sends.
fn follow(pad: &Pad, stop: &AtomicBool, mut seen: impl FnMut(Reading)) {
    let Some(h) = open(&pad.path, GENERIC_READ.0, true) else { return };
    let Ok(event) = (unsafe { CreateEventW(None, true, false, PCWSTR::null()) }).map(Owned) else { return };
    let mut buf = vec![0u8; report_len(h.0)];
    while !stop.load(Ordering::Acquire) {
        let mut ov = OVERLAPPED { hEvent: event.0, ..Default::default() };
        let mut got = 0u32;
        unsafe {
            if let Err(e) = ReadFile(h.0, Some(&mut buf[..]), None, Some(&mut ov)) {
                if e.code() != ERROR_IO_PENDING.to_hresult() {
                    return; // the controller is gone
                }
            }
            if GetOverlappedResultEx(h.0, &ov, &mut got, 250, false).is_err() {
                // Nothing in time, or the read failed: cancel it and wait for the
                // cancel, so the buffer isn't written after this; the next
                // ReadFile says whether the controller is still there.
                let _ = CancelIoEx(h.0, Some(&ov));
                let _ = GetOverlappedResult(h.0, &ov, &mut got, true);
                continue;
            }
        }
        if let Some(r) = super::parse_report(pad.model, pad.connection, &buf[..got as usize]) {
            seen(r);
        }
    }
}

/// Reads every PlayStation controller on a thread of its own, looking for
/// new ones every couple of seconds, and keeps what each sent last in
/// `latest` until `stop` is set. A controller that goes away is dropped from
/// it, so none of its buttons stay held.
pub fn watch(stop: Arc<AtomicBool>, latest: Arc<Mutex<HashMap<String, Reading>>>) {
    let following: Arc<Mutex<Vec<String>>> = Arc::default();
    std::thread::spawn(move || {
        while !stop.load(Ordering::Acquire) {
            for pad in pads() {
                let key = String::from_utf16_lossy(&pad.path);
                {
                    let mut f = following.lock().unwrap_or_else(|e| e.into_inner());
                    if f.contains(&key) {
                        continue;
                    }
                    f.push(key.clone());
                }
                let (stop, latest, following) = (stop.clone(), latest.clone(), following.clone());
                std::thread::spawn(move || {
                    follow(&pad, &stop, |r| {
                        latest.lock().unwrap_or_else(|e| e.into_inner()).insert(key.clone(), r);
                    });
                    latest.lock().unwrap_or_else(|e| e.into_inner()).remove(&key);
                    following.lock().unwrap_or_else(|e| e.into_inner()).retain(|k| *k != key);
                });
            }
            for _ in 0..20 {
                if stop.load(Ordering::Acquire) {
                    return;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        }
    });
}

pub fn controllers() -> Vec<Controller> {
    pads()
        .into_iter()
        .map(|pad| {
            let mut battery = None;
            let readable = read(&pad, Duration::from_millis(400), |r| {
                battery = r.battery;
                battery.is_some()
            })
            .is_ok();
            Controller {
                model: pad.model,
                connection: pad.connection,
                battery,
                readable,
                note: if battery.is_none() { battery_note(readable, pad.connection) } else { None },
            }
        })
        .collect()
}

pub fn stick_test(index: usize) -> Result<StickTest, String> {
    let pads = pads();
    let pad = pads.get(index).ok_or("That controller isn't connected any more.")?;
    let mut readings = Vec::new();
    read(pad, Duration::from_secs_f32(TEST_SECONDS), |r| {
        readings.push(r);
        false
    })?;
    Ok(analyze_sticks(pad.model, &readings))
}

// ---------------------------------------------------------------- PS Remote Play

/// PS Remote Play's entry in Windows' installed apps, and its program.
pub fn remote_play_app() -> Option<(RemotePlayApp, Option<PathBuf>)> {
    const PATH: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall";
    let sources = [
        (RegKey::predef(HKEY_LOCAL_MACHINE), KEY_WOW64_32KEY),
        (RegKey::predef(HKEY_LOCAL_MACHINE), KEY_WOW64_64KEY),
        (RegKey::predef(HKEY_CURRENT_USER), 0),
    ];
    for (root, view) in sources {
        let Ok(list) = root.open_subkey_with_flags(PATH, KEY_READ | view) else { continue };
        for name in list.enum_keys().flatten() {
            let Ok(k) = list.open_subkey_with_flags(&name, KEY_READ | view) else { continue };
            let s = |v: &str| k.get_value::<String, _>(v).ok().map(|x| x.trim().trim_matches('"').to_string()).filter(|x| !x.is_empty());
            if s("DisplayName").as_deref() != Some("PS Remote Play") {
                continue;
            }
            let exe = program(s("InstallLocation"), s("DisplayIcon"));
            return Some((RemotePlayApp { version: s("DisplayVersion") }, exe));
        }
    }
    None
}

/// The app's program: in its install folder, or the one its icon comes from.
fn program(folder: Option<String>, icon: Option<String>) -> Option<PathBuf> {
    if let Some(dir) = folder.map(PathBuf::from) {
        let exe = dir.join("RemotePlay.exe");
        if exe.is_file() {
            return Some(exe);
        }
        if let Ok(list) = std::fs::read_dir(&dir) {
            for e in list.flatten() {
                let n = e.file_name().to_string_lossy().to_lowercase();
                if n.ends_with(".exe") && n.contains("remoteplay") {
                    return Some(e.path());
                }
            }
        }
    }
    let icon = icon?;
    let exe = PathBuf::from(icon.split(',').next()?.trim());
    (exe.extension().is_some_and(|x| x.eq_ignore_ascii_case("exe")) && exe.is_file()).then_some(exe)
}

pub fn open_remote_play() -> Result<(), String> {
    let (_, exe) = remote_play_app().ok_or("PS Remote Play isn't installed.")?;
    let exe = exe.ok_or("Kakusei couldn't find PS Remote Play's program. Open it from the Start menu.")?;
    std::process::Command::new(&exe)
        .current_dir(exe.parent().unwrap_or(&exe))
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Couldn't open PS Remote Play: {e}"))
}
