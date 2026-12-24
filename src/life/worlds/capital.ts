// The Cursed Capital: malice, inborn arts, oaths and walled gardens.
import { clamp, type Ctx, type TechDef, type World } from "../core.ts";

const ARTS: [string, string, TechDef["effect"]][] = [
  ["Ink Beasts", "Paint beasts that leap off the paper and bite.", "stun"],
  ["Gravity Knot", "Tie a knot in the weight of the world around a target.", "stun"],
  ["Echo Command", "Your words carry malice: 'Stop.' 'Fall.' They do.", "stun"],
  ["Frost Bloom", "Ice flowers that grow out of whatever you touch.", "guard"],
  ["Blood Thread", "Your blood as needles, wires and whips.", "pierce"],
  ["Paper Cranes", "A flock of folded cranes, each one a blade.", "crit"],
  ["Mirror Step", "Step into any reflection and out of another.", "dodge"],
  ["Ember Moths", "Moths of slow fire that burn malice itself.", "crit"],
];
const slug = (s: string) => s.toLowerCase().replace(/ /g, "-");

const artTechs: TechDef[] = ARTS.flatMap(([name, blurb, effect]) => [
  { id: `art-${slug(name)}`, name, kind: "affinity" as const, blurb, train: "Use your art every day until it stops surprising you.", needs: { affinity: name, age: 6 }, power: 22, difficulty: 2, effect },
  { id: `art-${slug(name)}-2`, name: `${name}: extension`, kind: "affinity" as const, blurb: `${name}, pushed past what your family thought it could do.`, train: "Take your art apart in your head and rebuild it bigger.", needs: { affinity: name, techs: [`art-${slug(name)}`], tier: 5, mind: 35 }, power: 30, difficulty: 3, effect },
]);

export const capital: World = {
  id: "capital",
  name: "The Cursed Capital",
  jp: "呪いの都",
  blurb: "A modern capital where fear and hatred leak out of people and clot into curses. Exorcists with inborn arts hunt them. Some children are born so strong the world has to hold them back.",
  genre: "Curses, exorcists and inborn arts",
  energy: {
    name: "Malice",
    blurb: "Energy made from fear, grief and hate. Everyone leaks it; exorcists learn to hold it and pour it through an art they were born with.",
    ease: 1,
    affinityName: "Inborn art",
    train: ["You sat alone in a thunderstorm, holding your fear and turning it into malice.", "You visited the place you were most afraid of and stayed until dawn.", "You stoked your anger cold and kept it all night."],
    control: ["You kept a paper charm glowing steady on your palm through the night.", "You poured exactly enough malice into your fist to crack a brick, not shatter it.", "You hid your malice until a curse walked right past you."],
  },
  weights: { body: 0.3, spirit: 0.3, control: 0.3, mind: 0.1 },
  currency: "yen",
  tiers: ["Ordinary person", "Curse-sighted", "Novice exorcist", "Exorcist", "Senior exorcist", "Master exorcist", "Elite master", "Clan head-class", "Strongest of the age", "Unrivalled"],
  eras: [
    { from: 0, name: "the Golden Age of Exorcism", blurb: "Court exorcists in silk robes, and curses as big as castles. The strongest who ever lived walked this age.", danger: 0.85 },
    { from: 300, name: "the Clan Age", blurb: "Old clans hoard arts and marry for them.", danger: 0.55 },
    { from: 700, name: "the Quiet Centuries", blurb: "Fewer curses, fewer exorcists. The clans grow old and political.", danger: 0.45 },
    { from: 950, name: "the Present", blurb: "Curses are surging again, and something very old is stirring.", danger: 0.7 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 1, lifespan: 80 },
    { id: "cursed", name: "Curse-blooded", blurb: "A family whose blood carries an old curse, and resists new ones.", weight: 0.12, lifespan: 76 },
  ],
  origins: [
    { id: "ordinary", name: "Ordinary family", blurb: "Nobody in your family can see curses. You can.", weight: 60 },
    { id: "clan", name: "Old clan", blurb: "Your family's art is passed down. So are its grudges.", weight: 20, inherit: true, potential: 1.1, apply: (c) => (c.l.money += 200) },
    {
      id: "glass",
      name: "Glass Eyes",
      blurb: "Born once in a few hundred years: eyes that see every thread of malice. You never waste a drop. The world holds you back until you're grown.",
      weight: 1,
      potential: 1.6,
      prodigy: 2,
      unique: "The Unreached",
      apply: (c) => (c.addTrait("glass-eyes"), c.add("control", 15)),
    },
    {
      id: "stone",
      name: "Stone-born body",
      blurb: "Born with no malice at all. In exchange, a body far beyond human: you can't see curses without special glasses, and you can break them with your hands.",
      weight: 3,
      potential: 1.15,
      unique: "A body beyond human; bound tools",
      apply: (c) => (c.setFlag("noEnergy", 1), c.setFlag("bodyGain", 2), c.add("body", 10)),
    },
  ],
  paths: [
    {
      id: "academy",
      name: "Exorcists' Academy",
      blurb: "A school in the mountains that trains exorcists and sends them out.",
      join: [12, 30],
      years: [300, 9999],
      risk: 0.6,
      work: "Exorcise a curse",
      bars: ["rogue"],
      ranks: [
        { name: "Student", tier: 2, pay: 5 },
        { name: "Exorcist", tier: 3, pay: 25 },
        { name: "Senior exorcist", tier: 5, pay: 50 },
        { name: "Master exorcist", tier: 6, pay: 100, renown: 25 },
        { name: "Unrivalled", tier: 9, pay: 300, renown: 100 },
      ],
    },
    {
      id: "court",
      name: "Court exorcists",
      blurb: "The emperor's exorcists, in the golden age.",
      join: [10, 40],
      years: [0, 299],
      risk: 0.7,
      work: "Answer the court's summons",
      ranks: [
        { name: "Apprentice", tier: 2, pay: 10 },
        { name: "Court exorcist", tier: 4, pay: 40 },
        { name: "Grand exorcist", tier: 7, pay: 150, renown: 40 },
      ],
    },
    {
      id: "rogue",
      name: "Curse-user",
      blurb: "Exorcists who sell their arts to whoever pays, and sometimes to curses.",
      join: [14, 70],
      risk: 0.65,
      work: "Take a dirty job",
      ranks: [
        { name: "Hired art", tier: 3, pay: 40 },
        { name: "Wanted curse-user", tier: 6, pay: 120, renown: 20 },
      ],
    },
  ],
  techs: [
    ...artTechs,
    { id: "flow", name: "Malice flow", kind: "base", blurb: "Keep malice moving through your body without leaking.", train: "Keep a paper charm glowing on your palm; it goes dark the moment your flow stops.", needs: { age: 6 }, power: 6, difficulty: 1 },
    { id: "reinforce", name: "Reinforcement", kind: "base", blurb: "Pour malice into your fists and feet.", train: "Break bricks with exactly enough malice, never more.", needs: { techs: ["flow"] }, power: 12, difficulty: 2 },
    { id: "spark", name: "Spark strike", kind: "advanced", blurb: "Malice that lands within a sliver of an instant of your fist hits like lightning. Nobody can do it on purpose; some do it more.", train: "Punch ten thousand times, trying to land inside the instant.", needs: { techs: ["reinforce"], control: 35 }, power: 16, difficulty: 3, effect: "crit" },
    { id: "veil", name: "Veil craft", kind: "art", blurb: "Drop a black veil over a place so ordinary people can't see.", train: "Chant the veil over your school's gym every night.", needs: { mind: 25, control: 25 }, power: 6, difficulty: 2, effect: "guard" },
    { id: "turned", name: "Turned malice", kind: "advanced", blurb: "Run malice backwards through itself: it heals instead of harms. Wounds close, limbs regrow.", train: "Nearly die, and in that moment understand malice from the other side; or have the academy doctor show you.", needs: { control: 50, mind: 35, tier: 5 }, power: 12, difficulty: 5, effect: "heal" },
    { id: "reversed", name: "Art run backwards", kind: "advanced", blurb: "Pour Turned malice through the art you were born with: it does the opposite of what it was born to do, and hits far harder.", train: "Turn your malice backwards, then push it through your art without letting it turn again.", needs: { techs: ["turned"], control: 65, mind: 45, tier: 6 }, power: 30, difficulty: 4, effect: "pierce" },
    { id: "garden", name: "Walled Garden", kind: "ultimate", blurb: "Raise your own world around your enemy, built from your art. Inside it, your art cannot miss.", train: "Picture your inner world until you could draw every stone of it; then build it in the air.", needs: { tier: 7, control: 65, mind: 45 }, power: 45, difficulty: 5, effect: "domain", invented: 40 },
    { id: "circle", name: "Bare circle", kind: "art", blurb: "A small circle of empty space where nobody's art reaches you. The weak's answer to a garden.", train: "Draw the circle with your foot and hold it while your teacher attacks.", needs: { control: 40 }, power: 10, difficulty: 3, effect: "guard", invented: 420 },
    { id: "unreached", name: "The Unreached", kind: "origin", blurb: "Space folds between you and anything coming: blows slow to nothing an inch from your skin.", train: "Calculate the space around you with your glass eyes, every waking second.", needs: { trait: "glass-eyes", control: 50, tier: 5 }, power: 70, difficulty: 5, effect: "dodge" },
    { id: "tools", name: "Bound tools", kind: "art", blurb: "Weapons that hold malice: they hurt curses in any hands.", train: "Train with a cursed spear until it stops trying to cut you.", needs: { body: 25 }, power: 14, difficulty: 2, effect: "pierce" },
  ],
  foes: [
    ["a small curse in a school toilet", "a curse in an abandoned hospital", "a flock of crow-faced curses", "a curse-sighted thug"],
    ["a curse born from a haunted tunnel", "a rogue exorcist", "a curse that mimics voices"],
    ["a curse with its own art", "a curse-user with a walled garden", "a curse born from fear of the sea"],
    ["a disaster curse", "the curse that's been waiting a thousand years", "the strongest curse-user alive"],
  ],
  foeKind: "curse",
  body: { lethality: 0.7, dmg: 1.1, heal: "the academy doctor", rule: "Lost limbs stay lost unless you learn Turned malice." },
  bodyTrain: ["You ran the academy's stairs a hundred times.", "You sparred with your senior until your knuckles split.", "You carried a cursed spear everywhere for a month."],
  names: {
    f: ["Mikoto", "Yuzuha", "Kasumi", "Rina", "Sakura", "Tamaki", "Fumi", "Asuka", "Noriko", "Ume"],
    m: ["Itaru", "Kyoya", "Shun", "Haruki", "Tsukasa", "Gaku", "Kazuki", "Ryo", "Seto", "Atsushi"],
    family: ["Kurahashi", "Tsuchimikado", "Saionji", "Kujo", "Ashiya", "Momochi", "Kagura", "Hiiragi"],
  },
  events: [
    {
      id: "c-art",
      ages: [6, 6],
      weight: 50,
      once: true,
      when: (c) => !c.l.flags.noEnergy,
      text: (c) => (c.l.affinity.length ? `Your inborn art showed itself: ${c.l.affinity[0]}. ${ARTS.find((a) => a[0] === c.l.affinity[0])![1]}` : "No inborn art showed itself. You'll have to fight with malice, tools and your body."),
    },
    {
      id: "c-box",
      ages: [12, 40],
      weight: 0.8,
      once: true,
      when: (c) => !c.trait("host"),
      text: () => "In a ruined shrine you found a box sealed with a hundred paper charms. Something inside is whispering your name.",
      choices: [
        { id: "open", label: "Open it", run: (c) => { c.addTrait("host"); c.add("spirit", 20); c.log("Something very old slid into your shadow. You can borrow its strength. It is waiting for you to slip.", "power"); } },
        { id: "leave", label: "Leave it sealed", run: (c) => c.skill("stillness", 3) },
      ],
    },
    {
      id: "c-takeover",
      ages: [12, 120],
      weight: 2,
      when: (c) => c.trait("host") && c.l.stats.mood < 40,
      text: () => "For one night the thing in your shadow took your body. You woke up in a ruined street, not knowing what you'd done.",
      run: (c) => {
        c.l.renown = Math.max(0, c.l.renown - 10);
        c.l.stats.mood = clamp(c.l.stats.mood - 15);
      },
    },
    {
      id: "c-oath",
      ages: [12, 120],
      weight: 0,
      text: () => "",
      choices: [
        { id: "reveal", label: "Always tell foes how my art works", run: (c) => oath(c, "reveal", "You'll explain your art before every fight. The honesty sharpens it.") },
        { id: "life", label: "Give up ten years of life", run: (c) => (oath(c, "life", "Ten years, gone. Power, now."), c.setFlag("lifespan", c.flag("lifespan") - 10)) },
        { id: "never", label: "Never strike first", run: (c) => oath(c, "never", "You'll always wait for the first blow. Your counters will hurt.") },
        { id: "none", label: "Swear nothing", run: () => {} },
      ],
    },
  ],
  hooks: {
    birth: (c) => {
      if (!c.l.flags.noEnergy && (c.l.origin !== "ordinary" || c.chance(0.7))) c.l.affinity = [c.pick(ARTS)[0]];
    },
    year: (c) => {
      if (c.trait("lost-limb") && c.mastery("turned") >= 60) {
        c.dropTrait("lost-limb");
        c.add("body", 12);
        c.log("With Turned malice you grew your lost limb back.", "power");
      }
    },
    fight: (c, _foe, f) => {
      if (c.flag("oath:never")) f.dealt *= 1.15;
    },
    afterFight: (c, foe, r) => {
      const l = c.l;
      if (l.alive && !r.won && l.stats.health < 10 && !c.trait("lost-limb") && c.chance(0.3)) {
        c.addTrait("lost-limb");
        c.add("body", -12);
        c.log(`${foe.name.charAt(0).toUpperCase() + foe.name.slice(1)} took your arm.`, "bad");
        r.notes.push("You lost an arm.");
      }
      if (l.alive && !c.has("turned") && l.stats.health < 15 && c.tier() >= 5 && l.stats.control >= 45 && c.chance(0.3 + (l.soulAff ?? 0) / 400)) {
        c.learn("turned", 20);
        c.log("At the edge of death you understood malice backwards. Your wounds began to close.", "power");
      }
    },
    mult: (l) => {
      const oaths = ["reveal", "life", "never"].filter((k) => l.flags[`oath:${k}`]).length;
      return (1 + oaths * 0.1) * (l.traits.includes("host") ? 1.25 : 1) * (l.traits.includes("lost-limb") ? 0.85 : 1);
    },
    actions: (c) => [
      {
        id: "c-swear",
        group: "powers",
        label: "Swear an oath",
        blurb: "Bind yourself with a rule. Keep it and your malice grows stronger.",
        cost: 0,
        can: () => (c.l.age < 12 ? "From age 12" : ["reveal", "life", "never"].every((k) => c.flag(`oath:${k}`)) ? "You've sworn them all" : true),
        run: (c) =>
          c.ask("c-oath", "Which oath will you swear?", [
            ...[
              ["reveal", "Always tell foes how my art works"],
              ["life", "Give up ten years of life"],
              ["never", "Never strike first"],
            ]
              .filter(([k]) => !c.flag(`oath:${k}`))
              .map(([id, label]) => ({ id, label })),
            { id: "none", label: "Swear nothing" },
          ]),
      },
    ],
  },
};

function oath(c: Ctx, k: string, text: string) {
  c.setFlag(`oath:${k}`, 1);
  c.log(text, "power");
}
