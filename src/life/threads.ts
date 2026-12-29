// Kakusei Life 0.32: threads. Hundreds of small scenes of Kakusei's own, each
// a question with two or three answers: things that happen in one world, at
// one stage of a life, to one people, at a breakthrough, with someone you
// know, and the arcs of a cast of characters met over the years.
//
// Threads never touch what you chose for a life: your people, family, name,
// look, world, start, clan or bloodline. An answer can only move the numbers
// listed in `Fx` (and meet someone new). They come from their own pool, after
// the year's usual events, so missions, fights and exams aren't crowded out,
// and only when nothing else is waiting on you. How often is up to you (the
// menu's settings): many, usual, few or off.
import { clamp, type Ctx, type LifeEvent, type Person, type Role, type SkillId, type Tone, type WorldId } from "./core.ts";
import { karma, mark } from "./karma.ts";

export type ThreadKind = "world" | "stage" | "people" | "break" | "cast" | "bond";
export const THREAD_KINDS: { id: ThreadKind; name: string; jp: string; blurb: string }[] = [
  { id: "world", name: "Of the worlds", jp: "界", blurb: "Things that only happen in one world." },
  { id: "stage", name: "Of a life", jp: "生", blurb: "Childhood, youth, the prime of life and the elder years, in any world." },
  { id: "people", name: "Of the peoples", jp: "族", blurb: "Things that happen to one people." },
  { id: "break", name: "Breakthroughs", jp: "破", blurb: "How you take your first, third and sixth breakthrough." },
  { id: "cast", name: "The cast", jp: "縁", blurb: "Thirty people of Kakusei's own, three in every world, each met and met again over the years." },
  { id: "bond", name: "Bonds", jp: "絆", blurb: "Moments with your parents, siblings, friends, teachers, rivals, loves, children and followers." },
];

export type StatKey = "body" | "mind" | "spirit" | "control" | "charm";
export const STAT_NAME: Record<StatKey, string> = { body: "Body", mind: "Mind", spirit: "Spirit", control: "Control", charm: "Charm" };
type MarkKind = Parameters<typeof mark>[1];

/** What an answer does. Small numbers: a thread is a moment, not a fortune. */
export interface Fx {
  body?: number;
  mind?: number;
  spirit?: number;
  control?: number;
  charm?: number;
  mood?: number;
  health?: number;
  money?: number;
  karma?: number;
  renown?: number;
  skill?: [SkillId, number];
  mark?: MarkKind;
  /** Someone new: a friend, a rival or a teacher, and who they are. */
  meet?: [Role, string];
  /** The bond with the person the scene is about. */
  bond?: number;
  /** The cast member this scene is about joins your people in this role (the cast's first scene). */
  cast?: Role;
  /** What happened, in a line. */
  say: string;
  tone?: Tone;
}
/** Odds by a stat: the base at 40, a little better for every point above. */
export interface Check {
  by: StatKey;
  odds: number;
  win: Fx;
  lose: Fx;
}
/** A real fight: how many tiers above you, who, and how likely it is to kill. */
export interface Brawl {
  fight: [number, string, number];
  win: Fx;
  lose: Fx;
}
export type Outcome = Fx | Check | Brawl;
export interface Pick {
  label: string;
  out: Outcome;
}
/** A member of the cast (threads-cast.ts). */
export interface CastMember {
  id: string;
  world: WorldId;
  name: string;
  gender: "f" | "m";
  /** How much older than you they are when you meet. */
  older: number;
  nature: string;
  /** Who they are, in a line (kept on them as a note). */
  note: string;
  /** What scenes call them, when it isn't the first word of their name (a family name first, or a title). */
  call?: string;
}
/** What a scene calls one of the cast. */
export const callOf = (m: CastMember) => m.call ?? m.name.split(" ")[0];
export interface Thread {
  id: string;
  kind: ThreadKind;
  world?: WorldId;
  ages: [number, number];
  weight?: number;
  when?: (c: Ctx) => boolean;
  /** Who the scene is about: someone you know (bonds and the cast). */
  who?: (c: Ctx) => Person | undefined;
  /** The cast member a cast scene is about, and which of their scenes it is (1 to 3). */
  cast?: { member: CastMember; part: 1 | 2 | 3 };
  /** Only one thread of a group comes in a life (a breakthrough's scene, in whichever world you're in). */
  group?: string;
  /** {you} your first name, {p} who it's about, {coin} the money, {energy} the world's power, {world} the world. */
  text: string;
  picks: Pick[];
}

/** The chance of a thread in a year, by the pace chosen in the menu. */
export const PACES = [
  { id: 0, name: "Off", chance: 0 },
  { id: 1, name: "Few", chance: 0.25 },
  { id: 2, name: "Usual", chance: 0.5 },
  { id: 3, name: "Many", chance: 0.85 },
] as const;
export const PACE_DEFAULT = 2;
/** Years between one cast scene and the next with the same person. */
export const CAST_GAP = 2;
/** The breakthroughs that bring a scene: the first, the third and the sixth. */
export const BREAK_SCENES = [1, 3, 6] as const;

const isCheck = (o: Outcome): o is Check => "by" in o;
const isBrawl = (o: Outcome): o is Brawl => "fight" in o;

/** The chance of a check, as the answer shows it. */
export function oddsOf(c: Ctx, ch: Check): number {
  return clamp(ch.odds + (c.l.stats[ch.by] - 40) / 150, 0.1, 0.9);
}

const yearOf = (c: Ctx) => c.l.birthYear + c.l.age;
const castOf = (c: Ctx, id: string) => c.l.people.find((p) => p.cast === id && p.alive);

export function fill(c: Ctx, text: string, who?: Person, call?: string): string {
  return text
    .replace(/\{you\}/g, c.l.name)
    .replace(/\{p\}/g, call ?? who?.name.split(" ")[0] ?? "they")
    .replace(/\{P\}/g, who?.name ?? "They")
    .replace(/\{coin\}/g, c.w.currency)
    .replace(/\{energy\}/g, c.w.energy.name)
    .replace(/\{world\}/g, c.w.name);
}

function labelOf(c: Ctx, p: Pick): string {
  const o = p.out;
  if (isCheck(o)) return `${p.label} · ${Math.round(oddsOf(c, o) * 100)}% by ${STAT_NAME[o.by]}`;
  if (isBrawl(o)) return `${p.label} · a fight`;
  return p.label;
}

function apply(c: Ctx, fx: Fx, who: Person | undefined, t: Thread) {
  const l = c.l;
  for (const s of ["body", "mind", "spirit", "control", "charm"] as const) {
    const n = fx[s];
    if (!n) continue;
    if (n > 0) c.gain(s, n);
    else c.add(s, n);
  }
  if (fx.mood) c.add("mood", fx.mood);
  if (fx.health) l.stats.health = clamp(l.stats.health + fx.health, 1, 100);
  if (fx.money) l.money = Math.max(0, l.money + fx.money);
  if (fx.karma) karma(c, fx.karma);
  if (fx.renown) l.renown = Math.max(0, l.renown + fx.renown);
  if (fx.skill) c.skill(fx.skill[0], fx.skill[1]);
  if (fx.mark) mark(c, fx.mark);
  if (fx.bond && who) who.bond = clamp(who.bond + fx.bond);
  if (fx.meet) {
    const [role, note] = fx.meet;
    const older = role === "mentor" ? c.int(15, 40) : c.int(-3, 4);
    c.addPerson(role, {
      age: Math.max(role === "mentor" ? 20 : 4, l.age + older),
      note,
      bond: 55,
      ...(role === "mentor" || role === "rival" ? { tier: clamp(c.tier() + (role === "mentor" ? 2 : 0), 1, 10) } : {}),
    });
  }
  if (fx.cast && t.cast) {
    const m = t.cast.member;
    c.addPerson(fx.cast, { name: m.name, gender: m.gender, age: Math.max(5, l.age + m.older), note: m.note, nature: m.nature, cast: m.id, bond: 55, ...(fx.cast === "mentor" || fx.cast === "rival" ? { tier: clamp(c.tier() + (fx.cast === "mentor" ? 2 : 0), 1, 10) } : {}) });
  }
  if (t.cast) {
    l.flags[`cast:${t.cast.member.id}`] = t.cast.part;
    l.flags[`castYear:${t.cast.member.id}`] = yearOf(c);
  }
  c.log(fill(c, fx.say, who, t.cast && who?.cast === t.cast.member.id ? callOf(t.cast.member) : undefined), fx.tone ?? "plain");
}

function runPick(c: Ctx, t: Thread, p: Pick) {
  const who = typeof c.data?.who === "string" ? c.l.people.find((x) => x.id === c.data.who) : undefined;
  const o = p.out;
  if (isCheck(o)) apply(c, c.chance(oddsOf(c, o)) ? o.win : o.lose, who, t);
  else if (isBrawl(o)) {
    // The foe's name can name who it's about too (since 0.35.2: "the one {p} owes" reached the grave unfilled).
    const [up, raw, lethal] = o.fight;
    const name = fill(c, raw, who);
    const won = c.fight(c.foe(clamp(c.tier() + up, 1, 10), c.w.foeKind, name), { lethal, title: name.replace(/^./, (x) => x.toUpperCase()) }).won;
    if (c.l.alive) apply(c, won ? o.win : o.lose, who, t);
  } else apply(c, o, who, t);
}

/** Whether a thread could come this year (age, world, once a life, its own rule, someone to be about). */
export function threadOpen(c: Ctx, t: Thread): boolean {
  const l = c.l;
  if (l.flags[`e:th:${t.id}`]) return false;
  if (t.group && l.flags[`g:th:${t.group}`]) return false;
  if (l.age < t.ages[0] || l.age > t.ages[1]) return false;
  if (t.world && t.world !== c.w.id) return false;
  if (t.cast) {
    const m = t.cast.member;
    const at = l.flags[`cast:${m.id}`] ?? 0;
    if (at !== t.cast.part - 1) return false;
    if (t.cast.part > 1) {
      if (!castOf(c, m.id)) return false;
      if (yearOf(c) - (l.flags[`castYear:${m.id}`] ?? 0) < CAST_GAP) return false;
    }
  }
  if (t.when && !t.when(c)) return false;
  if (t.who && !t.who(c)) return false;
  return true;
}

const KIND_WEIGHT: Record<ThreadKind, number> = { world: 2, stage: 1, people: 1.2, break: 1, cast: 1.6, bond: 1.1 };
/** A cast member you already know comes back more readily than a stranger turns up. */
const ARC_WEIGHT = 3;

/** Asks a thread's question. */
export function fireThread(c: Ctx, t: Thread) {
  const who = t.cast && t.cast.part > 1 ? castOf(c, t.cast.member.id) : t.who?.(c);
  c.l.flags[`e:th:${t.id}`] = 1;
  if (t.group) c.l.flags[`g:th:${t.group}`] = 1;
  const text = fill(c, t.text, who, t.cast && who ? callOf(t.cast.member) : undefined);
  c.ask(`th:${t.id}`, text, t.picks.map((p, i) => ({ id: String(i), label: labelOf(c, p) })), who ? { who: who.id } : undefined);
  c.log(text);
}

/** The year's thread, if the pace and the dice say so: a breakthrough's scene first. */
export function threadYear(c: Ctx, all: Thread[]) {
  const l = c.l;
  if (!l.alive || l.pending || l.battle || l.spoils) return;
  const pace = PACES.find((p) => p.id === (l.flags.threadPace ?? PACE_DEFAULT)) ?? PACES[PACE_DEFAULT];
  if (!pace.chance) return;
  const brk = all.find((t) => t.kind === "break" && threadOpen(c, t));
  if (brk) return fireThread(c, brk);
  if (!c.chance(pace.chance)) return;
  const pool = all.filter((t) => t.kind !== "break" && threadOpen(c, t));
  if (!pool.length) return;
  // Someone of the cast you already know, whose next scene is due, comes first half the time.
  const due = pool.filter((t) => t.cast && t.cast.part > 1);
  if (due.length && c.chance(0.5)) return fireThread(c, c.pick(due));
  const w = pool.map((t) => (t.weight ?? 1) * KIND_WEIGHT[t.kind] * (t.cast && t.cast.part > 1 ? ARC_WEIGHT : 1));
  let r = c.rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= w[i];
    if (r <= 0) return fireThread(c, pool[i]);
  }
  fireThread(c, pool[pool.length - 1]);
}

/** Threads as events, so the engine can find the one being answered. Weight 0: they're only drawn by threadYear. */
export function threadEvents(all: Thread[]): LifeEvent[] {
  return all.map((t) => ({
    id: `th:${t.id}`,
    ages: t.ages,
    weight: 0,
    once: true,
    text: (c: Ctx) => fill(c, t.text),
    choices: t.picks.map((p, i) => ({ id: String(i), label: (c: Ctx) => labelOf(c, p), run: (c: Ctx) => runPick(c, t, p) })),
  }));
}

/** The threads this life has met, by kind. */
export function threadsSeen(flags: Record<string, number>): string[] {
  return Object.keys(flags)
    .filter((k) => k.startsWith("e:th:") && flags[k])
    .map((k) => k.slice(5));
}

// ------------------------------------------------------------ writing helpers

/** A thread, briefly: `T(kind, id, [lo, hi], text, ...picks)`. */
export const T = (kind: ThreadKind, id: string, ages: [number, number], text: string, ...picks: Pick[]): Thread => ({ id, kind, ages, text, picks });
/** An answer: a label and what it does. */
export const P = (label: string, out: Outcome): Pick => ({ label, out });
/** Odds by a stat. */
export const C = (by: StatKey, odds: number, win: Fx, lose: Fx): Check => ({ by, odds, win, lose });
/** A fight. */
export const F = (up: number, name: string, lethal: number, win: Fx, lose: Fx): Brawl => ({ fight: [up, name, lethal], win, lose });
/** Threads of one world. */
export const inWorld = (world: WorldId, list: Thread[]): Thread[] => list.map((t) => ({ ...t, world, id: `${world}:${t.id}` }));
/** A living person of these roles, the one you're closest to first. */
export const someone =
  (...roles: Role[]) =>
  (c: Ctx): Person | undefined =>
    c.l.people.filter((p) => p.alive && roles.includes(p.role) && !p.cast).sort((a, b) => b.bond - a.bond)[0];
