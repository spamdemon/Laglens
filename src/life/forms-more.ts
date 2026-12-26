// Kakusei Life 0.34: more forms. Every people gets a third road of forms (a first form and the second that grows out
// of it), and humans a fourth; deathless.ts gets a second deathless form for each. Every form here sits on the same
// budget as the rest (budget.ts): a first form is worth about a tenth, a second about a sixth. All names are
// Kakusei's own.
import type { Life } from "./core.ts";
import type { FormDef } from "./forms.ts";

const brinks = (l: Life) => l.flags.brinks ?? 0;
const keen = (l: Life) => Math.max(0, ...Object.values(l.senses ?? {}));
const mastered = (l: Life) => l.techs.filter((t) => t.mastery >= 100).length;
const HUMAN = ["*/human", "shore/living"];

type Two = [Omit<FormDef, "of" | "stage" | "after">, Omit<FormDef, "of" | "stage" | "after">];

/** A road of two forms for one people: the second grows out of the first. */
const road = (of: string[], [one, two]: Two): FormDef[] => [
  { ...one, of, stage: 1 },
  { ...two, of, stage: 2, after: one.id },
];

export const MORE_FORMS: FormDef[] = [
  ...road(HUMAN, [
    {
      id: "f-wayworn", name: "Wayworn",
      blurb: "Roads taught you more than any teacher did.",
      combat: "5% more dodging, and you see ambushes coming (+10% sense).", life: "Good fortune on the road, and fewer ambushes.", limit: "You can't stay in one town for long.",
      fx: { dodge: 0.05, sense: 0.1 }, lx: { luck: 0.1, safe: 0.1, mood: -1 },
      needs: "Shift 40 and 5 fights won", test: (l) => l.skills.shift >= 40 && l.wins >= 5,
    },
    {
      id: "f-far-walker", name: "Far-Walker",
      blurb: "No road is closed to you, and no wall stops you for long.",
      combat: "8% more dodging, and you always move first.", life: "Ten more years of life, and luck on every road.", limit: "Home is a word you've forgotten.",
      fx: { dodge: 0.08, first: true }, lx: { life: 10, luck: 0.1 },
      needs: "Shift 70, or a world wall broken", test: (l) => l.skills.shift >= 70 || (l.crossed ?? []).length > 0,
    },
  ]),
  ...road(["tenka/star"], [
    {
      id: "f-war-cry", name: "War-Cry Blooded",
      blurb: "Your people's battle-cry wakes in your throat.",
      combat: "6% harder hits, and your presence weighs 10 more.", life: "Body training gives 5% more.", limit: "Quiet rooms make you itch.",
      fx: { dealt: 0.06, presence: 0.1 }, lx: { gain: { body: 0.05 } },
      needs: "15 fights won", test: (l) => l.wins >= 15,
    },
    {
      id: "f-comet-lord", name: "Comet Lord",
      blurb: "You move like a falling star, and land like one.",
      combat: "10% harder hits and 6% more dodging.", life: "Spirit training gives 5% more.", limit: "You leave craters where you land, and the bills come to you.",
      fx: { dealt: 0.1, dodge: 0.06 }, lx: { gain: { spirit: 0.05 }, money: -3 },
      needs: "Tier 7 in your world, or 3 surges", test: (l) => l.best.tier >= 7 || (l.flags.surges ?? 0) >= 3,
    },
  ]),
  ...road(["tenka/oni"], [
    {
      id: "f-iron-horn", name: "Iron-Horned",
      blurb: "Your horns harden to black iron.",
      combat: "You take 6% less and hit 4% harder.", life: "Body training gives 5% more.", limit: "Doorframes.",
      fx: { taken: 0.06, dealt: 0.04 }, lx: { gain: { body: 0.05 } },
      needs: "Body 65", test: (l) => l.stats.body >= 65,
    },
    {
      id: "f-storm-horn", name: "Storm-Horn Oni",
      blurb: "Storms gather over the mountain when you're angry.",
      combat: "10% harder hits, and a 5% chance a blow leaves them unable to answer.", life: "Villages leave offerings to keep you calm (+3 money a year).", limit: "Your temper calls the weather.",
      fx: { dealt: 0.1, stun: 0.05 }, lx: { money: 3, mood: -1 },
      needs: "20 fights won", test: (l) => l.wins >= 20,
    },
  ]),
  ...road(["tenka/green"], [
    {
      id: "f-bloomkin", name: "Bloomkin",
      blurb: "Flowers open wherever you sleep.",
      combat: "+2 health a round.", life: "Bonds grow 10% faster and your mood stays up.", limit: "Bees follow you everywhere.",
      fx: { regen: 2 }, lx: { bond: 0.1, mood: 2 },
      needs: "Charm 50 and stillness 30", test: (l) => l.stats.charm >= 50 && l.skills.stillness >= 30,
    },
    {
      id: "f-spore-warden", name: "Spore-Warden",
      blurb: "Your pollen sends whole war-bands to sleep.",
      combat: "An 8% chance a blow leaves them unable to answer, and +2 health a round.", life: "Fields you walk through grow twice as fast (+3 money a year).", limit: "Hay fever, for everyone else.",
      fx: { stun: 0.08, regen: 2 }, lx: { money: 3 },
      needs: "Stillness 60", test: (l) => l.skills.stillness >= 60,
    },
  ]),
  ...road(["sands/dune"], [
    {
      id: "f-dust-devil", name: "Dust-Devil",
      blurb: "A spinning wind of sand follows your feet.",
      combat: "6% more dodging, and a better chance to get away.", life: "Fewer ambushes in the desert.", limit: "Sand in everything you own.",
      fx: { dodge: 0.06, flee: 0.2 }, lx: { safe: 0.1 },
      needs: "Shift 50", test: (l) => l.skills.shift >= 50,
    },
    {
      id: "f-sun-eater", name: "Sun-Eater",
      blurb: "You drink the noon sun like water.",
      combat: "+3 health a round and 6% harder hits.", life: "Heat and poison bother you less.", limit: "Long nights leave you weak and cross.",
      fx: { regen: 3, dealt: 0.06 }, lx: { resist: 0.1 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
  ...road(["shore/soul"], [
    {
      id: "f-lamp-bearer", name: "Lamp-Bearer",
      blurb: "You carry a little light for the lost.",
      combat: "You see through hiding (+15% sense) and take 5% less.", life: "Bonds grow 10% faster.", limit: "The lost follow your light home.",
      fx: { sense: 0.15, taken: 0.05 }, lx: { bond: 0.1 },
      needs: "Spirit 55", test: (l) => l.stats.spirit >= 55,
    },
    {
      id: "f-weighted-soul", name: "Weighted Soul",
      blurb: "Your soul's weight presses the air flat around you.",
      combat: "8% harder hits and 8% less taken.", life: "Spirit training gives 5% more.", limit: "Floors creak; boats sit low.",
      fx: { dealt: 0.08, taken: 0.08 }, lx: { gain: { spirit: 0.05 } },
      needs: "Presence 40", test: (l) => l.presence >= 40,
    },
  ]),
  ...road(["grey/hungry"], [
    {
      id: "f-many-masked", name: "Many-Masked",
      blurb: "You've worn so many masks you can wear any face.",
      combat: "5% more dodging, and a 10% chance a foe backs down.", life: "Fewer people find you out (fewer ambushes).", limit: "Some mornings you can't remember your own face.",
      fx: { dodge: 0.05, talk: 0.1 }, lx: { safe: 0.1 },
      needs: "Charm 50 and 5 fights won", test: (l) => l.stats.charm >= 50 && l.wins >= 5,
    },
    {
      id: "f-red-crown", name: "Red Crown",
      blurb: "Your living red weapon grows a crown of blades.",
      combat: "10% harder hits, and 6% of the damage you deal heals you.", life: "The hungry of the city defer to you.", limit: "The Bureau's file on you gets thicker.",
      fx: { dealt: 0.1, drain: 0.06 }, lx: { trouble: 0.03 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
  ...road(["lantern/fox"], [
    {
      id: "f-ember-tail", name: "Ember-Tail",
      blurb: "Foxfire burns at the tip of your tail.",
      combat: "6% harder hits, and your first attack can't miss.", life: "Spirit training gives 4% more.", limit: "You can't hide in the dark.",
      fx: { dealt: 0.06, first: true }, lx: { gain: { spirit: 0.04 } },
      needs: "Spirit 55", test: (l) => l.stats.spirit >= 55,
    },
    {
      id: "f-nine-lights", name: "Lantern of Nine Lights",
      blurb: "Nine foxfires circle you like moths round a lamp.",
      combat: "8% harder hits and 6% more dodging.", life: "A little more luck.", limit: "Demon hunters take you for a demon at night.",
      fx: { dealt: 0.08, dodge: 0.06 }, lx: { luck: 0.05 },
      needs: "Age 60, or tier 7 in your world", test: (l) => l.age >= 60 || l.best.tier >= 7,
    },
  ]),
  ...road(["capital/cursed"], [
    {
      id: "f-curse-eater", name: "Curse-Eater",
      blurb: "You swallow curses and grow on them.",
      combat: "4% harder hits, and 4% of the damage you deal heals you.", life: "Curses and sickness slide off you.", limit: "Food tastes of ash.",
      fx: { dealt: 0.04, drain: 0.04 }, lx: { resist: 0.2 },
      needs: "Control 50", test: (l) => l.stats.control >= 50,
    },
    {
      id: "f-malice-unbound", name: "Malice Unbound",
      blurb: "The family curse stops pulling against you and pulls with you.",
      combat: "10% harder hits and a 10% chance to curse a foe (no healing for them).", life: "Exorcists keep a respectful distance.", limit: "Your bad moods leak into the rooms you're in.",
      fx: { dealt: 0.1, curse: 0.1 }, lx: { mood: -1 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
  ...road(["wilds/wild"], [
    {
      id: "f-scent-reader", name: "Scent-Reader",
      blurb: "You read the air like a page.",
      combat: "15% sharper senses and 4% more dodging.", life: "A little more luck and fewer ambushes.", limit: "Cities stink.",
      fx: { sense: 0.15, dodge: 0.04 }, lx: { luck: 0.05, safe: 0.05 },
      needs: "A keen sense at 40", test: (l) => keen(l) >= 40,
    },
    {
      id: "f-deepwood-alpha", name: "Alpha of the Deep Wood",
      blurb: "Every beast in the forest knows you lead.",
      combat: "10% harder hits, and your presence weighs 10 more.", life: "Bonds grow 5% faster.", limit: "Challengers come every spring.",
      fx: { dealt: 0.1, presence: 0.1 }, lx: { bond: 0.05 },
      needs: "20 fights won", test: (l) => l.wins >= 20,
    },
  ]),
  ...road(["wilds/giant"], [
    {
      id: "f-stone-skinned", name: "Stone-Skinned",
      blurb: "Your skin goes grey and hard as a cliff.",
      combat: "You take 8% less.", life: "Body training gives 3% more.", limit: "Feeling a light touch takes concentration.",
      fx: { taken: 0.08 }, lx: { gain: { body: 0.03 } },
      needs: "Body 65", test: (l) => l.stats.body >= 65,
    },
    {
      id: "f-storm-crowned", name: "Storm-Crowned",
      blurb: "Your head sits among the clouds, and they answer you.",
      combat: "10% harder hits, and a 5% chance a blow leaves them unable to answer.", life: "You see weather coming days away.", limit: "Lightning likes you a little too much.",
      fx: { dealt: 0.1, stun: 0.05 }, lx: { luck: 0.03 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
  ...road(["grimoire/elder"], [
    {
      id: "f-star-reader", name: "Star-Reader",
      blurb: "Elves read the stars the way others read faces.",
      combat: "10% sharper senses and 5% more perfect hits.", life: "Reading is 15% quicker and techniques come 5% faster.", limit: "You forget what day it is.",
      fx: { sense: 0.1, crit: 0.05 }, lx: { read: 0.15, tech: 0.05 },
      needs: "Mind 55", test: (l) => l.stats.mind >= 55,
    },
    {
      id: "f-moon-bow", name: "Moon-Bow",
      blurb: "Your arrows and spells fly by moonlight, and never miss.",
      combat: "8% more perfect hits, 5% harder hits, and your first attack can't miss.", life: "The forest's hunters honour you.", limit: "You can't abide iron near your hands.",
      fx: { crit: 0.08, dealt: 0.05, first: true }, lx: { bond: 0.05 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
  ...road(["grimoire/stone"], [
    {
      id: "f-forge-blooded", name: "Forge-Blooded",
      blurb: "Your blood runs hot as a forge in the deep halls.",
      combat: "5% harder hits and 4% less taken.", life: "You carve runes and mend gear better.", limit: "Cold water makes you hiss.",
      fx: { dealt: 0.05, taken: 0.04 }, lx: { craft: 0.2 },
      needs: "Body 55 and age 20", test: (l) => l.stats.body >= 55 && l.age >= 20,
    },
    {
      id: "f-rune-hammer", name: "Rune-Hammer",
      blurb: "Every blow you strike carves a rune into what it hits.",
      combat: "8% harder hits that go through guards and wards (+10%).", life: "Your runes hold twice as long.", limit: "You can't stop carving things: tables, doors, other people's shields.",
      fx: { dealt: 0.08, pierce: 0.1 }, lx: { craft: 0.1 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
  ...road(["grimoire/orc"], [
    {
      id: "f-blood-howl", name: "Blood-Howl",
      blurb: "Your howl turns pain into fury.",
      combat: "10% harder hits below 30 health, and 4% harder hits always.", life: "You shrug off bad years.", limit: "You howl in your sleep.",
      fx: { desperate: 0.1, dealt: 0.04 }, lx: { mood: 1 },
      needs: "Back from the brink of death once", test: (l) => brinks(l) >= 1,
    },
    {
      id: "f-horde-king", name: "Horde-King",
      blurb: "Orcs follow the loudest and the last one standing. That's you.",
      combat: "8% harder hits, and your presence weighs 15 more.", life: "One more social point a year.", limit: "Every young orc wants your place.",
      fx: { dealt: 0.08, presence: 0.15 }, lx: { social: 1, trouble: 0.03 },
      needs: "Renown 30", test: (l) => l.renown >= 30,
    },
  ]),
  ...road(["grimoire/gnome"], [
    {
      id: "f-lamp-eyed", name: "Lamp-Eyed",
      blurb: "Your eyes glow faintly in the burrows, and miss nothing.",
      combat: "15% sharper senses and 5% more perfect hits.", life: "You build and read faster.", limit: "Bright sun makes you squint and sneeze.",
      fx: { sense: 0.15, crit: 0.05 }, lx: { craft: 0.1, read: 0.1 },
      needs: "Mind 55", test: (l) => l.stats.mind >= 55,
    },
    {
      id: "f-clock-step", name: "Clock-Step",
      blurb: "You've timed your steps to the tick of a gnome clock.",
      combat: "10% more dodging, and you always move first.", life: "You're never late.", limit: "Other people's lateness is torture.",
      fx: { dodge: 0.1, first: true }, lx: { tech: 0.05 },
      needs: "Shift 50, or tier 6 in your world", test: (l) => l.skills.shift >= 50 || l.best.tier >= 6,
    },
  ]),
  ...road(["heroes/shaped"], [
    {
      id: "f-armour-grown", name: "Armour-Grown",
      blurb: "Your gift grows plates over your body when you need them.",
      combat: "You take 8% less, and dodge 2% less.", life: "Body training gives 3% more.", limit: "Shirts rip.",
      fx: { taken: 0.08, dodge: -0.02 }, lx: { gain: { body: 0.03 } },
      needs: "Body 55", test: (l) => l.stats.body >= 55,
    },
    {
      id: "f-chimera-form", name: "Chimera-Form",
      blurb: "Your body takes the best of every beast it has ever met.",
      combat: "10% harder hits and 5% less taken.", life: "Agencies want you on their posters.", limit: "Tabloids call you a monster.",
      fx: { dealt: 0.1, taken: 0.05 }, lx: { money: 3, mood: -1 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
  ...road(["valleys/kin"], [
    {
      id: "f-den-sense", name: "Den-Sense",
      blurb: "You and your partner share one nose.",
      combat: "15% sharper senses and 4% more dodging.", life: "Fewer ambushes.", limit: "You can smell what people had for breakfast. Always.",
      fx: { sense: 0.15, dodge: 0.04 }, lx: { safe: 0.1 },
      needs: "A keen sense at 45", test: (l) => keen(l) >= 45,
    },
    {
      id: "f-twin-fang", name: "Twin-Fang",
      blurb: "You and your partner strike at once, from two sides.",
      combat: "8% harder hits and 5% more perfect hits.", life: "Your partner fetches what you need.", limit: "Apart, you're both half of yourselves.",
      fx: { dealt: 0.08, crit: 0.05 }, lx: { luck: 0.05 },
      needs: "15 fights won", test: (l) => l.wins >= 15,
    },
  ]),
  ...road(["valleys/tengu"], [
    {
      id: "f-feather-blade", name: "Feather-Blade",
      blurb: "Your swords weigh as little as a feather and cut like the wind.",
      combat: "6% more perfect hits and 4% more dodging.", life: "Techniques come 8% faster.", limit: "Clumsy students drive you to despair.",
      fx: { crit: 0.06, dodge: 0.04 }, lx: { tech: 0.08 },
      needs: "Body 50 and control 50", test: (l) => l.stats.body >= 50 && l.stats.control >= 50,
    },
    {
      id: "f-gale-sword", name: "Gale-Sword",
      blurb: "A cut of yours keeps going for a mile.",
      combat: "10% harder hits and 5% more dodging.", life: "Students come up the mountain to find you.", limit: "You can't refuse a sword duel.",
      fx: { dealt: 0.1, dodge: 0.05 }, lx: { bond: 0.05 },
      needs: "Tier 6 in your world, or 3 techniques mastered", test: (l) => l.best.tier >= 6 || mastered(l) >= 3,
    },
  ]),
  ...road(["shore/mer"], [
    {
      id: "f-deep-diver", name: "Deep-Diver",
      blurb: "You've touched the bottom of the Shore's sea and come back.",
      combat: "You take 6% less and get 1 health back each round.", life: "Fewer ambushes on the water.", limit: "Dry air cracks your skin.",
      fx: { taken: 0.06, regen: 1 }, lx: { safe: 0.05 },
      needs: "Body 50", test: (l) => l.stats.body >= 50,
    },
    {
      id: "f-storm-singer", name: "Storm-Singer",
      blurb: "Your song raises waves that break ships.",
      combat: "8% harder hits, and a 6% chance a blow leaves them unable to answer.", life: "Sailors pay you to sing them calm seas (+3 money a year).", limit: "You can't hum without the sky darkening.",
      fx: { dealt: 0.08, stun: 0.06 }, lx: { money: 3 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
  ...road(["hybrid"], [
    {
      id: "f-twofold", name: "Twofold",
      blurb: "You use each blood where it's strongest.",
      combat: "4% harder hits and 4% more dodging.", life: "Shared skills grow 5% faster.", limit: "Each side thinks you favour the other.",
      fx: { dealt: 0.04, dodge: 0.04 }, lx: { skill: 0.05 },
      needs: "Both your race gifts at level 3", test: (_l, x) => x.giftsAt(3) >= 2,
    },
    {
      id: "f-seam-walker", name: "Seam-Walker",
      blurb: "You walk the seam between your two peoples, and between worlds.",
      combat: "6% more dodging, 10% sharper senses, and you always move first.", life: "A little more luck.", limit: "Doors between places open for you whether you want them or not.",
      fx: { dodge: 0.06, sense: 0.1, first: true }, lx: { luck: 0.05 },
      needs: "Tier 6 in your world", test: (l) => l.best.tier >= 6,
    },
  ]),
];
