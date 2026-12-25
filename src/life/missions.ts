// Kakusei Life: mission offices (since 0.27). Every world has an office that
// hands out work: hunts, escorts, clearing a place out, bringing someone in
// alive, answering a challenge, investigations and recoveries. Missions pay,
// and earn points; with enough points you can sit the rank trial (a hard
// fight) and climb from rank F to rank S. Each year the board shows four
// missions near your rank. Investigations ask how you go about it first: the
// stat you lean on decides whether you find them or they find you.
import type { ActionDef, Ctx, FightReport, Foe, LifeEvent, WorldId } from "./core.ts";
import { mapOf } from "./maps.ts";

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
}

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
  for (let i = 0; i < 4; i++) {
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
  return out;
}

function missionFoe(c: Ctx, m: Mission, lift = 0): Foe {
  const tier = Math.max(1, Math.min(10, Math.round(1 + m.rank * 1.35 + lift)));
  return c.foe(tier, undefined, m.foe);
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
      label: `Mission (rank ${MISSION_RANKS[m.rank]}): ${m.title}`,
      blurb: `${m.blurb} Pays ${m.pay} ${w.currency} and ${m.points} office points.`,
      cost: 1,
      can: () => {
        if (l.age < 12) return "From age 12";
        if (takenNow.includes(m.id)) return "Done this year";
        if (m.rank > r.rank + 1) return `Rank ${MISSION_RANKS[m.rank - 1]} and up only`;
        return true;
      },
      run: (cc) => runMission(cc, m),
    });
  }
  const next = r.rank + 1;
  if (next < MISSION_RANKS.length) {
    list.push({
      id: "mission:trial",
      group: "path",
      label: `Rank trial: become a rank ${MISSION_RANKS[next]} ${o.member}`,
      blurb: `${o.name} tests you in a fight with one of its own. Needs ${RANK_NEED[next]} office points (you have ${r.points}). One try a year.`,
      cost: 1,
      can: () => {
        if (l.age < 12) return "From age 12";
        if (r.points < RANK_NEED[next]) return `Needs ${RANK_NEED[next]} office points (you have ${r.points})`;
        if (r.trialYear === c.year) return "You can try again next year";
        return true;
      },
      run: (cc) => trial(cc, next),
    });
  }
  return list;
}

function pay(c: Ctx, m: Mission, how = "") {
  const r = officeOf(c);
  c.l.money += m.pay;
  r.points += m.points;
  r.done += 1;
  c.l.renown = Math.min(100, c.l.renown + 1 + Math.floor(m.rank / 2));
  c.log(`Mission done${how}: ${m.title}. +${m.pay} ${c.w.currency}, +${m.points} office points (${r.points} in all).`, "good");
}

function fail(c: Ctx, m: Mission, why: string) {
  const r = officeOf(c);
  r.failed += 1;
  r.points = Math.max(0, r.points - 2);
  c.log(`Mission failed: ${m.title}. ${why} (office points −2).`, "bad");
}

function runMission(c: Ctx, m: Mission) {
  const r = officeOf(c);
  r.taken = [...(r.taken ?? []), m.id];
  const lethal = 0.08 + m.rank * 0.04;
  const o = OFFICES[c.w.id];
  let rep: FightReport;
  switch (m.kind) {
    case "hunt":
      rep = c.fight(missionFoe(c, m), { lethal, terrain: m.terrain, title: `Mission: ${m.title}` });
      return rep.won ? pay(c, m) : fail(c, m, `${m.foe} got away`);
    case "escort":
      c.log(`On the road through ${m.where} with ${o.ward}, ${m.foe} came for you.`);
      rep = c.fight(missionFoe(c, m, -0.5), { lethal, terrain: m.terrain, scenario: { kind: "defend", ward: o.ward }, title: `Mission: ${m.title}` });
      return rep.won ? pay(c, m) : fail(c, m, `You didn't get ${o.ward} through`);
    case "purge": {
      const more = [missionFoe(c, m, -1.5), missionFoe(c, m, -1.5)];
      rep = c.fight(missionFoe(c, m, -1), { lethal, terrain: m.terrain, waves: more, title: `Mission: ${m.title}` });
      return rep.won ? pay(c, m) : fail(c, m, `${m.where} is still theirs`);
    }
    case "capture":
      rep = c.fight(missionFoe(c, m), { lethal: lethal * 0.5, terrain: m.terrain, alive: true, title: `Mission: ${m.title}` });
      // Fought turn by turn, you have to pin them yourself; played out, you hold back as best you can.
      if (rep.subdued || (rep.won && !rep.turns && c.chance(0.6))) return pay(c, m, ", taken alive");
      return fail(c, m, rep.won ? "They didn't survive it" : `${m.foe} got away`);
    case "duel":
      rep = c.fight(missionFoe(c, m, 0.5), { lethal: 0.05, terrain: m.terrain, scenario: { kind: "duel" }, title: `Mission: ${m.title}` });
      return rep.won ? pay(c, m) : fail(c, m, "You lost the duel");
    case "investigate":
    case "retrieve":
      c.ask(
        "mission-lead",
        m.kind === "investigate" ? `${m.title}. How do you go about it?` : `${m.title}. How do you get in?`,
        [
          { id: "charm", label: m.kind === "investigate" ? "Ask around (charm)" : "Talk your way past (charm)" },
          { id: "sense", label: m.kind === "investigate" ? "Look for tracks (senses)" : "Find another way in (senses)" },
          { id: "mind", label: m.kind === "investigate" ? "Stake it out and think (mind)" : "Plan it out (mind)" },
        ],
        { id: m.id, kind: m.kind, rank: m.rank, title: m.title, foe: m.foe, where: m.where, terrain: m.terrain, pay: m.pay, points: m.points },
      );
      return;
  }
}

function trial(c: Ctx, next: number) {
  const r = officeOf(c);
  const o = OFFICES[c.w.id];
  const foe = c.foe(Math.max(2, Math.min(10, Math.round(2 + next * 1.4))), undefined, `the office's rank ${MISSION_RANKS[next]} examiner`);
  foe.phase2 = { note: "The examiner stops holding back.", heal: 20, boost: 1.12 };
  const rep = c.fight(foe, { lethal: 0.05, scenario: { kind: "boss" }, title: `Rank trial: rank ${MISSION_RANKS[next]}` });
  if (rep.won) {
    r.rank = next;
    c.l.renown = Math.min(100, c.l.renown + 3);
    c.log(`You passed. You're a rank ${MISSION_RANKS[next]} ${o.member} of ${o.name} now.`, "power");
  } else {
    r.trialYear = c.year;
    c.log(`You failed the rank trial. Next year, then.`, "bad");
  }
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
});

function lead(c: Ctx, stat: "charm" | "sense" | "mind") {
  const m = back(c);
  const l = c.l;
  const v = stat === "sense" ? Math.max(...Object.values(l.senses)) : stat === "charm" ? l.stats.charm : l.stats.mind;
  const odds = Math.max(0.15, Math.min(0.9, 0.3 + v / 160 - m.rank * 0.04));
  const lethal = 0.08 + m.rank * 0.04;
  const foe = missionFoe(c, m);
  if (c.chance(odds)) {
    foe.rating = Math.round(foe.rating * 0.85);
    c.log(m.kind === "investigate" ? `You found them first: ${m.foe}, and they didn't know you were coming.` : `You got in unseen. Only ${m.foe} stands guard.`, "good");
    const rep = c.fight(foe, { lethal, terrain: m.terrain, title: `Mission: ${m.title}` });
    return rep.won ? pay(c, m) : fail(c, m, `${m.foe} beat you anyway`);
  }
  c.log(m.kind === "investigate" ? `They found you first.` : `They saw you coming.`, "bad");
  const rep = c.fight(foe, { lethal, ambush: true, terrain: m.terrain, title: `Mission: ${m.title}` });
  return rep.won ? pay(c, m, ", the hard way") : fail(c, m, `${m.foe} got the better of you`);
}

export const MISSION_EVENT: LifeEvent = {
  id: "mission-lead",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    { id: "charm", label: "Ask around (charm)", run: (c) => lead(c, "charm") },
    { id: "sense", label: "Look for tracks (senses)", run: (c) => lead(c, "sense") },
    { id: "mind", label: "Stake it out and think (mind)", run: (c) => lead(c, "mind") },
  ],
};
