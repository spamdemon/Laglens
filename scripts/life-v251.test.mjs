// node --test scripts/ : Kakusei Life 0.25.1: more clans to be born into in
// every world (two clans and a great clan each, with an art the children are
// born with), and admin mode's tools: unlimited re-spins and God's hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { act, ageUp, continueAs, newLife, originsFor, world } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { CLAN_ARTS, CLAN_COUNT, CLAN_WEIGHT, clansOf } from "../src/life/clans.ts";
import { abilityDef } from "../src/life/skills.ts";
import { codex } from "../src/life/codex.ts";
import { spinAll } from "../src/life/spin.ts";

test("every world has two clans and a great clan, each with its own art", () => {
  assert.equal(CLAN_COUNT, WORLDS.length * 3);
  assert.equal(CLAN_ARTS.length, CLAN_COUNT);
  const names = new Set();
  for (const w of WORLDS) {
    const clans = w.origins.filter((o) => o.clanArt);
    assert.equal(clans.length, 3, w.id);
    assert.equal(clans.filter((o) => o.rarity === "epic").length, 1, `${w.id} has one great clan`);
    assert.equal(new Set(w.origins.map((o) => o.id)).size, w.origins.length, `${w.id} family ids are unique`);
    for (const o of clans) {
      assert.ok(o.inherit, `${o.id} passes down`);
      assert.equal(o.weight, o.rarity === "epic" ? CLAN_WEIGHT.great : CLAN_WEIGHT.common);
      const art = abilityDef(o.clanArt);
      assert.ok(art, `${o.clanArt} is an ability`);
      assert.equal(art.kind, "trait");
      assert.deepEqual(art.worlds, [w.id]);
      assert.match(o.blurb, new RegExp(`Born with ${art.name}\\.$`));
      assert.ok(!names.has(o.name), `${o.name} is used once`);
      names.add(o.name);
    }
  }
  // The world list is built once: the clans aren't added twice.
  assert.equal(world("tenka").origins.filter((o) => o.clanArt).length, 3);
});

test("a child of a clan is born with its art and a head start, and so are its children", () => {
  const [drum] = clansOf("tenka").filter((o) => o.rarity === "epic");
  const plain = newLife({ world: "tenka", seed: 4242, origin: "village" }).life;
  const l = newLife({ world: "tenka", seed: 4242, origin: drum.id }).life;
  assert.equal(l.origin, "clan-drum");
  assert.ok(l.abilities.some((a) => a.id === "clan-tenka-drum"), "born with The Inner Drum");
  assert.ok(l.log.some((x) => /Thunder Drum clan/.test(x.text)));
  assert.ok(l.log.some((x) => /Born into the clan: You gained The Inner Drum/.test(x.text)));
  assert.ok(l.potential > 0);
  assert.ok(plain.abilities.every((a) => !a.id.startsWith("clan-")));
  // Grow up, have a child, die: the child is born into the clan too.
  let x = l;
  for (let i = 0; i < 30 && x.alive; i++) x = ageUp(x).life;
  x = structuredClone(x);
  x.people.push({ id: "kid-1", role: "child", name: "Ren", gender: "m", age: 3, bond: 70, alive: true });
  x.alive = false;
  const kid = continueAs(x, "kid-1");
  assert.ok(kid, "the child carries on");
  assert.equal(kid.life.origin, "clan-drum");
  assert.ok(kid.life.abilities.some((a) => a.id === "clan-tenka-drum"));
});

test("clans come from a fixed omen: a life that isn't born into one keeps its old dice", () => {
  let inClan = 0;
  const N = 600;
  for (let s = 1; s <= N; s++) {
    const l = newLife({ world: "valleys", seed: s * 7919 }).life;
    const clan = l.origin.startsWith("clan-");
    if (clan) inClan++;
    // The same seed with its family named gives the same life when no clan came up.
    if (!clan && s <= 40) {
      const again = newLife({ world: "valleys", seed: s * 7919 }).life;
      assert.equal(again.rng, l.rng);
      assert.equal(again.origin, l.origin);
    }
  }
  const w = world("valleys");
  const all = originsFor(w, 500).reduce((n, o) => n + o.weight, 0);
  const share = (2 * CLAN_WEIGHT.common + CLAN_WEIGHT.great) / all;
  assert.ok(Math.abs(inClan / N - share) < 0.04, `${inClan} of ${N} in a clan, expected about ${Math.round(share * N)}`);
  // The sample life is still born in the farm village.
  assert.equal(newLife({ world: "tenka", seed: 20261222, year: 962, gender: "f", name: "Aoi" }).life.origin, "village");
});

test("the spin lands on clans now and then, and the Codex lists every family", () => {
  let clans = 0;
  for (let s = 1; s <= 400; s++) if (spinAll("grimoire", s).origin.startsWith("clan-")) clans++;
  assert.ok(clans > 10 && clans < 90, `${clans} of 400 spins`);
  const all = codex();
  for (const w of WORLDS) {
    const e = all.find((x) => x.id === `clans:${w.id}`);
    assert.ok(e, `clans:${w.id}`);
    assert.equal(e.cat, "Clans");
    assert.equal(e.body.length, 1 + w.origins.length);
    assert.ok(e.body.some((b) => /a great clan/.test(b)));
    assert.ok(all.find((x) => x.id === `world:${w.id}`).related.includes(`clans:${w.id}`));
  }
  assert.ok(all.find((x) => x.id === "clans:tenka").body.some((b) => /^Thunder Drum clan \(1\.\d%, a great clan\), passed down: .*Art: The Inner Drum\./.test(b)));
});

test("God's hand: each tool does what it says, is written in the life, and marks it touched", async () => {
  const { GOD_OPS, godHand, touched } = await import("../src/life/godhand.ts");
  const { apFor, spFor } = await import("../src/life/engine.ts");
  const { PLACES } = await import("../src/life/places.ts");
  let l = newLife({ world: "tenka", seed: 777, year: 900 }).life;
  for (let i = 0; i < 20; i++) l = ageUp(l).life;
  l = structuredClone(l);
  l.ap = 0;
  l.sp = 0;
  l.stats.health = 20;
  l.wounds = [{ part: "arm", kind: "deep", sev: 2, heal: 3 }];
  l.conditions = [{ id: "fever", years: 2 }];
  l.flags.taboo = 7;
  l.karma = -40;
  const rng = l.rng;
  assert.deepEqual(GOD_OPS.map((o) => o.id), ["refill", "heal", "wealth", "train", "absolve", "reveal"]);

  let r = godHand(l, "refill").life;
  assert.equal(r.ap, apFor(r));
  assert.equal(r.sp, spFor(r));
  assert.equal(touched(r), 1);
  r = godHand(r, "heal").life;
  assert.equal(r.stats.health, 100);
  assert.equal(r.wounds.length, 0);
  assert.equal(r.conditions.length, 0);
  const money = r.money;
  r = godHand(r, "wealth").life;
  assert.equal(r.money, money + 1000);
  const body = r.stats.body;
  r = godHand(r, "train").life;
  assert.equal(r.stats.body, Math.min(100, body + 10));
  r = godHand(r, "absolve").life;
  assert.equal(r.flags.taboo, undefined);
  assert.equal(r.karma, 0);
  r = godHand(r, "reveal").life;
  for (const p of PLACES.tenka.filter((x) => x.hidden)) assert.ok(r.found.includes(`place:${p.id}`), p.id);
  assert.equal(touched(r), 6);
  assert.ok(r.log.filter((x) => x.text.startsWith("God's hand:")).length === 6);
  // No dice are thrown: the life's story goes on as it would have.
  assert.equal(r.rng, rng);
  // A finished life can't be touched.
  const dead = structuredClone(r);
  dead.alive = false;
  assert.equal(godHand(dead, "wealth").life.money, dead.money);
});
