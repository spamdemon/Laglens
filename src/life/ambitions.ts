// Kakusei Life: ambitions, feats and the skill collection.
//
// An ambition is one big goal for this life, chosen from age 12 (one at a
// time; you can change it every five years). Fulfilling it pays legacy points,
// a title and a good mood. Feats are kept by the soul across every life, and
// the collection counts every skill, trait and gift the soul has ever held.
// Pure rules: core, elements and skills only (no engine), so it can't make a cycle.
import type { ActionDef, Ctx, Life, World } from "./core.ts";
import { ELEM_MAX } from "./elements.ts";
import { ABILITIES, abilityDef } from "./skills.ts";

export const AMBITION_AGE = 12;
/** Years before you can turn to another ambition. */
export const AMBITION_SWITCH = 5;

export interface Ambition {
  id: string;
  name: string;
  jp: string;
  blurb: string;
  /** Legacy points it pays. */
  reward: number;
  /** The title it gives. */
  title: string;
  /** How far along: [now, goal]. */
  progress: (l: Life, w: World) => [number, number];
}

const followers = (l: Life) => l.people.filter((p) => p.role === "follower" && p.alive).length;
const topLevel = (l: Life) => Math.max(0, ...l.abilities.map((a) => a.lv));
const topElement = (l: Life) => Math.max(0, ...Object.values(l.elem ?? {}).map((n) => n ?? 0));
const pathTop = (l: Life, w: World) => {
  const p = l.path ? w.paths.find((x) => x.id === l.path!.id) : undefined;
  return p ? [l.path!.rank, p.ranks.length - 1] : [0, 1];
};

export const AMBITIONS: Ambition[] = [
  { id: "summit", name: "Stand at the top", jp: "頂", blurb: "Reach tier 8 in your world.", reward: 12, title: "Summit-Bound", progress: (l) => [l.best.tier, 8] },
  { id: "fortune", name: "Fill the strongbox", jp: "財", blurb: "Hold 5,000 of the local money at once.", reward: 8, title: "Strongbox", progress: (l) => [Math.floor(l.money), 5000] },
  { id: "banner", name: "Raise a banner", jp: "旗", blurb: "Lead six followers at once.", reward: 10, title: "Banner-Raiser", progress: (l) => [followers(l), 6] },
  { id: "seat", name: "Take a seat of power", jp: "座", blurb: "Reach the highest rank of a path.", reward: 10, title: "Seat-Holder", progress: (l, w) => pathTop(l, w) as [number, number] },
  { id: "master", name: "One art, perfected", jp: "匠", blurb: "Bring any skill to level 10.", reward: 8, title: "Perfected", progress: (l) => [topLevel(l), 10] },
  { id: "elder", name: "See ninety winters", jp: "寿", blurb: "Live to 90.", reward: 6, title: "Long-Lived", progress: (l) => [l.age, 90] },
  { id: "hearth", name: "A full house", jp: "炉", blurb: "Raise three children.", reward: 6, title: "Hearth-Keeper", progress: (l) => [l.people.filter((p) => p.role === "child").length, 3] },
  { id: "scholar", name: "Read the shelves", jp: "学", blurb: "Finish eight books.", reward: 6, title: "Well-Read", progress: (l) => [Object.values(l.read).filter((n) => n >= 100).length, 8] },
  { id: "attune", name: "Become your element", jp: "化", blurb: "Raise an element to Peerless (360).", reward: 10, title: "Attuned", progress: (l) => [topElement(l), 360] },
  { id: "kind", name: "Leave the world kinder", jp: "徳", blurb: "Reach karma +60.", reward: 8, title: "Kind-Hearted", progress: (l) => [Math.round(l.karma ?? 0), 60] },
  { id: "famed", name: "A name in every mouth", jp: "名", blurb: "Reach renown 80.", reward: 8, title: "Far-Famed", progress: (l) => [Math.round(l.renown), 80] },
  { id: "beyond", name: "Step through the wall", jp: "越", blurb: "Break out of your world into another.", reward: 14, title: "Wall-Walker", progress: (l) => [l.crossed?.length ?? 0, 1] },
];
export const ambition = (id: string) => AMBITIONS.find((a) => a.id === id);

/** How far along, 0 to 1. */
export function ambitionDone(l: Life, w: World, a: Ambition): number {
  const [now, goal] = a.progress(l, w);
  return goal <= 0 ? 1 : Math.max(0, Math.min(1, now / goal));
}
export const fulfilled = (l: Life) => AMBITIONS.filter((a) => l.flags[`amb:${a.id}`]);

/** Choosing (or changing) an ambition costs nothing, but you can only change every five years. */
export function ambitionActions(c: Ctx): ActionDef[] {
  const { l } = c;
  return AMBITIONS.map((a) => ({
    id: `ambition:${a.id}`,
    group: "path" as const,
    label: `Chase: ${a.name}`,
    blurb: `${a.blurb} Pays ${a.reward} legacy points and the title «${a.title}».`,
    cost: 0,
    can: () => {
      if (l.age < AMBITION_AGE) return `From age ${AMBITION_AGE}`;
      if (l.flags[`amb:${a.id}`]) return "Already fulfilled in this life";
      if (l.ambition?.id === a.id) return "You're chasing this now";
      if (l.ambition && l.age - l.ambition.since < AMBITION_SWITCH) return `You chose «${ambition(l.ambition.id)?.name}» at ${l.ambition.since}: you can change at ${l.ambition.since + AMBITION_SWITCH}`;
      return true;
    },
    run: (c) => {
      c.l.ambition = { id: a.id, since: c.l.age };
      c.log(`You set your heart on it: ${a.name.toLowerCase()}. ${a.blurb}`, "good");
    },
  }));
}

/** After anything: an ambition reached pays out. */
export function ambitionCheck(c: Ctx) {
  const { l, w } = c;
  const a = l.ambition && ambition(l.ambition.id);
  if (!a || !l.alive || ambitionDone(l, w, a) < 1) return;
  l.flags[`amb:${a.id}`] = 1;
  l.flags.ambPts = (l.flags.ambPts ?? 0) + a.reward;
  if (!l.titles.includes(a.title)) l.titles.push(a.title);
  l.ambition = undefined;
  c.add("mood", 15);
  c.log(`Ambition fulfilled: ${a.name}. You're «${a.title}» now, and your soul will remember it (+${a.reward} legacy points).`, "power");
}

// ------------------------------------------------------------------ feats

export interface Feat {
  id: string;
  name: string;
  jp: string;
  blurb: string;
  test: (l: Life) => boolean;
}
/** Legacy points for each feat, the first time the soul earns it. */
export const FEAT_POINTS = 2;

export const FEATS: Feat[] = [
  { id: "first-win", name: "First Blood", jp: "初", blurb: "Win a fight.", test: (l) => l.wins >= 1 },
  { id: "hardened", name: "Hardened", jp: "鍛", blurb: "Win 25 fights in one life.", test: (l) => l.wins >= 25 },
  { id: "rising", name: "Rising", jp: "昇", blurb: "Reach tier 5.", test: (l) => l.best.tier >= 5 },
  { id: "towering", name: "Towering", jp: "塔", blurb: "Reach tier 8.", test: (l) => l.best.tier >= 8 },
  { id: "apex", name: "Apex", jp: "極", blurb: "Reach tier 10.", test: (l) => l.best.tier >= 10 },
  { id: "long-road", name: "Long Road", jp: "老", blurb: "Live to 80.", test: (l) => l.age >= 80 },
  { id: "wall-breaker", name: "Wall-Breaker", jp: "破", blurb: "Break out into another world.", test: (l) => (l.crossed?.length ?? 0) > 0 },
  { id: "rule-breaker", name: "Rule-Breaker", jp: "裂", blurb: "Open a Breach.", test: (l) => (l.flags.breached ?? 0) > 0 },
  { id: "followed", name: "Followed", jp: "従", blurb: "Lead five followers.", test: (l) => followers(l) >= 5 },
  { id: "peak", name: "Peak", jp: "峰", blurb: "Bring a skill to level 10.", test: (l) => topLevel(l) >= 10 },
  { id: "hoard", name: "Hoard", jp: "宝", blurb: "Hold 10,000 of the local money.", test: (l) => l.money >= 10000 },
  { id: "radiant", name: "Radiant", jp: "輝", blurb: "Raise an element to Radiant (220).", test: (l) => topElement(l) >= 220 },
  { id: "sovereign", name: "Sovereign", jp: "皇", blurb: `Raise an element to Sovereign (${ELEM_MAX}).`, test: (l) => topElement(l) >= ELEM_MAX },
  { id: "driven", name: "Driven", jp: "志", blurb: "Fulfil an ambition.", test: (l) => fulfilled(l).length >= 1 },
  { id: "unstoppable", name: "Unstoppable", jp: "猛", blurb: "Fulfil three ambitions in one life.", test: (l) => fulfilled(l).length >= 3 },
  { id: "saint", name: "Saint", jp: "聖", blurb: "Reach karma +80.", test: (l) => (l.karma ?? 0) >= 80 },
  { id: "infamous", name: "Infamous", jp: "悪", blurb: "Sink to karma −80.", test: (l) => (l.karma ?? 0) <= -80 },
  { id: "unmaker", name: "Unmaker", jp: "滅", blurb: "Unmake a world.", test: (l) => Object.keys(l.flags).some((k) => k.startsWith("unmade:")) },
  { id: "founder", name: "Founder", jp: "創", blurb: "Found a technique nobody knew yet.", test: (l) => l.techs.some((t) => t.founded) },
  { id: "myth-touched", name: "Myth-Touched", jp: "神", blurb: "Hold a mythic ability.", test: (l) => l.abilities.some((a) => abilityDef(a.id)?.rarity === "mythic") },
];

/** The feats this life has earned so far. */
export const featsOf = (l: Life) => FEATS.filter((f) => f.test(l)).map((f) => f.id);

// ------------------------------------------------------------------ the collection

/** Everything a soul can collect: every skill, trait, blessing, seal and gift. */
export const COLLECTABLE = ABILITIES.length;

/** The soul's collection with this life's abilities added. */
export function collection(found: string[] | undefined, l?: Life): string[] {
  const out = new Set(found ?? []);
  for (const a of l?.abilities ?? []) if (abilityDef(a.id)) out.add(a.id);
  return [...out];
}
