// Kakusei Life: what a soul keeps from its world's underworld, its heaven,
// its outer god and the last unmaking (realms.ts, since 0.37). Data only, so
// the skill list can load it without the realm rules.
import type { AbilityDef } from "./skills.ts";

export const UNDER_WALKER: AbilityDef = {
  id: "under-walker",
  name: "Underworld-Walker",
  kind: "trait",
  rarity: "legendary",
  blurb: "You walked a world's underworld alive, all the way down, and came back up. Each underworld you rule adds a level.",
  combat: "Nothing below frightens you: you take less from every blow, and more so at the end.",
  life: "Curses, sickness and poison find less to hold on to.",
  limit: "The living feel the cold on you: people warm to you a little slower.",
  counter: "It hardens you against harm, not against being outpaced: be faster.",
  fx: { taken: 0.05, desperate: 0.05 },
  lx: { resist: 0.08, bond: -0.03 },
  from: ["realm"],
};

export const HEAVEN_CLIMBER: AbilityDef = {
  id: "heaven-climber",
  name: "Heaven-Climber",
  kind: "trait",
  rarity: "legendary",
  blurb: "You climbed a world's heaven alive, to its top, and stood before the one who keeps it. Each heaven you climb adds a level.",
  combat: "A little of the heaven's light stays on you: a ward each fight, and you mend as you go.",
  life: "You heal faster, and the people you love stay well longer.",
  limit: "You keep a tithe for the heavens: a little less money every year.",
  counter: "Its ward breaks under many small hits: strike often, not hard.",
  fx: { ward: 10, regen: 1 },
  lx: { heal: 0.1, care: 0.1, money: -3 },
  from: ["realm"],
};

export const OUTER_MARK: AbilityDef = {
  id: "outer-mark",
  name: "Outer Mark",
  kind: "trait",
  rarity: "mythic",
  blurb: "You fought the god outside a world and won. It left its mark on you: you're a little outside every world now. Each outer god adds a level.",
  combat: "Hits that come from outside the story: they go through guards and wards.",
  life: "Every world's ceiling sits a little looser on you: you learn faster.",
  limit: "The worlds feel you leaning on their walls: more trouble finds you.",
  counter: "It goes through guards, not through distance: keep out of its reach.",
  fx: { pierce: 0.1, dealt: 0.05 },
  lx: { learn: 0.05, trouble: 0.1 },
  from: ["realm"],
};

export const ALL_GOD: AbilityDef = {
  id: "god-of-all-worlds",
  name: "God of All Worlds",
  kind: "trait",
  rarity: "mythic",
  blurb: "Your soul has unmade every world there is, one by one, and made them all again. It is the god of all of them, whichever one it's born in.",
  combat: "Every world's weight at once: presence, harder hits and a ward, in any world.",
  life: "Every world knows you: you learn faster, you're luckier, and you heal.",
  limit: "There's nothing left above you to aim for. Some days that's the heaviest thing of all: a little mood is lost every year.",
  counter: "It's everything at once, and so it's slow to change: keep changing how you fight.",
  fx: { presence: 10, dealt: 0.08, ward: 15 },
  lx: { learn: 0.1, luck: 0.1, heal: 0.05, mood: -1 },
  from: ["unmaking"],
  soul: true,
};

export const REALM_SKILLS: AbilityDef[] = [UNDER_WALKER, HEAVEN_CLIMBER, OUTER_MARK, ALL_GOD];
