// Grey City: hidden hunger, predator organs, masks and the Bureau that hunts them.
import { clamp, type World } from "../core.ts";

const ORGANS = ["Wing", "Shell", "Coil", "Spine"];
const hungry = (c: { l: { origin: string } }) => c.l.origin === "hungerborn" || c.l.origin === "half";
/** The age a hunger-born child starts feeding themself. */
export const GROWN_FEEDER = 13;

export const grey: World = {
  id: "grey",
  name: "Grey City",
  jp: "灰色の街",
  blurb: "A rainy modern city where some people are born with a hunger humans can't see, and a weapon of living red growing from their backs. The Bureau hunts them; they hide behind masks.",
  genre: "Hidden hunger, masks and investigators",
  energy: {
    name: "Bloodbloom",
    blurb: "Hunger cells that grow into a predator organ: wings of shards, a shell, coiling tendrils or a spine-tail. It heals you fast when you're fed and fails when you're starving. Humans have none; their weapons are forged from it.",
    ease: 1,
    affinityName: "Organ",
    train: ["You let your organ out in an empty warehouse and pushed it until it ached.", "You fasted, then fed, to feel your cells grow.", "You held your organ half-formed for hours."],
    control: ["You practised pulling your organ in and out a hundred times a night.", "You trained on the rooftops until your organ moved like a limb.", "You learned to grow it thinner, harder, faster."],
  },
  weights: { body: 0.35, spirit: 0.3, control: 0.25, mind: 0.1 },
  currency: "yen",
  tiers: ["Nobody", "Street-level", "Grade 5 threat", "Grade 4 threat", "Grade 3 threat", "Grade 2 threat", "Grade 1 threat", "Named threat", "Ward-breaker", "Legend of the Grey City"],
  eras: [
    { from: 0, name: "the Underground Age", blurb: "The hungry rule the dark under the old city. Humans tell stories about them.", danger: 0.6 },
    { from: 500, name: "the Bureau's Founding", blurb: "A secret Bureau forms to hunt the hungry, with weapons forged from their organs.", danger: 0.55 },
    { from: 800, name: "the Masked Wars", blurb: "Masked groups and Bureau squads fight across the wards every night.", danger: 0.8 },
    { from: 950, name: "the Present", blurb: "The Bureau is winning, and the underground is getting desperate.", danger: 0.65 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 1, lifespan: 78 },
    { id: "hungry", name: "Hungry one", blurb: "Stronger, faster, slower to age, and always hungry.", weight: 0, lifespan: 150 },
  ],
  origins: [
    { id: "human", name: "Human", blurb: "An ordinary human in a city where monsters wear people's faces.", weight: 65, unique: "Join the Bureau; forge relic weapons" },
    {
      id: "hungerborn",
      name: "Hunger-born",
      blurb: "You were born hungry. Human food tastes like ash. You must hide what you are.",
      weight: 28,
      inherit: true,
      potential: 1.05,
      race: "hungry",
      unique: "Predator organ; regeneration when fed; a mask",
      apply: (c) => (c.setFlag("hunger", 30), c.setFlag("exposure", 0)),
    },
    {
      id: "half",
      name: "Half-born",
      blurb: "Born to a hungry mother and a human father: you can eat both, and your organ is unstable and strong.",
      weight: 4,
      potential: 1.3,
      prodigy: 1,
      race: "human+hungry",
      unique: "Both foods; the Mantle comes easier",
      apply: (c) => c.setFlag("hunger", 15),
    },
  ],
  paths: [
    {
      id: "bureau",
      name: "The Bureau",
      blurb: "The academy, then investigator ranks. You fight with weapons forged from the organs of the hungry you defeat.",
      join: [14, 40],
      years: [500, 9999],
      risk: 0.6,
      work: "Investigate a case",
      bars: ["hungerborn", "half"],
      ranks: [
        { name: "Academy cadet", tier: 1, pay: 5 },
        { name: "Investigator, 2nd class", tier: 3, pay: 30 },
        { name: "Investigator, 1st class", tier: 4, pay: 50 },
        { name: "Senior investigator", tier: 6, pay: 90, renown: 25 },
        { name: "Special investigator", tier: 8, pay: 160, renown: 70 },
      ],
    },
    {
      id: "masks",
      name: "A masked group",
      blurb: "Hungry people who look after each other, or hunt together.",
      join: [12, 70],
      risk: 0.55,
      work: "Run with your group",
      needs: { origin: ["hungerborn", "half"] },
      ranks: [
        { name: "New face", tier: 2, pay: 5 },
        { name: "Member", tier: 4, pay: 15 },
        { name: "Lieutenant", tier: 6, pay: 40, renown: 20 },
        { name: "Leader", tier: 8, pay: 80, renown: 60 },
      ],
    },
  ],
  techs: [
    { id: "organ", name: "Release the organ", kind: "base", blurb: "Let your organ out without losing control.", train: "In an empty warehouse, let it out and call it back. Again.", needs: { origin: ["hungerborn", "half"], age: 10 }, power: 14, difficulty: 2 },
    { id: "wing-shards", name: "Shard storm", kind: "affinity", blurb: "Wing organs fire volleys of red crystal. Fast, but you tire.", train: "Fire shards into a wall until you can write your name.", needs: { affinity: "Wing", techs: ["organ"] }, power: 18, difficulty: 2, effect: "dodge" },
    { id: "shell-guard", name: "Shell bulwark", kind: "affinity", blurb: "Shell organs wrap your arm in armour that becomes a drill or a shield.", train: "Take hits on the shell until nothing dents it.", needs: { affinity: "Shell", techs: ["organ"] }, power: 16, difficulty: 2, effect: "guard" },
    { id: "coil-lash", name: "Coil lash", kind: "affinity", blurb: "Coil organs: thick regenerating tendrils. Strong, and they come back when cut.", train: "Lash a car until it folds.", needs: { affinity: "Coil", techs: ["organ"] }, power: 20, difficulty: 3, effect: "heal" },
    { id: "spine-tail", name: "Spine tail", kind: "affinity", blurb: "Spine organs: one tail, balanced and hard to read.", train: "Duel with your tail alone, hands behind your back.", needs: { affinity: "Spine", techs: ["organ"] }, power: 17, difficulty: 2, effect: "crit" },
    { id: "mantle", name: "The Mantle", kind: "ultimate", blurb: "Feed on your own kind long enough and your organ grows over you as armour. Power, and a voice that isn't yours.", train: "Only through feeding on other hungry ones. Every time costs a little of your mind.", needs: { techs: ["organ"], trait: "mantle" }, power: 50, difficulty: 4 },
    { id: "relic-arm", name: "Relic weapon", kind: "origin", blurb: "A weapon forged from a defeated organ: it remembers what it was.", train: "Drill with it until it moves like the organ it was.", needs: { trait: "relic-arm" }, power: 24, difficulty: 2 },
    { id: "armour", name: "Bureau exo-frame", kind: "origin", blurb: "A suit built from many organs. Senior investigators only.", train: "Wear it in drills until it stops fighting you.", needs: { origin: ["human"], tier: 6, trait: "relic-arm" }, power: 26, difficulty: 3, effect: "guard" },
    { id: "kata", name: "Investigator kata", kind: "art", blurb: "Bureau close-quarters drills: how a human survives a monster.", train: "The academy's drills, every morning, for years.", needs: { origin: ["human"], body: 20 }, power: 12, difficulty: 2 },
    { id: "parkour", name: "Rooftop running", kind: "art", blurb: "Cross the city without touching the street.", train: "Run the rooftops at night until you can do it in the rain.", needs: { body: 25 }, power: 8, difficulty: 2, effect: "dodge" },
    { id: "kick", name: "Heel drop", kind: "art", blurb: "A kick that has dropped grown men and hungry ones.", train: "A thousand kicks into a heavy bag.", needs: { body: 20 }, power: 9, difficulty: 1 },
  ],
  foes: [
    ["a street thug", "a starving hungry one", "a knife-wielding mugger", "a rookie investigator"],
    ["a masked hunter", "a Bureau squad", "a glutton of the underground", "a veteran investigator"],
    ["a masked group's leader", "a special investigator", "a mantled hungry one"],
    ["the Bureau's undefeated chief", "an ancient hungry legend", "the masked sovereign of the underground"],
  ],
  foeKind: "hungry",
  body: { lethality: 0.7, dmg: 1.1, heal: "a back-alley doctor", rule: "The hungry heal mid-fight when fed and fail when starving. Humans are fragile and rely on forged weapons." },
  bodyTrain: ["You boxed in a gym under the overpass.", "You ran the river path in the rain.", "You did pull-ups on a fire escape until your hands bled."],
  names: {
    f: ["Aoi", "Misaki", "Yui", "Haruka", "Rena", "Kanon", "Sena", "Mio", "Shiori", "Natsuki"],
    m: ["Ryota", "Yuto", "Kouki", "Sota", "Takumi", "Haruto", "Itsuki", "Kyosuke", "Masaki", "Kaname"],
    family: ["Mizushima", "Kageyama", "Hirose", "Saeki", "Kuramoto", "Tachibana", "Enoki", "Higure"],
  },
  events: [
    {
      id: "g-cafe",
      ages: [10, 40],
      weight: 3,
      once: true,
      when: (c) => hungry(c),
      text: () => "The old woman who runs a night-market noodle stall knew what you were at a glance. She slid a parcel across the counter: food, gathered without hurting anyone. 'Help out here,' she said.",
      run: (c) => {
        c.addTrait("stall");
        const p = c.addPerson("mentor", { age: c.int(55, 70), bond: 55, tier: 7, gender: "f" });
        p.note = "the stall owner";
        c.log(`${p.name} runs the stall. You eat there now, and learn.`, "good");
      },
    },
    {
      id: "g-accident",
      ages: [14, 30],
      weight: 1,
      once: true,
      when: (c) => c.l.origin === "human",
      text: () => "After an accident at the lab where you worked nights, your blood changed. Human food began to taste like ash.",
      choices: [
        { id: "accept", label: "Live with what you've become", run: (c) => { c.l.origin = "half"; c.setFlag("hunger", 40); c.l.path = c.l.path?.id === "bureau" ? null : c.l.path; c.add("spirit", 20); c.log("Food tastes like ash. You're half-born now.", "power"); } },
      ],
    },
    {
      id: "g-raid",
      ages: [14, 70],
      years: [500, 9999],
      weight: 3,
      when: (c) => hungry(c) && c.flag("exposure") > 50,
      text: () => "The Bureau found out who you are. A squad kicked in your door at dawn.",
      run: (c) => {
        c.fight(c.foe(Math.min(10, c.tier() + 1), "investigator", "a Bureau squad"), { lethal: 0.6, title: "Raid: a Bureau squad" });
        c.setFlag("exposure", 30);
      },
    },
  ],
  hooks: {
    birth: (c) => {
      if (hungry(c)) c.l.affinity = [c.pick(ORGANS)];
      if (c.l.origin === "human") c.setFlag("noEnergy", 1);
    },
    year: (c) => {
      const l = c.l;
      if (l.origin === "half" && l.flags.noEnergy) delete l.flags.noEnergy;
      if (l.origin === "half" && !l.affinity.length) l.affinity = [c.pick(ORGANS)];
      if (!hungry(c)) return;
      // A child can't buy from the stall or fight for it: until 13 the family feeds you (since 0.35.2; before,
      // the hunger climbed with nothing a small child could do, and could starve one).
      const kin = l.people.some((p) => p.alive && (p.role === "mother" || p.role === "father"));
      const young = l.age < GROWN_FEEDER ? (kin ? 20 : 16) : 0;
      if (l.age === GROWN_FEEDER) c.log("You're old enough to find your own food now: the stall, for 30 yen, or worse.");
      const fed = (c.trait("stall") ? 25 : 0) + young;
      l.flags.hunger = clamp((l.flags.hunger ?? 30) + (l.origin === "half" ? 10 : 18) - fed);
      if ((l.flags.hunger ?? 0) >= 80) {
        c.log(c.pick(["The hunger is unbearable. You can smell everyone.", "The hunger again: every heartbeat in the room is loud.", "You haven't fed, and the hunger has started talking.", "The hunger keeps you up at night, counting the people next door."]), "bad");
        l.stats.mood = clamp(l.stats.mood - 10);
        l.flags.exposure = clamp((l.flags.exposure ?? 0) + 15);
      }
      if ((l.flags.hunger ?? 0) >= 100) {
        l.stats.health = clamp(l.stats.health - 30);
        if (l.stats.health <= 0) c.die("starvation.");
      }
    },
    fight: (c, foe, f) => {
      if (hungry(c)) {
        const h = c.flag("hunger");
        f.regen += h < 50 ? 8 : h < 80 ? 4 : 0;
        if (h >= 80) {
          f.me *= 0.8;
          f.rounds.push("You're starving: your organ flickered and your wounds wouldn't close.");
        }
      }
      if (foe.kind === "hungry" || foe.name.includes("hungry")) f.foeRegen += 5;
      if (c.l.origin === "human" && !c.trait("relic-arm") && (foe.kind === "hungry")) {
        f.dealt *= 0.6;
        f.rounds.push("Ordinary blades barely scratch them.");
      }
    },
    afterFight: (c, foe, r) => {
      if (!c.l.alive || !r.won || r.fled) return;
      const theirs = foe.kind === "hungry";
      if (c.l.origin === "human" && theirs && !c.trait("relic-arm") && c.l.path?.id === "bureau") {
        c.addTrait("relic-arm");
        c.log("The Bureau's labs forged a weapon from the organ of the one you beat. It's yours.", "power");
      }
      if (hungry(c) && theirs) {
        c.ask("g-feed", `${foe.name.charAt(0).toUpperCase() + foe.name.slice(1)} lies beaten. Your hunger says: feed.`, [
          { id: "feed", label: "Feed on them" },
          { id: "leave", label: "Walk away" },
        ]);
      }
      if (hungry(c)) c.setFlag("exposure", clamp(c.flag("exposure") + 8));
    },
    mult: (l) => ((l.techs.find((t) => t.id === "mantle")?.mastery ?? 0) > 30 ? 1.2 : 1),
    actions: (c) =>
      hungry(c)
        ? [
            {
              id: "g-buy",
              group: "train",
              label: "Get food from the stall",
              blurb: "Parcels gathered without hurting anyone. 30 yen.",
              cost: 0,
              can: () => (c.l.money < 30 ? "Needs 30 yen" : c.flag("hunger") < 10 ? "You're not hungry" : true),
              run: (c) => {
                c.l.money -= 30;
                c.setFlag("hunger", clamp(c.flag("hunger") - 35));
                c.log("You ate. The hunger quieted.", "good");
              },
            },
            {
              id: "g-hide",
              group: "train",
              label: "Lie low",
              blurb: "Wear the mask less, live a normal life for a while.",
              cost: 1,
              run: (c) => {
                c.setFlag("exposure", clamp(c.flag("exposure") - 25));
                c.log("You went to classes, drank coffee, kept your head down.");
              },
            },
          ]
        : [],
  },
};

grey.events.push({
  id: "g-feed",
  ages: [0, 999],
  weight: 0,
  text: () => "",
  choices: [
    {
      id: "feed",
      label: "Feed on them",
      run: (c) => {
        c.setFlag("hunger", 0);
        c.setFlag("fed-kin", c.flag("fed-kin") + 1);
        c.gain("spirit", 4);
        if (c.flag("fed-kin") >= (c.l.origin === "half" ? 3 : 5) && !c.trait("mantle")) {
          c.addTrait("mantle");
          c.log("Your organ began to grow over your skin like armour. The Mantle.", "power");
        }
      },
    },
    { id: "leave", label: "Walk away", run: (c) => c.skill("stillness", 2) },
  ],
});
