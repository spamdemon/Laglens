// Kakusei Life: the engine. A life is plain JSON; every call takes one,
// copies it, and hands back the new one with what happened (log lines and
// fights). Same seed, same choices, same life.
import {
  childCap,
  RARITY_NAME,
  clamp,
  SKILLS,
  step,
  tierOf,
  TIER_AT,
  WILLS,
  type ActionDef,
  type Ctx,
  type Era,
  type FightOpts,
  type FightReport,
  type FightState,
  type Foe,
  type Item,
  type Life,
  type LifeEvent,
  type LogLine,
  type Needs,
  type Origin,
  type Person,
  type Race,
  type Role,
  type SkillId,
  type StatId,
  type TechDef,
  type Tone,
  type WillId,
  type World,
  type WorldId,
} from "./core.ts";
import { blowCap, isAnimal } from "./core.ts";
import { afterFight, feel, NATURES, personFoe, remember, withNature, type NatureId } from "./natures.ts";
import { lineYear } from "./bloodlines.ts";
import { v30AfterFight } from "./v30.ts";
import { EXAM_EVENT } from "./tomeking.ts";
import { ENCOUNTER_EVENT, startEncounter } from "./encounters.ts";
import { spoilsExtras, spoilsYear, takeSpoilsIn } from "./spoils.ts";
import { chapterCheck, inherit, noteChron } from "./chronicle.ts";
import { COMMON_EVENTS } from "./common.ts";
import { MORAL_EVENTS } from "./karma.ts";
import { favourFor, favourYear } from "./divine.ts";
import { INTRUDER_MULT, intrudeYear } from "./intrude.ts";
import { jobActions, jobYear } from "./jobs.ts";
import { curseActions, curseAfterFight, cursedBarren, curseYear } from "./curses.ts";
import { ageless, canLinger, deathDenied, ghost, keepsYouth, livedOutDays, noChildren, oldAgeJump, PACT_EVENT, PRISON_EVENT, riseAsSpirit, sealFoe, soulOwed, SPIRIT_KEEP, undyingActions, undyingMult, undyingYear } from "./undying.ts";
import { sealActions, sealedYear, sealMult } from "./sealing.ts";
import { BECOMING_EVENT, becomingActions, becomingMult, becomingYear } from "./becomings.ts";
import { counselYear, DEVOUR_EVENT, omen, storyYear } from "./story.ts";
import { SUBMIT_EVENT, teamYear } from "./team.ts";
import { UNMAKE_EVENT } from "./unmake.ts";
import { livedOf, livedYear, overreach, reckonActions, reckonYear, tallyFight } from "./reckoning.ts";
import { challengeBlock, challengeDef, cleanChallenges, CRUEL, hasChallenge } from "./challenges.ts";
import { applyBirth } from "./origins.ts";
import { houseFor, NAME_RARITY_NAME, nameGift, nameRarity } from "./names.ts";
import { branchText, rollBranch } from "./whatif.ts";
import { cleanBranch } from "./en.ts";
import { applyCustom, applyIsekai, type Isekai } from "./starts.ts";
import { AFTERLIVES, beginAfter, chooseBoon, takeTrial } from "./legacy.ts";
import { raceExists } from "./races.ts";
import { ELEM_MAX, rollElements, seedOf, type ElementId } from "./elements.ts";
import { bornAffinity } from "./undying.ts";
import { folkOf } from "./folk.ts";
import { keepNotice, noticeOf } from "./notices.ts";
import type { Spun } from "./spin.ts";
import { foeSpell, pickSpell, spellPower, spellsKnown, spend, tickSpells, type Spell } from "./spells.ts";
import { WORLDS } from "./worlds/index.ts";
import { abilityDef, lifeFx, raceOk, rarityIndex } from "./skills.ts";
import { hasCond, healthCap, injuryOf, newWound, woundFactor } from "./body.ts";
import { rankIndex, rankOf, SCALE, soulMult } from "./universe.ts";
import { capPoints, growthOf, pushPeak, surge, talentOf } from "./mult.ts";
import { INBORN_ODDS, pickInborn } from "./arts.ts";
import { rivalYear } from "./rivals.ts";
import { flowSpan, scenarioYear, SCENARIO_EVENTS } from "./worldways.ts";
import { raceGifts, resolveRace } from "./races.ts";
import { auto as autoOf, finalState, makeBattle, RISE_EDGE, takeable as takeableMoves, turn as turnOf, type Battle, type Resume } from "./battle.ts";
import { mapActions } from "./maps.ts";
import { farActions } from "./legends.ts";
import { MISSION_EVENT, missionActions, officeYear } from "./missions.ts";
import {
  birth,
  blow,
  TITLES,
  careMult,
  childOf,
  closeFight,
  dangerMult,
  armorOf,
  dressFoe,
  populationTier,
  extraActions,
  gainAb,
  healBonus,
  illnessMult,
  kitFor,
  openFight,
  ownLv,
  settleExtras,
  soulCarry,
  statGain,
  tryRevive,
  upgrade,
  xpAb,
  yearly,
} from "./systems.ts";
import { threadYear } from "./threads.ts";
import { CAST40_EVENT, castYear, oldAt } from "./cast40.ts";
import { WALL_EVENT, wallActions, wallCap } from "./walls.ts";
import { regimenActions, regimenMult } from "./regimens.ts";
import { realmMult } from "./realms.ts";
import { THREAD_EVENTS, THREADS } from "./threads-all.ts";

export const LOG_KEPT = 1500;
/** How old age ends a life; a Last Ember doesn't flare against it. */
const OLD_AGE = ["you died peacefully in your sleep.", "old age, at last.", "your heart stopped one quiet morning."];
/** Ages the Coiled Serpent remembers, for looping back; the last few are kept. */
export const ANCHOR_AGES = [6, 12, 18, 25, 35, 50, 65, 80, 100, 150, 200, 300];
export const ANCHORS_KEPT = 5;

export function world(id: WorldId): World {
  const w = WORLDS.find((x) => x.id === id);
  if (!w) throw new Error(`No world ${id}`);
  return w;
}

export const yearOf = (l: Life) => l.birthYear + l.age;

export function eraOf(w: World, year: number): Era {
  let e = w.eras[0];
  for (const x of w.eras) if (year >= x.from) e = x;
  return e;
}

export const raceOf = (l: Life, w: World): Race => resolveRace(w, l.race);
export const originOf = (l: Life, w: World): Origin => w.origins.find((o) => o.id === l.origin) ?? w.origins[0];
export const techDef = (w: World, id: string): TechDef | undefined => w.techs.find((t) => t.id === id);

/** How grown the body is: power waits for it. */
export function maturity(l: Life, w: World): number {
  const m = raceOf(l, w).mature ?? 16;
  if (l.age >= m) return 1;
  return 0.12 + 0.88 * Math.pow(l.age / m, 1.3);
}

/** Old age, slowly. Long-lived races keep their prime for centuries. */
export function decline(l: Life, w: World): number {
  // The Blood and Pact roads, and spirits, stop the years wearing you down.
  if (keepsYouth(l)) return 1;
  const span = lifespan(l, w);
  const start = span * 0.6;
  if (l.age <= start) return 1;
  return Math.max(0.35, 1 - (l.age - start) / (span * 0.8));
}

export function lifespan(l: Life, w: World): number {
  // Each world's years wear a body at their own pace (worldways.ts).
  return Math.max(20, Math.round(flowSpan(w.id, raceOf(l, w).lifespan + (l.flags.lifespan ?? 0) + Math.round(lifeFx(l, "life")))));
}

export function tierCap(l: Life): number {
  // A young body holds you back; once grown, the divine and a Breach of the world's ceiling have no top rung.
  // Since 0.36 every world's wall holds too, until you're past it its own way (walls.ts).
  const young = childCap(l.age, l.flags.prodigy ?? 0);
  const wall = wallCap(l);
  if (young < 10) return Math.min(young, wall);
  return Math.min(wall, l.traits.includes("divine") || l.abilities?.some((a) => a.id === "unceilinged") ? 11 : 10);
}

/** Power before the young-body cap: what training has built. */
export function rawRating(l: Life, w: World): number {
  const s = l.stats;
  const W = w.weights;
  const base = (s.body * W.body + s.spirit * W.spirit + s.control * W.control + s.mind * W.mind) * 3;
  let tech = 0;
  for (const t of l.techs) {
    const d = techDef(w, t.id);
    if (d) tech += d.power * (0.25 + (0.75 * t.mastery) / 100);
  }
  const awake = (k: WillId) => l.will.awake.includes(k);
  const will = (awake("iron") ? l.will.iron * 0.3 : 0) + (awake("sense") ? l.will.sense * 0.2 : 0) + (awake("crown") ? l.will.crown * 0.3 : 0);
  const skill = l.skills.fightiq * 0.5 + l.skills.shift * 0.4 + l.skills.pain * 0.2 + l.presence * 0.15;
  // Skills, traits and gifts: a little each, more for rare ones and high levels.
  let abil = 0;
  for (const a of l.abilities ?? []) {
    const d = abilityDef(a.id);
    // A skill from one world keeps that world's scale wherever you take it (since 0.26).
    const home = d?.worlds?.length === 1 ? d.worlds[0] : undefined;
    const keep = home && home !== l.world ? SCALE[home] / SCALE[l.world] : 1;
    if (d && !(a.id === "calamity-core" && (l.flags.seal ?? 0) > 0)) abil += (rarityIndex(d.rarity) + 1) * a.lv * 0.4 * keep;
  }
  const mult = l.potential * (w.hooks?.mult?.(l) ?? 1) * woundFactor(l) * undyingMult(l) * sealMult(l) * becomingMult(l) * regimenMult(l) * realmMult(l);
  return (base + tech + will + skill + abil) * mult * maturity(l, w) * decline(l, w);
}

/** Power on the one ladder every world shares: this world's rating times its scale, times the soul's weight. */
export function universal(l: Life): number {
  const w = world(l.world);
  return rating(l, w) * SCALE[w.id] * soulMult(l);
}

/** The best this life ever reached on the one ladder. */
export const bestUniversal = (l: Life) => Math.max(l.best?.universal ?? 0, (l.best?.rating ?? 0) * SCALE[l.world] * soulMult(l));

export function rating(l: Life, w: World): number {
  const r = rawRating(l, w);
  const cap = tierCap(l);
  // Power brought through the wall from another world counts as it was, past this world's ceiling, hurt by wounds like the rest.
  // An intruder's power doesn't all come through: the world holds back a quarter until it accepts them.
  const held = l.intruder && l.intruder.world === l.world ? INTRUDER_MULT : 1;
  // Growth (people, breakthroughs, surges, forms) multiplies past the world's ceiling, like a world's
  // scale does on the one ladder; a young body still holds all of it back.
  const g = growthOf(l).total;
  const own = cap >= 11 ? r * g : cap < 10 ? Math.min(r * g, TIER_AT[cap] - 1) : Math.min(r, TIER_AT[10] - 1) * g;
  return (own + (l.foreign ?? 0) * woundFactor(l)) * held;
}

export const tier = (l: Life, w: World) => tierOf(rating(l, w), l.traits.includes("divine"));

export function tierName(w: World, t: number): string {
  if (t >= 11) return w.divine ?? w.tiers[9];
  return w.tiers[clamp(t, 1, 10) - 1];
}

/** How this person's power reads in their world. */
export function reading(l: Life, w: World): string {
  const r = rating(l, w);
  return w.reading ? w.reading(r, l) : tierName(w, tierOf(r, l.traits.includes("divine")));
}

/** "(+2.4 body)", or that there's nothing left to gain. */
export const gained = (g: number, what: string) => (g < 0.05 ? `(your ${what} is at its peak)` : `(+${g.toFixed(1)} ${what})`);

/** Action points a year: 1 for the very young, 2 for children, 4 from 13, 6 from 18, plus what skills add; never more than 30. */
export function apFor(l: Life): number {
  if (l.age < 6) return 1;
  const base = l.age < 13 ? 2 : l.age < 18 ? 4 : 6;
  return capPoints(Math.max(1, base + Math.round(lifeFx(l, "ap")) - (injuryOf(l) > 0 ? 1 : 0) - (hasCond(l, "exhausted") ? 1 : 0)));
}

/** Social points a year, for time with people and deeds for them: 1, 2 for children, 3 from 13, plus what skills add. Never more than 30. */
export function spFor(l: Life): number {
  return capPoints(Math.max(1, (l.age < 6 ? 1 : l.age < 13 ? 2 : 3) + Math.round(lifeFx(l, "social"))));
}

/** Free training sessions a year, from skills like Drill Book. Never more than 30. */
export const freeSessions = (l: Life) => capPoints(Math.max(0, Math.round(lifeFx(l, "drill"))));
/** Free sessions still to use this year. */
export const freeLeft = (l: Life, year: number) => Math.max(0, freeSessions(l) - (l.flags.freeYear === year ? (l.flags.freeUsed ?? 0) : 0));
/** Training and skill practice can use a free session. */
export const isTraining = (a: { id: string; group: string }) => a.group === "train" || a.id.startsWith("ab:");
const isFreeSession = (l: Life, a: { id: string; group: string; cost: number }, year: number) => a.cost > 0 && isTraining(a) && freeLeft(l, year) > 0;

/** Social actions spend social points; everything else spends action points. */
export const isSocial = (a: { group: string }) => a.group === "people";
const pointsFor = (l: Life, a: { group: string }) => (isSocial(a) ? (l.sp ?? 0) : l.ap);

// ------------------------------------------------------------------ context

const ALL_EVENTS = (w: World): LifeEvent[] => [...COMMON_EVENTS, ...MORAL_EVENTS, DEVOUR_EVENT, SUBMIT_EVENT, UNMAKE_EVENT, PRISON_EVENT, PACT_EVENT, BECOMING_EVENT, WALL_EVENT, MISSION_EVENT, ENCOUNTER_EVENT, EXAM_EVENT, CAST40_EVENT, ...w.events, ...SCENARIO_EVENTS, ...THREAD_EVENTS];

function makeCtx(l: Life, out: { lines: LogLine[]; fights: FightReport[] }): Ctx {
  const w = world(l.world);
  const c: Ctx = {
    l,
    w,
    get year() {
      return yearOf(l);
    },
    rand() {
      const [s, r] = step(l.rng);
      l.rng = s;
      return r;
    },
    chance: (p) => c.rand() < p,
    int: (lo, hi) => lo + Math.floor(c.rand() * (hi - lo + 1)),
    pick: (a) => a[Math.floor(c.rand() * a.length)],
    log(text, tone = "plain") {
      const line = { age: l.age, year: yearOf(l), text, tone };
      l.log.push(line);
      out.lines.push(line);
      if (tone === "power" || tone === "death") noteChron(l, text, tone);
    },
    gain(stat, base) {
      if ((stat === "spirit" || stat === "control") && l.flags.noEnergy) return 0;
      let eff = l.potential;
      const sk = l.skills;
      if (stat === "body") eff *= (1 + (sk.weights / 100) * 0.6) * (l.flags.bodyGain ?? 1);
      if (stat === "spirit") eff *= (1 + (sk.breath / 100) * 0.4) * c.w.energy.ease;
      if (stat === "control") eff *= (1 + (sk.stillness / 100) * 0.5) * c.w.energy.ease;
      if (stat === "mind") eff *= 1 + (sk.study / 100) * 0.5;
      const mentor = c.person("mentor");
      if (mentor?.alive && mentor.bond >= 40) eff *= 1.25;
      if (injuryOf(l) > 0) eff *= 0.6;
      if (stat === "body" && l.age < 10) eff *= 0.6;
      if (stat !== "health" && stat !== "mood") eff *= statGain(l, stat);
      if (stat !== "health" && stat !== "mood" && stat !== "charm") eff *= talentOf(l);
      eff *= decline(l, c.w);
      const before = l.stats[stat];
      const full = base * eff * (0.7 + c.rand() * 0.6);
      l.stats[stat] = clamp(before + full * Math.max(0.03, 1 - before / 110));
      const got = l.stats[stat] - before;
      // Training is never wasted: half of it (all of it at the peak) fills the breakthrough bar, from 13.
      if (stat !== "health" && stat !== "mood" && stat !== "charm") pushPeak(c, before >= 75 ? full : full * 0.5);
      return got;
    },
    add(stat, d) {
      if ((stat === "spirit" || stat === "control") && l.flags.noEnergy) return;
      l.stats[stat] = clamp(l.stats[stat] + d);
    },
    skill(id, base) {
      const before = l.skills[id];
      l.skills[id] = clamp(before + base * Math.sqrt(l.potential) * (1 + lifeFx(l, "skill")) * (0.7 + c.rand() * 0.6) * Math.max(0.05, 1 - before / 120));
      return l.skills[id] - before;
    },
    learn(id, mastery = 0) {
      if (c.has(id)) return false;
      const d = techDef(c.w, id);
      const founded = !!d?.invented && d.invented > yearOf(l);
      l.techs.push({ id, mastery, ...(founded ? { founded: true } : {}) });
      return true;
    },
    has: (id) => l.techs.some((t) => t.id === id),
    mastery: (id) => l.techs.find((t) => t.id === id)?.mastery ?? 0,
    practise(id, base = 12) {
      c.learn(id);
      const t = l.techs.find((x) => x.id === id)!;
      const d = techDef(c.w, id);
      if (t.mastery >= 100) return 0;
      let eff = (1 + (l.skills.shift / 100) * 0.4) * (1 + (l.skills.study / 100) * 0.25) * Math.sqrt(l.potential) * (1 + lifeFx(l, "tech"));
      if (c.person("mentor")?.alive) eff *= 1.2;
      if (t.founded) eff *= 0.5;
      if (d?.kind === "affinity" && d.needs.affinity && !l.affinity.includes(d.needs.affinity)) eff *= 0.5;
      const before = t.mastery;
      t.mastery = clamp(before + (base * eff * (0.7 + c.rand() * 0.6)) / (d?.difficulty ?? 2));
      if (t.mastery >= 100 && before < 100 && d) {
        if (t.founded) {
          c.log(`You created ${d.name}, ${d.invented! - yearOf(l)} years before anyone else in this world would have.`, "power");
          l.renown += 15;
        } else c.log(`You mastered ${d.name}.`, "power");
      }
      return t.mastery - before;
    },
    trait: (t) => l.traits.includes(t),
    addTrait(t) {
      if (!l.traits.includes(t)) l.traits.push(t);
    },
    dropTrait(t) {
      l.traits = l.traits.filter((x) => x !== t);
    },
    flag: (k) => l.flags[k] ?? 0,
    setFlag(k, v) {
      l.flags[k] = v;
    },
    person: (role) => l.people.find((p) => p.role === role && p.alive) ?? l.people.find((p) => p.role === role),
    addPerson(role, over = {}) {
      const gender = over.gender ?? (c.chance(0.5) ? "f" : "m");
      // A first name nobody in this life already has, while there are any left.
      const taken = new Set([l.name, ...l.people.map((p) => p.name.split(" ")[0])]);
      const unused = (names: string[]) => (names.some((n) => !taken.has(n)) ? names.filter((n) => !taken.has(n)) : names);
      // Partners and friends can be of any people in this world.
      const peoples = c.w.races.filter((r) => r.weight > 0);
      const race = (role === "partner" || role === "friend") && peoples.length > 1 && !over.race ? weighted(c, peoples).id : undefined;
      const p: Person = {
        id: `p${l.people.length + 1}-${Math.floor(c.rand() * 1e6)}`,
        name: `${c.pick(unused(c.w.names[gender]))}${role === "mother" || role === "father" || role === "sibling" || role === "child" ? "" : ` ${c.pick(c.w.names.family)}`}`,
        role,
        gender,
        age: 0,
        bond: 50,
        alive: true,
        ...(race && race !== "human" ? { race } : {}),
        ...over,
      };
      l.people.push(p);
      return p;
    },
    rating: () => rating(l, c.w),
    tier: () => tier(l, c.w),
    foe(t, kind, name) {
      const tt = clamp(t, 1, 11);
      const lo = TIER_AT[tt - 1];
      const hi = tt >= 11 ? lo * 1.6 : TIER_AT[tt];
      const band = tt <= 3 ? 0 : tt <= 6 ? 1 : tt <= 8 ? 2 : 3;
      // Since 0.28 every one of them is someone: a nature that changes how they fight and talk.
      const dressed = dressFoe(c, { name: name ?? c.pick(c.w.foes[band]), rating: Math.max(8, lo + (hi - lo) * (0.15 + c.rand() * 0.7)), kind: kind ?? c.w.foeKind }, tt);
      return isAnimal(dressed) ? dressed : withNature(dressed);
    },
    local(kind, name, lift = 0) {
      return c.foe(populationTier(c.rand(), eraOf(c.w, yearOf(l)).danger, lift), kind, name);
    },
    strongest(kind, name, looks = 6) {
      const want = tier(l, c.w) + 1;
      let best = 1;
      for (let i = 0; i < looks; i++) {
        const t = populationTier(c.rand(), eraOf(c.w, yearOf(l)).danger);
        if (Math.abs(t - want) < Math.abs(best - want) || (Math.abs(t - want) === Math.abs(best - want) && t > best)) best = t;
      }
      return c.foe(best, kind, name);
    },
    fight: (foe, opts) => {
      // Cruel World (challenges.ts, since 0.33): everyone you fight is a quarter stronger.
      if (!opts.spar && hasChallenge(l, "cruel")) foe = { ...foe, rating: foe.rating * CRUEL };
      // A turn-based fight already fought: finish it as this fight.
      const done = c.done?.shift();
      let r: FightReport;
      if (done) r = finishBattle(c, foe, opts, done);
      // Finding out what an action leads to: stop at the fight, and fight it turn by turn.
      else if (c.probe && l.alive && !l.battle) {
        const o = openFightState(c, foe, opts);
        throw new Suspend(foe, opts, o);
      } else r = fight(c, foe, opts);
      // A curse-caster who beats you may curse you (curses.ts, since 0.29).
      curseAfterFight(c, foe, opts, r);
      // How it went, by kind, for the run report (reckoning.ts, since 0.33).
      tallyFight(l, foe, opts, r);
      // Who beat you, for the playtest notes (since 0.29): the last five, sparring aside.
      if (!r.won && !opts.spar) l.lostTo = [...(l.lostTo ?? []), { foe: foe.name, age: l.age }].slice(-5);
      return r;
    },
    ask(event, text, options, data) {
      l.pending = { event, text, options, ...(data ? { data } : {}) };
    },
    awaken(k, why) {
      if (l.will.awake.includes(k)) return;
      l.will.awake.push(k);
      l.will[k] = Math.max(l.will[k], 5);
      c.log(`${why} ${WILLS.find((x) => x.id === k)!.name} woke in you.`, "power");
    },
    die(cause) {
      if (!l.alive) return;
      // A death hidden outside the body turns the blow aside (undying.ts).
      if (deathDenied(c, cause)) return;
      // A Last Ember carried in flares once (since 0.31), but not against old age.
      if (l.flags.ember && !l.flags.emberBurnt && !OLD_AGE.includes(cause)) {
        l.flags.emberBurnt = 1;
        l.stats.health = 1;
        c.log(`That should have killed you (${cause.replace(/\.$/, "")}). The Last Ember you carried flared and burnt out: you're alive, at 1 health.`, "power");
        return;
      }
      l.alive = false;
      l.cause = cause;
      l.stats.health = 0;
      l.pending = null;
      c.log(`You died at ${l.age}: ${cause}`, "death");
    },
    wound(sev, part, kind) {
      const wd = newWound(l, sev, () => c.rand(), part, kind);
      l.wounds.push(wd);
      if (l.wounds.filter((x) => x.kind === "scar").length > 4) l.wounds.splice(l.wounds.findIndex((x) => x.kind === "scar"), 1);
      l.stats.health = Math.min(l.stats.health, healthCap(l));
      return wd;
    },
    cond(id, years) {
      const have = l.conditions.find((x) => x.id === id);
      if (have) have.years = years === 0 || have.years === 0 ? 0 : Math.max(have.years, years);
      else l.conditions.push({ id, years });
    },
    hasCond: (id) => hasCond(l, id),
    ab: (id) => ownLv(l, id),
    gainAb: (id, why, lv) => gainAb(c, id, why, lv),
    xpAb: (id, n, taughtTo) => xpAb(c, id, n, taughtTo),
    fights: out.fights,
    data: {},
  };
  return c;
}

export function run(life: Life, f: (c: Ctx) => void): Result {
  return runOut(life, (c) => f(c));
}

function runOut(life: Life, f: (c: Ctx, out: { lines: LogLine[]; fights: FightReport[] }) => void): Result {
  const l: Life = upgrade(structuredClone(life));
  const out = { lines: [] as LogLine[], fights: [] as FightReport[] };
  const c = makeCtx(l, out);
  f(c, out);
  settle(c);
  return { life: l, lines: out.lines, fights: out.fights };
}

// ------------------------------------------------------------------ turn-based fights (since 0.27)

/** Thrown when an action reaches a fight you'll fight yourself: the fight's start, after skills, gear and seals. */
class Suspend {
  foe: Foe;
  opts: FightOpts;
  o: Opened;
  constructor(foe: Foe, opts: FightOpts, o: Opened) {
    this.foe = foe;
    this.opts = opts;
    this.o = o;
  }
}

/** Big fights stop and wait for your moves (the Fight tab's switch; on for new lives in the app). */
const manual = (l: Life) => l.flags.manual === 1;

/** Puts a life back the way it was, in place (the context keeps a hold of the object). */
function restore(l: Life, from: Life) {
  for (const k of Object.keys(l)) delete (l as unknown as Record<string, unknown>)[k];
  Object.assign(l, structuredClone(from));
}

/**
 * Runs `body` (an action or an answer) finding out whether it leads to a
 * fight you'd fight yourself. If it does, the life goes back to how it was
 * before `body`, with the fight waiting in `l.battle`; once the fight is over
 * `body` runs again from the same dice, and the fight hands it its result.
 * Returns whether it stopped at a fight.
 */
function probeRun(c: Ctx, out: { lines: LogLine[]; fights: FightReport[] }, resume: Resume, body: (c: Ctx) => void, done: Battle[] = []): boolean {
  const l = c.l;
  const before = structuredClone(l);
  const lines = out.lines.length;
  const fights = out.fights.length;
  c.probe = true;
  c.done = done.map((b) => structuredClone(b));
  try {
    body(c);
    return false;
  } catch (e) {
    if (!(e instanceof Suspend)) throw e;
    const said = out.lines.slice(lines);
    const atFight = l.rng;
    // The battle starts from the life as it is at the fight (hurt, tired, whatever came before).
    const b = makeBattle(c, e.foe, e.opts, openingOf(e.o), { ...resume, done: done.map((x) => structuredClone(x)) });
    // What led up to it shows at the top of the fight.
    b.log.unshift(...said.slice(-4).map((x) => ({ t: 0, text: x.text, ...(x.tone ? { tone: x.tone } : {}) })));
    restore(l, before);
    l.rng = atFight;
    out.lines.length = lines;
    out.fights.length = fights;
    l.battle = b;
    c.log(`A fight: ${e.foe.name}. Pick your moves.`, "bad");
    if (b.over) endBattle(c, out);
    return true;
  } finally {
    c.probe = false;
    delete c.done;
  }
}

export const openingOf = (o: Opened) => ({ st: o.st, me: o.me, mySpeed: o.mySpeed, myT: o.myT, foeT: o.foeT, uni: o.uni, start: o.start, crit: o.kit.crit, first: o.kit.first || !o.foeFirst });

/**
 * A fight turn by turn with no action behind it (the preview's sample god fight, since 0.28): it waits for your
 * moves when the life plays turn by turn, and once played out it ends on its own, with nothing to go back to.
 */
export function startBattle(life: Life, foe: Foe, opts: FightOpts): Result {
  return runOut(life, (c, out) => {
    if (!probeRun(c, out, { kind: "act", id: "", rng: c.l.rng, label: opts.title ?? foe.name }, (cc) => void cc.fight(foe, opts))) return;
  });
}

/** A whole turn-based fight, played out with the moves Auto picks (tests and the playtest bot). */
export function battleThrough(life: Life, foe: Foe, opts: FightOpts): Result {
  return runOut(life, (c) => {
    const o = openFightState(c, foe, opts);
    const b = makeBattle(c, foe, opts, openingOf(o), { kind: "act", id: "", rng: c.l.rng });
    if (!b.over) autoOf(c, b);
    finishBattle(c, foe, opts, b);
  });
}

/** The action or answer that started a fight, as code to run again. */
function resumeBody(c: Ctx, r: Resume): ((c: Ctx) => void) | null {
  if (r.kind === "act") {
    const a = actionDefs(c).find((x) => x.id === r.id);
    return a ? (cc) => a.run(cc) : null;
  }
  const ev = ALL_EVENTS(c.w).find((e) => e.id === r.event);
  const ch = ev?.choices?.find((x) => x.id === r.id);
  if (!ch) return null;
  return (cc) => {
    cc.data = r.data ?? {};
    ch.run(cc);
  };
}

/** The fight is over: run what started it again, with this fight (and any before it) as their results. */
function endBattle(c: Ctx, out: { lines: LogLine[]; fights: FightReport[] }) {
  const l = c.l;
  const b = l.battle;
  if (!b) return;
  const r = b.resume;
  const done = [...(r.done ?? []), b];
  l.battle = null;
  const body = resumeBody(c, r);
  if (!body) {
    // Nothing to go back to (a save from another version): finish it on its own.
    finishBattle(c, b.foe, b.opts, b);
    return;
  }
  l.rng = r.rng;
  if (probeRun(c, out, r, body, done)) return;
  if (r.kind === "act" && l.alive) favourFor(c, r.id);
  offerSpoils(c, done);
}

/** The end of a turn-based fight, as the action that started it sees it. */
function finishBattle(c: Ctx, foe: Foe, opts: FightOpts, b: Battle): FightReport {
  const o = openFightState(c, foe, opts);
  o.st = { ...finalState(b), ...(o.st.killed ? {} : {}) };
  const report = finishFight(c, foe, opts, o, b.hits, { battle: true, subdued: b.subdued, turns: b.turn });
  // Winning against the odds, or a boss, forges you a little (see mult.ts).
  if (report.won && !opts.spar && (b.f[1].power >= b.me0 * 1.25 || b.f[1].boss || b.kind === "boss")) l_forge(c.l);
  return report;
}

function l_forge(l: Life) {
  l.flags.forged = Math.min(30, (l.flags.forged ?? 0) + 1);
}

/** After a turn-based win: what you could take from the one you beat. */
function offerSpoils(c: Ctx, done: Battle[]) {
  const l = c.l;
  if (!l.alive || l.pending) return;
  const b = [...done].reverse().find((x) => x.over !== "lost" && !x.opts.spar && x.kind !== "spar");
  if (!b) return;
  const moves = takeableMoves(c, b);
  const skills = (b.foe.abilities ?? []).filter((a) => !l.abilities.some((x) => x.id === a) && abilityDef(a));
  const kit = kitFor(l, b.foe, b.opts);
  const absorb = !!(kit.absorb || kit.copy || b.took);
  const devour = !!(kit.absorb || l.abilities.some((a) => ["devourer", "abyssal-maw"].includes(a.id)) || b.took);
  // One who ran and got clear left nothing behind.
  if (b.escaped && b.f[1].hp > 0 && !b.yielded) return;
  // Since 0.28 there's always a choice: bind, ask, spare or finish them, besides anything to take.
  l.spoils = { foe: b.foe.name, power: b.f[1].power / Math.max(1, b.me0), moves: moves.slice(0, 4), skills: skills.slice(0, 3), absorb, devour, ...spoilsExtras(b.foe, !!b.yielded) };
}

/** Plays one turn of the fight under way. */
export function battleAct(life: Life, move: string, target?: string): Result {
  if (!life.battle || !life.alive) return { life, lines: [], fights: [] };
  return runOut(life, (c, out) => {
    const b = c.l.battle!;
    if (turnOf(c, b, move, target) !== true) return;
    if (b.over) endBattle(c, out);
  });
}

/** Plays the rest of the fight out with moves picked for you. */
export function battleAuto(life: Life): Result {
  if (!life.battle || !life.alive) return { life, lines: [], fights: [] };
  return runOut(life, (c, out) => {
    autoOf(c, c.l.battle!);
    if (c.l.battle?.over) endBattle(c, out);
  });
}

/** What to do with the one you beat: take a move or a skill, devour them, spare them, or leave. */
export function takeSpoils(life: Life, choice: string): Result {
  const sp = life.spoils;
  if (!sp || !life.alive) return { life, lines: [], fights: [] };
  return run(life, (c) => {
    c.l.spoils = null;
    takeSpoilsIn(c, sp, choice);
  });
}

/** After anything: the best tier ever, the young-body note, the log size. */
function settle(c: Ctx) {
  const { l, w } = c;
  if (l.alive && l.stats.health <= 0) c.die("Your wounds were too much.");
  l.injury = injuryOf(l);
  const grown = raceOf(l, w).mature ?? 16;
  const span = lifespan(l, w);
  const before = l.flags.stage;
  l.flags.stage = l.age < 13 ? 0 : l.age < Math.max(18, grown) ? 1 : l.age < span * 0.55 ? 2 : l.age < span * 0.75 ? 3 : 4;
  settleExtras(c);
  inherit(c);
  chapterCheck(c, before);
  if (l.alive && ANCHOR_AGES.includes(l.age) && !hasChallenge(l, "ironsoul") && !(l.anchors ?? []).some((a) => a.age === l.age)) {
    const at = JSON.stringify({ ...l, log: [], anchors: [], pending: null, battle: null, spoils: null });
    l.anchors = [...(l.anchors ?? []), { age: l.age, year: yearOf(l), at }].slice(-ANCHORS_KEPT);
  }
  const r = rating(l, w);
  const t = tier(l, w);
  if (t > l.best.tier) {
    l.best.tier = t;
    if (t >= 3) c.log(`You reached ${tierName(w, t)}.`, "power");
  }
  l.best.rating = Math.max(l.best.rating, r);
  l.best.universal = Math.round(Math.max(l.best.universal ?? 0, r * SCALE[w.id] * soulMult(l)));
  const raw = rawRating(l, w);
  if (l.alive && l.age < 16 && raw > r * 1.15 && c.flag("capNote") < l.age - 2) {
    c.setFlag("capNote", l.age);
    c.log("Your power is past what a body your age can hold. It waits for you to grow into it.", "power");
  }
  while (l.log.length > LOG_KEPT) {
    const i = l.log.findIndex((x) => x.tone === "plain" || x.tone === "good" || x.tone === "bad");
    l.log.splice(i >= 0 ? i : 0, 1);
  }
}

export interface Result {
  life: Life;
  lines: LogLine[];
  fights: FightReport[];
}

export function meets(c: Ctx, n: Needs): true | string {
  const { l } = c;
  if (n.origin && !n.origin.includes(l.origin)) return "Not for your origin";
  if (n.race && !n.race.includes(l.race)) return "Not for your people";
  if (n.trait && !l.traits.includes(n.trait)) return "Not unlocked yet";
  if (n.notTrait && l.traits.includes(n.notTrait)) return "Not for you now";
  if (n.affinity && !l.affinity.includes(n.affinity)) return `Needs ${n.affinity} ${c.w.energy.affinityName.toLowerCase()}`;
  if (n.age && l.age < n.age) return `From age ${n.age}`;
  if (n.techs) for (const t of n.techs) if (c.mastery(t) < 40) return `Needs ${techDef(c.w, t)?.name ?? t} at 40%`;
  if (n.skill && l.skills[n.skill[0]] < n.skill[1]) return `Needs ${SKILLS.find((s) => s.id === n.skill![0])!.name} ${n.skill[1]}`;
  for (const k of ["body", "spirit", "control", "mind"] as const) if (n[k] && l.stats[k] < n[k]!) return `Needs ${k} ${n[k]}`;
  if (n.tier && c.tier() < n.tier) return `Needs ${tierName(c.w, n.tier)}`;
  return true;
}

// ------------------------------------------------------------------ fights

function pickTech(c: Ctx): TechDef | undefined {
  const known = c.l.techs.map((t) => ({ d: techDef(c.w, t.id), m: t.mastery })).filter((x) => x.d && x.d.power > 0 && x.m >= 10);
  if (!known.length) return undefined;
  const total = known.reduce((s, x) => s + x.m * x.d!.power, 0);
  let r = c.rand() * total;
  for (const x of known) {
    r -= x.m * x.d!.power;
    if (r <= 0) return x.d;
  }
  return known[known.length - 1].d;
}

/** What a fight starts with: both sides after skills, gear, seals and the world's own rules (since 0.27 also the start of a turn-based fight). */
export interface Opened {
  st: FightState;
  kit: ReturnType<typeof kitFor>;
  me: number;
  uni: boolean;
  soul: number;
  myT: number;
  foeT: number;
  start: number;
  book: Spell[];
  mySpeed: number;
  foeSpeed: number;
  foeFirst: boolean;
  foeTwice: boolean;
}

export function openFightState(c: Ctx, foe: Foe, opts: FightOpts): Opened {
  const { l, w } = c;
  // At the Crossroads both sides stand on the one ladder; at home, on this world's.
  const uni = !!opts.universal;
  const soul = soulMult(l);
  // Uninvited somewhere with laws of its own, you fight under their weight.
  const me = (uni ? rating(l, w) * SCALE[w.id] * soul : rating(l, w)) * (opts.burden?.mult ?? 1);
  const start = l.stats.health;
  const awake = (k: WillId) => l.will.awake.includes(k);
  const st: FightState = { me, foe: foe.rating, hp: start, foeHp: 100, taken: 1, dealt: 1, regen: 0, foeRegen: 0, ward: 0, dodge: 0, stamina: 0, foeStun: 0, notes: [], rounds: [] };
  st.taken *= 1 - (l.skills.pain / 100) * 0.2;
  st.dodge += (Math.max(...Object.values(l.senses)) / 100) * 0.12 + (l.skills.shift / 100) * 0.08;
  if (awake("sense")) st.dodge += (l.will.sense / 100) * 0.15;
  if (awake("iron")) {
    st.taken *= 1 - (l.will.iron / 100) * 0.25;
    st.dealt *= 1 + (l.will.iron / 100) * 0.2;
  }
  const kit = kitFor(l, foe, opts);
  if (opts.burden) st.rounds.push(opts.burden.note);
  // The seal arts can lock part of a foe's power away before the first blow.
  const sealed = sealFoe(c, foe, opts);
  if (sealed) {
    st.foe *= sealed.mult;
    st.rounds.push(sealed.note);
  }
  // Spells: your grimoires' and the ones you took from higher beings; spells from elsewhere go quiet where you weren't invited.
  const book = spellsKnown(l).filter((x) => !(opts.burden?.sealed ?? []).includes(x.id));
  const myT = uni ? rankIndex(me) + 1 : tierOf(me, l.traits.includes("divine"));
  const foeT = uni ? rankIndex(foe.rating) + 1 : tierOf(foe.rating, foe.rating >= TIER_AT[10]);
  const presence = l.presence + kit.presence;
  if (!opts.spar && awake("crown") && myT - foeT >= 2) {
    st.rounds.push(`Your will fell on ${foe.name} like a weight. They dropped where they stood.`);
    st.over = "won";
  } else if (!opts.spar && presence >= 20 && me > foe.rating * 1.6 && c.chance(presence / 200)) {
    st.rounds.push(`${cap(foe.name)} felt your presence, froze, and ran.`);
    st.over = "fled";
  }
  if (!st.over) openFight(c, foe, opts, st, kit);
  if (!st.over) w.hooks?.fight?.(c, foe, st);
  // Speed: power alone doesn't say who moves first. Quick feet and sharp senses help; heavy armour slows you.
  const mySpeed = me * (0.95 + l.skills.shift / 400 + Math.max(...Object.values(l.senses)) / 1000 + (awake("sense") ? l.will.sense / 1000 : 0) - ((armorOf(l)?.power ?? 0) >= 8 ? 0.08 : 0));
  const foeSpeed = foe.rating * (foe.speed ?? 1);
  const foeFirst = !kit.first && foeSpeed > mySpeed * 1.1;
  const foeTwice = !kit.first && foeSpeed >= mySpeed * 2;
  return { st, kit, me, uni, soul, myT, foeT, start, book, mySpeed, foeSpeed, foeFirst, foeTwice };
}

/**
 * A foe who rose to meet you (since 0.29, Foe.rose), in a fight played out at once: the same as battle.ts gives them
 * turn by turn (RISE_EDGE of your toughness, your edge, dodge, mending and wards, and your opening doesn't catch
 * them), folded into your own numbers because the quick fight keeps no edge for the foe.
 */
export function riseInstant(st: FightState, foe: Foe) {
  const { dealt, taken } = st;
  st.dealt *= 1 - (1 - Math.min(1, taken)) * RISE_EDGE;
  st.taken *= 1 + Math.max(0, dealt - 1) * RISE_EDGE;
  st.foeDodge = Math.max(st.foeDodge ?? 0, st.dodge * RISE_EDGE);
  st.foeRegen = Math.max(st.foeRegen, st.regen * RISE_EDGE);
  st.foeWard = Math.max(st.foeWard ?? 0, st.ward * RISE_EDGE);
  st.foeStun = 0;
  st.rounds.push(`${cap(foe.name)} came ready for you: as hard to hurt as you, with your edge, and your opening doesn't catch them.`);
}

function fight(c: Ctx, foe: Foe, opts: FightOpts): FightReport {
  const { l, w } = c;
  const o = openFightState(c, foe, opts);
  const { st, kit, book, foeFirst, foeTwice } = o;
  const hits: number[] = [];
  // A god keeps the quick fight's old rule (blows up to 100 either way): the limit at your match is for ordinary
  // fights, and gods have their own rules turn by turn (battle.ts, BOSS_HIT).
  const godly = (foe.tags ?? []).includes("divine") && !!opts.universal;
  /** Damage the foe's ward soaks first. */
  const soakFoe = (d: number) => {
    const ward = st.foeWard ?? 0;
    if (ward <= 0) return d;
    const soak = Math.min(ward, d);
    st.foeWard = ward - soak;
    return d - soak;
  };
  /** A foe's spell on itself, or a curse on you. */
  const foeCasts = (x: Spell) => {
    const who = cap(foe.name);
    const pct = Math.round(x.power * 100);
    if (x.kind === "hex") {
      st.dealt *= 1 - x.power;
      st.rounds.push(`${who} cast ${x.name}: your blows do ${pct}% less.`);
    } else if (x.kind === "veil") {
      st.foeDodge = (st.foeDodge ?? 0) + x.power;
      st.rounds.push(`${who} cast ${x.name}: ${pct}% harder to hit.`);
    } else if (x.kind === "ward") {
      st.foeWard = (st.foeWard ?? 0) + x.power;
      st.rounds.push(`${who} cast ${x.name}: a ward that soaks ${x.power}.`);
    } else if (x.kind === "mend") {
      st.foeHp = Math.min(100, st.foeHp + x.power);
      st.rounds.push(`${who} cast ${x.name} and mended (+${x.power}).`);
    } else if (x.kind === "rouse") {
      st.taken *= 1 + x.power;
      st.rounds.push(`${who} cast ${x.name}: its blows land ${pct}% harder.`);
    }
  };
  /** Your spell, cast in place of a blow, at the strength of its grimoire. */
  const castMine = (x: Spell, round: number) => {
    spend(st, x);
    const p = spellPower(l, x);
    if (x.kind === "strike" || x.kind === "drain" || x.kind === "bind") {
      const lands = x.sure || c.chance(clamp(0.55 + ((st.me - st.foe) / (st.me + st.foe)) * 0.6 + l.skills.fightiq * 0.001 - (st.notes.includes("illusion") ? 0.1 : 0) - (st.foeDodge ?? 0), 0.08, 0.95));
      if (!lands) {
        st.rounds.push(`You cast ${x.name}, and it missed.`);
        return;
      }
      if (x.kind === "bind") {
        st.foeStun = Math.max(st.foeStun, Math.round(x.power));
        st.rounds.push(`You cast ${x.name}: ${foe.name} can't act for ${x.power} round${x.power === 1 ? "" : "s"}.`);
        return;
      }
      const b = blow(c, st, kit, 24 * Math.pow(st.me / st.foe, 0.9) * (0.7 + c.rand() * 0.6) * st.dealt * x.power * p, round);
      const dmg = soakFoe(Math.min(godly ? 100 : blowCap(st.me, st.foe), b.dmg));
      st.foeHp -= dmg;
      if (x.kind === "drain") st.hp = Math.min(100, st.hp + dmg * 0.5);
      const extra = b.extra.length ? ` ${b.extra.map(cap).join(". ")}.` : "";
      st.rounds.push(
        `You cast ${x.name}${b.crit ? ": a perfect hit" : x.sure ? ": it couldn't miss" : ""} (−${Math.round(dmg)}).${x.kind === "drain" ? ` You took back ${Math.round(dmg * 0.5)}.` : ""}${extra}`,
      );
      return;
    }
    const v = x.power * p;
    const pct = Math.round(v * 100);
    if (x.kind === "hex") {
      st.taken *= Math.max(0.3, 1 - v);
      st.rounds.push(`You cast ${x.name}: ${foe.name}'s blows do ${pct}% less.`);
    } else if (x.kind === "veil") {
      st.dodge += v;
      st.rounds.push(`You cast ${x.name}: ${pct}% harder to hit.`);
    } else if (x.kind === "ward") {
      st.ward += v;
      st.rounds.push(`You cast ${x.name}: a ward that soaks ${Math.round(v)}.`);
    } else if (x.kind === "mend") {
      st.hp = Math.min(100, st.hp + v);
      st.rounds.push(`You cast ${x.name} and mended (+${Math.round(v)}).`);
    } else if (x.kind === "rouse") {
      st.dealt *= 1 + v;
      st.rounds.push(`You cast ${x.name}: your blows land ${pct}% harder.`);
    }
  };
  let winded = false;
  const { mySpeed, foeSpeed } = o;
  if (!st.over && foe.rose) riseInstant(st, foe);
  if (!st.over && foeTwice) st.rounds.push(`${cap(foe.name)} is far faster than you: two blows to your one.`);
  else if (!st.over && foeFirst) st.rounds.push(`${cap(foe.name)} is faster than you and strikes first.`);
  else if (!st.over && mySpeed > foeSpeed * 1.5 && !opts.spar) st.rounds.push(`You're much faster than ${foe.name}.`);
  const foeTurn = (t: TechDef | undefined): boolean => {
    // A foe who knows spells casts one now and then: on itself, or at you.
    const fs = foeSpell(c, st, foe.spells);
    const self = fs && !["strike", "drain", "bind"].includes(fs.kind);
    if (fs && self) foeCasts(fs);
    const foeHit = !self && (fs?.sure || c.chance(clamp(0.55 + ((st.foe - st.me) / (st.me + st.foe)) * 0.6 - st.dodge - (t?.effect === "dodge" ? 0.12 : 0), 0.05, 0.95)));
    if (self) {
      // Its turn went on the spell.
    } else if (foeHit && fs?.kind === "bind") {
      st.meStun = Math.max(st.meStun ?? 0, fs.power);
      st.rounds.push(`${cap(foe.name)} cast ${fs.name}: you can't act for ${fs.power} round${fs.power === 1 ? "" : "s"}.`);
    } else if (foeHit) {
      let d = w.body.dmg * 22 * Math.pow(st.foe / st.me, 0.9) * (0.7 + c.rand() * 0.6) * st.taken * (t?.effect === "guard" ? 0.7 : 1) * (fs ? fs.power : 1);
      if (st.ward > 0) {
        const soak = Math.min(st.ward, d);
        st.ward -= soak;
        d -= soak;
        if (soak > 0) st.notes.push("ward");
      }
      // More than your whole body can take, from someone faster than you: that's a killing blow.
      if (d >= 100 && foeFirst && !opts.spar) {
        st.killed = true;
        st.hp = 0;
        hits.push(100);
        st.rounds.push(`${cap(foe.name)} moved before you could see it. One blow, more than any body could take (−${Math.round(d)}).`);
        st.over = "lost";
        return true;
      }
      d = Math.min(godly ? 100 : blowCap(st.foe, st.me), d);
      st.hp -= d;
      hits.push(d);
      if (fs?.kind === "drain") st.foeHp = Math.min(100, st.foeHp + d * 0.5);
      st.rounds.push(fs ? `${cap(foe.name)} cast ${fs.name} (−${Math.round(d)}).` : `${cap(foe.name)} hit you (−${Math.round(d)}).`);
    } else st.rounds.push(fs ? `${cap(foe.name)} cast ${fs.name}, and you slipped past it.` : c.pick(["You read it and slipped past.", "Their counter missed.", "You turned it aside."]));
    const regen = st.regen + (kit.rally && st.hp < 40 ? kit.rally : 0);
    if (regen && st.hp > 0) st.hp = Math.min(100, st.hp + regen);
    if (st.hp <= 0) st.over = "lost";
    else if (!opts.spar && !kit.never && st.hp < 25 && st.foe > st.me && c.chance(Math.min(1, 0.35 + l.skills.fightiq / 300 + kit.flee - (foeFirst ? 0.2 : 0)))) {
      st.rounds.push("Badly hurt, you broke away and escaped.");
      st.over = "lost";
    }
    return !!st.over;
  };
  for (let round = 0; round < (opts.rounds ?? 6) && !st.over; round++) {
    if (round > 0) tickSpells(st);
    const t = pickTech(c);
    // A faster foe acts before you do, unless they're stunned.
    if (foeFirst && st.foeStun > 0) {
      st.foeStun--;
      st.rounds.push(`${cap(foe.name)} couldn't answer.`);
    } else if (foeFirst && foeTurn(t)) break;
    const sp = (st.meStun ?? 0) > 0 ? undefined : pickSpell(st, book, round);
    let hit = false;
    if ((st.meStun ?? 0) > 0) {
      st.meStun = (st.meStun ?? 0) - 1;
      st.rounds.push("You're held fast and can't act.");
    } else if (sp) castMine(sp, round);
    else {
      const name = t?.name ?? c.pick(["a plain strike", "a quick combination", "a straight punch"]);
      st.stamina -= 6 + (t ? 2 + t.power / 40 : 0);
      if (st.stamina <= 0 && !winded) {
        winded = true;
        st.dodge -= 0.08;
        st.rounds.push("You're out of breath: every move is heavier now.");
      }
      const sure = (t?.effect === "domain" && round < 2) || (kit.first && round === 0);
      const blind = st.notes.includes("illusion") ? 0.1 : 0;
      hit = sure || c.chance(clamp(0.55 + ((st.me - st.foe) / (st.me + st.foe)) * 0.6 + l.skills.fightiq * 0.001 - blind - (st.foeDodge ?? 0), 0.08, 0.95));
      if (hit) {
        let dmg = 24 * Math.pow(st.me / st.foe, 0.9) * (0.7 + c.rand() * 0.6) * st.dealt;
        const crit = c.chance(l.skills.fightiq / 400 + (t?.effect === "crit" ? 0.15 : 0));
        if (crit) dmg *= 1.8;
        const b = blow(c, st, kit, dmg, round);
        dmg = soakFoe(Math.min(godly ? 100 : blowCap(st.me, st.foe), b.dmg));
        st.foeHp -= dmg;
        const extra = b.extra.length ? ` ${b.extra.map(cap).join(". ")}.` : "";
        st.rounds.push(`${t ? cap(name) : `You threw ${name}`}${crit || b.crit ? ": a perfect hit" : sure ? ": it couldn't miss" : ""} (−${Math.round(dmg)}).${extra}`);
        if (t?.effect === "heal") st.hp = Math.min(100, st.hp + 6);
      } else st.rounds.push(`${t ? cap(name) : `Your ${name.replace(/^a /, "")}`} missed.`);
    }
    // Beaten past half, some foes show what they really are.
    if (foe.phase2 && !st.phased && st.foeHp <= 50) {
      st.phased = true;
      st.foeHp = Math.min(100, Math.max(0, st.foeHp) + foe.phase2.heal);
      st.foe *= foe.phase2.boost;
      st.rounds.push(foe.phase2.note);
    }
    if (st.foeHp <= 0) {
      st.over = "won";
      break;
    }
    if (kit.prison > 0 && !opts.spar && round === 1 && st.foe > st.me * 1.2 && c.chance(kit.prison)) {
      st.rounds.push(`You drew the prison seal around ${foe.name} and closed it.`);
      st.over = "won";
      l.flags.lifespan = (l.flags.lifespan ?? 0) - 3;
      break;
    }
    if (st.foeRegen && !st.foeCursed) st.foeHp = Math.min(100, st.foeHp + st.foeRegen);
    if (!sp && t?.effect === "stun" && hit && c.chance(0.5)) {
      st.rounds.push(`${cap(foe.name)} is stunned and can't answer.`);
      if (foeFirst) st.foeStun++;
      continue;
    }
    if (foeFirst) {
      if (foeTwice && foeTurn(t)) break;
      continue;
    }
    if (st.foeStun > 0) {
      st.foeStun--;
      st.rounds.push(`${cap(foe.name)} couldn't answer.`);
      continue;
    }
    if (foeTurn(t)) break;
  }
  return finishFight(c, foe, opts, o, hits);
}

/** The end of any fight, auto or turn-based: who won, death or a revive, wounds, renown and what you learned. */
export function finishFight(c: Ctx, foe: Foe, opts: FightOpts, o: Opened, hits: number[], extra: { battle?: boolean; subdued?: boolean; turns?: number } = {}): FightReport {
  const { l, w } = c;
  const { st, kit, me, uni, soul, myT, foeT, start } = o;
  if (!st.over) st.over = 100 - st.foeHp >= start - st.hp ? "won" : "lost";
  const won = st.over !== "lost";
  const meU = uni ? me : me * SCALE[w.id] * soul;
  const foeU = uni ? foe.rating : foe.rating * SCALE[w.id];
  const report: FightReport = {
    title: opts.title ?? `Fight: ${foe.name}`,
    foe: foe.name,
    foeTier: foeT,
    rounds: st.rounds,
    won,
    ...(st.over === "fled" ? { fled: true } : {}),
    hpLost: Math.max(0, Math.round(start - Math.max(0, st.hp))),
    notes: [...new Set(st.notes.filter((n) => n !== "ward" && n !== "illusion" && n !== "crack" && !n.startsWith("burst:")))],
    ranks: { me: rankOf(meU).name, foe: rankOf(foeU).name },
    ...(foe.tags?.length ? { foeTags: foe.tags } : {}),
    ...(foe.abilities?.length ? { foeSkills: foe.abilities.map((a) => abilityDef(a)?.name ?? a) } : {}),
    ...(extra.subdued ? { subdued: true } : {}),
    ...(extra.turns ? { turns: extra.turns } : {}),
    ...(foe.nature && foe.nature in NATURES ? { nature: NATURES[foe.nature as NatureId].name } : {}),
  };
  if (extra.subdued) report.notes.push("Taken alive.");
  let hp = st.hp;
  if (opts.spar) hp = Math.max(hp, 10);
  if (hp <= 0) {
    // A Breach of death halves the odds a fight is your last.
    if (st.killed || c.chance(opts.lethal * w.body.lethality * (l.abilities.some((a) => a.id === "ledger-error") ? 0.5 : 1))) {
      if (tryRevive(c, kit, report)) hp = l.stats.health;
      else {
        l.stats.health = 0;
        c.die(`killed by ${foe.name}.`);
        if (!l.alive) report.died = true;
        else {
          hp = l.stats.health;
          report.notes.push("The killing blow slid off you: your death isn't in your body.");
        }
      }
    } else {
      hp = 5;
      c.wound(3);
      report.notes.push("You survived, badly hurt.");
    }
  }
  if (l.alive) {
    l.stats.health = clamp(Math.round(hp), 0, healthCap(l));
    if (won) {
      l.wins++;
      if (!opts.spar) {
        l.renown += foeT;
        l.presence = clamp(l.presence + 1);
        if (foeT - myT >= 2) l.flags.giant = (l.flags.giant ?? 0) + 1;
      }
    } else l.losses++;
    c.skill("fightiq", opts.spar ? 3 : 5);
    if (c.chance(l.skills.eye / 250)) {
      c.skill("fightiq", 4);
      report.notes.push("Your watching eye picked up their footwork.");
    }
    if (hp < 15 && !opts.spar) {
      l.flags.brinks = (l.flags.brinks ?? 0) + 1;
      nearDeath(c, report);
      // Since 0.33 a surge only comes from a fight against someone near your strength (one tier below you or more).
      const up = foeT >= myT - 1 || foe.rose ? surge(c) : undefined;
      if (up) report.notes.push(up);
    }
    if (hp < 30 && !won && injuryOf(l) === 0 && c.chance(0.5)) c.wound(2);
    closeFight(c, foe, opts, st, kit, report, hits, !!extra.battle, foeT < myT - 1 && !foe.rose);
    // Someone you know remembers how it went (natures.ts).
    afterFight(c, foe, won);
    // A bloodline may wake (bloodlines.ts).
    v30AfterFight(c, foe, report, won, hp);
  }
  w.hooks?.afterFight?.(c, foe, report);
  c.fights.push(report);
  c.log(
    report.died
      ? `${report.title}: you fell.`
      : `${report.title}: ${report.fled ? `${foe.name} ran` : won ? "you won" : "you lost"}${report.hpLost ? ` (−${report.hpLost} health)` : ""}.`,
    won ? "good" : "bad",
  );
  return report;
}

function nearDeath(c: Ctx, r: FightReport) {
  const { l } = c;
  if (l.will.crownBorn && !l.will.awake.includes("crown") && l.age >= 10 && c.chance(0.6)) {
    c.awaken("crown", "On the edge of death something in you refused to kneel.");
    r.notes.push("Will: Crown woke.");
  } else if (!l.will.awake.includes("sense") && c.chance(0.15 + Math.max(...Object.values(l.senses)) / 300 + l.skills.stillness / 400)) {
    c.awaken("sense", "Half-dead, you suddenly felt where every blow would land.");
    r.notes.push("Will: Sense woke.");
  } else if (!l.will.awake.includes("iron") && l.stats.body >= 45 && c.chance(0.2)) {
    c.awaken("iron", "You refused to fall, and your skin turned hard as iron.");
    r.notes.push("Will: Iron woke.");
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ------------------------------------------------------------------ new lives

export interface NewLife {
  world: WorldId;
  seed: number;
  year?: number;
  origin?: string;
  gender?: "f" | "m";
  name?: string;
  /** How it begins: born as usual, brought from the Plain World, or a custom start. */
  start?: "born" | "isekai" | "custom";
  /** Custom start: the people (plain, "world:race", or a hybrid "a+b"). */
  race?: string;
  /** Custom start: abilities, within the points. */
  picks?: string[];
  /** Plain World start: who you were, how it ended, and the gate's gift. */
  isekai?: Isekai;
  /** What the soul bought and earned, from the legacy. */
  perks?: BirthPerks;
  /** Born on the main timeline, with no what-if twist. */
  mainline?: boolean;
  /** What the spin settled (or, in admin mode, what was picked). */
  spun?: Spun;
  /** Admin mode: custom picks with no points limit. */
  god?: boolean;
  /** Since 0.33 (origins.ts): the town you're born in and how; left out, chance (nothing changes). */
  where?: string;
  how?: string;
  /** Since 0.33 (challenges.ts): rules that make this life harder. */
  challenges?: string[];
  /** Since 0.35.2 (en.ts): a friend's birth code's what-if history, instead of rolling one. */
  branch?: string[];
}

/** The legacy's gifts to a new life. */
export interface BirthPerks {
  gifted?: number;
  purse?: boolean;
  keen?: boolean;
  vessel?: number;
  kin?: number;
  heirloom?: Item;
  boon?: string;
  /** Worlds this soul has unmade: their ash comes with it. */
  ash?: number;
  /** Since 0.31: Wanderer's Bundle (starter gear) and a Last Ember carried in. */
  bundle?: boolean;
  ember?: boolean;
  /** Since 0.37: worlds the soul has unmade since its last crown, and how many times it has been the God of All Worlds. */
  unmadeEver?: WorldId[];
  crowned?: number;
}

function blank(o: NewLife, year: number): Life {
  return {
    v: 1,
    id: `life-${o.seed.toString(36)}`,
    world: o.world,
    name: "",
    family: "",
    gender: o.gender ?? "f",
    race: "",
    origin: "",
    birthYear: year,
    age: 0,
    alive: true,
    rng: o.seed >>> 0,
    potential: 1,
    stats: { health: 100, mood: 70, body: 3, mind: 3, spirit: 4, control: 1, charm: 30 },
    money: 0,
    ap: 0,
    techs: [],
    skills: { weights: 0, shift: 0, breath: 0, stillness: 0, study: 0, fightiq: 0, pain: 0, eye: 0 },
    will: { sense: 0, iron: 0, crown: 0, awake: [], crownBorn: false },
    presence: 0,
    senses: { nose: 0, ears: 0, eyes: 0, touch: 0 },
    affinity: [],
    traits: [],
    flags: {},
    path: null,
    renown: 0,
    people: [],
    injury: 0,
    wins: 0,
    losses: 0,
    best: { tier: 1, rating: 0 },
    generation: 1,
    focus: "balance",
    log: [],
    pending: null,
    abilities: [],
    wounds: [],
    conditions: [],
    place: "",
    gear: [],
    runes: [],
    patterns: [],
    read: {},
    found: [],
    titles: [],
    soul: { lives: 0, power: 0 },
  };
}

function weighted<T extends { weight: number }>(c: Ctx, items: T[]): T {
  const total = items.reduce((s, x) => s + x.weight, 0);
  let r = c.rand() * total;
  for (const x of items) {
    r -= x.weight;
    if (r <= 0) return x;
  }
  return items[items.length - 1];
}

export function originsFor(w: World, year: number): Origin[] {
  return w.origins.filter((o) => !o.years || (year >= o.years[0] && year <= o.years[1]));
}

/** A newborn in `world`, in `year` of its 1000-year timeline (random when not given). */
export function newLife(o: NewLife): Result {
  const w = world(o.world);
  const seedLife = blank(o, 0);
  return run(seedLife, (c) => {
    const l = c.l;
    const sp = o.spun;
    const year = sp?.year ?? o.year ?? c.int(0, 1000);
    l.birthYear = clamp(Math.round(year), 0, 1000);
    if (!o.gender) l.gender = c.chance(0.5) ? "f" : "m";
    const allowed = originsFor(w, l.birthYear);
    const want = sp?.origin ?? o.origin;
    let origin = (want && allowed.find((x) => x.id === want)) || weighted(c, allowed.filter((x) => !x.clanArt));
    // The clans: a fixed omen of the life, not the story's dice, so a life that isn't born
    // into one is the same life it always was.
    const clans = allowed.filter((x) => x.clanArt);
    if (!want && clans.length) {
      const all = allowed.reduce((n, x) => n + x.weight, 0);
      const share = clans.reduce((n, x) => n + x.weight, 0) / all;
      const roll = omen(l, "clan");
      if (roll < share) {
        let at = roll * all; // somewhere in the clans' share of the weights
        origin = clans.find((x) => (at -= x.weight) < 0) ?? clans[clans.length - 1];
      }
    }
    l.origin = origin.id;
    l.race = origin.race ?? weighted(c, w.races).id;
    if (!origin.race && sp?.race && raceExists(w.id, sp.race)) l.race = sp.race;
    // A custom start's people; since 0.31 also People's Thread in a normal birth, unless the family is always one people.
    if (o.race && raceExists(w.id, o.race) && (o.start === "custom" || (o.start !== "isekai" && !origin.race))) l.race = o.race;
    l.family = c.pick(w.names.family);
    // Now and then a child is born into one of the world's old houses (a fixed omen, not the story's dice).
    l.family = houseFor(w.id, omen(l, "house")) ?? l.family;
    if (sp?.family?.trim()) l.family = sp.family.trim().slice(0, 30);
    // Element affinities: spun, or from a fixed omen of the seed, so the story's dice stay as they were.
    l.elem = sp?.elements ? { ...sp.elements } : rollElements(seedOf(`${o.seed}:elements`));
    l.soulAff = sp?.soul ?? bornAffinity(seedOf(`${o.seed}:soul`));
    // Talent multiplies what training gives (since 0.26): spun, or steady.
    if (sp?.talent && sp.talent !== 100) l.flags.talent = sp.talent;
    // A people's blood carries its elements.
    const blood = folkOf(l);
    for (const f of blood) for (const [k, v] of Object.entries(f.elements)) l.elem[k as ElementId] = Math.min(ELEM_MAX, (l.elem[k as ElementId] ?? 0) + (v ?? 0));
    if (sp) l.flags.spun = 1;
    if (o.god) l.flags.god = 1;
    l.name = o.name?.trim().slice(0, 40) || c.pick(w.names[l.gender]);
    l.potential = Math.round((0.8 + c.rand() * 0.5) * (origin.potential ?? 1) * 100) / 100;
    if (origin.prodigy) l.flags.prodigy = origin.prodigy;
    l.stats.charm = c.int(15, 70);
    l.stats.spirit = c.int(2, 9);
    const senseOdds = w.id === "lantern" ? 0.12 : 0.04;
    for (const s of ["nose", "ears", "eyes", "touch"] as const) if (c.chance(senseOdds)) l.senses[s] = c.int(25, 45);
    l.will.crownBorn = c.chance(1 / 150);
    const mother = c.addPerson("mother", { gender: "f", age: c.int(18, 38), bond: c.int(55, 90), name: c.pick(w.names.f) });
    const father = c.addPerson("father", { gender: "m", age: c.int(19, 45), bond: c.int(45, 85), name: c.pick(w.names.m) });
    for (let i = c.int(0, 2); i > 0; i--) c.addPerson("sibling", { age: c.int(1, 9), bond: c.int(30, 80) });
    const era = eraOf(w, l.birthYear);
    c.log(
      `You were born a ${l.gender === "f" ? "girl" : "boy"} in ${w.name}, in year ${l.birthYear}: ${era.name}. ` +
        `Your mother is ${mother.name} (${mother.age}) and your father is ${father.name} (${father.age}).`,
      "era",
    );
    if (origin.id !== w.origins[0].id || w.origins.length === 1) c.log(`${origin.name}: ${origin.blurb}`, "power");
    for (const f of blood)
      c.log(`Born of the ${f.name.toLowerCase()}: ${Object.entries(f.elements).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)} +${v}`).join(", ")}. ${f.knack}`, "good");
    origin.apply?.(c);
    w.hooks?.birth?.(c);
    birth(c, !sp);
    if (sp?.gift && gainAb(c, sp.gift, undefined, 1, true)) {
      const d = abilityDef(sp.gift)!;
      c.log(`You were born with ${d.name} (${RARITY_NAME[d.rarity]}): ${d.blurb.toLowerCase().replace(/\.$/, "")}.`, rarityIndex(d.rarity) >= 3 ? "power" : "good");
    }
    // An inborn art of the world: spun, or now and then from a fixed omen of the life.
    const art = sp ? sp.art : omen(l, "inborn") < INBORN_ODDS ? pickInborn(w.id, omen(l, "inborn:which")) : "";
    if (art && gainAb(c, art, undefined, 1, true)) c.log(`You were born with ${abilityDef(art)!.name}, an art of ${w.name}: ${abilityDef(art)!.blurb.toLowerCase().replace(/\.$/, "")}.`, "power");
    nameGiftFor(c);
    birthPerks(c, o.perks);
    // Where and how you were born (origins.ts, since 0.33), and the challenges this life is started with.
    applyBirth(c, o.where, o.how);
    const ch = cleanChallenges(o.challenges);
    if (ch.length) {
      l.challenges = ch;
      c.log(`You chose to make this life harder: ${ch.map((x) => challengeDef(x)!.name).join(", ")}.`, "power");
    }
    for (const s of ["nose", "ears", "eyes", "touch"] as const) if (l.senses[s]) c.log(`You were born with a keen ${s === "eyes" ? "pair of eyes" : s}.`, "power");
    if (o.start === "isekai" && o.isekai) applyIsekai(c, o.isekai, o.seed);
    else if (o.start === "custom") applyCustom(c, o.picks ?? [], !!o.god);
    const shared = cleanBranch(w.id, l.birthYear, o.branch);
    if (shared) {
      l.branch = shared;
      l.flags.coded = 1;
      c.log(`Born by a birth code: the same ${w.name}, the same year and the same history as the life it came from. The rest is yours.`, "era");
    } else if (!o.mainline) l.branch = rollBranch(w.id, l.birthYear, () => c.rand());
    const what = branchText(l);
    if (what.length) c.log(`This isn't the history everyone knows. In this ${w.name}: ${what.join(" And ")}`, "era");
    l.ap = apFor(l);
    l.sp = spFor(l);
    l.lived = l.age;
  });
}

/** The gift of the family name: exactly one, the name's own. */
function nameGiftFor(c: Ctx) {
  const l = c.l;
  const g = nameGift(l.family);
  l.abilities = l.abilities.filter((a) => !abilityDef(a.id)?.from.includes("family"));
  if (!g) return;
  l.abilities.push({ id: g.id, lv: 1, xp: 0 });
  const r = nameRarity(l.family);
  if (r !== "common") c.log(`The ${l.family} name is ${NAME_RARITY_NAME[r].toLowerCase()}. Its gift: ${g.name}.`, "power");
}

function birthPerks(c: Ctx, p: BirthPerks | undefined) {
  if (!p) return;
  const l = c.l;
  if (p.gifted) l.potential = Math.round(l.potential * (1 + 0.1 * clamp(p.gifted, 0, 3)) * 100) / 100;
  if (p.purse) l.money += 60;
  if (p.vessel) l.flags.vessel = clamp(p.vessel, 0, 3);
  if (p.kin) l.flags.kin = clamp(p.kin, 0, 2);
  if (p.keen) {
    const dull = (["nose", "ears", "eyes", "touch"] as const).filter((s) => !l.senses[s]);
    if (dull.length) l.senses[c.pick(dull)] = c.int(25, 45);
  }
  if (p.heirloom && typeof p.heirloom === "object" && p.heirloom.slot) {
    l.gear = l.gear.filter((g) => g.slot !== p.heirloom!.slot);
    l.gear.push(structuredClone(p.heirloom));
    c.log(`You were born holding on to something from before: ${p.heirloom.name}.`, "power");
  }
  if (p.bundle) {
    // Wanderer's Bundle (since 0.31): plain gear, only where the slot is empty.
    const kit: Item[] = [
      { id: "bundle-staff", name: "Traveller's staff", slot: "weapon", rarity: "common", power: 4, runes: [], slots: 1 },
      { id: "bundle-coat", name: "Road coat", slot: "armor", rarity: "common", power: 3, runes: [], slots: 1 },
      { id: "bundle-knot", name: "Knotted charm", slot: "charm", rarity: "common", power: 2, runes: [], slots: 1 },
    ];
    for (const k of kit) if (!l.gear.some((g) => g.slot === k.slot)) l.gear.push(k);
  }
  if (p.ember) l.flags.ember = 1;
  if (p.boon === "light") gainAb(c, "heaven-touched", "A little light came with you from above.");
  if (p.ash && p.ash > 0) {
    gainAb(c, "world-ash", "You were born with ash in your soul, from a world you once unmade.");
    const a = l.abilities.find((x) => x.id === "world-ash");
    if (a) a.lv = clamp(Math.floor(p.ash), 1, 10);
  }
  // Since 0.37 (realms.ts): the soul's count of unmade worlds, and its crown.
  for (const w of p.unmadeEver ?? []) l.flags[`ever:${w}`] = 1;
  if (p.crowned && p.crowned > 0) {
    gainAb(c, "god-of-all-worlds", "You were born the God of All Worlds: every world remembers you made it.");
    const a = l.abilities.find((x) => x.id === "god-of-all-worlds");
    if (a) a.lv = clamp(Math.floor(p.crowned), 1, 10);
  }
  if (p.boon === "family") {
    for (const x of l.people) if (x.role === "mother" || x.role === "father") x.bond = Math.max(x.bond, 90);
    l.money += 40;
    c.log("You were born into a warm house. Everyone here wanted you.", "good");
  }
}

// ------------------------------------------------------------------ the year

export function ageUp(life: Life): Result {
  if (!life.alive || life.pending || life.battle || life.spoils) return { life, lines: [], fights: [] };
  return withNotice(life, run(life, (c) => year(c)), `A year passed: age ${life.age + 1}`);
}

/** Notes what changed as a notice on the life (see notices.ts). */
function withNotice(before: Life, r: Result, title: string): Result {
  if (!title || r.life === before) return r;
  const w = world(r.life.world);
  const was = world(before.world);
  keepNotice(
    r.life,
    noticeOf(before, r.life, title, {
      energy: w.energy.name,
      currency: w.currency,
      tech: (id) => techDef(w, id)?.name ?? techDef(was, id)?.name,
      tierBefore: tier(before, was),
      tierAfter: tier(r.life, w),
    }),
  );
  return r;
}

/** Several years, spending each year's actions on the chosen focus. Stops at a choice or death. */
export function skipYears(life: Life, n: number): Result {
  let cur: Result = { life, lines: [], fights: [] };
  for (let i = 0; i < n && cur.life.alive && !cur.life.pending && !cur.life.battle && !cur.life.spoils; i++) {
    const trained = autoTrain(cur.life);
    const aged = ageUp(trained.life);
    cur = { life: aged.life, lines: [...cur.lines, ...trained.lines, ...aged.lines], fights: [...cur.fights, ...trained.fights, ...aged.fights] };
  }
  return cur;
}

function autoTrain(life: Life): Result {
  let cur: Result = { life, lines: [], fights: [] };
  const plan: Record<Life["focus"], string[]> = {
    body: ["train-body", "skill:weights", "train-body", "rest"],
    energy: ["train-energy", "train-control", "train-energy", "rest"],
    mind: ["study", "skill:study", "study", "rest"],
    balance: ["train-body", "train-energy", "study", "train-control"],
  };
  for (const id of plan[life.focus]) {
    if (cur.life.ap <= 0 || !cur.life.alive) break;
    const views = actions(cur.life);
    const stat: Record<string, StatId> = { "train-body": "body", "train-energy": "spirit", "train-control": "control", study: "mind" };
    const maxed = (x: string) => stat[x] !== undefined && cur.life.stats[stat[x]] >= 99.5;
    const open = (x: string) => !maxed(x) && views.some((v) => v.id === x && v.can === true);
    // A stat at its peak: train another, or practise a technique that isn't mastered.
    const instead = ["train-body", "train-energy", "train-control", "study"].find(open) ?? views.find((v) => v.can === true && cur.life.techs.some((t) => `tech:${t.id}` === v.id))?.id ?? "rest";
    const want = cur.life.stats.health < 50 ? "rest" : maxed(id) || !open(id) ? instead : id;
    const a = views.find((v) => v.id === want && v.can === true) ?? views.find((v) => v.id === "rest" && v.can === true);
    if (!a) break;
    const r = act(cur.life, a.id);
    cur = { life: r.life, lines: [...cur.lines, ...r.lines], fights: [...cur.fights, ...r.fights] };
  }
  return cur;
}

function year(c: Ctx) {
  const { l, w } = c;
  const prevEra = eraOf(w, yearOf(l));
  l.age++;
  // Years lived count with the age, before anything in the year can end the life (since 0.33).
  livedYear(c);
  const era = eraOf(w, yearOf(l));
  if (era !== prevEra) c.log(`A new age began: ${era.name}. ${era.blurb}`, "era");
  // A Grudgebound has no body to grow or wear out, and no living life to lead (undying.ts).
  const spirit = ghost(l);
  // Growing up and growing old.
  const grown = raceOf(l, w).mature ?? 16;
  if (!spirit && l.age <= grown) c.add("body", 1.5 + c.rand() * 2);
  if (!spirit && l.age >= 6 && l.age <= 18) c.add("mind", 1 + c.rand() * 2);
  const d = decline(l, w);
  if (d < 1) {
    c.add("body", -(1 - d) * 4 * c.rand());
    c.add("spirit", -(1 - d) * 2 * c.rand());
  }
  l.stats.mood = clamp(l.stats.mood + (62 - l.stats.mood) * 0.25 + (c.rand() - 0.5) * 8);
  yearly(c);
  if (!l.alive) return;
  // Pacts, hidden deaths, stolen bodies, the vows, and a spirit's year.
  undyingYear(c);
  // Those sealed inside you talk, and sometimes try to get out (sealing.ts, since 0.34).
  if (c.l.alive) sealedYear(c, () => universal(c.l));
  if (c.l.alive && !spirit) becomingYear(c);
  if (!l.alive) return;
  // The game fights back (reckoning.ts, since 0.33): years lived, wrath, gods who strike first, what's sensed from
  // beyond, challengers. At most one a year.
  reckonYear(c, spirit);
  if (!l.alive) return;
  // Curses: what each does this year, and the years count down (curses.ts, since 0.29).
  if (!spirit) {
    curseYear(c);
    officeYear(c);
  }
  if (!l.alive) return;
  if (!spirit) {
    favourYear(c);
    intrudeYear(c);
    storyYear(c);
    counselYear(c);
    teamYear(c);
    spoilsYear(c);
  }
  l.stats.health = clamp(l.stats.health + 30 + l.skills.breath * 0.1 + healBonus(l), 0, healthCap(l));
  // People.
  for (const p of l.people) {
    if (!p.alive) continue;
    p.age++;
    p.bond = clamp(p.bond - 2);
    // Since 0.38 the long-lived of the cast age on their own clock.
    const old = p.age - oldAt(p);
    // A world's head (becomings.ts) doesn't die of age.
    if (old > 0 && p.role !== "lord" && c.chance(Math.min(0.5, (old / 30) ** 2) * careMult(l))) {
      p.alive = false;
      c.log(`Your ${roleName(p)} ${p.name} died at ${p.age}.`, "bad");
      if (["mother", "father", "spouse", "partner", "child", "sibling", "mentor"].includes(p.role)) noteChron(l, `Your ${roleName(p)} ${p.name} died at ${p.age}.`, "deed");
      l.stats.mood = clamp(l.stats.mood - (p.bond / 3 + 5));
      l.flags.grief = l.age;
    }
  }
  if (!spirit) lineYear(c, tier(l, w));
  if (spirit) {
    l.ap = apFor(l);
    l.sp = spFor(l);
    return;
  }
  // Work pays.
  if (l.path) {
    const p = w.paths.find((x) => x.id === l.path!.id);
    if (p) l.money += p.ranks[l.path.rank].pay;
  }
  if (l.flags.job && !l.job) l.money += l.flags.job;
  jobYear(c);
  w.hooks?.year?.(c);
  if (!l.alive) return;
  // What the year brings.
  const n = l.age < 5 ? (c.chance(0.5) ? 1 : 0) : c.chance(0.25) ? 2 : 1;
  for (let i = 0; i < n && !l.pending && l.alive; i++) {
    const ev = drawEvent(c);
    if (ev) fire(c, ev);
  }
  // Danger: the age you live in, and the work you do.
  if (l.alive && !l.pending && l.age >= 14) {
    const p = l.path ? w.paths.find((x) => x.id === l.path!.id) : undefined;
    const risk = era.danger * (p ? 0.3 + p.risk * 0.7 : 0.35) * 0.22 * dangerMult(l);
    if (c.chance(risk)) {
      // Whoever happens to be out there: the world's own people, not someone made to match you.
      const f = c.local(undefined, undefined, p ? Math.round(p.risk) : 0);
      const gap = c.tier() - tierOf(f.rating);
      if (gap >= 3 && c.chance(0.85)) c.log(`${cap(f.name)} sized you up and thought better of it.`);
      else {
        c.log(`Trouble found you: ${f.name}.`, "bad");
        c.fight(f, { lethal: 0.35, title: `Ambush: ${f.name}`, ambush: true });
      }
    }
  }
  if (l.alive && c.chance(0.035 * illnessMult(l))) {
    const hit = c.int(15, 45);
    l.stats.health = clamp(l.stats.health - hit);
    c.log(c.pick(["You fell badly ill.", "A fever kept you in bed for a month.", "You caught a sickness going around."]) + ` (−${hit} health)`, "bad");
    if (l.stats.health > 0) c.cond("sick", 1);
    if (l.stats.health <= 0) c.die("an illness took you.");
  }
  // Old age: the Undying are past it, and on the Vessel road a worn-out body gives way to a new one.
  const span = lifespan(l, w);
  if (l.alive && l.age > span * 0.85 && !ageless(l)) {
    const x = (l.age - span * 0.85) / (span * 0.3);
    if (c.chance(Math.min(0.9, x * x + 0.02)) && !oldAgeJump(c)) {
      livedOutDays(c);
      c.die(c.pick(OLD_AGE));
    }
  }
  // Strong rivals grow, someone in town wakes a power, and you feel what's in reach; and the world's own
  // stories (fixed omens, not the story's dice).
  if (l.alive) rivalYear(c, rating(l, w));
  if (l.alive) scenarioYear(c);
  // Since 0.32: one of the threads, at the pace chosen in the menu, when nothing else is waiting.
  if (l.alive) threadYear(c, THREADS);
  // Since 0.38: the cast of forty grow, meet their fates, and cross your path in their own years.
  if (l.alive) castYear(c);
  l.ap = apFor(l);
  l.sp = spFor(l);
}

export function roleName(p: Person): string {
  const g = p.gender === "f";
  const names: Record<Role, string> = {
    mother: "mother",
    father: "father",
    sibling: g ? "sister" : "brother",
    friend: "friend",
    mentor: "teacher",
    rival: "rival",
    partner: g ? "girlfriend" : "boyfriend",
    spouse: g ? "wife" : "husband",
    child: g ? "daughter" : "son",
    follower: "follower",
    lord: g ? "head of her kind" : "head of his kind",
  };
  return names[p.role];
}

/** Years before an event that can happen again does. */
const EVENT_GAP = 7;

function drawEvent(c: Ctx): LifeEvent | undefined {
  const { l } = c;
  const y = yearOf(l);
  const pool = ALL_EVENTS(c.w).filter(
    (e) =>
      e.weight > 0 &&
      l.age >= e.ages[0] &&
      l.age <= e.ages[1] &&
      (!e.years || (y >= e.years[0] && y <= e.years[1])) &&
      !(e.once && l.flags[`e:${e.id}`]) &&
      // The same thing doesn't happen again for a while.
      !(l.flags[`last:${e.id}`] !== undefined && y - l.flags[`last:${e.id}`] < EVENT_GAP) &&
      (!e.when || e.when(c)),
  );
  return pool.length ? weighted(c, pool) : undefined;
}

function fire(c: Ctx, e: LifeEvent) {
  if (e.once) c.l.flags[`e:${e.id}`] = 1;
  else c.l.flags[`last:${e.id}`] = yearOf(c.l);
  const text = e.text(c);
  if (e.choices?.length) {
    c.ask(e.id, text, e.choices.map((x) => ({ id: x.id, label: typeof x.label === "string" ? x.label : x.label(c) })));
    c.log(text);
  } else {
    c.log(text);
    e.run?.(c);
  }
}

/** Answers the question the life is waiting on. */
export function choose(life: Life, option: string): Result {
  const p = life.pending;
  if (!p || life.battle || life.spoils) return { life, lines: [], fights: [] };
  let title = "";
  const r = runOut(life, (c, out) => {
    const ev = ALL_EVENTS(c.w).find((e) => e.id === p.event);
    const ch = ev?.choices?.find((x) => x.id === option);
    c.l.pending = null;
    c.data = p.data ?? {};
    if (!ch) return;
    title = typeof ch.label === "string" ? ch.label : ch.label(c);
    c.log(`You chose: ${title}.`);
    if (manual(c.l)) {
      if (probeRun(c, out, { kind: "choose", event: p.event, id: option, rng: c.l.rng, ...(p.data ? { data: p.data } : {}), label: title }, (cc) => ch.run(cc))) return;
    } else ch.run(c);
  });
  return withNotice(life, r, title && `You chose: ${title}`);
}

// ------------------------------------------------------------------ actions

export interface ActionView {
  id: string;
  group: ActionDef["group"];
  label: string;
  blurb: string;
  cost: number;
  can: true | string;
}

function actionDefs(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  const old = (a: number) => (l.age >= a ? true : `From age ${a}`);
  list.push(
    {
      id: "train-body",
      group: "train",
      label: "Train your body",
      blurb: w.bodyTrain[0],
      cost: 1,
      can: () => old(5),
      run: (c) => {
        const g = c.gain("body", 6);
        if (l.skills.weights > 20) c.skill("weights", 1);
        c.log(`${c.pick(w.bodyTrain)} ${gained(g, "body")}`);
      },
    },
    {
      id: "train-energy",
      group: "train",
      label: `Grow your ${w.energy.name}`,
      blurb: w.energy.train[0],
      cost: 1,
      can: () => (l.flags.noEnergy ? `You have no ${w.energy.name}` : old(5)),
      run: (c) => {
        const g = c.gain("spirit", 6);
        c.gain("control", 1.5);
        c.log(`${c.pick(w.energy.train)} ${gained(g, w.energy.name)}`);
      },
    },
    {
      id: "train-control",
      group: "train",
      label: `Control your ${w.energy.name}`,
      blurb: w.energy.control[0],
      cost: 1,
      can: () => (l.flags.noEnergy ? `You have no ${w.energy.name}` : old(5)),
      run: (c) => {
        const g = c.gain("control", 6);
        c.log(`${c.pick(w.energy.control)} ${gained(g, "control")}`);
      },
    },
    {
      id: "study",
      group: "train",
      label: "Study",
      blurb: "Books, maps, history, other people's techniques.",
      cost: 1,
      can: () => old(5),
      run: (c) => c.log(`You studied hard. ${gained(c.gain("mind", 6), "mind")}`),
    },
    {
      id: "rest",
      group: "train",
      label: "Rest and heal",
      blurb: `Sleep, eat well, see the ${w.body.heal}.`,
      cost: 1,
      can: () => (l.stats.health >= healthCap(l) && l.stats.mood >= 90 && !l.wounds.some((x) => x.heal > 0) && !l.conditions.some((x) => x.id === "bleeding" || x.id === "exhausted") ? "You're rested" : true),
      run: (c) => {
        const before = l.stats.health;
        l.stats.health = clamp(l.stats.health + 35 + healBonus(l) / 2, 0, healthCap(l));
        l.stats.mood = clamp(l.stats.mood + 6);
        const healing = l.wounds.filter((x) => x.heal > 0);
        if (healing.length && c.chance(0.4)) {
          const wd = healing.reduce((a, b) => (b.heal > a.heal ? b : a));
          wd.heal--;
          if (wd.heal <= 0) l.wounds = l.wounds.filter((x) => x !== wd);
        }
        const eased = l.conditions.filter((x) => x.id === "bleeding" || x.id === "exhausted" || (x.id === "sick" && c.chance(0.5)));
        l.conditions = l.conditions.filter((x) => !eased.includes(x));
        c.log(`You rested. (+${Math.round(l.stats.health - before)} health)${eased.length ? ` No longer ${eased.map((x) => x.id).join(" or ")}.` : ""}`);
      },
    },
  );
  // Since 0.35.2: the first years have their own things to do, so a baby's year is more than "rest" (the critic bot found
  // ages 0 to 4 had two choices and a slow patch at the start of most lives). Small gains, and each a line of its own.
  const little = (from: number, to: number) => (l.age < from ? `From age ${from}` : l.age > to ? OUTGROWN : true);
  list.push(
    {
      id: "play",
      group: "train",
      label: "Play",
      blurb: "Blocks, chases, games with no rules. It's how small people grow.",
      cost: 1,
      can: () => little(0, 7),
      run: (c) => {
        l.stats.mood = clamp(l.stats.mood + 8);
        const what = c.pick(["body", "mind", "charm"] as const);
        c.add(what, 1.5);
        c.log(
          c.pick([
            "You built a tower of cups and knocked it down, laughing.",
            "You chased the chickens until the chickens chased you.",
            "You played hide and seek and were found last, asleep.",
            "You made a kingdom out of sticks and declared yourself its ruler.",
            "You and the other children played at being heroes. You were the monster, and loved it.",
          ]) + ` (+1.5 ${what})`,
        );
      },
    },
    {
      id: "explore",
      group: "train",
      label: "Explore",
      blurb: "Every corner of home, then the street, then further than you're allowed.",
      cost: 1,
      can: () => little(1, 8),
      run: (c) => {
        c.add("mind", 1.5);
        const r = c.rand();
        if (r < 0.15) {
          const coins = c.int(1, 6);
          l.money += coins;
          c.log(`You found ${c.pick(["a coin wedged between two stones", "a shiny thing in the gutter that turned out to be money", "a lost purse with almost nothing in it"])}. (+${coins})`, "good");
        } else if (r < 0.22) {
          l.stats.health = clamp(l.stats.health - 4);
          c.log(`${c.pick(["You climbed something you shouldn't have, and came down faster.", "You found out what a bee's nest is."])} (−4 health)`, "bad");
        } else if (r < 0.3 && !l.flags.noEnergy) {
          c.add("spirit", 1);
          c.log(`Down a lane you'd never taken, you felt ${w.energy.name} in the air, thick as fog. (+1 ${w.energy.name})`);
        } else c.log(c.pick(["You found a way onto the roof.", "You followed a cat through three gardens.", "You learned where every path near home goes. (+1.5 mind)", "You found the best hiding place in the whole town."]));
      },
    },
    {
      id: "stories",
      group: "people",
      label: "Listen to stories",
      blurb: "The old ones know how the world began, and who to be afraid of.",
      cost: 1,
      can: () => little(2, 10),
      run: (c) => {
        c.add("mind", 2);
        const era = eraOf(w, yearOf(l));
        c.log(
          c.pick([
            `Someone old told you how ${w.energy.name} first came into the world. You asked for it again the next night.`,
            `You heard stories of ${era?.name ?? "the old days"}, and who was strong then.`,
            "A story about a hero who lost everything and won anyway. You acted it out for weeks.",
            "A story about a monster that eats children who don't sleep. You slept with the lamp on.",
            `A story about ${w.name}'s strongest, and where they came from. Somewhere like here, it turns out.`,
          ]) + " (+2 mind)",
        );
      },
    },
    {
      id: "mimic",
      group: "train",
      label: "Copy the grown-ups",
      blurb: "The way they stand, breathe and move. Nobody's teaching you yet; you're watching anyway.",
      cost: 1,
      can: () => little(3, 5),
      run: (c) => {
        const stat = l.flags.noEnergy ? "body" : c.pick(["body", "control"] as const);
        c.add(stat, 1.5);
        c.log(
          stat === "control"
            ? `You copied the way the grown-ups breathe their ${w.energy.name}. Something in you copied it back. (+1.5 control)`
            : `You copied the grown-ups' stances until you fell over, then did it again. (+1.5 body)`,
        );
      },
    },
  );
  for (const s of SKILLS) {
    list.push({
      id: `skill:${s.id}`,
      group: "train",
      label: s.name,
      blurb: `${s.train} ${s.blurb}`,
      cost: 1,
      can: () => old(s.id === "weights" ? 8 : 6),
      run: (c) => {
        const g = c.skill(s.id as SkillId, 7);
        if (s.id === "weights" && c.chance(Math.max(0, 0.12 - l.stats.body / 500))) {
          c.wound(2, "torso", "strain");
          c.log("You went too heavy too soon and hurt your back.", "bad");
        }
        c.log(`${s.name}: ${s.train.split(".")[0].toLowerCase()}. (+${g.toFixed(1)})`);
      },
    });
  }
  list.push({
    id: "senses",
    group: "train",
    label: "Sharpen your senses",
    blurb: "Train blindfolded: smell, hear and feel your way through.",
    cost: 1,
    can: () => (Object.values(l.senses).some((v) => v > 0) || l.skills.stillness >= 30 ? old(6) : "Needs a keen sense or Stillness 30"),
    run: (c) => {
      const keys = Object.keys(l.senses) as (keyof Life["senses"])[];
      const top = keys.reduce((a, b) => (l.senses[a] >= l.senses[b] ? a : b));
      l.senses[top] = clamp(l.senses[top] + 5 * (0.7 + c.rand() * 0.6) * (1 - l.senses[top] / 120));
      const other = c.pick(keys);
      if (other !== top) l.senses[other] = clamp(l.senses[other] + 1.5);
      c.log("You trained blindfolded until the world came through your other senses.");
      if (!l.will.awake.includes("sense") && l.senses[top] >= 70 && l.skills.stillness >= 50 && c.chance(0.15)) c.awaken("sense", "One morning you heard intent itself.");
    },
  });
  for (const k of WILLS) {
    list.push({
      id: `will:${k.id}`,
      group: "powers",
      label: `Train ${k.name}`,
      blurb: `${k.blurb} ${k.train}`,
      cost: 1,
      can: () => (l.will.awake.includes(k.id) ? true : k.awaken),
      run: (c) => {
        const before = l.will[k.id];
        l.will[k.id] = clamp(before + 6 * Math.sqrt(l.potential) * (0.7 + c.rand() * 0.6) * (1 - before / 115));
        c.log(`${k.train.split(".")[0]}. (+${(l.will[k.id] - before).toFixed(1)} ${k.name})`);
      },
    });
  }
  list.push({
    id: "presence",
    group: "powers",
    label: "Hone your presence",
    blurb: "Bloodlust you can aim: weaker foes freeze or run. Grows with every real win too.",
    cost: 1,
    can: () => old(12),
    run: (c) => {
      l.presence = clamp(l.presence + 4 * (0.7 + c.rand() * 0.6) * (1 - l.presence / 110));
      c.log("You practised pressing your presence on beasts and bullies until they looked away.");
    },
  });
  for (const d of w.techs) {
    const known = l.techs.find((t) => t.id === d.id);
    if (known && known.mastery >= 100) continue;
    list.push({
      id: `tech:${d.id}`,
      group: "powers",
      label: known ? `${d.name} (${Math.round(known.mastery)}%)` : `Learn ${d.name}`,
      blurb: `${d.blurb} How: ${d.train}${d.invented && d.invented > c.year ? ` Nobody knows it yet (it'll appear around year ${d.invented}): you'd be inventing it, at half speed.` : ""}`,
      cost: 1,
      can: () => {
        const m = meets(c, d.needs);
        if (m !== true) return m;
        if (d.invented && d.invented > c.year && l.stats.mind < 35) return "Inventing it needs mind 35";
        return true;
      },
      run: (c) => {
        const fresh = c.learn(d.id);
        const g = c.practise(d.id);
        c.log(fresh ? `You began ${l.techs.find((t) => t.id === d.id)!.founded ? "inventing" : "learning"} ${d.name}. (${Math.round(g)}%)` : `You practised ${d.name}. (+${Math.round(g)}%)`);
      },
    });
  }
  // Fighting.
  list.push(
    {
      id: "spar",
      group: "fight",
      label: "Spar",
      blurb: "A safe match with someone your level. Good for fight sense and techniques.",
      cost: 1,
      can: () => old(6),
      run: (c) => {
        const f = c.strongest("human", c.pick(["a training partner", "an older student", "a sparring rival", "a visiting fighter"]), 4);
        const r = c.fight(f, { lethal: 0, spar: true, title: `Spar: ${f.name}` });
        const t = pickTech(c);
        if (t) c.practise(t.id, 4);
        if (r.won) c.skill("eye", 1);
      },
    },
    {
      id: "trouble",
      group: "fight",
      label: "Look for a real fight",
      blurb: "Go looking for trouble. You'll find one of a dozen kinds (a challenge, an ambush, a hostage, a thief, a duel at dawn, a gang...), and choose how you go in.",
      cost: 1,
      can: () => old(10),
      run: (c) => {
        // Since 0.28: an encounter, and a question of how you go in (encounters.ts).
        startEncounter(c);
      },
    },
  );
  // Strong rivals (with their own power) have their own fights, in rivals.ts.
  const rival = l.people.find((p) => p.role === "rival" && p.alive && p.power === undefined);
  if (rival)
    list.push({
      id: "rival",
      group: "fight",
      label: `Challenge ${rival.name}`,
      blurb: "Your rival. Beat them and they'll respect you; lose and they'll gloat.",
      cost: 1,
      can: () => old(8),
      run: (c) => {
        const rv = l.people.find((p) => p.id === rival.id)!;
        const t = clamp((rv.tier ?? c.tier()) + (c.chance(0.4) ? 1 : 0), 1, 10);
        rv.tier = t;
        const r = c.fight(personFoe(rv, c.foe(t, "human", rv.name)), { lethal: 0.05, title: `Rival match: ${rv.name}` });
        rv.bond = clamp(rv.bond + (r.won ? 8 : -3));
        if (r.won) l.stats.mood = clamp(l.stats.mood + 8);
      },
    });
  // Paths.
  for (const p of w.paths) {
    if (l.path?.id === p.id) continue;
    list.push({
      id: `join:${p.id}`,
      group: "path",
      label: `Join: ${p.name}`,
      blurb: p.blurb,
      cost: 1,
      can: () => {
        if (l.path) return "Leave your path first";
        if (p.bars?.some((b) => l.traits.includes(b) || l.origin === b || l.race === b)) return "They won't take you";
        if (p.years && (c.year < p.years[0] || c.year > p.years[1])) return p.years[0] > c.year ? `Doesn't exist until year ${p.years[0]}` : "Gone by now";
        if (l.age < p.join[0]) return `From age ${p.join[0]}`;
        if (l.age > p.join[1]) return `Only until age ${p.join[1]}`;
        return p.needs ? meets(c, p.needs) : true;
      },
      run: (c) => {
        l.path = { id: p.id, rank: 0, since: c.year };
        c.log(`You joined ${p.name} as ${p.ranks[0].name}.`, "good");
      },
    });
  }
  if (l.path) {
    const p = w.paths.find((x) => x.id === l.path!.id)!;
    const next = p.ranks[l.path.rank + 1];
    list.push({
      id: "work",
      group: "fight",
      label: p.work,
      blurb: `Work for ${p.name}: pay and renown, with real danger.`,
      cost: 1,
      run: (c) => {
        // The work's own danger: a higher rank and a riskier trade meet harder people, however strong you are.
        const t = clamp(1 + l.path!.rank + Math.round(p.risk * 2) + c.pick([-1, 0, 0, 1]), 1, 10);
        const f = c.foe(t);
        const r = c.fight(f, { lethal: 0.3 * p.risk + 0.03, title: `${p.work}: ${f.name}` });
        if (r.won && l.alive) {
          const pay = Math.round(p.ranks[l.path!.rank].pay * 0.3 * t + 5);
          l.money += pay;
          l.renown += 1;
          c.log(`It paid ${pay} ${w.currency}.`, "good");
        }
      },
    });
    if (next)
      list.push({
        id: "promote",
        group: "path",
        label: `Try for ${next.name}`,
        blurb: `${tierName(w, next.tier)} or stronger${next.renown ? `, renown ${next.renown}` : ""}${next.age ? `, age ${next.age}` : ""}. An examiner tests you.`,
        cost: 1,
        can: () => {
          if (c.tier() < next.tier) return `Needs ${tierName(w, next.tier)}`;
          if (next.renown && l.renown < next.renown) return `Needs renown ${next.renown}`;
          if (next.age && l.age < next.age) return `From age ${next.age}`;
          return true;
        },
        run: (c) => {
          const r = next.tier >= 3 ? c.fight(c.foe(next.tier, "human", "the examiner"), { lethal: 0, spar: true, title: `Exam for ${next.name}` }) : null;
          if (!r || r.won) {
            l.path!.rank++;
            l.renown += 3;
            l.stats.mood = clamp(l.stats.mood + 10);
            c.log(`You became ${next.name}.`, "power");
          } else c.log(`You weren't ready for ${next.name}. Next year.`, "bad");
        },
      });
    list.push({
      id: "leave",
      group: "path",
      label: `Leave ${p.name}`,
      blurb: "Walk away from your rank and pay.",
      cost: 0,
      run: (c) => {
        c.log(`You left ${p.name}.`);
        l.path = null;
      },
    });
  }
  // A trade: ten jobs with ranks (jobs.ts). An old save's ordinary job still pays until a trade is taken.
  list.push(...jobActions(c));
  // People.
  for (const p of l.people) {
    // A world's head is met by audience (becomings.ts).
    if (!p.alive || p.role === "lord") continue;
    list.push({
      id: `person:${p.id}:time`,
      group: "people",
      label: `Time with ${p.name}`,
      blurb: `Your ${roleName(p)}.`,
      cost: 1,
      can: () => (p.seen === c.year ? "Already this year" : true),
      run: (c) => {
        const q = l.people.find((x) => x.id === p.id)!;
        q.seen = c.year;
        const g = c.int(6, 16);
        q.bond = clamp(q.bond + g);
        feel(q, { trust: Math.round(g * 0.6) });
        l.stats.mood = clamp(l.stats.mood + 4);
        c.log(`You spent time with ${q.name}. (bond +${g})`, "good");
      },
    });
    if (p.role === "mentor" || p.role === "rival" || p.role === "friend")
      list.push({
        id: `person:${p.id}:train`,
        group: "people",
        label: `Train with ${p.name}`,
        blurb: p.role === "mentor" ? "Your teacher pushes a technique or your control further." : "A hard spar.",
        cost: 1,
        can: () => old(6),
        run: (c) => {
          const q = l.people.find((x) => x.id === p.id)!;
          q.bond = clamp(q.bond + 4);
          feel(q, { respect: 3 });
          if (q.role === "mentor") {
            const t = l.techs.filter((x) => x.mastery < 100);
            if (t.length) {
              const pick = c.pick(t);
              const g = c.practise(pick.id, 20);
              c.log(`${q.name} drilled you in ${techDef(w, pick.id)?.name ?? pick.id}. (+${Math.round(g)}%)`);
            } else c.log(`${q.name} drilled your control. ${gained(c.gain("control", 8), "control")}`);
          } else c.fight(c.foe(q.tier ?? c.tier(), "human", q.name), { lethal: 0, spar: true, title: `Spar with ${q.name}` });
        },
      });
    if (p.role === "mother" || p.role === "father")
      list.push({
        id: `person:${p.id}:money`,
        group: "people",
        label: `Ask ${p.name} for money`,
        blurb: "Worth a try.",
        cost: 1,
        can: () => (c.flag(`asked:${p.id}`) === c.year ? "Already this year" : old(6)),
        run: (c) => {
          c.setFlag(`asked:${p.id}`, c.year);
          if (c.chance(p.bond / 140)) {
            const m = c.int(2, 25);
            l.money += m;
            c.log(`${p.name} gave you ${m} ${w.currency}.`, "good");
          } else c.log(`${p.name} said no.`);
        },
      });
    if (p.role === "partner")
      list.push({
        id: `person:${p.id}:propose`,
        group: "people",
        label: `Propose to ${p.name}`,
        blurb: "They might say yes.",
        cost: 1,
        can: () => (l.age < 18 ? "From age 18" : p.age < 18 ? `${p.name} isn't 18 yet` : true),
        run: (c) => {
          const q = l.people.find((x) => x.id === p.id)!;
          if (c.chance(q.bond / 110)) {
            q.role = "spouse";
            l.stats.mood = clamp(l.stats.mood + 20);
            c.log(`${q.name} said yes. You married.`, "good");
            remember(l, q, "You married.", { trust: 15 });
            noteChron(l, `You married ${q.name}.`, "deed");
          } else {
            q.bond = clamp(q.bond - 15);
            c.log(`${q.name} said not yet.`, "bad");
          }
        },
      });
    if (p.role === "spouse")
      list.push({
        id: `person:${p.id}:child`,
        group: "people",
        label: "Try for a child",
        blurb: `With ${p.name}.`,
        cost: 1,
        // Since 0.33 the Blood road's price says what it is and what's still open, and someone who keeps their youth
        // isn't too old at 56 (found in a playtest of a 450-year life that couldn't have children).
        can: () =>
          noChildren(l)
            ? "The Blood road's price: your blood no longer quickens. You can still take in a child"
            : cursedBarren(l)
              ? "No day of the year is yours (Ra's curse). You can still take in a child"
              : c.flag("tried") === c.year
                ? "Already this year"
                : (l.age > 55 && !keepsYouth(l)) || p.age > 55
                  ? "Too old now. You can still take in a child"
                  : true,
        run: (c) => {
          c.setFlag("tried", c.year);
          if (c.chance(0.55)) {
            const sp = l.people.find((x) => x.id === p.id)!;
            const mixed = childOf(l, w, sp);
            const kid = c.addPerson("child", { bond: 80, potential: Math.round((l.potential * 0.6 + (0.8 + c.rand() * 0.5) * 0.4 + (mixed.race ? 0.05 : 0)) * 100) / 100, ...mixed });
            l.stats.mood = clamp(l.stats.mood + 15);
            c.log(`Your ${roleName(kid)} ${kid.name} was born${mixed.race ? `, a ${raceOf({ ...l, race: mixed.race }, w).name.toLowerCase()}` : ""}.`, "good");
            noteChron(l, `Your ${roleName(kid)} ${kid.name} was born.`, "deed");
            remember(l, sp, `Your ${roleName(kid)} ${kid.name} was born.`, { trust: 8 });
          } else c.log("Not this year.");
        },
      });
  }
  const ADOPT_COST = 50;
  // Since 0.33 anyone grown can take in a child who needs a home, on any road and at any age: an heir like any other.
  list.push({
    id: "adopt",
    group: "people",
    label: "Take in a child",
    blurb: `A child with nobody: an orphan, a foundling, a runaway. They'll take your name, and can carry your life on. Costs ${ADOPT_COST} ${w.currency}.`,
    cost: 1,
    can: () => {
      if (l.age < 20) return "From age 20";
      if (l.people.filter((p) => p.role === "child" && p.alive).length >= 8) return "Your house is full (8 children)";
      if (l.flags.adopted !== undefined && livedOf(l) - l.flags.adopted < 3) return "Once every three years";
      if (l.money < ADOPT_COST) return `Needs ${ADOPT_COST} ${w.currency}`;
      return true;
    },
    run: (c) => {
      c.setFlag("adopted", livedOf(l));
      l.money -= ADOPT_COST;
      const kid = c.addPerson("child", { age: c.int(0, 8), bond: c.int(50, 75), potential: Math.round((0.8 + c.rand() * 0.5) * 100) / 100, note: "taken in" });
      l.stats.mood = clamp(l.stats.mood + 10);
      c.log(`You took in ${kid.name} (${kid.age}). ${kid.gender === "f" ? "She" : "He"} has a home now, and your name.`, "good");
      noteChron(l, `You took in ${kid.name}.`, "deed");
    },
  });
  if (!l.people.some((p) => (p.role === "partner" || p.role === "spouse") && p.alive))
    list.push({
      id: "date",
      group: "people",
      label: "Look for love",
      blurb: "Charm helps.",
      cost: 1,
      can: () => (c.flag("dated") === c.year ? "Already this year" : old(16)),
      run: (c) => {
        c.setFlag("dated", c.year);
        if (c.chance(0.25 + l.stats.charm / 160)) {
          // Teenagers meet other 16- and 17-year-olds; adults meet adults.
          const gap = c.int(-3, 3);
          const age = l.age < 18 ? Math.min(17, Math.max(16, l.age + gap)) : Math.max(18, l.age + gap);
          const p = c.addPerson("partner", { age, bond: c.int(45, 70), gender: l.gender === "f" ? (c.chance(0.85) ? "m" : "f") : c.chance(0.85) ? "f" : "m" });
          c.log(`You started seeing ${p.name}.`, "good");
        } else c.log("No luck this year.");
      },
    });
  list.push({
    id: "friends",
    group: "people",
    label: "Meet people",
    blurb: "Go out. Make a friend.",
    cost: 1,
    can: () => (c.flag("met") === c.year ? "Already this year" : old(5)),
    run: (c) => {
      c.setFlag("met", c.year);
      if (c.chance(0.35 + l.stats.charm / 200)) {
        const p = c.addPerson("friend", { age: l.age + c.int(-2, 2), bond: c.int(40, 65), tier: c.tier() });
        c.log(`You made a friend: ${p.name}.`, "good");
      } else c.log("Nobody clicked.");
    },
  });
  for (const a of w.hooks?.actions?.(c) ?? []) list.push(a);
  for (const a of extraActions(c)) list.push(a);
  // The roads to the Undying, the seal arts and pacts; a Grudgebound has only these and a little training.
  list.push(...undyingActions(c), ...sealActions(c), ...becomingActions(c));
  // The map's wild places and the mission office (since 0.27).
  list.push(...mapActions(c), ...missionActions(c), ...farActions(c));
  // Breaking the curses on you (since 0.29).
  list.push(...curseActions(c));
  // Veiling your power (reckoning.ts, since 0.33).
  list.push(...reckonActions(c));
  // Your world's wall and the one way past it (walls.ts, since 0.36).
  list.push(...wallActions(c, c.tier()));
  // Since 0.36 each world trains its own way, with scenes at 5, 15 and 30 sessions (regimens.ts).
  list.push(...regimenActions(c));
  const out = ghost(l) ? list.filter((a) => a.group === "undying" || SPIRIT_KEEP.has(a.id)) : list;
  // What this life's challenges close (challenges.ts, since 0.33).
  if (!l.challenges?.length) return out;
  return out.map((a) => {
    const why = challengeBlock(l, a.id);
    return why ? { ...a, can: () => why } : a;
  });
}

/**
 * Locked for a long while, not just this year: too young, the wrong rank, a style or a power you don't have, the
 * Crossroads not open. The page folds these away so what you can do stays near the top, and the critic bot only
 * calls the rest teasers (since 0.35.2; before, only techniques folded). Points, money and health stay in view.
 */
export function longLocked(a: ActionView): boolean {
  if (a.can === true) return false;
  if (/points left|this year|first$|^Not (enough|this|here|while|for you now)/i.test(a.can)) return false;
  if (/^Needs \d+ \S+$/.test(a.can)) return false;
  return /^(Not |Needs:? |Only |From age|From year|From [A-Z]|From the |No .* yet|Reach power|The Crossroads isn't open|Doesn't exist until|Wakes |Tier \d+ needed|Kill a |Learn the basics)/.test(a.can);
}

/** A small child's doing, once you're too old for it: it leaves the list (since 0.35.2; the critic bot found these locked for a whole life). */
const OUTGROWN = "You've outgrown it";

export function actions(life: Life): ActionView[] {
  const l: Life = upgrade(structuredClone(life));
  const c = makeCtx(l, { lines: [], fights: [] });
  const out: ActionView[] = [];
  for (const a of actionDefs(c)) {
    let can: true | string = a.can ? a.can(c) : true;
    if (can === OUTGROWN) continue;
    if (can === true && !life.alive) can = "This life is over";
    if (can === true && life.pending) can = "Answer the question first";
    if (can === true && life.battle) can = "Finish the fight first";
    if (can === true && life.spoils) can = "Decide what to take from the fight first";
    const free = isFreeSession(l, a, yearOf(l));
    if (can === true && !free && a.cost > pointsFor(life, a)) can = isSocial(a) ? "No social points left this year" : "No action points left this year";
    out.push({ id: a.id, group: a.group, label: a.label, blurb: a.blurb, cost: free ? 0 : a.cost, can });
  }
  return out;
}

export function act(life: Life, id: string): Result {
  if (life.battle || life.spoils) return { life, lines: [], fights: [] };
  let title = "";
  const r = runOut(life, (c, out) => {
    const a = actionDefs(c).find((x) => x.id === id);
    if (!a || !c.l.alive || c.l.pending) return;
    const can = a.can ? a.can(c) : true;
    if (can !== true) return;
    // A free training session costs nothing; otherwise pay in action or social points.
    if (isFreeSession(c.l, a, c.year)) {
      c.l.flags.freeUsed = (c.l.flags.freeYear === c.year ? (c.l.flags.freeUsed ?? 0) : 0) + 1;
      c.l.flags.freeYear = c.year;
    } else {
      if (a.cost > pointsFor(c.l, a)) return;
      if (isSocial(a)) c.l.sp = (c.l.sp ?? 0) - a.cost;
      else c.l.ap -= a.cost;
    }
    title = a.label;
    if (manual(c.l)) {
      if (probeRun(c, out, { kind: "act", id, rng: c.l.rng, label: a.label }, (cc) => a.run(cc))) {
        if (c.l.battle) title = "";
        return;
      }
    } else a.run(c);
    // Training on almost nothing left can kill you (reckoning.ts, since 0.33).
    if (a.group === "train") overreach(c);
    if (c.l.alive) favourFor(c, id);
  });
  return withNotice(life, r, title);
}

export function setFocus(life: Life, focus: Life["focus"]): Life {
  return { ...life, focus };
}

// ------------------------------------------------------------------ after death

/** Carry on as one of your children. */
export function continueAs(life: Life, childId: string, perks?: BirthPerks): Result | null {
  const kid = life.people.find((p) => p.id === childId && p.role === "child" && p.alive);
  if (!kid || life.alive) return null;
  const w = world(life.world);
  const origin = originOf(life, w);
  const base = newLife({
    world: life.world,
    seed: (life.rng ^ 0x9e3779b9) >>> 0,
    year: clamp(yearOf(life) - kid.age, 0, 1000),
    origin: origin.inherit ? origin.id : w.origins[0].id,
    gender: kid.gender,
    name: kid.name,
    perks: { ...perks, heirloom: undefined, boon: undefined },
    mainline: true,
  });
  return run(base.life, (c) => {
    const l = c.l;
    const prev = upgrade(structuredClone(life));
    l.family = life.family;
    nameGiftFor(c);
    l.race = kid.race ?? life.race;
    // Gifts of the family's people, not of whoever newLife guessed.
    l.abilities = [...l.abilities.filter((a) => abilityDef(a.id)?.kind !== "race"), ...raceGifts(w.id, l.race).map((id) => ({ id, lv: 1, xp: 0 }))];
    const traits = prev.abilities.filter((a) => abilityDef(a.id)?.kind === "trait" && abilityDef(a.id)?.from.includes("birth") && !l.abilities.some((x) => x.id === a.id));
    if (traits.length && c.chance(0.3)) {
      const t = c.pick(traits);
      l.abilities.push({ id: t.id, lv: 1, xp: 0 });
      c.log(`You inherited ${abilityDef(t.id)!.name} from ${life.name}.`, "power");
    }
    // What the parent chose to pass down before dying.
    for (const id of kid.gifts ?? []) {
      const from = prev.abilities.find((a) => a.id === id);
      if (!from || !abilityDef(id) || !raceOk(l, abilityDef(id)!)) continue;
      const lv = Math.max(1, Math.ceil(from.lv / 2));
      const have = l.abilities.find((a) => a.id === id);
      if (have) have.lv = Math.max(have.lv, lv);
      else l.abilities.push({ id, lv, xp: 0 });
      c.log(`${life.name} passed ${abilityDef(id)!.name} down to you (level ${lv}).`, "power");
    }
    l.branch = [...(prev.branch ?? [])];
    l.karma = Math.round((prev.karma ?? 0) * 0.2);
    l.favour = Object.fromEntries(Object.entries(prev.favour ?? {}).map(([g, n]) => [g, Math.round(n * 0.25)]));
    l.place = prev.place;
    l.potential = Math.round((kid.potential ?? l.potential) * (1 + 0.1 * clamp(perks?.gifted ?? 0, 0, 3)) * 100) / 100;
    l.generation = life.generation + 1;
    l.money = Math.round(life.money * 0.6);
    l.people = l.people.filter((p) => p.role === "sibling");
    const dead = c.addPerson(life.gender === "f" ? "mother" : "father", { name: life.name, gender: life.gender, age: life.age, alive: false, bond: kid.bond });
    const spouse = life.people.find((p) => p.role === "spouse");
    if (spouse) c.addPerson(spouse.gender === "f" ? "mother" : "father", { name: spouse.name, gender: spouse.gender, age: spouse.age, alive: spouse.alive, bond: 70 });
    for (const s of life.people.filter((p) => p.role === "child" && p.id !== kid.id)) c.addPerson("sibling", { name: s.name, gender: s.gender, age: s.age, alive: s.alive, bond: 60 });
    l.age = kid.age;
    l.lived = kid.age;
    // An heir plays on under the same challenges (challenges.ts, since 0.33).
    if (life.challenges?.length) l.challenges = [...life.challenges];
    const g = Math.min(kid.age, 16);
    l.stats.body = clamp(3 + g * 1.6);
    l.stats.mind = clamp(3 + Math.min(kid.age, 18) * 1.5);
    l.stats.spirit = clamp(l.stats.spirit + g * 0.8);
    if (kid.age >= 6) {
      const taught = life.techs.filter((t) => techDef(w, t.id)?.kind === "base").slice(0, 2);
      for (const t of taught) l.techs.push({ id: t.id, mastery: Math.min(40, t.mastery * 0.4) });
      if (taught.length) c.log(`${dead.name} taught you ${taught.map((t) => techDef(w, t.id)!.name).join(" and ")} before they died.`, "power");
    }
    c.log(`You carry on as ${l.name}, ${kid.age}, child of ${dead.name} (generation ${l.generation}).`, "era");
    l.ap = apFor(l);
    l.sp = spFor(l);
  });
}

/** Born again in another world, keeping a little of what this soul learned. Power starts over at that world's scale. */
export function reincarnate(life: Life, to: WorldId, seed: number, opts: Omit<NewLife, "world" | "seed"> = {}): Result {
  const from = world(life.world);
  const base = newLife({ ...opts, world: to, seed });
  return run(base.life, (c) => {
    const l = c.l;
    l.past = [...(life.past ?? []), `${life.name} ${life.family} of ${from.name} (${life.age})`];
    l.will.crownBorn = life.will.crownBorn || l.will.crownBorn;
    l.will.awake = [...life.will.awake];
    for (const k of ["sense", "iron", "crown"] as const) l.will[k] = Math.round(life.will[k] * 0.5);
    for (const s of SKILLS) l.skills[s.id] = Math.round(life.skills[s.id] * 0.3);
    for (const s of ["nose", "ears", "eyes", "touch"] as const) l.senses[s] = Math.max(l.senses[s], Math.round(life.senses[s] * 0.5));
    c.addTrait("remembers");
    const prev = upgrade(structuredClone(life));
    if (opts.perks?.vessel) prev.flags.vessel = clamp(opts.perks.vessel, 0, 3);
    const carried = soulCarry(prev);
    // A hell that wasn't climbed out of keeps the best of what the soul would have carried.
    if (life.after?.verdict === "fall" && life.after.done && life.after.passed === 0) {
      const lost = carried.keep.findIndex((k) => !abilityDef(k.id)?.soul);
      if (lost >= 0) {
        c.log(`${AFTER_NAME(life)} kept ${abilityDef(carried.keep[lost].id)!.name}. Your soul came through without it.`, "bad");
        carried.keep.splice(lost, 1);
      }
    }
    l.soul = carried.soul;
    for (const k of carried.keep) {
      const have = l.abilities.find((a) => a.id === k.id);
      if (have) have.lv = Math.max(have.lv, k.lv);
      else l.abilities.push({ id: k.id, lv: k.lv, xp: 0 });
    }
    if (carried.keep.length) c.log(`Your soul carried ${carried.keep.map((k) => abilityDef(k.id)!.name).join(", ")} into this life.`, "power");
    c.log(
      `You remember fragments of another life: ${life.name} of ${from.name}. ` +
        `Your skills and Will came with you, scaled to this world; your old power did not.`,
      "power",
    );
  });
}

const AFTER_NAME = (l: Life) => {
  const n = AFTERLIVES[l.world].fall;
  return n.charAt(0).toUpperCase() + n.slice(1);
};

/** How many skills a parent can pass to each child. */
export const giftSlots = (l: Life) => 1 + clamp(l.flags.kin ?? 0, 0, 2);

/** Whether a skill can be passed down: not race gifts or the gods' blessings, and only what the child's people can learn. */
export function canPass(l: Life, kidId: string, abId: string): true | string {
  const kid = l.people.find((p) => p.id === kidId && p.role === "child");
  const d = abilityDef(abId);
  if (!kid || !kid.alive) return "No such child";
  if (!d || !l.abilities.some((a) => a.id === abId)) return "You don't have it";
  if (d.kind === "race" || d.kind === "blessing" || abId === "calamity-core") return "That can't be taught";
  if (!raceOk({ world: l.world, race: kid.race ?? l.race }, d)) return "Their people can't learn it";
  if ((kid.gifts ?? []).includes(abId)) return true;
  if ((kid.gifts ?? []).length >= giftSlots(l)) return `${kid.name} can take ${giftSlots(l)} of your skills`;
  return true;
}

/** Chooses (or un-chooses) a skill for a child to inherit. */
export function passDown(life: Life, kidId: string, abId: string): Life {
  const l = structuredClone(life);
  const kid = l.people.find((p) => p.id === kidId);
  if (!kid) return life;
  if ((kid.gifts ?? []).includes(abId)) kid.gifts = kid.gifts!.filter((x) => x !== abId);
  else if (canPass(l, kidId, abId) === true) kid.gifts = [...(kid.gifts ?? []), abId];
  else return life;
  return l;
}

/** The judge weighs a finished life. */
export function judge(life: Life, soulKarma: number): Life {
  if (life.alive || life.after) return life;
  const l = structuredClone(life);
  l.after = beginAfter(l, soulKarma);
  // A demon's pact skips the judge: the soul was owed.
  const owed = soulOwed(l);
  if (owed) l.after = { verdict: "fall", depth: owed.depth, step: 0, passed: 0, done: false, notes: [owed.note] };
  return l;
}

/** Refusing the judge: a soul with a grudge rises as a Grudgebound (undying.ts). */
export function linger(life: Life): Result | null {
  if (canLinger(life) !== true) return null;
  return withNotice(life, run(life, (c) => riseAsSpirit(c)), "You lingered");
}

/** One trial in a hell; seeded by the life. */
export function afterTrial(life: Life, choice: "endure" | "fight" | "amends"): Life {
  const [rng, roll] = step(life.rng);
  const next = takeTrial(life, choice, roll);
  if (!next) return life;
  const l = structuredClone(life);
  l.rng = rng;
  l.after = next;
  if (next.done && next.passed >= 2 && !l.abilities.some((a) => a.id === "hell-forged")) l.abilities.push({ id: "hell-forged", lv: 1 + next.depth, xp: 0 });
  return l;
}

/** Choosing a boon after rising. */
export function afterBoon(life: Life, id: string): Life {
  const next = chooseBoon(life, id);
  if (!next) return life;
  return { ...life, after: next };
}

/** The Coiled Serpent takes you back to an earlier moment of this life, memories and all. */
export function loopBack(life: Life, age: number): Result | null {
  // Iron Soul (challenges.ts, since 0.33): no going back.
  if (hasChallenge(life, "ironsoul")) return null;
  const a = (life.anchors ?? []).find((x) => x.age === age);
  if (!a) return null;
  let snap: Life;
  try {
    snap = JSON.parse(a.at) as Life;
  } catch {
    return null;
  }
  const root = (id: string) => String(id).split("~")[0];
  if (!snap || typeof snap !== "object" || root(snap.id) !== root(life.id)) return null;
  return run(snap, (c) => {
    const l = c.l;
    const loops = (life.flags.loops ?? 0) + 1;
    l.id = `${root(life.id)}~${loops}`;
    l.flags.loops = loops;
    l.rng = (life.rng ^ 0x5bd1e995) >>> 0;
    l.log = life.log.slice(-LOG_KEPT + 50);
    l.anchors = (life.anchors ?? []).filter((x) => x.age <= age);
    // Memories: what you learned comes back with you, most of it.
    for (const sk of SKILLS) l.skills[sk.id] = Math.max(l.skills[sk.id], Math.round(life.skills[sk.id] * 0.6));
    for (const o of life.abilities) {
      const d = abilityDef(o.id);
      if (!d || d.kind === "race" || o.id === "calamity-core") continue;
      const have = l.abilities.find((x) => x.id === o.id);
      if (have) have.lv = Math.max(have.lv, Math.floor(o.lv * 0.75));
      else if (d.kind !== "blessing") l.abilities.push({ id: o.id, lv: Math.max(1, Math.floor(o.lv / 2)), xp: 0 });
    }
    for (const t of life.techs) {
      const have = l.techs.find((x) => x.id === t.id);
      if (have) have.mastery = Math.max(have.mastery, Math.round(t.mastery * 0.5));
      else l.techs.push({ id: t.id, mastery: Math.round(t.mastery * 0.4) });
    }
    for (const s of ["nose", "ears", "eyes", "touch"] as const) l.senses[s] = Math.max(l.senses[s], Math.round(life.senses[s] * 0.5));
    l.patterns = [...new Set([...l.patterns, ...life.patterns])];
    if (!l.abilities.some((x) => x.id === "deja-vu")) l.abilities.push({ id: "deja-vu", lv: 1, xp: 0 });
    else xpAbility(l, "deja-vu");
    c.log(`The Coiled Serpent swallowed its tail. You woke at ${age}, in year ${a.year}, remembering everything that hasn't happened yet.`, "era");
    l.ap = apFor(l);
    l.sp = spFor(l);
  });
}

function xpAbility(l: Life, id: string) {
  const a = l.abilities.find((x) => x.id === id);
  if (a && a.lv < 10) a.lv++;
}

// ------------------------------------------------------------------ for the page

export interface GraveEntry {
  name: string;
  world: WorldId;
  worldName: string;
  born: number;
  died: number;
  age: number;
  cause: string;
  tier: number;
  tierName: string;
  rank: string;
  renown: number;
  founded: string[];
  generation: number;
  /** Best universal power, its rank, and the soul's lives. */
  universal?: number;
  rankName?: string;
  title?: string;
  skills?: string[];
  soulLives?: number;
}

export function grave(l: Life): GraveEntry {
  const w = world(l.world);
  const p = l.path ? w.paths.find((x) => x.id === l.path!.id) : undefined;
  return {
    name: `${l.name} ${l.family}`.trim(),
    world: l.world,
    worldName: w.name,
    born: l.birthYear,
    died: yearOf(l),
    age: l.age,
    cause: l.cause ?? "",
    tier: l.best.tier,
    tierName: tierName(w, l.best.tier),
    rank: p ? `${p.ranks[l.path!.rank].name}, ${p.name}` : "",
    renown: l.renown,
    founded: l.techs.filter((t) => t.founded && t.mastery >= 100).map((t) => techDef(w, t.id)?.name ?? t.id),
    generation: l.generation,
    universal: Math.round(bestUniversal(l)),
    rankName: rankOf(bestUniversal(l)).name,
    ...(l.title ? { title: TITLE_NAME(l.title) } : {}),
    skills: [...(l.abilities ?? [])]
      .filter((a) => abilityDef(a.id)?.kind !== "race")
      .sort((a, b) => rarityIndex(abilityDef(b.id)!.rarity) - rarityIndex(abilityDef(a.id)!.rarity) || b.lv - a.lv)
      .slice(0, 3)
      .map((a) => abilityDef(a.id)!.name),
    soulLives: l.soul?.lives ?? 0,
  };
}

const TITLE_NAME = (id: string) => TITLES.find((t) => t.id === id)?.name ?? id;

export { WORLDS };
export type { Life, World, WorldId, Tone, StatId };
