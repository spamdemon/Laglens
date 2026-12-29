// Kakusei Life 0.38 UI: the People tab's "The cast" (縁) view.
// - Your world's forty, laid out on its timeline era by era: who you've met (in this life or any), who's around
//   in your year, who lived before your time and who isn't born yet.
// - Someone you've never met shows only as "someone of" their era; someone around now gives a hint of who they are.
// - Someone you've met shows their power, how it grows, how far it goes, and their place in history.
// - The count: met in this world, and across the soul's lives out of all four hundred.
import type { Life } from "../life/core";
import { eraOf, tierName, world } from "../life/engine";
import type { Legacy } from "../life/legacy";
import { CAST40, OLD_CAST_POWERS, MEET_AGE, growthText, lifeEnd, metThisLife, rosterOf, type Rostered } from "../life/cast40";

const SEAL: Record<string, string> = { proud: "傲", craven: "怯", cunning: "智", cruel: "酷", honourable: "義", reckless: "勇", calm: "静", greedy: "欲", zealous: "信", kind: "仁" };
/** Every one of the four hundred, by id. */
export const ALL_CAST = new Set([...CAST40.map((m) => m.id), ...Object.keys(OLD_CAST_POWERS)]);

export function castCounts(life: Life, legacy: Legacy) {
  const ever = new Set([...(legacy.castMet ?? []), ...metThisLife(life)].filter((id) => ALL_CAST.has(id)));
  const here = rosterOf(life.world).filter((m) => ever.has(m.id)).length;
  return { ever, here, all: ever.size };
}

type Where = "met" | "known" | "now" | "young" | "past" | "unborn" | "any";

function whereOf(life: Life, m: Rostered, ever: Set<string>): Where {
  const year = life.birthYear + life.age;
  if (life.people.some((p) => p.cast === m.id) || life.flags[`met:${m.id}`] !== undefined || life.flags[`cast:${m.id}`] !== undefined) return "met";
  if (ever.has(m.id)) return "known";
  if (m.born === undefined) return "any";
  if (year < m.born) return "unborn";
  if (year >= m.born + lifeEnd(m)) return "past";
  return year < m.born + MEET_AGE ? "young" : "now";
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** The ones you don't know and can't meet now, folded into one line per era. */
const FOLD: [Where, string, string][] = [
  ["past", "lived before your time", "lived before your time"],
  ["young", "is a child now", "are children now"],
  ["unborn", "isn't born yet", "aren't born yet"],
];

const WHERE: Record<Where, string> = {
  met: "Met in this life",
  known: "Met in another life",
  now: "Around now",
  young: "A child now",
  past: "Before your time",
  unborn: "Not born yet",
  any: "In any age",
};

function CastRow(props: { life: Life; m: Rostered; where: Where; eraName: string }) {
  const { life, m, where } = props;
  const w = world(life.world);
  const shown = where === "met" || where === "known";
  const p = life.people.find((x) => x.cast === m.id);
  const fate = m.fate && life.flags[`fate:${m.id}`];
  const saved = life.flags[`saved:${m.id}`];
  if (!shown)
    return (
      <li className={`life-cast-row unknown ${where}`} aria-label={`Someone ${where === "any" ? "you haven't met" : `of ${props.eraName}`}: ${WHERE[where]}`}>
        <span className="life-cast-seal" lang="ja" aria-hidden>
          ？
        </span>
        <div>
          <strong>{where === "any" ? "Someone you haven't met" : "Someone around now"}</strong>
          {where === "now" && <div className="faint life-cast-hint">Word goes round of {m.note}.</div>}
        </div>
      </li>
    );
  return (
    <li className={`life-cast-row ${where} ${p && !p.alive ? "gone" : ""}`} aria-label={m.name}>
      <span className="life-cast-seal" lang="ja" title={m.nature} aria-hidden>
        {SEAL[m.nature] ?? "縁"}
      </span>
      <div>
        <strong>{m.name}</strong>
        <span className="faint">
          {" "}
          · {m.nature} · {WHERE[where]}
          {p ? ` · ${p.alive ? `age ${p.age}` : "died"}` : m.born !== undefined ? ` · born ${m.born}` : ""}
        </span>
        <div className="life-cast-power">
          <b>{m.power}</b>: {m.does}.
        </div>
        <div className="faint">{cap(m.note)}.</div>
        <div className="life-cast-grow">
          <span>{cap(growthText(m))}</span>
          {p?.alive && p.tier ? <span>now {tierName(w, p.tier)}</span> : null}
          <span>at most {tierName(w, m.peak)}</span>
        </div>
        {fate && <div className={saved ? "life-cast-fate saved" : "life-cast-fate"}>{saved ? `History said they ${m.fate!.how}, at ${m.fate!.age}. You stood with them, and history waits.` : `History: they ${m.fate!.how}, at ${m.fate!.age}.`}</div>}
      </div>
    </li>
  );
}

export function CastRoster(props: { life: Life; legacy: Legacy }) {
  const { life } = props;
  const w = world(life.world);
  const { ever, here, all } = castCounts(life, props.legacy);
  const roster = rosterOf(life.world);
  const year = life.birthYear + life.age;
  const nowEra = eraOf(w, year);
  const eras = w.eras.map((e, i) => ({ e, to: w.eras[i + 1]?.from ?? Infinity }));
  return (
    <div className="life-cast">
      <p className="life-cast-count">
        <span className="life-cast-seal big" lang="ja" aria-hidden>
          縁
        </span>
        <span>
          <strong>
            Met {here} of {roster.length} in {w.name}
          </strong>
          <span className="faint">
            {" "}
            · {all} of {ALL_CAST.size} across your lives · year {year}, {nowEra.name}
          </span>
        </span>
      </p>
      <p className="faint life-cast-lede">
        Forty people belong to {w.name}'s story. Most live in their own years of its history: you meet them only if your life crosses theirs, and some have a fate waiting unless someone stands with them. Three turn up in any age.
      </p>
      {eras.map(({ e, to }) => {
        const members = roster.filter((m) => m.born !== undefined && m.born >= e.from && m.born < to);
        if (!members.length) return null;
        const rows = members.map((m) => ({ m, where: whereOf(life, m, ever) }));
        const folded = FOLD.map(([k, one, many]) => ({ k, n: rows.filter((r) => r.where === k).length, one, many })).filter((f) => f.n);
        return (
          <section key={e.name} className={`life-cast-era ${e === nowEra ? "now" : ""}`} aria-label={e.name}>
            <h4>
              {cap(e.name)} <span className="faint">({e.from}{to === Infinity ? " on" : `–${to}`}){e === nowEra ? " · your era" : ""}</span>
            </h4>
            {rows.some((r) => !FOLD.some(([k]) => k === r.where)) && (
              <ul className="life-cast-list">
                {rows
                  .filter((r) => !FOLD.some(([k]) => k === r.where))
                  .map(({ m, where }) => (
                    <CastRow key={m.id} life={life} m={m} where={where} eraName={e.name} />
                  ))}
              </ul>
            )}
            {folded.length > 0 && (
              <p className="life-cast-fold faint">
                <span lang="ja" aria-hidden>
                  {"？".repeat(Math.min(12, folded.reduce((a, f) => a + f.n, 0)))}
                </span>{" "}
                {folded.map((f) => `${f.n} ${f.n === 1 ? f.one : f.many}`).join(", ")}
              </p>
            )}
          </section>
        );
      })}
      <section className="life-cast-era" aria-label="In any age">
        <h4>
          In any age <span className="faint">(the three of 0.32, who turn up whatever year you live)</span>
        </h4>
        <ul className="life-cast-list">
          {roster
            .filter((m) => m.born === undefined)
            .map((m) => (
              <CastRow key={m.id} life={life} m={m} where={whereOf(life, m, ever)} eraName="any age" />
            ))}
        </ul>
      </section>
    </div>
  );
}
