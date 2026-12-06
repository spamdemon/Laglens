//! Check-ins from the Kakusei Shortcut on the iPhone.
//!
//! When the phone isn't near the PC, an Apple Shortcut (built from the steps
//! in the app, so nothing needs installing) writes a tiny JSON file to iCloud
//! Drive → Kakusei. iCloud for Windows syncs it here, from anywhere. The
//! Shortcut's text template fills in values the way Shortcuts formats them
//! ("Yes", "85", a localized date), so parsing is deliberately lenient.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Newest first, at most this many.
const KEEP: usize = 30;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckIn {
    pub device: Option<String>,
    pub model: Option<String>,
    pub ios_version: Option<String>,
    pub battery_percent: Option<u8>,
    pub charging: Option<bool>,
    pub wifi: Option<String>,
    /// When the phone wrote it (from the Shortcut, else the file's time).
    pub at_unix: Option<i64>,
    pub file: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckIns {
    /// The iCloud Drive folder that was read, if one exists on this PC.
    pub folder: Option<String>,
    pub checkins: Vec<CheckIn>,
}

/// Where iCloud for Windows puts iCloud Drive → Kakusei.
pub fn folders() -> Vec<PathBuf> {
    let Some(home) = dirs::home_dir() else { return vec![] };
    let mut out = vec![
        home.join("iCloudDrive").join("Kakusei"),
        home.join("iCloud Drive").join("Kakusei"),
        home.join("iCloudDrive").join("Shortcuts").join("Kakusei"),
        home.join("iCloudDrive").join("iCloud~is~workflow~my~workflows").join("Kakusei"),
    ];
    if let Ok(dir) = std::env::var("KAKUSEI_CHECKIN_DIR") {
        out.insert(0, PathBuf::from(dir));
    }
    out
}

/// Reads the newest check-ins from the first iCloud folder that exists.
pub fn latest() -> CheckIns {
    for dir in folders() {
        if dir.is_dir() {
            return CheckIns { folder: Some(dir.display().to_string()), checkins: read_folder(&dir) };
        }
    }
    CheckIns { folder: None, checkins: vec![] }
}

pub fn read_folder(dir: &Path) -> Vec<CheckIn> {
    let Ok(entries) = fs::read_dir(dir) else { return vec![] };
    let mut out: Vec<CheckIn> = entries
        .flatten()
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_ascii_lowercase();
            n.ends_with(".json") || n.ends_with(".txt")
        })
        .filter(|e| e.metadata().map(|m| m.is_file() && m.len() < 64 * 1024).unwrap_or(false))
        .filter_map(|e| read_file(&e.path()).ok())
        .collect();
    out.sort_by_key(|c| std::cmp::Reverse(c.at_unix));
    out.truncate(KEEP);
    out
}

pub fn read_file(path: &Path) -> Result<CheckIn, String> {
    let meta = fs::metadata(path).map_err(|e| format!("Couldn't open {}: {e}", path.display()))?;
    if meta.len() > 64 * 1024 {
        return Err("That file is too big to be a Kakusei check-in.".into());
    }
    let text = fs::read_to_string(path).map_err(|e| format!("Couldn't read {}: {e}", path.display()))?;
    let mut c = parse(&text)?;
    c.file = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    if c.at_unix.is_none() {
        c.at_unix = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64);
    }
    Ok(c)
}

pub fn parse(text: &str) -> Result<CheckIn, String> {
    let text = text.trim_start_matches('\u{feff}').trim();
    let v: Value = serde_json::from_str(text).map_err(|_| "That isn't a Kakusei check-in file.".to_string())?;
    let obj = v.as_object().ok_or("That isn't a Kakusei check-in file.")?;
    if obj.get("kakusei").and_then(Value::as_str) != Some("checkin") {
        return Err("That isn't a Kakusei check-in file.".into());
    }
    let text_of = |k: &str| -> Option<String> {
        match obj.get(k)? {
            Value::String(s) => Some(s.trim().to_string()).filter(|s| !s.is_empty()),
            Value::Number(n) => Some(n.to_string()),
            Value::Bool(b) => Some(b.to_string()),
            _ => None,
        }
    };
    Ok(CheckIn {
        device: text_of("device"),
        model: text_of("model"),
        ios_version: text_of("ios"),
        battery_percent: text_of("battery").and_then(|b| percent(&b)),
        charging: text_of("charging").and_then(|c| yes_no(&c)),
        wifi: text_of("wifi"),
        at_unix: text_of("date").and_then(|d| iso8601(&d)),
        file: String::new(),
    })
}

/// "85", "85.0", "85%" or "0.85" → 85.
fn percent(s: &str) -> Option<u8> {
    let n: f64 = s.trim().trim_end_matches('%').trim().replace(',', ".").parse().ok()?;
    let n = if n > 0.0 && n <= 1.0 && s.contains('.') { n * 100.0 } else { n };
    (0.0..=100.0).contains(&n).then(|| n.round() as u8)
}

fn yes_no(s: &str) -> Option<bool> {
    match s.trim().to_ascii_lowercase().as_str() {
        "yes" | "true" | "1" | "on" => Some(true),
        "no" | "false" | "0" | "off" => Some(false),
        _ => None,
    }
}

/// "2026-12-06T21:05:00-05:00" / "...Z" / "...+0100" → unix seconds. Anything else → None.
fn iso8601(s: &str) -> Option<i64> {
    let s = s.trim();
    if s.len() < 19 || s.as_bytes()[10] != b'T' {
        return None;
    }
    let days = super::days_from_date(&s[..10])?;
    let t: Vec<i64> = s[11..19].split(':').map(|p| p.parse().ok()).collect::<Option<_>>()?;
    let (h, m, sec) = (t[0], t[1], t[2]);
    let mut rest = &s[19..];
    if let Some(r) = rest.strip_prefix('.') {
        rest = r.trim_start_matches(|c: char| c.is_ascii_digit());
    }
    let offset = match rest {
        "" | "Z" | "z" => 0,
        r if r.starts_with('+') || r.starts_with('-') => {
            let sign = if r.starts_with('-') { -1 } else { 1 };
            let digits: String = r[1..].chars().filter(|c| c.is_ascii_digit()).collect();
            if digits.len() != 4 {
                return None;
            }
            let oh: i64 = digits[..2].parse().ok()?;
            let om: i64 = digits[2..].parse().ok()?;
            sign * (oh * 3600 + om * 60)
        }
        _ => return None,
    };
    Some(days * 86_400 + h * 3600 + m * 60 + sec - offset)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_what_shortcuts_writes() {
        let c = parse(
            r#"{"kakusei":"checkin","device":"Sam’s iPhone","model":"iPhone","ios":"26.1","battery":"64","charging":"Yes","wifi":"Home","date":"2026-12-06T21:05:00-05:00"}"#,
        )
        .unwrap();
        assert_eq!(c.device.as_deref(), Some("Sam’s iPhone"));
        assert_eq!(c.battery_percent, Some(64));
        assert_eq!(c.charging, Some(true));
        assert_eq!(c.wifi.as_deref(), Some("Home"));
        assert_eq!(c.at_unix, Some(1_796_609_100)); // 2026-12-07T02:05:00Z
    }

    #[test]
    fn lenient_values() {
        assert_eq!(percent("0.85"), Some(85));
        assert_eq!(percent("85%"), Some(85));
        assert_eq!(percent("85,0"), Some(85));
        assert_eq!(percent("140"), None);
        assert_eq!(yes_no("No"), Some(false));
        assert_eq!(yes_no("maybe"), None);
        assert_eq!(iso8601("Dec 6, 2026 at 9:05 PM"), None);
        assert_eq!(iso8601("1970-01-01T00:00:10Z"), Some(10));
        assert_eq!(iso8601("1970-01-01T01:00:00.123+0100"), Some(0));
        // Missing keys and empty values are fine.
        let c = parse(r#"{"kakusei":"checkin","battery":"","wifi":""}"#).unwrap();
        assert_eq!((c.battery_percent, c.wifi), (None, None));
    }

    #[test]
    fn rejects_other_files() {
        assert!(parse(r#"{"hello":"world"}"#).is_err());
        assert!(parse("not json").is_err());
    }

    #[test]
    fn reads_a_folder_newest_first_and_skips_junk() {
        let dir = tempfile::tempdir().unwrap();
        let w = |n: &str, s: &str| fs::write(dir.path().join(n), s).unwrap();
        w("a.json", r#"{"kakusei":"checkin","battery":"50","date":"2026-12-01T10:00:00Z"}"#);
        w("b.json", r#"{"kakusei":"checkin","battery":"70","date":"2026-12-05T10:00:00Z"}"#);
        w("c.json", "garbage");
        w("d.png", "x");
        let list = read_folder(dir.path());
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].battery_percent, Some(70));
        assert_eq!(list[0].file, "b.json");
    }
}
