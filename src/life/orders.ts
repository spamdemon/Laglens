// Kakusei Life: orders (since 0.30). Every world has bodies of people you can
// join: schools, guilds, corps, houses, crews and, in the Tome Kingdom, the
// knight squads. Join one from fifteen (an entry test at its own odds, once a
// year), serve it, and rise through five ranks by merit: missions you win, its
// own service, and the town doings that serve it. Each rank brings a little more
// of the order's edge, the third teaches the order's own art (a move), and the
// top is its head. One order at a time; leave whenever you like.
//
// The Tome Kingdom's squads take their knights through the knight exam
// (tomeking.ts) instead of a test, and its sixth squad, the Patchwork, takes
// anyone another squad turned down.
//
// Every name here is Kakusei's own.
import { clamp, type Ctx, type Life, type LifeFx, type WorldId } from "./core.ts";
import { powerNeed } from "./walls.ts";

export type OrderKind = "school" | "guild" | "corps" | "house" | "crew" | "squad";

export interface OrderDef {
  id: string;
  world: WorldId;
  name: string;
  jp: string;
  kind: OrderKind;
  blurb: string;
  /** What its entry test and its service weigh. */
  test: "body" | "mind" | "spirit" | "control" | "charm";
  /** Its edge: this much of a life effect for each rank you hold (rank 0 counts as one). */
  perk: { key: Exclude<keyof LifeFx, "gain" | "travel" | "regrow" | "nothieves" | "nobetray" | "unseal" | "floor" | "moodcap">; per: number; words: string };
  /** The order it's at odds with. */
  rival?: string;
  /** Takes anyone another order of its world turned down, with no test. */
  misfit?: boolean;
  /** Joins only through the knight exam (the Tome Kingdom's squads). */
  exam?: boolean;
  /** What the order's people do, for its service. */
  serve: string;
}

const RANKS: Record<OrderKind, [string, string, string, string, string]> = {
  school: ["Pupil", "Student", "Senior student", "Master", "Head of the school"],
  guild: ["Hand", "Member", "Senior member", "Elder", "Guildmaster"],
  corps: ["Cadet", "Warden", "Senior warden", "Lieutenant", "Commander"],
  house: ["Retainer", "Sworn retainer", "Steward", "Elder", "Head of the house"],
  crew: ["Deckhand", "Crew", "Bosun", "Mate", "Captain"],
  squad: ["Recruit", "Knight", "Senior knight", "Vice-captain", "Captain"],
};

export const rankName = (o: OrderDef, rank: number) => RANKS[o.kind][clamp(rank, 0, 4)];

/** Merit you need to reach each rank, from where you joined. */
export const ORDER_MERIT = [0, 6, 16, 30, 50];
/** And the rank in your world you need for the top two. */
export const ORDER_TIER = [0, 0, 3, 5, 7];
/** The rank that teaches the order's art. */
export const ORDER_ART_RANK = 2;
/** The top rank isn't given: you take the seat from its head in a duel, at your match or a little above. */
export const HEAD_RISE: [number, number] = [1.25, 1.5];
/** From this age. */
export const ORDER_AGE = 15;

const O = (o: OrderDef) => o;

export const ORDERS: OrderDef[] = [
  // The Hidden Valleys
  O({ id: "cedar-watch", world: "valleys", name: "The Cedar Watch", jp: "杉番", kind: "corps", test: "body", rival: "river-couriers", serve: "Stand a watch on the border cedars", blurb: "The valleys' border watch, living in the cedar tops and seeing everything that comes up the passes.", perk: { key: "safe", per: 0.02, words: "fewer ambushes find you" } }),
  O({ id: "ink-house", world: "valleys", name: "The Ink House", jp: "墨家", kind: "house", test: "control", serve: "Re-ink the valley's old seals", blurb: "The sealers' house: they keep the old seals on the valleys' dangerous places fresh, and write new ones.", perk: { key: "tech", per: 0.04, words: "world arts come quicker" } }),
  O({ id: "river-couriers", world: "valleys", name: "The River Couriers", jp: "川便", kind: "guild", test: "charm", rival: "cedar-watch", serve: "Carry a sealed message downriver", blurb: "They carry anything anywhere, no questions, and are paid well for not knowing what's in the box.", perk: { key: "money", per: 0.05, words: "more money" } }),
  // The Pale Shore
  O({ id: "warden-corps", world: "shore", name: "The Warden Corps", jp: "番衛", kind: "corps", test: "spirit", rival: "retinue", serve: "Walk a ward of the Shore", blurb: "The souls who keep the Shore safe from what comes up out of the dark water.", perk: { key: "safe", per: 0.02, words: "fewer ambushes find you" } }),
  O({ id: "ferrymen", world: "shore", name: "The Ferrymen", jp: "渡守", kind: "guild", test: "mind", serve: "Bring a boat of new souls in", blurb: "They meet every soul that comes over the water and bring it in, and some of them row back the other way.", perk: { key: "heal", per: 0.04, words: "wounds heal quicker" } }),
  O({ id: "retinue", world: "shore", name: "The High Houses' Retinue", jp: "侍従", kind: "house", test: "charm", rival: "warden-corps", serve: "Stand guard at a great house's door", blurb: "The guards and stewards of the Shore's great houses: well paid, well dressed, and watched.", perk: { key: "money", per: 0.05, words: "more money" } }),
  // The Sand Kingdoms
  O({ id: "caravan-league", world: "sands", name: "The Caravan League", jp: "隊商", kind: "guild", test: "charm", rival: "sun-guard", serve: "Guard a caravan to the next oasis", blurb: "Every caravan across the sands flies the League's flag or pays someone who does.", perk: { key: "discount", per: 0.03, words: "things cost less" } }),
  O({ id: "glass-scholars", world: "sands", name: "The Glass Scholars", jp: "硝学", kind: "school", test: "mind", serve: "Copy a pane of the glass books", blurb: "Keepers of the Glass Library, who read by noon light and remember everything.", perk: { key: "read", per: 0.05, words: "books read quicker" } }),
  O({ id: "sun-guard", world: "sands", name: "The Sun Guard", jp: "陽衛", kind: "corps", test: "body", rival: "caravan-league", serve: "Stand a noon watch on the walls", blurb: "The kings' guard, who stand their watches at noon, in the open, by choice.", perk: { key: "heal", per: 0.04, words: "wounds heal quicker" } }),
  // Tenka
  O({ id: "mountain-school", world: "tenka", name: "The Mountain School", jp: "山門", kind: "school", test: "body", rival: "crane-school", serve: "Train the school's youngest", blurb: "Roots, stances and patience: they teach that a fighter should be harder to move than a mountain.", perk: { key: "tech", per: 0.04, words: "world arts come quicker" } }),
  O({ id: "crane-school", world: "tenka", name: "The Crane School", jp: "鶴門", kind: "school", test: "control", rival: "mountain-school", serve: "Lead the dawn forms by the lake", blurb: "Balance and the turn: they teach that the best blow is the one that wasn't there.", perk: { key: "learn", per: 0.04, words: "skills come quicker" } }),
  O({ id: "ring-brotherhood", world: "tenka", name: "The Ring Brotherhood", jp: "輪党", kind: "guild", test: "body", serve: "Referee the street rings", blurb: "The fighters who run Tenka's street rings and its betting, and settle what the law won't.", perk: { key: "money", per: 0.05, words: "more money" } }),
  // Grey City
  O({ id: "bureau", world: "grey", name: "The Bureau", jp: "局", kind: "corps", test: "mind", rival: "ring-syndicate", serve: "Work a night shift for the Bureau", blurb: "The city's own hunters of what hunts it, with badges, paperwork and very good boots.", perk: { key: "safe", per: 0.02, words: "fewer ambushes find you" } }),
  O({ id: "lamplit-mission", world: "grey", name: "The Lamplit Mission", jp: "灯会", kind: "house", test: "charm", serve: "Keep the mission's lamp lit all night", blurb: "They feed and shelter anyone, human or hungry, and ask nothing. Both sides leave them alone, mostly.", perk: { key: "bond", per: 0.04, words: "people warm to you quicker" } }),
  O({ id: "ring-syndicate", world: "grey", name: "The Ring Syndicate", jp: "環組", kind: "crew", test: "body", rival: "bureau", serve: "Collect what the Syndicate's owed", blurb: "They run the Underground Ring and a good deal else, and they look after their own.", perk: { key: "money", per: 0.05, words: "more money" } }),
  // The Lantern Mountains
  O({ id: "lantern-order", world: "lantern", name: "The Lantern Order", jp: "灯団", kind: "corps", test: "control", serve: "Walk the night road with a lantern", blurb: "Swordsmen who walk the mountain roads at night with a lantern and a blade, so nobody else has to.", perk: { key: "tech", per: 0.04, words: "world arts come quicker" } }),
  O({ id: "bellforge", world: "lantern", name: "The Bellforge Smiths", jp: "鐘鍛", kind: "guild", test: "body", rival: "night-guild", serve: "Work a day at the forges", blurb: "Every blade the Lantern Order carries came out of Bellforge, and the smiths remember whose.", perk: { key: "craft", per: 0.05, words: "better work with your hands" } }),
  O({ id: "night-guild", world: "lantern", name: "The Night Market Guild", jp: "夜市", kind: "guild", test: "charm", rival: "bellforge", serve: "Keep the night market's peace", blurb: "They run the market that opens at dusk, and know where everything in it came from.", perk: { key: "discount", per: 0.03, words: "things cost less" } }),
  // The Cursed Capital
  O({ id: "exorcist-college", world: "capital", name: "The Exorcists' College", jp: "祓学", kind: "school", test: "control", rival: "alley-duelists", serve: "Clear a haunting for the College", blurb: "The capital's own school of exorcists: the best-trained malice in the city, and the most paperwork.", perk: { key: "tech", per: 0.04, words: "world arts come quicker" } }),
  O({ id: "old-clans", world: "capital", name: "The Old Clans", jp: "旧家", kind: "house", test: "charm", serve: "Attend the clan elders", blurb: "The capital's oldest families, who decide more than the College would like.", perk: { key: "money", per: 0.05, words: "more money" } }),
  O({ id: "alley-duelists", world: "capital", name: "The Alley Duelists", jp: "路地", kind: "crew", test: "body", rival: "exorcist-college", serve: "Answer a midnight challenge", blurb: "No school, no clan: fighters who settle things in alleys at midnight and keep the score in chalk.", perk: { key: "luck", per: 0.02, words: "a little more luck" } }),
  // The Wilds
  O({ id: "hunters-guild", world: "wilds", name: "The Hunter's Guild", jp: "狩会", kind: "guild", test: "body", rival: "pit-fighters", serve: "Clear a bounty off the board", blurb: "Licensed hunters of beasts, treasure and people, with a hall in every town worth the name.", perk: { key: "luck", per: 0.02, words: "a little more luck" } }),
  O({ id: "harbour-crews", world: "wilds", name: "The Harbour Crews", jp: "港組", kind: "crew", test: "body", serve: "Work a season on the boats", blurb: "The sailors and dockhands who run the harbours, all hands on one rope.", perk: { key: "bond", per: 0.04, words: "people warm to you quicker" } }),
  O({ id: "pit-fighters", world: "wilds", name: "The Pit Fighters", jp: "崖闘", kind: "crew", test: "body", rival: "hunters-guild", serve: "Fight a card in the Cliff Pits", blurb: "Fighters who climb down the Cliff Pits' wall without the rope, for the crowd and the purse.", perk: { key: "heal", per: 0.04, words: "wounds heal quicker" } }),
  // The Tome Kingdom: the knight squads (through the knight exam)
  O({ id: "ninth-bell", world: "grimoire", name: "The Ninth Bell", jp: "九鐘", kind: "squad", test: "spirit", exam: true, serve: "Ring the watch bells along the border", blurb: "The oldest squad, who ring the kingdom's nine alarm bells and are first to wherever they rang.", perk: { key: "tech", per: 0.04, words: "world arts come quicker" } }),
  O({ id: "quill-guard", world: "grimoire", name: "The Quill Guard", jp: "筆衛", kind: "squad", test: "mind", exam: true, serve: "Guard the Royal Library's night stacks", blurb: "The Royal Library's own squad: scholars with spells, who guard books that bite.", perk: { key: "read", per: 0.05, words: "books read quicker" } }),
  O({ id: "iron-gate", world: "grimoire", name: "The Iron Gate", jp: "鉄門", kind: "squad", test: "body", exam: true, rival: "long-road", serve: "Hold the border fortress a season", blurb: "The squad that holds the great fortress on the border, and has never once opened its gate to an enemy.", perk: { key: "safe", per: 0.02, words: "fewer ambushes find you" } }),
  O({ id: "thorn-court", world: "grimoire", name: "The Thorn Court", jp: "茨廷", kind: "squad", test: "charm", exam: true, rival: "patchwork", serve: "Escort a noble house's procession", blurb: "The nobles' squad: old names, fine cloaks, sharp spells, and a long memory for slights.", perk: { key: "money", per: 0.05, words: "more money" } }),
  O({ id: "long-road", world: "grimoire", name: "The Long Road", jp: "遠道", kind: "squad", test: "control", exam: true, rival: "iron-gate", serve: "Ride the frontier villages' circuit", blurb: "Rangers of the frontier, who ride from village to village and are the only knights most of the kingdom ever sees.", perk: { key: "luck", per: 0.02, words: "a little more luck" } }),
  O({ id: "patchwork", world: "grimoire", name: "The Patchwork", jp: "継組", kind: "squad", test: "body", exam: true, misfit: true, rival: "thorn-court", serve: "Take the job no other squad wanted", blurb: "The sixth squad, who take whoever the others turned down and the jobs nobody else wants. Their cloak is sewn from the others' cast-offs. They learn fast.", perk: { key: "learn", per: 0.05, words: "skills come quicker" } }),
  // Hero City
  O({ id: "guardian-agencies", world: "heroes", name: "The Guardian Agencies", jp: "守所", kind: "guild", test: "body", serve: "Run a day of rescues for an agency", blurb: "The licensed hero agencies, who answer the calls and are on the news when they do.", perk: { key: "safe", per: 0.02, words: "fewer ambushes find you" } }),
  O({ id: "support-workshops", world: "heroes", name: "The Support Workshops", jp: "工房", kind: "guild", test: "mind", serve: "Build a piece of gear for a hero", blurb: "The workshops that build the gear heroes wear. Every good hero knows their maker's name.", perk: { key: "craft", per: 0.05, words: "better work with your hands" } }),
  O({ id: "night-patrol", world: "heroes", name: "The Night Patrol Union", jp: "夜警", kind: "corps", test: "body", serve: "Walk a night patrol", blurb: "Unlicensed, unpaid and everywhere: the people who patrol the streets the agencies don't.", perk: { key: "luck", per: 0.02, words: "a little more luck" } }),
];

const BY_ID = new Map(ORDERS.map((o) => [o.id, o]));
export const orderDef = (id: string | undefined) => (id ? BY_ID.get(id) : undefined);
export const ordersOf = (world: WorldId) => ORDERS.filter((o) => o.world === world);
export const orderMove = (o: OrderDef) => `order-${o.id}`;

/** The order you serve, if it's of this world. */
export function myOrder(l: Life): OrderDef | undefined {
  const o = orderDef(l.order?.id);
  return o && o.world === l.world ? o : undefined;
}

/** The order's edge, for lifeFx: its perk times the ranks you hold. */
export function orderLife(l: Life, key: string): number {
  const o = myOrder(l);
  if (!o || o.perk.key !== key) return 0;
  return o.perk.per * ((l.order?.rank ?? 0) + 1);
}

/** Odds of passing an order's entry test, or doing its service well. */
export const ORDER_ODDS = (stat: number) => clamp(0.3 + stat / 120, 0.3, 0.9);

/** Merit toward the next rank, as "7 of 12", or the top. */
export function meritLine(l: Life): string {
  const o = myOrder(l);
  if (!o || !l.order) return "";
  const r = l.order.rank;
  if (r >= 4) return `${rankName(o, r)}: the top`;
  if (r === 3) return `${Math.min(l.order.merit, ORDER_MERIT[4])} of ${ORDER_MERIT[4]} merit, power ${ORDER_TIER[4]} of 10, then beat the ${rankName(o, 4).toLowerCase()} for the seat`;
  return `${l.order.merit} of ${ORDER_MERIT[r + 1]} merit to ${rankName(o, r + 1)}${ORDER_TIER[r + 1] ? ` (and power ${ORDER_TIER[r + 1]} of 10)` : ""}`;
}

/** Join an order: the order's art waits at its third rank. */
export function joinOrder(c: Ctx, o: OrderDef, how: string) {
  const { l } = c;
  l.order = { id: o.id, rank: 0, merit: 0, joined: l.birthYear + l.age };
  c.log(`${how} You joined ${o.name} as a ${rankName(o, 0).toLowerCase()}.`, "good");
}

/**
 * Add merit and rise as far as it takes you. `learn` teaches the order's move
 * (moves.ts' learnMove, passed in so this module doesn't import moves.ts).
 */
export function addMerit(c: Ctx, n: number, learn: (l: Life, id: string) => boolean) {
  const { l } = c;
  const o = myOrder(l);
  if (!o || !l.order || n <= 0) return;
  l.order.merit += n;
  while (l.order.rank < 3 && l.order.merit >= ORDER_MERIT[l.order.rank + 1] && c.tier() >= ORDER_TIER[l.order.rank + 1]) {
    l.order.rank++;
    c.log(`${o.name} raised you to ${rankName(o, l.order.rank)}.`, "power");
    if (l.order.rank === ORDER_ART_RANK && learn(l, orderMove(o))) c.log(`${o.name} taught you its art.`, "power");
  }
  if (headReady(c) === true && !l.flags.headNoted) {
    l.flags.headNoted = 1;
    c.log(`You've done enough for ${o.name} to challenge its ${rankName(o, 4).toLowerCase()} for the seat (Path tab).`, "power");
  }
}

/** Can you challenge your order's head now? */
export function headReady(c: Ctx): true | string {
  const { l } = c;
  const o = myOrder(l);
  if (!o || !l.order) return "You serve no order";
  if (l.order.rank >= 4) return "You hold the seat";
  if (l.order.rank < 3) return `From ${rankName(o, 3).toLowerCase()}`;
  if (l.order.merit < ORDER_MERIT[4]) return `${l.order.merit} of ${ORDER_MERIT[4]} merit`;
  if (c.tier() < ORDER_TIER[4]) return powerNeed(c, ORDER_TIER[4]);
  if (l.age < 20) return "From age 20";
  if (l.flags.headTry === l.birthYear + l.age) return "Once a year: again next year";
  return true;
}
