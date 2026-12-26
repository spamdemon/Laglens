// Chess: Kakusei's own 3D pieces in dark armour, red against purple, against
// Kakusei at four levels or a friend on this PC. A flat board does the same for
// keyboards, screen readers and PCs without 3D.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { chessClearRecord, chessFinish, chessLoad, chessSaveGame } from "../api";
import { Modal } from "../components/Modal";
import { LEVELS, levelOf, materialRed, think } from "../chess/ai";
import { add, motion, newGame, playOut, result, resultLine, takeBack, tally, undoCount, yourTurn } from "../chess/game";
import { kindOf, parse, PIECE_NAME, sideOf, sqName, type Kind, type Move, type Promo } from "../chess/rules";
import type { Scene3D } from "../chess/scene";
import { errMsg } from "../format";
import type { ChessFinished, ChessGame, ChessSide } from "../types";

const VIEW_KEY = "kakusei.chess.view";
/** The pieces as the flat board draws them (text style, never emoji). */
const GLYPH: Record<Kind, string> = { k: "♚\uFE0E", q: "♛\uFE0E", r: "♜\uFE0E", b: "♝\uFE0E", n: "♞\uFE0E", p: "♟\uFE0E" };
/** Kakusei's names for the pieces, with a seal character each. */
export const PIECE_JP: Record<Kind, { name: string; jp: string }> = {
  k: { name: "Sovereign", jp: "王" },
  q: { name: "Marshal", jp: "帥" },
  r: { name: "Bastion", jp: "城" },
  b: { name: "Oracle", jp: "僧" },
  n: { name: "War-horse", jp: "騎" },
  p: { name: "Foot soldier", jp: "兵" },
};
const SIDE: Record<ChessSide, string> = { r: "Red", p: "Purple" };
const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const pieceLabel = (c: string) => `${SIDE[sideOf(c) as ChessSide].toLowerCase()} ${PIECE_NAME[kindOf(c)]}`;

export function ChessPage(props: { notify: (msg: string) => void; active: boolean }) {
  const { notify, active } = props;
  const [game, setGame] = useState<ChessGame | null>(null);
  const [record, setRecord] = useState<ChessFinished[]>([]);
  const [ended, setEnded] = useState<ChessFinished | null>(null);
  const [selected, setSelected] = useState(-1);
  const [promo, setPromo] = useState<Move[] | null>(null);
  const [setup, setSetup] = useState(false);
  const [resign, setResign] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [typed, setTyped] = useState("");
  const [said, setSaid] = useState("");
  // A typed move that can't be played says so where you typed it, not only to a screen reader.
  const [typedErr, setTypedErr] = useState("");
  const [view, setView] = useState<"3d" | "flat">(() => (localStorage.getItem(VIEW_KEY) === "flat" ? "flat" : "3d"));
  const [no3d, setNo3d] = useState(false);
  const [overhead, setOverhead] = useState(false);
  const [focus, setFocus] = useState(12);
  const [tick, setTick] = useState(0);
  // Saves go one after another, so a game that just ended can't be saved back after it's recorded.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const later = useCallback(<T,>(op: () => Promise<T>) => {
    const p = queue.current.then(op, op);
    queue.current = p.catch(() => undefined);
    return p;
  }, []);

  // Load the game in progress (its moves are played back; any that aren't legal are dropped).
  useEffect(() => {
    chessLoad()
      .then((s) => {
        setRecord(s.record);
        const saved = s.game;
        const p = saved ? playOut(saved) : null;
        // A saved game that's already over was recorded when it ended: start afresh, like the last one.
        if (!saved || !p || p.out.over) setGame(newGame(saved?.mode ?? "ai", saved?.level ?? 2, saved?.you ?? "r"));
        else setGame(p.played === saved.moves.length ? saved : { ...saved, moves: saved.moves.slice(0, p.played) });
      })
      .catch((e) => notify(errMsg(e)));
  }, [notify]);

  const played = useMemo(() => (game ? playOut(game) : null), [game]);
  const pos = played?.pos;
  const flip = !!game && game.mode === "ai" && game.you === "p";
  const lastMove = played?.moves[played.moves.length - 1];
  const checkSq = pos && played?.out.check ? pos.b.indexOf(pos.turn === "r" ? "K" : "k") : -1;
  const targets = useMemo(() => (played && selected >= 0 ? played.moves_now.filter((m) => m.from === selected) : []), [played, selected]);

  const save = useCallback(
    (g: ChessGame) => {
      setGame(g);
      later(() => chessSaveGame(g)).catch((e) => notify(errMsg(e)));
    },
    [notify, later],
  );

  // A game that has just ended goes into the record (once).
  const recorded = useRef<string>("");
  useEffect(() => {
    if (!game || !played?.out.over) return;
    const id = `${game.started}:${game.moves.length}`;
    if (recorded.current === id) return;
    recorded.current = id;
    const f = result(game, played);
    setEnded(f);
    setSaid(resultLine(f));
    later(() => chessFinish(f))
      .then(setRecord)
      .catch((e) => notify(errMsg(e)));
  }, [game, played, notify, later]);

  const playMove = useCallback(
    (m: Move) => {
      if (!game || !played) return;
      const san = played.sans.length;
      const g = add(game, m);
      save(g);
      setSelected(-1);
      const after = playOut(g);
      const who = game.mode === "ai" ? (m.piece === m.piece.toUpperCase() ? "r" : "p") === game.you ? "You" : `The ${levelOf(game.level).name}` : SIDE[sideOf(m.piece) as ChessSide];
      setSaid(`${who} played ${after.sans[san]}.${after.out.check && !after.out.over ? " Check." : ""}`);
    },
    [game, played, save],
  );

  // Kakusei's move.
  const token = useRef(0);
  useEffect(() => {
    if (!game || !played || !pos || game.mode !== "ai" || played.out.over || pos.turn === game.you) return;
    const mine = ++token.current;
    setThinking(true);
    const t = window.setTimeout(
      () => {
        const c = think(pos, game.level, played.positions);
        if (token.current !== mine) return;
        setThinking(false);
        if (c) playMove(c.move);
      },
      reducedMotion() ? 60 : 420,
    );
    return () => {
      window.clearTimeout(t);
      setThinking(false);
    };
  }, [game, played, pos, playMove]);

  const onSquare = useCallback(
    (s: number) => {
      if (!game || !played || !pos || !yourTurn(game, played) || thinking) return;
      const mineHere = pos.b[s] && sideOf(pos.b[s]) === pos.turn;
      if (selected >= 0) {
        const to = played.moves_now.filter((m) => m.from === selected && m.to === s);
        if (to.length > 1) return setPromo(to);
        if (to.length === 1) return playMove(to[0]);
      }
      setSelected(mineHere && s !== selected ? s : -1);
    },
    [game, played, pos, selected, thinking, playMove],
  );

  // The 3D board, made once and fed every change; null where this PC can't draw it.
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene3D | null>(null);
  const clickRef = useRef(onSquare);
  clickRef.current = onSquare;
  const want3d = view === "3d" && !no3d;
  // The board's container only exists once the game has loaded.
  const ready = !!game;
  useEffect(() => {
    if (!want3d || !host.current || !active || !ready) return;
    let gone = false;
    const el = host.current;
    import("../chess/scene")
      .then(({ createScene }) => {
        if (gone) return;
        const s = createScene(el, (sq) => clickRef.current(sq), { reducedMotion: reducedMotion() });
        if (!s) return setNo3d(true);
        scene.current = s;
        setTick((n) => n + 1);
      })
      .catch(() => setNo3d(true));
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [want3d, active, ready]);
  const shown = useRef<string>("");
  useEffect(() => {
    if (!scene.current || !pos) return;
    const id = `${game?.started}:${game?.moves.length}`;
    const moved = shown.current && shown.current !== id && lastMove && game && shown.current === `${game.started}:${game.moves.length - 1}` ? motion(lastMove) : null;
    shown.current = id;
    scene.current.set({ board: pos.b, selected, targets: targets.map((m) => m.to), last: lastMove ? [lastMove.from, lastMove.to] : null, check: checkSq, flip, moved });
  }, [pos, selected, targets, lastMove, checkSq, flip, game, tick]);

  const changeView = (v: "3d" | "flat") => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };

  const typeMove = () => {
    if (!pos || !game || !played || !yourTurn(game, played) || thinking) return;
    const m = parse(pos, typed);
    if (!m) return setTypedErr(`"${typed.trim()}" isn't a move you can play here. Try e2e4 or Nf3.`);
    setTypedErr("");
    setTyped("");
    playMove(m);
  };

  const undo = () => {
    if (!game || !played) return;
    const n = undoCount(game, played);
    if (!n) return;
    token.current++;
    save(takeBack(game, n));
    setSelected(-1);
    setSaid(n === 2 ? "Took back your last move and the answer to it." : "Took back the last move.");
  };

  const start = (mode: ChessGame["mode"], level: number, you: ChessSide) => {
    token.current++;
    const g = newGame(mode, level, you);
    save(g);
    setEnded(null);
    setSelected(-1);
    setSetup(false);
    setSaid(mode === "two" ? "A new game for two. Red moves first." : you === "r" ? `A new game against the ${levelOf(level).name}. You're red: your move.` : `A new game against the ${levelOf(level).name}. You're purple: red moves first.`);
  };

  const doResign = () => {
    if (!game || !played || played.out.over) return;
    const by: ChessSide = game.mode === "ai" ? game.you : played.pos.turn;
    const f = result(game, played, by);
    token.current++;
    recorded.current = `${game.started}:${game.moves.length}`;
    setResign(false);
    setEnded(f);
    setSaid(resultLine(f));
    later(() => chessFinish(f))
      .then(setRecord)
      .catch((e) => notify(errMsg(e)));
  };

  // The flat board's keys: arrows move, Enter or Space picks, Escape lets go.
  const cells = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, s: number) => {
    const f = s & 7;
    const r = s >> 3;
    const d = flip ? -1 : 1;
    const go = (nf: number, nr: number) => {
      if (nf < 0 || nf > 7 || nr < 0 || nr > 7) return;
      e.preventDefault();
      const n = nr * 8 + nf;
      setFocus(n);
      cells.current[n]?.focus();
    };
    if (e.key === "ArrowUp") go(f, r + d);
    else if (e.key === "ArrowDown") go(f, r - d);
    else if (e.key === "ArrowLeft") go(f - d, r);
    else if (e.key === "ArrowRight") go(f + d, r);
    else if (e.key === "Escape") setSelected(-1);
  };

  if (!game || !played || !pos) return <div className="page chess-page"><p className="sub">Setting up the board…</p></div>;

  const over = played.out.over || !!ended;
  const mover = pos.turn;
  const status = ended
    ? resultLine(ended)
    : thinking
      ? `The ${levelOf(game.level).name} is thinking…`
      : game.mode === "two"
        ? `${SIDE[mover]} to move${played.out.check ? ": check" : ""}.`
        : mover === game.you
          ? `Your move${played.out.check ? ": you're in check" : ""}.`
          : `The ${levelOf(game.level).name} to move.`;
  const rows = flip ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const files = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const pairs: [string, string | undefined][] = [];
  for (let i = 0; i < played.sans.length; i += 2) pairs.push([played.sans[i], played.sans[i + 1]]);
  const captured = (side: ChessSide) => {
    const start = "kqrrbbnnpppppppp";
    const have = pos.b.filter((c) => c && sideOf(c) === side).map(kindOf);
    const out: Kind[] = [];
    for (const k of ["q", "r", "b", "n", "p"] as Kind[]) {
      const n = [...start].filter((x) => x === k).length - have.filter((x) => x === k).length;
      for (let i = 0; i < Math.max(0, n); i++) out.push(k);
    }
    return out;
  };
  const balance = materialRed(pos);
  const t = tally(record);
  const undoN = ended ? 0 : undoCount(game, played);
  const opp = game.mode === "ai" ? levelOf(game.level) : null;

  return (
    <div className="page chess-page">
      <header className="chess-head">
        <span className="chess-mon" aria-hidden="true">棋</span>
        <div>
          <h2>Chess</h2>
          <p className="sub">
            {opp ? (
              <>
                Against the {opp.name} <span lang="ja">{opp.jp}</span>. You're {game.you === "r" ? "red (you move first)" : "purple (Kakusei moves first)"}.
              </>
            ) : (
              <>Two players on this PC. Red moves first.</>
            )}
          </p>
        </div>
        <div className="chess-views" role="radiogroup" aria-label="Show the board">
          {(["3d", "flat"] as const).map((v) => (
            <button key={v} role="radio" aria-checked={view === v} className={`btn small${view === v ? " primary" : ""}`} onClick={() => changeView(v)}>
              {v === "3d" ? "3D" : "Flat"}
            </button>
          ))}
        </div>
      </header>

      <div className="chess-layout">
        <section className="chess-stage" aria-label="Board">
          <p className={`chess-status${played.out.check && !over ? " check" : ""}`} role="status" aria-live="polite">
            {status}
          </p>
          {want3d ? (
            <>
              <div className="chess-3d" ref={host} />
              <div className="chess-cam">
                <button className="btn small" onClick={() => scene.current?.turn(-45)} aria-label="Turn the board left">
                  ⟲
                </button>
                <button className="btn small" onClick={() => scene.current?.turn(45)} aria-label="Turn the board right">
                  ⟳
                </button>
                <button
                  className={`btn small${overhead ? " primary" : ""}`}
                  aria-pressed={overhead}
                  onClick={() => {
                    setOverhead(!overhead);
                    scene.current?.overhead(!overhead);
                  }}
                >
                  From above
                </button>
                <span className="chess-hint">Click a piece, then where it goes. Drag to look around.</span>
              </div>
            </>
          ) : (
            <>
              {no3d && view === "3d" && <p className="chess-note">This PC can't draw the 3D board, so here's the flat one.</p>}
              <div className="chess-flat" role="grid" aria-label={`Chess board, ${SIDE[flip ? "p" : "r"].toLowerCase()} at the bottom`}>
                {rows.map((r) => (
                  <div role="row" key={r} className="chess-row">
                    {files.map((f) => {
                      const s = r * 8 + f;
                      const c = pos.b[s];
                      const isTarget = targets.some((m) => m.to === s);
                      const cls = [
                        "chess-sq",
                        (r + f) % 2 === 1 ? "light" : "dark",
                        s === selected && "selected",
                        isTarget && (c ? "capture" : "target"),
                        lastMove && (lastMove.from === s || lastMove.to === s) && "last",
                        s === checkSq && "check",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <div role="gridcell" key={s} className="chess-cell">
                          <button
                            ref={(b) => {
                              cells.current[s] = b;
                            }}
                            className={cls}
                            tabIndex={s === focus ? 0 : -1}
                            aria-label={`${sqName(s)}, ${c ? pieceLabel(c) : "empty"}${s === selected ? ", picked up" : ""}${isTarget ? ", can move here" : ""}`}
                            aria-pressed={s === selected}
                            onFocus={() => setFocus(s)}
                            onKeyDown={(e) => onKey(e, s)}
                            onClick={() => onSquare(s)}
                          >
                            {c && (
                              <span className={`chess-piece ${sideOf(c)}`} aria-hidden="true">
                                {GLYPH[kindOf(c)]}
                              </span>
                            )}
                            {f === files[0] && <span className="chess-coord rank" aria-hidden="true">{r + 1}</span>}
                            {r === rows[7] && <span className="chess-coord file" aria-hidden="true">{"abcdefgh"[f]}</span>}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          )}
          <form
            className="chess-type"
            onSubmit={(e) => {
              e.preventDefault();
              typeMove();
            }}
          >
            <label htmlFor="chess-move">Type a move</label>
            <input id="chess-move" value={typed} onChange={(e) => {
                setTyped(e.target.value);
                setTypedErr("");
              }}
              aria-invalid={typedErr ? true : undefined}
              aria-describedby={typedErr ? "chess-move-err" : undefined}
              placeholder="e2e4 or Nf3" autoComplete="off" spellCheck={false} disabled={over || thinking || !yourTurn(game, played)} />
            <button className="btn small" type="submit" disabled={!typed.trim() || over || thinking || !yourTurn(game, played)}>
              Play
            </button>
          </form>
          {typedErr && (
            <p id="chess-move-err" className="chess-type-err" role="alert">
              {typedErr}
            </p>
          )}
          <p className="sr-only" aria-live="polite">
            {said}
          </p>
        </section>

        <aside className="chess-side">
          <section className="chess-card" aria-label="This game">
            <h3>
              This game <span lang="ja">局</span>
            </h3>
            <div className="chess-taken">
              {(["p", "r"] as ChessSide[]).map((side) => (
                <p key={side} className={side}>
                  <span className="chess-taken-who">{SIDE[side]} lost</span>
                  <span aria-label={captured(side).length ? captured(side).map((k) => PIECE_NAME[k]).join(", ") : "nothing"}>
                    {captured(side).length ? captured(side).map((k, i) => <span key={i} className={`chess-piece small ${side}`} aria-hidden="true">{GLYPH[k]}</span>) : "—"}
                  </span>
                </p>
              ))}
              <p className="chess-balance">{balance === 0 ? "Even on material." : `${balance > 0 ? "Red" : "Purple"} is ${Math.abs(balance)} ahead on material.`}</p>
            </div>
            <ol className="chess-moves" aria-label="Moves">
              {pairs.length === 0 && <li className="none">No moves yet.</li>}
              {pairs.map(([a, b], i) => (
                <li key={i}>
                  <span className="n">{i + 1}.</span> <span className="r">{a}</span>
                  {b && <> <span className="p">{b}</span></>}
                </li>
              ))}
            </ol>
            <div className="chess-actions">
              <button className="btn small" onClick={undo} disabled={!undoN || thinking}>
                Undo
              </button>
              <button className="btn small" onClick={() => setResign(true)} disabled={over || game.moves.length === 0}>
                Resign
              </button>
              <button className="btn small primary" onClick={() => setSetup(true)}>
                New game
              </button>
            </div>
          </section>

          <section className="chess-card" aria-label="Your record">
            <h3>
              Your record <span lang="ja">戦績</span>
            </h3>
            <table className="chess-record">
              <thead>
                <tr>
                  <th scope="col">Against</th>
                  <th scope="col">Won</th>
                  <th scope="col">Lost</th>
                  <th scope="col">Drawn</th>
                </tr>
              </thead>
              <tbody>
                {LEVELS.map((lv) => (
                  <tr key={lv.id}>
                    <th scope="row">
                      <span lang="ja">{lv.jp}</span> {lv.name}
                    </th>
                    <td>{t.levels[lv.id].won}</td>
                    <td>{t.levels[lv.id].lost}</td>
                    <td>{t.levels[lv.id].drawn}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="chess-two">
              {t.two === 1 ? "1 game" : `${t.two} games`} for two players.{" "}
              {record.length > 0 && (
                <button className="link" onClick={() => setClearing(true)}>
                  Clear the record
                </button>
              )}
            </p>
          </section>

          <section className="chess-card chess-legend" aria-label="The pieces">
            <h3>
              The pieces <span lang="ja">駒</span>
            </h3>
            <ul>
              {(["k", "q", "r", "b", "n", "p"] as Kind[]).map((k) => (
                <li key={k}>
                  <span className="chess-legend-jp" lang="ja" aria-hidden="true">{PIECE_JP[k].jp}</span>
                  <span>
                    {PIECE_JP[k].name} <span className="dim">({PIECE_NAME[k]})</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      {promo && (
        <Modal title="Promote your pawn" onClose={() => setPromo(null)} footer={<button className="btn" onClick={() => setPromo(null)}>Cancel</button>}>
          <p>It reached the far side. What does it become?</p>
          <div className="chess-promo">
            {(["q", "r", "b", "n"] as Promo[]).map((k) => {
              const m = promo.find((x) => x.promo === k);
              return (
                <button
                  key={k}
                  className="btn"
                  onClick={() => {
                    setPromo(null);
                    if (m) playMove(m);
                  }}
                >
                  <span className={`chess-piece ${pos.turn}`} aria-hidden="true">{GLYPH[k]}</span> {PIECE_JP[k].name} ({PIECE_NAME[k]})
                </button>
              );
            })}
          </div>
        </Modal>
      )}

      {resign && (
        <Modal
          title="Resign this game?"
          onClose={() => setResign(false)}
          footer={
            <>
              <button className="btn" onClick={() => setResign(false)}>
                Keep playing
              </button>
              <button className="btn danger" onClick={doResign}>
                Resign
              </button>
            </>
          }
        >
          <p>{game.mode === "ai" ? `It goes in your record as a loss to the ${levelOf(game.level).name}.` : `${SIDE[pos.turn]} resigns, and ${SIDE[pos.turn === "r" ? "p" : "r"].toLowerCase()} wins.`}</p>
        </Modal>
      )}

      {clearing && (
        <Modal
          title="Clear your chess record?"
          onClose={() => setClearing(false)}
          footer={
            <>
              <button className="btn" onClick={() => setClearing(false)}>
                Keep it
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  setClearing(false);
                  later(chessClearRecord)
                    .then(() => setRecord([]))
                    .catch((e) => notify(errMsg(e)));
                }}
              >
                Clear the record
              </button>
            </>
          }
        >
          <p>All {record.length} finished games go, and this can't be undone. The game on the board stays.</p>
        </Modal>
      )}

      {setup && <NewGame current={game} unfinished={!over && game.moves.length > 0} onStart={start} onClose={() => setSetup(false)} />}
    </div>
  );
}

function NewGame(props: { current: ChessGame; unfinished: boolean; onStart: (mode: ChessGame["mode"], level: number, you: ChessSide) => void; onClose: () => void }) {
  const [mode, setMode] = useState(props.current.mode);
  const [level, setLevel] = useState(props.current.level);
  const [side, setSide] = useState<ChessSide | "any">(props.current.you);
  const begin = () => props.onStart(mode, level, side === "any" ? (Math.random() < 0.5 ? "r" : "p") : side);
  return (
    <Modal
      title="New game"
      onClose={props.onClose}
      className="chess-new"
      footer={
        <>
          <button className="btn" onClick={props.onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={begin}>
            Start
          </button>
        </>
      }
    >
      {props.unfinished && <p className="chess-note">This game isn't over. Starting a new one leaves it, and it won't count.</p>}
      <fieldset>
        <legend>Play</legend>
        <label>
          <input type="radio" name="chess-mode" checked={mode === "ai"} onChange={() => setMode("ai")} /> Against Kakusei
        </label>
        <label>
          <input type="radio" name="chess-mode" checked={mode === "two"} onChange={() => setMode("two")} /> Two players on this PC
        </label>
      </fieldset>
      {mode === "ai" && (
        <>
          <fieldset className="chess-levels">
            <legend>How strong</legend>
            {LEVELS.map((lv) => (
              <label key={lv.id} className={level === lv.id ? "on" : ""}>
                <input type="radio" name="chess-level" checked={level === lv.id} onChange={() => setLevel(lv.id)} />
                <span className="chess-level-jp" lang="ja" aria-hidden="true">{lv.jp}</span>
                <span>
                  <b>{lv.name}</b>
                  <span className="dim">{lv.blurb}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>You play</legend>
            {(["r", "p", "any"] as const).map((s) => (
              <label key={s}>
                <input type="radio" name="chess-side" checked={side === s} onChange={() => setSide(s)} /> {s === "r" ? "Red (moves first)" : s === "p" ? "Purple" : "Either, by chance"}
              </label>
            ))}
          </fieldset>
        </>
      )}
    </Modal>
  );
}

export default ChessPage;
