// Kakusei Life 0.40: the dock under Age up, kept with the life. Pins (up to eight actions from any tab, usable from
// every tab), Again (the last action you took, once more), the finder (every action in every tab, with its tab, its
// cost and why it's locked) and a watched action (the dock says what it still needs, and you're told when it opens).
// The page and its keys are in src/pages/LifeV40.tsx.
import type { Life } from "./core.ts";
import { actions, type ActionView } from "./engine.ts";

/** At most this many pins. */
export const PIN_MAX = 8;

export const dockOf = (l: Life) => l.dock ?? { pins: [] };

/** Pin an action, or take its pin off. A full dock pins nothing more (the page says so). */
export function togglePin(l: Life, id: string): Life {
  const d = dockOf(l);
  if (d.pins.includes(id)) return { ...l, dock: { ...d, pins: d.pins.filter((x) => x !== id) } };
  if (d.pins.length >= PIN_MAX) return l;
  return { ...l, dock: { ...d, pins: [...d.pins, id] } };
}

/** Watch a locked action, or stop. One at a time: watching another replaces it. */
export function toggleWatch(l: Life, id: string): Life {
  const d = dockOf(l);
  return { ...l, dock: { ...d, watch: d.watch === id ? undefined : id } };
}

/** After an action: remember it for Again, if it did anything. */
export function remember(before: Life, after: Life, id: string): Life {
  if (after === before || !after.alive) return after;
  const d = dockOf(after);
  return d.last === id ? after : { ...after, dock: { ...d, last: id } };
}

/** The tab an action lives on: its group's, but a map spot's is the Map. */
export const tabOf = (a: Pick<ActionView, "id" | "group">): string => (a.id.startsWith("spot:") ? "map" : a.group);

/** One action by id, as the page would show it now, or undefined when it isn't on offer. */
export const viewOf = (l: Life, id: string | undefined, all = actions(l)) => (id ? all.find((a) => a.id === id) : undefined);

/**
 * Every action that matches, best first: the name starting with it, then the name holding it, then what it does or
 * why it's locked. Words count separately ("train body" finds "Train your body"). Empty: everything, what you can do
 * first. At most `max`.
 */
export function findActions(l: Life, q: string, max = 40, all = actions(l)): ActionView[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const score = (a: ActionView) => {
    if (!words.length) return a.can === true ? 2 : 1;
    const name = a.label.toLowerCase();
    const rest = `${a.blurb} ${a.can === true ? "" : a.can} ${a.group}`.toLowerCase();
    if (!words.every((w) => name.includes(w) || rest.includes(w))) return 0;
    // Every match counts (one found only in what it does or why it's locked scored 0 and was dropped: caught by its test).
    return 1 + (name.startsWith(words[0]) ? 6 : 0) + words.filter((w) => name.includes(w)).length * 2 + (a.can === true ? 1 : 0);
  };
  return all
    .map((a, i) => ({ a, s: score(a), i }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .slice(0, max)
    .map((x) => x.a);
}

/** The watched action, if it was locked before and is open now: the page says so and stops watching it. */
export function watchOpened(before: Life, after: Life): ActionView | undefined {
  const id = dockOf(after).watch;
  if (!id || !after.alive) return undefined;
  const now = viewOf(after, id);
  if (!now || now.can !== true) return undefined;
  const was = viewOf(before, id);
  return was && was.can === true ? undefined : now;
}
