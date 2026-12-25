// The Tome Kingdom: mana, spell tomes, noble houses, and the child born with none.
import { type TechDef, type World } from "../core.ts";

const SPELLS: Record<string, [string, string, string]> = {
  Fire: ["Ember Lance", "Pillar of Flame", "Sunfall"],
  Water: ["Tide Whip", "Drowning Sphere", "Great Deluge"],
  Wind: ["Cutting Gust", "Cyclone Wall", "Sky-Splitter"],
  Earth: ["Stone Fist", "Fortress Rise", "Mountain's Wrath"],
  Lightning: ["Spark Step", "Thunder Spear", "Storm Crown"],
  Light: ["Glint Needles", "Halo Ward", "Dawn Judgement"],
  Shadow: ["Shade Grasp", "Night Cloak", "Abyss Gate"],
  Plant: ["Thorn Vine", "Bramble Fortress", "World-Tree Bloom"],
  Ice: ["Frost Dart", "Glacier Wall", "Winter Without End"],
  Steel: ["Iron Rain", "Blade Garden", "Thousand Swords"],
};
const ATTRS = Object.keys(SPELLS);
const EFFECTS: TechDef["effect"][] = ["crit", "guard", "pierce"];

const spellTechs: TechDef[] = Object.entries(SPELLS).flatMap(([attr, names]) =>
  names.map((n, i) => ({
    id: `sp-${attr.toLowerCase()}-${i + 1}`,
    name: `${attr} spell: ${n}`,
    kind: "affinity" as const,
    blurb: `${["A first", "A strong", "A great"][i]} ${attr.toLowerCase()} spell from your tome. New pages appear as your mana grows.`,
    train: i === 0 ? "Read the page aloud a thousand times until the words disappear and the spell stays." : `Wait for the page to appear, then cast it until your mana runs dry, every day.`,
    needs: { affinity: attr, trait: "tome", spirit: [15, 40, 65][i], ...(i > 0 ? { techs: [`sp-${attr.toLowerCase()}-${i}`] } : {}), ...(i === 2 ? { tier: 7 } : {}) },
    power: [14, 24, 38][i],
    difficulty: [2, 3, 4][i],
    effect: EFFECTS[i],
  })),
);

export const grimoire: World = {
  id: "grimoire",
  name: "The Tome Kingdom",
  jp: "魔導書の王国",
  blurb: "A kingdom where everyone has mana and at thirteen every child binds a spell tome at the Chapter-well. Nobles are born with oceans of mana, peasants with a cup, and one rare child with none at all.",
  genre: "Spell tomes, knights and the child with no magic",
  energy: {
    name: "Mana",
    blurb: "Mana is in the air and in your blood. The more you're born with, the further you go; training widens the cup, slowly. At thirteen or fourteen you dip a page in the Chapter-well, and it comes up written in your element; you bind your tome from it.",
    ease: 1.05,
    affinityName: "Element",
    train: ["You cast until you collapsed, so the cup would grow back bigger.", "You meditated in the old forest where the mana is thick.", "You ran drills at the knights' training grounds until your mana ran out."],
    control: ["You wrapped yourself in a thin veil of mana and kept it even all day.", "You shaped a mana orb into a cube, a star, a bird.", "You fed your mana into a pen and wrote a whole page with it."],
  },
  weights: { body: 0.25, spirit: 0.45, control: 0.2, mind: 0.1 },
  currency: "yul",
  tiers: ["Peasant", "Village mage", "Squire", "Knight", "Seasoned knight", "Senior knight", "Captain-class", "Archmage-class", "Strongest in the kingdom", "Legend of the realm"],
  eras: [
    { from: 0, name: "the Founding Wars", blurb: "The first Archmage unites the warring houses with a sword and a spell.", danger: 0.75 },
    { from: 300, name: "the Age of Houses", blurb: "Noble houses grow rich; villages at the edge are forgotten.", danger: 0.45 },
    { from: 600, name: "the Age of Knight Orders", blurb: "The Crown's knight orders compete for glory; neighbouring kingdoms probe the borders.", danger: 0.6 },
    { from: 950, name: "the Present", blurb: "Demons stir behind the veil of the underworld, and the borders are restless.", danger: 0.65 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 1, lifespan: 80 },
    { id: "elder", name: "Elves", blurb: "The forest's old people: long-lived, deep in mana and close to the gods. Iron stings them.", weight: 0.12, lifespan: 420, mature: 25 },
    { id: "stone", name: "Dwarves", blurb: "The mountain's people: short, broad, bones like granite, and an ear for the seams in the rock.", weight: 0.1, lifespan: 230, mature: 20 },
    { id: "orc", name: "Orcs", blurb: "Tusked, thick-muscled and quick to anger. They live hard and not long.", weight: 0.08, lifespan: 60, mature: 14 },
    { id: "gnome", name: "Gnomes", blurb: "Small, sharp-eyed tinkerers from the hills' burrows.", weight: 0.07, lifespan: 300, mature: 30 },
  ],
  origins: [
    { id: "commoner", name: "Commoner", blurb: "A town family with an ordinary cup of mana.", weight: 55 },
    { id: "noble", name: "Noble house", blurb: "Silk, servants, and an ocean of mana.", weight: 15, inherit: true, potential: 1.2, apply: (c) => (c.add("spirit", 15), (c.l.money += 300)) },
    { id: "royal", name: "Royal house", blurb: "The Crown's own blood. Mana like a flood, and everyone watching.", weight: 2, inherit: true, potential: 1.35, prodigy: 1, apply: (c) => (c.add("spirit", 25), (c.l.money += 1000)) },
    { id: "edge", name: "Edge village", blurb: "A forgotten village at the kingdom's border. Small mana, big dreams.", weight: 20, apply: (c) => c.add("body", 4) },
    {
      id: "null",
      name: "Null-born",
      blurb: "Born with no mana at all, in a kingdom where everyone has some. You can't cast a single spell. You can train your body like nobody else alive.",
      weight: 2,
      potential: 1.2,
      unique: "Null conditioning (double body gains), stillness sense, the null blade and its forms; spells hurt you less",
      apply: (c) => (c.setFlag("noEnergy", 1), c.setFlag("bodyGain", 2), c.addTrait("null")),
    },
  ],
  paths: [
    {
      id: "knights",
      name: "The Crown's knight orders",
      blurb: "Serve the Crown with your tome: squire, knight, captain, Archmage. The knight exam (Path tab) puts you in a squad as well.",
      join: [15, 40],
      risk: 0.5,
      work: "Ride out on an order mission",
      needs: { trait: "tome" },
      ranks: [
        { name: "Squire", tier: 2, pay: 15 },
        { name: "Knight, third class", tier: 3, pay: 25 },
        { name: "Knight, first class", tier: 5, pay: 50 },
        { name: "Senior knight", tier: 6, pay: 80, renown: 25 },
        { name: "Captain", tier: 7, pay: 150, renown: 50 },
        { name: "Archmage of the Crown", tier: 9, pay: 400, renown: 130, age: 22 },
      ],
    },
    {
      id: "band",
      name: "Mercenary band",
      blurb: "Sell your sword and spells along the borders.",
      join: [15, 60],
      risk: 0.6,
      work: "Take a border contract",
      ranks: [
        { name: "Sellsword", tier: 2, pay: 20 },
        { name: "Veteran", tier: 4, pay: 45 },
        { name: "Band captain", tier: 6, pay: 90, renown: 20 },
      ],
    },
  ],
  techs: [
    ...spellTechs,
    { id: "veil", name: "Mana veil", kind: "base", blurb: "Wrap yourself in mana as armour.", train: "Hold the veil evenly around you while friends throw rocks.", needs: { age: 8, control: 15 }, power: 8, difficulty: 2, effect: "guard" },
    { id: "field", name: "Mana field", kind: "advanced", blurb: "Spread your mana into the space around you: feel everything, and cast from anywhere inside it.", train: "Push your mana out into the room, then the house, then the street.", needs: { control: 45, spirit: 45 }, power: 20, difficulty: 4, effect: "sense" },
    { id: "unite", name: "Spirit pact", kind: "ultimate", blurb: "A great spirit of your element chooses to fight inside you.", train: "Prove yourself to the spirit of your element. It chooses; you can't.", needs: { tier: 8, trait: "tome" }, power: 50, difficulty: 5 },
    { id: "null-cond", name: "Null conditioning", kind: "origin", blurb: "Training only a body without mana can survive: your muscles grow twice as fast.", train: "A thousand swings, a thousand squats, a thousand push-ups. Every day. Every single day.", needs: { trait: "null" }, power: 16, difficulty: 2 },
    { id: "stillness-sense", name: "Stillness sense", kind: "origin", blurb: "Without mana to feel, you learn to feel living things through your skin and stillness.", train: "Stand blindfolded in a forest until you can feel a bird land behind you.", needs: { trait: "null", skill: ["stillness", 30] }, power: 10, difficulty: 3, effect: "sense" },
    { id: "null-edge", name: "Blank edge", kind: "origin", blurb: "Hold your unwritten tome edge-on: its emptiness cuts the writing of a spell in two, and the spell falls apart.", train: "Catch every spell your friends throw on the edge of a blank page, until you stop flinching.", needs: { trait: "null-blade" }, power: 26, difficulty: 2, effect: "pierce" },
    { id: "null-wave", name: "Still wave", kind: "origin", blurb: "Swing the blank tome so hard its emptiness comes off it in a wave that smooths every spell in its path flat.", train: "Swing at a waterfall until, for a heartbeat, it runs smooth as glass.", needs: { trait: "null-blade", techs: ["null-edge"], body: 45 }, power: 30, difficulty: 3 },
    { id: "null-mantle", name: "Unread mantle", kind: "origin", blurb: "Let the blank spread off the pages and over your skin: a spell can't find anything on you to read, and slides off.", train: "Stand in the blank for a minute without forgetting your own name. Then ten.", needs: { trait: "null-blade", techs: ["null-wave"], tier: 6 }, power: 44, difficulty: 4, effect: "guard" },
  ],
  foes: [
    ["a village bully with wind magic", "a bandit mage", "a wild boar", "a noble's spoiled son"],
    ["a rogue knight", "a mage of the enemy kingdom", "a cult sorcerer", "a magic beast"],
    ["an enemy captain", "a demon-possessed mage", "a cult's high priest"],
    ["a demon from beyond the veil", "the enemy kingdom's strongest", "an ancient elf king's ghost"],
  ],
  foeKind: "mage",
  body: { lethality: 0.6, dmg: 1, heal: "healing mages", rule: "Mana veils soak spells. The null-born take far less from spells, and the same from fists." },
  bodyTrain: ["You swung a heavy sword until your arms gave out.", "You ran around the village with a log on your back.", "You did a thousand squats in the rain."],
  names: {
    f: ["Elise", "Marisol", "Clara", "Ines", "Liesel", "Rosalind", "Odette", "Sylvie", "Greta", "Vera"],
    m: ["Aldric", "Bastien", "Corwin", "Dietrich", "Emeric", "Lucan", "Matthias", "Roderic", "Tobias", "Valen"],
    family: ["Vermeil", "Ashgrove", "Delacroix", "Falken", "Kestrel", "Marchand", "Silvane", "Thornwick"],
  },
  events: [
    {
      id: "gr-tome",
      ages: [13, 14],
      weight: 60,
      once: true,
      text: (c) => {
        if (c.trait("null")) return "At the Chapter-well, every child dipped a page and drew it up written with their element. Yours came up wet and blank, three times. You bound your tome anyway, out of blank pages, while they watched.";
        return `At the Chapter-well you dipped a page, and drew it up written in ${String(c.l.affinity[0]).toLowerCase()}. You bound your tome around it.${c.l.flags.stars === 4 ? " Its edges came up gilt: a tome like that turns up once a generation." : ""}`;
      },
      run: (c) => {
        if (c.trait("null")) {
          c.addTrait("tome");
          if (c.l.stats.body >= 30 || c.chance(0.5)) {
            c.addTrait("null-blade");
            c.log("When a boy threw a spark at you on the way home, you raised the blank tome without thinking, and the spark came apart on its edge.", "power");
          } else c.log("Its pages stayed blank. Maybe one day they'll do something.", "bad");
        } else {
          c.addTrait("tome");
          if (c.chance(0.06)) {
            c.l.flags.stars = 4;
            c.add("spirit", 10);
          }
        }
      },
    },
    {
      id: "gr-blade-late",
      ages: [16, 40],
      weight: 6,
      once: true,
      when: (c) => c.trait("null") && c.trait("tome") && !c.trait("null-blade") && c.l.stats.body >= 40,
      text: () => "In a fight you couldn't win, you threw your blank tome up in front of a spell, and the spell came apart on its edge. The pages had room for that, it seems.",
      run: (c) => c.addTrait("null-blade"),
    },
    {
      id: "gr-scorn",
      ages: [6, 18],
      weight: 3,
      when: (c) => c.trait("null"),
      text: () => "The other kids made fun of you for having no mana. Again.",
      choices: [
        { id: "train", label: "Train harder", run: (c) => c.gain("body", 5) },
        { id: "shout", label: "Tell them a blank page has room for anything", run: (c) => ((c.l.stats.mood += 4), c.skill("pain", 2)) },
      ],
    },
  ],
  hooks: {
    birth: (c) => {
      if (!c.trait("null")) c.l.affinity = [c.pick(ATTRS)];
    },
    fight: (c, foe, f) => {
      if (c.trait("null") && foe.kind === "mage") {
        f.taken *= 0.6;
        f.rounds.push("Their spells broke apart against you.");
      }
      if (c.mastery("null-edge") >= 30 && foe.kind === "mage") f.dealt *= 1.2;
    },
    mult: (l) => ((l.techs.find((t) => t.id === "null-mantle")?.mastery ?? 0) >= 50 ? 1.3 : 1) * (l.flags.stars === 4 ? 1.1 : 1),
  },
};
