// Kakusei Life: a map of every world (since 0.27). Each world has its five
// towns (places.ts) and five wild places between them: forests, ruins, lairs.
// Out in the wilds you can explore (money, scrolls, hidden places, an ambush)
// or hunt (a fight on that ground, harder the deeper the danger). The ground
// counts in a turn-based fight (battle.ts TERRAIN). Every name is Kakusei's own.
import type { ActionDef, Ctx, Foe, Life, WorldId } from "./core.ts";
import { PLACES } from "./places.ts";
import { BEAST_MOVES, learnMove, moveDef } from "./moves.ts";

export type SpotKind = "town" | "wild" | "ruin" | "lair" | "shrine" | "water";

export interface Spot {
  id: string;
  name: string;
  kind: SpotKind;
  /** Where it sits on the map, 0 to 100 each way. */
  x: number;
  y: number;
  /** 1 (safe-ish) to 6 (don't). */
  danger: number;
  terrain: string;
  blurb: string;
  /** A town's place id (travel there with the town's own action). */
  place?: string;
  /** What lives there, for hunts. */
  foe?: string;
  /** Moves that can be found or learned there. */
  finds?: string[];
}

const W = (id: string, name: string, kind: SpotKind, x: number, y: number, danger: number, terrain: string, blurb: string, foe: string, finds: string[] = []): Spot => ({ id, name, kind, x, y, danger, terrain, blurb, foe, finds });

/** Each world's wild places. */
export const WILDS: Record<WorldId, Spot[]> = {
  valleys: [
    W("whisper-cedars", "Whispering Cedars", "wild", 12, 62, 2, "forest", "Old trees that pass on what they hear.", "a cedar wolf", ["maul", "thread-snare"]),
    W("foxfire-marsh", "Foxfire Marsh", "water", 52, 48, 3, "dark", "Blue lights over black water. Some of them follow you.", "a marsh spirit", ["mirage", "grave-wail"]),
    W("broken-dam", "The Broken Dam", "ruin", 86, 18, 3, "ruin", "An old clan's dam, burst in a war nobody remembers.", "a deserter", ["steel-flurry"]),
    W("thunder-gorge", "Thunder Gorge", "wild", 62, 82, 4, "mountain", "Storms live here all year.", "a thunder hawk", ["energy-blast", "heavy-hand"]),
    W("nameless-cave", "The Nameless Cave", "lair", 26, 90, 5, "dark", "Nobody who went to the bottom came back to name it.", "the thing in the cave", ["spite-curse", "knit-flesh"]),
  ],
  shore: [
    W("salt-flats", "The Salt Flats", "wild", 14, 66, 2, "desert", "White ground to the edge of the sky.", "a salt crab", ["iron-hide"]),
    W("wreck-reef", "Wreck Reef", "water", 50, 46, 3, "sea", "Ships go down here every winter.", "a reef shark", ["gnash", "maul"]),
    W("lighthouse", "The Dead Lighthouse", "ruin", 84, 16, 3, "ruin", "Its lamp went out a century ago. Something lit it last week.", "a wrecker", ["steel-flurry"]),
    W("gull-cliffs", "Gull Cliffs", "wild", 64, 84, 4, "mountain", "Sheer rock and screaming birds.", "a cliff raider", ["aura-strike"]),
    W("drowned-gate", "The Drowned Gate", "lair", 24, 88, 5, "sea", "A gate on the sea floor. It opens at low tide.", "the gatekeeper below", ["soul-weight", "venom-bite"]),
  ],
  sands: [
    W("dune-sea", "The Dune Sea", "wild", 14, 60, 2, "desert", "Waves of sand that move overnight.", "a dune jackal", ["maul"]),
    W("scorpion-wells", "Scorpion Wells", "water", 52, 50, 3, "desert", "The only water for a week, and everything knows it.", "a giant scorpion", ["venom-bite", "iron-hide"]),
    W("glass-waste", "The Glass Waste", "wild", 86, 20, 4, "desert", "Sand burned to glass by something that fell from the sky.", "a glass golem", ["iron-hide", "energy-blast"]),
    W("kings-tomb", "Tomb of the Nine Kings", "ruin", 62, 80, 4, "ruin", "Nine kings, nine curses, one door.", "a tomb guardian", ["spite-curse", "spell-bolt"]),
    W("worm-hollow", "Sandworm Hollow", "lair", 26, 90, 5, "desert", "The ground breathes here.", "the great worm", ["gnash", "maul"]),
  ],
  tenka: [
    W("bamboo-rise", "Bamboo Rise", "wild", 12, 58, 2, "forest", "A thousand steps through green light.", "a mountain bandit", ["aura-strike"]),
    W("starfall-plateau", "Starfall Plateau", "wild", 52, 44, 3, "mountain", "Rocks from the sky lie where they landed, still warm.", "a meteor-hard brute", ["energy-blast", "iron-hide"]),
    W("dragon-spine", "Dragon Spine Peaks", "wild", 86, 16, 4, "mountain", "The air is too thin to think. Good for training.", "a peak hermit", ["energy-blast", "heavy-hand"]),
    W("old-ring", "The Old Ring", "ruin", 64, 82, 3, "ruin", "A tournament ring from three eras ago, cracked in half.", "a ring ghost", ["steel-flurry"]),
    W("bottomless-crater", "The Bottomless Crater", "lair", 26, 92, 6, "mountain", "Something landed here and dug down.", "the crater's tenant", ["gift-surge", "energy-blast"]),
  ],
  grey: [
    W("rain-alleys", "The Rain Alleys", "wild", 14, 60, 2, "city", "It always rains here. Nobody asks why.", "a street hunter", ["gnash"]),
    W("freight-yard", "The Old Freight Yard", "ruin", 50, 46, 3, "ruin", "Rusted cars, broken lights, things moving between them.", "a scavenger", ["steel-flurry", "gnash"]),
    W("fog-canal", "Fog Canal", "water", 84, 18, 3, "dark", "The water's black and the fog doesn't lift.", "a canal stalker", ["venom-bite"]),
    W("deep-tunnels", "The Deep Tunnels", "wild", 64, 84, 4, "dark", "Under the city there's another one.", "a tunnel feeder", ["knit-flesh", "maul"]),
    W("butchery", "The Butchery", "lair", 24, 90, 5, "dark", "Ask nobody what it was. Everyone knows.", "the butcher", ["maul", "knit-flesh"]),
  ],
  lantern: [
    W("wisteria-path", "Wisteria Path", "wild", 12, 62, 2, "forest", "Purple flowers the night things won't cross.", "a lost hunter", ["thread-snare"]),
    W("moonless-woods", "The Moonless Woods", "wild", 52, 48, 4, "dark", "Even on a full moon, it's dark in here.", "a night-eater", ["knit-flesh", "maul"]),
    W("snow-pass", "Snow Pass", "wild", 86, 18, 3, "mountain", "Snow to your waist and tracks that aren't yours.", "a frost demon", ["spite-curse"]),
    W("empty-manor", "The Empty Manor", "ruin", 62, 80, 4, "ruin", "Rooms that move when you're not looking.", "a drum-house master", ["mirage", "thread-snare"]),
    W("thousand-doors", "The Hall of a Thousand Doors", "lair", 26, 90, 6, "dark", "Every door opens on another hall.", "a moon-eyed lord", ["knit-flesh", "hellfire"]),
  ],
  capital: [
    W("shrine-hill", "Shrine Hill", "shrine", 14, 60, 2, "shrine", "A hundred small shrines, most of them still kept.", "a grudge wisp", ["grave-wail"]),
    W("night-cemetery", "The Night Cemetery", "wild", 50, 46, 3, "dark", "The lanterns are lit by nobody.", "a grave grudge", ["spite-curse", "grave-wail"]),
    W("sealed-tunnel", "The Sealed Tunnel", "ruin", 84, 18, 4, "ruin", "Talismans on every wall. Some have burned.", "a sealed grudge", ["spite-curse"]),
    W("empty-ward", "The Empty Ward", "ruin", 64, 82, 4, "dark", "An old hospital the city pretends isn't there.", "a nurse that isn't", ["soul-weight", "mirage"]),
    W("grudge-pit", "The Pit of Grudges", "lair", 24, 90, 6, "dark", "Every grudge in the capital drains down here.", "the pit's oldest grudge", ["spite-curse", "soul-weight"]),
  ],
  wilds: [
    W("grass-trail", "The Long Grass", "wild", 12, 60, 2, "forest", "Grass taller than you. Something moves in it.", "a grass panther", ["maul"]),
    W("beast-ravine", "Beast Ravine", "wild", 52, 46, 3, "mountain", "Every beast in the region drinks here.", "a ravine bear", ["maul", "iron-hide"]),
    W("mist-jungle", "The Mist Jungle", "wild", 86, 18, 4, "forest", "Plants that eat, beasts that think.", "a jungle chimera", ["venom-bite", "thread-snare"]),
    W("hunter-lodge", "The Old Hunters' Lodge", "ruin", 64, 82, 3, "ruin", "Trophies on the walls. Some are hunters.", "a lodge keeper", ["aura-strike", "steel-flurry"]),
    W("abyss-rift", "The Abyss Rift", "lair", 24, 90, 6, "dark", "The map ends here. The world doesn't.", "a rift beast", ["gnash", "maul"]),
  ],
  grimoire: [
    W("witch-wood", "Witch Wood", "wild", 12, 60, 3, "forest", "The trees whisper spells, badly.", "a hedge witch", ["spell-bolt", "spite-curse"]),
    W("crystal-caves", "The Crystal Caves", "wild", 52, 48, 3, "dark", "Mana grows here like moss.", "a crystal drake", ["spell-bolt", "iron-hide"]),
    W("old-kings-dungeon", "Dungeon of the Old Kings", "ruin", 86, 16, 4, "ruin", "Floors and floors, and treasure on every one.", "a dungeon knight", ["steel-flurry", "spell-bolt"]),
    W("sky-bridge", "The Sky Bridge", "wild", 64, 82, 3, "mountain", "A stone bridge between two mountains, and no railing.", "a wind spirit", ["spell-bolt"]),
    W("demon-gate", "The Demon Gate", "lair", 24, 90, 6, "dark", "The gate's shut. It's been knocking.", "a gate demon", ["hellfire", "spite-curse"]),
  ],
  heroes: [
    W("rooftops", "The Rooftops", "wild", 14, 58, 2, "city", "Where patrols run and thieves wait.", "a rooftop thief", ["gift-surge"]),
    W("old-docks", "The Old Docks", "water", 50, 46, 3, "sea", "Shipping containers, smuggling, the odd monster.", "a dock boss", ["gift-surge", "iron-hide"]),
    W("abandoned-lab", "The Abandoned Lab", "ruin", 84, 18, 4, "ruin", "Someone made monsters here. Some are still in the tanks.", "a lab creature", ["knit-flesh", "gift-surge"]),
    W("training-site", "The Disaster Site", "ruin", 64, 82, 2, "ruin", "A training ground built to look like the end of the world.", "a training robot", ["steel-flurry"]),
    W("villain-den", "The Villains' Den", "lair", 24, 90, 5, "dark", "Everyone knows it's there. Nobody goes in.", "a villain lieutenant", ["gift-surge", "energy-blast"]),
  ],
};

/** Where each town sits: the hidden one at the far corner. */
const TOWN_AT: [number, number][] = [
  [28, 34],
  [46, 14],
  [70, 38],
  [40, 68],
  [90, 64],
];

/** Every spot on a world's map, towns first. */
export function mapOf(w: WorldId): Spot[] {
  const towns: Spot[] = PLACES[w].map((p, i) => ({
    id: `town:${p.id}`,
    name: p.name,
    kind: "town",
    x: TOWN_AT[i % 5][0],
    y: TOWN_AT[i % 5][1],
    danger: 1,
    terrain: "city",
    blurb: p.blurb,
    place: p.id,
  }));
  return [...towns, ...WILDS[w]];
}

/** Roads between spots: each to its two nearest. */
export function roadsOf(w: WorldId): [string, string][] {
  const all = mapOf(w);
  const out = new Set<string>();
  for (const a of all) {
    const near = all
      .filter((b) => b !== a)
      .sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))
      .slice(0, 2);
    for (const b of near) out.add([a.id, b.id].sort().join("|"));
  }
  return [...out].map((x) => x.split("|") as [string, string]);
}

export const spotDef = (w: WorldId, id: string) => mapOf(w).find((s) => s.id === id);

/** A foe of this spot's danger, on this world's ladder. */
function spotFoe(c: Ctx, s: Spot): Foe {
  const base = Math.max(1, Math.min(10, s.danger * 1.5 + (c.rand() < 0.3 ? 1 : 0)));
  const foe = c.foe(Math.round(base), "beast", s.foe);
  foe.tags = [...new Set([...(foe.tags ?? []), s.kind === "lair" ? "beast" : "beast"])];
  if (s.finds?.length) foe.moves = [...new Set([...(foe.moves ?? []), ...s.finds])];
  return foe;
}

/** Explore and Hunt in each wild place (the Map tab). */
export function mapActions(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  const old = (a: number) => (l.age >= a ? true : `From age ${a}`);
  for (const s of WILDS[w.id]) {
    list.push({
      id: `spot:explore:${s.id}`,
      group: "world",
      label: `Explore ${s.name}`,
      blurb: `${s.blurb} Danger ${s.danger} of 6. Money, scrolls, hidden places, or trouble.`,
      cost: 1,
      can: () => old(s.danger >= 4 ? 15 : 12),
      run: (cc) => explore(cc, s),
    });
    list.push({
      id: `spot:hunt:${s.id}`,
      group: "fight",
      label: `Hunt in ${s.name}`,
      blurb: `Fight ${s.foe} on its own ground (${s.terrain}). Danger ${s.danger} of 6.`,
      cost: 1,
      can: () => old(s.danger >= 4 ? 16 : 13),
      run: (cc) => hunt(cc, s),
    });
  }
  return list;
}

function seen(l: Life, s: Spot) {
  const k = `spot:${s.id}`;
  if (!l.found.includes(k)) l.found.push(k);
}

function explore(c: Ctx, s: Spot) {
  const { l, w } = c;
  seen(l, s);
  const roll = c.rand();
  if (roll < 0.32) {
    const n = Math.round(s.danger * (8 + c.rand() * 20));
    l.money += n;
    c.log(`You searched ${s.name} and found ${n} ${w.currency} on someone who didn't make it out.`, "good");
  } else if (roll < 0.5 && s.finds?.length) {
    const id = c.pick(s.finds);
    const m = moveDef(id);
    if (m && !(l.moves?.learned ?? []).includes(id) && c.chance(0.45 + l.stats.mind / 400)) {
      learnMove(l, id);
      c.log(`In ${s.name} you found a scroll, half rotted, that teaches ${m.name}. You worked it out. It's one of your moves now.`, "power");
    } else c.log(`You found tracks in ${s.name}: whatever lives here fights with ${m?.name ?? "something you've never seen"}.`);
  } else if (roll < 0.62) {
    const hidden = (PLACESOF(w.id) ?? []).find((p) => p.hidden && !l.found.includes(`place:${p.id}`));
    if (hidden && s.danger >= 3) {
      l.found.push(`place:${hidden.id}`);
      c.log(`Past ${s.name} you found the way to ${hidden.name}. It's on your map now.`, "power");
    } else {
      l.skills.fightiq = Math.min(100, l.skills.fightiq + 1);
      c.log(`You learned the ground of ${s.name}: where to stand, where not to (fight sense +1).`);
    }
  } else if (roll < 0.8) {
    c.log(`Something in ${s.name} had been watching you.`, "bad");
    const foe = spotFoe(c, s);
    const r = c.fight(foe, { lethal: 0.15 + s.danger * 0.05, ambush: true, terrain: s.terrain, title: `Ambushed in ${s.name}` });
    if (r.won) {
      const n = Math.round(s.danger * 12);
      l.money += n;
      c.log(`You beat off ${foe.name} and took what it guarded: ${n} ${w.currency}.`, "good");
    }
  } else {
    l.stats.spirit = Math.min(100, l.stats.spirit + 1);
    c.log(`${s.name} was quiet. You sat a while and came back a little clearer (spirit +1).`);
  }
}

function hunt(c: Ctx, s: Spot) {
  const { l, w } = c;
  seen(l, s);
  const foe = spotFoe(c, s);
  c.log(`You went hunting in ${s.name}.`);
  const r = c.fight(foe, { lethal: 0.1 + s.danger * 0.06, terrain: s.terrain, rounds: 6, title: `Hunt: ${foe.name}` });
  if (r.won) {
    const n = Math.round(s.danger * (14 + c.rand() * 16));
    l.money += n;
    l.renown = Math.min(100, l.renown + Math.ceil(s.danger / 2));
    l.flags.hunts = (l.flags.hunts ?? 0) + 1;
    c.log(`You brought back proof of ${foe.name}: ${n} ${w.currency}, and people heard (renown +${Math.ceil(s.danger / 2)}).`, "good");
  }
}

const PLACESOF = (w: WorldId) => PLACES[w];

/** Beast moves anyone can find out in the wilds. */
export const WILD_MOVES = BEAST_MOVES.map((m) => m.id);
