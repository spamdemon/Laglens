// Kakusei Life: the soul's book. When a life is judged and counted, its new
// feats, every ability it held and every thread it met go into the legacy. Kept apart from
// legacy.ts so that module stays free of rules imports.
import type { Life } from "./core.ts";
import type { Legacy } from "./legacy.ts";
import { collection, FEAT_POINTS, featsOf } from "./ambitions.ts";
import { threadsSeen } from "./threads.ts";
import { metThisLife } from "./cast40.ts";

/** Feats this life earned that the soul didn't have yet. */
export const newFeats = (g: Legacy, l: Life) => featsOf(l).filter((id) => !g.feats?.[id]);

/** Folds a finished life's feats and collection into the legacy. Call once, as the life is settled. */
export function settleSoulBook(g: Legacy, l: Life): Legacy {
  const fresh = newFeats(g, l);
  const pts = fresh.length * FEAT_POINTS;
  return {
    ...g,
    points: g.points + pts,
    earned: g.earned + pts,
    feats: { ...(g.feats ?? {}), ...Object.fromEntries(fresh.map((id) => [id, g.lives])) },
    found: collection(g.found, l),
    threads: [...new Set([...(g.threads ?? []), ...threadsSeen(l.flags)])],
    // Since 0.38: everyone of the cast of forty this life crossed paths with.
    ...(metThisLife(l).length || g.castMet ? { castMet: [...new Set([...(g.castMet ?? []), ...metThisLife(l)])] } : {}),
  };
}
