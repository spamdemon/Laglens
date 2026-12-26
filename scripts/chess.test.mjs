// Kakusei Chess (0.34): the rules, the notation, the draws, the one across the board, and a game's record.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromFen, toFen, START_FEN, start, perft, legal, play, parse, san, replay, outcome, uci, insufficient, sqOf } from "../src/chess/rules.ts";
import { think, LEVELS, evaluate } from "../src/chess/ai.ts";
import { add, motion, newGame, playOut, result, resultLine, takeBack, tally, undoCount, yourTurn } from "../src/chess/game.ts";

test("the move generator counts the published perft numbers (castling, en passant, promotion, pins)", () => {
  assert.deepEqual([1, 2, 3].map((d) => perft(start(), d)), [20, 400, 8902]);
  const kiwi = fromFen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
  assert.deepEqual([1, 2].map((d) => perft(kiwi, d)), [48, 2039]);
  assert.equal(perft(fromFen("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1"), 3), 2812);
  assert.equal(perft(fromFen("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1"), 3), 9467);
  assert.equal(perft(fromFen("rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8"), 2), 1486);
  assert.equal(toFen(fromFen(START_FEN)), START_FEN);
});

test("moves read and write as players write them", () => {
  const p = start();
  assert.equal(san(p, parse(p, "e4")), "e4");
  assert.equal(uci(parse(p, "Nf3")), "g1f3");
  assert.equal(uci(parse(p, "g1f3")), "g1f3");
  assert.equal(parse(p, "e5"), null, "red can't move a purple pawn");
  assert.equal(parse(p, "Ke2"), null);
  // Two knights can reach d2: say which.
  const two = fromFen("4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1");
  const toD2 = legal(two).filter((m) => m.to === sqOf("d2")).map((m) => san(two, m)).sort();
  assert.deepEqual(toD2, ["Kd2", "Nbd2", "Nfd2"]);
  assert.equal(uci(parse(two, "Nfd2")), "f3d2");
  // Castling, check and mate marks, promotion.
  const castle = fromFen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  assert.equal(uci(parse(castle, "O-O")), "e1g1");
  assert.equal(uci(parse(castle, "0-0-0")), "e1c1");
  const promo = fromFen("8/4P3/8/8/8/8/k7/4K3 w - - 0 1");
  assert.equal(uci(parse(promo, "e8=Q")), "e7e8q");
  assert.equal(uci(parse(promo, "e7e8n")), "e7e8n");
  assert.equal(san(promo, parse(promo, "e7e8q")), "e8=Q");
  const fool = replay(["f2f3", "e7e5", "g2g4", "d8h4"]);
  assert.deepEqual(fool.sans, ["f3", "e5", "g4", "Qh4#"]);
});

test("how games end: mate, stalemate, a third repetition, fifty moves, too little to mate", () => {
  const mate = replay(["f2f3", "e7e5", "g2g4", "d8h4"]);
  assert.deepEqual(outcome(mate.positions), { over: true, winner: "p", how: "checkmate", check: true });
  const stale = fromFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  assert.equal(outcome([stale]).how, "stalemate");
  const shuffle = replay(["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"]);
  assert.equal(outcome(shuffle.positions).how, "repetition");
  assert.equal(outcome([fromFen("4k3/8/8/8/8/8/8/R3K3 w - - 100 80")]).how, "fifty");
  assert.ok(insufficient(fromFen("4k3/8/8/8/8/8/8/2B1K3 w - - 0 1").b));
  assert.ok(insufficient(fromFen("1b2k3/8/8/8/8/8/8/2B1K3 w - - 0 1").b), "bishops on the same colour (b8, c1)");
  assert.ok(!insufficient(fromFen("2b1k3/8/8/8/8/8/8/2B1K3 w - - 0 1").b), "bishops on both colours (c8, c1) can still mate");
  // A game played back stops at the first move that isn't legal.
  const bad = replay(["e2e4", "e7e5", "e1e3", "g1f3"]);
  assert.equal(bad.played, 2);
});

test("en passant and castling rights follow the rules", () => {
  let r = replay(["e2e4", "a7a6", "e4e5", "d7d5"]);
  const ep = legal(r.positions[4]).find((m) => m.flag === "ep");
  assert.ok(ep && uci(ep) === "e5d6");
  const after = play(r.positions[4], ep);
  assert.equal(after.b[sqOf("d5")], "", "the pawn that skipped is taken");
  // A king that moved can't castle; nor through check.
  r = replay(["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "g8f6", "e1e2", "f8c5", "e2e1", "d7d6"]);
  assert.ok(!legal(r.positions[r.positions.length - 1]).some((m) => m.flag === "castleK"));
  const through = fromFen("4k3/8/8/8/8/8/5r2/4K2R w K - 0 1");
  assert.ok(!legal(through).some((m) => m.flag === "castleK"));
});

test("the one across the board: takes a free queen, mates in one from the Samurai up, never plays an illegal move", () => {
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mate1 = fromFen("r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 2 4");
  for (const lv of LEVELS.slice(1)) assert.equal(uci(think(mate1, lv.id, [mate1], rand).move), "h5f7", lv.name);
  const free = fromFen("rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3");
  for (const lv of LEVELS.slice(1)) assert.equal(san(free, think(free, lv.id, [free], rand).move), "Nxg5", lv.name);
  // A short game between two levels: every move legal, and it ends or runs on without a crash.
  let pos = [start()];
  for (let i = 0; i < 30 && !outcome(pos).over; i++) {
    const p = pos[pos.length - 1];
    const c = think(p, p.turn === "r" ? 2 : 1, pos, rand);
    assert.ok(legal(p).some((m) => uci(m) === uci(c.move)));
    pos.push(play(p, c.move));
  }
  assert.equal(think(fromFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"), 3), null, "no move in stalemate");
  assert.ok(evaluate(start()) === 0, "the start is even");
});

test("a game as its moves: whose turn, undo against Kakusei takes back a pair, two players one", () => {
  let g = newGame("ai", 2, "r");
  assert.equal(undoCount(g, playOut(g)), 0);
  g = add(g, parse(start(), "e4"));
  // Your move is on the board, Kakusei to answer: undo takes back just yours.
  assert.equal(yourTurn(g, playOut(g)), false);
  assert.equal(undoCount(g, playOut(g)), 1);
  g = add(g, parse(playOut(g).pos, "e5"));
  assert.equal(yourTurn(g, playOut(g)), true);
  assert.equal(undoCount(g, playOut(g)), 2);
  assert.deepEqual(takeBack(g, 2).moves, []);
  const t = { ...newGame("two", 2, "r"), moves: ["e2e4", "e7e5"] };
  assert.equal(yourTurn(t, playOut(t)), true, "two players: always someone's turn at this PC");
  assert.equal(undoCount(t, playOut(t)), 1);
  // Playing purple, Kakusei moves first.
  const purple = newGame("ai", 3, "p");
  assert.equal(yourTurn(purple, playOut(purple)), false);
  // Castling moves the rook in 3D too; en passant takes the pawn beside.
  assert.deepEqual(motion(legal(fromFen("4k3/8/8/8/8/8/8/4K2R w K - 0 1")).find((m) => m.flag === "castleK")), { from: 4, to: 6, rookFrom: 7, rookTo: 5 });
});

test("results for the record, and the record by level", () => {
  const mated = { ...newGame("ai", 3, "r"), moves: ["f2f3", "e7e5", "g2g4", "d8h4"] };
  const f = result(mated, playOut(mated));
  assert.deepEqual([f.winner, f.how, f.plies, f.level], ["p", "checkmate", 4, 3]);
  assert.equal(resultLine(f), "Checkmate. The General wins this one.");
  const resigned = result({ ...newGame("ai", 1, "p"), moves: ["e2e4"] }, playOut({ ...newGame("ai", 1, "p"), moves: ["e2e4"] }), "r");
  assert.deepEqual([resigned.winner, resigned.how], ["p", "resigned"]);
  assert.equal(resultLine(resigned), "The Foot soldier resigned. You win.");
  assert.equal(resultLine({ mode: "two", you: "r", winner: "r", how: "checkmate", level: 2 }), "Checkmate. Red wins.");
  assert.equal(resultLine({ mode: "ai", you: "r", winner: "draw", how: "repetition", level: 2 }), "A draw: the same position a third time.");
  const t = tally([f, resigned, { ...f, mode: "two" }, { ...f, winner: "draw", how: "stalemate" }, { ...f, winner: "r" }]);
  assert.deepEqual(t.levels[3], { won: 1, lost: 1, drawn: 1 });
  assert.deepEqual(t.levels[1], { won: 1, lost: 0, drawn: 0 });
  assert.equal(t.two, 1);
});
