// Kakusei Life in the browser preview: a sample life part-way through, played
// by the same engine, and a small graveyard, kept in memory.
import type { LifeGrave } from "../types";
import type { Life } from "./core.ts";
import { act, actions, ageUp, choose, newLife, type GraveEntry, type Result } from "./engine.ts";

/** Plays `years` years the way a keen player would: train, learn, rise, rest when hurt. */
export function autoplay(start: Result, years: number): Result {
  let r = start;
  let life = r.life;
  const lines = [...r.lines];
  const fights = [...r.fights];
  const keep = (x: Result) => {
    life = x.life;
    lines.push(...x.lines);
    fights.push(...x.fights);
  };
  for (let y = 0; y < years && life.alive; y++) {
    for (let g = 0; g < 16 && life.alive; g++) {
      if (life.pending) {
        keep(choose(life, life.pending.options[0].id));
        continue;
      }
      // Time with family, a partner and a teacher; not with every friend every year.
      const close = new Set(life.people.filter((p) => p.alive && ["mother", "father", "partner", "spouse", "mentor"].includes(p.role)).map((p) => `person:${p.id}:time`));
      const can = actions(life).filter((a) => a.can === true && (a.cost === 0 ? close.has(a.id) || a.id === "friends" || a.id === "date" : a.cost <= life.ap));
      // A little variety from year to year, the same every run.
      const wobble = (id: string) => ((life.age * 31 + id.length * 17 + g * 7) % 13) - 6;
      const score = (id: string) =>
        (id === "promote" ? 100 : id.startsWith("join:") ? 90 : id === "rest" && life.stats.health < 45 ? 95 : id.startsWith("will:") ? 70 : id.startsWith("tech:") ? 65 : id === "h-spread" ? 75 : id.startsWith("train") ? 55 : close.has(id) || id === "friends" || id === "date" ? 50 : id === "work" ? 40 : id.startsWith("skill:") ? 45 : 10) + wobble(id);
      const pick = can.sort((a, b) => score(b.id) - score(a.id) || a.id.localeCompare(b.id))[0];
      if (!pick) break;
      keep(act(life, pick.id));
    }
    if (!life.pending && life.alive) keep(ageUp(life));
  }
  return { life, lines, fights };
}

function sampleLife(): Life {
  const r = autoplay(newLife({ world: "tenka", seed: 20261222, year: 962, gender: "f", name: "Aoi" }), 17);
  return r.life.pending ? choose(r.life, r.life.pending.options[0].id).life : r.life;
}

const DAY = 86_400;
/** Three lives that ended, as the engine buries them (kept fixed: playing them out takes seconds). */
function sampleGraves(): LifeGrave[] {
  const now = Math.floor(Date.now() / 1000);
  return [
    { name: "Rin Amagi", world: "valleys", worldName: "The Hidden Valleys", born: 905, died: 976, age: 71, cause: "old age, at last.", tier: 5, tierName: "Veteran Blade", rank: "Blade, Village shinobi", renown: 21, founded: [], generation: 1, at: now - 3 * DAY },
    { name: "Yoshiro Shiranui", world: "lantern", worldName: "The Lantern Era", born: 930, died: 959, age: 29, cause: "killed by a demon with three faces.", tier: 6, tierName: "Gold lantern", rank: "Gold lantern, The Lantern Order", renown: 34, founded: ["Kiln Breath, Form V: Thousand-Pot Firing"], generation: 1, at: now - 6 * DAY },
    { name: "Marisol Ashgrove", world: "grimoire", worldName: "The Tome Kingdom", born: 980, died: 1052, age: 72, cause: "you died peacefully in your sleep.", tier: 4, tierName: "Knight", rank: "Veteran, Mercenary band", renown: 11, founded: [], generation: 2, at: now - 9 * DAY },
  ];
}

let saved: Life | null | undefined;
let graves: LifeGrave[] | undefined;

const wantsEmpty = () => typeof location !== "undefined" && new URLSearchParams(location.search).get("life") === "new";

export async function lifeLoad(): Promise<Life | null> {
  if (saved === undefined) saved = wantsEmpty() ? null : sampleLife();
  return saved ? structuredClone(saved) : null;
}
export async function lifeSave(life: Life): Promise<void> {
  if (!life || life.v !== 1 || !life.name.trim()) throw new Error("That save is missing parts.");
  saved = structuredClone(life);
}
export async function lifeAbandon(): Promise<void> {
  saved = null;
}
export async function lifeGraveyard(): Promise<LifeGrave[]> {
  if (!graves) graves = wantsEmpty() ? [] : sampleGraves();
  return graves.map((g) => ({ ...g }));
}
export async function lifeBury(entry: GraveEntry): Promise<LifeGrave[]> {
  const g = await lifeGraveyard();
  graves = [{ ...entry, at: Math.floor(Date.now() / 1000) }, ...g].slice(0, 500);
  return graves.map((x) => ({ ...x }));
}
export async function lifeClearGraveyard(): Promise<void> {
  graves = [];
}
