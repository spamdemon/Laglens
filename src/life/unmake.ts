// Kakusei Life: unmaking a world. Once you've grown far past the top of
// your world's ladder (twice its ceiling, or more), it can't hold you, and
// you can end it: everything it was goes into you, and you step out into a
// neighbouring world. The price is heavy: the dead, your karma, and the
// world itself, closed to your soul for three lives until it grows back.
// What you take lasts: the ash of each unmade world comes with your soul
// into every life after.
// Plain TypeScript with `.ts` imports only, so `node --test` can run it.

import { TIER_AT, type ActionDef, type Ctx, type Life, type LifeEvent, type WorldId } from "./core.ts";
import { abilityDef } from "./skills.ts";
import { WORLD_ASH } from "./skills-ash.ts";

export { WORLD_ASH };
import { champions } from "./universe.ts";
import { crossWorld } from "./divine.ts";
import { karma, mark } from "./karma.ts";
import { REGROW_LIVES, roadsFrom } from "./legacy.ts";

export { REGROW_LIVES };
import { gainAb, ownLv } from "./systems.ts";
import { crownCheck, everUnmade, outerBeaten, outerGodOf } from "./realms.ts";
import { WORLDS } from "./worlds/index.ts";

/** How far past the ceiling you must be: this many times the top rung. */
export const OUTGROW = 2;

/** How far past its ceiling this life has grown, as a multiple of the top rung. */
export const outgrowth = (raw: number) => raw / TIER_AT[10];

/** Since 0.37: beat a world's outer god (realms.ts) and it can't hold you past its top rung. */
export const outgrowNeed = (l: Life) => (outerBeaten(l, l.world) ? 1 : OUTGROW);

/** Since 0.37: unmaking this world would make the soul's last one (every world unmade, life by life). */
export const wouldCrown = (l: Life) => !l.flags.allGod && new Set([...everUnmade(l), l.world]).size >= WORLDS.length;

/** Why you can't unmake this world yet, or true. */
export function canUnmake(l: Life, raw: number): string | true {
  if (l.age < 25) return "From age 25";
  const x = outgrowth(raw);
  const need = outgrowNeed(l);
  if (x < need)
    return `Your world still holds you: you're at ${Math.round(x * 100)}% of its ceiling (needs ${need * 100}%${need === OUTGROW ? `, or ${100}% once you've beaten ${outerGodOf(l.world).name}` : ""})`;
  // The last world has nowhere to step out to, and needs none: you make them all again.
  if (!landing(l) && !wouldCrown(l)) return "There's nowhere left to step out to";
  return true;
}

/** Where you'd step out to: a neighbouring world you've stood in, else the first road; never one you've unmade. */
function landing(l: Life): WorldId | undefined {
  const roads = roadsFrom(l.world)
    .map((r) => r.to)
    .filter((w) => !l.flags[`unmade:${w}`]);
  return roads.find((w) => l.crossed?.includes(w)) ?? roads[0];
}

/** The Crossroads action that asks the question. */
export function unmakeActions(c: Ctx, raw: number): ActionDef[] {
  const { l, w } = c;
  if (outgrowth(raw) < outgrowNeed(l) * 0.75) return [];
  return [
    {
      id: "unmake:world",
      group: "crossroads",
      label: `Unmake ${w.name}`,
      blurb: `You've grown far past what ${w.name} can hold. End it and take everything it was. Costs most of your karma, everyone you love who lives there, and the world itself, closed to your soul for ${REGROW_LIVES} lives.`,
      cost: 6,
      can: () => canUnmake(l, raw),
      run: (c) => {
        c.ask(
          "unmake",
          `${w.name} creaks around you like a coat a size too small. You could pull the thread, and it would all come apart into you: its sky, its gods, its champions, everyone in it. You would step out into the next world carrying all of it.`,
          [
            { id: "unmake", label: `Unmake ${w.name}` },
            { id: "spare", label: "Leave it standing" },
          ],
        );
      },
    },
  ];
}

/** The question itself. Never drawn by chance: asked by the action. */
export const UNMAKE_EVENT: LifeEvent = {
  id: "unmake",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    {
      id: "unmake",
      label: (c) => `Unmake ${c.w.name}`,
      run: (c) => unmakeWorld(c),
    },
    {
      id: "spare",
      label: "Leave it standing",
      run: (c) => {
        karma(c, 5);
        mark(c, "mercy");
        c.log(`You left ${c.w.name} standing. It will never know how close it came.`, "good");
      },
    },
  ],
};

/** Ends the world this life is in, gives you what it was, and steps you out into the next. */
export function unmakeWorld(c: Ctx) {
  const { l } = c;
  const from = c.w;
  // Everyone still living there goes with it.
  let lost = 0;
  for (const p of l.people) {
    if (!p.alive || (p.world && p.world !== from.id)) continue;
    p.alive = false;
    lost++;
  }
  karma(c, -60);
  mark(c, "wrath");
  l.stats.mood = Math.max(0, l.stats.mood - 40);
  l.flags[`unmade:${from.id}`] = 1;
  l.flags.unmade = (l.flags.unmade ?? 0) + 1;
  // What the world was goes into you: the soul's weight, and its best champion's arts.
  l.soul = { lives: l.soul?.lives ?? 0, power: (l.soul?.power ?? 0) + 30 };
  const have = ownLv(l, WORLD_ASH.id);
  if (have) {
    const a = l.abilities.find((x) => x.id === WORLD_ASH.id)!;
    a.lv = Math.min(10, a.lv + 1);
  } else gainAb(c, WORLD_ASH.id, `The ash of ${from.name} settled into your soul.`);
  const best = champions(from.id).slice(-1)[0];
  const art = best?.abilities.find((id) => abilityDef(id) && !ownLv(l, id));
  if (art) gainAb(c, art, `What ${best.name} knew is yours now.`, 3);
  c.log(
    `You pulled the thread, and ${from.name} came apart into you: its sky, its gods, its champions${lost ? `, and ${lost === 1 ? "the one person you had left there" : `the ${lost} people you had there`}` : ""}. It will be ${REGROW_LIVES} lives before anything grows where it was.`,
    "death",
  );
  // Since 0.37 the soul keeps count of every world it ever unmade; the last one crowns it (realms.ts).
  const crowning = wouldCrown(l);
  crownCheck(c, WORLDS.length);
  // Crowned, you stay: the last world you unmade grows back around you first.
  const to = crowning ? undefined : landing(l);
  if (to) crossWorld(c, to);
  else if (crowning) c.log(`${from.name} grew back around you first, because you wished it. You're standing in it again.`, "power");
}
