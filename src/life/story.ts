// Kakusei Life: the year's check on your story. Cracks in it (anomalies) open
// by chance once their conditions are met; the Lights and Shadows come from
// what you keep choosing, and each pushes out its opposite. The chances here
// come from a hash of the life and the year, not the story's own dice, so a
// life without them plays out exactly as it did before.
import type { Ctx, Life, LifeEvent } from "./core.ts";
import { abilityDef, EVOLUTIONS, strainers, strainOf } from "./skills.ts";
import { STORY_MARKS, type StoryMark } from "./skills-story.ts";
import { gainAb, xpAb } from "./systems.ts";
import { karma, mark } from "./karma.ts";
import { nextForms } from "./forms.ts";

/** A number from 0 to 1 that's always the same for this life, year and key. */
export function omen(l: Pick<Life, "id" | "age">, key: string): number {
  let h = 0x811c9dc5;
  for (const ch of `${l.id}:${l.age}:${key}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return (h >>> 0) / 0x100000000;
}

const has = (l: Life, id: string) => l.abilities.some((a) => a.id === id);
const marks = (l: Life, m: StoryMark) => (m.marks ?? []).reduce((n, k) => n + (l.flags[`mark:${k}`] ?? 0), 0);

/** The cracks: what opens each, and the yearly chance once it's open. */
export const ANOMALY_RULES: { id: string; needs: string; chance: number; test: (l: Life) => boolean }[] = [
  { id: "skipped-page", needs: "Back from the brink of death 3 times", chance: 0.15, test: (l) => (l.flags.brinks ?? 0) >= 3 },
  { id: "doubled-line", needs: "Loop back in time twice", chance: 0.25, test: (l) => (l.flags.loops ?? 0) >= 2 },
  { id: "torn-margin", needs: "Find 3 hidden books, or cross 2 world walls", chance: 0.1, test: (l) => (l.found?.length ?? 0) >= 3 || (l.crossed?.length ?? 0) >= 2 },
  { id: "branch-ghost", needs: "Live on a what-if timeline", chance: 0.03, test: (l) => (l.branch?.length ?? 0) > 0 && l.age >= 12 },
  { id: "ink-blot", needs: "Nothing: it can happen to anyone from age 10", chance: 0.003, test: (l) => l.age >= 10 },
];

/** Does this life meet a Light's or Shadow's need right now? */
export function storyMet(l: Life, m: StoryMark): boolean {
  if (m.marks) return marks(l, m) >= (m.need ?? 1);
  const s = l.stats;
  const k = l.karma ?? 0;
  switch (m.id) {
    case "stillwater-heart":
      return l.age >= 25 && l.skills.stillness >= 60;
    case "unresting-plough":
      return Math.min(s.body, s.spirit, s.control, s.mind) >= 55;
    case "bowed-reed":
      return l.best.tier >= 5 && k >= 20;
    case "green-glass-eye":
      return (l.flags.rivalYears ?? 0) >= 5 && k <= -10;
    case "long-sleep":
      return l.age >= 30 && Math.max(s.body, s.spirit, s.control, s.mind) < 30;
    case "crowned-mirror":
      return l.renown >= 60 && k <= -10;
  }
  return false;
}

export function storyYear(c: Ctx) {
  const { l } = c;
  if (l.people.some((p) => p.alive && p.role === "rival")) l.flags.rivalYears = (l.flags.rivalYears ?? 0) + 1;
  if (l.wins >= 25 && (l.karma ?? 0) <= -20 && !l.flags["mark:wrath"]) l.flags["mark:wrath"] = 1;
  for (const r of ANOMALY_RULES) {
    if (has(l, r.id) || !r.test(l) || omen(l, r.id) >= r.chance) continue;
    gainAb(c, r.id, "Something in your story doesn't add up.");
  }
  for (const m of STORY_MARKS) {
    if (has(l, m.id) || !storyMet(l, m)) continue;
    if (has(l, m.opposite)) {
      // Only a deed done over and over again can push out its opposite, and only one done more often than the
      // opposite's own deed (since 0.35.2: with both done often, the two pushed each other out every year).
      if (!m.marks || marks(l, m) < (m.need ?? 1) * 2) continue;
      const opp = STORY_MARKS.find((x) => x.id === m.opposite);
      if (opp?.marks && marks(l, m) <= marks(l, opp)) continue;
      l.abilities = l.abilities.filter((a) => a.id !== m.opposite);
      c.log(`${abilityDef(m.id)!.name} pushed ${abilityDef(m.opposite)!.name} out of you.`, m.side === "light" ? "good" : "bad");
    }
    gainAb(c, m.id, m.side === "light" ? "One of the Seven Lights caught in you." : "One of the Seven Shadows took hold.");
  }
  for (const side of ["light", "shadow"] as const) {
    const n = STORY_MARKS.filter((m) => m.side === side && has(l, m.id)).length;
    const three = side === "light" ? "three-lights" : "three-shadows";
    const seven = side === "light" ? "seven-lights" : "seven-shadows";
    if (n >= 7 && !has(l, seven)) {
      l.abilities = l.abilities.filter((a) => a.id !== three);
      gainAb(c, seven, `All seven ${side === "light" ? "Lights" : "Shadows"} at once.`);
    } else if (n >= 3 && n < 7 && !has(l, three)) {
      l.abilities = l.abilities.filter((a) => a.id !== seven);
      gainAb(c, three, `Three ${side === "light" ? "Lights" : "Shadows"} at once.`);
    } else if (n < 3 && (has(l, three) || has(l, seven))) {
      l.abilities = l.abilities.filter((a) => a.id !== three && a.id !== seven);
      c.log(`The set of ${side === "light" ? "Lights" : "Shadows"} in you broke.`, "bad");
    }
  }
}

/** How far along each Light and Shadow is, for the Skills tab. */
export function storyProgress(l: Life) {
  return STORY_MARKS.map((m) => ({
    ...m,
    name: abilityDef(m.id)!.name,
    held: has(l, m.id),
    met: storyMet(l, m),
    count: m.marks ? Math.min(marks(l, m), m.need ?? 1) : undefined,
  }));
}

// ------------------------------------------------------------ the inner voice

/** The voices that can grow a mind of their own, newest first. */
export const ADVISORS = ["second-self", "thousand-year-mind", "inner-scribe"];

/** What the inner voice would tell you right now. */
export function adviceFor(l: Life): string {
  const strain = strainers(l);
  if (strainOf(l) > 0 && strain.length) return `${abilityDef(strain[0].id)!.name} is beyond you for now. Raise your rank, or your mind, before it breaks you.`;
  if (l.stats.health < 50) return "Rest. You're no use to anyone like this.";
  const evo = EVOLUTIONS.find((e) => l.abilities.some((a) => a.id === e.from && a.lv >= 10) && e.test(l));
  if (evo) return `${abilityDef(evo.from)!.name} is ready to become ${abilityDef(evo.into)!.name}. Do it.`;
  const form = l.age >= 15 ? nextForms(l)[0] : undefined;
  if (form) return `Your blood could become ${form.name}. ${form.needs}.`;
  const s = l.stats;
  const parts = [
    ["body", s.body],
    ["spirit", s.spirit],
    ["control", s.control],
    ["mind", s.mind],
  ] as const;
  const lo = [...parts].sort((a, b) => a[1] - b[1])[0];
  const hi = [...parts].sort((a, b) => b[1] - a[1])[0];
  if (hi[1] - lo[1] >= 30) return `Your ${lo[0]} lags far behind your ${hi[0]}. Train it.`;
  if ((l.karma ?? 0) <= -25) return "The judge is keeping count, you know.";
  return "Keep going. You're doing better than you think.";
}

/** Each year with an inner voice it grows: advice every few years, and after ten it practises your skills on its own. */
export function counselYear(c: Ctx) {
  const { l } = c;
  const id = ADVISORS.find((x) => has(l, x));
  if (!id) return;
  const n = (l.flags.counsel = (l.flags.counsel ?? 0) + 1);
  const name = abilityDef(id)!.name;
  if (n % 3 === 1) c.log(`${name}: "${adviceFor(l)}"`, "power");
  if (n === 10) c.log(`${name} has started doing things on its own: it practises your skills while you sleep.`, "power");
  if (n >= 10) {
    const low = l.abilities
      .filter((a) => a.lv < 10 && a.id !== id && abilityDef(a.id)?.kind === "skill")
      .sort((a, b) => a.lv - b.lv || a.id.localeCompare(b.id))[0];
    if (low) xpAb(c, low.id, 6);
  }
}

// ------------------------------------------------------------ devour or absorb

/** After beating a foe whose skill you could take: devour them for it, or absorb it and let them go. Never drawn by chance. */
export const DEVOUR_EVENT: LifeEvent = {
  id: "devour",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    {
      id: "absorb",
      label: (c) => `Absorb ${skillName(c)} and let ${c.data.foe} go`,
      run: (c) => {
        const id = String(c.data.skill);
        gainAb(c, id, `You drew ${skillName(c)} out of ${c.data.foe} and let them go.`, 1);
        c.l.flags.absorbed = (c.l.flags.absorbed ?? 0) + 1;
        karma(c, 2);
      },
    },
    {
      id: "devour",
      label: (c) => `Devour ${c.data.foe}: take ${skillName(c)} whole`,
      run: (c) => {
        const id = String(c.data.skill);
        gainAb(c, id, `You devoured ${c.data.foe}, and ${skillName(c)} is yours.`, 3);
        c.l.flags.absorbed = (c.l.flags.absorbed ?? 0) + 1;
        c.l.flags.devoured = (c.l.flags.devoured ?? 0) + 1;
        karma(c, -8);
        mark(c, "wrath");
      },
    },
    { id: "release", label: (c) => `Let ${c.data.foe} go with it`, run: (c) => (karma(c, 1), c.log(`You left ${c.data.foe} what was theirs.`, "good")) },
  ],
};

const skillName = (c: Ctx) => abilityDef(String(c.data.skill))?.name ?? "it";

/** Ask the devour-or-absorb question, if nothing else is waiting. Returns false if it couldn't be asked. */
export function askDevour(c: Ctx, foe: string, skill: string): boolean {
  if (c.l.pending) return false;
  const name = abilityDef(skill)?.name ?? skill;
  c.ask(
    "devour",
    `${foe} lies beaten, and you can feel ${name} in them. Take it whole and they won't get up again; draw it out slowly and they live.`,
    [
      { id: "absorb", label: `Absorb ${name} and let ${foe} go` },
      { id: "devour", label: `Devour ${foe}: take ${name} whole` },
      { id: "release", label: `Let ${foe} go with it` },
    ],
    { foe, skill },
  );
  return true;
}
