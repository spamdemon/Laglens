// Kakusei Life 0.40: ten goal bots, one for each world, played to its end game, and what they found: a lock reason
// for a power above your world's wall now says the wall is in the way, and the three small worlds' own top stands in
// for rank SS on the Blood road. The dock's rules (pins, Again, the finder, watching an action) are here; the page,
// its keys and the layout fixes are in e2e/life.spec.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GOALS, describe, playGoal } from "./life-goals.mjs";
import { WORLDS } from "../src/life/worlds/index.ts";
import { WALLS, powerNeed } from "../src/life/walls.ts";
import { DEATHLESS_AT, DEATHLESS_FORMS, belowSS, deathlessReady } from "../src/life/deathless.ts";
import { ROADS } from "../src/life/undying.ts";
import { ceiling } from "../src/life/universe.ts";
import { act, actions, newLife } from "../src/life/engine.ts";
import { PIN_MAX, dockOf, findActions, remember, tabOf, togglePin, toggleWatch, viewOf, watchOpened } from "../src/life/dock.ts";
import { SAMPLE_LIFE } from "../src/life/sample-life.ts";
import { codex, NEWS } from "../src/life/codex.ts";

test("ten goal bots, one for each world, each with its own goal", () => {
  assert.equal(GOALS.length, 10);
  assert.deepEqual(GOALS.map((g) => g.world).sort(), WORLDS.map((w) => w.id).sort());
  assert.equal(new Set(GOALS.map((g) => g.id)).size, 10);
  for (const g of GOALS) {
    const l = newLife({ world: g.world, seed: 4001 }).life;
    assert.equal(g.done(l), false, `${g.id} isn't done at birth`);
    const p = g.progress(l);
    assert.ok(p.n >= 0 && p.n < p.of && p.line, `${g.id}: progress reads ${JSON.stringify(p)}`);
  }
});

test("the end game of every world is reachable: the bots get at least 8 of 10 goals in three lives each", () => {
  const reps = GOALS.map((g) => playGoal(g, { lives: 3, seed: 40 }));
  const lines = reps.map(describe).join("\n");
  const reached = reps.filter((r) => r.reached);
  assert.ok(reached.length >= 8, `only ${reached.length} of 10:\n${lines}`);
  for (const r of reps) {
    assert.ok(r.years > 0 && r.lives.length >= 1, `${r.goal} played`);
    // A year with more than a handful of questions is a year of pop-ups, not play.
    assert.ok(r.busiest <= 8, `${r.goal}: ${r.busiest} questions in one year`);
  }
  // Grey City's Blood road in a first life, on its own top (power 10 of 10) and under 2,000 on the one ladder.
  const grey = reps.find((r) => r.world === "grey");
  assert.equal(grey.reached, true, lines);
  assert.equal(grey.life, 1, lines);
});

test("a power above your world's wall says the wall is in the way, and how past it", () => {
  const sands = WALLS.find((x) => x.world === "sands");
  // A real newborn of that world, read through a context that says its power (powerNeed reads only these).
  const at = (w, t, past = false) => {
    const l = newLife({ world: w, seed: 4002 }).life;
    if (past) l.traits = [...l.traits, "relic"];
    return { tier: () => t, w: { id: w }, l };
  };
  assert.equal(powerNeed(at("sands", 6), 5), "Needs power 5 of 10 (you're 6)");
  const r = powerNeed(at("sands", 6), 7);
  assert.match(r, /^Needs power 7 of 10 \(you're 6\): this world's wall holds you at 6 until you climb a tower and bind its spirit \(Powers tab\)$/);
  assert.equal(sands.at, 6);
  assert.equal(powerNeed(at("sands", 6, true), 7), "Needs power 7 of 10 (you're 6)", "past the wall, only the number");
  assert.match(powerNeed(at("valleys", 3), 4, "The living can't find it before"), /^The living can't find it before power 4 of 10/);
  // Every wall's seek line reads after "until you".
  for (const x of WALLS) assert.match(powerNeed(at(x.world, x.at), x.at + 1), new RegExp(`until you [a-z]`), x.world);
});

test("the three small worlds' top stands in for rank SS on the Blood road", () => {
  const small = WORLDS.filter((w) => belowSS(w.id)).map((w) => w.id);
  assert.deepEqual(small, ["grey", "lantern", "heroes"]);
  for (const w of small) assert.ok(ceiling(w).top < DEATHLESS_AT);
  const life = (w, tier, universal) => ({ world: w, best: { tier, universal } });
  assert.equal(deathlessReady(life("grey", 10, 1600)), true, "Grey City at its top");
  assert.equal(deathlessReady(life("grey", 9, 1600)), false, "not at the top yet");
  assert.equal(deathlessReady(life("shore", 10, 1600)), false, "the Pale Shore can hold SS: it still asks for it");
  assert.equal(deathlessReady(life("shore", 7, 2000)), true);
  const step = ROADS.find((r) => r.id === "blood").steps[2];
  assert.equal(step.done(life("lantern", 10, 1100)), true);
  assert.match(step.label, /power 10 of 10 in a world whose top is below SS/);
  for (const f of DEATHLESS_FORMS) assert.match(f.needs, /in a world whose top is below SS, power 10 of 10 there/);
  // The Codex names the three worlds the code finds.
  const text = JSON.stringify(codex());
  assert.match(text, /below SS \(Grey City, the Lantern Era, Hero City\), power 10 of 10 there does instead/);
});

test("pins: up to eight, from any tab, kept with the life; a full dock pins nothing more", () => {
  const l = structuredClone(SAMPLE_LIFE);
  assert.deepEqual(dockOf(l).pins, [], "a life from before 0.40 has an empty dock");
  const ids = actions(l).map((a) => a.id);
  let d = l;
  for (const id of ids.slice(0, PIN_MAX)) d = togglePin(d, id);
  assert.equal(dockOf(d).pins.length, PIN_MAX);
  assert.equal(togglePin(d, ids[PIN_MAX]), d, "the ninth is refused: the same life comes back, so the page can say so");
  const off = togglePin(d, ids[2]);
  assert.equal(dockOf(off).pins.length, PIN_MAX - 1);
  assert.ok(!dockOf(off).pins.includes(ids[2]));
  assert.ok(dockOf(togglePin(off, ids[PIN_MAX])).pins.includes(ids[PIN_MAX]), "room again after one comes off");
  // Kept through a save: it's plain data on the life.
  assert.deepEqual(JSON.parse(JSON.stringify(d)).dock.pins, ids.slice(0, PIN_MAX));
});

test("Again remembers the last action that did something; the tab of an action is its group's, a map spot's is the Map", () => {
  const l = structuredClone(SAMPLE_LIFE);
  const r = act(l, "train-body");
  assert.notEqual(r.life, l);
  assert.equal(dockOf(remember(l, r.life, "train-body")).last, "train-body");
  assert.equal(remember(l, l, "train-body"), l, "nothing happened (refused): nothing to remember");
  assert.equal(tabOf({ id: "spot:farm-village", group: "world" }), "map");
  assert.equal(tabOf({ id: "train-body", group: "train" }), "train");
  for (const a of actions(l)) assert.equal(viewOf(l, a.id)?.label, a.label);
  assert.equal(viewOf(l, "no-such-action"), undefined);
});

test("find anything to do: names first, every word counts, locked ones say why", () => {
  const l = structuredClone(SAMPLE_LIFE);
  const all = actions(l);
  assert.equal(findActions(l, "train body")[0].id, "train-body", "two words in the name: the name starting with the first comes first");
  assert.ok(findActions(l, "").length > 0 && findActions(l, "")[0].can === true, "empty: what you can do first");
  assert.equal(findActions(l, "zzzz-nothing").length, 0);
  // A locked one is found by its reason too.
  const locked = all.find((a) => a.can !== true);
  const word = String(locked.can).split(/\W+/).find((w) => w.length > 5);
  assert.ok(findActions(l, word, 500).some((a) => a.id === locked.id), `found by "${word}" in its reason`);
  assert.ok(findActions(l, "", 5).length <= 5);
});

test("watch a locked action: told once when it opens, then no longer watched", () => {
  const l = structuredClone(SAMPLE_LIFE);
  const w = toggleWatch(l, "train-body");
  assert.equal(dockOf(w).watch, "train-body");
  assert.equal(dockOf(toggleWatch(w, "train-body")).watch, undefined, "again: stop watching");
  assert.equal(dockOf(toggleWatch(w, "study")).watch, "study", "one at a time");
  // Locked before (no points left), open after (a new year's points): told.
  const spent = { ...w, ap: 0 };
  assert.notEqual(viewOf(spent, "train-body").can, true);
  assert.equal(watchOpened(spent, w)?.id, "train-body");
  // Open before and after: nothing to tell.
  assert.equal(watchOpened(w, w), undefined);
  // Still locked: nothing yet.
  assert.equal(watchOpened(spent, spent), undefined);
});

test("the Codex: what's new in 0.40 comes first, and the dock has its own page", () => {
  const all = codex();
  const ids = new Set(all.map((e) => e.id));
  assert.equal(NEWS[0].id, "new:0.40");
  assert.equal(NEWS[0].sub, "Newest");
  assert.equal(NEWS.find((n) => n.id === "new:0.39").sub, undefined);
  assert.equal(all.filter((e) => e.sub === "Newest").length, 1);
  for (const r of NEWS[0].related) assert.ok(ids.has(r), `new:0.40 links to ${r}`);
  const news = NEWS[0].body.join(" ");
  assert.ok(news.includes(`up to ${PIN_MAX} actions`));
  assert.ok(news.includes("Grey City, the Lantern Era and Hero City"));
  // What it says of the small worlds is so.
  for (const w of ["grey", "lantern", "heroes"]) assert.ok(belowSS(w), w);
  const dock = all.find((e) => e.id === "ways:dock");
  assert.ok(dock.body.join(" ").includes(`(up to ${PIN_MAX})`));
  for (const k of ["Y ages up", "R again", "1 to 9 and 0", "/ finds", "? lists them"]) assert.ok(dock.body.join(" ").includes(k), k);
});

test("an action you can do never reads as locked in its own words (the finder marks locked ones)", () => {
  for (const life of [SAMPLE_LIFE, ...WORLDS.map((w) => newLife({ world: w.id, seed: 4003 }).life)]) {
    for (const a of actions(life)) if (a.can === true) assert.ok(!/^Locked\b/.test(a.blurb ?? ""), `${a.id}: ${a.blurb}`);
  }
  const open = actions(SAMPLE_LIFE).find((a) => a.id.startsWith("elem:open:"));
  assert.ok(open && /^Your \w+ is still locked: below 60/.test(open.blurb), open?.blurb);
});
