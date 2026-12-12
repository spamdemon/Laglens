import { useEffect, useState } from "react";
import {
  isDesktop,
  openShortcut,
  retroAddCore,
  retroAddEmulator,
  retroBackUpAll,
  retroForgetLibrary,
  retroOpenGbStudio,
  retroPickLibrary,
  retroPlay,
  retroPlayWindow,
  retroStatus,
} from "../api";
import type { EmulatorId, RetroGame, RetroStatus, RetroSystemView, ShortcutId } from "../types";
import { ago, bytes, errMsg } from "../format";
import { Modal } from "../components/Modal";
import { TrademarkNote } from "../components/TrademarkNote";
import { AdminUnlock, CheatsDialog, CreaturesDialog, ModsDialog, PokemonDialog } from "../components/RetroDialogs";
import { BuiltinDialog, SaveBackupsDialog } from "../components/SaveBackups";
import { useAdmin } from "../admin";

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

/** What needs the admin password. */
type Locked = "cheats" | "mods" | "creatures";
const LOCKED_NAME: Record<Locked, string> = { cheats: "Cheats", mods: "Mods", creatures: "Creatures" };
/** The games the creature maker works with. */
const CREATURE_GAMES = ["emerald", "fireRed", "leafGreen"];

type Dialog =
  | { kind: "unlock"; then: Locked; game: RetroGame; system: RetroSystemView }
  | { kind: Locked; game: RetroGame; system: RetroSystemView }
  | { kind: "pokemon"; game: RetroGame }
  | { kind: "saves"; game: RetroGame }
  | { kind: "builtin"; on: boolean };

/** Kakusei's window: keyboard keys, as [what, key]. */
const KEYS: [string, string][] = [
  ["D-pad", "Arrow keys"],
  ["A / B", "X / Z"],
  ["X / Y (SNES)", "S / A"],
  ["L / R", "Q / W"],
  ["Start / Select", "Enter / Backspace"],
  ["Fast forward (hold)", "Space"],
  ["Pause", "P"],
  ["Quick save / load", "F5 / F8"],
  ["Load the quick save before that", "F7"],
  ["Full screen", "F11 (Esc leaves it)"],
  ["Mute / volume", "M / − and +"],
];

/**
 * Retro games: play your own game files (copied from games you own, or
 * homebrew) in emulators you install, and make your own Game Boy games with
 * GB Studio. Kakusei never downloads games, BIOS files or emulators.
 */
export function RetroPage(props: {
  notify: (m: string) => void;
  /** The page is on screen. */
  active: boolean;
  /** A change was logged (a save edit): the Changes page should reload. */
  onLogged: () => void;
  onOpenFamily: () => void;
}) {
  const { notify, active } = props;
  const [s, setS] = useState<RetroStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The admin password while it's unlocked (one unlock for the whole app). */
  const admin = useAdmin();
  const password = admin.password;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [find, setFind] = useState("");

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

  // Coming back reloads (Family controls may have set the password meanwhile);
  // leaving closes what was open.
  useEffect(() => {
    if (active) load();
    else setDialog(null);
  }, [active]);

  // Locking (from the sidebar, or after a while without activity) closes
  // what the password opened.
  useEffect(() => {
    if (!password) setDialog((d) => (d && (d.kind === "cheats" || d.kind === "mods" || d.kind === "creatures") ? null : d));
  }, [password]);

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
  const addCore = () =>
    run(retroAddCore, (v) => {
      if (v) {
        setS(v.status);
        notify(v.message);
      } else if (!isDesktop) {
        notify(
          "In the browser preview there's no file picker. The desktop app opens Windows' own for a libretro core file (like mgba_libretro.dll).",
        );
      }
    });
  const started = (what: string) =>
    notify(isDesktop ? `Starting ${what}…` : `In the browser preview nothing starts. The desktop app starts ${what}.`);
  // Play notes when a game started, for "Recently played"; show it here too
  // without looking through the games folder again.
  const markPlayed = (id: string) =>
    setS((cur) =>
      cur && {
        ...cur,
        systems: cur.systems.map((sys) => ({ ...sys, games: sys.games.map((g) => (g.id === id ? { ...g, lastPlayed: Math.floor(Date.now() / 1000) } : g)) })),
      },
    );
  const play = (id: string) => run(() => retroPlay(id), (what) => (started(what), markPlayed(id)));
  const playWindow = (id: string) => run(() => retroPlayWindow(id), (what) => (started(what), markPlayed(id)));
  const playBest = (g: RetroGame) => (g.window ? playWindow(g.id) : play(g.id));
  const locked = (then: Locked, game: RetroGame, system: RetroSystemView) =>
    setDialog(password ? { kind: then, game, system } : { kind: "unlock", then, game, system });
  const shortcut = (id: ShortcutId) => run(() => openShortcut(id));
  const backUpAll = () => run(retroBackUpAll, (m) => {
    notify(m);
    load();
  });

  const query = find.trim().toLowerCase();
  const shown = (s?.systems ?? [])
    .map((sys) => ({
      ...sys,
      total: sys.games.length,
      games: query ? sys.games.filter((g) => g.title.toLowerCase().includes(query) || g.id.toLowerCase().includes(query)) : sys.games,
    }))
    .filter((sys) => sys.games.length > 0 || !query);
  const gameCount = (s?.systems ?? []).reduce((n, sys) => n + sys.games.length, 0);
  const recent = (s?.systems ?? [])
    .flatMap((sys) => sys.games.map((g) => ({ g, sys })))
    .filter(({ g }) => g.lastPlayed)
    .sort((a, b) => b.g.lastPlayed! - a.g.lastPlayed!)
    .slice(0, 4);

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
              <button className="btn small ghost" onClick={backUpAll} disabled={busy}>
                Back up all saves
              </button>
            </div>
          ) : (
            <div className="row-actions">
              <button className="btn primary" onClick={pickFolder} disabled={busy}>
                Choose games folder
              </button>
            </div>
          )}

          {recent.length > 0 && (
            <div className="retro-recent" aria-label="Recently played">
              <h5>Recently played</h5>
              <ul>
                {recent.map(({ g, sys }) => (
                  <li key={g.id}>
                    <div>
                      <strong title={g.title}>{g.title}</strong>
                      <span className="sub">
                        {ago(g.lastPlayed!)} · {sys.name}
                      </span>
                    </div>
                    <button
                      className="btn small primary"
                      onClick={() => playBest(g)}
                      disabled={busy || (!g.window && !g.playsWith)}
                      aria-label={`Play ${g.title} again`}
                      title={g.window ? "Play in Kakusei's window" : g.playsWith ? `Play in ${g.playsWith}` : "No emulator on this PC plays it yet"}
                    >
                      Play
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {gameCount > 5 && (
            <div className="retro-find">
              <input
                type="search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder={`Find a game (${gameCount} here)`}
                aria-label="Find a game"
              />
              {query && shown.length === 0 && <span className="muted small-text">No game here has "{find.trim()}" in its name.</span>}
            </div>
          )}

          {shown.map((sys) => (
            <div className="retro-system" key={sys.system} aria-label={sys.name}>
              <div className="retro-system-head">
                <h5>
                  {sys.name}{" "}
                  <span className="muted">
                    · {query ? `${sys.games.length} of ${sys.total}` : sys.games.length} game{sys.total === 1 ? "" : "s"}
                  </span>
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
              {sys.windowPlays && !sys.windowCore && (
                <p className="retro-note">
                  Kakusei's window can play these too, with cheats and mods, once it has a {sys.name} core: get one in RetroArch, or add a core
                  file below.
                </p>
              )}
              <ul className="retro-games">
                {sys.games.map((g) => (
                  <li key={g.id}>
                    <div>
                      <strong>{g.title}</strong>
                      <span className="sub">
                        {size(g.sizeBytes)}
                        {g.cheatsOn > 0 && ` · ${g.cheatsOn} cheat${g.cheatsOn === 1 ? "" : "s"} on`}
                        {g.patchesOn > 0 && ` · ${g.patchesOn} patch${g.patchesOn === 1 ? "" : "es"} on`}
                        {g.creaturesOn > 0 && ` · ${g.creaturesOn} creature${g.creaturesOn === 1 ? "" : "s"} on`}
                        {g.backups > 0 && ` · ${g.backups} save backup${g.backups === 1 ? "" : "s"}`}
                      </span>
                      {g.note && <span className="retro-note">{g.note}</span>}
                    </div>
                    <div className="retro-game-actions">
                      {g.pokemon && (
                        <button className="btn small" onClick={() => setDialog({ kind: "pokemon", game: g })} disabled={busy} aria-label={`Pokémon party in ${g.title}`}>
                          Party
                        </button>
                      )}
                      {sys.windowPlays && (sys.windowCore || g.cheatsOn > 0) && (
                        <button className="btn small ghost" onClick={() => locked("cheats", g, sys)} disabled={busy} aria-label={`Cheats for ${g.title}`}>
                          Cheats{g.cheatsOn > 0 ? ` (${g.cheatsOn})` : ""}
                        </button>
                      )}
                      {sys.windowPlays && (sys.windowCore || g.patchesOn > 0) && (
                        <button className="btn small ghost" onClick={() => locked("mods", g, sys)} disabled={busy} aria-label={`Mods for ${g.title}`}>
                          Mods{g.patchesOn > 0 ? ` (${g.patchesOn})` : ""}
                        </button>
                      )}
                      {g.pokemon && CREATURE_GAMES.includes(g.pokemon) && (sys.windowCore || g.creaturesOn > 0) && (
                        <button className="btn small ghost" onClick={() => locked("creatures", g, sys)} disabled={busy} aria-label={`Creatures for ${g.title}`}>
                          Creatures{g.creaturesOn > 0 ? ` (${g.creaturesOn})` : ""}
                        </button>
                      )}
                      {(g.window || g.playsWith || g.backups > 0) && (
                        <button className="btn small ghost" onClick={() => setDialog({ kind: "saves", game: g })} disabled={busy} aria-label={`Save backups for ${g.title}`}>
                          Saves
                        </button>
                      )}
                      {g.window && g.playsWith && !s.windowOnly && (
                        <button
                          className="btn small ghost"
                          onClick={() => play(g.id)}
                          disabled={busy}
                          aria-label={`Play ${g.title} in ${g.playsWith}`}
                          title={`Play in ${g.playsWith} (cheats, mods and creatures don't work there)`}
                        >
                          In {g.playsWith}
                        </button>
                      )}
                      <button
                        className={`btn small ${g.window || g.playsWith ? "primary" : ""}`}
                        onClick={() => (g.window ? playWindow(g.id) : play(g.id))}
                        disabled={busy || (!g.window && !g.playsWith)}
                        aria-label={`Play ${g.title}`}
                        title={g.window ? "Play in Kakusei's window" : g.playsWith ? `Play in ${g.playsWith}` : "No emulator on this PC plays it yet"}
                      >
                        Play
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {!query && s.library && s.library.unknown.length > 0 && (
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
        <section className="card panel" aria-labelledby="retro-window-title">
          <h4 id="retro-window-title">Kakusei's window</h4>
          <p className="muted small-text">
            Kakusei plays Game Boy, Game Boy Color, Game Boy Advance, NES, SNES and Sega games in its own window, with cheats and mods, using
            its built-in emulator once an admin turns it on, or the libretro cores RetroArch already downloaded (Kakusei doesn't download
            any). It saves where mGBA does, next to the game, so your save works in both, and keeps backups of every save. Xbox and
            PlayStation (PS4, PS5) controllers work too, and the window remembers its place, size, full screen and volume.
          </p>
          <div className="builtin-row" aria-label="Built-in emulator">
            <div>
              <strong>Built-in emulator</strong>{" "}
              {s.builtin.available ? (
                <span className={`tag ${s.builtin.on ? "on" : "off"}`}>{s.builtin.on ? "On" : "Off"}</span>
              ) : (
                <span className="tag off">Not in this copy</span>
              )}
              <span className="sub">
                {!s.builtin.available
                  ? "This copy of Kakusei was built without it. Kakusei's releases have it."
                  : s.builtin.on
                    ? `mGBA ${s.builtin.version} plays ${s.builtin.systems.join(", ")} games here${s.builtin.onSince ? `. An admin turned it on ${ago(s.builtin.onSince)}` : ""}.`
                    : `mGBA ${s.builtin.version}, for ${s.builtin.systems.join(", ")} games. It's off until an admin turns it on.`}
              </span>
            </div>
            {s.builtin.available && (
              <button className="btn small" onClick={() => setDialog({ kind: "builtin", on: !s.builtin.on })} disabled={busy}>
                {s.builtin.on ? "Turn off…" : "Turn on…"}
              </button>
            )}
          </div>
          <table className="retro-keys">
            <tbody>
              {KEYS.map(([what, key]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  <td>{key}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row-actions">
            <button className="btn" onClick={addCore} disabled={busy}>
              Add a core file…
            </button>
            <span className="muted small-text">Have a core somewhere RetroArch isn't? Pick its file (like mgba_libretro.dll).</span>
          </div>
          <h5>Cheats, mods, creatures and saves</h5>
          <p className="muted small-text">
            The built-in emulator, cheats, mods (patch files you add to a game), creatures (your own, in Pokémon Emerald, FireRed and
            LeafGreen) and changes to saves are locked with Kakusei's admin password, the one Family controls use. Save backups aren't:
            anyone can put one back, and Changes can undo it.{" "}
            {password ? (
              <>
                Unlocked now.{" "}
                <button className="linkish" onClick={admin.lock}>
                  Lock
                </button>
              </>
            ) : s.adminPassword ? (
              "You'll be asked for it."
            ) : (
              <>
                There isn't one yet.{" "}
                <button className="linkish" onClick={props.onOpenFamily}>
                  Turn on Family controls
                </button>{" "}
                to set one.
              </>
            )}
          </p>
          {s.windowOnly && (
            <p className="muted small-text">
              Family controls keep these games in Kakusei's window: Play doesn't open them in other emulators, so only the cheats
              and mods you add are used.
            </p>
          )}
        </section>
      )}

      {dialog?.kind === "unlock" && (
        <Modal
          title={`${LOCKED_NAME[dialog.then]} for ${dialog.game.title}`}
          onClose={() => setDialog(null)}
          footer={
            <button className="btn ghost" onClick={() => setDialog(null)}>
              Cancel
            </button>
          }
        >
          <AdminUnlock
            hasPassword={s?.adminPassword ?? false}
            what={LOCKED_NAME[dialog.then]}
            onOpenFamily={() => {
              setDialog(null);
              props.onOpenFamily();
            }}
            onUnlock={(pw) => {
              admin.unlock(pw);
              setDialog({ kind: dialog.then, game: dialog.game, system: dialog.system });
            }}
          />
        </Modal>
      )}
      {dialog?.kind === "cheats" && password && (
        <CheatsDialog
          game={dialog.game}
          system={dialog.system}
          password={password}
          notify={notify}
          onClose={() => setDialog(null)}
          onSaved={load}
        />
      )}
      {dialog?.kind === "mods" && password && (
        <ModsDialog game={dialog.game} password={password} notify={notify} onClose={() => setDialog(null)} onChanged={load} />
      )}
      {dialog?.kind === "creatures" && password && (
        <CreaturesDialog game={dialog.game} password={password} notify={notify} onClose={() => setDialog(null)} onChanged={load} />
      )}
      {dialog?.kind === "saves" && (
        <SaveBackupsDialog
          game={dialog.game}
          notify={notify}
          onClose={() => setDialog(null)}
          onChanged={() => {
            load();
            props.onLogged();
          }}
        />
      )}
      {dialog?.kind === "builtin" && s && (
        <BuiltinDialog
          builtin={s.builtin}
          turnOn={dialog.on}
          password={password}
          hasPassword={s.adminPassword}
          onUnlock={admin.unlock}
          onOpenFamily={() => {
            setDialog(null);
            props.onOpenFamily();
          }}
          onDone={(v) => {
            setS(v);
            props.onLogged();
          }}
          notify={notify}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "pokemon" && (
        <PokemonDialog
          game={dialog.game}
          password={password}
          hasPassword={s?.adminPassword ?? false}
          onUnlock={admin.unlock}
          onOpenFamily={() => {
            setDialog(null);
            props.onOpenFamily();
          }}
          notify={notify}
          onClose={() => setDialog(null)}
          onChanged={props.onLogged}
        />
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
      <TrademarkNote>
        Nintendo, Game Boy, NES, SNES, Nintendo 64, DS, GameCube and Wii are trademarks of Nintendo; Pokémon of Nintendo, Creatures Inc. and GAME FREAK inc.; PlayStation of Sony Interactive Entertainment; Mega Drive, Master System and Game Gear of Sega. Emulators belong to their developers.
      </TrademarkNote>
    </div>
  );
}
