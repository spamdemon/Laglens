// Kakusei Life 0.37: below, above and outside. Every world's underworld and heaven walked alive, its outer god,
// and the God of All Worlds.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, ageUp, battleAuto, choose, newLife, rating, rawRating, run, world } from "../src/life/engine.ts";
import {
  FLOOR_EDGE,
  HEAVEN_KARMA,
  HEAVENS,
  OUTER_GODS,
  REALM_AGE,
  REALM_TIER,
  UNDERWORLDS,
  crownCheck,
  everUnmade,
  floorOpen,
  floorsBeaten,
  floorsOf,
  outerOpen,
  outerGodOf,
  realmMult,
  realmOfWorld,
} from "../src/life/realms.ts";
import { AFTERLIVES, WALKED_EDGE, beginAfter, emptyLegacy, everAfter, fixLegacy, perksOf, settleLife, trialOdds } from "../src/life/legacy.ts";
import { OUTGROW, canUnmake, outgrowNeed, outgrowth, wouldCrown } from "../src/life/unmake.ts";
import { abilityDef } from "../src/life/skills.ts";
import { TIER_AT } from "../src/life/core.ts";
import { WORLDS } from "../src/life/worlds/index.ts";

const ALL = WORLDS.map((w) => w.id);
const grown = (w, seed, extra = {}) => {
  const l = newLife({ world: w, seed }).life;
  l.age = 26;
  for (const k of ["body", "spirit", "control", "mind"]) l.stats[k] = 95;
  l.potential = 12;
  l.karma = 30;
  l.ap = 20;
  Object.assign(l, extra);
  return l;
};
/** Plays out fights (Auto) and answers questions with the first answer, until neither is waiting. */
const settle = (l) => {
  for (let i = 0; i < 30 && (l.battle || l.pending); i++) l = l.battle ? battleAuto(l).life : choose(l, l.pending.options[0].id).life;
  return l;
};
const lower = (s) => s.replace(/^The /, "the ");

// ------------------------------------------------------------------ the realms themselves

test("every world has one underworld and one heaven, named as its judge names them, three floors each, every name its own", () => {
  assert.equal(UNDERWORLDS.length, WORLDS.length);
  assert.equal(HEAVENS.length, WORLDS.length);
  const names = new Set();
  for (const w of ALL) {
    const below = realmOfWorld(w, "under");
    const above = realmOfWorld(w, "heaven");
    // The dead are sent to the same places the living can walk (legacy.ts names them in the judge's words).
    assert.equal(lower(below.name), AFTERLIVES[w].fall, `${w} underworld is the judge's fall`);
    assert.equal(lower(above.name), AFTERLIVES[w].rise, `${w} heaven is the judge's rise`);
    for (const r of [below, above]) {
      assert.equal(r.floors.length, 3, `${r.name} has three floors`);
      assert.ok(r.jp.length > 0 && r.gate.length > 20, `${r.name} has a seal and a gate`);
      for (const f of r.floors) {
        assert.ok(f.name && f.keeper && f.jp && f.blurb.length > 10, `${r.name}: ${f.name}`);
        assert.ok(!names.has(f.name), `${f.name} is its own`);
        names.add(f.name);
      }
    }
  }
});

test("every world has its own outer god, with a seal, words of its own and a name no other has", () => {
  assert.equal(OUTER_GODS.length, WORLDS.length);
  assert.equal(new Set(OUTER_GODS.map((g) => g.name)).size, WORLDS.length);
  assert.equal(new Set(OUTER_GODS.map((g) => g.jp)).size, WORLDS.length);
  for (const w of ALL) {
    const g = outerGodOf(w);
    assert.ok(g, w);
    assert.ok(g.blurb.length > 30 && g.words.length > 10, g.name);
  }
});

test("the four new abilities are registered, from the realms or from unmaking, and the crown is soul-bound", () => {
  for (const id of ["under-walker", "heaven-climber", "outer-mark", "god-of-all-worlds"]) assert.ok(abilityDef(id), id);
  assert.equal(abilityDef("god-of-all-worlds").soul, true);
  assert.deepEqual(abilityDef("god-of-all-worlds").from, ["unmaking"]);
  assert.deepEqual(abilityDef("under-walker").from, ["realm"]);
});

// ------------------------------------------------------------------ gates

test("the realms open at age 18 and power 4, once a year; the heaven only for good karma", () => {
  const young = grown("tenka", 1, { age: REALM_AGE - 1 });
  assert.match(String(actions(young).find((a) => a.id === "realm:under").can), /From age 18/);
  const l = grown("tenka", 2);
  const ok = run(l, (c) => {
    assert.equal(floorOpen(c, "under"), true);
    assert.equal(floorOpen(c, "heaven"), true);
  });
  assert.ok(ok);
  const bad = grown("tenka", 3, { karma: HEAVEN_KARMA - 1 });
  assert.match(String(actions(bad).find((a) => a.id === "realm:heaven").can), /karma 10 or more/);
  assert.equal(actions(bad).find((a) => a.id === "realm:under").can, true, "the underworld takes anyone");
  // Once a year: a try, then shut until the year turns.
  let t = settle(act(grown("tenka", 4), "realm:under").life);
  if (t.alive) assert.match(String(actions(t).find((a) => a.id === "realm:under").can), /Once a year/);
  assert.ok(REALM_TIER >= 1 && REALM_TIER <= 10);
});

test("the outer god waits past the wall, from 25, for one who ruled below or above", () => {
  const l = grown("tenka", 5);
  run(l, (c) => assert.match(String(outerOpen(c)), /wall/));
  l.abilities.push({ id: "unceilinged", lv: 1, xp: 0 });
  run(l, (c) => assert.match(String(outerOpen(c)), /underworld or stand at the top of its heaven/));
  l.flags["realm:tenka:heaven"] = 3;
  run(l, (c) => assert.equal(outerOpen(c), true));
  l.age = 24;
  run(l, (c) => assert.match(String(outerOpen(c)), /25/));
});

// ------------------------------------------------------------------ walking them

test("a strong, good life takes floors and tiers through real fights; each is ×1.02 for the life", () => {
  let won = 0;
  let died = 0;
  for (let s = 0; s < 6; s++) {
    let l = grown(ALL[s], 3700 + s);
    for (let y = 0; y < 10 && l.alive; y++) {
      for (const kind of ["under", "heaven"]) {
        if (actions(l).find((a) => a.id === `realm:${kind}`)?.can !== true) continue;
        const before = floorsOf(l, l.world, kind);
        l = settle(act(l, `realm:${kind}`).life);
        if (floorsOf(l, l.world, kind) > before) won++;
        if (!l.alive) break;
      }
      if (!l.alive) break;
      l.spoils = null;
      l = settle(ageUp(l).life);
    }
    if (!l.alive) died++;
    assert.ok(Math.abs(realmMult(l) - FLOOR_EDGE ** floorsBeaten(l)) < 1e-9 || Object.keys(l.flags).some((k) => k.startsWith("outer:")), "the multiplier is the floors");
    assert.ok(Number.isFinite(rating(l, world(l.world))));
  }
  assert.ok(won >= 12, `floors and tiers taken: ${won}`);
  assert.ok(died <= 3, `lives lost: ${died}`);
});

test("ruling the underworld gives the walker's trait, a title and karma; the third floor's keeper rules it", () => {
  const l = grown("valleys", 6);
  l.flags["realm:valleys:under"] = 2;
  let done = false;
  for (let i = 0; i < 12 && !done; i++) {
    const t = settle(act(structuredClone(l), "realm:under").life);
    l.rng = (l.rng * 16807 + 17) % 2147483647;
    if (floorsOf(t, "valleys", "under") === 3) {
      done = true;
      assert.ok(t.abilities.some((a) => a.id === "under-walker"));
      assert.ok(t.titles.includes("under-ruler"));
      assert.ok(t.log.some((x) => x.text.includes(realmOfWorld("valleys", "under").floors[2].keeper.replace(/^the /, ""))));
    }
  }
  assert.ok(done, "won the third floor at least once in twelve tries");
});

test("a beaten outer god lets you unmake the world from its top rung, and is ×1.1 while you live", () => {
  const l = grown("sands", 7);
  const raw = TIER_AT[10] * 1.2;
  assert.equal(outgrowNeed(l), OUTGROW);
  assert.match(String(canUnmake(l, raw)), /needs 200%/);
  l.flags["outer:sands"] = 1000;
  assert.equal(outgrowNeed(l), 1);
  assert.equal(canUnmake(l, raw), true);
  assert.ok(Math.abs(realmMult(l) - 1.1) < 1e-9);
  assert.ok(outgrowth(raw) >= 1);
});

test("faced once a year, the outer god can be beaten and rarely kills", () => {
  let wins = 0;
  let dead = 0;
  for (let s = 0; s < 14; s++) {
    let l = grown("tenka", 3800 + s, { age: 30, potential: 14 });
    l.abilities.push({ id: "unceilinged", lv: 1, xp: 0 });
    l.flags["realm:tenka:under"] = 3;
    for (let y = 0; y < 4 && l.alive && !l.flags["outer:tenka"]; y++) {
      if (actions(l).find((a) => a.id === "realm:outer")?.can === true) l = settle(act(l, "realm:outer").life);
      if (!l.alive) break;
      l = settle(ageUp(l).life);
    }
    if (l.flags["outer:tenka"]) {
      wins++;
      assert.ok(l.abilities.some((a) => a.id === "outer-mark"));
      assert.ok(l.titles.includes("outside"));
    }
    if (!l.alive) dead++;
  }
  assert.ok(wins >= 2, `beaten ${wins} of 14`);
  assert.ok(dead <= 3, `killed ${dead} of 14`);
});

// ------------------------------------------------------------------ the afterlife

test("ruling the underworld makes its trials easier; climbing the heaven lifts a rise one level", () => {
  const l = grown("shore", 8);
  l.alive = false;
  const base = trialOdds(l, "endure", 1);
  l.flags["realm:shore:under"] = 3;
  assert.ok(Math.abs(trialOdds(l, "endure", 1) - Math.min(0.9, base + WALKED_EDGE)) < 1e-9);
  // A good life rises; one that climbed its heaven alive rises one level higher, and is told why.
  const good = grown("shore", 9, { karma: 90 });
  good.alive = false;
  const a = beginAfter(good, 80);
  assert.equal(a.verdict, "rise");
  good.flags["realm:shore:heaven"] = 3;
  const b = beginAfter(good, 80);
  assert.equal(b.depth, a.depth + 1);
  assert.match(b.notes.join(" "), /climbed it alive/);
});

// ------------------------------------------------------------------ the crown

test("the soul counts every world it unmade across lives, and an old save without the count still loads", () => {
  const g = emptyLegacy();
  const l = grown("grey", 10);
  l.flags["unmade:grey"] = 1;
  l.flags["unmade:wilds"] = 1;
  assert.deepEqual(everAfter({ ...g, unmadeEver: ["sands"] }, l).unmadeEver.sort(), ["grey", "sands", "wilds"]);
  const fixed = fixLegacy({ ...g, unmadeEver: ["grey", "grey", "nowhere", 4], crowned: 2.7 }, ALL);
  assert.deepEqual(fixed.unmadeEver, ["grey"]);
  assert.equal(fixed.crowned, 2);
  const old = fixLegacy({ v: 1, open: ["tenka"] }, ALL);
  assert.equal(old.unmadeEver, undefined);
  assert.equal(old.crowned, undefined);
  // The perks carry the count into the next birth, where it's flags the realms read.
  const p = perksOf({ ...fixed, open: ALL, unmadeEver: ["grey", "sands"] });
  assert.deepEqual(p.unmadeEver, ["grey", "sands"]);
  const born = newLife({ world: "tenka", seed: 11, perks: p }).life;
  assert.deepEqual(everUnmade(born).sort(), ["grey", "sands"]);
});

test("unmaking the last world crowns the soul, keeps it where it stands, and every world grows back", () => {
  const nine = ALL.filter((w) => w !== "heroes");
  let l = newLife({ world: "heroes", seed: 31, perks: { unmadeEver: nine } }).life;
  l.age = 40;
  for (const k of ["body", "spirit", "control", "mind"]) l.stats[k] = 99;
  l.potential = 40;
  l.ap = 10;
  l.flags["outer:heroes"] = 1;
  assert.equal(wouldCrown(l), true);
  assert.equal(canUnmake(l, rawRating(l, world(l.world))), true);
  l = act(l, "unmake:world").life;
  assert.ok(l.pending, "it asks first");
  l = settle(choose(l, "unmake").life);
  assert.equal(l.world, "heroes", "crowned, you stay");
  assert.ok(l.flags.allGod > 0);
  assert.ok(l.abilities.some((a) => a.id === "god-of-all-worlds"));
  assert.ok(l.titles.includes("all-god"));
  assert.ok(l.log.some((x) => /God of All Worlds/.test(x.text)));
  // After death the legacy has nothing unmade, the count starts over and the crown is counted.
  const g = { ...emptyLegacy(), open: ALL, unmade: { sands: 2 }, unmadeEver: nine };
  l.alive = false;
  l.after = { verdict: "return", depth: 1, step: 0, passed: 0, done: true, notes: [] };
  const after = settleLife(g, l);
  assert.deepEqual(after.unmade, {});
  assert.deepEqual(after.unmadeEver, []);
  assert.equal(after.crowned, 1);
  // The next life is born the God of All Worlds.
  const next = newLife({ world: "tenka", seed: 32, perks: perksOf(after) }).life;
  assert.equal(next.abilities.find((a) => a.id === "god-of-all-worlds")?.lv, 1);
});

test("crowning needs every world: nine is not enough, and the count says so", () => {
  const l = grown("tenka", 12);
  for (const w of ALL.filter((x) => x !== "tenka" && x !== "heroes")) l.flags[`ever:${w}`] = 1;
  // Eight unmade before, standing in a ninth: unmaking it would still leave one.
  assert.equal(wouldCrown(l), false);
  const nine = run(l, (c) => crownCheck(c, WORLDS.length)).life;
  assert.equal(nine.flags.allGod, undefined);
  assert.ok(!nine.abilities.some((a) => a.id === "god-of-all-worlds"));
  assert.ok(nine.log.some((x) => x.text === "Your soul has unmade 8 of the 10 worlds. 2 are left."), "the count is told");
  // With the tenth counted too, the same check crowns.
  l.flags["ever:heroes"] = 1;
  assert.equal(wouldCrown(l), true);
  l.flags["ever:tenka"] = 1;
  const ten = run(l, (c) => crownCheck(c, WORLDS.length)).life;
  assert.ok(ten.flags.allGod > 0);
  assert.ok(ten.abilities.some((a) => a.id === "god-of-all-worlds"));
});

// ------------------------------------------------------------------ the rest

test("forty lives across every world play on with the realms in reach, and nothing throws", () => {
  for (let i = 0; i < 40; i++) {
    const w = ALL[i % ALL.length];
    let l = newLife({ world: w, seed: 37000 + i }).life;
    for (let y = 0; y < 50 && l.alive; y++) {
      for (let k = 0; k < 3; k++) {
        const opts = actions(l).filter((a) => a.can === true && (a.id.startsWith("realm:") || a.group === "train"));
        if (!opts.length || l.pending || l.battle) break;
        l = act(l, opts[(y * 5 + k + i) % opts.length].id).life;
        l = settle(l);
      }
      if (l.pending || l.battle || l.spoils) l.spoils = null;
      if (!l.alive) break;
      l = settle(ageUp(l).life);
    }
    assert.ok(Number.isFinite(rating(l, world(l.world))), `${w} life ${i}`);
  }
});

test("the Codex and the broadsheet lead with 0.37, every link in it goes somewhere, and Ask knows it as counts", async () => {
  const { codex, NEWS } = await import("../src/life/codex.ts");
  const { readFileSync } = await import("node:fs");
  const all = codex();
  const ids = new Set(all.map((e) => e.id));
  assert.equal(ids.size, all.length, "every Codex id is its own");
  // Found by id, right after the update that followed it: positions shift with every update.
  const at037 = NEWS.findIndex((n) => n.id === "new:0.37");
  assert.ok(at037 > 0, "new:0.37 is in What's new, not first");
  assert.equal(NEWS[at037 - 1].id, "new:0.38");
  assert.equal(NEWS[at037].sub, undefined);
  assert.equal(all.filter((e) => e.sub === "Newest").length, 1);
  for (const r of NEWS[at037].related) assert.ok(ids.has(r), `new:0.37 links to ${r}`);
  for (const id of ["ways:below", "ways:outer", "ways:allgod"]) {
    const e = all.find((x) => x.id === id);
    assert.ok(e, id);
    for (const r of e.related ?? []) assert.ok(ids.has(r), `${id} links to ${r}`);
    assert.doesNotMatch(e.body.join(" "), /undefined|NaN|\[object/, `${id} reads cleanly`);
  }
  const below = all.find((x) => x.id === "ways:below").body.join(" ");
  for (const r of [...UNDERWORLDS, ...HEAVENS]) for (const f of r.floors) assert.ok(below.includes(f.keeper), f.keeper);
  const outer = all.find((x) => x.id === "ways:outer").body.join(" ");
  for (const g of OUTER_GODS) assert.ok(outer.includes(g.name), g.name);
  assert.match(all.find((x) => x.id === "faq:unmake").body.join(" "), /god outside/);
  const ask = readFileSync("crates/kakusei-core/src/assistant/mod.rs", "utf8");
  assert.match(ask, /Since 0\.37 every world has its own underworld and heaven/);
  assert.match(ask, /never a keeper's or a god's words/);
  const rs = readFileSync("crates/kakusei-core/src/life.rs", "utf8");
  for (const k of ["underworldFloors", "heavenTiers", "outerGodBeaten", "worldsUnmadeTowardCrown", "godOfAllWorlds", "timesCrowned"]) assert.ok(rs.includes(`"${k}"`), k);
});
