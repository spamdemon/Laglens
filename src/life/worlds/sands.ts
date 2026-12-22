// The Sand Kingdoms: motes of life-light, formula magic and spirits bound into relics.
import { clamp, type World } from "../core.ts";

const FORMULAS = ["Fire", "Water", "Wind", "Light", "Life"];
const SPIRITS = ["Azhar, spirit of mirages", "Sahir, spirit of storms", "Nadira, spirit of rain", "Qamar, spirit of the moon", "Tariq, spirit of the forge", "Layla, spirit of night"];

export const sands: World = {
  id: "sands",
  name: "The Sand Kingdoms",
  jp: "砂の王国",
  blurb: "Desert cities, flying carpets and trade wars. Every living thing gives off motes of light; magicians write them into formulas, and towers full of spirits rise out of the dunes.",
  genre: "Desert magic, towers and bound spirits",
  energy: {
    name: "Motes",
    blurb: "Tiny lights that flow out of everything alive and gather around strong wills. Magicians pull them in and shape them with written formulas; warriors pack them into their blades.",
    ease: 1.1,
    affinityName: "Formula",
    train: ["You sat on a rooftop at dawn and drew motes in until your skin glowed.", "You fasted for three days in the desert to feel the motes in the wind.", "You filled your staff with light until it hummed."],
    control: ["You wrote formula circles in the sand until you could do it with your eyes closed.", "You held a single mote still on your fingertip for an hour.", "You copied a master's formula a hundred times, finding the waste in it."],
  },
  weights: { body: 0.25, spirit: 0.3, control: 0.25, mind: 0.2 },
  currency: "dinar",
  tiers: ["Street urchin", "Apprentice", "Guard", "Journeyman mage", "Seasoned warrior", "Master mage", "Tower conqueror", "General", "King of a tower-nation", "Legend of the dunes"],
  eras: [
    { from: 0, name: "the Old Empire", blurb: "One emperor, one magic school, no towers.", danger: 0.45 },
    { from: 300, name: "the Tower Age", blurb: "Towers rise out of the desert overnight. Whoever conquers one gains a spirit and a crown.", danger: 0.7 },
    { from: 700, name: "the Merchant Wars", blurb: "Trading companies with private armies carve up the kingdoms.", danger: 0.6 },
    { from: 950, name: "the Present", blurb: "Seven tower-nations, and a secret order in black that wants every mote for itself.", danger: 0.65 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 9, lifespan: 72 },
    { id: "dune", name: "Dune-born", blurb: "A desert people with legs that can outrun horses and kick through walls.", weight: 1, lifespan: 80 },
  ],
  origins: [
    { id: "city", name: "City born", blurb: "Born in the markets of a desert city.", weight: 60, race: "human" },
    { id: "merchant", name: "Merchant family", blurb: "Your family owns caravans.", weight: 15, race: "human", inherit: true, apply: (c) => (c.l.money += 250) },
    { id: "dune", name: "Dune-born", blurb: "Your people are hunted for their strength.", weight: 10, race: "dune", inherit: true, apply: (c) => (c.add("body", 10), c.setFlag("bodyGain", 1.3)) },
    {
      id: "lightbearer",
      name: "Lightbearer",
      blurb: "The motes love you. They come when you call, from everything, without limit. Kings will want you.",
      weight: 1.5,
      race: "human",
      potential: 1.4,
      prodigy: 1,
      unique: "Borrow motes from the world; raise a tower",
      years: [300, 1000],
      apply: (c) => (c.addTrait("lightbearer"), c.add("spirit", 15)),
    },
  ],
  paths: [
    {
      id: "academy",
      name: "Academy of Formulas",
      blurb: "The great magic school: student, mage, master, archmage.",
      join: [8, 40],
      risk: 0.35,
      work: "Take a commission",
      ranks: [
        { name: "Student", tier: 1, pay: 0 },
        { name: "Mage", tier: 4, pay: 25 },
        { name: "Master mage", tier: 6, pay: 60, renown: 20 },
        { name: "Archmage", tier: 8, pay: 140, renown: 60, age: 30 },
      ],
    },
    {
      id: "guard",
      name: "Royal guard",
      blurb: "Swords for the king: recruit, captain, general.",
      join: [14, 40],
      risk: 0.55,
      work: "Ride with the guard",
      ranks: [
        { name: "Recruit", tier: 2, pay: 10 },
        { name: "Guardsman", tier: 4, pay: 25 },
        { name: "Captain", tier: 6, pay: 60, renown: 20 },
        { name: "General", tier: 8, pay: 150, renown: 60, age: 28 },
      ],
    },
    {
      id: "company",
      name: "Trading company",
      blurb: "Caravans and contracts. Less glory, more gold.",
      join: [14, 60],
      risk: 0.2,
      work: "Guard a caravan",
      ranks: [
        { name: "Clerk", tier: 1, pay: 20 },
        { name: "Caravan master", tier: 3, pay: 60 },
        { name: "Partner", tier: 4, pay: 160, renown: 15 },
      ],
    },
  ],
  techs: [
    { id: "ward", name: "Mote ward", kind: "base", blurb: "A bubble of motes that stops blows until your motes run out.", train: "Have a friend throw rocks at you while you hold the bubble.", needs: { control: 10 }, power: 8, difficulty: 2, effect: "guard" },
    { id: "staff", name: "Staff casting", kind: "base", blurb: "Channel motes through a staff into simple spells.", train: "Light a hundred candles across the room, one at a time.", needs: { spirit: 10 }, power: 10, difficulty: 1 },
    { id: "f-fire", name: "Fire formula", kind: "affinity", blurb: "Flame spears and walls of heat.", train: "Write the heat formula in the air until the air answers.", needs: { affinity: "Fire", control: 18 }, power: 16, difficulty: 2 },
    { id: "f-water", name: "Water formula", kind: "affinity", blurb: "Pull water out of desert air and turn it into blades.", train: "Squeeze a cup of water out of a dry wind.", needs: { affinity: "Water", control: 18 }, power: 16, difficulty: 2 },
    { id: "f-wind", name: "Wind formula", kind: "affinity", blurb: "Carpets that fly, and gales that cut.", train: "Lift a carpet with you on it, then without falling off.", needs: { affinity: "Wind", control: 18 }, power: 14, difficulty: 2, effect: "fly" },
    { id: "f-light", name: "Light formula", kind: "affinity", blurb: "Blinding flashes and lances of sunlight.", train: "Bend sunlight through a prism of motes onto a target.", needs: { affinity: "Light", control: 18 }, power: 15, difficulty: 2, effect: "stun" },
    { id: "f-life", name: "Life formula", kind: "affinity", blurb: "The hardest formula: mend flesh, quicken plants.", train: "Keep a cut flower alive for a month.", needs: { affinity: "Life", control: 25, mind: 30 }, power: 8, difficulty: 3, effect: "heal" },
    { id: "blade-light", name: "Inner-light blade", kind: "art", blurb: "Warriors pack motes into their weapons and bodies instead of casting.", train: "Swing a sword ten thousand times, pushing light down the blade each time.", needs: { body: 25, spirit: 15 }, power: 16, difficulty: 2 },
    { id: "multi", name: "Combined formulas", kind: "advanced", blurb: "Two formulas at once: steam, storms, mirages.", train: "Write two circles with two hands.", needs: { control: 50, mind: 45 }, power: 26, difficulty: 4, invented: 520 },
    { id: "relic-partial", name: "Relic: partial armour", kind: "origin", blurb: "Your bound spirit lends you a piece of its body: a limb of storm, a blade of fire.", train: "Pour motes into your relic until the spirit's voice is clear.", needs: { trait: "relic" }, power: 28, difficulty: 3 },
    { id: "relic-full", name: "Relic: full armour", kind: "origin", blurb: "Become your spirit for a few minutes: wings, horns, a god's strength.", train: "Years of partial armour first. Then trust the spirit completely.", needs: { trait: "relic", techs: ["relic-partial"], tier: 6 }, power: 50, difficulty: 5 },
    { id: "borrow", name: "Borrowed light", kind: "origin", blurb: "Call motes from the whole desert into one blast.", train: "Ask, don't take. The motes come when they love you.", needs: { trait: "lightbearer", control: 30 }, power: 40, difficulty: 3 },
    { id: "dune-kick", name: "Dune kick", kind: "origin", blurb: "Your people's legs: one kick through a stone wall.", train: "Kick the city gate until the guards beg you to stop.", needs: { race: ["dune"], body: 30 }, power: 22, difficulty: 2 },
  ],
  foes: [
    ["a pickpocket gang", "a desert bandit", "a sand scorpion", "a drunk sellsword"],
    ["a company enforcer", "a rogue mage", "a tower guardian beast", "a slaver captain"],
    ["a dark-order sorcerer", "a relic holder from a rival kingdom", "a general of the Merchant Wars"],
    ["a fallen king with three spirits", "the dark order's black priest", "a tower spirit gone mad"],
  ],
  foeKind: "human",
  body: { lethality: 0.6, dmg: 1, heal: "temple healers", rule: "A mote ward soaks hits until your motes run out." },
  bodyTrain: ["You ran up the dunes with sandbags until your legs gave out.", "You sparred with the caravan guards in the noon heat.", "You hauled water from the well for the whole street."],
  names: {
    f: ["Amira", "Layla", "Samira", "Yasmin", "Zahra", "Noor", "Dalia", "Rania", "Leena", "Farah"],
    m: ["Karim", "Tariq", "Rami", "Samir", "Idris", "Faris", "Nabil", "Ziyad", "Hamid", "Yusuf"],
    family: ["al-Rashad", "bin Qasim", "al-Nasr", "Haddad", "al-Zahir", "Mansur", "al-Fayed", "Darwish"],
  },
  events: [
    {
      id: "sa-tower",
      ages: [14, 60],
      years: [300, 9999],
      weight: 2.5,
      when: (c) => !c.trait("relic"),
      text: () => "A tower rose out of the dunes overnight, its door open. People are already going in. Few come out.",
      choices: [
        {
          id: "enter",
          label: "Go in",
          run: (c) => {
            const r = c.fight(c.foe(Math.min(10, c.tier() + 1), "beast", "the tower's guardian"), { lethal: 0.5, title: "The tower's guardian" });
            if (r.won && c.l.alive) {
              const spirit = c.pick(SPIRITS);
              c.addTrait("relic");
              c.l.flags.relics = (c.l.flags.relics ?? 0) + 1;
              c.l.renown += 25;
              c.l.money += c.int(100, 400);
              c.log(`At the top you met ${spirit}. It chose you, and bound itself into your ${c.pick(["ring", "dagger", "earring", "bracelet", "sword hilt"])}.`, "power");
            }
          },
        },
        { id: "wait", label: "Stay out", run: () => {} },
      ],
    },
    {
      id: "sa-dark",
      ages: [12, 60],
      years: [950, 9999],
      weight: 1.5,
      once: true,
      text: () => "A priest in black offered to free you from your fate. The motes around him were dark.",
      choices: [
        { id: "refuse", label: "Refuse", run: (c) => c.skill("stillness", 3) },
        { id: "accept", label: "Accept the black motes", run: (c) => { c.addTrait("fallen"); c.add("spirit", 15); c.l.stats.mood = clamp(c.l.stats.mood - 15); c.log("Your motes turned black. Power, and a cold that never leaves.", "bad"); } },
      ],
    },
    {
      id: "sa-raise",
      ages: [16, 80],
      weight: 1,
      once: true,
      when: (c) => c.trait("lightbearer") && c.mastery("borrow") >= 60,
      text: () => "The motes gathered around you so thick that the sand began to rise. You could raise a tower of your own.",
      choices: [
        { id: "raise", label: "Raise it", run: (c) => { c.l.renown += 40; c.log("A new tower stood in the desert by morning. Kings will hear of this.", "power"); } },
        { id: "no", label: "Let them settle", run: () => {} },
      ],
    },
  ],
  hooks: {
    birth: (c) => {
      c.l.affinity = [c.pick(FORMULAS)];
    },
    fight: (c, _foe, f) => {
      if (c.has("ward")) f.ward = (c.l.stats.spirit / 100) * 30 * (0.4 + c.mastery("ward") / 160);
    },
    mult: (l) => (l.traits.includes("fallen") ? 1.12 : 1) * (1 + Math.min(2, l.flags.relics ?? 0) * 0.05),
  },
};
