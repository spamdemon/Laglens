import { useEffect, useRef, useState } from "react";
import { clickerBoxSet, clickerBoxView } from "../api";
import type { BoxPickWhat, BoxView, ClickRect } from "../types";
import { BOX_MIN } from "./rules";

// The see-through window over every screen (since 0.35.1): drag a box over where
// the game shows what a spin gave, or its rarity; click the spin button; or just
// see the boxes. Esc or a right-click lets it go. Kakusei's window comes back after.

const HINT: Record<BoxPickWhat, string> = {
  name: "Drag a box over where the game shows what you got.",
  rarity: "Drag a box over where the game shows its rarity.",
  spot: "Click the game's spin button.",
  show: "The auto-spin boxes. Click anywhere to close.",
};

export function BoxPick(props: { what: BoxPickWhat }) {
  const { what } = props;
  const [view, setView] = useState<BoxView | null>(null);
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);
  const [to, setTo] = useState<{ x: number; y: number } | null>(null);
  const [note, setNote] = useState("");
  const sent = useRef(false);

  useEffect(() => {
    document.documentElement.classList.add("boxpick-doc");
    clickerBoxView()
      .then(setView)
      .catch(() => {});
  }, []);

  const send = (rect: ClickRect | null) => {
    if (sent.current) return;
    sent.current = true;
    clickerBoxSet(what, rect).catch(() => {});
    if (rect) setNote(what === "spot" ? `Spin button at ${Math.round(rect.x)}, ${Math.round(rect.y)}.` : "Box saved.");
    else setNote("Let go: nothing changed.");
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") send(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const box = from && to ? { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) } : null;
  const small = !!box && (box.w < BOX_MIN || box.h < BOX_MIN);

  return (
    <div
      className={`boxpick boxpick-for-${what}`}
      role="application"
      aria-label={HINT[what]}
      onContextMenu={(e) => {
        e.preventDefault();
        send(null);
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || sent.current) return;
        if (what === "show") return send(null);
        if (what === "spot") return send({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        setFrom({ x: e.clientX, y: e.clientY });
        setTo({ x: e.clientX, y: e.clientY });
      }}
      onPointerMove={(e) => {
        if (from && !sent.current) setTo({ x: e.clientX, y: e.clientY });
      }}
      onPointerUp={() => {
        if (!box || sent.current) return;
        if (small) {
          setNote(`Too small: drag a box at least ${BOX_MIN} pixels each way, around the whole word.`);
          setFrom(null);
          setTo(null);
          return;
        }
        send(box);
      }}
    >
      <div className="boxpick-hint">
        <span className="boxpick-seal" lang="ja" aria-hidden>
          回
        </span>
        <span role="status" aria-live="polite">
          {note || HINT[what]}
        </span>
        <span className="boxpick-esc">Esc or right-click to let go</span>
      </div>
      {/* The saved boxes, faint, so a new one can be drawn over the old. */}
      {view?.name && <div className={`boxpick-box name${what === "name" ? " old" : ""}`} style={place(view.name)}><span>Result</span></div>}
      {view?.rarity && <div className={`boxpick-box rarity${what === "rarity" ? " old" : ""}`} style={place(view.rarity)}><span>Rarity</span></div>}
      {view?.spot && <div className={`boxpick-spot${what === "spot" ? " old" : ""}`} style={{ left: view.spot.x, top: view.spot.y }} title="Spin button" />}
      {box && <div className={`boxpick-box drawing${small ? " small" : ""}`} style={place(box)} />}
    </div>
  );
}

const place = (r: ClickRect) => ({ left: r.x, top: r.y, width: r.w, height: r.h });
