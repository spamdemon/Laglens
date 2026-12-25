// Kakusei Life: skills a curse leaves you (curses.ts, since 0.29). Each curse
// leaves one, whether you broke it or lived it through: breaking it leaves the
// skill at twice the level. A god's curse leaves a rarer skill than a mortal
// curse-caster's, and the worse the curse the rarer it is.
import type { AbilityDef } from "./skills.ts";
import type { Rarity } from "./core.ts";

type S = Omit<AbilityDef, "kind" | "from" | "rarity"> & { rarity: Rarity };
const S = (x: S): AbilityDef => ({ ...x, kind: "skill", from: ["curse"] });

export const CURSE_SKILLS: AbilityDef[] = [
  S({
    id: "cs-titan-liver", name: "Titan's Liver", rarity: "mythic",
    blurb: "What the eagle tore out every day grew back every night. It still does.",
    combat: "4 health back each round, and 3 more once you're below 40.", life: "8 more health a year, and wounds heal faster.", limit: "Some part of you still waits for the eagle every year.",
    fx: { regen: 4, rally: 3 }, lx: { heal: 8 },
  }),
  S({
    id: "cs-uphill", name: "Uphill Heart", rarity: "legendary",
    blurb: "You pushed the boulder up a thousand times. Nothing feels heavy now.",
    combat: "10 more stamina, and 8% harder hits when you're nearly beaten.", life: "Every stat trains 8% better.", limit: "You never quite believe anything is finished.",
    fx: { stamina: 10, desperate: 0.08 }, lx: { gain: { body: 0.08, spirit: 0.08, control: 0.08, mind: 0.08, charm: 0.08 } },
  }),
  S({
    id: "cs-silk", name: "Silk-Spinner", rarity: "legendary",
    blurb: "Eight legs taught you a patience and a precision no hands ever had.",
    combat: "6% chance a hit leaves them tangled and unable to answer, and 4% harder to hit.", life: "You can carve and craft finer work (20% better).", limit: "You catch yourself waiting in corners.",
    fx: { stun: 0.06, dodge: 0.04 }, lx: { craft: 0.2 },
  }),
  S({
    id: "cs-oar", name: "Wayfinder's Oar", rarity: "legendary",
    blurb: "Ten years of the sea throwing you about, and you always found the way.",
    combat: "Much better odds of getting away, and 3% harder to hit.", life: "Travel costs you no time at all.", limit: "No place ever quite feels like home again.",
    fx: { flee: 0.3, dodge: 0.03 }, lx: { travel: true },
  }),
  S({
    id: "cs-stone-skin", name: "Battus's Grey", rarity: "epic",
    blurb: "The stone went back out of your limbs, but some of it stayed in your skin.",
    combat: "8% less from every blow.", life: "Illness, poison and curses take less hold (10%).", limit: "You feel the cold more than you used to.",
    fx: { taken: 0.08 }, lx: { resist: 0.1 },
  }),
  S({
    id: "cs-forge-wise", name: "Forge-Wise", rarity: "legendary",
    blurb: "You wore a god's spite around your neck long enough to learn how it was made.",
    combat: "Your weapon hits 10% harder and goes through guards a little (5%).", life: "Crafting 30% better, and shops 10% cheaper: you know what things are worth.", limit: "You can't wear jewellery without flinching.",
    fx: { weapon: 0.1, pierce: 0.05 }, lx: { craft: 0.3, discount: 0.1 },
  }),
  S({
    id: "cs-waking-fire", name: "Waking Fire", rarity: "legendary",
    blurb: "You slept inside a ring of fire. Now you hardly need to sleep at all.",
    combat: "Fear can't freeze you, and your presence weighs 10% more.", life: "1 more action point a year.", limit: "Some nights you dream of the fire and wake up shouting.",
    fx: { steady: true, presence: 0.1 }, lx: { ap: 1 },
  }),
  S({
    id: "cs-venom-sight", name: "Venom-Sight", rarity: "mythic",
    blurb: "With venom in your eyes you learned to see without them.",
    combat: "You see through hiding and tricks (30%), and 6% more criticals: you know where it hurts.", life: "Illness, poison and curses take 25% less hold.", limit: "Bright light still makes your eyes stream.",
    fx: { sense: 0.3, crit: 0.06 }, lx: { resist: 0.25 },
  }),
  S({
    id: "cs-wolf-patience", name: "Wolf's Patience", rarity: "mythic",
    blurb: "Bound by a fetter nothing breaks, you learned to wait for the one moment that matters.",
    combat: "20% harder hits when you're nearly beaten, 5% more criticals, and once a fight, everything you held back at once.", life: "Nothing about the years makes you hurry.", limit: "You hate anything around your wrists.",
    fx: { desperate: 0.2, crit: 0.05, burst: { dealt: 0.8, hp: 15, note: "The fetter snaps: everything you held back, at once." } },
  }),
  S({
    id: "cs-rise-nightly", name: "Rise Each Night", rarity: "legendary",
    blurb: "You fell on the endless field a hundred times, and rose every night.",
    combat: "Once a life, a killing blow leaves you standing; and 2 health back each round below 40.", life: "Nothing about a bad fight stays with you.", limit: "Some mornings you can't tell which day it is.",
    fx: { revive: "low", rally: 2 },
  }),
  S({
    id: "cs-half-face", name: "Half-Dead Face", rarity: "legendary",
    blurb: "Hel let you go, but half your face kept her look.",
    combat: "Your presence weighs 15% more, fear can't freeze you, and 5% less from every blow.", life: "5 more years of life: the dead are in no hurry for you.", limit: "Children cry when they see you.",
    fx: { presence: 0.15, steady: true, taken: 0.05 }, lx: { life: 5 },
  }),
  S({
    id: "cs-dwarf-nose", name: "Dwarf-Gold Nose", rarity: "epic",
    blurb: "You carried a dwarf's cursed gold long enough to smell where more of it lies.",
    combat: "Nothing in a fight; everything after it.", life: "40 more money a year, and more good finds (8%).", limit: "You count other people's coins without meaning to.",
    lx: { money: 40, luck: 0.08 },
  }),
  S({
    id: "cs-stolen-days", name: "Five Stolen Days", rarity: "epic",
    blurb: "You won days from the moon, as Thoth did. They're still yours.",
    combat: "Nothing in a fight.", life: "1 more action point a year: days nobody else has.", limit: "You lose track of the date.",
    lx: { ap: 1 },
  }),
  S({
    id: "cs-lioness", name: "Lioness-Blooded", rarity: "mythic",
    blurb: "You fought the Eye of Ra every year until she slept. Some of her stayed in you.",
    combat: "12% harder hits, 5% more criticals, and your first attack can't miss.", life: "Nothing scares you the way it used to.", limit: "The smell of beer turns your stomach.",
    fx: { dealt: 0.12, crit: 0.05, first: true },
  }),
  S({
    id: "cs-feather", name: "Feather-Light Heart", rarity: "legendary",
    blurb: "Your heart was weighed again, and this time it was light as the feather.",
    combat: "5% harder to hit.", life: "Illness, poison and curses take 15% less hold, 5 more health a year, and a lighter mood.", limit: "You feel every wrong you do, at once.",
    fx: { dodge: 0.05 }, lx: { resist: 0.15, heal: 5, mood: 2 },
  }),
  S({
    id: "cs-name-keeper", name: "Name-Keeper", rarity: "legendary",
    blurb: "You learned what a true name weighs, and how to keep one.",
    combat: "10% chance to curse a foe (no healing for the rest of the fight), and fear can't freeze you.", life: "Illness, poison and curses take 15% less hold.", limit: "You never tell anyone your full name.",
    fx: { curse: 0.1, steady: true }, lx: { resist: 0.15 },
  }),
  S({
    id: "cs-beast-speech", name: "Speech of Beasts", rarity: "legendary",
    blurb: "You read a page of Thoth's book, and you never forgot it.",
    combat: "Beasts falter: 10% harder hits on them and 10% less from them, and a better chance foes back down.", life: "Reading 15% better, and skills level a little faster (5%).", limit: "Birds won't stop talking to you.",
    fx: { talk: 0.15, vs: { tags: ["beast"], dealt: 0.1, taken: 0.1, note: "You speak their tongue: beasts falter." } }, lx: { read: 0.15, learn: 0.05 },
  }),
  S({
    id: "cs-hour-walker", name: "Hour-Walker", rarity: "mythic",
    blurb: "Thrown through every age of your world, you came back knowing how time bends.",
    combat: "Your first attack can't miss, and 8% harder to hit: you've seen this moment before.", life: "Skills and techniques grow 10% faster.", limit: "You talk about things that haven't happened yet.",
    fx: { first: true, dodge: 0.08 }, lx: { learn: 0.1, tech: 0.1 },
  }),
  S({
    id: "cs-reassembled", name: "Reassembled", rarity: "mythic",
    blurb: "You were put back together from thirteen of fourteen pieces, and it held.",
    combat: "Once a life, a killing blow can't kill you: you get back up whole. And 2 health back each round.", life: "Lost limbs grow back.", limit: "Something is still missing, and you'll never find it.",
    fx: { revive: "full", regen: 2 }, lx: { regrow: true },
  }),
  // Mortal curse-casters' curses leave lesser skills.
  S({
    id: "cs-eye-ward", name: "Eye-Ward", rarity: "uncommon",
    blurb: "You learned to meet an envious stare and shrug it off.",
    combat: "Nothing in a fight.", life: "Illness, poison and curses take 10% less hold, and a little more luck (3%).", limit: "You still knock on wood.",
    lx: { resist: 0.1, luck: 0.03 },
  }),
  S({
    id: "cs-grave-calm", name: "Grave-Calm", rarity: "rare",
    blurb: "You made peace with someone you killed. Nothing rattles you now.",
    combat: "Fear can't freeze you.", life: "A steadier mood.", limit: "You visit graves of people you didn't know.",
    fx: { steady: true }, lx: { mood: 2 },
  }),
  S({
    id: "cs-knot-undoer", name: "Knot-Undoer", rarity: "rare",
    blurb: "You found the knot with your hair in it and untied the curse in it.",
    combat: "You get through guards and wards a little (5%).", life: "Illness, poison and curses take 10% less hold.", limit: "You can't leave a knot tied.",
    fx: { pierce: 0.05 }, lx: { resist: 0.1 },
  }),
  S({
    id: "cs-old-debts", name: "Old Debts Paid", rarity: "rare",
    blurb: "You settled a grudge older than you were.",
    combat: "2 health back each round once you're below 40.", life: "Time with people counts 10% more.", limit: "You keep accounts of everything.",
    fx: { rally: 2 }, lx: { bond: 0.1 },
  }),
  S({
    id: "cs-breaker", name: "Curse-Breaker", rarity: "rare",
    blurb: "You've broken a curse. Every one you break makes the next easier.",
    combat: "4% chance to curse a foe back (no healing for the rest of the fight).", life: "Illness, poison and curses take 8% less hold, and curses break more often.", limit: "Curse-casters know you on sight.",
    fx: { curse: 0.04 }, lx: { resist: 0.08 },
  }),
];
