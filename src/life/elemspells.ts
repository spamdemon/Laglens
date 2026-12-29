// Kakusei Life: element spells (since 0.36). Each of the twelve elements has five spells, one for each grade from
// Awake to Sovereign. An open element at a grade knows that grade's spell and every one below it, for good: they're
// moves (school "element") that fight the way the element does: fire burns, water slows and mends, thunder stuns
// and goes first, wind cuts many times, earth wards and crushes, frost binds, wood heals and roots, metal pierces,
// light can't miss, shadow hides and binds, void unmakes, the stars foresee and fall. A Sovereign spell is once a
// fight. Kept apart from moves.ts so elements.ts and the page can name them without the engine. Every name here is
// Kakusei's own.
import type { Move } from "./moves.ts";
import type { ElementId } from "./elements.ts";

/** The grades that teach a spell, lowest first: Awake (2) to Sovereign (6), as GRADES indexes. */
export const SPELL_GRADES = [2, 3, 4, 5, 6] as const;

const E = (el: ElementId, g: number, m: Omit<Move, "school" | "tier" | "id"> & { key: string }): Move & { el: ElementId; grade: number } => {
  const { key, ...rest } = m;
  return { id: `el-${el}-${key}`, school: "element", tier: g, el, grade: g, ...rest };
};

export const ELEMENT_MOVES: (Move & { el: ElementId; grade: number })[] = [
  // Fire
  E("fire", 2, { key: "kindling", name: "Kindling Palm", jp: "火掌", target: "foe", power: 1.1, cost: 7, on: [["burn", 2, 4]], blurb: "A palm strike that leaves the flame in them." }),
  E("fire", 3, { key: "spiral", name: "Cinder Spiral", jp: "渦炎", target: "foe", power: 1.3, cost: 9, cd: 2, on: [["burn", 3, 5]], blurb: "A coil of embers that wraps them and keeps burning." }),
  E("fire", 4, { key: "furnace", name: "Furnace Breath", jp: "炉息", target: "foes", power: 0.9, cost: 11, cd: 2, on: [["burn", 2, 6]], blurb: "Breathe out like an open kiln over everyone in front of you." }),
  E("fire", 5, { key: "lance", name: "White Flame Lance", jp: "白炎槍", target: "foe", power: 2.1, cost: 14, cd: 3, pierce: true, on: [["burn", 2, 8]], blurb: "Flame so hot it's white, straight through a guard." }),
  E("fire", 6, { key: "pyre", name: "Sunfall Pyre", jp: "落陽", target: "foe", power: 2.8, cost: 18, once: true, charge: true, on: [["burn", 3, 10]], blurb: "Bring the evening sun down on one foe. Once a fight; they see it coming." }),
  // Water
  E("water", 2, { key: "needle", name: "Rain Needle", jp: "雨針", target: "foe", power: 1.0, acc: 0.12, cost: 6, blurb: "A drop of water thrown so fast it's a needle. Hard to dodge." }),
  E("water", 3, { key: "undertow", name: "Undertow", jp: "引潮", target: "foe", power: 1.2, cost: 9, cd: 1, on: [["slowed", 2]], blurb: "Pull the ground out from under them like a wave going back out." }),
  E("water", 4, { key: "mirror", name: "Tide Mirror", jp: "潮鏡", target: "self", cost: 10, cd: 4, ward: 14, self: [["regen", 3, 6]], blurb: "Stand inside still water: a ward, and health back each turn." }),
  E("water", 5, { key: "drown", name: "Drowning Hold", jp: "溺縛", target: "foe", power: 1.4, cost: 13, cd: 3, on: [["bound", 1, 0, 0.55], ["slowed", 2]], blurb: "A sphere of water around their head: it may hold them a turn." }),
  E("water", 6, { key: "flood", name: "The Great Flood", jp: "大洪", target: "foes", power: 2.2, cost: 18, once: true, charge: true, on: [["slowed", 2]], blurb: "Every foe goes under. Once a fight." }),
  // Thunder
  E("thunder", 2, { key: "spark", name: "Spark Jab", jp: "火花", target: "foe", power: 0.9, cost: 6, quick: true, on: [["stunned", 1, 0, 0.2]], blurb: "Before they move: a jab with a spark in it." }),
  E("thunder", 3, { key: "chain", name: "Chain Bolt", jp: "連雷", target: "foes", power: 0.8, cost: 9, cd: 2, blurb: "A bolt that jumps from one foe to the next." }),
  E("thunder", 4, { key: "step", name: "Thunderstep", jp: "雷歩", target: "foe", power: 1.2, cost: 10, cd: 2, quick: true, self: [["hasted", 2]], blurb: "Step through them like lightning, and stay quick for two turns." }),
  E("thunder", 5, { key: "drum", name: "Heaven's Drum", jp: "天鼓", target: "foe", power: 2.0, cost: 14, cd: 3, on: [["stunned", 1, 0, 0.45]], blurb: "A thunderclap right on them: it may leave them stunned." }),
  E("thunder", 6, { key: "crown", name: "Descent of the Storm", jp: "雷降", target: "foe", power: 2.7, cost: 18, once: true, charge: true, sure: true, on: [["stunned", 1, 0, 0.6]], blurb: "The whole storm comes down on one foe and can't miss. Once a fight." }),
  // Wind
  E("wind", 2, { key: "breeze", name: "Cutting Breeze", jp: "鎌風", target: "foe", power: 0.55, hits: 2, cost: 6, blurb: "Two cuts from one gust." }),
  E("wind", 3, { key: "feather", name: "Feather Step", jp: "羽歩", target: "self", cost: 6, cd: 3, quick: true, self: [["veil", 2, 0.2], ["hasted", 1]], blurb: "Ride the air like a feather: harder to hit, and quicker." }),
  E("wind", 4, { key: "scythe", name: "Gale Scythe", jp: "嵐鎌", target: "foes", power: 0.7, hits: 2, cost: 11, cd: 2, blurb: "A gale with blades in it, across everyone." }),
  E("wind", 5, { key: "vacuum", name: "Vacuum Blade", jp: "真空刃", target: "foe", power: 2.0, cost: 14, cd: 3, pierce: true, blurb: "A blade of no air at all: guards don't hold it." }),
  E("wind", 6, { key: "sky", name: "Sky-Splitting Wind", jp: "裂空", target: "foe", power: 0.8, hits: 4, cost: 18, once: true, blurb: "Four cuts that split the sky behind them. Once a fight." }),
  // Earth
  E("earth", 2, { key: "skin", name: "Stone Skin", jp: "石肌", target: "self", cost: 6, cd: 3, ward: 14, blurb: "Skin like river stone: a ward." }),
  E("earth", 3, { key: "pillar", name: "Rising Pillar", jp: "岩柱", target: "foe", power: 1.3, cost: 9, cd: 1, on: [["stunned", 1, 0, 0.25]], blurb: "A pillar of rock out of the ground under their chin." }),
  E("earth", 4, { key: "mire", name: "Quagmire", jp: "泥沼", target: "foes", power: 0.5, cost: 10, cd: 3, on: [["slowed", 2], ["hexed", 2, 0.15]], blurb: "The ground turns to mud under every foe: slower, and their blows do less." }),
  E("earth", 5, { key: "fist", name: "Mountain Fist", jp: "山拳", target: "foe", power: 2.2, cost: 14, cd: 3, charge: true, on: [["crushed", 2, 4]], blurb: "A fist with the mountain behind it. They see it coming." }),
  E("earth", 6, { key: "shift", name: "Continent Shift", jp: "地裂", target: "foes", power: 2.0, cost: 18, once: true, charge: true, on: [["stunned", 1, 0, 0.5]], blurb: "The ground itself moves. Once a fight." }),
  // Frost
  E("frost", 2, { key: "bite", name: "Frost Bite", jp: "霜咬", target: "foe", power: 1.0, cost: 6, on: [["slowed", 1]], blurb: "A touch of cold that stiffens them." }),
  E("frost", 3, { key: "mirror", name: "Ice Mirror", jp: "氷鏡", target: "self", cost: 8, cd: 4, ward: 16, self: [["counter", 1]], blurb: "A shield of ice that throws their blow back at them." }),
  E("frost", 4, { key: "bind", name: "Glacier Bind", jp: "氷縛", target: "foe", power: 0.8, cost: 11, cd: 3, on: [["bound", 1, 0, 0.5]], blurb: "Ice up to the waist: it may hold them a turn." }),
  E("frost", 5, { key: "icicles", name: "Thousand Icicles", jp: "千氷柱", target: "foe", power: 0.45, hits: 5, cost: 14, cd: 3, blurb: "Five icicles, one after another." }),
  E("frost", 6, { key: "winter", name: "Absolute Winter", jp: "絶冬", target: "foes", power: 1.6, cost: 18, once: true, on: [["bound", 1, 0, 0.6], ["slowed", 3]], blurb: "Everything freezes but you. Once a fight." }),
  // Wood
  E("wood", 2, { key: "mend", name: "Green Mend", jp: "緑癒", target: "self", cost: 7, cd: 3, heal: 14, blurb: "Sap in your wounds: health back." }),
  E("wood", 3, { key: "briar", name: "Briar Whip", jp: "茨打", target: "foe", power: 1.1, cost: 8, cd: 1, on: [["bleed", 2, 4]], blurb: "A whip of thorns that leaves them bleeding." }),
  E("wood", 4, { key: "roots", name: "Rooting Vines", jp: "根縛", target: "foe", power: 0.6, cost: 11, cd: 3, on: [["bound", 1, 0, 0.5], ["poison", 2, 3]], blurb: "Roots out of the ground and round their legs, with sap that stings." }),
  E("wood", 5, { key: "spring", name: "Spring Again", jp: "再春", target: "self", cost: 14, cd: 5, heal: 22, self: [["regen", 3, 6]], blurb: "Wake up like a tree in spring: health back now, and each turn after." }),
  E("wood", 6, { key: "grove", name: "Thousand-Year Grove", jp: "千年森", target: "foes", power: 1.4, drain: 0.4, cost: 18, once: true, on: [["bound", 1, 0, 0.4]], blurb: "A forest grows through every foe and feeds on them. Once a fight." }),
  // Metal
  E("metal", 2, { key: "edge", name: "Edge Sense", jp: "刃覚", target: "self", cost: 5, cd: 3, self: [["keen", 1], ["roused", 2, 0.15]], blurb: "Feel the edge in everything you hold: your next move can't miss, and your blows land harder." }),
  E("metal", 3, { key: "cleave", name: "Iron Cleave", jp: "鉄断", target: "foe", power: 1.4, cost: 9, cd: 1, on: [["sundered", 2, 0.15]], blurb: "A cut that opens their guard for the next ones." }),
  E("metal", 4, { key: "rain", name: "Blade Rain", jp: "刃雨", target: "foes", power: 0.5, hits: 2, cost: 11, cd: 2, blurb: "Blades fall on every foe, twice." }),
  E("metal", 5, { key: "spine", name: "Steel Spine", jp: "鋼骨", target: "self", cost: 12, cd: 4, ward: 26, self: [["guard", 1], ["counter", 2]], blurb: "Your bones turn to steel: a big ward, a guard, and blows that hit you hit back." }),
  E("metal", 6, { key: "edges", name: "Ten Thousand Edges", jp: "万刃", target: "foe", power: 0.6, hits: 5, cost: 18, once: true, pierce: true, blurb: "Every edge you've ever held, through every guard. Once a fight." }),
  // Light
  E("light", 2, { key: "glint", name: "Glint", jp: "閃", target: "foe", power: 0.9, cost: 6, sure: true, on: [["marked", 1]], blurb: "A flash that can't miss and lights them up for your next blow." }),
  E("light", 3, { key: "halo", name: "Halo Mend", jp: "光輪", target: "self", cost: 8, cd: 3, heal: 16, blurb: "A ring of light that closes wounds." }),
  E("light", 4, { key: "dawn", name: "Blinding Dawn", jp: "眩暁", target: "foes", power: 0.6, cost: 10, cd: 3, on: [["stunned", 1, 0, 0.35]], blurb: "Dawn in a second, in every foe's eyes." }),
  E("light", 5, { key: "ray", name: "Ray of Truth", jp: "真光", target: "foe", power: 2.0, cost: 14, cd: 3, sure: true, pierce: true, strip: true, blurb: "Light that shows what's really there: it can't miss, goes through guards, and burns off their buffs." }),
  E("light", 6, { key: "noon", name: "Judgement of Noon", jp: "正午", target: "foe", power: 2.6, cost: 18, once: true, sure: true, on: [["hexed", 3, 0.3]], blurb: "The sun at noon, all of it, on one foe. Once a fight." }),
  // Shadow
  E("shadow", 2, { key: "step", name: "Shade Step", jp: "影歩", target: "self", cost: 5, cd: 3, quick: true, self: [["veil", 2, 0.2]], blurb: "Step into your own shadow: harder to hit." }),
  E("shadow", 3, { key: "needle", name: "Night Needle", jp: "夜針", target: "foe", power: 1.1, cost: 8, cd: 1, on: [["bleed", 3, 4]], blurb: "A needle of shadow that leaves them bleeding." }),
  E("shadow", 4, { key: "bind", name: "Shadow Bind", jp: "影縛", target: "foe", power: 0.5, cost: 10, cd: 3, on: [["bound", 1, 0, 0.6]], blurb: "Pin their shadow and the rest of them stays too." }),
  E("shadow", 5, { key: "eclipse", name: "Eclipse Cut", jp: "蝕斬", target: "foe", power: 2.0, acc: 0.15, cost: 14, cd: 3, on: [["hexed", 2, 0.2]], blurb: "A cut out of a sudden dark: hard to see, harder to dodge." }),
  E("shadow", 6, { key: "moonless", name: "Moonless Night", jp: "闇夜", target: "foes", power: 1.5, cost: 18, once: true, self: [["veil", 3, 0.35]], on: [["slowed", 2]], blurb: "Night with no moon, for everyone but you. Once a fight." }),
  // Void
  E("void", 2, { key: "palm", name: "Hollow Palm", jp: "虚掌", target: "foe", power: 1.0, cost: 7, cd: 1, strip: true, blurb: "A palm that empties them: their buffs and ward are gone." }),
  E("void", 3, { key: "ward", name: "Null Ward", jp: "無壁", target: "self", cost: 8, cd: 4, ward: 18, blurb: "A wall of nothing that blows fall into." }),
  E("void", 4, { key: "word", name: "Unmade Word", jp: "無言", target: "foe", power: 0.8, cost: 11, cd: 3, on: [["silenced", 2]], blurb: "Say nothing at them so loudly their spells won't come." }),
  E("void", 5, { key: "gap", name: "The Gap Between", jp: "間隙", target: "self", cost: 12, cd: 4, quick: true, self: [["elsewhere", 1]], blurb: "Step into the gap between moments: nothing reaches you this turn." }),
  E("void", 6, { key: "throne", name: "Empty Throne", jp: "空座", target: "foe", power: 2.5, cost: 18, once: true, pierce: true, strip: true, on: [["silenced", 2]], blurb: "Nothing, held so tight it cuts. Once a fight." }),
  // Star
  E("star", 2, { key: "glance", name: "Star Glance", jp: "星視", target: "self", cost: 5, cd: 4, self: [["foresight", 2]], blurb: "Read the next moment in the stars: see what they mean to do." }),
  E("star", 3, { key: "comet", name: "Comet Kick", jp: "彗蹴", target: "foe", power: 1.4, cost: 9, cd: 1, quick: true, blurb: "A kick with a comet's tail, before they move." }),
  E("star", 4, { key: "thread", name: "Fated Thread", jp: "運糸", target: "foe", power: 0.6, cost: 10, cd: 3, on: [["marked", 2], ["hexed", 2, 0.15]], blurb: "Tie them to a bad star: easy to hit, and weaker." }),
  E("star", 5, { key: "falling", name: "Falling Comet", jp: "流星", target: "foe", power: 2.3, cost: 14, cd: 3, charge: true, blurb: "Pull a comet down on them. They see it coming." }),
  E("star", 6, { key: "sky", name: "Weight of the Night Sky", jp: "星天", target: "foe", power: 2.6, cost: 18, once: true, on: [["stunned", 1, 0, 0.5], ["sundered", 2, 0.2]], blurb: "Every star at once, on one foe. Once a fight." }),
];

/** The element spells an element at a grade (a GRADES index) knows: its own and every one below. */
export const spellsAt = (el: ElementId, grade: number) => ELEMENT_MOVES.filter((m) => m.el === el && m.grade <= grade);
export const elemSpell = (id: string) => ELEMENT_MOVES.find((m) => m.id === id);
