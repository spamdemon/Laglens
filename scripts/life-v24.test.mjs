// node --test scripts/ : Kakusei Life 0.24: spells in fights, the ascent
// (demons and angels, the old giants, each god's people, then the god), the
// grimoire rule, the realms' and worlds' invitations, the folk and their
// knacks, and jobs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, actions, ageUp, newLife, rating, run, world } from "../src/life/engine.ts";
import { BEING_SPELLS, GOD_SPELLS, pickSpell, spellDef, spellsKnown, spellText } from "../src/life/spells.ts";
import { ascentTier, BEINGS, burdenFor, godOpens, invited, LADDER, opens, PEOPLE, REALMS } from "../src/life/ascent.ts";
import { GODS } from "../src/life/skills-divine.ts";
import { ABILITIES, abilityDef, activeGrimoires, dormant } from "../src/life/skills.ts";
import { ACCEPT_AT, arrive, INTRUDER_MULT, intrudeYear, isIntruder, WILLS } from "../src/life/intrude.ts";
import { FOLK, FOLK_FORMS, folkFavour, folkJob, folkOf } from "../src/life/folk.ts";
import { BLOODS, raceExists } from "../src/life/races.ts";
import { FORMS } from "../src/life/forms.ts";
import { JOB_RANKS, jobRank, jobTitle, JOBS, wage } from "../src/life/jobs.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { crossWorld } from "../src/life/divine.ts";

/** A grown soul strong enough for the Crossroads, with points to spend. */
const hero = (o = {}, foreign = 0) => {
  const l = newLife({ world: "grimoire", seed: 2401, year: 960, ...o }).life;
  l.age = 30;
  l.ap = 40;
  l.sp = 3;
  l.pending = null;
  l.best.tier = 8;
  l.foreign = foreign;
  return l;
};
const give = (l, id, lv = 5) => {
  l.abilities.push({ id, lv, xp: 0 });
  return l;
};
const can = (l, id) => actions(l).find((a) => a.id === id)?.can;

// ------------------------------------------------------------------ spells

test("every god has three spells of their own, every higher being one, and each reads in plain numbers", () => {
  for (const g of GODS) assert.equal(GOD_SPELLS.filter((s) => s.of === g.id).length, 3, g.id);
  for (const b of LADDER) for (const s of b.spells) assert.ok(spellDef(s)?.of === b.id, `${b.id} ${s}`);
  for (const s of [...GOD_SPELLS, ...BEING_SPELLS]) {
    assert.ok(s.cost > 0 && s.cd > 0 && s.power > 0, s.id);
    assert.match(spellText(s), /breath/, s.id);
  }
  assert.equal(new Set([...GOD_SPELLS, ...BEING_SPELLS].map((s) => s.id)).size, GOD_SPELLS.length + BEING_SPELLS.length);
});

test("a grimoire brings its god's spells into a fight, and a caster mends when low and binds a stronger foe", () => {
  const l = give(hero(), "g-thor");
  const book = spellsKnown(l);
  assert.deepEqual(book.map((s) => s.of), ["thor", "thor", "thor"]);
  const st = { me: 100, foe: 300, hp: 90, foeHp: 100, stamina: 100, foeStun: 0, cds: {}, cast: [] };
  assert.equal(pickSpell(st, book, 0).id, "sp-thor-belt", "a rouse early");
  st.cast = ["sp-thor-belt"];
  assert.equal(pickSpell(st, book, 2).kind, "bind", "a stronger foe is held");
  const r = run(l, (c) => c.fight({ name: "a storm troll", rating: rating(c.l, c.w) * 1.1, tags: ["flesh"] }, { lethal: 0, spar: true, title: "Spells" }));
  const rounds = r.fights[0].rounds.join(" ");
  assert.match(rounds, /You cast (Mjölnir's Return|Thunder Peal|Belt of Strength)/);
});

test("a foe that knows spells casts them back, and a boss shows its second phase", () => {
  const l = hero();
  let cast = 0;
  let phased = 0;
  for (let i = 0; i < 20; i++) {
    l.rng = 1000 + i;
    const r = run(l, (c) =>
      c.fight(
        { name: "the test seraph", rating: rating(c.l, c.w) * 0.6, spells: ["sp-burning-halo", "sp-dawn-verdict"], phase2: { note: "It shows its true wings.", heal: 30, boost: 1.1 } },
        { lethal: 0, spar: true, rounds: 10, title: "Test" },
      ),
    );
    const txt = r.fights[0].rounds.join(" ");
    if (/the test seraph cast/i.test(txt)) cast++;
    if (txt.includes("It shows its true wings.")) phased++;
  }
  assert.ok(cast > 5, `cast in ${cast}/20`);
  assert.ok(phased > 5, `phase two in ${phased}/20`);
});

// ------------------------------------------------------------------ the grimoire rule

test("one grimoire speaks by the usual rule; a god's beaten or yielded grimoire, and your own, always do", () => {
  const l = give(give(give(hero(), "g-thor", 6), "g-odin", 3), "own-grimoire", 2);
  assert.deepEqual(activeGrimoires(l).sort(), ["g-thor", "own-grimoire"].sort());
  assert.ok(dormant(l, "g-odin"), "the second god-given grimoire is quiet");
  assert.ok(!spellsKnown(l).some((s) => s.of === "odin"));
  l.flags["yielded:odin"] = 1;
  assert.deepEqual(activeGrimoires(l).sort(), ["g-odin", "g-thor", "own-grimoire"].sort());
  assert.ok(!dormant(l, "g-odin"));
  assert.ok(spellsKnown(l).some((s) => s.of === "odin"));
  // The trial still refuses a second one.
  l.favour = { zeus: 100 };
  assert.match(String(can(l, "god:seek:zeus")), /One grimoire a life/);
});

// ------------------------------------------------------------------ the ascent

test("the ladder runs demons and angels, then the old giants, then each god's two people, then the god", () => {
  assert.equal(LADDER.filter((b) => b.kind === "demon").length, 4);
  assert.equal(LADDER.filter((b) => b.kind === "angel").length, 4);
  assert.equal(LADDER.filter((b) => b.kind === "giant").length, 3);
  for (const g of GODS) assert.equal(PEOPLE.filter((b) => b.god === g.id).length, 2, g.id);
  for (const b of PEOPLE) assert.ok(b.spells.every((s) => spellDef(s)?.of === b.god), b.id);
  const l = hero();
  assert.equal(opens(l, LADDER[0]), true);
  assert.match(String(opens(l, BEINGS.find((b) => b.id === "brand-fiend"))), /tier 1/);
  assert.match(String(godOpens(l, "zeus")), /Beat the Cyclopes/);
  l.flags["beat:cinder-imp"] = 1;
  assert.equal(opens(l, BEINGS.find((b) => b.id === "wing-warden")), true, "either side of a tier opens the next");
  assert.equal(ascentTier(l), 1);
  l.flags["beat:pit-sovereign"] = 1;
  l.flags["beat:chained-titan"] = 1;
  assert.equal(opens(l, PEOPLE.find((b) => b.god === "zeus")), true, "the Titan opens Olympus's people");
  assert.notEqual(opens(l, PEOPLE.find((b) => b.god === "odin")), true, "but not Asgard's");
  l.flags["beat:zeus-cyclopes"] = 1;
  l.flags["beat:zeus-eagle"] = 1;
  assert.equal(godOpens(l, "zeus"), true);
});

test("a strong soul climbs: beating a demon teaches its spell, and the god yields with its grimoire on top of the rule", () => {
  const l = give(hero({}, 60000), "g-thor", 8);
  l.karma = 50;
  // A strong soul has fought before: with no fight sense at all this hero took the Cyclopes about one try in
  // fourteen (in 0.29 and 0.30 alike), so whether 30 tries were enough came down to the dice (found in 0.30, when
  // new draws moved them). With some fight sense it's about one in five.
  l.skills.fightiq = 60;
  // Favour with Zeus opens Olympus: uninvited, a god is all but unbeatable.
  l.favour = { zeus: 50 };
  for (const id of ["cinder-imp", "brand-fiend", "chain-marquis", "pit-sovereign", "chained-titan", "zeus-cyclopes", "zeus-eagle"]) {
    let tries = 0;
    let cur = l;
    // Since 0.29 a being rises to whoever climbs, so even a strong soul can lose, and on the high floors die: this
    // hero (great power, hardly any skills, so little edge) takes the first floors in a try or three and the top
    // ones in up to a dozen. A loss is tried again rested (wounds and conditions healed; a death as a new life
    // would), and the climb must still be won in time. (Unrested, 25 fights of fractures and exhaustion lost every
    // try at the Cyclopes.)
    while (!cur.flags[`beat:${id}`] && tries < 30) {
      if (!cur.alive) cur = { ...structuredClone(l), rng: cur.rng };
      cur.ap = 40;
      cur.stats.health = 100;
      cur.wounds = [];
      cur.conditions = [];
      delete cur.flags[`asc:${id}`];
      cur = act(cur, `ascent:${id}`).life;
      tries++;
    }
    assert.ok(cur.alive && cur.flags[`beat:${id}`], `beat ${id}`);
    Object.assign(l, cur);
  }
  assert.ok(l.spells.includes("sp-ember-spit") && l.spells.includes("sp-pit-hunger"), "demons' spells learned");
  assert.ok(!l.spells.some((s) => s.startsWith("sp-zeus")), "a god's people don't teach");
  // This hero makes Zeus yield about one time in four (and dies about one in thirty): tried again, as a new life would,
  // and rested like the climb above. (Unrested, the wounds of a dozen losses piled up on top of the curses the
  // losses lay since 0.29, and the later tries hardly stood a chance.)
  let cur = l;
  for (let i = 0; i < 24 && !cur.flags["yielded:zeus"]; i++) {
    if (!cur.alive) cur = { ...structuredClone(l), rng: cur.rng };
    cur.ap = 40;
    cur.stats.health = 100;
    cur.wounds = [];
    cur.conditions = [];
    delete cur.flags.godTried;
    cur = act(cur, "god:yield:zeus").life;
  }
  assert.ok(cur.alive);
  assert.ok(cur.flags["yielded:zeus"], "Zeus yielded");
  assert.equal(cur.favour.zeus, 100);
  assert.ok(cur.abilities.some((a) => a.id === "g-zeus"));
  assert.ok(activeGrimoires(cur).includes("g-zeus") && activeGrimoires(cur).includes("g-thor"), "both grimoires speak");
  assert.match(String(can(cur, "god:slay:zeus")), /yielded/);
});

test("realms: invited by favour or karma, or by leave asked; uninvited, the realm weighs on you and silences other gods' spells", () => {
  const l = give(hero(), "g-zeus");
  l.karma = 0;
  assert.equal(invited(l, "hells"), false);
  const b = burdenFor(l, "norse");
  assert.equal(b.mult, 0.8);
  assert.ok(b.sealed.includes("sp-zeus-bolt"), "Olympus's spells are quiet in Asgard");
  assert.ok(!b.sealed.includes("sp-odin-spear"));
  l.favour = { odin: 45 };
  assert.equal(burdenFor(l, "norse"), undefined, "Odin's favour opens Asgard");
  l.karma = 50;
  assert.equal(invited(l, "heavens"), true);
  assert.equal(invited(l, "hells"), false);
  l.flags["leave:hells"] = 1;
  assert.equal(invited(l, "hells"), true);
  assert.equal(REALMS.length, 8);
  // Giantkin are let into Jötunheim.
  const g = hero({ world: "wilds", start: "custom", race: "giant" });
  assert.equal(invited(g, "jotunheim"), true);
});

// ------------------------------------------------------------------ intrusion

test("breaking into a world uninvited: a quarter of the power held back and the strongest gift sealed until the world accepts you", () => {
  const best = ABILITIES.find((d) => d.kind === "skill" && d.rarity === "epic" && !d.races);
  let l = give(hero(), best.id, 6);
  l = run(l, (c) => crossWorld(c, "tenka")).life;
  assert.ok(isIntruder(l));
  assert.equal(l.intruder.world, "tenka");
  assert.deepEqual(l.intruder.sealed, [best.id], "the strongest gift brought, never the wall-breaking itself");
  assert.ok(dormant(l, best.id));
  const held = rating(l, world("tenka"));
  const free = rating({ ...l, intruder: undefined }, world("tenka"));
  assert.ok(Math.abs(held - free * INTRUDER_MULT) < 1e-6);
  assert.ok(actions(l).some((a) => a.id === "wall:serve"));
  const a = ageUp({ ...l, pending: null }).life;
  assert.ok(!a.alive || a.intruder.accept >= 1, "the year counts");
  for (let i = 0; i < ACCEPT_AT && l.intruder; i++) l = run(l, (c) => intrudeYear(c)).life;
  assert.ok(!l.intruder && l.flags["accepted:tenka"], `accepted after ${ACCEPT_AT} years: ${JSON.stringify(l.intruder)}`);
  assert.ok(!dormant(l, best.id));
  // Serving the world brings it round faster.
  let s = run(give(hero(), best.id, 6), (c) => crossWorld(c, "tenka")).life;
  s = act(s, "wall:serve").life;
  assert.ok(s.intruder.accept >= 1);
});

test("asking leave first makes you a guest, and lives born or carried somewhere are never intruders", () => {
  let l = hero();
  l.flags["leave:valleys"] = 1;
  l = run(l, (c) => crossWorld(c, "valleys")).life;
  assert.ok(!l.intruder);
  for (const w of WORLDS) assert.ok(WILLS[w.id]?.name, w.id);
  assert.ok(ACCEPT_AT > 0);
  assert.ok(!newLife({ world: "tenka", seed: 7 }).life.intruder);
  // The Crossroads offers to ask leave of every other world.
  const ids = actions(hero()).map((a) => a.id);
  for (const w of WORLDS) if (w.id !== "grimoire") assert.ok(ids.includes(`wall:ask:${w.id}`), w.id);
  void arrive;
});

// ------------------------------------------------------------------ folk

test("every folk is a real people with a blood, a gift, an awakening, a race skill and three roads of forms", () => {
  for (const f of FOLK) {
    const [w, r] = f.key.split("/");
    assert.ok(raceExists(w, r), f.key);
    const b = BLOODS[f.key];
    assert.ok(b, f.key);
    assert.equal(abilityDef(b.gift)?.kind, "race", b.gift);
    assert.equal(abilityDef(b.awaken.into)?.kind, "race", b.awaken.into);
    const fs = FORMS.filter((x) => x.of.includes(f.key));
    // Two roads of their own, and since 0.34 a third (forms-more.ts).
    assert.equal(fs.filter((x) => x.stage === 1).length, 3, f.key);
    for (const s2 of fs.filter((x) => x.stage === 2)) assert.ok(fs.some((x) => x.id === s2.after), s2.id);
  }
  assert.equal(world("grimoire").races.find((r) => r.id === "stone").name, "Dwarves");
  assert.equal(world("grimoire").races.find((r) => r.id === "elder").name, "Elves");
  assert.ok(FOLK_FORMS.every((f) => abilityDef(f.id)?.kind === "race"));
});

test("folk carry their elements, their knack for jobs and their gods' liking", () => {
  const d = newLife({ world: "grimoire", seed: 5, start: "custom", race: "stone" }).life;
  assert.equal(folkOf(d)[0].name, "Dwarves");
  assert.ok(d.log.some((x) => x.text.startsWith("Born of the dwarves")));
  assert.ok(d.elem.earth >= 30 && d.elem.metal >= 20);
  assert.equal(folkJob(d, "miner"), 1.6);
  assert.equal(folkFavour(d, "hephaestus"), 1.5);
  const e = newLife({ world: "grimoire", seed: 5, start: "custom", race: "elder" }).life;
  assert.equal(folkFavour(e, "ra"), 1.25, "elves are dear to every god");
  assert.equal(folkFavour(e, "freyja"), 1.6);
  const h = newLife({ world: "grimoire", seed: 5, start: "custom", race: "human" }).life;
  assert.equal(folkFavour(h, "freyja"), 1);
  // New peoples are in the spin.
  for (const [w, r] of [["grimoire", "orc"], ["grimoire", "gnome"], ["wilds", "giant"], ["shore", "mer"], ["tenka", "oni"], ["valleys", "tengu"], ["lantern", "fox"]])
    assert.ok(world(w).races.find((x) => x.id === r).weight > 0, `${w}/${r}`);
});

// ------------------------------------------------------------------ jobs

test("jobs: ten trades, five ranks and a Grandmaster's title; a shift pays and teaches", () => {
  // Ten trades open in every world; since 0.26 each world adds two of its own.
  assert.equal(JOBS.filter((j) => !j.worlds).length, 10);
  assert.equal(JOBS.filter((j) => j.worlds).length, 20);
  assert.deepEqual(JOB_RANKS.map((r) => r.name), ["Apprentice", "Journeyman", "Adept", "Master", "Grandmaster"]);
  assert.equal(jobRank(0), 0);
  assert.equal(jobRank(200), 4);
  let l = hero();
  l = act(l, "job:take:miner").life;
  assert.equal(l.job, "miner");
  const before = l.money;
  l.ap = 10;
  for (let i = 0; i < 6; i++) l = act(l, "job:work").life;
  assert.ok(l.jobs.miner > 0);
  assert.ok(l.money > before);
  l.jobs.miner = 200;
  assert.equal(jobTitle(l, "miner"), "Grandmaster Miner, Lord of the Deep Seams");
  assert.ok(wage(l, JOBS[0]) > JOBS[0].pay * 2);
  // A wage comes with the year.
  const m = l.money;
  l = ageUp({ ...l, pending: null }).life;
  assert.ok(l.money >= m + wage(l, JOBS[0]) - 1 || !l.alive);
});

test("a dwarf miner finds double ore and never meets a cave-in; a smith turns ore into gear", () => {
  let d = hero({ start: "custom", race: "stone" });
  d = act(d, "job:take:miner").life;
  for (let i = 0; i < 30; i++) {
    d.ap = 5;
    d = act(d, "job:work").life;
  }
  assert.ok(!d.log.some((x) => x.text.includes("The roof came down")));
  assert.ok((d.flags.ore ?? 0) >= 60, `ore ${d.flags.ore}`);
  d = act(d, "job:take:smith").life;
  const gear = d.gear.length;
  d.ap = 5;
  d = act(d, "job:work").life;
  assert.equal(d.gear.length, gear + 1);
  assert.match(d.gear[d.gear.length - 1].name, /^(Hand-forged|Star-iron) /);
});
