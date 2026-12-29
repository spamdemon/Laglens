// Kakusei Life 0.39: the Skill Book (技録). Every ability in the game, where it's found and how it's earned, and which
// of them this life and the soul have held. Read-only: it only describes.
import type { Life, WorldId } from "./core.ts";
import { ABILITIES, EVOLUTIONS, KIND_NAME, RECIPES, SOURCE_NAME, abilityDef, fuseLevel, type AbilityDef, type Source } from "./skills.ts";
import { STEP_NAMES, WAY_STAT } from "./schools-kit.ts";
import { STEPS, stepId, stepOf } from "./schools.ts";
import { TRIALS } from "./schools-play.ts";
import { WORLDS } from "./worlds/index.ts";

const WORLD_NAME = Object.fromEntries(WORLDS.map((w) => [w.id, w.name])) as Record<WorldId, string>;
const STAT_NAME = { body: "Body", spirit: "Spirit", control: "Control", mind: "Mind", charm: "Charm" } as const;
export const BOOK_PAGE = 40;
/** Where an ability comes from, in a word or two, for the Skill Book's filter. */
export const SOURCE_SHORT: Record<Source, string> = {
  birth: "Born with it",
  train: "Shared skills past 80",
  book: "Library books",
  mentor: "Teachers",
  trainer: "Town trainers",
  event: "Things that happen",
  fusion: "Fusion",
  evolve: "Evolution",
  race: "Your people",
  temple: "Temples",
  crossroads: "The Crossroads",
  fights: "Beaten foes",
  "near-death": "Nearly dying",
  origin: "Rare families",
  milestone: "Milestones",
  awaken: "Bloodline awakening",
  god: "Gods",
  form: "Your people's forms",
  anomaly: "Anomalies",
  deeds: "Deeds",
  family: "Family names",
  breach: "Breaches",
  unmaking: "Unmaking a world",
  realm: "Underworlds, heavens, outer gods",
  inborn: "Inborn arts",
  art: "World arts",
  curse: "Curses",
  school: "Schools (流)",
};

/** How an ability is earned, in short lines, the most direct way first. */
export function howToGet(id: string): string[] {
  const d = abilityDef(id);
  if (!d) return [];
  const out: string[] = [];
  const st = stepOf(id);
  if (st) {
    const { school: s, n } = st;
    if (n === 0) out.push(`Join ${s.name}, a school of ${WORLD_NAME[s.world]}, from age 6, in a year it takes students in your town (the Train tab's Schools).`);
    else {
      const t = TRIALS[n - 1];
      out.push(
        `Pass ${s.name}'s trial for it: ${STEP_NAMES[s.world][n - 1]} at level 10, age ${t.age}, ${STAT_NAME[WAY_STAT[s.way]]} ${t.stat} and rank ${t.tier} in ${WORLD_NAME[s.world]}.`,
      );
    }
  }
  for (const r of RECIPES.filter((x) => x.into === id)) out.push(`Fuse ${abilityDef(r.a)!.name} + ${abilityDef(r.b)!.name}, both at level ${fuseLevel(id)}.`);
  for (const e of EVOLUTIONS.filter((x) => x.into === id)) out.push(`Evolve ${abilityDef(e.from)!.name} at level 10, with: ${e.needs}.`);
  const said = new Set<Source>([...(st || id.startsWith("secret-") ? (["school"] as Source[]) : []), ...(RECIPES.some((x) => x.into === id) ? (["fusion"] as Source[]) : []), ...(EVOLUTIONS.some((x) => x.into === id) ? (["evolve"] as Source[]) : [])]);
  const rest = d.from.filter((f) => !said.has(f));
  if (rest.length) out.push(`${cap(rest.map((f) => SOURCE_NAME[f]).join("; "))}.`);
  if (d.worlds?.length && !st) out.push(`Only in ${d.worlds.map((w) => WORLD_NAME[w]).join(", ")}.`);
  if (d.races?.length) out.push("Only some peoples can learn it.");
  return out;
}

/** What an ability leads to: fusions it goes into, and what it evolves into. */
export function leadsTo(id: string): string[] {
  const out: string[] = [];
  const st = stepOf(id);
  if (st && st.n < STEPS - 1) out.push(`Next: ${abilityDef(stepId(st.school, st.n + 1))!.name}.`);
  for (const r of RECIPES.filter((x) => x.a === id || x.b === id)) {
    const other = r.a === id ? r.b : r.a;
    out.push(`Fuses with ${abilityDef(other)!.name} into ${abilityDef(r.into)!.name}.`);
  }
  for (const e of EVOLUTIONS.filter((x) => x.from === id)) out.push(`Evolves into ${abilityDef(e.into)!.name}.`);
  return out;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type BookShow = "all" | "held" | "found" | "missing";
export interface BookFilter {
  q: string;
  /** A world, "any" for abilities tied to none, or "all". */
  world: WorldId | "any" | "all";
  kind: AbilityDef["kind"] | "all";
  rarity: AbilityDef["rarity"] | "all";
  source: Source | "all";
  show: BookShow;
}
export const BOOK_ALL: BookFilter = { q: "", world: "all", kind: "all", rarity: "all", source: "all", show: "all" };

const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary", "mythic", "unique"];
/** The Skill Book's entries for a filter, rarest first, then by name; with the counts it shows. */
export function bookEntries(f: BookFilter, life: Life | null, found: string[] = []) {
  const held = new Set(life?.abilities.map((a) => a.id) ?? []);
  const ever = new Set([...found, ...held]);
  const q = f.q.trim().toLowerCase();
  const list = ABILITIES.filter((d) => {
    if (f.world === "any" ? !!d.worlds?.length : f.world !== "all" && !(d.worlds ?? []).includes(f.world)) return false;
    if (f.kind !== "all" && d.kind !== f.kind) return false;
    if (f.rarity !== "all" && d.rarity !== f.rarity) return false;
    if (f.source !== "all" && !d.from.includes(f.source)) return false;
    if (f.show === "held" && !held.has(d.id)) return false;
    if (f.show === "found" && !ever.has(d.id)) return false;
    if (f.show === "missing" && ever.has(d.id)) return false;
    return !q || `${d.name} ${d.blurb} ${d.combat} ${d.life} ${KIND_NAME[d.kind]}`.toLowerCase().includes(q);
  }).sort((a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity) || a.name.localeCompare(b.name));
  return { list, found: list.filter((d) => ever.has(d.id)).length, total: ABILITIES.length, everFound: ABILITIES.filter((d) => ever.has(d.id)).length };
}
