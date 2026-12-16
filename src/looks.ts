// Kakusei's themes and how a look is put on the page: CSS variables on <html>
// for the colours, and data attributes for corners, compact spacing and
// whether there's a wallpaper behind the panels. The themes, their colours and
// the live wallpapers are Kakusei's own.
import type { Corners, Look, SceneId, ThemeId } from "./types";

export interface Theme {
  name: string;
  /** What it looks like, in a few words. */
  blurb: string;
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  border: string;
  border2: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  accent2: string;
  /** The live wallpaper and corners it starts with. */
  scene: SceneId;
  corners: Corners;
}

export const THEMES: Record<ThemeId, Theme> = {
  kakusei: {
    name: "Kakusei",
    blurb: "Kakusei's own: mint and blue, with an aurora over the night.",
    bg: "#0a0d13", surface: "#11161f", surface2: "#161d29", surface3: "#1d2635", border: "#212a3a", border2: "#2c3850",
    text: "#e7ecf3", muted: "#8d99ad", faint: "#5d6880", accent: "#4fe3b8", accent2: "#38a8ff", scene: "aurora", corners: "round",
  },
  neon: {
    name: "Neon",
    blurb: "High-tech: cyan and magenta, a glowing grid to the horizon.",
    bg: "#07060f", surface: "#0f0d1d", surface2: "#151229", surface3: "#1d1938", border: "#261f45", border2: "#3a2f66",
    text: "#ecebff", muted: "#9a97c4", faint: "#625e8f", accent: "#00e5ff", accent2: "#ff2bd6", scene: "grid", corners: "bevel",
  },
  sakura: {
    name: "Sakura",
    blurb: "Anime-style: pink and lavender, petals falling under the moon.",
    bg: "#110a12", surface: "#1a111c", surface2: "#221626", surface3: "#2b1c30", border: "#33223a", border2: "#4a3052",
    text: "#fbeef6", muted: "#c3a3b8", faint: "#8a6c80", accent: "#ff8fc7", accent2: "#b48cff", scene: "petals", corners: "round",
  },
  awakening: {
    name: "Awakening",
    blurb: "Anime power-up: gold and flame, an aura rising with embers.",
    bg: "#0e0806", surface: "#180f0b", surface2: "#21150f", surface3: "#2b1c14", border: "#36231a", border2: "#4d3224",
    text: "#fff3e6", muted: "#c9a58a", faint: "#8c6c58", accent: "#ffb020", accent2: "#ff4d2e", scene: "aura", corners: "bevel",
  },
  midnight: {
    name: "Midnight",
    blurb: "Calm: soft blue and violet, stars drifting by.",
    bg: "#05070d", surface: "#0c1019", surface2: "#111725", surface3: "#182031", border: "#1c2436", border2: "#2a3550",
    text: "#e6ebf7", muted: "#8f9bb8", faint: "#5b6683", accent: "#7aa2ff", accent2: "#b48cff", scene: "stars", corners: "round",
  },
  terminal: {
    name: "Terminal",
    blurb: "High-tech: green on black, code raining down.",
    bg: "#020805", surface: "#07120c", surface2: "#0b1a11", surface3: "#102318", border: "#14301f", border2: "#1f4a30",
    text: "#dcffe9", muted: "#86b89a", faint: "#4f7a60", accent: "#39ff88", accent2: "#00c2ff", scene: "rain", corners: "sharp",
  },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export const SCENES: { id: SceneId; name: string }[] = [
  { id: "aurora", name: "Aurora" },
  { id: "grid", name: "Neon grid" },
  { id: "petals", name: "Sakura petals" },
  { id: "aura", name: "Awakening aura" },
  { id: "stars", name: "Starfield" },
  { id: "rain", name: "Code rain" },
];

export const CORNERS: { id: Corners; name: string }[] = [
  { id: "round", name: "Round" },
  { id: "bevel", name: "Cut" },
  { id: "sharp", name: "Sharp" },
];

/** Accent colours to pick from quickly, besides the theme's own. */
export const SWATCHES = ["#4fe3b8", "#38a8ff", "#00e5ff", "#7aa2ff", "#b48cff", "#ff2bd6", "#ff8fc7", "#ff4d2e", "#ffb020", "#39ff88"];

export const DEFAULT_LOOK: Look = {
  theme: "kakusei",
  accent: THEMES.kakusei.accent,
  accent2: THEMES.kakusei.accent2,
  corners: "round",
  wallpaper: "live",
  scene: "aurora",
  file: null,
  dim: 35,
  blur: 0,
  glass: 88,
  motion: true,
  pauseInGame: true,
  pauseOnBattery: true,
  compact: false,
};

/** A look switched to another theme: its colours, corners and live wallpaper (the user's own picture or video stays). */
export function withTheme(look: Look, id: ThemeId): Look {
  const t = THEMES[id];
  const own = look.wallpaper === "picture" || look.wallpaper === "video";
  return { ...look, theme: id, accent: t.accent, accent2: t.accent2, corners: t.corners, scene: t.scene, wallpaper: own ? look.wallpaper : "live" };
}

/** Puts a look on the page. */
export function applyLook(look: Look, root: HTMLElement = document.documentElement): void {
  const t = THEMES[look.theme] ?? THEMES.kakusei;
  const vars: Record<string, string> = {
    "--bg": t.bg,
    "--surface": t.surface,
    "--surface-2": t.surface2,
    "--surface-3": t.surface3,
    "--border": t.border,
    "--border-2": t.border2,
    "--text": t.text,
    "--muted": t.muted,
    "--faint": t.faint,
    "--accent": look.accent,
    "--accent-2": look.accent2,
    "--glass": `${look.wallpaper === "none" ? 100 : look.glass}%`,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.theme = look.theme;
  root.dataset.corners = look.corners;
  root.dataset.wallpaper = look.wallpaper === "none" ? "off" : "on";
  if (look.compact) root.dataset.compact = "";
  else delete root.dataset.compact;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.bg);
}

/** "#rrggbb" as [r, g, b]. */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** "rgba(r, g, b, a)" from "#rrggbb". */
export function rgba(hex: string, a: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
