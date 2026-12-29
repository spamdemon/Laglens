// Kakusei Life: training element affinities. An open element trains like any
// other training (a free session counts); a locked one can be opened with a
// try once a year from age 10. The panel in the Train tab shows all twelve.
import type { ActionDef, Ctx } from "./core.ts";
import { ELEM_MAX, ELEMENTS, elemGain, gradeOf, isOpen, nextGrade, OPEN_AT, openOdds, type ElementId } from "./elements.ts";

export const OPEN_AGE = 10;
export const TRAIN_AGE = 6;

/** Adds to an element, saying so when it reaches a new grade. */
export function raiseElement(c: Ctx, id: ElementId, n: number) {
  const l = c.l;
  const was = l.elem?.[id] ?? 0;
  const now = Math.min(ELEM_MAX, Math.round(was + n));
  l.elem = { ...(l.elem ?? {}), [id]: now };
  const e = ELEMENTS.find((x) => x.id === id)!;
  if (gradeOf(now).at > gradeOf(was).at) c.log(`Your ${e.name} affinity reached ${gradeOf(now).name} (${now}).`, "power");
  return now - was;
}

export function elementActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  for (const e of ELEMENTS) {
    const score = l.elem?.[e.id] ?? 0;
    const next = nextGrade(score);
    if (isOpen(l, e.id)) {
      list.push({
        id: `elem:train:${e.id}`,
        group: "train",
        label: `Train ${e.name}`,
        blurb: `${e.blurb} ${score} now (${gradeOf(score).name})${next ? `, ${next.need} to ${next.grade.name}` : ": the very top"}.`,
        cost: 1,
        can: () => (l.age < TRAIN_AGE ? `From age ${TRAIN_AGE}` : score >= ELEM_MAX ? "Already Sovereign" : true),
        run: (c) => {
          const got = raiseElement(c, e.id, elemGain(score, l.stats.mind, l.stats.spirit));
          c.add("mood", -1);
          c.log(`You trained your ${e.name} affinity: +${got}.`);
        },
      });
    } else {
      list.push({
        id: `elem:open:${e.id}`,
        group: "train",
        label: `Open ${e.name}`,
        // Says the element is locked, not the action: the finder (0.40) marks actions you can't do with "Locked:".
        blurb: `Your ${e.name} is still locked: below ${OPEN_AT} it won't answer training. Sit with it to try to open it, about ${Math.round(openOdds(score, l.stats.spirit) * 100)}% this year.`,
        cost: 2,
        can: () => (l.age < OPEN_AGE ? `From age ${OPEN_AGE}` : l.flags.elemTry === c.year ? "You already tried to open an element this year" : true),
        run: (c) => {
          c.l.flags.elemTry = c.year;
          if (c.chance(openOdds(score, l.stats.spirit))) {
            c.l.elemOpen = [...new Set([...(c.l.elemOpen ?? []), e.id])];
            raiseElement(c, e.id, 5);
            c.log(`${e.name} opened to you. It answers training now.`, "power");
          } else {
            raiseElement(c, e.id, 2);
            c.log(`${e.name} stayed shut, but it moved a little.`);
          }
        },
      });
    }
  }
  return list;
}
