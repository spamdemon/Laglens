// Kakusei Life: jobs. Ten trades anyone can take up from 14, each with five
// ranks and a title for whoever reaches the top. A job pays a wage every
// year and more when you put in a shift; each shift teaches you the trade.
// Your people help (dwarves mine, merfolk sail, fox folk trade) and so does
// the god of the trade, if they like you. Miners dig up ore, gems and now and
// then star-iron; smiths turn ore into gear.
import { clamp, type ActionDef, type Ctx, type Life, type Rarity, type WorldId } from "./core.ts";
import { WORLD_JOBS, worldJobShift } from "./worldways.ts";
import { folkJob, folkOf } from "./folk.ts";
import { makeItem } from "./places.ts";

export interface Job {
  id: string;
  name: string;
  jp: string;
  blurb: string;
  /** The button: what a shift is. */
  work: string;
  /** The stat that makes you better at it. */
  stat: "body" | "mind" | "charm" | "control" | "spirit";
  /** Wage a year at the first rank. */
  pay: number;
  /** The god of the trade: their favour helps you learn it. */
  god: string;
  /** The Grandmaster's title. */
  title: string;
  /** What a shift can bring besides pay, in words. */
  perk: string;
  /** Only in these worlds (since 0.26: each world has two trades of its own). */
  worlds?: WorldId[];
  /** What a world-only trade's shift brings (worldways.ts). */
  kind?: "fight" | "lore" | "renown" | "karma" | "trade";
}

export const JOBS: Job[] = [
  { id: "miner", name: "Miner", jp: "鉱", blurb: "Down the shafts after ore and gems.", work: "Work a seam", stat: "body", pay: 10, god: "hephaestus", title: "Lord of the Deep Seams", perk: "Ore for smiths, gems to sell, star-iron now and then; cave-ins." },
  { id: "smith", name: "Smith", jp: "冶", blurb: "Fire, hammer and anvil.", work: "Work the forge", stat: "body", pay: 12, god: "hephaestus", title: "Hammer of the Age", perk: "Forges gear from ore: better the higher your rank, best from star-iron." },
  { id: "healer", name: "Healer", jp: "医", blurb: "Herbs, bandages and steady hands.", work: "See patients", stat: "mind", pay: 11, god: "isis", title: "Hands of Mercy", perk: "Your family's health, and good karma." },
  { id: "hunter", name: "Hunter", jp: "猟", blurb: "Tracks, traps and a sure shot.", work: "Go hunting", stat: "control", pay: 9, god: "freyja", title: "Master of the Hunt", perk: "Pelts to sell and sharper senses; now and then a beast fights back." },
  { id: "scribe", name: "Scribe", jp: "筆", blurb: "Letters, ledgers and old books.", work: "Copy texts", stat: "mind", pay: 10, god: "thoth", title: "Keeper of Words", perk: "Mind grows; old books turn up." },
  { id: "merchant", name: "Merchant", jp: "商", blurb: "Buy low, sell far away.", work: "Trade", stat: "charm", pay: 12, god: "hermes", title: "Merchant Prince", perk: "Big swings: some years rich, some years not." },
  { id: "farmer", name: "Farmer", jp: "農", blurb: "Seed, season and harvest.", work: "Work the fields", stat: "body", pay: 8, god: "osiris", title: "Steward of the Harvest", perk: "Steady pay and a calm mind." },
  { id: "sailor", name: "Sailor", jp: "船", blurb: "Ropes, sails and far shores.", work: "Ship out", stat: "body", pay: 11, god: "poseidon", title: "Master of the Tides", perk: "Good pay and far ports; now and then a storm." },
  { id: "guard", name: "Guard", jp: "衛", blurb: "A gate, a spear and a long night.", work: "Stand watch", stat: "body", pay: 10, god: "tyr", title: "Shield of the Gate", perk: "Renown, and now and then someone tries the gate." },
  { id: "bard", name: "Bard", jp: "楽", blurb: "Songs, stories and a full room.", work: "Play for a crowd", stat: "charm", pay: 9, god: "freyja", title: "Voice of the Age", perk: "Charm, mood and friends." },
  ...WORLD_JOBS,
];

export const jobDef = (id: string | undefined) => JOBS.find((j) => j.id === id);
/** The trades open in a world: the ten every world has, and its own two. */
export const jobsIn = (w: WorldId) => JOBS.filter((j) => !j.worlds || j.worlds.includes(w));

/** Ranks by what you've learned in the trade. */
export const JOB_RANKS = [
  { name: "Apprentice", at: 0 },
  { name: "Journeyman", at: 20 },
  { name: "Adept", at: 50 },
  { name: "Master", at: 100 },
  { name: "Grandmaster", at: 180 },
] as const;

export const jobXp = (l: Life, id: string) => l.jobs?.[id] ?? 0;
export function jobRank(xp: number): number {
  let r = 0;
  for (let i = 0; i < JOB_RANKS.length; i++) if (xp >= JOB_RANKS[i].at) r = i;
  return r;
}
export const jobRankName = (l: Life, id: string) => JOB_RANKS[jobRank(jobXp(l, id))].name;
/** "Grandmaster Miner, Lord of the Deep Seams". */
export function jobTitle(l: Life, id: string): string {
  const j = jobDef(id)!;
  const r = jobRank(jobXp(l, id));
  return r === JOB_RANKS.length - 1 ? `${JOB_RANKS[r].name} ${j.name}, ${j.title}` : `${JOB_RANKS[r].name} ${j.name}`;
}

/** The wage a year at your rank. */
export const wage = (l: Life, j: Job) => Math.round(j.pay * (1 + jobRank(jobXp(l, j.id)) * 0.6) * (1 + (l.stats[j.stat] ?? 0) / 250));

/** How fast you learn the trade: your people, your stat, and the trade's god. */
export function learnRate(l: Life, j: Job): number {
  const god = 1 + (l.favour?.[j.god] ?? 0) / 200;
  return folkJob(l, j.id) * god * (0.8 + (l.stats[j.stat] ?? 0) / 150);
}

/** Your job's wage, paid with the year. */
export function jobYear(c: Ctx) {
  const j = jobDef(c.l.job);
  if (!j) return;
  c.l.money += wage(c.l, j);
}

const RARITY_BY_RANK: Rarity[] = ["common", "uncommon", "rare", "epic", "legendary"];
const NEXT: Partial<Record<Rarity, Rarity>> = { common: "uncommon", uncommon: "rare", rare: "epic", epic: "legendary", legendary: "mythic" };

function learn(c: Ctx, j: Job, base: number) {
  const { l } = c;
  const before = jobRank(jobXp(l, j.id));
  const gain = Math.round(base * learnRate(l, j) * 10) / 10;
  l.jobs = { ...(l.jobs ?? {}), [j.id]: Math.round((jobXp(l, j.id) + gain) * 10) / 10 };
  const after = jobRank(jobXp(l, j.id));
  if (after > before) c.log(`You're ${after === JOB_RANKS.length - 1 ? `a Grandmaster ${j.name} now: ${j.title}` : `${/^[AEIOU]/.test(JOB_RANKS[after].name) ? "an" : "a"} ${JOB_RANKS[after].name} ${j.name} now`}.`, "power");
}

/** What a shift brings, by trade. */
function shift(c: Ctx, j: Job) {
  const { l, w } = c;
  const rank = jobRank(jobXp(l, j.id));
  const pay = Math.round(wage(l, j) * (0.3 + c.rand() * 0.3));
  let extra = "";
  switch (j.id) {
    case "miner": {
      const dwarf = folkOf(l).some((f) => f.deepSafe);
      if (!dwarf && c.chance(Math.max(0.01, 0.06 - rank * 0.01))) {
        c.wound(2, undefined, "fracture");
        c.log("The roof came down. You dug yourself out, hurt.", "bad");
        return;
      }
      const finds = dwarf ? 2 : 1;
      l.flags.ore = (l.flags.ore ?? 0) + finds;
      extra = ` and ${finds} load${finds > 1 ? "s" : ""} of ore`;
      if (c.chance((0.15 + rank * 0.05) * finds)) {
        const gem = c.int(20, 60) * (1 + rank);
        l.money += gem;
        extra += `, and a gem that sold for ${gem} ${w.currency}`;
      }
      if (c.chance(0.02 + rank * 0.015)) {
        l.flags.starIron = (l.flags.starIron ?? 0) + 1;
        extra += ". Deep in the seam, a lump of star-iron: metal that fell from the sky";
      }
      break;
    }
    case "smith": {
      const ore = l.flags.ore ?? 0;
      if (ore < 1) {
        extra = ". No ore to forge with, so you mended pots (buy ore from miners, or mine it yourself)";
        break;
      }
      l.flags.ore = ore - 1;
      let rarity = RARITY_BY_RANK[rank];
      const star = (l.flags.starIron ?? 0) > 0;
      if (star) {
        l.flags.starIron = (l.flags.starIron ?? 0) - 1;
        rarity = NEXT[rarity] ?? rarity;
      }
      const slot = c.pick(["weapon", "armor"] as const);
      const item = makeItem(l.world, slot, rarity, c.int(0, 99));
      item.id = `${item.id}-forged-${c.year}`;
      item.name = `${star ? "Star-iron" : "Hand-forged"} ${item.name.split(" ").slice(1).join(" ")}`;
      l.gear.push(item);
      extra = `. You forged a ${item.name.toLowerCase()} (${rarity})`;
      break;
    }
    case "healer":
      for (const p of l.people) if (p.alive && ["mother", "father", "partner", "spouse", "child"].includes(p.role)) p.bond = clamp(p.bond + 2);
      if (c.chance(0.4)) {
        l.karma = clamp((l.karma ?? 0) + 1, -100, 100);
        extra = ". Someone who couldn't pay walked out well";
      }
      break;
    case "hunter":
      c.add("control", 0.5);
      if (c.chance(0.06)) {
        c.wound(1, undefined, "cut");
        extra = ". A wounded boar turned on you";
      }
      break;
    case "scribe":
      c.add("mind", 0.8);
      if (c.chance(0.05)) {
        l.flags.scribeFind = (l.flags.scribeFind ?? 0) + 1;
        extra = ". In the archive, an old book nobody had opened in years";
      }
      break;
    case "merchant": {
      const swing = Math.round(pay * (c.rand() * 2.2 - 0.6));
      l.money += swing;
      extra = swing >= 0 ? `, and a deal that made ${swing} more` : `, but a deal that lost ${-swing}`;
      break;
    }
    case "farmer":
      l.stats.mood = clamp(l.stats.mood + 3);
      break;
    case "sailor":
      if (c.chance(0.04)) {
        c.wound(1);
        extra = ". A storm took the mast and nearly you with it";
      }
      break;
    case "guard":
      l.renown += 1;
      if (c.chance(0.1)) {
        const r = c.fight(c.foe(clamp(c.tier(), 1, 10), "human", "a gate-crasher"), { lethal: 0.05, title: "Someone tried the gate" });
        if (r.won) extra = ". Someone tried the gate, and you stopped them";
      }
      break;
    case "bard":
      c.add("charm", 0.6);
      l.stats.mood = clamp(l.stats.mood + 4);
      break;
    default:
      if (j.kind) extra = worldJobShift(c, j.kind, rank, j.stat);
  }
  if (!l.alive) return;
  l.money += pay;
  c.log(`${j.work}: ${pay} ${w.currency}${extra}.`, "good");
  learn(c, j, 3 + c.rand() * 3);
}

/** Taking up a trade, and working it: Path tab actions. */
export function jobActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  const cur = jobDef(l.job);
  if (cur)
    list.push({
      id: "job:work",
      group: "path",
      label: `${cur.work} (${jobRankName(l, cur.id)} ${cur.name})`,
      blurb: `A shift as ${cur.name.toLowerCase()}: pay, and the trade grows (${Math.floor(jobXp(l, cur.id))}/${JOB_RANKS[Math.min(JOB_RANKS.length - 1, jobRank(jobXp(l, cur.id)) + 1)].at}). ${cur.perk}`,
      cost: 1,
      run: (c) => shift(c, cur),
    });
  for (const j of jobsIn(l.world)) {
    if (j.id === l.job) continue;
    const knack = folkJob(l, j.id);
    list.push({
      id: `job:take:${j.id}`,
      group: "path",
      label: `Become a ${j.name.toLowerCase()}`,
      blurb: `${j.blurb} ${wage(l, j)} a year to start, more with each rank; grows with ${j.stat}.${knack > 1 ? ` Your people take to it (${Math.round((knack - 1) * 100)}% faster).` : ""}${jobXp(l, j.id) > 0 ? ` You're ${jobRankName(l, j.id).toLowerCase()} already.` : ""}`,
      cost: 1,
      can: () => (l.age < 14 ? "From age 14" : true),
      run: (c) => {
        const was = jobDef(l.job);
        l.job = j.id;
        l.jobs = { ...(l.jobs ?? {}), [j.id]: jobXp(l, j.id) };
        c.log(`${was ? `You left ${was.name.toLowerCase()}'s work and` : "You"} took up work as a ${j.name.toLowerCase()} (${jobRankName(l, j.id)}).`, "good");
      },
    });
  }
  if (cur)
    list.push({
      id: "job:quit",
      group: "path",
      label: `Quit work as a ${cur.name.toLowerCase()}`,
      blurb: "Keep what you learned; lose the wage.",
      cost: 0,
      run: (c) => {
        c.log(`You quit work as a ${cur.name.toLowerCase()}.`);
        delete l.job;
      },
    });
  return list;
}
