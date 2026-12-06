import { useEffect, useState } from "react";
import { cleanupScan, openShortcut, runCleanup } from "../api";
import { bytes } from "../format";
import { Modal } from "../components/Modal";
import { DiskMap } from "../components/DiskMap";
import type { CleanupCategory, CleanupResult, CleanupScan } from "../types";

const METHOD_LABEL: Record<CleanupCategory["method"], string> = {
  delete: "Deleted permanently (apps recreate these)",
  recycleBin: "Moved to the Recycle Bin",
  emptyRecycleBin: "Permanent: can't be undone",
  windowsTool: "Handled by Windows",
};

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function CleanupPage({ notify, onChanged }: { notify: (m: string) => void; onChanged: () => void }) {
  const [scan, setScan] = useState<CleanupScan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [downloads, setDownloads] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CleanupResult | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const s = await cleanupScan();
      setScan(s);
      setSelected(new Set(s.categories.filter((c) => c.defaultSelected && !c.blocked).map((c) => c.id)));
      setDownloads(new Set());
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const toggleSet = (set: Set<string>, id: string) => {
    const n = new Set(set);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  };

  const cats = scan?.categories ?? [];
  const downloadsCat = cats.find((c) => c.method === "recycleBin");
  const chosen = cats.filter((c) => c.method !== "recycleBin" && selected.has(c.id));
  const pickedDownloads = downloadsCat?.items.filter((i) => downloads.has(i.id)) ?? [];
  const selectedBytes =
    chosen.reduce((a, c) => a + c.bytes, 0) + pickedDownloads.reduce((a, i) => a + i.bytes, 0);
  const nothingSelected = chosen.length === 0 && pickedDownloads.length === 0;

  async function clean() {
    setRunning(true);
    try {
      const r = await runCleanup({
        categories: [...chosen.map((c) => c.id), ...(pickedDownloads.length ? [downloadsCat!.id] : [])],
        downloadIds: pickedDownloads.map((i) => i.id),
      });
      setResult(r);
      setConfirming(false);
      notify(`Freed ${bytes(r.freedBytes)}.`);
      onChanged();
      await load();
    } catch (e) {
      notify(errMsg(e));
      setConfirming(false);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Free up space</h1>
          <p className="muted">
            Clears leftovers that apps recreate when needed. Nothing is removed until you confirm, and shader caches
            are never touched because deleting them causes stutter.
          </p>
        </div>
        <button className="btn" onClick={load} disabled={loading || running}>
          {loading ? "Looking…" : "Look again"}
        </button>
      </div>

      {result && <ResultCard result={result} onClose={() => setResult(null)} />}

      {error && <div className="card notice error">{error}</div>}

      {loading && !scan && (
        <div className="card loading-card">
          <div className="spinner small" aria-hidden /> Measuring temporary files, caches and leftovers…
        </div>
      )}

      {scan && (
        <section className="card clean-list">
          {cats.length === 0 && <div className="empty">Nothing to clean up right now.</div>}
          {cats.map((c) => {
            const isDownloads = c.method === "recycleBin";
            const isTool = c.method === "windowsTool";
            const allDl = isDownloads && c.items.length > 0 && c.items.every((i) => downloads.has(i.id));
            const someDl = isDownloads && c.items.some((i) => downloads.has(i.id));
            const checked = isDownloads ? allDl : selected.has(c.id);
            const open = expanded.has(c.id);
            return (
              <div key={c.id} className={`clean-row ${c.blocked ? "blocked" : ""}`}>
                <div className="clean-main">
                  {isTool ? (
                    <span className="checkbox-spacer" />
                  ) : (
                    <input
                      type="checkbox"
                      aria-label={c.title}
                      checked={checked}
                      ref={(el) => {
                        if (el) el.indeterminate = isDownloads && someDl && !allDl;
                      }}
                      disabled={!!c.blocked || running}
                      onChange={() =>
                        isDownloads
                          ? setDownloads(allDl ? new Set() : new Set(c.items.map((i) => i.id)))
                          : setSelected((s) => toggleSet(s, c.id))
                      }
                    />
                  )}
                  <div className="clean-text">
                    <div className="clean-title">
                      <strong>{c.title}</strong>
                      <span className="clean-size">{isTool ? "" : bytes(c.bytes)}</span>
                    </div>
                    <p className="muted">{c.description}</p>
                    <div className="clean-meta">
                      <span className={`tag method-${c.method}`}>{METHOD_LABEL[c.method]}</span>
                      {!isTool && c.files > 0 && (
                        <span className="sub">
                          {c.files.toLocaleString()} {c.files === 1 ? "file" : "files"}
                        </span>
                      )}
                      {(c.locations.length > 0 || isDownloads) && (
                        <button className="linkish" onClick={() => setExpanded((s) => toggleSet(s, c.id))}>
                          {open ? "Hide" : isDownloads ? "Choose files" : "Show folders"}
                        </button>
                      )}
                      {c.shortcut && (
                        <button className="btn small" onClick={() => openShortcut(c.shortcut!.id).catch((e) => notify(errMsg(e)))}>
                          {c.shortcut.label} →
                        </button>
                      )}
                    </div>
                    {c.blocked && <p className="blocked-note">⚠ {c.blocked} Then click "Look again".</p>}
                    {open && !isDownloads && (
                      <ul className="locations">
                        {c.locations.map((l) => (
                          <li key={l}>{l}</li>
                        ))}
                      </ul>
                    )}
                    {open && isDownloads && (
                      <ul className="pick-list compact">
                        {c.items.map((i) => (
                          <li key={i.id}>
                            <label>
                              <input
                                type="checkbox"
                                checked={downloads.has(i.id)}
                                disabled={running}
                                onChange={() => setDownloads((s) => toggleSet(s, i.id))}
                              />
                              <span className="pick-main row">
                                <span className="pick-title">{i.name}</span>
                                <span className="sub">
                                  {bytes(i.bytes)} · {i.ageDays >= 60 ? `${Math.round(i.ageDays / 30)} months` : `${i.ageDays} days`} old
                                </span>
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {scan && cats.some((c) => c.method !== "windowsTool") && (
        <div className="clean-bar card">
          <span>
            Selected: <strong>{bytes(selectedBytes)}</strong>
          </span>
          <button className="btn primary" disabled={nothingSelected || running} onClick={() => setConfirming(true)}>
            Clean up {bytes(selectedBytes)}
          </button>
        </div>
      )}

      <DiskMap notify={notify} />

      {confirming && (
        <Modal
          title={`Clean up ${bytes(selectedBytes)}?`}
          busy={running}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirming(false)} disabled={running}>
                Cancel
              </button>
              <button className="btn primary" onClick={clean} disabled={running}>
                {running ? "Cleaning…" : "Clean up"}
              </button>
            </>
          }
        >
          <ul className="confirm-list">
            {chosen.map((c) => (
              <li key={c.id}>
                <span>{c.title}</span>
                <span className="sub">{bytes(c.bytes)}</span>
              </li>
            ))}
            {pickedDownloads.length > 0 && (
              <li>
                <span>
                  {pickedDownloads.length} old download{pickedDownloads.length === 1 ? "" : "s"} → Recycle Bin
                </span>
                <span className="sub">{bytes(pickedDownloads.reduce((a, i) => a + i.bytes, 0))}</span>
              </li>
            )}
          </ul>
          <p className="muted">
            Temporary files and caches are deleted permanently; apps recreate them when needed. Files that are in use
            are skipped.
            {chosen.some((c) => c.method === "emptyRecycleBin") && " Emptying the Recycle Bin can't be undone."}
          </p>
        </Modal>
      )}
    </div>
  );
}

function ResultCard({ result, onClose }: { result: CleanupResult; onClose: () => void }) {
  const errors = result.categories.filter((c) => c.error);
  return (
    <section className="card result-card">
      <div className="result-head">
        <div>
          <span className="result-big">Freed {bytes(result.freedBytes)}</span>
          <span className="muted">
            {result.deletedFiles.toLocaleString()} files removed
            {result.skippedFiles > 0 && ` · ${result.skippedFiles.toLocaleString()} in use and left alone (that's normal)`}
          </span>
        </div>
        <button className="btn ghost small" onClick={onClose} aria-label="Dismiss">
          ✕
        </button>
      </div>
      {errors.map((c) => (
        <p key={c.id} className="blocked-note">
          {c.title}: {c.error}
        </p>
      ))}
    </section>
  );
}
