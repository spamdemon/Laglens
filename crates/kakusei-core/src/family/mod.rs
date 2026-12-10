//! Family controls: a parent sets rules for this PC behind an admin password.
//!
//! How it stays put: the rules are machine-wide browser policies and hosts-file
//! entries, which only a Windows administrator can change. Every change goes
//! through one Windows administrator approval (UAC). On a child's standard
//! account, that's the parent's password, so the child can't undo the rules,
//! even by deleting Kakusei. The Kakusei admin password guards the app itself.
//!
//! Visible by design: browsers say "Managed by your organization", the app
//! shows that Family controls are on and lists every rule to whoever opens it.
//! Nothing is hidden, nothing records keystrokes, screens or messages.
//!
//! Turning it off puts back exactly what was there before (an organization's
//! own policies on a school laptop are kept, not overwritten).

pub mod history;
pub mod policy;
#[cfg(windows)]
pub(crate) mod windows;

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

pub use policy::{RegData, Target};

const MIN_PASSWORD: usize = 6;
const MAX_FAILURES: u32 = 5;
const LOCKOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum YoutubeMode {
    Off,
    Moderate,
    Strict,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FamilySettings {
    pub blocked_sites: Vec<String>,
    pub block_private_browsing: bool,
    pub keep_history: bool,
    pub safe_search: bool,
    pub youtube: YoutubeMode,
    pub block_location: bool,
    pub block_notifications: bool,
    pub block_camera_mic: bool,
    pub block_popups: bool,
    pub block_extensions: bool,
    /// Also block the sites for every other browser and app, through the hosts file.
    pub block_in_all_apps: bool,
    /// Games Kakusei's window can play open only there (not in other
    /// emulators from the Retro page), so only the cheats and mods the admin
    /// added are used. Kakusei's own rule: nothing outside it changes.
    #[serde(default)]
    pub retro_window_only: bool,
}

impl Default for FamilySettings {
    fn default() -> Self {
        FamilySettings {
            blocked_sites: vec![],
            block_private_browsing: true,
            keep_history: true,
            safe_search: true,
            youtube: YoutubeMode::Moderate,
            block_location: true,
            block_notifications: true,
            // Off by default: these break school video calls and existing extensions.
            block_camera_mic: false,
            block_popups: true,
            block_extensions: false,
            block_in_all_apps: true,
            retro_window_only: false,
        }
    }
}

/// A policy value Kakusei set, and what was there before it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Owned {
    pub target: Target,
    pub previous: Option<RegData>,
}

/// Saved in Program Files\Kakusei Family\family.json: only administrators can
/// create or change anything there, so a standard account can't plant a fake one.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FamilyConfig {
    pub version: u32,
    /// Argon2id hash; the password itself is never stored.
    pub password_hash: String,
    pub settings: FamilySettings,
    pub applied: Vec<Owned>,
    pub updated_at_unix: u64,
}

/// One step for the administrator-approved helper. Only these four kinds exist.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "op")]
pub enum Op {
    Set { key: String, name: String, data: RegData },
    Delete { key: String, name: String },
    SetList { key: String, items: Vec<String> },
    DeleteList { key: String },
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub ops: Vec<Op>,
    /// New hosts file content, when it changes.
    pub hosts: Option<String>,
    /// New family.json content; None deletes it (Family controls off).
    pub config: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FamilyStatus {
    /// Family controls need Windows.
    pub supported: bool,
    pub enabled: bool,
    /// Shown to everyone, locked or not: the rules are never secret.
    pub settings: Option<FamilySettings>,
    pub updated_at_unix: Option<u64>,
    /// The Windows account Kakusei runs in can approve admin prompts itself,
    /// so whoever uses it could undo the rules.
    pub account_is_admin: Option<bool>,
    /// Rules were changed or removed outside Kakusei.
    pub problems: Vec<String>,
    /// Browsers Kakusei can't manage (private browsing stays possible there).
    pub unmanaged_browsers: Vec<String>,
    pub firefox_installed: bool,
    pub site_groups: Vec<SiteGroup>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SiteGroup {
    pub name: String,
    pub sites: Vec<String>,
}

// ------------------------------------------------------------------ config

/// Must match the folder the administrator helper writes to (see `helper_script`).
/// Not overridable on Windows: the location is what makes the file trustworthy.
pub fn config_dir() -> PathBuf {
    #[cfg(windows)]
    {
        let base = std::env::var("ProgramW6432")
            .or_else(|_| std::env::var("ProgramFiles"))
            .unwrap_or_else(|_| r"C:\Program Files".into());
        PathBuf::from(base).join("Kakusei Family")
    }
    #[cfg(not(windows))]
    {
        if let Ok(dir) = std::env::var("KAKUSEI_FAMILY_DIR") {
            return PathBuf::from(dir);
        }
        dirs::data_local_dir().unwrap_or_else(std::env::temp_dir).join("Kakusei")
    }
}

pub fn config_path() -> PathBuf {
    config_dir().join("family.json")
}

pub fn load() -> Result<Option<FamilyConfig>, String> {
    match std::fs::read_to_string(config_path()) {
        Ok(text) => parse_config(&text).map(Some),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Couldn't read the Family controls file: {e}")),
    }
}

/// Reads family.json, refusing anything Kakusei itself wouldn't have written:
/// every remembered value must be a browser policy, and every site a plain domain.
fn parse_config(text: &str) -> Result<FamilyConfig, String> {
    const DAMAGED: &str = "The Family controls file is damaged. A Windows administrator can reset it.";
    let cfg: FamilyConfig = serde_json::from_str(text).map_err(|_| DAMAGED.to_string())?;
    let sites_ok = policy::normalize_sites(&cfg.settings.blocked_sites).map(|n| n == cfg.settings.blocked_sites).unwrap_or(false);
    if !sites_ok || !cfg.applied.iter().all(|o| policy::is_managed_key(&o.target.key)) {
        return Err(DAMAGED.into());
    }
    Ok(cfg)
}

/// The administrator helper only ever touches browser policies.
fn check_plan(plan: &Plan) -> Result<(), String> {
    let key = |op: &Op| match op {
        Op::Set { key, .. } | Op::Delete { key, .. } | Op::SetList { key, .. } | Op::DeleteList { key } => key.clone(),
    };
    match plan.ops.iter().map(key).find(|k| !policy::is_managed_key(k)) {
        Some(k) => Err(format!("Refused a change outside browser policies ({k}). Nothing was changed.")),
        None => Ok(()),
    }
}

// ------------------------------------------------------------------ password

pub fn check_new_password(pw: &str) -> Result<(), String> {
    if pw.chars().count() < MIN_PASSWORD {
        return Err(format!("Use at least {MIN_PASSWORD} characters for the admin password."));
    }
    if pw.trim() != pw {
        return Err("The admin password can't start or end with a space.".into());
    }
    Ok(())
}

pub fn hash_password(pw: &str) -> Result<String, String> {
    use argon2::password_hash::{PasswordHasher, SaltString};
    check_new_password(pw)?;
    let salt = SaltString::encode_b64(uuid::Uuid::new_v4().as_bytes()).map_err(|e| e.to_string())?;
    argon2::Argon2::default()
        .hash_password(pw.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| format!("Couldn't secure the password: {e}"))
}

static FAILURES: Mutex<(u32, Option<Instant>)> = Mutex::new((0, None));

/// Checks the admin password, slowing down guessing after a few wrong tries.
pub fn verify_password(cfg: &FamilyConfig, pw: &str) -> Result<(), String> {
    use argon2::password_hash::{PasswordHash, PasswordVerifier};
    let mut f = FAILURES.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(until) = f.1 {
        if Instant::now() < until {
            let secs = until.saturating_duration_since(Instant::now()).as_secs() + 1;
            return Err(format!("Too many wrong passwords. Try again in {secs} seconds."));
        }
        f.1 = None;
    }
    let ok = PasswordHash::new(&cfg.password_hash)
        .map(|h| argon2::Argon2::default().verify_password(pw.as_bytes(), &h).is_ok())
        .unwrap_or(false);
    if ok {
        *f = (0, None);
        Ok(())
    } else {
        f.0 += 1;
        if f.0 >= MAX_FAILURES {
            *f = (0, Some(Instant::now() + LOCKOUT));
        }
        Err("That's not the admin password.".into())
    }
}

// ------------------------------------------------------------------ plan

/// The values to write, with list policies merged into what was there before.
fn desired(settings: &FamilySettings, owned: &[Owned]) -> Vec<(Target, RegData)> {
    policy::values(settings)
        .into_iter()
        .map(|(t, d)| {
            let prev = owned.iter().find(|o| o.target == t).and_then(|o| o.previous.as_ref());
            match (d, prev) {
                (RegData::List(ours), Some(RegData::List(theirs))) => (t, RegData::List(policy::merge_list(theirs, &ours))),
                (d, _) => (t, d),
            }
        })
        .collect()
}

fn write_op(t: &Target, d: RegData) -> Op {
    match (&t.name, d) {
        (None, RegData::List(items)) => Op::SetList { key: t.key.clone(), items },
        (None, other) => Op::SetList { key: t.key.clone(), items: vec![format!("{other:?}")] },
        (Some(name), d) => Op::Set { key: t.key.clone(), name: name.clone(), data: d },
    }
}

fn restore_op(o: &Owned) -> Op {
    match (&o.target.name, &o.previous) {
        (None, Some(RegData::List(items))) => Op::SetList { key: o.target.key.clone(), items: items.clone() },
        (None, _) => Op::DeleteList { key: o.target.key.clone() },
        (Some(name), Some(prev)) => write_op(&Target { key: o.target.key.clone(), name: Some(name.clone()) }, prev.clone()),
        (Some(name), None) => Op::Delete { key: o.target.key.clone(), name: name.clone() },
    }
}

/// What to change to go from `current` to `settings` (None = turn everything off).
/// `read` returns a value as it is now, to remember it before overwriting.
pub fn build_plan(
    settings: Option<&FamilySettings>,
    password_hash: &str,
    current: Option<&FamilyConfig>,
    read: &dyn Fn(&Target) -> Option<RegData>,
    hosts_now: Option<&str>,
    now_unix: u64,
) -> Plan {
    let mut owned: Vec<Owned> = current.map(|c| c.applied.clone()).unwrap_or_default();
    let wanted: Vec<Target> = settings.map(policy::values).unwrap_or_default().into_iter().map(|(t, _)| t).collect();
    let mut ops = Vec::new();

    // Put back what's no longer wanted.
    owned.retain(|o| {
        let keep = wanted.contains(&o.target);
        if !keep {
            ops.push(restore_op(o));
        }
        keep
    });
    // Remember the original value the first time Kakusei takes over a value.
    for t in &wanted {
        if !owned.iter().any(|o| &o.target == t) {
            owned.push(Owned { target: t.clone(), previous: read(t) });
        }
    }
    if let Some(s) = settings {
        for (t, d) in desired(s, &owned) {
            ops.push(write_op(&t, d));
        }
    }

    let hosts = hosts_now.and_then(|now| {
        let next = match settings {
            Some(s) if s.block_in_all_apps => policy::hosts_with_block(now, &s.blocked_sites),
            _ => policy::hosts_without_block(now),
        };
        (next != now).then_some(next)
    });

    let config = settings.map(|s| {
        let cfg = FamilyConfig {
            version: 1,
            password_hash: password_hash.to_string(),
            settings: s.clone(),
            applied: owned,
            updated_at_unix: now_unix,
        };
        serde_json::to_string_pretty(&cfg).expect("config serializes")
    });
    Plan { ops, hosts, config }
}

/// Rules that no longer match what Kakusei set (changed by another administrator).
pub fn drift(cfg: &FamilyConfig, read: &dyn Fn(&Target) -> Option<RegData>) -> Vec<Target> {
    desired(&cfg.settings, &cfg.applied)
        .into_iter()
        .filter(|(t, d)| read(t).as_ref() != Some(d))
        .map(|(t, _)| t)
        .collect()
}

// ------------------------------------------------------------------ actions

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn read_value(t: &Target) -> Option<RegData> {
    #[cfg(windows)]
    {
        windows::read(t)
    }
    #[cfg(not(windows))]
    {
        let _ = t;
        None
    }
}

fn hosts_now() -> Option<String> {
    #[cfg(windows)]
    {
        windows::read_hosts()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

fn apply(plan: &Plan) -> Result<(), String> {
    check_plan(plan)?;
    #[cfg(windows)]
    {
        windows::apply_elevated(plan)
    }
    #[cfg(not(windows))]
    {
        let _ = plan;
        Err("Family controls work on Windows PCs.".into())
    }
}

pub fn status() -> FamilyStatus {
    let (cfg, mut problems) = match load() {
        Ok(c) => (c, vec![]),
        Err(e) => (None, vec![e]),
    };
    if let Some(c) = &cfg {
        let changed = drift(c, &read_value);
        if !changed.is_empty() && cfg!(windows) {
            problems.push(format!(
                "{} rule{} changed outside Kakusei. Unlock and click Save to put {} back.",
                changed.len(),
                if changed.len() == 1 { " was" } else { "s were" },
                if changed.len() == 1 { "it" } else { "them" },
            ));
        }
    }
    #[cfg(windows)]
    let (account_is_admin, unmanaged_browsers, firefox_installed) =
        (windows::account_is_admin(), windows::unmanaged_browsers(), windows::firefox_installed());
    #[cfg(not(windows))]
    let (account_is_admin, unmanaged_browsers, firefox_installed) = (None, vec![], false);
    FamilyStatus {
        supported: cfg!(windows),
        enabled: cfg.is_some(),
        updated_at_unix: cfg.as_ref().map(|c| c.updated_at_unix),
        settings: cfg.map(|c| c.settings),
        account_is_admin,
        problems,
        unmanaged_browsers,
        firefox_installed,
        site_groups: policy::site_groups()
            .into_iter()
            .map(|(name, sites)| SiteGroup { name: name.into(), sites: sites.into_iter().map(String::from).collect() })
            .collect(),
    }
}

fn clean(settings: &FamilySettings) -> Result<FamilySettings, String> {
    let mut s = settings.clone();
    s.blocked_sites = policy::normalize_sites(&s.blocked_sites)?;
    Ok(s)
}

/// First-time setup. Needs Windows administrator approval.
pub fn turn_on(password: &str, settings: &FamilySettings) -> Result<FamilyStatus, String> {
    if load()?.is_some() {
        return Err("Family controls are already on. Unlock them to make changes.".into());
    }
    let s = clean(settings)?;
    let hash = hash_password(password)?;
    apply(&build_plan(Some(&s), &hash, None, &read_value, hosts_now().as_deref(), now()))?;
    Ok(status())
}

/// What features locked with the admin password say when there isn't one yet.
pub const NO_ADMIN_PASSWORD: &str =
    "This is locked with Kakusei's admin password, and there isn't one yet. Set one by turning on Family controls (every rule can stay off).";

/// Checks the admin password for the other things it locks (cheats, save
/// editing). Same slow-down after wrong tries as unlocking Family controls.
pub fn check_admin(password: &str) -> Result<(), String> {
    let cfg = load()?.ok_or(NO_ADMIN_PASSWORD)?;
    verify_password(&cfg, password)
}

fn existing(password: &str) -> Result<FamilyConfig, String> {
    let cfg = load()?.ok_or("Family controls aren't on.")?;
    verify_password(&cfg, password)?;
    Ok(cfg)
}

/// Changes the rules. Needs the admin password and Windows administrator approval.
pub fn update(password: &str, settings: &FamilySettings) -> Result<FamilyStatus, String> {
    let cfg = existing(password)?;
    let s = clean(settings)?;
    apply(&build_plan(Some(&s), &cfg.password_hash, Some(&cfg), &read_value, hosts_now().as_deref(), now()))?;
    Ok(status())
}

pub fn change_password(old: &str, new: &str) -> Result<FamilyStatus, String> {
    let cfg = existing(old)?;
    let hash = hash_password(new)?;
    apply(&build_plan(Some(&cfg.settings), &hash, Some(&cfg), &read_value, hosts_now().as_deref(), now()))?;
    Ok(status())
}

/// For a forgotten password: Windows administrator approval alone is enough,
/// since a Windows administrator could remove the rules anyway.
pub fn reset_password(new: &str) -> Result<FamilyStatus, String> {
    let cfg = load()?.ok_or("Family controls aren't on.")?;
    let hash = hash_password(new)?;
    apply(&build_plan(Some(&cfg.settings), &hash, Some(&cfg), &read_value, hosts_now().as_deref(), now()))?;
    Ok(status())
}

/// Removes every rule and puts back what was there before.
pub fn turn_off(password: &str) -> Result<FamilyStatus, String> {
    let cfg = existing(password)?;
    apply(&build_plan(None, "", Some(&cfg), &read_value, hosts_now().as_deref(), now()))?;
    Ok(status())
}

/// Browsing history of this Windows account. Only with Family controls on and the admin password.
pub fn history(password: &str, days: u32) -> Result<history::HistoryResult, String> {
    existing(password)?;
    Ok(history::recent(days.clamp(1, 90), 1000))
}

// ------------------------------------------------------------------ helper script

/// Quotes text for a single-quoted PowerShell string.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn ps_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

/// The script the administrator-approved PowerShell runs. The plan is embedded,
/// and the whole file is hash-checked by `loader_command` before it runs.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn helper_script(plan_json: &str, result_path: &str) -> String {
    format!(
        r#"$ErrorActionPreference = 'Stop'
$result = {result}
try {{
  $plan = @'
{plan}
'@ | ConvertFrom-Json
  # Only browser policies, checked before anything changes.
  $allowed = '^SOFTWARE\\Policies\\(Google\\Chrome|Microsoft\\Edge|BraveSoftware\\Brave|Mozilla\\Firefox)(\\|$)'
  foreach ($o in @($plan.ops)) {{
    if ([string]$o.key -notmatch $allowed) {{ throw "Refused a change outside browser policies: $($o.key)" }}
  }}
  $hklm = [Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine', 'Registry64')
  foreach ($o in @($plan.ops)) {{
    if ($o.op -eq 'set') {{
      $k = $hklm.CreateSubKey($o.key)
      if ($o.data.type -eq 'dword') {{
        $v = [BitConverter]::ToInt32([BitConverter]::GetBytes([uint32]$o.data.value), 0)
        $k.SetValue($o.name, $v, 'DWord')
      }}
      else {{ $k.SetValue($o.name, [string]$o.data.value, 'String') }}
      $k.Close()
    }} elseif ($o.op -eq 'delete') {{
      $k = $hklm.OpenSubKey($o.key, $true)
      if ($k) {{ $k.DeleteValue($o.name, $false); $k.Close() }}
    }} elseif ($o.op -eq 'setList') {{
      $k = $hklm.CreateSubKey($o.key)
      foreach ($n in $k.GetValueNames()) {{ $k.DeleteValue($n, $false) }}
      $i = 1
      foreach ($item in @($o.items)) {{ $k.SetValue([string]$i, [string]$item, 'String'); $i++ }}
      $k.Close()
    }} elseif ($o.op -eq 'deleteList') {{
      $hklm.DeleteSubKeyTree($o.key, $false)
    }}
  }}
  $utf8 = New-Object System.Text.UTF8Encoding $false
  if ($null -ne $plan.hosts) {{
    $hosts = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
    [IO.File]::WriteAllText($hosts, [string]$plan.hosts, $utf8)
    try {{ Clear-DnsClientCache }} catch {{ }}
  }}
  # Program Files: only administrators can write there (everyone can read the rules).
  $pf = if ($env:ProgramW6432) {{ $env:ProgramW6432 }} else {{ $env:ProgramFiles }}
  $dir = Join-Path $pf 'Kakusei Family'
  $file = Join-Path $dir 'family.json'
  if ($null -ne $plan.config) {{
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    [IO.File]::WriteAllText($file, [string]$plan.config, $utf8)
  }} elseif (Test-Path $file) {{
    Remove-Item $file -Force
    Remove-Item $dir -Force -ErrorAction SilentlyContinue
  }}
  [IO.File]::WriteAllText($result, 'ok')
}} catch {{
  try {{ [IO.File]::WriteAllText($result, $_.Exception.Message) }} catch {{ }}
}}
"#,
        result = ps_quote(result_path),
        plan = plan_json,
    )
}

/// The short command Windows asks the administrator to approve: it runs the
/// script file only if it's exactly the one Kakusei wrote (SHA-256 match), so
/// nothing can swap it while the approval prompt is open.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn loader_command(script_path: &str, script_sha256_hex: &str) -> String {
    format!(
        "$b=[IO.File]::ReadAllBytes({path}); \
         $h=([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b))).Replace('-',''); \
         if ($h -ne '{hash}') {{ exit 3 }}; \
         Invoke-Expression ([Text.Encoding]::UTF8.GetString($b))",
        path = ps_quote(script_path),
        hash = script_sha256_hex.to_ascii_uppercase(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    /// A stand-in for HKLM and the hosts file that applies plans like the helper does.
    #[derive(Default, Clone, PartialEq, Debug)]
    struct FakeMachine {
        reg: BTreeMap<(String, Option<String>), RegData>,
        hosts: String,
        config: Option<String>,
    }

    impl FakeMachine {
        fn read(&self, t: &Target) -> Option<RegData> {
            self.reg.get(&(t.key.clone(), t.name.clone())).cloned()
        }
        fn apply(&mut self, p: &Plan) {
            for op in &p.ops {
                match op {
                    Op::Set { key, name, data } => {
                        self.reg.insert((key.clone(), Some(name.clone())), data.clone());
                    }
                    Op::Delete { key, name } => {
                        self.reg.remove(&(key.clone(), Some(name.clone())));
                    }
                    Op::SetList { key, items } => {
                        self.reg.insert((key.clone(), None), RegData::List(items.clone()));
                    }
                    Op::DeleteList { key } => {
                        self.reg.remove(&(key.clone(), None));
                    }
                }
            }
            if let Some(h) = &p.hosts {
                self.hosts = h.clone();
            }
            self.config = p.config.clone();
        }
        fn config(&self) -> Option<FamilyConfig> {
            self.config.as_ref().map(|c| serde_json::from_str(c).unwrap())
        }
        fn plan(&self, s: Option<&FamilySettings>) -> Plan {
            build_plan(s, "hash", self.config().as_ref(), &|t| self.read(t), Some(&self.hosts), 1)
        }
    }

    fn school_laptop() -> FakeMachine {
        let mut m = FakeMachine { hosts: "127.0.0.1 localhost\r\n".into(), ..Default::default() };
        // An organization's own rules that must survive.
        m.reg.insert((policy::CHROME.into(), Some("IncognitoModeAvailability".into())), RegData::Dword(2));
        m.reg.insert((format!(r"{}\URLBlocklist", policy::CHROME), None), RegData::List(vec!["games.example".into()]));
        m.reg.insert((policy::EDGE.into(), Some("HomepageLocation".into())), RegData::Sz("https://school.example".into()));
        m
    }

    #[test]
    fn on_change_off_restores_the_machine_exactly() {
        let before = school_laptop();
        let mut m = before.clone();

        let s = FamilySettings { blocked_sites: vec!["tiktok.com".into()], ..Default::default() };
        let p = m.plan(Some(&s));
        m.apply(&p);
        assert_eq!(m.read(&Target { key: policy::CHROME.into(), name: Some("IncognitoModeAvailability".into()) }), Some(RegData::Dword(1)));
        assert_eq!(
            m.read(&Target { key: format!(r"{}\URLBlocklist", policy::CHROME), name: None }),
            Some(RegData::List(vec!["games.example".into(), "tiktok.com".into()])),
            "school's blocklist kept, ours added"
        );
        assert!(m.hosts.contains("0.0.0.0 tiktok.com"));
        let cfg = m.config().unwrap();
        assert!(drift(&cfg, &|t| m.read(t)).is_empty(), "everything in effect");

        // Change the rules: fewer sites, no private-browsing block, extensions blocked.
        let s2 = FamilySettings {
            blocked_sites: vec!["x.com".into()],
            block_private_browsing: false,
            block_extensions: true,
            ..Default::default()
        };
        let p = m.plan(Some(&s2));
        m.apply(&p);
        assert_eq!(
            m.read(&Target { key: policy::CHROME.into(), name: Some("IncognitoModeAvailability".into()) }),
            Some(RegData::Dword(2)),
            "school's own value is back once we stop managing it"
        );
        assert_eq!(
            m.read(&Target { key: format!(r"{}\URLBlocklist", policy::CHROME), name: None }),
            Some(RegData::List(vec!["games.example".into(), "x.com".into()]))
        );
        assert!(!m.hosts.contains("tiktok") && m.hosts.contains("0.0.0.0 x.com"));
        assert!(drift(&m.config().unwrap(), &|t| m.read(t)).is_empty());

        // Turn off: identical to before.
        let p = m.plan(None);
        m.apply(&p);
        assert_eq!(m, before);
    }

    #[test]
    fn drift_spots_rules_removed_by_someone_else() {
        let mut m = school_laptop();
        let p = m.plan(Some(&FamilySettings::default()));
        m.apply(&p);
        m.reg.remove(&(policy::EDGE.into(), Some("InPrivateModeAvailability".into())));
        let d = drift(&m.config().unwrap(), &|t| m.read(t));
        assert_eq!(d, vec![Target { key: policy::EDGE.into(), name: Some("InPrivateModeAvailability".into()) }]);
        // Saving again puts it back without forgetting the original "absent" state.
        let p = m.plan(Some(&FamilySettings::default()));
        m.apply(&p);
        assert!(drift(&m.config().unwrap(), &|t| m.read(t)).is_empty());
        let p = m.plan(None);
        m.apply(&p);
        assert_eq!(m, school_laptop());
    }

    #[test]
    fn hosts_untouched_when_all_apps_is_off() {
        let mut m = school_laptop();
        let s = FamilySettings { blocked_sites: vec!["a.com".into()], block_in_all_apps: false, ..Default::default() };
        let p = m.plan(Some(&s));
        assert!(p.hosts.is_none());
        m.apply(&p);
        assert_eq!(m.hosts, "127.0.0.1 localhost\r\n");
    }

    #[test]
    fn helper_script_embeds_one_line_plan_and_quotes_paths() {
        let mut m = school_laptop();
        let p = m.plan(Some(&FamilySettings { blocked_sites: vec!["tiktok.com".into()], ..Default::default() }));
        m.apply(&p);
        let json = serde_json::to_string(&p).unwrap();
        assert!(!json.contains('\n'), "plan must be one line inside the here-string");
        assert!(json.contains(r#""op":"setList""#) && json.contains(r#""type":"dword""#));
        let script = helper_script(&json, r"C:\Users\O'Brien\AppData\Local\Temp\r.txt");
        assert!(script.contains(r"$result = 'C:\Users\O''Brien\AppData\Local\Temp\r.txt'"));
        assert!(script.contains(&format!("@'\n{json}\n'@")));
        let cmd = loader_command(r"C:\Temp\it's.ps1", "abc123");
        assert!(cmd.contains("'C:\\Temp\\it''s.ps1'") && cmd.contains("-ne 'ABC123'"));
        assert!(!cmd.contains('"'), "no double quotes: they'd be eaten by command-line parsing");
        assert!(cmd.len() < 600, "short enough for any ShellExecute limit");
    }

    /// A family.json planted by someone else must not steer the administrator helper.
    #[test]
    fn refuses_configs_and_plans_outside_browser_policies() {
        let mut m = school_laptop();
        m.apply(&m.plan(Some(&FamilySettings { blocked_sites: vec!["tiktok.com".into()], ..Default::default() })));
        let good = m.config.clone().unwrap();
        assert!(parse_config(&good).is_ok());

        // Remembered "previous value" pointing at an autostart key.
        let mut cfg: FamilyConfig = serde_json::from_str(&good).unwrap();
        cfg.applied.push(Owned {
            target: Target { key: r"SOFTWARE\Microsoft\Windows\CurrentVersion\Run".into(), name: Some("x".into()) },
            previous: Some(RegData::Sz(r"C:\evil.exe".into())),
        });
        let forged = serde_json::to_string(&cfg).unwrap();
        assert!(parse_config(&forged).is_err());
        // Even if one got through, turning it off would be refused before anything runs.
        let plan = build_plan(None, "", Some(&cfg), &|_| None, None, 1);
        assert!(check_plan(&plan).unwrap_err().contains("outside browser policies"));

        // A "site" that would add its own hosts line.
        let mut cfg: FamilyConfig = serde_json::from_str(&good).unwrap();
        cfg.settings.blocked_sites = vec!["ok.com\r\n1.2.3.4 bank.example".into()];
        assert!(parse_config(&serde_json::to_string(&cfg).unwrap()).is_err());
        let hosts = policy::hosts_with_block("", &cfg.settings.blocked_sites);
        assert!(!hosts.contains("bank.example"), "{hosts}");

        assert!(policy::is_managed_key(r"software\policies\google\chrome\URLBlocklist"));
        assert!(policy::is_managed_key(policy::FIREFOX));
        assert!(!policy::is_managed_key(r"SOFTWARE\Policies\Google\ChromeX"));
        assert!(!policy::is_managed_key(r"SOFTWARE\Policies\Google\Chrome\\..\Run"));
        assert!(!policy::is_managed_key(r"SYSTEM\CurrentControlSet\Services"));
        let script = helper_script("{}", r"C:\t\r.txt");
        assert!(script.contains("-notmatch $allowed") && script.contains("Kakusei Family"));
    }

    #[test]
    fn password_hashing_and_lockout() {
        assert!(hash_password("12345").is_err());
        assert!(hash_password(" spaced ").is_err());
        let cfg = FamilyConfig {
            version: 1,
            password_hash: hash_password("correct horse").unwrap(),
            settings: FamilySettings::default(),
            applied: vec![],
            updated_at_unix: 0,
        };
        assert!(!cfg.password_hash.contains("correct"));
        assert!(verify_password(&cfg, "correct horse").is_ok());
        for _ in 0..MAX_FAILURES {
            assert_eq!(verify_password(&cfg, "wrong").unwrap_err(), "That's not the admin password.");
        }
        let e = verify_password(&cfg, "correct horse").unwrap_err();
        assert!(e.starts_with("Too many wrong passwords"), "{e}");
        *FAILURES.lock().unwrap() = (0, None);
        assert!(verify_password(&cfg, "correct horse").is_ok());
    }

    /// Real Windows, real registry, real hosts file, real PowerShell 5.1.
    /// Run in CI (an admin VM): cargo test -p kakusei-core -- --ignored family_end_to_end
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn family_end_to_end() {
        use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_WOW64_64KEY, KEY_WRITE};
        let hklm = winreg::RegKey::predef(HKEY_LOCAL_MACHINE);
        let incognito = Target { key: policy::CHROME.into(), name: Some("IncognitoModeAvailability".into()) };
        let blocklist = Target { key: format!(r"{}\URLBlocklist", policy::CHROME), name: None };
        // An organization's own rule that must come back untouched.
        let (chrome, _) = hklm.create_subkey_with_flags(policy::CHROME, KEY_WRITE | KEY_WOW64_64KEY).unwrap();
        chrome.set_value("IncognitoModeAvailability", &2u32).unwrap();
        let hosts_before = windows::read_hosts().unwrap_or_default();
        assert!(load().unwrap().is_none(), "start clean");

        let s = FamilySettings { blocked_sites: vec!["https://www.TikTok.com/foryou".into()], ..Default::default() };
        let st = turn_on("parent-pass", &s).expect("turn on");
        assert!(st.enabled && st.problems.is_empty(), "{:?}", st.problems);
        assert_eq!(windows::read(&incognito), Some(RegData::Dword(1)));
        assert_eq!(windows::read(&blocklist), Some(RegData::List(vec!["tiktok.com".into()])));
        assert!(windows::read_hosts().unwrap().contains("0.0.0.0 www.tiktok.com"));
        assert_eq!(load().unwrap().unwrap().settings.blocked_sites, vec!["tiktok.com"]);

        assert!(update("wrong-pass", &s).is_err());
        let s2 = FamilySettings { blocked_sites: vec!["x.com".into()], youtube: YoutubeMode::Strict, ..Default::default() };
        update("parent-pass", &s2).expect("update");
        assert_eq!(windows::read(&blocklist), Some(RegData::List(vec!["x.com".into()])));
        assert_eq!(
            windows::read(&Target { key: policy::EDGE.into(), name: Some("ForceYouTubeRestrict".into()) }),
            Some(RegData::Dword(2))
        );
        change_password("parent-pass", "new-parent-pass").expect("change password");
        assert!(turn_off("parent-pass").is_err());

        let st = turn_off("new-parent-pass").expect("turn off");
        assert!(!st.enabled);
        assert_eq!(windows::read(&incognito), Some(RegData::Dword(2)), "organization's value restored");
        assert_eq!(windows::read(&blocklist), None, "our list removed");
        assert_eq!(windows::read_hosts().unwrap_or_default(), hosts_before);
        assert!(load().unwrap().is_none());
        let _ = chrome.delete_value("IncognitoModeAvailability");
    }
}
