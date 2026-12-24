// Kakusei Life: element affinities. Every life is born leaning toward some of
// twelve elements, from Dormant to Sovereign. An element at Awake or higher is
// open from birth; the rest stay locked until you open them. Training an open
// element raises it, and a strong element speeds the skills that share it and
// lends its weight in a fight. Data and pure rules only: no engine imports.
import type { AbilityDef } from "./skills.ts";
import type { Life } from "./core.ts";

export type ElementId = "fire" | "water" | "wind" | "earth" | "thunder" | "frost" | "wood" | "metal" | "light" | "shadow" | "void" | "star";

export interface Element {
  id: ElementId;
  name: string;
  jp: string;
  blurb: string;
  /** Words in a skill's name or id that make it this element's. */
  words: RegExp;
}

// Thunder comes before Wind so a storm is thunder; Fire before Light so the sun burns.
export const ELEMENTS: Element[] = [
  { id: "fire", name: "Fire", jp: "火", blurb: "Heat, hunger and the will to burn through.", words: /\b(fire|flame|ember|sun|blaze|burn|heat|forge|inferno|cinder)/i },
  { id: "water", name: "Water", jp: "水", blurb: "Patience that wears down stone.", words: /\b(water|tide|wave|rain|river|sea|mist|flow)/i },
  { id: "thunder", name: "Thunder", jp: "雷", blurb: "Speed first, and the sound after.", words: /\b(thunder|lightning|storm|spark|bolt)/i },
  { id: "wind", name: "Wind", jp: "風", blurb: "Never where they strike.", words: /\b(wind|gale|breeze|air|sky|feather|wing)/i },
  { id: "earth", name: "Earth", jp: "土", blurb: "Weight, roots and staying put.", words: /\b(earth|stone|rock|mountain|ground|sand|clay|strong back)/i },
  { id: "frost", name: "Frost", jp: "氷", blurb: "Stillness that stops a heart.", words: /\b(ice|frost|snow|cold|winter|calm)/i },
  { id: "wood", name: "Wood", jp: "木", blurb: "Growth, healing and the long game.", words: /\b(wood|green|leaf|tree|root|bloom|thorn|forest|herb|medic|heal)/i },
  { id: "metal", name: "Metal", jp: "金", blurb: "An edge, and a spine that won't bend.", words: /\b(metal|iron|steel|blade|sword|edge|armou?r)/i },
  { id: "light", name: "Light", jp: "光", blurb: "Clarity, and the truth of things.", words: /\b(light|holy|dawn|halo|bless|truth|radian)/i },
  { id: "shadow", name: "Shadow", jp: "影", blurb: "The step nobody hears.", words: /\b(shadow|dark|night|shade|hidden|veil|soft step|meld)/i },
  { id: "void", name: "Void", jp: "虚", blurb: "Nothing, held so tightly it cuts.", words: /\b(void|null|empty|hollow|abyss|unwritten)/i },
  { id: "star", name: "Star", jp: "星", blurb: "Fate, distance and the far-off pull.", words: /\b(star|moon|celestial|comet|fate|omen)/i },
];
export const ELEMENT_IDS = ELEMENTS.map((e) => e.id);
export const element = (id: string) => ELEMENTS.find((e) => e.id === id);

export interface Grade {
  /** The lowest score at this grade. */
  at: number;
  name: string;
  jp: string;
}
/** The ladder, lowest first. Sovereign is the very top. */
export const GRADES: Grade[] = [
  { at: 0, name: "Dormant", jp: "眠" },
  { at: 25, name: "Faint", jp: "微" },
  { at: 60, name: "Awake", jp: "醒" },
  { at: 120, name: "Keen", jp: "鋭" },
  { at: 220, name: "Radiant", jp: "輝" },
  { at: 360, name: "Peerless", jp: "極" },
  { at: 600, name: "Sovereign", jp: "皇" },
];
export const ELEM_MAX = 600;
/** Open from birth at this score (Awake). */
export const OPEN_AT = 60;

export function gradeOf(score: number): Grade {
  let g = GRADES[0];
  for (const x of GRADES) if (score >= x.at) g = x;
  return g;
}
/** The next grade up and how far it is, or null at the top. */
export function nextGrade(score: number): { grade: Grade; need: number } | null {
  const g = GRADES.find((x) => x.at > score);
  return g ? { grade: g, need: Math.ceil(g.at - score) } : null;
}

/** Small, fixed dice from a number (mulberry32), so a roll never touches the story's own dice. */
function dice(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let r = Math.imul(s ^ (s >>> 15), s | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
export function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type Affinities = Record<ElementId, number>;

/**
 * A newborn's affinities: most elements faint or dormant, one leading
 * element, sometimes a second. Rarely, one is born already Radiant.
 */
export function rollElements(seed: number): Affinities {
  const r = dice(seed);
  const out = {} as Affinities;
  for (const e of ELEMENTS) out[e.id] = Math.round(r() ** 2.6 * 95);
  const lead = ELEMENTS[Math.floor(r() * ELEMENTS.length)].id;
  out[lead] = Math.round(out[lead] + 45 + r() * 110);
  if (r() < 0.35) {
    const second = ELEMENTS[Math.floor(r() * ELEMENTS.length)].id;
    out[second] = Math.round(out[second] + 25 + r() * 60);
  }
  if (r() < 0.04) out[lead] = Math.max(out[lead], 220 + Math.round(r() * 60));
  for (const e of ELEMENTS) out[e.id] = Math.min(ELEM_MAX, out[e.id]);
  return out;
}

/** The life's affinities, never missing an element. */
export function affinities(l: Pick<Life, "elem">): Affinities {
  const out = {} as Affinities;
  for (const e of ELEMENTS) out[e.id] = Math.max(0, Math.min(ELEM_MAX, Math.round(l.elem?.[e.id] ?? 0)));
  return out;
}

export const isOpen = (l: Pick<Life, "elem" | "elemOpen">, id: ElementId) => (l.elem?.[id] ?? 0) >= OPEN_AT || !!l.elemOpen?.includes(id);

/** The strongest open element, if any. */
export function leading(l: Pick<Life, "elem" | "elemOpen">): { id: ElementId; score: number } | null {
  let best: { id: ElementId; score: number } | null = null;
  for (const e of ELEMENTS) {
    const s = l.elem?.[e.id] ?? 0;
    if (isOpen(l, e.id) && (!best || s > best.score)) best = { id: e.id, score: s };
  }
  return best;
}

/** The element a skill belongs to, by its name, if any. */
export function elementOfAbility(d: Pick<AbilityDef, "id" | "name">): ElementId | undefined {
  const text = `${d.name} ${d.id.replace(/-/g, " ")}`;
  return ELEMENTS.find((e) => e.words.test(text))?.id;
}

/** Extra learning for a skill of an open element: up to +50% at Sovereign. */
export function elemLearn(l: Pick<Life, "elem" | "elemOpen">, d: Pick<AbilityDef, "id" | "name"> | undefined): number {
  if (!d) return 0;
  const id = elementOfAbility(d);
  if (!id || !isOpen(l, id)) return 0;
  return Math.round(((l.elem?.[id] ?? 0) / ELEM_MAX) * 0.5 * 100) / 100;
}

/** What your leading element adds to every blow: up to +20% at Sovereign. */
export const elemDealt = (l: Pick<Life, "elem" | "elemOpen">) => {
  const lead = leading(l);
  return lead ? Math.round((lead.score / ELEM_MAX) * 0.2 * 1000) / 1000 : 0;
};

/** How much a session of training adds: harder the higher the grade. */
export function elemGain(score: number, mind: number, spirit: number): number {
  const g = GRADES.indexOf(gradeOf(score));
  const base = 5 + mind / 25 + spirit / 30;
  return Math.max(1, Math.round(base * (1 - g * 0.12)));
}

/** The chance that opening a locked element works this year. */
export const openOdds = (score: number, spirit: number) => Math.max(0.1, Math.min(0.85, 0.2 + score / 150 + spirit / 250));
