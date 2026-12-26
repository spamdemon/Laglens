// The Lantern Era: demon hunters, breath styles and steel forged to drink the dawn.
import { clamp, type Ctx, type TechDef, type World } from "../core.ts";

const STYLES: Record<string, string[]> = {
  Willow: ["Bending Branch", "Rain Through Leaves", "Weeping Arc", "Root Snare", "Willow in the Storm"],
  Kiln: ["Banked Coals", "Rising Heat", "Bellows Strike", "White Glaze", "Thousand-Pot Firing"],
  Heron: ["Still Water Step", "Spear Beak", "Wing Shadow", "Reed Leap", "Heron's Dive"],
  Bell: ["First Toll", "Echo Cut", "Ringing Ward", "Temple Peal", "Bell at Midnight"],
  Moth: ["Dust Wing", "Silk Needle", "Lamp Dance", "Bitter Scale", "Moth to the Flame"],
  Bramble: ["Thorn Lash", "Hedge Wall", "Briar Coil", "Rose Thorns", "Bramble Crown"],
  Dawn: ["First Light", "Morning Mist Cut", "Sun Through Pines", "Noon Halo", "The Thirteenth Hour"],
};
const ROMAN = ["I", "II", "III", "IV", "V"];
const EFFECTS: Record<string, TechDef["effect"]> = { Willow: "guard", Kiln: "crit", Heron: "dodge", Bell: "stun", Moth: "pierce", Bramble: "stun", Dawn: "pierce" };

const forms: TechDef[] = Object.entries(STYLES).flatMap(([style, names]) =>
  names.map((n, i) => ({
    id: `${style.toLowerCase()}-${i + 1}`,
    name: `${style} Breath, Form ${ROMAN[i]}: ${n}`,
    kind: style === "Dawn" ? ("origin" as const) : ("affinity" as const),
    blurb: i === 4 ? `The last form of ${style} Breath.` : `Form ${ROMAN[i]} of ${style} Breath.`,
    train:
      i === 0
        ? `Learn the ${style} rhythm of breathing from your teacher, then swing in time with it ten thousand times.`
        : `Breathe ${style} until your blood runs hot, then cut through ${["a boulder", "a waterfall", "falling leaves without touching the branch", "a log thrown at you", "your teacher's guard"][i]}.`,
    needs: {
      affinity: style,
      ...(i > 0 ? { techs: [`${style.toLowerCase()}-${i}`] } : {}),
      ...(i >= 3 ? { tier: 3 + i } : {}),
      ...(style === "Dawn" ? { trait: "dawn-dance" } : {}),
    },
    power: [10, 14, 18, 24, 34][i] + (style === "Dawn" ? 8 : 0),
    difficulty: Math.min(5, 2 + Math.floor(i / 2)),
    effect: EFFECTS[style],
  })),
);

const BLOOD_ARTS = ["Thread", "Drum", "Ice", "Blood", "Shadow"];

export const lantern: World = {
  id: "lantern",
  name: "The Lantern Era",
  jp: "提灯の時代",
  blurb: "An old country of gas lamps and paper lanterns. Demons that eat people hide in the night; a secret order of hunters with blades forged from dawn-steel goes out to meet them.",
  genre: "Demon hunters and breath styles",
  energy: {
    name: "Breath",
    blurb: "Breathing so deep and exact it floods your blood with heat and air. Each style has its own rhythm, taught teacher to student. Humans have nothing else against demons.",
    ease: 0.9,
    affinityName: "Breath style",
    train: ["You ran up the mountain at night breathing your style, again and again.", "You held your breath through a whole run up the hill, then a longer one.", "You practised breathing under water until your lungs were iron."],
    control: ["You kept your breath steady through a whole night of drills.", "You breathed your style while sleeping, or tried to.", "You matched your breath to every swing of your blade."],
  },
  weights: { body: 0.45, spirit: 0.25, control: 0.25, mind: 0.05 },
  currency: "sen",
  tiers: ["Villager", "Trainee", "Paper lantern", "Iron lantern", "Silver lantern", "Gold lantern", "Veteran hunter", "Great Lantern", "Strongest of the Order", "Legend who outshone the dawn"],
  eras: [
    { from: 0, name: "Before the Lanterns", blurb: "Demons hunt freely. A few swordsmen learn to breathe against them.", danger: 0.85 },
    { from: 400, name: "the Founding of the Order", blurb: "A noble family gathers hunters into the Lantern Order and forges the first dawn-steel.", danger: 0.6 },
    { from: 700, name: "the Long Night", blurb: "The Demon King's strongest servants, the Bells, cut the Order to pieces.", danger: 0.85 },
    { from: 950, name: "the Present", blurb: "Gas lamps in the cities, and the Demon King's last hundred years.", danger: 0.65 },
  ],
  races: [
    { id: "human", name: "Human", blurb: "", weight: 1, lifespan: 66 },
    { id: "fox", name: "Fox folk", blurb: "Fox spirits who walk as people. One tail at birth; more with every long life.", weight: 0.06, lifespan: 500, mature: 20 },
  ],
  origins: [
    { id: "village", name: "Mountain village", blurb: "Charcoal burners, farmers, woodcutters.", weight: 60 },
    { id: "hunter", name: "Hunter's child", blurb: "Your parent wears a dawn-steel blade.", weight: 15, inherit: true, apply: (c) => c.add("body", 3) },
    { id: "orphan", name: "Orphan", blurb: "Demons took your family. The Order found you.", weight: 15, apply: (c) => { for (const p of c.l.people) if (p.role === "mother" || p.role === "father") p.alive = false; c.l.stats.mood = clamp(c.l.stats.mood - 15); } },
    { id: "dawn", name: "Undying-forge family", blurb: "Your family's forge fire hasn't gone out in five hundred years, and there's a breathing song that goes with tending it.", weight: 2, potential: 1.25, inherit: true, unique: "Dawn Breath: a style older than the Order", apply: (c) => c.addTrait("dawn-dance") },
  ],
  paths: [
    {
      id: "order",
      name: "The Lantern Order",
      blurb: "Pass the Night Trial and you get a dawn-steel blade and a lantern rank.",
      join: [11, 40],
      years: [400, 9999],
      risk: 0.75,
      work: "Hunt a demon",
      bars: ["demon"],
      needs: { trait: "trial" },
      ranks: [
        { name: "Paper lantern", tier: 2, pay: 15 },
        { name: "Iron lantern", tier: 4, pay: 30 },
        { name: "Silver lantern", tier: 5, pay: 45 },
        { name: "Gold lantern", tier: 6, pay: 70, renown: 20 },
        { name: "Great Lantern", tier: 8, pay: 160, renown: 60 },
      ],
    },
    {
      id: "bells",
      name: "The Bells",
      blurb: "The Demon King's ranked servants.",
      join: [0, 2000],
      risk: 0.6,
      work: "Hunt in the night",
      needs: { trait: "demon" },
      ranks: [
        { name: "Unranked demon", tier: 3, pay: 0 },
        { name: "Lesser Bell", tier: 6, pay: 0, renown: 15 },
        { name: "Greater Bell", tier: 8, pay: 0, renown: 50 },
        { name: "First Bell", tier: 9, pay: 0, renown: 100 },
      ],
    },
  ],
  techs: [
    ...forms,
    { id: "constant", name: "Constant Breath", kind: "advanced", blurb: "Breathe your style every moment, awake and asleep. Your body never leaves battle-readiness.", train: "Breathe your style for a full day without stopping. Then a month. Then forever.", needs: { tier: 4, skill: ["breath", 40] }, power: 20, difficulty: 4 },
    { id: "clear", name: "Clear Sight", kind: "ultimate", blurb: "See through skin: muscles, blood, the intent to move. Your own body becomes light.", train: "Forget your strength. Breathe so calmly that you stop seeing a body, and see what moves it.", needs: { tier: 8, skill: ["stillness", 60] }, power: 45, difficulty: 5, effect: "dodge" },
    { id: "blood-art", name: "Blood art", kind: "origin", blurb: "A demon's own power: threads, drums, ice or shadow from your blood.", train: "Eat, rest, and push your blood into shapes.", needs: { trait: "demon" }, power: 30, difficulty: 2 },
    { id: "regen", name: "Demon regeneration", kind: "origin", blurb: "Limbs grow back in seconds.", train: "Get hurt. It comes back.", needs: { trait: "demon" }, power: 10, difficulty: 1, effect: "heal" },
  ],
  foes: [
    ["a starving demon", "a newly turned demon", "a demon in a mountain shrine", "a highway robber"],
    ["a demon with a blood art", "a demon that wears faces", "a demon living in a theatre"],
    ["a Lesser Bell", "a demon with three faces", "a demon that has eaten a hundred people"],
    ["a Greater Bell", "the First Bell", "the Demon King's shadow"],
  ],
  foeKind: "demon",
  body: { lethality: 0.85, dmg: 1.3, heal: "the Order's hospital", rule: "Humans break: a few big hits kill. Demons grow back unless their neck is cut with dawn-steel, or the sun finds them." },
  bodyTrain: ["You carried a boulder up the mountain path.", "You swung a sword until your hands bled, then bandaged them and kept swinging.", "You ran down the mountain dodging traps your teacher set."],
  names: {
    f: ["Sumi", "Haruno", "Kiku", "Oyuki", "Tsuru", "Nobu", "Shino", "Asa", "Yae", "Komako"],
    m: ["Kiyoshi", "Sakichi", "Genzo", "Tetsu", "Mansaku", "Heihachi", "Yoshiro", "Kanta", "Shozo", "Ichiro"],
    family: ["Hanabusa", "Kumagai", "Toride", "Akiyama", "Shiranui", "Kaneda", "Morikawa", "Yuge"],
  },
  events: [
    {
      id: "l-teacher",
      ages: [8, 18],
      years: [0, 9999],
      weight: 6,
      once: true,
      when: (c) => !c.trait("demon") && !c.person("mentor"),
      text: () => "A retired hunter with a scar across his face said he'd teach you to breathe, if you could survive his mountain.",
      choices: Object.keys(STYLES)
        .filter((s) => s !== "Dawn")
        .slice(0, 3)
        .map((style) => ({ id: style.toLowerCase(), label: `Go (he teaches ${style} Breath)`, run: (c: Ctx) => { c.l.affinity = [style]; const p = c.addPerson("mentor", { age: c.int(50, 70), bond: 55, tier: 7, gender: "m" }); p.note = `${style} Breath`; c.log(`${p.name} teaches ${style} Breath. You moved to his mountain.`, "good"); } }))
        .concat([{ id: "no", label: "Stay home", run: () => {} }]),
    },
    {
      id: "l-teacher-b",
      ages: [8, 18],
      weight: 3,
      once: true,
      when: (c) => !c.trait("demon") && !c.person("mentor") && !!c.l.flags["e:l-teacher"],
      text: () => "A hunter on her way through town saw you swing a stick and laughed. 'Not bad. Come with me.'",
      choices: ["Heron", "Bell", "Moth", "Bramble"]
        .map((style) => ({ id: style.toLowerCase(), label: `Go (she teaches ${style} Breath)`, run: (c: Ctx) => { c.l.affinity = [style]; const p = c.addPerson("mentor", { age: c.int(30, 55), bond: 55, tier: 7, gender: "f" }); p.note = `${style} Breath`; c.log(`${p.name} teaches ${style} Breath.`, "good"); } }))
        .concat([{ id: "no", label: "Stay home", run: () => {} }]),
    },
    {
      id: "l-turn",
      ages: [10, 70],
      weight: 0,
      text: () => "",
      choices: [
        { id: "resist", label: "Fight it with every breath", run: (c) => { if (c.chance(0.4 + c.l.skills.breath / 200)) c.log("You breathed the demon blood out through your wound. You'll live, human.", "good"); else turn(c); } },
        { id: "accept", label: "Let it take you", run: (c) => turn(c) },
      ],
    },
    {
      id: "l-sun",
      ages: [1, 9999],
      weight: 2,
      when: (c) => c.trait("demon"),
      text: () => "You lost track of time hunting, and the sky started to pale.",
      run: (c) => {
        if (c.chance(0.15)) c.die("caught by the sunrise. You burned to ash.");
        else c.log("You made it underground with smoke rising off your skin.", "bad");
      },
    },
    {
      id: "l-hunted",
      ages: [1, 9999],
      weight: 3,
      when: (c) => c.trait("demon") && c.year >= 400,
      text: () => "A hunter of the Lantern Order found your lair.",
      run: (c) => {
        const f = c.foe(Math.min(10, c.tier() + c.pick([0, 0, 1])), "hunter", "a Lantern hunter");
        c.fight(f, { lethal: 0.8, title: "Hunted: a Lantern hunter" });
      },
    },
  ],
  hooks: {
    year: (c) => {
      const l = c.l;
      if (c.trait("mark") && l.age >= c.flag("markAge") + 4 && c.chance(0.3)) c.die("the Burning Brand burned through the rest of your life, as it always does.");
    },
    fight: (c, foe, f) => {
      if (c.has("constant")) f.taken *= 0.85;
      if (c.trait("demon")) f.regen += 12;
      if (foe.kind === "demon") f.foeRegen += 10;
      if (c.trait("mark")) f.rounds.push("The Burning Brand blazed across your skin.");
    },
    afterFight: (c, foe, r) => {
      const l = c.l;
      if (foe.kind === "demon" && r.won && !r.fled && !c.trait("dawn-steel") && !c.trait("demon") && l.alive) {
        r.notes.push("Without dawn-steel you couldn't kill it: it fled before sunrise.");
        l.renown = Math.max(0, l.renown - r.foeTier + 1);
      }
      if (l.alive && !c.trait("mark") && !c.trait("demon") && c.has("constant") && l.stats.health < 20 && c.tier() >= 6 && c.chance(0.35)) {
        c.addTrait("mark");
        c.setFlag("markAge", l.age);
        c.log("Cracks of light spread across your skin like a kiln's glaze: the Burning Brand. Your strength leapt. Everyone who has borne it died within a few years.", "power");
        r.notes.push("The Burning Brand appeared.");
      }
      if (l.alive && !r.won && foe.kind === "demon" && !c.trait("demon") && c.chance(0.15)) {
        c.ask("l-turn", "Before it fled, the demon forced its blood into your wound. You feel it changing you.", [
          { id: "resist", label: "Fight it with every breath" },
          { id: "accept", label: "Let it take you" },
        ]);
      }
    },
    mult: (l) => (l.traits.includes("mark") ? 1.35 : 1) * (l.traits.includes("demon") ? 1.2 : 1),
    actions: (c) => [
      {
        id: "l-trial",
        group: "path",
        label: "Take the Night Trial",
        blurb: "Guard a village alone from dusk to dawn while the Order watches. Whatever comes, you face it. Survive and you're a hunter.",
        cost: 2,
        can: () => (c.trait("trial") ? "Already passed" : c.trait("demon") ? "Not for demons" : c.year < 400 ? "The Order doesn't exist yet" : c.l.age < 11 ? "From age 11" : true),
        run: (c) => {
          for (let night = 1; night <= 3; night++) {
            const r = c.fight(c.foe(c.pick([2, 3, 3, 4]), "demon"), { lethal: 0.5, title: `Night Trial, ${["dusk", "midnight", "the hour before dawn"][night - 1]}` });
            if (!r.won || !c.l.alive) {
              if (c.l.alive) c.log("The Order's watchers pulled you out. Next year.", "bad");
              return;
            }
          }
          c.addTrait("trial");
          c.addTrait("dawn-steel");
          c.l.renown += 5;
          c.log("The sun came up on a village still standing. A smith forged you a blade of dawn-steel.", "power");
        },
      },
    ],
  },
};

/** Made a demon (also by kneeling to the Twilight King: becomings.ts). */
export function turnDemon(c: Ctx) {
  turn(c);
}

function turn(c: Ctx) {
  c.addTrait("demon");
  c.l.affinity = [c.pick(BLOOD_ARTS)];
  c.setFlag("lifespan", 2000);
  c.l.path = null;
  c.add("body", 15);
  c.l.stats.mood = clamp(c.l.stats.mood - 25);
  c.log(`You became a demon. You'll never see the sun again. Your blood art is ${c.l.affinity[0]}.`, "bad");
}
