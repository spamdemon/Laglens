// Co-writing dialogs: share a chapter, let people in, join someone.
import { useEffect, useState } from "react";
import { shareNearby } from "../api";
import { Modal } from "../components/Modal";
import { errMsg } from "../format";
import type { ShareNearby, SharePeer, ShareRole, ShareStatus } from "../types";
import { writerName } from "./prefs";

const HOW =
  "Co-writing works between PCs on the same network (home or school Wi-Fi). Others join with the code shown here; you choose who can write and who can only read. What you write goes straight between the PCs, encrypted with the code, and nowhere else.";

export function ShareDialog(props: {
  status: ShareStatus;
  chapter: string;
  onStart: (name: string) => Promise<void>;
  onStop: () => Promise<void>;
  onRole: (peer: number, role: ShareRole) => void;
  onRemove: (peer: number) => void;
  onClose: () => void;
}) {
  const { status } = props;
  const [name, setName] = useState(writerName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sharing = status.mode === "host";

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await f();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={sharing ? `Co-writing “${status.title ?? props.chapter}”` : "Co-write this chapter"}
      onClose={props.onClose}
      busy={busy}
      footer={
        sharing ? (
          <>
            <button className="btn danger" disabled={busy} onClick={() => run(props.onStop)}>
              Stop sharing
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
            <button className="btn primary" disabled={busy || !name.trim()} onClick={() => run(() => props.onStart(name.trim()))}>
              {busy ? "Starting…" : "Start sharing"}
            </button>
          </>
        )
      }
    >
      {!sharing ? (
        <div className="share-form">
          <p className="sub">{HOW}</p>
          <label className="field">
            <span className="field-label">Your name (others see it)</span>
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Like Alex" data-autofocus />
          </label>
          <p className="sub small">
            Kakusei tells PCs nearby that you're sharing, with your name and the chapter's title, so they can find you. Windows may ask once whether to let Kakusei use the network: choose
            Private networks.
          </p>
        </div>
      ) : (
        <div className="share-live">
          <div className="share-code-box">
            <span className="field-label">Join code</span>
            <code className="share-code" aria-label="Join code">
              {status.code}
            </code>
            <span className="sub">
              On the other PC: Books → <strong>Join co-writing</strong>. They'll find you nearby, or can type{" "}
              {status.addresses.length ? <code>{status.addresses[0]}</code> : "this PC's address"}.
            </span>
          </div>
          <People peers={status.peers} onRole={props.onRole} onRemove={props.onRemove} />
          <p className="sub small">Everyone writes into your copy: it's saved in your book as they type. They can keep a copy of this chapter when they leave.</p>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}

function People(props: { peers: SharePeer[]; onRole: (peer: number, role: ShareRole) => void; onRemove: (peer: number) => void }) {
  if (!props.peers.length) return <p className="empty small">No one has joined yet. The code stops working when you stop sharing.</p>;
  return (
    <ul className="share-people" aria-label="People">
      {props.peers.map((p) => (
        <li key={p.id}>
          <span className="share-person">
            <strong>{p.name}</strong>
            <span className="sub">{p.role === null ? `wants to join · ${p.address}` : p.role === "write" ? "can write" : "can read"}</span>
          </span>
          {p.role === null ? (
            <span className="row-actions">
              <button className="btn small primary" onClick={() => props.onRole(p.id, "write")}>
                Let write
              </button>
              <button className="btn small" onClick={() => props.onRole(p.id, "read")}>
                Read only
              </button>
              <button className="btn small ghost" onClick={() => props.onRemove(p.id)}>
                No
              </button>
            </span>
          ) : (
            <span className="row-actions">
              <select aria-label={`What ${p.name} can do`} value={p.role} onChange={(e) => props.onRole(p.id, e.target.value as ShareRole)}>
                <option value="write">Can write</option>
                <option value="read">Can read</option>
              </select>
              <button className="btn small ghost" onClick={() => props.onRemove(p.id)}>
                Remove
              </button>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** People asking to join, shown over the chapter so they aren't missed. */
export function RequestBar(props: { peers: SharePeer[]; onRole: (peer: number, role: ShareRole) => void; onRemove: (peer: number) => void }) {
  const waiting = props.peers.filter((p) => p.role === null);
  if (!waiting.length) return null;
  return (
    <div className="share-requests" role="status">
      {waiting.map((p) => (
        <div key={p.id} className="share-request">
          <span>
            <strong>{p.name}</strong> wants to co-write <span className="sub">({p.address})</span>
          </span>
          <span className="row-actions">
            <button className="btn small primary" onClick={() => props.onRole(p.id, "write")}>
              Let write
            </button>
            <button className="btn small" onClick={() => props.onRole(p.id, "read")}>
              Read only
            </button>
            <button className="btn small ghost" onClick={() => props.onRemove(p.id)}>
              No
            </button>
          </span>
        </div>
      ))}
    </div>
  );
}

export function JoinDialog(props: { onJoin: (address: string, code: string, name: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState(writerName);
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [nearby, setNearby] = useState<ShareNearby[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function look() {
    setLooking(true);
    try {
      const found = await shareNearby();
      setNearby(found);
      if (found.length === 1 && !address) setAddress(found[0].address);
    } catch (e) {
      setNearby([]);
      setError(errMsg(e));
    } finally {
      setLooking(false);
    }
  }

  useEffect(() => {
    look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function join() {
    setBusy(true);
    setError("");
    try {
      await props.onJoin(address.trim(), code, name.trim());
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Join co-writing"
      onClose={props.onClose}
      busy={busy}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !name.trim() || !address.trim() || code.replace(/[^0-9a-z]/gi, "").length < 10} onClick={join}>
            {busy ? "Joining…" : "Join"}
          </button>
        </>
      }
    >
      <div className="share-form">
        <p className="sub">Join someone sharing a chapter from Kakusei on the same network. Ask them for the join code.</p>
        <div className="field">
          <span className="field-label">Sharing nearby</span>
          {looking && !nearby ? (
            <p className="sub">Looking…</p>
          ) : nearby?.length ? (
            <div className="share-nearby" role="radiogroup" aria-label="Sharing nearby">
              {nearby.map((n) => (
                <button key={n.address} role="radio" aria-checked={address === n.address} className={`btn small ${address === n.address ? "primary" : ""}`} onClick={() => setAddress(n.address)}>
                  {n.name} <span className="sub">{n.address}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="sub">No one found. Type the address shown on their PC below.</p>
          )}
          <button className="btn small ghost share-look" onClick={look} disabled={looking}>
            {looking ? "Looking…" : "Look again"}
          </button>
        </div>
        <label className="field">
          <span className="field-label">Their address</span>
          <input className="mono" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="192.168.1.20:53211" spellCheck={false} />
        </label>
        <label className="field">
          <span className="field-label">Join code</span>
          <input
            className="mono"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="XXXXX-XXXXX"
            maxLength={13}
            spellCheck={false}
            autoComplete="off"
            data-autofocus
          />
        </label>
        <label className="field">
          <span className="field-label">Your name (they see it)</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Like Alex" />
        </label>
      </div>
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}
