// Kakusei Life: teachers. A rare skill only goes so far by practice alone;
// past that you need someone who has mastered it: a teacher you meet, a
// trainer in town, or a master you go looking for and pay.
// Plain TypeScript with `.ts` imports only, so `node --test` can run it.

import { clamp, RARITY_NAME, type ActionDef, type Ctx, type Life, type Person, type Rarity } from "./core.ts";
import { ABILITIES, abilityDef, raceOk, rarityIndex, soloCap } from "./skills.ts";
import { placeOf, TEACH_PRICE } from "./places.ts";
import { gainAb, ownLv, xpAb } from "./systems.ts";

/** How far a town trainer can take you in a skill they teach. */
export const TRAINER_TO = 7;

/** How strong a master of a skill of this rarity is, as a tier. */
const MASTER_TIER: Record<Rarity, number> = { common: 3, uncommon: 4, rare: 6, epic: 7, legendary: 8, mythic: 10, unique: 10 };

/** The level this teacher can take you to in the skills they have. */
export const teachTo = (p: Person) => p.teaches ?? clamp((p.tier ?? 3) + 3, 5, 10);

/** Someone alive who has this skill and will teach it. */
export const knows = (p: Person, id: string) => p.alive && p.role === "mentor" && !!p.abilities?.includes(id);

/** Everyone alive who can teach you this skill, best first. */
export const teachersOf = (l: Life, id: string) => l.people.filter((p) => knows(p, id)).sort((a, b) => teachTo(b) - teachTo(a));

/** A skill can be taught at all: unique powers can't be explained to anyone. */
export const teachable = (id: string) => {
  const d = abilityDef(id);
  return !!d && d.kind === "skill" && d.rarity !== "unique" && !!d.train;
};

/** Skills a new teacher of this tier has mastered: one to three, the rarest only for the strongest. */
export function teacherSkills(c: Ctx, tier: number): string[] {
  const top = clamp(Math.floor(tier / 2), 1, 5);
  const pool = ABILITIES.filter(
    (d) =>
      teachable(d.id) &&
      rarityIndex(d.rarity) >= 1 &&
      rarityIndex(d.rarity) <= top &&
      d.from.some((f) => f === "mentor" || f === "book" || f === "trainer") &&
      (!d.worlds || d.worlds.includes(c.w.id)) &&
      raceOk(c.l, d),
  );
  const out: string[] = [];
  const n = c.int(1, tier >= 6 ? 3 : 2);
  for (let i = 0; out.length < n && i < n * 4 && pool.length; i++) {
    const d = c.pick(pool);
    if (!out.includes(d.id)) out.push(d.id);
  }
  return out;
}

/** What a teacher's note on the People tab says they can teach. */
export function teachNote(p: Person): string {
  const names = (p.abilities ?? []).map((id) => abilityDef(id)?.name).filter(Boolean);
  return names.length ? `teaches ${names.join(", ")} to level ${teachTo(p)}` : "";
}

/** Lessons with your teachers, and looking for a master of a skill you've taken as far as you can alone. */
export function teachActions(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  const old = (a: number) => (l.age >= a ? true : `From age ${a}`);
  const afford = (n: number) => (l.money >= n ? true : `Needs ${n} ${w.currency}`);
  for (const p of l.people) {
    if (!p.alive || p.role !== "mentor" || !p.abilities?.length) continue;
    const fee = p.fee ?? 0;
    const cost = fee ? ` (${fee} ${w.currency})` : "";
    for (const id of p.abilities) {
      const d = abilityDef(id);
      if (!d) continue;
      const lv = ownLv(l, id);
      if (!lv) {
        list.push({
          id: `learnfrom:${p.id}:${id}`,
          group: "skills",
          label: `Learn ${d.name} from ${p.name}${fee ? ` (${fee * 2} ${w.currency})` : ""}`,
          blurb: `${RARITY_NAME[d.rarity]} skill. ${d.combat} ${d.life} Catch: ${d.limit}`,
          cost: 1,
          can: () => {
            const o = old(8);
            if (o !== true) return o;
            if (!raceOk(l, d)) return "Your people can't learn this";
            return afford(fee * 2);
          },
          run: (c) => {
            l.money -= fee * 2;
            const q = l.people.find((x) => x.id === p.id)!;
            q.bond = clamp(q.bond + 3);
            gainAb(c, id, `${q.name} taught you.`);
          },
        });
        continue;
      }
      if (lv >= 10) continue;
      const to = teachTo(p);
      list.push({
        id: `lesson:${p.id}:${id}`,
        group: "skills",
        label: `Lesson in ${d.name} with ${p.name}${cost}`,
        blurb: `${p.name} can take your ${d.name} to level ${to}. ${d.train ?? ""}`.trim(),
        cost: 1,
        can: () => {
          const o = old(6);
          if (o !== true) return o;
          if (lv >= to) return `${p.name} can't take you past level ${to}`;
          return afford(fee);
        },
        run: (c) => {
          l.money -= fee;
          const q = l.people.find((x) => x.id === p.id)!;
          q.bond = clamp(q.bond + 3);
          const before = ownLv(l, id);
          xpAb(c, id, (30 + l.stats.mind / 10) * (1 + q.bond / 200), to);
          const now = ownLv(l, id);
          c.log(now > before ? `${q.name} taught you ${d.name}: level ${now}.` : `${q.name} drilled you in ${d.name}.`);
        },
      });
    }
  }
  // Looking for a master: for each skill stuck at what practice alone can do, with nobody to teach it.
  for (const o of l.abilities) {
    if (!teachable(o.id) || o.lv >= 10 || o.lv < soloCap(l, o.id)) continue;
    if (teachersOf(l, o.id).some((p) => teachTo(p) > o.lv)) continue;
    const d = abilityDef(o.id)!;
    const price = Math.round(TEACH_PRICE[d.rarity] / 4);
    const here = placeOf(l);
    list.push({
      id: `master:${o.id}`,
      group: "skills",
      label: `Look for a master of ${d.name} (${price} ${w.currency})`,
      blurb: `Practice alone won't take ${d.name} past level ${soloCap(l, o.id)}. Ask around for someone who has mastered it: the fee covers travel and introductions. Bigger towns, renown and a trainer nearby make it likelier.`,
      cost: 1,
      can: () => {
        const a = old(12);
        if (a !== true) return a;
        if (c.flag(`sought:${o.id}`) === c.year) return "Already asked around this year";
        return afford(price);
      },
      run: (c) => {
        c.setFlag(`sought:${o.id}`, c.year);
        l.money -= price;
        const odds = clamp(0.45 + l.renown / 400 + (here.services.includes("trainer") ? 0.15 : 0) - rarityIndex(d.rarity) * 0.05, 0.1, 0.9);
        if (!c.chance(odds)) {
          c.log(`Nobody you asked had mastered ${d.name}. Try again next year, somewhere bigger.`);
          return;
        }
        const tier = Math.max(MASTER_TIER[d.rarity], Math.min(10, c.tier() + 1));
        const fee = Math.round(TEACH_PRICE[d.rarity] / 8);
        const extra = teacherSkills(c, tier).filter((x) => x !== o.id).slice(0, 1);
        const m = c.addPerson("mentor", { age: c.int(40, 95), bond: 35, tier, teaches: 10, fee, abilities: [o.id, ...extra], note: `master of ${d.name}` });
        c.log(`You found ${m.name}, who has mastered ${d.name}. Lessons are ${fee} ${w.currency} each.`, "good");
      },
    });
  }
  return list;
}
