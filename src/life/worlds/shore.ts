// The Pale Shore: souls, guardians and blades with spirits in them.
import { clamp, type World } from "../core.ts";

const BLADES = ["Kagerou", "Shirohebi", "Yukibana", "Hibari", "Kuroame", "Tsukikage", "Raimei", "Asagiri", "Benizakura", "Mizuchi"];

export const shore: World = {
  id: "shore",
  name: "The Pale Shore",
  jp: "白き岸",
  blurb: "Where souls go after death: a walled city of guardians who cross over the lost and cut down wraiths. Souls here live for centuries.",
  genre: "Soul guardians and spirit blades",
  energy: {
    name: "Soul Weight",
    blurb: "The weight of a soul, pressed outward. Much stronger souls simply crush weaker ones: they can't breathe, can't move.",
    ease: 1,
    affinityName: "Blade spirit",
    train: ["You sat cross-legged in the training hall and let your Soul Weight grow heavy.", "You pressed your Soul Weight down on the courtyard until the birds left.", "You meditated with your blade across your knees all night."],
    control: ["You folded your Soul Weight in so tight nobody could feel you in the room.", "You practised the long incantations aloud until you could skip them.", "You fired spirit arts at targets until your aim was perfect."],
  },
  weights: { body: 0.25, spirit: 0.4, control: 0.25, mind: 0.1 },
  currency: "kan",
  tiers: ["Lost soul", "Spirit-sighted", "Academy student", "Unseated guardian", "Seated guardian", "Third seat", "Lieutenant", "Captain", "Senior captain", "Commander-class"],
  eras: [
    { from: 0, name: "the First Guardians", blurb: "The founders carve the city out of the dark. Brutal, glorious, short-lived.", danger: 0.85 },
    { from: 200, name: "the Long Watch", blurb: "Centuries of order. The academy and the guardian halls run like clockwork.", danger: 0.4 },
    { from: 600, name: "the Masked Rebellion", blurb: "Guardians who mixed their souls with wraiths turn on the city.", danger: 0.75 },
    { from: 900, name: "the Present", blurb: "Wraiths have learned to think, and someone inside the walls is helping them.", danger: 0.6 },
  ],
  races: [
    { id: "soul", name: "Soul", blurb: "Born in the Shore's districts.", weight: 1, lifespan: 900, mature: 20 },
    { id: "living", name: "Living human", blurb: "Alive, in the world of the living, and able to see spirits.", weight: 0, lifespan: 80 },
    { id: "mer", name: "Merfolk", blurb: "Souls of the Shore's tides, with gills behind the ears and a voice that carries under water.", weight: 0.08, lifespan: 200, mature: 18 },
  ],
  origins: [
    { id: "districts", name: "Outer districts", blurb: "A poor soul from the outer districts of the Shore.", weight: 55, race: "soul" },
    { id: "noble", name: "Noble house", blurb: "One of the great houses. Old money, old techniques, old grudges.", weight: 12, race: "soul", potential: 1.15, inherit: true, apply: (c) => (c.l.money += 300) },
    { id: "sighted", name: "Spirit-sighted human", blurb: "Alive, in the world of the living, and you see the dead everywhere.", weight: 25, race: "living", unique: "Live in the living world; a guardian's power can be lent to you" },
    { id: "prodigy", name: "Prodigy", blurb: "The academy finished you in a year.", weight: 3, race: "soul", potential: 1.45, prodigy: 1 },
  ],
  paths: [
    {
      id: "guard",
      name: "Guardian halls",
      blurb: "The academy, then a hall: seats, lieutenancy, a captain's coat.",
      join: [10, 400],
      years: [180, 9999],
      risk: 0.5,
      work: "Patrol for wraiths",
      bars: ["living"],
      ranks: [
        { name: "Academy student", tier: 2, pay: 0 },
        { name: "Unseated guardian", tier: 3, pay: 20 },
        { name: "Seated guardian", tier: 5, pay: 40 },
        { name: "Lieutenant", tier: 7, pay: 90, renown: 40 },
        { name: "Captain", tier: 8, pay: 160, renown: 80 },
        { name: "Commander", tier: 10, pay: 300, renown: 200, age: 300 },
      ],
    },
    {
      id: "substitute",
      name: "Substitute guardian",
      blurb: "A living human doing a guardian's job in the world of the living.",
      join: [13, 40],
      risk: 0.6,
      work: "Hunt wraiths in town",
      needs: { race: ["living"] },
      ranks: [
        { name: "Substitute", tier: 3, pay: 10 },
        { name: "Recognised substitute", tier: 6, pay: 40, renown: 20 },
      ],
    },
  ],
  techs: [
    { id: "communion", name: "Blade communion", kind: "base", blurb: "Every blade has a spirit. Sit with yours until it speaks its name.", train: "Sit in the inner world with your blade's spirit, every night, until it trusts you.", needs: { age: 8, spirit: 10 }, power: 6, difficulty: 2 },
    { id: "waking", name: "Waking release", kind: "base", blurb: "Call your blade by name and it changes shape, showing its power.", train: "Say its name with your whole Soul Weight behind it.", needs: { techs: ["communion"], trait: "named" }, power: 24, difficulty: 3 },
    { id: "ascension", name: "Ascension", kind: "ultimate", blurb: "The full release: make the blade's spirit appear and bow to you. A captain's mark.", train: "Beat your blade's spirit in its own world. Usually takes ten years.", needs: { tier: 7, techs: ["waking"] }, power: 60, difficulty: 5, invented: 60 },
    { id: "blink", name: "Blink step", kind: "base", blurb: "Footwork so fast it looks like you vanish.", train: "Race the flash-step teacher across the roofs until you win once.", needs: { control: 15 }, power: 10, difficulty: 2, effect: "dodge" },
    { id: "binding", name: "Binding arts", kind: "art", blurb: "Numbered spells that freeze a target in place.", train: "Recite the incantations, then shorten them, then drop them.", needs: { control: 20, mind: 20 }, power: 10, difficulty: 2, effect: "stun" },
    { id: "burning", name: "Burning arts", kind: "art", blurb: "Numbered spells of fire and light.", train: "Fire the low numbers at targets; climb the numbers year by year.", needs: { control: 20, spirit: 20 }, power: 14, difficulty: 2 },
    { id: "highart", name: "High-numbered arts", kind: "advanced", blurb: "The forbidden high numbers: spells that fold the air into a crushing cage.", train: "Years of the full incantation before you dare skip a word.", needs: { control: 60, mind: 50, techs: ["burning", "binding"] }, power: 36, difficulty: 4 },
    { id: "barehand", name: "Bare-hand art", kind: "art", blurb: "The guardians' unarmed fighting: elbows, knees, throws.", train: "Break a thousand practice dummies with your hands.", needs: { body: 20 }, power: 10, difficulty: 2 },
    { id: "storm-flash", name: "Storm flash", kind: "advanced", blurb: "Bare-hand art and binding arts fused: lightning from your shoulders.", train: "Pour spell energy into your back and fists at once.", needs: { techs: ["barehand", "binding"], control: 55 }, power: 30, difficulty: 4, invented: 650 },
    { id: "healing-corps", name: "Healing hall arts", kind: "art", blurb: "Green light that closes wounds and sets bones.", train: "Work the hospital wards every night for a year.", needs: { control: 30, mind: 35 }, power: 4, difficulty: 3, effect: "heal" },
    { id: "pressure", name: "Crushing weight", kind: "art", blurb: "Release your Soul Weight on purpose: weaker souls fall to their knees.", train: "Stand in the courtyard and let it all out until the walls creak.", needs: { spirit: 45 }, power: 12, difficulty: 3 },
  ],
  foes: [
    ["a small wraith", "a lost soul turned violent", "a district thug", "a pack of wraith dogs"],
    ["a big wraith", "a rogue guardian", "a wraith that eats wraiths", "a spirit archer"],
    ["a thinking wraith", "a masked rebel", "a traitor lieutenant"],
    ["a wraith lord", "a traitor captain", "a masked rebel general"],
  ],
  foeKind: "wraith",
  body: { lethality: 0.6, dmg: 0.9, heal: "healing hall", rule: "Pressure: a soul two tiers above you pins you before the fight starts." },
  bodyTrain: ["You ran the length of the city wall and back.", "You did sword drills with a practice blade made of lead.", "You practised throws on the academy mats until dawn."],
  names: {
    f: ["Shizuku", "Kiyomi", "Tsubaki", "Momiji", "Ayako", "Fuyuka", "Sayuri", "Kotone", "Mitsuki", "Akane"],
    m: ["Takeru", "Kenta", "Hayato", "Shigure", "Kosuke", "Rokuro", "Seiji", "Tatsuki", "Mamoru", "Yukio"],
    family: ["Kuchinashi", "Shirogane", "Tsuyukusa", "Hanamura", "Mikumo", "Oboro", "Sagiri", "Tokiwa"],
  },
  events: [
    {
      id: "s-lend",
      ages: [13, 25],
      weight: 3,
      once: true,
      when: (c) => c.l.race === "living",
      text: () => "A dying guardian pressed her hand to your chest and poured the last of her power into you to save your family.",
      run: (c) => {
        c.add("spirit", 20);
        c.addTrait("lent-power");
        c.learn("communion", 10);
      },
    },
    {
      id: "s-rebellion",
      ages: [20, 800],
      years: [600, 760],
      weight: 2,
      once: true,
      text: () => "A captain you trusted put on a wraith mask and turned on the Shore.",
      choices: [
        { id: "fight", label: "Stand against them", run: (c) => { c.fight(c.foe(7, "wraith", "the masked captain"), { lethal: 0.6, title: "The masked captain" }); c.l.renown += 10; } },
        { id: "join", label: "Join the masks", run: (c) => { c.addTrait("masked"); c.l.path = null; c.add("spirit", 15); c.log("You put on a mask of your own. The city calls you traitor.", "bad"); } },
      ],
    },
  ],
  hooks: {
    birth: (c) => {
      c.l.affinity = [c.pick(BLADES)];
    },
    year: (c) => {
      const named = c.trait("named");
      if (!named && c.mastery("communion") >= 50 && c.chance(0.4)) {
        c.addTrait("named");
        c.log(`In your inner world your blade's spirit finally spoke its name: "${c.l.affinity[0]}". You can wake it now.`, "power");
      }
    },
    fight: (c, foe, f) => {
      const mine = c.tier();
      const theirs = foe.rating >= 950 ? 10 : foe.rating >= 700 ? 9 : foe.rating >= 520 ? 8 : foe.rating >= 380 ? 7 : foe.rating >= 270 ? 6 : 5;
      if (theirs - mine >= 2) {
        f.me *= 0.6;
        f.rounds.push(`${foe.name.charAt(0).toUpperCase() + foe.name.slice(1)}'s Soul Weight pinned you; you could barely lift your blade.`);
        f.notes.push("Their Soul Weight crushed you.");
      } else if (mine - theirs >= 2) {
        f.foe *= 0.7;
        f.rounds.push(`Your Soul Weight pressed ${foe.name} down.`);
      }
    },
    mult: (l) => (l.traits.includes("masked") ? 1.15 : 1) * (l.traits.includes("lent-power") ? 1.1 : 1),
    actions: (c) => [
      {
        id: "s-cross",
        group: "fight",
        label: "Cross over lost souls",
        blurb: "Send the lost on peacefully. Small renown, good for your heart.",
        cost: 1,
        can: () => (c.l.age >= 12 ? true : "From age 12"),
        run: (c) => {
          c.l.renown += 1;
          c.l.stats.mood = clamp(c.l.stats.mood + 6);
          c.log("You sent a lost soul across with the end of your hilt. It smiled before it went.", "good");
        },
      },
    ],
  },
};
