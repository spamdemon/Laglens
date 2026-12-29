// Kakusei Life: the shapes every world shares, the dice, and the rules that
// are the same everywhere (skills, Will, presence, keen senses, tiers).
// Plain TypeScript with `.ts` imports only, so `node --test` can run it.
// Every world, power and name here is Kakusei's own.
import type { Battle } from "./battle.ts";
import type { Office } from "./missions.ts";

export type WorldId = "valleys" | "shore" | "sands" | "tenka" | "grey" | "lantern" | "capital" | "wilds" | "grimoire" | "heroes";
export type StatId = "health" | "mood" | "body" | "mind" | "spirit" | "control" | "charm";
export type SkillId = "weights" | "shift" | "breath" | "stillness" | "study" | "fightiq" | "pain" | "eye";
export type SenseId = "nose" | "ears" | "eyes" | "touch";
export type WillId = "sense" | "iron" | "crown";
import type { ElementId } from "./elements.ts";

export type Tone = "plain" | "good" | "bad" | "power" | "death" | "era";
export type Role = "mother" | "father" | "sibling" | "friend" | "mentor" | "rival" | "partner" | "spouse" | "child" | "follower" | "lord";
export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary" | "mythic" | "unique";
export const RARITIES: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary", "mythic", "unique"];
export const RARITY_NAME: Record<Rarity, string> = { common: "Common", uncommon: "Uncommon", rare: "Rare", epic: "Epic", legendary: "Legendary", mythic: "Mythic", unique: "Unique" };
/** Where a wound can be. */
export type Part = "head" | "eyes" | "torso" | "arms" | "legs";
export type WoundKind = "bruise" | "strain" | "cut" | "burn" | "fracture" | "deep" | "lost" | "scar";
export interface Wound {
  part: Part;
  kind: WoundKind;
  /** 1 light, 2 serious, 3 grave. */
  sev: number;
  /** Years until it heals; 0 for one that never will (a lost limb, a scar). */
  heal: number;
}
export type CondId = "bleeding" | "poisoned" | "cursed" | "sick" | "exhausted" | "sealed";
export interface Condition {
  id: CondId;
  /** Years left; 0 until it's cured. */
  years: number;
}
/** A skill, trait, blessing, seal or race gift this person has, with its level (1 to 10). */
export interface Owned {
  id: string;
  lv: number;
  xp: number;
}
export type Slot = "weapon" | "armor" | "charm";
export interface Item {
  id: string;
  name: string;
  slot: Slot;
  rarity: Rarity;
  /** Weapon: more damage; armour: less taken; charm: luck and healing. */
  power: number;
  /** Runes engraved on it. */
  runes: string[];
  slots: number;
}

/** What a skill, rune or item does in a fight (at its best; skills scale with level). */
export interface Combat {
  /** Damage dealt, +0.1 is 10% more. */
  dealt?: number;
  /** Damage taken, +0.1 is 10% less. */
  taken?: number;
  dodge?: number;
  crit?: number;
  /** Health back each round. */
  regen?: number;
  /** Health back each round once you're below 40. */
  rally?: number;
  /** More damage below 30 health. */
  desperate?: number;
  /** A shield that soaks damage first. */
  ward?: number;
  /** Your first attack can't miss. */
  first?: boolean;
  /** Your foe loses the first round. */
  stunFirst?: boolean;
  /** Chance a hit leaves them unable to answer. */
  stun?: number;
  /** Share of damage dealt that heals you. */
  drain?: number;
  /** Better odds of getting away; 1 always escapes, -1 never runs. */
  flee?: number;
  presence?: number;
  /** Sees through illusions and hiding. */
  sense?: number;
  /** Goes through guards and wards. */
  pierce?: number;
  stamina?: number;
  /** Fear and pressure can't freeze you. */
  steady?: boolean;
  /** Bleeding can't take hold. */
  nobleed?: boolean;
  /** Chance a foe backs down before it starts. */
  talk?: number;
  /** Chance to curse them: no healing for the rest of the fight. */
  curse?: number;
  /** Against these kinds of foe, more or less. */
  vs?: { tags: string[]; dealt?: number; taken?: number; note: string };
  /** Once a fight, when losing: one huge blow at a cost. */
  burst?: { dealt: number; hp: number; note: string; crack?: number };
  /** Once a life: survive a killing blow. */
  revive?: "low" | "full";
  /** Chance to copy a skill a foe used, after a win. */
  copy?: number;
  /** Chance to take a beaten foe's skill for yourself. */
  absorb?: number;
  /** Chance to seal a stronger foe away. */
  prison?: number;
  /** Weapon power +50% is 0.5. */
  weapon?: number;
  /** Rune effects +20% is 0.2. */
  runes?: number;
  /** Halved in heavy armour. */
  light?: boolean;
  /** Does nothing in an ambush. */
  duel?: boolean;
  /** Only with a weapon. */
  needsWeapon?: boolean;
  /** Only while mood is at least this. */
  mood?: number;
}

/** What a skill, rune or item does outside fights. */
export interface LifeFx {
  /** Training this stat, +0.1 is 10% more. */
  gain?: Partial<Record<"body" | "spirit" | "control" | "mind" | "charm", number>>;
  /** Shared skills (weighted training, breathing...). */
  skill?: number;
  /** Technique mastery. */
  tech?: number;
  read?: number;
  /** Money a year. */
  money?: number;
  /** Bond from time together. */
  bond?: number;
  /** Mood a year. */
  mood?: number;
  /** Health a year, and wounds heal faster. */
  heal?: number;
  /** Years of life. */
  life?: number;
  /** Finds and good fortune. */
  luck?: number;
  /** Fewer ambushes on the road and at home. */
  safe?: number;
  /** More trouble finds you. */
  trouble?: number;
  /** Cheaper in shops (negative: dearer). */
  discount?: number;
  /** Carve runes yourself. */
  craft?: number;
  /** Illness, poison and curses. */
  resist?: number;
  /** Skills level faster. */
  learn?: number;
  /** Fusing skills works more often. */
  fuse?: number;
  /** Skills your soul can carry to the next life. */
  slots?: number;
  /** People you love stay healthy longer. */
  care?: number;
  /** Travel costs no time. */
  travel?: boolean;
  /** Lost limbs grow back. */
  regrow?: boolean;
  /** Thieves can't get in. */
  nothieves?: boolean;
  /** Friends don't betray you. */
  nobetray?: boolean;
  /** Seals on you break, and you strain twice as hard. */
  unseal?: boolean;
  /** Mood never falls below this. */
  floor?: number;
  /** Mood never rises above this. */
  moodcap?: number;
  /** Arena prize money. */
  arena?: number;
  /** More action points a year. */
  ap?: number;
  /** More social points a year. */
  social?: number;
  /** Levels a rare skill can grow by practice alone, before it needs a teacher. */
  solo?: number;
  /** Free training sessions a year: training or skill practice that costs no action points. */
  drill?: number;
  /** How far you sense, in metres, at level 10 (see rivals.ts). */
  sense?: number;
}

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
  /** "world/race", when it matters (partners, parents of hybrids). */
  race?: string;
  /** Met at the Crossroads: from another world. */
  world?: WorldId;
  /** Skills they have (a teacher can teach them). */
  abilities?: string[];
  /** Skills you passed down to this child. */
  gifts?: string[];
  /** The level a teacher can take you to in the skills they have. */
  teaches?: number;
  /** What a lesson with this teacher costs. */
  fee?: number;
  /** A strong rival's trait (rivals.ts), art (ability id), power, how far away they live in metres, and whether they've woken a new power. Since 0.26. */
  trait?: string;
  art?: string;
  power?: number;
  dist?: number;
  awoke?: number;
  /** What they're like (natures.ts), how they feel about you (0–100 each), and what they remember you doing. Since 0.28. */
  nature?: string;
  rel?: { trust: number; fear: number; respect: number; grudge: number };
  mem?: { age: number; what: string }[];
  /** One of the cast of 0.32 (threads-cast.ts), by id. */
  cast?: string;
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
  /** Action points left this year: training, fights, powers, skills, the world. */
  ap: number;
  /** Social points left this year: time with people and deeds for them. */
  sp?: number;
  techs: Tech[];
  skills: Record<SkillId, number>;
  will: Record<WillId, number> & { awake: WillId[]; crownBorn: boolean };
  presence: number;
  senses: Record<SenseId, number>;
  /** Element, temperament, organ, gift or style: what this world's energy leans toward in them. */
  affinity: string[];
  traits: string[];
  flags: Record<string, number>;
  /** Since 0.28: the moments that mattered, by chapter (chronicle.ts). */
  chron?: { age: number; stage: number; text: string; kind: "chapter" | "power" | "death" | "deed" }[];
  path: { id: string; rank: number; since: number } | null;
  renown: number;
  people: Person[];
  injury: number;
  wins: number;
  losses: number;
  best: { tier: number; rating: number; universal?: number };
  generation: number;
  /** What keeps training going when years are skipped. */
  focus: "body" | "energy" | "mind" | "balance";
  /** Since 0.40, the dock under Age up: actions pinned there, the last one done (Again), the locked one you're watching. */
  dock?: { pins: string[]; last?: string; watch?: string };
  log: LogLine[];
  pending: Pending | null;
  /** Lives this soul lived before (another world), for reincarnation. */
  past?: string[];
  /** Skills, traits, blessings, seals and race gifts. */
  abilities: Owned[];
  wounds: Wound[];
  conditions: Condition[];
  /** Where you are (a place id in your world). */
  place: string;
  gear: Item[];
  /** Runes engraved on your body. */
  runes: string[];
  /** Runes and seals you know how to make (from books). */
  patterns: string[];
  /** Book id to how far you've read, 0 to 100. */
  read: Record<string, number>;
  /** Hidden books you've found. */
  found: string[];
  titles: string[];
  title?: string;
  /** The soul under every life: how many it has lived, and how much stronger it is for them. */
  soul: { lives: number; power: number };
  /** The branch of this world's history this life was born on ("world/twist"); none is the main timeline. */
  branch?: string[];
  /** Good and harm done in this life, -100 to 100. */
  karma?: number;
  /** Since 0.30: the order of your world you serve (orders.ts): which, your rank (0 to 4), merit toward the next, the year you joined. */
  order?: { id: string; rank: number; merit: number; joined: number };
  /** Since 0.30: the bloodline in you (bloodlines.ts): which, the stage it's woken to (0 asleep, 1 to 3), hard wins toward the next. */
  line?: { id: string; stage: number; wins: number };
  /** Favour with each god, 0 to 100. */
  favour?: Record<string, number>;
  /** Earlier moments the Coiled Serpent can take you back to. */
  anchors?: Anchor[];
  /** Power brought from a world you broke out of, counted at this world's scale. */
  foreign?: number;
  /** The worlds this life broke out of, oldest first. */
  crossed?: WorldId[];
  /** How this life began: born, or brought over from the Plain World. */
  start?: "born" | "isekai" | "custom";
  /** The afterlife, once this life is over. */
  after?: Afterlife;
  /** Element affinities, 0 to 600, spun at birth. */
  elem?: Partial<Record<ElementId, number>>;
  /** Soul affinity as born (0–100), before skills; worked out from the id for older lives. */
  soulAff?: number;
  /** Elements opened by hand (those at Awake or higher are open anyway). */
  elemOpen?: ElementId[];
  /** What changed, action by action and year by year, newest last. */
  notices?: Notice[];
  /** The ambition you're chasing, and the age you chose it. */
  ambition?: { id: string; since: number };
  /** Spells learned from higher beings you beat (grimoires' spells come with the grimoire). */
  spells?: string[];
  /** In a world you entered uninvited: what it seals, and how far it has come to accept you (10 is accepted). */
  intruder?: { world: WorldId; since: number; accept: number; sealed: string[] };
  /** The job you work, and what you've learned in each job you've had. */
  job?: string;
  jobs?: Record<string, number>;
  /** The roads to the Undying this life walked to the end (undying.ts), and the age the first one ended. */
  undying?: { roads: string[]; since: number };
  /** Lingering after death as a Grudgebound: since what age, its dread (0 to 100), and the age it ended. */
  spirit?: { since: number; dread: number; ended?: number };
  /** Bodies this soul has taken, and the age the body it wears had then. */
  vessel?: { bodies: number; since: number };
  /** A death hidden outside the body: where, how safe (0 to 100), since when. */
  hidden?: { in: string; safe: number; since: number };
  /**
   * A demon's pact or an angel's contract, and the knots tied in its cord (10 is all). Since 0.34 you choose its
   * terms: power, years (the Pact road) or a blade at your side; "years" when a save has none. A pact with a being
   * sealed inside you keeps its name and tier here (with is "sealed:" and its id).
   */
  pact?: { with: string; kind: "pact" | "contract"; knots: number; since: number; terms?: PactTerms; name?: string; tier?: number };
  /** The seal arts: mastery (0 to 100), beings bound into talismans, old prisons opened. */
  seals?: { art: number; talismans: string[]; opened: string[] };
  /** Those you beat and sealed (sealing.ts, since 0.34): into your grimoire as pages, or into yourself. */
  sealed?: Sealed[];
  /** One of a world's kinds (becomings.ts, since 0.34): which world, the rank (4 is its head), how you came to it, merit, the head's favour, the head's scenes seen, broken away. */
  becoming?: { world: WorldId; rank: number; how: "called" | "turned" | "born" | "took"; since: number; merit: number; favour: number; scene: number; rogue?: boolean };
  /** Moves (moves.ts): the ones you carry into a fight, the ones learned for good, uses of each (mastery), and whether you chose them yourself. Since 0.27. */
  moves?: { eq: string[]; learned: string[]; xp: Record<string, number>; picked?: boolean; sets?: { name: string; ids: string[] }[] };
  /** Since 0.36: the Tome Kingdom pages bound into a tome's spell slots (tomes.ts). Unset means its best pages. */
  tomeBound?: string[];
  /** A turn-based fight under way (battle.ts). */
  battle?: Battle | null;
  /** What's left of a fight you won: a move to take, a foe to devour or spare. */
  spoils?: Spoils | null;
  /** This world's mission office (missions.ts): rank, points, the board, the mission under way. */
  office?: Office;
  /** The Far Reaches (legends.ts): realms reached and legends met. */
  far?: { realms: string[]; met: string[] };
  /** Curses on you (curses.ts, since 0.29): which, by whom, since what age, years left to live it through, tries to break it. */
  curses?: { id: string; by: string; since: number; left: number; tries: number; n?: number; home?: number; tried?: number }[];
  /** Curses you broke or lived through. */
  /** The last five who beat you in a real fight (since 0.29). */
  lostTo?: { foe: string; age: number }[];
  cursesEnded?: { id: string; by: string; how: "broke" | "lived"; age: number }[];
  /**
   * Since 0.33: years lived, whatever body you're in (`age` is the body's). Missing in older saves, where livedOf
   * (reckoning.ts) works out the least it can be from the log.
   */
  lived?: number;
  /** Since 0.33: the game fighting back (reckoning.ts): wrath, gods who strike first, what's sensed from beyond, challengers. */
  reckon?: Reckon;
  /** Since 0.33: the challenges this life was started with (challenges.ts). */
  challenges?: string[];
  /** Since 0.33: how you were born (origins.ts), when it was chosen or spun. */
  birth?: string;
  /** Since 0.33: where you stood every ten years lived, for the run report. */
  hist?: Snapshot[];
  /** Since 0.33: counts for the run report: fights by kind and how they went, near deaths, beings bound. */
  tally?: Record<string, number>;
}

/** Since 0.33 (reckoning.ts). Ages here are years lived (Life.lived), so a new body doesn't reset them. */
export interface Reckon {
  /** Each pantheon whose gods you killed: how hot its wrath is, quiet until which year lived, and how its avengers fared. */
  wrath: Record<string, { heat: number; quiet: number; won: number; lost: number }>;
  /** Gods who struck first because you grew too strong. */
  struck: { won: number; lost: number; quiet: number };
  /** Those from beyond your world who sensed you. */
  sensed: { won: number; lost: number; quiet: number };
  /** Challengers your name drew. */
  drawn: { won: number; lost: number; quiet: number };
  /** Hiding how strong you are: sensed less, struck at less, renown grows slower. */
  veil?: boolean;
}

/** Since 0.33: one line of the run's history (Life.hist). */
export interface Snapshot {
  lived: number;
  age: number;
  year: number;
  /** Universal power and its rank. */
  power: number;
  rank: string;
  money: number;
  renown: number;
  wins: number;
  losses: number;
  skills: number;
  moves: number;
  people: number;
  team: number;
  health: number;
  karma: number;
}

/** After a turn-based win (since 0.27): what you could take from the one you beat. */
/** What a pact gives (since 0.34): more power, your death kept (the Pact road), or the being fighting beside you. */
export type PactTerms = "power" | "years" | "blade";

/** One you beat and sealed (sealing.ts). */
export interface Sealed {
  id: string;
  name: string;
  how: "page" | "self";
  kind: "person" | "beast" | "being" | "god";
  /** How strong they were next to you when you sealed them. */
  power: number;
  tags: string[];
  at: number;
  /** The higher being it is, when it's one of the ascent's (ascent.ts LADDER). */
  being?: string;
}

export interface Spoils {
  foe: string;
  power: number;
  moves: string[];
  skills: string[];
  /** You can take a move or skill outright (a skill for it, or Taste and Take). */
  absorb: boolean;
  /** You can eat them for their power. */
  devour: boolean;
  /** Who they were (since 0.28): their nature, the person they are if you know them, whether they gave up, whether it's an animal. */
  nature?: string;
  who?: string;
  yielded?: boolean;
  animal?: boolean;
  /** What kind of power they used, and whether they were a higher being (since 0.34, for sealing). */
  tags?: string[];
  kind?: string;
}

/** What one action or year changed, in numbers. */
export interface Notice {
  age: number;
  year: number;
  /** What you did: an action's name, or "A year passed". */
  title: string;
  /** Label and change, e.g. ["Body", 3] or ["Gold", -20]. */
  parts: [string, number][];
  /** Levels gained and things learned, in words. */
  levels: string[];
}

/** A moment to loop back to: the life as it was then, without its story. */
export interface Anchor {
  age: number;
  year: number;
  /** The life at that age, as JSON (no story log, no anchors). */
  at: string;
}

export type Verdict = "rise" | "return" | "fall";

/** Judgment after death, and the trials or boon that follow it. */
export interface Afterlife {
  verdict: Verdict;
  /** 1 to 3: how high you rise or how deep you fall, set by the power you had. */
  depth: number;
  /** Trials faced so far (only when falling). */
  step: number;
  /** Trials passed. */
  passed: number;
  done: boolean;
  /** The boon chosen when rising. */
  boon?: string;
  /** What happened, a line per trial. */
  notes: string[];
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

/**
 * Since 0.29, so a fight at your match is a fight: no one blow takes more than BLOW_CAP from someone at the striker's
 * power, more the stronger the striker is (all of it from twice as strong), and never less than BLOW_FLOOR.
 * (Found by the playtest bot: grown lives stopped the moment and killed a foe at their own power with one perfect hit.)
 */
export const BLOW_CAP = 25;
export const BLOW_FLOOR = 25;
export const blowCap = (striker: number, struck: number) => Math.min(100, Math.max(BLOW_FLOOR, BLOW_CAP * Math.pow(striker / Math.max(1, struck), 1.5)));
/** Since 0.29, at the start of every fight: dodge from skills, senses and Will counts this far, mending this much a turn, wards this much. */
export const DODGE_CAP = 0.2;
export const MEND_CAP = 3;
export const WARD_CAP = 25;
/** Raises a foe to at least `rating` and marks them as having risen to meet you (since 0.29). */
export function riseTo(foe: Foe, rating: number): Foe {
  if (rating > foe.rating) {
    foe.rating = rating;
    foe.rose = true;
  }
  return foe;
}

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

/** A champion of a world, met as an echo at the Crossroads. */
export interface Champion {
  id: string;
  name: string;
  title: string;
  blurb: string;
  /** 0 the gatekeeper, 1 the champion, 2 the strongest. */
  rank: 0 | 1 | 2;
  /** Universal power. */
  power: number;
  tags: string[];
  abilities: string[];
  /** How they fight (styles.ts) and with what (moves.ts). Since 0.36. */
  style?: string;
  moves?: string[];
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
  /** How rare the family is, shown on the spin (clans and great clans). */
  rarity?: Rarity;
  /** A clan's art, which its children are born with. */
  clanArt?: string;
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
  /** Hidden: only learned from this book, found at this place. */
  book?: { title: string; place: string; rarity: Rarity; find: string };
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
  /**
   * Since 0.29: they rose to meet you (a mission sized to you, a being on the ascent, someone who came for you, an
   * examiner, a Legend), so they bring some of your skills' edge (battle.ts, RISE_EDGE).
   */
  rose?: boolean;
  /** Can't be killed without this trait (demons and dawn steel). */
  needs?: string;
  /** What kind of power it uses, for counters: "magic", "ki", "regen"... */
  tags?: string[];
  abilities?: string[];
  world?: WorldId;
  /** How quick they are, against their power: 1 is ordinary. Faster than you, they strike first. */
  speed?: number;
  /** Spells it casts at you (spells.ts). */
  spells?: string[];
  /** Beaten down past half, it shows what it really is: health back and harder blows. */
  phase2?: { note: string; heal: number; boost: number };
  /** Moves it fights with in a turn-based fight (moves.ts), besides its kind's and its spells. Since 0.27. */
  moves?: string[];
  /** Phases still to come each time it falls (gods): health back, stronger, new moves. Since 0.27. */
  phases?: { note: string; heal: number; boost: number; moves?: string[] }[];
  /** What they're like (natures.ts): how they fight, talk and run. Since 0.28. */
  nature?: string;
  /** The person this is, when it's someone you know (their id in people). Since 0.28. */
  who?: string;
  /** How they fight (styles.ts): Legends and champions. Since 0.36. */
  style?: string;
}

/** A foe that's an animal fights, and follows, like one: no techniques, no words. */
/** A name that is an animal's (a world's "beast" list can hold star-pirates and robots too). */
export const ANIMAL_NAME = /\b(boar|bear|wolf|wolves|tiger|serpent|snake|dinosaur|beast|hound|ape|lizard|spider|hawk|eagle|croc|shark|bull)\b/i;
export const isAnimal = (foe: Pick<Foe, "name" | "kind">): boolean => foe.kind === "beast" || ANIMAL_NAME.test(foe.name);

export interface FightOpts {
  /** 0 to 1: how likely losing is to kill. 0 for sparring. */
  lethal: number;
  spar?: boolean;
  title?: string;
  /** Compare universal power instead of this world's (the Crossroads). */
  universal?: boolean;
  ambush?: boolean;
  /** Rounds before it's called (6 if not set). */
  rounds?: number;
  /** You came uninvited: the place's law weighs on you, and spells from elsewhere go quiet. */
  burden?: { mult: number; note: string; sealed: string[] };
  /** Turn-based fights (since 0.27): a defence (keep someone alive), more foes at once, foes one after another, the ground. */
  scenario?: { kind: "duel" | "ambush" | "defend" | "waves" | "boss" | "chase" | "firstblood" | "hold"; ward?: string; turns?: number };
  /** How you came in (since 0.28): they start hurt (health of 100) and you can't miss at first; a formal duel (nobody runs, nobody helps). */
  edge?: { foeHp?: number; keen?: boolean; slowed?: boolean };
  formal?: boolean;
  more?: Foe[];
  waves?: Foe[];
  terrain?: string;
  /** They're wanted alive: subdue them (a mission's capture). */
  alive?: boolean;
  /** A rematch you've won before (since 0.35.2): your skills learn from it as from a spar. */
  practice?: boolean;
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
  /** What the foe used: its kind of power and its skills. */
  foeTags?: string[];
  foeSkills?: string[];
  /** Universal ranks, for a fight at the Crossroads. */
  ranks?: { me: string; foe: string };
  /** New wounds and conditions from this fight. */
  hurt?: string[];
  /** Taken alive (subdued in a turn-based fight). Since 0.27. */
  subdued?: boolean;
  /** Fought turn by turn. */
  turns?: number;
  /** What they were like (natures.ts). Since 0.28. */
  nature?: string;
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
  group: "train" | "fight" | "people" | "path" | "powers" | "skills" | "world" | "crossroads" | "gods" | "undying";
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
  stamina: number;
  /** Rounds the foe can't act. */
  foeStun: number;
  /** No more healing for the foe. */
  foeCursed?: boolean;
  notes: string[];
  rounds: string[];
  over?: "won" | "lost" | "fled";
  /** A faster foe hit for more than your whole body could take: no luck saves you from that, only a revive. */
  killed?: boolean;
  /** Rounds before each of your spells can be cast again, and the ones you've cast. */
  cds?: Record<string, number>;
  cast?: string[];
  /** The same for the foe's spells. */
  foeCds?: Record<string, number>;
  foeCast?: string[];
  /** Rounds you can't act (a foe's binding spell). */
  meStun?: number;
  /** How much harder the foe is to hit, and damage its ward still soaks. */
  foeDodge?: number;
  foeWard?: number;
  /** The foe has shown its second phase. */
  phased?: boolean;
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
  /** Someone at a set tier: for people sent after you, rivals, examiners and bosses. */
  foe(tier: number, kind?: string, name?: string): Foe;
  /** Someone who lives in this world: drawn from how many strong people it has, never from how strong you are. */
  local(kind?: string, name?: string, lift?: number): Foe;
  /** The strongest of a few locals you could find, close to your level if the world has anyone close. */
  strongest(kind?: string, name?: string, looks?: number): Foe;
  fight(foe: Foe, opts: FightOpts): FightReport;
  ask(event: string, text: string, options: Choice[], data?: Record<string, string | number>): void;
  awaken(w: WillId, why: string): void;
  /** A new wound (part and kind picked when not given). */
  wound(sev: number, part?: Part, kind?: WoundKind): Wound;
  cond(id: CondId, years: number): void;
  hasCond(id: CondId): boolean;
  /** Level of a skill you have, 0 when you don't. */
  ab(id: string): number;
  /** Gains a skill (or levels it if you have it). Returns false if it was already at its best. */
  gainAb(id: string, why?: string, lv?: number): boolean;
  /** Experience toward a skill's next level. */
  /** Experience for a skill; past what practice alone can do, only with a teacher who can take you to `taughtTo`. */
  xpAb(id: string, n: number, taughtTo?: number): void;
  die(cause: string): void;
  fights: FightReport[];
  /** What the event being answered kept (see `ask`). */
  data: Record<string, string | number>;
  /** Since 0.27: finding out whether an action leads to a fight you'd fight turn by turn (the engine stops at the first one). */
  probe?: boolean;
  /** Turn-based fights already fought, handed in order to the action that started them as it runs again. */
  done?: Battle[];
}
