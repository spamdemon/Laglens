// Kakusei Life: the spin. Every new life spins for its start: when it's born,
// its family, its people, its family name, a birth gift and its element
// affinities. A few re-spins are free with every birth (more with the Turning
// Thread, bought with legacy points earned in play). Nobody can pay for a
// spin. In admin mode (the owner's password) every slot can be picked instead.
import type { WorldId } from "./core.ts";
import { originsFor, world } from "./engine.ts";
import { houseFor } from "./names.ts";
import { raceExists } from "./races.ts";
import { ABILITIES, BIRTH_ODDS, abilityDef, rarityIndex, type AbilityDef } from "./skills.ts";
import { rollElements, seedOf, type Affinities } from "./elements.ts";

/** What a spin settled: everything a birth needs from it. */
export interface Spun {
  year: number;
  origin: string;
  race: string;
  family: string;
  /** A birth gift (ability id), or "" for none. */
  gift: string;
  elements: Affinities;
}

export type Slot = "year" | "origin" | "race" | "family" | "gift" | "elements";
export const SLOTS: { id: Slot; label: string; jp: string }[] = [
  { id: "year", label: "Born in", jp: "時" },
  { id: "origin", label: "Family", jp: "家" },
  { id: "race", label: "People", jp: "族" },
  { id: "family", label: "Family name", jp: "姓" },
  { id: "gift", label: "Birth gift", jp: "賜" },
  { id: "elements", label: "Elements", jp: "素" },
];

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
  return out;
}

/** The people the family fixes, if it does: the People slot can't move then. */
export const fixedRace = (worldId: WorldId, origin: string) => world(worldId).origins.find((o) => o.id === origin)?.race;
