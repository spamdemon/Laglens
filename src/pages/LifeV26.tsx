// Kakusei Life, 0.26: power by multiplying, talent, sensing, rivals, and each
// world's own time and stories. The seals: 倍 (multiply), 感 (sense), 時 (time).
import type { Life, World } from "../life/core";
import { BREAK_MULT, breakNeed, growthOf, peopleGrowth, times } from "../life/mult";
import { metres, reach, rivalPower, rivalTrait, senseRadius, sensed, townRadius } from "../life/rivals";
import { SCENARIOS, scenarioPart, TIME_FLOW } from "../life/worldways";
import { talentName } from "../life/spin";
import { artsOf } from "../life/arts";
import { placeOf } from "../life/places";
import { rating } from "../life/engine";

/** The multiplier stack: everything that multiplies your power, and the bar to the next breakthrough. */
export function GrowthCard(props: { life: Life; w: World }) {
  const { life, w } = props;
  const g = growthOf(life);
  const breaks = life.flags.breaks ?? 0;
  const bar = life.flags.breakBar ?? 0;
  const need = breakNeed(breaks);
  const talent = life.flags.talent ?? 100;
  const parts: [string, number, string][] = [
    ["People", g.people, "Your people's own growth."],
    [`Breaks ${breaks}`, g.breaks, `${breaks} breakthrough${breaks === 1 ? "" : "s"}, each ${times(BREAK_MULT[w.id])}.`],
    [`Surges ${life.flags.surges ?? 0}`, g.surges, "Coming back from the brink of death makes you stronger, a little each time."],
    ["Form", g.forms, "A people's evolved form."],
    ["Arts", g.skills, "Arts that multiply power, stronger as they level."],
    [`Battle ${life.flags.forged ?? 0}`, g.battle, "Fights that forge you: winning against stronger foes or bosses (×1.03 each), devouring the strong (up to ×4), and moves awakened at mastery 10 (×1.04 each)."],
  ];
  const r = senseRadius(life);
  const town = townRadius(life);
  return (
    <section className="life-growth" aria-label="Growth">
      <div className="life-growth-head">
        <span className="life-growth-seal" lang="ja" aria-hidden>
          倍
        </span>
        <div>
          <span className="life-label">Growth</span>
          <strong className="life-growth-total">{times(g.total)}</strong>
        </div>
        <span className="faint life-growth-talent" title="Talent multiplies what training gives.">
          {talentName(talent)}
          <br />
          talent {times(talent / 100)}
        </span>
      </div>
      <ul className="life-growth-stack">
        {parts.map(([name, x, why]) => (
          <li key={name} className={x > 1.0001 ? "on" : ""} title={why}>
            <span>{name}</span>
            <b>{times(x)}</b>
          </li>
        ))}
      </ul>
      <div className="life-growth-bar" title={`Each breakthrough multiplies your power ${times(BREAK_MULT[w.id])}. Half of all training from 13 fills the bar, and all of it once a stat tops out.`}>
        <span>Next breakthrough</span>
        <div className="life-bar-track" role="meter" aria-label="Next breakthrough" aria-valuemin={0} aria-valuemax={need} aria-valuenow={Math.round(bar)}>
          <div className="life-bar-fill power" style={{ width: `${Math.min(100, (bar / need) * 100)}%` }} />
        </div>
        <b>
          {Math.round(bar)}/{need}
        </b>
      </div>
      {peopleGrowth(life).why && <p className="faint life-growth-why">{peopleGrowth(life).why}</p>}
      <div className="life-sense" aria-label="Sensing">
        <span className="life-sense-seal" lang="ja" aria-hidden>
          感
        </span>
        <div className="life-sense-ring" style={{ ["--reach" as string]: `${Math.round(reach(life) * 100)}%` }} aria-hidden>
          <span />
        </div>
        <p>
          You sense <b>{metres(r)}</b> around you: {r >= town ? "all of" : `${Math.round(reach(life) * 100)}% of`} {placeOf(life).name} ({metres(town)}).
        </p>
      </div>
    </section>
  );
}

/** A world's own time, its stories, its arts, and the rivals around you. */
export function WorldWays(props: { life: Life; w: World }) {
  const { life, w } = props;
  const flow = TIME_FLOW[w.id];
  const stories = SCENARIOS.filter((s) => s.world === w.id);
  const rivals = life.people.filter((p) => p.alive && p.role === "rival" && p.power !== undefined);
  const arts = artsOf(w.id);
  // Rivals are read on the world's own scale (what a fight compares), not the universal one, so yours is shown beside it.
  const mine = Math.round(rating(life, w));
  return (
    <section className="life-ways" aria-label="This world's ways">
      <div className="life-ways-time">
        <span className="life-ways-seal" lang="ja" aria-hidden>
          時
        </span>
        <div>
          <h3>{flow.name}</h3>
          <p className="faint">
            {flow.blurb} {flow.rate === 1 ? "A year here is a year anywhere." : `A year here ages you ${times(flow.rate)}: a lifetime here lasts ${times(1 / flow.rate)} as long.`}
          </p>
        </div>
      </div>
      <div className="life-ways-grid">
        <div>
          <h4>Stories of {w.name}</h4>
          {stories.map((s) => {
            const at = scenarioPart(life, s.id);
            return (
              <div key={s.id} className="life-ways-story">
                <strong>{s.name}</strong> <span className="faint">{at >= 3 ? "told" : at ? `part ${at} of 3` : "not yet"}</span>
                <div className="life-ways-steps" aria-label={`${s.name}: ${at} of 3 parts`}>
                  {[0, 1, 2].map((i) => (
                    <span key={i} className={i < at ? "done" : ""} />
                  ))}
                </div>
                <p className="faint">{s.blurb}</p>
              </div>
            );
          })}
        </div>
        <div>
          <h4>Arts of {w.name}</h4>
          <ul className="life-ways-arts">
            {arts.map((a) => (
              <li key={a.id} className={life.abilities.some((x) => x.id === a.id) ? "have" : ""} title={`${a.combat} ${a.limit}`}>
                <span>{a.name}</span>
                <span className="faint">{a.mult ? `up to ${times(a.mult)}` : a.lx?.sense ? "sensing" : "guard"}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4>Rivals</h4>
          {rivals.length === 0 ? (
            <p className="faint">No strong rival has found you yet.</p>
          ) : (
            rivals.map((p) => {
              const t = rivalTrait(p.trait);
              const art = p.art ? arts.find((a) => a.id === p.art)?.name : undefined;
              return (
                <div key={p.id} className="life-ways-rival">
                  <strong>
                    {p.name}, {p.age}
                  </strong>
                  <span className="faint">
                    {t?.name}
                    {art ? ` · ${art}` : ""} · {metres(p.dist ?? 0)} away
                  </span>
                  <span className={sensed(life, p) ? "" : "faint"}>{sensed(life, p) ? `Power ${rivalPower(p).toLocaleString()} here · yours ${mine.toLocaleString()}` : "Too far to read"}</span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
