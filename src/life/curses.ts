// Kakusei Life: curses (since 0.29). Lose to a god and live, and the god lays
// a curse on you from their own myth: the eagle at the liver, the boulder that
// rolls back, the venom dripping in your eyes, the long way home. Live it
// through, or break free; either way it leaves you a skill, and the worse the
// curse the better the skill. Breaking free leaves the stronger one. A god's
// curse is harder to break than a mortal curse-caster's, and leaves a better
// skill. The myths are public domain (Greek, Norse and Egyptian); Thoth's
// time-lost curse and the folk curses are told in Kakusei's own words.
import type { ActionDef, Ctx, Foe, Life } from "./core.ts";
import { clamp } from "./core.ts";
import { PLACES } from "./places.ts";
import { GODS } from "./skills-divine.ts";
import { abilityDef, lifeFx } from "./skills.ts";
import { gainAb } from "./systems.ts";
import { karma } from "./karma.ts";
import { nameGift } from "./names.ts";
import { noteChron } from "./chronicle.ts";
import { eraOf } from "./engine.ts";

import { CURSES, curseDef, cursesOf, godCurses, isGodCurse, skillLv, type CurseDef, type CurseOn } from "./curse-defs.ts";
export * from "./curse-defs.ts";

const MORTAL = CURSES.filter((d) => !isGodCurse(d));
const godName = (id: string) => (id === "mortal" ? "a curse-caster" : (GODS.find((g) => g.id === id)?.name ?? id));

// ---------------------------------------------------------------- laying a curse

/** Lays a curse on you. A curse you carry already only deepens: three more years to live through. */
export function layCurse(c: Ctx, id: string, by: string, why: string): boolean {
  const { l } = c;
  const d = curseDef(id);
  if (!d || !l.alive) return false;
  l.curses ??= [];
  const have = l.curses.find((x) => x.id === id);
  if (have) {
    have.left += 3;
    c.log(`${why} ${d.name} deepens: three more years before it would run its course (${have.left} left).`, "bad");
    return true;
  }
  // Resisting curses (skills that do) shortens one; it never stops a god's.
  const resist = clamp(lifeFx(l, "resist"), 0, 0.5);
  const years = Math.max(2, Math.round(d.years * (1 - resist * (isGodCurse(d) ? 0.3 : 0.6))));
  const on: CurseOn = { id, by, since: l.age, left: years, tries: 0 };
  if (d.year === "era") on.home = l.birthYear;
  l.curses.push(on);
  c.log(`${why} ${godName(by) === "a curse-caster" ? "A curse-caster" : godName(by)} laid a curse on you: ${d.name}. ${d.bite} Live it through (${years} years) or break free; either way it leaves you ${abilityDef(d.skill)?.name}.`, "bad");
  noteChron(l, `${godName(by) === "a curse-caster" ? "A curse-caster" : godName(by)} cursed you with ${d.name}.`, "deed");
  return true;
}

/** Lose to a god and live: the god lays a curse from their own myth (one you don't carry yet, if they have two). */
export function godCurse(c: Ctx, god: string) {
  const list = godCurses(god);
  if (!list.length) return;
  const fresh = list.filter((d) => !cursesOf(c.l).some((x) => x.id === d.id));
  const d = fresh.length ? c.pick(fresh) : c.pick(list);
  layCurse(c, d.id, god, `You lost to ${godName(god)}, and lived.`);
}

/** Tags of foes that can curse you when they beat you. */
const CASTER = ["curse", "hex", "malice"];

/**
 * After every fight (engine.ts): a curse-caster who beats you may curse you (35%), and someone you kill may spend
 * their last breath on you (3%, more the worse your karma).
 */
export function curseAfterFight(c: Ctx, foe: Foe, opts: { lethal: number; spar?: boolean; universal?: boolean }, r: { won: boolean; died?: boolean }) {
  const { l } = c;
  if (!l.alive || opts.spar || opts.universal || foe.kind === "god") return;
  const tags = foe.tags ?? [];
  if (!r.won && tags.some((t) => CASTER.includes(t)) && c.chance(0.35)) {
    const d = c.pick(MORTAL.filter((x) => x.id !== "dying-word"));
    layCurse(c, d.id, "mortal", `${foe.name} beat you, and cursed you as you lay there.`);
  } else if (r.won && opts.lethal >= 0.3 && c.chance(Math.min(0.12, 0.03 + Math.max(0, -(l.karma ?? 0)) / 1000))) {
    layCurse(c, "dying-word", "mortal", `${foe.name} cursed you with their last breath.`);
  }
}

// ---------------------------------------------------------------- ending a curse

/** Ends a curse: lifts its hold, gives back your own year, and leaves its skill (stronger for breaking it). */
export function endCurse(c: Ctx, id: string, how: "broke" | "lived") {
  const { l } = c;
  const d = curseDef(id);
  const on = cursesOf(l).find((x) => x.id === id);
  if (!d || !on) return;
  l.curses = cursesOf(l).filter((x) => x.id !== id);
  if (on.home !== undefined) {
    l.birthYear = on.home;
    c.log("You woke in your own year again. The years you were gone passed here too.", "good");
  }
  l.cursesEnded = [...(l.cursesEnded ?? []), { id, by: on.by, how, age: l.age }].slice(-40);
  const lv = skillLv(d, how);
  c.log(how === "broke" ? `You broke free of ${d.name}.` : `${d.name} ran its course: you lived it through.`, "good");
  gainAb(c, d.skill, how === "broke" ? "What you learned breaking it stayed with you." : "What it taught you stayed.", lv);
  if (how === "broke") gainAb(c, "cs-breaker", "Breaking a curse gets easier each time.");
  noteChron(l, how === "broke" ? `You broke ${d.name}.` : `You lived through ${d.name}.`, "deed");
}

/** People who'd weep for you (Hel's curse): everyone alive in your life, at 50 bond or more. */
const weepers = (l: Life) => l.people.filter((p) => p.alive);
const faithful = (l: Life) => l.people.some((p) => p.alive && p.bond >= 70);
/** The jars of red beer for the lioness: a hundred times your age, at least 800. */
export const beerCost = (l: Life) => Math.max(800, l.age * 100);
/** What the priests (or the wronged family) ask to take the curse off you. */
export const settleCost = (l: Life) => Math.max(500, l.age * 60);

/** Odds of breaking a curse with a test (curses that break by a fight or always break don't use this). */
export function breakOdds(l: Life, d: CurseDef, on: CurseOn): number {
  let p = (0.42 - d.sev * 0.06) * (isGodCurse(d) ? 1 : 1.6) * (d.hard ?? 1);
  p += (l.stats[d.stat] ?? 0) / 400;
  p += Math.min(0.25, on.tries * 0.05);
  p += clamp(lifeFx(l, "resist"), 0, 0.5) * 0.2;
  p += Math.min(0.15, (abilityLv(l, "cs-breaker") * 0.015));
  if (d.help === "faithful" && faithful(l)) p += 0.25;
  if (d.help === "karma") p += clamp((l.karma ?? 0) / 200, -0.15, 0.2);
  if (d.help === "favour") p += Math.min(0.2, (l.favour?.[d.id === "noday" ? "thoth" : on.by] ?? 0) / 300);
  if (d.year === "wander" || d.year === "era") p += Math.min(0.2, (l.age - on.since) * 0.03);
  return clamp(p, 0.03, 0.9);
}

const abilityLv = (l: Life, id: string) => l.abilities.find((a) => a.id === id)?.lv ?? 0;

/** Why a curse can't be tried this year, or true. */
function canBreak(c: Ctx, d: CurseDef, on: CurseOn): true | string {
  const { l } = c;
  if (on.tried === c.year) return "Once a year";
  if (d.help === "people") {
    const ws = weepers(l);
    if (ws.length < 3) return "Fewer than three people in your life";
    const dry = ws.filter((p) => p.bond < 50);
    if (dry.length) return `${dry[0].name} wouldn't weep for you (bond ${Math.round(dry[0].bond)} of 50)`;
  }
  if (d.id === "eye" && l.money < beerCost(l)) return `Red beer costs ${beerCost(l)}`;
  if ((d.id === "necklace" || d.id === "blood-grudge") && l.money < settleCost(l)) return `It costs ${settleCost(l)}`;
  if (d.help === "karma" && d.id === "heart" && (l.karma ?? 0) < 20) return `Karma ${l.karma ?? 0} of 20`;
  return true;
}

/** The actions to break each curse on you (the Gods tab's Curses). */
export function curseActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  for (const on of cursesOf(l)) {
    const d = curseDef(on.id);
    if (!d) continue;
    const always = d.help === "name" || d.help === "giveback" || d.id === "eye" || d.help === "people";
    const odds = d.trial || always ? "" : ` About ${Math.round(breakOdds(l, d, on) * 100)}%.`;
    list.push({
      id: `curse:break:${d.id}`,
      group: "gods",
      label: `Break ${d.name}`,
      blurb: `${d.breakWay}${odds} Once a year. Breaking it leaves you ${abilityDef(d.skill)?.name} at level ${skillLv(d, "broke")}; living it through, at level ${skillLv(d, "lived")}.`,
      cost: d.trial ? 3 : 2,
      can: () => canBreak(c, d, on),
      run: (c) => {
        const me = cursesOf(c.l).find((x) => x.id === d.id);
        if (!me) return;
        me.tried = c.year;
        if (tryBreak(c, d, me)) endCurse(c, d.id, "broke");
        else {
          me.tries++;
          c.log(`${d.name} holds. Each try teaches you something about it.`, "bad");
        }
      },
    });
  }
  return list;
}

/** One try at breaking a curse: true if it breaks. */
function tryBreak(c: Ctx, d: CurseDef, on: CurseOn): boolean {
  const { l } = c;
  if (d.trial) {
    const r = c.fight(
      { name: d.trial.name, rating: c.rating() * d.trial.mult, tags: d.trial.tags, moves: d.trial.moves, speed: 1.1, kind: "being" },
      { lethal: 0.15, title: `${d.trial.name}: break ${d.name}` },
    );
    return r.won && l.alive;
  }
  switch (d.help) {
    case "people":
      c.log("Everyone you know wept for you, every one of them.", "good");
      return true;
    case "name": {
      const gift = nameGift(l.family);
      if (gift) l.abilities = l.abilities.filter((a) => a.id !== gift.id);
      l.flags.nameGiven = 1;
      c.log(`You told Isis your secret name.${gift ? ` ${gift.name} left you with it.` : ""}`, "bad");
      return true;
    }
    case "giveback":
      if (d.id === "ring") {
        karma(c, -3);
        c.log("You gave the ring away. Someone else carries it now.", "bad");
      } else {
        c.add("mind", -10);
        c.log("You put the book back in its tomb. Some of what it taught you went with it.", "bad");
      }
      return true;
    case "pieces": {
      const found = c.int(2, 4) + (c.chance(lifeFx(l, "luck") + l.stats.mind / 300) ? 1 : 0);
      on.n = Math.min(14, (on.n ?? 0) + found);
      c.log(`You searched and found ${found} more of the pieces: ${on.n} of 14.`, on.n >= 13 ? "good" : undefined);
      return on.n >= 13;
    }
  }
  if (d.id === "eye") {
    l.money -= beerCost(l);
    c.log(`You paid ${beerCost(l)} for jars of beer dyed red. The lioness drank it all, slept, and woke calm.`, "good");
    return true;
  }
  if (d.id === "necklace" || d.id === "blood-grudge") {
    l.money -= settleCost(l);
    c.log(`You paid ${settleCost(l)}.`);
  }
  return c.chance(breakOdds(l, d, on));
}

// ---------------------------------------------------------------- each year

/** A cursed year (engine.ts year): what each curse does, and the years count down to living it through. */
export function curseYear(c: Ctx) {
  const { l, w } = c;
  for (const on of [...cursesOf(l)]) {
    const d = curseDef(on.id);
    if (!d || !l.alive) continue;
    switch (d.year) {
      case "eagle":
        l.stats.health = Math.max(10, l.stats.health - 30);
        c.log("The eagle came again, as it does every year.", "bad");
        break;
      case "venom":
        if (c.chance(faithful(l) ? 0.15 : 0.35)) {
          l.stats.health = Math.max(5, l.stats.health - 20);
          c.log("The bowl spilled, and the venom fell in your eyes. You writhed, and the ground shook.", "bad");
        }
        break;
      case "burn":
        l.stats.health = Math.max(5, l.stats.health - 10);
        break;
      case "heart":
        if ((l.karma ?? 0) < 0) {
          l.stats.health = Math.max(5, l.stats.health - 15);
          c.log("Your heart weighed on you, heavy with wrong.", "bad");
        }
        break;
      case "ruin":
      case "book": {
        const near = l.people.filter((p) => p.alive && p.role !== "mother" && p.role !== "father");
        if (near.length && c.chance(d.year === "book" ? 0.12 : 0.08)) {
          const p = c.pick(near);
          p.bond = Math.max(0, p.bond - 25);
          c.log(`Ruin fell on your ${p.role} ${p.name}, and they knew it came from you.`, "bad");
        }
        break;
      }
      case "wander": {
        const spots = (PLACES[l.world] ?? []).filter((p) => p.id !== l.place);
        if (spots.length) {
          const to = c.pick(spots);
          l.place = to.id;
          c.log(`The sea threw you ashore at ${to.name}, a long way from home.`, "bad");
        }
        break;
      }
      case "era": {
        const now = eraOf(w, l.birthYear + l.age);
        const eras = w.eras.filter((e) => e !== now);
        if (eras.length) {
          const e = c.pick(eras);
          l.birthYear = e.from + c.int(0, 20) - l.age;
          c.log(`You woke in another age: ${e.name}.`, "bad");
          for (const p of l.people) if (p.alive) p.bond = Math.max(0, p.bond - 8);
        }
        break;
      }
      case "battle":
      case "hunt": {
        if (l.battle || l.pending) break;
        const lioness = d.year === "hunt";
        const r = c.fight(
          lioness
            ? { name: "Sekhmet, the Eye of Ra", rating: c.rating() * 1.05, tags: ["divine", "beast"], moves: ["maul", "gnash", "smite"], speed: 1.2, kind: "being" }
            : { name: "The fallen of the endless field", rating: c.rating() * 0.95, tags: ["divine"], moves: ["heavy", "steel-flurry"], kind: "being" },
          { lethal: lioness ? 0.2 : 0, title: lioness ? "The lioness found you" : "The battle that never ends" },
        );
        if (!lioness && !r.won) c.log("You fell on the endless field, and rose again that night.", "bad");
        break;
      }
    }
    if (!l.alive) return;
    const me = cursesOf(l).find((x) => x.id === on.id);
    if (!me) continue;
    me.left--;
    if (me.left <= 0) endCurse(c, d.id, "lived");
  }
}
