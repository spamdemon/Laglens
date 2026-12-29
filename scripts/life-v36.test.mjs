// Kakusei Life 0.36: worlds true to themselves. Walls, element spells, the Tome Kingdom grimoire, each world's own
// training, and playstyles for the Legends and champions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, ageUp, newLife, rating, rawRating, tier, tierCap, world } from "../src/life/engine.ts";
import { TIER_AT } from "../src/life/core.ts";
import { WALLS, atWall, pastWall, wallCap, wallOf } from "../src/life/walls.ts";
import { ELEMENT_MOVES, SPELL_GRADES, spellsAt } from "../src/life/elemspells.ts";
import { ELEMENTS } from "../src/life/elements.ts";
import { elementSpellsKnown, knownMoves, moveDef } from "../src/life/moves.ts";
import { PAGE_AT, TOME_MOVES, TOME_SHAPES, bindPage, boundPages, tomeAttr, tomeSlots, writtenPages } from "../src/life/tomes.ts";
import { MILESTONES, REGIMENS, REGIMEN_EDGE, milestoneOf, regimenMult, regimenTitles, regimensOf, sessions } from "../src/life/regimens.ts";
import { STYLES, styleOf } from "../src/life/styles.ts";
import { LEGENDS } from "../src/life/legends.ts";
import { ALL_CHAMPIONS, CHAMPION_KIT } from "../src/life/universe.ts";
import { WORLDS } from "../src/life/worlds/index.ts";

const grown = (w, seed, extra = {}) => {
  const l = newLife({ world: w, seed }).life;
  l.age = 30;
  for (const k of ["body", "spirit", "control", "mind"]) l.stats[k] = 100;
  l.potential = 30;
  Object.assign(l, extra);
  return l;
};

// ------------------------------------------------------------------ walls

test("every world has one wall, on a rung from 6 to 9, with a way past and a price", () => {
  assert.equal(WALLS.length, WORLDS.length);
  for (const w of WORLDS) {
    const x = wallOf(w.id);
    assert.ok(x, `${w.id} has a wall`);
    assert.ok(x.at >= 6 && x.at <= 9, `${w.id} wall at ${x.at}`);
    for (const k of ["name", "jp", "how", "price"]) assert.ok(x.way[k]?.length > 0, `${w.id} way.${k}`);
    assert.ok(x.wall.length > 20 && x.seek.length > 5);
  }
});

test("a grown human of the Lantern Era stops at the wall until they turn demon; the divine stand past every wall", () => {
  const l = grown("lantern", 3601);
  const w = world("lantern");
  assert.ok(!pastWall(l));
  assert.equal(wallCap(l), 9);
  assert.equal(tierCap(l), 9);
  assert.ok(rating(l, w) < TIER_AT[9], `held under the wall: ${rating(l, w)}`);
  assert.ok(tier(l, w) <= 9);
  l.traits.push("demon");
  assert.ok(pastWall(l));
  assert.equal(tierCap(l), 10);
  assert.ok(rating(l, w) >= TIER_AT[9], `past the wall: ${rating(l, w)}`);
  const g = grown("shore", 3602);
  g.traits.push("divine");
  assert.ok(pastWall(g));
  assert.equal(tierCap(g), 11);
});

test("a young body still holds you under the wall", () => {
  const l = grown("valleys", 3603, { age: 9 });
  assert.ok(tierCap(l) <= 8);
  assert.ok(tierCap(l) < wallOf("valleys").at || tierCap(l) === wallOf("valleys").at);
});

test("seeking the way opens only near the wall, once a year, and the Shore's needs the blade's name", () => {
  const l = grown("shore", 3604);
  l.ap = 20;
  const a = actions(l).find((x) => x.id === "way:seek");
  assert.ok(a, "the seek action is listed");
  assert.equal(a.group, "powers");
  // Near the wall now: the Shore's way needs the blade's name first.
  assert.ok(atWall(l, tier(l, world("shore"))));
  assert.match(String(a.can), /name/i);
  l.traits.push("named");
  const b = actions(l).find((x) => x.id === "way:seek");
  assert.equal(b.can, true);
  const after = act(l, "way:seek").life;
  if (after.alive && !after.battle && !after.pending) {
    assert.equal(after.flags.wallTries, 1);
    assert.equal(actions(after).find((x) => x.id === "way:seek")?.can, "Once a year");
  }
});

test("the valleys' Hermit's Vein turns you to stone a little when it fails, and lifts the wall when it works", () => {
  let past = 0;
  let stone = 0;
  for (let s = 0; s < 30; s++) {
    const l = grown("valleys", 3700 + s);
    l.ap = 20;
    const body = l.stats.body;
    const r = act(l, "way:seek").life;
    if (r.traits.includes("hermit-vein")) {
      past++;
      assert.ok(pastWall(r));
    } else if (r.stats.body < body) stone++;
  }
  assert.ok(past > 0 && stone > 0, `past ${past}, stone ${stone}`);
});

// ------------------------------------------------------------------ element spells

test("every element has five spells, one a grade from Awake to Sovereign; the Sovereign one is once a fight", () => {
  assert.equal(ELEMENT_MOVES.length, 60);
  const ids = new Set(ELEMENT_MOVES.map((m) => m.id));
  assert.equal(ids.size, 60);
  for (const e of ELEMENTS) {
    const mine = ELEMENT_MOVES.filter((m) => m.el === e.id);
    assert.deepEqual(mine.map((m) => m.grade), [...SPELL_GRADES], e.id);
    assert.ok(mine.find((m) => m.grade === 6).once, `${e.id} Sovereign spell is once a fight`);
    for (const m of mine) {
      assert.equal(m.school, "element");
      assert.ok(moveDef(m.id), `${m.id} resolves`);
      assert.ok(m.blurb.length > 10 && m.jp.length >= 1);
    }
  }
});

test("an open element knows its spells up to its grade; a locked one knows none", () => {
  const l = newLife({ world: "valleys", seed: 3605 }).life;
  l.elem = { fire: 130, water: 10 };
  l.elemOpen = ["fire"];
  const known = elementSpellsKnown(l);
  // 130 is Keen: Awake and Keen fire spells, nothing of water.
  assert.deepEqual(known, spellsAt("fire", 3).map((m) => m.id));
  assert.ok(!known.some((id) => id.startsWith("el-water")));
  const ids = knownMoves(l, world("valleys")).map((m) => m.id);
  assert.ok(ids.includes("el-fire-kindling") && ids.includes("el-fire-spiral") && !ids.includes("el-fire-furnace"));
  l.elem.fire = 600;
  assert.equal(elementSpellsKnown(l).length, 5);
});

// ------------------------------------------------------------------ the Tome Kingdom grimoire

test("every attribute's tome has seven pages, the seventh the Last Page, and its own cover", () => {
  const attrs = Object.keys(TOME_SHAPES);
  assert.equal(attrs.length, 11);
  assert.equal(TOME_MOVES.length, 77);
  for (const a of attrs) {
    const pages = TOME_MOVES.filter((m) => m.attr === a);
    assert.deepEqual(pages.map((m) => m.page), [1, 2, 3, 4, 5, 6, 7], a);
    assert.ok(pages[6].once, `${a}'s Last Page is once a fight`);
    assert.ok(TOME_SHAPES[a].cover.length > 10 && TOME_SHAPES[a].mark.length > 3);
  }
});

test("a mage's tome writes its spells as it writes pages; slots open with rank; you bind what you like", () => {
  const l = grown("grimoire", 3606);
  l.traits.push("tome");
  l.affinity = ["Fire"];
  l.flags.tomePages = 0;
  assert.equal(tomeAttr(l), "Fire");
  assert.deepEqual(writtenPages(l).map((m) => m.page), [1]);
  l.flags.tomePages = 6;
  assert.deepEqual(writtenPages(l).map((m) => m.page), [1, 2, 3, 4]);
  assert.equal(PAGE_AT[3], 6);
  assert.equal(tomeSlots(l, 3), 1);
  assert.equal(tomeSlots(l, 6), 3);
  assert.equal(tomeSlots(l, 9), 4);
  // Unbound, the slots carry its best pages.
  assert.deepEqual(boundPages(l, 6), ["tome-fire-4", "tome-fire-3", "tome-fire-2"]);
  let b = bindPage(l, "tome-fire-1", 4);
  // Two slots at power 4: binding a third drops the oldest choice.
  assert.deepEqual(boundPages(b, 4), ["tome-fire-3", "tome-fire-1"]);
  b = bindPage(b, "tome-fire-1", 4);
  assert.ok(!boundPages(b, 4).includes("tome-fire-1"), "binding again takes it out");
  // A page not written yet can't be bound.
  assert.equal(bindPage(l, "tome-fire-6", 6), l);
  // The Last Page opens past the wall.
  l.flags.tomePages = 12;
  assert.ok(!writtenPages(l).some((m) => m.page === 7));
  l.traits.push("last-page");
  assert.ok(writtenPages(l).some((m) => m.page === 7));
  assert.equal(tomeSlots(l, 8), 5);
});

test("a null-born's blank tome grows blade pages only once the null blade wakes", () => {
  const l = grown("grimoire", 3607);
  l.flags.noEnergy = 1;
  l.traits.push("tome", "null");
  assert.equal(tomeAttr(l), undefined);
  assert.equal(tomeSlots(l, 6), 0);
  l.traits.push("null-blade");
  assert.equal(tomeAttr(l), "Null");
  assert.ok(writtenPages(l)[0].id === "tome-null-1");
});

// ------------------------------------------------------------------ each world's own training

test("three regimens a world, every id its own, each with scenes at 5, 15 and 30 and a title", () => {
  assert.equal(REGIMENS.length, 30);
  assert.equal(new Set(REGIMENS.map((r) => r.id)).size, 30);
  assert.equal(new Set(REGIMENS.map((r) => r.title)).size, 30);
  for (const w of WORLDS) assert.equal(regimensOf(w.id).length, 3, w.id);
  for (const r of REGIMENS) {
    assert.deepEqual(r.scenes.map((s) => s.at), MILESTONES);
    assert.ok(r.lines.length >= 3 && r.blurb.length > 20 && r.stats.length >= 1);
    for (const s of r.scenes) assert.ok(s.text.length > 20 && s.gives.length > 3);
  }
  assert.ok(REGIMENS.some((r) => r.id === "valleys-spring"), "the valleys' wall reads this one");
});

test("thirty sessions at the Source Spring play three scenes, give a title and a lasting ×1.04", () => {
  let l = grown("valleys", 3608, { age: 20 });
  // Power before the wall and the young-body cap: this life is held at the wall either way.
  const before = rawRating(l, world("valleys"));
  assert.equal(regimenMult(l), 1);
  for (let i = 0; i < 30; i++) {
    l.ap = 10;
    l = act(l, "reg:valleys-spring").life;
  }
  assert.equal(sessions(l, "valleys-spring"), 30);
  assert.equal(milestoneOf(l, "valleys-spring"), 3);
  assert.equal(regimenMult(l), REGIMEN_EDGE);
  assert.ok(rawRating(l, world("valleys")) > before);
  assert.ok(regimenTitles(l).includes("Springsitter"));
});

test("a regimen keeps to its world's people: only hungry bodies grow a bloom, demons don't run the mountain", () => {
  const h = grown("grey", 3609, { race: "human", origin: "human" });
  h.ap = 10;
  assert.match(String(actions(h).find((a) => a.id === "reg:grey-bloom")?.can), /hungry/);
  const d = grown("lantern", 3610);
  d.traits.push("demon");
  d.ap = 10;
  assert.match(String(actions(d).find((a) => a.id === "reg:lantern-breath")?.can), /Demons/);
  // Another world's regimens aren't on offer.
  assert.ok(!actions(d).some((a) => a.id === "reg:valleys-spring"));
});

// ------------------------------------------------------------------ playstyles

test("eight playstyles, each with how they fight and how to answer it", () => {
  assert.equal(Object.keys(STYLES).length, 8);
  for (const s of Object.values(STYLES)) assert.ok(s.how.length > 20 && s.answer.length > 20 && s.jp.length >= 1, s.id);
});

test("every Legend and every champion has a style, and every champion's move is a real move", () => {
  for (const g of LEGENDS) assert.ok(styleOf(g.style), `${g.id} style`);
  const champs = ALL_CHAMPIONS();
  assert.equal(champs.length, 30);
  for (const c of champs) {
    assert.ok(CHAMPION_KIT[c.id], `${c.id} has a kit`);
    assert.ok(styleOf(c.style), `${c.id} style`);
    assert.equal(c.moves.length, 4);
    for (const m of c.moves) assert.ok(moveDef(m), `${c.id}: ${m} resolves`);
  }
  // Styles differ across the board: no world's three all fight the same way.
  for (const w of WORLDS) assert.ok(new Set(champs.filter((c) => c.id.startsWith(`${w.id}-`)).map((c) => c.style)).size >= 2, w.id);
});

// ------------------------------------------------------------------ fuzz

test("forty lives across every world play to sixty with the new systems and nothing throws", () => {
  for (let i = 0; i < 40; i++) {
    const w = WORLDS[i % WORLDS.length].id;
    let l = newLife({ world: w, seed: 36000 + i }).life;
    for (let y = 0; y < 60 && l.alive; y++) {
      for (let k = 0; k < 4; k++) {
        const opts = actions(l).filter((a) => a.can === true && (a.id.startsWith("reg:") || a.id === "way:seek" || a.group === "train"));
        if (!opts.length || l.pending || l.battle) break;
        l = act(l, opts[(y * 7 + k + i) % opts.length].id).life;
      }
      if (l.pending || l.battle || l.spoils) break;
      l = ageUp(l).life;
    }
    assert.ok(Number.isFinite(rating(l, world(l.world))), `${w} life ${i}`);
  }
});

test("the Codex and the broadsheet carry 0.36 right after 0.37, every link in it goes somewhere, and Ask knows it as ids and counts", async () => {
  const { codex, NEWS } = await import("../src/life/codex.ts");
  const { readFileSync } = await import("node:fs");
  const all = codex();
  const ids = new Set(all.map((e) => e.id));
  assert.equal(ids.size, all.length, "every Codex id is its own");
  // Found by id, right after the update that followed it: positions shift with every update.
  const at036 = NEWS.findIndex((n) => n.id === "new:0.36");
  assert.ok(at036 > 0, "new:0.36 is in What's new, not first");
  assert.equal(NEWS[at036 - 1].id, "new:0.37");
  assert.equal(NEWS[at036].sub, undefined);
  assert.equal(all.filter((e) => e.sub === "Newest").length, 1);
  for (const r of NEWS[at036].related) assert.ok(ids.has(r), `new:0.36 links to ${r}`);
  for (const id of ["ways:walls", "growth:elemspells", "ways:tomes", "growth:regimens", "fight:styles"]) {
    const e = all.find((x) => x.id === id);
    assert.ok(e, id);
    for (const r of e.related ?? []) assert.ok(ids.has(r), `${id} links to ${r}`);
    assert.doesNotMatch(e.body.join(" "), /undefined|NaN|\[object/, `${id} reads cleanly`);
  }
  // Every world's wall is on its page, and every Legend's style.
  const walls = all.find((x) => x.id === "ways:walls").body.join(" ");
  for (const x of WALLS) assert.ok(walls.includes(x.way.name), x.way.name);
  const styles = all.find((x) => x.id === "fight:styles").body.join(" ");
  for (const g of LEGENDS) assert.ok(styles.includes(g.name), g.name);
  const ask = readFileSync("crates/kakusei-core/src/assistant/mod.rs", "utf8");
  assert.match(ask, /Since 0\.36 every world has a wall/);
  assert.match(ask, /the tome's attribute, pages written, pages chosen/);
});

test("until you pick, element spells take at most half the slots, so your world's own arts come along", async () => {
  const { SAMPLE_LIFE } = await import("../src/life/sample-life.ts");
  const { autoSpellCap, loadout, slotsOf, equipMoves } = await import("../src/life/moves.ts");
  const l = structuredClone(SAMPLE_LIFE);
  const w = world(l.world);
  const known = knownMoves(l, w);
  assert.ok(known.filter((m) => m.school === "element").length >= 3, "her water grade opens three spells");
  const carried = loadout(l, w);
  assert.equal(carried.length, slotsOf(l));
  assert.equal(carried.filter((m) => m.school === "element").length, autoSpellCap(slotsOf(l)));
  assert.ok(carried.some((m) => m.name === "Ki sphere"), "her world's best art comes along");
  // Chosen by hand, every slot can be a spell.
  const spells = known.filter((m) => m.school === "element").map((m) => m.id);
  const picked = equipMoves(l, w, spells);
  assert.deepEqual(loadout(picked, w).map((m) => m.id), spells.slice(0, slotsOf(l)));
});
