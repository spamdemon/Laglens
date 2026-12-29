import { useEffect, useState } from "react";
import { clickerBoxPick, clickerPeek, clickerSpin, onClickerPicked } from "../api";
import { Toggle } from "../components/Toggle";
import { errMsg } from "../format";
import type { BoxPickWhat, ClickerAll, ClickerSettings, ClickerStatus, ClickSpin, Rgb, SpinHow, SpinPeek, SpinSeen } from "../types";
import { checkSettings, checkSpin, ENTRY_MAX, LIST_MAX, listOf, plural, SPIN_KEYS, spinReady, STUCK_SPINS } from "./rules";

// 回 Auto-spin (since 0.35.1): presses a game's spin button again and again,
// reads what each spin gave from a box drawn over the game (Windows' own text
// reading, on this PC), and stops when it's one on the list, or its rarity is.

const SETTLE = [500, 1000, 1500, 2000, 3000, 4000, 5000, 8000, 10_000, 15_000];
const hex = (c: Rgb) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const rgb = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const secs = (ms: number) => `${(ms / 1000).toLocaleString()} s`;

/** Seconds the see-through window lets clicks through first, to bring the game up (since 0.35.2). */
export const BOX_WAITS = [0, 3, 5, 10] as const;
const WAIT_KEY = "kakusei.clicker.boxWait";
export const savedBoxWait = (): number => {
  try {
    const n = Number(localStorage.getItem(WAIT_KEY) ?? 3);
    return (BOX_WAITS as readonly number[]).includes(n) ? n : 3;
  } catch {
    return 3;
  }
};

export function SpinCard(props: {
  draft: ClickerSettings;
  st: ClickerStatus;
  all: ClickerAll;
  off: boolean;
  busy: boolean;
  hotkey: string;
  set: (p: Partial<ClickerSettings>) => void;
  run: (op: () => Promise<ClickerStatus>) => void;
  onPicked: (all: ClickerAll) => void;
  notify: (msg: string) => void;
}) {
  const { draft, st, all, off, busy, set, run, onPicked, notify } = props;
  const s = draft.spin;
  const idle = st.mode === "idle";
  const spinning = st.mode === "spinning";
  const [keepText, setKeepText] = useState(s.keep.join("\n"));
  const [rarityText, setRarityText] = useState(s.rarities.join("\n"));
  const [picking, setPicking] = useState<BoxPickWhat | null>(null);
  const [wait, setWait] = useState(savedBoxWait);
  const [peek, setPeek] = useState<SpinPeek | null>(null);
  const [peeking, setPeeking] = useState(false);
  const setSpin = (p: Partial<ClickSpin>) => set({ spin: { ...s, ...p } });

  // The see-through window saved a box or the spot.
  useEffect(() => {
    let off: (() => void) | undefined;
    let gone = false;
    onClickerPicked((r) => {
      setPicking(null);
      if (r.error) notify(r.error);
      if (r.all) onPicked(r.all);
    }).then((f) => (gone ? f() : (off = f)));
    return () => {
      gone = true;
      off?.();
    };
  }, [notify, onPicked]);

  const pick = async (what: BoxPickWhat) => {
    setPicking(what);
    try {
      await clickerBoxPick(what, what === "show" ? 0 : wait);
      if (what === "show") setPicking(null);
    } catch (e) {
      setPicking(null);
      notify(errMsg(e));
    }
  };

  const look = async () => {
    setPeeking(true);
    try {
      setPeek(await clickerPeek());
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setPeeking(false);
    }
  };

  const notReady = spinReady(s);
  // Its own problems here; the others (a hotkey used twice, say) show above, by the clicker.
  const bad = checkSpin(s);
  const blocked = !!checkSettings(draft);
  const res = st.spin;
  const found = res.found && (spinning || idle) ? res.found : null;
  const boxWords = (r: { x: number; y: number; w: number; h: number } | null) => (r ? `${r.w} × ${r.h} at ${r.x}, ${r.y}` : "Not drawn yet");

  return (
    <section className={`card clicker-card spin-card${spinning ? " turning" : ""}`} aria-labelledby="clk-spin">
      <h2 id="clk-spin" className="clicker-h">
        <span lang="ja" className="clicker-kanji" aria-hidden>
          回
        </span>
        Auto-spin
      </h2>
      <p className="sub">
        Spins again and again, reads what each spin gave from a box you draw over the game, and stops when it's one you're after. The reading is done by Windows on this PC; nothing is sent anywhere.
      </p>

      <fieldset className="clicker-fields" disabled={!idle || off}>
        {/* 1: how it spins */}
        <div className="field">
          <span className="field-label">
            <span className="spin-step">一</span> How it spins
          </span>
          <div className="segs" role="radiogroup" aria-label="How it spins">
            {(["click", "key", "recording"] as SpinHow[]).map((h) => (
              <button key={h} type="button" role="radio" aria-checked={s.how === h} className={`seg ${s.how === h ? "active" : ""}`} onClick={() => setSpin({ how: h })}>
                {h === "click" ? "Click a button" : h === "key" ? "Press a key" : "Play a recording"}
              </button>
            ))}
          </div>
          {s.how === "click" && (
            <span className="clicker-inline">
              <span>{s.at ? `Spin button at ${s.at.x}, ${s.at.y}` : "Spin button not picked yet"}</span>
              <button type="button" className="btn small" onClick={() => pick("spot")}>
                {picking === "spot" ? "Click it on the game…" : s.at ? "Pick again" : "Pick the spin button"}
              </button>
            </span>
          )}
          {s.how === "key" && (
            <label className="clicker-inline">
              <span>The key that spins</span>
              <select value={s.key} onChange={(e) => setSpin({ key: e.target.value })} aria-label="The key that spins">
                {SPIN_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
          )}
          {s.how === "recording" && (
            <label className="clicker-inline">
              <span>For spins that take more than one click</span>
              <select value={s.recording ?? ""} onChange={(e) => setSpin({ recording: e.target.value || null })} aria-label="The recording that spins">
                <option value="">Choose a recording…</option>
                {all.macros.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Time to bring the game up before drawing (since 0.35.2) */}
        <label className="clicker-inline spin-wait">
          <span>Before drawing, give me time to bring up the game</span>
          <select
            value={wait}
            onChange={(e) => {
              const n = Number(e.target.value);
              setWait(n);
              try {
                localStorage.setItem(WAIT_KEY, String(n));
              } catch {
                /* kept for this visit only */
              }
            }}
          >
            {BOX_WAITS.map((n) => (
              <option key={n} value={n}>
                {n ? `${n} seconds` : "No, draw straight away"}
              </option>
            ))}
          </select>
        </label>

        {/* 2: what you got */}
        <div className="field">
          <span className="field-label">
            <span className="spin-step">二</span> What you got
          </span>
          <span className="clicker-inline">
            <span className="spin-box-mark name" aria-hidden />
            <span>{boxWords(s.nameBox)}</span>
            <button type="button" className="btn small" onClick={() => pick("name")}>
              {picking === "name" ? "Drag over the result…" : s.nameBox ? "Draw it again" : "Draw the box"}
            </button>
            {s.nameBox && (
              <button type="button" className="btn small ghost" onClick={() => setSpin({ nameBox: null })}>
                Remove
              </button>
            )}
          </span>
          <label className="spin-list">
            <span className="sub">Stop when it reads one of these (one a line; a letter misread in six still counts)</span>
            <textarea
              rows={3}
              value={keepText}
              placeholder={"Kitsune\nGolden dragon"}
              onChange={(e) => {
                setKeepText(e.target.value);
                setSpin({ keep: listOf(e.target.value) });
              }}
              aria-label="Keep list: stop when it reads one of these"
            />
          </label>
        </div>

        {/* 3: rarity */}
        <div className="field">
          <span className="field-label">
            <span className="spin-step">三</span> Rarity <span className="sub">(if the game shows one)</span>
          </span>
          <span className="clicker-inline">
            <span className="spin-box-mark rarity" aria-hidden />
            <span>{boxWords(s.rarityBox)}</span>
            <button type="button" className="btn small" onClick={() => pick("rarity")}>
              {picking === "rarity" ? "Drag over the rarity…" : s.rarityBox ? "Draw it again" : "Draw the rarity box"}
            </button>
            {s.rarityBox && (
              <button type="button" className="btn small ghost" onClick={() => setSpin({ rarityBox: null })}>
                Remove
              </button>
            )}
          </span>
          {s.rarityBox && (
            <>
              <div className="segs" role="radiogroup" aria-label="Read the rarity by">
                {(["text", "colour"] as const).map((b) => (
                  <button key={b} type="button" role="radio" aria-checked={s.rarityBy === b} className={`seg ${s.rarityBy === b ? "active" : ""}`} onClick={() => setSpin({ rarityBy: b })}>
                    {b === "text" ? "By its words" : "By its colour"}
                  </button>
                ))}
              </div>
              {s.rarityBy === "text" ? (
                <label className="spin-list">
                  <span className="sub">Stop when the rarity reads one of these</span>
                  <textarea
                    rows={2}
                    value={rarityText}
                    placeholder={"Legendary\nMythic"}
                    onChange={(e) => {
                      setRarityText(e.target.value);
                      setSpin({ rarities: listOf(e.target.value) });
                    }}
                    aria-label="Rarities: stop when the rarity reads one of these"
                  />
                </label>
              ) : (
                <span className="clicker-inline">
                  <span>Stop when the box shows</span>
                  <input type="color" value={s.colour ? hex(s.colour) : "#f0be3c"} onChange={(e) => setSpin({ colour: rgb(e.target.value) })} aria-label="The rarity colour" />
                  <span className="sub">{s.colour ? hex(s.colour) : "no colour picked"}</span>
                  {peek?.rarity?.colour && (
                    <button type="button" className="btn small" onClick={() => setSpin({ colour: peek.rarity!.colour })}>
                      Use the colour it shows now
                    </button>
                  )}
                </span>
              )}
            </>
          )}
        </div>
      </fieldset>

      {/* Looking at the boxes */}
      <div className="clicker-actions">
        <button className="btn small" onClick={look} disabled={off || peeking || (!s.nameBox && !s.rarityBox)}>
          {peeking ? "Reading…" : "Read the boxes now"}
        </button>
        <button className="btn small" onClick={() => pick("show")} disabled={off || (!s.nameBox && !s.rarityBox && !s.at)}>
          Show them on the screen
        </button>
      </div>
      {peek && (peek.name || peek.rarity) && (
        <div className="spin-peek" aria-label="What the boxes show now">
          {(["name", "rarity"] as const).map((k) => {
            const p = peek[k];
            if (!p) return null;
            return (
              <figure key={k} className={`spin-peek-${k}`}>
                {p.picture && <img src={p.picture} alt={k === "name" ? "The result box now" : "The rarity box now"} />}
                <figcaption>
                  {k === "name" ? "Result" : "Rarity"}: {(k === "rarity" && s.rarityBy === "colour") || p.text === null ? "read by colour" : p.text ? `“${p.text}”` : "nothing read"}
                  {p.colour && <span className="spin-swatch" style={{ background: hex(p.colour) }} title={hex(p.colour)} />}
                  {k === "rarity" && p.share !== null && s.rarityBy === "colour" && <span className="sub"> {Math.round(p.share * 100)}% your colour (10% counts)</span>}
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}

      <fieldset className="clicker-fields" disabled={!idle || off}>
        <div className="clicker-row">
          <label className="field">
            <span className="field-label">Wait for the result</span>
            <select value={SETTLE.includes(s.settleMs) ? s.settleMs : "custom"} onChange={(e) => setSpin({ settleMs: Number(e.target.value) })}>
              {SETTLE.map((ms) => (
                <option key={ms} value={ms}>
                  {secs(ms)}
                </option>
              ))}
              {!SETTLE.includes(s.settleMs) && <option value="custom">{secs(s.settleMs)}</option>}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Most spins</span>
            <input type="number" min={1} max={10_000} value={s.maxSpins} onChange={(e) => setSpin({ maxSpins: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label="Most spins" />
          </label>
        </div>
        <Toggle checked={s.stuckStop} onChange={(c) => setSpin({ stuckStop: c })} label="Stop when spins change nothing" help={`After ${STUCK_SPINS} spins in a row that change nothing in the box: you may be out of spins, or something is in the way.`} />
        <Toggle checked={s.sound} onChange={(c) => setSpin({ sound: c })} label="A sound when it gets one" help="Windows' own chime, so you hear it from across the room." />
        <Toggle checked={s.notify} onChange={(c) => setSpin({ notify: c })} label="A Windows notification when it gets one" help="Says what it got, even while the game is full screen." />
      </fieldset>
      {bad && (
        <p className="clicker-err" role="alert">
          {bad}
        </p>
      )}

      <div className="clicker-actions">
        <button className="btn primary spin-go" onClick={() => run(clickerSpin)} disabled={!idle || off || busy || blocked || !!notReady}>
          <span className="spin-wheel" aria-hidden>
            回
          </span>
          Start auto-spin{props.hotkey}
        </button>
        <span className="sub">{notReady ?? `It never clicks a spot that reads Buy, Robux or Purchase, and stops after ${plural(s.maxSpins, "spin")} at most.`}</span>
      </div>

      {found && (
        <p className="spin-found" role="status">
          <span className="spin-seal" lang="ja" aria-hidden>
            当
          </span>
          Got “{found.hit}” on spin {found.n}
          {found.name && found.hit !== found.name ? ` (${found.name})` : ""}
        </p>
      )}
      {res.history.length > 0 && (
        <div className="spin-results">
          <ol className="spin-history" aria-label="Spins, newest first">
            {res.history.map((h) => (
              <SpinRow key={h.n} h={h} />
            ))}
          </ol>
          {res.tally.length > 0 && (
            <ul className="spin-tally" aria-label="What it got, most first">
              {res.tally.map(([what, n]) => (
                <li key={what}>
                  <strong>{what}</strong> ×{n}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="fineprint">
        Up to {LIST_MAX} names a list, {ENTRY_MAX} letters each. The boxes are kept on this PC with the rest of the auto clicker's settings.
      </p>
    </section>
  );
}

function SpinRow(props: { h: SpinSeen }) {
  const { h } = props;
  return (
    <li className={h.hit ? "hit" : h.changed ? "" : "same"}>
      <span className="spin-n">{h.n}</span>
      <span className="spin-read">{h.name ?? "—"}</span>
      {h.rarity && <span className="spin-rarity">{h.rarity}</span>}
      {h.hit ? (
        <span className="spin-mark">★ on your list</span>
      ) : !h.changed ? (
        <span className="spin-mark">no change</span>
      ) : (
        !h.still && (
          <span className="spin-mark moving" title="The box was still changing when it was read. Wait longer for the result if this keeps happening.">
            still moving
          </span>
        )
      )}
    </li>
  );
}
