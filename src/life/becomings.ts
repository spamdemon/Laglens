/**
 * Becomings (since 0.34): each world's own kind to become, the way that world's story tells it, with its head as
 * a person you live with. The Lantern Era's demons all answer to the Twilight King; the Grey City's masked to the
 * Mother of Masks; the Cursed Capital's grudges to the Grudge Emperor; and so on, one head in every world with four
 * ranks under them.
 *
 * Ways in: the head calls you (comes in person, and asks); you're turned the world's own way (a Lantern demon's
 * blood in a wound); you're born to it (the Marked birth, or now and then by chance). Then you live with them:
 * summons to serve, audiences, three scenes of the head's own story, a trial for every rank and a price at every
 * rank. Strong enough, face the head, as one of them or as the one who hunts them: take the power and you're the
 * head of your kind, or end it. You can also break with them and go your own way, hunted.
 *
 * Every name here is Kakusei's own. Ask sees the world, the rank and how you came to it, never a head's name.
 */
import type { ActionDef, Ctx, Foe, Life, LifeEvent, Person, WorldId } from "./core.ts";
import { clamp } from "./core.ts";
import { karma } from "./karma.ts";
import { universal } from "./engine.ts";
import { noteChron } from "./chronicle.ts";
import { turnDemon } from "./worlds/lantern.ts";
import { powerNeed } from "./walls.ts";

/** "a" or "an" before a rank name (since 0.35.2: "a Ember sent by…"). */
const an = (w: string) => `${/^[aeiou]/i.test(w) ? "an" : "a"} ${w}`;

export interface Becoming {
  world: WorldId;
  /** The kind, as its world says it: "the Twilight King's demons". */
  kind: string;
  jp: string;
  lord: { name: string; title: string; jp: string; gender: "f" | "m"; age: number };
  /** Four ranks under the head. */
  ranks: [string, string, string, string];
  /** What every one of the kind or a hunter of them is called in a fight: "a demon", "a Lantern hunter". */
  foeKind: string;
  hunters: string;
  /** Already of the kind by the world's own way (and, when bound, the head's at once). */
  of?: (l: Life) => boolean;
  bound?: boolean;
  /** What joining does by the world's own lore: a human who kneels to the Twilight King is made a demon. */
  join?: (c: Ctx) => void;
  /** When the head dies, every one of the kind dies with them (the Lantern Era). */
  endsKind?: boolean;
  call: string;
  born: string;
  summons: { text: string; foe: string }[];
  /** The price of each rank, in the world's words. What it costs in numbers is PRICE_FX. */
  price: [string, string, string, string];
  scenes: { text: string; loyal: string; defy: string }[];
  take: string;
  end: string;
}

const demon = (l: Life) => l.traits.includes("demon");
const hungry = (l: Life) => l.race === "hungry" || l.origin === "hungerborn" || l.origin === "half";

export const BECOMINGS: Becoming[] = [
  {
    world: "lantern",
    kind: "the Twilight King's demons",
    jp: "鬼",
    lord: { name: "Sōen", title: "the Twilight King", jp: "黄昏王", gender: "m", age: 1000 },
    ranks: ["Unranked demon", "Lesser Bell", "Greater Bell", "First Bell"],
    foeKind: "demon",
    hunters: "a Lantern hunter",
    of: demon,
    bound: true,
    join: (c) => {
      if (!demon(c.l)) turnDemon(c);
    },
    endsKind: true,
    call: "A man in a fine grey suit was waiting under the gas lamp by your door, and his eyes were the colour of the last minute of sunset. 'Sōen,' he said, as if you should know it. 'Your blood would sing. Kneel, and I'll give you nights without end.'",
    born: "Your mother was bitten while she carried you, and lived. You were born with eyes that shine in the dark, and a hunger bread never touches: one of the Twilight King's demons from your first night.",
    summons: [
      { text: "Sōen wants a Lantern hunter's lantern brought to him, with the hunter.", foe: "a Lantern hunter" },
      { text: "Sōen has heard of a forge whose fire is older than the Order. He wants it found and put out.", foe: "the forge's last smith" },
      { text: "A Bell has failed Sōen. He wants you to take her place on the night watch, and she won't go quietly.", foe: "a Bell who failed him" },
    ],
    price: [
      "The sun is death to you now, and he hears every thought you have.",
      "You eat what demons eat.",
      "His blood runs thicker in you; you stop going home.",
      "The Order knows your face. Its best hunters come for a First Bell.",
    ],
    scenes: [
      { text: "Sōen keeps a house of paper lanterns in the city and lights one for every demon he's made. He walked you down the rows to yours.", loyal: "Thank him", defy: "Ask how many he's put out" },
      { text: "Sōen made the Bells kneel in a ring and asked each one why they deserve to live. Then he asked you.", loyal: "'Because I'll never fail you'", defy: "'Because you need me'" },
      { text: "Late one night Sōen told you what he's afraid of: a sunrise he can't hide from. He has never told anyone.", loyal: "Promise to find him a way", defy: "Remember it" },
    ],
    take: "His blood came into you as he died, all of it. Every demon in the land felt the night change hands: you are the Twilight King now.",
    end: "His blood stopped in every demon in the land at once.",
  },
  {
    world: "grey",
    kind: "the masked of the underground",
    jp: "面",
    lord: { name: "Rokujō", title: "Mother of Masks", jp: "面母", gender: "f", age: 140 },
    ranks: ["Stray", "Masked", "Ring-Holder", "Crowned"],
    foeKind: "hungry",
    hunters: "a Bureau squad",
    of: hungry,
    join: (c) => {
      if (!hungry(c.l)) {
        c.l.origin = "half";
        c.setFlag("hunger", 40);
        if (c.l.path?.id === "bureau") c.l.path = null;
      }
    },
    call: "A woman in a porcelain mask sat down across from you in an all-night café and slid a mask over the table: yours. She makes one for everyone who's going to matter, she said. 'Rokujō. Wear it, and the underground is your family.'",
    born: "You were born hungry, and the night you were born a porcelain mask in your size was left on the doorstep. Rokujō makes one for every child of the underground who's going to matter.",
    summons: [
      { text: "A Bureau investigator has been asking about masks. Rokujō wants him to stop asking.", foe: "a Bureau investigator" },
      { text: "A gang that won't wear masks is feeding in the 20th ward. Rokujō wants the ward back.", foe: "the maskless gang's leader" },
      { text: "Rokujō wants a mask back from a dead investigator's locker, and the locker is in the Bureau.", foe: "a Bureau squad" },
    ],
    price: [
      "The hunger: you eat what the hungry eat, or you starve.",
      "You wear the mask everywhere; strangers flinch.",
      "Old friends don't know you any more.",
      "The Bureau has your mask's design on file.",
    ],
    scenes: [
      { text: "Rokujō took off her mask for you. Under it was another mask, and under that one, she said, is a face nobody gets to see.", loyal: "Don't ask", defy: "Ask whose face it was" },
      { text: "Rokujō asked you to name your mask. Whatever you call it is what the whole underground will call you.", loyal: "Let her name it", defy: "Name it yourself" },
      { text: "Rokujō told you who made her: a human doctor, forty years ago, who sewed a hungry one's organ into a dying girl. She asked if you'd forgive him.", loyal: "'Never'", defy: "'He gave you a life'" },
    ],
    take: "Her masks came off one by one as she fell, and the last one fit you. Every mask in the city answers to you now.",
    end: "Her masks broke, every one. The underground has no mother now.",
  },
  {
    world: "capital",
    kind: "the Grudge Emperor's curse-sworn",
    jp: "禍",
    lord: { name: "Magatsu", title: "the Grudge Emperor", jp: "禍帝", gender: "m", age: 1000 },
    ranks: ["Smoke", "Ember", "Wildfire", "Calamity"],
    foeKind: "curse",
    hunters: "a team of court exorcists",
    call: "A curse wearing a nobleman's face from a thousand years ago bowed to you on a train platform. Nobody else could see it. 'Magatsu. Your fear is beautiful. Feed it to me, and I'll make it burn.'",
    born: "Your mother was cursed while she carried you. The curse was born with you, folded into your own shadow, and it already knows its master's name.",
    summons: [
      { text: "Magatsu wants an exorcist's inborn art brought to him, with the exorcist.", foe: "a court exorcist" },
      { text: "A high school is full of fear at exam time. Magatsu wants it harvested, and the school's exorcist is in the way.", foe: "the school's exorcist" },
      { text: "Magatsu wants a sealed shrine opened: something of his sleeps there, and its warden is awake.", foe: "the shrine's warden" },
    ],
    price: [
      "Curses see you as one of them; exorcists see a traitor.",
      "You feed him your fear.",
      "Your shadow moves when you don't, and your family has seen it.",
      "The court sends its strongest exorcists after a Calamity.",
    ],
    scenes: [
      { text: "Magatsu took you to the place he was born: a palace burned down a thousand years ago, still burning, very quietly, under the city.", loyal: "Kneel in the ash", defy: "Ask who burned it" },
      { text: "Magatsu asked what you fear most, and listened to the answer as if it were music.", loyal: "Tell him the truth", defy: "Lie" },
      { text: "Magatsu said he'll have a body again soon, and asked you to help him choose it.", loyal: "Help him choose", defy: "Choose one he'll hate" },
    ],
    take: "The Grudge Emperor came apart into a thousand years of fear, and you breathed it in. Every curse in the Capital turned to look at you.",
    end: "A thousand years of grudges went out like a candle.",
  },
  {
    world: "valleys",
    kind: "the Ember Wolf's pack",
    jp: "燼",
    lord: { name: "Kagaribi", title: "the Ember Wolf", jp: "篝火", gender: "m", age: 900 },
    ranks: ["Marked", "Bonded", "Kindled", "Beast-Lord"],
    foeKind: "shinobi",
    hunters: "a hidden village's hunter squad",
    call: "A wolf made of live coals walked out of the bonfire at the village festival, and nobody but you saw it. 'Kagaribi. The villages chained my brothers into children. Carry my ember instead, and nothing will ever chain you.'",
    born: "You were born in the night the festival fire jumped its ring, and there's a coal-red mark on your shoulder that never cools. The Ember Wolf knows its own.",
    summons: [
      { text: "Kagaribi wants a bound beast set free from the shinobi who carries it.", foe: "a beast's carrier" },
      { text: "A village Elder has been hunting the pack. Kagaribi wants the Elder to see the fire first.", foe: "a village Elder" },
      { text: "Kagaribi wants the scroll that holds a binding seal burned, and the archive's guards won't let it.", foe: "the archive's guard captain" },
    ],
    price: [
      "Your energy runs hot; every sensor in the valleys feels you coming.",
      "Embers under your skin; the cold hurts.",
      "Your village names you a rogue.",
      "Every hidden village hunts a Beast-Lord.",
    ],
    scenes: [
      { text: "Kagaribi showed you the other great beasts from a ridge, each one bound inside a child in a village below.", loyal: "Swear to free them", defy: "Say the children didn't choose either" },
      { text: "Kagaribi let you sleep in its fire. You dreamed its memories: the valleys before the villages.", loyal: "Stay in the dream", defy: "Wake yourself" },
      { text: "Kagaribi told you the one seal that could bind it, and why no one has ever finished writing it.", loyal: "Burn the knowledge", defy: "Remember it" },
    ],
    take: "The Ember Wolf burned out into you. Your shadow has a wolf's ears now, and every great beast in the valleys howled.",
    end: "The Ember Wolf went out like a festival fire at dawn.",
  },
  {
    world: "shore",
    kind: "the Drowned",
    jp: "溺",
    lord: { name: "Kurozuna", title: "the Drowned Sovereign", jp: "黒砂", gender: "f", age: 1200 },
    ranks: ["Pale", "Masked", "Deep-Masked", "Sovereign's Hand"],
    foeKind: "wraith",
    hunters: "a guardian squad",
    call: "The tide went out further than it ever has, and a city was standing on the sea floor. A woman of black sand on a throne of drowned ships said your name. 'Kurozuna. The guardians cut down what they don't understand. Come down, and understand.'",
    born: "You came to the Shore with sea water in your lungs and a pale mask already half-grown over one eye. The Drowned knew you before the guardians did.",
    summons: [
      { text: "Kurozuna wants a guardian captain brought down to the sea floor, alive.", foe: "a guardian captain" },
      { text: "Kurozuna wants a tide of wraiths led against the city wall, and pulled back before dawn.", foe: "the wall's watch" },
      { text: "Kurozuna wants the guardian who drowned her city found, and told her name.", foe: "an old guardian lieutenant" },
    ],
    price: [
      "The sea is in you: guardian blades cut you deeper.",
      "Your mask grows a little further over your face every year.",
      "The guardian halls list you as a wraith.",
      "Every captain on the Shore wants a Hand's mask.",
    ],
    scenes: [
      { text: "Kurozuna walked you through her drowned city, street by street, and named everyone who died in it.", loyal: "Listen to every name", defy: "Ask why she let it drown" },
      { text: "Kurozuna asked you to put on a deeper mask. Underneath, she said, you'll hear the sea think.", loyal: "Put it on", defy: "Not yet" },
      { text: "Kurozuna told you the one blade that can cut black sand, and which hall keeps it.", loyal: "Swear to keep it from them", defy: "Remember it" },
    ],
    take: "Black sand poured into your mask and set. The tide is yours: the Drowned rise when you call.",
    end: "The black sand ran back into the sea, and the drowned city sank for good.",
  },
  {
    world: "sands",
    kind: "the Black Lamp's fallen",
    jp: "灯",
    lord: { name: "Ashtal", title: "the Black Lamp", jp: "黒灯", gender: "m", age: 800 },
    ranks: ["Lamp-bound", "Tower-born", "Flame-crowned", "the Lamp's Hand"],
    foeKind: "human",
    hunters: "a royal magician's guard",
    of: (l) => l.traits.includes("fallen"),
    bound: true,
    join: (c) => {
      if (!c.l.traits.includes("fallen")) c.addTrait("fallen");
    },
    call: "A lamp you'd never lit was burning on your windowsill, and its flame was black. A voice in it said: 'Ashtal. The kings fight over towers they'll never climb. I built the towers. Let your motes go dark, and I'll give you one.'",
    born: "You were born under a black lamp nobody remembers lighting, and your motes came out dark. The Black Lamp counts you among its own.",
    summons: [
      { text: "Ashtal wants a tower spirit's name stolen from a king's magician.", foe: "a king's magician" },
      { text: "A trading company's caravan carries a lamp that belongs to Ashtal. He wants it back.", foe: "the caravan's guard captain" },
      { text: "Ashtal wants a temple's library of formulas burned, and its keeper won't let it.", foe: "the temple's keeper" },
    ],
    price: [
      "Your motes go dark; light magic burns you.",
      "The cold never leaves.",
      "A kingdom puts a price on your head.",
      "Every royal magician in the desert hunts the Lamp's Hand.",
    ],
    scenes: [
      { text: "Ashtal showed you the first tower, buried under the dunes: the one he built before there were kings.", loyal: "Climb it with him", defy: "Ask who buried it" },
      { text: "Ashtal offered to darken a friend's motes for you, so you'd never be alone in the cold.", loyal: "Let him", defy: "Refuse" },
      { text: "Ashtal told you the one formula that could light him white again, and that he wrote it himself.", loyal: "Burn it", defy: "Remember it" },
    ],
    take: "The black flame jumped from his lamp to your hand and stayed. Every dark mote in the desert leans toward you now.",
    end: "The black lamp went out, and every fallen in the desert felt the cold lift.",
  },
  {
    world: "tenka",
    kind: "the heirs of Ending",
    jp: "終",
    lord: { name: "Shūen", title: "the God of Ending", jp: "終焉", gender: "m", age: 9000 },
    ranks: ["Heaven-touched", "Temple-taught", "Candidate", "Successor"],
    foeKind: "fighter",
    hunters: "a god's champion",
    call: "A thin old man in a robe the colour of an eclipse landed in your training field, eating a peach. 'Shūen. I end things, so the universe has room. I'm getting old and bored. You might do.'",
    born: "A god of ending looked down the night you were born, and a little of it stayed in your crib. You've broken everything you ever held too hard.",
    summons: [
      { text: "Shūen wants a dying star ended before it takes its planets down with it, and something lives on the star.", foe: "the star's last guardian" },
      { text: "Shūen wants a tournament champion who's been eating his rivals' strength ended.", foe: "the devouring champion" },
      { text: "Shūen wants a planet-eater's fleet turned to dust before it reaches your world.", foe: "a planet-eater's admiral" },
    ],
    price: [
      "What you end, you carry.",
      "Other fighters keep a careful distance.",
      "Your friends stop asking you to spar.",
      "Other gods send their champions to test a Successor.",
    ],
    scenes: [
      { text: "Shūen took you to the edge of the universe and showed you everything he's ended. It was most of it.", loyal: "Say it had to be done", defy: "Say it was a lot" },
      { text: "Shūen asked you to end a planet that would have hurt no one for a thousand years, because after that it would.", loyal: "End it", defy: "Wait the thousand years" },
      { text: "Shūen told you the one thing that can end a god of ending: being bored enough to let it.", loyal: "Keep him busy", defy: "Remember it" },
    ],
    take: "Shūen laughed, and let go, and the ending in him went into you. You're the God of Ending now. The universe is a little quieter.",
    end: "Shūen ended, as everything does. Somewhere a star that should have died went on shining.",
  },
  {
    world: "wilds",
    kind: "the Old Blood of the First Jungle",
    jp: "血",
    lord: { name: "Gorath", title: "King of the First Jungle", jp: "密林王", gender: "m", age: 3000 },
    ranks: ["Scent-marked", "Pack-blooded", "Old-blooded", "the King's Claw"],
    foeKind: "beast",
    hunters: "a licensed hunter team",
    call: "The jungle went silent around your camp. A beast as old as the ruins lay down across the fire from you. 'Gorath. Hunters come to take my jungle in pieces. Take a piece of me instead.'",
    born: "You were born in a stilt village at the jungle's edge, and the night you were born every beast for a mile came to the water to look. The Old Blood is in you.",
    summons: [
      { text: "Gorath wants a hunter team that's been taking his jungle apart sent home in pieces.", foe: "a licensed hunter team's leader" },
      { text: "Gorath wants a ruin's trap golem broken; it's been killing his young.", foe: "a ruin's trap golem" },
      { text: "Gorath wants a beast from beyond the map turned back at the jungle's edge.", foe: "a beast from beyond the map" },
    ],
    price: [
      "Your aura smells of beast: every animal knows you.",
      "You hunt at night and lose words by day.",
      "The Hunters' Guild strikes your licence.",
      "Licensed hunters come for the King's Claw.",
    ],
    scenes: [
      { text: "Gorath took you to the oldest tree in the world, which he's guarded since before there were hunters.", loyal: "Guard it with him", defy: "Ask what's under it" },
      { text: "Gorath asked you to choose which of two packs starves in a dry season.", loyal: "Choose", defy: "Feed them both yourself" },
      { text: "Gorath told you where he's weakest: the old wound a hunter gave him the year the guild was founded.", loyal: "Swear to keep it secret", defy: "Remember it" },
    ],
    take: "Gorath's blood ran into the roots and the roots ran into you. The jungle answers to you now.",
    end: "Gorath lay down by the oldest tree and didn't get up. The jungle went very quiet.",
  },
  {
    world: "grimoire",
    kind: "the Well-bound",
    jp: "泉",
    lord: { name: "Vellum", title: "the Voice of the Chapter-well", jp: "泉声", gender: "f", age: 2000 },
    ranks: ["Page-touched", "Bound", "Inked", "the Well's Hand"],
    foeKind: "mage",
    hunters: "a Crown knight",
    call: "At the Chapter-well, a page in your tome turned by itself and wrote: 'I am Vellum, the Well. Every tome in the kingdom is a page of me. Read me, and I'll read you.'",
    born: "The Chapter-well hummed the night you were born, a whole day's walk from your crib. When you came to bind your tome at thirteen, it already knew your name.",
    summons: [
      { text: "Vellum wants a forbidden tome brought back to the Well from a noble's vault.", foe: "the vault's knight" },
      { text: "Mages of the enemy kingdom are poisoning a lesser well. Vellum wants them stopped.", foe: "an enemy kingdom's mage" },
      { text: "Vellum wants a spell nobody has written yet, and a cult has been trying to write it first.", foe: "the cult's high priest" },
    ],
    price: [
      "Your tome reads your thoughts back to you.",
      "Nobles call the Well-bound heretics.",
      "Your family stops writing.",
      "The Crown's strongest knights duel the Well's Hand.",
    ],
    scenes: [
      { text: "Vellum showed you the bottom of the Chapter-well: every tome ever bound, still writing, very quietly.", loyal: "Listen", defy: "Ask which are still alive" },
      { text: "Vellum offered to write one line of your life for you, any line you want.", loyal: "Let her", defy: "Write it yourself" },
      { text: "Vellum told you the one page that would close the Well, and that it's blank because nobody dares to write it.", loyal: "Swear never to", defy: "Remember it" },
    ],
    take: "The Well spoke one last word, your name, and then it was you speaking. Every tome in the kingdom turned a page.",
    end: "The Chapter-well fell silent. Tomes still bind there, but nothing reads them back.",
  },
  {
    world: "heroes",
    kind: "the Fracture",
    jp: "裂",
    lord: { name: "Vesper Kain", title: "founder of the Fracture", jp: "裂主", gender: "m", age: 70 },
    ranks: ["Recruit", "Lieutenant", "Commander", "Right Hand"],
    foeKind: "villain",
    hunters: "a pro hero team",
    call: "A man in a grey coat sat down beside you on a rooftop while sirens went by below. 'Vesper Kain. The heroes are a business. The Fracture is a family. Your gift is wasted on a licence.'",
    born: "Your mother was in the Fracture before you were born, and Vesper Kain held you before your father did. He's been waiting for your gift to come in.",
    summons: [
      { text: "Kain wants a hero agency's records stolen, and the agency's hero is working late.", foe: "a pro hero" },
      { text: "Kain wants one of the Fracture broken out of the gift-proof prison.", foe: "the prison's warden" },
      { text: "Kain wants a rising hero beaten on the evening news.", foe: "a rising hero" },
    ],
    price: [
      "Your face is on a watch list.",
      "The news calls you a villain.",
      "Your family won't take your calls.",
      "The top heroes come for the Fracture's Right Hand.",
    ],
    scenes: [
      { text: "Kain took you to the hero academy where he was a student, sixty years ago, and showed you the trophy case his name was scratched off.", loyal: "Scratch the rest off", defy: "Ask what he did" },
      { text: "Kain asked you to choose which hero the Fracture breaks next.", loyal: "The cruel one", defy: "None of them" },
      { text: "Kain told you the gift he's most afraid of, and that the hero who has it is fifteen.", loyal: "Swear to keep the kid away", defy: "Remember it" },
    ],
    take: "Kain shook your hand on the ground, and grinned, and closed his eyes. The Fracture's coat fits you now.",
    end: "Vesper Kain went quietly, in cuffs. The Fracture broke into a hundred pieces.",
  },
];

export const becomingFor = (w: WorldId) => BECOMINGS.find((b) => b.world === w);
/** Yours, wherever you are now. */
export const myBecoming = (l: Pick<Life, "becoming">) => (l.becoming ? becomingFor(l.becoming.world) : undefined);

/** Growth by rank: a step a rank, and a big one for the head (inside the rating's multipliers, like a form's). */
export const RANK_MULT = [1.05, 1.1, 1.16, 1.24];
export const HEAD_MULT = 1.4;
export const HEAD = 4;
/** Merit and strength (tier) to rise to rank 1, 2 and 3. */
export const RISE_MERIT = [0, 2, 3, 4];
export const RISE_TIER = [0, 3, 5, 7];
/** To face the head: the last rank, or tier 8 from outside. */
export const CHALLENGE_TIER = 8;
/** The head fights at your own universal power and up to this much more. */
export const HEAD_EDGE = [1.15, 1.35];
/** What each rank's price costs, the same in every world. */
export const PRICE_FX = ["the world's own price", "karma −3", "bond −20 with your family", "hunted: some years a hunter comes"];

export const becomingMult = (l: Pick<Life, "becoming">) => (!l.becoming ? 1 : l.becoming.rank >= HEAD ? HEAD_MULT : RANK_MULT[l.becoming.rank]);
export const rankName = (b: Becoming, r: number) => (r >= HEAD ? b.lord.title.replace(/^(the|founder of the) /, (m) => (m.startsWith("founder") ? "Founder of the " : "The ")) : b.ranks[r]);
export const lordOf = (l: Life, b: Becoming): Person | undefined => l.people.find((p) => p.role === "lord" && p.name === b.lord.name);
export const lordGone = (l: Life, w: WorldId) => !!l.flags[`lord:gone:${w}`];
/** How much easier the head is, for each weakness you kept from their scenes (5% each). */
export const weakness = (l: Life, w: WorldId) => Math.min(3, l.flags[`weak:${w}`] ?? 0);

function meetLord(c: Ctx, b: Becoming, bond: number): Person {
  const had = lordOf(c.l, b);
  if (had) return had;
  return c.addPerson("lord", { name: b.lord.name, gender: b.lord.gender, age: b.lord.age, tier: 10, bond, note: b.lord.title });
}

const FAMILY = ["mother", "father", "sibling", "spouse", "partner", "child"];

/** The price of reaching a rank (rank 0 is the world's own, done by join). */
function payPrice(c: Ctx, b: Becoming, r: number) {
  if (r === 1) karma(c, -3);
  if (r === 2) for (const p of c.l.people) if (p.alive && FAMILY.includes(p.role)) p.bond = clamp(p.bond - 20);
  if (r >= 1 && r <= 3) c.log(`The price of ${b.ranks[r]}: ${b.price[r]} (${PRICE_FX[r]})`, "bad");
}

export function becomeKind(c: Ctx, b: Becoming, how: NonNullable<Life["becoming"]>["how"], rank = 0) {
  const { l } = c;
  b.join?.(c);
  l.becoming = { world: b.world, rank, how, since: l.age, merit: 0, favour: how === "called" ? 30 : how === "born" ? 15 : 5, scene: 0 };
  meetLord(c, b, how === "called" ? 45 : 30);
  for (let r = 1; r <= Math.min(3, rank); r++) payPrice(c, b, r);
  c.log(`You're one of ${b.kind} now: ${rankName(b, rank)}. ${b.price[0]}`, "power");
  noteChron(l, `You became one of ${b.kind}.`, "power");
}

// ------------------------------------------------------------------ the year

/** The Marked birth: the kind knows you. A third of the time you're born one of them. */
export const MARKED_BORN = 1 / 3;
/** Born to it by chance, for a life nobody chose the start of. */
export const BORN_CHANCE = 0.01;
export const CALL_CHANCE = 0.06;

export function becomingYear(c: Ctx) {
  const { l } = c;
  if (!l.alive || l.pending) return;
  const b = becomingFor(l.world);
  const me = l.becoming;
  // Born to it: checked once, in the first year.
  if (b && !me && !l.flags["kind:born"] && l.age <= 2) {
    l.flags["kind:born"] = 1;
    if (!lordGone(l, b.world) && (l.flags.marked ? c.chance(MARKED_BORN) : l.start !== "custom" && c.chance(BORN_CHANCE))) {
      c.log(b.born, "power");
      becomeKind(c, b, "born");
      return;
    }
  }
  // The world's own way of turning you binds you to its head at once (a Lantern demon is the Twilight King's).
  if (b && !me && b.bound && b.of?.(l) && !lordGone(l, b.world)) {
    becomeKind(c, b, "turned");
    c.log(`Every one of ${b.kind} belongs to ${b.lord.name}, ${b.lord.title}. Now so do you.`, "bad");
    return;
  }
  if (!me) {
    if (!b || lordGone(l, b.world)) return;
    // Spurned: for five years after you refuse, the kind tests you.
    const sp = l.flags[`spurned:${b.world}`];
    if (sp !== undefined && c.year - sp <= 5 && c.chance(0.2)) {
      c.fight(c.foe(Math.min(10, c.tier() + c.pick([0, 0, 1])), b.foeKind, `${an(b.ranks[1])} sent by ${b.lord.name}`), { lethal: 0.4, title: `${b.lord.name} remembers you refused` });
      return;
    }
    // The call: the head comes in person.
    const kin = !!l.flags.marked || !!b.of?.(l);
    const last = l.flags[`called:${b.world}`];
    const again = l.flags[`call:again:${b.world}`] === c.year;
    if (sp !== undefined && c.year - sp <= 5) return;
    if (!again && (l.age < (kin ? 12 : 16) || c.tier() < (kin ? 2 : 4) || (last !== undefined && c.year - last < 6))) return;
    if (!again && !c.chance(Math.min(0.25, CALL_CHANCE * (kin ? 3 : 1) + l.renown / 2000))) return;
    l.flags[`called:${b.world}`] = c.year;
    meetLord(c, b, 30);
    c.ask("becoming", b.call, [
      { id: "kneel", label: `Kneel to ${b.lord.name}` },
      { id: "refuse", label: "Refuse" },
      ...(again ? [] : [{ id: "wait", label: "Ask for a year to think" }]),
    ], { step: "call" });
    return;
  }
  const mine = becomingFor(me.world);
  if (!mine) return;
  if (me.world !== l.world) return;
  // The head of your kind: tribute, and the hunters.
  if (me.rank >= HEAD) {
    const t = Math.round(20 + c.tier() * 8);
    l.money += t;
    l.renown += 2;
    if (c.chance(0.35)) {
      c.log(`${mine.hunters[0].toUpperCase()}${mine.hunters.slice(1)} came for the head of ${mine.kind}.`, "bad");
      c.fight(c.foe(Math.min(11, c.tier() + 1), "human", mine.hunters), { lethal: 0.4, title: `Hunted: ${mine.hunters}` });
    } else if (c.chance(0.06)) c.fight(c.foe(Math.min(11, c.tier()), mine.foeKind, `${an(mine.ranks[3])} who wants your seat`), { lethal: 0.4, title: "A challenge for the seat" });
    return;
  }
  // Hunted from the third rank on.
  if (me.rank >= 3 && c.chance(0.25)) {
    c.fight(c.foe(Math.min(11, c.tier() + 1), "human", mine.hunters), { lethal: 0.4, title: `Hunted: ${mine.hunters}` });
    if (!l.alive) return;
  }
  // Rogue: the head hunts you.
  if (me.rogue) {
    if (lordOf(l, mine)?.alive && c.chance(0.3)) c.fight(c.foe(Math.min(11, c.tier() + 1), mine.foeKind, `${an(mine.ranks[Math.min(3, me.rank + 1)])} sent by ${mine.lord.name}`), { lethal: 0.5, title: c.pick([`${mine.lord.name} wants you back`, `${mine.lord.name}'s hunters found you`, `Sent by ${mine.lord.name}`, `${mine.lord.name} hasn't forgotten you`]) });
    return;
  }
  // Out of favour: the head sends someone; a bound kind's head can burn you from the inside.
  if (me.favour <= -40 && c.chance(0.3)) {
    if (mine.bound && me.favour <= -60 && c.chance(0.5)) {
      const hurt = 40;
      l.stats.health = clamp(l.stats.health - hurt);
      c.log(`${mine.lord.name}'s blood in you turned on you. (health −${hurt})`, "bad");
      if (l.stats.health <= 0) return c.die(`${mine.lord.name}'s blood turned on you, because ${mine.lord.name === "Sōen" ? "he" : "it"} heard you thinking about leaving.`);
    } else c.fight(c.foe(Math.min(11, c.tier() + 1), mine.foeKind, `${an(mine.ranks[Math.min(3, me.rank + 1)])} sent by ${mine.lord.name}`), { lethal: 0.4, title: `${mine.lord.name} is displeased` });
    return;
  }
  // A scene of the head's story, then the summons.
  const s = mine.scenes[me.scene];
  if (s && me.rank >= me.scene && l.age - me.since >= me.scene + 1 && c.chance(0.35)) {
    c.ask("becoming", s.text, [
      { id: "loyal", label: s.loyal },
      { id: "defy", label: s.defy },
    ], { step: "scene", n: me.scene });
    return;
  }
  if (c.chance(0.45)) {
    const i = c.int(0, mine.summons.length - 1);
    c.ask("becoming", `${mine.summons[i].text} (merit +1 if you go and win)`, [
      { id: "go", label: "Go" },
      { id: "stay", label: "Don't go" },
    ], { step: "summons", n: i });
  }
}

// ------------------------------------------------------------------ choices

const step = (c: Ctx) => String(c.data.step ?? "");

export const BECOMING_EVENT: LifeEvent = {
  id: "becoming",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    {
      id: "kneel",
      label: "Kneel",
      run: (c) => {
        const b = becomingFor(c.l.world);
        if (!b) return;
        // Already strong, and the head gives you more at once.
        becomeKind(c, b, "called", c.tier() >= 7 ? 1 : 0);
        delete c.l.flags[`call:again:${b.world}`];
      },
    },
    {
      id: "refuse",
      label: "Refuse",
      run: (c) => {
        const b = becomingFor(c.l.world);
        if (!b) return;
        c.l.flags[`spurned:${b.world}`] = c.year;
        delete c.l.flags[`call:again:${b.world}`];
        const p = lordOf(c.l, b);
        if (p) p.bond = clamp(p.bond - 25);
        c.log(`${b.lord.name} smiled as if you'd said something funny, and was gone. ${b.kind[0].toUpperCase()}${b.kind.slice(1)} will remember.`, "bad");
      },
    },
    {
      id: "wait",
      label: "Wait",
      run: (c) => {
        const b = becomingFor(c.l.world);
        if (!b) return;
        c.l.flags[`call:again:${b.world}`] = c.year + 1;
        c.log(`${b.lord.name} said a year is nothing, and that you'd see each other again.`);
      },
    },
    { id: "go", label: "Go", run: (c) => serve(c, true) },
    { id: "stay", label: "Don't go", run: (c) => serve(c, false) },
    { id: "loyal", label: "Loyal", run: (c) => scene(c, true) },
    { id: "defy", label: "Defy", run: (c) => scene(c, false) },
    { id: "take", label: "Take the power", run: (c) => crown(c, true) },
    { id: "end", label: "End it", run: (c) => crown(c, false) },
  ],
};

function serve(c: Ctx, go: boolean) {
  const { l } = c;
  const me = l.becoming;
  const b = myBecoming(l);
  if (!me || !b || step(c) !== "summons") return;
  if (!go) {
    me.favour = Math.max(-100, me.favour - 15);
    return c.log(`You didn't go. ${b.lord.name} noticed. (favour −15)`, "bad");
  }
  const sm = b.summons[Number(c.data.n ?? 0)] ?? b.summons[0];
  const r = c.fight(c.foe(Math.min(11, Math.max(1, c.tier() + c.pick([-1, 0, 0]))), "human", sm.foe), { lethal: 0.15, title: `For ${b.lord.name}: ${sm.foe}` });
  if (!l.alive) return;
  if (r.won) {
    me.merit++;
    me.favour = Math.min(100, me.favour + 8);
    const p = lordOf(l, b);
    if (p) p.bond = clamp(p.bond + 5);
    c.log(`Done, for ${b.lord.name}. (merit +1, favour +8)`, "good");
  } else {
    me.favour = Math.max(-100, me.favour - 5);
    c.log(`You failed ${b.lord.name}. (favour −5)`, "bad");
  }
}

function scene(c: Ctx, loyal: boolean) {
  const { l } = c;
  const me = l.becoming;
  const b = myBecoming(l);
  if (!me || !b || step(c) !== "scene") return;
  me.scene = Math.max(me.scene, Number(c.data.n ?? 0) + 1);
  const p = lordOf(l, b);
  if (loyal) {
    me.merit++;
    me.favour = Math.min(100, me.favour + 12);
    if (p) p.bond = clamp(p.bond + 10);
    c.log(`${b.lord.name} looked at you a long time. (merit +1, favour +12)`, "good");
  } else {
    me.favour = Math.max(-100, me.favour - 12);
    if (p) p.bond = clamp(p.bond - 5);
    l.flags[`weak:${b.world}`] = (l.flags[`weak:${b.world}`] ?? 0) + 1;
    c.log(`You kept something of ${b.lord.name}'s for yourself: if you ever face them, they'll be 5% weaker. (favour −12)`, "bad");
  }
  noteChron(l, `${b.lord.name}, ${b.lord.title}: ${loyal ? "you stood by them" : "you kept your own counsel"}.`, "deed");
}

function crown(c: Ctx, take: boolean) {
  const { l } = c;
  const b = becomingFor(c.data.world as WorldId) ?? becomingFor(l.world);
  if (!b || step(c) !== "crown") return;
  const p = lordOf(l, b);
  if (p) {
    p.alive = false;
    p.note = take ? `${b.lord.title}; you took the power` : `${b.lord.title}; you ended it`;
  }
  l.flags[`lord:gone:${b.world}`] = 1;
  const mine = l.becoming?.world === b.world;
  if (take) {
    l.flags[`lord:taken:${b.world}`] = 1;
    if (!mine) b.join?.(c);
    const merit = l.becoming?.merit ?? 0;
    l.becoming = { world: b.world, rank: HEAD, how: mine ? l.becoming!.how : "took", since: mine ? l.becoming!.since : l.age, merit, favour: 100, scene: 3 };
    l.renown += 25;
    karma(c, -5);
    c.log(b.take, "power");
    noteChron(l, `You took ${b.lord.name}'s power and became ${rankName(b, HEAD).replace(/^The /, "the ")}.`, "power");
    return;
  }
  l.flags[`lord:ended:${b.world}`] = 1;
  noteChron(l, `You ended ${b.lord.name}, ${b.lord.title}.`, "death");
  if (mine && b.endsKind) {
    c.log(`${b.end} Yours too.`, "bad");
    return c.die(`ending ${b.lord.title}; ${b.lord.name}'s blood stopped in every demon at once, and in you. The sun came up, and you let it.`);
  }
  delete l.becoming;
  karma(c, mine ? 5 : 10);
  l.renown += 20;
  l.stats.mood = clamp(l.stats.mood + 10);
  c.log(`${b.end}${mine ? " You're free of them, and still what you became." : ""} (karma +${mine ? 5 : 10}, renown +20)`, "good");
}

// ------------------------------------------------------------------ actions

export function becomingActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const out: ActionDef[] = [];
  const b = becomingFor(l.world);
  const me = l.becoming;
  const mine = myBecoming(l);
  const once = (k: string) => (l.flags[k] === c.year ? "Once a year" : true);
  // Live with the head: an audience a year.
  if (mine && me && me.rank < HEAD && !me.rogue) {
    const p = lordOf(l, mine);
    if (p?.alive)
      out.push({
        id: `person:${p.id}:audience`,
        group: "people",
        label: `Audience with ${p.name}`,
        blurb: `${p.name}, ${mine.lord.title}: favour +6, bond +8; with favour 60 and bond 70, ${p.name} gives you more of their own power once (merit +2).`,
        cost: 1,
        can: () => (me.world !== l.world ? "In their world" : once(`audience:${mine.world}`)),
        run: (c) => {
          const me = c.l.becoming!;
          c.l.flags[`audience:${mine.world}`] = c.year;
          const q = lordOf(c.l, mine)!;
          q.bond = clamp(q.bond + 8);
          me.favour = Math.min(100, me.favour + 6);
          if (me.favour >= 60 && q.bond >= 70 && !c.l.flags[`gift:${mine.world}`]) {
            c.l.flags[`gift:${mine.world}`] = 1;
            me.merit += 2;
            c.log(`${q.name} gave you more of their own power. (merit +2)`, "power");
          } else c.log(`You spent the evening with ${q.name}, ${mine.lord.title}. (favour +6, bond +8)`, "good");
        },
      });
  }
  // Rise a rank.
  if (mine && me && me.rank < 3 && !me.rogue) {
    const next = me.rank + 1;
    out.push({
      id: "becoming:rise",
      group: "path",
      label: `Rise to ${mine.ranks[next]}`,
      blurb: `Beat the ${mine.ranks[next]} whose seat you want. Needs merit ${RISE_MERIT[next]} (summons and scenes) and ${RISE_TIER[next]}th-tier strength. Growth ×${RANK_MULT[next]}; the price: ${mine.price[next]} (${PRICE_FX[next]}).`,
      cost: 2,
      can: () =>
        me.world !== l.world ? "In their world" : me.merit < RISE_MERIT[next] ? `Merit ${me.merit} of ${RISE_MERIT[next]}` : c.tier() < RISE_TIER[next] ? powerNeed(c, RISE_TIER[next]) : once(`rise:${mine.world}`),
      run: (c) => {
        const me = c.l.becoming!;
        c.l.flags[`rise:${mine.world}`] = c.year;
        const r = c.fight(c.foe(Math.min(11, c.tier() + c.pick([0, 0, 1])), mine.foeKind, `the ${mine.ranks[next]} whose seat you want`), { lethal: 0.3, title: `For the rank of ${mine.ranks[next]}` });
        if (!c.l.alive) return;
        if (!r.won) return c.log(`You weren't ${mine.ranks[next]} this year.`, "bad");
        me.rank = next;
        me.merit -= RISE_MERIT[next];
        me.favour = Math.min(100, me.favour + 10);
        c.l.renown += 4;
        c.log(`You're ${mine.ranks[next]} of ${mine.kind}. (growth ×${RANK_MULT[next]})`, "power");
        payPrice(c, mine, next);
        noteChron(c.l, `You rose to ${mine.ranks[next]} of ${mine.kind}.`, "power");
      },
    });
  }
  // Face the head: from the last rank, a rogue or an outsider strong enough.
  if (b && !lordGone(l, b.world) && (!me || me.world === b.world) && (!me || me.rank < HEAD)) {
    const inside = me && me.world === b.world;
    const w = weakness(l, b.world);
    out.push({
      id: "becoming:challenge",
      group: "path",
      label: `Face ${b.lord.name}, ${b.lord.title}`,
      blurb: `${b.lord.name} fights at your own strength and up to ${Math.round((HEAD_EDGE[1] - 1) * 100)}% more${w ? ` (${w * 5}% less, for what you kept)` : ""}. Win: take the power and be ${rankName(b, HEAD).replace(/^The /, "the ")} (growth ×${HEAD_MULT}), or end it.${b.endsKind && inside ? " If you end it, every one of the kind dies with them, you among them." : ""} Lose and it may kill you.`,
      cost: 2,
      can: () =>
        inside && me!.rank < 3 && !me!.rogue ? `From ${b.ranks[3]}` : !inside && c.tier() < CHALLENGE_TIER ? powerNeed(c, CHALLENGE_TIER) : inside && me!.rogue && c.tier() < CHALLENGE_TIER ? powerNeed(c, CHALLENGE_TIER) : once(`challenge:${b.world}`),
      run: (c) => {
        c.l.flags[`challenge:${b.world}`] = c.year;
        meetLord(c, b, 20);
        const edge = HEAD_EDGE[0] + (HEAD_EDGE[1] - HEAD_EDGE[0]) * c.rand();
        const foe: Foe = { name: `${b.lord.name}, ${b.lord.title}`, rating: universal(c.l) * edge * (1 - 0.05 * w), tags: [b.foeKind], kind: "being", rose: true };
        const r = c.fight(foe, { lethal: 0.5, universal: true, title: `${b.lord.name}, ${b.lord.title}` });
        if (!c.l.alive) return;
        const me = c.l.becoming;
        if (!r.won) {
          if (me && me.world === b.world) {
            me.rank = Math.max(0, me.rank - 1);
            me.favour = -60;
            return c.log(`${b.lord.name} let you live, to make an example of you: you're ${b.ranks[me.rank]} again, and out of favour.`, "bad");
          }
          c.l.flags[`spurned:${b.world}`] = c.year;
          return c.log(`${b.lord.name} let you crawl away. ${b.kind[0].toUpperCase()}${b.kind.slice(1)} will remember.`, "bad");
        }
        c.ask("becoming", `${b.lord.name}, ${b.lord.title}, is on the ground. Their power is there for whoever takes it.`, [
          { id: "take", label: `Take it: be ${rankName(b, HEAD).replace(/^The /, "the ")}` },
          { id: "end", label: b.endsKind && me?.world === b.world ? "End it (you die with them)" : "End it" },
        ], { step: "crown", world: b.world });
      },
    });
  }
  // Break with the head: keep what you are, lose the summons and the ranks above, and be hunted.
  if (mine && me && me.rank < HEAD && !me.rogue && lordOf(l, mine)?.alive) {
    out.push({
      id: "becoming:break",
      group: "path",
      label: `Break with ${mine.lord.name}`,
      blurb: `Keep what you are and your rank, but no more summons and no more ranks: ${mine.lord.name} hunts you.${mine.bound ? ` ${mine.lord.name}'s blood is in you: from tier 5 you can break it, and it may burn you (health −30) as it goes.` : ""}`,
      cost: 2,
      can: () => (mine.bound && c.tier() < 5 ? powerNeed(c, 5) : true),
      run: (c) => {
        const me = c.l.becoming!;
        if (mine.bound) {
          c.l.stats.health = clamp(c.l.stats.health - 30);
          if (c.l.stats.health <= 0) return c.die(`breaking ${mine.lord.name}'s hold; the blood burned on its way out.`);
        }
        me.rogue = true;
        me.favour = -100;
        const p = lordOf(c.l, mine);
        if (p) p.bond = 0;
        c.log(`You broke with ${mine.lord.name}. You're still what you became, but you're nobody's now.${mine.bound ? " (health −30)" : ""}`, "bad");
        noteChron(c.l, `You broke with ${mine.lord.name}, ${mine.lord.title}.`, "deed");
      },
    });
  }
  return out;
}

/** For the Becoming card and the tests: where the climb stands, in words. */
export function becomingLine(l: Life): string {
  const me = l.becoming;
  const b = myBecoming(l);
  if (!me || !b) return "";
  if (me.rank >= HEAD) return `You're ${rankName(b, HEAD).replace(/^The /, "the ")}: growth ×${HEAD_MULT}.`;
  const next = me.rank + 1;
  return `${b.ranks[me.rank]}: growth ×${RANK_MULT[me.rank]}. Favour ${me.favour}.${me.rogue ? " Nobody's now: hunted." : next <= 3 ? ` Merit ${me.merit} of ${RISE_MERIT[next]} for ${b.ranks[next]} (and tier ${RISE_TIER[next]}).` : ` Merit ${me.merit}. Strong enough, face ${b.lord.name}.`}`;
}
