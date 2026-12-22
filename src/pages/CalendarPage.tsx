import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  calendarDelete,
  calendarEvent,
  calendarExport,
  calendarImport,
  calendarMemories,
  calendarPurge,
  calendarRange,
  calendarRestore,
  calendarSave,
  calendarSetSettings,
  calendarSkip,
  calendarTrash,
  journalLock,
  journalStatus,
  journalTouch,
  journalUnlock,
  onJournalLocked,
} from "../api";
import * as D from "../calendar/dates";
import "../calendar/calendar.css";
import { Modal } from "../components/Modal";
import { Toggle } from "../components/Toggle";
import { ago, errMsg } from "../format";
import { announce, CALENDAR_CHANGED, JOURNAL_LOCKED, JOURNAL_OPENED, setCaptureProtection } from "../protect";
import type {
  CalendarEventInput,
  CalendarEventView,
  CalendarFreq,
  CalendarImported,
  CalendarJournalLayer,
  CalendarOccurrence,
  CalendarRange,
  CalendarSettings,
  JournalDayMark,
} from "../types";
import { MOODS } from "./JournalPage";

type Mode = "day" | "week" | "month" | "year" | "upcoming";
const MODES: { id: Mode; label: string }[] = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
  { id: "upcoming", label: "Coming up" },
];
const MODE_KEY = "kakusei.calendar.view";
const UPCOMING_DAYS = 60;
/** Events shown in a month cell before "+N more". */
const CHIPS = 3;
/** Height of an hour in the day and week views, in pixels. */
const HOUR = 44;

export const COLOURS: { id: string; label: string }[] = [
  { id: "", label: "Theme colour" },
  { id: "blue", label: "Blue" },
  { id: "teal", label: "Teal" },
  { id: "green", label: "Green" },
  { id: "amber", label: "Amber" },
  { id: "orange", label: "Orange" },
  { id: "red", label: "Red" },
  { id: "pink", label: "Pink" },
  { id: "violet", label: "Violet" },
];
const TIMED_REMINDERS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
const ALL_DAY_REMINDERS = [0, 900, 1440, 2880, 10080];

const cls = (...names: (string | number | false | null | undefined)[]) => names.filter(Boolean).join(" ");
const moodFace = (n: number | null) => MOODS.find((m) => m.n === n);

function readMode(): Mode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    if (MODES.some((x) => x.id === m)) return m as Mode;
  } catch {
    // Not remembered; the month it is.
  }
  return "month";
}

/** The first and last day an occurrence covers (a timed one ending at midnight doesn't cover the next day). */
function spanOf(o: CalendarOccurrence): [number, number] {
  const s = D.parseWhen(o.start);
  const e = D.parseWhen(o.end);
  if (!s || !e) return [0, -1];
  if (o.allDay) return [s.day, e.day];
  const last = e.min === 0 && e.day > s.day ? e.day - 1 : e.day;
  return [s.day, Math.max(s.day, last)];
}

function onDay(list: CalendarOccurrence[], day: number): CalendarOccurrence[] {
  return list.filter((o) => {
    const [a, b] = spanOf(o);
    return a <= day && day <= b;
  });
}

function isOver(o: CalendarOccurrence, now: { day: number; min: number }): boolean {
  const e = D.parseWhen(o.end);
  if (!e) return false;
  return o.allDay ? e.day < now.day : D.stamp(e.day, e.min ?? 0) <= D.stamp(now.day, now.min);
}

function rangeFor(mode: Mode, day: number, ws: number): [number, number] {
  switch (mode) {
    case "day":
      return [day, day];
    case "week": {
      const a = D.weekOf(day, ws);
      return [a, a + 6];
    }
    case "month": {
      const [y, m] = D.civil(day);
      const a = D.weekOf(D.fromCivil(y, m, 1), ws);
      return [a, a + 41];
    }
    case "year": {
      const y = D.civil(day)[0];
      return [D.fromCivil(y, 1, 1), D.fromCivil(y, 12, 31)];
    }
    case "upcoming": {
      const t = D.today();
      return [t, t + UPCOMING_DAYS - 1];
    }
  }
}

function step(mode: Mode, day: number, dir: number): number {
  const [y, m, d] = D.civil(day);
  if (mode === "day") return day + dir;
  if (mode === "week") return day + 7 * dir;
  if (mode === "month") {
    const [ny, nm] = D.addMonths(y, m, dir);
    return D.fromCivil(ny, nm, Math.min(d, D.daysInMonth(ny, nm)));
  }
  return D.fromCivil(y + dir, m, Math.min(d, D.daysInMonth(y + dir, m)));
}

const UTC_FMT = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...o, timeZone: "UTC" });

function titleFor(mode: Mode, day: number, from: number, to: number): string {
  const [y, m] = D.civil(day);
  if (mode === "month") return D.monthTitle(y, m);
  if (mode === "year") return String(y);
  if (mode === "day") return D.dayLong(day);
  if (mode === "upcoming") return `The next ${UPCOMING_DAYS} days`;
  return UTC_FMT({ day: "numeric", month: "long", year: "numeric" }).formatRange(new Date(from * 86_400_000), new Date(to * 86_400_000));
}

function dayName(d: number, t = D.today()): string {
  if (d === t) return "Today";
  if (d === t + 1) return "Tomorrow";
  if (d === t - 1) return "Yesterday";
  return D.dayLong(d);
}

/** "today", "tomorrow", "Tue 29 Dec": for the middle of a sentence. */
function forDay(d: number, t = D.today()): string {
  if (Math.abs(d - t) <= 1) return dayName(d, t).toLowerCase();
  return D.dayShort(d);
}

function useNow() {
  const [n, setN] = useState(D.now);
  useEffect(() => {
    const timer = window.setInterval(() => setN(D.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return n;
}

function importMessage(r: CalendarImported): string {
  const parts = [r.added && `${r.added} added`, r.updated && `${r.updated} updated`].filter(Boolean);
  let s = parts.length ? `Calendar file brought in: ${parts.join(", ")}.` : "Nothing new in that calendar file: everything in it is already here.";
  if (r.skipped) s += ` ${r.skipped} event${r.skipped === 1 ? " couldn't be read and was" : "s couldn't be read and were"} left out.`;
  if (r.simplified) s += ` ${r.simplified} repeat${r.simplified === 1 ? " was" : "s were"} too unusual to copy exactly and ${r.simplified === 1 ? "was" : "were"} simplified: check ${r.simplified === 1 ? "it" : "them"}.`;
  if (r.full) s += " The calendar is full (20,000 events), so the rest were left out.";
  return s;
}

type Dialog =
  | { kind: "event"; id: string | null; occurrenceDay: string | null; preset: { day: number; min: number | null } | null }
  | { kind: "trash" }
  | { kind: "settings" }
  | null;

/** What the calendar asks the Journal page to open. */
export interface WriteRequest {
  day: string;
  title?: string;
  entryId?: string;
}

/** The calendar: events, repeats, reminders and .ics files, with the Journal's entries and moods on their days while it's open. */
export function CalendarPage(props: {
  notify: (msg: string) => void;
  active: boolean;
  request: { seq: number; day: string } | null;
  onWrite: (r: WriteRequest) => void;
  onOpenJournal: () => void;
}) {
  const { notify, active } = props;
  const [mode, setModeState] = useState<Mode>(readMode);
  const [day, setDay] = useState(D.today);
  const [data, setData] = useState<CalendarRange | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [memories, setMemories] = useState<JournalDayMark[]>([]);
  const ws = D.weekStartOf(data?.settings.weekStart ?? null);
  const [from, to] = useMemo(() => rangeFor(mode, day, ws), [mode, day, ws]);
  const activeRef = useRef(active);
  activeRef.current = active;

  function setMode(m: Mode) {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      // Not remembered this time.
    }
  }

  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    try {
      const r = await calendarRange(D.fmtDay(from), D.fmtDay(to), true);
      if (n !== seq.current) return;
      setData(r);
      setError(null);
    } catch (e) {
      if (n === seq.current) setError(errMsg(e));
    }
  }, [from, to]);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  // The Journal locked or opened, or an event changed: show it (when this page is on screen; it reloads when it comes back).
  useEffect(() => {
    const again = () => activeRef.current && void load();
    const names = [JOURNAL_LOCKED, JOURNAL_OPENED, CALENDAR_CHANGED];
    names.forEach((n) => window.addEventListener(n, again));
    let off: (() => void) | undefined;
    let gone = false;
    onJournalLocked(again).then((u) => (gone ? u() : (off = u)));
    return () => {
      gone = true;
      off?.();
      names.forEach((n) => window.removeEventListener(n, again));
    };
  }, [load]);

  // A day asked for from elsewhere (the Journal, a reminder).
  const handled = useRef(0);
  const request = props.request;
  useEffect(() => {
    if (!request || request.seq === handled.current) return;
    handled.current = request.seq;
    const d = D.parseDay(request.day);
    if (d === null) return;
    setDay(d);
    setModeState((m) => (m === "year" || m === "upcoming" ? "month" : m));
  }, [request]);

  // While the Journal's writing is on screen: using the calendar counts as using the journal, and when the journal
  // locks itself (left too long), it goes from the screen.
  const journal = data?.journal ?? null;
  const journalShown = journal?.state === "open" || !!data?.occurrences.some((o) => o.private && !o.hidden);
  useEffect(() => {
    if (!active || !journalShown) return;
    let touched = Date.now();
    const activity = () => {
      if (Date.now() - touched < 15_000) return;
      touched = Date.now();
      journalTouch().catch(() => void load());
    };
    const events = ["keydown", "pointerdown", "wheel"] as const;
    events.forEach((ev) => window.addEventListener(ev, activity, { passive: true }));
    const timer = window.setInterval(() => {
      journalStatus()
        .then((st) => !st.unlocked && void load())
        .catch(() => {});
    }, 15_000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, activity));
      window.clearInterval(timer);
    };
  }, [active, journalShown, load]);

  // Out of screenshots and screen sharing while the Journal's writing is on screen (the Journal's own setting).
  const hide = !!journal?.hideFromCapture;
  useEffect(() => {
    setCaptureProtection("calendar", active && hide);
  }, [active, hide]);
  useEffect(() => () => setCaptureProtection("calendar", false), []);

  // On this day: what the journal says about this date in earlier years.
  const journalOpen = journal?.state === "open";
  useEffect(() => {
    if (!active || !journalOpen) {
      setMemories([]);
      return;
    }
    let gone = false;
    calendarMemories(D.fmtDay(day))
      .then((m) => !gone && setMemories(m))
      .catch(() => !gone && setMemories([]));
    return () => {
      gone = true;
    };
  }, [active, day, journalOpen]);

  const occ = useMemo(() => data?.occurrences ?? [], [data]);
  const marks = useMemo(() => {
    const m = new Map<number, JournalDayMark[]>();
    for (const x of journal?.days ?? []) {
      const d = D.parseDay(x.day);
      if (d !== null) m.set(d, [...(m.get(d) ?? []), x]);
    }
    return m;
  }, [journal]);
  const words = useMemo(() => {
    const m = new Map<number, number>();
    for (const b of data?.books ?? []) {
      const d = D.parseDay(b.day);
      if (d !== null) m.set(d, b.words);
    }
    return m;
  }, [data]);

  const openOccurrence = (o: CalendarOccurrence) => setDialog({ kind: "event", id: o.eventId, occurrenceDay: o.repeats ? o.start.slice(0, 10) : null, preset: null });
  const newEvent = (d: number, min: number | null = null) => setDialog({ kind: "event", id: null, occurrenceDay: null, preset: { day: d, min } });
  const showDay = (d: number) => {
    setDay(d);
    setMode("day");
  };

  async function doImport() {
    setBusy(true);
    try {
      const r = await calendarImport();
      if (!r) return;
      notify(importMessage(r));
      announce(CALENDAR_CHANGED);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function doExport() {
    setBusy(true);
    try {
      const r = await calendarExport();
      if (!r) return;
      notify(
        `Saved ${r.name}.` +
          (r.privateLeftOut ? ` ${r.privateLeftOut} private event${r.privateLeftOut === 1 ? " was" : "s were"} left out: ${r.privateLeftOut === 1 ? "it stays" : "they stay"} in your Journal.` : ""),
      );
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function lockJournal() {
    await journalLock().catch(() => {});
    announce(JOURNAL_LOCKED);
  }

  const t = D.today();
  const [y, m] = D.civil(day);
  const inRange = day >= from && day <= to;

  return (
    <div className="cal-page">
      <div className="page-head">
        <div>
          <h1>Calendar</h1>
          <p className="muted">Plans, birthdays and things to remember, with your journal entries and moods on their days while the Journal is open.</p>
        </div>
        <button className="btn primary" onClick={() => newEvent(mode === "upcoming" || mode === "year" ? t : day)}>
          New event
        </button>
      </div>

      {data?.notice && <div className="notice warning">{data.notice}</div>}
      {error && (
        <div className="notice warning" role="alert">
          Couldn't open the calendar: {error}{" "}
          <button className="linkish" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}

      <div className="cal-toolbar">
        <div className="tabs" role="tablist" aria-label="View">
          {MODES.map((x) => (
            <button key={x.id} role="tab" aria-selected={mode === x.id} className={cls("tab", mode === x.id && "active")} onClick={() => setMode(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
        {mode !== "upcoming" && (
          <div className="cal-nav">
            <button className="btn small ghost" onClick={() => setDay(step(mode, day, -1))} aria-label={`Previous ${mode}`}>
              ‹
            </button>
            <button className="btn small" onClick={() => setDay(t)} disabled={mode === "day" ? day === t : mode === "year" ? y === D.civil(t)[0] : t >= from && t <= to && (mode !== "month" || D.civil(t)[1] === m)}>
              Today
            </button>
            <button className="btn small ghost" onClick={() => setDay(step(mode, day, 1))} aria-label={`Next ${mode}`}>
              ›
            </button>
          </div>
        )}
        <h2 className="cal-title" aria-live="polite">
          {titleFor(mode, day, from, to)}
        </h2>
        <div className="cal-actions">
          <button className="btn small ghost" onClick={() => void doImport()} disabled={busy} title="Bring in events from a calendar file (.ics)">
            Import
          </button>
          <button className="btn small ghost" onClick={() => void doExport()} disabled={busy || !data?.total} title="Save your calendar as an .ics file">
            Export
          </button>
          <button className="btn small ghost" onClick={() => setDialog({ kind: "trash" })}>
            Trash{data?.trash ? ` (${data.trash})` : ""}
          </button>
          <button className="btn small ghost" onClick={() => setDialog({ kind: "settings" })} disabled={!data}>
            Settings
          </button>
        </div>
      </div>

      {data && data.total === 0 && mode !== "year" && (
        <div className="card cal-empty">
          <p>
            <strong>Your calendar is empty.</strong> Add an event, or bring in the one you already use: export it as an .ics file from Google
            Calendar, Outlook or Apple Calendar, then choose Import.
          </p>
          <div className="row">
            <button className="btn small primary" onClick={() => newEvent(day)}>
              Add an event
            </button>
            <button className="btn small" onClick={() => void doImport()} disabled={busy}>
              Import a calendar file
            </button>
          </div>
        </div>
      )}

      <div className={cls("cal-body", (mode === "upcoming" || mode === "year") && "wide")}>
        <div className="cal-main card">
          {!data && !error && <p className="muted cal-loading">Opening your calendar…</p>}
          {data && mode === "month" && (
            <MonthView
              from={from}
              month={m}
              day={day}
              ws={ws}
              occ={occ}
              marks={marks}
              words={words}
              onSelect={setDay}
              onOpen={openOccurrence}
              onNew={newEvent}
              onMore={showDay}
            />
          )}
          {data && (mode === "week" || mode === "day") && (
            <TimeGrid
              days={mode === "day" ? [day] : Array.from({ length: 7 }, (_, i) => from + i)}
              day={day}
              occ={occ}
              marks={marks}
              onSelect={setDay}
              onShowDay={showDay}
              onOpen={openOccurrence}
              onNew={newEvent}
            />
          )}
          {data && mode === "year" && <YearView year={y} occ={occ} marks={marks} ws={ws} moods={journalOpen} journalState={journal?.state ?? "none"} onPick={showDay} />}
          {data && mode === "upcoming" && <Upcoming from={from} to={to} occ={occ} onOpen={openOccurrence} onNew={() => newEvent(t)} />}
        </div>
        {data && journal && mode !== "upcoming" && mode !== "year" && inRange && (
          <DayPanel
            day={day}
            occ={onDay(occ, day)}
            journal={journal}
            marks={marks.get(day) ?? []}
            memories={memories}
            words={words.get(day) ?? 0}
            onOpen={openOccurrence}
            onNew={newEvent}
            onWrite={props.onWrite}
            onOpenJournal={props.onOpenJournal}
            onLock={() => void lockJournal()}
          />
        )}
      </div>

      {dialog?.kind === "event" && data && (
        <EventDialog
          key={`${dialog.id}-${dialog.occurrenceDay}`}
          id={dialog.id}
          occurrenceDay={dialog.occurrenceDay}
          preset={dialog.preset}
          settings={data.settings}
          journal={journal?.state ?? "none"}
          onClose={() => setDialog(null)}
          onDone={(msg) => {
            setDialog(null);
            notify(msg);
            announce(CALENDAR_CHANGED);
          }}
        />
      )}
      {dialog?.kind === "trash" && (
        <TrashDialog
          notify={notify}
          onClose={() => setDialog(null)}
          onChanged={() => announce(CALENDAR_CHANGED)}
        />
      )}
      {dialog?.kind === "settings" && data && (
        <SettingsDialog
          settings={data.settings}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            notify("Calendar settings saved.");
            announce(CALENDAR_CHANGED);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- bits

function LockGlyph() {
  return (
    <svg className="cal-lock" viewBox="0 0 16 16" width="11" height="11" aria-hidden>
      <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
      <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function Chip(props: { o: CalendarOccurrence; day: number; onOpen: (o: CalendarOccurrence) => void }) {
  const { o } = props;
  const s = D.parseWhen(o.start);
  const time = !o.allDay && s && s.day === props.day && s.min !== null ? D.timeShort(s.min) : null;
  const label = `${o.title}${s && s.min !== null && !o.allDay ? `, ${D.timeRange(o.start, o.end, false, props.day)}` : o.allDay ? ", all day" : ""}${o.private ? ", private" : ""}${o.repeats ? ", repeats" : ""}`;
  return (
    <button
      className={cls("cal-chip", `c-${o.colour || "accent"}`, o.allDay && "all-day", o.hidden && "hidden")}
      onClick={(e) => {
        e.stopPropagation();
        props.onOpen(o);
      }}
      aria-label={label}
      title={label}
    >
      {o.private && <LockGlyph />}
      {time && <span className="cal-chip-time">{time}</span>}
      <span className="cal-chip-title">{o.title}</span>
    </button>
  );
}

/** The day's mood (the average when there's more than one entry), or a dot for an entry without one. */
function DayMood(props: { marks: JournalDayMark[] | undefined }) {
  const ms = props.marks;
  if (!ms?.length) return null;
  const moods = ms.map((x) => x.mood).filter((x): x is number => x !== null);
  const avg = moods.length ? Math.round(moods.reduce((a, b) => a + b, 0) / moods.length) : null;
  const face = moodFace(avg);
  const what = `${ms.length === 1 ? "A journal entry" : `${ms.length} journal entries`}${face ? `, ${face.label.toLowerCase()}` : ""}`;
  return face ? (
    <span className="cal-mood" role="img" aria-label={what} title={what}>
      {face.face}
    </span>
  ) : (
    <span className="cal-entry-dot" role="img" aria-label={what} title={what} />
  );
}

// ---------------------------------------------------------------- month

function MonthView(props: {
  from: number;
  month: number;
  day: number;
  ws: number;
  occ: CalendarOccurrence[];
  marks: Map<number, JournalDayMark[]>;
  words: Map<number, number>;
  onSelect: (d: number) => void;
  onOpen: (o: CalendarOccurrence) => void;
  onNew: (d: number) => void;
  onMore: (d: number) => void;
}) {
  const t = D.today();
  const days = Array.from({ length: 42 }, (_, i) => props.from + i);
  return (
    <div className="cal-month" role="grid" aria-label="Month">
      <div className="cal-weekdays" role="row">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} role="columnheader">
            {D.weekdayName((props.ws + i) % 7)}
          </span>
        ))}
      </div>
      <div className="cal-month-grid">
        {days.map((d) => {
          const list = onDay(props.occ, d);
          const w = props.words.get(d);
          const [, mm, dd] = D.civil(d);
          return (
            <div
              key={d}
              role="gridcell"
              aria-selected={d === props.day}
              className={cls("cal-cell", mm !== props.month && "out", d === t && "today", d === props.day && "selected")}
              onClick={() => props.onSelect(d)}
              onDoubleClick={() => props.onNew(d)}
            >
              <div className="cal-cell-head">
                <button
                  className="cal-num"
                  onClick={(e) => {
                    e.stopPropagation();
                    props.onSelect(d);
                  }}
                  aria-label={`${D.dayLong(d)}${list.length ? `, ${list.length} event${list.length === 1 ? "" : "s"}` : ""}`}
                  aria-current={d === t ? "date" : undefined}
                >
                  {dd}
                </button>
                <DayMood marks={props.marks.get(d)} />
                {!!w && (
                  <span className="cal-words" title={`${w.toLocaleString()} words written in your books`}>
                    ✎ {w >= 1000 ? `${(w / 1000).toFixed(1)}k` : w}
                  </span>
                )}
              </div>
              <div className="cal-chips">
                {list.slice(0, list.length > CHIPS ? CHIPS - 1 : CHIPS).map((o) => (
                  <Chip key={`${o.eventId}-${o.start}`} o={o} day={d} onOpen={props.onOpen} />
                ))}
                {list.length > CHIPS && (
                  <button
                    className="cal-more"
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onMore(d);
                    }}
                  >
                    {list.length - CHIPS + 1} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- day and week

interface Seg {
  o: CalendarOccurrence;
  a: number;
  b: number;
  col: number;
  cols: number;
}

/** A day's timed events as blocks (minutes from midnight), side by side where they overlap. */
function segmentsFor(occ: CalendarOccurrence[], d: number): Seg[] {
  const out: Seg[] = [];
  const da = d * 1440;
  const db = da + 1440;
  for (const o of occ) {
    if (o.allDay) continue;
    const s = D.parseWhen(o.start);
    const e = D.parseWhen(o.end);
    if (!s || !e || s.min === null || e.min === null) continue;
    const sa = D.stamp(s.day, s.min);
    const eb = D.stamp(e.day, e.min);
    if (!(sa < db && (eb > da || (sa === eb && sa >= da)))) continue;
    const a = Math.max(sa, da) - da;
    const b = Math.min(eb, db) - da;
    out.push({ o, a, b: Math.min(1440, Math.max(b, a + 20)), col: 0, cols: 1 });
  }
  out.sort((x, y) => x.a - y.a || y.b - x.b);
  let cluster: Seg[] = [];
  let end = -1;
  let cols: number[] = [];
  const finish = () => {
    const n = Math.max(1, ...cluster.map((s) => s.col + 1));
    cluster.forEach((s) => (s.cols = n));
    cluster = [];
    cols = [];
  };
  for (const s of out) {
    if (cluster.length && s.a >= end) finish();
    let c = cols.findIndex((e) => e <= s.a);
    if (c === -1) {
      c = cols.length;
      cols.push(s.b);
    } else cols[c] = s.b;
    s.col = c;
    cluster.push(s);
    end = Math.max(end, s.b);
  }
  if (cluster.length) finish();
  return out;
}

function TimeGrid(props: {
  days: number[];
  day: number;
  occ: CalendarOccurrence[];
  marks: Map<number, JournalDayMark[]>;
  onSelect: (d: number) => void;
  onShowDay: (d: number) => void;
  onOpen: (o: CalendarOccurrence) => void;
  onNew: (d: number, min: number | null) => void;
}) {
  const now = useNow();
  const scroller = useRef<HTMLDivElement>(null);
  const first = props.days[0];
  const count = props.days.length;
  // Opens at the morning, or a little before now on today.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const n = D.now();
    const showsToday = n.day >= first && n.day < first + count;
    el.scrollTop = Math.max(0, (showsToday ? n.min / 60 - 1.5 : 7) * HOUR);
  }, [first, count]);
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const allDay = props.days.map((d) => onDay(props.occ, d).filter((o) => o.allDay));
  return (
    <div className={cls("cal-tg", count === 1 && "one")} style={{ ["--cols" as string]: count }}>
      <div className="cal-tg-row cal-tg-head">
        <span className="cal-tg-gutter" />
        {props.days.map((d) => (
          <button
            key={d}
            className={cls("cal-tg-day", d === now.day && "today", d === props.day && count > 1 && "selected")}
            onClick={() => (count > 1 ? props.onSelect(d) : undefined)}
            onDoubleClick={() => count > 1 && props.onShowDay(d)}
            aria-label={D.dayLong(d)}
            aria-current={d === now.day ? "date" : undefined}
          >
            <span className="wd">{D.weekdayName(D.weekday(d))}</span>
            <span className="num">{D.civil(d)[2]}</span>
            <DayMood marks={props.marks.get(d)} />
          </button>
        ))}
      </div>
      <div className="cal-tg-row cal-tg-allday">
        <span className="cal-tg-gutter">All day</span>
        {props.days.map((d, i) => (
          <div key={d} className="cal-tg-allday-cell" onDoubleClick={() => props.onNew(d, null)}>
            {allDay[i].map((o) => (
              <Chip key={`${o.eventId}-${o.start}`} o={o} day={d} onOpen={props.onOpen} />
            ))}
          </div>
        ))}
      </div>
      <div className="cal-tg-scroll" ref={scroller}>
        <div className="cal-tg-body" style={{ height: 24 * HOUR }}>
          <div className="cal-tg-hours" aria-hidden>
            {hours.map((h) => (
              <span key={h} style={{ top: h * HOUR }}>
                {h ? D.timeLabel(h * 60) : ""}
              </span>
            ))}
          </div>
          {props.days.map((d) => (
            <div
              key={d}
              className="cal-tg-col"
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                props.onSelect(d);
                const min = Math.floor((e.nativeEvent.offsetY / HOUR) * 2) * 30;
                props.onNew(d, Math.min(23 * 60 + 30, Math.max(0, min)));
              }}
              title="Click to add an event at this time"
            >
              {segmentsFor(props.occ, d).map((s) => {
                const short = s.b - s.a < 50;
                return (
                  <button
                    key={`${s.o.eventId}-${s.o.start}`}
                    className={cls("cal-block", `c-${s.o.colour || "accent"}`, short && "short", s.o.hidden && "hidden", isOver(s.o, now) && "over")}
                    style={{ top: (s.a / 60) * HOUR, height: Math.max(18, ((s.b - s.a) / 60) * HOUR - 2), left: `${(s.col / s.cols) * 100}%`, width: `calc(${100 / s.cols}% - 3px)` }}
                    onClick={() => props.onOpen(s.o)}
                    aria-label={`${s.o.title}, ${D.timeRange(s.o.start, s.o.end, false, d)}${s.o.private ? ", private" : ""}`}
                    title={`${s.o.title}, ${D.timeRange(s.o.start, s.o.end, false, d)}`}
                  >
                    <span className="cal-block-title">
                      {s.o.private && <LockGlyph />}
                      {s.o.title}
                    </span>
                    {!short && <span className="cal-block-time">{D.timeRange(s.o.start, s.o.end, false, d)}</span>}
                    {s.b - s.a >= 75 && s.o.location && <span className="cal-block-place">{s.o.location}</span>}
                  </button>
                );
              })}
              {d === now.day && <div className="cal-now" style={{ top: (now.min / 60) * HOUR }} aria-hidden />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- year

function YearView(props: {
  year: number;
  occ: CalendarOccurrence[];
  marks: Map<number, JournalDayMark[]>;
  ws: number;
  moods: boolean;
  journalState: CalendarJournalLayer["state"];
  onPick: (d: number) => void;
}) {
  const t = D.today();
  const busy = useMemo(() => {
    const m = new Map<number, number>();
    for (const o of props.occ) {
      const [a, b] = spanOf(o);
      for (let d = a; d <= b && d - a < 400; d++) m.set(d, (m.get(d) ?? 0) + 1);
    }
    return m;
  }, [props.occ]);
  const moodOf = (d: number) => {
    const ms = (props.marks.get(d) ?? []).map((x) => x.mood).filter((x): x is number => x !== null);
    return ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null;
  };
  return (
    <div className="cal-year-wrap">
      <div className="cal-year">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
          const first = D.fromCivil(props.year, m, 1);
          const blanks = (D.weekday(first) - props.ws + 7) % 7;
          const n = D.daysInMonth(props.year, m);
          return (
            <section key={m} className="cal-mini" aria-label={D.monthTitle(props.year, m)}>
              <h3>{D.monthShort(m)}</h3>
              <div className="cal-mini-grid">
                {Array.from({ length: 7 }, (_, i) => (
                  <span key={`h${i}`} className="cal-mini-wd" aria-hidden>
                    {D.weekdayName((props.ws + i) % 7, "narrow")}
                  </span>
                ))}
                {Array.from({ length: blanks }, (_, i) => (
                  <span key={`b${i}`} />
                ))}
                {Array.from({ length: n }, (_, i) => {
                  const d = first + i;
                  const mood = props.moods ? moodOf(d) : null;
                  const count = busy.get(d) ?? 0;
                  const face = moodFace(mood);
                  return (
                    <button
                      key={d}
                      className={cls("cal-mini-day", mood && `mood-${mood}`, count > 0 && "busy", d === t && "today")}
                      onClick={() => props.onPick(d)}
                      aria-label={`${D.dayLong(d)}${count ? `, ${count} event${count === 1 ? "" : "s"}` : ""}${face ? `, ${face.label.toLowerCase()}` : ""}`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <div className="cal-legend">
        <span>
          <span className="cal-mini-day busy sample" aria-hidden>
            1
          </span>{" "}
          Something planned
        </span>
        {props.moods ? (
          MOODS.map((x) => (
            <span key={x.n}>
              <span className={`cal-mini-day mood-${x.n} sample`} aria-hidden />
              {x.label}
            </span>
          ))
        ) : (
          <span className="muted">
            {props.journalState === "locked"
              ? "Unlock the Journal to see your year in moods."
              : props.journalState === "none"
                ? "Keep a journal with moods and your year fills with colour here."
                : "Journal entries are hidden on the calendar (Settings)."}
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- coming up

function Upcoming(props: { from: number; to: number; occ: CalendarOccurrence[]; onOpen: (o: CalendarOccurrence) => void; onNew: () => void }) {
  const now = useNow();
  const days = new Map<number, CalendarOccurrence[]>();
  for (const o of props.occ) {
    if (isOver(o, now)) continue;
    const d = Math.max(spanOf(o)[0], props.from);
    days.set(d, [...(days.get(d) ?? []), o]);
  }
  const list = [...days.entries()].sort(([a], [b]) => a - b);
  if (!list.length)
    return (
      <div className="empty">
        <p>Nothing planned in the next {UPCOMING_DAYS} days.</p>
        <button className="btn small" onClick={props.onNew}>
          Add an event
        </button>
      </div>
    );
  return (
    <div className="cal-upcoming">
      {list.map(([d, items]) => (
        <section key={d}>
          <h3>
            {dayName(d, now.day)}
            {Math.abs(d - now.day) <= 1 && <span className="sub">{D.dayShort(d)}</span>}
          </h3>
          <ul>
            {items.map((o) => (
              <li key={`${o.eventId}-${o.start}`}>
                <OccurrenceRow o={o} day={d} onOpen={props.onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function OccurrenceRow(props: { o: CalendarOccurrence; day: number; onOpen: (o: CalendarOccurrence) => void; over?: boolean }) {
  const { o } = props;
  return (
    <button className={cls("cal-row", props.over && "over")} onClick={() => props.onOpen(o)}>
      <span className={`cal-swatch c-${o.colour || "accent"}`} aria-hidden />
      <span className="cal-row-time">{D.timeRange(o.start, o.end, o.allDay, props.day)}</span>
      <span className="cal-row-main">
        <span className="cal-row-title">
          {o.private && <LockGlyph />}
          {o.title}
          {o.repeats && (
            <span className="cal-repeat" title="Repeats" aria-label="repeats">
              ↻
            </span>
          )}
        </span>
        {o.location && <span className="cal-row-place">{o.location}</span>}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- the day, with the journal

function DayPanel(props: {
  day: number;
  occ: CalendarOccurrence[];
  journal: CalendarJournalLayer;
  marks: JournalDayMark[];
  memories: JournalDayMark[];
  words: number;
  onOpen: (o: CalendarOccurrence) => void;
  onNew: (d: number) => void;
  onWrite: (r: WriteRequest) => void;
  onOpenJournal: () => void;
  onLock: () => void;
}) {
  const now = useNow();
  const d = props.day;
  const iso = D.fmtDay(d);
  const near = Math.abs(d - now.day) <= 1;
  const state = props.journal.state;
  const unlocked = state === "open" || state === "off";
  const past = props.occ.filter((o) => isOver(o, now) && !o.hidden && spanOf(o)[1] === d);
  return (
    <aside className="card cal-panel" aria-label={`The day: ${D.dayLong(d)}`}>
      <header className="cal-panel-head">
        <h2>{dayName(d, now.day)}</h2>
        {near && <span className="muted">{D.dayLong(d)}</span>}
      </header>

      <section>
        {props.occ.length === 0 ? (
          <p className="muted">Nothing planned.</p>
        ) : (
          <ul className="cal-day-list">
            {props.occ.map((o) => (
              <li key={`${o.eventId}-${o.start}`}>
                <OccurrenceRow o={o} day={d} onOpen={props.onOpen} over={isOver(o, now)} />
              </li>
            ))}
          </ul>
        )}
        <button className="btn small" onClick={() => props.onNew(d)}>
          Add an event
        </button>
      </section>

      <section className="cal-panel-journal" aria-label="Journal">
        <h3>Journal</h3>
        {state === "none" && (
          <>
            <p className="muted">Keep a journal, and its entries and moods show on their days here while it's open.</p>
            <button className="btn small ghost" onClick={props.onOpenJournal}>
              Open the Journal
            </button>
          </>
        )}
        {state === "locked" && (
          <>
            <p className="muted">Your journal is locked. Unlock it to see your entries, moods and private events on the calendar.</p>
            <JournalUnlock />
          </>
        )}
        {state === "off" && <p className="muted">Journal entries are hidden on the calendar. Turn them on in Settings.</p>}
        {state === "open" && (
          <>
            {props.marks.length > 0 ? (
              <ul className="cal-entries">
                {props.marks.map((x) => (
                  <li key={x.id}>
                    <button className="cal-entry" onClick={() => props.onWrite({ day: iso, entryId: x.id })}>
                      <span className="cal-entry-mood" aria-hidden>
                        {moodFace(x.mood)?.face ?? "📝"}
                      </span>
                      <span className="cal-entry-title">{x.title || "Untitled entry"}</span>
                      <span className="sub">{x.words} words</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              d <= now.day && <p className="muted">Nothing written about this day.</p>
            )}
          </>
        )}
        {state !== "none" && d <= now.day && (
          <div className="row">
            {!(state === "open" && props.marks.length) && (
              <button className="btn small" onClick={() => props.onWrite({ day: iso })}>
                Write about this day
              </button>
            )}
            {unlocked &&
              past.slice(0, 3).map((o) => (
                <button key={`${o.eventId}-${o.start}`} className="linkish" onClick={() => props.onWrite({ day: iso, title: o.title })}>
                  Write about {o.title}
                </button>
              ))}
          </div>
        )}
        {state === "open" && props.memories.length > 0 && (
          <div className="cal-memories">
            <h4>On this day</h4>
            <ul>
              {props.memories.map((x) => (
                <li key={x.id}>
                  <button className="cal-entry" onClick={() => props.onWrite({ day: x.day, entryId: x.id })}>
                    <span className="cal-entry-year">{x.day.slice(0, 4)}</span>
                    <span className="cal-entry-mood" aria-hidden>
                      {moodFace(x.mood)?.face ?? ""}
                    </span>
                    <span className="cal-entry-title">{x.title || "Untitled entry"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {unlocked && (
          <button className="linkish cal-lock-link" onClick={props.onLock}>
            Lock the journal
          </button>
        )}
      </section>

      {props.words > 0 && (
        <section aria-label="Books">
          <h3>Books</h3>
          <p className="muted">
            You wrote {props.words.toLocaleString()} word{props.words === 1 ? "" : "s"} in your books.
          </p>
        </section>
      )}
    </aside>
  );
}

/** The journal password, typed here to open the Journal without leaving the calendar. */
function JournalUnlock(props: { label?: string }) {
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pw) return;
    setBusy(true);
    setErr(null);
    try {
      await journalUnlock(pw);
      setPw("");
      announce(JOURNAL_OPENED);
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="cal-unlock" onSubmit={(e) => void submit(e)}>
      <input
        type="password"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        placeholder="Journal password"
        aria-label="Journal password"
        autoComplete="current-password"
        disabled={busy}
      />
      <button className="btn small" disabled={busy || !pw}>
        {props.label ?? "Unlock"}
      </button>
      {err && (
        <p className="cal-error" role="alert">
          {err}
        </p>
      )}
    </form>
  );
}

// ---------------------------------------------------------------- the event

interface Draft {
  title: string;
  allDay: boolean;
  startDay: string;
  startTime: string;
  endDay: string;
  endTime: string;
  colour: string;
  location: string;
  notes: string;
  freq: CalendarFreq | "";
  interval: number;
  weekdays: number[];
  /** Monthly or yearly: the nth weekday (1–5, -1 last), or null for the same date. */
  nth: number | null;
  ends: "never" | "until" | "count";
  until: string;
  count: number;
  reminders: number[];
  private: boolean;
}

function blankDraft(preset: { day: number; min: number | null } | null, settings: CalendarSettings): Draft {
  const n = D.now();
  const day = preset?.day ?? n.day;
  const start = preset?.min ?? (day === n.day ? Math.min(23 * 60, (Math.floor(n.min / 60) + 1) * 60) : 9 * 60);
  const end = Math.min(start + 60, 24 * 60 - 1);
  return {
    title: "",
    allDay: false,
    startDay: D.fmtDay(day),
    startTime: D.fmtTime(start),
    endDay: D.fmtDay(day),
    endTime: D.fmtTime(end),
    colour: "",
    location: "",
    notes: "",
    freq: "",
    interval: 1,
    weekdays: [],
    nth: null,
    ends: "never",
    until: D.fmtDay(day + 90),
    count: 10,
    reminders: settings.defaultReminder !== null ? [settings.defaultReminder] : [],
    private: false,
  };
}

function draftOf(e: CalendarEventView): Draft {
  const s = D.parseWhen(e.start)!;
  const en = D.parseWhen(e.end)!;
  const r = e.repeat;
  return {
    title: e.title,
    allDay: e.allDay,
    startDay: D.fmtDay(s.day),
    startTime: D.fmtTime(s.min ?? 9 * 60),
    endDay: D.fmtDay(en.day),
    endTime: D.fmtTime(en.min ?? 10 * 60),
    colour: e.colour,
    location: e.location,
    notes: e.notes,
    freq: r?.freq ?? "",
    interval: r?.interval ?? 1,
    weekdays: r?.weekdays ?? [],
    nth: r?.weekOfMonth ?? null,
    ends: r?.count ? "count" : r?.until ? "until" : "never",
    until: r?.until ?? D.fmtDay(s.day + 90),
    count: r?.count ?? 10,
    reminders: [...e.reminders],
    private: e.private,
  };
}

function inputOf(d: Draft, id: string | null): CalendarEventInput {
  const startDay = D.parseDay(d.startDay);
  return {
    id,
    title: d.title.trim(),
    allDay: d.allDay,
    start: d.allDay ? d.startDay : `${d.startDay}T${d.startTime}`,
    end: d.allDay ? d.endDay : `${d.endDay}T${d.endTime}`,
    colour: d.colour,
    location: d.location,
    notes: d.notes,
    repeat: d.freq
      ? {
          freq: d.freq,
          interval: Math.max(1, Math.min(99, Math.round(d.interval) || 1)),
          weekdays: d.freq === "weekly" ? (d.weekdays.length ? d.weekdays : startDay !== null ? [D.weekday(startDay)] : []) : [],
          weekOfMonth: d.freq === "monthly" || d.freq === "yearly" ? d.nth : null,
          until: d.ends === "until" ? d.until : null,
          count: d.ends === "count" ? Math.max(1, Math.round(d.count) || 1) : null,
        }
      : null,
    reminders: d.reminders,
    private: d.private,
  };
}

function EventDialog(props: {
  id: string | null;
  occurrenceDay: string | null;
  preset: { day: number; min: number | null } | null;
  settings: CalendarSettings;
  journal: CalendarJournalLayer["state"];
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [ev, setEv] = useState<CalendarEventView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(props.id ? null : blankDraft(props.preset, props.settings));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [journal, setJournal] = useState(props.journal);
  const unlocked = journal === "open" || journal === "off";

  const reload = useCallback(async () => {
    if (!props.id) return;
    try {
      const e = await calendarEvent(props.id);
      setEv(e);
      setDraft(draftOf(e));
    } catch (x) {
      setErr(errMsg(x));
    }
  }, [props.id]);
  useEffect(() => {
    void reload();
  }, [reload]);
  // Unlocked from here (or anywhere): the private event's words come back.
  useEffect(() => {
    const opened = () => {
      setJournal("open");
      void reload();
    };
    const locked = () => setJournal("locked");
    window.addEventListener(JOURNAL_OPENED, opened);
    window.addEventListener(JOURNAL_LOCKED, locked);
    return () => {
      window.removeEventListener(JOURNAL_OPENED, opened);
      window.removeEventListener(JOURNAL_LOCKED, locked);
    };
  }, [reload]);

  const set = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));

  /** A new start keeps the event's length, and a repeat that follows the start day follows it. */
  function moveStart(day: string, time: string) {
    setDraft((d) => {
      if (!d) return d;
      const os = D.parseWhen(`${d.startDay}T${d.startTime}`);
      const oe = D.parseWhen(`${d.endDay}T${d.endTime}`);
      const ns = D.parseWhen(`${day}T${time}`);
      if (!os || !oe || !ns) return { ...d, startDay: day, startTime: time };
      const next = { ...d, startDay: day, startTime: time };
      if (d.allDay) {
        const len = Math.max(0, (D.parseDay(d.endDay) ?? os.day) - os.day);
        next.endDay = D.fmtDay(ns.day + len);
      } else {
        const len = Math.max(0, D.stamp(oe.day, oe.min!) - D.stamp(os.day, os.min!));
        const ne = D.stamp(ns.day, ns.min!) + len;
        next.endDay = D.fmtDay(Math.floor(ne / 1440));
        next.endTime = D.fmtTime(ne % 1440);
      }
      if (d.weekdays.length === 1 && d.weekdays[0] === D.weekday(os.day)) next.weekdays = [D.weekday(ns.day)];
      if (d.nth !== null) next.nth = d.nth === -1 && D.isLastWeekday(ns.day) ? -1 : D.weekOfMonth(ns.day);
      return next;
    });
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setErr(null);
    try {
      const saved = await calendarSave(inputOf(draft, ev?.id ?? null));
      const when = D.parseWhen(saved.start);
      props.onDone(`Saved “${saved.title}”${when ? ` for ${forDay(when.day)}` : ""}.`);
    } catch (x) {
      setErr(errMsg(x));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!ev) return;
    setBusy(true);
    try {
      await calendarDelete(ev.id);
      props.onDone(`Moved ${ev.hidden ? "the private event" : `“${ev.title}”`} to the Trash. You can put it back from there for 30 days.`);
    } catch (x) {
      setErr(errMsg(x));
      setBusy(false);
    }
  }

  async function skip(day: string, skipIt: boolean) {
    if (!ev) return;
    setBusy(true);
    try {
      await calendarSkip(ev.id, day, skipIt);
      const n = D.parseDay(day);
      const name = ev.hidden ? "The private event" : `“${ev.title}”`;
      if (skipIt) props.onDone(`${name} is skipped on ${n !== null ? D.dayShort(n) : day}. Open it to put that day back.`);
      else {
        announce(CALENDAR_CHANGED);
        await reload();
        setBusy(false);
      }
    } catch (x) {
      setErr(errMsg(x));
      setBusy(false);
    }
  }

  const title = props.id ? (ev?.hidden ? "Private event" : "Event") : "New event";
  if (!draft)
    return (
      <Modal title={title} onClose={props.onClose} footer={<button className="btn" onClick={props.onClose}>Close</button>}>
        {err ? <p className="cal-error">{err}</p> : <p className="muted">Opening…</p>}
      </Modal>
    );

  const hidden = !!ev?.hidden;
  const startDay = D.parseDay(draft.startDay) ?? D.today();
  const wom = D.weekOfMonth(startDay);
  const wdLong = D.weekdayName(D.weekday(startDay), "long");
  const reminderChoices = (draft.allDay ? ALL_DAY_REMINDERS : TIMED_REMINDERS).filter((r) => !draft.reminders.includes(r));
  const occurrence = props.occurrenceDay ? D.parseDay(props.occurrenceDay) : null;

  return (
    <Modal
      title={title}
      wide
      busy={busy}
      onClose={props.onClose}
      footer={
        <>
          {ev && (
            <button className="btn danger" onClick={() => void remove()} disabled={busy}>
              Delete
            </button>
          )}
          {ev?.repeat && props.occurrenceDay && occurrence !== null && (
            <button className="btn" onClick={() => void skip(props.occurrenceDay!, true)} disabled={busy}>
              Skip {D.dayShort(occurrence)} only
            </button>
          )}
          <span className="cal-footer-gap" />
          <button className="btn ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={busy || hidden || !draft.title.trim()}>
            {busy ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      {hidden && (
        <div className="notice cal-private-note">
          <p>
            <LockGlyph /> This event is private: its name, place and notes are kept in your Journal, encrypted. Unlock the Journal to see or change
            them. You can still delete it.
          </p>
          <JournalUnlock />
        </div>
      )}
      <fieldset className="cal-form" disabled={hidden || busy}>
        <label className="field cal-wide">
          <span className="field-label">Name</span>
          <input value={draft.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} placeholder="Dentist, football, Gran's birthday…" data-autofocus />
        </label>

        <label className="cal-check cal-wide">
          <input
            type="checkbox"
            checked={draft.allDay}
            onChange={(e) => {
              const allDay = e.target.checked;
              setDraft((d) => {
                if (!d) return d;
                const sd = D.parseDay(d.startDay) ?? D.today();
                const ed = Math.max(sd, D.parseDay(d.endDay) ?? sd);
                return {
                  ...d,
                  allDay,
                  endDay: D.fmtDay(allDay ? ed : sd),
                  ...(allDay ? {} : { startTime: "09:00", endTime: "10:00" }),
                  reminders: d.reminders.filter((r) => (allDay ? ALL_DAY_REMINDERS : TIMED_REMINDERS).includes(r)),
                };
              });
            }}
          />
          <span>All day</span>
        </label>

        <div className="field">
          <span className="field-label">Starts</span>
          <div className="cal-when">
            <input type="date" value={draft.startDay} onChange={(e) => e.target.value && moveStart(e.target.value, draft.startTime)} aria-label="Start day" required />
            {!draft.allDay && <input type="time" value={draft.startTime} onChange={(e) => e.target.value && moveStart(draft.startDay, e.target.value)} aria-label="Start time" required />}
          </div>
        </div>
        <div className="field">
          <span className="field-label">{draft.allDay ? "Last day" : "Ends"}</span>
          <div className="cal-when">
            <input type="date" value={draft.endDay} min={draft.startDay} onChange={(e) => e.target.value && set({ endDay: e.target.value })} aria-label={draft.allDay ? "Last day" : "End day"} required />
            {!draft.allDay && <input type="time" value={draft.endTime} onChange={(e) => e.target.value && set({ endTime: e.target.value })} aria-label="End time" required />}
          </div>
        </div>

        <div className="field cal-wide">
          <span className="field-label">Repeats</span>
          <div className="cal-repeat-row">
            <select
              value={draft.freq}
              onChange={(e) => set({ freq: e.target.value as Draft["freq"], weekdays: e.target.value === "weekly" ? [D.weekday(startDay)] : draft.weekdays, nth: null })}
              aria-label="Repeats"
            >
              <option value="">Doesn't repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
            {draft.freq && (
              <label className="cal-inline">
                every
                <input type="number" min={1} max={99} value={draft.interval} onChange={(e) => set({ interval: Number(e.target.value) })} aria-label="Repeat every" />
                {{ daily: "day", weekly: "week", monthly: "month", yearly: "year" }[draft.freq]}
                {draft.interval === 1 ? "" : "s"}
              </label>
            )}
          </div>
          {draft.freq === "weekly" && (
            <div className="cal-weekday-picks" role="group" aria-label="On these days">
              {Array.from({ length: 7 }, (_, i) => (i + D.weekStartOf(props.settings.weekStart)) % 7).map((wd) => {
                const on = (draft.weekdays.length ? draft.weekdays : [D.weekday(startDay)]).includes(wd);
                return (
                  <button
                    key={wd}
                    type="button"
                    className={cls("chip-toggle", on && "on")}
                    aria-pressed={on}
                    onClick={() => {
                      const cur = draft.weekdays.length ? draft.weekdays : [D.weekday(startDay)];
                      const next = on ? cur.filter((x) => x !== wd) : [...cur, wd].sort();
                      set({ weekdays: next.length ? next : cur });
                    }}
                  >
                    {D.weekdayName(wd)}
                  </button>
                );
              })}
            </div>
          )}
          {(draft.freq === "monthly" || draft.freq === "yearly") && (
            <div className="cal-radios" role="radiogroup" aria-label="Which day">
              <label>
                <input type="radio" checked={draft.nth === null} onChange={() => set({ nth: null })} /> On the same date ({D.civil(startDay)[2]})
              </label>
              {wom <= 4 && (
                <label>
                  <input type="radio" checked={draft.nth === wom} onChange={() => set({ nth: wom })} /> On the {D.nthLabel(wom)} {wdLong}
                </label>
              )}
              {D.isLastWeekday(startDay) && (
                <label>
                  <input type="radio" checked={draft.nth === -1} onChange={() => set({ nth: -1 })} /> On the last {wdLong}
                </label>
              )}
            </div>
          )}
          {draft.freq && (
            <div className="cal-repeat-row">
              <select value={draft.ends} onChange={(e) => set({ ends: e.target.value as Draft["ends"] })} aria-label="Stops">
                <option value="never">Keeps going</option>
                <option value="until">Until a day</option>
                <option value="count">A number of times</option>
              </select>
              {draft.ends === "until" && <input type="date" value={draft.until} min={draft.startDay} onChange={(e) => e.target.value && set({ until: e.target.value })} aria-label="Last day it repeats" />}
              {draft.ends === "count" && (
                <label className="cal-inline">
                  <input type="number" min={1} max={5000} value={draft.count} onChange={(e) => set({ count: Number(e.target.value) })} aria-label="Times" /> times
                </label>
              )}
            </div>
          )}
          {draft.freq && <p className="fineprint">{D.repeatLabel(inputOf(draft, null).repeat, startDay)}. Changes apply to every repeat; to drop one day, open it and choose Skip.</p>}
          {ev && ev.skip.length > 0 && (
            <div className="cal-skips">
              <span className="muted">Skipped:</span>
              {ev.skip.map((s) => {
                const n = D.parseDay(s);
                return (
                  <button key={s} type="button" className="chip-toggle" onClick={() => void skip(s, false)} title="Put this day back">
                    {n !== null ? D.dayShort(n) : s} ✕
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="field cal-wide">
          <span className="field-label">Reminders</span>
          <div className="cal-reminders">
            {draft.reminders.map((r) => (
              <button key={r} type="button" className="chip-toggle on" onClick={() => set({ reminders: draft.reminders.filter((x) => x !== r) })} aria-label={`Remove reminder: ${D.reminderLabel(r, draft.allDay)}`}>
                {D.reminderLabel(r, draft.allDay)} ✕
              </button>
            ))}
            {draft.reminders.length < 5 && reminderChoices.length > 0 && (
              <select
                value=""
                onChange={(e) => e.target.value !== "" && set({ reminders: [...draft.reminders, Number(e.target.value)].sort((a, b) => a - b) })}
                aria-label="Add a reminder"
              >
                <option value="">{draft.reminders.length ? "Add another…" : "Add a reminder…"}</option>
                {reminderChoices.map((r) => (
                  <option key={r} value={r}>
                    {D.reminderLabel(r, draft.allDay)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="field cal-wide">
          <span className="field-label">Colour</span>
          <div className="cal-colours" role="radiogroup" aria-label="Colour">
            {COLOURS.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={draft.colour === c.id}
                aria-label={c.label}
                title={c.label}
                className={cls("cal-colour", `c-${c.id || "accent"}`, draft.colour === c.id && "on")}
                onClick={() => set({ colour: c.id })}
              />
            ))}
          </div>
        </div>

        <label className="field cal-wide">
          <span className="field-label">Place</span>
          <input value={draft.location} onChange={(e) => set({ location: e.target.value })} maxLength={300} placeholder="Optional" />
        </label>
        <label className="field cal-wide">
          <span className="field-label">Notes</span>
          <textarea value={draft.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={20000} placeholder="Optional" />
        </label>

        <div className="cal-wide">
          <label className="cal-check">
            <input type="checkbox" checked={draft.private} disabled={!unlocked && !draft.private} onChange={(e) => set({ private: e.target.checked })} />
            <span>
              <strong>Private</strong>
              <span className="sub">
                Its name, place and notes are kept in your Journal, encrypted. While the Journal is locked it shows as “Private event”, and Ask Kakusei, reminders
                and exported files never get its words.
              </span>
            </span>
          </label>
          {!unlocked && !hidden && (journal === "none" ? <p className="fineprint">Set up the Journal to keep events private.</p> : <JournalUnlock label="Unlock to make it private" />)}
        </div>
      </fieldset>
      {err && (
        <p className="cal-error" role="alert">
          {err}
        </p>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- trash and settings

function TrashDialog(props: { notify: (m: string) => void; onClose: () => void; onChanged: () => void }) {
  const [list, setList] = useState<CalendarEventView[] | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    calendarTrash()
      .then(setList)
      .catch((e) => props.notify(errMsg(e)));
  }, [props]);
  useEffect(load, [load]);
  async function act(f: () => Promise<unknown>, msg: string) {
    setBusy(true);
    try {
      await f();
      props.notify(msg);
      props.onChanged();
      setSure(null);
      load();
    } catch (e) {
      props.notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const name = (e: CalendarEventView) => (e.hidden ? "the private event" : `“${e.title}”`);
  return (
    <Modal
      title="Calendar Trash"
      busy={busy}
      onClose={props.onClose}
      footer={
        <>
          {!!list?.length &&
            (sure === "*" ? (
              <button className="btn primary danger" disabled={busy} onClick={() => void act(() => calendarPurge(null), `Deleted ${list.length} event${list.length === 1 ? "" : "s"} for good.`)}>
                Delete {list.length} for good
              </button>
            ) : (
              <button className="btn danger" onClick={() => setSure("*")}>
                Empty the Trash
              </button>
            ))}
          <span className="cal-footer-gap" />
          <button className="btn" onClick={props.onClose}>
            Close
          </button>
        </>
      }
    >
      <p className="muted">Deleted events wait here for 30 days, then go for good.</p>
      {list === null && <p className="muted">Opening…</p>}
      {list?.length === 0 && <p className="empty">The Trash is empty.</p>}
      {!!list?.length && (
        <ul className="cal-trash">
          {list.map((e) => (
            <li key={e.id}>
              <span className="cal-trash-name">
                {e.private && <LockGlyph />}
                {e.title}
                <span className="sub">deleted {e.deleted ? ago(e.deleted) : ""}</span>
              </span>
              <button className="btn small" disabled={busy} onClick={() => void act(() => calendarRestore(e.id), `Put ${name(e)} back in the calendar.`)}>
                Put back
              </button>
              {sure === e.id ? (
                <button className="btn small primary danger" disabled={busy} onClick={() => void act(() => calendarPurge(e.id), `Deleted ${name(e)} for good.`)}>
                  Sure? Delete
                </button>
              ) : (
                <button className="btn small danger" onClick={() => setSure(e.id)}>
                  Delete for good
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function SettingsDialog(props: { settings: CalendarSettings; onClose: () => void; onSaved: () => void }) {
  const [s, setS] = useState(props.settings);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (p: Partial<CalendarSettings>) => setS((x) => ({ ...x, ...p }));
  async function save() {
    setBusy(true);
    try {
      await calendarSetSettings(s);
      props.onSaved();
    } catch (e) {
      setErr(errMsg(e));
      setBusy(false);
    }
  }
  const auto = D.weekdayName(D.weekStartOf(null), "long");
  return (
    <Modal
      title="Calendar settings"
      busy={busy}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={busy}>
            Save
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Weeks start on</span>
        <select value={s.weekStart ?? ""} onChange={(e) => set({ weekStart: e.target.value === "" ? null : Number(e.target.value) })}>
          <option value="">As your language has it ({auto})</option>
          {[0, 6, 5].map((wd) => (
            <option key={wd} value={wd}>
              {D.weekdayName(wd, "long")}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-label">New events remind you</span>
        <select value={s.defaultReminder ?? ""} onChange={(e) => set({ defaultReminder: e.target.value === "" ? null : Number(e.target.value) })}>
          <option value="">Not at all</option>
          {TIMED_REMINDERS.slice(0, 7).map((r) => (
            <option key={r} value={r}>
              {D.reminderLabel(r, false)}
            </option>
          ))}
        </select>
      </label>
      <Toggle checked={s.showJournal} onChange={(v) => set({ showJournal: v })} label="Show the Journal on the calendar" help="Entries and moods on their days, and On this day, while the Journal is open." />
      <Toggle checked={s.showBooks} onChange={(v) => set({ showBooks: v })} label="Show words written in Books" help="How many words you wrote on each day." />
      <Toggle checked={s.notifications} onChange={(v) => set({ notifications: v })} label="Windows notifications for reminders" help="Off: reminders show only inside Kakusei, while it's open." />
      <Toggle
        checked={s.namesInNotifications}
        onChange={(v) => set({ namesInNotifications: v })}
        label="Event names in notifications"
        help="Off: a notification only says something's coming up, so nobody glancing at the screen sees what. Private events never show their names."
      />
      {err && (
        <p className="cal-error" role="alert">
          {err}
        </p>
      )}
    </Modal>
  );
}
