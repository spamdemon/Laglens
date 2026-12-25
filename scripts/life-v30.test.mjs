// node --test scripts/ : Kakusei Life 0.30: worlds of their own. Towns with a
// doing only they have, orders with ranks and a head to beat, bloodlines that
// wake in three stages, the Tome Kingdom's knight exam, squads and pages, and a
// move for every people.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { act, actions, apFor, choose, newLife, run, world } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { PLACES } from "../src/life/places.ts";
import { doTown, TOWN_ODDS, TOWN_WAYS, townDone, townWay } from "../src/life/townways.ts";
import { addMerit, headReady, HEAD_RISE, myOrder, ORDER_ART_RANK, ORDER_MERIT, ORDERS, orderDef, orderLife, ordersOf } from "../src/life/orders.ts";
import { BLOODLINES, bloodlineOf, lineAfterFight, lineMove, lineOriginId, lineYear, WAKE_LEVEL, WAKE_TIER, WAKE_WINS } from "../src/life/bloodlines.ts";
import { bidders, PAGE_MAX, tomePages, writePage } from "../src/life/tomeking.ts";
import { knownMoves, learnMove, moveDef, MOVE_LEVELS } from "../src/life/moves.ts";
import { LINE_MOVES, ORDER_MOVES, PEOPLE_MOVE_OF, PEOPLE_MOVES } from "../src/life/moves-v30.ts";
import { BLOODS } from "../src/life/races.ts";
import { lifeFx } from "../src/life/skills.ts";
import { codex } from "../src/life/codex.ts";

const grown = (worldId = "tenka", seed = 3001, age = 18, origin) => {
  const l = newLife({ world: worldId, seed, year: 500, origin: origin ?? world(worldId).origins[0].id }).life;
  l.age = age;
  l.ap = apFor(l);
  l.pending = null;
  l.flags.manual = 0;
  return l;
};
/** Run `fn` with a context whose dice always say yes (or no). */
const rigged = (l, yes, fn) => {
  let out;
  const r = run(l, (c) => {
    c.chance = () => yes;
    out = fn(c);
  });
  return { life: r.life, out, lines: r.lines.map((x) => x.text) };
};

test("every place in every world has one doing of its own, once a year", () => {
  for (const w of WORLDS) for (const p of PLACES[w.id]) assert.ok(townWay(w.id, p.id), `${w.id}/${p.id} has its own doing`);
  assert.equal(TOWN_WAYS.length, WORLDS.reduce((n, w) => n + PLACES[w.id].length, 0));
  assert.equal(new Set(TOWN_WAYS.map((t) => `${t.world}/${t.place}`)).size, TOWN_WAYS.length);
  assert.ok(TOWN_ODDS(0) >= 0.3 && TOWN_ODDS(200) <= 0.9);
  const l = grown("grimoire", 3002, 20);
  const place = l.place ?? PLACES.grimoire[0].id;
  const t = townWay("grimoire", place);
  assert.ok(t);
  const a = actions(l).find((x) => x.id === `town:${place}`);
  assert.ok(a, "the place's doing is offered");
  const r = act(l, a.id);
  assert.ok(townDone(r.life, t));
  assert.notEqual(actions(r.life).find((x) => x.id === `town:${place}`).can, true, "once a year");
});

test("a town doing that serves your order is merit with it", () => {
  const t = TOWN_WAYS.find((x) => x.gives.some((g) => g.k === "merit"));
  assert.ok(t, "some town doing gives merit");
  const l = grown(t.world, 3003, 20);
  l.order = { id: ordersOf(t.world)[0].id, rank: 0, merit: 0, joined: 500 };
  const r = rigged(l, true, (c) => doTown(c, t));
  assert.ok(r.life.order.merit > 0);
});

test("every world has orders to join; the Tome Kingdom has six squads, one of them for the turned-down", () => {
  for (const w of WORLDS) assert.ok(ordersOf(w.id).length >= 3, w.id);
  const squads = ordersOf("grimoire");
  assert.equal(squads.length, 6);
  assert.ok(squads.every((o) => o.exam));
  assert.equal(squads.filter((o) => o.misfit).length, 1);
  assert.equal(new Set(ORDERS.map((o) => o.id)).size, ORDERS.length);
  for (const o of ORDERS) assert.ok(moveDef(`order-${o.id}`), `${o.id} has its own move`);
  assert.equal(ORDER_MOVES.length, ORDERS.length);
});

test("join an order, serve it, rise by merit, learn its art at the third rank; the top seat is a duel", () => {
  let l = grown("tenka", 3004, 18);
  const join = actions(l).find((a) => a.id === "order-join:crane-school");
  assert.equal(join.can, true);
  // Join with the dice on our side.
  l = rigged(l, true, (c) => {
    const o = orderDef("crane-school");
    c.l.order = { id: o.id, rank: 0, merit: 0, joined: 518 };
  }).life;
  assert.equal(myOrder(l).id, "crane-school");
  assert.equal(actions(l).find((a) => a.id.startsWith("order-join:")), undefined, "one order at a time");
  // Merit and rank: give enough merit, with the rank in the world it asks for.
  const r = rigged(l, true, (c) => {
    c.tier = () => 10;
    addMerit(c, ORDER_MERIT[4] + 5, learnMove);
  });
  assert.equal(r.life.order.rank, 3, "merit alone stops below the top");
  assert.ok(r.life.moves.learned.includes("order-crane-school"), "the order's art came at the third rank");
  assert.ok(ORDER_ART_RANK <= 3);
  assert.ok(lifeFx(r.life, "learn") > lifeFx(l, "learn"), "the order's edge grows with rank");
  assert.ok(orderLife(r.life, "learn") > 0);
  // The seat: ready from age 20 with the merit and the rank; the head fights above your match.
  r.life.age = 25;
  const ready = rigged(r.life, true, (c) => {
    c.tier = () => 10;
    return headReady(c);
  });
  assert.equal(ready.out, true);
  assert.ok(HEAD_RISE[0] > 1, "the head is above your match");
});

test("turned down: the Tome Kingdom's Patchwork takes you; the exam's squads bid by score", () => {
  const l = grown("grimoire", 3005, 16);
  const none = rigged(l, false, (c) => bidders(c, { casting: false, duel: false, judgment: false })).out.map((o) => o.id);
  assert.deepEqual(none, ["patchwork"]);
  const all = rigged(l, true, (c) => bidders(c, { casting: true, duel: true, judgment: true })).out.map((o) => o.id);
  for (const id of ["ninth-bell", "quill-guard", "iron-gate", "thorn-court", "long-road", "patchwork"]) assert.ok(all.includes(id), id);
  const edge = grown("grimoire", 3006, 16, "edge");
  const one = rigged(edge, false, (c) => bidders(c, { casting: false, duel: true, judgment: false })).out.map((o) => o.id);
  assert.ok(one.includes("long-road"), "the frontier rangers take a frontier child on one trial");
  // Sit the exam and join whoever stood up.
  const sat = act(l, "knight-exam");
  assert.equal(sat.life.pending?.event, "knight-exam");
  const pick = sat.life.pending.options.find((o) => o.id !== "wait");
  const joined = choose(sat.life, pick.id);
  assert.equal(joined.life.order.id, pick.id);
  assert.equal(act(joined.life, "knight-exam").life.pending, null, "no exam once you're in a squad");
});

test("every world has one bloodline family, rare, with three stage moves", () => {
  assert.equal(BLOODLINES.length, WORLDS.length);
  for (const w of WORLDS) {
    const b = bloodlineOf(w.id);
    assert.ok(b, w.id);
    const o = w.origins.find((x) => x.id === lineOriginId(b));
    assert.ok(o, `${w.id} has the family as a way to be born`);
    assert.ok(o.inherit);
    for (const s of [1, 2, 3]) assert.ok(moveDef(lineMove(b, s)), `${b.id} stage ${s} is a move`);
  }
  assert.equal(LINE_MOVES.length, BLOODLINES.length * 3);
});

test("a bloodline wakes: the brink, hard wins, then rank and practice", () => {
  const born = newLife({ world: "tenka", seed: 3007, year: 500, origin: "line-star-eyes" }).life;
  assert.deepEqual(born.line, { id: "star-eyes", stage: 0, wins: 0 });
  born.age = 16;
  let r = rigged(born, true, (c) => lineAfterFight(c, { rose: true }, { notes: [], died: false }, true, 10));
  assert.equal(r.life.line.stage, 1, "the brink woke the first stage");
  assert.ok(r.life.moves.learned.includes("line-star-eyes-1"));
  let l = r.life;
  for (let i = 0; i < WAKE_WINS; i++) l = rigged(l, true, (c) => lineAfterFight(c, { rose: true }, { notes: [], died: false }, true, 60)).life;
  assert.equal(l.line.stage, 2, "hard wins woke the second");
  l = rigged(l, true, (c) => lineYear(c, WAKE_TIER)).life;
  assert.equal(l.line.stage, 2, "the last waits on practice");
  l.moves.xp["line-star-eyes-2"] = MOVE_LEVELS[WAKE_LEVEL - 1];
  l = rigged(l, true, (c) => lineYear(c, WAKE_TIER)).life;
  assert.equal(l.line.stage, 3);
  assert.ok(knownMoves(l, world("tenka")).some((m) => m.id === "line-star-eyes-3"));
});

test("every people's gift brings its own move", () => {
  const gifts = new Set(["human-spark", ...Object.values(BLOODS).map((b) => b.gift)]);
  for (const g of gifts) assert.ok(PEOPLE_MOVE_OF[g], `${g} has a move`);
  assert.equal(PEOPLE_MOVES.length, gifts.size);
  const fox = newLife({ world: "lantern", seed: 5, year: 500, start: "custom", race: "lantern:fox" }).life;
  assert.ok(knownMoves(fox, world("lantern")).some((m) => m.id === "people-fox-tails"));
});

test("a Tome Kingdom tome writes up to twelve pages, and the null-born's tome is Kakusei's own", () => {
  const l = grown("grimoire", 3008, 18);
  if (!l.traits.includes("tome")) l.traits.push("tome");
  delete l.flags.noEnergy;
  let cur = l;
  for (let i = 0; i < PAGE_MAX + 3; i++) cur = rigged(cur, true, (c) => writePage(c, "test")).life;
  assert.equal(tomePages(cur), PAGE_MAX);
  const src = readFileSync(new URL("../src/life/worlds/grimoire.ts", import.meta.url), "utf8");
  for (const word of ["black tome", "rusted blade", "drinks magic", "tome ceremony", "Four stars", "be Archmage one day"]) assert.ok(!src.includes(word), word);
});

test("the 0.30 names are Kakusei's own", () => {
  const files = ["townways.ts", "orders.ts", "bloodlines.ts", "tomeking.ts", "moves-v30.ts", "v30.ts"].map((f) => readFileSync(new URL(`../src/life/${f}`, import.meta.url), "utf8")).join("\n");
  for (const word of ["Sharingan", "Byakugan", "Rinnegan", "Six Eyes", "Black Bulls", "Golden Dawn", "Silver Eagles", "Crimson Lion", "Wizard King", "Magic Knight", "anti-magic", "grimoire ceremony", "Clover", "Uchiha", "Hyuga", "Mangekyo", "kagune", "Yomi"])
    assert.ok(!files.toLowerCase().includes(word.toLowerCase()), word);
});

test("the Codex has the 0.30 articles", () => {
  const all = codex();
  for (const id of ["new:0.30", "ways:towns", "ways:orders", "ways:tome", "clans:bloodlines", "fight:people", "ways:towns:grimoire"]) assert.ok(all.some((e) => e.id === id), id);
  // 0.31 is newest now (life-v31.test.mjs); 0.30's entry stays, and says what it added.
  assert.match(all.find((e) => e.id === "new:0.30").body.join(" "), /orders to join/);
});
