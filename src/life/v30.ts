// Kakusei Life 0.30: the actions and hooks of orders, the knight exam, tome
// pages and bloodlines, gathered in one place so systems.ts and engine.ts each
// call one function.
import type { ActionDef, Ctx, Foe, FightReport } from "./core.ts";
import { lineAfterFight } from "./bloodlines.ts";
import { learnMove } from "./moves.ts";
import { riseTo } from "./core.ts";
import { addMerit, headReady, HEAD_RISE, joinOrder, myOrder, orderDef, ORDER_AGE, ORDER_ODDS, ordersOf, rankName, type OrderDef } from "./orders.ts";
import { examCan, sitExam, writePage } from "./tomeking.ts";

/** Chance a hard win writes a page in your tome. */
export const PAGE_CHANCE = 0.35;

const year = (c: Ctx) => c.l.birthYear + c.l.age;
const statOf = (c: Ctx, o: OrderDef) => c.l.stats[o.test];

/** After a fight: a bloodline may wake, and a hard win may write a page in your tome. */
export function v30AfterFight(c: Ctx, foe: Foe, r: FightReport, won: boolean, hp: number) {
  lineAfterFight(c, foe, r, won, hp);
  if (won && foe.rose && !r.died && c.chance(PAGE_CHANCE)) writePage(c, "You won a fight you could have lost.");
}

export function v30Actions(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  const mine = myOrder(l);
  const join = (o: OrderDef): ActionDef => {
    const odds = o.misfit ? 1 : ORDER_ODDS(statOf(c, o));
    return {
      id: `order-join:${o.id}`,
      group: "path",
      label: `Ask to join ${o.name}${o.misfit ? "" : `, about ${Math.round(odds * 100)}%`}`,
      blurb: `${o.blurb} Its test weighs your ${o.test}. Ranks: ${[0, 1, 2, 3, 4].map((r) => rankName(o, r)).join(", ")}. Its edge: ${o.perk.words}, more with each rank; its art at the third rank.`,
      cost: 1,
      can: () => {
        if (l.age < ORDER_AGE) return `From age ${ORDER_AGE}`;
        if (mine) return `You serve ${mine.name}: leave it first`;
        if (o.misfit && !l.flags.orderRefused && !l.flags.noEnergy) return "It takes the ones another order turned down";
        if (l.flags.orderTry === year(c)) return "Once a year: again next year";
        return true;
      },
      run: (c) => {
        l.flags.orderTry = year(c);
        if (o.misfit || c.chance(odds)) joinOrder(c, o, o.misfit ? "Nobody asked why the others turned you down." : "You passed their test.");
        else {
          l.flags.orderRefused = 1;
          c.log(`${o.name} turned you down. Try again next year${ordersOf(w.id).some((x) => x.misfit) ? ", or go where the turned-down go" : ""}.`, "bad");
        }
      },
    };
  };
  if (!mine) for (const o of ordersOf(w.id)) if (!o.exam || (o.misfit && l.flags.orderRefused)) list.push(join(o));
  if (w.id === "grimoire" && !orderDef(l.order?.id)?.exam)
    list.push({
      id: "knight-exam",
      group: "path",
      label: "Sit the knight exam",
      blurb: "Three trials before the captains: a casting, a duel with an examiner, and their questions. Each squad bids for the ones it wants; if none does, the squad of the turned-down might. Once a year, from 15.",
      cost: 2,
      can: () => examCan(c),
      run: (c) => sitExam(c),
    });
  if (mine && l.order) {
    const o = mine;
    const odds = ORDER_ODDS(statOf(c, o));
    list.push({
      id: "order-serve",
      group: "path",
      label: `${o.serve}, about ${Math.round(odds * 100)}%`,
      blurb: `Serve ${o.name}: merit toward your next rank, more if it goes well. Once a year.`,
      cost: 1,
      can: () => (l.flags.orderServed === year(c) ? "Once a year: again next year" : true),
      run: (c) => {
        l.flags.orderServed = year(c);
        if (c.chance(odds)) {
          c.log(`${o.serve}: it went well.`, "good");
          addMerit(c, 3, learnMove);
          if (o.exam && c.chance(0.3)) writePage(c, "You did the squad proud.");
        } else {
          c.log(`${o.serve}: it went badly, but you showed up.`, "bad");
          addMerit(c, 1, learnMove);
        }
      },
    });
    if (l.order.rank === 3)
      list.push({
        id: "order-head",
        group: "path",
        label: `Challenge the ${rankName(o, 4).toLowerCase()} of ${o.name}`,
        blurb: `A formal duel for the seat, before the whole order. The ${rankName(o, 4).toLowerCase()} is at your match or a little above, and fights for their place. Win and the seat is yours; lose and you can ask again next year.`,
        cost: 2,
        can: () => headReady(c),
        run: (c) => {
          l.flags.headTry = year(c);
          const head = c.foe(Math.min(10, c.tier() + 1), undefined, `the ${rankName(o, 4).toLowerCase()} of ${o.name}`);
          riseTo(head, c.rating() * (HEAD_RISE[0] + c.rand() * (HEAD_RISE[1] - HEAD_RISE[0])));
          head.phase2 = { note: "The head of the order stops testing you and fights for the seat.", heal: 30, boost: 1.15 };
          const rep = c.fight(head, { lethal: 0.05, formal: true, scenario: { kind: "boss" }, title: `For the seat of ${o.name}` });
          if (rep.won && l.order) {
            l.order.rank = 4;
            l.renown = Math.min(100, l.renown + 20);
            c.log(`You took the seat. You're the ${rankName(o, 4).toLowerCase()} of ${o.name} now.`, "power");
            writePage(c, "You took the seat of your squad.");
          } else if (!rep.won) c.log(`The ${rankName(o, 4).toLowerCase()} keeps the seat. Next year, then.`, "bad");
        },
      });
    list.push({
      id: "order-leave",
      group: "path",
      label: `Leave ${o.name}`,
      blurb: `Hand back your ${rankName(o, l.order.rank).toLowerCase()}'s place. You keep what it taught you, but not its edge, and the merit is gone.`,
      cost: 0,
      run: (c) => {
        delete l.order;
        c.log(`You left ${o.name}.`, "bad");
      },
    });
  }
  return list;
}
