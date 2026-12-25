// Kakusei Life: bloodlines that wake (since 0.30). Every world has one old
// family whose blood carries more than a clan art: eyes (or, in Hero City, a
// sense for the weather) that sleep until something wakes them, in three stages.
//
// - Stage 1 wakes in a fight that could have gone either way, or on the brink of
//   death (from age six).
// - Stage 2 wakes in grief (someone close to you dies), or after three hard
//   wins with the first stage awake.
// - Stage 3, the last, wakes once you're rank 7 in your world and have used the
//   second stage until it's level 5.
//
// Each stage is a move in your moves (Fight tab) and a little more of the
// bloodline's edge. Born into the family is the only way to have one; your
// children are born with it asleep, like you were.
//
// Every name here is Kakusei's own: these are not anyone else's eye arts.
import type { Ctx, Foe, FightReport, Life, Origin, WorldId } from "./core.ts";
import { learnMove, moveLv } from "./moves.ts";

export interface Bloodline {
  id: string;
  world: WorldId;
  /** The family that carries it. */
  family: string;
  name: string;
  jp: string;
  blurb: string;
  /** What each stage is called, once it's awake. */
  stages: [string, string, string];
}

export const BLOODLINES: Bloodline[] = [
  { id: "star-eyes", world: "tenka", family: "The Hoshimi", name: "Star-reading Eyes", jp: "星読眼", stages: ["First star", "Constellation", "Fixed star"], blurb: "Eyes that see a fight as stars moving across the dark, and read where each will be next." },
  { id: "thread-eyes", world: "valleys", family: "The Itome", name: "Thread Eyes", jp: "糸眼", stages: ["Loose thread", "Pulled thread", "Every thread"], blurb: "Eyes that see the Vein threads moving through everything that lives, and the knots in them." },
  { id: "ferry-gaze", world: "shore", family: "The Watari", name: "The Ferryman's Gaze", jp: "渡眼", stages: ["Mooring", "Cast off", "Far bank"], blurb: "A gaze that sees where a soul is moored to its body, and how tight the rope is." },
  { id: "mirage-eye", world: "sands", family: "House Sarab", name: "The Mirage Eye", jp: "蜃眼", stages: ["Shimmer", "False oasis", "City in the air"], blurb: "One eye pale as noon sand, that sees through mirages and, later, makes them." },
  { id: "moth-eyes", world: "grey", family: "The Ga", name: "Moth Eyes", jp: "蛾眼", stages: ["Dark-adapted", "To the light", "Wing-dust"], blurb: "Huge dark pupils that drink in the night and find the one weak light in anything." },
  { id: "lantern-eyes", world: "lantern", family: "The Tomoshi", name: "Lantern Eyes", jp: "灯眼", stages: ["Lit", "Ghost-burning", "A thousand lanterns"], blurb: "Eyes that light up like lanterns in the dark, and burn what they look at hard enough." },
  { id: "ledger-eyes", world: "capital", family: "The Chōme", name: "Ledger Eyes", jp: "帳眼", stages: ["Reading", "Interest", "The debt called in"], blurb: "Eyes that see the malice a person owes written on them, like a ledger, and can call it in." },
  { id: "tracker-iris", world: "wilds", family: "Clan Oi", name: "The Tracker's Iris", jp: "追瞳", stages: ["Fresh trail", "Run down", "The kill line"], blurb: "A gold iris that sees every trail a thing has left, and the one line that ends it." },
  { id: "page-sight", world: "grimoire", family: "House Folio", name: "Page-sight", jp: "頁眼", stages: ["Page-sight", "Answering verse", "The whole book"], blurb: "Eyes that read spells off a caster's tongue the way you'd read a page, before they're cast." },
  { id: "weather-eyes", world: "heroes", family: "The Amami", name: "Weather Eyes", jp: "天候眼", stages: ["Reading the air", "Squall line", "Eye of the storm"], blurb: "Grey eyes that see wind and pressure like colours, and, later, push them around." },
];

const BY_ID = new Map(BLOODLINES.map((b) => [b.id, b]));
export const bloodline = (id: string | undefined) => (id ? BY_ID.get(id) : undefined);
export const bloodlineOf = (world: WorldId) => BLOODLINES.find((b) => b.world === world);
export const lineMove = (b: Bloodline, stage: number) => `line-${b.id}-${stage}`;
export const lineOriginId = (b: Bloodline) => `line-${b.id}`;

/** How rare being born to a bloodline family is (a great clan's weight is 0.25). */
export const LINE_WEIGHT = 0.12;
/** Stage 1: chance a fight at your match wakes it, and the brink of death. */
export const WAKE_MATCH = 0.3;
export const WAKE_BRINK = 0.6;
/** Stage 2: chance grief wakes it; or this many hard wins with stage 1 awake. */
export const WAKE_GRIEF = 0.5;
export const WAKE_WINS = 3;
/** Stage 3: rank in your world, and the stage-2 move's level. */
export const WAKE_TIER = 7;
export const WAKE_LEVEL = 5;

/** The family as a way to be born: rare, and the blood is passed down asleep. */
export function lineOrigin(b: Bloodline): Origin {
  return {
    id: lineOriginId(b),
    name: b.family,
    blurb: `${b.family}'s blood carries ${b.name} (${b.jp}), asleep until something wakes it: ${b.blurb.charAt(0).toLowerCase()}${b.blurb.slice(1)}`,
    weight: LINE_WEIGHT,
    inherit: true,
    rarity: "legendary",
    potential: 1.05,
    apply: (c) => {
      c.l.line = { id: b.id, stage: 0, wins: 0 };
      c.add("spirit", 3);
    },
  };
}

/** Your bloodline, if this life has one. */
export const myLine = (l: Life) => (l.line ? bloodline(l.line.id) : undefined);

function wake(c: Ctx, b: Bloodline, stage: 1 | 2 | 3, how: string): string {
  const { l } = c;
  l.line = { ...(l.line ?? { id: b.id, wins: 0 }), id: b.id, stage, wins: 0 };
  learnMove(l, lineMove(b, stage));
  c.add("spirit", stage * 3);
  c.add("control", stage * 2);
  const line = `${how} ${b.name} woke to its ${["", "first", "second", "last"][stage]} stage: ${b.stages[stage - 1]}. A new move: it's in your moves (Fight tab).`;
  c.log(line, "power");
  l.flags[`line${stage}`] = l.age;
  return line;
}

/** After a fight: the first stage wakes at your match or on the brink; hard wins count toward the second. */
export function lineAfterFight(c: Ctx, foe: Foe, r: FightReport, won: boolean, hp: number) {
  const { l } = c;
  const b = myLine(l);
  if (!b || !l.line || l.age < 6 || r.died) return;
  const hard = !!foe.rose || hp < 15;
  if (l.line.stage === 0) {
    if (hp < 15 ? c.chance(WAKE_BRINK) : foe.rose && c.chance(WAKE_MATCH)) r.notes.push(wake(c, b, 1, hp < 15 ? "On the brink of death your eyes burned." : "Halfway through a fight you could have lost, your eyes changed."));
    return;
  }
  if (l.line.stage === 1 && won && hard) {
    l.line.wins++;
    if (l.line.wins >= WAKE_WINS) r.notes.push(wake(c, b, 2, "After one hard fight too many, something in your blood turned over."));
  }
}

/** Once a year: grief wakes the second stage; rank and practice wake the last. */
export function lineYear(c: Ctx, tier: number) {
  const { l } = c;
  const b = myLine(l);
  if (!b || !l.line) return;
  if (l.line.stage === 1 && l.flags.grief === l.age && c.chance(WAKE_GRIEF)) wake(c, b, 2, "In your grief your eyes would not close.");
  else if (l.line.stage === 2 && tier >= WAKE_TIER && moveLv(l, lineMove(b, 2)) >= WAKE_LEVEL) wake(c, b, 3, "You'd used it so long it had nothing left to show you, except the last of it.");
}

/** What the next stage waits on, for the Powers card. */
export function lineNext(l: Life): string {
  const b = myLine(l);
  if (!b || !l.line) return "";
  switch (l.line.stage) {
    case 0:
      return l.age < 6 ? "Asleep. It can wake from age 6." : "Asleep. A fight you could lose, or the brink of death, may wake it.";
    case 1:
      return `Grief may wake the second stage, or ${WAKE_WINS - l.line.wins} more hard win${WAKE_WINS - l.line.wins === 1 ? "" : "s"}.`;
    case 2:
      return `The last stage: rank ${WAKE_TIER} in your world, and ${b.stages[1]} used to level ${WAKE_LEVEL} (now ${moveLv(l, lineMove(b, 2))}).`;
    default:
      return "Fully awake.";
  }
}
