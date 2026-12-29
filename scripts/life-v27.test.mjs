// node --test scripts/ : Kakusei Life 0.27: fights turn by turn with an equipped
// moveset, what you take from the one you beat, a mission office with ranks,
// a map of every world, the far realms and their Legends, worlds ranked by
// power, gods that are always a match, and growth that comes from fighting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, ageUp, apFor, battleAct, battleAuto, battleThrough, choose, newLife, rating, run, skipYears, takeSpoils, world } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { autoMoves, BASICS, equipMoves, FAR_MOVES, knownMoves, loadout, MOVE_LEVELS, moveDef, moveLevel, slotsOf } from "../src/life/moves.ts";
import { finalState, foeMoves, makeBattle, turn } from "../src/life/battle.ts";
import { isAnimal } from "../src/life/core.ts";
import { healthCap } from "../src/life/body.ts";
import { dressFoe } from "../src/life/systems.ts";
import { boardOf, MISSION_RANKS, missionActions, OFFICES, RANK_NEED } from "../src/life/missions.ts";
import { mapOf, roadsOf, WILDS } from "../src/life/maps.ts";
import { FAR_REALMS, LEGENDS, powerTable } from "../src/life/legends.ts";
import { rankOf } from "../src/life/universe.ts";
import { battleGrowth, growthOf } from "../src/life/mult.ts";
import { codex } from "../src/life/codex.ts";
import { abilityDef } from "../src/life/skills.ts";
import { maybeSubmit } from "../src/life/team.ts";
import { directWay } from "../src/life/encounters.ts";
/** Since 0.28 "Look for a real fight" asks how you go in: this goes straight in. */
const trouble = (l) => {
  const r = act(l, "trouble");
  return r.life.pending?.event === "encounter" ? choose(r.life, directWay(r.life.pending)) : r;
};


const ABILITY_KIND = (id) => abilityDef(id)?.kind;

const grown = (worldId = "tenka", seed = 2701, age = 20) => {
  const l = newLife({ world: worldId, seed, year: 500, origin: "village" }).life;
  l.age = age;
  l.ap = apFor(l);
  l.pending = null;
  return l;
};
/** A life lived to 20 (trained by the years, answering the first option). */
const lived = (worldId, seed) => {
  let l = newLife({ world: worldId, seed, year: 500, origin: "village" }).life;
  for (let i = 0; i < 80 && l.age < 20; i++) l = l.pending ? choose(l, l.pending.options[0].id).life : skipYears(l, 1).life;
  while (l.pending) l = choose(l, l.pending.options[0].id).life;
  return l;
};
const turns = (l) => ({ ...l, flags: { ...l.flags, manual: 1 } });
const foeAt = (l, scale = 1, extra = {}) => ({ name: "a road bandit", rating: rating(l, world(l.world)) * scale, kind: "human", world: l.world, abilities: [], tags: [], ...extra });

test("a fight turn by turn waits for your moves, and nothing else moves while it's on", () => {
  const l = turns(grown());
  const r = trouble(l);
  const b = r.life.battle;
  assert.ok(b, "the fight is waiting for you");
  assert.equal(r.fights.length, 0, "no fight is reported until it ends");
  assert.ok(b.f.some((f) => f.side === "me") && b.f.some((f) => f.side === "foe"));
  assert.equal(r.life.age, l.age);
  // While it's on, the year can't move and nothing else can be done.
  assert.equal(ageUp(r.life).life, r.life);
  assert.equal(act(r.life, "rest").life, r.life);
  assert.ok(actions(r.life).every((a) => a.can !== true), "every action waits for the fight");
  // One turn, then the rest played out for you.
  const one = battleAct(r.life, "strike", b.f.find((f) => f.side === "foe").id);
  assert.ok(one.life.battle === null || one.life.battle.turn > b.turn || one.life.battle.over);
  const end = one.life.battle ? battleAuto(one.life) : one;
  assert.equal(end.life.battle ?? null, null, "the fight is over");
  assert.equal(end.fights.length, 1, "and reported once");
  assert.ok(end.fights[0].turns >= 1);
});

test("the same fight, the same moves: the same outcome (a fight replays from its own dice)", () => {
  const l = turns(grown("grey", 2702));
  const a = battleAuto(trouble(l).life);
  const b = battleAuto(trouble(l).life);
  assert.deepEqual(a.fights.map((f) => [f.won, f.turns]), b.fights.map((f) => [f.won, f.turns]));
  assert.equal(a.life.stats.health, b.life.stats.health);
});

test("with turns off, a fight plays out at once as before", () => {
  const l = grown();
  const r = trouble(l);
  assert.equal(r.life.battle ?? null, null);
  assert.equal(r.fights.length, 1);
});

test("a moveset: basics for everyone, the world's own moves, slots that grow, and levels that awaken", () => {
  const l = lived("grimoire", 2703);
  const w = world(l.world);
  // One learned from a fight, on top of what the years taught.
  l.moves = { eq: [], learned: ["folded-step"], xp: {}, picked: false };
  assert.ok(BASICS.some((m) => m.id === "strike") && BASICS.some((m) => m.id === "subdue") && BASICS.some((m) => m.id === "flee"));
  const known = knownMoves(l, w);
  assert.ok(known.some((m) => m.id === "folded-step"), "a move you learned is yours to equip");
  assert.ok(known.length >= 2, "your spells and techniques give you moves too");
  const slots = slotsOf(l);
  assert.ok(slots >= 4 && slots <= 8);
  // Equipping keeps only moves you know, at most one per slot.
  const ids = [...known.map((m) => m.id), "no-such-move", ...known.map((m) => m.id)];
  const eq = equipMoves(l, w, ids);
  assert.ok(eq.moves.eq.length <= slots);
  assert.ok(eq.moves.eq.every((id) => known.some((m) => m.id === id)));
  assert.equal(eq.moves.picked, true);
  assert.deepEqual(loadout(eq, w).map((m) => m.id), eq.moves.eq);
  assert.equal(autoMoves(eq).moves.picked, false);
  // Move levels: 10, the last one awakened.
  assert.equal(MOVE_LEVELS.length, 10);
  assert.equal(moveLevel(0), 1);
  assert.equal(moveLevel(150), 10);
  // The far schools: time, space, weight, endings and more, each with real moves.
  const schools = new Set(FAR_MOVES.map((m) => m.school));
  for (const s of ["time", "space", "gravity", "erasure", "seams", "ending", "unmaking", "margin", "star", "divine"]) assert.ok(schools.has(s), `far school ${s}`);
  assert.ok(moveDef("strike"));
});

test("a capture: beaten down under a third and pinned, they're taken alive", () => {
  const l = grown("grey", 2704);
  let won = 0;
  let alive = 0;
  for (let i = 0; i < 20; i++) {
    const me = structuredClone(l);
    me.rng = (me.rng + i * 977) >>> 0;
    const r = battleThrough(me, foeAt(me, 0.6), { lethal: 0.05, alive: true, title: "Bring them in" });
    if (r.fights[0].won) won++;
    if (r.fights[0].subdued) alive++;
  }
  assert.ok(won >= 12, `wins against a weaker foe (${won}/20)`);
  assert.ok(alive >= 1, `some are taken alive with Subdue (${alive})`);
});

test("defend, waves, terrain and a boss's second life", () => {
  const l = grown("tenka", 2705);
  run(l, (c) => {
    const o = { st: { me: 100, foe: 100, hp: 100, foeHp: 100, taken: 1, dealt: 1, regen: 0, foeRegen: 0, ward: 0, dodge: 0, stamina: 80, foeStun: 0, notes: [], rounds: [] }, me: 100, mySpeed: 100, myT: 3, foeT: 3, uni: 100, start: 100, crit: 0, first: false };
    const res = { kind: "act", id: "", rng: 1 };
    const defend = makeBattle(c, foeAt(c.l), { scenario: { kind: "defend", ward: "a scared witness" }, terrain: "forest" }, o, res);
    assert.ok(defend.f.some((f) => f.id === "ward" && f.name === "a scared witness"), "the one you guard is on the field");
    assert.equal(defend.terrain, "forest");
    const waves = makeBattle(c, foeAt(c.l), { waves: [foeAt(c.l, 0.5), foeAt(c.l, 0.5)] }, o, res);
    assert.equal(waves.waves.length, 2, "two more waves wait");
    const boss = makeBattle(c, foeAt(c.l, 1, { boss: true, phases: [{ heal: 50, boost: 1.1, note: "It gets up." }] }), {}, o, res);
    const main = boss.f.find((f) => f.side === "foe");
    assert.ok(main.boss);
    // Knock it down once: it comes back.
    main.hp = 1;
    for (let i = 0; i < 30 && !boss.over && main.phases.length; i++) turn(c, boss, "strike", main.id);
    assert.ok(boss.log.some((x) => /gets up/.test(x.text)), "a boss rises again once");
    assert.equal(main.phases.length, 0);
    const st = finalState(boss);
    assert.ok(typeof st.hp === "number");
  });
});

test("an exact copy of you is a fair fight", () => {
  const l = grown("tenka", 2706, 30);
  let won = 0;
  const n = 60;
  for (let i = 0; i < n; i++) {
    const me = structuredClone(l);
    me.rng = (me.rng + i * 7919) >>> 0;
    const r = battleThrough(me, { name: "your mirror", rating: rating(me, world(me.world)), kind: "mirror", world: me.world, abilities: me.abilities.map((a) => a.id), tags: [] }, { lethal: 0, title: "Mirror" });
    if (r.fights[0].won) won++;
  }
  assert.ok(won > n * 0.25 && won < n * 0.78, `a copy of you wins about half the time (you won ${won}/${n})`);
});

test("spoils: after a win, take a move, absorb a skill, devour, spare or leave", () => {
  const l = turns(lived("grimoire", 2707));
  l.abilities.push({ id: "devourer", lv: 1, xp: 0 });
  // Find a won fight that offers spoils.
  let life = l;
  let spoils = null;
  for (let i = 0; i < 30 && !spoils; i++) {
    life = structuredClone(l);
    life.rng = (life.rng + i * 31) >>> 0;
    const r = battleAuto(trouble(life).life);
    if (r.life.spoils) [life, spoils] = [r.life, r.life.spoils];
  }
  assert.ok(spoils, "a win offers spoils");
  assert.equal(spoils.devour, true, "a devourer can devour");
  assert.equal(act(life, "rest").life, life, "nothing else until you choose");
  const was = life.flags.feast ?? 1;
  const ate = takeSpoils(life, "devour").life;
  assert.equal(ate.spoils, null);
  assert.ok(ate.flags.feast > was, "feasting multiplies your growth");
  assert.equal(ate.stats.health, healthCap(ate), "healed as far as the wounds allow");
  const spared = takeSpoils(life, "spare").life;
  assert.equal(spared.karma, (life.karma ?? 0) + 1);
  assert.equal(takeSpoils(life, "leave").life.spoils, null);
});

test("growth from fighting: battle × is feast × forged × awakened, and it's in the total", () => {
  const l = grown();
  assert.equal(battleGrowth(l), 1);
  l.flags.feast = 1.5;
  l.flags.forged = 10;
  const g = battleGrowth(l);
  assert.ok(Math.abs(g - 1.5 * Math.pow(1.03, 10)) < 1e-6);
  l.flags.forged = 999;
  l.flags.feast = 99;
  assert.ok(battleGrowth(l) <= 4 * Math.pow(1.03, 30) * Math.pow(1.04, 15) + 1e-6, "capped");
  const gr = growthOf(l);
  assert.ok(gr.battle > 1 && gr.total >= gr.battle);
});

test("a map of every world: its towns and five wilds, joined by roads, with things to do", () => {
  for (const w of WORLDS) {
    const spots = mapOf(w.id);
    assert.equal(WILDS[w.id].length, 5, `${w.id} has five wilds`);
    assert.ok(spots.filter((s) => s.kind === "town").length >= 1, `${w.id} has towns on the map`);
    assert.ok(new Set(spots.map((s) => s.id)).size === spots.length, "ids are unique");
    for (const s of spots) assert.ok(s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100, `${w.id}/${s.id} sits on the paper`);
    const roads = roadsOf(w.id);
    for (const s of spots) assert.ok(roads.some(([a, b]) => a === s.id || b === s.id), `${w.id}/${s.id} has a road`);
  }
  const l = grown("wilds", 2708, 18);
  const spot = actions(l).filter((a) => a.id.startsWith("spot:"));
  assert.ok(spot.some((a) => a.id.startsWith("spot:explore:")) && spot.some((a) => a.id.startsWith("spot:hunt:")));
  const open = spot.find((a) => a.id.startsWith("spot:explore:") && a.can === true);
  assert.ok(open);
  const r = act(l, open.id);
  assert.ok(r.lines.length > 0, "exploring finds something");
});

test("a mission office in every world: a board of four around your rank, the same all year, and a trial to rank up", () => {
  assert.equal(MISSION_RANKS.join(""), "FEDCBAS");
  assert.equal(RANK_NEED.length, MISSION_RANKS.length);
  for (const w of WORLDS) assert.ok(OFFICES[w.id]?.name, `${w.id} has an office`);
  const l = grown("grey", 2709, 16);
  const boards = [];
  for (let i = 0; i < 2; i++)
    run(l, (c) => {
      boards.push(boardOf(c));
    });
  assert.equal(boards[0].length, 4);
  assert.deepEqual(boards[0].map((m) => m.title), boards[1].map((m) => m.title), "the same board all year");
  assert.ok(boards[0].every((m) => m.rank <= 2), "a new member's board is around rank F");
  const ms = actions(l).filter((a) => a.id.startsWith("mission:"));
  assert.equal(ms.length, 5, "four missions and the trial");
  const trial = ms.find((a) => a.id === "mission:trial");
  assert.match(String(trial.can), /Needs 20 office points/);
  // Take one turn by turn and finish it.
  const pick = ms.find((a) => a.id !== "mission:trial" && a.can === true);
  let life = act(turns(l), pick.id).life;
  for (let i = 0; i < 6 && (life.battle || life.pending || life.spoils); i++) {
    if (life.battle) life = battleAuto(life).life;
    else if (life.spoils) life = takeSpoils(life, "leave").life;
    // Since 0.29 every mission asks how you go about it first.
    else if (life.pending?.event === "mission-lead") life = choose(life, life.pending.options[0].id).life;
    else life = run(life, () => {}).life, (life = { ...life, pending: null });
  }
  const off = life.office?.grey;
  assert.ok(off, "the office knows you now");
  assert.equal(off.done + off.failed, 1, "the mission counted once");
  assert.equal(actions(life).find((a) => a.id === pick.id).can, "Done this year");
  run(l, (c) => assert.equal(missionActions(c).length, 5));
});

test("worlds ranked by power, the far realms above them, the Legends in them, and the ranks past Beyond", () => {
  const t = powerTable();
  for (let i = 1; i < t.length; i++) assert.ok(t[i - 1].power >= t[i].power, "sorted strongest first");
  assert.equal(t.filter((x) => x.far).length, FAR_REALMS.length);
  assert.ok(t[0].far, "a far realm is at the top");
  assert.equal(t.filter((x) => !x.far).length, WORLDS.length);
  assert.ok(LEGENDS.length >= 12);
  for (const g of LEGENDS) {
    assert.ok(FAR_REALMS.some((r) => r.id === g.realm), `${g.name} lives in a far realm`);
    assert.ok(g.moves.length >= 2 && g.moves.every((m) => moveDef(m)), `${g.name} has real moves`);
  }
  assert.equal(rankOf(40000).name, "Beyond");
  assert.equal(rankOf(70000).name, "Heaven-Splitter");
  assert.equal(rankOf(300000).name, "Law-Breaker");
  assert.equal(rankOf(1e7).name, "Outside the Story");
});

test("the Codex explains turn-based fights, moves, the office, the map and the far realms, and 0.27 is in What's new", () => {
  const c = codex();
  // The newest is the latest release's (life-v28.test.mjs checks it); 0.27's page stays.
  assert.ok(c.some((e) => e.id === "new:0.27"));
  const ids = new Set(c.map((e) => e.id));
  for (const e of c) for (const r of e.related ?? []) assert.ok(ids.has(r), `${e.id} links to ${r}`);
  const titles = c.map((a) => a.title).join(" | ");
  for (const t of ["Fights turn by turn", "Moves", "Mission offices", "The map", "The Far Reaches"]) assert.ok(titles.includes(t), `Codex has ${t}`);
});

test("an animal fights like one: no ki or energy moves, no world energy in it, and it doesn't talk", () => {
  const w = world("tenka");
  assert.ok(isAnimal({ name: "a giant bear" }) && isAnimal({ name: "a dinosaur" }) && isAnimal({ name: "x", kind: "beast" }));
  assert.ok(!isAnimal({ name: "a desert bandit" }) && !isAnimal({ name: "a tournament brawler" }));
  // Found in a playtest: a Tenka bear used Ki sense and Energy blast.
  const bear = foeMoves({ name: "a giant bear", rating: 120, tags: ["energy", "ki", "armored"] }, w);
  assert.ok(bear.includes("maul") && bear.includes("gnash") && bear.includes("iron-hide"), bear.join());
  assert.ok(!bear.some((m) => m.startsWith("tech:") || m === "energy-blast"), bear.join());
  const snake = foeMoves({ name: "a rock serpent", rating: 60 }, w);
  assert.ok(snake.includes("venom-bite") && !snake.includes("iron-hide"), snake.join());
  // A bandit still fights with the world's techniques.
  const bandit = foeMoves({ name: "a desert bandit", rating: 120, tags: ["energy", "ki"] }, w);
  assert.ok(bandit.some((m) => m.startsWith("tech:") || m === "energy-blast"), bandit.join());
  // Dressed for a fight, a bear is a beast, not a ki user, and carries traits only.
  run(grown("tenka"), (c) => {
    for (const tier of [2, 5, 8]) {
      const d = dressFoe(c, { name: "a giant bear", rating: 120 }, tier);
      assert.ok(d.tags.includes("beast") && !d.tags.includes("ki") && !d.tags.includes("energy"), d.tags.join());
      for (const id of d.abilities ?? []) assert.equal(ABILITY_KIND(id), "trait", id);
    }
  });
  // Beaten, a bear doesn't kneel and speak: it follows you or it doesn't.
  let seen = 0;
  for (let seed = 1; seed < 400 && seen < 1; seed++) {
    const l = grown("tenka", seed, 30);
    l.presence = 400;
    l.renown = 400;
    const r = run(l, (c) => maybeSubmit(c, { name: "a giant bear", rating: 20 }));
    if (r.life.pending?.event === "submit") {
      seen++;
      assert.match(r.life.pending.text, /lowers its head/);
      assert.doesNotMatch(r.life.pending.text, /Let me follow you/);
    }
  }
  assert.equal(seen, 1, "a beaten bear offered to follow at least once in 400 tries");
});
