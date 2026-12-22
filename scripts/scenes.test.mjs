// Every live wallpaper, drawn at every size from a hidden 1×1 canvas to a big
// screen, with every theme's colours, on a pretend canvas that complains the
// way Chrome does (a negative radius throws there). Run with `npm run test:scripts`.
import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./ts-resolve-hook.mjs", import.meta.url);

function fakeContext(problems) {
  const state = { lineWidth: 1, globalAlpha: 1 };
  const gradient = { addColorStop: (o) => (o >= 0 && o <= 1) || problems.push(`colour stop at ${o}`) };
  const finite = (name, args) => args.every(Number.isFinite) || problems.push(`${name}(${args.join(", ")})`);
  const calls = {
    arc: (x, y, r) => (finite("arc", [x, y, r]), r < 0 && problems.push(`arc radius ${r}`)),
    ellipse: (x, y, rx, ry) => (rx < 0 || ry < 0) && problems.push(`ellipse radius ${rx}, ${ry}`),
    roundRect: (x, y, w, h, r) => r < 0 && problems.push(`roundRect radius ${r}`),
    createRadialGradient: (...a) => (finite("createRadialGradient", a), (a[2] < 0 || a[5] < 0) && problems.push(`gradient radius ${a[2]}, ${a[5]}`), gradient),
    createLinearGradient: (...a) => (finite("createLinearGradient", a), gradient),
    drawImage: (img) => (!img || !img.width || !img.height) && problems.push("drew an empty canvas"),
    measureText: () => ({ width: 10 }),
  };
  return new Proxy({}, {
    get: (_, k) => (k in state ? state[k] : (calls[k] ?? (() => {}))),
    set: (_, k, v) => ((state[k] = v), true),
  });
}

test("every live wallpaper draws at every size and in every theme without a bad canvas call", async () => {
  const problems = [];
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeContext(problems) }) };
  const { makeScene } = await import("../src/components/scenes.ts");
  const { SCENES, THEMES } = await import("../src/looks.ts");
  assert.equal(SCENES.length, 13);
  const sizes = [[1, 1], [8, 8], [40, 24], [100, 60], [200, 110], [300, 170], [560, 320], [1920, 1080], [400, 1200]];
  const found = new Set();
  for (const { id } of SCENES)
    for (const [w, h] of sizes)
      for (const t of Object.values(THEMES)) {
        problems.length = 0;
        const scene = makeScene(id, { bg: t.bg, accent: t.accent, accent2: t.accent2 }, w, h);
        for (const at of [0, 14.2, 401]) scene.draw(fakeContext(problems), at);
        if (problems.length) found.add(`${id} at ${w}×${h} (${t.name}): ${problems[0]}`);
      }
  assert.deepEqual([...found].slice(0, 10), []);
});

test("wallpaper colours mixed from mixes stay real colours (the Red sun sea is blue, not grey)", async () => {
  const fills = [];
  const capture = () =>
    new Proxy({}, {
      get: (_, k) => (k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop: (o, c) => fills.push(c) }) : () => {}),
      set: (_, k, v) => ((k === "fillStyle" || k === "strokeStyle") && typeof v === "string" && fills.push(v), true),
    });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: capture }) };
  const { makeScene } = await import("../src/components/scenes.ts");
  makeScene("seigaiha", { bg: "#05070b", accent: "#ff3d2e", accent2: "#3f7fd6" }, 800, 450).draw(capture(), 14.2);
  assert.ok(fills.every((c) => !/NaN/.test(c)), "no NaN colours");
  const blue = fills.filter((c) => /^#[0-9a-f]{6}$/.test(c)).map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))).filter(([r, , b]) => b > r + 20);
  assert.ok(blue.length > 20, `the sea's scales are blue (${blue.length} blue colours)`);
});
