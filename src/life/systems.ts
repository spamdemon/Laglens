// Kakusei Life: the systems added in 0.19, wired into the engine. Skills and
// fusions, the body, peoples and bloodlines, towns and libraries, gear and
// runes, titles, the sealed calamity, and the Crossroads where every world's
// fighters meet on one ladder.
import {
  clamp,
  DODGE_CAP,
  isAnimal,
  MEND_CAP,
  RARITY_NAME,
  WARD_CAP,
  type ActionDef,
  type Combat,
  type CondId,
  type Ctx,
  type FightOpts,
  type FightReport,
  type FightState,
  type Foe,
  type Life,
  type Part,
  type Person,
  type Rarity,
  type World,
  type WorldId,
  type WoundKind,
} from "./core.ts";
import {
  ABILITIES,
  abilityDef,
  activeRunes,
  BIRTH_ODDS,
  BREAKTHROUGHS,
  dormant,
  EVOLUTIONS,
  fuseLevel,
  gainFx,
  KIND_NAME,
  lifeFx,
  soloCap,
  moodBounds,
  rarityIndex,
  RECIPES,
  runeDef,
  RUNES,
  raceOk,
  scaleOf,
  strainOf,
  soulSlots,
  stageOf,
} from "./skills.ts";
import { RACE_SKILLS } from "./skills-divine.ts";
import { deedActions } from "./karma.ts";
import { divineActions } from "./divine.ts";
import { healYear, healthCap, hasCond, newWound, woundFight, woundName, CONDITIONS } from "./body.ts";
import { ALL_CHAMPIONS, champions, CROSSROADS_STOCK, FOE_EXTRA, rankIndex, rankOf, SCALE, soulMult, TRAVELLERS, WORLD_TAGS } from "./universe.ts";
import { bloodOf, childRace, halves, isHybrid, raceGifts } from "./races.ts";
import { FORM_AGE, nextForms } from "./forms.ts";
import { affinity, pactBlade, pactName, roadEnds, talismanFx } from "./undying.ts";
import { sealedFx } from "./sealing.ts";
import { askDevour } from "./story.ts";
import { teachActions, TRAINER_TO } from "./teach.ts";
import { breachActions } from "./breach.ts";
import { maybeSubmit, teamActions, teamHelp } from "./team.ts";
import { elemDealt, elemLearn, rollElements, seedOf } from "./elements.ts";
import { elementActions } from "./elemplay.ts";
import { ambitionActions, ambitionCheck } from "./ambitions.ts";
import { unmakeActions } from "./unmake.ts";
import { realmActions } from "./realms.ts";
import { schoolActions } from "./schools-play.ts";
import {
  bodyRuneSlots,
  booksAt,
  bookVisible,
  canVisit,
  ENGRAVE_PRICE,
  hash,
  PLACES,
  placeOf,
  PRICE,
  stock,
  TEACH_PRICE,
  trainerSkills,
  type Book,
} from "./places.ts";
import { WORLDS } from "./worlds/index.ts";
import { meets, rawRating } from "./engine.ts";
import { artActions } from "./arts.ts";
import { rivalActions } from "./rivals.ts";
import { curseFx } from "./curse-defs.ts";
import { v30Actions } from "./v30.ts";
import { doTown, townDone, TOWN_ODDS, townGives, townStat, townTestName, townWay } from "./townways.ts";
import { styleOf } from "./styles.ts";
import { moveDef } from "./moves.ts";
import { hasChallenge } from "./challenges.ts";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ------------------------------------------------------------------ saves

/** Fills in what a save from before 0.19 doesn't have. Safe to run on any save. */
export function upgrade(l: Life): Life {
  // Lives from before element affinities get theirs from a fixed omen of the life.
  if (!l.elem || typeof l.elem !== "object") l.elem = rollElements(seedOf(`${l.id}:elements`));
  if (typeof l.sp !== "number") l.sp = l.age < 6 ? 1 : l.age < 13 ? 2 : 3;
  if (!Array.isArray(l.abilities)) {
    l.abilities = raceGifts(l.world, l.race).map((id) => ({ id, lv: 1, xp: 0 }));
  }
  if (!Array.isArray(l.wounds)) {
    l.wounds = (l.injury ?? 0) > 0 ? [{ part: "torso", kind: "deep", sev: 2, heal: l.injury }] : [];
  }
  if (!Array.isArray(l.conditions)) l.conditions = [];
  if (typeof l.place !== "string" || !PLACES[l.world]?.some((p) => p.id === l.place)) l.place = PLACES[l.world]?.[0]?.id ?? "";
  if (!Array.isArray(l.gear)) l.gear = [];
  if (!Array.isArray(l.runes)) l.runes = [];
  if (!Array.isArray(l.patterns)) l.patterns = [];
  if (!l.read || typeof l.read !== "object") l.read = {};
  if (!Array.isArray(l.found)) l.found = [];
  if (!Array.isArray(l.titles)) l.titles = [];
  if (!l.soul || typeof l.soul !== "object") l.soul = { lives: l.past?.length ?? 0, power: (l.past?.length ?? 0) * 10 };
  // 0.20: karma, branches, gods, loops.
  if (typeof l.karma !== "number") l.karma = 0;
  if (!Array.isArray(l.branch)) l.branch = [];
  if (!l.favour || typeof l.favour !== "object") l.favour = {};
  if (!Array.isArray(l.anchors)) l.anchors = [];
  if (!Array.isArray(l.crossed)) l.crossed = [];
  if (!l.start) l.start = "born";
  return l;
}

// ------------------------------------------------------------------ owning skills

export const ownLv = (l: Life, id: string) => l.abilities.find((a) => a.id === id)?.lv ?? 0;

/** Experience needed for the next level. */
export function xpNeed(id: string, lv: number): number {
  const d = abilityDef(id);
  return Math.round((8 + lv * 6) * (1 + rarityIndex(d?.rarity ?? "common") * 0.35));
}

export function gainAb(c: Ctx, id: string, why?: string, lv = 1, quiet = false): boolean {
  const { l } = c;
  const d = abilityDef(id);
  if (!d || !raceOk(l, d)) return false;
  const have = l.abilities.find((a) => a.id === id);
  // One Book (challenges.ts, since 0.33): the first grimoire you hold is the only one.
  if (!have && d.kind === "grimoire" && hasChallenge(l, "onebook") && l.abilities.some((a) => abilityDef(a.id)?.kind === "grimoire")) {
    if (!quiet) c.log(`${why ? `${why} ` : ""}But you swore to hold one book only, and ${d.name} crumbled to ash in your hands.`, "bad");
    return false;
  }
  if (have) {
    if (have.lv >= 10) return false;
    have.lv = Math.min(10, Math.max(have.lv + 1, lv));
    if (!quiet) c.log(`${why ? `${why} ` : ""}${d.name} grew to level ${have.lv}.`, "power");
    return true;
  }
  l.abilities.push({ id, lv: clamp(lv, 1, 10), xp: 0 });
  const rar = RARITY_NAME[d.rarity].toLowerCase();
  if (!quiet) c.log(`${why ? `${why} ` : ""}You gained ${d.name}, ${/^[aeiou]/.test(rar) ? "an" : "a"} ${rar} ${KIND_NAME[d.kind].toLowerCase()}.`, "power");
  return true;
}

/** Experience for a skill. Alone (practice, fights, time) a rare skill stops at its solo cap; a teacher can take it to `taughtTo`. */
export function xpAb(c: Ctx, id: string, n: number, taughtTo = 0) {
  const a = c.l.abilities.find((x) => x.id === id);
  if (!a || a.lv >= 10) return;
  const cap = Math.min(10, Math.max(soloCap(c.l, id), taughtTo));
  if (a.lv >= cap) return;
  a.xp += n * (1 + lifeFx(c.l, "learn") + elemLearn(c.l, abilityDef(id)));
  while (a.lv < cap && a.xp >= xpNeed(id, a.lv)) {
    a.xp -= xpNeed(id, a.lv);
    a.lv++;
    if (a.lv === 5 || a.lv === 10) c.log(`${abilityDef(id)?.name} reached level ${a.lv}${a.lv === 10 ? ": its peak" : ""}.`, "power");
  }
  if (a.lv >= cap) {
    a.xp = 0;
    if (a.lv < 10 && cap === soloCap(c.l, id)) c.log(`${abilityDef(id)?.name} won't grow any further alone: past level ${a.lv} you need a teacher.`);
  }
}

function pickByRarity(c: Ctx, pool: string[], odds: [Rarity, number][]): string | undefined {
  const defs = pool.map((id) => abilityDef(id)!).filter(Boolean);
  const total = odds.reduce((s, x) => s + x[1], 0);
  let r = c.rand() * total;
  let want: Rarity = odds[0][0];
  for (const [rar, w] of odds) {
    r -= w;
    if (r <= 0) {
      want = rar;
      break;
    }
  }
  for (let i = rarityIndex(want); i >= 0; i--) {
    const at = defs.filter((d) => rarityIndex(d.rarity) === i);
    if (at.length) return c.pick(at).id;
  }
  return undefined;
}

// ------------------------------------------------------------------ birth

/** A birth: the people's gifts, and (unless a spin already chose one) one or two gifts by chance. */
export function birth(c: Ctx, rollGifts = true) {
  const { l, w } = c;
  l.place = PLACES[w.id][0].id;
  for (const id of raceGifts(w.id, l.race)) gainAb(c, id, undefined, 1, true);
  if (isHybrid(l.race)) c.log(`You were born a hybrid: ${raceName(w, l.race)}.`, "power");
  const born = ABILITIES.filter((d) => d.from.includes("birth") && d.kind !== "race").map((d) => d.id);
  const rolls = rollGifts ? 1 + (c.chance(0.45) ? 1 : 0) : 0;
  const odds = BIRTH_ODDS.map(([r, n]) => [r, rarityIndex(r) >= 2 ? n * l.potential : n] as [Rarity, number]);
  for (let i = 0; i < rolls; i++) {
    const id = pickByRarity(c, born.filter((x) => !l.abilities.some((a) => a.id === x)), odds);
    if (!id) continue;
    const d = abilityDef(id)!;
    gainAb(c, id, undefined, 1, true);
    c.log(`You were born with ${d.name} (${RARITY_NAME[d.rarity]}): ${d.blurb.toLowerCase().replace(/\.$/, "")}.`, rarityIndex(d.rarity) >= 3 ? "power" : "good");
  }
  // Very rarely, something is sealed inside a newborn.
  if (c.chance(1 / 250)) sealCalamity(c);
}

export function sealCalamity(c: Ctx) {
  c.setFlag("seal", 100);
  gainAb(c, "calamity-core", undefined, 1, true);
  c.log("Something enormous was sealed inside you at birth. The temple's ink still glows on your skin. Nobody will say what it is.", "power");
}

function raceName(w: World, race: string): string {
  return w.races.find((r) => r.id === race)?.name ?? (isHybrid(race) ? raceLabel(w.id, race) : race);
}
function raceLabel(home: WorldId, race: string): string {
  return race
    .split("+")
    .map((p) => {
      const [wid, id] = p.includes(":") ? (p.split(":") as [WorldId, string]) : [home, p];
      return WORLDS.find((x) => x.id === wid)?.races.find((r) => r.id === id)?.name ?? id;
    })
    .join(" and ");
}

// ------------------------------------------------------------------ foes

const MONSTER_ONLY = (w: WorldId) => !WORLD_TAGS[w].includes("energy");

/** The traits an animal can have: hide, blood, gut, senses, stamina. */
export const BEAST_TRAITS = new Set(["iron-stomach", "light-sleeper", "thick-skin", "calm-heart", "danger-sense", "night-eyes", "big-appetite", "thick-blood", "battle-hardened", "iron-hide", "relentless", "undying-blood", "wyrm-heart"]);

/** Tags and skills for a foe, fixed by its name and the year (no luck spent). */
export function dressFoe(c: Ctx, foe: Foe, tier: number): Foe {
  const { w } = c;
  const seed = hash(`${foe.name}:${c.year}:${tier}`);
  // An animal has no world's energy in it: it's a beast, and a few have hide like armour.
  const animal = isAnimal(foe);
  let tags = animal ? ["beast"] : [...WORLD_TAGS[w.id]];
  if (animal || foe.kind === w.foeKind) {
    if (!animal && MONSTER_ONLY(w.id)) tags = [];
    FOE_EXTRA[w.id].forEach(([t, p], i) => {
      // A beast can be venomous or quick to heal; it isn't a demon, a curse or a soul.
      if (animal && t !== "poison" && t !== "regen") return;
      if (((seed >>> (i * 3)) % 1000) / 1000 < p) tags.push(t);
    });
  }
  if (["grimoire", "heroes", "tenka", "sands", "wilds"].includes(w.id) && seed % 7 === 0) tags.push("armored");
  const band: Rarity[] = tier <= 3 ? ["common", "uncommon"] : tier <= 6 ? ["uncommon", "rare"] : tier <= 8 ? ["rare", "epic"] : ["epic", "legendary"];
  // A world's own arts are for its rivals and masters (rivals.ts, arts.ts), not every passer-by.
  // Found in a fight report: a wolf with Lucky Star and Scholar's Line. A beast has a body, not a family, a school or a story:
  // it draws from the traits of the body. Nobody you pass in the street killed a god either, so what only one deed gives is left out.
  const pool = ABILITIES.filter(
    (d) =>
      (animal ? BEAST_TRAITS.has(d.id) : (d.kind === "skill" || d.kind === "trait" || d.kind === "seal") && !d.from.every((f) => f === "event" || f === "unmaking")) &&
      band.includes(d.rarity) &&
      (!d.worlds || d.worlds.includes(w.id)) &&
      !d.from.includes("inborn") &&
      // A school's steps are earned in its hall (since 0.39), not picked up from whoever you fight.
      !d.from.includes("school"),
  );
  const n = tier <= 4 ? 1 : 2;
  const abilities: string[] = [];
  for (let i = 0; i < n && pool.length; i++) {
    const d = pool[(seed >>> (i * 5)) % pool.length];
    if (!abilities.includes(d.id)) abilities.push(d.id);
  }
  const quick = tags.includes("beast") || tags.includes("demon") ? 0.1 : 0;
  return { ...foe, tags: [...new Set(tags)], abilities, speed: foe.speed ?? 0.85 + ((seed >>> 9) % 31) / 100 + quick };
}

/** How many people of each tier (1 to 10) a world has: most are ordinary, very few are strong. */
export const POPULATION = [34, 24, 16, 10, 6, 4, 2.6, 1.6, 1, 0.5];

/** A tier drawn from the world's people. A dangerous age has more strong people in it; lift moves the draw up (a dangerous job, a deep place). */
export function populationTier(roll: number, danger: number, lift = 0): number {
  const w = POPULATION.map((p, i) => (i >= 3 ? p * (0.6 + danger) : p));
  let r = roll * w.reduce((a, b) => a + b, 0);
  let t = 1;
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r <= 0) {
      t = i + 1;
      break;
    }
    t = i + 1;
  }
  return Math.max(1, Math.min(10, t + lift));
}

// ------------------------------------------------------------------ fights

/**
 * Presence from a skill or form, in points (presence runs 0 to about 110). Since 0.34: forms and some skills wrote it
 * as a share ("+20%", 0.2), which added a fifth of one point and did nothing; a value under 1 now counts as that share
 * of the scale (0.2 is 20 points). Found by the people budget (budget.ts).
 */
export const presencePoints = (v?: number) => (!v ? 0 : Math.abs(v) < 1 ? v * 100 : v);

export interface Kit {
  dealt: number;
  taken: number;
  dodge: number;
  crit: number;
  regen: number;
  rally: number;
  desperate: number;
  ward: number;
  first: boolean;
  stunFirst: boolean;
  stun: number;
  drain: number;
  flee: number;
  never: boolean;
  presence: number;
  sense: number;
  pierce: number;
  stamina: number;
  steady: boolean;
  nobleed: boolean;
  talk: number;
  curse: number;
  copy: number;
  absorb: number;
  prison: number;
  bursts: { dealt: number; hp: number; note: string; crack?: number; from: string }[];
  revive?: { kind: "low" | "full"; from: string };
  /** Years of life the fight costs (time-bending skills). */
  lifeCost: number;
  staminaCost: number;
  used: string[];
  notes: string[];
}

export const weaponOf = (l: Life) => l.gear.find((g) => g.slot === "weapon");
export const armorOf = (l: Life) => l.gear.find((g) => g.slot === "armor");
export const charmOf = (l: Life) => l.gear.find((g) => g.slot === "charm");

/** Everything you bring to a fight: skills, runes, gear, wounds and conditions. */
export function kitFor(l: Life, foe: Foe, opts: Pick<FightOpts, "ambush" | "spar">): Kit {
  const k: Kit = {
    dealt: 0,
    taken: 0,
    dodge: 0,
    crit: 0,
    regen: 0,
    rally: 0,
    desperate: 0,
    ward: 0,
    first: false,
    stunFirst: false,
    stun: 0,
    drain: 0,
    flee: 0,
    never: false,
    presence: 0,
    sense: 0,
    pierce: 0,
    stamina: 0,
    steady: false,
    nobleed: false,
    talk: 0,
    curse: 0,
    copy: 0,
    absorb: 0,
    prison: 0,
    bursts: [],
    lifeCost: 0,
    staminaCost: 0,
    used: [],
    notes: [],
  };
  const weapon = weaponOf(l);
  const armor = armorOf(l);
  const heavy = (armor?.power ?? 0) >= 8;
  const tags = foe.tags ?? [];
  const runeBoost = { v: 0 };
  let weaponBoost = 0;
  const add = (fx: Combat, s: number, from: string, kind: "skill" | "rune") => {
    if (fx.duel && opts.ambush) return;
    if (fx.needsWeapon && !weapon) return;
    const m = s * (fx.light && heavy ? 0.5 : 1);
    k.dealt += (fx.dealt ?? 0) * m;
    k.taken += (fx.taken ?? 0) * m;
    k.dodge += (fx.dodge ?? 0) * m;
    k.crit += (fx.crit ?? 0) * m;
    k.regen += (fx.regen ?? 0) * m;
    k.rally += (fx.rally ?? 0) * m;
    k.desperate += (fx.desperate ?? 0) * m;
    k.ward += (fx.ward ?? 0) * m;
    k.stun += (fx.stun ?? 0) * m;
    k.drain += (fx.drain ?? 0) * m;
    k.presence += presencePoints(fx.presence) * m;
    k.sense += (fx.sense ?? 0) * m;
    k.pierce += (fx.pierce ?? 0) * m;
    k.stamina += (fx.stamina ?? 0) * m;
    k.talk += (fx.talk ?? 0) * m;
    k.curse += (fx.curse ?? 0) * m;
    k.copy += (fx.copy ?? 0) * m;
    k.absorb += (fx.absorb ?? 0) * m;
    k.prison += (fx.prison ?? 0) * m;
    weaponBoost += (fx.weapon ?? 0) * m;
    if (kind === "skill") runeBoost.v += (fx.runes ?? 0) * m;
    if (fx.flee !== undefined) {
      if (fx.flee <= -1) k.never = true;
      else k.flee += fx.flee * (fx.flee >= 1 ? 1 : m);
    }
    if (fx.first) k.first = true;
    if (fx.stunFirst) k.stunFirst = true;
    if (fx.steady) k.steady = true;
    if (fx.nobleed) k.nobleed = true;
    if (fx.vs && fx.vs.tags.some((t) => tags.includes(t))) {
      k.dealt += (fx.vs.dealt ?? 0) * m;
      k.taken += (fx.vs.taken ?? 0) * m;
      k.notes.push(fx.vs.note);
    }
    if (fx.burst) k.bursts.push({ ...fx.burst, dealt: fx.burst.dealt * m, from });
    if (fx.revive && !l.flags[`revived:${from}`] && (!k.revive || fx.revive === "full")) k.revive = { kind: fx.revive, from };
  };
  for (const o of l.abilities) {
    const d = abilityDef(o.id);
    if (!d?.fx || dormant(l, o.id)) continue;
    add(d.fx, scaleOf(o.lv) * stageOf(l).fight, o.id, "skill");
    k.used.push(o.id);
    k.staminaCost += d.cost?.stamina ?? 0;
    k.lifeCost += d.cost?.life ?? 0;
  }
  for (const r of activeRunes(l)) if (r.def.fx) add(r.def.fx, 1 + runeBoost.v, `rune:${r.def.id}`, "rune");
  // Beings bound into talismans by the seal arts (undying.ts).
  const tal = talismanFx(l);
  if (tal) add(tal, 1, "talismans", "rune");
  // Pages of your grimoire know how their own kind moves (sealing.ts, since 0.34).
  const pages = sealedFx(l, tags);
  if (pages.dealt) {
    k.dealt += pages.dealt;
    if (pages.note) k.notes.push(pages.note);
  }
  // A pact on the blade terms: the being fights beside you in every fight that matters (undying.ts, since 0.34).
  const blade = pactBlade(l);
  if (blade && !opts.spar && (foe.rose || foe.kind === "being" || tags.some((t) => t === "demon" || t === "divine" || t === "spirit" || t === "legend"))) {
    k.dealt += blade.dealt;
    k.taken += blade.taken;
    k.notes.push(`The ${pactName(l)} fights beside you, as your ${l.pact!.kind} says.`);
  }
  // Curses on you (curses.ts, since 0.29).
  const cu = curseFx(l);
  if (cu) add(cu, 1, "curses", "rune");
  // Skills far above your rank strain you: less breath and softer blows.
  const strain = strainOf(l);
  if (strain > 0) {
    k.stamina -= 4 * strain;
    k.dealt -= 0.02 * strain;
  }
  // Your followers fight beside you, but not in a spar.
  if (!opts.spar) {
    const help = teamHelp(l);
    k.dealt += help;
    k.taken += help * 0.6;
  }
  // Your leading open element lends its weight to every blow.
  k.dealt += elemDealt(l);
  if (weapon) k.dealt += (weapon.power / 100) * (1 + weaponBoost);
  else if (l.abilities.some((a) => a.id === "weapon-bond")) k.dealt -= 0.05;
  if (armor) k.taken += armor.power / 90;
  if (heavy) k.dodge -= 0.03;
  const charm = charmOf(l);
  if (charm) {
    k.crit += charm.power / 400;
    k.dodge += charm.power / 500;
  }
  const wf = woundFight(l);
  k.dodge += wf.dodge;
  k.crit += wf.crit;
  k.flee += wf.flee;
  if (hasCond(l, "exhausted")) k.stamina -= 30;
  if (hasCond(l, "poisoned")) k.dealt -= 0.05;
  if (hasCond(l, "sealed")) k.dealt -= 0.15;
  if (tags.includes("armored")) k.dealt -= Math.max(0, 0.2 - k.pierce);
  // Gods who yielded to you send their people to fight beside you (up to five gods' worth).
  const allies = Object.keys(l.flags).filter((f) => f.startsWith("yielded:")).length;
  if (allies && !opts.spar) {
    const n = Math.min(5, allies);
    k.dealt += 0.06 * n;
    k.taken += 0.04 * n;
    k.notes.push(`${n === 1 ? "A god's people fight" : `${n} gods' people fight`} beside you.`);
  }
  k.notes = [...new Set(k.notes)];
  return k;
}

/** Sets a fight up: skills, gear and everything else, before round one. */
export function openFight(c: Ctx, foe: Foe, opts: FightOpts, st: FightState, kit: Kit) {
  const { l } = c;
  st.dealt *= Math.max(0.3, 1 + kit.dealt);
  st.taken *= 1 - clamp(kit.taken, -0.5, 0.6);
  // Since 0.29 skills stack only so far: a fight at your match should cost you something (battle.ts, DODGE_CAP).
  st.dodge = Math.min(DODGE_CAP, st.dodge + kit.dodge);
  st.regen = Math.min(MEND_CAP, st.regen + kit.regen);
  st.ward = Math.min(WARD_CAP, st.ward + kit.ward);
  st.stamina = 40 + l.stats.body * 0.4 + l.skills.breath * 0.3 + kit.stamina - kit.staminaCost;
  for (const n of kit.notes) st.rounds.push(n);
  if (st.over) return;
  // Words end ordinary fights, never the great ones: a god, a Legend or a higher being (the fights on the universal ladder), or your mirror.
  // (Found replaying a god fight: a silver tongue "talked Zeus out of it", and a foe that leaves counts as beaten, so Zeus was slain by a talk.)
  // Someone who came for you on purpose (since 0.29, Foe.rose) listens a third as often.
  if (!opts.spar && !opts.universal && foe.kind !== "mirror" && kit.talk > 0 && st.foe < st.me * 1.5 && c.chance(kit.talk * (foe.rose ? 0.33 : 1))) {
    st.rounds.push(`You talked ${foe.name} out of it.`);
    st.over = "fled";
    return;
  }
  if (!opts.spar && kit.curse > 0 && c.chance(kit.curse)) {
    st.foeCursed = true;
    st.rounds.push(`Your curse took hold on ${foe.name}: they can't heal.`);
  }
  if (!kit.steady && !opts.spar && st.foe > st.me * 1.5 && c.chance(0.3)) {
    st.rounds.push(`${cap(foe.name)}'s pressure froze you for a moment.`);
    st.dodge -= 0.05;
  }
  if ((foe.tags ?? []).includes("illusion")) {
    if (kit.sense >= 0.15) st.rounds.push("You saw through their illusions.");
    else {
      st.dodge -= 0.06;
      st.notes.push("illusion");
    }
  }
  if (kit.stunFirst) {
    st.foeStun = Math.max(st.foeStun, 1);
    st.rounds.push("You stopped the moment and stepped into it.");
  }
}

/** One of your blows: perfect hits, stuns, drains and bursts. Returns the damage. */
export function blow(c: Ctx, st: FightState, kit: Kit, base: number, round: number): { dmg: number; crit: boolean; extra: string[] } {
  const extra: string[] = [];
  let dmg = base;
  if (kit.desperate && st.hp < 30) dmg *= 1 + kit.desperate;
  if (st.stamina <= 0) dmg *= 0.75;
  const crit = c.chance(Math.max(0, kit.crit));
  if (crit) dmg *= 1.6;
  if (kit.drain > 0) st.hp = Math.min(100, st.hp + dmg * kit.drain);
  if (kit.stun > 0 && c.chance(kit.stun)) {
    st.foeStun = Math.max(st.foeStun, 1);
    extra.push("they're stunned");
  }
  const burst = kit.bursts.find((b) => !st.notes.includes(`burst:${b.from}`));
  if (burst && round >= 1 && (st.hp < 45 || st.foeHp > st.hp + 25)) {
    st.notes.push(`burst:${burst.from}`);
    dmg *= 1 + burst.dealt;
    st.hp -= burst.hp;
    extra.push(burst.note);
    if (burst.crack && c.chance(burst.crack)) st.notes.push("crack");
  }
  return { dmg, crit, extra };
}

/** After a fight: wounds, conditions, what you learned, what it cost. */
export function closeFight(c: Ctx, foe: Foe, opts: FightOpts, st: FightState, kit: Kit, report: FightReport, hits: number[], battle = false, easy = false) {
  const { l } = c;
  if (!l.alive) return;
  const hurt: string[] = [];
  const spar = !!opts.spar;
  for (const d of hits) {
    if (spar ? d >= 20 && c.chance(0.1) : d >= 15 && c.chance(0.3)) {
      const w = c.wound(spar ? 1 : d >= 32 ? 2 : 1);
      hurt.push(woundName(w));
    }
  }
  if (st.notes.includes("crack")) hurt.push(woundName(c.wound(2, "arms", "fracture")));
  const tags = foe.tags ?? [];
  const resist = lifeFx(l, "resist");
  if (!spar && hits.length) {
    if (tags.includes("poison") && c.chance(0.3 * (1 - Math.min(0.9, resist)))) (c.cond("poisoned", 1), hurt.push("Poisoned"));
    if (tags.includes("curse") && c.chance(0.2 * (1 - Math.min(0.9, resist)))) (c.cond("cursed", 0), hurt.push("Cursed"));
    if ((tags.includes("flesh") || tags.includes("demon") || tags.includes("beast")) && !kit.nobleed && c.chance(0.25)) (c.cond("bleeding", 0), hurt.push("Bleeding"));
  }
  if (st.stamina <= 0 && !spar && c.chance(0.3)) (c.cond("exhausted", 1), hurt.push("Exhausted"));
  if (hurt.length) report.hurt = hurt;
  if (kit.lifeCost > 0 && !spar) {
    l.flags.lifespan = Math.round(((l.flags.lifespan ?? 0) - kit.lifeCost) * 100) / 100;
    // Say so plainly: a forbidden art spends years of your life each real fight.
    report.notes.push(`Forbidden arts cost you ${kit.lifeCost.toFixed(2)} years of your lifespan in this fight.`);
  }
  // Since 0.33 beating someone two tiers or more below you teaches your skills no more than a loss does, so a life
  // can't level its skills off bandits it outgrew long ago (the bug hunter's farmed levels; surges follow the same rule).
  // Since 0.35.2 a rematch you've won before teaches like a spar (the bug hunter found echoes at the Crossroads
  // giving two or three skill levels a fight, again and again).
  for (const id of kit.used) xpAb(c, id, report.won ? (spar || opts.practice ? 2 : easy ? 1 : 4) : 1);
  // A turn-based win offers what you could take afterwards instead (battle.ts spoils).
  if (report.won && !spar && !battle && foe.abilities?.length) {
    const take = foe.abilities.find((a) => !l.abilities.some((x) => x.id === a && x.lv >= 10));
    if (take && kit.absorb > 0 && c.chance(kit.absorb)) {
      // You choose: devour them for it, or absorb it and let them go.
      if (askDevour(c, foe.name, take)) report.notes.push(`You could take ${abilityDef(take)?.name}.`);
      else {
        gainAb(c, take, `You took ${abilityDef(take)?.name} from ${foe.name}.`, 3);
        l.flags.absorbed = (l.flags.absorbed ?? 0) + 1;
        report.notes.push(`Took ${abilityDef(take)?.name}.`);
      }
    } else if (take && kit.copy > 0 && c.chance(kit.copy) && !l.abilities.some((x) => x.id === take)) {
      gainAb(c, take, `You copied ${abilityDef(take)?.name} from watching ${foe.name}.`, 1);
      l.flags.copied = (l.flags.copied ?? 0) + 1;
      report.notes.push(`Copied ${abilityDef(take)?.name}.`);
    }
  }
  // Someone you clearly outclass may ask to follow you (not at the Crossroads, where everyone goes home).
  if (report.won && !spar && !opts.universal && l.alive) maybeSubmit(c, foe);
}

/** Once in a life, a skill or rune can hold off a killing blow. */
export function tryRevive(c: Ctx, kit: Kit, report: FightReport): boolean {
  const r = kit.revive;
  if (!r) return false;
  const { l } = c;
  l.flags[`revived:${r.from}`] = 1;
  if (r.from.startsWith("rune:")) {
    const id = r.from.slice(5);
    l.runes = l.runes.filter((x) => x !== id);
    for (const g of l.gear) g.runes = g.runes.filter((x) => x !== id);
  }
  const name = r.from.startsWith("rune:") ? runeDef(r.from.slice(5))?.name : abilityDef(r.from)?.name;
  if (r.kind === "full") {
    l.stats.health = 100;
    c.cond("exhausted", 1);
  } else {
    l.stats.health = 10;
    if (r.from === "fate-thread" || r.from === "life-seal") l.flags.lifespan = (l.flags.lifespan ?? 0) - 5;
  }
  report.notes.push(`${name} kept you alive.`);
  c.log(`${name}: a blow that should have killed you didn't.`, "power");
  return true;
}

// ------------------------------------------------------------------ the year

/** Everything the new systems do once a year. Runs before the year's events. */
export function yearly(c: Ctx) {
  const { l } = c;
  const notes = healYear(l, () => c.rand(), { pain: l.skills.pain, regrow: lifeFx(l, "regrow") > 0 || ownLv(l, "regrowth") > 0, temple: false });
  for (const n of notes) c.log(n);
  for (const a of l.abilities) xpAb(c, a.id, 1);
  const money = Math.round(lifeFx(l, "money"));
  if (money) l.money = Math.max(0, l.money + money);
  const [lo, hi] = moodBounds(l);
  l.stats.mood = clamp(l.stats.mood + lifeFx(l, "mood"), lo, hi);
  // Luck: things turn up.
  const luck = lifeFx(l, "luck");
  if (l.age >= 6 && luck > 0 && c.chance(Math.min(0.5, luck))) {
    const m = c.int(8, 40) + Math.round(luck * 100);
    l.money += m;
    c.log(c.pick([`You found a purse on the road. (+${m})`, `A stranger repaid a kindness. (+${m})`, `You won a bet you shouldn't have. (+${m})`]), "good");
  }
  // The seal on a calamity weakens.
  const seal = l.flags.seal ?? 0;
  if (seal > 0) {
    l.flags.seal = Math.max(0, seal - (lifeFx(l, "unseal") > 0 ? 4 : 2));
    if (l.flags.seal === 0) breakSeal(c);
  }
  if (l.flags.hunted && l.age >= 12 && c.chance(0.25)) {
    const f = c.foe(c.tier() + 1, "human", "a seal-hunter from the temple");
    c.log("The temple's hunters found you again.", "bad");
    c.fight(f, { lethal: 0.3, title: "Hunted: a seal-hunter", ambush: true });
  }
}

export function breakSeal(c: Ctx) {
  c.l.flags.seal = 0;
  c.l.flags.hunted = 1;
  c.l.flags.sealBroken = 1;
  c.log("The seal broke. What was sealed in you woke, and it is you now. Every temple in the world felt it.", "power");
}

/** Ambush odds from skills: lower with stealth and danger sense, higher if trouble follows you. */
export const dangerMult = (l: Life) => clamp(1 + lifeFx(l, "trouble") - lifeFx(l, "safe"), 0.2, 2);
export const illnessMult = (l: Life) => clamp(1 - lifeFx(l, "resist"), 0.1, 1.5);
export const careMult = (l: Life) => clamp(1 - lifeFx(l, "care"), 0.3, 1);
export const healBonus = (l: Life) => lifeFx(l, "heal");
export const statGain = (l: Life, stat: "body" | "spirit" | "control" | "mind" | "charm") => {
  let g = 1 + gainFx(l, stat);
  if (hasCond(l, "poisoned") || hasCond(l, "sick")) g *= 0.8;
  if (hasCond(l, "sealed") && (stat === "spirit" || stat === "control")) g *= 0.3;
  return Math.max(0.2, g);
};

// ------------------------------------------------------------------ titles

export interface TitleDef {
  id: string;
  name: string;
  blurb: string;
  test: (l: Life) => boolean;
}
export const TITLES: TitleDef[] = [
  { id: "first-win", name: "First Win", blurb: "Won a fight.", test: (l) => l.wins >= 1 },
  { id: "survivor", name: "Survivor", blurb: "Came back from the edge of death.", test: (l) => (l.flags.brinks ?? 0) >= 1 },
  { id: "unbroken", name: "Unbroken", blurb: "Came back from the edge of death five times.", test: (l) => (l.flags.brinks ?? 0) >= 5 },
  { id: "hundred", name: "Hundred Fights", blurb: "Fought a hundred times.", test: (l) => l.wins + l.losses >= 100 },
  { id: "giant", name: "Giant Slayer", blurb: "Beat someone two ranks above you.", test: (l) => (l.flags.giant ?? 0) >= 1 },
  { id: "bookworm", name: "Bookworm", blurb: "Read ten books to the end.", test: (l) => (l.flags.booksRead ?? 0) >= 10 },
  { id: "fusion", name: "Fusion Smith", blurb: "Fused two skills into one.", test: (l) => (l.flags.fused ?? 0) >= 1 },
  { id: "many", name: "Master of Many", blurb: "Held twelve skills at once.", test: (l) => l.abilities.length >= 12 },
  { id: "walker", name: "World Walker", blurb: "Stood at the Crossroads.", test: (l) => (l.flags.crossroads ?? 0) >= 1 },
  { id: "echo", name: "Echo Breaker", blurb: "Beat a champion's echo.", test: (l) => (l.flags.echoes ?? 0) >= 1 },
  { id: "sealbreaker", name: "Sealbreaker", blurb: "Broke the seal on what was inside you.", test: (l) => (l.flags.sealBroken ?? 0) >= 1 },
  { id: "arena", name: "Arena Champion", blurb: "Won ten arena fights.", test: (l) => (l.flags.arenaWins ?? 0) >= 10 },
  { id: "hidden", name: "Keeper of Secrets", blurb: "Found a hidden book.", test: (l) => l.found.some((f) => f.startsWith("b:h:")) },
  { id: "legend", name: "Living Legend", blurb: "Reached rank 9 in your world.", test: (l) => l.best.tier >= 9 },
  { id: "beyond", name: "Beyond the Ladder", blurb: "Reached Worldbreaker on the universal ladder.", test: (l) => rankIndex(l.best.rating * SCALE[l.world] * soulMult(l)) >= 10 },
  // Since 0.37 (realms.ts).
  { id: "under-ruler", name: "Ruler Below", blurb: "Ruled a world's underworld alive.", test: (l) => Object.keys(l.flags).some((k) => /^realm:[a-z]+:under$/.test(k) && l.flags[k] >= 3) },
  { id: "heaven-walker", name: "Walker Above", blurb: "Stood at the top of a world's heaven alive.", test: (l) => Object.keys(l.flags).some((k) => /^realm:[a-z]+:heaven$/.test(k) && l.flags[k] >= 3) },
  { id: "outside", name: "Outside the Wall", blurb: "Beat the god outside a world.", test: (l) => Object.keys(l.flags).some((k) => k.startsWith("outer:")) },
  { id: "all-god", name: "God of All Worlds", blurb: "Unmade every world, life by life, and made them all again.", test: (l) => !!l.flags.allGod },
];

/** Breakthroughs, milestones and titles: checked after everything. */
export function settleExtras(c: Ctx) {
  const { l } = c;
  if (!l.alive) return;
  ambitionCheck(c);
  for (const b of BREAKTHROUGHS) {
    const [kind, key] = b.from.split(":");
    const v = kind === "skill" ? l.skills[key as keyof Life["skills"]] : l.senses[key as keyof Life["senses"]];
    if (v >= b.at && !l.flags[`bt:${b.gives}`]) {
      l.flags[`bt:${b.gives}`] = 1;
      gainAb(c, b.gives, "Training paid off.");
    }
  }
  const milestones: [string, boolean][] = [
    ["street-brawler", l.wins >= 10],
    ["battle-hardened", l.wins + l.losses >= 40],
    ["commanding-voice", (l.path?.rank ?? 0) >= 3],
    ["quick-cast", l.techs.filter((t) => t.mastery >= 100).length >= 3],
    ["heros-heart", (l.flags.brinks ?? 0) >= 3 && l.wins >= 5],
    ["worldwalker", (l.flags.echoes ?? 0) >= 9],
  ];
  for (const [id, ok] of milestones)
    if (ok && !l.flags[`ms:${id}`]) {
      l.flags[`ms:${id}`] = 1;
      gainAb(c, id, "Earned:");
    }
  // A people's own skill, taught by its blood once the gift is strong.
  const gift = l.abilities.find((x) => abilityDef(x.id)?.kind === "race" && x.lv >= 5);
  if (gift)
    for (const r of RACE_SKILLS)
      if (raceOk(l, r) && !l.flags[`rs:${r.id}`]) {
        l.flags[`rs:${r.id}`] = 1;
        gainAb(c, r.id, "Your people's blood taught you its own art.");
      }
  for (const t of TITLES)
    if (!l.titles.includes(t.id) && t.test(l)) {
      l.titles.push(t.id);
      if (!l.title) l.title = t.id;
      c.log(`New title: «${t.name}». ${t.blurb}`, "power");
    }
  const hc = healthCap(l);
  if (l.stats.health > hc) l.stats.health = hc;
}

// ------------------------------------------------------------------ actions

const old = (l: Life, a: number) => (l.age >= a ? true : `From age ${a}`);

function bookDone(l: Life, b: Book): boolean {
  return (l.read[b.id] ?? 0) >= 100;
}

function finishBook(c: Ctx, b: Book) {
  const { l } = c;
  l.flags.booksRead = (l.flags.booksRead ?? 0) + 1;
  if (b.kind === "tech") {
    const g = c.practise(b.gives, 25);
    c.log(`You finished ${b.title} and worked through it. (+${Math.round(g)}%)`, "power");
  } else if (b.kind === "rune") {
    if (!l.patterns.includes(b.gives)) l.patterns.push(b.gives);
    c.log(`You finished ${b.title}: you know the ${runeDef(b.gives)?.name} pattern now.`, "good");
  } else gainAb(c, b.gives, `You finished ${b.title}.`);
}

export function extraActions(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  const here = placeOf(l);
  const money = (n: number) => (l.money >= n ? true : `Needs ${n} ${w.currency}`);
  const discount = clamp(lifeFx(l, "discount"), -0.3, 0.5);
  const priced = (n: number) => Math.max(1, Math.round(n * (1 - discount)));

  // Skills: practise, fuse, evolve; race training; titles.
  for (const o of l.abilities) {
    const d = abilityDef(o.id);
    if (!d || !d.train || o.lv >= 10 || d.kind === "race") continue;
    list.push({
      id: `ab:${o.id}`,
      group: "skills",
      label: `Practise ${d.name} (lv ${o.lv})`,
      blurb: d.train,
      cost: 1,
      can: () => (o.lv >= soloCap(l, o.id) ? `Needs a teacher past level ${o.lv}` : old(l, 6)),
      run: (c) => {
        const before = ownLv(l, o.id);
        xpAb(c, o.id, 12 + l.stats.mind / 10);
        const now = ownLv(l, o.id);
        c.log(now > before ? `You practised ${d.name}: level ${now}.` : `You practised ${d.name}.`);
      },
    });
  }
  RECIPES.forEach((r, i) => {
    const a = l.abilities.find((x) => x.id === r.a);
    const b = l.abilities.find((x) => x.id === r.b);
    if (!a || !b) return;
    const into = abilityDef(r.into)!;
    const need = fuseLevel(r.into);
    list.push({
      id: `fuse:${i}`,
      group: "skills",
      label: `Fuse ${abilityDef(r.a)!.name} + ${abilityDef(r.b)!.name}`,
      blurb: `Into ${into.name} (${RARITY_NAME[into.rarity]}): ${into.blurb} Both are used up. Needs both at level ${need}; it can fail.`,
      cost: 1,
      can: () => (a.lv < need || b.lv < need ? `Needs both at level ${need}` : l.abilities.some((x) => x.id === r.into) ? `You already have ${into.name}` : true),
      run: (c) => {
        const odds = clamp(0.55 + lifeFx(l, "fuse") + l.stats.mind / 400, 0.1, 0.97);
        if (c.chance(odds)) {
          l.abilities = l.abilities.filter((x) => x.id !== r.a && x.id !== r.b);
          gainAb(c, r.into, "The two ran together into one.", 2);
          l.flags.fused = (l.flags.fused ?? 0) + 1;
        } else {
          for (const x of [a, b]) {
            const own = l.abilities.find((y) => y.id === x.id)!;
            own.lv = Math.max(1, own.lv - 1);
          }
          l.stats.mood = clamp(l.stats.mood - 8);
          c.log(`The fusion failed. ${abilityDef(r.a)!.name} and ${abilityDef(r.b)!.name} both slipped a level.`, "bad");
        }
      },
    });
  });
  for (const e of EVOLUTIONS) {
    const o = l.abilities.find((x) => x.id === e.from);
    if (!o || l.abilities.some((x) => x.id === e.into)) continue;
    const into = abilityDef(e.into)!;
    list.push({
      id: `evolve:${e.from}`,
      group: "skills",
      label: `Evolve ${abilityDef(e.from)!.name} into ${into.name}`,
      blurb: `${into.blurb} Needs level 10 and: ${e.needs}.`,
      cost: 1,
      can: () => (o.lv < 10 ? "Needs level 10" : e.test(l) ? true : `Needs: ${e.needs}`),
      run: (c) => {
        l.abilities = l.abilities.filter((x) => x.id !== e.from);
        gainAb(c, e.into, `${abilityDef(e.from)!.name} broke through.`, 4);
      },
    });
  }
  const blood = bloodOf(w.id, l.race.split("+")[0]);
  const gift = l.abilities.find((x) => x.id === blood.gift);
  if (gift) {
    list.push({
      id: "race-train",
      group: "skills",
      label: `Train your blood: ${abilityDef(blood.gift)!.name} (lv ${gift.lv})`,
      blurb: blood.train,
      cost: 1,
      can: () => (gift.lv >= 10 ? "At its peak" : old(l, 8)),
      run: (c) => {
        xpAb(c, blood.gift, 12 + l.stats.body / 10);
        c.log(`${blood.train.split(/[.:]/)[0]}. (${abilityDef(blood.gift)!.name} lv ${ownLv(l, blood.gift)})`);
      },
    });
    if (blood.awaken && !l.abilities.some((x) => x.id === blood.awaken!.into)) {
      const aw = blood.awaken;
      list.push({
        id: "race-awaken",
        group: "skills",
        label: `Awaken your blood: ${abilityDef(aw.into)!.name}`,
        blurb: `${abilityDef(aw.into)!.blurb} Needs your people's gift at level 10 and: ${aw.needs}.`,
        cost: 1,
        can: () => (gift.lv < 10 ? "Needs your gift at level 10" : aw.test(l) ? true : `Needs: ${aw.needs}`),
        run: (c) => gainAb(c, aw.into, "Your people's oldest blood woke in you."),
      });
    }
  }
  // Race evolutions: a first form, then a second that grows out of it.
  const halvesOf: [WorldId, string][] = isHybrid(l.race) ? halves(w.id, l.race) : [[w.id, l.race]];
  const bloods = halvesOf.map(([wid, id]) => bloodOf(wid, id));
  const fctx = {
    giftsAt: (lv: number) => bloods.filter((b) => ownLv(l, b.gift) >= lv).length,
    awakened: bloods.some((b) => b.awaken && l.abilities.some((x) => x.id === b.awaken!.into)),
  };
  for (const f of nextForms(l)) {
    list.push({
      id: `form:${f.id}`,
      group: "skills",
      label: `Evolve: ${f.name}`,
      blurb: `${f.blurb} ${f.stage === 1 ? "A first form" : f.stage === 2 ? "A second form" : `Your people's deathless form, the end of the Blood road (no more children after it). A trial every three years: ${Math.round(deathlessOdds(l) * 100)}% by your soul affinity and spirit; a failure costs 40–55 health, and tears you apart ${Math.round(deathlessTear(l) * 100)}% of the time`}: ${f.combat} Needs: ${f.needs}.`,
      cost: 1,
      can: () => {
        if (l.age < FORM_AGE[f.stage]) return `From age ${FORM_AGE[f.stage]}`;
        if (!f.test(l, fctx)) return `Needs: ${f.needs}`;
        // Since 0.28 the deathless form is a trial, once a year, that your soul may not survive.
        if (f.stage === 3 && c.flag("f3:tried") && c.year - c.flag("f3:tried") < 3) return `Your body is still recovering from the last try (again in ${3 - (c.year - c.flag("f3:tried"))} year${3 - (c.year - c.flag("f3:tried")) === 1 ? "" : "s"})`;
        return true;
      },
      run: (c) => {
        if (f.stage === 3) {
          c.setFlag("f3:tried", c.year);
          const odds = deathlessOdds(l);
          if (!c.chance(odds)) {
            const cost = 40 + c.int(0, 15);
            l.stats.health = clamp(l.stats.health - cost);
            // Found in a run of hundreds of lives: a failed try never killed anyone, so long-lived peoples simply kept trying.
            // A failure can tear you apart, more often the worse your odds were.
            if (c.chance(deathlessTear(l, odds))) {
              c.log(`You reached for ${f.name}, and the shape tore you apart (${Math.round(odds * 100)}% chance).`, "death");
              c.die(`the body tore apart reaching for ${f.name}.`);
              return;
            }
            c.log(`You reached for ${f.name}, and your body wouldn't hold the shape (${Math.round(odds * 100)}% chance; −${cost} health). Your body needs three years before you can try again: raise your soul affinity and spirit meanwhile.`, "bad");
            if (l.stats.health <= 0) c.die(`the body broke reaching for ${f.name}.`);
            return;
          }
        }
        gainAb(c, f.id, f.stage === 1 ? `Your people's blood changed shape in you: you became ${f.name}.` : f.stage === 2 ? `You evolved again, into ${f.name}.` : `You grew into your people's last shape: ${f.name}.`);
        // Since 0.34 the road ends in the Last Hour (undying.ts).
        if (f.stage === 3) roadEnds(c, "blood", "Your people's last shape is yours.");
      },
    });
  }
  if ((l.flags.seal ?? 0) > 0)
    list.push({
      id: "seal-strain",
      group: "skills",
      label: `Strain against the seal (${l.flags.seal}% left)`,
      blurb: "Push at what's sealed inside you. When it breaks it's yours, and you're hunted for it.",
      cost: 1,
      can: () => old(l, 10),
      run: (c) => {
        const will = l.will.iron + l.will.crown + l.will.sense;
        const push = Math.round((6 + l.stats.spirit / 10 + will / 30) * (lifeFx(l, "unseal") > 0 ? 2 : 1));
        l.flags.seal = Math.max(0, (l.flags.seal ?? 0) - push);
        l.stats.health = clamp(l.stats.health - 8);
        c.log(`You strained against the seal until your skin burned. (−${push}%)`);
        if (l.flags.seal === 0) breakSeal(c);
      },
    });
  for (const t of l.titles) {
    if (t === l.title) continue;
    const d = TITLES.find((x) => x.id === t);
    if (d) list.push({ id: `title:${t}`, group: "skills", label: `Wear the title «${d.name}»`, blurb: d.blurb, cost: 0, run: () => (l.title = t) });
  }

  // The world: travel and what's here.
  for (const p of PLACES[w.id]) {
    if (p.id === here.id) continue;
    const free = lifeFx(l, "travel") > 0;
    list.push({
      id: `travel:${p.id}`,
      group: "world",
      label: `Go to ${p.name}`,
      blurb: p.blurb,
      cost: free ? 0 : 1,
      can: () => (!canVisit(l, p) ? "Somewhere you haven't found" : old(l, 10)),
      run: (c) => {
        l.place = p.id;
        if (p.hidden && !l.found.includes(`place:${p.id}`)) l.found.push(`place:${p.id}`);
        c.log(`You travelled to ${p.name}.`);
      },
    });
  }
  // Since 0.30 every place has one thing to do that only its world has (townways.ts).
  const way = townWay(w.id, here.id);
  if (way) {
    const odds = Math.round(TOWN_ODDS(townStat(l, way.test)) * 100);
    list.push({
      id: `town:${here.id}`,
      group: "world",
      label: `${way.name} (${townTestName(way.test, w.energy.name)}), about ${odds}%`,
      blurb: `${way.blurb} Gives ${townGives(way, w.energy.name, w.currency)}. Once a year.`,
      cost: 1,
      can: () => {
        if (townDone(l, way)) return "Once a year: again next year";
        if ((way.test === "spirit" || way.test === "control") && l.flags.noEnergy) return `You have no ${w.energy.name}`;
        return old(l, way.age);
      },
      run: (c) => void doTown(c, way),
    });
  }
  if (here.services.includes("library")) {
    for (const b of booksAt(w, here.id)) {
      if (!bookVisible(l, b) || bookDone(l, b)) continue;
      if (b.kind === "skill" || b.kind === "hidden") {
        if (ownLv(l, b.gives) >= 10) continue;
      }
      const sofar = Math.floor(l.read[b.id] ?? 0);
      const tech = b.kind === "tech" ? w.techs.find((t) => t.id === b.gives) : undefined;
      const gives = b.kind === "tech" ? tech?.name : b.kind === "rune" ? `the ${runeDef(b.gives)?.name} pattern` : abilityDef(b.gives)?.name;
      list.push({
        id: `read:${b.id}`,
        group: "world",
        label: `Read ${b.title}${sofar ? ` (${sofar}%)` : ""}`,
        blurb: `${RARITY_NAME[b.rarity]} ${b.kind === "hidden" ? "hidden book" : b.kind === "tech" ? "technique manual" : b.kind === "rune" ? "pattern book" : "skill book"}: teaches ${gives}.`,
        cost: 1,
        can: () => {
          const o = old(l, 8);
          if (o !== true) return o;
          return tech ? meets(c, tech.needs) : true;
        },
        run: (c) => {
          const pace = (18 + l.stats.mind / 4) * (1 + lifeFx(l, "read"));
          const before = l.read[b.id] ?? 0;
          l.read[b.id] = Math.min(100, before + (pace * 100) / b.pages);
          if (l.read[b.id] >= 100) finishBook(c, b);
          else c.log(`You read ${b.title}. (${Math.floor(l.read[b.id])}%)`);
        },
      });
    }
    const hiddenHere = booksAt(w, here.id).filter((b) => b.kind === "hidden" && !l.found.includes(b.id));
    const secret = PLACES[w.id].find((p) => p.hidden && !canVisit(l, p));
    list.push({
      id: "search",
      group: "world",
      label: "Search the stacks",
      blurb: "Look for what isn't on the shelves: sealed books, old maps, hidden rooms.",
      cost: 1,
      can: () => old(l, 10),
      run: (c) => {
        const odds = 0.12 + lifeFx(l, "luck") + l.senses.eyes / 400 + l.stats.mind / 500;
        if (hiddenHere.length && c.chance(odds)) {
          const b = hiddenHere[0];
          l.found.push(b.id);
          c.log(`Behind a loose panel you found a book nobody has read in centuries: ${b.title}.`, "power");
        } else if (secret && c.chance(odds * 0.8)) {
          l.found.push(`place:${secret.id}`);
          c.log(`Folded inside an old book: a map to ${secret.name}.`, "power");
        } else c.log("You searched for hours and found dust.");
      },
    });
  }
  if (here.services.includes("shop")) {
    stock(w.id, here.id, c.year).forEach(({ item, price }, i) => {
      const p = priced(price);
      const has = l.gear.find((g) => g.slot === item.slot);
      list.push({
        id: `buy:${i}`,
        group: "world",
        label: `Buy ${item.name} (${p} ${w.currency})`,
        blurb: `${RARITY_NAME[item.rarity]} ${item.slot === "armor" ? "armour" : item.slot}, power ${item.power}, ${item.slots} rune slot${item.slots === 1 ? "" : "s"}.${has ? ` Replaces your ${has.name} (sold for ${Math.round(PRICE[has.rarity] * 0.3)}).` : ""}`,
        cost: 0,
        // Since 0.33 not before 10 (the bug hunter found a newborn kitting out from the shop).
        can: () => (l.age < 10 ? "From age 10" : l.gear.some((g) => g.id === item.id) ? "You have it" : has && rarityIndex(has.rarity) > rarityIndex(item.rarity) ? "Yours is better" : money(p)),
        run: (c) => {
          l.money -= p;
          if (has) {
            l.money += Math.round(PRICE[has.rarity] * 0.3);
            l.gear = l.gear.filter((g) => g !== l.gear.find((x) => x.slot === item.slot));
          }
          l.gear.push({ ...item, runes: [] });
          c.log(`You bought ${item.name}.`, "good");
        },
      });
    });
  }
  if (here.services.includes("engraver")) {
    for (const r of RUNES) {
      const crafted = lifeFx(l, "craft") > 0 && l.patterns.includes(r.id);
      const price = crafted ? 0 : priced(ENGRAVE_PRICE[r.rarity]);
      const target = r.weapon
        ? l.gear.find((g) => g.slot === "weapon" && g.runes.length < g.slots)
        : l.runes.length < bodyRuneSlots(l)
          ? "body"
          : l.gear.find((g) => g.runes.length < g.slots && g.slot !== "weapon");
      const where = target === "body" ? "your skin" : target ? target.name : "";
      list.push({
        id: `engrave:${r.id}`,
        group: "world",
        label: `Engrave ${r.name}${price ? ` (${price} ${w.currency})` : " (your own hand)"}`,
        blurb: `${RARITY_NAME[r.rarity]}. ${r.combat} ${r.life} Catch: ${r.limit}`,
        cost: 1,
        can: () => {
          if (!target) return r.weapon ? "Needs a weapon with a free rune slot" : "No free rune slots";
          if (l.runes.includes(r.id) || l.gear.some((g) => g.runes.includes(r.id))) return "Already engraved";
          return money(price);
        },
        run: (c) => {
          l.money -= price;
          if (target === "body") l.runes.push(r.id);
          else if (target) l.gear.find((g) => g.id === target.id)!.runes.push(r.id);
          c.log(`${crafted ? "You carved" : "The engraver carved"} ${r.name} into ${where}.`, "power");
        },
      });
    }
  }
  if (here.services.includes("shrine")) {
    // A shrine's blessings; the gods' own favour and a heaven's light come other ways.
    const shrineBlessing = (d: { kind: string; from: string[]; id: string }) => d.kind === "blessing" && !d.from.includes("god") && d.id !== "heaven-touched";
    const blessings = ABILITIES.filter(shrineBlessing);
    const held = l.abilities.filter((a) => {
      const d = abilityDef(a.id);
      return d !== undefined && shrineBlessing(d);
    }).length;
    list.push({
      id: "pray",
      group: "world",
      label: `Pray for a blessing (offering ${priced(20)} ${w.currency})`,
      blurb: "The gods are listening, sometimes. You can hold two blessings.",
      cost: 1,
      can: () => (c.flag("prayed") === c.year ? "Already this year" : held >= 2 ? "You hold two blessings" : money(priced(20))),
      run: (c) => {
        c.setFlag("prayed", c.year);
        l.money -= priced(20);
        if (c.chance(0.25 + lifeFx(l, "luck") + l.stats.charm / 500)) {
          const id = pickByRarity(
            c,
            blessings.filter((d) => !l.abilities.some((a) => a.id === d.id)).map((d) => d.id),
            [["uncommon", 60], ["rare", 33], ["epic", 7]],
          );
          if (id) gainAb(c, id, "A warmth settled on you at the altar.");
        } else c.log("You prayed. Nothing answered this year.");
      },
    });
    const ill = l.conditions.filter((x) => x.id !== "sealed");
    const hurt = l.wounds.some((x) => x.heal > 0);
    list.push({
      id: "shrine-heal",
      group: "world",
      label: `Ask the ${w.body.heal} to treat you (${priced(15)} ${w.currency})`,
      blurb: "Cures poison, curses, sickness and bleeding; every wound heals a year sooner.",
      cost: 1,
      can: () => (!ill.length && !hurt && l.stats.health >= healthCap(l) ? "Nothing to treat" : money(priced(15))),
      run: (c) => {
        l.money -= priced(15);
        l.conditions = l.conditions.filter((x) => x.id === "sealed");
        for (const x of l.wounds) if (x.heal > 0) x.heal = Math.max(0, x.heal - 1);
        l.wounds = l.wounds.filter((x) => x.heal > 0 || x.kind === "lost" || x.kind === "scar");
        l.stats.health = clamp(l.stats.health + 20, 0, healthCap(l));
        c.log(`The ${w.body.heal} treated you.${ill.length ? ` Cured: ${ill.map((x) => CONDITIONS[x.id].name.toLowerCase()).join(", ")}.` : ""}`, "good");
      },
    });
  }
  if (here.services.includes("arena"))
    list.push({
      id: "arena",
      group: "fight",
      label: `Fight in ${here.name}`,
      blurb: "A ranked bout: prize money if you win, and nobody's trying to kill you. Usually.",
      cost: 1,
      can: () => old(l, 12),
      run: (c) => {
        // Ranked by your record, not your power: everyone starts at the bottom.
        const t = clamp(1 + Math.floor((l.flags.arenaWins ?? 0) / 3) + c.pick([-1, 0, 0, 1]), 1, 10);
        const f = c.foe(t, "human", c.pick(["an arena regular", "a rising star", "a scarred veteran", "the crowd's favourite"]));
        const r = c.fight(f, { lethal: 0.03, title: `Arena: ${f.name}` });
        if (r.won && l.alive) {
          const prize = Math.round((15 + 10 * t) * (1 + lifeFx(l, "arena")));
          l.money += prize;
          l.flags.arenaWins = (l.flags.arenaWins ?? 0) + 1;
          c.log(`Prize: ${prize} ${w.currency}.`, "good");
        }
      },
    });
  if (here.services.includes("trainer"))
    for (const d of trainerSkills(w.id, here.id)) {
      const lv = ownLv(l, d.id);
      if (lv >= 10) continue;
      const price = priced(TEACH_PRICE[d.rarity]);
      list.push({
        id: `teach:${d.id}`,
        group: "world",
        label: `${lv ? "Lessons" : "Learn"}: ${d.name} (${price} ${w.currency})`,
        blurb: `${RARITY_NAME[d.rarity]} ${KIND_NAME[d.kind].toLowerCase()}. ${d.combat} ${d.life} Catch: ${d.limit}`,
        cost: 1,
        can: () => {
          const o = old(l, 8);
          if (o !== true) return o;
          if (lv >= Math.max(TRAINER_TO, soloCap(l, d.id))) return `A town trainer can't take you past level ${lv}: look for a master`;
          return money(price);
        },
        run: (c) => {
          l.money -= price;
          if (lv) xpAb(c, d.id, 30, TRAINER_TO);
          else gainAb(c, d.id, "A trainer taught you.");
          if (lv) c.log(`The trainer drilled your ${d.name}.`);
        },
      });
    }

  // The Crossroads.
  const open = crossroadsOpen(l);
  const crossCan = () => (open === true ? true : open);
  for (const ch of ALL_CHAMPIONS()) {
    const beat = !!l.flags[`echo:${ch.id}`];
    list.push({
      id: `cross:echo:${ch.id}`,
      group: "crossroads",
      label: `${beat ? "Fight again" : "Challenge"}: ${ch.name}'s echo`,
      blurb: `${ch.title} of ${WORLDS.find((x) => x.id === ch.id.split("-")[0])?.name}, rank ${rankOf(ch.power).name}. ${ch.blurb}${ch.style ? ` Fights ${styleOf(ch.style)?.name.toLowerCase()}: ${styleOf(ch.style)?.how}` : ""}${ch.moves?.length ? ` Moves: ${ch.moves.map((m) => moveDef(m)?.name ?? m).join(", ")}.` : ""}`,
      cost: 1,
      can: crossCan,
      run: (c) => {
        // Since 0.36 an echo fights the way its champion does, with their own moves (universe.ts CHAMPION_KIT).
        const foe: Foe = { name: `${ch.name}'s echo`, rating: ch.power, kind: "echo", tags: ch.tags, abilities: ch.abilities, ...(ch.style ? { style: ch.style } : {}), ...(ch.moves ? { moves: ch.moves } : {}) };
        c.setFlag("crossroads", c.flag("crossroads") + 1);
        const r = c.fight(foe, { lethal: 0.08, title: `Echo: ${ch.name}`, universal: true, practice: beat });
        if (r.won && l.alive) {
          if (!beat) {
            l.flags[`echo:${ch.id}`] = 1;
            l.flags.echoes = (l.flags.echoes ?? 0) + 1;
            l.renown += 5 * (ch.rank + 1);
            c.log(`The echo of ${ch.name} bowed before it faded.`, "power");
          }
          // Since 0.33 an echo you've beaten before has nothing left to give but a skill you don't hold yet (the bug
          // hunter found one life levelling skills 43 times off echoes it had long outgrown).
          const fresh = ch.abilities.filter((a) => !l.abilities.some((x) => x.id === a));
          if (!beat && c.chance(0.4)) gainAb(c, c.pick(ch.abilities), `Something of ${ch.name} stayed with you.`);
          else if (beat && fresh.length && c.chance(0.15)) gainAb(c, c.pick(fresh), `Something of ${ch.name} stayed with you.`);
        }
      },
    });
  }
  list.push({
    id: "cross:duel",
    group: "crossroads",
    label: "Duel a traveller",
    blurb: "Someone from another world, about as strong as you on the one ladder. Anything can happen.",
    cost: 1,
    can: crossCan,
    run: (c) => {
      const from = c.pick(WORLDS.filter((x) => x.id !== w.id));
      const name = c.pick(TRAVELLERS);
      const power = universal(c) * (0.75 + c.rand() * 0.6);
      const foe: Foe = { name: `${name} from ${from.name}`, rating: power, kind: "traveller", world: from.id, tags: WORLD_TAGS[from.id], abilities: [c.pick(CROSSROADS_STOCK.slice(0, 6))] };
      c.setFlag("crossroads", c.flag("crossroads") + 1);
      const r = c.fight(foe, { lethal: 0.15, title: `Crossroads duel: ${name}`, universal: true });
      if (r.won && l.alive) {
        const m = c.int(30, 120);
        l.money += m;
        l.renown += 2;
        c.log(`They paid their wager. (+${m} ${w.currency})`, "good");
        if (c.chance(0.2)) gainAb(c, foe.abilities![0], "They showed you how they did it.");
      }
    },
  });
  for (const [i, id] of crossStock(c.year).entries()) {
    const d = abilityDef(id)!;
    const price = priced(Math.round(TEACH_PRICE[d.rarity] * 1.5));
    list.push({
      id: `cross:buy:${i}`,
      group: "crossroads",
      label: `Buy a foreign book: ${d.name} (${price} ${w.currency})`,
      blurb: `${RARITY_NAME[d.rarity]}. ${d.combat} ${d.life} Catch: ${d.limit}`,
      cost: 1,
      can: () => (open !== true ? open : ownLv(l, id) ? "You have it" : money(price)),
      run: (c) => {
        l.money -= price;
        gainAb(c, id, "You read the foreign book in one night.");
      },
    });
  }
  list.push({
    id: "cross:meet",
    group: "crossroads",
    label: "Meet someone from another world",
    blurb: "Friends, rivals, or more. Children with someone from another world are born with both worlds in them.",
    cost: 0,
    can: () => (open !== true ? open : c.flag("crossMet") === c.year ? "Already this year" : true),
    run: (c) => {
      c.setFlag("crossMet", c.year);
      const from = c.pick(WORLDS.filter((x) => x.id !== w.id));
      const race = c.pick(from.races.filter((r) => r.weight > 0));
      const single = !l.people.some((p) => (p.role === "partner" || p.role === "spouse") && p.alive);
      const role = single && l.age >= 16 && c.chance(0.4) ? "partner" : "friend";
      const gender = role === "partner" ? (l.gender === "f" ? (c.chance(0.85) ? "m" : "f") : c.chance(0.85) ? "f" : "m") : c.chance(0.5) ? "f" : "m";
      const p = c.addPerson(role, {
        name: `${c.pick(from.names[gender])} ${c.pick(from.names.family)}`,
        gender,
        age: l.age + c.int(-3, 3),
        bond: c.int(40, 65),
        tier: c.tier(),
        world: from.id,
        race: race.id,
      });
      c.log(`You met ${p.name}, ${race.id === "human" ? "" : `${race.name.toLowerCase()}, `}from ${from.name}.${role === "partner" ? " Something clicked." : ""}`, "good");
    },
  });
  list.push(...deedActions(c), ...divineActions(c), ...teachActions(c), ...elementActions(c), ...ambitionActions(c), ...breachActions(c), ...teamActions(c), ...unmakeActions(c, rawRating(c.l, c.w)), ...realmActions(c), ...schoolActions(c), ...artActions(c), ...rivalActions(c), ...v30Actions(c));
  return list;
}

export function crossroadsOpen(l: Life): true | string {
  if (l.age < 14) return "From age 14";
  if (l.best.tier >= 6 || (l.soul.lives >= 1 && l.age >= 16)) return true;
  return l.soul.lives >= 1 ? "From age 16 for a soul that lived before" : "Reach power 6 of 10 in your world, or come back in a later life";
}

function crossStock(year: number): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < 3 && i < 12; i++) {
    const id = CROSSROADS_STOCK[hash(`cross:${year}:${i}`) % CROSSROADS_STOCK.length];
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Universal power: your world's rating on the one ladder, with your soul's weight. */
export const universal = (c: Ctx) => c.rating() * SCALE[c.w.id] * soulMult(c.l);

/** A child's race, and what they inherit. */
export function childOf(l: Life, w: World, spouse: Person): Partial<Person> {
  const race = childRace(w.id, l.race, spouse.race, spouse.world);
  return race !== l.race ? { race } : {};
}

// ------------------------------------------------------------------ soul

/** What a soul carries into its next life. */
export function soulCarry(prev: Life): { keep: { id: string; lv: number }[]; soul: Life["soul"] } {
  const slots = soulSlots(prev);
  // Soul-bound things (grimoires, what a soul earns in hells, loops and other worlds) always come, nearly whole.
  const bound = prev.abilities.filter((a) => abilityDef(a.id)?.soul).map((a) => ({ id: a.id, lv: Math.max(1, a.lv - 2) }));
  const keep = prev.abilities
    .filter((a) => {
      const d = abilityDef(a.id);
      return d && !d.soul && d.kind !== "race" && d.kind !== "blessing" && a.id !== "calamity-core" && !d.races;
    })
    .sort((a, b) => rarityIndex(abilityDef(b.id)!.rarity) - rarityIndex(abilityDef(a.id)!.rarity) || b.lv - a.lv)
    .slice(0, slots)
    .map((a) => ({ id: a.id, lv: Math.max(1, Math.floor(a.lv / 2)) }))
    .concat(bound);
  const rank = rankIndex(prev.best.rating * SCALE[prev.world] * soulMult(prev));
  return { keep, soul: { lives: (prev.soul?.lives ?? 0) + 1, power: (prev.soul?.power ?? 0) + 6 + prev.best.tier * 2 + rank * 2 } };
}

export type { CondId, Part, WoundKind };
export { newWound, rankOf, rankIndex, SCALE, soulMult, champions };

/** The odds of taking your people's deathless form in one try (since 0.28): by soul affinity and spirit. */
/** How often a failed try at the deathless form kills: more, the worse the odds were (at 5%, a third of the time; at 80%, 7%). */
export const deathlessTear = (l: Life, odds = deathlessOdds(l)) => Math.round((1 - odds) * 0.35 * 1000) / 1000;

export const deathlessOdds = (l: Life) => Math.max(0.05, Math.min(0.8, 0.05 + affinity(l).total / 200 + l.stats.spirit / 600));
