// Kakusei Life: things that can happen in any world.
import { clamp, type Ctx, type LifeEvent } from "./core.ts";
import { teacherSkills } from "./teach.ts";

const mood = (c: Ctx, d: number) => (c.l.stats.mood = clamp(c.l.stats.mood + d));

export const COMMON_EVENTS: LifeEvent[] = [
  // ------------------------------------------------------------ childhood
  {
    id: "walk-early",
    ages: [1, 2],
    weight: 3,
    once: true,
    text: () => "You walked before anyone expected, and then you ran.",
    run: (c) => c.add("body", 3),
  },
  {
    id: "first-word",
    ages: [1, 3],
    weight: 3,
    once: true,
    text: (c) => `Your first word was "${c.pick(["more", "no", "why", "fight", "light", "again"])}".`,
    run: (c) => c.add("mind", 2),
  },
  {
    id: "first-gift",
    ages: [1, 3],
    weight: 3,
    once: true,
    text: () => "On your birthday they put three things in front of you to see which you'd reach for.",
    choices: [
      { id: "sword", label: "The wooden sword", run: (c) => (c.add("body", 2), c.log("You wouldn't let go of it for a year.")) },
      { id: "book", label: "The picture book", run: (c) => (c.add("mind", 2), c.log("You wore the pages soft.")) },
      { id: "coin", label: "The coin", run: (c) => ((c.l.money += 2), c.add("charm", 1), c.log("Everyone laughed. Your grandmother said you'd go far.")) },
    ],
  },
  {
    id: "lost-market",
    ages: [3, 6],
    weight: 2.5,
    once: true,
    text: () => "You let go of a hand in the market and the crowd closed around you. You're lost.",
    choices: [
      { id: "wait", label: "Stay where you are", run: (c) => (c.skill("stillness", 2), c.log("You stood still until they found you. It felt like hours.")) },
      {
        id: "search",
        label: "Find them yourself",
        run: (c) => {
          c.add("mind", 2);
          if (c.chance(0.3)) (c.l.money += 3), c.log("You found your way home on your own, and a coin on the way.", "good");
          else c.log("You found your way home on your own. Nobody believed you.");
        },
      },
      { id: "cry", label: "Cry until someone comes", run: (c) => (mood(c, -3), c.add("charm", 1), c.log("A kind stranger carried you home on their shoulders.")) },
    ],
  },
  {
    id: "night-sky",
    ages: [2, 6],
    weight: 2,
    once: true,
    text: (c) => `You stayed up past dark and saw the sky ${c.pick(["full of falling stars", "lit green at the edges", "with two moons in it, for a moment"])}.`,
    choices: [
      { id: "wish", label: "Make a wish", run: (c) => (mood(c, 6), c.log("You never told anyone what you wished for.")) },
      { id: "wake", label: "Wake everyone up", run: (c) => (c.add("charm", 1), c.log("Nobody believed you, but your father stayed up with you the next night.")) },
    ],
  },
  {
    id: "river",
    ages: [3, 9],
    weight: 2,
    once: true,
    text: () => "You fell into a river and were pulled out half-drowned.",
    run: (c) => {
      c.l.stats.health = clamp(c.l.stats.health - 25);
      c.skill("breath", 4);
    },
  },
  {
    id: "first-flare",
    ages: [4, 9],
    weight: 4,
    once: true,
    when: (c) => !c.l.flags.noEnergy,
    text: (c) => `Your ${c.w.energy.name} flared for the first time. ${c.pick(["The lamp went out.", "Your mother felt it from the next room.", "The dog wouldn't come near you for a week."])}`,
    run: (c) => c.add("spirit", 5),
  },
  {
    id: "stray",
    ages: [4, 12],
    weight: 2,
    once: true,
    text: () => "A stray animal followed you home and sat at the door.",
    choices: [
      { id: "keep", label: "Keep it", run: (c) => (mood(c, 12), c.log("It slept at the foot of your bed for years.", "good")) },
      { id: "shoo", label: "Shoo it away", run: (c) => mood(c, -3) },
    ],
  },
  {
    id: "bully",
    ages: [6, 14],
    weight: 3,
    text: (c) => `${c.pick(["An older kid", "A gang from the next street", "A noble's son"])} started picking on you.`,
    choices: [
      {
        id: "fight",
        label: "Fight back",
        run: (c) => {
          const r = c.fight(c.foe(Math.max(1, c.tier()), "human", "the bully"), { lethal: 0, spar: true, title: "Fight: the bully" });
          mood(c, r.won ? 10 : -8);
        },
      },
      { id: "tell", label: "Tell a grown-up", run: (c) => (mood(c, -2), c.add("mind", 1)) },
      { id: "ignore", label: "Ignore them", run: (c) => (c.skill("stillness", 3), mood(c, -4)) },
    ],
  },
  {
    id: "coins",
    ages: [5, 90],
    weight: 2,
    text: (c) => `You found ${c.pick(["a purse in the road", "coins under a floorboard", "money in an old coat"])}.`,
    run: (c) => (c.l.money += c.int(3, 30)),
  },
  {
    id: "sibling",
    ages: [1, 12],
    weight: 1.5,
    when: (c) => c.l.people.filter((p) => p.role === "sibling").length < 4 && !!c.person("mother")?.alive,
    text: (c) => c.pick(["You got a new baby sibling.", "A new baby came home, red-faced and furious about it.", "You're not the youngest any more."]),
    run: (c) => {
      const s = c.addPerson("sibling", { age: 0, bond: 50 });
      c.log(`Their name is ${s.name}.`);
    },
  },
  {
    id: "talent",
    ages: [5, 11],
    weight: 3,
    once: true,
    when: (c) => c.l.potential >= 1.2,
    text: () => "A teacher watched you for a long time, then told your parents you had rare talent.",
    run: (c) => mood(c, 8),
  },
  {
    id: "parents-fight",
    ages: [4, 16],
    weight: 1.5,
    text: (c) =>
      c.pick([
        "Your parents argued all winter.",
        "Money was tight, and the house was quiet in the wrong way.",
        "Your parents stopped speaking for a month. Nobody told you why.",
        "One night you heard your parents shouting about you.",
      ]),
    run: (c) => mood(c, -10),
  },
  {
    id: "school-friend",
    ages: [6, 15],
    weight: 3,
    when: (c) => c.l.people.filter((p) => p.role === "friend").length < 3,
    text: (c) => c.pick(["You made a friend at school.", "You made a friend the hard way: a fight in the yard, then lunch together.", "Someone shared their lunch with you, and that was that."]),
    run: (c) => {
      const p = c.addPerson("friend", { age: c.l.age, bond: c.int(50, 75), tier: c.tier() });
      c.log(c.pick([`${p.name} sat next to you and never left.`, `${p.name} is your friend now, whether you like it or not.`, `You and ${p.name} have been inseparable since.`]), "good");
    },
  },
  // ------------------------------------------------------------ growing up
  {
    id: "rival",
    ages: [8, 20],
    weight: 3,
    once: true,
    text: (c) =>
      c.pick([
        "Someone your age beat you, smirked, and told you to try again next year.",
        "Someone your age beat you in front of everyone, then helped you up, which was worse.",
        "A kid from the next town beat you without breaking a sweat and asked who was next.",
        "You lost to someone your age, and they didn't even look back.",
      ]),
    run: (c) => {
      const p = c.addPerson("rival", { age: c.l.age, bond: 30, tier: Math.min(10, c.tier() + 1) });
      c.log(c.pick([`${p.name} is your rival now.`, `You'll beat ${p.name} one day. That's settled.`, `${p.name}: you won't forget that name.`]));
    },
  },
  {
    id: "mentor",
    ages: [7, 30],
    weight: 2.5,
    once: true,
    when: (c) => !c.person("mentor"),
    text: (c) => `${c.pick(["An old master", "A retired fighter", "A strange traveller", "A quiet woman from the hills"])} watched you train and offered to teach you.`,
    choices: [
      {
        id: "yes",
        label: "Become their student",
        run: (c) => {
          const tier = Math.min(10, c.tier() + c.int(3, 5));
          const p = c.addPerson("mentor", { age: c.int(45, 80), bond: 55, tier, abilities: teacherSkills(c, tier) });
          c.log(`${p.name} is your teacher.`, "good");
        },
      },
      { id: "no", label: "Turn them down", run: () => {} },
    ],
  },
  {
    id: "crush",
    ages: [13, 19],
    weight: 2,
    when: (c) => !c.l.people.some((p) => (p.role === "partner" || p.role === "spouse") && p.alive),
    text: () => "You couldn't stop thinking about someone.",
    choices: [
      {
        id: "ask",
        label: "Tell them",
        run: (c) => {
          if (c.chance(0.3 + c.l.stats.charm / 200)) {
            const p = c.addPerson("partner", { age: c.l.age, bond: 60 });
            c.log(`${p.name} felt the same.`, "good");
            mood(c, 15);
          } else (c.log("They didn't feel the same.", "bad"), mood(c, -10));
        },
      },
      { id: "quiet", label: "Say nothing", run: (c) => mood(c, -2) },
    ],
  },
  {
    id: "scroll",
    ages: [9, 70],
    weight: 1.5,
    text: (c) => `You found ${c.pick(["an old scroll in a ruined shrine", "notes left by a dead master", "a book nobody had opened in a century"])}.`,
    run: (c) => {
      const open = c.w.techs.filter((t) => !c.has(t.id) && t.kind !== "ultimate" && t.kind !== "origin" && (!t.needs.tier || t.needs.tier <= c.tier() + 1));
      if (open.length) {
        const t = c.pick(open);
        c.learn(t.id, 10);
        c.log(`It taught the first steps of ${t.name}.`, "power");
      } else c.add("mind", 4);
    },
  },
  {
    id: "forbidden",
    ages: [14, 60],
    weight: 1,
    once: true,
    text: (c) => `A stranger offered to teach you a forbidden way to force your ${c.w.energy.name}. "It costs a little life," they said.`,
    choices: [
      {
        id: "accept",
        label: "Accept",
        run: (c) => {
          c.add("spirit", 12);
          c.add("control", 6);
          c.l.flags.lifespan = (c.l.flags.lifespan ?? 0) - 8;
          c.log("Power poured in. Something in your chest never felt quite right again.", "power");
        },
      },
      { id: "refuse", label: "Refuse", run: (c) => c.skill("stillness", 2) },
    ],
  },
  {
    id: "training-hurt",
    ages: [8, 60],
    weight: 1.5,
    text: (c) =>
      c.pick([
        "You pushed too hard in training and tore something.",
        "One more round, you said. Something gave.",
        "You trained through the pain until the pain won.",
        "A bad landing, and you felt something pull.",
      ]),
    run: (c) => {
      c.wound(2, c.pick(["arms", "legs", "torso"]), "strain");
      c.l.stats.health = clamp(c.l.stats.health - 15);
    },
  },
  {
    id: "festival",
    ages: [5, 90],
    weight: 2,
    text: (c) =>
      c.pick([
        "You spent the festival night eating, dancing and watching fireworks.",
        "Lanterns down the whole river for the festival. You stayed out till dawn.",
        "At the festival you won a game everyone said was rigged.",
        "Festival night: drums, too much food, and a dance you'll pretend you don't remember.",
        "You spent the harvest festival carrying things for everyone, and were fed like a hero for it.",
      ]),
    run: (c) => (mood(c, 10), c.add("charm", 2)),
  },
  {
    id: "exam-nerves",
    ages: [12, 18],
    weight: 1.5,
    text: (c) => c.pick(["Exams. You barely slept for a month.", "Exam season: you learned a year's work in three weeks.", "Exams. You did better than you feared and worse than you hoped."]),
    run: (c) => (c.add("mind", 3), mood(c, -5)),
  },
  // ------------------------------------------------------------ grown-up life
  {
    id: "betrayal",
    ages: [16, 70],
    weight: 1,
    when: (c) => c.l.people.some((p) => p.role === "friend" && p.alive),
    text: () => "A friend sold you out for money.",
    choices: [
      {
        id: "confront",
        label: "Confront them",
        run: (c) => {
          const f = c.l.people.find((p) => p.role === "friend" && p.alive)!;
          f.role = "rival";
          f.bond = 10;
          c.log(`${f.name} is no friend now.`, "bad");
        },
      },
      {
        id: "forgive",
        label: "Forgive them",
        run: (c) => {
          const f = c.l.people.find((p) => p.role === "friend" && p.alive)!;
          f.bond = clamp(f.bond - 25);
          c.skill("stillness", 3);
        },
      },
    ],
  },
  {
    id: "robbed",
    ages: [14, 90],
    weight: 1,
    when: (c) => c.l.money > 30,
    text: (c) => c.pick(["Thieves broke in while you slept.", "You came home to a broken lock and an empty drawer.", "Someone picked your pocket in a crowd, and you never felt a thing."]),
    run: (c) => {
      const lost = Math.round(c.l.money * (0.1 + c.rand() * 0.3));
      c.l.money -= lost;
      c.log(`They took ${lost} ${c.w.currency}.`, "bad");
    },
  },
  {
    id: "treasure",
    ages: [16, 80],
    weight: 0.6,
    text: () => "You stumbled on a buried chest while travelling.",
    run: (c) => {
      const m = c.int(40, 200);
      c.l.money += m;
      c.log(`Inside: ${m} ${c.w.currency}.`, "good");
    },
  },
  {
    id: "old-enemy",
    ages: [20, 80],
    weight: 1,
    when: (c) => c.l.wins >= 5,
    text: () => "Someone you beat years ago came back, stronger, for revenge.",
    run: (c) => {
      c.fight(c.foe(Math.min(10, c.tier() + c.pick([0, 1, 1])), "human", "an old enemy"), { lethal: 0.6, title: "Revenge: an old enemy" });
    },
  },
  {
    id: "mentor-dies",
    ages: [15, 90],
    weight: 1.5,
    once: true,
    when: (c) => !!c.person("mentor")?.alive && c.person("mentor")!.age > 60,
    text: (c) => `Your teacher ${c.person("mentor")!.name} called you to their bed and gave you their last lesson.`,
    run: (c) => {
      const m = c.person("mentor")!;
      m.alive = false;
      c.l.flags.grief = c.l.age;
      const t = c.l.techs.filter((x) => x.mastery < 100);
      if (t.length) c.practise(c.pick(t).id, 30);
      mood(c, -15);
      c.log(`${m.name} died that night.`, "bad");
    },
  },
  {
    id: "students",
    ages: [40, 200],
    weight: 2,
    when: (c) => c.tier() >= 6,
    text: () => "Young fighters started turning up at your door, asking to be taught.",
    run: (c) => {
      c.l.renown += 4;
      c.l.money += c.int(10, 40);
      mood(c, 6);
    },
  },
  {
    id: "memoir",
    ages: [55, 999],
    weight: 1,
    once: true,
    text: () => "You started writing down everything you learned, for whoever comes next.",
    run: (c) => (c.add("mind", 3), (c.l.renown += 2)),
  },
  {
    id: "quiet-year",
    ages: [5, 999],
    weight: 4,
    text: (c) => c.pick(["A quiet year.", "Nothing much happened, and that was nice.", "The seasons turned.", "A long, hard winter.", "A hot summer of training."]),
  },
];
