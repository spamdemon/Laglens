// Kakusei Life: one ladder for every world. Each world rates power on its own
// scale (a master in one world can be a beginner in another), so universal
// power is a life's rating times its world's scale, times what its soul has
// gathered over past lives. Champions of every world wait at the Crossroads as
// echoes. Every name here is Kakusei's own.
import type { StyleId } from "./styles.ts";
import type { Champion, Life, WorldId } from "./core.ts";

/** How far a world's ladder reaches, compared with the others. */
export const SCALE: Record<WorldId, number> = {
  tenka: 10,
  shore: 3.2,
  valleys: 2.6,
  capital: 2.6,
  grimoire: 2.4,
  sands: 2,
  wilds: 1.6,
  heroes: 1.5,
  lantern: 0.9,
  grey: 0.85,
};

/** What kind of power a world's people and foes use, for counters. */
export const WORLD_TAGS: Record<WorldId, string[]> = {
  valleys: ["energy", "vein"],
  shore: ["energy", "soul"],
  sands: ["energy", "magic"],
  tenka: ["energy", "ki"],
  grey: ["flesh"],
  lantern: ["steel"],
  capital: ["energy", "curse"],
  wilds: ["energy", "aura"],
  grimoire: ["energy", "magic"],
  heroes: ["gift"],
};

/** Extra tags a world's monsters can have, with their odds. */
export const FOE_EXTRA: Record<WorldId, [string, number][]> = {
  valleys: [["illusion", 0.25], ["poison", 0.15]],
  shore: [["regen", 0.3], ["soul", 1]],
  sands: [["illusion", 0.15], ["light", 0.15]],
  tenka: [["regen", 0.1]],
  grey: [["regen", 0.7], ["flesh", 1]],
  lantern: [["demon", 1], ["night", 1], ["regen", 0.8], ["illusion", 0.15], ["poison", 0.1]],
  capital: [["curse", 1], ["regen", 0.2], ["illusion", 0.2]],
  wilds: [["beast", 0.6], ["poison", 0.15]],
  grimoire: [["illusion", 0.15], ["light", 0.1], ["ice", 0.15]],
  heroes: [["regen", 0.1], ["illusion", 0.1], ["fire", 0.15]],
};

export interface Rank {
  id: string;
  name: string;
  at: number;
  blurb: string;
}
export const RANKS: Rank[] = [
  { id: "F", name: "F", at: 0, blurb: "Ordinary people." },
  { id: "E", name: "E", at: 30, blurb: "Trained: stronger than any ordinary person." },
  { id: "D", name: "D", at: 60, blurb: "A real fighter." },
  { id: "C", name: "C", at: 120, blurb: "A veteran; most worlds' soldiers stop here." },
  { id: "B", name: "B", at: 250, blurb: "An elite. Towns are glad you're on their side." },
  { id: "A", name: "A", at: 500, blurb: "A master. Can hold a city against an army." },
  { id: "S", name: "S", at: 1000, blurb: "One of the strongest of a world." },
  { id: "SS", name: "SS", at: 2000, blurb: "A legend. Mountains move when you fight." },
  { id: "SSS", name: "SSS", at: 4000, blurb: "A walking disaster for any world but the strongest." },
  { id: "cataclysm", name: "Cataclysm", at: 8000, blurb: "Ends nations; changes maps." },
  { id: "worldbreaker", name: "Worldbreaker", at: 16000, blurb: "Could crack a planet." },
  { id: "beyond", name: "Beyond", at: 32000, blurb: "Past any ladder: gods and what gods fear." },
  { id: "heaven-splitter", name: "Heaven-Splitter", at: 64000, blurb: "Splits the sky. The gods know your name." },
  { id: "star-eater", name: "Star-Eater", at: 128000, blurb: "Swallows stars; the Far Reaches' masters live here." },
  { id: "law-breaker", name: "Law-Breaker", at: 256000, blurb: "A world's laws bend around you, not you around them." },
  { id: "outside", name: "Outside the Story", at: 512000, blurb: "Above the page itself: the Margin's own." },
];

export function rankOf(power: number): Rank {
  let r = RANKS[0];
  for (const x of RANKS) if (power >= x.at) r = x;
  return r;
}
export const rankIndex = (power: number) => RANKS.indexOf(rankOf(power));

/** What the soul adds: every life lived makes the next a little stronger. */
export const soulMult = (l: Pick<Life, "soul">) => 1 + (l.soul?.power ?? 0) / 200;

export const universalOf = (world: WorldId, rating: number, soul = 1) => rating * SCALE[world] * soul;

/** The strongest each world can hold (tier 10) and its gods, on the one ladder. */
export const ceiling = (w: WorldId) => ({ top: universalOf(w, 1299), divine: universalOf(w, 1800) });

const CHAMPIONS: Record<WorldId, Omit<Champion, "power">[]> = {
  valleys: [
    { id: "valleys-0", name: "Kesa of the Long Bridge", title: "Bridge Warden", blurb: "Has held the valley bridge for thirty years with a staff and a smile.", rank: 0, tags: ["energy", "vein"], abilities: ["binding-seal", "calm-heart"] },
    { id: "valleys-1", name: "Hanzo Mirrorhand", title: "The Quiet Blade", blurb: "Nobody has ever seen him arrive. Plenty have seen him leave.", rank: 1, tags: ["energy", "vein", "illusion"], abilities: ["mimicry", "shadow-meld"] },
    { id: "valleys-2", name: "The First Weaver", title: "Who Braided the Valleys", blurb: "The one who first taught people to braid their Vein into forms.", rank: 2, tags: ["energy", "vein"], abilities: ["origin-gate", "prison-seal"] },
  ],
  shore: [
    { id: "shore-0", name: "Warden Oyuki", title: "Keeper of the Lake Gate", blurb: "Polite, patient, and has never let a wraith past her gate.", rank: 0, tags: ["energy", "soul"], abilities: ["soul-anchor", "duelist"] },
    { id: "shore-1", name: "Gendai the Weighing Blade", title: "Judge of the Shore", blurb: "His soul is so heavy the floor creaks when he stands.", rank: 1, tags: ["energy", "soul"], abilities: ["sovereign-aura", "weapon-bond"] },
    { id: "shore-2", name: "The Ferryman", title: "First Soul", blurb: "Rowed the first soul across. Still rowing.", rank: 2, tags: ["energy", "soul"], abilities: ["ghostwalker", "ashen-rebirth"] },
  ],
  sands: [
    { id: "sands-0", name: "Rashid Sevenrings", title: "Lamp-Master of the Bazaar", blurb: "Every ring on his fingers holds a bound mote-spirit.", rank: 0, tags: ["energy", "magic"], abilities: ["storage-seal", "golden-tongue"] },
    { id: "sands-1", name: "Queen Ilsabet of the Glass Dunes", title: "Sand Sovereign", blurb: "She turned an invading army into a field of glass.", rank: 1, tags: ["energy", "magic", "light"], abilities: ["sovereign-aura", "storm-crowned"] },
    { id: "sands-2", name: "The Tablet-Keeper", title: "Voice of the First Kings", blurb: "A scribe who learned every word of creation.", rank: 2, tags: ["energy", "magic"], abilities: ["thousand-year-mind", "void-step"] },
  ],
  tenka: [
    { id: "tenka-0", name: "Old Master Bairo", title: "Keeper of the Stone Gate", blurb: "Looks like a kind grandfather. Isn't, in a fight.", rank: 0, tags: ["energy", "ki"], abilities: ["bottomless-lungs", "calm-heart"] },
    { id: "tenka-1", name: "Rokka the Silver Fist", title: "Strongest Under Heaven", blurb: "A star-born who has never once lost a fair fight.", rank: 1, tags: ["energy", "ki"], abilities: ["star-furnace", "heros-heart"] },
    { id: "tenka-2", name: "The Veiled Sky-Judge", title: "Arbiter of Heaven", blurb: "Comes down from the clouds when the world grows too loud, and leaves it quieter.", rank: 2, tags: ["energy", "ki"], abilities: ["origin-gate", "stilled-moment"] },
  ],
  grey: [
    { id: "grey-0", name: "Inspector Hale Brenner", title: "Bureau Inspector", blurb: "Carries a lamp whose light shows what is hungry in a room.", rank: 0, tags: ["steel"], abilities: ["weapon-bond", "battle-hardened"] },
    { id: "grey-1", name: "The Host Below", title: "Master of the Lower Wards", blurb: "Throws the finest parties in the city. Not every guest goes home.", rank: 1, tags: ["flesh", "regen"], abilities: ["devourer", "regrowth"] },
    { id: "grey-2", name: "Warden Isolde", title: "The Bureau's Last Line", blurb: "No hungry one she has hunted has ever been seen again.", rank: 2, tags: ["steel"], abilities: ["edge-of-eternity", "iron-heart"] },
  ],
  lantern: [
    { id: "lantern-0", name: "Sergeant Kotetsu", title: "Gold Lantern", blurb: "Lost an arm in his first year. Still hunts every night.", rank: 0, tags: ["steel"], abilities: ["dawnfire", "iron-heart"] },
    { id: "lantern-1", name: "Mistress Hotaru", title: "Lantern-Captain", blurb: "Her breath form burns like a kiln at full heat.", rank: 1, tags: ["steel"], abilities: ["sunlit", "bottomless-lungs"] },
    { id: "lantern-2", name: "The Hollow Bell", title: "Lord of the Long Night", blurb: "A demon nobody has seen, only heard: its toll empties villages.", rank: 2, tags: ["demon", "night", "regen"], abilities: ["undying-blood", "abyssal-maw"] },
  ],
  capital: [
    { id: "capital-0", name: "Teacher Uzume", title: "Senior Exorcist", blurb: "Teaches first-years to bind small curses with string and salt.", rank: 0, tags: ["energy", "curse"], abilities: ["curse-binder", "spirit-sight"] },
    { id: "capital-1", name: "Saigo of the Seven Bells", title: "The Bell-Ringer", blurb: "When his bells ring, curses fall asleep where they stand.", rank: 1, tags: ["energy", "curse"], abilities: ["void-step", "truth-sight"] },
    { id: "capital-2", name: "The Unburied Grudge", title: "Old Spite", blurb: "A thousand years of human malice with a single will.", rank: 2, tags: ["energy", "curse", "regen"], abilities: ["calamity-core", "devourer"] },
  ],
  wilds: [
    { id: "wilds-0", name: "Hunter Pell", title: "Guild Tracker", blurb: "Tracks things nobody else can find, for a fee.", rank: 0, tags: ["energy", "aura"], abilities: ["predators-gaze", "beast-speaker"] },
    { id: "wilds-1", name: "Mother Vash", title: "Head of the Rope-Makers", blurb: "Her aura knots around anything, alive or not, and holds.", rank: 1, tags: ["energy", "aura", "poison"], abilities: ["shadow-meld", "poison-lore"] },
    { id: "wilds-2", name: "The Old Pathfinder", title: "Oldest Hunter", blurb: "Walked every road on the map, then made new ones.", rank: 2, tags: ["energy", "aura"], abilities: ["stilled-moment", "warlord"] },
  ],
  grimoire: [
    { id: "grimoire-0", name: "Captain Brannoc", title: "Captain of the Road Wardens", blurb: "Keeps the king's roads clear of anything with teeth.", rank: 0, tags: ["energy", "magic"], abilities: ["war-blessing", "storm-body"] },
    { id: "grimoire-1", name: "Archmagus Seliane", title: "Keeper of the Royal Tower", blurb: "Her tome has more pages than the royal library.", rank: 1, tags: ["energy", "magic", "light"], abilities: ["living-library", "sovereign-aura"] },
    { id: "grimoire-2", name: "The Null King", title: "Ruler Without Mana", blurb: "Born with nothing; carved a kingdom out of magic-eating stone.", rank: 2, tags: ["steel"], abilities: ["hollow-reservoir", "spell-eater"] },
  ],
  heroes: [
    { id: "heroes-0", name: "Ironclad Becka", title: "Harbour Guardian", blurb: "Her gift makes her heavier the more people she protects.", rank: 0, tags: ["gift"], abilities: ["iron-hide", "heros-heart"] },
    { id: "heroes-1", name: "Captain Zenith", title: "First Shield of the City", blurb: "Has caught a falling bridge twice. Has never once been late.", rank: 1, tags: ["gift"], abilities: ["stockpile", "warlord"] },
    { id: "heroes-2", name: "The Pawnbroker", title: "Lender of Gifts", blurb: "Lends people power. Nobody has ever paid back the interest.", rank: 2, tags: ["gift", "regen"], abilities: ["abyssal-maw", "mirror-soul"] },
  ],
};

/**
 * Since 0.36 every champion fights one way, with its own moves (styles.ts): you can see both before you go in, and
 * the fight plays it. Moves are drawn from their world's orders, elements and kinds.
 */
export const CHAMPION_KIT: Record<string, { style: StyleId; moves: string[] }> = {
  "valleys-0": { style: "fortress", moves: ["order-ink-house", "el-earth-skin", "el-earth-pillar", "thread-snare"] },
  "valleys-1": { style: "trickster", moves: ["mirage", "el-shadow-step", "el-shadow-eclipse", "line-mirage-eye-2"] },
  "valleys-2": { style: "sovereign", moves: ["thread-snare", "el-wood-roots", "el-light-ray", "line-thread-eyes-3"] },
  "shore-0": { style: "counter", moves: ["order-warden-corps", "el-frost-mirror", "el-water-needle", "soul-weight"] },
  "shore-1": { style: "onslaught", moves: ["soul-weight", "order-retinue", "el-metal-cleave", "heavy-hand"] },
  "shore-2": { style: "executioner", moves: ["order-ferrymen", "line-ferry-gaze-3", "el-water-drown", "el-water-flood"] },
  "sands-0": { style: "trickster", moves: ["order-caravan-league", "spell-bolt", "el-wind-feather", "el-fire-kindling"] },
  "sands-1": { style: "storm", moves: ["order-glass-scholars", "el-fire-furnace", "el-wind-scythe", "el-earth-shift"] },
  "sands-2": { style: "sovereign", moves: ["el-star-glance", "el-void-word", "order-sun-guard", "el-void-gap"] },
  "tenka-0": { style: "counter", moves: ["order-crane-school", "order-mountain-school", "energy-blast", "el-wind-feather"] },
  "tenka-1": { style: "onslaught", moves: ["order-ring-brotherhood", "energy-blast", "nova-fist", "el-thunder-step"] },
  "tenka-2": { style: "executioner", moves: ["held-second", "el-thunder-crown", "el-light-noon", "energy-blast"] },
  "grey-0": { style: "hunter", moves: ["order-bureau", "el-light-glint", "steel-flurry", "el-metal-cleave"] },
  "grey-1": { style: "trickster", moves: ["order-ring-syndicate", "gnash", "knit-flesh", "taste-take"] },
  "grey-2": { style: "executioner", moves: ["order-bureau", "steel-flurry", "el-metal-spine", "el-metal-edges"] },
  "lantern-0": { style: "onslaught", moves: ["order-lantern-order", "order-bellforge", "steel-flurry", "el-fire-kindling"] },
  "lantern-1": { style: "storm", moves: ["order-lantern-order", "el-fire-spiral", "el-fire-furnace", "el-fire-lance"] },
  "lantern-2": { style: "sovereign", moves: ["grave-wail", "hellfire", "knit-flesh", "el-shadow-moonless"] },
  "capital-0": { style: "fortress", moves: ["order-exorcist-college", "thread-snare", "el-earth-skin", "el-light-halo"] },
  "capital-1": { style: "counter", moves: ["order-alley-duelists", "order-exorcist-college", "grave-wail", "el-void-word"] },
  "capital-2": { style: "storm", moves: ["spite-curse", "hellfire", "grave-wail", "el-shadow-moonless"] },
  "wilds-0": { style: "hunter", moves: ["order-hunters-guild", "order-harbour-crews", "maul", "el-wind-breeze"] },
  "wilds-1": { style: "hunter", moves: ["thread-snare", "venom-bite", "el-wood-roots", "el-shadow-bind"] },
  "wilds-2": { style: "sovereign", moves: ["order-pit-fighters", "aura-strike", "held-second", "el-star-falling"] },
  "grimoire-0": { style: "onslaught", moves: ["order-iron-gate", "order-long-road", "tome-lightning-5", "spell-bolt"] },
  "grimoire-1": { style: "sovereign", moves: ["order-ninth-bell", "tome-light-5", "tome-light-6", "tome-light-7"] },
  "grimoire-2": { style: "counter", moves: ["tome-null-1", "tome-null-3", "tome-null-5", "tome-null-6"] },
  "heroes-0": { style: "fortress", moves: ["order-guardian-agencies", "iron-hide", "el-earth-fist", "gift-surge"] },
  "heroes-1": { style: "onslaught", moves: ["order-night-patrol", "gift-surge", "smite", "el-wind-vacuum"] },
  "heroes-2": { style: "trickster", moves: ["order-support-workshops", "gift-surge", "mirage", "taste-take"] },
};

/** A champion's universal power: the gatekeeper, the champion, and whatever sits above. */
export function champions(w: WorldId): Champion[] {
  const at = [760, 1250, 1750];
  return CHAMPIONS[w].map((c) => ({ ...c, ...CHAMPION_KIT[c.id], power: Math.round(universalOf(w, at[c.rank])) }));
}
let all: Champion[] | undefined;
export const ALL_CHAMPIONS = (): Champion[] => (all ??= (Object.keys(CHAMPIONS) as WorldId[]).flatMap(champions));
export const championWorld = (id: string) => id.split("-")[0] as WorldId;

/** Travellers met at the Crossroads. */
export const TRAVELLERS: string[] = [
  "a wandering swordswoman with a mask of red lacquer",
  "a scholar carrying a library on his back",
  "a hunter whose shadow moves first",
  "a monk who hasn't spoken in forty years",
  "a twin pair who fight as one",
  "a smiling merchant with very sharp coins",
  "a knight in armour from no world you know",
  "a child who is clearly much older than a child",
  "a beast-tamer riding something with too many legs",
  "a singer whose voice cuts stone",
];

/** Things sold at the Crossroads market, for a price. */
export const CROSSROADS_STOCK = ["storm-body", "life-siphon", "spell-eater", "stockpile", "regrowth", "soul-anchor", "void-step", "fate-thread", "star-furnace", "ashen-rebirth", "origin-gate", "worldwalker"];
