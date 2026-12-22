// Reminders: while Kakusei is open, each event's reminder shows as a Windows
// notification (if that's on) and a card in the corner with snooze. They're
// read without the Journal (journal: false), so a private event's reminder
// only ever says "Private event", and looking for reminders never keeps the
// Journal open.

import { useEffect, useRef, useState } from "react";
import { calendarNotify, calendarRange } from "../api";
import { CALENDAR_CHANGED } from "../protect";
import type { CalendarOccurrence, CalendarSettings } from "../types";
import * as D from "./dates";

const FIRED_KEY = "kakusei.calendar.fired";
const LAST_KEY = "kakusei.calendar.lastCheck";
/** Reminders missed while Kakusei was closed still show if they were due this recently (minutes). */
const CATCH_UP = 120;
/** Reminders can be up to 4 weeks ahead of their event. */
const AHEAD = 29;
const MAX_CARDS = 4;

interface Due {
  key: string;
  eventId: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
}

const nowStamp = () => {
  const n = D.now();
  return D.stamp(n.day, n.min);
};

function readFired(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(FIRED_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered: at worst a reminder shows again.
  }
}

/** "In 10 minutes, at 15:00", "Now", "Tomorrow, all day". */
export function whenText(start: string, allDay: boolean, nowMin = nowStamp()): string {
  const s = D.parseWhen(start);
  if (!s) return "";
  const today = Math.floor(nowMin / 1440);
  const dayWord = s.day === today ? "Today" : s.day === today + 1 ? "Tomorrow" : D.dayShort(s.day);
  if (allDay || s.min === null) return `${dayWord}, all day`;
  const left = D.stamp(s.day, s.min) - nowMin;
  if (left <= 0 && left > -5) return `Now, ${D.timeLabel(s.min)}`;
  if (left < 0) return `Started at ${D.timeLabel(s.min)}`;
  if (left < 60) return `In ${left} minute${left === 1 ? "" : "s"}, at ${D.timeLabel(s.min)}`;
  return `${dayWord} at ${D.timeLabel(s.min)}`;
}

export function Reminders(props: { onOpen: (day: string) => void }) {
  const [cards, setCards] = useState<Due[]>([]);
  const snoozes = useRef<number[]>([]);
  const [, tick] = useState(0);

  useEffect(() => {
    let gone = false;
    let occ: CalendarOccurrence[] = [];
    let settings: CalendarSettings | null = null;
    let fetched = 0;
    const fired = readFired();
    const stored = Number(localStorage.getItem(LAST_KEY));
    let last = Number.isFinite(stored) && stored > 0 ? stored : nowStamp();

    async function refresh() {
      const t = D.today();
      const r = await calendarRange(D.fmtDay(t - 1), D.fmtDay(t + AHEAD), false);
      occ = r.occurrences;
      settings = r.settings;
      fetched = Date.now();
    }

    async function check() {
      if (Date.now() - fetched > 5 * 60_000) {
        try {
          await refresh();
        } catch {
          return;
        }
      }
      if (gone) return;
      const now = nowStamp();
      const since = Math.max(last, now - CATCH_UP);
      const due: Due[] = [];
      for (const o of occ) {
        const end = D.parseWhen(o.end);
        const over = !end || (o.allDay ? end.day < Math.floor(now / 1440) : D.stamp(end.day, end.min ?? 0) <= now);
        for (const before of o.reminders) {
          const at = D.reminderAt(o.start, o.allDay, before);
          const key = `${o.eventId}|${o.start}|${before}`;
          if (at === null || fired[key] || at <= since || at > now) continue;
          fired[key] = now;
          if (over) continue;
          due.push({ key, eventId: o.eventId, title: o.title, start: o.start, end: o.end, allDay: o.allDay, location: o.hidden ? "" : o.location });
        }
      }
      last = now;
      for (const [k, v] of Object.entries(fired)) if (v < now - 3 * 1440) delete fired[k];
      save(FIRED_KEY, JSON.stringify(fired));
      save(LAST_KEY, String(now));
      if (!due.length) return;
      // One card per event, even when two of its reminders are due at once.
      const seen = new Set<string>();
      const fresh = due.filter((d) => !seen.has(`${d.eventId}|${d.start}`) && seen.add(`${d.eventId}|${d.start}`));
      setCards((c) => [...c.filter((x) => !fresh.some((f) => f.eventId === x.eventId && f.start === x.start)), ...fresh]);
      const s = settings;
      if (s?.notifications) {
        for (const d of fresh) {
          const names = s.namesInNotifications;
          const title = names ? d.title : "Calendar reminder";
          const body = names ? [whenText(d.start, d.allDay, now), d.location].filter(Boolean).join(" · ") : `${whenText(d.start, d.allDay, now)}. Open Kakusei to see what.`;
          calendarNotify(title, body).catch(() => {});
        }
      }
    }

    const changed = () => {
      fetched = 0;
      void check();
    };
    window.addEventListener(CALENDAR_CHANGED, changed);
    void check();
    const timer = window.setInterval(() => void check(), 15_000);
    // The words "In 5 minutes" on the cards keep up.
    const clock = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => {
      gone = true;
      window.removeEventListener(CALENDAR_CHANGED, changed);
      window.clearInterval(timer);
      window.clearInterval(clock);
      snoozes.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const dismiss = (key: string) => setCards((c) => c.filter((x) => x.key !== key));
  function snooze(d: Due, minutes: number) {
    dismiss(d.key);
    snoozes.current.push(window.setTimeout(() => setCards((c) => [...c.filter((x) => x.key !== d.key), d]), minutes * 60_000));
  }

  if (!cards.length) return null;
  const shown = cards.slice(-MAX_CARDS);
  return (
    <div className="cal-reminders-stack" role="region" aria-label="Reminders">
      {cards.length > MAX_CARDS && <div className="cal-reminder-more">{cards.length - MAX_CARDS} more reminders</div>}
      {shown.map((d) => (
        <div key={d.key} className="cal-reminder card" role="alert">
          <div className="cal-reminder-text">
            <strong>{d.title}</strong>
            <span className="muted">
              {whenText(d.start, d.allDay)}
              {d.location ? ` · ${d.location}` : ""}
            </span>
          </div>
          <div className="cal-reminder-actions">
            <button
              className="btn small"
              onClick={() => {
                dismiss(d.key);
                props.onOpen(d.start.slice(0, 10));
              }}
            >
              Open
            </button>
            <button className="btn small ghost" onClick={() => snooze(d, 5)} title="Remind me again in 5 minutes">
              5 min
            </button>
            <button className="btn small ghost" onClick={() => snooze(d, 15)} title="Remind me again in 15 minutes">
              15 min
            </button>
            <button className="btn small ghost" onClick={() => dismiss(d.key)} aria-label={`Dismiss the reminder for ${d.title}`}>
              Dismiss
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
