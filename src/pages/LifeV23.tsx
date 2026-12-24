// Kakusei Life 0.23 panels: element affinities (Train tab), the notice with
// exact numbers and the timeline of them (Story tab), the ambition card, and
// the soul's feats and collection (Soul tab).
import { useState } from "react";
import type { Life, Notice, World } from "../life/core";
import { actions, type ActionView } from "../life/engine";
import { element, ELEM_MAX, ELEMENTS, GRADES, gradeOf, isOpen, leading, nextGrade } from "../life/elements";
import { partText } from "../life/notices";
import { AMBITIONS, ambition, ambitionDone, COLLECTABLE, collection, FEAT_POINTS, FEATS, featsOf } from "../life/ambitions";
import type { Legacy } from "../life/legacy";

const gradeIndex = (n: number) => GRADES.indexOf(gradeOf(n));

export function GradeBadge(props: { n: number }) {
  const g = gradeOf(props.n);
  return (
    <span className={`life-grade g${gradeIndex(props.n)}`}>
      <span lang="ja" aria-hidden>
        {g.jp}
      </span>
      {g.name}
    </span>
  );
}

/** The twelve elements, each with its grade, what the next one needs, and what you can do with it. */
export function ElementsPanel(props: { life: Life; onAct: (id: string) => void }) {
  const { life } = props;
  const acts = new Map(actions(life).filter((a) => a.id.startsWith("elem:")).map((a) => [a.id, a] as const));
  const top = leading(life);
  const lead = top ? element(top.id) : undefined;
  const open = ELEMENTS.filter((e) => isOpen(life, e.id)).length;
  const btn = (a: ActionView | undefined, label: string) =>
    a && (
      <button className="btn small" disabled={a.can !== true} title={a.can === true ? a.blurb : a.can} onClick={() => props.onAct(a.id)}>
        {label} <span className="faint">· {a.cost}</span>
      </button>
    );
  return (
    <section className="life-elements ink-frame" aria-label="Elements">
      <div className="life-elements-head">
        <h3>
          <span lang="ja" aria-hidden>
            素{" "}
          </span>
          Elements
        </h3>
        <span className="faint">
          {open} of 12 open{lead ? ` · leading: ${lead.name}` : ""}. An open element trains and speeds the skills of its kind; your leading one adds weight to every blow.
        </span>
      </div>
      <ul className="life-elem-list">
        {ELEMENTS.map((e) => {
          const n = life.elem?.[e.id] ?? 0;
          const next = nextGrade(n);
          const on = isOpen(life, e.id);
          return (
            <li key={e.id} className={`life-elem ${on ? "" : "locked"} ${lead?.id === e.id ? "lead" : ""}`}>
              <span className="life-elem-jp" lang="ja" aria-hidden>
                {e.jp}
              </span>
              <div>
                <div className="life-elem-name">
                  <strong>{e.name}</strong> <span className="faint">{n}</span> <GradeBadge n={n} />
                </div>
                <div className="life-elem-bar" aria-hidden>
                  <i style={{ width: `${Math.round((n / ELEM_MAX) * 100)}%` }} />
                </div>
                <div className="life-elem-sub faint">
                  <span>{next ? `${next.need} to ${next.grade.name}` : "The very top"}</span>
                  {!on && <span>Locked</span>}
                </div>
              </div>
              <div className="life-elem-act">{on ? btn(acts.get(`elem:train:${e.id}`), "Train") : btn(acts.get(`elem:open:${e.id}`), "Open")}</div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One notice: what an action or a year did, in exact numbers. */
export function NoticeCard(props: { n: Notice; head?: string }) {
  const { n } = props;
  return (
    <div className="life-notice" role="group" aria-label={`Notice: ${n.title}`}>
      <div className="life-notice-title">
        <b>{props.head ?? "Notice"}</b>
        <span>{n.title}</span>
        <span className="faint">
          · age {n.age}, year {n.year}
        </span>
      </div>
      {n.parts.length > 0 && (
        <div className="life-notice-parts">
          {n.parts.map((p) => (
            <span key={p[0]} className={`life-chip ${p[1] > 0 ? "up" : "down"}`}>
              {partText(p)}
            </span>
          ))}
        </div>
      )}
      {n.levels.length > 0 && (
        <ul className="life-notice-levels">
          {n.levels.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Every kept notice, newest first. */
export function Timeline(props: { life: Life }) {
  const [shown, setShown] = useState(20);
  const list = [...(props.life.notices ?? [])].reverse();
  if (!list.length) return <p className="faint">No notices yet: each action and year you live leaves one here, with its exact numbers.</p>;
  return (
    <>
      <p className="faint">The newest {list.length} notices of this life. Older ones are in the story.</p>
      <ol className="life-timeline">
        {list.slice(0, shown).map((n, i) => (
          <li key={`${n.age}-${i}`}>
            <NoticeCard n={n} />
          </li>
        ))}
      </ol>
      {list.length > shown && (
        <button className="btn" onClick={() => setShown((n) => n + 20)}>
          Show older notices ({list.length - shown} more)
        </button>
      )}
    </>
  );
}

/** The ambition this life chases, how far along it is, and the others to choose from. */
export function AmbitionCard(props: { life: Life; w: World; onAct: (id: string) => void }) {
  const { life, w } = props;
  const [open, setOpen] = useState(false);
  const now = life.ambition ? ambition(life.ambition.id) : undefined;
  const acts = new Map(actions(life).filter((a) => a.id.startsWith("ambition:")).map((a) => [a.id, a] as const));
  const done = AMBITIONS.filter((a) => life.flags[`amb:${a.id}`]);
  if (!life.alive && !now && !done.length) return null;
  const [have, goal] = now ? now.progress(life, w) : [0, 1];
  return (
    <section className="life-ambition" aria-label="Ambition">
      <span className={`life-ambition-jp ${now ? "" : "none"}`} lang="ja" aria-hidden>
        {now?.jp ?? "志"}
      </span>
      <div>
        {now ? (
          <>
            <strong>Ambition: {now.name}</strong>{" "}
            <span className="faint">
              {now.blurb} {Math.min(have, goal).toLocaleString()} of {goal.toLocaleString()}. Pays {now.reward} legacy points and «{now.title}».
            </span>
            <progress max={1} value={ambitionDone(life, w, now)} aria-label={`${now.name}: ${Math.round(ambitionDone(life, w, now) * 100)}%`} />
          </>
        ) : (
          <>
            <strong>No ambition yet</strong>{" "}
            <span className="faint">{life.age < 12 ? "From age 12, set your heart on one big goal for this life." : "Set your heart on one big goal: fulfilling it pays legacy points and a title."}</span>
          </>
        )}
        {done.length > 0 && <p className="faint">Fulfilled: {done.map((a) => a.name).join(", ")}.</p>}
        {life.alive && (
          <button className="btn small" onClick={() => setOpen((x) => !x)} aria-expanded={open}>
            {open ? "Hide ambitions" : now ? "Change ambition" : "Choose an ambition"}
          </button>
        )}
        {open && (
          <div className="life-ambition-list">
            {AMBITIONS.map((a) => {
              const act = acts.get(`ambition:${a.id}`);
              const ok = act?.can === true;
              return (
                <button
                  key={a.id}
                  className={`life-ambition-pick ${life.flags[`amb:${a.id}`] ? "done" : ""}`}
                  disabled={!ok}
                  title={ok ? act!.blurb : String(act?.can ?? "")}
                  onClick={() => {
                    props.onAct(`ambition:${a.id}`);
                    setOpen(false);
                  }}
                >
                  <span lang="ja" aria-hidden>
                    {a.jp}
                  </span>
                  <strong>{a.name}</strong>
                  <span className="faint">{ok ? `${a.blurb} +${a.reward}` : String(act?.can ?? "")}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

/** The soul's feats (kept across lives) and its collection of every ability it has held. */
export function FeatsPanel(props: { life: Life; legacy: Legacy }) {
  const { life, legacy } = props;
  const now = new Set(featsOf(life));
  const kept = legacy.feats ?? {};
  const found = collection(legacy.found, life).length;
  const got = FEATS.filter((f) => kept[f.id] || now.has(f.id)).length;
  return (
    <>
      <h3>
        <span lang="ja" aria-hidden>
          功{" "}
        </span>
        Feats: {got} of {FEATS.length}
      </h3>
      <p className="faint">Kept by your soul from life to life. Each pays {FEAT_POINTS} legacy points the first time, when the life that earned it is judged.</p>
      <ul className="life-feats">
        {FEATS.map((f) => {
          const has = !!kept[f.id] || now.has(f.id);
          return (
            <li key={f.id} className={`life-feat ${has ? "got" : ""}`} title={f.blurb}>
              <span lang="ja" aria-hidden>
                {f.jp}
              </span>
              <strong>{f.name}</strong>
              <span className="faint">{kept[f.id] ? `Life ${kept[f.id] + 1}` : now.has(f.id) ? "This life" : f.blurb}</span>
            </li>
          );
        })}
      </ul>
      <h3>
        <span lang="ja" aria-hidden>
          蔵{" "}
        </span>
        Collection: {found} of {COLLECTABLE}
      </h3>
      <div className="life-collection-bar" aria-hidden>
        <i style={{ width: `${Math.round((found / COLLECTABLE) * 100)}%` }} />
      </div>
      <p className="faint">Every skill, trait, gift and blessing your soul has ever held, in any life. The Codex lists them all.</p>
    </>
  );
}
