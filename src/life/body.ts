// Kakusei Life: the body. Wounds have a place, a kind and a time to heal;
// conditions (poison, curses, sickness...) last years until cured. Each world
// hurts people its own way, and each heals them its own way.
import { clamp, type CondId, type Life, type Part, type Wound, type WoundKind, type WorldId } from "./core.ts";
import { lifeFx } from "./skills.ts";
import { curseCap } from "./curse-defs.ts";

export const PART_NAME: Record<Part, string> = { head: "head", eyes: "eyes", torso: "chest", arms: "arm", legs: "leg" };
export const KIND_NAME: Record<WoundKind, string> = {
  bruise: "Bruise",
  strain: "Strain",
  cut: "Cut",
  burn: "Burn",
  fracture: "Broken bone",
  deep: "Deep wound",
  lost: "Lost",
  scar: "Scar",
};

export const CONDITIONS: Record<CondId, { name: string; blurb: string; cure: string }> = {
  bleeding: { name: "Bleeding", blurb: "Losing blood: health drains until it's bound.", cure: "Rest, a healer, or a temple." },
  poisoned: { name: "Poisoned", blurb: "Health drains each year and training gives less.", cure: "A temple, time, or poison lore." },
  cursed: { name: "Cursed", blurb: "Mood sinks, wounds heal slowly, and luck turns.", cure: "A temple, or someone who binds curses." },
  sick: { name: "Sick", blurb: "Health drains and training gives less.", cure: "Rest, a temple, or time." },
  exhausted: { name: "Exhausted", blurb: "One less action a year.", cure: "Rest." },
  sealed: { name: "Sealed", blurb: "Your power is locked away: it can't grow or be used fully.", cure: "Time, or an unsealing art." },
};

/** How each world tends to hurt people. */
const WORLD_WOUNDS: Record<WorldId, WoundKind[]> = {
  valleys: ["cut", "cut", "burn", "fracture", "deep"],
  shore: ["cut", "cut", "deep", "fracture"],
  sands: ["cut", "burn", "fracture", "bruise"],
  tenka: ["bruise", "bruise", "fracture", "fracture", "burn"],
  grey: ["deep", "deep", "cut", "fracture"],
  lantern: ["cut", "cut", "deep", "fracture"],
  capital: ["cut", "burn", "fracture", "deep"],
  wilds: ["cut", "fracture", "bruise", "deep"],
  grimoire: ["burn", "cut", "fracture", "bruise"],
  heroes: ["bruise", "fracture", "burn", "cut"],
};

/** Years each kind takes to heal, by how bad it is. */
const HEAL: Record<WoundKind, number[]> = {
  bruise: [0, 0, 1],
  strain: [1, 1, 2],
  cut: [0, 1, 2],
  burn: [1, 1, 2],
  fracture: [1, 2, 3],
  deep: [1, 2, 4],
  lost: [0, 0, 0],
  scar: [0, 0, 0],
};

const PARTS: [Part, number][] = [
  ["torso", 34],
  ["arms", 26],
  ["legs", 24],
  ["head", 12],
  ["eyes", 4],
];

export function pickPart(rand: () => number): Part {
  let r = rand() * 100;
  for (const [p, w] of PARTS) {
    r -= w;
    if (r <= 0) return p;
  }
  return "torso";
}

export function newWound(l: Life, sev: number, rand: () => number, part?: Part, kind?: WoundKind): Wound {
  const p = part ?? pickPart(rand);
  const kinds = WORLD_WOUNDS[l.world];
  let k = kind ?? kinds[Math.floor(rand() * kinds.length)];
  const s = clamp(Math.round(sev), 1, 3);
  // A grave wound to a limb or an eye can take it.
  if (!kind && s === 3 && (p === "arms" || p === "legs" || p === "eyes") && rand() < 0.12) k = "lost";
  const heal = HEAL[k][s - 1];
  return { part: p, kind: k, sev: k === "lost" ? 3 : s, heal: k === "lost" || k === "scar" ? 0 : Math.max(k === "bruise" && s < 3 ? 0 : 1, heal) };
}

export function woundName(w: Wound): string {
  if (w.kind === "lost") return w.part === "eyes" ? "Lost an eye" : `Lost ${w.part === "arms" ? "an arm" : "a leg"}`;
  const how = w.sev >= 3 ? "Grave " : w.sev === 2 ? "Bad " : "";
  return `${how}${KIND_NAME[w.kind].toLowerCase()} (${PART_NAME[w.part]})`.replace(/^./, (x) => x.toUpperCase());
}

/** Years until the worst wound that still slows you heals. */
export function injuryOf(l: Life): number {
  return (l.wounds ?? []).filter((w) => w.sev >= 2 && w.heal > 0).reduce((m, w) => Math.max(m, w.heal), 0);
}

/** What wounds and lost limbs do to your power. */
export function woundFactor(l: Life): number {
  let f = 1;
  for (const w of l.wounds ?? []) {
    if (w.kind === "scar") continue;
    if (w.kind === "lost") f *= w.part === "arms" ? 0.85 : w.part === "legs" ? 0.9 : 0.95;
    else if (w.heal > 0) f *= 1 - w.sev * (w.part === "arms" ? 0.04 : w.part === "legs" ? 0.03 : w.part === "torso" ? 0.03 : 0.02);
  }
  for (const c of l.conditions ?? []) if (c.id === "sealed") f *= 0.7;
  return Math.max(0.45, f);
}

/** The most health you can have right now. */
export function healthCap(l: Life): number {
  let cap = 100;
  for (const w of l.wounds ?? []) if (w.heal > 0 && w.sev >= 2) cap -= w.part === "torso" ? w.sev * 10 : w.sev * 5;
  if (hasCond(l, "sick")) cap -= 10;
  // A demon's pact takes a tenth of you while it holds.
  if (l.pact?.kind === "pact") cap -= 10;
  // Curses that take part of you while they hold (curses.ts).
  cap -= curseCap(l);
  return Math.max(40, cap);
}

export const hasCond = (l: Life, id: CondId) => (l.conditions ?? []).some((c) => c.id === id);

/** Fight-level effects of wounds: dodge and escape from legs, perfect hits from eyes. */
export function woundFight(l: Life): { dodge: number; crit: number; flee: number } {
  let dodge = 0;
  let crit = 0;
  let flee = 0;
  for (const w of l.wounds ?? []) {
    if (w.part === "legs" && (w.kind === "lost" || w.heal > 0)) {
      dodge -= w.kind === "lost" ? 0.08 : 0.02 * w.sev;
      flee -= w.kind === "lost" ? 0.25 : 0.05;
    }
    if (w.part === "eyes" && (w.kind === "lost" || w.heal > 0)) crit -= w.kind === "lost" ? 0.04 : 0.02;
  }
  return { dodge, crit, flee };
}

/** A year passes: wounds close, conditions run their course. Returns what changed, for the log. */
export function healYear(l: Life, rand: () => number, opts: { pain: number; regrow: boolean; temple: boolean }): string[] {
  const notes: string[] = [];
  const cursed = hasCond(l, "cursed");
  let rate = 1 + (opts.pain >= 50 ? 1 : 0) + (lifeFx(l, "heal") >= 10 ? 1 : 0);
  if (cursed) rate = Math.max(1, rate - 1);
  const keep: Wound[] = [];
  for (const w of l.wounds ?? []) {
    if (w.kind === "lost") {
      if (opts.regrow) {
        notes.push(`Your ${PART_NAME[w.part]} grew back.`);
        continue;
      }
      keep.push(w);
      continue;
    }
    if (w.kind === "scar") {
      keep.push(w);
      continue;
    }
    w.heal = Math.max(0, w.heal - rate);
    if (w.heal > 0) keep.push(w);
    else if (w.sev >= 2 && (w.kind === "deep" || w.kind === "burn") && rand() < 0.5) keep.push({ part: w.part, kind: "scar", sev: 1, heal: 0 });
    else if (w.sev >= 2) notes.push(`Your ${KIND_NAME[w.kind].toLowerCase()} healed.`);
  }
  // Scars fade from the list after a while; only a few are kept.
  const scars = keep.filter((w) => w.kind === "scar");
  l.wounds = [...keep.filter((w) => w.kind !== "scar"), ...scars.slice(-4)];
  const conds = [];
  for (const c of l.conditions ?? []) {
    if (c.id === "poisoned") l.stats.health = clamp(l.stats.health - 12);
    if (c.id === "sick") l.stats.health = clamp(l.stats.health - 10);
    if (c.id === "bleeding") l.stats.health = clamp(l.stats.health - 8);
    if (c.id === "cursed") l.stats.mood = clamp(l.stats.mood - 6);
    if (c.years > 0) {
      c.years--;
      if (c.years === 0) {
        notes.push(`${CONDITIONS[c.id].name}: it passed.`);
        continue;
      }
    } else if (c.id === "bleeding") {
      notes.push("The bleeding stopped.");
      continue;
    }
    if (opts.temple && c.id !== "sealed") {
      notes.push(`The temple cured you: ${CONDITIONS[c.id].name.toLowerCase()}.`);
      continue;
    }
    conds.push(c);
  }
  l.conditions = conds;
  return notes;
}
