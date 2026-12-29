// node --import ./scripts/ts-resolve-hook.mjs scripts/life-goals.mjs [lives] [seed]
//
// Kakusei Life 0.40: ten goal bots, one for each world, each playing for one goal of the end game the way a player
// who wants it would: a secret art from two schools in the Hidden Valleys, ruling the Pale Shore's underworld, the
// top seat of a Sand Kingdoms order, the three champions of Tenka, the Blood road in Grey City, past the Lantern
// Era's wall, the head of the Cursed Capital's becoming, rank S in the Hunter's Wilds, the Tome Kingdom's Last Page
// and the god outside Hero City. Each bot lives up to `lives` lives in its world (a new one when it dies) and
// reports whether and when it got there, how far it got if not, what stopped it (the reasons the game gave for the
// goal's own actions), how it died, and how the years felt: questions a year, points left unspent, years with
// nothing to do for the goal.
//
// It's a report, not a test: scripts/life-v40.test.mjs runs a short version and holds the game to it.
import { act, actions, ageUp, battleAuto, choose, newLife, rating, takeSpoils, world } from "../src/life/engine.ts";
import { ALL_CHAMPIONS, championWorld } from "../src/life/universe.ts";
import { ROADS, onRoad } from "../src/life/undying.ts";
import { floorsOf, outerBeaten } from "../src/life/realms.ts";
import { pastWall } from "../src/life/walls.ts";
import { HEAD } from "../src/life/becomings.ts";
import { MISSION_RANKS } from "../src/life/missions.ts";
import { tomePagesOf } from "../src/life/tomes.ts";
import { activeSchools, heldStep } from "../src/life/schools-play.ts";
import { secretFor, STEPS } from "../src/life/schools.ts";

const champsOf = (w) => ALL_CHAMPIONS().filter((c) => championWorld(c.id) === w);
const stat = (l, k) => l.stats[k] ?? 0;

/**
 * The ten goals. Each: its world, what it is, when it's done, how far along it is (a number and a line), the action
 * ids that belong to it (to say what stopped it), and how much the bot wants an action for it (undefined: no view).
 */
export const GOALS = [
  {
    id: "secret-art",
    world: "valleys",
    name: "A secret art from two schools",
    done: (l) => l.abilities.some((a) => a.id.startsWith("secret-")),
    // Steps held across the two schools of a pair, out of ten.
    progress: (l) => {
      const mine = activeSchools(l).filter((s) => s.world === "valleys");
      let best = 0;
      for (const s of mine) {
        const p = mine.find((x) => x.id === secretFor(s).partner.id);
        best = Math.max(best, (heldStep(l, s) ?? -1) + 1 + (p ? (heldStep(l, p) ?? -1) + 1 : 0));
      }
      return { n: best, of: STEPS * 2, line: `${best} of ${STEPS * 2} steps across a pair` };
    },
    related: ["school:", "fuse:"],
    want: (a, l) => {
      const id = a.id;
      if (id.startsWith("fuse:") && /secret|into/i.test(a.blurb)) return 320;
      if (id.startsWith("school:rise:")) return l.stats.health >= 70 ? 300 : -1;
      if (id.startsWith("school:train:")) return 280;
      if (id.startsWith("school:join:")) {
        const mine = activeSchools(l);
        const sid = id.slice(12);
        // The first school: any. After that: the partner of one you're in.
        if (!mine.length) return 290;
        return mine.some((s) => secretFor(s).partner.id === sid) ? 295 : -1;
      }
      return undefined;
    },
  },
  {
    id: "rule-below",
    world: "shore",
    name: "Rule the underworld (three floors)",
    done: (l) => floorsOf(l, "shore", "under") >= 3,
    progress: (l) => ({ n: floorsOf(l, "shore", "under"), of: 3, line: `${floorsOf(l, "shore", "under")} of 3 floors` }),
    related: ["realm:under"],
    want: (a, l) => (a.id === "realm:under" ? (l.stats.health >= 85 ? 310 : -1) : undefined),
  },
  {
    id: "order-head",
    world: "sands",
    name: "The top seat of an order",
    done: (l) => (l.order?.rank ?? -1) >= 4,
    progress: (l) => ({ n: l.order ? l.order.rank + 1 : 0, of: 5, line: l.order ? `rank ${l.order.rank + 1} of 5 in ${l.order.id}` : "in no order" }),
    related: ["order-"],
    want: (a, l) => {
      if (a.id === "order-leave") return -1;
      if (a.id === "order-head") return l.stats.health >= 85 ? 310 : -1;
      if (a.id === "order-serve") return 290;
      if (a.id.startsWith("order-join:")) return l.order ? -1 : 300;
      return undefined;
    },
  },
  {
    id: "champions",
    world: "tenka",
    name: "Beat Tenka's three champions",
    done: (l) => champsOf("tenka").every((c) => l.flags[`echo:${c.id}`]),
    progress: (l) => {
      const n = champsOf("tenka").filter((c) => l.flags[`echo:${c.id}`]).length;
      return { n, of: 3, line: `${n} of 3 champions` };
    },
    related: ["cross:echo:tenka", "cross:"],
    want: (a, l) => {
      if (!a.id.startsWith("cross:echo:tenka")) return undefined;
      const c = champsOf("tenka").find((x) => a.id === `cross:echo:${x.id}`);
      return c && !l.flags[`echo:${c.id}`] && l.stats.health >= 80 ? 310 : -1;
    },
  },
  {
    id: "blood-road",
    world: "grey",
    name: "The Blood road to the Undying",
    done: (l) => onRoad(l, "blood"),
    progress: (l) => {
      const r = ROADS.find((x) => x.id === "blood");
      const i = r.steps.findIndex((s) => !s.done(l));
      const n = i < 0 ? r.steps.length : i;
      return { n, of: r.steps.length, line: `${n} of ${r.steps.length} steps (${r.steps[n]?.label ?? "done"})` };
    },
    related: ROADS.find((x) => x.id === "blood").acts,
    want: (a, l) => {
      const r = ROADS.find((x) => x.id === "blood");
      if (r.acts.some((p) => a.id.startsWith(p))) return 310;
      if (a.id === "train-body" && stat(l, "body") < 65) return 270;
      return undefined;
    },
  },
  {
    id: "past-wall",
    world: "lantern",
    name: "Past the Lantern Era's wall",
    done: (l) => pastWall(l),
    progress: (l) => ({ n: Math.min(9, l.best?.tier ?? 0), of: 9, line: `rank ${l.best?.tier ?? 0}; the wall is at 9` }),
    related: ["way:", "wall"],
    want: (a) => (a.id.startsWith("way:") ? 310 : undefined),
  },
  {
    id: "becoming-head",
    world: "capital",
    name: "Head of the Cursed Capital's becoming",
    done: (l) => (l.becoming?.world === "capital" && l.becoming.rank >= HEAD) || false,
    progress: (l) => ({ n: l.becoming ? l.becoming.rank + (l.becoming.rank >= HEAD ? 1 : 0) : 0, of: HEAD + 1, line: l.becoming ? `rank ${l.becoming.rank} of ${HEAD}` : "not become" }),
    related: ["becoming:"],
    want: (a, l) => {
      if (a.id === "becoming:break") return -1;
      // The head fights at your strength and up to a third more: face them from the last rank, growing as one of them.
      if (a.id === "becoming:challenge") return l.stats.health >= 85 && (l.becoming?.rank ?? 0) >= 3 ? 310 : -1;
      if (a.id === "becoming:rise") return 300;
      if (/^person:.*:audience$/.test(a.id)) return 280;
      return undefined;
    },
  },
  {
    id: "rank-s",
    world: "wilds",
    name: "Rank S at the mission office",
    done: (l) => (l.office?.wilds?.rank ?? 0) >= MISSION_RANKS.length - 1,
    progress: (l) => {
      const r = l.office?.wilds?.rank ?? 0;
      return { n: r, of: MISSION_RANKS.length - 1, line: `rank ${MISSION_RANKS[r]}` };
    },
    related: ["mission:"],
    want: (a, l) => {
      if (a.id === "mission:trial") return l.stats.health >= 80 ? 310 : -1;
      if (a.id.startsWith("mission:")) return l.stats.health >= 65 ? 290 : -1;
      return undefined;
    },
  },
  {
    id: "last-page",
    world: "grimoire",
    name: "The Tome Kingdom's Last Page",
    done: (l) => l.traits.includes("last-page"),
    progress: (l) => ({ n: tomePagesOf(l) + (pastWall(l) ? 1 : 0), of: 13, line: `${tomePagesOf(l)} of 12 pages, ${pastWall(l) ? "past" : "short of"} the wall` }),
    related: ["way:", "knight-exam", "order-"],
    // Pages come from winning fights you could have lost, doing your squad proud, its seat and the reading regimen.
    want: (a, l) => {
      if (a.id.startsWith("way:")) return 310;
      if (a.id === "knight-exam") return l.stats.health >= 60 ? 300 : -1;
      if (a.id === "order-leave") return -1;
      if (a.id === "order-head") return l.stats.health >= 85 ? 305 : -1;
      if (a.id === "order-serve") return 295;
      if (a.id.startsWith("order-join:")) return l.order ? -1 : 298;
      if (a.id.startsWith("reg:grimoire")) return 290;
      return undefined;
    },
  },
  {
    id: "outer-god",
    world: "heroes",
    name: "Beat the god outside Hero City",
    done: (l) => outerBeaten(l, "heroes"),
    // The floors below and the tiers above (×1.02 each), past the wall, then the god outside it.
    progress: (l) => {
      const f = floorsOf(l, "heroes", "under") + floorsOf(l, "heroes", "heaven") + (pastWall(l) ? 1 : 0);
      return { n: f + (outerBeaten(l, "heroes") ? 1 : 0), of: 8, line: `${floorsOf(l, "heroes", "under")} floors below, ${floorsOf(l, "heroes", "heaven")} tiers above, ${pastWall(l) ? "past" : "short of"} the wall` };
    },
    related: ["realm:", "way:"],
    want: (a, l) => {
      if (a.id === "realm:outer") return l.stats.health >= 90 ? 320 : -1;
      if (a.id.startsWith("way:")) return 315;
      if (a.id === "realm:under") return l.stats.health >= 85 ? 300 : -1;
      if (a.id === "realm:heaven") return l.stats.health >= 85 ? 305 : -1;
      return undefined;
    },
  },
];

/** What any player does when nothing about the goal is on offer: get stronger, heal, earn, keep busy. */
function base(a, l, memo) {
  const id = a.id;
  const hp = l.stats.health;
  if (/^(spirit:letgo|pact:break|road:days|leave$|order-leave|becoming:break)/.test(id)) return -1;
  if (id === "rest") return hp < 55 ? 250 : -1;
  if (id === "trouble") return hp >= 75 && memo.trouble !== l.age ? 185 : -1;
  // The wall's one way, once you're near it: a player at the wall reads the lock reasons and goes for it.
  if (id.startsWith("way:")) return hp >= 80 ? 232 : -1;
  if (id.startsWith("form:")) return 220;
  if (id === "promote") return 210;
  if (id.startsWith("art:")) return 200;
  if (id.startsWith("read:")) return 190;
  if (id.startsWith("town:")) return 186;
  if (id.startsWith("mission:")) return hp >= 70 ? 170 : -1;
  // Training, the way a player spreads it: the weakest stat first, then the rest, then the finer arts.
  const low = ["body", "spirit", "control", "mind"].sort((x, y) => stat(l, x) - stat(l, y))[0];
  if (id === `train-${low === "spirit" ? "energy" : low}` || (id === "study" && low === "mind")) return 182;
  if (id.startsWith("train-") || id === "study") return 172;
  if (id.startsWith("school:train:")) return 168;
  if (id.startsWith("reg:")) return 165;
  if (id.startsWith("ab:")) return 160;
  if (id === "search") return memo.searched === l.age ? -1 : 150;
  if (id.startsWith("tech:") || id.startsWith("will:") || id === "presence") return memo.finer === l.age ? 120 : 155;
  if (id.startsWith("elem:")) return 90;
  if (id === "work") return l.money < 200 ? 80 : 20;
  if (id.startsWith("job:take:")) return l.job ? -1 : 50;
  if (/^person:.*:train$/.test(id)) return hp >= 75 ? 70 : -1;
  return 0;
}

/** An answer to a question: the best odds for a mission, else the bold answer, else the first. */
function answer(l) {
  const opts = l.pending.options;
  if (l.pending.event === "mission-lead") {
    const odds = (o) => Number(/about (\d+)%/.exec(o.label ?? "")?.[1] ?? 0);
    return [...opts].sort((x, y) => odds(y) - odds(x))[0].id;
  }
  // An encounter: the strength line the encounter shows (foe against you), read the way a careful player does.
  if (l.pending.event === "encounter") {
    const ids = opts.map((o) => o.id);
    const d = l.pending.data;
    const foe = JSON.parse(d.foe);
    const ratio = (foe.rating ?? 0) / Math.max(1e-9, rating(l, world(l.world)));
    if (ids.includes("apologize") && d.talk >= 40) return "apologize";
    if (ids.includes("talk") && d.talk >= 60) return "talk";
    if (ratio > 1.1 && ids.includes("leave") && d.enc !== "dawn") return "leave";
    if (ratio > 1.1 && ids.includes("pay")) return "pay";
    if (ratio > 1.1 && ids.includes("talk")) return "talk";
    if (ids.includes("sneak") && d.sneak >= 55) return "sneak";
    return ["formal", "fight", "cutoff", "scout", "bait"].find((x) => ids.includes(x)) ?? ids[0];
  }
  const want = (o) => {
    const t = `${o.id} ${o.label ?? ""}`.toLowerCase();
    if (/take the power|kneel|accept|learn|teach|train|fight|face|yes|join|take|keep|agree|stay|go$|loyal/.test(t)) return 3;
    if (/refuse|decline|flee|run|no\b|break|defy|don't/.test(t)) return 0;
    return 1;
  };
  return [...opts].sort((x, y) => want(y) - want(x))[0].id;
}

/** Plays out what's open (a fight, spoils, a question); counts the questions. */
function settle(l, mark, trace = false) {
  for (let guard = 0; l.alive && guard < 60; guard++) {
    if (l.battle) {
      const r = battleAuto(l);
      if (r.life === l) break;
      l = r.life;
      continue;
    }
    if (l.spoils) {
      const sp = l.spoils;
      const pick = sp.skills?.[0] && sp.absorb ? `skill:${sp.skills[0]}` : sp.moves?.[0] ? `move:${sp.moves[0]}` : "spare";
      const r = takeSpoils(l, pick).life;
      l = r.spoils ? takeSpoils(r, "leave").life : r;
      if (l.spoils) break;
      continue;
    }
    if (l.pending) {
      const before = l.pending;
      const pick = answer(l);
      const next = choose(l, pick).life;
      if (trace) console.error(`  ${l.age} ? ${before.event}${before.data?.enc ? `/${before.data.enc}` : ""} -> ${pick} -> health ${Math.round(next.stats.health)}${next.alive ? "" : ` DIED: ${next.cause}`}`);
      mark.questions++;
      if (next === l || (next.pending && next.pending.event === before.event && next.pending.text === before.text)) break;
      l = next;
      continue;
    }
    break;
  }
  return l;
}

/** One bot: up to `lives` lives in its world, `years` each at most, until the goal is done. */
export function playGoal(goal, { lives = 3, years = 200, seed = 40, trace = false, keep = !!process.env.DUMP } = {}) {
  const rep = { goal: goal.id, world: goal.world, name: goal.name, reached: false, at: null, life: null, lives: [], years: 0, questions: 0, busiest: 0, unspent: 0, idle: 0, stops: new Map(), best: { n: 0, line: "" } };
  for (let n = 0; n < lives && !rep.reached; n++) {
    let l = newLife({ world: goal.world, seed: seed * 101 + n * 7 + goal.world.length }).life;
    const memo = {};
    let last = goal.progress(l).n;
    let still = l.age;
    for (let y = 0; y < years && l.alive; y++) {
      const mark = { questions: 0 };
      l = settle(l, mark, trace);
      let goalActs = 0;
      for (let step = 0; step < 40 && l.alive; step++) {
        l = settle(l, mark, trace);
        const can = actions(l).filter((a) => a.can === true);
        let best = null;
        let top = 0;
        // Hurt, a player heals before anything else, the goal included.
        const hurt = l.stats.health < 45;
        for (const a of can) {
          const heal = /^(rest|heal|deed:heal|doctor|medicine)/.test(a.id);
          if (hurt && !heal && a.group !== "skills") continue;
          const w = heal && hurt ? 500 : goal.want(a, l);
          const s = w ?? base(a, l, memo);
          if (s > top) [best, top] = [a, s];
        }
        if (!best) break;
        if (goal.want(best, l) !== undefined) goalActs++;
        if (best.id === "search") memo.searched = l.age;
        if (/^(tech:|will:|presence$)/.test(best.id)) memo.finer = l.age;
        if (best.id === "trouble") memo.trouble = l.age;
        const r = act(l, best.id);
        if (trace) console.error(`  ${l.age} ${best.id} -> health ${Math.round(r.life.stats.health)}${r.fights?.length ? ` (${r.fights.map((f) => `${f.won ? "won" : "lost"} vs ${f.foe}`).join(", ")})` : ""}`);
        if (r.life === l) break;
        l = r.life;
      }
      l = settle(l, mark, trace);
      if (!l.alive) break;
      rep.unspent += Math.max(0, l.ap ?? 0);
      if (!goalActs && l.age >= 8) rep.idle++;
      if (goal.done(l)) {
        rep.reached = true;
        rep.at = l.age;
        rep.life = n + 1;
      }
      const p = goal.progress(l);
      if (p.n > rep.best.n || !rep.best.line) rep.best = p;
      if (p.n !== last) [last, still] = [p.n, l.age];
      // Stuck for 15 years: note what the game says about the goal's own actions.
      if (l.age - still >= 15 && (l.age - still) % 15 === 0) {
        for (const a of actions(l)) {
          if (a.can === true || !goal.related.some((x) => a.id.startsWith(x))) continue;
          const why = String(a.can).replace(/\d+/g, "#");
          rep.stops.set(why, (rep.stops.get(why) ?? 0) + 1);
        }
      }
      if (rep.reached) break;
      const aged = ageUp(l);
      if (trace) console.error(`  ${l.age} age up -> health ${Math.round(aged.life.stats.health)}${aged.fights?.length ? ` (${aged.fights.map((f) => `${f.won ? "won" : "lost"} vs ${f.foe}`).join(", ")})` : ""}${aged.life.alive ? "" : ` DIED: ${aged.life.cause}`}`);
      l = settle(aged.life, mark, trace);
      rep.years++;
      rep.questions += mark.questions;
      rep.busiest = Math.max(rep.busiest, mark.questions);
    }
    rep.lives.push({ age: l.age, alive: l.alive, cause: l.alive ? (rep.reached ? "reached the goal" : "still standing") : (l.cause ?? "?"), power: Math.round(rating(l, world(l.world))), tier: l.best?.tier ?? 0, universal: Math.round(l.best?.universal ?? 0), past: pastWall(l) });
    if (keep) rep.last = l;
  }
  rep.stops = [...rep.stops.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
  return rep;
}

/** A line for each bot, for the console or a test's message. */
export function describe(r) {
  const head = r.reached ? `reached at age ${r.at} in life ${r.life}` : `not reached: best ${r.best.line}`;
  const lives = r.lives.map((x) => `${x.age} (${x.cause}; rank ${x.tier}, ${x.universal.toLocaleString("en")} on the one ladder${x.past ? ", past the wall" : ""})`).join(", ");
  const feel = `${(r.questions / Math.max(1, r.years)).toFixed(2)} questions a year (busiest ${r.busiest}), ${r.idle} years with nothing for the goal`;
  const stops = r.stops.length ? `\n    stopped by: ${r.stops.map(([w, n]) => `${w} (${n})`).join("; ")}` : "";
  return `${r.world.padEnd(8)} ${r.name}: ${head}. Lives: ${lives}. ${feel}.${stops}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const lives = Number(process.argv[2] ?? 3);
  const seed = Number(process.argv[3] ?? 40);
  const t = performance.now();
  for (const g of GOALS) console.log(describe(playGoal(g, { lives, seed })));
  console.log(`(${Math.round((performance.now() - t) / 1000)}s)`);
}
