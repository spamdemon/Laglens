// Kakusei Life: strong rivals, sensing, and awakenings (since 0.26).
//
// - Sensing: how far you can feel power around you, in metres, from your Will
//   of Sense, your keen senses, your watching eye and the world's sensing arts.
//   Your town has a size too; what happens inside your reach, you feel.
// - Awakenings: now and then someone in your town wakes a new power. Inside
//   your reach you feel it, with how far away it was; outside it, you don't.
// - Strong rivals: people of your world with an age, a people, one of its arts
//   and a trait of their own, who grow by multiplying, like you. Inside your
//   reach you can read how strong they are; outside it, only guess.
//
// All of this runs on fixed omens of the life (story.ts), never the story's
// dice, so a life where none of it happens plays as it always did. Names and
// traits are Kakusei's own.
import { natureOf } from "./natures.ts";
import { clamp, TIER_AT, type ActionDef, type Ctx, type Foe, type Life, type Person } from "./core.ts";
import { omen } from "./story.ts";
import { placeOf } from "./places.ts";
import { artsOf } from "./arts.ts";
import { lifeFx } from "./skills.ts";
import { times } from "./mult.ts";

export interface RivalTrait {
  id: string;
  name: string;
  blurb: string;
  /** Their power grows by this × a year while they're young (before 40). */
  growth: number;
  /** What it does to them as a foe. */
  foe: (f: Foe) => Foe;
}

const tag = (f: Foe, ...t: string[]) => ({ ...f, tags: [...new Set([...(f.tags ?? []), ...t])] });

export const RIVAL_TRAITS: RivalTrait[] = [
  { id: "relentless", name: "Relentless", blurb: "Never tires: they fight the last round like the first.", growth: 1.1, foe: (f) => ({ ...f, speed: (f.speed ?? 1) + 0.05 }) },
  { id: "stormborn", name: "Storm-born", blurb: "Faster than anyone their size has a right to be.", growth: 1.09, foe: (f) => ({ ...f, speed: (f.speed ?? 1) + 0.2 }) },
  { id: "unbreakable", name: "Unbreakable", blurb: "Beaten down past half, they get back up stronger.", growth: 1.08, foe: (f) => ({ ...f, phase2: { note: "They got up again, and this time they were angry.", heal: 30, boost: 0.25 } }) },
  { id: "mirror", name: "Mirror Hand", blurb: "Copies whatever worked on them last time.", growth: 1.1, foe: (f) => tag(f, "copy") },
  { id: "old-soul", name: "Old Soul", blurb: "Far older than they look; they've seen every trick.", growth: 1.05, foe: (f) => ({ ...f, speed: (f.speed ?? 1) + 0.1 }) },
  { id: "prodigy", name: "Prodigy", blurb: "Learns in a month what takes others a year.", growth: 1.16, foe: (f) => f },
  { id: "wound-eater", name: "Wound-Eater", blurb: "Every scar made them stronger, like you.", growth: 1.12, foe: (f) => tag(f, "regen") },
  { id: "two-arts", name: "Two Arts", blurb: "Born with one art of this world and taught another.", growth: 1.08, foe: (f) => ({ ...f, rating: f.rating * 1.15 }) },
  { id: "spellblood", name: "Spell-Blooded", blurb: "Casts as easily as breathing.", growth: 1.08, foe: (f) => tag(f, "magic") },
  { id: "silent", name: "Silent Step", blurb: "You never feel them coming until they're there.", growth: 1.08, foe: (f) => tag(f, "illusion") },
];
export const rivalTrait = (id: string | undefined) => RIVAL_TRAITS.find((t) => t.id === id);

/** How far you sense power, in metres. */
export function senseRadius(l: Life): number {
  const will = l.will.awake.includes("sense") ? l.will.sense * 20 : l.will.sense * 4;
  const keen = Math.max(0, ...Object.values(l.senses)) * 8;
  const eye = l.skills.eye * 4;
  const feel = l.stats.control * 3;
  return Math.round(50 + will + keen + eye + feel + lifeFx(l, "sense"));
}

/** How big your town is, in metres from its middle: bigger the more it has. */
export function townRadius(l: Life): number {
  const p = placeOf(l);
  if (p.hidden) return 500;
  return 300 + 450 * p.services.length;
}

/** "350 m", or "1.2 km". */
export const metres = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`);

/** How much of your town you can feel, 0 to 1. */
export const reach = (l: Life) => clamp(senseRadius(l) / townRadius(l), 0, 1);

/** Can you sense a rival from where you are? Close enough, or your reach covers the town. */
export const sensed = (l: Life, p: Person) => (p.dist ?? Infinity) <= senseRadius(l);

/** A rival's power, as it would read to you if you could sense it. */
export const rivalPower = (p: Person) => Math.round(p.power ?? TIER_AT[clamp(p.tier ?? 3, 1, 10) - 1] + 10);

/** What a rival looks like as a foe: their power, their people and art, and their trait. */
export function rivalFoe(c: Ctx, p: Person): Foe {
  const art = p.art ? [p.art] : [];
  // Since 0.28 a rival fights as who they are: their nature, and what they remember of you.
  const base: Foe = { name: p.name, rating: rivalPower(p), kind: "human", world: c.w.id, abilities: art, speed: 1, nature: natureOf(p), who: p.id };
  const t = rivalTrait(p.trait);
  return t ? t.foe(base) : base;
}

/** A new strong rival: from the world's own names, near your strength, with an art and a trait. */
export function makeRival(c: Ctx, key: string, mine: number): Person {
  const { l, w } = c;
  const o = (k: string) => omen(l, `${key}:${k}`);
  const gender = o("g") < 0.5 ? "f" : "m";
  const names = w.names[gender];
  const arts = artsOf(w.id);
  const trait = RIVAL_TRAITS[Math.floor(o("t") * RIVAL_TRAITS.length)];
  const age = trait.id === "old-soul" ? l.age + 40 + Math.floor(o("a") * 200) : Math.max(10, l.age - 3 + Math.floor(o("a") * 7));
  // Made from omens, not the story's dice (no c.addPerson), so the rest of the life plays as it would have.
  const fam = w.names.family;
  const race = w.races.filter((r) => r.weight > 0)[Math.floor(o("r") * w.races.filter((r) => r.weight > 0).length)] ?? w.races[0];
  const p: Person = {
    id: `rv${l.people.length + 1}-${Math.floor(o("id") * 1e6)}`,
    name: `${names[Math.floor(o("n") * names.length)]} ${fam[Math.floor(o("f") * fam.length)]}`,
    role: "rival",
    gender,
    age,
    bond: 20,
    alive: true,
    tier: 1,
    ...(race.id !== "human" ? { race: race.id } : {}),
  };
  l.people.push(p);
  p.trait = trait.id;
  p.art = arts.length ? arts[Math.floor(o("art") * arts.length)].id : undefined;
  p.power = Math.round(Math.max(30, mine) * (0.9 + o("p") * 0.45));
  p.dist = Math.round(o("d") * townRadius(l));
  return p;
}

/** Rivals grow by multiplying, awakenings happen around you, and you feel what's in reach. */
export function rivalYear(c: Ctx, mine: number) {
  const { l, w } = c;
  if (l.age < 10) return;
  for (const p of l.people) {
    if (!p.alive || p.role !== "rival" || p.power === undefined) continue;
    const t = rivalTrait(p.trait);
    const young = p.age < 40 ? 1 : p.age < 70 ? 0.4 : 0;
    // They grow by their trait's ×, and they keep an eye on you: a rival is never far behind or far ahead for long.
    const g = 1 + ((t?.growth ?? 1.06) - 1) * young * (0.6 + omen(l, `rg:${p.id}`) * 0.8);
    const near = Math.max(30, mine) * (0.85 + omen(l, `rn:${p.id}`) * 0.5);
    p.power = Math.round(p.power * g + (near - p.power * g) * 0.25);
    p.tier = Math.min(10, Math.max(1, TIER_AT.filter((x) => p.power! >= x).length));
    // Once in a while a rival wakes a new power.
    if (!p.awoke && p.age >= 16 && omen(l, `ra:${p.id}`) < 0.08) {
      p.awoke = 1;
      p.power = Math.round(p.power * 1.3);
      if (sensed(l, p)) c.log(`You felt ${p.name} wake a new power, ${metres(p.dist ?? 0)} from you: their strength jumped ${times(1.3)}.`, "power");
    }
  }
  // Someone in town wakes a power: felt if they're within your reach.
  if (l.age >= 8 && omen(l, "awaken") < 0.2) {
    const d = Math.round(omen(l, "awaken:d") * townRadius(l));
    const arts = artsOf(w.id);
    const art = arts[Math.floor(omen(l, "awaken:a") * arts.length)];
    if (d <= senseRadius(l)) {
      l.flags.sensed = (l.flags.sensed ?? 0) + 1;
      c.log(`You sensed someone wake ${art ? art.name : "a power"} ${metres(d)} from you.`, "power");
      // Strong ones turn into rivals now and then.
      if (!l.people.some((p) => p.alive && p.role === "rival" && p.power !== undefined) && omen(l, "awaken:r") < 0.35) {
        const p = makeRival(c, `rv${l.age}`, mine);
        p.dist = d;
        c.log(`It was ${p.name}, ${p.age}. They felt you too. ${rivalTrait(p.trait)?.name}: ${rivalTrait(p.trait)?.blurb}`, "power");
      }
    }
  }
  // A strong rival of your own: now and then, once you're grown enough to be noticed.
  const has = l.people.some((p) => p.alive && p.role === "rival" && p.power !== undefined);
  if (!has && l.age >= 12 && l.age <= 45 && omen(l, "rival:new") < 0.05) {
    const p = makeRival(c, `rv${l.age}`, mine);
    const t = rivalTrait(p.trait)!;
    c.log(
      `A rival found you: ${p.name}, ${p.age}, ${t.name.toLowerCase()} (${t.blurb.toLowerCase().replace(/\.$/, "")})${p.art ? `, with ${artsOf(w.id).find((a) => a.id === p.art)?.name}` : ""}.`,
      "era",
    );
  }
}

/** Fighting a strong rival: their power, read if you can sense them. */
export function rivalActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  for (const p of l.people) {
    if (!p.alive || p.role !== "rival" || p.power === undefined) continue;
    const t = rivalTrait(p.trait);
    const read = sensed(l, p) ? `You can sense them: power ${rivalPower(p)} to your ${Math.round(c.rating())}.` : `They're beyond your reach (${metres(p.dist ?? 0)} away, you sense ${metres(senseRadius(l))}): you can't read their power.`;
    list.push({
      id: `rival:${p.id}`,
      group: "fight",
      label: `Face ${p.name}`,
      blurb: `${t ? `${t.name}: ${t.blurb} ` : ""}${read}`,
      cost: 1,
      can: () => (l.age < 10 ? "From age 10" : true),
      run: (c) => {
        const r = c.fight(rivalFoe(c, p), { lethal: 0.15, title: `Rival: ${p.name}` });
        p.bond = clamp(p.bond + (r.won ? 6 : -2));
        if (r.won) {
          l.flags.rivalWins = (l.flags.rivalWins ?? 0) + 1;
          l.renown += 3;
          // Beaten, they come back closer: they moved in to watch you.
          p.dist = Math.round((p.dist ?? 0) * 0.6);
        }
      },
    });
  }
  return list;
}
