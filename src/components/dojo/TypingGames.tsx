// The Dojo's typing games: a passage, a 60-second sprint and falling words.
// Each ends by calling `onDone` with its score (and accuracy, for the first two).
import { useEffect, useMemo, useRef, useState } from "react";
import { shuffle } from "../../dojo/packs";

type Done = (score: number, accuracy?: number) => void;

const round1 = (n: number) => Math.round(n * 10) / 10;
/** Words a minute from correct letters (five to a word) over some milliseconds; nobody types over 300. */
const wpmOf = (correctChars: number, ms: number) => Math.min(300, correctChars / 5 / (Math.max(ms, 1000) / 60_000));

/** Type one passage, word for word. Mistakes can be fixed with Backspace, but still count against accuracy. */
export function PassageGame(props: { text: string; title: string; source: string; onDone: Done }) {
  const { text, onDone } = props;
  const [typed, setTyped] = useState("");
  const [, tick] = useState(0);
  const start = useRef<number | null>(null);
  const keys = useRef(0);
  const errors = useRef(0);
  const ended = useRef(false);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const t = window.setInterval(() => start.current !== null && tick((n) => n + 1), 500);
    return () => window.clearInterval(t);
  }, []);

  const correct = useMemo(() => [...typed].filter((c, i) => c === text[i]).length, [typed, text]);
  const elapsed = start.current === null ? 0 : performance.now() - start.current;

  function change(raw: string) {
    if (ended.current) return;
    const v = raw.replace(/[\r\n]/g, "").slice(0, text.length);
    if (start.current === null && v.length > 0) start.current = performance.now();
    for (let i = typed.length; i < v.length; i++) {
      keys.current++;
      if (v[i] !== text[i]) errors.current++;
    }
    setTyped(v);
    if (v.length === text.length) {
      ended.current = true;
      const ms = performance.now() - (start.current ?? performance.now());
      const right = [...v].filter((c, i) => c === text[i]).length;
      const acc = keys.current ? ((keys.current - errors.current) / keys.current) * 100 : 100;
      onDone(round1(wpmOf(right, ms)), round1(acc));
    }
  }

  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>{props.title}</h3>
          <span className="sub">{props.source}</span>
        </div>
        <div className="type-meter" aria-live="off">
          <span>
            <b>{start.current === null ? "–" : Math.round(wpmOf(correct, elapsed))}</b> wpm
          </span>
          <span>
            <b>{keys.current ? Math.round(((keys.current - errors.current) / keys.current) * 100) : 100}%</b> accuracy
          </span>
          <span>
            <b>{Math.round((typed.length / text.length) * 100)}%</b> done
          </span>
        </div>
      </div>
      <div className="type-box" onClick={() => input.current?.focus()}>
        <p className="sr-only">{text}</p>
        <div className="type-text" aria-hidden>
          {[...text].map((c, i) => (
            <span key={i} className={i < typed.length ? (typed[i] === c ? "ok" : c === " " ? "bad space" : "bad") : i === typed.length ? "cur" : undefined}>
              {c}
            </span>
          ))}
        </div>
        <textarea
          ref={input}
          className="type-input"
          aria-label="Type the passage here"
          value={typed}
          onChange={(e) => change(e.target.value)}
          onPaste={(e) => e.preventDefault()}
          onDrop={(e) => e.preventDefault()}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
        />
      </div>
      <p className="sub">Start typing: the clock starts with your first key. Backspace fixes a mistake, but it still counts against accuracy.</p>
    </div>
  );
}

const SPRINT_SECS = 60;

/** As many words as you can in 60 seconds. Space or Enter moves to the next word. */
export function SprintGame(props: { words: string[]; onDone: Done }) {
  const { onDone } = props;
  const words = useMemo(() => {
    const out: string[] = [];
    while (out.length < 400) out.push(...shuffle(props.words));
    return out;
  }, [props.words]);
  const [i, setI] = useState(0);
  const [value, setValue] = useState("");
  const [marks, setMarks] = useState<boolean[]>([]);
  const [left, setLeft] = useState(SPRINT_SECS);
  const start = useRef<number | null>(null);
  const chars = useRef(0);
  const ended = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef({ marks, onDone });
  latest.current = { marks, onDone };

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    const t = window.setInterval(() => {
      if (start.current === null || ended.current) return;
      const l = SPRINT_SECS - (performance.now() - start.current) / 1000;
      setLeft(Math.max(0, l));
      if (l <= 0) {
        ended.current = true;
        const m = latest.current.marks;
        const right = m.filter(Boolean).length;
        latest.current.onDone(round1(wpmOf(chars.current, SPRINT_SECS * 1000)), m.length ? round1((right / m.length) * 100) : 0);
      }
    }, 100);
    return () => window.clearInterval(t);
  }, []);

  function change(v: string) {
    if (ended.current) return;
    if (start.current === null && v.trim()) start.current = performance.now();
    if (/[\s]$/.test(v)) {
      const w = v.trim();
      if (!w) return setValue("");
      const ok = w === words[i];
      if (ok) chars.current += w.length + 1;
      setMarks((m) => [...m, ok]);
      setI((n) => n + 1);
      setValue("");
    } else setValue(v);
  }

  const wrongSoFar = value.length > 0 && !words[i].startsWith(value);
  const shown = words.slice(i, i + 14);
  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>60-second sprint</h3>
          <span className="sub">Space or Enter after each word. The clock starts with your first key.</span>
        </div>
        <div className="type-meter">
          <span>
            <b>{Math.ceil(left)}</b> s left
          </span>
          <span>
            <b>{marks.filter(Boolean).length}</b> {marks.filter(Boolean).length === 1 ? "word" : "words"}
          </span>
        </div>
      </div>
      <div className="sprint-lane" aria-label="Words to type">
        {marks.slice(-4).map((ok, k) => (
          <span key={`d${i - 4 + k}`} className={`sprint-word done ${ok ? "ok" : "bad"}`}>
            {words[marks.length - Math.min(4, marks.length) + k]}
          </span>
        ))}
        {shown.map((w, k) => (
          <span key={i + k} className={`sprint-word ${k === 0 ? (wrongSoFar ? "now bad" : "now") : ""}`} aria-current={k === 0 ? "true" : undefined}>
            {w}
          </span>
        ))}
      </div>
      <input
        ref={input}
        className="sprint-input"
        aria-label="Type the highlighted word"
        value={value}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), change(value + " "))}
        onPaste={(e) => e.preventDefault()}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
      />
      <div className="dojo-timebar" style={{ ["--left" as string]: `${(left / SPRINT_SECS) * 100}%` }} />
    </div>
  );
}

interface Drop {
  id: number;
  word: string;
  x: number;
  secs: number;
}

/** Words fall; type each one before it lands. Three misses and it's over. */
export function FallingGame(props: { words: string[]; onDone: Done }) {
  const { onDone } = props;
  const pool = useMemo(() => shuffle([...new Set(props.words.filter((w) => w.length >= 3))]), [props.words]);
  const [drops, setDrops] = useState<Drop[]>([]);
  const [lives, setLives] = useState(3);
  const [caught, setCaught] = useState(0);
  const [value, setValue] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const next = useRef(0);
  const caughtRef = useRef(0);
  const ended = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => {
    let t = 0;
    const spawn = () => {
      if (ended.current) return;
      const c = caughtRef.current;
      const word = pool[next.current % pool.length];
      setDrops((d) => [...d, { id: next.current, word, x: 6 + Math.random() * 78, secs: Math.max(4, 9 - c * 0.15) }]);
      next.current++;
      t = window.setTimeout(spawn, Math.max(800, 2200 - c * 60));
    };
    t = window.setTimeout(spawn, 500);
    return () => window.clearTimeout(t);
  }, [pool]);

  function miss(id: number) {
    if (ended.current) return;
    setDrops((d) => d.filter((x) => x.id !== id));
    setLives((l) => {
      const left = l - 1;
      if (left <= 0 && !ended.current) {
        ended.current = true;
        window.setTimeout(() => onDone(caughtRef.current), 0);
      }
      return Math.max(0, left);
    });
  }

  function change(v: string) {
    if (ended.current) return;
    const w = v.trim().toLowerCase();
    const hit = drops.find((d) => d.word === w);
    if (hit) {
      setDrops((d) => d.filter((x) => x.id !== hit.id));
      caughtRef.current++;
      setCaught(caughtRef.current);
      setFlash(hit.word);
      setValue("");
    } else setValue(/\s$/.test(v) ? "" : v);
  }

  const aim = value.trim().toLowerCase();
  return (
    <div className="dojo-game">
      <div className="type-head">
        <div>
          <h3>Falling words</h3>
          <span className="sub">Type a word to catch it. They fall faster as you go.</span>
        </div>
        <div className="type-meter">
          <span>
            <b>{caught}</b> caught
          </span>
          <span aria-label={`${lives} lives left`}>
            {[0, 1, 2].map((k) => (
              <i key={k} className={`life ${k < lives ? "on" : ""}`} />
            ))}
          </span>
        </div>
      </div>
      <div className="fall-field" onClick={() => input.current?.focus()}>
        {drops.map((d) => (
          <span
            key={d.id}
            className={`drop ${aim && d.word.startsWith(aim) ? "aim" : ""}`}
            style={{ left: `${d.x}%`, animationDuration: `${d.secs}s` }}
            onAnimationEnd={() => miss(d.id)}
            data-word={d.word}
          >
            {d.word}
          </span>
        ))}
        {flash && (
          <span key={`${flash}${caught}`} className="fall-flash" onAnimationEnd={() => setFlash(null)}>
            {flash}
          </span>
        )}
        <div className="fall-ground" />
      </div>
      <input
        ref={input}
        className="sprint-input"
        aria-label="Type a falling word"
        value={value}
        onChange={(e) => change(e.target.value)}
        onPaste={(e) => e.preventDefault()}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
      />
    </div>
  );
}
