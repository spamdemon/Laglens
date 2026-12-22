import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AgeConsent } from "../components/AgeConsent";
import {
  isDesktop,
  networkCheck,
  robloxAnnounce,
  robloxBan,
  robloxBans,
  robloxChooseProject,
  robloxDataStores,
  robloxEntries,
  robloxEntry,
  robloxFindPlayer,
  robloxInstallLibrary,
  robloxKick,
  robloxLibrarySource,
  robloxLink,
  robloxOverview,
  robloxPickProject,
  robloxRecheck,
  robloxRemoveKey,
  robloxRestartServers,
  robloxSaveEntry,
  robloxSetKey,
  robloxStatus,
  robloxUnban,
  robloxUninstallLibrary,
  robloxUnlink,
} from "../api";
import type {
  Access,
  BanView,
  EntryList,
  EntryView,
  Finding,
  GameOverview,
  LibraryFile,
  LiveServer,
  NetworkReport,
  PlayerView,
  RobloxStatus,
  RobloxUser,
  ScanReport,
} from "../types";
import { FindingCard } from "../components/FindingCard";
import { Modal } from "../components/Modal";
import { duration, errMsg } from "../format";
import { TrademarkNote } from "../components/TrademarkNote";

type Tab = "game" | "players" | "data" | "library" | "key" | "pc";
type Load<T> = { kind: "idle" } | { kind: "loading" } | { kind: "done"; value: T } | { kind: "error"; message: string };

const TABS: [Tab, string][] = [
  ["game", "Game"],
  ["players", "Players & bans"],
  ["data", "Player data"],
  ["library", "Luau library"],
  ["key", "API key"],
  ["pc", "Roblox on this PC"],
];

const BAN_LENGTHS: { label: string; secs: number | null }[] = [
  { label: "1 hour", secs: 3600 },
  { label: "1 day", secs: 86400 },
  { label: "3 days", secs: 3 * 86400 },
  { label: "7 days", secs: 7 * 86400 },
  { label: "30 days", secs: 30 * 86400 },
  { label: "For good", secs: null },
];

const num = (n: number) => n.toLocaleString();
const shortJob = (id: string) => id.slice(0, 8);

function lengthText(secs: number | null) {
  if (secs == null) return "For good";
  if (secs % 86400 === 0) return `${secs / 86400} day${secs === 86400 ? "" : "s"}`;
  if (secs % 3600 === 0) return `${secs / 3600} hour${secs === 3600 ? "" : "s"}`;
  return duration(secs);
}

function who(u: RobloxUser) {
  return u.displayName && u.displayName !== u.name ? `${u.displayName} (@${u.name})` : `@${u.name}`;
}

export function RobloxPage(props: {
  notify: (m: string) => void;
  active: boolean;
  onAsk: (q: string) => void;
  /** Something was added to the change log. */
  onLogged: () => void;
  report: ScanReport | null;
  scanning: boolean;
  busy: boolean;
  onScan: () => void;
  onAction: (f: Finding) => void;
  onShortcut: (f: Finding) => void;
}) {
  const { notify, active, onLogged } = props;
  const [tab, setTab] = useState<Tab>("game");
  const [status, setStatus] = useState<RobloxStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    robloxStatus()
      .then((s) => (setStatus(s), setError(null)))
      .catch((e) => setError(errMsg(e)));
  }, []);

  useEffect(() => {
    if (active && !status) reload();
  }, [active, status, reload]);

  const link = status?.link ?? null;
  const needsLink = !link && (tab === "players" || tab === "data" || tab === "key" || tab === "library");

  return (
    <div className="page roblox-page">
      <div className="page-head">
        <div>
          <h1>Roblox</h1>
          <p className="muted">
            Run your game from here (players, bans, saved data, live servers), add the Kakusei Luau library to your Rojo
            project, and make Roblox run smoothly on this PC.
          </p>
        </div>
      </div>

      {error && <div className="card notice error">{error}</div>}

      {link && status && (
        <section className="card game-strip">
          <div className="grow">
            <strong>{link.name}</strong>
            <span className="sub">
              {" "}
              · place {link.placeId} · by {link.creatorType === "Group" ? "group " : "@"}
              {link.creatorName}
            </span>
          </div>
          <span className={`tag ${status.hasKey ? "on" : "warn"}`}>{status.hasKey ? `API key ${status.keyHint ?? ""}` : "No API key"}</span>
          {status.rojo?.installed && <span className="tag on">Library {status.rojo.installed.upToDate ? "installed" : "update ready"}</span>}
        </section>
      )}

      <div className="tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {!status && !error && <Waiting text="Loading…" />}

      {status && needsLink && (
        <div className="card notice row-actions">
          <span className="grow">Link your Roblox game first: it takes a link to the game and nothing else.</span>
          <button className="btn small primary" onClick={() => setTab("game")}>
            Link a game
          </button>
        </div>
      )}

      {status && tab === "game" &&
        (link ? (
          <GameTab status={status} active={active && tab === "game"} notify={notify} onLogged={onLogged} goKey={() => setTab("key")} onStatus={setStatus} />
        ) : (
          <LinkCard notify={notify} onStatus={setStatus} />
        ))}
      {status && link && tab === "players" && <PlayersTab active={active} notify={notify} onLogged={onLogged} />}
      {status && link && tab === "data" && <DataTab active={active} notify={notify} onLogged={onLogged} />}
      {status && link && tab === "library" && <LibraryTab status={status} notify={notify} onLogged={onLogged} onStatus={setStatus} />}
      {status && link && tab === "key" && <KeyTab status={status} notify={notify} onStatus={setStatus} />}
      {tab === "pc" && <PcTab {...props} />}
      <TrademarkNote>Roblox, Roblox Studio and Open Cloud are trademarks of Roblox Corporation.</TrademarkNote>
    </div>
  );
}

// ---------------------------------------------------------------- shared bits

function Waiting({ text }: { text: string }) {
  return (
    <div className="card loading-card" aria-live="polite">
      <div className="spinner small" aria-hidden />
      {text}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fact">
      <span className="stat-label">{label}</span>
      <span>{children}</span>
    </div>
  );
}

function Panel(props: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="card panel">
      <div className="panel-head">
        <div>
          <h2>{props.title}</h2>
          {props.sub && <p className="muted">{props.sub}</p>}
        </div>
        {props.actions && <div className="row-actions">{props.actions}</div>}
      </div>
      {props.children}
    </section>
  );
}

function useLoad<T>(fn: () => Promise<T>, run: boolean) {
  const [load, setLoad] = useState<Load<T>>({ kind: "idle" });
  const go = useCallback(async () => {
    setLoad({ kind: "loading" });
    try {
      setLoad({ kind: "done", value: await fn() });
    } catch (e) {
      setLoad({ kind: "error", message: errMsg(e) });
    }
  }, []);
  useEffect(() => {
    if (run && load.kind === "idle") go();
  }, [run, load.kind, go]);
  return [load, go, setLoad] as const;
}

function ErrorRow({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="card notice error row-actions">
      <span className="grow">{message}</span>
      <button className="btn small" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- link

function LinkCard({ notify, onStatus }: { notify: (m: string) => void; onStatus: (s: RobloxStatus) => void }) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  async function link() {
    setBusy(true);
    try {
      const s = await robloxLink(input);
      onStatus(s);
      notify(`Linked ${s.link?.name ?? "your game"}.`);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="card setup-form"
      onSubmit={(e) => {
        e.preventDefault();
        link();
      }}
    >
      <h2>Link your Roblox game</h2>
      <p className="muted">
        Paste your game's link from the Roblox website (or its place ID). Kakusei looks up the game's public details; nothing
        in your game changes. To manage players, bans and data you'll add an Open Cloud API key next.
      </p>
      <label className="field">
        <span className="field-label">Game link or place ID</span>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://www.roblox.com/games/1234567890/My-Game"
          spellCheck={false}
          autoFocus
        />
      </label>
      <div className="row-actions">
        <button className="btn primary" disabled={busy || !input.trim()}>
          {busy ? "Looking it up…" : "Link game"}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- game

function fpsClass(fps: number | null, good: number, ok: number) {
  if (fps == null) return "";
  return fps >= good ? "good" : fps >= ok ? "warn" : "bad";
}

function GameTab(props: {
  status: RobloxStatus;
  active: boolean;
  notify: (m: string) => void;
  onLogged: () => void;
  goKey: () => void;
  onStatus: (s: RobloxStatus) => void;
}) {
  const { notify, onLogged } = props;
  const [overview, reload] = useLoad<GameOverview>(robloxOverview, props.active);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmAnnounce, setConfirmAnnounce] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);

  async function announce() {
    setSending(true);
    try {
      await robloxAnnounce(text);
      setText("");
      setConfirmAnnounce(false);
      onLogged();
      notify("Sent. Players in every live server running the library see it now.");
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setSending(false);
    }
  }

  async function restart() {
    setRestarting(true);
    try {
      await robloxRestartServers();
      onLogged();
      notify("Outdated servers are restarting.");
      setConfirmRestart(false);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setRestarting(false);
    }
  }

  if (overview.kind === "error") return <ErrorRow message={overview.message} retry={reload} />;
  if (overview.kind !== "done") return <Waiting text="Asking Roblox about your game…" />;
  const { game, servers, serversError } = overview.value;
  const newest = Math.max(0, ...(servers ?? []).map((s) => s.placeVersion ?? 0));
  const outdated = (servers ?? []).filter((s) => s.placeVersion != null && s.placeVersion < newest).length;

  return (
    <>
      <section className="card overview">
        <Fact label="Playing now">
          <span className="big-num">{num(game.playing)}</span>
        </Fact>
        <Fact label="Visits">{num(game.visits)}</Fact>
        <Fact label="Favorites">{num(game.favorites)}</Fact>
        <Fact label="Server size">{game.maxPlayers} players</Fact>
        {game.updated && <Fact label="Last updated">{new Date(game.updated).toLocaleString()}</Fact>}
        <Fact label="Made by">{game.creatorType === "Group" ? game.creatorName : `@${game.creatorName}`}</Fact>
      </section>

      <Panel
        title="Live servers"
        sub="Each server running the Kakusei library reports here about every 30 seconds."
        actions={
          <button className="btn small" onClick={reload}>
            Refresh
          </button>
        }
      >
        {serversError ? (
          <div className="notice warning row-actions">
            <span className="grow">{serversError}</span>
            <button className="btn small" onClick={props.goKey}>
              API key
            </button>
          </div>
        ) : servers && servers.length > 0 ? (
          <ServerTable servers={servers} newest={newest} />
        ) : (
          <p className="muted">
            No live servers have reported. They will once the Kakusei library is in your game and it's published (Studio test
            servers don't report).
          </p>
        )}
      </Panel>

      <Panel title="Tell every server" sub="Shows a banner to everyone in every live server running the library.">
        <form
          className="announce"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) setConfirmAnnounce(true);
          }}
        >
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={200} rows={2} placeholder="Update in 5 minutes: finish your run!" />
          <div className="row-actions">
            <span className="sub grow">{text.length}/200</span>
            <button className="btn primary" disabled={sending || !text.trim()}>
              Send announcement…
            </button>
          </div>
        </form>
      </Panel>

      <Panel
        title="Restart outdated servers"
        sub={
          outdated > 0
            ? `${outdated} server${outdated === 1 ? " is" : "s are"} still on an older version of your game.`
            : "After you publish an update, this moves everyone onto the newest version."
        }
        actions={
          <button className="btn small danger" onClick={() => setConfirmRestart(true)}>
            Restart outdated servers…
          </button>
        }
      >
        {null}
      </Panel>

      <div className="row-actions end">
        <button className="btn small ghost" onClick={() => setConfirmUnlink(true)}>
          Unlink this game
        </button>
      </div>

      {confirmAnnounce && (
        <Modal
          title="Send this to every live server?"
          onClose={() => setConfirmAnnounce(false)}
          busy={sending}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmAnnounce(false)} disabled={sending}>
                Cancel
              </button>
              <button className="btn primary" onClick={announce} disabled={sending}>
                {sending ? "Sending…" : "Send it"}
              </button>
            </>
          }
        >
          <blockquote className="quote">{text.trim()}</blockquote>
          <p className="muted">Everyone in every live server running the library sees it right away. It can't be taken back.</p>
        </Modal>
      )}

      {confirmRestart && (
        <Modal
          title="Restart outdated servers?"
          onClose={() => setConfirmRestart(false)}
          busy={restarting}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmRestart(false)} disabled={restarting}>
                Cancel
              </button>
              <button className="btn primary danger" onClick={restart} disabled={restarting}>
                {restarting ? "Restarting…" : "Restart them"}
              </button>
            </>
          }
        >
          <p>
            Servers running an older version of {game.name} shut down and their players are sent to rejoin on the newest
            version. Servers already up to date keep running.
          </p>
          <p className="muted">This can't be undone, and players lose anything their game doesn't save.</p>
        </Modal>
      )}

      {confirmUnlink && (
        <Modal
          title="Unlink this game?"
          onClose={() => setConfirmUnlink(false)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmUnlink(false)}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={() =>
                  robloxUnlink()
                    .then((s) => (props.onStatus(s), setConfirmUnlink(false)))
                    .catch((e) => notify(errMsg(e)))
                }
              >
                Unlink
              </button>
            </>
          }
        >
          <p>Kakusei forgets this game. Nothing changes in the game itself; your API key stays saved.</p>
        </Modal>
      )}
    </>
  );
}

function ServerTable({ servers, newest }: { servers: LiveServer[]; newest: number }) {
  return (
    <div className="table-wrap">
      <table className="data-table servers">
        <thead>
          <tr>
            <th>Server</th>
            <th>Players</th>
            <th>Server FPS</th>
            <th>Avg ping</th>
            <th>Player FPS</th>
            <th>Up for</th>
            <th>Version</th>
          </tr>
        </thead>
        <tbody>
          {servers.map((s) => (
            <tr key={s.jobId}>
              <td>
                <code title={s.jobId}>{shortJob(s.jobId)}</code>
              </td>
              <td>
                <div className="fill-bar" aria-label={`${s.players} of ${s.maxPlayers}`}>
                  <div style={{ width: `${s.maxPlayers ? Math.min(100, (s.players / s.maxPlayers) * 100) : 0}%` }} />
                </div>
                {s.players}/{s.maxPlayers}
              </td>
              <td className={fpsClass(s.serverFps, 55, 40)}>{s.serverFps != null ? s.serverFps.toFixed(0) : "–"}</td>
              <td className={s.avgPingMs == null ? "" : s.avgPingMs <= 100 ? "good" : s.avgPingMs <= 200 ? "warn" : "bad"}>
                {s.avgPingMs != null ? `${Math.round(s.avgPingMs)} ms` : "–"}
              </td>
              <td className={fpsClass(s.avgClientFps, 55, 30)}>{s.avgClientFps != null ? Math.round(s.avgClientFps) : "–"}</td>
              <td>{s.uptimeSecs != null ? duration(s.uptimeSecs) : "–"}</td>
              <td>
                {s.placeVersion ?? "–"}
                {s.placeVersion != null && s.placeVersion < newest && <span className="tag warn">old</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- players

/** Calls `f` when the page is shown again (after a visit to Changes, say). */
function useOnReturn(active: boolean, f: () => void) {
  const was = useRef(active);
  const latest = useRef(f);
  latest.current = f;
  useEffect(() => {
    if (active && !was.current) latest.current();
    was.current = active;
  }, [active]);
}

function PlayersTab({ active, notify, onLogged }: { active: boolean; notify: (m: string) => void; onLogged: () => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Load<PlayerView>>({ kind: "idle" });
  const [bans, reloadBans] = useLoad<BanView[]>(robloxBans, true);
  const [banning, setBanning] = useState<RobloxUser | null>(null);
  const [kicking, setKicking] = useState<RobloxUser | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  async function search(q = query, quiet = false) {
    if (!q.trim()) return;
    if (!quiet) setFound({ kind: "loading" });
    try {
      setFound({ kind: "done", value: await robloxFindPlayer(q) });
    } catch (e) {
      setFound({ kind: "error", message: errMsg(e) });
    }
  }

  async function unban(u: RobloxUser) {
    setBusy(u.id);
    try {
      await robloxUnban(u.id);
      onLogged();
      notify(`Unbanned ${who(u)}. Undo it from Changes.`);
      reloadBans();
      if (found.kind === "done" && found.value.user.id === u.id) search(String(u.id));
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const afterAction = (u: RobloxUser) => {
    onLogged();
    reloadBans();
    search(String(u.id));
  };

  // Bans can change elsewhere (undo in Changes, Studio, another admin): show them as they are now.
  const refresh = () => {
    reloadBans();
    if (found.kind === "done") search(String(found.value.user.id), true);
  };
  useOnReturn(active, refresh);

  return (
    <>
      <form
        className="card search-row"
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="User name or user ID" spellCheck={false} aria-label="Find a player" />
        <button className="btn primary" disabled={!query.trim() || found.kind === "loading"}>
          Find player
        </button>
      </form>

      {found.kind === "loading" && <Waiting text="Looking them up…" />}
      {found.kind === "error" && <div className="card notice error">{found.message}</div>}
      {found.kind === "done" && (
        <section className="card player-card">
          <div className="grow">
            <h2>{found.value.user.displayName || found.value.user.name}</h2>
            <p className="sub">
              @{found.value.user.name} · user ID {found.value.user.id}
            </p>
            {found.value.ban ? (
              <p className="banned">
                Banned {found.value.ban.durationSecs == null ? "for good" : `for ${lengthText(found.value.ban.durationSecs)}`}:{" "}
                {found.value.ban.displayReason}
                {found.value.ban.inherited && <span className="sub"> (from a parent experience)</span>}
              </p>
            ) : found.value.banError ? (
              <p className="sub">{found.value.banError}</p>
            ) : (
              <p className="muted">Not banned from this game.</p>
            )}
          </div>
          <div className="row-actions">
            <button className="btn" onClick={() => setKicking(found.value.user)}>
              Kick…
            </button>
            {found.value.ban ? (
              <button className="btn" disabled={busy !== null || found.value.ban.inherited} onClick={() => unban(found.value.user)}>
                Unban
              </button>
            ) : (
              <button className="btn danger" onClick={() => setBanning(found.value.user)}>
                Ban…
              </button>
            )}
          </div>
        </section>
      )}

      <Panel
        title="Banned players"
        sub="Roblox's own bans for your game, so they hold in every server, including ones made with ;ban in game."
        actions={
          <button className="btn small" onClick={refresh}>
            Refresh
          </button>
        }
      >
        {bans.kind === "error" && <ErrorRow message={bans.message} retry={reloadBans} />}
        {(bans.kind === "loading" || bans.kind === "idle") && <p className="muted">Loading…</p>}
        {bans.kind === "done" && bans.value.length === 0 && <p className="muted">Nobody is banned.</p>}
        {bans.kind === "done" && bans.value.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Reason they see</th>
                  <th>Length</th>
                  <th>Since</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {bans.value.map((b) => (
                  <tr key={b.user.id}>
                    <td>
                      {who(b.user)}
                      {b.restriction.privateReason && <div className="sub">{b.restriction.privateReason}</div>}
                    </td>
                    <td>{b.restriction.displayReason}</td>
                    <td>{lengthText(b.restriction.durationSecs)}</td>
                    <td>{b.restriction.startTime ? new Date(b.restriction.startTime).toLocaleDateString() : "–"}</td>
                    <td className="right">
                      <button className="btn small" disabled={busy !== null || b.restriction.inherited} onClick={() => unban(b.user)}>
                        {busy === b.user.id ? "Unbanning…" : "Unban"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {banning && <BanDialog user={banning} notify={notify} onClose={() => setBanning(null)} onDone={() => (setBanning(null), afterAction(banning))} />}
      {kicking && <KickDialog user={kicking} notify={notify} onClose={() => setKicking(null)} onDone={() => (setKicking(null), onLogged())} />}
    </>
  );
}

function BanDialog(props: { user: RobloxUser; notify: (m: string) => void; onClose: () => void; onDone: () => void }) {
  const { user, notify } = props;
  const [length, setLength] = useState(2);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [alts, setAlts] = useState(true);
  const [kick, setKick] = useState(true);
  const [busy, setBusy] = useState(false);
  async function ban() {
    setBusy(true);
    try {
      const r = await robloxBan({
        userId: user.id,
        durationSecs: BAN_LENGTHS[length].secs,
        displayReason: reason,
        privateReason: note,
        excludeAltAccounts: !alts,
        kickNow: kick,
      });
      notify(r.note ?? `Done: ${r.change.title}. Undo it from Changes.`);
      props.onDone();
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Ban ${who(user)}?`}
      onClose={props.onClose}
      busy={busy}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary danger" onClick={ban} disabled={busy || !reason.trim()}>
            {busy ? "Banning…" : "Ban"}
          </button>
        </>
      }
    >
      <div className="setup-form flat">
        <label className="field">
          <span className="field-label">How long</span>
          <select value={length} onChange={(e) => setLength(Number(e.target.value))}>
            {BAN_LENGTHS.map((l, i) => (
              <option key={l.label} value={i}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Reason they see</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} placeholder="Exploiting" data-autofocus />
        </label>
        <label className="field">
          <span className="field-label">Note for you (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="What happened, who reported it" />
        </label>
        <label className="check">
          <input type="checkbox" checked={alts} onChange={(e) => setAlts(e.target.checked)} />
          Also ban accounts Roblox thinks are theirs (alts)
        </label>
        <label className="check">
          <input type="checkbox" checked={kick} onChange={(e) => setKick(e.target.checked)} />
          Kick them from live servers now (needs the Kakusei library)
        </label>
      </div>
      <p className="muted">{kick ? "You can undo the ban from Changes. The kick can't be undone." : "You can undo this from Changes."}</p>
    </Modal>
  );
}

function KickDialog(props: { user: RobloxUser; notify: (m: string) => void; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function kick() {
    setBusy(true);
    try {
      const r = await robloxKick(props.user.id, reason);
      props.notify(r.note ?? `Done: ${r.change.title}.`);
      props.onDone();
    } catch (e) {
      props.notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Kick ${who(props.user)}?`}
      onClose={props.onClose}
      busy={busy}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={kick} disabled={busy}>
            {busy ? "Kicking…" : "Kick"}
          </button>
        </>
      }
    >
      <p>Every live server running the Kakusei library removes them. They can rejoin; ban them to keep them out.</p>
      <label className="field">
        <span className="field-label">Message they see (optional)</span>
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} data-autofocus />
      </label>
    </Modal>
  );
}

// ---------------------------------------------------------------- player data

function DataTab({ active, notify, onLogged }: { active: boolean; notify: (m: string) => void; onLogged: () => void }) {
  const [stores] = useLoad<string[]>(robloxDataStores, true);
  const [store, setStore] = useState("");
  const [prefix, setPrefix] = useState("Player_");
  const [list, setList] = useState<Load<EntryList>>({ kind: "idle" });
  const [open, setOpen] = useState<Load<EntryView>>({ kind: "idle" });
  const edited = useRef(false);
  const setEdited = useCallback((e: boolean) => {
    edited.current = e;
  }, []);

  // Back from Changes (an undo, say): show the entry as it is now, unless you were in the middle of editing it.
  useOnReturn(active, async () => {
    if (open.kind !== "done" || edited.current) return;
    const { dataStore, id } = open.value.entry;
    try {
      const now = await robloxEntry(dataStore, id);
      setOpen((o) => (o.kind === "done" && o.value.entry.id === id && !edited.current ? { kind: "done", value: now } : o));
    } catch {
      // Keep what's shown; Reload says what went wrong.
    }
  });

  useEffect(() => {
    if (stores.kind === "done" && !store && stores.value.length) setStore(stores.value[0]);
  }, [stores, store]);

  async function find() {
    setList({ kind: "loading" });
    try {
      setList({ kind: "done", value: await robloxEntries(store, prefix) });
    } catch (e) {
      setList({ kind: "error", message: errMsg(e) });
    }
  }

  async function openEntry(id: string) {
    setOpen({ kind: "loading" });
    try {
      setOpen({ kind: "done", value: await robloxEntry(store, id) });
    } catch (e) {
      setOpen({ kind: "error", message: errMsg(e) });
    }
  }

  if (stores.kind === "error") return <div className="card notice error">{stores.message}</div>;
  if (stores.kind !== "done") return <Waiting text="Listing your game's data stores…" />;
  if (stores.value.length === 0) return <div className="card notice">Your game hasn't saved anything in a data store yet.</div>;

  return (
    <div className="data-layout">
      <section className="card panel">
        <form
          className="data-find"
          onSubmit={(e) => {
            e.preventDefault();
            find();
          }}
        >
          <label className="field">
            <span className="field-label">Data store</span>
            <select value={store} onChange={(e) => (setStore(e.target.value), setList({ kind: "idle" }))}>
              {stores.value.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Key starts with</span>
            <input value={prefix} onChange={(e) => setPrefix(e.target.value)} spellCheck={false} />
          </label>
          <button className="btn">Find</button>
        </form>
        <p className="sub">SafeData saves each player as Player_ followed by their user ID.</p>
        {list.kind === "loading" && <p className="muted">Loading…</p>}
        {list.kind === "error" && <p className="error-text">{list.message}</p>}
        {list.kind === "done" && (
          <ul className="entry-list">
            {list.value.ids.length === 0 && <li className="muted">No keys start with that.</li>}
            {list.value.ids.map((id) => (
              <li key={id}>
                <button
                  className={`linkish ${open.kind === "done" && open.value.entry.id === id ? "on" : ""}`}
                  onClick={() => openEntry(id)}
                >
                  {id}
                </button>
              </li>
            ))}
            {list.value.more && <li className="sub">More keys exist; type more of the key to narrow it down.</li>}
          </ul>
        )}
      </section>

      {open.kind === "loading" && <Waiting text="Reading it…" />}
      {open.kind === "error" && <div className="card notice error">{open.message}</div>}
      {open.kind === "done" && (
        <EntryEditor
          key={`${open.value.entry.dataStore}/${open.value.entry.id}/${open.value.entry.etag}`}
          view={open.value}
          notify={notify}
          onSaved={(v) => (setOpen({ kind: "done", value: v }), onLogged())}
          onReload={() => openEntry(open.value.entry.id)}
          onLogged={onLogged}
          onEdited={setEdited}
        />
      )}
    </div>
  );
}

function EntryEditor(props: {
  view: EntryView;
  notify: (m: string) => void;
  onSaved: (v: EntryView) => void;
  onReload: () => void;
  onLogged: () => void;
  onEdited: (edited: boolean) => void;
}) {
  const { entry, inGame } = props.view;
  const original = useMemo(() => JSON.stringify(entry.value, null, 2), [entry.value]);
  const [text, setText] = useState(original);
  const { onEdited } = props;
  useEffect(() => {
    onEdited(text !== original);
  }, [text, original, onEdited]);
  const [saving, setSaving] = useState(false);
  const [kicking, setKicking] = useState(false);
  const [confirmKick, setConfirmKick] = useState(false);
  const parseError = useMemo(() => {
    try {
      JSON.parse(text);
      return null;
    } catch (e) {
      return errMsg(e);
    }
  }, [text]);
  const userId = entry.users[0] ?? Number(/(\d+)$/.exec(entry.id)?.[1] ?? 0);

  async function save() {
    setSaving(true);
    try {
      const r = await robloxSaveEntry(entry.dataStore, entry.id, text, entry.etag);
      props.notify("Saved. Undo it from Changes.");
      props.onSaved(r.view);
    } catch (e) {
      props.notify(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  async function kick() {
    setKicking(true);
    try {
      await robloxKick(userId, "Your data is being updated. Rejoin in a minute.");
      setConfirmKick(false);
      props.onLogged();
      props.notify("Kicked. Wait a few seconds for their server to save, then reload and edit.");
    } catch (e) {
      props.notify(errMsg(e));
    } finally {
      setKicking(false);
    }
  }

  return (
    <section className="card panel entry-editor">
      <div className="panel-head">
        <div>
          <h2>
            {entry.dataStore} › {entry.id}
          </h2>
          <p className="muted">
            {entry.updated ? `Saved ${new Date(entry.updated).toLocaleString()}` : "Never saved"}
            {entry.users.length > 0 && ` · player ${entry.users.join(", ")}`}
          </p>
        </div>
        <button className="btn small" onClick={props.onReload}>
          Reload
        </button>
      </div>
      {inGame && (
        <div className="notice warning row-actions">
          <span className="grow">
            This player is in a live server right now (server {shortJob(inGame.jobId)}, saved {inGame.sinceSecs < 60 ? `${inGame.sinceSecs} seconds` : duration(inGame.sinceSecs)} ago). Their
            server will overwrite your change when it next saves. Kick them first, then reload and edit.
          </span>
          {userId > 0 && (
            <button className="btn small" onClick={() => setConfirmKick(true)}>
              Kick them…
            </button>
          )}
        </div>
      )}
      <textarea
        className="json-editor"
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        aria-label="Entry value as JSON"
        rows={Math.min(24, Math.max(8, text.split("\n").length + 1))}
      />
      <div className="row-actions">
        <span className={`grow sub ${parseError ? "error-text" : ""}`}>{parseError ? `Not valid JSON: ${parseError}` : "Valid JSON"}</span>
        <button className="btn" disabled={text === original || saving} onClick={() => setText(original)}>
          Reset
        </button>
        <button className="btn primary" disabled={text === original || !!parseError || saving} onClick={save}>
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {confirmKick && inGame && (
        <Modal
          title={`Kick ${entry.id} from the game?`}
          onClose={() => setConfirmKick(false)}
          busy={kicking}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmKick(false)} disabled={kicking}>
                Cancel
              </button>
              <button className="btn primary danger" onClick={kick} disabled={kicking}>
                {kicking ? "Kicking…" : "Kick them"}
              </button>
            </>
          }
        >
          <p>
            They leave server {shortJob(inGame.jobId)} with the message “Your data is being updated. Rejoin in a minute.” Their
            server saves their data as they leave; reload after a few seconds, then edit.
          </p>
          <p className="muted">A kick can't be undone. They can rejoin straight away.</p>
        </Modal>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- library

const SNIPPETS = {
  safeData: `local SafeData = require(game.ServerScriptService.Server.Kakusei.SafeData)

local PlayerData = SafeData.new("PlayerData", {
\tcoins = 0,
\tinventory = {},
})

-- anywhere in your server code:
local data = PlayerData:waitFor(player)
if data then
\tdata.coins += 10 -- SafeData saves it for you
end`,
  guard: `local Guard = require(game.ServerScriptService.Server.Kakusei.RemoteGuard)

Guard.event("BuyItem", { Guard.string(1, 40), Guard.int(1, 99) }, function(player, itemId, amount)
\t-- only runs with a 1-40 character itemId and a whole amount from 1 to 99
end, { perSecond = 3, burst = 5 })`,
};

function LibraryTab(props: { status: RobloxStatus; notify: (m: string) => void; onLogged: () => void; onStatus: (s: RobloxStatus) => void }) {
  const { status, notify, onLogged, onStatus } = props;
  const rojo = status.rojo;
  const [path, setPath] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [viewing, setViewing] = useState<LibraryFile | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  async function run(what: string, fn: () => Promise<RobloxStatus | null>) {
    setBusy(what);
    try {
      const s = await fn();
      if (s) onStatus(s);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function install(remove: boolean) {
    setBusy(remove ? "remove" : "install");
    try {
      const r = remove ? await robloxUninstallLibrary() : await robloxInstallLibrary();
      onStatus(r.status);
      setMessage(r.message);
      if (r.change) onLogged();
      setConfirmRemove(false);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const inst = rojo?.installed ?? null;
  const server = status.library.files.filter((f) => f.side === "server");
  const client = status.library.files.filter((f) => f.side === "client");

  return (
    <>
      <Panel
        title="Your Rojo project"
        sub="The library goes in a Kakusei folder next to your server and client scripts. Kakusei never touches your own files."
      >
        {rojo ? (
          <>
            <div className="facts-grid">
              <Fact label="Project">{rojo.name}</Fact>
              <Fact label="Server scripts">{rojo.serverDir ? <code>{rojo.serverDir}</code> : "not found"}</Fact>
              <Fact label="Player scripts">{rojo.clientDir ? <code>{rojo.clientDir}</code> : "not found"}</Fact>
              <Fact label="Library">
                {inst ? (
                  <>
                    version {inst.version} · {inst.files} files{" "}
                    <span className={`tag ${inst.upToDate ? "on" : "warn"}`}>{inst.upToDate ? "up to date" : `update to ${status.library.version}`}</span>
                  </>
                ) : (
                  "not installed"
                )}
              </Fact>
            </div>
            {rojo.notes.map((n) => (
              <div key={n} className="notice warning">
                {n}
              </div>
            ))}
            {inst && inst.edited.length > 0 && (
              <div className="notice warning">
                You changed {inst.edited.join(", ")}. Updating saves your copies to Kakusei's backup folder first; put your own
                code in your own scripts (or Config.luau) so updates don't replace it.
              </div>
            )}
            <div className="row-actions">
              <button className="btn primary" disabled={busy !== null || !rojo.serverDir || (inst?.upToDate ?? false)} onClick={() => install(false)}>
                {busy === "install" ? "Installing…" : inst ? (inst.upToDate ? "Up to date" : "Update library") : "Install library"}
              </button>
              {inst && (
                <button className="btn danger" disabled={busy !== null} onClick={() => setConfirmRemove(true)}>
                  Remove…
                </button>
              )}
              <button className="btn" disabled={busy !== null} onClick={() => run("pick", robloxPickProject)}>
                Choose another folder
              </button>
            </div>
          </>
        ) : (
          <div className="pick-project">
            {isDesktop && (
              <button className="btn primary" disabled={busy !== null} onClick={() => run("pick", robloxPickProject)}>
                {busy === "pick" ? "Opening…" : "Choose your Rojo project folder"}
              </button>
            )}
            <form
              className="search-row"
              onSubmit={(e) => {
                e.preventDefault();
                run("path", () => robloxChooseProject(path));
              }}
            >
              <input
                value={path}
                onChange={(e) => setPath(e.target.value)}
                placeholder="C:\Users\you\Projects\MyGame (the folder with default.project.json)"
                spellCheck={false}
                aria-label="Rojo project folder"
              />
              <button className="btn" disabled={!path.trim() || busy !== null}>
                Use this folder
              </button>
            </form>
          </div>
        )}
        {message && <div className="notice good">{message}</div>}
      </Panel>

      <Panel title="What's in it" sub={`Kakusei library ${status.library.version}, ${status.library.files.length} files, all --!strict Luau.`}>
        <div className="lib-columns">
          {[
            ["Server (ServerScriptService)", server],
            ["Players (StarterPlayerScripts)", client],
          ].map(([title, files]) => (
            <div key={title as string}>
              <h3>{title as string}</h3>
              <ul className="lib-files">
                {(files as LibraryFile[]).map((f) => (
                  <li key={f.name}>
                    <button className="linkish" onClick={() => setViewing(f)}>
                      {f.name}
                    </button>
                    {f.yours && <span className="tag on">yours</span>}
                    <div className="sub">{f.about}</div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Using it in your game">
        <div className="how-to">
          <h3>In-game admin commands</h3>
          <p className="muted">
            Type in chat as the game's owner (or an admin from Config.luau): <code>;kick name</code>, <code>;ban name 3 reason</code>,{" "}
            <code>;ban name perm</code>, <code>;unban name</code>, <code>;announce text</code>, <code>;to name</code>,{" "}
            <code>;bring name</code>, <code>;respawn name</code>, <code>;stats</code>, <code>;help</code>.
          </p>
          <h3>Player data that can't be lost or duplicated</h3>
          <CodeBlock code={SNIPPETS.safeData} notify={notify} />
          <h3>Safe remotes</h3>
          <CodeBlock code={SNIPPETS.guard} notify={notify} />
          <p className="sub">
            To test saving in Studio, turn on Game Settings → Security → Enable Studio Access to API Services. Live-server stats
            and messages from this app only work in published servers.
          </p>
        </div>
      </Panel>

      {viewing && <SourceDialog file={viewing} notify={notify} onClose={() => setViewing(null)} />}
      {confirmRemove && (
        <Modal
          title="Remove the Kakusei library?"
          onClose={() => setConfirmRemove(false)}
          busy={busy === "remove"}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmRemove(false)} disabled={busy === "remove"}>
                Cancel
              </button>
              <button className="btn primary danger" onClick={() => install(true)} disabled={busy === "remove"}>
                {busy === "remove" ? "Removing…" : "Remove"}
              </button>
            </>
          }
        >
          <p>
            Deletes the files Kakusei put in the Kakusei folders. Your Config.luau and any library files you edited are saved to
            Kakusei's backup folder first. Your own scripts aren't touched.
          </p>
          <p className="muted">If your code requires SafeData or RemoteGuard, take that out too.</p>
        </Modal>
      )}
    </>
  );
}

function CodeBlock({ code, notify }: { code: string; notify: (m: string) => void }) {
  return (
    <div className="code-block">
      <button
        className="btn small"
        onClick={() =>
          navigator.clipboard.writeText(code).then(
            () => notify("Copied."),
            () => notify("Couldn't access the clipboard."),
          )
        }
      >
        Copy
      </button>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function SourceDialog({ file, notify, onClose }: { file: LibraryFile; notify: (m: string) => void; onClose: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    robloxLibrarySource(file.side, file.name)
      .then((c) => live && setCode(c))
      .catch((e) => live && setFailed(errMsg(e)));
    return () => {
      live = false;
    };
  }, [file.side, file.name]);
  return (
    <Modal
      title={file.name}
      wide
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          Close
        </button>
      }
    >
      <p className="muted">{file.about}</p>
      {failed ? <p className="error-text">{failed}</p> : code == null ? <p className="muted">Loading…</p> : <CodeBlock code={code} notify={notify} />}
    </Modal>
  );
}

// ---------------------------------------------------------------- API key

const PERMS: [keyof Omit<NonNullable<NonNullable<RobloxStatus["link"]>["permissions"]>, "checkedUnix">, string][] = [
  ["bans", "Ban and unban players"],
  ["playerData", "Read and edit player data"],
  ["liveServers", "See live servers"],
  ["messages", "Announcements and kicks"],
  ["restart", "Restart outdated servers"],
];

function AccessTag({ a }: { a: Access }) {
  const text = a.state === "yes" ? "Allowed" : a.state === "no" ? "Not allowed" : "Not checked";
  return <span className={`tag ${a.state === "yes" ? "on" : a.state === "no" ? "warn" : "off"}`}>{text}</span>;
}

function KeyTab({ status, notify, onStatus }: { status: RobloxStatus; notify: (m: string) => void; onStatus: (s: RobloxStatus) => void }) {
  const [key, setKey] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const perms = status.link?.permissions ?? null;

  async function run(what: string, fn: () => Promise<RobloxStatus>, done: string) {
    setBusy(what);
    try {
      onStatus(await fn());
      setKey("");
      notify(done);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Panel
        title="What the key can do"
        sub={status.hasKey ? `Key ending ${status.keyHint ?? ""} is saved, encrypted, on this PC. It's only ever sent to apis.roblox.com.` : "No key yet. Without one, Kakusei can only show your game's public details."}
        actions={
          status.hasKey && (
            <>
              <button className="btn small" disabled={busy !== null} onClick={() => run("recheck", robloxRecheck, "Checked again.")}>
                {busy === "recheck" ? "Checking…" : "Check again"}
              </button>
              <button className="btn small danger" disabled={busy !== null} onClick={() => run("remove", robloxRemoveKey, "Key removed from this PC.")}>
                Remove key
              </button>
            </>
          )
        }
      >
        {perms ? (
          <table className="data-table perms-table">
            <tbody>
              {PERMS.map(([id, label]) => (
                <tr key={id}>
                  <td>{label}</td>
                  <td>
                    <AccessTag a={perms[id]} />
                  </td>
                  <td className="sub">
                    {perms[id].state === "yes"
                      ? ""
                      : perms[id].state === "unknown"
                        ? `Roblox only tells when it's used. Needs: ${perms[id].needs}`
                        : `Add: ${perms[id].needs}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          status.hasKey && <p className="muted">Check again to see what it can do for this game.</p>
        )}
      </Panel>

      <form
        className="card setup-form"
        onSubmit={(e) => {
          e.preventDefault();
          run("save", () => robloxSetKey(key), "Key saved.");
        }}
      >
        <h2>{status.hasKey ? "Replace the key" : "Add an Open Cloud API key"}</h2>
        <ol className="steps">
          <li>
            Open <strong>create.roblox.com</strong> → Creator Dashboard → <strong>Open Cloud → API Keys</strong> (for a group game,
            switch to the group first) and press <strong>Create API Key</strong>. Name it "Kakusei".
          </li>
          <li>
            Under <strong>Access Permissions</strong>, add each of these, and pick <strong>{status.link?.name ?? "your game"}</strong>{" "}
            for each:
            <ul>
              <li>User Restrictions: read and write (bans)</li>
              <li>Data Stores: list data stores, list entries, read and update entries (player data)</li>
              <li>Memory Store: read sorted maps (live servers)</li>
              <li>Messaging Service: publish (announcements and kicks)</li>
              <li>Universe: write (restart servers; optional)</li>
            </ul>
          </li>
          <li>
            Under <strong>Security → Accepted IP Addresses</strong> add <code>0.0.0.0/0</code> (or just your home's address), then
            save and generate the key.
          </li>
          <li>Copy the key and paste it here.</li>
        </ol>
        <label className="field">
          <span className="field-label">API key</span>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} placeholder="Paste the key" />
        </label>
        <AgeConsent company="Roblox" checked={agreed} onChange={setAgreed} />
        <div className="row-actions">
          <button className="btn primary" disabled={busy !== null || key.trim().length < 20 || !agreed}>
            {busy === "save" ? "Checking it with Roblox…" : "Save key"}
          </button>
        </div>
        <p className="sub">
          Anyone with this key can do what you allowed above, so don't share it. Kakusei checks it with Roblox before saving it,
          and only keeps it on this PC.
        </p>
      </form>
    </>
  );
}

// ---------------------------------------------------------------- this PC

const PC_CATEGORIES = new Set(["roblox", "gaming", "display", "power", "graphics"]);

function PcTab(props: {
  notify: (m: string) => void;
  onAsk: (q: string) => void;
  report: ScanReport | null;
  scanning: boolean;
  busy: boolean;
  onScan: () => void;
  onAction: (f: Finding) => void;
  onShortcut: (f: Finding) => void;
}) {
  const { report } = props;
  const [net, setNet] = useState<Load<NetworkReport>>({ kind: "idle" });
  const ask = (f: Finding) => props.onAsk(`My Kakusei check found this about Roblox on my PC: "${f.title}". ${f.detail} What should I do?`);

  const findings = useMemo(() => {
    if (!report) return [];
    const list = report.findings.filter((f) => PC_CATEGORIES.has(f.category) && (f.category === "roblox" || f.severity !== "good"));
    return list.sort((a, b) => Number(b.category === "roblox") - Number(a.category === "roblox"));
  }, [report]);
  const roblox = report?.snapshot.roblox ?? null;

  async function testNet() {
    setNet({ kind: "loading" });
    try {
      setNet({ kind: "done", value: await networkCheck() });
    } catch (e) {
      setNet({ kind: "error", message: errMsg(e) });
    }
  }

  const netFindings = net.kind === "done" ? net.value.findings.filter((f) => f.category === "roblox" || f.severity === "critical" || f.severity === "warning") : [];

  return (
    <>
      <Panel
        title="Make Roblox run smoother on this PC"
        sub="Checks what slows Roblox down here: its frame-rate cap, graphics settings, which graphics chip it runs on, and the usual PC problems."
        actions={
          <button className="btn small primary" disabled={props.scanning} onClick={props.onScan}>
            {props.scanning ? "Checking…" : report ? "Check again" : "Check this PC"}
          </button>
        }
      >
        {props.scanning && !report && <p className="muted">Checking… this takes a few seconds.</p>}
        {report && roblox && !roblox.installed && <p className="muted">Roblox isn't installed for this Windows user, so only the general checks apply.</p>}
        {report && roblox?.installed && (
          <div className="facts-grid">
            <Fact label="Roblox">{roblox.launcher ? `via ${roblox.launcher}` : "installed"}</Fact>
            <Fact label="Graphics quality">
              {roblox.graphicsQuality == null ? "unknown" : roblox.graphicsQuality === 0 ? "Automatic" : `${roblox.graphicsQuality} of 10`}
            </Fact>
            <Fact label="Frame rate cap">{roblox.fpsCap != null && roblox.fpsCap > 0 ? `${roblox.fpsCap} FPS` : "Roblox's default"}</Fact>
          </div>
        )}
        {report && findings.length === 0 && <p className="muted">Nothing here is holding Roblox back.</p>}
      </Panel>

      {findings.map((f) => (
        <FindingCard key={f.id} finding={f} busy={props.busy} onShortcut={props.onShortcut} onAction={props.onAction} onAsk={ask} />
      ))}

      <Panel
        title="Connection to Roblox"
        sub="Tests your router, the internet and Roblox itself (about 5 seconds). In a game, Roblox's Performance Stats setting shows your ping to that server."
        actions={
          <button className="btn small" disabled={net.kind === "loading"} onClick={testNet}>
            {net.kind === "loading" ? "Testing…" : net.kind === "done" ? "Test again" : "Test connection"}
          </button>
        }
      >
        {net.kind === "error" && <p className="error-text">{net.message}</p>}
        {net.kind === "done" && (
          <p>
            <strong>{net.value.verdict}</strong>
            {net.value.roblox && net.value.roblox.received > 0 && <span className="muted"> · Roblox answered in {Math.round(net.value.roblox.minMs)} ms</span>}
          </p>
        )}
      </Panel>
      {netFindings.map((f) => (
        <FindingCard key={`net-${f.id}`} finding={f} busy={props.busy} onShortcut={props.onShortcut} onAction={props.onAction} onAsk={ask} />
      ))}
    </>
  );
}
