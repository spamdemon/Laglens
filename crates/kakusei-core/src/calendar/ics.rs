//! .ics calendar files (RFC 5545), what Google Calendar, Outlook and Apple
//! Calendar save: reads their events (names, times, places, notes, repeats,
//! skipped days and reminders) and writes Kakusei's calendar out as one.
//!
//! Times marked UTC become this PC's clock; times in a named time zone are
//! read as written (the calendar has no time zones).

use std::collections::HashMap;

use super::{date, Event, Freq, Repeat, MAX_COUNT, MAX_INTERVAL, MAX_REMINDER, MAX_REMINDERS};

/// The biggest .ics file Kakusei reads.
pub const MAX_FILE: u64 = 20 * 1024 * 1024;

#[derive(Debug, Default)]
pub struct Parsed {
    pub events: Vec<Event>,
    /// Cancelled events, and ones without a date Kakusei can read.
    pub skipped: usize,
    /// Repeats Kakusei can't follow exactly.
    pub simplified: usize,
}

struct Prop {
    name: String,
    params: Vec<(String, String)>,
    value: String,
}

impl Prop {
    fn param(&self, key: &str) -> Option<&str> {
        self.params.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str())
    }
}

/// Lines with their folded continuations joined back on.
fn unfold(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for raw in text.split('\n') {
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        if let (Some(rest), Some(last)) = (line.strip_prefix([' ', '\t']), out.last_mut()) {
            last.push_str(rest);
        } else if !line.is_empty() {
            out.push(line.to_string());
        }
    }
    out
}

/// Splits on `sep` outside double quotes.
fn split_unquoted(s: &str, sep: char) -> Vec<&str> {
    let mut out = Vec::new();
    let (mut start, mut quoted) = (0, false);
    for (i, c) in s.char_indices() {
        if c == '"' {
            quoted = !quoted;
        } else if c == sep && !quoted {
            out.push(&s[start..i]);
            start = i + c.len_utf8();
        }
    }
    out.push(&s[start..]);
    out
}

fn parse_prop(line: &str) -> Option<Prop> {
    let mut quoted = false;
    let colon = line.char_indices().find(|(_, c)| {
        if *c == '"' {
            quoted = !quoted;
        }
        *c == ':' && !quoted
    })?;
    let (head, value) = (&line[..colon.0], &line[colon.0 + 1..]);
    let mut parts = split_unquoted(head, ';').into_iter();
    let name = parts.next()?.trim().to_ascii_uppercase();
    let params = parts.filter_map(|p| p.split_once('=')).map(|(k, v)| (k.trim().to_ascii_uppercase(), v.trim().trim_matches('"').to_string())).collect();
    Some(Prop { name, params, value: value.to_string() })
}

fn unescape(v: &str) -> String {
    let mut out = String::with_capacity(v.len());
    let mut chars = v.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            match chars.next() {
                Some('n' | 'N') => out.push('\n'),
                Some(o) => out.push(o),
                None => {}
            }
        } else {
            out.push(c);
        }
    }
    out.trim().to_string()
}

fn escape(v: &str) -> String {
    let mut out = String::with_capacity(v.len());
    for c in v.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            ';' => out.push_str("\\;"),
            ',' => out.push_str("\\,"),
            '\n' => out.push_str("\\n"),
            '\r' => {}
            c => out.push(c),
        }
    }
    out
}

fn digits(s: &str) -> Option<u32> {
    (!s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())).then(|| s.parse().ok()).flatten()
}

/// `YYYYMMDD` as a day.
fn ics_day(s: &str) -> Option<i64> {
    if s.len() != 8 {
        return None;
    }
    let (y, m, d) = (digits(&s[0..4])?, digits(&s[4..6])?, digits(&s[6..8])?);
    date::parse_day(&format!("{y:04}-{m:02}-{d:02}"))
}

/// A date (`YYYYMMDD`) or a date and time (`YYYYMMDDTHHMMSS`, `Z` for UTC),
/// as a day and minutes on this PC's clock.
fn parse_dt(value: &str, is_date: bool, to_local: &dyn Fn(i64) -> (i64, u32)) -> Option<(i64, Option<u32>)> {
    let v = value.trim();
    let day = ics_day(v.get(0..8)?)?;
    if is_date || v.len() == 8 {
        return Some((day, None));
    }
    let t = v.get(8..)?.strip_prefix('T')?;
    let (t, utc) = match t.strip_suffix(['Z', 'z']) {
        Some(t) => (t, true),
        None => (t, false),
    };
    if t.len() < 4 {
        return None;
    }
    let (h, m) = (digits(&t[0..2])?, digits(&t[2..4])?);
    let s = if t.len() >= 6 { digits(&t[4..6])? } else { 0 };
    if h > 23 || m > 59 || s > 60 {
        return None;
    }
    if utc {
        let (d, mins) = to_local(day * 86_400 + i64::from(h * 3600 + m * 60 + s));
        Some((d, Some(mins)))
    } else {
        Some((day, Some(h * 60 + m)))
    }
}

fn prop_dt(p: &Prop, to_local: &dyn Fn(i64) -> (i64, u32)) -> Option<(i64, Option<u32>)> {
    parse_dt(&p.value, p.param("VALUE").is_some_and(|v| v.eq_ignore_ascii_case("DATE")), to_local)
}

/// A duration (`P1D`, `-PT15M`, `P1W`, `PT1H30M`) in seconds.
fn duration(v: &str) -> Option<i64> {
    let v = v.trim();
    let (sign, v) = match v.strip_prefix('-') {
        Some(r) => (-1, r),
        None => (1, v.strip_prefix('+').unwrap_or(v)),
    };
    let mut rest = v.strip_prefix(['P', 'p'])?;
    let mut total = 0i64;
    let mut in_time = false;
    let mut num = String::new();
    while let Some(c) = rest.chars().next() {
        rest = &rest[c.len_utf8()..];
        match c.to_ascii_uppercase() {
            'T' => in_time = true,
            d if d.is_ascii_digit() => num.push(d),
            unit => {
                let n: i64 = num.parse().ok()?;
                num.clear();
                total += n * match (unit, in_time) {
                    ('W', false) => 7 * 86_400,
                    ('D', false) => 86_400,
                    ('H', true) => 3600,
                    ('M', true) => 60,
                    ('S', true) => 1,
                    _ => return None,
                };
            }
        }
    }
    num.is_empty().then_some(sign * total)
}

const DAYS: [&str; 7] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

/// A BYDAY part: (which week, 0 for every; weekday 0 = Monday).
fn by_day(s: &str) -> Option<(i8, u8)> {
    let s = s.trim().to_ascii_uppercase();
    if s.len() < 2 {
        return None;
    }
    let (n, d) = s.split_at(s.len() - 2);
    let wd = DAYS.iter().position(|x| *x == d)? as u8;
    let n: i8 = if n.is_empty() { 0 } else { n.trim_start_matches('+').parse().ok()? };
    Some((n, wd))
}

/// Turns an RRULE into Kakusei's repeat. The bool is false when the rule had
/// parts it can't follow exactly (it keeps the closest it can).
fn parse_rrule(v: &str, first: i64, to_local: &dyn Fn(i64) -> (i64, u32)) -> (Option<Repeat>, bool) {
    let parts: HashMap<String, String> = v.split(';').filter_map(|p| p.split_once('=')).map(|(k, v)| (k.trim().to_ascii_uppercase(), v.trim().to_string())).collect();
    let freq = match parts.get("FREQ").map(|f| f.to_ascii_uppercase()).as_deref() {
        Some("DAILY") => Freq::Daily,
        Some("WEEKLY") => Freq::Weekly,
        Some("MONTHLY") => Freq::Monthly,
        Some("YEARLY") => Freq::Yearly,
        _ => return (None, false),
    };
    let mut exact = true;
    let mut r = Repeat { freq, interval: 1, weekdays: Vec::new(), week_of_month: None, until: None, count: None };
    if let Some(i) = parts.get("INTERVAL") {
        match i.parse::<u32>() {
            Ok(i) if (1..=MAX_INTERVAL).contains(&i) => r.interval = i,
            _ => exact = false,
        }
    }
    if let Some(c) = parts.get("COUNT") {
        match c.parse::<u32>() {
            Ok(c) if (1..=MAX_COUNT).contains(&c) => r.count = Some(c),
            Ok(c) if c > MAX_COUNT => {
                r.count = Some(MAX_COUNT);
                exact = false;
            }
            _ => exact = false,
        }
    }
    if let Some(u) = parts.get("UNTIL") {
        match parse_dt(u, false, to_local) {
            Some((d, _)) => r.until = Some(date::fmt_day(d.max(first))),
            None => exact = false,
        }
    }
    let days: Vec<(i8, u8)> = parts.get("BYDAY").map(|b| b.split(',').filter_map(by_day).collect()).unwrap_or_default();
    let start_wd = date::weekday(first) as u8;
    match freq {
        Freq::Weekly => {
            if days.iter().any(|(n, _)| *n != 0) {
                exact = false;
            }
            r.weekdays = days.iter().map(|(_, d)| *d).collect();
        }
        Freq::Monthly | Freq::Yearly => match days.as_slice() {
            [] => {}
            [(n, d)] if *n != 0 && *d as u32 == date::weekday(first) => {
                let fits = date::week_of_month(first) == *n || (*n == -1 && date::is_last_weekday(first));
                if fits && (*n == -1 || (1..=5).contains(n)) {
                    r.week_of_month = Some(*n);
                } else {
                    exact = false;
                }
            }
            // "Every Tuesday" in a monthly rule is a weekly event.
            [(0, d)] if freq == Freq::Monthly && r.interval == 1 && *d == start_wd => {
                r.freq = Freq::Weekly;
                r.weekdays = vec![*d];
            }
            _ => exact = false,
        },
        Freq::Daily => {
            if !days.is_empty() {
                // "Every day, but only on weekdays" is weekly on those days.
                if r.interval == 1 && days.iter().all(|(n, _)| *n == 0) {
                    r.freq = Freq::Weekly;
                    r.weekdays = days.iter().map(|(_, d)| *d).collect();
                } else {
                    exact = false;
                }
            }
        }
    }
    let (_, sm, sd) = date::civil(first);
    if let Some(md) = parts.get("BYMONTHDAY") {
        if !(matches!(freq, Freq::Monthly | Freq::Yearly) && md.parse::<u32>().ok() == Some(sd) && r.week_of_month.is_none()) {
            exact = false;
        }
    }
    if let Some(m) = parts.get("BYMONTH") {
        if !(freq == Freq::Yearly && m.parse::<u32>().ok() == Some(sm)) {
            exact = false;
        }
    }
    if ["BYSETPOS", "BYYEARDAY", "BYWEEKNO", "BYHOUR", "BYMINUTE", "BYSECOND"].iter().any(|k| parts.contains_key(*k)) {
        exact = false;
    }
    if r.freq == Freq::Weekly {
        r.weekdays.sort_unstable();
        r.weekdays.dedup();
        // A week whose days don't include the first day: the first day still counts, as in the file.
    }
    (Some(r), exact)
}

#[derive(Default)]
struct Raw {
    uid: String,
    summary: String,
    location: String,
    description: String,
    start: Option<(i64, Option<u32>)>,
    end: Option<(i64, Option<u32>)>,
    duration: Option<i64>,
    rrule: Option<String>,
    exdates: Vec<i64>,
    recurrence: Option<i64>,
    cancelled: bool,
    /// Seconds before the start.
    alarms: Vec<i64>,
}

/// The events in an .ics file.
pub fn parse(text: &str, to_local: &dyn Fn(i64) -> (i64, u32)) -> Result<Parsed, String> {
    if !text.trim_start_matches('\u{feff}').trim_start().to_ascii_uppercase().starts_with("BEGIN:VCALENDAR") {
        return Err("That isn't a calendar (.ics) file.".into());
    }
    let mut raws: Vec<Raw> = Vec::new();
    let mut stack: Vec<String> = Vec::new();
    let mut cur: Option<Raw> = None;
    let mut alarm_trigger: Option<i64> = None;
    for line in unfold(text) {
        let Some(p) = parse_prop(&line) else { continue };
        match p.name.as_str() {
            "BEGIN" => {
                let what = p.value.trim().to_ascii_uppercase();
                if what == "VEVENT" && stack.last().map(String::as_str) == Some("VCALENDAR") {
                    cur = Some(Raw::default());
                }
                if what == "VALARM" {
                    alarm_trigger = None;
                }
                stack.push(what);
                continue;
            }
            "END" => {
                let what = p.value.trim().to_ascii_uppercase();
                if what == "VALARM" {
                    if let (Some(t), Some(r)) = (alarm_trigger.take(), cur.as_mut()) {
                        r.alarms.push(t);
                    }
                }
                if what == "VEVENT" {
                    if let Some(r) = cur.take() {
                        raws.push(r);
                    }
                }
                stack.pop();
                continue;
            }
            _ => {}
        }
        let top = stack.last().map(String::as_str);
        let Some(r) = cur.as_mut() else { continue };
        if top == Some("VALARM") {
            if p.name == "TRIGGER" && !p.param("VALUE").is_some_and(|v| v.eq_ignore_ascii_case("DATE-TIME")) && !p.param("RELATED").is_some_and(|v| v.eq_ignore_ascii_case("END")) {
                alarm_trigger = duration(&p.value).map(|s| -s);
            }
            continue;
        }
        if top != Some("VEVENT") {
            continue;
        }
        match p.name.as_str() {
            "UID" => r.uid = p.value.trim().chars().take(500).collect(),
            "SUMMARY" => r.summary = unescape(&p.value),
            "LOCATION" => r.location = unescape(&p.value),
            "DESCRIPTION" => r.description = unescape(&p.value),
            "DTSTART" => r.start = prop_dt(&p, to_local),
            "DTEND" => r.end = prop_dt(&p, to_local),
            "DURATION" => r.duration = duration(&p.value),
            "RRULE" => r.rrule = Some(p.value.clone()),
            "EXDATE" => {
                let is_date = p.param("VALUE").is_some_and(|v| v.eq_ignore_ascii_case("DATE"));
                for v in p.value.split(',') {
                    if let Some((d, _)) = parse_dt(v, is_date, to_local) {
                        r.exdates.push(d);
                    }
                }
            }
            "RECURRENCE-ID" => r.recurrence = prop_dt(&p, to_local).map(|(d, _)| d),
            "STATUS" => r.cancelled = p.value.trim().eq_ignore_ascii_case("CANCELLED"),
            _ => {}
        }
    }

    let mut out = Parsed::default();
    // A changed or cancelled single time of a repeating event: the repeating one skips that day.
    let mut skips: HashMap<String, Vec<i64>> = HashMap::new();
    for r in raws.iter().filter(|r| r.recurrence.is_some() && !r.uid.is_empty()) {
        skips.entry(r.uid.clone()).or_default().push(r.recurrence.unwrap_or_default());
    }
    for r in raws {
        if r.cancelled {
            if r.recurrence.is_none() {
                out.skipped += 1;
            }
            continue;
        }
        let Some((sd, sm)) = r.start else {
            out.skipped += 1;
            continue;
        };
        let all_day = sm.is_none();
        let (ed, em) = match (r.end, r.duration) {
            (Some((ed, None)), _) if all_day => ((ed - 1).max(sd), None),
            (Some((ed, Some(em))), _) if !all_day && date::stamp(ed, em) >= date::stamp(sd, sm.unwrap_or(0)) => (ed, Some(em)),
            (None, Some(secs)) if all_day => (sd + (secs / 86_400 - 1).max(0), None),
            (None, Some(secs)) if !all_day => {
                let (d, m) = date::from_stamp(date::stamp(sd, sm.unwrap_or(0)) + (secs / 60).max(0));
                (d, Some(m))
            }
            _ => (sd, sm),
        };
        let (repeat, exact) = match (&r.rrule, r.recurrence) {
            (Some(rule), None) => parse_rrule(rule, sd, to_local),
            _ => (None, true),
        };
        if !exact {
            out.simplified += 1;
        }
        let mut skip: Vec<String> = r.exdates.iter().chain(skips.get(&r.uid).filter(|_| r.recurrence.is_none()).into_iter().flatten()).map(|d| date::fmt_day(*d)).collect();
        skip.sort();
        skip.dedup();
        let mut reminders: Vec<u32> = r
            .alarms
            .iter()
            .filter_map(|secs| {
                // All-day reminders count from 9:00 on the day; the file's count from midnight.
                let before = if all_day { secs / 60 + 9 * 60 } else { secs / 60 };
                u32::try_from(before).ok().filter(|m| *m <= MAX_REMINDER)
            })
            .collect();
        reminders.sort_unstable();
        reminders.dedup();
        reminders.truncate(MAX_REMINDERS);
        let uid = match r.recurrence {
            Some(d) if !r.uid.is_empty() => format!("{}#{}", r.uid, date::fmt_day(d)),
            _ => r.uid.clone(),
        };
        let title = if r.summary.is_empty() { "(No name)".to_string() } else { r.summary };
        out.events.push(Event {
            id: String::new(),
            title,
            all_day,
            start: date::fmt_when(sd, sm),
            end: date::fmt_when(ed, em),
            colour: String::new(),
            location: r.location,
            notes: r.description,
            repeat,
            skip: if r.rrule.is_some() { skip } else { Vec::new() },
            reminders,
            private: false,
            uid,
            created: 0,
            updated: 0,
            deleted: None,
        });
    }
    Ok(out)
}

/// Lines longer than 75 bytes are folded, as the format asks.
fn fold(line: &str, out: &mut String) {
    let mut width = 0;
    for c in line.chars() {
        let n = c.len_utf8();
        if width + n > 75 {
            out.push_str("\r\n ");
            width = 1;
        }
        out.push(c);
        width += n;
    }
    out.push_str("\r\n");
}

fn ics_when(day: i64, minutes: Option<u32>) -> String {
    let (y, m, d) = date::civil(day);
    match minutes {
        None => format!("{y:04}{m:02}{d:02}"),
        Some(t) => format!("{y:04}{m:02}{d:02}T{:02}{:02}00", t / 60, t % 60),
    }
}

/// The events as an .ics file.
pub fn write(events: &[&Event]) -> String {
    let mut out = String::new();
    let mut line = |s: String| fold(&s, &mut out);
    line("BEGIN:VCALENDAR".into());
    line("VERSION:2.0".into());
    line("PRODID:-//Kakusei//Calendar//EN".into());
    line("CALSCALE:GREGORIAN".into());
    for e in events {
        let (Some((sd, sm)), Some((ed, em))) = (date::parse_when(&e.start), date::parse_when(&e.end)) else { continue };
        line("BEGIN:VEVENT".into());
        line(format!("UID:{}", if e.uid.is_empty() { format!("{}@kakusei", e.id) } else { e.uid.clone() }));
        let stamp = crate::reports::iso_utc(e.updated as i64).replace(['-', ':'], "");
        line(format!("DTSTAMP:{stamp}"));
        if e.all_day {
            line(format!("DTSTART;VALUE=DATE:{}", ics_when(sd, None)));
            line(format!("DTEND;VALUE=DATE:{}", ics_when(ed + 1, None)));
        } else {
            line(format!("DTSTART:{}", ics_when(sd, sm)));
            line(format!("DTEND:{}", ics_when(ed, em)));
        }
        line(format!("SUMMARY:{}", escape(&e.title)));
        if !e.location.is_empty() {
            line(format!("LOCATION:{}", escape(&e.location)));
        }
        if !e.notes.is_empty() {
            line(format!("DESCRIPTION:{}", escape(&e.notes)));
        }
        if let Some(r) = &e.repeat {
            let mut rule = format!("RRULE:FREQ={}", match r.freq {
                Freq::Daily => "DAILY",
                Freq::Weekly => "WEEKLY",
                Freq::Monthly => "MONTHLY",
                Freq::Yearly => "YEARLY",
            });
            if r.interval > 1 {
                rule.push_str(&format!(";INTERVAL={}", r.interval));
            }
            if r.freq == Freq::Weekly && !r.weekdays.is_empty() {
                rule.push_str(&format!(";BYDAY={}", r.weekdays.iter().filter_map(|d| DAYS.get(*d as usize)).copied().collect::<Vec<_>>().join(",")));
            }
            if let Some(n) = r.week_of_month {
                if r.freq == Freq::Yearly {
                    rule.push_str(&format!(";BYMONTH={}", date::civil(sd).1));
                }
                rule.push_str(&format!(";BYDAY={n}{}", DAYS[date::weekday(sd) as usize]));
            }
            if let Some(c) = r.count {
                rule.push_str(&format!(";COUNT={c}"));
            } else if let Some(u) = r.until.as_deref().and_then(date::parse_day) {
                rule.push_str(&format!(";UNTIL={}", if e.all_day { ics_when(u, None) } else { ics_when(u, Some(23 * 60 + 59)) }));
            }
            line(rule);
            let skips: Vec<String> = e.skip.iter().filter_map(|d| date::parse_day(d)).map(|d| ics_when(d, sm)).collect();
            if !skips.is_empty() {
                line(format!("EXDATE{}:{}", if e.all_day { ";VALUE=DATE" } else { "" }, skips.join(",")));
            }
        }
        for m in &e.reminders {
            // All-day reminders count from 9:00 on the day; the file's from midnight.
            let before = if e.all_day { i64::from(*m) - 9 * 60 } else { i64::from(*m) };
            line("BEGIN:VALARM".into());
            line("ACTION:DISPLAY".into());
            line(format!("DESCRIPTION:{}", escape(&e.title)));
            line(format!("TRIGGER:{}PT{}M", if before >= 0 { "-" } else { "" }, before.abs()));
            line("END:VALARM".into());
        }
        line("END:VEVENT".into());
    }
    line("END:VCALENDAR".into());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// UTC as this PC's clock, for tests: an hour ahead (like Paris in winter).
    fn plus_one(unix: i64) -> (i64, u32) {
        date::from_stamp((unix + 3600).div_euclid(60))
    }

    const GOOGLE: &str = "BEGIN:VCALENDAR\r\nPRODID:-//Google Inc//Google Calendar 70.9054//EN\r\nVERSION:2.0\r\nBEGIN:VTIMEZONE\r\nTZID:Europe/Paris\r\nEND:VTIMEZONE\r\n\
BEGIN:VEVENT\r\nDTSTART:20261222T140000Z\r\nDTEND:20261222T143000Z\r\nUID:dentist@google.com\r\nSUMMARY:Dentist\\, Dr Mo\r\nLOCATION:12 High St\\nLondon\r\nDESCRIPTION:Bring the letter\\; and \r\n the card\r\nBEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-P0DT0H30M0S\r\nEND:VALARM\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20261227\r\nUID:trip@google.com\r\nSUMMARY:Trip to Gran\r\nBEGIN:VALARM\r\nTRIGGER:-PT15H\r\nACTION:DISPLAY\r\nEND:VALARM\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nDTSTART;TZID=Europe/Paris:20261201T190000\r\nDTEND;TZID=Europe/Paris:20261201T200000\r\nRRULE:FREQ=WEEKLY;WKST=MO;BYDAY=TU,TH;UNTIL=20270131T225959Z\r\nEXDATE;TZID=Europe/Paris:20261224T190000,20261231T190000\r\nUID:choir@google.com\r\nSUMMARY:Choir\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nDTSTART;TZID=Europe/Paris:20261215T200000\r\nDTEND;TZID=Europe/Paris:20261215T213000\r\nRECURRENCE-ID;TZID=Europe/Paris:20261215T190000\r\nUID:choir@google.com\r\nSUMMARY:Choir (concert)\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261208\r\nRRULE:FREQ=MONTHLY;BYDAY=2TU\r\nUID:club@google.com\r\nSUMMARY:Book club\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261231\r\nRRULE:FREQ=MONTHLY;BYMONTHDAY=-1\r\nUID:rent@google.com\r\nSUMMARY:Rent\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nDTSTART:20261223T100000Z\r\nUID:gone@google.com\r\nSTATUS:CANCELLED\r\nSUMMARY:Cancelled\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:nodate@google.com\r\nSUMMARY:No date\r\nEND:VEVENT\r\n\
END:VCALENDAR\r\n";

    fn find<'a>(p: &'a Parsed, uid: &str) -> &'a Event {
        p.events.iter().find(|e| e.uid == uid).unwrap()
    }

    #[test]
    fn reads_a_google_calendar_file() {
        let p = parse(GOOGLE, &plus_one).unwrap();
        assert_eq!((p.events.len(), p.skipped, p.simplified), (6, 2, 1), "cancelled and dateless skipped; 'last day of the month' simplified");

        let d = find(&p, "dentist@google.com");
        assert_eq!((d.start.as_str(), d.end.as_str()), ("2026-12-22T15:00", "2026-12-22T15:30"), "UTC on this PC's clock");
        assert_eq!((d.title.as_str(), d.location.as_str(), d.notes.as_str()), ("Dentist, Dr Mo", "12 High St\nLondon", "Bring the letter; and the card"));
        assert_eq!(d.reminders, [30]);

        let t = find(&p, "trip@google.com");
        assert_eq!((t.all_day, t.start.as_str(), t.end.as_str()), (true, "2026-12-24", "2026-12-26"), "the file's end day is the day after");
        assert_eq!(t.reminders, [24 * 60], "15 hours before midnight is 9:00 the day before");

        let c = find(&p, "choir@google.com");
        let r = c.repeat.as_ref().unwrap();
        assert_eq!((r.freq, r.weekdays.as_slice(), r.until.as_deref()), (Freq::Weekly, &[1u8, 3][..], Some("2027-01-31")));
        assert_eq!(c.start, "2026-12-01T19:00", "a named time zone is read as written");
        assert_eq!(c.skip, ["2026-12-15", "2026-12-24", "2026-12-31"], "skipped days, and the day the concert moved");
        let concert = find(&p, "choir@google.com#2026-12-15");
        assert_eq!((concert.start.as_str(), concert.repeat.is_none()), ("2026-12-15T20:00", true));

        let club = find(&p, "club@google.com");
        assert_eq!(club.repeat.as_ref().unwrap().week_of_month, Some(2));
        assert_eq!((club.start.as_str(), club.end.as_str()), ("2026-12-08", "2026-12-08"), "an all-day event without an end is one day");
    }

    #[test]
    fn refuses_what_isnt_a_calendar() {
        assert!(parse("hello", &plus_one).is_err());
        assert!(parse("", &plus_one).is_err());
        let p = parse("BEGIN:VCALENDAR\nEND:VCALENDAR\n", &plus_one).unwrap();
        assert!(p.events.is_empty());
    }

    #[test]
    fn durations() {
        assert_eq!(duration("PT1H30M"), Some(5400));
        assert_eq!(duration("-PT15M"), Some(-900));
        assert_eq!(duration("P1W"), Some(604_800));
        assert_eq!(duration("P1DT2H"), Some(93_600));
        assert_eq!(duration("P1H"), None, "hours need the T");
        assert_eq!(duration("15M"), None);
    }

    #[test]
    fn writes_what_it_reads_back() {
        let p = parse(GOOGLE, &plus_one).unwrap();
        let mut events = p.events.clone();
        for (i, e) in events.iter_mut().enumerate() {
            e.id = format!("{i:032x}");
            e.notes = e.notes.repeat(5);
        }
        let text = write(&events.iter().collect::<Vec<_>>());
        assert!(text.lines().all(|l| l.len() <= 76), "folded at 75 bytes (plus the \\r)");
        assert!(text.contains("SUMMARY:Dentist\\, Dr Mo"));
        let back = parse(&text, &|u| date::from_stamp(u.div_euclid(60))).unwrap();
        assert_eq!(back.events.len(), events.len());
        for (a, b) in events.iter().zip(&back.events) {
            assert_eq!((&a.title, &a.start, &a.end, &a.location, &a.notes), (&b.title, &b.start, &b.end, &b.location, &b.notes));
            assert_eq!((&a.repeat, &a.skip, &a.reminders), (&b.repeat, &b.skip, &b.reminders), "{}", a.title);
        }
    }
}
