// Kakusei Chess: a game as its moves, and everything the page shows about it.
import type { ChessFinished, ChessGame, ChessSide } from "../types";
import { legal, outcome, replay, sqName, uci, type Move, type Outcome, type Pos, type Replay } from "./rules.ts";
import { levelOf } from "./ai.ts";

export interface Played extends Replay {
  pos: Pos;
  out: Outcome;
  /** The legal moves on the board now. */
  moves_now: Move[];
}

export function playOut(g: ChessGame): Played {
  const r = replay(g.moves);
  const pos = r.positions[r.positions.length - 1];
  const out = outcome(r.positions);
  return { ...r, pos, out, moves_now: out.over ? [] : legal(pos) };
}

export const newGame = (mode: ChessGame["mode"], level: number, you: ChessSide): ChessGame => ({ mode, level, you, moves: [], started: Math.floor(Date.now() / 1000) });

/** Whose move it is for the person at the PC: always theirs in a two-player game. */
export const yourTurn = (g: ChessGame, p: Played) => !p.out.over && (g.mode === "two" || p.pos.turn === g.you);

/**
 * How many moves Undo takes back. Against Kakusei it goes back to your last move
 * (yours and its answer); two players take back one at a time.
 */
export function undoCount(g: ChessGame, p: Played): number {
  if (p.out.over || g.moves.length === 0) return 0;
  if (g.mode === "two") return 1;
  // Kakusei's move is on the board and it's your turn: take back its answer and your move.
  if (p.pos.turn === g.you) return g.moves.length >= 2 ? 2 : 0;
  // Your move is on the board and Kakusei is still thinking: take back just yours.
  return 1;
}

export const add = (g: ChessGame, m: Move): ChessGame => ({ ...g, moves: [...g.moves, uci(m)] });
export const takeBack = (g: ChessGame, n: number): ChessGame => ({ ...g, moves: g.moves.slice(0, Math.max(0, g.moves.length - n)) });

/** The finished game for the record. */
export function result(g: ChessGame, p: Played, resignedBy?: ChessSide): ChessFinished {
  const base = { mode: g.mode, level: g.level, you: g.you, plies: g.moves.length, ended: Math.floor(Date.now() / 1000) };
  if (resignedBy) return { ...base, winner: resignedBy === "r" ? "p" : "r", how: "resigned" };
  return { ...base, winner: p.out.winner ?? "draw", how: p.out.how ?? "stalemate" };
}

const HOW_TEXT: Record<string, string> = {
  checkmate: "checkmate",
  stalemate: "stalemate: no move that doesn't walk into check",
  repetition: "the same position a third time",
  fifty: "fifty moves without a capture or a pawn move",
  material: "too little left on the board for anyone to mate",
  resigned: "resigned",
};

/** One line on how a game ended, from the person's side. */
export function resultLine(f: Pick<ChessFinished, "mode" | "you" | "winner" | "how" | "level">): string {
  const why = HOW_TEXT[f.how] ?? f.how;
  if (f.winner === "draw") return `A draw: ${why}.`;
  const side = f.winner === "r" ? "Red" : "Purple";
  if (f.mode === "two") return f.how === "resigned" ? `${f.winner === "r" ? "Purple" : "Red"} resigned. ${side} wins.` : `Checkmate. ${side} wins.`;
  const lv = levelOf(f.level).name;
  if (f.winner === f.you) return f.how === "resigned" ? `The ${lv} resigned. You win.` : `Checkmate. You beat the ${lv}.`;
  return f.how === "resigned" ? `You resigned to the ${lv}.` : `Checkmate. The ${lv} wins this one.`;
}

export interface Tally {
  won: number;
  lost: number;
  drawn: number;
}

/** The record by level against Kakusei, and two-player games. */
export function tally(record: ChessFinished[]) {
  const levels: Record<number, Tally> = { 1: { won: 0, lost: 0, drawn: 0 }, 2: { won: 0, lost: 0, drawn: 0 }, 3: { won: 0, lost: 0, drawn: 0 }, 4: { won: 0, lost: 0, drawn: 0 } };
  let two = 0;
  for (const f of record) {
    if (f.mode === "two") {
      two++;
      continue;
    }
    const t = levels[f.level];
    if (!t) continue;
    if (f.winner === "draw") t.drawn++;
    else if (f.winner === f.you) t.won++;
    else t.lost++;
  }
  return { levels, two };
}

/** The move the 3D board should animate: castling moves the rook too, en passant takes a pawn beside. */
export function motion(m: Move | undefined) {
  if (!m) return null;
  const out: { from: number; to: number; rookFrom?: number; rookTo?: number; epTaken?: number } = { from: m.from, to: m.to };
  if (m.flag === "castleK") Object.assign(out, { rookFrom: m.from + 3, rookTo: m.from + 1 });
  if (m.flag === "castleQ") Object.assign(out, { rookFrom: m.from - 4, rookTo: m.from - 1 });
  if (m.flag === "ep") out.epTaken = m.to + (m.to > m.from ? -8 : 8);
  return out;
}

export const describe = (m: Move) => `${sqName(m.from)} to ${sqName(m.to)}`;
