//! Days and times as the calendar keeps them: the clock on this PC, with no
//! time zone attached ("floating" times). A day is a count of days since
//! 1970-01-01; a time of day is minutes after midnight.

/// Days since 1970-01-01 for a date.
pub fn from_civil(y: i64, m: u32, d: u32) -> i64 {
    let (m, d) = (i64::from(m), i64::from(d));
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// (year, month, day) for days since 1970-01-01.
pub fn civil(n: i64) -> (i64, u32, u32) {
    crate::reports::civil(n)
}

pub fn is_leap(y: i64) -> bool {
    (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
}

pub fn days_in_month(y: i64, m: u32) -> u32 {
    match m {
        2 if is_leap(y) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

/// 0 = Monday … 6 = Sunday.
pub fn weekday(n: i64) -> u32 {
    // 1970-01-01 was a Thursday.
    (n + 3).rem_euclid(7) as u32
}

/// `YYYY-MM-DD`, a real date between 1900 and 2200.
pub fn parse_day(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' || !s.chars().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit()) {
        return None;
    }
    let (y, m, d) = (s[0..4].parse::<i64>().ok()?, s[5..7].parse::<u32>().ok()?, s[8..10].parse::<u32>().ok()?);
    ((1900..=2200).contains(&y) && (1..=12).contains(&m) && d >= 1 && d <= days_in_month(y, m)).then(|| from_civil(y, m, d))
}

pub fn fmt_day(n: i64) -> String {
    let (y, m, d) = civil(n);
    format!("{y:04}-{m:02}-{d:02}")
}

/// `HH:MM` (24-hour) as minutes after midnight.
pub fn parse_time(s: &str) -> Option<u32> {
    let b = s.as_bytes();
    if b.len() != 5 || b[2] != b':' || !b[0..2].iter().chain(&b[3..5]).all(u8::is_ascii_digit) {
        return None;
    }
    let (h, m) = (s[0..2].parse::<u32>().ok()?, s[3..5].parse::<u32>().ok()?);
    (h < 24 && m < 60).then_some(h * 60 + m)
}

/// `YYYY-MM-DD` (a whole day) or `YYYY-MM-DDTHH:MM`.
pub fn parse_when(s: &str) -> Option<(i64, Option<u32>)> {
    match s.len() {
        10 => Some((parse_day(s)?, None)),
        16 if s.as_bytes()[10] == b'T' => Some((parse_day(&s[..10])?, Some(parse_time(&s[11..])?))),
        _ => None,
    }
}

pub fn fmt_when(day: i64, minutes: Option<u32>) -> String {
    match minutes {
        None => fmt_day(day),
        Some(m) => format!("{}T{:02}:{:02}", fmt_day(day), m / 60, m % 60),
    }
}

/// Minutes since 1970-01-01 00:00 on this PC's clock, for comparing times.
pub fn stamp(day: i64, minutes: u32) -> i64 {
    day * 1440 + i64::from(minutes)
}

pub fn from_stamp(s: i64) -> (i64, u32) {
    (s.div_euclid(1440), s.rem_euclid(1440) as u32)
}

/// The month `k` months after (year, month).
pub fn add_months(y: i64, m: u32, k: i64) -> (i64, u32) {
    let i = y * 12 + i64::from(m) - 1 + k;
    (i.div_euclid(12), (i.rem_euclid(12) + 1) as u32)
}

/// The `nth` (1–4) or last (-1) `weekday` of a month, if there is one.
pub fn nth_weekday(y: i64, m: u32, wd: u32, nth: i8) -> Option<i64> {
    let first = from_civil(y, m, 1);
    let last = from_civil(y, m, days_in_month(y, m));
    if nth == -1 {
        Some(last - i64::from((weekday(last) + 7 - wd) % 7))
    } else if (1..=5).contains(&nth) {
        let d = first + i64::from((wd + 7 - weekday(first)) % 7) + 7 * i64::from(nth - 1);
        (d <= last).then_some(d)
    } else {
        None
    }
}

/// Which week of its month a day falls in for "the 2nd Tuesday": 1–5.
pub fn week_of_month(n: i64) -> i8 {
    let (_, _, d) = civil(n);
    ((d - 1) / 7 + 1) as i8
}

/// Whether a day is the last of its weekday in its month.
pub fn is_last_weekday(n: i64) -> bool {
    let (y, m, d) = civil(n);
    d + 7 > days_in_month(y, m)
}

/// The time on this PC's clock now: (day, minutes after midnight).
pub fn local_now() -> (i64, u32) {
    #[cfg(windows)]
    {
        // SAFETY: GetLocalTime only fills in the struct it's given.
        let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
        if let Some(day) = (1..=12).contains(&t.wMonth).then(|| from_civil(i64::from(t.wYear), u32::from(t.wMonth), u32::from(t.wDay))) {
            return (day, u32::from(t.wHour) * 60 + u32::from(t.wMinute));
        }
    }
    let now = crate::changes::now_unix() as i64;
    from_stamp(now.div_euclid(60))
}

/// A moment in UTC (seconds since 1970) on this PC's clock, for times in a
/// calendar file that say they're UTC. Outside Windows it stays UTC.
pub fn utc_to_local(unix: i64) -> (i64, u32) {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::SYSTEMTIME;
        use windows::Win32::System::Time::SystemTimeToTzSpecificLocalTime;
        let (day, mins) = from_stamp(unix.div_euclid(60));
        let (y, m, d) = civil(day);
        if let (Ok(year), Ok(_)) = (u16::try_from(y), u16::try_from(m)) {
            let utc = SYSTEMTIME { wYear: year, wMonth: m as u16, wDay: d as u16, wHour: (mins / 60) as u16, wMinute: (mins % 60) as u16, ..Default::default() };
            let mut local = SYSTEMTIME::default();
            // SAFETY: both structs live for the call; None means this PC's time zone.
            if unsafe { SystemTimeToTzSpecificLocalTime(None, &utc, &mut local) }.is_ok() && (1..=12).contains(&local.wMonth) {
                return (from_civil(i64::from(local.wYear), u32::from(local.wMonth), u32::from(local.wDay)), u32::from(local.wHour) * 60 + u32::from(local.wMinute));
            }
        }
    }
    from_stamp(unix.div_euclid(60))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn days_round_trip_and_check() {
        for s in ["1970-01-01", "2000-02-29", "2026-12-22", "2199-12-31"] {
            assert_eq!(fmt_day(parse_day(s).unwrap()), s);
        }
        for bad in ["2026-02-29", "2026-13-01", "2026-00-10", "1899-12-31", "2026-1-01", "2026/01/01", "２０２６-01-01", ""] {
            assert_eq!(parse_day(bad), None, "{bad}");
        }
        assert_eq!(parse_day("1970-01-01"), Some(0));
        assert_eq!(weekday(parse_day("2026-12-22").unwrap()), 1, "a Tuesday");
        assert_eq!(weekday(0), 3, "1970-01-01 was a Thursday");
    }

    #[test]
    fn times_and_whens() {
        assert_eq!(parse_time("00:00"), Some(0));
        assert_eq!(parse_time("23:59"), Some(1439));
        assert_eq!(parse_time("24:00"), None);
        assert_eq!(parse_time("9:30"), None);
        assert_eq!(parse_when("2026-12-22T15:05"), Some((parse_day("2026-12-22").unwrap(), Some(905))));
        assert_eq!(parse_when("2026-12-22"), Some((parse_day("2026-12-22").unwrap(), None)));
        assert_eq!(parse_when("2026-12-22 15:05"), None);
        assert_eq!(fmt_when(parse_day("2026-12-22").unwrap(), Some(905)), "2026-12-22T15:05");
    }

    #[test]
    fn months_and_weekdays_of_a_month() {
        assert_eq!(add_months(2026, 11, 3), (2027, 2));
        assert_eq!(add_months(2026, 1, -1), (2025, 12));
        let d = |s| parse_day(s).unwrap();
        assert_eq!(nth_weekday(2026, 12, 1, 2), Some(d("2026-12-08")), "2nd Tuesday");
        assert_eq!(nth_weekday(2026, 12, 4, -1), Some(d("2026-12-25")), "last Friday");
        assert_eq!(nth_weekday(2026, 12, 1, 5), Some(d("2026-12-29")), "5th Tuesday");
        assert_eq!(nth_weekday(2026, 11, 1, 5), None, "November 2026 has four Tuesdays");
        assert_eq!(week_of_month(d("2026-12-22")), 4);
        assert!(is_last_weekday(d("2026-12-25")) && !is_last_weekday(d("2026-12-18")));
        assert_eq!(days_in_month(2028, 2), 29);
        assert_eq!(days_in_month(2100, 2), 28);
    }
}
