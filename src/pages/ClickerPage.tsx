import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clickerBar,
  clickerClick,
  clickerColourSpot,
  clickerDelete,
  clickerExport,
  clickerFollow,
  clickerImport,
  clickerLoad,
  clickerMacro,
  clickerPickSpot,
  clickerPlay,
  clickerRecord,
  clickerSaveMacro,
  clickerSaveSettings,
  clickerStop,
  onClicker,
} from "../api";
import { Modal } from "../components/Modal";
import { Toggle } from "../components/Toggle";
import { TrademarkNote } from "../components/TrademarkNote";
import { SpinCard } from "../clicker/SpinCard";
import { checkSettings, checkSpin, CLICK_KEYS, HOTKEY_KEYS, hotkeyLabel, intervalFor, nowLine, plural, span, SPOTS_MAX, stepWords } from "../clicker/rules";
import { ago, errMsg } from "../format";
import type { ClickButton, ClickerAll, ClickerSettings, ClickerStatus, ClickHotkey, ClickHotkeys, ClickMacro, ClickMacroSummary, ClickSpot, ClickStep, Rgb } from "../types";

// The Auto clicker: 連打 clicks for you in any app or game, 型 records what you
// do with the mouse and keys and plays it back, 醒 keeps Roblox from kicking you
// for being idle. Hotkeys work while the game is in front; the tiny bar stays on top.

const SPEEDS = [0.25, 0.5, 1, 2, 4, 10];
const EVERY = [5, 10, 12, 15, 18, 19];
const STEP_PAGE = 200;
const HOTKEY_WHAT: { id: keyof ClickHotkeys; label: string; jp: string }[] = [
  { id: "click", label: "Start or stop clicking", jp: "連" },
  { id: "record", label: "Start or stop recording", jp: "録" },
  { id: "play", label: "Play or stop the chosen recording", jp: "再" },
  { id: "spin", label: "Start or stop auto-spin", jp: "回" },
  { id: "stop", label: "Stop anything", jp: "止" },
];

function splitMs(ms: number) {
  return { h: Math.floor(ms / 3_600_000), m: Math.floor((ms % 3_600_000) / 60_000), s: Math.floor((ms % 60_000) / 1000), ms: ms % 1000 };
}
const cps = (s: ClickerSettings) => 1000 / s.intervalMs;
const rateText = (r: number) => (r >= 10 ? Math.round(r).toLocaleString() : r.toFixed(r < 1 ? 2 : 1));
const FOR_CHOICES = [0, 10, 30, 60, 300, 600, 1800, 3600];
/** "10 seconds", "5 minutes", "1 hour": a time limit in words. */
const forWords = (s: number) => (s % 3600 === 0 ? plural(s / 3600, "hour") : s % 60 === 0 ? plural(s / 60, "minute") : plural(s, "second"));
const BUTTON_WORD: Record<ClickButton, string> = { left: "Left", right: "Right", middle: "Middle" };

export function ClickerPage(props: { notify: (msg: string) => void; active: boolean }) {
  const { notify, active } = props;
  const [all, setAll] = useState<ClickerAll | null>(null);
  const [draft, setDraft] = useState<ClickerSettings | null>(null);
  const [st, setSt] = useState<ClickerStatus | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<ClickMacro | null>(null);
  const [deleting, setDeleting] = useState<ClickMacroSummary | null>(null);
  const [exporting, setExporting] = useState<ClickMacroSummary | null>(null);
  const saving = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    try {
      const a = await clickerLoad();
      setAll(a);
      setDraft(a.settings);
      setSt(a.status);
    } catch (e) {
      notify(errMsg(e));
    }
  }, [notify]);

  useEffect(() => {
    if (active) reload();
  }, [active, reload]);

  // Every change from the engine (hotkeys, the bar, a run ending) comes here.
  useEffect(() => {
    let off: (() => void) | undefined;
    let gone = false;
    let was = "";
    onClicker((s) => {
      setSt(s);
      // A saved recording, or one that starts playing, becomes the one the Play hotkey plays,
      // and its play count moves: take those (only those, so a setting being typed isn't lost).
      if (s.mode !== was && (s.mode === "playing" || (s.mode === "idle" && (s.saved || was === "playing")))) {
        clickerLoad()
          .then((a) => {
            setAll((old) => (old ? { ...old, macros: a.macros, settings: { ...old.settings, current: a.settings.current } } : a));
            setDraft((d) => (d ? { ...d, current: a.settings.current } : d));
          })
          .catch(() => {});
      }
      was = s.mode;
    }).then((f) => (gone ? f() : (off = f)));
    return () => {
      gone = true;
      off?.();
    };
  }, []);
  // The countdown and Roblox's next nudge move on their own.
  const ticking = !!st && (st.startsInMs > 0 || st.roblox.on || (st.mode !== "idle" && st.endsInMs !== null));
  useEffect(() => {
    if (!active || !ticking) return;
    const less = (v: number | null) => (v === null ? null : Math.max(0, v - 1000));
    const t = setInterval(() => setSt((s) => (s ? { ...s, startsInMs: Math.max(0, s.startsInMs - 1000), endsInMs: less(s.endsInMs), roblox: { ...s.roblox, nextInMs: less(s.roblox.nextInMs) } } : s)), 1000);
    return () => clearInterval(t);
  }, [active, ticking]);

  /** Changes a setting; it's saved a moment later if it's allowed. */
  // The latest draft, so a change made after a wait (picking a spot takes 3 s) doesn't undo what changed meanwhile.
  const latest = useRef(draft);
  latest.current = draft;
  const set = (patch: Partial<ClickerSettings>) => {
    const d = latest.current;
    if (!d) return;
    const next = { ...d, ...patch };
    latest.current = next;
    setDraft(next);
    const bad = checkSettings(next);
    setErr(bad ?? "");
    if (saving.current) clearTimeout(saving.current);
    if (bad) return;
    saving.current = setTimeout(() => {
      clickerSaveSettings(next)
        .then((a) => {
          setAll(a);
          setSt(a.status);
        })
        .catch((e) => setErr(errMsg(e)));
    }, 350);
  };

  // A box drawn (or the spin button picked) on the see-through window: take just those.
  const onPicked = useCallback((a: ClickerAll) => {
    setAll(a);
    setSt(a.status);
    const { at, nameBox, rarityBox } = a.settings.spin;
    setDraft((d) => (d ? { ...d, spin: { ...d.spin, at, nameBox, rarityBox } } : d));
  }, []);

  const run = async (op: () => Promise<ClickerStatus>) => {
    setBusy(true);
    try {
      setSt(await op());
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (!all || !draft || !st) {
    return (
      <div className="page clicker-page">
        <p className="sub">Opening the auto clicker…</p>
      </div>
    );
  }

  const idle = st.mode === "idle";
  const off = !st.worksHere || all.blocked;
  const keys = draft.hotkeys;
  const hk = (k: keyof ClickHotkeys) => (draft.hotkeysOn ? ` (${hotkeyLabel(keys[k])})` : "");
  const current = all.macros.find((m) => m.id === draft.current) ?? null;
  const t = splitMs(draft.intervalMs);
  const setPart = (part: "h" | "m" | "s" | "ms", v: number) => {
    const p = { ...t, [part]: Math.max(0, Math.floor(v || 0)) };
    set({ intervalMs: p.h * 3_600_000 + p.m * 60_000 + p.s * 1000 + p.ms });
  };

  const pickSpot = async () => {
    setPicking(true);
    try {
      const p = await clickerPickSpot();
      set({ at: p });
      notify(`It'll click at ${p.x}, ${p.y}.`);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setPicking(false);
    }
  };
  /** A spot to click in turn: added at the end, or picked again in its place. */
  const pickTurnSpot = async (i: number | null) => {
    setPicking(true);
    try {
      const p = await clickerPickSpot();
      const spots = [...(latest.current ?? draft).spots];
      if (i === null) spots.push({ x: p.x, y: p.y, button: draft.button, waitMs: null });
      else spots[i] = { ...spots[i], x: p.x, y: p.y };
      set({ spots, inTurn: true });
      notify(i === null ? `Spot ${spots.length} is at ${p.x}, ${p.y}.` : `Spot ${i + 1} moved to ${p.x}, ${p.y}.`);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setPicking(false);
    }
  };
  const keyPress = draft.press === "key";
  const turn = !keyPress && draft.inTurn && draft.spots.length > 0;
  const each = keyPress ? (draft.double ? "double presses" : "presses") : draft.double ? "double clicks" : "clicks";

  const openEdit = async (id: string) => {
    try {
      setEditing(await clickerMacro(id));
    } catch (e) {
      notify(errMsg(e));
    }
  };

  const doImport = async () => {
    try {
      const before = new Set(all.macros.map((m) => m.id));
      const a = await clickerImport();
      if (!a) return;
      setAll(a);
      const added = a.macros.find((m) => !before.has(m.id));
      if (added) notify(`Added “${added.name}”: ${plural(added.steps, "step")}.`);
    } catch (e) {
      notify(errMsg(e));
    }
  };

  return (
    <div className="page clicker-page">
      <div className="page-head">
        <div>
          <h1>Auto clicker</h1>
          <p className="sub">
            Clicks for you, records what you do with the mouse and keys, and plays it back, in any app or game. The hotkeys work while the game is in front; fling the mouse into the top-left corner to stop anything.
          </p>
        </div>
        <button className="btn small" onClick={() => clickerBar(true).catch((e) => notify(errMsg(e)))} disabled={off} title="A tiny bar that stays on top of your game">
          Show the tiny bar
        </button>
      </div>

      {!st.worksHere && <p className="clicker-note">The auto clicker works on Windows. This copy can't press anything.</p>}
      {all.blocked && <p className="clicker-note">Family controls turned the auto clicker off on this PC.</p>}

      <div className={`clicker-now mode-${st.mode}`} role="status" aria-live="polite">
        <span className="clicker-lamp" aria-hidden />
        <span className="clicker-now-text">
          <strong>{nowLine(st, draft)}</strong>
          {idle && st.message && <span className="sub">{st.message}</span>}
        </span>
        {!idle && (
          <button className="btn primary danger" onClick={() => run(clickerStop)} disabled={busy}>
            Stop{hk("stop")}
          </button>
        )}
      </div>
      {st.hotkeyProblems.length > 0 && draft.hotkeysOn && (
        <p className="clicker-note">
          Another app already uses {st.hotkeyProblems.join(", ")}, so {st.hotkeyProblems.length === 1 ? "that hotkey doesn't" : "those hotkeys don't"} work: pick other keys below.
        </p>
      )}

      <div className="clicker-grid">
        {/* ---------------------------------------------------------------- 連打 */}
        <section className="card clicker-card" aria-labelledby="clk-click">
          <h2 id="clk-click" className="clicker-h">
            <span lang="ja" className="clicker-kanji" aria-hidden>
              連打
            </span>
            Clicker
          </h2>
          <fieldset className="clicker-fields" disabled={!idle || off}>
            <div className="field">
              <span className="field-label">Press</span>
              <span className="clicker-inline">
                <span className="segs" role="radiogroup" aria-label="Press">
                  {(["button", "key"] as const).map((v) => (
                    <button key={v} type="button" role="radio" aria-checked={draft.press === v} className={`seg ${draft.press === v ? "active" : ""}`} onClick={() => set({ press: v })}>
                      {v === "button" ? "A mouse button" : "A key"}
                    </button>
                  ))}
                </span>
                {keyPress && (
                  <select value={draft.key} onChange={(e) => set({ key: e.target.value })} aria-label="Key to press">
                    {CLICK_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                )}
              </span>
              {keyPress && <span className="sub">Keys go to the window in front, by their place on the keyboard (what games read).</span>}
            </div>
            <Toggle
              checked={draft.holdDown}
              onChange={(c) => set({ holdDown: c })}
              label={keyPress ? `Hold ${draft.key} down instead` : "Hold the button down instead"}
              help="Pressed once and held until you stop it or its time is up, then let go. For games where you hold to mine, charge or run."
            />
            {!draft.holdDown && (
              <div className="field">
                <span className="field-label">Time between {keyPress ? "presses" : "clicks"}</span>
                <div className="clicker-time">
                  {(["h", "m", "s", "ms"] as const).map((p) => (
                    <label key={p}>
                      <input type="number" min={0} max={p === "ms" ? 999 : p === "h" ? 24 : 59} value={t[p]} onChange={(e) => setPart(p, Number(e.target.value))} aria-label={{ h: "Hours", m: "Minutes", s: "Seconds", ms: "Milliseconds" }[p]} />
                      <span>{p === "h" ? "h" : p === "m" ? "min" : p === "s" ? "s" : "ms"}</span>
                    </label>
                  ))}
                  <RateBox intervalMs={draft.intervalMs} onRate={(r) => set({ intervalMs: intervalFor(r) })} />
                </div>
                <span className="sub">
                  {turn ? "Each spot's own wait, or this between them." : `About ${rateText(cps(draft))} ${each} a second, kept to the clock: it doesn't drift slower as it runs.`}
                </span>
              </div>
            )}
            <div className="clicker-row">
              {!keyPress && (
                <div className="field">
                  <span className="field-label">Button</span>
                  <div className="segs" role="radiogroup" aria-label="Button">
                    {(["left", "right", "middle"] as ClickButton[]).map((b) => (
                      <button key={b} type="button" role="radio" aria-checked={draft.button === b} className={`seg ${draft.button === b ? "active" : ""}`} onClick={() => set({ button: b })}>
                        {BUTTON_WORD[b]}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!draft.holdDown && (
                <div className="field">
                  <span className="field-label">Each time</span>
                  <div className="segs" role="radiogroup" aria-label="Each time">
                    {[false, true].map((d) => (
                      <button key={String(d)} type="button" role="radio" aria-checked={draft.double === d} className={`seg ${draft.double === d ? "active" : ""}`} onClick={() => set({ double: d })}>
                        {d ? (keyPress ? "Twice" : "Double click") : keyPress ? "Once" : "Single click"}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="clicker-row">
              {!draft.holdDown && (
                <label className="field">
                  <span className="field-label">How many</span>
                  <span className="clicker-inline">
                    <input type="number" min={0} value={draft.times} onChange={(e) => set({ times: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label="How many clicks" />
                    <span className="sub">{draft.times ? (turn ? "rounds of the spots" : each) : "0 = until stopped"}</span>
                  </span>
                </label>
              )}
              <label className="field">
                <span className="field-label">{draft.holdDown ? "Hold it for" : "Stop after"}</span>
                <select value={FOR_CHOICES.includes(draft.forS) ? draft.forS : "custom"} onChange={(e) => set({ forS: Number(e.target.value) })} aria-label="Stop after">
                  {FOR_CHOICES.map((v) => (
                    <option key={v} value={v}>
                      {v === 0 ? (draft.holdDown ? "Until I stop it" : "No time limit") : forWords(v)}
                    </option>
                  ))}
                  {!FOR_CHOICES.includes(draft.forS) && <option value="custom">{forWords(draft.forS)}</option>}
                </select>
              </label>
            </div>
            {!keyPress && (
              <div className="field">
                <span className="field-label">Where</span>
                {!turn && (
                  <span className="clicker-inline">
                    <span>{draft.at ? `At ${draft.at.x}, ${draft.at.y}` : "Wherever the mouse is"}</span>
                    <button type="button" className="btn small" onClick={pickSpot} disabled={picking}>
                      {picking ? "Point at it… (3 s)" : "Pick a spot"}
                    </button>
                    {draft.at && (
                      <button type="button" className="btn small" onClick={() => set({ at: null })}>
                        At the mouse
                      </button>
                    )}
                  </span>
                )}
                {!draft.holdDown && (
                  <Spots draft={draft} picking={picking} onPick={pickTurnSpot} set={set} />
                )}
                {(turn || draft.at) && !draft.holdDown && (
                  <Toggle checked={draft.mouseBack} onChange={(c) => set({ mouseBack: c })} label="Put the mouse back after each click" help="So you can keep using the mouse while it clicks somewhere else." />
                )}
              </div>
            )}
            {!draft.holdDown && (
              <div className="clicker-row">
                <label className="field">
                  <span className="field-label">Random ±</span>
                  <span className="clicker-inline">
                    <input type="number" min={0} value={draft.jitterMs} onChange={(e) => set({ jitterMs: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label="Random variation in milliseconds" />
                    <span className="sub">ms each time, so it isn't perfectly even</span>
                  </span>
                </label>
                <label className="field">
                  <span className="field-label">Hold each {keyPress ? "press" : "click"}</span>
                  <span className="clicker-inline">
                    <input type="number" min={0} max={1000} value={draft.holdMs} onChange={(e) => set({ holdMs: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label="Hold each click in milliseconds" />
                    <span className="sub">ms (0 = a quick tap; games that miss clicks often hear 20 to 50)</span>
                  </span>
                </label>
              </div>
            )}
          </fieldset>
          {err && err !== checkSpin(draft.spin) && (
            <p className="clicker-err" role="alert">
              {err}
            </p>
          )}
          <div className="clicker-actions">
            <button className="btn primary clicker-go" onClick={() => run(clickerClick)} disabled={!idle || off || busy || !!err}>
              {draft.holdDown ? "Start holding" : keyPress ? "Start pressing" : "Start clicking"}
              {hk("click")}
            </button>
            <span className="sub">From here it waits {plural(draft.delayS, "second")} so you can get to your game; the hotkey starts at once.</span>
          </div>
        </section>

        {/* ---------------------------------------------------------------- 型 */}
        <section className="card clicker-card" aria-labelledby="clk-rec">
          <h2 id="clk-rec" className="clicker-h">
            <span lang="ja" className="clicker-kanji" aria-hidden>
              型
            </span>
            Recordings
          </h2>
          <div className="clicker-actions">
            <button className="btn primary clicker-rec" onClick={() => run(clickerRecord)} disabled={!idle || off || busy}>
              <span className="clicker-dot" aria-hidden /> Record{hk("record")}
            </button>
            <button className="btn" onClick={() => run(() => clickerPlay())} disabled={!idle || off || busy || !current}>
              Play{current ? ` “${current.name}”` : ""}
              {hk("play")}
            </button>
            <button className="btn small" onClick={doImport} disabled={off}>
              Open a file…
            </button>
          </div>
          <fieldset className="clicker-fields" disabled={!idle || off}>
            <div className="clicker-row">
              <label className="field">
                <span className="field-label">Speed</span>
                <select value={SPEEDS.includes(draft.speed) ? draft.speed : "custom"} onChange={(e) => set({ speed: Number(e.target.value) })}>
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                  {!SPEEDS.includes(draft.speed) && <option value="custom">{draft.speed}×</option>}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Times</span>
                <span className="clicker-inline">
                  <input type="number" min={0} value={draft.loops} onChange={(e) => set({ loops: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label="Times to play" />
                  <span className="sub">{draft.loops ? "" : "0 = on a loop until stopped"}</span>
                </span>
              </label>
            </div>
            <Toggle checked={draft.recordMoves} onChange={(c) => set({ recordMoves: c })} label="Record mouse moves" help="Off: only clicks, the wheel and keys are kept, each at the spot it happened." />
            <Toggle checked={draft.recordKeys} onChange={(c) => set({ recordKeys: c })} label="Record keys" help="Off: only the mouse. Don't type passwords while recording." />
            <label className="field">
              <span className="field-label">Every press lasts at least</span>
              <select value={[0, 20, 30, 50, 80, 120].includes(draft.pressMinMs) ? draft.pressMinMs : "custom"} onChange={(e) => set({ pressMinMs: Number(e.target.value) })} aria-label="Every press lasts at least">
                {[0, 20, 30, 50, 80, 120].map((v) => (
                  <option key={v} value={v}>
                    {v ? `${v} ms` : "As recorded"}
                  </option>
                ))}
                {![0, 20, 30, 50, 80, 120].includes(draft.pressMinMs) && <option value="custom">{draft.pressMinMs} ms</option>}
              </select>
              <span className="sub">Some games miss a click or key let go too quickly: 30 to 50 ms helps.</span>
            </label>
          </fieldset>

          {all.macros.length === 0 ? (
            <p className="sub clicker-empty">No recordings yet. Press Record, do it once in your game, then press Stop.</p>
          ) : (
            <ul className="clicker-list" aria-label="Recordings">
              {all.macros.map((m) => {
                const chosen = m.id === draft.current;
                return (
                  <li key={m.id} className={chosen ? "chosen" : ""} data-id={m.id}>
                    <button type="button" className="clicker-choose" role="radio" aria-checked={chosen} aria-label={`Play hotkey plays “${m.name}”`} onClick={() => set({ current: m.id })} disabled={!idle} />
                    <div className="clicker-item">
                      <strong>{m.name}</strong>
                      <span className="sub">
                        {span(m.ms)} · {plural(m.steps, "step")} · {plural(m.clicks, "click")} · {plural(m.keys, "key press", "key presses")}
                        {m.looks ? ` · ${plural(m.looks, "colour wait")}` : ""} · made {ago(m.made)}
                        {m.plays ? ` · played ${plural(m.plays, "time")}` : ""}
                      </span>
                      {m.app && (
                        <label className="clicker-follow">
                          <input
                            type="checkbox"
                            checked={m.follow}
                            disabled={!idle}
                            onChange={async (e) => {
                              const on = e.target.checked;
                              try {
                                const macros = await clickerFollow(m.id, on);
                                setAll({ ...all, macros });
                                notify(on ? `“${m.name}” plays in the ${m.app} window, wherever it is.` : `“${m.name}” plays on the whole screen.`);
                              } catch (err) {
                                notify(errMsg(err));
                              }
                            }}
                          />
                          <span lang="ja" aria-hidden className="clicker-follow-seal">
                            窓
                          </span>
                          Follow its window ({m.app})
                        </label>
                      )}
                      <KataStrip id={m.id} />
                    </div>
                    <div className="clicker-item-actions">
                      <button className="btn small" onClick={() => run(() => clickerPlay(m.id))} disabled={!idle || off || busy}>
                        Play
                      </button>
                      <button className="btn small" onClick={() => openEdit(m.id)} disabled={!idle}>
                        Edit
                      </button>
                      <button className="btn small" onClick={() => setExporting(m)}>
                        Save to a file
                      </button>
                      <button className="btn small danger" onClick={() => setDeleting(m)} disabled={!idle}>
                        Delete
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="fineprint">Recordings are kept on this PC, encrypted so only your Windows account can open them. The ● marks the one the Play hotkey plays.</p>
        </section>

        {/* ---------------------------------------------------------------- 回 */}
        <SpinCard draft={draft} st={st} all={all} off={off} busy={busy} hotkey={hk("spin")} set={set} run={run} onPicked={onPicked} notify={notify} />

        {/* ---------------------------------------------------------------- 醒 */}
        <RobloxCard draft={draft} st={st} off={off} set={set} />

        {/* ---------------------------------------------------------------- 鍵 */}
        <section className="card clicker-card" aria-labelledby="clk-keys">
          <h2 id="clk-keys" className="clicker-h">
            <span lang="ja" className="clicker-kanji" aria-hidden>
              鍵
            </span>
            Hotkeys and safety
          </h2>
          <fieldset className="clicker-fields" disabled={!idle || off}>
            <Toggle checked={draft.hotkeysOn} onChange={(c) => set({ hotkeysOn: c })} label="Hotkeys" help="Work in any app or game, even while Kakusei is hidden. Pressing any of them while something runs stops it." />
            {draft.hotkeysOn && (
              <div className="clicker-hotkeys">
                {HOTKEY_WHAT.map((w) => (
                  <HotkeyPicker key={w.id} label={w.label} jp={w.jp} value={keys[w.id]} onChange={(h) => set({ hotkeys: { ...keys, [w.id]: h } })} />
                ))}
              </div>
            )}
            <Toggle checked={draft.cornerStop} onChange={(c) => set({ cornerStop: c })} label="Stop in the corner" help="Flinging the mouse into the top-left corner of the screen stops clicking or playing at once." />
            <Toggle checked={draft.bar} onChange={(c) => set({ bar: c })} label="Tiny bar while it runs" help="A small bar on top of your game shows what's running and has a Stop button. It always shows while recording." />
            <label className="field">
              <span className="field-label">Wait before starting from Kakusei</span>
              <select value={draft.delayS} onChange={(e) => set({ delayS: Number(e.target.value) })}>
                {[0, 1, 2, 3, 5, 10].map((s) => (
                  <option key={s} value={s}>
                    {s ? plural(s, "second") : "Don't wait"}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
        </section>
      </div>

      <section className="card clicker-limits" aria-labelledby="clk-limits">
        <h2 id="clk-limits">What it can't do, and what to watch</h2>
        <ul>
          <li>Many online games forbid auto clickers and macros in their rules, and anti-cheat can block them or flag the account. Check the game's rules first: the risk to your account is yours.</li>
          <li>Windows doesn't let an app press into apps running as administrator. Kakusei notices and stops with a note instead of clicking into nothing: start the game normally, or Kakusei as administrator too.</li>
          <li>Nothing is pressed while the PC is locked or on the sign-in screen.</li>
          <li>Kakusei's own windows are never clicked or recorded, so Stop is always in reach.</li>
          <li>Don't type passwords while recording. A recording keeps every key it saw; it's encrypted on this PC, but a file you save isn't.</li>
          <li>A recording made in a window plays back in that window, wherever it is and whatever its size now (Follow its window), and brings it to the front first. Off, or for recordings from before 0.35.3, spots are fitted to the screen, which can miss small buttons if the window moved.</li>
          <li>Clicks a second are measured as they're sent. Windows and games handle at most a few hundred a second; above that, a game may count fewer than were sent.</li>
        </ul>
      </section>
      <TrademarkNote>Roblox is a trademark of Roblox Corporation.</TrademarkNote>

      {editing && <EditDialog macro={editing} onClose={() => setEditing(null)} onSaved={(list) => setAll({ ...all, macros: list })} notify={notify} />}

      {deleting && (
        <Modal
          title={`Delete “${deleting.name}”?`}
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDeleting(null)} data-autofocus>
                Keep it
              </button>
              <button
                className="btn primary danger"
                onClick={async () => {
                  const d = deleting;
                  setDeleting(null);
                  try {
                    const a = await clickerDelete(d.id);
                    setAll(a);
                    setDraft(a.settings);
                    notify(`Deleted “${d.name}”.`);
                  } catch (e) {
                    notify(errMsg(e));
                  }
                }}
              >
                Delete for good
              </button>
            </>
          }
        >
          <p>It can't be undone. Save it to a file first if you might want it again.</p>
        </Modal>
      )}

      {exporting && (
        <Modal
          title={`Save “${exporting.name}” to a file?`}
          onClose={() => setExporting(null)}
          footer={
            <>
              <button className="btn" onClick={() => setExporting(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={async () => {
                  const m = exporting;
                  setExporting(null);
                  try {
                    const f = await clickerExport(m.id, m.name);
                    if (f) notify(`Saved “${m.name}” to ${f}.`);
                  } catch (e) {
                    notify(errMsg(e));
                  }
                }}
              >
                Choose where…
              </button>
            </>
          }
        >
          <p>
            The file isn't encrypted: anyone who has it can see every key and click it holds. Don't share a recording that typed a password. Kakusei checks a file before it opens one, so a shared recording can't do more than press keys and click.
          </p>
        </Modal>
      )}
    </div>
  );
}

/** "or [10] a second": the time between clicks, typed as a rate. */
function RateBox(props: { intervalMs: number; onRate: (r: number) => void }) {
  const shown = String(Number((1000 / props.intervalMs).toFixed(2)));
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="clicker-rate">
      <span>or</span>
      <input
        type="number"
        min={0.01}
        max={1000}
        step="any"
        value={text ?? shown}
        aria-label="Clicks a second"
        onFocus={() => setText(shown)}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          const r = Number(e.target.value);
          if (r > 0 && r <= 1000) props.onRate(r);
        }}
      />
      <span>a second</span>
    </label>
  );
}

/** 点: the spots clicked in turn, each with its button and its wait after. */
function Spots(props: { draft: ClickerSettings; picking: boolean; onPick: (i: number | null) => void; set: (p: Partial<ClickerSettings>) => void }) {
  const { draft, set, picking } = props;
  const spots = draft.spots;
  const put = (next: ClickSpot[]) => set({ spots: next, inTurn: next.length > 0 && draft.inTurn });
  const change = (i: number, patch: Partial<ClickSpot>) => put(spots.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const move = (i: number, by: number) => {
    const next = [...spots];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    put(next);
  };
  return (
    <div className="clicker-spots">
      <Toggle
        checked={draft.inTurn}
        onChange={(c) => {
          set({ inTurn: c });
          // Turned on with no spots yet: point at the first one.
          if (c && !spots.length) props.onPick(null);
        }}
        label="Click spots in turn"
        help={`Up to ${SPOTS_MAX} spots, one after another, each with its own button and wait. "How many" then counts rounds.`}
      />
      {draft.inTurn && (
        <>
          <ol className="clicker-spot-list" aria-label="Spots in turn">
            {spots.map((p, i) => (
              <li key={i}>
                <span className="clicker-spot-n" aria-hidden>
                  {i + 1}
                </span>
                <span className="clicker-spot-at">
                  {p.x}, {p.y}
                </span>
                <select value={p.button} aria-label={`Button for spot ${i + 1}`} onChange={(e) => change(i, { button: e.target.value as ClickButton })}>
                  {(["left", "right", "middle"] as ClickButton[]).map((b) => (
                    <option key={b} value={b}>
                      {BUTTON_WORD[b]}
                    </option>
                  ))}
                </select>
                <label className="clicker-spot-wait">
                  then
                  <input
                    type="number"
                    min={1}
                    placeholder={String(draft.intervalMs)}
                    value={p.waitMs ?? ""}
                    aria-label={`Wait after spot ${i + 1} in milliseconds`}
                    onChange={(e) => change(i, { waitMs: e.target.value === "" ? null : Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                  />
                  ms
                </label>
                <span className="clicker-spot-actions">
                  <button type="button" className="btn small" aria-label={`Move spot ${i + 1} up`} onClick={() => move(i, -1)} disabled={i === 0}>
                    ↑
                  </button>
                  <button type="button" className="btn small" aria-label={`Move spot ${i + 1} down`} onClick={() => move(i, 1)} disabled={i === spots.length - 1}>
                    ↓
                  </button>
                  <button type="button" className="btn small" aria-label={`Pick spot ${i + 1} again`} onClick={() => props.onPick(i)} disabled={picking}>
                    Pick again
                  </button>
                  <button type="button" className="btn small" aria-label={`Remove spot ${i + 1}`} onClick={() => put(spots.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </span>
              </li>
            ))}
          </ol>
          <span className="clicker-inline">
            <button type="button" className="btn small" onClick={() => props.onPick(null)} disabled={picking || spots.length >= SPOTS_MAX}>
              {picking ? "Point at it… (3 s)" : "Add a spot"}
            </button>
            <span className="sub">An empty wait is the time between clicks.</span>
          </span>
        </>
      )}
    </div>
  );
}

const hex = (c: Rgb) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const rgbOf = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0) as Rgb;

/** A recording at a glance: a strip of marks, red for clicks, purple for keys. */
function KataStrip(props: { id: string }) {
  const [steps, setSteps] = useState<ClickStep[] | null>(null);
  useEffect(() => {
    let gone = false;
    clickerMacro(props.id)
      .then((m) => !gone && setSteps(m.steps))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [props.id]);
  const marks = useMemo(() => {
    if (!steps) return [];
    const total = steps.reduce((a, s) => a + s.wait, 0) || 1;
    let t = 0;
    const out: { at: number; kind: "click" | "key" | "scroll" | "look" }[] = [];
    for (const s of steps) {
      t += s.wait;
      if (s.t === "down") out.push({ at: t / total, kind: "click" });
      else if (s.t === "key" && s.down) out.push({ at: t / total, kind: "key" });
      else if (s.t === "scroll") out.push({ at: t / total, kind: "scroll" });
      else if (s.t === "look") out.push({ at: t / total, kind: "look" });
    }
    return out.slice(0, 400);
  }, [steps]);
  if (!marks.length) return null;
  return (
    <span className="kata-strip" aria-hidden>
      {marks.map((m, i) => (
        <i key={i} className={m.kind} style={{ left: `${(m.at * 100).toFixed(2)}%` }} />
      ))}
    </span>
  );
}

function HotkeyPicker(props: { label: string; jp: string; value: ClickHotkey; onChange: (h: ClickHotkey) => void }) {
  const v = props.value;
  return (
    <div className="clicker-hotkey">
      <span className="clicker-hotkey-jp" lang="ja" aria-hidden>
        {props.jp}
      </span>
      <span className="clicker-hotkey-label">{props.label}</span>
      {(["ctrl", "alt", "shift"] as const).map((m) => (
        <label key={m} className="clicker-mod">
          <input type="checkbox" checked={!!v[m]} onChange={(e) => props.onChange({ ...v, [m]: e.target.checked })} />
          {m === "ctrl" ? "Ctrl" : m === "alt" ? "Alt" : "Shift"}
        </label>
      ))}
      <select value={v.key} onChange={(e) => props.onChange({ ...v, key: e.target.value })} aria-label={`Key: ${props.label}`}>
        {HOTKEY_KEYS.map((k) => (
          <option key={k} value={k}>
            {k === "ScrollLock" ? "Scroll Lock" : k === "PageUp" ? "Page Up" : k === "PageDown" ? "Page Down" : k}
          </option>
        ))}
      </select>
    </div>
  );
}

function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function RobloxCard(props: { draft: ClickerSettings; st: ClickerStatus; off: boolean; set: (p: Partial<ClickerSettings>) => void }) {
  const { draft, st, set } = props;
  const r = st.roblox;
  const lit = r.on && r.open > 0;
  const every = draft.robloxEveryMin * 60_000;
  const left = r.nextInMs ?? every;
  return (
    <section className={`card clicker-card roblox-awake${lit ? " lit" : ""}`} aria-labelledby="clk-roblox">
      <h2 id="clk-roblox" className="clicker-h">
        <span lang="ja" className="clicker-kanji" aria-hidden>
          醒
        </span>
        Roblox stay-awake
      </h2>
      <p className="sub">
        Roblox disconnects you after 20 minutes without input. With this on, Kakusei notices Roblox and gives it a tiny input every few minutes, so you stay in the server while you're away from the keys.
      </p>
      <div className="awake-lantern">
        <svg viewBox="0 0 60 60" width="60" height="60" aria-hidden>
          <circle cx="30" cy="30" r="26" className="awake-ring" />
          <circle cx="30" cy="30" r="26" className="awake-arc" strokeDasharray={`${lit ? (1 - left / every) * 163.4 : 0} 163.4`} transform="rotate(-90 30 30)" />
          <text x="30" y="37" textAnchor="middle" lang="ja">
            醒
          </text>
        </svg>
        <span role="status" aria-live="polite" className="awake-status">
          {!r.on ? (
            "Off."
          ) : r.open === 0 ? (
            "On. Roblox isn't open: it starts when Roblox does."
          ) : (
            <>
              <strong>Roblox is open{r.open > 1 ? ` (${r.open} windows)` : ""}.</strong> Next nudge in {clock(left)}
              {r.nudges ? ` · ${plural(r.nudges, "nudge")} since Kakusei started` : ""}
              {r.lastNudgeAgoMs !== null ? `, the last ${Math.max(1, Math.round(r.lastNudgeAgoMs / 60_000))} min ago` : ""}.
              {r.note && <span className="sub"> {r.note}</span>}
            </>
          )}
        </span>
      </div>
      <fieldset className="clicker-fields" disabled={props.off}>
        <Toggle checked={draft.robloxAwake} onChange={(c) => set({ robloxAwake: c })} label="Keep Roblox from kicking me for being idle" help="Only RobloxPlayerBeta.exe is nudged. Nothing is sent while you're playing it yourself." />
        {draft.robloxAwake && (
          <>
            <div className="clicker-row">
              <label className="field">
                <span className="field-label">Nudge every</span>
                <select value={draft.robloxEveryMin} onChange={(e) => set({ robloxEveryMin: Number(e.target.value) })}>
                  {(EVERY.includes(draft.robloxEveryMin) ? EVERY : [...EVERY, draft.robloxEveryMin].sort((a, b) => a - b)).map((m) => (
                    <option key={m} value={m}>
                      {m} minutes
                    </option>
                  ))}
                </select>
              </label>
              <div className="field">
                <span className="field-label">How</span>
                <div className="segs" role="radiogroup" aria-label="How Roblox is nudged">
                  {(["move", "jump"] as const).map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={draft.robloxNudge === n} className={`seg ${draft.robloxNudge === n ? "active" : ""}`} onClick={() => set({ robloxNudge: n })}>
                      {n === "move" ? "A hair of mouse movement" : "A jump (Space)"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <Toggle
              checked={draft.robloxSwitch}
              onChange={(c) => set({ robloxSwitch: c })}
              label="Bring Roblox forward for a moment"
              help="When Roblox is behind another window, Kakusei waits for a 3-second pause in what you're doing (or for minute 19), brings Roblox up, nudges it and puts your window back. Off: Roblox is only nudged while it's in front."
            />
            <Toggle checked={draft.robloxNoSleep} onChange={(c) => set({ robloxNoSleep: c })} label="Keep the PC awake while Roblox is open" help="So Windows doesn't sleep and drop you. The screen can still turn off." />
          </>
        )}
      </fieldset>
      <p className="fineprint">
        Roblox's rules don't allow software that gives an unfair advantage, and some experiences kick players who stay while away. Staying in a server like this could get the account warned or banned: it's your call.
      </p>
    </section>
  );
}

function EditDialog(props: { macro: ClickMacro; onClose: () => void; onSaved: (list: ClickMacroSummary[]) => void; notify: (m: string) => void }) {
  const [m, setM] = useState<ClickMacro>(props.macro);
  const [page, setPage] = useState(0);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [looking, setLooking] = useState(false);
  const [after, setAfter] = useState(props.macro.steps.length);
  const pages = Math.max(1, Math.ceil(m.steps.length / STEP_PAGE));
  const shown = m.steps.slice(page * STEP_PAGE, (page + 1) * STEP_PAGE);
  const moves = m.steps.filter((s) => s.t === "move").length;
  const setSteps = (steps: ClickStep[]) => {
    setM({ ...m, steps });
    setPage((p) => Math.min(p, Math.max(0, Math.ceil(steps.length / STEP_PAGE) - 1)));
    setAfter((a) => Math.min(a, steps.length));
  };
  const change = (n: number, patch: Partial<ClickStep>) => setSteps(m.steps.map((x, j) => (j === n ? ({ ...x, ...patch } as ClickStep) : x)));
  /** 待: point at a spot in the game; the recording waits there for its colour. */
  const addLook = async () => {
    setLooking(true);
    setErr("");
    try {
      const { at, rgb } = await clickerColourSpot(5);
      const pos = Math.min(Math.max(0, after), m.steps.length);
      const step: ClickStep = { t: "look", x: at.x, y: at.y, rgb, gone: false, max: 10_000, go: false, wait: 0 };
      const steps = [...m.steps.slice(0, pos), step, ...m.steps.slice(pos)];
      setM({ ...m, steps });
      setPage(Math.floor(pos / STEP_PAGE));
      setAfter(pos + 1);
      props.notify(`Step ${pos + 1} waits for the colour at ${at.x}, ${at.y}.`);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setLooking(false);
    }
  };
  const save = async () => {
    setSaving(true);
    try {
      const list = await clickerSaveMacro(m);
      props.onSaved(list);
      props.notify(`Saved “${m.name.trim()}”: ${plural(m.steps.length, "step")}.`);
      props.onClose();
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title={`Edit “${props.macro.name}”`}
      wide
      busy={saving}
      onClose={props.onClose}
      className="clicker-edit"
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={saving}>
            Save
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Name</span>
        <input value={m.name} maxLength={60} onChange={(e) => setM({ ...m, name: e.target.value })} data-autofocus />
      </label>
      <p className="sub">
        {plural(m.steps.length, "step")}, {span(m.steps.reduce((a, s) => a + s.wait, 0))} long. Each wait is the time since the step before, in milliseconds.
      </p>
      <div className="clicker-actions">
        <button className="btn small" onClick={() => setSteps(m.steps.filter((s) => s.t !== "move"))} disabled={moves === 0 || m.steps.length === moves}>
          Remove all {plural(moves, "mouse move")}
        </button>
        <button className="btn small" onClick={() => setSteps(m.steps.map((s) => ({ ...s, wait: Math.round(s.wait / 2) })))}>
          Halve every wait
        </button>
      </div>
      <div className="clicker-actions clicker-look-add">
        <button className="btn small" onClick={addLook} disabled={looking || saving}>
          <span lang="ja" aria-hidden className="clicker-look-seal">
            待
          </span>{" "}
          {looking ? "Point at the spot in your game… (5 s)" : "Wait for a colour…"}
        </button>
        <label className="clicker-inline sub">
          after step
          <input type="number" min={0} max={m.steps.length} value={after} onChange={(e) => setAfter(Math.min(m.steps.length, Math.max(0, Math.floor(Number(e.target.value) || 0))))} aria-label="Put the colour wait after step" />
          <span>(0 = first)</span>
        </label>
      </div>
      <p className="sub">A colour wait holds the recording until a spot in the game turns a colour (a button lights up, a bar fills), or stops showing it. It waits in real time, whatever the play speed.</p>
      {err && (
        <p className="clicker-err" role="alert">
          {err}
        </p>
      )}
      <ol className="clicker-steps" aria-label="Steps">
        {shown.map((s, i) => {
          const n = page * STEP_PAGE + i;
          return (
            <li key={n} className={`step-${s.t}`}>
              <span className="clicker-step-n">{(n + 1).toLocaleString()}</span>
              <span className="clicker-step-what">
                {s.t === "look" ? (
                  <span className="clicker-look">
                    <input type="color" value={hex(s.rgb)} onChange={(e) => change(n, { rgb: rgbOf(e.target.value) })} aria-label={`Colour for step ${n + 1}`} />
                    <span>
                      at {s.x}, {s.y}:
                    </span>
                    <select value={s.gone ? "gone" : "shows"} onChange={(e) => change(n, { gone: e.target.value === "gone" })} aria-label={`What step ${n + 1} waits for`}>
                      <option value="shows">wait until it shows</option>
                      <option value="gone">wait until it's gone</option>
                    </select>
                    <label>
                      at most
                      <input type="number" min={0.1} max={3600} step={0.1} value={s.max / 1000} onChange={(e) => change(n, { max: Math.round((Number(e.target.value) || 0) * 1000) })} aria-label={`Most seconds step ${n + 1} waits`} />s,
                    </label>
                    <select value={s.go ? "go" : "stop"} onChange={(e) => change(n, { go: e.target.value === "go" })} aria-label={`If step ${n + 1} never sees it`}>
                      <option value="stop">else stop</option>
                      <option value="go">else go on</option>
                    </select>
                  </span>
                ) : (
                  stepWords(s)
                )}
              </span>
              <label className="clicker-step-wait">
                after
                <input
                  type="number"
                  min={0}
                  max={3_600_000}
                  value={s.wait}
                  aria-label={`Wait before step ${n + 1}`}
                  onChange={(e) => setSteps(m.steps.map((x, j) => (j === n ? { ...x, wait: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : x)))}
                />
                ms
              </label>
              <button className="btn small" aria-label={`Remove step ${n + 1}`} onClick={() => setSteps(m.steps.filter((_, j) => j !== n))} disabled={m.steps.length === 1}>
                ✕
              </button>
            </li>
          );
        })}
      </ol>
      {pages > 1 && (
        <div className="clicker-actions">
          <button className="btn small" onClick={() => setPage(page - 1)} disabled={page === 0}>
            Earlier
          </button>
          <span className="sub">
            Steps {(page * STEP_PAGE + 1).toLocaleString()}–{Math.min(m.steps.length, (page + 1) * STEP_PAGE).toLocaleString()} of {m.steps.length.toLocaleString()}
          </span>
          <button className="btn small" onClick={() => setPage(page + 1)} disabled={page >= pages - 1}>
            Later
          </button>
        </div>
      )}
    </Modal>
  );
}
