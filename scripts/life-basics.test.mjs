// node --test scripts/ : Kakusei Life 0.21, the basics: race evolutions, the
// Codex, anomaly and virtue-and-vice skills, family names, the advisor mind,
// strain, and devouring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_NAME_GIFTS, HOUSES, nameGift, nameRarity } from "../src/life/names.ts";
import { PERKS } from "../src/life/legacy.ts";
import { gateGifts } from "../src/life/starts.ts";
import { populationTier } from "../src/life/systems.ts";
import { tierOf } from "../src/life/core.ts";
import { act, actions, apFor, choose, newLife, run, spFor, WORLDS } from "../src/life/engine.ts";
import { adviceFor, ANOMALY_RULES, askDevour, counselYear, DEVOUR_EVENT, omen, storyProgress, storyYear } from "../src/life/story.ts";
import { LIGHTS, SHADOWS, STORY_MARKS } from "../src/life/skills-story.ts";
import { abilityDef, EVOLUTIONS, lifeFx, strainers, strainOf } from "../src/life/skills.ts";
import { FORMS, formFits, formsOf, nextForms } from "../src/life/forms.ts";
import { codex, relatedOf, searchCodex } from "../src/life/codex.ts";

const born = (o = {}) => newLife({ world: "tenka", seed: 4242, year: 900, ...o }).life;

test("every people of every world, and hybrids, can evolve: two first forms, each with a second", () => {
  const peoples = [...new Set(WORLDS.flatMap((w) => w.races.map((r) => `${w.id}/${r.id}`)))];
  for (const key of peoples) {
    const [world, race] = key.split("/");
    const first = FORMS.filter((f) => f.stage === 1 && formFits({ world, race }, f));
    assert.ok(first.length >= 2, `${key} has ${first.length} first forms`);
    for (const f of first) assert.ok(FORMS.some((g) => g.stage === 2 && g.after === f.id), `${f.id} grows into a second form`);
  }
  const hybrid = FORMS.filter((f) => f.stage === 1 && formFits({ world: "tenka", race: "human+green" }, f));
  assert.ok(hybrid.some((f) => f.of.includes("hybrid")), "hybrids have forms of their own");
  assert.ok(hybrid.some((f) => !f.of.includes("hybrid")), "and their peoples' forms");
  for (const f of FORMS) {
    assert.equal(abilityDef(f.id)?.kind, "race", f.id);
    if (f.after) assert.equal(FORMS.find((g) => g.id === f.after)?.stage, 1, f.id);
  }
});

test("evolving: the needs are checked, one first form only, and then its second form opens", () => {
  let l = born();
  l.race = "human";
  l.age = 20;
  l.ap = 4;
  l.stats.body = 40;
  const tempered = () => actions(l).find((a) => a.id === "form:f-tempered");
  assert.match(String(tempered().can), /Needs: Body 60/);
  l.stats.body = 62;
  l.wins = 12;
  assert.equal(tempered().can, true);
  l = act(l, "form:f-tempered").life;
  assert.deepEqual(formsOf(l).map((f) => f.id), ["f-tempered"]);
  assert.deepEqual(nextForms(l).map((f) => f.id), ["f-unbroken"]);
  assert.equal(actions(l).find((a) => a.id === "form:f-lucid"), undefined, "one first form a life");
  // Too young.
  const kid = born();
  kid.race = "human";
  kid.age = 10;
  assert.equal(actions(kid).find((a) => a.id === "form:f-tempered")?.can, "From age 15");
});

test("the Codex: every related link leads somewhere, plus Evolutions, What's new and Questions", () => {
  const all = codex(null);
  const ids = new Set(all.map((e) => e.id));
  assert.equal(ids.size, all.length, "ids are unique");
  for (const e of all) for (const r of e.related ?? []) assert.ok(ids.has(r), `${e.id} links to missing ${r}`);
  assert.equal(all.filter((e) => e.cat === "Evolutions").length, FORMS.length);
  assert.ok(all.filter((e) => e.cat === "What's new").length >= 4);
  assert.ok(all.filter((e) => e.cat === "Questions").length >= 10);
  const people = all.find((e) => e.id === "race:tenka/green");
  assert.ok(relatedOf(all, people).some((e) => e.cat === "Evolutions"), "a people links to its forms");
  assert.match(people.body.join(" "), /Evolves from age 15 into Heartwood or Thornkin/);
  const l = born();
  l.abilities.push({ id: "f-heartwood", lv: 1, xp: 0 });
  assert.equal(codex(l).find((e) => e.id === "form:f-heartwood").known, true);
  assert.ok(searchCodex(all, "free", "Questions").some((e) => e.id === "faq:free"));
});

test("anomalies open once their conditions are met, by a fixed omen, and the soul carries them", () => {
  for (const r of ANOMALY_RULES) {
    const d = abilityDef(r.id);
    assert.equal(d.from[0], "anomaly", r.id);
    assert.equal(d.soul, true, r.id);
  }
  // The omen is the same every time for the same life and year.
  const l = born();
  assert.equal(omen(l, "ink-blot"), omen(structuredClone(l), "ink-blot"));
  // Back from the brink 3 times: within a few dozen years the page is skipped.
  let got = false;
  for (let age = 20; age < 80 && !got; age++) {
    const x = structuredClone(l);
    x.age = age;
    x.flags.brinks = 3;
    const r = run(x, (c) => storyYear(c));
    got = r.life.abilities.some((a) => a.id === "skipped-page");
    if (got) assert.ok(r.lines.some((t) => /doesn't add up/.test(t.text ?? t)), "the story says so");
  }
  assert.ok(got);
  // Without the condition it never opens.
  for (let age = 20; age < 80; age++) {
    const x = structuredClone(l);
    x.age = age;
    assert.ok(!run(x, (c) => storyYear(c)).life.abilities.some((a) => a.id === "skipped-page"));
  }
});

test("the Seven Lights and Seven Shadows: deeds earn them, opposites push out, and sets give a bonus", () => {
  assert.equal(LIGHTS.length, 7);
  assert.equal(SHADOWS.length, 7);
  for (const m of STORY_MARKS) assert.equal(STORY_MARKS.find((x) => x.id === m.opposite)?.opposite, m.id, `${m.id} pairs both ways`);
  let l = born();
  l.age = 20;
  l.money = 100;
  l.ap = 20;
  for (let i = 0; i < 6; i++) l = act({ ...l, sp: 3 }, "deed:help").life;
  assert.equal(l.flags["mark:kind"], 6);
  const year = (x) => run(x, (c) => storyYear(c)).life;
  l = year(l);
  assert.ok(l.abilities.some((a) => a.id === "open-hand"), "six kind deeds: Open Hand");
  // Cruelty can't take hold while kindness is there, until it's done twice as often.
  l.flags["mark:cruel"] = 4;
  l = year(l);
  assert.ok(!l.abilities.some((a) => a.id === "iron-heel"));
  l.flags["mark:cruel"] = 8;
  l = year(l);
  assert.ok(l.abilities.some((a) => a.id === "iron-heel"));
  assert.ok(!l.abilities.some((a) => a.id === "open-hand"), "Iron Heel pushed Open Hand out");
  // Three Lights at once is a set.
  const s = born();
  s.age = 30;
  s.flags["mark:give"] = 5;
  s.flags["mark:mercy"] = 3;
  s.flags["mark:honest"] = 3;
  const t = year(s);
  for (const id of ["shared-bread", "spared-blade", "clear-spring", "three-lights"]) assert.ok(t.abilities.some((a) => a.id === id), id);
  assert.equal(storyProgress(t).filter((r) => r.held && r.side === "light").length, 3);
  assert.ok(t.abilities.some((a) => a.id === "long-sleep"), "30 and never trained: Long Sleep");
});

test("action points by age (1, 2, 4 from 13, 6 from 18) and social points apart, and skills that add one", () => {
  const at = (age) => {
    const l = born();
    l.age = age;
    l.wounds = [];
    l.conditions = [];
    return l;
  };
  assert.deepEqual([1, 5, 8, 12, 13, 17, 18, 40].map((a) => apFor(at(a))), [1, 1, 2, 2, 4, 4, 6, 6]);
  assert.deepEqual([1, 8, 13, 30].map((a) => spFor(at(a))), [1, 2, 3, 3]);
  const l = at(30);
  l.abilities.push({ id: "doubled-line", lv: 1, xp: 0 }, { id: "open-hand", lv: 1, xp: 0 });
  assert.equal(apFor(l), 7);
  assert.equal(spFor(l), 4);
  // Social actions spend social points, and the rest spend action points.
  let x = at(20);
  x.ap = 6;
  x.sp = 1;
  x.money = 50;
  x = act(x, "deed:help").life;
  assert.equal(x.sp, 0);
  assert.equal(x.ap, 6);
  assert.equal(actions(x).find((a) => a.id === "deed:give").can, "No social points left this year");
  assert.equal(actions(x).find((a) => a.id === "train-body").can, true);
});

test("family names: a rarity and a fixed gift, an old house now and then, passed down to heirs, never bought", () => {
  for (const w of WORLDS) for (const n of w.names.family) assert.ok(["common", "uncommon", "rare"].includes(nameRarity(n)), n);
  assert.equal(nameRarity(HOUSES.tenka.mythic), "mythic");
  assert.equal(nameGift("Ishida")?.id, nameGift("Ishida")?.id);
  for (const g of ALL_NAME_GIFTS) assert.equal(abilityDef(g.id)?.from[0], "family", g.id);
  // Every life has exactly its name's gift.
  let houses = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const { life } = newLife({ world: "grimoire", seed, year: 500 });
    const gifts = life.abilities.filter((a) => abilityDef(a.id)?.from.includes("family"));
    assert.equal(gifts.length, 1, `seed ${seed}`);
    assert.equal(gifts[0].id, nameGift(life.family).id);
    if (Object.values(HOUSES.grimoire).includes(life.family)) houses++;
  }
  assert.ok(houses >= 3 && houses <= 40, `${houses} of 600 born into an old house`);
  // Nothing in the game sells a name.
  for (const p of PERKS) assert.ok(!/surname|family name|last name|\bname\b/i.test(`${p.name} ${p.blurb}`), `the stall sells no names: ${p.id}`);
});

test("the inner voice: advice every few years, practice on its own after ten, and a mind of its own at the top", () => {
  let { life } = newLife({ world: "grimoire", seed: 11, year: 500 });
  life = { ...life, age: 20, abilities: [...life.abilities, { id: "inner-scribe", lv: 3, xp: 0 }, { id: "quick-hands", lv: 1, xp: 0 }] };
  const lines = [];
  for (let i = 0; i < 12; i++) {
    const r = run(life, (c) => counselYear(c));
    life = r.life;
    lines.push(...r.lines.map((x) => x.text));
  }
  assert.equal(life.flags.counsel, 12);
  assert.ok(lines.filter((t) => t.startsWith("Inner Scribe: \"")).length >= 4, "it speaks every few years");
  assert.ok(lines.some((t) => /practises your skills while you sleep/.test(t)));
  assert.ok(life.abilities.some((a) => a.id !== "inner-scribe" && a.xp > 0), "it trained a skill on its own");
  assert.equal(typeof adviceFor(life), "string");
  // Its last step: Second Self.
  const evo = EVOLUTIONS.find((e) => e.into === "second-self");
  assert.equal(evo.from, "thousand-year-mind");
  assert.ok(!evo.test({ ...life, stats: { ...life.stats, mind: 99 }, flags: { ...life.flags, counsel: 10 } }));
  assert.ok(evo.test({ ...life, stats: { ...life.stats, mind: 99 }, flags: { ...life.flags, counsel: 25 } }));
  assert.equal(abilityDef("second-self").lx.ap, 1);
});

test("skill strain: a skill far above your rank costs breath and healing until your rank or mind catches up", () => {
  const { life } = newLife({ world: "grimoire", seed: 3, year: 500 });
  const weak = { ...life, age: 20, best: { tier: 1, rating: 10 }, stats: { ...life.stats, mind: 10 }, abilities: [...life.abilities, { id: "devourer", lv: 1, xp: 0 }, { id: "thousand-year-mind", lv: 1, xp: 0 }] };
  assert.deepEqual(strainers(weak).map((s) => s.id), ["thousand-year-mind"]);
  assert.equal(strainOf(weak), 3);
  assert.ok(lifeFx(weak, "heal") < lifeFx({ ...weak, best: { tier: 4, rating: 120 } }, "heal"));
  assert.equal(strainOf({ ...weak, stats: { ...weak.stats, mind: 80 } }), 0, "a trained mind bears it");
  assert.equal(strainOf({ ...weak, best: { tier: 4, rating: 120 } }), 0, "your rank caught up");
  // Your people's and your name's gifts never strain you.
  for (const g of ALL_NAME_GIFTS) assert.equal(strainOf({ ...weak, abilities: [{ id: g.id, lv: 1, xp: 0 }] }), 0);
});

test("devour or absorb: you choose, and devouring costs karma", () => {
  const { life } = newLife({ world: "grimoire", seed: 5, year: 500 });
  const base = { ...life, age: 20, karma: 0 };
  let r = run(base, (c) => askDevour(c, "a duelist", "quick-hands"));
  assert.equal(r.life.pending.event, "devour");
  assert.deepEqual(r.life.pending.options.map((o) => o.id), ["absorb", "devour", "release"]);
  const absorbed = choose(r.life, "absorb").life;
  assert.ok(absorbed.abilities.some((a) => a.id === "quick-hands"));
  assert.ok(absorbed.karma > 0);
  const devoured = choose(r.life, "devour").life;
  assert.equal(devoured.abilities.find((a) => a.id === "quick-hands").lv, 3);
  assert.ok(devoured.karma < 0);
  assert.equal(devoured.flags.devoured, 1);
  const released = choose(r.life, "release").life;
  assert.ok(!released.abilities.some((a) => a.id === "quick-hands"));
  // It never comes up at random.
  assert.equal(DEVOUR_EVENT.weight, 0);
});

test("fair fights: the people you meet come from the world, not from how strong you are", () => {
  // Most people are ordinary; very few are strong.
  const tiers = Array.from({ length: 2000 }, (_, i) => populationTier((i + 0.5) / 2000, 0.5));
  const share = (f) => tiers.filter(f).length / tiers.length;
  assert.ok(share((t) => t <= 3) > 0.65, "most are tier 1 to 3");
  assert.ok(share((t) => t >= 8) < 0.06, "very few are tier 8 or more");
  // A weakling and a near-god meet the same bandits.
  const { life } = newLife({ world: "tenka", seed: 4, year: 900 });
  const weak = { ...life, age: 30 };
  const god = { ...life, age: 30, stats: { ...life.stats, body: 100, spirit: 100, control: 100, mind: 100 }, skills: Object.fromEntries(Object.keys(life.skills).map((k) => [k, 100])) };
  const meet = (l) => {
    const out = [];
    run(l, (c) => {
      for (let i = 0; i < 300; i++) out.push(tierOf(c.local().rating));
    });
    return out.reduce((a, b) => a + b, 0) / out.length;
  };
  assert.ok(Math.abs(meet(weak) - meet(god)) < 0.6, `${meet(weak)} vs ${meet(god)}`);
  let gt;
  run(god, (c) => (gt = c.tier()));
  assert.ok(gt >= 6, `the near-god is tier ${gt}`);
  assert.ok(meet(god) < 4, "a random bandit is still a bandit");
});

test("speed and killing blows: a faster foe who hits for more than your whole body kills you; a slower one doesn't get the chance", () => {
  const { life } = newLife({ world: "grimoire", seed: 9, year: 500 });
  const adult = { ...life, age: 25, abilities: life.abilities.filter((a) => !abilityDef(a.id)?.fx?.revive) };
  let mine;
  run(adult, (c) => (mine = c.rating()));
  const fast = { name: "a blur", rating: mine * 9, speed: 2.5, kind: "human" };
  const slow = { ...fast, name: "a giant", speed: 0.05 };
  let deaths = 0;
  let saw = false;
  for (let i = 0; i < 10; i++) {
    const r = run({ ...adult, rng: 100 + i * 7919 }, (c) => c.fight(fast, { lethal: 0, title: "test" }));
    if (!r.life.alive) deaths++;
    if (r.fights[0].rounds.some((x) => /more than any body could take/.test(x))) saw = true;
    assert.ok(r.fights[0].rounds.some((x) => /far faster than you/.test(x)));
  }
  assert.ok(saw && deaths >= 8, `${deaths} of 10 killed outright even with lethal 0`);
  for (let i = 0; i < 10; i++) {
    const r = run({ ...adult, rng: 200 + i * 7919 }, (c) => c.fight(slow, { lethal: 0, title: "test" }));
    assert.ok(r.life.alive, "lethal 0 and a slower foe: badly hurt, not dead");
  }
  // Sparring never kills.
  const r = run(adult, (c) => c.fight(fast, { lethal: 0, spar: true, title: "spar" }));
  assert.ok(r.life.alive);
});

test("the gate gives the gift you chose, even though the life has its own seed", () => {
  const gate = 424242;
  const offered = gateGifts(gate);
  for (const gift of offered) {
    const l = newLife({ world: "lantern", seed: 777, start: "isekai", isekai: { was: "boxer", end: "saved", gift, gate } }).life;
    assert.ok(l.abilities.some((a) => a.id === gift), gift);
    for (const other of offered.filter((x) => x !== gift)) assert.ok(!l.abilities.some((a) => a.id === other), `${other} wasn't chosen`);
  }
});
