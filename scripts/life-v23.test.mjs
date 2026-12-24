// node --test scripts/ : Kakusei Life 0.23: spinning for a start (and god
// mode for admins), element affinities, notices, ambitions with feats and the
// collection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, ageUp, newLife, originsFor, run, world } from "../src/life/engine.ts";
import { FREE_SPINS, giftPool, settle, spinAll, spinSlot, spinsFor, SLOTS } from "../src/life/spin.ts";
import { CUSTOM_POINTS, customCost, customPicks, customPool, GOD_PICKS, godPicks } from "../src/life/starts.ts";
import { raceExists } from "../src/life/races.ts";
import { abilityDef } from "../src/life/skills.ts";
import { upgrade, xpAb } from "../src/life/systems.ts";
import { buy, emptyLegacy, fixLegacy, lifePoints } from "../src/life/legacy.ts";
import { ELEM_MAX, ELEMENTS, elemDealt, elementOfAbility, elemGain, elemLearn, gradeOf, isOpen, nextGrade, OPEN_AT, rollElements } from "../src/life/elements.ts";
import { NOTICES_KEPT, noticeOf, partText } from "../src/life/notices.ts";
import { AMBITION_SWITCH, AMBITIONS, collection, COLLECTABLE, FEAT_POINTS, featsOf } from "../src/life/ambitions.ts";
import { newFeats, settleSoulBook } from "../src/life/soulbook.ts";

const adult = (o = {}) => {
  const l = newLife({ world: "tenka", seed: 2301, year: 900, ...o }).life;
  l.age = 24;
  l.ap = 6;
  l.sp = 3;
  l.pending = null;
  return l;
};

// ------------------------------------------------------------------ the spin

test("a spin settles every slot: a year, a family the year allows, a real people, a family name, a gift and twelve elements", () => {
  // Since 0.26 three more follow the first six, in this order: talent, an inborn art and soul affinity.
  assert.deepEqual(SLOTS.map((s) => s.id), ["year", "origin", "race", "family", "gift", "elements", "talent", "art", "soul"]);
  for (const w of ["valleys", "tenka", "grimoire", "lantern", "heroes"]) {
    for (let seed = 1; seed < 25; seed++) {
      const s = spinAll(w, seed);
      assert.deepEqual(spinAll(w, seed), s, "the same seed spins the same");
      assert.ok(s.year >= 0 && s.year <= 1000);
      assert.ok(originsFor(world(w), s.year).some((o) => o.id === s.origin), `${w} ${s.origin} in ${s.year}`);
      assert.ok(raceExists(w, s.race), `${w} ${s.race}`);
      assert.ok(s.family.trim().length > 0);
      assert.ok(s.gift === "" || giftPool(w).some((d) => d.id === s.gift));
      assert.equal(Object.keys(s.elements).length, ELEMENTS.length);
    }
  }
  // With the Era Compass the year is the soul's choice.
  assert.equal(spinAll("valleys", 5, 777).year, 777);
});

test("spinning one slot again changes only that slot (and what depends on it)", () => {
  const s = spinAll("valleys", 42);
  for (const slot of ["family", "gift", "elements"]) {
    let changed = false;
    for (let seed = 1; seed < 30 && !changed; seed++) {
      const t = spinSlot("valleys", s, slot, seed);
      for (const k of ["year", "origin", "race"]) assert.deepEqual(t[k], s[k], `${slot} leaves ${k} alone`);
      changed = JSON.stringify(t) !== JSON.stringify(s);
    }
    assert.ok(changed, `${slot} can change`);
  }
  // A year that rules out the family moves the family to one it allows.
  for (let seed = 1; seed < 40; seed++) {
    const t = spinSlot("valleys", s, "year", seed);
    assert.ok(originsFor(world("valleys"), t.year).some((o) => o.id === t.origin));
  }
  // A broken spin is put right.
  const fixed = settle("valleys", { ...s, race: "nobody", gift: "no-such-skill" });
  assert.ok(raceExists("valleys", fixed.race));
  assert.equal(fixed.gift, "");
});

test("a spun birth is exactly what the spin showed, with no extra gift by chance", () => {
  for (let seed = 1; seed < 12; seed++) {
    const s = spinAll("tenka", seed);
    const l = newLife({ world: "tenka", seed: 900 + seed, spun: s, gender: "f" }).life;
    assert.equal(l.birthYear, s.year);
    assert.equal(l.origin, s.origin);
    const fixedRace = world("tenka").origins.find((o) => o.id === s.origin)?.race;
    assert.equal(l.race, fixedRace ?? s.race);
    assert.equal(l.family, s.family);
    assert.deepEqual(l.elem, s.elements);
    assert.equal(l.flags.spun, 1);
    if (s.gift) assert.ok(l.abilities.some((a) => a.id === s.gift), `${seed}: has ${s.gift}`);
    const chance = l.abilities.filter((a) => abilityDef(a.id)?.from.includes("birth") && abilityDef(a.id)?.kind !== "race" && a.id !== s.gift);
    for (const a of chance) assert.ok(!giftPool("tenka").some((d) => d.id === a.id) || abilityDef(a.id).from.includes("family"), `${seed}: ${a.id} came from somewhere else`);
  }
});

test("re-spins: three free with every birth, one more per Turning Thread (bought with earned points, never money)", () => {
  assert.equal(FREE_SPINS, 3);
  assert.equal(spinsFor({}), 3);
  let g = { ...emptyLegacy(), points: 200 };
  for (let i = 0; i < 3; i++) g = buy(g, "turning");
  assert.equal(spinsFor(g.bought), 6);
  assert.equal(buy(g, "turning"), "Bought");
  assert.equal(fixLegacy(g, ["valleys"]).bought.turning, 3);
});

test("god mode (admin only, in the app): any abilities from the pool with no points, up to twelve", () => {
  const pool = customPool("grimoire", "human").map((d) => d.id);
  const many = pool.slice(0, 20);
  assert.ok(customPicks("grimoire", "human", many).reduce((n, id) => n + customCost(id), 0) <= CUSTOM_POINTS);
  const god = godPicks("grimoire", "human", [...many, "calamity-core", "made-up"]);
  assert.equal(god.length, Math.min(GOD_PICKS, many.length));
  assert.ok(!god.includes("calamity-core") && !god.includes("made-up"));
  const s = spinAll("grimoire", 3);
  const l = newLife({ world: "grimoire", seed: 3, start: "custom", picks: god, god: true, spun: { ...s, family: "Owner" } }).life;
  for (const id of god) assert.ok(l.abilities.some((a) => a.id === id), id);
  assert.equal(l.family, "Owner");
  assert.equal(l.flags.god, 1);
  assert.ok(l.log.some((x) => x.text.includes("in god mode")));
});

// ------------------------------------------------------------------ elements

test("element affinities: twelve, fixed by the seed, a leading one, graded from Dormant to Sovereign", () => {
  assert.equal(ELEMENTS.length, 12);
  assert.equal(new Set(ELEMENTS.map((e) => e.jp)).size, 12);
  for (let seed = 1; seed < 200; seed++) {
    const a = rollElements(seed);
    assert.deepEqual(rollElements(seed), a);
    const v = Object.values(a);
    assert.ok(v.every((n) => n >= 0 && n <= ELEM_MAX));
    assert.ok(Math.max(...v) >= 45, `seed ${seed} has a leading element`);
  }
  assert.equal(gradeOf(0).name, "Dormant");
  assert.equal(gradeOf(59).name, "Faint");
  assert.equal(gradeOf(OPEN_AT).name, "Awake");
  assert.equal(gradeOf(600).name, "Sovereign");
  assert.deepEqual(nextGrade(100), { grade: { at: 120, name: "Keen", jp: "鋭" }, need: 20 });
  assert.equal(nextGrade(600), null);
  // Every life has them, and an old save gets the same ones every time.
  const l = newLife({ world: "valleys", seed: 7 }).life;
  assert.equal(Object.keys(l.elem).length, 12);
  const old = structuredClone(l);
  delete old.elem;
  assert.deepEqual(upgrade(structuredClone(old)).elem, upgrade(structuredClone(old)).elem);
});

test("an open element trains; a locked one can be tried once a year from age 10; strong elements speed their skills and hit harder", () => {
  const l = adult();
  l.elem = Object.fromEntries(ELEMENTS.map((e) => [e.id, 10]));
  l.elem.fire = 130;
  l.stats.mind = 50;
  l.stats.spirit = 40;
  assert.ok(isOpen(l, "fire") && !isOpen(l, "water"));
  const ids = actions(l).map((a) => a.id);
  assert.ok(ids.includes("elem:train:fire") && !ids.includes("elem:open:fire"));
  assert.ok(ids.includes("elem:open:water") && !ids.includes("elem:train:water"));
  const trained = act(l, "elem:train:fire").life;
  assert.equal(trained.elem.fire, 130 + elemGain(130, 50, 40));
  assert.ok(elemGain(500, 50, 40) < elemGain(30, 50, 40), "harder at higher grades");
  const tried = act(l, "elem:open:water").life;
  assert.ok(tried.elem.water > 10);
  assert.notEqual(actions(tried).find((a) => a.id === "elem:open:frost").can, true, "one try a year");
  const kid = adult();
  kid.age = 8;
  assert.equal(actions(kid).find((a) => a.id.startsWith("elem:open:"))?.can, "From age 10");
  // Learning and fighting.
  assert.equal(elementOfAbility({ id: "flame-touch", name: "Flame Touch" }), "fire");
  assert.equal(elementOfAbility({ id: "storm-body", name: "Storm Body" }), "thunder");
  assert.equal(elementOfAbility({ id: "soft-step", name: "Soft Step" }), "shadow");
  assert.ok(elemLearn(l, { id: "flame-touch", name: "Flame Touch" }) > 0);
  assert.equal(elemLearn(l, { id: "soft-step", name: "Soft Step" }), 0, "shadow is locked");
  const sov = { elem: { fire: 600 }, elemOpen: [] };
  assert.equal(elemDealt(sov), 0.2);
  assert.equal(elemDealt({ elem: { fire: 10 } }), 0);
});

// ------------------------------------------------------------------ notices

test("every action and year leaves a notice with the exact numbers, and the newest 60 are kept", () => {
  const l = adult();
  const r = act(l, "train-body").life;
  const n = r.notices.at(-1);
  assert.match(n.title, /body/i);
  assert.equal(n.age, 24);
  const body = n.parts.find(([k]) => k === "Body");
  assert.ok(body && body[1] === Math.round(r.stats.body) - Math.round(l.stats.body));
  assert.equal(partText(["Gold", -20]), "−20 Gold");
  assert.equal(partText(["Body", 3]), "+3 Body");
  const y = ageUp(r).life;
  assert.match(y.notices.at(-1).title, /A year passed: age 25/);
  // An action that can't be done leaves nothing.
  const none = act({ ...l, ap: 0, sp: 0 }, "train-body").life;
  assert.equal((none.notices ?? []).length, (l.notices ?? []).length);
  // Levels, in words.
  const lv = run(l, (c) => {
    c.l.abilities.push({ id: "soft-step", lv: 1, xp: 0 });
  }).life;
  const up = run(lv, (c) => xpAb(c, "soft-step", 5000)).life;
  const words = noticeOf(lv, up, "Practice", { energy: "Ki", currency: "gold", tech: () => undefined, tierBefore: 2, tierAfter: 3 });
  assert.ok(words.levels.some((x) => /^Soft Step Lv \d+$/.test(x)));
  assert.ok(words.levels.includes("Tier 3"));
  let many = l;
  for (let i = 0; i < 80 && many.alive; i++) many = ageUp({ ...many, pending: null }).life;
  assert.ok(many.notices.length <= NOTICES_KEPT);
});

// ------------------------------------------------------------------ ambitions, feats, the collection

test("an ambition: chosen from 12, changed only every five years, and paid in legacy points, a title and mood when fulfilled", () => {
  assert.ok(AMBITIONS.length >= 10);
  assert.equal(new Set(AMBITIONS.map((a) => a.id)).size, AMBITIONS.length);
  const kid = adult();
  kid.age = 10;
  assert.equal(actions(kid).find((a) => a.id === "ambition:fortune").can, "From age 12");
  const l = adult();
  const chose = act(l, "ambition:fortune").life;
  assert.deepEqual(chose.ambition, { id: "fortune", since: 24 });
  assert.equal(chose.ap, l.ap, "choosing costs nothing");
  assert.match(String(actions(chose).find((a) => a.id === "ambition:elder").can), /change at 29/);
  const later = { ...chose, age: 24 + AMBITION_SWITCH };
  assert.equal(actions(later).find((a) => a.id === "ambition:elder").can, true);
  const before = lifePoints(chose);
  const rich = run(chose, (c) => {
    c.l.money = 6000;
  }).life;
  assert.equal(rich.flags["amb:fortune"], 1);
  assert.equal(rich.ambition, undefined);
  assert.ok(rich.titles.includes("Strongbox"));
  assert.equal(lifePoints(rich) - before, 8 + 1, "the reward, and the title counts too");
  assert.equal(actions(rich).find((a) => a.id === "ambition:fortune").can, "Already fulfilled in this life");
});

test("feats are kept by the soul once, with points; the collection counts every ability ever held", () => {
  const l = adult();
  l.wins = 30;
  l.best = { ...l.best, tier: 5 };
  l.money = 12000;
  const f = featsOf(l);
  for (const id of ["first-win", "hardened", "rising", "hoard"]) assert.ok(f.includes(id), id);
  assert.ok(!f.includes("apex"));
  let g = { ...emptyLegacy(), lives: 3, points: 0, earned: 0 };
  assert.equal(newFeats(g, l).length, f.length);
  g = settleSoulBook(g, l);
  assert.equal(g.points, f.length * FEAT_POINTS);
  assert.equal(g.feats.hoard, 3);
  assert.deepEqual(newFeats(g, l), []);
  const again = settleSoulBook(g, l);
  assert.equal(again.points, g.points, "a feat pays once");
  assert.ok(l.abilities.every((a) => g.found.includes(a.id)));
  assert.ok(collection(g.found).length <= COLLECTABLE);
  const kept = fixLegacy(JSON.parse(JSON.stringify(g)), ["tenka"]);
  assert.deepEqual(kept.feats, g.feats);
  assert.deepEqual(kept.found, g.found);
});
