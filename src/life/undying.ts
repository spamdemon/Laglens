// Kakusei Life: the roads to the Undying. Rising to the top of the one ladder
// is the long goal; past it, a life can try to stop ending. There are five
// roads, and every one has a price:
//
//   Blood   your people's deathless last evolution (deathless.ts); no more children.
//   Spirit  die with a grudge and linger as a Grudgebound, a vengeful spirit from
//           the Japanese tales of onryō, under a name of Kakusei's own; exorcists
//           hunt you and your karma sinks every year.
//   Vessel  move your soul into another body; heavy karma, the body fights you,
//           and the world's wardens come after a body-thief.
//   Hidden  hide your death outside your body, like Koschei the Deathless in the
//           old Slavic tale; you still wither, and people come looking for it.
//   Pact    a demon you beat offers a pact; ten duels tie its cord and the demon
//           holds your death, but your soul is its own when you finally fall.
//
// Or vow to live out your days: no road, a calmer life, and more legacy for it.
//
// Since 0.34: one road at a time, and every road ends in the Last Hour (終刻),
// a fight at your own strength when death comes to see if you're ready. Win
// and you cross; lose and you face it again next year. Crossing onto a new
// road lets the one you were on go. A pact's terms are yours to choose (more
// power, your death kept, or the being fighting at your side), its power tops
// out at +30%, and the power and blade terms take a tithe every year.
//
// The seal arts sit under the Hidden road and help the others: seal part of a
// foe's power in a fight, bind a beaten demon or angel into a talisman, and
// break open the old prisons in each world. Nothing here learns itself: the
// seal arts come from a seal master in one town of each world or from books in
// a library, and moving a soul from a beaten demon or the forbidden pages in a
// world's hidden library. Breaking the old taboos (taking a body, freeing what
// was sealed, a demon's pact, a hidden death) brings each world's wardens, and
// the more you break the more of them come at once. All names are Kakusei's own.
import type { ActionDef, Combat, Ctx, Foe, FightOpts, Life, LifeEvent, WorldId } from "./core.ts";
import { clamp } from "./core.ts";
import { formsOf } from "./forms.ts";
import { deathlessReady } from "./deathless.ts";
import { LADDER } from "./ascent.ts";
import { karma } from "./karma.ts";
import { teamMax, teamOf } from "./team.ts";
import { canVisit, PLACES, placeOf } from "./places.ts";
import { seedOf } from "./elements.ts";
import { universal } from "./engine.ts";
import { hasChallenge } from "./challenges.ts";
import { sealedOf } from "./sealing.ts";
import type { PactTerms } from "./core.ts";

export type RoadId = "blood" | "spirit" | "vessel" | "hidden" | "pact";

export interface RoadStep {
  label: string;
  done: (l: Life) => boolean;
}

export interface Road {
  id: RoadId;
  name: string;
  jp: string;
  blurb: string;
  /** What being undying this way does. */
  gift: string;
  price: string;
  steps: RoadStep[];
  /** Action ids (or their starts) shown on the road's card. */
  acts: string[];
}

export const roadsOf = (l: Pick<Life, "undying">): RoadId[] => (l.undying?.roads ?? []) as RoadId[];
export const onRoad = (l: Pick<Life, "undying">, r: RoadId) => roadsOf(l).includes(r);
export const isUndying = (l: Pick<Life, "undying">) => roadsOf(l).length > 0;
const beatAny = (l: Life, kind: "demon" | "angel", tier = 1) => LADDER.some((b) => b.kind === kind && b.tier >= tier && (l.flags[`beat:${b.id}`] ?? 0) > 0);
const art = (l: Life) => l.seals?.art ?? 0;
export const ghost = (l: Pick<Life, "spirit">) => !!l.spirit && !l.spirit.ended;
const grudged = (l: Life) => (l.karma ?? 0) <= -25 || (l.flags.grief ?? 0) > 0 || l.losses >= 10;

/** Soul affinity as born: most souls sit in the middle, a few hold on loosely and a few tightly. */
export const bornAffinity = (seed: number) => {
  const a = (seed % 997) / 997;
  const b = (Math.floor(seed / 997) % 991) / 991;
  return Math.round(8 + ((a + b) / 2) * 64);
};
/** Skills that touch the soul raise its affinity. */
export const SOUL_SKILL = /soul|spirit|seal|ghost|fate|wraith|rebirth|anchor|medium|grave|possess/;
export interface Affinity {
  total: number;
  born: number;
  skills: number;
  spirit: number;
  lives: number;
  grade: { name: string; jp: string };
}
export const AFF_GRADES = [
  { at: 90, name: "Heaven-touched", jp: "天" },
  { at: 70, name: "Deep", jp: "深" },
  { at: 50, name: "Clear", jp: "澄" },
  { at: 30, name: "Common", jp: "常" },
  { at: 0, name: "Thin", jp: "薄" },
];
/** How readily a soul lets go of a body, holds a seal and is heard by beings: born, then raised by soul skills, Spirit and past lives. */
export function affinity(l: Life): Affinity {
  const born = l.soulAff ?? bornAffinity(seedOf(`${l.id}:soul`));
  const skills = Math.min(25, l.abilities.filter((a) => SOUL_SKILL.test(a.id)).reduce((n, a) => n + 3 + Math.min(4, a.lv), 0));
  const spirit = Math.min(12, Math.floor(l.stats.spirit / 8));
  const lives = Math.min(10, Math.floor((l.soul?.lives ?? 0) / 2));
  const total = Math.min(100, born + skills + spirit + lives);
  return { total, born, skills, spirit, lives, grade: AFF_GRADES.find((g) => total >= g.at)! };
}
/** The undying arts are never sure: the chance of each, from soul affinity, the skill it needs and earlier tries. */
export type Attempt = "learn" | "accept" | "take" | "grow" | "hide" | "bind";
export function odds(l: Life, kind: Attempt, hard = 0): number {
  const aff = affinity(l).total;
  const tries = l.flags[`try:${kind}`] ?? 0;
  const base: Record<Attempt, number> = {
    learn: 0.1 + aff / 160 + l.stats.mind / 600 + art(l) / 500,
    accept: 0.25 + aff / 220 + l.stats.control / 350,
    take: 0.15 + aff / 150 + art(l) / 350,
    grow: 0.25 + aff / 170 + art(l) / 400,
    hide: 0.2 + aff / 180 + art(l) / 300,
    bind: 0.25 + aff / 200 + art(l) / 250,
  };
  return Math.round(Math.max(0.05, Math.min(0.92, base[kind] + tries * 0.08 - hard)) * 100) / 100;
}
export const pct = (p: number) => `${Math.round(p * 100)}%`;
/** Roll an attempt: a failure makes the next one a little likelier. */
function attempt(c: Ctx, kind: Attempt, hard = 0): boolean {
  const p = odds(c.l, kind, hard);
  if (c.rand() < p) {
    delete c.l.flags[`try:${kind}`];
    return true;
  }
  c.l.flags[`try:${kind}`] = (c.l.flags[`try:${kind}`] ?? 0) + 1;
  return false;
}

/** Dread a Grudgebound needs to become the Unending Grudge. */
export const UNENDING_AT = 90;
export const SPIRIT_NAME = "Grudgebound";
export const SPIRIT_GRADES = [
  { at: 0, name: "Wisp", jp: "燐", blurb: "A cold light where you died. Few can see you." },
  { at: 25, name: "Haunt", jp: "祟", blurb: "Lamps gutter when you pass, and people dream of you." },
  { at: 50, name: "Grudge-Lord", jp: "怨", blurb: "Whole streets empty at dusk for fear of you." },
  { at: UNENDING_AT, name: "The Unending Grudge", jp: "永", blurb: "No mortal rite can end you now: exorcists can only drive you off." },
] as const;
export const gradeOf = (dread: number) => [...SPIRIT_GRADES].reverse().find((g) => dread >= g.at)!;

/** Pact duels to tie the whole cord. */
export const KNOTS = 10;
/** The most a pact or contract adds to your power, whatever its terms (since 0.34). */
export const PACT_CAP = 0.3;
/** The Hidden road since 0.34: harder than it was (seal arts 60, Mind 50). */
export const HIDE_ART = 75;
export const HIDE_MIND = 60;

export const ROADS: Road[] = [
  {
    id: "blood",
    name: "The Blood road",
    jp: "血",
    blurb: "Every people has a last shape its oldest stories tell of. Grow into it.",
    gift: "Old age can't take you, and the years stop wearing your body down.",
    price: "Your blood no longer quickens: no more children are born to you, and body training gives 10% less. And reaching for the shape is a trial every three years that can tear you apart.",
    steps: [
      { label: "Take your people's second form", done: (l) => formsOf(l).some((f) => f.stage >= 2) },
      { label: "Live to 40", done: (l) => l.age >= 40 || onRoad(l, "blood") },
      // Since 0.40: in a world whose top is below SS, its top instead (deathless.ts).
      { label: "Stand at rank SS (2,000) on the one ladder, or at power 10 of 10 in a world whose top is below SS", done: deathlessReady },
      { label: "Take the deathless form", done: (l) => formsOf(l).some((f) => f.stage >= 3) || onRoad(l, "blood") },
      { label: "Face the Last Hour", done: (l) => onRoad(l, "blood") },
    ],
    acts: ["form:f3-", "cross:blood"],
  },
  {
    id: "spirit",
    name: "The Spirit road",
    jp: "怨",
    blurb: "A soul with a grudge can refuse the judge and linger. Grow its dread until nothing mortal can end it.",
    gift: "As the Unending Grudge, no exorcist can end you, only drive you off; you never age.",
    price: "No body: you can't work, marry or have children; karma sinks every year you linger, and exorcists hunt you.",
    steps: [
      { label: "Carry a grudge: karma −25 or worse, ten fights lost, or someone you loved gone", done: (l) => grudged(l) || !!l.flags["vow:grudge"] || !!l.spirit },
      { label: "Swear the grudge-vow", done: (l) => !!l.flags["vow:grudge"] || !!l.spirit },
      { label: "Die, and linger as a Grudgebound", done: (l) => !!l.spirit },
      { label: `Dread ${UNENDING_AT}`, done: (l) => (l.spirit?.dread ?? 0) >= UNENDING_AT || onRoad(l, "spirit") },
      { label: "Face the Last Hour: become the Unending Grudge", done: (l) => onRoad(l, "spirit") },
    ],
    acts: ["road:vow-grudge", "spirit:", "cross:spirit"],
  },
  {
    id: "vessel",
    name: "The Vessel road",
    jp: "器",
    blurb: "A body wears out. A soul that knows how to move can take another.",
    gift: "When your body grows too old, your soul slips into a new one on its own.",
    price: "Karma: −30 for a rival's body, −20 for a follower's, −5 for one you grew. A stolen body fights you for years, and every body taken brings the world's wardens closer.",
    steps: [
      { label: "Learn to move your soul: from a beaten demon of the third floor, or the forbidden pages in your world's hidden library (seal arts 50, Mind 60)", done: (l) => !!l.flags["art:vessel"] },
      { label: "Take a body", done: (l) => (l.vessel?.bodies ?? 0) >= 1 },
      { label: "Face the Last Hour", done: (l) => onRoad(l, "vessel") },
    ],
    acts: ["vessel:", "cross:vessel"],
  },
  {
    id: "hidden",
    name: "The Hidden road",
    jp: "隠",
    blurb: "Seal your death into something small and hide it far from your body. While it's safe, nothing kills you.",
    gift: "No wound, illness or blade can kill you while your hidden death is safe; each near-death shows its hiding place a little more.",
    price: "You still wither with age. You never rest easy (mood falls each year), and heroes who know the old story come looking for it: lose to one and it breaks.",
    steps: [
      { label: "Learn the seal arts from a seal master or a library's books", done: (l) => !!l.flags["seal:taught"] || !!l.hidden },
      { label: `Seal arts ${HIDE_ART} and Mind ${HIDE_MIND}`, done: (l) => (art(l) >= HIDE_ART && l.stats.mind >= HIDE_MIND) || !!l.hidden },
      { label: "Hide your death", done: (l) => !!l.hidden || onRoad(l, "hidden") },
      { label: "Face the Last Hour", done: (l) => onRoad(l, "hidden") },
    ],
    acts: ["seal:master", "seal:books", "seal:study", "hidden:", "cross:hidden"],
  },
  {
    id: "pact",
    name: "The Pact road",
    jp: "契",
    blurb: "A demon you beat on the ascent, or one sealed inside you, will offer a pact. Take it on the terms of years and tie its red cord, one knot a duel.",
    gift: `Power +7.5% to +15% (more from a demon on a higher floor), +3% a knot, never more than +${Math.round(PACT_CAP * 100)}%; with all ten knots the demon holds your death: old age can't take you and you stop withering.`,
    price: "10% less health while it holds. At your death your soul goes straight down to the hells, deeper for every four knots.",
    steps: [
      { label: "Beat a demon on the ascent (the Gods tab), or seal one inside you", done: (l) => beatAny(l, "demon") || sealedOf(l, "self").some((s) => s.tags.includes("demon")) || !!l.pact },
      { label: "Take its pact on the terms of years", done: (l) => (l.pact?.kind === "pact" && termsOf(l) === "years") || onRoad(l, "pact") },
      { label: `Win ${KNOTS} pact duels`, done: (l) => (l.pact?.kind === "pact" && l.pact.knots >= KNOTS) || onRoad(l, "pact") },
      { label: "Face the Last Hour", done: (l) => onRoad(l, "pact") },
    ],
    acts: ["pact:", "cross:pact"],
  },
];

export const DAYS = {
  name: "Live out your days",
  jp: "天寿",
  blurb: "Vow to take no road at all: grow old, and die when your time comes.",
  gift: "3 more mood every year. If old age takes you with the vow kept, karma +10 and 6 more legacy points for the life.",
};

/** Places your death can be hidden. */
export const HIDE_IN = [
  { id: "needle", name: "a needle, in an egg, in a duck, in an iron chest", safe: 70, blurb: "The way of the old Slavic story. Hard to find, if you know where to dig." },
  { id: "lake", name: "a stone at the bottom of a cold lake", safe: 55, blurb: "Quick to hide; divers have found stranger things." },
  { id: "bell", name: "a bell sealed under a mountain shrine", safe: 85, blurb: "Costs 300 to have the shrine built. Hard to reach." },
  { id: "prison", name: "the old prison you broke open", safe: 92, blurb: "Where something was sealed for a thousand years, and nobody goes. Needs a prison you opened. Since 0.34." },
] as const;
export const HIDDEN_BROKEN = "your hidden death was found and broken.";

/** Who teaches the seal arts in each world, and where to find them. */
export const SEAL_MASTERS: Record<WorldId, { name: string; place: string }> = {
  valleys: { name: "Old Ikuro, keeper of the Archive's seals", place: "ink-archive" },
  shore: { name: "Mother Ansel of the ferry shrine", place: "ferry" },
  sands: { name: "Scribe Hadil of the sealed shelves", place: "glass-library" },
  tenka: { name: "Grandmother Sora, the talisman-maker", place: "west-capital" },
  grey: { name: "Archivist Vell of the containment floor", place: "bureau" },
  lantern: { name: "Brother Kei, the Order's seal-keeper", place: "order-estate" },
  capital: { name: "Professor Tama Ishikawa", place: "school" },
  wilds: { name: "Marrow the bone-reader", place: "guild-hall" },
  grimoire: { name: "Keeper Aldous of the chained shelves", place: "royal-library" },
  heroes: { name: "Ms. Okafor, the containment teacher", place: "academy" },
};
/** How far each way of learning takes the seal arts. */
export const SEAL_CAP = { practice: 40, books: 60, master: 100 } as const;

/** The people in each world who keep its old rules, and come in numbers for those who break them. */
export const WARDENS: Record<WorldId, { name: string; jp: string }> = {
  valleys: { name: "the Seal Watch", jp: "封番" },
  shore: { name: "the Ferrymen's Watch", jp: "渡番" },
  sands: { name: "the Sun-Court Inquisitors", jp: "審官" },
  tenka: { name: "the Heaven's Ledger", jp: "天帳" },
  grey: { name: "the Quarantine Office", jp: "隔離" },
  lantern: { name: "the Night Lanterns", jp: "夜灯" },
  capital: { name: "the Rope-Keepers", jp: "縄守" },
  wilds: { name: "the Antler Wardens", jp: "角守" },
  grimoire: { name: "the Royal Inquisition", jp: "審問" },
  heroes: { name: "the Gift Registry's enforcers", jp: "登録" },
};
/** How many wardens come at once for this much taboo. */
export const wardensFor = (heat: number) => Math.min(4, 1 + Math.floor(heat / 3));
/** The yearly chance they come. */
export const wardenOdds = (heat: number) => (heat < 2 ? 0 : Math.min(0.5, 0.06 * heat));
const NUM = ["", "One", "Two", "Three", "Four"];

/** Breaking one of the old taboos: the world's wardens hear of it. */
function taboo(c: Ctx, n: number, what: string) {
  const { l } = c;
  l.flags.taboo = (l.flags.taboo ?? 0) + n;
  c.log(`${what} ${WARDENS[l.world].name.charAt(0).toUpperCase()}${WARDENS[l.world].name.slice(1)} will hear of it. (taboo ${l.flags.taboo})`, "bad");
}

/** One old prison in every world: something sealed long ago, and the guard left with it. */
export const PRISONS: { id: string; named: string; world: WorldId; name: string; jp: string; inside: string; blurb: string }[] = [
  { id: "bell-falls", named: "the Storm-Ape", world: "tenka", name: "The Bell under the Falls", jp: "鐘", inside: "a storm-ape that once ate a village's sky", blurb: "A bronze bell under a waterfall that has rung on its own for six hundred years." },
  { id: "noon-well", named: "the Walking Thirst", world: "sands", name: "The Sealed Well of Noon", jp: "井", inside: "a thirst that walks like a man", blurb: "A dry well capped with written formulas no magician can read any more." },
  { id: "drowned-lantern", named: "the Unresting Ferryman", world: "shore", name: "The Drowned Lantern", jp: "灯", inside: "a ferryman who would not stop rowing", blurb: "A lantern chained to the riverbed, still lit." },
  { id: "glass-ward", named: "the Borrowed Face", world: "grey", name: "The Glass Ward", jp: "硝", inside: "a hunger that wears borrowed faces", blurb: "A locked ward in an old hospital, its windows painted over from inside." },
  { id: "chained-page", named: "the Burning Page", world: "grimoire", name: "The Chained Page", jp: "頁", inside: "a page torn from a burned grimoire, still casting", blurb: "A single page bound in nine chains in a library's deepest vault." },
  { id: "nine-ropes", named: "the City's Fear", world: "capital", name: "The Shrine of Nine Ropes", jp: "縄", inside: "a thing made of a whole city's fear", blurb: "Nine straw ropes around an empty shrine. Every year one rots, and is replaced." },
  { id: "root-cellar", named: "the First Beast", world: "wilds", name: "The Root Cellar of the Old Hunt", jp: "根", inside: "a beast older than the first hunters", blurb: "A cellar dug among the roots of the oldest tree, barred with antler." },
  { id: "vault-zero", named: "Patient Zero", world: "heroes", name: "Vault Zero", jp: "零", inside: "the first Gift-bearer, who took other people's Gifts", blurb: "A sealed vault under the city that isn't on any map." },
  { id: "pass-stone", named: "the Lord's First Blood", world: "lantern", name: "The Lantern-Stone of the Pass", jp: "石", inside: "the first blood of a demon lord", blurb: "A stone in a mountain pass with a lantern carved into it, never allowed to go out." },
  { id: "ninth-valley", named: "the Thousand Voices", world: "valleys", name: "The Seal-Stone of the Ninth Valley", jp: "封", inside: "a storm beast with a thousand voices", blurb: "A standing stone covered in hand-seal marks, warm to the touch." },
];

// ------------------------------------------------------------------ effects the engine asks about

/** Old age can't kill you. */
export const ageless = (l: Life) => ghost(l) || onRoad(l, "blood") || onRoad(l, "pact") || onRoad(l, "hidden") || onRoad(l, "spirit");
/** The years stop wearing you down (the Hidden road still withers). */
export const keepsYouth = (l: Life) => ghost(l) || onRoad(l, "blood") || onRoad(l, "pact");
/** No more children are born to you. */
export const noChildren = (l: Life) => onRoad(l, "blood");

/** Power from a pact or a contract, and a spirit's dread. */
/** What a pact or contract adds to your power before its knots: more from a being on a higher floor. */
export const pactBase = (l: Pick<Life, "pact">) => {
  const tier = pactTier(l);
  return l.pact?.kind === "pact" ? 0.05 + 0.025 * tier : 0.02 + 0.01 * tier;
};
/** The being's floor on the ascent, or the tier it was sealed at. */
export const pactTier = (l: Pick<Life, "pact">) => LADDER.find((b) => b.id === l.pact?.with)?.tier ?? l.pact?.tier ?? 1;
/** A pact's terms; one from before 0.34 was always on the terms of years. */
export const termsOf = (l: Pick<Life, "pact">): PactTerms => l.pact?.terms ?? "years";

/** What the pact adds to your power, by its terms: years grow knot by knot, power gives twice the base at once, a blade nothing. */
export function pactPower(l: Pick<Life, "pact">): number {
  if (!l.pact) return 0;
  const t = termsOf(l);
  const add = t === "blade" ? 0 : t === "power" ? 2 * pactBase(l) : pactBase(l) + (l.pact.kind === "pact" ? 0.03 : 0.01) * l.pact.knots;
  return Math.min(PACT_CAP, add);
}

/** A pact on the blade terms: the being fights beside you in every fight that matters. */
export function pactBlade(l: Pick<Life, "pact">): { dealt: number; taken: number } | null {
  if (!l.pact || termsOf(l) !== "blade") return null;
  const t = pactTier(l);
  return l.pact.kind === "pact" ? { dealt: 0.15 + 0.03 * t, taken: 0.1 } : { dealt: 0.08, taken: 0.15 + 0.02 * t };
}

/** The name of the being you made the pact with. */
export const pactName = (l: Pick<Life, "pact">) => l.pact?.name ?? LADDER.find((b) => b.id === l.pact?.with)?.name ?? (l.pact?.kind === "contract" ? "angel" : "demon");

export function undyingMult(l: Life): number {
  let m = 1;
  if (l.pact) m *= 1 + pactPower(l);
  if (ghost(l)) m *= 0.85 + Math.min(100, l.spirit!.dread) / 250;
  return m;
}

/** A hidden death turns a killing blow aside: the hiding place shows a little more. */
export function deathDenied(c: Ctx, cause: string): boolean {
  const { l } = c;
  const h = l.hidden;
  if (!h || cause === HIDDEN_BROKEN || l.flags.letgo) return false;
  h.safe = Math.max(0, h.safe - 15);
  l.stats.health = Math.max(1, Math.min(l.stats.health, 1));
  c.log(`That should have killed you (${cause.replace(/\.$/, "")}). It didn't: your death isn't in your body. (hiding place ${h.safe}/100)`, "power");
  return true;
}

/** On the Vessel road, a body worn out by age gives way to a new one. */
export function oldAgeJump(c: Ctx): boolean {
  if (!onRoad(c.l, "vessel") || !c.l.flags["art:vessel"]) return false;
  takeBody(c, { age: c.int(18, 25), body: c.int(35, 50), karma: -15, how: "Your old body failed, and before death could take you your soul slipped into a stranger's." });
  return true;
}

/** Keeping the vow to the end: called when old age takes you. */
export function livedOutDays(c: Ctx) {
  if (!c.l.flags["vow:days"]) return;
  karma(c, 10);
  c.l.flags.fullLife = 1;
  c.log("You lived out your days, as you promised.", "good");
}

/** A pact's demon takes its due at the judgment. */
export function soulOwed(l: Life): { depth: number; note: string } | null {
  if (l.pact?.kind !== "pact") return null;
  const b = LADDER.find((x) => x.id === l.pact!.with);
  const depth = Math.min(3, 1 + Math.floor(l.pact.knots / 4));
  return { depth, note: `The ${b?.name ?? "demon"} didn't wait for the judge. Your soul was owed, and it took you down to the hells itself (level ${depth}). Climb out through the trials.` };
}

/** A seal set on a foe in the first exchange: part of its power locked away for the fight. */
export function sealFoe(c: Ctx, foe: Foe, opts: FightOpts): { mult: number; note: string } | null {
  const a = art(c.l);
  if (a < 20 || opts.spar) return null;
  const odd = (a / 220) * ((foe.tags ?? []).some((t) => t === "demon" || t === "spirit") ? 1.5 : 1);
  if (!c.chance(Math.min(0.6, odd))) return null;
  const cut = Math.round(8 + a / 10);
  c.l.seals!.art = Math.min(100, a + 0.5);
  return { mult: 1 - cut / 100, note: `You set a seal on ${foe.name}: ${cut}% of its power is locked away for this fight.` };
}

/** What the talismans you carry add to a fight. */
export function talismanFx(l: Life): Combat | null {
  const n = Math.min(6, l.seals?.talismans.length ?? 0);
  return n ? { dealt: 0.03 * n, ward: 2 * n } : null;
}

// ------------------------------------------------------------------ changes

export function becomeUndying(c: Ctx, road: RoadId, why: string) {
  const { l } = c;
  // Mortal (challenges.ts, since 0.33): the road's end stays shut.
  if (hasChallenge(l, "mortal")) {
    c.log(`${why} But you swore this life would end, and the road's last door stayed shut.`, "bad");
    return;
  }
  l.undying ??= { roads: [], since: l.age };
  if (l.undying.roads.includes(road)) return;
  l.undying.roads.push(road);
  const r = ROADS.find((x) => x.id === road)!;
  c.log(`${why} You walked ${r.name.replace(/^The/, "the")} to its end: you are one of the Undying.`, "power");
}

// ------------------------------------------------------------------ the Last Hour (since 0.34)

export const LAST_HOUR = { name: "the Last Hour", jp: "終刻" } as const;

/** A road walked to its end, waiting for its Last Hour. */
export const crossing = (l: Pick<Life, "flags">): RoadId | undefined => (["blood", "spirit", "vessel", "hidden", "pact"] as RoadId[]).find((r) => l.flags[`cross:${r}`] !== undefined);

/**
 * The end of a road (since 0.34): not the Undying yet, but the Last Hour. Death comes to see if you're ready, a
 * fight at your own strength you face from the Undying tab, once a year until you win.
 */
export function roadEnds(c: Ctx, road: RoadId, why: string) {
  const { l } = c;
  if (onRoad(l, road)) return;
  if (hasChallenge(l, "mortal")) {
    c.log(`${why} But you swore this life would end, and the road's last door stayed shut.`, "bad");
    return;
  }
  for (const r of ROADS) if (r.id !== road) delete l.flags[`cross:${r.id}`];
  l.flags[`cross:${road}`] = l.age;
  const r = ROADS.find((x) => x.id === road)!;
  const other = roadsOf(l)[0];
  c.log(
    `${why} ${r.name} is walked to its end. One thing is left: ${LAST_HOUR.name} (${LAST_HOUR.jp}), when death comes to see if you're ready. Face it from the Undying tab.${other ? ` Crossing will let ${ROADS.find((x) => x.id === other)!.name.replace(/^The/, "the")} go: one road at a time.` : ""}`,
    "power",
  );
}

/** What crossing onto a road costs you of the one you're on: one road at a time (old saves keep theirs). */
export function letGoText(l: Life, road: RoadId): string {
  const was = roadsOf(l).filter((r) => r !== road);
  const parts = was.map((r) => ROADS.find((x) => x.id === r)!.name.replace(/^The/, "the"));
  if (l.hidden && road !== "hidden" && !was.includes("hidden")) parts.push("your hidden death (it goes back into your body)");
  return parts.length ? ` Crossing lets ${parts.join(" and ")} go.` : "";
}

function letGo(c: Ctx, road: RoadId) {
  const { l } = c;
  if (l.undying) l.undying.roads = l.undying.roads.filter((r) => r === road);
  if (l.hidden && road !== "hidden") {
    delete l.hidden;
    c.log("Your hidden death went back into your body: one road at a time.");
  }
}

/** The Last Hour: at least as strong as you, up to 15% more. */
export const lastHourPower = (l: Life, roll: number) => universal(l) * (1 + 0.15 * roll);

function crossAction(c: Ctx): ActionDef[] {
  const { l } = c;
  const road = crossing(l);
  if (!road) return [];
  const r = ROADS.find((x) => x.id === road)!;
  return [
    {
      id: `cross:${road}`,
      group: "undying",
      label: `Face ${LAST_HOUR.name} (${LAST_HOUR.jp}): ${r.name.replace(/^The/, "the")}`,
      blurb: `Death comes to see if you're ready: a fight at your own strength, up to 15% more. Win and you cross: ${r.gift}${letGoText(l, road)} Lose and you face it again next year.`,
      cost: 2,
      can: () => (hasChallenge(l, "mortal") ? "You swore this life would end" : c.flag("lastHour") === c.year ? "Once a year" : true),
      run: (c) => {
        c.setFlag("lastHour", c.year);
        const foe: Foe = { name: LAST_HOUR.name, rating: lastHourPower(l, c.rand()), tags: ["spirit"], kind: "being", rose: true };
        const res = c.fight(foe, { lethal: 0.1, universal: true, title: `${LAST_HOUR.name}: ${r.name.replace(/^The/, "the")}` });
        if (!l.alive) return;
        if (!res.won) {
          l.stats.mood = clamp(l.stats.mood - 8);
          return c.log(`${LAST_HOUR.name} passed you by: not yet. It will come again next year.`, "bad");
        }
        delete l.flags[`cross:${road}`];
        letGo(c, road);
        becomeUndying(c, road, `You stood up to ${LAST_HOUR.name}, and it bowed.`);
      },
    },
  ];
}

/** Seal arts from a lesson, books or practice, never past what that way of learning can reach. */
function raiseSeal(c: Ctx, k: number, cap: number, how: string) {
  const { l } = c;
  l.seals ??= { art: 0, talismans: [], opened: [] };
  l.flags["seal:taught"] = 1;
  const before = l.seals.art;
  const g = Math.round((3 + l.stats.control / 25 + l.stats.mind / 50) * k * (0.6 + affinity(l).total / 125) * 10) / 10;
  l.seals.art = Math.max(before, Math.min(cap, Math.round((before + g) * 10) / 10));
  c.log(`${how} (seal arts +${Math.round((l.seals.art - before) * 10) / 10}, now ${Math.floor(l.seals.art)})`);
}

function takeBody(c: Ctx, o: { age: number; body: number; karma: number; how: string }) {
  const { l } = c;
  l.flags.firstBorn ??= l.birthYear;
  // The calendar keeps going: the years you lived are counted into the new body's birth year.
  l.birthYear += l.age - o.age;
  l.age = o.age;
  l.vessel = { bodies: (l.vessel?.bodies ?? 0) + 1, since: o.age };
  l.stats.body = clamp(o.body);
  l.stats.health = 100;
  l.wounds = [];
  l.conditions = l.conditions.filter((x) => x.id === "cursed");
  if (l.spirit) delete l.spirit;
  karma(c, o.karma);
  l.stats.mood = clamp(l.stats.mood - 8);
  c.log(`${o.how} You keep your mind, your skills and your techniques; the body is ${o.age} years old.`, "power");
  taboo(c, 2, "Taking a body is the oldest taboo there is.");
  // Since 0.34 the road ends at the first body (it was two), then the Last Hour.
  if (l.vessel.bodies >= 1 && l.flags["art:vessel"]) roadEnds(c, "vessel", "A body taken, and your soul still yours.");
}

/** Rising as a Grudgebound instead of facing the judge. */
export function canLinger(l: Life): true | string {
  if (l.alive) return "You're alive";
  if (l.after) return "You've been judged";
  if (l.flags.lingered) return "A soul lingers only once a life";
  if (l.pact?.kind === "pact") return "Your soul is owed to the demon of your pact";
  if (l.flags["vow:grudge"] || ((l.cause ?? "").startsWith("killed by") && (l.karma ?? 0) <= -25)) return true;
  return "Only a soul with a grudge lingers: swear the grudge-vow first, or die by violence with karma −25 or worse";
}

export function riseAsSpirit(c: Ctx) {
  const { l } = c;
  const was = l.cause;
  l.alive = true;
  l.cause = undefined;
  l.flags.lingered = 1;
  l.spirit = { since: l.age, dread: Math.round(clamp(10 + Math.max(0, -(l.karma ?? 0)) / 4)) };
  l.stats.health = 70;
  l.wounds = [];
  l.conditions = [];
  delete l.hidden;
  c.log(`You didn't go to the judge. ${was ? `${was.charAt(0).toUpperCase()}${was.slice(1)} ` : ""}Your grudge held you here, and you rose as a ${SPIRIT_NAME}: a ${gradeOf(l.spirit.dread).name}.`, "power");
}

// ------------------------------------------------------------------ the year

export function undyingYear(c: Ctx) {
  const { l } = c;
  if (ghost(l)) return spiritYear(c);
  const v = l.vessel;
  // A stolen body fights you for its first ten years.
  if (v && l.age - v.since < 10 && c.chance(Math.max(0.05, 0.3 - l.stats.control / 400 - (l.age - v.since) * 0.02))) {
    const hit = c.int(10, 22);
    l.stats.health = clamp(l.stats.health - hit);
    l.stats.mood = clamp(l.stats.mood - 6);
    c.log(`Your stolen body fought you for a while. (−${hit} health)`, "bad");
    if (l.stats.health <= 0) c.die("your stolen body rejected you.");
  }
  // The wardens come for those who break the old taboos: more of them, the more you've broken.
  const heat = l.flags.taboo ?? 0;
  if (heat >= 2 && l.alive && !l.pending && c.chance(wardenOdds(heat))) {
    const n = wardensFor(heat);
    const wd = WARDENS[l.world];
    const foe = c.foe(Math.min(10, c.tier() + (n >= 3 ? 1 : 0)), "human", n === 1 ? `a warden of ${wd.name}` : `${NUM[n].toLowerCase()} of ${wd.name} at once`);
    foe.rating *= 1 + 0.5 * (n - 1);
    c.log(`${n === 1 ? "A warden" : `${NUM[n]} wardens`} of ${wd.name} came for you over the taboos you've broken.`, "bad");
    const r = c.fight(foe, { lethal: 0.3, title: `Jumped: ${NUM[n].toLowerCase()} of ${wd.name}` });
    if (!l.alive) return;
    if (r.won) {
      l.flags.taboo = Math.max(0, heat - 2);
      l.renown += n;
      c.log(`You beat them. They'll be back, but fewer for now. (taboo ${l.flags.taboo})`, "good");
    } else {
      const fine = Math.floor(l.money * 0.3);
      l.money -= fine;
      l.flags.taboo = Math.max(0, heat - 1);
      c.log(`They beat you and took a fine of ${fine}. (taboo ${l.flags.taboo})`, "bad");
    }
  }
  // Someone looks for a hidden death.
  const h = l.hidden;
  if (l.alive && h) {
    l.stats.mood = clamp(l.stats.mood - 2);
    if (!l.pending && c.chance(0.03 + (100 - h.safe) / 400 + Math.min(0.05, l.renown / 2000))) {
      const who = c.pick(["a hero who knows the old story", "a seer who followed the thread of your death", "a thief hired by your rivals"]);
      c.log(`${who.charAt(0).toUpperCase()}${who.slice(1)} went looking for your hidden death.`, "bad");
      const r = c.fight(c.foe(Math.min(10, c.tier() + 1), "human", who), { lethal: 0, title: "The hunt for your death" });
      if (!l.alive) return;
      if (r.won) {
        h.safe = Math.min(100, h.safe + 5);
        c.log(`You stopped them. Your death is still hidden. (hiding place ${h.safe}/100)`, "good");
      } else {
        c.log("They found it, and broke it.", "death");
        c.die(HIDDEN_BROKEN);
        return;
      }
    }
  }
  if (l.alive && l.pact?.kind === "contract") karma(c, 1);
  // The power and blade terms take a tithe every year (since 0.34).
  if (l.alive && l.pact && termsOf(l) !== "years") {
    // Paid every year, but said the first year, every fifth year and when it's a lot (since 0.35.2: the same line
    // every year was the critic bot's most repeated).
    const paid = (l.flags.tithes ?? 0) + 1;
    l.flags.tithes = paid;
    const say = (n: number) => paid === 1 || paid % 5 === 0 || n >= 100;
    const every = paid > 1 ? " It's taken every year." : "";
    if (l.pact.kind === "pact") {
      const fee = Math.floor(l.money * 0.05);
      l.money -= fee;
      l.stats.health = clamp(l.stats.health - 3);
      if (say(fee)) c.log(`The ${pactName(l)} took its tithe: ${fee} money, and a little of your blood (health −3).${every}`, "bad");
    } else {
      const gift = Math.floor(l.money * 0.1);
      l.money -= gift;
      if (say(gift)) c.log(`You gave a tenth of what you have to the poor, as the ${pactName(l)}'s contract asks (${gift} money).${every}`);
    }
  }
  if (l.alive && l.flags["vow:days"]) l.stats.mood = clamp(l.stats.mood + 3);
}

function spiritYear(c: Ctx) {
  const { l } = c;
  const s = l.spirit!;
  const before = gradeOf(s.dread).name;
  s.dread = Math.min(100, s.dread + 2 + c.int(0, 3));
  karma(c, -1);
  const now = gradeOf(s.dread);
  if (now.name !== before) c.log(`Your grudge deepened: you became a ${now.name}. ${now.blurb}`, "power");
  if (s.dread >= UNENDING_AT && !onRoad(l, "spirit") && !crossing(l)) roadEnds(c, "spirit", "Your grudge outgrew every rite meant to end it.");
  if (!l.pending && c.chance(0.12 + s.dread / 500)) {
    const who = c.pick(["an exorcist with a bell and a bag of salt", "a shrine-keeper with a bow of peach wood", "a monk who reads without stopping for breath"]);
    const r = c.fight(c.foe(Math.min(10, c.tier() + (s.dread >= 50 ? 1 : 0)), "human", who), { lethal: 0, title: `Exorcist: ${who}` });
    if (!l.alive || r.won) return;
    if (onRoad(l, "spirit")) {
      s.dread = Math.max(UNENDING_AT - 20, s.dread - 25);
      c.log(`${who.charAt(0).toUpperCase()}${who.slice(1)} drove you off for a while. Nothing mortal can end you now.`, "bad");
    } else {
      s.ended = l.age;
      c.die(`exorcised by ${who}.`);
    }
  }
}

// ------------------------------------------------------------------ actions

export function undyingActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  const vowed = () => (l.flags["vow:days"] ? "You vowed to live out your days" : true);
  if (ghost(l)) return spiritActions(c);
  // The vows.
  if (!l.flags["vow:grudge"])
    list.push({
      id: "road:vow-grudge",
      group: "undying",
      label: "Swear the grudge-vow",
      blurb: "Promise yourself that if you die with your grudge unpaid, you won't go to the judge. Karma −5.",
      cost: 1,
      can: () => (vowed() !== true ? vowed() : l.age < 16 ? "From age 16" : grudged(l) ? true : "You carry no grudge yet: karma −25 or worse, ten fights lost, or someone you loved gone"),
      run: (c) => {
        l.flags["vow:grudge"] = l.age;
        karma(c, -5);
        c.log("You swore it: if death comes first, your grudge will hold you here.", "bad");
      },
    });
  list.push(
    l.flags["vow:days"]
      ? {
          id: "road:days-break",
          group: "undying",
          label: "Break your vow to live out your days",
          blurb: "The roads open again. Karma −5.",
          cost: 1,
          run: (c) => {
            delete l.flags["vow:days"];
            karma(c, -5);
            c.log("You broke your vow. The roads to the Undying are open to you again.", "bad");
          },
        }
      : {
          id: "road:days",
          group: "undying",
          label: "Vow to live out your days",
          blurb: DAYS.gift,
          cost: 1,
          can: () => (isUndying(l) ? "You're already one of the Undying" : l.pact ? "Not while a pact or contract holds you" : l.age < 16 ? "From age 16" : true),
          run: () => {
            l.flags["vow:days"] = l.age;
            c.log("You vowed to take no road: to grow old and die when your time comes.", "good");
          },
        },
  );
  // The Vessel road: moving a soul is taught by a demon you've beaten, or read in forbidden pages.
  if (!l.flags["art:vessel"]) {
    const ready = () => (vowed() !== true ? vowed() : l.stats.mind < 60 ? "Needs Mind 60" : art(l) < 50 ? "Needs seal arts 50" : true);
    const hid = PLACES[l.world].find((p) => p.hidden && p.services.includes("library"));
    if (hid)
      list.push({
        id: "vessel:art:book",
        group: "undying",
        label: "Read the forbidden pages on moving a soul",
        blurb: `Pages nobody is meant to read, kept in ${canVisit(l, hid) ? hid.name : "this world's hidden library"}. Needs Mind 60 and seal arts 50. Chance ${pct(odds(l, "learn"))}, from your soul affinity and seal arts.`,
        cost: 2,
        can: () => (placeOf(l).id !== hid.id ? (canVisit(l, hid) ? `Only in ${hid.name}: travel there` : "Only in this world's hidden library: find it by searching libraries") : ready()),
        run: (c) => {
          if (!attempt(c, "learn")) {
            c.add("mind", 1);
            return c.log(`The pages wouldn't give up their meaning this time. Each reading gets you closer. (next try ${pct(odds(l, "learn"))})`);
          }
          l.flags["art:vessel"] = 1;
          c.log("You read the forbidden pages until you understood how a soul lets go of a body, and how it takes hold of another.", "power");
        },
      });
    for (const b of LADDER.filter((x) => x.kind === "demon" && x.tier >= 3 && (l.flags[`beat:${x.id}`] ?? 0) > 0))
      list.push({
        id: `vessel:art:demon:${b.id}`,
        group: "undying",
        label: `Make the ${b.name} teach you to move your soul`,
        blurb: `It knows how; it was beaten, and it owes you, but a demon teaches the way it likes. Karma −5. Needs Mind 60 and seal arts 50. Chance ${pct(odds(l, "learn", -0.1))}.`,
        cost: 2,
        can: ready,
        run: (c) => {
          if (!attempt(c, "learn", -0.1)) {
            c.add("health", -8);
            karma(c, -2);
            return c.log(`The ${b.name} taught you a way that tore at your soul instead. Health −8. (next try ${pct(odds(l, "learn", -0.1))})`, "bad");
          }
          l.flags["art:vessel"] = 1;
          karma(c, -5);
          c.log(`The ${b.name} taught you, grinning the whole time: how a soul lets go of a body, and how it takes hold of another.`, "power");
          taboo(c, 1, "You learned a demon's art.");
        },
      });
  }
  else {
    const can = (extra?: () => true | string) => () => (vowed() !== true ? vowed() : l.age < 30 ? "From age 30" : extra ? extra() : true);
    for (const p of l.people.filter((x) => x.alive && (x.role === "rival" || x.role === "follower")))
      list.push({
        id: `vessel:${p.role}:${p.id}`,
        group: "undying",
        label: `Take ${p.name}'s body`,
        blurb: `${p.role === "rival" ? `Your rival, ${p.age}. Their soul is pushed out. Karma −30.` : `Your follower, ${p.age}, who'd follow you anywhere. Karma −20.`} Chance ${pct(odds(l, "take", (p.tier ?? 3) * 0.03))}: their soul fights back.`,
        cost: 2,
        can: can(() => (p.age >= l.age ? "Their body is no younger than yours" : true)),
        run: (c) => {
          const q = l.people.find((x) => x.id === p.id)!;
          if (!attempt(c, "take", (q.tier ?? 3) * 0.03)) {
            c.add("health", -15);
            karma(c, -10);
            if (q.role === "follower") q.role = "rival";
            taboo(c, 1, `${q.name}'s soul threw yours back out. Health −15.${q.role === "rival" ? " They know what you tried." : ""}`);
            return;
          }
          q.alive = false;
          q.note = "you wear their body";
          takeBody(c, { age: q.age, body: 35 + (q.tier ?? 3) * 6, karma: q.role === "rival" ? -30 : -20, how: `You pushed ${q.name}'s soul out and moved into their body.` });
        },
      });
    list.push({
      id: "vessel:grow",
      group: "undying",
      label: "Grow a vessel body",
      blurb: `Grow an empty body in a vat and move into it: 800 money and Mind 70. Karma −5. A grown body starts weak. Chance ${pct(odds(l, "grow"))}; a failed one costs half.`,
      cost: 2,
      can: can(() => (l.stats.mind < 70 ? "Needs Mind 70" : l.money < 800 ? "Needs 800 money" : true)),
      run: (c) => {
        if (!attempt(c, "grow")) {
          l.money -= 400;
          return c.log(`The body in the vat never woke. 400 money lost. (next try ${pct(odds(l, "grow"))})`, "bad");
        }
        l.money -= 800;
        takeBody(c, { age: 18, body: 30, karma: -5, how: "You grew a body with nobody in it, and moved in." });
      },
    });
  }
  // The Hidden road and the seal arts.
  // The seal arts: nobody learns them alone. A seal master or a library's books first; practice after.
  const m = SEAL_MASTERS[l.world];
  const where = PLACES[l.world].find((p) => p.id === m.place)!;
  const taught = !!l.flags["seal:taught"];
  const young = () => (l.age < 12 ? "From age 12" : l.stats.control < 30 ? "Needs Control 30" : true);
  list.push({
    id: "seal:master",
    group: "undying",
    label: taught ? `Seal lessons with ${m.name}` : `Ask ${m.name} to teach you the seal arts`,
    blurb: `In ${where.name}. Lessons take you as far as there is to go (100). 40 money a lesson.${taught ? "" : ` Whether they take you on: ${pct(odds(l, "accept"))}, from your soul affinity and Control.`}`,
    cost: 1,
    can: () =>
      young() !== true
        ? young()
        : placeOf(l).id !== m.place
          ? `Only in ${where.name}: travel there`
          : art(l) >= SEAL_CAP.master
            ? "You've mastered them"
            : l.money < 40
              ? "Needs 40 money"
              : true,
    run: (c) => {
      if (!taught && !attempt(c, "accept")) return c.log(`${m.name} looked at your hands, then shook their head: "Not yet." (next time ${pct(odds(l, "accept"))})`);
      l.money -= 40;
      raiseSeal(c, 1.4, SEAL_CAP.master, taught ? `${m.name} drilled you until your seals held under pressure.` : `${m.name} looked at your hands for a long time, then took you on.`);
    },
  });
  list.push({
    id: "seal:books",
    group: "undying",
    label: "Study the seal books",
    blurb: `Any library in this world has some. Books take you to ${SEAL_CAP.books}; past that, only a seal master. Needs Mind 40.`,
    cost: 1,
    can: () =>
      young() !== true
        ? young()
        : !placeOf(l).services.includes("library")
          ? "Only in a library"
          : l.stats.mind < 40
            ? "Needs Mind 40"
            : art(l) >= SEAL_CAP.books
              ? `The books have nothing more to teach you: find ${m.name} in ${where.name}`
              : true,
    run: (c) => raiseSeal(c, 0.8, SEAL_CAP.books, "You copied seal after seal out of old books until you could draw them without looking."),
  });
  list.push({
    id: "seal:study",
    group: "undying",
    label: "Practise the seal arts",
    blurb: `What you've been taught, practised alone: as far as ${SEAL_CAP.practice}.`,
    cost: 1,
    can: () =>
      !taught
        ? `Learn the basics first: from ${m.name} in ${where.name}, or the seal books in a library`
        : art(l) >= SEAL_CAP.practice
          ? `Practice alone goes no further than ${SEAL_CAP.practice}: lessons or books now`
          : true,
    run: (c) => raiseSeal(c, 1, SEAL_CAP.practice, "You drew seal after seal until they held."),
  });
  if (!l.hidden)
    for (const h of HIDE_IN)
      list.push({
        id: `hidden:${h.id}`,
        group: "undying",
        label: `Hide your death: ${h.name}`,
        blurb: `${h.blurb} Hidden ${h.safe}/100. Chance ${pct(odds(l, "hide"))}.`,
        cost: 2,
        can: () =>
          vowed() !== true
            ? vowed()
            : art(l) < HIDE_ART
              ? `Needs seal arts ${HIDE_ART}`
              : l.stats.mind < HIDE_MIND
                ? `Needs Mind ${HIDE_MIND}`
                : h.id === "bell" && l.money < 300
                  ? "Needs 300 money"
                  : h.id === "prison" && !(l.seals?.opened ?? []).length
                    ? "Needs an old prison you broke open"
                    : true,
        run: (c) => {
          if (h.id === "bell") l.money -= 300;
          if (!attempt(c, "hide")) {
            c.add("health", -5);
            return c.log(`The seal didn't hold, and your death slid back into your body. Health −5. (next try ${pct(odds(l, "hide"))})`, "bad");
          }
          l.hidden = { in: h.id, safe: h.safe, since: l.age };
          roadEnds(c, "hidden", `You sealed your death into ${h.name}, and hid it.`);
          taboo(c, 1, "A death kept out of a body is against every world's order.");
        },
      });
  else
    list.push({
      id: "hidden:move",
      group: "undying",
      label: "Move your hidden death",
      blurb: "Dig it up and hide it somewhere new before anyone gets close.",
      cost: 2,
      can: () => (l.hidden!.safe >= 100 ? "It couldn't be safer" : true),
      run: (c) => {
        const h = l.hidden!;
        h.safe = Math.min(100, h.safe + 25 + Math.round(l.stats.mind / 10));
        c.log(`You moved your death somewhere new. (hiding place ${h.safe}/100)`, "good");
      },
    });
  for (const b of LADDER.filter((x) => (x.kind === "demon" || x.kind === "angel") && (l.flags[`beat:${x.id}`] ?? 0) > 0)) {
    if (!(l.seals?.talismans ?? []).includes(b.id))
      list.push({
        id: `seal:bind:${b.id}`,
        group: "undying",
        label: `Bind the ${b.name} into a talisman`,
        blurb: `Every talisman you carry: 3% harder hits and a ward of 2 (six at most). Needs seal arts 40. Chance ${pct(odds(l, "bind", b.tier * 0.04))}.`,
        cost: 2,
        can: () => (art(l) < 40 ? "Needs seal arts 40" : (l.seals?.talismans.length ?? 0) >= 6 ? "You carry six already" : true),
        run: (c) => {
          if (!attempt(c, "bind", b.tier * 0.04)) return c.log(`The ${b.name} tore free of the paper before the seal closed. (next try ${pct(odds(l, "bind", b.tier * 0.04))})`, "bad");
          l.seals!.talismans.push(b.id);
          c.log(`You bound the ${b.name} into a strip of paper. It shivers in your sleeve.`, "power");
        },
      });
    // Pacts and contracts.
    if (!l.pact)
      list.push({
        id: `pact:${b.kind === "demon" ? "take" : "contract"}:${b.id}`,
        group: "undying",
        label: b.kind === "demon" ? `Take the ${b.name}'s pact` : `Take the ${b.name}'s contract`,
        blurb:
          b.kind === "demon"
            ? `You choose the terms: power (+${Math.round(2 * (0.05 + 0.025 * b.tier) * 1000) / 10}% now, and a tithe each year), years (+${Math.round((0.05 + 0.025 * b.tier) * 1000) / 10}%, +3% a knot; ten duels and it holds your death) or a blade (it fights beside you). 10% less health; your soul is its own when you fall.`
            : `You choose the terms: power (+${2 * (2 + b.tier)}% now, a tenth of your money to the poor each year), years (+${2 + b.tier}%, +1% a knot; ten errands for sixty more years) or a blade (it guards you in every fight that matters). Karma +1 a year. Needs karma +10.`,
        cost: 1,
        can: () =>
          vowed() !== true
            ? vowed()
            : l.flags.pactBroken !== undefined && l.age - l.flags.pactBroken < 10
              ? `No being trusts an oath-breaker yet (${10 - (l.age - l.flags.pactBroken)} more years)`
              : b.kind === "angel" && (l.karma ?? 0) < 10
                ? "Needs karma +10"
                : true,
        run: (c) => askTerms(c, { with: b.id, kind: b.kind === "demon" ? "pact" : "contract", name: b.name, tier: b.tier }),
      });
  }
  if (l.pact) {
    const p = l.pact;
    const b = LADDER.find((x) => x.id === p.with);
    if (p.kind === "pact" && p.knots < KNOTS && termsOf(l) === "years")
      list.push({
        id: "pact:duel",
        group: "undying",
        label: `Pact duel (${p.knots}/${KNOTS} knots)`,
        blurb: `The ${pactName(l)} sends a champion a little stronger than you. Win and a knot ties itself.`,
        cost: 1,
        can: () => (c.flag("pactDuel") === c.year ? "Once a year" : true),
        run: (c) => {
          c.setFlag("pactDuel", c.year);
          const foe = { name: `the ${pactName(l)}'s champion`, rating: universal(l) * (0.85 + p.knots * 0.03 + c.rand() * 0.2), tags: ["demon"] };
          const r = c.fight(foe, { lethal: 0.15, universal: true, title: `Pact duel ${p.knots + 1}/${KNOTS}` });
          if (!l.alive) return;
          if (r.won) {
            l.pact!.knots++;
            c.log(`A knot tied itself in the red cord. (${l.pact!.knots}/${KNOTS})`, "power");
            if (l.pact!.knots >= KNOTS) roadEnds(c, "pact", `The ${pactName(l)} will take your death into its keeping.`);
          } else {
            l.stats.mood = clamp(l.stats.mood - 10);
            c.log("The loop slipped loose again. The demon laughed.", "bad");
          }
        },
      });
    if (p.kind === "contract" && p.knots < KNOTS && termsOf(l) === "years")
      list.push({
        id: "pact:errand",
        group: "undying",
        label: `Do the ${b?.name ?? "angel"}'s errand (${p.knots}/${KNOTS})`,
        blurb: "Help someone who can't help themselves. Karma +3, and a knot in the white cord.",
        cost: 1,
        can: () => (c.flag("pactErrand") === c.year ? "Once a year" : true),
        run: (c) => {
          c.setFlag("pactErrand", c.year);
          karma(c, 3);
          l.pact!.knots++;
          c.log(`You did what the ${b?.name ?? "angel"} asked. A knot tied itself in the white cord. (${l.pact!.knots}/${KNOTS})`, "good");
          if (l.pact!.knots >= KNOTS) {
            l.flags.lifespan = (l.flags.lifespan ?? 0) + 60;
            c.log("Heaven's keeping: sixty more years were written into your life.", "power");
          }
        },
      });
    list.push({
      id: "pact:break",
      group: "undying",
      label: p.kind === "pact" ? "Break the pact" : "Break the contract",
      blurb: p.kind === "pact" ? "Cut the red cord. The demon comes to collect in person. Karma +5." : "Cut the white cord. Karma −10.",
      cost: 1,
      run: (c) => {
        const kind = p.kind;
        delete l.pact;
        l.flags.pactBroken = l.age;
        if (l.undying && kind === "pact") l.undying.roads = l.undying.roads.filter((r) => r !== "pact");
        delete l.flags["cross:pact"];
        if (kind === "contract") {
          karma(c, -10);
          c.log("You cut the white cord. It fell away like ash.", "bad");
          return;
        }
        karma(c, 5);
        const nm = p.name ?? b?.name ?? "demon";
        c.log(`You cut the red cord. The ${nm} came for you itself.`, "bad");
        c.fight({ name: `the ${nm}`, rating: (b?.power ?? universal(l)) * 0.8, tags: b?.tags ?? ["demon"], spells: b?.spells }, { lethal: 0.4, universal: true, title: `The ${nm} collects` });
      },
    });
  }
  // A demon or angel sealed inside you bargains (since 0.34, sealing.ts).
  if (!l.pact)
    for (const s of sealedOf(l, "self").filter((x) => x.kind === "being" && (x.tags.includes("demon") || x.tags.includes("spirit"))))
      list.push({
        id: `pact:sealed:${s.id}`,
        group: "undying",
        label: `Hear out ${s.name}, sealed inside you`,
        blurb: `It's been bargaining since the seal closed. A pact on terms you choose: power, years or a blade. ${s.tags.includes("demon") ? "A demon's pact: 10% less health, and your soul is its own when you fall." : "A contract: karma +1 a year."}`,
        cost: 1,
        can: () => (vowed() !== true ? vowed() : l.flags.pactBroken !== undefined && l.age - l.flags.pactBroken < 10 ? `No being trusts an oath-breaker yet (${10 - (l.age - l.flags.pactBroken)} more years)` : true),
        run: (c) => askTerms(c, { with: `sealed:${s.id}`, kind: s.tags.includes("demon") ? "pact" : "contract", name: s.name.replace(/^the /i, ""), tier: Math.max(1, Math.min(5, Math.round(s.power * 3))) }),
      });
  list.push(...crossAction(c));
  // The old prisons.
  for (const p of PRISONS.filter((x) => x.world === l.world && !(l.seals?.opened ?? []).includes(x.id)))
    list.push({
      id: `seal:prison:${p.id}`,
      group: "undying",
      label: `Break the seal: ${p.name}`,
      blurb: `${p.blurb} Something guards it. Needs seal arts 40.`,
      cost: 2,
      can: () => (l.age < 16 ? "From age 16" : art(l) < 40 ? "Needs seal arts 40" : true),
      run: (c) => {
        const r = c.fight(c.foe(Math.min(10, c.tier() + 1), "guardian", `the guard of ${p.name}`), { lethal: 0.3, title: `${p.name}: the guard` });
        if (!l.alive || !r.won) return;
        l.seals!.opened.push(p.id);
        c.ask(
          "prison",
          `The guard fell, and the old seal on ${p.name} came apart in your hands. Inside: ${p.inside}. It looks at you.`,
          [
            { id: "free", label: "Let it out" },
            { id: "seal", label: "Seal it deeper" },
          ],
          { prison: p.id },
        );
      },
    });
  return list;
}

function spiritActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const s = l.spirit!;
  const list: ActionDef[] = [
    {
      id: "spirit:haunt",
      group: "undying",
      label: "Haunt the living",
      blurb: "Frighten a town until it tells stories about you. Dread +5 to 9, karma −2.",
      cost: 1,
      run: (c) => {
        const g = c.int(5, 9);
        s.dread = Math.min(100, s.dread + g);
        karma(c, -2);
        l.renown += 1;
        c.log(`${c.pick(["Lamps went out all down one street.", "A whole village heard you knocking.", "Someone saw you in a mirror and fled the house."])} (dread +${g})`);
        if (s.dread >= UNENDING_AT && !onRoad(l, "spirit") && !crossing(l)) roadEnds(c, "spirit", "Your grudge outgrew every rite meant to end it.");
      },
    },
    {
      id: "spirit:feed",
      group: "undying",
      label: "Feed on fear",
      blurb: "Drink the fear you left behind. Spirit grows, and dread +2.",
      cost: 1,
      run: (c) => {
        const g = c.gain("spirit", 6);
        s.dread = Math.min(100, s.dread + 2);
        c.log(`You drank the fear in an empty house. (spirit +${Math.round(g * 10) / 10})`);
      },
    },
    {
      id: "spirit:possess",
      group: "undying",
      label: "Possess a living body",
      blurb: "Push into a stranger's body and live again in it. Karma −15. Needs dread 30.",
      cost: 2,
      can: () => (s.dread < 30 ? "Needs dread 30" : true),
      run: (c) => {
        delete l.spirit;
        takeBody(c, { age: c.int(18, 30), body: c.int(35, 55), karma: -15, how: "You found a stranger alone at night and pushed into them." });
      },
    },
    {
      id: "spirit:letgo",
      group: "undying",
      label: "Let go",
      blurb: "Put your grudge down and go to the judge at last. Karma +10.",
      cost: 0,
      run: (c) => {
        karma(c, 10);
        s.ended = l.age;
        l.flags.letgo = 1;
        c.die("you let go of your grudge, and went to the judge at last.");
      },
    },
  ];
  list.push(...crossAction(c));
  for (const p of l.people.filter((x) => x.alive && x.bond >= 40).slice(0, 3))
    list.push({
      id: `spirit:watch:${p.id}`,
      group: "undying",
      label: `Watch over ${p.name}`,
      blurb: "Keep the bad things away from them, unseen. Bond +8, karma +2, dread −3.",
      cost: 1,
      can: () => (c.flag(`watched:${p.id}`) === c.year ? "Already this year" : true),
      run: (c) => {
        c.setFlag(`watched:${p.id}`, c.year);
        const q = l.people.find((x) => x.id === p.id)!;
        q.bond = clamp(q.bond + 8);
        karma(c, 2);
        s.dread = Math.max(0, s.dread - 3);
        c.log(`You stood behind ${q.name} all year, and nothing bad came near.`, "good");
      },
    });
  return list;
}

/** Training a spirit can still do. */
export const SPIRIT_KEEP = new Set(["train-energy", "train-control", "study", "rest", "senses"]);

/** What you do with whatever was sealed in an old prison. */
/** Asks which terms to take a pact or contract on (since 0.34). */
function askTerms(c: Ctx, d: { with: string; kind: "pact" | "contract"; name: string; tier: number }) {
  const base = d.kind === "pact" ? 0.05 + 0.025 * d.tier : 0.02 + 0.01 * d.tier;
  const pc = (x: number) => `${Math.round(Math.min(PACT_CAP, x) * 1000) / 10}%`;
  c.ask(
    "pact-terms",
    d.kind === "pact"
      ? `The ${d.name} names three prices for three things. Power: +${pc(2 * base)} now, and a tithe every year. Years: +${pc(base)} and +3% a knot, and with ten knots it holds your death (the Pact road). A blade: it fights beside you in every fight that matters, for a tithe. Whatever you choose, your soul is its own when you fall.`
      : `The ${d.name} opens its book at a blank page. Power: +${pc(2 * base)} now, and a tenth of your money to the poor every year. Years: +${pc(base)} and +1% a knot, and ten errands write sixty more years into your life. A blade: it guards you in every fight that matters, for the same tenth.`,
    [
      { id: "power", label: "Power" },
      { id: "years", label: "Years" },
      { id: "blade", label: "A blade at my side" },
      { id: "no", label: "Refuse" },
    ],
    d,
  );
}

function sealPact(c: Ctx, terms: PactTerms) {
  const d = c.data as { with: string; kind: "pact" | "contract"; name: string; tier: number };
  const { l } = c;
  if (l.pact) return;
  l.pact = { with: d.with, kind: d.kind, knots: 0, since: l.age, terms, ...(d.with.startsWith("sealed:") ? { name: d.name, tier: d.tier } : {}) };
  const what = terms === "power" ? "for power" : terms === "years" ? "for years" : "for a blade at your side";
  c.log(
    d.kind === "pact" ? `The ${d.name} named its price, and you took its pact ${what}. A red cord with ten loose loops tied itself round your wrist.` : `The ${d.name} wrote your name in its book, ${what}. A white cord tied itself round your wrist.`,
    "power",
  );
  if (d.kind === "pact") taboo(c, 1, "A pact with a demon is a taboo.");
}

export const PACT_EVENT: LifeEvent = {
  id: "pact-terms",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    { id: "power", label: "Power", run: (c) => sealPact(c, "power") },
    { id: "years", label: "Years", run: (c) => sealPact(c, "years") },
    { id: "blade", label: "A blade at my side", run: (c) => sealPact(c, "blade") },
    { id: "no", label: "Refuse", run: (c) => c.log("You refused. It shrugged, as if it had all the time in the world.") },
  ],
};

export const PRISON_EVENT: LifeEvent = {
  id: "prison",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    {
      id: "free",
      label: "Let it out",
      run: (c) => {
        const p = PRISONS.find((x) => x.id === c.data.prison);
        karma(c, -15);
        c.l.renown += 5;
        c.add("spirit", 8);
        taboo(c, 2, "What was sealed was sealed for a reason.");
        if (teamOf(c.l).length < teamMax(c.l)) {
          const f = c.addPerson("follower", { age: 300, bond: 50, tier: c.tier(), note: `freed from ${p?.name ?? "an old prison"}` });
          if (p) f.name = p.named.replace(/^the /, "The ");
          c.log(`${f.name} came out, stretched, and decided to follow you. (karma −15, spirit +8)`, "power");
        } else c.log("It came out, bowed to you, and went its own way, owing you a debt. (karma −15, spirit +8)", "power");
      },
    },
    {
      id: "seal",
      label: "Seal it deeper",
      run: (c) => {
        karma(c, 10);
        c.l.renown += 3;
        c.l.seals!.art = Math.min(100, c.l.seals!.art + 10);
        c.log("You sealed it again, deeper than before, and took what you learned from the old seal. (karma +10, seal arts +10)", "good");
      },
    },
  ],
};
