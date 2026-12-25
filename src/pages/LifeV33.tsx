// Kakusei Life 0.33: the Reckoning (報) on the Gods tab: what's coming for the life this year and why. Each threat
// (a pantheon's wrath, a god striking first, a watcher from beyond, a challenger) is an ink gauge of its yearly odds,
// with how often it came and how those fights went, the years of quiet left, and the veil that hushes it all.
import type { Life } from "../life/core";
import { actions, type ActionView } from "../life/engine";
import { reckonView } from "../life/reckoning";
import { Actions } from "./LifeExtras";

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

/** The most a threat's odds can reach in a year, so the gauges share one scale. */
const GAUGE_MAX = 0.45;

function Gauge(props: { odds: number; label: string }) {
  const fill = Math.min(1, props.odds / GAUGE_MAX);
  return (
    <span className="life-reck-gauge" role="meter" aria-label={props.label} aria-valuemin={0} aria-valuemax={45} aria-valuenow={Math.round(props.odds * 100)} aria-valuetext={`${pct(props.odds)} a year`}>
      <span className="life-reck-ink" style={{ width: `${fill * 100}%` }} />
    </span>
  );
}

function Threat(props: { jp: string; name: string; odds: number; note: string; record?: { won: number; lost: number }; quiet?: number; off?: string }) {
  const { record, quiet, off } = props;
  return (
    <li className={`life-reck ${props.odds > 0 ? "live" : "still"}`}>
      <span className="life-reck-seal" lang="ja" aria-hidden>
        {props.jp}
      </span>
      <div className="life-reck-body">
        <div className="life-reck-head">
          <strong>{props.name}</strong>
          <span className="life-reck-odds">{off ?? (props.odds > 0 ? `${pct(props.odds)} a year` : "quiet")}</span>
        </div>
        <Gauge odds={props.odds} label={`${props.name}: yearly odds`} />
        <p className="faint">
          {props.note}
          {record && record.won + record.lost > 0 ? ` Came ${record.won + record.lost} time${record.won + record.lost === 1 ? "" : "s"}: ${record.won} won, ${record.lost} lost.` : ""}
          {quiet ? ` Quiet for ${quiet} more year${quiet === 1 ? "" : "s"}.` : ""}
        </p>
      </div>
    </li>
  );
}

export function ReckonView(props: { life: Life; onAct: (id: string) => void }) {
  const { life } = props;
  const v = reckonView(life);
  const veil: ActionView[] = actions(life).filter((a) => a.id === "reckon:veil" || a.id === "reckon:unveil");
  const young = life.age < 16;
  return (
    <div className="life-reckoning">
      <p className="sub">
        The game fights back. At most one of these comes for you a year, the worst first, and not before 16. The pantheons you've bled send their own; a god you've
        outgrown may strike first; past your world's edge, watchers can hear you; and a big name draws challengers. {v.livedText[0].toUpperCase() + v.livedText.slice(1)}.
      </p>
      {young && <p className="faint">You're too young for any of it yet.</p>}
      <ul className="life-reck-list" aria-label="What's coming for you">
        {v.wrath.length === 0 ? (
          <Threat jp="怒" name="Wrath of the pantheons" odds={0} note="No god's blood on your hands: no pantheon is looking for you." />
        ) : (
          v.wrath.map((p) => (
            <Threat
              key={p.id}
              jp="怒"
              name={`Wrath of ${p.name.replace(/^The /, "the ")}`}
              odds={p.odds}
              note={`${p.slain} of theirs slain${p.yielded ? `, ${p.yielded} yielded (half as often)` : ""}; every time they come they come more often.`}
              record={{ won: p.won, lost: p.lost }}
              quiet={p.quiet}
            />
          ))
        )}
        <Threat
          jp="雷"
          name="A god strikes first"
          odds={v.strike.odds}
          note={`From ${Math.round(v.strike.line).toLocaleString("en")} on the one ladder a god who isn't fond of you (favour under 30) may come down unasked.`}
          record={v.strike}
          quiet={v.strike.quiet}
        />
        <Threat
          jp="聴"
          name="Sensed from beyond"
          odds={v.sensed.odds}
          note={`You ring out at ${v.sensed.score} (2 or more is heard)${v.sensed.why.length ? `: ${v.sensed.why.join(", ")}.` : "."}`}
          record={v.sensed}
          quiet={v.sensed.quiet}
        />
        <Threat
          jp="挑"
          name="Challengers"
          odds={v.drawn.odds}
          note={`Renown from 150 draws them, and a win streak draws stronger ones (now ${v.drawn.streak}, best ${v.drawn.best}).`}
          record={v.drawn}
        />
      </ul>
      <p className="faint">
        {v.wary > 1 ? `The gods fight you ×${v.wary.toFixed(2)} harder: ×1.05 for each of them you've slain or made yield, ×1.6 at most.` : "The gods aren't wary of you yet: each one you slay or make yield makes the rest fight you ×1.05 harder."}
        {v.veil ? " You're veiled: renown holds where it was." : ""}
      </p>
      {veil.length > 0 && <Actions list={veil} onAct={props.onAct} />}
    </div>
  );
}
