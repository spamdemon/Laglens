// Kakusei Life 0.34: every people on one budget. Before 0.34 each people's edge was set on its own, and a playtest
// (and the balance bot, scripts/life-balance.mjs) found the Star-born growing nearly twice as fast as anyone while
// Souls and Tengu fell behind. Now every people spends the same budget, each in its own way:
//
// - growth: the people's own × multiplier (×1.25 costs 10),
// - surges: what coming back from the brink gives (×1.05 a surge costs 5),
// - years: a long life to grow in (four times a human's span costs 3),
// - gifts: the race gift and what it awakens into,
// - choice: how many forms the people can choose between (humans have the most).
//
// The parts trade against each other: a people that lives for centuries grows more slowly; one that burns brightest
// lives hard and not long. Nothing here draws dice; it's the table the Codex shows and a test holds to.
import type { Combat, LifeFx } from "./core.ts";
import { WORLDS } from "./worlds/index.ts";
import { bloodOf } from "./races.ts";
import { FORMS } from "./forms.ts";
import { PEOPLE_GROWTH } from "./mult.ts";
import { presencePoints } from "./systems.ts";
import { abilityDef, healPoints } from "./skills.ts";

/** What every people spends. */
export const BUDGET = 20;
/** How far a people may sit from it either way. */
export const BUDGET_SLACK = 3;

export interface Spend {
  key: string;
  name: string;
  grow: number;
  surge: number;
  years: number;
  gifts: number;
  choice: number;
  total: number;
}

const FIGHT: Partial<Record<keyof Combat, number>> = {
  dealt: 1, taken: 1, dodge: 1.1, crit: 0.5, regen: 0.015, rally: 0.008, desperate: 0.4, ward: 0.004, stun: 0.8,
  drain: 0.6, sense: 0.1, weapon: 0.5, pierce: 0.5, stamina: 0.002, talk: 0.2, curse: 0.3, flee: 0.05,
};
const FLAGS: Partial<Record<keyof Combat, number>> = { first: 0.03, stunFirst: 0.08, steady: 0.03, nobleed: 0.02 };

/** A fighting effect's worth, on one scale (10% more damage is 0.1). */
export function fightWorth(fx: Combat = {}): number {
  let n = 0;
  for (const [k, v] of Object.entries(fx) as [keyof Combat, unknown][]) {
    if (k === "presence" && typeof v === "number") n += presencePoints(v) * 0.0025;
    else if (typeof v === "number") n += (FIGHT[k] ?? 0) * v;
    else if (v === true) n += FLAGS[k] ?? 0;
    else if (k === "vs" && v && typeof v === "object") n += (((v as { dealt?: number }).dealt ?? 0) + ((v as { taken?: number }).taken ?? 0)) * 0.25;
    else if (k === "burst" && v && typeof v === "object") n += ((v as { dealt: number }).dealt ?? 0) * 0.3;
    else if (k === "revive") n += v === "full" ? 0.2 : 0.1;
  }
  return n;
}

/** An everyday effect's worth on the same scale (training 10% faster is about 0.05). */
export function lifeWorth(lx: LifeFx = {}): number {
  let n = 0;
  for (const v of Object.values(lx.gain ?? {})) n += (v ?? 0) * 0.5;
  n += (lx.skill ?? 0) * 0.5 + (lx.tech ?? 0) * 0.4 + (lx.read ?? 0) * 0.15 + (lx.bond ?? 0) * 0.15 + (lx.luck ?? 0) * 0.2 + (lx.safe ?? 0) * 0.2;
  n += (lx.money ?? 0) * 0.004 + (lx.mood ?? 0) * 0.004 + healPoints("heal", lx.heal ?? 0) * 0.004 + (lx.life ?? 0) * 0.002 + (lx.resist ?? 0) * 0.1;
  return n;
}

const worth = (id?: string) => {
  const a = id ? abilityDef(id) : undefined;
  return a ? fightWorth(a.fx) + lifeWorth(a.lx) : 0;
};

const round = (n: number) => Math.round(n * 10) / 10;

/** Every people's spend, humans first. */
export function spends(): Spend[] {
  const growth = new Map(PEOPLE_GROWTH.map((g) => [g.key, g]));
  const out: Spend[] = [];
  const seen = new Set<string>();
  for (const w of WORLDS)
    for (const r of w.races) {
      const human = r.id === "human" || r.id === "living";
      const key = human ? "*/human" : `${w.id}/${r.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const g = growth.get(key) ?? { x: 1, surge: 0.01 };
      const blood = bloodOf(w.id, r.id);
      const forms = FORMS.filter((f) => f.of.includes(key) || (human && f.of.includes("*/human")));
      const grow = (g.x - 1) * 40;
      const surge = g.surge * 100;
      const years = Math.max(0, Math.log2(r.lifespan / 80)) * 1.5;
      const gifts = (worth(blood?.gift) + worth(blood?.awaken?.into) * 0.5) * 20;
      // Each first and second form past two of each to choose from is worth 1.5.
      const choice = Math.max(0, forms.filter((f) => f.stage < 3).length - 4) * 1.5;
      const total = grow + surge + years + gifts + choice;
      out.push({ key, name: human ? "Human" : r.name, grow: round(grow), surge: round(surge), years: round(years), gifts: round(gifts), choice: round(choice), total: round(total) });
    }
  return out;
}
