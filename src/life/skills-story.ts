// Kakusei Life: skills written into your story. Anomalies are cracks in it:
// pages skipped, lines doubled, a branch that shouldn't exist. The Seven
// Lights and the Seven Shadows are what your story is written with: the
// virtues and vices you keep choosing, each with its opposite. Holding three
// of one side, or all seven, adds a set bonus. Every name here is Kakusei's own.
import type { AbilityDef } from "./skills.ts";

export const ANOMALIES: AbilityDef[] = [
  {
    id: "skipped-page",
    name: "Skipped Page",
    kind: "skill",
    rarity: "legendary",
    blurb: "The page where you died went missing. The story carried on without it.",
    combat: "Once a life, a killing blow leaves you standing, badly hurt.",
    life: "Close calls don't shake you.",
    limit: "You're never quite whole: wounds heal 10% slower.",
    fx: { revive: "low" },
    lx: { heal: -0.1, mood: 1 },
    from: ["anomaly"],
    soul: true,
  },
  {
    id: "doubled-line",
    name: "Doubled Line",
    kind: "skill",
    rarity: "legendary",
    blurb: "Your story wrote one of your lines twice, and both happened.",
    combat: "After a win, a 12% chance to copy a skill your foe used.",
    life: "One more action point a year, and skills level 8% faster: you've practised twice.",
    limit: "People hear you say things you've already said.",
    fx: { copy: 0.12 },
    lx: { ap: 1, learn: 0.08, bond: -0.03 },
    from: ["anomaly"],
    soul: true,
  },
  {
    id: "torn-margin",
    name: "Torn Margin",
    kind: "skill",
    rarity: "legendary",
    blurb: "The edge of your page is torn, and you can see what's written off it.",
    combat: "You see through hiding and illusions (+20%), and your hits go through guards (+15%).",
    life: "You find things that were never written in: 10% more good fortune.",
    limit: "What's off the page can see you too: more trouble finds you.",
    fx: { sense: 0.2, pierce: 0.15 },
    lx: { luck: 0.1, trouble: 0.1 },
    from: ["anomaly"],
    soul: true,
  },
  {
    id: "branch-ghost",
    name: "Branch Ghost",
    kind: "skill",
    rarity: "legendary",
    blurb: "A you from the timeline that didn't happen walks beside you.",
    combat: "Below 40 health your other self steadies you: +3 health a round, and 5% more dodging.",
    life: "Techniques come 8% faster: two of you are learning.",
    limit: "You dream of a life you didn't live.",
    fx: { rally: 3, dodge: 0.05 },
    lx: { tech: 0.08, mood: -1 },
    from: ["anomaly"],
    soul: true,
  },
  {
    id: "ink-blot",
    name: "Ink Blot",
    kind: "skill",
    rarity: "mythic",
    blurb: "A blot of ink where a skill should be. No one can read what it was meant to say.",
    combat: "Your blows land strangely: 8% more critical hits, and a 6% chance a hit leaves them unable to answer.",
    life: "Everything you learn smudges into everything else: all training gives 4% more.",
    limit: "It can't be fused, and no teacher can explain it.",
    fx: { crit: 0.08, stun: 0.06 },
    lx: { gain: { body: 0.04, spirit: 0.04, control: 0.04, mind: 0.04 } },
    from: ["anomaly"],
    soul: true,
  },
];

/** The inner voice's last step: it has a mind of its own now. */
export const ADVISOR: AbilityDef[] = [
  {
    id: "second-self",
    name: "Second Self",
    kind: "skill",
    rarity: "unique",
    blurb: "The voice in your head woke up. It's someone now, and it's on your side.",
    combat: "It watches your back while you watch theirs: 8% more dodging and critical hits, and fear can't touch you.",
    life: "One more action point a year: it gets things done while you sleep. Skills level 10% faster.",
    limit: "It has opinions, and it's right just often enough to be annoying.",
    fx: { dodge: 0.08, crit: 0.08, steady: true },
    lx: { ap: 1, learn: 0.1, mood: -1 },
    from: ["evolve"],
    train: "Argue with it, and lose.",
  },
];

/** What earns each Light and Shadow, in words, and its opposite. */
export interface StoryMark {
  id: string;
  side: "light" | "shadow";
  /** The one on the other side it can't share a soul with. */
  opposite: string;
  /** Deeds that count towards it, as mark names. */
  marks?: string[];
  /** How many marks it needs. */
  need?: number;
  how: string;
}

const light = (id: string, name: string, blurb: string, combat: string, life: string, limit: string, fx: AbilityDef["fx"], lx: AbilityDef["lx"]): AbilityDef => ({
  id,
  name,
  kind: "trait",
  rarity: "epic",
  blurb,
  combat,
  life,
  limit,
  fx,
  lx,
  from: ["deeds"],
});

export const LIGHTS: AbilityDef[] = [
  light("open-hand", "Open Hand", "You help without being asked.", "Foes sometimes back down: 8% chance before it starts.", "One more social point a year, and bonds grow 15% faster.", "Everyone asks you for favours.", { talk: 0.08 }, { social: 1, bond: 0.15 }),
  light("shared-bread", "Shared Bread", "What you have, you share.", "Below 40 health: +2 health a round.", "Good fortune finds you (+8%), and food costs you less.", "You're always a little short of money.", { rally: 2 }, { luck: 0.08, discount: 0.03, money: -1 }),
  light("spared-blade", "Spared Blade", "You've had the killing blow, and held it.", "Your guard is better: 6% less damage taken.", "Those you spared warn you: fewer ambushes.", "Some of them come back for you.", { taken: 0.06 }, { safe: 0.05, trouble: 0.03 }),
  light("stillwater-heart", "Stillwater Heart", "Nothing makes you hurry.", "Fear can't touch you.", "Your mood never falls below 30.", "You're slow to start anything.", { steady: true }, { floor: 30 }),
  light("unresting-plough", "Unresting Plough", "You work every day, and it shows.", "5 more stamina in a fight.", "One more action point a year, and all training gives 4% more.", "You don't know how to rest.", { stamina: 5 }, { ap: 1, gain: { body: 0.04, spirit: 0.04, control: 0.04, mind: 0.04 }, mood: -1 }),
  light("bowed-reed", "Bowed Reed", "Strong, and quiet about it.", "Foes underestimate you: 5% more critical hits.", "People trust you: bonds grow 10% faster.", "Rivals take your silence for weakness.", { crit: 0.05 }, { bond: 0.1 }),
  light("clear-spring", "Clear Spring", "You've never told a lie that mattered.", "You see through tricks and illusions (+15%).", "Friends don't betray you.", "You're a terrible liar when you need to be one.", { sense: 0.15 }, { nobetray: true }),
];

export const SHADOWS: AbilityDef[] = [
  light("iron-heel", "Iron Heel", "You've learned that fear works.", "Your presence weighs 15% more.", "Shopkeepers give you 4% off.", "No one loves you for it: bonds grow 15% slower.", { presence: 0.15 }, { discount: 0.04, bond: -0.15 }),
  light("bottomless-purse", "Bottomless Purse", "There's never enough.", "Nothing: greed doesn't fight.", "3 more money a year, one way or another.", "Thieves and taxmen both find you.", {}, { money: 3, trouble: 0.05 }),
  light("red-tide", "Red Tide", "When you're angry, you don't stop.", "10% harder hits, 5% more taken.", "Fewer people pick a fight with you.", "Your temper costs you: mood a year down.", { dealt: 0.1, taken: -0.05 }, { safe: 0.05, mood: -1 }),
  light("green-glass-eye", "Green Glass Eye", "You see what others have, and want it.", "You watch your rival's every move: 5% more dodging.", "You learn from watching rivals: techniques come 5% faster.", "Nothing you have feels like enough: mood down.", { dodge: 0.05 }, { tech: 0.05, mood: -2 }),
  light("long-sleep", "Long Sleep", "Tomorrow, maybe.", "Nothing: you'd rather not.", "You heal 15% faster and live 3 years longer.", "All training gives 5% less.", {}, { heal: 0.15, life: 3, gain: { body: -0.05, spirit: -0.05, control: -0.05, mind: -0.05 } }),
  light("crowned-mirror", "Crowned Mirror", "You've seen yourself, and you liked it.", "Your presence weighs 10% more, and fear can't touch you.", "Your name gets you 3% off.", "You can't admit a mistake: techniques come 8% slower.", { presence: 0.1, steady: true }, { discount: 0.03, tech: -0.08 }),
  light("forked-tongue", "Forked Tongue", "The truth is whatever works.", "Foes sometimes back down: 10% chance before it starts.", "Better prices: 6% off.", "Friends find out: bonds grow 10% slower.", { talk: 0.1 }, { discount: 0.06, bond: -0.1 }),
];

export const STORY_MARKS: StoryMark[] = [
  { id: "open-hand", side: "light", opposite: "iron-heel", marks: ["kind"], need: 6, how: "Help people in need: 6 kind deeds" },
  { id: "shared-bread", side: "light", opposite: "bottomless-purse", marks: ["give"], need: 5, how: "Give to those with nothing, 5 times" },
  { id: "spared-blade", side: "light", opposite: "red-tide", marks: ["mercy"], need: 3, how: "Show mercy 3 times: spare, tend, heal" },
  { id: "stillwater-heart", side: "light", opposite: "green-glass-eye", how: "Stillness 60 and age 25" },
  { id: "unresting-plough", side: "light", opposite: "long-sleep", how: "Body, spirit, control and mind all at 55" },
  { id: "bowed-reed", side: "light", opposite: "crowned-mirror", how: "Tier 5 in your world with karma +20" },
  { id: "clear-spring", side: "light", opposite: "forked-tongue", marks: ["honest"], need: 3, how: "Be honest when lying pays, 3 times" },
  { id: "iron-heel", side: "shadow", opposite: "open-hand", marks: ["cruel"], need: 4, how: "Frighten and hurt the weak, 4 times" },
  { id: "bottomless-purse", side: "shadow", opposite: "shared-bread", marks: ["greed"], need: 5, how: "Steal 5 times" },
  { id: "red-tide", side: "shadow", opposite: "spared-blade", marks: ["wrath"], need: 1, how: "Finish someone who can't fight back, or win 25 fights with karma −20" },
  { id: "green-glass-eye", side: "shadow", opposite: "stillwater-heart", how: "Keep a rival for years with karma −10" },
  { id: "long-sleep", side: "shadow", opposite: "unresting-plough", how: "Reach 30 with body, spirit, control and mind all under 30" },
  { id: "crowned-mirror", side: "shadow", opposite: "bowed-reed", how: "Renown 60 with karma −10" },
  { id: "forked-tongue", side: "shadow", opposite: "clear-spring", marks: ["deceit"], need: 2, how: "Take the bribe or keep the purse, twice" },
];

/** Set bonuses for holding three, and all seven, of one side. */
export const STORY_SETS: AbilityDef[] = [
  {
    id: "three-lights",
    name: "Three Lights",
    kind: "trait",
    rarity: "legendary",
    blurb: "Three of the Seven Lights burn in you at once.",
    combat: "Below 40 health: +3 health a round, and 5% less damage taken.",
    life: "Your mood stays up, and bonds grow 5% faster.",
    limit: "The wicked find you insufferable.",
    fx: { rally: 3, taken: 0.05 },
    lx: { mood: 2, bond: 0.05 },
    from: ["deeds"],
  },
  {
    id: "seven-lights",
    name: "Seven Lights",
    kind: "trait",
    rarity: "mythic",
    blurb: "Every one of the Seven Lights. Your story reads like a lamp.",
    combat: "+3 health a round, and your presence weighs 20% more.",
    life: "Ten more years of life, and everyone you love stays healthy longer.",
    limit: "Every shadow in the world wants to put you out.",
    fx: { regen: 3, presence: 0.2 },
    lx: { life: 10, care: 0.2, trouble: 0.08 },
    from: ["deeds"],
  },
  {
    id: "three-shadows",
    name: "Three Shadows",
    kind: "trait",
    rarity: "legendary",
    blurb: "Three of the Seven Shadows have made a home in you.",
    combat: "8% harder hits, and 6% of the damage you deal heals you.",
    life: "People fear you: fewer ambushes.",
    limit: "Your mood sinks a little every year.",
    fx: { dealt: 0.08, drain: 0.06 },
    lx: { safe: 0.05, mood: -2 },
    from: ["deeds"],
  },
  {
    id: "seven-shadows",
    name: "Seven Shadows",
    kind: "trait",
    rarity: "mythic",
    blurb: "Every one of the Seven Shadows. Your story is written in the dark.",
    combat: "15% harder hits, and your presence weighs 25% more.",
    life: "5 more money a year, and fear opens every door.",
    limit: "No one stays: bonds grow 25% slower, and heroes come for you.",
    fx: { dealt: 0.15, presence: 0.25 },
    lx: { money: 5, bond: -0.25, trouble: 0.15 },
    from: ["deeds"],
  },
];
