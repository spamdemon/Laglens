//! Windows side of Family controls: reading policies and the hosts file
//! (anyone can), and applying a plan through one administrator-approved
//! PowerShell run (only an administrator can).

use std::ffi::c_void;
use std::path::PathBuf;

use sha2::{Digest, Sha256};
use windows::core::{w, HSTRING, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Security::{
    GetTokenInformation, TokenElevationType, TokenElevationTypeFull, TokenElevationTypeLimited, TOKEN_ELEVATION_TYPE,
    TOKEN_QUERY,
};
use windows::Win32::System::Threading::{GetCurrentProcess, GetExitCodeProcess, OpenProcessToken, WaitForSingleObject};
use windows::Win32::UI::Shell::{IsUserAnAdmin, ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;
use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY, REG_DWORD};
use winreg::RegKey;

use super::{helper_script, loader_command, Plan, RegData, Target};

const ERROR_CANCELLED: i32 = 1223;

fn hosts_path() -> PathBuf {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    PathBuf::from(root).join(r"System32\drivers\etc\hosts")
}

pub(crate) fn read_hosts() -> Option<String> {
    std::fs::read(hosts_path()).ok().map(|b| String::from_utf8_lossy(&b).into_owned())
}

/// A policy value as it is now (None = not set).
pub(crate) fn read(t: &Target) -> Option<RegData> {
    let key = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey_with_flags(&t.key, KEY_READ | KEY_WOW64_64KEY)
        .ok()?;
    match &t.name {
        Some(name) => {
            let v = key.get_raw_value(name).ok()?;
            if v.vtype == REG_DWORD && v.bytes.len() >= 4 {
                Some(RegData::Dword(u32::from_le_bytes([v.bytes[0], v.bytes[1], v.bytes[2], v.bytes[3]])))
            } else {
                key.get_value::<String, _>(name).ok().map(RegData::Sz)
            }
        }
        None => {
            // List policies are values named 1, 2, 3...
            let mut items: Vec<(u32, String)> = key
                .enum_values()
                .flatten()
                .filter_map(|(n, _)| Some((n.parse::<u32>().ok()?, key.get_value::<String, _>(&n).ok()?)))
                .collect();
            items.sort_by_key(|(i, _)| *i);
            Some(RegData::List(items.into_iter().map(|(_, s)| s).collect()))
        }
    }
}

/// Whether the account Kakusei runs in is a Windows administrator.
pub(crate) fn account_is_admin() -> Option<bool> {
    // SAFETY: the token handle is checked and closed; the out-buffer is sized.
    unsafe {
        let mut token = HANDLE::default();
        OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).ok()?;
        let mut kind = TOKEN_ELEVATION_TYPE::default();
        let mut len = 0u32;
        let r = GetTokenInformation(
            token,
            TokenElevationType,
            Some(&mut kind as *mut _ as *mut c_void),
            std::mem::size_of::<TOKEN_ELEVATION_TYPE>() as u32,
            &mut len,
        );
        let _ = CloseHandle(token);
        r.ok()?;
        Some(kind == TokenElevationTypeFull || kind == TokenElevationTypeLimited || IsUserAnAdmin().as_bool())
    }
}

fn exists(base: Option<PathBuf>, rel: &str) -> bool {
    base.map(|b| b.join(rel).exists()).unwrap_or(false)
}

pub(crate) fn firefox_installed() -> bool {
    let pf = std::env::var_os("ProgramFiles").map(PathBuf::from);
    let pf86 = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from);
    exists(pf, r"Mozilla Firefox\firefox.exe") || exists(pf86, r"Mozilla Firefox\firefox.exe")
}

/// Browsers Kakusei can't set rules for. Blocked sites still reach them
/// through the hosts file, but their private modes stay available.
pub(crate) fn unmanaged_browsers() -> Vec<String> {
    let local = dirs::data_local_dir();
    let home = dirs::home_dir();
    let pf = std::env::var_os("ProgramFiles").map(PathBuf::from);
    let checks: [(&str, Option<PathBuf>, &str); 7] = [
        ("Opera", local.clone(), r"Programs\Opera\opera.exe"),
        ("Opera GX", local.clone(), r"Programs\Opera GX\opera.exe"),
        ("Vivaldi", local.clone(), r"Vivaldi\Application\vivaldi.exe"),
        ("Yandex", local.clone(), r"Yandex\YandexBrowser\Application\browser.exe"),
        ("Tor Browser", home.clone(), r"Desktop\Tor Browser\Browser\firefox.exe"),
        ("Tor Browser", home, r"OneDrive\Desktop\Tor Browser\Browser\firefox.exe"),
        ("Opera", pf, r"Opera\opera.exe"),
    ];
    let mut out: Vec<String> = Vec::new();
    for (name, base, rel) in checks {
        if exists(base, rel) && !out.iter().any(|n| n == name) {
            out.push(name.to_string());
        }
    }
    out
}

/// Writes the plan into a script, asks Windows for administrator approval, and
/// runs it with Windows PowerShell. Returns once it's done.
pub(crate) fn apply_elevated(plan: &Plan) -> Result<(), String> {
    let dir = std::env::temp_dir();
    let id = uuid::Uuid::new_v4();
    let script_path = dir.join(format!("kakusei-family-{id}.ps1"));
    let result_path = dir.join(format!("kakusei-family-{id}.txt"));
    let json = serde_json::to_string(plan).map_err(|e| e.to_string())?;
    // Compact JSON has no raw line breaks, so it can't end the script's here-string early.
    if json.contains(['\n', '\r']) {
        return Err("Couldn't prepare the change. Nothing was changed.".into());
    }
    let script = helper_script(&json, &result_path.display().to_string());
    std::fs::write(&script_path, script.as_bytes()).map_err(|e| format!("Couldn't prepare the change: {e}"))?;
    let hash = hex(&Sha256::digest(script.as_bytes()));
    let outcome = run_as_admin(&loader_command(&script_path.display().to_string(), &hash));
    let result = std::fs::read_to_string(&result_path).ok();
    let _ = std::fs::remove_file(&script_path);
    let _ = std::fs::remove_file(&result_path);
    let code = outcome?;
    match result.as_deref().map(str::trim) {
        Some("ok") => Ok(()),
        Some(msg) if !msg.is_empty() => Err(format!("Windows couldn't apply Family controls: {msg}")),
        _ if code == 3 => Err("The change was tampered with before Windows ran it, so nothing was changed.".into()),
        _ => Err(format!("Windows couldn't apply Family controls (code {code}). Nothing was changed.")),
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02X}")).collect()
}

/// Runs Windows PowerShell with an administrator approval prompt and waits for it.
fn run_as_admin(command: &str) -> Result<u32, String> {
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    let exe = HSTRING::from(format!(r"{root}\System32\WindowsPowerShell\v1.0\powershell.exe"));
    let params = HSTRING::from(format!("-NoProfile -NonInteractive -ExecutionPolicy Bypass -Command {command}"));
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
        lpVerb: w!("runas"),
        lpFile: PCWSTR(exe.as_ptr()),
        lpParameters: PCWSTR(params.as_ptr()),
        nShow: SW_HIDE.0,
        ..Default::default()
    };
    // SAFETY: strings outlive the call; the returned process handle is closed.
    unsafe {
        if let Err(e) = ShellExecuteExW(&mut info) {
            return Err(if e.code().0 & 0xFFFF == ERROR_CANCELLED {
                "Cancelled. A Windows administrator has to approve changes to Family controls.".into()
            } else {
                format!("Windows couldn't ask for administrator approval: {e}")
            });
        }
        if info.hProcess.is_invalid() {
            return Err("Windows didn't start the change.".into());
        }
        WaitForSingleObject(info.hProcess, 120_000);
        let mut code = 0u32;
        let _ = GetExitCodeProcess(info.hProcess, &mut code);
        let _ = CloseHandle(info.hProcess);
        Ok(code)
    }
}
