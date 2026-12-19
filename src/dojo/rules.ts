// The Dojo's rules, copied from `crates/kakusei-core/src/dojo.rs` for the
// browser preview (the desktop app uses the Rust ones). Keep the two the same.
import type { DojoGameId, DojoLevel, DojoSkill } from "../types";
import { GAMES } from "./games";

export const XP_MIN = 5;
export const XP_MAX = 150;
export const DAILY_BONUS = 50;
const LEVEL_MAX = 99;

export const LIMITS: Record<DojoGameId, { min: number; max: number; lower: boolean }> = {
  "typing-passage": { min: 0, max: 300, lower: false },
  "typing-sprint": { min: 0, max: 300, lower: false },
  "typing-falling": { min: 0, max: 2000, lower: false },
  "memory-grid": { min: 0, max: 64, lower: false },
  "focus-table": { min: 3, max: 3600, lower: true },
  "control-colors": { min: -200, max: 200, lower: false },
  "speed-draw": { min: 80, max: 5000, lower: true },
  "logic-math": { min: 0, max: 300, lower: false },
  "awareness-tactics": { min: 0, max: 10, lower: false },
};

export function xpFor(game: DojoGameId, score: number, accuracy?: number | null): number {
  const acc = Math.min(100, Math.max(0, accuracy ?? 100)) / 100;
  const raw: Record<DojoGameId, number> = {
    "typing-passage": Math.min(score, 200) * acc,
    "typing-sprint": Math.min(score, 200) * acc,
    "typing-falling": score * 3,
    "memory-grid": score * 12,
    "focus-table": 130 - score * 2,
    "control-colors": score * 4,
    "speed-draw": (600 - score) / 3,
    "logic-math": score * 5,
    "awareness-tactics": score * 10,
  };
  return Math.min(XP_MAX, Math.max(XP_MIN, Math.max(0, Math.round(raw[game]))));
}

export function levelOf(xp: number, step: number, grow: number): DojoLevel {
  let level = 1;
  let left = xp;
  for (;;) {
    const need = step + grow * (level - 1);
    if (level >= LEVEL_MAX) return { level, into: need, need };
    if (left < need) return { level, into: left, need };
    left -= need;
    level += 1;
  }
}
export const skillLevel = (xp: number) => levelOf(xp, 100, 40);
export const userLevel = (xp: number) => levelOf(xp, 400, 150);

const TITLES: [number, string][] = [
  [1, "Beginner"],
  [4, "Student"],
  [8, "Apprentice"],
  [13, "Adept"],
  [20, "Expert"],
  [30, "Master"],
  [45, "Grandmaster"],
  [70, "Sage"],
];
export const titleFor = (level: number) => [...TITLES].reverse().find(([from]) => level >= from)?.[1] ?? "Beginner";

/** Days since 1970-01-01 for `YYYY-MM-DD`. */
export function dayNumber(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** The day's three games: one typing game and two others, as the Rust core picks them. */
export function daily(day: string): DojoGameId[] {
  let h = 0xcbf29ce484222325n;
  for (const b of new TextEncoder().encode(day)) {
    h ^= BigInt(b);
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  const typing = GAMES.slice(0, 3).map((g) => g.id);
  const others = GAMES.slice(3).map((g) => g.id);
  const n = BigInt(others.length);
  const a = Number(h % n);
  const b = (a + 1 + Number((h >> 16n) % (n - 1n))) % others.length;
  return [typing[Number((h >> 32n) % 3n)], others[a], others[b]];
}

export function streak(days: string[], today: string): number {
  const t = dayNumber(today);
  const nums = [...new Set(days.map(dayNumber).filter((n) => n <= t))].sort((a, b) => a - b);
  if (!nums.length || nums[nums.length - 1] < t - 1) return 0;
  let run = 1;
  for (let i = nums.length - 1; i > 0 && nums[i] - nums[i - 1] === 1; i--) run++;
  return run;
}

export const skillOf = (game: DojoGameId): DojoSkill => GAMES.find((g) => g.id === game)!.skill;

/** Text made easy to type, like the Rust core's `typeable`. */
export function typeable(s: string): string {
  const t = s
    .replace(/[\u2018\u2019\u201A\u201B\u2032`]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u00A0\u2007\u202F\t]/g, " ")
    .replace(/\r/g, "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F\u200B-\u200D\uFEFF]/g, "");
  return t
    .split("\n")
    .map((l) => l.split(" ").filter(Boolean).join(" "))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
