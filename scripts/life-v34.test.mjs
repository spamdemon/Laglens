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

// ------------------------------------------------------------------ becomings

import { BECOMINGS, becomeKind, becomingFor, becomingMult, HEAD, HEAD_MULT, lordOf, RANK_MULT, RISE_MERIT, CHALLENGE_TIER } from "../src/life/becomings.ts";
import { BIRTHS } from "../src/life/origins.ts";
import { choose as pick, rating, run as runLife, world as worldOf } from "../src/life/engine.ts";
import { SAMPLE_LIFE } from "../src/life/sample-life.ts";

/** Answers whatever else the year asks (the first option) until a becoming question waits, or gives up. */
const toBecoming = (l, years = 8) => {
  for (let i = 0; i < years * 6 && l.alive; i++) {
    if (l.pending?.event === "becoming") return l;
    if (l.battle || l.spoils) l = { ...l, battle: null, spoils: null };
    else if (l.pending) l = pick(l, l.pending.options[0].id).life;
    else l = ageUp(l).life;
  }
  return l;
};
const ask = (l, step, data = {}) => ({ ...structuredClone(l), pending: { event: "becoming", text: "", options: [], data: { step, ...data } } });
const kin = (w, rank = 0, base = structuredClone(SAMPLE_LIFE)) => {
  const l = w === base.world ? base : newLife({ world: w, seed: 3440 }).life;
  return runLife(l, (c) => becomeKind(c, becomingFor(w), "called", rank)).life;
};

test("every world has a kind of its own with one head and four ranks, in Kakusei's own words", () => {
  assert.equal(BECOMINGS.length, WORLDS.length);
  assert.deepEqual(new Set(BECOMINGS.map((b) => b.world)), new Set(WORLDS.map((w) => w.id)));
  assert.equal(new Set(BECOMINGS.map((b) => b.lord.name)).size, BECOMINGS.length);
  for (const b of BECOMINGS) {
    assert.equal(new Set(b.ranks).size, 4, b.world);
    assert.equal(b.price.length, 4);
    assert.equal(b.scenes.length, 3);
    assert.ok(b.summons.length >= 3 && b.call && b.born && b.take && b.end && b.lord.jp && b.jp, b.world);
    const all = JSON.stringify(b).toLowerCase();
    for (const no of ["muzan", "kibutsuji", "upper moon", "lower moon", "hashira", "akatsuki", "sukuna", "ghoul", "kagune", "hollow", "aizen", "quirk", "jinchuriki", "chakra", "special grade", "one-eyed king", "chimera", "hakai", "beerus", "all for one"])
      assert.ok(!all.includes(no), `${b.world} says "${no}"`);
  }
});

test("the head calls you in person: kneel and you're one of them, the head a person you know; refuse and they remember", () => {
  const l = newLife({ world: "lantern", seed: 3441 }).life;
  l.age = 18;
  l.flags["kind:born"] = 1;
  l.flags["call:again:lantern"] = l.birthYear + 19;
  const asked = toBecoming(l, 2);
  assert.equal(asked.pending?.data?.step, "call", "Sōen came");
  assert.match(asked.pending.text, /Sōen/);
  const lord = lordOf(asked, becomingFor("lantern"));
  assert.ok(lord && lord.role === "lord" && lord.alive, "met as a person");
  const knelt = pick(asked, "kneel").life;
  assert.equal(knelt.becoming.world, "lantern");
  assert.equal(knelt.becoming.how, "called");
  assert.ok(knelt.traits.includes("demon"), "kneeling to the Twilight King makes you a demon");
  assert.ok(knelt.people.filter((p) => p.role === "lord").length === 1, "one head, met once");
  const no = pick(asked, "refuse").life;
  assert.equal(no.becoming, undefined);
  assert.equal(no.flags["spurned:lantern"], asked.birthYear + asked.age);
  assert.ok(lordOf(no, becomingFor("lantern")).bond < lord.bond);
});

test("the world's own turning binds you: a Lantern demon is the Twilight King's at once; the Marked are born to it a third of the time", () => {
  let l = newLife({ world: "lantern", seed: 3442 }).life;
  l.flags["kind:born"] = 1;
  l.traits.push("demon");
  for (let i = 0; i < 3 && !l.becoming; i++) l = l.pending ? pick(l, l.pending.options[0].id).life : ageUp(l).life;
  assert.equal(l.becoming?.how, "turned");
  assert.ok(BIRTHS.find((b) => b.id === "marked"));
  let born = 0;
  for (let s = 0; s < 30; s++) {
    let m = newLife({ world: "grey", seed: 3500 + s, how: "marked" }).life;
    assert.equal(m.flags.marked, 1);
    for (let i = 0; i < 4 && !m.flags["kind:born"]; i++) m = m.pending ? pick(m, m.pending.options[0].id).life : ageUp(m).life;
    if (m.becoming) {
      born++;
      assert.equal(m.becoming.how, "born");
      assert.ok(m.origin === "half" || m.origin === "hungerborn", "born to the masked: hungry");
    }
  }
  assert.ok(born >= 4 && born <= 18, `${born} of 30 born to it`);
});

test("growth by rank, inside the rating: ×1.05 to ×1.24, the head ×1.4", () => {
  const plain = structuredClone(SAMPLE_LIFE);
  const w = worldOf(plain.world);
  const base = rating(plain, w);
  for (const r of [0, 1, 2, 3]) {
    const l = { ...structuredClone(plain), becoming: { world: "tenka", rank: r, how: "called", since: 17, merit: 0, favour: 0, scene: 0 } };
    assert.ok(Math.abs(rating(l, w) / base - RANK_MULT[r]) < 1e-9, `rank ${r}`);
  }
  assert.equal(becomingMult({ becoming: { rank: HEAD } }), HEAD_MULT);
  assert.ok(RANK_MULT.every((m, i) => i === 0 || m > RANK_MULT[i - 1]) && HEAD_MULT > RANK_MULT[3]);
});

test("serve and live with them: summons for merit, scenes for merit or a weakness, an audience a year", () => {
  let l = kin("tenka");
  assert.equal(l.becoming.rank, 0);
  const lord = lordOf(l, becomingFor("tenka"));
  assert.equal(lord.name, "Shūen");
  // Don't go, and the head notices.
  const stayed = pick(ask(l, "summons", { n: 0 }), "stay").life;
  assert.equal(stayed.becoming.favour, l.becoming.favour - 15);
  // A scene: loyal is merit and favour; defy keeps a weakness (the head 5% weaker if you ever face them).
  const loyal = pick(ask(l, "scene", { n: 0 }), "loyal").life;
  assert.deepEqual([loyal.becoming.merit, loyal.becoming.scene, loyal.becoming.favour], [1, 1, l.becoming.favour + 12]);
  const defy = pick(ask(l, "scene", { n: 0 }), "defy").life;
  assert.equal(defy.flags["weak:tenka"], 1);
  // No "time with" the head: an audience, once a year.
  assert.ok(!actions(l).some((a) => a.id === `person:${lord.id}:time`));
  const aud = actions(l).find((a) => a.id === `person:${lord.id}:audience`);
  assert.equal(aud?.can, true);
  const after = act(l, aud.id).life;
  assert.equal(after.becoming.favour, l.becoming.favour + 6);
  assert.equal(actions(after).find((a) => a.id === aud.id).can, "Once a year");
});

test("rise a rank with merit and strength; every rank has its price", () => {
  const l = kin("tenka");
  const rise = () => actions(l).find((a) => a.id === "becoming:rise");
  assert.equal(rise().can, `Merit 0 of ${RISE_MERIT[1]}`);
  l.becoming.merit = RISE_MERIT[1];
  assert.equal(rise().can, true);
  let won;
  for (let i = 0; i < 30 && !won; i++) {
    const t = structuredClone(l);
    t.rng = 9400 + i;
    t.stats.health = 100;
    const r = act(t, "becoming:rise").life;
    if (r.becoming?.rank === 1) won = r;
  }
  assert.ok(won, "rose");
  assert.equal(won.becoming.merit, 0);
  assert.equal(won.karma, (l.karma ?? 0) - 3, "the price of the second rank: karma −3");
});

test("face the head: take the power and be the head of your kind, or end it (the Twilight King's demons die with him)", () => {
  // From outside, tier 8; from inside, the last rank.
  const out = structuredClone(SAMPLE_LIFE);
  const face = actions(out).find((a) => a.id === "becoming:challenge");
  // Since 0.40 the reason says the power it needs and yours (and the wall, when the wall is what holds you).
  assert.ok(face && (face.can === true || new RegExp(`^Needs power ${CHALLENGE_TIER} of 10 \\(you're [0-${CHALLENGE_TIER - 1}]\\)$`).test(face.can)), String(face?.can));
  const low = kin("tenka", 1);
  assert.equal(actions(low).find((a) => a.id === "becoming:challenge").can, "From Successor");
  // Take it.
  const took = pick(ask(kin("tenka", 3), "crown", { world: "tenka" }), "take").life;
  assert.equal(took.becoming.rank, HEAD);
  assert.equal(becomingMult(took), HEAD_MULT);
  assert.equal(lordOf(took, becomingFor("tenka")).alive, false);
  assert.equal(took.flags["lord:gone:tenka"], 1);
  assert.ok(!actions(took).some((a) => a.id === "becoming:challenge" || a.id === "becoming:rise"));
  // An outsider who takes it becomes the kind (a Lantern hunter who drinks the Twilight King's blood is a demon).
  const hunter = newLife({ world: "lantern", seed: 3443 }).life;
  const crowned = pick(ask(hunter, "crown", { world: "lantern" }), "take").life;
  assert.ok(crowned.traits.includes("demon"));
  assert.equal(crowned.becoming.how, "took");
  // End it: from outside, karma; one of his demons dies with him.
  const ended = pick(ask(hunter, "crown", { world: "lantern" }), "end").life;
  assert.equal(ended.alive, true);
  assert.equal(ended.karma, (hunter.karma ?? 0) + 10);
  assert.equal(ended.flags["lord:ended:lantern"], 1);
  const demon = pick(ask(kin("lantern", 3), "crown", { world: "lantern" }), "end").life;
  assert.equal(demon.alive, false, "every demon he made dies with him");
  // Another world's head: you're free of them, and still what you became.
  const free = pick(ask(kin("tenka", 3), "crown", { world: "tenka" }), "end").life;
  assert.equal(free.alive, true);
  assert.equal(free.becoming, undefined);
});

test("break with the head: keep your rank, no more summons or ranks, hunted; the head doesn't die of age", () => {
  const l = kin("tenka", 1);
  const br = actions(l).find((a) => a.id === "becoming:break");
  assert.equal(br.can, true);
  const r = act(l, br.id).life;
  assert.equal(r.becoming.rogue, true);
  assert.equal(r.becoming.rank, 1);
  assert.ok(!actions(r).some((a) => a.id === "becoming:rise"));
  // The Twilight King's blood is in his demons: tier 5 to break it, and it burns on the way out.
  const d = kin("lantern", 0);
  assert.match(actions(d).find((a) => a.id === "becoming:break").blurb, /health −30/);
  // A thousand-year head never dies of age.
  let old = kin("tenka");
  old.becoming.favour = 100;
  for (let i = 0; i < 6; i++) old = old.pending ? pick(old, old.pending.options[0].id).life : old.battle || old.spoils ? { ...old, battle: null, spoils: null } : ageUp(old).life;
  assert.equal(lordOf(old, becomingFor("tenka")).alive, true);
});

// ------------------------------------------------------------------ fixes found on the way

test("a reckoning fight that kills you is counted as lost (it was counted as neither)", async () => {
  const { newLife: nl, ageUp: up } = await import("../src/life/engine.ts");
  // The 0.33 hero who killed four Greek gods: on this seed Poseidon comes at 31 and kills them.
  let l = nl({ world: "grimoire", seed: 3301, year: 960 }).life;
  Object.assign(l, { age: 30, lived: 30, ap: 40, sp: 3, pending: null, foreign: 60000, karma: 50 });
  l.best.tier = 8;
  l.skills.fightiq = 60;
  for (const g of ["zeus", "hades", "athena", "hermes"]) l.flags[`slain:${g}`] = 1;
  for (let i = 0; i < 40 && l.alive; i++) {
    Object.assign(l, { pending: null, battle: null, spoils: null, wounds: [], conditions: [] });
    l.stats.health = 100;
    l = up(l).life;
  }
  const w = l.reckon.wrath.greek;
  assert.equal(w.won + w.lost, w.heat);
  if (!l.alive && /Poseidon/.test(l.cause ?? "")) assert.ok(w.lost >= 1);
});

// ------------------------------------------------------------------ the Codex's What's new

test("the Codex and the broadsheet carry 0.34 after 0.37, 0.36 and 0.35.2, and every link in it goes somewhere", async () => {
  const { codex, NEWS } = await import("../src/life/codex.ts");
  const all = codex();
  const ids = new Set(all.map((e) => e.id));
  // Since 0.36 its page leads (life-v36.test.mjs), then 0.35.2; 0.34 comes third.
  // Found by id, right after the update that followed it: positions shift with every update.
  const at034 = NEWS.findIndex((n) => n.id === "new:0.34");
  assert.ok(at034 > 0, "new:0.34 is in What's new, not first");
  assert.equal(NEWS[at034 - 1].id, "new:0.35.2");
  assert.equal(NEWS[at034].sub, undefined);
  assert.equal(all.filter((e) => e.sub === "Newest").length, 1);
  for (const r of NEWS[at034].related) assert.ok(ids.has(r), `new:0.34 links to ${r}`);
  const body = NEWS[at034].body.join(" ");
  assert.ok(body.includes(`${BUDGET} points`), "names the budget");
  assert.ok(body.includes(`+${Math.round(PACT_CAP * 100)}%`), "names the pact cap");
  assert.ok(body.includes(`${BECOMINGS.length} worlds`), "counts the worlds with a kind to become");
  assert.match(body, /Chess/);
});
