import { useEffect, useState } from "react";
import { gameSettings, gameSettingsApply, openShortcut } from "../api";
import type { GameId, GameStatus, SettingSource, ShortcutId } from "../types";
import { errMsg } from "../format";
import { TrademarkNote } from "../components/TrademarkNote";

const SOURCE: Record<SettingSource, ShortcutId> = {
  epicGuide: "epicFortniteGuide",
  proSettings: "proSettingsFortnite",
  robloxFramerate: "robloxFramerate",
};

/** The ticked settings of each game; by default every one that can change. */
type Picked = Partial<Record<GameId, Set<string>>>;

function defaults(list: GameStatus[]): Picked {
  return Object.fromEntries(list.map((g) => [g.game, new Set(g.items.filter((i) => i.canApply).map((i) => i.id))]));
}

/**
 * Game settings: Fortnite's and Roblox's own settings next to what a named
 * source recommends for competitive play. Kakusei changes the game's
 * settings file only while the game is closed, and logs each change with the
 * old values so Undo in Changes puts them back.
 */
export function GameSettingsPage(props: { notify: (m: string) => void; onChanged: () => void; refreshKey: number }) {
  const { notify, onChanged, refreshKey } = props;
  const [list, setList] = useState<GameStatus[] | null>(null);
  const [picked, setPicked] = useState<Picked>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<GameId | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const l = await gameSettings();
      setList(l);
      setPicked(defaults(l));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  // Again after anything in Changes (an undo puts old values back).
  useEffect(() => {
    load();
  }, [refreshKey]);

  function toggle(game: GameId, id: string) {
    setPicked((p) => {
      const s = new Set(p[game]);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return { ...p, [game]: s };
    });
  }

  async function apply(g: GameStatus) {
    const ids = g.items.filter((i) => i.canApply && picked[g.game]?.has(i.id)).map((i) => i.id);
    if (!ids.length) return;
    setBusy(g.game);
    try {
      const rec = await gameSettingsApply(g.game, ids);
      notify(`${rec.title}. Undo it in Changes.`);
      onChanged(); // reloads this page too (refreshKey)
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function source(id: SettingSource) {
    try {
      await openShortcut(SOURCE[id]);
    } catch (e) {
      notify(errMsg(e));
    }
  }

  return (
    <div className="page games-page">
      <div className="page-head">
        <div>
          <h1>Game settings</h1>
          <p className="muted">
            Pro-style settings for Fortnite and Roblox, each from a named source. Kakusei changes a game's own settings file
            only while the game is closed, and only settings the game already saved. Every change is logged in Changes, where
            Undo puts the old values back.
          </p>
        </div>
        <div className="head-actions">
          <button className="btn primary" onClick={load} disabled={loading}>
            {loading ? "Checking…" : "Check again"}
          </button>
        </div>
      </div>

      {error && <div className="card notice error">{error}</div>}
      {list === null && !error && <p className="muted">Reading the games' settings…</p>}

      {list?.map((g) => {
        const sel = picked[g.game] ?? new Set<string>();
        const count = g.items.filter((i) => i.canApply && sel.has(i.id)).length;
        const any = g.items.some((i) => i.canApply);
        return (
          <section className="card panel" key={g.game} aria-labelledby={`game-${g.game}`}>
            <h4 id={`game-${g.game}`}>{g.name}</h4>
            <p className="ps-verdict">{g.title}</p>
            <p className="muted small-text">{g.detail}</p>
            {g.items.length > 0 && (
              <table className="game-table">
                <thead>
                  <tr>
                    <th aria-label="Change" />
                    <th scope="col">Setting</th>
                    <th scope="col">Now</th>
                    <th scope="col">Pro-style</th>
                    <th scope="col">Why</th>
                  </tr>
                </thead>
                <tbody>
                  {g.items.map((i) => {
                    const matches = !i.canApply && i.current !== null && !g.running && !g.readOnly;
                    return (
                      <tr key={i.id} className={matches ? "matches" : ""}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`${g.name}: ${i.label}`}
                            checked={i.canApply && sel.has(i.id)}
                            disabled={!i.canApply || busy !== null}
                            onChange={() => toggle(g.game, i.id)}
                          />
                        </td>
                        <th scope="row">{i.label}</th>
                        <td>{i.current ?? <span className="muted">Not saved yet</span>}</td>
                        <td>
                          {i.pro}
                          {matches && <span className="pill sev-good">Done</span>}
                        </td>
                        <td className="why">
                          {i.reason}{" "}
                          <button className="link" onClick={() => source(i.source.id)}>
                            {i.source.label}
                          </button>
                          {i.note && <span className="sub">{i.note}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {any && (
              <div className="row-actions">
                <button className="btn primary" onClick={() => apply(g)} disabled={count === 0 || busy !== null}>
                  {busy === g.game ? "Changing…" : `Change ${count} setting${count === 1 ? "" : "s"}`}
                </button>
              </div>
            )}
            {g.manual.length > 0 && (
              <>
                <h5>In the game</h5>
                <p className="muted small-text">
                  These aren't safe to change in the file (the game resets or rebuilds them), so set them yourself:
                </p>
                <ul className="check-list">
                  {g.manual.map((m) => (
                    <li key={m.label}>
                      <span className="pill sev-info">{m.value}</span>
                      <div>
                        <strong>{m.label}</strong>
                        <span className="sub">
                          {m.how}{" "}
                          <button className="link" onClick={() => source(m.source.id)}>
                            {m.source.label}
                          </button>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {g.game === "roblox" && g.found && (
              <p className="muted small-text">
                Roblox has no pro-player standard, so Kakusei only matches its own Maximum Frame Rate setting to your screen.
                It never uses frame rate unlockers or FastFlags.
              </p>
            )}
          </section>
        );
      })}
      <TrademarkNote>
        Fortnite is a trademark of Epic Games; Roblox of Roblox Corporation; pro players and guides are named only as sources.
      </TrademarkNote>
    </div>
  );
}
