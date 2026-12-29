/**
 * Walls (since 0.36): every world's ladder stops somewhere, the way its own story says, and there is one way past.
 * In the Lantern Era no human outshines the dawn: the strongest of the Order is as far as a human goes, and past
 * it only as a demon. On the Pale Shore nobody is seated as a captain without their blade's true release. In the
 * Sand Kingdoms nobody passes master without a spirit bound from a tower. And so on, one wall to a world.
 *
 * Until you're past it, your power in that world can't climb above the wall's rung (the young-body cap still holds
 * under it). The divine and those who breached the world's ceiling stand past every wall. Seeking the way is an
 * action on the Powers tab once you're near the wall; some ways ask you first, because they cost something you can't
 * take back.
 *
 * Every name here is Kakusei's own. Ask sees the world's wall and whether you're past it, never more.
 */
import type { ActionDef, Ctx, Life, LifeEvent, WorldId } from "./core.ts";
import { clamp, riseTo } from "./core.ts";
import { turnDemon } from "./worlds/lantern.ts";

export interface Wall {
  world: WorldId;
  /** The rung the wall stands on: power in this world can't climb above it until you're past. */
  at: number;
  jp: string;
  /** What the world says about it. */
  wall: string;
  way: { name: string; jp: string; how: string; price: string };
  /** The seek action's label. */
  seek: string;
  past: (l: Life) => boolean;
  /** Why the way isn't open to you yet, if it isn't. */
  not?: (c: Ctx) => string | undefined;
  /** Seeking it: a trial, or a question (then `take` runs if you say yes). */
  run: (c: Ctx) => void;
  take?: (c: Ctx) => void;
}

const has = (l: Life, t: string) => l.traits.includes(t);
const mastery = (l: Life, id: string) => l.techs.find((t) => t.id === id)?.mastery ?? 0;
const hungryBody = (l: Life) => l.race === "hungry" || l.origin === "hungerborn" || l.origin === "half" || has(l, "grafted");
/** Someone at your power or a little more, who rose to meet you. */
const match = (c: Ctx, name: string, more = 1.05, kind?: string) => riseTo(c.foe(Math.min(10, c.tier()), kind ?? c.w.foeKind, name), c.rating() * more);
/** The regimen milestone you've reached in a world's own training (regimens.ts), by its flag. */
const milestone = (l: Life, id: string) => l.flags[`reg:${id}:m`] ?? 0;

export const WALLS: Wall[] = [
  {
    world: "valleys",
    at: 8,
    jp: "仙脈",
    wall: "A body of flesh holds only so much Vein. Every elder in the valleys' history stopped at Elder-class.",
    way: { name: "Hermit's Vein", jp: "仙脈", how: "Sit at the Source Spring until the land's Vein and yours run as one. The Source Spring regimen on the Train tab readies you for it.", price: "Every try that fails turns a little of you to stone: body lost for good." },
    seek: "Sit at the Source Spring for the Hermit's Vein",
    past: (l) => has(l, "hermit-vein"),
    run: (c) => {
      const p = clamp(0.2 + c.l.skills.stillness / 150 + c.l.stats.control / 400 + milestone(c.l, "valleys-spring") * 0.08, 0.2, 0.9);
      if (c.chance(p)) {
        c.addTrait("hermit-vein");
        c.add("control", 6);
        c.log("For seven days you didn't move. On the eighth the spring's Vein ran up through the stone and into you, and the wall you'd stood against for years wasn't there. The Hermit's Vein.", "power");
      } else {
        c.add("body", -3);
        c.log("Your fingers went grey and stiff before you broke away from the spring. Some of it stayed stone. (−3 body)", "bad");
      }
    },
  },
  {
    world: "shore",
    at: 7,
    jp: "真解",
    wall: "No guardian is seated as a captain without their blade's true release. Past lieutenant, your soul won't carry the weight without it.",
    way: { name: "True Release", jp: "真解", how: "Bring your blade's spirit out into the world and beat it, or make it yield, inside three days. You need its name first (Blade communion).", price: "Its spirit fights at your full strength, and it doesn't hold back." },
    seek: "Call your blade's spirit out for the True Release",
    past: (l) => has(l, "true-release"),
    not: (c) => (has(c.l, "named") ? undefined : "Your blade hasn't told you its name yet (Blade communion)"),
    run: (c) => {
      const r = c.fight(match(c, "your blade's own spirit", 1.08), { lethal: 0.12, title: "True Release: your blade's spirit", formal: true });
      if (r.won && c.l.alive) {
        c.addTrait("true-release");
        c.add("spirit", 8);
        c.log("On the third day your blade's spirit knelt. 'Then call me by my whole name.' You did, and the blade became what it really is: the True Release.", "power");
      } else if (c.l.alive) c.log("Your blade's spirit put you on your back and sat down beside you. 'Not yet.' It will wait.", "bad");
    },
  },
  {
    world: "sands",
    at: 6,
    jp: "塔",
    wall: "The desert lets nobody past master without a spirit bound to them. That's what the old towers are for.",
    way: { name: "Conquer a tower", jp: "塔", how: "Climb one of the old towers, beat what guards it, and bind the spirit at the top into a relic.", price: "Two fights in a row, and towers keep those who fail." },
    seek: "Climb a tower and bind its spirit",
    past: (l) => has(l, "relic"),
    run: (c) => {
      const g = c.fight(match(c, "the tower's guardian", 0.92), { lethal: 0.2, title: "The tower: its guardian" });
      if (!g.won || !c.l.alive) {
        if (c.l.alive) c.log("The guardian threw you back down the stairs. The tower will be there next year.", "bad");
        return;
      }
      const s = c.fight(match(c, "the tower's spirit", 1.05), { lethal: 0.15, title: "The tower: its spirit" });
      if (s.won && c.l.alive) {
        c.addTrait("relic");
        c.learn("relic-partial", 10);
        c.log("At the top of the tower the spirit bowed and folded itself into the ring on your hand. A relic, and the wall gone with it.", "power");
      } else if (c.l.alive) c.log("The spirit wouldn't bow. You came down with nothing but the climb.", "bad");
    },
  },
  {
    world: "tenka",
    at: 9,
    jp: "神気",
    wall: "Mortal ki tops out at the strongest in the universe. Past that, only a god's ki moves.",
    way: { name: "God-ki", jp: "神気", how: "Hold a god's ki: from a god who takes you as a pupil, or by the old ritual, five fighters pouring their ki into one.", price: "The ritual needs four people who'd give you their ki. A god's lessons hurt." },
    seek: "Reach for a god's ki",
    past: (l) => has(l, "god-ki") || has(l, "divine"),
    run: (c) => {
      const l = c.l;
      const close = l.people.filter((p) => p.alive && ["friend", "follower", "partner", "spouse", "sibling"].includes(p.role) && p.bond >= 50).length;
      if (has(l, "god-pupil") ? c.chance(0.35 + l.stats.control / 250) : close >= 4 && c.chance(0.6)) {
        c.addTrait("god-ki");
        c.add("spirit", 10);
        c.log(has(l, "god-pupil") ? "Your god teacher stopped hitting you mid-swing. 'There. Feel that? Keep it.' Your ki went quiet and clear: a god's ki." : "Four of the people closest to you put their hands on your back and gave you their ki. For one night you burned with a god's ki, and in the morning some of it stayed.", "power");
      } else if (!has(l, "god-pupil") && c.chance(0.35)) {
        c.addTrait("god-pupil");
        c.log("A god's attendant sat on a rock and watched you train all day. At sunset: 'Fine. You'll do. Come with me.' You're a god's pupil now.", "power");
      } else c.log(close < 4 && !has(l, "god-pupil") ? `You need four close people (bond 50 or more) for the ritual, or a god's eye. You have ${close}.` : "You reached for it and caught only your own ki.", "bad");
    },
  },
  {
    world: "grey",
    at: 7,
    jp: "纏",
    wall: "'Named' is the Bureau's word for what no ordinary body can be. Past Grade 1, only the Mantle: armour your organ grows from what you've eaten.",
    way: { name: "The Mantle", jp: "纏", how: "Hunt your own kind and feed until your organ grows over you. A human needs the organ first: the Bureau's quiet surgery puts one in.", price: "Each feeding takes a little of who you were. The surgery makes you half of what you hunt." },
    seek: "Hunt your own kind for the Mantle",
    past: (l) => has(l, "mantle"),
    run: (c) => {
      const l = c.l;
      if (!hungryBody(l)) {
        c.ask("wall", "A Bureau surgeon you've never met finds you after a case. 'Grade 1 is as far as a human goes. I can put a Named one's organ into you. You'd be half of what you hunt, and you'd never stop being hungry.'", [
          { id: "take", label: "Take the surgery" },
          { id: "refuse", label: "Stay human" },
        ], { world: "grey" });
        return;
      }
      const r = c.fight(match(c, "a hungry one with a full belly", 1.0, "hungry"), { lethal: 0.25, title: "Feeding on your own kind" });
      if (!r.won || !l.alive) return;
      l.flags["fed-kin"] = (l.flags["fed-kin"] ?? 0) + 1;
      l.stats.mood = clamp(l.stats.mood - 6);
      const need = l.origin === "half" || has(l, "grafted") ? 3 : 5;
      if (l.flags["fed-kin"] >= need && !has(l, "mantle")) {
        c.addTrait("mantle");
        c.learn("mantle", 10);
        c.log("Your organ grew over you like a second skin of red armour, and a voice that wasn't quite yours laughed inside it. The Mantle.", "power");
      } else c.log(`You fed on your own kind (${l.flags["fed-kin"]} of ${need}). Your organ is thickening.`, "bad");
    },
    take: (c) => {
      c.addTrait("grafted");
      c.add("body", 8);
      c.add("spirit", 6);
      c.l.stats.mood = clamp(c.l.stats.mood - 15);
      c.log("You woke up hungry. You'll be hungry for the rest of your life. Now the Mantle can grow on you too.", "power");
    },
  },
  {
    world: "lantern",
    at: 9,
    jp: "鬼",
    wall: "No human body outshines the dawn. Every great hunter in history stopped at the strongest of the Order.",
    way: { name: "Become a demon", jp: "鬼", how: "Only a demon goes further: kneel to the Twilight King and drink his blood, or take a demon's in a wound.", price: "You'll never see the sun again, and the Order will hunt you." },
    seek: "Go looking for the Twilight King",
    past: (l) => has(l, "demon"),
    run: (c) => {
      c.ask("wall", "You went into the mountains on a moonless night, alone. A man in a fine grey suit was waiting by the path, eyes the colour of the last minute of sunset. 'You've stood at the top of the Order for years and gone no further. You never will, as you are. Kneel, and drink.'", [
        { id: "take", label: "Kneel and drink" },
        { id: "refuse", label: "Draw your blade and walk away" },
      ], { world: "lantern" });
    },
    take: (c) => {
      turnDemon(c);
      c.log("His blood burned all the way down. The wall you'd stood against since you were young simply wasn't there any more.", "power");
    },
  },
  {
    world: "capital",
    at: 8,
    jp: "領域",
    wall: "Past clan head, every exorcist and every curse raises a Walled Garden, or stops.",
    way: { name: "Raise your Walled Garden", jp: "領域", how: "Learn the Walled Garden (Powers), then raise it around a real foe until it holds (mastery 30).", price: "A garden that breaks burns out your art for a while: a curse that comes for you is very real." },
    seek: "Raise your Walled Garden around a curse",
    past: (l) => mastery(l, "garden") >= 30,
    not: (c) => (mastery(c.l, "garden") > 0 ? undefined : "Learn the Walled Garden first (Powers)"),
    run: (c) => {
      const r = c.fight(match(c, "a curse with a garden of its own", 1.03, "curse"), { lethal: 0.2, title: "Garden against garden" });
      if (r.won && c.l.alive) {
        const t = c.l.techs.find((x) => x.id === "garden")!;
        t.mastery = Math.min(100, t.mastery + 15);
        if (t.mastery >= 30) c.log("Your garden closed around the curse and held, and inside it you couldn't miss. The wall at clan head was behind you.", "power");
        else c.log(`Your garden held for a moment before it cracked (mastery ${t.mastery} of 30).`, "good");
      } else if (c.l.alive) c.log("Its garden swallowed yours. You got out with your life.", "bad");
    },
  },
  {
    world: "wilds",
    at: 8,
    jp: "誓約",
    wall: "Aura built one exact block at a time stops at triple-star. Past it, only a vow you can't take back.",
    way: { name: "A vow on your life", jp: "誓約", how: "Swear on your own life, out loud, to be strong enough. The aura pays you now; the vow takes the years.", price: "25 years of your life, gone for good." },
    seek: "Swear a vow on your life",
    past: (l) => has(l, "life-vow"),
    run: (c) => {
      c.ask("wall", "You stood at the edge of the map where you'd stood for years, no stronger than the year before. You know the old hunters' answer: a vow on your own life. Say it, and the aura comes. So does the end, sooner.", [
        { id: "take", label: "Swear it (25 years)" },
        { id: "refuse", label: "Not at that price" },
      ], { world: "wilds" });
    },
    take: (c) => {
      c.addTrait("life-vow");
      c.setFlag("lifespan", c.flag("lifespan") - 25);
      c.add("spirit", 10);
      c.log("You said it out loud. Your aura roared up like a fire with the doors flung open, and somewhere far ahead, the end of your life took a step toward you.", "power");
    },
  },
  {
    world: "grimoire",
    at: 8,
    jp: "終頁",
    wall: "Past archmage, the tome itself is the limit: its pages run out.",
    way: { name: "The Last Page", jp: "終頁", how: "Fill your tome to its twelfth page, then open the last one: it opens only when you and the tome agree. A null-born's tome has its own last page, and something sleeps behind it.", price: "What's behind a null-born's last page fights first. A mage's opening can fail." },
    seek: "Open your tome's Last Page",
    past: (l) => has(l, "last-page"),
    not: (c) => {
      const l = c.l;
      if (l.flags.noEnergy) return has(l, "null-blade") ? undefined : "A null-born needs the null blade first";
      if (!has(l, "tome")) return "You have no tome yet";
      const p = Math.min(12, l.flags.tomePages ?? 0);
      return p >= 12 ? undefined : `Your tome has ${p} of 12 pages: fill it first`;
    },
    run: (c) => {
      const l = c.l;
      if (l.flags.noEnergy) {
        const r = c.fight(match(c, "the thing asleep in your tome", 1.1, "devil"), { lethal: 0.2, title: "The Last Page: what sleeps in your tome", formal: true });
        if (r.won && l.alive) {
          c.addTrait("last-page");
          c.log("The thing in your tome lay flat on the page, beaten, and the last page opened on its own. It's yours now, whatever it is.", "power");
        } else if (l.alive) c.log("It went back to sleep, laughing.", "bad");
        return;
      }
      if (c.chance(clamp(0.45 + l.stats.mind / 300 + l.stats.spirit / 400, 0.45, 0.9))) {
        c.addTrait("last-page");
        c.add("spirit", 8);
        c.log("You and your tome agreed on something you'd never said out loud, and the last page opened. A spell nobody has ever cast was written on it.", "power");
      } else c.log("The last page stayed shut. You don't agree yet, you and the tome.", "bad");
    },
  },
  {
    world: "heroes",
    at: 9,
    jp: "継火",
    wall: "A gift goes as far as Number One. The Symbol of every age has carried the Ember.",
    way: { name: "The Ember", jp: "継火", how: "The power handed down a line of heirs. Its holder chooses who's next, and chooses the kind before the strong.", price: "Its holder won't choose someone who's done much harm (karma 25 or more)." },
    seek: "Ask the Ember's holder to choose you",
    past: (l) => has(l, "ember"),
    run: (c) => {
      const k = c.l.karma ?? 0;
      if (k >= 25 && c.chance(0.55)) {
        c.addTrait("ember");
        c.learn("ember", 20);
        c.log("The old holder put a hand on your shoulder and a hair in your hand. 'Eat it. It's yours now.' It burned like a sun all the way down: the Ember.", "power");
      } else c.log(k < 25 ? "The holder watched you for a day and walked on. They want someone kinder." : "The holder said 'Not yet.' Ask again.", "bad");
    },
  },
];

export const wallOf = (w: WorldId) => WALLS.find((x) => x.world === w);

/** Past the wall: by its way, or because nothing in a world holds the divine or one who breached its ceiling. */
export function pastWall(l: Life): boolean {
  const x = wallOf(l.world);
  if (!x) return true;
  return x.past(l) || has(l, "divine") || !!l.abilities?.some((a) => a.id === "unceilinged");
}

/** The highest rung your power can reach in this world: its wall, until you're past it (11 means no wall). */
export const wallCap = (l: Life): number => (pastWall(l) ? 11 : (wallOf(l.world)?.at ?? 11));

/** At the wall: as strong as it lets you be. */
export const atWall = (l: Life, tier: number) => !pastWall(l) && tier >= (wallOf(l.world)?.at ?? 99);

/**
 * Why a power level isn't yours yet, the way the Life page counts it ("power 6 of 10"), and, since 0.40, when it's
 * above your world's wall, that the wall is what's in the way and how past it: the goal bots found an order's seat
 * asking for power 7 in the Sand Kingdoms, whose wall holds everyone at 6, without a word about the wall.
 */
export function powerNeed(c: Ctx, n: number, what = "Needs"): string {
  const t = c.tier();
  const x = wallOf(c.w.id);
  const wall = x && !pastWall(c.l) && n > x.at ? `: this world's wall holds you at ${x.at} until you ${x.seek.charAt(0).toLowerCase()}${x.seek.slice(1)} (Powers tab)` : "";
  return `${what} power ${n} of 10 (you're ${Math.min(t, 10)})${wall}`;
}

/** The question a way asks (the Lantern King's blood, the Bureau's surgery, a vow on your life). */
export const WALL_EVENT: LifeEvent = {
  id: "wall",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    {
      id: "take",
      label: "Take it",
      run: (c) => {
        const x = wallOf((c.data.world as WorldId) ?? c.w.id);
        x?.take?.(c);
      },
    },
    { id: "refuse", label: "Not at that price", run: (c) => c.log("You turned it down. The wall is still there.") },
  ],
};

/** Seeking the way past, on the Powers tab, once you're within a rung of the wall. */
export function wallActions(c: Ctx, tier: number): ActionDef[] {
  const l = c.l;
  const x = wallOf(c.w.id);
  if (!x || pastWall(l)) return [];
  return [
    {
      id: "way:seek",
      group: "powers",
      label: x.seek,
      blurb: `${x.wall} The one way past: ${x.way.how} Its price: ${x.way.price}`,
      cost: 2,
      can: () => {
        if (tier < x.at - 1) return `Not until you're near the wall (power ${x.at - 1} of 10)`;
        if (l.flags.wallTry === c.year) return "Once a year";
        return x.not?.(c) ?? true;
      },
      run: (c) => {
        c.l.flags.wallTry = c.year;
        c.l.flags.wallTries = (c.l.flags.wallTries ?? 0) + 1;
        x.run(c);
      },
    },
  ];
}
