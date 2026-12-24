// Kakusei Life: Breaches. A Breach is a power that breaks one of the laws
// every life here follows: the ceiling at the top of a world, who moves
// first, death, the passing of years, the pull of energy, the need for a
// teacher, and the soul's one-life limit. Nobody is born with one. You find
// the seams of the world by special training, open one, and rehearse it at
// a price. Every name here is Kakusei's own.
import type { AbilityDef } from "./skills.ts";

/** The law each Breach breaks, and what rehearsing it costs you each time. */
export interface BreachLaw {
  id: string;
  law: string;
  toll: string;
}

export const BREACHES: AbilityDef[] = [
  {
    id: "unceilinged",
    name: "Unceilinged",
    kind: "breach",
    rarity: "mythic",
    blurb: "Every world has a top rung. You stopped believing in yours.",
    combat: "Your power isn't held at the top of your world's ladder: it keeps climbing past where anyone born here can stand.",
    life: "Training that would be wasted at the ceiling still counts.",
    limit: "The world notices: more trouble finds you.",
    fx: { presence: 6 },
    lx: { trouble: 0.15 },
    from: ["breach"],
    train: "Climb past the last rung in your head until your body follows.",
  },
  {
    id: "before-the-bell",
    name: "Before the Bell",
    kind: "breach",
    rarity: "mythic",
    blurb: "Whoever is faster strikes first. Not against you.",
    combat: "You always move first, however fast they are: no foe ever gets two blows to your one. Up to 8% more dodging as it grows.",
    life: "You're never late for anything again.",
    limit: "Your body pays for moving before it should: fights tire you faster.",
    fx: { first: true, dodge: 0.08, stamina: -6 },
    from: ["breach"],
    train: "Move before the thought to move. Then before that.",
  },
  {
    id: "ledger-error",
    name: "Ledger Error",
    kind: "breach",
    rarity: "mythic",
    blurb: "Somewhere your death was written down. You found the line and smudged it.",
    combat: "Once a life you get up from a killing blow, whole. Every fight is half as likely to be your last.",
    life: "Sickness and poison slide off you more often.",
    limit: "The Weigher of each world sees the smudge: every rehearsal costs karma.",
    fx: { revive: "full" },
    lx: { resist: 0.2 },
    from: ["breach"],
    train: "Read your own ending, and refuse it, every day.",
  },
  {
    id: "borrowed-year",
    name: "Borrowed Year",
    kind: "breach",
    rarity: "mythic",
    blurb: "A year has only so many days. Yours has more, taken from later.",
    combat: "Nothing in a fight: the time is spent elsewhere.",
    life: "Two more action points every year.",
    limit: "It's borrowed: four years off the end of your life.",
    lx: { ap: 2, life: -4 },
    from: ["breach"],
    train: "Live two days in one, and don't look at the bill.",
  },
  {
    id: "null-script",
    name: "Null Script",
    kind: "breach",
    rarity: "mythic",
    blurb: "Energy follows rules. You learned to read them aloud backwards.",
    combat: "Energy aimed at you comes apart: 35% less from foes whose power is energy, and your blows go through guards and wards.",
    life: "Curses and seals struggle to hold you.",
    limit: "Unlearning energy costs you your own: rehearsing it takes a little of your world's energy away.",
    fx: { vs: { tags: ["energy"], taken: 0.35, note: "energy comes apart" }, pierce: 0.2 },
    lx: { resist: 0.15 },
    from: ["breach"],
    train: "Take a spell apart word by word until it forgets what it was.",
  },
  {
    id: "unwritten-hand",
    name: "Unwritten Hand",
    kind: "breach",
    rarity: "mythic",
    blurb: "Some skills need a teacher. Yours don't need anyone.",
    combat: "Nothing in a fight on its own.",
    life: "Every skill grows alone, all the way to level 10, with no teacher. Skills level 10% faster.",
    limit: "You stop needing people, and they feel it: rehearsing it costs mood and charm.",
    lx: { solo: 10, learn: 0.1 },
    from: ["breach"],
    train: "Teach yourself a thing nobody ever wrote down.",
  },
  {
    id: "twice-told",
    name: "Twice Told",
    kind: "breach",
    rarity: "mythic",
    blurb: "A soul carries only so much from one life to the next. Yours carries more.",
    combat: "Nothing in a fight.",
    life: "Your soul can carry two more skills into your next life.",
    limit: "Each rehearsal spends a year of this one.",
    lx: { slots: 2 },
    from: ["breach"],
    train: "Remember a life you haven't lived yet.",
  },
];

/** The law each Breach breaks and its toll, for the Codex and the Skills tab. */
export const BREACH_LAWS: BreachLaw[] = [
  { id: "unceilinged", law: "the ceiling at the top of a world", toll: "a year of life" },
  { id: "before-the-bell", law: "the faster one strikes first", toll: "6 health" },
  { id: "ledger-error", law: "death", toll: "2 karma" },
  { id: "borrowed-year", law: "the number of days in a year", toll: "6 mood" },
  { id: "null-script", law: "energy", toll: "a little of your world's energy" },
  { id: "unwritten-hand", law: "needing a teacher", toll: "4 mood and a little charm" },
  { id: "twice-told", law: "the soul's one-life limit", toll: "a year of life" },
];
