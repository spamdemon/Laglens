import { WORLDS } from "../src/life/worlds/index.ts";
import { FORMS, formFits } from "../src/life/forms.ts";
import { peopleGrowth } from "../src/life/mult.ts";
import { BLOODS } from "../src/life/races.ts";
import { abilityDef } from "../src/life/skills.ts";
const fxScore = (fx = {}) => Object.entries(fx).reduce((n, [k, v]) => n + (typeof v === "number" ? Math.abs(v) * (k === "rally" || k === "ward" || k === "mend" ? 0.03 : k === "presence" || k === "sense" ? 0.5 : 1) : typeof v === "boolean" ? 0.05 : 0), 0);
const rows = [];
for (const w of WORLDS) for (const r of w.races ?? []) {
  const l = { world: w.id, race: r.id };
  const g = peopleGrowth(l);
  const fs = FORMS.filter((f) => formFits(l, f));
  const by = [1, 2, 3].map((s) => fs.filter((f) => f.stage === s));
  const blood = BLOODS[`${w.id}/${r.id}`] ?? BLOODS[`*/${r.id}`];
  const gift = abilityDef(blood?.gift ?? "human-spark");
  rows.push({ key: `${w.id}/${r.id}`, name: r.name, x: g.x, surge: g.surge, forms: by.map((b) => b.length).join("/"), f1: Math.max(0, ...by[0].map((f) => fxScore(f.fx))).toFixed(2), f2: Math.max(0, ...by[1].map((f) => fxScore(f.fx))).toFixed(2), f3: Math.max(0, ...by[2].map((f) => fxScore(f.fx))).toFixed(2), gift: gift?.id ?? "-", giftFx: fxScore(gift?.fx).toFixed(2), odds: r.odds ?? r.weight ?? "" });
}
console.table(rows);
console.log(Object.keys(WORLDS[0]).join(" "), Object.keys(WORLDS[0].races?.[0] ?? {}).join(" "));
