// Kakusei Life: the spin. Every new life spins for its start: when it's born,
// its family, its people, its family name, a birth gift, its element
// affinities, and since 0.26 its talent (a training multiplier), an inborn art
// of its world and its soul's affinity. A few re-spins are free with every birth (more with the Turning
// Thread, bought with legacy points earned in play). Nobody can pay for a
// spin. In admin mode (the owner's password) every slot can be picked instead.
import type { WorldId } from "./core.ts";
import { originsFor, world } from "./engine.ts";
import { houseFor } from "./names.ts";
import { raceExists } from "./races.ts";
import { ABILITIES, BIRTH_ODDS, abilityDef, rarityIndex, type AbilityDef } from "./skills.ts";
import { rollElements, seedOf, type Affinities } from "./elements.ts";
import { artsOf } from "./arts.ts";

/** What a spin settled: everything a birth needs from it. */
export interface Spun {
  year: number;
  origin: string;
  race: string;
  family: string;
  /** A birth gift (ability id), or "" for none. */
  gift: string;
  elements: Affinities;
  /** Talent: training multiplied by this, in percent (100 is ×1). Since 0.26. */
  talent?: number;
  /** An inborn art of the world (ability id), or "" for none. Since 0.26. */
  art?: string;
  /** The soul's affinity, 8 to 72. Since 0.26. */
  soul?: number;
}

export type Slot = "year" | "origin" | "race" | "family" | "gift" | "elements" | "talent" | "art" | "soul";
export const SLOTS: { id: Slot; label: string; jp: string }[] = [
  { id: "year", label: "Born in", jp: "時" },
  { id: "origin", label: "Family", jp: "家" },
  { id: "race", label: "People", jp: "族" },
  { id: "family", label: "Family name", jp: "姓" },
  { id: "gift", label: "Birth gift", jp: "賜" },
  { id: "elements", label: "Elements", jp: "素" },
  { id: "talent", label: "Talent", jp: "才" },
  { id: "art", label: "Inborn art", jp: "技" },
  { id: "soul", label: "Soul affinity", jp: "魂" },
];

/** Talents a spin can land on: training is multiplied by `pct`/100. Most people are steady. */
export const TALENTS = [
  { pct: 80, name: "Slow learner", weight: 14 },
  { pct: 100, name: "Steady", weight: 38 },
  { pct: 125, name: "Quick", weight: 26 },
  { pct: 150, name: "Gifted", weight: 13 },
  { pct: 200, name: "Rare talent", weight: 7 },
  { pct: 300, name: "Once in an age", weight: 2 },
] as const;
export const talentName = (pct: number) => [...TALENTS].reverse().find((t) => pct >= t.pct)?.name ?? TALENTS[0].name;
/** How often a spin lands on an inborn art at all, and on each rarity of one. */
export const ART_ODDS = 0.3;
const ART_WEIGHT: Record<string, number> = { rare: 6, epic: 3, legendary: 1 };
export const SOUL_RANGE = [8, 72] as const;

/** Free re-spins with every birth. */
export const FREE_SPINS = 3;
/** Re-spins for a birth: the free ones and one per Turning Thread bought. */
export const spinsFor = (bought: Record<string, number>) => FREE_SPINS + (bought.turning ?? 0);

function dice(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let r = Math.imul(s ^ (s >>> 15), s | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
function weighted<T extends { weight: number }>(r: () => number, items: T[]): T {
  const total = items.reduce((s, x) => s + x.weight, 0);
  let n = r() * total;
  for (const x of items) {
    n -= x.weight;
    if (n <= 0) return x;
  }
  return items[items.length - 1];
}

/** Birth gifts a spin can land on in this world: any people can have them. */
export function giftPool(worldId: WorldId): AbilityDef[] {
  return ABILITIES.filter((d) => d.from.includes("birth") && d.kind !== "race" && !d.races && (!d.worlds || d.worlds.includes(worldId)) && d.id !== "calamity-core");
}

function spinYear(r: () => number, fixed?: number) {
  return fixed ?? Math.floor(r() * 1001);
}
function spinOrigin(worldId: WorldId, year: number, r: () => number) {
  return weighted(r, originsFor(world(worldId), year)).id;
}
function spinRace(worldId: WorldId, origin: string, r: () => number) {
  const w = world(worldId);
  const fixed = w.origins.find((o) => o.id === origin)?.race;
  if (fixed) return fixed;
  const a = weighted(r, w.races).id;
  // Now and then a spin lands on a hybrid of two of the world's peoples.
  if (w.races.length > 1 && r() < 0.04) {
    const b = weighted(r, w.races.filter((x) => x.id !== a)).id;
    if (raceExists(worldId, `${a}+${b}`)) return `${a}+${b}`;
  }
  return a;
}
function spinFamily(worldId: WorldId, r: () => number) {
  const w = world(worldId);
  return houseFor(worldId, r()) ?? w.names.family[Math.floor(r() * w.names.family.length)];
}
function spinGift(worldId: WorldId, r: () => number) {
  const pool = giftPool(worldId);
  const total = BIRTH_ODDS.reduce((s, x) => s + x[1], 0);
  let n = r() * total;
  let want = BIRTH_ODDS[0][0];
  for (const [rar, w] of BIRTH_ODDS) {
    n -= w;
    if (n <= 0) {
      want = rar;
      break;
    }
  }
  for (let i = rarityIndex(want); i >= 0; i--) {
    const at = pool.filter((d) => rarityIndex(d.rarity) === i);
    if (at.length) return at[Math.floor(r() * at.length)].id;
  }
  return "";
}

function spinTalent(r: () => number) {
  return weighted(r, [...TALENTS]).pct;
}
function spinArt(worldId: WorldId, r: () => number) {
  if (r() >= ART_ODDS) return "";
  const pool = artsOf(worldId).map((a) => ({ id: a.id, weight: ART_WEIGHT[a.rarity] ?? 1 }));
  return pool.length ? weighted(r, pool).id : "";
}
function spinSoul(r: () => number) {
  return Math.round(SOUL_RANGE[0] + r() * (SOUL_RANGE[1] - SOUL_RANGE[0]));
}

/** The first spin of every slot. `year` is fixed when the soul can choose its year. */
export function spinAll(worldId: WorldId, seed: number, year?: number): Spun {
  const r = (slot: Slot) => dice(seedOf(`${seed}:${slot}`));
  const y = spinYear(r("year"), year);
  const origin = spinOrigin(worldId, y, r("origin"));
  return {
    year: y,
    origin,
    race: spinRace(worldId, origin, r("race")),
    family: spinFamily(worldId, r("family")),
    gift: spinGift(worldId, r("gift")),
    elements: rollElements(seedOf(`${seed}:elements`)),
    talent: spinTalent(r("talent")),
    art: spinArt(worldId, r("art")),
    soul: spinSoul(r("soul")),
  };
}

/**
 * Spins one slot again. A new year can rule out the family, and a family can
 * fix the people: those follow along so the start always makes sense.
 */
export function spinSlot(worldId: WorldId, cur: Spun, slot: Slot, seed: number): Spun {
  const r = dice(seedOf(`${seed}:${slot}:again`));
  const next = { ...cur };
  if (slot === "year") next.year = spinYear(r);
  if (slot === "origin") next.origin = spinOrigin(worldId, next.year, r);
  if (slot === "race") next.race = spinRace(worldId, next.origin, r);
  if (slot === "family") next.family = spinFamily(worldId, r);
  if (slot === "gift") next.gift = spinGift(worldId, r);
  if (slot === "elements") next.elements = rollElements(seedOf(`${seed}:elements:again`));
  if (slot === "talent") next.talent = spinTalent(r);
  if (slot === "art") next.art = spinArt(worldId, r);
  if (slot === "soul") next.soul = spinSoul(r);
  return settle(worldId, next, r);
}

/** Keeps a spin consistent: a family the year allows, and the people a family fixes. */
export function settle(worldId: WorldId, s: Spun, r: () => number = dice(seedOf(JSON.stringify(s)))): Spun {
  const w = world(worldId);
  const allowed = originsFor(w, s.year);
  const out = { ...s };
  if (!allowed.some((o) => o.id === out.origin)) out.origin = weighted(r, allowed).id;
  const fixed = w.origins.find((o) => o.id === out.origin)?.race;
  if (fixed) out.race = fixed;
  else if (!raceExists(worldId, out.race)) out.race = w.races[0].id;
  if (out.gift && !abilityDef(out.gift)) out.gift = "";
  out.talent = Math.max(50, Math.min(300, Math.round(out.talent ?? 100)));
  if (out.art && !artsOf(worldId).some((a) => a.id === out.art)) out.art = "";
  out.art ??= "";
  if (out.soul !== undefined) out.soul = Math.max(SOUL_RANGE[0], Math.min(SOUL_RANGE[1], Math.round(out.soul)));
  return out;
}

/** The people the family fixes, if it does: the People slot can't move then. */
export const fixedRace = (worldId: WorldId, origin: string) => world(worldId).origins.find((o) => o.id === origin)?.race;
