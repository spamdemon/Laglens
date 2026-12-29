// Kakusei Life in the browser preview: a sample life part-way through, played
// by the same engine, and a small graveyard, kept in memory.
import type { LifeGrave, ShelfEntry } from "../types";
import type { Life } from "./core.ts";
import { fixLegacy, type Legacy } from "./legacy.ts";
import { WORLDS } from "./worlds/index.ts";
import { act, actions, ageUp, choose, linger, newLife, rating, run, startBattle, world, type GraveEntry, type Result } from "./engine.ts";
import { makeRival } from "./rivals.ts";
import { layCurse } from "./curses.ts";
import { startEncounter } from "./encounters.ts";
import { SAMPLE_LIFE, SAMPLE_THREADS_LIFE } from "./sample-life.ts";
import { SCALE, soulMult } from "./universe.ts";
import { bookById, placeOf, PLACES } from "./places.ts";
import { fireThread } from "./threads.ts";
import { THREADS } from "./threads-all.ts";
import { becomeKind, becomingFor } from "./becomings.ts";
import { castMember, castTier, meetCast } from "./cast40.ts";

/** The 0.25 roads, seals and pacts: the sample story stays out of them. */
const UNDYING_IDS = ["road:", "vessel:", "hidden:", "pact:", "seal:", "spirit:", "form:f3-"];

/**
 * Plays `years` years the way a keen player would: train, learn, rise, rest when hurt.
 * `pace` is how often 0.32's scenes come (threads.ts PACES): the sample stories were
 * played before there were any and stay as they were (0, Off); `?life=threads` plays
 * the same life with them (2, Usual). In the preview, ageing up uses the menu's setting.
 */
export function autoplay(start: Result, years: number, variety = 0, pace = 0): Result {
  const r = start;
  let life: Life = { ...r.life, flags: { ...r.life.flags, threadPace: pace } };
  const lines = [...r.lines];
  const fights = [...r.fights];
  const keep = (x: Result) => {
    life = x.life;
    lines.push(...x.lines);
    fights.push(...x.fights);
  };
  for (let y = 0; y < years && life.alive; y++) {
    for (let g = 0; g < 16 && life.alive; g++) {
      if (life.pending) {
        keep(choose(life, life.pending.options[0].id));
        continue;
      }
      // Time with family, a partner and a teacher; not with every friend every year.
      const close = new Set(life.people.filter((p) => p.alive && ["mother", "father", "partner", "spouse", "mentor"].includes(p.role)).map((p) => `person:${p.id}:time`));
      // Social points go to family, a partner and a teacher first; action points to everything else.
      const can = actions(life).filter((a) => a.can === true && (a.group === "people" ? close.has(a.id) || a.id === "friends" || a.id === "date" : a.cost > 0));
      // A little variety from year to year, the same every run.
      const wobble = (id: string) => ((life.age * 31 + id.length * 17 + g * 7 + variety) % 13) - 6;
      // Off to a town with books once old enough to read them; then read, kit out and practise.
      const library = (place: string) => PLACES[life.world].find((p) => p.id === place)?.services.includes("library");
      const travel = (id: string) => (life.age >= 11 && !placeOf(life).services.includes("library") && library(id.slice(7)) ? 80 : -100);
      const base = (id: string) =>
        id === "promote" ? 100
        : id.startsWith("join:") ? 90
        : id === "rest" && life.stats.health < 45 ? 95
        : id.startsWith("travel:") ? travel(id)
        : id.startsWith("buy:") ? 84
        : id.startsWith("engrave:") ? 82
        : id.startsWith("read:") ? (id.startsWith("read:b:s:") ? 72 : 58) + (life.read[id.slice(5)] ?? 0) / 4 - (bookById(world(life.world), id.slice(5))?.pages ?? 0) / 40
        : id.startsWith("will:") ? 70
        : id.startsWith("tech:") ? 65
        : id === "h-spread" ? 75
        : id.startsWith("ab:") || id === "race-train" ? 57
        : id.startsWith("train") ? 55
        : close.has(id) || id === "friends" || id === "date" ? 50
        : id === "work" ? 40
        : id.startsWith("skill:") ? 45
        : id.startsWith("cross:") || id.startsWith("fuse:") || id === "search" ? -100
        : id === "deed:help" || id === "deed:heal" ? 30
        : id.startsWith("god:pray:") ? (id.endsWith(":thor") || id.endsWith(":athena") ? 24 : -100)
        : id.startsWith("deed:") || id.startsWith("god:") || id.startsWith("wall:") || id.startsWith("ascent:") || id.startsWith("realm:") || id.startsWith("job:") || UNDYING_IDS.some((x) => id.startsWith(x)) ? -100
        : 10;
      const score = (id: string) => base(id) + wobble(id);
      const pick = can.sort((a, b) => score(b.id) - score(a.id) || a.id.localeCompare(b.id))[0];
      if (!pick || score(pick.id) < 0) break;
      keep(act(life, pick.id));
    }
    if (!life.pending && life.alive) keep(ageUp(life));
  }
  delete life.flags.threadPace;
  return { life, lines, fights };
}

function sampleLife(): Life {
  // Since 0.34 the sample is frozen (sample-life.ts): her first 17 years as the 0.33 engine lived them.
  return structuredClone(SAMPLE_LIFE);
}

/** How the frozen samples were made (pace 2 for the one with scenes): scripts/freeze-sample.mjs runs this to make them again, on purpose. */
export function autoplaySample(pace = 0): Life {
  return settled(autoplay(newLife({ world: "tenka", seed: 20261222, year: 962, gender: "f", name: "Aoi" }), 17, 5, pace));
}
/** A grown life with no question left open, so a preview never opens on one it didn't ask for. */
function settled(r: Result): Life {
  return r.life.pending ? choose(r.life, r.life.pending.options[0].id).life : r.life;
}

const DAY = 86_400;
/**
 * ?life=climb: the sample life grown strong (power carried in from elsewhere, a
 * Crossroads ranking, a miner's trade), so the preview and its tests can play
 * the ascent, the world walls and jobs through the real engine.
 */
function climbLife(): Life {
  const l = sampleLife();
  l.best = { ...l.best, tier: 8 };
  l.foreign = 400;
  l.job = "miner";
  l.jobs = { miner: 55 };
  l.flags = { ...l.flags, ore: 6, starIron: 1 };
  return l;
}

/**
 * ?life=undying: the climb life with seal arts at 64, two talismans and a
 * demon's pact four knots in, so the preview and its tests can walk the roads
 * to the Undying through the real engine.
 */
function undyingLife(): Life {
  const l = climbLife();
  l.flags = { ...l.flags, "beat:cinder-imp": 1, "beat:lamp-herald": 1, "beat:brand-fiend": 1 };
  l.stats = { ...l.stats, control: Math.max(l.stats.control, 55), mind: Math.max(l.stats.mind, 62) };
  l.seals = { art: 64, talismans: ["cinder-imp", "lamp-herald"], opened: [] };
  l.flags["seal:taught"] = 1;
  l.flags.taboo = 4;
  l.pact = { with: "brand-fiend", kind: "pact", knots: 4, since: l.age - 1, terms: "years" };
  // Since 0.34: a grimoire (Thoth's, from the Egyptian myths), one beaten foe bound into it as a page, and a demon sealed in the body.
  if (!l.abilities.some((a) => a.id === "g-thoth")) l.abilities.push({ id: "g-thoth", lv: 1, xp: 0 });
  l.sealed = [
    { id: "page-1", name: "the mountain bandit", how: "page", kind: "person", power: 0.7, tags: [], at: l.age - 1 },
    { id: "self-1", name: "the Cinder Imp", how: "self", kind: "being", power: 0.9, tags: ["demon", "flame"], at: l.age, being: "cinder-imp" },
  ];
  return l;
}

/** ?life=sealspoils: the strong sample with seal arts 64 and Thoth's scroll, turn by turn, with the livestock thief waiting: beat it, then seal it into the grimoire or into yourself (0.34). */
function sealSpoilsLife(): Life {
  const l = climbLife();
  l.seals = { art: 64, talismans: [], opened: [] };
  l.flags = { ...l.flags, "seal:taught": 1, manual: 1, turns: 1 };
  l.abilities.push({ id: "g-thoth", lv: 1, xp: 0 });
  l.ap = Math.max(l.ap, 2);
  // A fixed roll: the grey wolf, beaten, that doesn't take her for its pack (it leaves spoils to seal).
  l.rng = 3;
  return run(l, (c) => startEncounter(c, "hunt")).life;
}

/**
 * ?life=becoming (since 0.34): Kiku of the Lantern Era, 17 years played, who knelt to Sōen, the Twilight King,
 * at 17 and rose to Greater Bell: a demon, the head a person she knows, favour and merit on the way to First Bell.
 */
function becomingLife(): Life {
  const r = autoplay(newLife({ world: "lantern", seed: 20261226, year: 955, gender: "f", name: "Kiku" }), 17, 5);
  let l = r.life.pending ? choose(r.life, r.life.pending.options[0].id).life : r.life;
  l = run(l, (c) => becomeKind(c, becomingFor("lantern")!, "called", 2)).life;
  l.becoming = { ...l.becoming!, merit: 2, favour: 42, scene: 1 };
  l.flags = { ...l.flags, "kind:born": 1, manual: 1, turns: 1 };
  l.ap = Math.max(l.ap, 4);
  return l;
}

/** ?life=lasthour: the undying sample with all ten knots tied: the Pact road is walked, and the Last Hour waits (0.34). */
function lastHourLife(): Life {
  const l = undyingLife();
  l.pact = { ...l.pact!, knots: 10 };
  l.flags = { ...l.flags, "cross:pact": l.age, manual: 1, turns: 1 };
  l.ap = Math.max(l.ap, 4);
  return l;
}

/** ?life=battle: the sample life turn by turn, in the middle of a fight, so the preview can play one. */
function battleLife(): Life {
  const l = sampleLife();
  l.flags = { ...l.flags, manual: 1, turns: 1 };
  l.ap = Math.max(l.ap, 2);
  // Since 0.28 looking for a fight asks how you go in first. The preview's is the beast taking the livestock, met head on.
  const asked = run(l, (c) => startEncounter(c, "hunt")).life;
  return asked.pending?.event === "encounter" ? choose(asked, "fight").life : asked;
}

/** ?life=encounter: the sample life asked how it goes into a fight it went looking for (0.28). */
function encounterLife(): Life {
  const l = sampleLife();
  l.flags = { ...l.flags, manual: 1, turns: 1 };
  l.ap = Math.max(l.ap, 2);
  return act(l, "trouble").life;
}

/** ?life=spoils: the strong sample, turn by turn, with the livestock thief waiting: a fight it wins, so the preview can show what comes after (0.28). */
function spoilsLife(): Life {
  const l = climbLife();
  l.flags = { ...l.flags, manual: 1, turns: 1 };
  l.ap = Math.max(l.ap, 2);
  return run(l, (c) => startEncounter(c, "hunt")).life;
}

/** ?life=god: the strong sample face to face with Thor, turn by turn, so the preview can show how a god meets you (0.28). */
function godLife(): Life {
  const l = climbLife();
  l.flags = { ...l.flags, manual: 1, turns: 1 };
  const w = world(l.world);
  const foe = {
    name: "Thor",
    rating: rating(l, w) * SCALE[w.id] * soulMult(l),
    tags: ["divine"],
    speed: 1.15,
    moves: ["sacred-precinct", "wrath-heaven", "smite", "sig-thor"],
    phase2: { note: "Thor stops holding back: thunder, strength and the protection of people, all of it, at once.", heal: 30, boost: 1.1 },
    phases: [{ note: "Thor falls, and rises again, wearing their true shape. This is the end, one way or the other.", heal: 40, boost: 1.08 }],
  };
  return startBattle(l, foe, { lethal: 0, universal: true, rounds: 10, title: "Thor, to the death" }).life;
}

/**
 * ?life=curse: the climb life after losing to two gods: Zeus's eagle (eleven of twelve years left) and Set's
 * scattering (five of fourteen pieces found), with Andvari's ring lived through earlier, so the Curses view has
 * something to show.
 */
/** A life that knows more moves than it has slots, for the 0.29 loadout editor. */
function movesLife(): Life {
  const l = climbLife();
  const learned = ["foreseen-hour", "weightless-touch", "folded-step", "heavy-hand"];
  const m = { eq: [], learned, xp: {}, ...(l.moves ?? {}) };
  return { ...l, moves: { ...m, learned: [...new Set([...(l.moves?.learned ?? []), ...learned])] } };
}

/**
 * ?life=order (since 0.30): the climb life at the second rank of the Crane School, with its art learned and merit
 * toward the third, and the Hoshimi's Star-reading Eyes woken to the first stage.
 */
function orderLife(): Life {
  const l = climbLife();
  l.order = { id: "crane-school", rank: 2, merit: 22, joined: l.birthYear + l.age - 3 };
  l.line = { id: "star-eyes", stage: 1, wins: 1 };
  const learned = ["order-crane-school", "line-star-eyes-1"];
  l.moves = { eq: l.moves?.eq ?? [], xp: l.moves?.xp ?? {}, ...(l.moves ?? {}), learned: [...new Set([...(l.moves?.learned ?? []), ...learned])] };
  return l;
}

/** ?life=tome (since 0.30): a girl of sixteen in the Tome Kingdom with her tome, old enough for the knight exam. */
function tomeLife(): Life {
  const r = autoplay(newLife({ world: "grimoire", seed: 20261225, year: 960, gender: "f", name: "Mira" }), 16, 5);
  const l = r.life.pending ? choose(r.life, r.life.pending.options[0].id).life : r.life;
  if (!l.traits.includes("tome")) l.traits.push("tome");
  delete l.flags.noEnergy;
  l.flags = { ...l.flags, tomePages: 2 };
  return l;
}

/**
 * ?life=wall (since 0.36): Mira of the Tome Kingdom at 24, a fire mage at the kingdom's wall (power 8): eight pages
 * written, fire open at Keen, and a few sessions of reading her tome aloud.
 */
function wallLife(): Life {
  const l = tomeLife();
  l.age = 24;
  l.affinity = ["Fire", ...l.affinity.filter((a) => a !== "Fire")];
  for (const k of ["body", "spirit", "control", "mind"] as const) l.stats[k] = Math.max(l.stats[k], 78);
  l.potential = Math.max(l.potential, 9);
  l.elem = { ...(l.elem ?? {}), fire: 130 };
  l.elemOpen = [...new Set([...(l.elemOpen ?? []), "fire" as const])];
  l.flags = { ...l.flags, tomePages: 8, "reg:grimoire-read:n": 4 };
  delete l.tomeBound;
  l.ap = Math.max(l.ap, 6);
  return l;
}

/** ?life=realm (since 0.37): the climb life grown up and good, two floors into Tenka's underworld, three worlds unmade in lives before. */
function realmLife(): Life {
  const l = climbLife();
  l.age = 24;
  for (const k of ["body", "spirit", "control", "mind"] as const) l.stats[k] = Math.max(l.stats[k], 80);
  l.potential = Math.max(l.potential, 9);
  l.karma = Math.max(l.karma ?? 0, 20);
  l.flags = { ...l.flags, "realm:tenka:under": 2, "ever:valleys": 1, "ever:sands": 1, "ever:grey": 1 };
  l.ap = Math.max(l.ap, 6);
  return l;
}

/**
 * ?life=cast: the sample life (Tenka, year 979) with Ryn Valcor of the cast already a friend, and Sora Tenmei,
 * the reigning champion, crossing your path right now. The legacy remembers a few of the cast met in other lives.
 */
function castLife(): Life {
  return run(sampleLife(), (c) => {
    const ryn = castMember("tenka-ryn")!;
    const age = c.l.birthYear + c.l.age - ryn.born;
    c.l.flags["met:tenka-ryn"] = 977;
    c.addPerson("friend", { name: ryn.name, gender: ryn.gender, age, note: ryn.note, nature: ryn.nature, cast: ryn.id, bond: 62, tier: castTier(ryn, age) });
    meetCast(c, castMember("tenka-tenmei")!);
  }).life;
}

/**
 * ?life=schools (since 0.39): the sample life (Tenka, year 979) in two schools: Falling Leaf Step at its third step,
 * and Mountain Fist at its second, at level 10 and ready for its trial. The soul remembers a few steps from other lives.
 */
function schoolsLife(): Life {
  return run(sampleLife(), (c) => {
    const y = c.l.birthYear + c.l.age;
    c.l.flags["school:tenka-falling-leaf"] = y - 9;
    c.l.flags["school:tenka-mountain-fist"] = y - 6;
    c.l.flags.schoolYear = y - 6;
    c.l.flags.schoolSteps = 3;
    c.l.abilities.push({ id: "sch-tenka-falling-leaf-3", lv: 6, xp: 14 }, { id: "sch-tenka-mountain-fist-2", lv: 10, xp: 0 });
    c.l.stats.body = Math.max(c.l.stats.body, 44);
  }).life;
}

function curseLife(): Life {
  const l = climbLife();
  return run(l, (c) => {
    layCurse(c, "eagle", "zeus", "You lost to Zeus, and lived.");
    layCurse(c, "scattered", "set", "You lost to Set, and lived.");
    const s = c.l.curses?.find((x) => x.id === "scattered");
    if (s) {
      s.n = 5;
      s.tries = 2;
      s.since = c.l.age - 3;
      s.left -= 3;
    }
    const e = c.l.curses?.find((x) => x.id === "eagle");
    if (e) {
      e.since = c.l.age - 1;
      e.left -= 1;
    }
    c.l.cursesEnded = [{ id: "ring", by: "loki", how: "lived", age: c.l.age - 4 }];
    c.l.abilities.push({ id: "cs-dwarf-nose", lv: 3, xp: 0 });
  }).life;
}

/** ?life=threads (since 0.32): the sample life two scenes in, Lan Shui met on the farm road years ago, her second scene waiting. */
function threadsLife(): Life {
  const at = (id: string) => THREADS.find((t) => t.id === id)!;
  // Since 0.34 her 17 years with scenes on are frozen too (sample-life.ts).
  let l = structuredClone(SAMPLE_THREADS_LIFE);
  for (const id of ["tenka:falling-star", "tenka:cast-lanshui-1"]) {
    l = run(l, (c) => fireThread(c, at(id))).life;
    l = choose(l, "0").life;
  }
  l.flags = { ...l.flags, "castYear:lanshui": l.birthYear + l.age - 4 };
  return run(l, (c) => fireThread(c, at("tenka:cast-lanshui-2"))).life;
}

/**
 * ?life=reckon (since 0.33): the climb life sworn to Iron Soul and Hunted, 58 years lived in a 17-year-old body
 * (a vessel taken at some point), two Greek gods slain and Odin yielded, so the Gods tab's Reckoning has wrath
 * to show, the sheet its seals and years lived, and the notes a history.
 */
function reckonLife(): Life {
  const l = climbLife();
  l.challenges = ["ironsoul", "hunted"];
  l.birth = "storm";
  l.lived = l.age + 41;
  l.flags = { ...l.flags, "slain:zeus": 1, "slain:hermes": 1, "yielded:odin": 1, streak: 7, bestStreak: 14 };
  l.favour = { ...(l.favour ?? {}), odin: 40 };
  l.reckon = {
    wrath: { greek: { heat: 2, quiet: 0, won: 1, lost: 1 } },
    struck: { won: 0, lost: 0, quiet: 0 },
    sensed: { won: 1, lost: 0, quiet: 0 },
    drawn: { won: 3, lost: 1, quiet: 0 },
  };
  l.tally = { "won:bandit": 9, "lost:bandit": 1, "won:beast": 6, "won:wrath": 1, "lost:wrath": 1, "won:sensed": 1, "won:challenger": 3, "lost:challenger": 1, close: 3, clean: 8, hpLost: 410 };
  l.hist = [10, 20, 30, 40].map((n, i) => ({
    lived: n,
    age: n,
    year: l.birthYear + n,
    power: 120 + i * i * 260,
    rank: ["D", "C", "B", "B"][i],
    money: 40 + i * 300,
    renown: i * 25,
    wins: i * 6,
    losses: i,
    skills: 4 + i * 2,
    moves: i * 2,
    people: 4 + i,
    team: Math.max(0, i - 1),
    health: 100 - i * 5,
    karma: i * 4,
  }));
  // The vessel was taken at 41 years lived: the body is younger than the life since.
  l.hist.push({ ...l.hist[3], lived: 50, age: 9, year: l.birthYear + 9 });
  return l;
}

/** ?life=rival: the sample life with a strong rival close enough to read (lives are long; this skips the waiting). */
function rivalLife(): Life {
  const l = sampleLife();
  return run(l, (c) => {
    const p = makeRival(c, "demo", rating(c.l, c.w));
    p.dist = 0;
  }).life;
}

/** ?life=grudge: the sample life killed with a grudge sworn, before the judge: it can linger. */
function grudgeLife(): Life {
  const l = sampleLife();
  l.flags = { ...l.flags, "vow:grudge": l.age };
  l.karma = -30;
  return run(l, (c) => c.die("killed by a masked stranger on the mountain road.")).life;
}

/** ?life=spirit: the same life, lingering as a Grudgebound. */
function spiritLife(): Life {
  return linger(grudgeLife())!.life;
}

/** Three lives that ended, as the engine buries them (kept fixed: playing them out takes seconds). */
function sampleGraves(): LifeGrave[] {
  const now = Math.floor(Date.now() / 1000);
  return [
    { name: "Rin Amagi", world: "valleys", worldName: "The Hidden Valleys", born: 905, died: 976, age: 71, cause: "old age, at last.", tier: 5, tierName: "Veteran Blade", rank: "Blade, Village shinobi", renown: 21, founded: [], generation: 1, at: now - 3 * DAY, universal: 560, rankName: "A", title: "Survivor", skills: ["Danger Sense", "Shadow Meld", "Quick Feet"], soulLives: 0 },
    { name: "Yoshiro Shiranui", world: "lantern", worldName: "The Lantern Era", born: 930, died: 959, age: 29, cause: "killed by a demon with three faces.", tier: 6, tierName: "Gold lantern", rank: "Gold lantern, The Lantern Order", renown: 34, founded: ["Kiln Breath, Form V: Thousand-Pot Firing"], generation: 1, at: now - 6 * DAY, universal: 312, rankName: "B", title: "Giant Slayer", skills: ["Iron Heart", "Second Wind"], soulLives: 1 },
    { name: "Marisol Ashgrove", world: "grimoire", worldName: "The Tome Kingdom", born: 980, died: 1052, age: 72, cause: "you died peacefully in your sleep.", tier: 4, tierName: "Knight", rank: "Veteran, Mercenary band", renown: 11, founded: [], generation: 2, at: now - 9 * DAY, universal: 300, rankName: "B", title: "", skills: ["Spell Eater", "Titan Grip"], soulLives: 0 },
  ];
}

/** The soul's legacy: the worlds its past lives opened, and what they earned. */
function sampleLegacy(): Legacy {
  return {
    v: 1,
    open: ["tenka", "valleys", "lantern", "grimoire"],
    points: 39,
    earned: 99,
    bought: { compass: 1, lineage: 1 },
    karma: 12,
    loops: 1,
    lives: 4,
    settled: [],
    verdicts: [
      { name: "Kenji Harrow", world: "tenka", verdict: "return", points: 25 },
      { name: "Marisol Ashgrove", world: "grimoire", verdict: "return", points: 21 },
      { name: "Yoshiro Shiranui", world: "lantern", verdict: "rise", points: 33 },
      { name: "Rin Amagi", world: "valleys", verdict: "rise", points: 20 },
    ],
  };
}

let saved: Life | null | undefined;
let graves: LifeGrave[] | undefined;
let legacy: Legacy | null | undefined;

const wanted = () => (typeof location !== "undefined" ? new URLSearchParams(location.search).get("life") : null);

export async function lifeLoad(): Promise<Life | null> {
  if (saved === undefined) {
    const w = wanted();
    saved = w === "new" ? null : w === "climb" ? climbLife() : w === "undying" ? undyingLife() : w === "lasthour" ? lastHourLife() : w === "becoming" ? becomingLife() : w === "sealspoils" ? sealSpoilsLife() : w === "spirit" ? spiritLife() : w === "grudge" ? grudgeLife() : w === "battle" ? battleLife() : w === "encounter" ? encounterLife() : w === "rival" ? rivalLife() : w === "spoils" ? spoilsLife() : w === "god" ? godLife() : w === "curse" ? curseLife() : w === "moves" ? movesLife() : w === "order" ? orderLife() : w === "tome" ? tomeLife() : w === "wall" ? wallLife() : w === "realm" ? realmLife() : w === "cast" ? castLife() : w === "schools" ? schoolsLife() : w === "threads" ? threadsLife() : w === "reckon" ? reckonLife() : sampleLife();
  }
  return saved ? structuredClone(saved) : null;
}
export async function lifeSave(life: Life): Promise<void> {
  if (!life || life.v !== 1 || !life.name.trim()) throw new Error("That save is missing parts.");
  saved = structuredClone(life);
}
export async function lifeAbandon(): Promise<void> {
  saved = null;
}
// Since 0.31, the shelf: `?life=shelf` starts with two lives set aside.
let shelfed: Map<number, { life: Life; kept: number }> | undefined;
const SHELF_MAX = 5;
function theShelf() {
  if (!shelfed) {
    shelfed = new Map();
    // ?life=reckon fills the shelf too, so the preview shows Iron Soul closing Swap in.
    if (wanted() === "shelf" || wanted() === "reckon") {
      const day = Math.floor(Date.now() / 1000);
      const valleys = settled(autoplay(newLife({ world: "valleys", seed: 31017, year: 1210, gender: "f", name: "Hana" }), 14));
      shelfed.set(1, { life: valleys, kept: day - 3 * 86400 });
      const grey = settled(autoplay(newLife({ world: "grey", seed: 31031, year: 980, gender: "m", name: "Ren" }), 9));
      shelfed.set(2, { life: grey, kept: day - 3600 });
    }
  }
  return shelfed;
}
function shelfList(): ShelfEntry[] {
  return [...theShelf().entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, { life: l, kept }]) => ({ n, name: l.name, family: l.family, world: l.world, age: l.age, alive: l.alive, generation: l.generation, kept }));
}
function freePlace(): number {
  for (let n = 1; n <= SHELF_MAX; n++) if (!theShelf().has(n)) return n;
  throw new Error(`The shelf is full (${SHELF_MAX} lives): remove one first.`);
}
export async function lifeShelf(): Promise<ShelfEntry[]> {
  return shelfList();
}
export async function lifeSetAside(): Promise<ShelfEntry[]> {
  const now = await lifeLoad();
  if (!now) throw new Error("There's no life being played to set aside.");
  theShelf().set(freePlace(), { life: now, kept: Math.floor(Date.now() / 1000) });
  saved = null;
  return shelfList();
}
export async function lifeTakeUp(n: number): Promise<Life> {
  const got = theShelf().get(n);
  if (!got) throw new Error("There's no life there on the shelf.");
  const now = await lifeLoad();
  if (now) theShelf().set(n, { life: now, kept: Math.floor(Date.now() / 1000) });
  else theShelf().delete(n);
  saved = structuredClone(got.life);
  return structuredClone(got.life);
}
export async function lifeShelfRemove(n: number): Promise<ShelfEntry[]> {
  theShelf().delete(n);
  return shelfList();
}
export async function lifeExport(_name: string): Promise<string | null> {
  throw new Error("The preview can't save files. In the app this copies the life to a .kakusei-life file you can bring in on another PC.");
}
/** As if a life file had been picked: a Tome Kingdom life of twelve years, set on the shelf. */
export async function lifeImport(): Promise<ShelfEntry[] | null> {
  // Left on its open question: a life file comes back exactly as it was saved, a question waiting included.
  const l = autoplay(newLife({ world: "grimoire", seed: 30034, year: 940, gender: "f", name: "Lys" }), 12).life;
  theShelf().set(freePlace(), { life: l, kept: Math.floor(Date.now() / 1000) });
  return shelfList();
}

export async function lifeGraveyard(): Promise<LifeGrave[]> {
  if (!graves) graves = wanted() === "new" ? [] : sampleGraves();
  return graves.map((g) => ({ ...g }));
}
export async function lifeBury(entry: GraveEntry): Promise<LifeGrave[]> {
  const g = await lifeGraveyard();
  graves = [{ ...entry, at: Math.floor(Date.now() / 1000) }, ...g].slice(0, 500);
  return graves.map((x) => ({ ...x }));
}
export async function lifeClearGraveyard(): Promise<void> {
  graves = [];
}
export async function lifeLegacyLoad(): Promise<Legacy | null> {
  if (legacy === undefined) legacy = wanted() === "new" ? null : wanted() === "threads" ? { ...sampleLegacy(), threads: ["valleys:kite-river", "capital:paper-crane", "tenka:jade-gate-thugs", "secret-den", "parent-story"] } : wanted() === "cast" ? { ...sampleLegacy(), castMet: ["tenka-nire", "valleys-ane", "capital-tsunekage", "suzume"] } : wanted() === "schools" ? { ...sampleLegacy(), found: [...(sampleLegacy().found ?? []), "sch-valleys-stonefall-1", "sch-valleys-stonefall-2", "sch-valleys-still-pond-1", "sch-lantern-moth-step-1"] } : sampleLegacy();
  return legacy ? structuredClone(legacy) : null;
}
export async function lifeLegacySave(g: Legacy): Promise<void> {
  if (!g || g.v !== 1 || !Array.isArray(g.open)) throw new Error("That legacy isn't right.");
  legacy = fixLegacy(structuredClone(g), WORLDS.map((w) => w.id));
}
export async function lifeLegacyClear(): Promise<void> {
  legacy = null;
}
