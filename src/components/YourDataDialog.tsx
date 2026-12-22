import { useEffect, useState } from "react";
import { yourData, yourDataDelete, yourDataQuit, yourDataShow } from "../api";
import { size as bytes } from "../format";
import type { DataDeleted, YourData } from "../types";
import { Modal } from "./Modal";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/**
 * Everything Kakusei keeps on this PC, and a way to delete all of it. There's
 * no account and no server: this folder and the window's own storage are it.
 */
export function YourDataDialog(props: { onClose: () => void; notify: (msg: string) => void; onOpen: (page: "family" | "changes" | "journal") => void }) {
  const [data, setData] = useState<YourData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<DataDeleted | null>(null);

  useEffect(() => {
    yourData().then(setData, (e) => setError(errMsg(e)));
  }, []);

  async function deleteAll() {
    setBusy(true);
    setError(null);
    try {
      const d = await yourDataDelete(word);
      // The window's own storage: look, last page, reminders already shown.
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch {
        /* nothing to clear */
      }
      setDone(d);
      setTimeout(() => yourDataQuit().catch(() => {}), 2500);
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Modal title="Your data is deleted" onClose={() => {}} busy footer={null}>
        <p>
          Deleted {bytes(done.bytes)} in {plural(done.files, "file")}. Kakusei is closing now. Next time it opens, it starts fresh, as if
          it was just installed.
        </p>
        {done.left.length > 0 && (
          <div className="notice warning">
            <p>A few things were in use and are still there. Delete the folder by hand once Kakusei has closed:</p>
            <ul className="data-left">
              {done.left.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        )}
      </Modal>
    );
  }

  const open = (page: "family" | "changes" | "journal") => {
    props.onOpen(page);
    props.onClose();
  };

  return (
    <Modal
      title="Your data"
      wide
      busy={busy}
      onClose={props.onClose}
      footer={
        <button className="btn" onClick={props.onClose} disabled={busy}>
          Close
        </button>
      }
    >
      <p className="muted">
        Kakusei has no account and no server. Everything it keeps is in one folder on this PC, plus the window's own small storage (your look,
        the last page). None of it is sent anywhere unless you use something that says it goes online, like Ask Kakusei.
      </p>
      {error && !confirming && <p className="form-error">{error}</p>}
      {!data && !error && <p className="muted">Adding it up…</p>}
      {data && (
        <>
          <div className="data-total">
            <div>
              <strong>{bytes(data.totalBytes)}</strong> in {plural(data.totalFiles, "file")}
              <span className="sub data-folder">{data.folder}</span>
            </div>
            <button className="btn small" onClick={() => yourDataShow().catch((e) => props.notify(errMsg(e)))}>
              Show the folder
            </button>
          </div>
          {data.groups.length === 0 ? (
            <p className="muted">Nothing yet.</p>
          ) : (
            <ul className="data-groups" aria-label="What Kakusei keeps">
              {data.groups.map((g) => (
                <li key={g.id}>
                  <div>
                    <strong>{g.label}</strong>
                    <span className="sub">{g.about}</span>
                  </div>
                  <span className="data-size">{bytes(g.bytes)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="sub">
            Not in this folder, and never deleted here: your music, pictures, games, books and journal entries you exported, and screenshots
            from the game window. They're your files, wherever you saved them.
          </p>

          <section className="data-danger" aria-label="Delete everything">
            <h3>Delete everything</h3>
            {data.familyOn ? (
              <div className="notice warning">
                <p>
                  Family controls are on. Their rules are kept by Windows in an administrator-only folder, so they'd stay on after your data
                  went. Turn them off in Family first (it needs the family password), then come back here.
                </p>
                <button className="btn small" onClick={() => open("family")}>
                  Open Family
                </button>
              </div>
            ) : !confirming ? (
              <>
                <p className="muted">
                  Removes all of the above from this PC and closes Kakusei. It can't be undone. Uninstalling Kakusei with "Delete the
                  application data" ticked does the same.
                </p>
                <button className="btn danger" onClick={() => setConfirming(true)}>
                  Delete everything…
                </button>
              </>
            ) : (
              <>
                <p>Before you do, this is what goes for good:</p>
                <ul className="data-warnings">
                  {data.journal && (
                    <li>
                      Your <strong>Journal</strong>, with its backups. To keep it, use <strong>Save an encrypted copy</strong> in the Journal
                      first.{" "}
                      <button className="linkish" onClick={() => open("journal")}>
                        Open the Journal
                      </button>
                    </li>
                  )}
                  {data.undoableChanges > 0 && (
                    <li>
                      {plural(data.undoableChanges, "change")} to Windows can still be undone. Afterwards they stay as they are, and Kakusei
                      can't undo them.{" "}
                      <button className="linkish" onClick={() => open("changes")}>
                        Open Changes
                      </button>
                    </li>
                  )}
                  {data.heldFiles > 0 && (
                    <li>
                      {plural(data.heldFiles, "file")} from Clean up ({bytes(data.heldBytes)}) waiting in the holding folder are deleted, not
                      put back.
                    </li>
                  )}
                  {data.deviceTracked && <li>This PC stops checking in to My devices, and its device key is removed from it.</li>}
                  <li>
                    Saved keys are removed from this PC. Keys you made at Anthropic or Roblox keep working there until you delete them on their
                    sites.
                  </li>
                </ul>
                <label className="field">
                  <span className="field-label">Type DELETE to confirm</span>
                  <input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" spellCheck={false} data-autofocus />
                </label>
                {error && <p className="form-error">{error}</p>}
                <div className="row-actions">
                  <button className="btn danger" disabled={busy || word.trim() !== "DELETE"} onClick={deleteAll}>
                    {busy ? "Deleting…" : "Delete everything and close Kakusei"}
                  </button>
                  <button className="btn ghost" disabled={busy} onClick={() => (setConfirming(false), setWord(""), setError(null))}>
                    Keep my data
                  </button>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </Modal>
  );
}
