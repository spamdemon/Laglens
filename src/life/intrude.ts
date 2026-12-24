// Kakusei Life: intrusion. Every world has a will of its own. Come in through
// the wall without asking and it treats you as an intruder: a quarter of your
// power doesn't come through, and the strongest thing you brought is sealed
// until the world accepts you. It does, slowly: a year at a time, faster if
// you're good and faster still if you do what its people need. Or ask leave
// first, at the Crossroads, and come in as a guest.
//
// Lives born in a world, and lives carried there by an isekai, were sent for;
// they're never intruders. The wills' names are Kakusei's own (Tenka's is the
// old idea of the Mandate of Heaven).
import type { ActionDef, Ctx, Life, WorldId } from "./core.ts";
import { abilityDef, rarityIndex } from "./skills.ts";
import { WORLDS } from "./worlds/index.ts";
import { crossroadsOpen } from "./systems.ts";

export interface Will {
  name: string;
  jp: string;
  /** How it lets an intruder know it's there. */
  feel: string;
  /** What serving it looks like. */
  serve: string;
}

export const WILLS: Record<WorldId, Will> = {
  valleys: { name: "The Old Roots", jp: "根", feel: "The ground under the valleys goes still and listens to you.", serve: "Mend a village's broken shrine and walk its boundary" },
  shore: { name: "The Ferry-Law", jp: "渡", feel: "Every soul on the Shore turns its head as you pass.", serve: "Guide a lost soul to its district" },
  sands: { name: "The Dune Oath", jp: "砂", feel: "The wind keeps blowing sand into your tracks, to hide them or to mark them.", serve: "Find water for a caravan lost in the deep desert" },
  tenka: { name: "The Mandate of Heaven", jp: "命", feel: "The sky over Tenka weighs on your shoulders like a hand.", serve: "Keep a town safe through a bad season" },
  grey: { name: "The City's Pulse", jp: "脈", feel: "The streetlights flicker as you walk under them.", serve: "Hunt down something that's been eating the city's people" },
  lantern: { name: "The Dawn Watch", jp: "暁", feel: "Lanterns gutter when you come near, as though they don't know which side you're on.", serve: "Stand a night watch on a village road" },
  capital: { name: "The Old Binding", jp: "縛", feel: "The capital's curses lean towards you, testing.", serve: "Exorcise a curse that's been eating a family" },
  wilds: { name: "The Hunt's Law", jp: "狩", feel: "The forest goes quiet, the way it does for a predator.", serve: "Take down a beast that's been killing hunters" },
  grimoire: { name: "The Crown's Ward", jp: "護", feel: "The mana in the air thickens around you like a hand closing.", serve: "Drive a demon back across the border" },
  heroes: { name: "The Charter", jp: "章", feel: "Every camera in the city seems to find you.", serve: "Answer a call no licensed hero took" },
};

/** Acceptance needed for a world to take you in. */
export const ACCEPT_AT = 10;
/** Power that comes through for an intruder. */
export const INTRUDER_MULT = 0.75;

export const isIntruder = (l: Life) => !!l.intruder && l.intruder.world === l.world;

/** The strongest ability you brought that isn't your race's own: what the world seals. */
function strongestBrought(l: Life): string[] {
  const best = l.abilities
    .map((a) => ({ a, d: abilityDef(a.id) }))
    .filter((x) => x.d && x.d.kind !== "race" && x.d.kind !== "grimoire" && x.a.id !== "wall-breaker")
    .sort((x, y) => rarityIndex(y.d!.rarity) - rarityIndex(x.d!.rarity) || y.a.lv - x.a.lv)[0];
  return best ? [best.a.id] : [];
}

/** You came into a world through the wall: a guest if you asked, an intruder if not. */
export function arrive(c: Ctx, to: WorldId) {
  const { l } = c;
  if (l.flags[`leave:${to}`] || l.flags[`accepted:${to}`]) {
    delete l.intruder;
    c.log(`${WILLS[to].name} knew you were coming, and let you through as a guest.`, "good");
    return;
  }
  const sealed = strongestBrought(l);
  l.intruder = { world: to, since: l.age, accept: 0, sealed };
  c.log(
    `${WILLS[to].feel} You came in uninvited, and ${WILLS[to].name} won't forget it: a quarter of your power doesn't come through${sealed.length ? `, and ${abilityDef(sealed[0])?.name} is sealed` : ""} until it accepts you.`,
    "bad",
  );
}

/** A year passes: the world gets used to you. */
export function intrudeYear(c: Ctx): void {
  const { l } = c;
  if (!isIntruder(l)) return;
  accept(c, 1 + ((l.karma ?? 0) >= 20 ? 1 : 0) - ((l.karma ?? 0) <= -40 ? 1 : 0));
}

function accept(c: Ctx, n: number) {
  const { l } = c;
  if (!l.intruder) return;
  l.intruder.accept = Math.max(0, l.intruder.accept + n);
  if (l.intruder.accept < ACCEPT_AT) return;
  const w = l.intruder.world;
  l.flags[`accepted:${w}`] = 1;
  delete l.intruder;
  c.log(`${WILLS[w].name} accepted you. Your full power comes through now, and nothing of yours is sealed here.`, "power");
}

/** Ask leave before you cross, and serve the world you broke into: Crossroads actions. */
export function intrudeActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  for (const w of WORLDS) {
    if (w.id === l.world) continue;
    const will = WILLS[w.id];
    list.push({
      id: `wall:ask:${w.id}`,
      group: "crossroads",
      label: `Ask ${will.name} for leave`,
      blurb: `Before breaking into ${w.name}, ask its will to let you in. Granted, you go in as a guest: no power lost, nothing sealed. About ${Math.round(askOdds(l) * 100)}% it says yes. Once a year.`,
      cost: 1,
      can: () =>
        l.flags[`leave:${w.id}`] || l.flags[`accepted:${w.id}`]
          ? `${will.name} already lets you in`
          : l.age < 16
            ? "From age 16"
            : crossroadsOpen(l) !== true
              ? "The Crossroads isn't open to you yet"
              : c.flag(`askw:${w.id}`) === c.year
                ? "Once a year"
                : true,
      run: (c) => {
        c.setFlag(`askw:${w.id}`, c.year);
        if (c.chance(askOdds(l))) {
          l.flags[`leave:${w.id}`] = 1;
          c.log(`You asked, and ${will.name} said yes. You'll go into ${w.name} as a guest.`, "good");
        } else c.log(`You asked, and ${will.name} said nothing. Ask again next year.`, "bad");
      },
    });
  }
  const intr = l.intruder;
  if (intr && intr.world === l.world) {
    const will = WILLS[l.world];
    list.push({
      id: "wall:serve",
      group: "crossroads",
      label: `Do what ${will.name} needs`,
      blurb: `${will.serve}. It brings ${will.name} closer to accepting you (${intr.accept}/${ACCEPT_AT}). Once a year.`,
      cost: 2,
      can: () => (c.flag("wallServe") === c.year ? "Once a year" : true),
      run: (c) => {
        c.setFlag("wallServe", c.year);
        const ok = c.chance(0.75);
        c.log(ok ? `${will.serve}: done. ${will.name} noticed.` : `${will.serve}: you tried, and it went badly. ${will.name} noticed that too.`, ok ? "good" : "plain");
        accept(c, ok ? 3 : 1);
      },
    });
  }
  return list;
}

/** Better odds the kinder you've been. */
const askOdds = (l: Life) => Math.min(0.85, Math.max(0.15, 0.35 + (l.karma ?? 0) / 200));
