// Kakusei Life 0.32: the threads on the Soul tab (how many scenes your soul has
// met, of each kind, and the cast you know in this life) and their pace in the menu.
import type { Life } from "../life/core";
import type { Legacy } from "../life/legacy";
import { callOf, PACES, PACE_DEFAULT, THREAD_KINDS, threadsSeen } from "../life/threads";
import { CAST } from "../life/threads-cast";
import { THREADS } from "../life/threads-all";

/** Scenes this soul has met, in any life, this one included. */
export function threadsMet(legacy: Legacy, life?: Life | null): Set<string> {
  return new Set([...(legacy.threads ?? []), ...(life ? threadsSeen(life.flags) : [])]);
}

export function ThreadsPanel(props: { life: Life; legacy: Legacy }) {
  const { life, legacy } = props;
  const met = threadsMet(legacy, life);
  const known = new Set(THREADS.map((t) => t.id));
  const got = [...met].filter((id) => known.has(id)).length;
  const cast = CAST.map((m) => ({ m, part: life.flags[`cast:${m.id}`] ?? 0, p: life.people.find((x) => x.cast === m.id) })).filter((x) => x.part > 0 && x.p);
  return (
    <>
      <h3>
        <span lang="ja" aria-hidden>
          縁{" "}
        </span>
        Scenes met: {got} of {THREADS.length}
      </h3>
      <p className="faint">
        Questions of a life, each with two or three answers: of the worlds, of a life's stages, of each people, at a breakthrough, with the people you know,
        and the arcs of the cast. They never change who you chose to be. How often they come is in the menu's settings.
      </p>
      <ul className="life-threads" aria-label="Scenes met, by kind">
        {THREAD_KINDS.map((k) => {
          const all = THREADS.filter((t) => t.kind === k.id);
          const n = all.filter((t) => met.has(t.id)).length;
          return (
            <li key={k.id} title={k.blurb}>
              <span lang="ja" aria-hidden>
                {k.jp}
              </span>
              <strong>{k.name}</strong>
              <span className="faint">
                {n} of {all.length}
              </span>
              <span className="life-collection-bar" aria-hidden>
                <i style={{ width: `${Math.round((n / Math.max(1, all.length)) * 100)}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      {cast.length > 0 && (
        <>
          <h4>The cast you know in this life</h4>
          <ul className="life-cast" aria-label="The cast you know in this life">
            {cast.map(({ m, part, p }) => (
              <li key={m.id}>
                <strong>{m.name}</strong> <span className="faint">{p!.alive ? `· scene ${part} of 3` : "· gone"}</span>
                <div className="faint small">{m.note}</div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function PaceSetting(props: { pace: number; onPace: (n: number) => void }) {
  return (
    <fieldset className="life-pace">
      <legend>Scenes of a life (the 0.32 questions)</legend>
      <div className="life-pace-options" role="radiogroup" aria-label="How often scenes come">
        {[...PACES].reverse().map((p) => (
          <label key={p.id} className={`life-pace-option ${props.pace === p.id ? "on" : ""}`}>
            <input type="radio" name="life-pace" checked={props.pace === p.id} onChange={() => props.onPace(p.id)} />
            {p.name}
            {p.id === PACE_DEFAULT ? <span className="faint"> (default)</span> : null}
          </label>
        ))}
      </div>
      <p className="faint small">
        {props.pace === 0 ? "Off: no scenes come; the year's usual events still do." : `About ${Math.round((PACES.find((p) => p.id === props.pace)?.chance ?? 0) * 100)}% of years bring one, when nothing else is waiting on you.`}{" "}
        Kept on this PC; it changes no life's choices.
      </p>
    </fieldset>
  );
}

/** A line above a scene's question: what kind of scene it is, and for the cast, which of their three. */
export function ThreadTag(props: { event: string }) {
  if (!props.event.startsWith("th:")) return null;
  const t = THREADS.find((x) => `th:${x.id}` === props.event);
  const k = t && THREAD_KINDS.find((x) => x.id === t.kind);
  if (!t || !k) return null;
  return (
    <p className="life-thread-tag">
      <span lang="ja" aria-hidden>
        {k.jp}
      </span>{" "}
      {t.kind === "break" ? "Breakthrough" : k.name}
      {t.cast ? ` · ${callOf(t.cast.member)}, scene ${t.cast.part} of 3` : ""}
    </p>
  );
}
