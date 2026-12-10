import { useEffect, useState } from "react";
import { listChanges, undoChange } from "../api";
import type { ChangeRecord } from "../types";
import { untilDay } from "../format";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function when(unix: number): string {
  const s = Math.floor(Date.now() / 1000) - unix;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(unix * 1000).toLocaleDateString();
}

export function ChangesPage(props: { notify: (m: string) => void; onChanged: () => void; refreshKey: number }) {
  const [records, setRecords] = useState<ChangeRecord[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { notify, refreshKey } = props;

  useEffect(() => {
    listChanges()
      .then(setRecords)
      .catch((e) => notify(errMsg(e)));
  }, [refreshKey, notify]);

  async function undo(r: ChangeRecord) {
    setBusy(r.id);
    try {
      await undoChange(r.id);
      notify(`Undone: ${r.title}.`);
      setRecords(await listChanges());
      props.onChanged();
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Changes</h1>
          <p className="muted">
            Everything Kakusei has changed on this PC, in your game saves and in your Roblox game. Settings can be put back
            exactly as they were, and closed apps opened again. A cleanup can be undone for 3 days if you kept its files;
            downloads you removed are in the Recycle Bin. A save goes back to how it was until the game saves again.
          </p>
        </div>
      </div>
      {records && records.length === 0 && (
        <div className="card empty">No changes yet. Fixes you apply from a scan will show up here.</div>
      )}
      {records && records.length > 0 && (
        <ul className="card change-list">
          {records.map((r) => (
            <li key={r.id} className={r.undoneAtUnix ? "undone" : ""}>
              <div className="change-text">
                <strong>{r.title}</strong>
                {r.detail && <span className="sub">{r.detail}</span>}
                <span className="sub">
                  {when(r.appliedAtUnix)}
                  {r.undoneAtUnix && ` · undone ${when(r.undoneAtUnix)}`}
                  {!r.undoneAtUnix && !r.expired && r.undoUntilUnix && ` · can be undone until ${untilDay(r.undoUntilUnix)}`}
                </span>
              </div>
              {r.undoneAtUnix ? (
                <span className="tag">Undone</span>
              ) : r.expired ? (
                <span className="tag off" title="The copies kept for undo were deleted (after 3 days, or with Free the space now).">
                  Copies deleted
                </span>
              ) : r.undo ? (
                <button className="btn small" onClick={() => undo(r)} disabled={busy !== null}>
                  {busy === r.id ? "Undoing…" : "Undo"}
                </button>
              ) : (
                <span className="tag off">Can't be undone</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
