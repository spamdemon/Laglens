// The auto clicker in the browser preview: nothing is pressed for real. Clicks
// count up on a timer, a recording fills with sample steps, playing walks the
// steps at the chosen speed, and Roblox stay-awake pretends one Roblox window is
// open. Checked the way the Rust core checks (crates/kakusei-core/src/clicker/).
import type {
  BoxPickWhat,
  BoxView,
  ClickerAll,
  ClickerSettings,
  ClickerStatus,
  ClickMacro,
  ClickMacroSummary,
  ClickPoint,
  ClickRect,
  ClickStep,
  Rgb,
  SpinPeek,
  SpinSeen,
  SpinStatus,
} from "../types";
import { checkSettings, DEFAULT_SETTINGS, foundIn, HISTORY_MAX, LOOK_MIN_MS, NAME_MAX, perSecText, spinEnded, spinReady } from "./rules";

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
    app: m.win ? m.win.app.replace(/\.exe$/i, "") : null,
    follow: m.follow && !!m.win,
    looks: m.steps.filter((s) => s.t === "look").length,
  };
}

/** The pretend game's window: where the sample recordings were made. */
const GAME = { app: "MinerGame.exe", rect: { x: 0, y: 0, w: 1920, h: 1080 } };

const now = () => Math.floor(Date.now() / 1000);
let seq = 0;
const newId = () => `demo${Date.now().toString(36)}${(seq++).toString(36)}`;

let settings: ClickerSettings = { ...DEFAULT_SETTINGS };
let macros: ClickMacro[] = [
  { id: "demo-mine", name: "Mine and sell", made: now() - 3 * 86_400, screen: SCREEN, steps: mineLoop(), plays: 14, win: structuredClone(GAME), follow: true },
  { id: "demo-cast", name: "Cast and reel", made: now() - 26 * 3600, screen: SCREEN, steps: castLoop(), plays: 3, win: null, follow: true },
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
  perSec: null,
  endsInMs: null,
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
  spin: { spins: 0, max: 0, last: null, history: [], tally: [], found: null },
};
const listeners = new Set<(s: ClickerStatus) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let startAt = 0;
let endAt: number | null = null;

function tell() {
  const s = snapshot();
  listeners.forEach((f) => f(s));
}
function snapshot(): ClickerStatus {
  const idle = status.mode === "idle";
  return {
    ...status,
    startsInMs: idle ? 0 : Math.max(0, startAt - Date.now()),
    endsInMs: idle || endAt === null ? null : Math.max(0, endAt - Date.now()),
    roblox: { ...status.roblox },
    spin: structuredClone(status.spin),
  };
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
  if (status.mode === "spinning") throw new Error("Stop auto-spin first.");
  status = { ...status, mode, clicks: 0, perSec: null, skipped: 0, playing: null, step: 0, steps: 0, loopsDone: 0, loops: 0, recorded: 0, message: null, saved: null };
  startAt = Date.now() + delayS * 1000;
  endAt = null;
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

/** The waits of one round: each spot's own, or the time between clicks. */
function roundMs(s: ClickerSettings): number[] {
  if (s.press === "button" && s.inTurn && s.spots.length) return s.spots.map((p) => p.waitMs ?? s.intervalMs);
  return [s.intervalMs];
}

/** How a run went, in the core's words (engine::clicked). */
function clicked(s: ClickerSettings, n: number, timedOut: boolean, rate: number | null): string {
  if (s.holdDown) return timedOut ? `Let go after ${seconds(s.forS * 1000)}.` : "Let go.";
  const what = s.press === "key" ? (n === 1 ? "press" : "presses") : n === 1 ? "click" : "clicks";
  const r = rate ? `, ${perSecText(rate)} a second` : "";
  return timedOut ? `Time's up: ${n} ${what} in ${seconds(s.forS * 1000)}${r}.` : `Done: ${n} ${what}${r}.`;
}

/** "1 second", "1.5 seconds", "2 minutes" (spin::seconds). */
function seconds(ms: number): string {
  if (ms >= 120_000 && ms % 60_000 === 0) return `${ms / 60_000} minutes`;
  const t = ms % 1000 === 0 ? `${ms / 1000}` : (ms / 1000).toFixed(1).replace(/\.?0+$/, "");
  return t === "1" ? "1 second" : `${t} seconds`;
}

export async function clickerClick(): Promise<ClickerStatus> {
  const s = structuredClone(settings);
  begin("clicking", s.delayS);
  if (s.forS) endAt = startAt + s.forS * 1000;
  const waits = roundMs(s);
  const perRound = waits.reduce((a, b) => a + b, 0);
  // Measured as the core measures it: clicks over the time between the first and the last.
  const rate = (waits.length * 1000) / perRound;
  const tick = 100;
  timer = setInterval(() => {
    const t = Date.now();
    if (t < startAt) return tell();
    const ran = Math.min(t, endAt ?? t) - startAt;
    if (s.holdDown) {
      status.clicks = 1;
      if (endAt !== null && t >= endAt) return end(clicked(s, 1, true, null));
      return tell();
    }
    let n = Math.floor((ran * waits.length) / perRound) + 1;
    if (s.times) n = Math.min(n, s.times * waits.length);
    status.clicks = n;
    status.perSec = n >= 2 ? rate : null;
    if (s.times && n >= s.times * waits.length) return end(clicked(s, n, false, status.perSec));
    if (endAt !== null && t >= endAt) return end(clicked(s, n, true, status.perSec));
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

/** Whether the pretend game is open: it is, unless the preview's address has ?nogame. */
const gameOpen = !(typeof location !== "undefined" && new URLSearchParams(location.search).has("nogame"));

export async function clickerPlay(id?: string): Promise<ClickerStatus> {
  const m = macros.find((x) => x.id === (id ?? settings.current));
  if (!m) throw new Error(id || settings.current ? "That recording doesn't exist." : "Record something first, or pick a recording to play.");
  if (m.win && m.follow && !gameOpen) {
    throw new Error(`Open ${m.win.app.replace(/\.exe$/i, "")} first: this recording follows its window. Or turn off “Follow its window” to play it on the whole screen.`);
  }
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
    const m: ClickMacro = { id: newId(), name: `Recording ${n}`, made: now(), screen: SCREEN, steps, plays: 0, win: structuredClone(GAME), follow: true };
    macros.push(m);
    settings.current = m.id;
    const sum = summary(m);
    status = { ...status, saved: sum };
    end(`Saved “${sum.name}”: ${sum.steps} steps. It follows the ${sum.app} window.`);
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
    if (s.t === "look" && !(s.max >= LOOK_MIN_MS && s.max <= 3_600_000)) throw new Error(`Step ${i + 1} must wait for its colour from a tenth of a second to an hour.`);
  });
  Object.assign(old, { name, steps: structuredClone(m.steps) });
  return list();
}

export async function clickerFollow(id: string, on: boolean): Promise<ClickMacroSummary[]> {
  const m = macros.find((x) => x.id === id);
  if (!m) throw new Error("That recording doesn't exist.");
  if (on && !m.win) throw new Error("That recording doesn't know the window it was made in: record it again to have it follow one.");
  m.follow = on;
  return list();
}

/** The pretend game's red health bar, under the mouse five seconds from now. */
export async function clickerColourSpot(): Promise<{ at: ClickPoint; rgb: Rgb }> {
  if (blockedBy()) throw new Error("Family controls turned the auto clicker off on this PC.");
  await new Promise((r) => setTimeout(r, 5000));
  return { at: { x: 1640, y: 96 }, rgb: [214, 38, 52] };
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
  macros.push({ id: newId(), name, made: now(), screen: SCREEN, steps, plays: 0, win: null, follow: true });
  return clickerLoad();
}

// ---------------------------------------------------------------- auto-spin (since 0.35.1)

/** What the pretend game gives, spin after spin: Kakusei's own sample names. */
const ROLLS: [string, string][] = [
  ["Stone", "Common"],
  ["Moss", "Common"],
  ["Ember", "Uncommon"],
  ["Stone", "Common"],
  ["Tide", "Rare"],
  ["Moss", "Common"],
  ["Raiju", "Epic"],
  ["Stone", "Common"],
  ["Ember", "Uncommon"],
  ["Kitsune", "Legendary"],
  ["Moss", "Common"],
  ["Ryū", "Mythic"],
];
const RARITY_COLOUR: Record<string, Rgb> = {
  Common: [150, 150, 160],
  Uncommon: [80, 200, 120],
  Rare: [70, 140, 240],
  Epic: [170, 90, 230],
  Legendary: [240, 190, 60],
  Mythic: [230, 60, 80],
};
const near = (a: Rgb, b: Rgb) => a.every((v, i) => Math.abs(v - b[i]) <= 40);
/** The pretend game's place on the screen. */
const SAMPLE_BOX: Record<"name" | "rarity", ClickRect> = { name: { x: 760, y: 236, w: 400, h: 56 }, rarity: { x: 860, y: 300, w: 200, h: 30 } };
const SAMPLE_SPOT: ClickPoint = { x: 960, y: 860 };
let rollAt = 0;

function addSeen(st: SpinStatus, seen: SpinSeen) {
  st.spins = seen.n;
  const key = [...(seen.name ?? seen.rarity ?? "(nothing read)")].slice(0, 40).join("");
  const had = st.tally.find(([k]) => k.toLowerCase() === key.toLowerCase());
  if (had) had[1] += 1;
  else st.tally.push([key, 1]);
  st.tally.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  st.tally = st.tally.slice(0, 12);
  if (seen.hit) st.found = seen;
  st.history = [seen, ...st.history].slice(0, HISTORY_MAX);
  st.last = seen;
}

export async function clickerSpin(): Promise<ClickerStatus> {
  const s = settings.spin;
  const bad = spinReady(s);
  if (bad) throw new Error(bad);
  if (s.how === "recording" && !macros.some((m) => m.id === s.recording)) throw new Error("The recording that spins doesn't exist anymore: choose another.");
  begin("spinning", settings.delayS);
  status.spin = { spins: 0, max: s.maxSpins, last: null, history: [], tally: [], found: null };
  const tick = Math.min(Math.max(Math.round(s.settleMs / 6), 150), 500);
  timer = setInterval(() => {
    if (Date.now() < startAt) return tell();
    const [name, rarity] = ROLLS[rollAt++ % ROLLS.length];
    const n = status.spin.spins + 1;
    const nameRead = s.nameBox ? name : null;
    let rarityRead: string | null = null;
    let rarityHit: string | null = null;
    if (s.rarityBox && s.rarityBy === "text") {
      rarityRead = rarity;
      rarityHit = foundIn(rarity, s.rarities);
    } else if (s.rarityBox) {
      const yes = !!s.colour && near(RARITY_COLOUR[rarity], s.colour);
      rarityRead = yes ? "Your colour" : "Another colour";
      rarityHit = yes ? "your rarity colour" : null;
    }
    const seen: SpinSeen = { n, name: nameRead, rarity: rarityRead, hit: (nameRead && foundIn(nameRead, s.keep)) || rarityHit, changed: true, still: true };
    addSeen(status.spin, seen);
    if (seen.hit || n >= s.maxSpins) return end(spinEnded(n, status.spin.found, null));
    tell();
  }, tick);
  tell();
  return snapshot();
}

/** A pretend look at a box: the last roll, drawn. */
function picture(text: string, colour: Rgb, w: number, h: number): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect width="${w}" height="${h}" fill="#140a0c"/>` +
    `<text x="${w / 2}" y="${h * 0.68}" font-family="sans-serif" font-weight="700" font-size="${Math.round(h * 0.55)}" text-anchor="middle" fill="rgb(${colour.join(",")})">${text}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function clickerPeek(): Promise<SpinPeek> {
  if (blockedBy()) throw new Error("Family controls turned the auto clicker off on this PC.");
  const s = settings.spin;
  const [name, rarity] = ROLLS[(rollAt + ROLLS.length - 1) % ROLLS.length];
  const colour = RARITY_COLOUR[rarity];
  const share = s.colour ? (near(colour, s.colour) ? 0.34 : 0) : null;
  return {
    name: s.nameBox ? { text: name, colour: [235, 228, 214], share: null, picture: picture(name, [235, 228, 214], 320, 45) } : null,
    rarity: s.rarityBox ? { text: s.rarityBy === "text" ? rarity : null, colour, share, picture: picture(rarity, colour, 200, 30) } : null,
  };
}

const picked = new Set<(r: { all?: ClickerAll; error?: string }) => void>();
export function clickerPickedListen(f: (r: { all?: ClickerAll; error?: string }) => void): () => void {
  picked.add(f);
  return () => picked.delete(f);
}

/** The preview has no see-through window: it puts the boxes where the pretend game shows them. */
export async function clickerBoxPick(what: BoxPickWhat): Promise<void> {
  if (blockedBy()) throw new Error("Family controls turned the auto clicker off on this PC.");
  if (what === "show") return;
  setTimeout(() => {
    const next = structuredClone(settings);
    if (what === "spot") next.spin.at = { ...SAMPLE_SPOT };
    else if (what === "name") next.spin.nameBox = { ...SAMPLE_BOX.name };
    else next.spin.rarityBox = { ...SAMPLE_BOX.rarity };
    settings = next;
    clickerLoad().then((all) => picked.forEach((f) => f({ all })));
  }, 400);
}

/** In the see-through window (opened as /?pick=… in the preview): the boxes on a 1920 × 1080 screen, shown at the page's size. */
export async function clickerBoxView(): Promise<BoxView> {
  const k = typeof window === "undefined" ? 1 : window.innerWidth / SCREEN.w;
  const css = (r: ClickRect | null) => (r ? { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k } : null);
  const s = settings.spin;
  return { name: css(s.nameBox), rarity: css(s.rarityBox), spot: s.at ? css({ ...s.at, w: 0, h: 0 }) : null };
}

export async function clickerBoxSet(what: BoxPickWhat, rect: ClickRect | null): Promise<void> {
  lastBoxSet = { what, rect };
  if (!rect || what === "show") return;
  const k = typeof window === "undefined" ? 1 : SCREEN.w / window.innerWidth;
  const phys = { x: Math.round(rect.x * k), y: Math.round(rect.y * k), w: Math.round(rect.w * k), h: Math.round(rect.h * k) };
  if (what === "spot") settings.spin.at = { x: phys.x, y: phys.y };
  else if (what === "name") settings.spin.nameBox = phys;
  else settings.spin.rarityBox = phys;
}
/** For the e2e tests: what the see-through window sent last. */
export let lastBoxSet: { what: BoxPickWhat; rect: ClickRect | null } | null = null;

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
