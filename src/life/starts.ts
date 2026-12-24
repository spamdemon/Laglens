// Kakusei Life: other ways to begin. Brought over from the Plain World, a
// world like ours with no power in it, after dying there; or, in admin mode
// only, a god-mode start where you choose your people, origin and abilities.
import type { Ctx, Rarity } from "./core.ts";
import { clamp, step } from "./core.ts";
import { ABILITIES, abilityDef, raceOk, rarityIndex, type AbilityDef } from "./skills.ts";
import { gainAb } from "./systems.ts";
import { karma } from "./karma.ts";

/** Who you were in the Plain World. */
export interface PlainLife {
  id: string;
  name: string;
  blurb: string;
  /** What it gives the new life, in words. */
  gives: string;
  apply: (c: Ctx) => void;
}

export const PLAIN_LIVES: PlainLife[] = [
  { id: "student", name: "A tired student", blurb: "Exams, a part-time job and never enough sleep.", gives: "+8 mind", apply: (c) => c.add("mind", 8) },
  { id: "nurse", name: "A night-shift nurse", blurb: "You held a lot of hands at three in the morning.", gives: "+5 charm, Field Medic", apply: (c) => (c.add("charm", 5), gainAb(c, "field-medic", undefined, 2, true)) },
  { id: "boxer", name: "An amateur boxer", blurb: "Three fights a year and a warehouse job between them.", gives: "+8 body", apply: (c) => c.add("body", 8) },
  { id: "programmer", name: "A programmer", blurb: "You fixed other people's mistakes for a living.", gives: "+5 mind, +4 control", apply: (c) => (c.add("mind", 5), c.add("control", 4)) },
  { id: "artist", name: "A street artist", blurb: "Murals on every wall the city forgot.", gives: "+6 charm, +3 spirit", apply: (c) => (c.add("charm", 6), c.add("spirit", 3)) },
  { id: "soldier", name: "A soldier", blurb: "Two tours, and you came home quieter.", gives: "+5 body, a harder Will", apply: (c) => (c.add("body", 5), (c.l.will.iron = clamp(c.l.will.iron + 8))) },
  { id: "teacher", name: "A schoolteacher", blurb: "Thirty children a year, and you remembered every name.", gives: "+5 mind, +4 charm", apply: (c) => (c.add("mind", 5), c.add("charm", 4)) },
  { id: "cook", name: "A line cook", blurb: "Twelve-hour shifts in a hot kitchen.", gives: "+4 body, +4 charm, a little money", apply: (c) => (c.add("body", 4), c.add("charm", 4), (c.l.money += 30)) },
];

/** How that life ended. It sets your starting karma. */
export interface PlainEnd {
  id: string;
  text: string;
  karma: number;
}
export const PLAIN_ENDS: PlainEnd[] = [
  { id: "saved", text: "You pulled a stranger out of the road and the car hit you instead.", karma: 25 },
  { id: "illness", text: "A long illness, in a hospital bed, with family around you.", karma: 10 },
  { id: "old", text: "A long, ordinary life. You died old, in your sleep.", karma: 5 },
  { id: "overwork", text: "You fell asleep at your desk and didn't wake up.", karma: 0 },
  { id: "accident", text: "A stupid fall on the stairs.", karma: 0 },
  { id: "crime", text: "You died running from something you'd done.", karma: -25 },
];

const GIFT_RARITIES: Rarity[] = ["epic", "legendary"];
const giftable = (d: AbilityDef) =>
  (d.kind === "skill" || d.kind === "trait") &&
  GIFT_RARITIES.includes(d.rarity) &&
  !d.worlds &&
  !d.races &&
  !d.soul &&
  !d.from.includes("god") &&
  d.id !== "calamity-core" &&
  d.from.some((f) => f === "birth" || f === "book" || f === "trainer" || f === "awaken" || f === "mentor");

/** The three gifts the Gate offers a soul from the Plain World, fixed by the seed. */
export function gateGifts(seed: number): string[] {
  const pool = ABILITIES.filter(giftable).map((d) => d.id);
  const out: string[] = [];
  let s = seed >>> 0;
  while (out.length < 3 && pool.length) {
    const [ns, r] = step(s);
    s = ns;
    out.push(pool.splice(Math.floor(r * pool.length), 1)[0]);
  }
  return out;
}

export interface Isekai {
  was: string;
  end: string;
  gift: string;
  /** The seed the gate's three gifts were drawn from, if not the life's own. */
  gate?: number;
}

/** Brings a Plain World soul into its new life. */
export function applyIsekai(c: Ctx, o: Isekai, seed: number) {
  const was = PLAIN_LIVES.find((p) => p.id === o.was) ?? PLAIN_LIVES[0];
  const end = PLAIN_ENDS.find((p) => p.id === o.end) ?? PLAIN_ENDS[3];
  c.l.start = "isekai";
  c.log(`Before this, you were ${was.name.toLowerCase()} in a world like ours, with no power in it. ${was.blurb} ${end.text}`, "era");
  c.log("Then a gate of light, and a voice asking what you'd take with you.", "era");
  was.apply(c);
  karma(c, end.karma);
  gainAb(c, "otherworld-memory", undefined, 1, true);
  const offered = gateGifts(o.gate ?? seed);
  const gift = offered.includes(o.gift) ? o.gift : offered[0];
  if (gift) {
    gainAb(c, gift, undefined, 2, true);
    c.log(`You came through the gate with ${abilityDef(gift)!.name}, and every memory of who you were.`, "power");
  }
}

// ------------------------------------------------------------------ custom start

export const CUSTOM_POINTS = 6;
const COST: Record<Rarity, number> = { common: 1, uncommon: 1, rare: 2, epic: 3, legendary: 5, mythic: 99, unique: 99 };
export const customCost = (id: string) => {
  const d = abilityDef(id);
  return d ? COST[d.rarity] : 99;
};

/** Abilities a custom start can choose, for this people. */
export function customPool(world: string, race: string): AbilityDef[] {
  return ABILITIES.filter(
    (d) =>
      (d.kind === "skill" || d.kind === "trait") &&
      rarityIndex(d.rarity) <= rarityIndex("legendary") &&
      !d.soul &&
      !d.from.includes("god") &&
      d.id !== "calamity-core" &&
      (!d.worlds || d.worlds.includes(world as never)) &&
      raceOk({ world: world as never, race }, d) &&
      d.from.some((f) => f === "birth" || f === "book" || f === "trainer" || f === "mentor" || f === "race"),
  );
}

/** Picks within the points, in order; the rest are dropped. */
export function customPicks(world: string, race: string, picks: string[]): string[] {
  const pool = new Set(customPool(world, race).map((d) => d.id));
  const out: string[] = [];
  let left = CUSTOM_POINTS;
  for (const id of [...new Set(picks)]) {
    const n = customCost(id);
    if (!pool.has(id) || n > left) continue;
    out.push(id);
    left -= n;
  }
  return out;
}

/** Most abilities an admin's god-mode start can pick (no points). */
export const GOD_PICKS = 12;

/** In admin mode: any abilities from the pool, up to `GOD_PICKS`, with no points. */
export function godPicks(world: string, race: string, picks: string[]): string[] {
  const pool = new Set(customPool(world, race).map((d) => d.id));
  return [...new Set(picks)].filter((id) => pool.has(id)).slice(0, GOD_PICKS);
}

export function applyCustom(c: Ctx, picks: string[], god = false) {
  c.l.start = "custom";
  const ok = god ? godPicks(c.l.world, c.l.race, picks) : customPicks(c.l.world, c.l.race, picks);
  for (const id of ok) gainAb(c, id, undefined, 1, true);
  if (ok.length) c.log(`You chose this life${god ? " in god mode" : ""}: ${ok.map((id) => abilityDef(id)!.name).join(", ")}.`, "power");
}
