// Kakusei Life: towns of their own (since 0.30). Until now every town in every
// world offered the same six services (library, shop, engraver, shrine, arena,
// trainer), so a world felt like a shop with people in it. Now every place has
// one thing to do that only that world has: run the cedar tops in the Hidden
// Valleys, stand in the Sun Pit, guide a newly arrived soul off the Pale Shore's
// ferry, copy a spell page in the Royal Library. Once a year a place, at its own
// odds (by the stat it tests), with what it gives said up front.
//
// Every name and doing here is Kakusei's own.
import { clamp, type Ctx, type Life, type SenseId, type SkillId, type StatId, type WorldId } from "./core.ts";
import { karma } from "./karma.ts";
import { learnMove } from "./moves.ts";
import { addMerit } from "./orders.ts";

export type TownTest = "body" | "mind" | "spirit" | "control" | "charm" | SenseId;

export type TownGift =
  | { k: "stat"; stat: Exclude<StatId, "health" | "mood">; n: number }
  | { k: "sense"; sense: SenseId; n: number }
  | { k: "money"; n: number }
  | { k: "health"; n: number }
  | { k: "mood"; n: number }
  | { k: "karma"; n: number }
  /** Practice on the world art you're least far along with. */
  | { k: "tech" }
  | { k: "skill"; id: SkillId; n: number }
  | { k: "friend" }
  /** Standing with your order, if you're in one (orders.ts). */
  | { k: "merit"; n: number };

export interface TownWay {
  world: WorldId;
  place: string;
  name: string;
  jp: string;
  blurb: string;
  test: TownTest;
  age: number;
  gives: TownGift[];
  win: string;
  miss: string;
  /** Health a miss costs. */
  hurt?: number;
}

const T = (world: WorldId, place: string, name: string, jp: string, test: TownTest, age: number, blurb: string, gives: TownGift[], win: string, miss: string, hurt?: number): TownWay => ({
  world,
  place,
  name,
  jp,
  blurb,
  test,
  age,
  gives,
  win,
  miss,
  ...(hurt ? { hurt } : {}),
});
const st = (stat: Exclude<StatId, "health" | "mood">, n: number): TownGift => ({ k: "stat", stat, n });
const se = (sense: SenseId, n: number): TownGift => ({ k: "sense", sense, n });
const sk = (id: SkillId, n: number): TownGift => ({ k: "skill", id, n });
const money = (n: number): TownGift => ({ k: "money", n });
const tech: TownGift = { k: "tech" };
const friend: TownGift = { k: "friend" };
const merit = (n: number): TownGift => ({ k: "merit", n });
const kar = (n: number): TownGift => ({ k: "karma", n });
const mood = (n: number): TownGift => ({ k: "mood", n });
const health = (n: number): TownGift => ({ k: "health", n });

export const TOWN_WAYS: TownWay[] = [
  // The Hidden Valleys
  T("valleys", "mistfall", "Run the cedar tops", "杉", "body", 8, "Leap from cedar to cedar through the dawn mist, end to end, without touching the ground.", [st("body", 3), se("touch", 2)], "You ran the cedar tops end to end and never touched the ground.", "You slipped in the mist and caught a branch with your chin.", 6),
  T("valleys", "cedar-pass", "Carry a sealed message over the pass", "伝", "control", 12, "A courier's run past the border watchers, with your Vein drawn in so tight nobody feels you go by.", [money(25), sk("stillness", 2), merit(1)], "The message crossed the pass and nobody felt you pass.", "A watcher felt your Vein flicker and you had to run the long way round."),
  T("valleys", "ink-archive", "Copy a sealing script", "写", "control", 10, "Copy an old seal stroke for stroke. A wrong stroke burns the page, and your fingers.", [st("control", 3), tech], "The copied seal held when you tried it.", "A stroke went wrong and the page went up in your hands.", 4),
  T("valleys", "river-market", "Haggle with the river traders", "値", "charm", 8, "The boat traders sell everything and lie about all of it. Get a fair price.", [money(30), friend], "You got a fair price, and a trader who likes you.", "You paid double and they laughed all the way downriver."),
  T("valleys", "ash-hollow", "Keep vigil at the burned gate", "灰", "spirit", 12, "Read every name carved on the burned clan's gate, and sit with them through the night.", [st("spirit", 4), kar(3)], "By dawn you knew every name, and something in the ashes knew yours.", "You fell asleep before the last names. It felt like a failing."),
  // The Pale Shore
  T("shore", "outer-districts", "Settle a street quarrel", "諍", "charm", 10, "Two families are about to come to blows over a well. Talk them down.", [st("charm", 3), kar(2), friend], "They shook hands, and one of them owes you a meal.", "They came to blows anyway, and you caught one."),
  T("shore", "academy", "Kneel through the soul-weight drill", "圧", "spirit", 10, "Kneel while the instructors bear down on you with the weight of their souls. Don't fall.", [st("spirit", 3), sk("pain", 2), tech], "You were still kneeling when the bell rang.", "You went flat on the floor and the instructors sighed.", 5),
  T("shore", "court", "Petition a great house", "嘆", "charm", 15, "Stand in the High Court and ask a great house for its favour. They hear a hundred petitions a day.", [money(40), merit(2)], "The house's steward wrote your name in the book.", "The steward never looked up."),
  T("shore", "ferry", "Guide a newcomer soul", "導", "mind", 8, "A soul just off the ferry doesn't know it's dead. Walk with it to the districts and help it understand.", [kar(4), mood(6), friend], "It understood by the time you reached the districts, and thanked you.", "It ran from you into the reeds, and you lost it."),
  T("shore", "sunken-archive", "Read by lake-light", "沈", "mind", 12, "The archive is under the lake. Read the drowned records by the green light that comes down through the water.", [st("mind", 4), tech], "You read a whole shelf before your breath ran out.", "The light moved on before you'd read a page."),
  // The Sand Kingdoms
  T("sands", "bazaar", "Run a stall for a day", "商", "charm", 10, "Borrow a stall in the Grand Bazaar and sell from dawn to dusk.", [money(45)], "You sold out before the noon prayers.", "You sold three things, and one of them was the stall's awning."),
  T("sands", "oasis", "Draw the deep well with motes", "汲", "control", 8, "Lift water from the oasis's deepest well with your motes alone, not a drop spilled.", [st("control", 3), health(6)], "A full bucket came up the shaft without a drop spilled.", "The bucket fell, and you heard it hit the bottom a long time later."),
  T("sands", "glass-library", "Read the glass at noon", "硝", "mind", 12, "The books here are sheets of glass, readable only when the noon sun goes straight through them.", [st("mind", 3), tech], "You caught the noon sun just right and read a whole pane.", "A cloud went over at noon. There's always tomorrow."),
  T("sands", "sun-pit", "Stand in the Sun Pit", "陽", "body", 12, "Stand barefoot on the noon sand at the bottom of the pit, as long as you can.", [st("body", 3), sk("pain", 3)], "You stood until the shadows came back.", "You lasted a minute, and your feet will remember it a week.", 8),
  T("sands", "buried-city", "Dig out a buried hall", "掘", "body", 14, "Clear a hall of the Buried City with your hands and a shovel. Whatever's in it is yours.", [money(70), se("touch", 2)], "Under the sand: a hall of old coins and a lamp that still worked.", "The sand slid back in as fast as you dug it out.", 4),
  // Tenka
  T("tenka", "farm-village", "Pull the plough yourself", "耕", "body", 6, "The ox is old. Pull the plough across the whole field yourself.", [st("body", 4), mood(3)], "The whole field, and the ox watched you do it.", "You got halfway and lay down in the furrow."),
  T("tenka", "dojo-hill", "Carry water up the thousand steps", "段", "body", 8, "Two full buckets, a thousand steps up Dojo Hill, without spilling.", [st("body", 3), sk("breath", 2)], "Both buckets full at the top.", "You arrived with two empty buckets and wet trousers."),
  T("tenka", "west-capital", "Spar in a street ring", "街", "body", 10, "Jade Gate City's corners have chalk rings, and someone is always waiting in one.", [sk("fightiq", 3), money(15)], "You held the ring all afternoon.", "Out of the ring in one move. The crowd enjoyed it.", 5),
  T("tenka", "tournament", "Fight the open qualifiers", "予", "spirit", 12, "Anyone can try for a place in the great tournament. Most go home by noon.", [sk("fightiq", 2), money(40), merit(2)], "You made it through the qualifiers. Your name is on the board.", "Out in the second round, to someone half your size.", 6),
  T("tenka", "hermit-isle", "Sit beneath the cloud bell", "鐘", "spirit", 10, "Sit under the monastery's great bell, and keep your ki still while it rings.", [st("spirit", 4), sk("stillness", 2), tech], "The bell rang nine times and your ki never moved.", "On the first ring your ki jumped like a startled cat."),
  // Grey City
  T("grey", "ward-twenty", "Walk the canal night patrol", "巡", "eyes", 12, "Walk Canal Row from dusk to dawn and see what moves in the dark before it sees you.", [se("eyes", 2), kar(2)], "You saw it first, and so it went elsewhere.", "Something followed you home. It didn't come in.", 5),
  T("grey", "bureau", "File the night's incident reports", "記", "mind", 14, "The Bureau runs on paper. Sort the night's reports before the day shift comes in.", [st("mind", 3), money(25), merit(1)], "Every report filed, and one of them didn't add up. You flagged it.", "The day shift found you asleep on the pile."),
  T("grey", "old-cafe", "Serve the mission's soup line", "施", "charm", 8, "The Lamplit Mission feeds anyone, human or hungry, no questions. Serve the line.", [kar(4), mood(4), friend], "Three hundred bowls, and someone you fed remembers your face.", "You dropped the pot. They fed everyone anyway."),
  T("grey", "ring", "Bet on yourself in the Underground Ring", "賭", "body", 15, "Put your own money down on your own name, then win.", [money(60), sk("pain", 2)], "You won, and so did your money.", "You lost, and so did your money.", 10),
  T("grey", "sealed-stacks", "Read a sealed case file", "封", "mind", 14, "The files in the sealed stacks were closed for a reason. Read one anyway.", [st("mind", 3), tech], "Now you know why it was sealed.", "The words wouldn't hold still long enough to read."),
  // The Lantern Mountains
  T("lantern", "charcoal-village", "Haul charcoal down the mountain", "炭", "body", 8, "A full load of charcoal down the mountain path before dark, breathing the way the old haulers do.", [st("body", 3), sk("breath", 2)], "Down by dusk, and not even winded.", "You slid the last mile on your back, and the charcoal with you.", 4),
  T("lantern", "order-estate", "Breathe through the long drill", "息", "control", 10, "Hold one breath through the whole of the order's long drill, form to form.", [st("control", 3), sk("breath", 3), tech], "One breath, every form.", "You gasped at the fourth form, and so did your instructor."),
  T("lantern", "smith-village", "Work the bellows for a blade", "鍛", "body", 10, "Bellforge's smiths need someone to keep the fire at sword heat all day.", [st("body", 2), money(20), friend], "The blade came out singing, and the smith let you hold it.", "The fire cooled at the wrong moment and the smith said a word."),
  T("lantern", "night-market", "Hang lanterns along the night road", "灯", "charm", 8, "Light the lanterns along the road out of the night market, so the lost can find their way.", [kar(3), mood(4)], "Every lantern lit. A child followed the line home.", "The wind put out half of them behind you."),
  T("lantern", "fire-shrine", "Keep the kiln fire till dawn", "窯", "spirit", 12, "The Kiln Shrine's fire has burned for six hundred years. Keep it one night.", [st("spirit", 4), tech], "At dawn the priest found the fire high and you awake.", "It burned low around the third hour. The priest relit it without a word."),
  // The Cursed Capital
  T("capital", "old-streets", "Clear a back-street haunting", "祓", "spirit", 12, "Something made of old malice lives in a back street. The neighbours will pay to have it gone.", [st("spirit", 2), money(30), kar(2)], "It's gone, and the street sleeps.", "It's still there, and now it knows you.", 6),
  T("capital", "school", "Sit the malice-control exam", "試", "control", 12, "Hold your malice at exactly the weight the examiner names, then change it on their word.", [st("control", 4), merit(2), tech], "Every weight, on the word.", "Your malice spiked and the examiner's tea boiled."),
  T("capital", "clan-compound", "Kneel before the clan elders", "跪", "charm", 14, "The old clans' elders receive visitors once a season. Kneel well and say little.", [st("charm", 2), money(35)], "One elder nodded, which is everything.", "You said one word too many."),
  T("capital", "alley-duels", "Answer an alley challenge", "挑", "body", 14, "A chalk mark on your door means someone wants a duel in the alley at midnight.", [sk("fightiq", 3)], "You won, and nobody marks your door now.", "You lost, and someone else marked your door.", 8),
  T("capital", "grudge-vault", "Count the vault's grudges", "怨", "mind", 15, "Walk the Grudge Vault and count the grudges sealed in it, without letting one speak to you.", [st("spirit", 3), st("mind", 2), tech], "You counted them all, and none of them spoke.", "One spoke. You'll hear it for a while.", 5),
  // The Wilds
  T("wilds", "farm-town", "Clear the fields of pests", "害", "body", 8, "Something big has been eating the harvest. Find it and drive it off.", [st("body", 2), money(20)], "It won't be back.", "It ate your lunch too.", 4),
  T("wilds", "guild-hall", "Take a bounty off the board", "賞", "nose", 12, "Pick a small bounty off the Hunter's Guild board and track it down by its trail.", [money(50), se("nose", 2), merit(1)], "Bounty in, coin out.", "The trail went cold in the rain."),
  T("wilds", "port", "Haul nets with the dockhands", "網", "body", 10, "Pull the morning nets with the harbour crews, all hands on one rope.", [st("body", 3), friend], "The biggest catch of the month, and a crew that wants you back.", "You fell in. The crew pulled you out with the fish."),
  T("wilds", "sky-arena", "Climb down the pit wall", "崖", "body", 12, "Climb down the Cliff Pits' wall to the fighting floor without the rope.", [st("body", 3), sk("fightiq", 2)], "Down without the rope, and the crowd noticed.", "You took the last ten feet faster than you meant to.", 8),
  T("wilds", "dark-shore", "Listen to the fog", "霧", "ears", 12, "Stand on the Fog Coast and listen to what moves in the fog, without going in after it.", [se("ears", 3), st("spirit", 2)], "You heard it breathing, and it never knew.", "You heard nothing but your own heart."),
  // The Tome Kingdom
  T("grimoire", "market-town", "Sell charms at the chapel fair", "市", "charm", 8, "Little luck-charms you made yourself, sold at the chapel fair.", [money(30), friend], "Sold out, and the priest bought two.", "You sold one, to your mother."),
  T("grimoire", "royal-library", "Copy a spell page", "頁", "control", 10, "Copy a spell from the Royal Library's open shelves into a blank book, in mana-ink, without a blot.", [st("control", 2), st("mind", 2), tech], "Not a blot. The page glowed for a second when you finished.", "A blot on the last line, and the page went dark."),
  T("grimoire", "barracks", "Drill with a squad's line", "列", "body", 12, "Squads let anyone drill in the back of the line. Keep up.", [st("body", 3), merit(2)], "You kept up, and a squad captain asked your name.", "You fell out of the line on the second lap.", 4),
  T("grimoire", "rune-street", "Grind rune ink for the engravers", "墨", "control", 10, "Rune ink has to be ground with a steady flow of mana or it spoils.", [st("control", 3), money(15)], "A whole pot of good ink, and paid for it.", "The ink spoiled grey. The engraver was kind about it."),
  T("grimoire", "forbidden-stacks", "Read what reads you back", "禁", "mind", 14, "The books in the Forbidden Stacks read their readers. Read one before it finishes reading you.", [st("mind", 4), st("spirit", 2)], "You finished first.", "It finished first. You'll have a headache for days.", 6),
  // Hero City
  T("heroes", "downtown", "Help through the morning rush", "助", "charm", 8, "Downtown at eight: lost tourists, stuck lifts, a cat on a signal. Help with all of it.", [kar(3), friend], "A hundred small rescues by nine o'clock.", "You got stuck in a lift yourself."),
  T("heroes", "academy", "Run the rescue drill", "救", "body", 12, "The Guardian School's drill: get six dummies out of a burning hall before the timer.", [st("body", 2), sk("fightiq", 2), merit(2)], "All six out with time to spare.", "Four out of six. The teacher wrote something down.", 4),
  T("heroes", "agency-row", "Shadow an agency patrol", "随", "eyes", 12, "Follow a hero agency's patrol and watch how they see trouble coming.", [se("eyes", 2), money(20)], "You spotted the pickpocket before the pros did.", "You lost them in the crowd in five minutes."),
  T("heroes", "tech-district", "Test a support-gear prototype", "器", "mind", 14, "A workshop needs someone to try a new piece of gear and say exactly what it does wrong.", [st("mind", 3), money(25)], "Your notes went straight into the next version.", "It did something wrong before you could write it down.", 5),
  T("heroes", "collector-vault", "Read the ledger of debts", "帳", "mind", 15, "The pawnbroker's ledger lists who owes what, and some of the debts are powers.", [st("mind", 3), tech], "Now you know who owes the pawnbroker what.", "The pawnbroker took the ledger back before you got far."),
];

export const townKey = (world: WorldId, place: string) => `${world}/${place}`;
const BY_KEY = new Map(TOWN_WAYS.map((t) => [townKey(t.world, t.place), t]));
export const townWay = (world: WorldId, place: string) => BY_KEY.get(townKey(world, place));

/** The stat (or sense) a doing tests, as a number. */
export function townStat(l: Life, test: TownTest): number {
  return test === "nose" || test === "ears" || test === "eyes" || test === "touch" ? l.senses[test] : l.stats[test];
}

/** Since 0.30: a third of the way in at nothing, 9 in 10 at the top. */
export const TOWN_ODDS = (stat: number) => clamp(0.3 + stat / 160, 0.3, 0.9);

export const townDone = (l: Life, t: TownWay) => l.flags[`town:${townKey(t.world, t.place)}`] === l.birthYear + l.age;

const TEST_NAME: Record<TownTest, string> = { body: "body", mind: "mind", spirit: "spirit", control: "control", charm: "charm", eyes: "eyes", ears: "ears", nose: "nose", touch: "touch" };
export const townTestName = (test: TownTest, energy: string) => (test === "spirit" ? energy : TEST_NAME[test]);

/** What a doing gives, in words, for its button. */
export function townGives(t: TownWay, energy: string, currency: string): string {
  return t.gives
    .map((g) => {
      switch (g.k) {
        case "stat":
          return `${g.stat === "spirit" ? energy : g.stat} +${g.n}`;
        case "sense":
          return `${g.sense} +${g.n}`;
        case "money":
          return `${g.n} ${currency}`;
        case "health":
          return `${g.n} health`;
        case "mood":
          return `mood +${g.n}`;
        case "karma":
          return `karma +${g.n}`;
        case "tech":
          return "practice on a world art";
        case "skill":
          return `${SKILL_NAME[g.id]} +${g.n}`;
        case "friend":
          return "maybe a friend";
        case "merit":
          return `order merit +${g.n}`;
      }
    })
    .join(", ");
}

const SKILL_NAME: Record<SkillId, string> = { weights: "weights", shift: "shifting", breath: "breathing", stillness: "stillness", study: "study", fightiq: "fight sense", pain: "pain", eye: "eye" };

/** Do it: at its odds, the gifts; a miss gives a third of the stat, sense and skill gains, and may hurt. */
export function doTown(c: Ctx, t: TownWay): boolean {
  const { l } = c;
  l.flags[`town:${townKey(t.world, t.place)}`] = l.birthYear + l.age;
  const ok = c.chance(TOWN_ODDS(townStat(l, t.test)));
  const share = ok ? 1 : 1 / 3;
  for (const g of t.gives) {
    switch (g.k) {
      case "stat":
        c.gain(g.stat, g.n * share);
        break;
      case "sense":
        l.senses[g.sense] = clamp(l.senses[g.sense] + g.n * share);
        break;
      case "skill":
        c.skill(g.id, g.n * share);
        break;
      case "money":
        if (ok) l.money += g.n;
        break;
      case "health":
        if (ok) l.stats.health = clamp(l.stats.health + g.n);
        break;
      case "mood":
        if (ok) l.stats.mood = clamp(l.stats.mood + g.n);
        break;
      case "karma":
        if (ok) karma(c, g.n);
        break;
      case "tech": {
        const learning = l.techs.filter((x) => x.mastery < 100 && c.w.techs.some((d) => d.id === x.id)).sort((a, b) => a.mastery - b.mastery)[0];
        if (learning) c.practise(learning.id, ok ? 10 : 4);
        break;
      }
      case "friend":
        if (ok && c.chance(0.35)) c.addPerson("friend");
        break;
      case "merit":
        if (ok) addMerit(c, g.n, learnMove);
        break;
    }
  }
  if (!ok && t.hurt) l.stats.health = clamp(l.stats.health - t.hurt);
  c.log(`${t.name}: ${ok ? t.win : t.miss}`, ok ? "good" : "bad");
  return ok;
}
