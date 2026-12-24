// Kakusei Life: family names. Every family name has a rarity, from common to
// mythical, and a small gift its children are born with. Most come from the
// world's everyday names; a few old houses in each world are rarer. A name is
// only ever inherited or born into: it's never sold, there are no codes and no
// rolls to buy. Every name and gift here is Kakusei's own.
import type { Rarity, WorldId } from "./core.ts";
import type { AbilityDef } from "./skills.ts";

export type NameRarity = Exclude<Rarity, "unique">;
export const NAME_RARITIES: NameRarity[] = ["common", "uncommon", "rare", "epic", "legendary", "mythic"];

/** The old houses of each world: rarer than its everyday names. */
export const HOUSES: Record<WorldId, { epic: string; legendary: string; mythic: string }> = {
  tenka: { epic: "Hoshizora", legendary: "Amakaze", mythic: "Tenkyū" },
  capital: { epic: "Shikigawa", legendary: "Yasakaya", mythic: "Shiragiku" },
  grey: { epic: "Nagisawa", legendary: "Yoizuki", mythic: "Yomigaeri" },
  grimoire: { epic: "Aldermere", legendary: "Valcourt", mythic: "Starhollow" },
  heroes: { epic: "Hikarizaka", legendary: "Takamine", mythic: "Seiryō" },
  lantern: { epic: "Tomoshibi", legendary: "Kagaribi", mythic: "Akebono" },
  sands: { epic: "al-Qamar", legendary: "Ibn Sahra", mythic: "al-Nujum" },
  shore: { epic: "Kiritani", legendary: "Yūgiri", mythic: "Tsukinose" },
  valleys: { epic: "Kazamaki", legendary: "Hanakage", mythic: "Shiramine" },
  wilds: { epic: "Larkspur", legendary: "Ashmantle", mythic: "Dawnfell" },
};

/** The chance at birth of being born into one of the old houses instead. */
export const HOUSE_ODDS: Record<"epic" | "legendary" | "mythic", number> = { epic: 0.02, legendary: 0.005, mythic: 0.002 };

const gift = (rarity: NameRarity, id: string, name: string, blurb: string, combat: string, life: string, fx: AbilityDef["fx"], lx: AbilityDef["lx"], limit = "None: it's only a little help."): AbilityDef => ({
  id: `name-${id}`,
  name,
  kind: "trait",
  rarity,
  blurb,
  combat: combat === "None." ? "Nothing in a fight." : combat,
  life: life === "None." ? "Nothing outside a fight." : life,
  limit,
  fx,
  lx,
  from: ["family"],
});

/** Gifts by rarity. A name's gift is fixed: the same name always gives the same gift. */
export const NAME_GIFTS: Record<NameRarity, AbilityDef[]> = {
  common: [
    gift("common", "steady-hands", "Steady Hands", "A family of careful workers.", "None.", "Control training gives 3% more.", {}, { gain: { control: 0.03 } }),
    gift("common", "strong-backs", "Strong Backs", "A family that carries things.", "None.", "Body training gives 3% more.", {}, { gain: { body: 0.03 } }),
    gift("common", "quick-wits", "Quick Wits", "A family that reads.", "None.", "Study gives 3% more.", {}, { gain: { mind: 0.03 } }),
    gift("common", "warm-hearth", "Warm Hearth", "A family that laughs at dinner.", "None.", "Your mood is a little better every year.", {}, { mood: 1 }),
    gift("common", "thrifty", "Thrifty", "A family that wastes nothing.", "None.", "1 more money a year.", {}, { money: 1 }),
    gift("common", "hardy", "Hardy Stock", "A family that rarely sees a doctor.", "None.", "Two more years of life.", {}, { life: 2 }),
  ],
  uncommon: [
    gift("uncommon", "keen-eyes", "Keen-Eyed Line", "Your family spots things.", "You see through hiding a little better (+8%).", "Fewer ambushes catch you.", { sense: 0.08 }, { safe: 0.03 }),
    gift("uncommon", "long-lived", "Long-Lived Line", "Your grandparents are still around.", "None.", "Five more years of life.", {}, { life: 5 }),
    gift("uncommon", "old-coin", "Old Coin", "There was money in your family once, and some is left.", "None.", "2 more money a year.", {}, { money: 2 }),
    gift("uncommon", "sure-footed", "Sure-Footed Line", "No one in your family trips.", "3% more dodging.", "None.", { dodge: 0.03 }, {}),
    gift("uncommon", "good-blood", "Good Blood", "Your family heals fast.", "None.", "You heal 8% faster.", {}, { heal: 0.08 }),
  ],
  rare: [
    gift("rare", "iron-line", "Iron Line", "A family of soldiers.", "You take 5% less damage.", "None.", { taken: 0.05 }, {}),
    gift("rare", "scholar-line", "Scholar's Line", "A family of teachers and scribes.", "None.", "Reading is 10% quicker and techniques come 5% faster.", {}, { read: 0.1, tech: 0.05 }),
    gift("rare", "lucky-line", "Lucky Line", "Things tend to work out for your family.", "None.", "8% more good fortune.", {}, { luck: 0.08 }),
    gift("rare", "fighting-line", "Fighting Line", "A family of brawlers.", "You hit 5% harder.", "None.", { dealt: 0.05 }, {}),
  ],
  epic: [
    gift("epic", "storied", "Storied House", "Your family's name is in the old songs.", "Your presence weighs 10% more.", "Bonds grow 5% faster.", { presence: 0.1 }, { bond: 0.05 }, "People expect a lot of you."),
    gift("epic", "unbowed", "Unbowed House", "Your family has never once surrendered.", "Fear can't touch you, and +2 health a round below 40.", "None.", { steady: true, rally: 2 }, {}, "You don't know how to give in, even when you should."),
    gift("epic", "gifted", "Gifted House", "Talent runs in your family.", "None.", "All training gives 4% more.", {}, { gain: { body: 0.04, spirit: 0.04, control: 0.04, mind: 0.04 } }, "Your family's rivals keep an eye on you."),
  ],
  legendary: [
    gift("legendary", "founders", "Founders' Blood", "Your family helped found the land you live in.", "Your presence weighs 15% more and you hit 5% harder.", "3 more money a year, and doors open for you.", { presence: 0.15, dealt: 0.05 }, { money: 3 }, "Old enemies of your house are still around."),
    gift("legendary", "oathkeepers", "Oathkeepers", "Your family has kept its word for a thousand years.", "You take 8% less damage, and fear can't touch you.", "Friends never betray you.", { taken: 0.08, steady: true }, { nobetray: true }, "Breaking a promise hurts you more than anyone."),
  ],
  mythic: [
    gift("mythic", "star-marked", "Star-Marked House", "Your family is in a story older than the world's ranks.", "8% harder hits, 8% less taken, and your presence weighs 15% more.", "All training gives 6% more, and good fortune follows you.", { dealt: 0.08, taken: 0.08, presence: 0.15 }, { gain: { body: 0.06, spirit: 0.06, control: 0.06, mind: 0.06 }, luck: 0.1 }, "Every ambitious soul in the world wants your name for their own children."),
  ],
};

export const ALL_NAME_GIFTS = NAME_RARITIES.flatMap((r) => NAME_GIFTS[r]);

const hash = (s: string) => {
  let h = 0x811c9dc5;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return h >>> 0;
};

/** How rare a family name is. Everyday names are common, uncommon or rare; the old houses are more. */
export function nameRarity(family: string): NameRarity {
  for (const h of Object.values(HOUSES)) {
    if (h.mythic === family) return "mythic";
    if (h.legendary === family) return "legendary";
    if (h.epic === family) return "epic";
  }
  const n = hash(family.trim().toLowerCase()) % 100;
  return n < 60 ? "common" : n < 88 ? "uncommon" : "rare";
}

/** The gift a family name gives its children. */
export function nameGift(family: string): AbilityDef | undefined {
  if (!family.trim()) return undefined;
  const pool = NAME_GIFTS[nameRarity(family)];
  return pool[hash(`gift:${family.trim().toLowerCase()}`) % pool.length];
}

/** At birth: sometimes a child is born into one of the old houses instead. `roll` is 0 to 1. */
export function houseFor(world: WorldId, roll: number): string | undefined {
  const h = HOUSES[world];
  if (!h) return undefined;
  if (roll < HOUSE_ODDS.mythic) return h.mythic;
  if (roll < HOUSE_ODDS.mythic + HOUSE_ODDS.legendary) return h.legendary;
  if (roll < HOUSE_ODDS.mythic + HOUSE_ODDS.legendary + HOUSE_ODDS.epic) return h.epic;
  return undefined;
}

export const NAME_RARITY_NAME: Record<NameRarity, string> = { common: "Common", uncommon: "Uncommon", rare: "Rare", epic: "Epic", legendary: "Legendary", mythic: "Mythical" };
