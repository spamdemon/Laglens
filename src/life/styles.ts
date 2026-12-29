// Kakusei Life: playstyles (since 0.36). The great fighters, the Legends of the Far Reaches and every world's three
// champions, each fight one way, and you can read it before you go in: how they open, what they finish with, what
// they lean on, and how to answer them. A style shifts the battle AI's choices (battle.ts pick()), and a little of
// the fighter's body (blows, guard, dodge, crits); it's a habit, not a cheat, so a fight against one is a puzzle
// you can learn. Every name here is Kakusei's own.

export type StyleId = "onslaught" | "counter" | "fortress" | "trickster" | "executioner" | "storm" | "hunter" | "sovereign";

export interface Style {
  id: StyleId;
  name: string;
  jp: string;
  /** How they fight, in a line. */
  how: string;
  /** How to answer it. */
  answer: string;
  /** How much more (or less) they reach for each kind of move. */
  bias: { heavy?: number; guard?: number; dot?: number; aoe?: number; debuff?: number; buff?: number; heal?: number; quick?: number; sure?: number };
  /** Their body, a little: blows, harm taken, dodge, crits. */
  body: { dealt?: number; taken?: number; dodge?: number; crit?: number };
  /** Below this much health they change: harder blows (onslaught), or a wall (fortress). */
  low?: { at: number; dealt?: number; taken?: number; note: string };
}

export const STYLES: Record<StyleId, Style> = {
  onslaught: {
    id: "onslaught",
    name: "Onslaught",
    jp: "猛攻",
    how: "Comes straight at you and never stops: heavy blows, every turn, and harder the more they're hurt.",
    answer: "Guard their wind-ups and let them spend themselves; a ward eats a lot of it.",
    bias: { heavy: 1.5, guard: 0.3, buff: 0.8 },
    body: { dealt: 1.08, taken: 1.05 },
    low: { at: 35, dealt: 1.15, note: "hurt, they only come harder" },
  },
  counter: {
    id: "counter",
    name: "Counter",
    jp: "返し",
    how: "Waits for you to commit, then punishes it: guards, counters and quick replies.",
    answer: "Don't wind up into them. Read them, mark them, and use moves that can't miss or go through a guard.",
    bias: { guard: 1.6, heavy: 0.6, quick: 1.4 },
    body: { dodge: 0.05, crit: 0.04 },
  },
  fortress: {
    id: "fortress",
    name: "Fortress",
    jp: "城",
    how: "A wall: wards, guards and mending, and slow, crushing blows when you've tired.",
    answer: "Strip their wards, pierce their guard, and keep up with poison or fire: it gets through walls.",
    bias: { guard: 1.4, heal: 1.4, heavy: 1.1, buff: 1.2 },
    body: { taken: 0.9, dealt: 0.95 },
    low: { at: 30, taken: 0.85, note: "they dig in deeper" },
  },
  trickster: {
    id: "trickster",
    name: "Trickster",
    jp: "幻",
    how: "Never where you aim: veils, binds, hexes and sudden strikes from an odd angle.",
    answer: "Foresight and sure strikes; break their tricks by stripping them, then hit hard.",
    bias: { debuff: 1.6, buff: 1.3, heavy: 0.7 },
    body: { dodge: 0.08 },
  },
  executioner: {
    id: "executioner",
    name: "Executioner",
    jp: "斬",
    how: "Patient, then sudden: wears you down and saves the biggest blow for when you're low.",
    answer: "Keep your health high: mend early, ward when you're low, and don't let them finish you.",
    bias: { heavy: 1.2, debuff: 1.2 },
    body: { crit: 0.06 },
  },
  storm: {
    id: "storm",
    name: "Storm",
    jp: "嵐",
    how: "Hits everything at once, many times over: sweeps, flurries and burning ground.",
    answer: "Fight them alone if you can, ward up, and end it before the fires add up.",
    bias: { aoe: 1.6, dot: 1.4, guard: 0.6 },
    body: { dealt: 1.04 },
  },
  hunter: {
    id: "hunter",
    name: "Hunter",
    jp: "狩",
    how: "Marks you, bleeds you, slows you and never lets go: the longer it goes, the worse it is.",
    answer: "Clear what they put on you (a ward, mending, stripping), and press: a hunter is weakest up close and early.",
    bias: { dot: 1.6, debuff: 1.3, quick: 1.2 },
    body: { crit: 0.03, dodge: 0.03 },
  },
  sovereign: {
    id: "sovereign",
    name: "Sovereign",
    jp: "王",
    how: "Above it all: buffs itself first, then fights with everything it has, calmly, and rises when it falls.",
    answer: "Hit before it's ready, silence it if you can, and save your best for its last rising.",
    bias: { buff: 1.6, sure: 1.3, heavy: 1.1 },
    body: { dealt: 1.05, taken: 0.95 },
  },
};

export const styleOf = (id?: string) => (id && id in STYLES ? STYLES[id as StyleId] : undefined);
