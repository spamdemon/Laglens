// Kakusei Life's balance bot (since 0.34). It plays the same careful life for every people of every world: trains
// most years, fights when it's healthy, takes forms when they open, and never uses God's hand. Then it reports how
// strong each people got and how many lived, so a people that grows far past the rest (or falls far behind) shows.
//
//   node scripts/life-balance.mjs [lives per people] [years] [seed]
//
// Numbers are the median universal power at ages 25, 40 and 60 as a share of the humans of the same world (1.00 is
// as strong as a human there), and how many of the lives were still alive at the end.
import { act, actions, ageUp, newLife, universal } from "../src/life/engine.ts";
import { WORLDS } from "../src/life/worlds/index.ts";
import { growthOf } from "../src/life/mult.ts";
import { formsOf } from "../src/life/forms.ts";
import { dice, settle } from "./life-bughunt.mjs";

const AGES = [25, 40, 60];
const quiet = { note: () => {}, steps: 0 };
const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** A careful life: train first, then fight when healthy, take a form or an awakening when one opens. */
function careful(l, r) {
  let steps = 0;
  while (l.alive && steps++ < 12) {
    l = settle(quiet, l, r, {});
    if (!l.alive) break;
    const can = actions(l).filter((a) => a.can === true && a.cost > 0);
    if (!can.length) break;
    const form = can.find((a) => /^(form:|evolve|awaken|race:)/.test(a.id));
    const train = can.filter((a) => /^train-/.test(a.id));
    const fight = can.filter((a) => /^(fight|hunt|duel|spar)/.test(a.id));
    const rest = can.find((a) => a.id === "rest" || a.id === "heal");
    const hurt = l.stats.health < 45;
    const a = form ?? (hurt && rest ? rest : r() < 0.7 && train.length ? train[Math.floor(r() * train.length)] : fight.length && !hurt ? fight[Math.floor(r() * fight.length)] : can[Math.floor(r() * can.length)]);
    l = act(l, a.id).life;
  }
  return settle(quiet, l, r, {});
}

export function balance({ lives = 8, years = 60, seed = 34 } = {}) {
  const r = dice(seed);
  const rows = [];
  for (const w of WORLDS)
    for (const race of w.races) {
      const at = AGES.map(() => []);
      let alive = 0;
      const growth = [];
      /** Lives that had taken a first form, and a second, by 40. */
      const formed = [0, 0];
      for (let i = 0; i < lives; i++) {
        let l = newLife({ world: w.id, seed: Math.floor(r() * 2 ** 31), start: "custom", race: `${w.id}:${race.id}`, picks: [], mainline: true }).life;
        for (let y = 0; y < years && l.alive; y++) {
          l = careful(l, r);
          if (!l.alive) break;
          l = settle(quiet, { ...l, pending: l.pending }, r, {});
          if (!l.alive) break;
          l = ageUp(l).life;
          const k = AGES.indexOf(l.age);
          if (k >= 0 && l.alive) at[k].push(universal(l));
          if (l.age === 40 && l.alive) {
            const top = Math.max(0, ...formsOf(l).map((f) => f.stage));
            if (top >= 1) formed[0]++;
            if (top >= 2) formed[1]++;
          }
        }
        if (l.alive) {
          alive++;
          growth.push(growthOf(l).people);
        }
      }
      rows.push({ key: `${w.id}/${race.id}`, name: race.name, med: at.map(median), alive, lives, people: median(growth), formed, at40: at[1].length });
    }
  // Worlds differ in scale on purpose (the worlds are ranked by power), so each people is measured against the humans
  // of its own world (or its world's middle, where there are no humans).
  const base = (world, k) => {
    const human = rows.find((x) => x.key === `${world}/human` || x.key === `${world}/living`);
    return human?.med[k] || median(rows.filter((x) => x.key.startsWith(`${world}/`)).map((x) => x.med[k]).filter((v) => v > 0));
  };
  return rows.map((x) => ({ ...x, share: x.med.map((v, k) => (base(x.key.split("/")[0], k) ? v / base(x.key.split("/")[0], k) : 0)) }));
}

export function balanceReport(rows) {
  const out = [`Kakusei Life balance: ${rows.length} peoples, ${rows[0]?.lives ?? 0} lives each. Power as a share of the same world's humans at ${AGES.join(", ")}; alive at the end.`];
  for (const x of [...rows].sort((a, b) => b.share[1] - a.share[1]))
    out.push(`  ${x.key.padEnd(18)} ${x.share.map((s) => s.toFixed(2).padStart(5)).join(" ")}   alive ${x.alive}/${x.lives}   people ×${x.people.toFixed(2)}   forms by 40: ${x.formed[0]}/${x.at40} first, ${x.formed[1]}/${x.at40} second`);
  return out.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [lives, years, seed] = process.argv.slice(2).map(Number);
  console.log(balanceReport(balance({ lives: lives || 8, years: years || 60, seed: seed || 34 })));
}
