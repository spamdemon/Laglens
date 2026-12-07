//! Windows side of the admin tools. Everything here only reads.

use std::io::Read;
use std::os::windows::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Deserialize;
use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_32KEY, KEY_WOW64_64KEY};
use winreg::RegKey;

use super::*;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn base64(data: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

/// Runs a read-only Windows PowerShell script (no window) and returns stdout.
fn powershell(script: &str, timeout: Duration) -> Result<String, String> {
    let full = format!("[Console]::OutputEncoding=[Text.Encoding]::UTF8\n$ProgressPreference='SilentlyContinue'\n{script}");
    let utf16: Vec<u8> = full.encode_utf16().flat_map(|u| u.to_le_bytes()).collect();
    let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    let mut child = Command::new(format!(r"{root}\System32\WindowsPowerShell\v1.0\powershell.exe"))
        .args(["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand"])
        .arg(base64(&utf16))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("Couldn't start PowerShell: {e}"))?;
    let mut stdout = child.stdout.take().ok_or("No output from PowerShell.")?;
    let reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stdout.read_to_end(&mut buf);
        buf
    });
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if started.elapsed() > timeout => {
                let _ = child.kill();
                return Err("Windows took too long to answer.".into());
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(50)),
            Err(e) => return Err(format!("PowerShell failed: {e}")),
        }
    }
    let bytes = reader.join().unwrap_or_default();
    Ok(String::from_utf8_lossy(&bytes).trim_start_matches('\u{feff}').trim().to_string())
}

/// ConvertTo-Json gives an object for one item and nothing for none.
fn json_list<T: for<'de> Deserialize<'de>>(text: &str) -> Vec<T> {
    let text = text.trim();
    if text.is_empty() {
        return vec![];
    }
    if text.starts_with('[') {
        serde_json::from_str(text).unwrap_or_default()
    } else {
        serde_json::from_str::<T>(text).map(|t| vec![t]).unwrap_or_default()
    }
}

pub fn events(days: u32) -> Result<Vec<RawEvent>, String> {
    let script = format!(
        r#"$ErrorActionPreference='SilentlyContinue'
$since=(Get-Date).AddDays(-{days})
$epoch=[datetime]'1970-01-01'
$ev=@()
$ev+=Get-WinEvent -FilterHashtable @{{LogName='System';Level=1,2;StartTime=$since}} -MaxEvents 500
$ev+=Get-WinEvent -FilterHashtable @{{LogName='Application';Level=1,2;StartTime=$since}} -MaxEvents 500
@($ev | Where-Object {{ $_ }} | ForEach-Object {{
  $m = if ($_.Message) {{ ($_.Message -split "`n")[0..1] -join "`n" }} else {{ $null }}
  [pscustomobject]@{{ log=$_.LogName; source=$_.ProviderName; id=[int]$_.Id; level=[int]$_.Level; time=[int64]($_.TimeCreated.ToUniversalTime()-$epoch).TotalSeconds; msg=$m }}
}}) | ConvertTo-Json -Compress -Depth 2"#
    );
    let out = powershell(&script, Duration::from_secs(60))?;
    Ok(json_list(&out))
}

pub fn installed_apps() -> Vec<InstalledApp> {
    const PATH: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall";
    let mut out: Vec<InstalledApp> = Vec::new();
    let sources = [
        (RegKey::predef(HKEY_LOCAL_MACHINE), KEY_WOW64_64KEY, true),
        (RegKey::predef(HKEY_LOCAL_MACHINE), KEY_WOW64_32KEY, true),
        (RegKey::predef(HKEY_CURRENT_USER), 0, false),
    ];
    for (root, view, all_users) in sources {
        let Ok(list) = root.open_subkey_with_flags(PATH, KEY_READ | view) else { continue };
        for name in list.enum_keys().flatten() {
            let Ok(k) = list.open_subkey_with_flags(&name, KEY_READ | view) else { continue };
            let s = |v: &str| k.get_value::<String, _>(v).ok().map(|x| x.trim().to_string()).filter(|x| !x.is_empty());
            let n = |v: &str| k.get_value::<u32, _>(v).ok();
            let Some(display) = s("DisplayName") else { continue };
            if n("SystemComponent") == Some(1) || s("ParentKeyName").is_some() {
                continue;
            }
            if matches!(s("ReleaseType").as_deref(), Some("Update" | "Hotfix" | "Security Update")) {
                continue;
            }
            let version = s("DisplayVersion");
            if out.iter().any(|a| a.name == display && a.version == version) {
                continue;
            }
            out.push(InstalledApp {
                name: display,
                publisher: s("Publisher"),
                version,
                installed: s("InstallDate").and_then(|d| install_date(&d)),
                size_bytes: n("EstimatedSize").filter(|kb| *kb > 0).map(|kb| kb as u64 * 1024),
                all_users,
            });
        }
    }
    out.sort_by_key(|a| a.name.to_lowercase());
    out
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct RawSecurity {
    defender: Option<Defender>,
    #[serde(default)]
    antivirus_products: serde_json::Value,
    #[serde(default)]
    firewall: serde_json::Value,
    last_update_days_ago: Option<u32>,
    last_update_id: Option<String>,
    #[serde(default)]
    users: serde_json::Value,
    #[serde(default)]
    admins: serde_json::Value,
    #[serde(default)]
    listening: serde_json::Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawUser {
    name: String,
    enabled: bool,
    last_logon_days_ago: Option<u32>,
}

fn list_of<T: for<'de> Deserialize<'de>>(v: serde_json::Value) -> Vec<T> {
    match v {
        serde_json::Value::Array(_) => serde_json::from_value(v).unwrap_or_default(),
        serde_json::Value::Null => vec![],
        one => serde_json::from_value::<T>(one).map(|t| vec![t]).unwrap_or_default(),
    }
}

const SECURITY_SCRIPT: &str = r#"$ErrorActionPreference='SilentlyContinue'
$o=[ordered]@{}
$mp=Get-MpComputerStatus
if ($mp) { $o.defender=[ordered]@{ antivirus=[bool]$mp.AntivirusEnabled; realtime=[bool]$mp.RealTimeProtectionEnabled; signatureAgeDays=[int]$mp.AntivirusSignatureAge; tamper=[bool]$mp.IsTamperProtected } }
$o.antivirusProducts=@(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntivirusProduct | ForEach-Object { $_.displayName })
$o.firewall=@(Get-NetFirewallProfile | ForEach-Object { [ordered]@{ profile=[string]$_.Name; enabled=[bool]($_.Enabled -eq 1 -or $_.Enabled -eq $true) } })
$hf=Get-HotFix | Where-Object { $_.InstalledOn } | Sort-Object InstalledOn -Descending | Select-Object -First 1
if ($hf) { $o.lastUpdateDaysAgo=[int]((Get-Date)-$hf.InstalledOn).TotalDays; $o.lastUpdateId=[string]$hf.HotFixID }
$o.users=@(Get-LocalUser | ForEach-Object { [ordered]@{ name=[string]$_.Name; enabled=[bool]$_.Enabled; lastLogonDaysAgo=$(if ($_.LastLogon) { [int]((Get-Date)-$_.LastLogon).TotalDays } else { $null }) } })
try { $o.admins=@(Get-LocalGroupMember -SID 'S-1-5-32-544' -ErrorAction Stop | ForEach-Object { ([string]$_.Name -split '\\')[-1] }) }
catch { $o.admins=@(([ADSI]'WinNT://./Administrators,group').psbase.Invoke('Members') | ForEach-Object { $_.GetType().InvokeMember('Name','GetProperty',$null,$_,$null) }) }
$p=@{}; Get-Process | ForEach-Object { $p[[int]$_.Id]=$_.ProcessName }
$o.listening=@(Get-NetTCPConnection -State Listen | ForEach-Object { [ordered]@{ port=[int]$_.LocalPort; address=[string]$_.LocalAddress; process=$p[[int]$_.OwningProcess] } })
$o | ConvertTo-Json -Compress -Depth 4"#;

pub fn security() -> Result<SecurityReport, String> {
    let out = powershell(SECURITY_SCRIPT, Duration::from_secs(60))?;
    let raw: RawSecurity = serde_json::from_str(&out).map_err(|_| "Windows didn't return the security details.".to_string())?;
    let admins: Vec<String> = list_of::<String>(raw.admins).into_iter().map(|a| a.to_lowercase()).collect();
    let accounts = list_of::<RawUser>(raw.users)
        .into_iter()
        .map(|u| LocalAccount {
            admin: admins.contains(&u.name.to_lowercase()),
            name: u.name,
            enabled: u.enabled,
            last_logon_days_ago: u.last_logon_days_ago,
        })
        .collect();
    let uac = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey_with_flags(r"SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System", KEY_READ | KEY_WOW64_64KEY)
        .ok()
        .and_then(|k| k.get_value::<u32, _>("EnableLUA").ok())
        .map(|v| v != 0);
    Ok(SecurityReport {
        defender: raw.defender,
        antivirus_products: list_of(raw.antivirus_products),
        firewall: list_of(raw.firewall),
        last_update_days_ago: raw.last_update_days_ago,
        last_update_id: raw.last_update_id,
        uac_enabled: uac,
        accounts,
        open_ports: classify_ports(&list_of::<RawListen>(raw.listening)),
        notes: vec![],
    })
}

pub fn fill_overview(o: &mut Overview) {
    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    if let Ok(k) = hklm.open_subkey_with_flags(r"SOFTWARE\Microsoft\Windows NT\CurrentVersion", KEY_READ | KEY_WOW64_64KEY) {
        let s = |v: &str| k.get_value::<String, _>(v).ok().filter(|x| !x.trim().is_empty());
        let build: Option<u32> = s("CurrentBuildNumber").and_then(|b| b.parse().ok());
        let mut name = s("ProductName").unwrap_or_else(|| "Windows".into());
        // Windows 11 still says "Windows 10" here; the build number tells them apart.
        if build.is_some_and(|b| b >= 22000) {
            name = name.replacen("Windows 10", "Windows 11", 1);
        }
        o.windows = Some(match s("DisplayVersion") {
            Some(v) => format!("{name} {v}"),
            None => name,
        });
        let ubr = k.get_value::<u32, _>("UBR").ok();
        o.build = build.map(|b| match ubr {
            Some(u) => format!("{b}.{u}"),
            None => b.to_string(),
        });
        o.installed_unix = k.get_value::<u32, _>("InstallDate").ok().map(i64::from);
    }
    if let Ok(k) = hklm.open_subkey_with_flags(r"HARDWARE\DESCRIPTION\System\BIOS", KEY_READ) {
        let s = |v: &str| {
            k.get_value::<String, _>(v)
                .ok()
                .map(|x| x.trim().to_string())
                .filter(|x| !x.is_empty() && !x.eq_ignore_ascii_case("To Be Filled By O.E.M.") && !x.eq_ignore_ascii_case("System Product Name"))
        };
        o.maker = s("SystemManufacturer");
        o.model = s("SystemProductName");
        o.bios = match (s("BIOSVersion"), s("BIOSReleaseDate")) {
            (Some(v), Some(d)) => Some(format!("{v} ({d})")),
            (v, _) => v,
        };
    }
    o.is_admin = crate::family::windows::account_is_admin();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_matches_known_values() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo"), "Zm9v");
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn reads_this_pc() {
        let apps = installed_apps();
        assert!(apps.iter().all(|a| !a.name.is_empty()));
        let mut o = Overview::default();
        fill_overview(&mut o);
        assert!(o.windows.as_deref().unwrap_or("").contains("Windows"));
    }
}
