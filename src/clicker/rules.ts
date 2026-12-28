// The auto clicker's rules, the same as the Rust core's (crates/kakusei-core/src/clicker/mod.rs),
// so the page can say what's wrong before saving.
import type { ClickerSettings, ClickerStatus, ClickHotkey, ClickStep } from "../types";

export const HOTKEY_KEYS = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12", "Pause", "ScrollLock", "Insert", "Home", "End", "PageUp", "PageDown"];
export const NAME_MAX = 60;

const hk = (key: string): ClickHotkey => ({ key, ctrl: false, alt: false, shift: false });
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
  hotkeys: { click: hk("F6"), record: hk("F8"), play: hk("F9"), stop: hk("F10") },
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
};

export function hotkeyLabel(h: ClickHotkey): string {
  return [h.ctrl && "Ctrl", h.alt && "Alt", h.shift && "Shift", h.key].filter(Boolean).join("+");
}

/** The same checks and words as clicker::check_settings. */
export function checkSettings(s: ClickerSettings): string | null {
  if (!(s.intervalMs >= 1 && s.intervalMs <= 86_400_000) || !Number.isInteger(s.intervalMs)) return "The time between clicks must be from 1 millisecond to 24 hours.";
  if (s.jitterMs > Math.floor(s.intervalMs / 2)) return "The random bit can be at most half the time between clicks.";
  if (s.holdMs > 1000 || (s.holdMs > 0 && s.holdMs * (s.double ? 2 : 1) >= s.intervalMs)) return "Holding each click must be shorter than the time between clicks, and at most a second.";
  if (s.delayS > 10) return "Wait at most 10 seconds before starting.";
  if (!(s.robloxEveryMin >= 1 && s.robloxEveryMin <= 19)) return "Nudge Roblox every 1 to 19 minutes: it disconnects after 20.";
  if (s.times > 10_000_000) return "At most 10000000 clicks at a time.";
  if (!(s.speed >= 0.1 && s.speed <= 100)) return "Play speed must be from 0.1× to 100×.";
  if (s.loops > 100_000) return "At most 100000 times in a row.";
  const keys = [s.hotkeys.click, s.hotkeys.record, s.hotkeys.play, s.hotkeys.stop];
  for (const h of keys) {
    if (!HOTKEY_KEYS.includes(h.key)) return `${h.key} can't be a hotkey: pick F1 to F12, Pause, Scroll Lock, Insert, Home, End, Page Up or Page Down.`;
  }
  for (let i = 0; i < keys.length; i++) {
    if (keys.slice(i + 1).some((b) => hotkeyLabel(b) === hotkeyLabel(keys[i]))) return `${hotkeyLabel(keys[i])} is used twice: each hotkey needs its own key.`;
  }
  return null;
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
  }
}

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
export function nowLine(st: ClickerStatus): string {
  const wait = st.startsInMs > 0 ? `Starting in ${Math.ceil(st.startsInMs / 1000)} s: get to your game.` : "";
  switch (st.mode) {
    case "clicking":
      return wait || `Clicking: ${plural(st.clicks, "click")} so far.`;
    case "recording":
      return `Recording: ${plural(st.recorded, "thing")} kept. Kakusei's own windows aren't recorded.`;
    case "playing":
      return (
        wait ||
        `Playing “${st.playing}”: step ${Math.min(st.step + 1, st.steps).toLocaleString()} of ${st.steps.toLocaleString()}` +
          (st.loops === 1 ? "." : st.loops ? `, time ${st.loopsDone + 1} of ${st.loops}.` : `, time ${st.loopsDone + 1} (on a loop).`)
      );
    default:
      return "Ready.";
  }
}

