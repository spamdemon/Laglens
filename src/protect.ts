// Screen-capture protection for the main window: the Journal asks for it while
// it's on screen, and the calendar while it shows the Journal's writing. One
// asking is enough; it comes off when neither does.

import { journalProtect } from "./api";

const wanted = new Set<string>();
let applied: boolean | null = null;

export function setCaptureProtection(source: string, on: boolean) {
  if (on) wanted.add(source);
  else wanted.delete(source);
  const want = wanted.size > 0;
  if (want !== applied) {
    applied = want;
    journalProtect(want).catch(() => {});
  }
}

/** Window events between pages: the Journal locked or opened, the calendar changed. */
export const JOURNAL_LOCKED = "kakusei-journal-locked";
export const JOURNAL_OPENED = "kakusei-journal-opened";
export const CALENDAR_CHANGED = "kakusei-calendar-changed";

export const announce = (name: string) => window.dispatchEvent(new Event(name));
