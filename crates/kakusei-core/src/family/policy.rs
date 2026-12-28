//! Turns Family settings into browser policy values and hosts-file lines.
//!
//! Chrome, Edge, Brave and Firefox all read machine-wide policies from
//! HKLM\SOFTWARE\Policies. Only a Windows administrator can write there, so a
//! child on a standard account can't undo them, and every browser shows
//! "Managed by your organization" while they're on: nothing here is hidden.
//! Pure data: nothing in this file touches the system.

use serde::{Deserialize, Serialize};

use super::{FamilySettings, YoutubeMode};

pub const CHROME: &str = r"SOFTWARE\Policies\Google\Chrome";
pub const EDGE: &str = r"SOFTWARE\Policies\Microsoft\Edge";
pub const BRAVE: &str = r"SOFTWARE\Policies\BraveSoftware\Brave";
pub const FIREFOX: &str = r"SOFTWARE\Policies\Mozilla\Firefox";

pub const HOSTS_BEGIN: &str = "# >>> Kakusei Family: sites blocked by a parent (managed by Kakusei, edit in the app) >>>";
pub const HOSTS_END: &str = "# <<< Kakusei Family <<<";

/// Whether a registry key is one of the browser policy keys Kakusei manages
/// (or below one). Nothing else is ever written with administrator rights.
pub fn is_managed_key(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    [CHROME, EDGE, BRAVE, FIREFOX].iter().any(|root| {
        let root = root.to_ascii_lowercase();
        k == root || k.strip_prefix(&root).is_some_and(|rest| rest.starts_with('\\') && !rest.contains("\\\\"))
    })
}

/// A registry value under HKLM. `name: None` means a list policy: a subkey
/// whose values "1", "2", ... are the list items.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub key: String,
    pub name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", tag = "type", content = "value")]
pub enum RegData {
    Dword(u32),
    Sz(String),
    List(Vec<String>),
}

fn val(out: &mut Vec<(Target, RegData)>, key: &str, name: &str, data: RegData) {
    out.push((Target { key: key.into(), name: Some(name.into()) }, data));
}

fn list(out: &mut Vec<(Target, RegData)>, key: String, items: Vec<String>) {
    out.push((Target { key, name: None }, RegData::List(items)));
}

/// Every policy value the settings ask for, in a stable order.
pub fn values(s: &FamilySettings) -> Vec<(Target, RegData)> {
    use RegData::Dword;
    let mut out = Vec::new();
    let sites = &s.blocked_sites;

    for (browser, is_edge) in [(CHROME, false), (EDGE, true), (BRAVE, false)] {
        if !sites.is_empty() {
            list(&mut out, format!(r"{browser}\URLBlocklist"), sites.clone());
        }
        if s.block_private_browsing {
            let name = if is_edge { "InPrivateModeAvailability" } else { "IncognitoModeAvailability" };
            val(&mut out, browser, name, Dword(1));
            val(&mut out, browser, "BrowserGuestModeEnabled", Dword(0));
            if browser == BRAVE {
                val(&mut out, browser, "TorDisabled", Dword(1));
            }
        }
        if s.keep_history {
            val(&mut out, browser, "AllowDeletingBrowserHistory", Dword(0));
            val(&mut out, browser, "SavingBrowserHistoryDisabled", Dword(0));
        }
        if s.safe_search {
            val(&mut out, browser, "ForceGoogleSafeSearch", Dword(1));
            if is_edge {
                val(&mut out, browser, "ForceBingSafeSearch", Dword(2));
            }
        }
        match s.youtube {
            YoutubeMode::Off => {}
            YoutubeMode::Moderate => val(&mut out, browser, "ForceYouTubeRestrict", Dword(1)),
            YoutubeMode::Strict => val(&mut out, browser, "ForceYouTubeRestrict", Dword(2)),
        }
        if s.block_location {
            val(&mut out, browser, "DefaultGeolocationSetting", Dword(2));
        }
        if s.block_notifications {
            val(&mut out, browser, "DefaultNotificationsSetting", Dword(2));
        }
        if s.block_camera_mic {
            val(&mut out, browser, "VideoCaptureAllowed", Dword(0));
            val(&mut out, browser, "AudioCaptureAllowed", Dword(0));
        }
        if s.block_popups {
            val(&mut out, browser, "DefaultPopupsSetting", Dword(2));
        }
        if s.block_extensions {
            list(&mut out, format!(r"{browser}\ExtensionInstallBlocklist"), vec!["*".into()]);
        }
    }

    // Firefox names things differently and has no SafeSearch, YouTube or
    // "keep history" policy; the app says so.
    if !sites.is_empty() {
        let patterns = sites.iter().map(|d| format!("*://*.{d}/*")).collect();
        list(&mut out, format!(r"{FIREFOX}\WebsiteFilter\Block"), patterns);
    }
    if s.block_private_browsing {
        val(&mut out, FIREFOX, "DisablePrivateBrowsing", Dword(1));
    }
    let perm = |out: &mut Vec<_>, what: &str| {
        val(out, &format!(r"{FIREFOX}\Permissions\{what}"), "BlockNewRequests", Dword(1));
        val(out, &format!(r"{FIREFOX}\Permissions\{what}"), "Locked", Dword(1));
    };
    if s.block_location {
        perm(&mut out, "Location");
    }
    if s.block_notifications {
        perm(&mut out, "Notifications");
    }
    if s.block_camera_mic {
        perm(&mut out, "Camera");
        perm(&mut out, "Microphone");
    }
    if s.block_popups {
        val(&mut out, &format!(r"{FIREFOX}\PopupBlocking"), "Default", Dword(1));
        val(&mut out, &format!(r"{FIREFOX}\PopupBlocking"), "Locked", Dword(1));
    }
    if s.block_extensions {
        val(
            &mut out,
            FIREFOX,
            "ExtensionSettings",
            RegData::Sz(r#"{"*":{"installation_mode":"blocked"}}"#.into()),
        );
    }
    out
}

/// Keeps entries an organization or another tool already put in a list policy.
pub fn merge_list(theirs: &[String], ours: &[String]) -> Vec<String> {
    let mut out: Vec<String> = theirs.to_vec();
    for item in ours {
        if !out.iter().any(|t| t.eq_ignore_ascii_case(item)) {
            out.push(item.clone());
        }
    }
    out
}

// ------------------------------------------------------------------ sites

/// "https://www.TikTok.com/foryou" → "tiktok.com". Rejects anything that isn't a plain web address.
pub fn normalize_site(input: &str) -> Result<String, String> {
    let mut s = input.trim().to_ascii_lowercase();
    for prefix in ["https://", "http://"] {
        if let Some(rest) = s.strip_prefix(prefix) {
            s = rest.to_string();
        }
    }
    s = s.split(['/', '?', '#']).next().unwrap_or("").to_string();
    s = s.split(':').next().unwrap_or("").to_string();
    for prefix in ["*.", "www.", "m."] {
        // Only when something domain-like is left: "m.me" stays "m.me".
        if let Some(rest) = s.strip_prefix(prefix).filter(|r| r.contains('.')) {
            s = rest.to_string();
        }
    }
    let s = s.trim_end_matches('.').to_string();
    let valid = !s.is_empty()
        && s.len() <= 253
        && s.contains('.')
        && s.split('.').all(|l| {
            !l.is_empty() && l.len() <= 63 && !l.starts_with('-') && !l.ends_with('-')
                && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        })
        && !s.split('.').next_back().unwrap().chars().all(|c| c.is_ascii_digit());
    if valid {
        Ok(s)
    } else {
        Err(format!("\"{}\" isn't a website address. Type it like tiktok.com.", input.trim()))
    }
}

/// Normalizes, removes duplicates and keeps the order the parent typed.
pub fn normalize_sites(input: &[String]) -> Result<Vec<String>, String> {
    let mut out: Vec<String> = Vec::new();
    for s in input.iter().filter(|s| !s.trim().is_empty()) {
        let d = normalize_site(s)?;
        if !out.contains(&d) {
            out.push(d);
        }
    }
    if out.len() > 500 {
        return Err("That's more than 500 sites. Block fewer, or use a family-safe DNS service.".into());
    }
    Ok(out)
}

// ------------------------------------------------------------------ hosts

/// Hosts content without Kakusei's block. Everything else stays byte-for-byte
/// as it was, line endings included.
pub fn hosts_without_block(hosts: &str) -> String {
    let mut out = String::with_capacity(hosts.len());
    let mut inside = false;
    for line in hosts.split_inclusive('\n') {
        let text = line.trim_end_matches(['\r', '\n']).trim();
        if !inside && text == HOSTS_BEGIN {
            inside = true;
        } else if inside {
            if text == HOSTS_END {
                inside = false;
            }
        } else {
            out.push_str(line);
        }
    }
    out
}

/// Hosts content with Kakusei's block (re)written at the end for `sites`.
pub fn hosts_with_block(hosts: &str, sites: &[String]) -> String {
    let mut s = hosts_without_block(hosts);
    if sites.is_empty() {
        return s;
    }
    if !s.is_empty() && !s.ends_with('\n') {
        s.push_str("\r\n");
    }
    s.push_str(HOSTS_BEGIN);
    s.push_str("\r\n");
    // Only plain domains go in: nothing that could add other lines or addresses.
    for d in sites.iter().filter(|d| normalize_site(d).ok().as_deref() == Some(d.as_str())) {
        for name in [d.clone(), format!("www.{d}"), format!("m.{d}")] {
            s.push_str(&format!("0.0.0.0 {name}\r\n"));
        }
    }
    s.push_str(HOSTS_END);
    s.push_str("\r\n");
    s
}

/// Sites in quick-add groups, so parents don't have to type every address.
pub fn site_groups() -> Vec<(&'static str, Vec<&'static str>)> {
    vec![
        (
            "Social media",
            vec![
                "tiktok.com",
                "instagram.com",
                "snapchat.com",
                "facebook.com",
                "x.com",
                "twitter.com",
                "threads.net",
                "reddit.com",
                "tumblr.com",
            ],
        ),
        ("Video & streaming", vec!["youtube.com", "twitch.tv", "kick.com", "netflix.com"]),
        ("Chat with strangers", vec!["omegle.com", "ome.tv", "chatroulette.com", "discord.com"]),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn settings() -> FamilySettings {
        FamilySettings { blocked_sites: vec!["tiktok.com".into()], ..FamilySettings::default() }
    }

    fn find<'a>(v: &'a [(Target, RegData)], key: &str, name: Option<&str>) -> Option<&'a RegData> {
        v.iter()
            .find(|(t, _)| t.key == key && t.name.as_deref() == name)
            .map(|(_, d)| d)
    }

    #[test]
    fn defaults_cover_every_browser() {
        let v = values(&settings());
        assert_eq!(find(&v, CHROME, Some("IncognitoModeAvailability")), Some(&RegData::Dword(1)));
        assert_eq!(find(&v, EDGE, Some("InPrivateModeAvailability")), Some(&RegData::Dword(1)));
        assert_eq!(find(&v, BRAVE, Some("TorDisabled")), Some(&RegData::Dword(1)));
        assert_eq!(find(&v, FIREFOX, Some("DisablePrivateBrowsing")), Some(&RegData::Dword(1)));
        assert_eq!(
            find(&v, &format!(r"{CHROME}\URLBlocklist"), None),
            Some(&RegData::List(vec!["tiktok.com".into()]))
        );
        assert_eq!(
            find(&v, &format!(r"{FIREFOX}\WebsiteFilter\Block"), None),
            Some(&RegData::List(vec!["*://*.tiktok.com/*".into()]))
        );
        assert_eq!(find(&v, EDGE, Some("ForceBingSafeSearch")), Some(&RegData::Dword(2)));
        assert_eq!(find(&v, CHROME, Some("ForceYouTubeRestrict")), Some(&RegData::Dword(1)));
        // Off by default: these break school video calls and existing extensions.
        assert!(find(&v, CHROME, Some("VideoCaptureAllowed")).is_none());
        assert!(find(&v, &format!(r"{CHROME}\ExtensionInstallBlocklist"), None).is_none());
        // No duplicates.
        let mut targets: Vec<_> = v.iter().map(|(t, _)| t.clone()).collect();
        targets.sort_by(|a, b| (&a.key, &a.name).cmp(&(&b.key, &b.name)));
        targets.dedup();
        assert_eq!(targets.len(), v.len());
    }

    #[test]
    fn everything_off_writes_nothing() {
        let s = FamilySettings {
            blocked_sites: vec![],
            block_private_browsing: false,
            keep_history: false,
            safe_search: false,
            youtube: YoutubeMode::Off,
            block_location: false,
            block_notifications: false,
            block_camera_mic: false,
            block_popups: false,
            block_extensions: false,
            block_in_all_apps: false,
            // Kakusei's own rule: no browser policy for it.
            retro_window_only: true,
            block_auto_clicker: true,
        };
        assert!(values(&s).is_empty());
    }

    #[test]
    fn site_normalization() {
        assert_eq!(normalize_site("https://www.TikTok.com/foryou?x=1").unwrap(), "tiktok.com");
        assert_eq!(normalize_site("m.facebook.com:443").unwrap(), "facebook.com");
        assert_eq!(normalize_site("*.reddit.com").unwrap(), "reddit.com");
        assert_eq!(normalize_site("sub.example.co.uk").unwrap(), "sub.example.co.uk");
        assert_eq!(normalize_site("m.me").unwrap(), "m.me");
        for bad in ["", "localhost", "192.168.1.1", "bad_site.com", "exa mple.com", "-a.com", "ü.com", "a..com"] {
            assert!(normalize_site(bad).is_err(), "{bad}");
        }
        let list = normalize_sites(&["TikTok.com".into(), "www.tiktok.com".into(), " ".into(), "x.com".into()]).unwrap();
        assert_eq!(list, vec!["tiktok.com", "x.com"]);
    }

    #[test]
    fn hosts_block_is_added_replaced_and_removed_cleanly() {
        let original = "# Copyright (c) Microsoft\r\n127.0.0.1 localhost\r\n";
        let once = hosts_with_block(original, &["tiktok.com".into()]);
        assert!(once.starts_with(original));
        assert!(once.contains("0.0.0.0 tiktok.com\r\n0.0.0.0 www.tiktok.com\r\n0.0.0.0 m.tiktok.com\r\n"));
        let twice = hosts_with_block(&once, &["x.com".into()]);
        assert!(!twice.contains("tiktok") && twice.contains("0.0.0.0 x.com"));
        assert_eq!(twice.matches(HOSTS_BEGIN).count(), 1);
        assert_eq!(hosts_without_block(&twice), original);
        assert_eq!(hosts_with_block("", &[]), "");
    }

    #[test]
    fn hosts_round_trip_is_byte_exact() {
        // Unix endings, blank lines and trailing whitespace are the owner's business.
        for original in ["a b\n\n\n", "x\r\n\r\n# note   \r\n", "\n", "1.2.3.4 a.example\n# end"] {
            let on = hosts_with_block(original, &["a.com".into()]);
            let off = hosts_without_block(&on);
            if original.ends_with('\n') {
                assert_eq!(off, original, "{original:?}");
            } else {
                // A file without a final newline gets one, nothing else.
                assert_eq!(off, format!("{original}\r\n"));
            }
        }
    }

    #[test]
    fn list_merge_keeps_existing_entries() {
        let merged = merge_list(&["school-blocked.com".into(), "TikTok.com".into()], &["tiktok.com".into(), "x.com".into()]);
        assert_eq!(merged, vec!["school-blocked.com", "TikTok.com", "x.com"]);
    }

    #[test]
    fn quick_add_groups_are_valid_sites() {
        for (_, sites) in site_groups() {
            for s in sites {
                assert_eq!(normalize_site(s).unwrap(), s);
            }
        }
    }
}
