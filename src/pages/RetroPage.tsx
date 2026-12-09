import { useEffect, useState } from "react";
import { isDesktop, openShortcut, retroAddEmulator, retroForgetLibrary, retroOpenGbStudio, retroPickLibrary, retroPlay, retroStatus } from "../api";
import type { EmulatorId, RetroStatus, ShortcutId } from "../types";
import { bytes, errMsg } from "../format";

/** ROMs are often a few KB: "40 KB", "16 MB", "1.4 GB". */
const size = (b: number) => (b < 1024 ** 2 ? `${Math.max(1, Math.round(b / 1024))} KB` : bytes(b));

const DOWNLOAD: Record<EmulatorId, ShortcutId> = {
  retroArch: "retroArchDownload",
  mgba: "mgbaDownload",
  melonDs: "melonDsDownload",
  duckStation: "duckStationDownload",
  pcsx2: "pcsx2Download",
  ppsspp: "ppssppDownload",
  dolphin: "dolphinDownload",
};

/**
 * Retro games: play your own game files (copied from games you own, or
 * homebrew) in emulators you install, and make your own Game Boy games with
 * GB Studio. Kakusei never downloads games, BIOS files or emulators.
 */
export function RetroPage({ notify }: { notify: (m: string) => void }) {
  const [s, setS] = useState<RetroStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setS(await retroStatus());
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function run<T>(f: () => Promise<T>, done?: (v: T) => void) {
    setBusy(true);
    try {
      done?.(await f());
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const pickFolder = () => run(retroPickLibrary, (v) => v && setS(v));
  const forget = () => run(retroForgetLibrary, setS);
  const addEmulator = () =>
    run(retroAddEmulator, (v) => {
      if (v) {
        setS(v.status);
        notify(v.message);
      } else if (!isDesktop) {
        notify(
          "In the browser preview there's no file picker. The desktop app opens Windows' own and accepts RetroArch, mGBA, melonDS, DuckStation, PCSX2, PPSSPP or Dolphin.",
        );
      }
    });
  const play = (id: string) =>
    run(
      () => retroPlay(id),
      (what) => notify(isDesktop ? `Starting ${what}…` : `In the browser preview nothing starts. The desktop app starts ${what}.`),
    );
  const shortcut = (id: ShortcutId) => run(() => openShortcut(id));

  return (
    <div className="page retro-page">
      <div className="page-head">
        <div>
          <h1>Retro games</h1>
          <p className="muted">
            Play your own game files in emulators you install, and make your own Game Boy games. Kakusei never downloads games,
            BIOS files or emulators: play games copied from cartridges and discs you own, or homebrew that its makers share.
          </p>
        </div>
        <div className="head-actions">
          <button className="btn primary" onClick={load} disabled={loading}>
            {loading ? "Checking…" : "Check again"}
          </button>
        </div>
      </div>

      {error && <div className="card notice error">{error}</div>}
      {s === null && !error && <p className="muted">Looking for your games and emulators…</p>}

      {s && (
        <section className="card panel" aria-labelledby="retro-games-title">
          <h4 id="retro-games-title">Your games</h4>
          <p className="ps-verdict">{s.title}</p>
          <p className="muted small-text">{s.detail}</p>
          {s.library ? (
            <div className="retro-folder">
              <span className="muted">Games folder</span>
              <code>{s.library.path}</code>
              <button className="btn small" onClick={pickFolder} disabled={busy}>
                Change folder
              </button>
              <button className="btn small ghost" onClick={forget} disabled={busy}>
                Forget it
              </button>
            </div>
          ) : (
            <div className="row-actions">
              <button className="btn primary" onClick={pickFolder} disabled={busy}>
                Choose games folder
              </button>
            </div>
          )}

          {s.systems.map((sys) => (
            <div className="retro-system" key={sys.system} aria-label={sys.name}>
              <div className="retro-system-head">
                <h5>
                  {sys.name} <span className="muted">· {sys.games.length} game{sys.games.length === 1 ? "" : "s"}</span>
                </h5>
                {sys.playsWith ? (
                  <span className="tag on">Plays with {sys.playsWith}</span>
                ) : sys.get ? (
                  <button className="btn small" onClick={() => shortcut(DOWNLOAD[sys.get!.id])} disabled={busy}>
                    Get {sys.get.name}
                  </button>
                ) : (
                  <span className="tag off">No emulator yet</span>
                )}
              </div>
              {sys.notes.map((n) => (
                <p className="retro-note" key={n}>
                  {n}
                </p>
              ))}
              <ul className="retro-games">
                {sys.games.map((g) => (
                  <li key={g.id}>
                    <div>
                      <strong>{g.title}</strong>
                      <span className="sub">{size(g.sizeBytes)}</span>
                      {g.note && <span className="retro-note">{g.note}</span>}
                    </div>
                    <button
                      className={`btn small ${g.playsWith ? "primary" : ""}`}
                      onClick={() => play(g.id)}
                      disabled={busy || !g.playsWith}
                      aria-label={`Play ${g.title}`}
                      title={g.playsWith ? `Play in ${g.playsWith}` : "No emulator on this PC plays it yet"}
                    >
                      Play
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {s.library && s.library.unknown.length > 0 && (
            <p className="muted small-text">
              Kakusei couldn't tell which system {s.library.unknown.length === 1 ? "this is" : "these are"} for:{" "}
              {s.library.unknown.join(", ")}. Put {s.library.unknown.length === 1 ? "it" : "them"} in a folder named after the
              system (for example "PS2" or "GBA").
            </p>
          )}
          {s.library?.truncated && (
            <p className="muted small-text">There are a lot of files here: Kakusei stopped after the first 20,000.</p>
          )}
        </section>
      )}

      {s && (
        <section className="card panel" aria-labelledby="retro-emus-title">
          <h4 id="retro-emus-title">Emulators</h4>
          <p className="muted small-text">
            Free emulators from their official sites. Kakusei finds the ones installed on this PC, or in your Desktop, Downloads,
            Documents or games folder.
          </p>
          <ul className="check-list">
            {s.emulators.map((e) => (
              <li key={e.id} aria-label={e.name}>
                <span className={`pill sev-${e.found ? "good" : "info"}`}>{e.found ? "Found" : "Not found"}</span>
                <div>
                  <strong>
                    {e.name}
                    {e.version && <span className="ver">{e.version}</span>}
                  </strong>
                  <span className="sub">
                    {e.systems.length ? e.systems.join(", ") : "No systems yet"}
                    {e.note ? `. ${e.note}` : ""}
                  </span>
                </div>
                {!e.found && (
                  <button className="btn small ghost retro-get" onClick={() => shortcut(DOWNLOAD[e.id])} disabled={busy}>
                    Get {e.name}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="row-actions">
            <button className="btn" onClick={addEmulator} disabled={busy}>
              Add an emulator…
            </button>
            <span className="muted small-text">Have one Kakusei didn't find, like a copy you unzipped somewhere else? Pick its program.</span>
          </div>
        </section>
      )}

      {s && (
        <section className="card panel" aria-labelledby="retro-make-title">
          <h4 id="retro-make-title">Make your own games</h4>
          <p>
            <strong>GB Studio</strong> is a free app for making real Game Boy games without writing code: draw scenes, add
            characters and dialogue, and export a ROM that plays in any Game Boy emulator, or on a Game Boy with a flash cart.
          </p>
          <div className="row-actions">
            {s.gbStudio.installed ? (
              <button className="btn primary" onClick={() => run(retroOpenGbStudio)} disabled={busy}>
                Open GB Studio{s.gbStudio.version ? ` ${s.gbStudio.version}` : ""}
              </button>
            ) : (
              <button className="btn primary" onClick={() => shortcut("gbStudio")} disabled={busy}>
                Get GB Studio
              </button>
            )}
          </div>
          <ol className="steps">
            <li>Start a new project from one of GB Studio's sample games, and change it bit by bit.</li>
            <li>
              Press <strong>Play</strong> in GB Studio to try it as you go.
            </li>
            <li>
              Export it as a ROM (a <code>.gb</code> file), put it in your games folder, and it shows up above to play in mGBA.
            </li>
          </ol>
          <h5>Play homebrew others share</h5>
          <p className="muted small-text">New games for old consoles, shared by the people who made them.</p>
          <div className="row-actions">
            <button className="btn ghost" onClick={() => shortcut("homebrewHub")} disabled={busy}>
              Homebrew Hub
            </button>
            <button className="btn ghost" onClick={() => shortcut("itchGbStudio")} disabled={busy}>
              Free GB Studio games on itch.io
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
