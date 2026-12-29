import { useEffect, useState } from "react";
import { clickerBar, clickerClick, clickerLoad, clickerPlay, clickerRecord, clickerSpin, clickerStop, onClicker } from "../api";
import { errMsg } from "../format";
import type { ClickerSettings, ClickerStatus } from "../types";
import { hotkeyLabel, nowLine, spinReady } from "./rules";

// The tiny bar (小窓): a strip that stays on top of the game, showing what runs
// with a Stop button. Drag it by its seal. It can't be hidden while recording.

export function ClickBar() {
  const [st, setSt] = useState<ClickerStatus | null>(null);
  const [s, setS] = useState<ClickerSettings | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    document.documentElement.classList.add("clickbar-doc");
    clickerLoad()
      .then((a) => {
        setSt(a.status);
        setS(a.settings);
      })
      .catch((e) => setErr(errMsg(e)));
    let off: (() => void) | undefined;
    let gone = false;
    let was = "";
    onClicker((x) => {
      setSt(x);
      setErr("");
      // The chosen recording can change when one is saved, and what the clicker presses when it starts.
      if (x.mode !== was) clickerLoad().then((a) => setS(a.settings)).catch(() => {});
      was = x.mode;
    }).then((f) => (gone ? f() : (off = f)));
    return () => {
      gone = true;
      off?.();
    };
  }, []);

  const go = (op: () => Promise<ClickerStatus>) =>
    op()
      .then(setSt)
      .catch((e) => setErr(errMsg(e)));

  if (!st) return <div className="clickbar" />;
  const idle = st.mode === "idle";
  const key = (k: "click" | "record" | "play" | "spin" | "stop") => (s?.hotkeysOn ? hotkeyLabel(s.hotkeys[k]) : "");
  return (
    <div className={`clickbar mode-${st.mode}`}>
      <span className="clickbar-seal" data-tauri-drag-region lang="ja" title="Drag to move">
        連
      </span>
      <span className="clickbar-lamp" aria-hidden />
      <span className="clickbar-text" role="status" aria-live="polite" data-tauri-drag-region>
        {err || (idle ? st.message ?? "Ready." : nowLine(st, s ?? undefined))}
      </span>
      {idle ? (
        <>
          <button className="clickbar-btn" onClick={() => go(clickerClick)} title={`Start clicking ${key("click")}`}>
            連打
          </button>
          <button className="clickbar-btn rec" onClick={() => go(clickerRecord)} title={`Record ${key("record")}`}>
            ●
          </button>
          <button className="clickbar-btn" onClick={() => go(() => clickerPlay())} disabled={!s?.current} title={`Play ${key("play")}`}>
            ▶
          </button>
          <button className="clickbar-btn spin" lang="ja" onClick={() => go(clickerSpin)} disabled={!s || !!spinReady(s.spin)} title={`Auto-spin ${key("spin")}`} aria-label="Start auto-spin">
            回
          </button>
          <button className="clickbar-btn ghost" onClick={() => clickerBar(false).catch((e) => setErr(errMsg(e)))} title="Hide the bar" aria-label="Hide the bar">
            ✕
          </button>
        </>
      ) : (
        <button className="clickbar-btn stop" onClick={() => go(clickerStop)} title={`Stop ${key("stop")}`}>
          ■ Stop
        </button>
      )}
    </div>
  );
}
