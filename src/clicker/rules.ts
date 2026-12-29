// The auto clicker's rules, the same as the Rust core's (crates/kakusei-core/src/clicker/mod.rs),
// so the page can say what's wrong before saving.
import type { ClickerSettings, ClickerStatus, ClickHotkey, ClickSpin, ClickStep, SpinSeen } from "../types";

export const HOTKEY_KEYS = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "Pause", "ScrollLock", "Insert", "Home", "End", "PageUp", "PageDown"];
export const NAME_MAX = 60;

const hk = (key: string): ClickHotkey => ({ key, ctrl: false, alt: false, shift: false });

// Auto-spin (crates/kakusei-core/src/clicker/spin.rs).
export const SETTLE_MIN_MS = 200;
export const SETTLE_MAX_MS = 60_000;
export const SPINS_MAX = 10_000;
export const LIST_MAX = 50;
export const ENTRY_MAX = 60;
export const BOX_MIN = 8;
export const BOX_MAX = 4000;
export const STUCK_SPINS = 3;
export const HISTORY_MAX = 50;
const COORD_MAX = 100_000;
// The clicker's own (since 0.35.3).
export const SPOTS_MAX = 50;
export const FOR_MAX_S = 86_400;
export const PRESS_MIN_MAX_MS = 200;
export const LOOK_MIN_MS = 100;
/** Keys the clicker can press, by name: the same list as clicker::CLICK_KEYS. */
export const CLICK_KEYS = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  ..."1234567890",
  "Space", "Enter", "Tab", "Backspace", "Esc", "Shift", "Ctrl", "Up", "Down", "Left", "Right",
  ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
];
export const SPIN_KEYS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", ..."1234567890", "Space", "Enter"];
export const DEFAULT_SPIN: ClickSpin = {
  how: "click",
  at: null,
  key: "E",
  recording: null,
  settleMs: 3000,
  nameBox: null,
  keep: [],
  rarityBox: null,
  rarityBy: "text",
  rarities: [],
  colour: null,
  maxSpins: 100,
  stuckStop: true,
  sound: true,
  notify: true,
};

export const DEFAULT_SETTINGS: ClickerSettings = {
  intervalMs: 100,
  button: "left",
  double: false,
  times: 0,
  at: null,
  jitterMs: 0,
  holdMs: 0,
  delayS: 3,
  hotkeysOn: true,
  // Not F5, F7, F8, F11 or F12: Kakusei's own game window uses them.
  hotkeys: { click: hk("F6"), record: hk("F3"), play: hk("F9"), stop: hk("F10"), spin: hk("F4") },
  cornerStop: true,
  speed: 1,
  loops: 1,
  recordMoves: true,
  recordKeys: true,
  bar: true,
  current: null,
  robloxAwake: false,
  robloxEveryMin: 15,
  robloxNudge: "move",
  robloxSwitch: true,
  robloxNoSleep: true,
  spin: DEFAULT_SPIN,
  version: 1,
  press: "button",
  key: "E",
  holdDown: false,
  forS: 0,
  inTurn: false,
  spots: [],
  mouseBack: false,
  pressMinMs: 0,
};

export function hotkeyLabel(h: ClickHotkey): string {
  return [h.ctrl && "Ctrl", h.alt && "Alt", h.shift && "Shift", h.key].filter(Boolean).join("+");
}

/** The same checks and words as clicker::check_settings. */
export function checkSettings(s: ClickerSettings): string | null {
  if (!(s.intervalMs >= 1 && s.intervalMs <= 86_400_000) || !Number.isInteger(s.intervalMs)) return "The time between clicks must be from 1 millisecond to 24 hours.";
  if (s.jitterMs > Math.floor(s.intervalMs / 2)) return "The random bit can be at most half the time between clicks.";
  const presses = s.double ? 2 : 1;
  if (s.holdMs > 1000 || (s.holdMs > 0 && s.holdMs * presses >= s.intervalMs)) return "Holding each click must be shorter than the time between clicks, and at most a second.";
  if (s.spots.length > SPOTS_MAX) return `At most ${SPOTS_MAX} spots in turn.`;
  for (const [i, p] of s.spots.entries()) {
    if (Math.abs(p.x) > COORD_MAX || Math.abs(p.y) > COORD_MAX) return `Spot ${i + 1} isn't on any screen.`;
    if (p.waitMs !== null) {
      if (!(p.waitMs >= 1 && p.waitMs <= 86_400_000)) return `The wait after spot ${i + 1} must be from 1 millisecond to 24 hours.`;
      if (s.holdMs > 0 && s.holdMs * presses >= p.waitMs) return `The wait after spot ${i + 1} must be longer than holding its click.`;
    }
  }
  if (s.forS > FOR_MAX_S) return "Stop after at most 24 hours.";
  if (s.pressMinMs > PRESS_MIN_MAX_MS) return `Each press can be made to last at most ${PRESS_MIN_MAX_MS} ms.`;
  if (!CLICK_KEYS.includes(s.key)) return `${s.key} isn't a key the clicker can press: pick one from the list.`;
  if (s.delayS > 10) return "Wait at most 10 seconds before starting.";
  if (!(s.robloxEveryMin >= 1 && s.robloxEveryMin <= 19)) return "Nudge Roblox every 1 to 19 minutes: it disconnects after 20.";
  if (s.times > 10_000_000) return "At most 10000000 clicks at a time.";
  if (!(s.speed >= 0.1 && s.speed <= 100)) return "Play speed must be from 0.1× to 100×.";
  if (s.loops > 100_000) return "At most 100000 times in a row.";
  const keys = [s.hotkeys.click, s.hotkeys.record, s.hotkeys.play, s.hotkeys.spin, s.hotkeys.stop];
  for (const h of keys) {
    if (!HOTKEY_KEYS.includes(h.key)) return `${h.key} can't be a hotkey: pick F1 to F12, Pause, Scroll Lock, Insert, Home, End, Page Up or Page Down.`;
  }
  for (let i = 0; i < keys.length; i++) {
    if (keys.slice(i + 1).some((b) => hotkeyLabel(b) === hotkeyLabel(keys[i]))) return `${hotkeyLabel(keys[i])} is used twice: each hotkey needs its own key.`;
  }
  if (s.press === "key" && s.hotkeysOn) {
    const h = keys.find((k) => !k.ctrl && !k.alt && !k.shift && k.key === s.key);
    if (h) return `${hotkeyLabel(h)} is one of Kakusei's hotkeys: pressing it would stop the clicker. Pick another key, or give that hotkey another key.`;
  }
  return checkSpin(s.spin);
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
function listBad(list: string[], what: string): string | null {
  if (list.length > LIST_MAX) return `At most ${LIST_MAX} ${what} on the list.`;
  if (list.some((e) => !e.trim() || [...e].length > ENTRY_MAX || CONTROL.test(e))) return `Each of the ${what} on the list must be 1 to ${ENTRY_MAX} characters.`;
  return null;
}
const boxOk = (r: { x: number; y: number; w: number; h: number }) =>
  r.w >= BOX_MIN && r.w <= BOX_MAX && r.h >= BOX_MIN && r.h <= BOX_MAX && Math.abs(r.x) <= COORD_MAX && Math.abs(r.y) <= COORD_MAX;

/** The same checks and words as spin::check. */
export function checkSpin(s: ClickSpin): string | null {
  if (!(s.settleMs >= SETTLE_MIN_MS && s.settleMs <= SETTLE_MAX_MS)) return "Wait from 0.2 to 60 seconds for the result.";
  if (!(s.maxSpins >= 1 && s.maxSpins <= SPINS_MAX) || !Number.isInteger(s.maxSpins)) return `Spin from 1 to ${SPINS_MAX} times at most.`;
  if (!SPIN_KEYS.includes(s.key)) return `${s.key} can't spin: pick a letter, a number, Space or Enter.`;
  if (s.at && (Math.abs(s.at.x) > COORD_MAX || Math.abs(s.at.y) > COORD_MAX)) return "That spot isn't on any screen.";
  if ([s.nameBox, s.rarityBox].some((r) => r && !boxOk(r))) return `A box must be ${BOX_MIN} to ${BOX_MAX} pixels each way: draw it again.`;
  return listBad(s.keep, "names") ?? listBad(s.rarities, "rarities");
}

const wantsName = (s: ClickSpin) => !!s.nameBox && s.keep.length > 0;
const wantsRarity = (s: ClickSpin) => !!s.rarityBox && (s.rarityBy === "text" ? s.rarities.length > 0 : !!s.colour);

/** What's still needed before it can spin (spin::ready), or null. */
export function spinReady(s: ClickSpin): string | null {
  if (s.how === "click" && !s.at) return "Pick where the spin button is first.";
  if (s.how === "recording" && !s.recording) return "Choose the recording that spins first.";
  if (!s.nameBox && !s.rarityBox) return "Draw the box where the game shows what you got first.";
  if (!wantsName(s) && !wantsRarity(s)) return s.nameBox ? "Add what you're after to the list first." : "Add the rarity you're after first.";
  return null;
}

/** One entry a line, blanks dropped: the keep and rarity lists as typed. */
export const listOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

// ---------------------------------------------------------------- reading (spin.rs)

/** Lower case, letters and numbers only, in words. */
export function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter(Boolean);
}

function distance(a: string[], b: string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const cur = [i + 1];
    for (let j = 0; j < b.length; j++) cur.push(Math.min(prev[j] + (a[i] === b[j] ? 0 : 1), prev[j + 1] + 1, cur[j] + 1));
    prev = cur;
  }
  return prev[b.length];
}

/** Whether text read off the screen has `want` in it, as whole words, letting the reading get a letter wrong in six. */
export function matches(read: string, want: string): boolean {
  const w = words(want);
  if (!w.length) return false;
  const target = [...w.join("")];
  const allowed = Math.floor(target.length / 6);
  const t = words(read);
  for (const len of [Math.max(w.length - 1, 1), w.length, w.length + 1]) {
    for (let start = 0; start + len <= t.length; start++) {
      const cand = [...t.slice(start, start + len).join("")];
      if (Math.abs(cand.length - target.length) <= allowed && distance(cand, target) <= allowed) return true;
    }
  }
  return false;
}

export const foundIn = (read: string, list: string[]): string | null => list.find((e) => matches(read, e))?.trim() ?? null;

/** A word that means clicking would buy something. */
export function buyWord(read: string): string | null {
  if (read.toLowerCase().includes("r$")) return "R$";
  const w = words(read);
  return ["robux", "buy", "purchase", "purchases"].find((b) => w.includes(b)) ?? null;
}

/** What auto-spin says when it stops by itself (spin::ended). */
export function spinEnded(spins: number, found: SpinSeen | null, reason: string | null): string {
  if (found) {
    const what = found.hit ?? "";
    const byName = !!found.name && matches(found.name, what);
    if (!byName && found.rarity === "Your colour") return `Got your rarity colour on spin ${found.n}${found.name ? `: “${found.name}”` : ""}.`;
    const read = (byName ? found.name : found.rarity) ?? "";
    const same = words(read).join(" ") === words(what).join(" ");
    return `Got “${what}” on spin ${found.n}${same ? "" : ` (read “${read}”)`}.`;
  }
  return reason ?? `Spun ${spins} ${spins === 1 ? "time" : "times"} without getting one on your list.`;
}


/** A key's name, from its Windows key code, for showing a recording's steps. */
export function keyName(vk: number): string {
  if ((vk >= 0x30 && vk <= 0x39) || (vk >= 0x41 && vk <= 0x5a)) return String.fromCharCode(vk);
  if (vk >= 0x70 && vk <= 0x87) return `F${vk - 0x6f}`;
  if (vk >= 0x60 && vk <= 0x69) return `Num ${vk - 0x60}`;
  const named: Record<number, string> = {
    0x08: "Backspace", 0x09: "Tab", 0x0d: "Enter", 0x10: "Shift", 0x11: "Ctrl", 0x12: "Alt", 0x13: "Pause", 0x14: "Caps Lock", 0x1b: "Esc",
    0x20: "Space", 0x21: "Page Up", 0x22: "Page Down", 0x23: "End", 0x24: "Home", 0x25: "Left", 0x26: "Up", 0x27: "Right", 0x28: "Down",
    0x2c: "Print Screen", 0x2d: "Insert", 0x2e: "Delete", 0x5b: "Windows", 0x5c: "Windows", 0x5d: "Menu", 0x6a: "Num *", 0x6b: "Num +", 0x6d: "Num -",
    0x6e: "Num .", 0x6f: "Num /", 0x90: "Num Lock", 0x91: "Scroll Lock", 0xa0: "Left Shift", 0xa1: "Right Shift", 0xa2: "Left Ctrl", 0xa3: "Right Ctrl",
    0xa4: "Left Alt", 0xa5: "Right Alt", 0xba: ";", 0xbb: "=", 0xbc: ",", 0xbd: "-", 0xbe: ".", 0xbf: "/", 0xc0: "`", 0xdb: "[", 0xdc: "\\", 0xdd: "]", 0xde: "'",
  };
  return named[vk] ?? `Key ${vk}`;
}

const BUTTON: Record<string, string> = { left: "Left", right: "Right", middle: "Middle" };

/** One step in words: "Left button down at 960, 600". */
export function stepWords(s: ClickStep): string {
  switch (s.t) {
    case "move":
      return `Mouse to ${s.x}, ${s.y}`;
    case "down":
      return `${BUTTON[s.b]} button down at ${s.x}, ${s.y}`;
    case "up":
      return `${BUTTON[s.b]} button up at ${s.x}, ${s.y}`;
    case "scroll": {
      const n = Math.abs(s.d) / 120;
      const notches = Number.isInteger(n) ? `${n} ${n === 1 ? "notch" : "notches"}` : `${n.toFixed(1)} notches`;
      return s.h ? `Scroll ${s.d > 0 ? "right" : "left"} ${notches}` : `Scroll ${s.d > 0 ? "up" : "down"} ${notches}`;
    }
    case "key":
      return `${keyName(s.vk)} ${s.down ? "down" : "up"}`;
    case "look":
      return `Wait for ${s.gone ? "the colour to go" : "the colour"} at ${s.x}, ${s.y} (at most ${span(s.max)}), else ${s.go ? "go on" : "stop"}`;
  }
}

/** Clicks a second as the page shows them: 9.96 → "10", 2.24 → "2.2", 4 → "4" (the same as the core's per_sec_text). */
export function perSecText(r: number): string {
  if (r >= 9.95) return `${Math.round(r)}`;
  const t = r.toFixed(1);
  return t.endsWith(".0") ? t.slice(0, -2) : t;
}

/** The time between clicks for this many a second (at most 1000). */
export const intervalFor = (perSec: number): number => Math.min(86_400_000, Math.max(1, Math.round(1000 / perSec)));

/** "1.2 s", "3 min 4 s", "1 h 2 min". */
export function span(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${m} min ${Math.round((ms % 60_000) / 1000)} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** What runs now, in a line. */
export function nowLine(st: ClickerStatus, s?: ClickerSettings): string {
  const wait = st.startsInMs > 0 ? `Starting in ${Math.ceil(st.startsInMs / 1000)} s: get to your game.` : "";
  const left = st.endsInMs !== null && st.endsInMs !== undefined ? `, ${span(Math.max(0, st.endsInMs - st.startsInMs))} left` : "";
  switch (st.mode) {
    case "clicking": {
      if (wait) return wait;
      if (s?.holdDown) return `Holding ${s.press === "key" ? s.key : `the ${s.button} button`} down${left}.`;
      const rate = st.perSec ? `, ${perSecText(st.perSec)} a second` : "";
      return `${s?.press === "key" ? `Pressing ${s.key}` : "Clicking"}: ${plural(st.clicks, s?.press === "key" ? "press" : "click", s?.press === "key" ? "presses" : "clicks")} so far${rate}${left}.`;
    }
    case "recording":
      return `Recording: ${plural(st.recorded, "thing")} kept. Kakusei's own windows aren't recorded.`;
    case "playing":
      return (
        wait ||
        `Playing “${st.playing}”: step ${Math.min(st.step + 1, st.steps).toLocaleString()} of ${st.steps.toLocaleString()}` +
          (st.loops === 1 ? "." : st.loops ? `, time ${st.loopsDone + 1} of ${st.loops}.` : `, time ${st.loopsDone + 1} (on a loop).`)
      );
    case "spinning": {
      const last = st.spin.last;
      const got = last ? `, last “${last.name ?? last.rarity ?? "nothing read"}”` : "";
      return wait || `Auto-spin: spin ${st.spin.spins.toLocaleString()} of ${st.spin.max.toLocaleString()}${got}.`;
    }
    default:
      return "Ready.";
  }
}

