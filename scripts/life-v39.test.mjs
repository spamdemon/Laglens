// Kakusei Life 0.39: schools of every world (流). The schools and their steps, joining, training, trials, the secret
// arts, the Skill Book (技録), and the counts the Codex, the notes and Ask see.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { act, actions, ageUp, battleAuto, choose, newLife, run } from "../src/life/engine.ts";
import { ABILITIES, RECIPES, abilityDef, fuseLevel } from "../src/life/skills.ts";
import { SCHOOLS, SCHOOL_ABILITIES, SECRETS, SECRET_RECIPES, STEPS, clashes, schoolOf, schoolsIn, secretFor, secretId, stepId, stepOf } from "../src/life/schools.ts";
import { CATCH_NAME, SECRET_STAMINA, STEP_RARITY, STEP_SCALE, WAYS, WAY_NAME, WAY_STAT, secretFx, stepFx } from "../src/life/schools-kit.ts";
import { SCHOOL_AGE, SCHOOL_MAX, SCHOOL_MAX_MIND, SCHOOL_OFFERS, TRIALS, activeSchools, heldStep, offers, riseLevel, schoolRoom, schoolSummary } from "../src/life/schools-play.ts";
import { BOOK_ALL, bookEntries, howToGet, leadsTo } from "../src/life/skillbook.ts";
import { scaleOf, soloCap } from "../src/life/skills.ts";
import { xpAb } from "../src/life/systems.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { codex, NEWS } from "../src/life/codex.ts";

const settle = (l) => {
  for (let i = 0; i < 60 && (l.battle || l.pending || l.spoils); i++) l = l.battle ? battleAuto(l).life : l.spoils ? { ...l, spoils: undefined } : choose(l, l.pending.options[0].id).life;
  return l;
};
/** A life in a world at an age, with no question open and points to spend. */
const lifeAt = (w, age, seed = 7) => {
  const l = newLife({ world: w, seed }).life;
  return { ...l, age, ap: 6, pending: null, battle: undefined };
};
const view = (l, id) => actions(l).find((a) => a.id === id);
const yearOf = (l) => l.birthYear + l.age;
/** Joins the first school on offer this year; gives back the life and the school. */
const join = (l, i = 0) => {
  const s = offers(l).filter((x) => l.flags[`school:${x.id}`] === undefined)[i];
  l = act(l, `school:join:${s.id}`).life;
  assert.equal(l.pending, null, "joining is one click: no question");
  return { l, s };
};
/** The Join on the first school taking students this year that you're not in. */
const joinView = (l) => view(l, `school:join:${offers(l).find((s) => l.flags[`school:${s.id}`] === undefined).id}`);

test("120 schools, twelve to a world with one for each way, five steps each; 60 secret arts, six to a world", () => {
  assert.equal(SCHOOLS.length, 120);
  assert.equal(SECRETS.length, 60);
  assert.equal(SCHOOL_ABILITIES.length, 120 * STEPS + 60);
  for (const w of WORLDS) {
    const here = schoolsIn(w.id);
    assert.equal(here.length, 12, w.id);
    assert.deepEqual(new Set(here.map((s) => s.way)), new Set(WAYS), `${w.id} has every way once`);
    assert.equal(SECRETS.filter((x) => x.world === w.id).length, 6, w.id);
  }
  for (const s of SCHOOLS) assert.ok(!clashes(s), `${s.id}: its catch doesn't fight its way`);
});

test("every ability has its own id and its own name, and the counts Ask uses match", () => {
  const ids = new Set(ABILITIES.map((d) => d.id));
  const names = new Set(ABILITIES.map((d) => d.name));
  assert.equal(ids.size, ABILITIES.length, "ids are unique");
  assert.equal(names.size, ABILITIES.length, "names are unique");
  assert.equal(ABILITIES.length, 1186);
  for (const r of RECIPES) for (const id of [r.a, r.b, r.into]) assert.ok(abilityDef(id), `recipe part ${id}`);
  const rs = readFileSync(new URL("../crates/kakusei-core/src/life.rs", import.meta.url), "utf8");
  assert.ok(rs.includes(`"abilitiesInAll": ${ABILITIES.length},`), "Ask's ability count");
  assert.ok(rs.includes(`"schoolsInAll": ${SCHOOLS.length},`), "Ask's school count");
  assert.ok(rs.includes(`"secretArtsInAll": ${SECRETS.length},`), "Ask's secret art count");
  const prompt = readFileSync(new URL("../crates/kakusei-core/src/assistant/mod.rs", import.meta.url), "utf8");
  assert.ok(prompt.includes(`lists all ${ABILITIES.length} abilities`), "the assistant's paragraph");
});

test("a school's steps rise in rarity, come only from the school, and stay in its world", () => {
  for (const s of SCHOOLS) {
    for (let n = 0; n < STEPS; n++) {
      const d = abilityDef(stepId(s, n));
      assert.ok(d, stepId(s, n));
      assert.equal(d.rarity, STEP_RARITY[n], d.id);
      assert.deepEqual(d.from, ["school"], d.id);
      assert.deepEqual(d.worlds, [s.world], d.id);
      assert.deepEqual(stepOf(d.id), { school: s, n }, d.id);
      assert.ok(d.name.startsWith(`${s.name}: `), d.id);
    }
  }
  for (const x of SECRETS) {
    const d = abilityDef(secretId(x));
    assert.equal(d.rarity, "mythic", d.id);
    assert.deepEqual(d.from, ["school", "fusion"], d.id);
  }
});

test("the words say the numbers: each step's fight, life and catch text carries every effect it has", () => {
  const POINTS = new Set(["stamina", "regen", "ward", "presence", "rally", "money", "heal", "mood", "bond"]);
  const said = (k, v) => (POINTS.has(k) ? `${Math.abs(v)}` : `${Math.round(Math.abs(v) * 100)}%`);
  for (const s of SCHOOLS) {
    for (let n = 0; n < STEPS; n++) {
      const d = abilityDef(stepId(s, n));
      const f = stepFx(s.way, s.catch, n);
      assert.deepEqual(d.fx, f.fx, d.id);
      assert.deepEqual(d.lx, f.lx, d.id);
      const fight = `${d.combat} ${d.limit}`;
      const life = `${d.life} ${d.limit}`;
      for (const [k, v] of Object.entries(f.fx)) {
        if (typeof v === "number") assert.ok(fight.includes(said(k, v)), `${d.id} says ${k} ${v}: ${fight}`);
      }
      for (const [k, v] of Object.entries(f.lx)) assert.ok(life.includes(said(k, v)), `${d.id} says ${k} ${v}: ${life}`);
      if (f.cost) assert.ok(d.limit.includes(`${f.cost.stamina} stamina`), d.id);
      assert.equal(!!f.fx.first, /you act first, and your first attack can't miss/.test(d.combat), `${d.id}: acting first is said only when it's true`);
      assert.equal(!!f.fx.stunFirst, /loses the first round/.test(d.combat), `${d.id}: the first round is said only when it's true`);
      if (s.way === "mend") assert.match(d.life, /at 10 or more from all your skills/, `${d.id} says when wounds close faster`);
    }
  }
  for (const x of SECRETS) {
    const d = abilityDef(secretId(x));
    const f = secretFx(x.pair);
    for (const [k, v] of Object.entries(f.fx)) if (typeof v === "number") assert.ok(d.combat.includes(said(k, v)), `${d.id} says ${k} ${v}: ${d.combat}`);
    for (const [k, v] of Object.entries(f.lx)) assert.ok(d.life.includes(said(k, v)), `${d.id} says ${k} ${v}: ${d.life}`);
    assert.deepEqual(d.cost, { stamina: SECRET_STAMINA });
    assert.ok(d.limit.endsWith(`it costs ${SECRET_STAMINA} stamina each fight.`), d.id);
    // Each effect is said once, even when both ways have it.
    for (const k of Object.keys(f.fx)) assert.ok(!["crit", "dodge", "safe"].includes(k) || d.combat.split(said(k, f.fx[k])).length - 1 >= 1, d.id);
  }
});

test("a secret art is stronger than either last step it fuses from, with no school's catch", () => {
  for (const x of SECRETS) {
    const d = abilityDef(secretId(x));
    const { a, b } = SECRET_RECIPES.find((r) => r.into === d.id);
    for (const part of [abilityDef(a), abilityDef(b)]) {
      for (const [k, v] of Object.entries(part.fx)) {
        if (typeof v !== "number" || v <= 0) continue;
        assert.ok((d.fx[k] ?? 0) >= v, `${d.id} keeps ${k} of ${part.id}`);
      }
      for (const [k, v] of Object.entries(part.lx)) if (v > 0 && k !== "trouble") assert.ok((d.lx[k] ?? 0) >= v, `${d.id} keeps ${k} of ${part.id}`);
    }
    for (const k of ["trouble"]) assert.equal(d.lx[k], undefined, `${d.id}: no trouble`);
    assert.ok(!(d.lx.mood < 0) && !(d.lx.money < 0) && !(d.lx.heal < 0) && !(d.fx.taken < 0) && !(d.fx.dodge < 0), `${d.id}: no catch`);
  }
});

test("original names only: no school, step or secret art borrows from other stories", () => {
  const canon = /\b(naruto|hokage|chakra|jutsu|sharingan|rinnegan|bankai|shikai|zanpakuto|kido|hado|bakudo|hashira|nichirin|domain expansion|black flash|cursed energy|nen|gyo|zetsu|black bulls|golden dawn|one for all|plus ultra|pro hero|gentle fist|eight gates|taijutsu|genjutsu|ninjutsu|kagune|quinque|total concentration|kamado|tsugikuni|rengoku|kocho|gojo|sukuna|zenin|zoldyck|hisoka|netero|asta|yuno|all might|endeavor|izuku|bakugo|todoroki)\b/i;
  for (const d of SCHOOL_ABILITIES) for (const t of [d.name, d.blurb, d.combat, d.life, d.limit]) assert.ok(!canon.test(t), `${d.id}: ${t.match(canon)?.[0]}`);
  for (const s of SCHOOLS) for (const t of [s.name, s.blurb, s.train, s.life, s.limit]) assert.ok(!canon.test(t), `${s.id}: ${t.match(canon)?.[0]}`);
});

test("schools aren't a foe's skills: random foes never use a school's steps", () => {
  let seen = 0;
  for (const w of ["tenka", "valleys", "heroes"]) {
    let l = lifeAt(w, 24);
    for (let i = 0; i < 150; i++) {
      const r = run(l, (c) => {
        const f = c.foe(1 + (i % 10));
        seen += f.abilities.length;
        for (const id of f.abilities) assert.ok(!id.startsWith("sch-") && !id.startsWith("secret-"), `foe ${f.name} has ${id}`);
      });
      l = { ...r.life, rng: l.rng + 7919 };
    }
  }
  assert.ok(seen > 300, `foes had skills to check (${seen})`);
});

test("three schools take students in a town each year, the same ones for that town and year, never one you've joined", () => {
  const l = lifeAt("valleys", 8);
  const a = offers(l).map((s) => s.id);
  assert.equal(a.length, SCHOOL_OFFERS);
  assert.deepEqual(offers(structuredClone(l)).map((s) => s.id), a, "the same life sees the same offers");
  for (const id of a) assert.equal(schoolOf(id).world, "valleys");
  const next = { ...l, age: l.age + 1 };
  const years = new Set([a.join(), ...Array.from({ length: 6 }, (_, k) => offers({ ...l, age: l.age + 1 + k }).map((s) => s.id).join())]);
  assert.ok(years.size > 1, "the offers change from year to year");
  // Joining one this year doesn't reshuffle the year's list (it stays on it, with no Join); in a later year it's gone.
  const pick = offers(next)[0].id;
  const joined = { ...next, flags: { ...next.flags, [`school:${pick}`]: yearOf(next) } };
  assert.deepEqual(offers(joined).map((s) => s.id), offers(next).map((s) => s.id), "this year's list holds still after a join");
  assert.ok(!actions({ ...joined, pending: null }).some((a) => a.id === `school:join:${pick}`), "no Join on a school you're in");
  for (let k = 1; k <= 6; k++) assert.ok(!offers({ ...joined, age: joined.age + k }).some((s) => s.id === pick), "a school you joined isn't on offer in a later year");
});

test("joining: from age 6, once a year, three at a time or four with Mind 60, one Join for each school taking students", () => {
  let l = lifeAt("tenka", SCHOOL_AGE - 1);
  assert.equal(joinView(l).can, `From age ${SCHOOL_AGE}`);
  l = { ...l, age: SCHOOL_AGE };
  // A Join for each of this year's three, and for no other school.
  const joins = actions(l).filter((a) => a.id.startsWith("school:join:"));
  assert.deepEqual(joins.map((a) => a.id), offers(l).map((s) => `school:join:${s.id}`));
  assert.equal(joins.length, SCHOOL_OFFERS);
  for (const a of joins) {
    const s = offers(l).find((x) => a.id.endsWith(x.id));
    assert.equal(a.label, `Join ${s.name}`);
    assert.equal(a.cost, 1);
    assert.equal(a.can, true);
    // It says what the school is and what it costs you, and names the town, not its id.
    assert.ok(a.blurb.startsWith(s.blurb), a.blurb);
    assert.match(a.blurb, new RegExp(`${WAY_NAME[s.way]}; it ${CATCH_NAME[s.catch]}\\. Takes students in [A-Z][^-]+ this year\\.`));
  }
  let s;
  ({ l, s } = join(l));
  const step = l.abilities.find((a) => a.id === stepId(s, 0));
  assert.ok(step, "the first step is learned");
  assert.equal(step.lv, 1);
  assert.equal(l.flags[`school:${s.id}`], yearOf(l));
  assert.equal(heldStep(l, s), 0);
  assert.match(l.log.map((e) => e.text).join(" "), new RegExp(`You're a student of ${s.name} now`));
  assert.ok(!actions(l).some((a) => a.id === `school:join:${s.id}`), "a school you're in has no Join");
  assert.equal(joinView(l).can, "You've already joined a school this year");
  for (let k = 1; k < SCHOOL_MAX; k++) ({ l } = join({ ...l, age: l.age + 1, ap: 6 }));
  assert.equal(activeSchools(l).length, SCHOOL_MAX);
  l = { ...l, age: l.age + 1, ap: 6 };
  l.stats.mind = SCHOOL_MAX_MIND - 1;
  assert.equal(joinView(l).can, `You're in ${SCHOOL_MAX} schools: that's all you can keep (Mind ${SCHOOL_MAX_MIND} keeps one more)`);
  l.stats.mind = SCHOOL_MAX_MIND;
  assert.equal(schoolRoom(l), SCHOOL_MAX + 1);
  assert.equal(joinView(l).can, true);
  ({ l } = join(l));
  assert.equal(activeSchools(l).length, SCHOOL_MAX + 1);
  assert.equal(joinView({ ...l, age: l.age + 1 }).can, `You're in ${SCHOOL_MAX + 1} schools: that's all you can keep`);
});

test("training in the hall grows the step to level 10, past what you'd reach alone, and the school's stat", () => {
  let { l, s } = join(lifeAt("grey", 20));
  // A rare third step: alone it stops at level 7.
  l.abilities = l.abilities.filter((a) => a.id !== stepId(s, 0));
  l.abilities.push({ id: stepId(s, 2), lv: 6, xp: 0 });
  const id = stepId(s, 2);
  const alone = run(structuredClone(l), (c) => {
    for (let i = 0; i < 80; i++) xpAb(c, id, 30);
  }).life;
  assert.equal(alone.abilities.find((a) => a.id === id).lv, soloCap(l, id), "alone it stops at its cap");
  assert.ok(soloCap(l, id) < 10);
  const t = `school:train:${s.id}`;
  assert.equal(view(l, t).cost, 1);
  const stat = WAY_STAT[s.way];
  const before = l.stats[stat];
  for (let i = 0; i < 120 && l.abilities.find((a) => a.id === id).lv < 10; i++) l = settle(act({ ...l, ap: 6 }, t).life);
  assert.equal(l.abilities.find((a) => a.id === id).lv, 10, "the hall teaches to level 10");
  assert.ok(l.stats[stat] > before, `${stat} grew in the hall`);
  assert.equal(view(l, t).can, "At its peak: take the trial for the next step");
  // In another world the step stays, but the hall is far away.
  const away = { ...l, world: "shore" };
  assert.ok(away.abilities.some((a) => a.id === id));
});

test("riseLevel: the next step starts as strong as the one it replaces", () => {
  for (let n = 0; n < STEPS - 1; n++) {
    const lv = riseLevel(n);
    assert.ok(lv >= 4 && lv <= 10);
    assert.ok(STEP_SCALE[n + 1] * scaleOf(lv) >= STEP_SCALE[n] * scaleOf(10) - 1e-9, `step ${n + 2} at level ${lv}`);
    assert.ok(lv === 4 || STEP_SCALE[n + 1] * scaleOf(lv - 1) < STEP_SCALE[n] * scaleOf(10), `level ${lv} is the lowest that does it`);
  }
});

test("trials: level 10, the age, the school's stat and a rank, then a spar with the master; lose and wait a year", () => {
  let { l, s } = join(lifeAt("tenka", 9, 21));
  const id = stepId(s, 0);
  const rise = `school:rise:${s.id}`;
  l.abilities.find((a) => a.id === id).lv = 9;
  assert.match(view(l, rise).can, /^Needs .+ at level 10 \(it's 9\)$/);
  l.abilities.find((a) => a.id === id).lv = 10;
  assert.equal(view(l, rise).can, `From age ${TRIALS[0].age}`);
  l = { ...l, age: TRIALS[0].age };
  for (const k of ["body", "spirit", "control", "mind", "charm"]) l.stats[k] = 10;
  assert.match(view(l, rise).can, new RegExp(`^Needs \\w+ ${TRIALS[0].stat} \\(you have 10\\)$`));
  for (const k of ["body", "spirit", "control", "mind", "charm"]) l.stats[k] = 99;
  assert.equal(view(l, rise).cost, 2);
  // Win: the step is replaced by the next, at riseLevel(0).
  let won = null;
  let lost = null;
  for (let seed = 1; seed < 40 && !(won && lost); seed++) {
    const r = settle(act({ ...structuredClone(l), rng: seed * 104729 }, rise).life);
    if (r.abilities.some((a) => a.id === stepId(s, 1))) won ??= r;
    else if (r.alive) lost ??= r;
  }
  assert.ok(won, "a strong student can pass");
  assert.ok(!won.abilities.some((a) => a.id === id), "the old step gives way");
  assert.equal(won.abilities.find((a) => a.id === stepId(s, 1)).lv, riseLevel(0));
  assert.equal(won.flags.schoolSteps, 1);
  assert.equal(heldStep(won, s), 1);
  // Lose: a student who only just meets the stat can be put down, lives, and waits a year.
  const weak = structuredClone(l);
  for (const k of ["body", "spirit", "control", "mind", "charm"]) weak.stats[k] = 8;
  weak.stats[WAY_STAT[s.way]] = TRIALS[0].stat;
  weak.potential = 1;
  for (let seed = 1; seed < 80 && !lost; seed++) {
    const r = settle(act({ ...structuredClone(weak), rng: seed * 104729 }, rise).life);
    assert.ok(r.alive, "a trial is a spar: nobody dies");
    if (!r.abilities.some((a) => a.id === stepId(s, 1))) lost = r;
  }
  assert.ok(lost, "a weak student can lose");
  assert.ok(lost.abilities.some((a) => a.id === id), "the step stays after a loss");
  assert.equal(lost.flags[`trial:${s.id}`], yearOf(lost));
  assert.equal(view({ ...lost, ap: 6 }, rise).can, "You took this trial this year: try again next year");
  assert.equal(view({ ...lost, ap: 6, age: lost.age + 1 }, rise).can, true, "next year it's open again");
});

test("a trial is a real test: one who only just meets the stat can lose, one well past it nearly always wins", () => {
  const rate = (n, extra) => {
    const t = TRIALS[n];
    let won = 0;
    let tries = 0;
    for (const w of ["tenka", "valleys", "heroes", "grey", "lantern"]) {
      for (const s of schoolsIn(w).slice(0, 4)) {
        for (let seed = 1; seed <= 3; seed++) {
          const l = lifeAt(w, t.age, seed * 13 + n);
          for (const k of ["body", "spirit", "control", "mind", "charm"]) l.stats[k] = t.stat + extra;
          l.flags[`school:${s.id}`] = 1;
          l.abilities.push({ id: stepId(s, n), lv: 10, xp: 0 });
          if (view(l, `school:rise:${s.id}`).can !== true) continue;
          const r = settle(act({ ...l, rng: seed * 104729 + n * 31 }, `school:rise:${s.id}`).life);
          tries++;
          if (r.abilities.some((a) => a.id === stepId(s, n + 1))) won++;
        }
      }
    }
    assert.ok(tries >= 50, `trial ${n + 2} was tried (${tries})`);
    return won / tries;
  };
  for (let n = 0; n < STEPS - 1; n++) {
    const bare = rate(n, 0);
    const past = rate(n, 15);
    assert.ok(bare > 0.45 && bare < 0.95, `trial ${n + 2} at the bare stat: ${Math.round(bare * 100)}%`);
    assert.ok(past >= 0.8, `trial ${n + 2} at 15 past it: ${Math.round(past * 100)}%`);
  }
});

test("the last step: no trial left, the hall stops at its peak, and the log names the partner school and its secret art", () => {
  const s = schoolsIn("valleys").find((x) => x.way === "strike");
  const { secret, partner } = secretFor(s);
  assert.ok(secret.pair.includes("strike") && secret.pair.includes(partner.way));
  let l = lifeAt("valleys", 30, 3);
  l.flags[`school:${s.id}`] = yearOf(l) - 20;
  l.abilities.push({ id: stepId(s, STEPS - 2), lv: 10, xp: 0 });
  for (const k of ["body", "spirit", "control", "mind", "charm"]) l.stats[k] = 99;
  l.potential = 12;
  let won = null;
  for (let seed = 1; seed < 40 && !won; seed++) {
    const r = settle(act({ ...structuredClone(l), rng: seed * 7919 }, `school:rise:${s.id}`).life);
    if (r.abilities.some((a) => a.id === stepId(s, STEPS - 1))) won = r;
  }
  assert.ok(won, "a strong student reaches the last step");
  const said = won.log.map((e) => e.text).join(" ");
  assert.ok(said.includes(`Bring it and ${partner.name}'s last step to level ${fuseLevel(secretId(secret))}, and the two can fuse into ${secret.name}, a secret art.`), said);
  assert.equal(view(won, `school:rise:${s.id}`), undefined, "no trial past the last step");
  won.abilities.find((a) => a.id === stepId(s, STEPS - 1)).lv = 10;
  assert.equal(view(won, `school:train:${s.id}`), undefined, "a last step at its peak has nothing left to train");
});

test("two paired last steps at level 8 fuse into the secret art, and the Skill Book says so both ways", () => {
  const x = SECRETS.find((y) => y.world === "valleys");
  const { a, b } = SECRET_RECIPES.find((r) => r.into === secretId(x));
  let l = lifeAt("valleys", 30, 5);
  l.abilities.push({ id: a, lv: 8, xp: 0 }, { id: b, lv: 7, xp: 0 });
  const fuse = actions(l).find((v) => v.id.startsWith("fuse:") && v.label.includes(abilityDef(a).name) && v.label.includes(abilityDef(b).name));
  assert.ok(fuse, "the fusion is offered");
  assert.notEqual(fuse.can, true, "both must be at level 8");
  l.abilities.find((y) => y.id === b).lv = 8;
  assert.equal(view(l, fuse.id).can, true);
  let fused = 0;
  for (let seed = 0; seed < 30; seed++) {
    const r = act({ ...structuredClone(l), rng: seed * 7919 + 1 }, fuse.id).life;
    if (r.abilities.some((y) => y.id === secretId(x))) {
      fused++;
      assert.ok(!r.abilities.some((y) => y.id === a || y.id === b), "both are used up");
    }
  }
  assert.ok(fused > 0 && fused < 30, `it can work and it can fail (${fused} of 30)`);
  assert.deepEqual(howToGet(secretId(x)).slice(0, 1), [`Fuse ${abilityDef(a).name} + ${abilityDef(b).name}, both at level ${fuseLevel(secretId(x))}.`]);
  assert.ok(leadsTo(a).includes(`Fuses with ${abilityDef(b).name} into ${x.name}.`));
});

test("the Skill Book: how to get a step, what it leads to, filters, the order and the counts", () => {
  const s = SCHOOLS[0];
  assert.match(howToGet(stepId(s, 0))[0], new RegExp(`^Join ${s.name}, a school of .+, from age ${SCHOOL_AGE}, in a year it takes students in your town \\(the Train tab's Schools\\)\\.$`));
  assert.match(howToGet(stepId(s, 2))[0], new RegExp(`^Pass ${s.name}'s trial for it: .+ at level 10, age ${TRIALS[1].age}, \\w+ ${TRIALS[1].stat} and rank ${TRIALS[1].tier} in `));
  assert.ok(!howToGet(stepId(s, 2)).some((t) => /^A school of the world/.test(t)), "the school isn't said twice");
  assert.deepEqual(leadsTo(stepId(s, 0)), [`Next: ${abilityDef(stepId(s, 1)).name}.`]);
  const all = bookEntries(BOOK_ALL, null, []);
  assert.equal(all.list.length, ABILITIES.length);
  assert.equal(all.total, ABILITIES.length);
  assert.equal(all.list[0].rarity === "unique" || all.list[0].rarity === "mythic", true, "rarest first");
  const tenka = bookEntries({ ...BOOK_ALL, world: "tenka", source: "school" }, null, []);
  assert.equal(tenka.list.length, 12 * STEPS + 6);
  assert.ok(tenka.list.every((d) => d.worlds?.includes("tenka") && d.from.includes("school")));
  const q = bookEntries({ ...BOOK_ALL, q: s.name.toLowerCase() }, null, []);
  assert.ok(q.list.length >= STEPS && q.list.every((d) => `${d.name} ${d.blurb} ${d.combat} ${d.life}`.toLowerCase().includes(s.name.toLowerCase())));
  const life = lifeAt("valleys", 10);
  life.abilities.push({ id: stepId(s, 0), lv: 3, xp: 0 });
  const found = [stepId(s, 1), "danger-sense"];
  const held = bookEntries({ ...BOOK_ALL, show: "held" }, life, found);
  assert.deepEqual(held.list.map((d) => d.id).sort(), [...new Set(life.abilities.map((a) => a.id))].filter((id) => abilityDef(id)).sort());
  const ever = bookEntries({ ...BOOK_ALL, show: "found" }, life, found);
  assert.ok(ever.list.some((d) => d.id === stepId(s, 1)) && ever.list.some((d) => d.id === stepId(s, 0)));
  const missing = bookEntries({ ...BOOK_ALL, show: "missing" }, life, found);
  assert.equal(missing.list.length + ever.list.length, ABILITIES.length);
  assert.equal(ever.everFound, ever.list.length);
  const mythic = bookEntries({ ...BOOK_ALL, rarity: "mythic", kind: "skill", world: "any" }, null, []);
  assert.ok(mythic.list.every((d) => d.rarity === "mythic" && d.kind === "skill" && !d.worlds?.length));
});

test("a life played through: join at 6, train, pass trials, and reach a later step; the summary counts it", () => {
  let l = settle(newLife({ world: "tenka", seed: 77 }).life);
  while (l.age < SCHOOL_AGE && l.alive) l = settle(ageUp(l).life);
  ({ l } = join(l));
  for (let y = 0; y < 18 && l.alive; y++) {
    for (let k = 0; k < 8; k++) {
      const vs = actions(l).filter((a) => a.id.startsWith("school:") && a.can === true);
      const pick = vs.find((a) => a.id.startsWith("school:rise")) ?? vs.find((a) => a.id.startsWith("school:train"));
      if (!pick) break;
      const r = act(l, pick.id);
      if (r.life === l) break;
      l = settle(r.life);
    }
    for (const k of ["body", "spirit", "control", "mind", "charm"]) l.stats[k] = Math.max(l.stats[k], 30 + y * 4);
    l = settle(ageUp(l).life);
  }
  const sum = schoolSummary(l);
  assert.equal(sum.joined, 1);
  assert.equal(sum.all, SCHOOLS.length);
  assert.ok(sum.steps >= 1, `trials passed: ${sum.steps}`);
  assert.equal(sum.top, sum.steps + 1);
});

test("the Codex has the schools and the Skill Book, every step links to its neighbours, and 0.39 leads the news", () => {
  const all = codex();
  const ids = new Set(all.map((e) => e.id));
  assert.equal(ids.size, all.length, "every Codex id is its own");
  const page = all.find((e) => e.id === "ways:schools");
  assert.ok(page);
  const body = page.body.join(" ");
  assert.match(body, /Every world has 12 schools of its own/);
  assert.ok(body.includes(`starting at level ${TRIALS.map((_, n) => riseLevel(n)).join(", ")} in turn`));
  assert.ok(body.includes(`both at level ${fuseLevel(secretId(SECRETS[0]))} or more`));
  for (const w of WORLDS) assert.ok(body.includes(`${w.name}: ${schoolsIn(w.id).map((x) => x.name).join(", ")}.`), w.id);
  for (const r of page.related) assert.ok(ids.has(r), `ways:schools links to ${r}`);
  const book = all.find((e) => e.id === "ways:skillbook");
  assert.ok(book.body.join(" ").includes(`lists all ${ABILITIES.length} abilities`));
  const mid = all.find((e) => e.id === `skill:${stepId(SCHOOLS[5], 2)}`);
  assert.deepEqual(mid.related.slice(-3), [`skill:${stepId(SCHOOLS[5], 1)}`, `skill:${stepId(SCHOOLS[5], 3)}`, "ways:schools"]);
  for (const e of all) for (const r of e.related ?? []) assert.ok(ids.has(r), `${e.id} links to ${r}`);
  // Found by id: since 0.40 a newer entry comes first (the newest is checked in its own version's test).
  const n39 = NEWS.find((n) => n.id === "new:0.39");
  assert.ok(n39 && NEWS.indexOf(n39) < NEWS.findIndex((n) => n.id === "new:0.38"), "0.39 before 0.38");
  assert.equal(all.filter((e) => e.sub === "Newest").length, 1);
  for (const r of n39.related) assert.ok(ids.has(r), `new:0.39 links to ${r}`);
  const news = n39.body.join(" ");
  assert.ok(news.includes(`${SCHOOLS.length * STEPS} new skills`));
  assert.ok(news.includes(`all ${ABILITIES.length} abilities`));
  assert.ok(news.includes(`keep ${SCHOOL_MAX}, or ${SCHOOL_MAX + 1}`));
});
