import { useEffect, useState, type FormEvent } from "react";
import { adminMakeOwnerCode, adminOwner } from "../api";
import { useAdmin } from "../admin";
import { errMsg } from "../format";
import type { OwnerStatus } from "../types";
import { Modal } from "./Modal";
import { AdminUnlock, NoAdminMode } from "./RetroDialogs";

const WHAT = "The built-in emulator, cheats, mods, creatures and the save editor";

/**
 * The Admin page's Admin mode tab: whether this copy has the owner's admin
 * password built in, unlocking it, and, for the owner, making the code that
 * changes it in the copies they publish.
 */
export function AdminMode(props: { notify: (m: string) => void; active: boolean }) {
  const { notify, active } = props;
  const admin = useAdmin();
  const [owner, setOwner] = useState<OwnerStatus | null>(null);
  const [making, setMaking] = useState(false);

  useEffect(() => {
    if (active && !owner) adminOwner().then(setOwner).catch((e) => notify(errMsg(e)));
  }, [active, owner, notify]);

  if (!owner) return null;
  return (
    <div className="admin-mode">
      <section className="card panel">
        <h4>Admin mode</h4>
        <p className="panel-text muted">
          {WHAT} unlock with one admin password, chosen by Kakusei's owner and built into the copies they publish. An admin is the
          owner and anyone they give it to: installing Kakusei doesn't make anyone an admin, and the password can't be set, reset or
          changed on this PC. Family controls have their own family password, and the Journal its own: the admin password opens
          neither.
        </p>
        {!owner.builtIn ? (
          <NoAdminMode what={WHAT} />
        ) : admin.password ? (
          <div className="row-actions">
            <span className="tag on">Unlocked</span>
            <span className="muted small-text">It locks again after 10 minutes without use.</span>
            <button className="btn small ghost" onClick={admin.lock}>
              Lock
            </button>
          </div>
        ) : (
          <AdminUnlock
            hasPassword
            what={WHAT}
            onUnlock={(pw) => {
              admin.unlock(pw);
              notify("Admin mode unlocked.");
            }}
          />
        )}
      </section>

      <section className="card panel">
        <h4>For Kakusei's owner: set the admin password</h4>
        <p className="panel-text muted">
          Publish Kakusei from your own GitHub repository? Make an owner code from the password you want, and put it in the
          repository's <code>KAKUSEI_OWNER_HASH</code> secret. Every copy built after that unlocks admin mode with that password only;
          copies already installed get it when they update. Kakusei keeps neither the password nor the code, and making one here
          doesn't change this copy.
        </p>
        <div className="row-actions">
          <button className="btn" onClick={() => setMaking(true)}>
            Make an owner code…
          </button>
        </div>
      </section>

      {making && <OwnerCodeDialog min={owner.minPassword} notify={notify} onClose={() => setMaking(false)} />}
    </div>
  );
}

function OwnerCodeDialog(props: { min: number; notify: (m: string) => void; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if ([...pw].length < props.min) return setError(`Use at least ${props.min} characters: a few random words work well.`);
    if (pw !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    try {
      setCode(await adminMakeOwnerCode(pw));
      setError(null);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
      setPw("");
      setConfirm("");
    }
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      props.notify("Owner code copied.");
    } catch {
      props.notify("Couldn't access the clipboard.");
    }
  }

  return (
    <Modal
      title="Make an owner code"
      busy={busy}
      onClose={props.onClose}
      footer={
        code ? (
          <>
            <button className="btn" onClick={copy}>
              Copy the code
            </button>
            <button className="btn primary" onClick={props.onClose}>
              Done
            </button>
          </>
        ) : (
          <>
            <button className="btn ghost" onClick={props.onClose} disabled={busy}>
              Cancel
            </button>
            <button className="btn primary" onClick={() => submit()} disabled={busy || !pw || !confirm}>
              {busy ? "Making it…" : "Make the code"}
            </button>
          </>
        )
      }
    >
      {code ? (
        <div className="owner-code">
          <p>Your owner code. It isn't the password, and the password can't be read back from it.</p>
          <textarea className="owner-code-text" readOnly value={code} aria-label="Owner code" rows={3} onFocus={(e) => e.target.select()} />
          <ol className="steps">
            <li>On GitHub, open your Kakusei repository, then Settings, Secrets and variables, Actions.</li>
            <li>
              New repository secret (or update the one there): name it <code>KAKUSEI_OWNER_HASH</code> and paste the code.
            </li>
            <li>The next release has your password built in. Until copies update, they keep the one they have.</li>
          </ol>
          <p className="muted small-text">
            Anyone with Kakusei.exe could try guessing passwords against the code, so a long password matters. To take admin away
            from someone you gave it to, make a new code with a new password.
          </p>
        </div>
      ) : (
        <form onSubmit={submit}>
          <p className="muted small-text">
            Choose the admin password for the copies you publish: at least {props.min} characters, and longer is safer (four or more
            random words). Don't reuse your GitHub or Windows password.
          </p>
          <div className="pw-grid">
            <label>
              New admin password
              <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" disabled={busy} data-autofocus />
            </label>
            <label>
              Type it again
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" disabled={busy} />
            </label>
          </div>
          {error && <p className="form-error">{error}</p>}
          <button type="submit" hidden />
        </form>
      )}
    </Modal>
  );
}
