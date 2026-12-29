// Kakusei Life: each world's own training (since 0.36). Three regimens a world, the way that world's people really
// train: the valleys sit at springs and walk the Vein roads, the Pale Shore talks to its blades, the Lantern Era
// breathes with the dawn. A regimen is a Train action that gives more than plain training, in that world's way, and it
// keeps count: at 5, 15 and 30 sessions a scene plays and gives something, and the third gives a title and a lasting
// edge (×1.04 power in that world for each regimen you've finished).
//
// Its flags: `reg:<id>:n` (sessions) and `reg:<id>:m` (the milestone reached, 0–3). walls.ts reads the valleys'
// Source Spring milestone. Every name and scene here is Kakusei's own.
import type { ActionDef, Ctx, Life, SkillId, StatId, WorldId } from "./core.ts";

export interface Scene {
  at: number;
  text: string;
  /** What it gives, in words, for the notice and the card. */
  gives: string;
  run: (c: Ctx) => void;
}

export interface Regimen {
  id: string;
  world: WorldId;
  name: string;
  jp: string;
  blurb: string;
  from: number;
  /** Why it can't be done yet, if it can't. */
  not?: (l: Life) => string | undefined;
  stats: [StatId, number][];
  skills?: [SkillId, number][];
  lines: string[];
  scenes: [Scene, Scene, Scene];
  /** The title the third scene gives. */
  title: string;
}

const has = (l: Life, t: string) => l.traits.includes(t);
/** Adds mastery to a technique you already know (learn() only teaches a new one). */
const addMastery = (c: Ctx, id: string, n: number) => {
  const t = c.l.techs.find((x) => x.id === id);
  if (t) t.mastery = Math.min(100, t.mastery + n);
};
const noEnergy = (l: Life) => (l.flags.noEnergy ? "You have none of this world's energy to train" : undefined);
export const MILESTONES = [5, 15, 30];
/** A finished regimen's lasting edge in its world. */
export const REGIMEN_EDGE = 1.04;

const S = (at: number, text: string, gives: string, run: (c: Ctx) => void): Scene => ({ at, text, gives, run });

export const REGIMENS: Regimen[] = [
  // ---------------------------------------------------------------- The Hidden Valleys
  {
    id: "valleys-spring",
    world: "valleys",
    name: "Sit at the Source Spring",
    jp: "源泉",
    blurb: "Sit in the cold spring the valleys' Vein rises from, and breathe with the land. Readies you for the Hermit's Vein.",
    from: 10,
    not: noEnergy,
    stats: [["control", 3], ["spirit", 2]],
    skills: [["stillness", 1]],
    lines: ["You sat in the spring until your lips went blue and the Vein under the stones began to answer.", "A heron stood beside you in the spring all morning. Neither of you moved.", "The water was colder than yesterday. Your breathing wasn't."],
    scenes: [
      S(5, "On the fifth morning the spring went still around you, as if it had noticed you. An old hermit on the bank nodded once and left.", "+5 stillness", (c) => c.skill("stillness", 5)),
      S(15, "Fish began to sleep against your legs. The Vein in you and the Vein in the water had started to sound alike.", "+8 control", (c) => c.add("control", 8)),
      S(30, "The thirtieth sitting, you couldn't tell where the spring stopped and you started. The hermits started calling you Springsitter.", "Title: Springsitter · ×1.04 power here · the Hermit's Vein comes easier", (c) => c.add("spirit", 6)),
    ],
    title: "Springsitter",
  },
  {
    id: "valleys-roads",
    world: "valleys",
    name: "Walk the Vein roads",
    jp: "脈道",
    blurb: "Walk the old roads where the Vein runs close under the ground, valley to valley, carrying nothing.",
    from: 8,
    stats: [["body", 3], ["spirit", 2]],
    skills: [["breath", 1]],
    lines: ["Three valleys before noon, barefoot, with the Vein humming up through your soles.", "You took the high road over the ridge and slept where the Vein was strongest.", "A merchant on the road asked where you were going. 'Along,' you said."],
    scenes: [
      S(5, "Your feet found the Vein's line under the road without looking. You walked it like a rope.", "+5 breath", (c) => c.skill("breath", 5)),
      S(15, "An inn at the far end of the roads keeps a stone for every walker who reached it. They carved one for you.", "+8 body", (c) => c.add("body", 8)),
      S(30, "You know every Vein road in the valleys now, and the valleys know your step. Road-Knower, they call you.", "Title: Road-Knower · ×1.04 power here", (c) => c.add("spirit", 6)),
    ],
    title: "Road-Knower",
  },
  {
    id: "valleys-mirror",
    world: "valleys",
    name: "Read the mirror pools",
    jp: "鏡池",
    blurb: "The valleys' still pools show a fight a moment before it happens, to those who can read them. Read, and copy.",
    from: 12,
    stats: [["mind", 3], ["control", 2]],
    skills: [["eye", 1], ["fightiq", 1]],
    lines: ["In the pool, two shadows fought. You copied the winner's stance until dusk.", "The pool showed you your own next mistake. You didn't make it.", "Rain broke the pool's surface all day. You read the ripples instead."],
    scenes: [
      S(5, "The pool showed you a strike you'd never seen. Your arm already knew it.", "+5 fight sense", (c) => c.skill("fightiq", 5)),
      S(15, "You read a fight in the pool a full breath before it began, then watched it happen on the bank exactly so.", "+6 eye, +4 mind", (c) => { c.skill("eye", 6); c.add("mind", 4); }),
      S(30, "The pools have nothing left to show you; you see the moment before without them. Pool-Reader.", "Title: Pool-Reader · ×1.04 power here", (c) => c.skill("fightiq", 6)),
    ],
    title: "Pool-Reader",
  },
  // ---------------------------------------------------------------- The Pale Shore
  {
    id: "shore-commune",
    world: "shore",
    name: "Sit with your blade",
    jp: "対話",
    blurb: "Lay your blade across your knees and listen for its spirit. The guardians' first lesson, and their last.",
    from: 12,
    stats: [["spirit", 3], ["control", 2]],
    skills: [["stillness", 1]],
    lines: ["You sat with your blade until the tide went out and came back.", "For a moment the blade felt warm, like a hand. Then it was steel again.", "You asked your blade a question out loud. The gulls laughed. The blade didn't."],
    scenes: [
      S(5, "In a dream you stood on a pale beach, and someone stood far down it with their back to you.", "+5 stillness", (c) => c.skill("stillness", 5)),
      S(15, "The figure on the beach turned round. It wore your blade's guard as a mask. It said one syllable of its name.", "+8 spirit", (c) => c.add("spirit", 8)),
      S(30, "You and your blade's spirit sat on the beach together and said nothing, which was everything. Bladesworn.", "Title: Bladesworn · ×1.04 power here · your blade tells you its name if it hadn't", (c) => { if (!has(c.l, "named")) { c.addTrait("named"); c.log("It told you its name. You won't forget it.", "power"); } }),
    ],
    title: "Bladesworn",
  },
  {
    id: "shore-tide",
    world: "shore",
    name: "Run the tide line",
    jp: "潮駆",
    blurb: "Flash-step along the tide line as the wave comes in, never letting it wet your feet.",
    from: 10,
    stats: [["body", 3], ["control", 2]],
    skills: [["shift", 1]],
    lines: ["The wave came in and you were already ten strides up the beach.", "Your sandals got wet twice. The captain watching said nothing, which was worse.", "You ran the whole bay's tide line before the foam settled."],
    scenes: [
      S(5, "You beat a wave the whole length of the pier. The fishermen started betting on you.", "+5 footwork", (c) => c.skill("shift", 5)),
      S(15, "You flash-stepped across a channel and back before the wave filled it. Your feet stayed dry.", "+8 body", (c) => c.add("body", 8)),
      S(30, "The tide stops for nobody, but it's started waiting for you. Dry-Foot, the shore calls you.", "Title: Dry-Foot · ×1.04 power here", (c) => c.skill("shift", 6)),
    ],
    title: "Dry-Foot",
  },
  {
    id: "shore-weight",
    world: "shore",
    name: "Carry the soul weight",
    jp: "霊重",
    blurb: "Let your soul weight out on purpose and hold it, until the air around you is heavy enough to kneel in.",
    from: 13,
    not: noEnergy,
    stats: [["spirit", 4], ["body", 1]],
    skills: [["pain", 1]],
    lines: ["The sand under you sank a finger's width while you held it.", "A gull flew over you and landed, too heavy to stay up.", "You held your soul weight until your nose bled, and a little after."],
    scenes: [
      S(5, "The recruit beside you sat down without meaning to. You'd let a little out.", "+5 pain", (c) => c.skill("pain", 5)),
      S(15, "A lieutenant walked past while you trained and stopped, and looked at you properly for the first time.", "+8 spirit", (c) => c.add("spirit", 8)),
      S(30, "When you let it all out now, the waves flatten. Heavy-Soul, they call you, and not as a joke.", "Title: Heavy-Soul · ×1.04 power here", (c) => c.add("control", 6)),
    ],
    title: "Heavy-Soul",
  },
  // ---------------------------------------------------------------- The Sand Kingdoms
  {
    id: "sands-motes",
    world: "sands",
    name: "Gather motes at dawn",
    jp: "暁集",
    blurb: "The motes are thickest in the dune air just before sunrise. Breathe them in and hold them.",
    from: 8,
    not: noEnergy,
    stats: [["spirit", 3], ["control", 2]],
    skills: [["breath", 1]],
    lines: ["The air went gold and fizzy at dawn, and you breathed as much of it as you could hold.", "You gathered motes until the sun was a hand above the dunes.", "A sandstorm hid the dawn. You gathered motes out of the storm instead."],
    scenes: [
      S(5, "Motes began to drift towards you on their own when you sat down in the dunes.", "+5 breath", (c) => c.skill("breath", 5)),
      S(15, "You held so many motes at once that your skin glowed faintly until noon.", "+8 spirit", (c) => c.add("spirit", 8)),
      S(30, "At dawn now the motes come off the dunes in a stream and wind round you like a scarf. Dawn-Gatherer.", "Title: Dawn-Gatherer · ×1.04 power here", (c) => c.add("control", 6)),
    ],
    title: "Dawn-Gatherer",
  },
  {
    id: "sands-tower",
    world: "sands",
    name: "Climb a tower's first floors",
    jp: "塔登",
    blurb: "Go up the outer floors of a tower, where the traps are old and the guardians sleep. Readies you for a real conquest.",
    from: 14,
    stats: [["body", 2], ["mind", 2], ["control", 1]],
    skills: [["fightiq", 1]],
    lines: ["Floor three, and a pressure plate you nearly didn't see.", "You mapped two more floors of the tower and came down with the map.", "A guardian on the fourth floor opened one eye at you and closed it again."],
    scenes: [
      S(5, "On the fifth floor you found an old climber's chalk mark, and below it, their bones. You went up past them.", "+5 fight sense", (c) => c.skill("fightiq", 5)),
      S(15, "You reached a floor nobody in your town had seen. Its walls were covered in a script that moved when you read it.", "+8 mind", (c) => c.add("mind", 8)),
      S(30, "You know a tower's outer floors like your own house. Floor-Walker; the next step is the top.", "Title: Floor-Walker · ×1.04 power here", (c) => c.add("body", 6)),
    ],
    title: "Floor-Walker",
  },
  {
    id: "sands-circle",
    world: "sands",
    name: "Draw the circles",
    jp: "陣描",
    blurb: "Draw magic circles in the sand, faster each time, until the wind can't blow them away before they work.",
    from: 10,
    stats: [["mind", 3], ["control", 2]],
    skills: [["study", 1]],
    lines: ["You drew a circle in the sand and the wind took it. You drew it again faster.", "Forty circles before lunch, each a little cleaner.", "You drew a circle with your eyes closed. It worked."],
    scenes: [
      S(5, "A circle you drew kept a sandstorm out of the camp for a whole night.", "+5 study", (c) => c.skill("study", 5)),
      S(15, "You drew a circle in the air with one finger, and it hung there.", "+8 control", (c) => c.add("control", 8)),
      S(30, "Your circles are drawn before the thought of them is finished. Circle-Hand.", "Title: Circle-Hand · ×1.04 power here", (c) => c.add("mind", 6)),
    ],
    title: "Circle-Hand",
  },
  // ---------------------------------------------------------------- Tenka, Under-Heaven
  {
    id: "tenka-gravity",
    world: "tenka",
    name: "Train under heavy heaven",
    jp: "重天",
    blurb: "Train in the old chambers where the sky presses down ten times harder.",
    from: 10,
    stats: [["body", 4], ["spirit", 1]],
    skills: [["weights", 1], ["pain", 1]],
    lines: ["Ten times heaven's weight on your shoulders, and a thousand squats under it.", "You couldn't lift your arm on the first try. On the second you lifted it a little.", "The chamber's floor cracked under your stance. You'd done that."],
    scenes: [
      S(5, "You walked out of the chamber and nearly floated off the step.", "+5 weights", (c) => c.skill("weights", 5)),
      S(15, "You sparred in the chamber at full weight and won.", "+8 body", (c) => c.add("body", 8)),
      S(30, "Heaven's weight is a coat to you now. Sky-Bearer, the chamber keepers call you.", "Title: Sky-Bearer · ×1.04 power here", (c) => c.skill("pain", 6)),
    ],
    title: "Sky-Bearer",
  },
  {
    id: "tenka-ki",
    world: "tenka",
    name: "Hide your ki",
    jp: "隠気",
    blurb: "Pull your ki in until nobody can sense it, then let it out all at once.",
    from: 8,
    not: noEnergy,
    stats: [["control", 4], ["spirit", 1]],
    skills: [["stillness", 1]],
    lines: ["You hid your ki so well a sparrow landed on your head.", "Your teacher walked right past you twice.", "You let your ki out all at once and the trees bent."],
    scenes: [
      S(5, "A rival sensed for you across the whole valley and found nothing.", "+5 stillness", (c) => c.skill("stillness", 5)),
      S(15, "You went from nothing to everything in a blink, and the ground cratered under you.", "+8 control", (c) => c.add("control", 8)),
      S(30, "Your ki is a door you open and close as you like. Still-Ki.", "Title: Still-Ki · ×1.04 power here", (c) => c.add("spirit", 6)),
    ],
    title: "Still-Ki",
  },
  {
    id: "tenka-spar",
    world: "tenka",
    name: "Spar at the tournament grounds",
    jp: "武舞",
    blurb: "The tournament grounds are open between tournaments. Anyone can fight anyone.",
    from: 12,
    stats: [["body", 2], ["control", 2], ["mind", 1]],
    skills: [["fightiq", 2]],
    lines: ["You fought six strangers before lunch and learned something from five.", "A child knocked you out of the ring. You'll remember that one.", "You held the ring until sunset."],
    scenes: [
      S(5, "The regulars started saving you a place at the edge of the ring.", "+5 fight sense", (c) => c.skill("fightiq", 5)),
      S(15, "You won a fight you had no business winning, and the crowd that gathers there between tournaments cheered.", "+8 body", (c) => c.add("body", 8)),
      S(30, "Nobody holds the ring longer than you. Ring-Keeper, the grounds call you.", "Title: Ring-Keeper · ×1.04 power here", (c) => c.skill("fightiq", 6)),
    ],
    title: "Ring-Keeper",
  },
  // ---------------------------------------------------------------- Grey City
  {
    id: "grey-bloom",
    world: "grey",
    name: "Grow the bloodbloom",
    jp: "血華",
    blurb: "Feed the bloom in your blood just enough, and teach it a shape. Hungry bodies only.",
    from: 12,
    not: (l) => (l.race === "hungry" || l.origin === "hungerborn" || l.origin === "half" || has(l, "grafted") ? undefined : "Only a hungry body grows a bloom"),
    stats: [["body", 3], ["spirit", 2]],
    skills: [["pain", 1]],
    lines: ["The bloom came out of your back like a red fern, and you held it there.", "You taught it to be a blade today. It wanted to be teeth.", "It grew too fast and you had to eat to calm it."],
    scenes: [
      S(5, "Your bloom made a shape you hadn't asked for: a hand, holding yours.", "+5 pain", (c) => c.skill("pain", 5)),
      S(15, "The bloom held three shapes at once and didn't fight you.", "+8 body", (c) => c.add("body", 8)),
      S(30, "Your bloom is part of you the way a hand is. Bloom-Tamer.", "Title: Bloom-Tamer · ×1.04 power here", (c) => c.add("spirit", 6)),
    ],
    title: "Bloom-Tamer",
  },
  {
    id: "grey-bureau",
    world: "grey",
    name: "Drill with the Bureau",
    jp: "局訓",
    blurb: "The Bureau's investigators drill every morning: forms, cases, relic-arms. Humans welcome.",
    from: 14,
    not: (l) => (l.race === "hungry" && !has(l, "grafted") ? "The Bureau doesn't drill hungry ones" : undefined),
    stats: [["body", 2], ["mind", 2], ["control", 1]],
    skills: [["fightiq", 1], ["study", 1]],
    lines: ["Case review, then the drill yard, then case review again.", "A senior investigator corrected your grip on the case handle. Twice.", "You ran the yard in full kit and came last, then second-last."],
    scenes: [
      S(5, "Your squad leader handed you a real case file to read. It had blood on it.", "+5 fight sense", (c) => c.skill("fightiq", 5)),
      S(15, "You took a training relic-arm apart and put it back faster than the instructor.", "+8 mind", (c) => c.add("mind", 8)),
      S(30, "The Bureau put your drill times up on the wall. Yard-Best.", "Title: Yard-Best · ×1.04 power here", (c) => c.add("body", 6)),
    ],
    title: "Yard-Best",
  },
  {
    id: "grey-quiet",
    world: "grey",
    name: "Keep the hunger quiet",
    jp: "静飢",
    blurb: "Sit in a crowded café and don't eat anyone. Humans: sit with the fear and don't run.",
    from: 10,
    stats: [["mind", 3], ["control", 2]],
    skills: [["stillness", 1]],
    lines: ["The café was full. You drank your coffee slowly.", "Someone cut their finger at the next table. You kept reading.", "You sat in the café until closing and left nothing behind but a tip."],
    scenes: [
      S(5, "The café's owner started bringing your coffee without asking. She knows.", "+5 stillness", (c) => c.skill("stillness", 5)),
      S(15, "A child sat at your table and fell asleep against your arm. You stayed very still.", "+8 mind", (c) => c.add("mind", 8)),
      S(30, "Whatever's hungry in this city, you can sit with it. Quiet-Cup, the café calls you.", "Title: Quiet-Cup · ×1.04 power here · +10 mood", (c) => c.add("mood", 10)),
    ],
    title: "Quiet-Cup",
  },
  // ---------------------------------------------------------------- The Cursed Capital
  {
    id: "capital-doll",
    world: "capital",
    name: "Hold the cursed doll",
    jp: "呪偶",
    blurb: "Hold a cursed training doll that attacks when your malice wavers. Keep it steady and it sleeps.",
    from: 10,
    not: noEnergy,
    stats: [["control", 4], ["spirit", 1]],
    skills: [["stillness", 1]],
    lines: ["The doll bit you three times before lunch. Then it slept.", "You fell asleep holding the doll. It didn't wake.", "You held the doll through a whole film and it didn't twitch."],
    scenes: [
      S(5, "Your doll slept through a sparring match you fought holding it.", "+5 stillness", (c) => c.skill("stillness", 5)),
      S(15, "You held three dolls at once, all asleep.", "+8 control", (c) => c.add("control", 8)),
      S(30, "Your malice runs so steady that cursed things nap near you. Doll-Keeper.", "Title: Doll-Keeper · ×1.04 power here", (c) => c.add("spirit", 6)),
    ],
    title: "Doll-Keeper",
  },
  {
    id: "capital-garden",
    world: "capital",
    name: "Tend your Walled Garden",
    jp: "庭造",
    blurb: "Raise your Walled Garden for a breath and tend what grows in it. Needs the Garden.",
    from: 16,
    not: (l) => (l.techs.some((t) => t.id === "garden") ? undefined : "You haven't raised a Walled Garden yet"),
    stats: [["spirit", 2], ["control", 2], ["mind", 1]],
    lines: ["Your garden stood for four breaths today.", "You moved one wall of the garden a step further out.", "Something new grew in your garden. You let it."],
    scenes: [
      S(5, "Your garden held for a full minute, and the curse you'd trapped in it gave up.", "+10 garden mastery", (c) => addMastery(c, "garden", 10)),
      S(15, "You raised your garden with one hand, the way the old masters do.", "+12 garden mastery", (c) => addMastery(c, "garden", 12)),
      S(30, "Your garden comes up whole between one heartbeat and the next. Gardener.", "Title: Gardener · ×1.04 power here", (c) => addMastery(c, "garden", 10)),
    ],
    title: "Gardener",
  },
  {
    id: "capital-patrol",
    world: "capital",
    name: "Walk the night patrol",
    jp: "夜回",
    blurb: "Walk the capital's back streets at night with a bag of salt and exorcise what's small.",
    from: 12,
    stats: [["body", 2], ["spirit", 2], ["mind", 1]],
    skills: [["eye", 1], ["fightiq", 1]],
    lines: ["Three small curses in an alley behind the station.", "Nothing all night but a cat with too many eyes. You left it.", "A curse in a vending machine. You exorcised it and got a free drink."],
    scenes: [
      S(5, "The shopkeepers on your route started leaving the back lights on for you.", "+5 eye", (c) => c.skill("eye", 5)),
      S(15, "You found a curse's nest before it hatched, and the school sent you a thank-you.", "+8 spirit", (c) => c.add("spirit", 8)),
      S(30, "Your streets are the quietest in the capital. Lamplighter, they call you.", "Title: Lamplighter · ×1.04 power here", (c) => c.skill("fightiq", 6)),
    ],
    title: "Lamplighter",
  },
  // ---------------------------------------------------------------- The Hunter's Wilds
  {
    id: "wilds-veil",
    world: "wilds",
    name: "Hold the aura veil",
    jp: "纏",
    blurb: "Keep your aura wrapped round you all day without a leak, waking and sleeping.",
    from: 10,
    not: noEnergy,
    stats: [["control", 3], ["body", 2]],
    skills: [["stillness", 1]],
    lines: ["You kept the veil on through breakfast, chores and a nap.", "It leaked once when you sneezed.", "You slept in the veil and woke up in it."],
    scenes: [
      S(5, "You kept the veil a whole day without a leak.", "+5 stillness", (c) => c.skill("stillness", 5)),
      S(15, "A hunter shook your hand and pulled theirs back. 'Steady,' they said.", "+8 control", (c) => c.add("control", 8)),
      S(30, "Your veil is a second skin. Tight-Veil.", "Title: Tight-Veil · ×1.04 power here", (c) => c.add("body", 6)),
    ],
    title: "Tight-Veil",
  },
  {
    id: "wilds-hunt",
    world: "wilds",
    name: "Track in the deep wilds",
    jp: "追跡",
    blurb: "Follow something big into the deep wilds for days, without being seen and without losing it.",
    from: 13,
    stats: [["body", 2], ["mind", 2], ["control", 1]],
    skills: [["eye", 1], ["shift", 1]],
    lines: ["Three days on its trail, and you saw it once.", "You lost it at a river and found it again by smell.", "It turned and looked at you. You didn't move. It went on."],
    scenes: [
      S(5, "You tracked a beast twice your size to its den and came home with a drawing of it.", "+5 eye", (c) => c.skill("eye", 5)),
      S(15, "You followed a hunter-killer for a week and it never knew.", "+8 mind", (c) => c.add("mind", 8)),
      S(30, "There's nothing in the wilds you can't follow. Trail-Keeper.", "Title: Trail-Keeper · ×1.04 power here", (c) => c.skill("shift", 6)),
    ],
    title: "Trail-Keeper",
  },
  {
    id: "wilds-water",
    world: "wilds",
    name: "Read the water glass",
    jp: "水見",
    blurb: "Put a leaf on a glass of water and pour your aura round it. What the water does is what your aura is.",
    from: 12,
    not: noEnergy,
    stats: [["spirit", 3], ["mind", 2]],
    skills: [["study", 1]],
    lines: ["The leaf turned a little. You made it turn more.", "The water went a shade sweeter. You think.", "You kept the glass changing for an hour."],
    scenes: [
      S(5, "The water spilled over the glass's lip and kept rising.", "+5 study", (c) => c.skill("study", 5)),
      S(15, "You made the glass do something nobody in your town had seen it do.", "+8 spirit", (c) => c.add("spirit", 8)),
      S(30, "You know your aura's nature as well as your own name. Glass-Reader.", "Title: Glass-Reader · ×1.04 power here", (c) => c.add("mind", 6)),
    ],
    title: "Glass-Reader",
  },
  // ---------------------------------------------------------------- The Tome Kingdom
  {
    id: "grimoire-read",
    world: "grimoire",
    name: "Read your tome aloud",
    jp: "朗読",
    blurb: "Read your tome's pages aloud until the words come off the page. Each page written makes it count for more. Needs a tome.",
    from: 14,
    not: (l) => (has(l, "tome") ? undefined : "You haven't bound a tome yet"),
    stats: [["mind", 3], ["spirit", 2]],
    skills: [["study", 1]],
    lines: ["You read your tome aloud in the barracks until someone threw a boot.", "A word came off the page and hung in the air for a moment.", "You read the same page forty times. On the fortieth it read you back."],
    scenes: [
      S(5, "Your tome turned its own page while you read. It wanted you to see the next one.", "+5 study", (c) => c.skill("study", 5)),
      S(15, "A blank page in your tome went warm in your hands and something began to write itself on it.", "+1 tome page", (c) => { c.l.flags.tomePages = Math.min(12, (c.l.flags.tomePages ?? 0) + 1); }),
      S(30, "You and your tome read together now, not you reading it. Page-Friend.", "Title: Page-Friend · ×1.04 power here · +1 tome page", (c) => { c.l.flags.tomePages = Math.min(12, (c.l.flags.tomePages ?? 0) + 1); }),
    ],
    title: "Page-Friend",
  },
  {
    id: "grimoire-squad",
    world: "grimoire",
    name: "Drill with the squad",
    jp: "団訓",
    blurb: "The squads drill together: spells in formation, shields up, rotate. Even the misfits.",
    from: 15,
    stats: [["body", 2], ["control", 2], ["charm", 1]],
    skills: [["fightiq", 1]],
    lines: ["Shields up, rotate, fire. Again. Again.", "The squad's formation broke round you and closed again. It's getting better.", "You drilled with the squad's worst mage and made them look good."],
    scenes: [
      S(5, "The squad started waiting for you before they rotated.", "+5 fight sense", (c) => c.skill("fightiq", 5)),
      S(15, "Your squad ran a formation drill clean in front of a captain.", "+8 control", (c) => c.add("control", 8)),
      S(30, "Squads ask to borrow you for drills. Formation-Heart.", "Title: Formation-Heart · ×1.04 power here", (c) => c.add("charm", 6)),
    ],
    title: "Formation-Heart",
  },
  {
    id: "grimoire-body",
    world: "grimoire",
    name: "Train without mana",
    jp: "無力鍛",
    blurb: "Train the body the null-born way: no mana, only muscle, a thousand swings with something heavy.",
    from: 10,
    stats: [["body", 5]],
    skills: [["weights", 1], ["pain", 1]],
    lines: ["A thousand swings of a tree trunk before breakfast.", "Your hands bled and you kept going.", "The mages laughed. You did another thousand."],
    scenes: [
      S(5, "Your arms stopped shaking at nine hundred swings. Then at a thousand.", "+5 weights", (c) => c.skill("weights", 5)),
      S(15, "A mage's spell hit you in sparring and you just kept walking.", "+8 body", (c) => c.add("body", 8)),
      S(30, "Nobody in the kingdom laughs at your training any more. Thousand-Swing.", "Title: Thousand-Swing · ×1.04 power here", (c) => c.skill("pain", 6)),
    ],
    title: "Thousand-Swing",
  },
  // ---------------------------------------------------------------- Hero City
  {
    id: "heroes-academy",
    world: "heroes",
    name: "Drill at the academy",
    jp: "学訓",
    blurb: "Hero City's academy has an open gym and a rescue course. Anyone can drill there after school.",
    from: 12,
    stats: [["body", 3], ["control", 2]],
    skills: [["fightiq", 1]],
    lines: ["The rescue course in under four minutes. Nearly.", "You carried a training dummy out of a smoke room twice.", "The gym's machines are made for gifts. You broke one with yours."],
    scenes: [
      S(5, "A teacher wrote your rescue course time on the board.", "+5 fight sense", (c) => c.skill("fightiq", 5)),
      S(15, "You beat the academy's best student on the course, by a breath.", "+8 body", (c) => c.add("body", 8)),
      S(30, "The academy uses your run to teach the course now. Course-Setter.", "Title: Course-Setter · ×1.04 power here", (c) => c.add("control", 6)),
    ],
    title: "Course-Setter",
  },
  {
    id: "heroes-patrol",
    world: "heroes",
    name: "Help on the streets",
    jp: "人助",
    blurb: "Carry shopping, find lost cats, stop a bag-snatcher. A hero is someone who helps, gift or not.",
    from: 8,
    stats: [["charm", 3], ["body", 2]],
    lines: ["You carried an old man's shopping up six floors.", "You found three lost cats and one lost child.", "A bag-snatcher ran right into you. Not by chance."],
    scenes: [
      S(5, "A shop on your street put a little sign up: 'Our hero.'", "+5 karma", (c) => { c.l.karma = (c.l.karma ?? 0) + 5; }),
      S(15, "The local paper ran a small story about you, with a blurry photo.", "+8 charm, +5 karma", (c) => { c.add("charm", 8); c.l.karma = (c.l.karma ?? 0) + 5; }),
      S(30, "The whole neighbourhood knows your name, and smiles when they say it. Neighbour-Hero.", "Title: Neighbour-Hero · ×1.04 power here · +10 karma", (c) => { c.l.karma = (c.l.karma ?? 0) + 10; }),
    ],
    title: "Neighbour-Hero",
  },
  {
    id: "heroes-gift",
    world: "heroes",
    name: "Push your gift to its limit",
    jp: "限界",
    blurb: "Use your gift until it hurts, then a little more. The limit moves. Gifted only.",
    from: 10,
    not: (l) => (has(l, "giftless") && !has(l, "ember") ? "You have no gift to push (yet)" : undefined),
    stats: [["spirit", 3], ["control", 1], ["body", 1]],
    skills: [["pain", 1]],
    lines: ["You used your gift until your nose bled.", "The limit moved a finger's width today.", "Your gift did something new at the very edge, and then you fainted."],
    scenes: [
      S(5, "Your gift held for twice as long as last month.", "+5 pain", (c) => c.skill("pain", 5)),
      S(15, "You found something your gift can do that nobody told you about.", "+8 spirit", (c) => c.add("spirit", 8)),
      S(30, "Your gift has no edge you haven't been to. Limit-Breaker.", "Title: Limit-Breaker · ×1.04 power here", (c) => c.add("control", 6)),
    ],
    title: "Limit-Breaker",
  },
  // ---------------------------------------------------------------- The Lantern Era
  {
    id: "lantern-breath",
    world: "lantern",
    name: "Breathe on the mountain",
    jp: "山息",
    blurb: "Run the thin-air mountain with a gourd you have to burst by breathing into it. The Order's first training.",
    from: 10,
    not: (l) => (has(l, "demon") ? "Demons don't breathe this way" : undefined),
    stats: [["body", 3], ["spirit", 2]],
    skills: [["breath", 1]],
    lines: ["You ran the mountain before dawn and blew into the gourd until it creaked.", "Your lungs burned in the thin air. You kept the breath going.", "You slept and kept breathing the Order's way."],
    scenes: [
      S(5, "The gourd cracked. Your teacher brought out a bigger one.", "+5 breath", (c) => c.skill("breath", 5)),
      S(15, "You ran the mountain's whole trail without breaking the breath once.", "+8 body", (c) => c.add("body", 8)),
      S(30, "You burst the iron-banded gourd the Order keeps for its best. Gourd-Breaker.", "Title: Gourd-Breaker · ×1.04 power here", (c) => c.add("spirit", 6)),
    ],
    title: "Gourd-Breaker",
  },
  {
    id: "lantern-waterfall",
    world: "lantern",
    name: "Cut the waterfall",
    jp: "滝斬",
    blurb: "Stand under the waterfall and cut it in half with one stroke, so for a moment it falls in two.",
    from: 12,
    not: (l) => (has(l, "demon") ? "Demons don't train this way" : undefined),
    stats: [["body", 2], ["control", 3]],
    skills: [["fightiq", 1]],
    lines: ["The waterfall knocked your sword down a hundred times.", "For a moment, the water parted. Then it hit you in the face.", "You stood in the falls until your fingers went white."],
    scenes: [
      S(5, "You cut the waterfall for a heartbeat. You saw the rock behind it.", "+5 fight sense", (c) => c.skill("fightiq", 5)),
      S(15, "The waterfall stayed cut for three breaths.", "+8 control", (c) => c.add("control", 8)),
      S(30, "The fall parts when you walk under it now, before you draw. Fall-Cutter.", "Title: Fall-Cutter · ×1.04 power here", (c) => c.add("body", 6)),
    ],
    title: "Fall-Cutter",
  },
  {
    id: "lantern-hunt",
    world: "lantern",
    name: "Walk the dusk road",
    jp: "暮道",
    blurb: "Walk the roads at dusk when the demons come out. Humans hunt; demons, of course, are hunted.",
    from: 14,
    stats: [["body", 2], ["spirit", 2], ["mind", 1]],
    skills: [["eye", 1], ["pain", 1]],
    lines: ["A lantern on the road, and something just past its light.", "You walked till dawn and nothing came. Somehow that was worse.", "A demon on the road. One of you walked away."],
    scenes: [
      S(5, "The villages on your road started leaving their lanterns lit for you.", "+5 eye", (c) => c.skill("eye", 5)),
      S(15, "You walked the dusk road from end to end, and it was safe behind you.", "+8 spirit", (c) => c.add("spirit", 8)),
      S(30, "The dusk road's people say its name and yours together. Dusk-Walker.", "Title: Dusk-Walker · ×1.04 power here", (c) => c.skill("pain", 6)),
    ],
    title: "Dusk-Walker",
  },
];

const BY_ID = new Map(REGIMENS.map((r) => [r.id, r]));
export const regimen = (id: string) => BY_ID.get(id);
export const regimensOf = (w: WorldId) => REGIMENS.filter((r) => r.world === w);
export const sessions = (l: Pick<Life, "flags">, id: string) => l.flags[`reg:${id}:n`] ?? 0;
export const milestoneOf = (l: Pick<Life, "flags">, id: string) => l.flags[`reg:${id}:m`] ?? 0;
/** The titles this life has earned from finished regimens, in every world it's lived in. */
export const regimenTitles = (l: Pick<Life, "flags">) => REGIMENS.filter((r) => milestoneOf(l, r.id) >= 3).map((r) => r.title);

/** The lasting edge in this world from the regimens you finished here. */
export function regimenMult(l: Pick<Life, "flags" | "world">): number {
  let n = 0;
  for (const r of regimensOf(l.world)) if (milestoneOf(l, r.id) >= 3) n++;
  return Math.pow(REGIMEN_EDGE, n);
}

/** The next scene a regimen will play, and after how many more sessions. */
export function nextScene(l: Pick<Life, "flags">, r: Regimen): { scene: Scene; left: number } | undefined {
  const m = milestoneOf(l, r.id);
  const s = r.scenes[m];
  return s ? { scene: s, left: Math.max(0, s.at - sessions(l, r.id)) } : undefined;
}

/** The Train-tab actions for this world's regimens. */
export function regimenActions(c: Ctx): ActionDef[] {
  return regimensOf(c.w.id).map((r) => ({
    id: `reg:${r.id}`,
    group: "train" as const,
    label: r.name,
    blurb: r.blurb,
    cost: 1,
    can: (c: Ctx) => {
      if (c.l.age < r.from) return `From age ${r.from}`;
      return r.not?.(c.l) ?? true;
    },
    run: (c: Ctx) => {
      const parts: string[] = [];
      for (const [s, n] of r.stats) {
        const g = c.gain(s, n);
        if (g >= 0.05) parts.push(`+${g.toFixed(1)} ${s}`);
      }
      for (const [k, n] of r.skills ?? []) c.skill(k, n);
      const n = (c.l.flags[`reg:${r.id}:n`] = sessions(c.l, r.id) + 1);
      c.log(`${c.pick(r.lines)} ${parts.length ? `(${parts.join(", ")})` : "(you're at your peak here)"} · ${r.name}: ${n} session${n === 1 ? "" : "s"}`);
      const m = milestoneOf(c.l, r.id);
      const s = r.scenes[m];
      if (s && n >= s.at) {
        c.l.flags[`reg:${r.id}:m`] = m + 1;
        s.run(c);
        c.log(`${s.text} (${s.gives})`, "power");
      }
    },
  }));
}
