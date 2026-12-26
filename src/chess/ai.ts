// Kakusei Chess: the one across the board. Alpha-beta search with a quiet-position
// check on captures, piece-square tables, and a budget so it never keeps you waiting.
import { kindOf, other, pseudo, sideOf, tryPlay, type Kind, type Move, type Pos, type Side, inCheck, key } from "./rules.ts";

export interface Level {
  id: number;
  name: string;
  jp: string;
  blurb: string;
  depth: number;
  /** Centipawns of noise on each root move, so it plays like someone and not a table. */
  noise: number;
  /** How many positions it may look at before it must answer. */
  budget: number;
}

export const LEVELS: Level[] = [
  { id: 1, name: "Foot soldier", jp: "足軽", blurb: "Sees one move ahead, and often not that.", depth: 1, noise: 120, budget: 4_000 },
  { id: 2, name: "Samurai", jp: "侍", blurb: "Looks two moves ahead and takes what you leave.", depth: 2, noise: 40, budget: 20_000 },
  { id: 3, name: "General", jp: "将", blurb: "Three moves ahead, and every capture to the end.", depth: 3, noise: 12, budget: 90_000 },
  { id: 4, name: "Warlord", jp: "覇王", blurb: "Four moves ahead and patient. Bring your best.", depth: 4, noise: 4, budget: 260_000 },
];
export const levelOf = (id: number) => LEVELS.find((l) => l.id === id) ?? LEVELS[1];

export const VALUE: Record<Kind, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables from red's side, a1 first (rank 1 to rank 8).
const T: Record<Kind, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, -20, -20, 10, 10, 5, 5, -5, -10, 0, 0, -10, -5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, 5, 10, 25, 25, 10, 5, 5, 10, 10, 20, 30, 30, 20, 10, 10, 50, 50,
    50, 50, 50, 50, 50, 50, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 5, 5, 0, -20, -40, -30, 5, 10, 15, 15, 10, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 10,
    15, 15, 10, 0, -30, -40, -20, 0, 0, 0, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 5, 0, 0, 0, 0, 5, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 5, 10,
    10, 5, 0, -10, -10, 0, 0, 0, 0, 0, 0, -10, -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 5, 5, 0, 0, 0, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 5, 10, 10, 10, 10, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 5, 0, 0, 0, 0, -10, -10, 5, 5, 5, 5, 5, 0, -10, 0, 0, 5, 5, 5, 5, 0, -5, -5, 0, 5, 5, 5, 5, 0, -5, -10, 0, 5, 5, 5, 5, 0, -10, -10, 0,
    0, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    20, 30, 10, 0, 0, 10, 30, 20, 20, 20, 0, 0, 0, 0, 20, 20, -10, -20, -20, -20, -20, -20, -20, -10, -20, -30, -30, -40, -40, -30, -30, -20, -30, -40, -40, -50, -50, -40, -40, -30, -30,
    -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  ],
};
// In the endgame the king comes out to fight.
const KING_END = [
  -50, -30, -30, -30, -30, -30, -30, -50, -30, -30, 0, 0, 0, 0, -30, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10,
  20, 30, 30, 20, -10, -30, -30, -20, -10, 0, 0, -10, -20, -30, -50, -40, -30, -20, -20, -30, -40, -50,
];

const mirror = (s: number) => (7 - (s >> 3)) * 8 + (s & 7);

/** How the position looks for red, in centipawns. */
export function evaluateRed(p: Pos): number {
  let score = 0;
  let heavy = 0;
  for (const c of p.b) if (c && "qrQR".includes(c)) heavy += VALUE[kindOf(c)];
  const endgame = heavy <= 1300;
  for (let s = 0; s < 64; s++) {
    const c = p.b[s];
    if (!c) continue;
    const k = kindOf(c);
    const red = sideOf(c) === "r";
    const sq = red ? s : mirror(s);
    const table = k === "k" && endgame ? KING_END : T[k];
    const v = VALUE[k] + table[sq];
    score += red ? v : -v;
  }
  return score;
}
export const evaluate = (p: Pos) => (p.turn === "r" ? 1 : -1) * evaluateRed(p);

const MATE = 100_000;

interface Search {
  nodes: number;
  budget: number;
  out: boolean;
  seen: Map<string, number>;
}

const order = (moves: Move[]) => moves.sort((a, b) => score(b) - score(a));
const score = (m: Move) => (m.captured ? 10 * VALUE[kindOf(m.captured)] - VALUE[kindOf(m.piece)] + 10_000 : 0) + (m.promo ? 8_000 + VALUE[m.promo] : 0);

function quiet(p: Pos, alpha: number, beta: number, s: Search, depth: number): number {
  s.nodes++;
  const stand = evaluate(p);
  if (stand >= beta) return beta;
  if (alpha < stand) alpha = stand;
  if (depth <= 0 || s.nodes > s.budget) return alpha;
  for (const m of order(pseudo(p, true))) {
    const n = tryPlay(p, m);
    if (!n) continue;
    const v = -quiet(n, -beta, -alpha, s, depth - 1);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function negamax(p: Pos, depth: number, alpha: number, beta: number, ply: number, s: Search): number {
  s.nodes++;
  if (s.nodes > s.budget) s.out = true;
  if (p.half >= 100) return 0;
  // A position already met on this line counts as a draw: no endless shuffling.
  const k = key(p);
  if (ply > 0 && (s.seen.get(k) ?? 0) >= 1) return 0;
  if (depth <= 0) return quiet(p, alpha, beta, s, 6);
  s.seen.set(k, (s.seen.get(k) ?? 0) + 1);
  let any = false;
  let best = -MATE;
  for (const m of order(pseudo(p))) {
    const n = tryPlay(p, m);
    if (!n) continue;
    any = true;
    const v = -negamax(n, depth - 1, -beta, -alpha, ply + 1, s);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta || s.out) break;
  }
  s.seen.set(k, (s.seen.get(k) ?? 1) - 1);
  if (!any) return inCheck(p) ? -MATE + ply : 0;
  return best;
}

export interface Choice {
  move: Move;
  /** Its score for the side that moved, in centipawns. */
  score: number;
  depth: number;
  nodes: number;
}

/**
 * The move the given level would play. `history` is every position so far
 * (to steer clear of a third repetition when ahead), `rand` gives 0 to 1.
 */
export function think(p: Pos, levelId: number, history: Pos[] = [], rand: () => number = Math.random): Choice | null {
  const lv = levelOf(levelId);
  const roots = order(pseudo(p)).filter((m) => tryPlay(p, m));
  if (!roots.length) return null;
  const s: Search = { nodes: 0, budget: lv.budget, out: false, seen: new Map() };
  for (const q of history.slice(0, -1)) s.seen.set(key(q), (s.seen.get(key(q)) ?? 0) + 1);
  const noise = roots.map(() => (rand() - 0.5) * 2 * lv.noise);
  let best: Choice = { move: roots[0], score: -MATE, depth: 0, nodes: 0 };
  // Deeper and deeper until the depth or the budget runs out; a depth cut short keeps the last whole one.
  for (let d = 1; d <= lv.depth; d++) {
    let alpha = -MATE - 1;
    let pick: Choice | null = null;
    const scores: number[] = [];
    for (let i = 0; i < roots.length; i++) {
      const n = tryPlay(p, roots[i])!;
      // Only a move that could beat the best so far (after its noise) needs an exact score.
      const v = -negamax(n, d - 1, -MATE - 1, -(alpha - noise[i]), 1, s) + noise[i];
      scores.push(v);
      if (s.out && d > 1) break;
      if (!pick || v > pick.score) pick = { move: roots[i], score: v, depth: d, nodes: s.nodes };
      if (v > alpha) alpha = v;
    }
    if (s.out && d > 1) break;
    if (pick) best = { ...pick, nodes: s.nodes };
    // Try the best first next time round.
    const idx = roots.indexOf(best.move);
    if (idx > 0) {
      roots.unshift(...roots.splice(idx, 1));
      noise.unshift(...noise.splice(idx, 1));
    }
    if (s.out) break;
  }
  return best;
}

/** Who is ahead on material, in pawns, for red (for the bar beside the board). */
export const materialRed = (p: Pos) => {
  let n = 0;
  for (const c of p.b) if (c) n += (sideOf(c) === "r" ? 1 : -1) * VALUE[kindOf(c)];
  return n / 100;
};

export const sideName = (s: Side) => (s === "r" ? "red" : "purple");
export { other };
