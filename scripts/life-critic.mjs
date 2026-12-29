// Kakusei Life: the critic (見, since 0.35.2). The bug hunter looks for things that should never happen; the critic
// looks for what makes a player put a life sim down. It plays lives the way a curious player does (tries what it
// hasn't tried yet, answers every question, ages up), and measures what players of BitLife-style games complain
// about most:
//
//   - quiet years: nothing new happens and nothing new opens (a run of 3 or more is a slow patch)
//   - repeats: the same yearly event, numbers and names aside, again within 5 years
//   - few choices: years with 3 or fewer things to do, and years where the list jumps by 40 or more at once
//   - sudden deaths: a life ended before 40 while it was healthy the year before
//   - one best move: an action that gives far more power for its points than anything else
//   - choices that change nothing: a question whose answer leaves the life as it was (only the log moves)
//   - teasers: an action shown locked for 25 years or more that never opens (the page folds the long-locked
//     away, by the engine's longLocked, so only what's left in view counts)
//   - late years: 60 and over with nothing new
//   - pop-ups: more than 3 questions in one year
//   - the same event in most lives: one event in 6 lives in 10 or more
//   - childhood: fewer than 15 different things to do and happenings from birth to 12, or no question before 6
//
//   node --import ./scripts/ts-resolve-hook.mjs scripts/life-critic.mjs [lives per world] [years] [seed]
//
// It's a report: it changes nothing. `critique()` returns the numbers, so a test can hold the game to them.
import { act, actions, ageUp, battleAuto, choose, longLocked, newLife, rating, takeSpoils, world } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { dice } from "./life-bughunt.mjs";

/** Age bands a player feels as different parts of a life. */
export const BANDS = [
  ["baby", 0, 5],
  ["child", 6, 12],
  ["teen", 13, 17],
  ["young", 18, 30],
  ["grown", 31, 59],
  ["old", 60, 999],
];
export const bandOf = (age) => BANDS.find(([, a, b]) => age >= a && age <= b)[0];
const pick = (r, list) => list[Math.floor(r() * list.length)];
/** An action id with the person, foe and number parts taken out; a panel the page shows as one (the library, a
 *  god's shrine, the Crossroads' echoes, a teacher's lessons) counts once. */
export const shape = (id) =>
  id
    .replace(/person:[^:]+:/, "person:*:")
    .replace(/^(read|teach|god:[a-z]+|cross:[a-z]+):.*/, "$1:*")
    .replace(/\d+/g, "#");

/** A line's shape: numbers and the names of people in this life taken out, so "the same event" groups. */
function keyOf(text, names) {
  let t = text.replace(/[−+-]?\d+(\.\d+)?%?/g, "#");
  for (const n of names) if (n.length > 2) t = t.split(n).join("X");
  return t.trim();
}
const namesOf = (l) => [...new Set(l.people.flatMap((p) => [p.name, p.name.split(" ")[0]]).concat([l.name, l.family]).filter(Boolean))];

/** What a player can see change from an answer: not the log, the question, or bookkeeping. */
function visible(l) {
  return JSON.stringify({
    s: l.stats,
    m: Math.round(l.money),
    k: l.karma ?? 0,
    a: l.abilities.map((a) => `${a.id}:${a.lv}`),
    p: l.people.map((p) => `${p.id}:${p.role}:${p.alive}:${Math.round(p.bond)}`),
    t: l.traits,
    f: l.affinity,
    pl: l.place,
    te: (l.techs ?? []).map((t) => JSON.stringify(t)),
    al: l.alive,
    b: !!l.battle,
    sp: !!l.spoils,
  });
}

export class Critique {
  constructor() {
    this.lives = 0;
    this.years = 0;
    /** band → { years, quiet } */
    this.bands = Object.fromEntries(BANDS.map(([b]) => [b, { years: 0, quiet: 0, open: [] }]));
    /** quiet runs of 3+ years: { world, seed, from, len } */
    this.runs = [];
    /** event key → { n, example } (again within 5 years) */
    this.repeats = new Map();
    /** action shape → { ap, gain, n } */
    this.power = new Map();
    /** question event → { n, nothing, example } */
    this.answers = new Map();
    /** action shape → { lives, never } shown locked 25+ years */
    this.teasers = new Map();
    this.deaths = [];
    this.causes = new Map();
    this.sudden = [];
    this.jumps = [];
    this.firstPower = [];
    this.lateQuiet = { years: 0, quiet: 0 };
    /** years with more than 3 questions */
    this.popups = 0;
    /** event key → lives it happened in */
    this.everywhere = new Map();
    /** per life: different things (action shapes and event lines) from birth to 12, and questions before 6 */
    this.childhood = [];
  }
}

/** Plays out any fight, spoils or question, the way a player would, and records what the answers did. */
function settle(c, l, r, mark) {
  let guard = 0;
  while (l.alive && guard++ < 60) {
    if (l.battle) {
      const next = battleAuto(l).life;
      if (next.battle && JSON.stringify(next.battle) === JSON.stringify(l.battle)) break;
      l = next;
      mark.fights++;
      continue;
    }
    if (l.spoils) {
      const sp = l.spoils;
      const opts = ["leave", "spare", "finish", ...sp.moves.map((m) => `move:${m}`), ...sp.skills.map((s) => `skill:${s}`)];
      const next = takeSpoils(l, pick(r, opts)).life;
      l = next.spoils ? takeSpoils(next, "leave").life : next;
      if (l.spoils) break;
      continue;
    }
    if (l.pending) {
      const q = l.pending;
      const before = visible(l);
      const opt = pick(r, q.options);
      const next = choose(l, opt.id).life;
      if (next === l || (next.pending && next.pending.event === q.event && next.pending.text === q.text)) break;
      const key = q.event.replace(/\d+/g, "#");
      const a = c.answers.get(key) ?? { n: 0, nothing: 0, example: q.text.slice(0, 90) };
      a.n++;
      // A question that leads to another question, a fight or spoils did something.
      if (visible(next) === before && !next.pending && !next.battle && !next.spoils) a.nothing++;
      c.answers.set(key, a);
      mark.questions++;
      l = next;
      continue;
    }
    break;
  }
  return l;
}

/** One life, played by a curious player: new things first, then whatever's open; about 3 in 4 of the points. */
function play(c, l, r, where, years) {
  const w = world(l.world);
  const seenLines = new Set();
  const seenActs = new Set();
  const tried = new Set();
  const seenPeople = new Set(l.people.map((p) => p.id));
  const locked = new Map(); // shape → first age seen locked
  const lastAt = new Map(); // event key → age last seen
  let abilities = l.abilities.length;
  let run = 0;
  let runFrom = 0;
  let prevOpen = 0;
  let prevHealth = l.stats.health;
  let bestHealth = l.stats.health;
  let firstPower = null;
  const young = new Set();
  let babyQs = 0;
  for (let y = 0; y < years && l.alive; y++) {
    const mark = { fights: 0, questions: 0, fresh: 0 };
    l = settle(c, l, r, mark);
    if (!l.alive) break;
    // What's on offer this year.
    const list = actions(l);
    const open = list.filter((a) => a.can === true);
    const shapes = new Set(open.map((a) => shape(a.id)));
    for (const s of shapes) if (!seenActs.has(s)) {
      seenActs.add(s);
      if (y > 0) mark.fresh++;
    }
    for (const a of list) {
      const s = shape(a.id);
      if (a.can === true) locked.delete(s);
      // What the page folds away as locked for a long while isn't on show, so it isn't a teaser.
      else if (!longLocked(a) && !locked.has(s) && !tried.has(s)) locked.set(s, l.age);
      else if (longLocked(a)) locked.delete(s);
    }
    c.bands[bandOf(l.age)].open.push(shapes.size);
    if (l.age <= 12) for (const sh of shapes) young.add(`a:${sh}`);
    if (y > 0 && shapes.size - prevOpen >= 40) c.jumps.push({ ...where, age: l.age, from: prevOpen, to: shapes.size });
    prevOpen = shapes.size;
    // Spend about 3 in 4 of the year's points, new things first.
    let steps = 0;
    while (l.alive && steps++ < 16) {
      l = settle(c, l, r, mark);
      if (!l.alive) break;
      const can = actions(l).filter((a) => a.can === true && a.cost > 0);
      if (!can.length || r() < 0.2) break;
      // Hurt: a player rests or heals first, and keeps out of fights.
      const hurt = l.stats.health < 0.5 * bestHealth;
      const mend = hurt ? can.filter((x) => /^(rest|heal|deed:heal|doctor|medicine)/.test(x.id)) : [];
      const safe = hurt ? can.filter((x) => x.group !== "fight" && !/fight|duel|rival|hunt|mission|dungeon/.test(x.id)) : can;
      const pool = safe.length ? safe : can;
      const fresh = pool.filter((a) => !tried.has(shape(a.id)));
      const a = mend.length ? mend[0] : fresh.length && r() < 0.6 ? pick(r, fresh) : pick(r, pool);
      const before = rating(l, w);
      let res;
      try {
        res = act(l, a.id);
      } catch {
        break;
      }
      const s = shape(a.id);
      tried.add(s);
      const p = c.power.get(s) ?? { ap: 0, gain: 0, n: 0 };
      p.ap += a.cost;
      p.gain += Math.max(0, rating(res.life, w) - before);
      p.n++;
      c.power.set(s, p);
      if (res.fights?.length) mark.fights += res.fights.length;
      l = res.life;
    }
    l = settle(c, l, r, mark);
    if (!l.alive) break;
    // The year turns.
    const age = l.age;
    prevHealth = l.stats.health;
    bestHealth = Math.max(bestHealth, prevHealth);
    let res;
    try {
      res = ageUp(l);
    } catch {
      break;
    }
    l = res.life;
    if (res.fights?.length) mark.fights += res.fights.length;
    l = settle(c, l, r, mark);
    c.years++;
    if (mark.questions > 3) c.popups++;
    if (age < 6) babyQs += mark.questions;
    const names = namesOf(l);
    let newLine = false;
    for (const line of res.lines) {
      const k = keyOf(line.text, names);
      if (!seenLines.has(k)) newLine = true;
      if (age <= 12) young.add(`e:${k}`);
      seenLines.add(k);
      const last = lastAt.get(k);
      if (last !== undefined && age - last <= 5 && age - last > 0) {
        const rep = c.repeats.get(k) ?? { n: 0, example: { ...where, age, text: line.text.slice(0, 110) } };
        rep.n++;
        c.repeats.set(k, rep);
      }
      lastAt.set(k, age);
    }
    for (const p of l.people) if (!seenPeople.has(p.id)) {
      seenPeople.add(p.id);
      mark.fresh++;
    }
    if (l.abilities.length > abilities) {
      mark.fresh++;
      if (firstPower === null) firstPower = age;
    }
    abilities = l.abilities.length;
    const quiet = !newLine && !mark.fresh && !mark.fights && !mark.questions;
    const band = c.bands[bandOf(age)];
    band.years++;
    if (quiet) band.quiet++;
    if (age >= 60) {
      c.lateQuiet.years++;
      if (quiet) c.lateQuiet.quiet++;
    }
    if (quiet) {
      if (!run) runFrom = age;
      run++;
    } else {
      if (run >= 3) c.runs.push({ ...where, from: runFrom, len: run });
      run = 0;
    }
    if (!l.alive) {
      c.deaths.push(age);
      c.causes.set(l.cause ?? "?", (c.causes.get(l.cause ?? "?") ?? 0) + 1);
      if (age < 40 && prevHealth >= 0.7 * bestHealth) c.sudden.push({ ...where, age, cause: l.cause ?? "?" });
    }
  }
  if (run >= 3) c.runs.push({ ...where, from: runFrom, len: run });
  c.firstPower.push(firstPower ?? 999);
  c.childhood.push({ things: young.size, babyQs });
  for (const k of seenLines) c.everywhere.set(k, (c.everywhere.get(k) ?? 0) + 1);
  for (const [s, from] of locked) if (l.age - from >= 25) {
    const t = c.teasers.get(s) ?? { lives: 0, example: { ...where, from } };
    t.lives++;
    c.teasers.set(s, t);
  }
  return l;
}

/** `lives` lives in every world, `years` years each at most. */
export function critique({ lives = 3, years = 90, seed = 352 } = {}) {
  const c = new Critique();
  const r = dice(seed);
  for (const w of WORLDS) {
    for (let i = 0; i < lives; i++) {
      const s = Math.floor(r() * 1e9);
      const where = { world: w.id, seed: s };
      let l;
      try {
        l = newLife({ world: w.id, seed: s }).life;
      } catch {
        continue;
      }
      c.lives++;
      play(c, l, r, where, years);
    }
  }
  return c;
}

const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);

/** The numbers a test can hold the game to. */
export function summary(c) {
  const quiet = Object.fromEntries(Object.entries(c.bands).map(([b, v]) => [b, pct(v.quiet, v.years)]));
  const choices = Object.fromEntries(Object.entries(c.bands).map(([b, v]) => [b, median(v.open)]));
  const power = [...c.power].filter(([, p]) => p.n >= 10 && p.ap > 0).map(([s, p]) => [s, p.gain / p.ap]).sort((a, b) => b[1] - a[1]);
  const dominant = power.length >= 3 && power[2][1] > 0 ? power[0][1] / power[2][1] : 0;
  const nothing = [...c.answers].filter(([, a]) => a.n >= 4 && a.nothing / a.n >= 0.9);
  return {
    lives: c.lives,
    years: c.years,
    quiet,
    choices,
    longestRun: Math.max(0, ...c.runs.map((x) => x.len)),
    runs: c.runs.length,
    repeats: [...c.repeats.values()].reduce((n, r) => n + r.n, 0),
    sudden: c.sudden.length,
    medianDeath: median(c.deaths),
    jumps: c.jumps.length,
    firstPower: median(c.firstPower),
    dominant: Math.round(dominant * 10) / 10,
    nothing: nothing.length,
    teasers: c.teasers.size,
    lateQuiet: pct(c.lateQuiet.quiet, c.lateQuiet.years),
    popups: c.popups,
    everywhere: [...c.everywhere].filter(([, n]) => n >= 0.6 * c.lives).length,
    childhood: median(c.childhood.map((x) => x.things)),
    noBabyQuestion: pct(c.childhood.filter((x) => !x.babyQs).length, c.childhood.length),
  };
}

/** The report, as text. */
export function report(c) {
  const s = summary(c);
  const out = [];
  out.push(`Kakusei Life critic: ${c.lives} lives, ${c.years} years.`);
  out.push(`Quiet years (nothing new happens or opens), by part of life: ${BANDS.map(([b]) => `${b} ${s.quiet[b]}%`).join(", ")}; 60 and over ${s.lateQuiet}%.`);
  out.push(`Things to do (median open actions): ${BANDS.map(([b]) => `${b} ${s.choices[b]}`).join(", ")}.`);
  out.push(`Slow patches (3+ quiet years in a row): ${s.runs}, the longest ${s.longestRun} years.`);
  for (const x of [...c.runs].sort((a, b) => b.len - a.len).slice(0, 8)) out.push(`  ${x.len} years from age ${x.from} (${x.world}, seed ${x.seed})`);
  out.push(`Sudden jumps in the list (40+ new at once): ${s.jumps}.`);
  for (const x of c.jumps.slice(0, 6)) out.push(`  age ${x.age}: ${x.from} → ${x.to} (${x.world})`);
  out.push(`First skill or power gained, median age: ${s.firstPower}.`);
  out.push(`Childhood (birth to 12): ${s.childhood} different things to do and happenings (median); ${s.noBabyQuestion}% of lives had no question before 6.`);
  out.push(`Years with more than 3 questions: ${s.popups}.`);
  out.push(`Happenings in 6 lives in 10 or more (common to almost everyone): ${s.everywhere}`);
  for (const [k, n] of [...c.everywhere].filter(([, n]) => n >= 0.6 * c.lives).sort((a, b) => b[1] - a[1]).slice(0, 10)) out.push(`  ${n}/${c.lives} "${k.slice(0, 100)}"`);
  out.push(`Events again within 5 years: ${s.repeats}. Most repeated:`);
  for (const [k, v] of [...c.repeats].sort((a, b) => b[1].n - a[1].n).slice(0, 15)) out.push(`  ×${v.n} "${k.slice(0, 100)}" (${v.example.world}, age ${v.example.age})`);
  out.push(`Deaths: median age ${s.medianDeath}, ${c.deaths.length} of ${c.lives} lives ended in ${s.years ? "" : ""}the years played. Causes:`);
  for (const [k, n] of [...c.causes].sort((a, b) => b[1] - a[1]).slice(0, 12)) out.push(`  ${n} × ${k}`);
  out.push(`Before 40 while healthy the year before: ${s.sudden}`);
  const causes = new Map();
  for (const d of c.sudden) causes.set(d.cause, (causes.get(d.cause) ?? 0) + 1);
  for (const [k, n] of [...causes].sort((a, b) => b[1] - a[1]).slice(0, 8)) out.push(`  ${n} × ${k}`);
  out.push(`Power for points (rating gained per action point; one best move is ${s.dominant}× the third best):`);
  const power = [...c.power].filter(([, p]) => p.n >= 10 && p.ap > 0).map(([k, p]) => [k, p.gain / p.ap, p.n]).sort((a, b) => b[1] - a[1]);
  for (const [k, g, n] of power.slice(0, 8)) out.push(`  ${k}: ${g.toFixed(2)} a point (${n} goes)`);
  out.push(`Questions whose answers change nothing you can see (9 in 10 times or more): ${s.nothing}`);
  for (const [k, a] of [...c.answers].filter(([, a]) => a.n >= 4 && a.nothing / a.n >= 0.9).slice(0, 12)) out.push(`  ${k} (${a.nothing}/${a.n}): "${a.example}"`);
  out.push(`Shown locked for 25+ years and never opened: ${s.teasers}`);
  for (const [k, t] of [...c.teasers].sort((a, b) => b[1].lives - a[1].lives).slice(0, 12)) out.push(`  ${k} in ${t.lives} lives`);
  return out.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [lives, years, seed] = process.argv.slice(2).map(Number);
  const c = critique({ lives: lives || 3, years: years || 90, seed: seed || 352 });
  console.log(report(c));
}
