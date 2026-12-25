/**
 * The run report (since 0.33): what the playtest notes add so a run can be read almost whole. The start and how
 * the life was born, every multiplier on its power, its stats, its skills by kind, its people by role, every fight
 * by kind and how it went, how the world fought back, places, the Chronicle by kind, and a line for every tenth
 * year lived. Ids and counts only: no story text, no scene text, nobody's name.
 */
import type { Life } from "./core.ts";
import { rating, universal, world, yearOf } from "./engine.ts";
import { abilityDef } from "./skills.ts";
import { growthOf, peopleGrowth, SURGE_MAX } from "./mult.ts";
import { ceiling, rankOf } from "./universe.ts";
import { reckonView } from "./reckoning.ts";
import { challengeDef } from "./challenges.ts";
import { birthDef } from "./origins.ts";
import { teamMax, teamOf } from "./team.ts";
import { gradeOf } from "./elements.ts";

const n0 = (n: number) => Math.round(n).toLocaleString("en");
const x2 = (n: number) => `×${n.toFixed(2)}`;
const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
const count = <T>(list: T[], key: (x: T) => string) => {
  const m = new Map<string, number>();
  for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`);
};

export function runReport(l: Life): string[] {
  const w = world(l.world);
  const g = growthOf(l);
  const me = universal(l);
  const cap = ceiling(l.world);
  const v = reckonView(l);
  const t = l.tally ?? {};
  const out: string[] = [];

  // The start.
  const vows = (l.challenges ?? []).map((id) => challengeDef(id)?.name ?? id);
  out.push(
    `Start: ${l.start ?? "born"} in year ${l.birthYear} (now ${yearOf(l)}); origin ${l.origin || "ordinary"}; people ${l.race}; birth: ${l.birth ? `${l.birth} (${birthDef(l.birth)?.name ?? "?"})` : "as chance had it"}, at ${l.place ?? "?"}; challenges: ${vows.join(", ") || "none"}`,
  );

  // Power and every multiplier on it.
  out.push(
    `Power: ${n0(me)} on the one ladder (rank ${rankOf(me).name}), world rating ${n0(rating(l, w))}; world ceiling ${n0(cap.top)} (×${(me / Math.max(1, cap.top)).toFixed(2)} of it); best ${n0(l.best?.universal ?? 0)}`,
  );
  out.push(
    `Growth ${x2(g.total)}: people ${x2(g.people)}, breakthroughs ${x2(g.breaks)} (${l.flags.breaks ?? 0}), surges ${x2(g.surges)} (${l.flags.surges ?? 0} of ${SURGE_MAX}, ${x2(1 + peopleGrowth(l).surge)} each; brinks ${l.flags.brinks ?? 0}), forms ${x2(g.forms)}, arts ${x2(g.skills)}, fights ${x2(g.battle)}; potential ${l.potential.toFixed(2)}, talent ×${((l.flags.talent ?? 100) / 100).toFixed(2)}, foreign power ${n0(l.foreign ?? 0)}`,
  );

  // Stats and standing.
  const s = l.stats;
  out.push(
    `Stats: body ${n0(s.body)}, spirit ${n0(s.spirit)}, control ${n0(s.control)}, mind ${n0(s.mind)}, charm ${n0(s.charm)}, health ${n0(s.health)}, mood ${n0(s.mood)}; karma ${n0(l.karma ?? 0)}, renown ${n0(l.renown)}, money ${n0(l.money)} ${w.currency}; wounds ${(l.wounds ?? []).length}, conditions ${(l.conditions ?? []).length}`,
  );
  const open = Object.entries(l.elem ?? {})
    .filter(([, sc]) => (sc ?? 0) >= 25)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .map(([id, sc]) => `${id} ${n0(sc ?? 0)} (${gradeOf(sc ?? 0).name})`);
  out.push(`Elements: ${open.join(", ") || "none past Dormant"}`);

  // Skills by kind and the strongest.
  const abs = l.abilities ?? [];
  const top = [...abs].sort((a, b) => b.lv - a.lv).slice(0, 10).map((a) => `${a.id} ${a.lv}`);
  out.push(`Skills: ${abs.length} (${count(abs, (a) => abilityDef(a.id)?.kind ?? "?").join(", ") || "none"}); highest: ${top.join(", ") || "none"}; techniques ${l.techs.length}, spells ${(l.spells ?? []).length}`);

  // People by role, alive and gone.
  const alive = l.people.filter((p) => p.alive);
  const gone = l.people.length - alive.length;
  const kids = l.people.filter((p) => p.role === "child");
  out.push(
    `People: ${alive.length} alive (${count(alive, (p) => p.role).join(", ") || "nobody"}), ${gone} gone; team ${teamOf(l).length} of ${teamMax(l)}; bound to serve ${t.bound ?? 0}; children ${kids.length} (${kids.filter((p) => p.note === "taken in").length} taken in)`,
  );

  // Every fight by kind.
  const kinds = new Set(Object.keys(t).filter((k) => /^(won|lost|fled):/.test(k)).map((k) => k.split(":")[1]));
  const byKind = [...kinds]
    .map((k) => ({ k, won: t[`won:${k}`] ?? 0, lost: t[`lost:${k}`] ?? 0, fled: t[`fled:${k}`] ?? 0 }))
    .sort((a, b) => b.won + b.lost + b.fled - (a.won + a.lost + a.fled))
    .map((x) => `${x.k} ${x.won}-${x.lost}${x.fled ? `-${x.fled}` : ""}`);
  out.push(`Fights by kind (won-lost-fled, since 0.33): ${byKind.join(", ") || "none counted yet"}`);
  out.push(
    `Fight shape: close wins ${t.close ?? 0}, clean wins ${t.clean ?? 0}, health lost in all ${n0(t.hpLost ?? 0)}; win streak ${l.flags.streak ?? 0} (best ${l.flags.bestStreak ?? 0}); overreached ${t.overreach ?? 0} time${t.overreach === 1 ? "" : "s"}`,
  );

  // How the world fought back.
  const wr = v.wrath.map((p) => `${p.id} (${p.slain} slain, came ${p.won + p.lost}: ${p.won}-${p.lost}, ${pct(p.odds)} now${p.quiet ? `, quiet ${p.quiet}` : ""})`);
  out.push(`Wrath: ${wr.join("; ") || "no pantheon after you"}; gods ${x2(v.wary)} warier`);
  out.push(
    `Struck first by a god: ${v.strike.won}-${v.strike.lost} (${pct(v.strike.odds)} now, line ${n0(v.strike.line)}); sensed from beyond: ${v.sensed.won}-${v.sensed.lost} (rings out at ${v.sensed.score}${v.sensed.why.length ? `: ${v.sensed.why.join(", ")}` : ""}; ${pct(v.sensed.odds)} now); challengers: ${v.drawn.won}-${v.drawn.lost} (${pct(v.drawn.odds)} now); veiled ${v.veil ? "yes" : "no"}`,
  );

  // Places and the Chronicle.
  out.push(
    `Places: at ${l.place ?? "?"}; found ${(l.found ?? []).filter((f) => f.startsWith("place:")).length} hidden places, ${(l.found ?? []).filter((f) => f.startsWith("spot:")).length} map spots; worlds unmade ${Object.keys(l.flags).filter((k) => k.startsWith("unmade:")).length}`,
  );
  out.push(`Chronicle: ${count(l.chron ?? [], (e) => e.kind).join(", ") || "empty"}`);

  // A line for every tenth year lived.
  const hist = l.hist ?? [];
  if (hist.length) {
    out.push(`History (every 10 years lived; lived/age: power rank, money, renown, won-lost, skills, moves, people, team, health, karma):`);
    for (const h of hist)
      out.push(`  ${h.lived}/${h.age}: ${n0(h.power)} ${h.rank}, ${n0(h.money)}, ${n0(h.renown)}, ${h.wins}-${h.losses}, ${h.skills}, ${h.moves}, ${h.people}, ${h.team}, ${n0(h.health)}, ${n0(h.karma)}`);
  } else out.push("History: not yet ten years counted (counted since 0.33)");
  return out;
}
