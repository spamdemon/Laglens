// node --test scripts/ : Kakusei Life 0.31: the shelf of lives set aside, a
// life to a file and back (the browser preview's stand-in; the real files are
// tested in life.rs), the menu's news, and the stall's four new unlocks:
// People's Thread, Wanderer's Bundle, the Last Ember and Lacquer Crests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newLife, run, world } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import {
  buy,
  canChoosePeople,
  CRESTS,
  crestsOpen,
  EMBERS_MAX,
  emptyLegacy,
  fixLegacy,
  perksOf,
  PERKS,
  priceOf,
  settleLife,
} from "../src/life/legacy.ts";
import { codex, NEWS } from "../src/life/codex.ts";

const known = WORLDS.map((w) => w.id);
const rich = (extra = {}) => ({ ...emptyLegacy(), open: ["tenka", "grimoire"], points: 500, earned: 500, ...extra });
/** A judged life, as the death screen leaves it. */
const judged = (l) => ({ ...l, alive: false, cause: "test", after: { ...(l.after ?? {}), verdict: "return", done: true, passed: 0 } });

test("the stall sells the four 0.31 unlocks for legacy points, and nothing for money", () => {
  for (const id of ["people", "bundle", "ember", "crest"]) {
    const p = PERKS.find((x) => x.id === id);
    assert.ok(p, id);
    assert.ok(p.cost.every((c) => c > 0 && c <= 30), `${id} costs points`);
  }
  const words = PERKS.map((p) => `${p.name} ${p.blurb}`).join(" ").toLowerCase();
  for (const w of ["$", "money back", "daily", "login", "gacha", "loot box", "pull", "premium", "subscription"]) assert.ok(!words.includes(w), w);
  // Bought with points, one level at a time.
  let g = rich();
  g = buy(g, "people");
  assert.equal(typeof g, "object");
  assert.equal(g.points, 475);
  assert.equal(priceOf(g, "people"), "Bought");
  assert.equal(buy(g, "people"), "Bought");
  assert.equal(buy({ ...emptyLegacy(), points: 3 }, "bundle"), "Needs 8 legacy points");
});

test("People's Thread chooses your people in a normal birth, unless the family is always one people", () => {
  assert.equal(canChoosePeople(emptyLegacy()), false);
  assert.equal(canChoosePeople(buy(rich(), "people")), true);
  assert.equal(canChoosePeople({ ...emptyLegacy(), boon: "choose" }), true);
  const w = world("grimoire");
  const free = w.origins.find((o) => !o.race);
  for (const r of w.races) {
    const l = newLife({ world: "grimoire", seed: 31100, year: 700, origin: free.id, race: r.id }).life;
    assert.equal(l.race, r.id, `born ${r.name}`);
  }
  // A family that is always one people decides.
  const fixed = WORLDS.flatMap((x) => x.origins.filter((o) => o.race).map((o) => ({ w: x, o }))).find(({ w: x, o }) => x.races.some((r) => r.id !== o.race));
  if (fixed) {
    const other = fixed.w.races.find((r) => r.id !== fixed.o.race);
    const l = newLife({ world: fixed.w.id, seed: 31101, year: 700, origin: fixed.o.id, race: other.id }).life;
    assert.equal(l.race, fixed.o.race);
  }
  // From the Plain World the people is the gate's, not the thread's.
  const iso = newLife({ world: "grimoire", seed: 31102, start: "isekai", race: "stone", isekai: { was: "student", end: "truck", gift: "", gate: 1 } }).life;
  assert.ok(iso.alive);
});

test("Wanderer's Bundle starts a life with three pieces of common gear, never over an heirloom", () => {
  const g = buy(rich(), "bundle");
  assert.equal(perksOf(g).bundle, true);
  const l = newLife({ world: "tenka", seed: 31200, year: 600, perks: perksOf(g) }).life;
  for (const slot of ["weapon", "armor", "charm"]) {
    const it = l.gear.find((x) => x.slot === slot);
    assert.ok(it, slot);
    assert.equal(it.rarity, "common");
  }
  const heirloom = { id: "old-blade", name: "Old blade", slot: "weapon", rarity: "rare", power: 20, runes: [], slots: 2 };
  const k = newLife({ world: "tenka", seed: 31201, year: 600, perks: { ...perksOf(g), heirloom } }).life;
  assert.deepEqual(
    k.gear.filter((x) => x.slot === "weapon").map((x) => x.name),
    ["Old blade"],
  );
  assert.equal(newLife({ world: "tenka", seed: 31202, year: 600, perks: perksOf(rich()) }).life.gear.some((x) => x.id.startsWith("bundle-")), false);
});

test("a Last Ember turns one death aside at 1 health, never old age, and a judged life that burnt it uses one up", () => {
  let g = rich();
  for (let i = 0; i < EMBERS_MAX; i++) g = buy(g, "ember");
  assert.equal(g.embers, EMBERS_MAX);
  assert.equal(priceOf(g, "ember"), `You hold ${EMBERS_MAX} embers`);
  assert.equal(perksOf(g).ember, true);
  assert.equal(perksOf(rich()).ember, undefined);
  const born = newLife({ world: "tenka", seed: 31300, year: 600, perks: perksOf(g) }).life;
  born.age = 20;
  born.pending = null;
  assert.equal(born.flags.ember, 1);
  // The first death flares the ember.
  const once = run(born, (c) => c.die("killed by a bandit."));
  assert.equal(once.life.alive, true);
  assert.equal(once.life.stats.health, 1);
  assert.equal(once.life.flags.emberBurnt, 1);
  assert.ok(once.lines.some((x) => /Last Ember/.test(x.text)));
  // The second is death.
  const twice = run(once.life, (c) => c.die("killed by a bandit."));
  assert.equal(twice.life.alive, false);
  // Old age isn't turned aside.
  const old = run(born, (c) => c.die("old age, at last."));
  assert.equal(old.life.alive, false);
  assert.equal(old.life.flags.emberBurnt, undefined);
  // Judged: a life that burnt it uses one up; one that didn't keeps them all.
  assert.equal(settleLife(g, judged(twice.life)).embers, EMBERS_MAX - 1);
  assert.equal(settleLife(g, judged({ ...old.life, id: "life-other" })).embers, EMBERS_MAX);
});

test("Lacquer Crests open frames one by one; the legacy keeps only a crest it has", () => {
  let g = rich();
  assert.deepEqual(crestsOpen(g), []);
  g = buy(g, "crest");
  g = buy(g, "crest");
  assert.deepEqual(
    crestsOpen(g).map((c) => c.id),
    CRESTS.slice(0, 2).map((c) => c.id),
  );
  for (let i = 0; i < CRESTS.length; i++) g = typeof buy(g, "crest") === "string" ? g : buy(g, "crest");
  assert.equal(crestsOpen(g).length, CRESTS.length);
  assert.equal(priceOf(g, "crest"), "Bought");
  // fixLegacy keeps a known crest and a sane ember count, and drops the rest.
  assert.equal(fixLegacy({ ...g, crest: "gold", embers: 2 }, known).crest, "gold");
  assert.equal(fixLegacy({ ...g, crest: "glitter" }, known).crest, undefined);
  assert.equal(fixLegacy({ ...g, embers: 99 }, known).embers, EMBERS_MAX);
  assert.equal(fixLegacy({ ...g, embers: -4 }, known).embers, undefined);
});

test("the preview's shelf: a life is never in two places, five at most, and removing is for good", async () => {
  globalThis.location = { search: "?life=new" };
  const demo = await import("../src/life/demo.ts");
  assert.equal(await demo.lifeLoad(), null);
  assert.deepEqual(await demo.lifeShelf(), []);
  await assert.rejects(demo.lifeSetAside(), /no life being played/);
  const mk = (name, seed) => newLife({ world: "tenka", seed, year: 600, name }).life;
  await demo.lifeSave(mk("Ichi", 1));
  let shelf = await demo.lifeSetAside();
  assert.deepEqual(
    shelf.map((e) => [e.n, e.name, e.world]),
    [[1, "Ichi", "tenka"]],
  );
  assert.equal(await demo.lifeLoad(), null, "set aside: no life being played");
  // Taking up with a life being played swaps them.
  await demo.lifeSave(mk("Ni", 2));
  const back = await demo.lifeTakeUp(1);
  assert.equal(back.name, "Ichi");
  assert.equal((await demo.lifeLoad()).name, "Ichi");
  assert.deepEqual(
    (await demo.lifeShelf()).map((e) => e.name),
    ["Ni"],
  );
  // Taking up with nothing being played empties the place.
  await demo.lifeSetAside();
  assert.deepEqual(
    (await demo.lifeShelf()).map((e) => e.name),
    ["Ni", "Ichi"],
  );
  const ni = await demo.lifeTakeUp(1);
  assert.equal(ni.name, "Ni");
  // Ichi went into the free place (2), and Ni's place is empty now.
  assert.deepEqual(
    (await demo.lifeShelf()).map((e) => [e.n, e.name]),
    [[2, "Ichi"]],
  );
  // Five at most.
  for (let i = 3; i <= 6; i++) {
    await demo.lifeSave(mk(`L${i}`, i));
    await demo.lifeSetAside();
  }
  assert.equal((await demo.lifeShelf()).length, 5);
  await demo.lifeSave(mk("Seven", 7));
  await assert.rejects(demo.lifeSetAside(), /shelf is full \(5 lives\)/);
  await assert.rejects(demo.lifeImport(), /shelf is full/);
  // Removing frees the place; the life is gone.
  shelf = await demo.lifeShelfRemove(2);
  assert.equal(shelf.length, 4);
  assert.ok(!shelf.some((e) => e.name === "Ichi"));
  await assert.rejects(demo.lifeTakeUp(2), /no life there/);
  // A brought-in life lands in the free place.
  shelf = await demo.lifeImport();
  assert.equal(shelf.find((e) => e.n === 2).world, "grimoire");
  await assert.rejects(demo.lifeExport("x"), /preview can't save files/);
});

test("the menu's broadsheet and the Codex have the 0.31 articles, the stall lists every unlock", () => {
  const all = codex();
  for (const id of ["new:0.31", "life:shelf", "growth:stall"]) assert.ok(all.some((e) => e.id === id), id);
  // Newest first: 0.36, 0.35.2, 0.34, 0.33, 0.32, then 0.31.
  // Found by id, right after the update that followed it: positions shift with every update.
  const at031 = NEWS.findIndex((n) => n.id === "new:0.31");
  assert.ok(at031 > 0, "new:0.31 is in What's new, not first");
  assert.equal(NEWS[at031 - 1].id, "new:0.32");
  assert.match(NEWS[at031].body.join(" "), /shelf/);
  // Newest first, each one a version.
  assert.ok(NEWS.every((e) => /^new:\d+\.\d+(\.\d+)?$/.test(e.id) && e.body.length > 0));
  const stall = all.find((e) => e.id === "growth:stall").body.join(" ");
  for (const p of PERKS) assert.ok(stall.includes(p.name), p.name);
  assert.match(stall, /Nothing here is sold for money/);
});

test("the broadsheet's links go to news that exists and tabs the page has", () => {
  const src = readFileSync(new URL("../src/pages/LifeV31.tsx", import.meta.url), "utf8");
  const page = readFileSync(new URL("../src/pages/LifePage.tsx", import.meta.url), "utf8");
  const tabs = [...page.matchAll(/\{ id: "(\w+)", label: "/g)].map((m) => m[1]);
  assert.ok(tabs.includes("soul") && tabs.includes("codex"));
  const block = src.slice(src.indexOf("const WHERE"), src.indexOf("const headline"));
  for (const [, id] of block.matchAll(/"(new:[\d.]+)"/g)) assert.ok(NEWS.some((e) => e.id === id), id);
  for (const [, tab] of block.matchAll(/tab: "(\w+)"/g)) assert.ok(tab === "menu" || tabs.includes(tab), tab);
});

test("the 0.31 words are Kakusei's own", () => {
  const files = ["../src/pages/LifeV31.tsx", "../src/life/legacy.ts"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8")).join("\n").toLowerCase();
  for (const word of ["bitlife", "opera gx", "battle pass", "season pass", "gems", "diamonds", "coins", "stellar", "vip"]) assert.ok(!files.includes(word), word);
});
