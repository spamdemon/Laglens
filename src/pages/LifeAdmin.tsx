// Kakusei Life: God's hand, for admins. Shown only while admin mode is
// unlocked with the owner's admin password; each use is written in the life.
import type { Life } from "../life/core";
import type { Result } from "../life/engine";
import { GOD_OPS, godHand, touched } from "../life/godhand";

export function GodHand(props: { life: Life; onResult: (r: Result) => void }) {
  const n = touched(props.life);
  return (
    <section className="card life-godhand" aria-label="God's hand">
      <span className="life-godhand-seal" lang="ja" aria-hidden>
        神手
      </span>
      <div className="life-godhand-head">
        <strong>God's hand</strong>
        <span className="faint">
          Admin mode{n ? ` · used ${n} ${n === 1 ? "time" : "times"} on this life` : ""}
        </span>
      </div>
      <div className="life-godhand-ops">
        {GOD_OPS.map((o) => (
          <button key={o.id} className="btn small" title={o.blurb} onClick={() => props.onResult(godHand(props.life, o.id))}>
            <span className="life-godhand-jp" lang="ja" aria-hidden>
              {o.jp}
            </span>
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}
