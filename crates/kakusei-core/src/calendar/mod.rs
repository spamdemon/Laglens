//! The calendar: events, repeats, reminders and .ics files, connected to the
//! Journal.
//!
//! - Events are kept in Kakusei's data folder (`calendar\calendar.json`) as
//!   times on this PC's clock. A copy is kept for each of the last 7 days the
//!   calendar changed, and deleted events wait in Trash for 30 days.
//! - A private event keeps its name, place and notes in the Journal, encrypted
//!   with the journal password. Only its time stays here, so the calendar can
//!   show the time as busy and remind you ("Private event at 15:00") while the
//!   Journal is locked.
//! - While the Journal is open, the calendar shows its entries and moods on
//!   their days. Nothing from the Journal is written to the calendar's file.
//! - .ics files (Google Calendar, Outlook, Apple Calendar) can be brought in
//!   and saved, on this PC only: the calendar never goes online.
//!
//! Events are the user's own, not changes to the PC, so they aren't in the
//! change log. Ask Kakusei gets counts and busy times, never names, places,
//! notes or private events.

pub mod date;
pub mod ics;

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::changes::{data_dir, now_unix};
use crate::journal::{self, DayMark, PrivateText};

pub const MAX_EVENTS: usize = 20_000;
pub const MAX_TITLE: usize = 200;
pub const MAX_LOCATION: usize = 300;
pub const MAX_NOTES: usize = 20_000;
pub const MAX_REMINDERS: usize = 5;
/// The earliest a reminder can come: four weeks before.
pub const MAX_REMINDER: u32 = 28 * 1440;
pub const MAX_SKIPS: usize = 2000;
pub const MAX_INTERVAL: u32 = 99;
pub const MAX_COUNT: u32 = 5000;
pub const TRASH_DAYS: u64 = 30;
pub const BACKUPS_KEPT: usize = 7;
/// The most days one look at the calendar covers (a year view, and a bit).
pub const MAX_RANGE_DAYS: i64 = 400;
/// "" is the theme's accent colour.
pub const COLOURS: [&str; 9] = ["", "blue", "teal", "green", "amber", "orange", "red", "pink", "violet"];
const MAX_TIMED_DAYS: i64 = 31;
const MAX_ALL_DAY_DAYS: i64 = 366;
/// Candidates looked at for one event before giving up (a daily event over two centuries).
const MAX_STEPS: u32 = 200_000;
const FORMAT: u32 = 1;

/// What the calendar says about a private event when it can't show its name.
pub const PRIVATE: &str = "Private event";
const NEEDS_JOURNAL: &str = "Unlock the Journal first: a private event's name, place and notes are kept there, encrypted.";

static LOCK: Mutex<()> = Mutex::new(());

fn lock() -> std::sync::MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn dir() -> PathBuf {
    data_dir().join("calendar")
}
fn file_path() -> PathBuf {
    dir().join("calendar.json")
}
fn backups_dir() -> PathBuf {
    dir().join("backups")
}

// ---------------------------------------------------------------- what's kept

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Freq {
    Daily,
    Weekly,
    Monthly,
    Yearly,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Repeat {
    pub freq: Freq,
    /// Every `interval` days, weeks, months or years.
    #[serde(default = "one")]
    pub interval: u32,
    /// Weekly: the days, 0 = Monday … 6 = Sunday (empty: the day it starts).
    #[serde(default)]
    pub weekdays: Vec<u8>,
    /// Monthly or yearly: on "the 2nd Tuesday" (1–4) or "the last Tuesday" (-1)
    /// instead of on the same date.
    #[serde(default)]
    pub week_of_month: Option<i8>,
    /// The last day it can start, `YYYY-MM-DD`.
    #[serde(default)]
    pub until: Option<String>,
    /// How many times, counting from the first.
    #[serde(default)]
    pub count: Option<u32>,
}

fn one() -> u32 {
    1
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    pub id: String,
    /// Empty for a private event: the Journal keeps it.
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub all_day: bool,
    /// `YYYY-MM-DD` for an all-day event, else `YYYY-MM-DDTHH:MM`.
    pub start: String,
    /// The last day of an all-day event; else when it ends (after it starts).
    pub end: String,
    #[serde(default)]
    pub colour: String,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub repeat: Option<Repeat>,
    /// Days a repeating event doesn't happen, `YYYY-MM-DD` (the day it would start).
    #[serde(default)]
    pub skip: Vec<String>,
    /// Minutes before it starts (0 = when it starts). All-day events count
    /// from 9:00 on the day.
    #[serde(default)]
    pub reminders: Vec<u32>,
    #[serde(default)]
    pub private: bool,
    /// The event's id in the .ics file it came from, so bringing the file in
    /// again updates it instead of adding it twice.
    #[serde(default)]
    pub uid: String,
    pub created: u64,
    pub updated: u64,
    #[serde(default)]
    pub deleted: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// 0 = Monday … 6 = Sunday; None: as Windows has it.
    pub week_start: Option<u8>,
    /// Journal entries and moods on their days, while the Journal is open.
    pub show_journal: bool,
    /// Words written in Books each day.
    pub show_books: bool,
    /// The reminder new events get, in minutes before (None: no reminder).
    pub default_reminder: Option<u32>,
    /// Reminders also as Windows notifications (else only inside Kakusei).
    pub notifications: bool,
    /// Windows notifications say the event's name (private events never do).
    pub names_in_notifications: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { week_start: None, show_journal: true, show_books: true, default_reminder: Some(10), notifications: true, names_in_notifications: true }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Stored {
    kakusei_calendar: u32,
    events: Vec<Event>,
    settings: Settings,
    last_backup_day: String,
}

// ---------------------------------------------------------------- reading and writing

fn read_at(p: &std::path::Path) -> Result<Stored, String> {
    let bytes = fs::read(p).map_err(|e| e.to_string())?;
    serde_json::from_slice::<Stored>(&bytes).map_err(|e| e.to_string())
}

/// The calendar, or an empty one. A file that can't be read is put aside
/// (never overwritten) and the newest backup that reads is used instead.
fn read() -> (Stored, Option<String>) {
    let p = file_path();
    if !p.exists() {
        return (Stored::default(), None);
    }
    match read_at(&p) {
        Ok(s) => (s, None),
        Err(_) => {
            let aside = dir().join(format!("calendar.unreadable-{}.json", now_unix()));
            let _ = fs::rename(&p, &aside);
            for b in backup_names() {
                if let Ok(s) = read_at(&backups_dir().join(&b)) {
                    let _ = write_file(&s);
                    return (s, Some(format!("The calendar file couldn't be read, so Kakusei opened its copy from {}. The unreadable file was kept as {}.", &b[9..19], aside.display())));
                }
            }
            (Stored::default(), Some(format!("The calendar file couldn't be read and there was no copy to open. It was kept as {}.", aside.display())))
        }
    }
}

fn write_file(s: &Stored) -> Result<(), String> {
    fs::create_dir_all(dir()).map_err(|e| format!("Couldn't save the calendar: {e}"))?;
    let mut s = s.clone();
    s.kakusei_calendar = FORMAT;
    let bytes = serde_json::to_vec_pretty(&s).map_err(|e| e.to_string())?;
    let p = file_path();
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, bytes).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save the calendar: {e}"))
}

/// Saves a change, keeping a copy of the calendar as it was on the first
/// change of each day (the last 7 kept).
fn write(s: &mut Stored) -> Result<(), String> {
    let today = date::fmt_day((now_unix() / 86_400) as i64);
    if s.last_backup_day != today && file_path().exists() {
        let d = backups_dir();
        if fs::create_dir_all(&d).is_ok() && fs::copy(file_path(), d.join(format!("calendar-{today}.json"))).is_ok() {
            for old in backup_names().into_iter().skip(BACKUPS_KEPT) {
                let _ = fs::remove_file(d.join(old));
            }
        }
        s.last_backup_day = today;
    }
    write_file(s)
}

/// The daily copies, newest first.
fn backup_names() -> Vec<String> {
    let mut out: Vec<String> = fs::read_dir(backups_dir())
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| n.strip_prefix("calendar-").and_then(|r| r.strip_suffix(".json")).is_some_and(|d| date::parse_day(d).is_some()))
        .collect();
    out.sort_by(|a, b| b.cmp(a));
    out
}

/// A private event's name, place and notes leave the daily copies too, so
/// they're only in the Journal.
fn scrub_backups(id: &str) {
    for name in backup_names() {
        let p = backups_dir().join(&name);
        let Ok(mut s) = read_at(&p) else { continue };
        let mut changed = false;
        for e in s.events.iter_mut().filter(|e| e.id == id) {
            if !(e.title.is_empty() && e.location.is_empty() && e.notes.is_empty()) {
                e.title.clear();
                e.location.clear();
                e.notes.clear();
                changed = true;
            }
        }
        if changed {
            if let Ok(bytes) = serde_json::to_vec_pretty(&s) {
                let tmp = p.with_extension("json.tmp");
                let _ = fs::write(&tmp, bytes).and_then(|_| fs::rename(&tmp, &p));
            }
        }
    }
}

/// Events in Trash for 30 days are deleted for good (and so is a private
/// one's text in the Journal, when it's open).
fn purge_old(s: &mut Stored) -> bool {
    let now = now_unix();
    let old: Vec<String> = s.events.iter().filter(|e| e.deleted.is_some_and(|d| now.saturating_sub(d) > TRASH_DAYS * 86_400)).map(|e| e.id.clone()).collect();
    if old.is_empty() {
        return false;
    }
    s.events.retain(|e| !old.contains(&e.id));
    let _ = journal::drop_private_texts(&old);
    true
}

fn load() -> (Stored, Option<String>) {
    let (mut s, notice) = read();
    if purge_old(&mut s) {
        let _ = write(&mut s);
    }
    (s, notice)
}

fn new_id() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

// ---------------------------------------------------------------- when events happen

/// An event's first occurrence: the day and time it starts and ends (all-day:
/// no times, and the end is its last day).
#[derive(Debug, Clone, Copy, PartialEq)]
struct Span {
    start_day: i64,
    start_min: Option<u32>,
    end_day: i64,
    end_min: Option<u32>,
}

fn span(e: &Event) -> Option<Span> {
    let (sd, sm) = date::parse_when(&e.start)?;
    let (ed, em) = date::parse_when(&e.end)?;
    Some(Span { start_day: sd, start_min: sm, end_day: ed, end_min: em })
}

fn weekdays_of(r: &Repeat, first: i64) -> Vec<i64> {
    let mut w: Vec<i64> = r.weekdays.iter().filter(|d| **d < 7).map(|d| i64::from(*d)).collect();
    if w.is_empty() {
        w.push(i64::from(date::weekday(first)));
    }
    w.sort_unstable();
    w.dedup();
    w
}

/// The day of a monthly or yearly repeat in a month, if it has one.
fn day_in_month(y: i64, m: u32, first: i64, r: &Repeat) -> Option<i64> {
    match r.week_of_month {
        Some(nth) => date::nth_weekday(y, m, date::weekday(first), nth),
        None => {
            let (_, _, d) = date::civil(first);
            (d <= date::days_in_month(y, m)).then(|| date::from_civil(y, m, d))
        }
    }
}

/// The days an event's occurrences start on, for those that overlap `from..=to`.
pub fn starts(e: &Event, from: i64, to: i64) -> Vec<i64> {
    let Some(sp) = span(e) else { return Vec::new() };
    let dur = sp.end_day - sp.start_day;
    let first = sp.start_day;
    let skip: HashSet<i64> = e.skip.iter().filter_map(|s| date::parse_day(s)).collect();
    let mut out = Vec::new();
    let mut keep = |c: i64| {
        if c + dur >= from && c <= to && !skip.contains(&c) {
            out.push(c);
        }
    };
    let Some(r) = &e.repeat else {
        keep(first);
        return out;
    };
    let last = to.min(r.until.as_deref().and_then(date::parse_day).unwrap_or(i64::MAX));
    let count = r.count.map_or(u64::MAX, u64::from);
    let interval = i64::from(r.interval.clamp(1, MAX_INTERVAL));
    // Occurrences so far: skipped ones count, as they do in .ics files.
    let mut n: u64 = 0;
    let mut steps = 0;
    match r.freq {
        Freq::Daily => {
            // The k-th occurrence is k × interval days on, so jump to the first that could overlap.
            let k0 = ((from - dur - first).max(0)) / interval;
            let mut k = k0;
            while (k as u64) < count && steps < MAX_STEPS {
                let c = first + k * interval;
                if c > last {
                    break;
                }
                keep(c);
                k += 1;
                steps += 1;
            }
        }
        Freq::Weekly => {
            let days = weekdays_of(r, first);
            let week0 = first - i64::from(date::weekday(first));
            // Without a count, weeks that end before `from` can be skipped.
            let mut w = if count == u64::MAX { ((from - dur - week0) / (7 * interval) - 1).max(0) } else { 0 };
            'weeks: while steps < MAX_STEPS {
                let base = week0 + 7 * w * interval;
                if base > last {
                    break;
                }
                for d in &days {
                    let c = base + d;
                    if c < first {
                        continue;
                    }
                    if c > last || n >= count {
                        break 'weeks;
                    }
                    n += 1;
                    keep(c);
                }
                w += 1;
                steps += 1;
            }
        }
        Freq::Monthly | Freq::Yearly => {
            let (y0, m0, _) = date::civil(first);
            let months = if r.freq == Freq::Monthly { interval } else { 12 * interval };
            let mut k = 0i64;
            if count == u64::MAX {
                // Jump to about a month before `from`.
                let (fy, fm, _) = date::civil(from - dur);
                let behind = (fy - y0) * 12 + i64::from(fm) - i64::from(m0) - 1;
                k = (behind / months).max(0);
            }
            while steps < MAX_STEPS {
                let (y, m) = date::add_months(y0, m0, k * months);
                if y > 2200 || date::from_civil(y, m, 1) > last {
                    break;
                }
                if let Some(c) = day_in_month(y, m, first, r).filter(|c| *c >= first) {
                    if c > last || n >= count {
                        break;
                    }
                    n += 1;
                    keep(c);
                }
                k += 1;
                steps += 1;
            }
        }
    }
    out
}

/// One time an event happens, as the calendar shows it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Occurrence {
    pub event_id: String,
    pub start: String,
    pub end: String,
    pub all_day: bool,
    pub title: String,
    pub colour: String,
    pub location: String,
    pub notes: String,
    pub private: bool,
    /// A private event while the Journal is locked: its name, place and notes stay hidden.
    pub hidden: bool,
    pub repeats: bool,
    pub reminders: Vec<u32>,
}

fn occurrence(e: &Event, sp: &Span, day: i64, text: Option<&PrivateText>) -> Occurrence {
    let shift = day - sp.start_day;
    let hidden = e.private && text.is_none();
    let (title, location, notes) = match (e.private, text) {
        (true, Some(t)) => (t.title.clone(), t.location.clone(), t.notes.clone()),
        (true, None) => (PRIVATE.to_string(), String::new(), String::new()),
        (false, _) => (e.title.clone(), e.location.clone(), e.notes.clone()),
    };
    Occurrence {
        event_id: e.id.clone(),
        start: date::fmt_when(day, sp.start_min),
        end: date::fmt_when(sp.end_day + shift, sp.end_min),
        all_day: e.all_day,
        title,
        colour: e.colour.clone(),
        location,
        notes,
        private: e.private,
        hidden,
        repeats: e.repeat.is_some(),
        reminders: e.reminders.clone(),
    }
}

fn occurrences(events: &[Event], from: i64, to: i64, texts: Option<&BTreeMap<String, PrivateText>>) -> Vec<Occurrence> {
    let mut out = Vec::new();
    for e in events.iter().filter(|e| e.deleted.is_none()) {
        let Some(sp) = span(e) else { continue };
        let text = if e.private { texts.and_then(|t| t.get(&e.id)) } else { None };
        for d in starts(e, from, to) {
            out.push(occurrence(e, &sp, d, text));
        }
    }
    // By day, all-day first, then by time.
    out.sort_by(|a, b| (&a.start[..10], !a.all_day, &a.start, &a.title).cmp(&(&b.start[..10], !b.all_day, &b.start, &b.title)));
    out
}

// ---------------------------------------------------------------- what the page sees

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalLayer {
    /// none (no journal yet), locked, open, or off (turned off in the calendar's settings).
    pub state: String,
    /// Journal entries on the days shown, while it's open.
    pub days: Vec<DayMark>,
    /// The Journal keeps itself out of screenshots; the calendar does too while it shows the Journal's writing.
    pub hide_from_capture: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RangeView {
    pub from: String,
    pub to: String,
    pub occurrences: Vec<Occurrence>,
    pub journal: JournalLayer,
    /// Words written in Books on the days shown (only days with words).
    pub books: Vec<crate::books::DayWords>,
    pub settings: Settings,
    /// Events in Trash.
    pub trash: usize,
    /// All events, the Trash left out.
    pub total: usize,
    pub notice: Option<String>,
}

fn check_range(from: &str, to: &str) -> Result<(i64, i64), String> {
    let (Some(f), Some(t)) = (date::parse_day(from), date::parse_day(to)) else { return Err("That isn't a day the calendar knows.".into()) };
    if t < f || t - f > MAX_RANGE_DAYS {
        return Err("Show at most a year at a time.".into());
    }
    Ok((f, t))
}

/// The calendar for the days `from..=to`. With `with_journal`, it also opens
/// what the Journal keeps for it (when the Journal is unlocked), which counts
/// as using the Journal; reminders look without it.
pub fn range(from: &str, to: &str, with_journal: bool) -> Result<RangeView, String> {
    let (f, t) = check_range(from, to)?;
    let _g = lock();
    let (s, notice) = load();
    let st = journal::status();
    let mut layer = JournalLayer {
        state: if !st.set_up {
            "none"
        } else if !s.settings.show_journal && st.unlocked {
            "off"
        } else if st.unlocked {
            "open"
        } else {
            "locked"
        }
        .into(),
        days: Vec::new(),
        hide_from_capture: false,
    };
    let mut texts = None;
    if with_journal && st.unlocked {
        if s.events.iter().any(|e| e.private && e.deleted.is_none()) {
            texts = journal::private_texts().ok();
        }
        if s.settings.show_journal {
            match journal::marks(from, to) {
                Ok(days) => layer.days = days,
                Err(_) => layer.state = "locked".into(),
            }
        }
        layer.hide_from_capture = (layer.state == "open" || texts.is_some()) && journal::hides_from_capture();
    }
    let books = if s.settings.show_books { crate::books::words_by_day(from, to) } else { Vec::new() };
    Ok(RangeView {
        from: from.into(),
        to: to.into(),
        occurrences: occurrences(&s.events, f, t, texts.as_ref()),
        journal: layer,
        books,
        settings: s.settings.clone(),
        trash: s.events.iter().filter(|e| e.deleted.is_some()).count(),
        total: s.events.iter().filter(|e| e.deleted.is_none()).count(),
        notice,
    })
}

/// One event to change, with a private one's name, place and notes when the
/// Journal is open.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventView {
    #[serde(flatten)]
    pub event: Event,
    /// A private event while the Journal is locked.
    pub hidden: bool,
}

fn view_of(mut e: Event, texts: Option<&BTreeMap<String, PrivateText>>) -> EventView {
    let mut hidden = false;
    if e.private {
        match texts.and_then(|t| t.get(&e.id)) {
            Some(t) => {
                e.title = t.title.clone();
                e.location = t.location.clone();
                e.notes = t.notes.clone();
            }
            None => {
                e.title = PRIVATE.into();
                hidden = true;
            }
        }
    }
    EventView { event: e, hidden }
}

fn private_texts_if_open() -> Option<BTreeMap<String, PrivateText>> {
    journal::status().unlocked.then(journal::private_texts).and_then(Result::ok)
}

pub fn event(id: &str) -> Result<EventView, String> {
    let _g = lock();
    let (s, _) = load();
    let e = s.events.into_iter().find(|e| e.id == id).ok_or("That event isn't in the calendar any more.")?;
    let texts = if e.private { private_texts_if_open() } else { None };
    Ok(view_of(e, texts.as_ref()))
}

/// The events in Trash, newest first.
pub fn trash() -> Vec<EventView> {
    let _g = lock();
    let (s, _) = load();
    let mut out: Vec<Event> = s.events.into_iter().filter(|e| e.deleted.is_some()).collect();
    out.sort_by_key(|e| std::cmp::Reverse(e.deleted));
    let texts = if out.iter().any(|e| e.private) { private_texts_if_open() } else { None };
    out.into_iter().map(|e| view_of(e, texts.as_ref())).collect()
}

// ---------------------------------------------------------------- changing it

/// An event as the page sends it: new without an id.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EventInput {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub all_day: bool,
    pub start: String,
    pub end: String,
    #[serde(default)]
    pub colour: String,
    #[serde(default)]
    pub location: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub repeat: Option<Repeat>,
    #[serde(default)]
    pub reminders: Vec<u32>,
    #[serde(default)]
    pub private: bool,
}

fn clean(s: &str, max: usize, what: &str) -> Result<String, String> {
    let t: String = s.trim().chars().filter(|c| !c.is_control() || *c == '\n' || *c == '\t').collect();
    if t.chars().count() > max {
        return Err(format!("Keep the {what} under {max} characters."));
    }
    Ok(t)
}

/// Checks the times and repeat of an event (as kept or as sent), tidying what it can.
fn check_times(all_day: bool, start: &str, end: &str, repeat: &mut Option<Repeat>, reminders: &mut Vec<u32>) -> Result<(), String> {
    let (Some((sd, sm)), Some((ed, em))) = (date::parse_when(start), date::parse_when(end)) else {
        return Err("Pick a start and end for the event.".into());
    };
    if all_day != sm.is_none() || all_day != em.is_none() {
        return Err("An all-day event has days without times; any other event has times.".into());
    }
    if all_day {
        if ed < sd {
            return Err("The event ends before it starts.".into());
        }
        if ed - sd >= MAX_ALL_DAY_DAYS {
            return Err("An all-day event can last up to a year.".into());
        }
    } else {
        let (a, b) = (date::stamp(sd, sm.unwrap_or(0)), date::stamp(ed, em.unwrap_or(0)));
        if b < a {
            return Err("The event ends before it starts.".into());
        }
        if b - a > MAX_TIMED_DAYS * 1440 {
            return Err("An event with times can last up to a month. Make it an all-day event, or one that repeats.".into());
        }
    }
    if let Some(r) = repeat.as_mut() {
        if r.interval == 0 || r.interval > MAX_INTERVAL {
            return Err(format!("Repeat every 1 to {MAX_INTERVAL}."));
        }
        if r.weekdays.iter().any(|d| *d > 6) {
            return Err("That isn't a day of the week.".into());
        }
        r.weekdays.sort_unstable();
        r.weekdays.dedup();
        if r.freq != Freq::Weekly {
            r.weekdays.clear();
        }
        match (r.freq, r.week_of_month) {
            (Freq::Monthly | Freq::Yearly, Some(n)) if !(n == -1 || (1..=5).contains(&n)) => return Err("Pick which week of the month.".into()),
            (Freq::Daily | Freq::Weekly, Some(_)) => r.week_of_month = None,
            _ => {}
        }
        if let Some(n) = r.week_of_month {
            // It has to be the week the event starts in, or its first time wouldn't be on its day.
            let fits = date::week_of_month(sd) == n || (n == -1 && date::is_last_weekday(sd));
            if !fits {
                return Err("The event's first day isn't in that week of the month.".into());
            }
        }
        if let Some(u) = r.until.as_deref() {
            match date::parse_day(u) {
                Some(ud) if ud >= sd => {}
                Some(_) => return Err("It stops repeating before it starts.".into()),
                None => return Err("Pick the last day it repeats.".into()),
            }
        }
        if r.count.is_some_and(|c| c == 0 || c > MAX_COUNT) {
            return Err(format!("Repeat it 1 to {MAX_COUNT} times."));
        }
    }
    if reminders.len() > MAX_REMINDERS {
        return Err(format!("Up to {MAX_REMINDERS} reminders for one event."));
    }
    if reminders.iter().any(|m| *m > MAX_REMINDER) {
        return Err("A reminder can come up to four weeks before.".into());
    }
    reminders.sort_unstable();
    reminders.dedup();
    Ok(())
}

/// Adds or changes an event. A private one needs the Journal open: its name,
/// place and notes go there, encrypted, and only its time is kept here.
pub fn save(input: EventInput) -> Result<EventView, String> {
    let title = clean(&input.title, MAX_TITLE, "name")?;
    let location = clean(&input.location, MAX_LOCATION, "place")?;
    let notes = clean(&input.notes, MAX_NOTES, "notes")?;
    if title.is_empty() {
        return Err("Give the event a name.".into());
    }
    if !COLOURS.contains(&input.colour.as_str()) {
        return Err("Pick one of the calendar's colours.".into());
    }
    let mut repeat = input.repeat.clone();
    let mut reminders = input.reminders.clone();
    check_times(input.all_day, &input.start, &input.end, &mut repeat, &mut reminders)?;
    let _g = lock();
    let (mut s, _) = load();
    let now = now_unix();
    let existing = match &input.id {
        Some(id) => Some(s.events.iter().position(|e| &e.id == id && e.deleted.is_none()).ok_or("That event isn't in the calendar any more.")?),
        None => None,
    };
    if existing.is_none() && s.events.len() >= MAX_EVENTS {
        return Err(format!("The calendar holds up to {MAX_EVENTS} events. Empty the Trash or delete old ones first."));
    }
    let id = input.id.clone().unwrap_or_else(new_id);
    let was_private = existing.is_some_and(|i| s.events[i].private);
    let text = PrivateText { title: title.clone(), location: location.clone(), notes: notes.clone() };
    if input.private {
        // Into the Journal first: if it's locked, nothing changes.
        if !journal::status().unlocked {
            return Err(NEEDS_JOURNAL.into());
        }
        journal::set_private_text(&id, text)?;
    } else if was_private && !journal::status().unlocked {
        return Err(NEEDS_JOURNAL.into());
    }
    let mut e = match existing {
        Some(i) => s.events[i].clone(),
        None => Event {
            id: id.clone(),
            title: String::new(),
            all_day: false,
            start: String::new(),
            end: String::new(),
            colour: String::new(),
            location: String::new(),
            notes: String::new(),
            repeat: None,
            skip: Vec::new(),
            reminders: Vec::new(),
            private: false,
            uid: String::new(),
            created: now,
            updated: now,
            deleted: None,
        },
    };
    let (keep_title, keep_location, keep_notes) = if input.private { (String::new(), String::new(), String::new()) } else { (title, location, notes) };
    e.title = keep_title;
    e.location = keep_location;
    e.notes = keep_notes;
    e.all_day = input.all_day;
    e.start = input.start.clone();
    e.end = input.end.clone();
    e.colour = input.colour.clone();
    if e.repeat != repeat {
        // Skipped days belong to the old pattern.
        e.skip.clear();
    }
    e.repeat = repeat;
    e.reminders = reminders;
    e.private = input.private;
    e.updated = now;
    match existing {
        Some(i) => s.events[i] = e.clone(),
        None => s.events.push(e.clone()),
    }
    write(&mut s)?;
    if input.private && !was_private {
        scrub_backups(&id);
    }
    if was_private && !input.private {
        let _ = journal::drop_private_texts(std::slice::from_ref(&id));
    }
    let texts = if e.private { private_texts_if_open() } else { None };
    Ok(view_of(e, texts.as_ref()))
}

fn find_live(s: &mut Stored, id: &str) -> Result<usize, String> {
    s.events.iter().position(|e| e.id == id && e.deleted.is_none()).ok_or_else(|| "That event isn't in the calendar any more.".to_string())
}

/// To Trash, kept 30 days.
pub fn delete(id: &str) -> Result<(), String> {
    let _g = lock();
    let (mut s, _) = load();
    let i = find_live(&mut s, id)?;
    s.events[i].deleted = Some(now_unix());
    write(&mut s)
}

pub fn restore(id: &str) -> Result<(), String> {
    let _g = lock();
    let (mut s, _) = load();
    let i = s.events.iter().position(|e| e.id == id && e.deleted.is_some()).ok_or("That event isn't in the Trash any more.")?;
    s.events[i].deleted = None;
    s.events[i].updated = now_unix();
    write(&mut s)
}

/// Deletes for good: from Trash, or every event in it. A private event's text
/// leaves the Journal too when it's open (else the next time it is).
pub fn purge(id: Option<&str>) -> Result<usize, String> {
    let _g = lock();
    let (mut s, _) = load();
    let gone: Vec<String> = s.events.iter().filter(|e| e.deleted.is_some() && id.is_none_or(|id| e.id == id)).map(|e| e.id.clone()).collect();
    if id.is_some() && gone.is_empty() {
        return Err("That event isn't in the Trash any more.".into());
    }
    s.events.retain(|e| !gone.contains(&e.id));
    write(&mut s)?;
    let _ = journal::drop_private_texts(&gone);
    Ok(gone.len())
}

/// A repeating event doesn't happen on one day (`skip`), or does again.
pub fn skip_day(id: &str, day: &str, skip: bool) -> Result<(), String> {
    date::parse_day(day).ok_or("That isn't a day the calendar knows.")?;
    let _g = lock();
    let (mut s, _) = load();
    let i = find_live(&mut s, id)?;
    let e = &mut s.events[i];
    if e.repeat.is_none() {
        return Err("Only a repeating event can skip a day. Delete this one instead.".into());
    }
    e.skip.retain(|d| d != day);
    if skip {
        if e.skip.len() >= MAX_SKIPS {
            return Err("That event skips too many days already. Change how it repeats instead.".into());
        }
        e.skip.push(day.to_string());
        e.skip.sort();
    }
    e.updated = now_unix();
    write(&mut s)
}

pub fn settings() -> Settings {
    let _g = lock();
    load().0.settings
}

pub fn set_settings(new: Settings) -> Result<Settings, String> {
    if new.week_start.is_some_and(|d| d > 6) {
        return Err("That isn't a day of the week.".into());
    }
    if new.default_reminder.is_some_and(|m| m > MAX_REMINDER) {
        return Err("A reminder can come up to four weeks before.".into());
    }
    let _g = lock();
    let (mut s, _) = load();
    s.settings = new;
    write(&mut s)?;
    Ok(s.settings)
}

// ---------------------------------------------------------------- .ics files

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    pub added: usize,
    pub updated: usize,
    /// Cancelled events and ones without a usable date.
    pub skipped: usize,
    /// Repeats Kakusei can't follow exactly: kept as their first time, or
    /// with the closest pattern it has.
    pub simplified: usize,
    /// Only the first `MAX_EVENTS` fit.
    pub full: bool,
}

/// Brings in the events of an .ics file. An event brought in before (by its
/// id in the file) is updated instead of added twice. `to_local` turns UTC
/// times into this PC's clock.
pub fn import_ics(text: &str, to_local: &dyn Fn(i64) -> (i64, u32)) -> Result<Imported, String> {
    let parsed = ics::parse(text, to_local)?;
    let _g = lock();
    let (mut s, _) = load();
    let now = now_unix();
    let mut r = Imported { added: 0, updated: 0, skipped: parsed.skipped, simplified: parsed.simplified, full: false };
    for p in parsed.events {
        let mut e = p;
        let mut repeat = e.repeat.take();
        let mut reminders = std::mem::take(&mut e.reminders);
        if check_times(e.all_day, &e.start, &e.end, &mut repeat, &mut reminders).is_err() {
            r.skipped += 1;
            continue;
        }
        e.repeat = repeat;
        e.reminders = reminders;
        e.title = e.title.chars().take(MAX_TITLE).collect();
        e.location = e.location.chars().take(MAX_LOCATION).collect();
        e.notes = e.notes.chars().take(MAX_NOTES).collect();
        e.skip.truncate(MAX_SKIPS);
        let found = (!e.uid.is_empty()).then(|| s.events.iter().position(|x| x.uid == e.uid && x.deleted.is_none())).flatten();
        match found {
            Some(i) => {
                let x = &mut s.events[i];
                let same = (&x.title, x.all_day, &x.start, &x.end, &x.location, &x.notes, &x.repeat, &x.skip, &x.reminders) == (&e.title, e.all_day, &e.start, &e.end, &e.location, &e.notes, &e.repeat, &e.skip, &e.reminders);
                if !same && !x.private {
                    x.title = e.title;
                    x.all_day = e.all_day;
                    x.start = e.start;
                    x.end = e.end;
                    x.location = e.location;
                    x.notes = e.notes;
                    x.repeat = e.repeat;
                    x.skip = e.skip;
                    x.reminders = e.reminders;
                    x.updated = now;
                    r.updated += 1;
                }
            }
            None if s.events.len() < MAX_EVENTS => {
                e.id = new_id();
                e.created = now;
                e.updated = now;
                s.events.push(e);
                r.added += 1;
            }
            None => r.full = true,
        }
    }
    if r.added + r.updated > 0 {
        write(&mut s)?;
    }
    Ok(r)
}

/// The calendar as an .ics file (the Trash and private events left out), and
/// how many private events were left out.
pub fn export_ics() -> (String, usize) {
    let _g = lock();
    let (s, _) = load();
    let live: Vec<&Event> = s.events.iter().filter(|e| e.deleted.is_none()).collect();
    let private = live.iter().filter(|e| e.private).count();
    let out: Vec<&Event> = live.into_iter().filter(|e| !e.private).collect();
    (ics::write(&out), private)
}

// ---------------------------------------------------------------- Ask Kakusei

/// For Ask Kakusei: how many events there are and when this week is busy.
/// Never names, places, notes or private events.
pub fn for_claude(now: (i64, u32)) -> Value {
    let (today, mins) = now;
    let _g = lock();
    let (s, _) = load();
    let mine: Vec<Event> = s.events.into_iter().filter(|e| !e.private).collect();
    let occ = occurrences(&mine, today, today + 6, None);
    let days: Vec<Value> = (0..7)
        .map(|k| {
            let d = today + k;
            let day = date::fmt_day(d);
            let busy: Vec<Value> = occ
                .iter()
                .filter(|o| o.start[..10] <= *day && o.end[..10] >= *day)
                .map(|o| if o.all_day { json!({ "allDay": true }) } else { json!({ "from": o.start, "to": o.end }) })
                .collect();
            let weekday = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][date::weekday(d) as usize];
            json!({ "day": day, "weekday": weekday, "events": busy.len(), "busy": busy })
        })
        .collect();
    json!({
        "now": date::fmt_when(today, Some(mins)),
        "events": mine.iter().filter(|e| e.deleted.is_none()).count(),
        "repeating": mine.iter().filter(|e| e.deleted.is_none() && e.repeat.is_some()).count(),
        "nextSevenDays": days,
        "namesVisibleToAsk": false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn d(s: &str) -> i64 {
        date::parse_day(s).unwrap()
    }

    fn ev(start: &str, end: &str, repeat: Option<Repeat>) -> Event {
        Event {
            id: "e".into(),
            title: "Swim".into(),
            all_day: start.len() == 10,
            start: start.into(),
            end: end.into(),
            colour: String::new(),
            location: String::new(),
            notes: String::new(),
            repeat,
            skip: vec![],
            reminders: vec![],
            private: false,
            uid: String::new(),
            created: 0,
            updated: 0,
            deleted: None,
        }
    }

    fn rep(freq: Freq) -> Repeat {
        Repeat { freq, interval: 1, weekdays: vec![], week_of_month: None, until: None, count: None }
    }

    fn days(e: &Event, from: &str, to: &str) -> Vec<String> {
        starts(e, d(from), d(to)).into_iter().map(date::fmt_day).collect()
    }

    fn input(title: &str, start: &str, end: &str) -> EventInput {
        EventInput { id: None, title: title.into(), all_day: start.len() == 10, start: start.into(), end: end.into(), colour: String::new(), location: String::new(), notes: String::new(), repeat: None, reminders: vec![10], private: false }
    }

    #[test]
    fn one_off_and_multi_day_events_overlap_the_range() {
        let e = ev("2026-12-20", "2026-12-23", None);
        assert_eq!(days(&e, "2026-12-22", "2026-12-28"), ["2026-12-20"], "a trip that started before the week still shows");
        assert!(days(&e, "2026-12-24", "2026-12-28").is_empty());
        let night = ev("2026-12-31T22:00", "2027-01-01T02:00", None);
        assert_eq!(days(&night, "2027-01-01", "2027-01-01"), ["2026-12-31"], "a party past midnight is on New Year's Day too");
    }

    #[test]
    fn daily_weekly_and_skips() {
        let mut e = ev("2026-12-01T07:00", "2026-12-01T08:00", Some(Repeat { interval: 2, ..rep(Freq::Daily) }));
        assert_eq!(days(&e, "2026-12-20", "2026-12-24"), ["2026-12-21", "2026-12-23"]);
        e.skip = vec!["2026-12-21".into()];
        assert_eq!(days(&e, "2026-12-20", "2026-12-24"), ["2026-12-23"]);

        // Every weekday.
        let wk = ev("2026-12-21T09:00", "2026-12-21T17:00", Some(Repeat { weekdays: vec![0, 1, 2, 3, 4], ..rep(Freq::Weekly) }));
        assert_eq!(days(&wk, "2026-12-24", "2026-12-29"), ["2026-12-24", "2026-12-25", "2026-12-28", "2026-12-29"]);
        // Every other week on Tuesday and Thursday, three times in all.
        let fort = ev("2026-12-01T18:00", "2026-12-01T19:00", Some(Repeat { interval: 2, weekdays: vec![1, 3], count: Some(3), ..rep(Freq::Weekly) }));
        assert_eq!(days(&fort, "2026-11-01", "2027-02-01"), ["2026-12-01", "2026-12-03", "2026-12-15"]);
        // A count still counts a skipped day.
        let mut c = ev("2026-12-01", "2026-12-01", Some(Repeat { count: Some(3), ..rep(Freq::Daily) }));
        c.skip = vec!["2026-12-02".into()];
        assert_eq!(days(&c, "2026-11-01", "2027-01-01"), ["2026-12-01", "2026-12-03"]);
    }

    #[test]
    fn monthly_yearly_and_until() {
        // The 31st: months without one are passed over.
        let m = ev("2026-10-31", "2026-10-31", Some(rep(Freq::Monthly)));
        assert_eq!(days(&m, "2026-10-01", "2027-03-31"), ["2026-10-31", "2026-12-31", "2027-01-31", "2027-03-31"]);
        // The 2nd Tuesday, and the last Friday.
        let second = ev("2026-12-08T19:00", "2026-12-08T20:00", Some(Repeat { week_of_month: Some(2), ..rep(Freq::Monthly) }));
        assert_eq!(days(&second, "2027-01-01", "2027-02-28"), ["2027-01-12", "2027-02-09"]);
        let last = ev("2026-12-25", "2026-12-25", Some(Repeat { week_of_month: Some(-1), until: Some("2027-03-01".into()), ..rep(Freq::Monthly) }));
        assert_eq!(days(&last, "2026-12-01", "2027-12-31"), ["2026-12-25", "2027-01-29", "2027-02-26"]);
        // A birthday on 29 February comes in leap years.
        let leap = ev("2028-02-29", "2028-02-29", Some(rep(Freq::Yearly)));
        assert_eq!(days(&leap, "2028-01-01", "2033-01-01"), ["2028-02-29", "2032-02-29"]);
        // Far ahead of a daily event that started long ago, quickly.
        let old = ev("1950-01-01T06:00", "1950-01-01T06:30", Some(rep(Freq::Daily)));
        assert_eq!(days(&old, "2150-06-01", "2150-06-02"), ["2150-06-01", "2150-06-02"]);
        let old_m = ev("1950-01-15", "1950-01-15", Some(rep(Freq::Monthly)));
        assert_eq!(days(&old_m, "2150-06-01", "2150-07-31"), ["2150-06-15", "2150-07-15"]);
        let old_w = ev("1950-01-02", "1950-01-02", Some(rep(Freq::Weekly)));
        assert_eq!(days(&old_w, "2150-06-01", "2150-06-14").len(), 2);
    }

    #[test]
    fn checks_what_the_page_sends() {
        with_temp_data_dir(|| {
            // The open journal is the whole program's: start from a locked one.
            crate::journal::lock();
            assert!(save(input("", "2026-12-22T10:00", "2026-12-22T11:00")).unwrap_err().contains("name"));
            assert!(save(input("Gym", "2026-12-22T10:00", "2026-12-22T09:00")).unwrap_err().contains("before it starts"));
            assert!(save(input("Gym", "2026-12-22", "2026-12-22T09:00")).unwrap_err().contains("all-day"));
            assert!(save(EventInput { colour: "plaid".into(), ..input("Gym", "2026-12-22T10:00", "2026-12-22T11:00") }).unwrap_err().contains("colours"));
            let wrong_week = EventInput { repeat: Some(Repeat { week_of_month: Some(1), ..rep(Freq::Monthly) }), ..input("Club", "2026-12-22", "2026-12-22") };
            assert!(save(wrong_week).unwrap_err().contains("week of the month"));
            assert!(save(EventInput { reminders: vec![1, 2, 3, 4, 5, 6], ..input("Gym", "2026-12-22T10:00", "2026-12-22T11:00") }).is_err());
            assert!(save(EventInput { reminders: vec![MAX_REMINDER + 1], ..input("Gym", "2026-12-22T10:00", "2026-12-22T11:00") }).is_err());
            assert!(save(input("Long", "2026-12-01T10:00", "2027-01-05T11:00")).unwrap_err().contains("up to a month"));
            assert!(range("2026-01-01", "2027-12-31", true).is_err(), "two years at once is too much");
            assert_eq!(range("2026-12-01", "2026-12-31", true).unwrap().occurrences.len(), 0);
        });
    }

    #[test]
    fn save_change_skip_delete_restore_and_purge() {
        with_temp_data_dir(|| {
            // The open journal is the whole program's: start from a locked one.
            crate::journal::lock();
            let e = save(EventInput { repeat: Some(rep(Freq::Weekly)), location: " Pool ".into(), ..input("Swim", "2026-12-22T07:00", "2026-12-22T08:00") }).unwrap();
            assert_eq!((e.event.title.as_str(), e.event.location.as_str(), e.hidden), ("Swim", "Pool", false));
            let r = range("2026-12-21", "2027-01-03", true).unwrap();
            assert_eq!(r.occurrences.iter().map(|o| o.start.as_str()).collect::<Vec<_>>(), ["2026-12-22T07:00", "2026-12-29T07:00"]);
            assert_eq!((r.total, r.trash, r.journal.state.as_str()), (1, 0, "none"));

            skip_day(&e.event.id, "2026-12-29", true).unwrap();
            assert_eq!(range("2026-12-21", "2027-01-03", true).unwrap().occurrences.len(), 1);
            skip_day(&e.event.id, "2026-12-29", false).unwrap();
            assert_eq!(range("2026-12-21", "2027-01-03", true).unwrap().occurrences.len(), 2);

            let moved = save(EventInput { id: Some(e.event.id.clone()), repeat: Some(rep(Freq::Weekly)), ..input("Swim club", "2026-12-23T07:00", "2026-12-23T08:30") }).unwrap();
            assert_eq!((moved.event.created, moved.event.title.as_str()), (e.event.created, "Swim club"));
            assert_eq!(range("2026-12-21", "2026-12-27", true).unwrap().occurrences[0].end, "2026-12-23T08:30");

            delete(&e.event.id).unwrap();
            let r = range("2026-12-21", "2027-01-03", true).unwrap();
            assert_eq!((r.occurrences.len(), r.trash, r.total), (0, 1, 0));
            assert_eq!(trash()[0].event.title, "Swim club");
            restore(&e.event.id).unwrap();
            assert_eq!(range("2026-12-21", "2027-01-03", true).unwrap().occurrences.len(), 2);
            delete(&e.event.id).unwrap();
            assert_eq!(purge(None).unwrap(), 1);
            assert!(trash().is_empty());
            assert!(delete(&e.event.id).is_err());
        });
    }

    #[test]
    fn an_unreadable_file_is_kept_and_a_copy_opened() {
        with_temp_data_dir(|| {
            // The open journal is the whole program's: start from a locked one.
            crate::journal::lock();
            save(input("Dentist", "2026-12-22T15:00", "2026-12-22T15:30")).unwrap();
            // Another change on a new day makes a copy of the calendar as it was.
            let mut s = read().0;
            s.last_backup_day = "2000-01-01".into();
            write_file(&s).unwrap();
            save(input("Gym", "2026-12-23T15:00", "2026-12-23T16:00")).unwrap();
            assert_eq!(backup_names().len(), 1);
            fs::write(file_path(), b"{ not json").unwrap();
            let r = range("2026-12-21", "2026-12-27", true).unwrap();
            assert!(r.notice.as_deref().unwrap_or("").contains("couldn't be read"));
            assert_eq!(r.occurrences.iter().map(|o| o.title.as_str()).collect::<Vec<_>>(), ["Dentist"]);
            assert!(fs::read_dir(dir()).unwrap().flatten().any(|e| e.file_name().to_string_lossy().starts_with("calendar.unreadable-")));
        });
    }

    #[test]
    fn ask_gets_busy_times_not_names() {
        with_temp_data_dir(|| {
            // The open journal is the whole program's: start from a locked one.
            crate::journal::lock();
            save(EventInput { location: "Harley Street".into(), notes: "bring the letter".into(), ..input("Dentist Dr Mo", "2026-12-22T15:00", "2026-12-22T15:30") }).unwrap();
            save(input("Holiday", "2026-12-24", "2026-12-26")).unwrap();
            let v = for_claude((d("2026-12-22"), 600)).to_string();
            for secret in ["Dentist", "Harley", "letter", "Holiday"] {
                assert!(!v.contains(secret), "{secret} reached Ask: {v}");
            }
            assert!(v.contains("2026-12-22T15:00") && v.contains("\"allDay\":true"));
        });
    }

    #[test]
    fn private_events_keep_their_words_in_the_journal() {
        with_temp_data_dir(|| {
            // The open journal is the whole program's: start from a locked one.
            crate::journal::lock();
            let mut i = input("Therapy", "2026-12-22T16:00", "2026-12-22T17:00");
            i.private = true;
            i.notes = "talk about work".into();
            assert_eq!(save(i.clone()).unwrap_err(), NEEDS_JOURNAL, "no journal yet");
            crate::journal::set_up("correct horse battery").unwrap();
            let e = save(i).unwrap();
            assert_eq!((e.event.title.as_str(), e.event.notes.as_str(), e.hidden), ("Therapy", "talk about work", false));
            let file = fs::read_to_string(file_path()).unwrap();
            assert!(!file.contains("Therapy") && !file.contains("work"), "the calendar's file only has the time");
            let open = range("2026-12-22", "2026-12-22", true).unwrap();
            assert_eq!((open.occurrences[0].title.as_str(), open.journal.state.as_str()), ("Therapy", "open"));
            // Reminders look without opening the Journal.
            assert_eq!(range("2026-12-22", "2026-12-22", false).unwrap().occurrences[0].title, PRIVATE);
            assert!(!for_claude((d("2026-12-22"), 0)).to_string().contains("16:00"), "Ask doesn't see private events at all");

            crate::journal::lock();
            let locked = range("2026-12-22", "2026-12-22", true).unwrap();
            assert_eq!((locked.occurrences[0].title.as_str(), locked.occurrences[0].hidden, locked.journal.state.as_str()), (PRIVATE, true, "locked"));
            assert!(event(&e.event.id).unwrap().hidden);
            assert_eq!(save(EventInput { id: Some(e.event.id.clone()), ..input("Therapy", "2026-12-22T16:00", "2026-12-22T17:00") }).unwrap_err(), NEEDS_JOURNAL);
            // Moving it to Trash and back works while locked.
            delete(&e.event.id).unwrap();
            restore(&e.event.id).unwrap();

            crate::journal::unlock("correct horse battery").unwrap();
            let public = save(EventInput { id: Some(e.event.id.clone()), ..input("Therapy", "2026-12-22T16:00", "2026-12-22T17:00") }).unwrap();
            assert!(!public.event.private && public.event.title == "Therapy");
            assert!(crate::journal::private_texts().unwrap().is_empty(), "no longer private: out of the Journal");
        });
    }

    #[test]
    fn making_an_event_private_scrubs_the_daily_copies() {
        with_temp_data_dir(|| {
            // The open journal is the whole program's: start from a locked one.
            crate::journal::lock();
            crate::journal::set_up("correct horse battery").unwrap();
            let e = save(input("Interview at Acme", "2026-12-22T10:00", "2026-12-22T11:00")).unwrap();
            let mut s = read().0;
            s.last_backup_day = "2000-01-01".into();
            write_file(&s).unwrap();
            save(input("Gym", "2026-12-23T15:00", "2026-12-23T16:00")).unwrap();
            let copy = backups_dir().join(&backup_names()[0]);
            assert!(fs::read_to_string(&copy).unwrap().contains("Acme"));
            save(EventInput { id: Some(e.event.id.clone()), private: true, ..input("Interview at Acme", "2026-12-22T10:00", "2026-12-22T11:00") }).unwrap();
            assert!(!fs::read_to_string(&copy).unwrap().contains("Acme"));
            assert!(!fs::read_to_string(file_path()).unwrap().contains("Acme"));
        });
    }

    #[test]
    fn journal_entries_show_on_their_days_while_open() {
        with_temp_data_dir(|| {
            // The open journal is the whole program's: start from a locked one.
            crate::journal::lock();
            crate::journal::set_up("correct horse battery").unwrap();
            let entry = crate::journal::EntryInput { id: None, kind: crate::journal::Kind::Journal, title: String::new(), body: "Snow at last.\nWe built a snowman.".into(), tags: vec![], pinned: false, mood: Some(5), day: Some("2026-12-21".into()) };
            crate::journal::save_entry(entry).unwrap();
            let r = range("2026-12-21", "2026-12-27", true).unwrap();
            assert_eq!(r.journal.days.len(), 1);
            assert_eq!((r.journal.days[0].day.as_str(), r.journal.days[0].title.as_str(), r.journal.days[0].mood), ("2026-12-21", "Snow at last.", Some(5)));
            assert!(r.journal.hide_from_capture, "the Journal's setting carries over");
            set_settings(Settings { show_journal: false, ..Settings::default() }).unwrap();
            let off = range("2026-12-21", "2026-12-27", true).unwrap();
            assert_eq!((off.journal.state.as_str(), off.journal.days.len()), ("off", 0));
            set_settings(Settings::default()).unwrap();
            crate::journal::lock();
            let locked = range("2026-12-21", "2026-12-27", true).unwrap();
            assert_eq!((locked.journal.state.as_str(), locked.journal.days.len()), ("locked", 0));
        });
    }
}
