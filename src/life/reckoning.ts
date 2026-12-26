/**
 * The game fights back (since 0.33). Found in a playtest of a 450-year life with twelve gods slain and 207 fights won:
 * once a life had momentum nothing came for it, so every fight was one it chose. Now, once a year at most:
 *
 * - **Wrath.** A pantheon whose gods you killed sends one of its own: a god still standing, or, with none left, the
 *   people who served the dead. Each fight makes the next hotter; a god of that pantheon who yielded to you halves it.
 * - **A god strikes first.** Grow near a god's power and a god who doesn't favour you comes to put you down before
 *   you climb any higher.
 * - **Sensed from beyond.** Power past your world's ceiling, a soul from another world, slain gods, a shelf of
 *   grimoires, the Undying, unmade worlds and the Far Reaches all ring out past your world's edge. Something that
 *   lives out there comes to see; win and it's longer before the next. Veil your power to be sensed far less.
 * - **Challengers.** A name and a winning streak draw fighters sized to you.
 * - **Overreach.** Training on almost no health can kill you.
 *
 * Every one of them rises to meet you (Foe.rose) and none is a sure thing. It also counts the years you've lived,
 * apart from the body's age, and keeps the run's history for the report.
 */
import { clamp, riseTo, type ActionDef, type Ctx, type Foe, type FightOpts, type FightReport, type Life, type Reckon, type Snapshot } from "./core.ts";
import { GODS, PANTHEONS, type GodDef } from "./skills-divine.ts";
import { GOD_AGE, GOD_POWER, peopleOf } from "./ascent.ts";
import { spellsOfGod } from "./spells.ts";
import { signatureOf } from "./moves.ts";
import { godCurse } from "./curses.ts";
import { rating, universal, yearOf } from "./engine.ts";
import { ceiling, rankOf } from "./universe.ts";
import { LEGENDS, realmOf } from "./legends.ts";
import { abilityDef } from "./skills.ts";
import { roadsOf } from "./undying.ts";
import { hasChallenge } from "./challenges.ts";

// ------------------------------------------------------------------ years lived

/**
 * Years lived. Older saves didn't count them, so a body taken on the Vessel road reset them with the body's age.
 * For those the least it can be is worked out from the oldest line still in the log (its year and the age then).
 */
export function livedOf(l: Life): number {
  if (l.lived !== undefined) return l.lived;
  return estimateLived(l);
}

export function estimateLived(l: Life): number {
  const first = l.log[0];
  const est = first ? yearOf(l) - first.year + first.age : l.age;
  return Math.max(l.age, est);
}

/** "452 years lived" or "at least 452 years lived". */
export const livedText = (l: Life) => {
  const n = livedOf(l);
  return `${l.lived === undefined || l.flags.livedEst ? "at least " : ""}${n} year${n === 1 ? "" : "s"} lived`;
};

/** Each year: one more year lived, and every tenth a line in the run's history. */
export function livedYear(c: Ctx) {
  const { l } = c;
  if (l.lived === undefined) {
    l.lived = estimateLived(l);
    if (l.lived > l.age) l.flags.livedEst = 1;
  } else l.lived++;
  if (l.lived % 10 === 0) {
    l.hist = [...(l.hist ?? []), snapshot(l)].slice(-120);
  }
}

export function snapshot(l: Life): Snapshot {
  const power = Math.round(universal(l));
  return {
    lived: livedOf(l),
    age: l.age,
    year: yearOf(l),
    power,
    rank: rankOf(power).name,
    money: Math.round(l.money),
    renown: Math.round(l.renown),
    wins: l.wins,
    losses: l.losses,
    skills: l.abilities.length,
    moves: l.moves?.learned.length ?? 0,
    people: l.people.filter((p) => p.alive).length,
    team: l.people.filter((p) => p.alive && p.role === "follower").length,
    health: Math.round(l.stats.health),
    karma: Math.round(l.karma ?? 0),
  };
}

// ------------------------------------------------------------------ the tally

/** What kind of fight this was, for the report. */
export function fightKind(foe: Foe, opts: FightOpts): string {
  if (opts.spar) return "spar";
  if (opts.title?.startsWith("Wrath")) return "wrath";
  if (opts.title?.includes("struck first")) return "struck";
  if (opts.title?.startsWith("Sensed")) return "sensed";
  if (opts.title?.startsWith("Challenger")) return "challenger";
  if ((foe.tags ?? []).includes("divine")) return "god";
  if (opts.universal) return "beyond";
  if (opts.ambush) return "ambush";
  if (opts.formal) return "formal";
  return foe.kind && /^[a-z-]+$/.test(foe.kind) ? foe.kind : "fight";
}

/** After every fight (engine.ts): how it went, by kind; near deaths; a streak of wins in real fights. */
export function tallyFight(l: Life, foe: Foe, opts: FightOpts, r: FightReport) {
  const t = (l.tally ??= {});
  const k = fightKind(foe, opts);
  const add = (key: string, n = 1) => (t[key] = (t[key] ?? 0) + n);
  add(`${r.won ? "won" : r.fled ? "fled" : "lost"}:${k}`);
  if (opts.spar) return;
  if (r.won && l.stats.health < 15) add("close");
  if (r.won && r.hpLost <= 5) add("clean");
  add("hpLost", Math.round(r.hpLost));
  l.flags.streak = r.won ? (l.flags.streak ?? 0) + 1 : 0;
  l.flags.bestStreak = Math.max(l.flags.bestStreak ?? 0, l.flags.streak);
}

// ------------------------------------------------------------------ the reckoning

const blank = (): Reckon => ({ wrath: {}, struck: { won: 0, lost: 0, quiet: 0 }, sensed: { won: 0, lost: 0, quiet: 0 }, drawn: { won: 0, lost: 0, quiet: 0 } });
/** The life's reckoning, to read: a blank one if nothing has come yet (not stored, so reading changes nothing). */
export const reckonOf = (l: Life): Reckon => l.reckon ?? blank();
/** The life's reckoning, to write to: made and stored the first time. */
const ownReckon = (l: Life): Reckon => (l.reckon ??= blank());

type Pantheon = keyof typeof PANTHEONS;
const PANTHEON_IDS = Object.keys(PANTHEONS) as Pantheon[];
const lower = (s: string) => s.replace(/^The /, "the ").replace(/^A /, "a ");
export const slainOf = (l: Life, p: string) => GODS.filter((g) => g.pantheon === p && l.flags[`slain:${g.id}`]);
const yieldedOf = (l: Life, p: string) => GODS.filter((g) => g.pantheon === p && l.flags[`yielded:${g.id}`]);
const hunted = (l: Life) => (hasChallenge(l, "hunted") ? 2 : 1);

/** A god as they come for you: about your match, and each god you've slain or made yield makes the rest warier. */
export function godFoe(l: Life, g: GodDef, rise: number): Foe {
  const wary = godsWary(l);
  return riseTo(
    {
      name: g.name,
      rating: GOD_POWER * 1.25 * wary,
      tags: ["divine"],
      spells: spellsOfGod(g.id).map((x) => x.id),
      speed: 1.15,
      moves: ["sacred-precinct", "wrath-heaven", "smite", ...(signatureOf(g.id) ? [signatureOf(g.id)!] : [])],
      phase2: { note: `${g.name} stops holding back: ${g.domain.toLowerCase()}, all of it, at once.`, heal: 30, boost: 1.1 },
      phases: [{ note: `${g.name} falls, and rises again, wearing their true shape.`, heal: 40, boost: 1.08 }],
    },
    universal(l) * rise * wary,
  );
}

/** Since 0.33 every god you've slain or made yield makes the rest come at you harder: ×1.05 each, ×1.6 at most. */
export const godsWary = (l: Life) => Math.min(1.6, 1 + 0.05 * GODS.filter((g) => l.flags[`slain:${g.id}`] || l.flags[`yielded:${g.id}`]).length);

/** This year's odds that a pantheon's wrath finds you. */
export function wrathOdds(l: Life, p: string): number {
  const slain = slainOf(l, p).length;
  if (!slain) return 0;
  const r = reckonOf(l);
  const w = r.wrath[p];
  if (w && livedOf(l) < w.quiet) return 0;
  let odds = 0.05 + 0.03 * slain + 0.03 * (w?.heat ?? 0);
  if (yieldedOf(l, p).length) odds *= 0.5;
  if (r.veil) odds *= 0.6;
  return Math.min(0.45, odds * hunted(l));
}

/** Who a pantheon sends: a god of it still standing, or else the people who served the gods you killed. */
function avengerOf(c: Ctx, p: Pantheon, heat: number): { foe: Foe; god?: GodDef } | undefined {
  const { l } = c;
  const rise = 0.95 + heat * 0.05 + c.rand() * 0.2;
  const left = GODS.filter((g) => g.pantheon === p && !l.flags[`slain:${g.id}`] && !l.flags[`yielded:${g.id}`]);
  if (left.length) {
    const g = c.pick(left);
    return { god: g, foe: godFoe(l, g, rise) };
  }
  const people = slainOf(l, p).flatMap((g) => peopleOf(g.id));
  if (!people.length) return;
  const b = c.pick(people);
  return {
    foe: riseTo(
      { name: lower(b.name), rating: b.power, tags: b.tags, spells: b.spells, speed: 1.05, phase2: { note: `${b.name} remembers who they served, and stops holding back.`, heal: 25, boost: 1.08 } },
      universal(l) * rise,
    ),
  };
}

function wrath(c: Ctx): boolean {
  const { l } = c;
  for (const p of PANTHEON_IDS) {
    const odds = wrathOdds(l, p);
    if (!odds || !c.chance(odds)) continue;
    const r = ownReckon(l);
    const w = (r.wrath[p] ??= { heat: 0, quiet: 0, won: 0, lost: 0 });
    const a = avengerOf(c, p, w.heat);
    if (!a) continue;
    const pan = lower(PANTHEONS[p].name);
    c.log(`${a.foe.name.replace(/^./, (x) => x.toUpperCase())} came down from ${PANTHEONS[p].realm} for you: ${pan} haven't forgotten whose blood is on your hands.`, "bad");
    const res = c.fight(a.foe, { lethal: 0.35, universal: true, ambush: true, rounds: 10, title: `Wrath of ${pan}: ${a.foe.name}` });
    w.heat++;
    // A fight that kills you is a fight lost: Ask counts how each one went.
    if (!l.alive) {
      w.lost++;
      return true;
    }
    if (res.won) {
      w.won++;
      w.quiet = livedOf(l) + 6 + c.int(0, 4);
      l.renown += 10;
      c.log(`You drove ${a.foe.name} back to ${PANTHEONS[p].realm}. ${pan.replace(/^./, (x) => x.toUpperCase())} will send someone stronger next time.`, "power");
    } else {
      w.lost++;
      w.quiet = livedOf(l) + 3;
      if (a.god) godCurse(c, a.god.id);
      c.log(`${a.foe.name.replace(/^./, (x) => x.toUpperCase())} left you broken in the dirt and went home. It won't be the last of ${pan}.`, "bad");
    }
    return true;
  }
  return false;
}

/** Universal power from which a god may strike first (half as much again sooner when Hunted). */
export const strikeLine = (l: Life) => GOD_POWER * (hasChallenge(l, "hunted") ? 0.6 : 0.8);

export function strikeOdds(l: Life): number {
  const me = universal(l);
  const r = reckonOf(l);
  if (l.age < GOD_AGE || me < strikeLine(l) || livedOf(l) < r.struck.quiet) return 0;
  if (!strikers(l).length) return 0;
  const odds = Math.min(0.15, 0.04 + 0.04 * (me / GOD_POWER - 0.8)) * hunted(l);
  return Math.min(0.3, r.veil ? odds * 0.4 : odds);
}

/** Gods who might come: alive, not yielded, not fond of you. */
const strikers = (l: Life) => GODS.filter((g) => !l.flags[`slain:${g.id}`] && !l.flags[`yielded:${g.id}`] && (l.favour?.[g.id] ?? 0) < 30);

function strike(c: Ctx): boolean {
  const { l } = c;
  const odds = strikeOdds(l);
  if (!odds || !c.chance(odds)) return false;
  const pool = strikers(l).sort((a, b) => (l.favour?.[a.id] ?? 0) - (l.favour?.[b.id] ?? 0)).slice(0, 4);
  const g = c.pick(pool);
  const r = ownReckon(l);
  c.log(`${g.name} came down from ${PANTHEONS[g.pantheon].realm} unasked: you've grown too strong for a mortal, and ${g.name} means to put you down before you climb any higher.`, "bad");
  const res = c.fight(godFoe(l, g, 0.95 + c.rand() * 0.25), { lethal: 0.35, universal: true, ambush: true, rounds: 10, title: `${g.name} struck first` });
  if (!l.alive) {
    r.struck.lost++;
    return true;
  }
  if (res.won) {
    r.struck.won++;
    r.struck.quiet = livedOf(l) + 8 + c.int(0, 4);
    l.renown += 12;
    l.favour = { ...(l.favour ?? {}), [g.id]: Math.max(0, (l.favour?.[g.id] ?? 0) - 10) };
    c.log(`${g.name} went back to ${PANTHEONS[g.pantheon].realm} bleeding, and won't forget it. You stand where only gods should.`, "power");
  } else {
    r.struck.lost++;
    r.struck.quiet = livedOf(l) + 4;
    godCurse(c, g.id);
  }
  return true;
}

// ------------------------------------------------------------------ sensed from beyond

/** How loudly you ring out past your world's edge, and why. */
export function anomalyOf(l: Life): { score: number; why: string[] } {
  const why: string[] = [];
  let s = 0;
  const top = ceiling(l.world).top;
  const me = universal(l);
  if (me > top) {
    s += Math.min(4, (me / top - 1) * 2);
    why.push(`power past your world's ceiling (×${(me / top).toFixed(1)})`);
  }
  if (l.start === "isekai") {
    s += 1;
    why.push("a soul from another world");
  }
  const slain = GODS.filter((g) => l.flags[`slain:${g.id}`]).length;
  if (slain) {
    s += Math.min(3, slain * 0.5);
    why.push(`${slain} god${slain === 1 ? "" : "s"} slain`);
  }
  const books = l.abilities.filter((a) => abilityDef(a.id)?.kind === "grimoire").length;
  if (books > 1) {
    s += Math.min(2, (books - 1) * 0.25);
    why.push(`${books} grimoires`);
  }
  const roads = roadsOf(l).length;
  if (roads) {
    s += roads;
    why.push(`${roads} road${roads === 1 ? "" : "s"} to the Undying`);
  }
  const unmade = Object.keys(l.flags).filter((k) => k.startsWith("unmade:")).length;
  if (unmade) {
    s += unmade * 2;
    why.push(`${unmade} world${unmade === 1 ? "" : "s"} unmade`);
  }
  const far = l.far?.realms.length ?? 0;
  if (far) {
    s += far * 0.5;
    why.push(`${far} of the Far Reaches walked`);
  }
  if (reckonOf(l).veil && s > 0) {
    s *= 0.35;
    why.push("veiled (×0.35)");
  }
  return { score: Math.round(s * 100) / 100, why };
}

/** This year's odds of being sensed from beyond: nothing under 2, then up to 12% (twice that when Hunted). */
export function sensedOdds(l: Life): number {
  const r = reckonOf(l);
  if (l.age < 16 || livedOf(l) < r.sensed.quiet) return 0;
  const { score } = anomalyOf(l);
  if (score < 2) return 0;
  return Math.min(0.24, Math.min(0.12, (score - 1.5) * 0.015) * hunted(l));
}

/** Kakusei's own watchers from beyond the worlds. */
export const SEEKERS: { name: string; blurb: string; tags: string[]; moves: string[]; speed: number }[] = [
  { name: "the Tallyman of the Outer Count", blurb: "who counts every soul in every world, and came to see why the count keeps coming out wrong", tags: ["fate"], moves: ["held-second", "smite", "cut-across"], speed: 1.1 },
  { name: "a Hush-Warden", blurb: "sent to quiet whatever makes the worlds ring", tags: ["void"], moves: ["well-pull", "heavy-hand", "guard"], speed: 1.0 },
  { name: "the Seam-Mender", blurb: "who sews shut whatever tears at the worlds' seams, and you are the tear", tags: ["death"], moves: ["see-seams", "seam-cut", "cut-across"], speed: 1.2 },
  { name: "the Lamplighter Beyond", blurb: "who walks between worlds snuffing lights that burn too bright", tags: ["light"], moves: ["wrath-heaven", "smite", "energy-blast"], speed: 1.15 },
  { name: "the Grey Assessor", blurb: "who weighs what a world can hold, and found yours overweight", tags: ["law"], moves: ["sacred-precinct", "heavy-hand", "smite"], speed: 1.05 },
];

function sensed(c: Ctx): boolean {
  const { l } = c;
  const odds = sensedOdds(l);
  if (!odds || !c.chance(odds)) return false;
  const r = ownReckon(l);
  const rise = 1 + c.rand() * 0.25 + Math.min(0.2, r.sensed.won * 0.03);
  // Someone from a Far Reach you've walked, now and then; else one of the watchers.
  const near = LEGENDS.filter((g) => (l.far?.realms ?? []).includes(g.realm) && !l.flags[`legend:${g.id}`]);
  let foe: Foe;
  let who: string;
  if (near.length && c.chance(0.4)) {
    const g = c.pick(near);
    foe = riseTo({ name: `${g.name}, ${g.title}`, rating: g.power, tags: g.tags, moves: g.moves, speed: g.speed, phase2: { note: `${g.name} stops holding back.`, heal: 25, boost: 1.1 } }, universal(l) * rise);
    who = `Word of you reached ${realmOf(g.realm)?.name ?? "the Far Reaches"}, and ${foe.name} came to see for themselves.`;
  } else {
    const s = c.pick(SEEKERS);
    foe = riseTo({ name: s.name, rating: universal(l), tags: s.tags, moves: s.moves, speed: s.speed, phase2: { note: `${s.name.replace(/^./, (x) => x.toUpperCase())} stops weighing you and starts ending you.`, heal: 25, boost: 1.1 } }, universal(l) * rise);
    who = `Something felt you from outside your world: ${s.name}, ${s.blurb}.`;
  }
  c.log(who, "bad");
  const res = c.fight(foe, { lethal: 0.4, universal: true, ambush: true, rounds: 10, title: `Sensed from beyond: ${foe.name}` });
  if (!l.alive) {
    r.sensed.lost++;
    return true;
  }
  if (res.won) {
    r.sensed.won++;
    r.sensed.quiet = livedOf(l) + 8 + 2 * Math.min(6, r.sensed.won) + c.int(0, 4);
    l.renown += 8;
    c.log(`${foe.name.replace(/^./, (x) => x.toUpperCase())} went back beyond the edge. It will be a while before anything else comes looking.`, "power");
  } else {
    r.sensed.lost++;
    r.sensed.quiet = livedOf(l) + 4;
    c.wound(2);
    c.log(`${foe.name.replace(/^./, (x) => x.toUpperCase())} left you half dead, and marked: veil yourself, or the next one won't leave.`, "bad");
  }
  return true;
}

// ------------------------------------------------------------------ challengers

/** A name draws challengers: renown, and a streak of wins, from 16 (none with under 150 renown). */
export function drawnOdds(l: Life): number {
  const r = reckonOf(l);
  if (l.age < 16 || l.renown < 150 || livedOf(l) < r.drawn.quiet) return 0;
  const odds = Math.min(0.2, l.renown / 4000 + Math.min(0.06, (l.flags.streak ?? 0) * 0.003));
  return r.veil ? odds * 0.5 : odds;
}

function drawn(c: Ctx): boolean {
  const { l, w } = c;
  const odds = drawnOdds(l);
  if (!odds || !c.chance(odds)) return false;
  const r = ownReckon(l);
  const streak = l.flags.streak ?? 0;
  const base = c.foe(Math.min(10, c.tier() + 1), "challenger");
  const foe = riseTo(base, rating(l, w) * (0.95 + Math.min(0.25, streak * 0.01) + c.rand() * 0.15));
  c.log(`${foe.name.replace(/^./, (x) => x.toUpperCase())} came to your door: they'd heard of you${streak >= 10 ? `, and of your ${streak} wins in a row` : ""}, and wanted to see for themselves.`, "bad");
  const res = c.fight(foe, { lethal: 0.25, title: `Challenger: ${foe.name}` });
  if (!l.alive) {
    r.drawn.lost++;
    return true;
  }
  r.drawn.quiet = livedOf(l) + 2 + c.int(0, 3);
  if (res.won) r.drawn.won++;
  else r.drawn.lost++;
  return true;
}

// ------------------------------------------------------------------ the year

/** Each year (engine.ts): at most one of them comes for you, the worst first. Not for the young or the dead. */
export function reckonYear(c: Ctx, spirit: boolean) {
  const { l } = c;
  // Veiled, your name doesn't grow.
  const r = reckonOf(l);
  if (r.veil) l.renown = Math.min(l.renown, l.flags.veilRenown ?? l.renown);
  if (!l.alive || spirit || l.pending || l.battle || l.age < 16) return;
  wrath(c) || strike(c) || sensed(c) || drawn(c);
}

/** Training on almost nothing left (engine.ts, after a training action): it can kill you. */
export function overreach(c: Ctx) {
  const { l } = c;
  if (!l.alive || ghostLike(l)) return;
  const hp = l.stats.health;
  if (hp >= 15) {
    if (hp < 25 && !l.flags.warnedOver) {
      l.flags.warnedOver = 1;
      c.log("Your body warned you: train like that on under 15 health and it could be the last thing you do.", "bad");
    }
    return;
  }
  l.tally = { ...(l.tally ?? {}), overreach: (l.tally?.overreach ?? 0) + 1 };
  if (c.chance(0.06)) {
    c.die("trained past what was left of them");
    return;
  }
  c.add("health", -3);
  c.log(`You pushed on with almost nothing left. Health −3 (${Math.round(l.stats.health)}). Rest, or it could kill you.`, "bad");
}

const ghostLike = (l: Life) => !!l.spirit;

// ------------------------------------------------------------------ the veil

export function reckonActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const r = reckonOf(l);
  return [
    r.veil
      ? {
          id: "reckon:unveil",
          group: "crossroads",
          label: "Drop your veil",
          blurb: "Let your power show again. Sensed and struck at as you are; renown grows as it should.",
          cost: 1,
          run: (c) => {
            delete ownReckon(c.l).veil;
            c.log("You let your power show. Things that look for power can see you again.", "bad");
          },
        }
      : {
          id: "reckon:veil",
          group: "crossroads",
          label: "Veil your power",
          blurb: `Hide how strong you are: sensed from beyond at a third, struck at by gods at 40%, wrath and challengers less often, but your renown stops growing while you're veiled. You ring out at ${anomalyOf(l).score} now (2 or more is heard). Needs control 40.`,
          cost: 1,
          can: () => (l.age < 16 ? "From age 16" : l.stats.control < 40 ? "Needs control 40" : true),
          run: (c) => {
            ownReckon(c.l).veil = true;
            c.l.flags.veilRenown = c.l.renown;
            c.log("You folded your power in on itself until it looked like nothing much.", "good");
          },
        },
  ];
}

/** What's coming for you, for the Gods tab and the report. */
export function reckonView(l: Life) {
  const r = reckonOf(l);
  const a = anomalyOf(l);
  return {
    lived: livedOf(l),
    livedText: livedText(l),
    veil: !!r.veil,
    wrath: PANTHEON_IDS.filter((p) => slainOf(l, p).length).map((p) => ({
      id: p,
      name: PANTHEONS[p].name,
      slain: slainOf(l, p).length,
      yielded: yieldedOf(l, p).length,
      heat: r.wrath[p]?.heat ?? 0,
      won: r.wrath[p]?.won ?? 0,
      lost: r.wrath[p]?.lost ?? 0,
      odds: wrathOdds(l, p),
      quiet: Math.max(0, (r.wrath[p]?.quiet ?? 0) - livedOf(l)),
    })),
    strike: { odds: strikeOdds(l), line: strikeLine(l), won: r.struck.won, lost: r.struck.lost, quiet: Math.max(0, r.struck.quiet - livedOf(l)) },
    sensed: { odds: sensedOdds(l), score: a.score, why: a.why, won: r.sensed.won, lost: r.sensed.lost, quiet: Math.max(0, r.sensed.quiet - livedOf(l)) },
    drawn: { odds: drawnOdds(l), won: r.drawn.won, lost: r.drawn.lost, streak: l.flags.streak ?? 0, best: l.flags.bestStreak ?? 0 },
    wary: godsWary(l),
  };
}

export const clampOdds = (n: number) => clamp(n, 0, 1);
