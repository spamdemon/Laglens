// node --test scripts/ : Kakusei Life 0.19: skills, the body, peoples, places, the one ladder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RARITIES } from "../src/life/core.ts";
import { act, choose, actions, ageUp, continueAs, grave, newLife, raceOf, rating, reincarnate, universal, world, WORLDS } from "../src/life/engine.ts";
import { ABILITIES, abilityDef, BREAKTHROUGHS, EVOLUTIONS, RECIPES, RUNES, fuseLevel } from "../src/life/skills.ts";
import { ALL_CHAMPIONS, CROSSROADS_STOCK, RANKS, rankOf, SCALE } from "../src/life/universe.ts";
import { BLOODS, raceGifts } from "../src/life/races.ts";
import { booksOf, PLACES, stock } from "../src/life/places.ts";
import { injuryOf, healthCap } from "../src/life/body.ts";
import { codex, CODEX_CATS, searchCodex } from "../src/life/codex.ts";
import { upgrade } from "../src/life/systems.ts";
import { directWay } from "../src/life/encounters.ts";
/** Since 0.28 "Look for a real fight" asks how you go in: this goes straight in. */
const trouble = (l) => {
  const r = act(l, "trouble");
  return r.life.pending?.event === "encounter" ? choose(r.life, directWay(r.life.pending)) : r;
};


const has = (id) => !!abilityDef(id);

test("every skill has a fighting use, an everyday use, a catch and a rarity, and every reference resolves", () => {
  const ids = new Set();
  const names = new Set();
  for (const d of ABILITIES) {
    assert.ok(!ids.has(d.id), `duplicate id ${d.id}`);
    assert.ok(!names.has(d.name), `duplicate name ${d.name}`);
    ids.add(d.id);
    names.add(d.name);
    assert.ok(RARITIES.includes(d.rarity), d.id);
    for (const k of ["blurb", "combat", "life", "limit"]) assert.ok(d[k] && d[k].length > 8, `${d.id} needs ${k}`);
    assert.ok(d.from.length > 0, `${d.id} comes from somewhere`);
  }
  assert.ok(ABILITIES.length >= 100, `${ABILITIES.length} skills`);
  for (const r of RECIPES) {
    assert.ok(has(r.a) && has(r.b) && has(r.into), JSON.stringify(r));
    assert.ok(r.into !== r.a && r.into !== r.b);
  }
  for (const e of EVOLUTIONS) assert.ok(has(e.from) && has(e.into), e.from);
  for (const b of BREAKTHROUGHS) assert.ok(has(b.gives), b.gives);
  for (const [k, b] of Object.entries(BLOODS)) {
    assert.ok(has(b.gift), k);
    if (b.awaken) assert.ok(has(b.awaken.into), k);
  }
  for (const c of ALL_CHAMPIONS()) for (const a of c.abilities) assert.ok(has(a), `${c.id}: ${a}`);
  for (const id of CROSSROADS_STOCK) assert.ok(has(id), id);
  for (const w of WORLDS) for (const b of booksOf(w)) if (b.kind === "skill" || b.kind === "hidden") assert.ok(has(b.gives), b.id);
  // Original names only: none of the anime or games the worlds are loosely inspired by.
  const banned =
    /\b(goku|naruto|ichigo|tanjiro|gojo|sukuna|muzan|netero|zoldyck|deku|all might|asta|gon|killua|rimuru|tensura|black clover|haki|bankai|sharingan|rasengan|kamehameha|nen|quirk|one for all|all for one|saiyan|namek\w*|hashira|shinigami|capsule|turtle hermit|kame|six eyes|heavens? arena|dark continent|anteiku|quinque|stockpile|grade one sorcerer|five-leaf|fifth leaf|number one hero)\b/i;
  for (const d of ABILITIES) assert.ok(!banned.test(`${d.name} ${d.blurb} ${d.combat} ${d.life} ${d.limit}`), d.id);
  for (const c of ALL_CHAMPIONS()) assert.ok(!banned.test(`${c.name} ${c.title} ${c.blurb}`), c.id);
  for (const w of WORLDS) {
    for (const p of PLACES[w.id]) assert.ok(!banned.test(`${p.name} ${p.blurb}`), p.id);
    for (const b of booksOf(w)) assert.ok(!banned.test(b.title), b.id);
    for (const r of w.races) assert.ok(!banned.test(`${r.name} ${r.blurb}`), `${w.id}/${r.id}`);
  }
});

test("newborns get their people's gift and sometimes a birth trait; old saves upgrade cleanly", () => {
  for (const w of WORLDS) {
    const l = newLife({ world: w.id, seed: 3 }).life;
    for (const g of raceGifts(w.id, l.race)) assert.ok(l.abilities.some((a) => a.id === g), `${w.id} ${l.race} has ${g}`);
    assert.equal(l.place, PLACES[w.id][0].id);
    assert.deepEqual(l.soul, { lives: 0, power: 0 });
  }
  // A save from 0.18: none of the new fields, and an injury.
  const old = newLife({ world: "valleys", seed: 11 }).life;
  for (const k of ["abilities", "wounds", "conditions", "place", "gear", "runes", "patterns", "read", "found", "titles", "soul"]) delete old[k];
  old.age = 20;
  old.injury = 2;
  old.ap = 4;
  assert.ok(actions(old).length > 20);
  const next = ageUp(old).life;
  assert.ok(Array.isArray(next.abilities) && next.abilities.length >= 1);
  assert.ok(next.wounds.length >= 1 || next.injury === 0);
  const up = upgrade(structuredClone(old));
  assert.equal(up.wounds[0].heal, 2);
  assert.equal(injuryOf(up), 2);
});

test("wounds have a place and a time; they cap health, slow you and heal", () => {
  let l = newLife({ world: "lantern", seed: 5 }).life;
  l.age = 25;
  const fresh = rating(l, world("lantern"));
  l.wounds = [{ part: "arms", kind: "fracture", sev: 2, heal: 2 }, { part: "torso", kind: "deep", sev: 3, heal: 3 }];
  assert.equal(injuryOf(l), 3);
  assert.ok(healthCap(l) < 100);
  assert.ok(rating(l, world("lantern")) < fresh);
  for (let i = 0; i < 4 && l.alive; i++) l = ageUp(l).life;
  if (l.alive) assert.ok(l.wounds.every((w) => w.kind === "scar" || w.kind === "lost" || w.heal < 3));
  // A lost limb stays lost; Regrowth brings it back.
  let g = newLife({ world: "tenka", seed: 6, origin: "green" }).life;
  g.age = 30;
  g.wounds = [{ part: "arms", kind: "lost", sev: 3, heal: 0 }];
  assert.ok(g.abilities.some((a) => a.id === "regrowth"));
  g = ageUp(g).life;
  if (g.alive) assert.ok(!g.wounds.some((w) => w.kind === "lost"));
});

test("two skills at level 5 fuse into a stronger one (or both slip a level)", () => {
  let fused = 0;
  let failed = 0;
  for (let seed = 1; seed < 30; seed++) {
    const l = newLife({ world: "wilds", seed }).life;
    l.age = 20;
    l.ap = 4;
    l.abilities = [{ id: "light-sleeper", lv: 5, xp: 0 }, { id: "danger-sense", lv: 5, xp: 0 }];
    const view = actions(l).find((a) => a.id.startsWith("fuse:"));
    assert.ok(view && view.can === true, "the fusion is offered");
    const r = act(l, view.id).life;
    if (r.abilities.some((a) => a.id === "foresight")) {
      fused++;
      assert.ok(!r.abilities.some((a) => a.id === "light-sleeper" || a.id === "danger-sense"));
    } else {
      failed++;
      assert.equal(r.abilities.find((a) => a.id === "light-sleeper").lv, 4);
    }
  }
  assert.ok(fused > 0 && failed > 0, `${fused} fused, ${failed} failed`);
  const low = newLife({ world: "wilds", seed: 2 }).life;
  low.age = 20;
  low.ap = 4;
  low.abilities = [{ id: "light-sleeper", lv: 2, xp: 0 }, { id: "danger-sense", lv: 5, xp: 0 }];
  assert.match(String(actions(low).find((a) => a.id.startsWith("fuse:")).can), /level 5/);
  assert.equal(fuseLevel("abyssal-maw"), 8);
});

test("one ladder for every world: scales, ranks, champions and the Crossroads", () => {
  assert.equal(rankOf(0).name, "F");
  assert.equal(rankOf(1000).name, "S");
  assert.equal(rankOf(40000).name, "Beyond");
  // Since 0.27 the ladder goes on past Beyond, up to the Far Reaches' masters.
  assert.equal(rankOf(99999).name, "Heaven-Splitter");
  assert.equal(rankOf(1e7).name, "Outside the Story");
  for (let i = 1; i < RANKS.length; i++) assert.ok(RANKS[i].at > RANKS[i - 1].at);
  // The strongest of the lantern era is far below the strongest under heaven.
  assert.ok(1299 * SCALE.tenka > 1299 * SCALE.lantern * 5);
  for (const w of WORLDS) {
    const ch = ALL_CHAMPIONS().filter((c) => c.id.startsWith(`${w.id}-`));
    assert.equal(ch.length, 3, w.id);
    assert.ok(ch[0].power < ch[1].power && ch[1].power < ch[2].power);
  }
  const l = newLife({ world: "sands", seed: 4 }).life;
  l.age = 20;
  l.ap = 4;
  assert.match(String(actions(l).find((a) => a.id === "cross:duel").can), /power 6 of 10|later life/);
  l.soul = { lives: 1, power: 20 };
  assert.equal(actions(l).find((a) => a.id === "cross:duel").can, true);
  assert.ok(universal(l) > rating(l, world("sands")) * SCALE.sands);
  const r = act(l, "cross:echo:lantern-0");
  assert.equal(r.fights.length, 1);
  assert.ok(r.fights[0].ranks.me && r.fights[0].ranks.foe);
  const g = grave({ ...r.life, alive: false, cause: "test" });
  assert.equal(typeof g.universal, "number");
  assert.ok(g.rankName);
});

test("children of two peoples are hybrids with both gifts; two worlds add Twin Currents", () => {
  const l = newLife({ world: "grimoire", seed: 12, origin: "commoner" }).life;
  l.race = "human";
  l.age = 30;
  l.alive = false;
  l.people.push({ id: "kid", name: "Ash", role: "child", gender: "f", age: 10, bond: 80, alive: true, potential: 1, race: "human+elder" });
  const kid = continueAs(l, "kid").life;
  assert.equal(kid.race, "human+elder");
  const r = raceOf(kid, world("grimoire"));
  assert.ok(r.lifespan > 80 && r.lifespan < 420, `${r.name} lives ${r.lifespan}`);
  for (const g of ["human-spark", "elder-blood", "hybrid-vigor"]) assert.ok(kid.abilities.some((a) => a.id === g), g);
  l.people.push({ id: "kid2", name: "Bo", role: "child", gender: "m", age: 8, bond: 80, alive: true, potential: 1, race: "human+tenka:star" });
  const k2 = continueAs(l, "kid2").life;
  assert.ok(k2.abilities.some((a) => a.id === "twin-currents"));
  assert.ok(k2.abilities.some((a) => a.id === "brink-surge"));
  assert.match(raceOf(k2, world("grimoire")).name, /worldborn/);
});

test("towns, libraries, hidden books, shops and engraving", () => {
  for (const w of WORLDS) {
    const places = PLACES[w.id];
    assert.ok(places.length >= 5, w.id);
    assert.ok(places.some((p) => p.hidden), `${w.id} has a hidden place`);
    const books = booksOf(w);
    assert.ok(books.filter((b) => b.kind === "hidden").length === 2, w.id);
    for (const b of books) assert.ok(places.some((p) => p.id === b.place && p.services.includes("library")), `${b.id} at ${b.place}`);
    assert.deepEqual(stock(w.id, places[0].id, 500), stock(w.id, places[0].id, 500));
  }
  let l = newLife({ world: "grimoire", seed: 30 }).life;
  l.age = 18;
  l.ap = 4;
  l.money = 5000;
  l.stats.mind = 80;
  l = act(l, "travel:royal-library").life;
  assert.equal(l.place, "royal-library");
  const reads = actions(l).filter((a) => a.id.startsWith("read:"));
  assert.ok(reads.length > 5);
  assert.ok(!reads.some((a) => a.id.includes(":h:")), "hidden books stay hidden");
  const skillBook = reads.find((a) => a.id.startsWith("read:b:s:"));
  const gives = skillBook.id.split(":").pop();
  for (let i = 0; i < 12 && !l.abilities.some((a) => a.id === gives); i++) {
    l.ap = 4;
    l = act(l, skillBook.id).life;
  }
  assert.ok(l.abilities.some((a) => a.id === gives), `reading taught ${gives}`);
  l.ap = 4;
  l = act(l, "travel:rune-street").life;
  l.ap = 4;
  const before = l.money;
  l = act(l, "engrave:r-iron").life;
  assert.ok(l.runes.includes("r-iron"));
  assert.ok(l.money < before);
  const buy = actions(l).find((a) => a.id.startsWith("buy:") && a.can === true);
  if (buy) {
    l = act(l, buy.id).life;
    assert.equal(l.gear.length, 1);
  }
});

test("the soul carries skills into the next life, and grows heavier each time", () => {
  const l = newLife({ world: "capital", seed: 40 }).life;
  l.age = 50;
  l.alive = false;
  l.best = { tier: 7, rating: 600 };
  l.abilities.push({ id: "fate-thread", lv: 6, xp: 0 }, { id: "quick-feet", lv: 8, xp: 0 }, { id: "iron-stomach", lv: 2, xp: 0 }, { id: "hearth-blessing", lv: 4, xp: 0 });
  const next = reincarnate(l, "heroes", 9).life;
  assert.equal(next.soul.lives, 1);
  assert.ok(next.soul.power > 0);
  assert.equal(next.abilities.find((a) => a.id === "fate-thread")?.lv, 3);
  assert.ok(next.abilities.some((a) => a.id === "quick-feet"));
  assert.ok(!next.abilities.some((a) => a.id === "hearth-blessing"), "blessings stay with the life");
  assert.ok(!next.abilities.some((a) => a.id === "curse-blooded"), "race gifts stay with the people");
});

test("the Codex covers everything, keeps hidden books hidden, and searches", () => {
  const all = codex(null);
  for (const c of CODEX_CATS) assert.ok(all.some((e) => e.cat === c), c);
  assert.ok(all.length > 300, `${all.length} entries`);
  assert.ok(all.filter((e) => e.cat === "Books").every((e) => e.secret));
  const l = newLife({ world: "tenka", seed: 1 }).life;
  l.found = ["b:h:tenka:0"];
  assert.ok(codex(l).some((e) => e.cat === "Books" && !e.secret));
  assert.ok(searchCodex(all, "spell eater").some((e) => e.id === "skill:spell-eater"));
  assert.equal(searchCodex(all, "zzzz nothing").length, 0);
  assert.ok(RUNES.every((r) => all.some((e) => e.id === `rune:${r.id}`)));
});

test("skills change fights: Spell Eater against energy, a revive that works once", () => {
  let worse = 0;
  let better = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const base = newLife({ world: "grimoire", seed }).life;
    base.age = 25;
    base.ap = 4;
    base.stats = { ...base.stats, body: 40, spirit: 40, control: 40, mind: 40 };
    const plain = trouble(base).fights[0];
    const eater = structuredClone(base);
    eater.abilities.push({ id: "spell-eater", lv: 10, xp: 0 });
    const f = trouble(eater).fights[0];
    if (!plain || !f) continue;
    if (f.hpLost < plain.hpLost) better++;
    else if (f.hpLost > plain.hpLost) worse++;
  }
  assert.ok(better > worse, `${better} better, ${worse} worse`);
  // Fate Thread: a killing blow leaves you alive, once.
  let saved = 0;
  for (let seed = 1; seed <= 60 && !saved; seed++) {
    const l = newLife({ world: "grey", seed }).life;
    l.age = 20;
    l.ap = 4;
    l.stats.health = 1;
    l.abilities.push({ id: "fate-thread", lv: 10, xp: 0 });
    const r = trouble(l);
    if (r.life.flags["revived:fate-thread"]) {
      saved++;
      assert.ok(r.life.alive);
      assert.ok(r.fights[0].notes.some((n) => /Fate Thread/.test(n)));
    }
  }
  assert.ok(saved, "Fate Thread fired at least once");
});
