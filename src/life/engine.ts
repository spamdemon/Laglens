// Kakusei Life: the engine. A life is plain JSON; every call takes one,
// copies it, and hands back the new one with what happened (log lines and
// fights). Same seed, same choices, same life.
import {
  childCap,
  clamp,
  SKILLS,
  step,
  tierOf,
  TIER_AT,
  WILLS,
  type ActionDef,
  type Ctx,
  type Era,
  type FightOpts,
  type FightReport,
  type FightState,
  type Foe,
  type Life,
  type LifeEvent,
  type LogLine,
  type Needs,
  type Origin,
  type Person,
  type Race,
  type Role,
  type SkillId,
  type StatId,
  type TechDef,
  type Tone,
  type WillId,
  type World,
  type WorldId,
} from "./core.ts";
import { COMMON_EVENTS } from "./common.ts";
import { WORLDS } from "./worlds/index.ts";

export const LOG_KEPT = 1500;

export function world(id: WorldId): World {
  const w = WORLDS.find((x) => x.id === id);
  if (!w) throw new Error(`No world ${id}`);
  return w;
}

export const yearOf = (l: Life) => l.birthYear + l.age;

export function eraOf(w: World, year: number): Era {
  let e = w.eras[0];
  for (const x of w.eras) if (year >= x.from) e = x;
  return e;
}

export const raceOf = (l: Life, w: World): Race => w.races.find((r) => r.id === l.race) ?? w.races[0];
export const originOf = (l: Life, w: World): Origin => w.origins.find((o) => o.id === l.origin) ?? w.origins[0];
export const techDef = (w: World, id: string): TechDef | undefined => w.techs.find((t) => t.id === id);

/** How grown the body is: power waits for it. */
export function maturity(l: Life, w: World): number {
  const m = raceOf(l, w).mature ?? 16;
  if (l.age >= m) return 1;
  return 0.12 + 0.88 * Math.pow(l.age / m, 1.3);
}

/** Old age, slowly. Long-lived races keep their prime for centuries. */
export function decline(l: Life, w: World): number {
  const span = lifespan(l, w);
  const start = span * 0.6;
  if (l.age <= start) return 1;
  return Math.max(0.35, 1 - (l.age - start) / (span * 0.8));
}

export function lifespan(l: Life, w: World): number {
  return Math.max(20, raceOf(l, w).lifespan + (l.flags.lifespan ?? 0));
}

export function tierCap(l: Life): number {
  return Math.min(childCap(l.age, l.flags.prodigy ?? 0), l.traits.includes("divine") ? 11 : 10);
}

/** Power before the young-body cap: what training has built. */
export function rawRating(l: Life, w: World): number {
  const s = l.stats;
  const W = w.weights;
  const base = (s.body * W.body + s.spirit * W.spirit + s.control * W.control + s.mind * W.mind) * 3;
  let tech = 0;
  for (const t of l.techs) {
    const d = techDef(w, t.id);
    if (d) tech += d.power * (0.25 + (0.75 * t.mastery) / 100);
  }
  const awake = (k: WillId) => l.will.awake.includes(k);
  const will = (awake("iron") ? l.will.iron * 0.3 : 0) + (awake("sense") ? l.will.sense * 0.2 : 0) + (awake("crown") ? l.will.crown * 0.3 : 0);
  const skill = l.skills.fightiq * 0.5 + l.skills.shift * 0.4 + l.skills.pain * 0.2 + l.presence * 0.15;
  const mult = l.potential * (w.hooks?.mult?.(l) ?? 1) * (l.injury > 0 ? 0.85 : 1);
  return (base + tech + will + skill) * mult * maturity(l, w) * decline(l, w);
}

export function rating(l: Life, w: World): number {
  const r = rawRating(l, w);
  const cap = tierCap(l);
  return cap >= 11 ? r : Math.min(r, TIER_AT[cap] - 1);
}

export const tier = (l: Life, w: World) => tierOf(rating(l, w), l.traits.includes("divine"));

export function tierName(w: World, t: number): string {
  if (t >= 11) return w.divine ?? w.tiers[9];
  return w.tiers[clamp(t, 1, 10) - 1];
}

/** How this person's power reads in their world. */
export function reading(l: Life, w: World): string {
  const r = rating(l, w);
  return w.reading ? w.reading(r, l) : tierName(w, tierOf(r, l.traits.includes("divine")));
}

/** "(+2.4 body)", or that there's nothing left to gain. */
export const gained = (g: number, what: string) => (g < 0.05 ? `(your ${what} is at its peak)` : `(+${g.toFixed(1)} ${what})`);

export function apFor(l: Life): number {
  if (l.age < 3) return 0;
  if (l.age < 6) return 1;
  const base = l.age < 12 ? 2 : 4;
  return Math.max(1, base - (l.injury > 0 ? 1 : 0));
}

// ------------------------------------------------------------------ context

const ALL_EVENTS = (w: World): LifeEvent[] => [...COMMON_EVENTS, ...w.events];

function makeCtx(l: Life, out: { lines: LogLine[]; fights: FightReport[] }): Ctx {
  const w = world(l.world);
  const c: Ctx = {
    l,
    w,
    get year() {
      return yearOf(l);
    },
    rand() {
      const [s, r] = step(l.rng);
      l.rng = s;
      return r;
    },
    chance: (p) => c.rand() < p,
    int: (lo, hi) => lo + Math.floor(c.rand() * (hi - lo + 1)),
    pick: (a) => a[Math.floor(c.rand() * a.length)],
    log(text, tone = "plain") {
      const line = { age: l.age, year: yearOf(l), text, tone };
      l.log.push(line);
      out.lines.push(line);
    },
    gain(stat, base) {
      if ((stat === "spirit" || stat === "control") && l.flags.noEnergy) return 0;
      let eff = l.potential;
      const sk = l.skills;
      if (stat === "body") eff *= (1 + (sk.weights / 100) * 0.6) * (l.flags.bodyGain ?? 1);
      if (stat === "spirit") eff *= (1 + (sk.breath / 100) * 0.4) * w.energy.ease;
      if (stat === "control") eff *= (1 + (sk.stillness / 100) * 0.5) * w.energy.ease;
      if (stat === "mind") eff *= 1 + (sk.study / 100) * 0.5;
      const mentor = c.person("mentor");
      if (mentor?.alive && mentor.bond >= 40) eff *= 1.25;
      if (l.injury > 0) eff *= 0.6;
      if (stat === "body" && l.age < 10) eff *= 0.6;
      eff *= decline(l, w);
      const before = l.stats[stat];
      const amount = base * eff * (0.7 + c.rand() * 0.6) * Math.max(0.03, 1 - before / 110);
      l.stats[stat] = clamp(before + amount);
      return l.stats[stat] - before;
    },
    add(stat, d) {
      if ((stat === "spirit" || stat === "control") && l.flags.noEnergy) return;
      l.stats[stat] = clamp(l.stats[stat] + d);
    },
    skill(id, base) {
      const before = l.skills[id];
      l.skills[id] = clamp(before + base * Math.sqrt(l.potential) * (0.7 + c.rand() * 0.6) * Math.max(0.05, 1 - before / 120));
      return l.skills[id] - before;
    },
    learn(id, mastery = 0) {
      if (c.has(id)) return false;
      const d = techDef(w, id);
      const founded = !!d?.invented && d.invented > yearOf(l);
      l.techs.push({ id, mastery, ...(founded ? { founded: true } : {}) });
      return true;
    },
    has: (id) => l.techs.some((t) => t.id === id),
    mastery: (id) => l.techs.find((t) => t.id === id)?.mastery ?? 0,
    practise(id, base = 12) {
      c.learn(id);
      const t = l.techs.find((x) => x.id === id)!;
      const d = techDef(w, id);
      if (t.mastery >= 100) return 0;
      let eff = (1 + (l.skills.shift / 100) * 0.4) * (1 + (l.skills.study / 100) * 0.25) * Math.sqrt(l.potential);
      if (c.person("mentor")?.alive) eff *= 1.2;
      if (t.founded) eff *= 0.5;
      if (d?.kind === "affinity" && d.needs.affinity && !l.affinity.includes(d.needs.affinity)) eff *= 0.5;
      const before = t.mastery;
      t.mastery = clamp(before + (base * eff * (0.7 + c.rand() * 0.6)) / (d?.difficulty ?? 2));
      if (t.mastery >= 100 && before < 100 && d) {
        if (t.founded) {
          c.log(`You created ${d.name}, ${d.invented! - yearOf(l)} years before anyone else in this world would have.`, "power");
          l.renown += 15;
        } else c.log(`You mastered ${d.name}.`, "power");
      }
      return t.mastery - before;
    },
    trait: (t) => l.traits.includes(t),
    addTrait(t) {
      if (!l.traits.includes(t)) l.traits.push(t);
    },
    dropTrait(t) {
      l.traits = l.traits.filter((x) => x !== t);
    },
    flag: (k) => l.flags[k] ?? 0,
    setFlag(k, v) {
      l.flags[k] = v;
    },
    person: (role) => l.people.find((p) => p.role === role && p.alive) ?? l.people.find((p) => p.role === role),
    addPerson(role, over = {}) {
      const gender = over.gender ?? (c.chance(0.5) ? "f" : "m");
      // A first name nobody in this life already has, while there are any left.
      const taken = new Set([l.name, ...l.people.map((p) => p.name.split(" ")[0])]);
      const unused = (names: string[]) => (names.some((n) => !taken.has(n)) ? names.filter((n) => !taken.has(n)) : names);
      const p: Person = {
        id: `p${l.people.length + 1}-${Math.floor(c.rand() * 1e6)}`,
        name: `${c.pick(unused(w.names[gender]))}${role === "mother" || role === "father" || role === "sibling" || role === "child" ? "" : ` ${c.pick(w.names.family)}`}`,
        role,
        gender,
        age: 0,
        bond: 50,
        alive: true,
        ...over,
      };
      l.people.push(p);
      return p;
    },
    rating: () => rating(l, w),
    tier: () => tier(l, w),
    foe(t, kind, name) {
      const tt = clamp(t, 1, 11);
      const lo = TIER_AT[tt - 1];
      const hi = tt >= 11 ? lo * 1.6 : TIER_AT[tt];
      const band = tt <= 3 ? 0 : tt <= 6 ? 1 : tt <= 8 ? 2 : 3;
      return { name: name ?? c.pick(w.foes[band]), rating: Math.max(8, lo + (hi - lo) * (0.15 + c.rand() * 0.7)), kind: kind ?? w.foeKind };
    },
    fight: (foe, opts) => fight(c, foe, opts),
    ask(event, text, options, data) {
      l.pending = { event, text, options, ...(data ? { data } : {}) };
    },
    awaken(k, why) {
      if (l.will.awake.includes(k)) return;
      l.will.awake.push(k);
      l.will[k] = Math.max(l.will[k], 5);
      c.log(`${why} ${WILLS.find((x) => x.id === k)!.name} woke in you.`, "power");
    },
    die(cause) {
      if (!l.alive) return;
      l.alive = false;
      l.cause = cause;
      l.stats.health = 0;
      l.pending = null;
      c.log(`You died at ${l.age}: ${cause}`, "death");
    },
    fights: out.fights,
    data: {},
  };
  return c;
}

function run(life: Life, f: (c: Ctx) => void) {
  const l: Life = structuredClone(life);
  const out = { lines: [] as LogLine[], fights: [] as FightReport[] };
  const c = makeCtx(l, out);
  f(c);
  settle(c);
  return { life: l, lines: out.lines, fights: out.fights };
}

/** After anything: the best tier ever, the young-body note, the log size. */
function settle(c: Ctx) {
  const { l, w } = c;
  if (l.alive && l.stats.health <= 0) c.die("Your wounds were too much.");
  const r = rating(l, w);
  const t = tier(l, w);
  if (t > l.best.tier) {
    l.best.tier = t;
    if (t >= 3) c.log(`You reached ${tierName(w, t)}.`, "power");
  }
  l.best.rating = Math.max(l.best.rating, r);
  const raw = rawRating(l, w);
  if (l.alive && l.age < 16 && raw > r * 1.15 && c.flag("capNote") < l.age - 2) {
    c.setFlag("capNote", l.age);
    c.log("Your power is past what a body your age can hold. It waits for you to grow into it.", "power");
  }
  while (l.log.length > LOG_KEPT) {
    const i = l.log.findIndex((x) => x.tone === "plain" || x.tone === "good" || x.tone === "bad");
    l.log.splice(i >= 0 ? i : 0, 1);
  }
}

export type Result = ReturnType<typeof run>;

export function meets(c: Ctx, n: Needs): true | string {
  const { l } = c;
  if (n.origin && !n.origin.includes(l.origin)) return "Not for your origin";
  if (n.race && !n.race.includes(l.race)) return "Not for your people";
  if (n.trait && !l.traits.includes(n.trait)) return "Not unlocked yet";
  if (n.notTrait && l.traits.includes(n.notTrait)) return "Not for you now";
  if (n.affinity && !l.affinity.includes(n.affinity)) return `Needs ${n.affinity} ${c.w.energy.affinityName.toLowerCase()}`;
  if (n.age && l.age < n.age) return `From age ${n.age}`;
  if (n.techs) for (const t of n.techs) if (c.mastery(t) < 40) return `Needs ${techDef(c.w, t)?.name ?? t} at 40%`;
  if (n.skill && l.skills[n.skill[0]] < n.skill[1]) return `Needs ${SKILLS.find((s) => s.id === n.skill![0])!.name} ${n.skill[1]}`;
  for (const k of ["body", "spirit", "control", "mind"] as const) if (n[k] && l.stats[k] < n[k]!) return `Needs ${k} ${n[k]}`;
  if (n.tier && c.tier() < n.tier) return `Needs ${tierName(c.w, n.tier)}`;
  return true;
}

// ------------------------------------------------------------------ fights

function pickTech(c: Ctx): TechDef | undefined {
  const known = c.l.techs.map((t) => ({ d: techDef(c.w, t.id), m: t.mastery })).filter((x) => x.d && x.d.power > 0 && x.m >= 10);
  if (!known.length) return undefined;
  const total = known.reduce((s, x) => s + x.m * x.d!.power, 0);
  let r = c.rand() * total;
  for (const x of known) {
    r -= x.m * x.d!.power;
    if (r <= 0) return x.d;
  }
  return known[known.length - 1].d;
}

function fight(c: Ctx, foe: Foe, opts: FightOpts): FightReport {
  const { l, w } = c;
  const me = rating(l, w);
  const start = l.stats.health;
  const awake = (k: WillId) => l.will.awake.includes(k);
  const st: FightState = { me, foe: foe.rating, hp: start, foeHp: 100, taken: 1, dealt: 1, regen: 0, foeRegen: 0, ward: 0, dodge: 0, notes: [], rounds: [] };
  st.taken *= 1 - (l.skills.pain / 100) * 0.2;
  st.dodge += (Math.max(...Object.values(l.senses)) / 100) * 0.12 + (l.skills.shift / 100) * 0.08;
  if (awake("sense")) st.dodge += (l.will.sense / 100) * 0.15;
  if (awake("iron")) {
    st.taken *= 1 - (l.will.iron / 100) * 0.25;
    st.dealt *= 1 + (l.will.iron / 100) * 0.2;
  }
  const myT = tierOf(me, l.traits.includes("divine"));
  const foeT = tierOf(foe.rating, foe.rating >= TIER_AT[10]);
  if (!opts.spar && awake("crown") && myT - foeT >= 2) {
    st.rounds.push(`Your will fell on ${foe.name} like a weight. They dropped where they stood.`);
    st.over = "won";
  } else if (!opts.spar && l.presence >= 20 && me > foe.rating * 1.6 && c.chance(l.presence / 200)) {
    st.rounds.push(`${cap(foe.name)} felt your presence, froze, and ran.`);
    st.over = "fled";
  }
  if (!st.over) w.hooks?.fight?.(c, foe, st);
  for (let round = 0; round < 6 && !st.over; round++) {
    const t = pickTech(c);
    const name = t?.name ?? c.pick(["a plain strike", "a quick combination", "a straight punch"]);
    const sure = t?.effect === "domain" && round < 2;
    const hit = sure || c.chance(clamp(0.55 + ((st.me - st.foe) / (st.me + st.foe)) * 0.6 + l.skills.fightiq * 0.001, 0.08, 0.95));
    if (hit) {
      let dmg = 24 * Math.pow(st.me / st.foe, 0.9) * (0.7 + c.rand() * 0.6) * st.dealt;
      const crit = c.chance(l.skills.fightiq / 400 + (t?.effect === "crit" ? 0.15 : 0));
      if (crit) dmg *= 1.8;
      dmg = Math.min(100, dmg);
      st.foeHp -= dmg;
      st.rounds.push(`${t ? cap(name) : `You threw ${name}`}${crit ? ": a perfect hit" : sure ? ": it couldn't miss" : ""} (−${Math.round(dmg)}).`);
      if (t?.effect === "heal") st.hp = Math.min(100, st.hp + 6);
    } else st.rounds.push(`${t ? cap(name) : `Your ${name.replace(/^a /, "")}`} missed.`);
    if (st.foeHp <= 0) {
      st.over = "won";
      break;
    }
    if (st.foeRegen) st.foeHp = Math.min(100, st.foeHp + st.foeRegen);
    if (t?.effect === "stun" && hit && c.chance(0.5)) {
      st.rounds.push(`${cap(foe.name)} is stunned and can't answer.`);
      continue;
    }
    const foeHit = c.chance(clamp(0.55 + ((st.foe - st.me) / (st.me + st.foe)) * 0.6 - st.dodge - (t?.effect === "dodge" ? 0.12 : 0), 0.05, 0.95));
    if (foeHit) {
      let d = w.body.dmg * 22 * Math.pow(st.foe / st.me, 0.9) * (0.7 + c.rand() * 0.6) * st.taken * (t?.effect === "guard" ? 0.7 : 1);
      if (st.ward > 0) {
        const soak = Math.min(st.ward, d);
        st.ward -= soak;
        d -= soak;
        if (soak > 0) st.notes.push("ward");
      }
      d = Math.min(100, d);
      st.hp -= d;
      st.rounds.push(`${cap(foe.name)} hit you (−${Math.round(d)}).`);
    } else st.rounds.push(c.pick(["You read it and slipped past.", "Their counter missed.", "You turned it aside."]));
    if (st.regen && st.hp > 0) st.hp = Math.min(100, st.hp + st.regen);
    if (st.hp <= 0) st.over = "lost";
    else if (!opts.spar && st.hp < 25 && st.foe > st.me && c.chance(0.35 + l.skills.fightiq / 300)) {
      st.rounds.push("Badly hurt, you broke away and escaped.");
      st.over = "lost";
    }
  }
  if (!st.over) st.over = 100 - st.foeHp >= start - st.hp ? "won" : "lost";
  const won = st.over !== "lost";
  const report: FightReport = {
    title: opts.title ?? `Fight: ${foe.name}`,
    foe: foe.name,
    foeTier: foeT,
    rounds: st.rounds,
    won,
    ...(st.over === "fled" ? { fled: true } : {}),
    hpLost: Math.max(0, Math.round(start - Math.max(0, st.hp))),
    notes: [...new Set(st.notes.filter((n) => n !== "ward"))],
  };
  let hp = st.hp;
  if (opts.spar) hp = Math.max(hp, 10);
  if (hp <= 0) {
    if (c.chance(opts.lethal * w.body.lethality)) {
      l.stats.health = 0;
      report.died = true;
      c.die(`killed by ${foe.name}.`);
    } else {
      hp = 5;
      l.injury += c.int(1, 2);
      report.notes.push("You survived, badly hurt.");
    }
  }
  if (l.alive) {
    l.stats.health = clamp(Math.round(hp));
    if (won) {
      l.wins++;
      if (!opts.spar) {
        l.renown += foeT;
        l.presence = clamp(l.presence + 1);
      }
    } else l.losses++;
    c.skill("fightiq", opts.spar ? 3 : 5);
    if (c.chance(l.skills.eye / 250)) {
      c.skill("fightiq", 4);
      report.notes.push("Your watching eye picked up their footwork.");
    }
    if (hp < 15 && !opts.spar) nearDeath(c, report);
    if (hp < 30 && !won && l.injury === 0 && c.chance(0.5)) l.injury = 1;
  }
  w.hooks?.afterFight?.(c, foe, report);
  c.fights.push(report);
  c.log(
    report.died
      ? `${report.title}: you fell.`
      : `${report.title}: ${report.fled ? `${foe.name} ran` : won ? "you won" : "you lost"}${report.hpLost ? ` (−${report.hpLost} health)` : ""}.`,
    won ? "good" : "bad",
  );
  return report;
}

function nearDeath(c: Ctx, r: FightReport) {
  const { l } = c;
  if (l.will.crownBorn && !l.will.awake.includes("crown") && l.age >= 10 && c.chance(0.6)) {
    c.awaken("crown", "On the edge of death something in you refused to kneel.");
    r.notes.push("Will: Crown woke.");
  } else if (!l.will.awake.includes("sense") && c.chance(0.15 + Math.max(...Object.values(l.senses)) / 300 + l.skills.stillness / 400)) {
    c.awaken("sense", "Half-dead, you suddenly felt where every blow would land.");
    r.notes.push("Will: Sense woke.");
  } else if (!l.will.awake.includes("iron") && l.stats.body >= 45 && c.chance(0.2)) {
    c.awaken("iron", "You refused to fall, and your skin turned hard as iron.");
    r.notes.push("Will: Iron woke.");
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ------------------------------------------------------------------ new lives

export interface NewLife {
  world: WorldId;
  seed: number;
  year?: number;
  origin?: string;
  gender?: "f" | "m";
  name?: string;
}

function blank(o: NewLife, year: number): Life {
  return {
    v: 1,
    id: `life-${o.seed.toString(36)}`,
    world: o.world,
    name: "",
    family: "",
    gender: o.gender ?? "f",
    race: "",
    origin: "",
    birthYear: year,
    age: 0,
    alive: true,
    rng: o.seed >>> 0,
    potential: 1,
    stats: { health: 100, mood: 70, body: 3, mind: 3, spirit: 4, control: 1, charm: 30 },
    money: 0,
    ap: 0,
    techs: [],
    skills: { weights: 0, shift: 0, breath: 0, stillness: 0, study: 0, fightiq: 0, pain: 0, eye: 0 },
    will: { sense: 0, iron: 0, crown: 0, awake: [], crownBorn: false },
    presence: 0,
    senses: { nose: 0, ears: 0, eyes: 0, touch: 0 },
    affinity: [],
    traits: [],
    flags: {},
    path: null,
    renown: 0,
    people: [],
    injury: 0,
    wins: 0,
    losses: 0,
    best: { tier: 1, rating: 0 },
    generation: 1,
    focus: "balance",
    log: [],
    pending: null,
  };
}

function weighted<T extends { weight: number }>(c: Ctx, items: T[]): T {
  const total = items.reduce((s, x) => s + x.weight, 0);
  let r = c.rand() * total;
  for (const x of items) {
    r -= x.weight;
    if (r <= 0) return x;
  }
  return items[items.length - 1];
}

export function originsFor(w: World, year: number): Origin[] {
  return w.origins.filter((o) => !o.years || (year >= o.years[0] && year <= o.years[1]));
}

/** A newborn in `world`, in `year` of its 1000-year timeline (random when not given). */
export function newLife(o: NewLife): Result {
  const w = world(o.world);
  const seedLife = blank(o, 0);
  return run(seedLife, (c) => {
    const l = c.l;
    const year = o.year ?? c.int(0, 1000);
    l.birthYear = clamp(Math.round(year), 0, 1000);
    if (!o.gender) l.gender = c.chance(0.5) ? "f" : "m";
    const allowed = originsFor(w, l.birthYear);
    const origin = (o.origin && allowed.find((x) => x.id === o.origin)) || weighted(c, allowed);
    l.origin = origin.id;
    l.race = origin.race ?? weighted(c, w.races).id;
    l.family = c.pick(w.names.family);
    l.name = o.name?.trim().slice(0, 40) || c.pick(w.names[l.gender]);
    l.potential = Math.round((0.8 + c.rand() * 0.5) * (origin.potential ?? 1) * 100) / 100;
    if (origin.prodigy) l.flags.prodigy = origin.prodigy;
    l.stats.charm = c.int(15, 70);
    l.stats.spirit = c.int(2, 9);
    const senseOdds = w.id === "lantern" ? 0.12 : 0.04;
    for (const s of ["nose", "ears", "eyes", "touch"] as const) if (c.chance(senseOdds)) l.senses[s] = c.int(25, 45);
    l.will.crownBorn = c.chance(1 / 150);
    const mother = c.addPerson("mother", { gender: "f", age: c.int(18, 38), bond: c.int(55, 90), name: c.pick(w.names.f) });
    const father = c.addPerson("father", { gender: "m", age: c.int(19, 45), bond: c.int(45, 85), name: c.pick(w.names.m) });
    for (let i = c.int(0, 2); i > 0; i--) c.addPerson("sibling", { age: c.int(1, 9), bond: c.int(30, 80) });
    const era = eraOf(w, l.birthYear);
    c.log(
      `You were born a ${l.gender === "f" ? "girl" : "boy"} in ${w.name}, in year ${l.birthYear}: ${era.name}. ` +
        `Your mother is ${mother.name} (${mother.age}) and your father is ${father.name} (${father.age}).`,
      "era",
    );
    if (origin.id !== w.origins[0].id || w.origins.length === 1) c.log(`${origin.name}: ${origin.blurb}`, "power");
    origin.apply?.(c);
    w.hooks?.birth?.(c);
    for (const s of ["nose", "ears", "eyes", "touch"] as const) if (l.senses[s]) c.log(`You were born with a keen ${s === "eyes" ? "pair of eyes" : s}.`, "power");
    l.ap = apFor(l);
  });
}

// ------------------------------------------------------------------ the year

export function ageUp(life: Life): Result {
  if (!life.alive || life.pending) return { life, lines: [], fights: [] };
  return run(life, (c) => year(c));
}

/** Several years, spending each year's actions on the chosen focus. Stops at a choice or death. */
export function skipYears(life: Life, n: number): Result {
  let cur: Result = { life, lines: [], fights: [] };
  for (let i = 0; i < n && cur.life.alive && !cur.life.pending; i++) {
    const trained = autoTrain(cur.life);
    const aged = ageUp(trained.life);
    cur = { life: aged.life, lines: [...cur.lines, ...trained.lines, ...aged.lines], fights: [...cur.fights, ...trained.fights, ...aged.fights] };
  }
  return cur;
}

function autoTrain(life: Life): Result {
  let cur: Result = { life, lines: [], fights: [] };
  const plan: Record<Life["focus"], string[]> = {
    body: ["train-body", "skill:weights", "train-body", "rest"],
    energy: ["train-energy", "train-control", "train-energy", "rest"],
    mind: ["study", "skill:study", "study", "rest"],
    balance: ["train-body", "train-energy", "study", "train-control"],
  };
  for (const id of plan[life.focus]) {
    if (cur.life.ap <= 0 || !cur.life.alive) break;
    const views = actions(cur.life);
    const stat: Record<string, StatId> = { "train-body": "body", "train-energy": "spirit", "train-control": "control", study: "mind" };
    const maxed = (x: string) => stat[x] !== undefined && cur.life.stats[stat[x]] >= 99.5;
    const open = (x: string) => !maxed(x) && views.some((v) => v.id === x && v.can === true);
    // A stat at its peak: train another, or practise a technique that isn't mastered.
    const instead = ["train-body", "train-energy", "train-control", "study"].find(open) ?? views.find((v) => v.can === true && cur.life.techs.some((t) => `tech:${t.id}` === v.id))?.id ?? "rest";
    const want = cur.life.stats.health < 50 ? "rest" : maxed(id) || !open(id) ? instead : id;
    const a = views.find((v) => v.id === want && v.can === true) ?? views.find((v) => v.id === "rest" && v.can === true);
    if (!a) break;
    const r = act(cur.life, a.id);
    cur = { life: r.life, lines: [...cur.lines, ...r.lines], fights: [...cur.fights, ...r.fights] };
  }
  return cur;
}

function year(c: Ctx) {
  const { l, w } = c;
  const prevEra = eraOf(w, yearOf(l));
  l.age++;
  const era = eraOf(w, yearOf(l));
  if (era !== prevEra) c.log(`A new age began: ${era.name}. ${era.blurb}`, "era");
  // Growing up and growing old.
  const grown = raceOf(l, w).mature ?? 16;
  if (l.age <= grown) c.add("body", 1.5 + c.rand() * 2);
  if (l.age >= 6 && l.age <= 18) c.add("mind", 1 + c.rand() * 2);
  const d = decline(l, w);
  if (d < 1) {
    c.add("body", -(1 - d) * 4 * c.rand());
    c.add("spirit", -(1 - d) * 2 * c.rand());
  }
  l.stats.mood = clamp(l.stats.mood + (62 - l.stats.mood) * 0.25 + (c.rand() - 0.5) * 8);
  if (l.injury > 0) l.injury = Math.max(0, l.injury - (l.skills.pain >= 50 ? 2 : 1));
  l.stats.health = clamp(l.stats.health + 30 + l.skills.breath * 0.1, 0, l.injury > 0 ? 70 : 100);
  // People.
  for (const p of l.people) {
    if (!p.alive) continue;
    p.age++;
    p.bond = clamp(p.bond - 2);
    const old = p.age - 60;
    if (old > 0 && c.chance(Math.min(0.5, (old / 30) ** 2))) {
      p.alive = false;
      c.log(`Your ${roleName(p)} ${p.name} died at ${p.age}.`, "bad");
      l.stats.mood = clamp(l.stats.mood - (p.bond / 3 + 5));
      l.flags.grief = l.age;
    }
  }
  // Work pays.
  if (l.path) {
    const p = w.paths.find((x) => x.id === l.path!.id);
    if (p) l.money += p.ranks[l.path.rank].pay;
  }
  if (l.flags.job) l.money += l.flags.job;
  w.hooks?.year?.(c);
  if (!l.alive) return;
  // What the year brings.
  const n = l.age < 5 ? (c.chance(0.5) ? 1 : 0) : c.chance(0.25) ? 2 : 1;
  for (let i = 0; i < n && !l.pending && l.alive; i++) {
    const ev = drawEvent(c);
    if (ev) fire(c, ev);
  }
  // Danger: the age you live in, and the work you do.
  if (l.alive && !l.pending && l.age >= 14) {
    const p = l.path ? w.paths.find((x) => x.id === l.path!.id) : undefined;
    const risk = era.danger * (p ? 0.3 + p.risk * 0.7 : 0.35) * 0.22;
    if (c.chance(risk)) {
      const t = clamp(c.tier() + c.pick([-1, -1, 0, 0, 0, 1]), 1, 10);
      const f = c.foe(t);
      c.log(`Trouble found you: ${f.name}.`, "bad");
      c.fight(f, { lethal: 0.35, title: `Ambush: ${f.name}` });
    }
  }
  if (l.alive && c.chance(0.035)) {
    const hit = c.int(15, 45);
    l.stats.health = clamp(l.stats.health - hit);
    c.log(c.pick(["You fell badly ill.", "A fever kept you in bed for a month.", "You caught a sickness going around."]) + ` (−${hit} health)`, "bad");
    if (l.stats.health <= 0) c.die("an illness took you.");
  }
  // Old age.
  const span = lifespan(l, w);
  if (l.alive && l.age > span * 0.85) {
    const x = (l.age - span * 0.85) / (span * 0.3);
    if (c.chance(Math.min(0.9, x * x + 0.02))) c.die(c.pick(["you died peacefully in your sleep.", "old age, at last.", "your heart stopped one quiet morning."]));
  }
  l.ap = apFor(l);
}

export function roleName(p: Person): string {
  const g = p.gender === "f";
  const names: Record<Role, string> = {
    mother: "mother",
    father: "father",
    sibling: g ? "sister" : "brother",
    friend: "friend",
    mentor: "teacher",
    rival: "rival",
    partner: g ? "girlfriend" : "boyfriend",
    spouse: g ? "wife" : "husband",
    child: g ? "daughter" : "son",
  };
  return names[p.role];
}

/** Years before an event that can happen again does. */
const EVENT_GAP = 7;

function drawEvent(c: Ctx): LifeEvent | undefined {
  const { l } = c;
  const y = yearOf(l);
  const pool = ALL_EVENTS(c.w).filter(
    (e) =>
      e.weight > 0 &&
      l.age >= e.ages[0] &&
      l.age <= e.ages[1] &&
      (!e.years || (y >= e.years[0] && y <= e.years[1])) &&
      !(e.once && l.flags[`e:${e.id}`]) &&
      // The same thing doesn't happen again for a while.
      !(l.flags[`last:${e.id}`] !== undefined && y - l.flags[`last:${e.id}`] < EVENT_GAP) &&
      (!e.when || e.when(c)),
  );
  return pool.length ? weighted(c, pool) : undefined;
}

function fire(c: Ctx, e: LifeEvent) {
  if (e.once) c.l.flags[`e:${e.id}`] = 1;
  else c.l.flags[`last:${e.id}`] = yearOf(c.l);
  const text = e.text(c);
  if (e.choices?.length) {
    c.ask(e.id, text, e.choices.map((x) => ({ id: x.id, label: typeof x.label === "string" ? x.label : x.label(c) })));
    c.log(text);
  } else {
    c.log(text);
    e.run?.(c);
  }
}

/** Answers the question the life is waiting on. */
export function choose(life: Life, option: string): Result {
  const p = life.pending;
  if (!p) return { life, lines: [], fights: [] };
  return run(life, (c) => {
    const ev = ALL_EVENTS(c.w).find((e) => e.id === p.event);
    const ch = ev?.choices?.find((x) => x.id === option);
    c.l.pending = null;
    c.data = p.data ?? {};
    if (!ch) return;
    c.log(`You chose: ${typeof ch.label === "string" ? ch.label : ch.label(c)}.`);
    ch.run(c);
  });
}

// ------------------------------------------------------------------ actions

export interface ActionView {
  id: string;
  group: ActionDef["group"];
  label: string;
  blurb: string;
  cost: number;
  can: true | string;
}

function actionDefs(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  const old = (a: number) => (l.age >= a ? true : `From age ${a}`);
  list.push(
    {
      id: "train-body",
      group: "train",
      label: "Train your body",
      blurb: w.bodyTrain[0],
      cost: 1,
      can: () => old(5),
      run: (c) => {
        const g = c.gain("body", 6);
        if (l.skills.weights > 20) c.skill("weights", 1);
        c.log(`${c.pick(w.bodyTrain)} ${gained(g, "body")}`);
      },
    },
    {
      id: "train-energy",
      group: "train",
      label: `Grow your ${w.energy.name}`,
      blurb: w.energy.train[0],
      cost: 1,
      can: () => (l.flags.noEnergy ? `You have no ${w.energy.name}` : old(5)),
      run: (c) => {
        const g = c.gain("spirit", 6);
        c.gain("control", 1.5);
        c.log(`${c.pick(w.energy.train)} ${gained(g, w.energy.name)}`);
      },
    },
    {
      id: "train-control",
      group: "train",
      label: `Control your ${w.energy.name}`,
      blurb: w.energy.control[0],
      cost: 1,
      can: () => (l.flags.noEnergy ? `You have no ${w.energy.name}` : old(5)),
      run: (c) => {
        const g = c.gain("control", 6);
        c.log(`${c.pick(w.energy.control)} ${gained(g, "control")}`);
      },
    },
    {
      id: "study",
      group: "train",
      label: "Study",
      blurb: "Books, maps, history, other people's techniques.",
      cost: 1,
      can: () => old(5),
      run: (c) => c.log(`You studied hard. ${gained(c.gain("mind", 6), "mind")}`),
    },
    {
      id: "rest",
      group: "train",
      label: "Rest and heal",
      blurb: `Sleep, eat well, see the ${w.body.heal}.`,
      cost: 1,
      can: () => (l.stats.health >= 100 && l.stats.mood >= 90 ? "You're rested" : true),
      run: (c) => {
        const before = l.stats.health;
        l.stats.health = clamp(l.stats.health + 35, 0, l.injury > 0 ? 70 : 100);
        l.stats.mood = clamp(l.stats.mood + 6);
        if (l.injury > 0 && c.chance(0.4)) l.injury--;
        c.log(`You rested. (+${Math.round(l.stats.health - before)} health)`);
      },
    },
  );
  for (const s of SKILLS) {
    list.push({
      id: `skill:${s.id}`,
      group: "train",
      label: s.name,
      blurb: `${s.train} ${s.blurb}`,
      cost: 1,
      can: () => old(s.id === "weights" ? 8 : 6),
      run: (c) => {
        const g = c.skill(s.id as SkillId, 7);
        if (s.id === "weights" && c.chance(Math.max(0, 0.12 - l.stats.body / 500))) {
          l.injury = Math.max(l.injury, 1);
          c.log("You went too heavy too soon and hurt your back.", "bad");
        }
        c.log(`${s.name}: ${s.train.split(".")[0].toLowerCase()}. (+${g.toFixed(1)})`);
      },
    });
  }
  list.push({
    id: "senses",
    group: "train",
    label: "Sharpen your senses",
    blurb: "Train blindfolded: smell, hear and feel your way through.",
    cost: 1,
    can: () => (Object.values(l.senses).some((v) => v > 0) || l.skills.stillness >= 30 ? old(6) : "Needs a keen sense or Stillness 30"),
    run: (c) => {
      const keys = Object.keys(l.senses) as (keyof Life["senses"])[];
      const top = keys.reduce((a, b) => (l.senses[a] >= l.senses[b] ? a : b));
      l.senses[top] = clamp(l.senses[top] + 5 * (0.7 + c.rand() * 0.6) * (1 - l.senses[top] / 120));
      const other = c.pick(keys);
      if (other !== top) l.senses[other] = clamp(l.senses[other] + 1.5);
      c.log("You trained blindfolded until the world came through your other senses.");
      if (!l.will.awake.includes("sense") && l.senses[top] >= 70 && l.skills.stillness >= 50 && c.chance(0.15)) c.awaken("sense", "One morning you heard intent itself.");
    },
  });
  for (const k of WILLS) {
    list.push({
      id: `will:${k.id}`,
      group: "powers",
      label: `Train ${k.name}`,
      blurb: `${k.blurb} ${k.train}`,
      cost: 1,
      can: () => (l.will.awake.includes(k.id) ? true : k.awaken),
      run: (c) => {
        const before = l.will[k.id];
        l.will[k.id] = clamp(before + 6 * Math.sqrt(l.potential) * (0.7 + c.rand() * 0.6) * (1 - before / 115));
        c.log(`${k.train.split(".")[0]}. (+${(l.will[k.id] - before).toFixed(1)} ${k.name})`);
      },
    });
  }
  list.push({
    id: "presence",
    group: "powers",
    label: "Hone your presence",
    blurb: "Bloodlust you can aim: weaker foes freeze or run. Grows with every real win too.",
    cost: 1,
    can: () => old(12),
    run: (c) => {
      l.presence = clamp(l.presence + 4 * (0.7 + c.rand() * 0.6) * (1 - l.presence / 110));
      c.log("You practised pressing your presence on beasts and bullies until they looked away.");
    },
  });
  for (const d of w.techs) {
    const known = l.techs.find((t) => t.id === d.id);
    if (known && known.mastery >= 100) continue;
    list.push({
      id: `tech:${d.id}`,
      group: "powers",
      label: known ? `${d.name} (${Math.round(known.mastery)}%)` : `Learn ${d.name}`,
      blurb: `${d.blurb} How: ${d.train}${d.invented && d.invented > c.year ? ` Nobody knows it yet (it'll appear around year ${d.invented}): you'd be inventing it, at half speed.` : ""}`,
      cost: 1,
      can: () => {
        const m = meets(c, d.needs);
        if (m !== true) return m;
        if (d.invented && d.invented > c.year && l.stats.mind < 35) return "Inventing it needs mind 35";
        return true;
      },
      run: (c) => {
        const fresh = c.learn(d.id);
        const g = c.practise(d.id);
        c.log(fresh ? `You began ${l.techs.find((t) => t.id === d.id)!.founded ? "inventing" : "learning"} ${d.name}. (${Math.round(g)}%)` : `You practised ${d.name}. (+${Math.round(g)}%)`);
      },
    });
  }
  // Fighting.
  list.push(
    {
      id: "spar",
      group: "fight",
      label: "Spar",
      blurb: "A safe match with someone your level. Good for fight sense and techniques.",
      cost: 1,
      can: () => old(6),
      run: (c) => {
        const f = c.foe(c.tier(), "human", c.pick(["a training partner", "an older student", "a sparring rival", "a visiting fighter"]));
        const r = c.fight(f, { lethal: 0, spar: true, title: `Spar: ${f.name}` });
        const t = pickTech(c);
        if (t) c.practise(t.id, 4);
        if (r.won) c.skill("eye", 1);
      },
    },
    {
      id: "trouble",
      group: "fight",
      label: "Look for a real fight",
      blurb: "Wander where the strong are. Renown if you win; it can go badly.",
      cost: 1,
      can: () => old(13),
      run: (c) => {
        const t = clamp(c.tier() + c.pick([-1, 0, 0, 1, 1, 2]), 1, 10);
        const f = c.foe(t);
        c.fight(f, { lethal: 0.4, title: `Fight: ${f.name}` });
      },
    },
  );
  const rival = l.people.find((p) => p.role === "rival" && p.alive);
  if (rival)
    list.push({
      id: "rival",
      group: "fight",
      label: `Challenge ${rival.name}`,
      blurb: "Your rival. Beat them and they'll respect you; lose and they'll gloat.",
      cost: 1,
      can: () => old(8),
      run: (c) => {
        const rv = l.people.find((p) => p.id === rival.id)!;
        const t = clamp((rv.tier ?? c.tier()) + (c.chance(0.4) ? 1 : 0), 1, 10);
        rv.tier = t;
        const r = c.fight(c.foe(t, "human", rv.name), { lethal: 0.05, title: `Rival match: ${rv.name}` });
        rv.bond = clamp(rv.bond + (r.won ? 8 : -3));
        if (r.won) l.stats.mood = clamp(l.stats.mood + 8);
      },
    });
  // Paths.
  for (const p of w.paths) {
    if (l.path?.id === p.id) continue;
    list.push({
      id: `join:${p.id}`,
      group: "path",
      label: `Join: ${p.name}`,
      blurb: p.blurb,
      cost: 1,
      can: () => {
        if (l.path) return "Leave your path first";
        if (p.bars?.some((b) => l.traits.includes(b) || l.origin === b || l.race === b)) return "They won't take you";
        if (p.years && (c.year < p.years[0] || c.year > p.years[1])) return p.years[0] > c.year ? `Doesn't exist until year ${p.years[0]}` : "Gone by now";
        if (l.age < p.join[0]) return `From age ${p.join[0]}`;
        if (l.age > p.join[1]) return `Only until age ${p.join[1]}`;
        return p.needs ? meets(c, p.needs) : true;
      },
      run: (c) => {
        l.path = { id: p.id, rank: 0, since: c.year };
        c.log(`You joined ${p.name} as ${p.ranks[0].name}.`, "good");
      },
    });
  }
  if (l.path) {
    const p = w.paths.find((x) => x.id === l.path!.id)!;
    const next = p.ranks[l.path.rank + 1];
    list.push({
      id: "work",
      group: "fight",
      label: p.work,
      blurb: `Work for ${p.name}: pay and renown, with real danger.`,
      cost: 1,
      run: (c) => {
        const t = clamp(c.tier() + c.pick([-2, -1, -1, 0, 0, 1]), 1, 10);
        const f = c.foe(t);
        const r = c.fight(f, { lethal: 0.3 * p.risk + 0.03, title: `${p.work}: ${f.name}` });
        if (r.won && l.alive) {
          const pay = Math.round(p.ranks[l.path!.rank].pay * 0.3 * t + 5);
          l.money += pay;
          l.renown += 1;
          c.log(`It paid ${pay} ${w.currency}.`, "good");
        }
      },
    });
    if (next)
      list.push({
        id: "promote",
        group: "path",
        label: `Try for ${next.name}`,
        blurb: `${tierName(w, next.tier)} or stronger${next.renown ? `, renown ${next.renown}` : ""}${next.age ? `, age ${next.age}` : ""}. An examiner tests you.`,
        cost: 1,
        can: () => {
          if (c.tier() < next.tier) return `Needs ${tierName(w, next.tier)}`;
          if (next.renown && l.renown < next.renown) return `Needs renown ${next.renown}`;
          if (next.age && l.age < next.age) return `From age ${next.age}`;
          return true;
        },
        run: (c) => {
          const r = next.tier >= 3 ? c.fight(c.foe(next.tier, "human", "the examiner"), { lethal: 0, spar: true, title: `Exam for ${next.name}` }) : null;
          if (!r || r.won) {
            l.path!.rank++;
            l.renown += 3;
            l.stats.mood = clamp(l.stats.mood + 10);
            c.log(`You became ${next.name}.`, "power");
          } else c.log(`You weren't ready for ${next.name}. Next year.`, "bad");
        },
      });
    list.push({
      id: "leave",
      group: "path",
      label: `Leave ${p.name}`,
      blurb: "Walk away from your rank and pay.",
      cost: 0,
      run: (c) => {
        c.log(`You left ${p.name}.`);
        l.path = null;
      },
    });
  }
  list.push({
    id: "job",
    group: "path",
    label: l.flags.job ? "Work extra shifts" : "Take an ordinary job",
    blurb: "Steady money. Not glamorous.",
    cost: 1,
    can: () => old(14),
    run: (c) => {
      if (!l.flags.job) {
        l.flags.job = c.int(8, 20) + Math.round(l.stats.mind / 5);
        c.log(`You took a job paying ${l.flags.job} ${w.currency} a year.`);
      } else {
        l.money += Math.round(l.flags.job / 2);
        c.log(`You worked extra shifts. (+${Math.round(l.flags.job / 2)} ${w.currency})`);
      }
    },
  });
  // People.
  for (const p of l.people) {
    if (!p.alive) continue;
    list.push({
      id: `person:${p.id}:time`,
      group: "people",
      label: `Time with ${p.name}`,
      blurb: `Your ${roleName(p)}.`,
      cost: 0,
      can: () => (p.seen === c.year ? "Already this year" : true),
      run: (c) => {
        const q = l.people.find((x) => x.id === p.id)!;
        q.seen = c.year;
        const g = c.int(6, 16);
        q.bond = clamp(q.bond + g);
        l.stats.mood = clamp(l.stats.mood + 4);
        c.log(`You spent time with ${q.name}. (bond +${g})`, "good");
      },
    });
    if (p.role === "mentor" || p.role === "rival" || p.role === "friend")
      list.push({
        id: `person:${p.id}:train`,
        group: "people",
        label: `Train with ${p.name}`,
        blurb: p.role === "mentor" ? "Your teacher pushes a technique or your control further." : "A hard spar.",
        cost: 1,
        can: () => old(6),
        run: (c) => {
          const q = l.people.find((x) => x.id === p.id)!;
          q.bond = clamp(q.bond + 4);
          if (q.role === "mentor") {
            const t = l.techs.filter((x) => x.mastery < 100);
            if (t.length) {
              const pick = c.pick(t);
              const g = c.practise(pick.id, 20);
              c.log(`${q.name} drilled you in ${techDef(w, pick.id)?.name ?? pick.id}. (+${Math.round(g)}%)`);
            } else c.log(`${q.name} drilled your control. ${gained(c.gain("control", 8), "control")}`);
          } else c.fight(c.foe(q.tier ?? c.tier(), "human", q.name), { lethal: 0, spar: true, title: `Spar with ${q.name}` });
        },
      });
    if (p.role === "mother" || p.role === "father")
      list.push({
        id: `person:${p.id}:money`,
        group: "people",
        label: `Ask ${p.name} for money`,
        blurb: "Worth a try.",
        cost: 0,
        can: () => (c.flag(`asked:${p.id}`) === c.year ? "Already this year" : old(6)),
        run: (c) => {
          c.setFlag(`asked:${p.id}`, c.year);
          if (c.chance(p.bond / 140)) {
            const m = c.int(2, 25);
            l.money += m;
            c.log(`${p.name} gave you ${m} ${w.currency}.`, "good");
          } else c.log(`${p.name} said no.`);
        },
      });
    if (p.role === "partner")
      list.push({
        id: `person:${p.id}:propose`,
        group: "people",
        label: `Propose to ${p.name}`,
        blurb: "They might say yes.",
        cost: 0,
        can: () => (l.age < 18 ? "From age 18" : true),
        run: (c) => {
          const q = l.people.find((x) => x.id === p.id)!;
          if (c.chance(q.bond / 110)) {
            q.role = "spouse";
            l.stats.mood = clamp(l.stats.mood + 20);
            c.log(`${q.name} said yes. You married.`, "good");
          } else {
            q.bond = clamp(q.bond - 15);
            c.log(`${q.name} said not yet.`, "bad");
          }
        },
      });
    if (p.role === "spouse")
      list.push({
        id: `person:${p.id}:child`,
        group: "people",
        label: "Try for a child",
        blurb: `With ${p.name}.`,
        cost: 0,
        can: () => (c.flag("tried") === c.year ? "Already this year" : l.age > 55 || p.age > 55 ? "Too old now" : true),
        run: (c) => {
          c.setFlag("tried", c.year);
          if (c.chance(0.55)) {
            const kid = c.addPerson("child", { bond: 80, potential: Math.round((l.potential * 0.6 + (0.8 + c.rand() * 0.5) * 0.4) * 100) / 100 });
            l.stats.mood = clamp(l.stats.mood + 15);
            c.log(`Your ${roleName(kid)} ${kid.name} was born.`, "good");
          } else c.log("Not this year.");
        },
      });
  }
  if (!l.people.some((p) => (p.role === "partner" || p.role === "spouse") && p.alive))
    list.push({
      id: "date",
      group: "people",
      label: "Look for love",
      blurb: "Charm helps.",
      cost: 0,
      can: () => (c.flag("dated") === c.year ? "Already this year" : old(16)),
      run: (c) => {
        c.setFlag("dated", c.year);
        if (c.chance(0.25 + l.stats.charm / 160)) {
          const p = c.addPerson("partner", { age: l.age + c.int(-3, 3), bond: c.int(45, 70), gender: l.gender === "f" ? (c.chance(0.85) ? "m" : "f") : c.chance(0.85) ? "f" : "m" });
          c.log(`You started seeing ${p.name}.`, "good");
        } else c.log("No luck this year.");
      },
    });
  list.push({
    id: "friends",
    group: "people",
    label: "Meet people",
    blurb: "Go out. Make a friend.",
    cost: 0,
    can: () => (c.flag("met") === c.year ? "Already this year" : old(5)),
    run: (c) => {
      c.setFlag("met", c.year);
      if (c.chance(0.35 + l.stats.charm / 200)) {
        const p = c.addPerson("friend", { age: l.age + c.int(-2, 2), bond: c.int(40, 65), tier: c.tier() });
        c.log(`You made a friend: ${p.name}.`, "good");
      } else c.log("Nobody clicked.");
    },
  });
  for (const a of w.hooks?.actions?.(c) ?? []) list.push(a);
  return list;
}

export function actions(life: Life): ActionView[] {
  const l: Life = structuredClone(life);
  const c = makeCtx(l, { lines: [], fights: [] });
  return actionDefs(c).map((a) => {
    let can: true | string = a.can ? a.can(c) : true;
    if (can === true && !life.alive) can = "This life is over";
    if (can === true && life.pending) can = "Answer the question first";
    if (can === true && a.cost > life.ap) can = life.age < 3 ? "Too young" : "No time left this year";
    return { id: a.id, group: a.group, label: a.label, blurb: a.blurb, cost: a.cost, can };
  });
}

export function act(life: Life, id: string): Result {
  return run(life, (c) => {
    const a = actionDefs(c).find((x) => x.id === id);
    if (!a || !c.l.alive || c.l.pending) return;
    const can = a.can ? a.can(c) : true;
    if (can !== true || a.cost > c.l.ap) return;
    c.l.ap -= a.cost;
    a.run(c);
  });
}

export function setFocus(life: Life, focus: Life["focus"]): Life {
  return { ...life, focus };
}

// ------------------------------------------------------------------ after death

/** Carry on as one of your children. */
export function continueAs(life: Life, childId: string): Result | null {
  const kid = life.people.find((p) => p.id === childId && p.role === "child" && p.alive);
  if (!kid || life.alive) return null;
  const w = world(life.world);
  const origin = originOf(life, w);
  const base = newLife({
    world: life.world,
    seed: (life.rng ^ 0x9e3779b9) >>> 0,
    year: clamp(yearOf(life) - kid.age, 0, 1000),
    origin: origin.inherit ? origin.id : w.origins[0].id,
    gender: kid.gender,
    name: kid.name,
  });
  return run(base.life, (c) => {
    const l = c.l;
    l.family = life.family;
    l.race = life.race;
    l.potential = kid.potential ?? l.potential;
    l.generation = life.generation + 1;
    l.money = Math.round(life.money * 0.6);
    l.people = l.people.filter((p) => p.role === "sibling");
    const dead = c.addPerson(life.gender === "f" ? "mother" : "father", { name: life.name, gender: life.gender, age: life.age, alive: false, bond: kid.bond });
    const spouse = life.people.find((p) => p.role === "spouse");
    if (spouse) c.addPerson(spouse.gender === "f" ? "mother" : "father", { name: spouse.name, gender: spouse.gender, age: spouse.age, alive: spouse.alive, bond: 70 });
    for (const s of life.people.filter((p) => p.role === "child" && p.id !== kid.id)) c.addPerson("sibling", { name: s.name, gender: s.gender, age: s.age, alive: s.alive, bond: 60 });
    l.age = kid.age;
    const g = Math.min(kid.age, 16);
    l.stats.body = clamp(3 + g * 1.6);
    l.stats.mind = clamp(3 + Math.min(kid.age, 18) * 1.5);
    l.stats.spirit = clamp(l.stats.spirit + g * 0.8);
    if (kid.age >= 6) {
      const taught = life.techs.filter((t) => techDef(w, t.id)?.kind === "base").slice(0, 2);
      for (const t of taught) l.techs.push({ id: t.id, mastery: Math.min(40, t.mastery * 0.4) });
      if (taught.length) c.log(`${dead.name} taught you ${taught.map((t) => techDef(w, t.id)!.name).join(" and ")} before they died.`, "power");
    }
    c.log(`You carry on as ${l.name}, ${kid.age}, child of ${dead.name} (generation ${l.generation}).`, "era");
    l.ap = apFor(l);
  });
}

/** Born again in another world, keeping a little of what this soul learned. Power starts over at that world's scale. */
export function reincarnate(life: Life, to: WorldId, seed: number): Result {
  const from = world(life.world);
  const base = newLife({ world: to, seed });
  return run(base.life, (c) => {
    const l = c.l;
    l.past = [...(life.past ?? []), `${life.name} ${life.family} of ${from.name} (${life.age})`];
    l.will.crownBorn = life.will.crownBorn || l.will.crownBorn;
    l.will.awake = [...life.will.awake];
    for (const k of ["sense", "iron", "crown"] as const) l.will[k] = Math.round(life.will[k] * 0.5);
    for (const s of SKILLS) l.skills[s.id] = Math.round(life.skills[s.id] * 0.3);
    for (const s of ["nose", "ears", "eyes", "touch"] as const) l.senses[s] = Math.max(l.senses[s], Math.round(life.senses[s] * 0.5));
    c.addTrait("remembers");
    c.log(
      `You remember fragments of another life: ${life.name} of ${from.name}. ` +
        `Your skills and Will came with you, scaled to this world; your old power did not.`,
      "power",
    );
  });
}

// ------------------------------------------------------------------ for the page

export interface GraveEntry {
  name: string;
  world: WorldId;
  worldName: string;
  born: number;
  died: number;
  age: number;
  cause: string;
  tier: number;
  tierName: string;
  rank: string;
  renown: number;
  founded: string[];
  generation: number;
}

export function grave(l: Life): GraveEntry {
  const w = world(l.world);
  const p = l.path ? w.paths.find((x) => x.id === l.path!.id) : undefined;
  return {
    name: `${l.name} ${l.family}`.trim(),
    world: l.world,
    worldName: w.name,
    born: l.birthYear,
    died: yearOf(l),
    age: l.age,
    cause: l.cause ?? "",
    tier: l.best.tier,
    tierName: tierName(w, l.best.tier),
    rank: p ? `${p.ranks[l.path!.rank].name}, ${p.name}` : "",
    renown: l.renown,
    founded: l.techs.filter((t) => t.founded && t.mastery >= 100).map((t) => techDef(w, t.id)?.name ?? t.id),
    generation: l.generation,
  };
}

export { WORLDS };
export type { Life, World, WorldId, Tone, StatId };
