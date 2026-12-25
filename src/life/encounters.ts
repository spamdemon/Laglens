// Kakusei Life: encounters (since 0.28). "Look for a real fight" used to be
// one thing: the strongest person near you, and a fight. Now it's one of a
// dozen situations, each with its own kind of fight (a duel, a chase, a
// hostage to keep alive, a caravan to hold, first blood at an inn, a gang
// one after another), and you choose how you go in: talk them down, sneak
// up for the first blow, make it a formal duel, draw them onto your ground,
// pay them off, or walk away. What works depends on who they are
// (natures.ts) and what they remember of you.
import { ANIMAL_NAME, clamp, isAnimal, riseTo, type Ctx, type FightOpts, type FightReport, type Foe, type LifeEvent, type Person } from "./core.ts";
import { placeOf } from "./places.ts";
import { feeling, natureOf, NATURES, personFoe, relOf, remember, withNature, type NatureId } from "./natures.ts";
import { noteChron } from "./chronicle.ts";

type Approach = "fight" | "formal" | "talk" | "sneak" | "pay" | "bait" | "cutoff" | "scout" | "apologize" | "leave";
type Kind = NonNullable<FightOpts["scenario"]>["kind"];

export interface EncounterDef {
  id: string;
  title: string;
  jp: string;
  /** From this age. */
  age: number;
  weight: number;
  kind: Kind;
  terrain?: string;
  lethal: number;
  /** Their strength against the strongest you could find (tiers). */
  lift?: number;
  /**
   * Since 0.29: someone who came for you on purpose thinks they can win. They're never much weaker than this share of
   * your power (plus up to a fifth more), however far you've outgrown your world's people.
   */
  rise?: number;
  /** Others with them at once, or one after another. */
  crew?: number;
  waves?: number;
  /** Turns to hold out. */
  turns?: number;
  /** A nature they always have, or a few to choose from. */
  natures?: NatureId[];
  animal?: boolean;
  approaches: Approach[];
  text: (c: Ctx, foe: string, place: string, ward: string) => string;
  /** What winning (or losing) brings, beyond the fight itself. */
  after?: (c: Ctx, r: FightReport) => void;
  /** What walking away costs. */
  leave?: (c: Ctx) => void;
}

const ENCOUNTERS: EncounterDef[] = [
  {
    id: "challenge",
    title: "A challenge in the street",
    jp: "挑戦",
    age: 13,
    weight: 10,
    kind: "duel",
    terrain: "city",
    lethal: 0.2,
    rise: 0.7,
    approaches: ["formal", "fight", "talk", "leave"],
    text: (_c, foe, place) => `In the middle of ${place}, ${foe} blocks your way and says your name loud enough for everyone to hear. A crowd starts to form.`,
    after: (c, r) => {
      if (r.won) c.l.renown += 2;
    },
    leave: (c) => {
      c.l.renown = Math.max(0, c.l.renown - 2);
      c.log("You walked away. The crowd laughed (renown −2).");
    },
  },
  {
    id: "road",
    title: "Ambush on the road",
    jp: "待伏",
    age: 13,
    weight: 9,
    kind: "ambush",
    terrain: "forest",
    lethal: 0.4,
    crew: 2,
    natures: ["greedy", "cruel", "cunning", "craven"],
    approaches: ["sneak", "fight", "pay", "talk"],
    text: (_c, foe) => `On a quiet road the birds go silent. ${cap(foe)} and two others are waiting in the trees for whoever comes next. They haven't seen you yet.`,
    after: (c, r) => {
      if (r.won) {
        const loot = c.int(5, 20) * Math.max(1, c.tier());
        c.l.money += loot;
        c.log(`They had ${loot} gold between them, none of it theirs.`);
      }
    },
  },
  {
    id: "hostage",
    title: "They've taken someone",
    jp: "人質",
    age: 15,
    weight: 6,
    kind: "defend",
    terrain: "ruin",
    lethal: 0.4,
    crew: 1,
    natures: ["cruel", "cunning", "greedy", "zealous"],
    approaches: ["sneak", "talk", "pay", "fight"],
    text: (_c, foe, _p, ward) => `${cap(foe)} has ${ward} in an old ruin and wants something for them. If you go in loud, ${ward} is the first thing they'll hurt.`,
    after: (c, r) => {
      if (r.won) {
        c.l.karma = (c.l.karma ?? 0) + 2;
        c.l.stats.mood = clamp(c.l.stats.mood + 8);
        c.log("They're safe. You got them out (karma +2).", "good");
      }
    },
  },
  {
    id: "thief",
    title: "A thief in the market",
    jp: "盗人",
    age: 10,
    weight: 8,
    kind: "chase",
    terrain: "city",
    lethal: 0.05,
    natures: ["craven", "cunning", "greedy"],
    approaches: ["cutoff", "fight", "talk", "leave"],
    text: (_c, foe) => `Someone screams "thief!" and ${foe} comes running through the market with a purse that isn't theirs. They're fast.`,
    after: (c, r) => {
      if (r.won) {
        c.l.karma = (c.l.karma ?? 0) + 1;
        const reward = c.int(3, 12) * Math.max(1, c.tier());
        c.l.money += reward;
        c.log(`You got the purse back. Its owner pressed ${reward} gold on you (karma +1).`, "good");
      }
    },
  },
  {
    id: "dawn",
    title: "A duel at dawn",
    jp: "果し合い",
    age: 16,
    weight: 6,
    kind: "duel",
    terrain: "mountain",
    lethal: 0.6,
    natures: ["honourable", "proud", "zealous", "calm"],
    rise: 0.85,
    approaches: ["formal", "talk", "leave"],
    text: (_c, foe) => `A letter comes, written in a careful hand: ${foe} asks to meet you at dawn on the high ground, alone, to settle who is stronger.`,
    after: (c, r) => {
      if (r.won) {
        c.l.renown += 4;
        c.l.presence = clamp(c.l.presence + 2);
      }
    },
    leave: (c) => {
      c.l.renown = Math.max(0, c.l.renown - 4);
      c.log("You didn't go. Word got around that you didn't (renown −4).", "bad");
    },
  },
  {
    id: "caravan",
    title: "Guard a caravan through the pass",
    jp: "護送",
    age: 15,
    weight: 6,
    kind: "hold",
    terrain: "mountain",
    lethal: 0.2,
    waves: 3,
    turns: 6,
    natures: ["greedy", "reckless", "cruel"],
    approaches: ["scout", "fight", "leave"],
    text: (_c, foe) => `A merchant pays you to see their wagons through the high pass. Halfway up, ${foe} and their band come down the slope. Hold them off long enough for the wagons to get through.`,
    after: (c, r) => {
      const pay = (r.won ? c.int(15, 30) : c.int(2, 6)) * Math.max(1, c.tier());
      c.l.money += pay;
      c.log(r.won ? `The wagons got through. The merchant paid ${pay} gold, and a little more.` : `Some wagons were lost. The merchant paid you ${pay} gold anyway, for trying.`);
    },
  },
  {
    id: "gang",
    title: "A gang wants their street back",
    jp: "喧嘩",
    age: 13,
    weight: 7,
    kind: "waves",
    terrain: "city",
    lethal: 0.3,
    waves: 2,
    natures: ["proud", "reckless", "cruel", "craven"],
    approaches: ["fight", "talk", "leave"],
    text: (_c, foe) => `${cap(foe)} and their gang say this street is theirs, and you're on it. They come one at a time, to make it last.`,
    after: (c, r) => {
      if (r.won) c.l.renown += 3;
    },
  },
  {
    id: "assassin",
    title: "Someone was paid to kill you",
    jp: "刺客",
    age: 17,
    weight: 4,
    kind: "ambush",
    terrain: "dark",
    lethal: 0.6,
    lift: 1,
    natures: ["cunning", "cruel", "calm"],
    rise: 0.8,
    approaches: ["sneak", "bait", "fight"],
    text: (_c, foe) => `It's late, and something is wrong: the lamp outside has gone out. ${cap(foe)} was paid to make sure you don't see morning.`,
  },
  {
    id: "inn",
    title: "A brawl at the inn",
    jp: "乱闘",
    age: 15,
    weight: 7,
    kind: "firstblood",
    terrain: "city",
    lethal: 0,
    crew: 1,
    natures: ["reckless", "proud", "greedy", "kind"],
    approaches: ["fight", "talk", "leave"],
    text: (_c, foe) => `A cup goes over, then a table. ${cap(foe)} is looking straight at you and rolling up their sleeves. Nobody here wants anyone dead, just the first one down.`,
    after: (c, r) => {
      c.l.stats.mood = clamp(c.l.stats.mood + (r.won ? 6 : 2));
      if (r.won) c.log("Someone bought you a drink for that.");
    },
  },
  {
    id: "test",
    title: "A master wants to test you",
    jp: "試し",
    age: 12,
    weight: 4,
    kind: "firstblood",
    lethal: 0,
    lift: 1,
    natures: ["calm", "honourable", "kind"],
    rise: 0.85,
    approaches: ["formal", "leave"],
    text: (_c, foe) => `${cap(foe)}, older and very still, has been watching you train. "Show me," they say. "First blood is enough."`,
    after: (c, r) => {
      c.skill("fightiq", r.won ? 8 : 5);
      c.log(r.won ? `"Good," they say, and show you one thing you were doing wrong.` : `"Not yet," they say, and show you why.`, "good");
    },
  },
  {
    id: "hunt",
    title: "Something is taking the livestock",
    jp: "獣狩",
    age: 12,
    weight: 6,
    kind: "duel",
    terrain: "forest",
    lethal: 0.4,
    animal: true,
    approaches: ["sneak", "bait", "fight", "leave"],
    text: (_c, foe) => `The farms outside town have been losing animals at night. The tracks are huge. It's ${foe}.`,
    after: (c, r) => {
      if (r.won) {
        const pay = c.int(4, 14) * Math.max(1, c.tier());
        c.l.money += pay;
        c.log(`The farmers paid you ${pay} gold.`);
      }
    },
  },
  {
    id: "grudge",
    title: "Someone from your past",
    jp: "宿怨",
    age: 14,
    weight: 0,
    kind: "duel",
    lethal: 0.45,
    rise: 0.75,
    approaches: ["apologize", "talk", "formal", "fight"],
    text: (_c, foe) => `${cap(foe)} is waiting for you. They've had a long time to think about what you did.`,
  },
];

export const ENCOUNTER_DEFS = ENCOUNTERS;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Someone who holds a grudge against you and is alive to act on it. */
function grudgeHolder(c: Ctx): Person | undefined {
  return c.l.people.filter((p) => p.alive && relOf(p).grudge >= 45 && !["mother", "father", "child", "partner"].includes(p.role)).sort((a, b) => relOf(b).grudge - relOf(a).grudge)[0];
}

function pickDef(c: Ctx): EncounterDef {
  // Someone with a grudge comes first, sometimes.
  if (grudgeHolder(c) && c.chance(0.35)) return ENCOUNTERS.find((e) => e.id === "grudge")!;
  const pool = ENCOUNTERS.filter((e) => e.weight > 0 && c.l.age >= e.age);
  let r = c.rand() * pool.reduce((s, e) => s + e.weight, 0);
  for (const e of pool) {
    r -= e.weight;
    if (r <= 0) return e;
  }
  return pool[0];
}

/** A person from the same part of the world's list as an animal that was drawn. */
function personName(c: Ctx, animal: string): string {
  const band = c.w.foes.find((b) => b.includes(animal)) ?? c.w.foes.flat();
  const people = band.filter((x) => !ANIMAL_NAME.test(x));
  const all = c.w.foes.flat().filter((x) => !ANIMAL_NAME.test(x));
  return c.pick(people.length ? people : all.length ? all : ["a wandering fighter"]);
}

/** Who you'd be keeping alive in a hostage taking: someone you love if there is one. */
function wardName(c: Ctx): string {
  const p = c.l.people.find((x) => x.alive && ["sibling", "child", "partner", "friend"].includes(x.role));
  return p ? p.name : "a stranger's child";
}

/** How likely words are to settle it with them. */
export function talkOdds(c: Ctx, foe: Foe, p?: Person): number {
  const n = NATURES[(foe.nature as NatureId) ?? "calm"] ?? NATURES.calm;
  let o = n.talk + c.l.stats.charm / 250 + c.l.presence / 300;
  if (p) {
    const r = relOf(p);
    o += r.respect / 200 + r.trust / 150 + r.fear / 250 - r.grudge / 120;
  }
  return Math.max(0.03, Math.min(0.92, o));
}

/** How likely you are to get close unseen. */
export function sneakOdds(c: Ctx): number {
  const sense = Math.max(...Object.values(c.l.senses));
  return Math.max(0.1, Math.min(0.9, 0.25 + sense / 220 + c.l.skills.fightiq / 300 + c.l.skills.stillness / 300));
}

/** What paying them off costs. */
export const payCost = (tier: number) => Math.round(8 * Math.pow(Math.max(1, tier), 1.6));

/** Sets up an encounter and asks how you go in. "Look for a real fight" calls this. */
export function startEncounter(c: Ctx, only?: string) {
  const def = (only && ENCOUNTERS.find((e) => e.id === only)) || pickDef(c);
  let who: Person | undefined;
  let foe: Foe;
  if (def.id === "grudge") {
    who = grudgeHolder(c)!;
    foe = personFoe(who, c.foe(Math.max(1, (who.tier ?? c.tier()) + 1), "human", who.name));
  } else if (def.animal) {
    const f = c.strongest("beast");
    // Something taking livestock is an animal, whatever else the world's wild list holds: dressed as one, skills and all.
    foe = ANIMAL_NAME.test(f.name) ? { ...f, kind: "beast" } : c.strongest("beast", c.pick(["a giant boar", "a grey wolf the size of a horse", "a mountain bear", "a great serpent"]));
  } else {
    const draw = (name?: string) => (def.lift ? c.foe(c.tier() + def.lift, undefined, name) : c.strongest(undefined, name));
    const drawn = draw();
    // A challenge, an ambush or a hostage taking needs someone, not a bear: drawn again, as a person.
    const base = ANIMAL_NAME.test(drawn.name) ? draw(personName(c, drawn.name)) : drawn;
    const nature = def.natures ? c.pick(def.natures) : undefined;
    foe = isAnimal(base) ? base : withNature({ ...base, nature: undefined }, nature);
  }
  if (def.rise) riseTo(foe, c.rating() * (def.rise + c.rand() * 0.2));
  const place = placeOf(c.l).name;
  const ward = wardName(c);
  const n = foe.nature ? NATURES[foe.nature as NatureId] : undefined;
  const crew: Foe[] = [];
  for (let i = 0; i < (def.crew ?? 0); i++) crew.push(withNature(c.foe(Math.max(1, c.tier() - 1))));
  const waves: Foe[] = [];
  for (let i = 0; i < (def.waves ?? 0); i++) waves.push(withNature(c.foe(Math.max(1, c.tier() - (i === (def.waves ?? 0) - 1 ? 0 : 1)))));
  const t = Math.max(1, c.tier());
  const data: Record<string, string | number> = {
    enc: def.id,
    foe: JSON.stringify(foe),
    ...(crew.length ? { crew: JSON.stringify(crew) } : {}),
    ...(waves.length ? { waves: JSON.stringify(waves) } : {}),
    ward,
    talk: Math.round(talkOdds(c, foe, who) * 100),
    sneak: Math.round(sneakOdds(c) * 100),
    cost: payCost(t),
    pay: Math.round((n?.pay ?? 0.3) * 100),
  };
  const text = `${def.text(c, foe.name, place, ward)}${n ? ` They look ${n.name.toLowerCase()}: ${n.blurb.charAt(0).toLowerCase()}${n.blurb.slice(1)}` : ""}${who && feeling(who) ? ` (${who.name} ${feeling(who)}.)` : ""}`;
  const options = def.approaches
    .filter((a) => a !== "pay" || c.l.money >= payCost(t))
    .map((a) => ({ id: a, label: approachLabel(a, data) }));
  c.ask("encounter", `${def.title} 「${def.jp}」. ${text}`, options, data);
}

function approachLabel(a: Approach, d: Record<string, string | number>): string {
  switch (a) {
    case "fight":
      return "Fight";
    case "formal":
      return "Make it a formal duel";
    case "talk":
      return `Talk them down (${d.talk}%)`;
    case "sneak":
      return `Get close unseen for the first blow (${d.sneak}%)`;
    case "pay":
      return `Pay them off: ${d.cost} gold (${d.pay}%)`;
    case "bait":
      return "Draw them onto ground you choose";
    case "cutoff":
      return "Cut them off before they get going";
    case "scout":
      return "Scout ahead first";
    case "apologize":
      return "Say you're sorry";
    case "leave":
      return "Walk away";
  }
}

const parse = <T>(s: unknown): T | undefined => {
  try {
    return typeof s === "string" && s ? (JSON.parse(s) as T) : undefined;
  } catch {
    return undefined;
  }
};

/** Runs the way in you chose. */
function go(c: Ctx, a: Approach) {
  const def = ENCOUNTERS.find((e) => e.id === c.data.enc);
  const foe = parse<Foe>(c.data.foe);
  if (!def || !foe) return;
  const crew = parse<Foe[]>(c.data.crew) ?? [];
  const waves = parse<Foe[]>(c.data.waves) ?? [];
  const ward = String(c.data.ward ?? "them");
  const who = foe.who ? c.l.people.find((p) => p.id === foe.who) : undefined;
  const n = foe.nature ? NATURES[foe.nature as NatureId] : undefined;
  const base: FightOpts = {
    lethal: def.lethal,
    title: `${def.title}: ${foe.name}`,
    scenario: { kind: def.kind, ...(def.kind === "defend" ? { ward } : {}), ...(def.turns ? { turns: def.turns } : {}) },
    ...(def.terrain ? { terrain: def.terrain } : {}),
    ...(crew.length ? { more: crew } : {}),
    ...(waves.length ? { waves } : {}),
  };
  const fight = (o: FightOpts) => {
    const r = c.fight(foe, o);
    def.after?.(c, r);
    // The Chronicle keeps how it went (0.28).
    if (c.l.alive) noteChron(c.l, `${def.title}: ${r.won ? "you beat" : "you lost to"} ${foe.name}${o.formal ? ", in a formal duel" : ""}.`, "deed");
    return r;
  };
  switch (a) {
    case "leave":
      if (def.leave) {
        def.leave(c);
        noteChron(c.l, `${def.title}: you walked away.`, "deed");
      } else c.log("You left it alone.");
      return;
    case "apologize":
      if (who) remember(c.l, who, "You said you were sorry.", { grudge: -25, trust: 6 });
      c.l.karma = (c.l.karma ?? 0) + 1;
      if (c.chance(Math.min(0.95, Number(c.data.talk) / 100 + 0.25))) {
        c.log(`${cap(foe.name)} looks at you for a long time. "...Fine. It's done." They go (karma +1).`, "good");
        return;
      }
      c.log(`"Sorry doesn't cover it," says ${foe.name}.`, "bad");
      fight(base);
      return;
    case "talk": {
      const odds = Number(c.data.talk) / 100;
      if (c.chance(odds)) {
        // A cunning one only pretends to agree.
        if (n?.id === "cunning" && c.chance(0.5)) {
          c.log(`${cap(foe.name)} smiles and agrees, and as you turn away they go for your back.`, "bad");
          fight({ ...base, scenario: { kind: "ambush" } });
          return;
        }
        if (who) remember(c.l, who, "You talked it out instead of fighting.", { trust: 8, grudge: -10 });
        c.l.renown += 1;
        const how: Record<string, string> = {
          greedy: "They shrug: there's no money in it. They go.",
          craven: "They were looking for a way out. You gave them one.",
          kind: "They look relieved. You part as something like friends.",
          honourable: "They bow. \"Another day, then.\"",
          calm: "They nod once and step aside.",
        };
        c.log(how[n?.id ?? ""] ?? `${cap(foe.name)} backs down.`, "good");
        noteChron(c.l, `${def.title}: you talked ${foe.name} down.`, "deed");
        return;
      }
      c.log(`${cap(foe.name)} isn't listening.`, "bad");
      fight(base);
      return;
    }
    case "sneak":
      if (c.chance(Number(c.data.sneak) / 100)) {
        // Unseen: the first blow is yours, and a hostage is out of reach before they know.
        c.log(def.kind === "defend" ? `You got ${ward} out the back before they knew you were there. Now it's just you and ${foe.name}.` : `You get close without being seen.`, "good");
        fight({ ...base, scenario: { kind: def.kind === "defend" || def.kind === "ambush" ? "duel" : def.kind }, edge: { foeHp: 75, keen: true } });
        return;
      }
      c.log("A branch cracks under your foot. They see you.", "bad");
      fight({ ...base, scenario: { ...base.scenario!, kind: def.kind === "defend" ? "defend" : "ambush" } });
      return;
    case "formal":
      if (n?.id === "craven") {
        c.log(`${cap(foe.name)} looks at the circle you've drawn, and runs.`, "bad");
        fight({ ...base, scenario: { kind: "chase" }, lethal: 0.05 });
        return;
      }
      if (who) remember(c.l, who, "You fought them fairly, in a formal duel.", { respect: 6 });
      fight({ ...base, formal: true, scenario: { kind: def.kind === "firstblood" ? "firstblood" : "duel" }, lethal: def.lethal * 0.6, more: undefined, waves: undefined });
      return;
    case "pay": {
      const cost = Number(c.data.cost) || 10;
      if (c.l.money < cost) {
        c.log("You don't have that much.");
        fight(base);
        return;
      }
      c.l.money -= cost;
      if (c.chance(Number(c.data.pay) / 100)) {
        c.log(`${cap(foe.name)} weighs the purse (${cost} gold) and goes.`);
        return;
      }
      c.log(`${cap(foe.name)} takes your ${cost} gold, and comes at you anyway.`, "bad");
      fight(base);
      return;
    }
    case "bait":
      c.log("You let them follow you somewhere you know, where the footing is yours.", "good");
      fight({ ...base, scenario: { kind: def.kind === "ambush" ? "duel" : def.kind }, terrain: c.chance(0.5) ? "dark" : "ruin", edge: { slowed: true, keen: true } });
      return;
    case "cutoff":
      c.log("You go round the stalls and come out in front of them.", "good");
      fight({ ...base, edge: { slowed: true } });
      return;
    case "scout":
      c.log("You go up the pass ahead of the wagons and see them coming.", "good");
      fight({ ...base, waves: waves.slice(1), edge: { keen: true } });
      return;
    case "fight":
      fight(base);
      return;
  }
}

/** The question an encounter asks. Never drawn by chance: asked by startEncounter. */
export const ENCOUNTER_EVENT: LifeEvent = {
  id: "encounter",
  ages: [0, 99999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: (["fight", "formal", "talk", "sneak", "pay", "bait", "cutoff", "scout", "apologize", "leave"] as Approach[]).map((a) => ({
    id: a,
    label: (c: Ctx) => approachLabel(a, c.data ?? {}),
    run: (c: Ctx) => go(c, a),
  })),
};

/** The most direct way into the fight an encounter offers (for the preview's sample fight and for tests). */
export function directWay(p: { options: { id: string }[] }): string {
  const ids = p.options.map((o) => o.id);
  return ["fight", "formal", "sneak", "cutoff", "scout", "bait"].find((x) => ids.includes(x)) ?? ids[0];
}

/** For tests and the Codex: every encounter's name, sign and kind of fight. */
/** What walking away costs, where it costs anything. */
const WALK: Record<string, string> = { challenge: "The crowd laughs (renown −2).", dawn: "Word gets around that you didn't go (renown −4)." };

export const encounterList = () =>
  ENCOUNTERS.map((e) => ({ id: e.id, title: e.title, jp: e.jp, kind: e.kind, from: e.age, terrain: e.terrain, lethal: e.lethal, walk: WALK[e.id] ?? "Nothing comes of it." }));

export { natureOf };
