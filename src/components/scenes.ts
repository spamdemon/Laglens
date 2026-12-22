// Kakusei's live wallpapers: thirteen scenes drawn on a canvas. Each frame is
// worked out from the time alone (no history), so a paused wallpaper is one
// still frame and every frame can be drawn again exactly. Kept cheap: plain
// shapes and gradients, no shadows, a capped frame rate (see Wallpaper.tsx).
import { rgb, rgba } from "../looks";
import type { SceneId } from "../types";

export interface SceneColors {
  bg: string;
  accent: string;
  accent2: string;
}

export interface Scene {
  draw(ctx: CanvasRenderingContext2D, t: number): void;
}

/** A small seeded random, so a scene looks the same each time it opens. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** `hex` mixed towards `with` by `k` (0–1), as "#rrggbb" so a mix can be mixed again. */
function mix(hex: string, withHex: string, k: number): string {
  const a = rgb(hex);
  const b = rgb(withHex);
  return `#${a.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (b[i] - v) * k))).toString(16).padStart(2, "0")).join("")}`;
}

export function makeScene(id: SceneId, c: SceneColors, w: number, h: number): Scene {
  switch (id) {
    case "grid":
      return grid(c, w, h);
    case "petals":
      return petals(c, w, h);
    case "aura":
      return aura(c, w, h);
    case "stars":
      return stars(c, w, h);
    case "rain":
      return rain(c, w, h);
    case "eclipse":
      return eclipse(c, w, h);
    case "lanterns":
      return lanterns(c, w, h);
    case "enso":
      return enso(c, w, h);
    case "torii":
      return torii(c, w, h);
    case "higanbana":
      return higanbana(c, w, h);
    case "momiji":
      return momiji(c, w, h);
    case "seigaiha":
      return seigaiha(c, w, h);
    default:
      return aurora(c, w, h);
  }
}

// ---------------------------------------------------------------- neon grid

function grid(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(7);
  const horizon = Math.round(h * 0.6);
  const ridge = (scale: number, rough: number) => {
    const pts: [number, number][] = [];
    for (let x = -20; x <= w + 40; x += 40) pts.push([x, horizon - (r() * rough + rough * 0.3) * scale]);
    return pts;
  };
  const far = ridge(0.55, h * 0.12);
  const near = ridge(0.85, h * 0.08);
  return {
    draw(ctx, t) {
      const sky = ctx.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, c.bg);
      sky.addColorStop(1, mix(c.bg, c.accent2, 0.28));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, horizon);

      // The sun, with bands that drift up through it.
      const sr = Math.min(w, h) * 0.17;
      const sx = w / 2;
      const sy = horizon - sr * 0.35;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.clip();
      const sun = ctx.createLinearGradient(0, sy - sr, 0, sy + sr);
      sun.addColorStop(0, mix(c.accent2, "#ffffff", 0.25));
      sun.addColorStop(1, c.accent2);
      ctx.fillStyle = sun;
      ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
      ctx.fillStyle = mix(c.bg, c.accent2, 0.2);
      for (let i = 0; i < 7; i++) {
        const y = sy + mod(i * sr * 0.16 - t * 6, sr * 1.12) - sr * 0.12;
        const thick = 1.5 + (y - sy) * 0.06;
        if (thick > 0) ctx.fillRect(sx - sr, y, sr * 2, thick);
      }
      ctx.restore();
      const glow = ctx.createRadialGradient(sx, sy, sr * 0.8, sx, sy, sr * 2.4);
      glow.addColorStop(0, rgba(c.accent2, 0.22));
      glow.addColorStop(1, rgba(c.accent2, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(sx - sr * 2.4, sy - sr * 2.4, sr * 4.8, sr * 4.8);

      for (const [pts, fill, line] of [
        [far, mix(c.bg, c.accent2, 0.12), rgba(c.accent2, 0.35)],
        [near, mix(c.bg, c.accent, 0.06), rgba(c.accent, 0.5)],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(-20, horizon);
        for (const [x, y] of pts) ctx.lineTo(x, y);
        ctx.lineTo(w + 40, horizon);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = line;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // The floor: lines to the vanishing point, and rows coming closer.
      ctx.fillStyle = mix(c.bg, "#000000", 0.35);
      ctx.fillRect(0, horizon, w, h - horizon);
      const floorH = h - horizon;
      ctx.lineWidth = 1;
      for (let i = -24; i <= 24; i++) {
        const xb = w / 2 + i * (w / 14);
        ctx.strokeStyle = rgba(c.accent, 0.55 - Math.min(0.4, Math.abs(i) * 0.012));
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * 6, horizon);
        ctx.lineTo(xb, h);
        ctx.stroke();
      }
      const rows = 14;
      for (let k = 0; k < rows; k++) {
        const z = mod(k / rows + t * 0.06, 1);
        const y = horizon + floorH * z * z;
        ctx.strokeStyle = rgba(c.accent, 0.15 + z * 0.6);
        ctx.lineWidth = 0.6 + z * 1.6;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      const haze = ctx.createLinearGradient(0, horizon - 2, 0, horizon + floorH * 0.25);
      haze.addColorStop(0, rgba(c.accent2, 0.35));
      haze.addColorStop(1, rgba(c.accent2, 0));
      ctx.fillStyle = haze;
      ctx.fillRect(0, horizon - 2, w, floorH * 0.25);
    },
  };
}

// ---------------------------------------------------------------- sakura petals

function petals(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(11);
  const n = Math.round(Math.min(120, Math.max(40, (w * h) / 16000)));
  const list = Array.from({ length: n }, () => ({
    x: r() * w,
    y: r() * h,
    speed: 18 + r() * 34,
    drift: 6 + r() * 16,
    amp: 15 + r() * 45,
    freq: 0.3 + r() * 0.6,
    phase: r() * Math.PI * 2,
    spin: 0.5 + r() * 1.6,
    size: 4 + r() * 6,
    alpha: 0.45 + r() * 0.45,
    tone: r(),
  }));
  // A branch in the top corner, with blossoms along it.
  const branch: { x: number; y: number }[] = [];
  let bx = -10;
  let by = h * 0.08;
  for (let i = 0; i < 9; i++) {
    branch.push({ x: bx, y: by });
    bx += w * 0.035 + r() * w * 0.02;
    by += (r() - 0.35) * h * 0.04;
  }
  const blossoms = branch.flatMap((p) =>
    Array.from({ length: 3 }, () => ({ x: p.x + (r() - 0.5) * 30, y: p.y + (r() - 0.3) * 24, s: 3 + r() * 5, tone: r() })),
  );
  return {
    draw(ctx, t) {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, c.bg);
      sky.addColorStop(1, mix(c.bg, c.accent2, 0.16));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const mr = Math.min(w, h) * 0.11;
      const mx = w * 0.8;
      const my = h * 0.24;
      const halo = ctx.createRadialGradient(mx, my, mr * 0.9, mx, my, mr * 3.2);
      halo.addColorStop(0, rgba(c.accent, 0.18));
      halo.addColorStop(1, rgba(c.accent, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(mx - mr * 3.2, my - mr * 3.2, mr * 6.4, mr * 6.4);
      const moon = ctx.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
      moon.addColorStop(0, "#ffffff");
      moon.addColorStop(1, mix(c.accent, "#ffffff", 0.7));
      ctx.fillStyle = moon;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = mix(c.bg, "#000000", 0.4);
      ctx.lineCap = "round";
      for (let i = 1; i < branch.length; i++) {
        ctx.lineWidth = 9 - i * 0.8;
        ctx.beginPath();
        ctx.moveTo(branch[i - 1].x, branch[i - 1].y);
        ctx.lineTo(branch[i].x, branch[i].y);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.8;
      for (const b of blossoms) {
        ctx.fillStyle = b.tone > 0.5 ? c.accent : mix(c.accent, "#ffffff", 0.45);
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.s, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const p of list) {
        const y = mod(p.y + p.speed * t, h + 40) - 20;
        const x = mod(p.x + p.drift * t + Math.sin(t * p.freq + p.phase) * p.amp, w + 40) - 20;
        const s = p.size;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * p.spin + p.phase);
        ctx.scale(1, 0.55 + 0.45 * Math.sin(t * p.spin * 1.3 + p.phase));
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.tone > 0.7 ? mix(c.accent, "#ffffff", 0.5) : c.accent;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.bezierCurveTo(s, -s, s, s * 0.6, 0, s);
        ctx.bezierCurveTo(-s, s * 0.6, -s, -s, 0, -s);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
  };
}

// ---------------------------------------------------------------- awakening aura

function aura(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(23);
  const n = Math.round(Math.min(140, Math.max(60, (w * h) / 9000)));
  const embers = Array.from({ length: n }, () => ({
    x: r() * w,
    y: r() * h,
    speed: 25 + r() * 70,
    amp: 6 + r() * 18,
    freq: 0.5 + r() * 1.5,
    phase: r() * Math.PI * 2,
    size: 0.8 + r() * 2.2,
    hot: r() > 0.55,
  }));
  const lines = Array.from({ length: 56 }, (_, i) => ({ a: (i / 56) * Math.PI * 2 + (r() - 0.5) * 0.08, wdt: 0.6 + r() * 2.4, phase: r() * 10 }));
  return {
    draw(ctx, t) {
      ctx.fillStyle = c.bg;
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h * 0.62;
      const big = Math.hypot(w, h);
      const pulse = 1 + 0.06 * Math.sin(t * 1.4);
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.55 * pulse);
      glow.addColorStop(0, rgba(c.accent, 0.3));
      glow.addColorStop(0.5, rgba(c.accent2, 0.12));
      glow.addColorStop(1, rgba(c.accent2, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      const floor = ctx.createLinearGradient(0, h * 0.7, 0, h);
      floor.addColorStop(0, rgba(c.accent2, 0));
      floor.addColorStop(1, rgba(c.accent2, 0.22));
      ctx.fillStyle = floor;
      ctx.fillRect(0, h * 0.7, w, h * 0.3);

      // Speed lines, flaring out from the middle.
      const r0 = Math.min(w, h) * 0.22;
      for (const l of lines) {
        const a = Math.max(0, Math.sin(t * 2.2 + l.phase));
        if (a < 0.15) continue;
        ctx.strokeStyle = rgba(c.accent, 0.11 * a);
        ctx.lineWidth = l.wdt;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(l.a) * r0, cy + Math.sin(l.a) * r0);
        ctx.lineTo(cx + Math.cos(l.a) * big, cy + Math.sin(l.a) * big);
        ctx.stroke();
      }

      ctx.globalCompositeOperation = "lighter";
      for (const e of embers) {
        const y = h + 10 - mod(e.y + e.speed * t, h + 20);
        const x = e.x + Math.sin(t * e.freq + e.phase) * e.amp;
        const life = y / h;
        const flick = 0.55 + 0.45 * Math.sin(t * 9 + e.phase * 3);
        ctx.fillStyle = rgba(e.hot ? c.accent : c.accent2, Math.min(1, life * 1.3) * flick);
        ctx.beginPath();
        ctx.arc(x, y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    },
  };
}

// ---------------------------------------------------------------- starfield

function stars(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(31);
  const n = Math.round(Math.min(600, (w * h) / 2600));
  const list = Array.from({ length: n }, () => ({
    x: r() * w,
    y: r() * h,
    depth: r(),
    freq: 0.5 + r() * 2,
    phase: r() * Math.PI * 2,
  }));
  const clouds = Array.from({ length: 4 }, (_, i) => ({ x: r() * w, y: r() * h, rad: Math.max(w, h) * (0.25 + r() * 0.25), col: i % 2 ? c.accent2 : c.accent }));
  return {
    draw(ctx, t) {
      ctx.fillStyle = c.bg;
      ctx.fillRect(0, 0, w, h);
      for (const cl of clouds) {
        const x = mod(cl.x - t * 3, w + cl.rad) - cl.rad / 2;
        const g = ctx.createRadialGradient(x, cl.y, 0, x, cl.y, cl.rad);
        g.addColorStop(0, rgba(cl.col, 0.1));
        g.addColorStop(1, rgba(cl.col, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - cl.rad, cl.y - cl.rad, cl.rad * 2, cl.rad * 2);
      }
      for (const s of list) {
        const x = mod(s.x - t * (2 + s.depth * 10), w);
        const a = 0.25 + 0.75 * Math.abs(Math.sin(t * s.freq + s.phase)) * (0.4 + s.depth * 0.6);
        const size = 0.6 + s.depth * 1.4;
        ctx.fillStyle = s.depth > 0.85 ? rgba(c.accent, a) : `rgba(255, 255, 255, ${a})`;
        ctx.fillRect(x, s.y, size, size);
      }
      // Now and then a shooting star.
      const k = Math.floor(t / 7);
      const u = t / 7 - k;
      if (u < 0.12) {
        const rr = seeded(k + 1000);
        const x0 = rr() * w * 0.7 + w * 0.2;
        const y0 = rr() * h * 0.4;
        const p = u / 0.12;
        const x = x0 - p * w * 0.3;
        const y = y0 + p * h * 0.18;
        const g = ctx.createLinearGradient(x, y, x + 90, y - 54);
        g.addColorStop(0, rgba(c.accent, 0.9 * (1 - p)));
        g.addColorStop(1, rgba(c.accent, 0));
        ctx.strokeStyle = g;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 90, y - 54);
        ctx.stroke();
      }
    },
  };
}

// ---------------------------------------------------------------- code rain

const GLYPHS = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾘﾙﾚﾛﾜﾝ0123456789ABCDEFZ:+*<>=";

function rain(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(43);
  const cell = 18;
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell) + 1;
  const trail = 16;
  const drops = Array.from({ length: cols }, () => ({ speed: 5 + r() * 11, offset: r() * 60, bright: r() > 0.8 }));
  // Every glyph drawn once, in the accent colour and in near-white, then copied.
  const atlas = (color: string) => {
    const a = document.createElement("canvas");
    a.width = GLYPHS.length * cell;
    a.height = cell;
    const g = a.getContext("2d")!;
    g.font = `${cell - 3}px "Cascadia Mono", Consolas, "MS Gothic", monospace`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = color;
    [...GLYPHS].forEach((ch, i) => g.fillText(ch, i * cell + cell / 2, cell / 2 + 1));
    return a;
  };
  const body = atlas(c.accent);
  const head = atlas(mix(c.accent, "#ffffff", 0.75));
  const glyphAt = (col: number, row: number, tick: number) => {
    const v = Math.sin(col * 127.1 + row * 311.7 + tick * 17.3) * 43758.5453;
    return Math.floor((v - Math.floor(v)) * GLYPHS.length);
  };
  return {
    draw(ctx, t) {
      ctx.fillStyle = c.bg;
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
      g.addColorStop(0, rgba(c.accent2, 0.06));
      g.addColorStop(1, rgba(c.accent2, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const tick = Math.floor(t * 4);
      for (let col = 0; col < cols; col++) {
        const d = drops[col];
        const headRow = Math.floor(mod(d.offset + t * d.speed, rows + trail));
        for (let k = 0; k < trail; k++) {
          const row = headRow - k;
          if (row < 0 || row >= rows) continue;
          const gi = glyphAt(col, row, k === 0 ? tick : Math.floor(tick / 3));
          ctx.globalAlpha = k === 0 ? 1 : (1 - k / trail) * (d.bright ? 0.85 : 0.55);
          ctx.drawImage(k === 0 ? head : body, gi * cell, 0, cell, cell, col * cell, row * cell, cell, cell);
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}

// ---------------------------------------------------------------- aurora

function aurora(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(5);
  const dots = Array.from({ length: Math.round((w * h) / 9000) }, () => ({ x: r() * w, y: r() * h * 0.75, f: 0.4 + r() * 1.5, p: r() * 6 }));
  const bands = [
    { base: 0.24, height: 0.3, col: c.accent, speed: 0.22, alpha: 0.26 },
    { base: 0.34, height: 0.24, col: c.accent2, speed: 0.3, alpha: 0.2 },
    { base: 0.18, height: 0.22, col: mix(c.accent, c.accent2, 0.5), speed: 0.17, alpha: 0.16 },
  ];
  return {
    draw(ctx, t) {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, c.bg);
      sky.addColorStop(1, mix(c.bg, c.accent, 0.07));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      for (const d of dots) {
        const a = 0.2 + 0.5 * Math.abs(Math.sin(t * d.f + d.p));
        ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
        ctx.fillRect(d.x, d.y, 1.2, 1.2);
      }
      ctx.globalCompositeOperation = "lighter";
      bands.forEach((b, k) => {
        const base = h * b.base;
        const H = h * b.height;
        // Waves measured across the width, so a small preview has the same shape as the whole screen.
        const edge = (x: number) =>
          base + Math.sin((x / w) * 5.6 + t * b.speed + k * 2) * h * 0.06 + Math.sin((x / w) * 17.6 - t * b.speed * 1.7 + k) * h * 0.02;
        const g = ctx.createLinearGradient(0, base - h * 0.08, 0, base + H);
        g.addColorStop(0, rgba(b.col, 0));
        g.addColorStop(0.45, rgba(b.col, b.alpha));
        g.addColorStop(0.62, rgba(b.col, b.alpha * 0.35));
        g.addColorStop(1, rgba(b.col, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        const step = Math.max(4, w / 60);
        ctx.moveTo(0, edge(0) - h * 0.08);
        for (let x = 0; x <= w + step; x += step) ctx.lineTo(x, edge(x) - h * 0.08);
        for (let x = w + step; x >= 0; x -= step) ctx.lineTo(x, edge(x) + H * (0.7 + 0.3 * Math.sin((x / w) * 9.6 + t * 0.4 + k)));
        ctx.closePath();
        ctx.fill();
      });
      ctx.globalCompositeOperation = "source-over";
    },
  };
}

// ---------------------------------------------------------------- shared: pictures drawn once

/** A canvas to draw a still part of a scene on once, then copy each frame. */
function layer(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  return [cv, cv.getContext("2d")!];
}

interface Puff {
  x: number;
  y: number;
  r: number;
}

/** A heap of cloud puffs around (x, y): wide at the bottom, piled up in the middle. */
function heap(r: () => number, x: number, y: number, width: number, height: number, size: number, n: number): Puff[] {
  const out: Puff[] = [];
  for (let i = 0; i < n; i++) {
    const u = r();
    const mid = 1 - Math.pow(Math.abs(u - 0.5) * 2, 1.5);
    out.push({ x: x + (u - 0.5) * width, y: y - r() * height * mid, r: size * (0.4 + r() * 0.7) * (0.55 + 0.45 * mid) });
  }
  return out;
}

/** Clouds drawn like an engraving: dark puffs, each with a lit rim along its top,
 * back to front so the nearer puffs cover the lines behind them. `wrap` repeats
 * them a width to each side, for a band that scrolls without a seam. With `lit`,
 * each puff fades from that colour at its top to `fill` underneath. */
function puffs(g: CanvasRenderingContext2D, list: Puff[], fill: string, rim: string, lw: number, wrap = 0, lit = fill): void {
  const sorted = [...list].sort((a, b) => a.y - b.y);
  for (const p of sorted) {
    for (const dx of wrap ? [-wrap, 0, wrap] : [0]) {
      const x = p.x + dx;
      if (lit === fill) g.fillStyle = fill;
      else {
        // Lit from above: brighter at the top of each puff, dark underneath.
        const shade = g.createLinearGradient(0, p.y - p.r, 0, p.y + p.r * 0.5);
        shade.addColorStop(0, lit);
        shade.addColorStop(1, fill);
        g.fillStyle = shade;
      }
      g.beginPath();
      g.arc(x, p.y, p.r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = rim;
      g.lineWidth = lw;
      g.beginPath();
      g.arc(x, p.y, Math.max(0.5, p.r - lw / 2), Math.PI * 1.06, Math.PI * 1.94);
      g.stroke();
    }
  }
}

/** A band `bw` wide drawn twice, side by side, slid along by `shift`. */
function slide(ctx: CanvasRenderingContext2D, band: HTMLCanvasElement, shift: number, y: number): void {
  const x = -mod(shift, band.width);
  ctx.drawImage(band, x, y);
  ctx.drawImage(band, x + band.width, y);
}

// ---------------------------------------------------------------- crimson eclipse

function eclipse(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(21);
  const m = Math.min(w, h);
  const R = m * 0.075;
  const cx = w * 0.5;
  const cy = h * 0.27;
  const horizon = Math.round(h * 0.7);
  const glow = c.accent;
  const hot = mix(c.accent, "#ffffff", 0.6);
  const ink = mix(c.bg, "#000000", 0.6);
  const lw = Math.max(1, m / 700);

  // The sky, its stars, a crescent moon and the sea: drawn once.
  const [sky, sg] = layer(w, h);
  const air = sg.createLinearGradient(0, 0, 0, horizon);
  air.addColorStop(0, ink);
  air.addColorStop(0.6, mix(ink, glow, 0.07));
  air.addColorStop(1, mix(ink, glow, 0.34));
  sg.fillStyle = air;
  sg.fillRect(0, 0, w, horizon);
  for (let i = 0; i < (w * h) / 5000; i++) {
    sg.fillStyle = `rgba(255, 236, 236, ${0.12 + r() * 0.5})`;
    const sz = r() < 0.07 ? 1.8 : 1;
    sg.fillRect(r() * w, r() * horizon * 0.8, sz, sz);
  }
  const mr = Math.max(1.5, R * 0.17);
  const [moon, mg] = layer(mr * 2 + 4, mr * 2 + 4);
  mg.fillStyle = "rgba(255, 240, 234, 0.95)";
  mg.beginPath();
  mg.arc(mr + 2, mr + 2, mr, 0, Math.PI * 2);
  mg.fill();
  mg.globalCompositeOperation = "destination-out";
  mg.beginPath();
  mg.arc(mr + 2 + mr * 0.5, mr + 2 - mr * 0.3, mr * 0.95, 0, Math.PI * 2);
  mg.fill();
  sg.drawImage(moon, w * 0.8 - mr, h * 0.12 - mr);
  const sea = sg.createLinearGradient(0, horizon, 0, h);
  sea.addColorStop(0, mix(ink, glow, 0.3));
  sea.addColorStop(0.3, mix(ink, glow, 0.07));
  sea.addColorStop(1, ink);
  sg.fillStyle = sea;
  sg.fillRect(0, horizon, w, h - horizon);
  sg.strokeStyle = rgba(glow, 0.1);
  sg.lineWidth = 1;
  for (let y = horizon + 3; y < h; y += 3 + (y - horizon) * 0.05) {
    sg.beginPath();
    for (let x = 0; x <= w; x += 12) sg.lineTo(x, y + Math.sin(x * 0.03 + y) * 1.2);
    sg.stroke();
  }

  // The city on the water, with a spire under the eclipse, and its reflection.
  const [city, cg] = layer(w, h);
  const cw = Math.min(w * 0.62, m * 1.05);
  const windows: [number, number][] = [];
  const wsz = Math.max(1, Math.round(m / 600));
  const building = (x: number, bw: number, top: number, base: number, shade: string) => {
    cg.fillStyle = shade;
    cg.fillRect(x, top, bw, base - top);
    cg.fillStyle = rgba(glow, 0.3);
    cg.fillRect(x, top, Math.max(1, lw), base - top);
    cg.fillRect(x, top, bw, Math.max(1, lw));
    for (let y = top + 2 + wsz * 2; y < base - wsz * 2; y += wsz * 2 + 1 + Math.round(r() * 2)) {
      for (let wx = x + 2; wx < x + bw - 2; wx += wsz * 2 + Math.round(r() * 2)) {
        if (r() < 0.13) {
          cg.fillStyle = `rgba(255, ${170 + Math.round(r() * 60)}, ${150 + Math.round(r() * 50)}, ${0.3 + r() * 0.5})`;
          cg.fillRect(wx, y, wsz, wsz);
          if (r() < 0.08) windows.push([wx, y]);
        }
      }
    }
  };
  const back = mix(ink, glow, 0.06);
  const near = mix(ink, "#000000", 0.45);
  for (const row of [0, 1]) {
    let x = cx - (cw / 2) * (row ? 0.85 : 1);
    while (x < cx + (cw / 2) * (row ? 0.85 : 1)) {
      const bw = m * (0.014 + r() * 0.024) * (row ? 0.85 : 1);
      const u = (x + bw / 2 - cx) / (cw / 2);
      const tall = (Math.exp(-u * u * 2.6) * (row ? 0.08 : 0.15) + (row ? 0.008 : 0.02)) * h * (0.6 + r() * 0.5);
      building(x, bw, horizon - tall, horizon + (row ? 2 : 0), row ? near : back);
      x += bw + (r() < 0.25 ? Math.round(lw) : 0);
    }
  }
  const spireTop = horizon - h * 0.27;
  building(cx - m * 0.009, m * 0.018, spireTop + h * 0.06, horizon + 2, near);
  cg.strokeStyle = near;
  cg.lineWidth = Math.max(1, m * 0.004);
  cg.beginPath();
  cg.moveTo(cx, spireTop + h * 0.06);
  cg.lineTo(cx, spireTop);
  cg.stroke();
  // The reflection: the skyline turned over, faded into the water.
  const [mirror, rg] = layer(w, h - horizon);
  rg.save();
  rg.translate(0, horizon + 2);
  rg.scale(1, -1);
  rg.drawImage(city, 0, 0);
  rg.restore();
  rg.globalCompositeOperation = "destination-in";
  const fade = rg.createLinearGradient(0, 0, 0, h * 0.16);
  fade.addColorStop(0, "rgba(0, 0, 0, 0.45)");
  fade.addColorStop(1, "rgba(0, 0, 0, 0)");
  rg.fillStyle = fade;
  rg.fillRect(0, 0, w, h - horizon);
  rg.globalCompositeOperation = "destination-out";
  rg.fillStyle = "rgba(0, 0, 0, 0.6)";
  for (let y = 0; y < h * 0.16; y += 3) rg.fillRect(0, y + 2, w, 1);
  cg.drawImage(mirror, 0, horizon + 2);

  // Clouds: two bands that drift, and heaps at the sides and in front.
  const fill = mix(ink, glow, 0.08);
  const lit = mix(ink, glow, 0.34);
  const rim = rgba(mix(glow, "#ffffff", 0.25), 0.9);
  const bandH = Math.round(h * 0.12);
  const [far, fg] = layer(w, bandH);
  puffs(fg, heap(r, w / 2, bandH * 0.95, w * 1.1, bandH * 0.35, m * 0.03, Math.round(w / 14)).map((p) => ({ ...p, x: mod(p.x, w) })), fill, rim, lw, w, lit);
  const [mid, dg] = layer(w, bandH);
  const midPuffs: Puff[] = [];
  for (let i = 0; i < 6; i++) midPuffs.push(...heap(r, r() * w, bandH * 0.8, w * 0.12, bandH * 0.3, m * 0.018, 14).map((p) => ({ ...p, x: mod(p.x, w) })));
  puffs(dg, midPuffs, fill, rim, lw, w, lit);
  const [front, ng] = layer(w, h);
  puffs(ng, heap(r, w * 0.04, h * 0.98, w * 0.42, h * 0.55, m * 0.075, 70), fill, rim, lw * 1.3, 0, lit);
  puffs(ng, heap(r, w * 0.96, h * 0.98, w * 0.42, h * 0.5, m * 0.075, 70), fill, rim, lw * 1.3, 0, lit);
  puffs(ng, heap(r, w * 0.5, h * 1.08, w * 0.7, h * 0.12, m * 0.07, 40), fill, rim, lw * 1.3, 0, lit);

  const rays = Array.from({ length: 84 }, (_, i) => ({
    a: (i / 84) * Math.PI * 2 + r() * 0.05,
    len: r() < 0.18 ? 2.6 + r() * 2.4 : 0.6 + r() * 1.6,
    f: 0.3 + r() * 0.9,
    p: r() * 6,
    b: 0.4 + r() * 0.6,
    wd: Math.max(1, (0.6 + r() * 1.6) * (m / 800)),
  }));
  const twinkle = windows.slice(0, 60).map((p) => ({ p, f: 0.5 + r() * 2, o: r() * 6 }));

  return {
    draw(ctx, t) {
      ctx.drawImage(sky, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      const pulse = 0.85 + 0.15 * Math.sin(t * 0.6);
      const halo = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 6);
      halo.addColorStop(0, rgba(glow, 0.6 * pulse));
      halo.addColorStop(0.22, rgba(glow, 0.18 * pulse));
      halo.addColorStop(1, rgba(glow, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(cx - R * 6, cy - R * 6, R * 12, R * 12);
      ctx.lineCap = "round";
      for (const ray of rays) {
        const len = R * ray.len * (0.7 + 0.3 * Math.sin(t * ray.f + ray.p));
        const a = ray.a + Math.sin(t * 0.07 + ray.p) * 0.012;
        const x0 = cx + Math.cos(a) * R * 1.04;
        const y0 = cy + Math.sin(a) * R * 1.04;
        const x1 = cx + Math.cos(a) * (R + len);
        const y1 = cy + Math.sin(a) * (R + len);
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, rgba(hot, 0.55 * ray.b));
        g.addColorStop(1, rgba(glow, 0));
        ctx.strokeStyle = g;
        ctx.lineWidth = ray.wd;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
      // The long flare: down to the spire, and across.
      const flare = 0.55 + 0.25 * Math.sin(t * 0.35);
      const v = ctx.createLinearGradient(0, cy - R * 5, 0, spireTop);
      v.addColorStop(0, rgba(glow, 0));
      v.addColorStop(0.35, rgba(hot, flare));
      v.addColorStop(1, rgba(glow, 0.05));
      ctx.fillStyle = v;
      ctx.fillRect(cx - Math.max(0.6, lw * 0.6), cy - R * 5, Math.max(1.2, lw * 1.2), spireTop - cy + R * 5);
      const hz = ctx.createLinearGradient(cx - w * 0.45, 0, cx + w * 0.45, 0);
      hz.addColorStop(0, rgba(glow, 0));
      hz.addColorStop(0.5, rgba(hot, flare * 0.8));
      hz.addColorStop(1, rgba(glow, 0));
      ctx.fillStyle = hz;
      ctx.fillRect(cx - w * 0.45, cy - Math.max(0.5, lw * 0.5), w * 0.9, Math.max(1, lw));
      ctx.globalCompositeOperation = "source-over";
      // The dark disc and its burning edge.
      const disc = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.25, R * 0.1, cx, cy, R);
      disc.addColorStop(0, mix(ink, glow, 0.2));
      disc.addColorStop(1, mix(ink, "#000000", 0.4));
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(hot, 0.95);
      ctx.lineWidth = Math.max(1, R * 0.05);
      ctx.stroke();
      // Far clouds, the glow along the horizon and its light on the water.
      slide(ctx, mid, t * w * 0.004, h * 0.43);
      slide(ctx, far, t * w * 0.008, horizon - bandH * 0.95);
      ctx.globalCompositeOperation = "lighter";
      const line = ctx.createLinearGradient(0, horizon - h * 0.04, 0, horizon + h * 0.03);
      line.addColorStop(0, rgba(glow, 0));
      line.addColorStop(0.55, rgba(glow, 0.35));
      line.addColorStop(1, rgba(glow, 0));
      ctx.fillStyle = line;
      ctx.fillRect(0, horizon - h * 0.04, w, h * 0.07);
      ctx.strokeStyle = rgba(hot, 0.35);
      ctx.lineWidth = Math.max(1, lw);
      ctx.beginPath();
      for (let y = horizon + 4; y < horizon + h * 0.12; y += 4) {
        const k = 1 - (y - horizon) / (h * 0.12);
        const half = w * 0.28 * k * (0.75 + 0.25 * Math.sin(y * 0.21 + t * 1.4));
        const x0 = cx - half + Math.sin(y * 0.5 + t * 2) * 6;
        for (let x = x0; x < cx + half; x += 26 + Math.abs(Math.sin(y * 3.1 + x)) * 30) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + 6 + 10 * k, y);
        }
      }
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(city, 0, 0);
      for (const tw of twinkle) {
        const a = Math.max(0, Math.sin(t * tw.f + tw.o));
        if (a < 0.4) continue;
        ctx.fillStyle = `rgba(255, 214, 196, ${a})`;
        ctx.fillRect(tw.p[0], tw.p[1], 1.4, 1.4);
      }
      ctx.drawImage(front, 0, 0);
    },
  };
}

// ---------------------------------------------------------------- lantern rain

function lanterns(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(33);
  const m = Math.min(w, h);
  const vx = w * 0.5;
  const vy = h * 0.42;
  const s = m * 0.55;
  const P = (X: number, Y: number, Z: number): [number, number] => [vx + (X / Z) * s, vy + (Y / Z) * s];
  const GROUND = 0.6;
  const EAVE = -0.5;
  const ROOF = -1.7;
  const WALL = 1;
  const ZN = 0.3;
  const ZF = 40;
  const warm = c.accent;
  const red = c.accent2;
  const ink = mix(c.bg, "#000000", 0.55);
  const wood = mix(ink, "#4a2c1c", 0.45);
  const haze = mix(ink, "#8b93a6", 0.32);
  const quad = (g: CanvasRenderingContext2D, pts: [number, number, number][], fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.beginPath();
    pts.forEach(([X, Y, Z], i) => {
      const [x, y] = P(X, Y, Z);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.closePath();
    g.fill();
  };
  const segs: number[] = [];
  for (let z = 0.42; z < 30; z = z * 1.3 + 0.28) segs.push(z);

  // The sky between the roofs.
  const [sky, kg] = layer(w, h);
  const air = kg.createLinearGradient(0, 0, 0, vy);
  air.addColorStop(0, mix(ink, "#000000", 0.3));
  air.addColorStop(1, haze);
  kg.fillStyle = air;
  kg.fillRect(0, 0, w, h);
  const bandH = Math.round(h * 0.3);
  const [clouds, cl] = layer(w, bandH);
  const cloudList: Puff[] = [];
  for (let i = 0; i < 9; i++) cloudList.push(...heap(r, r() * w, bandH * (0.35 + r() * 0.55), w * 0.2, bandH * 0.35, m * 0.05, 16).map((p) => ({ ...p, x: mod(p.x, w) })));
  puffs(cl, cloudList, mix(ink, "#2a3040", 0.6), "rgba(170, 182, 205, 0.32)", Math.max(1, m / 600), w, mix(ink, "#4a5268", 0.75));

  // The lane: walls, roofs, windows, banners and the wet stones.
  const [lane, lg] = layer(w, h);
  const ground = lg.createLinearGradient(0, vy, 0, h);
  ground.addColorStop(0, haze);
  ground.addColorStop(0.25, mix(ink, "#3a3030", 0.35));
  ground.addColorStop(1, mix(ink, "#000000", 0.2));
  quad(lg, [[-WALL, GROUND, ZN], [WALL, GROUND, ZN], [WALL, GROUND, ZF], [-WALL, GROUND, ZF]], ground);
  lg.strokeStyle = "rgba(0, 0, 0, 0.55)";
  let zRow = ZN;
  let row = 0;
  while (zRow < 18) {
    const z2 = zRow * 1.11 + 0.02;
    const [, y1] = P(0, GROUND, zRow);
    lg.lineWidth = Math.max(0.5, 2.2 / zRow);
    lg.beginPath();
    lg.moveTo(P(-WALL, GROUND, zRow)[0], y1);
    lg.lineTo(P(WALL, GROUND, zRow)[0], y1);
    for (let X = -WALL + (row % 2 ? 0.14 : 0); X < WALL; X += 0.28) {
      lg.moveTo(...P(X, GROUND, zRow));
      lg.lineTo(...P(X, GROUND, z2));
    }
    lg.stroke();
    for (let X = -WALL; X < WALL; X += 0.28) {
      if (r() < 0.35) quad(lg, [[X, GROUND, zRow], [X + 0.28, GROUND, zRow], [X + 0.28, GROUND, z2], [X, GROUND, z2]], `rgba(190, 200, 220, ${0.02 + r() * 0.06})`);
    }
    zRow = z2;
    row++;
  }
  for (const side of [-1, 1]) {
    const X = side * WALL;
    const g = lg.createLinearGradient(side < 0 ? 0 : w, 0, vx, 0);
    g.addColorStop(0, wood);
    g.addColorStop(0.75, mix(wood, haze, 0.5));
    g.addColorStop(1, haze);
    quad(lg, [[X, ROOF, ZN], [X, ROOF, ZF], [X, GROUND, ZF], [X, GROUND, ZN]], g);
    segs.forEach((z, i) => {
      const z2 = segs[i + 1] ?? ZF;
      const span = z2 - z;
      const fade = Math.min(1, 3 / z);
      // Paper windows, lit from inside, on both floors.
      if (r() < 0.75) quad(lg, [[X, -0.3, z + span * 0.2], [X, -0.3, z + span * 0.8], [X, 0.2, z + span * 0.8], [X, 0.2, z + span * 0.2]], rgba(warm, 0.18 + 0.3 * fade * r()));
      if (r() < 0.6) quad(lg, [[X, -1.2, z + span * 0.25], [X, -1.2, z + span * 0.75], [X, -0.8, z + span * 0.75], [X, -0.8, z + span * 0.25]], rgba(warm, 0.12 + 0.3 * fade * r()));
      lg.strokeStyle = `rgba(0, 0, 0, ${0.5 * fade + 0.2})`;
      lg.lineWidth = Math.max(0.5, 2.5 / z);
      lg.beginPath();
      for (let k = 1; k < 5; k++) {
        lg.moveTo(...P(X, -0.3, z + span * (0.2 + 0.15 * k)));
        lg.lineTo(...P(X, 0.2, z + span * (0.2 + 0.15 * k)));
      }
      lg.moveTo(...P(X, ROOF, z));
      lg.lineTo(...P(X, GROUND, z));
      lg.stroke();
      // A banner by some doors.
      if (z < 12 && r() < 0.6) {
        const bz = z + span * 0.08;
        const bX = X - side * 0.04;
        quad(lg, [[bX, -0.38, bz], [bX, -0.38, bz + span * 0.08], [bX, 0.32, bz + span * 0.08], [bX, 0.32, bz]], rgba(red, 0.55 + 0.3 * fade));
        lg.strokeStyle = rgba("#000000", 0.45);
        lg.lineWidth = Math.max(0.5, 1.6 / z);
        lg.beginPath();
        for (let k = 0; k < 4; k++) {
          const yy = -0.28 + k * 0.15;
          lg.moveTo(...P(bX, yy, bz + span * 0.02));
          lg.lineTo(...P(bX, yy + 0.05, bz + span * 0.06));
        }
        lg.stroke();
      }
    });
    // Two roofs reaching over the lane, tiled.
    for (const y of [EAVE, -1.35]) {
      const out = X - side * 0.3;
      quad(lg, [[X, y - 0.14, ZN], [X, y - 0.14, ZF], [out, y + 0.04, ZF], [out, y + 0.04, ZN]], mix(ink, "#000000", 0.35));
      lg.strokeStyle = "rgba(160, 170, 190, 0.16)";
      lg.lineWidth = 1;
      lg.beginPath();
      for (let z = ZN; z < 20; z *= 1.06) {
        lg.moveTo(...P(X, y - 0.14, z));
        lg.lineTo(...P(out, y + 0.04, z));
      }
      lg.stroke();
    }
  }
  const lights = segs.flatMap((z, i) =>
    [-1, 1].map((side) => ({ X: side * (WALL - 0.2), Y: EAVE + 0.24, Z: z + ((segs[i + 1] ?? z + 4) - z) * 0.5, p: r() * 6, big: false })),
  );
  lights.push({ X: 0.84, Y: GROUND - 0.2, Z: 0.75, p: 1, big: true });
  // Rain in two layers, and the splashes it makes.
  const drops = (n: number, len: number, speed: number) => Array.from({ length: n }, () => ({ x: r() * w, y: r() * h, len: len * (0.7 + r() * 0.6), speed: speed * (0.8 + r() * 0.4) }));
  const farRain = drops(Math.round((w * h) / 7000), h * 0.025, h * 0.9);
  const nearRain = drops(Math.round((w * h) / 26000), h * 0.06, h * 1.7);
  const splash = Array.from({ length: 28 }, (_, i) => ({ i, period: 0.5 + r() * 0.9, off: r() * 3 }));

  return {
    draw(ctx, t) {
      ctx.drawImage(sky, 0, 0);
      slide(ctx, clouds, t * w * 0.006, 0);
      ctx.drawImage(lane, 0, 0);
      // Lanterns: their glow, then the lanterns, swaying a little.
      ctx.globalCompositeOperation = "lighter";
      for (const L of lights) {
        const [x, y] = P(L.X, L.Y, L.Z);
        const flick = 0.85 + 0.15 * Math.sin(t * 6.3 + L.p * 3) * Math.sin(t * 2.7 + L.p);
        const rad = ((L.big ? 0.7 : 0.45) * s) / L.Z;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, rgba(warm, 0.42 * flick));
        g.addColorStop(1, rgba(warm, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        // And its light on the wet stones.
        const [gx, gy] = P(L.X * 0.96, GROUND, L.Z);
        const len = ((L.big ? 0.9 : 0.6) * s) / L.Z;
        const lw = Math.max(1, (0.07 * s) / L.Z);
        for (let k = 0; k < 7; k++) {
          const yy = gy + (k / 7) * len;
          const a = (1 - k / 7) * 0.28 * flick * (0.6 + 0.4 * Math.sin(t * 3 + k * 1.7 + L.p));
          ctx.fillStyle = rgba(warm, a);
          ctx.fillRect(gx - lw * (0.6 + 0.4 * Math.sin(t * 2 + k)) + Math.sin(t * 2.4 + k * 2) * lw * 0.3, yy, lw * 1.4, Math.max(1, len / 10));
        }
      }
      ctx.globalCompositeOperation = "source-over";
      for (const L of lights) {
        const sway = Math.sin(t * 1.3 + L.p) * 0.03;
        const [x, y] = P(L.X + sway * 0.4, L.Y, L.Z);
        const rw = ((L.big ? 0.13 : 0.075) * s) / L.Z;
        const rh = rw * (L.big ? 1.5 : 1.35);
        if (rw < 0.8) continue;
        ctx.save();
        ctx.translate(x, y - rh);
        ctx.rotate(sway);
        if (!L.big) {
          ctx.strokeStyle = "rgba(0, 0, 0, 0.7)";
          ctx.lineWidth = Math.max(0.5, rw * 0.06);
          ctx.beginPath();
          ctx.moveTo(0, -rh * 0.9);
          ctx.lineTo(0, 0);
          ctx.stroke();
        }
        const body = ctx.createRadialGradient(-rw * 0.25, rh * 0.8, rw * 0.1, 0, rh, rw * 1.2);
        body.addColorStop(0, mix(warm, "#fff4dc", 0.65));
        body.addColorStop(0.6, warm);
        body.addColorStop(1, mix(warm, red, 0.6));
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.ellipse(0, rh, rw, rh, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = rgba("#000000", 0.25);
        ctx.lineWidth = Math.max(0.5, rw * 0.05);
        ctx.beginPath();
        for (const k of [-0.5, 0, 0.5]) ctx.ellipse(0, rh + k * rh * 0.9, rw * Math.sqrt(1 - k * k * 0.8), rh * 0.08, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = mix(ink, "#000000", 0.4);
        ctx.fillRect(-rw * 0.55, -rh * 0.05, rw * 1.1, rh * 0.14);
        ctx.fillRect(-rw * 0.55, rh * 1.92, rw * 1.1, rh * 0.14);
        ctx.restore();
      }
      // Rain.
      for (const [list, alpha, width] of [
        [farRain, 0.2, 1],
        [nearRain, 0.32, Math.max(1, m / 700)],
      ] as const) {
        ctx.strokeStyle = `rgba(205, 215, 235, ${alpha})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (const d of list) {
          const y = mod(d.y + t * d.speed, h + d.len) - d.len;
          const x = mod(d.x + y * 0.12, w);
          ctx.moveTo(x, y);
          ctx.lineTo(x + d.len * 0.12, y + d.len);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(220, 228, 245, 0.5)";
      ctx.lineWidth = 1;
      for (const sp of splash) {
        const k = (t + sp.off) / sp.period;
        const cycle = Math.floor(k);
        const u = (k - cycle) / 0.4;
        if (u >= 1) continue;
        const rr = seeded(cycle * 131 + sp.i * 7);
        const Z = 0.45 + rr() * 5;
        const [x, y] = P(-0.9 + rr() * 1.8, GROUND, Z);
        const rad = (u * 0.06 * s) / Z;
        if (rad < 0.5) continue;
        ctx.globalAlpha = 1 - u;
        ctx.beginPath();
        ctx.ellipse(x, y, rad, rad * 0.3, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  };
}

// ---------------------------------------------------------------- ensō moon

function enso(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(88);
  const m = Math.min(w, h);
  const cx = w * 0.5;
  const cy = h * 0.44;
  const Re = m * 0.33;
  const Rm = Re * 0.48;
  const mx = cx;
  const my = cy - Re * 0.08;
  const red = c.accent;
  const paper = "#f3efe6";
  const ink = mix(c.bg, "#000000", 0.75);
  const rockTop = cy + Re * 0.8;
  const waterY = cy + Re * 1.0;

  const [back, bg] = layer(w, h);
  bg.fillStyle = ink;
  bg.fillRect(0, 0, w, h);
  const glowAll = bg.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.6);
  glowAll.addColorStop(0, "rgba(255, 255, 255, 0.05)");
  glowAll.addColorStop(1, "rgba(255, 255, 255, 0)");
  bg.fillStyle = glowAll;
  bg.fillRect(0, 0, w, h);
  const water = bg.createLinearGradient(0, waterY, 0, h);
  water.addColorStop(0, mix(ink, "#20242c", 0.6));
  water.addColorStop(1, ink);
  bg.fillStyle = water;
  bg.fillRect(0, waterY, w, h - waterY);

  // The moon, with faint craters.
  const [moon, mg] = layer(Rm * 2 + 2, Rm * 2 + 2);
  const o = Rm + 1;
  const face = mg.createRadialGradient(o - Rm * 0.3, o - Rm * 0.3, Rm * 0.1, o, o, Rm);
  face.addColorStop(0, mix(red, "#ffffff", 0.2));
  face.addColorStop(0.7, red);
  face.addColorStop(1, mix(red, "#000000", 0.35));
  mg.fillStyle = face;
  mg.beginPath();
  mg.arc(o, o, Rm, 0, Math.PI * 2);
  mg.fill();
  mg.save();
  mg.clip();
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * Rm;
    mg.fillStyle = `rgba(0, 0, 0, ${0.05 + r() * 0.12})`;
    mg.beginPath();
    mg.arc(o + Math.cos(a) * d, o + Math.sin(a) * d, Rm * (0.04 + r() * 0.16), 0, Math.PI * 2);
    mg.fill();
  }
  for (let i = 0; i < Math.min(1500, Rm * Rm * 0.2); i++) {
    mg.fillStyle = r() < 0.5 ? "rgba(0, 0, 0, 0.07)" : "rgba(255, 255, 255, 0.05)";
    mg.fillRect(o + (r() - 0.5) * Rm * 2, o + (r() - 0.5) * Rm * 2, 1, 1);
  }
  mg.restore();

  // The ensō: one brush stroke, heavy where the brush lands, dry where it lifts.
  const [ring, rg] = layer(w, h);
  const W = Re * 0.13;
  const start = -Math.PI * 0.62;
  const sweep = Math.PI * 1.86;
  const bristles = 64;
  rg.lineCap = "round";
  for (let b = 0; b < bristles; b++) {
    const off = (r() - 0.5) * W;
    const end = 0.8 + r() * 0.2;
    rg.strokeStyle = rgba(paper, 0.35 + r() * 0.55);
    rg.lineWidth = Math.max(1, (W / bristles) * 2.8);
    rg.beginPath();
    let pen = false;
    for (let i = 0; i <= 160; i++) {
      const u = (i / 160) * end;
      const a = start + u * sweep;
      const press = Math.min(1, u * 14) * (1 - Math.pow(u, 3) * 0.7);
      const rad = Re + off * press + Math.sin(u * 9 + b * 0.3) * W * 0.04;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (u > 0.5 && r() < (u - 0.5) * 0.8) {
        pen = false;
        continue;
      }
      if (pen) rg.lineTo(x, y);
      else rg.moveTo(x, y);
      pen = true;
    }
    rg.stroke();
  }
  // The rock it stands on, stippled.
  rg.fillStyle = mix(ink, "#3a3a3a", 0.55);
  rg.beginPath();
  rg.moveTo(cx - Re * 0.95, waterY);
  for (let k = 0; k <= 24; k++) {
    const u = k / 24;
    const x = cx - Re * 0.95 + u * Re * 1.9;
    const hump = Math.sin(u * Math.PI);
    rg.lineTo(x, waterY - (waterY - rockTop) * Math.pow(hump, 0.6) * (0.8 + r() * 0.35));
  }
  rg.lineTo(cx + Re * 0.95, waterY);
  rg.closePath();
  rg.fill();
  rg.save();
  rg.clip();
  for (let i = 0; i < Math.min(2500, Re * Re * 0.2); i++) {
    rg.fillStyle = r() < 0.6 ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.25)";
    rg.fillRect(cx - Re + r() * Re * 2, rockTop - Re * 0.1 + r() * (waterY - rockTop + Re * 0.1), 1, 1);
  }
  rg.restore();

  // The tree: a bent trunk and level branches, white blossom at their ends.
  const tw = Re * 2.6;
  const th = Re * 1.6;
  const [tree, tg] = layer(tw, th);
  const bx = tw / 2;
  const by = th - Math.max(2, Re * 0.04);
  const bark = mix(ink, "#2b2624", 0.7);
  const tips: [number, number][] = [];
  tg.lineCap = "round";
  tg.strokeStyle = bark;
  const limb = (x: number, y: number, ang: number, len: number, wid: number, depth: number) => {
    let a = ang;
    let px = x;
    let py = y;
    for (let i = 0; i < 7; i++) {
      a += (r() - 0.5) * 0.4;
      a = Math.min(-0.08, Math.max(-Math.PI + 0.08, a));
      const nx = px + (Math.cos(a) * len) / 7;
      const ny = py + (Math.sin(a) * len) / 7;
      tg.lineWidth = Math.max(0.7, wid * (1 - (i / 7) * 0.5));
      tg.beginPath();
      tg.moveTo(px, py);
      tg.lineTo(nx, ny);
      tg.stroke();
      px = nx;
      py = ny;
    }
    if (depth <= 0) {
      tips.push([px, py]);
      return;
    }
    const kids = 2 + (r() < 0.35 ? 1 : 0);
    for (let k = 0; k < kids; k++) limb(px, py, a + (k - (kids - 1) / 2) * 0.8 + (r() - 0.5) * 0.3, len * 0.62, wid * 0.55, depth - 1);
  };
  const trunk: [number, number][] = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    trunk.push([bx + Math.sin(u * Math.PI * 1.3) * Re * 0.13, by - u * Re * 0.72]);
  }
  for (let i = 1; i < trunk.length; i++) {
    tg.lineWidth = Math.max(1, Re * (0.12 - (i / trunk.length) * 0.08));
    tg.beginPath();
    tg.moveTo(...trunk[i - 1]);
    tg.lineTo(...trunk[i]);
    tg.stroke();
  }
  tg.strokeStyle = "rgba(255, 255, 255, 0.08)";
  tg.lineWidth = Math.max(0.5, Re * 0.006);
  tg.beginPath();
  for (let k = 0; k < 4; k++) {
    trunk.forEach(([x, y], i) => (i ? tg.lineTo(x - Re * 0.03 + k * Re * 0.012, y) : tg.moveTo(x - Re * 0.03 + k * Re * 0.012, y)));
  }
  tg.stroke();
  tg.strokeStyle = bark;
  const at = (u: number) => trunk[Math.round(u * 40)];
  limb(...at(0.5), -Math.PI * 0.94, Re * 0.62, Re * 0.06, 3);
  limb(...at(0.68), -Math.PI * 0.08, Re * 0.6, Re * 0.055, 3);
  limb(...at(0.35), -Math.PI * 0.12, Re * 0.32, Re * 0.04, 2);
  limb(...at(1), -Math.PI * 0.55, Re * 0.4, Re * 0.045, 3);
  for (const [x, y] of tips) {
    const n = 6 + Math.floor(r() * 8);
    for (let k = 0; k < n; k++) {
      tg.fillStyle = r() < 0.2 ? mix(red, "#ffffff", 0.75) : `rgba(250, 248, 242, ${0.7 + r() * 0.3})`;
      tg.beginPath();
      tg.arc(x + (r() - 0.5) * Re * 0.12, y + (r() - 0.6) * Re * 0.08, Math.max(0.8, Re * (0.008 + r() * 0.012)), 0, Math.PI * 2);
      tg.fill();
    }
  }
  const treeX = cx - bx;
  const treeY = rockTop + Re * 0.02 - by;

  const petals = Array.from({ length: 22 }, () => {
    const [px, py] = tips[Math.floor(r() * tips.length)] ?? [bx, by];
    return { x: treeX + px, y: treeY + py, life: 9 + r() * 8, off: r() * 20, ph: r() * 6 };
  });
  const birds = Array.from({ length: 7 }, (_, i) => ({ dx: -i * m * 0.025 + r() * m * 0.01, dy: (i % 2 ? 1 : -1) * i * m * 0.006 + r() * m * 0.008, ph: r() * 6 }));
  const ripples = Array.from({ length: 5 }, (_, i) => ({ i, period: 5 + r() * 4, off: r() * 9 }));

  return {
    draw(ctx, t) {
      ctx.drawImage(back, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      const pulse = 0.8 + 0.2 * Math.sin(t * 0.5);
      const halo = ctx.createRadialGradient(mx, my, Rm * 0.8, mx, my, Rm * 2.6);
      halo.addColorStop(0, rgba(red, 0.3 * pulse));
      halo.addColorStop(1, rgba(red, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(mx - Rm * 2.6, my - Rm * 2.6, Rm * 5.2, Rm * 5.2);
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(moon, mx - Rm - 1, my - Rm - 1);
      // The moon on the water, broken by ripples.
      ctx.fillStyle = rgba(red, 0.32);
      for (let y = waterY + 3; y < h; y += 3) {
        const v = (y - waterY) / (h - waterY);
        const half = Rm * (0.8 - 0.5 * v) * (0.6 + 0.4 * Math.sin(y * 0.17 + t * 1.2));
        ctx.globalAlpha = Math.max(0, 1 - v * 1.3);
        ctx.fillRect(mx - half + Math.sin(y * 0.4 + t * 1.6) * Rm * 0.05, y, half * 2, 1.5);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = 1;
      for (const rp of ripples) {
        const k = (t + rp.off) / rp.period;
        const cycle = Math.floor(k);
        const u = k - cycle;
        const rr = seeded(cycle * 53 + rp.i * 11);
        const x = w * (0.15 + rr() * 0.7);
        const y = waterY + (h - waterY) * (0.15 + rr() * 0.7);
        const rad = u * m * 0.08;
        ctx.globalAlpha = (1 - u) * 0.8;
        ctx.beginPath();
        ctx.ellipse(x, y, rad, rad * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(ring, 0, 0);
      ctx.save();
      ctx.translate(cx, treeY + by);
      ctx.rotate(Math.sin(t * 0.4) * 0.006);
      ctx.drawImage(tree, -bx, -by);
      ctx.restore();
      // Petals drifting down to the water.
      for (const p of petals) {
        const u = mod(t + p.off, p.life) / p.life;
        const x = p.x + u * Re * 0.9 + Math.sin(u * 7 + p.ph) * Re * 0.07;
        const y = p.y + u * (waterY - p.y);
        const a = Math.min(1, u * 8) * (1 - Math.pow(u, 6)) * 0.85;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * 1.6 + p.ph);
        ctx.fillStyle = `rgba(250, 246, 240, ${a})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, Math.max(1, Re * 0.012), Math.max(0.6, Re * 0.006), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // Birds crossing, now and then.
      const u = mod(t, 40) / 40;
      const fx = -w * 0.1 + u * w * 1.3;
      const fy = Math.max(h * 0.05, cy - Re * 1.2) + Math.sin(u * 4) * h * 0.015;
      ctx.strokeStyle = "rgba(245, 242, 236, 0.85)";
      ctx.lineWidth = Math.max(1, m / 600);
      ctx.beginPath();
      for (const b of birds) {
        const x = fx + b.dx;
        const y = fy + b.dy;
        const span = m * 0.009;
        const flap = Math.sin(t * 7 + b.ph) * 0.6;
        ctx.moveTo(x - span, y - span * flap);
        ctx.quadraticCurveTo(x - span * 0.4, y - span * 0.2, x, y);
        ctx.quadraticCurveTo(x + span * 0.4, y - span * 0.2, x + span, y - span * flap);
      }
      ctx.stroke();
    },
  };
}

// ---------------------------------------------------------------- torii in the mist

/** A torii: two pillars, a tie beam through them, and a curved top beam with upturned ends. */
function toriiPath(g: CanvasRenderingContext2D, x: number, base: number, s: number, red: string, ink: string): void {
  const pw = s * 0.075;
  const span = s * 0.62;
  const top = base - s;
  // Pillars, leaning in a little.
  g.fillStyle = red;
  for (const side of [-1, 1]) {
    const px = x + side * span * 0.5;
    g.beginPath();
    g.moveTo(px - pw * 0.55, base);
    g.lineTo(px + pw * 0.55, base);
    g.lineTo(px + pw * 0.45 - side * s * 0.015, top + s * 0.14);
    g.lineTo(px - pw * 0.45 - side * s * 0.015, top + s * 0.14);
    g.closePath();
    g.fill();
    // A dark band at the foot.
    g.fillStyle = ink;
    g.fillRect(px - pw * 0.6, base - s * 0.06, pw * 1.2, s * 0.06);
    g.fillStyle = red;
  }
  // The tie beam, running through the pillars.
  g.fillRect(x - span * 0.62, top + s * 0.3, span * 1.24, s * 0.055);
  // The plaque post in the middle.
  g.fillRect(x - pw * 0.35, top + s * 0.14, pw * 0.7, s * 0.17);
  // The lower top beam.
  g.fillRect(x - span * 0.66, top + s * 0.12, span * 1.32, s * 0.05);
  // The curved top beam, black on top, rising at the ends.
  const k = span * 0.82;
  for (const [fill, lift, thick] of [
    [red, 0, s * 0.075],
    [ink, s * 0.035, s * 0.04],
  ] as [string, number, number][]) {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(x - k, top - s * 0.02 - lift);
    g.quadraticCurveTo(x, top + s * 0.07 - lift, x + k, top - s * 0.02 - lift);
    g.lineTo(x + k * 0.96, top - s * 0.02 - lift + thick);
    g.quadraticCurveTo(x, top + s * 0.07 - lift + thick, x - k * 0.96, top - s * 0.02 - lift + thick);
    g.closePath();
    g.fill();
  }
}

function torii(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(31);
  const m = Math.min(w, h);
  const horizon = Math.round(h * 0.66);
  const ink = mix(c.bg, "#000000", 0.55);
  const red = c.accent;
  const gx = w * 0.5;
  const gs = m * 0.5;

  // Sky, moon, mountains, the gate and its reflection: drawn once.
  const [back, bg] = layer(w, h);
  const sky = bg.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, ink);
  sky.addColorStop(0.65, mix(ink, red, 0.12));
  sky.addColorStop(1, mix(ink, red, 0.32));
  bg.fillStyle = sky;
  bg.fillRect(0, 0, w, horizon);
  for (let i = 0; i < Math.min(220, (w * h) / 6000); i++) {
    bg.fillStyle = `rgba(255, 240, 240, ${0.15 + r() * 0.5})`;
    bg.fillRect(r() * w, r() * horizon * 0.7, 1, 1);
  }
  const mr = m * 0.12;
  const mx = w * 0.72;
  const my = h * 0.24;
  const halo = bg.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3.4);
  halo.addColorStop(0, rgba(mix(red, "#ffffff", 0.5), 0.22));
  halo.addColorStop(1, rgba(red, 0));
  bg.fillStyle = halo;
  bg.fillRect(0, 0, w, horizon);
  const face = bg.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
  face.addColorStop(0, "#fff6f0");
  face.addColorStop(1, mix(red, "#ffffff", 0.62));
  bg.fillStyle = face;
  bg.beginPath();
  bg.arc(mx, my, mr, 0, Math.PI * 2);
  bg.fill();
  // Two ranges of mountains, the far one paler.
  for (const [lift, rough, tone] of [
    [0.2, 0.16, 0.22],
    [0.08, 0.1, 0.08],
  ] as [number, number, number][]) {
    bg.fillStyle = mix(ink, red, tone);
    bg.beginPath();
    bg.moveTo(0, horizon);
    let y = horizon - h * lift;
    for (let x = 0; x <= w + 30; x += 30) {
      y = Math.max(horizon - h * (lift + rough), Math.min(horizon - h * lift * 0.3, y + (r() - 0.5) * h * rough * 0.5));
      bg.lineTo(x, y);
    }
    bg.lineTo(w, horizon);
    bg.closePath();
    bg.fill();
  }
  // Still water.
  const water = bg.createLinearGradient(0, horizon, 0, h);
  water.addColorStop(0, mix(ink, red, 0.2));
  water.addColorStop(1, ink);
  bg.fillStyle = water;
  bg.fillRect(0, horizon, w, h - horizon);
  // The moon's path on the water.
  const path = bg.createLinearGradient(mx - mr, 0, mx + mr, 0);
  path.addColorStop(0, rgba("#ffffff", 0));
  path.addColorStop(0.5, rgba(mix(red, "#ffffff", 0.6), 0.16));
  path.addColorStop(1, rgba("#ffffff", 0));
  bg.fillStyle = path;
  bg.fillRect(mx - mr, horizon, mr * 2, h - horizon);
  // The gate's reflection, then the gate.
  bg.save();
  bg.globalAlpha = 0.32;
  bg.translate(0, (horizon + s1(m)) * 2);
  bg.scale(1, -1);
  toriiPath(bg, gx, horizon + s1(m), gs, red, ink);
  bg.restore();
  toriiPath(bg, gx, horizon + s1(m), gs, red, ink);

  // Mist: a soft band drawn once and slid along.
  const mistBand = (seed: number, height: number, alpha: number) => {
    const rr = seeded(seed);
    const [cv, g] = layer(w, height);
    // Wide, flat puffs that fade out well inside the band, so it has no edges.
    const stretch = 3;
    g.scale(stretch, 1);
    for (let i = 0; i < 30; i++) {
      const x = (rr() * w) / stretch;
      const y = height * (0.45 + rr() * 0.1);
      const rad = height * (0.3 + rr() * 0.15);
      for (const dx of [-w / stretch, 0, w / stretch]) {
        const puff = g.createRadialGradient(x + dx, y, 0, x + dx, y, rad);
        puff.addColorStop(0, `rgba(255, 236, 236, ${alpha})`);
        puff.addColorStop(1, "rgba(255, 236, 236, 0)");
        g.fillStyle = puff;
        g.fillRect(x + dx - rad, y - rad, rad * 2, rad * 2);
      }
    }
    return cv;
  };
  const mists = [
    { band: mistBand(5, h * 0.22, 0.08), y: horizon - h * 0.16, speed: 9 },
    { band: mistBand(6, h * 0.2, 0.1), y: horizon - h * 0.05, speed: -14 },
    { band: mistBand(7, h * 0.24, 0.07), y: horizon + h * 0.08, speed: 20 },
  ];
  const flies = Array.from({ length: 22 }, () => ({ x: r() * w, y: horizon - r() * h * 0.3, rise: 4 + r() * 8, amp: 10 + r() * 30, f: 0.2 + r() * 0.5, p: r() * 6.3, s: 1 + r() * 1.6 }));
  const ripples = Array.from({ length: 18 }, () => ({ y: horizon + r() * (h - horizon), w: m * (0.05 + r() * 0.15), x: r() * w, sp: 6 + r() * 10, p: r() * 6.3 }));

  return {
    draw(ctx, t) {
      ctx.drawImage(back, 0, 0);
      // Slow ripples crossing the water.
      ctx.strokeStyle = rgba(mix(red, "#ffffff", 0.5), 0.12);
      ctx.lineWidth = Math.max(1, m / 900);
      for (const q of ripples) {
        const x = mod(q.x + t * q.sp, w + q.w * 2) - q.w;
        const a = 0.5 + 0.5 * Math.sin(t * 0.7 + q.p);
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.moveTo(x, q.y);
        ctx.lineTo(x + q.w, q.y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      for (const s of mists) slide(ctx, s.band, -t * s.speed, s.y);
      for (const f of flies) {
        const y = horizon - mod(horizon - f.y + t * f.rise, h * 0.45);
        const x = f.x + Math.sin(t * f.f + f.p) * f.amp;
        ctx.fillStyle = rgba(mix(red, "#ffd9a0", 0.6), 0.35 + 0.35 * Math.sin(t * 1.7 + f.p));
        ctx.beginPath();
        ctx.arc(x, y, f.s, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  };
}

/** How far the gate stands into the water. */
const s1 = (m: number) => m * 0.035;

// ---------------------------------------------------------------- spider lilies

/** One spider lily head: six thin curled petals and long stamens sweeping up. */
function lilyHead(size: number, red: string): HTMLCanvasElement {
  const [cv, g] = layer(size * 2.4, size * 2.4);
  const o = size * 1.2;
  g.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i - 2.5) * 0.55;
    const ex = o + Math.cos(a) * size * 0.55;
    const ey = o + Math.sin(a) * size * 0.55 + size * 0.15;
    // Petal: out, then curling back.
    g.strokeStyle = red;
    g.lineWidth = Math.max(1, size * 0.09);
    g.beginPath();
    g.moveTo(o, o + size * 0.2);
    g.quadraticCurveTo(o + Math.cos(a) * size * 0.3, o + Math.sin(a) * size * 0.2, ex, ey);
    g.quadraticCurveTo(ex + Math.cos(a + 1.2) * size * 0.18, ey + size * 0.12, ex - Math.cos(a) * size * 0.08, ey + size * 0.16);
    g.stroke();
    // Stamen: long, curving up and out, with a dot.
    const sa = -Math.PI / 2 + (i - 2.5) * 0.38;
    const sx = o + Math.cos(sa) * size * 1.05;
    const sy = o + Math.sin(sa) * size * 1.05;
    g.strokeStyle = mix(red, "#ffffff", 0.15);
    g.lineWidth = Math.max(0.6, size * 0.025);
    g.beginPath();
    g.moveTo(o, o + size * 0.15);
    g.quadraticCurveTo(o + Math.cos(sa) * size * 0.2, o - size * 0.1, sx, sy);
    g.stroke();
    g.fillStyle = mix(red, "#ffe0a0", 0.5);
    g.beginPath();
    g.arc(sx, sy, Math.max(0.8, size * 0.04), 0, Math.PI * 2);
    g.fill();
  }
  return cv;
}

function higanbana(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(47);
  const m = Math.min(w, h);
  const ink = mix(c.bg, "#000000", 0.5);
  const red = c.accent;
  const ground = h * 0.62;

  const [back, bg] = layer(w, h);
  const sky = bg.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, ink);
  sky.addColorStop(0.55, mix(ink, red, 0.1));
  sky.addColorStop(1, mix(ink, red, 0.05));
  bg.fillStyle = sky;
  bg.fillRect(0, 0, w, h);
  for (let i = 0; i < Math.min(200, (w * h) / 7000); i++) {
    bg.fillStyle = `rgba(255, 235, 235, ${0.1 + r() * 0.45})`;
    bg.fillRect(r() * w, r() * ground * 0.8, 1, 1);
  }
  // A thin crescent moon.
  const mr = m * 0.07;
  const mx = w * 0.18;
  const my = h * 0.2;
  const halo = bg.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4);
  halo.addColorStop(0, rgba(red, 0.16));
  halo.addColorStop(1, rgba(red, 0));
  bg.fillStyle = halo;
  bg.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
  const [moon, mg] = layer(mr * 2 + 4, mr * 2 + 4);
  const o = mr + 2;
  mg.fillStyle = mix(red, "#fff4ee", 0.8);
  mg.beginPath();
  mg.arc(o, o, mr, 0, Math.PI * 2);
  mg.fill();
  mg.globalCompositeOperation = "destination-out";
  mg.beginPath();
  mg.arc(o + mr * 0.42, o - mr * 0.2, mr * 0.92, 0, Math.PI * 2);
  mg.fill();
  bg.drawImage(moon, mx - o, my - o);
  // A dark hill line and the field.
  bg.fillStyle = mix(ink, red, 0.06);
  bg.beginPath();
  bg.moveTo(0, h);
  bg.lineTo(0, ground);
  for (let x = 0; x <= w + 40; x += 40) bg.lineTo(x, ground - Math.sin(x / w * Math.PI * 1.3 + 0.4) * h * 0.04 - r() * h * 0.01);
  bg.lineTo(w, h);
  bg.closePath();
  bg.fill();

  // The flowers, back to front: bigger and lower as they come nearer.
  const n = Math.round(Math.min(70, Math.max(24, w / 22)));
  const flowers = Array.from({ length: n }, () => {
    const depth = r();
    return { x: r() * w, base: ground + depth * (h - ground) * 1.05, len: m * (0.12 + depth * 0.22), size: m * (0.025 + depth * 0.05), phase: r() * 6.3, sway: 0.6 + r() * 0.6, depth };
  }).sort((a, b) => a.depth - b.depth);
  const heads = new Map<number, HTMLCanvasElement>();
  const headFor = (size: number) => {
    const key = Math.round(size);
    if (!heads.has(key)) heads.set(key, lilyHead(Math.max(4, key), red));
    return heads.get(key)!;
  };
  const stem = mix(ink, "#2f5a2a", 0.5);
  const drifting = Array.from({ length: 26 }, () => ({ x: r() * w, y: r() * h, sp: 8 + r() * 16, amp: 20 + r() * 40, f: 0.2 + r() * 0.4, p: r() * 6.3, s: 1.2 + r() * 2.2 }));

  return {
    draw(ctx, t) {
      ctx.drawImage(back, 0, 0);
      const wind = Math.sin(t * 0.25) * 0.5 + 0.5;
      ctx.lineCap = "round";
      for (const f of flowers) {
        const bend = (Math.sin(t * f.sway + f.phase) * 0.5 + wind * 0.6) * f.len * 0.18;
        const tx = f.x + bend;
        const ty = f.base - f.len;
        ctx.strokeStyle = stem;
        ctx.lineWidth = Math.max(1, f.size * 0.12);
        ctx.beginPath();
        ctx.moveTo(f.x, f.base);
        ctx.quadraticCurveTo(f.x + bend * 0.2, f.base - f.len * 0.5, tx, ty);
        ctx.stroke();
        const head = headFor(f.size);
        ctx.globalAlpha = 0.55 + f.depth * 0.45;
        ctx.drawImage(head, tx - head.width / 2, ty - head.height / 2 - f.size * 0.2);
        ctx.globalAlpha = 1;
      }
      // Red motes on the wind.
      for (const d of drifting) {
        const x = mod(d.x + t * d.sp, w + 20) - 10;
        const y = mod(d.y - t * d.sp * 0.3 + Math.sin(t * d.f + d.p) * d.amp, h);
        ctx.fillStyle = rgba(red, 0.35 + 0.3 * Math.sin(t + d.p));
        ctx.beginPath();
        ctx.arc(x, y, d.s, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  };
}

// ---------------------------------------------------------------- maple fall

/** A maple leaf: seven points, the middle one longest, on a short stalk. */
function mapleLeaf(size: number, fill: string, vein: string): HTMLCanvasElement {
  const [cv, g] = layer(size * 2.2, size * 2.2);
  const o = size * 1.1;
  const lobes = [
    [-90, 1.0],
    [-45, 0.82],
    [-5, 0.7],
    [40, 0.42],
    [140, 0.42],
    [185, 0.7],
    [225, 0.82],
  ];
  g.fillStyle = fill;
  g.beginPath();
  lobes.forEach(([deg, len], i) => {
    const a = (deg * Math.PI) / 180;
    const next = lobes[(i + 1) % lobes.length];
    const between = ((deg + (next[0] < deg ? next[0] + 360 : next[0])) / 2) * (Math.PI / 180);
    const px = o + Math.cos(a) * size * len;
    const py = o + Math.sin(a) * size * len;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
    g.lineTo(o + Math.cos(between) * size * 0.32, o + Math.sin(between) * size * 0.32);
  });
  g.closePath();
  g.fill();
  g.strokeStyle = vein;
  g.lineWidth = Math.max(0.6, size * 0.05);
  for (const [deg, len] of lobes) {
    const a = (deg * Math.PI) / 180;
    g.beginPath();
    g.moveTo(o, o);
    g.lineTo(o + Math.cos(a) * size * len * 0.8, o + Math.sin(a) * size * len * 0.8);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(o, o);
  g.lineTo(o, o + size * 0.55);
  g.stroke();
  return cv;
}

function momiji(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(53);
  const m = Math.min(w, h);
  const ink = mix(c.bg, "#000000", 0.5);
  const horizon = h * 0.7;

  const [back, bg] = layer(w, h);
  const sky = bg.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, ink);
  sky.addColorStop(0.5, mix(ink, c.accent, 0.26));
  sky.addColorStop(1, mix(ink, c.accent2, 0.62));
  bg.fillStyle = sky;
  bg.fillRect(0, 0, w, h);
  // A low setting sun.
  const sr = m * 0.16;
  const sx = w * 0.3;
  const sy = horizon - sr * 0.35;
  const glow = bg.createRadialGradient(sx, sy, sr * 0.6, sx, sy, sr * 4);
  glow.addColorStop(0, rgba(c.accent2, 0.42));
  glow.addColorStop(1, rgba(c.accent2, 0));
  bg.fillStyle = glow;
  bg.fillRect(0, 0, w, h);
  const disc = bg.createRadialGradient(sx, sy - sr * 0.3, sr * 0.1, sx, sy, sr);
  disc.addColorStop(0, mix(c.accent2, "#fff1d6", 0.6));
  disc.addColorStop(1, mix(c.accent2, c.accent, 0.3));
  bg.fillStyle = disc;
  bg.beginPath();
  bg.arc(sx, sy, sr, 0, Math.PI * 2);
  bg.fill();
  // Thin clouds across it.
  bg.fillStyle = rgba(ink, 0.55);
  for (let i = 0; i < 4; i++) bg.fillRect(sx - sr * (1.6 - i * 0.2), sy - sr * 0.5 + i * sr * 0.32, sr * (2.4 + r()), Math.max(1, sr * 0.05));
  // Hills, a pagoda on the near one, and a maple tree's dark branches.
  for (const [lift, tone] of [
    [0.14, 0.2],
    [0.05, 0.06],
  ] as [number, number][]) {
    bg.fillStyle = mix(ink, c.accent, tone);
    bg.beginPath();
    bg.moveTo(0, h);
    for (let x = 0; x <= w + 30; x += 30) bg.lineTo(x, horizon - h * lift * (0.5 + 0.5 * Math.sin(x / w * Math.PI * 1.6 + lift * 20)) - r() * h * 0.01);
    bg.lineTo(w, h);
    bg.closePath();
    bg.fill();
  }
  const px = w * 0.74;
  const pBase = horizon - h * 0.05;
  const ps = m * 0.32;
  bg.fillStyle = ink;
  for (let i = 0; i < 5; i++) {
    const y = pBase - (i * ps) / 5.2;
    const wide = ps * (0.36 - i * 0.05);
    bg.fillRect(px - wide * 0.32, y - ps * 0.12, wide * 0.64, ps * 0.12);
    bg.beginPath();
    bg.moveTo(px - wide * 0.62, y - ps * 0.1);
    bg.quadraticCurveTo(px, y - ps * 0.17, px + wide * 0.62, y - ps * 0.1);
    bg.lineTo(px + wide * 0.5, y - ps * 0.14);
    bg.lineTo(px - wide * 0.5, y - ps * 0.14);
    bg.closePath();
    bg.fill();
  }
  bg.fillRect(px - ps * 0.006, pBase - ps * 1.18, ps * 0.012, ps * 0.26);
  // A branch from the top-right corner.
  bg.strokeStyle = ink;
  bg.lineCap = "round";
  let bx = w + 10;
  let by = h * 0.04;
  const twigs: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const nx = bx - w * 0.045 - r() * w * 0.02;
    const ny = by + (r() - 0.2) * h * 0.04;
    bg.lineWidth = Math.max(1, (10 - i) * (m / 900));
    bg.beginPath();
    bg.moveTo(bx, by);
    bg.lineTo(nx, ny);
    bg.stroke();
    twigs.push([nx, ny]);
    bx = nx;
    by = ny;
  }
  const tones = [c.accent, c.accent2, mix(c.accent, c.accent2, 0.5), mix(c.accent2, "#ffd27a", 0.4)];
  for (const [tx, ty] of twigs)
    for (let k = 0; k < 4; k++) {
      const s = m * (0.012 + r() * 0.012);
      const leaf = mapleLeaf(s, tones[Math.floor(r() * tones.length)], rgba(ink, 0.5));
      bg.save();
      bg.translate(tx + (r() - 0.5) * m * 0.06, ty + r() * m * 0.04);
      bg.rotate(r() * 6.3);
      bg.drawImage(leaf, -leaf.width / 2, -leaf.height / 2);
      bg.restore();
    }

  // The falling leaves: a few drawn sizes, turned and tipped as they fall.
  const sprites = tones.map((tone) => mapleLeaf(m * 0.026, tone, rgba(ink, 0.45)));
  const n = Math.round(Math.min(70, Math.max(24, (w * h) / 22000)));
  const leaves = Array.from({ length: n }, () => ({ x: r() * w, y: r() * h, sp: 14 + r() * 26, drift: -6 - r() * 14, amp: 20 + r() * 50, f: 0.2 + r() * 0.5, p: r() * 6.3, spin: 0.4 + r() * 1.2, k: 0.45 + r() * 0.75, sprite: Math.floor(r() * sprites.length) }));

  return {
    draw(ctx, t) {
      ctx.drawImage(back, 0, 0);
      for (const l of leaves) {
        const y = mod(l.y + l.sp * t, h + 60) - 30;
        const x = mod(l.x + l.drift * t + Math.sin(t * l.f + l.p) * l.amp, w + 60) - 30;
        const sp = sprites[l.sprite];
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * l.spin + l.p);
        ctx.scale(l.k, l.k * (0.35 + 0.65 * Math.abs(Math.sin(t * l.spin * 0.8 + l.p))));
        ctx.globalAlpha = 0.85;
        ctx.drawImage(sp, -sp.width / 2, -sp.height / 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    },
  };
}

// ---------------------------------------------------------------- red sun over the waves

function seigaiha(c: SceneColors, w: number, h: number): Scene {
  const r = seeded(61);
  const m = Math.min(w, h);
  const ink = mix(c.bg, "#000000", 0.45);
  const sea = mix(ink, c.accent2, 0.42);
  const top = h * 0.52;

  const [back, bg] = layer(w, h);
  const sky = bg.createLinearGradient(0, 0, 0, top);
  sky.addColorStop(0, ink);
  sky.addColorStop(1, mix(ink, c.accent, 0.16));
  bg.fillStyle = sky;
  bg.fillRect(0, 0, w, h);
  const sr = m * 0.2;
  const sx = w * 0.5;
  const sy = top - sr * 0.15;
  const glow = bg.createRadialGradient(sx, sy, sr, sx, sy, sr * 2.6);
  glow.addColorStop(0, rgba(c.accent, 0.25));
  glow.addColorStop(1, rgba(c.accent, 0));
  bg.fillStyle = glow;
  bg.fillRect(0, 0, w, top);
  bg.fillStyle = c.accent;
  bg.beginPath();
  bg.arc(sx, sy, sr, 0, Math.PI * 2);
  bg.fill();
  // Bands of cloud across the sun, like an old print.
  for (let i = 0; i < 5; i++) {
    const y = sy - sr * 0.7 + i * sr * 0.32 + r() * sr * 0.05;
    const x = sx - sr * (1.3 + r() * 0.8);
    const len = sr * (1.4 + r() * 1.4);
    bg.fillStyle = rgba(ink, 0.8);
    bg.beginPath();
    bg.roundRect(x, y, len, Math.max(2, sr * 0.07), sr * 0.035);
    bg.fill();
  }

  // One row of wave scales, drawn once per size: rings inside rings.
  const row = (R: number, shade: string, line: string) => {
    const cols = Math.ceil(w / (R * 2)) + 1;
    const [cv, g] = layer(cols * R * 2, R * 1.1);
    // Solid along the foot of the row, where neighbouring scales leave gaps.
    g.fillStyle = shade;
    g.fillRect(0, R * 0.55, cv.width, R * 0.55);
    for (let i = 0; i <= cols; i++) {
      const cx = i * R * 2;
      for (let k = 5; k >= 1; k--) {
        g.fillStyle = k % 2 ? shade : mix(shade, line, 0.12);
        g.beginPath();
        g.arc(cx, R * 1.1, (R * k) / 5, Math.PI, 0);
        g.closePath();
        g.fill();
        g.strokeStyle = line;
        g.lineWidth = Math.max(1, R / 28);
        g.beginPath();
        g.arc(cx, R * 1.1, Math.max(0.5, (R * k) / 5 - g.lineWidth), Math.PI, 0);
        g.stroke();
      }
    }
    return cv;
  };
  const rows: { band: HTMLCanvasElement; y: number; R: number; speed: number; p: number }[] = [];
  let y = top;
  let R = m * 0.035;
  let i = 0;
  while (y < h + R && i < 30) {
    const near = (y - top) / (h - top);
    const shade = mix(sea, ink, 0.45 - near * 0.35);
    const line = mix(sea, "#f3efe6", 0.25 + near * 0.3);
    rows.push({ band: row(R, shade, line), y, R, speed: 4 + near * 10, p: i % 2 ? R : 0 });
    y += R * 0.5;
    R *= 1.06;
    i++;
  }
  const birds = Array.from({ length: 4 }, () => ({ x: r() * w, y: h * (0.12 + r() * 0.25), sp: 10 + r() * 12, p: r() * 6.3, s: m * (0.01 + r() * 0.008) }));

  return {
    draw(ctx, t) {
      ctx.drawImage(back, 0, 0);
      for (const b of birds) {
        const x = mod(b.x + t * b.sp, w + 40) - 20;
        const flap = Math.sin(t * 5 + b.p) * b.s * 0.6;
        ctx.strokeStyle = rgba(ink, 0.9);
        ctx.lineWidth = Math.max(1, b.s * 0.22);
        ctx.beginPath();
        ctx.moveTo(x - b.s, b.y - flap);
        ctx.quadraticCurveTo(x - b.s * 0.4, b.y - b.s * 0.3, x, b.y);
        ctx.quadraticCurveTo(x + b.s * 0.4, b.y - b.s * 0.3, x + b.s, b.y - flap);
        ctx.stroke();
      }
      // The sea: each row rocking a little and sliding along, back to front.
      rows.forEach((q, k) => {
        const bob = Math.sin(t * 0.8 + k * 0.6) * q.R * 0.06;
        slide(ctx, q.band, q.p + t * q.speed * (k % 2 ? 1 : -1), q.y - q.R * 1.1 + bob);
      });
    },
  };
}
