// Kakusei Life: the chapters of a life, the Chronicle of its key moments,
// and the grandparents you came from (since 0.28).
//
// A life has five chapters: Childhood, Youth, Prime, Elder years and
// Twilight. Each opens with a line of what changes. The Chronicle keeps the
// moments that mattered (log lines marked as power or death: awakenings,
// ranks, titles, deaths), grouped by chapter, so they outlast the story
// log. Your four grandparents are worked out from the life itself (no dice,
// so nothing else shifts), and each passed one thing down to you.
import { clamp, type Ctx, type Life, type World } from "./core.ts";

export interface Stage {
  n: number;
  name: string;
  jp: string;
  roman: string;
  opens: string;
}

export const STAGES: Stage[] = [
  { n: 0, name: "Childhood", jp: "幼", roman: "I", opens: "Small, watched over, and learning what the world is." },
  { n: 1, name: "Youth", jp: "青", roman: "II", opens: "The world starts to notice you. People will come looking for a fight now, and you can go looking for one." },
  { n: 2, name: "Prime", jp: "壮", roman: "III", opens: "Your body is grown and at its best. Whatever you mean to become, this is when." },
  { n: 3, name: "Elder years", jp: "老", roman: "IV", opens: "Your body has begun to slow, and training gives less. What you know hasn't slowed at all." },
  { n: 4, name: "Twilight", jp: "暮", roman: "V", opens: "The end is in sight. What's left is what you leave behind." },
];

export interface ChronEntry {
  age: number;
  stage: number;
  text: string;
  /** chapter: a chapter's start; death: a death or a kill; power: growing stronger; deed: what you did and who came and went (0.28). */
  kind: "chapter" | "power" | "death" | "deed";
}

/** How many moments the Chronicle keeps in all. */
export const CHRON_KEPT = 160;

/** Keeps a moment that mattered. Called from the story log for power and death lines. */
export function noteChron(l: Life, text: string, kind: ChronEntry["kind"]) {
  const c = (l.chron ??= []);
  c.push({ age: l.age, stage: l.flags.stage ?? 0, text, kind });
  while (c.length > CHRON_KEPT) {
    // Drop the oldest ordinary moment from the fullest chapter; chapters and deaths stay.
    const counts = new Map<number, number>();
    const plain = (e: ChronEntry) => e.kind === "power" || e.kind === "deed";
    for (const e of c) if (plain(e)) counts.set(e.stage, (counts.get(e.stage) ?? 0) + 1);
    const fullest = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const i = c.findIndex((e) => plain(e) && e.stage === fullest);
    c.splice(i >= 0 ? i : c.findIndex((e) => e.kind !== "chapter"), 1);
  }
}

/** On a new chapter: its heading in the story and the Chronicle. */
export function chapterCheck(c: Ctx, before: number | undefined) {
  const { l } = c;
  if (!l.alive) return;
  const now = l.flags.stage ?? 0;
  const has = (l.chron ?? []).some((e) => e.kind === "chapter");
  if (has && (before === undefined || now <= before)) return;
  const s = STAGES[now];
  const line = `Chapter ${s.roman}: ${s.name} 「${s.jp}」. ${s.opens}`;
  // Logged as an era line, so it doesn't also count as a moment.
  c.log(line, "era");
  noteChron(l, `${s.name} begins.`, "chapter");
}

/** The chapters so far, each with its moments. */
export function chapters(l: Life): { stage: Stage; from: number; to?: number; moments: ChronEntry[] }[] {
  const ch = l.chron ?? [];
  const out: { stage: Stage; from: number; to?: number; moments: ChronEntry[] }[] = [];
  for (const s of STAGES) {
    const moments = ch.filter((e) => e.stage === s.n && e.kind !== "chapter");
    const start = ch.find((e) => e.stage === s.n && e.kind === "chapter");
    if (!start && !moments.length) continue;
    out.push({ stage: s, from: start?.age ?? moments[0].age, moments });
  }
  for (let i = 0; i < out.length - 1; i++) out[i].to = out[i + 1].from;
  return out;
}

// ── Ancestors ─────────────────────────────────────────────────────────

export interface Quirk {
  id: string;
  name: string;
  jp: string;
  /** What it does, in a line. */
  does: string;
  apply: (l: Life) => void;
}

export const QUIRKS: Quirk[] = [
  { id: "long", name: "Long-lived", jp: "寿", does: "+3 years of life", apply: (l) => (l.flags.lifespan = (l.flags.lifespan ?? 0) + 3) },
  { id: "frail", name: "A weak heart", jp: "弱", does: "−2 years of life", apply: (l) => (l.flags.lifespan = (l.flags.lifespan ?? 0) - 2) },
  { id: "iron", name: "Iron bones", jp: "鉄", does: "body +3", apply: (l) => (l.stats.body = clamp(l.stats.body + 3)) },
  { id: "quick", name: "Quick hands", jp: "速", does: "fight sense +3", apply: (l) => (l.skills.fightiq = Math.min(100, l.skills.fightiq + 3)) },
  { id: "blood", name: "Old blood", jp: "血", does: "spirit +2", apply: (l) => (l.stats.spirit = clamp(l.stats.spirit + 2)) },
  { id: "scholar", name: "A scholar's head", jp: "学", does: "mind +3", apply: (l) => (l.stats.mind = clamp(l.stats.mind + 3)) },
  { id: "tongue", name: "A silver tongue", jp: "舌", does: "charm +4", apply: (l) => (l.stats.charm = clamp(l.stats.charm + 4)) },
  { id: "stubborn", name: "Stubbornness", jp: "頑", does: "control +2", apply: (l) => (l.stats.control = clamp(l.stats.control + 2)) },
  { id: "nose", name: "A hunter's nose", jp: "嗅", does: "nose +8", apply: (l) => (l.senses.nose = Math.min(100, l.senses.nose + 8)) },
  { id: "eyes", name: "Sharp eyes", jp: "眼", does: "eyes +8", apply: (l) => (l.senses.eyes = Math.min(100, l.senses.eyes + 8)) },
  { id: "ears", name: "A light sleeper's ears", jp: "耳", does: "ears +8", apply: (l) => (l.senses.ears = Math.min(100, l.senses.ears + 8)) },
  { id: "temper", name: "A temper", jp: "怒", does: "body +2, mood −3", apply: (l) => ((l.stats.body = clamp(l.stats.body + 2)), (l.stats.mood = clamp(l.stats.mood - 3))) },
  { id: "gentle", name: "A gentle way", jp: "和", does: "mood +5", apply: (l) => (l.stats.mood = clamp(l.stats.mood + 5)) },
  { id: "thrift", name: "Thrift", jp: "倹", does: "+15 money", apply: (l) => (l.money += 15) },
  { id: "debt", name: "Debts", jp: "債", does: "−10 money", apply: (l) => (l.money = Math.max(0, l.money - 10)) },
  { id: "still", name: "A still breath", jp: "息", does: "breath +3", apply: (l) => (l.skills.breath = Math.min(100, l.skills.breath + 3)) },
];

const TRADES = ["a farmer", "a fisher", "a smith", "a soldier", "a healer", "a merchant", "a hunter", "a weaver", "a scholar", "a guard", "a cook", "a carpenter", "a wanderer", "a priest", "a miner", "a sailor"];

export interface Ancestor {
  side: "father's father" | "father's mother" | "mother's father" | "mother's mother";
  name: string;
  trade: string;
  quirk: string;
}

function h(s: string): number {
  let x = 0x811c9dc5;
  for (const ch of s) x = Math.imul(x ^ ch.charCodeAt(0), 0x01000193);
  return x >>> 0;
}

/** Your four grandparents: worked out from the life, the same every time. */
export function ancestorsOf(l: Pick<Life, "id" | "family"> & Partial<Pick<Life, "name" | "people">>, w: Pick<World, "names">): Ancestor[] {
  const pick = <T,>(a: T[], k: string) => a[h(`${l.id}:anc:${k}`) % a.length];
  // Not the same first name as a parent or the life itself: it read like a mistake on the tree.
  const near = new Set([l.name, ...(l.people ?? []).filter((p) => p.role === "father" || p.role === "mother").map((p) => p.name)].filter(Boolean).map((n) => n!.split(" ")[0]));
  const momFamily = pick(w.names.family.filter((f) => f !== l.family).length ? w.names.family.filter((f) => f !== l.family) : w.names.family, "mom-family");
  const sides: [Ancestor["side"], "m" | "f", string][] = [
    ["father's father", "m", l.family],
    ["father's mother", "f", l.family],
    ["mother's father", "m", momFamily],
    ["mother's mother", "f", momFamily],
  ];
  const taken = new Set<string>();
  return sides.map(([side, g, fam]) => {
    let q = pick(QUIRKS, `${side}:quirk`);
    for (let i = 1; taken.has(q.id) && i < 8; i++) q = pick(QUIRKS, `${side}:quirk:${i}`);
    taken.add(q.id);
    const names = w.names[g].filter((n) => !near.has(n));
    const first = pick(names.length ? names : w.names[g], `${side}:name`);
    return { side, name: fam ? `${first} ${fam}` : first, trade: pick(TRADES, `${side}:trade`), quirk: q.id };
  });
}

/** Once a life: what each grandparent passed down. */
export function inherit(c: Ctx) {
  const { l, w } = c;
  if (l.flags.anc || !l.alive) return;
  l.flags.anc = 1;
  const got: string[] = [];
  for (const a of ancestorsOf(l, w)) {
    const q = QUIRKS.find((x) => x.id === a.quirk);
    if (!q) continue;
    q.apply(l);
    got.push(`${q.name.toLowerCase()} from your ${a.side} (${q.does})`);
  }
  if (got.length) c.log(`From the family before you: ${got.join("; ")}.`, "good");
}
