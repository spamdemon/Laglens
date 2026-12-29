// Kakusei Life: birth codes (縁, "a bond of fate", since 0.35.2). A short code
// that shares the world a life was born into: the world, the year and that
// world's what-if history, and any challenges taken on. A friend who enters it is
// born into the same version of the same world, with their own spin, their own
// dice and their own legacy. A code never carries a spin, a gift or a pick, so it
// can't hand anyone a birth they couldn't roll (choosing those is admin mode's
// alone). Nothing goes online: you copy the code and send it however you like.
import type { Life, WorldId } from "./core.ts";
import { CHALLENGES, cleanChallenges, type ChallengeId } from "./challenges.ts";
import { TURNING_POINTS } from "./whatif.ts";
import { WORLDS } from "./worlds/index.ts";

export interface BirthCode {
  world: WorldId;
  year: number;
  /** The what-if twists, as "world/twist" ids. Empty: the history everyone knows. */
  branch: string[];
  vows: ChallengeId[];
}

const B36 = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Two letters that catch a mistyped code. */
function check(body: string): string {
  let h = 7;
  for (const ch of body) h = (h * 31 + ch.charCodeAt(0)) % 1296;
  return B36[Math.floor(h / 36)] + B36[h % 36];
}

/** Turning point and twist, as two characters. */
function twistToken(world: WorldId, id: string): string | undefined {
  const tps = TURNING_POINTS[world];
  for (let i = 0; i < tps.length; i++) {
    const j = tps[i].twists.findIndex((t) => `${world}/${t.id}` === id);
    if (j >= 0 && i < 36) return B36[i] + B36[j];
  }
  return undefined;
}

/** The code for a life's world, year, history and vows. */
export function codeOf(b: BirthCode): string {
  const tw = b.branch.map((id) => twistToken(b.world, id)).filter(Boolean).join("") || "0";
  const vw = cleanChallenges(b.vows).map((id) => B36[CHALLENGES.findIndex((x) => x.id === id)]).join("") || "0";
  const body = `${b.world}-${b.year}-${tw}-${vw}`;
  return `${body}-${check(body)}`;
}

/** The code a life can be shared by. */
export const lifeCode = (l: Life): string => codeOf({ world: l.world, year: l.birthYear, branch: l.branch ?? [], vows: cleanChallenges(l.challenges) });

/**
 * Reads a code back. `open` is the worlds this player has opened: a code for a world they haven't reached yet
 * says so instead of skipping ahead. Anything wrong comes back as a sentence to show.
 */
export function readCode(raw: string, open: readonly WorldId[]): BirthCode | string {
  const code = raw.trim().toLowerCase().replace(/\s+/g, "");
  const parts = code.split("-");
  if (parts.length !== 5) return "That doesn't look like a birth code. It has five parts, like tenka-975-0-0-ab.";
  const [w, y, tw, vw, ck] = parts;
  if (check(parts.slice(0, 4).join("-")) !== ck) return "That code has a typo in it: the last two letters don't match the rest.";
  const world = WORLDS.find((x) => x.id === w)?.id;
  if (!world) return `There's no world called “${w.slice(0, 20)}”.`;
  if (!open.includes(world)) return `That code is for ${WORLDS.find((x) => x.id === world)!.name}, which you haven't opened yet.`;
  if (!/^\d{1,4}$/.test(y) || Number(y) > 1000) return "The year in that code isn't one any world has.";
  const year = Number(y);
  const branch: string[] = [];
  if (tw !== "0") {
    if (tw.length % 2 || tw.length > 4) return "The history in that code doesn't read right.";
    for (let i = 0; i < tw.length; i += 2) {
      const tp = TURNING_POINTS[world][B36.indexOf(tw[i])];
      const t = tp?.twists[B36.indexOf(tw[i + 1])];
      // A twist can only come from a turning point the world had reached by that year.
      if (!tp || !t || tp.year > year) return "The history in that code doesn't belong to that world and year.";
      const id = `${world}/${t.id}`;
      if (branch.includes(id) || branch.some((b) => TURNING_POINTS[world].find((p) => p.twists.some((x) => `${world}/${x.id}` === b)) === tp)) {
        return "The history in that code doesn't read right.";
      }
      branch.push(id);
    }
  }
  const vows: ChallengeId[] = [];
  if (vw !== "0") {
    for (const ch of vw) {
      const v = CHALLENGES[B36.indexOf(ch)];
      if (!v) return "The challenges in that code aren't ones Kakusei has.";
      if (!vows.includes(v.id)) vows.push(v.id);
    }
  }
  return { world, year, branch, vows: cleanChallenges(vows) };
}

/** Is this a history a life could really have, in this world and year? (newLife uses it to trust a code.) */
export function cleanBranch(world: WorldId, year: number, branch: readonly string[] | undefined): string[] | undefined {
  if (!branch) return undefined;
  const out: string[] = [];
  const used = new Set<string>();
  for (const id of branch.slice(0, 2)) {
    const tp = TURNING_POINTS[world].find((p) => p.year <= year && p.twists.some((t) => `${world}/${t.id}` === id));
    if (!tp || used.has(tp.id)) continue;
    used.add(tp.id);
    out.push(id);
  }
  return out;
}
