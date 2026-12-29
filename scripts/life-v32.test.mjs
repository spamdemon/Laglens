// node --test scripts/ : Kakusei Life 0.32: scenes of a life (threads). Over 200
// of Kakusei's own, each a question with two or three answers; they never touch
// what was chosen for a life, they come at the pace set in the menu (Off means
// none), breakthroughs and the cast come in order, and the soul keeps count.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { act, actions, ageUp, choose, newLife, run } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { BREAK_SCENES, CAST_GAP, callOf, fireThread, PACES, threadOpen, threadsSeen, threadYear } from "../src/life/threads.ts";
import { THREAD_EVENTS, THREADS } from "../src/life/threads-all.ts";
import { CAST } from "../src/life/threads-cast.ts";
import { emptyLegacy, fixLegacy } from "../src/life/legacy.ts";
import { settleSoulBook } from "../src/life/soulbook.ts";
import { codex, NEWS } from "../src/life/codex.ts";

const known = WORLDS.map((w) => w.id);
/** Every Fx in a thread: plain answers, both sides of a chance and of a fight. */
function* fxOf(t) {
  for (const p of t.picks) {
    const o = p.out;
    if ("by" in o || "fight" in o) {
      yield [p, o.win];
      yield [p, o.lose];
    } else yield [p, o];
  }
}
/** A small seeded random, separate from the life's own dice. */
function dice(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
/** What a life chose, which no scene may change. */
const chosen = (l) => JSON.stringify({ race: l.race, origin: l.origin, name: l.name, family: l.family, birthYear: l.birthYear, clan: l.clan ?? null, line: l.line?.id ?? null, traits: l.traits });

/** A life played with random answers; `onThread` sees each scene's life before and after it's answered. */
function play(worldId, seed, pace, years, onThread) {
  const r = dice(seed);
  let l = newLife({ world: worldId, seed, name: "Test" }).life;
  l.flags.threadPace = pace;
  for (let y = 0; y < years && l.alive; y++) {
    let steps = 0;
    while (l.alive && steps++ < 12) {
      if (l.pending) {
        const before = l;
        const opt = pick(r, l.pending.options);
        l = choose(l, opt.id).life;
        if (before.pending.event.startsWith("th:")) onThread?.(before, l, opt);
        continue;
      }
      const can = actions(l).filter((a) => a.can === true);
      if (!can.length || r() < 0.3) break;
      l = act(l, pick(r, can).id).life;
    }
    if (!l.alive) break;
    if (l.pending) continue;
    l = ageUp(l).life;
  }
  return l;
}

test("over 200 scenes of Kakusei's own, each with unique ids and two or three answers", () => {
  assert.ok(THREADS.length >= 300, `${THREADS.length} scenes`);
  const ids = THREADS.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, "unique ids");
  // As events they don't collide with any other event, and are never drawn by the usual year.
  assert.equal(new Set(THREAD_EVENTS.map((e) => e.id)).size, THREADS.length);
  assert.ok(THREAD_EVENTS.every((e) => e.weight === 0 && e.id.startsWith("th:")));
  for (const t of THREADS) {
    assert.ok(t.picks.length >= 2 && t.picks.length <= 3, `${t.id}: ${t.picks.length} answers`);
    assert.ok(t.text.length > 20, `${t.id} has a question`);
    assert.ok(t.ages[0] >= 0 && t.ages[0] <= t.ages[1], `${t.id} ages`);
    if (t.world) assert.ok(known.includes(t.world), `${t.id} world`);
    for (const p of t.picks) assert.ok(p.label.length > 1 && p.label.length < 70, `${t.id}: label "${p.label}"`);
    for (const [p, fx] of fxOf(t)) assert.ok(typeof fx.say === "string" && fx.say.length > 3, `${t.id} "${p.label}" says what happened`);
  }
  // Every world has its 12 scenes, its 3 breakthrough scenes and its 3 of the cast.
  for (const w of known) {
    assert.equal(THREADS.filter((t) => t.kind === "world" && t.world === w).length, 12, `${w} world scenes`);
    assert.equal(THREADS.filter((t) => t.kind === "break" && t.world === w).length, 3, `${w} breakthroughs`);
    assert.equal(CAST.filter((m) => m.world === w).length, 3, `${w} cast`);
  }
  assert.equal(CAST.length, 30);
  assert.equal(THREADS.filter((t) => t.kind === "cast").length, 90);
});

test("an answer only moves small numbers: never your people, family, name, world, start or clan", () => {
  const allowed = new Set(["body", "mind", "spirit", "control", "charm", "mood", "health", "money", "karma", "renown", "skill", "mark", "meet", "bond", "cast", "say", "tone"]);
  const roles = new Set(["friend", "mentor", "rival", "partner", "follower"]);
  for (const t of THREADS)
    for (const [p, fx] of fxOf(t)) {
      for (const k of Object.keys(fx)) assert.ok(allowed.has(k), `${t.id} "${p.label}" touches ${k}`);
      for (const k of ["body", "mind", "spirit", "control", "charm"]) if (fx[k] !== undefined) assert.ok(Math.abs(fx[k]) <= 4, `${t.id}: ${k} ${fx[k]} is small`);
      if (fx.money !== undefined) assert.ok(Math.abs(fx.money) <= 60, `${t.id}: money ${fx.money}`);
      if (fx.cast) {
        assert.equal(t.kind, "cast", `${t.id}: only the cast's first scene brings them in`);
        assert.equal(t.cast.part, 1, `${t.id}: part 1`);
        assert.ok(roles.has(fx.cast), `${t.id}: role ${fx.cast}`);
      }
      if (fx.meet) assert.ok(roles.has(fx.meet[0]), `${t.id}: meets a ${fx.meet[0]}`);
      if (fx.bond) assert.ok(t.who || t.cast, `${t.id}: a bond needs someone it's about`);
    }
  // And played out: whatever is answered, what you chose stays as it was.
  let scenes = 0;
  for (const w of known)
    play(w, 4100 + w.length * 13, 3, 60, (before, after) => {
      scenes++;
      assert.equal(chosen(after), chosen(before), `${before.pending.event} changed a choice`);
    });
  assert.ok(scenes > 40, `${scenes} scenes answered`);
});

test("the pace: Off brings no scenes, Many more than Few, and they wait for nothing else", () => {
  const count = (pace) => {
    let n = 0;
    for (const w of known.slice(0, 5)) play(w, 7000 + w.length, pace, 40, () => n++);
    return n;
  };
  assert.equal(count(0), 0, "Off: none");
  const few = count(1);
  const many = count(3);
  assert.ok(many > few, `Many (${many}) brings more than Few (${few})`);
  assert.deepEqual(PACES.map((p) => p.name), ["Off", "Few", "Usual", "Many"]);
  // A scene waits while another question, a fight or spoils are waiting.
  const l = newLife({ world: "valleys", seed: 5, name: "Test" }).life;
  l.age = 20;
  l.pending = { event: "x", text: "x", options: [{ id: "a", label: "a" }] };
  const after = run(l, (c) => threadYear(c, THREADS)).life;
  assert.equal(after.pending.event, "x");
});

test("a breakthrough's scene comes once each, in the world you're in", () => {
  let l = newLife({ world: "tenka", seed: 77, name: "Test" }).life;
  l.age = 16;
  l.pending = null;
  l.flags.breaks = 6;
  const asked = [];
  for (let i = 0; i < 3; i++) {
    l = run(l, (c) => threadYear(c, THREADS)).life;
    asked.push(l.pending?.event);
    l = choose(l, "0").life;
    l.pending = null;
  }
  assert.deepEqual(asked, BREAK_SCENES.map((n) => `th:tenka:break-${n}`));
  // Once each a life, even in another world.
  l.world = "grey";
  const again = run(l, (c) => {
    const brk = THREADS.filter((t) => t.kind === "break" && t.world === "grey");
    assert.ok(brk.every((t) => !threadOpen(c, t)), "grey's breakthrough scenes are spent");
  });
  assert.ok(again.life);
});

test("the cast: met first, then again in order, at least the gap apart, about the same person", () => {
  const m = CAST.find((x) => x.id === "suzume");
  const [one, two, three] = [1, 2, 3].map((n) => THREADS.find((t) => t.id === `valleys:cast-suzume-${n}`));
  let l = newLife({ world: "valleys", seed: 9, name: "Test" }).life;
  l.age = one.ages[0];
  l.pending = null;
  // Not before the first scene.
  run(l, (c) => assert.ok(!threadOpen(c, two)));
  l = run(l, (c) => fireThread(c, one)).life;
  assert.equal(l.pending.event, `th:${one.id}`);
  l = choose(l, "1").life; // "Ask her to show you how": a friend.
  const p = l.people.find((x) => x.cast === "suzume");
  assert.ok(p, "she's in your life");
  assert.equal(p.name, m.name);
  assert.equal(p.role, "friend");
  assert.equal(p.nature, m.nature);
  assert.equal(l.flags["cast:suzume"], 1);
  // The second scene waits for the gap, then it's about her.
  l.age = two.ages[0] - 1 + 0;
  run(l, (c) => assert.ok(!threadOpen(c, two), "too soon"));
  l.age += CAST_GAP + 2;
  run(l, (c) => {
    assert.ok(threadOpen(c, two), "due");
    assert.ok(!threadOpen(c, three), "not the third yet");
  });
  l = run(l, (c) => fireThread(c, two)).life;
  assert.match(l.pending.text, /^Suzume turns up/);
  assert.equal(l.pending.data.who, p.id);
  const bond = p.bond;
  l = choose(l, "0").life;
  assert.ok(l.people.find((x) => x.id === p.id).bond > bond, "the bond grew");
  assert.equal(l.flags["cast:suzume"], 2);
  // Walking away at the first scene ends her story in that life.
  let w = newLife({ world: "valleys", seed: 10, name: "Test" }).life;
  w.age = 12;
  w.pending = null;
  w = run(w, (c) => fireThread(c, one)).life;
  w = choose(w, "2").life;
  w.age += 10;
  run(w, (c) => assert.ok(!threadOpen(c, two), "no second scene without her"));
  assert.ok(!w.people.some((x) => x.cast === "suzume"));
});

test("scenes call the cast by the right name: family name first in Tenka, no titles alone", () => {
  for (const m of CAST) {
    assert.ok(m.name.includes(callOf(m)), `${m.id}: "${callOf(m)}" is part of "${m.name}"`);
    assert.ok(!/^(Inspector|Archivist|Master|Lady|Lord|Captain)$/.test(callOf(m)), `${m.id} is called by a title alone`);
  }
  assert.equal(callOf(CAST.find((m) => m.id === "lanshui")), "Lan Shui");
  const [one, two] = [1, 2].map((n) => THREADS.find((t) => t.id === `tenka:cast-lanshui-${n}`));
  let l = newLife({ world: "tenka", seed: 31, name: "Test" }).life;
  l.age = 14;
  l.pending = null;
  l = run(l, (c) => fireThread(c, one)).life;
  l = choose(l, "0").life;
  l.flags["castYear:lanshui"] -= CAST_GAP;
  l = run(l, (c) => fireThread(c, two)).life;
  assert.match(l.pending.text, /^Lan Shui has been invited/);
});

test("a bond scene is about someone you know, by name, and answers move that bond", () => {
  const t = THREADS.find((x) => x.id === "sibling-trip");
  let l = newLife({ world: "lantern", seed: 21, name: "Test" }).life;
  l.age = 20;
  l.pending = null;
  let sib = l.people.find((x) => x.role === "sibling" && x.alive);
  if (!sib) {
    l = run(l, (c) => void c.addPerson("sibling", { age: 18 })).life;
    sib = l.people.find((x) => x.role === "sibling");
  }
  l = run(l, (c) => fireThread(c, t)).life;
  assert.ok(l.pending.text.startsWith(sib.name.split(" ")[0]), l.pending.text);
  l = choose(l, "0").life;
  assert.equal(l.people.find((x) => x.id === sib.id).bond, Math.min(100, sib.bond + 8));
});

test("the soul keeps every scene it met; old legacies and bad entries are mended", () => {
  const l = play("sands", 3131, 3, 50);
  const seen = threadsSeen(l.flags);
  assert.ok(seen.length > 0);
  const g = settleSoulBook({ ...emptyLegacy(), threads: ["valleys:kite-river"] }, l);
  for (const id of seen) assert.ok(g.threads.includes(id), id);
  assert.ok(g.threads.includes("valleys:kite-river"));
  assert.equal(new Set(g.threads).size, g.threads.length);
  const fixed = fixLegacy({ ...emptyLegacy(), threads: ["a", 7, "a", "x".repeat(80)] }, known);
  assert.deepEqual(fixed.threads, ["a"]);
  assert.equal(fixLegacy({ ...emptyLegacy() }, known).threads, undefined);
});

test("the Codex and Ask know 0.32 (counts only for Ask)", () => {
  const all = codex();
  for (const id of ["new:0.32", "life:threads", "life:cast", "faq:scenes"]) assert.ok(all.some((e) => e.id === id), id);
  // Newest first: 0.36, 0.35.2, 0.34, 0.33, then 0.32.
  // Found by id, right after the update that followed it: positions shift with every update.
  const at032 = NEWS.findIndex((n) => n.id === "new:0.32");
  assert.ok(at032 > 0, "new:0.32 is in What's new, not first");
  assert.equal(NEWS[at032 - 1].id, "new:0.33");
  const cast = all.find((e) => e.id === "life:cast").body.join(" ");
  for (const m of CAST) assert.ok(cast.includes(m.name), m.name);
  const ask = readFileSync("crates/kakusei-core/src/assistant/mod.rs", "utf8");
  assert.ok(ask.includes(`Since 0.32 a life brings scenes of its own (threads): ${THREADS.length} questions`), "Ask's count matches");
  assert.match(ask, /never what a scene said or who the cast are/);
});

test("original words only", () => {
  const words = [
    ...THREADS.flatMap((t) => [t.text, ...t.picks.flatMap((p) => [p.label]), ...[...fxOf(t)].map(([, fx]) => `${fx.say} ${fx.meet?.[1] ?? ""}`)]),
    ...CAST.map((m) => `${m.name} ${m.note}`),
  ]
    .join(" \n ")
    .toLowerCase()
    // A place of the Hidden Valleys since before 0.32 (places.ts), not a creature.
    .replaceAll("ash hollow", "ash-place");
  const banned = [
    "chakra", "jutsu", "sharingan", "byakugan", "hokage", "uchiha", "akatsuki", "kurama", "shinobi village", "konoha",
    "bankai", "zanpakuto", "shinigami", "hollow", "soul reaper", "quincy",
    "domain expansion", "cursed energy", "jujutsu", "black flash", "gojo", "sukuna", "six eyes",
    "super saiyan", "kamehameha", "senzu", "dragon ball", "kaio-ken", "shenron",
    "hashira", "wisteria", "nichirin", "demon slayer", "breathing style",
    "quirk", "one for all", "all might", "plus ultra", "u.a.",
    "nen", "hunter exam", "greed island", "phantom troupe", "killua",
    "ghoul", "kagune", "anteiku", "ccg", "kakuja",
    "grimoire king", "wizard king", "magic knight", "black bulls", "golden dawn", "clover kingdom", "anti-magic", "five-leaf",
    "rimuru", "great sage", "predator", "solo leveling", "stand user", "star platinum", "za warudo", "dio", "jotaro",
    "gacha", "loot box", "daily login", "premium", "stellar coin",
    "hobbit", "orc of mordor", "mithril", "dragonewt", "yomi",
  ];
  for (const w of banned) assert.ok(!new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(words), `"${w}" appears`);
});
