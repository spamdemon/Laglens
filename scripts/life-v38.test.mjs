// Kakusei Life 0.38: a cast of forty in every world. Who they are, how their powers grow, meeting them in their own
// years, their fates, the roster's counts and the soul's record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ageUp, battleAuto, choose, newLife, run, world } from "../src/life/engine.ts";
import {
  CAST40,
  FATE_BOND,
  MEET_AGE,
  OLD_CAST_POWERS,
  aroundIn,
  castMember,
  castOfWorld,
  castTier,
  castYear,
  growthAt,
  lifeEnd,
  meetCast,
  metThisLife,
  oldAt,
  rosterOf,
} from "../src/life/cast40.ts";
import { CAST } from "../src/life/threads-cast.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { NATURES } from "../src/life/natures.ts";
import { emptyLegacy, fixLegacy } from "../src/life/legacy.ts";
import { settleSoulBook } from "../src/life/soulbook.ts";
import { codex, NEWS } from "../src/life/codex.ts";

const settle = (l) => {
  for (let i = 0; i < 40 && (l.battle || l.pending); i++) l = l.battle ? battleAuto(l).life : choose(l, l.pending.options[0].id).life;
  return l;
};
/** A life of a world in a given year, at an age, strong or not. */
const lifeIn = (w, year, age, strong = false, seed = 7) => {
  const l = newLife({ world: w, seed, year: year - age }).life;
  l.age = age;
  if (strong) {
    for (const k of ["body", "spirit", "control", "mind"]) l.stats[k] = 95;
    l.potential = 12;
  }
  l.pending = undefined;
  return l;
};
const GROWTHS = ["early", "steady", "late", "sudden", "endless"];

// ------------------------------------------------------------------ who they are

test("every world has forty: thirty-seven of 0.38 in their own years and the three of 0.32 in any", () => {
  assert.equal(CAST40.length, 370);
  for (const w of WORLDS) {
    assert.equal(castOfWorld(w.id).length, 37, `${w.id} has 37 new`);
    assert.equal(CAST.filter((m) => m.world === w.id).length, 3, `${w.id} keeps its 0.32 three`);
    assert.equal(rosterOf(w.id).length, 40, `${w.id} has forty`);
  }
  for (const m of CAST) assert.ok(OLD_CAST_POWERS[m.id], `${m.id} of 0.32 has a power now`);
});

test("each is their own: a unique id and name, a nature, a power that grows one of five ways, a peak on the ladder", () => {
  const ids = new Set();
  for (const w of WORLDS) {
    const firsts = rosterOf(w.id).map((m) => m.name.split(" ")[0]);
    assert.equal(new Set(firsts).size, firsts.length, `${w.id}: no two of its forty share a first name`);
  }
  const natures = new Set(Object.keys(NATURES));
  for (const m of CAST40) {
    assert.ok(!ids.has(m.id), `${m.id} is unique`);
    ids.add(m.id);
    assert.ok(m.id.startsWith(`${m.world}-`), `${m.id} carries its world`);
    assert.ok(natures.has(m.nature), `${m.id} has a real nature`);
    assert.ok(GROWTHS.includes(m.growth), `${m.id} grows a known way`);
    assert.ok(m.peak >= 1 && m.peak <= 10, `${m.id} peaks on the ladder`);
    // Most wake young; a few late (the Pale Shore's gate guard sat forty years before his weight woke).
    if (m.growth === "sudden") assert.ok(m.wake >= 10 && m.wake <= 45, `${m.id} wakes at an age`);
    for (const k of ["name", "power", "does", "note", "line"]) assert.ok(m[k] && m[k].length > 2, `${m.id} has a ${k}`);
    assert.ok(!/[.]$/.test(m.does) && !/[.]$/.test(m.note), `${m.id}'s power and note end without a stop (the UI adds it)`);
    if (m.fate) assert.ok(m.fate.age >= 14 && m.fate.age < (m.span ?? 200), `${m.id}'s fate comes in their life`);
    if (m.span) assert.ok(m.span > 80, `${m.id} is long-lived`);
  }
});

test("they're spread over each world's history: born in it, three or more in every era", () => {
  for (const w of WORLDS) {
    const eras = w.eras.map((e, i) => [e.from, w.eras[i + 1]?.from ?? Infinity, e.name]);
    for (const [from, to, name] of eras) {
      const n = castOfWorld(w.id).filter((m) => m.born >= from && m.born < to).length;
      assert.ok(n >= 3, `${w.id}: ${n} born in ${name}`);
    }
    for (const m of castOfWorld(w.id)) assert.ok(m.born >= 0 && m.born <= 1040, `${m.id} is born in the world's years`);
    // Once its first generation has grown, someone is grown and alive in every year of the world.
    for (let y = 32; y <= 1050; y += 1) assert.ok(castOfWorld(w.id).some((m) => aroundIn(m, y)), `${w.id}: someone around in ${y}`);
  }
});

test("original names only: none of the well-known series' names", () => {
  const banned = /\b(Naruto|Sasuke|Kakashi|Ichigo|Rukia|Aizen|Goku|Vegeta|Kaneki|Tanjiro|Nezuko|Zenitsu|Inosuke|Rengoku|Muzan|Gojo|Sukuna|Yuji|Megumi|Nobara|Geto|Toge|Nanami|Toji|Zenin|Inumaki|Gon|Killua|Kurapika|Leorio|Hisoka|Netero|Chrollo|Meruem|Zoldyck|Asta|Yuno|Noelle|Yami|Julius|Vangeance|Vermillion|Izuku|Bakugo|Todoroki|Ochaco|Shigaraki|Dabi|Toga|Aizawa|Hawks|Endeavor|Utsuro|Kirishima|Kamado|Tsugikuni|Kocho|Tokito|Hanabi|Kotetsu|Hagane|Ikari)\b/;
  for (const m of [...CAST40, ...CAST]) assert.ok(!banned.test(m.name), `${m.name} is Kakusei's own`);
});

// ------------------------------------------------------------------ how their powers grow

test("powers grow their own way: early blooms and fades, late comes late, sudden wakes at once, endless keeps rising", () => {
  const at = (growth, age, more = {}) => growthAt({ growth, ...more }, age);
  assert.equal(at("early", 20), 1);
  assert.ok(at("early", 70) < 0.8, "an early bloomer fades");
  assert.ok(at("late", 30) < 0.5 && at("late", 55) === 1, "a late bloomer is under half at 30 and whole at 55");
  assert.ok(at("steady", 25) < at("steady", 40) && at("steady", 40) === 1);
  assert.ok(at("sudden", 15, { wake: 16 }) < 0.2 && at("sudden", 16, { wake: 16 }) >= 0.8, "sudden wakes all at once");
  for (let a = 10; a < 90; a += 5) assert.ok(at("endless", a + 5) >= at("endless", a), "endless never falls");
  // The long-lived grow on a longer clock: an elf of 100 is where a human is at 19.
  assert.ok(Math.abs(at("steady", 100, { span: 420 }) - at("steady", 19)) < 0.01);
  assert.equal(castTier({ growth: "early", peak: 9 }, 20), 9);
  assert.equal(castTier({ growth: "late", peak: 1 }, 10), 1, "never under rung 1");
});

test("the people of the cast you know rise with their power year by year, and the log says so", () => {
  const ryn = castMember("tenka-ryn"); // wakes at 15
  let l = lifeIn("tenka", ryn.born + 13, 14);
  l = run(l, (c) => void c.addPerson("friend", { name: ryn.name, gender: ryn.gender, age: 13, cast: ryn.id, bond: 90, tier: castTier(ryn, 13) })).life;
  const before = l.people.find((p) => p.cast === ryn.id).tier;
  for (let i = 0; i < 3 && l.alive; i++) l = settle(ageUp(settle(l)).life);
  const p = l.people.find((x) => x.cast === ryn.id);
  if (p?.alive) {
    assert.ok(p.tier > before, `${before} → ${p.tier}`);
    assert.ok(l.log.some((x) => x.text.includes(`${ryn.name}'s ${ryn.power} grows`)));
  }
});

test("the long-lived of the cast don't die of old age at sixty", () => {
  const elf = castMember("grimoire-sylvaen");
  assert.equal(elf.span, 420);
  assert.ok(oldAt({ cast: elf.id }) > 300);
  assert.equal(oldAt({ cast: "tenka-ryn" }), 88, "a half Star-born of span 110 ages later");
  assert.equal(oldAt({ cast: "tenka-juzo" }), 60, "a human ages like anyone");
  assert.equal(oldAt({}), 60);
});

// ------------------------------------------------------------------ meeting them in their own years

test("you only ever meet someone alive and grown in your own year, of your own world, once a life", () => {
  let meetings = 0;
  for (const w of WORLDS)
    for (let s = 1; s <= 6; s++) {
      let l = newLife({ world: w.id, seed: s * 131 + 5 }).life;
      for (let y = 0; y < 80 && l.alive; y++) {
        for (let i = 0; i < 40 && (l.battle || l.pending || l.spoils); i++) {
          if (l.battle) l = battleAuto(l).life;
          else if (l.spoils) l = settle({ ...l, spoils: undefined });
          else {
            const p = l.pending;
            if (p.event === "cast40" && p.data?.m && !p.data.who) {
              const m = castMember(p.data.m);
              const year = l.birthYear + l.age;
              assert.equal(m.world, l.world, "of your world");
              assert.ok(aroundIn(m, year), `${m.id} is alive and grown in ${year}`);
              assert.ok(l.age >= 8, "from age 8");
              meetings++;
            }
            l = choose(l, p.options[(s + y) % p.options.length].id).life;
          }
        }
        if (!l.alive) break;
        l = ageUp(l).life;
      }
      const ids = l.people.filter((p) => p.cast && castMember(p.cast)).map((p) => p.cast);
      assert.equal(new Set(ids).size, ids.length, "nobody joins twice");
    }
  assert.ok(meetings >= 40, `${meetings} meetings in 60 lives`);
});

test("the answers fit your ages: a teacher 15 or more years older, someone under your wing 10 or more younger", () => {
  const juzo = castMember("tenka-juzo"); // born 940
  let l = run(lifeIn("tenka", 979, 17), (c) => meetCast(c, juzo)).life;
  const ids = l.pending.options.map((o) => o.id);
  assert.deepEqual(ids, ["mentor", "friend", "rival", "walk"], "a teacher, or a friend or rival all the same");
  assert.match(l.pending.text, /Juzo Kumagawa, 39: a coach who trains three champions at once/);
  assert.match(l.pending.text, /Feint Ki/);
  l = settle(choose(l, "mentor").life);
  const p = l.people.find((x) => x.cast === juzo.id);
  assert.equal(p.role, "mentor");
  assert.equal(p.name, juzo.name);
  assert.equal(p.nature, juzo.nature);
  assert.equal(p.tier, castTier(juzo, 39));
  assert.equal(l.flags["met:tenka-juzo"], 979);

  const ryn = castMember("tenka-ryn"); // born 960
  const older = run(lifeIn("tenka", 979, 40), (c) => meetCast(c, ryn)).life;
  assert.deepEqual(
    older.pending.options.map((o) => o.id),
    ["follower", "walk"],
  );
  const peer = run(lifeIn("tenka", 979, 20), (c) => meetCast(c, ryn)).life;
  assert.deepEqual(
    peer.pending.options.map((o) => o.id),
    ["friend", "rival", "walk"],
  );
  const walked = settle(choose(peer, "walk").life);
  assert.ok(!walked.people.some((x) => x.cast === ryn.id), "walking on adds nobody");
  assert.ok(walked.flags["met:tenka-ryn"], "but you did cross paths");
  const rival = settle(choose(peer, "rival").life);
  if (rival.alive) assert.equal(rival.people.find((x) => x.cast === ryn.id)?.role, "rival", "a duel, then a rival");
});

test("the menu's pace governs meetings too: Off means nobody comes", () => {
  let met = 0;
  for (let s = 1; s <= 8; s++) {
    let l = newLife({ world: "tenka", seed: s * 17 }).life;
    l.flags.threadPace = 0;
    for (let y = 0; y < 60 && l.alive; y++) {
      for (let i = 0; i < 40 && (l.battle || l.pending || l.spoils); i++) l = l.battle ? battleAuto(l).life : l.spoils ? { ...l, spoils: undefined } : choose(l, l.pending.options[0].id).life;
      if (!l.alive) break;
      l = ageUp(l).life;
    }
    met += Object.keys(l.flags).filter((k) => k.startsWith("met:")).length;
  }
  assert.equal(met, 0);
});

// ------------------------------------------------------------------ fates

const fated = (bond, age = 30, strong = true) => {
  const m = castMember("tenka-fengzhi");
  assert.ok(m.fate, "Lu Fengzhi has a fate");
  const year = m.born + m.fate.age;
  const l = run(lifeIn("tenka", year, age, strong), (c) => void c.addPerson("friend", { name: m.name, gender: m.gender, age: m.fate.age, cast: m.id, bond, tier: castTier(m, m.fate.age) })).life;
  return { m, l };
};

test("a fate comes at its age: someone you care about asks you to stand with them, and you choose", () => {
  const { m, l } = fated(FATE_BOND + 10);
  const asked = run(l, (c) => castYear(c)).life;
  assert.equal(asked.pending?.event, "cast40");
  assert.match(asked.pending.text, new RegExp(`History has something waiting for ${m.name}`));
  assert.deepEqual(
    asked.pending.options.map((o) => o.id),
    ["stand", "let"],
  );
  assert.equal(asked.flags[`fate:${m.id}`], 1);
  // Letting it be: history happens.
  const let_ = settle(choose(asked, "let").life);
  assert.equal(let_.people.find((p) => p.cast === m.id).alive, false);
  assert.ok(let_.log.some((x) => x.text.includes(m.fate.how)));
  // Standing with them: a fight; a win keeps them alive past the page written for them, a loss doesn't.
  let wins = 0;
  for (let s = 1; s <= 6; s++) {
    const { l: l2 } = fated(FATE_BOND + 10, 30, true);
    const a = run({ ...l2, rng: s * 999 }, (c) => castYear(c)).life;
    const after = settle(choose(a, "stand").life);
    if (!after.alive) continue;
    const p = after.people.find((x) => x.cast === m.id);
    if (after.flags[`saved:${m.id}`]) {
      wins++;
      assert.equal(p.alive, true);
      assert.ok(p.bond > FATE_BOND + 10);
    } else assert.equal(p.alive, false);
  }
  assert.ok(wins >= 1, "a strong life can win");
});

test("someone you've drifted from meets their fate without you, and it comes once", () => {
  const { m, l } = fated(FATE_BOND - 5);
  const after = run(l, (c) => castYear(c)).life;
  assert.equal(after.pending?.event === "cast40" && after.pending.data?.who, undefined, "no question");
  assert.equal(after.people.find((p) => p.cast === m.id).alive, false);
  const again = run(after, (c) => castYear(c)).life;
  assert.equal(again.log.filter((x) => x.text.includes(m.fate.how)).length, 1);
});

// ------------------------------------------------------------------ the soul's record

test("the soul's book remembers everyone of the cast met, across lives, and the legacy keeps only well-formed ids", () => {
  const juzo = castMember("tenka-juzo");
  const l = run(lifeIn("tenka", 979, 17), (c) => {
    meetCast(c, juzo);
    c.l.flags["cast:lanshui"] = 1;
  }).life;
  assert.deepEqual(metThisLife(l).sort(), ["lanshui", "tenka-juzo"]);
  const g = settleSoulBook({ ...emptyLegacy(), castMet: ["valleys-ane"] }, l);
  assert.deepEqual([...g.castMet].sort(), ["lanshui", "tenka-juzo", "valleys-ane"]);
  const fixed = fixLegacy({ ...g, castMet: ["tenka-juzo", "tenka-juzo", 4, "<b>", "suzume"] });
  assert.deepEqual(fixed.castMet, ["tenka-juzo", "suzume"]);
  assert.equal(fixLegacy({ ...emptyLegacy(), castMet: "nope" }).castMet, undefined);
});

// ------------------------------------------------------------------ Codex and news

test("the Codex explains the cast, and 0.38 is the newest news", () => {
  const all = codex();
  const ids = new Set(all.map((e) => e.id));
  const e = all.find((x) => x.id === "ways:cast");
  assert.ok(e, "ways:cast");
  const body = e.body.join(" ");
  assert.match(body, /400 in all/);
  assert.match(body, new RegExp(`bond ${FATE_BOND} or more`));
  for (const w of WORLDS) assert.ok(body.includes(`${w.name}: 37 in their own years`), w.id);
  // Found by id: newer entries come first.
  const n38 = NEWS.find((n) => n.id === "new:0.38");
  assert.ok(n38 && NEWS.indexOf(n38) > 0);
  assert.equal(n38.sub, undefined);
  for (const r of n38.related) assert.ok(ids.has(r), `new:0.38 links to ${r}`);
  assert.match(n38.body.join(" "), /370 new people/);
  assert.equal(world("tenka").eras.length, 4);
  assert.equal(MEET_AGE, 12);
  assert.equal(lifeEnd({ span: 300 }), 300);
});
