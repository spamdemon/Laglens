/**
 * Challenges (since 0.33): rules you choose at the start of a life to make it harder. Each one is kept for the
 * whole life, carried to an heir who plays on, shown on the sheet as a badge, and named in the run report.
 */
import type { Life } from "./core.ts";

export type ChallengeId = "solo" | "mortal" | "onebook" | "ironsoul" | "cruel" | "hunted";

export interface Challenge {
  id: ChallengeId;
  name: string;
  jp: string;
  blurb: string;
}

export const CHALLENGES: Challenge[] = [
  { id: "solo", name: "Alone", jp: "独", blurb: "No followers and no team: nobody submits, nobody is bound to serve, and no god's people fight beside you." },
  { id: "mortal", name: "Mortal", jp: "人", blurb: "No road to the Undying reaches its end: no deathless form, no vessel, no hidden death. You die when you die." },
  { id: "onebook", name: "One Book", jp: "一冊", blurb: "One grimoire a life, whatever you beat or whoever yields: the first book you hold is the only one." },
  { id: "ironsoul", name: "Iron Soul", jp: "鉄", blurb: "No going back: no time loop, and this life can't be set aside on the shelf, copied to a file or swapped out." },
  { id: "cruel", name: "Cruel World", jp: "酷", blurb: "Everyone you fight is a quarter stronger." },
  { id: "hunted", name: "Hunted", jp: "狩", blurb: "The gods strike first sooner, wrath comes twice as often, and what lives beyond your world senses you twice as easily." },
];

export const challengeDef = (id: string) => CHALLENGES.find((x) => x.id === id);

/** Does this life carry this challenge? */
export const hasChallenge = (l: Pick<Life, "challenges">, id: ChallengeId) => (l.challenges ?? []).includes(id);

/** Only known challenges, each once, in the order above. */
export const cleanChallenges = (ids: readonly string[] | undefined): ChallengeId[] => CHALLENGES.filter((x) => (ids ?? []).includes(x.id)).map((x) => x.id);

/** How much harder Cruel World makes everyone you fight. */
export const CRUEL = 1.25;

/** Why an action is closed by a challenge, or undefined if it isn't. */
export function challengeBlock(l: Pick<Life, "challenges">, id: string): string | undefined {
  if (hasChallenge(l, "solo") && (id === "team:recruit" || /^person:[^:]+:(drill|job)/.test(id))) return "Alone: no followers this life";
  if (hasChallenge(l, "mortal") && (id.startsWith("vessel:") || id.startsWith("hidden:") || id === "road:vow-grudge" || /^form:f3-/.test(id))) return "Mortal: no road to the Undying this life";
  return undefined;
}
