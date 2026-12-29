import { useCallback, useEffect, useRef, useState } from "react";
import { boxPickWait, clickerBoxReady, clickerBoxSet, clickerBoxView } from "../api";
import type { BoxPickWhat, BoxView, ClickRect } from "../types";
import { BOX_MIN } from "./rules";

// The see-through window over every screen (since 0.35.1): drag a box over where
// the game shows what a spin gave, or its rarity; click the spin button; or just
// see the boxes. Esc or a right-click lets it go. Kakusei's window comes back after.
// Since 0.35.2 it can count down first while clicks go through to the game, so the
// game can be brought up, and "Not yet" gives that time again.

const HINT: Record<BoxPickWhat, string> = {
  name: "Drag a box over where the game shows what you got.",
  rarity: "Drag a box over where the game shows its rarity.",
  spot: "Click the game's spin button.",
  show: "The auto-spin boxes. Click anywhere to close.",
};

/** Seconds "Not yet" gives to bring the game up. */
export const NOT_YET = 5;

type Pt = { x: number; y: number };

export function BoxPick(props: { what: BoxPickWhat; wait?: number }) {
  const { what } = props;
  const [view, setView] = useState<BoxView | null>(null);
  const [from, setFrom] = useState<Pt | null>(null);
  const [to, setTo] = useState<Pt | null>(null);
  const [note, setNote] = useState("");
  const [done, setDone] = useState(false);
  // Seconds left while clicks go through to the game; 0 when it's taking them.
  const [left, setLeft] = useState(() => (what === "show" ? 0 : (props.wait ?? boxPickWait())));
  const sent = useRef(false);
  const frame = useRef(0);
  const next = useRef<Pt | null>(null);

  useEffect(() => {
    document.documentElement.classList.add("boxpick-doc");
    clickerBoxView()
      .then(setView)
      .catch(() => {});
  }, []);

  // Once drawn, show the window (it opens hidden, so there's no blank switch-over),
  // and at the end of the countdown take the clicks.
  const waiting = left > 0;
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      clickerBoxReady(!waiting).catch(() => {});
    });
    return () => cancelAnimationFrame(id);
  }, [waiting]);

  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [left, waiting]);

  const send = useCallback(
    (rect: ClickRect | null) => {
      if (sent.current) return;
      sent.current = true;
      setDone(true);
      clickerBoxSet(what, rect).catch(() => {});
      if (rect) setNote(what === "spot" ? `Spin button at ${Math.round(rect.x)}, ${Math.round(rect.y)}.` : "Box saved.");
      else setNote("Let go: nothing changed.");
    },
    [what],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") send(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [send]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const notYet = () => {
    setFrom(null);
    setTo(null);
    setNote("");
    setLeft(NOT_YET);
  };

  const box = from && to ? { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) } : null;
  const small = !!box && (box.w < BOX_MIN || box.h < BOX_MIN);

  return (
    <div
      className={`boxpick boxpick-for-${what}${waiting ? " waiting" : ""}`}
      role="application"
      aria-label={waiting ? `Bring up the game: ${left}` : HINT[what]}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!waiting) send(null);
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || sent.current || waiting) return;
        if ((e.target as HTMLElement).closest("button")) return;
        if (what === "show") return send(null);
        if (what === "spot") return send({ x: e.clientX, y: e.clientY, w: 0, h: 0 });
        e.currentTarget.setPointerCapture?.(e.pointerId);
        setFrom({ x: e.clientX, y: e.clientY });
        setTo({ x: e.clientX, y: e.clientY });
      }}
      onPointerMove={(e) => {
        if (!from || sent.current) return;
        // One update a frame, however fast the mouse sends them.
        next.current = { x: e.clientX, y: e.clientY };
        if (frame.current) return;
        frame.current = requestAnimationFrame(() => {
          frame.current = 0;
          if (next.current) setTo(next.current);
        });
      }}
      onPointerUp={(e) => {
        if (!from || sent.current) return;
        const r = { x: Math.min(from.x, e.clientX), y: Math.min(from.y, e.clientY), w: Math.abs(e.clientX - from.x), h: Math.abs(e.clientY - from.y) };
        if (r.w < BOX_MIN || r.h < BOX_MIN) {
          setNote(`Too small: drag a box at least ${BOX_MIN} pixels each way, around the whole word.`);
          setFrom(null);
          setTo(null);
          return;
        }
        send(r);
      }}
    >
      <div className="boxpick-hint">
        {waiting ? (
          <span className="boxpick-count" aria-hidden>
            {left}
          </span>
        ) : (
          <span className="boxpick-seal" lang="ja" aria-hidden>
            回
          </span>
        )}
        <span role="status" aria-live="polite">
          {waiting ? `Bring up the game now: clicks go through to it. Drawing starts in ${left}…` : note || HINT[what]}
        </span>
        {!waiting && !done && what !== "show" && (
          <button type="button" className="boxpick-wait" onClick={notYet} title={`Lets clicks through to the game for ${NOT_YET} seconds`}>
            Not yet ({NOT_YET} s)
          </button>
        )}
        {!waiting && <span className="boxpick-esc">Esc or right-click to let go</span>}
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
