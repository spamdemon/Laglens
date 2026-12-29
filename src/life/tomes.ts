// Kakusei Life: the Tome Kingdom's grimoire (since 0.36). A tome takes its shape from the element its page came up
// written in at the Chapter-well: its cover, its mark, and its seven pages of spells. The first page is written the
// day you bind it; the next five as the tome writes pages by itself (two pages each, see tomeking.ts writePage); the
// seventh is the Last Page, which opens only past the kingdom's wall (walls.ts).
//
// Spells in the tome are cast from its spell slots: a slot when you bind it, one more as a knight (power 4), as
// captain-class (6), as archmage-class (8), past the Last Page, and one for gilt edges. Bound pages come into every
// fight on top of your move slots: you hold the tome in your other hand. A null-born's blank tome grows blade pages
// instead, once the null blade has woken. Every name here is Kakusei's own.
import type { Life } from "./core.ts";
import type { Move } from "./moves.ts";

export type Attr = "Fire" | "Water" | "Wind" | "Earth" | "Lightning" | "Light" | "Shadow" | "Plant" | "Ice" | "Steel" | "Null";

export interface TomeShape {
  attr: Attr;
  jp: string;
  cover: string;
  /** What's stamped on it. */
  mark: string;
}

export const TOME_SHAPES: Record<Attr, TomeShape> = {
  Fire: { attr: "Fire", jp: "炎", cover: "Red leather scorched at the corners, warm to hold.", mark: "a flame that never quite stops moving" },
  Water: { attr: "Water", jp: "水", cover: "Blue cloth that's always faintly damp.", mark: "three rings, like a drop in a still pond" },
  Wind: { attr: "Wind", jp: "風", cover: "Pale green boards; its pages flutter with no breeze.", mark: "a feather caught mid-turn" },
  Earth: { attr: "Earth", jp: "土", cover: "Brown boards as heavy as slate.", mark: "a mountain with deep roots" },
  Lightning: { attr: "Lightning", jp: "雷", cover: "Yellow, with a crack of light down the spine.", mark: "a forked bolt" },
  Light: { attr: "Light", jp: "光", cover: "White vellum that glows a little in the dark.", mark: "a sun with eight rays" },
  Shadow: { attr: "Shadow", jp: "影", cover: "Black, and hard to look at straight.", mark: "a moon with a bite out of it" },
  Plant: { attr: "Plant", jp: "木", cover: "Green boards with a living vine for a clasp.", mark: "a seed splitting open" },
  Ice: { attr: "Ice", jp: "氷", cover: "Frosted blue covers, cold to the touch all summer.", mark: "a six-pointed crystal" },
  Steel: { attr: "Steel", jp: "鋼", cover: "Iron-bound, its edges sharp enough to cut.", mark: "two crossed blades" },
  Null: { attr: "Null", jp: "無", cover: "Blank and battered: a cover nobody else would carry.", mark: "nothing at all, worn smooth" },
};

/** Pages the tome must have written before each of the first six page spells is in it (the seventh is the Last Page). */
export const PAGE_AT = [0, 2, 4, 6, 8, 10];
export const SLOTS_MAX = 6;

const T = (attr: Attr, n: number, m: Omit<Move, "school" | "tier" | "id">): Move & { attr: Attr; page: number } => ({
  id: `tome-${attr.toLowerCase()}-${n}`,
  school: "tome",
  tier: n >= 7 ? 6 : Math.min(5, 1 + Math.ceil(n / 2)),
  attr,
  page: n,
  ...m,
});

export const TOME_MOVES: (Move & { attr: Attr; page: number })[] = [
  T("Fire", 1, { name: "Spark Volley", jp: "火弾", target: "foe", power: 0.5, hits: 3, cost: 7, blurb: "Three sparks off the page, one after another." }),
  T("Fire", 2, { name: "Flame Mantle", jp: "炎衣", target: "self", cost: 7, cd: 3, ward: 12, self: [["roused", 2, 0.15]], blurb: "Wear the fire: a ward, and blows that land harder." }),
  T("Fire", 3, { name: "Burning Ring", jp: "炎輪", target: "foes", power: 0.8, cost: 10, cd: 2, on: [["burn", 2, 5]], blurb: "A ring of fire round every foe." }),
  T("Fire", 4, { name: "Ash Snare", jp: "灰縛", target: "foe", power: 0.7, cost: 10, cd: 3, on: [["stunned", 1, 0, 0.3], ["burn", 2, 4]], blurb: "Hot ash in the eyes and down the collar." }),
  T("Fire", 5, { name: "Crimson Spear", jp: "紅槍", target: "foe", power: 2.0, cost: 14, cd: 3, pierce: true, blurb: "A spear of red flame through any guard." }),
  T("Fire", 6, { name: "Phoenix Breath", jp: "鳳息", target: "self", cost: 13, cd: 5, heal: 18, self: [["regen", 2, 4]], blurb: "Burn your wounds clean: health back, and more next turn." }),
  T("Fire", 7, { name: "The Unquenched", jp: "不滅火", target: "foe", power: 2.8, cost: 18, once: true, sure: true, on: [["burn", 3, 10]], blurb: "The Last Page: a fire no water puts out. Once a fight." }),
  T("Water", 1, { name: "Water Bullet", jp: "水弾", target: "foe", power: 1.1, acc: 0.1, cost: 6, blurb: "A fist of water, fast and straight." }),
  T("Water", 2, { name: "Bubble Ward", jp: "泡壁", target: "self", cost: 7, cd: 3, ward: 16, blurb: "A bubble that blows sink into." }),
  T("Water", 3, { name: "Riptide Ring", jp: "渦輪", target: "foes", power: 0.7, cost: 10, cd: 2, on: [["slowed", 2]], blurb: "A whirlpool round every foe's feet." }),
  T("Water", 4, { name: "Prison of Rain", jp: "雨牢", target: "foe", power: 0.5, cost: 10, cd: 3, on: [["bound", 1, 0, 0.55]], blurb: "Rain that falls in bars around them." }),
  T("Water", 5, { name: "Sea Serpent's Fang", jp: "海蛇牙", target: "foe", power: 2.0, cost: 14, cd: 3, blurb: "A serpent of seawater bites once, hard." }),
  T("Water", 6, { name: "Healing Spring", jp: "癒泉", target: "self", cost: 12, cd: 4, heal: 20, blurb: "A spring wells up under you and closes your wounds." }),
  T("Water", 7, { name: "The Last Tide", jp: "終潮", target: "foes", power: 2.2, cost: 18, once: true, on: [["slowed", 3]], blurb: "The Last Page: the tide that ends every tide. Once a fight." }),
  T("Wind", 1, { name: "Wind Blade", jp: "風刃", target: "foe", power: 0.55, hits: 2, cost: 6, blurb: "Two blades of air off the page." }),
  T("Wind", 2, { name: "Tailwind", jp: "追風", target: "self", cost: 6, cd: 3, quick: true, self: [["hasted", 2]], blurb: "The wind at your back: quicker for two turns." }),
  T("Wind", 3, { name: "Whirlwind", jp: "旋風", target: "foes", power: 0.5, hits: 2, cost: 10, cd: 2, blurb: "A whirlwind through every foe, twice." }),
  T("Wind", 4, { name: "Downdraft", jp: "颪", target: "foe", power: 0.8, cost: 10, cd: 3, on: [["stunned", 1, 0, 0.3], ["slowed", 1]], blurb: "Air slammed down on them from above." }),
  T("Wind", 5, { name: "Gale Lance", jp: "疾槍", target: "foe", power: 1.9, cost: 13, cd: 3, pierce: true, blurb: "A lance of packed wind through a guard." }),
  T("Wind", 6, { name: "Eye of the Storm", jp: "嵐眼", target: "self", cost: 10, cd: 4, self: [["veil", 3, 0.25]], blurb: "Stand in the calm at the centre: hard to hit for three turns." }),
  T("Wind", 7, { name: "Sky Without End", jp: "天涯", target: "foe", power: 0.7, hits: 5, cost: 18, once: true, blurb: "The Last Page: five cuts from a sky with no edge. Once a fight." }),
  T("Earth", 1, { name: "Stone Bullet", jp: "石弾", target: "foe", power: 1.2, cost: 7, blurb: "A stone the size of a fist, thrown by the ground." }),
  T("Earth", 2, { name: "Earthen Wall", jp: "土壁", target: "self", cost: 8, cd: 3, ward: 20, self: [["guard", 1]], blurb: "A wall out of the ground: a ward, and a guard this turn." }),
  T("Earth", 3, { name: "Tremor", jp: "震", target: "foes", power: 0.6, cost: 10, cd: 2, on: [["stunned", 1, 0, 0.2]], blurb: "The ground shakes under every foe." }),
  T("Earth", 4, { name: "Sinking Ground", jp: "沈地", target: "foe", power: 0.6, cost: 10, cd: 3, on: [["slowed", 2], ["hexed", 2, 0.15]], blurb: "The ground opens to their knees." }),
  T("Earth", 5, { name: "Golem's Arm", jp: "巨腕", target: "foe", power: 2.2, cost: 14, cd: 3, charge: true, blurb: "An arm of rock as big as a house. They see it coming." }),
  T("Earth", 6, { name: "Bedrock", jp: "岩盤", target: "self", cost: 12, cd: 4, ward: 26, self: [["regen", 2, 3]], blurb: "Stand on the bedrock: a big ward, and a little health back." }),
  T("Earth", 7, { name: "The Kingdom's Foundation", jp: "国礎", target: "foes", power: 2.0, cost: 18, once: true, on: [["stunned", 1, 0, 0.5]], blurb: "The Last Page: the stone the kingdom stands on, raised. Once a fight." }),
  T("Lightning", 1, { name: "Lightning Jab", jp: "雷突", target: "foe", power: 0.9, cost: 6, quick: true, on: [["stunned", 1, 0, 0.2]], blurb: "Before they move: a jab of lightning." }),
  T("Lightning", 2, { name: "Charged Body", jp: "帯電", target: "self", cost: 7, cd: 3, self: [["hasted", 2], ["roused", 2, 0.1]], blurb: "Lightning in your limbs: quicker, and harder." }),
  T("Lightning", 3, { name: "Forked Lightning", jp: "叉雷", target: "foes", power: 0.8, cost: 10, cd: 2, blurb: "A bolt that forks to every foe." }),
  T("Lightning", 4, { name: "Paralysis Needle", jp: "麻針", target: "foe", power: 0.5, cost: 10, cd: 3, on: [["bound", 1, 0, 0.5]], blurb: "A needle of current that locks their muscles." }),
  T("Lightning", 5, { name: "Thunder Spear", jp: "雷槍", target: "foe", power: 2.1, cost: 14, cd: 3, sure: true, blurb: "A spear of lightning that can't miss." }),
  T("Lightning", 6, { name: "Flash Step", jp: "閃歩", target: "self", cost: 10, cd: 4, quick: true, self: [["elsewhere", 1]], blurb: "Gone in a flash: nothing reaches you this turn." }),
  T("Lightning", 7, { name: "The Last Thunder", jp: "終雷", target: "foe", power: 2.7, cost: 18, once: true, quick: true, on: [["stunned", 1, 0, 0.6]], blurb: "The Last Page: the thunder after which there's none. Once a fight." }),
  T("Light", 1, { name: "Light Arrow", jp: "光矢", target: "foe", power: 1.0, cost: 6, sure: true, blurb: "An arrow of light that can't miss." }),
  T("Light", 2, { name: "Shining Shield", jp: "光盾", target: "self", cost: 7, cd: 3, ward: 16, blurb: "A shield of light." }),
  T("Light", 3, { name: "Hundred Lights", jp: "百光", target: "foes", power: 0.6, cost: 10, cd: 2, sure: true, blurb: "A hundred small lights at every foe, none of them missing." }),
  T("Light", 4, { name: "Glare", jp: "眩", target: "foe", power: 0.4, cost: 9, cd: 3, on: [["stunned", 1, 0, 0.4], ["marked", 1]], blurb: "All the light at once in their eyes." }),
  T("Light", 5, { name: "Sword of Judgement", jp: "裁光剣", target: "foe", power: 2.1, cost: 14, cd: 3, pierce: true, blurb: "A sword of light that goes through any guard." }),
  T("Light", 6, { name: "Radiant Mend", jp: "輝癒", target: "self", cost: 12, cd: 4, heal: 22, blurb: "Light into every wound." }),
  T("Light", 7, { name: "Morning of the World", jp: "世界暁", target: "foes", power: 2.0, cost: 18, once: true, sure: true, on: [["hexed", 3, 0.25]], blurb: "The Last Page: the first morning there ever was. Once a fight." }),
  T("Shadow", 1, { name: "Shadow Needle", jp: "影針", target: "foe", power: 1.0, cost: 6, on: [["bleed", 2, 3]], blurb: "A needle out of your own shadow." }),
  T("Shadow", 2, { name: "Shadow Cloak", jp: "影衣", target: "self", cost: 6, cd: 3, self: [["veil", 2, 0.25]], blurb: "Wrap yourself in shade: hard to hit." }),
  T("Shadow", 3, { name: "Dark Tide", jp: "闇潮", target: "foes", power: 0.6, cost: 10, cd: 2, on: [["hexed", 2, 0.15]], blurb: "A tide of dark over every foe: their blows do less." }),
  T("Shadow", 4, { name: "Shadow Prison", jp: "影牢", target: "foe", power: 0.5, cost: 10, cd: 3, on: [["bound", 1, 0, 0.6]], blurb: "Their own shadow closes round them." }),
  T("Shadow", 5, { name: "Night Fang", jp: "夜牙", target: "foe", power: 2.0, acc: 0.15, cost: 14, cd: 3, blurb: "A fang out of the dark, hard to see coming." }),
  T("Shadow", 6, { name: "Into the Dark", jp: "入闇", target: "self", cost: 10, cd: 4, quick: true, self: [["elsewhere", 1]], blurb: "Step into the dark: nothing reaches you this turn." }),
  T("Shadow", 7, { name: "The Gate Below", jp: "冥門", target: "foe", power: 2.6, cost: 18, once: true, on: [["silenced", 2]], blurb: "The Last Page: a gate opens under them, onto somewhere very deep. Once a fight." }),
  T("Plant", 1, { name: "Seed Shot", jp: "種弾", target: "foe", power: 0.4, hits: 3, cost: 6, blurb: "Three hard seeds, fast." }),
  T("Plant", 2, { name: "Bark Armour", jp: "樹皮", target: "self", cost: 8, cd: 3, ward: 16, self: [["regen", 2, 3]], blurb: "Bark over your skin: a ward, and a little health back." }),
  T("Plant", 3, { name: "Thorn Field", jp: "茨原", target: "foes", power: 0.6, cost: 10, cd: 2, on: [["bleed", 2, 3]], blurb: "Thorns up through the ground under every foe." }),
  T("Plant", 4, { name: "Strangling Vine", jp: "絞蔓", target: "foe", power: 0.6, cost: 10, cd: 3, on: [["bound", 1, 0, 0.55], ["poison", 2, 3]], blurb: "A vine round the throat, with sap that stings." }),
  T("Plant", 5, { name: "Great Tree Crush", jp: "大樹撃", target: "foe", power: 2.1, cost: 14, cd: 3, charge: true, blurb: "A tree grows over them and comes down. They see it coming." }),
  T("Plant", 6, { name: "Blossom Mend", jp: "花癒", target: "self", cost: 12, cd: 4, heal: 18, self: [["regen", 3, 5]], blurb: "Petals on your wounds: health back now and after." }),
  T("Plant", 7, { name: "The First Tree", jp: "原樹", target: "foes", power: 1.5, drain: 0.4, cost: 18, once: true, on: [["bound", 1, 0, 0.4]], blurb: "The Last Page: the tree every forest grew from, through every foe. Once a fight." }),
  T("Ice", 1, { name: "Ice Shard", jp: "氷片", target: "foe", power: 1.0, cost: 6, on: [["slowed", 1]], blurb: "A shard of ice that stiffens where it hits." }),
  T("Ice", 2, { name: "Ice Armour", jp: "氷鎧", target: "self", cost: 8, cd: 3, ward: 18, blurb: "Armour of clear ice." }),
  T("Ice", 3, { name: "Snowstorm", jp: "吹雪", target: "foes", power: 0.6, cost: 10, cd: 2, on: [["slowed", 2]], blurb: "A snowstorm over every foe." }),
  T("Ice", 4, { name: "Frozen Coffin", jp: "氷棺", target: "foe", power: 0.5, cost: 10, cd: 3, on: [["bound", 1, 0, 0.6]], blurb: "Ice closes round them like a coffin lid." }),
  T("Ice", 5, { name: "Ice Serpent", jp: "氷蛇", target: "foe", power: 2.0, cost: 14, cd: 3, blurb: "A serpent of ice, fast and cold." }),
  T("Ice", 6, { name: "Frozen Moment", jp: "凍刻", target: "self", cost: 10, cd: 4, self: [["foresight", 2], ["counter", 1]], blurb: "Freeze the moment and look at it: see what they mean to do, and answer it." }),
  T("Ice", 7, { name: "The Long Winter", jp: "長冬", target: "foes", power: 1.6, cost: 18, once: true, on: [["bound", 1, 0, 0.6]], blurb: "The Last Page: a winter that doesn't end. Once a fight." }),
  T("Steel", 1, { name: "Iron Needles", jp: "鉄針", target: "foe", power: 0.35, hits: 4, cost: 6, blurb: "Four iron needles off the page." }),
  T("Steel", 2, { name: "Steel Skin", jp: "鋼肌", target: "self", cost: 8, cd: 3, ward: 20, blurb: "Your skin goes grey and hard." }),
  T("Steel", 3, { name: "Blade Storm", jp: "刃嵐", target: "foes", power: 0.5, hits: 2, cost: 10, cd: 2, blurb: "Blades whirling through every foe." }),
  T("Steel", 4, { name: "Chain Bind", jp: "鎖縛", target: "foe", power: 0.6, cost: 10, cd: 3, on: [["bound", 1, 0, 0.5]], blurb: "Chains off the page and round them." }),
  T("Steel", 5, { name: "Great Sword Fall", jp: "大剣落", target: "foe", power: 2.2, cost: 14, cd: 3, charge: true, pierce: true, blurb: "A sword the size of a tower, dropped. They see it coming." }),
  T("Steel", 6, { name: "Sword Garden", jp: "剣庭", target: "self", cost: 10, cd: 4, self: [["counter", 2], ["roused", 2, 0.2]], blurb: "Blades grow around you: whoever hits you is cut." }),
  T("Steel", 7, { name: "Rain of Ten Thousand Swords", jp: "万剣雨", target: "foe", power: 0.6, hits: 5, cost: 18, once: true, pierce: true, blurb: "The Last Page: every sword in the kingdom, falling. Once a fight." }),
  T("Null", 1, { name: "Spell-Cutter", jp: "斬魔", target: "foe", power: 1.2, cost: 7, strip: true, blurb: "Swing the blank blade through what they've cast: their buffs and wards come apart." }),
  T("Null", 2, { name: "Null Guard", jp: "無守", target: "self", cost: 7, cd: 3, ward: 18, self: [["guard", 1]], blurb: "Hold the blank tome up: spells come apart on it." }),
  T("Null", 3, { name: "Rebound Swing", jp: "反撃", target: "self", cost: 7, cd: 3, quick: true, self: [["counter", 2]], blurb: "Swing a spell back at whoever cast it." }),
  T("Null", 4, { name: "Blank Page Seal", jp: "白封", target: "foe", power: 0.6, cost: 10, cd: 3, on: [["silenced", 2]], blurb: "Press a blank page to them: their spells won't come." }),
  T("Null", 5, { name: "Spell-Slayer Edge", jp: "断魔刃", target: "foe", power: 2.1, cost: 14, cd: 3, pierce: true, strip: true, blurb: "The blade that cuts magic itself, through any ward." }),
  T("Null", 6, { name: "Body Beyond Mana", jp: "超身", target: "self", cost: 10, cd: 4, self: [["roused", 2, 0.25], ["hasted", 2]], blurb: "A body that never needed mana: faster and harder than any mage." }),
  T("Null", 7, { name: "The Unwritten", jp: "未記", target: "foe", power: 2.8, cost: 18, once: true, pierce: true, on: [["silenced", 2]], blurb: "The Last Page of a blank tome: what slept behind it, swinging with you. Once a fight." }),
];

const BY = new Map(TOME_MOVES.map((m) => [m.id, m]));
export const tomeMove = (id: string) => BY.get(id);

type TomeLife = Pick<Life, "traits" | "flags" | "affinity" | "world">;

/** The tome's attribute: a null-born's is Null once the blade has woken; a mage's is their element at the well. */
export function tomeAttr(l: TomeLife): Attr | undefined {
  if (!l.traits.includes("tome")) return undefined;
  if (l.flags.noEnergy) return l.traits.includes("null-blade") ? "Null" : undefined;
  const a = l.affinity[0] as Attr;
  return a && a in TOME_SHAPES ? a : undefined;
}

export const tomePagesOf = (l: TomeLife) => Math.min(12, l.flags.tomePages ?? 0);

/** The page spells written in the tome so far, first page first. */
export function writtenPages(l: TomeLife): (Move & { attr: Attr; page: number })[] {
  const a = tomeAttr(l);
  if (!a) return [];
  const p = tomePagesOf(l);
  return TOME_MOVES.filter((m) => m.attr === a && (m.page <= 6 ? p >= PAGE_AT[m.page - 1] : l.traits.includes("last-page")));
}

/** Spell slots: one when bound, one each at power 4, 6 and 8, one past the Last Page, one for gilt edges. */
export function tomeSlots(l: TomeLife, tier: number): number {
  if (!tomeAttr(l)) return 0;
  return Math.min(SLOTS_MAX, 1 + (tier >= 4 ? 1 : 0) + (tier >= 6 ? 1 : 0) + (tier >= 8 ? 1 : 0) + (l.traits.includes("last-page") ? 1 : 0) + (l.flags.stars === 4 ? 1 : 0));
}

/** What's in the slots: the ones you bound that are written, or the tome's best pages if you never chose. */
export function boundPages(l: TomeLife & Pick<Life, "tomeBound">, tier: number): string[] {
  const written = writtenPages(l);
  const n = tomeSlots(l, tier);
  const ids = new Set(written.map((m) => m.id));
  if (l.tomeBound) return l.tomeBound.filter((id) => ids.has(id)).slice(0, n);
  return [...written].sort((a, b) => b.page - a.page).slice(0, n).map((m) => m.id);
}

/** Binds a written page into a slot, or takes it out again. A full tome drops its oldest choice. */
export function bindPage(l: Life, id: string, tier: number): Life {
  if (!writtenPages(l).some((m) => m.id === id)) return l;
  const now = boundPages(l, tier);
  const n = tomeSlots(l, tier);
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(-n);
  return { ...l, tomeBound: next };
}
