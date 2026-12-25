// Kakusei Life 0.28 UI: who people are (nature), how they feel about you
// and what they remember; the Chronicle; your ancestors.
import { useState } from "react";
import type { Foe, Life, Person, World } from "../life/core";
import { feeling, NATURES, natureOf, relOf, type NatureId } from "../life/natures";
import { ancestorsOf, chapters, QUIRKS, STAGES } from "../life/chronicle";
import { encounterList } from "../life/encounters";
import { rating } from "../life/engine";
import { TERRAIN } from "../life/battle";
import { KIND } from "./LifeV27";

const FEELINGS = [
  ["trust", "信", "Trust"],
  ["respect", "敬", "Respect"],
  ["fear", "畏", "Fear"],
  ["grudge", "怨", "Grudge"],
] as const;

/** A person's nature seal, their four feelings toward you, and what they remember. */
export function PersonHeart(props: { p: Person }) {
  const { p } = props;
  const [open, setOpen] = useState(false);
  const n = NATURES[natureOf(p)];
  const r = relOf(p);
  const mem = p.mem ?? [];
  return (
    <div className="life-heart">
      <span className="life-heart-seal" lang="ja" title={`${n.name}: ${n.blurb} ${n.fights}`} aria-label={`Nature: ${n.name}`}>
        {n.jp}
      </span>
      <span className="life-heart-name">{n.name}</span>
      <div className="life-heart-feel" role="group" aria-label={`How ${p.name} feels about you`}>
        {FEELINGS.map(([k, jp, label]) => (
          <span key={k} className={`life-heart-f ${k}`} title={`${label} ${Math.round(r[k])}/100`}>
            <i lang="ja" aria-hidden>
              {jp}
            </i>
            <span className="life-heart-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r[k])}>
              <span style={{ width: `${Math.max(0, Math.min(100, r[k]))}%` }} />
            </span>
          </span>
        ))}
      </div>
      {mem.length > 0 && (
        <button className="life-heart-mem-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          Remembers {mem.length}
        </button>
      )}
      {open && (
        <ol className="life-heart-mem">
          {[...mem].reverse().map((m, i) => (
            <li key={i}>
              <span className="faint">age {m.age}</span> {m.what}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The Chronicle: your family before you, and the chapters of this life with the moments that mattered. */
export function Chronicle(props: { life: Life; w: World }) {
  const { life, w } = props;
  const chs = chapters(life);
  const now = life.flags.stage ?? 0;
  const [sel, setSel] = useState<number>(chs.length ? chs[chs.length - 1].stage.n : now);
  const shown = chs.find((c) => c.stage.n === sel) ?? chs[chs.length - 1];
  const anc = ancestorsOf(life, w);
  const mother = life.people.find((p) => p.role === "mother");
  const father = life.people.find((p) => p.role === "father");
  return (
    <div className="life-chron">
      <section className="life-tree" aria-label="Your family before you">
        <div className="life-tree-row">
          {anc.map((a) => {
            const q = QUIRKS.find((x) => x.id === a.quirk);
            return (
              <div key={a.side} className="life-tree-node" title={q ? `${q.name}: ${q.does}` : undefined}>
                <span className="faint">{cap(a.side)}</span>
                <strong>{a.name}</strong>
                <span className="faint">{a.trade}</span>
                {q && (
                  <span className="life-tree-quirk">
                    <i lang="ja" aria-hidden>
                      {q.jp}
                    </i>{" "}
                    {q.name} <span className="faint">({q.does})</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className="life-tree-row two">
          <div className="life-tree-node">
            <span className="faint">Father</span>
            <strong>{father?.name ?? "unknown"}</strong>
          </div>
          <div className="life-tree-node">
            <span className="faint">Mother</span>
            <strong>{mother?.name ?? "unknown"}</strong>
          </div>
        </div>
        <div className="life-tree-row one">
          <div className="life-tree-node you">
            <strong>
              {life.name} {life.family}
            </strong>
          </div>
        </div>
      </section>
      <nav className="life-chron-ribbon" aria-label="Chapters">
        {STAGES.map((s) => {
          const c = chs.find((x) => x.stage.n === s.n);
          return (
            <button key={s.n} className={`life-chron-ch ${c ? "" : "unwritten"} ${s.n === shown?.stage.n ? "on" : ""} ${s.n === now && life.alive ? "now" : ""}`} disabled={!c} aria-pressed={s.n === shown?.stage.n} onClick={() => setSel(s.n)}>
              <i lang="ja" aria-hidden>
                {s.jp}
              </i>
              <span>
                {s.roman}. {s.name}
              </span>
              <span className="faint">{c ? `${c.to !== undefined ? `${c.from}–${c.to}` : `from ${c.from}`} · ${c.moments.length}` : "not yet"}</span>
            </button>
          );
        })}
      </nav>
      {shown ? (
        <section className="life-chron-page" aria-label={`Chapter ${shown.stage.roman}: ${shown.stage.name}`}>
          <h3>
            Chapter {shown.stage.roman}: {shown.stage.name} <span lang="ja">「{shown.stage.jp}」</span>
          </h3>
          <p className="sub">{shown.stage.opens}</p>
          {shown.moments.length ? (
            <ol className="life-chron-list">
              {shown.moments.map((m, i) => (
                <li key={i} className={m.kind}>
                  <span className="faint">age {m.age}</span> {m.text}
                </li>
              ))}
            </ol>
          ) : (
            <p className="faint">Nothing that mattered yet in this chapter.</p>
          )}
        </section>
      ) : (
        <p className="faint">The Chronicle starts with this life's next moment.</p>
      )}
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const parseJson = <T,>(s: unknown): T | undefined => {
  try {
    return typeof s === "string" && s ? (JSON.parse(s) as T) : undefined;
  } catch {
    return undefined;
  }
};

/** How strong they are next to you, in words a player can weigh. */
function strengthWords(x: number): string {
  if (!isFinite(x) || x <= 0) return "Hard to read";
  if (x >= 0.85 && x <= 1.15) return "About your match";
  return x > 1 ? `${x >= 10 ? Math.round(x) : x.toFixed(1)}× your power` : `${Math.round(x * 100)}% of your power`;
}

const deadly = (x: number) => (x <= 0 ? "Not to the death" : x < 0.15 ? "Rarely deadly" : x < 0.45 ? "Can be deadly" : "Often deadly");

/** What each way in does, in a line under its button. */
function wayNote(id: string, o: { n?: (typeof NATURES)[NatureId]; ward: string; kind: string; walk: string; group: boolean }): string {
  switch (id) {
    case "fight":
      return o.n ? `Straight in. ${o.n.fights}` : "Straight in, tooth and claw against you.";
    case "formal":
      return `By the rules: nobody runs${o.group ? ", their friends stay out of it" : ""}, and it's less often deadly. Someone craven runs from the circle.`;
    case "talk":
      return "Charm, presence and how they feel about you. Someone cunning may agree, then go for your back.";
    case "sneak":
      return o.kind === "defend" ? `Seen, and ${o.ward} is in the middle of it. Unseen, you get ${o.ward} out first and they start hurt.` : "Unseen, they start at three-quarters health and you're keen. Seen, they ambush you.";
    case "pay":
      return "The gold is gone either way; the odds are that they keep their word.";
    case "bait":
      return "Dark or broken ground you know: they start slowed, you start keen.";
    case "cutoff":
      return "Round the front of them: they start slowed.";
    case "scout":
      return "One wave fewer, and you're keen from the start.";
    case "apologize":
      return "Karma +1 and the grudge eases by 25. They may still want the fight.";
    case "leave":
      return o.walk;
    default:
      return "";
  }
}

/** An encounter: what it is, who's in it, and the ways in, each with what it does and its odds. Since 0.28. */
export function EncounterView(props: { life: Life; w: World; onChoose: (id: string) => void }) {
  const { life, w } = props;
  const p = life.pending!;
  const d = p.data ?? {};
  const def = encounterList().find((e) => e.id === d.enc);
  const foe = parseJson<Foe>(d.foe);
  if (!def || !foe) return null;
  const crew = parseJson<Foe[]>(d.crew)?.length ?? 0;
  const waves = parseJson<Foe[]>(d.waves)?.length ?? 0;
  const n = foe.nature && foe.nature in NATURES ? NATURES[foe.nature as NatureId] : undefined;
  const who = foe.who ? life.people.find((x) => x.id === foe.who) : undefined;
  const ratio = foe.rating / Math.max(1e-9, rating(life, w));
  const scene = p.text.replace(/^[^「]*「[^」]*」\.\s*/, "");
  const [kindName, kindJp] = KIND[def.kind as keyof typeof KIND] ?? ["Fight", "戦"];
  const terrain = def.terrain ? TERRAIN[def.terrain] : undefined;
  const ward = String(d.ward ?? "them");
  return (
    <div className="life-battle" role="dialog" aria-modal="true" aria-label={`Encounter: ${def.title}`}>
      <div className="life-battle-scroll life-enc">
        {/* One character a line, top to bottom, so it reads the same in any font. */}
        <div className="life-enc-banner" lang="ja" aria-hidden>
          {[...def.jp].map((ch, i) => (
            <span key={i}>{ch}</span>
          ))}
        </div>
        <div className="life-enc-body">
          <header>
            <h2>{def.title}</h2>
            <p className="faint">
              Age {life.age} · {kindName} <span lang="ja">{kindJp}</span>
              {terrain ? ` · ${terrain.name}` : ""}
            </p>
          </header>
          <p className="life-enc-scene">{scene}</p>
          <dl className="life-enc-foe">
            <div>
              <dt>Who</dt>
              <dd>{cap(foe.name)}</dd>
            </div>
            <div>
              <dt>Nature</dt>
              <dd>
                {n ? (
                  <>
                    <span className="life-heart-seal" lang="ja" aria-hidden>
                      {n.jp}
                    </span>{" "}
                    <span title={n.blurb}>{n.name}</span>
                  </>
                ) : (
                  <>
                    <span className="life-heart-seal" lang="ja" aria-hidden>
                      獣
                    </span>{" "}
                    A beast
                  </>
                )}
              </dd>
            </div>
            <div>
              <dt>Strength</dt>
              <dd>{strengthWords(ratio)}</dd>
            </div>
            {crew > 0 && (
              <div>
                <dt>With them</dt>
                <dd>{crew} more</dd>
              </div>
            )}
            {waves > 0 && (
              <div>
                <dt>Waves</dt>
                <dd>{waves}</dd>
              </div>
            )}
            <div>
              <dt>Stakes</dt>
              <dd>{deadly(def.lethal)}</dd>
            </div>
            {who && feeling(who) && (
              <div>
                <dt>Toward you</dt>
                <dd>{cap(feeling(who)!)}</dd>
              </div>
            )}
          </dl>
          {terrain && <p className="faint life-enc-ground">{terrain.note}</p>}
          <h3 className="life-enc-h">How do you go in?</h3>
          <ul className="life-spoils-list life-enc-ways">
            {p.options.map((o, i) => {
              const m = /\s*\((\d+)%\)$/.exec(o.label);
              const label = m ? o.label.slice(0, m.index) : o.label;
              return (
                <li key={o.id}>
                  <button className={`btn ${i === 0 ? "primary" : ""}`} autoFocus={i === 0} onClick={() => props.onChoose(o.id)} aria-label={o.label}>
                    {label}
                    {m && <span className="life-enc-odds">{m[1]}%</span>}
                  </button>
                  <span className="faint">{wayNote(o.id, { n, ward, kind: def.kind, walk: def.walk, group: crew + waves > 0 })}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

export type { Life };
