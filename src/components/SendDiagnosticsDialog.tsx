import { useEffect, useState } from "react";
import { Modal } from "./Modal";
import { isDesktop, listChanges, sendDiagnostics, vpnStatus } from "../api";
import { claudeReport, issueReport, issueTitle, type DiagnosticsInput } from "../diagnostics";
import { errMsg } from "../format";
import type { ScanReport } from "../types";

/** The scan plus what else the report shows: recent changes and the last
 *  network checks. Either can be missing; the report says less then. */
export async function diagnosticsInput(scan: ScanReport): Promise<DiagnosticsInput> {
  const [changes, vpn] = await Promise.allSettled([listChanges(), vpnStatus()]);
  return {
    scan,
    changes: changes.status === "fulfilled" ? changes.value : null,
    vpn: vpn.status === "fulfilled" ? vpn.value : null,
  };
}

/** "Copy report for Claude": everything, as Markdown. */
export async function copyClaudeReport(scan: ScanReport): Promise<void> {
  await navigator.clipboard.writeText(claudeReport(await diagnosticsInput(scan)));
}

type Phase = { kind: "loading" } | { kind: "ready"; text: string } | { kind: "sent"; text: string };

/**
 * Send to the developer: shows exactly what goes into a public GitHub issue,
 * copies it, and opens Kakusei's diagnostics form. Nothing is sent until the
 * user pastes it and submits the form on GitHub.
 */
export function SendDiagnosticsDialog(props: { scan: ScanReport; notify: (m: string) => void; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { scan } = props;

  useEffect(() => {
    let live = true;
    diagnosticsInput(scan).then((input) => live && setPhase({ kind: "ready", text: issueReport(input) }));
    return () => {
      live = false;
    };
  }, [scan]);

  const text = phase.kind === "loading" ? null : phase.text;

  async function copy(): Promise<boolean> {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      props.notify("Couldn't access the clipboard.");
      return false;
    }
  }

  async function send() {
    if (!text || !(await copy())) return;
    setBusy(true);
    setError(null);
    try {
      await sendDiagnostics(issueTitle(scan));
      setPhase({ kind: "sent", text });
    } catch (e) {
      setError(`Couldn't open GitHub: ${errMsg(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function copyAgain() {
    if (await copy()) props.notify("Report copied again.");
  }

  return (
    <Modal
      title="Send a report to the developer"
      wide
      busy={busy}
      onClose={props.onClose}
      footer={
        phase.kind === "sent" ? (
          <>
            <button className="btn" onClick={copyAgain}>
              Copy again
            </button>
            <button className="btn primary" onClick={props.onClose}>
              Done
            </button>
          </>
        ) : (
          <>
            <button className="btn" onClick={props.onClose} disabled={busy}>
              Cancel
            </button>
            <button className="btn primary" onClick={send} disabled={!text || busy}>
              {busy ? "Opening GitHub…" : "Copy and open GitHub"}
            </button>
          </>
        )
      }
    >
      {phase.kind === "sent" ? (
        isDesktop ? (
          <div className="send-steps">
            <p>The report is copied. GitHub's form is opening in your browser:</p>
            <ol>
              <li>Sign in to GitHub if it asks.</li>
              <li>
                Click in the <strong>Report</strong> box and press <kbd>Ctrl</kbd>+<kbd>V</kbd>.
              </li>
              <li>Say what happened if you like, then submit it.</li>
            </ol>
            <p className="muted">Lost it? Copy again puts the report back on the clipboard.</p>
          </div>
        ) : (
          <div className="send-steps">
            <p>The report is copied.</p>
            <p className="muted">
              In the browser preview GitHub doesn't open, because this report is sample data. In the desktop app, GitHub's
              form opens now: you paste the report into its Report box and submit it.
            </p>
          </div>
        )
      ) : (
        <>
          <p>
            Reports show the developer what to fix next. Kakusei copies the report below and opens a new issue on its
            GitHub page; you paste it there and submit it. You need a free GitHub account.
          </p>
          <div className="notice warning">
            <p>
              <strong>The issue is public:</strong> anyone can read it. Kakusei left out your user name, folder paths,
              e-mail and network addresses. Read it below first: it's exactly what you'll send.
            </p>
          </div>
          {text ? (
            <div className="code-block send-preview">
              <pre aria-label="Report to send" tabIndex={0}>
                <code>{text}</code>
              </pre>
            </div>
          ) : (
            <p className="muted">Putting the report together…</p>
          )}
          {error && <p className="error-text">{error}</p>}
          <p className="muted small">Nothing is sent until you submit it on GitHub.</p>
        </>
      )}
    </Modal>
  );
}
