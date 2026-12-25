// Kakusei Life: the curses themselves (since 0.29): who lays each, what it
// does while it holds, how it breaks and the skill it leaves. Pure data and
// sums, with no engine imports, so skills, the body and fights can add a
// curse's effects without a loop between modules. The rest is in curses.ts.
import type { Combat, Life, LifeFx, StatId } from "./core.ts";

/** What a curse does each year besides its numbers. */
export type Yearly = "eagle" | "wander" | "era" | "battle" | "hunt" | "venom" | "burn" | "heart" | "ruin" | "book";
/** What helps you break it. */
export type Help = "faithful" | "money" | "karma" | "favour" | "people" | "name" | "giveback" | "pieces";

export interface CurseDef {
  id: string;
  name: string;
  jp: string;
  /** The gods who lay it (ids), or "mortal" for a curse-caster. */
  by: string[];
  /** 1 (a nuisance) to 5 (a myth's worst): the skill it leaves follows this. */
  sev: number;
  /** The myth, in a line. */
  myth: string;
  /** What it does while it holds. */
  bite: string;
  /** Years to live it through. */
  years: number;
  /** How you break it. */
  breakWay: string;
  /** What helps break it (besides the stat). */
  stat: StatId;
  help?: Help;
  /** Breaking it is a fight: this foe, at this share of your power. */
  trial?: { name: string; mult: number; tags: string[]; moves: string[] };
  /** Harder than its severity says (Gleipnir: nothing breaks it). */
  hard?: number;
  fx?: Combat;
  lx?: Partial<Record<Exclude<keyof LifeFx, "gain">, number>>;
  /** Training of every stat, −0.5 is half. */
  gain?: number;
  /** Health taken off the most you can have. */
  cap?: number;
  year?: Yearly;
  /** No children while it holds (Nut's curse). */
  barren?: boolean;
  /** The skill it leaves you with. */
  skill: string;
}

/** A curse on you: which, from whom, since what age, years left to live it through, tries to break it, and its own count. */
export interface CurseOn {
  id: string;
  by: string;
  since: number;
  left: number;
  tries: number;
  /** Pieces found (Set's scattering). */
  n?: number;
  /** Your own birth year, while you're thrown through the ages (Thoth). */
  home?: number;
  /** The last year you tried to break it. */
  tried?: number;
}

export const CURSES: CurseDef[] = [
  // ---------------------------------------------------------------- Greek
  {
    id: "eagle", name: "The Eagle at the Liver", jp: "鷲", by: ["zeus"], sev: 5, years: 12, stat: "body",
    myth: "For giving fire to people, Prometheus was chained to a rock, and every day Zeus's eagle ate his liver, which grew back every night.",
    bite: "Each year the eagle tears you open: 30 health gone at the year's turn, 20 less health at most, and wounds heal slower.",
    breakWay: "Bring the eagle down, as Heracles did with an arrow: a fight with Zeus's eagle.",
    trial: { name: "Zeus's Eagle", mult: 1.1, tags: ["divine", "beast"], moves: ["maul", "gnash", "smite"] },
    cap: 20, lx: { heal: -8 }, year: "eagle", skill: "cs-titan-liver",
  },
  {
    id: "boulder", name: "The Boulder That Rolls Back", jp: "岩", by: ["hades", "zeus"], sev: 4, years: 10, stat: "body",
    myth: "Sisyphus cheated death twice, so in the underworld he must roll a boulder up a hill, and every time it nears the top it rolls back down.",
    bite: "Half of all your training rolls back down: every stat trains at half.",
    breakWay: "Get it to the top once: a test of your body, and every failed try leaves you a little higher.",
    gain: -0.5, skill: "cs-uphill",
  },
  {
    id: "spider", name: "The Weaver's Shape", jp: "蛛", by: ["athena"], sev: 4, years: 8, stat: "control", help: "favour",
    myth: "Arachne boasted she wove better than Athena, and her tapestry had no flaw; the goddess turned her into a spider, to weave forever.",
    bite: "You're a spider while it holds: no speech (2 social points fewer, no talking foes down), no work for your hands (40 less money a year), but quick and hard to catch.",
    breakWay: "Weave something even the goddess can't fault: a test of control, easier with Athena's favour.",
    fx: { dodge: 0.05, talk: -1, dealt: -0.05 }, lx: { social: -2, money: -40 }, skill: "cs-silk",
  },
  {
    id: "longway", name: "The Long Way Home", jp: "海", by: ["poseidon"], sev: 4, years: 10, stat: "mind",
    myth: "Odysseus blinded Poseidon's son, and the sea god kept him from home for ten years; the seer told him to carry an oar inland until someone asked what it was.",
    bite: "Every year the sea throws you somewhere else in your world, and the people you know drift from you.",
    breakWay: "Carry an oar inland until someone asks what it is: a test of mind, easier with every year you've wandered.",
    lx: { bond: -0.3 }, year: "wander", skill: "cs-oar",
  },
  {
    id: "stone", name: "The Tattler's Stone", jp: "礫", by: ["hermes"], sev: 3, years: 6, stat: "mind", help: "karma",
    myth: "Battus saw Hermes steal Apollo's cattle and swore to keep quiet, then told the first stranger who asked; the stranger was Hermes, and he turned Battus to stone.",
    bite: "Your limbs are slowly turning to stone: 10% easier to hit, 5% harder to hurt, and a heavy mood.",
    breakWay: "Keep your word to Hermes: a test of mind, easier the better your karma.",
    fx: { dodge: -0.1, taken: 0.05 }, lx: { mood: -3 }, skill: "cs-stone-skin",
  },
  {
    id: "necklace", name: "Harmonia's Necklace", jp: "環", by: ["hephaestus"], sev: 4, years: 10, stat: "charm", help: "money",
    myth: "Hephaestus forged a beautiful necklace for Harmonia's wedding and cursed it out of spite: it brought ruin to everyone who wore it, for generations.",
    bite: "You can't take it off: bad luck follows you, the people you love sicken sooner, and some years ruin falls on someone near you.",
    breakWay: "Give it to a temple and walk away: it costs money, and your charm decides whether the priests will take it.",
    lx: { luck: -0.15, care: -0.3 }, year: "ruin", skill: "cs-forge-wise",
  },
  // ---------------------------------------------------------------- Norse
  {
    id: "sleep", name: "The Sleep-Thorn", jp: "眠", by: ["odin"], sev: 4, years: 6, stat: "spirit", help: "faithful",
    myth: "Odin pricked the valkyrie Brynhild with a sleep-thorn for defying him, and she slept on a mountain in a ring of fire until a fearless rider came through it.",
    bite: "You sleep through most of each year: 3 action points fewer.",
    breakWay: "Someone who loves you rides through the fire: much easier with someone at 70 bond or more, and a test of spirit.",
    lx: { ap: -3 }, skill: "cs-waking-fire",
  },
  {
    id: "venom", name: "Venom in the Eyes", jp: "毒", by: ["thor", "odin", "tyr"], sev: 5, years: 12, stat: "spirit", help: "faithful",
    myth: "When the gods caught Loki they bound him under a serpent whose venom drips on his face; his wife Sigyn holds a bowl to catch it, and when she empties it the venom falls and he writhes, and the earth shakes.",
    bite: "Venom in your eyes: you see poorly (12% easier to hit, 4% fewer criticals, half from reading), and some years the bowl spills and you writhe (20 health).",
    breakWay: "Someone faithful holds the bowl while you work free: much easier with someone at 70 bond or more, and a test of spirit.",
    fx: { dodge: -0.12, crit: -0.04 }, lx: { read: -0.5 }, year: "venom", skill: "cs-venom-sight",
  },
  {
    id: "fetter", name: "The Fetter Gleipnir", jp: "縛", by: ["tyr"], sev: 5, years: 15, stat: "body", hard: 0.4,
    myth: "The gods bound the great wolf with Gleipnir, made from the sound of a cat's step, a woman's beard, a mountain's roots, a fish's breath and a bird's spit: thin as silk, and nothing breaks it.",
    bite: "You're bound: 1 action point fewer, 8% easier to hit, 5% softer blows, and you can hardly run.",
    breakWay: "Nothing breaks Gleipnir, they say, until the end of the world: the odds are small, but each try is a little better.",
    fx: { dodge: -0.08, dealt: -0.05, flee: -0.5 }, lx: { ap: -1 }, skill: "cs-wolf-patience",
  },
  {
    id: "battle", name: "The Everlasting Battle", jp: "戦", by: ["freyja"], sev: 4, years: 8, stat: "body",
    myth: "To win back her necklace, Freyja had to set two kings at war forever: every night the fallen rise, and in the morning the battle begins again.",
    bite: "Every year you're pulled into the battle that never ends: a fight you can't refuse, and you rise from it each night.",
    breakWay: "An outsider ends it in the old tale; here, you break the battle yourself: a fight with its champion.",
    trial: { name: "The Champion of the Endless Field", mult: 1.15, tags: ["divine"], moves: ["heavy", "steel-flurry", "smite"] },
    year: "battle", skill: "cs-rise-nightly",
  },
  {
    id: "unwept", name: "Unwept", jp: "涙", by: ["hel"], sev: 4, years: 10, stat: "charm", help: "people",
    myth: "Hel would give Baldr back only if every thing in the world wept for him; one old giantess would not, and he stayed among the dead.",
    bite: "Half of you belongs to Hel: 25 less health at most, and a cold mood that never lifts far.",
    breakWay: "Everyone you know must weep for you: at least three people in your life, and every one of them at 50 bond or more.",
    cap: 25, lx: { mood: -6 }, skill: "cs-half-face",
  },
  {
    id: "ring", name: "Andvari's Ring", jp: "指", by: ["loki"], sev: 3, years: 8, stat: "mind", help: "giveback",
    myth: "Loki forced the dwarf Andvari to give up his gold and his ring; Andvari cursed the ring to bring death to whoever held it, and Loki gladly passed it on.",
    bite: "Gold comes to you (60 more money a year), and so does death: more trouble finds you, and some years ruin falls on someone near you.",
    breakWay: "Give the ring away: it always works, but its gold goes with it and someone else carries the curse (karma −3).",
    lx: { money: 60, trouble: 0.1 }, year: "ruin", skill: "cs-dwarf-nose",
  },
  // ---------------------------------------------------------------- Egyptian
  {
    id: "noday", name: "No Day of Your Own", jp: "日", by: ["ra"], sev: 3, years: 8, stat: "mind", help: "favour",
    myth: "Ra forbade the sky goddess Nut to give birth on any day of the year; Thoth won five new days from the moon at a game, and on them her children were born.",
    bite: "No day of the year is yours: 1 action point fewer, and no children are born to you.",
    breakWay: "Win days from the moon at a game, as Thoth did: a test of mind, easier with Thoth's favour.",
    lx: { ap: -1 }, barren: true, skill: "cs-stolen-days",
  },
  {
    id: "eye", name: "The Eye of Ra", jp: "獅", by: ["ra"], sev: 5, years: 6, stat: "body", help: "money",
    myth: "Ra sent his Eye, the lioness Sekhmet, to punish people; she would have killed them all, so Ra had beer dyed red like blood, and she drank it, slept, and woke calm.",
    bite: "The lioness hunts you: every year she finds you, and you fight for your life.",
    breakWay: "Red beer, as in the myth: pay for the jars and she drinks, sleeps and wakes calm. It always works if you can pay.",
    year: "hunt", skill: "cs-lioness",
  },
  {
    id: "heart", name: "A Heart Too Heavy", jp: "秤", by: ["osiris", "anubis"], sev: 4, years: 10, stat: "spirit", help: "karma",
    myth: "In the Hall of Two Truths each heart is weighed against the feather of Maat; a heart heavy with wrong is eaten by Ammit, part lion, part hippo, part crocodile.",
    bite: "Your heart was weighed and found heavy: while your karma is below zero you lose 15 health a year, and your mood sinks.",
    breakWay: "Lighten your heart: reach karma 20 or more, then face the scale again (a test of spirit).",
    lx: { mood: -2 }, year: "heart", skill: "cs-feather",
  },
  {
    id: "clay", name: "The Clay Serpent", jp: "蛇", by: ["isis"], sev: 4, years: 8, stat: "spirit", help: "name",
    myth: "Isis made a serpent from clay and Ra's spittle; it bit the sun god, and she would cure him only if he told her his secret name.",
    bite: "The serpent's venom burns in you: 10 health a year and 6% softer blows.",
    breakWay: "Tell her your secret name: it always works, but your family name's gift leaves you for good.",
    fx: { dealt: -0.06 }, year: "burn", skill: "cs-name-keeper",
  },
  {
    id: "book", name: "The Stolen Book", jp: "書", by: ["thoth"], sev: 4, years: 10, stat: "mind", help: "giveback",
    myth: "Prince Naneferkaptah stole the Book of Thoth from under the river and learned the speech of beasts and gods; Thoth's anger took his wife and son.",
    bite: "You know more than you should (study 20% better, reading 30% better), and the people you love pay for it: bonds fade and some years ruin falls on one of them.",
    breakWay: "Put the book back in its tomb: it always works, but you forget some of it (mind −10).",
    lx: { read: 0.3, care: -0.5 }, year: "book", skill: "cs-beast-speech",
  },
  {
    id: "reckoning", name: "Out of the Reckoning", jp: "時", by: ["thoth"], sev: 5, years: 8, stat: "mind",
    myth: "Thoth reckons the years and keeps the gods' calendar. In Kakusei's telling, whoever he strikes from his reckoning belongs to no year at all.",
    bite: "Each year you wake in a different age of your world, with its own dangers and arts, and everyone you knew drifts from you.",
    breakWay: "Find your own year again: a test of mind, easier with every age you've seen.",
    lx: { bond: -0.4 }, year: "era", skill: "cs-hour-walker",
  },
  {
    id: "scattered", name: "Scattered", jp: "散", by: ["set"], sev: 5, years: 14, stat: "mind", help: "pieces",
    myth: "Set killed his brother Osiris and cut him into fourteen pieces, scattered over Egypt; Isis searched the land and found all of them but one.",
    bite: "Your strength lies in pieces across your world: 30 less health at most, and every stat trains at 30% less, until you gather them.",
    breakWay: "Search for the pieces: each search finds some (more with mind and luck), and thirteen of the fourteen are enough, as they were for Isis.",
    cap: 30, gain: -0.3, skill: "cs-reassembled",
  },
  // ---------------------------------------------------------------- mortal curse-casters (folk curses, Kakusei's own telling)
  {
    id: "evil-eye", name: "The Evil Eye", jp: "眼", by: ["mortal"], sev: 1, years: 3, stat: "spirit",
    myth: "An envious glance that sours your luck: a folk belief in many lands.",
    bite: "Your luck sours and your mood with it.",
    breakWay: "Wear a charm against it and look them in the eye: a test of spirit.",
    lx: { luck: -0.1, mood: -3 }, skill: "cs-eye-ward",
  },
  {
    id: "dying-word", name: "A Dying Curse", jp: "怨", by: ["mortal"], sev: 2, years: 5, stat: "spirit", help: "karma",
    myth: "Someone you killed spent their last breath on you.",
    bite: "Trouble finds you more, and your blows land 4% softer.",
    breakWay: "Make amends at their grave: a test of spirit, easier the better your karma.",
    fx: { dealt: -0.04 }, lx: { trouble: 0.1 }, skill: "cs-grave-calm",
  },
  {
    id: "knot", name: "The Hex-Knot", jp: "結", by: ["mortal"], sev: 2, years: 4, stat: "mind",
    myth: "A knot tied with a lock of your hair, and a curse tied into it: folk magic from many lands.",
    bite: "Your days tangle: 1 action point fewer.",
    breakWay: "Find the knot and untie it: a test of mind.",
    lx: { ap: -1 }, skill: "cs-knot-undoer",
  },
  {
    id: "blood-grudge", name: "A Blood Grudge", jp: "血", by: ["mortal"], sev: 3, years: 6, stat: "charm", help: "money",
    myth: "A family's curse on yours, for something your forebears did.",
    bite: "Bonds fade faster, the people you love sicken sooner, and you take 5% more from every blow.",
    breakWay: "Settle it with their family: it costs money, and charm decides whether they'll take it.",
    fx: { taken: -0.05 }, lx: { bond: -0.2, care: -0.2 }, skill: "cs-old-debts",
  },
];

const BY_ID = new Map(CURSES.map((d) => [d.id, d]));
export const curseDef = (id: string) => BY_ID.get(id);
export const cursesOf = (l: Pick<Life, "curses">): CurseOn[] => l.curses ?? [];
export const isGodCurse = (d: CurseDef) => d.by[0] !== "mortal";
/** Curses a god lays, from their own myth. */
export const godCurses = (god: string) => CURSES.filter((d) => d.by.includes(god));

// ---------------------------------------------------------------- what curses do while they hold

/** Combat effects of every curse on you, summed (systems.ts kitFor adds them). */
export function curseFx(l: Pick<Life, "curses">): Combat | null {
  const on = cursesOf(l);
  if (!on.length) return null;
  const sum: Combat = {};
  for (const x of on) {
    const fx = curseDef(x.id)?.fx;
    if (!fx) continue;
    for (const [k, v] of Object.entries(fx) as [keyof Combat, number][]) if (typeof v === "number") (sum as Record<string, number>)[k] = ((sum as Record<string, number>)[k] ?? 0) + v;
  }
  return sum;
}

/** An everyday effect of every curse on you (skills.ts lifeFx adds it). */
export function curseLife(l: Pick<Life, "curses">, key: Exclude<keyof LifeFx, "gain">): number {
  let n = 0;
  for (const x of cursesOf(l)) n += curseDef(x.id)?.lx?.[key] ?? 0;
  return n;
}

/** Training lost to curses, the same for every stat (skills.ts gainFx adds it). */
export const curseGain = (l: Pick<Life, "curses">) => cursesOf(l).reduce((n, x) => n + (curseDef(x.id)?.gain ?? 0), 0);
/** Health taken off the most you can have (body.ts healthCap). */
export const curseCap = (l: Pick<Life, "curses">) => cursesOf(l).reduce((n, x) => n + (curseDef(x.id)?.cap ?? 0), 0);
/** No children while Nut's curse holds. */
export const cursedBarren = (l: Pick<Life, "curses">) => cursesOf(l).some((x) => curseDef(x.id)?.barren);

/** The level of the skill a curse leaves: its severity when lived through, twice that when broken. */
export const skillLv = (d: CurseDef, how: "broke" | "lived") => Math.min(10, how === "broke" ? d.sev * 2 : d.sev);
