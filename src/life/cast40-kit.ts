// Kakusei Life 0.38: what one of a world's cast of forty is. Each lives in their own
// years of the world's history, with a power of their own that grows the way theirs
// does, and a nature true to them. The data is in cast40/<world>.ts; the rules in cast40.ts.
import type { WorldId } from "./core.ts";
import type { NatureId } from "./natures.ts";

/** How a power grows over a life: fast and early, steadily, late, all at once at an age, or without end. */
export type Growth = "early" | "steady" | "late" | "sudden" | "endless";

export interface CastFate {
  /** The age at which the world's history takes them, unless someone stands with them. */
  age: number;
  /** What happens, as the story tells it ("fell holding the east bridge"). */
  how: string;
}

export interface Cast40 {
  id: string;
  world: WorldId;
  name: string;
  gender: "f" | "m";
  nature: NatureId;
  /** The year they're born in their world's timeline. */
  born: number;
  growth: Growth;
  /** The rung (1 to 10) their power reaches at its height. */
  peak: number;
  /** For a sudden power: the age it wakes. */
  wake?: number;
  /** Their power, by name, and what it does. */
  power: string;
  does: string;
  /** Who they are, in a line. */
  note: string;
  /** What they say when you meet. */
  line: string;
  fate?: CastFate;
  /** How long they'd live if nothing took them (longer-lived peoples). */
  span?: number;
}

/** Extra, for the few who need it: a fate in the world's history, or a long life. */
export interface CastMore {
  fate?: [number, string];
  span?: number;
}

/** One of the cast: `growth` is "early", "steady", "late", "endless" or "sudden@<age>". */
export function castOf(world: WorldId) {
  return (id: string, name: string, gender: "f" | "m", nature: NatureId, born: number, growth: string, peak: number, power: string, does: string, note: string, line: string, more: CastMore = {}): Cast40 => {
    const [g, at] = growth.split("@");
    return {
      id: `${world}-${id}`,
      world,
      name,
      gender,
      nature,
      born,
      growth: g as Growth,
      peak,
      ...(at ? { wake: Number(at) } : {}),
      power,
      does,
      note,
      line,
      ...(more.fate ? { fate: { age: more.fate[0], how: more.fate[1] } } : {}),
      ...(more.span ? { span: more.span } : {}),
    };
  };
}
