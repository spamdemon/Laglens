// node --test scripts/ : Kakusei Life, the life game's engine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { childCap, step, TIER_AT, tierOf } from "../src/life/core.ts";
import { act, actions, ageUp, choose, continueAs, grave, newLife, raceOf, rating, reincarnate, skipYears, tier, world, WORLDS } from "../src/life/engine.ts";

/** Plays a whole life with random choices; returns the final life. */
function play(worldId, seed, years = 400) {
  let { life } = newLife({ world: worldId, seed });
  let r = seed;
  const rnd = () => {
    const [s, x] = step(r);
    r = s;
    return x;
  };
  for (let y = 0; y < years && life.alive; y++) {
    let guard = 0;
    while (life.alive && guard++ < 12) {
      if (life.pending) {
        const opts = life.pending.options;
        life = choose(life, opts[Math.floor(rnd() * opts.length)].id).life;
        continue;
      }
      const can = actions(life).filter((a) => a.can === true && a.cost > 0);
      if (!can.length || life.ap <= 0) break;
      life = act(life, can[Math.floor(rnd() * can.length)].id).life;
    }
    if (life.pending) continue;
    life = ageUp(life).life;
  }
  return life;
}

test("every world is complete and consistent", () => {
  assert.equal(WORLDS.length, 10);
  for (const w of WORLDS) {
    assert.equal(w.tiers.length, 10, w.id);
    assert.ok(w.eras[0].from === 0, `${w.id} eras start at year 0`);
    const ids = new Set();
    for (const t of w.techs) {
      assert.ok(!ids.has(t.id), `${w.id}: duplicate technique ${t.id}`);
      ids.add(t.id);
    }
    for (const t of w.techs) for (const n of t.needs.techs ?? []) assert.ok(ids.has(n), `${w.id}: ${t.id} needs unknown ${n}`);
    const ev = new Set();
    for (const e of w.events) {
      assert.ok(!ev.has(e.id), `${w.id}: duplicate event ${e.id}`);
      ev.add(e.id);
    }
    for (const p of w.paths) assert.ok(p.ranks.length > 0, `${w.id}: ${p.id} has ranks`);
    assert.ok(w.origins.length > 0 && w.races.length > 0);
  }
});

test("the same seed gives the same life", () => {
  for (const w of WORLDS) {
    const a = play(w.id, 1234, 60);
    const b = play(w.id, 1234, 60);
    assert.deepEqual(a, b, w.id);
  }
});

test("a newborn has parents, a birth line and one action point, though too young to train", () => {
  const { life, lines } = newLife({ world: "valleys", seed: 7, year: 912, gender: "f", name: "Hana" });
  assert.equal(life.name, "Hana");
  assert.equal(life.birthYear, 912);
  assert.ok(life.people.some((p) => p.role === "mother") && life.people.some((p) => p.role === "father"));
  assert.match(lines[0].text, /born a girl in The Hidden Valleys, in year 912: the Present/);
  assert.equal(life.ap, 1);
  assert.equal(life.sp, 1);
  assert.ok(actions(life).find((a) => a.id === "train-body").can !== true);
});

test("hundreds of random lives in every world run without breaking", () => {
  for (const w of WORLDS) {
    const deaths = [];
    let best = 0;
    for (let s = 1; s <= 25; s++) {
      const l = play(w.id, s * 7919);
      // Only one of the Undying (or a lingering spirit) outlasts 400 years of play.
      assert.ok(!l.alive || l.age >= 400 - 1 || (l.undying?.roads ?? []).length > 0 || (l.spirit && !l.spirit.ended), `${w.id} seed ${s} still alive at ${l.age}`);
      if (!l.alive) {
        assert.ok(l.cause && l.cause.length > 3, `${w.id}: a death has a cause`);
        deaths.push(l.age);
      }
      for (const v of Object.values(l.stats)) assert.ok(v >= 0 && v <= 100 && Number.isFinite(v), `${w.id}: stats stay 0-100`);
      assert.ok(Number.isFinite(l.money));
      best = Math.max(best, l.best.tier);
      const g = grave(l);
      // A life strong enough can break through into another world and die there.
      assert.ok(g.world === w.id || (l.crossed ?? [])[0] === w.id, `${w.id}: the grave is in the world it was born in, or the first one it left`);
    }
    assert.ok(best >= 3, `${w.id}: someone gets past tier 3 (best ${best})`);
    assert.ok(deaths.length >= 20, `${w.id}: lives end`);
  }
});

test("a prodigy child is the best of their age, not the end of their world", () => {
  for (const w of WORLDS) {
    const prodigy = w.origins.find((o) => o.prodigy);
    if (!prodigy) continue;
    let { life } = newLife({ world: w.id, seed: 99, origin: prodigy.id, year: w.id === "heroes" ? 600 : 960 });
    // Pile on training far beyond what any child could do.
    life.stats = { ...life.stats, body: 100, spirit: 100, control: 100, mind: 100 };
    for (let age = 0; age < 15; age++) {
      life.age = age;
      const t = tier(life, world(w.id));
      assert.ok(t <= childCap(age, prodigy.prodigy), `${w.id} prodigy at ${age}: tier ${t}`);
    }
    // Grown for their people: elves and gnomes come of age late.
    life.age = Math.max(20, raceOf(life, world(w.id)).mature ?? 16);
    assert.ok(tier(life, world(w.id)) >= 6, `${w.id}: grown, the same training goes far past the cap`);
  }
});

test("tiers follow ratings", () => {
  assert.equal(tierOf(0), 1);
  assert.equal(tierOf(TIER_AT[4]), 5);
  assert.equal(tierOf(5000), 10);
  assert.equal(tierOf(5000, true), 11);
});

test("training spends time and grows the stat", () => {
  // The first seed whose child lives to 12 (taking the first answer to everything can get a child killed).
  let life;
  for (let seed = 3; seed < 60; seed++) {
    life = newLife({ world: "tenka", seed }).life;
    for (let i = 0; i < 12; i++) life = ageUp(life).life.pending ? choose(ageUp(life).life, ageUp(life).life.pending.options[0].id).life : ageUp(life).life;
    if (life.pending) life = choose(life, life.pending.options[0].id).life;
    if (life.alive) break;
  }
  assert.ok(life.alive);
  const before = life.stats.body;
  const ap = life.ap;
  const r = act(life, "train-body");
  assert.equal(r.life.ap, ap - 1);
  assert.ok(r.life.stats.body > before);
  assert.match(r.lines[0].text, /\(\+\d+\.\d body\)/);
});

test("sparring never kills", () => {
  let { life } = newLife({ world: "lantern", seed: 11 });
  life = { ...life, age: 20, ap: 4, stats: { ...life.stats, health: 3 } };
  for (let i = 0; i < 4; i++) {
    life = act(life, "spar").life;
    assert.ok(life.alive);
    life.ap = 4;
  }
});

test("Ki reads as a number; other worlds read as a rank", () => {
  const t = newLife({ world: "tenka", seed: 5 }).life;
  t.age = 30;
  t.stats = { ...t.stats, body: 80, spirit: 80, control: 60 };
  const r = rating(t, world("tenka"));
  assert.ok(r > 0);
  assert.match(world("tenka").reading(r, t), /^Ki reading [\d,]+/);
  assert.equal(world("valleys").reading, undefined);
});

test("skipping years trains on the chosen focus and stops for questions", () => {
  let { life } = newLife({ world: "grimoire", seed: 21 });
  life.focus = "body";
  const r = skipYears(life, 10);
  assert.ok(r.life.age > 0 && r.life.age <= 10);
  if (r.life.age < 10) assert.ok(r.life.pending || !r.life.alive);
});

test("carrying on as a child, and being born again elsewhere", () => {
  let { life } = newLife({ world: "valleys", seed: 44, year: 950 });
  life = { ...life, age: 40, alive: false, cause: "test", money: 100 };
  life.people.push({ id: "kid", name: "Ren", role: "child", gender: "m", age: 12, bond: 80, alive: true, potential: 1.1 });
  life.techs.push({ id: "flicker", mastery: 80 });
  const next = continueAs(life, "kid");
  assert.ok(next);
  assert.equal(next.life.name, "Ren");
  assert.equal(next.life.age, 12);
  assert.equal(next.life.generation, 2);
  assert.equal(next.life.money, 60);
  assert.ok(next.life.people.some((p) => p.role === (life.gender === "f" ? "mother" : "father") && !p.alive));
  assert.ok(next.life.techs.some((t) => t.id === "flicker"));

  life.will = { ...life.will, awake: ["sense"], sense: 60 };
  life.skills = { ...life.skills, weights: 50 };
  const born = reincarnate(life, "tenka", 77).life;
  assert.equal(born.world, "tenka");
  assert.equal(born.age, 0);
  assert.deepEqual(born.will.awake, ["sense"]);
  assert.equal(born.will.sense, 30);
  assert.equal(born.skills.weights, 15);
  assert.ok(born.traits.includes("remembers"));
  assert.match(born.past[0], /of The Hidden Valleys/);
});

test("the null-born and the Ember Line heir train what nobody else can", () => {
  const n = newLife({ world: "grimoire", seed: 8, origin: "null" }).life;
  assert.equal(n.flags.noEnergy, 1);
  assert.equal(n.flags.bodyGain, 2);
  n.age = 10;
  n.ap = 2;
  assert.notEqual(actions(n).find((a) => a.id === "train-energy").can, true);
  assert.equal(actions(n).find((a) => a.id === "tech:null-cond").can, true);
  const normal = newLife({ world: "grimoire", seed: 8, origin: "commoner" }).life;
  normal.age = 10;
  normal.ap = 2;
  assert.notEqual(actions(normal).find((a) => a.id === "tech:null-cond").can, true);

  const h = newLife({ world: "heroes", seed: 9, origin: "heir", year: 900 }).life;
  assert.ok(h.traits.includes("giftless"));
  h.traits.push("ember");
  h.flags.safe = 10;
  h.age = 16;
  h.ap = 4;
  h.stats.body = 40;
  const up = act(h, "h-spread").life;
  assert.ok(up.flags.safe > 10 && up.flags.safe <= 40);
});

test("Tenka's Returning Rite: once, someone close gives ten years of their life to call you back", () => {
  const { life } = newLife({ world: "tenka", seed: 7 });
  const tenka = world(life.world);
  const run = (l, year = 500) => {
    const logs = [];
    const c = { l, w: tenka, year, log: (t) => logs.push(t), mastery: () => 0, trait: () => false, add: () => {}, addTrait: () => {} };
    const r = { died: true, hpLost: 100, notes: [] };
    l.alive = false;
    l.cause = "killed in a fight";
    tenka.hooks.afterFight(c, {}, r);
    return { l, logs, r };
  };
  // Nobody close enough: you stay dead.
  const alone = structuredClone(life);
  alone.people = alone.people.map((p) => ({ ...p, bond: 30 }));
  assert.equal(run(alone).l.alive, false);
  // A friend who loves you calls you back, in any era, and pays ten years for it.
  const loved = structuredClone(life);
  loved.people.push({ id: "f1", name: "Yuzu Kumoi", role: "friend", gender: "f", age: 30, bond: 80, alive: true });
  const back = run(loved, 120);
  assert.equal(back.l.alive, true);
  assert.equal(back.l.cause, undefined);
  assert.equal(back.l.people.find((p) => p.id === "f1").age, 40);
  assert.match(back.logs[0], /Yuzu Kumoi .* ten years of their own life/);
  assert.match(back.r.notes[0], /Returning Rite/);
  // Only once in a life, and a save from before counts its old revival as that once.
  assert.equal(run(back.l).l.alive, false);
  const old = structuredClone(loved);
  old.flags.wished = 1;
  assert.equal(run(old).l.alive, false);
  // Nothing from another series is left in Tenka.
  assert.doesNotMatch(JSON.stringify(tenka.body), /bean|pearl|wish/i);
});
