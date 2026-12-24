// Kakusei Life: what a soul keeps from a world it unmade. Data only, so the
// skill list can load it without the unmaking rules.
import type { AbilityDef } from "./skills.ts";

export const WORLD_ASH: AbilityDef = {
  id: "world-ash",
  name: "Ash of an Unmade World",
  kind: "trait",
  rarity: "mythic",
  blurb: "You ended a world you'd outgrown, and kept what was left of it. Each world you unmake adds a level.",
  combat: "A world's weight behind every blow: presence and harder hits, more for each level.",
  life: "You learn quicker, as if a whole world's memory were behind you.",
  limit: "Nobody who knows what you did trusts you: people warm to you slower.",
  fx: { presence: 4, dealt: 0.04 },
  lx: { learn: 0.05, bond: -0.05 },
  from: ["unmaking"],
  soul: true,
};
