// Kakusei Life: karma. What you do to others is counted: helping, giving and
// healing raise it; stealing and cruelty lower it. At death each world judges
// it in its own way (see legacy.ts). Everything here is Kakusei's own.
import { clamp, type ActionDef, type Ctx, type LifeEvent } from "./core.ts";

/** Changes this life's karma, -100 to 100. */
export function karma(c: Ctx, n: number) {
  c.l.karma = clamp(Math.round((c.l.karma ?? 0) + n), -100, 100);
}

/** Counts a deed towards a Light or a Shadow (see story.ts). */
export function mark(c: Ctx, kind: "kind" | "give" | "mercy" | "honest" | "cruel" | "greed" | "wrath" | "deceit") {
  c.l.flags[`mark:${kind}`] = (c.l.flags[`mark:${kind}`] ?? 0) + 1;
}

export function karmaWord(k: number): string {
  if (k >= 60) return "Saintly";
  if (k >= 25) return "Good";
  if (k > -25) return "Balanced";
  if (k > -60) return "Dark";
  return "Wicked";
}

const HEALERS = ["field-medic", "menders-hands", "healing-touch", "green-thumb"];

/** Deeds: things you choose to do for others, or to them. */
export function deedActions(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const grown = l.age >= 10 ? true : "From age 10";
  return [
    {
      id: "deed:help",
      group: "people",
      label: "Help someone in need",
      blurb: "Carry, mend, fetch, stand up for someone. Karma up a little, and it feels good.",
      cost: 1,
      can: () => grown,
      run: (c) => {
        karma(c, 3);
        mark(c, "kind");
        c.l.stats.mood = clamp(c.l.stats.mood + 2);
        c.l.renown += 1;
        c.log(c.pick(["You helped an old man fix his roof.", "You walked a lost child home.", "You stood between a bully and the one they picked on.", "You carried water for a sick family all week."]), "good");
      },
    },
    {
      id: "deed:give",
      group: "people",
      label: "Give to those with nothing",
      blurb: `A tenth of what you have (at least 5 ${w.currency}). Karma up.`,
      cost: 1,
      can: () => (l.age < 10 ? "From age 10" : l.money < 5 ? `Needs 5 ${w.currency}` : true),
      run: (c) => {
        const gift = Math.max(5, Math.round(c.l.money * 0.1));
        c.l.money -= gift;
        karma(c, 5);
        mark(c, "give");
        c.log(`You gave ${gift} ${w.currency} away to people who needed it more.`, "good");
      },
    },
    {
      id: "deed:heal",
      group: "people",
      label: "Tend the sick for free",
      blurb: "Needs a healing skill. Karma up, and your healing grows.",
      cost: 1,
      can: () => (l.age < 12 ? "From age 12" : HEALERS.some((h) => c.ab(h) > 0) ? true : "Needs a healing skill"),
      run: (c) => {
        karma(c, 6);
        mark(c, "mercy");
        const h = HEALERS.find((x) => c.ab(x) > 0)!;
        c.xpAb(h, 10);
        c.log("You spent the season tending the sick, and asked for nothing.", "good");
      },
    },
    {
      id: "deed:steal",
      group: "people",
      label: "Steal",
      blurb: "Quick money, if you aren't caught. Karma down.",
      cost: 1,
      can: () => grown,
      run: (c) => {
        karma(c, -6);
        mark(c, "greed");
        if (c.chance(0.25 - c.l.skills.shift / 500)) {
          const fine = Math.min(c.l.money, c.int(5, 25));
          c.l.money -= fine;
          c.l.renown = Math.max(0, c.l.renown - 2);
          c.log(`You were caught stealing and paid ${fine} ${w.currency} to stay out of a cell.`, "bad");
        } else {
          const got = c.int(6, 22) + Math.round(c.l.renown / 10);
          c.l.money += got;
          c.log(`You stole ${got} ${w.currency} and no one saw.`, "bad");
        }
      },
    },
    {
      id: "deed:extort",
      group: "people",
      label: "Shake someone down",
      blurb: "Make the weak pay you. More money than stealing, and much worse karma.",
      cost: 1,
      can: () => (l.age < 14 ? "From age 14" : c.tier() < 2 ? "You'd need to be frightening first" : true),
      run: (c) => {
        karma(c, -10);
        mark(c, "cruel");
        const got = c.int(10, 30) + c.tier() * 4;
        c.l.money += got;
        c.l.renown = Math.max(0, c.l.renown - 1);
        c.log(`You made a shopkeeper pay you ${got} ${w.currency} for "protection".`, "bad");
      },
    },
  ];
}

/** Choices that come up in every world, where right and wrong both pay. */
export const MORAL_EVENTS: LifeEvent[] = [
  {
    id: "m-thief",
    ages: [14, 90],
    weight: 2,
    text: (c) =>
      c.pick([
        "You caught a ragged thief with their hand in your pocket. They beg you to let them go.",
        "A thin kid tried to run off with your bag. You caught them by the collar, and they burst into tears.",
        "You caught someone in your house at night, holding the little money you had. They beg you to let them go.",
      ]),
    choices: [
      { id: "spare", label: "Let them go", run: (c) => (karma(c, 4), mark(c, "mercy"), c.log("They ran, and didn't look back. You hope they eat tonight.", "good")) },
      { id: "guard", label: "Hand them to the guard", run: (c) => (karma(c, 1), (c.l.renown += 1)) },
      {
        id: "beat",
        label: "Teach them a lesson yourself",
        run: (c) => (karma(c, -5), mark(c, "cruel"), c.log("You left them bleeding in the gutter.", "bad")),
      },
    ],
  },
  {
    id: "m-lost-child",
    ages: [12, 90],
    weight: 2,
    text: (c) => c.pick(["A small child is crying in the market, lost.", "A little one is standing alone at the crossroads, too scared to cry.", "A child grabs your sleeve in the crowd: they can't find their mother."]),
    choices: [
      { id: "help", label: "Find their family", run: (c) => (karma(c, 4), mark(c, "kind"), (c.l.stats.mood = clamp(c.l.stats.mood + 3))) },
      { id: "walk", label: "Someone else will", run: (c) => karma(c, -1) },
    ],
  },
  {
    id: "m-wounded-foe",
    ages: [15, 90],
    weight: 1.5,
    when: (c) => c.l.wins >= 1,
    text: () => "Someone who tried to kill you once lies wounded by the road.",
    choices: [
      { id: "tend", label: "Bind their wounds", run: (c) => (karma(c, 7), mark(c, "mercy"), c.log("They stared at you the whole time. They'll remember.", "good")) },
      { id: "leave", label: "Walk past", run: () => {} },
      { id: "finish", label: "Finish it", run: (c) => (karma(c, -7), mark(c, "wrath"), c.log("It was quick. It didn't feel like justice.", "bad")) },
    ],
  },
  {
    id: "m-bribe",
    ages: [18, 90],
    weight: 1.5,
    text: (c) => `A rich stranger offers you 40 ${c.w.currency} to look the other way while they ruin a rival's family.`,
    choices: [
      { id: "take", label: "Take the money", run: (c) => (karma(c, -6), mark(c, "deceit"), (c.l.money += 40)) },
      { id: "refuse", label: "Refuse", run: (c) => (karma(c, 3), mark(c, "honest")) },
      { id: "warn", label: "Refuse, and warn the family", run: (c) => (karma(c, 6), mark(c, "honest"), c.chance(0.3) ? c.wound(1) : undefined, undefined) },
    ],
  },
  {
    id: "m-purse",
    ages: [10, 90],
    weight: 1.5,
    text: (c) => `You found a purse with 25 ${c.w.currency} in it, and a name stitched inside.`,
    choices: [
      { id: "return", label: "Return it", run: (c) => (karma(c, 5), mark(c, "honest"), (c.l.renown += 1)) },
      { id: "keep", label: "Keep it", run: (c) => (karma(c, -3), mark(c, "deceit"), (c.l.money += 25)) },
    ],
  },
];
