// Kakusei Life 0.38: a cast of forty in every world. The thirty-seven of each world here
// (cast40/<world>.ts) live in their own years of its history: you meet them only if your
// life crosses theirs. Each has a power of their own that grows the way theirs does, a
// nature true to them, and some a fate the world's history has waiting, unless someone
// stands with them. With the three of 0.32 (threads-cast.ts), who turn up in any year,
// that's forty to a world.
import type { Ctx, Life, LifeEvent, Person, Role, WorldId } from "./core.ts";
import type { NatureId } from "./natures.ts";
import type { Cast40, Growth } from "./cast40-kit.ts";
import { VALLEYS_CAST } from "./cast40/valleys.ts";
import { SHORE_CAST } from "./cast40/shore.ts";
import { SANDS_CAST } from "./cast40/sands.ts";
import { TENKA_CAST } from "./cast40/tenka.ts";
import { GREY_CAST } from "./cast40/grey.ts";
import { LANTERN_CAST } from "./cast40/lantern.ts";
import { CAPITAL_CAST } from "./cast40/capital.ts";
import { WILDS_CAST } from "./cast40/wilds.ts";
import { GRIMOIRE_CAST } from "./cast40/grimoire.ts";
import { HEROES_CAST } from "./cast40/heroes.ts";
import { CAST } from "./threads-cast.ts";
import { PACES, PACE_DEFAULT } from "./threads.ts";

export type { Cast40, Growth } from "./cast40-kit.ts";

export const CAST40: Cast40[] = [...VALLEYS_CAST, ...SHORE_CAST, ...SANDS_CAST, ...TENKA_CAST, ...GREY_CAST, ...LANTERN_CAST, ...CAPITAL_CAST, ...WILDS_CAST, ...GRIMOIRE_CAST, ...HEROES_CAST];
const BY_ID = new Map(CAST40.map((m) => [m.id, m]));
export const castMember = (id: string) => BY_ID.get(id);
export const castOfWorld = (w: WorldId) => CAST40.filter((m) => m.world === w);

/** The 0.32 cast's powers, so all forty of a world have one. They turn up in whatever year you live. */
export const OLD_CAST_POWERS: Record<string, { power: string; does: string; growth: Growth; peak: number; wake?: number }> = {
  suzume: { power: "Cedar-Top Run", does: "Runs the treetops on Vein faster than anyone in the valleys", growth: "early", peak: 6 },
  genkuro: { power: "Fingertip Reading", does: "Reads any scroll, sealed or not, by touch", growth: "late", peak: 6 },
  kaede: { power: "Market Whisper", does: "Hears a secret spoken anywhere in the River Market", growth: "steady", peak: 5 },
  tsugumi: { power: "Searching Light", does: "A small light that finds whoever she's looking for", growth: "steady", peak: 5 },
  hakuro: { power: "One-Arm Release", does: "A release that makes his missing arm a blade of Soul Weight", growth: "late", peak: 7 },
  nagisa: { power: "Noble Release", does: "A noble house's release, proud and bright", growth: "early", peak: 7 },
  zahra: { power: "Forged Formula", does: "Writes formulas in anyone's hand", growth: "steady", peak: 5 },
  barakat: { power: "Caravan Luck", does: "Finds a safe path through any desert, mostly", growth: "late", peak: 5 },
  idris: { power: "Spirit Call", does: "Calls to spirits nobody has bound", growth: "sudden", peak: 6, wake: 16 },
  lanshui: { power: "Carrying-Pole Form", does: "A form built on a carrying pole: she never loses her temper or her footing", growth: "steady", peak: 8 },
  baigu: { power: "Riddle Fist", does: "A fist that lands where you thought it wouldn't", growth: "endless", peak: 8 },
  hutie: { power: "Iron Palm", does: "Palms hardened in iron sand", growth: "early", peak: 7 },
  mina: { power: "Mission Hands", does: "Hands that steady the hungry and the hunted alike", growth: "late", peak: 5 },
  tokiwa: { power: "Investigator's Patience", does: "Never forgets a face, or a wrong", growth: "late", peak: 6 },
  sora: { power: "Rooftop Leap", does: "Leaps between rooftops the way the hungry do", growth: "early", peak: 6 },
  hotaru: { power: "Firefly Breath", does: "A breath form of small lights that find demons in the dark", growth: "steady", peak: 7 },
  tetsuzo: { power: "Smith's Breath", does: "Breathes in the forge's rhythm; his blades never break", growth: "late", peak: 6 },
  kohaku: { power: "Feint Breath", does: "A breath form made almost entirely of feints", growth: "steady", peak: 6 },
  ayame: { power: "Clan Art", does: "Her clan's art, sharpened by pride", growth: "early", peak: 7 },
  oribe: { power: "Tool-Trader's Eye", does: "Knows every bound tool's price and power", growth: "steady", peak: 6 },
  shun: { power: "Gentle Ward", does: "Wards that keep the frightened safe", growth: "late", peak: 6 },
  briar: { power: "Thorn Surge", does: "Aura that bristles like thorns when she charges", growth: "early", peak: 6 },
  maddock: { power: "Haggler's Hold", does: "Holds his aura like a purse: tight, and open only for a price", growth: "late", peak: 6 },
  tamsin: { power: "Still Reed", does: "Hides her aura so well she seems not to be there", growth: "steady", peak: 6 },
  odile: { power: "Vow Tome", does: "Spells that keep a vow, and break whoever breaks one", growth: "steady", peak: 7 },
  pell: { power: "Archive Tome", does: "Spells that open any book and remember it", growth: "endless", peak: 6 },
  corin: { power: "House Tome", does: "A noble house's tome, polished and loud", growth: "early", peak: 7 },
  dani: { power: "Steady Light", does: "A gift of light that calms a crowd", growth: "steady", peak: 6 },
  hal: { power: "Old Shield", does: "A gift that takes a blow meant for someone else", growth: "late", peak: 7 },
  juno: { power: "Read the Room", does: "Knows what everyone in a room is about to do", growth: "steady", peak: 6 },
};

/** Anyone of the forty, as the roster shows them: the thirty-seven by their own years, the three of 0.32 in any. */
export interface Rostered {
  id: string;
  world: WorldId;
  name: string;
  gender: "f" | "m";
  nature: string;
  power: string;
  does: string;
  growth: Growth;
  peak: number;
  wake?: number;
  note: string;
  /** Missing for the three of 0.32, who live in your own time. */
  born?: number;
  fate?: { age: number; how: string };
  span?: number;
}

export function rosterOf(w: WorldId): Rostered[] {
  const old: Rostered[] = CAST.filter((m) => m.world === w).map((m) => ({ id: m.id, world: m.world, name: m.name, gender: m.gender, nature: m.nature, note: m.note, ...OLD_CAST_POWERS[m.id] }));
  return [...castOfWorld(w), ...old];
}

export function powerOf(id: string): { power: string; does: string; growth: Growth; peak: number; wake?: number } | undefined {
  return castMember(id) ?? OLD_CAST_POWERS[id];
}

/** The age they'd live to if nothing took them. */
export const lifeEnd = (m: { fate?: { age: number }; span?: number }) => m.fate?.age ?? m.span ?? 78;
/** Old enough to meet. */
export const MEET_AGE = 12;
/** Whether they're alive and grown in a year of their world. */
export const aroundIn = (m: Cast40, year: number) => year >= m.born + MEET_AGE && year < m.born + lifeEnd(m);

/** How far along to its height a power is at an age (0 to 1), by how it grows. Long-lived peoples grow on a longer clock. */
export function growthAt(m: { growth: Growth; wake?: number; span?: number }, age: number): number {
  const a = age * (80 / Math.max(80, m.span ?? 80));
  const ramp = (x: number, x0: number, x1: number, y0: number, y1: number) => (x <= x0 ? y0 : x >= x1 ? y1 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0));
  switch (m.growth) {
    case "early":
      return a < 45 ? ramp(a, 8, 20, 0.2, 1) : ramp(a, 45, 75, 1, 0.7);
    case "steady":
      return a < 65 ? ramp(a, 8, 40, 0.15, 1) : ramp(a, 65, 85, 1, 0.8);
    case "late":
      return a < 35 ? ramp(a, 8, 35, 0.15, 0.5) : ramp(a, 35, 55, 0.5, 1);
    case "sudden": {
      const w = m.wake ?? 16;
      return age < w ? 0.15 : ramp(age, w, w + 10, 0.8, 1);
    }
    case "endless":
      return ramp(a, 8, 60, 0.15, 1);
  }
}
/** Their rung (1 to 10) at an age. */
export const castTier = (m: { growth: Growth; peak: number; wake?: number; span?: number }, age: number) => Math.max(1, Math.min(10, Math.round(m.peak * growthAt(m, age))));

/** How a power grows, in words. */
export function growthText(m: { growth: Growth; wake?: number }): string {
  return { early: "blooms early", steady: "grows steadily", late: "a late bloomer", sudden: `wakes at ${m.wake ?? 16}`, endless: "never stops growing" }[m.growth];
}

/** When the old leave: the long-lived cast age on their own clock. */
export function oldAt(p: Person): number {
  const m = p.cast ? castMember(p.cast) : undefined;
  return m?.span && m.span > 100 ? Math.round(m.span * 0.8) : 60;
}

/** Ids of the forty met in this life. */
export const metThisLife = (l: Life) => Object.keys(l.flags).filter((k) => k.startsWith("met:") || k.startsWith("cast:")).map((k) => k.slice(k.indexOf(":") + 1));

/** A meeting's chance in a year with someone of the cast around, at the scenes' pace (the menu's). */
export const MEET_BASE = 0.5;
/** Someone you still care about this much asks you to stand with them when their fate comes. */
export const FATE_BOND = 35;
const MEET_EVENT = "cast40";

const REPLY: Record<NatureId, string> = {
  proud: "Fine. Try to keep up.",
  craven: "If you're sure it's safe...",
  cunning: "Useful. I like useful.",
  cruel: "Don't bore me.",
  honourable: "Then you have my word.",
  reckless: "Ha! Let's go!",
  calm: "Very well.",
  greedy: "What's in it for me? ...Fine. Later.",
  zealous: "Good. There's work to do.",
  kind: "I'd like that.",
};
const they = (m: { gender: "f" | "m" }) => (m.gender === "f" ? "She" : "He");
const first = (name: string) => name.split(" ")[0];

function tierWord(c: Ctx, t: number) {
  return c.w.tiers[Math.max(1, Math.min(10, t)) - 1];
}

/** The year's turn for the cast: the people you know of it grow, history comes for some, and you may meet someone new. */
export function castYear(c: Ctx) {
  const l = c.l;
  if (!l.alive || l.battle || l.spoils) return;
  const year = l.birthYear + l.age;
  for (const p of l.people) {
    if (!p.alive || !p.cast) continue;
    const m = powerOf(p.cast);
    if (!m) continue;
    const t = castTier({ ...m, span: castMember(p.cast)?.span }, p.age);
    if (t > (p.tier ?? 0)) {
      const was = p.tier;
      p.tier = t;
      if (was) c.log(`${p.name}'s ${m.power} grows: ${tierWord(c, t)} now.`, "power");
    }
  }
  if (l.pending) return;
  for (const p of l.people) {
    const m = p.cast ? castMember(p.cast) : undefined;
    if (!p.alive || !m?.fate || p.age < m.fate.age || l.flags[`fate:${m.id}`]) continue;
    l.flags[`fate:${m.id}`] = 1;
    if (p.bond >= FATE_BOND && l.age >= 14) {
      c.ask(
        MEET_EVENT,
        `History has something waiting for ${p.name}: in every telling, ${first(p.name)} ${m.fate.how}, at ${p.age}. Unless someone stands with ${m.gender === "f" ? "her" : "him"} this time.`,
        [
          { id: "stand", label: `Stand with ${first(p.name)}` },
          { id: "let", label: "Let history be" },
        ],
        { who: p.id, m: m.id },
      );
      return;
    }
    p.alive = false;
    c.log(`${p.name} ${m.fate.how}, at ${p.age}.`, "bad");
  }
  if (l.age < 8) return;
  const pace = PACES.find((x) => x.id === (l.flags.threadPace ?? PACE_DEFAULT)) ?? PACES[PACE_DEFAULT];
  if (!pace.chance || !c.chance(MEET_BASE * pace.chance)) return;
  const pool = castOfWorld(l.world).filter((m) => aroundIn(m, year) && !l.flags[`met:${m.id}`] && !l.people.some((p) => p.cast === m.id));
  if (!pool.length) return;
  meetCast(c, c.pick(pool));
}

/** Crossing paths with one of the cast: who they are, what they can do, and how you'd like to know them. */
export function meetCast(c: Ctx, m: Cast40) {
  const l = c.l;
  const year = l.birthYear + l.age;
  l.flags[`met:${m.id}`] = year;
  const age = year - m.born;
  const gap = age - l.age;
  const options = [
    ...(gap >= 15 ? [{ id: "mentor", label: `Ask ${first(m.name)} to teach you` }] : []),
    ...(gap > -10 ? [{ id: "friend", label: `Make a friend of ${first(m.name)}` }, { id: "rival", label: `Challenge ${first(m.name)}` }] : []),
    ...(gap <= -10 ? [{ id: "follower", label: `Take ${first(m.name)} under your wing` }] : []),
    { id: "walk", label: "Walk on" },
  ];
  c.ask(
    MEET_EVENT,
    `You cross paths with ${m.name}, ${age}: ${m.note}. "${m.line}"\n\n${they(m)} has ${m.power}: ${m.does.charAt(0).toLowerCase()}${m.does.slice(1)}.`,
    options,
    { m: m.id },
  );
}

function join(c: Ctx, role: Role, m: Cast40, bond: number): Person {
  const year = c.l.birthYear + c.l.age;
  const age = year - m.born;
  return c.addPerson(role, { name: m.name, gender: m.gender, age, note: m.note, nature: m.nature, cast: m.id, bond, tier: castTier(m, age) });
}

/** Meeting one of the cast, and standing with one against their fate. */
export const CAST40_EVENT: LifeEvent = {
  id: MEET_EVENT,
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: (["mentor", "friend", "rival", "follower"] as const)
    .map((role): NonNullable<LifeEvent["choices"]>[number] => ({
      id: role,
      label: { mentor: "Ask them to teach you", friend: "Make a friend of them", rival: "Challenge them", follower: "Take them under your wing" }[role],
      run: (c: Ctx) => {
        const m = castMember(String(c.data.m ?? ""));
        if (!m) return;
        if (role === "rival") {
          const t = castTier(m, c.l.birthYear + c.l.age - m.born);
          const r = c.fight({ ...c.foe(t, undefined, m.name), name: m.name }, { lethal: 0.02, title: `A duel with ${m.name}` });
          join(c, "rival", m, r.won ? 60 : 45);
          c.log(r.won ? `${first(m.name)} picked ${m.gender === "f" ? "herself" : "himself"} up, grinning: "Again, some day."` : `${first(m.name)} offered you a hand up: "${REPLY[m.nature]}"`, "plain");
          return;
        }
        join(c, role, m, role === "mentor" ? 55 : 60);
        c.log(`"${REPLY[m.nature]}" ${m.name} is one of your people now.`, "good");
      },
    }))
    .concat([
      { id: "walk", label: "Walk on", run: (c: Ctx) => c.log("You walked on. Some paths only cross once.") },
      {
        id: "stand",
        label: "Stand with them",
        run: (c: Ctx) => {
          const p = c.l.people.find((x) => x.id === c.data.who);
          const m = castMember(String(c.data.m ?? ""));
          if (!p || !m?.fate) return;
          const r = c.fight(c.foe(Math.min(10, Math.max(p.tier ?? 1, c.tier()) + 1), undefined, "what history had waiting"), { lethal: 0.12, title: `Standing with ${p.name}` });
          if (!c.l.alive) return;
          if (r.won) {
            c.l.flags[`saved:${m.id}`] = 1;
            p.bond = Math.min(100, p.bond + 20);
            c.l.karma = (c.l.karma ?? 0) + 3;
            c.log(`You stood with ${p.name}, and history will have to wait. ${first(p.name)} lives on past the page that was written for ${m.gender === "f" ? "her" : "him"}.`, "good");
          } else {
            p.alive = false;
            c.log(`You stood with ${p.name}, and it wasn't enough: ${first(p.name)} ${m.fate.how}, at ${p.age}, with you beside ${m.gender === "f" ? "her" : "him"}.`, "bad");
          }
        },
      },
      {
        id: "let",
        label: "Let history be",
        run: (c: Ctx) => {
          const p = c.l.people.find((x) => x.id === c.data.who);
          const m = castMember(String(c.data.m ?? ""));
          if (!p || !m?.fate) return;
          p.alive = false;
          c.l.stats.mood = Math.max(0, c.l.stats.mood - 10);
          c.log(`${p.name} ${m.fate.how}, at ${p.age}, as history always said.`, "bad");
        },
      },
    ]),
};
