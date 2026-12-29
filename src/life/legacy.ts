// Kakusei Life: what a soul keeps between lives. The worlds it has opened,
// the legacy points it has earned, what it bought at the Coiled Serpent's
// stall, its karma, and the afterlife each world judges it into.
import type { Afterlife, Item, Life, Verdict, WorldId } from "./core.ts";
import type { BirthPerks } from "./engine.ts";
import { clamp } from "./core.ts";
import { rankIndex, SCALE, soulMult } from "./universe.ts";

/** Everything the soul keeps across lives. Saved on its own, next to the life. */
export interface Legacy {
  v: 1;
  /** Worlds this soul can be born into. */
  open: WorldId[];
  /** Legacy points to spend. */
  points: number;
  /** Every point ever earned. */
  earned: number;
  /** Perk id to how many times it was bought. */
  bought: Record<string, number>;
  /** The soul's karma, -100 to 100: half the last life's, plus half of what it was. */
  karma: number;
  /** Time-loop charges. */
  loops: number;
  /** Lives counted so far. */
  lives: number;
  /** Ids of the lives already counted, newest last (so a life is never paid twice). */
  settled: string[];
  /** The last few judgments. */
  verdicts: { name: string; world: WorldId; verdict: Verdict; points: number }[];
  /** A piece of gear kept for the next life. */
  heirloom?: Item;
  /** A boon chosen in a heaven, used at the next birth. */
  boon?: string;
  /** Unmade worlds, and how many lives until each grows back. */
  unmade?: Partial<Record<WorldId, number>>;
  /** How many worlds this soul has ever unmade. */
  ash?: number;
  /** Feats the soul has earned, and the life (counted from 1) it first earned each in. */
  feats?: Record<string, number>;
  /** Every ability id the soul has ever held: its collection. */
  found?: string[];
  /** Last Embers held, up to 3 (since 0.31): each life carries one, and a life that burns it uses it up. */
  embers?: number;
  /** The crest frame shown on the sheet (since 0.31): one of the Lacquer Crests bought, or none. */
  crest?: string;
  /** Every thread (a scene of 0.32) the soul has met, by id, in any life. */
  threads?: string[];
  /** Since 0.37: every world this soul has unmade since it was last crowned (realms.ts); all of them crowns it. */
  unmadeEver?: WorldId[];
  /** Since 0.37: how many times this soul has become the God of All Worlds. */
  crowned?: number;
  /** Since 0.38: everyone of the cast of forty this soul has crossed paths with, in any life (cast40.ts ids). */
  castMet?: string[];
}

export const SETTLED_KEPT = 50;
/** How many lives an unmade world stays closed before it grows back. */
export const REGROW_LIVES = 3;
export const VERDICTS_KEPT = 20;

export const emptyLegacy = (): Legacy => ({ v: 1, open: [], points: 0, earned: 0, bought: {}, karma: 0, loops: 0, lives: 0, settled: [], verdicts: [] });

/** Makes any saved legacy safe to use. */
export function fixLegacy(x: unknown, known: WorldId[]): Legacy {
  const l = (x && typeof x === "object" ? x : {}) as Partial<Legacy>;
  const num = (n: unknown, lo: number, hi: number) => (typeof n === "number" && Number.isFinite(n) ? clamp(n, lo, hi) : 0);
  return {
    v: 1,
    open: Array.isArray(l.open) ? [...new Set(l.open.filter((w): w is WorldId => known.includes(w as WorldId)))] : [],
    points: Math.floor(num(l.points, 0, 1e6)),
    earned: Math.floor(num(l.earned, 0, 1e7)),
    bought: l.bought && typeof l.bought === "object" ? Object.fromEntries(Object.entries(l.bought).filter(([k, v]) => PERKS.some((p) => p.id === k) && typeof v === "number").map(([k, v]) => [k, clamp(Math.floor(v as number), 0, perk(k)!.max)])) : {},
    karma: num(l.karma, -100, 100),
    loops: Math.floor(num(l.loops, 0, 3)),
    lives: Math.floor(num(l.lives, 0, 1e6)),
    settled: Array.isArray(l.settled) ? l.settled.filter((s) => typeof s === "string").slice(-SETTLED_KEPT) : [],
    verdicts: Array.isArray(l.verdicts) ? l.verdicts.slice(-VERDICTS_KEPT) : [],
    ...(l.heirloom && typeof l.heirloom === "object" ? { heirloom: l.heirloom } : {}),
    ...(typeof l.boon === "string" && BOONS.some((b) => b.id === l.boon) ? { boon: l.boon } : {}),
    ...(l.unmade && typeof l.unmade === "object"
      ? { unmade: Object.fromEntries(Object.entries(l.unmade).filter(([w, n]) => known.includes(w as WorldId) && typeof n === "number" && n > 0).map(([w, n]) => [w, clamp(Math.floor(n as number), 1, REGROW_LIVES)])) }
      : {}),
    ...(num(l.ash, 0, 1000) > 0 ? { ash: Math.floor(num(l.ash, 0, 1000)) } : {}),
    ...(l.feats && typeof l.feats === "object"
      ? { feats: Object.fromEntries(Object.entries(l.feats).filter(([k, v]) => typeof k === "string" && k.length < 40 && typeof v === "number").map(([k, v]) => [k, Math.floor(num(v, 1, 1e6))])) }
      : {}),
    ...(Array.isArray(l.found) ? { found: [...new Set(l.found.filter((x): x is string => typeof x === "string" && x.length < 60))].slice(0, 5000) } : {}),
    ...(Array.isArray(l.threads) ? { threads: [...new Set(l.threads.filter((x): x is string => typeof x === "string" && x.length < 60))].slice(0, 5000) } : {}),
    ...(num(l.embers, 0, EMBERS_MAX) > 0 ? { embers: Math.floor(num(l.embers, 0, EMBERS_MAX)) } : {}),
    ...(typeof l.crest === "string" && CRESTS.some((c) => c.id === l.crest) ? { crest: l.crest } : {}),
    ...(Array.isArray(l.unmadeEver) && l.unmadeEver.some((w) => known.includes(w as WorldId)) ? { unmadeEver: [...new Set(l.unmadeEver.filter((w): w is WorldId => known.includes(w as WorldId)))] } : {}),
    ...(num(l.crowned, 0, 1000) > 0 ? { crowned: Math.floor(num(l.crowned, 0, 1000)) } : {}),
    ...(Array.isArray(l.castMet) && l.castMet.length ? { castMet: [...new Set(l.castMet.filter((x): x is string => typeof x === "string" && /^[a-z]+(-[a-z]+)?$/.test(x)))].slice(0, 1000) } : {}),
  };
}

/** Worlds the soul can be born into now: open, and not lying unmade. */
export const bornInto = (g: Legacy) => g.open.filter((w) => !(g.unmade?.[w] ?? 0));

// ------------------------------------------------------------------ the map

export type NodeId = WorldId | "plain" | "crossroads" | "olympus" | "asgard" | "duat";
export interface MapNode {
  id: NodeId;
  x: number;
  y: number;
  kind: "world" | "plain" | "hub" | "realm";
}
export const MAP_W = 100;
export const MAP_H = 76;
export const MAP_NODES: MapNode[] = [
  { id: "valleys", x: 22, y: 18, kind: "world" },
  { id: "lantern", x: 34, y: 6, kind: "world" },
  { id: "tenka", x: 52, y: 4, kind: "world" },
  { id: "grey", x: 70, y: 6, kind: "world" },
  { id: "sands", x: 84, y: 18, kind: "world" },
  { id: "grimoire", x: 86, y: 38, kind: "world" },
  { id: "wilds", x: 72, y: 54, kind: "world" },
  { id: "heroes", x: 52, y: 58, kind: "world" },
  { id: "capital", x: 34, y: 54, kind: "world" },
  { id: "shore", x: 20, y: 40, kind: "world" },
  { id: "plain", x: 5, y: 29, kind: "plain" },
  { id: "crossroads", x: 52, y: 30, kind: "hub" },
  { id: "olympus", x: 34, y: 72, kind: "realm" },
  { id: "asgard", x: 52, y: 72, kind: "realm" },
  { id: "duat", x: 70, y: 72, kind: "realm" },
];

/** A road between two worlds, opened by a deed done in either. */
export interface Road {
  a: WorldId;
  b: WorldId;
  deed: string;
  test: (l: Life) => boolean;
}

const uni = (l: Life) => rankIndex(l.best.universal ?? 0);
const mastered = (l: Life) => l.techs.filter((t) => t.mastery >= 100).length;

export const ROADS: Road[] = [
  { a: "valleys", b: "lantern", deed: "Reach rank C on the one ladder", test: (l) => uni(l) >= 3 },
  { a: "lantern", b: "tenka", deed: "Win 15 fights", test: (l) => l.wins >= 15 },
  { a: "tenka", b: "grey", deed: "Reach tier 6 in your world", test: (l) => l.best.tier >= 6 },
  { a: "grey", b: "sands", deed: "Live to 60", test: (l) => l.age >= 60 },
  { a: "sands", b: "grimoire", deed: "Read 3 books to the end", test: (l) => (l.flags.booksRead ?? 0) >= 3 },
  { a: "grimoire", b: "wilds", deed: "Find a hidden book", test: (l) => l.found.length >= 1 },
  { a: "wilds", b: "heroes", deed: "Reach rank B on the one ladder", test: (l) => uni(l) >= 4 },
  { a: "heroes", b: "capital", deed: "Live a good life: karma +30 or more", test: (l) => (l.karma ?? 0) >= 30 },
  { a: "capital", b: "shore", deed: "Live a dark life: karma −30 or less", test: (l) => (l.karma ?? 0) <= -30 },
  { a: "shore", b: "valleys", deed: "Come back from the brink of death 3 times", test: (l) => (l.flags.brinks ?? 0) >= 3 },
  { a: "tenka", b: "heroes", deed: "Beat a champion's echo at the Crossroads", test: (l) => (l.flags.echoes ?? 0) >= 1 },
  { a: "valleys", b: "capital", deed: "Master 5 techniques", test: (l) => mastered(l) >= 5 },
];

/** The roads out of a world, and whether each is open. */
export const roadsFrom = (w: WorldId) => ROADS.filter((r) => r.a === w || r.b === w).map((r) => ({ ...r, to: r.a === w ? r.b : r.a }));

/** Worlds this life has opened that the soul hadn't. */
export function opened(l: Life, open: WorldId[]): WorldId[] {
  const out = new Set<WorldId>();
  const have = new Set(open);
  const here = [l.world, ...(l.crossed ?? [])];
  for (const w of here) if (!have.has(w)) out.add(w);
  for (const r of roadsFrom(l.world)) if (!have.has(r.to) && r.test(l)) out.add(r.to);
  return [...out];
}

// ------------------------------------------------------------------ the shop

export interface Perk {
  id: string;
  name: string;
  blurb: string;
  /** Cost of each level, in order. */
  cost: number[];
  max: number;
}

export const PERKS: Perk[] = [
  { id: "compass", name: "Era Compass", blurb: "Choose the year you're born in. Without it, every birth drops you into a random time.", cost: [15], max: 1 },
  { id: "lineage", name: "Lineage Thread", blurb: "Choose your origin (family, clan or station) in a normal birth.", cost: [20], max: 1 },
  { id: "vessel", name: "Wider Vessel", blurb: "Your soul carries one more skill into the next life.", cost: [25, 45, 70], max: 3 },
  { id: "kin", name: "Kin Thread", blurb: "Pass one more of your skills to each child, before you die.", cost: [15, 35], max: 2 },
  { id: "gifted", name: "Gifted Soul", blurb: "Every life is born with 10% more potential.", cost: [20, 35, 55], max: 3 },
  { id: "loop", name: "Coil of Time", blurb: "One time-loop charge: when a life ends, go back to an earlier moment of it (up to 3 charges).", cost: [25], max: 99 },
  { id: "purse", name: "Full Purse", blurb: "Start each life with 60 of the local money.", cost: [6], max: 1 },
  { id: "heirloom", name: "Heirloom", blurb: "Keep your best piece of gear for the next life (once; buy it again to keep another).", cost: [12], max: 99 },
  { id: "keen", name: "Keen Birth", blurb: "Every life is born with one keen sense.", cost: [10], max: 1 },
  { id: "clean", name: "Clean Slate", blurb: "Your soul's karma goes back to zero.", cost: [15], max: 99 },
  { id: "turning", name: "Turning Thread", blurb: "One more free re-spin at every birth (up to three more).", cost: [10, 20, 35], max: 3 },
  // Since 0.31: what a store would sell, here for legacy points earned by living. No money, no daily rewards, no draws.
  { id: "people", name: "People's Thread", blurb: "Choose your people in a normal birth: any people the world is home to, its folk races included.", cost: [25], max: 1 },
  { id: "bundle", name: "Wanderer's Bundle", blurb: "Every life starts with a traveller's staff, a road coat and a knotted charm (common gear).", cost: [8], max: 1 },
  { id: "ember", name: "Last Ember", blurb: "Each life carries one ember: the first time you'd die (not of old age), it flares and leaves you at 1 health. A life that burns it uses it up. Hold up to 3.", cost: [20], max: 99 },
  { id: "crest", name: "Lacquer Crests", blurb: "A frame for your sheet's crest: each buy opens the next one. Looks only.", cost: [5, 5, 5, 5], max: 4 },
];

/** Since 0.31: the most Last Embers a soul can hold. */
export const EMBERS_MAX = 3;
/** Since 0.31: the crest frames, opened one by one by Lacquer Crests. */
export const CRESTS = [
  { id: "vermilion", name: "Vermilion lacquer", jp: "朱" },
  { id: "gold", name: "Gold leaf", jp: "金" },
  { id: "black", name: "Black lacquer", jp: "漆" },
  { id: "pearl", name: "Mother-of-pearl", jp: "螺" },
] as const;
/** The crest frames this soul has opened. */
export const crestsOpen = (g: Legacy) => CRESTS.slice(0, owns(g, "crest"));
export const perk = (id: string) => PERKS.find((p) => p.id === id);
export const owns = (g: Legacy, id: string) => g.bought[id] ?? 0;

/** What the next level costs, or a reason it can't be bought. */
export function priceOf(g: Legacy, id: string): number | string {
  const p = perk(id);
  if (!p) return "Unknown";
  const n = owns(g, id);
  if (id === "loop") return g.loops >= 3 ? "You hold 3 charges" : p.cost[0];
  if (id === "clean") return g.karma === 0 ? "Your karma is already 0" : p.cost[0];
  if (id === "heirloom") return g.heirloom ? "You're already keeping one" : p.cost[0];
  if (id === "ember") return (g.embers ?? 0) >= EMBERS_MAX ? `You hold ${EMBERS_MAX} embers` : p.cost[0];
  if (n >= p.max) return "Bought";
  return p.cost[Math.min(n, p.cost.length - 1)];
}

/** Buys a perk. The heirloom needs the life it comes from. */
export function buy(g: Legacy, id: string, life?: Life | null): Legacy | string {
  const price = priceOf(g, id);
  if (typeof price === "string") return price;
  if (g.points < price) return `Needs ${price} legacy points`;
  const next: Legacy = { ...g, points: g.points - price, bought: { ...g.bought } };
  if (id === "loop") next.loops = g.loops + 1;
  else if (id === "ember") next.embers = (g.embers ?? 0) + 1;
  else if (id === "clean") next.karma = 0;
  else if (id === "heirloom") {
    const best = [...(life?.gear ?? [])].sort((a, b) => b.power - a.power)[0];
    if (!best) return "You have no gear to keep";
    next.heirloom = structuredClone(best);
  } else next.bought[id] = owns(g, id) + 1;
  return next;
}

/** What the legacy gives the next birth. */
export function perksOf(g: Legacy): BirthPerks {
  return {
    gifted: owns(g, "gifted"),
    purse: owns(g, "purse") > 0,
    keen: owns(g, "keen") > 0,
    vessel: owns(g, "vessel"),
    kin: owns(g, "kin"),
    ...(owns(g, "bundle") > 0 ? { bundle: true } : {}),
    ...((g.embers ?? 0) > 0 ? { ember: true } : {}),
    ...(g.heirloom ? { heirloom: g.heirloom } : {}),
    ...(g.boon ? { boon: g.boon } : {}),
    ...(g.ash ? { ash: g.ash } : {}),
    ...(g.unmadeEver?.length ? { unmadeEver: g.unmadeEver } : {}),
    ...(g.crowned ? { crowned: g.crowned } : {}),
  };
}

/** A birth uses up the heirloom and the boon. */
export function afterBirth(g: Legacy): Legacy {
  const { heirloom: _h, boon: _b, ...rest } = g;
  return rest;
}

/** Can this soul choose its birth year, or its origin? */
export const canChooseYear = (g: Legacy) => owns(g, "compass") > 0 || g.boon === "choose";
export const canChooseOrigin = (g: Legacy) => owns(g, "lineage") > 0 || g.boon === "choose";
/** Since 0.31: People's Thread, or the heavens' choice. */
export const canChoosePeople = (g: Legacy) => owns(g, "people") > 0 || g.boon === "choose";

// ------------------------------------------------------------------ judgment

export interface WorldAfter {
  judge: string;
  rise: string;
  fall: string;
  back: string;
  /** What falling there is like. */
  fallBlurb: string;
  riseBlurb: string;
}

export const AFTERLIVES: Record<WorldId, WorldAfter> = {
  valleys: { judge: "the Ferryman of the Mist", rise: "the Quiet Peaks", fall: "the Ash Hollows", back: "the Valley of Echoes", fallBlurb: "Grey valleys where every wrong you did echoes back at you.", riseBlurb: "Still mountains above the clouds, where old masters drink tea." },
  shore: { judge: "the Scale-Keeper", rise: "the Lantern Shallows", fall: "the Undertow", back: "the Grey Tide", fallBlurb: "A cold current that drags souls down and won't let go.", riseBlurb: "Warm shallows lit by lanterns, where the drowned are at peace." },
  sands: { judge: "the Sphinx of Glass", rise: "the Oasis of Stars", fall: "the Burning Erg", back: "the Turning Dune", fallBlurb: "Endless dunes under a sun that never sets.", riseBlurb: "A pool under a sky so clear you can drink the stars." },
  tenka: { judge: "the Weigher of Ki", rise: "the Cloud Orchards", fall: "the Ironroot Pits", back: "the Wheel Road", fallBlurb: "Pits where iron roots twist around the wicked and squeeze.", riseBlurb: "Orchards on the clouds where fighters train forever without tiring." },
  grey: { judge: "the Pale Waiter", rise: "the Lit Café at the End", fall: "the Hunger Below", back: "the Grey Stair", fallBlurb: "A dark under the city where the hunger never stops.", riseBlurb: "A small café with warm lights, where no one is hungry again." },
  lantern: { judge: "the Lantern-Keeper", rise: "the Dawn Fields", fall: "the Night Without Lamps", back: "the Morning Road", fallBlurb: "A night with no lamps and something breathing in it.", riseBlurb: "Fields where it is always the first minute of dawn." },
  capital: { judge: "the Curse-Reader", rise: "the Shrine Above the Clouds", fall: "the Pit of Grudges", back: "the Hall of Ink", fallBlurb: "A pit where every grudge ever held against you takes shape.", riseBlurb: "A shrine where no curse can reach." },
  wilds: { judge: "the Old Warden of Beasts", rise: "the Last Green", fall: "the Thorn Maze", back: "the Hunter's Trail", fallBlurb: "A maze of thorns with no way out you can see.", riseBlurb: "A forest that was never cut, full of every beast you loved." },
  grimoire: { judge: "the Archivist Below", rise: "the Library of Light", fall: "the Veil's Underside", back: "the Blank Page", fallBlurb: "The far side of the veil, where torn-out pages wander.", riseBlurb: "A library where every book you wished to read is waiting." },
  heroes: { judge: "the Last Witness", rise: "the Hall of Saved Lives", fall: "the Rogues' Gallery", back: "the Waiting Room", fallBlurb: "A gallery where every villain is a portrait, and you're being painted.", riseBlurb: "A hall filled with everyone you ever saved." },
};

/** How a soul is judged. The karma of the life weighs most; the soul's old karma a little. */
export function judgeOf(l: Life, soulKarma: number): { verdict: Verdict; depth: number; score: number } {
  const score = Math.round((l.karma ?? 0) + soulKarma * 0.3);
  const verdict: Verdict = score >= 25 ? "rise" : score <= -25 ? "fall" : "return";
  // Every world judges by its own power: the stronger you were there, the higher or deeper you go.
  const depth = 1 + (l.best.tier >= 7 ? 1 : 0) + (l.best.tier >= 9 ? 1 : 0);
  return { verdict, depth, score };
}

export const TRIALS_IN_HELL = 3;

export interface TrialChoice {
  id: "endure" | "fight" | "amends";
  name: string;
  blurb: string;
}
export const TRIAL_CHOICES: TrialChoice[] = [
  { id: "endure", name: "Endure it", blurb: "Hold on with spirit and Will." },
  { id: "fight", name: "Fight the warden", blurb: "Your power against theirs." },
  { id: "amends", name: "Make amends", blurb: "Mind and charm: face who you hurt and mean it." },
];

/** Each hell has its own three trials, harder the deeper you fell. */
export const TRIAL_TEXT = [
  "The first warden blocks the way up.",
  "The second warden shows you everyone you hurt.",
  "The last warden holds the door, and it's heavy.",
];

/** Odds of passing a trial, 0.1 to 0.9. */
export function trialOdds(l: Life, choice: TrialChoice["id"], depth: number): number {
  const s = l.stats;
  const uniPower = rankIndex(l.best.universal ?? 0) / 11;
  const base =
    choice === "endure"
      ? (s.spirit / 100) * 0.5 + (l.will.iron / 100) * 0.35
      : choice === "fight"
        ? uniPower * 0.8 + (l.best.tier / 10) * 0.2
        : (s.mind / 100) * 0.4 + (s.charm / 100) * 0.4;
  return clamp(0.2 + base - (depth - 1) * 0.1 + (walkedBelow(l) ? WALKED_EDGE : 0), 0.1, 0.9);
}

export interface Boon {
  id: string;
  name: string;
  blurb: string;
}
export const BOONS: Boon[] = [
  { id: "light", name: "Carry the light", blurb: "Your next life is born Heaven-Touched." },
  { id: "double", name: "A full harvest", blurb: "Double the legacy points this life earned." },
  { id: "choose", name: "Choose your door", blurb: "Your next life picks its own world, year and origin, even without the perks." },
  { id: "family", name: "A warm house", blurb: "Your next life is born into a loving family with a little money." },
];

/** Legacy points a finished life is worth, before the judgment. */
export function lifePoints(l: Life): number {
  const rank = rankIndex(Math.max(l.best.universal ?? 0, l.best.rating * SCALE[l.world] * soulMult(l)));
  const kids = Math.min(5, l.people.filter((p) => p.role === "child").length);
  return Math.round(3 + rank * 2 + l.age / 15 + l.titles.length + kids + Math.min(10, l.flags.echoes ?? 0) + l.techs.filter((t) => t.founded).length * 2 + (l.flags.ambPts ?? 0) + (l.flags.fullLife ? 6 : 0));
}

/** Since 0.37 (realms.ts): ruled this world's underworld alive, or stood at the top of its heaven. */
export const walkedBelow = (l: Life) => (l.flags[`realm:${l.world}:under`] ?? 0) >= 3;
export const climbedAbove = (l: Life) => (l.flags[`realm:${l.world}:heaven`] ?? 0) >= 3;
/** Trials in an underworld you ruled alive: this much better odds, every one. */
export const WALKED_EDGE = 0.15;

/** Starts the afterlife: the judge's verdict, and what follows. */
export function beginAfter(l: Life, soulKarma: number): Afterlife {
  const judged = judgeOf(l, soulKarma);
  const { verdict, score } = judged;
  // Since 0.37 a heaven you climbed alive takes you in one level higher.
  const depth = verdict === "rise" && climbedAbove(l) ? judged.depth + 1 : judged.depth;
  const a = AFTERLIVES[l.world];
  const notes = [
    `${cap(a.judge)} weighed your life: karma ${fmtKarma(l.karma ?? 0)}, and your soul's old karma ${fmtKarma(soulKarma)} (score ${score}).`,
    verdict === "rise"
      ? `You rose to ${a.rise}${depth > 1 ? `, higher than most (level ${depth})` : ""}. ${a.riseBlurb}${climbedAbove(l) ? " You'd climbed it alive, and its keeper knew you: one level higher." : ""}`
      : verdict === "fall"
        ? `You fell to ${a.fall}${depth > 1 ? `, deeper than most (level ${depth})` : ""}. ${a.fallBlurb} Climb out through ${TRIALS_IN_HELL} trials.${walkedBelow(l) ? ` You walked it alive and ruled it: you know the way out (+${Math.round(WALKED_EDGE * 100)}% on every trial).` : ""}`
        : `You were sent back along ${a.back}, neither raised nor punished.`,
  ];
  return { verdict, depth, step: 0, passed: 0, done: verdict === "return", notes };
}

/** One trial in a hell. The roll comes from the caller so it stays seeded. */
export function takeTrial(l: Life, choice: TrialChoice["id"], roll: number): Afterlife | null {
  const a = l.after;
  if (!a || a.verdict !== "fall" || a.done) return null;
  const odds = trialOdds(l, choice, a.depth);
  const ok = roll < odds;
  const c = TRIAL_CHOICES.find((x) => x.id === choice)!;
  const step = a.step + 1;
  const passed = a.passed + (ok ? 1 : 0);
  const notes = [...a.notes, `${TRIAL_TEXT[a.step] ?? "Another warden waits."} You chose to ${c.name.toLowerCase()}: ${ok ? "you passed" : "you failed"} (${Math.round(odds * 100)}% odds).`];
  const done = step >= TRIALS_IN_HELL;
  if (done)
    notes.push(
      passed >= 2
        ? "You climbed out of the hell. Your soul came out harder: Hell-Forged."
        : passed === 1
          ? "You dragged yourself out, with nothing to show for it."
          : "You crawled out, but the hell kept something of yours: one skill your soul would have carried.",
    );
  return { ...a, step, passed, done, notes };
}

/** Choosing a boon in a heaven. */
export function chooseBoon(l: Life, id: string): Afterlife | null {
  const a = l.after;
  const b = BOONS.find((x) => x.id === id);
  if (!a || a.verdict !== "rise" || a.done || !b) return null;
  return { ...a, boon: id, done: true, notes: [...a.notes, `You chose a boon: ${b.name}. ${b.blurb}`] };
}

/** Points earned for a finished life, after the judgment. */
export function pointsFor(l: Life): number {
  const base = lifePoints(l);
  const a = l.after;
  if (!a) return base;
  const mult = a.verdict === "rise" ? 1.5 * (a.boon === "double" ? 2 : 1) : a.verdict === "fall" ? 0.75 : 1;
  return Math.round(base * mult + (a.verdict === "fall" ? a.passed * 2 : 0) + (a.depth - 1) * 3);
}

/** Folds a finished, judged life into the legacy. Counted once per life. */
export function settleLife(g: Legacy, l: Life): Legacy {
  if (l.alive || !l.after?.done || g.settled.includes(l.id)) return g;
  const pts = pointsFor(l);
  const open = [...new Set([...g.open, ...opened(l, g.open)])];
  return {
    ...g,
    open,
    points: g.points + pts,
    earned: g.earned + pts,
    karma: clamp(Math.round(g.karma * 0.5 + (l.karma ?? 0) * 0.5), -100, 100),
    lives: g.lives + 1,
    settled: [...g.settled, l.id].slice(-SETTLED_KEPT),
    verdicts: [...g.verdicts, { name: `${l.name} ${l.family}`.trim(), world: l.world, verdict: l.after.verdict, points: pts }].slice(-VERDICTS_KEPT),
    ...(l.after.verdict === "rise" && l.after.boon && l.after.boon !== "double" ? { boon: l.after.boon } : {}),
    // Since 0.37 the God of All Worlds makes every world again: nothing lies unmade, and the count starts over.
    unmade: l.flags.allGod ? {} : settleUnmade(g.unmade, l),
    ...everAfter(g, l),
    ...(g.ash || unmadeIn(l) ? { ash: (g.ash ?? 0) + unmadeIn(l) } : {}),
    // A life that burnt its Last Ember used one up (since 0.31).
    ...(l.flags.emberBurnt && g.embers ? { embers: g.embers - 1 } : {}),
  };
}

export const fmtKarma = (k: number) => (k > 0 ? `+${Math.round(k)}` : `${Math.round(k)}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ------------------------------------------------------------------ unmade worlds

/** Folds this life's unmaking into the soul's record: newly unmade worlds close, older ones count down to growing back. */
export function settleUnmade(prev: Record<string, number> | undefined, l: Life): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [w, n] of Object.entries(prev ?? {})) if (n > 1) out[w] = n - 1;
  for (const k of Object.keys(l.flags)) if (k.startsWith("unmade:")) out[k.slice(7)] = REGROW_LIVES;
  return out;
}

/** Since 0.37: the soul's record of worlds unmade, and its crowns, after this life. */
export function everAfter(g: Legacy, l: Life): Pick<Legacy, "unmadeEver" | "crowned"> {
  if (l.flags.allGod) return { unmadeEver: [], crowned: (g.crowned ?? 0) + 1 };
  const now = Object.keys(l.flags)
    .filter((k) => k.startsWith("unmade:"))
    .map((k) => k.slice(7) as WorldId);
  const ever = [...new Set([...(g.unmadeEver ?? []), ...now])];
  return { ...(ever.length ? { unmadeEver: ever } : {}), ...(g.crowned ? { crowned: g.crowned } : {}) };
}

/** How many worlds this life unmade. */
export const unmadeIn = (l: Life) => Object.keys(l.flags).filter((k) => k.startsWith("unmade:")).length;
