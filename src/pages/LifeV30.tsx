// Kakusei Life 0.30 UI.
// - The order hall on the Path tab: the five ranks hang as wooden name plaques
//   (the kind a dojo hangs on its wall), yours lit, with a cord of knots for the
//   merit toward the next. Not in an order: each order of your world hangs as a
//   tall banner you can ask to join. In the Tome Kingdom, the knight exam.
// - The bloodline on the Powers tab: an iris of three rings that light as each
//   stage wakes, the stage names, and what the next one waits on.
// - Your world's tree on the Powers tab: every art of the world in rows by kind,
//   learned, within reach or locked, with what each one needs.
import type { Life, TechDef, World } from "../life/core";
import { type ActionView } from "../life/engine";
import { HEAD_RISE, myOrder, ORDER_ART_RANK, ORDER_MERIT, ordersOf, rankName, meritLine } from "../life/orders";
import { lineMove, lineNext, myLine } from "../life/bloodlines";
import { moveDef } from "../life/moves";
import { PAGE_EDGE, PAGE_MAX, tomePages } from "../life/tomeking";

const pct = (n: number) => `${Math.round(n * 100)}%`;

function ActButton(props: { a?: ActionView; onAct: (id: string) => void; children: React.ReactNode; tone?: string }) {
  const a = props.a;
  if (!a) return null;
  return (
    <button className={`btn small ${props.tone ?? ""}`} disabled={a.can !== true} title={a.can === true ? a.blurb : String(a.can)} aria-label={a.label} onClick={() => props.onAct(a.id)}>
      {props.children}
      {a.cost ? ` · ${a.cost} AP` : ""}
    </button>
  );
}

/** The orders of your world, or the one you serve. */
export function OrderHall(props: { life: Life; w: World; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, w, all } = props;
  const o = myOrder(life);
  const exam = all.find((a) => a.id === "knight-exam");
  const pages = tomePages(life);
  return (
    <section className="life-hall" aria-label="Orders">
      <h3>
        <span lang="ja" aria-hidden>
          団
        </span>{" "}
        Orders of {w.name}
      </h3>
      {o && life.order ? (
        <div className="life-hall-mine">
          <div className="life-hall-head">
            <span className="life-hall-mon" lang="ja" aria-hidden>
              {o.jp}
            </span>
            <div>
              <strong>{o.name}</strong>
              <p className="faint">{o.blurb}</p>
              <p className="faint">
                {/* Found in a screenshot: at the art's rank, with the art learned, it still said the art "comes at" that rank. */}
                Its edge: {o.perk.words} ({pct(o.perk.per * (life.order.rank + 1))} now).{" "}
                {life.order.rank >= ORDER_ART_RANK ? "It taught you its art" : "Its art comes"} at {rankName(o, ORDER_ART_RANK).toLowerCase()}: {moveDef(`order-${o.id}`)?.name ?? "its own move"}.
              </p>
            </div>
          </div>
          <ol className="life-plaques" aria-label={`Ranks of ${o.name}`}>
            {[0, 1, 2, 3, 4].map((r) => (
              <li key={r} className={r === life.order!.rank ? "on" : r < life.order!.rank ? "done" : ""} aria-current={r === life.order!.rank ? "step" : undefined}>
                <span>{rankName(o, r)}</span>
              </li>
            ))}
          </ol>
          {life.order.rank < 4 && (
            <div className="life-knots" role="img" aria-label={meritLine(life)}>
              {Array.from({ length: Math.min(12, ORDER_MERIT[life.order.rank + 1] - ORDER_MERIT[life.order.rank]) }, (_, i) => {
                const span = ORDER_MERIT[life.order!.rank + 1] - ORDER_MERIT[life.order!.rank];
                const have = (life.order!.merit - ORDER_MERIT[life.order!.rank]) / span;
                return <span key={i} className={(i + 1) / Math.min(12, span) <= have + 1e-9 ? "tied" : ""} />;
              })}
            </div>
          )}
          <p className="faint">{meritLine(life)}.</p>
          {life.order.rank === 3 && <p className="faint">The head fights at {pct(HEAD_RISE[0])} to {pct(HEAD_RISE[1])} of you, and comes back harder halfway.</p>}
          <div className="life-hall-acts">
            <ActButton a={all.find((a) => a.id === "order-serve")} onAct={props.onAct} tone="primary">
              {o.serve}
            </ActButton>
            <ActButton a={all.find((a) => a.id === "order-head")} onAct={props.onAct} tone="danger">
              Challenge for the seat
            </ActButton>
            <ActButton a={all.find((a) => a.id === "order-leave")} onAct={props.onAct}>
              Leave
            </ActButton>
          </div>
        </div>
      ) : (
        <>
          <p className="sub">Join one from 15 and rise through five ranks by merit: missions you win, its own service and the town doings that serve it. The third rank teaches its art; the top seat you take from its head in a duel.</p>
          <ul className="life-banners">
            {ordersOf(w.id)
              .filter((x) => !x.exam || all.some((a) => a.id === `order-join:${x.id}`))
              .map((x) => {
                const a = all.find((v) => v.id === `order-join:${x.id}`);
                return (
                  <li key={x.id} className="life-banner">
                    <span className="life-banner-jp" lang="ja" aria-hidden>
                      {x.jp}
                    </span>
                    <strong>{x.name}</strong>
                    <p className="faint">{x.blurb}</p>
                    <p className="faint">Edge: {x.perk.words}.</p>
                    <ActButton a={a} onAct={props.onAct}>
                      {x.misfit ? "Go to them" : `Ask to join, ${/about (\d+%)/.exec(a?.label ?? "")?.[1] ?? "?"}`}
                    </ActButton>
                  </li>
                );
              })}
          </ul>
        </>
      )}
      {exam && (
        <div className="life-exam">
          <strong>The knight exam</strong>
          <p className="faint">{exam.blurb}</p>
          <ActButton a={exam} onAct={props.onAct} tone="primary">
            Sit the exam
          </ActButton>
        </div>
      )}
      {w.id === "grimoire" && life.traits.includes("tome") && (
        <p className="faint" aria-label="Tome pages">
          Your tome has written {pages} of {PAGE_MAX} pages by itself: +{Math.round(pages * PAGE_EDGE * 100)}% to its arts. It writes one when you win a fight you could have lost, or do your squad proud.
        </p>
      )}
    </section>
  );
}

/** The bloodline in you: an iris of three rings, lit as each stage wakes. */
export function BloodlineCard(props: { life: Life }) {
  const { life } = props;
  const b = myLine(life);
  if (!b || !life.line) return null;
  const st = life.line.stage;
  return (
    <section className="life-bloodline" aria-label={`Bloodline: ${b.name}`}>
      <div className={`life-iris s${st}`} role="img" aria-label={`${st} of 3 stages awake`}>
        <span className="r3" />
        <span className="r2" />
        <span className="r1" />
        <span className="pupil" lang="ja">
          {b.jp.slice(0, 1)}
        </span>
      </div>
      <div>
        <h3>
          {b.name} <span lang="ja">{b.jp}</span>
        </h3>
        <p className="faint">
          {b.family}'s blood. {b.blurb}
        </p>
        <ol className="life-line-stages">
          {b.stages.map((s, i) => (
            <li key={s} className={i < st ? "awake" : ""}>
              {s}
              {i < st ? <span className="faint"> · {moveDef(lineMove(b, i + 1))?.name}</span> : <span className="faint"> · asleep</span>}
            </li>
          ))}
        </ol>
        <p className="faint">{lineNext(life)}</p>
      </div>
    </section>
  );
}

const KINDS: { kind: TechDef["kind"]; name: string; jp: string }[] = [
  { kind: "base", name: "Foundations", jp: "基" },
  { kind: "art", name: "Arts", jp: "技" },
  { kind: "affinity", name: "Elements", jp: "属" },
  { kind: "origin", name: "Born to it", jp: "生" },
  { kind: "advanced", name: "Advanced", jp: "上" },
  { kind: "ultimate", name: "Ultimate", jp: "極" },
];

/** Every art of your world in rows by kind: learned, within reach, or locked and why. */
export function WorldTree(props: { life: Life; w: World; all: ActionView[] }) {
  const { life, w, all } = props;
  const has = new Map(life.techs.map((t) => [t.id, t.mastery]));
  const nameOf = (id: string) => w.techs.find((t) => t.id === id)?.name ?? id;
  const rows = KINDS.map((k) => ({ ...k, techs: w.techs.filter((t) => t.kind === k.kind) })).filter((r) => r.techs.length);
  const learned = w.techs.filter((t) => has.has(t.id)).length;
  return (
    <section className="life-tree" aria-label={`The arts of ${w.name}`}>
      <h3>
        The arts of {w.name} <span className="faint">· {learned} of {w.techs.length} learned</span>
      </h3>
      {rows.map((r) => (
        <div key={r.kind} className="life-tree-row">
          <span className="life-tree-kind" title={r.name}>
            <span lang="ja" aria-hidden>
              {r.jp}
            </span>
            <span>{r.name}</span>
          </span>
          <ul>
            {r.techs.map((t) => {
              const m = has.get(t.id);
              const a = all.find((v) => v.id === `tech:${t.id}`);
              const state = m !== undefined ? "learned" : a?.can === true ? "reach" : "locked";
              const why = m !== undefined ? `Mastery ${Math.round(m)} of 100` : a ? (a.can === true ? "Within reach: train it on this tab" : String(a.can)) : "Not open to you";
              return (
                <li key={t.id} className={`life-node ${state}`} title={`${t.blurb} ${why}.`}>
                  <span className="life-node-name">{t.name}</span>
                  {m !== undefined && <span className="life-node-bar" style={{ width: `${Math.min(100, m)}%` }} />}
                  {t.needs.techs?.length ? <span className="life-node-from">from {t.needs.techs.map(nameOf).join(", ")}</span> : null}
                  <span className="sr-only">{`: ${state === "learned" ? "learned" : state === "reach" ? "within reach" : "locked"}. ${why}.`}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
