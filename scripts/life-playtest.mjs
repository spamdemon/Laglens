// node --import ./scripts/ts-resolve-hook.mjs scripts/life-playtest.mjs [souls] [seed]
//
// Kakusei Life, a goal-driven playthrough. Where the stability sweep plays at
// random, this plays to win: each soul aims for one road to the Undying and for
// the top of every world (beat all three champions' echoes of a world at the
// Crossroads, and climb the ascent to the gods), living one life in each of the
// ten worlds in turn. It prints a report: how every life ended (cause, age,
// people), which roads were walked to the end and when, which worlds were won,
// where a goal stopped moving (a dead end, with the reason the game gave), and
// mirror fights against an exact copy of yourself.
//
// It's a report, not a test: it changes nothing and fails on nothing but a crash.
import { writeFileSync } from "node:fs";
import { act, actions, afterBoon, afterTrial, ageUp, battleAuto, battleThrough, choose, judge, lifespan, linger, newLife, rating, reincarnate, run, takeSpoils, world } from "../src/life/engine.ts";
import { LEGENDS } from "../src/life/legends.ts";
import { spellsKnown } from "../src/life/spells.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { ALL_CHAMPIONS, SCALE, soulMult } from "../src/life/universe.ts";
import { BEINGS, GOD_POWER } from "../src/life/ascent.ts";
import { ROADS, onRoad, isUndying, ghost } from "../src/life/undying.ts";

const SOULS = Number(process.argv[2] ?? 10);
const SEED = Number(process.argv[3] ?? 2026);
const ONLY = process.argv[4]; // one road for every soul (blood, spirit, vessel, hidden, pact), to run the roads side by side
const ROAD_IDS = ROADS.map((r) => r.id);
const WORLD_IDS = WORLDS.map((w) => w.id);
const YEARS_CAP = Number(process.env.YEARS ?? 400); // a deathless life is stopped here and counted as still standing (YEARS=150 for a quicker run)
const STEPS_A_YEAR = 40;

/** The report's own dice: the same seed plays the same souls. */
function dice(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const uni = (l) => rating(l, world(l.world)) * SCALE[l.world] * soulMult(l);
const champ = new Map(ALL_CHAMPIONS().map((c) => [c.id, c]));
const being = new Map(BEINGS.map((b) => [b.id, b]));
// The training actions are train-body, train-energy (Spirit), train-control and study (Mind).
const statOf = (l, k) => l.stats[k === "energy" ? "spirit" : k];
const statLow = (l) => ["body", "energy", "control", "mind"].sort((a, b) => statOf(l, a) - statOf(l, b))[0];
const legend = new Map(LEGENDS.map((g) => [g.id, g]));

/** Fights by the action that started them (0.29): how many, how many won, the health lost on average. */
function tally(rep, memo, fights) {
  const key = memo.lastAct ?? "other";
  const t = (rep.byAct[key] ??= { n: 0, won: 0, hp: 0 });
  for (const f of fights) {
    t.n++;
    if (f.won) t.won++;
    t.hp += f.hpLost ?? 0;
  }
}

/** How much the bot wants an action, for a soul aiming at `road`. Below 0: never. */
function score(a, l, road, memo) {
  const id = a.id;
  const me = uni(l);
  const hp = l.stats.health;
  const target = ROADS.find((r) => r.id === road);
  if (/^(spirit:letgo|pact:break|road:days-break|road:days$|leave$)/.test(id)) return -1;
  // Since 0.28 a real fight is an encounter with a way in: go looking about once a year, when healthy.
  if (id === "trouble") return hp >= 75 && memo.trouble !== l.age ? 185 : -1;
  if (target?.acts.some((p) => id.startsWith(p))) return 300;
  if (id === "rest") return hp < 55 ? 250 : -1;
  if (id.startsWith("cross:echo:")) {
    const ch = champ.get(id.slice(11));
    if (!ch || l.flags[`echo:${ch.id}`]) return -1;
    return hp >= 70 && me >= ch.power * 1.05 ? 260 : -1;
  }
  if (id.startsWith("ascent:")) {
    const b = being.get(id.slice(7));
    if (!b || l.flags[`beat:${b.id}`]) return -1;
    const want = road === "pact" && b.kind === "demon" ? 0.95 : 1.1;
    return hp >= 75 && me >= b.power * want ? 240 : -1;
  }
  // Since 0.27 a god is always at least your match, with three lives: go in only well past the gate.
  if (id.startsWith("god:slay:") || id.startsWith("god:yield:")) return hp >= 90 && me >= GOD_POWER * 1.4 ? 230 : -1;
  if (id.startsWith("reach:enter:")) return 235;
  if (id.startsWith("legend:face:")) {
    const g = legend.get(id.slice(12));
    return g && hp >= 90 && me >= g.power * 1.1 ? 225 : -1;
  }
  if (id.startsWith("legend:learn:")) return 200;
  if (id === "mission:trial") return hp >= 80 ? 215 : -1;
  // A curse (0.29): try to break it once a year, when healthy enough for a trial.
  if (id.startsWith("curse:break:")) return hp >= 70 ? 205 : -1;
  if (id.startsWith("mission:")) return hp >= 70 ? 192 : -1;
  // Since 0.30: a town's own doing, an order to join and serve, the Tome Kingdom's knight exam.
  if (id === "order-leave") return -1;
  if (id === "knight-exam") return hp >= 60 ? 248 : -1;
  if (id === "order-serve") return 244;
  if (id === "order-head") return hp >= 85 ? 238 : -1;
  if (id.startsWith("order-join:")) return 246;
  if (id.startsWith("town:")) return 186;
  if (id.startsWith("spot:hunt:")) return hp >= 75 ? 100 : -1;
  if (id.startsWith("spot:explore:")) return hp >= 65 ? 95 : -1;
  if (id.startsWith("wall:")) return 40;
  if (id.startsWith("form:")) return 220;
  if (id === "promote") return 210;
  if (id.startsWith("art:")) return 200;
  if (id.startsWith("read:")) return 190;
  if (id.startsWith("seal:") && road === "hidden") return 280;
  if (id.startsWith("seal:") && road === "vessel") return 270;
  if (id.startsWith("tech:") || id.startsWith("will:") || id === "presence") return 180;
  if (id.startsWith("ab:")) return 175;
  if (id.startsWith("rival:")) {
    const p = l.people.find((x) => x.id === id.slice(6));
    return p && rating(l, world(l.world)) > (p.power ?? 1e9) * 1.15 && hp >= 80 ? 170 : -1;
  }
  if (id === "t-tournament") return hp >= 80 ? 120 : -1;
  if (id.startsWith("travel:") && memo.goTo && a.label.includes(memo.goTo)) return 285;
  if (id.startsWith("travel:")) {
    const here = memo.library;
    return !here && l.age >= 11 && memo.libraryAt?.includes(id.slice(7)) ? 160 : -1;
  }
  if (id === "search") return memo.searched === l.age ? -1 : 150;
  // The stats the roads' gates ask for (forms: Body 60, Mind 60; seal arts: Control 30, then Mind 60).
  const need = { body: road === "blood" ? 65 : 45, control: road === "hidden" || road === "vessel" ? 65 : 35, mind: 62, energy: 40 };
  const short = Object.entries(need).filter(([k, v]) => (l.stats[k === "energy" ? "spirit" : k] ?? 0) < v);
  if (short.some(([k]) => id === `train-${k}`) || (id === "study" && short.some(([k]) => k === "mind"))) return 255;
  if (id === `train-${statLow(l)}` || (id === "study" && statLow(l) === "mind")) return 140;
  if (id.startsWith("train-")) return 110;
  if (id.startsWith("skill:")) return 115;
  if (id.startsWith("elem:")) return 90;
  if (id.startsWith("ambition:")) return l.ambition ? -1 : id === "ambition:beyond" ? 100 : -1;
  if (id.startsWith("buy:")) return 60;
  if (id === "work") return l.money < 200 ? 80 : 20;
  if (id.startsWith("job:take:")) return l.job ? -1 : 50;
  if (/^person:.*:train$/.test(id)) return 70;
  if (/^person:.*:time$/.test(id)) return 30;
  if (id === "spar") return 25;
  return 0;
}

/**
 * How the bot goes into an encounter (0.28), like a careful player: talks when
 * talk is likely, slips in unseen when that's likely, walks away from a deadly
 * fight far above it, makes it a formal duel when it can, and otherwise fights.
 */
function encounterWay(l, rep) {
  const p = l.pending;
  const ids = p.options.map((o) => o.id);
  const foe = JSON.parse(p.data.foe);
  const ratio = (foe.rating ?? 0) / Math.max(1, rating(l, world(l.world)));
  let way;
  if (ids.includes("apologize") && p.data.talk >= 40) way = "apologize";
  else if (ids.includes("talk") && p.data.talk >= 60) way = "talk";
  else if (ratio > 1.6 && ids.includes("leave") && p.data.enc !== "dawn") way = "leave";
  else if (ratio > 1.6 && ids.includes("pay")) way = "pay";
  else if (ids.includes("sneak") && p.data.sneak >= 55) way = "sneak";
  else if (ids.includes("formal")) way = "formal";
  else way = ["fight", "cutoff", "scout", "bait"].find((x) => ids.includes(x)) ?? ids[0];
  rep.ways[way] = (rep.ways[way] ?? 0) + 1;
  rep.encs[p.data.enc] = (rep.encs[p.data.enc] ?? 0) + 1;
  return way;
}

/** What the bot does with someone it beat (0.28): it takes what it can, and otherwise depends on who they were. */
function spoilsPick(l, sp, road, rep) {
  let pick;
  if (road === "pact" && sp.devour) pick = "devour";
  else if (sp.absorb && sp.skills[0] && !(l.flags.settle > l.age)) pick = `skill:${sp.skills[0]}`;
  else if (sp.moves[0] && l.age % 2 === 0) pick = `move:${sp.moves[0]}`;
  else if (sp.devour && (l.flags.hunger ?? 0) < 45) pick = "devour";
  else if (!sp.animal && ["cruel", "zealous"].includes(sp.nature)) pick = "finish";
  else if (!sp.animal && l.age % 3 === 0) pick = "ask";
  else if (["kind", "honourable", "calm"].includes(sp.nature) || sp.animal) pick = "spare";
  else pick = l.age % 2 ? "bind" : "spare";
  const kind = pick.split(":")[0];
  rep.spoilsPicks[kind] = (rep.spoilsPicks[kind] ?? 0) + 1;
  return pick;
}

/** The answer the bot gives to a question, for a soul aiming at `road`. */
function answer(l, road) {
  const opts = l.pending.options;
  // A mission's way in (0.29): the best odds.
  if (l.pending.event === "mission-lead") {
    const odds = (o) => Number(/about (\d+)%/.exec(o.label ?? "")?.[1] ?? 0);
    return [...opts].sort((a, b) => odds(b) - odds(a))[0].id;
  }
  const want = (o) => {
    const t = `${o.id} ${o.label ?? ""}`.toLowerCase();
    if (road === "pact" && /pact|accept|take/.test(t)) return 5;
    if (/seal it|seal$/.test(t)) return 4;
    if (/accept|learn|teach|train|fight|face|yes|join|take|keep|agree|stay/.test(t)) return 3;
    if (/refuse|decline|flee|run|no\b|let it out|free/.test(t)) return 0;
    return 1;
  };
  return [...opts].sort((a, b) => want(b) - want(a))[0].id;
}

/** Where each road has got to: the index of its first step not yet done. */
const roadStep = (l, road) => {
  const r = ROADS.find((x) => x.id === road);
  const i = r.steps.findIndex((s) => !s.done(l));
  return i < 0 ? r.steps.length : i;
};

function playLife(start, road, rep) {
  let l = start;
  // Real fights turn by turn, as the app plays them since 0.27 (the bot picks moves the way Auto does).
  if (!process.env.AUTO_FIGHTS) l = { ...l, flags: { ...l.flags, manual: 1 } };
  const memo = {};
  let lastStep = roadStep(l, road);
  let stuckSince = l.age;
  const life = { world: l.world, race: l.race, road, born: l.age, fights: 0, won: 0, deadEnd: null, roadDoneAt: null, echoes: 0, ascent: 0 };
  for (let y = 0; y < YEARS_CAP && l.alive; y++) {
    if (process.env.PROGRESS) console.error(`y${y} age ${l.age} ${l.world} pending ${l.pending?.event ?? "-"} battle ${!!l.battle} spoils ${!!l.spoils} t ${Math.round(performance.now() / 1000)}s`);
    const placeLib = (p) => p.services?.includes("library");
    memo.library = false;
    for (let step = 0; step < STEPS_A_YEAR && l.alive; step++) {
      // A turn-based fight under way: the bot plays it with the same moves the Auto button picks.
      if (l.battle) {
        const r = battleAuto(l);
        tally(rep, memo, r.fights);
        life.fights += r.fights.length;
        life.won += r.fights.filter((f) => f.won).length;
        life.turns = (life.turns ?? 0) + r.fights.reduce((n, f) => n + (f.turns ?? 0), 0);
        if (r.life === l) break;
        l = r.life;
        continue;
      }
      if (l.spoils) {
        const sp = l.spoils;
        const pick = spoilsPick(l, sp, road, rep);
        life.spoils = (life.spoils ?? 0) + 1;
        const r = takeSpoils(l, pick);
        // A bind the game won't take (no room) falls back to sparing.
        l = r.life.spoils ? takeSpoils(r.life, "spare").life : r.life;
        continue;
      }
      if (l.pending) {
        const r = choose(l, l.pending.event === "encounter" ? encounterWay(l, rep) : answer(l, road));
        tally(rep, memo, r.fights);
        life.fights += r.fights.length;
        life.won += r.fights.filter((f) => f.won).length;
        l = r.life;
        continue;
      }
      const all = actions(l);
      const can = all.filter((a) => a.can === true);
      const target = ROADS.find((x) => x.id === road);
      const where = all.find((a) => target.acts.some((p) => a.id.startsWith(p)) && typeof a.can === "string" && /^Only in (.+): travel there/.test(a.can));
      memo.goTo = where ? where.can.match(/^Only in (.+): travel there/)[1] : undefined;
      if (!can.length) break;
      let best = null;
      let bestScore = 0;
      for (const a of can) {
        const s = score(a, l, road, memo);
        if (s > bestScore) [best, bestScore] = [a, s];
      }
      if (!best) break;
      if (best.id === "search") memo.searched = l.age;
      if (best.id === "trouble") memo.trouble = l.age;
      memo.lastAct = best.id.split(":").slice(0, best.id.startsWith("spot:") || best.id.startsWith("cross:") ? 2 : 1).join(":");
      const godFight = /^god:(slay|yield):/.test(best.id);
      const godsBefore = godFight ? Object.keys(l.flags).filter((k) => /^(slain|yielded):/.test(k)).length : 0;
      // Since 0.30: the first time a life is ready for its order's seat, 100 duels on copies of it first.
      if (best.id === "order-head" && !memo.headTrials) rep.heads.push((memo.headTrials = { world: l.world, age: l.age, ...headTrials(l) }));
      let r = act(l, best.id);
      // A god's fight is turn by turn: play it out here, so the count says how it ended (0.28: gods are 0.9-1.2x you).
      if (godFight) {
        for (let guard = 0; r.life.battle && r.life.alive && guard < 20; guard++) {
          const b = battleAuto(r.life);
          if (b.life === r.life) break;
          r = { ...b, fights: [...r.fights, ...b.fights] };
        }
        rep.gods.tried++;
        if (Object.keys(r.life.flags).filter((k) => /^(slain|yielded):/.test(k)).length > godsBefore) rep.gods.won++;
      }
      tally(rep, memo, r.fights);
      life.fights += r.fights.length;
      life.won += r.fights.filter((f) => f.won).length;
      if (r.life === l) break;
      l = r.life;
    }
    if (!l.alive) break;
    if (l.pending) continue;
    const s = roadStep(l, road);
    if (s !== lastStep) {
      lastStep = s;
      stuckSince = l.age;
    }
    if (onRoad(l, road) && life.roadDoneAt === null) life.roadDoneAt = l.age;
    if (!onRoad(l, road) && l.age - stuckSince >= 60 && !life.deadEnd) {
      const r = ROADS.find((x) => x.id === road);
      const related = road === "blood" ? ["form:"] : road === "pact" ? ["pact:", "ascent:"] : road === "vessel" ? ["vessel:", "seal:"] : r.acts;
      const why = actions(l).filter((a) => related.some((p) => a.id.startsWith(p)) && a.can !== true).map((a) => `${a.id}: ${a.can}`);
      if (road === "blood" && !why.length) why.push(`no form offered (${l.world}/${l.race}, forms ${l.abilities.filter((a) => a.id.startsWith("f-")).map((a) => a.id).join(",") || "none"})`);
      life.deadEnd = { step: r.steps[s]?.label, at: l.age, why: why.slice(0, 4) };
    }
    if (!life.prime && l.age >= 40) life.prime = structuredClone(l);
    if (process.env.TRACE && l.age % 5 === 0) console.error(`${l.world}/${l.race} age ${l.age}: body ${l.stats.body} spirit ${l.stats.spirit} control ${l.stats.control} mind ${l.stats.mind} charm ${l.stats.charm} health ${l.stats.health} wins ${l.wins} tier ${l.best?.tier} uni ${Math.round(uni(l))} forms ${l.abilities.filter((a) => /^f3?-/.test(a.id)).map((a) => a.id).join(",")} ap ${l.ap} trains ${actions(l).filter((a) => /^train-/.test(a.id)).map((a) => `${a.id}=${a.can === true ? "ok" : a.can}`).join(" ")}`);
    // The year's own fights (events, rivals, a world's scenarios) count too.
    const aged = ageUp(l);
    life.fights += aged.fights.length;
    life.won += aged.fights.filter((f) => f.won).length;
    l = aged.life;
  }
  life.died = !l.alive;
  life.age = l.age;
  life.cause = l.alive ? (isUndying(l) ? "still standing (deathless)" : "still standing") : l.cause ?? "?";
  life.undying = ROAD_IDS.filter((r) => onRoad(l, r));
  life.echoes = ALL_CHAMPIONS().filter((c) => l.flags[`echo:${c.id}`]).map((c) => c.id);
  life.ascent = BEINGS.filter((b) => l.flags[`beat:${b.id}`]).length;
  life.gods = Object.keys(l.flags).filter((k) => /^(slain|yielded):/.test(k)).length;
  life.best = Math.round(l.best?.universal ?? 0);
  life.tier = l.best?.tier ?? 0;
  life.lifeLost = -Math.min(0, l.flags.lifespan ?? 0);
  life.span = lifespan(l, world(l.world));
  life.costly = l.abilities.filter((a) => /time-reader|star-furnace|stilled-moment/.test(a.id)).map((a) => a.id);
  life.moves = l.moves?.learned.length ?? 0;
  life.awake = Object.values(l.moves?.xp ?? {}).filter((x) => x >= 150).length;
  life.office = Math.max(0, ...Object.values(l.office ?? {}).map((r) => r.rank));
  life.legends = LEGENDS.filter((g) => l.flags[`legend:${g.id}`]).length;
  life.realms = l.far?.realms.length ?? 0;
  life.feast = l.flags.feast ?? 1;
  life.forged = l.flags.forged ?? 0;
  life.wins = l.wins ?? 0;
  life.losses = l.losses ?? 0;
  life.curses = (l.curses ?? []).map((x) => x.id);
  life.cursesEnded = (l.cursesEnded ?? []).map((x) => `${x.id}:${x.how}`);
  life.chains = Object.values(l.office ?? {}).reduce((n, r) => n + (r.chains ?? 0), 0);
  life.order = l.order ? `${l.order.id}:${l.order.rank}` : undefined;
  life.line = l.line ? `${l.line.id}:${l.line.stage}` : undefined;
  life.pages = l.flags.tomePages ?? 0;
  life.lostTo = (l.lostTo ?? []).map((x) => `${x.foe} at ${x.age}`);
  // DUMP_DIR=<folder> keeps each life's last state as JSON, to probe fights and balance afterwards.
  if (process.env.DUMP_DIR) writeFileSync(`${process.env.DUMP_DIR}/${l.world}-${l.age}.json`, JSON.stringify(l));
  return { life, l };
}

/** A life that lingers as a spirit plays on, for the Spirit road. */
function afterDeath(l, road, rep, r) {
  if (road === "spirit") {
    const g = linger(l);
    if (g) {
      const { life } = playLife(g.life, road, rep);
      life.ghost = true;
      rep.lives.push(life);
    } else rep.notes.push(`${l.world}: could not linger (${l.cause})`);
  }
  let j = judge(l, 0);
  if (j.after?.trial) j = afterTrial(j, "endure");
  if (j.after?.boons?.length) j = afterBoon(j, j.after.boons[0]);
  return j;
}

function mirror(l, n = 200) {
  // An exact copy: the same power on this world's scale, the same skills and the same people.
  let won = 0;
  let died = 0;
  const firsts = { you: 0, them: 0 };
  for (let i = 0; i < n; i++) {
    // Since 0.27 fought turn by turn: the mirror carries your moves, speed and skills' edge.
    const me = structuredClone(l);
    me.rng = (me.rng + i * 7919) >>> 0;
    // Your spells too: before 0.28 only you cast before the first turn, which the count below took for moving first.
    const foe = { name: "your mirror", rating: rating(me, world(me.world)), kind: "mirror", world: me.world, abilities: me.abilities.map((a) => a.id), spells: spellsKnown(me).map((x) => x.id), tags: [] };
    const res = battleThrough(me, foe, { lethal: 0, title: "Mirror" });
    const f = res.fights[0];
    if (f?.won) won++;
    if (!res.life.alive) died++;
    // The first move of the first turn, not the casting before it.
    const first = f?.rounds?.find((x) => /^(You use |Your mirror uses )/.test(x));
    if (first?.startsWith("Your mirror")) firsts.them++;
    else firsts.you++;
  }
  return { won, n, died, firsts };
}

/** The head of your order, 100 times over on copies of you, each played out turn by turn (since 0.30). */
function headTrials(l, n = 100) {
  let won = 0;
  let hp = 0;
  for (let i = 0; i < n; i++) {
    const me = structuredClone(l);
    me.rng = (me.rng + i * 7919) >>> 0;
    let r = act(me, "order-head");
    for (let guard = 0; r.life.battle && r.life.alive && guard < 20; guard++) {
      const b = battleAuto(r.life);
      if (b.life === r.life) break;
      r = { ...b, fights: [...r.fights, ...b.fights] };
    }
    if (r.life.order?.rank === 4) won++;
    hp += Math.max(0, me.stats.health - r.life.stats.health);
  }
  return { won, n, hp: Math.round(hp / n) };
}

const rep = { lives: [], bugs: [], notes: [], mirrors: [], heads: [], ways: {}, encs: {}, spoilsPicks: {}, gods: { tried: 0, won: 0 }, byAct: {} };
const r = dice(SEED);
for (let s = 0; s < SOULS; s++) {
  const road = ONLY ?? ROAD_IDS[s % ROAD_IDS.length];
  const order = WORLD_IDS.map((_, i) => WORLD_IDS[(i + s) % WORLD_IDS.length]); // each soul starts in a different world
  let l = newLife({ world: order[0], seed: Math.floor(r() * 1e9), year: Math.floor(r() * 900), gender: r() < 0.5 ? "f" : "m", name: `Soul${s + 1}` }).life;
  for (let w = 0; w < WORLD_IDS.length; w++) {
    let out;
    try {
      out = playLife(l, road, rep);
    } catch (e) {
      rep.bugs.push(`crash: soul ${s + 1} in ${l.world} at ${l.age}: ${e.stack?.split("\n").slice(0, 3).join(" | ")}`);
      break;
    }
    out.life.soul = s + 1;
    rep.lives.push(out.life);
    const prime = out.life.prime ?? (out.l.alive ? out.l : null);
    delete out.life.prime;
    if (prime && rep.mirrors.length < 6) rep.mirrors.push({ soul: s + 1, world: prime.world, age: prime.age, ...mirror(prime) });
    const dead = out.l.alive ? run(out.l, (c) => c.die("the playtest's end")).life : out.l;
    const judged = afterDeath(dead, road, rep, r);
    if (w + 1 < WORLD_IDS.length) l = reincarnate(judged, order[w + 1], Math.floor(r() * 1e9)).life;
  }
}

// ------------------------------------------------------------------ the report
const OLD = /peacefully|old age|heart stopped/i;
const by = (xs, f) => xs.reduce((m, x) => ((m[f(x)] ??= []).push(x), m), {});
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "-");
console.log(`# Kakusei Life playthrough: ${SOULS} souls, ${rep.lives.length} lives, seed ${SEED}\n`);
console.log("## Roads to the Undying (each soul aims for one)");
for (const road of ROAD_IDS) {
  const ls = rep.lives.filter((x) => x.road === road && !x.ghost);
  const done = ls.filter((x) => x.undying.includes(road));
  const ages = done.map((x) => x.roadDoneAt).filter((x) => x !== null);
  console.log(`- ${road}: ${done.length}/${ls.length} lives (${pct(done.length, ls.length)})${ages.length ? `, at ages ${Math.min(...ages)}–${Math.max(...ages)}` : ""}`);
}
console.log("\n## How lives ended");
const causes = by(rep.lives.filter((x) => x.died), (x) => x.cause.replace(/\d+/g, "N"));
for (const [c, xs] of Object.entries(causes).sort((a, b) => b[1].length - a[1].length).slice(0, 25)) {
  const ages = xs.map((x) => x.age);
  console.log(`- ${xs.length}× ${c} (ages ${Math.min(...ages)}–${Math.max(...ages)}, avg ${Math.round(ages.reduce((a, b) => a + b, 0) / ages.length)})`);
}
console.log(`- still standing at the cap: ${rep.lives.filter((x) => !x.died).length}`);
console.log("\n## Age at death by people (natural deaths and all deaths)");
for (const [race, xs] of Object.entries(by(rep.lives.filter((x) => x.died && !x.ghost), (x) => `${x.world}/${x.race}`)).sort()) {
  const old = xs.filter((x) => OLD.test(x.cause));
  const avg = (ys) => (ys.length ? Math.round(ys.reduce((a, b) => a + b.age, 0) / ys.length) : "-");
  console.log(`- ${race}: ${xs.length} lives, avg ${avg(xs)}; of old age ${old.length}, avg ${avg(old)}`);
}
console.log("\n## King of every world (all three champions' echoes beaten)");
for (const w of WORLD_IDS) {
  const ls = rep.lives.filter((x) => x.world === w && !x.ghost);
  const king = ls.filter((x) => ALL_CHAMPIONS().filter((c) => c.id.startsWith(`${w}-`)).every((c) => x.echoes.includes(c.id)));
  const best = Math.max(0, ...ls.map((x) => x.best));
  const tier = Math.max(0, ...ls.map((x) => x.tier));
  console.log(`- ${w}: ${king.length}/${ls.length} lives; best universal ${best.toLocaleString()}, best tier ${tier}; echoes beaten (any world) up to ${Math.max(0, ...ls.map((x) => x.echoes.length))}`);
}
const allEcho = rep.lives.filter((x) => x.echoes.length === ALL_CHAMPIONS().length);
console.log(`- every echo in one life: ${allEcho.length} lives`);
console.log(`- the ascent: most beings beaten in a life ${Math.max(0, ...rep.lives.map((x) => x.ascent))} of ${BEINGS.length}; gods slain or yielded, most in a life ${Math.max(0, ...rep.lives.map((x) => x.gods))}`);
console.log("\n## Fights");
const f = rep.lives.reduce((a, x) => [a[0] + x.fights, a[1] + x.won], [0, 0]);
const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
console.log(`- encounters met: ${top(rep.encs)}`);
console.log(`- ways in chosen: ${top(rep.ways)}`);
console.log(`- what was done with the beaten: ${top(rep.spoilsPicks)}`);
console.log(`- god fights: ${rep.gods.won} won of ${rep.gods.tried} (${pct(rep.gods.won, rep.gods.tried)})`);
console.log(`- ${f[0]} fights, ${f[1]} won (${pct(f[1], f[0])}); ${rep.lives.reduce((n, x) => n + (x.turns ?? 0), 0)} turns fought turn by turn; spoils taken ${rep.lives.reduce((n, x) => n + (x.spoils ?? 0), 0)}`);
console.log("\n## Moves, missions and the Far Reaches (since 0.27)");
console.log(`- moves learned, most in a life ${Math.max(0, ...rep.lives.map((x) => x.moves ?? 0))}; awakened moves, most ${Math.max(0, ...rep.lives.map((x) => x.awake ?? 0))}`);
console.log(`- mission office rank, best ${["F", "E", "D", "C", "B", "A", "S"][Math.max(0, ...rep.lives.map((x) => x.office ?? 0))]}; lives that reached rank C or better ${rep.lives.filter((x) => (x.office ?? 0) >= 3).length}`);
console.log("\n## Curses, losses and leads (since 0.29)");
const allLives = rep.lives;
const won = allLives.reduce((n, x) => n + (x.wins ?? 0), 0);
const lost = allLives.reduce((n, x) => n + (x.losses ?? 0), 0);
console.log(`- fights won ${won}, lost ${lost} (${won + lost ? Math.round((lost / (won + lost)) * 1000) / 10 : 0}% lost)`);
console.log(`- curses carried at the end: ${allLives.flatMap((x) => x.curses ?? []).join(", ") || "none"}; ended: ${allLives.flatMap((x) => x.cursesEnded ?? []).join(", ") || "none"}`);
console.log(`- mission leads seen to the end: ${allLives.reduce((n, x) => n + (x.chains ?? 0), 0)}`);
console.log("\n## Worlds of their own (since 0.30)");
console.log(`- orders at the end of a life: ${allLives.map((x) => x.order).filter(Boolean).join(", ") || "none"}`);
console.log(`- bloodlines: ${allLives.map((x) => x.line).filter(Boolean).join(", ") || "none born to one"}`);
console.log(`- tome pages written: ${allLives.map((x) => x.pages).filter(Boolean).join(", ") || "none"}`);
console.log(`- the head's seat, 100 duels on copies the first time a life was ready: ${rep.heads.map((h) => `${h.world} at ${h.age} won ${h.won}/${h.n} (hp −${h.hp})`).join("; ") || "no life was ready"}`);
console.log(`- fights by what started them: ${Object.entries(rep.byAct).sort((a, b) => b[1].n - a[1].n).map(([k, t]) => `${k} ${t.won}/${t.n} (hp −${Math.round(t.hp / Math.max(1, t.n))})`).join(", ")}`);
console.log(`- last beaten by: ${allLives.flatMap((x) => (x.lostTo ?? []).slice(-1)).join("; ") || "nobody"}`);
console.log(`- far realms reached, most ${Math.max(0, ...rep.lives.map((x) => x.realms ?? 0))} of 6; Legends beaten, most ${Math.max(0, ...rep.lives.map((x) => x.legends ?? 0))}`);
console.log(`- battle growth: forged up to ${Math.max(0, ...rep.lives.map((x) => x.forged ?? 0))}, feast up to ×${Math.max(1, ...rep.lives.map((x) => x.feast ?? 1)).toFixed(2)}`);
console.log("\n## Mirror fights (an exact copy of you, same power and skills)");
for (const m of rep.mirrors) console.log(`- soul ${m.soul} in ${m.world} at ${m.age}: won ${m.won}/${m.n} (${pct(m.won, m.n)}); you moved first in ${m.firsts.you}, they did in ${m.firsts.them}; died ${m.died}`);
console.log("\n## Dead ends (a road step that didn't move for 60 years)");
const ends = by(rep.lives.filter((x) => x.deadEnd), (x) => `${x.road}: ${x.deadEnd.step}`);
for (const [k, xs] of Object.entries(ends)) console.log(`- ${xs.length}× ${k}\n    ${[...new Set(xs.flatMap((x) => x.deadEnd.why))].slice(0, 5).join("\n    ") || "(no road action offered at all)"}`);
if (!Object.keys(ends).length) console.log("- none");
console.log("\n## Every life");
for (const x of rep.lives) console.log(`- soul ${x.soul ?? "?"}${x.ghost ? " (spirit)" : ""} ${x.world}/${x.race}: ${x.died ? `died at ${x.age}` : `standing at ${x.age}`}, ${x.cause}; tier ${x.tier}, best ${x.best.toLocaleString()}; roads ${x.undying.join(",") || "-"}${x.roadDoneAt !== null ? ` (at ${x.roadDoneAt})` : ""}; echoes ${x.echoes.length}, ascent ${x.ascent}, gods ${x.gods}; lifespan ${x.span}${x.lifeLost ? `, ${x.lifeLost.toFixed(1)} years lost${x.costly.length ? ` (${x.costly.join(", ")})` : ""}` : ""}; fights ${x.won}/${x.fights}`);
console.log("\n## Crashes and notes");
for (const b of [...new Set(rep.bugs)]) console.log(`- ${b}`);
for (const n of [...new Set(rep.notes)].slice(0, 20)) console.log(`- ${n}`);
if (!rep.bugs.length && !rep.notes.length) console.log("- none");
