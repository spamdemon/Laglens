// Kakusei Life 0.34 UI.
// - The Becoming card on the Path tab: your world's kind, and its head, as a string of paper lanterns hung
//   from one cord, a lantern a rank and the head's big lacquered one at the end. The lanterns you've reached
//   are lit, yours the brightest. Under them the head's favour as a brushstroke of ink, what each rank you
//   reached cost you, and the rise, face-the-head and break buttons. From outside: who rules the kind, and
//   every way in.
import type { Life, World } from "../life/core";
import { type ActionView } from "../life/engine";
import { becomingFor, becomingLine, CHALLENGE_TIER, HEAD, HEAD_MULT, lordGone, lordOf, myBecoming, PRICE_FX, RANK_MULT, rankName } from "../life/becomings";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function Act(props: { a?: ActionView; onAct: (id: string) => void; children: React.ReactNode; tone?: string }) {
  const a = props.a;
  if (!a) return null;
  return (
    <button className={`btn small ${props.tone ?? ""}`} disabled={a.can !== true} title={a.can === true ? a.blurb : String(a.can)} aria-label={a.label} onClick={() => props.onAct(a.id)}>
      {props.children}
      {a.cost ? ` · ${a.cost} AP` : ""}
    </button>
  );
}

const HOW: Record<string, string> = { called: "Called", turned: "Turned", born: "Born one of them", took: "Took the power" };

export function BecomingHall(props: { life: Life; w: World; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, all } = props;
  const me = life.becoming;
  const k = myBecoming(life) ?? becomingFor(life.world);
  if (!k) return null;
  const inside = !!me && me.world === k.world;
  const lord = lordOf(life, k);
  const gone = lordGone(life, k.world);
  const find = (id: string) => all.find((a) => a.id === id);
  const away = inside && me!.world !== life.world;
  let head: string;
  if (inside && me!.rank >= HEAD) head = `You are ${rankName(k, HEAD).replace(/^The /, "the ")}, head of ${k.kind}: growth ×${HEAD_MULT}, tribute every year, and hunters every year too.`;
  else if (inside)
    head = `${HOW[me!.how]}${me!.how === "born" ? "" : ` at ${me!.since}`}. ${me!.rogue ? `You broke with ${k.lord.name}: nobody's now, and hunted.` : `${k.lord.name}, ${k.lord.title}, is your head.`}${away ? " Their summons wait for you in their world." : ""}`;
  else if (gone) head = `${k.lord.name}, ${k.lord.title}, is gone: ${life.flags[`lord:ended:${k.world}`] ? "you ended them" : "their power was taken"}.`;
  else
    head = `${k.lord.name}, ${k.lord.title} (${k.lord.jp}), rules them. Ways in: ${k.lord.name} may call you (from 16 at tier 4, or from 12 if you're Marked)${k.bound ? `, the world's own turning makes you theirs at once` : ""}, or you're born to it (the Marked birth, or by chance). Or face ${k.lord.name} from tier ${CHALLENGE_TIER}: take the power, or end it.`;
  const fav = inside ? me!.favour : 0;
  return (
    <section className="life-becoming" aria-label="Becoming">
      <h3>
        <span className="life-becoming-mon" lang="ja" aria-hidden>
          {k.jp}
        </span>{" "}
        {cap(k.kind)}
      </h3>
      <p className="faint">{head}</p>
      <ol className="life-lanterns" aria-label={`Ranks of ${k.kind}`}>
        {[0, 1, 2, 3, HEAD].map((r) => {
          const at = inside ? me!.rank : -1;
          return (
            <li key={r} className={`${r === HEAD ? "head " : ""}${r === at ? "on" : r < at ? "done" : ""}`} aria-current={r === at ? "step" : undefined}>
              <span className="life-lantern">
                <span>{r === HEAD ? `${k.lord.jp}` : rankName(k, r)}</span>
              </span>
              <small>{r === HEAD ? `${k.lord.name} · ×${HEAD_MULT}` : `×${RANK_MULT[r]}`}</small>
            </li>
          );
        })}
      </ol>
      {inside && me!.rank < HEAD && !me!.rogue && (
        <div className="life-kin-favour">
          <span className="faint">Favour</span>
          <div role="meter" aria-label={`${k.lord.name}'s favour`} aria-valuemin={-100} aria-valuemax={100} aria-valuenow={fav}>
            <span className={fav < 0 ? "cold" : ""} style={{ width: `${Math.abs(fav) / 2}%`, [fav < 0 ? "right" : "left"]: "50%" }} />
          </div>
          <span className="faint">{fav}</span>
        </div>
      )}
      {inside && <p className="faint">{becomingLine(life)}</p>}
      {inside && (
        <ul className="life-becoming-prices" aria-label="What it cost">
          {[0, 1, 2, 3]
            .filter((r) => r <= Math.min(3, me!.rank))
            .map((r) => (
              <li key={r}>
                <strong>{k.ranks[r]}:</strong> {k.price[r]} <span className="faint">({PRICE_FX[r]})</span>
              </li>
            ))}
        </ul>
      )}
      {lord?.alive && inside && !me!.rogue && me!.rank < HEAD && <p className="faint">An audience with {lord.name} is on the People tab.</p>}
      <div className="life-hall-acts">
        <Act a={find("becoming:rise")} onAct={props.onAct} tone="primary">
          {find("becoming:rise")?.label}
        </Act>
        <Act a={find("becoming:challenge")} onAct={props.onAct} tone="danger">
          Face {k.lord.name}
        </Act>
        <Act a={find("becoming:break")} onAct={props.onAct}>
          Break with {k.lord.name}
        </Act>
      </div>
    </section>
  );
}
