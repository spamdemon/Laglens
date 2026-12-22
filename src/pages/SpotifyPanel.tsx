import { useCallback, useEffect, useMemo, useState } from "react";
import { AgeConsent } from "../components/AgeConsent";
import {
  openShortcut,
  spotifyAddTracks,
  spotifyConnect,
  spotifyControl,
  spotifyCreatePlaylist,
  spotifyDisconnect,
  spotifyNow,
  spotifyOpenPlaylist,
  spotifyPlaylists,
  spotifyPlaylistTracks,
  spotifyRemoveTrack,
  spotifySearch,
  spotifySetClientId,
  spotifyStatus,
} from "../api";
import { Modal } from "../components/Modal";
import { ago, errMsg } from "../format";
import { clock, usePlayer } from "../usePlayer";
import type { SpotifyControl, SpotifyNow, SpotifyPlaylist, SpotifyStatus, SpotifyTrack } from "../types";

type View = { kind: "playlist"; id: string } | { kind: "search" };

/** Spotify: the user's own playlists, through their own Spotify app. Spotify plays; Kakusei shows and works the buttons. */
export function SpotifyPanel(props: { notify: (msg: string) => void }) {
  const { notify } = props;
  const [st, setSt] = useState<SpotifyStatus | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    spotifyStatus().then(setSt).catch((e) => notify(`Couldn't read the Spotify link: ${errMsg(e)}`));
  }, [notify]);

  if (!st) return <p className="muted">Reading the Spotify link…</p>;
  if (!st.clientId || editing) return <SpotifySetup st={st} notify={notify} onSaved={(s) => (setSt(s), setEditing(false))} onCancel={st.clientId ? () => setEditing(false) : undefined} />;
  if (!st.connected) return <SpotifyConnect st={st} notify={notify} onStatus={setSt} onEdit={() => setEditing(true)} />;
  return <SpotifyLinked st={st} notify={notify} onStatus={setSt} />;
}

/** Steps to make the user's own Spotify app, then the Client ID. */
function SpotifySetup(props: { st: SpotifyStatus; notify: (msg: string) => void; onSaved: (s: SpotifyStatus) => void; onCancel?: () => void }) {
  const { st, notify } = props;
  const [id, setId] = useState(st.clientId ?? "");
  const [busy, setBusy] = useState(false);
  const clean = id.trim();
  const looksRight = /^[0-9a-zA-Z]{32}$/.test(clean);

  async function save() {
    setBusy(true);
    try {
      props.onSaved(await spotifySetClientId(clean));
      notify("Saved. Now connect your Spotify account.");
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card spotify-setup">
      <h2>Link your Spotify</h2>
      <p className="muted">
        Spotify lets apps like Kakusei in through a free "app" you make on Spotify's developer site. It takes about two minutes, once.
        Your Spotify password never goes to Kakusei: you sign in on Spotify's own page.
      </p>
      <ol className="steps spotify-steps">
        <li>
          <strong>Open Spotify for Developers</strong> and sign in with your Spotify account.{" "}
          <button className="linkish" onClick={() => openShortcut("spotifyDashboard").catch((e) => notify(errMsg(e)))}>
            Open it
          </button>
        </li>
        <li>
          Press <strong>Create app</strong>. Give it any name and description, for example "Kakusei on my PC".
        </li>
        <li>
          Under <strong>Redirect URIs</strong>, add this address exactly, then press Add:
          <span className="copy-row">
            <code>{st.redirectUri}</code>
            <button
              className="btn small ghost"
              onClick={() =>
                navigator.clipboard.writeText(st.redirectUri).then(
                  () => notify("Copied the address."),
                  () => notify("Couldn't copy. Select the address and copy it."),
                )
              }
            >
              Copy
            </button>
          </span>
        </li>
        <li>
          Under <strong>Which API/SDKs are you planning to use?</strong>, tick <strong>Web API</strong>. Agree to Spotify's terms and press Save.
        </li>
        <li>
          Open the app's <strong>Settings</strong>, copy the <strong>Client ID</strong> and paste it here. Kakusei doesn't need the Client secret, so leave that alone.
        </li>
      </ol>
      <div className="spotify-id">
        <input
          className="search music-search"
          placeholder="Client ID (32 letters and numbers)"
          value={id}
          onChange={(e) => setId(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && looksRight && !busy && save()}
          aria-label="Spotify Client ID"
          spellCheck={false}
          autoComplete="off"
        />
        <button className="btn primary" disabled={!looksRight || busy} onClick={save}>
          Save
        </button>
        {props.onCancel && (
          <button className="btn ghost" onClick={props.onCancel} disabled={busy}>
            Cancel
          </button>
        )}
      </div>
      {clean && !looksRight && <p className="sub warn-text">A Client ID is 32 letters and numbers. Check you copied the Client ID, not the secret.</p>}
      <p className="sub">
        Good to know: apps you make this way are for you and a few people you add, and Spotify may ask for Premium to make one. If
        Spotify later says you aren't allowed, add your Spotify account under <strong>User Management</strong> in the app's settings.
      </p>
    </section>
  );
}

/** Client ID saved: sign in on Spotify's page. */
function SpotifyConnect(props: { st: SpotifyStatus; notify: (msg: string) => void; onStatus: (s: SpotifyStatus) => void; onEdit: () => void }) {
  const { notify } = props;
  const [waiting, setWaiting] = useState(false);
  const [agreed, setAgreed] = useState(false);

  async function connect() {
    setWaiting(true);
    try {
      const s = await spotifyConnect();
      props.onStatus(s);
      notify(s.user ? `Connected to Spotify as ${s.user}.` : "Connected to Spotify.");
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setWaiting(false);
    }
  }

  return (
    <section className="card spotify-setup">
      <h2>Connect your Spotify account</h2>
      <p className="muted">
        Kakusei opens Spotify's sign-in page in your browser. Sign in there and press <strong>Agree</strong>, and you're back here. Kakusei
        asks to see and change your playlists and to work Spotify's play buttons, nothing else.
      </p>
      {waiting ? (
        <div className="spotify-wait" role="status">
          <span className="spinner small" aria-hidden />
          <span>
            Waiting for you in the browser… Finish signing in there. If the page didn't open or you closed it, it stops waiting after 5 minutes,
            then press Connect again.
          </span>
        </div>
      ) : (
        <>
        <AgeConsent company="Spotify" checked={agreed} onChange={setAgreed} />
        <div className="row-actions">
          <button className="btn primary" onClick={connect} disabled={!agreed}>
            Connect Spotify
          </button>
          <button className="btn ghost" onClick={props.onEdit}>
            Change the Client ID
          </button>
        </div>
        </>
      )}
      <p className="sub">
        If Spotify says the address isn't allowed, check the app's Redirect URIs has <code>{props.st.redirectUri}</code> exactly. The sign-in key
        Spotify gives back is kept encrypted on this PC (Windows protects it with your account) and never leaves it.
      </p>
    </section>
  );
}

function SpotifyLinked(props: { st: SpotifyStatus; notify: (msg: string) => void; onStatus: (s: SpotifyStatus) => void }) {
  const { st, notify } = props;
  const local = usePlayer();
  const [lists, setLists] = useState<SpotifyPlaylist[] | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [tracks, setTracks] = useState<SpotifyTrack[] | null>(null);
  const [now, setNow] = useState<SpotifyNow | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<SpotifyTrack[] | null>(null);
  const [dialog, setDialog] = useState<{ kind: "disconnect" } | { kind: "new"; uri: string | null } | { kind: "remove"; p: SpotifyPlaylist; t: SpotifyTrack } | null>(null);

  const run = useCallback(
    async <T,>(f: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true);
      try {
        return await f();
      } catch (e) {
        notify(errMsg(e));
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [notify],
  );

  const loadLists = useCallback(async () => {
    try {
      const l = await spotifyPlaylists();
      setLists(l);
      setView((v) => v ?? (l[0] ? { kind: "playlist", id: l[0].id } : { kind: "search" }));
    } catch (e) {
      setLists([]);
      notify(errMsg(e));
    }
  }, [notify]);
  useEffect(() => {
    loadLists();
  }, [loadLists]);

  const playlist = view?.kind === "playlist" ? lists?.find((p) => p.id === view.id) : undefined;
  const mine = useMemo(() => (lists ?? []).filter((p) => p.mine), [lists]);

  // The open playlist's songs.
  useEffect(() => {
    if (!playlist) return;
    let gone = false;
    setTracks(null);
    spotifyPlaylistTracks(playlist.id)
      .then((t) => !gone && setTracks(t))
      .catch((e) => {
        if (!gone) {
          setTracks([]);
          notify(errMsg(e));
        }
      });
    return () => {
      gone = true;
    };
  }, [playlist?.id, notify]); // eslint-disable-line react-hooks/exhaustive-deps

  // What Spotify is playing: asked every 5 seconds while Kakusei is in front, counted on in between.
  useEffect(() => {
    let gone = false;
    const ask = () => {
      if (document.hidden) return;
      spotifyNow()
        .then((n) => !gone && setNow(n))
        .catch(() => {});
    };
    ask();
    const t = window.setInterval(ask, 5000);
    return () => {
      gone = true;
      window.clearInterval(t);
    };
  }, []);
  useEffect(() => {
    if (!now?.playing) return;
    const t = window.setInterval(() => setNow((n) => (n && n.playing ? { ...n, progressSecs: Math.min(n.progressSecs + 1, n.track?.secs ?? n.progressSecs + 1) } : n)), 1000);
    return () => window.clearInterval(t);
  }, [now?.playing]);

  async function control(c: SpotifyControl) {
    // One music at a time: Kakusei's own player stops for Spotify.
    if ((c.kind === "resume" || c.kind === "playlist" || c.kind === "track") && local.playing) local.toggle();
    const n = await run(() => spotifyControl(c));
    if (n) setNow(n);
  }

  async function search() {
    const q = query.trim();
    if (!q) return;
    const r = await run(() => spotifySearch(q));
    if (r) setFound(r);
  }

  async function addTo(target: string, t: SpotifyTrack) {
    if (target === "new") {
      setDialog({ kind: "new", uri: t.uri });
      return;
    }
    const p = lists?.find((x) => x.id === target);
    if (!p) return;
    // These answer nothing, so `true` says it worked (`run` gives undefined when it didn't).
    const ok = await run(() => spotifyAddTracks(p.id, [t.uri]).then(() => true));
    if (ok) {
      setLists((l) => l?.map((x) => (x.id === p.id ? { ...x, tracks: x.tracks + 1 } : x)) ?? l);
      if (playlist?.id === p.id) setTracks((ts) => (ts ? [...ts, t] : ts));
      notify(`Added "${t.name}" to ${p.name} on Spotify.`);
    }
  }

  const playingUri = now?.track?.uri;

  return (
    <div className="spotify">
      <section className="card spotify-bar">
        <Cover src={now?.track?.image ?? null} name={now?.track?.name ?? "Spotify"} size={52} />
        <div className="grow spotify-now">
          {now?.track ? (
            <>
              <strong>{now.track.name}</strong>
              <span className="sub">
                {now.track.artists}
                {now.device ? ` · on ${now.device}` : ""} · {clock(now.progressSecs)} / {clock(now.track.secs)}
              </span>
            </>
          ) : (
            <>
              <strong>Nothing playing on Spotify</strong>
              <span className="sub">Press ▶ on a playlist or song. Spotify needs to be open on this PC or your phone.</span>
            </>
          )}
        </div>
        <div className="spotify-controls">
          <button className="icon-btn" aria-label="Spotify: previous song" disabled={busy || !now?.track} onClick={() => control({ kind: "previous" })}>
            ⏮
          </button>
          <button
            className="icon-btn big"
            aria-label={now?.playing ? "Spotify: pause" : "Spotify: play"}
            disabled={busy || !now?.track}
            onClick={() => control({ kind: now?.playing ? "pause" : "resume" })}
          >
            {now?.playing ? "❚❚" : "▶"}
          </button>
          <button className="icon-btn" aria-label="Spotify: next song" disabled={busy || !now?.track} onClick={() => control({ kind: "next" })}>
            ⏭
          </button>
        </div>
        <div className="spotify-account">
          <span className="sub">
            {st.user ? `Signed in as ${st.user}` : "Connected"}
            {st.connectedAt ? ` · since ${ago(st.connectedAt)}` : ""}
          </span>
          <button className="btn small ghost" onClick={() => setDialog({ kind: "disconnect" })}>
            Disconnect
          </button>
        </div>
      </section>

      <div className="music-layout">
        <aside className="card music-side">
          <button className={`music-nav ${view?.kind === "search" ? "active" : ""}`} onClick={() => setView({ kind: "search" })} aria-current={view?.kind === "search" ? "page" : undefined}>
            <span>Find songs</span>
          </button>
          <div className="music-side-head">
            <span>Your Spotify playlists</span>
            <button className="linkish" onClick={() => setDialog({ kind: "new", uri: null })}>
              New
            </button>
          </div>
          {lists === null && <p className="sub">Asking Spotify…</p>}
          {lists?.length === 0 && <p className="sub">No playlists yet. Make one with New.</p>}
          {lists?.map((p) => (
            <button
              key={p.id}
              title={p.name}
              className={`music-nav spotify-nav ${view?.kind === "playlist" && view.id === p.id ? "active" : ""}`}
              onClick={() => setView({ kind: "playlist", id: p.id })}
              aria-current={view?.kind === "playlist" && view.id === p.id ? "page" : undefined}
            >
              <Cover src={p.image} name={p.name} size={28} />
              <span className="grow">{p.name}</span>
              <span className="count">{p.tracks}</span>
            </button>
          ))}
          <button className="linkish music-import" onClick={() => (setLists(null), loadLists())} disabled={busy}>
            Ask Spotify again
          </button>
        </aside>

        <section className="card music-main">
          {view?.kind === "search" ? (
            <>
              <div className="music-head">
                <div className="grow">
                  <h2>Find songs</h2>
                  <p className="sub">Search Spotify, play a song, or add it to one of your playlists.</p>
                </div>
              </div>
              <div className="spotify-search">
                <input
                  className="search music-search"
                  placeholder="Song, artist or album"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && search()}
                  aria-label="Search Spotify"
                />
                <button className="btn primary" onClick={search} disabled={busy || !query.trim()}>
                  Search
                </button>
              </div>
              {found === null ? null : found.length === 0 ? (
                <p className="muted music-none">Spotify found nothing for that.</p>
              ) : (
                <TrackRows
                  tracks={found}
                  playingUri={playingUri}
                  playing={!!now?.playing}
                  onPlay={(t) => control({ kind: "track", uri: t.uri })}
                  extra={(t) => (
                    <select className="add-to" value="" aria-label={`Add ${t.name} to a Spotify playlist`} onChange={(e) => addTo(e.target.value, t)} disabled={busy}>
                      <option value="">+</option>
                      {mine.map((p) => (
                        <option key={p.id} value={p.id}>
                          Add to {p.name}
                        </option>
                      ))}
                      <option value="new">Add to a new playlist…</option>
                    </select>
                  )}
                />
              )}
            </>
          ) : playlist ? (
            <>
              <div className="music-head">
                <Cover src={playlist.image} name={playlist.name} size={64} />
                <div className="grow">
                  <h2>{playlist.name}</h2>
                  <p className="sub">
                    {playlist.mine ? "Yours" : `By ${playlist.owner}`} · {playlist.tracks} {playlist.tracks === 1 ? "song" : "songs"}
                    {tracks?.length ? ` · ${clock(tracks.reduce((a, t) => a + t.secs, 0))}` : ""}
                  </p>
                </div>
                <button className="btn primary small" disabled={busy || !tracks?.length} onClick={() => control({ kind: "playlist", id: playlist.id, from: null })}>
                  ▶ Play
                </button>
                <button className="btn small ghost" onClick={() => spotifyOpenPlaylist(playlist.id).catch((e) => notify(errMsg(e)))}>
                  Open in Spotify
                </button>
              </div>
              {tracks === null ? (
                <p className="muted music-none">Asking Spotify for the songs…</p>
              ) : tracks.length === 0 ? (
                <p className="muted music-none">{playlist.mine ? "This playlist is empty. Use Find songs to add some." : "No songs Kakusei can show in this playlist."}</p>
              ) : (
                <TrackRows
                  tracks={tracks}
                  playingUri={playingUri}
                  playing={!!now?.playing}
                  onPlay={(t) => control({ kind: "playlist", id: playlist.id, from: t.uri })}
                  extra={(t) =>
                    playlist.mine ? (
                      <button className="icon-btn small" aria-label={`Take ${t.name} out of ${playlist.name}`} onClick={() => setDialog({ kind: "remove", p: playlist, t })} disabled={busy}>
                        −
                      </button>
                    ) : null
                  }
                />
              )}
            </>
          ) : (
            <p className="muted music-none">Pick a playlist.</p>
          )}
        </section>
      </div>

      <p className="sub spotify-note">
        Spotify plays the music, in the Spotify app on this PC or another device; Kakusei downloads nothing. Playing, pausing and skipping from
        here need Spotify Premium and Spotify open somewhere. Without Premium, use Open in Spotify. Changes to playlists happen on your Spotify
        account.
      </p>

      {dialog?.kind === "disconnect" && (
        <Modal
          title="Disconnect Spotify?"
          busy={busy}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={busy}>
                Stay connected
              </button>
              <button
                className="btn primary"
                disabled={busy}
                onClick={async () => {
                  const s = await run(spotifyDisconnect);
                  if (s) {
                    setDialog(null);
                    props.onStatus(s);
                    notify("Disconnected from Spotify. The sign-in key is gone from this PC.");
                  }
                }}
              >
                Disconnect
              </button>
            </>
          }
        >
          <p>
            Kakusei deletes its Spotify sign-in key from this PC. Your playlists stay on Spotify. Your Client ID stays, so connecting again is
            one click. To take Kakusei's access away on Spotify's side too, remove it under Manage apps in your Spotify account.
          </p>
        </Modal>
      )}
      {dialog?.kind === "new" && (
        <NewPlaylist
          busy={busy}
          onClose={() => setDialog(null)}
          onDone={async (name) => {
            const p = await run(async () => {
              const made = await spotifyCreatePlaylist(name);
              if (dialog.uri) await spotifyAddTracks(made.id, [dialog.uri]);
              return { ...made, tracks: made.tracks + (dialog.uri ? 1 : 0) };
            });
            if (p) {
              setDialog(null);
              setLists((l) => [p, ...(l ?? [])]);
              setView({ kind: "playlist", id: p.id });
              notify(dialog.uri ? `Made "${p.name}" on Spotify with that song.` : `Made "${p.name}" on Spotify.`);
            }
          }}
        />
      )}
      {dialog?.kind === "remove" && (
        <Modal
          title={`Take "${dialog.t.name}" out of ${dialog.p.name}?`}
          busy={busy}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={busy}>
                Keep it
              </button>
              <button
                className="btn primary danger"
                disabled={busy}
                onClick={async () => {
                  const { p, t } = dialog;
                  const ok = await run(() => spotifyRemoveTrack(p.id, t.uri).then(() => true));
                  if (ok) {
                    setDialog(null);
                    setTracks((ts) => ts?.filter((x) => x.uri !== t.uri) ?? ts);
                    setLists((l) => l?.map((x) => (x.id === p.id ? { ...x, tracks: Math.max(0, x.tracks - 1) } : x)) ?? l);
                    notify(`Took "${t.name}" out of ${p.name} on Spotify.`);
                  }
                }}
              >
                Take it out
              </button>
            </>
          }
        >
          <p>
            This changes the playlist on your Spotify account, and Kakusei can't undo it for you. To put the song back later, find it with Find
            songs and add it again (it goes at the end).
          </p>
        </Modal>
      )}
    </div>
  );
}

function TrackRows(props: {
  tracks: SpotifyTrack[];
  playingUri: string | undefined;
  playing: boolean;
  onPlay: (t: SpotifyTrack) => void;
  extra: (t: SpotifyTrack) => React.ReactNode;
}) {
  return (
    <ol className="track-list">
      {props.tracks.map((t, i) => {
        const current = props.playingUri === t.uri;
        return (
          <li key={`${t.uri}-${i}`} className={`track ${current ? "current" : ""}`} onDoubleClick={() => props.onPlay(t)}>
            <button className="track-play" onClick={() => props.onPlay(t)} aria-label={`Play ${t.name} on Spotify`}>
              <span className="track-n">{current && props.playing ? <span className="eq" aria-hidden><i /><i /><i /></span> : i + 1}</span>
              <span className="track-icon" aria-hidden>
                ▶
              </span>
            </button>
            <span className="track-main">
              <strong>{t.name}</strong>
              <span>{t.artists}</span>
            </span>
            <span className="track-album">{t.album}</span>
            <span className="track-time">{t.secs ? clock(t.secs) : ""}</span>
            <span className="track-actions">{props.extra(t)}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Spotify's picture, or a coloured tile with the first letter when there isn't one (or it won't load). */
function Cover(props: { src: string | null; name: string; size: number }) {
  const [broken, setBroken] = useState(false);
  const style = { width: props.size, height: props.size };
  if (props.src && !broken) return <img className="spotify-cover" src={props.src} alt="" style={style} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  let h = 0;
  for (const c of props.name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return (
    <span className="spotify-cover blank" style={{ ...style, background: `linear-gradient(135deg, hsl(${h} 70% 45%), hsl(${(h + 60) % 360} 70% 30%))`, fontSize: props.size * 0.42 }} aria-hidden>
      {props.name.trim().charAt(0).toUpperCase() || "♫"}
    </span>
  );
}

function NewPlaylist(props: { busy: boolean; onClose: () => void; onDone: (name: string) => void }) {
  const [name, setName] = useState("");
  const ok = name.trim().length > 0 && name.trim().length <= 100;
  return (
    <Modal
      title="New Spotify playlist"
      busy={props.busy}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={props.busy}>
            Cancel
          </button>
          <button className="btn primary" disabled={!ok || props.busy} onClick={() => props.onDone(name)}>
            Make it
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Name</span>
        <input
          autoFocus
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && ok && !props.busy && props.onDone(name)}
        />
      </label>
      <p className="sub">It's made on your Spotify account as a private playlist. Kakusei can't delete playlists; you can in Spotify.</p>
    </Modal>
  );
}
