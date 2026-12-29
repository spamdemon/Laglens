// Kakusei Life 0.33: the game fights back. Wrath from the pantheons you've bled, gods who strike first when
// you grow too strong, what lives beyond your world sensing you, challengers your name draws, and the veil
// against all of it; careless deaths (overreach); challenges; where and how you're born; years lived through
// a body swap; the run's history and tally; and the bugs a playtest found (a being bound again and again, a
// grimoire sought again and again, no way to have a child on the Blood road), with the bug hunter's quick run.
import test from "node:test";
import assert from "node:assert/strict";
import { act, actions, ageUp, loopBack, newLife, rating, run } from "../src/life/engine.ts";
import { xpNeed } from "../src/life/systems.ts";
import { GODS } from "../src/life/skills-divine.ts";
import { GOD_POWER } from "../src/life/ascent.ts";
import {
  anomalyOf,
  drawnOdds,
  estimateLived,
  godsWary,
  livedOf,
  livedText,
  reckonView,
  SEEKERS,
  sensedOdds,
  strikeLine,
  strikeOdds,
  wrathOdds,
} from "../src/life/reckoning.ts";
import { CHALLENGES, challengeBlock, cleanChallenges, CRUEL } from "../src/life/challenges.ts";
import { BIRTHS, birthPlaces } from "../src/life/origins.ts";
import { bindBlock } from "../src/life/spoils.ts";
import { godsBeside, teamHelp, teamOf } from "../src/life/team.ts";
import { PEOPLE_GROWTH, peopleGrowth, SURGE_MAX } from "../src/life/mult.ts";
import { hunt, report } from "./life-bughunt.mjs";
import { runReport } from "../src/life/report.ts";
import { codex, NEWS } from "../src/life/codex.ts";
import { readFileSync } from "node:fs";

const can = (l, id) => actions(l).find((a) => a.id === id)?.can;
/** A grown soul with a great power from beyond, as the god tests use. */
const hero = (o = {}) => {
  const l = newLife({ world: "grimoire", seed: 3301, year: 960, ...o }).life;
  l.age = 30;
  l.lived = 30;
  l.ap = 40;
  l.sp = 3;
  l.pending = null;
  l.best.tier = 8;
  l.foreign = 60000;
  l.karma = 50;
  l.skills.fightiq = 60;
  return l;
};
/** Ages a life up n years, healed and with nothing pending, as a careful player would. */
const years = (l, n) => {
  let cur = l;
  for (let i = 0; i < n && cur.alive; i++) {
    cur.pending = null;
    cur.battle = null;
    cur.spoils = null;
    cur.stats.health = 100;
    cur.wounds = [];
    cur.conditions = [];
    cur = ageUp(cur).life;
  }
  return cur;
};

// ------------------------------------------------------------------ years lived

test("years lived count every year, through a body swap that makes you young again, and old saves get the least it can be", () => {
  const l = newLife({ world: "tenka", seed: 3302 }).life;
  assert.equal(livedOf(l), l.age);
  let cur = years(l, 5);
  assert.equal(cur.lived, cur.age);
  // A vessel's body: age goes back to the body's, years lived don't.
  cur.lived = 452;
  cur.age = 20;
  cur = years(cur, 1);
  assert.equal(cur.age, 21);
  assert.equal(cur.lived, 453);
  assert.equal(livedText(cur), "453 years lived");
  // A 0.32 save never counted: the oldest line in the log says how long at least.
  const old = structuredClone(cur);
  delete old.lived;
  old.log[0] = { ...old.log[0], year: old.birthYear + old.age - 450, age: 0 };
  assert.equal(estimateLived(old), 450);
  assert.equal(livedText(old), "at least 450 years lived");
  // A life that dies in the middle of a year still counts that year (the bug hunter found it a year behind).
  const d = years(newLife({ world: "tenka", seed: 3303 }).life, 3);
  assert.equal(d.lived, d.age);
});

test("every tenth year lived goes in the run's history: power, rank, money, renown, wins, people", () => {
  const l = years(newLife({ world: "valleys", seed: 3304 }).life, 21);
  assert.ok(l.alive);
  const h = l.hist ?? [];
  assert.deepEqual(
    h.map((s) => s.lived),
    [10, 20],
  );
  for (const k of ["power", "rank", "money", "renown", "wins", "losses", "skills", "people", "health"]) assert.ok(k in h[1], k);
});

// ------------------------------------------------------------------ the gods fight back

test("wrath: a pantheon whose gods you killed sends someone, less often if one of them yielded or you're veiled, twice as often when Hunted", () => {
  const l = hero();
  assert.equal(wrathOdds(l, "greek"), 0, "no blood, no wrath");
  l.flags["slain:zeus"] = 1;
  assert.equal(wrathOdds(l, "greek"), 0.08);
  l.flags["slain:hades"] = 1;
  assert.equal(Math.round(wrathOdds(l, "greek") * 100) / 100, 0.11);
  assert.equal(wrathOdds(l, "norse"), 0, "Odin's lot don't care about Zeus");
  const y = structuredClone(l);
  y.flags["yielded:athena"] = 1;
  assert.equal(Math.round(wrathOdds(y, "greek") * 1000) / 1000, 0.055);
  const hunted = { ...structuredClone(l), challenges: ["hunted"] };
  assert.equal(Math.round(wrathOdds(hunted, "greek") * 100) / 100, 0.22);
  // Every pantheon at its worst: never past 45% a year.
  const all = structuredClone(l);
  for (const g of GODS) all.flags[`slain:${g.id}`] = 1;
  all.reckon = { wrath: { greek: { heat: 20, quiet: 0, won: 0, lost: 0 } }, struck: { won: 0, lost: 0, quiet: 0 }, sensed: { won: 0, lost: 0, quiet: 0 }, drawn: { won: 0, lost: 0, quiet: 0 } };
  assert.equal(wrathOdds(all, "greek"), 0.45);
});

test("wrath comes: over the years the Greek gods send their own after the one who killed four of them, and each fight is counted", () => {
  let l = hero();
  for (const g of ["zeus", "hades", "athena", "hermes"]) l.flags[`slain:${g}`] = 1;
  l = years(l, 40);
  const w = l.reckon?.wrath?.greek;
  assert.ok(w && w.heat >= 1, "wrath came at least once in 40 years");
  assert.equal(w.won + w.lost, w.heat);
  assert.ok(l.log.some((x) => /came down from .* for you: the greek gods haven't forgotten/i.test(x.text)), "the story says so");
  if (l.alive) assert.ok(w.quiet > 0);
});

test("a god strikes first once you pass the line, unless the gods are fond of you; Hunted lowers the line", () => {
  const weak = newLife({ world: "tenka", seed: 3305 }).life;
  weak.age = 30;
  assert.equal(strikeOdds(weak), 0);
  const l = hero();
  assert.equal(strikeLine(l), GOD_POWER * 0.8);
  assert.ok(strikeOdds(l) > 0 && strikeOdds(l) <= 0.15);
  assert.equal(strikeLine({ ...l, challenges: ["hunted"] }), GOD_POWER * 0.6);
  // Every god fond of you (favour 30 or more): nobody comes.
  const fond = structuredClone(l);
  fond.favour = Object.fromEntries(GODS.map((g) => [g.id, 30]));
  assert.equal(strikeOdds(fond), 0);
  // Veiled: 40%.
  const v = structuredClone(l);
  v.reckon = { wrath: {}, struck: { won: 0, lost: 0, quiet: 0 }, sensed: { won: 0, lost: 0, quiet: 0 }, drawn: { won: 0, lost: 0, quiet: 0 }, veil: true };
  assert.equal(Math.round(strikeOdds(v) * 1e6), Math.round(strikeOdds(l) * 0.4 * 1e6));
});

test("every god you slay or make yield makes the rest warier: ×1.05 each, ×1.6 at most", () => {
  const l = hero();
  assert.equal(godsWary(l), 1);
  l.flags["slain:zeus"] = 1;
  l.flags["yielded:odin"] = 1;
  assert.equal(godsWary(l), 1.1);
  for (const g of GODS) l.flags[`slain:${g.id}`] = 1;
  assert.equal(godsWary(l), 1.6);
});

// ------------------------------------------------------------------ careless deaths

test("sensed from beyond: a power past your world's ceiling, gods slain, roads and Far Reaches ring out, and the veil hushes it", () => {
  const quiet = newLife({ world: "tenka", seed: 3306 }).life;
  quiet.age = 30;
  assert.equal(anomalyOf(quiet).score, 0);
  assert.equal(sensedOdds(quiet), 0);
  const l = hero();
  for (const g of ["zeus", "hades", "odin", "ra"]) l.flags[`slain:${g}`] = 1;
  const a = anomalyOf(l);
  assert.ok(a.score >= 2, `rings out at ${a.score}`);
  assert.ok(a.why.some((x) => /ceiling/.test(x)) && a.why.includes("4 gods slain"));
  assert.ok(sensedOdds(l) > 0 && sensedOdds(l) <= 0.12);
  l.reckon = { wrath: {}, struck: { won: 0, lost: 0, quiet: 0 }, sensed: { won: 0, lost: 0, quiet: 0 }, drawn: { won: 0, lost: 0, quiet: 0 }, veil: true };
  assert.ok(anomalyOf(l).score < a.score && anomalyOf(l).why.includes("veiled (×0.35)"));
  // The watchers are Kakusei's own, each with moves and a speed.
  assert.equal(SEEKERS.length, 5);
  for (const s of SEEKERS) assert.ok(s.name && s.moves.length >= 2 && s.speed > 0, s.name);
});

test("overreach: training on under 15 health can kill you; under 25 the body warns you once", () => {
  let deaths = 0;
  let warned = 0;
  for (let i = 0; i < 60; i++) {
    const l = newLife({ world: "tenka", seed: 3400 + i }).life;
    l.age = 20;
    l.ap = 6;
    l.pending = null;
    l.stats.health = i % 2 ? 10 : 20;
    const r = act(l, "train-body").life;
    if (!r.alive && r.cause === "trained past what was left of them") deaths++;
    if (r.log.some((x) => /Your body warned you/.test(x.text))) warned++;
  }
  assert.ok(warned >= 25, `warned ${warned}`);
  assert.ok(deaths >= 0 && deaths <= 8, `deaths ${deaths}`);
});

test("challengers: a big name draws them, a win streak draws stronger ones, and the veil halves it", () => {
  const l = hero();
  l.renown = 100;
  assert.equal(drawnOdds(l), 0);
  l.renown = 800;
  assert.equal(drawnOdds(l), 0.2);
  l.renown = 400;
  l.flags.streak = 20;
  assert.equal(Math.round(drawnOdds(l) * 1000), 160);
});

test("the veil: needs control 40; while veiled your renown doesn't grow; dropping it lets it grow again", () => {
  const l = hero();
  l.stats.control = 30;
  assert.equal(can(l, "reckon:veil"), "Needs control 40");
  l.stats.control = 60;
  let cur = act(l, "reckon:veil").life;
  assert.ok(cur.reckon.veil);
  const r0 = cur.renown;
  cur.renown += 50;
  cur = years(cur, 1);
  assert.equal(cur.renown, r0, "held where it was");
  cur.ap = 40;
  cur.pending = null;
  cur = act(cur, "reckon:unveil").life;
  assert.ok(!cur.reckon.veil);
  assert.equal(reckonView(cur).veil, false);
});

test("the reckoning view has everything the Gods tab and the report need", () => {
  const l = hero();
  l.flags["slain:zeus"] = 1;
  const v = reckonView(l);
  assert.equal(v.lived, 30);
  assert.deepEqual(
    v.wrath.map((w) => w.id),
    ["greek"],
  );
  for (const k of ["strike", "sensed", "drawn", "wary"]) assert.ok(k in v, k);
  assert.ok(v.sensed.why.length >= 1);
});

// ------------------------------------------------------------------ challenges

test("six challenges, kept for the life and carried to an heir; unknown ones are dropped", () => {
  assert.deepEqual(
    CHALLENGES.map((c) => c.id),
    ["solo", "mortal", "onebook", "ironsoul", "cruel", "hunted"],
  );
  assert.deepEqual(cleanChallenges(["hunted", "nope", "solo", "solo"]), ["solo", "hunted"]);
  const l = newLife({ world: "tenka", seed: 3307, challenges: ["solo", "cruel", "nope"] }).life;
  assert.deepEqual(l.challenges, ["solo", "cruel"]);
  assert.ok(l.log.some((x) => /Alone/.test(x.text) && /Cruel World/.test(x.text)));
  assert.equal(CRUEL, 1.25);
});

test("Alone: no recruiting, nobody bound, no team in a fight, no god's people beside you", () => {
  const l = hero({ challenges: ["solo"] });
  l.flags["yielded:odin"] = 1;
  l.people.push({ id: "f1", name: "Kesh", role: "follower", alive: true, age: 30, bond: 50, gender: "m", tier: 3 });
  assert.equal(teamOf(l).length, 0);
  assert.deepEqual(godsBeside(l), []);
  assert.equal(teamHelp(l), 0);
  assert.equal(challengeBlock(l, "team:recruit"), "Alone: no followers this life");
  assert.equal(challengeBlock(l, "person:f1:drill"), "Alone: no followers this life");
  assert.equal(bindBlock(l, { foe: "a bandit" }), "Alone: no followers this life");
  // Without the challenge Odin's people stand with you.
  const free = hero();
  free.flags["yielded:odin"] = 1;
  assert.deepEqual(godsBeside(free), ["odin"]);
  assert.ok(teamHelp(free) > 0);
});

test("Mortal: no vessel, no hidden death, no grudge vow, no deathless form", () => {
  const l = hero({ challenges: ["mortal"] });
  for (const id of ["vessel:take", "hidden:seal", "road:vow-grudge", "form:f3-oni"]) assert.equal(challengeBlock(l, id), "Mortal: no road to the Undying this life", id);
  assert.equal(challengeBlock(l, "train"), undefined);
});

test("One Book: the first grimoire held is the only one, even from a god who yielded", () => {
  const l = hero({ challenges: ["onebook"] });
  l.abilities.push({ id: "g-thor", lv: 3, xp: 0 });
  l.flags["yielded:zeus"] = 1;
  assert.equal(can(l, "god:seek:zeus"), "One Book: the first grimoire you hold is the only one");
});

test("Iron Soul: no time loop back to an earlier age", () => {
  const l = years(newLife({ world: "tenka", seed: 3308, challenges: ["ironsoul"] }).life, 12);
  assert.equal((l.anchors ?? []).length, 0);
  assert.equal(loopBack(l, 10), null);
  const free = years(newLife({ world: "tenka", seed: 3308 }).life, 12);
  assert.ok((free.anchors ?? []).length >= 1);
});

// ------------------------------------------------------------------ where and how you're born

test("twelve ways to be born (thirteen since 0.34's Marked), each doing what it says, in any open place of your world", () => {
  assert.equal(BIRTHS.length, 13);
  assert.equal(new Set(BIRTHS.map((b) => b.id)).size, 13);
  for (const b of BIRTHS) assert.ok(b.name && b.jp && b.blurb && b.does, b.id);
  const places = birthPlaces("tenka");
  assert.ok(places.length >= 2 && places.every((p) => !p.hidden));
  const where = places[1].id;
  const l = newLife({ world: "tenka", seed: 3309, where, how: "twin" }).life;
  assert.equal(l.place, where);
  assert.equal(l.birth, "twin");
  assert.ok(l.people.some((p) => p.role === "sibling" && p.age === 0 && p.bond >= 80), "a twin");
  const loss = newLife({ world: "tenka", seed: 3310, how: "loss" }).life;
  assert.ok(loss.people.some((p) => p.role === "mother" && !p.alive), "the mother died at the birth");
  const rich = newLife({ world: "tenka", seed: 3311, how: "feast" }).life;
  const plain = newLife({ world: "tenka", seed: 3311 }).life;
  assert.equal(rich.money - plain.money, 200);
  // A hidden place can't be a birthplace; a made-up one falls back to the world's first.
  const bad = newLife({ world: "tenka", seed: 3312, where: "nowhere" }).life;
  assert.ok(birthPlaces("tenka").some((p) => p.id === bad.place));
});

// ------------------------------------------------------------------ the bugs a playtest found

test("a being serves you once a life, a pact's champion never, and a full team takes no one", () => {
  const l = hero();
  assert.equal(bindBlock(l, { foe: "the Cinder Imp" }), undefined);
  l.flags["bound:the-cinder-imp"] = 1;
  assert.equal(bindBlock(l, { foe: "the Cinder Imp" }), "The Cinder Imp has served you once already this life");
  assert.equal(bindBlock(l, { foe: "the Brand Fiend's champion" }), "A pact's champion belongs to the demon, not to you");
  for (let i = 0; i < 12; i++) l.people.push({ id: `t${i}`, name: `T${i}`, role: "follower", alive: true, age: 30, bond: 50, gender: "f", tier: 3 });
  assert.match(String(bindBlock(l, { foe: "a bandit" })), /^Your team is full/);
  // An animal is tamed, not bound: none of this applies.
  assert.equal(bindBlock(l, { foe: "the great worm", animal: true }), undefined);
});

test("a grimoire you hold can't be sought again, and a dead god gives nothing", () => {
  const l = hero();
  l.abilities.push({ id: "g-odin", lv: 10, xp: 0 });
  l.flags["yielded:odin"] = 1;
  assert.match(String(can(l, "god:seek:odin")), /^You already hold/);
  l.flags["slain:zeus"] = 1;
  assert.equal(can(l, "god:seek:zeus"), "Zeus is dead: there's no one left to give it");
});

test("children: anyone grown can take in a child, once every three years (the Blood road's own reason is in the 0.25 tests)", () => {
  let l = newLife({ world: "tenka", seed: 3313 }).life;
  l.age = 30;
  l.lived = 30;
  l.ap = 6;
  l.pending = null;
  l.money = 500;
  assert.equal(can(l, "adopt"), true);
  l = act(l, "adopt").life;
  const kid = l.people.find((p) => p.role === "child" && p.note === "taken in");
  assert.ok(kid && kid.age <= 8);
  assert.equal(l.money, 450);
  l.ap = 6;
  assert.equal(can(l, "adopt"), "Once every three years");
  const young = newLife({ world: "tenka", seed: 3314 }).life;
  young.age = 15;
  assert.equal(can(young, "adopt"), "From age 20");
});

test("near-death surges: plain folk ×1.01, humans ×1.02, the star-born most, a few fighting peoples more, at most twelve a life", () => {
  assert.equal(SURGE_MAX, 12);
  // Since 0.34 (budget.ts) humans surge ×1.02; a people with no growth of its own still ×1.01.
  assert.equal(peopleGrowth({ world: "tenka", race: "human" }).surge, 0.02);
  assert.equal(peopleGrowth({ world: "tenka", race: "nobody" }).surge, 0.01);
  const best = [...PEOPLE_GROWTH].sort((a, b) => b.surge - a.surge);
  assert.equal(best[0].key, "tenka/star");
  assert.ok(best[0].surge <= 0.08);
  // Most peoples sit at ×1.02 or less; only a few built to fight edge past it.
  assert.ok(PEOPLE_GROWTH.filter((g) => g.surge > 0.02).length <= 5);
  // Twelve surges at the most a plain soul can get: ×1.13, not the ×2 and more of 0.32.
  assert.ok(1.01 ** SURGE_MAX < 1.13);
});

// ------------------------------------------------------------------ the run report

test("the run report: start, growth, stats, skills, people, fights by kind, the reckoning, places, Chronicle and history, with no names or story", () => {
  let l = newLife({ world: "grimoire", seed: 3316, how: "storm", challenges: ["hunted"] }).life;
  l = years(l, 22);
  l.tally = { "won:bandit": 4, "lost:bandit": 1, "won:god": 1, close: 2, bound: 1 };
  l.flags["slain:zeus"] = 1;
  const r = runReport(l);
  const text = r.join("\n");
  for (const head of ["Start:", "Power:", "Growth ×", "Stats:", "Elements:", "Skills:", "People:", "Fights by kind", "Fight shape:", "Wrath:", "Struck first", "Places:", "Chronicle:", "History"])
    assert.ok(r.some((x) => x.startsWith(head)), head);
  assert.match(text, /birth: storm \(In a storm\)/);
  assert.match(text, /challenges: Hunted/);
  assert.match(text, /bandit 4-1/);
  assert.match(text, /greek \(1 slain/);
  assert.equal(r.filter((x) => /^  \d+\/\d+:/.test(x)).length, 2, "a line at 10 and 20 years lived");
  // Nobody's name and no line of the story.
  for (const p of l.people) assert.ok(!text.includes(p.name), p.name);
  for (const line of l.log.slice(-30)) if (line.text.length > 30) assert.ok(!text.includes(line.text), line.text);
});

// ------------------------------------------------------------------ the Codex and Ask

test("the Codex and Ask know 0.33 (counts only for Ask)", () => {
  const all = codex();
  const ids = new Set(all.map((e) => e.id));
  for (const id of ["new:0.33", "life:reckoning", "life:challenges", "life:births", "life:lived", "faq:kids", "faq:veil", "faq:lived"]) assert.ok(ids.has(id), id);
  // Found by id, right after the update that followed it: positions shift with every update.
  const at033 = NEWS.findIndex((n) => n.id === "new:0.33");
  assert.ok(at033 > 0, "new:0.33 is in What's new, not first");
  assert.equal(NEWS[at033 - 1].id, "new:0.34");
  assert.equal(all.filter((e) => e.sub === "Newest").length, 1);
  for (const e of all) for (const r of e.related ?? []) assert.ok(ids.has(r), `${e.id} links to ${r}`);
  const ch = all.find((e) => e.id === "life:challenges").body.join(" ");
  for (const x of CHALLENGES) assert.ok(ch.includes(x.name), x.name);
  const born = all.find((e) => e.id === "life:births").body.join(" ");
  for (const b of BIRTHS) assert.ok(born.includes(b.name), b.name);
  const reck = all.find((e) => e.id === "life:reckoning").body.join(" ");
  assert.match(reck, /12,800/, "the strike line is 80% of the gods' power");
  assert.match(reck, /×1\.6/);
  const fields = readFileSync("crates/kakusei-core/src/life.rs", "utf8");
  for (const w of ["yearsLived", "yearsLivedEstimated", "challenges", "reckoning", "fightTally", "winStreak", "childrenTakenIn"]) assert.ok(fields.includes(`"${w}"`), w);
  const ask = readFileSync("crates/kakusei-core/src/assistant/mod.rs", "utf8");
  assert.match(ask, /Since 0\.33 the game fights back/);
  for (const x of CHALLENGES) assert.ok(ask.includes(x.name), x.name);
  assert.match(ask, /never who came/);
});

// ------------------------------------------------------------------ the bug hunter

test("the bug hunter: a short run in every world with all five styles finds no bugs", () => {
  const h = hunt({ lives: 5, years: 40, seed: 33 });
  assert.equal(h.lives, 50);
  assert.ok(h.steps > 500, `${h.steps} actions`);
  assert.deepEqual(
    h.hard.map((f) => `${f.kind}: ${f.what}`),
    [],
    report(h),
  );
});

test("an easy win teaches the skills you used no more than a loss; a fight near your strength four times as much", () => {
  // Skill experience banked so far, through level-ups.
  const banked = (l) => {
    const a = l.abilities.find((x) => x.id === "thick-skin");
    let n = a.xp;
    for (let lv = 1; lv < a.lv; lv++) n += xpNeed("thick-skin", lv);
    return n;
  };
  const fresh = (seed) => {
    const l = hero({ seed });
    l.abilities = [{ id: "thick-skin", lv: 1, xp: 0 }];
    return l;
  };
  let easy = 0;
  let near = 0;
  for (let i = 0; i < 30 && !(easy && near); i++) {
    const l = fresh(3340 + i);
    const e = run(l, (c) => c.fight({ name: "a stray", rating: 1, kind: "human", tags: [], abilities: [] }, { lethal: 0, title: "Easy" }));
    if (!easy && e.life.alive && e.life.wins > l.wins) easy = banked(e.life);
    const n = run(l, (c) => c.fight({ name: "a match", rating: rating(c.l, c.w) * 0.9, kind: "human", tags: [], abilities: [] }, { lethal: 0, title: "Near" }));
    if (!near && n.life.alive && n.life.wins > l.wins) near = banked(n.life);
  }
  assert.ok(easy > 0, "won an easy fight");
  assert.ok(near > 0, "won a fight near your strength");
  assert.ok(Math.abs(near / easy - 4) < 0.01, `near ${near} vs easy ${easy}`);
});
