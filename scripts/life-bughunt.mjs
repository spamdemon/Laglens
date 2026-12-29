// Kakusei Life: the bug hunter (since 0.33). Plays many lives in every world
// with three styles (random, greedy: the same action as often as it's allowed,
// and turn-by-turn fights with random spoils), and checks after every step for
// things that should never happen. Unlike the stability sweep it doesn't stop
// at the first problem: it collects them, groups them, and prints a report.
//
//   node scripts/life-bughunt.mjs [lives per world] [years] [seed]
//
// Hard findings are bugs (a throw, a NaN, a team past its size, a being bound
// twice, a grimoire sought again, text with "undefined" in it). Soft findings
// are worth a look (a button that does nothing, an action that pays out again
// and again for free, a skill levelled far more than once by one action).
import { act, actions, ageUp, battleAct, battleAuto, choose, newLife, takeSpoils } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { teamMax } from "../src/life/team.ts";
import { abilityDef } from "../src/life/skills.ts";
import { godHand } from "../src/life/godhand.ts";

/** The late style goes for these first: the late game, where playtests found the most. */
const LATE = /^(god:|ascent:|pact|legend:|far:|cross:|hidden:|vessel:|road:|form:|unmake|breach|team:recruit|reckon:|seal)/;

/** The god style starts from a hero as strong as the god tests use: grown, a great power from beyond, and the gods' favour. */
function godlike(l) {
  l.age = 30;
  l.lived = 30;
  l.ap = 40;
  l.pending = null;
  l.best.tier = 8;
  l.foreign = 60000;
  l.karma = 50;
  l.skills.fightiq = 60;
  l.favour = { zeus: 50, odin: 50, ra: 50 };
  return l;
}

/** A small seeded random, separate from the life's own dice. */
export function dice(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
/** An action id with the person, foe and number parts taken out, so the same kind of bug groups together. */
const shape = (id) => id.replace(/person:[^:]+:/, "person:*:").replace(/\d+/g, "#");

function* numbers(v, at = "life", depth = 0) {
  if (depth > 6 || v === null || v === undefined) return;
  if (typeof v === "number") yield [at, v];
  else if (Array.isArray(v)) for (let i = 0; i < Math.min(v.length, 60); i++) yield* numbers(v[i], `${at}[${i}]`, depth + 1);
  else if (typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "log" && k !== "notices" && k !== "anchors") yield* numbers(x, `${at}.${k}`, depth + 1);
}
const BAD_TEXT = /\bundefined\b|\bNaN\b|\[object |Infinity/;

export class Hunt {
  constructor() {
    /** key → { kind, hard, what, count, example } */
    this.found = new Map();
    this.steps = 0;
    this.lives = 0;
    this.deaths = new Map();
    this.years = 0;
    this.reck = {};
    this.most = 0;
    this.gods = 0;
  }
  note(hard, kind, key, what, example) {
    const k = `${kind}|${key}`;
    const f = this.found.get(k);
    if (f) f.count++;
    else this.found.set(k, { kind, hard, what, count: 1, example });
  }
  get hard() {
    return [...this.found.values()].filter((f) => f.hard);
  }
  get soft() {
    return [...this.found.values()].filter((f) => !f.hard);
  }
}

/** Everything that should never be true of a life. */
function check(h, l, where, before) {
  for (const [at, n] of numbers(l)) if (!Number.isFinite(n)) h.note(true, "nan", at.replace(/\[\d+\]/g, "[]"), `${at} is ${n}`, where);
  const ids = new Set();
  for (const p of l.people) {
    if (ids.has(p.id)) h.note(true, "person-twice", "id", `two people share the id ${p.id}`, where);
    ids.add(p.id);
  }
  const team = l.people.filter((p) => p.alive && p.role === "follower");
  if (before && team.length > before.team && before.team >= before.max) h.note(true, "team-past-full", where.act ? shape(where.act) : "year", `a follower joined a full team (${before.team} of ${before.max})`, where);
  const once = new Map();
  for (const p of team) {
    const m = /once (the [^)]+)\)/i.exec(p.note ?? "");
    if (!m) continue;
    const k = m[1].toLowerCase();
    if (once.has(k)) h.note(true, "bound-twice", k.replace(/[^a-z]+/g, "-"), `${m[1]} serves you twice`, where);
    once.set(k, 1);
  }
  const abs = new Set();
  for (const a of l.abilities) {
    if (abs.has(a.id)) h.note(true, "skill-twice", a.id, `${a.id} is held twice`, where);
    abs.add(a.id);
    if (a.lv > 10 || a.lv < 1) h.note(true, "skill-level", a.id, `${a.id} at level ${a.lv}`, where);
  }
  if (l.pact && (l.pact.knots > 10 || l.pact.knots < 0)) h.note(true, "pact-knots", "knots", `pact at ${l.pact.knots} knots`, where);
  const tal = l.seals?.talismans ?? [];
  if (tal.length > 6 || new Set(tal).size !== tal.length) h.note(true, "talismans", "talismans", `talismans: ${tal.join(", ")}`, where);
  if (l.lived !== undefined && l.lived < l.age && !l.spirit) h.note(true, "lived", "lived", `lived ${l.lived} under age ${l.age}`, where);
  if (l.alive && (l.stats.health < 0 || l.stats.health > 1000)) h.note(true, "health", "health", `health ${l.stats.health}`, where);
  if (l.pending && !(l.pending.options ?? []).length) h.note(true, "dead-question", l.pending.event ?? "?", `a question with no answers (${l.pending.event})`, where);
  for (const line of l.log.slice(-12)) if (BAD_TEXT.test(line.text)) h.note(true, "bad-text", line.text.replace(/\d+/g, "#").slice(0, 60), `log: "${line.text.slice(0, 140)}"`, where);
  if (l.log.length > 2000) h.note(true, "log-size", "log", `log has ${l.log.length} lines`, where);
}

/** Text the player sees on buttons: never "undefined", never NaN. */
function checkActions(h, list, where) {
  for (const a of list) {
    for (const t of [a.label, a.blurb, typeof a.can === "string" ? a.can : ""]) if (t && BAD_TEXT.test(t)) h.note(true, "bad-text", shape(a.id), `${a.id}: "${t.slice(0, 140)}"`, where);
    if (a.can !== true && typeof a.can !== "string") h.note(true, "can-shape", shape(a.id), `${a.id} can is ${typeof a.can}`, where);
  }
}

/** Specific rules found broken in playtests, checked every step. */
function checkRules(h, l, list, where) {
  for (const a of list) {
    if (a.can !== true) continue;
    // A grimoire you hold can't be sought again (0.33).
    const seek = /^god:seek:(.+)$/.exec(a.id);
    if (seek && l.abilities.some((x) => abilityDef(x.id)?.kind === "grimoire" && x.id.includes(seek[1]))) h.note(true, "seek-held", a.id, `${a.id} is open while you hold that god's grimoire`, where);
    // A slain or yielded god can't be fought again.
    const god = /^god:(slay|yield):(.+)$/.exec(a.id);
    if (god && (l.flags[`slain:${god[2]}`] || l.flags[`yielded:${god[2]}`])) h.note(true, "god-again", a.id, `${a.id} is open after the god fell or yielded`, where);
    // Challenges close what they say they close.
    if ((l.challenges ?? []).includes("solo") && (a.id === "team:recruit")) h.note(true, "challenge", "solo", "Alone, but recruiting is open", where);
    if ((l.challenges ?? []).includes("mortal") && /^(vessel:|hidden:)/.test(a.id)) h.note(true, "challenge", "mortal", `Mortal, but ${a.id} is open`, where);
  }
  // Married, young enough, no reason given: a child can be tried for.
  const spouse = l.people.find((p) => p.alive && p.role === "spouse");
  if (spouse && l.alive && !l.spirit && !list.some((a) => a.id === `person:${spouse.id}:child`)) h.note(true, "no-child-action", "child", "married, but no way to try for a child", where);
  if (l.alive && !l.spirit && l.age >= 20 && !list.some((a) => a.id === "adopt")) h.note(true, "no-adopt", "adopt", "grown, but no way to take in a child", where);
}

const snap = (l) => ({ team: l.people.filter((p) => p.alive && p.role === "follower").length, max: teamMax(l), lv: Object.fromEntries(l.abilities.map((a) => [a.id, a.lv])) });

function levelsGained(before, l) {
  let n = 0;
  for (const a of l.abilities) n += Math.max(0, a.lv - (before.lv[a.id] ?? 0));
  return n;
}

/** Finishes any fight, spoils or question in the way. */
export function settle(h, l, r, where) {
  let guard = 0;
  while (l.alive && guard++ < 60) {
    if (l.battle) {
      const me = l.battle.f?.[0];
      const res = me && r() < 0.3 && me.moves?.length ? battleAct(l, pick(r, me.moves)) : battleAuto(l);
      if (res.life === l || JSON.stringify(res.life.battle) === JSON.stringify(l.battle)) {
        const auto = battleAuto(l);
        if (auto.life.battle && JSON.stringify(auto.life.battle) === JSON.stringify(l.battle)) {
          h.note(true, "stuck-battle", l.battle.foe?.name?.replace(/\d+/g, "#") ?? "?", "a turn fight that won't move", where);
          return l;
        }
        l = auto.life;
      } else l = res.life;
      check(h, l, { ...where, step: "battle" }, null);
      continue;
    }
    if (l.spoils) {
      const sp = l.spoils;
      const opts = ["leave", "spare", "finish", "ask", "bind", ...(sp.devour ? ["devour"] : []), ...sp.moves.map((m) => `move:${m}`), ...sp.skills.map((s) => `skill:${s}`)];
      const before = snap(l);
      l = takeSpoils(l, pick(r, opts)).life;
      check(h, l, { ...where, act: "spoils" }, before);
      if (l.spoils) {
        l = takeSpoils(l, "leave").life;
        if (l.spoils) {
          h.note(true, "stuck-spoils", "spoils", "spoils that can't be left", where);
          return l;
        }
      }
      continue;
    }
    if (l.pending) {
      const opt = pick(r, l.pending.options);
      const before = snap(l);
      const next = choose(l, opt.id).life;
      if (next.pending && next.pending.event === l.pending.event && next.pending.text === l.pending.text && JSON.stringify(next) === JSON.stringify(l)) {
        h.note(true, "stuck-question", l.pending.event, `answering ${opt.id} changed nothing`, where);
        return l;
      }
      l = next;
      check(h, l, { ...where, act: `choose:${opt.id}` }, before);
      continue;
    }
    break;
  }
  return l;
}

/** One life in one style. */
function play(h, l, r, style, where, years) {
  const used = new Map();
  for (let y = 0; y < years && l.alive; y++) {
    l = settle(h, l, r, where);
    if (!l.alive) break;
    if (style === "turns" && y === 0) l = { ...l, flags: { ...l.flags, manual: 1 } };
    // The late style: God's hand pushes the life on, as an admin could.
    if ((style === "late" && l.age >= 12) || style === "god") for (const op of ["train", "heal", "refill", ...(y % 5 ? [] : ["wealth"])]) l = godHand(l, op).life;
    let list = actions(l);
    checkActions(h, list, { ...where, age: l.age });
    checkRules(h, l, list, { ...where, age: l.age });
    let steps = 0;
    const free = new Map();
    const spam = style === "greedy" ? pick(r, list.filter((a) => a.can === true))?.id : undefined;
    while (l.alive && steps++ < 14) {
      l = settle(h, l, r, { ...where, age: l.age });
      if (!l.alive) break;
      list = actions(l);
      const can = list.filter((a) => a.can === true);
      if (!can.length) break;
      const late = style === "late" || style === "god" ? can.filter((x) => LATE.test(x.id)) : [];
      const a = spam && can.some((x) => x.id === spam) ? can.find((x) => x.id === spam) : late.length && r() < 0.7 ? pick(r, late) : style !== "greedy" && r() < 0.18 ? null : pick(r, can);
      if (!a) break;
      const before = snap(l);
      const was = JSON.stringify(l);
      let res;
      try {
        res = act(l, a.id);
      } catch (e) {
        h.note(true, "throws", shape(a.id), `${a.id} threw: ${String(e?.message ?? e).slice(0, 160)}`, { ...where, age: l.age, act: a.id });
        break;
      }
      h.steps++;
      const next = res.life;
      if (JSON.stringify(next) === was) h.note(false, "does-nothing", shape(a.id), `${a.id} was open but did nothing`, { ...where, age: l.age, act: a.id });
      const k = shape(a.id);
      // A farm is the same thing done again and again (since 0.35.2 counted by the action itself, so first wins
      // over three different champions of one world don't read as one champion farmed).
      const u = used.get(a.id) ?? { n: 0, lv: 0, k };
      u.n++;
      u.lv += levelsGained(before, next);
      used.set(a.id, u);
      if (a.cost === 0 && next.money >= l.money) {
        const n = (free.get(k) ?? 0) + 1;
        free.set(k, n);
        if (n > 8) h.note(false, "free-endless", k, `${a.id} cost nothing and was done ${n} times in one year`, { ...where, age: l.age });
      }
      check(h, next, { ...where, age: next.age, act: a.id }, before);
      l = next;
      if (spam && a.id === spam && steps > 10) break;
    }
    l = settle(h, l, r, { ...where, age: l.age });
    if (!l.alive) break;
    const age = l.age;
    const before = snap(l);
    try {
      l = ageUp(l).life;
    } catch (e) {
      h.note(true, "throws", "age-up", `ageing up threw: ${String(e?.message ?? e).slice(0, 160)}`, { ...where, age });
      break;
    }
    h.years++;
    check(h, l, { ...where, age: l.age, act: "age up" }, before);
    if (l.alive && !l.pending && !l.battle && !l.spoils && l.age === age && !l.spirit) {
      h.note(true, "dead-end", "age", "ageing up didn't age you", { ...where, age });
      break;
    }
  }
  // Fights and training level skills as they're used, about one a go; two or more a go, again and again, is a farm.
  for (const u of used.values()) if (u.n >= 8 && u.lv / u.n >= 2) h.note(false, "farmed-levels", u.k, `${u.k} gave ${u.lv} skill levels in ${u.n} goes`, where);
  if (!l.alive) h.deaths.set(l.cause ?? "?", (h.deaths.get(l.cause ?? "?") ?? 0) + 1);
  const rk = l.reckon ?? {};
  const add = (k, v) => {
    for (const x of ["won", "lost"]) h.reck[`${k} ${x}`] = (h.reck[`${k} ${x}`] ?? 0) + (v?.[x] ?? 0);
  };
  for (const v of Object.values(rk.wrath ?? {})) add("wrath", v);
  for (const k of ["struck", "sensed", "drawn"]) add(k, rk[k]);
  h.most = Math.max(h.most, l.lived ?? l.age);
  h.gods += Object.keys(l.flags).filter((f) => /^(slain|yielded):/.test(f)).length;
  return l;
}

/** The hunt: `lives` lives in every world, `years` years each at most, in turn through the three styles. */
export function hunt({ lives = 3, years = 80, seed = 33 } = {}) {
  const h = new Hunt();
  const r = dice(seed);
  const styles = ["random", "greedy", "turns", "late", "god"];
  for (const w of WORLDS) {
    for (let i = 0; i < lives; i++) {
      const style = styles[i % styles.length];
      const s = Math.floor(r() * 1e9);
      const where = { world: w.id, seed: s, style };
      let l;
      try {
        l = newLife({ world: w.id, seed: s, challenges: r() < 0.25 ? [pick(r, ["solo", "mortal", "onebook", "ironsoul", "cruel", "hunted"])] : [] }).life;
      } catch (e) {
        h.note(true, "throws", "new-life", `a new life threw: ${String(e?.message ?? e).slice(0, 160)}`, where);
        continue;
      }
      if (style === "god") l = godlike(l);
      h.lives++;
      check(h, l, { ...where, act: "born" }, null);
      play(h, l, r, style, where, years);
    }
  }
  return h;
}

/** The report, as text. */
export function report(h) {
  const out = [];
  out.push(`Kakusei Life bug hunt: ${h.lives} lives, ${h.years} years, ${h.steps} actions.`);
  const line = (f) => `  ${f.kind} ×${f.count}: ${f.what}  (${f.example.world}, seed ${f.example.seed}, ${f.example.style}${f.example.age !== undefined ? `, age ${f.example.age}` : ""}${f.example.act ? `, ${f.example.act}` : ""})`;
  out.push(`Bugs (${h.hard.length}):`);
  for (const f of h.hard.sort((a, b) => b.count - a.count)) out.push(line(f));
  out.push(`Worth a look (${h.soft.length}):`);
  for (const f of h.soft.sort((a, b) => b.count - a.count).slice(0, 60)) out.push(line(f));
  out.push(`Longest life: ${h.most} years. Gods slain or yielded, all lives: ${h.gods}.`);
  out.push(`The world fighting back: ${Object.entries(h.reck).map(([k, n]) => `${k} ${n}`).join(", ") || "never"}`);
  out.push("How lives ended:");
  for (const [cause, n] of [...h.deaths].sort((a, b) => b[1] - a[1]).slice(0, 15)) out.push(`  ${n} × ${cause}`);
  return out.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [lives, years, seed] = process.argv.slice(2).map(Number);
  const h = hunt({ lives: lives || 3, years: years || 80, seed: seed || 33 });
  console.log(report(h));
  process.exitCode = h.hard.length ? 1 : 0;
}
