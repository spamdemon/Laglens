//! Windows implementations. Writes are HKCU-only; no admin rights needed.

use std::path::{Path, PathBuf};

use windows::core::{s, w, GUID, PCWSTR};
use windows::Win32::Graphics::Gdi::{
    ChangeDisplaySettingsExW, EnumDisplaySettingsW, CDS_TEST, CDS_UPDATEREGISTRY, DEVMODEW,
    DISP_CHANGE_SUCCESSFUL, DM_DISPLAYFREQUENCY, DM_PELSHEIGHT, DM_PELSWIDTH,
    ENUM_CURRENT_SETTINGS, ENUM_DISPLAY_SETTINGS_MODE,
};
use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
use windows::Win32::System::Power::PowerSetActiveScheme;
use windows::Win32::UI::Shell::{
    SHEmptyRecycleBinW, SHQueryRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI,
    SHERB_NOSOUND, SHQUERYRBINFO,
};
use winreg::enums::*;
use winreg::{RegKey, RegValue};

use super::{DisplayMode, RawRegValue, StartupApproval, SystemSetting};
use crate::snapshot::StartupItem;

const POWER_SCHEMES_KEY: &str = r"SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes";
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_KEY_WOW64: &str = r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";
const STARTUP_APPROVED: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved";

// ---------------------------------------------------------------- registry

fn reg_type(v: u32) -> Option<RegType> {
    Some(match v {
        0 => REG_NONE,
        1 => REG_SZ,
        2 => REG_EXPAND_SZ,
        3 => REG_BINARY,
        4 => REG_DWORD,
        7 => REG_MULTI_SZ,
        11 => REG_QWORD,
        _ => return None,
    })
}

pub fn hkcu_read(path: &str, name: &str) -> Option<RawRegValue> {
    let key = RegKey::predef(HKEY_CURRENT_USER).open_subkey(path).ok()?;
    let v = key.get_raw_value(name).ok()?;
    Some(RawRegValue { vtype: v.vtype as u32, bytes: v.bytes })
}

pub fn hkcu_write(path: &str, name: &str, value: &RawRegValue) -> Result<(), String> {
    let vtype = reg_type(value.vtype).ok_or("Unsupported registry value type")?;
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER)
        .create_subkey(path)
        .map_err(|e| format!("Couldn't open HKCU\\{path}: {e}"))?;
    key.set_raw_value(name, &RegValue { bytes: value.bytes.clone(), vtype })
        .map_err(|e| format!("Couldn't write {name}: {e}"))
}

pub fn hkcu_delete(path: &str, name: &str) -> Result<(), String> {
    let Ok(key) = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(path, KEY_SET_VALUE)
    else {
        return Ok(()); // key gone: value already absent
    };
    match key.delete_value(name) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Couldn't remove {name}: {e}")),
    }
}

// ---------------------------------------------------------------- power

fn parse_guid(s: &str) -> Result<GUID, String> {
    GUID::try_from(s.trim().trim_start_matches('{').trim_end_matches('}')).map_err(|_| format!("Invalid GUID {s}"))
}

fn guid_string(g: &GUID) -> String {
    format!("{g:?}").to_ascii_lowercase()
}

pub fn active_power_scheme() -> Option<String> {
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(POWER_SCHEMES_KEY)
        .ok()?
        .get_value::<String, _>("ActivePowerScheme")
        .ok()
}

pub fn set_power_scheme(guid: &str) -> Result<(), String> {
    let g = parse_guid(guid)?;
    // SAFETY: g is a valid GUID that outlives the call.
    let err = unsafe { PowerSetActiveScheme(None, Some(&g)) };
    if err.0 == 0 {
        Ok(())
    } else {
        Err(format!("Windows refused to change the power plan (error {}).", err.0))
    }
}

// The "power mode" slider API is exported by powrprof.dll but not in the
// SDK headers, so it is looked up at runtime. Missing = older Windows.
type GetOverlayFn = unsafe extern "system" fn(*mut GUID) -> u32;
type SetOverlayFn = unsafe extern "system" fn(GUID) -> u32;

fn powrprof_proc(name: windows::core::PCSTR) -> Result<unsafe extern "system" fn() -> isize, String> {
    // SAFETY: loading a system DLL by name; the handle is intentionally kept.
    let lib = unsafe { LoadLibraryW(w!("powrprof.dll")) }
        .map_err(|e| format!("Couldn't load power settings library: {e}"))?;
    // SAFETY: lib is a valid module handle; name is a static C string.
    unsafe { GetProcAddress(lib, name) }
        .ok_or_else(|| "This version of Windows doesn't have power modes.".to_string())
}

pub fn effective_power_mode() -> Result<String, String> {
    let f = powrprof_proc(s!("PowerGetEffectiveOverlayScheme"))?;
    // SAFETY: signature matches powrprof's PowerGetEffectiveOverlayScheme(GUID*).
    let get: GetOverlayFn = unsafe { std::mem::transmute(f) };
    let mut g = GUID::zeroed();
    // SAFETY: g is a valid out-parameter.
    let err = unsafe { get(&mut g) };
    if err == 0 {
        Ok(guid_string(&g))
    } else {
        Err(format!("Couldn't read the power mode (error {err})."))
    }
}

pub fn set_power_mode(guid: &str) -> Result<(), String> {
    let g = parse_guid(guid)?;
    let f = powrprof_proc(s!("PowerSetActiveOverlayScheme"))?;
    // SAFETY: signature matches powrprof's PowerSetActiveOverlayScheme(GUID).
    let set: SetOverlayFn = unsafe { std::mem::transmute(f) };
    // SAFETY: plain value argument.
    let err = unsafe { set(g) };
    if err == 0 {
        Ok(())
    } else {
        Err(format!("Windows refused to change the power mode (error {err})."))
    }
}

// ---------------------------------------------------------------- display

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn devmode() -> DEVMODEW {
    DEVMODEW { dmSize: std::mem::size_of::<DEVMODEW>() as u16, ..Default::default() }
}

pub fn current_display_mode(device: &str) -> Option<DisplayMode> {
    let name = wide(device);
    let mut dm = devmode();
    // SAFETY: name is NUL-terminated and outlives the call; dm is sized.
    unsafe { EnumDisplaySettingsW(PCWSTR(name.as_ptr()), ENUM_CURRENT_SETTINGS, &mut dm) }
        .as_bool()
        .then_some(DisplayMode { width: dm.dmPelsWidth, height: dm.dmPelsHeight, hz: dm.dmDisplayFrequency })
}

pub fn supported_refresh_rates(device: &str, width: u32, height: u32) -> Vec<u32> {
    let name = wide(device);
    let mut rates = Vec::new();
    for i in 0u32.. {
        let mut dm = devmode();
        // SAFETY: as above.
        let ok = unsafe {
            EnumDisplaySettingsW(PCWSTR(name.as_ptr()), ENUM_DISPLAY_SETTINGS_MODE(i), &mut dm)
        };
        if !ok.as_bool() {
            break;
        }
        if dm.dmPelsWidth == width && dm.dmPelsHeight == height && !rates.contains(&dm.dmDisplayFrequency) {
            rates.push(dm.dmDisplayFrequency);
        }
    }
    rates.sort_unstable();
    rates
}

pub fn set_display_mode(device: &str, mode: DisplayMode) -> Result<(), String> {
    let name = wide(device);
    let mut dm = devmode();
    dm.dmPelsWidth = mode.width;
    dm.dmPelsHeight = mode.height;
    dm.dmDisplayFrequency = mode.hz;
    dm.dmFields = DM_PELSWIDTH | DM_PELSHEIGHT | DM_DISPLAYFREQUENCY;

    // Ask the driver first; only apply if it says the mode will work.
    // SAFETY: name/dm are valid for the duration of each call.
    let test = unsafe { ChangeDisplaySettingsExW(PCWSTR(name.as_ptr()), Some(&dm), None, CDS_TEST, None) };
    if test != DISP_CHANGE_SUCCESSFUL {
        return Err(format!("Your graphics driver says {} Hz won't work on this display.", mode.hz));
    }
    // SAFETY: as above.
    let r = unsafe {
        ChangeDisplaySettingsExW(PCWSTR(name.as_ptr()), Some(&dm), None, CDS_UPDATEREGISTRY, None)
    };
    if r == DISP_CHANGE_SUCCESSFUL {
        Ok(())
    } else {
        Err(format!("Windows couldn't switch to {} Hz (code {}).", mode.hz, r.0))
    }
}

// ---------------------------------------------------------------- startup

/// An odd first byte in StartupApproved means the user disabled the entry.
fn approved_enabled(root: &RegKey, approved_subkey: &str, name: &str) -> bool {
    root.open_subkey(format!(r"{STARTUP_APPROVED}\{approved_subkey}"))
        .ok()
        .and_then(|k| k.get_raw_value(name).ok())
        .and_then(|v| v.bytes.first().copied())
        .map(|b| b & 1 == 0)
        .unwrap_or(true)
}

fn make_item(
    id: String,
    name: String,
    command: String,
    source: &str,
    enabled: bool,
    approval: Option<StartupApproval>,
) -> (StartupItem, Option<StartupApproval>) {
    let (advice, reason) = crate::fixes::startup_advice(&name, &command);
    (
        StartupItem {
            id,
            name,
            command,
            source: source.to_string(),
            enabled,
            can_toggle: approval.is_some(),
            advice,
            advice_reason: reason.to_string(),
        },
        approval,
    )
}

/// Every Run-key and Startup-folder entry. Only per-user ones come with an
/// approval location, because machine-wide ones need admin to switch off.
pub fn startup_entries() -> Vec<(StartupItem, Option<StartupApproval>)> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let mut items = Vec::new();

    let sources: [(&RegKey, &str, &str, &str, &str, bool); 3] = [
        (&hkcu, RUN_KEY, "Run", "Registry (this user)", "hkcu-run", true),
        (&hklm, RUN_KEY, "Run", "Registry (all users)", "hklm-run", false),
        (&hklm, RUN_KEY_WOW64, "Run32", "Registry (all users, 32-bit)", "hklm-run32", false),
    ];
    for (root, path, approved, label, prefix, per_user) in sources {
        let Ok(key) = root.open_subkey(path) else { continue };
        for (name, value) in key.enum_values().flatten() {
            if name.is_empty() {
                continue;
            }
            let approval = per_user.then(|| StartupApproval {
                hkcu_path: format!(r"{STARTUP_APPROVED}\{approved}"),
                value_name: name.clone(),
            });
            items.push(make_item(
                format!("{prefix}:{name}"),
                name.clone(),
                value.to_string().trim_matches('"').to_string(),
                label,
                approved_enabled(root, approved, &name),
                approval,
            ));
        }
    }

    let folders: [(Option<PathBuf>, &RegKey, &str, &str, bool); 2] = [
        (
            std::env::var_os("APPDATA")
                .map(|p| PathBuf::from(p).join(r"Microsoft\Windows\Start Menu\Programs\Startup")),
            &hkcu,
            "Startup folder (this user)",
            "user-folder",
            true,
        ),
        (
            std::env::var_os("ProgramData")
                .map(|p| PathBuf::from(p).join(r"Microsoft\Windows\Start Menu\Programs\StartUp")),
            &hklm,
            "Startup folder (all users)",
            "common-folder",
            false,
        ),
    ];
    for (dir, root, label, prefix, per_user) in folders {
        let Some(dir) = dir else { continue };
        let Ok(entries) = std::fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let file_name = entry.file_name().to_string_lossy().to_string();
            if file_name.eq_ignore_ascii_case("desktop.ini") {
                continue;
            }
            let path = entry.path();
            let approval = per_user.then(|| StartupApproval {
                hkcu_path: format!(r"{STARTUP_APPROVED}\StartupFolder"),
                value_name: file_name.clone(),
            });
            items.push(make_item(
                format!("{prefix}:{file_name}"),
                path.file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| file_name.clone()),
                path.to_string_lossy().to_string(),
                label,
                approved_enabled(root, "StartupFolder", &file_name),
                approval,
            ));
        }
    }
    items
}

// ---------------------------------------------------------------- recycle bin

pub fn recycle_bin_usage() -> Option<(u64, u64)> {
    let mut info = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    // SAFETY: null root = all drives; info is a sized out-parameter.
    unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) }.ok()?;
    Some((info.i64Size.max(0) as u64, info.i64NumItems.max(0) as u64))
}

pub fn empty_recycle_bin() -> Result<(), String> {
    // SAFETY: no window, all drives, no confirmation UI (the app already asked).
    unsafe {
        SHEmptyRecycleBinW(None, PCWSTR::null(), SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND)
    }
    .map_err(|e| format!("Couldn't empty the Recycle Bin: {e}"))
}

// ---------------------------------------------------------------- system settings

pub fn get_system_setting(s: SystemSetting) -> Option<Vec<i32>> {
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPI_GETCLIENTAREAANIMATION, SPI_GETMOUSE, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
    };
    let none = SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0);
    match s {
        SystemSetting::MouseAcceleration => {
            let mut v = [0i32; 3];
            // SAFETY: SPI_GETMOUSE fills an array of three ints.
            unsafe { SystemParametersInfoW(SPI_GETMOUSE, 0, Some(v.as_mut_ptr().cast()), none) }.ok()?;
            Some(v.to_vec())
        }
        SystemSetting::Animations => {
            let mut on = windows::core::BOOL(0);
            // SAFETY: SPI_GETCLIENTAREAANIMATION fills one BOOL.
            unsafe { SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, Some((&mut on as *mut windows::core::BOOL).cast()), none) }
                .ok()?;
            Some(vec![on.0])
        }
        SystemSetting::KeyShortcuts => {
            let mut out = Vec::with_capacity(3);
            for k in ACCESS_KEYS {
                out.push(k.get()?[1] as i32);
            }
            Some(out)
        }
    }
}

/// Sticky Keys, Filter Keys and Toggle Keys: each a struct that starts with
/// its size and its flags (Filter Keys has four timing fields after them,
/// which are read and written back unchanged).
#[derive(Clone, Copy)]
struct AccessKeys {
    get: u32,
    set: u32,
    /// The struct's size in u32s.
    words: usize,
}

const ACCESS_KEYS: [AccessKeys; 3] = [
    AccessKeys { get: 0x003A, set: 0x003B, words: 2 }, // SPI_GET/SETSTICKYKEYS, STICKYKEYS
    AccessKeys { get: 0x0032, set: 0x0033, words: 6 }, // SPI_GET/SETFILTERKEYS, FILTERKEYS
    AccessKeys { get: 0x0034, set: 0x0035, words: 2 }, // SPI_GET/SETTOGGLEKEYS, TOGGLEKEYS
];

impl AccessKeys {
    fn get(self) -> Option<[u32; 6]> {
        use windows::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SYSTEM_PARAMETERS_INFO_ACTION, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS};
        let mut v = [0u32; 6];
        v[0] = (self.words * 4) as u32;
        // SAFETY: v holds at least `words` u32s, and cbSize says how many.
        unsafe {
            SystemParametersInfoW(SYSTEM_PARAMETERS_INFO_ACTION(self.get), v[0], Some(v.as_mut_ptr().cast()), SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0))
        }
        .ok()?;
        Some(v)
    }

    fn set_flags(self, flags: u32) -> Result<(), String> {
        use windows::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SYSTEM_PARAMETERS_INFO_ACTION};
        let mut v = self.get().ok_or("Couldn't read the keyboard accessibility settings.")?;
        v[1] = flags;
        // SAFETY: as in get(); only the flags changed.
        unsafe { SystemParametersInfoW(SYSTEM_PARAMETERS_INFO_ACTION(self.set), v[0], Some(v.as_mut_ptr().cast()), SPIF_UPDATEINIFILE | SPIF_SENDCHANGE) }
            .map_err(|e| format!("Windows didn't accept the setting: {e}"))
    }
}

pub fn set_system_setting(s: SystemSetting, value: &[i32]) -> Result<(), String> {
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SPI_SETCLIENTAREAANIMATION, SPI_SETMOUSE,
    };
    let flags = SPIF_UPDATEINIFILE | SPIF_SENDCHANGE;
    let r = match s {
        SystemSetting::MouseAcceleration => {
            let mut v: [i32; 3] = value.try_into().map_err(|_| "Bad mouse setting".to_string())?;
            // SAFETY: SPI_SETMOUSE reads an array of three ints.
            unsafe { SystemParametersInfoW(SPI_SETMOUSE, 0, Some(v.as_mut_ptr().cast()), flags) }
        }
        SystemSetting::Animations => {
            let on = usize::from(value.first().copied().unwrap_or(1) != 0);
            // SAFETY: SPI_SETCLIENTAREAANIMATION takes the BOOL itself as pvParam.
            unsafe { SystemParametersInfoW(SPI_SETCLIENTAREAANIMATION, 0, Some(on as *mut core::ffi::c_void), flags) }
        }
        SystemSetting::KeyShortcuts => {
            if value.len() != 3 {
                return Err("Bad keyboard setting".into());
            }
            for (k, f) in ACCESS_KEYS.iter().zip(value) {
                k.set_flags(*f as u32)?;
            }
            return Ok(());
        }
    };
    r.map_err(|e| format!("Windows didn't accept the setting: {e}"))
}

/// Tells open windows a setting changed (e.g. "ImmersiveColorSet" after the
/// transparency switch), so they update without a sign-out.
pub fn notify_setting_change(area: &str) {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_SETTINGCHANGE};
    let wide: Vec<u16> = area.encode_utf16().chain(std::iter::once(0)).collect();
    // SAFETY: the string outlives the call; a hung window is skipped after 1 s.
    unsafe {
        let _ = SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(wide.as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            1000,
            None,
        );
    }
}

// ---------------------------------------------------------------- apps

/// Asks every visible window of these processes to close, the same as
/// clicking its X, so apps can save first. Doesn't wait.
pub fn close_windows(pids: &[u32]) {
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowThreadProcessId, IsWindowVisible, PostMessageW, WM_CLOSE,
    };
    unsafe extern "system" fn each(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // SAFETY: lparam is the &[u32] passed below, alive for the whole EnumWindows call.
        let pids = unsafe { &*(lparam.0 as *const &[u32]) };
        let mut pid = 0u32;
        // SAFETY: hwnd comes from EnumWindows; pid is a valid out-pointer.
        unsafe {
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            if pids.contains(&pid) && IsWindowVisible(hwnd).as_bool() {
                let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
            }
        }
        BOOL(1)
    }
    let ptr: &[u32] = pids;
    // SAFETY: the callback only reads `ptr` during the call.
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&ptr as *const &[u32] as isize));
    }
}

/// Starts a program on its own (it keeps running after Kakusei closes).
/// Callers check the path first.
pub fn launch_detached(exe: &Path, args: &[&str]) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const DETACHED_PROCESS: u32 = 0x0000_0008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    std::process::Command::new(exe)
        .args(args)
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Couldn't start {}: {e}", exe.display()))
}

// ---------------------------------------------------------------- misc

pub fn steam_root() -> Option<PathBuf> {
    let p: String = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Valve\Steam")
        .ok()?
        .get_value("SteamPath")
        .ok()?;
    Some(PathBuf::from(p.replace('/', "\\")))
}

/// Opens a folder, or opens its parent with the file selected. Never runs it.
pub fn reveal(path: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let meta = std::fs::symlink_metadata(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let mut cmd = std::process::Command::new("explorer.exe");
    if meta.is_dir() {
        cmd.arg(path);
    } else {
        cmd.raw_arg(format!("/select,\"{}\"", path.display()));
    }
    cmd.spawn().map(|_| ()).map_err(|e| format!("Couldn't open Explorer: {e}"))
}
