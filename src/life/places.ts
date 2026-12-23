// Kakusei Life: places. Every world has towns with libraries, shops, engravers,
// shrines, arenas and trainers, and one hidden place. Libraries hold technique
// manuals, skill books and rune patterns, and somewhere in each world two
// hidden books wait for whoever finds them. All of it is laid out the same way
// every time (from the world and the place), so it can be learned.
import type { Item, Life, Rarity, Slot, TechDef, World, WorldId } from "./core.ts";
import { ABILITIES, abilityDef, RUNES, type AbilityDef } from "./skills.ts";

export type Service = "library" | "shop" | "engraver" | "shrine" | "arena" | "trainer";
export const SERVICE_NAME: Record<Service, string> = { library: "Library", shop: "Shop", engraver: "Engraver", shrine: "Shrine", arena: "Arena", trainer: "Trainer" };

export interface Place {
  id: string;
  name: string;
  blurb: string;
  services: Service[];
  /** Found only by searching libraries, or by rank 6 in your world. */
  hidden?: boolean;
}

const P = (id: string, name: string, blurb: string, services: Service[], hidden?: boolean): Place => ({ id, name, blurb, services, ...(hidden ? { hidden } : {}) });

export const PLACES: Record<WorldId, Place[]> = {
  valleys: [
    P("mistfall", "Mistfall Village", "Your village, hidden in the cedar mist.", ["library", "shop", "trainer", "shrine"]),
    P("cedar-pass", "Cedar Pass", "A border outpost where shinobi trade news and blows.", ["arena", "shop", "engraver"]),
    P("ink-archive", "The Ink Archive", "Scrolls stacked to the ceiling, some sealed shut.", ["library", "engraver"]),
    P("river-market", "River Market", "Boats, stalls and a shrine to the river god.", ["shop", "shrine"]),
    P("ash-hollow", "Ash Hollow", "A burned-out clan village. Some of its scrolls survived.", ["library"], true),
  ],
  shore: [
    P("outer-districts", "The Outer Districts", "Poor streets, kind people, and a lot of fights.", ["shop", "shrine", "arena"]),
    P("academy", "The Warden School", "Where souls learn to guard the Shore.", ["library", "trainer"]),
    P("court", "The High Court of the Shore", "The great houses and the wardens' halls.", ["library", "engraver", "arena"]),
    P("ferry", "Ferry Landing", "Where new souls arrive, confused.", ["shop", "shrine"]),
    P("sunken-archive", "The Sunken Archive", "A library under the lake, sealed for nine hundred years.", ["library"], true),
  ],
  sands: [
    P("bazaar", "Grand Bazaar of Qadim", "A thousand stalls under a thousand awnings.", ["shop", "engraver", "shrine"]),
    P("oasis", "Palm Oasis", "Shade, water, and an old teacher who never leaves it.", ["trainer", "shrine"]),
    P("glass-library", "The Glass Library", "Books kept behind glass to save them from the sand.", ["library"]),
    P("sun-pit", "The Sun Pit", "An arena dug into the desert floor.", ["arena", "shop"]),
    P("buried-city", "The Buried City", "A city the dunes swallowed, still full of tablets.", ["library"], true),
  ],
  tenka: [
    P("farm-village", "Farm Village", "Fields, a well, and kids who want to fly.", ["shop", "shrine"]),
    P("dojo-hill", "Dojo Hill", "Six schools on one hill, all rivals.", ["trainer", "arena"]),
    P("west-capital", "Jade Gate City", "The big city: libraries, workshops and noodle stalls.", ["library", "shop", "engraver"]),
    P("tournament", "The Thousand-Step Ring", "A ring at the top of a thousand steps. Every few years, the strongest climb them.", ["arena"]),
    P("hermit-isle", "The Cloud Monastery", "A monastery above the clouds with a library nobody visits.", ["library", "trainer"], true),
  ],
  grey: [
    P("ward-twenty", "Canal Row", "Your neighbourhood. Quiet, until it isn't.", ["shop", "shrine"]),
    P("bureau", "Bureau Headquarters", "Where investigators train and file their reports.", ["library", "trainer", "engraver"]),
    P("old-cafe", "The Lamplit Mission", "A mission where the hungry are fed without anyone getting hurt.", ["library", "shop"]),
    P("ring", "The Underground Ring", "Fights for money in a flooded car park.", ["arena"]),
    P("sealed-stacks", "The Sealed Stacks", "The Bureau's forbidden files.", ["library"], true),
  ],
  lantern: [
    P("charcoal-village", "Woodcutters' Hamlet", "A mountain hamlet of woodcutters and beekeepers.", ["shop", "shrine"]),
    P("order-estate", "Lantern Order Estate", "Where hunters train and rest between nights.", ["trainer", "library"]),
    P("smith-village", "Bellforge", "A valley of smiths who forge night-steel to a bell's note.", ["engraver", "shop"]),
    P("night-market", "The Night Market", "A market that only opens after dark, if you dare.", ["arena", "shop"]),
    P("fire-shrine", "The Kiln Shrine", "A shrine where the oldest breath songs are kept.", ["library", "shrine"], true),
  ],
  capital: [
    P("old-streets", "Old Capital Streets", "Crowded streets where curses breed.", ["shop", "shrine"]),
    P("school", "The Exorcists' College", "Students learn to bind curses, one knot at a time.", ["library", "trainer"]),
    P("clan-compound", "Clan Compound", "Old walls, old techniques, old grudges.", ["library", "engraver"]),
    P("alley-duels", "Back-alley Duels", "Where curse users settle things.", ["arena"]),
    P("grudge-vault", "The Grudge Vault", "Where the clans hid what they feared.", ["library"], true),
  ],
  wilds: [
    P("farm-town", "Farming Town", "Wheat, windmills and a road nobody takes.", ["shop", "shrine"]),
    P("guild-hall", "Hunter's Guild Hall", "Bounties, books and bragging.", ["library", "trainer", "arena"]),
    P("port", "Harbour Port", "Ships to everywhere, and smugglers to anywhere.", ["shop", "engraver"]),
    P("sky-arena", "The Cliff Pits", "Fighting pits cut into a sea cliff, deeper for the braver.", ["arena"]),
    P("dark-shore", "The Fog Coast", "Where every map ends, and the old guild journals begin.", ["library"], true),
  ],
  grimoire: [
    P("market-town", "Market Town", "Stalls, a chapel and a lot of gossip.", ["shop", "shrine"]),
    P("royal-library", "The Royal Library", "Every tome the kingdom ever owned, more or less.", ["library"]),
    P("barracks", "Knight Squad Barracks", "Training yards for every squad.", ["trainer", "arena"]),
    P("rune-street", "Rune Forge Street", "Engravers, smiths and spell-shops.", ["engraver", "shop"]),
    P("forbidden-stacks", "The Forbidden Stacks", "A locked wing of the library with no door.", ["library"], true),
  ],
  heroes: [
    P("downtown", "Downtown", "Shops, trains and a hospital.", ["shop", "shrine"]),
    P("academy", "The Guardian School", "Where gifted kids learn to protect people.", ["library", "trainer"]),
    P("agency-row", "Agency Row", "Hero agencies and their sparring rooms.", ["arena", "shop"]),
    P("tech-district", "Tech District", "Support gear workshops.", ["engraver", "shop"]),
    P("collector-vault", "The Pawnbroker's Ledger Room", "A hidden room of debts, contracts and lent gifts.", ["library"], true),
  ],
};

export const placesOf = (w: WorldId) => PLACES[w];
export const placeOf = (l: Pick<Life, "world" | "place">) => PLACES[l.world].find((p) => p.id === l.place) ?? PLACES[l.world][0];
export const canVisit = (l: Life, p: Place) => !p.hidden || (l.found ?? []).includes(`place:${p.id}`) || l.best.tier >= 6;

/** A small fixed hash: the same input, the same number, everywhere. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ------------------------------------------------------------------ books

export type BookKind = "tech" | "skill" | "rune" | "hidden";
export interface Book {
  id: string;
  title: string;
  kind: BookKind;
  /** A technique id, a skill id or a rune id. */
  gives: string;
  rarity: Rarity;
  /** How much reading it takes. */
  pages: number;
  place: string;
}

const PREFIX: Record<WorldId, string> = {
  valleys: "Scroll of",
  shore: "Notes on",
  sands: "Tablet of",
  tenka: "Master's Notes:",
  grey: "Field File:",
  lantern: "Hunter's Notes:",
  capital: "Clan Record:",
  wilds: "Guidebook:",
  grimoire: "Tome of",
  heroes: "Handbook:",
};

const HIDDEN: Record<WorldId, [string, string][]> = {
  valleys: [["The Ninth Hand Scroll", "void-step"], ["The Sealer's Last Ledger", "life-seal"]],
  shore: [["Diary of the First Captain", "ashen-rebirth"], ["A Ledger of Weighed Souls", "fate-thread"]],
  sands: [["The Tablet of Unspoken Names", "inner-scribe"], ["Star-Map of the Buried Kings", "star-furnace"]],
  tenka: [["The Monastery's Last Breathing Notes", "origin-gate"], ["Diary of a Star-born Exile", "devourer"]],
  grey: [["A Recipe Book from the Lower Wards", "devourer"], ["A Warden's Field Manual", "life-seal"]],
  lantern: [["The Oldest Kiln Song", "ashen-rebirth"], ["Notes on the Long Night", "fate-thread"]],
  capital: [["The Grudge Ledger", "curse-binder"], ["The Unwritten Barrier", "void-step"]],
  wilds: [["The Old Pathfinder's Journal", "inner-scribe"], ["A Map of the Fog Coast", "spell-eater"]],
  grimoire: [["The Tome with No Title", "origin-gate"], ["Seliane's Lost Treatise", "star-furnace"]],
  heroes: [["The Pawnbroker's Ledger", "devourer"], ["Zenith's Training Diary", "stockpile"]],
};

const PAGES: Record<Rarity, number> = { common: 40, uncommon: 70, rare: 110, epic: 170, legendary: 240, mythic: 320, unique: 320 };
const TECH_RARITY: Partial<Record<TechDef["kind"], Rarity>> = { art: "uncommon", advanced: "rare", affinity: "uncommon" };

const libraries = (w: WorldId) => PLACES[w].filter((p) => p.services.includes("library") && !p.hidden);

function bookAbility(d: AbilityDef, w: WorldId): boolean {
  if (!d.from.includes("book")) return false;
  if (d.worlds && !d.worlds.includes(w)) return false;
  return ["common", "uncommon", "rare", "epic"].includes(d.rarity);
}

const cache = new Map<string, Book[]>();

/** Every book in a world, by where it's kept. */
export function booksOf(w: World): Book[] {
  const hit = cache.get(w.id);
  if (hit) return hit;
  const libs = libraries(w.id);
  const at = (key: string) => libs[hash(`${w.id}:${key}`) % libs.length].id;
  const out: Book[] = [];
  for (const t of w.techs) {
    const r = TECH_RARITY[t.kind];
    if (!r) continue;
    out.push({ id: `b:t:${t.id}`, title: `${PREFIX[w.id]} ${t.name}`, kind: "tech", gives: t.id, rarity: r, pages: PAGES[r], place: at(t.id) });
  }
  for (const d of ABILITIES.filter((x) => bookAbility(x, w.id)))
    out.push({ id: `b:s:${d.id}`, title: `${PREFIX[w.id]} ${d.name}`, kind: "skill", gives: d.id, rarity: d.rarity, pages: PAGES[d.rarity], place: at(d.id) });
  for (const r of RUNES) out.push({ id: `b:r:${r.id}`, title: `Pattern book: ${r.name}`, kind: "rune", gives: r.id, rarity: r.rarity, pages: PAGES[r.rarity] / 2, place: at(r.id) });
  const secret = PLACES[w.id].find((p) => p.hidden)!;
  HIDDEN[w.id].forEach(([title, gives], i) => {
    const d = abilityDef(gives)!;
    out.push({ id: `b:h:${w.id}:${i}`, title, kind: "hidden", gives, rarity: d.rarity, pages: PAGES[d.rarity], place: i === 0 ? secret.id : libs[hash(title) % libs.length].id });
  });
  cache.set(w.id, out);
  return out;
}

export const booksAt = (w: World, place: string) => booksOf(w).filter((b) => b.place === place);
export const bookById = (w: World, id: string) => booksOf(w).find((b) => b.id === id);
/** A hidden book shows on the shelf only once it's found. */
export const bookVisible = (l: Life, b: Book) => b.kind !== "hidden" || (l.found ?? []).includes(b.id);

// ------------------------------------------------------------------ gear

const GEAR: Record<WorldId, Record<Slot, string[]>> = {
  valleys: { weapon: ["kunai set", "ninja blade", "chain sickle"], armor: ["mesh vest", "flak jacket", "shadow cloak"], charm: ["clan headband", "seal pouch", "prayer beads"] },
  shore: { weapon: ["soul blade", "long blade", "twin short blades"], armor: ["black robe", "captain's coat", "gate-warden mail"], charm: ["paper charm", "spirit bell", "ferry coin"] },
  sands: { weapon: ["curved sword", "desert spear", "bound-spirit lamp"], armor: ["silk vest", "scale coat", "sand cloak"], charm: ["ring of motes", "oasis amulet", "glass bead"] },
  tenka: { weapon: ["iron staff", "weighted pole", "iron gauntlets"], armor: ["training gi", "weighted vest", "battle armour"], charm: ["jade bead", "hermit's charm", "sun pendant"] },
  grey: { weapon: ["relic blade", "relic spear", "bone hammer"], armor: ["bureau coat", "armoured vest", "full mask"], charm: ["ward tag", "old photograph", "coffee-bean charm"] },
  lantern: { weapon: ["dawn-steel sword", "dawn-steel axe", "throwing knives"], armor: ["order uniform", "patterned haori", "lacquer armour"], charm: ["wisteria sachet", "fire-keeper charm", "paper lantern"] },
  capital: { weapon: ["cursed blade", "chained staff", "bladed tonfa"], armor: ["school uniform", "ward-stitched coat", "clan armour"], charm: ["talisman", "cursed doll", "glass marble"] },
  wilds: { weapon: ["hunting knife", "crossbow", "war axe"], armor: ["hunter's vest", "leather coat", "aura-woven cloak"], charm: ["license tag", "lucky die", "old compass"] },
  grimoire: { weapon: ["spellsword", "oak staff", "greatsword"], armor: ["mage's robe", "knight's plate", "enchanted cloak"], charm: ["focus crystal", "mana ring", "squad badge"] },
  heroes: { weapon: ["power gauntlets", "steel batons", "support launcher"], armor: ["hero suit", "armoured suit", "reinforced cape"], charm: ["communicator", "lucky keychain", "agency badge"] },
};

const ADJ: Record<Rarity, string> = { common: "Plain", uncommon: "Fine", rare: "Masterwork", epic: "Storied", legendary: "Fabled", mythic: "Mythic", unique: "Unique" };
const POWER: Record<Rarity, number> = { common: 3, uncommon: 5, rare: 8, epic: 12, legendary: 18, mythic: 25, unique: 25 };
const SLOTS: Record<Rarity, number> = { common: 1, uncommon: 1, rare: 2, epic: 2, legendary: 3, mythic: 3, unique: 3 };
export const PRICE: Record<Rarity, number> = { common: 25, uncommon: 70, rare: 200, epic: 600, legendary: 1600, mythic: 4000, unique: 4000 };

export function makeItem(w: WorldId, slot: Slot, rarity: Rarity, n: number): Item {
  const names = GEAR[w][slot];
  const base = names[n % names.length];
  return { id: `${w}-${slot}-${rarity}-${n % names.length}`, name: `${ADJ[rarity]} ${base}`, slot, rarity, power: POWER[rarity], runes: [], slots: SLOTS[rarity] };
}

/** What a shop has this year. */
export function stock(w: WorldId, place: string, year: number): { item: Item; price: number }[] {
  const out: { item: Item; price: number }[] = [];
  const slots: Slot[] = ["weapon", "armor", "charm"];
  for (let i = 0; i < 4; i++) {
    const h = hash(`${w}:${place}:${year}:${i}`);
    const roll = (h % 1000) / 10;
    const rarity: Rarity = roll < 50 ? "common" : roll < 80 ? "uncommon" : roll < 95 ? "rare" : roll < 99.5 ? "epic" : "legendary";
    const item = makeItem(w, slots[(h >>> 10) % 3], rarity, h >>> 12);
    if (out.some((x) => x.item.id === item.id)) continue;
    out.push({ item, price: PRICE[rarity] });
  }
  return out;
}

/** Skills a trainer at this place teaches. */
export function trainerSkills(w: WorldId, place: string): AbilityDef[] {
  const pool = ABILITIES.filter((d) => d.from.includes("trainer") && (!d.worlds || d.worlds.includes(w)));
  const picked: AbilityDef[] = [];
  for (let i = 0; picked.length < 3 && i < 12; i++) {
    const d = pool[hash(`${w}:${place}:t${i}`) % pool.length];
    if (!picked.includes(d)) picked.push(d);
  }
  return picked;
}
export const TEACH_PRICE: Record<Rarity, number> = { common: 40, uncommon: 100, rare: 260, epic: 700, legendary: 1800, mythic: 4000, unique: 4000 };
export const ENGRAVE_PRICE: Record<Rarity, number> = { common: 30, uncommon: 80, rare: 220, epic: 600, legendary: 1500, mythic: 4000, unique: 4000 };

/** Runes your body can hold. */
export const bodyRuneSlots = (l: Life) => 2 + Math.floor(l.stats.control / 35);
