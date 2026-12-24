// node --test scripts/ : Kakusei Life 0.20: karma and judgment, the legacy and
// its stall, the time loop, passing skills down, the Plain World and custom
// starts, race-only skills, what-if timelines and the gods.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { act, actions, afterBoon, afterTrial, ageUp, canPass, choose, continueAs, giftSlots, judge, loopBack, newLife, passDown, reincarnate, WORLDS } from "../src/life/engine.ts";
import { abilityDef, raceOk } from "../src/life/skills.ts";
import { GODS, GOD_SKILLS, PANTHEONS, RACE_SKILLS } from "../src/life/skills-divine.ts";
import { afterBirth, AFTERLIVES, buy, emptyLegacy, fixLegacy, judgeOf, MAP_NODES, opened, perksOf, PERKS, pointsFor, priceOf, ROADS, settleLife } from "../src/life/legacy.ts";
import { ALL_BRANCHES, TURNING_POINTS, rollBranch } from "../src/life/whatif.ts";
import { CUSTOM_POINTS, customCost, customPicks, gateGifts, PLAIN_ENDS, PLAIN_LIVES } from "../src/life/starts.ts";

const born = (o = {}) => newLife({ world: "tenka", seed: 4242, year: 900, ...o }).life;
const dead = (l, karma = 0) => ({ ...structuredClone(l), alive: false, cause: "a test", karma });
/** Ages a life, answering any question with its first choice. */
function live(l, years) {
  for (let i = 0; i < years && l.alive; i++) {
    l = ageUp(l).life;
    if (l.pending) l = choose(l, l.pending.options[0].id).life;
  }
  return l;
}

test("the judge weighs karma, this life's and the soul's", () => {
  const l = born();
  assert.equal(judgeOf(dead(l, 40), 0).verdict, "rise");
  assert.equal(judgeOf(dead(l, -40), 0).verdict, "fall");
  assert.equal(judgeOf(dead(l, 0), 0).verdict, "return");
  // A heavy soul tips a middling life.
  assert.equal(judgeOf(dead(l, 10), 60).verdict, "rise");
  // The living aren't judged.
  assert.equal(judge(l, 0), l);
  // Every world has its own judge and afterlife.
  for (const w of WORLDS) for (const k of ["judge", "rise", "fall", "back"]) assert.ok(AFTERLIVES[w.id][k], `${w.id} ${k}`);
});

test("a fall means three trials; passing two forges the soul, and then it's done", () => {
  let l = judge(dead(born(), -60), 0);
  assert.equal(l.after.verdict, "fall");
  for (let i = 0; i < 3; i++) l = afterTrial(l, "endure");
  assert.ok(l.after.done);
  assert.equal(afterTrial(l, "endure"), l, "no more trials once done");
  assert.equal(l.abilities.some((a) => a.id === "hell-forged"), l.after.passed >= 2);
});

test("a rise lets you choose one boon, once", () => {
  let l = judge(dead(born(), 60), 0);
  assert.equal(l.after.verdict, "rise");
  l = afterBoon(l, "double");
  assert.ok(l.after.done);
  assert.equal(afterBoon(l, "light"), l);
});

test("a judged life is counted into the legacy once, with its points and its worlds", () => {
  let l = judge(dead(born(), 0), 0);
  assert.ok(l.after.done, "a return is done at once");
  const g0 = emptyLegacy();
  const g1 = settleLife(g0, l);
  assert.equal(g1.points, pointsFor(l));
  assert.ok(g1.points > 0);
  assert.equal(g1.lives, 1);
  assert.ok(g1.open.includes("tenka"));
  assert.equal(g1.verdicts.at(-1).verdict, "return");
  assert.equal(settleLife(g1, l), g1, "settled only once");
  // An unjudged life isn't counted.
  assert.equal(settleLife(g0, dead(born())), g0);
});

test("the legacy file is checked and repaired", () => {
  const known = WORLDS.map((w) => w.id);
  const g = fixLegacy({ v: 1, open: ["tenka", "nowhere"], points: -5, loops: 99, karma: 500, bought: { compass: 1, fake: 3 } }, known);
  assert.deepEqual(g.open, ["tenka"]);
  assert.equal(g.points, 0);
  assert.ok(g.loops <= 3);
  assert.ok(g.karma <= 100);
  assert.deepEqual(fixLegacy(null, known), emptyLegacy());
});

test("the stall: prices, tiers, what you can't afford, and what a birth uses up", () => {
  let g = { ...emptyLegacy(), points: 200 };
  assert.equal(typeof buy({ ...g, points: 1 }, "compass"), "string");
  g = buy(g, "compass");
  assert.equal(g.points, 200 - PERKS.find((p) => p.id === "compass").cost[0]);
  assert.equal(typeof priceOf(g, "compass"), "string", "the compass is bought once");
  const v1 = priceOf(g, "vessel");
  g = buy(g, "vessel");
  assert.ok(priceOf(g, "vessel") > v1, "each vessel tier costs more");
  for (let i = 0; i < 3; i++) g = buy(g, "loop");
  assert.equal(g.loops, 3);
  assert.equal(typeof buy(g, "loop"), "string", "three charges at most");
  assert.equal(perksOf(g).vessel, 1);
  // A boon and an heirloom go with one birth.
  const once = afterBirth({ ...g, boon: "choose", heirloom: { id: "x", name: "x", slot: "weapon", power: 3 } });
  assert.equal(once.boon, undefined);
  assert.equal(once.heirloom, undefined);
});

test("roads on the map open worlds by deeds, and every road joins two real places", () => {
  const ids = new Set(MAP_NODES.map((n) => n.id));
  for (const w of WORLDS) assert.ok(ids.has(w.id), w.id);
  for (const r of ROADS) assert.ok(ids.has(r.a) && ids.has(r.b), JSON.stringify(r));
  const l = born();
  assert.deepEqual(opened(l, []), ["tenka"], "the world you live in opens");
  assert.deepEqual(opened(l, ["tenka"]), [], "nothing more without a deed");
});

test("the time loop wakes you at an earlier age, remembering, with a new id and déjà vu", () => {
  let l = live(born(), 30);
  assert.ok(l.anchors.length > 0, "ages along the way are kept");
  const age = l.anchors[0].age;
  const d = dead(l);
  const r = loopBack(d, age);
  assert.ok(r);
  assert.ok(r.life.alive);
  assert.equal(r.life.age, age);
  assert.match(r.life.id, /~1$/);
  assert.ok(r.life.abilities.some((a) => a.id === "deja-vu"));
  assert.equal(loopBack(d, 999), null, "only ages that were kept");
  // A snapshot from another life is refused.
  assert.equal(loopBack({ ...d, id: "someone-else" }, age), null);
});

test("passing skills to a child: slots, what can't be taught, and the child gets them at half level", () => {
  let l = born();
  l.abilities.push({ id: "field-medic", lv: 6, xp: 0 }, { id: "green-thumb", lv: 4, xp: 0 });
  l.people.push({ id: "kid1", name: "Hana", role: "child", age: 12, alive: true, bond: 80, gender: "f", potential: 1 });
  assert.equal(giftSlots(l), 1);
  l = passDown(l, "kid1", "field-medic");
  assert.deepEqual(l.people.find((p) => p.id === "kid1").gifts, ["field-medic"]);
  assert.match(String(canPass(l, "kid1", "green-thumb")), /can take 1/);
  const spark = l.abilities.find((a) => abilityDef(a.id)?.kind === "race");
  if (spark) assert.equal(canPass(l, "kid1", spark.id), "That can't be taught");
  // Un-choosing works.
  assert.deepEqual(passDown(l, "kid1", "field-medic").people.find((p) => p.id === "kid1").gifts, []);
  const r = continueAs(dead(l), "kid1");
  assert.ok(r);
  assert.equal(r.life.abilities.find((a) => a.id === "field-medic")?.lv, 3);
});

test("the Plain World start: who you were, how it ended, the gate's gift", () => {
  assert.ok(PLAIN_LIVES.length >= 8 && PLAIN_ENDS.length >= 6);
  const gifts = gateGifts(7);
  assert.equal(gifts.length, 3);
  assert.deepEqual(gateGifts(7), gifts, "the same gate for the same seed");
  for (const id of gifts) assert.ok(["epic", "legendary"].includes(abilityDef(id).rarity), id);
  const l = newLife({ world: "lantern", seed: 9, start: "isekai", isekai: { was: "boxer", end: "saved", gift: gifts[0], gate: 7 } }).life;
  assert.equal(l.start, "isekai");
  assert.ok(l.abilities.some((a) => a.id === "otherworld-memory"));
  assert.ok(l.abilities.some((a) => a.id === gifts[0]));
  assert.equal(l.karma, PLAIN_ENDS.find((e) => e.id === "saved").karma);
});

test("a custom start keeps to the points, and can be a hybrid", () => {
  const pool = ["green-thumb", "field-medic", "flame-touch", "soft-step", "iron-heart", "storm-body", "living-library"].filter((id) => abilityDef(id));
  const picks = customPicks("grimoire", "human", pool);
  assert.ok(picks.reduce((n, id) => n + customCost(id), 0) <= CUSTOM_POINTS);
  const w = WORLDS.find((x) => x.id === "grimoire");
  const other = WORLDS.find((x) => x.id === "valleys").races[0].id;
  const l = newLife({ world: "grimoire", seed: 3, start: "custom", race: `${w.races[0].id}+valleys:${other}`, picks }).life;
  assert.equal(l.start, "custom");
  assert.ok(l.race.includes("+"), l.race);
  for (const id of picks) assert.ok(l.abilities.some((a) => a.id === id), id);
});

test("race-only skills: only their people can learn them", () => {
  assert.ok(RACE_SKILLS.length >= 12);
  for (const d of RACE_SKILLS) assert.ok(d.races.length > 0, d.id);
  const mirage = abilityDef("heat-mirage");
  assert.ok(raceOk({ world: "sands", race: "dune" }, mirage));
  assert.ok(!raceOk({ world: "tenka", race: "human" }, mirage));
  assert.ok(raceOk({ world: "tenka", race: "human+sands:dune" }, mirage), "a half-dune hybrid can");
  const grit = abilityDef("stubborn-grit");
  assert.ok(raceOk({ world: "heroes", race: "human" }, grit), "humans of any world");
});

test("what-if timelines: every world has turning points, a branch is seeded, and the mainline has none", () => {
  assert.ok(ALL_BRANCHES >= 1500, `${ALL_BRANCHES} branches`);
  for (const w of WORLDS) assert.ok(TURNING_POINTS[w.id].length >= 5, w.id);
  let n = 0;
  const rand = () => ((n = (n * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  n = 1;
  const a = rollBranch("tenka", 900, rand);
  n = 1;
  assert.deepEqual(rollBranch("tenka", 900, rand), a);
  const l = born();
  assert.ok(Array.isArray(l.branch));
  const kid = born();
  kid.people.push({ id: "k", name: "K", role: "child", age: 10, alive: true, bond: 80, gender: "m", potential: 1 });
  assert.deepEqual(continueAs(dead(kid), "k").life.branch, kid.branch, "a child lives in its parent's timeline");
});

test("the gods: three pantheons of the old myths, each god with a blessing and a grimoire", () => {
  assert.equal(GODS.length, 18);
  assert.deepEqual(Object.keys(PANTHEONS).sort(), ["egyptian", "greek", "norse"]);
  for (const g of GODS) {
    assert.ok(abilityDef(`b-${g.id}`)?.kind === "blessing", g.id);
    assert.ok(abilityDef(g.grimoire)?.kind === "grimoire", g.id);
    assert.ok(abilityDef(g.grimoire).soul, `${g.id}'s grimoire stays with the soul`);
  }
  assert.ok(GOD_SKILLS.some((d) => d.id === "own-grimoire"));
  // Writing your own grimoire needs a god's death or the First Binder's.
  const l = born({ year: 900 });
  const own = actions(l).find((a) => a.id === "god:own");
  assert.ok(!own || own.can !== true);
});

test("reincarnating carries karma's weight but not the old life", () => {
  const l = judge(dead(born(), 30), 0);
  const r = reincarnate(afterBoon(l, "light"), "valleys", 77, { perks: { gifted: 1 } });
  assert.equal(r.life.world, "valleys");
  assert.equal(r.life.age, 0);
  assert.ok(r.life.alive);
});

test("teenagers date other teenagers of 16 or 17, adults date adults, and both must be 18 to marry", () => {
  for (let seed = 1; seed < 40; seed++) {
    let l = born({ seed });
    l.age = 16;
    l.flags.stage = 1;
    l.stats.charm = 100;
    l.ap = 4;
    const r = act(l, "date").life;
    const p = r.people.find((x) => x.role === "partner");
    if (p) assert.ok(p.age >= 16 && p.age <= 17, `partner aged ${p.age} for a 16-year-old`);
    l = born({ seed });
    l.age = 30;
    l.stats.charm = 100;
    l.ap = 4;
    const q = act(l, "date").life.people.find((x) => x.role === "partner");
    if (q) assert.ok(q.age >= 18, `partner aged ${q.age} for an adult`);
  }
  const l = born();
  l.age = 19;
  l.ap = 4;
  l.people.push({ id: "pp", name: "Ren", role: "partner", age: 17, alive: true, bond: 90, gender: "m", potential: 1 });
  assert.equal(actions(l).find((a) => a.id === "person:pp:propose")?.can, "Ren isn't 18 yet");
});

test("no names from other series: Kakusei's worlds are its own", () => {
  const banned = [
    /magicule/i, /chakra/i, /saiyan/i, /shenron/i, /dragon ?balls?/i, /solo leveling/i, /tensura/i, /\bgojo\b/i, /naruto/i, /kurama/i, /\bgoku\b/i,
    /baryon/i, /hyperbolic time/i, /\bmerlin\b/i, /uchiha/i, /sharingan/i, /mangeky/i, /rasengan/i, /kamehameha/i, /hokage/i, /bankai/i, /zanpakut/i,
    /\bhaki\b/i, /devil fruit/i, /domain expansion/i, /\bsukuna\b/i, /hashira/i, /nichirin/i, /clover kingdom/i, /wizard king/i, /five-leaf/i, /\bnen\b/i,
  ];
  const dir = new URL("../src/life/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
    const text = readFileSync(new URL(f, dir), "utf8");
    for (const b of banned) assert.ok(!b.test(text), `${f} mentions ${b}`);
  }
});
