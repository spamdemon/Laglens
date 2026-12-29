// Kakusei Life: skills, traits, blessings, seals and race gifts. Each one
// works in a fight and outside one, has a limit, and has a rarity. They level
// from 1 to 10, two can be fused into a stronger one, and the soul carries
// some of them into the next life, in any world. Every name here is Kakusei's own.
import { RARITIES, type Combat, type Life, type LifeFx, type Rarity, type WorldId } from "./core.ts";
import { GODS, GOD_SKILLS, RACE_SKILLS, SOUL_TRAITS } from "./skills-divine.ts";
import { FORMS } from "./forms.ts";
import { FOLK_ABILITIES } from "./folk.ts";
import { ADVISOR, ANOMALIES, LIGHTS, SHADOWS, STORY_SETS } from "./skills-story.ts";
import { CLAN_ARTS } from "./clans.ts";
import { orderLife } from "./orders.ts";
import { WORLD_ARTS } from "./arts.ts";
import { ALL_NAME_GIFTS } from "./names.ts";
import { BREACHES } from "./skills-breach.ts";
import { WORLD_ASH } from "./skills-ash.ts";
import { REALM_SKILLS } from "./skills-realms.ts";
import { PACE } from "./skills-pace.ts";
import { PRICE } from "./skills-price.ts";
import { CURSE_SKILLS } from "./skills-curse.ts";
import { SCHOOL_ABILITIES, SECRET_RECIPES } from "./schools.ts";
import { curseGain, curseLife } from "./curse-defs.ts";
import { branchFx, branchGain } from "./whatif.ts";

export type AbilityKind = "skill" | "trait" | "blessing" | "seal" | "race" | "grimoire" | "breach";
export type Source =
  | "birth"
  | "train"
  | "book"
  | "mentor"
  | "trainer"
  | "event"
  | "fusion"
  | "evolve"
  | "race"
  | "temple"
  | "crossroads"
  | "fights"
  | "near-death"
  | "origin"
  | "milestone"
  | "awaken"
  | "god"
  | "form"
  | "anomaly"
  | "deeds"
  | "family"
  | "breach"
  | "unmaking"
  | "inborn"
  | "art"
  | "curse"
  | "realm"
  | "school";

export const KIND_NAME: Record<AbilityKind, string> = { skill: "Skill", trait: "Trait", blessing: "Blessing", seal: "Seal", race: "Race gift", grimoire: "Grimoire", breach: "Breach" };
export const SOURCE_NAME: Record<Source, string> = {
  birth: "born with it",
  train: "training a shared skill past 80",
  book: "a book in a library",
  mentor: "a teacher who has it",
  trainer: "a trainer in town",
  event: "something that happens to you",
  fusion: "fusing two skills",
  evolve: "a skill growing past level 10",
  race: "your people",
  temple: "a temple",
  crossroads: "the Crossroads",
  fights: "taking it from a beaten foe",
  "near-death": "nearly dying",
  origin: "a rare family",
  milestone: "a milestone",
  awaken: "awakening your bloodline",
  god: "a god of the old myths",
  form: "evolving your people",
  anomaly: "a crack in your own story",
  deeds: "what you keep choosing to do",
  family: "your family name",
  breach: "studying the seams of the world, then opening one",
  unmaking: "unmaking a world you outgrew",
  realm: "walking a world's underworld or heaven, or beating its outer god",
  inborn: "born with the world's own art (the Inborn art spin)",
  art: "a master of the world's arts, sought out from 12",
  curse: "a curse you broke or lived through",
  school: "a school of the world (流): join it, train and pass its trials",
};

export interface AbilityDef {
  id: string;
  name: string;
  kind: AbilityKind;
  rarity: Rarity;
  blurb: string;
  /** What it does in a fight, in words. */
  combat: string;
  /** What it does the rest of the time. */
  life: string;
  /** Its catch. */
  limit: string;
  /** How a foe who knows it can beat it (since 0.35.2). */
  counter?: string;
  fx?: Combat;
  lx?: LifeFx;
  /** Paid each fight it's used in: stamina, or years of life. */
  cost?: { stamina?: number; life?: number };
  /** Works like a form: multiplies all power by this at level 10 (half the extra at level 1); see mult.ts. */
  mult?: number;
  from: Source[];
  /** How it's practised; without this it grows by itself and in fights. */
  train?: string;
  /** Carried to the next life (race gifts and blessings aren't). */
  soul?: boolean;
  /** Children are born with it. */
  inherit?: boolean;
  /** Only found (books, trainers) in these worlds. */
  worlds?: WorldId[];
  /** Only these peoples can learn it: "world/race", or "any/race" style keys starting with a star, for that people in any world. */
  races?: string[];
}

/** Tags of foes whose power is energy of some kind (Spell Eater and friends). */
export const ENERGY = ["energy"];

const DEFS: AbilityDef[] = [
  // ---------------------------------------------------------------- common
  {
    id: "iron-stomach",
    name: "Iron Stomach",
    kind: "trait",
    rarity: "common",
    blurb: "You can eat anything.",
    combat: "Poison barely slows you.",
    life: "Spoiled food, bad water and strange cooking never make you ill.",
    limit: "You eat for two: food costs more.",
    fx: { vs: { tags: ["poison"], taken: 0.3, note: "Their poison barely touched you." } },
    lx: { resist: 0.25, money: -2 },
    from: ["birth"],
  },
  {
    id: "light-sleeper",
    name: "Light Sleeper",
    kind: "trait",
    rarity: "common",
    blurb: "One eye always half open.",
    combat: "Hard to catch off guard: a little harder to hit.",
    life: "Thieves and ambushers rarely catch you asleep.",
    limit: "You never sleep deeply.",
    fx: { dodge: 0.03 },
    lx: { safe: 0.1, mood: -1 },
    from: ["birth"],
  },
  {
    id: "thick-skin",
    name: "Thick Skin",
    kind: "trait",
    rarity: "common",
    blurb: "Bruises bounce off you.",
    combat: "You take a little less from every hit.",
    life: "Cuts and bruises heal faster.",
    limit: "Rough to the touch, and to look at: charm comes slower.",
    fx: { taken: 0.06 },
    lx: { heal: 3, gain: { charm: -0.1 } },
    from: ["birth", "train"],
  },
  {
    id: "good-memory",
    name: "Good Memory",
    kind: "trait",
    rarity: "common",
    blurb: "You forget nothing you read or see.",
    combat: "Now and then you remember a move a foe used and keep it.",
    life: "You read faster and study better.",
    limit: "Every grudge stays fresh.",
    fx: { copy: 0.03 },
    lx: { read: 0.2, gain: { mind: 0.08 }, mood: -1 },
    from: ["birth", "train"],
  },
  {
    id: "calm-heart",
    name: "Calm Heart",
    kind: "trait",
    rarity: "common",
    blurb: "Nothing rattles you.",
    combat: "Fear and pressure can't freeze you, and you take a little less.",
    life: "Your mood stays steady through bad years.",
    limit: "Slow to anger: you hit a little softer.",
    fx: { taken: 0.04, steady: true, dealt: -0.03 },
    lx: { mood: 2 },
    from: ["birth", "train"],
  },
  {
    id: "danger-sense",
    name: "Danger Sense",
    kind: "trait",
    rarity: "common",
    blurb: "The back of your neck prickles before trouble.",
    combat: "Harder to hit.",
    life: "You see ambushes coming and walk around them.",
    limit: "Jumpy: crowds wear on your mood.",
    fx: { dodge: 0.05 },
    lx: { safe: 0.15, mood: -1 },
    from: ["birth", "train"],
  },
  {
    id: "night-eyes",
    name: "Night Eyes",
    kind: "trait",
    rarity: "common",
    blurb: "You see in the dark like a cat.",
    combat: "You see through darkness and hiding, and dodge a little better.",
    life: "Night roads are safe for you, and you find what others drop in the dark.",
    limit: "Bright light stings: light-wielders hit you harder.",
    fx: { sense: 0.1, dodge: 0.02, vs: { tags: ["light"], taken: -0.1, note: "Their light dazzled you." } },
    lx: { luck: 0.04, safe: 0.05 },
    from: ["birth"],
  },
  {
    id: "diligent",
    name: "Diligent",
    kind: "trait",
    rarity: "common",
    blurb: "You show up every day.",
    combat: "You never quit first: more stamina.",
    life: "Every kind of training gives a little more.",
    limit: "You overwork, and your mood pays for it.",
    fx: { stamina: 10 },
    lx: { gain: { body: 0.06, spirit: 0.06, control: 0.06, mind: 0.06 }, mood: -1 },
    from: ["birth"],
  },
  {
    id: "big-appetite",
    name: "Big Appetite",
    kind: "trait",
    rarity: "common",
    blurb: "You eat like three people.",
    combat: "Food turns into strength fast: you recover a little between blows.",
    life: "You heal faster.",
    limit: "Your food bill is enormous.",
    fx: { regen: 1 },
    lx: { heal: 4, money: -3 },
    from: ["birth"],
  },
  {
    id: "quick-hands",
    name: "Quick Hands",
    kind: "skill",
    rarity: "common",
    blurb: "Fast, sure fingers.",
    combat: "More perfect hits.",
    life: "Work goes faster: more pay.",
    limit: "Fumbles when you're exhausted.",
    fx: { crit: 0.04 },
    lx: { money: 4 },
    from: ["birth", "trainer"],
    train: "Juggle knives, shuffle cards, tie knots blindfolded.",
  },
  {
    id: "strong-swimmer",
    name: "Strong Swimmer",
    kind: "skill",
    rarity: "common",
    blurb: "Water is home.",
    combat: "A little more stamina and footwork.",
    life: "Rivers and floods don't scare you, and swimming builds your body.",
    limit: "No use at all in a desert.",
    fx: { dodge: 0.02, stamina: 5 },
    lx: { gain: { body: 0.04 }, safe: 0.05 },
    from: ["birth", "trainer"],
    train: "Swim against the current until you can hold your place.",
  },
  {
    id: "green-thumb",
    name: "Green Thumb",
    kind: "skill",
    rarity: "common",
    blurb: "Plants grow for you.",
    combat: "You chew the right leaves: a little healing between blows.",
    life: "A garden that pays, and herbs that heal.",
    limit: "A bad harvest year sours your mood.",
    fx: { regen: 1 },
    lx: { money: 5, heal: 3 },
    from: ["birth", "trainer", "book"],
    train: "Grow something hard to grow, and keep it alive through winter.",
  },
  {
    id: "commanding-voice",
    name: "Commanding Voice",
    kind: "skill",
    rarity: "common",
    blurb: "When you talk, people listen.",
    combat: "Your presence weighs more.",
    life: "People warm to you, and work pays a little better.",
    limit: "You can't whisper: hiding is hopeless.",
    fx: { presence: 5, dodge: -0.01 },
    lx: { bond: 1, money: 3 },
    from: ["milestone", "trainer"],
    train: "Give orders to a crowd that doesn't want to hear them.",
  },
  {
    id: "field-cook",
    name: "Field Cook",
    kind: "skill",
    rarity: "common",
    blurb: "A good meal out of anything.",
    combat: "Well fed: more stamina, a little healing.",
    life: "You heal faster, and friends love eating with you.",
    limit: "A heavy pack: a little slower.",
    fx: { stamina: 10, regen: 1, dodge: -0.01 },
    lx: { heal: 4, bond: 2 },
    from: ["trainer", "book"],
    train: "Cook for twenty with what's in one bag.",
  },
  {
    id: "street-brawler",
    name: "Street Brawler",
    kind: "skill",
    rarity: "common",
    blurb: "You learned to fight where there are no rules.",
    combat: "Dirtier, harder hits.",
    life: "Bouncer and guard work pays.",
    limit: "Fights find you: more trouble on the road.",
    fx: { dealt: 0.06, crit: 0.02 },
    lx: { money: 5, trouble: 0.1 },
    from: ["milestone", "trainer"],
    train: "Brawl behind the tavern every weekend.",
  },
  // ---------------------------------------------------------------- uncommon
  {
    id: "lucky-star",
    name: "Lucky Star",
    kind: "trait",
    rarity: "uncommon",
    blurb: "Things just go your way.",
    combat: "More perfect hits, and blows that should land sometimes don't.",
    life: "You find money, treasure and books others walk past.",
    limit: "Luck evens out: now and then it fails you at the worst time.",
    fx: { crit: 0.04, dodge: 0.02 },
    lx: { luck: 0.15 },
    from: ["birth"],
  },
  {
    id: "strong-back",
    name: "Strong Back",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You carry what two people can't.",
    combat: "Heavier blows.",
    life: "Body training gives more, and heavy work pays.",
    limit: "Always hungry.",
    fx: { dealt: 0.05 },
    lx: { gain: { body: 0.12 }, money: 2 },
    from: ["train", "birth", "trainer"],
    train: "Carry stones up the hill, one more each week.",
  },
  {
    id: "soft-step",
    name: "Soft Step",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You move without a sound.",
    combat: "Harder to hit, and more perfect hits from where they don't expect.",
    life: "You slip past trouble on the road.",
    limit: "Heavy armour ruins it.",
    fx: { dodge: 0.06, crit: 0.03, light: true },
    lx: { safe: 0.2 },
    from: ["train", "trainer", "book"],
    train: "Walk on dry leaves without a sound. Then on gravel.",
  },
  {
    id: "hunters-eye",
    name: "Hunter's Eye",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You see the weak spot.",
    combat: "More perfect hits, and you find gaps in armour.",
    life: "Hunting pays.",
    limit: "Useless against what you can't see: illusions fool it.",
    fx: { crit: 0.08, pierce: 0.1, vs: { tags: ["illusion"], dealt: -0.1, note: "You couldn't find a real target." } },
    lx: { money: 5 },
    from: ["train", "birth", "book"],
    train: "Hit a running deer's heart from a hundred paces.",
  },
  {
    id: "sharp-ears",
    name: "Sharp Ears",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You hear a whisper across a field.",
    combat: "You hear attacks coming, and hiding foes can't hide from you.",
    life: "You hear what people don't say: friendships grow faster.",
    limit: "Loud places wear you down.",
    fx: { sense: 0.15, dodge: 0.03 },
    lx: { bond: 2, mood: -1 },
    from: ["train", "birth"],
    train: "Count heartbeats in the next room.",
  },
  {
    id: "second-wind",
    name: "Second Wind",
    kind: "skill",
    rarity: "uncommon",
    blurb: "Hurt, you get stronger.",
    combat: "Below 40 health you start healing each round.",
    life: "You bounce back from injuries faster.",
    limit: "Only once you're already hurt.",
    fx: { rally: 4 },
    lx: { heal: 5 },
    from: ["near-death", "train", "book"],
    train: "Run until you drop, then get up and run again.",
  },
  {
    id: "battle-focus",
    name: "Battle Focus",
    kind: "skill",
    rarity: "uncommon",
    blurb: "In a fight the world goes quiet.",
    combat: "More perfect hits and more stamina.",
    life: "Techniques come faster.",
    limit: "You forget to eat and sleep.",
    fx: { crit: 0.06, stamina: 10 },
    lx: { tech: 0.08, mood: -1 },
    from: ["train", "book", "trainer"],
    train: "Spar until you stop hearing the crowd.",
  },
  {
    id: "poison-lore",
    name: "Poison Lore",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You know every leaf that kills.",
    combat: "Coated blades hurt beasts and flesh more; poison hurts you less.",
    life: "An apothecary's income, and you shrug off poisons.",
    limit: "People whisper about you: charm comes slower.",
    fx: { vs: { tags: ["beast", "flesh", "poison"], dealt: 0.1, note: "Your coated blade bit deep." } },
    lx: { money: 6, resist: 0.2, gain: { charm: -0.1 } },
    from: ["train", "book"],
    train: "Taste a drop of each poison, and its cure.",
  },
  {
    id: "mimicry",
    name: "Mimicry",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You can copy what you see.",
    combat: "A chance to copy a skill a foe used on you.",
    life: "Shared skills come faster: you learn by watching.",
    limit: "What you copy is rough: it starts at level 1.",
    fx: { copy: 0.08 },
    lx: { skill: 0.08 },
    from: ["train", "birth"],
    train: "Copy a master's form move by move until they can't tell you apart.",
  },
  {
    id: "quick-feet",
    name: "Quick Feet",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You're always the fastest in the room.",
    combat: "Harder to hit, and easier to get away.",
    life: "Fewer ambushes on the road: you're gone before they move.",
    limit: "Burns stamina.",
    fx: { dodge: 0.07, flee: 0.15 },
    lx: { safe: 0.15 },
    cost: { stamina: 10 },
    from: ["birth", "trainer", "book"],
    train: "Race the mail riders on foot.",
  },
  {
    id: "spirit-sight",
    name: "Spirit Sight",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You see the dead and the cursed.",
    combat: "You see through hiding, and hit souls and curses harder.",
    life: "Ghosts point you toward lost things.",
    limit: "They can see you too.",
    fx: { sense: 0.2, vs: { tags: ["soul", "curse"], dealt: 0.1, note: "You could see exactly where their soul was." } },
    lx: { luck: 0.05, mood: -1 },
    from: ["birth", "race", "book"],
    train: "Sit in a graveyard until the dead get used to you.",
  },
  {
    id: "deep-well",
    name: "Deep Well",
    kind: "skill",
    rarity: "uncommon",
    blurb: "Your energy runs deep.",
    combat: "Much more stamina.",
    life: "Your power grows faster.",
    limit: "Slow to refill: you recover less between blows.",
    fx: { stamina: 30, regen: -1 },
    lx: { gain: { spirit: 0.1 } },
    from: ["train", "birth"],
    train: "Empty yourself completely every night, and fill back up by dawn.",
  },
  {
    id: "rune-carver",
    name: "Rune Carver",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You can carve runes yourself.",
    combat: "Your runes work 20% harder.",
    life: "Engrave the runes you've read about without paying an engraver, and sell your work.",
    limit: "Only the patterns you've read.",
    fx: { runes: 0.2 },
    lx: { craft: 1, money: 6 },
    from: ["book", "trainer", "mentor"],
    train: "Carve the same rune a thousand times into slate.",
  },
  {
    id: "field-medic",
    name: "Field Medic",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You patch people up.",
    combat: "You bind your own wounds as you fight.",
    life: "You heal faster, and the people you love stay healthy longer.",
    limit: "Healing others tires you.",
    fx: { regen: 2, nobleed: true },
    lx: { heal: 8, care: 0.2, mood: -1 },
    from: ["book", "trainer"],
    train: "Work a season in the healers' tents.",
  },
  {
    id: "thick-blood",
    name: "Thick Blood",
    kind: "trait",
    rarity: "uncommon",
    blurb: "Your blood clots in a heartbeat.",
    combat: "Bleeding can't take hold, and you take a little less.",
    life: "You rarely fall ill.",
    limit: "Slow blood, slow feet.",
    fx: { taken: 0.04, nobleed: true, dodge: -0.02 },
    lx: { resist: 0.15 },
    from: ["birth", "race"],
  },
  {
    id: "war-cry",
    name: "War Cry",
    kind: "skill",
    rarity: "uncommon",
    blurb: "A roar that shakes people.",
    combat: "More presence, and shaken foes hit softer.",
    life: "Comrades rally to you.",
    limit: "Everyone knows where you are.",
    fx: { presence: 10, taken: 0.04, dodge: -0.02 },
    lx: { bond: 2 },
    from: ["trainer", "book"],
    train: "Shout down a waterfall.",
  },
  {
    id: "silver-tongue",
    name: "Silver Tongue",
    kind: "skill",
    rarity: "uncommon",
    blurb: "You can talk your way out of anything.",
    combat: "Sometimes a foe backs down before it starts, and you get away easier.",
    life: "Charm grows faster, and deals pay better.",
    limit: "Liars get caught: friends trust you a little less.",
    fx: { talk: 0.08, flee: 0.2 },
    lx: { gain: { charm: 0.12 }, money: 4, bond: -1 },
    from: ["birth", "trainer"],
    train: "Sell sand in the desert.",
  },
  {
    id: "haggler",
    name: "Haggler",
    kind: "skill",
    rarity: "uncommon",
    blurb: "Nobody pays full price around you.",
    combat: "You bargain for your life: easier to get away.",
    life: "15% off in every shop.",
    limit: "Merchants remember you, and sigh.",
    fx: { flee: 0.1 },
    lx: { discount: 0.15 },
    from: ["birth", "trainer"],
    train: "Haggle at every stall in the market, for everything.",
  },
  {
    id: "flame-touch",
    name: "Flame Touch",
    kind: "skill",
    rarity: "uncommon",
    blurb: "Your hands run hot enough to light a fire.",
    combat: "Burns stop regenerating foes from healing, and hurt ice and plants.",
    life: "Never cold, never without a fire.",
    limit: "You scorch your gloves and sleeves.",
    fx: { dealt: 0.05, vs: { tags: ["regen", "ice", "plant"], dealt: 0.12, note: "Your fire stopped them healing." } },
    lx: { money: 1 },
    from: ["birth", "book"],
    train: "Hold a coal until it goes out in your hand.",
  },
  {
    id: "battle-hardened",
    name: "Battle-Hardened",
    kind: "trait",
    rarity: "uncommon",
    blurb: "Forty fights and counting.",
    combat: "You take less, last longer, and nothing scares you.",
    life: "Bad years don't shake you.",
    limit: "Nightmares.",
    fx: { taken: 0.06, stamina: 15, steady: true },
    lx: { mood: -1 },
    from: ["milestone"],
  },
  // ---------------------------------------------------------------- rare
  {
    id: "foresight",
    name: "Foresight Flicker",
    kind: "skill",
    rarity: "rare",
    blurb: "You see a heartbeat ahead.",
    combat: "Much harder to hit, and more perfect hits.",
    life: "You turn left when trouble is right: good fortune.",
    limit: "Headaches.",
    fx: { dodge: 0.1, crit: 0.03 },
    lx: { luck: 0.1, mood: -2 },
    from: ["fusion", "evolve", "event"],
    train: "Call out where every drop of rain will land.",
  },
  {
    id: "iron-heart",
    name: "Iron Heart",
    kind: "skill",
    rarity: "rare",
    blurb: "Your heart doesn't break, and doesn't bend.",
    combat: "You take much less, and nothing freezes you.",
    life: "Your mood never falls below 30.",
    limit: "Hard to love: bonds grow slower.",
    fx: { taken: 0.12, steady: true },
    lx: { floor: 30, bond: -1 },
    from: ["awaken", "book", "fusion"],
    train: "Stand in the cold until your heart beats slow and even.",
  },
  {
    id: "living-library",
    name: "Living Library",
    kind: "skill",
    rarity: "rare",
    blurb: "Everything you read stays, page by page.",
    combat: "You copy foes' skills more often.",
    life: "You read far faster, study better and master techniques quicker.",
    limit: "You can't forget anything, even what you'd like to.",
    fx: { copy: 0.1, crit: 0.03 },
    lx: { read: 0.6, gain: { mind: 0.12 }, tech: 0.15, mood: -2 },
    from: ["fusion", "book"],
    train: "Read a library shelf end to end, then write it out from memory.",
  },
  {
    id: "storm-body",
    name: "Storm Body",
    kind: "skill",
    rarity: "rare",
    blurb: "Lightning lives in your muscles.",
    combat: "Harder hits that can leave a foe twitching.",
    life: "Lightning-quick work pays well.",
    limit: "Storms follow you: you fall ill more.",
    fx: { dealt: 0.1, stun: 0.08 },
    lx: { money: 8, resist: -0.1 },
    from: ["birth", "book", "crossroads"],
    train: "Stand on a hilltop in a storm, and don't flinch.",
  },
  {
    id: "life-siphon",
    name: "Life Siphon",
    kind: "skill",
    rarity: "rare",
    blurb: "Every hit you land feeds you.",
    combat: "Part of the damage you deal heals you.",
    life: "You heal faster.",
    limit: "A cold hunger that sours your mood.",
    fx: { drain: 0.15 },
    lx: { heal: 5, mood: -2 },
    from: ["book", "crossroads", "fights"],
    train: "Feel the life in a fallen leaf, and take it.",
  },
  {
    id: "spell-eater",
    name: "Spell Eater",
    kind: "skill",
    rarity: "rare",
    blurb: "Energy breaks against you.",
    combat: "Any foe using energy (mana, ki, soul weight, curses, aura...) hurts you far less, and you hit them harder.",
    life: "Curses and hexes slide off you.",
    limit: "Healers' arts slide off you too: you heal slower.",
    fx: { vs: { tags: ["energy"], taken: 0.25, dealt: 0.1, note: "Their power broke against you." } },
    lx: { resist: 0.3, heal: -6 },
    from: ["birth", "book", "crossroads", "origin"],
    train: "Let people throw their power at you until it stops hurting.",
  },
  {
    id: "stockpile",
    name: "Banked Fury",
    kind: "skill",
    rarity: "rare",
    blurb: "Every blow you take, you keep a little of.",
    combat: "Once a fight, when you're losing, you pay back what they gave you in one blow.",
    life: "Hard days make you harder: body training sticks a little better.",
    limit: "It only fills when you're hurt: a clean fight leaves it empty.",
    fx: { burst: { dealt: 1.2, hp: 12, note: "Everything they'd hit you with came back in one blow." } },
    lx: { gain: { body: 0.05 } },
    from: ["birth", "book", "crossroads"],
    train: "Let a partner pound on your guard all day, then answer once.",
  },
  {
    id: "regrowth",
    name: "Regrowth",
    kind: "skill",
    rarity: "rare",
    blurb: "Your body puts itself back together.",
    combat: "You heal every round.",
    life: "Wounds close fast, and lost limbs grow back in a few years.",
    limit: "Regrowing eats: food costs more.",
    fx: { regen: 5 },
    lx: { heal: 6, regrow: true, money: -4 },
    from: ["race", "book", "crossroads"],
    train: "Cut your palm, and will it closed.",
  },
  {
    id: "beast-speaker",
    name: "Beast Speaker",
    kind: "skill",
    rarity: "rare",
    blurb: "Animals understand you, and you them.",
    combat: "A beast fights beside you.",
    life: "Animals warn you, find things for you, and work for you.",
    limit: "Your animals need feeding.",
    fx: { dealt: 0.06, dodge: 0.04 },
    lx: { luck: 0.08, money: 3 },
    from: ["race", "birth", "book"],
    train: "Live a month in the woods with a wolf pack.",
  },
  {
    id: "duelist",
    name: "Duelist's Eye",
    kind: "skill",
    rarity: "rare",
    blurb: "One on one, you can't be read.",
    combat: "Your first blow can't miss, and more perfect hits.",
    life: "Arena prizes are bigger.",
    limit: "Only one on one: in an ambush it does nothing.",
    fx: { first: true, crit: 0.1, duel: true },
    lx: { arena: 0.3 },
    from: ["book", "trainer"],
    train: "Duel the same opponent a hundred times until you can't lose.",
  },
  {
    id: "shadow-meld",
    name: "Shadow Meld",
    kind: "skill",
    rarity: "rare",
    blurb: "You melt into any shadow.",
    combat: "Much harder to hit, and you can nearly always get away.",
    life: "Trouble on the road walks right past you, and you find things nobody saw.",
    limit: "Heavy armour ruins it, and nobody remembers your face.",
    fx: { dodge: 0.1, flee: 0.3, light: true },
    lx: { safe: 0.3, luck: 0.05 },
    from: ["fusion", "book"],
    train: "Stand in a corner of a busy room until nobody notices you for an hour.",
  },
  {
    id: "titan-grip",
    name: "Titan Grip",
    kind: "skill",
    rarity: "rare",
    blurb: "Your grip crushes stone.",
    combat: "Crushing blows.",
    life: "Body training gives more, and heavy work pays.",
    limit: "You break tools, doors and cups.",
    fx: { dealt: 0.14 },
    lx: { gain: { body: 0.12 }, money: 1 },
    from: ["birth", "book", "fusion"],
    train: "Squeeze iron bars until they bend.",
  },
  {
    id: "soul-anchor",
    name: "Soul Anchor",
    kind: "skill",
    rarity: "rare",
    blurb: "Your soul holds on to itself.",
    combat: "Soul attacks and pressure hurt you less.",
    life: "Your soul carries two more skills into the next life.",
    limit: "You dream of your past lives.",
    fx: { vs: { tags: ["soul"], taken: 0.15, note: "Your soul held firm." }, steady: true },
    lx: { slots: 2, resist: 0.1, mood: -1 },
    from: ["book", "crossroads", "birth"],
    train: "Meditate on who you were before you were born.",
  },
  {
    id: "truth-sight",
    name: "Truth Sight",
    kind: "skill",
    rarity: "rare",
    blurb: "Lies look grey to you.",
    combat: "Illusions fail, and you hit illusionists hard.",
    life: "Friends never betray you; you see it coming.",
    limit: "You hear every lie, even the kind ones.",
    fx: { sense: 0.25, vs: { tags: ["illusion"], dealt: 0.15, note: "You saw straight through the illusion." } },
    lx: { bond: 3, nobetray: true, mood: -2 },
    from: ["fusion", "book"],
    train: "Sit in the courts and judge which witness lies.",
  },
  {
    id: "quick-cast",
    name: "Quick Cast",
    kind: "skill",
    rarity: "rare",
    blurb: "Your techniques come out before they finish blinking.",
    combat: "Your first blow can't miss.",
    life: "Techniques come faster.",
    limit: "Burns stamina.",
    fx: { first: true, crit: 0.03 },
    lx: { tech: 0.1 },
    cost: { stamina: 10 },
    from: ["milestone", "book"],
    train: "Use your fastest technique the instant a coin hits the floor.",
  },
  {
    id: "weapon-bond",
    name: "Weapon Bond",
    kind: "skill",
    rarity: "rare",
    blurb: "Your weapon is part of you.",
    combat: "Your weapon hits half as hard again.",
    life: "Your weapon is never lost; you always know where it is.",
    limit: "Without a weapon you're lost: a little weaker.",
    fx: { weapon: 0.5 },
    from: ["trainer", "book"],
    train: "Sleep with it, eat with it, never put it down.",
  },
  {
    id: "predators-gaze",
    name: "Predator's Gaze",
    kind: "skill",
    rarity: "rare",
    blurb: "Night eyes and a hunter's eye at once.",
    combat: "More perfect hits, nothing hides from you, and you dodge better.",
    life: "Hunting pays well.",
    limit: "Animals flee and children stare.",
    fx: { crit: 0.1, sense: 0.2, dodge: 0.04 },
    lx: { money: 8, gain: { charm: -0.05 } },
    from: ["fusion"],
    train: "Hunt by moonlight with no torch.",
  },
  {
    id: "iron-hide",
    name: "Iron Hide",
    kind: "trait",
    rarity: "rare",
    blurb: "Skin like boiled leather, blood like tar.",
    combat: "You take much less, and never bleed.",
    life: "You heal faster.",
    limit: "Heavy and slow.",
    fx: { taken: 0.14, nobleed: true, dodge: -0.03 },
    lx: { heal: 4 },
    from: ["fusion"],
  },
  {
    id: "bottomless-lungs",
    name: "Bottomless Lungs",
    kind: "skill",
    rarity: "rare",
    blurb: "You never run out of breath.",
    combat: "Enormous stamina.",
    life: "Your power and body both grow faster.",
    limit: "You're winded at altitude, like anyone.",
    fx: { stamina: 60, regen: 1 },
    lx: { gain: { spirit: 0.1, body: 0.05 } },
    from: ["fusion"],
    train: "Hold your breath while running up the mountain.",
  },
  {
    id: "forge-heart",
    name: "Forge Heart",
    kind: "skill",
    rarity: "rare",
    blurb: "A furnace in your chest.",
    combat: "Hotter blows that stop regeneration and crack ice.",
    life: "A smith's touch, and smithing pays.",
    limit: "Runs hot: you burn through stamina.",
    fx: { dealt: 0.1, vs: { tags: ["regen", "ice"], dealt: 0.15, note: "Your heat stopped them healing." } },
    lx: { craft: 0.5, money: 8 },
    cost: { stamina: 10 },
    from: ["fusion"],
    train: "Work the bellows bare-handed.",
  },
  {
    id: "menders-hands",
    name: "Mender's Hands",
    kind: "skill",
    rarity: "rare",
    blurb: "Wounds close under your hands.",
    combat: "You heal every round.",
    life: "You heal fast, and the people you love stay healthy much longer.",
    limit: "Every life you save costs you a little sleep.",
    fx: { regen: 6, nobleed: true },
    lx: { heal: 12, care: 0.3, mood: -1 },
    from: ["fusion"],
    train: "Run a free clinic for a year.",
  },
  {
    id: "golden-tongue",
    name: "Golden Tongue",
    kind: "skill",
    rarity: "rare",
    blurb: "You could sell a king his own crown.",
    combat: "Foes back down more often, and you almost always get away.",
    life: "30% off everywhere, deals that pay, and charm that grows.",
    limit: "Nobody quite trusts you.",
    fx: { talk: 0.15, flee: 0.3 },
    lx: { discount: 0.3, money: 15, gain: { charm: 0.1 }, bond: -1 },
    from: ["fusion"],
    train: "Talk a duke out of a war.",
  },
  {
    id: "relentless",
    name: "Relentless",
    kind: "trait",
    rarity: "rare",
    blurb: "You never stop.",
    combat: "More stamina and steadier blows.",
    life: "Every kind of training gives more.",
    limit: "Rest feels like losing.",
    fx: { stamina: 20, dealt: 0.04 },
    lx: { gain: { body: 0.12, spirit: 0.12, control: 0.12, mind: 0.12 }, mood: -2 },
    from: ["fusion"],
  },
  // ---------------------------------------------------------------- epic
  {
    id: "fate-thread",
    name: "Fate Thread",
    kind: "trait",
    rarity: "epic",
    blurb: "A thread of fate is tied to you, and it isn't time yet.",
    combat: "Once in this life, a killing blow leaves you alive.",
    life: "Good fortune follows you.",
    limit: "When it snaps, it takes five years with it.",
    fx: { revive: "low" },
    lx: { luck: 0.15 },
    from: ["birth", "book", "crossroads"],
  },
  {
    id: "devourer",
    name: "Devourer",
    kind: "skill",
    rarity: "epic",
    blurb: "You can take what others have.",
    combat: "A chance to take a beaten foe's skill as your own; your hits feed you.",
    life: "You can eat anything: poison and sickness barely touch you.",
    limit: "The hunger never stops.",
    fx: { absorb: 0.25, drain: 0.08 },
    lx: { resist: 0.6, mood: -3 },
    from: ["birth", "crossroads", "book"],
    train: "Eat what nobody should eat, and keep what it gives you.",
  },
  {
    id: "inner-scribe",
    name: "Inner Scribe",
    kind: "skill",
    rarity: "epic",
    blurb: "A calm voice in your head that reads everything.",
    combat: "It calls out openings and dangers: more perfect hits, harder to hit.",
    life: "You read twice as fast, study and master techniques much faster, and fusing skills works more often.",
    limit: "It is honest when you don't want it to be.",
    fx: { crit: 0.1, dodge: 0.08 },
    lx: { read: 1, tech: 0.25, gain: { mind: 0.2 }, fuse: 0.2, mood: -1 },
    from: ["birth", "book", "event"],
    train: "Ask it a question you're afraid of, and listen to the answer.",
  },
  {
    id: "time-reader",
    name: "Time Reader",
    kind: "skill",
    rarity: "epic",
    blurb: "You read the next few seconds like a page.",
    combat: "Very hard to hit, and your first blow can't miss.",
    life: "Fortune favours you.",
    limit: "Every glimpse ages you.",
    fx: { dodge: 0.15, first: true },
    lx: { luck: 0.1 },
    cost: { life: 0.1 },
    from: ["fusion"],
    train: "Read the next minute, then the next hour.",
  },
  {
    id: "void-step",
    name: "Void Step",
    kind: "skill",
    rarity: "epic",
    blurb: "You step through nothing and come out somewhere else.",
    combat: "Very hard to hit, and you can always get away.",
    life: "Travel costs no time, and trouble never catches you on the road.",
    limit: "Each step leaves you queasy, and burns stamina.",
    fx: { dodge: 0.18, flee: 1 },
    lx: { travel: true, safe: 0.5, mood: -1 },
    cost: { stamina: 25 },
    from: ["book", "crossroads"],
    train: "Step from one side of a door to the other without opening it.",
  },
  {
    id: "wyrm-heart",
    name: "Wyrm Heart",
    kind: "trait",
    rarity: "epic",
    blurb: "A dragon's heart beats in you.",
    combat: "Huge stamina, tough skin and steady healing.",
    life: "Forty more years of life.",
    limit: "A hoarder's heart: you hate spending, and pay more for everything.",
    fx: { stamina: 60, taken: 0.1, regen: 3 },
    lx: { life: 40, discount: -0.1 },
    from: ["birth", "crossroads"],
  },
  {
    id: "curse-binder",
    name: "Curse Binder",
    kind: "skill",
    rarity: "epic",
    blurb: "You tie curses in knots.",
    combat: "Curses hurt you less and your blows can curse a foe so they stop healing.",
    life: "People pay you to lift curses.",
    limit: "Curses stick to you sometimes.",
    fx: { vs: { tags: ["curse"], dealt: 0.25, note: "You tied their curse in knots." }, curse: 0.3 },
    lx: { money: 12 },
    from: ["book", "crossroads"],
    worlds: ["capital", "valleys", "shore"],
    train: "Lift a curse from a house nobody will live in.",
  },
  {
    id: "storm-crowned",
    name: "Storm Crowned",
    kind: "skill",
    rarity: "epic",
    blurb: "The storm answers to you.",
    combat: "Lightning blows that often stun.",
    life: "Storm-work and weather-reading pay.",
    limit: "It drains you dry.",
    fx: { dealt: 0.2, stun: 0.15 },
    lx: { money: 10 },
    cost: { stamina: 20 },
    from: ["fusion", "book"],
    train: "Call lightning down onto your own blade.",
  },
  {
    id: "undying-blood",
    name: "Undying Blood",
    kind: "trait",
    rarity: "epic",
    blurb: "Your blood refuses to stop.",
    combat: "You heal fast every round and never bleed.",
    life: "Thirty more years, and lost limbs grow back.",
    limit: "People hunt for blood like yours.",
    fx: { regen: 6, nobleed: true },
    lx: { life: 30, regrow: true, trouble: 0.15 },
    from: ["fusion"],
  },
  {
    id: "heros-heart",
    name: "Hero's Heart",
    kind: "trait",
    rarity: "epic",
    blurb: "When it's hopeless, you get stronger.",
    combat: "Below 30 health your blows hit a quarter harder, and nothing frightens you.",
    life: "People love you for it.",
    limit: "You can't walk away from a fight.",
    fx: { desperate: 0.25, steady: true, flee: -1 },
    lx: { bond: 5 },
    from: ["event", "milestone"],
  },
  {
    id: "mirror-soul",
    name: "Mirror Soul",
    kind: "skill",
    rarity: "epic",
    blurb: "You reflect whatever you face.",
    combat: "Often copies the skills foes use.",
    life: "Shared skills come much faster.",
    limit: "Copies stop at level 7.",
    fx: { copy: 0.3 },
    lx: { skill: 0.2 },
    from: ["fusion", "evolve"],
    train: "Fight your own reflection until it surprises you.",
  },
  {
    id: "warlord",
    name: "Warlord's Presence",
    kind: "skill",
    rarity: "epic",
    blurb: "Armies straighten up when you walk past.",
    combat: "Huge presence, and frightened foes hit softer.",
    life: "Command pays well.",
    limit: "Rivals multiply.",
    fx: { presence: 25, taken: 0.06 },
    lx: { money: 15, trouble: 0.1 },
    from: ["fusion"],
    train: "Lead a hundred people through something none of them want to do.",
  },
  {
    id: "dawnfire",
    name: "Dawnfire",
    kind: "skill",
    rarity: "epic",
    blurb: "Fire with sunrise in it.",
    combat: "Demons, the undead and anything that regenerates burn badly.",
    life: "You heal faster in the sun.",
    limit: "It fades at night.",
    fx: { vs: { tags: ["night", "demon", "undead", "regen"], dealt: 0.3, note: "The dawn in your fire burned them." } },
    lx: { heal: 5 },
    from: ["fusion"],
    train: "Catch the first ray of the sun on your blade every morning.",
  },
  {
    id: "ghostwalker",
    name: "Ghostwalker",
    kind: "skill",
    rarity: "epic",
    blurb: "You walk with one foot among the dead.",
    combat: "Soul attacks hurt you far less, and you're hard to pin down.",
    life: "The dead tell you secrets: good fortune.",
    limit: "The dead talk to you at all hours.",
    fx: { vs: { tags: ["soul"], taken: 0.25, note: "You stepped half out of your body." }, dodge: 0.1 },
    lx: { luck: 0.1, mood: -2 },
    from: ["fusion"],
    train: "Sleep in a haunted house and make friends.",
  },
  {
    id: "pack-lord",
    name: "Pack Lord",
    kind: "skill",
    rarity: "epic",
    blurb: "A pack of beasts follows you.",
    combat: "Your pack hits hard and covers you.",
    life: "Your pack hunts and works for you.",
    limit: "Your pack eats more than you do.",
    fx: { dealt: 0.15, dodge: 0.06 },
    lx: { money: 4 },
    from: ["fusion"],
    train: "Run with your pack until they run when you run.",
  },
  // ---------------------------------------------------------------- legendary
  {
    id: "abyssal-maw",
    name: "Abyssal Maw",
    kind: "skill",
    rarity: "legendary",
    blurb: "There is no bottom to what you can take.",
    combat: "Often takes a beaten foe's skill; your hits feed you; energy hurts you less.",
    life: "Nothing you eat can hurt you.",
    limit: "It eats at you too: ten years off your life, and your mood.",
    fx: { absorb: 0.45, drain: 0.2, vs: { tags: ["energy"], taken: 0.1, note: "You swallowed part of their power." } },
    lx: { resist: 0.8, mood: -4, life: -10 },
    from: ["evolve", "fusion"],
    train: "Take something from a foe that should have been impossible to take.",
  },
  {
    id: "thousand-year-mind",
    name: "Thousand-Year Mind",
    kind: "skill",
    rarity: "legendary",
    blurb: "Your inner voice has become a thousand scholars.",
    combat: "It reads every fight: many more perfect hits, very hard to hit.",
    life: "You read three times as fast, master techniques in no time, and fusions rarely fail.",
    limit: "Feelings grow quiet: your mood never rises above 80.",
    fx: { crit: 0.15, dodge: 0.12 },
    lx: { read: 2, tech: 0.4, fuse: 0.4, gain: { mind: 0.3 }, moodcap: 80 },
    from: ["evolve"],
    train: "Solve a problem nobody alive can.",
  },
  {
    id: "sovereign-aura",
    name: "Sovereign Aura",
    kind: "skill",
    rarity: "legendary",
    blurb: "Kings feel small around you.",
    combat: "Overwhelming presence, and foes hit you far softer.",
    life: "Wealth and followers come to you.",
    limit: "Lonely at the top: bonds grow slower.",
    fx: { presence: 40, taken: 0.15 },
    lx: { money: 20, bond: -2 },
    from: ["awaken"],
    train: "Stand before an army and make it kneel without a word.",
  },
  {
    id: "star-furnace",
    name: "Star Furnace",
    kind: "skill",
    rarity: "legendary",
    blurb: "A small star burns in your core.",
    combat: "Blows a third harder, and endless stamina.",
    life: "Your power grows faster.",
    limit: "It burns your years.",
    fx: { dealt: 0.3, stamina: 80 },
    lx: { gain: { spirit: 0.15 } },
    cost: { life: 0.15 },
    from: ["crossroads", "book"],
    train: "Feed the star until it burns white.",
  },
  {
    id: "edge-of-eternity",
    name: "Edge of Eternity",
    kind: "skill",
    rarity: "legendary",
    blurb: "Your blade cuts what can't be cut.",
    combat: "Huge, piercing, perfect blows.",
    life: "Masters come to learn from you.",
    limit: "Only with a weapon in hand.",
    fx: { dealt: 0.28, pierce: 0.3, crit: 0.12, needsWeapon: true },
    lx: { money: 10 },
    from: ["fusion"],
    train: "Cut a falling leaf in two, edge to edge, without moving it.",
  },
  {
    id: "ashen-rebirth",
    name: "Ashen Rebirth",
    kind: "trait",
    rarity: "legendary",
    blurb: "You rise from your own ashes.",
    combat: "Once in this life, you come back from a killing blow at full health.",
    life: "Twenty more years of life.",
    limit: "After rising, a year of exhaustion.",
    fx: { revive: "full" },
    lx: { life: 20 },
    from: ["crossroads", "book"],
  },
  {
    id: "stilled-moment",
    name: "Stilled Moment",
    kind: "skill",
    rarity: "legendary",
    blurb: "You can stop a moment and walk around in it.",
    combat: "Your foe loses the first round, your first blow can't miss, and you're very hard to hit.",
    life: "Fortune favours you.",
    limit: "Stopping time costs years.",
    fx: { stunFirst: true, first: true, dodge: 0.15 },
    lx: { luck: 0.1 },
    cost: { life: 0.2 },
    from: ["fusion"],
    train: "Stop a falling cup for a heartbeat. Then two.",
  },
  {
    id: "hollow-reservoir",
    name: "Hollow Reservoir",
    kind: "skill",
    rarity: "legendary",
    blurb: "You soak up a foe's power and store it.",
    combat: "Energy attacks hurt you far less, and once a fight you pour all you soaked up back at them.",
    life: "Curses and hexes slide off you.",
    limit: "Healers' arts slide off you too.",
    fx: {
      vs: { tags: ["energy"], taken: 0.3, note: "You soaked their power up." },
      burst: { dealt: 2, hp: 8, note: "You poured everything you'd soaked up back at them." },
    },
    lx: { resist: 0.4, heal: -8 },
    from: ["fusion"],
    train: "Let a friend's strongest attack hit you, and give it back.",
  },
  // ---------------------------------------------------------------- mythic
  {
    id: "origin-gate",
    name: "Origin Gate",
    kind: "skill",
    rarity: "mythic",
    blurb: "A door to where power comes from, open inside you.",
    combat: "Everything harder: more damage, less taken, endless stamina.",
    life: "Every kind of training gives more, and your soul carries two more skills.",
    limit: "The worlds notice you: hunters come.",
    fx: { dealt: 0.4, taken: 0.2, stamina: 100 },
    lx: { slots: 2, gain: { body: 0.1, spirit: 0.1, control: 0.1, mind: 0.1 }, trouble: 0.25 },
    from: ["crossroads", "book"],
    train: "Open the gate a crack wider, and survive it.",
  },
  {
    id: "calamity-core",
    name: "Calamity Core",
    kind: "trait",
    rarity: "mythic",
    blurb: "The calamity sealed inside you.",
    combat: "Once the seal breaks: overwhelming power, presence and healing.",
    life: "Fifty more years of life.",
    limit: "Sealed until you break the seal; once free, you're hunted.",
    fx: { dealt: 0.6, regen: 5, presence: 30 },
    lx: { life: 50, trouble: 0.3 },
    from: ["origin"],
  },
  {
    id: "worldwalker",
    name: "Worldwalker",
    kind: "trait",
    rarity: "mythic",
    blurb: "You belong to every world and none.",
    combat: "Foes from other worlds take more from you.",
    life: "Travel costs no time, and your soul carries three more skills.",
    limit: "No world feels like home.",
    fx: { vs: { tags: ["foreign"], dealt: 0.15, note: "You've fought their kind in other lives." } },
    lx: { slots: 3, travel: true, mood: -1 },
    from: ["crossroads", "event"],
  },
  // ---------------------------------------------------------------- blessings
  {
    id: "hearth-blessing",
    name: "Hearth's Blessing",
    kind: "blessing",
    rarity: "uncommon",
    blurb: "The hearth-spirit keeps you warm.",
    combat: "A little healing every round.",
    life: "You heal faster and your mood lifts.",
    limit: "Only while your mood is above 25.",
    fx: { regen: 2, mood: 25 },
    lx: { heal: 10, mood: 3 },
    from: ["temple"],
  },
  {
    id: "hunt-blessing",
    name: "Blessing of the Hunt",
    kind: "blessing",
    rarity: "uncommon",
    blurb: "The hunter's god rides with you.",
    combat: "More perfect hits.",
    life: "Game comes to you: hunting pays, and fortune follows.",
    limit: "Spare no quarry: running from fights sours your mood.",
    fx: { crit: 0.08 },
    lx: { money: 6, luck: 0.05 },
    from: ["temple"],
  },
  {
    id: "deep-blessing",
    name: "Blessing of the Deep",
    kind: "blessing",
    rarity: "uncommon",
    blurb: "The sea-spirit knows your name.",
    combat: "Much more stamina.",
    life: "Water never drowns you, and illness passes you by.",
    limit: "Always thirsty.",
    fx: { stamina: 25 },
    lx: { safe: 0.15, resist: 0.1, money: -1 },
    from: ["temple"],
  },
  {
    id: "fortune-blessing",
    name: "Blessing of Fortune",
    kind: "blessing",
    rarity: "rare",
    blurb: "The lucky god smiles at you.",
    combat: "Blows land well and miss you more.",
    life: "Money and good finds come your way.",
    limit: "Fortune evens out: now and then a sure thing fails.",
    fx: { dodge: 0.03, crit: 0.03 },
    lx: { luck: 0.2, money: 10 },
    from: ["temple"],
  },
  {
    id: "moon-blessing",
    name: "Moon's Blessing",
    kind: "blessing",
    rarity: "rare",
    blurb: "The moon watches over you.",
    combat: "Harder to hit, and nothing hides from you.",
    life: "Calm nights lift your mood.",
    limit: "Weaker at noon.",
    fx: { dodge: 0.08, sense: 0.1 },
    lx: { mood: 2 },
    from: ["temple"],
  },
  {
    id: "war-blessing",
    name: "Blessing of War",
    kind: "blessing",
    rarity: "rare",
    blurb: "The war god marked you.",
    combat: "Harder hits, and fear can't touch you.",
    life: "Soldiers follow you, and mercenary work pays.",
    limit: "Peace makes you restless.",
    fx: { dealt: 0.12, steady: true },
    lx: { money: 5, mood: -2 },
    from: ["temple"],
  },
  {
    id: "forge-blessing",
    name: "Forge-God's Blessing",
    kind: "blessing",
    rarity: "rare",
    blurb: "The forge-god blessed your hands.",
    combat: "Your weapon hits a third harder.",
    life: "A smith's touch, and smithing pays.",
    limit: "The forge-god wants offerings.",
    fx: { weapon: 0.3 },
    lx: { craft: 0.5, money: 1 },
    from: ["temple"],
  },
  {
    id: "sunlit",
    name: "Sunlit",
    kind: "blessing",
    rarity: "rare",
    blurb: "The sun claims you as its own.",
    combat: "Demons, the undead and regenerators burn at your touch; you heal a little each round.",
    life: "You heal faster in daylight.",
    limit: "Weaker after dark.",
    fx: { vs: { tags: ["night", "demon", "undead", "regen"], dealt: 0.15, note: "Sunlight poured off you." }, regen: 1 },
    lx: { heal: 4 },
    from: ["temple"],
  },
  {
    id: "long-years",
    name: "Blessing of Long Years",
    kind: "blessing",
    rarity: "epic",
    blurb: "The god of years gave you extra.",
    combat: "You take a little less.",
    life: "Fifteen more years, and you heal faster.",
    limit: "You outlive people you love.",
    fx: { taken: 0.05 },
    lx: { life: 15, heal: 5, mood: -1 },
    from: ["temple"],
  },
  // ---------------------------------------------------------------- seals
  {
    id: "binding-seal",
    name: "Binding Seal",
    kind: "seal",
    rarity: "uncommon",
    blurb: "Ink and will that pin a body in place.",
    combat: "Your seals can pin a foe so they can't answer.",
    life: "Seal your doors: thieves can't get in.",
    limit: "Costs stamina to cast.",
    fx: { stun: 0.12 },
    lx: { nothieves: true },
    cost: { stamina: 15 },
    from: ["book", "mentor"],
    worlds: ["valleys", "capital", "grimoire", "sands", "shore"],
    train: "Draw the binding seal a thousand times, then on a running dog.",
  },
  {
    id: "storage-seal",
    name: "Storage Seal",
    kind: "seal",
    rarity: "uncommon",
    blurb: "A seal that holds things: goods, or a blow.",
    combat: "Once a fight, break the seal and a stored strike leaps out.",
    life: "Carry a cart's worth in a scroll: trading pays.",
    limit: "One stored strike a fight.",
    fx: { burst: { dealt: 0.6, hp: 0, note: "You broke a storage seal and a stored strike leapt out." } },
    lx: { money: 5 },
    from: ["book", "mentor"],
    worlds: ["valleys", "sands", "grimoire", "wilds"],
    train: "Seal a boulder in a scroll and let it out again.",
  },
  {
    id: "reservoir-seal",
    name: "Reservoir Seal",
    kind: "seal",
    rarity: "rare",
    blurb: "A seal on your skin that banks your energy.",
    combat: "A store of extra stamina to draw on.",
    life: "Banking energy makes your power grow a little faster.",
    limit: "Breaking it early hurts.",
    fx: { stamina: 40 },
    lx: { gain: { spirit: 0.06 } },
    from: ["fusion", "book"],
    train: "Pour a little energy into the seal every night for a year.",
  },
  {
    id: "curse-seal",
    name: "Curse Seal",
    kind: "seal",
    rarity: "rare",
    blurb: "A seal that clamps a curse onto a foe.",
    combat: "Your seals can curse a foe so they stop healing.",
    life: "People pay to have their enemies' luck sealed.",
    limit: "A little of every curse stays with you.",
    fx: { curse: 0.3, vs: { tags: ["regen"], dealt: 0.1, note: "Your curse seal stopped them healing." } },
    lx: { money: 6, mood: -2 },
    from: ["book"],
    worlds: ["capital", "valleys", "shore"],
    train: "Seal a curse into a nail, then into a shadow.",
  },
  {
    id: "unsealing",
    name: "Unsealing Art",
    kind: "seal",
    rarity: "rare",
    blurb: "You know how seals come apart.",
    combat: "You break wards and guards.",
    life: "Seals on you break, and you strain against seals twice as hard.",
    limit: "Every seal you break leaves you drained.",
    fx: { pierce: 0.2 },
    lx: { unseal: true },
    cost: { stamina: 10 },
    from: ["book"],
    train: "Undo every lock in the house without a key.",
  },
  {
    id: "memory-seal",
    name: "Memory Seal",
    kind: "seal",
    rarity: "rare",
    blurb: "A seal over your mind.",
    combat: "Illusions and fear slide off.",
    life: "Your soul carries one more skill into the next life.",
    limit: "Sealed memories leak into dreams.",
    fx: { sense: 0.1, steady: true },
    lx: { slots: 1, mood: -1 },
    from: ["book"],
    train: "Seal a memory, then find it again a year later.",
  },
  {
    id: "life-seal",
    name: "Life Seal",
    kind: "seal",
    rarity: "epic",
    blurb: "A seal that holds your life in.",
    combat: "Once in this life, it holds you together through a killing blow.",
    life: "Wounds close faster.",
    limit: "It costs five years when it fires.",
    fx: { revive: "low" },
    lx: { heal: 6 },
    from: ["book"],
    train: "Seal a cut closed. Then a deep one.",
  },
  {
    id: "prison-seal",
    name: "Prison Seal",
    kind: "seal",
    rarity: "legendary",
    blurb: "A seal that can hold something greater than you.",
    combat: "Against a stronger foe, a chance to seal them away and end it.",
    life: "Nothing gets into your house.",
    limit: "Sealing something greater costs three years of your life each time.",
    fx: { prison: 0.25 },
    lx: { nothieves: true },
    from: ["fusion"],
    train: "Seal a storm into a jar.",
  },
  // ---------------------------------------------------------------- race gifts
  {
    id: "brink-surge",
    name: "Brink Surge",
    kind: "race",
    rarity: "rare",
    blurb: "Your people get stronger at the edge of death.",
    combat: "Below 30 health, your blows hit harder.",
    life: "Body training gives more.",
    limit: "Rage is hard to steer.",
    fx: { desperate: 0.15, dodge: -0.02 },
    lx: { gain: { body: 0.08 } },
    from: ["race"],
    inherit: true,
  },
  {
    id: "dune-legs",
    name: "Dune Legs",
    kind: "race",
    rarity: "uncommon",
    blurb: "Legs that outrun horses and kick through walls.",
    combat: "Faster feet and harder kicks.",
    life: "Roads are safer when nothing can catch you.",
    limit: "Cold makes your legs stiff.",
    fx: { dodge: 0.06, dealt: 0.05 },
    lx: { safe: 0.15 },
    from: ["race"],
    inherit: true,
  },
  {
    id: "soul-years",
    name: "A Soul's Long Years",
    kind: "race",
    rarity: "uncommon",
    blurb: "Souls live for centuries.",
    combat: "You take a little less.",
    life: "You heal a little faster.",
    limit: "Years drag: you grow slowly.",
    fx: { taken: 0.03 },
    lx: { heal: 2 },
    from: ["race"],
    inherit: true,
  },
  {
    id: "predator-hunger",
    name: "Predator's Hunger",
    kind: "race",
    rarity: "rare",
    blurb: "The hunger that makes you what you are.",
    combat: "You heal and hit harder, the way a predator does.",
    life: "Poisons and illness barely touch you.",
    limit: "Human food is ash: you must feed.",
    fx: { regen: 3, dealt: 0.08 },
    lx: { resist: 0.3 },
    from: ["race"],
    inherit: true,
  },
  {
    id: "elder-blood",
    name: "Elder Blood",
    kind: "race",
    rarity: "rare",
    blurb: "The long-lived blood of the old forests.",
    combat: "More stamina.",
    life: "Mana and energy grow faster.",
    limit: "Iron stings your skin.",
    fx: { stamina: 20 },
    lx: { gain: { spirit: 0.12 } },
    from: ["race"],
    inherit: true,
  },
  {
    id: "stone-bones",
    name: "Stone Bones",
    kind: "race",
    rarity: "uncommon",
    blurb: "Bones like granite.",
    combat: "You take less from every hit.",
    life: "Body training gives a little more.",
    limit: "You sink like a rock.",
    fx: { taken: 0.1, dodge: -0.03 },
    lx: { gain: { body: 0.06 } },
    from: ["race"],
    inherit: true,
  },
  {
    id: "curse-blooded",
    name: "Curse-Blooded",
    kind: "race",
    rarity: "uncommon",
    blurb: "A curse runs in your family's blood.",
    combat: "Curses hurt you far less.",
    life: "Hexes and curses barely touch you.",
    limit: "Curses are drawn to you.",
    fx: { vs: { tags: ["curse"], taken: 0.2, note: "Your blood knew their curse." } },
    lx: { resist: 0.2, trouble: 0.05 },
    from: ["race"],
    inherit: true,
  },
  {
    id: "wild-blood",
    name: "Wild Blood",
    kind: "race",
    rarity: "uncommon",
    blurb: "A beast's reflexes.",
    combat: "Harder to hit, and more perfect hits.",
    life: "Good fortune in the wild.",
    limit: "Towns make you restless.",
    fx: { dodge: 0.05, crit: 0.04 },
    lx: { luck: 0.05, mood: -1 },
    from: ["race"],
    inherit: true,
  },
  {
    id: "shaped-body",
    name: "Shaped Body",
    kind: "race",
    rarity: "uncommon",
    blurb: "Your gift shaped your body itself: scales, horns, a tail.",
    combat: "Tougher and stronger than you look.",
    life: "Body training gives a little more.",
    limit: "People stare.",
    fx: { taken: 0.06, dealt: 0.04 },
    lx: { gain: { body: 0.05, charm: -0.05 } },
    from: ["race"],
    inherit: true,
  },
  {
    id: "kin-bond",
    name: "Kin Bond",
    kind: "race",
    rarity: "uncommon",
    blurb: "Your clan is born with an animal partner and a beast's nose.",
    combat: "Your partner fights beside you.",
    life: "Your partner finds things and warns you.",
    limit: "Your partner needs feeding.",
    fx: { dealt: 0.05, dodge: 0.03 },
    lx: { luck: 0.05, money: -1 },
    from: ["race"],
    inherit: true,
  },
  {
    id: "human-spark",
    name: "Human Spark",
    kind: "race",
    rarity: "common",
    blurb: "Humans adapt to anything.",
    combat: "A little more stamina.",
    life: "Shared skills come a little faster.",
    limit: "Short lives.",
    fx: { stamina: 5 },
    lx: { skill: 0.05 },
    from: ["race"],
    inherit: true,
  },
  {
    id: "hybrid-vigor",
    name: "Hybrid Vigor",
    kind: "race",
    rarity: "uncommon",
    blurb: "Two bloodlines, the best of both.",
    combat: "More stamina, and you take a little less.",
    life: "Every kind of training gives a little more, and illness passes you by.",
    limit: "Neither people quite claims you.",
    fx: { stamina: 10, taken: 0.03 },
    lx: { gain: { body: 0.05, spirit: 0.05, control: 0.05, mind: 0.05 }, resist: 0.1, bond: -1 },
    from: ["race"],
    inherit: true,
  },
  {
    id: "twin-currents",
    name: "Twin Currents",
    kind: "race",
    rarity: "rare",
    blurb: "Parents from two worlds: two powers in one body.",
    combat: "Harder blows and more stamina.",
    life: "Techniques come faster.",
    limit: "The two pull against each other: control comes slower.",
    fx: { dealt: 0.08, stamina: 20 },
    lx: { tech: 0.1, gain: { control: -0.05 } },
    from: ["race"],
    inherit: true,
  },
  // awakened bloodlines
  {
    id: "elder-sap",
    name: "Elder Sap",
    kind: "race",
    rarity: "epic",
    blurb: "Your people's oldest blood woke in you.",
    combat: "You heal every round.",
    life: "A hundred more years of life.",
    limit: "You move slower as the years pass.",
    fx: { regen: 4, dodge: -0.02 },
    lx: { life: 100 },
    from: ["awaken"],
    inherit: true,
  },
  {
    id: "beast-fusion",
    name: "Beast Fusion",
    kind: "race",
    rarity: "epic",
    blurb: "You and your partner can become one.",
    combat: "Much harder blows and quicker feet.",
    life: "Your partner's nose and yours together find anything.",
    limit: "Too long merged and you forget which one you are.",
    fx: { dealt: 0.15, dodge: 0.06 },
    lx: { luck: 0.08, mood: -1 },
    from: ["awaken"],
    inherit: true,
  },
  {
    id: "high-elder",
    name: "High Elder Blood",
    kind: "race",
    rarity: "epic",
    blurb: "The old forests' full blood, woken.",
    combat: "Huge stamina.",
    life: "Your power grows much faster.",
    limit: "Iron burns now, not stings.",
    fx: { stamina: 40, vs: { tags: ["steel"], taken: -0.1, note: "The iron burned you." } },
    lx: { gain: { spirit: 0.2 } },
    from: ["awaken"],
    inherit: true,
  },
  {
    id: "mountain-heart",
    name: "Mountain Heart",
    kind: "race",
    rarity: "epic",
    blurb: "Granite all the way through.",
    combat: "You take far less.",
    life: "Heavy work pays.",
    limit: "Slow as a mountain.",
    fx: { taken: 0.15, dodge: -0.03 },
    lx: { money: 6 },
    from: ["awaken"],
    inherit: true,
  },
  {
    id: "sandstorm-stride",
    name: "Sandstorm Stride",
    kind: "race",
    rarity: "epic",
    blurb: "You run like the wind over the dunes.",
    combat: "Very hard to hit, and easy to get away.",
    life: "Nothing catches you on the road.",
    limit: "Burns stamina.",
    fx: { dodge: 0.12, flee: 0.3 },
    lx: { safe: 0.3 },
    cost: { stamina: 10 },
    from: ["awaken"],
    inherit: true,
  },
  {
    id: "indomitable",
    name: "Indomitable",
    kind: "race",
    rarity: "epic",
    blurb: "The human spark, blazing.",
    combat: "Fear can't touch you, and below 30 health you hit harder.",
    life: "Every kind of training gives more.",
    limit: "You don't know when to stop.",
    fx: { steady: true, desperate: 0.15 },
    lx: { gain: { body: 0.08, spirit: 0.08, control: 0.08, mind: 0.08 }, mood: -1 },
    from: ["awaken"],
    inherit: true,
  },
  {
    id: "soul-tide",
    name: "Soul Tide",
    kind: "race",
    rarity: "epic",
    blurb: "Your soul's weight rolls out like a tide.",
    combat: "Crushing presence.",
    life: "Lesser souls defer to you.",
    limit: "You can't turn it all the way off.",
    fx: { presence: 20, taken: 0.05 },
    lx: { bond: -1, money: 5 },
    from: ["awaken"],
    inherit: true,
  },
];

DEFS.push(...FOLK_ABILITIES, ...RACE_SKILLS, ...SOUL_TRAITS, ...GOD_SKILLS, ...ANOMALIES, ...LIGHTS, ...SHADOWS, ...STORY_SETS, ...ADVISOR, ...ALL_NAME_GIFTS, ...BREACHES, WORLD_ASH, ...PACE, ...PRICE, ...CLAN_ARTS, ...WORLD_ARTS, ...CURSE_SKILLS, ...REALM_SKILLS, ...SCHOOL_ABILITIES);
// Race evolutions are race abilities: kept for the life, not carried or passed down.
DEFS.push(
  ...FORMS.map(
    (f): AbilityDef => ({
      id: f.id,
      name: f.name,
      kind: "race",
      rarity: f.stage === 1 ? "rare" : f.stage === 2 ? "epic" : "legendary",
      blurb: f.blurb,
      combat: f.combat,
      life: f.life,
      limit: f.limit,
      fx: f.fx,
      lx: f.lx,
      from: ["form"],
    }),
  ),
);
export const ABILITIES: AbilityDef[] = DEFS;
const BY_ID = new Map(DEFS.map((d) => [d.id, d]));

/** "world/race" for each people in this person's blood (both halves of a hybrid). */
export function raceKeys(l: Pick<Life, "world" | "race">): string[] {
  return l.race
    .split("+")
    .slice(0, 2)
    .map((p) => (p.includes(":") ? p.replace(":", "/") : `${l.world}/${p}`));
}

/** True when this person's people can learn it. */
export function raceOk(l: Pick<Life, "world" | "race">, d: AbilityDef): boolean {
  if (!d.races) return true;
  const keys = raceKeys(l);
  return d.races.some((r) => keys.includes(r) || (r.startsWith("*/") && keys.some((k) => k.endsWith(r.slice(1)))));
}

/** Which people a race-only skill is for, in words. */
export const raceSkillFor = (id: string) => RACE_SKILLS.find((r) => r.id === id)?.races ?? [];

// ------------------------------------------------------------------ age

export type Stage = "child" | "youth" | "prime" | "seasoned" | "elder";
export const STAGES: { id: Stage; name: string; blurb: string; fight: number; life: number }[] = [
  { id: "child", name: "Childhood", blurb: "Skills level 20% faster; they work at 90%.", fight: 0.9, life: 0.9 },
  { id: "youth", name: "Youth", blurb: "Skills level 15% faster, and body training sticks 10% better.", fight: 1, life: 1 },
  { id: "prime", name: "Prime", blurb: "Skills hit 8% harder in a fight.", fight: 1.08, life: 1 },
  { id: "seasoned", name: "Seasoned", blurb: "Everyday uses of skills 10% stronger; control and study go 8% further.", fight: 1, life: 1.1 },
  { id: "elder", name: "Elder", blurb: "Everyday uses 25% stronger, study 12% further and techniques 10% faster; fights at 85%, and body training 15% weaker.", fight: 0.85, life: 1.25 },
];
/** The stage of life the engine last worked out (kept in a flag). */
export const stageOf = (l: Life) => STAGES[Math.max(0, Math.min(4, l.flags?.stage ?? 2))];
const STAGE_LEARN = [0.2, 0.15, 0, 0, -0.1];
const STAGE_GAIN: Partial<Record<"body" | "spirit" | "control" | "mind" | "charm", number[]>> = {
  body: [0, 0.1, 0, 0, -0.15],
  control: [0, 0, 0, 0.08, 0],
  mind: [0, 0, 0, 0.08, 0.12],
};
export const abilityDef = (id: string): AbilityDef | undefined => BY_ID.get(id);
export const rarityIndex = (r: Rarity) => RARITIES.indexOf(r);

/** Two skills, both at level 5 or more (8 for something legendary), make a third. */
export interface Recipe {
  a: string;
  b: string;
  into: string;
}
export const RECIPES: Recipe[] = [
  { a: "light-sleeper", b: "danger-sense", into: "foresight" },
  { a: "night-eyes", b: "hunters-eye", into: "predators-gaze" },
  { a: "thick-skin", b: "thick-blood", into: "iron-hide" },
  { a: "calm-heart", b: "thick-skin", into: "iron-heart" },
  { a: "deep-well", b: "diligent", into: "bottomless-lungs" },
  { a: "good-memory", b: "battle-focus", into: "living-library" },
  { a: "sharp-ears", b: "good-memory", into: "truth-sight" },
  { a: "quick-feet", b: "soft-step", into: "shadow-meld" },
  { a: "strong-back", b: "street-brawler", into: "titan-grip" },
  { a: "flame-touch", b: "iron-heart", into: "forge-heart" },
  { a: "field-medic", b: "second-wind", into: "menders-hands" },
  { a: "silver-tongue", b: "haggler", into: "golden-tongue" },
  { a: "diligent", b: "battle-focus", into: "relentless" },
  { a: "mimicry", b: "living-library", into: "mirror-soul" },
  { a: "truth-sight", b: "foresight", into: "time-reader" },
  { a: "storm-body", b: "war-cry", into: "storm-crowned" },
  { a: "regrowth", b: "thick-blood", into: "undying-blood" },
  { a: "commanding-voice", b: "war-cry", into: "warlord" },
  { a: "sunlit", b: "flame-touch", into: "dawnfire" },
  { a: "spirit-sight", b: "soul-anchor", into: "ghostwalker" },
  { a: "beast-speaker", b: "hunters-eye", into: "pack-lord" },
  { a: "storage-seal", b: "deep-well", into: "reservoir-seal" },
  { a: "devourer", b: "life-siphon", into: "abyssal-maw" },
  { a: "weapon-bond", b: "duelist", into: "edge-of-eternity" },
  { a: "void-step", b: "time-reader", into: "stilled-moment" },
  { a: "spell-eater", b: "stockpile", into: "hollow-reservoir" },
  { a: "binding-seal", b: "curse-seal", into: "prison-seal" },
  // Since 0.39: each world's sixty secret arts, from the last steps of two of its schools.
  ...SECRET_RECIPES,
];

/** The level both skills need before they can be fused into `into`. */
export const fuseLevel = (into: string) => (rarityIndex(abilityDef(into)?.rarity ?? "rare") >= rarityIndex("legendary") ? 8 : 5);

/** A skill that grows into another at level 10, once the test is met. */
export interface Evolution {
  from: string;
  into: string;
  needs: string;
  test: (l: Life) => boolean;
}
export const EVOLUTIONS: Evolution[] = [
  { from: "danger-sense", into: "foresight", needs: "Keen senses or Will: Sense", test: (l) => l.will.awake.includes("sense") || Math.max(...Object.values(l.senses)) >= 60 },
  { from: "mimicry", into: "mirror-soul", needs: "Three skills copied", test: (l) => (l.flags.copied ?? 0) >= 3 },
  { from: "inner-scribe", into: "thousand-year-mind", needs: "Mind 85", test: (l) => l.stats.mind >= 85 },
  { from: "thousand-year-mind", into: "second-self", needs: "25 years of its counsel, and Mind 95", test: (l) => (l.flags.counsel ?? 0) >= 25 && l.stats.mind >= 95 },
  { from: "devourer", into: "abyssal-maw", needs: "Five skills taken from foes", test: (l) => (l.flags.absorbed ?? 0) >= 5 },
  { from: "second-wind", into: "undying-blood", needs: "Survive ten near-deaths", test: (l) => (l.flags.brinks ?? 0) >= 10 },
];

/** Training a shared skill or sense to 80 teaches one of these. */
export const BREAKTHROUGHS: { from: string; at: number; gives: string }[] = [
  { from: "skill:weights", at: 80, gives: "strong-back" },
  { from: "skill:shift", at: 80, gives: "soft-step" },
  { from: "skill:breath", at: 80, gives: "deep-well" },
  { from: "skill:stillness", at: 80, gives: "calm-heart" },
  { from: "skill:study", at: 80, gives: "good-memory" },
  { from: "skill:fightiq", at: 80, gives: "battle-focus" },
  { from: "skill:pain", at: 80, gives: "thick-skin" },
  { from: "skill:eye", at: 80, gives: "mimicry" },
  { from: "sense:ears", at: 70, gives: "sharp-ears" },
  { from: "sense:eyes", at: 70, gives: "hunters-eye" },
  { from: "sense:touch", at: 70, gives: "danger-sense" },
  { from: "sense:nose", at: 70, gives: "poison-lore" },
];

/** How strong a skill is at a level: half at level 1, all of it at 10. */
export const scaleOf = (lv: number) => 0.4 + 0.06 * Math.max(1, Math.min(10, lv));

/** Odds at birth, by rarity. */
export const BIRTH_ODDS: [Rarity, number][] = [
  ["common", 55],
  ["uncommon", 28],
  ["rare", 12],
  ["epic", 4],
  ["legendary", 0.9],
  ["mythic", 0.1],
];

/** Skills a soul carries into the next life. */
export function soulSlots(l: Life): number {
  return Math.min(12, 3 + Math.floor((l.soul?.lives ?? 0) / 2) + Math.round(lifeFx(l, "slots")) + (l.flags?.vessel ?? 0));
}

/** Runes: what they do and how. Engraved on the body or on gear. */
export interface RuneDef {
  id: string;
  name: string;
  rarity: Rarity;
  combat: string;
  life: string;
  limit: string;
  fx?: Combat;
  lx?: LifeFx;
  /** Only on a weapon. */
  weapon?: boolean;
}
export const RUNES: RuneDef[] = [
  { id: "r-iron", name: "Rune of Iron", rarity: "common", combat: "You take 6% less.", life: "Hard labour pays a little more.", limit: "It itches in the cold.", fx: { taken: 0.06 }, lx: { money: 2, mood: -1 } },
  { id: "r-swift", name: "Rune of Swiftness", rarity: "common", combat: "Harder to hit.", life: "Errands take no time at all.", limit: "Burns a little stamina.", fx: { dodge: 0.05, stamina: -5 } },
  { id: "r-edge", name: "Rune of the Edge", rarity: "common", combat: "Your weapon hits 6% harder.", life: "Your knife never dulls.", limit: "Only on a weapon.", fx: { dealt: 0.06 }, weapon: true },
  { id: "r-mend", name: "Rune of Mending", rarity: "uncommon", combat: "A little healing every round.", life: "You heal faster.", limit: "You sleep heavily.", fx: { regen: 2 }, lx: { heal: 4 } },
  { id: "r-ward", name: "Rune of Warding", rarity: "uncommon", combat: "A shield soaks the first 12 damage of every fight.", life: "Your home feels safe.", limit: "It flickers out once broken.", fx: { ward: 12 } },
  { id: "r-fire", name: "Rune of Fire", rarity: "uncommon", combat: "Burns stop regenerating foes healing.", life: "Never cold.", limit: "Hot to wear.", fx: { vs: { tags: ["regen", "ice", "plant"], dealt: 0.12, note: "Your fire rune flared." } }, lx: { mood: -1 } },
  { id: "r-sight", name: "Rune of Sight", rarity: "uncommon", combat: "You see through hiding, and land more perfect hits.", life: "You find what others drop.", limit: "Bright light glares.", fx: { sense: 0.15, crit: 0.03 }, lx: { luck: 0.04 } },
  { id: "r-plenty", name: "Rune of Plenty", rarity: "uncommon", combat: "None, except the money for better gear.", life: "Money comes in: 8 a year more.", limit: "Thieves can smell it.", lx: { money: 8, trouble: 0.05 } },
  { id: "r-calm", name: "Rune of Calm", rarity: "uncommon", combat: "Fear can't freeze you.", life: "Your mood stays steady.", limit: "Joy comes quieter too.", fx: { steady: true }, lx: { mood: 2 } },
  { id: "r-mind", name: "Rune of the Mind", rarity: "uncommon", combat: "A little more perfect hits.", life: "Study and reading go faster.", limit: "Headaches when you skip sleep.", fx: { crit: 0.02 }, lx: { gain: { mind: 0.1 }, read: 0.2 } },
  { id: "r-thunder", name: "Rune of Thunder", rarity: "rare", combat: "Hits can stun.", life: "Storms pass your house by.", limit: "Your hair stands on end.", fx: { stun: 0.07 } },
  { id: "r-thirst", name: "Rune of Thirst", rarity: "rare", combat: "Part of the damage you deal heals you.", life: "Wounds close faster.", limit: "A cold thirst sours your mood.", fx: { drain: 0.08 }, lx: { heal: 3, mood: -2 }, weapon: true },
  { id: "r-fortitude", name: "Rune of Fortitude", rarity: "rare", combat: "Much more stamina.", life: "Long days don't tire you.", limit: "You need more food.", fx: { stamina: 30 }, lx: { money: -2 } },
  { id: "r-binding", name: "Rune of Binding", rarity: "rare", combat: "Hits can pin a foe; souls hurt you less.", life: "Doors you mark stay shut.", limit: "It tugs at your own soul.", fx: { stun: 0.05, vs: { tags: ["soul"], taken: 0.1, note: "Your binding rune held." } }, lx: { nothieves: true, mood: -1 } },
  { id: "r-null", name: "Rune of Null", rarity: "epic", combat: "Energy attacks hurt you 12% less.", life: "Curses slide off.", limit: "Your own power grows 10% slower.", fx: { vs: { tags: ["energy"], taken: 0.12, note: "The null rune drank their power." } }, lx: { resist: 0.2, gain: { spirit: -0.1 } } },
  { id: "r-return", name: "Rune of Return", rarity: "epic", combat: "Once, a killing blow leaves you alive; the rune burns away.", life: "Your house always feels like home.", limit: "It works once.", fx: { revive: "low" } },
];
const RUNE_BY_ID = new Map(RUNES.map((r) => [r.id, r]));
export const runeDef = (id: string) => RUNE_BY_ID.get(id);

/** Runes in effect: on the body, and on gear. */
export function activeRunes(l: Life): { def: RuneDef; on: string }[] {
  const out: { def: RuneDef; on: string }[] = [];
  for (const id of l.runes ?? []) {
    const d = runeDef(id);
    if (d) out.push({ def: d, on: "body" });
  }
  for (const it of l.gear ?? []) for (const id of it.runes) {
    const d = runeDef(id);
    if (d) out.push({ def: d, on: it.slot });
  }
  return out;
}

/** True when a skill is doing nothing right now (a sealed calamity, too low a mood). */
export function dormant(l: Life, id: string): boolean {
  if (id === "calamity-core") return (l.flags.seal ?? 0) > 0;
  const d = abilityDef(id);
  if (d?.fx?.mood && l.stats.mood < d.fx.mood) return true;
  // A world you came into uninvited seals what it fears most in you, until it accepts you.
  if (l.intruder && l.intruder.world === l.world && l.intruder.sealed.includes(id)) return true;
  // By the usual rule only one grimoire speaks for you; those won from gods, and your own, always do.
  if (d?.kind === "grimoire" && !activeGrimoires(l).includes(id)) return true;
  return false;
}

/** How many grimoires the usual rule lets you use, besides those won from gods and your own. */
export const GRIMOIRE_RULE = 1;

/** The grimoires that speak for you: won from gods you beat or made yield, your own, and the strongest one more. */
export function activeGrimoires(l: Life): string[] {
  const owned = (l.abilities ?? []).filter((a) => abilityDef(a.id)?.kind === "grimoire");
  const won = (id: string) => id === "own-grimoire" || GODS.some((g) => g.grimoire === id && (l.flags[`slain:${g.id}`] || l.flags[`yielded:${g.id}`]));
  const free = owned.filter((a) => won(a.id)).map((a) => a.id);
  const rest = owned
    .filter((a) => !won(a.id))
    .sort((a, b) => b.lv - a.lv)
    .slice(0, GRIMOIRE_RULE)
    .map((a) => a.id);
  return [...free, ...rest];
}

/** The sum of one everyday effect over skills and runes. */
/** Rank each rarity needs before it stops straining you. */
export const STRAIN_AT: Partial<Record<Rarity, number>> = { legendary: 4, mythic: 6, unique: 8 };

/** Skills that strain you: far above your rank, and not your people's, your name's or a god's gift. */
export function strainers(l: Life): { id: string; over: number }[] {
  const out: { id: string; over: number }[] = [];
  for (const o of l.abilities ?? []) {
    const d = abilityDef(o.id);
    if (!d || d.kind === "race" || d.kind === "blessing" || d.from.includes("family")) continue;
    const need = STRAIN_AT[d.rarity];
    if (need !== undefined && l.best.tier < need) out.push({ id: o.id, over: need - l.best.tier });
  }
  return out;
}

/** How hard your skills strain you, 0 to 6. Every 25 Mind bears one step of it. */
export function strainOf(l: Life): number {
  const over = strainers(l).reduce((n, s) => n + s.over, 0);
  return Math.max(0, Math.min(6, over - Math.floor(l.stats.mind / 25)));
}

/**
 * Healing a year, in health points (a rest gives 30). Since 0.34: some forms and skills wrote it as a share ("you heal
 * 20% faster", 0.2), which added a fifth of a point; a value under 1 now counts as that share of a rest (0.2 is 6).
 * Found with the people budget (budget.ts), like presence (systems.ts presencePoints).
 */
export const healPoints = (key: string, v: number) => (key === "heal" && v !== 0 && Math.abs(v) < 1 ? v * 30 : v);

export function lifeFx(l: Life, key: Exclude<keyof LifeFx, "gain">): number {
  let n = 0;
  const stage = stageOf(l);
  for (const o of l.abilities ?? []) {
    const d = abilityDef(o.id);
    const raw = d?.lx?.[key];
    if (raw === undefined || dormant(l, o.id)) continue;
    const v = typeof raw === "number" ? healPoints(key, raw) : raw;
    // Points a year are whole and don't grow with level.
    n += typeof v === "boolean" ? (v ? 1 : 0) : key === "floor" || key === "moodcap" ? 0 : key === "ap" || key === "social" || key === "solo" || key === "drill" ? v : v * scaleOf(o.lv) * stage.life;
  }
  const boost = 1 + combatSum(l, "runes");
  for (const r of activeRunes(l)) {
    const v = r.def.lx?.[key];
    if (v !== undefined) n += typeof v === "boolean" ? (v ? 1 : 0) : healPoints(key, v) * boost;
  }
  if (key === "learn") n += STAGE_LEARN[STAGES.indexOf(stage)];
  if (key === "heal") n -= 0.05 * strainOf(l);
  if (key === "tech" && stage.id === "elder") n += 0.1;
  return n + branchFx(l, key) + curseLife(l, key) + orderLife(l, key);
}

/** What a skill does for your time and training at a level, in plain words: points, free sessions, faster learning. */
export function paceOf(id: string, lv: number): string[] {
  const x = abilityDef(id)?.lx;
  if (!x) return [];
  const out: string[] = [];
  const pts = (n: number, what: string) => `${n > 0 ? "+" : "−"}${Math.abs(n)} ${what}${Math.abs(n) === 1 ? "" : "s"} a year`;
  if (x.ap) out.push(pts(x.ap, "action point"));
  if (x.social) out.push(pts(x.social, "social point"));
  if (x.drill) out.push(`${x.drill} free training session${x.drill === 1 ? "" : "s"} a year`);
  const pct = (v: number | undefined, what: string) => {
    if (!v) return;
    const n = Math.round(v * scaleOf(lv) * 100);
    if (n) out.push(`${what} ${n > 0 ? "+" : "−"}${Math.abs(n)}%`);
  };
  pct(x.learn, "skills level");
  pct(x.skill, "shared skills");
  pct(x.tech, "techniques");
  const g = x.gain ? Object.values(x.gain) : [];
  if (g.length) pct(g.reduce((a, b) => a + (b ?? 0), 0) / g.length, g.length >= 4 ? "stat training" : `${Object.keys(x.gain!).join(" and ")} training`);
  return out;
}

/** How far a skill of each rarity grows by practice, fights and time alone. Past this it needs a teacher. */
export const SOLO_CAP: Record<Rarity, number> = { common: 10, uncommon: 10, rare: 7, epic: 5, legendary: 4, mythic: 3, unique: 10 };

/** The level a skill can reach without a teacher. Unique powers can't be taught, so they grow alone all the way. */
export function soloCap(l: Life, id: string): number {
  const d = abilityDef(id);
  // A Breach grows only by rehearsing it.
  if (d?.kind === "breach") return 1;
  if (!d || d.kind !== "skill" || d.rarity === "unique") return 10;
  return clampLv(SOLO_CAP[d.rarity] + Math.round(lifeFx(l, "solo")));
}
const clampLv = (n: number) => Math.max(1, Math.min(10, n));

/** Training bonus for a stat from skills and runes. */
export function gainFx(l: Life, stat: "body" | "spirit" | "control" | "mind" | "charm"): number {
  let n = 0;
  for (const o of l.abilities ?? []) {
    const v = abilityDef(o.id)?.lx?.gain?.[stat];
    if (v !== undefined && !dormant(l, o.id)) n += v * scaleOf(o.lv) * stageOf(l).life;
  }
  for (const r of activeRunes(l)) n += r.def.lx?.gain?.[stat] ?? 0;
  // The Blood road's price since 0.34 (undying.ts): body training gives 10% less.
  const blood = stat === "body" && l.undying?.roads.includes("blood") ? -0.1 : 0;
  return n + blood + branchGain(l, stat) + curseGain(l) + (STAGE_GAIN[stat]?.[STAGES.indexOf(stageOf(l))] ?? 0);
}

/** Mood limits from skills: the highest floor and the lowest cap. */
export function moodBounds(l: Life): [number, number] {
  let lo = 0;
  let hi = 100;
  for (const o of l.abilities ?? []) {
    const lx = abilityDef(o.id)?.lx;
    if (lx?.floor) lo = Math.max(lo, lx.floor);
    if (lx?.moodcap) hi = Math.min(hi, lx.moodcap);
  }
  return [lo, hi];
}

/** The sum of a numeric fight effect over skills (not runes). */
function combatSum(l: Life, key: "runes"): number {
  let n = 0;
  for (const o of l.abilities ?? []) n += (abilityDef(o.id)?.fx?.[key] ?? 0) * scaleOf(o.lv);
  return n;
}
