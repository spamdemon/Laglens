// The Dojo's games and skills as the page shows them. The rules (XP, levels,
// the day's training) live in the Rust core, `crates/kakusei-core/src/dojo.rs`;
// `rules.ts` copies them for the browser preview only.
import type { DojoGameId, DojoSkill } from "../types";

export const SKILLS: { id: DojoSkill; name: string; short: string; blurb: string }[] = [
  { id: "typing", name: "Typing", short: "TYP", blurb: "Fast, clean hands on the keys." },
  { id: "memory", name: "Memory", short: "MEM", blurb: "Holding what you saw a moment ago." },
  { id: "focus", name: "Focus", short: "FOC", blurb: "Seeing what you look for, fast." },
  { id: "control", name: "Control", short: "CTL", blurb: "Stopping the first impulse." },
  { id: "speed", name: "Speed", short: "SPD", blurb: "Reacting the instant it happens." },
  { id: "logic", name: "Logic", short: "LOG", blurb: "Working things out under time." },
  { id: "awareness", name: "Awareness", short: "AWR", blurb: "Spotting pressure before it works." },
];

export interface GameInfo {
  id: DojoGameId;
  skill: DojoSkill;
  name: string;
  blurb: string;
  /** How a score reads, e.g. "42 wpm" or "1.9 s". */
  unit: (score: number) => string;
}

const n0 = (n: number) => Math.round(n).toString();

export const GAMES: GameInfo[] = [
  { id: "typing-passage", skill: "typing", name: "Passage", blurb: "Type one teaching, word for word.", unit: (s) => `${n0(s)} wpm` },
  { id: "typing-sprint", skill: "typing", name: "60-second sprint", blurb: "As many words as you can in a minute.", unit: (s) => `${n0(s)} wpm` },
  { id: "typing-falling", skill: "typing", name: "Falling words", blurb: "Type each word before it lands.", unit: (s) => `${n0(s)} words` },
  {
    id: "memory-grid",
    skill: "memory",
    name: "Pattern memory",
    blurb: "Squares light up for a moment. Pick the same ones. One more each round.",
    unit: (s) => `${n0(s)} squares`,
  },
  {
    id: "focus-table",
    skill: "focus",
    name: "Number hunt",
    blurb: "Find 1 to 25 in a scrambled table, in order, as fast as you can. Keep your eyes near the middle.",
    unit: (s) => `${s.toFixed(1)} s`,
  },
  {
    id: "control-colors",
    skill: "control",
    name: "Colour clash",
    blurb: "Name the colour of the ink, not the word. 30 seconds.",
    unit: (s) => `${n0(s)} points`,
  },
  {
    id: "speed-draw",
    skill: "speed",
    name: "Quick draw",
    blurb: "Wait for the signal, then strike. Too soon doesn't count. Five rounds.",
    unit: (s) => `${n0(s)} ms`,
  },
  {
    id: "logic-math",
    skill: "logic",
    name: "Quick maths",
    blurb: "Sums and number patterns for 60 seconds. They get harder as you go.",
    unit: (s) => `${n0(s)} right`,
  },
  {
    id: "awareness-tactics",
    skill: "awareness",
    name: "Spot the tactic",
    blurb: "Name the pressure tactic in each scene, then see a calm way to answer it. Ten scenes.",
    unit: (s) => `${n0(s)} / 10`,
  },
];

export const gameInfo = (id: DojoGameId): GameInfo => GAMES.find((g) => g.id === id)!;
export const skillInfo = (id: DojoSkill) => SKILLS.find((s) => s.id === id)!;
