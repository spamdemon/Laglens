// Days and times as the calendar keeps them: this PC's clock, no time zones.
// A day is a count of days since 1970-01-01; a time of day is minutes after
// midnight. Same rules as crates/kakusei-core/src/calendar (the browser
// preview repeats events with `starts` below).

import type { CalendarEvent, CalendarRepeat } from "../types";

export const pad2 = (n: number) => String(n).padStart(2, "0");

export function fromCivil(y: number, m: number, d: number): number {
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function civil(n: number): [number, number, number] {
  const d = new Date(n * 86_400_000);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 0 = Monday … 6 = Sunday. */
export function weekday(n: number): number {
  return (((n + 3) % 7) + 7) % 7;
}

export function parseDay(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1900 || y > 2200 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return fromCivil(y, mo, d);
}

export function fmtDay(n: number): string {
  const [y, m, d] = civil(n);
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function parseTime(s: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(s);
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}

export function fmtTime(min: number): string {
  return `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;
}

/** YYYY-MM-DD or YYYY-MM-DDTHH:MM. */
export function parseWhen(s: string): { day: number; min: number | null } | null {
  if (s.length === 10) {
    const day = parseDay(s);
    return day === null ? null : { day, min: null };
  }
  if (s.length === 16 && s[10] === "T") {
    const day = parseDay(s.slice(0, 10));
    const min = parseTime(s.slice(11));
    return day === null || min === null ? null : { day, min };
  }
  return null;
}

export function fmtWhen(day: number, min: number | null): string {
  return min === null ? fmtDay(day) : `${fmtDay(day)}T${fmtTime(min)}`;
}

/** Minutes since 1970 on this PC's clock. */
export const stamp = (day: number, min: number) => day * 1440 + min;

export function addMonths(y: number, m: number, k: number): [number, number] {
  const i = y * 12 + m - 1 + k;
  return [Math.floor(i / 12), (((i % 12) + 12) % 12) + 1];
}

export function nthWeekday(y: number, m: number, wd: number, nth: number): number | null {
  const first = fromCivil(y, m, 1);
  const last = fromCivil(y, m, daysInMonth(y, m));
  if (nth === -1) return last - ((weekday(last) + 7 - wd) % 7);
  if (nth < 1 || nth > 5) return null;
  const d = first + ((wd + 7 - weekday(first)) % 7) + 7 * (nth - 1);
  return d <= last ? d : null;
}

export function weekOfMonth(n: number): number {
  return Math.floor((civil(n)[2] - 1) / 7) + 1;
}

export function isLastWeekday(n: number): boolean {
  const [y, m, d] = civil(n);
  return d + 7 > daysInMonth(y, m);
}

/** Today and now on this PC's clock. */
export function now(): { day: number; min: number } {
  const d = new Date();
  return { day: fromCivil(d.getFullYear(), d.getMonth() + 1, d.getDate()), min: d.getHours() * 60 + d.getMinutes() };
}

export const today = () => now().day;

/** The first day of the week: the setting, else the language's own (Monday if unknown). */
export function weekStartOf(setting: number | null): number {
  if (setting !== null) return setting;
  try {
    const loc = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const info = loc.getWeekInfo?.() ?? loc.weekInfo;
    if (info) return (info.firstDay + 6) % 7;
  } catch {
    // An unusual language tag: Monday.
  }
  return 0;
}

/** The first day of the week `n` is in. */
export function weekOf(n: number, start: number): number {
  return n - ((weekday(n) - start + 7) % 7);
}

// ---------------------------------------------------------------- repeats

function dayInMonth(y: number, m: number, first: number, r: CalendarRepeat): number | null {
  if (r.weekOfMonth !== null) return nthWeekday(y, m, weekday(first), r.weekOfMonth);
  const d = civil(first)[2];
  return d <= daysInMonth(y, m) ? fromCivil(y, m, d) : null;
}

/** The days an event's occurrences start on, for those that overlap from..=to. */
export function starts(e: Pick<CalendarEvent, "start" | "end" | "repeat" | "skip">, from: number, to: number): number[] {
  const s = parseWhen(e.start);
  const en = parseWhen(e.end);
  if (!s || !en) return [];
  const dur = en.day - s.day;
  const first = s.day;
  const skip = new Set(e.skip.map(parseDay).filter((d): d is number => d !== null));
  const out: number[] = [];
  const keep = (c: number) => {
    if (c + dur >= from && c <= to && !skip.has(c)) out.push(c);
  };
  const r = e.repeat;
  if (!r) {
    keep(first);
    return out;
  }
  const until = r.until ? parseDay(r.until) : null;
  const last = Math.min(to, until ?? Infinity);
  const count = r.count ?? Infinity;
  const interval = Math.min(Math.max(r.interval, 1), 99);
  let n = 0;
  let steps = 0;
  if (r.freq === "daily") {
    for (let k = Math.max(0, Math.floor((from - dur - first) / interval)); k < count && steps < 200_000; k++, steps++) {
      const c = first + k * interval;
      if (c > last) break;
      keep(c);
    }
  } else if (r.freq === "weekly") {
    const days = [...new Set(r.weekdays.length ? r.weekdays : [weekday(first)])].sort((a, b) => a - b);
    const week0 = first - weekday(first);
    let w = count === Infinity ? Math.max(0, Math.floor((from - dur - week0) / (7 * interval)) - 1) : 0;
    outer: for (; steps < 200_000; w++, steps++) {
      const base = week0 + 7 * w * interval;
      if (base > last) break;
      for (const d of days) {
        const c = base + d;
        if (c < first) continue;
        if (c > last || n >= count) break outer;
        n++;
        keep(c);
      }
    }
  } else {
    const [y0, m0] = civil(first);
    const months = r.freq === "monthly" ? interval : 12 * interval;
    let k = 0;
    if (count === Infinity) {
      const [fy, fm] = civil(from - dur);
      k = Math.max(0, Math.floor(((fy - y0) * 12 + fm - m0 - 1) / months));
    }
    for (; steps < 200_000; k++, steps++) {
      const [y, m] = addMonths(y0, m0, k * months);
      if (y > 2200 || fromCivil(y, m, 1) > last) break;
      const c = dayInMonth(y, m, first, r);
      if (c === null || c < first) continue;
      if (c > last || n >= count) break;
      n++;
      keep(c);
    }
  }
  return out;
}

// ---------------------------------------------------------------- words

const UTC = { timeZone: "UTC" } as const;
const asDate = (n: number) => new Date(n * 86_400_000);

export function dayLong(n: number): string {
  return asDate(n).toLocaleDateString(undefined, { ...UTC, weekday: "long", day: "numeric", month: "long", year: civil(n)[0] === civil(today())[0] ? undefined : "numeric" });
}

export function dayShort(n: number): string {
  return asDate(n).toLocaleDateString(undefined, { ...UTC, weekday: "short", day: "numeric", month: "short" });
}

export function monthTitle(y: number, m: number): string {
  return asDate(fromCivil(y, m, 1)).toLocaleDateString(undefined, { ...UTC, month: "long", year: "numeric" });
}

export function monthShort(m: number): string {
  return asDate(fromCivil(2026, m, 1)).toLocaleDateString(undefined, { ...UTC, month: "short" });
}

export function weekdayName(wd: number, style: "long" | "short" | "narrow" = "short"): string {
  // 2026-12-21 was a Monday.
  return asDate(fromCivil(2026, 12, 21) + wd).toLocaleDateString(undefined, { ...UTC, weekday: style });
}

export function timeLabel(min: number): string {
  return new Date(Date.UTC(2026, 0, 1, Math.floor(min / 60), min % 60)).toLocaleTimeString(undefined, { ...UTC, hour: "numeric", minute: "2-digit" });
}

/** A compact time for small spaces: "17:30", or "5:30p" where the clock has AM and PM. */
export function timeShort(min: number): string {
  const parts = new Intl.DateTimeFormat(undefined, { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).formatToParts(new Date(Date.UTC(2026, 0, 1, Math.floor(min / 60), min % 60)));
  return parts
    .map((p) => (p.type === "dayPeriod" ? p.value.trim().charAt(0).toLowerCase() : p.type === "literal" && /^\s+$/.test(p.value) ? "" : p.value))
    .join("")
    .replace(/:00(?=[ap]$)/, "");
}

const ORD = ["", "1st", "2nd", "3rd", "4th", "5th"];

export function nthLabel(nth: number): string {
  return nth === -1 ? "last" : (ORD[nth] ?? `${nth}th`);
}

function list(words: string[]): string {
  return words.length <= 1 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** "Every week on Tue and Thu, until 31 Jan 2027". */
export function repeatLabel(r: CalendarRepeat | null, startDay: number): string {
  if (!r) return "Doesn't repeat";
  const every = (unit: string) => (r.interval === 1 ? `Every ${unit}` : `Every ${r.interval} ${unit}s`);
  let s: string;
  if (r.freq === "daily") s = every("day");
  else if (r.freq === "weekly") {
    const days = r.weekdays.length ? r.weekdays : [weekday(startDay)];
    s = days.join(",") === "0,1,2,3,4" && r.interval === 1 ? "Every weekday (Monday to Friday)" : `${every("week")} on ${list(days.map((d) => weekdayName(d)))}`;
  } else if (r.freq === "monthly") {
    s = `${every("month")} on ${r.weekOfMonth !== null ? `the ${nthLabel(r.weekOfMonth)} ${weekdayName(weekday(startDay), "long")}` : `day ${civil(startDay)[2]}`}`;
  } else {
    const md = asDate(startDay).toLocaleDateString(undefined, { ...UTC, day: "numeric", month: "long" });
    s = `${every("year")} on ${r.weekOfMonth !== null ? `the ${nthLabel(r.weekOfMonth)} ${weekdayName(weekday(startDay), "long")} of ${asDate(startDay).toLocaleDateString(undefined, { ...UTC, month: "long" })}` : md}`;
  }
  if (r.count) s += `, ${r.count} time${r.count === 1 ? "" : "s"}`;
  else if (r.until) {
    const u = parseDay(r.until);
    if (u !== null) s += `, until ${asDate(u).toLocaleDateString(undefined, { ...UTC, day: "numeric", month: "short", year: "numeric" })}`;
  }
  return s;
}

/** "10 minutes before", "At 9:00 the day before". */
export function reminderLabel(min: number, allDay: boolean): string {
  if (allDay) {
    // Counted from 9:00 on the day.
    const at = 9 * 60 - min;
    const daysBefore = Math.ceil(-at / 1440);
    const clock = timeLabel(((at % 1440) + 1440) % 1440);
    return daysBefore <= 0 ? `At ${clock} on the day` : daysBefore === 1 ? `At ${clock} the day before` : `At ${clock}, ${daysBefore} days before`;
  }
  if (min === 0) return "When it starts";
  if (min % 10080 === 0) return `${min / 10080} week${min === 10080 ? "" : "s"} before`;
  if (min % 1440 === 0) return `${min / 1440} day${min === 1440 ? "" : "s"} before`;
  if (min % 60 === 0) return `${min / 60} hour${min === 60 ? "" : "s"} before`;
  return `${min} minutes before`;
}

/** When an occurrence's reminder comes, in minutes since 1970 on this PC's clock. */
export function reminderAt(start: string, allDay: boolean, before: number): number | null {
  const w = parseWhen(start);
  if (!w) return null;
  return stamp(w.day, allDay ? 9 * 60 : (w.min ?? 0)) - before;
}

/** "15:00–16:30", "All day", "Until 02:00". */
export function timeRange(start: string, end: string, allDay: boolean, onDay: number): string {
  if (allDay) return "All day";
  const s = parseWhen(start);
  const e = parseWhen(end);
  if (!s || !e || s.min === null || e.min === null) return "";
  const from = s.day < onDay ? null : timeLabel(s.min);
  const to = e.day > onDay ? null : timeLabel(e.min);
  if (from && to) return from === to ? from : `${from}–${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return "All day";
}
