// Kakusei Life: every people's last evolution, its deathless form. It grows
// out of either of the people's second forms, from age 40, once the life has
// stood at rank SS (2,000) on the one ladder, or, in a world whose own top is
// below SS (Grey City, the Lantern Era, Hero City), at power 10 of 10 there:
// since 0.40, so every people's deathless form can be reached in a first life
// at home (the goal bots found Grey City's could not). Taking it ends the Blood road to
// the Undying: old age can't take you and the years stop wearing you down, but
// your blood no longer quickens, so no more children are born to you. All the
// names are Kakusei's own; the oni, tengu and heavenly fox are from Japanese
// folklore.
import type { Life } from "./core.ts";
import type { FormDef } from "./forms.ts";
import { ceiling } from "./universe.ts";

/** Universal power a deathless form asks for: rank SS. */
export const DEATHLESS_AT = 2000;

/** A world too small for rank SS: its own top (power 10 of 10) is below it on the one ladder. */
export const belowSS = (w: Life["world"]) => ceiling(w).top < DEATHLESS_AT;

/** Ready for a deathless form's power: rank SS once, or power 10 of 10 in a world whose top is below SS. */
export const deathlessReady = (l: Life) => (l.best?.universal ?? 0) >= DEATHLESS_AT || ((l.best?.tier ?? 0) >= 10 && belowSS(l.world));

type D = Omit<FormDef, "stage" | "needs" | "test" | "of"> & { of: string[] };

const NEEDS = "Your people's second form, age 40, and rank SS (2,000) on the one ladder at least once (in a world whose top is below SS, power 10 of 10 there)";
const test = deathlessReady;

const LIST: D[] = [
  {
    id: "f3-undimmed", of: ["*/human", "shore/living"], name: "Undimmed",
    blurb: "A human who refused to grow old: the body stops at its best year and stays there.",
    combat: "10% harder hits, 10% less taken, and 2 health back each round.", life: "Body and mind training give 5% more.", limit: "Everyone you know grows old without you.",
    fx: { dealt: 0.1, taken: 0.1, regen: 2 }, lx: { gain: { body: 0.05, mind: 0.05 } },
  },
  {
    id: "f3-undying-star", of: ["tenka/star"], name: "Undying Star",
    blurb: "A star-born body that burns forever without burning out.",
    combat: "14% harder hits, and 10% more when you're nearly beaten.", life: "Every close call still marks you stronger.", limit: "You can't stop looking for a fight worth having.",
    fx: { dealt: 0.14, desperate: 0.1 }, lx: { trouble: 0.02 },
  },
  {
    id: "f3-world-root", of: ["tenka/green"], name: "World-Root",
    blurb: "You root into the world itself: cut you down and you grow back from the stump.",
    combat: "5 health back each round and 8% less taken.", life: "Wounds heal faster and lost limbs grow back.", limit: "You feel every forest that burns, anywhere.",
    fx: { regen: 5, taken: 0.08 }, lx: { heal: 6, regrow: true },
  },
  {
    id: "f3-glass-eternal", of: ["sands/dune"], name: "Glass Eternal",
    blurb: "The desert's heat fused you into living glass the years can't scratch.",
    combat: "12% less taken, and a ward of 10 before every fight.", life: "Heat and thirst mean nothing to you.", limit: "A hard enough blow rings through you like a bell.",
    fx: { taken: 0.12, ward: 10 }, lx: { resist: 0.1 },
  },
  {
    id: "f3-unsetting-lamp", of: ["shore/soul"], name: "Unsetting Lamp",
    blurb: "A soul that burns so steadily no current can pull it under.",
    combat: "15 more presence, 8% less taken, and fear can't freeze you.", life: "The ferrymen bow when you pass.", limit: "The dead keep asking you for directions.",
    fx: { presence: 0.15, taken: 0.08, steady: true }, lx: { mood: 2 },
  },
  {
    id: "f3-fed-forever", of: ["grey/hungry"], name: "The Fed-Forever",
    blurb: "Your hunger finally has no bottom, and neither does your life.",
    combat: "14% of the damage you deal heals you, and 2 health back each round.", life: "You heal fast when you're fed.", limit: "The hunters' bureau keeps a file on you that never closes.",
    fx: { drain: 0.14, regen: 2 }, lx: { heal: 4, trouble: 0.03 },
  },
  {
    id: "f3-evergreen-crown", of: ["grimoire/elder"], name: "Evergreen Crown",
    blurb: "Elves age slowly; you stop. Your hair turns the green of the first forest.",
    combat: "8% more dodging and 5% more perfect hits.", life: "A little more luck, and every god's favour comes easier.", limit: "Young elves treat you like a shrine.",
    fx: { dodge: 0.08, crit: 0.05 }, lx: { luck: 0.1 },
  },
  {
    id: "f3-mountain-heart", of: ["grimoire/stone"], name: "Mountain-Heart",
    blurb: "Your heart turns to the stone of the deep roots: it beats once a day and never stops.",
    combat: "15% less taken, and bleeding can't take hold.", life: "Ore comes up for you as if it wanted to.", limit: "You sink like a stone in water.",
    fx: { taken: 0.15, nobleed: true }, lx: { money: 3 },
  },
  {
    id: "f3-bottomless-malice", of: ["capital/cursed"], name: "Bottomless Malice",
    blurb: "So much malice soaked into you that it keeps the body going on its own.",
    combat: "10% harder hits and a 10% chance to curse a foe so it can't heal.", life: "Curses and sickness slide off you.", limit: "Exorcists can smell you three streets away.",
    fx: { dealt: 0.1, curse: 0.1 }, lx: { resist: 0.15, trouble: 0.02 },
  },
  {
    id: "f3-old-hunt", of: ["wilds/wild"], name: "The Old Hunt",
    blurb: "You become what the oldest stories warn hunters about: a beast that doesn't die.",
    combat: "10% harder hits, 6% more dodging and keen senses.", life: "Fewer ambushes: things that hunt know better.", limit: "Dogs won't stay in the same house as you.",
    fx: { dealt: 0.1, dodge: 0.06, sense: 0.1 }, lx: { safe: 0.1 },
  },
  {
    id: "f3-perfect-specimen", of: ["heroes/shaped"], name: "Perfect Specimen",
    blurb: "Every cell rewritten to the perfect pattern, copied over itself forever.",
    combat: "8% harder hits, 8% less taken and 2 health back each round.", life: "Training of every kind gives 4% more.", limit: "Laboratories would pay anything for a drop of your blood.",
    fx: { dealt: 0.08, taken: 0.08, regen: 2 }, lx: { gain: { body: 0.04, spirit: 0.04, control: 0.04, mind: 0.04 } },
  },
  {
    id: "f3-clan-eternal", of: ["valleys/kin"], name: "Clan-Eternal",
    blurb: "You and the clan's beast become one being that lives as long as the clan's name is spoken.",
    combat: "10% harder hits and 10% more presence.", life: "Bonds grow faster.", limit: "If the clan's name is ever forgotten, you'll feel it.",
    fx: { dealt: 0.1, presence: 0.1 }, lx: { bond: 0.1 },
  },
  {
    id: "f3-warlord-undying", of: ["grimoire/orc"], name: "Warlord Undying",
    blurb: "The war-songs say you can't die, and the songs became true.",
    combat: "12% harder hits, and 4 health back each round once you're below 40.", life: "Followers come to you more easily.", limit: "Every chief who wants your songs wants your head.",
    fx: { dealt: 0.12, rally: 4 }, lx: { bond: 0.05, trouble: 0.02 },
  },
  {
    id: "f3-clockwork-heart", of: ["grimoire/gnome"], name: "Clockwork Heart",
    blurb: "You built yourself a heart of gears that will tick long after the hills wear down.",
    combat: "Weapons work 20% better for you, and 5% more dodging.", life: "Better runes, and a little money from your tinkering.", limit: "You must wind yourself every morning.",
    fx: { weapon: 0.2, dodge: 0.05 }, lx: { craft: 0.2, money: 2 },
  },
  {
    id: "f3-titan-blood", of: ["wilds/giant"], name: "Titan-Blood",
    blurb: "The blood of the first giants wakes: you grow, slowly, forever.",
    combat: "15% harder hits and 8% less taken.", life: "Body training gives 8% more.", limit: "Doors, beds and boats are all too small now.",
    fx: { dealt: 0.15, taken: 0.08 }, lx: { gain: { body: 0.08 } },
  },
  {
    id: "f3-tide-without-end", of: ["shore/mer"], name: "Tide Without End",
    blurb: "You become the tide in a body: it goes out, and it always comes back.",
    combat: "4 health back each round and 6% more dodging.", life: "Wounds heal faster.", limit: "Far from the sea, you feel the tide pulling at you.",
    fx: { regen: 4, dodge: 0.06 }, lx: { heal: 4 },
  },
  {
    id: "f3-last-mountain-oni", of: ["tenka/oni"], name: "Oni of the Last Mountain",
    blurb: "The oni in the oldest stories never die; now you're one of them.",
    combat: "15% harder hits and 8% more presence.", life: "Body training gives 5% more.", limit: "Villages hang charms against you on their gates.",
    fx: { dealt: 0.15, presence: 0.08 }, lx: { gain: { body: 0.05 }, trouble: 0.02 },
  },
  {
    id: "f3-great-mountain-tengu", of: ["valleys/tengu"], name: "Great Mountain Tengu",
    blurb: "Feathers of iron and a thousand years of mountain wind behind you.",
    combat: "10% more dodging and 6% more perfect hits.", life: "Travel costs you no time.", limit: "Pride: you can't let an insult pass.",
    fx: { dodge: 0.1, crit: 0.06 }, lx: { travel: true },
  },
  {
    id: "f3-heaven-fox", of: ["lantern/fox"], name: "Heaven-Fox",
    blurb: "A thousand years of foxfire turn your fur to gold: the heavenly fox of the old tales.",
    combat: "8% more dodging, a 15% chance a foe backs down, and you see through tricks.", life: "Luck follows you.", limit: "Shrines want you as their god; some want you sealed.",
    fx: { dodge: 0.08, talk: 0.15, sense: 0.1 }, lx: { luck: 0.12 },
  },
  {
    id: "f3-joined-eternal", of: ["hybrid"], name: "The Joined Eternal",
    blurb: "Both bloods in you agree at last, and together they refuse to end.",
    combat: "8% harder hits, 8% less taken and 4% more dodging.", life: "Skills level a little faster.", limit: "Neither of your peoples quite claims you.",
    fx: { dealt: 0.08, taken: 0.08, dodge: 0.04 }, lx: { learn: 0.05 },
  },
  // Since 0.34: a second deathless form for every people (forms-more.ts has the rest of the new forms).
  {
    id: "f3-ever-wanderer", of: ["*/human", "shore/living"], name: "The Ever-Wanderer",
    blurb: "A human who outwalked old age: you keep going, and the years can't keep up.",
    combat: "8% more dodging, 8% harder hits, and you always move first.", life: "Luck follows you on every road.", limit: "You've seen every place twice and every friend die once.",
    fx: { dodge: 0.08, dealt: 0.08, first: true }, lx: { luck: 0.15 },
  },
  {
    id: "f3-living-constellation", of: ["tenka/star"], name: "Living Constellation",
    blurb: "Every scar on you became a star, and none of them fade.",
    combat: "12% less taken and 10% harder hits.", life: "Close calls still teach you.", limit: "Star-born across the sky can feel where you are.",
    fx: { taken: 0.12, dealt: 0.1 }, lx: { gain: { body: 0.04 }, trouble: 0.02 },
  },
  {
    id: "f3-thousand-peaks", of: ["tenka/oni"], name: "Oni of the Thousand Peaks",
    blurb: "The mountains remember your name and hold you up.",
    combat: "15% less taken and 6% harder hits.", life: "Ten more years, and bones like stone.", limit: "Every would-be hero wants your horns.",
    fx: { taken: 0.15, dealt: 0.06 }, lx: { life: 10, trouble: 0.03 },
  },
  {
    id: "f3-first-forest", of: ["tenka/green"], name: "The First Forest",
    blurb: "You become the forest the world first grew from.",
    combat: "4 health back each round and 6% harder hits.", life: "Lost limbs grow back, and wounds close fast.", limit: "Woodcutters' axes make you flinch from a mile away.",
    fx: { regen: 4, dealt: 0.06 }, lx: { regrow: true, heal: 4 },
  },
  {
    id: "f3-endless-wind", of: ["sands/dune"], name: "The Endless Wind",
    blurb: "You become the wind over the dunes, and the years can't catch the wind.",
    combat: "10% more dodging and 8% harder hits.", life: "Fewer ambushes on any road.", limit: "You can't sit still, even for a meal.",
    fx: { dodge: 0.1, dealt: 0.08 }, lx: { safe: 0.1 },
  },
  {
    id: "f3-shore-sovereign", of: ["shore/soul"], name: "Sovereign of the Shore",
    blurb: "A soul so heavy the Shore itself leans toward you.",
    combat: "12% harder hits, 10% less taken, and your presence weighs 10 more.", life: "Lesser souls bring you their troubles, and their thanks.", limit: "The High Houses don't like a soul heavier than theirs.",
    fx: { dealt: 0.12, taken: 0.1, presence: 0.1 }, lx: { mood: 2 },
  },
  {
    id: "f3-quiet-hunger", of: ["grey/hungry"], name: "The Quiet Hunger",
    blurb: "A hunger so old it no longer needs to feed.",
    combat: "4 health back each round and 10% harder hits.", life: "You can walk among people without wanting them.", limit: "The young hungry ask you how, and you can't explain it.",
    fx: { regen: 4, dealt: 0.1 }, lx: { mood: 2 },
  },
  {
    id: "f3-moon-fox", of: ["lantern/fox"], name: "Moon-Fox",
    blurb: "Your foxfire turns silver: a fox of the moon from the old tales.",
    combat: "10% more dodging and 8% harder hits.", life: "Luck follows you.", limit: "On full-moon nights you can't help playing tricks.",
    fx: { dodge: 0.1, dealt: 0.08 }, lx: { luck: 0.1 },
  },
  {
    id: "f3-curse-made-flesh", of: ["capital/cursed"], name: "Curse Made Flesh",
    blurb: "You stop carrying the family curse: you are it, and it can't die.",
    combat: "10% harder hits, 8% less taken and a 5% chance to curse.", life: "Curses bounce off you.", limit: "Your shadow sometimes moves on its own.",
    fx: { dealt: 0.1, taken: 0.08, curse: 0.05 }, lx: { resist: 0.2 },
  },
  {
    id: "f3-first-beast", of: ["wilds/wild"], name: "Blood of the First Beast",
    blurb: "The first beast of the deep wood wakes in you, and it never sleeps again.",
    combat: "10% harder hits and 3 health back each round.", life: "Wounds heal faster.", limit: "You growl when you're thinking.",
    fx: { dealt: 0.1, regen: 3 }, lx: { heal: 3 },
  },
  {
    id: "f3-world-shoulder", of: ["wilds/giant"], name: "World-Shoulderer",
    blurb: "Old stories say a giant holds up the sky. Now one does.",
    combat: "12% less taken and 8% harder hits.", life: "Body training gives 4% more.", limit: "Everything is built too small for you.",
    fx: { taken: 0.12, dealt: 0.08 }, lx: { gain: { body: 0.04 } },
  },
  {
    id: "f3-first-song", of: ["grimoire/elder"], name: "The First Song",
    blurb: "You remember the song the first forest was sung into being with.",
    combat: "8% more dodging, 8% harder hits and 10% sharper senses.", life: "Reading is quicker.", limit: "Birds stop to listen when you speak.",
    fx: { dodge: 0.08, dealt: 0.08, sense: 0.1 }, lx: { read: 0.1 },
  },
  {
    id: "f3-anvil-heart", of: ["grimoire/stone"], name: "Anvil Heart",
    blurb: "Your heart beats like a hammer on an anvil, and never stops.",
    combat: "14% less taken and 8% harder hits.", life: "You carve runes better.", limit: "You can't bear a badly made tool.",
    fx: { taken: 0.14, dealt: 0.08 }, lx: { craft: 0.1 },
  },
  {
    id: "f3-iron-tusk", of: ["grimoire/orc"], name: "Iron-Tusk Eternal",
    blurb: "Orcs live hard and not long. Not you, not any more.",
    combat: "12% harder hits, 6% less taken, and +3 health a round once you're below 40.", life: "You shrug off bad years.", limit: "You've outlived every war-band you ever ran with.",
    fx: { dealt: 0.12, taken: 0.06, rally: 3 }, lx: { mood: 1 },
  },
  {
    id: "f3-ten-thousand-gears", of: ["grimoire/gnome"], name: "Ten-Thousand-Gear",
    blurb: "You've rebuilt yourself so many times the years can't find the original.",
    combat: "8% more dodging, 8% more perfect hits, and weapons hit 15% harder.", life: "You build things faster.", limit: "You tick when you're nervous.",
    fx: { dodge: 0.08, crit: 0.08, weapon: 0.15 }, lx: { craft: 0.1 },
  },
  {
    id: "f3-final-shape", of: ["heroes/shaped"], name: "The Final Shape",
    blurb: "Your gift finished reshaping you, and the shape it chose doesn't age.",
    combat: "10% harder hits, 10% less taken and 2 health back each round.", life: "Agencies still want you on posters.", limit: "Doctors keep asking to study you.",
    fx: { dealt: 0.1, taken: 0.1, regen: 2 }, lx: { money: 2 },
  },
  {
    id: "f3-partner-eternal", of: ["valleys/kin"], name: "Partner Eternal",
    blurb: "You and your partner stop ageing on the same day, and walk on together.",
    combat: "10% harder hits, 8% less taken and 2 health back each round.", life: "Your partner fetches what you need.", limit: "You've forgotten what it's like to be alone.",
    fx: { dealt: 0.1, taken: 0.08, regen: 2 }, lx: { luck: 0.05 },
  },
  {
    id: "f3-cloud-throne", of: ["valleys/tengu"], name: "Cloud-Throne Hermit",
    blurb: "You sit above the clouds where no one ages, and come down only to teach.",
    combat: "10% more dodging, 6% more perfect hits and 6% harder hits.", life: "Techniques come faster.", limit: "Students camp outside your door for years.",
    fx: { dodge: 0.1, crit: 0.06, dealt: 0.06 }, lx: { tech: 0.05 },
  },
  {
    id: "f3-crown-of-the-deep", of: ["shore/mer"], name: "Crown of the Deep",
    blurb: "The deep sea crowns you, and the deep doesn't let its kings die.",
    combat: "10% less taken, 8% harder hits and 2 health back each round.", life: "Fewer ambushes on the water.", limit: "Storms follow you inland.",
    fx: { taken: 0.1, dealt: 0.08, regen: 2 }, lx: { safe: 0.05 },
  },
  {
    id: "f3-both-blooded", of: ["hybrid"], name: "Both-Blooded Eternal",
    blurb: "Each of your bloods keeps the other alive.",
    combat: "10% harder hits and 6% more dodging.", life: "Shared skills grow faster.", limit: "Both your peoples want you to speak for them.",
    fx: { dealt: 0.1, dodge: 0.06 }, lx: { skill: 0.05 },
  },
];

export const DEATHLESS_FORMS: FormDef[] = LIST.map((f) => ({ ...f, stage: 3, needs: NEEDS, test }));
