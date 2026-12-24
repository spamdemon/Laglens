// The Hidden Valleys: shinobi villages, hand seals and elemental arts.
import { clamp, type World } from "../core.ts";

const ELEMENTS = ["Flame", "Gale", "Storm", "Stone", "Tide"];

export const valleys: World = {
  id: "valleys",
  name: "The Hidden Valleys",
  jp: "隠れ谷",
  blurb: "Five valleys hide five villages of shadow-warriors. Children go to the academy at six; the best become Blades; the best Blades become legends.",
  genre: "Shinobi villages and elemental arts",
  energy: {
    name: "Vein",
    blurb: "Body energy and spirit energy, molded together in the gut and shaped with hand seals. Everyone has one element it bends toward.",
    ease: 1,
    affinityName: "Element",
    train: ["You molded your Vein until your hands shook.", "You sat in the river and pulled Vein up from your gut, over and over.", "You ran seals until your fingers blurred."],
    control: ["You balanced a pebble on your fingertip with Vein alone, all day.", "You hung upside down from a branch by Vein in your soles until sunset.", "You stood on a floating plank in the river and kept it level."],
  },
  weights: { body: 0.3, spirit: 0.3, control: 0.3, mind: 0.1 },
  currency: "ryo",
  tiers: ["Villager", "Academy pupil", "Initiate", "Blade", "Veteran Blade", "Captain", "Elite Captain", "Elder-class", "Valley Lord-class", "Living legend"],
  eras: [
    { from: 0, name: "the Age of Warring Clans", blurb: "No villages yet. Clans hire out their children to kill each other's.", danger: 0.9 },
    { from: 300, name: "the Founding", blurb: "Clans make peace and build the five villages. The first academies open.", danger: 0.5 },
    { from: 550, name: "the Great Valley Wars", blurb: "Three wars in two hundred years. Every Blade fights.", danger: 0.8 },
    { from: 900, name: "the Present", blurb: "An uneasy peace, and whispers of a brotherhood of rogue Blades collecting beasts.", danger: 0.55 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 1, lifespan: 78 },
    { id: "kin", name: "Kin clan", blurb: "A clan born with an animal partner and a beast's nose.", weight: 0.14, lifespan: 78 },
    { id: "tengu", name: "Tengu", blurb: "Winged hermits of the high peaks, and the best sword teachers anywhere.", weight: 0.08, lifespan: 400, mature: 20 },
  ],
  origins: [
    { id: "village", name: "Village born", blurb: "An ordinary family.", weight: 70 },
    {
      id: "mirror",
      name: "Mirror-eye clan",
      blurb: "Your clan's eyes turn silver in a fight and remember every movement they see.",
      weight: 6,
      inherit: true,
      potential: 1.1,
      unique: "Mirror-eye: copy techniques from fights",
      apply: (c) => c.addTrait("mirror-eye"),
    },
    {
      id: "ironbone",
      name: "Iron-bone clan",
      blurb: "Your clan can harden and grow their bones into blades.",
      weight: 6,
      inherit: true,
      unique: "Bone arts",
      apply: (c) => c.add("body", 4),
    },
    {
      id: "ash",
      name: "Ash clan",
      blurb: "Born for fire. Your clan breathes it.",
      weight: 6,
      inherit: true,
      apply: (c) => c.addTrait("ash-clan"),
    },
    {
      id: "host",
      name: "Beast host",
      blurb: "At birth a great bound beast was sealed inside you. A huge Vein, and a village that's afraid of you.",
      weight: 3,
      potential: 1.15,
      unique: "Beast cloak; enormous Vein",
      years: [300, 1000],
      apply: (c) => {
        c.add("spirit", 18);
        c.addTrait("beast");
        c.l.stats.mood = clamp(c.l.stats.mood - 20);
      },
    },
    { id: "prodigy", name: "Prodigy", blurb: "Graduated the academy at seven, in the stories they tell.", weight: 2, potential: 1.45, prodigy: 1 },
  ],
  paths: [
    {
      id: "clan",
      name: "Clan warband",
      blurb: "Before the villages, you fight for your clan.",
      join: [7, 50],
      years: [0, 330],
      risk: 0.9,
      work: "Take a clan contract",
      ranks: [
        { name: "Clan child", tier: 1, pay: 4 },
        { name: "Clan warrior", tier: 3, pay: 15 },
        { name: "Clan champion", tier: 6, pay: 40, renown: 20 },
        { name: "Clan head", tier: 8, pay: 90, renown: 50, age: 25 },
      ],
    },
    {
      id: "village",
      name: "Village shinobi",
      blurb: "Academy at six, Initiate at twelve, Blade, Captain, Elder... and the Valley Lord's hat.",
      join: [6, 30],
      years: [300, 9999],
      risk: 0.55,
      work: "Take a mission",
      ranks: [
        { name: "Academy pupil", tier: 1, pay: 0 },
        { name: "Initiate", tier: 3, pay: 12, age: 10 },
        { name: "Blade", tier: 4, pay: 30, age: 12 },
        { name: "Captain", tier: 6, pay: 60, renown: 25 },
        { name: "Elder", tier: 8, pay: 110, renown: 60, age: 25 },
        { name: "Valley Lord", tier: 9, pay: 200, renown: 110, age: 25 },
      ],
    },
  ],
  techs: [
    { id: "flicker", name: "Flicker step", kind: "base", blurb: "A burst of Vein in the legs: you're simply somewhere else.", train: "Sprint drills with Vein in your calves until the ground cracks.", needs: { control: 12 }, power: 10, difficulty: 2, effect: "dodge" },
    { id: "swap", name: "Swap step", kind: "base", blurb: "Trade places with something nearby as the blow lands.", train: "Have friends throw stones at you all afternoon and be somewhere else each time.", needs: { control: 8 }, power: 6, difficulty: 1, effect: "dodge" },
    { id: "mirage", name: "Mirage clones", kind: "base", blurb: "Copies of you made of light and Vein. Which one is real?", train: "Hold three images of yourself still in a mirror.", needs: { control: 18 }, power: 8, difficulty: 2 },
    { id: "solid-clone", name: "Echo clones", kind: "advanced", blurb: "Clones with real weight that can hit back.", train: "Split your Vein evenly between two bodies, badly, many times.", needs: { spirit: 45, control: 30, techs: ["mirage"] }, power: 22, difficulty: 3, invented: 420 },
    { id: "seals", name: "One-hand seals", kind: "base", blurb: "Seals with one hand, twice as fast.", train: "A thousand seals a day, left hand only.", needs: { control: 25 }, power: 8, difficulty: 3 },
    { id: "flame-bullet", name: "Flame bullet", kind: "affinity", blurb: "A ball of fire from your lungs.", train: "Breathe fire at the lake until it steams.", needs: { affinity: "Flame", spirit: 15 }, power: 14, difficulty: 2 },
    { id: "gale-blade", name: "Gale blade", kind: "affinity", blurb: "Wind honed thin as paper around your knife.", train: "Cut a leaf in half with wind, then a waterfall.", needs: { affinity: "Gale", control: 20 }, power: 14, difficulty: 2 },
    { id: "storm-spear", name: "Storm spear", kind: "affinity", blurb: "Lightning in your hand, driven straight through.", train: "Charge the air until your hair stands; strike a rock.", needs: { affinity: "Storm", spirit: 25 }, power: 18, difficulty: 3, effect: "pierce" },
    { id: "stone-wall", name: "Stone wall", kind: "affinity", blurb: "Raise the ground between you and anything.", train: "Lift a boulder out of the earth without touching it.", needs: { affinity: "Stone", spirit: 15 }, power: 12, difficulty: 2, effect: "guard" },
    { id: "tide-prison", name: "Tide prison", kind: "affinity", blurb: "Trap them in a sphere of water.", train: "Hold a ball of water still in the air for an hour.", needs: { affinity: "Tide", control: 25 }, power: 14, difficulty: 2, effect: "stun" },
    { id: "spinning-sphere", name: "Whirl palm", kind: "advanced", blurb: "Vein spun into a grinding disc on your palm.", train: "Spin Vein a little faster on your palm each day until it holds its shape against a tree.", needs: { control: 45, spirit: 40 }, power: 26, difficulty: 4, invented: 710 },
    { id: "bone-blades", name: "Bone blades", kind: "origin", blurb: "Pull swords from your own skeleton.", train: "Grow a bone a finger longer every month.", needs: { origin: ["ironbone"], body: 25 }, power: 24, difficulty: 3, effect: "pierce" },
    { id: "mirror-copy", name: "Mirror copy", kind: "origin", blurb: "Your eyes record what they see; your body follows.", train: "Watch a master's hands, then do it yourself.", needs: { trait: "mirror-eye", control: 20 }, power: 18, difficulty: 3 },
    { id: "ash-breath", name: "Ash dragon", kind: "origin", blurb: "Your clan's great fire: a dragon of flame.", train: "Hold your breath under hot ash, then exhale fire.", needs: { trait: "ash-clan", spirit: 30 }, power: 26, difficulty: 3 },
    { id: "beast-cloak", name: "Beast cloak", kind: "origin", blurb: "Wear the beast's power like a cloak of burning Vein. Lose control and it wears you.", train: "Meditate under a waterfall and talk to the thing inside you.", needs: { trait: "beast", control: 30 }, power: 40, difficulty: 4 },
    { id: "medic", name: "Healing palm", kind: "art", blurb: "Green Vein that closes wounds.", train: "Bring a dead fish back to life. Then another.", needs: { control: 35, mind: 30 }, power: 6, difficulty: 3, effect: "heal" },
    { id: "seal-art", name: "Sealing arts", kind: "art", blurb: "Bind techniques, beasts and people in ink.", train: "Paint seals until they hold a storm in a scroll.", needs: { mind: 45, control: 35 }, power: 16, difficulty: 4, effect: "stun" },
    { id: "hermit", name: "Mountain hermit flow", kind: "ultimate", blurb: "Draw in the world's own energy and balance it with yours: strength like a mountain's, senses like the forest's.", train: "Sit absolutely still on a mountain for days, letting nature in without becoming stone.", needs: { tier: 7, control: 70, skill: ["stillness", 60] }, power: 55, difficulty: 5, invented: 640, effect: "sense" },
  ],
  foes: [
    ["a bandit", "a rogue Initiate", "a wild boar", "a deserter"],
    ["a rogue Blade", "an enemy squad leader", "a missing-nin swordsman", "a puppet master"],
    ["an enemy Captain", "a rogue brotherhood agent", "a cursed-seal user"],
    ["a rogue Elder", "a bound beast loose in the hills", "the rogue brotherhood's leader"],
  ],
  foeKind: "shinobi",
  body: { lethality: 0.75, dmg: 1, heal: "medic Blades", rule: "Running out of Vein in a fight is dangerous; medics close most wounds." },
  bodyTrain: ["You ran laps of the village with a log on your back.", "You did a thousand push-ups on your fingertips.", "You kicked the training post until it snapped."],
  names: {
    f: ["Hana", "Rin", "Sayo", "Kaede", "Mei", "Tsubame", "Ayane", "Chiyo", "Natsu", "Hotaru"],
    m: ["Ren", "Daichi", "Kazuma", "Shin", "Isamu", "Raiden", "Toma", "Haru", "Genji", "Sora"],
    family: ["Hoshigaki", "Kusanagi", "Tsukuda", "Amagi", "Fujibayashi", "Kurogane", "Yamabuki", "Shirasagi"],
  },
  events: [
    {
      id: "v-academy",
      ages: [6, 6],
      years: [300, 9999],
      weight: 50,
      once: true,
      text: () => "The academy took you in. Seals, throwing knives and history, every day.",
      run: (c) => {
        if (!c.l.path) c.l.path = { id: "village", rank: 0, since: c.year };
        c.add("mind", 3);
      },
    },
    {
      id: "v-element",
      ages: [10, 14],
      weight: 30,
      once: true,
      text: (c) => `You let a drop of Vein fall into a bowl of sand. It ${({ Flame: "smoked", Gale: "scattered", Storm: "sparked", Stone: "set hard as rock", Tide: "turned to mud" } as Record<string, string>)[c.l.affinity[0]] ?? "did nothing"}: your element is ${c.l.affinity.join(" and ")}.`,
    },
    {
      id: "v-war-draft",
      ages: [12, 45],
      years: [550, 899],
      weight: 3,
      text: () => "The war came to your valley. Everyone who can fight was sent to the front.",
      choices: [
        { id: "go", label: "Go to the front", run: (c) => { const f = c.local(undefined, undefined, 1); c.fight(f, { lethal: 0.6, title: `The front: ${f.name}` }); c.l.renown += 5; } },
        { id: "hide", label: "Hide in the hills", run: (c) => { c.l.renown = Math.max(0, c.l.renown - 10); c.log("People called you a coward.", "bad"); } },
      ],
    },
    {
      id: "v-rampage",
      ages: [5, 60],
      weight: 4,
      when: (c) => c.trait("beast") && c.l.stats.mood < 35,
      text: () => "Your anger let the beast out. Burning Vein tore through the training ground.",
      run: (c) => {
        c.l.stats.health = clamp(c.l.stats.health - 30);
        c.l.renown = Math.max(0, c.l.renown - 5);
        c.gain("spirit", 6);
      },
    },
    {
      id: "v-brotherhood",
      ages: [16, 60],
      years: [900, 9999],
      weight: 2,
      once: true,
      when: (c) => c.trait("beast"),
      text: () => "Two rogue Blades with their faces hidden came for the beast inside you.",
      run: (c) => {
        const f = c.foe(Math.min(10, c.tier() + 2), "shinobi", "the rogue brotherhood");
        c.fight(f, { lethal: 0.7, title: "The brotherhood comes" });
      },
    },
  ],
  hooks: {
    birth: (c) => {
      const a = c.trait("ash-clan") ? "Flame" : c.pick(ELEMENTS);
      c.l.affinity = [a];
      if (c.chance(0.12)) c.l.affinity.push(c.pick(ELEMENTS.filter((e) => e !== a)));
    },
    afterFight: (c, foe, r) => {
      if (c.trait("mirror-eye") && c.mastery("mirror-copy") >= 30 && c.chance(0.35)) {
        const open = c.w.techs.filter((t) => !c.has(t.id) && (t.kind === "base" || t.kind === "affinity" || t.kind === "advanced"));
        if (open.length) {
          const t = c.pick(open);
          c.learn(t.id, 25);
          r.notes.push(`Your mirror-eyes copied ${t.name} from ${foe.name}.`);
          c.log(`Your mirror-eyes copied ${t.name}.`, "power");
        }
      }
    },
    mult: (l) => (l.traits.includes("beast") && (l.techs.find((t) => t.id === "beast-cloak")?.mastery ?? 0) >= 50 ? 1.2 : 1),
  },
};
