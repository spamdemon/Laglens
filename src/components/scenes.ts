// Kakusei's live wallpapers: six scenes drawn on a canvas. Each frame is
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

/** `hex` mixed towards `with` by `k` (0–1). */
function mix(hex: string, withHex: string, k: number): string {
  const a = rgb(hex);
  const b = rgb(withHex);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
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
