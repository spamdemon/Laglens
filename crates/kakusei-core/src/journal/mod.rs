//! The journal: notes, journal entries and quick dumps, kept encrypted with
//! the user's own journal password.
//!
//! How it's protected:
//! - A random 256-bit key encrypts the journal (ChaCha20-Poly1305). That key is
//!   itself sealed twice: with a key made from the journal password (Argon2id,
//!   64 MiB, 3 passes) and with one made from a recovery key shown once at
//!   set-up. Neither the password nor the keys are ever written down.
//! - The admin password doesn't open it, nothing in it goes to Ask Kakusei,
//!   reports or diagnostics, and it never leaves the PC except as an encrypted
//!   backup the user saves.
//! - Wrong passwords make the next try wait longer (5 s after 3, up to 5 min),
//!   and every unlock and wrong password is in the journal's access log.
//! - Anything changed in the file outside Kakusei fails its check; Kakusei
//!   then opens the last good copy instead of trusting it.
//! - When it locks (by hand, after a few idle minutes, or when Kakusei is
//!   hidden), the key and the text Kakusei holds are wiped from memory.
//!
//! This is the user's own writing, not a change to the PC, so it isn't in the
//! change log; deleting an entry moves it to the journal's Trash for 30 days.

mod crypto;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use zeroize::{Zeroize, Zeroizing};

use crate::changes::{data_dir, now_unix};
use crypto::{Kdf, Sealed};

pub use crypto::{format_recovery_key, parse_recovery_key};

pub const MIN_PASSWORD: usize = 8;
pub const MAX_PASSWORD: usize = 1024;
pub const MAX_TITLE: usize = 200;
pub const MAX_BODY: usize = 200_000;
pub const MAX_TAGS: usize = 20;
pub const MAX_TAG: usize = 40;
pub const MAX_ENTRIES: usize = 10_000;
pub const TRASH_DAYS: u64 = 30;
pub const BACKUPS_KEPT: usize = 7;
const LOG_KEPT: usize = 200;
/// The most a journal file may be (a backup to open, or the journal itself).
pub const MAX_FILE: u64 = 64 * 1024 * 1024;
const FORMAT: u32 = 1;

/// What every command says while the journal is locked; the page shows the lock screen.
pub const LOCKED: &str = "Your journal is locked. Unlock it to carry on.";

fn dir() -> PathBuf {
    data_dir().join("journal")
}
fn vault_path() -> PathBuf {
    dir().join("journal.kj")
}
fn last_good_path() -> PathBuf {
    dir().join("journal.last-good.kj")
}
fn attempts_path() -> PathBuf {
    dir().join("attempts.json")
}
fn backups_dir() -> PathBuf {
    dir().join("backups")
}

// ---------------------------------------------------------------- the file

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct VaultFile {
    kakusei_journal: u32,
    /// How the password becomes a key.
    kdf: Kdf,
    /// The journal's key, sealed with the password's key.
    password_key: Sealed,
    recovery_kdf: Kdf,
    /// The journal's key, sealed with the recovery key's key.
    recovery_key: Sealed,
    /// Everything in the journal, sealed with the journal's key.
    book: Sealed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Note,
    Journal,
    Dump,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub kind: Kind,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub pinned: bool,
    /// 1 (awful) to 5 (great); journal entries.
    #[serde(default)]
    pub mood: Option<u8>,
    /// The day a journal entry is for, `YYYY-MM-DD` (the user's own calendar).
    #[serde(default)]
    pub day: Option<String>,
    pub created: u64,
    pub updated: u64,
    /// In the Trash since then.
    #[serde(default)]
    pub deleted: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Locks after this many minutes without typing or clicking (0 = only by hand).
    pub auto_lock_minutes: u32,
    /// Locks when Kakusei is minimized or hidden.
    pub lock_when_hidden: bool,
    /// Keeps the journal out of screenshots, screen recordings and screen sharing.
    pub hide_from_capture: bool,
    /// An encrypted copy each day the journal is opened, the last 7 kept.
    pub daily_backups: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { auto_lock_minutes: 5, lock_when_hidden: true, hide_from_capture: true, daily_backups: true }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEvent {
    pub at: u64,
    /// made, unlocked, wrong-password, recovered, password-changed, recovery-key-made,
    /// backup-saved, backup-opened, last-good-used
    pub kind: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Book {
    entries: Vec<Entry>,
    settings: Settings,
    log: Vec<LogEvent>,
    last_backup_day: String,
    /// The names, places and notes of the calendar's private events, by event id.
    private_events: BTreeMap<String, PrivateText>,
}

/// A private calendar event's words: the calendar keeps only its time.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PrivateText {
    pub title: String,
    pub location: String,
    pub notes: String,
}

// ---------------------------------------------------------------- the open journal

struct Session {
    key: Zeroizing<[u8; 32]>,
    vault: VaultFile,
    book: Book,
    touched: u64,
}

impl Drop for Session {
    fn drop(&mut self) {
        // The key wipes itself; wipe the writing Kakusei holds too.
        for e in &mut self.book.entries {
            e.title.zeroize();
            e.body.zeroize();
            for t in &mut e.tags {
                t.zeroize();
            }
        }
        for t in self.book.private_events.values_mut() {
            t.title.zeroize();
            t.location.zeroize();
            t.notes.zeroize();
        }
    }
}

static SESSION: Mutex<Option<Session>> = Mutex::new(None);

fn session_guard() -> std::sync::MutexGuard<'static, Option<Session>> {
    SESSION.lock().unwrap_or_else(|p| p.into_inner())
}

/// The open journal, or LOCKED (locking it first if it's been idle too long).
fn open_session(g: &mut Option<Session>) -> Result<&mut Session, String> {
    let now = now_unix();
    let expired = match g.as_ref() {
        None => return Err(LOCKED.into()),
        Some(s) => s.book.settings.auto_lock_minutes > 0 && now.saturating_sub(s.touched) > u64::from(s.book.settings.auto_lock_minutes) * 60,
    };
    if expired {
        *g = None;
        return Err(LOCKED.into());
    }
    let s = g.as_mut().expect("checked");
    s.touched = now;
    Ok(s)
}

// ---------------------------------------------------------------- what the page sees

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalStatus {
    pub set_up: bool,
    pub unlocked: bool,
    /// Seconds before another password can be tried.
    pub wait_secs: u64,
    /// Wrong passwords since it was last opened.
    pub failed_attempts: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalView {
    /// Everything, the Trash included (`deleted`).
    pub entries: Vec<Entry>,
    pub settings: Settings,
    /// Newest first.
    pub log: Vec<LogEvent>,
    pub backups: Vec<BackupInfo>,
    /// Something to tell the user on opening it (wrong passwords meanwhile, a bad file).
    pub notice: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub name: String,
    /// `YYYY-MM-DD`
    pub day: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetUp {
    /// Shown once; the only way in without the password.
    pub recovery_key: String,
    pub view: JournalView,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    pub view: JournalView,
    pub added: usize,
    pub updated: usize,
}

/// An entry as the page sends it: new without an id.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryInput {
    #[serde(default)]
    pub id: Option<String>,
    pub kind: Kind,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub body: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub mood: Option<u8>,
    #[serde(default)]
    pub day: Option<String>,
}

fn view_of(s: &Session, notice: Option<String>) -> JournalView {
    let mut log = s.book.log.clone();
    log.reverse();
    JournalView { entries: s.book.entries.clone(), settings: s.book.settings.clone(), log, backups: backups(), notice }
}

// ---------------------------------------------------------------- wrong passwords

#[derive(Debug, Default, Serialize, Deserialize)]
struct Attempts {
    failures: Vec<u64>,
}

fn read_attempts() -> Attempts {
    fs::read(attempts_path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write_attempts(a: &Attempts) {
    let _ = fs::create_dir_all(dir());
    let _ = fs::write(attempts_path(), serde_json::to_vec(a).unwrap_or_default());
}

/// How long to wait after this many wrong passwords in a row.
pub fn wait_after(failures: usize) -> u64 {
    match failures {
        0..=2 => 0,
        3 => 5,
        4 => 15,
        5 => 30,
        6 => 60,
        7..=9 => 120,
        _ => 300,
    }
}

fn wait_now(a: &Attempts, now: u64) -> u64 {
    match a.failures.last() {
        Some(&last) => (last + wait_after(a.failures.len())).saturating_sub(now),
        None => 0,
    }
}

fn check_wait() -> Result<(), String> {
    let w = wait_now(&read_attempts(), now_unix());
    if w > 0 {
        return Err(format!("Too many wrong passwords. Wait {} before trying again.", secs_text(w)));
    }
    Ok(())
}

fn secs_text(s: u64) -> String {
    if s < 60 {
        format!("{s} second{}", if s == 1 { "" } else { "s" })
    } else {
        let m = s.div_ceil(60);
        format!("{m} minute{}", if m == 1 { "" } else { "s" })
    }
}

fn record_failure() -> String {
    let mut a = read_attempts();
    a.failures.push(now_unix());
    let len = a.failures.len();
    if len > 50 {
        a.failures.drain(..len - 50);
    }
    write_attempts(&a);
    let w = wait_after(a.failures.len());
    if w > 0 {
        format!("That isn't the journal password. Wait {} before trying again.", secs_text(w))
    } else {
        "That isn't the journal password.".into()
    }
}

// ---------------------------------------------------------------- reading and writing

fn read_vault_at(p: &Path) -> Result<VaultFile, String> {
    let meta = fs::metadata(p).map_err(|_| "There's no journal there.".to_string())?;
    if meta.len() > MAX_FILE {
        return Err("That file is too big to be a Kakusei journal.".into());
    }
    let bytes = fs::read(p).map_err(|e| format!("Couldn't read the journal: {e}"))?;
    let v: VaultFile = serde_json::from_slice(&bytes).map_err(|_| "That isn't a Kakusei journal, or it was damaged.".to_string())?;
    if v.kakusei_journal != FORMAT {
        return Err("This journal was made by a newer Kakusei. Update Kakusei to open it.".into());
    }
    Ok(v)
}

/// Writes the journal so a crash can't leave it half-written: the new file goes
/// next to it first, and the one it replaces stays as the last good copy.
fn write_vault(v: &VaultFile) -> Result<(), String> {
    let d = dir();
    fs::create_dir_all(&d).map_err(|e| format!("Couldn't make the journal folder: {e}"))?;
    let bytes = serde_json::to_vec(v).map_err(|e| e.to_string())?;
    let path = vault_path();
    let tmp = d.join("journal.kj.tmp");
    {
        use std::io::Write;
        let mut f = fs::File::create(&tmp).map_err(|e| format!("Couldn't save the journal: {e}"))?;
        f.write_all(&bytes).map_err(|e| format!("Couldn't save the journal: {e}"))?;
        f.sync_all().map_err(|e| format!("Couldn't save the journal: {e}"))?;
    }
    if path.exists() {
        fs::rename(&path, last_good_path()).map_err(|e| format!("Couldn't save the journal: {e}"))?;
    }
    fs::rename(&tmp, &path).map_err(|e| format!("Couldn't save the journal: {e}"))
}

fn seal_book(key: &[u8; 32], book: &Book) -> Result<Sealed, String> {
    let plain = Zeroizing::new(serde_json::to_vec(book).map_err(|e| e.to_string())?);
    if plain.len() as u64 > MAX_FILE / 2 {
        return Err("The journal is full: it's at the most Kakusei keeps. Empty the Trash or delete some long entries.".into());
    }
    crypto::seal(key, "book", &plain)
}

fn open_book(key: &[u8; 32], v: &VaultFile) -> Option<Book> {
    let plain = crypto::open(key, "book", &v.book)?;
    serde_json::from_slice(&plain).ok()
}

fn save(s: &mut Session) -> Result<(), String> {
    s.vault.book = seal_book(&s.key, &s.book)?;
    write_vault(&s.vault)
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension("kj.tmp");
    fs::write(&tmp, bytes).and_then(|_| fs::rename(&tmp, path)).map_err(|e| format!("Couldn't save the journal: {e}"))
}

/// After the password or recovery key changes: the last good copy and the
/// automatic backups get the new locks too, so the old password or recovery
/// key opens nothing Kakusei keeps. (Backups the user saved elsewhere keep
/// the locks they had.)
fn relock_copies(key: &[u8; 32], vault: &VaultFile) -> Result<(), String> {
    let lg = last_good_path();
    let paths = std::iter::once(lg).chain(backups().into_iter().map(|b| backups_dir().join(b.name)));
    for p in paths {
        let Ok(mut v) = read_vault_at(&p) else { continue };
        // Only copies of this journal (its key opens their writing).
        if open_book(key, &v).is_none() {
            continue;
        }
        v.kdf = vault.kdf.clone();
        v.password_key = vault.password_key.clone();
        v.recovery_kdf = vault.recovery_kdf.clone();
        v.recovery_key = vault.recovery_key.clone();
        write_atomic(&p, &serde_json::to_vec(&v).map_err(|e| e.to_string())?)?;
    }
    Ok(())
}

fn log(book: &mut Book, kind: &str) {
    book.log.push(LogEvent { at: now_unix(), kind: kind.into() });
    let len = book.log.len();
    if len > LOG_KEPT {
        book.log.drain(..len - LOG_KEPT);
    }
}

fn check_password(pw: &str) -> Result<(), String> {
    let n = pw.chars().count();
    if n < MIN_PASSWORD {
        return Err(format!("Make the journal password at least {MIN_PASSWORD} characters. A few words you'll remember work well."));
    }
    if n > MAX_PASSWORD {
        return Err("That password is too long.".into());
    }
    let first = pw.chars().next().unwrap_or(' ');
    if pw.chars().all(|c| c == first) {
        return Err("That password is just one character again and again. Pick something harder to guess.".into());
    }
    Ok(())
}

// ---------------------------------------------------------------- set up, unlock, lock

pub fn status() -> JournalStatus {
    // Only looks: asking whether it's open mustn't keep it open.
    let unlocked = {
        let mut g = session_guard();
        let idle = g.as_ref().is_some_and(|s| s.book.settings.auto_lock_minutes > 0 && now_unix().saturating_sub(s.touched) > u64::from(s.book.settings.auto_lock_minutes) * 60);
        if idle {
            *g = None;
        }
        g.is_some()
    };
    let a = read_attempts();
    JournalStatus {
        set_up: vault_path().exists() || last_good_path().exists(),
        unlocked,
        wait_secs: wait_now(&a, now_unix()),
        failed_attempts: a.failures.len(),
    }
}

/// Makes a new journal with this password. Returns the recovery key, shown once.
pub fn set_up(password: &str) -> Result<SetUp, String> {
    if vault_path().exists() || last_good_path().exists() {
        return Err("There's already a journal on this PC. Unlock it, or start over from the lock screen.".into());
    }
    check_password(password)?;
    let key = crypto::random_key()?;
    let recovery = crypto::random_recovery()?;
    let kdf = Kdf::new()?;
    let recovery_kdf = Kdf::new()?;
    let pk = kdf.derive(password.as_bytes())?;
    let rk = recovery_kdf.derive(recovery.as_ref())?;
    let mut book = Book::default();
    log(&mut book, "made");
    let vault = VaultFile {
        kakusei_journal: FORMAT,
        password_key: crypto::seal(&pk, "password", key.as_ref())?,
        recovery_key: crypto::seal(&rk, "recovery", key.as_ref())?,
        book: seal_book(&key, &book)?,
        kdf,
        recovery_kdf,
    };
    write_vault(&vault)?;
    write_attempts(&Attempts::default());
    let s = Session { key, vault, book, touched: now_unix() };
    let view = view_of(&s, None);
    *session_guard() = Some(s);
    Ok(SetUp { recovery_key: format_recovery_key(&recovery), view })
}

enum Secret<'a> {
    Password(&'a str),
    Recovery(&'a str),
}

/// The journal's key from a password or recovery key, and the book, trying the
/// last good copy when the journal file fails its check.
/// An opened journal: its key, file, writing, and whether the last good copy was used.
type Opened = (Zeroizing<[u8; 32]>, VaultFile, Book, bool);

fn open_with(secret: &Secret, path: &Path, fallback: Option<&Path>) -> Result<Opened, String> {
    let try_one = |p: &Path| -> Option<(Zeroizing<[u8; 32]>, VaultFile, Option<Book>)> {
        let v = read_vault_at(p).ok()?;
        let key = unwrap_key(secret, &v)?;
        let book = open_book(&key, &v);
        Some((key, v, book))
    };
    if !path.exists() && fallback.is_none_or(|f| !f.exists()) {
        return Err("There's no journal there.".into());
    }
    if path.exists() {
        // A file that isn't a journal at all is said plainly, not counted as a wrong password.
        if let Err(e) = read_vault_at(path) {
            if fallback.is_none_or(|f| !f.exists()) {
                return Err(e);
            }
        }
    }
    match try_one(path) {
        Some((key, v, Some(book))) => Ok((key, v, book, false)),
        // The key opened but the writing failed its check (or the main file is
        // gone or damaged): the last good copy, if it opens.
        main => match fallback.and_then(try_one) {
            Some((key, v, Some(book))) => Ok((key, v, book, true)),
            _ if matches!(main, Some((_, _, None))) => Err(
                "The journal file was changed outside Kakusei, so it failed its check and Kakusei won't trust it. Open a backup from the lock screen.".into(),
            ),
            _ => Err(String::new()), // wrong password or recovery key
        },
    }
}

fn unwrap_key(secret: &Secret, v: &VaultFile) -> Option<Zeroizing<[u8; 32]>> {
    let (kdf, sealed, purpose, bytes): (&Kdf, &Sealed, &str, Zeroizing<Vec<u8>>) = match secret {
        Secret::Password(p) => (&v.kdf, &v.password_key, "password", Zeroizing::new(p.as_bytes().to_vec())),
        Secret::Recovery(r) => (&v.recovery_kdf, &v.recovery_key, "recovery", Zeroizing::new(parse_recovery_key(r)?.to_vec())),
    };
    let kek = kdf.derive(&bytes).ok()?;
    let plain = crypto::open(&kek, purpose, sealed)?;
    let arr: [u8; 32] = plain.as_slice().try_into().ok()?;
    Some(Zeroizing::new(arr))
}

fn start(key: Zeroizing<[u8; 32]>, vault: VaultFile, mut book: Book, used_last_good: bool, event: &str) -> Result<JournalView, String> {
    let now = now_unix();
    let failures = std::mem::take(&mut read_attempts().failures);
    for at in &failures {
        book.log.push(LogEvent { at: *at, kind: "wrong-password".into() });
    }
    book.log.sort_by_key(|e| e.at);
    if used_last_good {
        log(&mut book, "last-good-used");
    }
    log(&mut book, event);
    // The Trash keeps things 30 days.
    book.entries.retain(|e| e.deleted.is_none_or(|d| now.saturating_sub(d) < TRASH_DAYS * 86_400));
    let mut s = Session { key, vault, book, touched: now };
    save(&mut s)?;
    write_attempts(&Attempts::default());
    daily_backup(&mut s);
    let mut notes = Vec::new();
    if !failures.is_empty() {
        notes.push(format!(
            "{} wrong password{} since your journal was last unlocked. See When it was opened in Protection.",
            failures.len(),
            if failures.len() == 1 { " was tried" } else { "s were tried" }
        ));
    }
    if used_last_good {
        notes.push("The journal file had been changed outside Kakusei, so it failed its check. Kakusei opened the last good copy instead; anything written just before that may be missing.".into());
    }
    let view = view_of(&s, (!notes.is_empty()).then(|| notes.join(" ")));
    *session_guard() = Some(s);
    Ok(view)
}

pub fn unlock(password: &str) -> Result<JournalView, String> {
    check_wait()?;
    if password.len() > MAX_PASSWORD * 4 {
        return Err(record_failure());
    }
    match open_with(&Secret::Password(password), &vault_path(), Some(&last_good_path())) {
        Ok((key, vault, book, fell_back)) => start(key, vault, book, fell_back, "unlocked"),
        Err(e) if e.is_empty() => Err(record_failure()),
        Err(e) => Err(e),
    }
}

/// Forgot the password: the recovery key opens it, and the new password replaces the old.
pub fn recover(recovery_key: &str, new_password: &str) -> Result<JournalView, String> {
    check_wait()?;
    check_password(new_password)?;
    if parse_recovery_key(recovery_key).is_none() {
        return Err("That isn't a recovery key: it's 32 letters and numbers in groups of 4.".into());
    }
    match open_with(&Secret::Recovery(recovery_key), &vault_path(), Some(&last_good_path())) {
        Ok((key, mut vault, book, fell_back)) => {
            vault.kdf = Kdf::new()?;
            let pk = vault.kdf.derive(new_password.as_bytes())?;
            vault.password_key = crypto::seal(&pk, "password", key.as_ref())?;
            let view = start(key, vault, book, fell_back, "recovered")?;
            let mut g = session_guard();
            let s = open_session(&mut g)?;
            relock_copies(&s.key, &s.vault)?;
            Ok(view)
        }
        Err(e) if e.is_empty() => {
            record_failure();
            Err("That recovery key doesn't open this journal.".into())
        }
        Err(e) => Err(e),
    }
}

pub fn lock() {
    *session_guard() = None;
}

/// Kakusei was minimized or hidden: locks the journal if its settings say so.
/// True when it locked.
pub fn hidden() -> bool {
    let mut g = session_guard();
    if g.as_ref().is_some_and(|s| s.book.settings.lock_when_hidden) {
        *g = None;
        return true;
    }
    false
}

/// Wipes a password or recovery key from memory once it's been used.
pub fn wipe(mut secret: String) {
    secret.zeroize();
}

/// The user is still there (typing, clicking): keeps it from locking itself.
pub fn touch() -> Result<(), String> {
    let mut g = session_guard();
    open_session(&mut g).map(|_| ())
}

pub fn view() -> Result<JournalView, String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    Ok(view_of(s, None))
}

// ---------------------------------------------------------------- writing

fn clean_tags(tags: &[String]) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for t in tags {
        let t: String = t.trim().trim_start_matches('#').chars().filter(|c| !c.is_control()).take(MAX_TAG).collect();
        let t = t.trim().to_string();
        if !t.is_empty() && !out.iter().any(|o| o.eq_ignore_ascii_case(&t)) {
            out.push(t);
        }
        if out.len() == MAX_TAGS {
            break;
        }
    }
    out
}

fn check_day(day: &str) -> bool {
    let b = day.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let (Ok(y), Ok(m), Ok(d)) = (day[0..4].parse::<u32>(), day[5..7].parse::<u32>(), day[8..10].parse::<u32>()) else {
        return false;
    };
    (1900..=2200).contains(&y) && (1..=12).contains(&m) && (1..=31).contains(&d)
}

/// The day (UTC) for a time, `YYYY-MM-DD`.
fn day_of(unix: u64) -> String {
    let (y, m, d) = crate::reports::civil((unix / 86_400) as i64);
    format!("{y:04}-{m:02}-{d:02}")
}

pub fn save_entry(input: EntryInput) -> Result<Entry, String> {
    if input.title.chars().count() > MAX_TITLE {
        return Err(format!("Keep the title under {MAX_TITLE} characters."));
    }
    if input.body.chars().count() > MAX_BODY {
        return Err(format!("That entry is too long: the most is {MAX_BODY} characters. Split it into two."));
    }
    if input.mood.is_some_and(|m| !(1..=5).contains(&m)) {
        return Err("A mood is 1 to 5.".into());
    }
    if input.day.as_deref().is_some_and(|d| !check_day(d)) {
        return Err("That isn't a day.".into());
    }
    let title: String = input.title.chars().filter(|c| !c.is_control()).collect();
    let tags = clean_tags(&input.tags);
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    let now = now_unix();
    let entry = match input.id.as_deref() {
        Some(id) => {
            let e = s.book.entries.iter_mut().find(|e| e.id == id).ok_or("That entry isn't in the journal any more.")?;
            e.kind = input.kind;
            e.title = title;
            e.body = input.body;
            e.tags = tags;
            e.pinned = input.pinned;
            e.mood = input.mood;
            e.day = input.day.or_else(|| e.day.clone());
            e.updated = now;
            e.clone()
        }
        None => {
            if s.book.entries.len() >= MAX_ENTRIES {
                return Err(format!("The journal has {MAX_ENTRIES} entries, the most it keeps. Empty the Trash or delete some first."));
            }
            let day = match (input.kind, input.day) {
                (_, Some(d)) => Some(d),
                (Kind::Journal, None) => Some(day_of(now)),
                _ => None,
            };
            let e = Entry {
                id: uuid::Uuid::new_v4().simple().to_string(),
                kind: input.kind,
                title,
                body: input.body,
                tags,
                pinned: input.pinned,
                mood: input.mood,
                day,
                created: now,
                updated: now,
                deleted: None,
            };
            s.book.entries.push(e.clone());
            e
        }
    };
    save(s)?;
    Ok(entry)
}

fn with_entry(id: &str, f: impl FnOnce(&mut Vec<Entry>, usize) -> Result<(), String>) -> Result<JournalView, String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    let i = s.book.entries.iter().position(|e| e.id == id).ok_or("That entry isn't in the journal any more.")?;
    f(&mut s.book.entries, i)?;
    save(s)?;
    Ok(view_of(s, None))
}

/// Moves an entry to the Trash (30 days).
pub fn delete_entry(id: &str) -> Result<JournalView, String> {
    with_entry(id, |es, i| {
        es[i].deleted = Some(now_unix());
        Ok(())
    })
}

pub fn restore_entry(id: &str) -> Result<JournalView, String> {
    with_entry(id, |es, i| {
        es[i].deleted = None;
        Ok(())
    })
}

/// Deletes an entry in the Trash for good.
pub fn purge_entry(id: &str) -> Result<JournalView, String> {
    with_entry(id, |es, i| {
        if es[i].deleted.is_none() {
            return Err("Move it to the Trash first.".into());
        }
        let mut e = es.remove(i);
        e.body.zeroize();
        e.title.zeroize();
        Ok(())
    })
}

pub fn empty_trash() -> Result<JournalView, String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    s.book.entries.retain(|e| e.deleted.is_none());
    save(s)?;
    Ok(view_of(s, None))
}

pub fn set_settings(settings: Settings) -> Result<JournalView, String> {
    let mut settings = settings;
    settings.auto_lock_minutes = settings.auto_lock_minutes.min(240);
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    s.book.settings = settings;
    save(s)?;
    Ok(view_of(s, None))
}

pub fn change_password(old: &str, new: &str) -> Result<JournalView, String> {
    check_password(new)?;
    check_wait()?;
    let vault = {
        let mut g = session_guard();
        open_session(&mut g)?.vault.clone()
    };
    if unwrap_key(&Secret::Password(old), &vault).is_none() {
        return Err(record_failure().replace("journal password", "current journal password"));
    }
    let kdf = Kdf::new()?;
    let pk = kdf.derive(new.as_bytes())?;
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    s.vault.kdf = kdf;
    s.vault.password_key = crypto::seal(&pk, "password", s.key.as_ref())?;
    log(&mut s.book, "password-changed");
    save(s)?;
    relock_copies(&s.key, &s.vault)?;
    Ok(view_of(s, None))
}

/// A new recovery key; the old one stops working. Shown once.
pub fn new_recovery_key() -> Result<String, String> {
    let recovery = crypto::random_recovery()?;
    let kdf = Kdf::new()?;
    let rk = kdf.derive(recovery.as_ref())?;
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    s.vault.recovery_kdf = kdf;
    s.vault.recovery_key = crypto::seal(&rk, "recovery", s.key.as_ref())?;
    log(&mut s.book, "recovery-key-made");
    save(s)?;
    relock_copies(&s.key, &s.vault)?;
    Ok(format_recovery_key(&recovery))
}

// ---------------------------------------------------------------- backups

fn daily_backup(s: &mut Session) {
    if !s.book.settings.daily_backups {
        return;
    }
    let today = day_of(now_unix());
    if s.book.last_backup_day == today {
        return;
    }
    let d = backups_dir();
    if fs::create_dir_all(&d).is_err() || fs::copy(vault_path(), d.join(format!("journal-{today}.kj"))).is_err() {
        return;
    }
    s.book.last_backup_day = today;
    let _ = save(s);
    let mut all = backups();
    all.sort_by(|a, b| b.day.cmp(&a.day));
    for old in all.iter().skip(BACKUPS_KEPT) {
        let _ = fs::remove_file(d.join(&old.name));
    }
}

/// The automatic backups, newest first.
pub fn backups() -> Vec<BackupInfo> {
    let mut out: Vec<BackupInfo> = fs::read_dir(backups_dir())
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let day = name.strip_prefix("journal-")?.strip_suffix(".kj")?.to_string();
            check_day(&day).then(|| BackupInfo { size: e.metadata().map(|m| m.len()).unwrap_or(0), name, day })
        })
        .collect();
    out.sort_by(|a, b| b.day.cmp(&a.day));
    out
}

/// Saves an encrypted copy of the journal (it opens with the journal password
/// or the recovery key it had when saved).
pub fn export_backup(to: &Path) -> Result<(), String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    save(s)?;
    let bytes = fs::read(vault_path()).map_err(|e| format!("Couldn't read the journal: {e}"))?;
    let tmp = to.with_extension("kakusei-journal.tmp");
    fs::write(&tmp, &bytes).and_then(|_| fs::rename(&tmp, to)).map_err(|e| format!("Couldn't save the backup: {e}"))?;
    log(&mut s.book, "backup-saved");
    save(s)
}

/// Brings in the entries from a backup (a saved one, or an automatic one by
/// name): new ones are added, and ones changed later in the backup replace
/// the journal's. Opens with the backup's password or recovery key.
pub fn import_backup(from: &Path, secret: &str) -> Result<Imported, String> {
    check_wait()?;
    let (backup_book, _) = {
        let attempt = |s: Secret| open_with(&s, from, None);
        let r = match attempt(Secret::Password(secret)) {
            Err(e) if e.is_empty() && parse_recovery_key(secret).is_some() => attempt(Secret::Recovery(secret)),
            other => other,
        };
        match r {
            Ok((_, _, book, _)) => (book, ()),
            Err(e) if e.is_empty() => return Err(record_failure().replace("the journal password", "this backup's password or recovery key")),
            Err(e) => return Err(e),
        }
    };
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    let (mut added, mut updated) = (0, 0);
    for e in backup_book.entries.iter() {
        match s.book.entries.iter().position(|x| x.id == e.id) {
            Some(i) if e.updated > s.book.entries[i].updated => {
                s.book.entries[i] = e.clone();
                updated += 1;
            }
            Some(_) => {}
            None if s.book.entries.len() < MAX_ENTRIES => {
                s.book.entries.push(e.clone());
                added += 1;
            }
            None => {}
        }
    }
    for (id, t) in &backup_book.private_events {
        s.book.private_events.entry(id.clone()).or_insert_with(|| t.clone());
    }
    log(&mut s.book, "backup-opened");
    save(s)?;
    Ok(Imported { view: view_of(s, None), added, updated })
}

/// The path of an automatic backup, by the name `backups()` gave.
pub fn backup_path(name: &str) -> Result<PathBuf, String> {
    let b = backups().into_iter().find(|b| b.name == name).ok_or("That backup isn't there any more.")?;
    Ok(backups_dir().join(b.name))
}

/// One entry as plain text (Markdown), for the user to save where they choose.
/// Returns a file name to suggest and the text.
pub fn entry_text(id: &str) -> Result<(String, String), String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    let e = s.book.entries.iter().find(|e| e.id == id).ok_or("That entry isn't in the journal any more.")?;
    let title = if e.title.trim().is_empty() { e.body.lines().next().unwrap_or("").chars().take(60).collect::<String>() } else { e.title.clone() };
    let title = if title.trim().is_empty() { "Untitled".to_string() } else { title };
    let mut text = format!("# {}\n\n", title.trim());
    let mut meta = vec![e.day.clone().unwrap_or_else(|| day_of(e.created))];
    if let Some(m) = e.mood {
        meta.push(format!("mood {m}/5"));
    }
    if !e.tags.is_empty() {
        meta.push(e.tags.iter().map(|t| format!("#{t}")).collect::<Vec<_>>().join(" "));
    }
    text.push_str(&format!("{}\n\n{}\n", meta.join(" · "), e.body));
    let name: String = title.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' { c } else { ' ' }).collect();
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    let name = if name.is_empty() { "Journal entry".to_string() } else { name.chars().take(60).collect() };
    Ok((format!("{name}.md"), text))
}

/// Starts over: the journal (and its backups) go to the Recycle Bin, still
/// encrypted, so it can be put back from there if this was a mistake.
pub fn erase() -> Result<(), String> {
    lock();
    let d = dir();
    if !d.exists() {
        return Ok(());
    }
    let aside = data_dir().join(format!("journal-erased-{}", now_unix()));
    fs::rename(&d, &aside).map_err(|e| format!("Couldn't move the journal: {e}"))?;
    if cfg!(windows) && !cfg!(test) {
        trash::delete(&aside).map_err(|e| format!("The journal was moved to {} but couldn't go to the Recycle Bin: {e}", aside.display()))?;
    }
    Ok(())
}

// ---------------------------------------------------------------- the calendar

/// A journal entry on the calendar.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayMark {
    pub day: String,
    pub id: String,
    /// Its title, or its first line.
    pub title: String,
    pub mood: Option<u8>,
    pub words: usize,
}

fn mark(e: &Entry) -> Option<DayMark> {
    let day = e.day.clone()?;
    let title = if e.title.trim().is_empty() { e.body.lines().find(|l| !l.trim().is_empty()).unwrap_or("").trim().chars().take(80).collect() } else { e.title.trim().to_string() };
    Some(DayMark { day, id: e.id.clone(), title, mood: e.mood, words: e.body.split_whitespace().count() })
}

/// The journal entries for the days `from..=to` (`YYYY-MM-DD`), while it's open.
pub fn marks(from: &str, to: &str) -> Result<Vec<DayMark>, String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    let mut out: Vec<DayMark> = s.book.entries.iter().filter(|e| e.kind == Kind::Journal && e.deleted.is_none()).filter_map(mark).filter(|m| m.day.as_str() >= from && m.day.as_str() <= to).collect();
    out.sort_by(|a, b| a.day.cmp(&b.day));
    Ok(out)
}

/// Journal entries from the same day (month and day) in earlier years, newest first.
pub fn on_this_day(day: &str) -> Result<Vec<DayMark>, String> {
    if !check_day(day) {
        return Err("That isn't a day the journal knows.".into());
    }
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    let mut out: Vec<DayMark> = s.book.entries.iter().filter(|e| e.kind == Kind::Journal && e.deleted.is_none()).filter_map(mark).filter(|m| m.day[5..] == day[5..] && m.day.as_str() < day).collect();
    out.sort_by(|a, b| b.day.cmp(&a.day));
    Ok(out)
}

/// Whether the open journal keeps itself out of screen captures (false when locked).
pub fn hides_from_capture() -> bool {
    session_guard().as_ref().is_some_and(|s| s.book.settings.hide_from_capture)
}

/// The words of the calendar's private events, while the journal is open.
pub fn private_texts() -> Result<BTreeMap<String, PrivateText>, String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    Ok(s.book.private_events.clone())
}

/// Keeps a private calendar event's words in the journal.
pub fn set_private_text(id: &str, text: PrivateText) -> Result<(), String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    if s.book.private_events.get(id) == Some(&text) {
        return Ok(());
    }
    if let Some(mut old) = s.book.private_events.insert(id.to_string(), text) {
        old.title.zeroize();
        old.location.zeroize();
        old.notes.zeroize();
    }
    save(s)
}

/// Forgets the words of calendar events that are gone or no longer private.
pub fn drop_private_texts(ids: &[String]) -> Result<(), String> {
    let mut g = session_guard();
    let s = open_session(&mut g)?;
    let mut changed = false;
    for id in ids {
        if let Some(mut old) = s.book.private_events.remove(id) {
            old.title.zeroize();
            old.location.zeroize();
            old.notes.zeroize();
            changed = true;
        }
    }
    if changed {
        save(s)?;
    }
    Ok(())
}

/// For Ask Kakusei: whether there's a journal and whether it's open. Never what's in it.
pub fn summary() -> Value {
    let st = status();
    json!({ "setUp": st.set_up, "unlocked": st.unlocked, "contentsVisibleToAsk": false })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn input(kind: Kind, title: &str, body: &str) -> EntryInput {
        EntryInput { id: None, kind, title: title.into(), body: body.into(), tags: vec![], pinned: false, mood: None, day: None }
    }

    #[test]
    fn set_up_write_lock_and_unlock() {
        with_temp_data_dir(|| {
            assert!(!status().set_up);
            assert!(set_up("short").is_err());
            assert!(set_up("aaaaaaaaaa").is_err());
            let made = set_up("correct horse battery").unwrap();
            assert_eq!(made.recovery_key.len(), 39, "{}", made.recovery_key);
            assert!(status().unlocked);
            assert!(set_up("another password").is_err(), "only one journal");

            let e = save_entry(EntryInput { tags: vec!["#Ideas".into(), "ideas".into(), " work ".into()], mood: Some(4), ..input(Kind::Journal, "", "A secret about the dragon") }).unwrap();
            assert_eq!(e.tags, vec!["Ideas", "work"]);
            assert!(e.day.as_deref().is_some_and(check_day), "journal entries get a day");
            save_entry(EntryInput { id: Some(e.id.clone()), ..input(Kind::Journal, "Day one", "A secret about the dragon, and more") }).unwrap();

            // On disk, nothing readable.
            let disk = fs::read_to_string(vault_path()).unwrap();
            assert!(!disk.contains("dragon") && !disk.contains("Day one") && !disk.contains("Ideas"));
            assert!(last_good_path().exists(), "the copy it replaced stays as the last good one");

            lock();
            assert!(!status().unlocked);
            assert_eq!(save_entry(input(Kind::Note, "x", "y")).unwrap_err(), LOCKED);
            assert_eq!(view().unwrap_err(), LOCKED);

            let v = unlock("correct horse battery").unwrap();
            assert_eq!(v.entries.len(), 1);
            assert_eq!(v.entries[0].title, "Day one");
            assert_eq!(v.entries[0].mood, None, "the page sends every field; mood was left out this time");
            assert!(v.log.iter().any(|l| l.kind == "unlocked") && v.log.iter().any(|l| l.kind == "made"));
            assert_eq!(v.backups.len(), 1, "a backup for today");
        });
    }

    #[test]
    fn wrong_passwords_wait_longer_and_are_logged() {
        with_temp_data_dir(|| {
            set_up("correct horse battery").unwrap();
            lock();
            for _ in 0..2 {
                assert_eq!(unlock("wrong password").unwrap_err(), "That isn't the journal password.");
            }
            let third = unlock("wrong password").unwrap_err();
            assert!(third.contains("Wait 5 seconds"), "{third}");
            let st = status();
            assert_eq!(st.failed_attempts, 3);
            assert!(st.wait_secs > 0 && st.wait_secs <= 5);
            // Even the right password waits.
            assert!(unlock("correct horse battery").unwrap_err().contains("Too many wrong passwords"));
            // Time passes.
            let mut a = read_attempts();
            for f in &mut a.failures {
                *f -= 10;
            }
            write_attempts(&a);
            let v = unlock("correct horse battery").unwrap();
            assert_eq!(v.log.iter().filter(|l| l.kind == "wrong-password").count(), 3);
            assert!(v.notice.unwrap().starts_with("3 wrong passwords were tried"));
            assert_eq!(status().failed_attempts, 0);
            assert_eq!(wait_after(10), 300);
        });
    }

    #[test]
    fn the_recovery_key_opens_it_and_sets_a_new_password() {
        with_temp_data_dir(|| {
            let made = set_up("correct horse battery").unwrap();
            save_entry(input(Kind::Note, "Kept", "Still here")).unwrap();
            lock();
            assert!(recover("not a key", "new password here").unwrap_err().contains("isn't a recovery key"));
            let wrong = format_recovery_key(&[7u8; 20]);
            assert_eq!(recover(&wrong, "new password here").unwrap_err(), "That recovery key doesn't open this journal.");
            // Lower case, spaces and look-alikes are fine.
            let typed = made.recovery_key.to_lowercase().replace('-', " ").replace('1', "l").replace('0', "o");
            let mut a = read_attempts();
            a.failures.clear();
            write_attempts(&a);
            let v = recover(&typed, "new password here").unwrap();
            assert_eq!(v.entries[0].body, "Still here");
            lock();
            assert!(unlock("correct horse battery").is_err(), "the old password stops working");
            write_attempts(&Attempts::default());
            unlock("new password here").unwrap();

            // The automatic backup took the new password too.
            let b = backup_path(&backups()[0].name).unwrap();
            assert!(import_backup(&b, "correct horse battery").is_err());
            write_attempts(&Attempts::default());
            assert!(import_backup(&b, "new password here").is_ok());

            let fresh = new_recovery_key().unwrap();
            lock();
            write_attempts(&Attempts::default());
            assert!(recover(&made.recovery_key, "another new one").is_err(), "the old recovery key stops working");
            write_attempts(&Attempts::default());
            recover(&fresh, "another new one").unwrap();
        });
    }

    #[test]
    fn a_changed_file_fails_its_check_and_the_last_good_copy_opens() {
        with_temp_data_dir(|| {
            set_up("correct horse battery").unwrap();
            save_entry(input(Kind::Note, "First", "one")).unwrap();
            save_entry(input(Kind::Note, "Second", "two")).unwrap();
            lock();
            // Someone flips a byte in the sealed writing.
            let mut v: VaultFile = serde_json::from_slice(&fs::read(vault_path()).unwrap()).unwrap();
            let mut data = crypto::b64d(&v.book.data).unwrap();
            data[3] ^= 1;
            v.book.data = crypto::b64e(&data);
            fs::write(vault_path(), serde_json::to_vec(&v).unwrap()).unwrap();

            let view = unlock("correct horse battery").unwrap();
            assert!(view.notice.unwrap().contains("last good copy"));
            assert_eq!(view.entries.len(), 1, "the copy from before the last save");
            assert!(view.log.iter().any(|l| l.kind == "last-good-used"));
            lock();

            // Both changed: refused, plainly, and not counted as a wrong password.
            for p in [vault_path(), last_good_path()] {
                let mut v: VaultFile = serde_json::from_slice(&fs::read(&p).unwrap()).unwrap();
                let mut data = crypto::b64d(&v.book.data).unwrap();
                data[0] ^= 1;
                v.book.data = crypto::b64e(&data);
                fs::write(&p, serde_json::to_vec(&v).unwrap()).unwrap();
            }
            let e = unlock("correct horse battery").unwrap_err();
            assert!(e.contains("changed outside Kakusei"), "{e}");
            assert_eq!(status().failed_attempts, 0);
        });
    }

    #[test]
    fn trash_settings_and_auto_lock() {
        with_temp_data_dir(|| {
            set_up("correct horse battery").unwrap();
            let e = save_entry(input(Kind::Dump, "", "brain dump")).unwrap();
            let v = delete_entry(&e.id).unwrap();
            assert!(v.entries[0].deleted.is_some());
            assert!(purge_entry("nope").is_err());
            let v = restore_entry(&e.id).unwrap();
            assert!(v.entries[0].deleted.is_none());
            assert!(purge_entry(&e.id).unwrap_err().contains("Trash first"));
            delete_entry(&e.id).unwrap();
            assert!(purge_entry(&e.id).unwrap().entries.is_empty());

            let v = set_settings(Settings { auto_lock_minutes: 1, ..Settings::default() }).unwrap();
            assert_eq!(v.settings.auto_lock_minutes, 1);
            // Asking whether it's open doesn't keep it open; two idle minutes later it has locked itself.
            session_guard().as_mut().unwrap().touched -= 50;
            assert!(status().unlocked);
            session_guard().as_mut().unwrap().touched -= 70;
            assert_eq!(touch().unwrap_err(), LOCKED);
            assert!(!status().unlocked);
            let v = unlock("correct horse battery").unwrap();
            assert_eq!(v.settings.auto_lock_minutes, 1, "settings are kept, encrypted");
            // Minimizing Kakusei locks it, unless that's turned off.
            assert!(hidden() && !status().unlocked);
            unlock("correct horse battery").unwrap();
            set_settings(Settings { lock_when_hidden: false, ..v.settings.clone() }).unwrap();
            assert!(!hidden() && status().unlocked);

            // Old Trash goes after 30 days.
            let e = save_entry(input(Kind::Note, "old", "x")).unwrap();
            delete_entry(&e.id).unwrap();
            session_guard().as_mut().unwrap().book.entries[0].deleted = Some(now_unix() - 31 * 86_400);
            let _ = save(session_guard().as_mut().unwrap());
            lock();
            assert!(unlock("correct horse battery").unwrap().entries.is_empty());
        });
    }

    #[test]
    fn backups_open_with_their_password_and_merge() {
        with_temp_data_dir(|| {
            let made = set_up("correct horse battery").unwrap();
            let kept = save_entry(input(Kind::Note, "Kept", "v1")).unwrap();
            let out = data_dir().join("mine.kakusei-journal");
            export_backup(&out).unwrap();
            assert!(!fs::read_to_string(&out).unwrap().contains("Kept"));

            // Later: the entry changes here, one is added, one deleted for good.
            save_entry(EntryInput { id: Some(kept.id.clone()), ..input(Kind::Note, "Kept", "v2") }).unwrap();
            let gone = save_entry(input(Kind::Note, "Gone", "x")).unwrap();
            delete_entry(&gone.id).unwrap();
            purge_entry(&gone.id).unwrap();
            change_password("correct horse battery", "a newer password").unwrap();

            assert!(import_backup(&out, "a newer password").unwrap_err().contains("this backup's password"));
            write_attempts(&Attempts::default());
            let r = import_backup(&out, "correct horse battery").unwrap();
            assert_eq!((r.added, r.updated), (0, 0), "nothing newer in the backup");
            write_attempts(&Attempts::default());
            // The recovery key opens backups too.
            assert!(import_backup(&out, &made.recovery_key).is_ok());

            let not_journal = data_dir().join("not.kakusei-journal");
            fs::write(&not_journal, "hello").unwrap();
            assert!(import_backup(&not_journal, "x").unwrap_err().contains("isn't a Kakusei journal"));
            assert_eq!(status().failed_attempts, 0, "a file that isn't a journal isn't a wrong password");

            let (name, text) = entry_text(&kept.id).unwrap();
            assert_eq!(name, "Kept.md");
            assert!(text.starts_with("# Kept\n\n") && text.ends_with("v2\n"));
        });
    }

    #[test]
    fn a_backup_from_another_journal_adds_its_entries() {
        with_temp_data_dir(|| {
            set_up("first journal pw").unwrap();
            save_entry(input(Kind::Note, "From the first", "a")).unwrap();
            let out = data_dir().join("first.kakusei-journal");
            export_backup(&out).unwrap();
            erase().unwrap();
            assert!(!status().set_up && !status().unlocked);
            assert!(fs::read_dir(data_dir()).unwrap().flatten().any(|e| e.file_name().to_string_lossy().starts_with("journal-erased-")));

            set_up("second journal pw").unwrap();
            save_entry(input(Kind::Note, "From the second", "b")).unwrap();
            let r = import_backup(&out, "first journal pw").unwrap();
            assert_eq!(r.added, 1);
            let titles: Vec<_> = r.view.entries.iter().map(|e| e.title.as_str()).collect();
            assert_eq!(titles, vec!["From the second", "From the first"]);
        });
    }

    #[test]
    fn bad_input_is_refused() {
        with_temp_data_dir(|| {
            set_up("correct horse battery").unwrap();
            assert!(save_entry(EntryInput { mood: Some(6), ..input(Kind::Journal, "", "") }).is_err());
            assert!(save_entry(EntryInput { day: Some("2026-13-01".into()), ..input(Kind::Journal, "", "") }).is_err());
            assert!(save_entry(EntryInput { day: Some("../../x".into()), ..input(Kind::Journal, "", "") }).is_err());
            assert!(save_entry(input(Kind::Note, &"t".repeat(MAX_TITLE + 1), "")).is_err());
            assert!(save_entry(input(Kind::Note, "", &"b".repeat(MAX_BODY + 1))).is_err());
            assert!(save_entry(EntryInput { id: Some("missing".into()), ..input(Kind::Note, "", "") }).is_err());
            assert!(backup_path("../journal.kj").is_err());
            assert_eq!(summary()["contentsVisibleToAsk"], false);
            assert!(check_day("2026-12-17") && !check_day("2026-1-17"));
        });
    }
}
