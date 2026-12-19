import { FormEvent, useEffect, useState } from "react";
import { isDesktop, retroBackUp, retroBuiltinSet, retroExportBackup, retroKeepBackup, retroRestoreSave, retroSaves } from "../api";
import type { BackupReason, BuiltinEmulator, GameSaves, RetroGame, RetroStatus, SaveBackup, SaveFileView } from "../types";
import { ago, errMsg } from "../format";
import { Modal } from "./Modal";
import { AdminHelp } from "./RetroDialogs";

const REASON: Record<BackupReason, string> = {
  beforePlaying: "Before playing",
  whilePlaying: "While playing",
  afterPlaying: "After playing",
  otherEmulator: "Before playing in another emulator",
  beforeChange: "Before the save editor changed it",
  beforeRestore: "Before a backup was put back",
  byHand: "Backed up by hand",
};

/** Saves are small: "512 B", "128 KB", "1.5 MB". */
const size = (b: number) => (b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
const when = (unix: number) => new Date(unix * 1000).toLocaleString();

/**
 * The copies of a game's saves that Kakusei keeps, to put one back or save
 * a copy elsewhere. Needs no password: putting a backup back keeps the save it
 * replaces and can be undone in Changes.
 */
export function SaveBackupsDialog(props: { game: RetroGame; notify: (m: string) => void; onClose: () => void; onChanged: () => void }) {
  const { game, notify } = props;
  const [saves, setSaves] = useState<GameSaves | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  /** The copy being kept, while its name is typed. */
  const [naming, setNaming] = useState<string | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    retroSaves(game.id).then(setSaves, (e) => setError(errMsg(e)));
  }, [game.id]);

  async function act<T>(f: () => Promise<T>, done: (v: T) => void) {
    setWorking(true);
    try {
      done(await f());
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setWorking(false);
    }
  }

  const backUp = () =>
    act(
      () => retroBackUp(game.id),
      (r) => {
        setSaves(r.saves);
        notify(r.message);
        props.onChanged();
      },
    );
  const putBack = (sv: SaveFileView, v: SaveBackup) =>
    act(
      () => retroRestoreSave(game.id, sv.key, v.id),
      (r) => {
        setSaves(r.saves);
        notify(r.message === "Put the backup back." ? `Put back the backup from ${ago(v.at)}. Undo it in Changes.` : r.message);
        props.onChanged();
      },
    );
  const keep = (sv: SaveFileView, v: SaveBackup, kept: boolean, e?: FormEvent) => {
    e?.preventDefault();
    return act(
      () => retroKeepBackup(game.id, sv.key, v.id, kept, kept ? name : null),
      (r) => {
        setSaves(r.saves);
        setNaming(null);
        setName("");
        notify(r.message);
      },
    );
  };
  const exportCopy = (sv: SaveFileView, v: SaveBackup) =>
    act(
      () => retroExportBackup(game.id, sv.key, v.id, `${game.title} backup`),
      (msg) => {
        if (msg) notify(msg);
        else if (!isDesktop) notify("In the browser preview there's no file picker. The desktop app asks where to save the copy.");
      },
    );

  return (
    <Modal
      title={`Save backups: ${game.title}`}
      wide
      busy={working}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={working}>
            Close
          </button>
          <button className="btn primary" onClick={backUp} disabled={working || !saves}>
            Back up now
          </button>
        </>
      }
    >
      <p className="muted small-text">
        Kakusei keeps a copy of the save before the game starts, every 15 minutes while it plays in Kakusei's window, when it closes,
        before Play opens another emulator, and before the save editor changes it. It keeps the newest {saves?.keep ?? 30} copies of each
        save, and any you choose to keep: press Keep on one you don't want to lose (before a big fight, say) and it's never deleted to make
        room. Putting one back keeps the save it replaces first, and Changes can undo it. Close the game before putting a backup back.
      </p>
      {error && <div className="notice error">{error}</div>}
      {!saves && !error && <p className="muted">Looking for the saves…</p>}
      {saves?.saves.map((sv) => (
        <section className="backup-save" key={sv.key} aria-label={sv.label}>
          <h5>
            {sv.label} <span className="muted">· {sv.name}</span>
          </h5>
          <p className="muted small-text">
            {sv.exists
              ? `${size(sv.size)}${sv.modified ? `, last saved ${ago(sv.modified)}` : ""}.`
              : "There's no save yet: play the game and save in it."}
          </p>
          {sv.versions.length === 0 ? (
            <p className="muted small-text">No backups yet.</p>
          ) : (
            <ul className="retro-games backup-list">
              {sv.versions.map((v) => {
                const same = sv.sha === v.sha;
                const which = `the backup from ${when(v.at)}`;
                return (
                  <li key={v.id} className={v.kept ? "kept" : undefined}>
                    <div>
                      <strong title={when(v.at)}>
                        {v.name ?? ago(v.at)}
                        {v.kept && <span className="tag on">Kept</span>}
                      </strong>
                      <span className="sub">
                        {v.name && `${ago(v.at)} · `}
                        {REASON[v.reason]} · {size(v.size)}
                        {same && " · Same as the save now"}
                      </span>
                    </div>
                    {naming === v.id ? (
                      <form className="retro-game-actions keep-form" onSubmit={(e) => keep(sv, v, true, e)}>
                        <input
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Name it (optional)"
                          aria-label={`Name for ${which}`}
                          maxLength={60}
                          disabled={working}
                          autoFocus
                        />
                        <button className="btn small primary" type="submit" disabled={working}>
                          Keep
                        </button>
                        <button className="btn small ghost" type="button" onClick={() => setNaming(null)} disabled={working}>
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="retro-game-actions">
                        {v.kept ? (
                          <button className="btn small ghost" onClick={() => keep(sv, v, false)} disabled={working} aria-label={`Stop keeping ${which}`}>
                            Don't keep
                          </button>
                        ) : (
                          <button
                            className="btn small ghost"
                            onClick={() => {
                              setName("");
                              setNaming(v.id);
                            }}
                            disabled={working}
                            aria-label={`Keep ${which}`}
                            title="Never delete this one to make room for newer backups"
                          >
                            Keep
                          </button>
                        )}
                        <button className="btn small ghost" onClick={() => exportCopy(sv, v)} disabled={working} aria-label={`Export ${which}`}>
                          Export…
                        </button>
                        <button className="btn small" onClick={() => putBack(sv, v)} disabled={working || same} aria-label={`Put back ${which}`}>
                          Put back
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </Modal>
  );
}

/**
 * Turns Kakusei's built-in emulator (mGBA) on or off. Both need the owner's
 * admin password; turning it on also needs the admin to confirm the games
 * played are their own or free homebrew.
 */
export function BuiltinDialog(props: {
  builtin: BuiltinEmulator;
  turnOn: boolean;
  /** The admin password, when it's unlocked already. */
  password: string | null;
  hasPassword: boolean;
  onUnlock: (pw: string) => void;
  onDone: (s: RetroStatus) => void;
  notify: (m: string) => void;
  onClose: () => void;
}) {
  const { builtin, turnOn } = props;
  const [own, setOwn] = useState(false);
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const password = props.password ?? pw;
  const ready = props.hasPassword && password !== "" && (!turnOn || own);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!ready) return;
    setWorking(true);
    try {
      const s = await retroBuiltinSet(password, turnOn, own);
      if (!props.password) props.onUnlock(password);
      props.onDone(s);
      props.notify(turnOn ? "Turned on the built-in emulator. Undo it in Changes." : "Turned off the built-in emulator.");
      props.onClose();
    } catch (err) {
      setError(errMsg(err));
      setPw("");
    } finally {
      setWorking(false);
    }
  }

  const systems = builtin.systems.join(", ").replace(/, ([^,]*)$/, " and $1");
  return (
    <Modal
      title={turnOn ? "Turn on the built-in emulator" : "Turn off the built-in emulator"}
      busy={working}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={working}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => submit()} disabled={working || !ready}>
            {working ? "Checking…" : turnOn ? "Turn on" : "Turn off"}
          </button>
        </>
      }
    >
      <form className="builtin-form" onSubmit={submit}>
        {turnOn ? (
          <>
            <p>
              Kakusei has mGBA {builtin.version} built in. Once it's on, Kakusei's window plays {systems} games without RetroArch or a
              BIOS file, with cheats, mods and save backups.
            </p>
            <p className="muted small-text">
              mGBA is free software by its developers, under the Mozilla Public License 2.0; its license and where its source is are in
              Legal. Kakusei still never downloads games: play games copied from cartridges you own, or homebrew that its makers share.
            </p>
            <label className="check-row">
              <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} disabled={working} />
              The games played on this PC are our own (copied from our cartridges) or free homebrew.
            </label>
          </>
        ) : (
          <p>
            Games it plays then need another core to open in Kakusei's window: RetroArch's, or a core file you add. Only an admin can turn it
            on again.
          </p>
        )}
        {!props.hasPassword ? (
          <div className="notice retro-lock">
            <p>
              Admin mode is off: this copy of Kakusei was built without the owner's admin password, so the built-in emulator can't be
              turned on or off. It can't be set up on this PC: only Kakusei's owner can, in the copies they publish.
            </p>
          </div>
        ) : props.password ? (
          <p className="muted small-text">The admin password is unlocked.</p>
        ) : (
          <>
            <input
              type="password"
              placeholder="Admin password"
              aria-label="Admin password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              autoComplete="current-password"
              disabled={working}
            />
            <AdminHelp />
          </>
        )}
        {error && <div className="notice error">{error}</div>}
      </form>
    </Modal>
  );
}
