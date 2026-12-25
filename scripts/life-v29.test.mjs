// node --test scripts/ : Kakusei Life 0.29: curses from the myths, fights that
// aren't sure wins (read moves, Legends and examiners near your strength),
// growth at the pace of a life, movesets you keep and swap, and missions with
// ways in, leads, rank perks and an early trial.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, apFor, battleAct, battleThrough, choose, newLife, openFightState, openingOf, rating, riseInstant, run, world } from "../src/life/engine.ts";
import { blowCap, BLOW_CAP, BLOW_FLOOR, DODGE_CAP, MEND_CAP, riseTo, WARD_CAP } from "../src/life/core.ts";
import { makeBattle, RISE_EDGE } from "../src/life/battle.ts";
import { MISSION_RISE } from "../src/life/missions.ts";
import { BEING_RISE } from "../src/life/ascent.ts";
import { CURSES, curseCap, curseDef, cursedBarren, cursesOf, godCurses, isGodCurse, skillLv } from "../src/life/curse-defs.ts";
import { breakOdds, endCurse, godCurse, layCurse } from "../src/life/curses.ts";
import { CURSE_SKILLS } from "../src/life/skills-curse.ts";
import { abilityDef } from "../src/life/skills.ts";
import { healthCap } from "../src/life/body.ts";
import { GODS } from "../src/life/skills-divine.ts";
import { READ_CAP, READ_FLOOR, READ_ODDS, READ_SOFT, readOf } from "../src/life/battle.ts";
import { LEGEND_AGE, LEGEND_RISE, LEGENDS, REACH_AGE } from "../src/life/legends.ts";
import { GOD_AGE } from "../src/life/ascent.ts";
import { carrySet, equipMoves, knownMoves, loadout, saveSet, SETS, slotsOf, swapMove } from "../src/life/moves.ts";
import { boardOf, CHAIN_STEPS, EXAM_RISE, officeYear, RANK_NEED, RANK_PERKS, STIPEND, trialNeed, wayOdds, WAYS } from "../src/life/missions.ts";
import { codex } from "../src/life/codex.ts";

const grown = (worldId = "tenka", seed = 2901, age = 22) => {
  const l = newLife({ world: worldId, seed, year: 500, origin: "village" }).life;
  l.age = age;
  l.ap = apFor(l);
  l.pending = null;
  l.flags.manual = 0;
  return l;
};
const turns = (l) => ({ ...l, flags: { ...l.flags, manual: 1, turns: 1 } });
const withCtx = (l, fn) => {
  let out;
  const r = run(l, (c) => {
    out = fn(c);
  });
  return { life: r.life, out, lines: r.lines };
};

// ------------------------------------------------------------------ fights at your match

test("no one blow at your match takes more than BLOW_CAP; dodge, mending and wards from skills stack only so far", () => {
  assert.equal(blowCap(100, 100), BLOW_CAP);
  assert.equal(blowCap(40, 100), BLOW_FLOOR, "a weaker striker still lands a real blow");
  assert.ok(blowCap(200, 100) > 60 && blowCap(200, 100) < 100, "twice as strong hits far harder");
  assert.equal(blowCap(500, 100), 100);
  // A life with every edge piled on still starts each fight inside the limits.
  const l = grown();
  withCtx(l, (c) => {
    const foe = { name: "a sparring post", rating: rating(c.l, c.w), kind: "human", tags: [], abilities: [] };
    const o = openFightState(c, foe, {});
    assert.ok(o.st.dodge <= DODGE_CAP + 1e-9);
    assert.ok(o.st.regen <= MEND_CAP + 1e-9);
    assert.ok(o.st.ward <= WARD_CAP + 1e-9);
  });
});

test("someone who rises to meet you (missions by rank, beings, someone who came for you, examiners, Legends) brings your edge", () => {
  const weak = { name: "x", rating: 10 };
  assert.equal(riseTo(weak, 50).rating, 50);
  assert.equal(weak.rose, true);
  const strong = { name: "y", rating: 80 };
  riseTo(strong, 50);
  assert.equal(strong.rating, 80);
  assert.equal(strong.rose, undefined, "already strong enough: they didn't have to rise");
  assert.ok(MISSION_RISE.every((x, i) => i === 0 || x > MISSION_RISE[i - 1]), "higher ranks send stronger foes");
  assert.ok(MISSION_RISE[6] >= 1 && BEING_RISE >= 0.5 && RISE_EDGE > 0);
  // Turn by turn: the risen foe is as hard to hurt as you, hits with your edge, and shrugs off your opening.
  const l = turns(grown());
  l.flags.manual = 1;
  withCtx(l, (c) => {
    const foe = { name: "the challenger", rating: rating(c.l, c.w), kind: "human", tags: [], abilities: [], rose: true };
    const o = openFightState(c, foe, {});
    o.st.foeStun = 1;
    const b = makeBattle(c, foe, {}, openingOf(o), { kind: "act", id: "", rng: c.l.rng });
    const [me, them] = b.f;
    assert.ok(them.taken <= Math.max(me.taken, 1 - (1 - me.taken) * RISE_EDGE) + 1e-9);
    assert.ok(them.dealt >= 1 + Math.max(0, me.dealt - 1) * RISE_EDGE - 1e-9);
    assert.ok(them.dodge >= me.dodge * RISE_EDGE - 1e-9);
    assert.ok(!them.st.some((x) => x.id === "stunned"), "your opening doesn't catch them");
    assert.match(b.log.map((x) => x.text).join(" "), /came ready for you/);
  });
  // At once (no turns): the same edge folded into your numbers.
  const st = { dealt: 2, taken: 0.5, dodge: 0.2, regen: 3, ward: 10, foeRegen: 0, foeStun: 1, rounds: [] };
  riseInstant(st, { name: "the challenger" });
  assert.ok(st.dealt < 2 && st.taken > 0.5 && st.foeDodge > 0 && st.foeRegen > 0 && st.foeWard > 0 && st.foeStun === 0);
});

test("at your match a risen foe is a real fight: over many tries you lose some, and you come away hurt", () => {
  let won = 0;
  let hurt = 0;
  const N = 24;
  for (let i = 0; i < N; i++) {
    const l = turns(grown("tenka", 2950 + i, 30));
    l.flags.manual = 1;
    let foe;
    run(l, (c) => {
      foe = { name: "the challenger", rating: rating(c.l, c.w), kind: "human", world: c.w.id, tags: [], abilities: [] };
      riseTo(foe, rating(c.l, c.w) * 1.05);
    });
    const r = battleThrough(l, foe, { lethal: 0, title: "match" });
    const f = r.fights.find((x) => x.title === "match");
    if (!f) continue;
    if (f.won) won++;
    hurt += f.hpLost ?? 0;
  }
  assert.ok(won < N, `won ${won} of ${N}: not a sure thing`);
  assert.ok(won > 0, `won ${won} of ${N}: still winnable`);
  assert.ok(hurt / N >= 15, `lost ${Math.round(hurt / N)} health on average`);
});

// ------------------------------------------------------------------ curses

test("23 curses from the myths and from curse-casters, each leaving a skill of its own", () => {
  assert.equal(CURSES.length, 23);
  const gods = new Set(GODS.map((g) => g.id));
  for (const d of CURSES) {
    assert.ok(d.sev >= 1 && d.sev <= 5, d.id);
    assert.ok(d.years > 0 && d.myth && d.bite && d.breakWay && d.jp, d.id);
    for (const by of d.by) assert.ok(by === "mortal" || gods.has(by), `${d.id} from ${by}`);
    const s = abilityDef(d.skill);
    assert.ok(s, `${d.id} leaves ${d.skill}`);
    assert.ok(s.from.includes("curse"), d.skill);
  }
  // Every god has at least one curse of its own.
  for (const g of GODS) assert.ok(godCurses(g.id).length >= 1, g.id);
  assert.equal(CURSE_SKILLS.length, 24, "one skill a curse, and Curse-Breaker");
  // A god's curse leaves a rarer skill than a mortal one.
  const order = ["common", "uncommon", "rare", "epic", "legendary", "mythic"];
  const worstMortal = Math.max(...CURSES.filter((d) => !isGodCurse(d)).map((d) => order.indexOf(abilityDef(d.skill).rarity)));
  const leastGod = Math.min(...CURSES.filter(isGodCurse).map((d) => order.indexOf(abilityDef(d.skill).rarity)));
  assert.ok(leastGod > worstMortal);
});

test("a curse is laid, deepens if laid again, and ends with its skill: severity if lived through, twice that if broken", () => {
  let l = grown();
  ({ life: l } = withCtx(l, (c) => layCurse(c, "eagle", "zeus", "You lost to Zeus.")));
  assert.equal(cursesOf(l).length, 1);
  const left = l.curses[0].left;
  ({ life: l } = withCtx(l, (c) => layCurse(c, "eagle", "zeus", "Again.")));
  assert.equal(l.curses.length, 1);
  assert.equal(l.curses[0].left, left + 3, "laid again, it runs three years longer");
  // The eagle takes health off the cap.
  assert.ok(curseCap(l) > 0);
  assert.equal(healthCap(l), healthCap({ ...l, curses: [] }) - curseCap(l));
  // Lived through.
  ({ life: l } = withCtx(l, (c) => endCurse(c, "eagle", "lived")));
  assert.equal(l.curses.length, 0);
  assert.equal(l.abilities.find((a) => a.id === "cs-titan-liver")?.lv, curseDef("eagle").sev);
  assert.deepEqual(l.cursesEnded.map((x) => [x.id, x.how]), [["eagle", "lived"]]);
  // Broken: twice the level, and Curse-Breaker.
  let m = grown(undefined, 2902);
  ({ life: m } = withCtx(m, (c) => layCurse(c, "knot", "mortal", "A knot in your door.")));
  ({ life: m } = withCtx(m, (c) => endCurse(c, "knot", "broke")));
  assert.equal(m.abilities.find((a) => a.id === "cs-knot-undoer")?.lv, skillLv(curseDef("knot"), "broke"));
  assert.equal(skillLv(curseDef("knot"), "broke"), curseDef("knot").sev * 2);
  assert.ok(m.abilities.some((a) => a.id === "cs-breaker"));
});

test("a mortal curse is easier to break than a god's of the same severity; tries and karma help", () => {
  const l = grown();
  const on = { id: "x", by: "mortal", since: 20, left: 5, tries: 0 };
  const mortal = CURSES.find((d) => !isGodCurse(d) && d.sev === 3);
  const god = CURSES.find((d) => isGodCurse(d) && d.sev === 3 && !d.hard);
  const a = breakOdds(l, mortal, { ...on, id: mortal.id });
  const b = breakOdds(l, god, { ...on, id: god.id, by: god.by[0] });
  assert.ok(a > b, `mortal ${a} > god ${b}`);
  assert.ok(breakOdds(l, god, { ...on, id: god.id, by: god.by[0], tries: 4 }) > b, "each try makes the next likelier");
  for (const d of CURSES) {
    const p = breakOdds(l, d, { ...on, id: d.id, by: d.by[0] });
    assert.ok(p >= 0.03 && p <= 0.9, `${d.id} ${p}`);
  }
});

test("losing to a god can lay one of its own curses; Ra's curse leaves no day for a child; the era curse puts you back home when it ends", () => {
  let l = grown();
  ({ life: l } = withCtx(l, (c) => godCurse(c, "thoth")));
  assert.equal(l.curses.length, 1);
  assert.ok(curseDef(l.curses[0].id).by.includes("thoth"));
  let r = grown(undefined, 2903);
  ({ life: r } = withCtx(r, (c) => layCurse(c, "noday", "ra", "Ra.")));
  assert.equal(cursedBarren(r), true);
  let e = grown(undefined, 2904);
  const born = e.birthYear;
  ({ life: e } = withCtx(e, (c) => layCurse(c, "reckoning", "thoth", "Thoth.")));
  e.birthYear += 300;
  ({ life: e } = withCtx(e, (c) => endCurse(c, "reckoning", "lived")));
  assert.equal(e.birthYear, born, "back in your own time");
});

test("the Gods tab offers to break each curse, with its odds or its price, once a year", () => {
  let l = grown();
  ({ life: l } = withCtx(l, (c) => layCurse(c, "scattered", "set", "Set.")));
  const a = actions(l).find((x) => x.id === "curse:break:scattered");
  assert.ok(a, "a break action");
  assert.equal(a.group, "gods");
  assert.match(a.blurb, /level \d+/);
});

// ------------------------------------------------------------------ fights

test("read moves: a move used again and again in a row lands less often and softer, up to a cap, and fades when you change", () => {
  assert.equal(readOf({}, "x"), 0);
  assert.equal(readOf({ habit: { x: 1 } }, "x"), 0, "the first use isn't read");
  assert.equal(readOf({ habit: { x: 4 } }, "x"), 3);
  assert.ok(READ_ODDS * 10 > READ_CAP, "the odds penalty caps");
  assert.ok(1 - READ_SOFT * 20 < READ_FLOOR, "the damage cut has a floor");
  // In a real fight: Strike again and again builds a habit, and the log says when it's read.
  const l = turns(grown());
  let r = act(l, "trouble");
  let life = r.life;
  if (life.pending?.event === "encounter") life = choose(life, life.pending.options[0].id).life;
  if (!life.battle) return; // a quiet year: nothing to fight
  for (let i = 0; i < 4 && life.battle && !life.battle.over; i++) life = battleAct(life, "strike", "f0").life;
  const b = life.battle;
  if (b) {
    const me = b.f[0];
    assert.ok((me.habit?.strike ?? 0) >= 1);
  }
  const all = [...(r.lines ?? []), ...(life.battle?.log ?? [])].map((x) => x.text ?? x).join(" ");
  assert.ok(all.length > 0);
});

test("Legends rise to near your strength and take challengers from 20; the far realms open with your prime; the gods from 21", () => {
  assert.equal(LEGEND_AGE, 20);
  assert.equal(GOD_AGE, 21);
  assert.ok(LEGEND_RISE >= 0.8 && LEGEND_RISE < 1);
  for (let i = 1; i < REACH_AGE.length; i++) assert.ok(REACH_AGE[i] > REACH_AGE[i - 1]);
  const l = grown(undefined, 2905, 18);
  l.far = { realms: ["hourglass"] };
  const faces = actions(l).filter((a) => a.id.startsWith("legend:face:"));
  assert.ok(faces.length > 0, "the Legends of a reached realm are listed");
  for (const a of faces) assert.equal(a.can, "From age 20");
  assert.ok(LEGENDS.length > 0);
});

// ------------------------------------------------------------------ movesets

test("movesets: swap a move into a full slot, keep three sets, carry one, and switch before a fight's first move", () => {
  let l = grown();
  l.moves = { eq: [], learned: ["foreseen-hour", "weightless-touch", "folded-step", "heavy-hand", "place-swap"], xp: {} };
  const w = world(l.world);
  const known = knownMoves(l, w).map((m) => m.id);
  assert.ok(known.length > slotsOf(l));
  const carried = loadout(l, w).map((m) => m.id);
  assert.equal(carried.length, slotsOf(l));
  const out = carried[0];
  const inn = known.find((id) => !carried.includes(id));
  l = swapMove(l, w, out, inn);
  const after = loadout(l, w).map((m) => m.id);
  assert.equal(after[0], inn, "the new move takes the old one's slot");
  assert.ok(!after.includes(out));
  assert.equal(after.length, carried.length);
  // Swapping in a move you already carry changes nothing.
  assert.deepEqual(loadout(swapMove(l, w, after[1], after[2]), w).map((m) => m.id), after);
  // Keep it as set 1, change, then carry set 1 again.
  l = saveSet(l, w, 0);
  assert.equal(l.moves.sets.length, SETS);
  assert.deepEqual(l.moves.sets[0].ids, after);
  assert.equal(l.moves.sets[0].name, "Set 1");
  l = equipMoves(l, w, [known[0]]);
  l = carrySet(l, w, 0);
  assert.deepEqual(loadout(l, w).map((m) => m.id), after);
  // Equipping keeps the sets.
  assert.equal(equipMoves(l, w, [known[0]]).moves.sets.length, SETS);
  // Before the first move of a fight, the set changes the moves in the fight too.
  l = saveSet(equipMoves(l, w, known.slice(-2)), w, 1);
  const fightLife = { ...l, battle: { turn: 0, over: false, log: [], f: [{ id: "me", side: "me", moves: after }] } };
  const sw = carrySet(fightLife, w, 1);
  assert.deepEqual(sw.battle.f[0].moves, loadout(l, w).map((m) => m.id));
  assert.match(sw.battle.log.at(-1).text, /You switch to Set 2/);
  // After the first move it doesn't.
  const late = carrySet({ ...fightLife, battle: { ...fightLife.battle, turn: 2 } }, w, 1);
  assert.deepEqual(late.battle.f[0].moves, after);
});

// ------------------------------------------------------------------ missions

test("every mission asks how you go about it, with three ways and their odds, and the answer settles it", () => {
  for (const k of Object.keys(WAYS)) assert.equal(WAYS[k].length, 3, k);
  assert.ok(wayOdds(100, 0) > wayOdds(0, 0));
  assert.ok(wayOdds(50, 6) < wayOdds(50, 0));
  let seen = 0;
  for (let s = 0; s < 12; s++) {
    let l = grown(undefined, 3100 + s);
    const m = actions(l).find((a) => a.id.startsWith("mission:m") && a.can === true);
    if (!m) continue;
    const r = act(l, m.id);
    const p = r.life.pending;
    assert.equal(p?.event, "mission-lead", m.id);
    assert.equal(p.options.length, 3);
    for (const o of p.options) assert.match(o.label, /\(\w+\), about \d+%$/);
    const after = choose(r.life, p.options[0].id).life;
    const o = after.office.tenka;
    assert.equal(o.done + o.failed, 1, "the mission ended one way or the other");
    seen++;
  }
  assert.ok(seen >= 8);
});

test("a lead goes on the board as a chain: each step done moves it on, the last ends it, and a failed early step loses it", () => {
  let l = grown();
  l.office = { tenka: { rank: 1, points: 10, done: 2, failed: 0, chain: { step: 1, boss: "a warlord who calls the shots", rank: 2, from: "Hunt down someone" } } };
  const { out: board } = withCtx(l, (c) => boardOf(c));
  const step = board.find((m) => m.chain);
  assert.ok(step, "the lead is on the board");
  assert.equal(step.chain, 1);
  assert.equal(step.kind, "investigate");
  const a = actions(l).find((x) => x.id === `mission:${step.id}`);
  assert.match(a.label, /^Lead \(step 1 of 3\)/);
  // The last step costs 2 points and is a boss.
  l.office.tenka.chain.step = CHAIN_STEPS;
  const last = actions(l).find((x) => x.id === "mission:chain-3");
  assert.equal(last.cost, 2);
  // Played out with high odds, steps move the chain on until it's done.
  let x = grown(undefined, 3201);
  x.stats.mind = 100;
  x.stats.charm = 100;
  x.stats.body = 100;
  x.office = { tenka: { rank: 1, points: 10, done: 2, failed: 0, chain: { step: 1, boss: "a weak boss", rank: 0, from: "x" } } };
  for (let i = 0; i < CHAIN_STEPS && x.office.tenka.chain; i++) {
    const id = `mission:chain-${x.office.tenka.chain.step}`;
    const r = act(x, id);
    if (!r.life.pending) break;
    x = choose(r.life, r.life.pending.options[0].id).life;
    if (!x.alive) break;
    // A win can leave another question waiting (a beaten foe asking to follow you): answer it before the next step.
    for (let k = 0; k < 3 && x.pending && x.pending.event !== "mission-lead"; k++) x = choose(x, x.pending.options[0].id).life;
    x.office.tenka.taken = [];
  }
  const o = x.office.tenka;
  assert.ok(o.chains === 1 || !o.chain || o.failed > 0, "it ended, moved on, or was lost to a failure");
});

test("ranks bring something: pay, a medic, the archive, a stipend, a fifth posting; the trial halves its points when your deeds outgrow your rank", () => {
  assert.equal(RANK_PERKS.length, RANK_NEED.length);
  assert.ok(RANK_PERKS.slice(1).every((p) => p.length > 10));
  let l = grown();
  l.office = { tenka: { rank: 4, points: 300, done: 30, failed: 1 } };
  const { life: paid } = withCtx(l, (c) => officeYear(c));
  assert.equal(paid.money - l.money, STIPEND[4]);
  // A fifth posting at rank A.
  l.office.tenka.rank = 5;
  assert.equal(withCtx(l, (c) => boardOf(c)).out.length, 5);
  l.office.tenka.rank = 4;
  assert.equal(withCtx(l, (c) => boardOf(c)).out.length, 4);
  // The early trial: a strong life sits the rank D trial on half the points.
  const weak = grown(undefined, 3301, 13);
  assert.equal(withCtx(weak, (c) => trialNeed(c, 2)).out, RANK_NEED[2]);
  // The rank E examiner is tier 3: from tier 5 the trial needs half; below, all of it.
  for (const age of [14, 20, 26, 32]) {
    const x = grown(undefined, 3302 + age, age);
    for (const k of ["body", "spirit", "control", "mind"]) x.stats[k] = 100;
    const { out } = withCtx(x, (c) => [trialNeed(c, 1), c.tier()]);
    const [need, tier] = out;
    assert.equal(need, tier >= 5 ? Math.ceil(RANK_NEED[1] / 2) : RANK_NEED[1], `tier ${tier}, need ${need}`);
  }
  assert.ok(EXAM_RISE + 6 * 0.06 > 1, "the S examiner fights past your strength");
});

test("who beat you is kept (the last five), and the Codex explains 0.29", () => {
  let l = grown();
  for (let i = 0; i < 7; i++) {
    ({ life: l } = withCtx(l, (c) => c.fight({ name: `foe ${i}`, rating: rating(c.l, c.w) * 6, kind: "human", world: c.w.id, abilities: [], tags: [] }, { lethal: 0 })));
    l.alive = true;
    l.stats.health = 100;
  }
  assert.ok(l.lostTo.length <= 5);
  assert.ok(l.lostTo.length >= 3);
  const all = codex();
  for (const id of ["new:0.29", "gods:curses", "fight:match", "fight:moves", "fight:office"]) assert.ok(all.some((e) => e.id === id), id);
  assert.equal(all.find((e) => e.sub === "Newest").id, "new:0.29");
  const news = all.find((e) => e.id === "new:0.29");
  assert.match(news.body.join(" "), /curse/i);
});
