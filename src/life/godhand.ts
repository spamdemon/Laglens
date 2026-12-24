// Kakusei Life: God's hand, for admins. With admin mode unlocked (the owner's
// admin password), an admin can reach into a life: refill its points, heal it,
// make it rich, train it, wipe its taboo, or show it every hidden place. Each
// use is written in the life's story, and the life is marked as touched. Like
// god mode at birth, it's gated by the admin session in the app; anyone can
// still hand-edit a save file, so it isn't a lock on the save itself.
import type { Life } from "./core.ts";
import { clamp } from "./core.ts";
import { apFor, run, spFor, type Result } from "./engine.ts";
import { PLACES } from "./places.ts";

export type GodOp = "refill" | "heal" | "wealth" | "train" | "absolve" | "reveal";

export const GOD_OPS: { id: GodOp; label: string; jp: string; blurb: string }[] = [
  { id: "refill", label: "Refill points", jp: "満", blurb: "Action and social points back to full for this year." },
  { id: "heal", label: "Heal", jp: "癒", blurb: "Full health, every wound and condition gone." },
  { id: "wealth", label: "+1,000 money", jp: "財", blurb: "A thousand more money." },
  { id: "train", label: "+10 to every stat", jp: "鍛", blurb: "Body, spirit, control, mind and charm, up to 100." },
  { id: "absolve", label: "Clear taboo", jp: "赦", blurb: "The wardens forget you, and karma rises to at least 0." },
  { id: "reveal", label: "Show hidden places", jp: "顕", blurb: "Every hidden place in this world opens to you." },
];

/** How many times God's hand has touched this life. */
export const touched = (l: Life) => l.flags.godhand ?? 0;

/** Admin mode only: the app shows this only while admin mode is unlocked. */
export function godHand(life: Life, op: GodOp): Result {
  return run(life, (c) => {
    const l = c.l;
    if (!l.alive) return;
    const said = (what: string) => c.log(`God's hand: ${what}`, "power");
    switch (op) {
      case "refill":
        l.ap = apFor(l);
        l.sp = spFor(l);
        delete l.flags.freeUsed;
        said(`your points are full again (${l.ap} action, ${l.sp} social).`);
        break;
      case "heal":
        l.stats.health = 100;
        l.injury = 0;
        l.wounds = [];
        l.conditions = [];
        said("every wound closes and every illness lifts.");
        break;
      case "wealth":
        l.money += 1000;
        said(`a thousand more money (${Math.round(l.money).toLocaleString("en")} now).`);
        break;
      case "train":
        for (const s of ["body", "spirit", "control", "mind", "charm"] as const) l.stats[s] = clamp(l.stats[s] + 10);
        said("+10 to body, spirit, control, mind and charm.");
        break;
      case "absolve":
        delete l.flags.taboo;
        l.karma = Math.max(0, l.karma ?? 0);
        said("the wardens forget what you did, and your karma is clean.");
        break;
      case "reveal": {
        const hidden = (PLACES[l.world] ?? []).filter((p) => p.hidden);
        l.found = [...new Set([...(l.found ?? []), ...hidden.map((p) => `place:${p.id}`)])];
        said(hidden.length ? `the way to ${hidden.map((p) => p.name).join(", ")} opens.` : "there's nothing hidden in this world.");
        break;
      }
    }
    l.flags.godhand = touched(l) + 1;
  });
}
