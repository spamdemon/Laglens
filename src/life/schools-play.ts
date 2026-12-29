// Kakusei Life 0.39: rising through a school (流). Join one of the schools taking students this year (one click, no
// question), train in its hall, and pass a trial against its master for each of the five steps. A school's steps are
// only learned this way.
import type { ActionDef, Ctx, Life, WorldId } from "./core.ts";
import { CATCH_NAME, STEP_NAMES, STEP_SCALE, WAY_NAME, WAY_SEAL, WAY_STAT, type School } from "./schools-kit.ts";
import { SCHOOLS, STEPS, schoolOf, schoolsIn, secretFor, secretId, stepId, stepOf } from "./schools.ts";
import { abilityDef, fuseLevel, scaleOf } from "./skills.ts";
import { gainAb, xpAb } from "./systems.ts";
import { placeOf } from "./places.ts";
import { powerNeed } from "./walls.ts";

/** Schools you can be in at once; a sharp mind keeps one more. */
export const SCHOOL_MAX = 3;
export const SCHOOL_MAX_MIND = 60;
/** The youngest a school takes. */
export const SCHOOL_AGE = 6;
/** How many schools take students in a town in a year. */
export const SCHOOL_OFFERS = 3;

/**
 * What each trial asks: the age, the school's own stat, and your rank in the world (tier); and how strong its master is
 * (a tier of the world's people, and an edge on its rating). Tuned so a student who only just meets the stat wins most
 * times but not always (about six in seven at the first trial, two in three at the last), and one 15 past it nearly
 * always (scripts/life-v39.test.mjs). Before this every trial but the last was a sure win.
 */
export const TRIALS: { age: number; stat: number; tier: number; master: number; edge: number }[] = [
  { age: 10, stat: 25, tier: 1, master: 2, edge: 0.9 },
  { age: 14, stat: 40, tier: 2, master: 3, edge: 1.25 },
  { age: 18, stat: 55, tier: 3, master: 5, edge: 0.95 },
  { age: 22, stat: 70, tier: 4, master: 5, edge: 1.1 },
];

const yearNow = (l: Life) => l.birthYear + l.age;
const STAT_NAME = { body: "Body", spirit: "Spirit", control: "Control", mind: "Mind", charm: "Charm" } as const;

/** The step of a school you hold now (0 to 4), if any. */
export function heldStep(l: Life, s: School): number | undefined {
  for (let n = STEPS - 1; n >= 0; n--) if (l.abilities.some((a) => a.id === stepId(s, n))) return n;
  return undefined;
}
/** Every school you've ever joined, in the order you joined. */
export function joined(l: Life): School[] {
  return Object.entries(l.flags)
    .filter(([k]) => k.startsWith("school:"))
    .sort((a, b) => a[1] - b[1])
    .map(([k]) => schoolOf(k.slice(7)))
    .filter((s): s is School => !!s);
}
/** The schools that still take a place: those you hold a step of. A school whose last step you've fused away doesn't. */
export const activeSchools = (l: Life) => joined(l).filter((s) => heldStep(l, s) !== undefined);
export const schoolRoom = (l: Life) => SCHOOL_MAX + (l.stats.mind >= SCHOOL_MAX_MIND ? 1 : 0);

/**
 * The schools taking students in your town this year: fixed by the place and the year, never one you joined in an
 * earlier year. One you join this year stays on the list, so the list holds still until the year turns.
 */
export function offers(l: Life, w: WorldId = l.world): School[] {
  const pool = schoolsIn(w).filter((s) => l.flags[`school:${s.id}`] === undefined || l.flags[`school:${s.id}`] === yearNow(l));
  let h = 2166136261;
  for (const ch of `${l.id}|${l.place}|${yearNow(l)}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const out: School[] = [];
  const left = [...pool];
  while (out.length < SCHOOL_OFFERS && left.length) {
    h = Math.imul(h ^ (h >>> 13), 1103515245) >>> 0;
    out.push(left.splice(h % left.length, 1)[0]);
  }
  return out;
}

function joinCan(c: Ctx): true | string {
  const l = c.l;
  if (l.age < SCHOOL_AGE) return `From age ${SCHOOL_AGE}`;
  if (l.flags.schoolYear === yearNow(l)) return "You've already joined a school this year";
  const room = schoolRoom(l);
  if (activeSchools(l).length >= room) return `You're in ${room} schools: that's all you can keep${room === SCHOOL_MAX ? ` (Mind ${SCHOOL_MAX_MIND} keeps one more)` : ""}`;
  return true;
}

/** What a trial still needs, or true. */
export function trialCan(c: Ctx, s: School): true | string {
  const l = c.l;
  const n = heldStep(l, s);
  if (n === undefined || n >= STEPS - 1) return "No trial left";
  if (s.world !== c.w.id) return `Its hall is in another world`;
  const a = l.abilities.find((x) => x.id === stepId(s, n))!;
  const t = TRIALS[n];
  const stat = WAY_STAT[s.way];
  if (a.lv < 10) return `Needs ${STEP_NAMES[s.world][n]} at level 10 (it's ${a.lv})`;
  if (l.age < t.age) return `From age ${t.age}`;
  if (l.stats[stat] < t.stat) return `Needs ${STAT_NAME[stat]} ${t.stat} (you have ${Math.floor(l.stats[stat])})`;
  if (c.tier() < t.tier) return powerNeed(c, t.tier);
  if (l.flags[`trial:${s.id}`] === yearNow(l)) return "You took this trial this year: try again next year";
  return true;
}

/** The level a new step starts at, so rising never leaves you weaker than the step it replaces. */
export function riseLevel(n: number): number {
  const want = STEP_SCALE[n] / STEP_SCALE[n + 1];
  for (let lv = 1; lv <= 10; lv++) if (scaleOf(lv) >= want - 1e-9) return Math.max(4, lv);
  return 10;
}

/** Join, train and rise: the Train tab's school actions. */
export function schoolActions(c: Ctx): ActionDef[] {
  const l = c.l;
  if (l.spirit) return [];
  const list: ActionDef[] = [];
  // One Join for each school taking students in your town this year: no question to answer.
  for (const s of offers(l, c.w.id)) {
    if (l.flags[`school:${s.id}`] !== undefined) continue;
    list.push({
      id: `school:join:${s.id}`,
      group: "train",
      label: `Join ${s.name}`,
      blurb: `${s.blurb} ${WAY_NAME[s.way]}; it ${CATCH_NAME[s.catch]}. Takes students in ${placeOf(l).name} this year. You can be in ${SCHOOL_MAX} schools at once, ${SCHOOL_MAX + 1} with Mind ${SCHOOL_MAX_MIND}.`,
      cost: 1,
      can: () => joinCan(c),
      run: (c) => {
        c.l.flags[`school:${s.id}`] = yearNow(c.l);
        c.l.flags.schoolYear = yearNow(c.l);
        gainAb(c, stepId(s, 0), `${s.name} took you in. ${s.train}`, 1);
        c.log(`「${WAY_SEAL[s.way]}」 You're a student of ${s.name} now. Train in its hall, and at level 10 its master will test you for the next step.`, "good");
      },
    });
  }
  for (const s of activeSchools(l)) {
    const n = heldStep(l, s)!;
    const id = stepId(s, n);
    const a = l.abilities.find((x) => x.id === id)!;
    const here = s.world === c.w.id;
    const stat = WAY_STAT[s.way];
    // A last step at its peak has nothing left to learn in the hall.
    if (n === STEPS - 1 && a.lv >= 10) continue;
    list.push({
      id: `school:train:${s.id}`,
      group: "train",
      label: `Train at ${s.name}`,
      blurb: `${s.train} Grows ${abilityDef(id)!.name} (level ${a.lv} of 10) past what you could reach alone, and your ${STAT_NAME[stat]} a little.`,
      cost: 1,
      can: () => (!here ? "Its hall is in another world" : a.lv >= 10 ? "At its peak: take the trial for the next step" : true),
      run: (c) => {
        const own = c.l.abilities.find((x) => x.id === id);
        if (!own) return;
        const before = own.lv;
        xpAb(c, id, 14 + c.l.stats[stat] / 5, 10);
        const g = c.gain(stat, 2);
        c.log(`You trained at ${s.name}. ${abilityDef(id)!.name} ${own.lv > before ? `rose to level ${own.lv}` : `is at level ${own.lv}`}; ${STAT_NAME[stat]} +${Math.round(g * 10) / 10}.`);
      },
    });
    if (n < STEPS - 1) {
      const next = STEP_NAMES[s.world][n + 1];
      const t = TRIALS[n];
      list.push({
        id: `school:rise:${s.id}`,
        group: "train",
        label: `Trial for ${s.name}: ${next}`,
        blurb: `A sparring match with the master of ${s.name}. Win and ${STEP_NAMES[s.world][n]} becomes ${next} (level ${riseLevel(n)}, as strong as now and with room to grow); lose and you can try again next year. Needs level 10, age ${t.age}, ${STAT_NAME[stat]} ${t.stat} and rank ${t.tier}.`,
        cost: 2,
        can: () => trialCan(c, s),
        run: (c) => trial(c, s, n),
      });
    }
  }
  return list;
}

function trial(c: Ctx, s: School, n: number) {
  const l = c.l;
  const next = STEP_NAMES[s.world][n + 1];
  const master = `the master of ${s.name}`;
  const f = c.foe(TRIALS[n].master, undefined, master);
  const r = c.fight({ ...f, name: master, rating: Math.round(f.rating * TRIALS[n].edge) }, { spar: true, lethal: 0, title: `${s.name}: the trial for ${next}` });
  if (!l.alive) return;
  if (!r.won) {
    l.flags[`trial:${s.id}`] = yearNow(l);
    c.log(`${master.charAt(0).toUpperCase()}${master.slice(1)} put you down and helped you up. "Not yet. Next year."`, "bad");
    return;
  }
  l.abilities = l.abilities.filter((a) => a.id !== stepId(s, n));
  gainAb(c, stepId(s, n + 1), `You passed the trial: ${s.name} gave you ${next}.`, riseLevel(n));
  l.flags.schoolSteps = (l.flags.schoolSteps ?? 0) + 1;
  if (n + 1 === STEPS - 1) {
    const { secret, partner } = secretFor(s);
    c.log(`「${WAY_SEAL[s.way]}」 ${next} is ${s.name}'s last step. Bring it and ${partner.name}'s last step to level ${fuseLevel(secretId(secret))}, and the two can fuse into ${secret.name}, a secret art.`, "power");
  }
}

/** For the tests and the notes: how many schools exist, and how far a life has gone in them. */
export function schoolSummary(l: Life) {
  const mine = joined(l);
  return {
    joined: mine.length,
    steps: l.flags.schoolSteps ?? 0,
    top: Math.max(0, ...mine.map((s) => (heldStep(l, s) ?? -1) + 1)),
    secrets: l.abilities.filter((a) => a.id.startsWith("secret-")).length,
    all: SCHOOLS.length,
  };
}
export { stepOf };
