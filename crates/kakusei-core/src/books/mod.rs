//! Books: a writing studio for novels, stories and anything long.
//!
//! - Each book is a folder in Kakusei's data folder (`books\<id>\book.json`)
//!   holding its chapters, notes (characters, places, research), a word goal
//!   and how many words were written each day.
//! - Chapters keep their own versions: one every 15 minutes of writing, and
//!   any the writer saves by hand, 50 per chapter. Restoring one first keeps
//!   the current text as a version, so nothing is lost.
//! - Deleted chapters and books wait in Trash for 30 days, and a copy of
//!   each book is kept for each of its last 7 writing days.
//! - Files are saved as Word (standard manuscript format), EPUB, a web page,
//!   Markdown or plain text, and .txt, .md and .docx files can be imported.
//!
//! Books are the user's own writing, not changes to the PC, so they aren't in
//! the change log. They're stored as plain files (the Journal is the place for
//! private, encrypted writing), and neither their text nor their titles go to
//! Ask Kakusei: it only gets counts.

pub mod doc;
pub mod export;
pub mod import;
pub mod share;
mod zip;

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::changes::{data_dir, now_unix};
use export::{Format, Manuscript};

pub const MAX_BOOKS: usize = 500;
pub const MAX_CHAPTERS: usize = 1000;
pub const MAX_NOTES: usize = 2000;
pub const MAX_TITLE: usize = 200;
pub const MAX_SYNOPSIS: usize = 2000;
pub const MAX_NOTE: usize = 100_000;
pub const VERSIONS_KEPT: usize = 50;
pub const TRASH_DAYS: u64 = 30;
pub const BACKUPS_KEPT: usize = 7;
const AUTO_VERSION_EVERY: u64 = 15 * 60;
const DAYS_KEPT: usize = 800;
const FORMAT: u32 = 1;

pub const STATUSES: [&str; 3] = ["draft", "revised", "done"];
pub const NOTE_KINDS: [&str; 4] = ["character", "place", "research", "other"];

static LOCK: Mutex<()> = Mutex::new(());

fn lock() -> std::sync::MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn dir() -> PathBuf {
    data_dir().join("books")
}

fn book_dir(id: &str) -> PathBuf {
    dir().join(id)
}

fn book_path(id: &str) -> PathBuf {
    book_dir(id).join("book.json")
}

fn versions_path(id: &str, chapter: &str) -> PathBuf {
    book_dir(id).join("versions").join(format!("{chapter}.json"))
}

fn new_id() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

/// Ids come from the page; only Kakusei's own (32 hex digits) are used in paths.
fn check_id(id: &str) -> Result<(), String> {
    if id.len() == 32 && id.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err("That book or chapter doesn't exist.".into())
    }
}

fn valid_day(day: &str) -> Result<(), String> {
    let ok = day.len() == 10
        && day.as_bytes()[4] == b'-'
        && day.as_bytes()[7] == b'-'
        && day[0..4].parse::<u32>().is_ok_and(|y| (1900..=2200).contains(&y))
        && day[5..7].parse::<u32>().is_ok_and(|m| (1..=12).contains(&m))
        && day[8..10].parse::<u32>().is_ok_and(|d| (1..=31).contains(&d));
    if ok {
        Ok(())
    } else {
        Err("Internal error: bad date.".into())
    }
}

fn clean_line(s: &str, max: usize, what: &str) -> Result<String, String> {
    let t: String = s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let t = t.trim().to_string();
    if t.chars().count() > max {
        return Err(format!("Keep the {what} under {max} characters."));
    }
    Ok(t)
}

fn clean_text(s: &str, max: usize, what: &str) -> Result<String, String> {
    let t: String = s.chars().filter(|c| !c.is_control() || *c == '\n' || *c == '\t').collect();
    if t.chars().count() > max {
        return Err(format!("That {what} is too long: the most is {max} characters."));
    }
    Ok(t)
}

// ---------------------------------------------------------------- the file

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Goal {
    /// Words a day to aim for; 0 for none.
    pub daily_words: u32,
    /// The whole book's length to aim for; 0 for none.
    pub target_words: u32,
    /// `YYYY-MM-DD`, or empty.
    pub deadline: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredChapter {
    id: String,
    title: String,
    #[serde(default)]
    synopsis: String,
    #[serde(default = "draft")]
    status: String,
    content: Value,
    #[serde(default)]
    words: u32,
    created: u64,
    updated: u64,
    /// When it went to Trash.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    deleted: Option<u64>,
}

fn draft() -> String {
    "draft".into()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub updated: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Stored {
    kakusei_book: u32,
    id: String,
    title: String,
    #[serde(default)]
    author: String,
    created: u64,
    updated: u64,
    #[serde(default)]
    chapters: Vec<StoredChapter>,
    #[serde(default)]
    trash: Vec<StoredChapter>,
    #[serde(default)]
    notes: Vec<Note>,
    #[serde(default)]
    goal: Goal,
    /// Words added each day (`YYYY-MM-DD`); less when text was cut.
    #[serde(default)]
    days: BTreeMap<String, i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    deleted: Option<u64>,
}

fn read(id: &str) -> Result<Stored, String> {
    check_id(id)?;
    let bytes = fs::read(book_path(id)).map_err(|_| "That book doesn't exist.".to_string())?;
    serde_json::from_slice(&bytes).map_err(|_| "That book's file is damaged. Its daily copies are in its backups folder.".to_string())
}

fn write(s: &Stored) -> Result<(), String> {
    let d = book_dir(&s.id);
    fs::create_dir_all(&d).map_err(|e| format!("Couldn't save the book: {e}"))?;
    let p = book_path(&s.id);
    let tmp = p.with_extension("json.tmp");
    let text = serde_json::to_vec(s).map_err(|e| e.to_string())?;
    fs::write(&tmp, text).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save the book: {e}"))
}

/// Keeps one copy of the book per writing day, the last 7.
fn daily_backup(s: &Stored, day: &str) {
    let d = book_dir(&s.id).join("backups");
    let p = d.join(format!("{day}.json"));
    if p.exists() || fs::create_dir_all(&d).is_err() {
        return;
    }
    if let Ok(text) = serde_json::to_vec(s) {
        let _ = fs::write(&p, text);
    }
    let mut days: Vec<PathBuf> = fs::read_dir(&d).map(|r| r.filter_map(|e| e.ok().map(|e| e.path())).collect()).unwrap_or_default();
    days.sort();
    while days.len() > BACKUPS_KEPT {
        let _ = fs::remove_file(days.remove(0));
    }
}

fn find<'a>(s: &'a mut Stored, chapter: &str) -> Result<&'a mut StoredChapter, String> {
    check_id(chapter)?;
    s.chapters.iter_mut().find(|c| c.id == chapter).ok_or_else(|| "That chapter doesn't exist.".to_string())
}

// ---------------------------------------------------------------- what the page sees

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookSummary {
    pub id: String,
    pub title: String,
    pub author: String,
    pub words: u32,
    pub chapters: usize,
    pub updated: u64,
    pub deleted: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Library {
    pub books: Vec<BookSummary>,
    pub trash: Vec<BookSummary>,
    /// Words added today across all books.
    pub today: i64,
    /// Days in a row with words added, up to today (or yesterday, if today has none yet).
    pub streak: u32,
    pub total_words: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterInfo {
    pub id: String,
    pub title: String,
    pub synopsis: String,
    pub status: String,
    pub words: u32,
    pub updated: u64,
    pub deleted: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayWords {
    pub day: String,
    pub words: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookView {
    pub id: String,
    pub title: String,
    pub author: String,
    pub created: u64,
    pub updated: u64,
    pub words: u32,
    pub chapters: Vec<ChapterInfo>,
    pub trash: Vec<ChapterInfo>,
    pub notes: Vec<Note>,
    pub goal: Goal,
    pub today: i64,
    pub streak: u32,
    /// The last 30 days, oldest first.
    pub days: Vec<DayWords>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Chapter {
    pub id: String,
    pub title: String,
    pub content: Value,
    pub words: u32,
    pub updated: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Saved {
    pub words: u32,
    pub book_words: u32,
    pub today: i64,
    pub updated: u64,
    /// When this save also kept a version (every 15 minutes of writing).
    pub versioned: bool,
}

fn info(c: &StoredChapter) -> ChapterInfo {
    ChapterInfo { id: c.id.clone(), title: c.title.clone(), synopsis: c.synopsis.clone(), status: c.status.clone(), words: c.words, updated: c.updated, deleted: c.deleted }
}

fn book_words(s: &Stored) -> u32 {
    s.chapters.iter().map(|c| c.words).sum()
}

fn summary(s: &Stored) -> BookSummary {
    BookSummary { id: s.id.clone(), title: s.title.clone(), author: s.author.clone(), words: book_words(s), chapters: s.chapters.len(), updated: s.updated, deleted: s.deleted }
}

/// The day before `YYYY-MM-DD`.
fn prev_day(day: &str) -> String {
    let (y, m, d) = (day[0..4].parse::<i64>().unwrap_or(2000), day[5..7].parse::<i64>().unwrap_or(1), day[8..10].parse::<i64>().unwrap_or(1));
    let n = days_from_civil(y, m, d) - 1;
    let (y, m, d) = crate::reports::civil(n);
    format!("{y:04}-{m:02}-{d:02}")
}

fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn streak(days: &BTreeMap<String, i64>, today: &str) -> u32 {
    let mut d = today.to_string();
    if days.get(&d).copied().unwrap_or(0) <= 0 {
        d = prev_day(&d);
    }
    let mut n = 0;
    while days.get(&d).copied().unwrap_or(0) > 0 && n < 100_000 {
        n += 1;
        d = prev_day(&d);
    }
    n
}

fn view(s: &Stored, day: &str) -> BookView {
    let mut days = Vec::with_capacity(30);
    let mut d = day.to_string();
    for _ in 0..30 {
        days.push(DayWords { day: d.clone(), words: s.days.get(&d).copied().unwrap_or(0) });
        d = prev_day(&d);
    }
    days.reverse();
    BookView {
        id: s.id.clone(),
        title: s.title.clone(),
        author: s.author.clone(),
        created: s.created,
        updated: s.updated,
        words: book_words(s),
        chapters: s.chapters.iter().map(info).collect(),
        trash: s.trash.iter().map(info).collect(),
        notes: s.notes.clone(),
        goal: s.goal.clone(),
        today: s.days.get(day).copied().unwrap_or(0),
        streak: streak(&s.days, day),
        days,
    }
}

fn all_books() -> Vec<Stored> {
    let Ok(entries) = fs::read_dir(dir()) else { return Vec::new() };
    entries.filter_map(|e| e.ok()).filter_map(|e| e.file_name().to_str().map(String::from)).filter(|n| check_id(n).is_ok()).filter_map(|id| read(&id).ok()).collect()
}

// ---------------------------------------------------------------- the library

pub fn library(day: &str) -> Result<Library, String> {
    valid_day(day)?;
    let _g = lock();
    let now = now_unix();
    let mut books = Vec::new();
    let mut trash = Vec::new();
    let mut days: BTreeMap<String, i64> = BTreeMap::new();
    for mut s in all_books() {
        // Books in Trash for 30 days are deleted for good; so are old deleted chapters.
        if s.deleted.is_some_and(|d| now.saturating_sub(d) > TRASH_DAYS * 86_400) {
            let _ = fs::remove_dir_all(book_dir(&s.id));
            continue;
        }
        let before = s.trash.len();
        s.trash.retain(|c| c.deleted.is_none_or(|d| now.saturating_sub(d) <= TRASH_DAYS * 86_400));
        if s.trash.len() != before {
            write(&s)?;
        }
        for (d, w) in &s.days {
            *days.entry(d.clone()).or_default() += w;
        }
        if s.deleted.is_some() {
            trash.push(summary(&s));
        } else {
            books.push(summary(&s));
        }
    }
    books.sort_by_key(|b| std::cmp::Reverse(b.updated));
    trash.sort_by_key(|b| std::cmp::Reverse(b.deleted));
    Ok(Library { total_words: books.iter().map(|b| b.words).sum(), today: days.get(day).copied().unwrap_or(0), streak: streak(&days, day), books, trash })
}

/// Words added each day across all books, for the calendar: days `from..=to`
/// (`YYYY-MM-DD`) that have any. Counts only.
pub fn words_by_day(from: &str, to: &str) -> Vec<DayWords> {
    let _g = lock();
    let mut days: BTreeMap<String, i64> = BTreeMap::new();
    for s in all_books() {
        for (d, w) in s.days.range(from.to_string()..=to.to_string()) {
            *days.entry(d.clone()).or_default() += w;
        }
    }
    days.into_iter().filter(|(_, w)| *w > 0).map(|(day, words)| DayWords { day, words }).collect()
}

fn new_chapter(title: &str, content: Value, words: u32) -> StoredChapter {
    let now = now_unix();
    StoredChapter { id: new_id(), title: title.to_string(), synopsis: String::new(), status: draft(), content, words, created: now, updated: now, deleted: None }
}

pub fn create(title: &str, author: &str, day: &str) -> Result<BookView, String> {
    valid_day(day)?;
    let title = clean_line(title, MAX_TITLE, "title")?;
    let author = clean_line(author, MAX_TITLE, "author's name")?;
    let _g = lock();
    if all_books().len() >= MAX_BOOKS {
        return Err(format!("You have {MAX_BOOKS} books, the most Kakusei keeps. Delete one to start another."));
    }
    let now = now_unix();
    let s = Stored {
        kakusei_book: FORMAT,
        id: new_id(),
        title: if title.is_empty() { "Untitled book".into() } else { title },
        author,
        created: now,
        updated: now,
        chapters: vec![new_chapter("Chapter 1", doc::empty(), 0)],
        trash: Vec::new(),
        notes: Vec::new(),
        goal: Goal::default(),
        days: BTreeMap::new(),
        deleted: None,
    };
    write(&s)?;
    Ok(view(&s, day))
}

pub fn open(id: &str, day: &str) -> Result<BookView, String> {
    valid_day(day)?;
    let _g = lock();
    let s = read(id)?;
    if s.deleted.is_some() {
        return Err("That book is in Trash. Restore it to open it.".into());
    }
    Ok(view(&s, day))
}

fn change<T>(id: &str, day: &str, f: impl FnOnce(&mut Stored) -> Result<T, String>) -> Result<(T, BookView), String> {
    valid_day(day)?;
    let _g = lock();
    let mut s = read(id)?;
    if s.deleted.is_some() {
        return Err("That book is in Trash. Restore it to change it.".into());
    }
    let out = f(&mut s)?;
    s.updated = now_unix();
    write(&s)?;
    Ok((out, view(&s, day)))
}

pub fn update_book(id: &str, title: &str, author: &str, goal: Goal, day: &str) -> Result<BookView, String> {
    let title = clean_line(title, MAX_TITLE, "title")?;
    let author = clean_line(author, MAX_TITLE, "author's name")?;
    if !goal.deadline.is_empty() {
        valid_day(&goal.deadline).map_err(|_| "Pick the deadline as a date.".to_string())?;
    }
    if goal.daily_words > 1_000_000 || goal.target_words > 100_000_000 {
        return Err("That goal is too big.".into());
    }
    change(id, day, |s| {
        s.title = if title.is_empty() { "Untitled book".into() } else { title };
        s.author = author;
        s.goal = goal;
        Ok(())
    })
    .map(|(_, v)| v)
}

/// Moves a book to Trash (kept 30 days).
pub fn delete_book(id: &str, day: &str) -> Result<Library, String> {
    {
        let _g = lock();
        let mut s = read(id)?;
        s.deleted = Some(now_unix());
        write(&s)?;
    }
    library(day)
}

pub fn restore_book(id: &str, day: &str) -> Result<Library, String> {
    {
        let _g = lock();
        let mut s = read(id)?;
        s.deleted = None;
        s.updated = now_unix();
        write(&s)?;
    }
    library(day)
}

/// Deletes a book in Trash for good (the page asks first).
pub fn purge_book(id: &str, day: &str) -> Result<Library, String> {
    {
        let _g = lock();
        let s = read(id)?;
        if s.deleted.is_none() {
            return Err("Move the book to Trash first.".into());
        }
        fs::remove_dir_all(book_dir(id)).map_err(|e| format!("Couldn't delete it: {e}"))?;
    }
    library(day)
}

// ---------------------------------------------------------------- chapters

pub fn chapter(id: &str, chapter: &str) -> Result<Chapter, String> {
    let _g = lock();
    let mut s = read(id)?;
    let c = find(&mut s, chapter)?;
    Ok(Chapter { id: c.id.clone(), title: c.title.clone(), content: c.content.clone(), words: c.words, updated: c.updated })
}

pub fn add_chapter(id: &str, title: &str, after: Option<&str>, day: &str) -> Result<(String, BookView), String> {
    let title = clean_line(title, MAX_TITLE, "chapter title")?;
    change(id, day, |s| {
        if s.chapters.len() >= MAX_CHAPTERS {
            return Err(format!("A book can have up to {MAX_CHAPTERS} chapters."));
        }
        let title = if title.is_empty() { format!("Chapter {}", s.chapters.len() + 1) } else { title };
        let c = new_chapter(&title, doc::empty(), 0);
        let cid = c.id.clone();
        let at = after.and_then(|a| s.chapters.iter().position(|c| c.id == a)).map(|i| i + 1).unwrap_or(s.chapters.len());
        s.chapters.insert(at, c);
        Ok(cid)
    })
}

/// Saves what the writer typed. Counts the words, adds the difference to
/// today's tally, and keeps a version every 15 minutes of writing.
pub fn save_chapter(id: &str, chapter: &str, content: &Value, day: &str) -> Result<Saved, String> {
    let blocks = doc::parse(content)?;
    let words = doc::words(&blocks);
    let clean = doc::to_json(&blocks);
    valid_day(day)?;
    let _g = lock();
    let mut s = read(id)?;
    if s.deleted.is_some() {
        return Err("That book is in Trash. Restore it to change it.".into());
    }
    let now = now_unix();
    let c = find(&mut s, chapter)?;
    if c.content == clean {
        return Ok(Saved { words, book_words: book_words(&s), today: s.days.get(day).copied().unwrap_or(0), updated: s.updated, versioned: false });
    }
    let before = c.words;
    let old = std::mem::replace(&mut c.content, clean);
    c.words = words;
    c.updated = now;
    let cid = c.id.clone();
    let delta = i64::from(words) - i64::from(before);
    *s.days.entry(day.to_string()).or_default() += delta;
    while s.days.len() > DAYS_KEPT {
        let first = s.days.keys().next().cloned().unwrap_or_default();
        s.days.remove(&first);
    }
    s.updated = now;
    // A version of the text as it was before this stretch of writing.
    let mut versions = read_versions(id, &cid);
    let versioned = versions.last().is_none_or(|v| now.saturating_sub(v.at) >= AUTO_VERSION_EVERY) && before > 0;
    if versioned {
        versions.push(StoredVersion { at: now, label: String::new(), words: before, content: old });
        write_versions(id, &cid, &mut versions)?;
    }
    write(&s)?;
    daily_backup(&s, day);
    Ok(Saved { words, book_words: book_words(&s), today: s.days.get(day).copied().unwrap_or(0), updated: now, versioned })
}

pub fn update_chapter(id: &str, chapter: &str, title: &str, synopsis: &str, status: &str, day: &str) -> Result<BookView, String> {
    let title = clean_line(title, MAX_TITLE, "chapter title")?;
    let synopsis = clean_text(synopsis, MAX_SYNOPSIS, "synopsis")?;
    if !STATUSES.contains(&status) {
        return Err("Internal error: unknown chapter status.".into());
    }
    change(id, day, |s| {
        let c = find(s, chapter)?;
        c.title = if title.is_empty() { "Untitled chapter".into() } else { title };
        c.synopsis = synopsis;
        c.status = status.to_string();
        Ok(())
    })
    .map(|(_, v)| v)
}

pub fn move_chapter(id: &str, chapter: &str, to: usize, day: &str) -> Result<BookView, String> {
    change(id, day, |s| {
        check_id(chapter)?;
        let from = s.chapters.iter().position(|c| c.id == chapter).ok_or("That chapter doesn't exist.")?;
        let c = s.chapters.remove(from);
        s.chapters.insert(to.min(s.chapters.len()), c);
        Ok(())
    })
    .map(|(_, v)| v)
}

/// Moves a chapter to the book's Trash (kept 30 days). A book keeps at least one chapter.
pub fn delete_chapter(id: &str, chapter: &str, day: &str) -> Result<BookView, String> {
    change(id, day, |s| {
        check_id(chapter)?;
        let at = s.chapters.iter().position(|c| c.id == chapter).ok_or("That chapter doesn't exist.")?;
        if s.chapters.len() == 1 {
            return Err("A book needs at least one chapter. Add another before deleting this one.".into());
        }
        let mut c = s.chapters.remove(at);
        c.deleted = Some(now_unix());
        s.trash.insert(0, c);
        Ok(())
    })
    .map(|(_, v)| v)
}

pub fn restore_chapter(id: &str, chapter: &str, day: &str) -> Result<BookView, String> {
    change(id, day, |s| {
        check_id(chapter)?;
        let at = s.trash.iter().position(|c| c.id == chapter).ok_or("That chapter isn't in Trash.")?;
        if s.chapters.len() >= MAX_CHAPTERS {
            return Err(format!("A book can have up to {MAX_CHAPTERS} chapters."));
        }
        let mut c = s.trash.remove(at);
        c.deleted = None;
        s.chapters.push(c);
        Ok(())
    })
    .map(|(_, v)| v)
}

// ---------------------------------------------------------------- notes

pub fn save_note(id: &str, note: Option<&str>, kind: &str, title: &str, body: &str, day: &str) -> Result<(String, BookView), String> {
    if !NOTE_KINDS.contains(&kind) {
        return Err("Internal error: unknown kind of note.".into());
    }
    let title = clean_line(title, MAX_TITLE, "note's name")?;
    let body = clean_text(body, MAX_NOTE, "note")?;
    change(id, day, |s| {
        let now = now_unix();
        let title = if title.is_empty() { "Untitled".to_string() } else { title };
        match note {
            Some(nid) => {
                let n = s.notes.iter_mut().find(|n| n.id == nid).ok_or("That note doesn't exist.")?;
                n.kind = kind.to_string();
                n.title = title;
                n.body = body;
                n.updated = now;
                Ok(nid.to_string())
            }
            None => {
                if s.notes.len() >= MAX_NOTES {
                    return Err(format!("A book can have up to {MAX_NOTES} notes."));
                }
                let n = Note { id: new_id(), kind: kind.to_string(), title, body, updated: now };
                let nid = n.id.clone();
                s.notes.push(n);
                Ok(nid)
            }
        }
    })
}

pub fn delete_note(id: &str, note: &str, day: &str) -> Result<BookView, String> {
    change(id, day, |s| {
        let at = s.notes.iter().position(|n| n.id == note).ok_or("That note doesn't exist.")?;
        s.notes.remove(at);
        Ok(())
    })
    .map(|(_, v)| v)
}

// ---------------------------------------------------------------- versions

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredVersion {
    at: u64,
    #[serde(default)]
    label: String,
    words: u32,
    content: Value,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionInfo {
    pub at: u64,
    pub label: String,
    pub words: u32,
}

fn read_versions(id: &str, chapter: &str) -> Vec<StoredVersion> {
    fs::read(versions_path(id, chapter)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write_versions(id: &str, chapter: &str, v: &mut Vec<StoredVersion>) -> Result<(), String> {
    // Keep the newest; labelled ones are dropped last.
    while v.len() > VERSIONS_KEPT {
        let at = v.iter().position(|x| x.label.is_empty()).unwrap_or(0);
        v.remove(at);
    }
    let p = versions_path(id, chapter);
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(|e| format!("Couldn't save the version: {e}"))?;
    }
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, serde_json::to_vec(v).map_err(|e| e.to_string())?).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save the version: {e}"))
}

pub fn versions(id: &str, chapter: &str) -> Result<Vec<VersionInfo>, String> {
    let _g = lock();
    let mut s = read(id)?;
    find(&mut s, chapter)?;
    let mut list: Vec<VersionInfo> = read_versions(id, chapter).into_iter().map(|v| VersionInfo { at: v.at, label: v.label, words: v.words }).collect();
    list.reverse();
    Ok(list)
}

/// Keeps the chapter as it is now, with a name the writer gives it.
pub fn save_version(id: &str, chapter: &str, label: &str) -> Result<Vec<VersionInfo>, String> {
    let label = clean_line(label, 80, "version's name")?;
    {
        let _g = lock();
        let mut s = read(id)?;
        let c = find(&mut s, chapter)?;
        let (content, words) = (c.content.clone(), c.words);
        let mut v = read_versions(id, chapter);
        let at = now_unix().max(v.last().map(|l| l.at + 1).unwrap_or(0));
        v.push(StoredVersion { at, label: if label.is_empty() { "Saved by hand".into() } else { label }, words, content });
        write_versions(id, chapter, &mut v)?;
    }
    versions(id, chapter)
}

pub fn version(id: &str, chapter: &str, at: u64) -> Result<Value, String> {
    let _g = lock();
    let mut s = read(id)?;
    find(&mut s, chapter)?;
    read_versions(id, chapter).into_iter().find(|v| v.at == at).map(|v| v.content).ok_or_else(|| "That version doesn't exist.".to_string())
}

/// Puts a version back. The text as it is now is kept as a version first.
pub fn restore_version(id: &str, chapter: &str, at: u64, day: &str) -> Result<Chapter, String> {
    valid_day(day)?;
    let _g = lock();
    let mut s = read(id)?;
    let mut v = read_versions(id, chapter);
    let old = v.iter().find(|x| x.at == at).cloned().ok_or("That version doesn't exist.")?;
    let c = find(&mut s, chapter)?;
    let now = now_unix().max(v.last().map(|l| l.at + 1).unwrap_or(0));
    v.push(StoredVersion { at: now, label: "Before restoring".into(), words: c.words, content: c.content.clone() });
    c.content = old.content;
    c.words = old.words;
    c.updated = now;
    let out = Chapter { id: c.id.clone(), title: c.title.clone(), content: c.content.clone(), words: c.words, updated: c.updated };
    write_versions(id, chapter, &mut v)?;
    s.updated = now;
    write(&s)?;
    Ok(out)
}

// ---------------------------------------------------------------- files

fn manuscript(s: &Stored) -> Manuscript {
    Manuscript {
        id: s.id.clone(),
        title: s.title.clone(),
        author: s.author.clone(),
        updated: s.updated,
        chapters: s.chapters.iter().map(|c| (c.title.clone(), doc::parse(&c.content).unwrap_or_default())).collect(),
    }
}

/// The book as a file: its suggested name and bytes.
pub fn export(id: &str, format: &str) -> Result<(String, Vec<u8>), String> {
    let f = Format::parse(format)?;
    let _g = lock();
    let s = read(id)?;
    Ok((export::file_name(&s.title, f), export::export(&manuscript(&s), f)))
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub book: BookView,
    pub chapters: usize,
    pub words: u32,
}

/// Imports a file: into a new book, or as chapters at the end of one.
pub fn import_file(id: Option<&str>, name: &str, bytes: &[u8], day: &str) -> Result<ImportResult, String> {
    valid_day(day)?;
    let imported = import::import(name, bytes)?;
    let chapters: Vec<StoredChapter> = imported
        .chapters
        .iter()
        .map(|(t, blocks)| {
            let title = clean_line(t, MAX_TITLE, "chapter title").unwrap_or_default();
            new_chapter(if title.is_empty() { "Untitled chapter" } else { &title }, doc::to_json(blocks), doc::words(blocks))
        })
        .collect();
    let added = chapters.len();
    let words: u32 = chapters.iter().map(|c| c.words).sum();
    // Check the size the editor will hold.
    for c in &chapters {
        doc::parse(&c.content)?;
    }
    let book = match id {
        Some(id) => {
            change(id, day, |s| {
                if s.chapters.len() + chapters.len() > MAX_CHAPTERS {
                    return Err(format!("A book can have up to {MAX_CHAPTERS} chapters."));
                }
                s.chapters.extend(chapters);
                Ok(())
            })?
            .1
        }
        None => {
            let stem = name.rsplit(['/', '\\']).next().unwrap_or(name);
            let stem = stem.rsplit_once('.').map(|(s, _)| s).unwrap_or(stem);
            let title = imported.title.clone().unwrap_or_else(|| stem.to_string());
            let v = create(&title, "", day)?;
            let (_, v) = change(&v.id, day, |s| {
                if chapters.len() > MAX_CHAPTERS {
                    return Err(format!("A book can have up to {MAX_CHAPTERS} chapters."));
                }
                s.chapters = chapters;
                Ok(())
            })?;
            v
        }
    };
    Ok(ImportResult { book, chapters: added, words })
}

/// A new book holding one chapter of text written elsewhere (a co-written
/// chapter kept when leaving). Like an import, it isn't today's writing.
pub fn create_from(title: &str, author: &str, content: &Value, day: &str) -> Result<BookView, String> {
    let blocks = doc::parse(content)?;
    let words = doc::words(&blocks);
    let clean = doc::to_json(&blocks);
    let chapter_title = clean_line(title, MAX_TITLE, "title")?;
    let v = create(title, author, day)?;
    change(&v.id, day, |s| {
        s.chapters = vec![new_chapter(if chapter_title.is_empty() { "Chapter 1" } else { &chapter_title }, clean, words)];
        Ok(())
    })
    .map(|(_, v)| v)
}

// ---------------------------------------------------------------- for Ask Kakusei

/// Counts only: no titles, names, notes or text.
pub fn for_claude(day: &str) -> Value {
    let Ok(lib) = library(day) else { return json!({"books": 0}) };
    let books = all_books().into_iter().filter(|s| s.deleted.is_none()).collect::<Vec<_>>();
    let goals_set = books.iter().filter(|s| s.goal.daily_words > 0).count();
    json!({
        "books": lib.books.len(),
        "inTrash": lib.trash.len(),
        "totalWords": lib.total_words,
        "chapters": books.iter().map(|s| s.chapters.len()).sum::<usize>(),
        "notes": books.iter().map(|s| s.notes.len()).sum::<usize>(),
        "wordsToday": lib.today,
        "writingStreakDays": lib.streak,
        "booksWithADailyGoal": goals_set,
        "privacy": "Book titles, chapter titles, notes and text are not shared with Ask Kakusei.",
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir as with_data_dir;

    fn para(t: &str) -> Value {
        json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": t}]}]})
    }

    #[test]
    fn a_book_from_start_to_trash() {
        with_data_dir(|| {
            let day = "2026-12-19";
            let b = create("  The Lantern  ", "A. Writer", day).unwrap();
            assert_eq!(b.title, "The Lantern");
            assert_eq!(b.chapters.len(), 1);
            let c1 = b.chapters[0].id.clone();
            let saved = save_chapter(&b.id, &c1, &para("One two three four."), day).unwrap();
            assert_eq!((saved.words, saved.book_words, saved.today), (4, 4, 4));
            // Same text again: nothing changes.
            assert_eq!(save_chapter(&b.id, &c1, &para("One two three four."), day).unwrap().today, 4);
            // Cutting words counts down.
            assert_eq!(save_chapter(&b.id, &c1, &para("One two."), day).unwrap().today, 2);
            let (c2, b2) = add_chapter(&b.id, "", Some(&c1), day).unwrap();
            assert_eq!(b2.chapters[1].title, "Chapter 2");
            save_chapter(&b.id, &c2, &para("Five six seven."), "2026-12-20").unwrap();
            let lib = library("2026-12-20").unwrap();
            assert_eq!((lib.books.len(), lib.total_words, lib.today, lib.streak), (1, 5, 3, 2));
            // Reorder, rename, delete and restore a chapter.
            let b3 = move_chapter(&b.id, &c2, 0, day).unwrap();
            assert_eq!(b3.chapters[0].id, c2);
            let b3 = update_chapter(&b.id, &c2, "Opening", "Where it starts", "revised", day).unwrap();
            assert_eq!((b3.chapters[0].title.as_str(), b3.chapters[0].status.as_str()), ("Opening", "revised"));
            assert!(update_chapter(&b.id, &c2, "x", "", "published", day).is_err());
            let b4 = delete_chapter(&b.id, &c2, day).unwrap();
            assert_eq!((b4.chapters.len(), b4.trash.len(), b4.words), (1, 1, 2));
            assert!(delete_chapter(&b.id, &c1, day).unwrap_err().contains("at least one"));
            let b5 = restore_chapter(&b.id, &c2, day).unwrap();
            assert_eq!(b5.chapters.len(), 2);
            // Notes.
            let (nid, b6) = save_note(&b.id, None, "character", "Mara", "Lighthouse keeper.", day).unwrap();
            assert_eq!(b6.notes[0].title, "Mara");
            let (_, b6) = save_note(&b.id, Some(&nid), "character", "Mara Vey", "Keeper.", day).unwrap();
            assert_eq!((b6.notes.len(), b6.notes[0].title.as_str()), (1, "Mara Vey"));
            assert!(save_note(&b.id, None, "secret", "x", "", day).is_err());
            assert!(delete_note(&b.id, &nid, day).unwrap().notes.is_empty());
            // Goal.
            let g = Goal { daily_words: 500, target_words: 80_000, deadline: "2027-06-01".into() };
            assert_eq!(update_book(&b.id, "The Lantern", "A. Writer", g.clone(), day).unwrap().goal, g);
            assert!(update_book(&b.id, "x", "", Goal { deadline: "soon".into(), ..Goal::default() }, day).is_err());
            // Trash and back.
            let lib = delete_book(&b.id, day).unwrap();
            assert_eq!((lib.books.len(), lib.trash.len()), (0, 1));
            assert!(open(&b.id, day).is_err());
            assert!(save_chapter(&b.id, &c1, &para("x"), day).is_err());
            assert_eq!(restore_book(&b.id, day).unwrap().books.len(), 1);
            assert!(purge_book(&b.id, day).is_err(), "only from Trash");
            delete_book(&b.id, day).unwrap();
            assert!(purge_book(&b.id, day).unwrap().trash.is_empty());
            assert!(!book_dir(&b.id).exists());
        });
    }

    #[test]
    fn refuses_bad_ids_and_content() {
        with_data_dir(|| {
            let day = "2026-12-19";
            assert!(open("../../etc", day).is_err());
            assert!(open("0123456789abcdef0123456789abcdeg", day).is_err());
            let b = create("x", "", day).unwrap();
            let c = &b.chapters[0].id;
            assert!(save_chapter(&b.id, c, &json!({"type": "doc", "content": [{"type": "image"}]}), day).is_err());
            assert!(save_chapter(&b.id, "..", &para("x"), day).is_err());
            assert!(create(&"x".repeat(MAX_TITLE + 1), "", day).is_err());
            assert!(library("19-12-2026").is_err());
        });
    }

    #[test]
    fn versions_are_kept_and_restored() {
        with_data_dir(|| {
            let day = "2026-12-19";
            let b = create("x", "", day).unwrap();
            let c = b.chapters[0].id.clone();
            // The first save of an empty chapter keeps no version (there was nothing).
            assert!(!save_chapter(&b.id, &c, &para("First draft here."), day).unwrap().versioned);
            // The next save keeps the first draft, then not again for 15 minutes.
            assert!(save_chapter(&b.id, &c, &para("Second draft here now."), day).unwrap().versioned);
            assert!(!save_chapter(&b.id, &c, &para("Third."), day).unwrap().versioned);
            let list = save_version(&b.id, &c, "Before the big change").unwrap();
            assert_eq!(list.len(), 2);
            assert_eq!(list[0].label, "Before the big change");
            assert_eq!(list[1].words, 3);
            assert_eq!(version(&b.id, &c, list[1].at).unwrap(), doc::to_json(&doc::parse(&para("First draft here.")).unwrap()));
            let restored = restore_version(&b.id, &c, list[1].at, day).unwrap();
            assert_eq!(restored.words, 3);
            assert_eq!(chapter(&b.id, &c).unwrap().content, restored.content);
            let list = versions(&b.id, &c).unwrap();
            assert_eq!(list[0].label, "Before restoring");
            assert_eq!(list[0].words, 1);
            assert!(restore_version(&b.id, &c, 1, day).is_err());
            // Only the newest 50 are kept.
            let mut v = read_versions(&b.id, &c);
            for i in 0..60 {
                v.push(StoredVersion { at: 10 + i, label: String::new(), words: 0, content: doc::empty() });
            }
            write_versions(&b.id, &c, &mut v).unwrap();
            assert_eq!(versions(&b.id, &c).unwrap().len(), VERSIONS_KEPT);
            assert!(versions(&b.id, &c).unwrap().iter().any(|v| v.label == "Before the big change"), "named versions are kept longest");
        });
    }

    #[test]
    fn a_kept_copy_is_not_todays_writing() {
        with_data_dir(|| {
            let day = "2026-12-19";
            let v = create_from("Night Bus", "Sam", &para("The bus had no number."), day).unwrap();
            assert_eq!((v.title.as_str(), v.author.as_str(), v.words, v.today), ("Night Bus", "Sam", 5, 0));
            assert_eq!(v.chapters.len(), 1);
            assert_eq!(v.chapters[0].title, "Night Bus");
            assert_eq!(chapter(&v.id, &v.chapters[0].id).unwrap().content, para("The bus had no number."));
            assert_eq!(library(day).unwrap().today, 0);
            assert!(create_from("Bad", "", &json!({"type": "doc", "content": [{"type": "image"}]}), day).is_err());
        });
    }

    #[test]
    fn export_import_and_counts_for_ask() {
        with_data_dir(|| {
            let day = "2026-12-19";
            let r = import_file(None, "C:\\Users\\x\\My Novel.md", b"# Night Train\n\n## One\n\nAll aboard.\n\n## Two\n\nThe end.\n", day).unwrap();
            assert_eq!((r.chapters, r.words), (2, 4));
            assert_eq!(r.book.title, "Night Train");
            assert_eq!(r.book.chapters.iter().map(|c| c.title.as_str()).collect::<Vec<_>>(), vec!["One", "Two"]);
            assert_eq!(r.book.today, 0, "imported words aren't today's writing");
            let r2 = import_file(Some(&r.book.id), "extra.txt", b"Chapter 3\n\nMore words here.", day).unwrap();
            assert_eq!(r2.book.chapters.len(), 3);
            let (name, bytes) = export(&r.book.id, "md").unwrap();
            assert_eq!(name, "Night Train.md");
            let md = String::from_utf8(bytes).unwrap();
            assert!(md.contains("## One\n\nAll aboard.") && md.contains("## Chapter 3"));
            let (name, bytes) = export(&r.book.id, "docx").unwrap();
            assert_eq!(name, "Night Train.docx");
            assert_eq!(&bytes[0..2], b"PK");
            assert!(export(&r.book.id, "pdf").is_err());
            let ask = for_claude(day);
            assert_eq!(ask["books"], 1);
            assert_eq!(ask["totalWords"], 7);
            assert_eq!(ask["chapters"], 3);
            let text = ask.to_string();
            assert!(!text.contains("Night") && !text.contains("aboard") && !text.contains("One"));
        });
    }

    #[test]
    fn dates_and_streaks() {
        assert_eq!(prev_day("2027-03-01"), "2027-02-28");
        assert_eq!(prev_day("2028-03-01"), "2028-02-29");
        assert_eq!(prev_day("2027-01-01"), "2026-12-31");
        let mut d = BTreeMap::new();
        d.insert("2026-12-17".to_string(), 10);
        d.insert("2026-12-18".to_string(), 5);
        assert_eq!(streak(&d, "2026-12-19"), 2, "today not started yet still counts the run to yesterday");
        d.insert("2026-12-19".to_string(), -3);
        assert_eq!(streak(&d, "2026-12-19"), 2);
        d.insert("2026-12-16".to_string(), 0);
        d.insert("2026-12-19".to_string(), 1);
        assert_eq!(streak(&d, "2026-12-19"), 3);
        assert_eq!(streak(&BTreeMap::new(), "2026-12-19"), 0);
    }
}
