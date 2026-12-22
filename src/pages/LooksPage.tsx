import { useState } from "react";
import { looksExport, looksImport, looksPickWallpaper, looksReset, looksUseRecent, wallpaperUrl } from "../api";
import { BUTTONS, CORNERS, FONTS, READING_FONTS, SCENES, SWATCHES, THEMES, THEME_IDS, withTheme } from "../looks";
import { ScenePreview } from "../components/Wallpaper";
import { Toggle } from "../components/Toggle";
import { Modal } from "../components/Modal";
import { errMsg } from "../format";
import type { LookState } from "../useLook";
import type { Corners, Look } from "../types";

type Kind = "none" | "live" | "own";

/** Make it yours: theme, colours, corners, wallpaper and motion. */
export function LooksPage(props: { look: LookState; still: string | null; notify: (msg: string) => void }) {
  const { status, change, put } = props.look;
  const { notify, still } = props;
  const look = status.look;
  const set = (p: Partial<Look>) => change({ ...look, ...p });
  const theme = THEMES[look.theme] ?? THEMES.kakusei;
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  /** After a reset or an imported look: the look before, to go back to. */
  const [undo, setUndo] = useState<{ text: string; keep: string; back: string; before: Look } | null>(null);

  const kind: Kind = look.wallpaper === "picture" || look.wallpaper === "video" ? "own" : look.wallpaper;
  const themeColours = look.accent === theme.accent && look.accent2 === theme.accent2;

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

  async function pick() {
    const s = await run(looksPickWallpaper);
    if (s) {
      put(s);
      setUndo(null);
    }
  }

  async function useRecent(file: string) {
    const s = await run(() => looksUseRecent(file));
    if (s) put(s);
  }

  function chooseKind(k: Kind) {
    if (k === "none") set({ wallpaper: "none" });
    else if (k === "live") set({ wallpaper: "live" });
    else if (look.file) set({ wallpaper: status.recent.find((r) => r.file === look.file)?.kind ?? "picture" });
    else if (status.recent.length) useRecent(status.recent[0].file);
    else pick();
  }

  async function reset() {
    const before = look;
    const s = await run(looksReset);
    if (s) {
      put(s);
      setUndo({ text: "Back to Kakusei's own look.", keep: "OK", back: "Undo", before });
    }
  }

  async function importLook() {
    const before = look;
    const r = await run(looksImport);
    if (r) {
      put(r.status);
      setUndo({ text: `You're trying "${r.name}", a look someone shared.`, keep: "Keep it", back: "Go back", before });
    }
  }

  async function share(name: string) {
    const saved = await run(() => looksExport(name));
    if (saved) {
      setSharing(false);
      notify(`Saved ${saved}. Send it to a friend: in Kakusei they open Looks, then Import a look.`);
    }
  }

  return (
    <div className="looks-page">
      <div className="page-head">
        <div>
          <h1>Looks</h1>
          <p className="muted">
            Make Kakusei yours: a theme, your own colours, and a wallpaper behind everything. This only changes how Kakusei
            looks; nothing on your PC changes.
          </p>
        </div>
        <div className="head-actions">
          <button className="btn small" onClick={importLook} disabled={busy}>
            Import a look…
          </button>
          <button className="btn small" onClick={() => setSharing(true)} disabled={busy}>
            Share this look…
          </button>
          <button className="btn small ghost" onClick={reset} disabled={busy}>
            Reset
          </button>
        </div>
      </div>

      {undo && (
        <div className="notice looks-undo" role="status">
          <span className="grow">{undo.text}</span>
          <button className="btn small" onClick={() => setUndo(null)}>
            {undo.keep}
          </button>
          <button
            className="btn small"
            onClick={() => {
              change(undo.before);
              setUndo(null);
            }}
          >
            {undo.back}
          </button>
        </div>
      )}

      <section className="card looks-section">
        <h2>Theme</h2>
        <p className="sub">Each one has its own colours, corners, buttons, font and live wallpaper. Your own picture or video stays when you switch.</p>
        <div className="theme-grid">
          {THEME_IDS.map((id) => {
            const t = THEMES[id];
            return (
              <button
                key={id}
                className={`theme-card ${look.theme === id ? "active" : ""}`}
                aria-pressed={look.theme === id}
                onClick={() => {
                  change(withTheme(look, id));
                  setUndo(null);
                }}
              >
                <span className="theme-shot">
                  <ScenePreview scene={t.scene} bg={t.bg} accent={t.accent} accent2={t.accent2} />
                  <span className="theme-mock" style={{ background: t.surface, borderColor: t.border }}>
                    <i style={{ background: `linear-gradient(90deg, ${t.accent}, ${t.accent2})` }} />
                    <i style={{ background: t.muted }} />
                    <i style={{ background: t.faint }} />
                  </span>
                </span>
                <span className="theme-name">{t.name}</span>
                <span className="theme-blurb">{t.blurb}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="looks-two">
        <section className="card looks-section">
          <h2>Colours</h2>
          <ColourRow label="Main colour" value={look.accent} onChange={(c) => set({ accent: c })} />
          <ColourRow label="Second colour" value={look.accent2} onChange={(c) => set({ accent2: c })} />
          <div className="colour-sample">
            <span className="colour-bar" />
            <button className="btn primary small" tabIndex={-1} aria-hidden>
              A button
            </button>
            {!themeColours && (
              <button className="linkish" onClick={() => set({ accent: theme.accent, accent2: theme.accent2 })}>
                Use {theme.name}'s colours
              </button>
            )}
          </div>
        </section>

        <section className="card looks-section">
          <h2>Corners</h2>
          <div className="corner-pick" role="radiogroup" aria-label="Corners">
            {CORNERS.map((c) => (
              <button
                key={c.id}
                role="radio"
                aria-checked={look.corners === c.id}
                className={`corner-opt ${look.corners === c.id ? "active" : ""}`}
                onClick={() => set({ corners: c.id })}
              >
                <CornerIcon kind={c.id} />
                {c.name}
              </button>
            ))}
          </div>
          <Toggle
            checked={look.compact}
            onChange={(compact) => set({ compact })}
            label="Compact"
            help="Smaller text and spacing, to fit more on the screen."
          />
        </section>
      </div>

      <div className="looks-two looks-two-fonts">
        <section className="card looks-section">
          <h2>Buttons</h2>
          <div className="style-pick" role="radiogroup" aria-label="Buttons">
            {BUTTONS.map((b) => (
              <button key={b.id} role="radio" aria-checked={look.buttons === b.id} className={`style-opt ${look.buttons === b.id ? "active" : ""}`} onClick={() => set({ buttons: b.id })}>
                <span className="style-sample" data-buttons={b.id} aria-hidden>
                  <span className="btn primary small">Start</span>
                  <span className="btn small">Later</span>
                </span>
                <span className="style-name">{b.name}</span>
                <span className="sub">{b.blurb}</span>
              </button>
            ))}
          </div>
          <Toggle
            checked={look.panels === "glass"}
            onChange={(g) => set({ panels: g ? "glass" : "plain" })}
            label="Glass panels"
            help="See-through panels with lit corners, like a game's status window."
          />
        </section>

        <section className="card looks-section">
          <h2>Font</h2>
          <div className="font-pick" role="radiogroup" aria-label="Font">
            {FONTS.map((f) => (
              <button key={f.id} role="radio" aria-checked={look.font === f.id} className={`font-opt ${look.font === f.id ? "active" : ""}`} onClick={() => set({ font: f.id })}>
                <span className="font-sample" data-font={f.id} aria-hidden>
                  Aa
                </span>
                <span className="font-text">
                  <span className="style-name">{f.name}</span>
                  <span className="sub">{f.blurb}</span>
                </span>
              </button>
            ))}
          </div>
          <h3 className="read-pick-head">Reading text</h3>
          <p className="sub">For long reading and studying: the Journal, the Life story and Ask's answers. Books has its own in its editor settings.</p>
          <div className="font-pick" role="radiogroup" aria-label="Reading text">
            {READING_FONTS.map((f) => {
              const on = (look.reading ?? "app") === f.id;
              return (
                <button key={f.id} role="radio" aria-checked={on} className={`font-opt ${on ? "active" : ""}`} onClick={() => set({ reading: f.id })}>
                  <span className="read-sample" data-reading={f.id} aria-hidden>
                    Il1 Aa
                  </span>
                  <span className="font-text">
                    <span className="style-name">{f.name}</span>
                    <span className="sub">{f.blurb}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <section className="card looks-section">
        <h2>Wallpaper</h2>
        <div className="effort wall-kind" role="radiogroup" aria-label="Wallpaper">
          {(
            [
              ["none", "None"],
              ["live", "Live"],
              ["own", "Your picture or video"],
            ] as const
          ).map(([k, name]) => (
            <button key={k} role="radio" aria-checked={kind === k} className={`seg ${kind === k ? "active" : ""}`} onClick={() => chooseKind(k)} disabled={busy}>
              {name}
            </button>
          ))}
        </div>

        {kind === "live" && (
          <div className="scene-grid">
            {SCENES.map((sc) => (
              <button key={sc.id} className={`scene-card ${look.scene === sc.id ? "active" : ""}`} aria-pressed={look.scene === sc.id} onClick={() => set({ scene: sc.id })}>
                <ScenePreview scene={sc.id} bg={theme.bg} accent={look.accent} accent2={look.accent2} />
                <span>{sc.name}</span>
              </button>
            ))}
          </div>
        )}

        {kind === "own" && (
          <div className="own-walls">
            <div className="own-row">
              <button className="btn" onClick={pick} disabled={busy}>
                Choose a picture or video…
              </button>
              <span className="sub">
                PNG, JPG, WebP, GIF or BMP up to 25 MB; MP4 or WebM up to 400 MB. Kakusei keeps its own copy, so moving or deleting
                yours doesn't matter.
              </span>
            </div>
            {status.recent.length > 0 && (
              <>
                <h3 className="looks-h3">Recent</h3>
                <div className="recent-walls">
                  {status.recent.map((r) => (
                    <button
                      key={r.file}
                      className={`recent-wall ${look.file === r.file ? "active" : ""}`}
                      aria-pressed={look.file === r.file}
                      aria-label={r.kind === "video" ? "A video you chose" : "A picture you chose"}
                      onClick={() => useRecent(r.file)}
                      disabled={busy}
                    >
                      {r.kind === "video" ? <span className="recent-video">▶ Video</span> : <img src={wallpaperUrl(r.path)} alt="" draggable={false} />}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {kind !== "none" && (
          <div className="looks-sliders">
            <Slider label="Darker" value={look.dim} min={0} max={85} unit="%" help="So text stays easy to read." onChange={(dim) => set({ dim })} />
            <Slider label="Blur" value={look.blur} min={0} max={24} unit=" px" help="Softens a busy picture." onChange={(blur) => set({ blur })} />
            <Slider
              label="Solid panels"
              value={look.glass}
              min={40}
              max={100}
              unit="%"
              help="Lower shows more wallpaper through the panels."
              onChange={(glass) => set({ glass })}
            />
          </div>
        )}
      </section>

      <section className="card looks-section">
        <h2>Motion</h2>
        <p className={`motion-now ${still ? "still" : ""}`} role="status">
          {look.wallpaper === "none" || look.wallpaper === "picture"
            ? "Nothing moves: there's no live wallpaper or video."
            : still
              ? `Standing still now: ${lower(still)}.`
              : "Moving now: up to 30 frames a second while Kakusei is in front, 10 behind other windows, and none while it's minimized."}
        </p>
        <Toggle checked={look.motion} onChange={(motion) => set({ motion })} label="Moving wallpaper" help="Live wallpapers and videos move. Off: they stand still." />
        <Toggle
          checked={look.pauseInGame}
          onChange={(pauseInGame) => set({ pauseInGame })}
          label="Stand still while a game is open"
          help="While a game is open in Kakusei's window, so the game gets the PC's full power."
        />
        <Toggle checked={look.pauseOnBattery} onChange={(pauseOnBattery) => set({ pauseOnBattery })} label="Stand still on battery" help="Saves battery on a laptop." />
      </section>

      {sharing && <ShareDialog initial={`${theme.name} look`} look={look} busy={busy} onShare={share} onClose={() => setSharing(false)} />}
    </div>
  );
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function ColourRow(props: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <div className="colour-row">
      <span className="colour-label">{props.label}</span>
      <div className="swatches">
        {SWATCHES.map((c) => (
          <button
            key={c}
            className={`swatch ${props.value === c ? "active" : ""}`}
            style={{ background: c }}
            aria-label={c}
            aria-pressed={props.value === c}
            onClick={() => props.onChange(c)}
          />
        ))}
        <label className="swatch custom" title="Any colour">
          <input type="color" value={props.value} onChange={(e) => props.onChange(e.target.value)} aria-label={`${props.label}: any colour`} />
        </label>
      </div>
    </div>
  );
}

function Slider(props: { label: string; value: number; min: number; max: number; unit: string; help: string; onChange: (v: number) => void }) {
  return (
    <label className="looks-slider">
      <span className="slider-top">
        <strong>{props.label}</strong>
        <span className="slider-value">
          {props.value}
          {props.unit}
        </span>
      </span>
      <input type="range" min={props.min} max={props.max} value={props.value} onChange={(e) => props.onChange(Number(e.target.value))} />
      <span className="sub">{props.help}</span>
    </label>
  );
}

function CornerIcon(props: { kind: Corners }) {
  const d = props.kind === "round" ? "M3 19V9a6 6 0 0 1 6-6h10" : props.kind === "bevel" ? "M3 19V9l6-6h10" : "M3 19V3h16";
  return (
    <svg width="18" height="18" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

function ShareDialog(props: { initial: string; look: Look; busy: boolean; onShare: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(props.initial);
  const video = props.look.wallpaper === "video";
  const picture = props.look.wallpaper === "picture";
  return (
    <Modal
      title="Share this look"
      onClose={props.onClose}
      busy={props.busy}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={props.busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => props.onShare(name)} disabled={props.busy || !name.trim()}>
            {props.busy ? "Saving…" : "Save look file…"}
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Name</span>
        <input data-autofocus value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="sub">
        Saves a .kakusei-look file with your theme, colours, corners, buttons, font and wallpaper settings.{" "}
        {picture && "Your picture goes in it too (up to 8 MB). "}
        {video && "Your video stays on this PC: the file has no wallpaper instead. "}
        Nothing else goes in it.
      </p>
    </Modal>
  );
}
