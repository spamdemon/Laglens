// node --test scripts/ : Kakusei Life 0.26: power grows by multiplying (people,
// breakthroughs, surges, forms, arts), talent / inborn art / soul affinity
// spins, each world's own time, story, trades and arts, rivals and sensing,
// and never more than 30 points a year.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, ageUp, apFor, choose, freeSessions, lifespan, newLife, rating, spFor, world } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { abilityDef, ABILITIES } from "../src/life/skills.ts";
import { codex } from "../src/life/codex.ts";
import { settle, spinAll, spinSlot, SLOTS } from "../src/life/spin.ts";
import { autoplay } from "../src/life/demo.ts";
import { artMult, BREAK_MULT, breakNeed, capPoints, growthOf, POINT_CAP, times } from "../src/life/mult.ts";
import { ART_TRIES, artsOf, WORLD_ARTS } from "../src/life/arts.ts";
import { RIVAL_TRAITS, senseRadius, townRadius } from "../src/life/rivals.ts";
import { flowSpan, SCENARIO_EVENTS, SCENARIOS, TIME_FLOW, WORLD_JOBS } from "../src/life/worldways.ts";
import { jobsIn } from "../src/life/jobs.ts";

const grown = (worldId = "tenka", seed = 2601) => {
  const l = newLife({ world: worldId, seed, year: 500, origin: "village" }).life;
  l.age = 20;
  l.ap = apFor(l);
  l.pending = null;
  return l;
};

test("points a year never pass 30, however many skills add to them", () => {
  assert.equal(POINT_CAP, 30);
  assert.equal(capPoints(55), 30);
  assert.equal(capPoints(7), 7);
  const l = grown();
  const adds = (key) => ABILITIES.find((d) => (d.lx?.[key] ?? 0) > 0);
  for (const key of ["ap", "social", "drill"]) {
    const d = adds(key);
    assert.ok(d, `some skill adds ${key}`);
    for (let i = 0; i < 40; i++) l.abilities.push({ id: d.id, lv: 1, xp: 0 });
  }
  assert.equal(apFor(l), 30);
  assert.equal(spFor(l), 30);
  assert.equal(freeSessions(l), 30);
});

test("power grows by ×: breakthroughs, surges and arts multiply, and the sheet's numbers add up", () => {
  const l = grown();
  const g0 = growthOf(l);
  assert.equal(g0.total, g0.people * g0.breaks * g0.surges * g0.forms * g0.skills * g0.battle);
  const r0 = rating(l, world("tenka"));
  l.flags.breaks = 3;
  const g3 = growthOf(l);
  assert.ok(Math.abs(g3.breaks - BREAK_MULT.tenka ** 3) < 1e-9);
  assert.ok(rating(l, world("tenka")) > r0 * 1.5, "three breakthroughs lift power by ×1.2³");
  // An art's × grows with its level: half of it at 1, all of it at 10.
  assert.equal(artMult(2, 1), 1.5);
  assert.equal(artMult(2, 10), 2);
  assert.equal(times(2.3456), "×2.35");
  assert.equal(times(12.34), "×12.3");
  assert.equal(times(1234), "×1,234");
  assert.ok(breakNeed(1) > breakNeed(0));
});

test("training at the peak still pays: it fills the bar until a breakthrough", () => {
  let l = grown("tenka", 77);
  for (const k of ["body", "spirit", "control", "mind"]) l.stats[k] = 100;
  let broke = false;
  for (let y = 0; y < 8 && !broke; y++) {
    for (let i = 0; i < 6; i++) {
      const id = ["train-body", "train-energy", "train-control"][i % 3];
      if (actions(l).some((a) => a.id === id && a.can === true)) l = act(l, id).life;
    }
    broke = (l.flags.breaks ?? 0) > 0;
    l = ageUp(l).life;
    l.pending = null;
  }
  assert.ok(broke, "a breakthrough came from training at the peak");
  assert.ok(l.log.some((x) => x.text.startsWith("Breakthrough:")));
  assert.ok(growthOf(l).total > growthOf(grown("tenka", 77)).total);
});

test("talent multiplies what training gives", () => {
  const gain = (talent) => {
    const l = grown("valleys", 31);
    l.stats.body = 20;
    if (talent !== 100) l.flags.talent = talent;
    const before = l.stats.body;
    return act(l, "train-body").life.stats.body - before;
  };
  assert.ok(gain(200) > gain(100) * 1.5, "Rare talent trains about twice as fast");
  assert.ok(gain(80) < gain(100));
});

test("nine slots to spin; the new ones land in the life, and the old ones didn't move", () => {
  assert.equal(SLOTS.length, 9);
  const a = spinAll("tenka", 99);
  const b = spinSlot("tenka", a, "talent", 5);
  for (const k of ["year", "origin", "race", "family", "gift", "art", "soul"]) assert.deepEqual(b[k], a[k], `${k} stays`);
  assert.deepEqual(b.elements, a.elements);
  // Settle keeps the slots honest: another world's art is dropped, talent and soul are clamped.
  const odd = settle("tenka", { ...a, art: "art-sands-glass", talent: 999, soul: 500 });
  assert.equal(odd.art, "");
  assert.equal(odd.talent, 300);
  assert.equal(odd.soul, 72);
  const sp = { ...spinAll("capital", 1), talent: 150, art: "art-capital-sight", soul: 70 };
  const l = newLife({ world: "capital", seed: 1, spun: sp }).life;
  assert.equal(l.flags.talent, 150);
  assert.equal(l.soulAff, 70);
  assert.ok(l.abilities.some((x) => x.id === "art-capital-sight"));
});

test("each world has three arts of its own, a story in three parts, two trades and its own time", () => {
  assert.equal(WORLD_ARTS.length, WORLDS.length * 3);
  for (const w of WORLDS) {
    const arts = artsOf(w.id);
    assert.equal(arts.length, 3, w.id);
    assert.ok(arts.some((a) => (a.mult ?? 1) > 1), `${w.id} has an art that multiplies power`);
    assert.ok(arts.some((a) => (a.lx?.sense ?? 0) > 0), `${w.id} has a sensing art`);
    for (const a of arts) assert.deepEqual(abilityDef(a.id).worlds, [w.id]);
    const stories = SCENARIOS.filter((s) => s.world === w.id);
    assert.equal(stories.length, 1, w.id);
    assert.equal(stories[0].parts.length, 3);
    const jobs = jobsIn(w.id).filter((j) => j.worlds);
    assert.equal(jobs.length, 2, `${w.id} has two trades of its own`);
    assert.ok(TIME_FLOW[w.id].rate > 0);
  }
  assert.equal(WORLD_JOBS.length, WORLDS.length * 2);
  assert.ok(!jobsIn("tenka").some((j) => j.id === "w-sands-caravan"), "a world's trade stays in its world");
  assert.ok(SCENARIO_EVENTS.every((e) => e.weight === 0), "stories come in order, never as random events");
  // Time: the Pale Shore wears a life half as fast.
  assert.equal(flowSpan("shore", 80), 160);
  const shore = newLife({ world: "shore", seed: 5, year: 400, origin: "living" }).life;
  shore.race = "living";
  assert.ok(lifespan(shore, world("shore")) >= 120);
});

test("a master of a world's art takes you on by the fourth try", () => {
  let l = grown("tenka", 404);
  l.money = 5000;
  const id = "art:art-tenka-sight";
  for (let i = 0; i < ART_TRIES && !l.abilities.some((x) => x.id === "art-tenka-sight"); i++) {
    if (l.ap < 2) {
      l = ageUp(l).life;
      l.pending = null;
    }
    assert.equal(actions(l).find((a) => a.id === id)?.can, true);
    l = act(l, id).life;
  }
  assert.ok(l.abilities.some((x) => x.id === "art-tenka-sight"));
  assert.ok(!actions(l).some((a) => a.id === id), "once learned it isn't offered again");
});

test("the Capital's story teaches Malice turned back, and the arts after it", () => {
  let l = newLife({ world: "capital", seed: 26, year: 900, origin: "village" }).life;
  l.age = 16;
  l.flags["sc:shrine-box"] = 2;
  l.flags["sc:shrine-box:at"] = 13;
  const ev = SCENARIO_EVENTS.find((e) => e.id.endsWith(":shrine-box:2"));
  assert.ok(ev, "the third part exists");
  l.pending = { event: ev.id, text: ev.text(), options: ev.choices.map((c) => ({ id: c.id, label: c.label })) };
  l = choose(l, "learn").life;
  assert.ok(l.techs.some((t) => t.id === "turned"));
  assert.equal(l.flags["sc:shrine-box"], 3);
  const reversed = world("capital").techs.find((t) => t.id === "reversed");
  assert.deepEqual(reversed.needs.techs, ["turned"]);
});

test("rivals come from fixed omens, keep pace, and sensing reaches further with mastery", () => {
  const run = () => autoplay(newLife({ world: "tenka", seed: 2626, year: 700 }), 30, 3).life;
  const a = run();
  const b = run();
  const rivals = (l) => l.people.filter((p) => p.role === "rival" && p.power !== undefined);
  assert.deepEqual(rivals(a), rivals(b), "the same life meets the same rivals");
  for (const p of rivals(a)) {
    assert.ok(RIVAL_TRAITS.some((t) => t.id === p.trait));
    const mine = rating(a, world("tenka"));
    assert.ok(p.power < Math.max(60, mine) * 4, "a rival is never far ahead for long");
  }
  const l = grown();
  const before = senseRadius(l);
  l.will.sense = 60;
  l.will.awake = [...l.will.awake, "sense"];
  assert.ok(senseRadius(l) > before + 500, "an awakened sensing Will reaches far");
  assert.ok(townRadius(l) >= 300);
});

test("Aoi is still the same sample life, and the Codex explains 0.26", () => {
  const aoi = autoplay(newLife({ world: "tenka", seed: 20261222, year: 962, gender: "f", name: "Aoi" }), 17, 5).life;
  assert.equal(aoi.origin, "village");
  const c = codex();
  for (const id of ["growth:times", "growth:talent", "growth:breaks", "growth:arts", "growth:cap", "ways:rivals", "ways:sense", "new:0.26", "faq:stuck"]) assert.ok(c.some((e) => e.id === id), id);
  for (const w of WORLDS) assert.ok(c.some((e) => e.id === `ways:${w.id}`), w.id);
  assert.equal(c.filter((e) => e.sub === "Newest").length, 1);
  // 0.27 is the newest now (its own test checks that page).
  assert.ok(c.some((e) => e.id === "new:0.26"));
  const ids = new Set(c.map((e) => e.id));
  for (const e of c) for (const r of e.related ?? []) assert.ok(ids.has(r), `${e.id} links to ${r}`);
});
