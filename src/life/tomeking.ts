// Kakusei Life: the Tome Kingdom's own (since 0.30).
//
// - The knight exam: from fifteen, once a year, three trials (casting, a duel
//   with an examiner, the captains' questions). Each squad bids for the ones it
//   wants, by score and by the trial it cares about; you choose among them. If
//   none bids, the Patchwork, the squad of the turned-down, takes you if you'll go.
// - Tome pages: your tome writes a new page by itself when you do something
//   worthy of your element (win at your match, master a spell of it, and so on);
//   each page is a little more of your element in every spell (tomePages()).
//
// Every name here is Kakusei's own.
import { clamp, riseTo, type Ctx, type LifeEvent } from "./core.ts";
import { ORDER_AGE, orderDef, ordersOf, rankName, type OrderDef } from "./orders.ts";

export interface ExamResult {
  casting: boolean;
  duel: boolean;
  judgment: boolean;
}

export const examScore = (r: ExamResult) => (r.casting ? 1 : 0) + (r.duel ? 1 : 0) + (r.judgment ? 1 : 0);

/** Which squads bid for you, by the exam and who you are. */
export function bidders(c: Ctx, r: ExamResult): OrderDef[] {
  const s = examScore(r);
  const frontier = c.l.origin === "edge";
  const noble = c.l.origin === "noble" || c.l.origin === "royal";
  const want: Record<string, boolean> = {
    "ninth-bell": r.casting && s >= 2,
    "quill-guard": r.judgment && s >= 2,
    "iron-gate": r.duel && s >= 2,
    "thorn-court": s === 3 || (noble && s >= 2),
    "long-road": s >= 2 || (frontier && s >= 1),
    patchwork: true,
  };
  return ordersOf("grimoire").filter((o) => o.exam && want[o.id]);
}

/** Odds of the casting and the questions. */
export const castOdds = (c: Ctx) => (c.l.flags.noEnergy ? clamp(0.1 + c.l.stats.body / 250, 0.1, 0.5) : clamp(0.25 + c.l.stats.spirit / 140, 0.25, 0.9));
export const judgeOdds = (c: Ctx) => clamp(0.25 + (c.l.stats.mind + c.l.stats.charm) / 280, 0.25, 0.9);

export const EXAM_FLAG = "knightExam";

/** Sit the exam: the trials now, then the squads' bids as a question. */
export function sitExam(c: Ctx) {
  const { l } = c;
  l.flags[EXAM_FLAG] = l.birthYear + l.age;
  l.flags.examsSat = (l.flags.examsSat ?? 0) + 1;
  const r: ExamResult = { casting: false, duel: false, judgment: false };
  r.casting = c.chance(castOdds(c));
  c.log(
    l.flags.noEnergy
      ? r.casting
        ? "The casting: you have no mana to cast with, so you split the target post with your bare hands instead. Two captains stand up."
        : "The casting: no mana, and the target post stays standing. Someone laughs."
      : r.casting
        ? "The casting: your spell takes the target post clean off its base."
        : "The casting: your spell fizzles halfway to the post.",
    r.casting ? "good" : "bad",
  );
  const foe = c.foe(2, undefined, "a knight examiner");
  riseTo(foe, c.rating() * (0.7 + c.rand() * 0.1));
  const rep = c.fight(foe, { lethal: 0, spar: true, rounds: 6, title: "The knight exam: the duel" });
  r.duel = rep.won;
  r.judgment = c.chance(judgeOdds(c));
  c.log(r.judgment ? "The questions: you answer the captains plainly, and one of them smiles." : "The questions: you say the wrong thing to the wrong captain.", r.judgment ? "good" : "bad");
  const bids = bidders(c, r);
  const named = bids.filter((o) => !o.misfit);
  if (!named.length) l.flags.orderRefused = 1;
  c.ask(
    "knight-exam",
    `The knight exam: ${examScore(r)} of 3 trials passed. ${named.length ? `${named.map((o) => o.name).join(", ")} ${named.length === 1 ? "wants" : "want"} you.` : "No squad stands up for you."} ${bids.some((o) => o.misfit) ? "At the back of the hall, someone in a patched cloak raises a hand." : ""}`.trim(),
    [...bids.map((o) => ({ id: o.id, label: `Join ${o.name}${o.misfit ? " (the squad of the turned-down)" : ""}` })), { id: "wait", label: "Not this year" }],
  );
}

export const EXAM_EVENT: LifeEvent = {
  id: "knight-exam",
  ages: [0, 9999],
  weight: 0,
  when: () => false,
  text: () => "",
  choices: [
    ...ordersOf("grimoire")
      .filter((o) => o.exam)
      .map((o) => ({
        id: o.id,
        label: `Join ${o.name}`,
        run: (c: Ctx) => {
          const d = orderDef(o.id)!;
          c.l.order = { id: d.id, rank: 0, merit: 0, joined: c.l.birthYear + c.l.age };
          c.log(`You put on ${d.name}'s cloak. You're a ${rankName(d, 0).toLowerCase()} of the ${d.name.replace(/^The /, "")}.`, "good");
        },
      })),
    { id: "wait", label: "Not this year", run: (c: Ctx) => c.log("You thanked them and walked out. There's always next year.") },
  ],
};

/** Can this life sit the exam now? */
export function examCan(c: Ctx): true | string {
  const { l } = c;
  if (c.w.id !== "grimoire") return "Only in the Tome Kingdom";
  if (l.age < ORDER_AGE) return `From age ${ORDER_AGE}`;
  if (orderDef(l.order?.id)?.exam) return "You're in a squad already";
  if (l.flags[EXAM_FLAG] === l.birthYear + l.age) return "Once a year: again next year";
  return true;
}

// ------------------------------------------------------------------ tome pages

/** Pages your tome can write: one more every few deeds, up to twelve. */
export const PAGE_MAX = 12;
/** Each page: this much more of your element in every spell of it. */
export const PAGE_EDGE = 0.03;

export const tomePages = (l: { flags: Record<string, number> }) => Math.min(PAGE_MAX, l.flags.tomePages ?? 0);

/** A deed worth a page: the tome writes one, if it has room. */
export function writePage(c: Ctx, why: string) {
  const { l } = c;
  if (c.w.id !== "grimoire" || !l.traits.includes("tome") || l.flags.noEnergy) return;
  const n = tomePages(l);
  if (n >= PAGE_MAX) return;
  l.flags.tomePages = n + 1;
  const el = l.affinity[0] ?? "your element";
  c.log(`${why} Your tome wrote a new page by itself: page ${n + 1} of ${PAGE_MAX}, more ${String(el).toLowerCase()} in every spell of it (+${Math.round(PAGE_EDGE * 100)}%).`, "power");
}
