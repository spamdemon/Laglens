// Kakusei Life: mission offices (since 0.27). Every world has an office that
// hands out work: hunts, escorts, clearing a place out, bringing someone in
// alive, answering a challenge, investigations and recoveries. Missions pay,
// and earn points; with enough points you can sit the rank trial (a hard
// fight) and climb from rank F to rank S. Each year the board shows four
// missions near your rank. Investigations ask how you go about it first: the
// stat you lean on decides whether you find them or they find you.
//
// Since 0.29 every mission asks how you go about it, and the answer changes the
// fight (they start hurt, fewer of them, or they're waiting for you). Things
// happen on the way: someone else wants the bounty. A beaten target can give up
// a name, and that starts a chain of three follow-ups ending with whoever was
// behind it. Each rank brings something (better pay, a medic, the archive's
// moves, a stipend, a fifth posting), the examiner always fights near your
// strength, and when your deeds outgrow your rank the trial opens early.
import { riseTo, type ActionDef, type Ctx, type FightOpts, type FightReport, type Foe, type LifeEvent, type WorldId } from "./core.ts";
import { mapOf } from "./maps.ts";
import { FAR_MOVES, knownMoves, learnMove } from "./moves.ts";
import { addMerit } from "./orders.ts";
import { noteChron } from "./chronicle.ts";

export const MISSION_RANKS = ["F", "E", "D", "C", "B", "A", "S"];
/** Points to sit the trial for each rank. */
export const RANK_NEED = [0, 20, 60, 130, 240, 400, 650];

export interface OfficeRank {
  rank: number;
  points: number;
  done: number;
  failed: number;
  /** Missions taken this year, and which year. */
  year?: number;
  taken?: string[];
  /** The year you last failed a trial (one try a year). */
  trialYear?: number;
  /** A lead you're following (since 0.29): three steps to whoever is behind it. */
  chain?: { step: number; boss: string; rank: number; from: string };
  /** Chains you saw to the end. */
  chains?: number;
}

/** What each rank brings (since 0.29). */
export const RANK_PERKS = [
  "",
  "Badge: missions pay 10% more.",
  "Field medic: the office patches you up after every mission (+10 health).",
  "The archive: the office teaches you one of its moves.",
  "Stipend: the office pays you every year.",
  "A fifth posting: the board holds one more mission for you each year.",
  "A name people know: +10 renown, and a bigger stipend.",
];
/** The yearly stipend by rank. */
export const STIPEND = [0, 0, 0, 0, 100, 160, 300];
/** Steps in a chain. */
export const CHAIN_STEPS = 3;
/** The examiner fights at this share of your power and up (plus 0.06 a rank). */
export const EXAM_RISE = 0.7;

export type Office = Partial<Record<WorldId, OfficeRank>>;

export type MissionKind = "hunt" | "escort" | "purge" | "capture" | "duel" | "investigate" | "retrieve";

export interface Mission {
  id: string;
  kind: MissionKind;
  rank: number;
  title: string;
  blurb: string;
  foe: string;
  where: string;
  terrain: string;
  pay: number;
  points: number;
  /** A step in a chain (1 to 3). */
  chain?: number;
}

/** Each world's office: its name and what its members are called. */
export const OFFICES: Record<WorldId, { name: string; jp: string; member: string; ward: string; thing: string }> = {
  valleys: { name: "The Mistfall Mission Desk", jp: "任務所", member: "Courier", ward: "a scroll-bearer", thing: "a stolen scroll" },
  shore: { name: "The Warden Contract Hall", jp: "契約所", member: "Warden", ward: "a court witness", thing: "a sunken ledger" },
  sands: { name: "The Caravan Guild", jp: "隊商組合", member: "Caravan blade", ward: "a spice merchant", thing: "a lamp with something in it" },
  tenka: { name: "The Martial Union Board", jp: "武道連盟", member: "Fighter", ward: "a village elder", thing: "a sky pearl" },
  grey: { name: "Bureau Assignments", jp: "局の任務", member: "Investigator", ward: "a scared witness", thing: "a case file" },
  lantern: { name: "The Lantern Order Dispatch", jp: "灯籠隊", member: "Lantern-bearer", ward: "a travelling doctor", thing: "a dawn-steel blade" },
  capital: { name: "The Exorcists' Commission", jp: "祓い所", member: "Exorcist", ward: "a cursed child", thing: "a sealed relic" },
  wilds: { name: "The Hunters' Guild Board", jp: "狩人組合", member: "Hunter", ward: "a lost explorer", thing: "a beast's egg" },
  grimoire: { name: "Knight Squad Orders", jp: "騎士団令", member: "Knight", ward: "a young noble", thing: "a stolen grimoire page" },
  heroes: { name: "The Agency Request Board", jp: "依頼板", member: "Guardian", ward: "a hostage", thing: "a prototype device" },
};

const KINDS: MissionKind[] = ["hunt", "escort", "purge", "capture", "duel", "investigate", "retrieve"];

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Your rank in this world's office. */
export function officeOf(c: Ctx): OfficeRank {
  const o = (c.l.office ??= {});
  const r = (o[c.w.id] ??= { rank: 0, points: 0, done: 0, failed: 0 });
  if (r.year !== c.year) {
    r.year = c.year;
    r.taken = [];
  }
  return r;
}

/** This year's board: four missions around your rank, the same all year. */
export function boardOf(c: Ctx): Mission[] {
  const { l, w } = c;
  const me = c.l.office?.[w.id]?.rank ?? 0;
  const spots = mapOf(w.id).filter((s) => s.kind !== "town");
  const out: Mission[] = [];
  const o = OFFICES[w.id];
  const posts = me >= 5 ? 5 : 4;
  for (let i = 0; i < posts; i++) {
    const h = hash(`${l.name}:${l.family ?? ""}:${w.id}:${c.year}:${i}`);
    const kind = KINDS[h % KINDS.length];
    const rank = Math.max(0, Math.min(6, me + ((h >>> 3) % 3) - 1 + (i === 3 ? 1 : 0)));
    const group = w.foes[Math.min(3, Math.floor(rank / 2))];
    const foe = group[(h >>> 7) % group.length];
    const spot = spots[(h >>> 11) % spots.length];
    const pay = Math.round((10 + rank * 28) * (1 + ((h >>> 13) % 5) / 10));
    const points = 6 + rank * 5 + (kind === "capture" || kind === "investigate" ? 3 : 0);
    const title = {
      hunt: `Hunt down ${foe}`,
      escort: `Escort ${o.ward} through ${spot.name}`,
      purge: `Clear ${spot.name}`,
      capture: `Bring ${foe} in alive`,
      duel: `Answer the challenge of ${foe}`,
      investigate: `Find out who's behind the trouble at ${spot.name}`,
      retrieve: `Recover ${o.thing} from ${spot.name}`,
    }[kind];
    const blurb = {
      hunt: `${foe} has been seen near ${spot.name}. End it.`,
      escort: `Get ${o.ward} through alive. Anything that comes for them comes for you.`,
      purge: `Something has made its nest at ${spot.name}. There are several of them.`,
      capture: `They're wanted alive. Beat them down under a third of their strength, then pin them (Subdue).`,
      duel: `${foe} wants a fight with someone of the office. A clean one.`,
      investigate: `People have gone missing. Ask, search or watch, and find who did it before they find you.`,
      retrieve: `It was taken to ${spot.name}. Whoever took it will be guarding it.`,
    }[kind];
    out.push({ id: `m${c.year}-${i}`, kind, rank, title, blurb, foe, where: spot.name, terrain: spot.terrain, pay, points });
  }
  const ch = c.l.office?.[w.id]?.chain;
  if (ch) {
    const spot = spots[hash(`${ch.boss}:${ch.step}`) % spots.length];
    const kind: MissionKind = ch.step === 1 ? "investigate" : ch.step === 2 ? "purge" : "duel";
    const title =
      ch.step === 1 ? `Follow the lead: find where ${ch.boss}'s people meet` : ch.step === 2 ? `Break up ${ch.boss}'s people at ${spot.name}` : `Face ${ch.boss}, the one behind it all`;
    const blurb =
      ch.step === 1
        ? `It started with "${ch.from}". Someone set all of it up, and you have a name.`
        : ch.step === 2
          ? `You found them at ${spot.name}. Clear them out before ${ch.boss} hears.`
          : `${ch.boss} is alone now, and knows you're coming. They're as strong as you, near enough.`;
    const pay = Math.round((10 + ch.rank * 28) * (1.5 + ch.step * 0.5));
    out.push({ id: `chain-${ch.step}`, kind, rank: ch.rank, title, blurb, foe: ch.step === 3 ? ch.boss : `${ch.boss}'s people`, where: spot.name, terrain: spot.terrain, pay, points: 6 + ch.rank * 5 + ch.step * 4, chain: ch.step });
  }
  return out;
}

/** How you can go about each kind of mission: the stat you lean on, and what it's called. */
export type Way = "charm" | "sense" | "mind" | "body" | "will";
export const WAYS: Record<MissionKind, [Way, string][]> = {
  hunt: [["sense", "Track them down (senses)"], ["mind", "Bait a trap (mind)"], ["charm", "Ask who's seen them (charm)"]],
  escort: [["mind", "Take the long, safe road (mind)"], ["body", "Push straight through (body)"], ["charm", "Travel with a caravan (charm)"]],
  purge: [["mind", "Smoke them out (mind)"], ["body", "Go in hard (body)"], ["sense", "Pick them off one by one (senses)"]],
  capture: [["sense", "Corner them (senses)"], ["charm", "Talk them into giving up (charm)"], ["body", "Wear them down (body)"]],
  duel: [["mind", "Study their style first (mind)"], ["will", "Meet them head on (Will)"], ["charm", "Settle the terms first (charm)"]],
  investigate: [["charm", "Ask around (charm)"], ["sense", "Look for tracks (senses)"], ["mind", "Stake it out and think (mind)"]],
  retrieve: [["charm", "Talk your way past (charm)"], ["sense", "Find another way in (senses)"], ["mind", "Plan it out (mind)"]],
};

/** How good you are at a way in (0 to about 100). */
export function wayValue(c: Ctx, way: Way): number {
  const l = c.l;
  if (way === "sense") return Math.max(0, ...Object.values(l.senses));
  if (way === "will") return Math.max(0, ...l.will.awake.map((k) => l.will[k]));
  if (way === "body") return l.stats.body;
  return way === "charm" ? l.stats.charm : l.stats.mind;
}

/** The odds a way in goes your way, for a mission of this rank. */
export const wayOdds = (v: number, rank: number) => Math.max(0.15, Math.min(0.9, 0.3 + v / 160 - rank * 0.04));

/**
 * Since 0.29 the office sizes the job to whoever takes it: a mission's foe is never much weaker than this share of your
 * power at its rank (plus up to 15%), the ones with them about 60% of that. A higher rank is a harder fight for better pay.
 */
export const MISSION_RISE = [0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05];

function missionFoe(c: Ctx, m: Mission, lift = 0): Foe {
  const tier = Math.max(1, Math.min(10, Math.round(1 + m.rank * 1.35 + lift)));
  const foe = c.foe(tier, undefined, m.foe);
  return riseTo(foe, c.rating() * (MISSION_RISE[m.rank] + c.rand() * 0.15) * (lift < 0 ? 0.6 : 1));
}

/** The office's actions: each mission on the board, and the rank trial. */
export function missionActions(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  const o = OFFICES[w.id];
  const r = c.l.office?.[w.id] ?? { rank: 0, points: 0, done: 0, failed: 0 };
  const takenNow = r.year === c.year ? (r.taken ?? []) : [];
  for (const m of boardOf(c)) {
    list.push({
      id: `mission:${m.id}`,
      group: "path",
      label: m.chain ? `Lead (step ${m.chain} of ${CHAIN_STEPS}): ${m.title}` : `Mission (rank ${MISSION_RANKS[m.rank]}): ${m.title}`,
      blurb: `${m.blurb} Pays ${m.pay} ${w.currency} and ${m.points} office points. You pick how you go about it.`,
      cost: m.chain === CHAIN_STEPS ? 2 : 1,
      can: () => {
        if (l.age < 12) return "From age 12";
        if (takenNow.includes(m.id)) return "Done this year";
        if (!m.chain && m.rank > r.rank + 1) return `Rank ${MISSION_RANKS[m.rank - 1]} and up only`;
        return true;
      },
      run: (cc) => runMission(cc, m),
    });
  }
  const next = r.rank + 1;
  if (next < MISSION_RANKS.length) {
    const need = trialNeed(c, next);
    const early = need < RANK_NEED[next];
    list.push({
      id: "mission:trial",
      group: "path",
      label: `Rank trial: become a rank ${MISSION_RANKS[next]} ${o.member}`,
      blurb: `${o.name} tests you: a written part, then a fight with an examiner who fights near your strength (never less than ${Math.round((EXAM_RISE + next * 0.06) * 100)}% of it). Needs ${need} office points (you have ${r.points})${early ? `: half, because word of what you've done reached the office` : ""}. One try a year. Rank ${MISSION_RANKS[next]} brings: ${RANK_PERKS[next]}`,
      cost: 1,
      can: () => {
        if (l.age < 12) return "From age 12";
        if (r.points < need) return `Needs ${need} office points (you have ${r.points})`;
        if (r.trialYear === c.year) return "You can try again next year";
        return true;
      },
      run: (cc) => trial(cc, next),
    });
  }
  return list;
}

/** The points the next trial needs at a tier: half when your deeds outgrow your rank (your tier two past its examiner's). */
export function trialNeedAt(tier: number, next: number): number {
  return tier >= examTier(next) + 2 ? Math.ceil(RANK_NEED[next] / 2) : RANK_NEED[next];
}
export const trialNeed = (c: Ctx, next: number) => trialNeedAt(c.tier(), next);
const examTier = (next: number) => Math.max(2, Math.min(10, Math.round(2 + next * 1.4)));

function medic(c: Ctx) {
  const r = officeOf(c);
  if (r.rank >= 2 && c.l.alive && c.l.stats.health < 100) {
    c.l.stats.health = Math.min(100, c.l.stats.health + 10);
    c.log("The office's medic patches you up (+10 health).");
  }
}

function pay(c: Ctx, m: Mission, how = "") {
  const r = officeOf(c);
  const money = Math.round(m.pay * (r.rank >= 1 ? 1.1 : 1));
  c.l.money += money;
  r.points += m.points;
  r.done += 1;
  c.l.renown = Math.min(100, c.l.renown + 1 + Math.floor(m.rank / 2));
  c.log(`Mission done${how}: ${m.title}. +${money} ${c.w.currency}, +${m.points} office points (${r.points} in all).`, "good");
  medic(c);
  // Since 0.30 a mission done is merit with your order, if you serve one.
  addMerit(c, 1 + Math.floor(m.rank / 2), learnMove);
  if (m.chain && r.chain) {
    if (m.chain >= CHAIN_STEPS) {
      r.chains = (r.chains ?? 0) + 1;
      c.l.renown = Math.min(100, c.l.renown + 5);
      c.log(`It's over: ${r.chain.boss} won't set anything up again. The office won't forget it (+5 renown).`, "power");
      noteChron(c.l, `You saw a lead to the end and brought down ${r.chain.boss}, for ${OFFICES[c.w.id].name}.`, "deed");
      delete r.chain;
    } else r.chain = { ...r.chain, step: m.chain + 1 };
  } else if (!m.chain && !r.chain && c.chance(LEAD_ODDS)) {
    const top = c.w.foes[Math.min(3, Math.floor(Math.min(6, r.rank + 1) / 2) + 1)];
    const boss = `${top[c.int(0, top.length - 1)]} who calls the shots`;
    r.chain = { step: 1, boss, rank: Math.min(6, r.rank + 1), from: m.title };
    c.log(`Before it ended, they gave up a name: someone set all this up. A lead to follow is on the office board.`, "power");
  }
}

/** The chance a finished mission leaves a lead to follow (since 0.29). */
export const LEAD_ODDS = 0.25;

function fail(c: Ctx, m: Mission, why: string) {
  const r = officeOf(c);
  r.failed += 1;
  r.points = Math.max(0, r.points - 2);
  c.log(`Mission failed: ${m.title}. ${why} (office points −2).`, "bad");
  medic(c);
  // A lead goes cold if you fail before the last step; the one behind it waits for next year.
  if (m.chain && m.chain < CHAIN_STEPS && r.chain) {
    c.log(`The trail to ${r.chain.boss} has gone cold.`, "bad");
    delete r.chain;
  }
}

/** The office year (since 0.29): the stipend from rank B. */
export function officeYear(c: Ctx) {
  const r = c.l.office?.[c.w.id];
  const s = STIPEND[r?.rank ?? 0];
  if (!r || !s || c.l.age < 12) return;
  c.l.money += s;
  c.log(`${OFFICES[c.w.id].name} pays your stipend: +${s} ${c.w.currency}.`);
}

function runMission(c: Ctx, m: Mission) {
  const r = officeOf(c);
  r.taken = [...(r.taken ?? []), m.id];
  const ask = m.chain === 1 ? `${m.title}. How do you go about it?` : m.kind === "retrieve" ? `${m.title}. How do you get in?` : `${m.title}. How do you go about it?`;
  c.ask(
    "mission-lead",
    ask,
    WAYS[m.kind].map(([id, label]) => {
      const odds = wayOdds(wayValue(c, id), m.rank);
      return { id, label: `${label}, about ${Math.round(odds * 100)}%` };
    }),
    { id: m.id, kind: m.kind, rank: m.rank, title: m.title, foe: m.foe, where: m.where, terrain: m.terrain, pay: m.pay, points: m.points, ...(m.chain ? { chain: m.chain } : {}) },
  );
}

function trial(c: Ctx, next: number) {
  const r = officeOf(c);
  const o = OFFICES[c.w.id];
  // The written part (since 0.29): mind, or what you've done for the office.
  const paper = Math.max(0.2, Math.min(0.95, 0.35 + c.l.stats.mind / 200 + r.done * 0.01 - next * 0.03));
  const passedPaper = c.chance(paper);
  c.log(passedPaper ? "You pass the written part." : "The written part goes badly: the examiner starts the fight with the edge.", passedPaper ? "good" : "bad");
  const foe = c.foe(examTier(next), undefined, `the office's rank ${MISSION_RANKS[next]} examiner`);
  riseTo(foe, c.rating() * (EXAM_RISE + next * 0.06 + c.rand() * 0.1));
  foe.phase2 = { note: "The examiner stops holding back.", heal: 20, boost: 1.12 };
  const rep = c.fight(foe, { lethal: 0.05, scenario: { kind: "boss" }, title: `Rank trial: rank ${MISSION_RANKS[next]}`, ...(passedPaper ? {} : { ambush: true }) });
  if (rep.won) {
    r.rank = next;
    c.l.renown = Math.min(100, c.l.renown + 3 + (next === 6 ? 10 : 0));
    c.log(`You passed. You're a rank ${MISSION_RANKS[next]} ${o.member} of ${o.name} now. ${RANK_PERKS[next]}`, "power");
    if (next === 3) archive(c);
  } else {
    r.trialYear = c.year;
    c.log(`You failed the rank trial. Next year, then.`, "bad");
  }
}

/** Rank C: the archive teaches a move you don't know yet. */
function archive(c: Ctx) {
  const known = new Set(knownMoves(c.l, c.w).map((m) => m.id));
  const pool = FAR_MOVES.filter((m) => m.tier <= 3 && !known.has(m.id));
  if (!pool.length) return;
  const m = pool[c.int(0, pool.length - 1)];
  if (learnMove(c.l, m.id)) c.log(`The office's archive teaches you ${m.name}. It's in your moves now (Fight tab).`, "power");
}

const back = (c: Ctx): Mission => ({
  id: String(c.data.id),
  kind: c.data.kind as MissionKind,
  rank: Number(c.data.rank),
  title: String(c.data.title),
  blurb: "",
  foe: String(c.data.foe),
  where: String(c.data.where),
  terrain: String(c.data.terrain),
  pay: Number(c.data.pay),
  points: Number(c.data.points),
  ...(c.data.chain ? { chain: Number(c.data.chain) } : {}),
});

function lead(c: Ctx, way: Way) {
  const m = back(c);
  const o = OFFICES[c.w.id];
  const won = c.chance(wayOdds(wayValue(c, way), m.rank));
  const lethal = 0.08 + m.rank * 0.04;
  const title = `Mission: ${m.title}`;
  const opts: FightOpts = { lethal, terrain: m.terrain, title };
  let foe = missionFoe(c, m);
  // Someone else wants the bounty (since 0.29).
  const rival = !m.chain && c.chance(0.18);
  const extra: Foe[] = rival ? [missionFoe(c, m, -1)] : [];
  if (rival) {
    extra[0].name = `a bounty-taker from another office`;
    c.log("Someone else got here first: a bounty-taker from another office, and they don't mean to share.", "bad");
  }
  const say = (good: string, bad: string) => c.log(won ? good : bad, won ? "good" : "bad");
  let rep: FightReport;
  switch (m.kind) {
    case "hunt":
      say(`It went your way: ${m.foe} is hurt, and doesn't know you're here.`, `${m.foe} turned it around: you were the one being hunted.`);
      rep = c.fight(foe, { ...opts, ...(won ? { edge: { foeHp: 70, keen: true } } : { ambush: true }), ...(extra.length ? { more: extra } : {}) });
      return rep.won ? pay(c, m) : fail(c, m, `${m.foe} got away`);
    case "escort":
      say(`The road was kind: only ${m.foe} came, and late.`, `They were waiting on the road, more of them than you thought.`);
      if (won) foe = missionFoe(c, m, -1);
      else extra.push(missionFoe(c, m, -1));
      rep = c.fight(foe, { ...opts, scenario: { kind: "defend", ward: o.ward }, ...(won ? {} : { ambush: true }), ...(extra.length ? { more: extra } : {}) });
      return rep.won ? pay(c, m) : fail(c, m, `You didn't get ${o.ward} through`);
    case "purge": {
      say(`Fewer of them to fight: it worked.`, `They knew you were coming, and there are more of them.`);
      const waves = Array.from({ length: won ? 1 : m.chain ? 3 : 2 }, () => missionFoe(c, m, -1.5));
      rep = c.fight(missionFoe(c, m, -1), { ...opts, waves, ...(extra.length ? { more: extra } : {}) });
      return rep.won ? pay(c, m) : fail(c, m, `${m.where} is still theirs`);
    }
    case "capture":
      if (won && way === "charm" && c.chance(0.5)) {
        c.log(`You talked ${m.foe} into giving up. Nobody had to bleed.`, "good");
        return pay(c, m, ", without a fight");
      }
      say(`You have them where you want them: worn down and boxed in.`, `They slipped your net, and they're ready for you now.`);
      rep = c.fight(foe, { ...opts, lethal: lethal * 0.5, alive: true, ...(won ? { edge: { foeHp: 70 } } : { ambush: true }), ...(extra.length ? { more: extra } : {}) });
      // Fought turn by turn, you have to pin them yourself; played out, you hold back as best you can.
      if (rep.subdued || (rep.won && !rep.turns && c.chance(0.6))) return pay(c, m, ", taken alive");
      return fail(c, m, rep.won ? "They didn't survive it" : `${m.foe} got away`);
    case "duel": {
      if (m.chain === CHAIN_STEPS) {
        // The one behind it all fights near your strength, and doesn't fall the first time.
        foe = missionFoe(c, m, 1);
        riseTo(foe, c.rating() * (0.9 + c.rand() * 0.15));
        foe.phase2 = { note: `${m.foe} drops the act and fights for their life.`, heal: 25, boost: 1.15 };
      } else foe = missionFoe(c, m, 0.5);
      say(
        way === "mind" ? `You know how they fight before it starts.` : way === "will" ? `You walk straight at them, and they flinch.` : `The terms are yours: your ground, your rules.`,
        `They read you first. You start on the back foot.`,
      );
      rep = c.fight(foe, { ...opts, lethal: m.chain ? lethal : 0.05, scenario: { kind: m.chain ? "boss" : "duel" }, ...(won ? { edge: way === "will" ? { slowed: true } : { keen: true } } : { edge: { slowed: false }, ambush: true }) });
      return rep.won ? pay(c, m) : fail(c, m, m.chain ? `${m.foe} got away, for now` : "You lost the duel");
    }
    default: {
      if (won) {
        foe.rating = Math.round(foe.rating * 0.85);
        c.log(m.kind === "investigate" ? `You found them first: ${m.foe}, and they didn't know you were coming.` : `You got in unseen. Only ${m.foe} stands guard.`, "good");
        rep = c.fight(foe, { ...opts, ...(extra.length ? { more: extra } : {}) });
        return rep.won ? pay(c, m) : fail(c, m, `${m.foe} beat you anyway`);
      }
      c.log(m.kind === "investigate" ? `They found you first.` : `They saw you coming.`, "bad");
      rep = c.fight(foe, { ...opts, ambush: true, ...(extra.length ? { more: extra } : {}) });
      return rep.won ? pay(c, m, ", the hard way") : fail(c, m, `${m.foe} got the better of you`);
    }
  }
}

/** The label of a way in, for the mission you're on. */
const wayLabel = (c: Ctx, way: Way) => WAYS[(c.data.kind as MissionKind) ?? "investigate"]?.find(([id]) => id === way)?.[1] ?? way;

export const MISSION_EVENT: LifeEvent = {
  id: "mission-lead",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: (["charm", "sense", "mind", "body", "will"] as Way[]).map((way) => ({ id: way, label: (c: Ctx) => wayLabel(c, way), run: (c: Ctx) => lead(c, way) })),
};
