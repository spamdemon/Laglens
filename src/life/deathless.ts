// Kakusei Life: every people's last evolution, its deathless form. It grows
// out of either of the people's second forms, from age 40, once the life has
// stood at rank SS (2,000) on the one ladder. Taking it ends the Blood road to
// the Undying: old age can't take you and the years stop wearing you down, but
// your blood no longer quickens, so no more children are born to you. All the
// names are Kakusei's own; the oni, tengu and heavenly fox are from Japanese
// folklore.
import type { Life } from "./core.ts";
import type { FormDef } from "./forms.ts";

/** Universal power a deathless form asks for: rank SS. */
export const DEATHLESS_AT = 2000;

type D = Omit<FormDef, "stage" | "needs" | "test" | "of"> & { of: string[] };

const NEEDS = "Your people's second form, age 40, and rank SS (2,000) on the one ladder at least once";
const test = (l: Life) => (l.best?.universal ?? 0) >= DEATHLESS_AT;

const LIST: D[] = [
  {
    id: "f3-undimmed", of: ["*/human", "shore/living"], name: "Undimmed",
    blurb: "A human who refused to grow old: the body stops at its best year and stays there.",
    combat: "10% harder hits, 10% less taken, and 3 health back each round.", life: "Body and mind training give 5% more.", limit: "Everyone you know grows old without you.",
    fx: { dealt: 0.1, taken: 0.1, regen: 3 }, lx: { gain: { body: 0.05, mind: 0.05 } },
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
    combat: "15% more presence, and fear can't freeze you.", life: "The ferrymen bow when you pass.", limit: "The dead keep asking you for directions.",
    fx: { presence: 0.15, steady: true }, lx: { mood: 2 },
  },
  {
    id: "f3-fed-forever", of: ["grey/hungry"], name: "The Fed-Forever",
    blurb: "Your hunger finally has no bottom, and neither does your life.",
    combat: "12% of the damage you deal heals you, and 2 health back each round.", life: "You heal fast when you're fed.", limit: "The hunters' bureau keeps a file on you that never closes.",
    fx: { drain: 0.12, regen: 2 }, lx: { heal: 4, trouble: 0.03 },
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
];

export const DEATHLESS_FORMS: FormDef[] = LIST.map((f) => ({ ...f, stage: 3, needs: NEEDS, test }));
