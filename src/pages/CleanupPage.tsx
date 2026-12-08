import { useEffect, useState } from "react";
import { cleanupScan, freeHeldSpace, openShortcut, runCleanup } from "../api";
import { bytes, untilDay } from "../format";
import { Modal } from "../components/Modal";
import { DiskMap } from "../components/DiskMap";
import type { CleanupCategory, CleanupResult, CleanupScan } from "../types";

function methodLabel(c: CleanupCategory, keep: boolean): string {
  switch (c.method) {
    case "delete":
      return c.undoable && keep ? "Kept 3 days so you can undo" : "Deleted for good (apps recreate these)";
    case "recycleBin":
      return "Moved to the Recycle Bin";
    case "emptyRecycleBin":
      return "Permanent: can't be undone";
    case "windowsTool":
      return "Handled by Windows";
  }
}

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
  const [keep, setKeep] = useState(true);
  const [freeing, setFreeing] = useState<"ask" | "busy" | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const s = await cleanupScan();
      setScan(s);
      setKeep(s.holdRecommended);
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
        keepForUndo: keep,
      });
      setResult(r);
      setConfirming(false);
      notify(r.heldBytes > 0 ? `Cleaned up ${bytes(r.freedBytes)}. Undo it in Changes for 3 days.` : `Freed ${bytes(r.freedBytes)}.`);
      onChanged();
      await load();
    } catch (e) {
      notify(errMsg(e));
      setConfirming(false);
    } finally {
      setRunning(false);
    }
  }

  async function freeHeld() {
    setFreeing("busy");
    try {
      const n = await freeHeldSpace();
      setResult(null); // it said "kept until …", which isn't true any more
      notify(`Freed ${bytes(n)}. Those cleanups can't be undone any more.`);
      onChanged();
      await load();
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setFreeing(null);
    }
  }

  const held = scan?.held;
  const keepable = chosen.filter((c) => c.method === "delete" && c.undoable);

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

      {held && held.bytes > 0 && (
        <section className="card held-card">
          <div>
            <strong>{bytes(held.bytes)} kept so you can undo</strong>
            <p className="muted">
              {held.batches === 1 ? "Your last cleanup" : `${held.batches} cleanups`} can still be undone in Changes.
              {held.nextPurgeUnix && ` Kakusei deletes the copies for good on ${untilDay(held.nextPurgeUnix)}${held.batches > 1 ? " (oldest first)" : ""}, and the space comes back then.`}
            </p>
          </div>
          <button className="btn" onClick={() => setFreeing("ask")} disabled={running || freeing !== null}>
            Free the space now
          </button>
        </section>
      )}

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
                      <span className={`tag method-${c.method} ${c.method === "delete" && c.undoable && keep ? "undoable" : ""}`}>{methodLabel(c, keep)}</span>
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
          {keepable.length > 0 && (
            <label className="check-row">
              <input type="checkbox" checked={keep} onChange={() => setKeep((k) => !k)} disabled={running} />
              <span>
                <strong>Keep them for 3 days so I can undo</strong>
                <span className="sub">
                  {keep
                    ? "The files move to a hidden Kakusei folder on the same drive. Undo in Changes puts them back; after 3 days they're deleted and the space comes back."
                    : "Deleted straight away. The space comes back now, but this can't be undone."}
                  {!scan?.holdRecommended && " Your drive is nearly full, so deleting straight away is suggested."}
                </span>
              </span>
            </label>
          )}
          <p className="muted">
            Apps recreate caches and temporary files when they need them. Files that are in use are skipped.
            {chosen.some((c) => c.method === "emptyRecycleBin") && " Emptying the Recycle Bin can't be undone."}
            {keep && chosen.some((c) => c.method === "delete" && !c.undoable) &&
              ` Undo can't bring back: ${chosen.filter((c) => c.method === "delete" && !c.undoable).map((c) => c.title).join(", ")} (they're on another drive or too big to keep).`}
          </p>
        </Modal>
      )}

      {freeing && held && (
        <Modal
          title={`Free ${bytes(held.bytes)} now?`}
          busy={freeing === "busy"}
          onClose={() => setFreeing(null)}
          footer={
            <>
              <button className="btn" onClick={() => setFreeing(null)} disabled={freeing === "busy"}>
                Cancel
              </button>
              <button className="btn primary danger" onClick={freeHeld} disabled={freeing === "busy"}>
                {freeing === "busy" ? "Deleting…" : "Delete them for good"}
              </button>
            </>
          }
        >
          <p>
            This deletes the copies kept from {held.batches === 1 ? "your last cleanup" : `your last ${held.batches} cleanups`} (
            {held.files.toLocaleString()} files). You get the space back now, but those cleanups can't be undone any
            more.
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
          <span className="result-big">
            {result.heldBytes > 0 ? "Cleaned up" : "Freed"} {bytes(result.freedBytes)}
          </span>
          <span className="muted">
            {result.deletedFiles.toLocaleString()} files {result.heldBytes > 0 ? "cleaned up" : "removed"}
            {result.skippedFiles > 0 && ` · ${result.skippedFiles.toLocaleString()} in use and left alone (that's normal)`}
          </span>
          {result.heldBytes > 0 && result.undoUntilUnix && (
            <span className="muted">
              {result.heldBytes === result.freedBytes ? "All of it is" : `${bytes(result.heldBytes)} is`} kept until{" "}
              {untilDay(result.undoUntilUnix)} so you can undo this in Changes. The space comes back after that.
            </span>
          )}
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
