// Kakusei Life 0.36 UI.
// - The Wall card on Powers: your world's ladder of ten rungs with the wall drawn across it as a stone band at its
//   rung, your rung lit, and under it the one way past (its name and seal), what it costs, and the seek button.
// - The spell ladder under the Elements panel: each open element's five spells, the ones its grade has reached lit.
// - The Grimoire on Powers in the Tome Kingdom: the tome's cover in its element, its seven pages (written ones open,
//   bound ones marked), and its spell slots to fill.
// - Regimen cards on Train: each of your world's three, its sessions on a brush-stroke bar with the three scene
//   marks, the next scene, and the button.
// - Playstyle chips: how a Legend or champion fights, and how to answer it.
import type { Life, World } from "../life/core";
import { type ActionView } from "../life/engine";
import { pastWall, wallOf } from "../life/walls";
import { ELEMENT_MOVES } from "../life/elemspells";
import { ELEMENTS, GRADES, gradeOf, isOpen } from "../life/elements";
import { TOME_MOVES, TOME_SHAPES, PAGE_AT, bindPage, boundPages, tomeAttr, tomeSlots, writtenPages } from "../life/tomes";
import { MILESTONES, milestoneOf, nextScene, regimensOf, sessions } from "../life/regimens";
import { styleOf } from "../life/styles";

function Act(props: { a?: ActionView; onAct: (id: string) => void; children: React.ReactNode }) {
  const a = props.a;
  if (!a) return null;
  return (
    <button className="btn small" disabled={a.can !== true} title={a.can === true ? a.blurb : String(a.can)} aria-label={a.label} onClick={() => props.onAct(a.id)}>
      {props.children}
      {a.cost ? ` · ${a.cost} AP` : ""}
    </button>
  );
}

/** Your world's wall: the ladder, where the wall stands, and the way past it. */
export function WallCard(props: { life: Life; w: World; tier: number; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, tier } = props;
  const x = wallOf(life.world);
  if (!x) return null;
  const past = pastWall(life);
  const seek = props.all.find((a) => a.id === "way:seek");
  const tries = life.flags.wallTries ?? 0;
  return (
    <section className={`life-wall ${past ? "past" : ""}`} aria-label="The wall">
      <h3>
        <span className="life-wall-seal" lang="ja" aria-hidden>
          {x.jp}
        </span>{" "}
        The wall: power {x.at} of 10
      </h3>
      <p className="faint">{x.wall}</p>
      <ol className="life-wall-ladder" aria-label="The ladder">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((r) => (
          <li key={r} className={`${r === tier ? "on" : r < tier ? "done" : ""} ${r === x.at ? "wall" : ""} ${r > x.at && !past ? "beyond" : ""}`} aria-current={r === tier ? "step" : undefined}>
            <span>{r}</span>
          </li>
        ))}
      </ol>
      <div className="life-wall-way">
        <strong>
          {past ? "Past it: " : "The one way past: "}
          {x.way.name} <span lang="ja">{x.way.jp}</span>
        </strong>
        <p className="faint">{x.way.how}</p>
        {!past && <p className="faint">Its price: {x.way.price}</p>}
        {past ? (
          <p className="life-wall-done">Nothing holds your power in this world now but the world's own ceiling.</p>
        ) : (
          <div className="row-actions">
            <Act a={seek} onAct={props.onAct}>
              {x.seek}
            </Act>
            {seek && seek.can !== true && <span className="faint life-wall-why">{String(seek.can)}</span>}
            {tries > 0 && <span className="faint">Tried {tries} time{tries === 1 ? "" : "s"}.</span>}
          </div>
        )}
      </div>
    </section>
  );
}

/** Each open element's five spells, lit up to its grade. */
export function SpellLadder(props: { life: Life }) {
  const { life } = props;
  const open = ELEMENTS.filter((e) => isOpen(life, e.id));
  if (!open.length) return <p className="faint life-elspell-none">Open an element to learn its spells: one at each grade from Awake (60) to Sovereign (600).</p>;
  return (
    <section className="life-elspells" aria-label="Element spells">
      <h4>
        <span lang="ja" aria-hidden>
          属{" "}
        </span>
        Element spells
      </h4>
      <ul>
        {open.map((e) => {
          const g = GRADES.indexOf(gradeOf(life.elem?.[e.id] ?? 0));
          return (
            <li key={e.id}>
              <span className="life-elspell-el" lang="ja" aria-hidden>
                {e.jp}
              </span>
              <span className="life-elspell-name">{e.name}</span>
              <span className="life-elspell-row">
                {ELEMENT_MOVES.filter((m) => m.el === e.id).map((m) => (
                  <span key={m.id} className={`life-elspell ${m.grade <= g ? "known" : ""}`} title={`${m.name} (${GRADES[m.grade].name}): ${m.blurb}`}>
                    <span lang="ja" aria-hidden>
                      {m.jp}
                    </span>{" "}
                    {m.grade <= g ? m.name : GRADES[m.grade].name}
                  </span>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The Tome Kingdom grimoire: cover, seven pages, and the slots you cast from. */
export function GrimoirePanel(props: { life: Life; tier: number; onLife: (l: Life) => void }) {
  const { life, tier } = props;
  const attr = tomeAttr(life);
  if (!life.traits.includes("tome")) return null;
  if (!attr)
    return (
      <section className="life-grimoire blank" aria-label="Your tome">
        <h3>Your tome</h3>
        <p className="faint">Blank pages, every one. They'll stay that way until something in you wakes up to fill them.</p>
      </section>
    );
  const shape = TOME_SHAPES[attr];
  const written = new Set(writtenPages(life).map((m) => m.id));
  const bound = boundPages(life, tier);
  const slots = tomeSlots(life, tier);
  const pages = life.flags.tomePages ?? 0;
  return (
    <section className={`life-grimoire attr-${attr.toLowerCase()}`} aria-label="Your tome">
      <div className="life-grimoire-cover">
        <span className="life-grimoire-mon" lang="ja" aria-hidden>
          {shape.jp}
        </span>
        <div>
          <h3>{attr === "Null" ? "Your blank tome" : `Your ${attr.toLowerCase()} tome`}</h3>
          <p className="faint">
            {shape.cover} On it, {shape.mark}.{life.flags.stars === 4 ? " Gilt edges." : ""}
          </p>
          <p className="faint">
            {pages} of 12 pages written · spell slots {bound.length} of {slots}
            {life.tomeBound ? "" : " (filled with its best pages until you choose)"}
          </p>
        </div>
      </div>
      <ol className="life-grimoire-pages" aria-label="Pages">
        {TOME_MOVES.filter((m) => m.attr === attr).map((m) => {
          const has = written.has(m.id);
          const on = bound.includes(m.id);
          const need = m.page <= 6 ? `Opens at ${PAGE_AT[m.page - 1]} pages written` : "The Last Page opens past the kingdom's wall";
          return (
            <li key={m.id} className={`${has ? "written" : ""} ${on ? "bound" : ""}`}>
              <span className="life-page-no">{m.page === 7 ? "終" : m.page}</span>
              <div>
                <strong>
                  {has ? m.name : "Unwritten"} {has && <span lang="ja">{m.jp}</span>}
                </strong>
                <p className="faint">{has ? m.blurb : need}</p>
              </div>
              {has && (
                <button className="btn small" aria-pressed={on} aria-label={`${on ? "Unbind" : "Bind"} ${m.name}`} onClick={() => props.onLife(bindPage(life, m.id, tier))}>
                  {on ? "Bound" : "Bind"}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <p className="faint">Bound pages come into every fight on top of your moves. A full tome drops its oldest choice when you bind another.</p>
    </section>
  );
}

/** Your world's three regimens: sessions, the three scenes, and the next. */
export function RegimenCards(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life } = props;
  const list = regimensOf(life.world);
  if (!list.length) return null;
  return (
    <section className="life-regimens" aria-label="Your world's training">
      <h3>
        <span lang="ja" aria-hidden>
          修{" "}
        </span>
        Your world's own training
      </h3>
      <ul>
        {list.map((r) => {
          const n = sessions(life, r.id);
          const m = milestoneOf(life, r.id);
          const next = nextScene(life, r);
          const a = props.all.find((x) => x.id === `reg:${r.id}`);
          return (
            <li key={r.id} className={m >= 3 ? "done" : ""}>
              <div className="life-regimen-head">
                <span lang="ja" aria-hidden className="life-regimen-jp">
                  {r.jp}
                </span>
                <strong>{r.name}</strong>
                {m >= 3 && <span className="chip good">{r.title}</span>}
              </div>
              <p className="faint">{r.blurb}</p>
              <div className="life-regimen-bar" role="meter" aria-label={`${r.name}: sessions`} aria-valuemin={0} aria-valuemax={30} aria-valuenow={Math.min(30, n)}>
                <i style={{ width: `${Math.min(100, (n / 30) * 100)}%` }} />
                {MILESTONES.map((at, i) => (
                  <b key={at} className={i < m ? "hit" : ""} style={{ left: `${(at / 30) * 100}%` }} />
                ))}
              </div>
              <p className="faint">
                {n} session{n === 1 ? "" : "s"}
                {next ? ` · next scene in ${next.left} (${next.scene.gives})` : " · finished: ×1.04 power here"}
              </p>
              <Act a={a} onAct={props.onAct}>
                Train
              </Act>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** How a great fighter fights, and how to answer it. */
export function StyleChip(props: { style?: string }) {
  const s = styleOf(props.style);
  if (!s) return null;
  return (
    <p className="life-style" title={`How to answer it: ${s.answer}`}>
      <span className="chip">
        <span lang="ja" aria-hidden>
          {s.jp}
        </span>{" "}
        {s.name}
      </span>{" "}
      <span className="faint">
        {s.how} <em>Answer:</em> {s.answer}
      </span>
    </p>
  );
}
