// Kakusei's music player: one <audio> for the whole app, so the music keeps
// playing from page to page. Media keys and Windows' media controls work
// through the page's media session, and game windows get a Music menu
// (`musicNow` tells them the song; their picks come back as commands).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { musicNow, onMusicCommand, trackUrl } from "./api";
import type { Track } from "./types";

export type Repeat = "off" | "all" | "one";

export interface PlayerState {
  queue: Track[];
  /** Where in `queue` the song is (-1: nothing). */
  index: number;
  playing: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: Repeat;
  /** 0–1 */
  volume: number;
  muted: boolean;
  /** What the queue came from ("All songs", a playlist's name). */
  from: string;
}

export interface Player extends PlayerState {
  track: Track | null;
  play: (tracks: Track[], start: number, from: string, shuffle?: boolean) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (secs: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  stop: () => void;
}

const PREFS = "kakusei.player";

function loadPrefs(): Pick<PlayerState, "shuffle" | "repeat" | "volume" | "muted"> {
  const d = { shuffle: false, repeat: "off" as Repeat, volume: 0.8, muted: false };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? "{}");
    return {
      shuffle: typeof p.shuffle === "boolean" ? p.shuffle : d.shuffle,
      repeat: ["off", "all", "one"].includes(p.repeat) ? p.repeat : d.repeat,
      volume: typeof p.volume === "number" ? Math.min(1, Math.max(0, p.volume)) : d.volume,
      muted: typeof p.muted === "boolean" ? p.muted : d.muted,
    };
  } catch {
    return d;
  }
}

/** An order to play `n` songs in, starting with `first`. */
function order(n: number, first: number, shuffle: boolean): number[] {
  const rest = Array.from({ length: n }, (_, i) => i).filter((i) => i !== first);
  if (shuffle) {
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
  }
  return first >= 0 ? [first, ...rest] : rest;
}

export function usePlayerState(notify: (msg: string) => void): Player {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [s, setS] = useState<PlayerState>(() => ({ queue: [], index: -1, playing: false, position: 0, duration: 0, from: "", ...loadPrefs() }));
  /** The order songs play in (indexes into the queue), and where in it we are. */
  const plan = useRef<{ order: number[]; at: number }>({ order: [], at: 0 });
  const st = useRef(s);
  st.current = s;

  const el = useCallback(() => {
    if (!audio.current) {
      const a = new Audio();
      a.preload = "auto";
      audio.current = a;
    }
    return audio.current;
  }, []);

  const load = useCallback(
    (index: number, autoplay: boolean) => {
      const a = el();
      const t = st.current.queue[index];
      if (!t) return;
      a.src = trackUrl(t.path);
      a.currentTime = 0;
      setS((p) => ({ ...p, index, position: 0, duration: t.secs }));
      if (autoplay) a.play().catch(() => {});
    },
    [el],
  );

  /** Moves `step` songs on in the plan; false at the end with repeat off. */
  const move = useCallback(
    (step: 1 | -1, autoplay: boolean): boolean => {
      const p = plan.current;
      const n = p.order.length;
      if (!n) return false;
      let at = p.at + step;
      if (at >= n || at < 0) {
        if (st.current.repeat !== "all" && step === 1) return false;
        at = (at + n) % n;
      }
      p.at = at;
      load(p.order[at], autoplay);
      return true;
    },
    [load],
  );

  const play = useCallback(
    (tracks: Track[], start: number, from: string, shuffle?: boolean) => {
      if (!tracks.length) return;
      const sh = shuffle ?? st.current.shuffle;
      const first = shuffle && start < 0 ? Math.floor(Math.random() * tracks.length) : Math.max(0, start);
      plan.current = { order: order(tracks.length, first, sh), at: 0 };
      st.current = { ...st.current, queue: tracks, shuffle: sh, from };
      setS((p) => ({ ...p, queue: tracks, shuffle: sh, from }));
      load(first, true);
    },
    [load],
  );

  const toggle = useCallback(() => {
    const a = el();
    if (st.current.index < 0) return;
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  }, [el]);

  const next = useCallback(() => {
    if (!move(1, true)) {
      el().pause();
      plan.current.at = 0;
      load(plan.current.order[0], false);
    }
  }, [el, load, move]);

  const previous = useCallback(() => {
    const a = el();
    // A few seconds in, Previous starts the song again.
    if (a.currentTime > 3) a.currentTime = 0;
    else if (!move(-1, !a.paused)) a.currentTime = 0;
  }, [el, move]);

  const seek = useCallback((secs: number) => {
    const a = el();
    a.currentTime = secs;
    setS((p) => ({ ...p, position: secs }));
  }, [el]);

  const setVolume = useCallback((v: number) => setS((p) => ({ ...p, volume: Math.min(1, Math.max(0, v)), muted: false })), []);
  const toggleMute = useCallback(() => setS((p) => ({ ...p, muted: !p.muted })), []);
  const toggleShuffle = useCallback(() => {
    const sh = !st.current.shuffle;
    // The song playing stays; the rest are put in a new order.
    plan.current = { order: order(st.current.queue.length, st.current.index, sh), at: 0 };
    setS((p) => ({ ...p, shuffle: sh }));
  }, []);
  const cycleRepeat = useCallback(() => setS((p) => ({ ...p, repeat: p.repeat === "off" ? "all" : p.repeat === "all" ? "one" : "off" })), []);
  const stop = useCallback(() => {
    const a = el();
    a.pause();
    a.removeAttribute("src");
    a.load();
    plan.current = { order: [], at: 0 };
    setS((p) => ({ ...p, queue: [], index: -1, playing: false, position: 0, duration: 0, from: "" }));
  }, [el]);

  // The audio element's events.
  useEffect(() => {
    const a = el();
    const onTime = () => setS((p) => (Math.abs(p.position - a.currentTime) >= 0.25 ? { ...p, position: a.currentTime } : p));
    const onMeta = () => setS((p) => ({ ...p, duration: Number.isFinite(a.duration) ? a.duration : p.duration }));
    const onPlay = () => setS((p) => ({ ...p, playing: true }));
    const onPause = () => setS((p) => ({ ...p, playing: false }));
    const onEnded = () => {
      if (st.current.repeat === "one") {
        a.currentTime = 0;
        a.play().catch(() => {});
      } else if (!move(1, true)) {
        plan.current.at = 0;
        load(plan.current.order[0], false);
      }
    };
    const onError = () => {
      const t = st.current.queue[st.current.index];
      if (!t || !a.getAttribute("src")) return;
      notify(`Couldn't play "${t.title}": the file isn't there any more, or Windows can't play it.`);
      const left = plan.current.order.length - plan.current.at - 1;
      if (left > 0) move(1, true);
    };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onEnded);
    a.addEventListener("error", onError);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onEnded);
      a.removeEventListener("error", onError);
    };
  }, [el, load, move, notify]);

  useEffect(() => {
    const a = el();
    a.volume = s.volume;
    a.muted = s.muted;
    try {
      localStorage.setItem(PREFS, JSON.stringify({ shuffle: s.shuffle, repeat: s.repeat, volume: s.volume, muted: s.muted }));
    } catch {
      // Not remembered this time.
    }
  }, [el, s.volume, s.muted, s.shuffle, s.repeat]);

  const track = s.index >= 0 ? (s.queue[s.index] ?? null) : null;

  // Windows' media controls and the keyboard's media keys.
  useEffect(() => {
    const ms = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
    if (!ms) return;
    ms.metadata = track ? new MediaMetadata({ title: track.title, artist: track.artist, album: track.album }) : null;
    ms.playbackState = track ? (s.playing ? "playing" : "paused") : "none";
  }, [track, s.playing]);
  useEffect(() => {
    const ms = typeof navigator !== "undefined" ? navigator.mediaSession : undefined;
    if (!ms) return;
    const set = (a: MediaSessionAction, f: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(a, f);
      } catch {
        // Not every action is there everywhere.
      }
    };
    set("play", () => el().play().catch(() => {}));
    set("pause", () => el().pause());
    set("nexttrack", next);
    set("previoustrack", previous);
    return () => ["play", "pause", "nexttrack", "previoustrack"].forEach((a) => set(a as MediaSessionAction, null));
  }, [el, next, previous]);

  // Game windows: their Music menu shows the song and controls the player.
  useEffect(() => {
    musicNow(track ? (track.artist ? `${track.title} – ${track.artist}` : track.title) : null, s.playing).catch(() => {});
  }, [track, s.playing]);
  useEffect(() => {
    let off: (() => void) | undefined;
    let gone = false;
    onMusicCommand((cmd) => (cmd === "next" ? next() : cmd === "previous" ? previous() : toggle())).then((f) => (gone ? f() : (off = f)));
    return () => {
      gone = true;
      off?.();
    };
  }, [next, previous, toggle]);

  return useMemo(
    () => ({ ...s, track, play, toggle, next, previous, seek, setVolume, toggleMute, toggleShuffle, cycleRepeat, stop }),
    [s, track, play, toggle, next, previous, seek, setVolume, toggleMute, toggleShuffle, cycleRepeat, stop],
  );
}

export const PlayerContext = createContext<Player | null>(null);

export function usePlayer(): Player {
  const p = useContext(PlayerContext);
  if (!p) throw new Error("usePlayer outside PlayerContext");
  return p;
}

/** 3:07 */
export function clock(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) secs = 0;
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
