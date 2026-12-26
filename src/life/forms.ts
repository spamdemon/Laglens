// Kakusei Life: race evolutions. Every people can evolve twice in a life: a
// first form (three to choose from since 0.34, four for humans) and then a second that grows out of it.
// Since 0.25 a third, deathless form grows out of either second form
// (deathless.ts): the Blood road to the Undying.
// Hybrids have forms of their own. Each form is a race ability (it isn't
// carried by the soul or passed down) with a fighting use, an everyday use
// and a catch. All names here are Kakusei's own.
import type { Combat, Life, LifeFx } from "./core.ts";
import { FOLK_FORMS } from "./folk.ts";
import { DEATHLESS_FORMS } from "./deathless.ts";
import { MORE_FORMS } from "./forms-more.ts";

/** What the form tests can look at besides the life itself. */
export interface FormCtx {
  /** How many of this person's race gifts are at least this level. */
  giftsAt: (lv: number) => number;
  /** A race gift has awakened. */
  awakened: boolean;
}

export interface FormDef {
  id: string;
  /** Peoples it belongs to: "world/race", "*\/race" for that people in any world, or "hybrid". */
  of: string[];
  /** 3 is the deathless form, which grows out of either of the people's second forms. */
  stage: 1 | 2 | 3;
  /** Second forms grow out of this first form. */
  after?: string;
  name: string;
  blurb: string;
  combat: string;
  life: string;
  limit: string;
  fx?: Combat;
  lx?: LifeFx;
  needs: string;
  test: (l: Life, x: FormCtx) => boolean;
}

/** Ages a person can first evolve at. */
export const FORM_AGE = { 1: 15, 2: 25, 3: 40 } as const;

const bonds = (l: Life, n: number) => l.people.filter((p) => p.alive && p.bond >= n && p.role !== "rival").length;
const keen = (l: Life) => Math.max(...Object.values(l.senses));
const brinks = (l: Life) => l.flags.brinks ?? 0;
const mastered = (l: Life) => l.techs.filter((t) => t.mastery >= 100).length;
const HUMAN = ["*/human", "shore/living"];

export const FORMS: FormDef[] = [
  // ------------------------------------------------------------ humans
  {
    id: "f-tempered", of: HUMAN, stage: 1, name: "Tempered",
    blurb: "Hammered by training until the body stopped complaining.",
    combat: "You hit 8% harder and take 5% less.", life: "Body training gives 5% more.", limit: "You feel lost on days you can't train.",
    fx: { dealt: 0.08, taken: 0.05 }, lx: { gain: { body: 0.05 }, mood: -1 },
    needs: "Body 60 and 10 fights won", test: (l) => l.stats.body >= 60 && l.wins >= 10,
  },
  {
    id: "f-lucid", of: HUMAN, stage: 1, name: "Lucid",
    blurb: "A mind that sees the shape of things.",
    combat: "You read openings: 5% more dodging.", life: "Reading is 15% quicker and techniques come 8% faster.", limit: "You overthink simple choices.",
    fx: { dodge: 0.05 }, lx: { read: 0.15, tech: 0.08 },
    needs: "Mind 60 and 3 books read to the end", test: (l) => l.stats.mind >= 60 && (l.flags.booksRead ?? 0) >= 3,
  },
  {
    id: "f-hearthbound", of: HUMAN, stage: 1, name: "Hearthbound",
    blurb: "Your strength is the people around you.",
    combat: "Below 40 health you steady yourself: +2 health a round.", life: "Bonds grow 20% faster and your mood stays up.", limit: "Losing someone hurts twice as much.",
    fx: { rally: 2 }, lx: { bond: 0.2, mood: 2 },
    needs: "Charm 60 and three people who love you (bond 80)", test: (l) => l.stats.charm >= 60 && bonds(l, 80) >= 3,
  },
  {
    id: "f-unbroken", of: HUMAN, stage: 2, after: "f-tempered", name: "Unbroken",
    blurb: "You've been broken before. It didn't take.",
    combat: "+3 health a round once you're below 40, and fear can't touch you.", life: "Eight more years of life.", limit: "You never know when to stay down.",
    fx: { rally: 3, steady: true }, lx: { life: 8 },
    needs: "Tier 7 in your world, or back from the brink of death 3 times", test: (l) => l.best.tier >= 7 || brinks(l) >= 3,
  },
  {
    id: "f-lamp-mind", of: HUMAN, stage: 2, after: "f-lucid", name: "Lamp-Mind",
    blurb: "A mind that lights the way for others.",
    combat: "You see through hiding and illusions.", life: "Techniques come 15% faster and shared skills 10%.", limit: "People bring you their problems.",
    fx: { sense: 0.2 }, lx: { tech: 0.15, skill: 0.1 },
    needs: "Mind 85, or 5 techniques mastered", test: (l) => l.stats.mind >= 85 || mastered(l) >= 5,
  },
  {
    id: "f-banner-heart", of: HUMAN, stage: 2, after: "f-hearthbound", name: "Banner-Heart",
    blurb: "People follow you without being asked.",
    combat: "Your presence weighs on foes (+20%).", life: "One more social point a year, 3 more money from those who back you, and bonds grow 10% faster.", limit: "Your enemies know where your friends live.",
    fx: { presence: 0.2 }, lx: { social: 1, money: 3, bond: 0.1, trouble: 0.05 },
    needs: "Renown 60", test: (l) => l.renown >= 60,
  },

  // ------------------------------------------------------------ Tenka: star-born
  {
    id: "f-scarred-star", of: ["tenka/star"], stage: 1, name: "Scarred Star",
    blurb: "Every mark on you burns a little brighter.",
    combat: "12% harder hits below 30 health.", life: "Close calls teach you more.", limit: "Your scars ache before a storm.",
    fx: { desperate: 0.12 }, lx: { gain: { body: 0.04 } },
    needs: "Back from the brink of death twice", test: (l) => brinks(l) >= 2,
  },
  {
    id: "f-skyborne", of: ["tenka/star"], stage: 1, name: "Skyborne",
    blurb: "You remember the sky your people came from.",
    combat: "6% more dodging.", life: "Spirit training gives 6% more.", limit: "Low ceilings make you restless.",
    fx: { dodge: 0.06 }, lx: { gain: { spirit: 0.06 } },
    needs: "Spirit 60", test: (l) => l.stats.spirit >= 60,
  },
  {
    id: "f-nova-heart", of: ["tenka/star"], stage: 2, after: "f-scarred-star", name: "Nova Heart",
    blurb: "A heart that burns like a dying star, and doesn't die.",
    combat: "15% harder hits.", life: "Five more years of life.", limit: "Your temper runs hot.",
    fx: { dealt: 0.15 }, lx: { life: 5, mood: -1 },
    needs: "Tier 7 in your world", test: (l) => l.best.tier >= 7,
  },
  {
    id: "f-star-sovereign", of: ["tenka/star"], stage: 2, after: "f-skyborne", name: "Star Sovereign",
    blurb: "Other star-born bow without knowing why.",
    combat: "Your presence weighs 25% more.", life: "People listen to you.", limit: "Pride is hard to set down.",
    fx: { presence: 0.25 }, lx: { bond: 0.05 },
    needs: "Presence 50", test: (l) => l.presence >= 50,
  },
  // ------------------------------------------------------------ Tenka: greenfolk
  {
    id: "f-heartwood", of: ["tenka/green"], stage: 1, name: "Heartwood",
    blurb: "Your core has hardened like an old tree's.",
    combat: "+1 health a round.", life: "You heal 20% faster and live 20 years longer.", limit: "You're slow to change your mind.",
    fx: { regen: 1 }, lx: { heal: 0.2, life: 20 },
    needs: "Age 40 and stillness 50", test: (l) => l.age >= 40 && l.skills.stillness >= 50,
  },
  {
    id: "f-thornkin", of: ["tenka/green"], stage: 1, name: "Thornkin",
    blurb: "Touch you and you'll know it.",
    combat: "You take 8% less, and +1 health a round.", life: "Pests and thieves keep away.", limit: "Hugs are complicated.",
    fx: { taken: 0.08, regen: 1 }, lx: { safe: 0.05 },
    needs: "10 fights won", test: (l) => l.wins >= 10,
  },
  {
    id: "f-old-cedar", of: ["tenka/green"], stage: 2, after: "f-heartwood", name: "Old Cedar",
    blurb: "Centuries settle in you like rings.",
    combat: "+2 health a round.", life: "Sixty more years of life, and 10% more from study.", limit: "The young find you slow.",
    fx: { regen: 2 }, lx: { life: 60, gain: { mind: 0.1 } },
    needs: "Age 120", test: (l) => l.age >= 120,
  },
  {
    id: "f-bramble-lord", of: ["tenka/green"], stage: 2, after: "f-thornkin", name: "Bramble Lord",
    blurb: "The forest fights at your side.",
    combat: "+2 health a round and 8% harder hits.", life: "Your garden feeds the village.", limit: "Fire frightens you.",
    fx: { regen: 2, dealt: 0.08 }, lx: { money: 2 },
    needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
  },
  // ------------------------------------------------------------ Sand Kingdoms: dune-born
  {
    id: "f-mirage-walker", of: ["sands/dune"], stage: 1, name: "Mirage Walker",
    blurb: "You're never quite where you seem to be.",
    combat: "8% more dodging.", life: "Fewer ambushes find you.", limit: "People don't quite trust you.",
    fx: { dodge: 0.08 }, lx: { safe: 0.08 },
    needs: "Weight shift 50", test: (l) => l.skills.shift >= 50,
  },
  {
    id: "f-sunforged", of: ["sands/dune"], stage: 1, name: "Sunforged",
    blurb: "The noon sun made you, and keeps you.",
    combat: "You take 6% less and 5% harder hits.", life: "Body training gives 5% more.", limit: "Cold nights sap you.",
    fx: { taken: 0.06, dealt: 0.05 }, lx: { gain: { body: 0.05 } },
    needs: "Body 60", test: (l) => l.stats.body >= 60,
  },
  {
    id: "f-sandstorm-herald", of: ["sands/dune"], stage: 2, after: "f-mirage-walker", name: "Sandstorm Herald",
    blurb: "A storm comes in with you.",
    combat: "10% more dodging, and foes lose the first round.", life: "Travel costs you nothing.", limit: "You can't sit still for long.",
    fx: { dodge: 0.1, stunFirst: true }, lx: { discount: 0.05 },
    needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
  },
  {
    id: "f-noonblade", of: ["sands/dune"], stage: 2, after: "f-sunforged", name: "Noonblade",
    blurb: "At the height of the day, nothing stands before you.",
    combat: "12% harder hits.", life: "A name in the arenas: 2 more money a year.", limit: "Challengers seek you out.",
    fx: { dealt: 0.12 }, lx: { money: 2, trouble: 0.05 },
    needs: "20 fights won", test: (l) => l.wins >= 20,
  },
  // ------------------------------------------------------------ Pale Shore: souls
  {
    id: "f-deep-current", of: ["shore/soul"], stage: 1, name: "Deep Current",
    blurb: "Your soul's weight runs deep and slow.",
    combat: "Your presence weighs 15% more.", life: "Spirit training gives 5% more.", limit: "Shallow talk bores you.",
    fx: { presence: 0.15 }, lx: { gain: { spirit: 0.05 } },
    needs: "Presence 35", test: (l) => l.presence >= 35,
  },
  {
    id: "f-lantern-soul", of: ["shore/soul"], stage: 1, name: "Lantern Soul",
    blurb: "A kind soul that gives off its own light.",
    combat: "+1 health a round.", life: "You heal 15% faster, and so do those near you.", limit: "Lost souls follow you home.",
    fx: { regen: 1 }, lx: { heal: 0.15 },
    needs: "Karma +20", test: (l) => (l.karma ?? 0) >= 20,
  },
  {
    id: "f-tidecaller", of: ["shore/soul"], stage: 2, after: "f-deep-current", name: "Tidecaller",
    blurb: "The tide of souls turns when you ask.",
    combat: "Your presence weighs 25% more and you hit 8% harder.", life: "Respect in every district.", limit: "Heavy souls feel heavy.",
    fx: { presence: 0.25, dealt: 0.08 }, lx: { bond: 0.05 },
    needs: "Tier 7 in your world", test: (l) => l.best.tier >= 7,
  },
  {
    id: "f-ferry-light", of: ["shore/soul"], stage: 2, after: "f-lantern-soul", name: "Ferry Light",
    blurb: "You light the way for souls crossing over.",
    combat: "+2 health a round.", life: "Fifty more years, and good fortune finds you.", limit: "The dead talk to you at night.",
    fx: { regen: 2 }, lx: { life: 50, luck: 0.1 },
    needs: "Karma +40", test: (l) => (l.karma ?? 0) >= 40,
  },
  // ------------------------------------------------------------ Grey City: the hungry
  {
    id: "f-leashed-hunger", of: ["grey/hungry"], stage: 1, name: "Leashed Hunger",
    blurb: "The hunger is still there. You hold the leash.",
    combat: "8% of the damage you deal heals you.", life: "You pass for human more easily.", limit: "One slip and the leash snaps.",
    fx: { drain: 0.08 }, lx: { safe: 0.05 },
    needs: "Control 55", test: (l) => l.stats.control >= 55,
  },
  {
    id: "f-night-gourmand", of: ["grey/hungry"], stage: 1, name: "Night Gourmand",
    blurb: "You've learned to savour it.",
    combat: "+1 health a round and 6% harder hits.", life: "Food costs you less.", limit: "Your tastes get stranger.",
    fx: { regen: 1, dealt: 0.06 }, lx: { discount: 0.03 },
    needs: "10 fights won", test: (l) => l.wins >= 10,
  },
  {
    id: "f-velvet-fang", of: ["grey/hungry"], stage: 2, after: "f-leashed-hunger", name: "Velvet Fang",
    blurb: "Charming, patient, and never hungry in public.",
    combat: "12% of your damage heals you, and your presence weighs 10% more.", life: "People trust you, at first.", limit: "Investigators keep a file on you.",
    fx: { drain: 0.12, presence: 0.1 }, lx: { bond: 0.1 },
    needs: "Charm 70", test: (l) => l.stats.charm >= 70,
  },
  {
    id: "f-red-feast", of: ["grey/hungry"], stage: 2, after: "f-night-gourmand", name: "Red Feast",
    blurb: "The hunger won. You don't mind.",
    combat: "15% of your damage heals you.", life: "Nothing scares you any more.", limit: "Your mood sinks between feasts.",
    fx: { drain: 0.15 }, lx: { mood: -2 },
    needs: "30 fights won", test: (l) => l.wins >= 30,
  },
  // ------------------------------------------------------------ Tome Kingdom: elder folk
  {
    id: "f-songkeeper", of: ["grimoire/elder"], stage: 1, name: "Songkeeper",
    blurb: "You keep the old songs, and they keep you.",
    combat: "Your songs steady you: fear can't touch you.", life: "Reading is 10% quicker.", limit: "You hum when you're nervous.",
    fx: { steady: true }, lx: { read: 0.1 },
    needs: "Spirit 60", test: (l) => l.stats.spirit >= 60,
  },
  {
    id: "f-grove-ward", of: ["grimoire/elder"], stage: 1, name: "Grove Ward",
    blurb: "You stand between the old woods and harm.",
    combat: "A ward of leaves soaks 6 damage first.", life: "Travellers feel safe with you.", limit: "You can't leave a wrong alone.",
    fx: { ward: 6 }, lx: { safe: 0.05 },
    needs: "Karma +15", test: (l) => (l.karma ?? 0) >= 15,
  },
  {
    id: "f-first-bough", of: ["grimoire/elder"], stage: 2, after: "f-songkeeper", name: "First Bough",
    blurb: "As old as the oldest tree.",
    combat: "Your presence weighs 15% more.", life: "A hundred more years of life.", limit: "The world moves too fast now.",
    fx: { presence: 0.15 }, lx: { life: 100 },
    needs: "Age 200", test: (l) => l.age >= 200,
  },
  {
    id: "f-leaf-guardian", of: ["grimoire/elder"], stage: 2, after: "f-grove-ward", name: "Thousand-Leaf Guardian",
    blurb: "A forest's worth of shields.",
    combat: "A ward soaks 10 damage first and you take 6% less.", life: "The woods hide you.", limit: "Fire is your enemy.",
    fx: { ward: 10, taken: 0.06 }, lx: { safe: 0.08 },
    needs: "Tier 7 in your world", test: (l) => l.best.tier >= 7,
  },
  // ------------------------------------------------------------ Tome Kingdom: stonefolk
  {
    id: "f-deepstone", of: ["grimoire/stone"], stage: 1, name: "Deepstone",
    blurb: "You're made of the mountain's roots.",
    combat: "You take 10% less.", life: "Heavy work is easy.", limit: "Water makes you uneasy.",
    fx: { taken: 0.1 }, lx: { money: 1 },
    needs: "Body 65", test: (l) => l.stats.body >= 65,
  },
  {
    id: "f-gem-blooded", of: ["grimoire/stone"], stage: 1, name: "Gem-Blooded",
    blurb: "Seams of crystal run under your skin.",
    combat: "Hits glance off: 4% more dodging.", life: "4 more money a year and a little luck.", limit: "Thieves eye you.",
    fx: { dodge: 0.04 }, lx: { money: 4, luck: 0.05, trouble: 0.03 },
    needs: "A hidden book found", test: (l) => l.found.length >= 1,
  },
  {
    id: "f-mountain-throne", of: ["grimoire/stone"], stage: 2, after: "f-deepstone", name: "Mountain Throne",
    blurb: "You don't move. Things move around you.",
    combat: "You take 15% less and fear can't touch you.", life: "Ten more years of life.", limit: "You're very slow to start.",
    fx: { taken: 0.15, steady: true, dodge: -0.05 }, lx: { life: 10 },
    needs: "Tier 7 in your world", test: (l) => l.best.tier >= 7,
  },
  {
    id: "f-crystal-mind", of: ["grimoire/stone"], stage: 2, after: "f-gem-blooded", name: "Crystal Mind",
    blurb: "Thoughts ring clear as struck crystal.",
    combat: "You see through hiding and illusions.", life: "Reading and techniques come 10% faster.", limit: "Loud places give you headaches.",
    fx: { sense: 0.15 }, lx: { read: 0.1, tech: 0.1 },
    needs: "Mind 75", test: (l) => l.stats.mind >= 75,
  },
  // ------------------------------------------------------------ Cursed Capital: the curse-blooded
  {
    id: "f-named-curse", of: ["capital/cursed"], stage: 1, name: "Named Curse",
    blurb: "You learned your curse's true name. It answers.",
    combat: "Your hits go through guards and wards (+10%).", life: "Curses slide off you.", limit: "Saying its name costs a little each time.",
    fx: { pierce: 0.1 }, lx: { resist: 0.15 },
    needs: "Control 50 and age 18", test: (l) => l.stats.control >= 50 && l.age >= 18,
  },
  {
    id: "f-hex-veined", of: ["capital/cursed"], stage: 1, name: "Hex-Veined",
    blurb: "The curse runs in your veins like ink.",
    combat: "6% harder hits, and your foes' curses barely touch you.", life: "Spirit training gives 5% more.", limit: "Healers' arts work less on you.",
    fx: { dealt: 0.06, vs: { tags: ["curse"], taken: 0.3, note: "Their curse ran into yours." } }, lx: { gain: { spirit: 0.05 }, heal: -0.1 },
    needs: "Spirit 55", test: (l) => l.stats.spirit >= 55,
  },
  {
    id: "f-curse-sovereign", of: ["capital/cursed"], stage: 2, after: "f-named-curse", name: "Curse Sovereign",
    blurb: "Every curse in the city knows your name.",
    combat: "12% harder hits and your presence weighs 15% more.", life: "Lesser curses obey you.", limit: "The exorcists watch you closely.",
    fx: { dealt: 0.12, presence: 0.15 }, lx: { trouble: 0.05 },
    needs: "Tier 7 in your world", test: (l) => l.best.tier >= 7,
  },
  {
    id: "f-pale-saint", of: ["capital/cursed"], stage: 2, after: "f-hex-veined", name: "Pale Saint",
    blurb: "You turned the family curse into a blessing for others.",
    combat: "+2 health a round.", life: "You heal 20% faster and shrug off sickness.", limit: "People come to you to be cured, day and night.",
    fx: { regen: 2 }, lx: { heal: 0.2, resist: 0.2 },
    needs: "Karma +30", test: (l) => (l.karma ?? 0) >= 30,
  },
  // ------------------------------------------------------------ Hunter's Wilds: wildfolk
  {
    id: "f-packborn", of: ["wilds/wild"], stage: 1, name: "Packborn",
    blurb: "You're strongest with your pack.",
    combat: "6% harder hits.", life: "Bonds grow 15% faster.", limit: "Being alone makes you anxious.",
    fx: { dealt: 0.06 }, lx: { bond: 0.15 },
    needs: "Two friends with bond 70", test: (l) => bonds(l, 70) >= 2,
  },
  {
    id: "f-lone-fang", of: ["wilds/wild"], stage: 1, name: "Lone Fang",
    blurb: "You hunt alone, and you don't miss.",
    combat: "6% more critical hits and you see through hiding.", life: "Better finds when you go out.", limit: "Crowds make you bristle.",
    fx: { crit: 0.06, sense: 0.15 }, lx: { luck: 0.05 },
    needs: "A keen sense at 60", test: (l) => keen(l) >= 60,
  },
  {
    id: "f-wild-alpha", of: ["wilds/wild"], stage: 2, after: "f-packborn", name: "Alpha of the Wilds",
    blurb: "Beasts and wildfolk alike follow your lead.",
    combat: "Your presence weighs 20% more and you hit 10% harder.", life: "Respect in every camp.", limit: "Challengers come every spring.",
    fx: { presence: 0.2, dealt: 0.1 }, lx: { trouble: 0.05 },
    needs: "Renown 40", test: (l) => l.renown >= 40,
  },
  {
    id: "f-moon-hunter", of: ["wilds/wild"], stage: 2, after: "f-lone-fang", name: "Moon Hunter",
    blurb: "Under the moon, nothing escapes you.",
    combat: "10% more critical hits, and your first attack can't miss.", life: "Bounties pay you 2 more a year.", limit: "You sleep badly under a full moon.",
    fx: { crit: 0.1, first: true }, lx: { money: 2 },
    needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
  },
  // ------------------------------------------------------------ Hero City: the shaped
  {
    id: "f-full-shaped", of: ["heroes/shaped"], stage: 1, name: "Full-Shaped",
    blurb: "Your gift finished reshaping you, and it's magnificent.",
    combat: "You take 8% less.", life: "Body training gives 5% more.", limit: "Clothes never fit.",
    fx: { taken: 0.08 }, lx: { gain: { body: 0.05 } },
    needs: "Body 60", test: (l) => l.stats.body >= 60,
  },
  {
    id: "f-gene-bright", of: ["heroes/shaped"], stage: 1, name: "Gene-Bright",
    blurb: "You learned to shift your shape on purpose.",
    combat: "6% more dodging.", life: "Control training gives 5% more.", limit: "Shifting tires you out.",
    fx: { dodge: 0.06 }, lx: { gain: { control: 0.05 } },
    needs: "Mind 60", test: (l) => l.stats.mind >= 60,
  },
  {
    id: "f-apex-form", of: ["heroes/shaped"], stage: 2, after: "f-full-shaped", name: "Apex Form",
    blurb: "The shape your gift was always reaching for.",
    combat: "12% harder hits and 8% less taken.", life: "Agencies want you.", limit: "Villains want you more.",
    fx: { dealt: 0.12, taken: 0.08 }, lx: { money: 2, trouble: 0.05 },
    needs: "Tier 7 in your world", test: (l) => l.best.tier >= 7,
  },
  {
    id: "f-chimera-grace", of: ["heroes/shaped"], stage: 2, after: "f-gene-bright", name: "Chimera Grace",
    blurb: "Any shape, as the fight needs it.",
    combat: "10% more dodging and 6% more critical hits.", life: "You can pass for anyone.", limit: "Some days you forget your own face.",
    fx: { dodge: 0.1, crit: 0.06 }, lx: { safe: 0.05 },
    needs: "25 fights won", test: (l) => l.wins >= 25,
  },
  // ------------------------------------------------------------ Hidden Valleys: kin clans
  {
    id: "f-bonded-pair", of: ["valleys/kin"], stage: 1, name: "Bonded Pair",
    blurb: "You and your animal partner think as one.",
    combat: "You see through hiding (+20%).", life: "Your partner finds what you can't.", limit: "Apart, you both fret.",
    fx: { sense: 0.2 }, lx: { luck: 0.05 },
    needs: "Your nose at 60", test: (l) => l.senses.nose >= 60,
  },
  {
    id: "f-beast-stride", of: ["valleys/kin"], stage: 1, name: "Beast Stride",
    blurb: "You run on all fours when it counts.",
    combat: "6% more dodging.", life: "Travel is quicker.", limit: "Shoes feel like a cage.",
    fx: { dodge: 0.06 }, lx: { discount: 0.03 },
    needs: "Body 55", test: (l) => l.stats.body >= 55,
  },
  {
    id: "f-two-bodies", of: ["valleys/kin"], stage: 2, after: "f-bonded-pair", name: "One Breath, Two Bodies",
    blurb: "You and your partner fight as one creature.",
    combat: "10% harder hits, and your first attack can't miss.", life: "Your clan honours you.", limit: "What hurts one hurts the other.",
    fx: { dealt: 0.1, first: true }, lx: { bond: 0.05 },
    needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
  },
  {
    id: "f-great-beast", of: ["valleys/kin"], stage: 2, after: "f-beast-stride", name: "Great Beast Heir",
    blurb: "The old beast your clan descends from wakes in you.",
    combat: "You take 10% less and your presence weighs 10% more.", life: "Animals obey you.", limit: "Your temper turns feral.",
    fx: { taken: 0.1, presence: 0.1 }, lx: { mood: -1 },
    needs: "20 fights won", test: (l) => l.wins >= 20,
  },

  // ------------------------------------------------------------ hybrids
  {
    id: "f-braided-blood", of: ["hybrid"], stage: 1, name: "Braided Blood",
    blurb: "Your two bloods stopped fighting and started working together.",
    combat: "5% harder hits and 5% less taken.", life: "Both your peoples' training gives a little more.", limit: "Neither people fully claims you.",
    fx: { dealt: 0.05, taken: 0.05 }, lx: { gain: { body: 0.03, spirit: 0.03 } },
    needs: "Both your race gifts at level 5", test: (_l, x) => x.giftsAt(5) >= 2,
  },
  {
    id: "f-bridgeborn", of: ["hybrid"], stage: 1, name: "Bridgeborn",
    blurb: "You belong to both, and you make others see it.",
    combat: "Below 40 health you steady yourself: +2 health a round.", life: "One more social point a year, and bonds grow 15% faster.", limit: "Both sides ask you to choose.",
    fx: { rally: 2 }, lx: { social: 1, bond: 0.15 },
    needs: "Charm 60", test: (l) => l.stats.charm >= 60,
  },
  {
    id: "f-woven-soul", of: ["hybrid"], stage: 2, after: "f-braided-blood", name: "Woven Soul",
    blurb: "Two bloods, one soul, stronger than either.",
    combat: "Your presence weighs 10% more.", life: "All training gives 5% more.", limit: "Purists of both peoples hate you.",
    fx: { presence: 0.1 }, lx: { gain: { body: 0.05, spirit: 0.05, control: 0.05, mind: 0.05 }, trouble: 0.03 },
    needs: "A race gift awakened", test: (_l, x) => x.awakened,
  },
  {
    id: "f-two-world-heir", of: ["hybrid"], stage: 2, after: "f-bridgeborn", name: "Two-World Heir",
    blurb: "Heir to both your parents' worlds.",
    combat: "4% more dodging.", life: "Good fortune and 3 more money a year.", limit: "Two families' quarrels are yours now.",
    fx: { dodge: 0.04 }, lx: { luck: 0.1, money: 3 },
    needs: "Karma +25, or a world wall broken", test: (l) => (l.karma ?? 0) >= 25 || (l.crossed ?? []).length > 0,
  },
];

FORMS.push(...FOLK_FORMS, ...MORE_FORMS, ...DEATHLESS_FORMS);

export const formDef = (id: string) => FORMS.find((f) => f.id === id);

/** The race keys of a person, "world/race" each; a hybrid has two. */
export function keysOf(l: Pick<Life, "world" | "race">): string[] {
  return l.race
    .split("+")
    .slice(0, 2)
    .map((p) => (p.includes(":") ? p.replace(":", "/") : `${l.world}/${p}`));
}

/** Does a form belong to this person's people? */
export function formFits(l: Pick<Life, "world" | "race">, f: FormDef): boolean {
  const keys = keysOf(l);
  if (f.of.includes("hybrid")) return keys.length > 1;
  return f.of.some((o) => keys.includes(o) || (o.startsWith("*/") && keys.some((k) => k.endsWith(o.slice(1)))));
}

/** The forms this person has taken, first then second. */
export const formsOf = (l: Pick<Life, "abilities">) =>
  l.abilities
    .map((a) => formDef(a.id))
    .filter((f): f is FormDef => !!f)
    .sort((a, b) => a.stage - b.stage);

/** The forms open to this person next: first forms, or second forms out of the first they took. */
export function nextForms(l: Life): FormDef[] {
  const have = formsOf(l);
  const s1 = have.filter((f) => f.stage === 1);
  if (have.some((f) => f.stage === 3)) return [];
  if (have.some((f) => f.stage === 2)) return FORMS.filter((f) => f.stage === 3 && formFits(l, f));
  if (s1.length) return FORMS.filter((f) => f.stage === 2 && s1.some((x) => x.id === f.after));
  // A hybrid can take its people's form or a hybrid one, but only one first form.
  return FORMS.filter((f) => f.stage === 1 && formFits(l, f));
}
