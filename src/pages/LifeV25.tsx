// Kakusei Life 0.25 panels: the Undying tab, drawn as five stone roads up a
// mountain to a gate at the summit (the stones light as you walk them); the
// vow to live out your days; the pact's cord with its ten knots; the seal
// arts with their talismans and the old prisons; the Grudgebound's panel; and
// the choice to linger on the death screen. Kakusei's own look throughout.
import { useState } from "react";
import type { Life } from "../life/core";
import { actions, linger, type ActionView, type Result } from "../life/engine";
import { LADDER } from "../life/ascent";
import {
  affinity,
  canLinger,
  crossing,
  DAYS,
  ghost,
  gradeOf,
  HIDE_IN,
  isUndying,
  HIDE_ART,
  KNOTS,
  LAST_HOUR,
  odds,
  onRoad,
  PACT_CAP,
  pactBlade,
  pactName,
  pactPower,
  pct as chance,
  PRISONS,
  ROADS,
  SEAL_CAP,
  SEAL_MASTERS,
  SPIRIT_GRADES,
  SPIRIT_NAME,
  termsOf,
  UNENDING_AT,
  WARDENS,
  wardenOdds,
  wardensFor,
  type Road,
  type RoadId,
} from "../life/undying";
import { HOW, PAGE_ART, PAGE_CAP, roomFor, SELF_ART, SELF_CAP, sealedOf, shareOf } from "../life/sealing";
import { Actions } from "./LifeExtras";
import { PLACES } from "../life/places";

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
const lingered = (n: number) => (n === 0 ? "Newly risen." : `Lingering ${n} ${n === 1 ? "year" : "years"}.`);
const stepsDone = (l: Life, r: Road) => r.steps.filter((s) => s.done(l)).length;

/** Where each road starts at the foot of the mountain, and how it bends on the way up. */
const FEET: Record<RoadId, { x: number; cx: number; cy: number }> = {
  blood: { x: 70, cx: 120, cy: 150 },
  spirit: { x: 195, cx: 200, cy: 210 },
  vessel: { x: 320, cx: 270, cy: 200 },
  hidden: { x: 445, cx: 430, cy: 220 },
  pact: { x: 570, cx: 520, cy: 150 },
};
const GATE = { x: 320, y: 92 };
const FOOT_Y = 300;

const at = (r: RoadId, t: number) => {
  const f = FEET[r];
  const u = 1 - t;
  return { x: u * u * f.x + 2 * u * t * f.cx + t * t * GATE.x, y: u * u * FOOT_Y + 2 * u * t * f.cy + t * t * GATE.y };
};

function Mountain(props: { life: Life; sel: RoadId; onSel: (r: RoadId) => void }) {
  const { life } = props;
  const undying = isUndying(life);
  return (
    <svg className={`life-mountain ${undying ? "lit" : ""}`} viewBox="0 0 640 340" role="group" aria-label="The roads to the Undying">
      <defs>
        <linearGradient id="u-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--surface-3)" />
          <stop offset="1" stopColor="var(--surface)" />
        </linearGradient>
        <linearGradient id="u-rock" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="color-mix(in srgb, var(--text) 22%, var(--surface-2))" />
          <stop offset="1" stopColor="var(--surface-2)" />
        </linearGradient>
        <radialGradient id="u-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="var(--shu)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--shu)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="640" height="340" fill="url(#u-sky)" rx="10" />
      {/* A far ridge, the mountain, and the mist across it. */}
      <path d="M0 250 L90 190 L150 215 L230 160 L300 190 L380 150 L470 200 L560 170 L640 220 L640 340 L0 340 Z" fill="var(--surface-2)" opacity="0.7" />
      <path d="M10 330 L170 170 L250 120 L320 70 L392 122 L470 168 L630 330 Z" fill="url(#u-rock)" />
      <path d="M268 112 L320 70 L372 112 L350 104 L334 116 L320 100 L304 114 L290 104 Z" fill="color-mix(in srgb, var(--text) 70%, transparent)" opacity="0.5" />
      <g className="life-mist" aria-hidden>
        <ellipse cx="170" cy="230" rx="140" ry="9" />
        <ellipse cx="470" cy="250" rx="150" ry="8" />
        <ellipse cx="320" cy="180" rx="120" ry="6" />
      </g>
      {undying && <circle cx={GATE.x} cy={GATE.y - 22} r="70" fill="url(#u-glow)" className="life-gate-glow" />}
      {/* The gate at the summit. */}
      <g className="life-gate" aria-hidden>
        <rect x={GATE.x - 26} y={GATE.y - 42} width="6" height="44" />
        <rect x={GATE.x + 20} y={GATE.y - 42} width="6" height="44" />
        <rect x={GATE.x - 32} y={GATE.y - 32} width="64" height="4" />
        <path d={`M${GATE.x - 40} ${GATE.y - 44} Q${GATE.x} ${GATE.y - 40} ${GATE.x + 40} ${GATE.y - 44} L${GATE.x + 36} ${GATE.y - 50} Q${GATE.x} ${GATE.y - 46} ${GATE.x - 36} ${GATE.y - 50} Z`} />
        <text x={GATE.x} y={GATE.y - 14} textAnchor="middle" lang="ja" className="life-gate-jp">
          永
        </text>
      </g>
      {ROADS.map((r) => {
        const f = FEET[r.id];
        const n = r.steps.length;
        const done = stepsDone(life, r);
        const end = onRoad(life, r.id);
        const sel = props.sel === r.id;
        return (
          <g
            key={r.id}
            className={`life-road ${sel ? "sel" : ""} ${end ? "end" : ""}`}
            role="button"
            tabIndex={0}
            aria-pressed={sel}
            aria-label={`${r.name}: ${done} of ${n} steps${end ? ", walked to the end" : ""}`}
            onClick={() => props.onSel(r.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                props.onSel(r.id);
              }
            }}
          >
            <path className="life-road-hit" d={`M${f.x} ${FOOT_Y} Q${f.cx} ${f.cy} ${GATE.x} ${GATE.y}`} />
            <path className="life-road-path" d={`M${f.x} ${FOOT_Y} Q${f.cx} ${f.cy} ${GATE.x} ${GATE.y}`} />
            {r.steps.map((s, i) => {
              const p = at(r.id, ((i + 1) / (n + 1)) * 0.92);
              const lit = s.done(life);
              return <ellipse key={i} className={`life-stone ${lit ? "lit" : ""}`} cx={p.x} cy={p.y} rx="10" ry="6" />;
            })}
            <circle className="life-road-foot" cx={f.x} cy={FOOT_Y + 12} r="15" />
            <text className="life-road-jp" x={f.x} y={FOOT_Y + 18} textAnchor="middle" lang="ja">
              {r.jp}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function RoadCard(props: { life: Life; road: Road; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, road } = props;
  const list = props.all.filter((a) => road.acts.some((p) => a.id.startsWith(p)) && !a.id.startsWith("cross:"));
  const end = onRoad(life, road.id);
  return (
    <section className={`card life-road-card ${end ? "end" : ""}`} aria-label={road.name}>
      <h3>
        <span className="life-road-card-jp" lang="ja" aria-hidden>
          {road.jp}
        </span>
        {road.name}
        {end && <span className="life-chip good">Walked to the end</span>}
      </h3>
      <p>{road.blurb}</p>
      <ol className="life-road-steps">
        {road.steps.map((s, i) => (
          <li key={i} className={s.done(life) ? "done" : ""}>
            {s.label}
          </li>
        ))}
      </ol>
      <p className="life-road-gift">
        <strong>At the end:</strong> {road.gift}
      </p>
      <p className="life-road-price">
        <strong>Price:</strong> {road.price}
      </p>
      {list.length > 0 ? <Actions list={list} onAct={props.onAct} fold={4} foldLabel="Not yet" /> : !end && <p className="faint">Nothing to do on this road yet.</p>}
    </section>
  );
}

/** The pact's cord: a red one for a demon, a white one for an angel, with a knot for each duel or errand. */
export function PactCord(props: { life: Life }) {
  const p = props.life.pact;
  if (!p) return null;
  const demon = p.kind === "pact";
  const terms = termsOf(props.life);
  const bonus = pactPower(props.life);
  const blade = pactBlade(props.life);
  const name = pactName(props.life);
  const xs = Array.from({ length: KNOTS }, (_, i) => 24 + i * 34);
  return (
    <section className={`card life-pact ${demon ? "red" : "white"}`} aria-label={demon ? "Pact" : "Contract"}>
      <h3>
        <span lang="ja" aria-hidden className="life-pact-jp">
          {demon ? "契" : "誓"}
        </span>
        {demon ? `Pact with the ${name}` : `Contract with the ${name}`}
        <span className="life-chip">{terms === "power" ? "Terms of power" : terms === "blade" ? "A blade" : "Terms of years"}</span>
      </h3>
      <svg viewBox="0 0 352 44" className="life-cord" role="img" aria-label={`${p.knots} of ${KNOTS} knots tied`}>
        <path d={`M4 22 ${xs.map((x, i) => `Q${x - 17} ${i % 2 ? 14 : 30} ${x} 22`).join(" ")} Q${xs[KNOTS - 1] + 17} 14 348 22`} className="life-cord-line" />
        {xs.map((x, i) =>
          i < p.knots ? (
            <g key={i} className="life-knot tied">
              <circle cx={x} cy={22} r="7" />
              <path d={`M${x - 4} ${22 - 4} L${x + 4} ${22 + 4} M${x + 4} ${22 - 4} L${x - 4} ${22 + 4}`} />
            </g>
          ) : (
            <circle key={i} className="life-knot" cx={x} cy={22} r="7" />
          ),
        )}
      </svg>
      <p className="sub">
        <strong>
          {p.knots} / {KNOTS} knots
        </strong>{" "}
        {blade ? ` · fights beside you: ${pct(blade.dealt)} harder hits, ${pct(blade.taken)} less taken` : ` · power +${pct(bonus)}${bonus >= PACT_CAP ? " (the most a pact gives)" : ""}`}
        {demon ? " · health 10% lower while it holds" : " · karma +1 a year"}
        {terms !== "years" ? (demon ? " · a tithe of money and health each year" : " · a tenth of your money to the poor each year") : ""}
        {crossing(props.life) === "pact" ? " · the Last Hour waits" : p.knots >= KNOTS ? (demon ? " · it holds your death" : " · sixty more years") : ""}
      </p>
    </section>
  );
}

function SealPanel(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life } = props;
  const s = life.seals ?? { art: 0, talismans: [], opened: [] };
  const marks = [20, PAGE_ART, 40, SELF_ART, HIDE_ART];
  const here = PRISONS.filter((p) => p.world === life.world);
  const list = props.all.filter((a) => a.id.startsWith("seal:"));
  return (
    <section className="card life-seals" aria-label="Seal arts">
      <h3>
        <span lang="ja" aria-hidden className="life-seal-jp">
          封
        </span>
        Seal arts
      </h3>
      <div className="life-seal-bar" role="meter" aria-label="Seal arts" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(s.art)}>
        <span style={{ width: `${Math.min(100, s.art)}%` }} />
        {marks.map((m) => (
          <i key={m} style={{ left: `${m}%` }} className={s.art >= m ? "on" : ""} title={m === 20 ? "Seal foes in fights" : m === PAGE_ART ? "Seal the beaten into your grimoire" : m === 40 ? "Talismans and prisons" : m === SELF_ART ? "Seal the beaten into yourself; move your soul" : "Hide your death"} />
        ))}
      </div>
      <p className="faint">
        {Math.floor(s.art)} / 100 · 20 seal a foe in a fight · {PAGE_ART} into your grimoire · 40 talismans and prisons · {SELF_ART} into yourself, move your soul · {HIDE_ART} hide your death
      </p>
      <SealTeacher life={life} />
      {s.talismans.length > 0 && (
        <ul className="life-ofuda" aria-label="Talismans">
          {s.talismans.map((id) => {
            const b = LADDER.find((x) => x.id === id);
            return (
              <li key={id} title={`The ${b?.name}: +3% harder hits, ward 2`}>
                <span lang="ja">{b?.jp}</span>
                <small>{b?.name}</small>
              </li>
            );
          })}
        </ul>
      )}
      {life.hidden && (
        <p className="life-hidden-note">
          Your death is hidden in {HIDE_IN.find((h) => h.id === life.hidden!.in)?.name}. Hiding place {life.hidden.safe}/100.
        </p>
      )}
      {here.length > 0 && (
        <p className="faint">
          The old prison here: {here.map((p) => `${p.name}${s.opened.includes(p.id) ? " (opened)" : ""}`).join(", ")}.
        </p>
      )}
      <Actions list={list} onAct={props.onAct} fold={3} foldLabel="Needs more mastery" />
    </section>
  );
}

function DaysCard(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const vowed = !!props.life.flags["vow:days"];
  const list = props.all.filter((a) => a.id === "road:days" || a.id === "road:days-break");
  return (
    <section className={`card life-days ${vowed ? "vowed" : ""}`} aria-label={DAYS.name}>
      <h3>
        <span lang="ja" aria-hidden className="life-days-jp">
          {DAYS.jp}
        </span>
        {DAYS.name}
        {vowed && <span className="life-chip good">Vowed at {props.life.flags["vow:days"]}</span>}
      </h3>
      <p>{DAYS.blurb}</p>
      <p className="faint">{DAYS.gift}</p>
      <Actions list={list} onAct={props.onAct} />
    </section>
  );
}

/** A Grudgebound's grade and dread, above the tab. */
export function SpiritPanel(props: { life: Life }) {
  const s = props.life.spirit;
  if (!s || s.ended) return null;
  const g = gradeOf(s.dread);
  return (
    <section className="card life-spirit" aria-label={SPIRIT_NAME}>
      <div className="life-hitodama" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <h3>
        <span lang="ja" aria-hidden className="life-spirit-jp">
          {g.jp}
        </span>
        {SPIRIT_NAME}: {g.name}
      </h3>
      <p>
        {g.blurb} {lingered(props.life.age - s.since)}
      </p>
      <div className="life-dread" role="meter" aria-label="Dread" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.dread}>
        <span style={{ width: `${s.dread}%` }} />
        {SPIRIT_GRADES.slice(1).map((x) => (
          <i key={x.at} style={{ left: `${x.at}%` }} title={x.name} />
        ))}
      </div>
      <p className="faint">
        Dread {s.dread} / 100 · {UNENDING_AT} is the Unending Grudge · karma sinks a point a year · exorcists come
      </p>
    </section>
  );
}

export function UndyingTab(props: { life: Life; onAct: (id: string) => void }) {
  const { life } = props;
  const all = actions(life).filter((a) => a.group === "undying" || a.id.startsWith("form:f3-"));
  const first = ROADS.find((r) => onRoad(life, r.id)) ?? [...ROADS].sort((a, b) => stepsDone(life, b) / b.steps.length - stepsDone(life, a) / a.steps.length)[0];
  const [sel, setSel] = useState<RoadId>(ghost(life) ? "spirit" : first.id);
  const road = ROADS.find((r) => r.id === sel)!;
  const roads = life.undying?.roads ?? [];
  return (
    <div className="life-undying">
      <SpiritPanel life={life} />
      <p className="sub">
        {ghost(life)
          ? "You have no body now. Haunt, feed and, once your dread is 30, take a body: all on the Spirit road below. Or let go, and face the judge after all."
          : roads.length
          ? `You are one of the Undying (${roads.map((r) => ROADS.find((x) => x.id === r)?.name.replace(/^The /, "")).join(", ")}). Old age has no hold on you; a blade still might.`
          : "Five roads go up to the gate: none of them is free. Pick one to see its steps and its price, or vow to live out your days."}
      </p>
      <LastHourCard life={life} all={all} onAct={props.onAct} />
      <WardenWatch life={life} />
      <Mountain life={life} sel={sel} onSel={setSel} />
      <div className="life-road-names" role="list">
        {ROADS.map((r) => (
          <button key={r.id} role="listitem" className={`btn small ${sel === r.id ? "primary" : ""}`} onClick={() => setSel(r.id)} aria-pressed={sel === r.id}>
            {r.name.replace(/^The /, "")} {stepsDone(life, r)}/{r.steps.length}
          </button>
        ))}
      </div>
      <RoadCard life={life} road={road} all={all} onAct={props.onAct} />
      <div className="life-undying-row">
        {!ghost(life) && <DaysCard life={life} all={all} onAct={props.onAct} />}
        <PactCord life={life} />
        {!ghost(life) && <SealPanel life={life} all={all} onAct={props.onAct} />}
        {!ghost(life) && <SealedPanel life={life} all={all} onAct={props.onAct} />}
        {!ghost(life) && <SoulPanel life={life} />}
      </div>
    </div>
  );
}

/** Since 0.34: a road walked to its end waits for the Last Hour, drawn as a bell at dusk. */
function LastHourCard(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const road = crossing(props.life);
  if (!road) return null;
  const r = ROADS.find((x) => x.id === road)!;
  const list = props.all.filter((a) => a.id === `cross:${road}`);
  return (
    <section className="card life-last-hour" aria-label={LAST_HOUR.name}>
      <span className="life-last-hour-jp" lang="ja" aria-hidden>
        {LAST_HOUR.jp}
      </span>
      <div>
        <h3>{r.name} is walked. {LAST_HOUR.name.charAt(0).toUpperCase() + LAST_HOUR.name.slice(1)} waits.</h3>
        <p className="sub">One road at a time: no road makes you undying until you stand up to Death at your own strength, up to 15% more. Once a year; it can kill you.</p>
        <Actions list={list} onAct={props.onAct} />
      </div>
    </section>
  );
}

/** Since 0.34: those you sealed, as pages of your grimoire and as seals in your own body. */
function SealedPanel(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life } = props;
  const pages = sealedOf(life, "page");
  const self = sealedOf(life, "self");
  if (!pages.length && !self.length && (life.seals?.art ?? 0) < PAGE_ART) return null;
  const row = (how: "page" | "self", list: typeof pages, cap: number) => (
    <div className={`life-sealed-${how}`}>
      <h4>
        <span lang="ja" aria-hidden>
          {HOW[how].jp}
        </span>
        {HOW[how].name}: {list.length} / {roomFor(life, how)} · +{pct(Math.min(cap, list.reduce((n, s) => n + shareOf(s), 0)))} of +{pct(cap)}
      </h4>
      {list.length === 0 ? (
        <p className="faint">{how === "page" ? (life.seals!.art < PAGE_ART ? `Seal arts ${PAGE_ART} and a grimoire.` : "No pages yet. Beat someone, then seal them in.") : life.seals!.art < SELF_ART ? `Seal arts ${SELF_ART}.` : "No one is sealed in you."}</p>
      ) : (
        <ul className="life-sealed-list">
          {list.map((s) => (
            <li key={s.id}>
              <b>{s.name}</b>
              <small>
                {s.kind === "person" ? "a person" : s.kind === "beast" ? "a beast" : s.kind === "god" ? "a god" : "a higher being"} · sealed at {s.at} · +{pct(shareOf(s))}
              </small>
              <Actions list={props.all.filter((a) => a.id === `sealed:free:${s.id}` || a.id === `pact:sealed:${s.id}`)} onAct={props.onAct} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <section className="card life-sealed" aria-label="Sealed">
      <h3>
        <span lang="ja" aria-hidden className="life-seal-jp">
          封印
        </span>
        Those you sealed
      </h3>
      {row("page", pages, PAGE_CAP)}
      {row("self", self, SELF_CAP)}
    </section>
  );
}

/** Who teaches the seal arts here, and how far each way of learning goes. */
function SealTeacher(props: { life: Life }) {
  const { life } = props;
  const m = SEAL_MASTERS[life.world];
  const where = PLACES[life.world].find((p) => p.id === m.place)?.name ?? m.place;
  const taught = !!life.flags["seal:taught"];
  return (
    <ol className="life-seal-ways" aria-label="Ways to learn the seal arts">
      <li className={taught ? "done" : ""}>
        <b>Master</b> {m.name}, in {where} · to {SEAL_CAP.master}
      </li>
      <li className={taught ? "done" : ""}>
        <b>Books</b> any library · to {SEAL_CAP.books}
      </li>
      <li className={taught ? "done" : "locked"}>
        <b>Practice</b> {taught ? "on your own" : "once taught"} · to {SEAL_CAP.practice}
      </li>
    </ol>
  );
}

/** The soul's affinity: a ring filled to its total, where it comes from, and the odds it gives. */
export function SoulPanel(props: { life: Life }) {
  const { life } = props;
  const a = affinity(life);
  const r = 34;
  const len = 2 * Math.PI * r;
  const rows: [string, number][] = [
    ["Learn to move a soul", odds(life, "learn")],
    ["Taken on by a master", odds(life, "accept")],
    ["Take a body", odds(life, "take", 0.09)],
    ["Hide your death", odds(life, "hide")],
    ["Bind a being", odds(life, "bind", 0.04)],
  ];
  return (
    <section className="card life-soul" aria-label="Soul affinity">
      <svg viewBox="0 0 84 84" className="life-soul-ring" role="meter" aria-label={`Soul affinity ${a.total} of 100, ${a.grade.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.total}>
        <circle cx="42" cy="42" r={r} className="track" />
        <circle cx="42" cy="42" r={r} className="fill" strokeDasharray={`${(len * a.total) / 100} ${len}`} transform="rotate(-90 42 42)" />
        <text x="42" y="40" textAnchor="middle" className="jp" lang="ja">
          {a.grade.jp}
        </text>
        <text x="42" y="58" textAnchor="middle" className="num">
          {a.total}
        </text>
      </svg>
      <div>
        <h3>
          Soul affinity · <span className="life-soul-grade">{a.grade.name}</span>
        </h3>
        <p className="faint">
          Born {a.born} · soul skills +{a.skills} · Spirit +{a.spirit} · past lives +{a.lives}
        </p>
      </div>
      <div className="life-soul-foot">
        <ul className="life-soul-odds">
          {rows.map(([k, p]) => (
            <li key={k}>
              <span>{k}</span>
              <i style={{ width: `${p * 100}%` }} />
              <b>{chance(p)}</b>
            </li>
          ))}
        </ul>
        <p className="faint">Nothing undying is sure. Each failed try makes the next a little likelier.</p>
      </div>
    </section>
  );
}

/** The wardens who keep this world's old rules, and how many would come. */
export function WardenWatch(props: { life: Life }) {
  const { life } = props;
  const heat = life.flags.taboo ?? 0;
  if (heat <= 0 || ghost(life)) return null;
  const w = WARDENS[life.world];
  const n = wardensFor(heat);
  const p = wardenOdds(heat);
  return (
    <aside className={`life-wardens ${p > 0 ? "hunted" : ""}`} aria-label="The wardens">
      <span lang="ja" aria-hidden className="life-wardens-jp">
        {w.jp}
      </span>
      <div className="life-wardens-row" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <i key={i} className={i <= n && p > 0 ? "on" : ""} />
        ))}
      </div>
      <p>
        <b>Taboo {heat}.</b>{" "}
        {p > 0
          ? `${w.name.replace(/^./, (x) => x.toUpperCase())} know what you've done: ${n === 1 ? "one of them" : `${["", "", "two", "three", "four"][n]} of them at once`}, a ${chance(p)} chance each year. Beat them to lower it.`
          : `${w.name.replace(/^./, (x) => x.toUpperCase())} have heard rumours. One more taboo and they come.`}
      </p>
    </aside>
  );
}

/** On the death screen: refuse the judge and linger, when the soul has a grudge. */
export function LingerChoice(props: { life: Life; onResult: (r: Result) => void }) {
  const { life } = props;
  if (life.after || life.flags.lingered) return null;
  const can = canLinger(life);
  return (
    <section className={`life-linger ${can === true ? "open" : ""}`} aria-label="Linger">
      <span lang="ja" aria-hidden className="life-linger-jp">
        怨
      </span>
      <div>
        <h3>Linger as a {SPIRIT_NAME}</h3>
        {can === true ? (
          <>
            <p className="faint">Refuse the judge, once, and stay as a vengeful spirit: no ageing, exorcists on your trail, karma sinking every year. Let go whenever you choose.</p>
            <button
              className="btn danger"
              onClick={() => {
                const r = linger(life);
                if (r) props.onResult(r);
              }}
            >
              Linger
            </button>
          </>
        ) : (
          <p className="faint">{can}.</p>
        )}
      </div>
    </section>
  );
}
