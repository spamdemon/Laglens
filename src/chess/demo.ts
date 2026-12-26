// Chess in the browser preview: a sample record and a game under way, kept in memory,
// checked the way the Rust core checks them (crates/kakusei-core/src/chess.rs).
import type { ChessFinished, ChessGame, ChessSaved } from "../types";

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);

let game: ChessGame | null = null;
let record: ChessFinished[] | null = null;

function sample(): { game: ChessGame; record: ChessFinished[] } {
  const t = now();
  const f = (o: Partial<ChessFinished>, daysAgo: number): ChessFinished => ({ mode: "ai", level: 2, you: "r", winner: "r", how: "checkmate", plies: 52, ended: t - daysAgo * DAY, ...o });
  return {
    // An Italian opening against the General, red to move after purple's ninth.
    game: {
      mode: "ai",
      level: 3,
      you: "r",
      moves: ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d3", "d7d6", "e1g1", "e8g8", "b1d2", "a7a6", "c4b3", "c5a7", "h2h3", "h7h6"],
      started: t - 1800,
    },
    record: [
      f({ level: 1, plies: 31 }, 12),
      f({ level: 1, plies: 44 }, 11),
      f({ level: 2, winner: "p", plies: 60 }, 9),
      f({ level: 2, plies: 71 }, 8),
      f({ level: 2, winner: "draw", how: "repetition", plies: 88 }, 6),
      f({ level: 3, winner: "p", plies: 47 }, 4),
      f({ level: 3, winner: "p", how: "resigned", plies: 38 }, 3),
      f({ mode: "two", level: 2, winner: "p", plies: 64 }, 2),
      f({ level: 3, plies: 93 }, 1),
    ],
  };
}

function loaded() {
  if (record === null) {
    const s = sample();
    game = s.game;
    record = s.record;
  }
  return record;
}

export async function chessLoad(): Promise<ChessSaved> {
  const r = loaded();
  return structuredClone({ game, record: r });
}

export async function chessSaveGame(g: ChessGame): Promise<void> {
  loaded();
  if (!["ai", "two"].includes(g.mode) || g.level < 1 || g.level > 4 || !["r", "p"].includes(g.you) || g.moves.length > 1200 || !g.moves.every((m) => UCI.test(m)))
    throw new Error("That chess game's moves aren't right.");
  game = structuredClone(g);
}

export async function chessClearGame(): Promise<void> {
  loaded();
  game = null;
}

export async function chessFinish(f: ChessFinished): Promise<ChessFinished[]> {
  const r = loaded();
  const decisive = f.how === "checkmate" || f.how === "resigned";
  if (decisive === (f.winner === "draw")) throw new Error("That finished game's result doesn't match how it ended.");
  r.push(structuredClone(f));
  record = r.slice(-500);
  game = null;
  return structuredClone(record);
}

export async function chessClearRecord(): Promise<void> {
  loaded();
  record = [];
}
