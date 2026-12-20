// The same chapter text written the same way, whatever order or empty
// settings the editor used: for telling whether anything really changed.
import type { DocNode } from "../types";

function clean(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(clean);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = clean((v as Record<string, unknown>)[k]);
      if (x === null || x === undefined) continue;
      if (typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === 0) continue;
      if (Array.isArray(x) && x.length === 0) continue;
      out[k] = x;
    }
    return out;
  }
  return v;
}

export const canon = (d: DocNode): string => JSON.stringify(clean(d));
