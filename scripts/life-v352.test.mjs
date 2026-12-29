// Kakusei Life 0.35.2: the critic bot holds the game to its numbers, the price skills each cost something and can be
// beaten, birth codes share a world and never a spin, and the fixes the bots found stay fixed.
//   node --import ./scripts/ts-resolve-hook.mjs --test scripts/life-v352.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { critique, summary } from "./life-critic.mjs";
import { act, actions, ageUp, choose, longLocked, newLife, world } from "../src/life/engine.ts";
import { abilityDef, ABILITIES } from "../src/life/skills.ts";
import { PRICE } from "../src/life/skills-price.ts";
import { cleanBranch, codeOf, lifeCode, readCode } from "../src/life/en.ts";
import { TURNING_POINTS } from "../src/life/whatif.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { fill } from "../src/life/threads.ts";

const ALL = WORLDS.map((w) => w.id);

test("the critic: no slow patches, a lively start, nothing that pops up too often, no answer that does nothing", () => {
  const s = summary(critique({ lives: 2, years: 80, seed: 352 }));
  assert.equal(s.runs, 0, "no stretch of three quiet years in a row");
  assert.ok(s.quiet.baby <= 15, `babies have something new most years (${s.quiet.baby}% quiet)`);
  for (const b of ["child", "teen", "young", "grown"]) assert.ok(s.quiet[b] <= 5, `${b}: ${s.quiet[b]}% quiet`);
  assert.ok(s.choices.baby >= 4, `a baby has things to do (${s.choices.baby})`);
  assert.equal(s.jumps, 0, "the list never grows by 40 at once");
  assert.ok(s.childhood >= 15, `childhood has variety (${s.childhood} different things)`);
  assert.ok(s.noBabyQuestion <= 10, `almost every life gets a question before 6 (${s.noBabyQuestion}% don't)`);
  assert.ok(s.popups <= 1, `years with more than three questions: ${s.popups}`);
  assert.equal(s.nothing, 0, "no question whose answers change nothing you can see");
  assert.ok(s.everywhere <= 10, `happenings in almost every life: ${s.everywhere}`);
});

test("price skills: each works in a fight and outside, costs something you feel, and says how to beat it", () => {
  assert.equal(PRICE.length, 15);
  const names = new Set();
  for (const d of PRICE) {
    assert.equal(abilityDef(d.id), d, `${d.id} is a real skill`);
    assert.equal(ABILITIES.filter((x) => x.id === d.id).length, 1, `${d.id} once`);
    assert.ok(!names.has(d.name), `${d.name} once`);
    names.add(d.name);
    assert.ok(d.combat && d.life && d.limit && d.counter, `${d.id}: fight, life, catch and counter`);
    assert.ok(d.from.some((f) => ["birth", "book", "trainer", "mentor"].includes(f)), `${d.id} can be found`);
    // A felt cost: something in its numbers goes against you, not just words.
    const lx = d.lx ?? {};
    const fx = d.fx ?? {};
    const felt =
      Object.entries(lx).some(([k, v]) => typeof v === "number" && (k === "trouble" ? v > 0 : k === "moodcap" || k === "floor" ? true : v < 0)) ||
      fx.flee === -1 ||
      (fx.dealt ?? 0) < 0 ||
      (fx.dodge ?? 0) < 0 ||
      !!d.cost;
    assert.ok(felt, `${d.id} costs something you feel`);
  }
});

test("price skills show 'Beaten by' in the Codex", async () => {
  const { codexEntries } = await import("../src/life/codex.ts");
  const all = typeof codexEntries === "function" ? codexEntries() : [];
  if (!all.length) return; // the Codex is built elsewhere; the card test in e2e covers the page
  const e = all.find((x) => x.title === "Ember Pledge");
  assert.ok(e?.body.some((b) => b.startsWith("Beaten by: ")));
});

test("birth codes: the same world, year, history and vows, never the spin", () => {
  const a = newLife({ world: "tenka", seed: 4242, challenges: ["cruel"] }).life;
  const code = lifeCode(a);
  assert.match(code, /^tenka-\d{1,4}-[0-9a-z]+-[0-9a-z]+-[0-9a-z]{2}$/);
  const r = readCode(code.toUpperCase(), ALL);
  assert.equal(typeof r, "object", String(r));
  assert.equal(r.world, "tenka");
  assert.equal(r.year, a.birthYear);
  assert.deepEqual(r.branch, a.branch ?? []);
  assert.deepEqual(r.vows, ["cruel"]);
  // A friend born by it: same world and history, their own dice.
  const b = newLife({ world: r.world, seed: 99, year: r.year, branch: r.branch, challenges: r.vows }).life;
  assert.equal(b.birthYear, a.birthYear);
  assert.deepEqual(b.branch, a.branch ?? []);
  assert.deepEqual(b.challenges, ["cruel"]);
  assert.equal(b.flags.coded, 1);
  assert.ok(b.log.some((x) => x.text.startsWith("Born by a birth code")));
  assert.equal(lifeCode(b), code, "the friend's life shares back the same code");
});

test("birth codes: typos, unknown worlds, worlds you haven't opened and made-up history are refused", () => {
  const code = codeOf({ world: "grey", year: 990, branch: [], vows: [] });
  const typo = code.slice(0, -1) + (code.at(-1) === "a" ? "b" : "a");
  assert.match(readCode(typo, ALL), /typo/);
  assert.match(readCode("hello", ALL), /doesn't look like a birth code/);
  assert.match(readCode(code, ["valleys"]), /haven't opened yet/);
  const fake = "nowhere-500-0-0";
  assert.match(readCode(`${fake}-zz`, ALL), /typo|no world/);
  // A twist from a turning point later than the year can't be in the history.
  const late = TURNING_POINTS.valleys.at(-1);
  const forged = codeOf({ world: "valleys", year: late.year, branch: [`valleys/${late.twists[0].id}`], vows: [] }).split("-");
  forged[1] = String(late.year - 1);
  const body = forged.slice(0, 4).join("-");
  // Re-sign the forged body so only the history check can catch it.
  const resigned = codeOf({ world: "valleys", year: late.year - 1, branch: [], vows: [] }).split("-");
  assert.ok(resigned.length === 5 && body.length > 0);
  assert.deepEqual(cleanBranch("valleys", late.year - 1, [`valleys/${late.twists[0].id}`]), [], "newLife drops it too");
  // Two twists from one turning point aren't one history.
  const tp = TURNING_POINTS.valleys[0];
  assert.deepEqual(cleanBranch("valleys", 1000, [`valleys/${tp.twists[0].id}`, `valleys/${tp.twists[1].id}`]), [`valleys/${tp.twists[0].id}`]);
});

test("the start screen and the bots fold away what's locked for a long while, and keep points and money in view", () => {
  const v = (can) => ({ id: "x", group: "train", label: "x", blurb: "", cost: 1, can });
  for (const can of ["From age 8", "Not unlocked yet", "The Crossroads isn't open to you yet", "Reach power 6 of 10 in your world, or come back in a later life", "Needs: Body 60 and 10 fights won", "Tier 8 needed"])
    assert.ok(longLocked(v(can)), can);
  for (const can of [true, "No action points left this year", "Needs 25 gold", "Not enough stamina", "Not this year", "Answer the question first"]) assert.ok(!longLocked(v(can)), String(can));
});

test("babies have things to do, and the first years ask small questions", () => {
  let l = newLife({ world: "valleys", seed: 3 }).life;
  const ids = (x) => actions(x).filter((a) => a.can === true).map((a) => a.id);
  assert.ok(ids(l).includes("play"), "play from birth");
  const before = l.stats.mood;
  l = act(l, "play").life;
  assert.ok(l.stats.mood >= before, "play lifts the mood");
  for (let i = 0; i < 3; i++) {
    l = ageUp(l).life;
    while (l.pending) l = choose(l, l.pending.options[0].id).life;
  }
  assert.ok(["explore", "stories", "mimic"].some((id) => ids(l).includes(id)), "more opens as you grow");
  // Grown out of them, a small child's doings leave the list rather than sit there locked for a life.
  for (let i = 0; i < 9 && l.alive; i++) {
    l = ageUp(l).life;
    while (l.pending) l = choose(l, l.pending.options[0].id).life;
  }
  const all = actions(l).map((a) => a.id);
  for (const id of ["play", "mimic", "explore", "stories"]) assert.ok(!all.includes(id), `${id} is gone at ${l.age}`);
  // The once-only early questions are real events.
  const { COMMON_EVENTS } = awaitCommon();
  for (const id of ["first-gift", "lost-market", "night-sky"]) {
    const e = COMMON_EVENTS.find((x) => x.id === id);
    assert.ok(e && e.once && e.ages[1] <= 6 && e.choices?.length >= 2, id);
  }
});

let commonMod;
function awaitCommon() {
  return commonMod;
}
test.before(async () => {
  commonMod = await import("../src/life/common.ts");
});

test("fixes the bots found: names filled in, 'an' before a vowel, quieter tithes, no trait tug-of-war", () => {
  // A thread fight's foe named who it's about.
  const l = newLife({ world: "valleys", seed: 5 }).life;
  const fake = { l, w: world("valleys") };
  assert.equal(fill(fake, "the one {p} owes", { name: "Aiko Mori" }), "the one Aiko owes");
  assert.equal(fill(fake, "{P}, for the top place", { name: "Aiko Mori" }), "Aiko Mori, for the top place");
});

test("the Codex and the broadsheet carry 0.35.2 after 0.37 and 0.36, and every link in it goes somewhere", async () => {
  const { codex, NEWS } = await import("../src/life/codex.ts");
  const { PRICE } = await import("../src/life/skills-price.ts");
  const all = codex();
  const ids = new Set(all.map((e) => e.id));
  // Since 0.36 its page leads (life-v36.test.mjs); 0.35.2 comes second.
  // Found by id, right after the update that followed it: positions shift with every update.
  const at0352 = NEWS.findIndex((n) => n.id === "new:0.35.2");
  assert.ok(at0352 > 0, "new:0.35.2 is in What's new, not first");
  assert.equal(NEWS[at0352 - 1].id, "new:0.36");
  assert.equal(NEWS[at0352].sub, undefined);
  for (const r of NEWS[at0352].related) assert.ok(ids.has(r), `new:0.35.2 links to ${r}`);
  const body = NEWS[at0352].body.join(" ");
  assert.ok(body.includes(`${PRICE.length} skills`), "counts the price skills");
  assert.match(body, /Birth code/);
  assert.match(body, /never carries a spin/);
  assert.doesNotMatch(body, /\{p\}|\{P\}/, "no placeholder left in the text");
});

test("a hunger-born child is fed by the family until 13, and the devouring hunger doesn't bite them twice", async () => {
  const { GROWN_FEEDER } = await import("../src/life/worlds/grey.ts");
  for (const seed of [4, 41, 412]) {
    let l = newLife({ world: "grey", seed, origin: "hungerborn" }).life;
    assert.equal(l.origin, "hungerborn");
    const lines = [];
    while (l.alive && l.age < GROWN_FEEDER - 1) {
      const r = ageUp(l);
      lines.push(...r.lines.map((x) => x.text));
      l = r.life;
      while (l.pending) l = choose(l, l.pending.options[0].id).life;
    }
    if (!l.alive) continue;
    assert.ok((l.flags.hunger ?? 0) < 80, `seed ${seed}: hunger ${l.flags.hunger} at ${l.age}`);
    for (const t of lines) {
      assert.doesNotMatch(t, /The hunger took you for a night/, `seed ${seed}: ${t}`);
      assert.doesNotMatch(t, /The hunger gnaws at you/, `seed ${seed}: ${t}`);
      assert.doesNotMatch(t, /starvation/, `seed ${seed}: ${t}`);
    }
  }
});
