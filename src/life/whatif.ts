// Kakusei Life: what-if timelines. Each world's history has turning points,
// and a life can be born on a branch where one or two of them went another
// way. A branch changes the world a little: more trouble, richer towns, slower
// training. Every turning point and twist here is Kakusei's own.
import type { Life, LifeFx, WorldId } from "./core.ts";

export interface Twist {
  id: string;
  /** What happened instead, as one sentence. */
  text: string;
  /** How the world is different because of it. */
  fx: LifeFx;
}

export interface TurningPoint {
  id: string;
  /** The year it happened in the main timeline. */
  year: number;
  /** What happened in the main timeline. */
  was: string;
  twists: [Twist, Twist, Twist];
}

const tw = (id: string, text: string, fx: LifeFx): Twist => ({ id, text, fx });

export const TURNING_POINTS: Record<WorldId, TurningPoint[]> = {
  valleys: [
    {
      id: "founding",
      year: 300,
      was: "The clans made peace and built five villages.",
      twists: [
        tw("no-villages", "The peace talks failed, and the clans never built villages.", { trouble: 0.25, gain: { body: 0.05 } }),
        tw("one-village", "Only one village was built, and it rules all the others.", { money: 4, mood: -2 }),
        tw("six-villages", "The founders built six villages, not five.", { luck: 0.03, trouble: -0.05 }),
      ],
    },
    {
      id: "academies",
      year: 330,
      was: "The first academies opened to every clan's children.",
      twists: [
        tw("no-academies", "The academies never opened: each clan teaches only its own.", { learn: -0.1, tech: 0.1 }),
        tw("forced-academies", "Every child must go to the academy, by law, from age four.", { learn: 0.1, mood: -2 }),
        tw("free-scrolls", "The academies copy every scroll they own for anyone who asks.", { read: 0.2, tech: 0.05 }),
      ],
    },
    {
      id: "wars",
      year: 550,
      was: "Three Great Valley Wars were fought in two hundred years.",
      twists: [
        tw("no-war", "The first war was stopped at the border, and the others never came.", { trouble: -0.15, gain: { body: -0.05 } }),
        tw("endless-war", "The wars never ended: the valleys have been at war for four centuries.", { trouble: 0.25, gain: { body: 0.1 }, life: -3 }),
        tw("one-day-war", "A single Blade ended the third war in one day, and no one knows how.", { gain: { spirit: 0.05 }, luck: 0.02 }),
      ],
    },
    {
      id: "beasts",
      year: 640,
      was: "The great beasts of the valleys were sealed inside chosen children.",
      twists: [
        tw("beasts-free", "The great beasts were never sealed and still roam the hills.", { trouble: 0.2, gain: { control: 0.05 } }),
        tw("beasts-tamed", "The great beasts were befriended, not sealed, and guard the villages.", { safe: 0.15, mood: 2 }),
        tw("beast-shrines", "Each beast was sealed in a shrine instead of a child.", { resist: 0.1, care: 0.05 }),
      ],
    },
    {
      id: "brotherhood",
      year: 880,
      was: "A brotherhood of rogue Blades began collecting the beasts.",
      twists: [
        tw("no-brotherhood", "The rogue brotherhood was caught on its first night and never grew.", { safe: 0.1 }),
        tw("brotherhood-rules", "The rogue brotherhood won and now taxes every village.", { money: -4, trouble: 0.1, gain: { body: 0.05 } }),
        tw("brotherhood-heroes", "The brotherhood turned against its founder and became healers.", { heal: 2, care: 0.05 }),
      ],
    },
    {
      id: "trade",
      year: 760,
      was: "The valleys stayed closed to the outside world.",
      twists: [
        tw("open-valleys", "The valleys opened their passes to merchants from far away.", { money: 6, discount: 0.1 }),
        tw("sealed-valleys", "The passes were sealed with a great barrier that still stands.", { safe: 0.1, money: -3 }),
        tw("hired-out", "The villages hire their Blades out to foreign kings.", { money: 5, trouble: 0.1 }),
      ],
    },
  ],
  shore: [
    {
      id: "carving",
      year: 0,
      was: "The founders carved the city out of the dark.",
      twists: [
        tw("two-cities", "The founders quarrelled and carved two rival cities.", { trouble: 0.15, gain: { spirit: 0.05 } }),
        tw("no-wall", "The founders never built the outer wall.", { trouble: 0.2, gain: { body: 0.05 } }),
        tw("bright-city", "The founders lit the city with a sun of their own making.", { mood: 3, heal: 1 }),
      ],
    },
    {
      id: "academy",
      year: 200,
      was: "The guardian academy opened and the Long Watch began.",
      twists: [
        tw("no-academy", "There is no academy: guardians are chosen by the blade itself.", { learn: -0.05, luck: 0.03 }),
        tw("open-academy", "The academy admits anyone whose soul is heavy enough, noble or not.", { learn: 0.1 }),
        tw("strict-academy", "The academy expels anyone who fails a single test.", { learn: 0.05, mood: -3 }),
      ],
    },
    {
      id: "masks",
      year: 600,
      was: "Guardians who mixed their souls with wraiths rose in the Masked Rebellion.",
      twists: [
        tw("masks-won", "The Masked Rebellion won, and the masked now share the city.", { trouble: 0.1, gain: { spirit: 0.08 } }),
        tw("masks-never", "The first mask was destroyed before anyone wore it.", { safe: 0.1, gain: { spirit: -0.03 } }),
        tw("masks-allies", "The rebels made peace and now hunt wraiths beside the guardians.", { safe: 0.08, tech: 0.05 }),
      ],
    },
    {
      id: "weighing",
      year: 400,
      was: "Souls are weighed once, when they arrive.",
      twists: [
        tw("weigh-yearly", "Souls are weighed again every year, and the light ones sent back.", { mood: -2, gain: { spirit: 0.06 } }),
        tw("no-weighing", "The scales were broken long ago, and no one is weighed at all.", { trouble: 0.1, luck: 0.03 }),
        tw("weigh-deeds", "The scales weigh deeds instead of power.", { care: 0.05, mood: 2 }),
      ],
    },
    {
      id: "thinking-wraiths",
      year: 900,
      was: "Wraiths learned to think.",
      twists: [
        tw("dumb-wraiths", "Wraiths never learned to think, and hunt like animals still.", { safe: 0.1 }),
        tw("wraith-envoys", "Thinking wraiths sent envoys, and a truce is being talked over.", { trouble: -0.1, mood: 1 }),
        tw("wraith-kings", "A thinking wraith crowned itself and rules the outer dark.", { trouble: 0.2, gain: { body: 0.05 } }),
      ],
    },
    {
      id: "traitor",
      year: 950,
      was: "Someone inside the walls began helping the wraiths.",
      twists: [
        tw("traitor-caught", "The traitor was caught and named in the square.", { safe: 0.08, mood: 1 }),
        tw("many-traitors", "There was not one traitor but a whole hall of them.", { trouble: 0.15, mood: -1 }),
        tw("traitor-hero", "The traitor turned out to be spying on the wraiths for the city.", { luck: 0.03 }),
      ],
    },
  ],
  sands: [
    {
      id: "empire",
      year: 280,
      was: "The Old Empire fell, and its magic school with it.",
      twists: [
        tw("empire-stands", "The Old Empire never fell, and one school still teaches all magic.", { learn: 0.08, discount: -0.1 }),
        tw("empire-split", "The empire split into two empires that still fight.", { trouble: 0.15, money: 3 }),
        tw("empire-sunk", "The capital sank into the sand in a single night.", { luck: 0.04, trouble: 0.05 }),
      ],
    },
    {
      id: "towers",
      year: 300,
      was: "Towers rose out of the desert overnight.",
      twists: [
        tw("no-towers", "The towers never rose, and spirits sleep under the sand still.", { trouble: -0.1, gain: { spirit: -0.04 } }),
        tw("twice-towers", "Twice as many towers rose, and half are still unclimbed.", { luck: 0.04, trouble: 0.1 }),
        tw("towers-fell", "The towers rose and fell again within a century.", { money: 2, read: 0.1 }),
      ],
    },
    {
      id: "companies",
      year: 700,
      was: "Trading companies with private armies carved up the kingdoms.",
      twists: [
        tw("no-companies", "The kings banned private armies, and the companies stayed small.", { safe: 0.08, money: -2 }),
        tw("one-company", "One company bought every kingdom and runs them as a business.", { money: 6, mood: -2 }),
        tw("guild-desert", "The companies became guilds that train anyone who pays.", { learn: 0.06, money: -1 }),
      ],
    },
    {
      id: "order",
      year: 950,
      was: "A secret order in black began gathering every mote.",
      twists: [
        tw("order-public", "The order in black came out openly and is now a church.", { resist: 0.05, trouble: 0.05 }),
        tw("order-broken", "The order in black was broken up by its own members.", { safe: 0.08 }),
        tw("order-rules", "The order in black already rules three of the seven nations.", { trouble: 0.2, gain: { control: 0.05 } }),
      ],
    },
    {
      id: "rivers",
      year: 500,
      was: "The great river dried up.",
      twists: [
        tw("river-flows", "The great river never dried, and the desert is half green.", { heal: 2, money: 3 }),
        tw("river-moves", "The river moves each year, and towns move with it.", { luck: 0.03, mood: -1 }),
        tw("river-mote", "The dry river bed is full of loose motes.", { gain: { spirit: 0.06 } }),
      ],
    },
    {
      id: "pact",
      year: 820,
      was: "Spirits bind only to those who conquer a tower.",
      twists: [
        tw("free-spirits", "Spirits choose whom they like, tower or no tower.", { luck: 0.04 }),
        tw("sold-spirits", "Spirits are bought and sold in the markets.", { money: -3, tech: 0.06 }),
        tw("angry-spirits", "The spirits rose against their binders, and the binders lost.", { trouble: 0.15, resist: 0.05 }),
      ],
    },
  ],
  tenka: [
    {
      id: "hermits",
      year: 120,
      was: "Hermits on the mountains taught ki to anyone who climbed high enough.",
      twists: [
        tw("closed-peaks", "The hermits stopped teaching and closed the mountain paths.", { learn: -0.1, gain: { body: 0.05 } }),
        tw("hermit-schools", "The hermits came down and built schools in every town.", { learn: 0.1, tech: 0.05 }),
        tw("hermit-war", "The hermits fought each other, and only one school survived.", { trouble: 0.1, tech: 0.08 }),
      ],
    },
    {
      id: "invaders",
      year: 400,
      was: "Ships from the stars came, and warlords conquered for sport.",
      twists: [
        tw("no-ships", "The ships from the stars never came.", { trouble: -0.15, gain: { spirit: -0.04 } }),
        tw("invaders-stayed", "The star warlords won and still rule from their ships.", { trouble: 0.25, gain: { body: 0.1, spirit: 0.05 } }),
        tw("invaders-friends", "The star visitors came to trade, not to fight.", { money: 5, learn: 0.05 }),
      ],
    },
    {
      id: "tournaments",
      year: 800,
      was: "The great tournaments began, and peace came with them.",
      twists: [
        tw("no-tournaments", "The tournaments were banned after the first one ended in a riot.", { arena: -0.5, trouble: 0.05 }),
        tw("deadly-tournaments", "The tournaments are fought to the death.", { arena: 0.5, life: -2 }),
        tw("tournament-law", "Every quarrel, even between kings, is settled in the ring.", { safe: 0.1, gain: { body: 0.05 } }),
      ],
    },
    {
      id: "gods-wake",
      year: 950,
      was: "The gods woke up, bored.",
      twists: [
        tw("gods-sleep", "The gods never woke, and Tenka is left to itself.", { trouble: -0.1 }),
        tw("gods-teach", "The gods woke up and decided to teach.", { learn: 0.1, gain: { spirit: 0.05 } }),
        tw("gods-hungry", "The gods woke up hungry for worship and take a tithe.", { money: -4, luck: 0.04 }),
      ],
    },
    {
      id: "menders",
      year: 650,
      was: "The temple menders learned to close wounds with ki.",
      twists: [
        tw("no-menders", "The menders' art was lost in a fire.", { heal: -3 }),
        tw("mender-everywhere", "Every village has a mender, paid by the crown.", { heal: 3, care: 0.05 }),
        tw("menders-sell", "The menders sell healing at prices only lords can pay.", { heal: 1, money: -3 }),
      ],
    },
    {
      id: "rite",
      year: 700,
      was: "The Returning Rite was found, letting love call the dead back once.",
      twists: [
        tw("no-rite", "The Returning Rite was never found.", { care: -0.05, mood: -1 }),
        tw("rite-banned", "The Returning Rite was banned as too costly.", { life: 1 }),
        tw("rite-twice", "The rite works twice for those who are loved enough.", { care: 0.08, bond: 0.1 }),
      ],
    },
  ],
  grey: [
    {
      id: "underground",
      year: 200,
      was: "The hungry ruled the dark under the old city.",
      twists: [
        tw("hungry-surface", "The hungry came up and live openly among humans.", { trouble: 0.15, mood: -2 }),
        tw("hungry-few", "Only a few hundred hungry ever lived, hunted nearly to the end.", { safe: 0.1 }),
        tw("hungry-pact", "The hungry signed a pact to feed only on the dying.", { safe: 0.08, care: 0.05 }),
      ],
    },
    {
      id: "bureau",
      year: 500,
      was: "A secret Bureau formed to hunt the hungry.",
      twists: [
        tw("no-bureau", "No Bureau formed; families hunt the hungry themselves.", { trouble: 0.15, gain: { body: 0.06 } }),
        tw("public-bureau", "The Bureau is public, with posters on every corner.", { safe: 0.1, mood: -1 }),
        tw("bureau-hungry", "The Bureau was founded by one of the hungry.", { tech: 0.08 }),
      ],
    },
    {
      id: "organ-weapons",
      year: 540,
      was: "The Bureau began forging weapons from the organs of the hungry.",
      twists: [
        tw("no-organ-weapons", "Organ weapons were outlawed as too cruel.", { safe: -0.05, mood: 1 }),
        tw("organ-markets", "Organ weapons are sold in back alleys to anyone.", { trouble: 0.1, money: -2 }),
        tw("living-weapons", "The weapons stay alive and have to be fed.", { tech: 0.06, mood: -2 }),
      ],
    },
    {
      id: "masked-wars",
      year: 800,
      was: "Masked groups fought Bureau squads every night.",
      twists: [
        tw("masks-peace", "The masked groups and the Bureau signed a ceasefire.", { safe: 0.12 }),
        tw("masks-won-grey", "The masked groups won the wards east of the river.", { trouble: 0.15, money: 2 }),
        tw("masks-merged", "The strongest masked group joined the Bureau.", { learn: 0.06 }),
      ],
    },
    {
      id: "coffee",
      year: 880,
      was: "A café in the old ward began hiding the hungry who wanted to live quietly.",
      twists: [
        tw("no-cafe", "The café was burned down in its first year.", { care: -0.05 }),
        tw("cafes-everywhere", "There is a quiet café like it in every ward.", { mood: 2, safe: 0.05 }),
        tw("cafe-guild", "The café became a guild that teaches the hungry to hold back.", { gain: { control: 0.06 } }),
      ],
    },
    {
      id: "desperate",
      year: 950,
      was: "The Bureau began winning, and the underground grew desperate.",
      twists: [
        tw("underground-wins", "The underground is winning instead.", { trouble: 0.2, gain: { body: 0.05 } }),
        tw("stalemate", "Neither side is winning, and both are tired.", { mood: -1, trouble: -0.05 }),
        tw("third-side", "A third side has appeared, hunting both.", { trouble: 0.15, luck: 0.02 }),
      ],
    },
  ],
  lantern: [
    {
      id: "first-breath",
      year: 150,
      was: "A few swordsmen learned to breathe against the demons.",
      twists: [
        tw("no-breath", "No one learned to breathe against them for three more centuries.", { trouble: 0.15, gain: { body: 0.05 } }),
        tw("breath-common", "Breathing styles spread to every farmer's child.", { learn: 0.08, safe: 0.05 }),
        tw("breath-secret", "The breathing styles are a secret kept by one family.", { tech: 0.08, learn: -0.05 }),
      ],
    },
    {
      id: "order",
      year: 400,
      was: "A noble family gathered the hunters into the Lantern Order.",
      twists: [
        tw("no-order", "There is no Order: hunters work alone for bounties.", { money: 4, trouble: 0.1 }),
        tw("two-orders", "Two Orders were founded and compete for every demon.", { tech: 0.05, mood: -1 }),
        tw("crown-order", "The Emperor runs the Order and pays its hunters well.", { money: 5, mood: -1 }),
      ],
    },
    {
      id: "dawn-steel",
      year: 420,
      was: "The first dawn-steel was forged.",
      twists: [
        tw("no-dawn-steel", "Dawn-steel was never forged; hunters burn demons instead.", { trouble: 0.1, gain: { spirit: 0.05 } }),
        tw("dawn-common", "Dawn-steel is common, even in kitchen knives.", { safe: 0.1, discount: 0.1 }),
        tw("dawn-rare", "Only twelve dawn-steel blades exist.", { luck: 0.03, trouble: 0.05 }),
      ],
    },
    {
      id: "long-night",
      year: 700,
      was: "The Bells cut the Order to pieces in the Long Night.",
      twists: [
        tw("no-long-night", "The Bells were cut down before the Long Night began.", { safe: 0.1 }),
        tw("night-endless", "The Long Night never really ended in the north.", { trouble: 0.2, gain: { body: 0.06 } }),
        tw("bells-turned", "Two of the Bells turned on the Demon King.", { luck: 0.03, tech: 0.04 }),
      ],
    },
    {
      id: "lamps",
      year: 900,
      was: "Gas lamps came to the cities.",
      twists: [
        tw("no-lamps", "The cities stayed dark, and demons hunt in them freely.", { trouble: 0.15 }),
        tw("sun-lamps", "Someone made lamps that burn like the sun.", { safe: 0.12, money: -1 }),
        tw("lamp-cult", "A cult worships the lamps and guards them with its life.", { resist: 0.05 }),
      ],
    },
    {
      id: "last-century",
      year: 950,
      was: "The Demon King entered his last hundred years.",
      twists: [
        tw("king-young", "The Demon King found a way to grow young again.", { trouble: 0.2, gain: { spirit: 0.05 } }),
        tw("king-gone", "The Demon King vanished without a trace.", { trouble: -0.1, mood: 2 }),
        tw("king-heir", "The Demon King has named an heir.", { trouble: 0.15, tech: 0.04 }),
      ],
    },
  ],
  capital: [
    {
      id: "golden",
      year: 100,
      was: "The strongest exorcist who ever lived walked the Golden Age.",
      twists: [
        tw("golden-curse", "The strongest of the Golden Age was a curse, not an exorcist.", { trouble: 0.15, gain: { spirit: 0.05 } }),
        tw("golden-teacher", "The strongest of the Golden Age wrote everything down.", { read: 0.2, tech: 0.06 }),
        tw("golden-two", "Two equals walked the Golden Age and destroyed each other.", { luck: 0.03 }),
      ],
    },
    {
      id: "clans",
      year: 300,
      was: "The old clans began hoarding arts and marrying for them.",
      twists: [
        tw("no-clans", "The clans were broken up, and arts are taught to anyone.", { learn: 0.08, money: -2 }),
        tw("one-clan", "One clan swallowed all the others.", { trouble: 0.1, money: 3 }),
        tw("clan-schools", "Each clan runs a school and takes outsiders.", { learn: 0.05, bond: 0.05 }),
      ],
    },
    {
      id: "quiet",
      year: 700,
      was: "Curses grew fewer, and exorcists with them.",
      twists: [
        tw("never-quiet", "Curses never grew fewer; the capital has never known quiet.", { trouble: 0.2, gain: { control: 0.05 } }),
        tw("very-quiet", "Curses almost vanished for two hundred years.", { safe: 0.12, gain: { spirit: -0.04 } }),
        tw("quiet-lie", "The quiet was a lie: curses were being hidden, not cleared.", { trouble: 0.1, luck: 0.03 }),
      ],
    },
    {
      id: "college",
      year: 760,
      was: "The Exorcists' College opened in the hills.",
      twists: [
        tw("no-college", "There is no college: exorcists learn on the job.", { learn: -0.08, gain: { body: 0.05 } }),
        tw("college-city", "The college is a whole city with walls of its own.", { safe: 0.08, learn: 0.05 }),
        tw("college-closed", "The college shut after a scandal and reopened only lately.", { mood: -1, luck: 0.02 }),
      ],
    },
    {
      id: "surging",
      year: 950,
      was: "Curses began surging again.",
      twists: [
        tw("surge-sooner", "The surge began fifty years sooner, before anyone was ready.", { trouble: 0.15, gain: { spirit: 0.04 } }),
        tw("surge-broken", "A young exorcist broke the surge at its source.", { safe: 0.1 }),
        tw("surge-sold", "The surge is being sold: clans buy curses to train on.", { money: 2, trouble: 0.1 }),
      ],
    },
    {
      id: "stirring",
      year: 970,
      was: "Something very old began to stir.",
      twists: [
        tw("old-asleep", "The old thing went back to sleep.", { mood: 1 }),
        tw("old-awake", "The old thing is fully awake and walking the capital.", { trouble: 0.25, gain: { control: 0.05 } }),
        tw("old-friendly", "The old thing is awake and curious, not cruel.", { luck: 0.04 }),
      ],
    },
  ],
  wilds: [
    {
      id: "ruins",
      year: 250,
      was: "The old civilisations fell and left their treasure.",
      twists: [
        tw("ruins-guarded", "The ruins are still guarded by what built them.", { trouble: 0.15, luck: 0.04 }),
        tw("ruins-looted", "Every ruin was looted bare a century ago.", { luck: -0.03, safe: 0.05 }),
        tw("ruins-living", "One of the old civilisations is still alive, far out.", { learn: 0.05, read: 0.1 }),
      ],
    },
    {
      id: "guild",
      year: 400,
      was: "Hunters formed a guild and began licensing their own.",
      twists: [
        tw("no-guild", "There is no guild: anyone can call themselves a hunter.", { trouble: 0.1, money: 2 }),
        tw("guild-state", "The guild became a kingdom of its own.", { safe: 0.08, money: 3 }),
        tw("guild-strict", "The guild exam kills nine in ten who take it.", { gain: { body: 0.06 }, life: -1 }),
      ],
    },
    {
      id: "vows",
      year: 600,
      was: "Hunters learned that a vow makes aura stronger.",
      twists: [
        tw("no-vows", "Vows were never discovered.", { tech: -0.05, safe: 0.05 }),
        tw("vows-public", "Every hunter's vows are written in a public register.", { mood: -1, tech: 0.05 }),
        tw("vow-markets", "Vows can be traded between hunters.", { money: 2, tech: 0.06 }),
      ],
    },
    {
      id: "phantoms",
      year: 800,
      was: "A gang of aura thieves terrorised the cities.",
      twists: [
        tw("no-phantoms", "The thieves' gang was broken up in its first year.", { safe: 0.1 }),
        tw("phantoms-rule", "The thieves' gang runs the cities' underworld still.", { trouble: 0.15, money: 2 }),
        tw("phantoms-heroes", "The thieves only ever stole from the guild's richest.", { luck: 0.03 }),
      ],
    },
    {
      id: "beasts-wilds",
      year: 520,
      was: "The great beasts were driven back past the forests.",
      twists: [
        tw("beasts-back", "The great beasts came back and live at the forest edge.", { trouble: 0.15, gain: { body: 0.05 } }),
        tw("beasts-gone", "The great beasts died out.", { safe: 0.1, luck: -0.02 }),
        tw("beasts-ridden", "Hunters ride the great beasts like horses.", { travel: true }),
      ],
    },
    {
      id: "edge",
      year: 950,
      was: "Maps began to be drawn of the lands beyond the edge.",
      twists: [
        tw("edge-closed", "The lands beyond the edge closed again.", { safe: 0.05, luck: -0.02 }),
        tw("edge-settled", "Towns already stand beyond the edge.", { money: 3, luck: 0.03 }),
        tw("edge-came", "Something from beyond the edge came over.", { trouble: 0.2, gain: { spirit: 0.05 } }),
      ],
    },
  ],
  grimoire: [
    {
      id: "archmage",
      year: 30,
      was: "The first Archmage united the warring houses.",
      twists: [
        tw("no-archmage", "The first Archmage died young, and the houses never united.", { trouble: 0.2, gain: { spirit: 0.05 } }),
        tw("archmage-lives", "The first Archmage never died and still rules.", { safe: 0.1, mood: -2 }),
        tw("archmage-peasant", "The first Archmage was a peasant, and peasants are proud of it.", { mood: 2, learn: 0.04 }),
      ],
    },
    {
      id: "houses",
      year: 300,
      was: "Noble houses grew rich while the edge villages were forgotten.",
      twists: [
        tw("houses-fell", "The noble houses fell in a peasant uprising.", { money: 2, trouble: 0.1 }),
        tw("houses-generous", "The noble houses fund schools in every village.", { learn: 0.08 }),
        tw("houses-closed", "The noble houses walled themselves inside the capital.", { money: -2, safe: 0.05 }),
      ],
    },
    {
      id: "ceremony",
      year: 350,
      was: "Every child binds a spell tome at the Chapter-well at thirteen.",
      twists: [
        tw("ceremony-ten", "Tomes are bound at ten, not thirteen.", { learn: 0.05, life: -1 }),
        tw("ceremony-bought", "Tomes are bought, not given, and peasants rarely get one.", { money: -3, luck: 0.03 }),
        tw("ceremony-twice", "A tome can choose you twice in a lifetime.", { luck: 0.05 }),
      ],
    },
    {
      id: "orders",
      year: 600,
      was: "The Crown's knight orders began competing for glory.",
      twists: [
        tw("no-orders", "There are no knight orders: the Crown fights its own wars.", { trouble: 0.1 }),
        tw("one-order", "All the orders merged into one great order.", { safe: 0.08, mood: -1 }),
        tw("orders-free", "Knight orders sell their service to the highest bidder.", { money: 4, trouble: 0.05 }),
      ],
    },
    {
      id: "borders",
      year: 800,
      was: "Neighbouring kingdoms began probing the borders.",
      twists: [
        tw("borders-war", "The neighbours invaded, and the war goes on.", { trouble: 0.2, gain: { body: 0.05 } }),
        tw("borders-trade", "The neighbours came to trade, and the borders are open.", { money: 4, discount: 0.05 }),
        tw("borders-wall", "A wall of light was raised along every border.", { safe: 0.1 }),
      ],
    },
    {
      id: "veil",
      year: 950,
      was: "Demons began stirring behind the veil of the underworld.",
      twists: [
        tw("veil-torn", "The veil is already torn in three places.", { trouble: 0.2, gain: { spirit: 0.06 } }),
        tw("veil-sealed", "The veil was sealed shut by a great sacrifice.", { safe: 0.1, mood: -1 }),
        tw("veil-trade", "Small demons cross the veil to trade.", { money: 2, luck: 0.03 }),
      ],
    },
  ],
  heroes: [
    {
      id: "dawn",
      year: 150,
      was: "A glowing baby was born, then thousands.",
      twists: [
        tw("dawn-late", "The first gifts appeared a century later than they did.", { learn: -0.05, safe: 0.05 }),
        tw("dawn-adults", "Gifts woke in adults too, all at once.", { trouble: 0.15 }),
        tw("dawn-few", "Only one child in a thousand has a gift.", { luck: 0.03, trouble: -0.05 }),
      ],
    },
    {
      id: "chaos",
      year: 300,
      was: "Gift crime spread, and vigilantes rose.",
      twists: [
        tw("no-vigilantes", "Gifts were outlawed outright, and the users went underground.", { trouble: 0.1, mood: -2 }),
        tw("vigilantes-rule", "The vigilantes took over the government.", { safe: 0.05, mood: -1 }),
        tw("chaos-short", "The Age of Chaos lasted five years, not two centuries.", { safe: 0.1 }),
      ],
    },
    {
      id: "licensing",
      year: 500,
      was: "Heroes began to be licensed, ranked and paid.",
      twists: [
        tw("no-licences", "Heroes were never licensed: anyone may play hero.", { trouble: 0.1, money: 2 }),
        tw("hero-celebrities", "Heroes are paid like film stars and live like them.", { money: 4, mood: -1 }),
        tw("hero-service", "Every gifted person serves two years as a hero by law.", { learn: 0.05, gain: { body: 0.05 } }),
      ],
    },
    {
      id: "villains",
      year: 520,
      was: "Villainy became a career.",
      twists: [
        tw("villain-guild", "Villains unionised and follow a code.", { safe: 0.05, luck: 0.02 }),
        tw("villain-few", "There are hardly any villains left.", { safe: 0.12, gain: { body: -0.04 } }),
        tw("villain-state", "A villain league runs a city of its own.", { trouble: 0.15 }),
      ],
    },
    {
      id: "academy",
      year: 600,
      was: "The great hero academy opened.",
      twists: [
        tw("no-academy-h", "There is no hero academy: agencies train their own.", { learn: -0.05, money: 2 }),
        tw("many-academies", "There is a hero academy in every district.", { learn: 0.06 }),
        tw("villain-academy", "A rival academy trains villains, openly.", { trouble: 0.1, tech: 0.05 }),
      ],
    },
    {
      id: "greatest",
      year: 950,
      was: "The city's greatest hero began to grow old.",
      twists: [
        tw("greatest-young", "The city's greatest hero is young and at their peak.", { safe: 0.1 }),
        tw("greatest-gone", "The city's greatest hero has already fallen.", { trouble: 0.2, gain: { body: 0.05 } }),
        tw("greatest-villain", "The city's greatest hero was a villain all along.", { trouble: 0.15, mood: -2 }),
      ],
    },
  ],
};

const BY_ID = new Map<string, { world: WorldId; point: TurningPoint; twist: Twist }>();
for (const [world, points] of Object.entries(TURNING_POINTS) as [WorldId, TurningPoint[]][])
  for (const point of points) for (const twist of point.twists) BY_ID.set(`${world}/${twist.id}`, { world, point, twist });

/** A twist by "world/id". */
export const twistOf = (key: string) => BY_ID.get(key);

/** How many different branches a world's history can take: one twist, or two from different turning points. */
export function branchCount(world: WorldId): number {
  const n = TURNING_POINTS[world].length;
  return n * 3 + ((n * (n - 1)) / 2) * 9;
}

export const ALL_BRANCHES = (Object.keys(TURNING_POINTS) as WorldId[]).reduce((s, w) => s + branchCount(w), 0);

/**
 * The branch a life is born on: none (the main timeline), one twist or two,
 * from turning points that happened before the birth year.
 */
export function rollBranch(world: WorldId, birthYear: number, rand: () => number): string[] {
  const points = TURNING_POINTS[world].filter((p) => p.year <= birthYear);
  const r = rand();
  const n = r < 0.45 || !points.length ? 0 : r < 0.85 || points.length < 2 ? 1 : 2;
  const out: string[] = [];
  const pool = [...points];
  for (let i = 0; i < n; i++) {
    const p = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    out.push(`${world}/${p.twists[Math.floor(rand() * 3)].id}`);
  }
  return out;
}

/** The sum of one everyday effect over the twists of this life's branch. */
export function branchFx(l: Life, key: Exclude<keyof LifeFx, "gain">): number {
  let n = 0;
  for (const k of l.branch ?? []) {
    const v = twistOf(k)?.twist.fx[key];
    if (typeof v === "number") n += v;
    else if (v === true) n += 1;
  }
  return n;
}

export function branchGain(l: Life, stat: "body" | "spirit" | "control" | "mind" | "charm"): number {
  let n = 0;
  for (const k of l.branch ?? []) n += twistOf(k)?.twist.fx.gain?.[stat] ?? 0;
  return n;
}

/** The branch in words: "What if… the ships from the stars never came." */
export function branchText(l: Life): string[] {
  return (l.branch ?? []).map((k) => twistOf(k)?.twist.text ?? "").filter(Boolean);
}
