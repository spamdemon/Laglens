// The Hunter's Wilds: aura, built one exact block at a time, and vows.
import { clamp, type Ctx, type World } from "../core.ts";

const TEMPERS = ["Hearth", "Tide", "Arrow", "Forge", "Thread"];
const TEMPER_BLURB: Record<string, string> = {
  Hearth: "strengthening yourself and what you hold",
  Tide: "changing your aura into something else: rubber, flame, static",
  Arrow: "sending aura away from your body",
  Forge: "making objects out of aura",
  Thread: "controlling things and people",
  Riddle: "something nobody has a word for",
};

export const wilds: World = {
  id: "wilds",
  name: "The Hunter's Wilds",
  jp: "狩人の荒野",
  blurb: "A huge world of jungles, ruins and cities on stilts. Licensed hunters chase treasure, beasts and bounties, and a few learn aura: slow, exact, deadly.",
  genre: "Hunters, aura and vows",
  energy: {
    name: "Aura",
    blurb: "Life energy everyone leaks a little. Learning to hold it in, close it off, push it out and shape it into your own ability is slow and exact. Each block must be solid before the next.",
    ease: 0.7,
    affinityName: "Temperament",
    train: ["You pushed your aura out until you nearly fainted, every night.", "You held your aura around you in a still shell from dawn to dusk.", "You meditated with your teacher's hand on your back, feeling your aura's edges."],
    control: ["You moved aura from your fist to your foot in a heartbeat, a thousand times.", "You held your aura closed until even dogs couldn't sense you.", "You traced your aura into a single finger and held it there."],
  },
  weights: { body: 0.3, spirit: 0.2, control: 0.4, mind: 0.1 },
  currency: "jewels",
  tiers: ["Civilian", "Trainee", "Aura beginner", "Licensed hunter", "Seasoned hunter", "Aura master", "Double-star hunter", "Triple-star hunter", "Living monster", "Beyond the map"],
  eras: [
    { from: 0, name: "the Age of Ruins", blurb: "The old civilisations have fallen. Treasure everywhere, law nowhere.", danger: 0.75 },
    { from: 400, name: "the Guild's Founding", blurb: "Hunters form a guild and start licensing their own.", danger: 0.55 },
    { from: 800, name: "the Phantom Years", blurb: "A gang of aura thieves terrorises the cities.", danger: 0.7 },
    { from: 950, name: "the Present", blurb: "Maps are being drawn of the lands beyond the edge.", danger: 0.6 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 1, lifespan: 82 },
    { id: "wild", name: "Wildfolk", blurb: "Beast-blooded people from the deep forests.", weight: 0.12, lifespan: 90 },
    { id: "giant", name: "Giantkin", blurb: "Descendants of the old giants: twice anyone's height and very hard to stop.", weight: 0.06, lifespan: 180, mature: 22 },
  ],
  origins: [
    { id: "town", name: "Farming town", blurb: "Wheat, windmills and a road nobody takes.", weight: 55 },
    { id: "assassin", name: "Assassin family", blurb: "Your family kills for money. You were trained to before you could read.", weight: 10, inherit: true, potential: 1.15, apply: (c) => (c.skill("pain", 25), c.add("body", 8), c.setFlag("assassin", 1)) },
    { id: "slums", name: "Harbour-slum orphan", blurb: "Raised on the docks by whoever fed you that day.", weight: 15, apply: (c) => (c.skill("pain", 8), c.l.stats.mood = clamp(c.l.stats.mood - 10)) },
    { id: "prodigy", name: "Prodigy", blurb: "You opened your aura by accident at five.", weight: 3, potential: 1.45, prodigy: 1 },
  ],
  paths: [
    {
      id: "guild",
      name: "Hunters' Guild",
      blurb: "Pass the licence exam, then make a name: one star, two, three.",
      join: [12, 80],
      years: [400, 9999],
      risk: 0.5,
      work: "Take a hunt",
      needs: { trait: "license" },
      ranks: [
        { name: "Licensed hunter", tier: 3, pay: 60 },
        { name: "Single-star hunter", tier: 5, pay: 120, renown: 25 },
        { name: "Double-star hunter", tier: 7, pay: 250, renown: 70 },
        { name: "Triple-star hunter", tier: 8, pay: 500, renown: 150 },
      ],
    },
    {
      id: "temple",
      name: "Aura temple",
      blurb: "Monks who teach aura the old way: slowly.",
      join: [8, 60],
      risk: 0.15,
      work: "Guard the temple roads",
      ranks: [
        { name: "Novice", tier: 1, pay: 0 },
        { name: "Monk", tier: 4, pay: 10 },
        { name: "Master", tier: 6, pay: 30, renown: 20 },
      ],
    },
  ],
  techs: [
    { id: "hold", name: "Hold", kind: "base", blurb: "Keep your aura around you instead of leaking it: a shell that turns blows.", train: "Stand still with your aura wrapped close, from dawn to dusk.", needs: { age: 6 }, power: 8, difficulty: 2, effect: "guard" },
    { id: "hide", name: "Hide", kind: "base", blurb: "Close your aura off completely. You vanish from every sense but sight.", train: "Close yourself off in a forest until deer walk past you.", needs: { techs: ["hold"] }, power: 4, difficulty: 2, effect: "dodge" },
    { id: "surge", name: "Surge", kind: "base", blurb: "Push out more aura than you have any right to.", train: "Push until you pass out. Wake up. Push.", needs: { techs: ["hold"] }, power: 12, difficulty: 2 },
    { id: "shape", name: "Shape", kind: "base", blurb: "Your own ability, built from your temperament. Nobody else has quite the same one.", train: "Think about it every day. What would you do with aura if you could do anything? Then train exactly that.", needs: { techs: ["surge", "hide"], mind: 20 }, power: 28, difficulty: 4 },
    { id: "focus", name: "Focus", kind: "advanced", blurb: "Aura into your eyes: see hidden aura and tricks.", train: "Spot your teacher's hidden aura tricks in a dark room.", needs: { techs: ["surge"], control: 30 }, power: 6, difficulty: 3, effect: "sense" },
    { id: "reach", name: "Reach", kind: "advanced", blurb: "Spread your aura in a circle: feel everything inside it.", train: "Push your circle out a metre more each month.", needs: { techs: ["hold", "surge"], control: 40 }, power: 10, difficulty: 4, effect: "sense" },
    { id: "point", name: "Point", kind: "advanced", blurb: "All your aura in one place. Everywhere else, none.", train: "Move all of it into one fingertip and back in a blink.", needs: { techs: ["surge", "hide"], control: 50 }, power: 24, difficulty: 4, effect: "crit" },
    { id: "flow", name: "Flow", kind: "advanced", blurb: "Shift aura between attack and defence mid-fight, by percentages.", train: "Spar while your teacher calls out how to split your aura, faster and faster.", needs: { techs: ["point"], control: 60 }, power: 30, difficulty: 5, effect: "guard" },
    { id: "t-hearth", name: "Hearth: iron body", kind: "affinity", blurb: "Strengthen your own fists and skin to monstrous levels.", train: "Strengthen a paper fan until it splits a log; then your hand.", needs: { affinity: "Hearth", techs: ["shape"] }, power: 26, difficulty: 3 },
    { id: "t-tide", name: "Tide: changed aura", kind: "affinity", blurb: "Turn your aura into rubber, lightning or flame.", train: "Change your aura's quality by imitating something real until it is that thing.", needs: { affinity: "Tide", techs: ["shape"] }, power: 24, difficulty: 3, effect: "stun" },
    { id: "t-arrow", name: "Arrow: aura shot", kind: "affinity", blurb: "Fire aura like bullets.", train: "Shoot aura at cans further and further away.", needs: { affinity: "Arrow", techs: ["shape"] }, power: 24, difficulty: 3 },
    { id: "t-forge", name: "Forge: aura object", kind: "affinity", blurb: "Make a weapon or tool out of aura, with rules only you know.", train: "Draw the object from memory a thousand times, every detail, until you can make it.", needs: { affinity: "Forge", techs: ["shape"] }, power: 24, difficulty: 3, effect: "pierce" },
    { id: "t-thread", name: "Thread: control", kind: "affinity", blurb: "Control a person or a thing with aura through a needle, a coin, a word.", train: "Steer a puppet, then a dog, then a person, without them noticing.", needs: { affinity: "Thread", techs: ["shape"] }, power: 26, difficulty: 3, effect: "stun" },
    { id: "t-riddle", name: "Riddle: one of a kind", kind: "affinity", blurb: "An ability so strange it has no category.", train: "There is no method. You live, and it grows.", needs: { affinity: "Riddle", techs: ["shape"] }, power: 34, difficulty: 4 },
    { id: "godspeed", name: "Assassin's step", kind: "origin", blurb: "Your family's footwork: so quiet that people forget you're in the room.", train: "Walk across a floor of bells without ringing one.", needs: { origin: ["assassin"], body: 20 }, power: 16, difficulty: 2, effect: "dodge" },
  ],
  foes: [
    ["a jungle cat", "a road bandit", "a failed exam rival", "a ruin's trap golem"],
    ["a bounty-hunted aura user", "a treasure-hunter gang", "a giant beast of the jungle"],
    ["a phantom-gang aura thief", "a hunter gone bad", "an ancient guardian of the ruins"],
    ["the phantom gang's leader", "a beast from beyond the map", "a beast king of the deep jungle"],
  ],
  foeKind: "beast",
  body: { lethality: 0.65, dmg: 1, heal: "a hunter's doctor", rule: "Hold guards your body. Vows make you stronger, and break you if you break them." },
  bodyTrain: ["You climbed a cliff face with no ropes.", "You ran a marathon through a jungle.", "You lifted the stone gate at your teacher's house, a little higher each month."],
  names: {
    f: ["Alda", "Mira", "Sena", "Pia", "Lio", "Kalla", "Neri", "Teva", "Wren", "Isa"],
    m: ["Rufo", "Kael", "Doran", "Tobin", "Vesk", "Iko", "Marek", "Juno", "Cass", "Pell"],
    family: ["Marrow", "Hale", "Quill", "Strand", "Voss", "Ember", "Rook", "Thane"],
  },
  events: [
    {
      id: "w-phantom",
      ages: [16, 70],
      years: [800, 949],
      weight: 2,
      once: true,
      text: () => "The phantom gang robbed your city's great museum. Everyone with aura was called to chase them.",
      choices: [
        { id: "fight", label: "Go after them", run: (c) => { c.fight(c.foe(Math.min(10, c.tier() + 1), "human", "a phantom-gang aura thief"), { lethal: 0.6, title: "The phantom gang" }); c.l.renown += 8; } },
        { id: "stay", label: "Stay out of it", run: () => {} },
      ],
    },
  ],
  hooks: {
    year: (c) => {
      if (c.mastery("hold") >= 20 && !c.l.affinity.length) {
        c.l.affinity = [c.chance(0.06) ? "Riddle" : c.pick(TEMPERS)];
        c.log(`Your teacher had you hold your aura around a paper lantern. Its flame ${({ Hearth: "grew tall and bright", Tide: "changed colour", Arrow: "leaned away from you", Forge: "left ash shaped like a key", Thread: "began to sway in a pattern", Riddle: "did something nobody had seen before" } as Record<string, string>)[c.l.affinity[0]]}. Your temperament is ${c.l.affinity[0]}: ${TEMPER_BLURB[c.l.affinity[0]]}.`, "power");
      }
    },
    mult: (l) => 1 + (l.flags.vow ?? 0) * 0.12,
    fight: (c, _foe, f) => {
      if (c.has("hold")) f.taken *= 1 - c.mastery("hold") / 500;
      if (c.flag("vow") && c.chance(0.04)) {
        f.rounds.push("In the heat of it you broke your vow. Your aura recoiled.");
        f.hp -= 25;
        c.setFlag("vow", c.flag("vow") - 1);
      }
    },
    actions: (c) => [
      {
        id: "w-exam",
        group: "path",
        label: "Take the hunter licence exam",
        blurb: "Four stages: a desert crossing, a maze of riddles, a hunt and a duel. Most fail. Some die.",
        cost: 2,
        can: () => (c.trait("license") ? "You have a licence" : c.year < 400 ? "No guild yet" : c.l.age < 12 ? "From age 12" : c.flag("exam") === c.year ? "Once a year" : true),
        run: (c) => exam(c),
      },
      {
        id: "w-vow",
        group: "powers",
        label: "Make a vow",
        blurb: "Put a rule on your ability ('only on Tuesdays', 'only against one person'). Stronger aura; break it and you pay.",
        cost: 0,
        can: () => (!c.has("shape") ? "Needs Shape" : c.flag("vow") >= 3 ? "Three vows is the most a person can hold" : true),
        run: (c) => {
          c.setFlag("vow", c.flag("vow") + 1);
          c.log(`You made a vow: "${c.pick(["Only against those who hurt my friends.", "Never in daylight.", "Only after I've said its name aloud.", "If I lie, I lose it."])}" Your aura deepened.`, "power");
        },
      },
    ],
  },
};

function exam(c: Ctx) {
  c.setFlag("exam", c.year);
  const l = c.l;
  if (l.stats.body < 25) return c.log("Stage one: three days across a desert. You were carried out on the second.", "bad");
  if (l.stats.mind < 25 && !c.chance(0.4)) return c.log("Stage two: a maze of riddles. You answered one wrong and the floor opened.", "bad");
  const hunt = c.fight(c.foe(Math.max(2, c.tier()), "beast"), { lethal: 0.3, title: "Licence exam: the hunt" });
  if (!hunt.won || !l.alive) return;
  const duel = c.fight(c.foe(Math.max(3, c.tier()), "human", "another applicant"), { lethal: 0, spar: true, title: "Licence exam: the duel" });
  if (!duel.won) return c.log("You lost the final duel. Next year.", "bad");
  c.addTrait("license");
  l.money += 300;
  l.renown += 10;
  c.log("You passed. A plain card with your name on it: a hunter's licence. Doors open everywhere.", "power");
}
