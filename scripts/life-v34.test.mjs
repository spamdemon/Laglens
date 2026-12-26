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
