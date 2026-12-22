// Kakusei's themes and how a look is put on the page: CSS variables on <html>
// for the colours, and data attributes for corners, compact spacing and
// whether there's a wallpaper behind the panels. The themes, their colours and
// the live wallpapers are Kakusei's own.
import type { ButtonStyle, Corners, FontId, Look, PanelStyle, ReadingFont, SceneId, ThemeId } from "./types";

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
  /** The live wallpaper, corners, buttons, panels and font it starts with. */
  scene: SceneId;
  corners: Corners;
  buttons: ButtonStyle;
  panels: PanelStyle;
  font: FontId;
}

export const THEMES: Record<ThemeId, Theme> = {
  crimson: {
    name: "Crimson",
    blurb: "Kakusei's own: black and red, an eclipse burning over a sleeping city.",
    bg: "#070304", surface: "#110709", surface2: "#170a0d", surface3: "#200e12", border: "#2a1217", border2: "#3d1a21",
    text: "#f7e9ea", muted: "#b8959a", faint: "#7a5a5f", accent: "#ff2e43", accent2: "#ff7a45", scene: "eclipse", corners: "sharp",
    buttons: "blade", panels: "plain", font: "mincho",
  },
  shrine: {
    name: "Shrine",
    blurb: "A vermilion gate in the mist, the moon on still water.",
    bg: "#06080b", surface: "#0e1116", surface2: "#13171d", surface3: "#1a1f27", border: "#232a33", border2: "#323c48",
    text: "#f2ede6", muted: "#aaa49c", faint: "#706b64", accent: "#ff4b2b", accent2: "#e8b04a", scene: "torii", corners: "sharp",
    buttons: "blade", panels: "plain", font: "mincho",
  },
  higanbana: {
    name: "Higanbana",
    blurb: "Red spider lilies swaying under a thin moon.",
    bg: "#080405", surface: "#120809", surface2: "#190b0d", surface3: "#221013", border: "#2d151a", border2: "#421f26",
    text: "#fbeceb", muted: "#c29a9c", faint: "#82605f", accent: "#ff2a3d", accent2: "#ff6b8a", scene: "higanbana", corners: "round",
    buttons: "outline", panels: "plain", font: "book",
  },
  momiji: {
    name: "Momiji",
    blurb: "Maple leaves falling past a pagoda at sunset.",
    bg: "#0b0605", surface: "#150c0a", surface2: "#1d110d", surface3: "#271712", border: "#331e17", border2: "#4a2c21",
    text: "#fdf0e4", muted: "#c9a68c", faint: "#8a6b57", accent: "#ff5a1f", accent2: "#ffb02e", scene: "momiji", corners: "round",
    buttons: "solid", panels: "plain", font: "study",
  },
  redsun: {
    name: "Red sun",
    blurb: "A red sun over rolling wave scales, like an old woodblock print.",
    bg: "#05070b", surface: "#0b1018", surface2: "#101622", surface3: "#161e2d", border: "#1d2738", border2: "#2b3850",
    text: "#f3efe6", muted: "#a3a8b5", faint: "#676d7c", accent: "#ff3d2e", accent2: "#3f7fd6", scene: "seigaiha", corners: "sharp",
    buttons: "solid", panels: "plain", font: "mincho",
  },
  kakusei: {
    name: "Aurora",
    blurb: "Mint and blue, an aurora over the night: Kakusei's look before v0.18.",
    bg: "#0a0d13", surface: "#11161f", surface2: "#161d29", surface3: "#1d2635", border: "#212a3a", border2: "#2c3850",
    text: "#e7ecf3", muted: "#8d99ad", faint: "#5d6880", accent: "#4fe3b8", accent2: "#38a8ff", scene: "aurora", corners: "round",
    buttons: "solid", panels: "plain", font: "kakusei",
  },
  neon: {
    name: "Neon",
    blurb: "High-tech: cyan and magenta, a glowing grid to the horizon.",
    bg: "#07060f", surface: "#0f0d1d", surface2: "#151229", surface3: "#1d1938", border: "#261f45", border2: "#3a2f66",
    text: "#ecebff", muted: "#9a97c4", faint: "#625e8f", accent: "#00e5ff", accent2: "#ff2bd6", scene: "grid", corners: "bevel",
    buttons: "solid", panels: "plain", font: "kakusei",
  },
  sakura: {
    name: "Sakura",
    blurb: "Anime-style: pink and lavender, petals falling under the moon.",
    bg: "#110a12", surface: "#1a111c", surface2: "#221626", surface3: "#2b1c30", border: "#33223a", border2: "#4a3052",
    text: "#fbeef6", muted: "#c3a3b8", faint: "#8a6c80", accent: "#ff8fc7", accent2: "#b48cff", scene: "petals", corners: "round",
    buttons: "solid", panels: "plain", font: "kakusei",
  },
  awakening: {
    name: "Awakening",
    blurb: "Anime power-up: gold and flame, an aura rising with embers.",
    bg: "#0e0806", surface: "#180f0b", surface2: "#21150f", surface3: "#2b1c14", border: "#36231a", border2: "#4d3224",
    text: "#fff3e6", muted: "#c9a58a", faint: "#8c6c58", accent: "#ffb020", accent2: "#ff4d2e", scene: "aura", corners: "bevel",
    buttons: "solid", panels: "plain", font: "kakusei",
  },
  midnight: {
    name: "Midnight",
    blurb: "Calm: soft blue and violet, stars drifting by.",
    bg: "#05070d", surface: "#0c1019", surface2: "#111725", surface3: "#182031", border: "#1c2436", border2: "#2a3550",
    text: "#e6ebf7", muted: "#8f9bb8", faint: "#5b6683", accent: "#7aa2ff", accent2: "#b48cff", scene: "stars", corners: "round",
    buttons: "solid", panels: "plain", font: "kakusei",
  },
  terminal: {
    name: "Terminal",
    blurb: "High-tech: green on black, code raining down.",
    bg: "#020805", surface: "#07120c", surface2: "#0b1a11", surface3: "#102318", border: "#14301f", border2: "#1f4a30",
    text: "#dcffe9", muted: "#86b89a", faint: "#4f7a60", accent: "#39ff88", accent2: "#00c2ff", scene: "rain", corners: "sharp",
    buttons: "solid", panels: "plain", font: "kakusei",
  },
  lantern: {
    name: "Lantern",
    blurb: "Warm amber and red: lanterns glowing down a rainy lane.",
    bg: "#0a0807", surface: "#141010", surface2: "#1b1514", surface3: "#241c1a", border: "#2e2421", border2: "#43342f",
    text: "#f8efe6", muted: "#bda89a", faint: "#7e6b60", accent: "#ffa53d", accent2: "#e8402f", scene: "lanterns", corners: "round",
    buttons: "solid", panels: "plain", font: "kakusei",
  },
  enso: {
    name: "Ensō",
    blurb: "Ink black and white, a red moon inside a brush circle.",
    bg: "#060606", surface: "#0f0f10", surface2: "#151516", surface3: "#1c1c1e", border: "#262628", border2: "#38383b",
    text: "#f3f1ec", muted: "#a9a6a0", faint: "#6c6a66", accent: "#ff3b3b", accent2: "#ff8a6e", scene: "enso", corners: "sharp",
    buttons: "blade", panels: "plain", font: "classic",
  },
  hologram: {
    name: "Hologram",
    blurb: "Icy blue glass with lit corners, like a game's status window.",
    bg: "#03060c", surface: "#081120", surface2: "#0c1829", surface3: "#112035", border: "#16304a", border2: "#21466a",
    text: "#e3f4ff", muted: "#86a9c4", faint: "#527089", accent: "#5fd4ff", accent2: "#3a7bff", scene: "stars", corners: "sharp",
    buttons: "glass", panels: "glass", font: "tech",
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
  { id: "eclipse", name: "Crimson eclipse" },
  { id: "lanterns", name: "Lantern rain" },
  { id: "enso", name: "Ensō moon" },
  { id: "torii", name: "Torii in the mist" },
  { id: "higanbana", name: "Spider lilies" },
  { id: "momiji", name: "Maple fall" },
  { id: "seigaiha", name: "Red sun, wave scales" },
];

export const BUTTONS: { id: ButtonStyle; name: string; blurb: string }[] = [
  { id: "solid", name: "Solid", blurb: "Filled, with a gradient on the main one." },
  { id: "glass", name: "Glass", blurb: "See-through, with a glowing edge." },
  { id: "outline", name: "Neon outline", blurb: "Just a lit line around them." },
  { id: "blade", name: "Blade", blurb: "Slanted ends and capitals." },
];

export const FONTS: { id: FontId; name: string; blurb: string }[] = [
  { id: "kakusei", name: "Kakusei", blurb: "Segoe UI, Windows' own" },
  { id: "tech", name: "Tech", blurb: "Rajdhani and Exo 2" },
  { id: "classic", name: "Classic", blurb: "Cinzel and EB Garamond" },
  { id: "rounded", name: "Rounded", blurb: "Nunito" },
  { id: "mono", name: "Mono", blurb: "JetBrains Mono" },
  { id: "mincho", name: "Mincho", blurb: "Shippori Mincho and Zen Kaku Gothic" },
  { id: "study", name: "Study", blurb: "Lexend, made for easier reading" },
  { id: "clear", name: "Clear", blurb: "Atkinson Hyperlegible, every letter distinct" },
  { id: "book", name: "Book", blurb: "Literata, a calm reading serif" },
];

/** Fonts for long reading: the Journal, the Life story and Ask's answers. */
export const READING_FONTS: { id: ReadingFont; name: string; blurb: string }[] = [
  { id: "app", name: "Same as the app", blurb: "Whatever font is picked above" },
  { id: "study", name: "Study", blurb: "Lexend: wider letters, easy on tired eyes" },
  { id: "clear", name: "Clear", blurb: "Atkinson Hyperlegible: no mixing up I, l and 1" },
  { id: "book", name: "Book", blurb: "Literata: a serif made for long reading" },
  { id: "mincho", name: "Mincho", blurb: "Shippori Mincho: calm, Japanese-style" },
];

export const CORNERS: { id: Corners; name: string }[] = [
  { id: "round", name: "Round" },
  { id: "bevel", name: "Cut" },
  { id: "sharp", name: "Sharp" },
];

/** Accent colours to pick from quickly, besides the theme's own. */
export const SWATCHES = ["#ff2e43", "#4fe3b8", "#38a8ff", "#00e5ff", "#7aa2ff", "#b48cff", "#ff2bd6", "#ff8fc7", "#ff4d2e", "#ffb020", "#39ff88"];

/** Kakusei's own look since v0.18: Crimson. */
export const DEFAULT_LOOK: Look = {
  theme: "crimson",
  accent: THEMES.crimson.accent,
  accent2: THEMES.crimson.accent2,
  corners: "sharp",
  wallpaper: "live",
  scene: "eclipse",
  file: null,
  dim: 35,
  blur: 0,
  glass: 88,
  motion: true,
  pauseInGame: true,
  pauseOnBattery: true,
  compact: false,
  buttons: "blade",
  panels: "plain",
  font: "mincho",
  reading: "app",
};

/** A look switched to another theme: its colours, corners, buttons, panels, font and live wallpaper (the user's own picture or video stays). */
export function withTheme(look: Look, id: ThemeId): Look {
  const t = THEMES[id];
  const own = look.wallpaper === "picture" || look.wallpaper === "video";
  return {
    ...look,
    theme: id,
    accent: t.accent,
    accent2: t.accent2,
    corners: t.corners,
    scene: t.scene,
    buttons: t.buttons,
    panels: t.panels,
    font: t.font,
    wallpaper: own ? look.wallpaper : "live",
  };
}

/** Relative luminance of "#rrggbb" (WCAG). */
function luminance(hex: string): number {
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = rgb(hex).map((c) => f(c / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** How far apart two colours are for reading, 1 to 21 (WCAG). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Mixes `fg` toward `to` until it reads at `min`:1 on every background (WCAG AA is 4.5 for text). */
export function readable(fg: string, backgrounds: string[], to: string, min = 4.5): string {
  const [a, b] = [rgb(fg), rgb(to)];
  for (let i = 0; i <= 20; i++) {
    const hex = `#${a.map((c, k) => Math.round(c + ((b[k] - c) * i) / 20).toString(16).padStart(2, "0")).join("")}`;
    if (backgrounds.every((bg) => contrast(hex, bg) >= min)) return hex;
  }
  return to;
}

/** Puts a look on the page. */
export function applyLook(look: Look, root: HTMLElement = document.documentElement): void {
  const t = THEMES[look.theme] ?? THEMES.crimson;
  // Small grey text, links and accent-coloured words stay readable on every panel, whatever accent was picked.
  const panels = [t.bg, t.surface, t.surface2, t.surface3];
  const vars: Record<string, string> = {
    "--bg": t.bg,
    "--surface": t.surface,
    "--surface-2": t.surface2,
    "--surface-3": t.surface3,
    "--border": t.border,
    "--border-2": t.border2,
    "--text": t.text,
    "--muted": t.muted,
    "--faint": readable(t.faint, panels, t.text),
    "--accent": readable(look.accent, panels, t.text),
    "--accent-2": readable(look.accent2, panels, t.text),
    "--glass": `${look.wallpaper === "none" ? 100 : look.glass}%`,
  };
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.dataset.theme = look.theme;
  root.dataset.corners = look.corners;
  root.dataset.buttons = look.buttons ?? "solid";
  root.dataset.panels = look.panels ?? "plain";
  root.dataset.font = look.font ?? "kakusei";
  root.dataset.reading = look.reading ?? "app";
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
