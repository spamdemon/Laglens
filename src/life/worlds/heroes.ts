// Hero City: gifts, hero licences, villains, and a power handed down a line of heirs.
import { clamp, type Ctx, type TechDef, type World } from "../core.ts";

const GIFTS: [string, string, TechDef["effect"]][] = [
  ["Spark Palm", "Your palms throw sparks; at full power, explosions.", "crit"],
  ["Steel Skin", "Your skin turns to steel on command.", "guard"],
  ["Gale Lungs", "Breathe out hurricanes.", "stun"],
  ["Shadow Step", "Step into one shadow and out of another.", "dodge"],
  ["Frost Breath", "Freeze anything you breathe on.", "stun"],
  ["Giant Growth", "Grow to ten times your size.", "crit"],
  ["Magnet Hands", "Pull and push anything metal.", "stun"],
  ["Sound Burst", "Your voice shatters glass and eardrums.", "stun"],
  ["Mending Touch", "Heal wounds by touch; it costs you stamina.", "heal"],
  ["Glass Blades", "Grow razor glass from your arms.", "pierce"],
];
const ECHOES: [number, string, string][] = [
  [20, "Drift", "float in the air"],
  [35, "Haze", "pour out thick smoke"],
  [50, "Tether", "lash out with black cords"],
  [65, "Hunch", "feel danger before it comes"],
  [80, "Kick-start", "store up motion and release it at once"],
  [95, "Afterburn", "burn your speed brighter for a few seconds"],
];
const slug = (s: string) => s.toLowerCase().replace(/ /g, "-");

const giftTechs: TechDef[] = GIFTS.flatMap(([name, blurb, effect]) => [
  { id: `g-${slug(name)}`, name: `${name}: control`, kind: "affinity" as const, blurb, train: "Use your gift for an hour a day until it does exactly what you mean.", needs: { affinity: name, age: 4 }, power: 18, difficulty: 2, effect },
  { id: `g-${slug(name)}-super`, name: `${name}: super move`, kind: "affinity" as const, blurb: `Your own named finishing move, built from ${name}.`, train: "Design it in your notebook; then break your limits testing it.", needs: { affinity: name, techs: [`g-${slug(name)}`], tier: 5 }, power: 30, difficulty: 3, effect },
]);
const echoTechs: TechDef[] = ECHOES.map(([at, name, does]) => ({
  id: `echo-${slug(name)}`,
  name: `Echo: ${name}`,
  kind: "origin" as const,
  blurb: `A gift from a past holder of the Ember Line: ${does}.`,
  train: "Talk to the past holders in your dreams, then try their gift for real.",
  needs: { trait: `echo:${name}` },
  power: 12 + at / 10,
  difficulty: 3,
  effect: name === "Hunch" ? ("dodge" as const) : name === "Tether" ? ("stun" as const) : undefined,
}));

export const heroes: World = {
  id: "heroes",
  name: "Hero City",
  jp: "英雄都市",
  blurb: "Eight in ten people are born with a gift. Licensed heroes fight villains on the evening news. One in five has no gift at all.",
  genre: "Superpowered heroes and villains",
  energy: {
    name: "Gift",
    blurb: "The one power you're born with, showing by age four. It works like a muscle: use it, rest it, push it past its limit and it grows. Before year 150, nobody had one.",
    ease: 1.1,
    affinityName: "Gift",
    train: ["You used your gift until your body begged you to stop.", "You trained your gift at the beach, where nothing could break.", "You pushed your gift past its limit and slept for a day."],
    control: ["You used your gift at one percent, then two, then exactly ten.", "You practised your gift in a crowded room without hurting anyone.", "You studied heroes' fights frame by frame and copied their control."],
  },
  weights: { body: 0.35, spirit: 0.35, control: 0.2, mind: 0.1 },
  currency: "credits",
  tiers: ["Civilian", "Hopeful", "Hero student", "Sidekick", "Licensed hero", "Ranked hero", "Top-fifty hero", "Top-ten hero", "Number One", "Symbol of the age"],
  eras: [
    { from: 0, name: "Before Gifts", blurb: "An ordinary world. Nobody has powers.", danger: 0.25 },
    { from: 150, name: "the Strange Dawn", blurb: "A glowing baby is born, then thousands. The world panics.", danger: 0.5 },
    { from: 300, name: "the Age of Chaos", blurb: "Gift crime everywhere and no law that fits it. Vigilantes rise.", danger: 0.8 },
    { from: 500, name: "the Age of Heroes", blurb: "Heroes are licensed, ranked and paid. Villainy becomes a career.", danger: 0.55 },
    { from: 950, name: "the Present", blurb: "The Number One is getting old, and the villains know it.", danger: 0.65 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 1, lifespan: 85 },
    { id: "shaped", name: "Shaped", blurb: "People whose gift reshaped their body: scales, horns, tails.", weight: 0.18, lifespan: 85 },
  ],
  origins: [
    { id: "city", name: "City kid", blurb: "An apartment in the city, a gift on the way.", weight: 60 },
    { id: "hero", name: "Hero's child", blurb: "Your parent is a ranked hero. The pressure is enormous.", weight: 12, inherit: true, potential: 1.15, years: [500, 1000], apply: (c) => (c.l.money += 200) },
    {
      id: "heir",
      name: "Giftless heir",
      blurb: "Born without a gift. Everyone told you to give up on being a hero. If the right person sees you run toward danger, a power handed down for generations might become yours.",
      weight: 4,
      potential: 1.2,
      years: [500, 1000],
      unique: "The Ember Line: stacked power that breaks an untrained body; echoes of past holders; the hero notebook",
      apply: (c) => c.addTrait("giftless"),
    },
  ],
  paths: [
    {
      id: "academy",
      name: "Hero Academy",
      blurb: "Pass the entrance exam at fifteen. Student, licence, sidekick, hero, ranked, Number One.",
      join: [15, 18],
      years: [500, 9999],
      risk: 0.5,
      work: "Patrol the city",
      bars: ["villain"],
      ranks: [
        { name: "Hero student", tier: 3, pay: 0 },
        { name: "Provisional licence", tier: 4, pay: 10, age: 16 },
        { name: "Licensed hero", tier: 5, pay: 60, age: 18 },
        { name: "Ranked hero", tier: 6, pay: 120, renown: 30 },
        { name: "Top-ten hero", tier: 8, pay: 300, renown: 90 },
        { name: "Number One", tier: 9, pay: 600, renown: 180 },
      ],
    },
    {
      id: "vigilante",
      name: "Vigilante",
      blurb: "Fight crime without a licence. The police don't like it.",
      join: [14, 70],
      years: [300, 9999],
      risk: 0.6,
      work: "Patrol the back streets",
      ranks: [
        { name: "Masked nobody", tier: 2, pay: 0 },
        { name: "Urban legend", tier: 5, pay: 0, renown: 20 },
      ],
    },
    {
      id: "villain",
      name: "The Fracture",
      blurb: "A villain league that wants to break hero society.",
      join: [14, 80],
      years: [500, 9999],
      risk: 0.65,
      work: "Pull a job",
      ranks: [
        { name: "Thug", tier: 2, pay: 30 },
        { name: "Villain", tier: 4, pay: 70 },
        { name: "Lieutenant", tier: 6, pay: 140, renown: 20 },
        { name: "Mastermind", tier: 8, pay: 300, renown: 70 },
      ],
    },
  ],
  techs: [
    ...giftTechs,
    ...echoTechs,
    { id: "awaken", name: "Gift awakening", kind: "ultimate", blurb: "Your gift breaks through to a new level. It happens to a handful a generation.", train: "Push your gift past its limit in a fight you can't lose.", needs: { tier: 8, trait: "gifted" }, power: 45, difficulty: 5 },
    { id: "combat", name: "Hero combat class", kind: "art", blurb: "Grappling, rescue and fighting with your gift.", train: "Combat class every afternoon, against classmates with worse gifts than yours.", needs: { age: 12, body: 15 }, power: 10, difficulty: 2 },
    { id: "ember", name: "The Ember Line", kind: "origin", blurb: "A power handed from one holder to the next, stacking each time. Use more than your body can hold and your bones break.", train: "Carry it at the percentage your body can hold. Raise that percentage with Ember spread and body training.", needs: { trait: "ember" }, power: 30, difficulty: 2 },
    { id: "spread", name: "Ember spread", kind: "origin", blurb: "Spread the power evenly through your whole body, so a higher percentage doesn't break you.", train: "Picture heat spreading through a bath until it's even everywhere. Run it through every limb, every day.", needs: { trait: "ember" }, power: 8, difficulty: 2 },
    { id: "notebook", name: "Hero notebook", kind: "origin", blurb: "Years of notes on every hero's gift. In a fight you see the weak point.", train: "Watch every fight on the news and write down what you'd do.", needs: { trait: "giftless", mind: 15 }, power: 10, difficulty: 1, effect: "crit" },
  ],
  foes: [
    ["a purse-snatcher with a stretchy arm", "a gift-drunk teenager", "a robber with a rock fist", "a villain wannabe"],
    ["a villain with a dangerous gift", "a Fracture enforcer", "a rampaging giant", "a vigilante gone too far"],
    ["a Fracture lieutenant", "a villain who steals gifts", "an artificial monster"],
    ["the Fracture's mastermind", "a villain who survived the city's greatest hero", "a monster built to kill the city's greatest hero"],
  ],
  foeKind: "villain",
  body: { lethality: 0.45, dmg: 1, heal: "healer heroes", rule: "Heroes rarely die; healers fix most things. The Ember Line breaks your bones if you use more than your body can hold." },
  bodyTrain: ["You hauled scrap metal at the docks all summer.", "You ran the river path with a tyre tied to your waist.", "You did a thousand push-ups during the hero news."],
  names: {
    f: ["Nanase", "Ayaka", "Hiyori", "Riko", "Akane", "Haruka", "Chika", "Emi", "Sana", "Yuna"],
    m: ["Kenta", "Daiki", "Shoma", "Yuki", "Hayato", "Taiga", "Rento", "Kazuya", "Ryusei", "Koji"],
    family: ["Takeda", "Morioka", "Kanzaki", "Suwa", "Hoshino", "Ozawa", "Fujita", "Arai"],
  },
  events: [
    {
      id: "h-gift",
      ages: [4, 4],
      weight: 60,
      once: true,
      when: (c) => c.year >= 150,
      text: (c) => (c.l.affinity.length ? `Your gift showed itself: ${c.l.affinity[0]}. ${GIFTS.find((g) => g[0] === c.l.affinity[0])![1]}` : "Your gift never came. The doctor said you'd never have one."),
    },
    {
      id: "h-ember",
      ages: [13, 17],
      weight: 12,
      once: true,
      when: (c) => c.trait("giftless") && c.l.stats.body >= 20,
      text: () => "A building caught fire with a kid trapped inside. The heroes were still on the way. You, with no gift, went in. The Number One arrived just in time to see you come out carrying her.",
      choices: [
        {
          id: "accept",
          label: "Accept what they offer",
          run: (c) => {
            c.addTrait("ember");
            c.setFlag("safe", 3);
            c.learn("ember", 20);
            const p = c.addPerson("mentor", { age: c.int(50, 65), bond: 70, tier: 9 });
            p.note = "the city's greatest hero";
            c.log(`${p.name}, the city's greatest hero, chose you as heir to the Ember Line: a power passed down for generations, growing with each holder. Your body can hold about 3% of it.`, "power");
          },
        },
        { id: "refuse", label: "Say you'll make it on your own", run: (c) => (c.l.renown += 3) },
      ],
    },
    {
      id: "h-exam",
      ages: [15, 15],
      years: [500, 9999],
      weight: 8,
      once: true,
      when: (c) => !c.l.path && !c.trait("villain"),
      text: () => "The Hero Academy's entrance exam: a rescue trial in a collapsed shopping centre, with hazards to stop and dummies to save.",
      choices: [
        {
          id: "take",
          label: "Take it",
          run: (c) => {
            const r = c.fight(c.foe(c.pick([2, 3, 3, 4]), "robot", "a runaway demolition machine"), { lethal: 0, spar: true, title: "Entrance exam" });
            if (r.won || c.chance(0.25)) {
              c.l.path = { id: "academy", rank: 0, since: c.year };
              c.log("You got in. A letter with the Academy's seal.", "good");
            } else c.log("You didn't make it this year.", "bad");
          },
        },
        { id: "skip", label: "Skip it", run: () => {} },
      ],
    },
  ],
  hooks: {
    birth: (c) => {
      if (c.year < 150 || c.trait("giftless")) return;
      if (c.chance(0.8)) {
        c.l.affinity = [c.pick(GIFTS)[0]];
        c.addTrait("gifted");
      } else c.addTrait("giftless");
    },
    year: (c) => {
      if (!c.trait("ember")) return;
      const safe = c.flag("safe");
      for (const [at, name, does] of ECHOES)
        if (safe >= at && !c.trait(`echo:${name}`)) {
          c.addTrait(`echo:${name}`);
          c.learn(`echo-${slug(name)}`, 10);
          c.log(`A past holder's gift woke inside the Ember Line: ${name}. You can ${does}.`, "power");
        }
    },
    mult: (l) => (l.traits.includes("ember") ? 1 + ((l.flags.safe ?? 0) / 100) * 1.6 : 1),
    fight: (c, _foe, f) => {
      if (!c.trait("ember")) return;
      const safe = c.flag("safe");
      if (safe < 60 && f.foe > f.me * 1.25) {
        f.dealt *= 2;
        f.hp -= 18;
        f.rounds.push("Losing, you threw everything into one blow at 100%. You heard your bones break.");
        f.notes.push("You broke your bones using 100%.");
        c.wound(2, "arms", "fracture");
      }
    },
    actions: (c) =>
      c.trait("ember")
        ? [
            {
              id: "h-spread",
              group: "powers",
              label: `Raise your safe percentage (${Math.round(c.flag("safe"))}%)`,
              blurb: "Ember spread plus body training: how much of the Ember Line your body can hold without breaking. Your body stat caps it.",
              cost: 1,
              can: () => (c.flag("safe") >= 100 ? "100%" : c.flag("safe") >= c.l.stats.body ? `Train your body first (body ${Math.round(c.l.stats.body)})` : true),
              run: (c) => spread(c),
            },
          ]
        : [],
  },
};

function spread(c: Ctx) {
  c.practise("spread", 10);
  const before = c.flag("safe");
  const g = (2 + c.mastery("spread") / 25) * (0.7 + c.rand() * 0.6);
  c.setFlag("safe", clamp(Math.min(c.l.stats.body, before + g)));
  c.log(`You ran the Ember Line through your whole body without breaking: ${Math.round(c.flag("safe"))}% now.`, "power");
}
