import { useEffect, useMemo, useState } from "react";
import {
  musicAddFolder,
  musicExportPlaylist,
  musicImportPlaylist,
  musicPlaylistCreate,
  musicPlaylistDelete,
  musicPlaylistRename,
  musicPlaylistSet,
  musicRemoveFolder,
  musicRescan,
  musicStatus,
} from "../api";
import { Modal } from "../components/Modal";
import { SpotifyPanel } from "./SpotifyPanel";
import { ago, errMsg } from "../format";
import { clock, usePlayer } from "../usePlayer";
import type { MusicStatus, Playlist, Track } from "../types";

type View = { kind: "all" } | { kind: "playlist"; id: string };
type Source = "files" | "spotify";
const SOURCE_KEY = "kakusei.music.source";

/** Music from the user's own files: folders, songs, playlists. */
export function MusicPage(props: { notify: (msg: string) => void }) {
  const { notify } = props;
  const player = usePlayer();
  const [source, setSourceState] = useState<Source>(() => (localStorage.getItem(SOURCE_KEY) === "spotify" ? "spotify" : "files"));
  const setSource = (s: Source) => {
    setSourceState(s);
    localStorage.setItem(SOURCE_KEY, s);
  };
  const [st, setSt] = useState<MusicStatus | null>(null);
  const [view, setView] = useState<View>({ kind: "all" });
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  /** A dialog: a new playlist (with songs to put in it), renaming one, or deleting one. */
  const [dialog, setDialog] = useState<{ kind: "new"; tracks: string[] } | { kind: "rename"; p: Playlist } | { kind: "delete"; p: Playlist } | { kind: "folder"; path: string; name: string } | null>(null);

  useEffect(() => {
    musicStatus().then(setSt).catch((e) => notify(`Couldn't read your music: ${errMsg(e)}`));
  }, [notify]);

  async function run<T>(f: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    try {
      return await f();
    } catch (e) {
      notify(errMsg(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const byId = useMemo(() => new Map((st?.tracks ?? []).map((t) => [t.id, t])), [st]);
  const playlist = view.kind === "playlist" ? st?.playlists.find((p) => p.id === view.id) : undefined;
  // A playlist that went (deleted) shows All songs.
  useEffect(() => {
    if (view.kind === "playlist" && st && !st.playlists.some((p) => p.id === view.id)) setView({ kind: "all" });
  }, [st, view]);

  const list: Track[] = useMemo(() => {
    if (!st) return [];
    const base = playlist ? playlist.tracks.map((id) => byId.get(id)).filter((t): t is Track => !!t) : st.tracks;
    const q = search.trim().toLowerCase();
    return q ? base.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q)) : base;
  }, [st, playlist, byId, search]);
  const away = playlist ? playlist.tracks.filter((id) => !byId.has(id)).length : 0;
  const title = playlist ? playlist.name : "All songs";
  const total = list.reduce((a, t) => a + t.secs, 0);

  async function addFolder() {
    const s = await run(musicAddFolder);
    if (s) {
      const before = st?.tracks.length ?? 0;
      setSt(s);
      notify(`Added. ${s.tracks.length - before} songs found${s.capped ? " (that's the most Kakusei keeps)" : ""}.`);
    }
  }

  async function addTo(target: string, ids: string[]) {
    if (target === "new") {
      setDialog({ kind: "new", tracks: ids });
      return;
    }
    const p = st?.playlists.find((x) => x.id === target);
    if (!p) return;
    const fresh = ids.filter((id) => !p.tracks.includes(id));
    if (!fresh.length) {
      notify(`Already in ${p.name}.`);
      return;
    }
    const s = await run(() => musicPlaylistSet(p.id, [...p.tracks, ...fresh]));
    if (s) {
      setSt(s);
      notify(fresh.length === 1 ? `Added "${byId.get(fresh[0])?.title}" to ${p.name}.` : `Added ${fresh.length} songs to ${p.name}.`);
    }
  }

  async function setOrder(p: Playlist, tracks: string[]) {
    const s = await run(() => musicPlaylistSet(p.id, tracks));
    if (s) setSt(s);
  }

  async function exportPlaylist(p: Playlist) {
    const saved = await run(() => musicExportPlaylist(p.id, p.name));
    if (saved) notify(`Saved ${saved}. Other music players open it too.`);
  }

  async function importPlaylist() {
    const r = await run(musicImportPlaylist);
    if (r) {
      setSt(r.status);
      const added = r.status.playlists[r.status.playlists.length - 1];
      if (added) setView({ kind: "playlist", id: added.id });
      notify(
        r.missing
          ? `Imported "${r.name}". ${r.missing} of its songs aren't in your music, so they were left out.`
          : `Imported "${r.name}".`,
      );
    }
  }

  if (!st) return <p className="muted">Reading your music…</p>;

  return (
    <div className="music-page">
      <div className="page-head">
        <div>
          <h1>Music</h1>
          <p className="muted">
            {source === "files"
              ? "Your own songs, from folders on this PC, in playlists you make. Kakusei only plays them: it never changes, moves or deletes them, and downloads nothing."
              : "Your Spotify playlists, linked with your own Spotify account. Spotify plays the music; Kakusei shows your playlists and works the buttons. Nothing is downloaded."}
          </p>
        </div>
        {source === "files" && <div className="head-actions">
          <button className="btn small" onClick={addFolder} disabled={busy}>
            Add a music folder…
          </button>
          {st.folders.length > 0 && (
            <button
              className="btn small ghost"
              onClick={async () => {
                const s = await run(musicRescan);
                if (s) {
                  setSt(s);
                  notify(`Read again: ${s.tracks.length} songs.`);
                }
              }}
              disabled={busy}
            >
              Read folders again
            </button>
          )}
        </div>}
      </div>

      <div className="tabs" role="tablist" aria-label="Where the music comes from">
        <button role="tab" aria-selected={source === "files"} className={`tab ${source === "files" ? "active" : ""}`} onClick={() => setSource("files")}>
          On this PC
        </button>
        <button role="tab" aria-selected={source === "spotify"} className={`tab ${source === "spotify" ? "active" : ""}`} onClick={() => setSource("spotify")}>
          Spotify
        </button>
      </div>

      {source === "spotify" ? (
        <SpotifyPanel notify={notify} />
      ) : st.folders.length === 0 ? (
        <section className="card music-empty">
          <span className="music-empty-icon" aria-hidden>
            ♫
          </span>
          <h2>Add the folder your music is in</h2>
          <p className="muted">
            Kakusei finds the songs in it and in the folders inside it: MP3, M4A, AAC, FLAC, WAV, OGG and Opus. Then make playlists,
            and play them while you use Kakusei or play a game in Kakusei's window (right-click the game for Music).
          </p>
          <button className="btn primary" onClick={addFolder} disabled={busy}>
            Add a music folder…
          </button>
        </section>
      ) : (
        <div className="music-layout">
          <aside className="card music-side">
            <button className={`music-nav ${view.kind === "all" ? "active" : ""}`} onClick={() => setView({ kind: "all" })} aria-current={view.kind === "all" ? "page" : undefined}>
              <span>All songs</span>
              <span className="count">{st.tracks.length}</span>
            </button>
            <div className="music-side-head">
              <span>Playlists</span>
              <button className="linkish" onClick={() => setDialog({ kind: "new", tracks: [] })}>
                New
              </button>
            </div>
            {st.playlists.length === 0 && <p className="sub">None yet. Make one, or add songs to a new one with +.</p>}
            {st.playlists.map((p) => (
              <button
                key={p.id}
                className={`music-nav ${view.kind === "playlist" && view.id === p.id ? "active" : ""}`}
                onClick={() => setView({ kind: "playlist", id: p.id })}
                aria-current={view.kind === "playlist" && view.id === p.id ? "page" : undefined}
              >
                <span>{p.name}</span>
                <span className="count">{p.tracks.length}</span>
              </button>
            ))}
            <button className="linkish music-import" onClick={importPlaylist} disabled={busy}>
              Import a playlist (.m3u8)…
            </button>
            <div className="music-side-head">
              <span>Folders</span>
            </div>
            {st.folders.map((f) => (
              <div key={f.path} className="music-folder" title={f.path}>
                <span className="grow">
                  {f.name}
                  <span className="sub">{f.missing ? "Not there right now" : `${f.tracks} songs`}</span>
                </span>
                <button className="icon-btn small" aria-label={`Stop using ${f.name}`} title="Remove" onClick={() => setDialog({ kind: "folder", path: f.path, name: f.name })}>
                  ×
                </button>
              </div>
            ))}
            {st.scanned > 0 && <p className="sub music-scanned">Read {ago(st.scanned)}</p>}
          </aside>

          <section className="card music-main">
            <div className="music-head">
              <div className="grow">
                <h2>{title}</h2>
                <p className="sub">
                  {list.length} {list.length === 1 ? "song" : "songs"} · {clock(total)}
                  {away > 0 && ` · ${away} from a folder that isn't in your music now`}
                </p>
              </div>
              <button className="btn primary small" disabled={!list.length} onClick={() => player.play(list, 0, title, false)}>
                ▶ Play
              </button>
              <button className="btn small" disabled={!list.length} onClick={() => player.play(list, -1, title, true)}>
                Shuffle
              </button>
              {playlist && (
                <>
                  <button className="btn small ghost" onClick={() => setDialog({ kind: "rename", p: playlist })}>
                    Rename
                  </button>
                  <button className="btn small ghost" onClick={() => exportPlaylist(playlist)} disabled={busy}>
                    Save as .m3u8…
                  </button>
                  <button className="btn small ghost danger" onClick={() => setDialog({ kind: "delete", p: playlist })}>
                    Delete
                  </button>
                </>
              )}
            </div>
            <input className="search music-search" placeholder="Search songs, artists, albums" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search music" />
            {list.length === 0 ? (
              <p className="muted music-none">
                {search ? "Nothing matches." : playlist ? "This playlist is empty. Go to All songs and press + on a song to add it." : "No songs found in your music folders."}
              </p>
            ) : (
              <ol className="track-list">
                {list.map((t, i) => {
                  const current = player.track?.id === t.id;
                  return (
                    <li key={`${t.id}-${i}`} className={`track ${current ? "current" : ""}`} onDoubleClick={() => player.play(list, i, title, false)}>
                      <button className="track-play" onClick={() => (current ? player.toggle() : player.play(list, i, title, false))} aria-label={current && player.playing ? `Pause ${t.title}` : `Play ${t.title}`}>
                        <span className="track-n">{current && player.playing ? <span className="eq" aria-hidden><i /><i /><i /></span> : i + 1}</span>
                        <span className="track-icon" aria-hidden>{current && player.playing ? "❚❚" : "▶"}</span>
                      </button>
                      <span className="track-main">
                        <strong>{t.title}</strong>
                        <span>{t.artist || "Unknown artist"}</span>
                      </span>
                      <span className="track-album">{t.album}</span>
                      <span className="track-time">{t.secs ? clock(t.secs) : ""}</span>
                      <span className="track-actions">
                        {playlist && (
                          <>
                            <button className="icon-btn small" aria-label={`Move ${t.title} up`} disabled={i === 0 || !!search} onClick={() => setOrder(playlist, swap(playlist.tracks, t.id, -1))}>
                              ↑
                            </button>
                            <button className="icon-btn small" aria-label={`Move ${t.title} down`} disabled={i === list.length - 1 || !!search} onClick={() => setOrder(playlist, swap(playlist.tracks, t.id, 1))}>
                              ↓
                            </button>
                            <button className="icon-btn small" aria-label={`Take ${t.title} out of ${playlist.name}`} onClick={() => setOrder(playlist, playlist.tracks.filter((x) => x !== t.id))}>
                              −
                            </button>
                          </>
                        )}
                        <select className="add-to" value="" aria-label={`Add ${t.title} to a playlist`} onChange={(e) => addTo(e.target.value, [t.id])}>
                          <option value="">+</option>
                          {st.playlists
                            .filter((p) => p.id !== playlist?.id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                Add to {p.name}
                              </option>
                            ))}
                          <option value="new">Add to a new playlist…</option>
                        </select>
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      )}

      {dialog?.kind === "new" && (
        <NameDialog
          title="New playlist"
          initial=""
          action="Make it"
          busy={busy}
          onClose={() => setDialog(null)}
          onDone={async (name) => {
            const r = await run(() => musicPlaylistCreate(name, dialog.tracks));
            if (r) {
              setSt(r.status);
              setDialog(null);
              setView({ kind: "playlist", id: r.id });
              notify(dialog.tracks.length ? `Made "${name.trim()}" with ${dialog.tracks.length === 1 ? "that song" : `${dialog.tracks.length} songs`}.` : `Made "${name.trim()}".`);
            }
          }}
        />
      )}
      {dialog?.kind === "rename" && (
        <NameDialog
          title="Rename the playlist"
          initial={dialog.p.name}
          action="Rename"
          busy={busy}
          onClose={() => setDialog(null)}
          onDone={async (name) => {
            const s = await run(() => musicPlaylistRename(dialog.p.id, name));
            if (s) {
              setSt(s);
              setDialog(null);
            }
          }}
        />
      )}
      {dialog?.kind === "delete" && (
        <Modal
          title={`Delete "${dialog.p.name}"?`}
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
                  const s = await run(() => musicPlaylistDelete(dialog.p.id));
                  if (s) {
                    setSt(s);
                    notify(`Deleted the playlist "${dialog.p.name}". Its songs are still in your music.`);
                    setDialog(null);
                  }
                }}
              >
                Delete playlist
              </button>
            </>
          }
        >
          <p>The playlist goes; its {dialog.p.tracks.length} songs stay in your music and on your PC. To keep a copy, save it as .m3u8 first.</p>
        </Modal>
      )}
      {dialog?.kind === "folder" && (
        <Modal
          title={`Stop using ${dialog.name}?`}
          busy={busy}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={busy}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={busy}
                onClick={async () => {
                  const s = await run(() => musicRemoveFolder(dialog.path));
                  if (s) {
                    setSt(s);
                    notify(`${dialog.name} isn't in your music now. Its songs are still on your PC.`);
                    setDialog(null);
                  }
                }}
              >
                Stop using it
              </button>
            </>
          }
        >
          <p>Its songs leave Kakusei's music; nothing on your PC is deleted. Playlists keep them, and they're back if you add the folder again.</p>
        </Modal>
      )}
    </div>
  );
}

/** `ids` with `id` moved one place up (-1) or down (1). */
function swap(ids: string[], id: string, by: -1 | 1): string[] {
  const out = [...ids];
  const i = out.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

function NameDialog(props: { title: string; initial: string; action: string; busy: boolean; onClose: () => void; onDone: (name: string) => void }) {
  const [name, setName] = useState(props.initial);
  const ok = name.trim().length > 0;
  return (
    <Modal
      title={props.title}
      busy={props.busy}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={props.busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => props.onDone(name)} disabled={props.busy || !ok}>
            {props.action}
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Name</span>
        <input
          data-autofocus
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && ok && !props.busy) props.onDone(name);
          }}
        />
      </label>
    </Modal>
  );
}
