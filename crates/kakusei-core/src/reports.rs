//! Compact report files: a whole scan (PC, iPhone or network) in one small
//! file you can keep, compare later or send to someone helping you.
//! Saved to Documents\Kakusei Reports as minified JSON.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ReportKind {
    Pc,
    Phone,
    Network,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportFile {
    /// Always "kakusei-report", so other JSON files aren't mistaken for one.
    pub format: String,
    pub kind: ReportKind,
    pub app_version: String,
    pub saved_at_unix: u64,
    pub report: Value,
}

pub fn folder() -> PathBuf {
    if let Ok(dir) = std::env::var("KAKUSEI_REPORTS_DIR") {
        return PathBuf::from(dir);
    }
    dirs::document_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(std::env::temp_dir)
        .join("Kakusei Reports")
}

/// File-name friendly: "Sam’s iPhone!" → "Sams-iPhone".
fn slug(label: &str) -> String {
    let s: String = label
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let s = s.split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-");
    if s.is_empty() { "report".into() } else { s.chars().take(40).collect() }
}

/// Saves a report and returns where it went.
pub fn save(kind: ReportKind, label: &str, report: Value) -> Result<PathBuf, String> {
    save_in(&folder(), kind, label, report)
}

pub fn save_in(dir: &Path, kind: ReportKind, label: &str, report: Value) -> Result<PathBuf, String> {
    if !report.is_object() {
        return Err("Nothing to save yet: run a scan first.".into());
    }
    std::fs::create_dir_all(dir).map_err(|e| format!("Couldn't create {}: {e}", dir.display()))?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let days = (now / 86_400) as i64;
    let (y, m, d) = civil(days);
    let prefix = match kind {
        ReportKind::Pc => "PC",
        ReportKind::Phone => "iPhone",
        ReportKind::Network => "Network",
    };
    let base = format!("{prefix}-{}-{y:04}-{m:02}-{d:02}", slug(label));
    let mut path = dir.join(format!("{base}.kakusei"));
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{base}-{n}.kakusei"));
        n += 1;
    }
    let file = ReportFile {
        format: "kakusei-report".into(),
        kind,
        app_version: crate::VERSION.into(),
        saved_at_unix: now,
        report,
    };
    let json = serde_json::to_vec(&file).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| format!("Couldn't save {}: {e}", path.display()))?;
    Ok(path)
}

/// Reads a report file back (for opening or comparing).
pub fn open(path: &Path) -> Result<ReportFile, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("Couldn't open {}: {e}", path.display()))?;
    let file: ReportFile = serde_json::from_slice(&bytes).map_err(|_| "That isn't a Kakusei report.".to_string())?;
    if file.format != "kakusei-report" {
        return Err("That isn't a Kakusei report.".into());
    }
    Ok(file)
}

/// A Unix time as UTC ISO 8601, like Roblox writes it ("2026-12-07T21:05:40Z").
pub(crate) fn iso_utc(unix: i64) -> String {
    let (y, m, d) = civil(unix.div_euclid(86_400));
    let s = unix.rem_euclid(86_400);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", s / 3600, s / 60 % 60, s % 60)
}

/// (year, month, day) for days since 1970-01-01.
pub(crate) fn civil(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn iso_dates() {
        assert_eq!(iso_utc(0), "1970-01-01T00:00:00Z");
        assert_eq!(iso_utc(1_796_677_200), "2026-12-07T21:00:00Z");
        assert_eq!(iso_utc(951_825_599), "2000-02-29T11:59:59Z");
    }

    #[test]
    fn saves_compact_and_reads_back() {
        let dir = tempfile::tempdir().unwrap();
        let r = serde_json::json!({ "score": 87, "findings": [] });
        let p1 = save_in(dir.path(), ReportKind::Phone, "Sam’s iPhone!", r.clone()).unwrap();
        let p2 = save_in(dir.path(), ReportKind::Phone, "Sam’s iPhone!", r.clone()).unwrap();
        let name = p1.file_name().unwrap().to_string_lossy().to_string();
        assert!(name.starts_with("iPhone-Sam-s-iPhone-") && name.ends_with(".kakusei"), "{name}");
        assert_ne!(p1, p2, "never overwrites");
        let text = std::fs::read_to_string(&p1).unwrap();
        assert!(!text.contains('\n'), "compact");
        let back = open(&p1).unwrap();
        assert_eq!(back.kind, ReportKind::Phone);
        assert_eq!(back.report["score"], 87);
        assert!(save_in(dir.path(), ReportKind::Pc, "x", Value::Null).is_err());
        std::fs::write(dir.path().join("other.json"), "{}").unwrap();
        assert!(open(&dir.path().join("other.json")).is_err());
    }

    #[test]
    fn calendar() {
        assert_eq!(civil(0), (1970, 1, 1));
        assert_eq!(civil(20_793), (2026, 12, 6));
        assert_eq!(civil(11_016), (2000, 2, 29));
        assert_eq!(slug("   "), "report");
    }
}
