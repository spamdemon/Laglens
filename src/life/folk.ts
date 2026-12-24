// Kakusei Life: the folk. Peoples out of the old stories, each with a gift,
// a way of waking it, two roads of forms, a skill only they can learn, the
// work they're good at, the gods who like them and the elements in their
// blood. Dwarves and elves are the Tome Kingdom's mountain and forest peoples
// (their ids stay "stone" and "elder"); orcs and gnomes live there too, the
// giantkin in the Hunter's Wilds, merfolk in the Pale Shore's tides, oni in
// Tenka, tengu in the Hidden Valleys' peaks and fox folk in the Lantern Era.
// Dwarves (dvergar), elves (álfar), giants, merfolk, oni, tengu and fox spirits
// are all from folklore far older than any book; the forms, gifts and skills
// here are Kakusei's own. Data only: no engine imports.
import type { Life } from "./core.ts";
import type { ElementId } from "./elements.ts";
import type { FormDef } from "./forms.ts";
import type { AbilityDef } from "./skills.ts";

export interface Folk {
  /** "world/race". */
  key: string;
  name: string;
  jp: string;
  /** What they're like, in a line. */
  blurb: string;
  /** Jobs they're good at: 1.5 is half again as fast. */
  jobs: Record<string, number>;
  /** Gods who like them: favour from prayers and deeds is multiplied ("*" for every god). */
  gods: Record<string, number>;
  /** Elements in the blood, added at birth. */
  elements: Partial<Record<ElementId, number>>;
  /** The thing they can do that others can't, in words. */
  knack: string;
  /** Cave-ins never catch them. */
  deepSafe?: boolean;
}

export const FOLK: Folk[] = [
  {
    key: "grimoire/stone",
    name: "Dwarves",
    jp: "鉱",
    blurb: "The mountain's own people: short, broad, long-lived, with bones like granite and an ear for the seams in the rock.",
    jobs: { miner: 1.6, smith: 1.4 },
    gods: { hephaestus: 1.5, thor: 1.3 },
    elements: { earth: 30, metal: 20 },
    knack: "Mining: twice the finds, and no cave-in ever catches them.",
    deepSafe: true,
  },
  {
    key: "grimoire/elder",
    name: "Elves",
    jp: "森",
    blurb: "The forest's old people: long-lived, light-footed, close to the gods. Iron stings them.",
    jobs: { healer: 1.3, bard: 1.3, hunter: 1.2 },
    gods: { "*": 1.25, freyja: 1.6, odin: 1.5 },
    elements: { wood: 30, light: 20 },
    knack: "God affinity: every god's favour comes a quarter faster, Freyja's and Odin's faster still.",
  },
  {
    key: "grimoire/orc",
    name: "Orcs",
    jp: "牙",
    blurb: "Tusked, thick-muscled, quick to anger and quicker to laugh. They live hard and not long.",
    jobs: { guard: 1.4, hunter: 1.3, miner: 1.2 },
    gods: { thor: 1.4, tyr: 1.4, set: 1.2 },
    elements: { fire: 25, earth: 10 },
    knack: "Blood rage: the closer to death, the harder they hit.",
  },
  {
    key: "grimoire/gnome",
    name: "Gnomes",
    jp: "匠",
    blurb: "Small, sharp-eyed tinkerers from the hills' burrows, who'd rather build a thing than fight it.",
    jobs: { smith: 1.4, scribe: 1.4, merchant: 1.3, miner: 1.3 },
    gods: { thoth: 1.5, hephaestus: 1.4 },
    elements: { metal: 25, earth: 15 },
    knack: "Tinkering: better gear and runes from their own hands.",
  },
  {
    key: "wilds/giant",
    name: "Giantkin",
    jp: "巨",
    blurb: "Descendants of the old giants: twice anyone's height, slow to move and very hard to stop.",
    jobs: { miner: 1.3, guard: 1.3, farmer: 1.2 },
    gods: { loki: 1.5, thor: 0.7 },
    elements: { frost: 30, earth: 20 },
    knack: "Giant blood: Jötunheim lets them in without asking.",
  },
  {
    key: "shore/mer",
    name: "Merfolk",
    jp: "潮",
    blurb: "Souls of the Shore's tides: gills behind the ears, a voice that carries under water.",
    jobs: { sailor: 1.8, bard: 1.3, healer: 1.2 },
    gods: { poseidon: 1.8, isis: 1.2 },
    elements: { water: 35, frost: 10 },
    knack: "The sea: wounds close faster, and sailors' work comes easy.",
  },
  {
    key: "tenka/oni",
    name: "Oni",
    jp: "鬼",
    blurb: "Horned, red- or blue-skinned mountain folk with strength like a landslide and a reputation worse than they deserve.",
    jobs: { guard: 1.4, smith: 1.3 },
    gods: { set: 1.3, thor: 1.3, hades: 1.2 },
    elements: { thunder: 25, fire: 20 },
    knack: "Oni strength: hits that land like a falling tree.",
  },
  {
    key: "valleys/tengu",
    name: "Tengu",
    jp: "天",
    blurb: "Winged hermits of the high peaks, proud, sharp-tongued and the best sword teachers anywhere.",
    jobs: { hunter: 1.4, guard: 1.2, scribe: 1.2 },
    gods: { hermes: 1.5, odin: 1.3 },
    elements: { wind: 35, light: 10 },
    knack: "Wings: hard to hit, and gone before the blow lands.",
  },
  {
    key: "lantern/fox",
    name: "Fox folk",
    jp: "狐",
    blurb: "Fox spirits who walk as people. One tail at birth; more with every long life lived well.",
    jobs: { merchant: 1.5, bard: 1.4, healer: 1.1 },
    gods: { loki: 1.5, isis: 1.3, thoth: 1.2 },
    elements: { fire: 20, light: 15, shadow: 10 },
    knack: "Fox tricks: foxfire and glamour, luck and a long life.",
  },
];

/** The race keys of a life, "world/race"; a hybrid has two. */
const keys = (l: Pick<Life, "world" | "race">) =>
  l.race
    .split("+")
    .slice(0, 2)
    .map((p) => (p.includes(":") ? p.replace(":", "/") : `${l.world}/${p}`));

/** The folk a life belongs to (none for humans; two for a hybrid of two). */
export const folkOf = (l: Pick<Life, "world" | "race">) => keys(l).flatMap((k) => FOLK.filter((f) => f.key === k));
export const folkByKey = (key: string) => FOLK.find((f) => f.key === key);

/** How fast a job comes to this life: its folk's best. */
export const folkJob = (l: Pick<Life, "world" | "race">, job: string) => Math.max(1, ...folkOf(l).map((f) => f.jobs[job] ?? 1));

/** How much a god likes this life's folk. */
export function folkFavour(l: Pick<Life, "world" | "race">, god: string): number {
  const fs = folkOf(l);
  if (!fs.length) return 1;
  return Math.max(...fs.map((f) => f.gods[god] ?? f.gods["*"] ?? 1));
}

const gift = (id: string, name: string, blurb: string, combat: string, life: string, limit: string, fx: AbilityDef["fx"], lx: AbilityDef["lx"]): AbilityDef => ({
  id,
  name,
  kind: "race",
  rarity: "uncommon",
  blurb,
  combat,
  life,
  limit,
  fx,
  lx,
  from: ["race"],
  inherit: true,
});
const wake = (id: string, name: string, blurb: string, combat: string, life: string, limit: string, fx: AbilityDef["fx"], lx: AbilityDef["lx"]): AbilityDef => ({
  ...gift(id, name, blurb, combat, life, limit, fx, lx),
  rarity: "epic",
  from: ["awaken"],
});

/** The new peoples' gifts and what they wake into. */
export const FOLK_ABILITIES: AbilityDef[] = [
  gift("orc-blood", "Orc Blood", "Tusks, thick muscle and a temper.", "You hit 10% harder.", "Body training gives 8% more.", "People expect trouble from you, and it comes.", { dealt: 0.1 }, { gain: { body: 0.08 }, trouble: 0.03 }),
  wake("war-chief", "War-Chief", "The blood of the old chiefs, awake in you.", "12% harder hits, and your presence weighs 10% more.", "3 more money a year from those who follow you.", "Every young orc wants to try you.", { dealt: 0.12, presence: 0.1 }, { money: 3, trouble: 0.03 }),
  gift("gnome-wit", "Gnome Wit", "Small hands and a quick mind.", "5% harder to hit, 5% softer blows.", "Study gives 10% more; you can carve runes; 2 more money a year.", "Small: your blows are lighter.", { dodge: 0.05, dealt: -0.05 }, { gain: { mind: 0.1 }, craft: 0.2, money: 2 }),
  wake("deep-tinker", "Deep Tinker", "You think in gears and runes now.", "Weapons and runes work 20% better in your hands.", "Better runes and 4 more money a year.", "You can't leave a broken thing alone.", { weapon: 0.2, runes: 0.2 }, { craft: 0.4, money: 4 }),
  gift("giant-frame", "Giant Frame", "Twice the height of anyone you know.", "15% harder hits, 5% less taken, 6% easier to hit.", "Body training gives 8% more.", "A big target, and doorways are a problem.", { dealt: 0.15, taken: 0.05, dodge: -0.06 }, { gain: { body: 0.08 } }),
  wake("jotun-blood", "Jötun Blood", "The old giants' blood, all the way through.", "18% harder hits and 10% less taken.", "20 more years of life.", "Slow, and the gods of Asgard don't like you.", { dealt: 0.18, taken: 0.1, dodge: -0.06 }, { life: 20 }),
  gift("sea-blood", "Sea Blood", "Gills behind the ears and the tide in your veins.", "1 health back each round; 3% harder to hit.", "Wounds heal faster; spirit training gives 5% more.", "Dry places tire you.", { regen: 1, dodge: 0.03 }, { heal: 2, gain: { spirit: 0.05 }, mood: -1 }),
  wake("tide-caller", "Tide-Caller", "The sea answers when you call.", "A ward of water that soaks 15, and 2 health back each round.", "Wounds heal much faster.", "You're never far from the sound of the sea in your head.", { ward: 15, regen: 2 }, { heal: 4 }),
  gift("oni-horns", "Oni Horns", "Horns, red or blue skin, and strength like a landslide.", "12% harder hits, 5% less taken.", "Body training gives 6% more.", "Shrines and holy charms sting; trouble finds you.", { dealt: 0.12, taken: 0.05 }, { gain: { body: 0.06 }, trouble: 0.05 }),
  wake("great-oni", "Great Oni", "One of the great oni of the old tales.", "15% harder hits, 8% less taken, 15% more presence.", "People pay you to stay away.", "Every hero wants your head.", { dealt: 0.15, taken: 0.08, presence: 0.15 }, { money: 3, trouble: 0.06 }),
  gift("tengu-wings", "Tengu Wings", "Wings, a long nose or a beak, and a hermit's patience.", "8% harder to hit.", "Control training gives 6% more.", "Proud: you hate to lose, and it shows.", { dodge: 0.08 }, { gain: { control: 0.06 } }),
  wake("great-tengu", "Great Tengu", "A lord of the peaks, who taught swordsmen in the old stories.", "10% harder to hit, 8% more perfect hits.", "Techniques come faster.", "You can't stand a poor student.", { dodge: 0.1, crit: 0.08 }, { tech: 0.1 }),
  gift("fox-tails", "Fox Tails", "One tail now; more come with the years.", "5% harder to hit; 10% chance a foe thinks better of it.", "Charm training gives 10% more; a little luck.", "Dogs bark at you, and hunters look twice.", { dodge: 0.05, talk: 0.1 }, { gain: { charm: 0.1 }, luck: 0.05 }),
  wake("many-tailed", "Many-Tailed", "Tail after tail, and a fox's long life.", "8% harder to hit; 15% chance a foe backs down; you see through tricks.", "Luck, and a hundred more years.", "Shrine-keepers watch you very closely.", { dodge: 0.08, talk: 0.15, sense: 0.1 }, { luck: 0.1, life: 100 }),
];

/** Skills only one people can learn (from their elders, or a race teacher). */
export const FOLK_SKILLS: (AbilityDef & { races: string[] })[] = [
  { id: "stone-sense", name: "Stone-Sense", kind: "skill", rarity: "rare", races: ["grimoire/stone"], blurb: "You hear the seams in the rock and feel a footstep through the floor.", combat: "4% harder to hit: you feel them coming.", life: "Mining finds twice as much, and good fortune underground.", limit: "Open sky makes you uneasy.", fx: { dodge: 0.04 }, lx: { luck: 0.05 }, from: ["race"] },
  { id: "old-tongue", name: "The Old Tongue", kind: "skill", rarity: "rare", races: ["grimoire/elder"], blurb: "The first language, the one the gods still dream in.", combat: "Your presence weighs 5% more.", life: "Spirit training gives 5% more; prayers carry further.", limit: "Speaking it aloud tires you.", fx: { presence: 0.05 }, lx: { gain: { spirit: 0.05 } }, from: ["race"] },
  { id: "blood-rage", name: "Blood Rage", kind: "skill", rarity: "rare", races: ["grimoire/orc"], blurb: "The red comes down and you stop feeling it.", combat: "Below 30 health you hit 25% harder, and fear can't freeze you.", life: "Nothing outside fights.", limit: "You don't stop when you should.", fx: { desperate: 0.25, steady: true }, from: ["race"] },
  { id: "clockwork-trick", name: "Clockwork Trick", kind: "skill", rarity: "rare", races: ["grimoire/gnome"], blurb: "A little device that whirs, flashes and bangs.", combat: "8% chance a hit leaves them reeling.", life: "Small fixes for money.", limit: "Sometimes it bangs at the wrong moment.", fx: { stun: 0.08 }, lx: { money: 1 }, from: ["race"] },
  { id: "giant-stamp", name: "Giant's Stamp", kind: "skill", rarity: "rare", races: ["wilds/giant"], blurb: "You bring your foot down and the ground jumps.", combat: "10% chance a hit leaves them unable to answer.", life: "Nothing outside fights.", limit: "Everyone for a mile knows where you are.", fx: { stun: 0.1 }, from: ["race"] },
  { id: "deep-song", name: "Deep Song", kind: "skill", rarity: "rare", races: ["shore/mer"], blurb: "A song from under the water that slows a heart.", combat: "12% chance a foe backs down.", life: "People you sing to grow closer.", limit: "It carries further than you mean it to.", fx: { talk: 0.12 }, lx: { bond: 0.1 }, from: ["race"] },
  { id: "iron-club", name: "Iron Club", kind: "skill", rarity: "rare", races: ["tenka/oni"], blurb: "The studded iron club of the old oni, and the arm to swing it.", combat: "5% harder hits that go through guards.", life: "Nothing outside fights.", limit: "Not subtle.", fx: { dealt: 0.05, pierce: 0.1 }, from: ["race"] },
  { id: "feather-fan", name: "Feather Fan", kind: "skill", rarity: "rare", races: ["valleys/tengu"], blurb: "A wave of the fan, and a gale.", combat: "5% harder to hit, and much better odds of getting away.", life: "Nothing outside fights.", limit: "Useless in a narrow room.", fx: { dodge: 0.05, flee: 0.3 }, from: ["race"] },
  { id: "foxfire", name: "Foxfire", kind: "skill", rarity: "rare", races: ["lantern/fox"], blurb: "Ghost-lights that lead people the wrong way.", combat: "4% harder to hit, and 8% chance a foe thinks better of it.", life: "A little luck.", limit: "Lights that bright draw hunters.", fx: { dodge: 0.04, talk: 0.08 }, lx: { luck: 0.03 }, from: ["race"] },
];

type F = Omit<FormDef, "of" | "stage"> & { stage?: 1 | 2 };
const forms = (key: string, list: F[]): FormDef[] => list.map((f) => ({ ...f, of: [key], stage: f.after ? 2 : 1 }));

/** Two roads of forms for every new people (the needs work like every other form's). */
export const FOLK_FORMS: FormDef[] = [
  ...forms("grimoire/orc", [
    { id: "f-tusk-born", name: "Tusk-Born", blurb: "Your tusks come in long and your shoulders wide.", combat: "8% harder hits.", life: "Body training gives 5% more.", limit: "You look for fights.", fx: { dealt: 0.08 }, lx: { gain: { body: 0.05 }, trouble: 0.02 }, needs: "Body 60", test: (l) => l.stats.body >= 60 },
    { id: "f-war-singer", name: "War-Singer", blurb: "You learn the old songs that keep a war band together.", combat: "Your presence weighs 10% more.", life: "Bonds grow faster.", limit: "You can't keep a secret in a song.", fx: { presence: 0.1 }, lx: { bond: 0.1 }, needs: "Charm 45", test: (l) => l.stats.charm >= 45 },
    { id: "f-iron-tusk", after: "f-tusk-born", name: "Iron Tusk", blurb: "Your hide hardens like boiled leather.", combat: "8% harder hits and 8% less taken.", life: "Heavy work pays.", limit: "Slow to heal from the inside.", fx: { dealt: 0.08, taken: 0.08 }, lx: { money: 2 }, needs: "Ten wins", test: (l) => l.wins >= 10 },
    { id: "f-horde-voice", after: "f-war-singer", name: "Horde-Voice", blurb: "When you shout, a hundred voices answer.", combat: "12% more presence; 10% chance a foe backs down.", life: "3 more money a year.", limit: "Every rival chief wants you gone.", fx: { presence: 0.12, talk: 0.1 }, lx: { money: 3 }, needs: "Renown 30", test: (l) => l.renown >= 30 },
  ]),
  ...forms("grimoire/gnome", [
    { id: "f-burrow-wise", name: "Burrow-Wise", blurb: "You know every tunnel under the hills.", combat: "5% harder to hit.", life: "Study gives 5% more; a little luck.", limit: "Big open fields make you nervous.", fx: { dodge: 0.05 }, lx: { gain: { mind: 0.05 }, luck: 0.05 }, needs: "Mind 55", test: (l) => l.stats.mind >= 55 },
    { id: "f-gear-hand", name: "Gear-Hand", blurb: "Your fingers move like a well-made clock.", combat: "Weapons work 15% better for you.", life: "Better runes.", limit: "You fiddle with everything.", fx: { weapon: 0.15 }, lx: { craft: 0.2 }, needs: "Control 45", test: (l) => l.stats.control >= 45 },
    { id: "f-hollow-king", after: "f-burrow-wise", name: "Hollow King", blurb: "The burrows answer to you.", combat: "You see through tricks; 4% harder to hit.", life: "4 more money a year.", limit: "A king of tunnels is a king of rumours.", fx: { sense: 0.1, dodge: 0.04 }, lx: { money: 4 }, needs: "Mind 75", test: (l) => l.stats.mind >= 75 },
    { id: "f-master-artificer", after: "f-gear-hand", name: "Master Artificer", blurb: "What you make outlives you.", combat: "Weapons 20% and runes 15% better.", life: "Much better runes.", limit: "Kings want to own you.", fx: { weapon: 0.2, runes: 0.15 }, lx: { craft: 0.3 }, needs: "Control 65", test: (l) => l.stats.control >= 65 },
  ]),
  ...forms("wilds/giant", [
    { id: "f-hill-giant", name: "Hill Giant", blurb: "You grow, and keep growing.", combat: "10% harder hits.", life: "Body training gives a little more.", limit: "You break chairs.", fx: { dealt: 0.1 }, lx: { gain: { body: 0.04 } }, needs: "Body 65", test: (l) => l.stats.body >= 65 },
    { id: "f-frost-touched", name: "Frost-Touched", blurb: "The cold of the old giants settles in your blood.", combat: "8% less taken.", life: "Illness and poison find you less.", limit: "You're always cold.", fx: { taken: 0.08 }, lx: { resist: 0.1 }, needs: "Spirit 40", test: (l) => l.stats.spirit >= 40 },
    { id: "f-mountain-walker", after: "f-hill-giant", name: "Mountain-Walker", blurb: "You walk over hills like steps.", combat: "12% harder hits and 5% less taken.", life: "Travel is easy.", limit: "There's no hiding you.", fx: { dealt: 0.12, taken: 0.05 }, lx: { money: 1 }, needs: "Ten wins", test: (l) => l.wins >= 10 },
    { id: "f-rime-lord", after: "f-frost-touched", name: "Rime Lord", blurb: "Frost forms where you stand.", combat: "A ward of ice that soaks 20.", life: "Much harder to poison or curse.", limit: "Fire hurts you badly.", fx: { ward: 20 }, lx: { resist: 0.15 }, needs: "Spirit 65", test: (l) => l.stats.spirit >= 65 },
  ]),
  ...forms("shore/mer", [
    { id: "f-reef-born", name: "Reef-Born", blurb: "Scales come in along your arms like a reef growing.", combat: "5% harder to hit.", life: "Wounds heal a little faster.", limit: "Dry air cracks your skin.", fx: { dodge: 0.05 }, lx: { heal: 1 }, needs: "Body 50", test: (l) => l.stats.body >= 50 },
    { id: "f-pearl-singer", name: "Pearl-Singer", blurb: "Your voice has a sheen on it, like a pearl.", combat: "10% chance a foe backs down.", life: "Bonds grow faster.", limit: "People follow you home.", fx: { talk: 0.1 }, lx: { bond: 0.1 }, needs: "Charm 50", test: (l) => l.stats.charm >= 50 },
    { id: "f-deep-sovereign", after: "f-reef-born", name: "Deep Sovereign", blurb: "The deep water knows its ruler.", combat: "12% more presence and 6% less taken.", life: "A little more money from the sea.", limit: "The deep wants you back.", fx: { presence: 0.12, taken: 0.06 }, lx: { money: 2 }, needs: "Presence 30", test: (l) => l.presence >= 30 },
    { id: "f-storm-siren", after: "f-pearl-singer", name: "Storm-Siren", blurb: "Your song can raise a storm.", combat: "15% chance a foe backs down; 5% chance a hit leaves them reeling.", life: "Bonds grow faster still.", limit: "Sailors curse your name.", fx: { talk: 0.15, stun: 0.05 }, lx: { bond: 0.1 }, needs: "Charm 70", test: (l) => l.stats.charm >= 70 },
  ]),
  ...forms("tenka/oni", [
    { id: "f-red-oni", name: "Red Oni", blurb: "Your skin goes red as a forge and your horns lengthen.", combat: "10% harder hits.", life: "Heavy work pays.", limit: "A temper like a forge.", fx: { dealt: 0.1 }, lx: { money: 1 }, needs: "Body 60", test: (l) => l.stats.body >= 60 },
    { id: "f-blue-oni", name: "Blue Oni", blurb: "Your skin goes blue as deep water, and you think before you swing.", combat: "6% more perfect hits.", life: "Study gives 5% more.", limit: "Cold-hearted, people say.", fx: { crit: 0.06 }, lx: { gain: { mind: 0.05 } }, needs: "Mind 50", test: (l) => l.stats.mind >= 50 },
    { id: "f-oni-lord", after: "f-red-oni", name: "Oni Lord", blurb: "A lord of the mountain oni, with a hall of your own.", combat: "12% harder hits and 10% more presence.", life: "Tribute: 3 more money a year.", limit: "Heroes come for you.", fx: { dealt: 0.12, presence: 0.1 }, lx: { money: 3, trouble: 0.04 }, needs: "Fifteen wins", test: (l) => l.wins >= 15 },
    { id: "f-thunder-oni", after: "f-blue-oni", name: "Thunder Oni", blurb: "The drum-beating oni of the storm.", combat: "8% more perfect hits that go through guards.", life: "Nothing more.", limit: "Storms follow you.", fx: { crit: 0.08, pierce: 0.1 }, needs: "Control 60", test: (l) => l.stats.control >= 60 },
  ]),
  ...forms("valleys/tengu", [
    { id: "f-crow-tengu", name: "Crow Tengu", blurb: "Black wings and a beak: the quick kind.", combat: "6% harder to hit.", life: "Nothing more.", limit: "You steal shiny things.", fx: { dodge: 0.06 }, needs: "Shift 40", test: (l) => l.skills.shift >= 40 },
    { id: "f-mountain-hermit", name: "Mountain Hermit", blurb: "Years alone on a peak, and the peak taught you.", combat: "You see through tricks.", life: "Spirit training gives 6% more.", limit: "Towns are too loud.", fx: { sense: 0.1 }, lx: { gain: { spirit: 0.06 } }, needs: "Stillness 40", test: (l) => l.skills.stillness >= 40 },
    { id: "f-sword-tengu", after: "f-crow-tengu", name: "Sword Tengu", blurb: "The kind that teaches heroes the sword in the old tales.", combat: "8% more perfect hits, 4% harder to hit.", life: "Techniques come faster.", limit: "You can't resist correcting someone's grip.", fx: { crit: 0.08, dodge: 0.04 }, lx: { tech: 0.08 }, needs: "Fight sense 55", test: (l) => l.skills.fightiq >= 55 },
    { id: "f-high-tengu", after: "f-mountain-hermit", name: "High Tengu", blurb: "The long-nosed lord of a mountain.", combat: "10% more presence; you see everything.", life: "Spirit training gives more.", limit: "Pride is a long fall.", fx: { presence: 0.1, sense: 0.12 }, lx: { gain: { spirit: 0.05 } }, needs: "Stillness 65", test: (l) => l.skills.stillness >= 65 },
  ]),
  ...forms("lantern/fox", [
    { id: "f-two-tails", name: "Two Tails", blurb: "A second tail, after thirty years.", combat: "4% harder to hit.", life: "A little luck.", limit: "Twice the tail to hide.", fx: { dodge: 0.04 }, lx: { luck: 0.05 }, needs: "Age 30", test: (l) => l.age >= 30 },
    { id: "f-shrine-fox", name: "Shrine Fox", blurb: "A messenger of a rice shrine, as foxes were in the old stories.", combat: "You see through tricks.", life: "Spirit training gives 5% more.", limit: "Shrine duties.", fx: { sense: 0.08 }, lx: { gain: { spirit: 0.05 } }, needs: "Spirit 45", test: (l) => l.stats.spirit >= 45 },
    { id: "f-five-tails", after: "f-two-tails", name: "Five Tails", blurb: "Five tails, and a glamour that could fool a lord.", combat: "6% harder to hit, 12% chance a foe backs down.", life: "Luck leans your way in everyday chances.", limit: "The more tails, the more hunters.", fx: { dodge: 0.06, talk: 0.12 }, lx: { luck: 0.08 }, needs: "Age 80", test: (l) => l.age >= 80 },
    { id: "f-heavenly-fox", after: "f-shrine-fox", name: "Heavenly Fox", blurb: "A fox the colour of the sun, who serves the heavens.", combat: "A ward that soaks 20; you see through tricks.", life: "Nothing more.", limit: "Heaven's errands.", fx: { ward: 20, sense: 0.1 }, needs: "Spirit 70", test: (l) => l.stats.spirit >= 70 },
  ]),
];
