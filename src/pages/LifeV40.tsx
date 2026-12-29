// Kakusei Life 0.40: the dock under Age up and the keys.
// - The strip under Age up: Again (the last action, once more), your pins (up to eight actions from any tab, used from
//   every tab), the action you're watching (what it still needs), and Find.
// - Find anything to do (/): every action in every tab with its tab, its cost and why it's locked; do it, go to its
//   tab, pin it or watch it.
// - Keys: Y ages up a year, R does it again, 1-9 and 0 switch tabs, / finds, ? lists the keys. Never while you type
//   or with a window open.
// The rules are in src/life/dock.ts.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "../components/Modal";
import type { Life } from "../life/core";
import { actions, type ActionView } from "../life/engine";
import { PIN_MAX, dockOf, findActions, tabOf, viewOf } from "../life/dock";

export type TabRef = { id: string; label: string; jp: string };

/** The dock, for the pin and watch strip on every action row (none outside a life). */
export const DockCtx = createContext<{ pins: string[]; watch?: string; onPin: (id: string) => void; onWatch: (id: string) => void } | null>(null);

/** The strip beside an action: pin it to the dock (留), and for a locked one, watch it (待). */
export function DockToggles(props: { a: ActionView }) {
  const dock = useContext(DockCtx);
  if (!dock) return null;
  const { a } = props;
  const pinned = dock.pins.includes(a.id);
  const full = !pinned && dock.pins.length >= PIN_MAX;
  const watching = dock.watch === a.id;
  return (
    <span className="life-act-side">
      <button
        className={pinned ? "on" : ""}
        data-pin-toggle={a.id}
        aria-pressed={pinned}
        aria-label={`${pinned ? "Unpin" : "Pin"} ${a.label}`}
        title={full ? `The dock holds ${PIN_MAX} pins: take one off first` : pinned ? "Pinned under Age up: click to take it off" : "Pin it under Age up, to use from every tab"}
        disabled={full}
        onClick={() => dock.onPin(a.id)}
      >
        <span lang="ja" aria-hidden>
          留
        </span>
      </button>
      {a.can !== true && (
        <button
          className={watching ? "on" : ""}
          data-watch-toggle={a.id}
          aria-pressed={watching}
          aria-label={`${watching ? "Stop watching" : "Watch"} ${a.label}`}
          title={watching ? "Watching: you'll be told when it opens. Click to stop" : "Watch it: the dock shows what it still needs, and you're told when it opens"}
          onClick={() => dock.onWatch(a.id)}
        >
          <span lang="ja" aria-hidden>
            待
          </span>
        </button>
      )}
    </span>
  );
}

/** An action row: the action, and beside it the pin and watch strip when there's a dock. */
export function useDockRow(id: string) {
  const dock = useContext(DockCtx);
  return dock ? { pinned: dock.pins.includes(id), watched: dock.watch === id } : undefined;
}

const costLine = (a: ActionView) => (a.cost === 0 ? "free" : `${a.cost} ${a.group === "people" ? "social" : a.cost === 1 ? "action" : "actions"}`);

/** The strip under Age up: Again, pins, the watched action, Find. Shows nothing for the dead. */
export function DockStrip(props: { life: Life; tabs: TabRef[]; onAct: (id: string) => void; onPin: (id: string) => void; onWatch: (id: string) => void; onFind: () => void; onKeys: () => void }) {
  const { life } = props;
  if (!life.alive) return null;
  const all = actions(life);
  const d = dockOf(life);
  const waiting = !!life.pending;
  const last = viewOf(life, d.last, all);
  const watched = d.watch ? viewOf(life, d.watch, all) : undefined;
  const tabName = (a: ActionView) => props.tabs.find((t) => t.id === tabOf(a))?.label ?? a.group;
  const why = (a: ActionView | undefined) => (waiting ? "Answer the question first" : !a ? "Not on offer right now" : a.can === true ? `${a.blurb} (${costLine(a)}, ${tabName(a)} tab)` : a.can);
  return (
    <div className={`life-dockstrip${d.last || d.pins.length || d.watch ? "" : " slim"}`} role="region" aria-label="Pins and Again">
      {d.last && (
        <span className="life-dock-again">
          <button className="btn small" data-again disabled={waiting || last?.can !== true} title={why(last)} onClick={() => last && props.onAct(last.id)}>
            <span lang="ja" aria-hidden>
              再
            </span>{" "}
            Again: {last?.label ?? "not on offer now"}
            <kbd aria-hidden>R</kbd>
          </button>
          {last && !d.pins.includes(last.id) && (
            <button className="btn small ghost" aria-label={`Pin ${last.label}`} title={d.pins.length >= PIN_MAX ? `The dock holds ${PIN_MAX} pins: take one off first` : "Keep it on the dock, on every tab"} disabled={d.pins.length >= PIN_MAX} onClick={() => props.onPin(last.id)}>
              Pin
            </button>
          )}
        </span>
      )}
      {d.pins.length > 0 && (
        <ul className="life-pins" aria-label={`Pinned (${d.pins.length} of ${PIN_MAX})`}>
          {d.pins.map((id) => {
            const a = viewOf(life, id, all);
            return (
              <li key={id} className={a ? "" : "faint"}>
                <button className="btn small" data-pin={id} disabled={waiting || a?.can !== true} title={why(a)} onClick={() => a && props.onAct(id)}>
                  {a?.label ?? `${id.split(":")[0]}: not on offer now`}
                </button>
                <button className="life-pin-off" aria-label={`Unpin ${a?.label ?? id}`} title="Take it off the dock" onClick={() => props.onPin(id)}>
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {d.watch && (
        <span className="life-watch" role="status" title="You'll be told the moment it opens">
          <span lang="ja" aria-hidden>
            待
          </span>{" "}
          {/* One span: the strip's gap would otherwise sit between the name and its colon. */}
          <span className="life-watch-text">
            Watching <b>{watched?.label ?? "an action not on offer now"}</b>
            {watched && watched.can !== true ? `: ${watched.can}` : watched ? ": open now" : ""}
          </span>
          <button className="life-pin-off" aria-label="Stop watching" title="Stop watching" onClick={() => props.onWatch(d.watch!)}>
            ×
          </button>
        </span>
      )}
      <span className="life-dockstrip-end">
        <button className="btn small" onClick={props.onFind} aria-label="Find anything to do" title="Find anything to do (/): every action in every tab, what it costs, where it is, why it's locked">
          <span lang="ja" aria-hidden>
            探
          </span>{" "}
          Find <kbd aria-hidden>/</kbd>
        </button>
        <button className="btn small ghost" onClick={props.onKeys} aria-label="Keys" title="The Life page's keys (?)">
          ?
        </button>
      </span>
    </div>
  );
}

/** The finder shows this many at once; type to narrow it. */
const SHOWN = 60;

/** Find anything to do: a search over every action, in every tab. */
export function ActionFinder(props: { life: Life; tabs: TabRef[]; onAct: (id: string) => void; onTab: (id: string) => void; onPin: (id: string) => void; onWatch: (id: string) => void; onClose: () => void }) {
  const { life } = props;
  const [q, setQ] = useState("");
  const [lockedToo, setLockedToo] = useState(true);
  const all = useMemo(() => actions(life), [life]);
  const matches = findActions(life, q, Infinity, lockedToo ? all : all.filter((a) => a.can === true));
  const found = matches.slice(0, SHOWN);
  const open = all.filter((a) => a.can === true).length;
  const d = dockOf(life);
  const waiting = !!life.pending;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const tabOfA = (a: ActionView) => props.tabs.find((t) => t.id === tabOf(a));
  return (
    <Modal
      title="Find anything to do"
      wide
      className="life-finder"
      onClose={props.onClose}
      footer={
        <button className="btn primary" onClick={props.onClose}>
          Done
        </button>
      }
    >
      <div className="life-finder-bar">
        <input
          ref={input}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            // Enter does the first match you can do.
            const first = found.find((a) => a.can === true);
            if (e.key === "Enter" && first && !waiting) {
              e.preventDefault();
              props.onAct(first.id);
            }
          }}
          placeholder="Search every action: train, fight, a person, a place, a school..."
          aria-label="Search every action"
        />
        <label>
          <input type="checkbox" checked={lockedToo} onChange={(e) => setLockedToo(e.target.checked)} /> Locked ones too
        </label>
      </div>
      <p className="faint life-finder-count" role="status">
        {matches.length === 0
          ? "Nothing matches."
          : `${matches.length} ${matches.length === 1 ? "match" : "matches"}${matches.length > SHOWN ? `, the first ${SHOWN} shown` : ""} · ${open} of ${all.length} actions open now${q ? "" : ", what you can do first"}`}
      </p>
      <ul className="life-finder-list">
        {found.map((a) => {
          const t = tabOfA(a);
          const ok = a.can === true;
          const pinned = d.pins.includes(a.id);
          return (
            <li key={a.id} className={ok ? "" : "life-finder-locked"} data-found={a.id}>
              <div className="life-finder-what">
                <b>{a.label}</b>
                <span className="faint">
                  {t ? (
                    <>
                      <span lang="ja" aria-hidden>
                        {t.jp}
                      </span>{" "}
                      {t.label}
                    </>
                  ) : (
                    a.group
                  )}{" "}
                  · {costLine(a)}
                </span>
                <span className="life-finder-why">{ok ? a.blurb : `Locked: ${a.can}`}</span>
              </div>
              <div className="row-actions">
                {ok && (
                  <button className="btn small primary" disabled={waiting} onClick={() => props.onAct(a.id)} aria-label={`Do it: ${a.label}`}>
                    Do it
                  </button>
                )}
                {t && (
                  <button className="btn small" onClick={() => props.onTab(t.id)} aria-label={`Go to ${t.label} for ${a.label}`}>
                    Go to {t.label}
                  </button>
                )}
                <button className="btn small" onClick={() => props.onPin(a.id)} disabled={!pinned && d.pins.length >= PIN_MAX} title={!pinned && d.pins.length >= PIN_MAX ? `The dock holds ${PIN_MAX} pins: take one off first` : undefined} aria-label={`${pinned ? "Unpin" : "Pin"} ${a.label}`}>
                  {pinned ? "Unpin" : "Pin"}
                </button>
                {!ok && (
                  <button className="btn small" onClick={() => props.onWatch(a.id)} aria-label={`${d.watch === a.id ? "Stop watching" : "Watch"} ${a.label}`}>
                    {d.watch === a.id ? "Watching" : "Watch"}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

export const KEYS: [string, string][] = [
  ["Y", "Age up a year"],
  ["R", "Again: the last action you took"],
  ["1 to 9, 0", "Switch to the first ten tabs"],
  ["/", "Find anything to do"],
  ["?", "These keys"],
  ["Esc", "The menu (or close a window)"],
];

/** The Life page's keys. */
export function KeysHelp(props: { tabs: TabRef[]; onClose: () => void }) {
  return (
    <Modal
      title="Keys"
      className="life-keys"
      onClose={props.onClose}
      footer={
        <button className="btn primary" onClick={props.onClose}>
          Close
        </button>
      }
    >
      <dl className="life-keys-list">
        {KEYS.map(([k, what]) => (
          <div key={k}>
            <dt>
              <kbd>{k}</kbd>
            </dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
      <p className="faint">
        Tabs by number: {props.tabs.slice(0, 10).map((t, i) => `${(i + 1) % 10} ${t.label}`).join(" · ")}. Keys do nothing while you type in a box or while a window (a question, a fight, the menu) is open.
      </p>
    </Modal>
  );
}

/** True while typing or with a window open: keys leave the page alone then. */
export function keysBlocked(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return true;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return true;
  return !!document.querySelector('[aria-modal="true"]');
}

/** The Life page's keys, while it's showing a life. */
export function useLifeKeys(on: boolean, k: { age: () => void; again: () => void; tab: (n: number) => void; find: () => void; keys: () => void }) {
  const latest = useRef({ on, ...k });
  latest.current = { on, ...k };
  // Listening from the start, not from when the life has loaded: a key pressed as the page appeared used to be missed
  // (an effect that waited for the life could run after the first keypress; caught by a flaky e2e test).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const x = latest.current;
      if (!x.on || keysBlocked(e)) return;
      const key = e.key;
      if (key === "y" || key === "Y") x.age();
      else if (key === "r" || key === "R") x.again();
      else if (/^[0-9]$/.test(key)) x.tab(key === "0" ? 9 : Number(key) - 1);
      else if (key === "/") x.find();
      else if (key === "?") x.keys();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
