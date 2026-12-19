// The Dojo's training games, one for each skill. Each ends by calling `onDone`
// with its score.
import { useEffect, useMemo, useRef, useState } from "react";
import { shuffle } from "../../dojo/packs";
import { SCENES, TACTICS, tactic } from "../../dojo/tactics";

type Done = (score: number) => void;

const pickCells = (count: number, of: number) => new Set(shuffle([...Array(of).keys()]).slice(0, count));

// ---------------------------------------------------------------- memory

/** Squares light up for a moment; pick the same ones. One more each round; three mistakes and it ends. */
export function MemoryGame(props: { onDone: Done }) {
  const { onDone } = props;
  const [level, setLevel] = useState(3);
  const [best, setBest] = useState(0);
  const [misses, setMisses] = useState(0);
  const side = level <= 5 ? 4 : level <= 9 ? 5 : 6;
  const [round, setRound] = useState(0);
  const pattern = useMemo(() => pickCells(level, side * side), [level, side, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const [phase, setPhase] = useState<"show" | "recall" | "right" | "wrong">("show");
  const [found, setFound] = useState<Set<number>>(new Set());
  const [wrong, setWrong] = useState<number | null>(null);

  useEffect(() => {
    if (phase !== "show") return;
    const t = window.setTimeout(() => setPhase("recall"), 900 + level * 120);
    return () => window.clearTimeout(t);
  }, [phase, level, round]);

  function pick(i: number) {
    if (phase !== "recall" || found.has(i)) return;
    if (pattern.has(i)) {
      const f = new Set(found).add(i);
      setFound(f);
      if (f.size === pattern.size) {
        setBest(level);
        setPhase("right");
        window.setTimeout(() => {
          setFound(new Set());
          setLevel((l) => l + 1);
          setRound((r) => r + 1);
          setPhase("show");
        }, 600);
      }
    } else {
      setWrong(i);
      setPhase("wrong");
      const m = misses + 1;
      setMisses(m);
      window.setTimeout(() => {
        if (m >= 3) return onDone(best);
        setWrong(null);
        setFound(new Set());
        setRound((r) => r + 1);
        setPhase("show");
      }, 700);
    }
  }

  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>Pattern memory</h3>
          <span className="sub">{phase === "show" ? "Remember the lit squares…" : phase === "recall" ? `Pick the ${level} squares that were lit.` : phase === "right" ? "Right!" : "Not that one."}</span>
        </div>
        <div className="type-meter">
          <span>
            <b>{level}</b> squares
          </span>
          <span aria-label={`${3 - misses} tries left`}>
            {[0, 1, 2].map((k) => (
              <i key={k} className={`life ${k < 3 - misses ? "on" : ""}`} />
            ))}
          </span>
        </div>
      </div>
      <div className="mem-grid" style={{ gridTemplateColumns: `repeat(${side}, 1fr)` }} data-phase={phase}>
        {[...Array(side * side).keys()].map((i) => (
          <button
            key={`${round}-${i}`}
            className={`mem-cell ${phase === "show" && pattern.has(i) ? "lit" : ""} ${found.has(i) ? "found" : ""} ${wrong === i ? "wrong" : ""} ${phase === "wrong" && pattern.has(i) && !found.has(i) ? "missed" : ""}`}
            aria-label={`Square ${i + 1}`}
            disabled={phase !== "recall"}
            onClick={() => pick(i)}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- focus

/** Find 1 to 25 in a scrambled table, in order. */
export function NumberHuntGame(props: { onDone: Done }) {
  const { onDone } = props;
  const cells = useMemo(() => shuffle([...Array(25).keys()].map((n) => n + 1)), []);
  const [want, setWant] = useState(1);
  const [miss, setMiss] = useState<number | null>(null);
  const [, tick] = useState(0);
  const start = useRef(performance.now());
  const ended = useRef(false);

  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 100);
    return () => window.clearInterval(t);
  }, []);

  function pick(n: number) {
    if (ended.current) return;
    if (n === want) {
      if (n === 25) {
        ended.current = true;
        onDone(Math.round((performance.now() - start.current) / 100) / 10);
      }
      setWant(n + 1);
      setMiss(null);
    } else setMiss(n);
  }

  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>Number hunt</h3>
          <span className="sub">Click 1 to 25 in order. Keep your eyes near the middle and let the numbers come to you.</span>
        </div>
        <div className="type-meter">
          <span>
            Find <b>{Math.min(want, 25)}</b>
          </span>
          <span>
            <b>{((performance.now() - start.current) / 1000).toFixed(1)}</b> s
          </span>
        </div>
      </div>
      <div className="hunt-grid">
        {cells.map((n) => (
          <button key={n} className={`hunt-cell ${n < want ? "found" : ""} ${miss === n ? "wrong" : ""}`} onClick={() => pick(n)}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- control

const INKS = [
  { id: "red", name: "Red", key: "r", hex: "#ff4d4d" },
  { id: "blue", name: "Blue", key: "b", hex: "#4d8dff" },
  { id: "green", name: "Green", key: "g", hex: "#38d27a" },
  { id: "yellow", name: "Yellow", key: "y", hex: "#ffd23f" },
];
const CLASH_SECS = 30;

/** Name the colour of the ink, not the word. Right +1, wrong −1, for 30 seconds. */
export function ColourClashGame(props: { onDone: Done }) {
  const { onDone } = props;
  const make = () => {
    const word = INKS[Math.floor(Math.random() * 4)];
    const others = INKS.filter((c) => c.id !== word.id);
    const ink = Math.random() < 0.75 ? others[Math.floor(Math.random() * 3)] : word;
    return { word, ink };
  };
  const [card, setCard] = useState(make);
  const [points, setPoints] = useState(0);
  const [feedback, setFeedback] = useState<"ok" | "bad" | null>(null);
  const [left, setLeft] = useState(CLASH_SECS);
  const start = useRef(performance.now());
  const ended = useRef(false);
  const latest = useRef({ points, onDone, card });
  latest.current = { points, onDone, card };

  useEffect(() => {
    const t = window.setInterval(() => {
      if (ended.current) return;
      const l = CLASH_SECS - (performance.now() - start.current) / 1000;
      setLeft(Math.max(0, l));
      if (l <= 0) {
        ended.current = true;
        latest.current.onDone(latest.current.points);
      }
    }, 100);
    const onKey = (e: KeyboardEvent) => {
      const ink = INKS.find((c) => c.key === e.key.toLowerCase());
      if (ink && !e.ctrlKey && !e.altKey && !e.metaKey) answer(ink.id);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("keydown", onKey);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function answer(id: string) {
    if (ended.current) return;
    const ok = id === latest.current.card.ink.id;
    setPoints((p) => p + (ok ? 1 : -1));
    setFeedback(ok ? "ok" : "bad");
    setCard(make());
  }

  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>Colour clash</h3>
          <span className="sub">Click the colour of the ink, not the word. Keys R, B, G and Y work too.</span>
        </div>
        <div className="type-meter">
          <span>
            <b>{Math.ceil(left)}</b> s left
          </span>
          <span>
            <b>{points}</b> points
          </span>
        </div>
      </div>
      <div className={`clash-card ${feedback ?? ""}`} key={`${points}-${card.word.id}-${card.ink.id}`}>
        <span className="clash-word" style={{ color: card.ink.hex }} data-ink={card.ink.id}>
          {card.word.name.toUpperCase()}
        </span>
      </div>
      <div className="clash-answers">
        {INKS.map((c) => (
          <button key={c.id} className="btn" onClick={() => answer(c.id)}>
            {c.name}
          </button>
        ))}
      </div>
      <div className="dojo-timebar" style={{ ["--left" as string]: `${(left / CLASH_SECS) * 100}%` }} />
    </div>
  );
}

// ---------------------------------------------------------------- speed

const DRAW_ROUNDS = 5;

/** Wait for the signal, then strike. Five rounds; the score is the average reaction. */
export function QuickDrawGame(props: { onDone: Done }) {
  const { onDone } = props;
  const [phase, setPhase] = useState<"ready" | "wait" | "go" | "early" | "shown">("ready");
  const [times, setTimes] = useState<number[]>([]);
  const goAt = useRef(0);
  const timer = useRef(0);
  const pad = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    pad.current?.focus();
    return () => window.clearTimeout(timer.current);
  }, []);

  function press() {
    if (phase === "ready" || phase === "early" || phase === "shown") {
      setPhase("wait");
      timer.current = window.setTimeout(() => {
        goAt.current = performance.now();
        setPhase("go");
      }, 1500 + Math.random() * 2500);
    } else if (phase === "wait") {
      window.clearTimeout(timer.current);
      setPhase("early");
    } else if (phase === "go") {
      const ms = Math.round(performance.now() - goAt.current);
      const all = [...times, ms];
      setTimes(all);
      setPhase("shown");
      if (all.length >= DRAW_ROUNDS) onDone(Math.round(all.reduce((a, b) => a + b, 0) / all.length));
    }
  }

  const label =
    phase === "ready"
      ? "Click (or press Space) to start a round"
      : phase === "wait"
        ? "Wait for it…"
        : phase === "go"
          ? "Strike!"
          : phase === "early"
            ? "Too soon! Click to try that round again"
            : `${times[times.length - 1]} ms. Click for the next round`;
  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>Quick draw</h3>
          <span className="sub">When the pad turns bright, click it or press Space as fast as you can.</span>
        </div>
        <div className="type-meter">
          <span>
            Round <b>{Math.min(times.length + 1, DRAW_ROUNDS)}</b> of {DRAW_ROUNDS}
          </span>
        </div>
      </div>
      <button ref={pad} className={`draw-pad ${phase}`} onMouseDown={press} onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), press())}>
        {label}
      </button>
      <div className="draw-times">
        {times.map((t, k) => (
          <span key={k} className="chip">
            {t} ms
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- logic

const MATHS_SECS = 60;
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));

/** A question for `level` right answers so far: sums first, then times tables, then patterns. */
export function mathsQuestion(level: number): { q: string; a: number } {
  if (level < 5) {
    const x = rnd(2, 20);
    const y = rnd(2, 20);
    return Math.random() < 0.5 ? { q: `${x} + ${y}`, a: x + y } : { q: `${Math.max(x, y)} − ${Math.min(x, y)}`, a: Math.max(x, y) - Math.min(x, y) };
  }
  if (level < 10) {
    const x = rnd(2, 9);
    const y = rnd(2, 12);
    const z = rnd(1, 15);
    return Math.random() < 0.6 ? { q: `${x} × ${y}`, a: x * y } : { q: `${x * y} + ${z} − ${x}`, a: x * y + z - x };
  }
  const kind = rnd(0, 2);
  if (kind === 0) {
    const s = rnd(1, 9);
    const d = rnd(2, 9);
    const seq = [0, 1, 2, 3].map((k) => s + d * k);
    return { q: `${seq.join(", ")}, ?`, a: s + d * 4 };
  }
  if (kind === 1) {
    const s = rnd(1, 4);
    const r = rnd(2, 3);
    const seq = [0, 1, 2, 3].map((k) => s * r ** k);
    return { q: `${seq.join(", ")}, ?`, a: s * r ** 4 };
  }
  const x = rnd(3, 12);
  const y = rnd(2, 9);
  const z = rnd(2, 6);
  return { q: `(${x} + ${y}) × ${z}`, a: (x + y) * z };
}

/** Sums and number patterns for 60 seconds. */
export function QuickMathsGame(props: { onDone: Done }) {
  const { onDone } = props;
  const [right, setRight] = useState(0);
  const [question, setQuestion] = useState(() => mathsQuestion(0));
  const [value, setValue] = useState("");
  const [shake, setShake] = useState(0);
  const [left, setLeft] = useState(MATHS_SECS);
  const start = useRef(performance.now());
  const ended = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef({ right, onDone });
  latest.current = { right, onDone };

  useEffect(() => {
    input.current?.focus();
    const t = window.setInterval(() => {
      if (ended.current) return;
      const l = MATHS_SECS - (performance.now() - start.current) / 1000;
      setLeft(Math.max(0, l));
      if (l <= 0) {
        ended.current = true;
        latest.current.onDone(latest.current.right);
      }
    }, 100);
    return () => window.clearInterval(t);
  }, []);

  function submit() {
    if (ended.current || value.trim() === "") return;
    if (Number(value.trim()) === question.a) {
      setRight((r) => r + 1);
      setQuestion(mathsQuestion(right + 1));
    } else {
      setShake((s) => s + 1);
      setQuestion(mathsQuestion(right));
    }
    setValue("");
  }

  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>Quick maths</h3>
          <span className="sub">Type the answer and press Enter. A wrong answer just moves on.</span>
        </div>
        <div className="type-meter">
          <span>
            <b>{Math.ceil(left)}</b> s left
          </span>
          <span>
            <b>{right}</b> right
          </span>
        </div>
      </div>
      <div className={`maths-q ${shake ? "shake" : ""}`} key={shake} aria-live="polite">
        {question.q} = ?
      </div>
      <form
        className="maths-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input ref={input} className="sprint-input" inputMode="numeric" aria-label="Your answer" value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9-]/g, ""))} autoComplete="off" />
        <button className="btn primary" type="submit">
          Answer
        </button>
      </form>
      <div className="dojo-timebar" style={{ ["--left" as string]: `${(left / MATHS_SECS) * 100}%` }} />
    </div>
  );
}

// ---------------------------------------------------------------- awareness

const SCENE_COUNT = 10;

/** Ten short scenes: name the tactic, then see a calm way to answer it. */
export function SpotTacticGame(props: { onDone: Done }) {
  const { onDone } = props;
  const rounds = useMemo(
    () =>
      shuffle(SCENES)
        .slice(0, SCENE_COUNT)
        .map((s) => ({ scene: s, options: shuffle([s.tactic, ...shuffle(TACTICS.filter((t) => t.id !== s.tactic)).slice(0, 3).map((t) => t.id)]) })),
    [],
  );
  const [k, setK] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [right, setRight] = useState(0);
  const round = rounds[k];
  const correct = tactic(round.scene.tactic);

  function pick(id: string) {
    if (picked) return;
    setPicked(id);
    if (id === round.scene.tactic) setRight((r) => r + 1);
  }
  function next() {
    if (k + 1 >= rounds.length) return onDone(right);
    setK(k + 1);
    setPicked(null);
  }

  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>Spot the tactic</h3>
          <span className="sub">Knowing these is for protecting yourself, not for using them on anyone.</span>
        </div>
        <div className="type-meter">
          <span>
            Scene <b>{k + 1}</b> of {rounds.length}
          </span>
          <span>
            <b>{right}</b> right
          </span>
        </div>
      </div>
      <blockquote className="tactic-scene">{round.scene.text}</blockquote>
      <div className="tactic-options" role="group" aria-label="Which tactic is this?">
        {round.options.map((id) => (
          <button
            key={id}
            className={`btn tactic-option ${picked ? (id === round.scene.tactic ? "right" : id === picked ? "wrong" : "") : ""}`}
            onClick={() => pick(id)}
            disabled={!!picked}
          >
            {tactic(id).name}
          </button>
        ))}
      </div>
      {picked && (
        <div className="tactic-answer" role="status">
          <strong>{picked === round.scene.tactic ? "Right: " : "It's "}{correct.name}.</strong> {correct.what}
          <p>
            <b>A calm answer:</b> {round.scene.answer}
          </p>
          <button className="btn primary" onClick={next} autoFocus>
            {k + 1 >= rounds.length ? "See my score" : "Next scene"}
          </button>
        </div>
      )}
    </div>
  );
}
