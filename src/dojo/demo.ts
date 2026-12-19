// The Dojo in the browser preview: sample progress, kept in memory, following
// the same rules as the Rust core (see rules.ts).
import type { DojoGameId, DojoPlayed, DojoRecorded, DojoSession, DojoSkill, DojoStatus, OwnText } from "../types";
import { GAMES, SKILLS } from "./games";
import { DAILY_BONUS, LIMITS, daily, dayNumber, skillLevel, skillOf, streak, titleFor, typeable, userLevel, xpFor } from "./rules";

interface Stored {
  xp: Partial<Record<DojoSkill, number>>;
  bonusXp: number;
  best: Partial<Record<DojoGameId, number>>;
  plays: Partial<Record<DojoGameId, number>>;
  days: string[];
  doneDay: string;
  done: DojoGameId[];
  bonusDays: string[];
  recent: DojoPlayed[];
}

const dayFrom = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const nowSecs = () => Math.floor(Date.now() / 1000);

let stored: Stored | null = null;
function sample(today: string): Stored {
  const t = dayNumber(today);
  const yesterday = dayFrom(t - 1);
  const at = nowSecs() - 20 * 3600;
  return {
    xp: { typing: 640, memory: 380, focus: 250, control: 300, speed: 410, logic: 180, awareness: 270 },
    bonusXp: 150,
    best: {
      "typing-passage": 46,
      "typing-sprint": 52,
      "typing-falling": 31,
      "memory-grid": 7,
      "focus-table": 24.6,
      "control-colors": 21,
      "speed-draw": 284,
      "logic-math": 17,
      "awareness-tactics": 8,
    },
    plays: {
      "typing-passage": 9,
      "typing-sprint": 6,
      "typing-falling": 4,
      "memory-grid": 5,
      "focus-table": 4,
      "control-colors": 5,
      "speed-draw": 6,
      "logic-math": 3,
      "awareness-tactics": 3,
    },
    days: [8, 7, 4, 3, 2, 1].map((d) => dayFrom(t - d)),
    doneDay: yesterday,
    done: [],
    bonusDays: [],
    recent: [
      { game: "typing-passage", score: 44, accuracy: 96, xp: 42, at: at - 600, day: yesterday },
      { game: "speed-draw", score: 291, accuracy: null, xp: 103, at: at - 300, day: yesterday },
      { game: "awareness-tactics", score: 8, accuracy: null, xp: 80, at, day: yesterday },
    ],
  };
}
const state = (today: string) => (stored ??= sample(today));

function statusOf(s: Stored, day: string): DojoStatus {
  const total = Object.values(s.xp).reduce((a, b) => a + (b ?? 0), 0) + s.bonusXp;
  const level = userLevel(total);
  const doneToday = s.doneDay === day ? s.done : [];
  const todays = daily(day).map((game) => ({ game, done: doneToday.includes(game) }));
  return {
    day,
    ...level,
    totalXp: total,
    title: titleFor(level.level),
    skills: SKILLS.map((k) => ({ id: k.id, xp: s.xp[k.id] ?? 0, ...skillLevel(s.xp[k.id] ?? 0) })),
    games: GAMES.map((g) => ({ id: g.id, skill: g.skill, best: s.best[g.id] ?? null, plays: s.plays[g.id] ?? 0, lowerIsBetter: LIMITS[g.id].lower })),
    daily: todays,
    dailyBonus: DAILY_BONUS,
    dailyDone: todays.every((d) => d.done),
    streak: streak(s.days, day),
    daysTrained: s.days.length,
    recent: [...s.recent].reverse().slice(0, 12),
  };
}

export async function dojoStatus(day: string): Promise<DojoStatus> {
  return statusOf(state(day), day);
}

export async function dojoRecord(session: DojoSession): Promise<DojoRecorded> {
  const s = state(session.day);
  const lim = LIMITS[session.game];
  if (!lim) throw new Error("Kakusei doesn't know that game.");
  if (!Number.isFinite(session.score)) throw new Error("That score isn't a number.");
  const score = Math.min(lim.max, Math.max(lim.min, session.score));
  const accuracy = session.accuracy == null ? null : Math.min(100, Math.max(0, session.accuracy));
  const skill = skillOf(session.game);
  const before = statusOf(s, session.day);
  const xp = xpFor(session.game, score, accuracy);
  s.xp[skill] = (s.xp[skill] ?? 0) + xp;
  s.plays[session.game] = (s.plays[session.game] ?? 0) + 1;
  const old = s.best[session.game];
  const newBest = old === undefined || (lim.lower ? score < old : score > old);
  if (newBest) s.best[session.game] = score;
  if (!s.days.includes(session.day)) s.days.push(session.day);
  if (s.doneDay !== session.day) {
    s.doneDay = session.day;
    s.done = [];
  }
  if (!s.done.includes(session.game)) s.done.push(session.game);
  let bonus = 0;
  if (daily(session.day).every((g) => s.done.includes(g)) && !s.bonusDays.includes(session.day)) {
    bonus = DAILY_BONUS;
    s.bonusXp += DAILY_BONUS;
    s.bonusDays.push(session.day);
  }
  s.recent.push({ game: session.game, score, accuracy, xp, at: nowSecs(), day: session.day });
  s.recent = s.recent.slice(-50);
  const status = statusOf(s, session.day);
  const skillBefore = before.skills.find((k) => k.id === skill)!.level;
  const skillAfter = status.skills.find((k) => k.id === skill)!.level;
  return {
    status,
    xp,
    bonus,
    newBest,
    skillLevelUp: skillAfter > skillBefore ? skillAfter : null,
    levelUp: status.level > before.level ? status.level : null,
  };
}

export async function dojoReset(day: string): Promise<DojoStatus> {
  stored = { xp: {}, bonusXp: 0, best: {}, plays: {}, days: [], doneDay: "", done: [], bonusDays: [], recent: [] };
  return statusOf(stored, day);
}

let texts: OwnText[] = [
  {
    id: "demo-rules",
    title: "My rules for the week",
    body: "Wake up before the alarm. Train first, scroll later. Say less, listen more. Finish what I start before I start something new. When I feel rushed, slow down and breathe twice.",
    added: nowSecs() - 3 * 86_400,
  },
];

export async function dojoTexts(): Promise<OwnText[]> {
  return texts.map((t) => ({ ...t }));
}

export async function dojoSaveText(id: string | null, title: string, body: string): Promise<OwnText[]> {
  const clean = typeable(body);
  if (clean.length < 20) throw new Error("Paste in a bit more text: at least a sentence or two.");
  if (clean.length > 20_000) throw new Error("That text is too long: the most is 20000 characters. Split it into parts.");
  // eslint-disable-next-line no-control-regex
  const name = title.replace(/[\u0000-\u001F\u007F]/g, "").slice(0, 80).trim() || clean.split(/\s+/).slice(0, 5).join(" ");
  if (id) {
    const t = texts.find((x) => x.id === id);
    if (!t) throw new Error("That text isn't there any more.");
    t.title = name;
    t.body = clean;
  } else {
    if (texts.length >= 50) throw new Error("You have 50 texts already. Delete one to add another.");
    texts = [...texts, { id: Math.random().toString(16).slice(2, 14), title: name, body: clean, added: nowSecs() }];
  }
  return dojoTexts();
}

export async function dojoDeleteText(id: string): Promise<OwnText[]> {
  if (!texts.some((t) => t.id === id)) throw new Error("That text isn't there any more.");
  texts = texts.filter((t) => t.id !== id);
  return dojoTexts();
}
