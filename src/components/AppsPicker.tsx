import { useEffect, useState } from "react";
import { Modal } from "./Modal";
import { runningApps } from "../api";
import { bytes, errMsg } from "../format";
import type { RunningApp } from "../types";

/**
 * "Close background apps": lists the apps Kakusei knows how to close and
 * reopen, biggest first. Ticks the ones that are safe to close plus the one
 * the finding was about.
 */
export function AppsPicker(props: {
  focus: string | null;
  busy: boolean;
  onCancel: () => void;
  onApply: (ids: string[]) => void;
}) {
  const [apps, setApps] = useState<RunningApp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    runningApps()
      .then((list) => {
        setApps(list);
        setPicked(new Set(list.filter((a) => a.recommended || a.id === props.focus).map((a) => a.id)));
      })
      .catch((e) => setError(errMsg(e)));
  }, [props.focus]);

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const freed = (apps ?? []).filter((a) => picked.has(a.id)).reduce((n, a) => n + a.memoryBytes, 0);

  return (
    <Modal
      title="Close background apps"
      wide
      busy={props.busy}
      onClose={props.onCancel}
      footer={
        <>
          <span className="muted footer-note">Undo in Changes opens them again.</span>
          <button className="btn" onClick={props.onCancel} disabled={props.busy}>
            Cancel
          </button>
          <button className="btn primary" disabled={picked.size === 0 || props.busy} onClick={() => props.onApply([...picked])}>
            {props.busy
              ? "Closing…"
              : `Close ${picked.size} app${picked.size === 1 ? "" : "s"}${freed ? ` (frees about ${bytes(freed)})` : ""}`}
          </button>
        </>
      }
    >
      <p className="muted">
        Each app is asked to close the normal way first, the same as clicking its X, so it can save. Anything still open
        after a few seconds is ended. Windows' own programs are never on this list.
      </p>
      {error && <p className="error-text">{error}</p>}
      {!apps && !error && <p className="muted">Looking at what's running…</p>}
      {apps && apps.length === 0 && (
        <div className="empty card">
          No apps Kakusei can close are running. What's using your RAM now is mostly Windows itself, which always takes 2
          to 3 GB.
        </div>
      )}
      {apps && apps.length > 0 && (
        <ul className="pick-list">
          {apps.map((a) => (
            <li key={a.id}>
              <label>
                <input type="checkbox" checked={picked.has(a.id)} disabled={props.busy} onChange={() => toggle(a.id)} />
                <span className="pick-main">
                  <span className="pick-title">
                    {a.name}
                    <span className="pick-size">{bytes(a.memoryBytes)}</span>
                    {a.recommended && <span className="advice advice-disable">Safe to close</span>}
                  </span>
                  <span className="pick-sub">
                    {a.why}
                    {!a.canReopen && " Undo can't open this one again for you (it's a Microsoft Store app)."}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
