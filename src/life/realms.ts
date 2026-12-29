// Kakusei Life: every world's own underworld and heaven, and the god outside
// it (since 0.37). Each world already judged its dead into a heaven or a hell
// of its own (legacy.ts AFTERLIVES); now those places are real while you
// live. Walk down through an underworld's three floors to its ruler, or climb
// a heaven's three tiers to its sovereign (the heavens let in only the good).
// Rule either, and past your world's wall (walls.ts) the god outside it will
// meet you. Beat it, and the world can't hold you any more: you can unmake it
// from its top rung. Unmake every world, life by life, and your soul becomes
// the God of All Worlds, and makes them all again.
//
// The realm names are the judge's places in legacy.ts AFTERLIVES (a test keeps them the same).
// Every place, warden, ruler and outer god here is Kakusei's own.
// Plain TypeScript with `.ts` imports only, so `node --test` can run it.
import { riseTo, type ActionDef, type Ctx, type Foe, type Life, type WorldId } from "./core.ts";
import { pastWall, powerNeed } from "./walls.ts";
import { gainAb } from "./systems.ts";
import { karma } from "./karma.ts";
import { ALL_GOD, HEAVEN_CLIMBER, OUTER_MARK, UNDER_WALKER } from "./skills-realms.ts";

export type RealmKind = "under" | "heaven";

export interface Floor {
  /** The floor or tier, as its people call it. */
  name: string;
  /** Who keeps it: the last floor's keeper rules the realm. */
  keeper: string;
  jp: string;
  blurb: string;
  tags: string[];
}

export interface WorldRealm {
  world: WorldId;
  kind: RealmKind;
  /** The same place the judge sends the dead (AFTERLIVES rise and fall). */
  name: string;
  jp: string;
  /** How the living get in, in this world. */
  gate: string;
  floors: [Floor, Floor, Floor];
}

export interface OuterGod {
  world: WorldId;
  name: string;
  jp: string;
  /** What it is, from outside. */
  blurb: string;
  /** What it says when it finally looks at you. */
  words: string;
  tags: string[];
}

const F = (name: string, keeper: string, jp: string, blurb: string, tags: string[]): Floor => ({ name, keeper, jp, blurb, tags });

export const UNDERWORLDS: WorldRealm[] = [
  {
    world: "valleys", kind: "under", name: "The Ash Hollows", jp: "灰谷",
    gate: "Walk into the Valley of Echoes at the dark of the moon and keep walking when it turns grey.",
    floors: [
      F("The Echo Gully", "the Echo Who Wears Your Voice", "響", "It answers every move you make with your own, a breath sooner.", ["spirit"]),
      F("The Ash Fields", "the Hollow Blade", "虚刃", "A Blade who died on a mission nobody remembers, still carrying it out.", ["spirit", "armored"]),
      F("The Last Hollow", "the Ash Elder", "灰老", "An elder who never let go of the valley, and rules what's left of everyone who did.", ["spirit", "curse"]),
    ],
  },
  {
    world: "shore", kind: "under", name: "The Undertow", jp: "底潮",
    gate: "Step off the end of the guardians' pier at low tide and let the cold take you down.",
    floors: [
      F("The Drowned Stair", "the Weeping Anchor", "錨", "A wraith chained to the souls it dragged down, weeping and pulling.", ["spirit"]),
      F("The Cold Current", "the Wraith-Mother", "霊母", "Every wraith on the shore was born from her, and she wants them back.", ["spirit", "curse"]),
      F("The Floor of the Sea", "the Undertow King", "底王", "It keeps the souls nobody remembers, and it has kept them a long time.", ["spirit", "regen"]),
    ],
  },
  {
    world: "sands", kind: "under", name: "The Burning Erg", jp: "焦砂",
    gate: "Follow a dune that walks against the wind, all night, until the sun stops setting.",
    floors: [
      F("The Glass Flats", "the Thirst Spirit", "渇", "A tower spirit that broke loose and drank its master dry.", ["spirit"]),
      F("The Salt Furnace", "the Formula That Ate Its Writer", "式喰", "A working written wrong, still running, still hungry for motes.", ["energy"]),
      F("The Noon Pit", "the Noon That Never Ends", "永昼", "The sun of the Burning Erg itself, low enough to touch.", ["energy", "regen"]),
    ],
  },
  {
    world: "tenka", kind: "under", name: "The Ironroot Pits", jp: "鉄根",
    gate: "Break the ground with your ki at the foot of a tournament ring where someone cheated, and climb down the roots.",
    floors: [
      F("The Root Gate", "the Root Jailer", "獄卒", "It ties every new arrival with iron roots and asks what they did.", ["flesh", "armored"]),
      F("The Squeezing Dark", "the Broken Champion", "堕将", "A tournament champion who won by a trick. Down here he still fights to keep the title.", ["flesh"]),
      F("The Heart of the Pits", "the Iron Root", "鉄根主", "The root all the others grow from, wound around a ki older than the gods who watch.", ["armored", "regen"]),
    ],
  },
  {
    world: "grey", kind: "under", name: "The Hunger Below", jp: "飢底",
    gate: "Go down the storm drain the hungry never come back up from, and don't eat anything you're offered.",
    floors: [
      F("The Drain Tunnels", "the Starved One", "餓", "A hungry one who wouldn't feed, and kept getting hungrier.", ["flesh"]),
      F("The Red Nest", "the Red Bloom", "紅", "A weapon of living red with no one left inside it, grown to fill a cavern.", ["flesh", "regen"]),
      F("The Bottom of the Hunger", "the First Hunger", "初飢", "The first of the hungry, who hasn't eaten since the city was a village.", ["flesh", "regen"]),
    ],
  },
  {
    world: "lantern", kind: "under", name: "The Night Without Lamps", jp: "無灯",
    gate: "Blow out every lamp in a house at midnight and open the door nobody opens.",
    floors: [
      F("The Unlit Lane", "the Lamp-Snuffer", "消", "It walks ahead of you putting out every light you make.", ["demon"]),
      F("The Breathing Dark", "the Demon Who Forgot Its Name", "忘鬼", "Old enough to have forgotten it was ever human. It still remembers how to kill one.", ["demon", "regen"]),
      F("The First Night", "the First Night", "初夜", "The night that was here before anyone lit a lamp. The demons came out of it.", ["demon", "curse"]),
    ],
  },
  {
    world: "capital", kind: "under", name: "The Pit of Grudges", jp: "怨坑",
    gate: "Read the grudges carved under the oldest bridge aloud, every one, and the bridge lets you under.",
    floors: [
      F("The Ink Well", "the Grudge-Scribe", "怨筆", "It writes down every grudge as it's born and feeds the page to the pit.", ["curse"]),
      F("The Clotted Hall", "the Curse Nobody Exorcised", "残呪", "A curse so old the exorcists stopped counting it as one.", ["curse", "regen"]),
      F("The Grudge Floor", "the Grudge of the Capital", "都怨", "Every grudge the city ever held, clotted into one, and it knows your name.", ["curse", "energy"]),
    ],
  },
  {
    world: "wilds", kind: "under", name: "The Thorn Maze", jp: "棘迷",
    gate: "Follow a beast's blood trail into a thicket that wasn't there yesterday.",
    floors: [
      F("The Bramble Gate", "the Poacher's Ghost", "密猟", "A hunter who broke every law of the hunt, and is hunted here forever.", ["spirit"]),
      F("The Turning Hedges", "the Thorn Beast", "棘獣", "The maze grew a beast to keep its walls, and it grew it hungry.", ["beast", "armored"]),
      F("The Heart of Thorns", "the Heart of Thorns", "棘心", "The maze itself, gathered into one shape, with aura like a rooted tree.", ["beast", "regen"]),
    ],
  },
  {
    world: "grimoire", kind: "under", name: "The Veil's Underside", jp: "裏幕",
    gate: "Tear a page out of your own tome and follow it through the veil.",
    floors: [
      F("The Torn Margin", "the Page Without a Name", "無名頁", "A torn-out page that wants a book to belong to. Yours will do.", ["spirit", "energy"]),
      F("The Binding Pit", "the Burned Grimoire", "焦書", "A tome whose mage died by its last spell. It casts it still.", ["energy"]),
      F("The Underside", "the Veil-Eater", "幕喰", "The thing that eats holes in the veil from below, and has been eating for a thousand years.", ["energy", "curse"]),
    ],
  },
  {
    world: "heroes", kind: "under", name: "The Rogues' Gallery", jp: "悪画",
    gate: "Walk into the gallery the villains' families never visit, after closing.",
    floors: [
      F("The Gallery Door", "the Portrait That Moves", "動画", "A villain's portrait that never finished being painted. It climbs out to finish you.", ["spirit"]),
      F("The Villains' Wing", "the Hero Who Fell", "堕英", "A hero the city loved, who did one terrible thing and was painted for it.", ["flesh"]),
      F("The Studio", "the Painter of Villains", "画師", "It paints every villain the city makes. It has already started on you.", ["spirit", "curse"]),
    ],
  },
];

export const HEAVENS: WorldRealm[] = [
  {
    world: "valleys", kind: "heaven", name: "The Quiet Peaks", jp: "静峰",
    gate: "Climb the cloud stair above the fifth valley, with nothing on you but your blade.",
    floors: [
      F("The Tea Terrace", "the Silent Tea-Master", "茶", "An old master who pours tea and parries with the cup.", ["spirit"]),
      F("The Wind Ledge", "the Masked Kite", "凧", "A Blade so quick in life they still haven't landed.", ["spirit"]),
      F("The Peak", "the First Shadow", "初影", "The founder of the five villages, who hid them in the first place.", ["spirit", "armored"]),
    ],
  },
  {
    world: "shore", kind: "heaven", name: "The Lantern Shallows", jp: "灯浅",
    gate: "Carry a lost soul across yourself, without a guardian's help, and follow its lantern when it goes.",
    floors: [
      F("The Lit Shallows", "the Lantern Ferry", "渡", "The ferry that carries the at-peace, steered by someone who never says who they were.", ["spirit"]),
      F("The Warm Reef", "the Pearl Guardian", "珠守", "A guardian who earned their rest and spends it guarding everyone else's.", ["spirit", "armored"]),
      F("The Lantern Sea", "the First Crosser", "初渡", "The guardian who carried the first soul over, before there was a shore to carry it to.", ["spirit", "regen"]),
    ],
  },
  {
    world: "sands", kind: "heaven", name: "The Oasis of Stars", jp: "星泉",
    gate: "Write a formula that gives away all its motes, and ride its light up.",
    floors: [
      F("The Star Well", "the Carpet Herald", "絨", "A flying carpet older than the kingdoms, with a rider made of starlight.", ["energy"]),
      F("The Mote Garden", "the Keeper of Clear Sky", "晴守", "It sweeps the sky clean of every mote that falls.", ["energy", "spirit"]),
      F("The Oasis", "the Tower-Maker", "塔祖", "The first magician who wrote motes into a tower, and lives in the last one.", ["energy", "armored"]),
    ],
  },
  {
    world: "tenka", kind: "heaven", name: "The Cloud Orchards", jp: "雲園",
    gate: "Win a summer tournament without hurting anyone who didn't have to be, and leap from the ring straight up.",
    floors: [
      F("The Low Orchard", "the Orchard Sparring-Monk", "僧", "A monk who trains forever and wants one more good match.", ["flesh"]),
      F("The Cloud Ring", "the Undefeated Ghost of the Tournament", "不敗", "A champion who never lost. Up here they're still waiting to.", ["flesh", "spirit"]),
      F("The Highest Tree", "the Gardener of Heaven", "天庭師", "It tends the orchards and the gods who watch, and it's stronger than either.", ["spirit", "regen"]),
    ],
  },
  {
    world: "grey", kind: "heaven", name: "The Lit Café at the End", jp: "終喫",
    gate: "Share a meal with a hungry one without either of you eating the other, and walk out into the rain together.",
    floors: [
      F("The Rain-Stopped Street", "the Umbrella Waiter", "傘", "It holds an umbrella over you, and the other hand is a blade.", ["spirit"]),
      F("The Window Seat", "the Kind Investigator", "優捜", "A Bureau investigator at peace, who still checks everyone who comes in.", ["armored"]),
      F("The Café at the End", "the Owner of the Café", "店主", "Nobody knows if they were human or hungry. Up here it doesn't matter.", ["spirit", "regen"]),
    ],
  },
  {
    world: "lantern", kind: "heaven", name: "The Dawn Fields", jp: "暁野",
    gate: "Stand your ground through a whole night with one lamp lit, and walk into the first light.",
    floors: [
      F("The Grey Dawn", "the Lamplighter", "灯守", "It lights a lamp for every demon-hunter who died, and tests the ones who didn't.", ["spirit"]),
      F("The Rising Field", "the Sword-Saint at Rest", "剣聖", "The greatest hunter of the old days, resting, still faster than anyone living.", ["flesh"]),
      F("The First Morning", "the First Morning", "初朝", "The first dawn, that burnt the first demon. It still burns.", ["spirit", "energy"]),
    ],
  },
  {
    world: "capital", kind: "heaven", name: "The Shrine Above the Clouds", jp: "雲社",
    gate: "Turn a curse back into what it was before it clotted, and follow the clean air up the shrine steps.",
    floors: [
      F("The Shrine Steps", "the Talisman-Keeper", "符守", "It tests every visitor with the first talisman ever written.", ["spirit"]),
      F("The Clean Air", "the Exorcist Who Forgave", "赦", "An exorcist who forgave the curse that killed them, and was let in for it.", ["spirit", "armored"]),
      F("The Inner Shrine", "the Shrine's God-Child", "神子", "Born of all the prayers ever made against curses. No curse can touch it.", ["spirit", "regen"]),
    ],
  },
  {
    world: "wilds", kind: "heaven", name: "The Last Green", jp: "終緑",
    gate: "Let a beast you could have taken live, and follow it home.",
    floors: [
      F("The Stilt Grove", "the First Licensed Hunter", "初猟", "The hunter who wrote the first licence, and the laws of the hunt with it.", ["flesh"]),
      F("The Herd Meadow", "the White Stag Keeper", "白鹿", "It keeps every beast that was ever loved, and it doesn't let them be hunted again.", ["beast"]),
      F("The Uncut Heart", "the Mother of Beasts", "獣母", "The forest's own aura, in the shape of every beast at once.", ["beast", "regen"]),
    ],
  },
  {
    world: "grimoire", kind: "heaven", name: "The Library of Light", jp: "光庫",
    gate: "Give your tome's best spell away to someone who needs it, and the library's door opens on your next page.",
    floors: [
      F("The Reading Room", "the Lamp of Margins", "灯頁", "It reads over your shoulder, and corrects you mid-spell.", ["energy"]),
      F("The High Stacks", "the Wizard Who Read Everything", "読魔", "A mage who read every book in the kingdom and kept going here.", ["energy", "spirit"]),
      F("The First Shelf", "the First Author", "初著", "Whoever wrote the first tome, and every tome after it, a little.", ["energy", "regen"]),
    ],
  },
  {
    world: "heroes", kind: "heaven", name: "The Hall of Saved Lives", jp: "救殿",
    gate: "Save someone nobody was watching, and keep it to yourself; the hall finds you.",
    floors: [
      F("The Waiting Hall", "the Rescued Child, Grown", "救子", "Someone you saved. They grew up to be a hero, and they want to see if you were one.", ["flesh"]),
      F("The Ember Hall", "the First Ember-Holder", "初燼", "The first who carried the Ember Line, who still remembers why.", ["energy"]),
      F("The Hall of Every Rescue", "the Light of Every Rescue", "救光", "Every life ever saved in the world, as one light. It's very bright.", ["spirit", "regen"]),
    ],
  },
];

export const OUTER_GODS: OuterGod[] = [
  { world: "valleys", name: "the Unhidden", jp: "無隠", blurb: "The one thing no shadow can hide from: an eye outside the five valleys that sees every village at once, and always has.", words: "You hid so well. I watched you do it.", tags: ["spirit", "energy"] },
  { world: "shore", name: "the Tide Beyond the Shore", jp: "彼潮", blurb: "The sea the Pale Shore was built against: where souls go when even this shore forgets them.", words: "Everyone forgets. I remember for them.", tags: ["spirit", "regen"] },
  { world: "sands", name: "the Unwritten Formula", jp: "外式", blurb: "The formula that writes the motes. From outside the sands it reads every working ever written, and corrects them.", words: "There's a mistake in you. Hold still.", tags: ["energy"] },
  { world: "tenka", name: "the Star That Eats", jp: "喰星", blurb: "What the invaders from the stars were running from: a hunger past Tenka's sky that eats worlds whole.", words: "The gods who watch you are my leftovers.", tags: ["energy", "regen"] },
  { world: "grey", name: "the Mouth Outside the Rain", jp: "外口", blurb: "The hunger that hunger came from: a mouth past Grey City's clouds that the hungry dream of when they sleep.", words: "You were always going to come to me. Everything does.", tags: ["flesh"] },
  { world: "lantern", name: "the Sunless", jp: "無陽", blurb: "The night the demons came out of, before there were lamps. From outside the world, it remembers when there was no sun at all.", words: "Put out your lamp. You'll see me better.", tags: ["demon", "curse"] },
  { world: "capital", name: "the Malice Unborn", jp: "外怨", blurb: "The fear that comes before people: the first curse, outside the capital, which people only ever catch.", words: "You think they make me. They borrow me.", tags: ["curse", "energy"] },
  { world: "wilds", name: "the Uncharted", jp: "未踏", blurb: "The land past the edge of every hunter's map, which is not a land but a hunter, and the Wilds are its game.", words: "Good. The game finally ran.", tags: ["beast", "spirit"] },
  { world: "grimoire", name: "the Last Reader", jp: "終読", blurb: "It reads the Tome Kingdom's story from outside its covers, and it has reached the last page.", words: "I know how this ends. Do you want me to tell you?", tags: ["energy", "spirit"] },
  { world: "heroes", name: "the Audience", jp: "観衆", blurb: "Every world of heroes is watched. From outside, the Audience decides who the hero is, and when the story ends.", words: "We were getting bored. Thank you.", tags: ["spirit", "energy"] },
];

export const realmOfWorld = (w: WorldId, kind: RealmKind) => (kind === "under" ? UNDERWORLDS : HEAVENS).find((r) => r.world === w)!;
export const outerGodOf = (w: WorldId) => OUTER_GODS.find((g) => g.world === w)!;

/** Floors beaten in a world's underworld or heaven, this life (0 to 3). */
export const floorsOf = (l: Life, w: WorldId, kind: RealmKind) => Math.min(3, l.flags[`realm:${w}:${kind}`] ?? 0);
/** Ruled: all three floors beaten. */
export const ruled = (l: Life, w: WorldId, kind: RealmKind) => floorsOf(l, w, kind) >= 3;
export const outerBeaten = (l: Life, w: WorldId) => !!l.flags[`outer:${w}`];

/** From this tier the living can find a world's underworld or heaven. */
export const REALM_TIER = 4;
export const REALM_AGE = 18;
/** The heavens let in only the good: karma this high. */
export const HEAVEN_KARMA = 10;
/** Each floor's keeper meets you at about this share of your power (and a little more each floor). */
export const FLOOR_AT = [0.62, 0.74, 0.86];
/** A heaven's keepers test you; they don't hate you: this much less of your power. */
export const HEAVEN_EASE = 0.06;
/** The outer god meets you at this share of your power, at least. */
export const OUTER_AT = 0.85;
export const OUTER_AGE = 25;
/** Each floor you beat anywhere: ×this to your power, while you live. */
export const FLOOR_EDGE = 1.02;

/** Every floor you've beaten this life, every world. */
export function floorsBeaten(l: Life): number {
  let n = 0;
  for (const k of Object.keys(l.flags)) if (/^realm:[a-z]+:(under|heaven)$/.test(k)) n += Math.min(3, l.flags[k]);
  return n;
}

/** What the realms add to your power: ×1.02 a floor, ×1.1 for each outer god beaten. */
export function realmMult(l: Life): number {
  const outers = Object.keys(l.flags).filter((k) => k.startsWith("outer:")).length;
  return FLOOR_EDGE ** floorsBeaten(l) * 1.1 ** outers;
}

/** Why the next floor isn't open, or true. */
export function floorOpen(c: Ctx, kind: RealmKind): true | string {
  const { l } = c;
  if (l.age < REALM_AGE) return `From age ${REALM_AGE}`;
  if (c.tier() < REALM_TIER) return powerNeed(c, REALM_TIER, "The living can't find it before");
  if (ruled(l, l.world, kind)) return kind === "under" ? "You rule it already" : "You've stood at its top already";
  if (kind === "heaven" && (l.karma ?? 0) < HEAVEN_KARMA) return `Its gate opens only for karma ${HEAVEN_KARMA} or more (yours: ${l.karma ?? 0})`;
  if (c.flag(`realmTry:${kind}`) === c.year) return "Once a year";
  return true;
}

/** Why the outer god won't meet you yet, or true. */
export function outerOpen(c: Ctx): true | string {
  const { l } = c;
  const g = outerGodOf(l.world);
  if (outerBeaten(l, l.world)) return `You beat ${g.name} already`;
  if (l.age < OUTER_AGE) return `From age ${OUTER_AGE}`;
  if (!pastWall(l)) return "It's outside your world's wall: get past the wall first";
  if (!ruled(l, l.world, "under") && !ruled(l, l.world, "heaven")) return "Rule this world's underworld or stand at the top of its heaven first";
  if (c.flag("outerTry") === c.year) return "Once a year";
  return true;
}

const keeperFoe = (c: Ctx, name: string, tags: string[], share: number, last: boolean): Foe => {
  const base = riseTo(c.foe(Math.min(10, c.tier()), c.w.foeKind, name), c.rating() * (share + c.rand() * 0.1));
  return {
    ...base,
    tags: [...new Set([...(base.tags ?? []), ...tags])],
    ...(last ? { phase2: { note: `${cap(name)} stops testing you. Now it means it.`, heal: 25, boost: 1.08 } } : {}),
  };
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "The Ash Hollows" as it reads mid-sentence. */
export const inLine = (s: string) => s.replace(/^The /, "the ");

/** One floor down, or one tier up. */
export function takeFloor(c: Ctx, kind: RealmKind) {
  const { l } = c;
  const r = realmOfWorld(l.world, kind);
  const n = floorsOf(l, l.world, kind);
  const f = r.floors[n];
  c.setFlag(`realmTry:${kind}`, c.year);
  const last = n === 2;
  const res = c.fight(keeperFoe(c, f.keeper, f.tags, FLOOR_AT[n] - (kind === "heaven" ? HEAVEN_EASE : 0), last), {
    lethal: kind === "under" ? [0.06, 0.1, 0.15][n] : [0.03, 0.05, 0.08][n],
    title: `${r.name}, ${kind === "under" ? "floor" : "tier"} ${n + 1}: ${f.name}`,
  });
  if (!res.won || !l.alive) {
    if (l.alive)
      c.log(
        kind === "under"
          ? `${cap(f.keeper)} threw you back up out of ${inLine(r.name)}. The way down will still be there next year.`
          : `${cap(f.keeper)} set you gently back down at the gate of ${inLine(r.name)}. Come back next year.`,
        "bad",
      );
    return;
  }
  l.flags[`realm:${l.world}:${kind}`] = n + 1;
  l.renown += 3 + n * 2;
  if (!last) {
    c.log(`You beat ${f.keeper} on ${inLine(f.name)}. ${kind === "under" ? "The way goes further down." : "The way goes higher."} (×${FLOOR_EDGE} to your power while you live.)`, "power");
    return;
  }
  if (kind === "under") {
    karma(c, 2);
    rulerGift(c, UNDER_WALKER.id, `You beat ${f.keeper} on the last floor of ${inLine(r.name)}. It's yours to rule now, and you walked back up into the living world.`);
  } else {
    karma(c, 4);
    rulerGift(c, HEAVEN_CLIMBER.id, `You stood before ${f.keeper} at the top of ${inLine(r.name)}, and it bowed to you. You came back down carrying a little of its light.`);
  }
}

function rulerGift(c: Ctx, id: string, line: string) {
  const a = c.l.abilities.find((x) => x.id === id);
  if (a) {
    a.lv = Math.min(10, a.lv + 1);
    c.log(line, "power");
  } else gainAb(c, id, line);
}

/** The god outside your world. */
export function faceOuter(c: Ctx) {
  const { l } = c;
  const g = outerGodOf(l.world);
  c.setFlag("outerTry", c.year);
  const base = riseTo(c.foe(Math.min(10, c.tier()), c.w.foeKind, g.name), c.rating() * (OUTER_AT + c.rand() * 0.15));
  const foe: Foe = {
    ...base,
    tags: [...new Set([...(base.tags ?? []), ...g.tags])],
    speed: 1.15,
    phase2: { note: `${cap(g.name)} stops looking at you from outside and steps in.`, heal: 30, boost: 1.1 },
  };
  c.log(`${cap(g.name)} looked at you at last. "${g.words}"`, "power");
  const r = c.fight(foe, { lethal: 0.25, title: `${cap(g.name)}, outside ${c.w.name}` });
  if (!r.won || !l.alive) {
    if (l.alive) c.log(`${cap(g.name)} looked away again, and the world closed back around you. It'll look again next year.`, "bad");
    return;
  }
  l.flags[`outer:${l.world}`] = c.year;
  l.renown += 20;
  rulerGift(c, OUTER_MARK.id, `You beat ${g.name}, the god outside ${c.w.name}. ${c.w.name} can't hold you now: you could unmake it from its top rung (×1.1 to your power while you live).`);
}

/** The Gods tab's realm actions: your world's underworld and heaven, and its outer god. */
export function realmActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  for (const kind of ["under", "heaven"] as RealmKind[]) {
    const r = realmOfWorld(l.world, kind);
    const n = floorsOf(l, l.world, kind);
    const f = r.floors[Math.min(2, n)];
    list.push({
      id: `realm:${kind}`,
      group: "gods",
      label: ruled(l, l.world, kind) ? `${r.name}: ${kind === "under" ? "ruled" : "climbed"}` : kind === "under" ? `Go down into ${inLine(r.name)} (floor ${n + 1} of 3)` : `Climb ${inLine(r.name)} (tier ${n + 1} of 3)`,
      blurb: `${r.gate} ${cap(f.keeper)} keeps ${inLine(f.name)}: ${f.blurb}`,
      cost: 2,
      can: () => floorOpen(c, kind),
      run: (c) => takeFloor(c, kind),
    });
  }
  const g = outerGodOf(l.world);
  list.push({
    id: "realm:outer",
    group: "gods",
    label: outerBeaten(l, l.world) ? `${cap(g.name)}: beaten` : `Face ${g.name}, the god outside ${c.w.name}`,
    blurb: `${g.blurb} Beat it and ${c.w.name} can't hold you: you could unmake it from its top rung.`,
    cost: 3,
    can: () => outerOpen(c),
    run: (c) => faceOuter(c),
  });
  return list;
}

// ------------------------------------------------------------------ the god of all worlds

/** Worlds this soul has ever unmade: carried in (ever:<world>) and this life's (unmade:<world>). */
export function everUnmade(l: Life): WorldId[] {
  const out = new Set<WorldId>();
  for (const k of Object.keys(l.flags)) {
    const m = /^(ever|unmade):([a-z]+)$/.exec(k);
    if (m && l.flags[k]) out.add(m[2] as WorldId);
  }
  return [...out];
}

/** Has this soul become the God of All Worlds (in this life, or carried in)? */
export const allGod = (l: Life) => !!l.flags.allGod || l.abilities.some((a) => a.id === ALL_GOD.id);

/** Called after a world is unmade: the last one crowns you. */
export function crownCheck(c: Ctx, total: number) {
  const { l } = c;
  if (l.flags.allGod) return;
  const ever = everUnmade(l);
  if (ever.length < total) {
    c.log(`Your soul has unmade ${ever.length} of the ${total} worlds. ${total - ever.length === 1 ? "One is left." : `${total - ever.length} are left.`}`, "power");
    return;
  }
  l.flags.allGod = c.year;
  l.flags.crowned = (l.flags.crowned ?? 0) + 1;
  const a = l.abilities.find((x) => x.id === ALL_GOD.id);
  if (a) a.lv = Math.min(10, a.lv + 1);
  else gainAb(c, ALL_GOD.id, "The last world came apart into you, and there was nothing left outside you at all.");
  karma(c, 30);
  c.log(
    "Every world your soul ever stood in has come apart into you, one life at a time, and now the last. There's nothing outside you. So you make them again: every sky, every god, every champion, every valley and shore and city, as they were, with you in all of them. You are the God of All Worlds. They all grow back at once.",
    "power",
  );
}
