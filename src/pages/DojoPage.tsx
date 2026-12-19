// The Dojo: typing games from old books of strategy and conduct (and the user's
// own texts), training games for six skills, and a status window with levels,
// the day's training and a streak.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { dojoDeleteText, dojoRecord, dojoReset, dojoSaveText, dojoStatus, dojoTexts } from "../api";
import { Modal } from "../components/Modal";
import { ColourClashGame, MemoryGame, NumberHuntGame, QuickDrawGame, QuickMathsGame, SpotTacticGame } from "../components/dojo/MindGames";
import { FallingGame, PassageGame, SprintGame } from "../components/dojo/TypingGames";
import { GAMES, gameInfo, skillInfo } from "../dojo/games";
import { PACKS, partsOf, shuffle, wordsOf } from "../dojo/packs";
import { ago, errMsg } from "../format";
import type { DojoGameId, DojoLevel, DojoRecorded, DojoStatus, OwnText } from "../types";

type Tab = "status" | "typing" | "training";
const TAB_KEY = "kakusei.dojo.tab";
const SOURCE_KEY = "kakusei.dojo.source";
const partKey = (id: string) => `kakusei.dojo.part.${id}`;

/** What's being typed: a pack, or one of the user's own texts. */
type Source = { kind: "pack"; id: string } | { kind: "own"; id: string };

interface Playing {
  game: DojoGameId;
  /** For a passage: what to type, its title and where it's from. */
  passage?: { text: string; title: string; source: string; ownId?: string; part?: number; parts?: number };
  words?: string[];
  /** Changes on "Again", so the game starts fresh. */
  run: number;
}

const pct = (l: DojoLevel) => `${Math.min(100, (l.into / Math.max(1, l.need)) * 100)}%`;

function readSource(): Source {
  try {
    const s = JSON.parse(localStorage.getItem(SOURCE_KEY) ?? "");
    if ((s?.kind === "pack" || s?.kind === "own") && typeof s.id === "string") return s;
  } catch {
    /* the default */
  }
  return { kind: "pack", id: PACKS[0].id };
}

export function DojoPage(props: { notify: (msg: string) => void; active: boolean }) {
  const { notify, active } = props;
  const [st, setSt] = useState<DojoStatus | null>(null);
  const [texts, setTexts] = useState<OwnText[]>([]);
  const [tab, setTabState] = useState<Tab>(() => {
    const t = localStorage.getItem(TAB_KEY);
    return t === "typing" || t === "training" ? t : "status";
  });
  const setTab = (t: Tab) => {
    setTabState(t);
    localStorage.setItem(TAB_KEY, t);
  };
  const [source, setSourceState] = useState<Source>(readSource);
  const setSource = (s: Source) => {
    setSourceState(s);
    localStorage.setItem(SOURCE_KEY, JSON.stringify(s));
  };
  const [playing, setPlaying] = useState<Playing | null>(null);
  const [result, setResult] = useState<{ game: DojoGameId; score: number; accuracy?: number; rec: DojoRecorded | null } | null>(null);
  const [dialog, setDialog] = useState<{ kind: "text"; text: OwnText | null } | { kind: "delete"; text: OwnText } | { kind: "reset" } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    dojoStatus().then(setSt).catch((e) => notify(`Couldn't open the Dojo: ${errMsg(e)}`));
    dojoTexts().then(setTexts).catch(() => {});
  }, [notify]);
  // A new day brings a new day's training.
  useEffect(() => {
    if (active) dojoStatus().then(setSt).catch(() => {});
  }, [active]);
  // Leaving the page ends a game (nothing is kept from it).
  useEffect(() => {
    if (!active) setPlaying(null);
  }, [active]);

  const own = source.kind === "own" ? texts.find((t) => t.id === source.id) : undefined;
  const pack = source.kind === "pack" ? (PACKS.find((p) => p.id === source.id) ?? PACKS[0]) : undefined;
  const sourceName = own ? own.title : (pack ?? PACKS[0]).name;
  const sourceTexts = useMemo(() => (own ? [own.body] : (pack ?? PACKS[0]).passages.map((p) => p.text)), [own, pack]);

  function start(game: DojoGameId) {
    setResult(null);
    const run = Date.now();
    if (game === "typing-passage") {
      if (own) {
        const parts = partsOf(own.body);
        const part = Math.min(Number(localStorage.getItem(partKey(own.id)) ?? 0) || 0, parts.length - 1);
        setPlaying({ game, run, passage: { text: parts[part], title: own.title, source: `Your text · part ${part + 1} of ${parts.length}`, ownId: own.id, part, parts: parts.length } });
      } else {
        const p = pack ?? PACKS[0];
        const pick = shuffle(p.passages)[0];
        setPlaying({ game, run, passage: { text: pick.text, title: pick.title, source: `${p.name} · ${p.source}` } });
      }
    } else if (game === "typing-sprint" || game === "typing-falling") {
      const words = wordsOf(sourceTexts, game === "typing-falling" ? 3 : 2);
      if (words.length < 5) return notify("That text has too few words for this game. Try a passage instead.");
      setPlaying({ game, run, words });
    } else setPlaying({ game, run });
  }

  async function finish(game: DojoGameId, score: number, accuracy?: number) {
    const p = playing;
    setPlaying(null);
    setResult({ game, score, accuracy, rec: null });
    if (p?.passage?.ownId !== undefined && p.passage.part !== undefined && p.passage.parts) {
      localStorage.setItem(partKey(p.passage.ownId), String((p.passage.part + 1) % p.passage.parts));
    }
    try {
      const rec = await dojoRecord({ game, score, accuracy: accuracy ?? null });
      setSt(rec.status);
      setResult({ game, score, accuracy, rec });
    } catch (e) {
      notify(`Couldn't keep that score: ${errMsg(e)}`);
    }
  }

  async function run<T>(f: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    try {
      return await f();
    } catch (e) {
      notify(errMsg(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  const best = (id: DojoGameId) => {
    const g = st?.games.find((x) => x.id === id);
    return g?.best == null ? "No score yet" : `Best ${gameInfo(id).unit(g.best)}`;
  };

  // ---------------------------------------------------------------- a game, or its result

  if (playing || result) {
    const g = gameInfo((playing ?? result)!.game);
    return (
      <div className="page dojo-page">
        <div className="page-head">
          <div>
            <h1>Dojo</h1>
            <p className="sub">
              {skillInfo(g.skill).name} · {g.name}
            </p>
          </div>
          <div className="row-actions">
            <button
              className="btn"
              onClick={() => {
                setPlaying(null);
                setResult(null);
              }}
            >
              {playing ? "Stop (no score)" : "Back to the Dojo"}
            </button>
          </div>
        </div>
        <section className="card">
          {playing ? (
            <GameView key={playing.run} p={playing} onDone={(score, acc) => finish(playing.game, score, acc)} />
          ) : (
            result && <ResultView r={result} onAgain={() => start(result.game)} onBack={() => setResult(null)} />
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="page dojo-page">
      <div className="page-head">
        <div>
          <h1>Dojo</h1>
          <p className="sub">
            Type the teachings of old masters, and train your memory, focus, self-control, speed, logic and awareness. A few minutes a day adds up. Kept on this PC;
            nothing here changes your PC.
          </p>
        </div>
        <div className="tabs" role="tablist" aria-label="Dojo">
          {(["status", "typing", "training"] as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
              {t === "status" ? "Status" : t === "typing" ? "Typing" : "Training"}
            </button>
          ))}
        </div>
      </div>

      {!st ? (
        <section className="card">
          <p className="sub">Opening the Dojo…</p>
        </section>
      ) : tab === "status" ? (
        <>
          <StatusWindow st={st} />
          <div className="dojo-two">
            <section className="card">
              <h2>Today's training</h2>
              <p className="sub">
                Three games, new each day. Do all three for +{st.dailyBonus} XP{st.dailyDone ? ": done for today, well trained." : "."}
              </p>
              <ul className="daily-list">
                {st.daily.map((d) => {
                  const info = gameInfo(d.game);
                  return (
                    <li key={d.game} className={d.done ? "done" : ""}>
                      <span className="daily-check" aria-hidden>
                        {d.done ? "✓" : ""}
                      </span>
                      <span className="daily-text">
                        <strong>{info.name}</strong>
                        <span className="sub">
                          {skillInfo(info.skill).name}
                          {info.skill === "typing" ? ` · ${sourceName}` : ""}
                        </span>
                      </span>
                      <button className={`btn small ${d.done ? "" : "primary"}`} onClick={() => start(d.game)} aria-label={`${d.done ? "Again" : "Start"}: ${info.name}`}>
                        {d.done ? "Again" : "Start"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="card">
              <h2>Recent</h2>
              {st.recent.length === 0 ? (
                <p className="sub">Nothing yet. Start with today's training, or pick any game from Typing or Training.</p>
              ) : (
                <ul className="recent-list">
                  {st.recent.slice(0, 6).map((r, k) => (
                    <li key={`${r.at}-${k}`}>
                      <span>
                        <strong>{gameInfo(r.game).name}</strong> <span className="sub">{ago(r.at)}</span>
                      </span>
                      <span>
                        {gameInfo(r.game).unit(r.score)} <span className="xp">+{r.xp} XP</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="row-actions end">
                <button className="btn small" onClick={() => setDialog({ kind: "reset" })} disabled={st.totalXp === 0}>
                  Start over…
                </button>
              </div>
            </section>
          </div>
        </>
      ) : tab === "typing" ? (
        <>
          <section className="card">
            <h2>What to type</h2>
            <p className="sub">Teachings from old books of strategy and conduct, long out of copyright, told in Kakusei's own words. Or paste in your own notes.</p>
            <div className="pack-grid" role="radiogroup" aria-label="What to type">
              {PACKS.map((p) => (
                <button
                  key={p.id}
                  role="radio"
                  aria-checked={source.kind === "pack" && source.id === p.id}
                  className={`pack-card ${source.kind === "pack" && source.id === p.id ? "active" : ""}`}
                  onClick={() => setSource({ kind: "pack", id: p.id })}
                >
                  <span className="pack-name">{p.name}</span>
                  <span className="sub">{p.source}</span>
                  <span className="pack-blurb">{p.blurb}</span>
                  <span className="sub">{p.passages.length} passages</span>
                </button>
              ))}
              <button
                role="radio"
                aria-checked={source.kind === "own"}
                className={`pack-card own ${source.kind === "own" ? "active" : ""}`}
                onClick={() => (texts.length ? setSource({ kind: "own", id: own?.id ?? texts[0].id }) : setDialog({ kind: "text", text: null }))}
              >
                <span className="pack-name">Your own texts</span>
                <span className="sub">Notes, rules, anything you paste in</span>
                <span className="pack-blurb">Practise on what you want to remember.</span>
                <span className="sub">{texts.length === 1 ? "1 text" : `${texts.length} texts`}</span>
              </button>
            </div>
            {source.kind === "own" && (
              <div className="own-texts">
                <ul className="own-list" role="radiogroup" aria-label="Your texts">
                  {texts.map((t) => (
                    <li key={t.id} className={own?.id === t.id ? "active" : ""}>
                      <button role="radio" aria-checked={own?.id === t.id} className="own-pick" onClick={() => setSource({ kind: "own", id: t.id })}>
                        <strong>{t.title}</strong>
                        <span className="sub">
                          {t.body.length.toLocaleString()} characters · {partsOf(t.body).length === 1 ? "1 part" : `${partsOf(t.body).length} parts`}
                        </span>
                      </button>
                      <button className="btn small" onClick={() => setDialog({ kind: "text", text: t })} aria-label={`Edit ${t.title}`}>
                        Edit
                      </button>
                      <button className="btn small" onClick={() => setDialog({ kind: "delete", text: t })} aria-label={`Delete ${t.title}`}>
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="row-actions">
                  <button className="btn" onClick={() => setDialog({ kind: "text", text: null })}>
                    Add a text…
                  </button>
                  <span className="sub">Kept on this PC as plain text, and never given to Ask Kakusei. For private notes, use the Journal.</span>
                </div>
              </div>
            )}
          </section>
          <section className="card">
            <h2>How to type it</h2>
            <p className="sub">
              Typing <strong>{sourceName}</strong>.
            </p>
            <div className="mode-grid">
              {GAMES.filter((g) => g.skill === "typing").map((g) => (
                <div key={g.id} className="mode-card">
                  <strong>{g.name}</strong>
                  <span className="sub">{g.blurb}</span>
                  <span className="mode-best">{best(g.id)}</span>
                  <button className="btn primary" onClick={() => start(g.id)} disabled={source.kind === "own" && !own} aria-label={`Start ${g.name}`}>
                    Start
                  </button>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : (
        <section className="card">
          <h2>Training</h2>
          <p className="sub">One short game for each skill. They're practice, not a test of intelligence: the more you play, the better you get at them.</p>
          <div className="train-grid">
            {GAMES.filter((g) => g.skill !== "typing").map((g) => {
              const lvl = st.skills.find((k) => k.id === g.skill)!;
              return (
                <div key={g.id} className="train-card">
                  <div className="train-top">
                    <span className="train-skill">{skillInfo(g.skill).name}</span>
                    <span className="sub">Lv {lvl.level}</span>
                  </div>
                  <strong>{g.name}</strong>
                  <span className="sub">{g.blurb}</span>
                  <span className="mode-best">{best(g.id)}</span>
                  <button className="btn primary" onClick={() => start(g.id)} aria-label={`Train ${g.name}`}>
                    Train
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {dialog?.kind === "text" && (
        <TextDialog
          text={dialog.text}
          busy={busy}
          onClose={() => setDialog(null)}
          onSave={async (title, body) => {
            const list = await run(() => dojoSaveText(dialog.text?.id ?? null, title, body));
            if (!list) return;
            setTexts(list);
            const saved = dialog.text ? list.find((t) => t.id === dialog.text!.id) : list[list.length - 1];
            if (saved) setSource({ kind: "own", id: saved.id });
            setDialog(null);
            notify(dialog.text ? "Text saved." : `Added "${saved?.title}". Pick a way to type it below.`);
          }}
        />
      )}
      {dialog?.kind === "delete" && (
        <Modal
          title="Delete this text?"
          busy={busy}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={busy}>
                Keep it
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={async () => {
                  const list = await run(() => dojoDeleteText(dialog.text.id));
                  if (!list) return;
                  setTexts(list);
                  localStorage.removeItem(partKey(dialog.text.id));
                  if (source.kind === "own" && source.id === dialog.text.id) setSource(list.length ? { kind: "own", id: list[0].id } : { kind: "pack", id: PACKS[0].id });
                  setDialog(null);
                  notify(`Deleted "${dialog.text.title}".`);
                }}
              >
                Delete
              </button>
            </>
          }
        >
          <p>
            "{dialog.text.title}" will be gone from the Dojo. This can't be undone, so keep a copy if you still want it. Your levels and scores stay.
          </p>
        </Modal>
      )}
      {dialog?.kind === "reset" && (
        <Modal
          title="Start over?"
          busy={busy}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={busy}>
                Keep my progress
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={async () => {
                  const s = await run(() => dojoReset());
                  if (!s) return;
                  setSt(s);
                  setDialog(null);
                  notify("The Dojo starts over from level 1.");
                }}
              >
                Start over
              </button>
            </>
          }
        >
          <p>Every skill goes back to level 1, and your best scores, streak and days trained are cleared. This can't be undone. Your own texts stay.</p>
        </Modal>
      )}
    </div>
  );
}

/** The status window: level and title, the XP bar, the seven skills and the streak. */
function StatusWindow(props: { st: DojoStatus }) {
  const { st } = props;
  return (
    <section className="hud status-window" aria-label="Status">
      <div className="hud-title">
        <span>Status</span>
      </div>
      <div className="status-top">
        <div className="status-level">
          <span className="status-label">Level</span>
          <span className="status-num">{st.level}</span>
        </div>
        <div className="status-main">
          <div className="status-row">
            <span className="status-label">Title</span>
            <span className="status-title">{st.title}</span>
          </div>
          <div className="status-xp">
            <div className="hud-bar" style={{ ["--fill" as string]: pct(st) } as CSSProperties} role="progressbar" aria-label="XP to the next level" aria-valuemin={0} aria-valuemax={st.need} aria-valuenow={st.into} />
            <span className="sub">
              {st.into} / {st.need} XP to level {st.level + 1}
            </span>
          </div>
        </div>
        <div className="status-side">
          <div>
            <span className="status-label">Streak</span>
            <span className="status-val">{st.streak === 1 ? "1 day" : `${st.streak} days`}</span>
          </div>
          <div>
            <span className="status-label">Trained</span>
            <span className="status-val">{st.daysTrained === 1 ? "1 day" : `${st.daysTrained} days`}</span>
          </div>
          <div>
            <span className="status-label">Total XP</span>
            <span className="status-val">{st.totalXp.toLocaleString()}</span>
          </div>
        </div>
      </div>
      <div className="status-skills">
        {st.skills.map((k) => {
          const info = skillInfo(k.id);
          return (
            <div key={k.id} className="skill-row" title={info.blurb}>
              <span className="skill-short">{info.short}</span>
              <span className="skill-name">{info.name}</span>
              <span className="skill-lv">Lv {k.level}</span>
              <div className="hud-bar thin" style={{ ["--fill" as string]: pct(k) } as CSSProperties} role="progressbar" aria-label={`${info.name}: level ${k.level}`} aria-valuemin={0} aria-valuemax={k.need} aria-valuenow={k.into} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function GameView(props: { p: Playing; onDone: (score: number, accuracy?: number) => void }) {
  const { p, onDone } = props;
  switch (p.game) {
    case "typing-passage":
      return <PassageGame text={p.passage!.text} title={p.passage!.title} source={p.passage!.source} onDone={onDone} />;
    case "typing-sprint":
      return <SprintGame words={p.words!} onDone={onDone} />;
    case "typing-falling":
      return <FallingGame words={p.words!} onDone={onDone} />;
    case "memory-grid":
      return <MemoryGame onDone={onDone} />;
    case "focus-table":
      return <NumberHuntGame onDone={onDone} />;
    case "control-colors":
      return <ColourClashGame onDone={onDone} />;
    case "speed-draw":
      return <QuickDrawGame onDone={onDone} />;
    case "logic-math":
      return <QuickMathsGame onDone={onDone} />;
    case "awareness-tactics":
      return <SpotTacticGame onDone={onDone} />;
  }
}

function ResultView(props: { r: { game: DojoGameId; score: number; accuracy?: number; rec: DojoRecorded | null }; onAgain: () => void; onBack: () => void }) {
  const { r } = props;
  const info = gameInfo(r.game);
  const skill = skillInfo(info.skill);
  return (
    <div className="dojo-result" role="status">
      <span className="status-label">{info.name}</span>
      <div className="result-score">{info.unit(r.score)}</div>
      {r.accuracy !== undefined && <div className="sub">{Math.round(r.accuracy)}% accuracy</div>}
      {r.rec ? (
        <div className="result-gains">
          <span className="xp">
            +{r.rec.xp} {skill.name} XP
          </span>
          {r.rec.bonus > 0 && <span className="xp">+{r.rec.bonus} XP: today's training done</span>}
          {r.rec.newBest && <span className="chip good">New best</span>}
        </div>
      ) : (
        <div className="sub">Keeping your score…</div>
      )}
      {r.rec?.skillLevelUp && (
        <div className="level-up">
          Level up: {skill.name} is now level {r.rec.skillLevelUp}
        </div>
      )}
      {r.rec?.levelUp && (
        <div className="level-up big">
          Level up: you're level {r.rec.levelUp}, {r.rec.status.title}
        </div>
      )}
      <div className="row-actions">
        <button className="btn primary" onClick={props.onAgain} autoFocus>
          Again
        </button>
        <button className="btn" onClick={props.onBack}>
          Back to the Dojo
        </button>
      </div>
    </div>
  );
}

function TextDialog(props: { text: OwnText | null; busy: boolean; onClose: () => void; onSave: (title: string, body: string) => void }) {
  const [title, setTitle] = useState(props.text?.title ?? "");
  const [body, setBody] = useState(props.text?.body ?? "");
  return (
    <Modal
      title={props.text ? "Edit your text" : "Add your own text"}
      busy={props.busy}
      wide
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={props.busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => props.onSave(title, body)} disabled={props.busy || body.trim().length < 20}>
            Save
          </button>
        </>
      }
    >
      <label className="field">
        <span>Title</span>
        <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Optional: the first words are used if you leave it empty" data-autofocus />
      </label>
      <label className="field">
        <span>Text</span>
        <textarea className="own-body" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Paste or type notes, rules or anything you want to remember: at least a sentence or two." rows={10} />
      </label>
      <p className="sub">
        Curly quotes and long dashes become plain ones so everything can be typed. Long texts are typed a part at a time, and the Dojo remembers where you got to. Up to 20,000
        characters, kept on this PC as plain text.
      </p>
    </Modal>
  );
}
