// Kakusei Life: notices. After every action, choice and year, a short notice
// says exactly what changed: each stat and training up or down, money,
// karma, renown, element affinities, skills gained or levelled, techniques
// learned and a new tier. Notices are kept with the life (the newest 60), and
// the Story tab's Timeline lays them out by age. Pure rules: no engine imports.
import { RARITY_NAME, SKILLS, type Life, type Notice, type StatId } from "./core.ts";
import { abilityDef } from "./skills.ts";
import { ELEMENTS } from "./elements.ts";

export const NOTICES_KEPT = 60;

/** Names the notice needs from the world. */
export interface NoticeNames {
  energy: string;
  currency: string;
  tech: (id: string) => string | undefined;
  tierBefore: number;
  tierAfter: number;
}

const STATS: [StatId, string][] = [
  ["health", "Health"],
  ["mood", "Mood"],
  ["body", "Body"],
  ["spirit", ""],
  ["control", "Control"],
  ["mind", "Mind"],
  ["charm", "Charm"],
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What changed between two moments of a life, or null when nothing did. */
export function noticeOf(before: Life, after: Life, title: string, n: NoticeNames): Notice | null {
  const parts: [string, number][] = [];
  const add = (label: string, a: number | undefined, b: number | undefined) => {
    const d = Math.round(b ?? 0) - Math.round(a ?? 0);
    if (d !== 0) parts.push([label, d]);
  };
  for (const [id, label] of STATS) add(label || n.energy, before.stats?.[id], after.stats?.[id]);
  for (const s of SKILLS) add(s.name, before.skills?.[s.id], after.skills?.[s.id]);
  for (const e of ELEMENTS) add(`${e.name} affinity`, before.elem?.[e.id], after.elem?.[e.id]);
  add(cap(n.currency), before.money, after.money);
  add("Karma", before.karma, after.karma);
  add("Renown", before.renown, after.renown);
  add("Presence", before.presence, after.presence);

  const levels: string[] = [];
  // Saves from older versions can lack these: count from nothing.
  const had = before.abilities ?? [];
  const knew = before.techs ?? [];
  for (const a of after.abilities ?? []) {
    const was = had.find((x) => x.id === a.id);
    const d = abilityDef(a.id);
    if (!d) continue;
    if (!was) levels.push(`New: ${d.name} (${RARITY_NAME[d.rarity]})`);
    else if (a.lv > was.lv) levels.push(`${d.name} Lv ${a.lv}`);
  }
  for (const t of after.techs ?? []) {
    const was = knew.find((x) => x.id === t.id);
    const name = n.tech(t.id) ?? t.id;
    if (!was) levels.push(`${t.mastery >= 100 ? "Learned" : "Began"}: ${name}`);
    else if (was.mastery < 100 && t.mastery >= 100) levels.push(`Mastered: ${name}`);
  }
  for (const id of after.elemOpen ?? []) if (!before.elemOpen?.includes(id)) levels.push(`Opened: ${ELEMENTS.find((e) => e.id === id)?.name ?? id}`);
  if (n.tierAfter > n.tierBefore) levels.push(`Tier ${n.tierAfter}`);
  if (!parts.length && !levels.length) return null;
  return { age: after.age, year: after.birthYear + after.age, title: title.slice(0, 80), parts, levels };
}

/** Adds a notice to the life, keeping the newest. */
export function keepNotice(l: Life, x: Notice | null) {
  if (!x) return;
  l.notices = [...(l.notices ?? []), x].slice(-NOTICES_KEPT);
}

/** "+3 Body", "−20 Gold". */
export const partText = ([label, d]: [string, number]) => `${d > 0 ? "+" : "−"}${Math.abs(d).toLocaleString()} ${label}`;
