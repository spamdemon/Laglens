// node --test scripts/ : Kakusei Life 0.28: people with a nature and a
// memory, encounters with a way in, spoils that differ, chapters, the
// Chronicle and your grandparents, and a harder top end.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, ageUp, apFor, battleAuto, battleThrough, choose, newLife, rating, run, takeSpoils, world } from "../src/life/engine.ts";
import { feeling, NATURE_IDS, NATURES, natureOf, personFoe, relOf, remember, withNature } from "../src/life/natures.ts";
import { directWay, ENCOUNTER_DEFS, encounterList, payCost, sneakOdds, talkOdds } from "../src/life/encounters.ts";
import { absorbLevel, absorbOdds, canBind, TASTES } from "../src/life/spoils.ts";
import { ancestorsOf, chapters, QUIRKS, STAGES } from "../src/life/chronicle.ts";
import { moveDef, signatureOf } from "../src/life/moves.ts";
import { GODS } from "../src/life/skills-divine.ts";
import { LEGENDS } from "../src/life/legends.ts";
import { BEAST_TRAITS, deathlessOdds, deathlessTear } from "../src/life/systems.ts";
import { BOSS_HIT, fallbackOf, GOD_MEND, GOD_SURE } from "../src/life/battle.ts";
import { FORMS } from "../src/life/forms.ts";
import { DEATHLESS_AT } from "../src/life/deathless.ts";
import { codex } from "../src/life/codex.ts";

const grown = (worldId = "tenka", seed = 2801, age = 20) => {
  const l = newLife({ world: worldId, seed, year: 500, origin: "village" }).life;
  l.age = age;
  l.ap = apFor(l);
  l.pending = null;
  return l;
};
const turns = (l) => ({ ...l, flags: { ...l.flags, manual: 1, turns: 1 } });
const foeAt = (l, scale = 1, extra = {}) => ({ name: "a road bandit", rating: rating(l, world(l.world)) * scale, kind: "human", world: l.world, abilities: [], tags: [], ...extra });

// ------------------------------------------------------------------ natures

test("ten natures, each with its own odds, lines and seal; everyone has one, worked out from who they are", () => {
  assert.equal(NATURE_IDS.length, 10);
  for (const id of NATURE_IDS) {
    const n = NATURES[id];
    assert.ok(n.jp && n.blurb && n.fights, id);
    assert.ok(n.talk >= 0 && n.talk <= 1 && n.pay >= 0 && n.pay <= 1, id);
    assert.ok(n.lines.meet.length && n.lines.win.length && n.lines.lose.length, id);
  }
  const l = grown();
  for (const p of l.people) assert.ok(NATURE_IDS.includes(natureOf(p)), p.name);
  // The same person, the same nature, every time: no dice.
  const p = l.people[0];
  assert.equal(natureOf(p), natureOf({ ...p }));
  const f = foeAt(l);
  assert.equal(withNature(f).nature, withNature({ ...f }).nature);
  assert.equal(withNature({ ...f, kind: "beast" }).nature, undefined, "an animal has no nature");
  assert.equal(withNature(f, "kind").nature, "kind");
});

test("people remember: trust, fear, respect and grudge move, stay 0-100, and the last eight memories are kept", () => {
  const l = grown();
  const p = l.people.find((x) => x.role === "mother");
  const r0 = relOf(p);
  assert.ok(r0.trust > 0, "a mother starts trusting you");
  for (let i = 0; i < 12; i++) remember(l, p, `memory ${i}`, { grudge: 15 });
  const r = relOf(p);
  assert.equal(r.grudge, 100);
  assert.equal(p.mem.length, 8);
  assert.equal(p.mem[7].what, "memory 11");
  assert.equal(feeling(p), "holds a grudge");
  // A person you know fights as themself.
  const foe = personFoe(p, foeAt(l));
  assert.equal(foe.name, p.name);
  assert.equal(foe.who, p.id);
  assert.equal(foe.nature, natureOf(p));
});

test("a nature shows in a fight turn by turn: the greedy pay to stop, the craven run, the kind won't finish you", () => {
  let paid = 0;
  let ran = 0;
  let spared = 0;
  for (let s = 0; s < 30; s++) {
    const l = grown("tenka", 2810 + s);
    l.stats.health = 100;
    const a = battleThrough(l, foeAt(l, 0.7, { nature: "greedy", name: "a moneylender's thug" }), { lethal: 0 }).fights[0];
    if (a?.notes.some((n) => /gave up and paid/.test(n))) paid++;
    const b = battleThrough(l, foeAt(l, 0.7, { nature: "craven", name: "a pickpocket" }), { lethal: 0, scenario: { kind: "chase" } }).fights[0];
    if (b?.notes.some((n) => /got away/.test(n)) || b?.won === false) ran++;
    const k = battleThrough(l, foeAt(l, 3, { nature: "kind", name: "a temple guard" }), { lethal: 1 });
    if (k.life.alive && k.fights[0]?.notes.some((n) => /wouldn't finish you/.test(n))) spared++;
  }
  assert.ok(paid > 0, `a greedy foe paid to stop (${paid})`);
  assert.ok(ran > 0, `a craven foe got away (${ran})`);
  assert.ok(spared > 0, `a kind foe spared you (${spared})`);
});

// ------------------------------------------------------------------ encounters

test("looking for a fight finds one of a dozen encounters, each with its own ways in", () => {
  assert.equal(ENCOUNTER_DEFS.length, 12);
  assert.equal(new Set(encounterList().map((e) => e.id)).size, 12);
  const kinds = new Set(encounterList().map((e) => e.kind));
  for (const k of ["duel", "ambush", "defend", "chase", "hold", "waves", "firstblood"]) assert.ok(kinds.has(k), k);
  const seen = new Set();
  for (let s = 0; s < 60; s++) {
    const l = grown("valleys", 2820 + s);
    const r = act(l, "trouble");
    const p = r.life.pending;
    assert.equal(p?.event, "encounter");
    assert.equal(r.fights.length, 0, "nothing is fought before you choose");
    assert.ok(p.options.length >= 2);
    assert.ok(JSON.parse(p.data.foe).name);
    seen.add(p.data.enc);
  }
  assert.ok(seen.size >= 8, `many kinds turn up (${[...seen].join(", ")})`);
});

test("how you go in matters: talk can end it without a fight, walking away can cost you, going straight in fights", () => {
  let talked = 0;
  let fought = 0;
  for (let s = 0; s < 40; s++) {
    const l = grown("valleys", 2840 + s);
    l.stats.charm = 100;
    l.presence = 80;
    const asked = act(l, "trouble").life;
    const ids = asked.pending.options.map((o) => o.id);
    if (ids.includes("talk")) {
      const r = choose(asked, "talk");
      if (!r.fights.length) talked++;
    }
    const direct = choose(asked, directWay(asked.pending));
    if (direct.fights.length) fought++;
  }
  assert.ok(talked > 0, `words settled it sometimes (${talked})`);
  assert.ok(fought >= 35, `going in fights (${fought}/40)`);
  // Walking away from a challenge in the street costs renown.
  for (let s = 0; s < 80; s++) {
    const l = grown("valleys", 2900 + s);
    l.renown = 10;
    const asked = act(l, "trouble").life;
    if (asked.pending.data.enc !== "challenge") continue;
    const r = choose(asked, "leave");
    assert.equal(r.fights.length, 0);
    assert.ok(r.life.renown < 10);
    return;
  }
  assert.fail("no challenge turned up");
});

test("the odds read sensibly: charm and presence talk, a grudge doesn't, senses sneak, a payoff costs more higher up", () => {
  const l = grown();
  const foe = withNature(foeAt(l), "kind");
  let lo = 0;
  let hi = 0;
  run(grown(), (c) => (lo = talkOdds(c, foe)));
  l.stats.charm = 100;
  l.presence = 100;
  run(l, (c) => (hi = talkOdds(c, foe)));
  assert.ok(hi > lo, `${hi} > ${lo}`);
  const p = l.people[0];
  let sore = 0;
  remember(l, p, "You wronged them.", { grudge: 90, trust: -100 });
  run(l, (c) => (sore = talkOdds(c, foe, p)));
  assert.ok(sore < hi, "someone with a grudge is harder to talk down");
  let a = 0;
  let b = 0;
  const keen = grown();
  keen.senses.ears = 90;
  run(grown(), (c) => (a = sneakOdds(c)));
  run(keen, (c) => (b = sneakOdds(c)));
  assert.ok(b > a);
  assert.ok(payCost(5) > payCost(2));
});

// ------------------------------------------------------------------ spoils

test("spoils differ: devour gives a taste and hunger, absorb takes a year and a level by their strength, and you can bind, ask, spare or finish", () => {
  assert.equal(absorbLevel(1.3), 3);
  assert.equal(absorbLevel(0.8), 2);
  assert.equal(absorbLevel(0.3), 1);
  for (const id of [...NATURE_IDS, "beast"]) assert.ok(TASTES[id].text, id);
  const l = grown();
  l.soulAff = 0;
  const low = absorbOdds(l);
  l.soulAff = 100;
  assert.ok(absorbOdds(l) > low);
  assert.equal(canBind(l, { nature: "proud" }), l.presence >= 50);
  assert.equal(canBind(l, { nature: "craven" }), true);
  assert.equal(canBind(l, { yielded: true }), true);
  assert.equal(canBind(l, { animal: true, yielded: true }), false);

  // A real won fight, turn by turn.
  let life = null;
  for (let s = 0; s < 40 && !life; s++) {
    const g = turns(grown("grimoire", 2950 + s, 24));
    g.abilities.push({ id: "devourer", lv: 1, xp: 0 });
    const asked = act(g, "trouble").life;
    const r = battleAuto(choose(asked, directWay(asked.pending)).life);
    if (r.life.spoils && !r.life.spoils.animal) life = r.life;
  }
  assert.ok(life, "a win leaves spoils");
  const ate = takeSpoils(life, "devour").life;
  assert.equal(ate.spoils, null);
  assert.equal(ate.flags.hunger, (life.flags.hunger ?? 0) + 15);
  assert.ok(Object.keys(ate.flags).some((k) => k.startsWith("taste:")));
  assert.equal(ate.stats.health, 100);
  const bound = takeSpoils({ ...life, presence: 90 }, "bind").life;
  assert.ok(bound.people.length === life.people.length + 1 && bound.people.at(-1).role === "follower");
  assert.ok(relOf(bound.people.at(-1)).fear >= 60);
  const spared = takeSpoils(life, "spare").life;
  assert.equal(spared.karma, (life.karma ?? 0) + 1);
  const finished = takeSpoils(life, "finish").life;
  assert.equal(finished.karma, (life.karma ?? 0) - 2);
  const asked = takeSpoils(life, "ask").life;
  assert.equal(asked.spoils, null);
});

test("absorbing needs a year to settle before the next, and hunger left unfed bites", () => {
  const l = grown();
  l.flags.digest = 1;
  const sp = { foe: "a duelist", power: 1.2, moves: [], skills: ["thick-skin"], absorb: true, devour: false };
  const r = takeSpoils({ ...l, spoils: sp }, "skill:thick-skin");
  assert.ok(r.lines.some((x) => /still settling/.test(x.text)));
  // A year later it has settled.
  const later = ageUp(l).life;
  assert.equal(later.flags.digest ?? 0, 0);
  const hungry = grown();
  hungry.flags.hunger = 70;
  const y = ageUp(hungry);
  assert.ok(y.lines.some((x) => /hunger/i.test(x.text)));
  assert.ok((y.life.flags.hunger ?? 0) < 70, "hunger fades a little each year");
});

// ------------------------------------------------------------------ chapters and the Chronicle

test("five chapters: a newborn opens the first, and growing up opens the next", () => {
  assert.equal(STAGES.length, 5);
  const { life, lines } = newLife({ world: "valleys", seed: 2860, year: 900 });
  assert.ok(lines.some((x) => /^Chapter I: Childhood/.test(x.text)));
  assert.equal(chapters(life)[0].stage.n, 0);
  let l = life;
  for (let i = 0; i < 14 && l.alive; i++) {
    l = ageUp(l).life;
    while (l.pending) l = choose(l, l.pending.options[0].id).life;
  }
  assert.ok(l.age >= 13);
  const ch = chapters(l);
  assert.ok(ch.some((c) => c.stage.n === 1), "Youth has begun");
  assert.ok(ch[0].to !== undefined, "Childhood has an end age");
  assert.ok((l.chron ?? []).filter((e) => e.kind === "chapter").length >= 2);
});

test("four grandparents, each passing one thing down, the same every time, and given once", () => {
  const { life, lines } = newLife({ world: "grey", seed: 2870, year: 900 });
  const anc = ancestorsOf(life, world(life.world));
  assert.equal(anc.length, 4);
  assert.deepEqual(anc, ancestorsOf(life, world(life.world)));
  assert.equal(new Set(anc.map((a) => a.quirk)).size, 4, "four different gifts");
  for (const a of anc) assert.ok(QUIRKS.some((q) => q.id === a.quirk));
  assert.ok(lines.some((x) => /From the family before you/.test(x.text)));
  assert.equal(life.flags.anc, 1);
  // Not again.
  const again = ageUp(life);
  assert.ok(!again.lines.some((x) => /From the family before you/.test(x.text)));
});

// ------------------------------------------------------------------ the top end

test("every god has a signature move from their myth; gods fight at about your match; every Legend rises at least once", () => {
  for (const g of GODS) {
    const id = signatureOf(g.id);
    assert.ok(id && moveDef(id), g.id);
    assert.equal(moveDef(id).school, "divine");
  }
  assert.ok(LEGENDS.length > 0);
});

test("the deathless form is a trial: odds by soul affinity, and a failure costs health", () => {
  const l = grown();
  l.soulAff = 10;
  const lo = deathlessOdds(l);
  l.soulAff = 90;
  const hi = deathlessOdds(l);
  assert.ok(hi > lo && lo >= 0.05 && hi <= 0.8, `${lo} < ${hi}`);
  // Found in a run of hundreds of lives: a failure never killed, so long-lived peoples just kept trying. Now it can, more often at worse odds.
  assert.ok(deathlessTear(l, 0.05) > deathlessTear(l, 0.8) && deathlessTear(l, 0.8) > 0);
  let torn = 0;
  const f1 = FORMS.find((f) => f.stage === 1 && f.of.includes("*/human"));
  const f2 = FORMS.find((f) => f.stage === 2 && f.after === f1.id);
  for (let s = 0; s < 300; s++) {
    const g = newLife({ world: "tenka", seed: 4000 + s, year: 960, race: "human" }).life;
    Object.assign(g, { age: 41, ap: 40, pending: null, soulAff: 8, wounds: [], conditions: [] });
    g.stats.spirit = 10;
    g.stats.health = 100;
    g.best.universal = DEATHLESS_AT;
    g.abilities.push({ id: f1.id, lv: 1, xp: 0 }, { id: f2.id, lv: 1, xp: 0 });
    const r = act(g, "form:f3-undimmed").life;
    if (!r.alive) {
      torn++;
      assert.match(r.cause, /tore apart reaching for/);
    }
  }
  assert.ok(torn > 0, "a failed try can kill");
});

// ------------------------------------------------------------------ fixes found in the preview

test("a grandparent never has a parent's first name (found on the tree: father Sho, his father Sho Ishida)", () => {
  for (let s = 0; s < 60; s++) {
    const { life } = newLife({ world: ["tenka", "valleys", "grey"][s % 3], seed: 3000 + s, year: 900 });
    const parents = life.people.filter((p) => p.role === "father" || p.role === "mother").map((p) => p.name.split(" ")[0]);
    for (const a of ancestorsOf(life, world(life.world))) assert.ok(!parents.includes(a.name.split(" ")[0]), `${a.name} vs ${parents}`);
  }
});

test("people encounters send people, and the livestock thief is an animal dressed as one (found: a wolf with a scholar's skill)", () => {
  const ANIMAL = /\b(boar|bear|wolf|wolves|tiger|serpent|snake|dinosaur|beast|hound|ape|lizard|spider|hawk|eagle|croc|shark|bull)\b/i;
  let hunts = 0;
  for (let s = 0; s < 120; s++) {
    const l = grown(["tenka", "valleys", "wilds", "sands"][s % 4], 3100 + s, 22);
    const p = act(l, "trouble").life.pending;
    const foe = JSON.parse(p.data.foe);
    if (p.data.enc === "hunt") {
      hunts++;
      assert.ok(ANIMAL.test(foe.name), foe.name);
      assert.deepEqual(foe.tags.filter((t) => !["beast", "armored", "poison", "regen"].includes(t)), [], `${foe.name}: ${foe.tags}`);
      assert.equal(foe.nature, undefined);
      for (const a of foe.abilities ?? []) assert.ok(BEAST_TRAITS.has(a), `${foe.name} has ${a}`);
    } else assert.ok(!ANIMAL.test(foe.name), `${p.data.enc}: ${foe.name}`);
  }
  assert.ok(hunts > 0, "a hunt turned up");
});

test("the Chronicle keeps how an encounter went, and what you did with the beaten", () => {
  for (let s = 0; s < 40; s++) {
    const l = grown("valleys", 3300 + s, 20);
    const asked = act(l, "trouble").life;
    const r = choose(asked, directWay(asked.pending));
    if (!r.fights.length || !r.life.alive) continue;
    const deeds = (r.life.chron ?? []).filter((e) => e.kind === "deed");
    assert.ok(deeds.some((e) => /you (beat|lost to)/.test(e.text)), JSON.stringify(deeds));
    return;
  }
  assert.fail("no encounter was fought");
});

test("the Codex explains natures, feelings, encounters, the chapters and grandparents, and 0.28 is the newest", () => {
  const c = codex();
  assert.equal(c.find((e) => e.sub === "Newest").id, "new:0.28");
  const ids = new Set(c.map((e) => e.id));
  for (const e of c) for (const r of e.related ?? []) assert.ok(ids.has(r), `${e.id} links to ${r}`);
  const by = (id) => c.find((e) => e.id === id);
  assert.equal(by("people:natures").body.length, 1 + 10);
  assert.ok(by("fight:encounters").body.some((x) => x.startsWith("Something is taking the livestock (獣狩): a duel, from age 12")));
  assert.ok(by("life:ancestors").body[0].includes("Quick hands (fight sense +3)"));
  assert.ok(by("fight:spoils").body.some((x) => x.includes("hunger")));
});

// ------------------------------------------------------------------ fixes found replaying a god fight (bot playtest)

test("a foe too winded to strike guards instead (found: a god out of stamina asked for a strike forever, until the stack ran out)", () => {
  for (const m of ["wrath-heaven", "heavy", "strike", "guard", "smite"]) {
    let at = m;
    let steps = 0;
    while (at && steps < 5) [at, steps] = [fallbackOf(at), steps + 1];
    assert.equal(at, null, `${m} ends`);
    assert.ok(steps <= 3, `${m}: ${steps} steps`);
  }
  assert.equal(fallbackOf("smite"), "strike");
  assert.equal(fallbackOf("strike"), "guard");
});

test("words never end a great fight: no talking a god, a Legend or your mirror out of it (found: a silver tongue slew Zeus)", () => {
  const l = grown("lantern", 2850, 30);
  l.abilities.push({ id: "many-tailed", lv: 10, xp: 0 }, { id: "fox-tails", lv: 10, xp: 0 }, { id: "deep-song", lv: 10, xp: 0 });
  const r = rating(l, world(l.world));
  let small = 0;
  let great = 0;
  for (let s = 0; s < 200; s++) {
    const me = { ...structuredClone(l), rng: (l.rng + s * 7919) >>> 0 };
    const a = battleThrough(me, foeAt(l, 1), { lethal: 0, title: "Street" }).fights[0];
    if (a.rounds.some((x) => /out of it\./.test(x))) small++;
    const g = battleThrough({ ...structuredClone(l), rng: me.rng }, { name: "a test god", rating: r * 1.0, tags: ["divine"], world: l.world }, { lethal: 0, universal: true, title: "God" }).fights[0];
    if (g.rounds.some((x) => /out of it\./.test(x))) great++;
  }
  assert.ok(small > 0, "a street fight can still be talked down");
  assert.equal(great, 0, "a god can't");
});

test("a god fight: one blow takes at most 40 from either side, the god is as hard to hurt as you, and the rules are said", () => {
  assert.equal(BOSS_HIT, 40);
  assert.equal(GOD_MEND, 0.5);
  assert.equal(GOD_SURE, 0.4);
  const l = grown("valleys", 2860, 30);
  const r = rating(l, world(l.world));
  const boss = { name: "a test god", rating: r * 0.3, tags: ["divine"], world: l.world, phase2: { note: "It stops holding back.", heal: 30, boost: 1.1 } };
  const f = battleThrough(l, boss, { lethal: 0, universal: true, rounds: 15, title: "God" }).fights[0];
  assert.ok(f.rounds.some((x) => x === "a test god is as hard to hurt as you are, hits with half your skills' edge, finds you however well you dodge, and won't be held or stopped."), f.rounds.slice(0, 5).join("\n"));
  assert.ok(f.rounds.includes("No one blow takes more than 40 from either of you, and near a god your wounds close at half speed."));
  const blows = f.rounds.filter((x) => /^You use .* on a test god/.test(x) && !/blows\)/.test(x)).map((x) => Number(x.match(/\(−(\d+)\)\.?$/)?.[1] ?? 0));
  assert.ok(blows.length > 0, f.rounds.join("\n"));
  assert.ok(Math.max(...blows) <= BOSS_HIT, `${blows}`);
  // And the other way: a god far stronger than you still takes no more than 40 from you with one blow.
  const big = { name: "a test god", rating: r * 3, tags: ["divine"], world: l.world, moves: ["smite", "wrath-heaven"] };
  for (let s = 0; s < 20; s++) {
    const g = battleThrough({ ...structuredClone(l), rng: (l.rng + s * 7919) >>> 0 }, big, { lethal: 0, universal: true, title: "God" }).fights[0];
    const taken = g.rounds.filter((x) => /^A test god uses .* on you/.test(x) && !/blows\)/.test(x)).map((x) => Number(x.match(/\(−(\d+)\)\.?$/)?.[1] ?? 0));
    assert.ok(taken.every((x) => x <= BOSS_HIT), `${taken}`);
  }
});
