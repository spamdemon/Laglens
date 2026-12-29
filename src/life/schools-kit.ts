// Kakusei Life 0.39: the schools (流) of every world, how they're written. Twelve a world, one for each way of fighting
// and living, each with five steps from common to legendary named the world's own way. Every number a step's words give
// is the number it works with: the words are made from the effects, never the other way round.
import type { Combat, LifeFx, Rarity, WorldId } from "./core.ts";

/** The twelve ways a school can teach. Each world has one school of each. */
export type Way = "strike" | "guard" | "swift" | "edge" | "endure" | "sense" | "mend" | "awe" | "brink" | "bind" | "trade" | "lore";
export const WAYS: Way[] = ["strike", "guard", "swift", "edge", "endure", "sense", "mend", "awe", "brink", "bind", "trade", "lore"];
/** What a school costs you, whatever it teaches. */
export type Catch = "trouble" | "stamina" | "mood" | "upkeep" | "open" | "worn" | "heavy";

export interface School {
  /** `${world}-${id}`. */
  id: string;
  world: WorldId;
  name: string;
  way: Way;
  catch: Catch;
  /** Who teaches it and how it looks. */
  blurb: string;
  /** Its everyday use, in words (the numbers follow). */
  life: string;
  /** Its catch, in words (the number follows). */
  limit: string;
  /** How its students train. */
  train: string;
}

/** A step's rarity and how much of the way's full strength it holds. */
export const STEP_RARITY: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];
export const STEP_SCALE = [0.35, 0.5, 0.7, 0.85, 1];

/** Each world's names for the five steps of a school. */
export const STEP_NAMES: Record<WorldId, string[]> = {
  valleys: ["First Seal", "Second Seal", "Third Seal", "Fourth Seal", "Hidden Seal"],
  shore: ["Drawn", "Tempered", "Weighed", "Honed", "Unbound"],
  sands: ["First Formula", "Second Formula", "Third Formula", "Fourth Formula", "Royal Formula"],
  tenka: ["First Form", "Second Form", "Third Form", "Fourth Form", "Final Form"],
  grey: ["Bud", "Bloom", "Full Bloom", "Thorned", "Black Bloom"],
  lantern: ["First Lantern", "Second Lantern", "Third Lantern", "Fourth Lantern", "Dawn Lantern"],
  capital: ["First Knot", "Second Knot", "Third Knot", "Fourth Knot", "Grudge Knot"],
  wilds: ["Trail", "Track", "Hunt", "Hold", "Apex"],
  grimoire: ["First Page", "Second Page", "Third Page", "Fourth Page", "Gilt Page"],
  heroes: ["Rookie", "Patrol", "Headline", "Front Page", "Icon"],
};

/** Each way at full strength (the last step at level 10). */
const WAY_FX: Record<Way, Combat> = {
  strike: { dealt: 0.12, crit: 0.03 },
  guard: { taken: 0.1, ward: 10 },
  swift: { dodge: 0.09 },
  edge: { crit: 0.1, pierce: 0.12 },
  endure: { stamina: 30, regen: 3 },
  sense: { sense: 0.3, dodge: 0.04 },
  mend: { drain: 0.1, rally: 3 },
  awe: { presence: 8, stun: 0.04 },
  brink: { desperate: 0.25, rally: 2 },
  bind: { stun: 0.1 },
  trade: { dealt: 0.03 },
  lore: { crit: 0.03 },
};
const WAY_LX: Record<Way, LifeFx> = {
  strike: { money: 3 },
  guard: { safe: 0.1 },
  swift: { safe: 0.06, luck: 0.03 },
  edge: { craft: 0.2 },
  endure: { heal: 4 },
  sense: { luck: 0.06, safe: 0.05 },
  mend: { heal: 6 },
  awe: { money: 2, bond: 1 },
  brink: { resist: 0.2 },
  bind: { safe: 0.08 },
  trade: { money: 8, craft: 0.3, discount: 0.06 },
  lore: { read: 0.5, tech: 0.12, learn: 0.08 },
};
/** What each catch costs at full strength. */
const CATCH_AT: Record<Catch, { fx?: Combat; lx?: LifeFx; cost?: { stamina: number } }> = {
  trouble: { lx: { trouble: 0.08 } },
  stamina: { cost: { stamina: 8 } },
  mood: { lx: { mood: -2 } },
  upkeep: { lx: { money: -4 } },
  open: { fx: { taken: -0.04 } },
  worn: { lx: { heal: -3 } },
  heavy: { fx: { dodge: -0.03 } },
};
/** Ways a catch can't go with, because it would fight the way's own effect. */
export const CATCH_CLASH: Partial<Record<Catch, Way[]>> = { upkeep: ["strike", "awe", "trade"], open: ["guard"], worn: ["endure", "mend"], heavy: ["swift", "sense"] };

/** Points (stamina, ward and the like) stay whole; shares keep two places. */
const POINTS = new Set(["stamina", "regen", "ward", "presence", "rally", "money", "heal"]);
const scaled = (key: string, v: number, s: number) => (POINTS.has(key) ? Math.max(1, Math.round(Math.abs(v) * s)) * Math.sign(v) : Math.round(v * s * 100) / 100);
function scale<T extends object>(o: T, s: number): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k] = typeof v === "number" ? (k === "bond" ? Math.round(v * s * 10) / 10 : scaled(k, v, s)) : v;
  return out as T;
}

export interface StepFx {
  fx: Combat;
  lx: LifeFx;
  cost?: { stamina: number };
}
/** Step `n` (0 to 4) of a school: its effects, the way's and the catch's together. */
export function stepFx(way: Way, c: Catch, n: number): StepFx {
  const s = STEP_SCALE[n];
  const fx: Combat = { ...scale(WAY_FX[way], s) };
  if (way === "swift" && n >= 2) fx.first = true;
  if (way === "bind" && n >= 4) fx.stunFirst = true;
  const lx: LifeFx = { ...scale(WAY_LX[way], s) };
  const k = CATCH_AT[c];
  if (k.fx) Object.assign(fx, scale(k.fx, s));
  if (k.lx) Object.assign(lx, scale(k.lx, s));
  return { fx, lx, ...(k.cost ? { cost: scale(k.cost, s) } : {}) };
}

const pc = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
/** What a step does in a fight, at level 10, from its effects. */
export function combatWords(way: Way, f: Combat): string {
  switch (way) {
    case "strike":
      return `You hit ${pc(f.dealt!)} harder, and ${pc(f.crit!)} more of your hits land perfectly.`;
    case "guard":
      return `You take ${pc(f.taken!)} less, behind a guard that soaks the first ${f.ward} damage of a fight.`;
    case "swift":
      return `You're ${pc(f.dodge!)} harder to hit${f.first ? ", you act first, and your first attack can't miss" : ""}.`;
    case "edge":
      return `${pc(f.crit!)} more perfect hits, and your blows go ${pc(f.pierce!)} through guards and wards.`;
    case "endure":
      return `${f.stamina} more stamina, and ${f.regen} health back each round.`;
    case "sense":
      return `You see ${pc(f.sense!)} better through hiding and illusions, and you're ${pc(f.dodge!)} harder to hit.`;
    case "mend":
      return `${pc(f.drain!)} of the damage you deal heals you, and ${f.rally} health back each round once you're below 40.`;
    case "awe":
      return `Your presence weighs ${f.presence} more, and ${pc(f.stun!)} of your hits leave them unable to answer.`;
    case "brink":
      return `${pc(f.desperate!)} more damage below 30 health, and ${f.rally} health back each round once you're below 40.`;
    case "bind":
      return `${pc(f.stun!)} of your hits leave them unable to answer${f.stunFirst ? ", and your foe loses the first round" : ""}.`;
    case "trade":
      return `You hit ${pc(f.dealt!)} harder with gear you know inside out.`;
    case "lore":
      return `${pc(f.crit!)} more perfect hits: you know where to strike.`;
  }
}
/** What a step does the rest of the time, at level 10. */
export function lifeWords(way: Way, x: LifeFx): string {
  switch (way) {
    case "strike":
      return `${x.money} more money a year`;
    case "guard":
      return `${pc(x.safe!)} fewer ambushes on the road and at home`;
    case "swift":
      return `${pc(x.safe!)} fewer ambushes, and ${pc(x.luck!)} more good fortune`;
    case "edge":
      return `you carve runes ${pc(x.craft!)} better`;
    case "endure":
      return `${x.heal} more health back a year`;
    case "sense":
      return `${pc(x.luck!)} more finds and good fortune, and ${pc(x.safe!)} fewer ambushes`;
    case "mend":
      return `${x.heal} more health back a year (at 10 or more from all your skills, wounds close faster too)`;
    case "awe":
      return `${x.money} more money a year, and ${x.bond} more bond a year with the people you spend time with`;
    case "brink":
      return `${pc(x.resist!)} better against illness, poison and curses`;
    case "bind":
      return `${pc(x.safe!)} fewer ambushes`;
    case "trade":
      return `${x.money} more money a year, you carve runes ${pc(x.craft!)} better, and shops charge you ${pc(x.discount!)} less`;
    case "lore":
      return `you read ${pc(x.read!)} faster, master techniques ${pc(x.tech!)} faster, and your skills level ${pc(x.learn!)} faster`;
  }
}
/** A secret art's fight effects, each said once (two ways can share one, like perfect hits). */
export function fxWords(f: Combat): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(f) as [string, number | boolean][]) {
    const n = v as number;
    if (k === "dealt") out.push(`you hit ${pc(n)} harder`);
    else if (k === "crit") out.push(`${pc(n)} more perfect hits`);
    else if (k === "pierce") out.push(`your blows go ${pc(n)} through guards and wards`);
    else if (k === "taken") out.push(`you take ${pc(n)} less`);
    else if (k === "ward") out.push(`a guard soaks the first ${n} damage of a fight`);
    else if (k === "stamina") out.push(`${n} more stamina`);
    else if (k === "regen") out.push(`${n} health back each round`);
    else if (k === "dodge") out.push(`you're ${pc(n)} harder to hit`);
    else if (k === "first") out.push("you act first, and your first attack can't miss");
    else if (k === "sense") out.push(`you see ${pc(n)} better through hiding and illusions`);
    else if (k === "drain") out.push(`${pc(n)} of the damage you deal heals you`);
    else if (k === "rally") out.push(`${n} health back each round once you're below 40`);
    else if (k === "presence") out.push(`your presence weighs ${n} more`);
    else if (k === "stun") out.push(`${pc(n)} of your hits leave them unable to answer`);
    else if (k === "stunFirst") out.push("your foe loses the first round");
    else if (k === "desperate") out.push(`${pc(n)} more damage below 30 health`);
  }
  return `${cap(out.join("; "))}.`;
}
/** A secret art's everyday effects, each said once. */
export function lxWords(x: LifeFx): string {
  const out: string[] = [];
  for (const [k, v] of Object.entries(x) as [string, number][]) {
    if (k === "money") out.push(`${v} more money a year`);
    else if (k === "safe") out.push(`${pc(v)} fewer ambushes`);
    else if (k === "luck") out.push(`${pc(v)} more finds and good fortune`);
    else if (k === "craft") out.push(`you carve runes ${pc(v)} better`);
    else if (k === "heal") out.push(`${v} more health back a year`);
    else if (k === "resist") out.push(`${pc(v)} better against illness, poison and curses`);
    else if (k === "bond") out.push(`${v} more bond a year with the people you spend time with`);
    else if (k === "discount") out.push(`shops charge you ${pc(v)} less`);
    else if (k === "read") out.push(`you read ${pc(v)} faster`);
    else if (k === "tech") out.push(`you master techniques ${pc(v)} faster`);
    else if (k === "learn") out.push(`your skills level ${pc(v)} faster`);
  }
  return list(out);
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
/** What the catch costs, from the step's effects. */
export function catchWords(c: Catch, f: StepFx): string {
  switch (c) {
    case "trouble":
      return `${pc(f.lx.trouble!)} more trouble finds you`;
    case "stamina":
      return `it costs ${f.cost!.stamina} stamina each fight`;
    case "mood":
      return `mood ${f.lx.mood} a year`;
    case "upkeep":
      return `${-f.lx.money!} less money a year`;
    case "open":
      return `you take ${pc(f.fx.taken!)} more`;
    case "worn":
      return `${-f.lx.heal!} less health back a year`;
    case "heavy":
      return `you're ${pc(f.fx.dodge!)} easier to hit`;
  }
}
/** How a foe who knows the way beats it. */
export const WAY_COUNTER: Record<Way, string> = {
  strike: "A foe who won't stand still to be hit.",
  guard: "Blows that go through guards, or a long fight that wears the guard down.",
  swift: "A foe who hits everything around them at once.",
  edge: "Thick hide, and a foe who never offers an opening.",
  endure: "A foe who ends it in a few hard blows.",
  sense: "Plain strength that doesn't hide at all.",
  mend: "A foe you can't hurt, so nothing comes back.",
  awe: "A foe without fear, or one who doesn't care who you are.",
  brink: "A foe who finishes you before you're desperate.",
  bind: "A will that can't be held, or a foe who strikes first.",
  trade: "Anyone who fights you before you've got ready.",
  lore: "A foe who fights without a pattern.",
};
/** The stat a school's trials test. */
export const WAY_STAT: Record<Way, "body" | "spirit" | "control" | "mind" | "charm"> = {
  strike: "body",
  guard: "body",
  swift: "control",
  edge: "control",
  endure: "body",
  sense: "spirit",
  mend: "spirit",
  awe: "charm",
  brink: "spirit",
  bind: "control",
  trade: "charm",
  lore: "mind",
};
/** The kanji for each way, for the school's seal. */
export const WAY_SEAL: Record<Way, string> = { strike: "撃", guard: "守", swift: "疾", edge: "刃", endure: "耐", sense: "察", mend: "癒", awe: "威", brink: "背", bind: "縛", trade: "匠", lore: "智" };

/** A world's twelve schools, written as S(way, id, name, catch, blurb, life, limit, train). */
export function schoolsOf(world: WorldId, rows: [Way, string, string, Catch, string, string, string, string][]): School[] {
  return rows.map(([way, id, name, c, blurb, life, limit, train]) => ({ id: `${world}-${id}`, world, name, way, catch: c, blurb, life, limit, train }));
}

/** Two schools of a world whose last steps make one of its secret arts. */
export const SECRET_PAIRS: [Way, Way][] = [
  ["strike", "edge"],
  ["guard", "endure"],
  ["swift", "sense"],
  ["mend", "brink"],
  ["awe", "bind"],
  ["trade", "lore"],
];
export interface Secret {
  /** `${world}-${id}`. */
  id: string;
  world: WorldId;
  name: string;
  pair: [Way, Way];
  blurb: string;
  limit: string;
}
/** What a secret art costs each fight it's used in. */
export const SECRET_STAMINA = 12;
/** A world's six secret arts, written as [id, name, blurb, limit] in the order of SECRET_PAIRS. */
export function secretsOf(world: WorldId, rows: [string, string, string, string][]): Secret[] {
  return rows.map(([id, name, blurb, limit], i) => ({ id: `${world}-${id}`, world, name, pair: SECRET_PAIRS[i], blurb, limit }));
}
/** A secret art: both ways at full strength, with neither school's catch, only its own (stamina each fight). */
export function secretFx(pair: [Way, Way]): StepFx {
  const fx: Combat = {};
  const lx: LifeFx = {};
  for (const w of pair) {
    for (const [k, v] of Object.entries(scale(WAY_FX[w], 1))) (fx as Record<string, number>)[k] = Math.round((((fx as Record<string, number>)[k] ?? 0) + (v as number)) * 100) / 100;
    for (const [k, v] of Object.entries(scale(WAY_LX[w], 1))) (lx as Record<string, number>)[k] = Math.round((((lx as Record<string, number>)[k] ?? 0) + (v as number)) * 100) / 100;
  }
  if (pair.includes("swift")) fx.first = true;
  if (pair.includes("bind")) fx.stunFirst = true;
  return { fx, lx, cost: { stamina: SECRET_STAMINA } };
}

/** The ways and catches in a word or two, for the halls and the Skill Book. */
export const WAY_NAME: Record<Way, string> = { strike: "Strike", guard: "Guard", swift: "Swift", edge: "Edge", endure: "Endure", sense: "Sense", mend: "Mend", awe: "Awe", brink: "Brink", bind: "Bind", trade: "Craft and trade", lore: "Lore" };
export const CATCH_NAME: Record<Catch, string> = { trouble: "draws trouble", stamina: "costs stamina", mood: "weighs on your mood", upkeep: "costs money", open: "leaves you open", worn: "slows your healing", heavy: "makes you easier to hit" };
