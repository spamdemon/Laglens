// Kakusei Life 0.34: every people on one budget, more forms, and what came with them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newLife } from "../src/life/engine.ts";
import { FORMS, formFits, nextForms } from "../src/life/forms.ts";
import { BUDGET, BUDGET_SLACK, fightWorth, lifeWorth, spends } from "../src/life/budget.ts";
import { PEOPLE_GROWTH, peopleGrowth } from "../src/life/mult.ts";
import { presencePoints } from "../src/life/systems.ts";
import { healPoints, lifeFx } from "../src/life/skills.ts";
import { WORLDS } from "../src/life/worlds/index.ts";

// ------------------------------------------------------------------ one budget

test("every people spends the same budget, give or take the slack, and none grows past ×1.3", () => {
  const all = spends();
  assert.ok(all.length >= 19, `${all.length} peoples`);
  for (const p of all) assert.ok(Math.abs(p.total - BUDGET) <= BUDGET_SLACK, `${p.key} spends ${p.total}`);
  for (const g of PEOPLE_GROWTH) assert.ok(g.x >= 1.1 && g.x <= 1.3, `${g.key} ×${g.x}`);
  // The Star-born still surge most, but no longer grow ×1.5 and ×1.08 a surge.
  const star = peopleGrowth({ world: "tenka", race: "star" });
  assert.ok(star.x <= 1.3 && star.surge <= 0.06);
  // Humans were the weakest everywhere (×1); now they grow like a people of their own, the living of the Shore too.
  assert.ok(peopleGrowth({ world: "valleys", race: "human" }).x > 1);
  assert.equal(peopleGrowth({ world: "shore", race: "living" }).x, peopleGrowth({ world: "valleys", race: "human" }).x);
});

test("presence and healing written as a share now count: 20% presence is 20 points, healing 20% faster is 6 health", () => {
  assert.equal(presencePoints(0.2), 20);
  assert.equal(presencePoints(25), 25);
  assert.equal(presencePoints(undefined), 0);
  assert.equal(healPoints("heal", 0.2), 6);
  assert.equal(healPoints("heal", 6), 6);
  assert.equal(healPoints("money", 0.2), 0.2);
  // A greenfolk's Heartwood says "you heal 20% faster": it used to add a fifth of a point.
  const l = newLife({ world: "tenka", seed: 3401, start: "custom", race: "tenka:green", picks: [] }).life;
  const before = lifeFx(l, "heal");
  l.abilities.push({ id: "f-heartwood", lv: 1, xp: 0 });
  assert.ok(lifeFx(l, "heal") - before >= 2, `heartwood heals ${lifeFx(l, "heal") - before}`);
});

// ------------------------------------------------------------------ more forms

test("every people has three roads of forms (humans four) and two deathless forms; every id and name is its own", () => {
  const ids = new Set();
  const names = new Set();
  for (const f of FORMS) {
    assert.ok(!ids.has(f.id), `duplicate form ${f.id}`);
    assert.ok(!names.has(f.name), `duplicate form name ${f.name}`);
    ids.add(f.id);
    names.add(f.name);
    for (const k of ["blurb", "combat", "life", "limit", "needs"]) assert.ok(f[k]?.length > 3, `${f.id} needs ${k}`);
    if (f.stage === 2) assert.ok(FORMS.some((g) => g.id === f.after && g.stage === 1), `${f.id} grows out of a first form`);
  }
  for (const w of WORLDS)
    for (const r of w.races) {
      const mine = FORMS.filter((f) => !f.of.includes("hybrid") && formFits({ world: w.id, race: r.id }, f));
      const human = r.id === "human" || r.id === "living";
      assert.equal(mine.filter((f) => f.stage === 1).length, human ? 4 : 3, `${w.id}/${r.id} first forms`);
      assert.equal(mine.filter((f) => f.stage === 2).length, human ? 4 : 3, `${w.id}/${r.id} second forms`);
      assert.equal(mine.filter((f) => f.stage === 3).length, 2, `${w.id}/${r.id} deathless forms`);
    }
  const hybrid = FORMS.filter((f) => f.of.includes("hybrid"));
  assert.deepEqual([1, 2, 3].map((s) => hybrid.filter((f) => f.stage === s).length), [3, 3, 2]);
});

test("forms are worth about the same at each stage: a first about a tenth, a second about a sixth, a deathless a fifth", () => {
  const BAND = { 1: [0.03, 0.17], 2: [0.06, 0.24], 3: [0.12, 0.28] };
  for (const f of FORMS) {
    const v = fightWorth(f.fx) + lifeWorth(f.lx);
    const [lo, hi] = BAND[f.stage];
    assert.ok(v >= lo && v <= hi, `${f.id} (stage ${f.stage}) is worth ${v.toFixed(3)}`);
  }
});

test("the new forms open like the old ones: a tengu who trains body and control can take Feather-Blade, then Gale-Sword", () => {
  const l = newLife({ world: "valleys", seed: 3402, start: "custom", race: "valleys:tengu", picks: [] }).life;
  l.age = 20;
  l.stats.body = l.stats.control = 60;
  assert.ok(nextForms(l).some((f) => f.id === "f-feather-blade"));
  l.abilities.push({ id: "f-feather-blade", lv: 1, xp: 0 });
  assert.deepEqual(nextForms(l).map((f) => f.id), ["f-gale-sword"]);
  // Humans have a fourth road: Wayworn, then Far-Walker.
  const h = newLife({ world: "wilds", seed: 3403 }).life;
  assert.ok(FORMS.some((f) => f.id === "f-wayworn" && formFits(h, f)) || h.race !== "human");
});

// ------------------------------------------------------------------ sealing (since 0.34)

import { act, actions, ageUp, choose, run, takeSpoils, universal } from "../src/life/engine.ts";
import { artNeeded, BEING_ART, breakOdds, canSeal, GOD_ART, PAGE_ART, PAGE_CAP, roomFor, SELF_ART, SELF_CAP, sealKind, sealMult, shareOf } from "../src/life/sealing.ts";
import { crossing, LAST_HOUR, onRoad, PACT_CAP, pactPower, roadEnds, ROADS, termsOf } from "../src/life/undying.ts";
import { kitFor } from "../src/life/systems.ts";
import { gainFx } from "../src/life/skills.ts";

const tomeLife = (art = PAGE_ART) => {
  const l = newLife({ world: "grimoire", seed: 3410, year: 400 }).life;
  l.age = 30;
  l.ap = 40;
  l.pending = null;
  if (!l.traits.includes("tome")) l.traits.push("tome");
  l.seals = { art, talismans: [], opened: [] };
  return l;
};
const spoil = (o = {}) => ({ foe: "a mountain bandit", power: 0.9, moves: [], skills: [], absorb: false, devour: false, ...o });
/** Sealing is a chance: every miss makes the next likelier. */
const sealUntil = (l, how, sp = spoil()) => {
  for (let i = 0; i < 40; i++) {
    const t = structuredClone(l);
    t.spoils = sp;
    t.rng = 9100 + i;
    t.stats.health = 100;
    const r = takeSpoils(t, `seal:${how}`).life;
    if ((r.sealed ?? []).length > (l.sealed ?? []).length) return r;
    l = r;
  }
  assert.fail(`never sealed (${how})`);
};

test("seal anyone you beat: into your grimoire with Page-Binding, or into yourself with Body-Binding", () => {
  let l = tomeLife(PAGE_ART);
  assert.equal(canSeal(l, spoil(), "page"), true);
  assert.equal(canSeal(l, spoil(), "self"), `Needs seal arts ${SELF_ART}`);
  const k = l.karma ?? 0;
  l = sealUntil(l, "page");
  const s = l.sealed[0];
  assert.deepEqual([s.how, s.kind, s.name], ["page", "person", "a mountain bandit"]);
  assert.equal(l.karma, k - 10, "sealing a person is a prison");
  assert.ok(sealMult(l) > 1 && sealMult(l) <= 1 + PAGE_CAP);
  // No grimoire, no pages.
  const bare = newLife({ world: "tenka", seed: 3411 }).life;
  bare.seals = { art: 100, talismans: [], opened: [] };
  assert.equal(canSeal(bare, spoil(), "page"), "Needs a grimoire or a tome to bind them into");
  assert.equal(canSeal(bare, spoil(), "self"), true);
  // Freeing them gives karma back.
  const free = actions(l).find((a) => a.id === `sealed:free:${s.id}`);
  assert.ok(free);
  const f = act(l, free.id).life;
  assert.equal(f.sealed.length, 0);
  assert.equal(f.karma, l.karma + 5);
});

test("what it takes: room by seal arts, higher beings 15 more, a god 90; Death and a pact's champion never", () => {
  const l = tomeLife(PAGE_ART);
  assert.equal(roomFor(l, "page"), 2);
  assert.equal(roomFor(l, "self"), 1);
  l.seals.art = 100;
  assert.equal(roomFor(l, "page"), 5);
  assert.equal(roomFor(l, "self"), 3);
  const demon = spoil({ foe: "the Brand Fiend", tags: ["demon", "flesh"] });
  assert.equal(sealKind(demon), "being");
  assert.equal(artNeeded("page", "being"), PAGE_ART + BEING_ART);
  assert.equal(artNeeded("self", "god"), GOD_ART);
  assert.equal(sealKind(spoil({ foe: "the avatar of Odin", tags: ["divine"] })), "god");
  assert.equal(sealKind(spoil({ foe: "a grey wolf", animal: true })), "beast");
  l.seals.art = 60;
  assert.equal(canSeal(l, demon, "self"), `Needs seal arts ${SELF_ART + BEING_ART} for a higher being`);
  assert.equal(canSeal(l, spoil({ foe: LAST_HOUR.name }), "page"), "The Last Hour can't be sealed");
  assert.equal(canSeal(l, spoil({ foe: "the Brand Fiend's champion" }), "page"), "A pact's champion belongs to the demon");
  // Sealed in you is worth more than a page, and both top out.
  assert.ok(shareOf({ how: "self", power: 1 }) > shareOf({ how: "page", power: 1 }));
  const many = { sealed: Array.from({ length: 9 }, (_, i) => ({ how: i % 2 ? "self" : "page", power: 1.5 })) };
  assert.equal(Math.round(sealMult(many) * 1000) / 1000, Math.round((1 + PAGE_CAP + SELF_CAP) * 1000) / 1000);
  // A stronger one tries harder to get out, and better seals hold it.
  const strong = { power: 1.4 };
  l.seals.art = 50;
  const lo = breakOdds(l, strong);
  l.seals.art = 100;
  assert.ok(breakOdds(l, strong) < lo && lo <= 0.15);
});

test("a demon sealed inside you bargains: a pact on the terms you choose", () => {
  let l = tomeLife(100);
  l = sealUntil(l, "self", spoil({ foe: "the Brand Fiend", tags: ["demon", "flesh"], power: 1.1 }));
  const s = l.sealed[0];
  assert.equal(s.being, "brand-fiend");
  const id = `pact:sealed:${s.id}`;
  assert.ok(actions(l).some((a) => a.id === id));
  l = act(l, id).life;
  assert.equal(l.pending?.event, "pact-terms");
  l = choose(l, "blade").life;
  assert.deepEqual([l.pact.kind, l.pact.terms, l.pact.with], ["pact", "blade", `sealed:${s.id}`]);
  assert.equal(pactPower(l), 0, "a blade adds no power of its own");
  // It fights beside you against a being, not in a brawl.
  const kitBeing = kitFor(l, { name: "the Chain Marquis", rating: 2000, tags: ["demon"] }, {});
  const kitBrawl = kitFor(l, { name: "a drunk", rating: 10 }, {});
  assert.ok(kitBeing.dealt > kitBrawl.dealt);
  assert.ok(kitBeing.notes.some((n) => /fights beside you/.test(n)));
});

test("pact terms: power gives twice the base at once and a tithe, years grow knot by knot, and none passes +30%", () => {
  const l = tomeLife();
  l.pact = { with: "chain-marquis", kind: "pact", knots: 10, since: 20 };
  assert.equal(termsOf(l), "years", "a pact from before 0.34 is on the terms of years");
  assert.equal(pactPower(l), PACT_CAP, "ten knots of a third-floor demon hit the cap");
  l.pact = { with: "cinder-imp", kind: "pact", knots: 0, since: 20, terms: "power" };
  assert.equal(Math.round(pactPower(l) * 1000), 150);
  assert.ok(!actions(l).some((a) => a.id === "pact:duel"), "no duels on the terms of power");
  l.money = 1000;
  let t = l;
  for (let y = 0; y < 3 && t.alive; y++) {
    t.pending = null;
    t = ageUp(t).life;
  }
  assert.ok(t.money < 1000 || !t.alive, "the tithe is taken every year");
});

// ------------------------------------------------------------------ one road at a time, and the Last Hour

test("one road at a time: a road ends in the Last Hour, and crossing lets the old road go", () => {
  let l = tomeLife();
  l.undying = { roads: ["blood"], since: 40 };
  l.hidden = { in: "lake", safe: 55, since: 30 };
  l = run(l, (c) => roadEnds(c, "pact", "Ten knots tied.")).life;
  assert.equal(crossing(l), "pact");
  const a = actions(l).find((x) => x.id === "cross:pact");
  assert.ok(a, "the Last Hour waits on the Undying tab");
  assert.match(a.blurb, /Crossing lets the Blood road and your hidden death/);
  let crossed;
  for (let i = 0; i < 80 && !crossed; i++) {
    const t = structuredClone(l);
    t.rng = 4400 + i;
    t.flags.lastHour = undefined;
    const r = act(t, "cross:pact").life;
    if (r.alive && onRoad(r, "pact")) crossed = r;
  }
  assert.ok(crossed, "won the Last Hour sooner or later");
  assert.deepEqual(crossed.undying.roads, ["pact"]);
  assert.equal(crossed.hidden, undefined);
  assert.equal(crossing(crossed), undefined);
  // The Last Hour is at least as strong as you.
  assert.ok(ROADS.every((r) => r.steps.at(-1).label.includes("Last Hour")));
  assert.ok(universal(l) > 0);
});

test("the Blood road's price: body training gives 10% less", () => {
  const l = tomeLife();
  const before = gainFx(l, "body");
  l.undying = { roads: ["blood"], since: 40 };
  assert.equal(Math.round((before - gainFx(l, "body")) * 100), 10);
  assert.equal(gainFx(l, "mind"), gainFx({ ...l, undying: undefined }, "mind"));
});
