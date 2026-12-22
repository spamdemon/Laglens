// Kakusei Life: the shapes every world shares, the dice, and the rules that
// are the same everywhere (skills, Will, presence, keen senses, tiers).
// Plain TypeScript with `.ts` imports only, so `node --test` can run it.
// Every world, power and name here is Kakusei's own.

export type WorldId = "valleys" | "shore" | "sands" | "tenka" | "grey" | "lantern" | "capital" | "wilds" | "grimoire" | "heroes";
export type StatId = "health" | "mood" | "body" | "mind" | "spirit" | "control" | "charm";
export type SkillId = "weights" | "shift" | "breath" | "stillness" | "study" | "fightiq" | "pain" | "eye";
export type SenseId = "nose" | "ears" | "eyes" | "touch";
export type WillId = "sense" | "iron" | "crown";
export type Tone = "plain" | "good" | "bad" | "power" | "death" | "era";
export type Role = "mother" | "father" | "sibling" | "friend" | "mentor" | "rival" | "partner" | "spouse" | "child";

export interface Person {
  id: string;
  name: string;
  role: Role;
  gender: "f" | "m";
  age: number;
  bond: number;
  alive: boolean;
  /** How strong they are, as a tier, for mentors and rivals. */
  tier?: number;
  note?: string;
  /** The year they were last seen, so each person is visited once a year. */
  seen?: number;
  potential?: number;
}

export interface Tech {
  id: string;
  mastery: number;
  /** Made by this person before anyone in the world knew it. */
  founded?: boolean;
}

export interface LogLine {
  age: number;
  year: number;
  text: string;
  tone: Tone;
}

export interface Choice {
  id: string;
  label: string;
}

export interface Pending {
  event: string;
  text: string;
  options: Choice[];
  /** Data the event keeps until it's answered (a foe, a name). */
  data?: Record<string, string | number>;
}

export interface Life {
  v: 1;
  id: string;
  world: WorldId;
  name: string;
  family: string;
  gender: "f" | "m";
  race: string;
  origin: string;
  birthYear: number;
  age: number;
  alive: boolean;
  cause?: string;
  rng: number;
  potential: number;
  stats: Record<StatId, number>;
  money: number;
  ap: number;
  techs: Tech[];
  skills: Record<SkillId, number>;
  will: Record<WillId, number> & { awake: WillId[]; crownBorn: boolean };
  presence: number;
  senses: Record<SenseId, number>;
  /** Element, temperament, organ, gift or style: what this world's energy leans toward in them. */
  affinity: string[];
  traits: string[];
  flags: Record<string, number>;
  path: { id: string; rank: number; since: number } | null;
  renown: number;
  people: Person[];
  injury: number;
  wins: number;
  losses: number;
  best: { tier: number; rating: number };
  generation: number;
  /** What keeps training going when years are skipped. */
  focus: "body" | "energy" | "mind" | "balance";
  log: LogLine[];
  pending: Pending | null;
  /** Lives this soul lived before (another world), for reincarnation. */
  past?: string[];
}

// ------------------------------------------------------------------ dice

/** One step of mulberry32: the new state and a number in [0, 1). */
export function step(state: number): [number, number] {
  const t = (state + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return [t, ((r ^ (r >>> 14)) >>> 0) / 4294967296];
}

export const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

// ------------------------------------------------------------------ tiers

/** The rating a tier starts at. Tier 1 is everyone; tier 10 is the top of a world; 11 only where gods walk. */
export const TIER_AT = [0, 25, 60, 110, 180, 270, 380, 520, 700, 950, 1300];

export function tierOf(rating: number, divine = false): number {
  let t = 1;
  for (let i = 1; i < TIER_AT.length; i++) if (rating >= TIER_AT[i]) t = i + 1;
  return Math.min(t, divine ? 11 : 10);
}

/**
 * How strong a child can be, whatever their gifts: a young body holds power
 * back, so a prodigy is the best of their age, not the end of their world.
 */
export function childCap(age: number, prodigy: number): number {
  const base = age < 6 ? 2 : age < 9 ? 3 : age < 12 ? 4 : age < 14 ? 5 : age < 16 ? 6 : 10;
  return Math.min(10, base + prodigy);
}

// ------------------------------------------------------------------ shared powers

export const SKILLS: { id: SkillId; name: string; blurb: string; train: string }[] = [
  {
    id: "weights",
    name: "Weighted training",
    blurb: "Up to +60% from body training.",
    train: "Wear weights all day, heavier every season, and live in them: sleep, eat and climb in them.",
  },
  {
    id: "shift",
    name: "Weight shift",
    blurb: "Up to +40% faster technique mastery, and harder to hit.",
    train: "Move your weight from heel to toe to hip to hand without a wasted ounce. Balance on posts until you can't fall.",
  },
  {
    id: "breath",
    name: "Breathing",
    blurb: "Up to +40% from energy training, and you recover faster.",
    train: "Breathe slow and deep through every drill until your lungs stop complaining.",
  },
  {
    id: "stillness",
    name: "Stillness",
    blurb: "Up to +50% from control training; needed to sense others.",
    train: "Sit under a waterfall, or in a busy market, and let nothing move you.",
  },
  {
    id: "study",
    name: "Study habits",
    blurb: "Up to +50% from study, and techniques come 25% faster.",
    train: "Read, copy out by hand, test yourself, sleep, repeat.",
  },
  {
    id: "fightiq",
    name: "Fight sense",
    blurb: "Better choices in a fight; grows with every real one.",
    train: "Spar, lose, think about why, spar again.",
  },
  {
    id: "pain",
    name: "Pain tolerance",
    blurb: "Up to 20% less damage taken; injuries heal faster.",
    train: "Take hits on purpose. Cold water every morning.",
  },
  {
    id: "eye",
    name: "Watching eye",
    blurb: "A chance to pick up a technique you see used, and faster sparring gains.",
    train: "Watch masters train and copy them move by move in your head.",
  },
];

export const SENSES: { id: SenseId; name: string; blurb: string }[] = [
  { id: "nose", name: "Keen nose", blurb: "Smell fear, lies, poison and where an attack is coming from." },
  { id: "ears", name: "Keen ears", blurb: "Hear heartbeats, lies, and a blade leaving its sheath." },
  { id: "eyes", name: "Keen eyes", blurb: "See the twitch before the move." },
  { id: "touch", name: "Keen touch", blurb: "Feel the air move around anything that's coming." },
];

/** Will: the fighting spirit that exists in every world, under many names. */
export const WILLS: { id: WillId; name: string; blurb: string; train: string; awaken: string }[] = [
  {
    id: "sense",
    name: "Will: Sense",
    blurb: "Read the intent behind every attack. At its peak, see a moment ahead.",
    train: "Fight blindfolded. Name what your teacher means to do before they do it.",
    awaken: "Wakes when you nearly die, or after years of stillness and keen senses.",
  },
  {
    id: "iron",
    name: "Will: Iron",
    blurb: "Harden your will into your body and weapon: hit what can't be hit, shrug off blows.",
    train: "Strike stone until your will, not your fist, is what breaks it.",
    awaken: "Wakes in fighters with strong bodies who refuse to lose.",
  },
  {
    id: "crown",
    name: "Will: Crown",
    blurb: "Rare: one in a hundred and fifty is born with it. Weaker wills simply fall before you.",
    train: "Stand in front of crowds, beasts and armies and don't look away.",
    awaken: "Only for those born with it. It breaks out when someone you love is in danger.",
  },
];

// ------------------------------------------------------------------ world shapes

export interface Era {
  from: number;
  name: string;
  blurb: string;
  /** How often trouble finds people, 0 to 1. */
  danger: number;
}

export interface Race {
  id: string;
  name: string;
  blurb: string;
  weight: number;
  lifespan: number;
  /** Age the body is grown. */
  mature?: number;
}

export interface Origin {
  id: string;
  name: string;
  blurb: string;
  weight: number;
  race?: string;
  /** Timeline years it can happen in. */
  years?: [number, number];
  potential?: number;
  /** Only this origin can train these (shown on the start screen). */
  unique?: string;
  /** Children are born with it too. */
  inherit?: boolean;
  prodigy?: number;
  apply?: (c: Ctx) => void;
}

export interface Needs {
  tier?: number;
  age?: number;
  body?: number;
  spirit?: number;
  control?: number;
  mind?: number;
  techs?: string[];
  affinity?: string;
  origin?: string[];
  race?: string[];
  trait?: string;
  notTrait?: string;
  skill?: [SkillId, number];
}

export type Effect = "dodge" | "guard" | "heal" | "crit" | "pierce" | "domain" | "stun" | "fly" | "sense" | "burst";

export interface TechDef {
  id: string;
  name: string;
  /** Building block, art, affinity, origin-only, advanced or ultimate. */
  kind: "base" | "art" | "affinity" | "origin" | "advanced" | "ultimate";
  blurb: string;
  /** How this one is trained: each energy has its own methods. */
  train: string;
  needs: Needs;
  power: number;
  difficulty: number;
  /** First known in this world in this year; before it, it has to be invented. */
  invented?: number;
  effect?: Effect;
}

export interface PathRank {
  name: string;
  tier: number;
  renown?: number;
  age?: number;
  pay: number;
}

export interface PathDef {
  id: string;
  name: string;
  blurb: string;
  join: [number, number];
  years?: [number, number];
  ranks: PathRank[];
  /** How dangerous its work is, 0 to 1. */
  risk: number;
  /** "Take a mission", "Hunt a wraith". */
  work: string;
  /** Who can't join (a demon can't join the hunters). */
  bars?: string[];
  needs?: Needs;
}

export interface Foe {
  name: string;
  rating: number;
  kind?: string;
  /** Can't be killed without this trait (demons and dawn steel). */
  needs?: string;
}

export interface FightOpts {
  /** 0 to 1: how likely losing is to kill. 0 for sparring. */
  lethal: number;
  spar?: boolean;
  title?: string;
}

export interface FightReport {
  title: string;
  foe: string;
  foeTier: number;
  rounds: string[];
  won: boolean;
  fled?: boolean;
  died?: boolean;
  hpLost: number;
  notes: string[];
}

export interface LifeEvent {
  id: string;
  ages: [number, number];
  years?: [number, number];
  weight: number;
  once?: boolean;
  when?: (c: Ctx) => boolean;
  text: (c: Ctx) => string;
  run?: (c: Ctx) => void;
  choices?: { id: string; label: string | ((c: Ctx) => string); run: (c: Ctx) => void }[];
}

export interface ActionDef {
  id: string;
  group: "train" | "fight" | "people" | "path" | "powers";
  label: string;
  blurb: string;
  cost: number;
  /** True, or why it can't be done now. */
  can?: (c: Ctx) => true | string;
  run: (c: Ctx) => void;
}

export interface World {
  id: WorldId;
  name: string;
  jp: string;
  blurb: string;
  genre: string;
  energy: {
    name: string;
    blurb: string;
    /** How easy it is to train: Ki is easy (1.5), aura is slow and exact (0.7). */
    ease: number;
    /** What the affinity is called: element, temperament, organ... */
    affinityName: string;
    train: string[];
    control: string[];
  };
  weights: { body: number; spirit: number; control: number; mind: number };
  currency: string;
  tiers: string[];
  divine?: string;
  eras: Era[];
  races: Race[];
  origins: Origin[];
  paths: PathDef[];
  techs: TechDef[];
  foes: [string[], string[], string[], string[]];
  foeKind: string;
  /** How health and damage work here. */
  body: { lethality: number; dmg: number; heal: string; rule: string };
  bodyTrain: string[];
  names: { f: string[]; m: string[]; family: string[] };
  events: LifeEvent[];
  /** How power reads in this world: a tier name, or a number. */
  reading?: (rating: number, l: Life) => string;
  hooks?: {
    birth?: (c: Ctx) => void;
    year?: (c: Ctx) => void;
    /** Multiplies the whole rating (transformations, marks, oaths). */
    mult?: (l: Life) => number;
    fight?: (c: Ctx, foe: Foe, f: FightState) => void;
    afterFight?: (c: Ctx, foe: Foe, r: FightReport) => void;
    actions?: (c: Ctx) => ActionDef[];
  };
}

export interface FightState {
  me: number;
  foe: number;
  hp: number;
  foeHp: number;
  /** Damage taken is multiplied by this. */
  taken: number;
  /** Damage dealt is multiplied by this. */
  dealt: number;
  regen: number;
  foeRegen: number;
  ward: number;
  dodge: number;
  notes: string[];
  rounds: string[];
  over?: "won" | "lost" | "fled";
}

/** What an engine call hands the world's code. */
export interface Ctx {
  l: Life;
  w: World;
  year: number;
  rand(): number;
  chance(p: number): boolean;
  int(lo: number, hi: number): number;
  pick<T>(a: readonly T[]): T;
  log(text: string, tone?: Tone): void;
  /** Training gain with this person's skills, mentor and talent; returns what was gained. */
  gain(stat: StatId, base: number): number;
  add(stat: StatId, d: number): void;
  skill(id: SkillId, base: number): number;
  learn(id: string, mastery?: number): boolean;
  has(id: string): boolean;
  mastery(id: string): number;
  practise(id: string, base?: number): number;
  trait(t: string): boolean;
  addTrait(t: string): void;
  dropTrait(t: string): void;
  flag(k: string): number;
  setFlag(k: string, v: number): void;
  person(role: Role): Person | undefined;
  addPerson(role: Role, over?: Partial<Person>): Person;
  rating(): number;
  tier(): number;
  foe(tier: number, kind?: string, name?: string): Foe;
  fight(foe: Foe, opts: FightOpts): FightReport;
  ask(event: string, text: string, options: Choice[], data?: Record<string, string | number>): void;
  awaken(w: WillId, why: string): void;
  die(cause: string): void;
  fights: FightReport[];
  /** What the event being answered kept (see `ask`). */
  data: Record<string, string | number>;
}
