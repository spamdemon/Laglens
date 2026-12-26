// Kakusei Chess in 3D: a lacquer-and-obsidian board and pieces in dark armour,
// built from shapes here (no models or textures from anywhere else). Red's armour
// glows crimson, purple's violet. Renders only when something changes.
import * as THREE from "three";
import { kindOf, sideOf, type Kind, type Side } from "./rules.ts";

export interface View {
  board: string[];
  selected: number;
  targets: number[];
  last: [number, number] | null;
  /** The king in check, or -1. */
  check: number;
  /** Look from purple's side. */
  flip: boolean;
  /** The move just played, to animate (from, to); a capture fades the piece that stood there. */
  moved?: { from: number; to: number; rookFrom?: number; rookTo?: number; epTaken?: number } | null;
}

export interface Scene3D {
  set(v: View): void;
  /** Turns the board by degrees around its middle. */
  turn(deg: number): void;
  /** Looks straight down, or back at an angle. */
  overhead(on: boolean): void;
  dispose(): void;
}

const GLOW: Record<Side, number> = { r: 0xff2b3d, p: 0xa64dff };
const STEEL: Record<Side, number> = { r: 0x6a2a32, p: 0x46307a };

const v2 = (x: number, y: number) => new THREE.Vector2(x, y);
const lathe = (pts: [number, number][], seg = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => v2(x, y)), seg);

/** Builds one piece facing +z, with meshes tagged by the material they want. */
function build(kind: Kind): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: "armour" | "plate" | "glow", at?: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]) => {
    const m = new THREE.Mesh(geo);
    m.userData.mat = mat;
    if (at) m.position.set(...at);
    if (rot) m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  // Every piece stands on a plinth with a glowing band.
  add(lathe([[0, 0], [0.4, 0], [0.42, 0.025], [0.42, 0.07], [0.37, 0.1], [0.31, 0.12], [0, 0.12]]), "plate");
  add(new THREE.TorusGeometry(0.418, 0.012, 8, 48), "glow", [0, 0.07, 0], [Math.PI / 2, 0, 0]);
  const slit = (y: number, z: number, w = 0.14) => add(new THREE.BoxGeometry(w, 0.022, 0.03), "glow", [0, y, z]);
  const pauldrons = (y: number, x: number, r: number) => {
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), "plate", [s * x, y, 0], [0, 0, s * -0.35], [1, 0.75, 1.1]);
  };
  switch (kind) {
    case "p": {
      // Foot soldier: a round-helmed spearman, visor down.
      add(lathe([[0, 0.12], [0.26, 0.12], [0.2, 0.2], [0.16, 0.34], [0.2, 0.44], [0.22, 0.5], [0.12, 0.56], [0, 0.56]]), "armour");
      pauldrons(0.5, 0.17, 0.085);
      add(new THREE.SphereGeometry(0.15, 28, 18), "armour", [0, 0.67, 0], undefined, [1, 1.08, 1.05]);
      add(new THREE.CylinderGeometry(0.2, 0.21, 0.025, 32), "plate", [0, 0.62, 0]);
      add(new THREE.BoxGeometry(0.025, 0.06, 0.3), "plate", [0, 0.82, 0]);
      slit(0.67, 0.148);
      break;
    }
    case "r": {
      // Bastion: a broad tower of plate with battlements and one arrow-slit of light.
      add(lathe([[0, 0.12], [0.31, 0.12], [0.27, 0.2], [0.25, 0.48], [0.27, 0.68], [0.31, 0.74], [0.31, 0.86], [0, 0.86]]), "armour");
      add(new THREE.TorusGeometry(0.31, 0.012, 8, 40), "glow", [0, 0.745, 0], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        add(new THREE.BoxGeometry(0.13, 0.14, 0.09), "plate", [Math.sin(a) * 0.245, 0.93, Math.cos(a) * 0.245], [0, a, 0]);
      }
      add(new THREE.BoxGeometry(0.035, 0.24, 0.04), "glow", [0, 0.46, 0.25]);
      break;
    }
    case "n": {
      // War-horse: an armoured horse's head, a crest of blades down the neck, one burning eye a side.
      add(lathe([[0, 0.12], [0.28, 0.12], [0.22, 0.22], [0.2, 0.32], [0, 0.32]]), "armour");
      const s = new THREE.Shape();
      s.moveTo(-0.16, 0.3);
      s.lineTo(-0.2, 0.55);
      s.quadraticCurveTo(-0.22, 0.86, -0.05, 0.98);
      s.lineTo(-0.03, 1.1);
      s.lineTo(0.05, 0.97);
      s.quadraticCurveTo(0.2, 0.92, 0.31, 0.74);
      s.lineTo(0.35, 0.62);
      s.quadraticCurveTo(0.31, 0.55, 0.2, 0.6);
      s.lineTo(0.08, 0.62);
      s.quadraticCurveTo(0.11, 0.45, 0.16, 0.3);
      s.closePath();
      const head = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 3, curveSegments: 12 });
      head.translate(0, 0, -0.1);
      add(head, "armour", undefined, [0, -Math.PI / 2, 0]);
      // The chanfron: a plate down the face.
      add(new THREE.BoxGeometry(0.05, 0.28, 0.03), "plate", [0, 0.78, 0.2], [-0.95, 0, 0]);
      for (const x of [-1, 1]) add(new THREE.SphereGeometry(0.03, 12, 8), "glow", [x * 0.14, 0.84, 0.1]);
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        add(new THREE.ConeGeometry(0.035, 0.16, 10), "plate", [0, 0.52 + t * 0.4, -0.21 + t * 0.12], [-1.9 + t * 0.5, 0, 0]);
      }
      break;
    }
    case "b": {
      // Oracle: a hooded seer in plate, the hood split by a line of light.
      add(lathe([[0, 0.12], [0.27, 0.12], [0.2, 0.22], [0.15, 0.42], [0.17, 0.58], [0.2, 0.7], [0.17, 0.82], [0.12, 0.95], [0.06, 1.06], [0, 1.15]]), "armour");
      add(new THREE.TorusGeometry(0.18, 0.016, 8, 36), "plate", [0, 0.58, 0], [Math.PI / 2, 0, 0]);
      pauldrons(0.6, 0.14, 0.08);
      add(new THREE.BoxGeometry(0.03, 0.26, 0.36), "glow", [0, 0.9, 0], [0, 0, 0.5]);
      add(new THREE.TorusGeometry(0.17, 0.012, 8, 24, Math.PI * 0.55), "glow", [0, 0.78, 0], [Math.PI / 2, 0, Math.PI * 0.225 + Math.PI / 2]);
      break;
    }
    case "q": {
      // Marshal: the general of the field, a ring of blades and a heart of light.
      add(lathe([[0, 0.12], [0.3, 0.12], [0.22, 0.24], [0.16, 0.5], [0.2, 0.72], [0.24, 0.86], [0.17, 0.95], [0.18, 1.0], [0.23, 1.12], [0, 1.12]]), "armour");
      add(new THREE.TorusGeometry(0.24, 0.012, 8, 40), "glow", [0, 0.86, 0], [Math.PI / 2, 0, 0]);
      pauldrons(0.78, 0.2, 0.1);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const blade = add(new THREE.ConeGeometry(0.035, 0.22, 4), "plate", [Math.sin(a) * 0.2, 1.21, Math.cos(a) * 0.2]);
        blade.rotation.set(Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22);
      }
      add(new THREE.SphereGeometry(0.075, 20, 14), "glow", [0, 1.22, 0]);
      slit(0.93, 0.17, 0.16);
      break;
    }
    case "k": {
      // Sovereign: the tallest, horned helm, a cloak behind and a sword-cross above.
      add(lathe([[0, 0.12], [0.32, 0.12], [0.24, 0.24], [0.18, 0.55], [0.21, 0.8], [0.26, 0.95], [0.2, 1.04], [0.18, 1.12], [0.2, 1.2], [0, 1.22]]), "armour");
      add(new THREE.CylinderGeometry(0.2, 0.34, 0.82, 28, 1, true, Math.PI * 0.5, Math.PI), "armour", [0, 0.6, -0.02]);
      add(new THREE.TorusGeometry(0.26, 0.013, 8, 40), "glow", [0, 0.95, 0], [Math.PI / 2, 0, 0]);
      pauldrons(0.88, 0.22, 0.11);
      for (const x of [-1, 1]) {
        const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x * 0.16, 1.12, 0), new THREE.Vector3(x * 0.38, 1.2, -0.04), new THREE.Vector3(x * 0.33, 1.46, -0.12));
        add(new THREE.TubeGeometry(c, 16, 0.028, 8), "plate");
        add(new THREE.ConeGeometry(0.028, 0.1, 8), "plate", [x * 0.33, 1.5, -0.13], [-0.25, 0, x * 0.15]);
      }
      add(new THREE.BoxGeometry(0.035, 0.36, 0.07), "plate", [0, 1.42, 0]);
      add(new THREE.BoxGeometry(0.22, 0.04, 0.06), "plate", [0, 1.4, 0]);
      add(new THREE.OctahedronGeometry(0.045), "glow", [0, 1.4, 0.04]);
      slit(1.1, 0.19, 0.17);
      break;
    }
  }
  return g;
}

function materials(side: Side) {
  return {
    armour: new THREE.MeshStandardMaterial({ color: STEEL[side], metalness: 0.75, roughness: 0.36, side: THREE.DoubleSide }),
    plate: new THREE.MeshStandardMaterial({ color: 0x3a3842, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide }),
    glow: new THREE.MeshStandardMaterial({ color: GLOW[side], emissive: GLOW[side], emissiveIntensity: 1.6, metalness: 0.2, roughness: 0.5 }),
  };
}

const sqPos = (s: number) => new THREE.Vector3((s & 7) - 3.5, 0, 3.5 - (s >> 3));

/** Makes the 3D board in `el`, or returns null where this PC can't draw 3D. */
/** Can this PC draw WebGL2? Asked quietly, so a PC without it gets the flat board and no console error. */
function canDraw(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function createScene(el: HTMLElement, onSquare: (s: number) => void, opts: { reducedMotion: boolean }): Scene3D | null {
  if (!canDraw()) return null;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    if (!renderer.getContext()) return null;
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.className = "chess-canvas";
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x07060a, 16, 30);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  scene.add(new THREE.HemisphereLight(0xb8b4cc, 0x1a1220, 1.4));
  // A soft light from the viewer's side, so the armour reads from the front.
  const fill = new THREE.DirectionalLight(0xd8d0ff, 0.9);
  fill.position.set(-3, 5, 9);
  scene.add(fill);
  const key = new THREE.DirectionalLight(0xfff1e6, 2.2);
  key.position.set(4, 10, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  key.shadow.bias = -0.0006;
  scene.add(key);
  const redRim = new THREE.PointLight(GLOW.r, 18, 14, 2);
  redRim.position.set(-3, 2.2, 6.5);
  const purpleRim = new THREE.PointLight(GLOW.p, 22, 14, 2);
  purpleRim.position.set(3, 2.2, -6.5);
  scene.add(redRim, purpleRim);

  // The board: obsidian and grey lacquer, a frame with a red edge on red's side and a purple one on purple's.
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const lightMat = keep(new THREE.MeshStandardMaterial({ color: 0x57515e, metalness: 0.25, roughness: 0.55 }));
  const darkMat = keep(new THREE.MeshStandardMaterial({ color: 0x17141b, metalness: 0.4, roughness: 0.45 }));
  const tileGeo = keep(new THREE.BoxGeometry(1, 0.14, 1));
  const board = new THREE.Group();
  for (let s = 0; s < 64; s++) {
    const light = ((s >> 3) + (s & 7)) % 2 === 1;
    const t = new THREE.Mesh(tileGeo, light ? lightMat : darkMat);
    t.position.copy(sqPos(s)).setY(-0.07);
    t.receiveShadow = true;
    board.add(t);
  }
  const frameMat = keep(new THREE.MeshStandardMaterial({ color: 0x0d0b10, metalness: 0.7, roughness: 0.35 }));
  const frame = new THREE.Mesh(keep(new THREE.BoxGeometry(9.2, 0.3, 9.2)), frameMat);
  frame.position.y = -0.17;
  frame.receiveShadow = true;
  board.add(frame);
  for (const side of ["r", "p"] as Side[]) {
    const edge = new THREE.Mesh(keep(new THREE.BoxGeometry(9.2, 0.04, 0.05)), keep(new THREE.MeshBasicMaterial({ color: GLOW[side] })));
    edge.position.set(0, -0.03, side === "r" ? 4.6 : -4.6);
    board.add(edge);
  }
  // File and rank letters, painted on the frame.
  const label = (text: string, x: number, z: number) => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    if (!g) return;
    g.fillStyle = "#c9b98f";
    g.font = "600 40px 'Shippori Mincho', serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 32, 34);
    const tex = keep(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.32, 0.32)), keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true })));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, -0.01, z);
    board.add(m);
  };
  for (let i = 0; i < 8; i++) {
    label("abcdefgh"[i], i - 3.5, 4.3);
    label("abcdefgh"[i], i - 3.5, -4.3);
    label(String(i + 1), -4.3, 3.5 - i);
    label(String(i + 1), 4.3, 3.5 - i);
  }
  scene.add(board);

  // Pieces: one template per side and kind, cloned (geometry and materials are shared).
  const mats = { r: materials("r"), p: materials("p") };
  for (const m of [...Object.values(mats.r), ...Object.values(mats.p)]) keep(m);
  const templates: Record<string, THREE.Group> = {};
  for (const k of ["k", "q", "r", "b", "n", "p"] as Kind[]) {
    const base = build(k);
    base.traverse((o) => {
      if (o instanceof THREE.Mesh) keep(o.geometry);
    });
    for (const side of ["r", "p"] as Side[]) {
      const t = base.clone(true);
      t.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material = mats[side][o.userData.mat as "armour" | "plate" | "glow"];
      });
      // Each side faces the other; the war-horses turn side-on, so their heads read from the player's seat.
      t.rotation.y = (side === "r" ? Math.PI : 0) + (k === "n" ? -Math.PI / 2 : 0);
      templates[side + k] = t;
    }
  }

  const pieces = new Map<number, THREE.Group>();
  const pieceLayer = new THREE.Group();
  scene.add(pieceLayer);
  const marks = new THREE.Group();
  scene.add(marks);
  const markGeo = {
    square: keep(new THREE.PlaneGeometry(0.96, 0.96)),
    dot: keep(new THREE.CircleGeometry(0.13, 28)),
    ring: keep(new THREE.RingGeometry(0.36, 0.45, 40)),
  };
  const markMat = (color: number, opacity: number) => keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  const MM = {
    selected: markMat(0xf2d27a, 0.38),
    last: markMat(0xc9a24a, 0.22),
    target: markMat(0xf2d27a, 0.75),
    capture: markMat(0xff6a3d, 0.8),
    check: markMat(0xff2b3d, 0.85),
    hover: markMat(0xffffff, 0.12),
  };
  const mark = (geo: THREE.BufferGeometry, mat: THREE.Material, s: number, y = 0.006) => {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(sqPos(s)).setY(y);
    marks.add(m);
    return m;
  };

  // The camera orbits the middle of the board.
  let az = 0;
  let el2 = 0.9;
  let dist = 12.6;
  let flip = false;
  const target = { az: 0, el: 0.9 };
  const place = () => {
    const a = az + (flip ? Math.PI : 0);
    camera.position.set(Math.sin(a) * Math.cos(el2) * dist, Math.sin(el2) * dist, Math.cos(a) * Math.cos(el2) * dist);
    // Aim a little toward the viewer's side, so the near rank isn't cut off (less so from above).
    const lean = 0.7 * Math.cos(el2);
    camera.lookAt(Math.sin(a) * lean, -0.2, Math.cos(a) * lean);
  };

  let w = 0;
  let h = 0;
  const resize = () => {
    w = el.clientWidth || 600;
    h = el.clientHeight || w;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole board in view on a narrow panel.
    dist = 12.6 * Math.max(1, 1.12 / camera.aspect);
    camera.updateProjectionMatrix();
    place();
    draw();
  };

  interface Anim {
    o: THREE.Object3D;
    from: THREE.Vector3;
    to: THREE.Vector3;
    t0: number;
    dur: number;
    hop: number;
    fade?: boolean;
  }
  let anims: Anim[] = [];
  let raf = 0;
  const draw = () => renderer.render(scene, camera);
  const frameLoop = (now: number) => {
    raf = 0;
    anims = anims.filter((a) => {
      const t = Math.min(1, (now - a.t0) / a.dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      if (a.fade) {
        a.o.position.y = -0.5 * e;
        a.o.scale.setScalar(1 - 0.5 * e);
        if (t >= 1) pieceLayer.remove(a.o);
      } else {
        a.o.position.lerpVectors(a.from, a.to, e);
        a.o.position.y = Math.sin(Math.PI * e) * a.hop;
      }
      return t < 1;
    });
    // Ease the camera toward where it was turned.
    const dAz = target.az - az;
    const dEl = target.el - el2;
    const moving = Math.abs(dAz) > 0.001 || Math.abs(dEl) > 0.001;
    if (moving) {
      az += dAz * 0.18;
      el2 += dEl * 0.18;
      place();
    }
    draw();
    if (anims.length || moving) raf = requestAnimationFrame(frameLoop);
  };
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frameLoop);
  };
  const settleCamera = () => {
    if (opts.reducedMotion) {
      az = target.az;
      el2 = target.el;
      place();
      draw();
    } else kick();
  };

  let current: View | null = null;
  let hover = -1;
  const drawMarks = () => {
    marks.clear();
    if (!current) return;
    if (current.last) for (const s of current.last) mark(markGeo.square, MM.last, s);
    if (current.selected >= 0) mark(markGeo.square, MM.selected, current.selected, 0.008);
    for (const s of current.targets) {
      if (current.board[s]) mark(markGeo.ring, MM.capture, s, 0.01);
      else mark(markGeo.dot, MM.target, s, 0.01);
    }
    if (current.check >= 0) mark(markGeo.ring, MM.check, current.check, 0.012);
    if (hover >= 0) mark(markGeo.square, MM.hover, hover, 0.004);
  };

  const put = (s: number, c: string) => {
    const t = templates[(sideOf(c) as Side) + kindOf(c)];
    const o = t.clone(true);
    o.position.copy(sqPos(s));
    pieceLayer.add(o);
    pieces.set(s, o);
    return o;
  };

  const set = (v: View) => {
    const prev = current;
    current = v;
    if (v.flip !== flip) {
      flip = v.flip;
      place();
    }
    const now = performance.now();
    const mv = v.moved;
    if (prev && mv && !opts.reducedMotion && prev.board[mv.from] && v.board[mv.to]) {
      // Animate just the move: the captured piece sinks, the mover glides (the knight leaps).
      const taken = mv.epTaken ?? mv.to;
      const victim = pieces.get(taken);
      if (victim && prev.board[taken]) {
        pieces.delete(taken);
        anims.push({ o: victim, from: victim.position.clone(), to: victim.position.clone(), t0: now, dur: 280, hop: 0, fade: true });
      }
      const mover = pieces.get(mv.from);
      const glide = (o: THREE.Group | undefined, a: number, b: number, hop: number) => {
        if (!o) return;
        pieces.delete(a);
        pieces.set(b, o);
        anims.push({ o, from: sqPos(a), to: sqPos(b), t0: now, dur: 300, hop });
      };
      glide(mover, mv.from, mv.to, kindOf(prev.board[mv.from]) === "n" ? 0.8 : 0.12);
      if (mv.rookFrom !== undefined && mv.rookTo !== undefined) glide(pieces.get(mv.rookFrom), mv.rookFrom, mv.rookTo, 0.12);
      // A promotion turns into its new piece when it lands.
      if (mover && kindOf(v.board[mv.to]) !== kindOf(prev.board[mv.from])) {
        pieceLayer.remove(mover);
        pieces.delete(mv.to);
        const o = put(mv.to, v.board[mv.to]);
        o.position.copy(sqPos(mv.from));
        anims.push({ o, from: sqPos(mv.from), to: sqPos(mv.to), t0: now, dur: 300, hop: 0.12 });
      }
      // Anything else that differs (an undo, a loaded game) is set straight.
      for (let s = 0; s < 64; s++) {
        const has = pieces.get(s);
        if (!v.board[s] && has && !anims.some((a) => a.o === has)) {
          pieceLayer.remove(has);
          pieces.delete(s);
        } else if (v.board[s] && !has) put(s, v.board[s]);
      }
      drawMarks();
      kick();
      return;
    }
    pieceLayer.clear();
    pieces.clear();
    anims = [];
    v.board.forEach((c, s) => c && put(s, c));
    drawMarks();
    draw();
  };

  // Click a square; drag to turn the board.
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const squareAt = (ev: PointerEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    const p = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(p, camera);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return -1;
    const f = Math.floor(hit.x + 4);
    const rank = Math.floor(4 - hit.z);
    return f >= 0 && f < 8 && rank >= 0 && rank < 8 ? rank * 8 + f : -1;
  };
  let drag: { x: number; y: number; az: number; el: number; moved: boolean } | null = null;
  const down = (ev: PointerEvent) => {
    drag = { x: ev.clientX, y: ev.clientY, az: target.az, el: target.el, moved: false };
    renderer.domElement.setPointerCapture?.(ev.pointerId);
  };
  const move = (ev: PointerEvent) => {
    if (drag) {
      const dx = ev.clientX - drag.x;
      const dy = ev.clientY - drag.y;
      if (Math.hypot(dx, dy) > 6) drag.moved = true;
      if (drag.moved) {
        target.az = drag.az - dx * 0.008;
        target.el = Math.min(1.45, Math.max(0.45, drag.el + dy * 0.006));
        az = target.az;
        el2 = target.el;
        place();
        draw();
        return;
      }
    }
    const s = squareAt(ev);
    if (s !== hover) {
      hover = s;
      drawMarks();
      draw();
    }
  };
  const up = (ev: PointerEvent) => {
    const wasDrag = drag?.moved;
    drag = null;
    if (!wasDrag) {
      const s = squareAt(ev);
      if (s >= 0) onSquare(s);
    }
  };
  const leave = () => {
    hover = -1;
    drawMarks();
    draw();
  };
  const cv = renderer.domElement;
  cv.addEventListener("pointerdown", down);
  cv.addEventListener("pointermove", move);
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointerleave", leave);
  const ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();

  return {
    set,
    turn(deg) {
      target.az += (deg * Math.PI) / 180;
      settleCamera();
    },
    overhead(on) {
      target.el = on ? 1.45 : 0.9;
      settleCamera();
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
      cv.removeEventListener("pointerleave", leave);
      for (const d of disposables) d.dispose();
      renderer.dispose();
      cv.remove();
    },
  };
}
