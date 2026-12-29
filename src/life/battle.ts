// Kakusei Life: turn-based fights (since 0.27). A fight you start yourself
// stops and waits for you each turn: you pick one of the moves you carry
// (moves.ts), your foes pick theirs, and the faster side goes first. Foes
// have their own moves, from their kind, their spells and their world's
// techniques, and you can see what they mean to do when you can read them
// (fight sense, senses, foresight) or when they wind up a big one.
//
// A fight can be a duel, an ambush (they start), a defence (keep someone
// alive), waves (one after another) or a boss with phases. The ground counts
// too. "Auto" plays the rest out with the same moves, picked for you.
//
// What happens after (death, a revive, wounds, wins, renown) is the same as
// any fight's: the engine finishes it (engine.ts).
import { blowCap, isAnimal, type Ctx, type FightOpts, type FightState, type Foe, type Life, type Tone, type World } from "./core.ts";
import { NATURES, greeting, type NatureId } from "./natures.ts";
import { godsBeside, teamOf } from "./team.ts";
import { peopleOf } from "./ascent.ts";
import { PAGE_EDGE, tomePages } from "./tomeking.ts";
import { boundPages } from "./tomes.ts";
import { styleOf, type StyleId } from "./styles.ts";
import { BASICS, canSee, levelMult, loadout, moveDef, moveLv, MOVE_LEVELS, STATUS, TAG_MOVES, techMove, type Fx, type Move, type School, type StatusId } from "./moves.ts";

export interface BStatus {
  id: StatusId;
  t: number;
  v?: number;
}

export interface BFighter {
  id: string;
  name: string;
  side: "me" | "ally" | "foe";
  power: number;
  hp: number;
  max: number;
  sta: number;
  staMax: number;
  spd: number;
  moves: string[];
  cd: Record<string, number>;
  used: string[];
  st: BStatus[];
  ward: number;
  dealt: number;
  taken: number;
  dodge: number;
  regen: number;
  crit: number;
  /** Can't heal (cursed). */
  noHeal?: boolean;
  out?: boolean;
  /** Doesn't act (someone you're keeping alive). */
  still?: boolean;
  charge?: { move: string; target: string };
  intent?: { move: string; target: string };
  /** Health at the start of this turn, and what was lost in the last one (for rewinds). */
  turnHp?: number;
  lostLast?: number;
  /** Phases still to come when it falls (gods), and the one at half health (Foe.phase2). */
  phases?: { note: string; heal: number; boost: number; moves?: string[] }[];
  half?: { note: string; heal: number; boost: number };
  boss?: boolean;
  /** The most one blow can take from this fighter (you, in a god's fight). */
  cap?: number;
  /** A god: can't be bound or caught in stopped time. */
  godly?: boolean;
  tags?: string[];
  /** A copy of you: uses your moves exactly as you do. */
  mirror?: boolean;
  /** What they're like (natures.ts), and whether a zealot's last stand has come. Since 0.28. */
  nature?: NatureId;
  /** How they fight (styles.ts), since 0.36: Legends and champions. */
  style?: StyleId;
  rallied?: boolean;
  /** Since 0.29: how many times in a row each move was used: the other side reads a habit (see READ_ODDS). */
  habit?: Record<string, number>;
}

export type Scenario = "duel" | "ambush" | "defend" | "waves" | "boss" | "spar" | "chase" | "firstblood" | "hold";

export interface BLine {
  t: number;
  text: string;
  tone?: Tone;
}

/** How to carry on once the fight is over: the action or answer that started it runs again, with this fight as its result. */
export interface Resume {
  kind: "act" | "choose";
  id: string;
  rng: number;
  event?: string;
  data?: Record<string, string | number>;
  label?: string;
  /** Fights already fought in the same action (a tournament's rounds), handed back in order. */
  done?: Battle[];
}

export interface Battle {
  title: string;
  kind: Scenario;
  terrain?: string;
  turn: number;
  max: number;
  f: BFighter[];
  log: BLine[];
  foe: Foe;
  opts: FightOpts;
  /** Foes still to come, one after another. */
  waves: BFighter[];
  resume: Resume;
  /** Health at the start, blows taken, notes for the end. */
  start: number;
  hits: number[];
  notes: string[];
  me0: number;
  myT: number;
  foeT: number;
  uni: boolean;
  over?: "won" | "lost" | "fled";
  killed?: boolean;
  subdued?: boolean;
  /** You used a move that lets you take one of theirs. */
  took?: boolean;
  /** You can read what foes mean to do this turn. */
  read?: boolean;
  /** Who has acted this turn (a hold put on them then lasts a turn longer). */
  acted?: string[];
  /** Since 0.28: a foe ran and got away, one gave up and paid, one who wouldn't finish you, and the turn a hold-out ends. */
  escaped?: boolean;
  yielded?: boolean;
  spared?: boolean;
  holdTo?: number;
}

/** What the engine's opening hands over: the fight state after skills, gear and seals. */
export interface Opening {
  st: FightState;
  me: number;
  mySpeed: number;
  myT: number;
  foeT: number;
  uni: boolean;
  start: number;
  crit: number;
  first: boolean;
}

// ------------------------------------------------------------------ the ground

export interface Terrain {
  name: string;
  note: string;
  school?: School[];
  mult?: number;
  dodge?: number;
  regen?: number;
  breath?: number;
}

export const TERRAIN: Record<string, Terrain> = {
  forest: { name: "Forest", note: "Trees everywhere: everyone is a little harder to hit.", dodge: 0.05 },
  mountain: { name: "Mountain", note: "Thin air and long drops: weight arts hit a quarter harder.", school: ["gravity"], mult: 1.25 },
  water: { name: "By the water", note: "Water everywhere: arts and spells flow a tenth better.", school: ["art", "spell"], mult: 1.1 },
  shrine: { name: "Sacred ground", note: "Holy ground: spells and divine arts a fifth stronger, and you mend a little each turn.", school: ["spell", "divine"], mult: 1.2, regen: 2 },
  ruin: { name: "Ruins", note: "Broken walls to hide behind: everyone is a little harder to hit.", dodge: 0.04 },
  dark: { name: "Darkness", note: "You can barely see: everyone is harder to hit.", dodge: 0.08 },
  desert: { name: "Open sand", note: "Heat and sand: breath comes back slower.", breath: -2 },
  city: { name: "City streets", note: "Walls, people, corners. Nothing special." },
  sea: { name: "Open water", note: "Footing is bad: everyone is a little harder to hit.", dodge: 0.03 },
  far: { name: "The Far Reaches", note: "The laws are thin here: time, space and the margin a fifth stronger.", school: ["time", "space", "margin", "ending"], mult: 1.2 },
  heaven: { name: "A god's ground", note: "This ground belongs to a god: divine arts a fifth stronger.", school: ["divine"], mult: 1.2 },
};

// ------------------------------------------------------------------ setting up

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** The moves a foe fights with: its own, its spells, its kind's, a few of its world's techniques, and the basics. */
export function foeMoves(foe: Foe, w: World): string[] {
  const out: string[] = [...(foe.moves ?? [])];
  for (const s of foe.spells ?? []) out.push(`spell:${s}`);
  const animal = isAnimal(foe);
  // An animal fights like one: claws, teeth and hide, not its world's techniques or energies.
  if (!animal) for (const t of foe.tags ?? []) for (const m of TAG_MOVES[t] ?? []) out.push(m);
  if (animal) {
    out.push("maul", "gnash");
    if (foe.rating >= 110) out.push("iron-hide");
    if (/serpent|snake|spider|lizard/i.test(foe.name)) out.push("venom-bite");
  }
  // A few of its world's techniques, picked the same way every time for the same foe.
  else if (!foe.world || foe.world === w.id) {
    const strong = foe.rating >= 700 ? 70 : foe.rating >= 270 ? 40 : foe.rating >= 110 ? 25 : 14;
    const fit = w.techs.filter((t) => t.power > 0 && t.power <= strong && t.kind !== "origin");
    const h = hash(foe.name);
    for (let i = 0; i < Math.min(2, fit.length); i++) out.push(`tech:${fit[(h + i * 7) % fit.length].id}`);
  }
  const uniq = [...new Set(out)].filter((x) => !["strike", "heavy", "guard"].includes(x)).slice(0, 5);
  return [...uniq, "strike", "heavy", "guard"];
}

function fighterOf(foe: Foe, i: number, w: World, power?: number): BFighter {
  const p = power ?? foe.rating;
  const big = foe.rating >= 4000 ? 2 : foe.rating >= 700 ? 1 : 0;
  const fx = fighterBase(foe, i, w, p, big);
  // What they're like changes how hard they hit and how much they can take.
  const nat = foe.nature && foe.nature in NATURES ? NATURES[foe.nature as NatureId] : undefined;
  if (nat) {
    fx.nature = nat.id;
    fx.dealt *= nat.dealt;
    fx.taken *= nat.taken;
    if (nat.id === "calm") fx.dodge += 0.04;
  }
  return fx;
}

/** A playstyle's habits in the body (since 0.36): a little more or less dealt, taken, dodge and crits. */
function styleBody(id?: string): Partial<BFighter> {
  const st = styleOf(id);
  if (!st) return {};
  return { style: st.id, dealt: st.body.dealt ?? 1, taken: st.body.taken ?? 1, dodge: st.body.dodge ?? 0, crit: 0.04 + (st.body.crit ?? 0) };
}

/** A style's turn when they're low: onslaught hits harder, a fortress digs in. */
function styleLow(f: BFighter, side: "dealt" | "taken"): number {
  const lo = styleOf(f.style)?.low;
  return lo && f.hp < lo.at ? (lo[side] ?? 1) : 1;
}

function fighterBase(foe: Foe, i: number, w: World, p: number, big: number): BFighter {
  return {
    id: `f${i}`,
    name: foe.name,
    side: "foe",
    power: p,
    hp: 100,
    max: 100,
    sta: 50 + big * 15,
    staMax: 50 + big * 15,
    spd: p * (foe.speed ?? 1),
    moves: foeMoves(foe, w),
    cd: {},
    used: [],
    st: [],
    ward: 0,
    dealt: 1,
    taken: 1,
    dodge: 0,
    regen: (foe.tags ?? []).includes("regen") ? 3 : 0,
    crit: 0.04,
    tags: foe.tags,
    ...styleBody(foe.style),
    ...(foe.phases?.length ? { phases: foe.phases.map((x) => ({ ...x })), boss: true } : {}),
    ...(foe.phase2 ? { half: { ...foe.phase2 }, boss: true } : {}),
  };
}

/** Starts a turn-based fight from the engine's opening. */
export function makeBattle(c: Ctx, foe: Foe, opts: FightOpts, o: Opening, resume: Resume): Battle {
  const { l, w } = c;
  const st = o.st;
  const me: BFighter = {
    id: "me",
    name: l.name,
    side: "me",
    power: o.me,
    hp: Math.max(1, st.hp),
    max: 100,
    sta: Math.max(10, Math.round(st.stamina)),
    staMax: Math.max(10, Math.round(st.stamina)),
    spd: o.mySpeed,
    // Since 0.36 a Tome Kingdom tome's bound pages come in on top of your move slots (tomes.ts).
    moves: [...loadout(l, w).map((m) => m.id), ...boundPages(l, c.tier())],
    cd: {},
    used: [],
    st: [],
    ward: Math.round(st.ward),
    dealt: st.dealt,
    taken: st.taken,
    dodge: st.dodge,
    regen: st.regen,
    crit: o.crit,
  };
  if (o.first) me.st.push({ id: "keen", t: 1 });
  // What your body brings in with it.
  if (l.conditions.some((x) => x.id === "bleeding")) me.st.push({ id: "bleed", t: 99, v: 2 });
  if (l.conditions.some((x) => x.id === "poisoned")) me.st.push({ id: "poison", t: 3, v: 3 });
  if (l.conditions.some((x) => x.id === "cursed")) me.noHeal = true;
  if (l.conditions.some((x) => x.id === "exhausted")) me.sta = Math.max(5, me.sta - 15);
  const main = fighterOf(foe, 0, w, st.foe);
  main.dodge = st.foeDodge ?? 0;
  main.ward = st.foeWard ?? 0;
  if (st.foeCursed) main.noHeal = true;
  if (st.foeStun > 0) main.st.push({ id: "stunned", t: st.foeStun });
  const f: BFighter[] = [me, main];
  (opts.more ?? []).forEach((x, i) => f.push(fighterOf(x, i + 1, w)));
  // Your team, if it's a real fight: two at most, at their own strength. A duel (or your mirror) is one on one.
  if (!opts.spar && !opts.universal && foe.kind !== "mirror" && opts.scenario?.kind !== "duel" && !opts.formal)
    teamOf(l)
      .sort((a, b) => (b.tier ?? 1) - (a.tier ?? 1))
      .slice(0, 2)
      .forEach((p, i) => {
        const pow = Math.max(20, (p.power ?? [0, 25, 60, 110, 180, 270, 380, 520, 700, 950, 1300][Math.min(10, p.tier ?? 1)]) * 0.9);
        f.push({ id: `a${i}`, name: p.name, side: "ally", power: pow, hp: 100, max: 100, sta: 50, staMax: 50, spd: pow, moves: ["strike", "heavy", "guard", "energy-blast"], cd: {}, used: [], st: [], ward: 0, dealt: 1, taken: 1, dodge: 0, regen: 0, crit: 0.04 });
      });
  // One of a yielded god's people (since 0.33), in any real fight but a duel, your mirror or a god's own, at a little
  // under half your power: the promise made when the god yielded.
  const beside = godsBeside(l);
  if (beside.length && !opts.spar && foe.kind !== "mirror" && opts.scenario?.kind !== "duel" && !opts.formal && !(foe.tags ?? []).includes("divine")) {
    const god = beside[(l.wins + l.losses) % beside.length];
    const b = peopleOf(god)[0];
    if (b) {
      const pow = Math.max(20, o.me * 0.45);
      f.push({ id: "g0", name: b.name.replace(/^The /, "the ").replace(/^A /, "a "), side: "ally", power: pow, hp: 100, max: 100, sta: 60, staMax: 60, spd: pow, moves: ["strike", "heavy", "guard", "energy-blast"], cd: {}, used: [], st: [], ward: 0, dealt: 1, taken: 1, dodge: 0, regen: 0, crit: 0.05 });
    }
  }
  const sc = opts.scenario;
  if (sc?.kind === "defend") f.push({ id: "ward", name: sc.ward ?? "the one you're guarding", side: "ally", still: true, power: Math.max(10, o.me * 0.6), hp: 100, max: 100, sta: 0, staMax: 0, spd: 0, moves: [], cd: {}, used: [], st: [], ward: 0, dealt: 1, taken: 0.7, dodge: 0, regen: 0, crit: 0 });
  if (foe.kind === "mirror") {
    // An exact copy of you: your moves, your speed, your skills' edge.
    main.moves = [...me.moves];
    Object.assign(main, { dealt: me.dealt, taken: me.taken, dodge: me.dodge, regen: me.regen, crit: me.crit, spd: me.spd, sta: me.sta, staMax: me.staMax, mirror: true });
    if (has(me, "keen")) main.st.push({ id: "keen", t: 1 });
  } else if ((foe.tags ?? []).includes("divine") && opts.universal) {
    // A god meets you as you are (since 0.28): as hard to hurt as your skills make you, with half your skills'
    // edge in their blows, landing at least GOD_SURE of the time however well you dodge, never held fast or caught
    // in a stopped moment; neither of you loses more than BOSS_HIT to one blow, and near a god your wounds close
    // at half speed. (Over four god fights saved from the bot's lives: 37% to 79% your way, 8 or 9 turns each.) Found replaying god fights from the
    // bot's lives: with your skills' edge (×3.6 to ×4.4 damage, 0.4 taken, 24 health back a turn, 80% crits)
    // against a god with none, and the god held still, you won all 200 and walked off at 86 health.
    Object.assign(main, { taken: Math.min(main.taken, me.taken), dealt: Math.max(main.dealt, 1 + Math.max(0, me.dealt - 1) * 0.5), crit: Math.max(main.crit, me.crit * 0.5), sta: Math.max(main.sta, me.sta), staMax: Math.max(main.staMax, me.staMax), godly: true });
    if (main.st.some((x) => x.id === "stunned")) {
      main.st = main.st.filter((x) => x.id !== "stunned");
      st.rounds.push(`${foe.name} shrugs off your opening.`);
    }
    me.regen *= GOD_MEND;
    me.cap = BOSS_HIT;
    st.rounds.push(`${foe.name} is as hard to hurt as you are, hits with half your skills' edge, finds you however well you dodge, and won't be held or stopped.`);
    st.rounds.push(`No one blow takes more than ${BOSS_HIT} from either of you, and near a god your wounds close at half speed.`);
  } else if (foe.rose) {
    // Someone who rose to meet you (since 0.29) came ready: RISE_EDGE of your toughness and of your skills' edge.
    // (Found by the playtest bot: at their own power, grown lives won every fight and lost no health.)
    Object.assign(main, {
      taken: Math.min(main.taken, 1 - (1 - me.taken) * RISE_EDGE),
      dealt: Math.max(main.dealt, 1 + Math.max(0, me.dealt - 1) * RISE_EDGE),
      crit: Math.max(main.crit, me.crit * RISE_EDGE),
      dodge: Math.max(main.dodge, me.dodge * RISE_EDGE),
      regen: Math.max(main.regen, me.regen * RISE_EDGE),
      ward: Math.max(main.ward, me.ward * RISE_EDGE),
      sta: Math.max(main.sta, me.sta),
      staMax: Math.max(main.staMax, me.staMax),
    });
    if (main.st.some((x) => x.id === "stunned")) main.st = main.st.filter((x) => x.id !== "stunned");
    st.rounds.push(`${cap(foe.name)} came ready for you: as hard to hurt as you, with your edge, and your opening doesn't catch them.`);
  } else if (foe.abilities?.length) {
    // Their skills work for them as yours do for you.
    const n = foe.abilities.length;
    main.dealt *= 1 + Math.min(0.45, n * 0.06);
    main.taken *= 1 - Math.min(0.3, n * 0.04);
    main.crit += Math.min(0.08, n * 0.01);
  }
  const kind: Scenario = opts.spar ? "spar" : sc?.kind ?? (opts.ambush ? "ambush" : main.boss ? "boss" : opts.waves?.length ? "waves" : "duel");
  const b: Battle = {
    title: opts.title ?? `Fight: ${foe.name}`,
    kind,
    ...(opts.terrain && TERRAIN[opts.terrain] ? { terrain: opts.terrain } : {}),
    turn: 0,
    max: Math.max(10, (opts.rounds ?? 6) * 2),
    f,
    log: [],
    foe,
    opts,
    waves: (opts.waves ?? []).map((x, i) => fighterOf(x, 10 + i, w)),
    resume,
    start: o.start,
    hits: [],
    notes: [...st.notes],
    me0: o.me,
    myT: o.myT,
    foeT: o.foeT,
    uni: o.uni,
  };
  for (const r of st.rounds) say(b, r);
  if (b.terrain) say(b, `${TERRAIN[b.terrain].name}: ${TERRAIN[b.terrain].note}`);
  if (kind === "ambush") {
    say(b, `${cap(foe.name)} came at you before you were ready.`, "bad");
    me.sta = Math.max(5, me.sta - 10);
  }
  if (kind === "defend") say(b, `Keep ${sc?.ward ?? "them"} alive: if they fall, you've lost.`);
  if (kind === "chase") say(b, `${cap(foe.name)} runs for it. Catch them before they get clear: slow them, hold them, or end it fast.`);
  if (kind === "firstblood") say(b, "First blood: whoever drops below 70 first has lost.");
  if (kind === "hold") {
    b.holdTo = sc?.turns ?? 5;
    say(b, `Hold out for ${b.holdTo} turns.`);
  }
  if (opts.formal) say(b, "A formal duel: nobody runs, and nobody helps.");
  // How you came in (since 0.28).
  if (opts.edge?.foeHp) {
    main.hp = Math.min(main.hp, opts.edge.foeHp);
    say(b, `You got the first blow in unseen: ${foe.name} starts at ${opts.edge.foeHp}.`, "good");
  }
  if (opts.edge?.keen) addStatus(me, "keen", 2);
  if (opts.edge?.slowed) addStatus(main, "slowed", 2);
  // What they're like: a word first, then how they open.
  const nat = main.nature ? NATURES[main.nature] : undefined;
  if (nat && kind !== "spar") {
    const known = foe.who ? l.people.find((p) => p.id === foe.who) : undefined;
    say(b, `${cap(foe.name)} (${nat.name.toLowerCase()}): ${greeting(foe.name, known, nat.id)}`);
    if (nat.opener === "bow") {
      say(b, `${cap(foe.name)} bows before the first blow and gives you the first move.`);
      addStatus(me, "keen", 1);
    } else if (nat.opener === "trick" && !opts.edge?.foeHp && !opts.formal) {
      addStatus(me, "poison", 3, 3);
      say(b, `${cap(foe.name)} flicks a needle at you before it starts. Poisoned.`, "bad");
    } else if (nat.opener === "rush") {
      addStatus(main, "hasted", 1);
      say(b, `${cap(foe.name)} rushes straight in.`, "bad");
    } else if (nat.opener === "taunt") addStatus(main, "roused", 2, 0.1);
  }
  if (b.waves.length) say(b, `${b.waves.length + 1} of them, one after another.`);
  if (st.over) b.over = st.over;
  else {
    // An ambush: they get a free turn before you can move.
    if (kind === "ambush") for (const x of f.filter((x) => x.side === "foe")) act(c, b, x, pick(c, b, x));
    plan(c, b);
  }
  return b;
}

// ------------------------------------------------------------------ helpers

const has = (f: BFighter, id: StatusId) => f.st.some((s) => s.id === id && s.t > 0);
const val = (f: BFighter, id: StatusId) => f.st.filter((s) => s.id === id && s.t > 0).reduce((a, s) => a + (s.v ?? 0), 0);
const living = (b: Battle, side: "foe" | "friend") => b.f.filter((x) => !x.out && (side === "foe" ? x.side === "foe" : x.side !== "foe"));
const enemiesOf = (b: Battle, f: BFighter) => living(b, f.side === "foe" ? "friend" : "foe");
const meOf = (b: Battle) => b.f[0];

function say(b: Battle, text: string, tone?: Tone) {
  b.log.push({ t: b.turn, text, ...(tone ? { tone } : {}) });
  if (b.log.length > 80) b.log.splice(0, b.log.length - 80);
}

function addStatus(f: BFighter, id: StatusId, t: number, v?: number) {
  const s = f.st.find((x) => x.id === id);
  if (s) {
    s.t = Math.max(s.t, t);
    if (v !== undefined) s.v = Math.max(s.v ?? 0, v);
  } else f.st.push({ id, t, ...(v !== undefined ? { v } : {}) });
}

export function speedOf(f: BFighter): number {
  let s = f.spd;
  if (has(f, "hasted")) s *= 1.5;
  if (has(f, "slowed")) s *= 0.6;
  if (has(f, "crushed")) s *= 0.6;
  return s;
}

const DISABLE: StatusId[] = ["bound", "stunned", "stopped"];
const FAR_SCHOOLS: School[] = ["spell", "time", "space", "gravity", "erasure", "seams", "ending", "unmaking", "margin", "star", "hunger", "seal", "divine", "tome"];

/** The move as this fighter uses it (yours at your level of it). */
export function moveOf(c: Ctx, f: BFighter, id: string): Move | undefined {
  const basic = BASICS.find((m) => m.id === id);
  if (basic) return basic;
  if (f.side === "me" || f.mirror) return moveDef(id, c.l, c.w);
  if (id.startsWith("tech:")) {
    const t = c.w.techs.find((x) => x.id === id.slice(5));
    return t ? techMove(t, 60) : undefined;
  }
  return moveDef(id);
}

/** Why a fighter can't use a move now, or true. */
export function usable(c: Ctx, b: Battle, f: BFighter, m: Move): true | string {
  if ((f.cd[m.id] ?? 0) > 0) return `Ready in ${f.cd[m.id]} turn${f.cd[m.id] === 1 ? "" : "s"}`;
  if (m.once && f.used.includes(m.id)) return "Once a fight";
  if (m.cost > f.sta) return "Not enough stamina";
  if (has(f, "silenced") && FAR_SCHOOLS.includes(m.school)) return "Unmade: your spells and far arts won't come";
  if (m.sight && f.side === "me" && !canSee(c.l)) return "Needs eyes that can see";
  if (m.special === "subdue") {
    const t = enemiesOf(b, f)[0];
    if (!t || enemiesOf(b, f).every((x) => x.hp > x.max * 0.3)) return "Only when they're under 30%";
  }
  if (m.special === "flee" && b.opts.spar) return "It's a spar: just lose";
  return true;
}

/** Can this fighter act this turn? */
const blocked = (f: BFighter) => has(f, "bound") || has(f, "stopped") || has(f, "stunned");

// ------------------------------------------------------------------ choosing (foes, allies, and Auto)

/** The move a fighter picks: foes and allies always, you on Auto. */
export function pick(c: Ctx, b: Battle, f: BFighter): { move: string; target: string } {
  if (f.charge) return { ...f.charge };
  const foes = enemiesOf(b, f);
  if (!foes.length) return { move: "guard", target: f.id };
  const nat = f.side === "foe" && f.nature ? NATURES[f.nature] : undefined;
  // Some run when it turns (since 0.28): the craven, the greedy (who pay to stop), anyone you're chasing.
  if (f.side === "foe" && !f.boss && !b.opts.formal && b.kind !== "spar" && !blocked(f)) {
    const run = b.kind === "chase" ? b.turn >= 1 && c.chance(0.45) : !!nat && nat.flee > 0 && f.hp < nat.flee && c.chance(0.7);
    if (run) return { move: nat?.id === "greedy" && b.kind !== "chase" ? "yield" : "flee", target: f.id };
  }
  // Foes go for you most of the time; in a defence, often for whoever you're keeping alive.
  const ward = foes.find((x) => x.id === "ward");
  let target = f.side === "foe" ? (ward && c.chance(0.35 * (nat?.bias.ward ?? 1)) ? ward : c.chance(0.72) ? (foes.find((x) => x.side === "me") ?? foes[0]) : foes[Math.floor(c.rand() * foes.length)]) : [...foes].sort((a, z) => a.hp - z.hp)[0];
  if (target.still && f.side !== "foe") target = foes.find((x) => !x.still) ?? target;
  // A wind-up worth guarding against is one aimed at you by someone who can hurt you. (Found by the playtest bot,
  // since 0.29: foes guarded every time a weak follower of yours wound up a heavy blow, and never struck back.)
  const charging = foes.some((x) => x.charge && x.charge.target === f.id && x.power >= f.power * 0.5);
  const strongest = Math.max(...foes.map((x) => x.power));
  // Foes catch their breath too (focus), so a long fight doesn't starve only one side.
  const opts = [...new Set([...f.moves, "strike", "guard", "focus", ...(f.side === "me" ? ["read", "subdue"] : f.mirror ? ["read"] : ["heavy"])])];
  let best = { move: "strike", s: -99 };
  for (const id of opts) {
    const m = moveOf(c, f, id);
    if (!m || usable(c, b, f, m) !== true) continue;
    let s = 0;
    const dmg = (m.power ?? 0) * (m.hits ?? 1) * (m.target === "foes" ? Math.max(1, foes.length * 0.8) : 1);
    if (dmg) {
      // A move they've read is worth less: the picker rotates (since 0.29).
      s = dmg * (m.sure ? 1.15 : 1) * (m.pierce && (target.ward > 0 || has(target, "guard")) ? 1.3 : 1) * Math.max(READ_FLOOR, 1 - READ_SOFT * 1.5 * (f.habit?.[id] ?? 0));
      const est = 24 * Math.pow(f.power / Math.max(1, target.power), 0.9) * dmg;
      if (est >= target.hp) s += 3;
      if (m.charge) s *= charging || foes.some((x) => has(x, "foresight")) ? 0.6 : 0.85;
    }
    switch (m.special) {
      case "guard":
        s = charging ? 6 : f.hp < 30 ? 1.4 : 0.3;
        break;
      case "focus":
        s = f.sta < 15 ? 5 : 0.1;
        break;
      case "read":
        s = b.turn <= 1 && !has(target, "marked") ? 1.2 : 0.2;
        break;
      case "flee":
        s = -5;
        break;
      case "subdue":
        s = b.opts.alive ? 12 : -2;
        break;
      case "stop":
        s = strongest > f.power * 0.9 || foes.length > 1 ? 5.5 : 2;
        break;
      case "final":
        s = target.hp <= target.max * 0.35 || target.power <= f.power * 1.25 ? 9 : 1.5;
        break;
      case "lastpage":
        s = target.hp <= target.max * 0.3 ? 9 : -1;
        break;
      case "rewind":
        s = (f.lostLast ?? 0) > 25 ? 5 : -1;
        break;
      case "rewrite":
        s = charging ? 7 : 1.2;
        break;
      case "release":
        s = strongest > f.power * 0.8 ? 6 : 0.5;
        break;
      case "absorb":
        s += f.side === "me" ? 0.8 : 0;
        break;
    }
    if (m.heal) s = Math.max(s, ((f.max - f.hp) / 18) * (f.noHeal ? 0 : 1));
    if (nat && s > 0) {
      if (m.charge || id === "heavy") s *= nat.bias.heavy ?? 1;
      if (m.special === "guard") s *= nat.bias.guard ?? 1;
      if ((m.on ?? []).some(([sid]) => sid === "bleed" || sid === "burn" || sid === "poison")) s *= nat.bias.dot ?? 1;
    }
    if (m.ward) s = Math.max(s, f.ward < 10 ? 1.2 + (charging ? 2 : 0) : 0.2);
    // A playstyle leans on its kind of move (since 0.36, styles.ts).
    const sty = styleOf(f.style);
    if (sty && s > 0) {
      const B = sty.bias;
      const on = m.on ?? [];
      if (m.charge || id === "heavy" || (m.power ?? 0) * (m.hits ?? 1) >= 1.8) s *= B.heavy ?? 1;
      if (m.special === "guard" || m.ward) s *= B.guard ?? 1;
      if (on.some(([sid]) => sid === "bleed" || sid === "burn" || sid === "poison")) s *= B.dot ?? 1;
      if (m.target === "foes") s *= B.aoe ?? 1;
      if (on.some(([sid]) => !STATUS[sid].good && sid !== "bleed" && sid !== "burn" && sid !== "poison")) s *= B.debuff ?? 1;
      if (m.target === "self" && (m.self?.length ?? 0) > 0) s *= (B.buff ?? 1) * (sty.id === "sovereign" && b.turn <= 1 ? 1.6 : 1);
      if (m.heal) s *= B.heal ?? 1;
      if (m.quick) s *= B.quick ?? 1;
      if (m.sure) s *= B.sure ?? 1;
      // An executioner saves the biggest blow for when you're low.
      if (sty.id === "executioner" && (m.power ?? 0) * (m.hits ?? 1) >= 1.6) s *= target.hp <= target.max * 0.35 ? 2.2 : 0.6;
    }
    for (const [sid] of m.self ?? []) s += has(f, sid) ? -1 : STATUS[sid].good ? 1.2 + (b.turn <= 2 ? 0.6 : 0) : -0.4;
    for (const [sid] of m.on ?? []) s += has(target, sid) ? 0.1 : 1.1;
    s += c.rand() * 0.6;
    if (s > best.s) best = { move: id, s };
  }
  const m = moveOf(c, f, best.move);
  return { move: best.move, target: m?.target === "self" ? f.id : target.id };
}

/** What each foe means to do this turn, and whether you can see it. */
export function plan(c: Ctx, b: Battle) {
  const { l } = c;
  const me = meOf(b);
  b.read = has(me, "foresight") || l.skills.fightiq >= 45 || Math.max(...Object.values(l.senses)) >= 60 || l.will.awake.includes("sense");
  for (const f of b.f) if (f.side === "foe" && !f.out) f.intent = pick(c, b, f);
}

// ------------------------------------------------------------------ a turn

/** One turn: your move, then everyone's, fastest first. */
export function turn(c: Ctx, b: Battle, moveId: string, targetId?: string): true | string {
  if (b.over) return "The fight is over";
  const me = meOf(b);
  let mine: { move: string; target: string };
  if (blocked(me)) mine = { move: "wait", target: me.id };
  else {
    const m = moveOf(c, me, moveId);
    if (!m || (!BASICS.includes(m) && !me.moves.includes(m.id))) return "You don't carry that move";
    const ok = usable(c, b, me, m);
    if (ok !== true) return ok;
    const foes = enemiesOf(b, me);
    const t = m.target === "self" ? me : (foes.find((x) => x.id === targetId) ?? foes.find((x) => !x.still) ?? foes[0]);
    mine = { move: m.id, target: t?.id ?? me.id };
  }
  b.turn++;
  for (const f of b.f) f.turnHp = f.hp;
  const queue: { f: BFighter; move: string; target: string; extra?: boolean }[] = [{ f: me, ...mine }];
  for (const f of b.f) {
    if (f.side === "me" || f.out || f.still) continue;
    const p = f.side === "foe" && f.intent ? f.intent : pick(c, b, f);
    queue.push({ f, ...p });
  }
  // Far faster than you: two moves to your one.
  const mySpd = speedOf(me);
  for (const q of [...queue]) if (q.f.side === "foe" && speedOf(q.f) >= mySpd * 2 && !q.f.charge) queue.push({ f: q.f, move: "strike", target: me.id, extra: true });
  // Close in speed, who goes first is a toss-up (within 3%).
  const jitter = new Map(b.f.map((f) => [f.id, 0.97 + c.rand() * 0.06]));
  const pri = (q: (typeof queue)[number]) => {
    const m = q.move === "wait" ? undefined : moveOf(c, q.f, q.move);
    return (m?.quick ? 1e15 : 0) + speedOf(q.f) * jitter.get(q.f.id)! - (q.extra ? 1e14 : 0);
  };
  queue.sort((a, z) => pri(z) - pri(a));
  b.acted = [];
  for (const q of queue) {
    if (b.over) break;
    if (q.f.out) continue;
    b.acted.push(q.f.id);
    if (q.move === "wait") {
      say(b, has(me, "stopped") ? "Your second isn't moving. You can't do a thing." : has(me, "bound") ? "You're held fast and can't act." : "You're stunned and lose the turn.", "bad");
      continue;
    }
    act(c, b, q.f, q, q.extra);
    check(b);
  }
  if (!b.over) endOfTurn(b);
  if (!b.over) plan(c, b);
  return true;
}

/** What a foe does when its move won't come: any move falls back to a strike, a strike to a guard, and a guard to nothing (so it always ends). */
export const fallbackOf = (move: string): string | null => (move === "guard" ? null : move === "strike" ? "guard" : "strike");

/** Plays the rest of the fight out with moves picked for you. */
export function auto(c: Ctx, b: Battle) {
  for (let i = 0; i < 200 && !b.over; i++) {
    const me = meOf(b);
    const p = blocked(me) ? { move: "strike", target: "" } : pick(c, b, me);
    if (turn(c, b, p.move, p.target) !== true) turn(c, b, "guard", me.id);
  }
}

function act(c: Ctx, b: Battle, f: BFighter, q: { move: string; target: string }, extra?: boolean) {
  const who = f.side === "me" ? "You" : cap(f.name);
  if (has(f, "stopped")) {
    say(b, `${who} ${f.side === "me" ? "are" : "is"} held in a second that isn't moving.`);
    return;
  }
  if (has(f, "bound")) {
    say(b, `${who} ${f.side === "me" ? "are" : "is"} held fast.`);
    if (f.charge) {
      say(b, `${f.side === "me" ? "Your" : `${cap(f.name)}'s`} wind-up comes to nothing.`);
      delete f.charge;
    }
    return;
  }
  if (has(f, "stunned")) {
    f.st = f.st.filter((s) => s.id !== "stunned");
    say(b, `${who} ${f.side === "me" ? "lose" : "loses"} the turn, stunned.`);
    if (f.charge) delete f.charge;
    return;
  }
  if (q.move === "yield" && f.side === "foe") {
    const purse = Math.max(5, Math.round(f.power / 20));
    c.l.money += purse;
    say(b, `${cap(f.name)} throws down a purse (${purse} gold) and backs away: “Enough! It's yours.”`, "good");
    f.out = true;
    b.yielded = true;
    return;
  }
  const m = moveOf(c, f, q.move);
  if (!m) return;
  if (usable(c, b, f, m) !== true && !f.charge) {
    // A foe whose move isn't ready any more strikes instead, or, too winded even to strike, guards and gets its breath back.
    // (Found by replaying a god fight: a god out of stamina asked for a strike it couldn't pay for, again and again, until the stack ran out.)
    if (f.side === "me") return;
    const next = fallbackOf(q.move);
    if (!next) return;
    return act(c, b, f, { move: next, target: next === "guard" ? f.id : q.target });
  }
  // A wind-up: this turn it gathers, next turn it lands.
  if (m.charge && !f.charge) {
    f.charge = { move: m.id, target: q.target };
    f.sta -= m.cost;
    say(b, `${who} ${f.side === "me" ? "wind" : "winds"} up ${m.name}${f.side === "me" ? "" : ". Everyone can see it coming"}.`, f.side === "foe" ? "bad" : undefined);
    return;
  }
  const releasing = !!f.charge;
  if (releasing) delete f.charge;
  else f.sta -= m.cost;
  f.sta = Math.max(0, f.sta);
  if (m.cd) f.cd[m.id] = m.cd + 1;
  if (m.once) f.used.push(m.id);
  if (f.side === "me") {
    if (m.life) {
      c.l.flags.lifespan = Math.round(((c.l.flags.lifespan ?? 0) - m.life) * 100) / 100;
      if (!b.notes.includes(`life:${m.id}`)) b.notes.push(`life:${m.id}`);
    }
    const xp = (c.l.moves ??= { eq: [], learned: [], xp: {} }).xp;
    const was = moveLv(c.l, m.id);
    xp[m.id] = (xp[m.id] ?? 0) + (enemiesOf(b, f).some((x) => x.power > f.power) ? 2 : 1);
    const now = moveLv(c.l, m.id);
    if (now > was && !BASICS.includes(m)) say(b, now >= 10 ? `${m.name} awakened: mastery 10. It will never be the same move again.` : `${m.name}: mastery ${now}.`, "power");
  }
  // Habits (since 0.29): a move used again and again gets read; using another lets the rest recover.
  if (m.power) {
    const h = (f.habit ??= {});
    for (const k of Object.keys(h)) if (k !== m.id) h[k] = Math.max(0, h[k] - 1);
    h[m.id] = (h[m.id] ?? 0) + 1;
    if (h[m.id] === 3) {
      const other = enemiesOf(b, f)[0];
      if (f.side === "me" && other) say(b, `${cap(other.name)} has your ${m.name} figured out: it lands less often, and softer, each time you use it in a row. Change it up.`, "bad");
      else if (f.side === "foe") say(b, `You've read ${f.name}'s ${m.name}: it's coming less often, and softer.`, "good");
    }
  }
  if (has(f, "silenced") && FAR_SCHOOLS.includes(m.school)) {
    say(b, `${who} reached for ${m.name}, and nothing came: unmade.`);
    return;
  }
  const foes = enemiesOf(b, f);
  let target = b.f.find((x) => x.id === q.target && !x.out) ?? (m.target === "self" ? f : foes.find((x) => !x.still) ?? foes[0]);
  if (!target) return;
  if (m.target !== "self" && target.side === f.side && f.side !== "me") target = foes[0];
  // Turned around: the blow comes back on whoever threw it.
  if (has(f, "turned") && m.power) {
    f.st = f.st.filter((s) => s.id !== "turned");
    say(b, `${who}'s ${m.name} turns around in the air and lands on ${f.side === "me" ? "you" : "them"}.`, f.side === "foe" ? "good" : "bad");
    hit(c, b, f, f, m, 1);
    return;
  }
  const name = extra ? "a second blow, too fast to see" : m.name;
  // Special moves first.
  switch (m.special) {
    case "guard":
      addStatus(f, "guard", 1);
      f.sta = Math.min(f.staMax, f.sta + 8);
      say(b, `${who} ${f.side === "me" ? "guard" : "guards"}.`);
      return;
    case "focus":
      f.sta = Math.min(f.staMax, f.sta + 25);
      addStatus(f, "roused", 2, 0.15);
      say(b, `${who} ${f.side === "me" ? "gather yourself" : "gathers itself"}: stamina back.`);
      return;
    case "read":
      addStatus(f, "foresight", 2);
      addStatus(target, "marked", 2);
      say(b, `${who} ${f.side === "me" ? "watch" : "watches"} ${target.side === "me" ? "you" : target.name}, and ${f.side === "me" ? "see" : "sees"} the opening.`);
      return;
    case "flee": {
      if (f.side === "foe") {
        // A foe running: easier when they're quicker, much harder when slowed or held.
        const quick = speedOf(f) > speedOf(meOf(b)) * 1.1;
        const odds = Math.min(0.9, 0.45 + (quick ? 0.2 : 0) + (has(f, "hasted") ? 0.15 : 0) - (has(f, "slowed") || has(f, "crushed") ? 0.35 : 0) - (has(f, "marked") ? 0.1 : 0));
        if (c.chance(odds)) {
          f.out = true;
          b.escaped = true;
          say(b, `${cap(f.name)} ran for it and got away.`, "bad");
        } else say(b, `${cap(f.name)} tried to run. You cut them off.`, "good");
        return;
      }
      const faster = foes.some((x) => speedOf(x) > speedOf(f) * 1.1);
      const odds = Math.min(0.95, 0.4 + c.l.skills.fightiq / 300 + (has(f, "hasted") ? 0.2 : 0) + (has(f, "elsewhere") ? 0.3 : 0) - (faster ? 0.2 : 0));
      if (c.chance(odds)) {
        say(b, "You broke away and got clear.", "bad");
        b.over = "lost";
        b.notes.push("You broke away.");
      } else say(b, "You tried to break away. They cut you off.", "bad");
      return;
    }
    case "subdue":
      say(b, `You pinned ${target.name} and held them until they gave up.`, "good");
      target.out = true;
      target.hp = Math.max(1, target.hp);
      b.subdued = true;
      return;
    case "stop": {
      const n = Math.max(2, Math.round(2 * (f.side === "me" ? 1 + (moveLv(c.l, m.id) >= 10 ? 0.5 : 0) : 1)));
      for (const x of foes) if (!x.still && !x.godly) addStatus(x, "stopped", n + (b.acted?.includes(x.id) ? 1 : 0));
      say(b, `${who} ${f.side === "me" ? "hold" : "holds"} the second still. Nothing else moves for ${n} turns.`, "power");
      for (const x of foes) if (x.godly) say(b, `${cap(x.name)} won't be stopped.`);
      return;
    }
    case "rewind": {
      const back = f.lostLast ?? 0;
      f.hp = Math.min(f.max, f.hp + back);
      f.st = f.st.filter((s) => STATUS[s.id].good);
      for (const [sid, t, v] of m.self ?? []) addStatus(f, sid, t, v);
      say(b, back > 0 ? `${who} ${f.side === "me" ? "take" : "takes"} the last turn back: +${Math.round(back)} health, and the harm it left is gone.` : `${who} turned back a turn that had cost nothing.`, "power");
      return;
    }
    case "rewrite":
      if (target.charge) say(b, `In the margin: ${target.name}'s ${moveOf(c, target, target.charge.move)?.name ?? "wind-up"} never happens.`, "power");
      else say(b, `In the margin: whatever ${target.side === "me" ? "you" : target.name} meant to do next never happens.`, "power");
      delete target.charge;
      addStatus(target, "stunned", 1 + (b.acted?.includes(target.id) ? 1 : 0));
      return;
    case "lastpage":
      if (target.hp <= target.max * 0.3) {
        say(b, `${who} ${f.side === "me" ? "turn" : "turns"} to the last page. ${cap(target.side === "me" ? "your" : `${target.name}'s`)} story ends here.`, "power");
        endFighter(b, target, true);
      } else say(b, `${who} turned to the last page, but ${target.side === "me" ? "your" : `${target.name}'s`} story isn't ready to end.`);
      return;
    case "release":
      addStatus(f, "roused", 99, 0.8);
      addStatus(f, "hasted", 99);
      say(b, `${who} ${f.side === "me" ? "loosen" : "loosens"} the seal a little. The air changes.`, "power");
      return;
    case "final": {
      if (target.hp <= target.max * 0.35 || target.power <= f.power * 1.25) {
        say(b, `${who} ${f.side === "me" ? "decide" : "decides"} that ${target.side === "me" ? "you are" : `${target.name} is`} finished. ${target.side === "me" ? "You are" : "They are"}.`, "death");
        endFighter(b, target, true);
        return;
      }
      break;
    }
    case "absorb":
      if (f.side === "me") b.took = true;
      break;
  }
  // Buffs on yourself, a ward, healing.
  for (const [sid, t, v] of m.self ?? []) addStatus(f, sid, t, v);
  if (m.ward) f.ward += m.ward;
  if (m.heal) {
    if (f.noHeal || has(f, "poison") || has(f, "seamed")) say(b, `${who} tried to mend, and couldn't.`);
    else {
      const h = Math.min(f.max - f.hp, m.heal * (f.side === "me" ? levelMult(moveLv(c.l, m.id)) : 1));
      f.hp += h;
      say(b, `${who} ${f.side === "me" ? "use" : "uses"} ${name}: +${Math.round(h)} health.`, "good");
    }
  }
  if (m.target === "self") {
    if (!m.heal) say(b, `${who} ${f.side === "me" ? "use" : "uses"} ${name}.`);
    return;
  }
  const targets = m.target === "foes" ? foes.filter((x) => !x.still || f.side === "foe") : [target];
  for (const t of targets) {
    if (t.out) continue;
    if (has(t, "elsewhere")) {
      say(b, `${who} ${f.side === "me" ? "use" : "uses"} ${name}, but ${t.side === "me" ? "you weren't" : `${t.name} wasn't`} there.`);
      continue;
    }
    let landed = true;
    if (m.power) landed = hit(c, b, f, t, m, m.hits ?? 1, name);
    else say(b, `${who} ${f.side === "me" ? "use" : "uses"} ${name} on ${t.side === "me" ? "you" : t.name}.`);
    if (landed && !t.out) {
      if (m.strip) {
        const had = t.st.filter((s) => STATUS[s.id].good).length + (t.ward > 0 ? 1 : 0);
        t.st = t.st.filter((s) => !STATUS[s.id].good);
        t.ward = 0;
        if (had) say(b, `Everything holding ${t.side === "me" ? "you" : t.name} up is wiped away.`);
      }
      for (const [sid, tt, v, ch] of m.on ?? []) {
        if (ch !== undefined && ch < 1 && !c.chance(ch)) continue;
        if (sid === "bleed" && t.side === "me" && c.l.abilities.some((a) => a.id === "nobleed")) continue;
        if (t.godly && (sid === "bound" || sid === "stopped")) {
          say(b, `${cap(t.name)} won't be ${sid === "bound" ? "held" : "stopped"}.`);
          continue;
        }
        addStatus(t, sid, tt + (DISABLE.includes(sid) && b.acted?.includes(t.id) ? 1 : 0), v);
        say(b, `${t.side === "me" ? "You're" : `${cap(t.name)} is`} ${STATUS[sid].name.toLowerCase()}${tt > 1 && tt < 99 ? ` for ${tt} turns` : ""}.`, t.side === "me" ? "bad" : undefined);
        if ((sid === "stunned" || sid === "bound" || sid === "stopped") && t.charge) {
          say(b, `${t.side === "me" ? "Your" : `${cap(t.name)}'s`} wind-up is broken.`, t.side === "me" ? "bad" : "good");
          delete t.charge;
        }
      }
    }
  }
}

/**
 * The most one blow takes from a boss (a god, a Legend, anything with a second phase), since 0.28.
 * Found replaying a god fight 200 times: skills, gear, mastery and a lucky hit stacked to the full 100,
 * so a god, their second wind and their rising again each went down to one blow. Now each has to be fought through.
 * (With the rules below, the same god fight goes about 3 in 4 your way, over a dozen turns, and you end it at about a third of your health.)
 */
export const BOSS_HIT = 40;
// The limits on blows, dodge, mending and wards (since 0.29) live in core.ts: blowCap, DODGE_CAP, MEND_CAP, WARD_CAP.

/** How fast your wounds close near a god (since 0.28). */
export const GOD_MEND = 0.5;

/** However well you dodge, a god's blows land at least this often (since 0.28). */
export const GOD_SURE = 0.4;
/** Since 0.29: the share of your toughness and skills' edge a foe who rose to meet you brings. */
export const RISE_EDGE = 1;
/** Since 0.29, a move used again and again in a row gets read: each repeat lands this much less often (at most READ_CAP)... */
export const READ_ODDS = 0.07;
export const READ_CAP = 0.3;
/** ...and this much softer (never below READ_FLOOR of its strength). Using another move lets it recover. */
export const READ_SOFT = 0.08;
export const READ_FLOOR = 0.55;
/** Repeats of a move before this one: 0 the first time, 1 the second time in a row, and so on. */
export const readOf = (f: Pick<BFighter, "habit">, id: string) => Math.max(0, (f.habit?.[id] ?? 1) - 1);

/** Blows from one fighter at another. Returns whether any landed. */
function hit(c: Ctx, b: Battle, a: BFighter, d: BFighter, m: Move, hits: number, name = m.name): boolean {
  const who = a.side === "me" ? "You" : cap(a.name);
  const at = d.side === "me" ? "you" : d === a ? (a.side === "me" ? "yourself" : "itself") : d.name;
  const terrain = b.terrain ? TERRAIN[b.terrain] : undefined;
  let any = false;
  let total = 0;
  let crits = 0;
  for (let i = 0; i < hits && !d.out; i++) {
    const keen = has(a, "keen") || has(d, "marked") || m.sure || has(d, "stopped");
    const dodge = has(d, "stopped") || has(d, "weightless") ? 0 : d.dodge + val(d, "veil") + (has(d, "hasted") ? 0.05 : 0) + (has(d, "foresight") ? 0.15 : 0) - (has(d, "crushed") ? 0.15 : 0) + (terrain?.dodge ?? 0);
    const read = d === a ? 0 : readOf(a, m.id);
    const odds = Math.max(a.godly ? GOD_SURE : 0.08, Math.min(0.95, 0.55 + (0.6 * (a.power - d.power)) / (a.power + d.power) + (m.acc ?? 0) + (a.side === "me" ? c.l.skills.fightiq * 0.001 : 0) - dodge - (a.sta <= 0 ? 0.08 : 0) - Math.min(READ_CAP, READ_ODDS * read)));
    if (!keen && !c.chance(odds)) continue;
    any = true;
    let x = (a.side === "foe" ? c.w.body.dmg * 22 : 24) * Math.pow(a.power / Math.max(1, d.power), 0.9) * (0.8 + c.rand() * 0.4) * (m.power ?? 1);
    x *= a.dealt * (1 + val(a, "roused")) * Math.max(0.3, 1 - val(a, "hexed")) * (has(a, "weightless") ? 0.6 : 1) * (a.sta <= 0 ? 0.75 : 1);
    x *= d.taken * (1 + val(d, "sundered")) * styleLow(a, "dealt") * styleLow(d, "taken");
    if (read) x *= Math.max(READ_FLOOR, 1 - READ_SOFT * read);
    if ((a.side === "me" || a.mirror) && !BASICS.includes(m)) x *= levelMult(moveLv(c.l, m.id));
    // Since 0.30 every page your tome wrote is a little more of your element in its arts (tomeking.ts).
    if (a.side === "me" && (m.school === "art" || m.school === "tome") && c.w.id === "grimoire") x *= 1 + PAGE_EDGE * tomePages(c.l);
    if (terrain?.school?.includes(m.school)) x *= terrain.mult ?? 1;
    if (m.special === "seam" && has(d, "seamed")) x *= 2;
    if (has(d, "guard") && !m.pierce) x *= 0.45;
    if (has(d, "marked")) {
      x *= 1.5;
      d.st = d.st.filter((s) => s.id !== "marked");
    }
    if (c.chance(a.crit)) {
      x *= 1.7;
      crits++;
    }
    const raw = x;
    if (d.ward > 0 && !m.pierce) {
      const soak = Math.min(d.ward, x);
      d.ward -= soak;
      x -= soak;
    }
    x = Math.min(d.cap ?? (d.boss ? BOSS_HIT : blowCap(a.power, d.power)), x);
    // Far more than a body can take, from someone faster: a killing blow.
    if (d.side === "me" && raw >= 100 && !d.cap && speedOf(a) > speedOf(d) * 1.1 && !b.opts.spar) b.killed = true;
    d.hp -= x;
    total += x;
    if (d.side === "me") b.hits.push(x);
    if (m.drain && !a.noHeal) a.hp = Math.min(a.max, a.hp + x * m.drain);
    if (m.special === "seam") {
      d.noHeal = true;
      if (has(d, "seamed") && d.hp <= d.max * 0.35 && d.hp > 0) {
        say(b, `${who} cut along the seam, and ${at} came apart.`, "death");
        endFighter(b, d, true);
        return true;
      }
    }
    // Countering: whoever hits it gets one back.
    if (has(d, "counter") && d.hp > 0 && a !== d) {
      const back = Math.min(100, 24 * Math.pow(d.power / Math.max(1, a.power), 0.9) * val(d, "counter") * (0.8 + c.rand() * 0.4) * d.dealt);
      a.hp -= back;
      if (a.side === "me") b.hits.push(back);
      say(b, `${d.side === "me" ? "You answer" : `${cap(d.name)} answers`} it (−${Math.round(back)}).`);
    }
  }
  if (!any) say(b, `${who} ${a.side === "me" ? "use" : "uses"} ${name}, and ${at === "you" ? "you slip" : `${at} slips`} past it.`);
  else
    say(
      b,
      `${who} ${a.side === "me" ? "use" : "uses"} ${name} on ${at}${crits ? ": a perfect hit" : ""}${hits > 1 ? ` (${hits} blows)` : ""} (−${Math.round(total)}).`,
      d.side === "me" ? "bad" : a.side === "me" ? "good" : undefined,
    );
  if (d.hp <= 0) endFighter(b, d, false);
  return any;
}

/** A fighter at 0 health: a boss's next phase, or out of the fight. */
function endFighter(b: Battle, d: BFighter, sure: boolean) {
  if (d.side === "foe" && !sure && d.phases?.length) {
    const p = d.phases.shift()!;
    d.hp = Math.min(d.max, p.heal);
    d.power *= p.boost;
    d.spd *= p.boost;
    d.st = d.st.filter((s) => STATUS[s.id].good);
    if (p.moves) d.moves = [...new Set([...p.moves, ...d.moves])].slice(0, 9);
    delete d.charge;
    say(b, p.note, "power");
    return;
  }
  d.hp = Math.min(d.hp, 0);
  if (d.side === "me") {
    // The kind and the honourable won't finish someone who's down (since 0.28).
    const main = b.f[1];
    if (main && !main.out && main.side === "foe" && !main.boss && (main.nature === "kind" || main.nature === "honourable")) {
      d.hp = 1;
      b.spared = true;
      b.killed = false;
      say(b, `${cap(main.name)} stops: “That's enough.” You're beaten, and alive.`, "bad");
    }
    b.over = "lost";
    return;
  }
  d.out = true;
  if (d.side === "foe") say(b, `${cap(d.name)} falls.`, "good");
  else say(b, d.still ? `${cap(d.name)} falls. You couldn't keep them alive.` : `${cap(d.name)} is down and out of the fight.`, "bad");
  if (d.still) b.over = "lost";
}

/** Has one side won? */
function check(b: Battle) {
  if (b.over) return;
  const me = meOf(b);
  if (me.hp <= 0) {
    b.over = "lost";
    return;
  }
  if (b.kind === "firstblood") {
    if (me.hp < 70) {
      b.over = "lost";
      say(b, "First blood to them.", "bad");
      return;
    }
    if (b.f.some((x) => x.side === "foe" && x.hp < 70)) {
      b.over = "won";
      say(b, "First blood to you.", "good");
      return;
    }
  }
  if (!living(b, "foe").length) {
    const next = b.waves.shift();
    if (next) {
      b.f.push(next);
      say(b, `Another one comes: ${next.name}.`, "bad");
      return;
    }
    // In a chase, the one you were after getting clear is a loss.
    if (b.kind === "chase" && b.escaped && b.f[1].hp > 0) {
      b.over = "lost";
      say(b, `${cap(b.f[1].name)} got clean away.`, "bad");
      return;
    }
    b.over = "won";
  }
}

function endOfTurn(b: Battle) {
  const terrain = b.terrain ? TERRAIN[b.terrain] : undefined;
  for (const f of b.f) {
    if (f.out || f.still) continue;
    const who = f.side === "me" ? "You" : cap(f.name);
    let dot = 0;
    for (const id of ["burn", "bleed", "poison", "crushed"] as StatusId[]) if (has(f, id)) dot += val(f, id);
    if (dot > 0) {
      f.hp -= dot;
      if (f.side === "me") b.hits.push(dot);
      say(b, `${who} ${f.side === "me" ? "lose" : "loses"} ${Math.round(dot)} to ${f.st.filter((s) => ["burn", "bleed", "poison", "crushed"].includes(s.id)).map((s) => STATUS[s.id].name.toLowerCase()).join(" and ")}.`);
    }
    const heal = f.regen + val(f, "regen") + (f.side === "me" ? (terrain?.regen ?? 0) : 0);
    if (heal > 0 && f.hp > 0 && !f.noHeal && !has(f, "poison") && !has(f, "seamed")) f.hp = Math.min(f.max, f.hp + heal);
    // A doom that runs out lands.
    for (const s of f.st) if (s.id === "doom" && s.t === 1) {
      f.hp -= s.v ?? 20;
      say(b, `The bill comes due: ${who.toLowerCase() === "you" ? "you lose" : `${f.name} loses`} ${s.v ?? 20}.`, f.side === "me" ? "bad" : "good");
    }
    f.st = f.st.map((s) => ({ ...s, t: s.t >= 99 ? s.t : s.t - 1 })).filter((s) => s.t > 0);
    for (const k of Object.keys(f.cd)) f.cd[k] = Math.max(0, f.cd[k] - 1);
    f.sta = Math.min(f.staMax, f.sta + Math.max(0, 4 + (terrain?.breath ?? 0)));
    f.lostLast = Math.max(0, (f.turnHp ?? f.hp) - f.hp);
    // Beaten past half, some show what they really are.
    if (f.half && f.hp > 0 && f.hp <= 50) {
      const p = f.half;
      delete f.half;
      // One with lives still to come stops holding back, but doesn't heal as well: its next life is its second wind.
      if (!f.phases?.length) f.hp = Math.min(f.max, f.hp + p.heal);
      f.power *= p.boost;
      say(b, p.note, "power");
    }
    // A zealot near the end comes on harder (since 0.28).
    if (f.nature === "zealous" && !f.rallied && f.hp > 0 && f.hp < 40) {
      f.rallied = true;
      f.dealt *= 1.3;
      say(b, `${cap(f.name)} won't fall: they come on harder.`, "bad");
    }
    if (f.hp <= 0) endFighter(b, f, false);
  }
  check(b);
  if (!b.over && b.kind === "hold" && b.turn >= (b.holdTo ?? 5)) {
    b.over = "won";
    say(b, "You held. They pull back.", "good");
  }
  if (!b.over && b.turn >= b.max) {
    // Time's up: whoever came off better wins; ties go to you.
    const me = meOf(b);
    const foe = b.f[1];
    b.over = 100 - Math.max(0, foe.hp) >= b.start - Math.max(0, me.hp) ? "won" : "lost";
    say(b, `Time. ${b.over === "won" ? "You came off better." : "They came off better."}`);
  }
}

// ------------------------------------------------------------------ the end

/** The fight state the engine finishes with. */
export function finalState(b: Battle): FightState {
  const me = meOf(b);
  const main = b.f[1];
  const foesLeft = living(b, "foe").length + b.waves.length;
  const over = b.over ?? (foesLeft ? "lost" : "won");
  return {
    me: me.power,
    foe: main.power,
    hp: Math.max(0, Math.round(me.hp)),
    foeHp: Math.max(0, Math.round(main.hp)),
    taken: me.taken,
    dealt: me.dealt,
    regen: me.regen,
    foeRegen: 0,
    ward: me.ward,
    dodge: me.dodge,
    stamina: me.sta,
    foeStun: 0,
    notes: [...b.notes.filter((n) => !n.startsWith("life:")), ...(b.escaped ? ["They got away."] : []), ...(b.yielded ? ["They gave up and paid."] : []), ...(b.spared ? ["They wouldn't finish you."] : [])],
    rounds: b.log.map((x) => x.text),
    over,
    ...(b.killed && over === "lost" && me.hp <= 0 ? { killed: true } : {}),
  };
}

/** Moves the beaten foe had that you could take for yourself. */
export function takeable(c: Ctx, b: Battle): string[] {
  const known = new Set([...(c.l.moves?.learned ?? []), ...meOf(b).moves]);
  const out = new Set<string>();
  for (const f of b.f) if (f.side === "foe") for (const id of f.moves) if (!id.includes(":") && !BASICS.some((x) => x.id === id) && !known.has(id) && moveDef(id)) out.add(id);
  return [...out];
}

/** Every status on a fighter, in words. */
export const statusText = (f: BFighter) => f.st.map((s) => `${STATUS[s.id].name}${s.t >= 99 ? "" : ` ${s.t}`}`);
export const MOVE_AWAKE = MOVE_LEVELS[9];
export type { Fx };
export type { Life };
