// The calendar in the browser preview: made-up events around today, kept in
// memory. Same rules as crates/kakusei-core/src/calendar. `?calendar=empty`
// starts with no events.

import type {
  CalendarEvent,
  CalendarEventInput,
  CalendarEventView,
  CalendarImported,
  CalendarOccurrence,
  CalendarRange,
  CalendarRepeat,
  CalendarSaved,
  CalendarSettings,
  JournalDayMark,
  JournalEntry,
} from "../types";
import { demoWordsByDay } from "../books/demo";
import { fmtDay, fmtWhen, isLastWeekday, parseDay, parseWhen, stamp, starts, today, weekday, weekOfMonth } from "./dates";

/** What the calendar may know about the preview's journal. */
export interface DemoJournal {
  setUp(): boolean;
  /** Without touching it (reminders look this way). */
  unlocked(): boolean;
  /** Throws "locked" when it is; counts as using it. */
  entries(): JournalEntry[];
  hideFromCapture(): boolean;
}

const PRIVATE = "Private event";
const NEEDS_JOURNAL = "Unlock the Journal first: a private event's name, place and notes are kept there, encrypted.";
const COLOURS = ["", "blue", "teal", "green", "amber", "orange", "red", "pink", "violet"];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nowSecs = () => Math.floor(Date.now() / 1000);
let n = 0;
const newId = () => (Date.now().toString(16) + (++n).toString(16).padStart(6, "0")).padEnd(32, "0").slice(0, 32);

function rep(freq: CalendarRepeat["freq"], more: Partial<CalendarRepeat> = {}): CalendarRepeat {
  return { freq, interval: 1, weekdays: [], weekOfMonth: null, until: null, count: null, ...more };
}

function sample(): { events: CalendarEvent[]; texts: Map<string, { title: string; location: string; notes: string }> } {
  const t = today();
  const at = (d: number, hm: string) => `${fmtDay(d)}T${hm}`;
  const made = nowSecs() - 40 * 86_400;
  const ev = (e: Partial<CalendarEvent> & Pick<CalendarEvent, "title" | "start" | "end">): CalendarEvent => ({
    id: newId(),
    allDay: e.start.length === 10,
    colour: "",
    location: "",
    notes: "",
    repeat: null,
    skip: [],
    reminders: [],
    private: false,
    uid: "",
    created: made,
    updated: made,
    deleted: null,
    ...e,
  });
  // A Tuesday-and-Thursday practice that started a while back.
  const practiceStart = t - 56 - weekday(t - 56) + 1;
  // A club on the 2nd Wednesday of each month.
  const clubFirst = (() => {
    let d = t - 70;
    while (!(weekday(d) === 2 && weekOfMonth(d) === 2)) d++;
    return d;
  })();
  const fridays = t - 63 - weekday(t - 63) + 4;
  const counsellor = ev({ title: "", start: at(t, "16:00"), end: at(t, "16:45"), private: true, reminders: [15], colour: "violet" });
  const events = [
    ev({ title: "Football practice", start: at(practiceStart, "17:30"), end: at(practiceStart, "19:00"), repeat: rep("weekly", { weekdays: [1, 3] }), location: "Park pitches", colour: "green", reminders: [30] }),
    ev({ title: "Dentist", start: at(t + 1, "15:00"), end: at(t + 1, "15:30"), location: "High Street Dental", notes: "Bring the form from last time.", colour: "blue", reminders: [60] }),
    ev({ title: "Maths homework due", start: fmtDay(t + 3), end: fmtDay(t + 3), colour: "amber", reminders: [1440] }),
    ev({ title: "Gran's birthday", start: fmtDay(t + 9 - 365 * 3), end: fmtDay(t + 9 - 365 * 3), repeat: rep("yearly"), colour: "pink", reminders: [1440] }),
    ev({ title: "School trip to the coast", start: fmtDay(t + 12), end: fmtDay(t + 14), location: "Bay Field Centre", colour: "teal" }),
    ev({ title: "Game night with Kai and Mo", start: at(fridays, "19:00"), end: at(fridays, "22:00"), repeat: rep("weekly", { interval: 2 }), colour: "orange" }),
    ev({ title: "Coding club", start: at(clubFirst, "16:00"), end: at(clubFirst, "17:00"), repeat: rep("monthly", { weekOfMonth: 2 }), location: "Library, room 2" }),
    ev({ title: "Science project", start: at(t, "10:00"), end: at(t, "11:30"), notes: "Volcano model: paint the base first.", colour: "red" }),
    ev({ title: "Haircut", start: at(t - 4, "11:00"), end: at(t - 4, "11:30") }),
    ev({ title: "Cinema with Dad", start: at(t - 2, "18:30"), end: at(t - 2, "21:00"), colour: "violet" }),
    counsellor,
  ];
  // The 2nd Wednesday rule must match its first day, as the real calendar checks.
  if (!(weekOfMonth(clubFirst) === 2 || isLastWeekday(clubFirst))) events.splice(6, 1);
  return { events, texts: new Map([[counsellor.id, { title: "Talk with the counsellor", location: "School, room 14", notes: "Say how the last few weeks went." }]]) };
}

const startEmpty = typeof location !== "undefined" && new URLSearchParams(location.search).get("calendar") === "empty";

export function makeCalendarDemo(journal: DemoJournal) {
  const s = startEmpty ? { events: [] as CalendarEvent[], texts: new Map<string, { title: string; location: string; notes: string }>() } : sample();
  let settings: CalendarSettings = { weekStart: null, showJournal: true, showBooks: true, defaultReminder: 10, notifications: true, namesInNotifications: true };

  const textOf = (e: CalendarEvent, open: boolean) => (e.private && open ? s.texts.get(e.id) : undefined);

  function occurrence(e: CalendarEvent, day: number, open: boolean): CalendarOccurrence {
    const a = parseWhen(e.start)!;
    const b = parseWhen(e.end)!;
    const shift = day - a.day;
    const t = textOf(e, open);
    return {
      eventId: e.id,
      start: fmtWhen(day, a.min),
      end: fmtWhen(b.day + shift, b.min),
      allDay: e.allDay,
      title: e.private ? (t?.title ?? PRIVATE) : e.title,
      colour: e.colour,
      location: e.private ? (t?.location ?? "") : e.location,
      notes: e.private ? (t?.notes ?? "") : e.notes,
      private: e.private,
      hidden: e.private && !t,
      repeats: e.repeat !== null,
      reminders: [...e.reminders],
    };
  }

  function view(e: CalendarEvent): CalendarEventView {
    if (!e.private) return { ...e, hidden: false };
    const t = journal.unlocked() ? s.texts.get(e.id) : undefined;
    return t ? { ...e, ...t, hidden: false } : { ...e, title: PRIVATE, hidden: true };
  }

  function check(input: CalendarEventInput) {
    if (!input.title.trim()) throw new Error("Give the event a name.");
    if ([...input.title.trim()].length > 200) throw new Error("Keep the name under 200 characters.");
    if (!COLOURS.includes(input.colour)) throw new Error("Pick one of the calendar's colours.");
    const a = parseWhen(input.start);
    const b = parseWhen(input.end);
    if (!a || !b) throw new Error("Pick a start and end for the event.");
    if (input.allDay !== (a.min === null) || input.allDay !== (b.min === null)) throw new Error("An all-day event has days without times; any other event has times.");
    if (input.allDay ? b.day < a.day : stamp(b.day, b.min!) < stamp(a.day, a.min!)) throw new Error("The event ends before it starts.");
    if (!input.allDay && stamp(b.day, b.min!) - stamp(a.day, a.min!) > 31 * 1440) throw new Error("An event with times can last up to a month. Make it an all-day event, or one that repeats.");
    const r = input.repeat;
    if (r) {
      if (r.interval < 1 || r.interval > 99) throw new Error("Repeat every 1 to 99.");
      if (r.weekOfMonth !== null && !(weekOfMonth(a.day) === r.weekOfMonth || (r.weekOfMonth === -1 && isLastWeekday(a.day))))
        throw new Error("The event's first day isn't in that week of the month.");
      if (r.until !== null) {
        const u = parseDay(r.until);
        if (u === null) throw new Error("Pick the last day it repeats.");
        if (u < a.day) throw new Error("It stops repeating before it starts.");
      }
      if (r.count !== null && (r.count < 1 || r.count > 5000)) throw new Error("Repeat it 1 to 5000 times.");
    }
    if (input.reminders.length > 5) throw new Error("Up to 5 reminders for one event.");
  }

  const find = (id: string) => {
    const e = s.events.find((x) => x.id === id && x.deleted === null);
    if (!e) throw new Error("That event isn't in the calendar any more.");
    return e;
  };

  return {
    async calendarRange(from: string, to: string, withJournal: boolean): Promise<CalendarRange> {
      await wait(40);
      const f = parseDay(from);
      const t = parseDay(to);
      if (f === null || t === null) throw new Error("That isn't a day the calendar knows.");
      if (t < f || t - f > 400) throw new Error("Show at most a year at a time.");
      const unlocked = journal.unlocked();
      let state: CalendarRange["journal"]["state"] = !journal.setUp() ? "none" : !unlocked ? "locked" : settings.showJournal ? "open" : "off";
      let days: JournalDayMark[] = [];
      let open = false;
      if (withJournal && unlocked) {
        try {
          const entries = journal.entries();
          open = true;
          if (settings.showJournal) {
            days = entries
              .filter((e) => e.kind === "journal" && e.deleted === null && e.day !== null && e.day >= from && e.day <= to)
              .map((e) => ({ day: e.day!, id: e.id, title: e.title.trim() || (e.body.split("\n").find((l) => l.trim()) ?? "").trim().slice(0, 80), mood: e.mood, words: e.body.split(/\s+/).filter(Boolean).length }))
              .sort((a, b) => a.day.localeCompare(b.day));
          }
        } catch {
          state = "locked";
        }
      }
      const occurrences = s.events
        .filter((e) => e.deleted === null)
        .flatMap((e) => starts(e, f, t).map((d) => occurrence(e, d, open)))
        .sort((a, b) => a.start.slice(0, 10).localeCompare(b.start.slice(0, 10)) || Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
      return {
        from,
        to,
        occurrences,
        journal: { state, days, hideFromCapture: open && (state === "open" || s.events.some((e) => e.private)) && journal.hideFromCapture() },
        books: settings.showBooks ? demoWordsByDay(from, to) : [],
        settings: { ...settings },
        trash: s.events.filter((e) => e.deleted !== null).length,
        total: s.events.filter((e) => e.deleted === null).length,
        notice: null,
      };
    },

    async calendarEvent(id: string): Promise<CalendarEventView> {
      const e = s.events.find((x) => x.id === id);
      if (!e) throw new Error("That event isn't in the calendar any more.");
      return view(e);
    },

    async calendarSave(input: CalendarEventInput): Promise<CalendarEventView> {
      await wait(80);
      check(input);
      const existing = input.id ? find(input.id) : null;
      if ((input.private || existing?.private) && !journal.unlocked()) throw new Error(NEEDS_JOURNAL);
      const e: CalendarEvent = existing ?? { id: newId(), title: "", allDay: false, start: "", end: "", colour: "", location: "", notes: "", repeat: null, skip: [], reminders: [], private: false, uid: "", created: nowSecs(), updated: nowSecs(), deleted: null };
      const title = input.title.trim();
      const location = input.location.trim();
      const notes = input.notes.trim();
      if (input.private) s.texts.set(e.id, { title, location, notes });
      else s.texts.delete(e.id);
      if (JSON.stringify(e.repeat) !== JSON.stringify(input.repeat)) e.skip = [];
      Object.assign(e, {
        title: input.private ? "" : title,
        location: input.private ? "" : location,
        notes: input.private ? "" : notes,
        allDay: input.allDay,
        start: input.start,
        end: input.end,
        colour: input.colour,
        repeat: input.repeat ? { ...input.repeat, weekdays: input.repeat.freq === "weekly" ? [...new Set(input.repeat.weekdays)].sort() : [] } : null,
        reminders: [...new Set(input.reminders)].sort((a, b) => a - b),
        private: input.private,
        updated: nowSecs(),
      });
      if (!existing) s.events.push(e);
      return view(e);
    },

    async calendarDelete(id: string): Promise<void> {
      find(id).deleted = nowSecs();
    },

    async calendarRestore(id: string): Promise<void> {
      const e = s.events.find((x) => x.id === id && x.deleted !== null);
      if (!e) throw new Error("That event isn't in the Trash any more.");
      e.deleted = null;
    },

    async calendarPurge(id: string | null): Promise<number> {
      const gone = s.events.filter((e) => e.deleted !== null && (id === null || e.id === id));
      if (id !== null && gone.length === 0) throw new Error("That event isn't in the Trash any more.");
      s.events = s.events.filter((e) => !gone.includes(e));
      for (const e of gone) s.texts.delete(e.id);
      return gone.length;
    },

    async calendarSkip(id: string, day: string, skip: boolean): Promise<void> {
      const e = find(id);
      if (!e.repeat) throw new Error("Only a repeating event can skip a day. Delete this one instead.");
      e.skip = e.skip.filter((d) => d !== day);
      if (skip) e.skip = [...e.skip, day].sort();
    },

    async calendarTrash(): Promise<CalendarEventView[]> {
      return s.events.filter((e) => e.deleted !== null).sort((a, b) => (b.deleted ?? 0) - (a.deleted ?? 0)).map(view);
    },

    async calendarSetSettings(next: CalendarSettings): Promise<CalendarSettings> {
      settings = { ...next };
      return { ...settings };
    },

    async calendarMemories(day: string): Promise<JournalDayMark[]> {
      await wait(30);
      const entries = journal.entries();
      return entries
        .filter((e) => e.kind === "journal" && e.deleted === null && e.day !== null && e.day.slice(5) === day.slice(5) && e.day < day)
        .map((e) => ({ day: e.day!, id: e.id, title: e.title.trim() || (e.body.split("\n").find((l) => l.trim()) ?? "").trim().slice(0, 80), mood: e.mood, words: e.body.split(/\s+/).filter(Boolean).length }))
        .sort((a, b) => b.day.localeCompare(a.day));
    },

    async calendarImport(): Promise<CalendarImported | null> {
      await wait(400);
      // The preview pretends the file had a school term's events.
      const t = today();
      const added: CalendarEvent[] = [
        { title: "Parents' evening", start: `${fmtDay(t + 6)}T18:00`, end: `${fmtDay(t + 6)}T20:00` },
        { title: "Term starts", start: fmtDay(t + 20), end: fmtDay(t + 20) },
      ].map((x) => ({ id: newId(), allDay: x.start.length === 10, colour: "", location: "", notes: "", repeat: null, skip: [], reminders: [], private: false, uid: `${x.title}@school.example`, created: nowSecs(), updated: nowSecs(), deleted: null, ...x }));
      let count = 0;
      for (const a of added) {
        if (!s.events.some((e) => e.uid === a.uid && e.deleted === null)) {
          s.events.push(a);
          count++;
        }
      }
      return { added: count, updated: 0, skipped: 0, simplified: 0, full: false };
    },

    async calendarExport(): Promise<CalendarSaved | null> {
      await wait(300);
      return { name: "Kakusei calendar.ics", privateLeftOut: s.events.filter((e) => e.deleted === null && e.private).length };
    },
  };
}
