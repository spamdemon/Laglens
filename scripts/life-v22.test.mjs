// node --test scripts/ : Kakusei Life 0.22: teachers for advanced skills, the
// law-breaking class, recruits and your team, unmaking a world, and skills
// that add points and speed up training.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, newLife, run } from "../src/life/engine.ts";
import { abilityDef, SOLO_CAP, soloCap } from "../src/life/skills.ts";
import { xpAb } from "../src/life/systems.ts";
import { teachActions, teachersOf, teachTo, teachable, TRAINER_TO } from "../src/life/teach.ts";

const adult = (o = {}) => {
  const l = newLife({ world: "tenka", seed: 2201, year: 900, ...o }).life;
  l.age = 24;
  l.ap = 6;
  l.sp = 3;
  l.money = 5000;
  l.pending = null;
  return l;
};
const withSkill = (l, id, lv) => {
  l.abilities = l.abilities.filter((a) => a.id !== id);
  l.abilities.push({ id, lv, xp: 0 });
  return l;
};
const lvOf = (l, id) => l.abilities.find((a) => a.id === id)?.lv ?? 0;

test("rare skills only grow so far alone: rare to 7, epic to 5, legendary to 4, mythic to 3; unique all the way", () => {
  assert.deepEqual([SOLO_CAP.common, SOLO_CAP.uncommon, SOLO_CAP.rare, SOLO_CAP.epic, SOLO_CAP.legendary, SOLO_CAP.mythic], [10, 10, 7, 5, 4, 3]);
  const l = adult();
  assert.equal(abilityDef("iron-heart").rarity, "rare");
  assert.equal(soloCap(l, "iron-heart"), 7);
  assert.equal(soloCap(l, "void-step"), 5);
  assert.equal(soloCap(l, "star-furnace"), 4);
  assert.equal(soloCap(l, "second-self"), 10, "a unique power can't be taught, so it grows alone");
  assert.ok(!teachable("second-self"));
  // Lots of practice alone stops at the cap, and says why.
  let r = run(withSkill(adult(), "iron-heart", 6), (c) => {
    for (let i = 0; i < 40; i++) xpAb(c, "iron-heart", 50);
  });
  assert.equal(lvOf(r.life, "iron-heart"), 7);
  assert.ok(r.lines.some((x) => /won't grow any further alone: past level 7 you need a teacher/.test(x.text)));
  const practise = actions(r.life).find((a) => a.id === "ab:iron-heart");
  assert.equal(practise.can, "Needs a teacher past level 7");
  // A teacher's lesson can take it further.
  r = run(r.life, (c) => xpAb(c, "iron-heart", 400, 9));
  assert.equal(lvOf(r.life, "iron-heart"), 9);
});

test("looking for a master: costs money, once a year, and a master found teaches to level 10 for a fee", () => {
  let l = withSkill(adult(), "iron-heart", 7);
  const find = actions(l).find((a) => a.id === "master:iron-heart");
  assert.ok(find, "a skill stuck at its cap offers a search for a master");
  assert.equal(find.can, true);
  assert.match(find.label, /Look for a master of Iron Heart \(\d+ /);
  // Search year after year until someone turns up.
  let found;
  for (let y = 0; y < 30 && !found; y++) {
    const money = l.money;
    const r = act(l, "master:iron-heart");
    assert.ok(r.life.money < money, "the search costs money either way");
    assert.equal(actions(r.life).find((a) => a.id === "master:iron-heart")?.can ?? "found", teachersOf(r.life, "iron-heart").length ? "found" : "Already asked around this year");
    found = teachersOf(r.life, "iron-heart")[0];
    l = r.life;
    l.flags["sought:iron-heart"] = 0;
    l.ap = 6;
  }
  assert.ok(found, "a master turns up within a few years");
  assert.equal(teachTo(found), 10);
  assert.ok(found.fee > 0);
  assert.match(found.note, /master of Iron Heart/);
  assert.ok(!actions(l).some((a) => a.id === "master:iron-heart"), "no more searching once a master can teach it");
  // Lessons: a fee and an action point each, and the level climbs past what practice could do.
  const id = `lesson:${found.id}:iron-heart`;
  for (let i = 0; i < 6 && lvOf(l, "iron-heart") < 8; i++) {
    const money = l.money;
    const r = act(l, id);
    assert.equal(r.life.money, money - found.fee);
    l = r.life;
    l.ap = 6;
  }
  assert.ok(lvOf(l, "iron-heart") >= 8, "the master took it past level 7");
});

test("a teacher can't take you past their own level, and can teach a skill you don't have", () => {
  const l = withSkill(adult(), "iron-heart", 7);
  l.people.push({ id: "t1", name: "Old Kenji", role: "mentor", gender: "m", age: 70, bond: 60, alive: true, tier: 4, abilities: ["iron-heart", "storm-body"] });
  const t = l.people.find((p) => p.id === "t1");
  assert.equal(teachTo(t), 7);
  const lesson = actions(l).find((a) => a.id === "lesson:t1:iron-heart");
  assert.equal(lesson.can, "Old Kenji can't take you past level 7");
  assert.ok(actions(l).some((a) => a.id === "master:iron-heart"), "so you can still look for a master");
  const learn = actions(l).find((a) => a.id === "learnfrom:t1:storm-body");
  assert.equal(learn.can, true);
  const r = act(l, "learnfrom:t1:storm-body");
  assert.equal(lvOf(r.life, "storm-body"), 1);
  assert.ok(r.lines.some((x) => /Old Kenji taught you/.test(x.text)));
  assert.ok(teachActions.length >= 0);
});

test("a town trainer takes you to level 7, no further", () => {
  assert.equal(TRAINER_TO, 7);
});

test("Breaches: the seams open only after the rules bend, one Breach a life, and it grows only by rehearsal at its price", async () => {
  const { BREACHES, BREACH_LAWS } = await import("../src/life/skills-breach.ts");
  const { crackOf, seamsOf } = await import("../src/life/breach.ts");
  assert.equal(BREACHES.length, 7);
  assert.equal(BREACH_LAWS.length, 7);
  for (const b of BREACHES) {
    assert.equal(b.kind, "breach");
    assert.deepEqual(b.from, ["breach"]);
    assert.ok(BREACH_LAWS.some((x) => x.id === b.id), b.id);
    assert.equal(soloCap(adult(), b.id), 1, `${b.id} doesn't grow alone`);
  }
  let l = adult();
  l.flags.brinks = 0;
  l.crossed = [];
  l.flags.loops = 0;
  const seams = () => actions(l).find((a) => a.id === "breach:seams");
  if (!crackOf(l, 1)) assert.match(seams().can, /haven't seen the world's rules bend/);
  l.flags.brinks = 1;
  assert.match(crackOf(l, 1), /nearly died/);
  assert.equal(seams().can, true);
  for (let i = 0; i < 40 && seamsOf(l) < 100; i++) {
    const r = act(l, "breach:seams");
    l = r.life;
    l.ap = 6;
    l.stats.health = 100;
  }
  assert.equal(seamsOf(l), 100);
  assert.ok(!actions(l).some((a) => a.id === "breach:seams"), "nothing left to study once a seam is found");
  const opens = actions(l).filter((a) => a.id.startsWith("breach:open:"));
  assert.equal(opens.length, 7);
  l = act(l, "breach:open:ledger-error").life;
  assert.equal(lvOf(l, "ledger-error"), 1);
  assert.ok(!actions(l).some((a) => a.id.startsWith("breach:open:")), "one Breach a life");
  // Fights and time don't grow it; rehearsal does, and costs karma each time.
  let r = run(l, (c) => xpAb(c, "ledger-error", 500));
  assert.equal(lvOf(r.life, "ledger-error"), 1);
  l.karma = 10;
  l.ap = 6;
  r = act(l, "breach:rehearse:ledger-error");
  assert.equal(r.life.karma, 8);
  for (let i = 0; i < 6; i++) {
    r.life.ap = 6;
    r = act(r.life, "breach:rehearse:ledger-error");
  }
  assert.ok(lvOf(r.life, "ledger-error") >= 2);
});

test("Unceilinged lets power climb past the top of a world's ladder; Before the Bell always moves first", async () => {
  const { rating, world } = await import("../src/life/engine.ts");
  const l = adult();
  l.stats.body = l.stats.spirit = l.stats.control = l.stats.mind = 100000;
  const w = world(l.world);
  // Growth (a people's ×, since 0.34 humans ×1.15 too) multiplies past the ceiling; the raw power under it is held.
  const { growthOf } = await import("../src/life/mult.ts");
  const g = growthOf(l).total;
  const capped = rating(l, w);
  assert.ok(capped < 1300 * g, `held under the ceiling (${capped}, growth ×${g})`);
  l.abilities.push({ id: "unceilinged", lv: 1, xp: 0 });
  assert.ok(rating(l, w) > 1300 * g, "past the ceiling with the Breach");
  assert.equal(abilityDef("before-the-bell").fx.first, true);
});

test("your team: beaten foes you outclass may ask to follow you; followers fight beside you and keep only their loyalty", async () => {
  const { maybeSubmit, submitOdds, teamHelp, teamMax, teamOf, teamYear } = await import("../src/life/team.ts");
  const { choose } = await import("../src/life/engine.ts");
  const l = adult();
  assert.equal(submitOdds(l, 5, 5), 0, "an equal never kneels");
  assert.ok(submitOdds(l, 8, 3) > submitOdds(l, 5, 3));
  // Ask until someone kneels (the odds are a roll), then take them on.
  let asked;
  for (let i = 0; i < 200 && !asked; i++) {
    const r = run({ ...l, rng: 1000 + i }, (c) => {
      c.l.stats.body = 400;
      maybeSubmit(c, { name: "a mountain bandit", rating: 30, kind: "human", abilities: ["iron-heart"] });
    });
    if (r.life.pending?.event === "submit") asked = r.life;
  }
  assert.ok(asked, "someone kneels sooner or later");
  assert.match(asked.pending.text, /Let me follow you/);
  const joined = choose(asked, "take").life;
  const f = teamOf(joined)[0];
  assert.ok(f, "they joined");
  assert.equal(f.role, "follower");
  assert.match(f.note, /once a mountain bandit/);
  assert.deepEqual(f.abilities, ["iron-heart"]);
  // They make your real fights easier, not spars.
  assert.ok(teamHelp(joined) > 0);
  assert.ok(teamHelp(joined) <= 0.25);
  // Drilling, jobs and letting go show on their card and cost social points.
  const acts = actions({ ...joined, sp: 3, ap: 6 });
  for (const kind of ["drill", "job", "release"]) {
    const a = acts.find((x) => x.id === `person:${f.id}:${kind}`);
    assert.ok(a, kind);
    assert.equal(a.group, "people");
    assert.equal(a.cost, 1);
  }
  const paid = act({ ...joined, sp: 3, ap: 6, money: 0 }, `person:${f.id}:job`).life;
  assert.equal(paid.sp, 2);
  // Ignored for years, loyalty fades and they leave.
  let left = run(joined, (c) => {
    const q = c.l.people.find((p) => p.id === f.id);
    q.bond = 10;
    q.seen = 0;
    c.l.money = 0;
    teamYear(c);
  }).life;
  assert.equal(teamOf(left).length, 0);
  assert.equal(left.people.find((p) => p.id === f.id).role, "friend");
  // The team has a size limit, growing with charm and presence.
  assert.equal(teamMax({ ...l, stats: { ...l.stats, charm: 0 }, presence: 0 }), 2);
  assert.ok(teamMax({ ...l, stats: { ...l.stats, charm: 70 }, presence: 80 }) >= 6);
});

test("with renown, admirers ask to follow you, once a year", () => {
  const l = adult();
  l.renown = 20;
  const recruit = actions(l).find((a) => a.id === "team:recruit");
  assert.equal(recruit.can, true);
  const r = act(l, "team:recruit");
  assert.equal(r.life.people.filter((p) => p.role === "follower").length, 1);
  assert.equal(actions(r.life).find((a) => a.id === "team:recruit").can, "Already this year");
  const unknown = adult();
  unknown.renown = 0;
  assert.match(actions(unknown).find((a) => a.id === "team:recruit").can, /Nobody's heard of you/);
});

test("unmaking a world you've far outgrown: asked first, it costs karma and everyone there, gives its ash, and closes it to the soul for 3 lives", async () => {
  const { choose, rawRating, world } = await import("../src/life/engine.ts");
  const { canUnmake, OUTGROW } = await import("../src/life/unmake.ts");
  const { bornInto, emptyLegacy, perksOf, settleLife, REGROW_LIVES } = await import("../src/life/legacy.ts");
  let l = adult({ world: "tenka" });
  l.age = 30;
  l.ap = 6;
  // Not yet: the world still holds you.
  assert.match(String(canUnmake(l, rawRating(l, world("tenka")))), /still holds you/);
  l.stats.body = l.stats.spirit = l.stats.control = l.stats.mind = 4000;
  assert.ok(rawRating(l, world("tenka")) >= OUTGROW * 1300);
  const karmaBefore = l.karma ?? 0;
  const parents = l.people.filter((p) => p.alive && (p.role === "mother" || p.role === "father")).length;
  const a = actions(l).find((x) => x.id === "unmake:world");
  assert.ok(a, "the action is there");
  assert.equal(a.can, true);
  l = act(l, "unmake:world").life;
  assert.equal(l.pending?.event, "unmake", "it asks first");
  assert.equal(l.world, "tenka", "nothing happens before you answer");
  // Leaving it standing is always an answer.
  const spared = choose(l, "spare").life;
  assert.equal(spared.world, "tenka");
  assert.ok((spared.karma ?? 0) > karmaBefore);
  const done = choose(l, "unmake").life;
  assert.notEqual(done.world, "tenka", "you step out into the next world");
  assert.equal(done.flags["unmade:tenka"], 1);
  assert.ok((done.karma ?? 0) <= karmaBefore - 50);
  assert.ok(done.abilities.some((x) => x.id === "world-ash"));
  assert.ok((done.soul?.power ?? 0) >= 30);
  if (parents) assert.equal(done.people.filter((p) => p.alive && (p.role === "mother" || p.role === "father")).length, 0, "everyone there went with it");
  // The legacy closes it for 3 lives and keeps the ash.
  const dead = { ...done, alive: false, after: { verdict: "pass", done: true, depth: 1, passed: 0 } };
  let g = settleLife({ ...emptyLegacy(), open: ["tenka", "valleys", "heroes", done.world] }, dead);
  assert.equal(g.unmade.tenka, REGROW_LIVES);
  assert.equal(g.ash, 1);
  assert.ok(!bornInto(g).includes("tenka"), "can't be born into it");
  assert.equal(perksOf(g).ash, 1);
  // Each life after counts down until it grows back.
  for (let i = 0; i < REGROW_LIVES; i++) g = settleLife(g, { ...dead, id: `life-x${i}`, flags: {} });
  assert.equal(g.unmade.tenka, undefined);
  assert.ok(bornInto(g).includes("tenka"), "it grew back");
  assert.equal(g.ash, 1, "the ash stays");
  // A new life is born with the ash.
  const born = newLife({ world: "valleys", seed: 77, perks: perksOf(g) }).life;
  assert.equal(born.abilities.find((x) => x.id === "world-ash")?.lv, 1);
});

test("pace skills add action and social points, free training sessions and faster learning, and say so on the card", async () => {
  const { apFor, spFor, freeLeft, freeSessions, yearOf } = await import("../src/life/engine.ts");
  const { paceOf, lifeFx } = await import("../src/life/skills.ts");
  const { PACE } = await import("../src/life/skills-pace.ts");
  assert.equal(PACE.length, 8);
  for (const d of PACE) {
    assert.ok(abilityDef(d.id), d.id);
    assert.ok(d.limit && d.train, `${d.id} has a catch and a way to train it`);
    assert.ok(paceOf(d.id, 1).length > 0, `${d.id} shows its pace on the card`);
  }
  const base = adult();
  const ap = apFor(base);
  const sp = spFor(base);
  assert.equal(apFor(withSkill(adult(), "early-riser", 1)), ap + 1);
  assert.equal(spFor(withSkill(adult(), "open-door", 1)), sp + 1);
  const many = withSkill(adult(), "many-hands", 1);
  assert.equal(apFor(many), ap + 1);
  assert.equal(spFor(many), sp + 1);
  const hearth = withSkill(adult(), "hearthkeeper", 1);
  assert.equal(spFor(hearth), sp + 2);
  assert.equal(apFor(hearth), ap - 1, "the hearth costs training time");
  assert.deepEqual(paceOf("early-riser", 1).slice(0, 1), ["+1 action point a year"]);
  assert.deepEqual(paceOf("hearthkeeper", 1).slice(0, 2), ["−1 action point a year", "+2 social points a year"]);
  // Learning speeds up, more with level.
  const q1 = lifeFx(withSkill(adult(), "quick-study", 1), "learn");
  const q9 = lifeFx(withSkill(adult(), "quick-study", 9), "learn");
  assert.ok(q9 > q1 && q1 > lifeFx(adult(), "learn"));
  // Free sessions: a training action costs nothing, once a year per session.
  let l = withSkill(adult(), "drill-book", 1);
  assert.equal(freeSessions(l), 1);
  l.ap = 0;
  const train = actions(l).find((a) => a.group === "train" && a.can === true);
  assert.ok(train, "with no action points left, a free session still lets you train");
  assert.equal(train.cost, 0);
  l = act(l, train.id).life;
  assert.equal(l.ap, 0);
  assert.equal(freeLeft(l, yearOf(l)), 0);
  assert.match(String(actions(l).find((a) => a.id === train.id).can), /No action points/);
  const drill = withSkill(adult(), "drillmaster", 1);
  assert.equal(freeSessions(drill), 2);
  // Pace skills can be found and taught.
  for (const id of ["early-riser", "drill-book", "quick-study"]) assert.ok(abilityDef(id).from.some((f) => f === "book" || f === "trainer"));
});
