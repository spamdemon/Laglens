// Kakusei Chess: the rules. Red moves first (white's place), purple second.
// A board is 64 squares, a1 = 0 … h8 = 63; a piece is a letter as in FEN
// (upper case red, lower case purple), "" an empty square.

export type Side = "r" | "p";
export type Kind = "k" | "q" | "r" | "b" | "n" | "p";
export type Promo = "q" | "r" | "b" | "n";

export interface Pos {
  b: string[];
  turn: Side;
  /** Castling still allowed, as in FEN: K Q for red, k q for purple. */
  castle: string;
  /** The square a pawn skipped this move (for en passant), or -1. */
  ep: number;
  /** Half-moves since the last capture or pawn move. */
  half: number;
  full: number;
}

export interface Move {
  from: number;
  to: number;
  piece: string;
  captured?: string;
  promo?: Promo;
  flag?: "ep" | "castleK" | "castleQ" | "double";
}

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export const FILES = "abcdefgh";
export const sqName = (s: number) => FILES[s & 7] + String((s >> 3) + 1);
export const sqOf = (name: string) => {
  const f = FILES.indexOf(name[0]);
  const r = Number(name[1]) - 1;
  return f < 0 || !(r >= 0 && r < 8) || name.length !== 2 ? -1 : r * 8 + f;
};
export const sideOf = (c: string): Side | null => (c === "" ? null : c === c.toUpperCase() ? "r" : "p");
export const kindOf = (c: string) => c.toLowerCase() as Kind;
export const other = (s: Side): Side => (s === "r" ? "p" : "r");
const mine = (c: string, s: Side) => c !== "" && sideOf(c) === s;
const asSide = (k: Kind, s: Side) => (s === "r" ? k.toUpperCase() : k);

export function fromFen(fen: string): Pos {
  const [rows, turn, castle, ep, half, full] = fen.trim().split(/\s+/);
  const b: string[] = Array(64).fill("");
  rows.split("/").forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else b[(7 - i) * 8 + f++] = ch;
    }
  });
  return { b, turn: turn === "b" ? "p" : "r", castle: castle === "-" ? "" : castle, ep: ep && ep !== "-" ? sqOf(ep) : -1, half: Number(half ?? 0), full: Number(full ?? 1) };
}

export function toFen(p: Pos): string {
  const rows: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let row = "";
    let gap = 0;
    for (let f = 0; f < 8; f++) {
      const c = p.b[r * 8 + f];
      if (c === "") gap++;
      else {
        if (gap) row += gap;
        gap = 0;
        row += c;
      }
    }
    rows.push(row + (gap ? gap : ""));
  }
  return `${rows.join("/")} ${p.turn === "r" ? "w" : "b"} ${p.castle || "-"} ${p.ep >= 0 ? sqName(p.ep) : "-"} ${p.half} ${p.full}`;
}

export const start = () => fromFen(START_FEN);

const KNIGHT = [
  [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2],
];
const KING = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];
const ROOK_DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
];
const BISHOP_DIRS = [
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];
const at = (f: number, r: number) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1);

/** Is square `s` attacked by side `by`? */
export function attacked(b: string[], s: number, by: Side): boolean {
  const f = s & 7;
  const r = s >> 3;
  const is = (q: number, k: Kind) => q >= 0 && b[q] === asSide(k, by);
  // Pawns attack diagonally forward (red up the board).
  const dr = by === "r" ? -1 : 1;
  if (is(at(f - 1, r + dr), "p") || is(at(f + 1, r + dr), "p")) return true;
  for (const [x, y] of KNIGHT) if (is(at(f + x, r + y), "n")) return true;
  for (const [x, y] of KING) if (is(at(f + x, r + y), "k")) return true;
  const ray = (dirs: number[][], kinds: Kind[]) => {
    for (const [x, y] of dirs) {
      for (let i = 1; i < 8; i++) {
        const q = at(f + x * i, r + y * i);
        if (q < 0) break;
        const c = b[q];
        if (c === "") continue;
        if (sideOf(c) === by && kinds.includes(kindOf(c))) return true;
        break;
      }
    }
    return false;
  };
  return ray(ROOK_DIRS, ["r", "q"]) || ray(BISHOP_DIRS, ["b", "q"]);
}

export const kingOf = (b: string[], s: Side) => b.indexOf(asSide("k", s));
export const inCheck = (p: Pos, s: Side = p.turn) => {
  const k = kingOf(p.b, s);
  return k >= 0 && attacked(p.b, k, other(s));
};

/** Every move the side to move could make, before checking it leaves its own king safe. */
export function pseudo(p: Pos, capturesOnly = false): Move[] {
  const out: Move[] = [];
  const { b, turn } = p;
  const add = (from: number, to: number, extra: Partial<Move> = {}) => {
    const captured = b[to] || undefined;
    out.push({ from, to, piece: b[from], ...(captured ? { captured } : {}), ...extra });
  };
  for (let s = 0; s < 64; s++) {
    const c = b[s];
    if (!mine(c, turn)) continue;
    const f = s & 7;
    const r = s >> 3;
    const k = kindOf(c);
    if (k === "p") {
      const up = turn === "r" ? 1 : -1;
      const last = turn === "r" ? 7 : 0;
      const home = turn === "r" ? 1 : 6;
      const push = (to: number, extra: Partial<Move> = {}) => {
        if (to >> 3 === last) for (const promo of ["q", "r", "b", "n"] as Promo[]) add(s, to, { ...extra, promo });
        else add(s, to, extra);
      };
      const one = at(f, r + up);
      if (!capturesOnly && one >= 0 && b[one] === "") {
        push(one);
        const two = at(f, r + 2 * up);
        if (r === home && b[two] === "") add(s, two, { flag: "double" });
      } else if (capturesOnly && one >= 0 && b[one] === "" && one >> 3 === last) push(one);
      for (const x of [-1, 1]) {
        const to = at(f + x, r + up);
        if (to < 0) continue;
        if (b[to] !== "" && sideOf(b[to]) !== turn) push(to);
        else if (to === p.ep) out.push({ from: s, to, piece: c, captured: asSide("p", other(turn)), flag: "ep" });
      }
      continue;
    }
    if (k === "n" || k === "k") {
      for (const [x, y] of k === "n" ? KNIGHT : KING) {
        const to = at(f + x, r + y);
        if (to < 0 || mine(b[to], turn)) continue;
        if (capturesOnly && b[to] === "") continue;
        add(s, to);
      }
      if (k === "k" && !capturesOnly) castles(p, s, out);
      continue;
    }
    const dirs = k === "r" ? ROOK_DIRS : k === "b" ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
    for (const [x, y] of dirs) {
      for (let i = 1; i < 8; i++) {
        const to = at(f + x * i, r + y * i);
        if (to < 0 || mine(b[to], turn)) break;
        if (b[to] === "") {
          if (!capturesOnly) add(s, to);
          continue;
        }
        add(s, to);
        break;
      }
    }
  }
  return out;
}

function castles(p: Pos, s: number, out: Move[]) {
  const { b, turn, castle } = p;
  const home = turn === "r" ? 4 : 60;
  if (s !== home) return;
  const them = other(turn);
  if (attacked(b, s, them)) return;
  const [kSide, qSide] = turn === "r" ? ["K", "Q"] : ["k", "q"];
  const rook = asSide("r", turn);
  if (castle.includes(kSide) && b[s + 1] === "" && b[s + 2] === "" && b[s + 3] === rook && !attacked(b, s + 1, them) && !attacked(b, s + 2, them))
    out.push({ from: s, to: s + 2, piece: b[s], flag: "castleK" });
  if (castle.includes(qSide) && b[s - 1] === "" && b[s - 2] === "" && b[s - 3] === "" && b[s - 4] === rook && !attacked(b, s - 1, them) && !attacked(b, s - 2, them))
    out.push({ from: s, to: s - 2, piece: b[s], flag: "castleQ" });
}

const CORNER_RIGHTS: Record<number, string> = { 0: "Q", 7: "K", 56: "q", 63: "k" };

/** The position after a move (the move is assumed to come from pseudo or legal). */
export function play(p: Pos, m: Move): Pos {
  const b = p.b.slice();
  b[m.to] = m.promo ? asSide(m.promo, p.turn) : b[m.from];
  b[m.from] = "";
  if (m.flag === "ep") b[m.to + (p.turn === "r" ? -8 : 8)] = "";
  if (m.flag === "castleK") {
    b[m.from + 1] = b[m.from + 3];
    b[m.from + 3] = "";
  }
  if (m.flag === "castleQ") {
    b[m.from - 1] = b[m.from - 4];
    b[m.from - 4] = "";
  }
  let castle = p.castle;
  if (kindOf(m.piece) === "k") castle = castle.replace(p.turn === "r" ? /[KQ]/g : /[kq]/g, "");
  for (const sq of [m.from, m.to]) if (CORNER_RIGHTS[sq]) castle = castle.replace(CORNER_RIGHTS[sq], "");
  return {
    b,
    turn: other(p.turn),
    castle,
    ep: m.flag === "double" ? (m.from + m.to) / 2 : -1,
    half: m.captured || kindOf(m.piece) === "p" ? 0 : p.half + 1,
    full: p.full + (p.turn === "p" ? 1 : 0),
  };
}

/** Plays a move only if it doesn't leave the mover's own king in check. */
export function tryPlay(p: Pos, m: Move): Pos | null {
  const n = play(p, m);
  return inCheck(n, p.turn) ? null : n;
}

export const legal = (p: Pos): Move[] => pseudo(p).filter((m) => tryPlay(p, m));

export const uci = (m: Move) => sqName(m.from) + sqName(m.to) + (m.promo ?? "");

/** A position's key for repetition: the board, the side to move, castling and en passant. */
export const key = (p: Pos) => toFen(p).split(" ").slice(0, 4).join(" ");

/** Not enough left on the board for anyone to mate. */
export function insufficient(b: string[]): boolean {
  const left = b.map((c, s) => ({ c, s })).filter((x) => x.c !== "" && kindOf(x.c) !== "k");
  if (left.length === 0) return true;
  if (left.length === 1 && ["n", "b"].includes(kindOf(left[0].c))) return true;
  // Bishops only, all on squares of one colour.
  if (left.every((x) => kindOf(x.c) === "b")) {
    const shade = (s: number) => ((s >> 3) + (s & 7)) % 2;
    return left.every((x) => shade(x.s) === shade(left[0].s));
  }
  return false;
}

export type How = "checkmate" | "stalemate" | "repetition" | "fifty" | "material" | "resigned";
export interface Outcome {
  over: boolean;
  /** Who won, or null for a draw. */
  winner?: Side | null;
  how?: How;
  check: boolean;
}

/** How the game stands after the positions so far (the last is the one on the board). */
export function outcome(positions: Pos[]): Outcome {
  const p = positions[positions.length - 1];
  const check = inCheck(p);
  if (legal(p).length === 0) return check ? { over: true, winner: other(p.turn), how: "checkmate", check } : { over: true, winner: null, how: "stalemate", check };
  if (insufficient(p.b)) return { over: true, winner: null, how: "material", check };
  if (p.half >= 100) return { over: true, winner: null, how: "fifty", check };
  const k = key(p);
  if (positions.filter((q) => key(q) === k).length >= 3) return { over: true, winner: null, how: "repetition", check };
  return { over: false, check };
}

const LETTER: Record<Kind, string> = { k: "K", q: "Q", r: "R", b: "B", n: "N", p: "" };

/** A move in standard algebraic notation (Nf3, exd5, O-O, e8=Q+), from the position before it. */
export function san(p: Pos, m: Move): string {
  let s: string;
  if (m.flag === "castleK") s = "O-O";
  else if (m.flag === "castleQ") s = "O-O-O";
  else {
    const k = kindOf(m.piece);
    const cap = m.captured ? "x" : "";
    if (k === "p") s = (cap ? FILES[m.from & 7] : "") + cap + sqName(m.to) + (m.promo ? "=" + m.promo.toUpperCase() : "");
    else {
      const rivals = legal(p).filter((o) => o.to === m.to && o.piece === m.piece && o.from !== m.from);
      let dis = "";
      if (rivals.length) {
        const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = rivals.some((o) => o.from >> 3 === m.from >> 3);
        dis = !sameFile ? FILES[m.from & 7] : !sameRank ? String((m.from >> 3) + 1) : sqName(m.from);
      }
      s = LETTER[k] + dis + cap + sqName(m.to);
    }
  }
  const n = play(p, m);
  if (inCheck(n)) s += legal(n).length === 0 ? "#" : "+";
  return s;
}

/** Reads a move typed as UCI (e2e4, e7e8q) or algebraic (Nf3, exd5, O-O, e8=Q); null if it isn't legal here. */
export function parse(p: Pos, text: string): Move | null {
  const t = text.trim().replace(/[+#!?]+$/, "");
  if (!t) return null;
  const moves = legal(p);
  const u = t.toLowerCase().match(/^([a-h][1-8])-?([a-h][1-8])=?([qrbn])?$/);
  if (u) {
    const from = sqOf(u[1]);
    const to = sqOf(u[2]);
    const promo = u[3] as Promo | undefined;
    return moves.find((m) => m.from === from && m.to === to && (m.promo ?? undefined) === (m.promo ? (promo ?? "q") : undefined)) ?? null;
  }
  const norm = (s: string) => s.replace(/[+#]/g, "").replace(/0/g, "O");
  return moves.find((m) => norm(san(p, m)) === norm(t)) ?? null;
}

export interface Replay {
  positions: Pos[];
  moves: Move[];
  sans: string[];
  /** How many of the given moves were legal and played (the rest were dropped). */
  played: number;
}

/** Plays a list of UCI moves from the start, stopping at the first that isn't legal. */
export function replay(list: readonly string[], from: Pos = start()): Replay {
  const positions = [from];
  const moves: Move[] = [];
  const sans: string[] = [];
  for (const u of list) {
    const p = positions[positions.length - 1];
    if (outcome(positions).over) break;
    const m = legal(p).find((x) => uci(x) === u);
    if (!m) break;
    sans.push(san(p, m));
    moves.push(m);
    positions.push(play(p, m));
  }
  return { positions, moves, sans, played: moves.length };
}

/** Counts the leaf positions to a depth: the usual test of a move generator. */
export function perft(p: Pos, depth: number): number {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of pseudo(p)) {
    const q = tryPlay(p, m);
    if (q) n += depth === 1 ? 1 : perft(q, depth - 1);
  }
  return n;
}

export const PIECE_NAME: Record<Kind, string> = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };
export const SIDE_NAME: Record<Side, string> = { r: "Red", p: "Purple" };
