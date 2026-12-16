import { useEffect, useRef, useState } from "react";
import { isDesktop, retroOpenGames, wallpaperUrl } from "../api";
import { THEMES } from "../looks";
import type { Look } from "../types";
import { makeScene } from "./scenes";

/** Frames a second for a live wallpaper: Kakusei in front, and behind other windows. */
const FPS_FRONT = 30;
const FPS_BEHIND = 10;
/** A still wallpaper is drawn at this moment of its scene. */
export const STILL_AT = 14.2;

/**
 * Why a moving wallpaper stands still right now, if it does: motion is off,
 * Windows asks for less motion, Kakusei is hidden or minimized, a game is
 * open in Kakusei's window, or the PC is on battery (the last two as the look
 * says).
 */
export function useStill(look: Look): string | null {
  const [hidden, setHidden] = useState(typeof document !== "undefined" && document.hidden);
  const [reduced, setReduced] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [gameOpen, setGameOpen] = useState(false);
  const [onBattery, setOnBattery] = useState(false);
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    const vis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", vis);
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const rm = () => setReduced(mq.matches);
    mq.addEventListener("change", rm);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      mq.removeEventListener("change", rm);
    };
  }, []);

  useEffect(() => {
    if (!isDesktop) return;
    let off: (() => void) | undefined;
    let gone = false;
    import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const w = getCurrentWindow();
      const check = () => w.isMinimized().then((m) => !gone && setMinimized(m)).catch(() => {});
      off = await w.onResized(check);
      check();
    });
    return () => {
      gone = true;
      off?.();
    };
  }, []);

  useEffect(() => {
    if (!look.pauseInGame || !isDesktop) {
      setGameOpen(false);
      return;
    }
    let gone = false;
    const poll = () => retroOpenGames().then((g) => !gone && setGameOpen(g.length > 0)).catch(() => {});
    poll();
    const id = setInterval(poll, 5000);
    return () => {
      gone = true;
      clearInterval(id);
    };
  }, [look.pauseInGame]);

  useEffect(() => {
    if (!look.pauseOnBattery) {
      setOnBattery(false);
      return;
    }
    type Battery = EventTarget & { charging: boolean };
    const nav = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    if (!nav.getBattery) return;
    let bat: Battery | null = null;
    const update = () => bat && setOnBattery(!bat.charging);
    nav.getBattery().then((b) => {
      bat = b;
      update();
      b.addEventListener("chargingchange", update);
    }).catch(() => {});
    return () => bat?.removeEventListener("chargingchange", update);
  }, [look.pauseOnBattery]);

  if (!look.motion) return "Motion is off";
  if (reduced) return "Windows asks for less motion (Settings → Accessibility → Visual effects)";
  if (hidden || minimized) return "Kakusei isn't on screen";
  if (look.pauseInGame && gameOpen) return "A game is open in Kakusei's window";
  if (look.pauseOnBattery && onBattery) return "The PC is on battery";
  return null;
}

/** The wallpaper behind Kakusei's panels: a live scene, the user's own picture or video, or nothing. */
export function Wallpaper(props: { look: Look; path: string | null; still: string | null }) {
  const { look, path, still } = props;
  if (look.wallpaper === "none") return null;
  const blur = look.blur ? { filter: `blur(${look.blur}px)`, transform: "scale(1.06)" } : undefined;
  return (
    <div className="wallpaper" aria-hidden data-still={still ? "" : undefined}>
      <div className="wallpaper-layer" style={blur}>
        {look.wallpaper === "live" && <LiveScene look={look} still={!!still} />}
        {look.wallpaper === "picture" && path && <img src={wallpaperUrl(path)} alt="" draggable={false} />}
        {look.wallpaper === "video" && path && <WallVideo src={wallpaperUrl(path)} still={!!still} />}
      </div>
      <div className="wallpaper-dim" style={{ background: `color-mix(in srgb, var(--bg) ${look.dim}%, transparent)` }} />
    </div>
  );
}

function WallVideo(props: { src: string; still: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (props.still) v.pause();
    else v.play().catch(() => {});
  }, [props.still, props.src]);
  return <video ref={ref} src={props.src} muted loop playsInline autoPlay={!props.still} />;
}

function LiveScene(props: { look: Look; still: boolean }) {
  const { look, still } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const bg = (THEMES[look.theme] ?? THEMES.kakusei).bg;

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d", { alpha: false });
    if (!cv || !ctx) return;
    let scene = makeScene(look.scene, { bg, accent: look.accent, accent2: look.accent2 }, 1, 1);
    let raf = 0;
    let last = 0;
    let shownAt = STILL_AT;
    const start = performance.now() / 1000 - STILL_AT;
    const size = () => {
      // Drawn at no more than 1.25× the screen's pixels: a wallpaper doesn't need them all.
      const scale = Math.min(window.devicePixelRatio || 1, 1.25);
      const w = Math.max(1, Math.round(window.innerWidth * scale));
      const h = Math.max(1, Math.round(window.innerHeight * scale));
      cv.width = w;
      cv.height = h;
      scene = makeScene(look.scene, { bg, accent: look.accent, accent2: look.accent2 }, w, h);
      scene.draw(ctx, shownAt);
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const fps = document.hasFocus() ? FPS_FRONT : FPS_BEHIND;
      if (now - last < 1000 / fps - 2) return;
      last = now;
      shownAt = now / 1000 - start;
      scene.draw(ctx, shownAt);
    };
    size();
    window.addEventListener("resize", size);
    if (!still) raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
    };
  }, [look.scene, look.accent, look.accent2, bg, still]);

  return <canvas ref={canvas} />;
}

/** A small still of a live wallpaper, for the Looks page: fills its box, drawn at the box's size. */
export function ScenePreview(props: { scene: Look["scene"]; bg: string; accent: string; accent2: string }) {
  const { scene, bg, accent, accent2 } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d", { alpha: false });
    if (!cv || !ctx) return;
    const draw = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(cv.clientWidth * scale));
      const h = Math.max(1, Math.round(cv.clientHeight * scale));
      if (cv.width === w && cv.height === h && cv.dataset.drawn === `${scene}${bg}${accent}${accent2}`) return;
      cv.width = w;
      cv.height = h;
      cv.dataset.drawn = `${scene}${bg}${accent}${accent2}`;
      makeScene(scene, { bg, accent, accent2 }, w, h).draw(ctx, STILL_AT);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [scene, bg, accent, accent2]);
  return <canvas ref={canvas} className="scene-preview" aria-hidden />;
}
