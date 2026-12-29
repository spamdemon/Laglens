// Kakusei Life 0.39: the schools (流) of every world as abilities. 120 schools of five steps each (600 skills), and
// 60 secret arts, each fused from the last steps of two schools of one world. Their words come from their numbers
// (schools-kit.ts), so what a step says is what it does.
import type { AbilityDef } from "./skills.ts";
import type { WorldId } from "./core.ts";
import { CATCH_CLASH, STEP_NAMES, STEP_RARITY, WAY_COUNTER, catchWords, combatWords, fxWords, lifeWords, lxWords, secretFx, stepFx, type School, type Secret } from "./schools-kit.ts";
import { VALLEYS_SCHOOLS, VALLEYS_SECRETS } from "./schools/valleys.ts";
import { SHORE_SCHOOLS, SHORE_SECRETS } from "./schools/shore.ts";
import { SANDS_SCHOOLS, SANDS_SECRETS } from "./schools/sands.ts";
import { TENKA_SCHOOLS, TENKA_SECRETS } from "./schools/tenka.ts";
import { GREY_SCHOOLS, GREY_SECRETS } from "./schools/grey.ts";
import { LANTERN_SCHOOLS, LANTERN_SECRETS } from "./schools/lantern.ts";
import { CAPITAL_SCHOOLS, CAPITAL_SECRETS } from "./schools/capital.ts";
import { WILDS_SCHOOLS, WILDS_SECRETS } from "./schools/wilds.ts";
import { GRIMOIRE_SCHOOLS, GRIMOIRE_SECRETS } from "./schools/grimoire.ts";
import { HEROES_SCHOOLS, HEROES_SECRETS } from "./schools/heroes.ts";

export const SCHOOLS: School[] = [
  ...VALLEYS_SCHOOLS,
  ...SHORE_SCHOOLS,
  ...SANDS_SCHOOLS,
  ...TENKA_SCHOOLS,
  ...GREY_SCHOOLS,
  ...LANTERN_SCHOOLS,
  ...CAPITAL_SCHOOLS,
  ...WILDS_SCHOOLS,
  ...GRIMOIRE_SCHOOLS,
  ...HEROES_SCHOOLS,
];
export const SECRETS: Secret[] = [
  ...VALLEYS_SECRETS,
  ...SHORE_SECRETS,
  ...SANDS_SECRETS,
  ...TENKA_SECRETS,
  ...GREY_SECRETS,
  ...LANTERN_SECRETS,
  ...CAPITAL_SECRETS,
  ...WILDS_SECRETS,
  ...GRIMOIRE_SECRETS,
  ...HEROES_SECRETS,
];
export const STEPS = 5;
const SCHOOL_BY = new Map(SCHOOLS.map((s) => [s.id, s]));
export const schoolOf = (id: string) => SCHOOL_BY.get(id);
export const schoolsIn = (w: WorldId) => SCHOOLS.filter((s) => s.world === w);

/** The ability id of a school's step `n` (0 to 4). */
export const stepId = (s: School | string, n: number) => `sch-${typeof s === "string" ? s : s.id}-${n + 1}`;
/** Which school and step an ability id is, if it's a school step. */
export function stepOf(id: string): { school: School; n: number } | undefined {
  const m = /^sch-(.+)-([1-5])$/.exec(id);
  if (!m) return undefined;
  const school = SCHOOL_BY.get(m[1]);
  return school ? { school, n: Number(m[2]) - 1 } : undefined;
}
export const secretId = (s: Secret) => `secret-${s.id}`;
/** The school of a world that teaches a way. */
export const schoolByWay = (w: WorldId, way: School["way"]) => SCHOOLS.find((s) => s.world === w && s.way === way)!;

/** A catch that would cancel the way's own effect (kept out by the tests too). */
export const clashes = (s: School) => (CATCH_CLASH[s.catch] ?? []).includes(s.way);

function stepDef(s: School, n: number): AbilityDef {
  const f = stepFx(s.way, s.catch, n);
  const step = STEP_NAMES[s.world][n];
  return {
    id: stepId(s, n),
    name: `${s.name}: ${step}`,
    kind: "skill",
    rarity: STEP_RARITY[n],
    blurb: `${s.blurb} Step ${n + 1} of ${STEPS}${n === STEPS - 1 ? ", the last" : ""}.`,
    combat: combatWords(s.way, f.fx),
    life: `${s.life}: ${lifeWords(s.way, f.lx)}.`,
    limit: `${s.limit}: ${catchWords(s.catch, f)}.`,
    counter: WAY_COUNTER[s.way],
    fx: f.fx,
    lx: f.lx,
    ...(f.cost ? { cost: f.cost } : {}),
    from: ["school"],
    worlds: [s.world],
  };
}

function secretDef(x: Secret): AbilityDef {
  const f = secretFx(x.pair);
  const [a, b] = x.pair.map((w) => schoolByWay(x.world, w));
  return {
    id: secretId(x),
    name: x.name,
    kind: "skill",
    rarity: "mythic",
    blurb: `${x.blurb} A secret art of ${a.name} and ${b.name}.`,
    combat: fxWords(f.fx),
    life: `${a.life}, and ${b.life.charAt(0).toLowerCase()}${b.life.slice(1)}: ${lxWords(f.lx)}.`,
    limit: `${x.limit}: it costs ${f.cost!.stamina} stamina each fight.`,
    counter: WAY_COUNTER[x.pair[0]],
    fx: f.fx,
    lx: f.lx,
    cost: f.cost,
    from: ["school", "fusion"],
    worlds: [x.world],
  };
}

export const SCHOOL_ABILITIES: AbilityDef[] = [...SCHOOLS.flatMap((s) => Array.from({ length: STEPS }, (_, n) => stepDef(s, n))), ...SECRETS.map(secretDef)];
/** Each secret art fuses from the last steps of its two schools. */
export const SECRET_RECIPES = SECRETS.map((x) => {
  const [a, b] = x.pair.map((w) => schoolByWay(x.world, w));
  return { a: stepId(a, STEPS - 1), b: stepId(b, STEPS - 1), into: secretId(x) };
});
/** The secret art a school's last step goes into, and the school it pairs with. */
export function secretFor(s: School): { secret: Secret; partner: School } {
  const secret = SECRETS.find((x) => x.world === s.world && x.pair.includes(s.way))!;
  return { secret, partner: schoolByWay(s.world, secret.pair[0] === s.way ? secret.pair[1] : secret.pair[0]) };
}
