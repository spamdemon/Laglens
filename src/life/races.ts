// Kakusei Life: peoples and bloodlines. Every people has a gift that grows with
// race training and can wake into something stronger; children of two peoples
// (or two worlds) are hybrids with both gifts and a little more.
import type { Life, Race, World, WorldId } from "./core.ts";
import { WORLDS } from "./worlds/index.ts";

export interface Blood {
  /** The gift every one of this people is born with. */
  gift: string;
  /** How the people train it. */
  train: string;
  /** What it can wake into at level 10, and what that takes. */
  awaken?: { into: string; needs: string; test: (l: Life) => boolean };
}

const human: Blood = {
  gift: "human-spark",
  train: "Push past what a human body should take, then a little more.",
  awaken: { into: "indomitable", needs: "Any Will awake, or rank 6 in your world", test: (l) => l.will.awake.length > 0 || l.best.tier >= 6 },
};

/** Keyed "world/race". Any human not listed gets the human spark. */
export const BLOODS: Record<string, Blood> = {
  "tenka/star": { gift: "brink-surge", train: "Spar until you nearly drop, then go again: your people come back stronger." },
  "tenka/green": {
    gift: "regrowth",
    train: "Meditate under a waterfall and feel each cell knit.",
    awaken: { into: "elder-sap", needs: "Age 60 and stillness 60", test: (l) => l.age >= 60 && l.skills.stillness >= 60 },
  },
  "sands/dune": {
    gift: "dune-legs",
    train: "Race the wind over the dunes at noon.",
    awaken: { into: "sandstorm-stride", needs: "Shift 60", test: (l) => l.skills.shift >= 60 },
  },
  "shore/soul": {
    gift: "soul-years",
    train: "Let your soul's weight settle, a little more each day.",
    awaken: { into: "soul-tide", needs: "Presence 40", test: (l) => l.presence >= 40 },
  },
  "grey/hungry": { gift: "predator-hunger", train: "Feed, and learn to hold the hunger on a short leash.", awaken: { into: "undying-blood", needs: "Ten wins", test: (l) => l.wins >= 10 } },
  "grimoire/elder": {
    gift: "elder-blood",
    train: "Sing to the old trees until they answer.",
    awaken: { into: "high-elder", needs: "Spirit 70", test: (l) => l.stats.spirit >= 70 },
  },
  "grimoire/stone": {
    gift: "stone-bones",
    train: "Sleep in the deep caves and let the mountain teach you.",
    awaken: { into: "mountain-heart", needs: "Body 70", test: (l) => l.stats.body >= 70 },
  },
  "capital/cursed": {
    gift: "curse-blooded",
    train: "Sit with the family curse and learn its name.",
    awaken: { into: "curse-binder", needs: "Control 55", test: (l) => l.stats.control >= 55 },
  },
  "wilds/wild": {
    gift: "wild-blood",
    train: "Live a season in the deep forest with no tools.",
    awaken: { into: "pack-lord", needs: "A keen sense at 50", test: (l) => Math.max(...Object.values(l.senses)) >= 50 },
  },
  "heroes/shaped": {
    gift: "shaped-body",
    train: "Train the parts of you no gym has equipment for.",
    awaken: { into: "iron-hide", needs: "Body 60", test: (l) => l.stats.body >= 60 },
  },
  "valleys/kin": {
    gift: "kin-bond",
    train: "Run the hills with your animal partner until you move as one.",
    awaken: { into: "beast-fusion", needs: "Shift 50 and a keen nose", test: (l) => l.skills.shift >= 50 && l.senses.nose >= 30 },
  },
  "shore/living": human,
  "grimoire/orc": { gift: "orc-blood", train: "Haul stone with the war band and wrestle at the fire.", awaken: { into: "war-chief", needs: "Ten wins", test: (l) => l.wins >= 10 } },
  "grimoire/gnome": { gift: "gnome-wit", train: "Take something apart and put it back better.", awaken: { into: "deep-tinker", needs: "Mind 70", test: (l) => l.stats.mind >= 70 } },
  "wilds/giant": { gift: "giant-frame", train: "Carry a felled tree up the mountain and back.", awaken: { into: "jotun-blood", needs: "Body 80", test: (l) => l.stats.body >= 80 } },
  "shore/mer": { gift: "sea-blood", train: "Swim the deep tides until your lungs forget the air.", awaken: { into: "tide-caller", needs: "Spirit 65", test: (l) => l.stats.spirit >= 65 } },
  "tenka/oni": { gift: "oni-horns", train: "Swing the iron club a thousand times at the waterfall.", awaken: { into: "great-oni", needs: "Twenty wins", test: (l) => l.wins >= 20 } },
  "valleys/tengu": { gift: "tengu-wings", train: "Fly the peaks at dawn and spar with the mountain wind.", awaken: { into: "great-tengu", needs: "Control 65 and fight sense 50", test: (l) => l.stats.control >= 65 && l.skills.fightiq >= 50 } },
  "lantern/fox": { gift: "fox-tails", train: "Hold a glamour from dusk to dawn without letting it slip.", awaken: { into: "many-tailed", needs: "Age 100", test: (l) => l.age >= 100 } },
};

/** New peoples added to worlds that were human-only. */
export const NEW_RACES: Partial<Record<WorldId, Race[]>> = {
  grimoire: [
    { id: "elder", name: "Elves", blurb: "The forest's old people: long-lived, deep in mana and close to the gods. Iron stings them.", weight: 0.12, lifespan: 420, mature: 25 },
    { id: "stone", name: "Dwarves", blurb: "The mountain's people: short, broad, bones like granite, and an ear for the seams in the rock.", weight: 0.1, lifespan: 230, mature: 20 },
  ],
  valleys: [{ id: "kin", name: "Kin clan", blurb: "A clan born with an animal partner and a beast's nose.", weight: 0.14, lifespan: 78 }],
  capital: [{ id: "cursed", name: "Curse-blooded", blurb: "A family whose blood carries an old curse, and resists new ones.", weight: 0.12, lifespan: 76 }],
  wilds: [{ id: "wild", name: "Wildfolk", blurb: "Beast-blooded people from the deep forests.", weight: 0.12, lifespan: 90 }],
  heroes: [{ id: "shaped", name: "Shaped", blurb: "People whose gift reshaped their body: scales, horns, tails.", weight: 0.18, lifespan: 85 }],
  grey: [{ id: "hungry", name: "Hungry one", blurb: "One of the hungry: stronger, faster, and always hungry.", weight: 0, lifespan: 150 }],
};

export function bloodOf(world: WorldId, race: string): Blood {
  const [wid, id] = qualify(world, race);
  return BLOODS[`${wid}/${id}`] ?? human;
}

/** "elder" or "tenka:star": a race id seen from `home`. */
const qualify = (home: WorldId, part: string): [WorldId, string] => {
  const i = part.indexOf(":");
  return i < 0 ? [home, part] : [part.slice(0, i) as WorldId, part.slice(i + 1)];
};

export const isHybrid = (race: string) => race.includes("+");

/** The two halves of a hybrid, as [world, race]. */
export function halves(home: WorldId, race: string): [WorldId, string][] {
  return race.split("+").slice(0, 2).map((p) => qualify(home, p));
}

function findRace(world: WorldId, id: string): Race | undefined {
  return WORLDS.find((w) => w.id === world)?.races.find((r) => r.id === id);
}

/** A race, hybrids included: a blend of both peoples. */
export function resolveRace(w: World, race: string): Race {
  if (!isHybrid(race)) {
    const [wid, id] = qualify(w.id, race);
    return findRace(wid, id) ?? w.races.find((r) => r.id === race) ?? w.races[0];
  }
  const [a, b] = halves(w.id, race).map(([wid, id]) => findRace(wid, id) ?? w.races[0]);
  const cross = halves(w.id, race).some(([wid]) => wid !== w.id);
  return {
    id: race,
    name: a.id === b.id ? a.name : `${a.name.replace(/ (folk|clan|one)$/i, "")}-${b.name.replace(/ (folk|clan|one)$/i, "")} ${cross ? "worldborn" : "hybrid"}`,
    blurb: `Half ${a.name.toLowerCase()}, half ${b.name.toLowerCase()}${cross ? ", from two worlds" : ""}.`,
    weight: 0,
    lifespan: Math.round((a.lifespan + b.lifespan) / 2),
    mature: Math.max(a.mature ?? 16, b.mature ?? 16),
  };
}

/** True when every half of this race id is a real people somewhere. */
export function raceExists(home: WorldId, race: string): boolean {
  const parts = race.split("+");
  if (parts.length > 2 || !race) return false;
  return parts.every((p) => {
    const [wid, id] = qualify(home, p);
    return findRace(wid, id) !== undefined;
  });
}

/** The race id a child of these two parents has. */
export function childRace(home: WorldId, mine: string, theirs: string | undefined, theirWorld: WorldId | undefined): string {
  if (!theirs) return mine;
  const other = theirWorld && theirWorld !== home ? `${theirWorld}:${theirs}` : theirs;
  if (isHybrid(mine)) return mine;
  if (other === mine) return mine;
  return `${mine}+${other}`;
}

/** Gifts a person of this race is born with. */
export function raceGifts(home: WorldId, race: string): string[] {
  if (!isHybrid(race)) {
    const [wid, id] = qualify(home, race);
    return [bloodOf(wid, id).gift];
  }
  const hs = halves(home, race);
  const gifts = hs.map(([wid, id]) => bloodOf(wid, id).gift);
  gifts.push("hybrid-vigor");
  if (hs.some(([wid]) => wid !== home)) gifts.push("twin-currents");
  return [...new Set(gifts)];
}
