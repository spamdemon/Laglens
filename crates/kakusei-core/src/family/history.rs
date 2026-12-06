//! Recent browsing history of this Windows account, for the Family page.
//!
//! Reads a copy of each browser's own history database (the browser keeps the
//! original locked while it runs), so nothing in the browser is changed.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub browser: String,
    pub title: String,
    pub url: String,
    pub site: String,
    pub visited_unix: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryResult {
    pub entries: Vec<HistoryEntry>,
    /// Browsers whose history was read.
    pub browsers: Vec<String>,
    /// Browsers that were found but couldn't be read.
    pub unreadable: Vec<String>,
}

/// Microseconds between 1601-01-01 (Chromium's epoch) and 1970-01-01.
const CHROMIUM_EPOCH_OFFSET_US: i64 = 11_644_473_600_000_000;

#[derive(Clone, Copy)]
enum Kind {
    Chromium,
    Firefox,
}

/// (browser name, kind, history database files)
fn sources() -> Vec<(&'static str, Kind, Vec<PathBuf>)> {
    let local = dirs::data_local_dir();
    let roaming = dirs::data_dir();
    let chromium = |sub: &[&str]| -> Vec<PathBuf> {
        let Some(base) = &local else { return vec![] };
        let mut dir = base.clone();
        for s in sub {
            dir.push(s);
        }
        profiles(&dir, "History")
    };
    let firefox = roaming
        .map(|r| profiles(&r.join("Mozilla").join("Firefox").join("Profiles"), "places.sqlite"))
        .unwrap_or_default();
    vec![
        ("Chrome", Kind::Chromium, chromium(&["Google", "Chrome", "User Data"])),
        ("Edge", Kind::Chromium, chromium(&["Microsoft", "Edge", "User Data"])),
        ("Brave", Kind::Chromium, chromium(&["BraveSoftware", "Brave-Browser", "User Data"])),
        ("Firefox", Kind::Firefox, firefox),
    ]
}

/// `dir/<profile>/<file>` for every profile folder that has one.
fn profiles(dir: &Path, file: &str) -> Vec<PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else { return vec![] };
    entries
        .flatten()
        .map(|e| e.path().join(file))
        .filter(|p| p.is_file())
        .collect()
}

pub fn recent(days: u32, limit: usize) -> HistoryResult {
    let since = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) - days as i64 * 86_400;
    let mut out = HistoryResult::default();
    for (browser, kind, files) in sources() {
        if files.is_empty() {
            continue;
        }
        let mut ok = false;
        for f in files {
            if let Ok(mut e) = read_db(&f, kind, browser, since, limit) {
                ok = true;
                out.entries.append(&mut e);
            }
        }
        if ok {
            out.browsers.push(browser.to_string());
        } else {
            out.unreadable.push(browser.to_string());
        }
    }
    out.entries.sort_by_key(|e| std::cmp::Reverse(e.visited_unix));
    out.entries = collapse(out.entries);
    out.entries.truncate(limit);
    out
}

/// Copies the database (and its write-ahead log) and reads the copy.
fn read_db(path: &Path, kind: Kind, browser: &str, since_unix: i64, limit: usize) -> Result<Vec<HistoryEntry>, String> {
    let tmp = std::env::temp_dir().join(format!("kakusei-history-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let result = (|| {
        let name = path.file_name().ok_or("bad path")?;
        let copy = tmp.join(name);
        std::fs::copy(path, &copy).map_err(|e| e.to_string())?;
        for suffix in ["-wal", "-journal"] {
            let side = PathBuf::from(format!("{}{suffix}", path.display()));
            if side.is_file() {
                let _ = std::fs::copy(&side, tmp.join(format!("{}{suffix}", name.to_string_lossy())));
            }
        }
        let db = Connection::open_with_flags(&copy, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX)
            .map_err(|e| e.to_string())?;
        query(&db, kind, browser, since_unix, limit)
    })();
    let _ = std::fs::remove_dir_all(&tmp);
    result
}

fn query(db: &Connection, kind: Kind, browser: &str, since_unix: i64, limit: usize) -> Result<Vec<HistoryEntry>, String> {
    let (sql, since) = match kind {
        Kind::Chromium => (
            "SELECT u.url, COALESCE(u.title, ''), v.visit_time FROM visits v JOIN urls u ON u.id = v.url \
             WHERE v.visit_time > ?1 ORDER BY v.visit_time DESC LIMIT ?2",
            since_unix * 1_000_000 + CHROMIUM_EPOCH_OFFSET_US,
        ),
        Kind::Firefox => (
            "SELECT p.url, COALESCE(p.title, ''), v.visit_date FROM moz_historyvisits v JOIN moz_places p ON p.id = v.place_id \
             WHERE v.visit_date > ?1 ORDER BY v.visit_date DESC LIMIT ?2",
            since_unix * 1_000_000,
        ),
    };
    let mut stmt = db.prepare(sql).map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(rusqlite::params![since, limit as i64 * 4], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?))
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for (url, title, t) in rows.flatten() {
        if !(url.starts_with("http://") || url.starts_with("https://")) {
            continue; // skip chrome://, about:, file: and extension pages
        }
        let micros = match kind {
            Kind::Chromium => t - CHROMIUM_EPOCH_OFFSET_US,
            Kind::Firefox => t,
        };
        out.push(HistoryEntry {
            browser: browser.to_string(),
            site: site_of(&url),
            title,
            url,
            visited_unix: micros / 1_000_000,
        });
    }
    Ok(out)
}

/// "https://www.youtube.com/watch?v=1" → "youtube.com".
pub fn site_of(url: &str) -> String {
    let rest = url.split("://").nth(1).unwrap_or(url);
    let host = rest.split(['/', '?', '#']).next().unwrap_or("");
    let host = host.rsplit('@').next().unwrap_or(host);
    let host = host.split(':').next().unwrap_or(host).to_ascii_lowercase();
    host.strip_prefix("www.").map(str::to_string).unwrap_or(host)
}

/// Pages reloaded or revisited within a minute show once.
fn collapse(entries: Vec<HistoryEntry>) -> Vec<HistoryEntry> {
    let mut out: Vec<HistoryEntry> = Vec::with_capacity(entries.len());
    for e in entries {
        if let Some(last) = out.last() {
            if last.url == e.url && (last.visited_unix - e.visited_unix).abs() < 60 {
                continue;
            }
        }
        out.push(e);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chromium_db(rows: &[(&str, &str, i64)]) -> Connection {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT);
             CREATE TABLE visits (id INTEGER PRIMARY KEY, url INTEGER, visit_time INTEGER);",
        )
        .unwrap();
        for (i, (url, title, unix)) in rows.iter().enumerate() {
            db.execute("INSERT INTO urls (id, url, title) VALUES (?1, ?2, ?3)", rusqlite::params![i as i64 + 1, url, title]).unwrap();
            db.execute(
                "INSERT INTO visits (url, visit_time) VALUES (?1, ?2)",
                rusqlite::params![i as i64 + 1, unix * 1_000_000 + CHROMIUM_EPOCH_OFFSET_US],
            )
            .unwrap();
        }
        db
    }

    #[test]
    fn reads_chromium_history_newest_first_skipping_internal_pages() {
        let db = chromium_db(&[
            ("https://www.youtube.com/watch?v=1", "Video", 1_000_000),
            ("chrome://settings", "Settings", 1_000_100),
            ("https://old.example.com/", "Old", 10),
            ("https://news.example.org/a", "News", 1_000_200),
        ]);
        let e = query(&db, Kind::Chromium, "Chrome", 900_000, 100).unwrap();
        assert_eq!(e.len(), 2);
        assert_eq!(e[0].site, "news.example.org");
        assert_eq!(e[0].visited_unix, 1_000_200);
        assert_eq!(e[1].site, "youtube.com");
        assert_eq!(e[1].browser, "Chrome");
    }

    #[test]
    fn reads_firefox_history() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(
            "CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT);
             CREATE TABLE moz_historyvisits (id INTEGER PRIMARY KEY, place_id INTEGER, visit_date INTEGER);
             INSERT INTO moz_places VALUES (1, 'https://example.com/x', NULL);
             INSERT INTO moz_historyvisits (place_id, visit_date) VALUES (1, 2000000000000);",
        )
        .unwrap();
        let e = query(&db, Kind::Firefox, "Firefox", 1_000, 10).unwrap();
        assert_eq!(e.len(), 1);
        assert_eq!((e[0].title.as_str(), e[0].visited_unix), ("", 2_000_000));
    }

    #[test]
    fn reads_a_copy_of_a_database_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("History");
        {
            let db = Connection::open(&path).unwrap();
            db.execute_batch(
                "CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT);
                 CREATE TABLE visits (id INTEGER PRIMARY KEY, url INTEGER, visit_time INTEGER);",
            )
            .unwrap();
            db.execute("INSERT INTO urls VALUES (1, 'https://a.com/', 'A')", []).unwrap();
            db.execute("INSERT INTO visits (url, visit_time) VALUES (1, ?1)", [5_000_000_000_000 + CHROMIUM_EPOCH_OFFSET_US]).unwrap();
        }
        let e = read_db(&path, Kind::Chromium, "Edge", 0, 10).unwrap();
        assert_eq!(e[0].url, "https://a.com/");
    }

    #[test]
    fn sites_and_collapsing() {
        assert_eq!(site_of("https://www.YouTube.com/watch?v=1"), "youtube.com");
        assert_eq!(site_of("http://user@host.example:8080/x"), "host.example");
        let e = |url: &str, t: i64| HistoryEntry { browser: "C".into(), title: String::new(), url: url.into(), site: String::new(), visited_unix: t };
        let c = collapse(vec![e("https://a/", 100), e("https://a/", 80), e("https://b/", 70), e("https://a/", 10)]);
        assert_eq!(c.iter().map(|x| x.visited_unix).collect::<Vec<_>>(), vec![100, 70, 10]);
    }
}
