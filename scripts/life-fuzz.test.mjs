// node --test scripts/ : Kakusei Life, the stability sweep. Plays many lives in
// every world with random actions and random answers to every choice, through
// death, the afterlife and rebirth, and checks after each step that nothing
// throws and that no number has gone NaN, infinite or out of its range. The
// dice here are the test's own, so the same seed always plays the same lives.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, afterBoon, afterTrial, ageUp, choose, judge, linger, newLife, reincarnate, skipYears } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";

/** A small seeded random, separate from the life's own dice. */
function dice(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];

/** Every number in a life, with where it is, so a bad one can be named. */
function* numbers(v, at = "life", depth = 0) {
  if (depth > 6 || v === null || v === undefined) return;
  if (typeof v === "number") yield [at, v];
  else if (Array.isArray(v)) for (let i = 0; i < Math.min(v.length, 60); i++) yield* numbers(v[i], `${at}[${i}]`, depth + 1);
  else if (typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "log" && k !== "notices") yield* numbers(x, `${at}.${k}`, depth + 1);
}

function check(l, where) {
  for (const [at, n] of numbers(l)) assert.ok(Number.isFinite(n), `${where}: ${at} is ${n}`);
  for (const [k, n] of Object.entries(l.stats)) assert.ok(n >= 0 && n <= 100000, `${where}: stats.${k} is ${n}`);
  assert.ok(l.age >= 0 && l.age < 100000, `${where}: age ${l.age}`);
  assert.ok(l.ap >= 0, `${where}: ap ${l.ap}`);
  assert.ok((l.sp ?? 0) >= 0, `${where}: sp ${l.sp}`);
  assert.ok(Array.isArray(l.log) && l.log.length <= 2000, `${where}: log has ${l.log?.length}`);
}

/** One life, played to its end (or a cap on years), then its afterlife. */
function play(life, r, where, maxYears) {
  let l = life;
  for (let y = 0; y < maxYears && l.alive; y++) {
    let steps = 0;
    while (l.alive && steps++ < 12) {
      if (l.pending) {
        const opt = pick(r, l.pending.options);
        l = choose(l, opt.id).life;
        check(l, `${where} y${l.age} chose ${opt.id}`);
        continue;
      }
      const can = actions(l).filter((a) => a.can === true);
      if (!can.length || r() < 0.15) break;
      const a = pick(r, can);
      l = act(l, a.id).life;
      check(l, `${where} y${l.age} act ${a.id}`);
    }
    if (!l.alive) break;
    if (l.pending) continue;
    l = r() < 0.1 ? skipYears(l, 5).life : ageUp(l).life;
    check(l, `${where} y${l.age} age up`);
  }
  return l;
}

function afterlife(l, r, where) {
  const ghost = r() < 0.3 ? linger(l) : null;
  if (ghost) {
    const g = play(ghost.life, r, `${where} ghost`, 30);
    check(g, `${where} ghost end`);
  }
  let j = judge(l, Math.round(r() * 200 - 100));
  check(j, `${where} judged`);
  if (j.after?.trial) {
    j = afterTrial(j, pick(r, ["endure", "fight", "amends"]));
    check(j, `${where} trial`);
  }
  if (j.after?.boons?.length) {
    j = afterBoon(j, pick(r, j.after.boons));
    check(j, `${where} boon`);
  }
  return j;
}

for (const w of WORLDS) {
  test(`fuzz: 4 lives in ${w.name} with random actions and choices stay sound`, () => {
    for (let i = 0; i < 4; i++) {
      const seed = 9000 + i * 131 + w.id.length * 17;
      const r = dice(seed);
      const where = `${w.id} #${i} (seed ${seed})`;
      const start = pick(r, ["born", "born", "born", "isekai", "custom"]);
      let l;
      try {
        l = newLife({ world: w.id, seed, start }).life;
      } catch (e) {
        assert.fail(`${where}: newLife(${start}) threw ${e?.stack ?? e}`);
      }
      check(l, `${where} born`);
      try {
        l = play(l, r, where, 140);
        if (!l.alive) {
          const j = afterlife(l, r, where);
          const to = pick(r, WORLDS).id;
          const next = reincarnate(j, to, seed + 1).life;
          check(next, `${where} reborn in ${to}`);
          play(next, r, `${where} → ${to}`, 40);
        }
      } catch (e) {
        if (e?.code === "ERR_ASSERTION") throw e;
        assert.fail(`${where}: threw ${e?.stack ?? e}`);
      }
    }
  });
}

test("fuzz: a save from 0.18, before the newer fields, upgrades and plays on", () => {
  const fresh = newLife({ world: "tenka", seed: 1818 }).life;
  // Keep only what a 0.18 life had.
  const old = structuredClone(fresh);
  for (const k of ["abilities", "wounds", "conditions", "place", "gear", "runes", "patterns", "read", "found", "titles", "soul", "karma", "branch", "favour", "anchors", "crossed", "start", "elem", "sp", "soulAff", "elemOpen", "notices", "ambition", "spells"])
    delete old[k];
  let l = old;
  const r = dice(1818);
  l = play(l, r, "0.18 save", 40);
  check(l, "0.18 save after 40 years");
  assert.ok(Array.isArray(l.abilities) && typeof l.karma === "number" && l.elem && typeof l.sp === "number");
});

test("fuzz: odd legacy files load as a clean legacy, not a crash", async () => {
  const { fixLegacy } = await import("../src/life/legacy.ts");
  const known = WORLDS.map((w) => w.id);
  for (const bad of [null, 7, "x", [], { v: 1 }, { open: "tenka" }, { open: ["nowhere", "tenka"], points: "lots", bought: [], settled: null }, { points: Infinity, earned: NaN }]) {
    const g = fixLegacy(bad, known);
    assert.ok(Array.isArray(g.open) && g.open.every((w) => known.includes(w)), `open for ${JSON.stringify(bad)}`);
    assert.ok(Number.isFinite(g.points) && g.points >= 0, `points for ${JSON.stringify(bad)}: ${g.points}`);
    assert.ok(Number.isFinite(g.earned), `earned for ${JSON.stringify(bad)}`);
    assert.ok(g.bought && typeof g.bought === "object" && !Array.isArray(g.bought), `bought for ${JSON.stringify(bad)}`);
    assert.ok(Array.isArray(g.settled) && Array.isArray(g.verdicts));
  }
});
