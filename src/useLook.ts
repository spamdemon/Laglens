// Kakusei's look as the app uses it: put on the page at once (from the last
// look this PC saw, so there's no flash at start), then read from the app and
// saved a moment after each change.
import { useCallback, useEffect, useRef, useState } from "react";
import { looksSave, looksStatus } from "./api";
import { DEFAULT_LOOK, applyLook } from "./looks";
import { errMsg } from "./format";
import type { Look, LooksStatus } from "./types";

const CACHE = "kakusei.look";
/** How long after the last change a look is saved (sliders send many). */
const SAVE_AFTER_MS = 350;

function cached(): LooksStatus {
  try {
    const raw = localStorage.getItem(CACHE);
    if (raw) {
      const s = JSON.parse(raw) as LooksStatus;
      if (s && s.look && typeof s.look.theme === "string") return { look: { ...DEFAULT_LOOK, ...s.look }, wallpaperPath: s.wallpaperPath ?? null, recent: s.recent ?? [] };
    }
  } catch {
    // Not there or not readable: Kakusei's own look until the app answers.
  }
  return { look: { ...DEFAULT_LOOK }, wallpaperPath: null, recent: [] };
}

function remember(s: LooksStatus) {
  try {
    localStorage.setItem(CACHE, JSON.stringify(s));
  } catch {
    // Storage can be off; the look is still saved in the app.
  }
}

/** Puts the last look on the page before Kakusei draws anything. */
export function applyCachedLook(): void {
  applyLook(cached().look);
}

export interface LookState {
  status: LooksStatus;
  /** Shows `look` now and saves it a moment later. */
  change: (look: Look) => void;
  /** Takes what the app answered (after a reset, import or new wallpaper). */
  put: (s: LooksStatus) => void;
}

export function useLook(notify: (msg: string) => void): LookState {
  const [status, setStatus] = useState<LooksStatus>(cached);
  const timer = useRef<number | undefined>(undefined);
  /** Counts changes, so an older save's answer doesn't undo a newer change. */
  const seq = useRef(0);

  const put = useCallback((s: LooksStatus) => {
    seq.current++;
    window.clearTimeout(timer.current);
    setStatus(s);
    applyLook(s.look);
    remember(s);
  }, []);

  useEffect(() => {
    looksStatus().then(put).catch((e) => console.warn("Couldn't read the look:", e));
  }, [put]);

  const change = useCallback(
    (look: Look) => {
      const mine = ++seq.current;
      setStatus((s) => {
        const next = { ...s, look };
        remember(next);
        return next;
      });
      applyLook(look);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        looksSave(look)
          .then((s) => {
            if (seq.current === mine) put(s);
          })
          .catch((e) => notify(`Couldn't save the look: ${errMsg(e)}`));
      }, SAVE_AFTER_MS);
    },
    [notify, put],
  );

  return { status, change, put };
}
