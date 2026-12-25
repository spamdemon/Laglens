// Kakusei Life: your team. A foe you beat fairly, and clearly outclass,
// may kneel and ask to follow you; once you have a name, admirers come
// asking too. Followers fight beside you (never in a spar or the arena),
// can be drilled stronger or sent on jobs, and stay only as long as their
// loyalty holds.
// Plain TypeScript with `.ts` imports only, so `node --test` can run it.

import { clamp, isAnimal, tierOf, type ActionDef, type Ctx, type Foe, type Life, type LifeEvent, type Person } from "./core.ts";
import { abilityDef, lifeFx } from "./skills.ts";
import { hasChallenge } from "./challenges.ts";

/** Your followers; nobody, on the Alone challenge (challenges.ts, since 0.33). */
export const teamOf = (l: Life) => (hasChallenge(l, "solo") ? [] : l.people.filter((p) => p.alive && p.role === "follower"));

/** Gods who yielded to you (ascent.ts): their people fight beside you, unless you're Alone. Since 0.33 (it was promised, and never happened). */
export const godsBeside = (l: Life) => (hasChallenge(l, "solo") ? [] : Object.keys(l.flags).filter((k) => k.startsWith("yielded:") && l.flags[k]).map((k) => k.slice(8)));

/** How many followers you can lead: a couple, more with charm and presence. */
export const teamMax = (l: Life) => 2 + Math.floor(l.stats.charm / 35) + Math.floor(l.presence / 40);

/** Odds a beaten foe offers to follow you: only when you clearly outclass them. */
export function submitOdds(l: Life, myTier: number, foeTier: number): number {
  const gap = myTier - foeTier;
  if (gap < 1) return 0;
  return clamp(0.1 + 0.07 * gap + l.presence / 500 + l.renown / 1000, 0, 0.55);
}

/** How much your team adds in a real fight: more for stronger, more loyal followers, at most a quarter. */
export function teamHelp(l: Life): number {
  let n = 0;
  for (const p of teamOf(l)) n += Math.min(0.07, 0.012 * (p.tier ?? 1)) * (0.5 + p.bond / 100);
  // A yielded god's people: 4% each, 12% at most, on top of your team.
  return Math.min(0.25, n) + Math.min(0.12, 0.04 * godsBeside(l).length);
}

/** After a fair win, a beaten foe may ask to join you. Asked as a question; false if it can't be asked now. */
export function maybeSubmit(c: Ctx, foe: Foe): boolean {
  const { l } = c;
  if (l.pending || l.age < 14 || hasChallenge(l, "solo") || teamOf(l).length >= teamMax(l) || foe.kind === "echo") return false;
  const ft = tierOf(foe.rating);
  if (!c.chance(submitOdds(l, c.tier(), ft))) return false;
  // An animal can't ask: it follows, or it doesn't.
  const animal = isAnimal(foe);
  c.ask(
    "submit",
    animal
      ? `${cap(foe.name)} gets up slowly, lowers its head, and won't leave your side. It seems to have decided you're its pack now.`
      : `${cap(foe.name)} gets up slowly, then kneels. "You beat me fair, and you could have done worse. Let me follow you."`,
    [
      { id: "take", label: `Take ${foe.name} on` },
      { id: "refuse", label: "Send them on their way" },
    ],
    { foe: foe.name, tier: ft, skills: (foe.abilities ?? []).filter((id) => abilityDef(id)).join(",") },
  );
  return true;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function join(c: Ctx, over: Partial<Person>, why: string) {
  const p = c.addPerson("follower", { age: c.int(17, 50), bond: 45, ...over });
  c.log(`${p.name} ${why}`, "good");
  return p;
}

/** The question a beaten foe asks. Never drawn by chance: asked by maybeSubmit. */
export const SUBMIT_EVENT: LifeEvent = {
  id: "submit",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    {
      id: "take",
      label: (c) => `Take ${c.data.foe} on`,
      run: (c) => {
        const skills = String(c.data.skills ?? "").split(",").filter(Boolean);
        join(c, { tier: Number(c.data.tier) || 1, abilities: skills.slice(0, 2), note: `once ${c.data.foe}` }, "joined your team.");
      },
    },
    { id: "refuse", label: "Send them on their way", run: (c) => c.log("They went their own way, a little lighter.") },
  ],
};

/** Each year: loyalty fades without attention, and a follower who stops believing in you leaves. */
export function teamYear(c: Ctx) {
  const { l } = c;
  for (const p of teamOf(l)) {
    if (p.seen !== c.year - 1 && p.seen !== c.year) p.bond = clamp(p.bond - 3);
    if (p.bond >= 15) continue;
    p.role = "friend";
    if (p.bond < 8 && lifeFx(l, "nobetray") <= 0 && l.money > 10) {
      const took = Math.round(l.money * 0.2);
      l.money -= took;
      p.role = "rival";
      c.log(`${p.name} left your team in the night, with ${took} of your money.`, "bad");
    } else c.log(`${p.name} stopped believing in you and left your team.`, "bad");
  }
}

/** Drilling, jobs and letting go, for each follower; and taking on someone who admires you. */
export function teamActions(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  const team = teamOf(l);
  const full = team.length >= teamMax(l);
  list.push({
    id: "team:recruit",
    group: "people",
    label: "Take on a follower",
    blurb: `Someone who's heard of you wants to follow you. Your team: ${team.length} of ${teamMax(l)} (more with charm and presence).`,
    cost: 1,
    can: () => {
      if (l.age < 16) return "From age 16";
      if (l.renown < 15) return "Nobody's heard of you yet (needs renown 15)";
      if (full) return `Your team is full (${teamMax(l)})`;
      if (c.flag("recruited") === c.year) return "Already this year";
      return true;
    },
    run: (c) => {
      c.setFlag("recruited", c.year);
      const tier = clamp(c.tier() - c.int(1, 3), 1, 10);
      join(c, { tier, bond: 55, note: c.pick(["an admirer", "a runaway apprentice", "a village guard", "a wandering fighter", "a disgraced soldier"]) }, "asked to follow you, and you said yes.");
    },
  });
  for (const p of team) {
    list.push({
      id: `person:${p.id}:drill`,
      group: "people",
      label: `Drill ${p.name}`,
      blurb: `Make your follower stronger (tier ${p.tier ?? 1}). Loyalty grows too.`,
      cost: 1,
      can: () => (c.flag(`drilled:${p.id}`) === c.year ? "Already this year" : true),
      run: (c) => {
        c.setFlag(`drilled:${p.id}`, c.year);
        const q = l.people.find((x) => x.id === p.id)!;
        q.bond = clamp(q.bond + 5);
        const t = q.tier ?? 1;
        if (t < c.tier() - 1 && c.chance(0.35)) {
          q.tier = t + 1;
          c.log(`You drilled ${q.name} hard. They're stronger now (tier ${q.tier}).`, "good");
        } else c.log(`You drilled ${q.name}.`);
      },
    });
    list.push({
      id: `person:${p.id}:job`,
      group: "people",
      label: `Send ${p.name} on a job`,
      blurb: "Guard work, debts, escorts: money back if it goes well. Some jobs go wrong.",
      cost: 1,
      can: () => (c.flag(`job:${p.id}`) === c.year ? "Already this year" : true),
      run: (c) => {
        c.setFlag(`job:${p.id}`, c.year);
        const q = l.people.find((x) => x.id === p.id)!;
        if (c.chance(0.06)) {
          q.alive = false;
          c.log(`${q.name} went on a job and didn't come back.`, "death");
          return;
        }
        const m = Math.round((8 + 8 * (q.tier ?? 1)) * (0.6 + c.rand()));
        l.money += m;
        q.bond = clamp(q.bond + 1);
        c.log(`${q.name} came back from a job with ${m} ${w.currency}.`, "good");
      },
    });
    list.push({
      id: `person:${p.id}:release`,
      group: "people",
      label: `Let ${p.name} go`,
      blurb: "Part as friends.",
      cost: 1,
      can: () => true,
      run: (c) => {
        const q = l.people.find((x) => x.id === p.id)!;
        q.role = "friend";
        c.log(`You let ${q.name} go. You parted as friends.`);
      },
    });
  }
  return list;
}
