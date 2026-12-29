// Kakusei Life: power by multiplying. Training a stat adds to it until the stat
// tops out, and then nothing more comes of it: that's where a life used to get
// stuck. Since 0.26 power past that point grows by × multipliers instead, the
// way each world's strongest grow in its own stories:
//
// - a people's own multiplier (×1.1 to ×1.3 since 0.34, every people on one budget: budget.ts),
// - breakthroughs: training fills a bar (a third of each session, all of it
//   once a stat tops out), and each breakthrough multiplies power (×1.08 to
//   ×1.2 by world), each needing more than the last,
// - surges: coming back from the edge of death in a real fight multiplies it
//   (by how much depends on the people: most ×1.01 to ×1.02, a few fighting peoples more, the Star-born ×1.06),
// - forms: a people's evolutions (×1.25, ×1.6, the deathless form ×2),
// - skills that work like a form (their own ×, growing with level).
//
// Multipliers work past the world's ceiling, like a world's scale on the one
// ladder. Training still sets the base; nothing here draws the story's dice.
// All names are Kakusei's own.
import type { Ctx, Life, WorldId } from "./core.ts";
import { abilityDef } from "./skills.ts";
import { FORMS, keysOf } from "./forms.ts";

/** Each form's stage, by id (growthOf runs with every rating, so it looks forms up fast). */
const FORM_STAGE = new Map(FORMS.map((f) => [f.id, f.stage]));

/** No skill, perk or form gives more than this many points of any kind a year. */
export const POINT_CAP = 30;

/** What each breakthrough multiplies power by, true to each world: the martial world's walls give the most. */
export const BREAK_MULT: Record<WorldId, number> = {
  tenka: 1.2,
  valleys: 1.15,
  shore: 1.12,
  capital: 1.12,
  grimoire: 1.12,
  heroes: 1.12,
  sands: 1.1,
  wilds: 1.1,
  lantern: 1.08,
  grey: 1.08,
};
/**
 * Surges stop adding after this many. Since 0.33: 12 (it was 25), and most peoples surge ×1.01 (it was ×1.03), with
 * a real edge kept only by the peoples built for it (the star-born above all): found in a playtest, where a grown life
 * came back from the brink so often that near-death growth outweighed everything else.
 */
export const SURGE_MAX = 12;
/** What a people's forms multiply power by, by stage. */
export const FORM_MULT = { 1: 1.25, 2: 1.6, 3: 2 } as const;

interface PeopleGrowth {
  /** Power multiplier the people are born with. */
  x: number;
  /** Each surge multiplies power by 1 + this. */
  surge: number;
  why: string;
}

/** "world/race" (or "*\/race" for that people anywhere): the people's growth. Since 0.34 tuned with the balance bot
 * (scripts/life-balance.mjs) and the budget (budget.ts): before, the Star-born grew ×1.5 and ×1.08 a surge. */
const PEOPLE: Record<string, PeopleGrowth> = {
  "tenka/star": { x: 1.25, surge: 0.06, why: "Star-born come back from every brush with death stronger than before." },
  "tenka/oni": { x: 1.18, surge: 0.03, why: "Oni bodies are built for fighting." },
  "tenka/green": { x: 1.14, surge: 0.02, why: "Greenfolk regrow what they lose, and a little more." },
  "valleys/kin": { x: 1.2, surge: 0.02, why: "The kin clan's blood runs thick with Vein." },
  "valleys/tengu": { x: 1.26, surge: 0.015, why: "Tengu have trained on the peaks for centuries." },
  "shore/mer": { x: 1.3, surge: 0.015, why: "Merfolk carry the sea's weight." },
  "sands/dune": { x: 1.2, surge: 0.015, why: "The dune-born are made of the desert's motes." },
  "grey/hungry": { x: 1.25, surge: 0.035, why: "The hungry grow from what nearly kills them." },
  "lantern/fox": { x: 1.2, surge: 0.015, why: "Fox folk grow a tail of power with every age." },
  "capital/cursed": { x: 1.3, surge: 0.02, why: "Curse-blooded turn their own Malice into strength." },
  "wilds/wild": { x: 1.3, surge: 0.03, why: "Wildfolk fight like the beasts they live among." },
  "wilds/giant": { x: 1.25, surge: 0.015, why: "Giantkin are simply bigger." },
  "grimoire/elder": { x: 1.2, surge: 0.01, why: "Elves have long lives to grow in." },
  "grimoire/stone": { x: 1.16, surge: 0.02, why: "Dwarves are hard to break, and harder each time." },
  "grimoire/orc": { x: 1.25, surge: 0.035, why: "Orcs come back from a beating wanting more." },
  "shore/soul": { x: 1.2, surge: 0.01, why: "A soul's weight grows with every year it carries." },
  "grimoire/gnome": { x: 1.18, surge: 0.015, why: "Gnomes keep improving themselves, one small part at a time." },
  "*/human": { x: 1.15, surge: 0.02, why: "Humans adapt: no people learns faster from a beating." },
  "shore/living": { x: 1.15, surge: 0.02, why: "The living are human: they adapt like humans do." },
  "heroes/shaped": { x: 1.21, surge: 0.02, why: "The shaped were made to hold a gift." },
};
const PLAIN: PeopleGrowth = { x: 1, surge: 0.01, why: "" };

/** A people's growth: a hybrid takes the middle of its two peoples. */
export function peopleGrowth(l: Pick<Life, "world" | "race">): PeopleGrowth {
  const keys = keysOf(l);
  const one = (k: string) => PEOPLE[k] ?? PEOPLE[`*/${k.split("/")[1]}`] ?? PLAIN;
  const all = keys.map(one);
  if (all.length < 2) return all[0] ?? PLAIN;
  return { x: (all[0].x + all[1].x) / 2, surge: (all[0].surge + all[1].surge) / 2, why: "A child of two peoples has a little of each." };
}

/** Every people with a growth of its own, for the Codex. */
// (Since 0.34 humans grow ×1.15 and ×1.02 a surge: they were the weakest people everywhere. Anyone not listed grows ×1.)
export const PEOPLE_GROWTH = Object.entries(PEOPLE).map(([key, g]) => ({ key, ...g }));

/** Each world's name for a breakthrough. */
export const BREAK_NAME: Record<WorldId, string> = {
  valleys: "a Vein gate opened",
  shore: "the soul's weight deepened",
  sands: "the motes condensed",
  tenka: "a wall broken",
  grey: "the bloom deepened",
  lantern: "the breath refined",
  capital: "the Malice deepened",
  wilds: "the aura hardened",
  grimoire: "the mana vessel widened",
  heroes: "the gift pushed past its limit",
};

/** How full the bar must be for the next breakthrough: 120, then 72 more for each one after. */
export const breakNeed = (breaks: number) => Math.round(100 * (1 + 0.45 * breaks));

/** The talent a life was born with (a spin slot since 0.26): it multiplies what training gives. */
export const talentOf = (l: Pick<Life, "flags">) => (l.flags.talent ?? 100) / 100;

export interface Growth {
  people: number;
  breaks: number;
  surges: number;
  forms: number;
  skills: number;
  /** Since 0.27: what fights forge, feasts and awakened moves. */
  battle: number;
  total: number;
}

/** Everything that multiplies this life's power, and the product. */
export function growthOf(l: Life): Growth {
  const people = peopleGrowth(l).x;
  const breaks = Math.pow(BREAK_MULT[l.world] ?? 1.1, l.flags.breaks ?? 0);
  const surges = Math.pow(1 + peopleGrowth(l).surge, Math.min(SURGE_MAX, l.flags.surges ?? 0));
  let top = 0;
  for (const a of l.abilities ?? []) top = Math.max(top, FORM_STAGE.get(a.id) ?? 0);
  const forms = top === 1 || top === 2 || top === 3 ? FORM_MULT[top] : 1;
  let skills = 1;
  for (const a of l.abilities ?? []) {
    const m = abilityDef(a.id)?.mult;
    if (m && m > 1) skills *= artMult(m, a.lv);
  }
  const battle = battleGrowth(l);
  const total = Math.min(1e6, people * breaks * surges * forms * skills * battle);
  return { people, breaks, surges, forms, skills, battle, total };
}

/** Moves at mastery 10 (moves.ts MOVE_LEVELS: 150 uses). */
const AWAKE_AT = 150;

/**
 * What fighting gives (since 0.27): devouring the strong (up to ×4),
 * winning fights you shouldn't have (×1.03 each, 30 at most), and every move
 * awakened at mastery 10 (×1.04 each, 15 at most).
 */
export function battleGrowth(l: Pick<Life, "flags" | "moves">): number {
  const feast = Math.max(1, Math.min(4, l.flags.feast ?? 1));
  const forged = Math.pow(1.03, Math.min(30, l.flags.forged ?? 0));
  const awake = Object.values(l.moves?.xp ?? {}).filter((x) => x >= AWAKE_AT).length;
  return feast * forged * Math.pow(1.04, Math.min(15, awake));
}

/** What a form-like skill multiplies power by at a level: half the extra at level 1, all of it at 10. */
export const artMult = (m: number, lv: number) => 1 + (m - 1) * (0.5 + (Math.max(1, Math.min(10, lv)) - 1) / 18);

/** "×2.31", one decimal from ×10 up, none from ×100. */
export function times(x: number): string {
  if (x >= 100) return `×${Math.round(x).toLocaleString("en")}`;
  if (x >= 10) return `×${x.toFixed(1)}`;
  return `×${x.toFixed(2)}`;
}

/**
 * Training fills the breakthrough bar: half of every session, and all of
 * it once the stat is at its peak, so training never stops paying. From
 * age 13.
 */
export function pushPeak(c: Ctx, amount: number) {
  const l = c.l;
  if (l.age < 13 || amount <= 0) return;
  const breaks = l.flags.breaks ?? 0;
  const bar = (l.flags.breakBar ?? 0) + amount;
  const need = breakNeed(breaks);
  if (bar < need) {
    l.flags.breakBar = Math.round(bar * 10) / 10;
    return;
  }
  l.flags.breaks = breaks + 1;
  l.flags.breakBar = 0;
  c.log(`Breakthrough: ${BREAK_NAME[c.w.id]}. Your power is multiplied ${times(BREAK_MULT[c.w.id] ?? 1.1)} (${times(growthOf(l).total)} in all).`, "power");
}

/** Back from the edge of death in a real fight: a surge, if any are left. */
export function surge(c: Ctx): string | undefined {
  const l = c.l;
  const n = l.flags.surges ?? 0;
  if (n >= SURGE_MAX) return;
  l.flags.surges = n + 1;
  const g = peopleGrowth(l);
  const line = `${c.pick(["Back from the edge, stronger", "Death came close, and you came back with more", "You crawled back from the brink, and something in you grew", "Nearly gone, then not: stronger for it"])}: power ${times(1 + g.surge)} (${times(growthOf(l).total)} in all).`;
  c.log(line, "power");
  return line;
}

/** Points a year are capped, whatever adds to them. */
export const capPoints = (n: number) => Math.min(POINT_CAP, n);
