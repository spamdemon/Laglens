// node --test scripts/ : Kakusei Life 0.25: the roads to the Undying (Blood,
// Spirit, Vessel, Hidden, Pact), the vow to live out your days, every
// people's deathless form, lingering as a Grudgebound, taking a body, and the
// seal arts with their talismans, prisons and pacts. Nothing undying learns
// itself (a master, books or a being teaches it), every art is a chance from
// the soul's affinity, and each world's wardens come for taboo-breakers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, ageUp, choose, decline, judge, linger, newLife, rawRating, run, world } from "../src/life/engine.ts";
import {
  affinity,
  AFF_GRADES,
  crossing,
  HIDE_ART,
  HIDE_MIND,
  bornAffinity,
  canLinger,
  DAYS,
  ghost,
  gradeOf,
  HIDDEN_BROKEN,
  HIDE_IN,
  isUndying,
  KNOTS,
  livedOutDays,
  odds,
  onRoad,
  PRISONS,
  ROADS,
  SEAL_CAP,
  SEAL_MASTERS,
  SPIRIT_GRADES,
  SPIRIT_KEEP,
  talismanFx,
  UNENDING_AT,
  undyingMult,
  undyingYear,
  WARDENS,
  wardenOdds,
  wardensFor,
} from "../src/life/undying.ts";
import { DEATHLESS_AT, DEATHLESS_FORMS } from "../src/life/deathless.ts";
import { FORM_AGE, FORMS, nextForms } from "../src/life/forms.ts";
import { healthCap } from "../src/life/body.ts";
import { lifePoints } from "../src/life/legacy.ts";
import { LADDER } from "../src/life/ascent.ts";
import { codex } from "../src/life/codex.ts";
import { WORLDS } from "../src/life/worlds/index.ts";

/** A grown human of Tenka with points to spend. */
const grown = (o = {}, age = 30) => {
  const l = newLife({ world: "tenka", seed: 2501, year: 960, race: "human", ...o }).life;
  l.age = age;
  l.ap = 40;
  l.sp = 6;
  l.pending = null;
  l.best.tier = 8;
  l.wounds = [];
  l.conditions = [];
  return l;
};
const can = (l, id) => actions(l).find((a) => a.id === id)?.can;
const has = (l, id) => actions(l).some((a) => a.id === id);
const dead = (l, cause = "killed by a masked stranger.") => run(l, (c) => c.die(cause)).life;
/** Try an uncertain art until it takes: every failure makes the next likelier. */
const until = (l, id, done, prep = () => {}) => {
  for (let i = 0; i < 40 && !done(l); i++) {
    l.ap = 40;
    l.sp = 6;
    l.stats.health = 100;
    l.pending = null;
    prep(l);
    l = act(l, id).life;
  }
  assert.ok(done(l), `${id} never took`);
  return l;
};
/** Since 0.34 a road ends in the Last Hour: face it until it bows (it's a fight at your own strength). */
const cross = (l, road) => {
  assert.equal(crossing(l), road, `the ${road} road waits for its Last Hour`);
  assert.ok(!onRoad(l, road), "not Undying before the Last Hour");
  for (let i = 0; i < 80; i++) {
    const t = structuredClone(l);
    t.flags.lastHour = undefined;
    t.stats.health = 100;
    t.ap = 40;
    t.pending = null;
    t.rng = 7000 + i;
    const r = act(t, `cross:${road}`).life;
    if (r.alive && onRoad(r, road)) return r;
  }
  assert.fail(`never crossed the ${road} road`);
};
const withPerson = (l, role, over) => {
  let id = "";
  const r = run(l, (c) => (id = c.addPerson(role, over).id)).life;
  return [r, id];
};

// ------------------------------------------------------------------ the roads

test("five roads, each with steps, a gift, a price and its own actions; the vow is the sixth choice", () => {
  assert.deepEqual(
    ROADS.map((r) => r.id),
    ["blood", "spirit", "vessel", "hidden", "pact"],
  );
  for (const r of ROADS) {
    assert.ok(r.steps.length >= 2 && r.gift && r.price && r.acts.length, r.id);
    assert.equal(r.jp.length, 1, r.id);
  }
  assert.ok(DAYS.name && DAYS.gift);
  const l = grown();
  assert.equal(isUndying(l), false);
  for (const r of ROADS) assert.equal(onRoad(l, r.id), false);
});

// ------------------------------------------------------------------ the Blood road

test("every people has a deathless third form, and no two share an id", () => {
  assert.equal(new Set(DEATHLESS_FORMS.map((f) => f.id)).size, DEATHLESS_FORMS.length);
  for (const d of DEATHLESS_FORMS) {
    assert.equal(d.stage, 3, d.id);
    assert.ok(d.fx && d.lx && d.combat && d.limit, d.id);
    assert.ok(FORMS.includes(d), d.id);
  }
  // Every people with a first form has a deathless form too.
  for (const f1 of FORMS.filter((f) => f.stage === 1))
    for (const o of f1.of) {
      const race = o.split("/")[1];
      assert.ok(
        DEATHLESS_FORMS.some((d) => d.of.includes(o) || (race && d.of.includes(`*/${race}`))),
        `${f1.id}: no deathless form for ${o}`,
      );
    }
});

test("the deathless form waits for the second form, age 40 and rank SS, then ends the Blood road", () => {
  let l = grown({}, 30);
  const f1 = FORMS.find((f) => f.stage === 1 && f.of.includes("*/human"));
  const f2 = FORMS.find((f) => f.stage === 2 && f.after === f1.id);
  assert.ok(f1 && f2, "a human first and second form");
  l.abilities.push({ id: f1.id, lv: 1, xp: 0 });
  assert.ok(!nextForms(l).some((f) => f.stage === 3), "no third form before the second");
  l.abilities.push({ id: f2.id, lv: 1, xp: 0 });
  assert.ok(nextForms(l).some((f) => f.id === "f3-undimmed"));
  assert.equal(FORM_AGE[3], 40);
  assert.equal(can(l, "form:f3-undimmed"), "From age 40");
  l.age = 40;
  l.best.universal = DEATHLESS_AT - 1;
  assert.match(String(can(l, "form:f3-undimmed")), /^Needs:/);
  l.best.universal = DEATHLESS_AT;
  assert.equal(can(l, "form:f3-undimmed"), true);
  const before = structuredClone(l);
  l = act(l, "form:f3-undimmed").life;
  // Since 0.34 the form ends the road, and the Last Hour crosses it.
  assert.ok(!isUndying(l) && has(l, "cross:blood"));
  l = cross(l, "blood");
  assert.ok(onRoad(l, "blood") && isUndying(l));
  assert.ok(l.abilities.some((a) => a.id === "f3-undimmed"));
  assert.equal(nextForms(l).length, 0, "nothing after the deathless form");
  // Ageless: the years stop wearing the body down.
  const w = world("tenka");
  before.age = l.age = 90;
  assert.ok(decline(before, w) < 1);
  assert.equal(decline(l, w), 1);
  // No more children born to you (since 0.33 the reason names the road and what's still open).
  const [wed, sid] = withPerson(l, "spouse", { age: 40, bond: 90 });
  assert.equal(can(wed, `person:${sid}:child`), "The Blood road's price: your blood no longer quickens. You can still take in a child");
});

test("old age can't take one of the Undying", () => {
  const f = FORMS.find((x) => x.id === "f3-undimmed");
  for (let seed = 1; seed <= 6; seed++) {
    let l = grown({ seed }, 300);
    l.abilities.push({ id: f.id, lv: 1, xp: 0 });
    l.undying = { roads: ["blood"], since: 40 };
    for (let y = 0; y < 5 && l.alive; y++) {
      l.pending = null;
      l = ageUp(l).life;
    }
    assert.ok(!/sleep|old age|quiet morning/.test(l.cause ?? ""), `seed ${seed}: ${l.cause}`);
  }
});

// ------------------------------------------------------------------ the Hidden road

test("a hidden death turns killing blows aside until it's found and broken", () => {
  let l = grown();
  l.stats.mind = HIDE_MIND;
  // Since 0.34 the Hidden road asks more (it was seal arts 60, Mind 50).
  l.seals = { art: HIDE_ART - 1, talismans: [], opened: [] };
  assert.equal(can(l, "hidden:needle"), `Needs seal arts ${HIDE_ART}`);
  assert.equal(can(l, "hidden:prison"), `Needs seal arts ${HIDE_ART}`);
  l.seals.art = HIDE_ART;
  assert.equal(can(l, "hidden:prison"), "Needs an old prison you broke open");
  l.money = 0;
  assert.equal(can(l, "hidden:bell"), "Needs 300 money");
  assert.equal(can(l, "hidden:needle"), true);
  assert.match(actions(l).find((a) => a.id === "hidden:needle").blurb, /Chance \d+%/);
  l = until(l, "hidden:needle", (x) => !!x.hidden);
  assert.equal(l.flags["try:hide"], undefined);
  assert.equal(l.flags.taboo, 1);
  assert.equal(l.hidden.safe, HIDE_IN.find((h) => h.id === "needle").safe);
  // The death is hidden at once; the road is crossed at the Last Hour.
  assert.ok(!onRoad(l, "hidden") && crossing(l) === "hidden");
  assert.ok(has(l, "hidden:move") && !has(l, "hidden:lake"));
  const r = run(l, (c) => c.die("killed by a bandit."));
  assert.equal(r.life.alive, true);
  assert.equal(r.life.stats.health, 1);
  assert.equal(r.life.hidden.safe, 55);
  assert.ok(r.lines.some((x) => /your death isn't in your body/.test(x.text)));
  const broken = run(l, (c) => c.die(HIDDEN_BROKEN)).life;
  assert.equal(broken.alive, false);
  l = cross(l, "hidden");
  // The Hidden road still withers.
  const w = world("tenka");
  l.age = 90;
  assert.ok(decline(l, w) < 1);
});

// ------------------------------------------------------------------ the Spirit road

test("only a soul with a grudge lingers, once, and never one that's been judged or owed", () => {
  const l = grown();
  assert.equal(canLinger(l), "You're alive");
  assert.match(String(canLinger(dead(l, "a fever."))), /^Only a soul with a grudge/);
  // Dying by violence with karma −25 or worse is grudge enough.
  assert.equal(canLinger(dead({ ...l, karma: -30 })), true);
  const vowed = structuredClone(l);
  vowed.flags["vow:grudge"] = 20;
  const d = dead(vowed, "a fever.");
  assert.equal(canLinger(d), true);
  assert.equal(canLinger(judge(d, 0)), "You've been judged");
  const owed = structuredClone(vowed);
  owed.pact = { with: "cinder-imp", kind: "pact", knots: 0, since: 20 };
  assert.match(String(canLinger(dead(owed))), /owed to the demon/);
  assert.equal(linger(l), null);
});

test("a Grudgebound: no ageing, only spirit deeds, dread that grows, and letting go ends it", () => {
  const l = grown();
  l.flags["vow:grudge"] = 20;
  l.karma = -40;
  const r = linger(dead(l));
  assert.ok(r);
  let s = r.life;
  assert.ok(ghost(s) && s.alive && s.flags.lingered);
  assert.equal(s.spirit.dread, 20);
  assert.equal(gradeOf(s.spirit.dread).name, SPIRIT_GRADES[0].name);
  // Only spirit deeds and a little training.
  for (const a of actions(s)) assert.ok(a.group === "undying" || SPIRIT_KEEP.has(a.id), a.id);
  assert.equal(can(s, "spirit:possess"), "Needs dread 30");
  const k = s.karma;
  s = act(s, "spirit:haunt").life;
  assert.ok(s.spirit.dread >= 25 && s.spirit.dread <= 29);
  assert.equal(s.karma, k - 2);
  assert.ok(undyingMult(s) > 0.85 && undyingMult(s) < 1);
  // A year as a spirit: dread grows and karma sinks, or an exorcist ends it.
  const before = s.spirit.dread;
  const y = ageUp(s).life;
  if (y.alive) {
    assert.ok(y.spirit.dread > before);
    assert.ok(y.karma < s.karma);
    assert.equal(y.stats.health >= s.stats.health - 30, true);
  } else assert.match(y.cause, /^exorcised by/);
  // Letting go goes to the judge; it can't linger twice.
  const gone = act(s, "spirit:letgo").life;
  assert.equal(gone.alive, false);
  assert.equal(gone.spirit.ended, gone.age);
  assert.equal(canLinger(gone), "A soul lingers only once a life");
});

test("dread 90 is the Unending Grudge, the end of the Spirit road", () => {
  const l = grown();
  l.flags["vow:grudge"] = 20;
  let s = linger(dead(l)).life;
  s.spirit.dread = UNENDING_AT - 5;
  s = act(s, "spirit:haunt").life;
  s = cross(s, "spirit");
  assert.ok(onRoad(s, "spirit"));
  assert.equal(gradeOf(s.spirit.dread).name, "The Unending Grudge");
});

test("a spirit with dread 30 can possess a stranger and live again", () => {
  const l = grown();
  l.flags["vow:grudge"] = 20;
  const s = linger(dead(l)).life;
  s.spirit.dread = 30;
  const year = s.birthYear + s.age;
  const p = act(s, "spirit:possess").life;
  assert.equal(ghost(p), false);
  assert.ok(p.age >= 18 && p.age <= 30);
  assert.equal(p.vessel.bodies, 1);
  assert.equal(p.birthYear + p.age, year, "the calendar keeps going");
});

// ------------------------------------------------------------------ the Vessel road

test("taking a rival's body: younger, karma −30, the rival gone; since 0.34 the first body ends the Vessel road", () => {
  let l = grown({}, 25);
  l.stats.mind = 60;
  l.seals = { art: 49, talismans: [], opened: [] };
  // Moving a soul is learned from forbidden pages in the hidden library, or a beaten demon.
  assert.equal(can(l, "vessel:art:book"), "Only in The Cloud Monastery: travel there");
  l.place = "hermit-isle";
  assert.equal(can(l, "vessel:art:book"), "Needs seal arts 50");
  assert.ok(!actions(l).some((a) => a.id.startsWith("vessel:art:demon:")));
  const deep = LADDER.find((b) => b.kind === "demon" && b.tier >= 3);
  l.flags[`beat:${deep.id}`] = 1;
  assert.ok(has(l, `vessel:art:demon:${deep.id}`));
  l.flags[`beat:${deep.id}`] = 0;
  l.seals.art = 50;
  l.soulAff = 60;
  l = until(l, "vessel:art:book", (x) => !!x.flags["art:vessel"]);
  let rid;
  [l, rid] = withPerson(l, "rival", { age: 22, tier: 5 });
  assert.equal(can(l, `vessel:rival:${rid}`), "From age 30");
  l.age = 45;
  const [l2, oid] = withPerson(l, "rival", { age: 50, tier: 5 });
  assert.equal(can(l2, `vessel:rival:${oid}`), "Their body is no younger than yours");
  const year = l.birthYear + l.age;
  const k = l.karma ?? 0;
  assert.match(actions(l).find((a) => a.id === `vessel:rival:${rid}`).blurb, /Chance \d+%: their soul fights back/);
  l = until(l, `vessel:rival:${rid}`, (x) => !!x.vessel, (x) => (x.age = 45));
  assert.equal(l.age, 22);
  assert.equal(l.birthYear + l.age, year);
  // −30 for the body, −10 for every try their soul threw back.
  assert.ok(l.karma <= k - 30 && (k - 30 - l.karma) % 10 === 0, String(l.karma));
  assert.ok(l.flags.taboo >= 2);
  assert.equal(l.people.find((p) => p.id === rid).alive, false);
  assert.equal(l.vessel.bodies, 1);
  assert.ok(!onRoad(l, "vessel"));
  assert.equal(crossing(l), "vessel");
  // A grown body: 800 money and Mind 70.
  l.age = 35;
  l.money = 800;
  l.stats.mind = 70;
  l = until(l, "vessel:grow", (x) => x.vessel.bodies === 2, (x) => (x.money = 800));
  assert.equal(l.age, 18);
  assert.equal(l.money, 0);
  assert.equal(l.vessel.bodies, 2);
  assert.equal(l.flags.firstBorn, year - 45);
  l = cross(l, "vessel");
  assert.ok(onRoad(l, "vessel"));
});

// ------------------------------------------------------------------ pacts and contracts

test("a demon's pact: power up, health capped, one duel a year, and the soul owed at the judge", () => {
  let l = grown();
  assert.ok(!has(l, "pact:take:brand-fiend"), "beat it first");
  l.flags["beat:brand-fiend"] = 1;
  const w = world("tenka");
  const r0 = rawRating(l, w);
  assert.equal(can(l, "pact:take:brand-fiend"), true);
  // Since 0.34 you choose the terms; years is the Pact road.
  l = act(l, "pact:take:brand-fiend").life;
  assert.equal(l.pending?.event, "pact-terms");
  l = choose(l, "years").life;
  assert.deepEqual([l.pact.kind, l.pact.with, l.pact.knots, l.pact.terms], ["pact", "brand-fiend", 0, "years"]);
  const tier = LADDER.find((b) => b.id === "brand-fiend").tier;
  assert.ok(Math.abs(rawRating(l, w) / r0 - (1 + 0.05 + 0.025 * tier)) < 1e-9);
  assert.equal(healthCap(l), 90);
  assert.ok(!has(l, "pact:take:cinder-imp") && has(l, "pact:break"));
  l.ap = 40;
  const d = act(l, "pact:duel").life;
  if (d.alive) assert.equal(can(d, "pact:duel") ?? "Once a year", "Once a year");
  // The judge doesn't get a pact-holder's soul.
  const owed = structuredClone(l);
  owed.pact.knots = 8;
  const j = judge(dead(owed), 50);
  assert.equal(j.after.verdict, "fall");
  assert.equal(j.after.depth, 3);
});

test("the tenth knot gives the demon your death: the Pact road", () => {
  let tied = 0;
  for (let seed = 1; seed <= 30 && !tied; seed++) {
    const l = grown({ seed });
    l.pact = { with: "cinder-imp", kind: "pact", knots: KNOTS - 1, since: 20 };
    const r = act(l, "pact:duel").life;
    if (r.alive && r.pact.knots === KNOTS) {
      tied++;
      assert.equal(crossing(r), "pact");
      assert.ok(!has(r, "pact:duel"));
      assert.ok(onRoad(cross(r, "pact"), "pact"));
    }
  }
  assert.ok(tied, "won the tenth duel in one of 30 tries");
});

test("an angel's contract: karma +10 to sign, ten errands for sixty years; breaking one makes you an oath-breaker", () => {
  let l = grown();
  l.flags["beat:lamp-herald"] = 1;
  l.karma = 5;
  assert.equal(can(l, "pact:contract:lamp-herald"), "Needs karma +10");
  l.karma = 12;
  l = choose(act(l, "pact:contract:lamp-herald").life, "years").life;
  assert.equal(l.pact.kind, "contract");
  assert.equal(healthCap(l), 100, "a contract has no health price");
  l.pact.knots = KNOTS - 1;
  const span = l.flags.lifespan ?? 0;
  const e = act(l, "pact:errand").life;
  assert.equal(e.pact.knots, KNOTS);
  assert.equal(e.flags.lifespan, span + 60);
  assert.equal(e.karma, l.karma + 3);
  const b = act(l, "pact:break").life;
  assert.equal(b.pact, undefined);
  assert.equal(b.karma, l.karma - 10);
  assert.equal(can(b, "pact:contract:lamp-herald"), "No being trusts an oath-breaker yet (10 more years)");
});

// ------------------------------------------------------------------ seal arts

test("nothing learns itself: the seal arts come from a master in one town, or from books; practice only after", () => {
  let l = grown();
  l.stats.control = 50;
  l.stats.mind = 50;
  l.money = 1000;
  const m = SEAL_MASTERS.tenka;
  assert.equal(can(l, "seal:study"), `Learn the basics first: from ${m.name} in Jade Gate City, or the seal books in a library`);
  assert.equal(can(l, "seal:master"), "Only in Jade Gate City: travel there");
  for (const w of WORLDS) assert.ok(SEAL_MASTERS[w.id], w.id);
  l.place = m.place;
  assert.equal(can(l, "seal:master"), true);
  assert.match(actions(l).find((a) => a.id === "seal:master").blurb, /Whether they take you on: \d+%/);
  // A refusal costs nothing but the time.
  l = until(l, "seal:master", (x) => !!x.flags["seal:taught"]);
  assert.equal(l.money, 960);
  const aff = affinity(l).total;
  assert.equal(l.seals.art, Math.round((3 + 50 / 25 + 50 / 50) * 1.4 * (0.6 + aff / 125) * 10) / 10);
  assert.equal(can(l, "seal:study"), true);
  l.seals.art = SEAL_CAP.practice;
  assert.equal(can(l, "seal:study"), `Practice alone goes no further than ${SEAL_CAP.practice}: lessons or books now`);
  // Books in any library, to 60; past that only the master.
  l.stats.mind = 39;
  assert.equal(can(l, "seal:books"), "Needs Mind 40");
  l.stats.mind = 50;
  l = act(l, "seal:books").life;
  assert.ok(l.seals.art > SEAL_CAP.practice);
  l.seals.art = SEAL_CAP.books;
  assert.match(can(l, "seal:books"), /The books have nothing more to teach you/);
  assert.equal(can(l, "seal:master"), true);
  l.place = "farm-village";
  assert.equal(can(l, "seal:books"), "Only in a library");
  // Books alone teach the basics too, without the master.
  let b = grown();
  b.stats.control = 40;
  b.stats.mind = 45;
  b.place = "west-capital";
  b = act(b, "seal:books").life;
  assert.ok(b.flags["seal:taught"] && b.seals.art > 0);
});

test("seal arts: talismans from beaten beings (six at most), and seals set in fights", () => {
  let l = grown();
  l.flags["seal:taught"] = 1;
  l.seals = { art: 10, talismans: [], opened: [] };
  l.flags["beat:cinder-imp"] = 1;
  assert.equal(can(l, "seal:bind:cinder-imp"), "Needs seal arts 40");
  l.seals.art = 40;
  l = until(l, "seal:bind:cinder-imp", (x) => x.seals.talismans.length === 1);
  assert.deepEqual(l.seals.talismans, ["cinder-imp"]);
  assert.deepEqual(talismanFx(l), { dealt: 0.03, ward: 2 });
  assert.deepEqual(talismanFx({ seals: { art: 0, talismans: Array(8).fill("x"), opened: [] } }), { dealt: 0.18, ward: 12 });
  // A master of seals sets one on a demon in a fight, sooner or later.
  l.seals.art = 100;
  let noted = false;
  for (let i = 0; i < 12 && !noted; i++) {
    const r = run({ ...l, rng: l.rng + i }, (c) => c.fight({ name: "a test demon", rating: 1, tags: ["demon"] }, { lethal: 0, title: "Test" }));
    noted = r.fights.some((f) => f.rounds.some((x) => /You set a seal on a test demon: 18% of its power/.test(x)));
  }
  assert.ok(noted);
});

test("one old prison in each world; break its seal and choose what to do with what's inside", () => {
  assert.equal(new Set(PRISONS.map((p) => p.id)).size, PRISONS.length);
  for (const w of WORLDS) assert.equal(PRISONS.filter((p) => p.world === w.id).length, 1, w.id);
  let l = grown();
  l.seals = { art: 39, talismans: [], opened: [] };
  assert.equal(can(l, "seal:prison:bell-falls"), "Needs seal arts 40");
  assert.ok(!has(l, "seal:prison:noon-well"), "only this world's prison");
  l.seals.art = 40;
  l.foreign = 5000;
  let opened = null;
  for (let seed = 0; seed < 10 && !opened; seed++) {
    const r = act({ ...l, rng: l.rng + seed }, "seal:prison:bell-falls").life;
    if (r.pending?.event === "prison") opened = r;
  }
  assert.ok(opened, "beat the guard");
  assert.deepEqual(opened.seals.opened, ["bell-falls"]);
  const sealed = choose(opened, "seal").life;
  assert.equal(sealed.seals.art, opened.seals.art + 10);
  assert.equal(sealed.karma, (opened.karma ?? 0) + 10);
  const freed = choose(opened, "free").life;
  assert.equal(freed.karma, (opened.karma ?? 0) - 15);
  assert.ok(!has(freed, "seal:prison:bell-falls"), "opened once");
});

// ------------------------------------------------------------------ the vow

test("vowing to live out your days closes the roads; keeping it pays karma and legacy points", () => {
  let l = grown();
  l.stats.mind = 70;
  l.seals = { art: HIDE_ART, talismans: [], opened: [] };
  l.flags["beat:cinder-imp"] = 1;
  l.place = "hermit-isle";
  assert.equal(can(l, "road:days"), true);
  l = act(l, "road:days").life;
  assert.equal(l.flags["vow:days"], 30);
  for (const id of ["hidden:needle", "vessel:art:book", "pact:take:cinder-imp"]) assert.equal(can(l, id), "You vowed to live out your days", id);
  assert.ok(has(l, "road:days-break") && !has(l, "road:days"));
  const k = l.karma ?? 0;
  const kept = run(l, (c) => livedOutDays(c)).life;
  assert.equal(kept.flags.fullLife, 1);
  assert.equal(kept.karma, k + 10);
  assert.equal(lifePoints(kept) - lifePoints(l), 6);
  const broke = act(l, "road:days-break").life;
  assert.equal(broke.flags["vow:days"], undefined);
  assert.equal(can(broke, "hidden:needle"), true);
  // Already undying: nothing to vow.
  const u = grown();
  u.undying = { roads: ["blood"], since: 40 };
  assert.equal(can(u, "road:days"), "You're already one of the Undying");
});

// ------------------------------------------------------------------ soul affinity and the wardens

test("soul affinity: born, then raised by soul skills, Spirit and past lives; it sets the odds", () => {
  for (let s = 0; s < 400; s++) {
    const a = bornAffinity(s * 7919 + 13);
    assert.ok(a >= 8 && a <= 72, String(a));
  }
  const l = grown();
  assert.equal(typeof l.soulAff, "number");
  l.soulAff = 40;
  l.stats.spirit = 40;
  l.soul = { lives: 6, power: 0 };
  l.abilities = [{ id: "soul-anchor", lv: 3, xp: 0 }, { id: "binding-seal", lv: 9, xp: 0 }, { id: "punch", lv: 9, xp: 0 }];
  const a = affinity(l);
  assert.deepEqual([a.born, a.skills, a.spirit, a.lives, a.total], [40, 6 + 7, 5, 3, 61]);
  assert.equal(a.grade.name, "Clear");
  assert.deepEqual(AFF_GRADES.map((g) => g.jp), ["天", "深", "澄", "常", "薄"]);
  // An older life without a stored roll still has one, worked out from its id.
  const old = grown();
  delete old.soulAff;
  assert.equal(affinity(old).born, affinity(old).born);
  assert.ok(affinity(old).born >= 8 && affinity(old).born <= 72);
  // Higher affinity, better odds; every failed try adds 8 points; never sure, never hopeless.
  const lo = grown();
  lo.soulAff = 10;
  const hi = grown();
  hi.soulAff = 70;
  assert.ok(odds(hi, "learn") > odds(lo, "learn"));
  const tried = grown();
  tried.soulAff = 10;
  tried.flags["try:learn"] = 2;
  assert.equal(Math.round((odds(tried, "learn") - odds(lo, "learn")) * 100), 16);
  tried.flags["try:learn"] = 40;
  assert.equal(odds(tried, "learn"), 0.92);
  assert.equal(odds(lo, "bind", 5), 0.05);
});

test("the wardens: taboos bring them, in twos, threes and fours, and beating them lowers the taboo", () => {
  assert.deepEqual([0, 2, 3, 5, 6, 9, 30].map(wardensFor), [1, 1, 2, 2, 3, 4, 4]);
  assert.deepEqual([0, 1, 2, 5, 20].map(wardenOdds), [0, 0, 0.12, 0.3, 0.5]);
  for (const w of WORLDS) assert.ok(WARDENS[w.id]?.name && WARDENS[w.id].jp, w.id);
  let l = grown({}, 40);
  l.flags.taboo = 9;
  l.stats.health = 100;
  let jumped = null;
  for (let i = 0; i < 40 && !jumped; i++) {
    const r = run({ ...l, rng: l.rng + i }, (c) => undyingYear(c));
    if (r.fights.some((f) => /Jumped: four of the Heaven's Ledger/.test(f.title))) jumped = r;
  }
  assert.ok(jumped, "the wardens never came");
  assert.ok(jumped.lines.some((x) => /Four wardens of the Heaven's Ledger came for you/.test(x.text)));
  if (jumped.life.alive) assert.ok(jumped.life.flags.taboo < 9);
  // No taboo, no wardens, and no dice drawn for them: other lives play out as they always did.
  const clean = grown({}, 40);
  assert.equal(run(clean, (c) => undyingYear(c)).life.rng, clean.rng);
  for (let i = 0; i < 20; i++) assert.ok(!run({ ...clean, rng: clean.rng + i }, (c) => undyingYear(c)).fights.some((f) => /Jumped/.test(f.title)));
});

// ------------------------------------------------------------------ codex and words

test("the Codex has an Undying folder: each road, the vow, the spirit, seals, pacts and every prison", () => {
  const e = codex(grown()).filter((x) => x.cat === "Undying");
  const ids = new Set(e.map((x) => x.id));
  for (const r of ROADS) assert.ok(ids.has(`road:${r.id}`), r.id);
  for (const id of ["road:days", "undying:spirit", "undying:seals", "undying:pacts", "undying:affinity", "undying:wardens"]) assert.ok(ids.has(id), id);
  for (const p of PRISONS) assert.ok(ids.has(`prison:${p.id}`), p.id);
  assert.ok(codex(grown()).some((x) => x.id === "new:0.25"));
});

test("the undying text is Kakusei's own", () => {
  const text = JSON.stringify([ROADS.map(({ steps, ...r }) => ({ ...r, steps: steps.map((s) => s.label) })), DAYS, HIDE_IN, PRISONS, SPIRIT_GRADES, DEATHLESS_FORMS, codex(grown()).filter((x) => x.cat === "Undying")]);
  const banned =
    /domain expansion|reverse cursed|black flash|simple domain|cursed energy|curse spirit|cursed spirit|jutsu|chakra|\bnen\b|god ki|sukuna|kenjaku|limitless|hollow purple|unlimited void|malevolent shrine|heavenly restriction|prison realm|culling game|night parade|uchiha|sharingan|mangekyo|super saiyan|gaia/i;
  assert.doesNotMatch(text, banned);
});
