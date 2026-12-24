// Kakusei Life, 0.20: what reaches past one life. The world map and its roads,
// karma and the what-if branch, the judge and each world's afterlife, the
// Coiled Serpent's stall, skills passed to kin, the time loop, the gods of
// the old myths, and the road of a life's ages.
import { useState } from "react";
import type { Life, World, WorldId } from "../life/core";
import { actions, afterBoon, afterTrial, canPass, giftSlots, judge, loopBack, passDown, world, WORLDS, type Result } from "../life/engine";
import {
  AFTERLIVES,
  BOONS,
  buy,
  fmtKarma,
  MAP_H,
  MAP_NODES,
  MAP_W,
  owns,
  PERKS,
  pointsFor,
  priceOf,
  ROADS,
  roadsFrom,
  TRIAL_CHOICES,
  TRIAL_TEXT,
  TRIALS_IN_HELL,
  trialOdds,
  type Legacy,
  type MapNode,
} from "../life/legacy";
import { karmaWord } from "../life/karma";
import { branchText } from "../life/whatif";
import { GODS, PANTHEONS } from "../life/skills-divine";
import { BLESS_AT, favourOf, GRIMOIRE_AT } from "../life/divine";
import { abilityDef, STAGES, stageOf } from "../life/skills";
import { lifespan } from "../life/engine";
import { Actions } from "./LifeExtras";

const NODE_NAME: Record<string, string> = {
  plain: "The Plain World",
  crossroads: "The Crossroads",
  olympus: "Olympus",
  asgard: "Asgard",
  duat: "The Duat",
};
const nodeName = (id: string) => NODE_NAME[id] ?? world(id as WorldId).name;
const at = (id: string) => MAP_NODES.find((n) => n.id === id)!;

// ------------------------------------------------------------------ map

/** The worlds and the roads between them; open worlds are lit. */
export function WorldMap(props: {
  open: WorldId[];
  here?: WorldId;
  pick?: WorldId;
  onPick?: (w: WorldId) => void;
  firstLife?: boolean;
  /** Unmade worlds, and how many lives until each grows back. */
  unmade?: Partial<Record<WorldId, number>>;
}) {
  const { open, here, pick } = props;
  const gone = (id: string) => props.unmade?.[id as WorldId] ?? 0;
  const isOpen = (id: string) => !gone(id) && (props.firstLife || open.includes(id as WorldId));
  const [hover, setHover] = useState<string | null>(null);
  const shown = hover ?? pick ?? here ?? null;
  const roads = shown && WORLDS.some((w) => w.id === shown) ? roadsFrom(shown as WorldId) : [];
  return (
    <div className="life-map">
      <svg viewBox={`-6 -3 ${MAP_W + 12} ${MAP_H + 9}`} role="img" aria-label="World map">
        {MAP_NODES.filter((n) => n.kind === "world").map((n) => (
          <line key={`p-${n.id}`} className="life-map-spoke" x1={n.x} y1={n.y} x2={at("crossroads").x} y2={at("crossroads").y} />
        ))}
        {(["olympus", "asgard", "duat"] as const).map((r) => (
          <line key={`r-${r}`} className="life-map-spoke" x1={at("crossroads").x} y1={at("crossroads").y} x2={at(r).x} y2={at(r).y} />
        ))}
        <line className="life-map-spoke plain" x1={at("plain").x} y1={at("plain").y} x2={at("valleys").x} y2={at("valleys").y} />
        <line className="life-map-spoke plain" x1={at("plain").x} y1={at("plain").y} x2={at("shore").x} y2={at("shore").y} />
        {ROADS.map((r) => {
          const a = at(r.a);
          const b = at(r.b);
          const lit = isOpen(r.a) && isOpen(r.b);
          const near = shown === r.a || shown === r.b;
          return <line key={`${r.a}-${r.b}`} className={`life-map-road ${lit ? "lit" : ""} ${near ? "near" : ""}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        })}
        {MAP_NODES.map((n) => (
          <MapDot
            key={n.id}
            n={n}
            open={n.kind !== "world" || isOpen(n.id)}
            here={n.id === here}
            picked={n.id === pick}
            onHover={setHover}
            onPick={n.kind === "world" && props.onPick && isOpen(n.id) ? () => props.onPick!(n.id as WorldId) : undefined}
          />
        ))}
      </svg>
      {shown && (
        <div className="life-map-info" aria-live="polite">
          <strong>{nodeName(shown)}</strong>
          {WORLDS.some((w) => w.id === shown) ? (
            <>
              <span className="faint">
                {" "}
                · {world(shown as WorldId).energy.name} ·{" "}
                {gone(shown) ? `unmade: grows back in ${gone(shown)} ${gone(shown) === 1 ? "life" : "lives"}` : isOpen(shown) ? "open" : "locked"}
              </span>
              <ul className="life-map-roads">
                {roads.map((r) => (
                  <li key={r.to} className={isOpen(r.to) ? "done" : ""}>
                    To {world(r.to).name}: {r.deed}
                    {isOpen(r.to) ? " (open)" : ""}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <span className="faint"> · {MAP_BLURB[shown]}</span>
          )}
        </div>
      )}
    </div>
  );
}

const MAP_BLURB: Record<string, string> = {
  plain: "A world like ours, with no power in it. Souls from here come through a gate.",
  crossroads: "Between every world: echoes, travellers, and the way to the realms of the gods.",
  olympus: "The Greek gods' mountain. Reached from the Crossroads with 40 favour.",
  asgard: "The Norse gods' stronghold. Reached from the Crossroads with 40 favour.",
  duat: "The Egyptian land of the dead. Reached from the Crossroads with 40 favour.",
};

function MapDot(props: { n: MapNode; open: boolean; here: boolean; picked: boolean; onHover: (id: string | null) => void; onPick?: () => void }) {
  const { n } = props;
  const label = nodeName(n.id);
  const short = label.replace(/^The /, "");
  const r = n.kind === "world" ? 3.2 : n.kind === "hub" ? 3.8 : 2.6;
  return (
    <g
      className={`life-map-node kind-${n.kind} ${props.open ? "open" : "locked"} ${props.here ? "here" : ""} ${props.picked ? "picked" : ""}`}
      tabIndex={props.onPick ? 0 : -1}
      role={props.onPick ? "button" : undefined}
      aria-label={props.onPick ? `${label}${props.picked ? ", chosen" : ""}` : undefined}
      onMouseEnter={() => props.onHover(n.id)}
      onMouseLeave={() => props.onHover(null)}
      onFocus={() => props.onHover(n.id)}
      onBlur={() => props.onHover(null)}
      onClick={props.onPick}
      onKeyDown={(e) => {
        if (props.onPick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          props.onPick();
        }
      }}
    >
      <circle cx={n.x} cy={n.y} r={r} />
      {props.here && <circle className="life-map-ring" cx={n.x} cy={n.y} r={r + 1.6} />}
      <text x={n.x} y={n.y + r + 3.6} textAnchor="middle">
        {short.length > 16 ? short.split(" ").slice(-1)[0] : short}
      </text>
    </g>
  );
}

// ------------------------------------------------------------------ soul tab

/** The Soul tab: karma, the what-if branch, the map and the legacy. */
export function SoulTab(props: { life: Life; legacy: Legacy }) {
  const { life, legacy } = props;
  const k = life.karma ?? 0;
  const twist = branchText(life);
  return (
    <div className="life-soul">
      <div className="life-soul-row">
        <div className="life-karma">
          <h3>Karma</h3>
          <KarmaBar k={k} />
          <p className="faint">
            This life: {fmtKarma(k)} ({karmaWord(k)}). Your soul: {fmtKarma(legacy.karma)} ({karmaWord(legacy.karma)}). Deeds, choices and who you help move it; when
            you die, {AFTERLIVES[life.world].judge} weighs it.
          </p>
        </div>
        <div>
          <h3>This timeline</h3>
          {twist.length ? (
            <ul className="life-twists">
              {twist.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : (
            <p className="faint">The main timeline: {world(life.world).name}'s history as everyone knows it.</p>
          )}
          {(life.crossed ?? []).length > 0 && <p className="faint">Broke out of: {(life.crossed ?? []).map((w) => world(w).name).join(", ")}.</p>}
        </div>
      </div>
      <h3>The worlds</h3>
      <p className="faint">
        {legacy.open.length} of {WORLDS.length} worlds open to your soul. A deed done in a world opens the road to the next one.
      </p>
      <WorldMap open={legacy.open} here={life.world} unmade={legacy.unmade} />
      <LegacySummary legacy={legacy} />
    </div>
  );
}

export function KarmaBar(props: { k: number }) {
  const pct = (props.k + 100) / 2;
  return (
    <div className="life-karma-bar" role="meter" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={Math.round(props.k)} aria-label="Karma">
      <span className="life-karma-mark" style={{ left: `${pct}%` }} />
    </div>
  );
}

function LegacySummary(props: { legacy: Legacy }) {
  const g = props.legacy;
  return (
    <div className="life-legacy-sum">
      <span>
        <strong>{g.points}</strong> legacy points
      </span>
      <span>
        <strong>{g.lives}</strong> {g.lives === 1 ? "life" : "lives"} judged
      </span>
      <span>
        <strong>{g.loops}</strong> time-loop {g.loops === 1 ? "charge" : "charges"}
      </span>
      {g.verdicts.length > 0 && (
        <span className="faint">
          Last judgment: {g.verdicts[g.verdicts.length - 1].name}, {VERDICT_WORD[g.verdicts[g.verdicts.length - 1].verdict]}
        </span>
      )}
    </div>
  );
}

const VERDICT_WORD = { rise: "rose", fall: "fell", return: "was sent back" } as const;

// ------------------------------------------------------------------ the road of ages

/** A life's road: the last life, birth, now, the next stage of life and old age. */
export function LifeRoad(props: { life: Life; w: World }) {
  const { life, w } = props;
  const span = lifespan(life, w);
  const stage = stageOf(life);
  const at = [0, 13, 18, Math.round(span * 0.55), Math.round(span * 0.75)];
  const i = STAGES.indexOf(stage);
  const next = STAGES[i + 1];
  const stops = [
    { k: "past", top: life.past?.length ? "前" : "–", label: "Last life", sub: life.past?.length ? "remembered" : "none" },
    { k: "born", top: "0", label: "Born", sub: String(life.birthYear) },
    { k: "now", top: String(life.age), label: "Now", sub: stage.name },
    ...(next ? [{ k: "next", top: String(at[i + 1]), label: next.name, sub: Math.max(0, at[i + 1] - life.age) === 1 ? "in 1 year" : `in ${Math.max(0, at[i + 1] - life.age)} years` }] : []),
    { k: "end", top: String(span), label: "Old age", sub: "about" },
  ];
  return (
    <div className="life-road" aria-label="Your life's road">
      {stops.map((s, n) => (
        <div key={s.k} className={`life-road-stop stop-${s.k}`}>
          {n > 0 && <span className="life-road-line" aria-hidden />}
          <span className="life-road-dot">{s.top}</span>
          <span className="life-road-label">{s.label}</span>
          <span className="life-road-sub faint">{s.sub}</span>
        </div>
      ))}
      <p className="life-road-note faint">
        {stage.name}: {stage.blurb}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ gods

export function GodsTab(props: { life: Life; onAct: (id: string) => void }) {
  const { life } = props;
  const all = actions(life).filter((a) => a.group === "gods");
  const general = all.filter((a) => /^god:(own|binder|realm)/.test(a.id));
  return (
    <div className="life-gods">
      <p className="sub">
        The gods of the Greek, Norse and Egyptian myths, as the old stories tell them. Each one notices what you do: favour {BLESS_AT} brings their blessing (three gods'
        blessings at most), and at {GRIMOIRE_AT} you can face their avatar for a grimoire, which your soul keeps. Writing a grimoire of your own takes a darker road.
      </p>
      <Actions list={general} onAct={props.onAct} fold={0} foldLabel="Realms, the First Binder and your own grimoire" />
      {(Object.keys(PANTHEONS) as (keyof typeof PANTHEONS)[]).map((p) => (
        <section key={p} className="life-pantheon">
          <h3>
            {PANTHEONS[p].name} <span className="faint">· {PANTHEONS[p].realm}</span>
          </h3>
          <div className="life-god-list">
            {GODS.filter((g) => g.pantheon === p).map((g) => {
              const f = favourOf(life, g.id);
              const pray = all.find((a) => a.id === `god:pray:${g.id}`);
              const seek = all.find((a) => a.id === `god:seek:${g.id}`);
              const slay = all.find((a) => a.id === `god:slay:${g.id}`);
              const slain = !!life.flags[`slain:${g.id}`];
              return (
                <div key={g.id} className={`life-god ${slain ? "slain" : ""}`}>
                  <div className="life-god-head">
                    <strong>{g.name}</strong>
                    <span className="faint">{g.domain}</span>
                  </div>
                  <p className="faint life-god-myth">{g.myth}</p>
                  <div className="life-favour" role="meter" aria-label={`Favour with ${g.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f)}>
                    <span style={{ width: `${f}%` }} />
                    <i style={{ left: `${BLESS_AT}%` }} title="Blessing" />
                    <i style={{ left: `${GRIMOIRE_AT}%` }} title="Grimoire" />
                  </div>
                  <p className="faint">
                    {slain ? "Slain by you." : `Favour ${Math.floor(f)}.`} Likes: {g.likes.toLowerCase()}.
                  </p>
                  <p className="faint">Grimoire: {abilityDef(g.grimoire)?.name}</p>
                  <div className="life-god-acts">
                    {[pray, seek, slay].filter(Boolean).map((a) => (
                      <button
                        key={a!.id}
                        className="btn small"
                        disabled={a!.can !== true}
                        title={a!.can === true ? a!.blurb : String(a!.can)}
                        aria-label={a!.label}
                        onClick={() => props.onAct(a!.id)}
                      >
                        {a!.id.startsWith("god:pray") ? "Pray" : a!.id.startsWith("god:seek") ? "Seek grimoire" : "Slay"}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ after death

/** Judgment, trials or a boon, skills for kin, and the time loop. */
export function Afterlife(props: { life: Life; legacy: Legacy; onLife: (l: Life) => void; onLoop: (r: Result) => void }) {
  const { life, legacy } = props;
  const a = life.after;
  const names = AFTERLIVES[life.world];
  const anchors = life.anchors ?? [];
  if (!a)
    return (
      <div className="life-after">
        <h3>Before the judge</h3>
        <p className="faint">
          {names.judge.charAt(0).toUpperCase() + names.judge.slice(1)} is waiting to weigh your life. Karma {fmtKarma(life.karma ?? 0)} ({karmaWord(life.karma ?? 0)}).
        </p>
        <button className="btn primary" onClick={() => props.onLife(judge(life, legacy.karma))}>
          Face the judge
        </button>
        <LoopBack life={life} legacy={legacy} onLoop={props.onLoop} anchors={anchors} />
      </div>
    );
  return (
    <div className="life-after">
      <h3>
        {a.verdict === "rise" ? names.rise : a.verdict === "fall" ? names.fall : names.back}
        {a.depth > 1 ? ` · level ${a.depth}` : ""}
      </h3>
      {a.notes.map((n, i) => (
        <p key={i} className={`life-line ${i === 0 ? "" : a.verdict === "fall" ? "tone-bad" : "tone-good"}`}>
          {n}
        </p>
      ))}
      {a.verdict === "fall" && !a.done && (
        <div className="life-trial">
          <p>
            <strong>
              Trial {a.step + 1} of {TRIALS_IN_HELL}.
            </strong>{" "}
            {TRIAL_TEXT[a.step]}
          </p>
          <div className="life-choices">
            {TRIAL_CHOICES.map((c) => (
              <button key={c.id} className="btn" onClick={() => props.onLife(afterTrial(life, c.id))} title={c.blurb}>
                {c.name} ({Math.round(trialOdds(life, c.id, a.depth) * 100)}%)
              </button>
            ))}
          </div>
        </div>
      )}
      {a.verdict === "rise" && !a.done && (
        <div className="life-boons">
          <p>Choose one boon to take with you.</p>
          <div className="life-actions">
            {BOONS.map((b) => (
              <button key={b.id} className="life-action" onClick={() => props.onLife(afterBoon(life, b.id))}>
                <span className="life-action-label">{b.name}</span>
                <span className="life-action-blurb">{b.blurb}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {a.done && <p className="faint">This life is worth {pointsFor(life)} legacy points.</p>}
    </div>
  );
}

function LoopBack(props: { life: Life; legacy: Legacy; anchors: NonNullable<Life["anchors"]>; onLoop: (r: Result) => void }) {
  const { life, legacy, anchors } = props;
  if (!anchors.length) return null;
  return (
    <div className="life-loop">
      <h3>The Coiled Serpent</h3>
      <p className="faint">
        {legacy.loops > 0
          ? `Spend a time-loop charge (${legacy.loops} left) to wake at an earlier age of this life, remembering what you learned. This life won't be judged.`
          : "Buy a Coil of Time at the stall to go back to an earlier age of a life, memories and all."}
      </p>
      <div className="life-person-actions">
        {anchors.map((x) => (
          <button
            key={x.age}
            className="btn small"
            disabled={legacy.loops < 1}
            onClick={() => {
              const r = loopBack(life, x.age);
              if (r) props.onLoop(r);
            }}
          >
            Back to age {x.age}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Choosing which skills each child inherits. */
export function PassDown(props: { life: Life; onLife: (l: Life) => void }) {
  const { life } = props;
  const kids = life.people.filter((p) => p.role === "child" && p.alive);
  const mine = life.abilities.filter((o) => {
    const d = abilityDef(o.id);
    return d && d.kind !== "race" && d.kind !== "blessing" && o.id !== "calamity-core";
  });
  if (!kids.length || !mine.length) return null;
  return (
    <div className="life-pass">
      <h3>Pass skills down</h3>
      <p className="faint">
        Each child can take {giftSlots(life)} of your skills, at half your level, if you carry on as them. Buy a Kin Thread at the stall for more.
      </p>
      {kids.map((k) => (
        <div key={k.id} className="life-pass-kid">
          <strong>
            {k.name}, {k.age}
          </strong>
          <div className="life-person-actions">
            {mine.map((o) => {
              const on = (k.gifts ?? []).includes(o.id);
              const can = canPass(life, k.id, o.id);
              return (
                <button
                  key={o.id}
                  className={`btn small ${on ? "primary" : ""}`}
                  aria-pressed={on}
                  disabled={!on && can !== true}
                  title={can === true ? "" : can}
                  onClick={() => props.onLife(passDown(life, k.id, o.id))}
                >
                  {abilityDef(o.id)?.name} {o.lv}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ the stall

export function Shop(props: { legacy: Legacy; life: Life | null; onLegacy: (g: Legacy, msg: string) => void }) {
  const { legacy } = props;
  const [err, setErr] = useState("");
  return (
    <div className="life-shop">
      <h3>The Coiled Serpent's stall</h3>
      <p className="faint">
        A serpent eating its own tail keeps a stall between lives. You have <strong>{legacy.points}</strong> legacy points.
      </p>
      {err && <p className="notice warning">{err}</p>}
      <div className="life-actions">
        {PERKS.map((p) => {
          const price = priceOf(legacy, p.id);
          const n = owns(legacy, p.id);
          const ok = typeof price === "number" && legacy.points >= price;
          return (
            <button
              key={p.id}
              className="life-action"
              disabled={!ok}
              onClick={() => {
                const r = buy(legacy, p.id, props.life);
                if (typeof r === "string") setErr(r);
                else {
                  setErr("");
                  props.onLegacy(r, `Bought ${p.name}.`);
                }
              }}
            >
              <span className="life-action-label">
                {p.name}
                {p.max > 1 && p.max < 99 ? ` (${n}/${p.max})` : p.id === "loop" ? ` (${legacy.loops}/3)` : ""}
              </span>
              <span className="life-action-blurb">{p.blurb}</span>
              <span className="life-action-cost">{typeof price === "number" ? `${price} pts` : price}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
