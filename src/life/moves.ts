// Kakusei Life: moves. Since 0.27 a fight is turn-based: each turn you pick a
// move from the ones you carry into it. Moves come from everywhere a life
// gets power:
//
// - the basics everyone has (strike, guard, read them, break away...),
// - every technique of your world you've learned (mastery 10 or more): its
//   power and effect make the move, so each world fights its own way,
// - the spells of your grimoires and of the higher beings you beat,
// - the far schools: time, space, weight, erasing, the seams, the ending,
//   unmaking, the margin, the star and the hunger. Their masters live in the
//   Far Reaches past the Crossroads (legends.ts), and teach them,
// - and moves you take from foes you beat (absorb).
//
// Each move has its own mastery, 1 to 10: using it raises it, and at 10 it
// awakens. Every name here is Kakusei's own.
import type { Life, TechDef, World } from "./core.ts";
import { spellDef, spellPower, spellsKnown, type Spell } from "./spells.ts";
import { PEOPLE_MOVE_OF, V30_MOVES } from "./moves-v30.ts";
import { ELEMENT_MOVES, spellsAt } from "./elemspells.ts";
import { ELEMENTS, GRADES, gradeOf, isOpen } from "./elements.ts";
import { TOME_MOVES } from "./tomes.ts";

const techDef = (w: World, id: string) => w.techs.find((t) => t.id === id);

export type School = "basic" | "art" | "spell" | "beast" | "time" | "space" | "gravity" | "erasure" | "seams" | "ending" | "unmaking" | "margin" | "star" | "hunger" | "seal" | "divine" | "order" | "blood" | "people" | "element" | "tome";

export const SCHOOL_NAME: Record<School, { name: string; jp: string; blurb: string }> = {
  basic: { name: "Basics", jp: "基", blurb: "What every fighter knows." },
  art: { name: "Your world's arts", jp: "術", blurb: "The techniques of your world, as you've learned them." },
  spell: { name: "Spells", jp: "呪", blurb: "From your grimoires and the higher beings you beat." },
  beast: { name: "Taken from foes", jp: "獣", blurb: "What monsters, demons and hungry things do, taken from them." },
  time: { name: "Time", jp: "時", blurb: "Hold a second still, take a breath back, make the years catch up with someone." },
  space: { name: "Space", jp: "空", blurb: "Fold the distance, trade places, cut across a room you're not standing in." },
  gravity: { name: "Weight", jp: "重", blurb: "Make a foe weigh nothing, or more than a mountain." },
  erasure: { name: "Erasing", jp: "消", blurb: "Wipe out what's in the way: a gap, a blow, a guard." },
  seams: { name: "The seams", jp: "線", blurb: "See the lines where a thing comes apart, and cut along them." },
  ending: { name: "The ending", jp: "終", blurb: "Decide that something is over." },
  unmaking: { name: "Unmaking", jp: "滅", blurb: "Undo magic, wards and whatever else holds a foe together." },
  margin: { name: "The margin", jp: "筆", blurb: "Write in the margin of the story: a move that never happened, a page turned back." },
  star: { name: "The star", jp: "星", blurb: "A star's furnace and its weight, in a body." },
  hunger: { name: "The hunger", jp: "喰", blurb: "Taste what a foe can do, and take it." },
  seal: { name: "The sealed self", jp: "封", blurb: "Power so large it's kept sealed, and let out a little at a time." },
  divine: { name: "Divine", jp: "神", blurb: "What gods do in a fight. Taken from gods, by beating them." },
  order: { name: "Your order's art", jp: "団", blurb: "Taught by the order you serve, at its third rank." },
  blood: { name: "Your bloodline", jp: "血", blurb: "What your bloodline's eyes or blood can do, one stage at a time as it wakes." },
  people: { name: "Your people", jp: "族", blurb: "What your people's gift does in a fight." },
  element: { name: "Element spells", jp: "属", blurb: "Since 0.36: an open element teaches a spell at every grade from Awake to Sovereign." },
  tome: { name: "Tome pages", jp: "頁", blurb: "Since 0.36: the spells written in a Tome Kingdom tome, shaped by its element, cast from its spell slots." },
};

export type StatusId =
  | "guard"
  | "bound"
  | "stunned"
  | "stopped"
  | "slowed"
  | "hasted"
  | "burn"
  | "bleed"
  | "poison"
  | "crushed"
  | "weightless"
  | "marked"
  | "veil"
  | "roused"
  | "hexed"
  | "sundered"
  | "foresight"
  | "seamed"
  | "silenced"
  | "elsewhere"
  | "counter"
  | "regen"
  | "keen"
  | "turned"
  | "doom";

/** What each status does, in a line, for the page. */
export const STATUS: Record<StatusId, { name: string; good: boolean; blurb: string }> = {
  guard: { name: "Guarding", good: true, blurb: "Takes less than half from blows this turn (not from piercing ones)." },
  bound: { name: "Bound", good: false, blurb: "Can't act." },
  stunned: { name: "Stunned", good: false, blurb: "Loses its next action." },
  stopped: { name: "Stopped in time", good: false, blurb: "Can't act or dodge: the second it's in isn't moving." },
  slowed: { name: "Slowed", good: false, blurb: "Moves at six tenths of its speed." },
  hasted: { name: "Quickened", good: true, blurb: "Half again as fast, and a little harder to hit." },
  burn: { name: "Burning", good: false, blurb: "Loses health each turn." },
  bleed: { name: "Bleeding", good: false, blurb: "Loses health each turn." },
  poison: { name: "Poisoned", good: false, blurb: "Loses health each turn and can't heal." },
  crushed: { name: "Crushed", good: false, blurb: "Heavy: slower, easier to hit, and loses health each turn." },
  weightless: { name: "Weightless", good: false, blurb: "Can't brace: can't dodge, and its blows do 40% less." },
  marked: { name: "Read", good: false, blurb: "The next blow on it can't miss and lands half again as hard." },
  veil: { name: "Veiled", good: true, blurb: "Harder to hit." },
  roused: { name: "Roused", good: true, blurb: "Its blows land harder." },
  hexed: { name: "Hexed", good: false, blurb: "Its blows do less." },
  sundered: { name: "Sundered", good: false, blurb: "Takes more from every blow." },
  foresight: { name: "Foresight", good: true, blurb: "Sees what foes mean to do, and is harder to hit." },
  seamed: { name: "Seams showing", good: false, blurb: "Its seams are seen: seam cuts do double and it can't heal." },
  silenced: { name: "Unmade", good: false, blurb: "Its spells and far arts won't come." },
  elsewhere: { name: "Elsewhere", good: true, blurb: "Not here this turn: nothing aimed at it can reach it." },
  counter: { name: "Countering", good: true, blurb: "Strikes back at whoever hits it." },
  regen: { name: "Mending", good: true, blurb: "Gets health back each turn." },
  keen: { name: "Can't miss", good: true, blurb: "Its moves can't miss." },
  turned: { name: "Turned", good: false, blurb: "Its next blow lands on itself." },
  doom: { name: "Doomed", good: false, blurb: "When this runs out, the blow lands." },
};

/** A status put on someone: id, turns, strength, chance it takes (1 if left out). */
export type Fx = [StatusId, number, number?, number?];

export type Special = "guard" | "focus" | "read" | "flee" | "subdue" | "stop" | "rewind" | "rewrite" | "final" | "lastpage" | "absorb" | "seam" | "release";

export interface Move {
  id: string;
  name: string;
  jp: string;
  school: School;
  /** 1 (anyone) to 6 (past the gods): how hard it is to learn. */
  tier: number;
  target: "foe" | "self" | "foes";
  /** Times an ordinary blow. 0 or left out: no damage. */
  power?: number;
  hits?: number;
  /** Added to the odds it lands. */
  acc?: number;
  sure?: boolean;
  /** Stamina it costs. */
  cost: number;
  /** Turns before it can be used again. */
  cd?: number;
  /** Once a fight. */
  once?: boolean;
  /** Winds up for a turn first: everyone sees it coming. */
  charge?: boolean;
  /** Goes before anything else this turn. */
  quick?: boolean;
  on?: Fx[];
  self?: Fx[];
  heal?: number;
  /** Share of the damage that heals you. */
  drain?: number;
  /** Through guards and wards. */
  pierce?: boolean;
  /** A ward that soaks this much. */
  ward?: number;
  /** Takes its buffs and ward off. */
  strip?: boolean;
  special?: Special;
  /** Years of life each use costs. */
  life?: number;
  /** Needs eyes that can see. */
  sight?: boolean;
  blurb: string;
}

const M = (m: Move) => m;

/** Everyone has these, and they don't take a slot. */
export const BASICS: Move[] = [
  M({ id: "strike", name: "Strike", jp: "打", school: "basic", tier: 1, target: "foe", power: 1, cost: 4, blurb: "A plain, honest blow." }),
  M({ id: "heavy", name: "Heavy blow", jp: "重撃", school: "basic", tier: 1, target: "foe", power: 2.2, cost: 10, cd: 2, charge: true, blurb: "Wind up for a turn, then hit with everything. They see it coming." }),
  M({ id: "guard", name: "Guard", jp: "守", school: "basic", tier: 1, target: "self", cost: 0, quick: true, special: "guard", blurb: "Take less than half from blows this turn, and get your breath back." }),
  M({ id: "focus", name: "Gather yourself", jp: "集", school: "basic", tier: 1, target: "self", cost: 0, cd: 2, special: "focus", blurb: "Stamina back, and your next blows land harder." }),
  M({ id: "read", name: "Read them", jp: "読", school: "basic", tier: 1, target: "foe", cost: 3, cd: 3, special: "read", blurb: "Watch for a turn: see what they mean to do, and your next blow on them can't miss." }),
  M({ id: "subdue", name: "Subdue", jp: "制", school: "basic", tier: 1, target: "foe", cost: 6, sure: true, special: "subdue", blurb: "Only when they're under 30% health: end it without killing. Missions that want someone alive need this." }),
  M({ id: "flee", name: "Break away", jp: "退", school: "basic", tier: 1, target: "self", cost: 0, special: "flee", blurb: "Try to get away. Harder from someone faster than you." }),
];

/** What foes do by kind (their tags), and what you can take from them. */
export const BEAST_MOVES: Move[] = [
  M({ id: "maul", name: "Maul", jp: "裂爪", school: "beast", tier: 1, target: "foe", power: 1.3, cost: 6, on: [["bleed", 3, 4, 0.5]], blurb: "Claws and teeth: it may leave them bleeding." }),
  M({ id: "venom-bite", name: "Venom bite", jp: "毒牙", school: "beast", tier: 2, target: "foe", power: 0.9, cost: 6, on: [["poison", 3, 5]], blurb: "Poison that keeps working, and stops them healing." }),
  M({ id: "knit-flesh", name: "Knit flesh", jp: "再生", school: "beast", tier: 2, target: "self", cost: 8, cd: 4, self: [["regen", 3, 8]], blurb: "Wounds close as you watch: health back each turn for three turns." }),
  M({ id: "hellfire", name: "Hellfire", jp: "獄炎", school: "beast", tier: 3, target: "foe", power: 1.4, cost: 9, cd: 1, on: [["burn", 2, 6]], blurb: "Fire from below that keeps burning." }),
  M({ id: "grave-wail", name: "Grave wail", jp: "哭", school: "beast", tier: 2, target: "foes", power: 0.6, cost: 8, cd: 3, on: [["stunned", 1, 0, 0.35]], blurb: "A cry from the dead that can freeze the living for a moment." }),
  M({ id: "spite-curse", name: "Spite curse", jp: "怨", school: "beast", tier: 2, target: "foe", cost: 7, cd: 3, on: [["hexed", 3, 0.25]], blurb: "Old spite on their arms: their blows do a quarter less." }),
  M({ id: "iron-hide", name: "Iron hide", jp: "鉄皮", school: "beast", tier: 2, target: "self", cost: 8, cd: 4, ward: 22, self: [["guard", 1]], blurb: "Skin like plate: a ward, and a guard this turn." }),
  M({ id: "mirage", name: "Mirage", jp: "幻", school: "beast", tier: 2, target: "self", cost: 7, cd: 4, self: [["veil", 3, 0.2]], blurb: "Three of you, and only one is real." }),
  M({ id: "gnash", name: "Gnashing bite", jp: "喰牙", school: "beast", tier: 2, target: "foe", power: 1.2, cost: 8, drain: 0.5, blurb: "Bite and swallow: half of it comes back as health." }),
  M({ id: "smite", name: "Smite", jp: "裁", school: "beast", tier: 4, target: "foe", power: 1.5, cost: 12, cd: 2, sure: true, blurb: "A blow from above that can't miss." }),
  M({ id: "soul-weight", name: "Soul weight", jp: "霊圧", school: "beast", tier: 2, target: "foe", power: 1, cost: 7, on: [["slowed", 2]], blurb: "The weight of a strong soul, pressing them slow." }),
  M({ id: "steel-flurry", name: "Steel flurry", jp: "連刃", school: "beast", tier: 2, target: "foe", power: 0.55, hits: 3, cost: 8, blurb: "Three quick cuts." }),
  M({ id: "gift-surge", name: "Gift surge", jp: "個性", school: "beast", tier: 2, target: "self", cost: 6, cd: 4, self: [["roused", 3, 0.3]], blurb: "Push your gift past its limit: blows land 30% harder for three turns." }),
  M({ id: "energy-blast", name: "Energy blast", jp: "気弾", school: "beast", tier: 1, target: "foe", power: 1.5, cost: 8, blurb: "A blast of raw power from the hands." }),
  M({ id: "spell-bolt", name: "Spell bolt", jp: "魔弾", school: "beast", tier: 1, target: "foe", power: 1.4, acc: 0.1, cost: 8, blurb: "A plain bolt of magic, aimed true." }),
  M({ id: "aura-strike", name: "Aura strike", jp: "纏撃", school: "beast", tier: 2, target: "foe", power: 1.3, pierce: true, cost: 8, blurb: "Aura gathered in the fist: through guards." }),
  M({ id: "thread-snare", name: "Thread snare", jp: "糸縛", school: "beast", tier: 2, target: "foe", power: 0.7, cost: 7, cd: 3, on: [["bound", 1, 0, 0.5]], blurb: "Threads of power that may hold them for a turn." }),
];

/** The far schools, and what gods do. Their masters are in the Far Reaches. */
export const FAR_MOVES: Move[] = [
  // Time
  M({ id: "held-second", name: "The Held Second", jp: "止", school: "time", tier: 5, target: "foes", cost: 20, cd: 7, special: "stop", life: 0.2, blurb: "Hold the second still for everyone but you: foes lose their next two turns and can't dodge." }),
  M({ id: "breath-back", name: "Breath Taken Back", jp: "戻", school: "time", tier: 4, target: "self", cost: 14, cd: 5, special: "rewind", blurb: "Turn your own body back one turn: what you lost last turn comes back, and what it put on you comes off." }),
  M({ id: "quickened-hour", name: "Quickened Hour", jp: "速", school: "time", tier: 3, target: "self", cost: 10, cd: 4, self: [["hasted", 3]], blurb: "Your hour runs faster than theirs: half again as quick for three turns." }),
  M({ id: "years-catch-up", name: "The Years Catch Up", jp: "老", school: "time", tier: 4, target: "foe", power: 0.8, cost: 12, cd: 4, on: [["slowed", 3], ["doom", 3, 26]], blurb: "Their years arrive all at once: slowed now, and in three turns the rest of the bill lands." }),
  M({ id: "foreseen-hour", name: "Foreseen Hour", jp: "予", school: "time", tier: 2, target: "self", cost: 6, cd: 4, quick: true, self: [["foresight", 3]], blurb: "See the next three turns a breath before they happen." }),
  // Space
  M({ id: "folded-step", name: "Folded Step", jp: "畳", school: "space", tier: 3, target: "self", cost: 8, cd: 3, quick: true, self: [["elsewhere", 1], ["keen", 2]], blurb: "Fold the room and step through it: nothing reaches you this turn, and your next moves can't miss." }),
  M({ id: "place-swap", name: "Place-Swap", jp: "替", school: "space", tier: 4, target: "foe", cost: 12, cd: 5, quick: true, sure: true, on: [["turned", 1]], blurb: "Swap where the blow is going: their next one lands on themselves." }),
  M({ id: "cut-across", name: "Cut Across Distance", jp: "断", school: "space", tier: 4, target: "foe", power: 1.6, sure: true, pierce: true, cost: 12, cd: 2, blurb: "A cut that doesn't cross the space between you. It's just there." }),
  M({ id: "rearranging-ward", name: "Ward of Rearranging", jp: "庭", school: "space", tier: 5, target: "foe", cost: 18, cd: 7, self: [["keen", 3]], on: [["sundered", 3, 0.25]], blurb: "Draw a room around you both where you decide where everything goes: your moves can't miss and they take a quarter more, for three turns." }),
  M({ id: "severing-room", name: "Severing the Room", jp: "裂", school: "space", tier: 6, target: "foe", power: 3.6, pierce: true, charge: true, cost: 24, cd: 6, blurb: "Wind up, then cut the room they're standing in in half." }),
  // Weight
  M({ id: "weightless-touch", name: "Weightless Touch", jp: "浮", school: "gravity", tier: 2, target: "foe", power: 0.6, cost: 8, cd: 3, on: [["weightless", 2]], blurb: "One touch and they weigh nothing: they can't dodge, and their blows do 40% less for two turns." }),
  M({ id: "heavy-hand", name: "Heavy Hand", jp: "圧", school: "gravity", tier: 3, target: "foe", power: 1.2, cost: 10, cd: 3, on: [["crushed", 3, 5]], blurb: "Press down with the weight of a hill: slower, easier to hit, and it hurts every turn." }),
  M({ id: "well-pull", name: "Pull of the Well", jp: "引", school: "gravity", tier: 4, target: "foes", power: 0.5, cost: 16, cd: 5, on: [["crushed", 2, 4], ["slowed", 2]], blurb: "Open a well of weight under every foe at once." }),
  M({ id: "falling-star", name: "Falling Star", jp: "墜", school: "gravity", tier: 6, target: "foes", power: 3.8, charge: true, cost: 26, cd: 6, blurb: "Pull something down out of the sky. It takes a turn to arrive; everyone sees it." }),
  // Erasing
  M({ id: "erasing-palm", name: "Erasing Palm", jp: "掌", school: "erasure", tier: 4, target: "foe", power: 1.4, pierce: true, strip: true, cost: 12, cd: 3, blurb: "Whatever the palm passes through is gone: their ward, their buffs, and some of them." }),
  M({ id: "erase-gap", name: "Erase the Gap", jp: "詰", school: "erasure", tier: 3, target: "foe", power: 1.1, sure: true, quick: true, cost: 8, cd: 2, self: [["keen", 1]], blurb: "Erase the space between you and hit first." }),
  M({ id: "erase-blow", name: "Erase the Blow", jp: "無", school: "erasure", tier: 4, target: "self", cost: 10, cd: 3, quick: true, self: [["guard", 1], ["counter", 1, 1.2]], blurb: "The blow coming at you is wiped out halfway, and you answer it." }),
  // The seams
  M({ id: "see-seams", name: "See the Seams", jp: "視", school: "seams", tier: 4, target: "foe", cost: 10, cd: 4, sight: true, self: [["foresight", 2]], on: [["seamed", 3]], blurb: "Look until you see the lines where they come apart. Seam cuts on them do double, and they can't heal. Needs eyes." }),
  M({ id: "seam-cut", name: "Seam Cut", jp: "斬", school: "seams", tier: 5, target: "foe", power: 1.8, pierce: true, cost: 14, cd: 2, sight: true, special: "seam", blurb: "Cut along a seam: nothing knits it back. On seams you've seen, double, and it ends anyone under 35%. Needs eyes." }),
  // The ending
  M({ id: "final-word", name: "The Final Word", jp: "終", school: "ending", tier: 6, target: "foe", power: 2.5, cost: 30, once: true, special: "final", life: 0.5, blurb: "Decide they're finished. If they're under 35% health or not much stronger than you, they are. Otherwise a heavy blow. Once a fight, and it costs half a year of your life." }),
  M({ id: "feel-malice", name: "Feel the Malice", jp: "察", school: "ending", tier: 3, target: "self", cost: 8, cd: 5, self: [["foresight", 3], ["counter", 2, 1]], blurb: "Feel the intent before the blow: see it coming, and answer it." }),
  // Unmaking
  M({ id: "unmaking-gaze", name: "Unmaking Gaze", jp: "睨", school: "unmaking", tier: 4, target: "foe", power: 0.8, strip: true, cost: 12, cd: 4, on: [["silenced", 3]], blurb: "Look at their magic until it comes undone: buffs and ward gone, no spells or far arts for three turns." }),
  M({ id: "ruin-blade", name: "Ruin Blade", jp: "滅刃", school: "unmaking", tier: 5, target: "foe", power: 2, pierce: true, strip: true, cost: 16, cd: 3, blurb: "A blade that unmakes what it cuts: through every guard, and it takes their buffs with it." }),
  M({ id: "ninefold-ruin", name: "Ninefold Ruin", jp: "九", school: "unmaking", tier: 6, target: "foe", power: 4.2, pierce: true, charge: true, cost: 30, cd: 7, on: [["silenced", 2]], blurb: "Nine circles of unmaking, one inside the other. It takes a turn to draw them." }),
  // The margin
  M({ id: "margin-note", name: "A Note in the Margin", jp: "註", school: "margin", tier: 5, target: "foe", cost: 14, cd: 4, quick: true, sure: true, special: "rewrite", blurb: "Write in the margin that their next move never happens. A wind-up comes to nothing too." }),
  M({ id: "page-rewritten", name: "The Page Rewritten", jp: "改", school: "margin", tier: 6, target: "self", cost: 20, cd: 6, special: "rewind", self: [["veil", 2, 0.2]], blurb: "Turn back the page you were hurt on: what you lost last turn is yours again, and the ink is harder to find." }),
  M({ id: "last-page", name: "The Last Page", jp: "頁", school: "margin", tier: 6, target: "foe", cost: 24, once: true, sure: true, special: "lastpage", life: 0.3, blurb: "Turn to the last page: if they're under 30%, the story ends there and you win. Once a fight." }),
  // The star
  M({ id: "star-furnace", name: "Star Furnace", jp: "炉", school: "star", tier: 4, target: "self", cost: 12, cd: 6, self: [["roused", 3, 0.6], ["burn", 3, 4]], blurb: "Light the furnace in your chest: blows 60% harder for three turns, and it burns you too." }),
  M({ id: "nova-fist", name: "Nova Fist", jp: "新", school: "star", tier: 5, target: "foe", power: 3.2, charge: true, cost: 22, cd: 5, on: [["burn", 3, 8]], blurb: "A fist with a star going out in it. It takes a turn to light." }),
  M({ id: "nebula-veil", name: "Nebula Veil", jp: "雲", school: "star", tier: 4, target: "self", cost: 14, cd: 5, self: [["veil", 3, 0.25], ["regen", 3, 6]], blurb: "Star-dust around you: harder to hit, and it mends you." }),
  M({ id: "dying-star", name: "Heart of a Dying Star", jp: "核", school: "star", tier: 5, target: "foe", power: 1.5, cost: 14, cd: 3, on: [["crushed", 2, 6]], blurb: "A blow with the weight of a star's last collapse in it." }),
  // The hunger
  M({ id: "taste-take", name: "Taste and Take", jp: "味", school: "hunger", tier: 3, target: "foe", power: 1, cost: 10, cd: 3, special: "absorb", blurb: "A bite that learns what they are. Win, and you can take one of their moves even without a skill for it." }),
  M({ id: "many-mouths", name: "Many Mouths", jp: "口", school: "hunger", tier: 4, target: "foe", power: 1.1, hits: 2, drain: 0.4, cost: 14, cd: 3, blurb: "Two bites at once, and both feed you." }),
  // The sealed self
  M({ id: "loosen-seal", name: "Loosen the Seal", jp: "解", school: "seal", tier: 6, target: "self", cost: 0, once: true, special: "release", life: 0.2, blurb: "Let out a little of what you keep sealed: blows 80% harder and half again as fast for the rest of the fight. Once a fight." }),
  M({ id: "one-finger", name: "One Finger", jp: "指", school: "seal", tier: 4, target: "self", cost: 6, cd: 3, quick: true, self: [["guard", 1], ["counter", 1, 0.6]], blurb: "Stop their blow with one finger and flick it back." }),
  // Divine (gods use these; slaying or humbling a god can teach you one)
  M({ id: "sacred-precinct", name: "Sacred Precinct", jp: "域", school: "divine", tier: 6, target: "foe", cost: 16, cd: 8, self: [["keen", 2]], on: [["hexed", 2, 0.15]], blurb: "The ground becomes the god's own precinct for two turns: their moves can't miss there, and yours do less." }),
  M({ id: "wrath-heaven", name: "Wrath of Heaven", jp: "天", school: "divine", tier: 6, target: "foes", power: 3, sure: true, charge: true, cost: 24, cd: 6, blurb: "The sky gathers for a turn, then falls on everyone in front of it." }),
  M({ id: "undying-body", name: "Undying Body", jp: "不", school: "divine", tier: 6, target: "self", cost: 14, once: true, ward: 35, self: [["regen", 4, 10]], blurb: "A god's body refuses to stay hurt: a ward, and health back each turn." }),
  // Since 0.28: each god's own signature, from their myth. Beat the god and you may take it.
  M({ id: "sig-zeus", name: "Thunderbolt from the Heights", jp: "雷霆", school: "divine", tier: 6, target: "foe", power: 2.6, cost: 20, cd: 4, on: [["stunned", 1]], blurb: "The thunderbolt itself, thrown from the heights: it leaves them stunned." }),
  M({ id: "sig-hades", name: "Helm of the Unseen", jp: "隠兜", school: "divine", tier: 6, target: "self", cost: 14, cd: 6, self: [["veil", 3], ["keen", 2]], blurb: "Put on the helm and vanish: hard to hit for three turns, and every blow from the dark lands true." }),
  M({ id: "sig-athena", name: "Strategist's Aegis", jp: "神盾", school: "divine", tier: 6, target: "self", cost: 14, cd: 6, ward: 40, self: [["foresight", 3]], blurb: "The shield and the plan: a ward, and you see their next three moves coming." }),
  M({ id: "sig-poseidon", name: "Earthshaker", jp: "震", school: "divine", tier: 6, target: "foes", power: 2.2, cost: 20, cd: 5, on: [["crushed", 2, 6]], blurb: "The ground heaves under everyone in front of you and comes down on them." }),
  M({ id: "sig-hermes", name: "Winged Step", jp: "翼", school: "divine", tier: 6, target: "foe", power: 0.8, hits: 3, quick: true, cost: 14, cd: 4, self: [["hasted", 3]], blurb: "Three blows before they see you move, and you stay that fast." }),
  M({ id: "sig-hephaestus", name: "Forge Fire", jp: "鍛火", school: "divine", tier: 6, target: "foe", power: 1.8, cost: 16, cd: 3, on: [["burn", 3, 10], ["sundered", 2]], blurb: "The heat of the god's own forge: it burns, and it softens armour like iron in the coals." }),
  M({ id: "sig-odin", name: "Rune of Binding", jp: "縛符", school: "divine", tier: 6, target: "foe", power: 0.6, cost: 18, cd: 6, on: [["bound", 2], ["silenced", 2]], blurb: "A rune cut into the air: bound for two turns, and no spells for two." }),
  M({ id: "sig-thor", name: "Hammer Throw", jp: "鎚", school: "divine", tier: 6, target: "foe", power: 3, charge: true, cost: 22, cd: 4, on: [["sundered", 2]], blurb: "Wind up, throw, and the hammer comes back: it breaks guards." }),
  M({ id: "sig-freyja", name: "Falcon Cloak Dive", jp: "隼", school: "divine", tier: 6, target: "foe", power: 2, quick: true, cost: 16, cd: 3, on: [["marked", 3]], blurb: "Down from the sky in a falcon's cloak, first, and they're marked for the rest." }),
  M({ id: "sig-tyr", name: "Oath-Bind", jp: "誓", school: "divine", tier: 6, target: "foe", power: 1, cost: 18, cd: 6, on: [["hexed", 3, 0.2], ["bound", 1]], blurb: "Hold them to an oath: held for a turn, and weaker for three." }),
  M({ id: "sig-hel", name: "Half-Dead Gaze", jp: "冥", school: "divine", tier: 6, target: "foe", power: 1, cost: 18, cd: 6, on: [["doom", 3, 30], ["poison", 3, 6]], blurb: "She looks at you with the dead half of her face. In three turns it arrives." }),
  M({ id: "sig-loki", name: "Shape-Changer's Trick", jp: "変", school: "divine", tier: 6, target: "foe", power: 0.8, cost: 14, cd: 5, on: [["turned", 1]], self: [["counter", 2]], blurb: "You weren't where they struck, and they strike the wrong thing next." }),
  M({ id: "sig-ra", name: "Sun Barque", jp: "陽", school: "divine", tier: 6, target: "foes", power: 2.4, charge: true, cost: 22, cd: 5, on: [["burn", 2, 8]], blurb: "The sun itself sails across the field: everyone in front of it burns." }),
  M({ id: "sig-osiris", name: "Green Rebirth", jp: "甦", school: "divine", tier: 6, target: "self", cost: 16, once: true, ward: 25, self: [["regen", 5, 14]], blurb: "Killed and brought back: a ward, and health back every turn for five." }),
  M({ id: "sig-anubis", name: "Weighing of the Heart", jp: "秤", school: "divine", tier: 6, target: "foe", power: 2.2, sure: true, cost: 18, cd: 4, on: [["seamed", 2]], blurb: "Your heart on the scale against a feather: it can't miss, and it finds where you'll break." }),
  M({ id: "sig-isis", name: "Words of Power", jp: "言霊", school: "divine", tier: 6, target: "foe", power: 1.2, cost: 16, cd: 5, on: [["silenced", 3]], self: [["regen", 3, 8]], blurb: "Spoken words that are magic: they can't cast for three turns, and she heals." }),
  M({ id: "sig-thoth", name: "Moon Reckoning", jp: "月", school: "divine", tier: 6, target: "foe", power: 1.2, cost: 14, cd: 5, on: [["slowed", 3]], self: [["foresight", 2]], blurb: "He has counted every move you'll make: you're slowed, and he sees you coming." }),
  M({ id: "sig-set", name: "Red Storm", jp: "嵐", school: "divine", tier: 6, target: "foes", power: 2, cost: 20, cd: 4, on: [["slowed", 2], ["bleed", 3, 6, 0.6]], blurb: "A storm of red sand that cuts: slowed, and bleeding." }),
];

/** A god's signature move, if it has one. */
export const signatureOf = (godId: string) => (moveDef(`sig-${godId}`) ? `sig-${godId}` : undefined);

export const MOVES: Move[] = [...BASICS, ...BEAST_MOVES, ...FAR_MOVES, ...V30_MOVES, ...ELEMENT_MOVES, ...TOME_MOVES];
const BY_ID = new Map(MOVES.map((m) => [m.id, m]));

/** Moves a foe of this kind uses (by its tags). */
export const TAG_MOVES: Record<string, string[]> = {
  beast: ["maul"],
  poison: ["venom-bite"],
  regen: ["knit-flesh"],
  demon: ["hellfire"],
  spirit: ["grave-wail"],
  curse: ["spite-curse"],
  armored: ["iron-hide"],
  illusion: ["mirage"],
  flesh: ["gnash"],
  divine: ["smite", "sacred-precinct"],
  soul: ["soul-weight"],
  steel: ["steel-flurry"],
  gift: ["gift-surge"],
  ki: ["energy-blast"],
  energy: ["energy-blast"],
  magic: ["spell-bolt"],
  aura: ["aura-strike"],
  vein: ["thread-snare"],
};

/** Skills that bring a far move with them. */
export const SKILL_MOVES: Record<string, string[]> = {
  "stilled-moment": ["held-second"],
  "time-reader": ["foreseen-hour"],
  "star-furnace": ["star-furnace"],
  devourer: ["taste-take"],
  "abyssal-maw": ["many-mouths"],
  "void-step": ["folded-step"],
  "life-siphon": ["gnash"],
};

// ------------------------------------------------------------------ techniques and spells as moves

/** A technique you know, as a move: its power and effect make it. */
export function techMove(t: TechDef, mastery: number): Move {
  const p = t.power;
  const m: Move = {
    id: `tech:${t.id}`,
    name: t.name,
    jp: "術",
    school: "art",
    tier: t.kind === "ultimate" ? 5 : t.kind === "advanced" || t.kind === "origin" ? 3 : 2,
    target: "foe",
    power: Math.round((0.9 + p / 40) * (0.7 + (0.3 * mastery) / 100) * 100) / 100,
    cost: Math.round(4 + p / 5),
    cd: p >= 45 ? 3 : p >= 25 ? 2 : p >= 14 ? 1 : 0,
    blurb: t.blurb,
  };
  if (t.kind === "ultimate") m.charge = true;
  switch (t.effect) {
    case "dodge":
      m.self = [["veil", 2, 0.15]];
      break;
    case "guard":
      m.ward = Math.round(8 + p / 2);
      m.power = Math.round((m.power ?? 1) * 0.6 * 100) / 100;
      break;
    case "heal":
      m.heal = Math.round(8 + p / 2);
      m.power = 0;
      m.target = "self";
      break;
    case "crit":
      m.acc = 0.05;
      m.on = [["marked", 1]];
      break;
    case "pierce":
      m.pierce = true;
      break;
    case "domain":
      m.self = [["keen", 3]];
      m.on = [["sundered", 3, 0.2]];
      break;
    case "stun":
      m.on = [["stunned", 1, 0, 0.4]];
      break;
    case "fly":
      m.self = [["elsewhere", 1]];
      m.quick = true;
      break;
    case "sense":
      m.self = [["foresight", 2]];
      m.on = [["marked", 1]];
      break;
    case "burst":
      m.power = Math.round((m.power ?? 1) * 1.4 * 100) / 100;
      m.self = [["roused", 2, 0.2]];
      break;
  }
  m.blurb = `${t.blurb} ${moveLine(m)}`;
  return m;
}

/** A spell as a move, at the strength of its grimoire. */
export function spellMove(x: Spell, strength: number): Move {
  const m: Move = { id: `spell:${x.id}`, name: x.name, jp: "呪", school: "spell", tier: 4, target: "foe", cost: x.cost, cd: x.cd >= 99 ? 0 : x.cd, blurb: x.blurb };
  if (x.cd >= 99) m.once = true;
  if (x.sure) m.sure = true;
  const v = x.power * strength;
  switch (x.kind) {
    case "strike":
      m.power = Math.round(v * 100) / 100;
      break;
    case "drain":
      m.power = Math.round(v * 100) / 100;
      m.drain = 0.5;
      break;
    case "bind":
      m.on = [["bound", Math.round(x.power)]];
      break;
    case "hex":
      m.on = [["hexed", 4, Math.round(Math.min(0.6, v) * 100) / 100]];
      break;
    case "veil":
      m.target = "self";
      m.self = [["veil", 4, Math.round(v * 100) / 100]];
      break;
    case "ward":
      m.target = "self";
      m.ward = Math.round(v);
      break;
    case "mend":
      m.target = "self";
      m.heal = Math.round(v);
      break;
    case "rouse":
      m.target = "self";
      m.self = [["roused", 4, Math.round(v * 100) / 100]];
      break;
  }
  m.blurb = `${x.blurb} ${moveLine(m)}`;
  return m;
}

/** Any move by id: basics, far moves, techniques ("tech:id") and spells ("spell:id"). */
export function moveDef(id: string, l?: Life, w?: World): Move | undefined {
  const m = BY_ID.get(id);
  if (m) return m;
  if (id.startsWith("tech:") && w) {
    const t = techDef(w, id.slice(5));
    return t ? techMove(t, l?.techs.find((x) => x.id === t.id)?.mastery ?? 50) : undefined;
  }
  if (id.startsWith("spell:")) {
    const x = l ? spellsKnown(l).find((s) => s.id === id.slice(6)) : undefined;
    if (x && l) return spellMove(x, spellPower(l, x));
    // A foe's spell, at an ordinary strength.
    return spellAny(id.slice(6));
  }
  return undefined;
}

/** A spell move for a foe (no grimoire of yours behind it): at an ordinary strength. */
export function spellAny(id: string): Move | undefined {
  const x = spellDef(id);
  return x ? spellMove(x, 1) : undefined;
}

/** "2.2× a blow, can't miss, 10 stamina, every 2 turns". */
export function moveLine(m: Move): string {
  const bits: string[] = [];
  if (m.power) bits.push(`${m.power}× a blow${m.hits && m.hits > 1 ? `, ${m.hits} times` : ""}${m.target === "foes" ? " to every foe" : ""}`);
  if (m.sure) bits.push("can't miss");
  if (m.pierce) bits.push("through guards");
  if (m.heal) bits.push(`+${m.heal} health`);
  if (m.drain) bits.push(`heals ${Math.round(m.drain * 100)}% of it`);
  if (m.ward) bits.push(`ward ${m.ward}`);
  for (const [id, t, v, ch] of m.on ?? []) bits.push(`${STATUS[id].name.toLowerCase()} ${t} turn${t === 1 ? "" : "s"}${v && v < 1 ? ` (${Math.round(v * 100)}%)` : v ? ` (${v})` : ""}${ch && ch < 1 ? ` ${Math.round(ch * 100)}% chance` : ""}`);
  for (const [id, t, v] of m.self ?? []) bits.push(`you: ${STATUS[id].name.toLowerCase()} ${t >= 99 ? "the whole fight" : `${t} turn${t === 1 ? "" : "s"}`}${v && v < 1 ? ` (${Math.round(v * 100)}%)` : v ? ` (${v})` : ""}`);
  if (m.charge) bits.push("winds up a turn");
  if (m.quick) bits.push("goes first");
  bits.push(m.cost ? `${m.cost} stamina` : "no stamina");
  if (m.once) bits.push("once a fight");
  else if (m.cd) bits.push(`then ${m.cd} turn${m.cd === 1 ? "" : "s"} to ready`);
  if (m.life) bits.push(`costs ${m.life} years of life`);
  const s = bits.join(", ");
  return s.charAt(0).toUpperCase() + s.slice(1) + ".";
}

// ------------------------------------------------------------------ what you know and carry

/** Move mastery: uses needed to reach each level (level 10 awakens). */
export const MOVE_LEVELS = [0, 3, 8, 15, 25, 40, 60, 85, 115, 150];
export const moveLevel = (xp: number) => {
  let lv = 1;
  for (let i = 0; i < MOVE_LEVELS.length; i++) if (xp >= MOVE_LEVELS[i]) lv = i + 1;
  return lv;
};
/** How much harder a move lands at a level: ×1 at 1, ×1.63 at 9, ×1.87 awakened. */
export const levelMult = (lv: number) => (lv >= 10 ? 1.87 : 1 + 0.07 * (lv - 1) + (lv >= 9 ? 0.07 : 0));

export const moveXp = (l: Life, id: string) => l.moves?.xp[id] ?? 0;
export const moveLv = (l: Life, id: string) => moveLevel(moveXp(l, id));
export const awakened = (l: Life) => Object.values(l.moves?.xp ?? {}).filter((x) => x >= MOVE_LEVELS[9]).length;

/** Move slots: 4, one more at fight sense 30, 60 and 90, and one for two awakened moves. Basics don't take one. */
export function slotsOf(l: Life): number {
  const iq = l.skills.fightiq;
  return Math.min(8, 4 + (iq >= 30 ? 1 : 0) + (iq >= 60 ? 1 : 0) + (iq >= 90 ? 1 : 0) + (awakened(l) >= 2 ? 1 : 0));
}

/** Eyes that can see (seam moves need them). */
export const canSee = (l: Life) => !l.wounds.some((x) => x.part === "eyes" && x.kind === "lost");

/** Every move this life knows, besides the basics: techniques, spells, skills' moves and learned ones. */
export function knownMoves(l: Life, w: World): Move[] {
  const out: Move[] = [];
  const seen = new Set<string>();
  const add = (m: Move | undefined) => {
    if (m && !seen.has(m.id) && !BASICS.includes(m)) {
      seen.add(m.id);
      out.push(m);
    }
  };
  for (const t of l.techs) {
    if (t.mastery < 10) continue;
    const d = techDef(w, t.id);
    if (d && d.power > 0) add(techMove(d, t.mastery));
  }
  for (const x of spellsKnown(l)) add(spellMove(x, spellPower(l, x)));
  for (const a of l.abilities) for (const id of SKILL_MOVES[a.id] ?? []) add(BY_ID.get(id));
  // Since 0.30 every people's gift brings its own move.
  for (const a of l.abilities) if (PEOPLE_MOVE_OF[a.id]) add(BY_ID.get(PEOPLE_MOVE_OF[a.id]));
  for (const id of l.moves?.learned ?? []) add(BY_ID.get(id));
  // Since 0.36 an open element knows a spell at every grade it has reached (elemspells.ts).
  for (const id of elementSpellsKnown(l)) add(BY_ID.get(id));
  return out;
}

/** The element spells this life knows: every open element's, up to the grade it has reached. */
export function elementSpellsKnown(l: Pick<Life, "elem" | "elemOpen">): string[] {
  const out: string[] = [];
  for (const e of ELEMENTS) {
    if (!isOpen(l, e.id)) continue;
    const g = GRADES.indexOf(gradeOf(l.elem?.[e.id] ?? 0));
    for (const m of spellsAt(e.id, g)) out.push(m.id);
  }
  return out;
}

/** The moves you carry into a fight: the ones you equipped that you still know, filled up with your best if you never chose. */
export function loadout(l: Life, w: World): Move[] {
  const known = knownMoves(l, w);
  const slots = slotsOf(l);
  const chosen = (l.moves?.eq ?? []).map((id) => known.find((m) => m.id === id)).filter((m): m is Move => !!m);
  if (l.moves?.picked) return chosen.slice(0, slots);
  const rest = known.filter((m) => !chosen.includes(m)).sort((a, b) => moveScore(b) - moveScore(a));
  // Since 0.36: until you choose, element spells take at most half the slots, so your world's own arts come along.
  const out = [...chosen];
  let spells = out.filter((m) => m.school === "element").length;
  const cap = autoSpellCap(slots);
  const held: Move[] = [];
  for (const m of rest) {
    if (out.length >= slots) break;
    if (m.school === "element" && spells >= cap) held.push(m);
    else {
      out.push(m);
      if (m.school === "element") spells++;
    }
  }
  // Nothing else to carry: the spells held back fill what's left.
  return [...out, ...held].slice(0, slots);
}

/** Since 0.36: how many slots element spells may take while the game fills them for you. */
export const autoSpellCap = (slots: number) => Math.max(1, Math.floor(slots / 2));

/** A rough worth, for filling slots and for foes picking theirs. */
export function moveScore(m: Move): number {
  return (m.power ?? 0) * (m.hits ?? 1) * (m.target === "foes" ? 1.3 : 1) + (m.special ? 1.4 : 0) + (m.on?.length ?? 0) * 0.6 + (m.self?.length ?? 0) * 0.5 + (m.heal ? 1 : 0) + (m.ward ? 0.8 : 0) + m.tier * 0.15;
}

/** Learns a move for good (from a master, a scroll or a foe). Returns false if it was known already. */
export function learnMove(l: Life, id: string): boolean {
  if (!BY_ID.has(id)) return false;
  l.moves ??= { eq: [], learned: [], xp: {} };
  if (l.moves.learned.includes(id)) return false;
  l.moves.learned.push(id);
  // A free slot takes it at once.
  if (l.moves.picked && l.moves.eq.length < slotsOf(l)) l.moves.eq.push(id);
  return true;
}

/** The moves to carry, chosen by you (the Fight tab's loadout). Unknown ones and extras past your slots are dropped. */
export function equipMoves(l: Life, w: World, ids: string[]): Life {
  const known = new Set(knownMoves(l, w).map((m) => m.id));
  const eq = [...new Set(ids)].filter((id) => known.has(id)).slice(0, slotsOf(l));
  return { ...l, moves: { eq, learned: l.moves?.learned ?? [], xp: l.moves?.xp ?? {}, picked: true, ...(l.moves?.sets ? { sets: l.moves.sets } : {}) } };
}

/** How many movesets you can keep (since 0.29). */
export const SETS = 3;

/** Swaps one carried move for another you know: the new one takes the old one's slot (since 0.29). */
export function swapMove(l: Life, w: World, out: string, inn: string): Life {
  const ids = loadout(l, w).map((m) => m.id);
  const at = ids.indexOf(out);
  if (at < 0 || ids.includes(inn)) return l;
  ids[at] = inn;
  return equipMoves(l, w, ids);
}

/** Keeps what you carry now as moveset `i` (0 to 2), with a name. */
export function saveSet(l: Life, w: World, i: number, name?: string): Life {
  if (i < 0 || i >= SETS) return l;
  const sets = [...(l.moves?.sets ?? [])];
  while (sets.length < SETS) sets.push({ name: "", ids: [] });
  sets[i] = { name: (name ?? sets[i].name ?? "").slice(0, 24) || `Set ${i + 1}`, ids: loadout(l, w).map((m) => m.id) };
  return { ...l, moves: { eq: l.moves?.eq ?? [], learned: l.moves?.learned ?? [], xp: l.moves?.xp ?? {}, picked: l.moves?.picked, sets } };
}

/** Carries moveset `i`. Before a fight's first turn it also changes the moves you fight with. */
export function carrySet(l: Life, w: World, i: number): Life {
  const set = l.moves?.sets?.[i];
  if (!set?.ids.length) return l;
  const next = equipMoves(l, w, set.ids);
  const b = next.battle;
  if (b && b.turn === 0 && !b.over) {
    const ids = loadout(next, w).map((m) => m.id);
    const f = b.f.map((x, k) => (k === 0 ? { ...x, moves: ids } : x));
    return { ...next, battle: { ...b, f, log: [...b.log, { t: 0, text: `You switch to ${set.name}: ${ids.map((id) => moveDef(id)?.name ?? id).join(", ")}.` }] } };
  }
  return next;
}

/** Back to letting the game fill your slots with your best moves. */
export function autoMoves(l: Life): Life {
  return { ...l, moves: { eq: [], learned: l.moves?.learned ?? [], xp: l.moves?.xp ?? {}, picked: false, ...(l.moves?.sets ? { sets: l.moves.sets } : {}) } };
}
