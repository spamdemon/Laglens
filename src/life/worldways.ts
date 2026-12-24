// Kakusei Life: what makes each world its own (since 0.26), beyond its power:
//
// - Time: every world's years run at their own pace on a body. On the Pale
//   Shore a year barely touches you; under the Sand Kingdoms' suns it wears
//   you faster. A world's pace stretches or shortens your lifespan there.
// - Jobs: two trades only that world has, next to the ten every world shares.
// - Scenarios: a story of three parts only that world tells. A part comes when
//   its omen falls (never the story's dice), you choose, and the next part
//   comes a few years later.
//
// Every name and story here is Kakusei's own.
import { clamp, type Ctx, type LifeEvent, type WorldId } from "./core.ts";
import { omen } from "./story.ts";

// ------------------------------------------------------------------ time

export interface TimeFlow {
  /** How fast a year here ages your body: 1 is ordinary, 0.5 half as fast. */
  rate: number;
  name: string;
  blurb: string;
}

export const TIME_FLOW: Record<WorldId, TimeFlow> = {
  tenka: { rate: 1, name: "Steady years", blurb: "Tenka's years are ordinary years; its masters just use every one of them." },
  valleys: { rate: 1, name: "Seasons of war", blurb: "The valleys keep ordinary time, counted in wars and the peace between them." },
  shore: { rate: 0.5, name: "The slow tide", blurb: "Time on the Pale Shore barely touches a soul: a year here wears you like half a year anywhere else." },
  sands: { rate: 1.2, name: "Quick suns", blurb: "The desert suns burn hot and fast: every year here wears you like a year and a fifth." },
  grey: { rate: 1, name: "City time", blurb: "Grey City runs on clocks and shifts, like anywhere else." },
  lantern: { rate: 0.9, name: "The long night", blurb: "Nights here are long and days short; a body ages a little slower in the dark." },
  capital: { rate: 1, name: "The quiet centuries", blurb: "The capital keeps ordinary time, though its curses don't age at all." },
  wilds: { rate: 0.85, name: "Old growth", blurb: "The wilds grow slow and live long; so do the people in them." },
  grimoire: { rate: 0.75, name: "Mana-thick years", blurb: "Mana hangs so thick in the Tome Kingdom that it slows the years down: three of them wear you like two and a quarter." },
  heroes: { rate: 1.1, name: "The fast city", blurb: "Hero City never stops: every year here wears you like a year and a tenth." },
};

/** A lifespan in a world: its pace stretches or shortens it. */
export const flowSpan = (w: WorldId, span: number) => span / (TIME_FLOW[w]?.rate ?? 1);

// ------------------------------------------------------------------ jobs

/** Two trades each world has of its own: same ranks as every job, its own wage, stat and perk. */
export const WORLD_JOBS: { worlds: WorldId[]; id: string; name: string; jp: string; blurb: string; work: string; stat: "body" | "mind" | "charm" | "control" | "spirit"; pay: number; god: string; title: string; perk: string; kind: "fight" | "lore" | "renown" | "karma" | "trade" }[] = [
  { worlds: ["tenka"], id: "w-tenka-fighter", name: "Tournament fighter", jp: "闘", blurb: "Bouts for purses in every town square of Tenka.", work: "Fight a bout", stat: "body", pay: 12, god: "tyr", title: "Unbeaten of Under-Heaven", perk: "Purses and renown; every bout is a real fight.", kind: "fight" },
  { worlds: ["tenka"], id: "w-tenka-dojo", name: "Dojo keeper", jp: "道", blurb: "Keep a dojo, teach its forms, sweep its floor.", work: "Teach a class", stat: "control", pay: 10, god: "athena", title: "Keeper of the Thousand Forms", perk: "Steady pay; teaching sharpens your own control.", kind: "lore" },
  { worlds: ["valleys"], id: "w-valleys-courier", name: "Valley courier", jp: "飛", blurb: "Carry sealed letters between hidden villages.", work: "Run a letter", stat: "body", pay: 11, god: "hermes", title: "Wind Between the Valleys", perk: "Good pay; now and then someone wants the letter.", kind: "fight" },
  { worlds: ["valleys"], id: "w-valleys-sealer", name: "Vein sealer", jp: "封", blurb: "Seal scrolls, doors and the odd monster.", work: "Seal a scroll", stat: "control", pay: 12, god: "thoth", title: "Hand That Closes", perk: "Control grows; old secrets pass through your hands.", kind: "lore" },
  { worlds: ["shore"], id: "w-shore-ferry", name: "Ferry hand", jp: "渡", blurb: "Row souls across to where they're going.", work: "Row a crossing", stat: "spirit", pay: 9, god: "hades", title: "Last Oar of the Shore", perk: "Good karma; the souls remember you.", kind: "karma" },
  { worlds: ["shore"], id: "w-shore-warden", name: "Shore warden", jp: "番", blurb: "Watch the shore for wraiths coming up out of the tide.", work: "Walk the tideline", stat: "body", pay: 12, god: "anubis", title: "Wall at the Water's Edge", perk: "Renown, and wraiths to fight.", kind: "fight" },
  { worlds: ["sands"], id: "w-sands-caravan", name: "Caravan guard", jp: "隊", blurb: "Ride with the spice caravans across the dunes.", work: "Ride a caravan", stat: "body", pay: 12, god: "set", title: "Lion of the Dune Roads", perk: "Good pay; raiders now and then.", kind: "fight" },
  { worlds: ["sands"], id: "w-sands-motesmith", name: "Mote smith", jp: "砂", blurb: "Spin motes into glass, lamps and blades.", work: "Spin glass", stat: "control", pay: 11, god: "ra", title: "Glassmaster of the Towers", perk: "Pieces to sell; your control grows.", kind: "trade" },
  { worlds: ["grey"], id: "w-grey-bureau", name: "Bureau investigator", jp: "捜", blurb: "Hunt the hungry for the city's Bureau.", work: "Work a case", stat: "mind", pay: 13, god: "tyr", title: "Bloodhound of the Bureau", perk: "Pay and renown; the hungry fight back.", kind: "fight" },
  { worlds: ["grey"], id: "w-grey-cafe", name: "Cafe keeper", jp: "珈", blurb: "A quiet cafe where anyone, hungry or not, can sit.", work: "Open the cafe", stat: "charm", pay: 9, god: "freyja", title: "Keeper of the Neutral Table", perk: "Calm, friends and good karma.", kind: "karma" },
  { worlds: ["lantern"], id: "w-lantern-lamp", name: "Lamp keeper", jp: "灯", blurb: "Keep the village lanterns burning through the night.", work: "Keep the lamps", stat: "spirit", pay: 9, god: "ra", title: "Last Flame Before Dawn", perk: "Good karma; demons test the light.", kind: "karma" },
  { worlds: ["lantern"], id: "w-lantern-swordsmith", name: "Night-steel smith", jp: "刀", blurb: "Forge blades that cut what walks at night.", work: "Fold night-steel", stat: "body", pay: 13, god: "hephaestus", title: "Smith of the Dawn Edge", perk: "Pieces to sell; the Order pays well.", kind: "trade" },
  { worlds: ["capital"], id: "w-capital-exorcist", name: "Contract exorcist", jp: "祓", blurb: "Clear curses from schools, tunnels and hospitals, for a fee.", work: "Take a contract", stat: "control", pay: 13, god: "anubis", title: "Grade-Less Exorcist", perk: "Good pay; every contract is a curse to fight.", kind: "fight" },
  { worlds: ["capital"], id: "w-capital-archivist", name: "Curse archivist", jp: "録", blurb: "File every curse the Capital has ever seen: where, how strong, how it ended.", work: "File the night's reports", stat: "mind", pay: 11, god: "thoth", title: "Keeper of the Curse Rolls", perk: "Mind grows; quiet, careful work, and you learn what's out there.", kind: "lore" },
  { worlds: ["wilds"], id: "w-wilds-delver", name: "Ruin delver", jp: "探", blurb: "Dig through the old ruins for what they left behind.", work: "Delve a ruin", stat: "body", pay: 11, god: "hermes", title: "First Into Every Ruin", perk: "Finds to sell; beasts nest in ruins.", kind: "trade" },
  { worlds: ["wilds"], id: "w-wilds-tamer", name: "Beast tamer", jp: "獣", blurb: "Raise and train the wilds' beasts.", work: "Train a beast", stat: "charm", pay: 10, god: "freyja", title: "Voice the Beasts Obey", perk: "Calm and friends; now and then a beast bites.", kind: "karma" },
  { worlds: ["grimoire"], id: "w-grimoire-guild", name: "Guild mage", jp: "団", blurb: "Take mage-guild quests: monsters, escorts, errands.", work: "Take a quest", stat: "spirit", pay: 12, god: "odin", title: "Guild's Brightest Star", perk: "Pay and renown; quests go wrong.", kind: "fight" },
  { worlds: ["grimoire"], id: "w-grimoire-binder", name: "Book binder", jp: "綴", blurb: "Bind and mend grimoires for the noble houses.", work: "Bind a grimoire", stat: "mind", pay: 11, god: "thoth", title: "Binder of the Royal Library", perk: "Mind grows; spells you read while you work.", kind: "lore" },
  { worlds: ["heroes"], id: "w-heroes-sidekick", name: "Hero sidekick", jp: "助", blurb: "Work under a licensed hero; carry their bag, sometimes save the day.", work: "Go on patrol", stat: "body", pay: 11, god: "tyr", title: "The Hero's Hero", perk: "Renown; villains on patrol.", kind: "fight" },
  { worlds: ["heroes"], id: "w-heroes-support", name: "Support engineer", jp: "工", blurb: "Build gear for heroes' gifts.", work: "Build gear", stat: "mind", pay: 13, god: "hephaestus", title: "Maker of Legends' Gear", perk: "Pieces to sell; mind grows.", kind: "trade" },
];

/** What a world-only trade's shift brings besides pay, in words for the log. */
export function worldJobShift(c: Ctx, kind: (typeof WORLD_JOBS)[number]["kind"], rank: number, stat: string): string {
  const { l } = c;
  if (kind === "fight") {
    l.renown += 1;
    if (c.chance(0.15)) {
      const r = c.fight(c.local(c.w.foeKind, undefined, rank), { lethal: 0.1, title: "On the job" });
      return r.won ? ". It turned into a fight, and you won it" : ". It turned into a fight";
    }
    return "";
  }
  if (kind === "lore") {
    c.add(stat === "control" ? "control" : "mind", 0.7);
    return "";
  }
  if (kind === "karma") {
    l.stats.mood = clamp(l.stats.mood + 2);
    if (c.chance(0.4)) {
      l.karma = clamp((l.karma ?? 0) + 1, -100, 100);
      return ". Someone will remember it";
    }
    return "";
  }
  const sale = c.int(5, 25) * (1 + rank);
  l.money += sale;
  return `, and a piece that sold for ${sale}`;
}

// ------------------------------------------------------------------ scenarios

interface Part {
  ages: [number, number];
  text: string;
  choices: { id: string; label: string; run: (c: Ctx) => void }[];
}
export interface Scenario {
  world: WorldId;
  id: string;
  name: string;
  blurb: string;
  parts: [Part, Part, Part];
}

const won = (c: Ctx, tierUp: number, name: string, lethal = 0.2) => c.fight(c.foe(clamp(c.tier() + tierUp, 1, 10), c.w.foeKind, name), { lethal, title: name.replace(/^./, (x) => x.toUpperCase()) }).won;
const karma = (c: Ctx, n: number) => (c.l.karma = clamp((c.l.karma ?? 0) + n, -100, 100));

export const SCENARIOS: Scenario[] = [
  {
    world: "tenka", id: "heaven-cup", name: "The Heaven Cup", blurb: "Under-Heaven's great tournament, from the qualifiers to the final.",
    parts: [
      { ages: [14, 45], text: "A herald nailed the Heaven Cup's notice to the dojo gate: qualifiers in the capital, open to anyone with the fare.", choices: [
        { id: "enter", label: "Enter the qualifiers", run: (c) => { if (won(c, 0, "a qualifier's opponent", 0.05)) { c.l.renown += 4; c.log("You made it through the qualifiers.", "good"); } else c.l.flags["sc:heaven-cup:lost"] = 1; } },
        { id: "watch", label: "Watch from the stands", run: (c) => { c.skill("eye", 4); c.log("You watched every bout and learned from all of them."); } },
      ] },
      { ages: [15, 60], text: "The Heaven Cup again. In the semifinal waits a fighter whose Ki nobody can read: it moves like water.", choices: [
        { id: "fight", label: "Fight them head on", run: (c) => { if (won(c, 1, "the water-Ki fighter", 0.1)) { c.l.renown += 8; c.log("You beat the water-Ki fighter in front of the whole city.", "power"); } } },
        { id: "study", label: "Study their Ki first", run: (c) => { c.gain("control", 6); c.log("You watched them for a week before the bout and understood a little of how they move."); } },
      ] },
      { ages: [16, 80], text: "The final of the Heaven Cup: the reigning champion, who hasn't lost in eleven years, bows to you.", choices: [
        { id: "fight", label: "Fight the champion", run: (c) => { if (won(c, 2, "the Heaven Cup champion", 0.15)) { c.l.renown += 20; c.l.flags["won:heaven-cup"] = 1; c.log("You won the Heaven Cup. Every child in Tenka knows your name.", "power"); } } },
        { id: "bow", label: "Bow, and leave it for next year", run: (c) => { c.l.stats.mood = clamp(c.l.stats.mood + 5); c.log("You bowed back and walked out. Some fights can wait."); } },
      ] },
    ],
  },
  {
    world: "valleys", id: "ash-scroll", name: "The Ash Clan's Scroll", blurb: "A sealed scroll from a burned clan, and everyone who wants it.",
    parts: [
      { ages: [12, 50], text: "In a burned-out storehouse you found a scroll sealed with a clan mark nobody has worn in a century.", choices: [
        { id: "open", label: "Break the seal", run: (c) => { c.add("control", 4); c.l.flags["sc:ash-scroll:open"] = 1; c.log("Inside: the Ash clan's way of letting the Vein run all at once.", "power"); } },
        { id: "archive", label: "Take it to the archive sealed", run: (c) => { karma(c, 3); c.l.renown += 3; c.log("The archivists bowed very low."); } },
      ] },
      { ages: [13, 60], text: "Hunters in grey came to your door: they want the Ash scroll, and they know you've seen it.", choices: [
        { id: "fight", label: "Fight them off", run: (c) => { if (won(c, 1, "a scroll hunter", 0.2)) c.log("They won't come back.", "good"); } },
        { id: "hide", label: "Go to ground for a season", run: (c) => { c.l.money = Math.max(0, c.l.money - 30); c.log("You hid in the cedar mist until they gave up."); } },
      ] },
      { ages: [14, 80], text: "An old woman with the Ash mark on her wrist found you: the clan's last survivor.", choices: [
        { id: "learn", label: "Ask her to teach you", run: (c) => { if (c.l.flags["sc:ash-scroll:open"]) c.gainAb("art-valleys-torrent", "The Ash clan's last survivor taught you:"); else { c.gain("spirit", 6); c.log("She taught you what she could without the scroll."); } } },
        { id: "home", label: "Help her rebuild the clan house", run: (c) => { karma(c, 5); c.addPerson("friend", { age: 80, bond: 70 }); c.log("You raised a new roof over the Ash clan's house."); } },
      ] },
    ],
  },
  {
    world: "shore", id: "ferry-strike", name: "The Ferry Stops", blurb: "The ferry stops running, and the shore fills with souls.",
    parts: [
      { ages: [10, 200], text: "The ferry stopped running. Souls are piling up on the shore, and the wraiths can smell them.", choices: [
        { id: "guard", label: "Guard the waiting souls", run: (c) => { if (won(c, 0, "a wraith on the tideline", 0.15)) { karma(c, 4); c.log("The souls you guarded thanked you, one by one.", "good"); } } },
        { id: "row", label: "Row a boat across yourself", run: (c) => { c.gain("spirit", 5); karma(c, 2); c.log("You rowed until your hands blistered."); } },
      ] },
      { ages: [11, 300], text: "Masked rebels stopped the ferry: they say the far side isn't what anyone was promised.", choices: [
        { id: "join", label: "Listen to them", run: (c) => { c.gain("mind", 5); c.l.flags["sc:ferry-strike:rebel"] = 1; c.log("What they told you about the far side kept you up for a year."); } },
        { id: "stop", label: "Stop them", run: (c) => { if (won(c, 1, "a masked rebel", 0.2)) { c.l.renown += 6; c.log("The ferry ran again."); } } },
      ] },
      { ages: [12, 400], text: "The Long Watch offered you a rank, for what you did when the ferry stopped.", choices: [
        { id: "take", label: "Take the rank", run: (c) => { c.l.renown += 10; c.l.money += 80; c.log("You wear the Watch's badge now.", "power"); } },
        { id: "free", label: "Stay your own soul", run: (c) => { c.gainAb("art-shore-tide", "Walking the shore alone, you learned:"); } },
      ] },
    ],
  },
  {
    world: "sands", id: "buried-tower", name: "The Buried Tower", blurb: "A tower from the Tower Age, under the dunes.",
    parts: [
      { ages: [14, 50], text: "A sandstorm uncovered the top of a tower from the Tower Age. A merchant is hiring diggers.", choices: [
        { id: "dig", label: "Dig for the merchant", run: (c) => { c.l.money += 40; c.gain("body", 4); c.log("You dug until you hit a door.", "good"); } },
        { id: "alone", label: "Dig at night, alone", run: (c) => { c.l.flags["sc:buried-tower:alone"] = 1; c.gain("body", 3); c.log("You found your own way in."); } },
      ] },
      { ages: [15, 60], text: "Inside the tower, a guardian of glass and motes woke up when you walked in.", choices: [
        { id: "fight", label: "Fight the guardian", run: (c) => { if (won(c, 1, "the tower's glass guardian", 0.25)) c.log("It shattered into a million motes.", "power"); } },
        { id: "talk", label: "Speak the old tongue to it", run: (c) => { c.gain("mind", 6); c.log("It stopped, listened, and let you pass."); } },
      ] },
      { ages: [16, 80], text: "At the tower's heart, a mote core the size of a fist, still turning after a thousand years.", choices: [
        { id: "take", label: "Take it into yourself", run: (c) => { c.gainAb("art-sands-tempest", "The tower's mote core woke something in you:"); } },
        { id: "sell", label: "Sell it to the merchant princes", run: (c) => { c.l.money += 300; c.log("You'll never need to work again, if you're careful.", "good"); } },
      ] },
    ],
  },
  {
    world: "grey", id: "bureau-offer", name: "The Bureau's Offer", blurb: "The Bureau wants an informant, and the hungry want a friend.",
    parts: [
      { ages: [14, 50], text: "A Bureau investigator slid a card across the table: they pay well for names.", choices: [
        { id: "take", label: "Take the card", run: (c) => { c.l.money += 50; karma(c, -2); c.l.flags["sc:bureau-offer:bureau"] = 1; c.log("You're on the Bureau's books now."); } },
        { id: "refuse", label: "Slide it back", run: (c) => { karma(c, 2); c.log("They smiled like they'd be back."); } },
      ] },
      { ages: [15, 60], text: "A hungry child hid in your stairwell, starving and terrified.", choices: [
        { id: "hide", label: "Hide the child", run: (c) => { karma(c, 6); c.l.stats.mood = clamp(c.l.stats.mood + 4); c.log("You fed them and found them a safe cafe.", "good"); } },
        { id: "report", label: "Call the Bureau", run: (c) => { c.l.money += 40; karma(c, -6); c.log("They took the child away."); } },
      ] },
      { ages: [16, 80], text: "The masks came back to Grey City. Bureau and hungry both want you on their side.", choices: [
        { id: "bureau", label: "Stand with the Bureau", run: (c) => { if (won(c, 1, "a masked hungry one", 0.25)) { c.l.renown += 12; c.log("The Bureau gave you a medal.", "power"); } } },
        { id: "hungry", label: "Stand with the hungry", run: (c) => { c.gainAb("art-grey-graft", "The hungry shared their old way:"); karma(c, 3); } },
      ] },
    ],
  },
  {
    world: "lantern", id: "lantern-out", name: "The Lantern Goes Out", blurb: "A village lantern fails, and the night comes in.",
    parts: [
      { ages: [12, 50], text: "The lantern at the village edge went out and won't relight. Something is breathing in the dark past it.", choices: [
        { id: "watch", label: "Keep watch all night", run: (c) => { if (won(c, 0, "a demon at the dark edge", 0.25)) { karma(c, 4); c.log("You held the edge until dawn.", "good"); } } },
        { id: "fetch", label: "Run for the Order", run: (c) => { c.gain("body", 4); c.log("You ran through the night and brought a swordsman back."); } },
      ] },
      { ages: [13, 60], text: "A demon spoke to you through the dark: it remembers being a person, and wants to talk.", choices: [
        { id: "talk", label: "Talk to it", run: (c) => { c.gain("mind", 6); c.l.flags["sc:lantern-out:talked"] = 1; c.log("It told you about the one who made it."); } },
        { id: "cut", label: "Cut it down", run: (c) => { if (won(c, 1, "the speaking demon", 0.2)) c.log("Its last words were a thank-you.", "power"); } },
      ] },
      { ages: [14, 80], text: "The one who made the demons came to your village himself, at the start of the longest night.", choices: [
        { id: "fight", label: "Stand in his way", run: (c) => { if (won(c, 2, "the maker of demons", 0.3)) { c.l.renown += 20; c.l.flags["won:long-night"] = 1; c.log("Dawn came, and he didn't.", "power"); } } },
        { id: "breathe", label: "Breathe as the old masters did", run: (c) => { c.gainAb("art-lantern-still", "In the longest night you learned:"); } },
      ] },
    ],
  },
  {
    world: "capital", id: "shrine-box", name: "The Shrine Box", blurb: "A sealed box of old Malice, the curse inside it, and the art that mends what curses break.",
    parts: [
      { ages: [12, 50], text: "In the academy's storeroom: a box sealed with paper charms, warm to the touch, whispering.", choices: [
        { id: "seal", label: "Seal it again, tighter", run: (c) => { c.add("control", 5); karma(c, 2); c.log("The whispering stopped.", "good"); } },
        { id: "open", label: "Open it", run: (c) => { c.add("spirit", 8); karma(c, -3); c.l.flags["sc:shrine-box:open"] = 1; c.log("Old Malice poured into you, and something else walked out.", "power"); } },
      ] },
      { ages: [13, 60], text: "The curse from the shrine box has been feeding in the city. It wants you.", choices: [
        { id: "fight", label: "Hunt it down", run: (c) => { if (won(c, 1, "the curse from the shrine box", 0.3)) { c.l.renown += 8; c.log("You exorcised it.", "power"); } } },
        { id: "veil", label: "Veil the district and call your seniors", run: (c) => { c.gain("mind", 5); c.log("Your seniors handled it; you watched how."); } },
      ] },
      { ages: [14, 80], text: "The academy doctor saw your wounds and offered to teach you Turned malice: running Malice backwards so it mends.", choices: [
        { id: "learn", label: "Learn Turned malice", run: (c) => { c.learn("turned", 30); c.log("The doctor showed you how to turn Malice back on itself. Your wounds will close now, if you practise.", "power"); } },
        { id: "later", label: "Not yet", run: (c) => { c.log("The doctor shrugged: the offer stands."); c.l.flags["sc:shrine-box:later"] = 1; } },
      ] },
    ],
  },
  {
    world: "wilds", id: "ruin-map", name: "The Ruin Map", blurb: "A map to a ruin from the Age of Ruins, and what waits in it.",
    parts: [
      { ages: [14, 50], text: "A dying delver pressed a map into your hand: a ruin nobody's found.", choices: [
        { id: "go", label: "Go at once", run: (c) => { c.gain("body", 4); c.l.flags["sc:ruin-map:go"] = 1; c.log("You packed light and left that night."); } },
        { id: "sell", label: "Sell the map", run: (c) => { c.l.money += 60; c.log("A guild bought it without haggling."); } },
      ] },
      { ages: [15, 60], text: "The ruin's gate is guarded by a beast older than the guild.", choices: [
        { id: "fight", label: "Fight the beast", run: (c) => { if (won(c, 1, "the ruin's old beast", 0.25)) c.log("It fell across the gate.", "power"); } },
        { id: "tame", label: "Try to calm it", run: (c) => { c.add("charm", 4); c.log("It let you pass, watching."); } },
      ] },
      { ages: [16, 80], text: "In the ruin's last room, two things: a chest of old jewels and a stone that hums with aura.", choices: [
        { id: "jewels", label: "Take the jewels", run: (c) => { c.l.money += 250; c.log("Enough jewels to buy a town.", "good"); } },
        { id: "stone", label: "Take the humming stone", run: (c) => { c.gainAb("art-wilds-shell", "The ruin's stone taught your aura:"); } },
      ] },
    ],
  },
  {
    world: "grimoire", id: "unbound-page", name: "The Unbound Page", blurb: "A page torn from a lost grimoire, and everyone who wants it bound again.",
    parts: [
      { ages: [12, 50], text: "A page blew into your window: torn from a grimoire, still glowing.", choices: [
        { id: "read", label: "Read it", run: (c) => { c.gain("spirit", 6); c.l.flags["sc:unbound-page:read"] = 1; c.log("The words moved while you read them.", "power"); } },
        { id: "give", label: "Give it to the guild", run: (c) => { c.l.renown += 4; c.l.money += 30; c.log("The guild paid a finder's fee."); } },
      ] },
      { ages: [13, 60], text: "A knight order wants the page, and they don't ask twice.", choices: [
        { id: "fight", label: "Refuse them", run: (c) => { if (won(c, 1, "a knight of the order", 0.2)) c.log("They rode off to think about it.", "good"); } },
        { id: "join", label: "Ride with them instead", run: (c) => { c.gain("body", 5); c.l.renown += 5; c.log("You rode with the order for a year."); } },
      ] },
      { ages: [14, 80], text: "The page's grimoire found you: it wants its page back, and maybe you with it.", choices: [
        { id: "bind", label: "Let it bind to you", run: (c) => { c.gainAb("art-grimoire-heart", "The lost grimoire's page settled into you:"); } },
        { id: "return", label: "Give the page back and walk away", run: (c) => { karma(c, 4); c.l.stats.mood = clamp(c.l.stats.mood + 5); c.log("The grimoire closed, satisfied."); } },
      ] },
    ],
  },
  {
    world: "heroes", id: "licence-exam", name: "The Licence Exam", blurb: "Hero City's licence exam, and what comes after.",
    parts: [
      { ages: [14, 40], text: "The hero licence exam is next month. Half who sit it fail the first round.", choices: [
        { id: "sit", label: "Sit the exam", run: (c) => { if (won(c, 0, "an exam examiner", 0.02)) { c.l.renown += 6; c.l.flags["sc:licence-exam:licensed"] = 1; c.log("You passed. Provisional licence.", "power"); } } },
        { id: "study", label: "Study a year first", run: (c) => { c.gain("mind", 6); c.log("You read every rescue report from the last ten years."); } },
      ] },
      { ages: [15, 60], text: "A building is coming down with people inside, and no licensed hero is near.", choices: [
        { id: "go", label: "Go in", run: (c) => { c.gain("body", 3); karma(c, 6); c.l.renown += 6; c.log("You carried out four people.", "good"); } },
        { id: "call", label: "Direct the crowd and call it in", run: (c) => { c.add("charm", 4); karma(c, 2); c.log("Nobody got trampled."); } },
      ] },
      { ages: [16, 80], text: "A villain with a gift nobody's seen before took the city's tower and asked for you by name.", choices: [
        { id: "fight", label: "Go up the tower", run: (c) => { if (won(c, 2, "the tower villain", 0.3)) { c.l.renown += 20; c.l.flags["won:tower"] = 1; c.log("The whole city watched you bring them down.", "power"); } } },
        { id: "push", label: "Push your gift past where it should go", run: (c) => { c.gainAb("art-heroes-dial", "On the stairs of the tower you found:"); } },
      ] },
    ],
  },
];

const evId = (s: Scenario, i: number) => `sc:${s.world}:${s.id}:${i}`;

/** Every scenario part as an event, so a choice can be answered (they never come up by chance). */
export const SCENARIO_EVENTS: LifeEvent[] = SCENARIOS.flatMap((s) =>
  s.parts.map((p, i) => ({
    id: evId(s, i),
    ages: p.ages,
    weight: 0,
    text: () => p.text,
    choices: p.choices.map((ch) => ({ ...ch, run: (c: Ctx) => { c.l.flags[`sc:${s.id}`] = i + 1; c.l.flags[`sc:${s.id}:at`] = c.l.age; ch.run(c); } })),
  })),
);

/** How far a life has come in a scenario: 0 to 3 parts. */
export const scenarioPart = (l: { flags: Record<string, number> }, id: string) => l.flags[`sc:${id}`] ?? 0;

/** This year's scenario part, if its omen falls: asks, and the year waits for an answer. */
export function scenarioYear(c: Ctx) {
  const { l, w } = c;
  if (l.pending || !l.alive) return;
  for (const s of SCENARIOS) {
    if (s.world !== w.id) continue;
    const at = scenarioPart(l, s.id);
    if (at >= 3) continue;
    const p = s.parts[at];
    if (l.age < p.ages[0] || l.age > p.ages[1]) continue;
    // The next part waits at least two years after the last.
    if (at > 0 && l.age - (l.flags[`sc:${s.id}:at`] ?? 0) < 2) continue;
    if (omen(l, `sc:${s.id}:${at}`) >= (at === 0 ? 0.1 : 0.25)) continue;
    c.log(`${s.name}${at ? `, part ${at + 1}` : ""}: ${p.text}`, "era");
    c.ask(evId(s, at), p.text, p.choices.map((x) => ({ id: x.id, label: x.label })));
    return;
  }
}
