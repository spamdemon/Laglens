// Tenka, Under-Heaven: raw ki, flying fighters, tournaments and gods.
import { clamp, type World } from "../core.ts";

const kiReading = (r: number) => {
  const n = 5 * Math.exp(r * 0.0105);
  return n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million` : Math.round(n).toLocaleString("en-US");
};

export const tenka: World = {
  id: "tenka",
  name: "Tenka, Under-Heaven",
  jp: "天下",
  blurb: "Martial artists who fly, throw light from their palms and fight in tournaments every summer. Invaders come from the stars. Above everyone, gods watch.",
  genre: "Martial arts, raw ki and gods",
  energy: {
    name: "Ki",
    blurb: "Raw life energy. Easy to feel, easy to use: gather it, throw it, fly on it. The hard part is how far it goes: readings climb into the millions.",
    ease: 1.5,
    affinityName: "Fighting style",
    train: ["You gathered ki in your cupped hands until they glowed white.", "You meditated on a pillar above the clouds.", "You fired ki at the sea until the tide changed."],
    control: ["You hid your ki until birds landed on you.", "You split one ki sphere into ten and steered them all.", "You flew through a forest without touching a leaf."],
  },
  weights: { body: 0.4, spirit: 0.35, control: 0.2, mind: 0.05 },
  currency: "gold",
  tiers: ["Farmer", "Brawler", "Martial student", "Tournament fighter", "Ki master", "Champion", "Planet guardian", "Star warrior", "Strongest in the universe", "Beyond mortal"],
  divine: "God of Destruction",
  eras: [
    { from: 0, name: "the Age of Martial Saints", blurb: "Hermits on mountains teach ki to anyone who climbs high enough.", danger: 0.35 },
    { from: 400, name: "the Age of Invaders", blurb: "Ships from the stars. Warlords who conquer planets for sport.", danger: 0.8 },
    { from: 800, name: "the Age of Tournaments", blurb: "Peace, and the biggest tournaments the world has seen.", danger: 0.4 },
    { from: 950, name: "the Present", blurb: "The gods have woken up, and they are bored.", danger: 0.7 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 8, lifespan: 85 },
    { id: "star", name: "Star-born", blurb: "A warrior people from the stars, marked by every fight they barely survive. Each mark makes them stronger.", weight: 1.5, lifespan: 110 },
    { id: "oni", name: "Oni", blurb: "Horned, red- or blue-skinned mountain folk with strength like a landslide.", weight: 0.6, lifespan: 250, mature: 18 },
    { id: "green", name: "Greenfolk", blurb: "Sap-blooded forest folk, long-lived and slow to anger. Like their trees, they grow back what's cut.", weight: 0.8, lifespan: 300, mature: 18 },
  ],
  origins: [
    { id: "village", name: "Farm village", blurb: "Ordinary people, ordinary fields.", weight: 55, race: "human" },
    { id: "school", name: "Martial family", blurb: "Your family runs a martial arts school.", weight: 15, race: "human", inherit: true, apply: (c) => (c.add("body", 4), c.learn("inner", 20)) },
    { id: "star", name: "Star-born", blurb: "Your parents came from the stars.", weight: 14, race: "star", inherit: true, unique: "Star Marks from close calls", years: [400, 1000] },
    { id: "green", name: "Greenfolk", blurb: "Born under the old cedars of the deep forest.", weight: 8, race: "green", inherit: true, unique: "Regrowth" },
    { id: "prodigy", name: "Prodigy", blurb: "You lifted a cart at four.", weight: 3, race: "human", potential: 1.45, prodigy: 1 },
  ],
  paths: [
    {
      id: "school",
      name: "Martial school",
      blurb: "Disciple, senior, master, grandmaster.",
      join: [5, 60],
      risk: 0.25,
      work: "Defend the school's honour",
      ranks: [
        { name: "Disciple", tier: 1, pay: 0 },
        { name: "Senior disciple", tier: 3, pay: 10 },
        { name: "Master", tier: 5, pay: 40, renown: 15 },
        { name: "Grandmaster", tier: 7, pay: 100, renown: 50, age: 30 },
      ],
    },
    {
      id: "watch",
      name: "The Sky Watch",
      blurb: "Guardians of the planet against invaders.",
      join: [14, 70],
      years: [400, 9999],
      risk: 0.7,
      work: "Intercept an invader",
      ranks: [
        { name: "Watcher", tier: 4, pay: 25 },
        { name: "Guardian", tier: 6, pay: 70, renown: 25 },
        { name: "Planet guardian", tier: 8, pay: 150, renown: 80 },
      ],
    },
  ],
  techs: [
    { id: "inner", name: "Inner ki", kind: "base", blurb: "Feel the warmth of ki in your belly and move it.", train: "Sit and breathe until you feel the warm coal under your navel.", needs: { age: 4 }, power: 4, difficulty: 1 },
    { id: "sphere", name: "Ki sphere", kind: "base", blurb: "A ball of light in your hands.", train: "Push ki into your palms until they glow.", needs: { techs: ["inner"] }, power: 8, difficulty: 1 },
    { id: "skywalk", name: "Sky walk", kind: "base", blurb: "Push ki down and float. Then fly.", train: "Float an inch. Then a foot. Then over the house.", needs: { techs: ["inner"], control: 15 }, power: 6, difficulty: 2, effect: "fly" },
    { id: "cannon", name: "Palm cannon", kind: "base", blurb: "Gather ki at your hip, thrust both palms: a beam.", train: "Fire at the sea every dawn. Measure the waves.", needs: { techs: ["sphere"], spirit: 18 }, power: 18, difficulty: 2 },
    { id: "hush", name: "Ki hush", kind: "base", blurb: "Hide your ki until you read like a farmer.", train: "Sit in a field until the crows land on you.", needs: { control: 25 }, power: 4, difficulty: 2, effect: "dodge" },
    { id: "ki-sense", name: "Ki sense", kind: "base", blurb: "Feel every living thing's ki, miles away.", train: "Close your eyes in a crowd and count heartbeats of ki.", needs: { control: 22 }, power: 6, difficulty: 2, effect: "sense" },
    { id: "ghost", name: "Ghost step", kind: "art", blurb: "Move so fast you leave an image behind.", train: "Dodge falling rocks in a canyon.", needs: { body: 30, control: 20 }, power: 10, difficulty: 2, effect: "dodge" },
    { id: "flash", name: "Sun flash", kind: "art", blurb: "A blinding burst of light from your face.", train: "Flash at the noon sun until you outshine it.", needs: { spirit: 15 }, power: 5, difficulty: 1, effect: "stun" },
    { id: "ring", name: "Ring blade", kind: "art", blurb: "A spinning disc of ki that cuts anything.", train: "Spin ki flatter and flatter until it slices a boulder.", needs: { control: 35, techs: ["sphere"] }, power: 18, difficulty: 3, effect: "pierce", invented: 610 },
    { id: "overdrive", name: "Overdrive", kind: "advanced", blurb: "Force your ki to double in a red blaze. It tears your body.", train: "Push past your limit for a heartbeat, then two, then ten.", needs: { control: 45, body: 40 }, power: 32, difficulty: 4, effect: "burst" },
    { id: "gather", name: "Gathered light", kind: "advanced", blurb: "Ask every living thing to lend you a little ki. A sun forms over your head.", train: "Raise your hands and ask. Only the pure-hearted get an answer.", needs: { tier: 6, mind: 35, skill: ["stillness", 40] }, power: 45, difficulty: 4 },
    { id: "regrow", name: "Regrowth", kind: "origin", blurb: "Regrow a lost arm in a breath.", train: "Concentrate on the stump.", needs: { race: ["green"] }, power: 6, difficulty: 2, effect: "heal" },
    { id: "still", name: "Still Mind", kind: "ultimate", blurb: "Your body moves before you think. Nothing touches you.", train: "Empty your mind in the middle of a fight, with a god as your teacher.", needs: { tier: 9, skill: ["stillness", 70] }, power: 70, difficulty: 5, effect: "dodge" },
    { id: "erasure", name: "Erasure", kind: "ultimate", blurb: "The gods' own energy: what it touches stops existing. Beyond ki.", train: "Only a god of destruction can teach it, and only to a successor.", needs: { trait: "god-pupil" }, power: 120, difficulty: 5, effect: "pierce" },
  ],
  foes: [
    ["a desert bandit", "a giant bear", "a tournament brawler", "a dinosaur"],
    ["a star-pirate scout", "a demon from the old seal", "a robot soldier", "a rival school's master"],
    ["an invader warlord's lieutenant", "an artificial fighter", "a mad scientist's creation"],
    ["a planet-eating warlord", "an ancient demon king", "a bored god"],
  ],
  foeKind: "fighter",
  body: {
    lethality: 0.4,
    dmg: 1,
    heal: "temple menders",
    rule: "Fights are huge but rarely final: menders pour their own ki into your wounds, and once in a life someone who loves you can give ten years of their own life to call you back.",
  },
  bodyTrain: ["You trained in clothes weighted with lead.", "You ran with a boulder on your back around the lake.", "You trained under a freezing waterfall in iron bracers.", "You did a thousand one-finger push-ups."],
  names: {
    f: ["Kirika", "Momo", "Rui", "Sumire", "Tamaki", "Hikari", "Yuzu", "Nami", "Akari", "Riko"],
    m: ["Taro", "Kenji", "Riku", "Daiki", "Jin", "Kaito", "Sho", "Ryu", "Bancho", "Goro"],
    family: ["Tenzan", "Kumoi", "Hayakawa", "Iwakura", "Sorano", "Ishida", "Mikado", "Oda"],
  },
  reading: (r) => `Ki reading ${kiReading(r)}`,
  events: [
    {
      id: "t-invader",
      ages: [12, 200],
      years: [400, 799],
      weight: 3,
      text: () => "A ship crashed outside town. Something climbed out and asked for the strongest fighter.",
      choices: [
        { id: "fight", label: "Step forward", run: (c) => { c.fight(c.local("invader", undefined, 2), { lethal: 0.45, title: "The invader" }); c.l.renown += 5; } },
        { id: "hide", label: "Stay hidden", run: (c) => (c.l.stats.mood = clamp(c.l.stats.mood - 8)) },
      ],
    },
    {
      id: "t-god",
      ages: [16, 300],
      years: [950, 9999],
      weight: 6,
      once: true,
      when: (c) => c.tier() >= 9,
      text: () => "A god of destruction appeared in your garden, ate your lunch, and said you might do as a successor.",
      choices: [
        { id: "yes", label: "Become their pupil", run: (c) => { c.addTrait("god-pupil"); c.log("Training with a god: they hit you, you fall, they eat. Repeat.", "power"); } },
        { id: "no", label: "Politely refuse", run: (c) => (c.l.renown += 5) },
      ],
    },
    {
      id: "t-hermit",
      ages: [6, 20],
      weight: 2,
      once: true,
      when: (c) => !c.person("mentor"),
      text: () => "An old hermit who lives on a mountain in the sea offered to train you, if you could find him.",
      choices: [
        { id: "go", label: "Find the island", run: (c) => { const p = c.addPerson("mentor", { age: c.int(200, 320), bond: 60, tier: 7 }); p.note = "the hermit"; c.learn("inner", 20); c.log(`${p.name}, older than anyone you've met, is your teacher.`, "good"); } },
        { id: "stay", label: "Stay home", run: () => {} },
      ],
    },
  ],
  hooks: {
    birth: (c) => {
      c.l.affinity = [c.pick(["Iron-palm style", "Wind-step style", "Mountain style", "Wild style"])];
    },
    year: (c) => {
      const l = c.l;
      // Star-born carry a mark for every close call that taught them something.
      if (l.race.split("+").includes("star")) {
        const marks = l.flags.surge ?? 0;
        const tierNow = c.tier();
        const calls = l.flags.brinks ?? 0;
        if (marks < 3 && tierNow >= 5 + marks * 2 && (calls >= (marks + 1) * 2 || c.chance(0.03))) {
          l.flags.surge = marks + 1;
          const names = ["the First Star Mark", "the Second Star Mark", "the Third Star Mark"];
          c.log(`A scar from a fight you shouldn't have survived began to glow like a star when your ki rose: ${names[marks]}.`, "power");
        }
      }
    },
    mult: (l) => [1, 1.5, 1.9, 2.3][l.flags.surge ?? 0],
    fight: (c, _foe, f) => {
      if (c.mastery("overdrive") >= 30) {
        f.dealt *= 1.3;
        f.hp -= 6;
        f.rounds.push("You forced Overdrive: red ki blazed and your muscles screamed.");
      }
      if (c.l.race.split("+").includes("green")) f.regen += 4;
    },
    afterFight: (c, _foe, r) => {
      const l = c.l;
      // The Returning Rite: once in a life, the person closest to you (a friend, partner or spouse who
      // loves you) can give ten years of their own life to call you back. (`wished` is from saves made
      // before the rite had this name; it counts as the one time.)
      if (!l.alive && r.died && !l.flags.returned && !l.flags.wished) {
        const giver = l.people
          .filter((p) => p.alive && (p.role === "friend" || p.role === "partner" || p.role === "spouse") && p.bond >= 60 && p.age >= 16)
          .sort((a, b) => b.bond - a.bond)[0];
        if (giver) {
          l.alive = true;
          l.cause = undefined;
          l.stats.health = 40;
          l.flags.returned = 1;
          giver.age += 10;
          giver.bond = Math.min(100, giver.bond + 10);
          c.log(`${giver.name} carried you up to the hermits' shrine and gave ten years of their own life to call you back.`, "power");
          r.notes.push(`Called back by ${giver.name}'s Returning Rite.`);
        }
      }
      if (l.alive && l.race.split("+").includes("star") && r.hpLost > 0 && l.stats.health < 25) {
        c.add("body", 3);
        c.add("spirit", 3);
        r.notes.push("Your body came back stronger from the brink, as your people's always do.");
      }
      if (l.alive && c.mastery("erasure") >= 100 && !c.trait("divine")) {
        c.addTrait("divine");
        c.log("You are a god of destruction now.", "power");
      }
    },
    actions: (c) => [
      {
        id: "t-tournament",
        group: "fight",
        label: "Enter the Under-Heaven Tournament",
        blurb: "Three rounds, one ring. Champions are remembered.",
        cost: 2,
        can: () => (c.l.age < 12 ? "From age 12" : c.flag("tourney") === c.year ? "Once a year" : true),
        run: (c) => {
          c.setFlag("tourney", c.year);
          for (let round = 1; round <= 3; round++) {
            const t = clamp(c.tier() + (round === 3 ? 1 : 0) + c.pick([-1, 0, 0]), 1, 10);
            const r = c.fight(c.foe(t, "fighter"), { lethal: 0, spar: true, title: round === 3 ? "Tournament final" : `Tournament round ${round}` });
            if (!r.won) return;
          }
          c.l.renown += 20;
          c.l.money += 500;
          c.l.flags.titles = (c.l.flags.titles ?? 0) + 1;
          c.log(`You won the Under-Heaven Tournament${(c.l.flags.titles ?? 0) > 1 ? ` for the ${c.l.flags.titles}${c.l.flags.titles === 2 ? "nd" : c.l.flags.titles === 3 ? "rd" : "th"} time` : ""}!`, "power");
        },
      },
    ],
  },
};
