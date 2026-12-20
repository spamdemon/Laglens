import { useState } from "react";
import termsText from "../../TERMS.md?raw";
import privacyText from "../../PRIVACY.md?raw";
import { quitApp, termsAgree } from "../api";
import { errMsg } from "../format";
import type { TermsStatus } from "../types";
import { Logo } from "./Logo";
import { Markdown } from "./Markdown";

/**
 * Joins the hard-wrapped lines of the Markdown files into paragraphs, so they
 * flow to the box's width instead of breaking where the file's lines do.
 */
export function unwrap(md: string): string {
  return md.replace(/\r\n/g, "\n").replace(/([^\n])\n(?!\n|\s*[-*•]\s|\s*\d+[.)]\s|#)/g, "$1 ");
}

/**
 * The first thing Kakusei shows on a PC, and again whenever the terms change:
 * the Terms of Use and Privacy notice in full, the main points in a few
 * lines, and Agree or close. Nothing else runs until they're agreed to.
 */
export function TermsGate(props: { status: TermsStatus; onAgreed: (s: TermsStatus) => void }) {
  const [doc, setDoc] = useState<"terms" | "privacy">("terms");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = props.status.agreed !== null;

  async function agree() {
    setBusy(true);
    setError(null);
    try {
      props.onAgreed(await termsAgree(props.status.version));
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <div className="terms-gate">
      <div className="terms-card card" role="dialog" aria-modal="true" aria-labelledby="terms-title">
        <div className="terms-head">
          <Logo />
          <div>
            <h1 id="terms-title">{changed ? "Kakusei's terms have changed" : "Welcome to Kakusei"}</h1>
            <p className="muted">
              {changed ? "Please read the new " : "Before you start, please read the "}
              Terms of Use and Privacy notice (version {props.status.version}, {props.status.date}).
            </p>
          </div>
        </div>
        <ul className="terms-points">
          <li>
            <strong>Free, with no account, ads or analytics.</strong> What Kakusei learns about your PC stays on it, unless you use a
            feature that sends something (Ask Kakusei, Roblox tools, Send to the developer, updates, My devices, co-writing on your network).
          </li>
          <li>
            <strong>It changes your PC only when you ask.</strong> Every change is logged and can be undone, but Kakusei comes as is,
            without warranty: keep backups of what you can't lose.
          </li>
          <li>
            <strong>Your own games only.</strong> Kakusei includes and downloads no games. Cheats and mods are for your own offline
            games.
          </li>
          <li>
            <strong>Family controls and My devices</strong> are only for devices you own or look after, and never in secret.
          </li>
          <li>
            <strong>Ask Kakusei</strong> uses your own Anthropic API key, which costs money for each question.
          </li>
          <li>
            <strong>Not an adult yet?</strong> A parent or guardian needs to agree for you.
          </li>
        </ul>
        <div className="tabs" role="tablist" aria-label="Documents">
          <button role="tab" aria-selected={doc === "terms"} className={`tab ${doc === "terms" ? "active" : ""}`} onClick={() => setDoc("terms")}>
            Terms of Use
          </button>
          <button role="tab" aria-selected={doc === "privacy"} className={`tab ${doc === "privacy" ? "active" : ""}`} onClick={() => setDoc("privacy")}>
            Privacy notice
          </button>
        </div>
        <div className="terms-text" tabIndex={0} role="tabpanel" aria-label={doc === "terms" ? "Terms of Use" : "Privacy notice"}>
          <Markdown text={unwrap(doc === "terms" ? termsText : privacyText)} />
        </div>
        <div className="terms-foot">
        <label className="check-row">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} disabled={busy} />
          I've read and agree to the Terms of Use and the Privacy notice.
        </label>
        {error && (
          <p className="terms-error" role="alert">
            {error}
          </p>
        )}
        <div className="terms-actions">
          <button className="btn" disabled={busy} onClick={() => quitApp().catch((e) => setError(errMsg(e)))}>
            Don't agree and close
          </button>
          <button className="btn primary" disabled={!ok || busy} onClick={agree}>
            {busy ? "Saving…" : "Agree and start"}
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}
