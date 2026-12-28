// The auto clicker in the browser preview: nothing is pressed for real. Clicks
// count up on a timer, a recording fills with sample steps, playing walks the
// steps at the chosen speed, and Roblox stay-awake pretends one Roblox window is
// open. Checked the way the Rust core checks (crates/kakusei-core/src/clicker/).
import type { ClickerAll, ClickerSettings, ClickerStatus, ClickMacro, ClickMacroSummary, ClickPoint, ClickStep } from "../types";
import { checkSettings, DEFAULT_SETTINGS, NAME_MAX } from "./rules";

const SCREEN = { x: 0, y: 0, w: 1920, h: 1080 };

function cleanName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const n = name.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!n) throw new Error("Give the recording a name.");
  if ([...n].length > NAME_MAX) throw new Error(`A name can be at most ${NAME_MAX} letters.`);
  return n;
}

// ---------------------------------------------------------------- samples

/** A loop in a mining game: walk to the rock, swing, carry it back, sell. */
function mineLoop(): ClickStep[] {
  const out: ClickStep[] = [];
  const key = (vk: number, scan: number, hold: number, wait = 40) => {
    out.push({ t: "key", vk, scan, ext: false, down: true, wait });
    out.push({ t: "key", vk, scan, ext: false, down: false, wait: hold });
  };
  key(0x57, 0x11, 1400, 0); // W: walk up to the rock
  for (let i = 0; i < 6; i++) {
    out.push({ t: "move", x: 960 + i * 4, y: 600 - i * 2, wait: 60 });
    out.push({ t: "down", b: "left", x: 960 + i * 4, y: 600 - i * 2, wait: 90 });
    out.push({ t: "up", b: "left", x: 960 + i * 4, y: 600 - i * 2, wait: 70 });
  }
  key(0x53, 0x1f, 1400, 300); // S: back to the shop
  key(0x45, 0x12, 80, 200); // E: sell
  out.push({ t: "move", x: 1180, y: 742, wait: 260 });
  out.push({ t: "down", b: "left", x: 1180, y: 742, wait: 120 });
  out.push({ t: "up", b: "left", x: 1180, y: 742, wait: 80 });
  return out;
}

/** Casting and reeling in a fishing game. */
function castLoop(): ClickStep[] {
  const out: ClickStep[] = [];
  for (let i = 0; i < 4; i++) {
    out.push({ t: "down", b: "left", x: 980, y: 560, wait: i ? 2600 : 0 });
    out.push({ t: "up", b: "left", x: 980, y: 560, wait: 650 });
    out.push({ t: "scroll", d: -120, h: false, wait: 1800 });
    out.push({ t: "key", vk: 0x20, scan: 0x39, ext: false, down: true, wait: 400 });
    out.push({ t: "key", vk: 0x20, scan: 0x39, ext: false, down: false, wait: 90 });
  }
  return out;
}

function summary(m: ClickMacro): ClickMacroSummary {
  return {
    id: m.id,
    name: m.name,
    made: m.made,
    steps: m.steps.length,
    clicks: m.steps.filter((s) => s.t === "down").length,
    keys: m.steps.filter((s) => s.t === "key" && s.down).length,
    ms: m.steps.reduce((a, s) => a + s.wait, 0),
    plays: m.plays,
  };
}

const now = () => Math.floor(Date.now() / 1000);
let seq = 0;
const newId = () => `demo${Date.now().toString(36)}${(seq++).toString(36)}`;

let settings: ClickerSettings = { ...DEFAULT_SETTINGS };
let macros: ClickMacro[] = [
  { id: "demo-mine", name: "Mine and sell", made: now() - 3 * 86_400, screen: SCREEN, steps: mineLoop(), plays: 14 },
  { id: "demo-cast", name: "Cast and reel", made: now() - 26 * 3600, screen: SCREEN, steps: castLoop(), plays: 3 },
];
settings.current = "demo-mine";

/** Family controls' rule, given by the demo's Family state. */
let blockedBy: () => boolean = () => false;
export function clickerBlockedBy(f: () => boolean) {
  blockedBy = f;
}

// ---------------------------------------------------------------- the running state

const idleRoblox = () => ({ on: false, open: 0, nudges: 0, lastNudgeAgoMs: null, nextInMs: null, note: null });
let status: ClickerStatus = {
  worksHere: true,
  mode: "idle",
  startsInMs: 0,
  clicks: 0,
  skipped: 0,
  playing: null,
  step: 0,
  steps: 0,
  loopsDone: 0,
  loops: 0,
  recorded: 0,
  message: null,
  saved: null,
  hotkeyProblems: [],
  roblox: idleRoblox(),
};
const listeners = new Set<(s: ClickerStatus) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let startAt = 0;

function tell() {
  const s = snapshot();
  listeners.forEach((f) => f(s));
}
function snapshot(): ClickerStatus {
  return { ...status, startsInMs: status.mode === "idle" ? 0 : Math.max(0, startAt - Date.now()), roblox: { ...status.roblox } };
}
function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}
function begin(mode: ClickerStatus["mode"], delayS: number) {
  if (blockedBy()) throw new Error("Family controls turned the auto clicker off on this PC.");
  if (status.mode === "recording") throw new Error("Stop the recording first.");
  if (status.mode === "playing") throw new Error("Stop the recording that's playing first.");
  if (status.mode === "clicking") throw new Error("Stop the clicker first.");
  status = { ...status, mode, clicks: 0, skipped: 0, playing: null, step: 0, steps: 0, loopsDone: 0, loops: 0, recorded: 0, message: null, saved: null };
  startAt = Date.now() + delayS * 1000;
}
function end(message: string | null) {
  stopTimer();
  status = { ...status, mode: "idle", message };
  tell();
}

export function clickerListen(f: (s: ClickerStatus) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export async function clickerLoad(): Promise<ClickerAll> {
  return { settings: structuredClone(settings), status: snapshot(), macros: list(), blocked: blockedBy() };
}
export async function clickerStatus(): Promise<ClickerStatus> {
  return snapshot();
}
function list(): ClickMacroSummary[] {
  return macros.map(summary).sort((a, b) => b.made - a.made);
}

export async function clickerSaveSettings(s: ClickerSettings): Promise<ClickerAll> {
  const bad = checkSettings(s);
  if (bad) throw new Error(bad);
  settings = structuredClone(s);
  roblox();
  return clickerLoad();
}

export async function clickerClick(): Promise<ClickerStatus> {
  begin("clicking", settings.delayS);
  const per = settings.double ? 2 : 1;
  const tick = Math.max(settings.intervalMs, 50);
  timer = setInterval(() => {
    if (Date.now() < startAt) return tell();
    const add = Math.max(1, Math.round(tick / settings.intervalMs)) * per;
    status.clicks = settings.times ? Math.min(settings.times * per, status.clicks + add) : status.clicks + add;
    if (settings.times && status.clicks >= settings.times * per) {
      const n = status.clicks;
      return end(`Done: ${n} ${n === 1 ? "click" : "clicks"}.`);
    }
    tell();
  }, tick);
  tell();
  return snapshot();
}

export async function clickerRecord(): Promise<ClickerStatus> {
  begin("recording", 0);
  timer = setInterval(() => {
    status.recorded += settings.recordMoves ? 6 : 1;
    tell();
  }, 250);
  tell();
  return snapshot();
}

export async function clickerPlay(id?: string): Promise<ClickerStatus> {
  const m = macros.find((x) => x.id === (id ?? settings.current));
  if (!m) throw new Error(id || settings.current ? "That recording doesn't exist." : "Record something first, or pick a recording to play.");
  begin("playing", settings.delayS);
  settings.current = m.id;
  status.playing = m.name;
  status.steps = m.steps.length;
  status.loops = settings.loops;
  let i = 0;
  let counted = false;
  timer = setInterval(() => {
    if (Date.now() < startAt) return tell();
    if (!counted) {
      m.plays += 1;
      counted = true;
    }
    i += Math.max(1, Math.round(settings.speed * 2));
    if (i >= m.steps.length) {
      status.loopsDone += 1;
      i = 0;
      if (settings.loops && status.loopsDone >= settings.loops) {
        const n = status.loopsDone;
        return end(n === 1 ? "Played it once." : `Played it ${n} times.`);
      }
    }
    status.step = i;
    tell();
  }, 100);
  tell();
  return snapshot();
}

export async function clickerStop(): Promise<ClickerStatus> {
  if (status.mode === "recording") {
    stopTimer();
    const steps = status.recorded ? (settings.recordKeys ? mineLoop() : mineLoop().filter((s) => s.t !== "key")) : [];
    if (!steps.length) {
      end("Nothing was recorded. Kakusei's own windows aren't recorded: do it in another app or game.");
      return snapshot();
    }
    const taken = list();
    let n = 1;
    while (taken.some((t) => t.name === `Recording ${n}`)) n++;
    const m: ClickMacro = { id: newId(), name: `Recording ${n}`, made: now(), screen: SCREEN, steps, plays: 0 };
    macros.push(m);
    settings.current = m.id;
    const sum = summary(m);
    status = { ...status, saved: sum };
    end(`Saved “${sum.name}”: ${sum.steps} steps.`);
    return snapshot();
  }
  if (status.mode !== "idle") end(null);
  return snapshot();
}

export async function clickerPickSpot(): Promise<ClickPoint> {
  await new Promise((r) => setTimeout(r, 3000));
  return { x: 1312, y: 704 };
}

export async function clickerMacro(id: string): Promise<ClickMacro> {
  const m = macros.find((x) => x.id === id);
  if (!m) throw new Error("That recording doesn't exist.");
  return structuredClone(m);
}

export async function clickerSaveMacro(m: ClickMacro): Promise<ClickMacroSummary[]> {
  const old = macros.find((x) => x.id === m.id);
  if (!old) throw new Error("That recording doesn't exist.");
  const name = cleanName(m.name);
  if (!m.steps.length) throw new Error("A recording needs at least one step.");
  m.steps.forEach((s, i) => {
    if (!(s.wait >= 0 && s.wait <= 3_600_000)) throw new Error(`Step ${i + 1} waits more than an hour.`);
  });
  Object.assign(old, { name, steps: structuredClone(m.steps) });
  return list();
}

export async function clickerRename(id: string, name: string): Promise<ClickMacroSummary[]> {
  const m = macros.find((x) => x.id === id);
  if (!m) throw new Error("That recording doesn't exist.");
  m.name = cleanName(name);
  return list();
}

export async function clickerDelete(id: string): Promise<ClickerAll> {
  macros = macros.filter((m) => m.id !== id);
  if (settings.current === id) settings.current = null;
  return clickerLoad();
}

export async function clickerExport(_id: string, name: string): Promise<string | null> {
  return `${name.trim().replace(/[/\\:*?"<>|]/g, "-")}.kakusei-macro`;
}

export async function clickerImport(): Promise<ClickerAll | null> {
  if (macros.length >= 200) throw new Error("Kakusei keeps at most 200 recordings: delete one first.");
  const base = "Jump and spin";
  let name = base;
  for (let n = 2; macros.some((m) => m.name === name); n++) name = `${base} (${n})`;
  const steps: ClickStep[] = [];
  for (let i = 0; i < 5; i++) {
    steps.push({ t: "key", vk: 0x20, scan: 0x39, ext: false, down: true, wait: i ? 700 : 0 });
    steps.push({ t: "key", vk: 0x20, scan: 0x39, ext: false, down: false, wait: 120 });
    steps.push({ t: "key", vk: 0x41, scan: 0x1e, ext: false, down: true, wait: 60 });
    steps.push({ t: "key", vk: 0x41, scan: 0x1e, ext: false, down: false, wait: 300 });
  }
  macros.push({ id: newId(), name, made: now(), screen: SCREEN, steps, plays: 0 });
  return clickerLoad();
}

// ---------------------------------------------------------------- Roblox stay-awake

let robloxTimer: ReturnType<typeof setInterval> | null = null;
let due = 0;
let lastNudge = 0;
function roblox() {
  if (!settings.robloxAwake) {
    if (robloxTimer) clearInterval(robloxTimer);
    robloxTimer = null;
    status.roblox = { ...idleRoblox() };
    tell();
    return;
  }
  const every = settings.robloxEveryMin * 60_000;
  if (!robloxTimer) {
    // Found a moment ago, so the first nudge comes within a minute.
    due = Date.now() + Math.min(60_000, every);
    robloxTimer = setInterval(update, 1000);
  }
  update();
}
function update() {
  const t = Date.now();
  if (t >= due && status.mode === "idle") {
    status.roblox.nudges += 1;
    lastNudge = t;
    due = t + settings.robloxEveryMin * 60_000;
  }
  const busy = status.mode !== "idle" && t >= due;
  status.roblox = {
    on: true,
    open: 1,
    nudges: status.roblox.nudges,
    lastNudgeAgoMs: lastNudge ? t - lastNudge : null,
    nextInMs: Math.max(0, due - t),
    note: busy ? "Waiting: the clicker or a recording is running." : null,
  };
  tell();
}
