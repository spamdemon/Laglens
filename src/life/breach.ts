// Kakusei Life: opening a Breach. You can only look for the seams of the
// world once you've seen its rules bend: nearly dying, breaking out of a
// world, looping back in time, a crack in your own story, or standing near
// the top of your world's ladder. Studying the seams is slow and it hurts;
// once you've found one you open a single Breach, and it only grows by
// rehearsing it, at the price it names.
// Plain TypeScript with `.ts` imports only, so `node --test` can run it.

import { clamp, type ActionDef, type Ctx, type Life } from "./core.ts";
import { BREACH_LAWS, BREACHES } from "./skills-breach.ts";
import { abilityDef } from "./skills.ts";
import { gainAb, ownLv, xpAb } from "./systems.ts";

/** One Breach a life. */
export const BREACH_MAX = 1;

export const isBreach = (id: string) => BREACHES.some((b) => b.id === id);
export const breachesOf = (l: Life) => l.abilities.filter((a) => isBreach(a.id));
export const hasBreach = (l: Life, id: string) => l.abilities.some((a) => a.id === id);
export const lawOf = (id: string) => BREACH_LAWS.find((x) => x.id === id);

/** Why you can see the seams of the world, or null if you haven't seen its rules bend yet. */
export function crackOf(l: Life, tier: number): string | null {
  if ((l.flags.brinks ?? 0) > 0) return "You've nearly died: you saw the edge of the rules.";
  if (l.crossed?.length) return "You broke out of a world once: its walls aren't what they seem.";
  if ((l.flags.loops ?? 0) > 0) return "You've looped back in time: you know the years can bend.";
  if (l.abilities.some((a) => abilityDef(a.id)?.from.includes("anomaly"))) return "There's a crack in your own story, and the world shows through it.";
  if (tier >= 7) return "You stand near the top of your world's ladder, close enough to see the scaffolding.";
  return null;
}

/** How far you've got studying the seams, 0 to 100. */
export const seamsOf = (l: Life) => clamp(l.flags.seams ?? 0, 0, 100);

/** What rehearsing each Breach costs, paid every time. */
function payToll(c: Ctx, id: string) {
  const { l } = c;
  if (id === "unceilinged" || id === "twice-told") l.flags.lifespan = (l.flags.lifespan ?? 0) - 1;
  else if (id === "before-the-bell") l.stats.health = clamp(l.stats.health - 6);
  else if (id === "ledger-error") l.karma = clamp((l.karma ?? 0) - 2, -100, 100);
  else if (id === "borrowed-year") l.stats.mood = clamp(l.stats.mood - 6);
  else if (id === "null-script") l.stats.spirit = Math.max(0, l.stats.spirit - 1);
  else if (id === "unwritten-hand") {
    l.stats.mood = clamp(l.stats.mood - 4);
    l.stats.charm = Math.max(0, l.stats.charm - 1);
  }
}

/** Studying the seams, opening a Breach and rehearsing the one you have. */
export function breachActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  const have = breachesOf(l);
  const seams = seamsOf(l);
  if (seams < 100 && have.length < BREACH_MAX)
    list.push({
      id: "breach:seams",
      group: "skills",
      label: `Study the seams of the world (${Math.round(seams)}%)`,
      blurb: "Special training: look for the places where the world's laws are stitched together. Slow, and it hurts. Once you've found a seam you can open a Breach.",
      cost: 2,
      can: () => {
        if (l.age < 16) return "From age 16";
        const why = crackOf(l, c.tier());
        if (!why) return "You haven't seen the world's rules bend: nearly die, break out of a world, loop back in time, or climb to the seventh tier";
        return true;
      },
      run: (c) => {
        const g = 6 + l.stats.mind / 12 + l.stats.spirit / 25 + (crackOf(l, c.tier())?.startsWith("There's a crack") ? 4 : 0);
        l.flags.seams = clamp(seams + g, 0, 100);
        l.stats.health = clamp(l.stats.health - 4);
        l.stats.mood = clamp(l.stats.mood - 3);
        if (l.flags.seams >= 100) c.log("You found a seam in the world: a place where one of its laws doesn't quite close. You could open it.", "power");
        else c.log(`You studied the seams of the world. (${Math.round(l.flags.seams)}%) It left you aching.`);
      },
    });
  if (seams >= 100 && have.length < BREACH_MAX)
    for (const d of BREACHES) {
      const law = lawOf(d.id)!;
      list.push({
        id: `breach:open:${d.id}`,
        group: "skills",
        label: `Open a Breach: ${d.name}`,
        blurb: `Breaks ${law.law}. ${d.combat} ${d.life} Catch: ${d.limit} Rehearsing it costs ${law.toll}. Only one Breach a life.`,
        cost: 3,
        can: () => (l.age < 16 ? "From age 16" : true),
        run: (c) => {
          gainAb(c, d.id, "You opened the seam and stepped through.");
          l.flags.breached = (l.flags.breached ?? 0) + 1;
        },
      });
    }
  for (const o of have) {
    const d = abilityDef(o.id)!;
    if (o.lv >= 10) continue;
    const law = lawOf(o.id)!;
    list.push({
      id: `breach:rehearse:${o.id}`,
      group: "skills",
      label: `Rehearse ${d.name} (lv ${o.lv})`,
      blurb: `${d.train} A Breach grows only this way, never by fights or time. Costs ${law.toll} each time.`,
      cost: 2,
      can: () => (o.id === "before-the-bell" && l.stats.health <= 10 ? "Too hurt to rehearse it" : true),
      run: (c) => {
        payToll(c, o.id);
        const before = ownLv(l, o.id);
        xpAb(c, o.id, 22 + l.stats.mind / 10, 10);
        const now = ownLv(l, o.id);
        c.log(now > before ? `You rehearsed ${d.name}: level ${now}. It cost ${law.toll}.` : `You rehearsed ${d.name}. It cost ${law.toll}.`, now > before ? "power" : "plain");
      },
    });
  }
  return list;
}
