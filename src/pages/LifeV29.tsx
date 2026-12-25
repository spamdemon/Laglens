// Kakusei Life 0.29 UI: the Curses view on the Gods tab, beside the Spellbook.
// Each curse on you is a card with its seal and an incense stick that burns
// down the years left; under them, the register of what every god lays on
// those who lose to them, and the curses you've already ended.
import type { Life } from "../life/core";
import { type ActionView } from "../life/engine";
import { GODS, PANTHEONS } from "../life/skills-divine";
import { abilityDef } from "../life/skills";
import { breakOdds, CURSES, curseDef, cursesOf, isGodCurse, skillLv, type CurseDef } from "../life/curses";

const SEV = (n: number) => "●".repeat(n) + "○".repeat(5 - n);
const byName = (id: string) => (id === "mortal" ? "a curse-caster" : (GODS.find((g) => g.id === id)?.name ?? id));

/** The curses on you, with a way to break each; the register of every god's curse; the ones you've ended. */
export function CursesView(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, all } = props;
  const on = cursesOf(life);
  const ended = life.cursesEnded ?? [];
  return (
    <div className="life-curses">
      <p className="sub">
        Lose to a god and live, and the god curses you from their own myth. Live it through, or break free; either way it leaves you a skill, and the worse the curse the
        better the skill. Breaking free leaves it at twice the level. A god's curse is harder to break than a mortal curse-caster's, and leaves a rarer skill.
      </p>
      {on.length === 0 ? (
        <p className="faint">No curse on you.</p>
      ) : (
        <ul className="life-curse-list" aria-label="Curses on you">
          {on.map((x) => {
            const d = curseDef(x.id);
            if (!d) return null;
            const a = all.find((v) => v.id === `curse:break:${d.id}`);
            const total = x.left + (life.age - x.since);
            const burnt = total > 0 ? (life.age - x.since) / total : 0;
            const sk = abilityDef(d.skill);
            const test = !d.trial && !["name", "giveback", "people"].includes(d.help ?? "") && d.id !== "eye";
            return (
              <li key={x.id} className={`life-curse ${isGodCurse(d) ? "god" : "mortal"}`}>
                <span className="life-curse-seal" lang="ja" aria-hidden>
                  {d.jp}
                </span>
                <div>
                  <strong>{d.name}</strong>{" "}
                  <span className="faint">
                    · from {byName(x.by)} at {x.since} · severity <span aria-label={`${d.sev} of 5`}>{SEV(d.sev)}</span>
                  </span>
                  <p>{d.bite}</p>
                  <p className="faint">{d.myth}</p>
                  <p className="faint">
                    To break it: {d.breakWay[0].toLowerCase() + d.breakWay.slice(1)}
                    {test ? ` About ${Math.round(breakOdds(life, d, x) * 100)}% now.` : ""}
                    {x.tries ? ` Tried ${x.tries} ${x.tries === 1 ? "time" : "times"}.` : ""}
                    {x.n !== undefined ? ` Pieces found: ${x.n} of 14.` : ""}
                  </p>
                  <p className="faint">
                    Leaves you {sk?.name}: level {skillLv(d, "broke")} if you break it, level {skillLv(d, "lived")} if you live it through.
                  </p>
                </div>
                <div className="life-curse-side">
                  <div className="life-incense" role="img" aria-label={`${x.left} ${x.left === 1 ? "year" : "years"} left to live it through`}>
                    <span className="life-incense-stick" style={{ height: `${Math.round((1 - burnt) * 100)}%` }} />
                    <span className="life-incense-ash" style={{ height: `${Math.round(burnt * 100)}%` }} />
                  </div>
                  <span className="life-curse-left">{x.left} y</span>
                  {a && (
                    <button className="btn small danger" disabled={a.can !== true} title={a.can === true ? a.blurb : String(a.can)} aria-label={a.label} onClick={() => props.onAct(a.id)}>
                      Break · {a.cost} AP
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {ended.length > 0 && (
        <section className="life-curse-ended">
          <h4>Curses you ended</h4>
          <ul>
            {ended
              .slice()
              .reverse()
              .map((e, i) => {
                const d = curseDef(e.id);
                return (
                  <li key={`${e.id}-${i}`}>
                    <span lang="ja" aria-hidden>
                      {d?.jp}
                    </span>{" "}
                    {d?.name}: {e.how === "broke" ? "broken" : "lived through"} at {e.age}
                    {d ? `, left ${abilityDef(d.skill)?.name}` : ""}.
                  </li>
                );
              })}
          </ul>
        </section>
      )}
      <Register life={life} />
    </div>
  );
}

/** What each god lays on those who lose to them, by pantheon, and the curse-casters' curses. */
function Register(props: { life: Life }) {
  const groups: { name: string; list: CurseDef[] }[] = (Object.keys(PANTHEONS) as (keyof typeof PANTHEONS)[]).map((p) => ({
    name: PANTHEONS[p].name,
    list: CURSES.filter((d) => isGodCurse(d) && GODS.some((g) => g.pantheon === p && d.by[0] === g.id)),
  }));
  groups.push({ name: "Curse-casters", list: CURSES.filter((d) => !isGodCurse(d)) });
  return (
    <section className="life-curse-register" aria-label="The register of curses">
      <h4>
        The register{" "}
        <span lang="ja" aria-hidden>
          祟帳
        </span>
      </h4>
      <p className="faint">What each god lays on those who lose to them. Read it before you challenge one.</p>
      {groups.map((g) => (
        <div key={g.name} className="life-curse-group">
          <h5>{g.name}</h5>
          <ul>
            {g.list.map((d) => (
              <li key={d.id} className={cursesOf(props.life).some((x) => x.id === d.id) ? "on" : ""}>
                <span className="life-curse-mini" lang="ja" aria-hidden>
                  {d.jp}
                </span>
                <span>
                  <b>{d.name}</b> <span className="faint">· {d.by.map(byName).join(", ")} · {SEV(d.sev)} · {d.years} years · leaves {abilityDef(d.skill)?.name}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
