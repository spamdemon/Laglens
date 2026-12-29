// Kakusei Life 0.24 panels: the Age dock that stays on screen, the Gods tab
// as four views (the gods, the ascent drawn as a pagoda of floors, the
// spellbook, the realms), the jobs panel on the Path tab, and the intruder's
// banner at the Crossroads.
import { POINT_CAP } from "../life/mult";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Life } from "../life/core";
import { actions, apFor, spFor, world, yearOf, type ActionView } from "../life/engine";
import { GODS, PANTHEONS } from "../life/skills-divine";
import { BLESS_AT, favourOf, GRIMOIRE_AT } from "../life/divine";
import { abilityDef, activeGrimoires } from "../life/skills";
import { ascentTier, beaten, BEINGS, GOD_POWER, godOpens, invited, LADDER, peopleOf, REALMS, type Being } from "../life/ascent";
import { spellDef, spellsKnown, spellText, type Spell } from "../life/spells";
import { ACCEPT_AT, isIntruder, WILLS } from "../life/intrude";
import { JOB_RANKS, jobDef, jobRank, jobTitle, jobsIn, jobXp, wage } from "../life/jobs";
import { folkJob, folkOf } from "../life/folk";
import { rankOf } from "../life/universe";
import { Actions } from "./LifeExtras";
import { CursesView } from "./LifeV29";
import { ReckonView } from "./LifeV33";
import { WorldRealmsView } from "./LifeV37";

const FOCUS: { id: Life["focus"]; label: string }[] = [
  { id: "balance", label: "A bit of everything" },
  { id: "body", label: "Body" },
  { id: "energy", label: "Power and control" },
  { id: "mind", label: "Mind and study" },
];

function Dots(props: { label: string; short: string; jp: string; left: number; max: number; hint: string }) {
  return (
    <div className="life-time" aria-label={`${props.label}: ${props.left} of ${props.max} left this year`} title={`${props.label}: ${props.hint}. Never more than ${POINT_CAP} a year, whatever adds to them.`}>
      <span>
        <span lang="ja" aria-hidden className="life-dock-jp">
          {props.jp}
        </span>
        {props.short}
      </span>
      <span className="life-dots" aria-hidden>
        {Array.from({ length: Math.max(props.max, props.left) }, (_, i) => (
          <i key={i} className={i < props.left ? "on" : ""} />
        ))}
        <b className="life-points-n">
          {props.left} / {props.max}
        </b>
      </span>
    </div>
  );
}

/** Age, points and the focus for skipping, pinned to the top of the page so it's always in reach. */
export function AgeDock(props: {
  life: Life;
  details: boolean;
  onDetails: (on: boolean) => void;
  onAge: () => void;
  onSkip: () => void;
  onFocus: (f: Life["focus"]) => void;
  /** Since 0.40: a second row (pins, Again, Find) that stays in reach with the dock. */
  children?: ReactNode;
}) {
  const { life } = props;
  const ref = useRef<HTMLDivElement>(null);
  // The sheet beside the story sits just under the dock, however tall the dock is (pins make it taller).
  useEffect(() => {
    const el = ref.current;
    const page = el?.closest<HTMLElement>(".life-page");
    if (!el || !page || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => page.style.setProperty("--life-dock-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => {
      ro.disconnect();
      page.style.removeProperty("--life-dock-h");
    };
  }, [life.alive]);
  if (!life.alive) return null;
  const waiting = !!life.pending;
  return (
    <div className="life-dock" role="region" aria-label="Age and points" ref={ref}>
      <button className="btn primary life-age-seal" onClick={props.onAge} disabled={waiting}>
        <span lang="ja" aria-hidden>
          歳
        </span>
        Age +1 year
      </button>
      <button className="btn" onClick={props.onSkip} disabled={waiting} title="Live five years, training your focus each year. Stops for questions.">
        +5 years
      </button>
      <span className="life-dock-age" title={`Age ${life.age}, year ${yearOf(life)}`}>
        <b>{life.age}</b>
        <span className="faint">y {yearOf(life)}</span>
      </span>
      <Dots label="Action points" short="Actions" jp="行" left={life.ap} max={apFor(life)} hint="training, fights, powers, skills and travel" />
      <Dots label="Social points" short="Social" jp="交" left={life.sp ?? 0} max={spFor(life)} hint="time with people, dating and deeds for others" />
      <label className="life-focus" title="When you skip years, each year trains this">
        <span className="sr-only">When skipping, train</span>
        <span aria-hidden>Skips train</span>
        <select value={life.focus} onChange={(e) => props.onFocus(e.target.value as Life["focus"])}>
          {FOCUS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <label className="life-dock-details" title="Show what every action does under its name">
        <input type="checkbox" checked={props.details} onChange={(e) => props.onDetails(e.target.checked)} /> Details
      </label>
      {waiting && (
        <span className="life-dock-wait" role="status">
          Answer the question first
        </span>
      )}
      {props.children}
    </div>
  );
}

// ------------------------------------------------------------------ gods

type GodView = "gods" | "ascent" | "spells" | "curses" | "realms" | "below" | "reckoning";
const VIEWS: { id: GodView; label: string; jp: string }[] = [
  { id: "gods", label: "The gods", jp: "神" },
  { id: "ascent", label: "Ascent", jp: "塔" },
  { id: "spells", label: "Spellbook", jp: "呪" },
  { id: "curses", label: "Curses", jp: "祟" },
  { id: "realms", label: "Realms", jp: "界" },
  { id: "below", label: "Below & above", jp: "冥" },
  { id: "reckoning", label: "Reckoning", jp: "報" },
];

export function GodsTab(props: { life: Life; onAct: (id: string) => void }) {
  const [view, setView] = useState<GodView>("gods");
  const all = actions(props.life).filter((a) => a.group === "gods");
  return (
    <div className="life-gods">
      <div className="tabs life-subtabs" role="tablist" aria-label="Gods">
        {VIEWS.map((v) => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={`tab ${view === v.id ? "active" : ""}`} onClick={() => setView(v.id)}>
            <span className="life-tab-jp" lang="ja" aria-hidden>
              {v.jp}
            </span>
            {v.label}
          </button>
        ))}
      </div>
      {view === "gods" && <GodsView life={props.life} all={all} onAct={props.onAct} />}
      {view === "ascent" && <AscentView life={props.life} all={all} onAct={props.onAct} />}
      {view === "spells" && <Spellbook life={props.life} />}
      {view === "curses" && <CursesView life={props.life} all={all} onAct={props.onAct} />}
      {view === "realms" && <RealmsView life={props.life} all={all} onAct={props.onAct} />}
      {view === "below" && <WorldRealmsView life={props.life} all={all} onAct={props.onAct} />}
      {view === "reckoning" && <ReckonView life={props.life} onAct={props.onAct} />}
    </div>
  );
}

function Act(props: { a?: ActionView; short: string; onAct: (id: string) => void; tone?: string }) {
  const a = props.a;
  if (!a) return null;
  return (
    <button
      className={`btn small ${props.tone ?? ""}`}
      disabled={a.can !== true}
      title={a.can === true ? a.blurb : String(a.can)}
      aria-label={a.label}
      onClick={() => props.onAct(a.id)}
    >
      {props.short}
    </button>
  );
}

function GodsView(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, all } = props;
  const speaking = activeGrimoires(life);
  return (
    <>
      <p className="sub">
        The gods of the Greek, Norse and Egyptian myths. Favour {BLESS_AT} brings a blessing; at {GRIMOIRE_AT} you can face a god's avatar for its grimoire. By the
        usual rule only one grimoire speaks for you a life. A god you beat, or make yield, gives its grimoire on top: those are the last fights there are (see Ascent).
      </p>
      <div className="life-pantheons">
        {(Object.keys(PANTHEONS) as (keyof typeof PANTHEONS)[]).map((p) => (
          <section key={p} className="life-pantheon">
            <h3>
              {PANTHEONS[p].name} <span className="faint">· {PANTHEONS[p].realm}</span>
            </h3>
            <div className="life-god-list">
              {GODS.filter((g) => g.pantheon === p).map((g) => {
                const f = favourOf(life, g.id);
                const slain = !!life.flags[`slain:${g.id}`];
                const yielded = !!life.flags[`yielded:${g.id}`];
                const owned = life.abilities.some((a) => a.id === g.grimoire);
                return (
                  <div key={g.id} className={`life-god ${slain ? "slain" : ""} ${yielded ? "yielded" : ""}`} title={g.myth}>
                    <div className="life-god-head">
                      <strong>{g.name}</strong>
                      <span className="faint">{g.domain}</span>
                      {slain && <span className="life-chip bad">Slain</span>}
                      {yielded && <span className="life-chip good">Yielded</span>}
                      {owned && <span className={`life-chip ${speaking.includes(g.grimoire) ? "good" : ""}`}>{speaking.includes(g.grimoire) ? "Grimoire speaks" : "Grimoire quiet"}</span>}
                    </div>
                    <div className="life-favour" role="meter" aria-label={`Favour with ${g.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(f)}>
                      <span style={{ width: `${f}%` }} />
                      <i style={{ left: `${BLESS_AT}%` }} title="Blessing" />
                      <i style={{ left: `${GRIMOIRE_AT}%` }} title="Grimoire" />
                    </div>
                    <p className="faint life-god-line">
                      {slain ? "Slain by you." : `Favour ${Math.floor(f)}.`} Likes {g.likes.toLowerCase()}. Grimoire: {abilityDef(g.grimoire)?.name}
                    </p>
                    <div className="life-god-acts">
                      <Act a={all.find((a) => a.id === `god:pray:${g.id}`)} short="Pray" onAct={props.onAct} />
                      <Act a={all.find((a) => a.id === `god:seek:${g.id}`)} short="Seek grimoire" onAct={props.onAct} />
                      {!slain && !yielded && godOpens(life, g.id) === true && (
                        <>
                          <Act a={all.find((a) => a.id === `god:yield:${g.id}`)} short="Make yield" onAct={props.onAct} />
                          <Act a={all.find((a) => a.id === `god:slay:${g.id}`)} short="Slay" tone="danger" onAct={props.onAct} />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

/** One being on a floor of the pagoda: beaten, open, or not yet. */
function BeingChip(props: { life: Life; b: Being; a?: ActionView; onAct: (id: string) => void; mini?: boolean }) {
  const { life, b, a } = props;
  const done = beaten(life, b.id);
  const ok = a?.can === true;
  const why = a && a.can !== true ? String(a.can) : "";
  return (
    <button
      className={`life-being kind-${b.kind} ${done ? "done" : ok ? "open" : "shut"} ${props.mini ? "mini" : ""}`}
      disabled={done || !ok}
      onClick={() => a && props.onAct(a.id)}
      title={`${b.name} (${rankOf(b.power).name}). ${done ? `Beaten. ${b.blurb}` : ok ? a!.blurb : `${why}. ${b.blurb}`}`}
      aria-label={a?.label ?? b.name}
    >
      <span className="life-being-jp" lang="ja" aria-hidden>
        {done ? "✓" : b.jp}
      </span>
      {!props.mini && <span className="life-being-name">{b.name}</span>}
      {!props.mini && <span className="life-being-rank">{rankOf(b.power).name}</span>}
    </button>
  );
}

function AscentView(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, all } = props;
  const find = (id: string) => all.find((a) => a.id === id);
  const tier = ascentTier(life);
  const floors: { n: number; name: string; jp: string; beings: Being[] }[] = [
    { n: 1, name: "First floor: imps and heralds", jp: "壱", beings: LADDER.filter((b) => b.tier === 1) },
    { n: 2, name: "Second floor: fiends and wardens", jp: "弐", beings: LADDER.filter((b) => b.tier === 2) },
    { n: 3, name: "Third floor: marquises and arbiters", jp: "参", beings: LADDER.filter((b) => b.tier === 3) },
    { n: 4, name: "Fourth floor: sovereigns and seraphs", jp: "肆", beings: LADDER.filter((b) => b.tier === 4) },
    { n: 5, name: "Fifth floor: the old giants", jp: "伍", beings: LADDER.filter((b) => b.tier === 5) },
  ];
  return (
    <div className="life-ascent">
      <p className="sub">
        Before the gods, the higher beings. Beat a demon or an angel of each floor to climb (demons out of the hells, angels out of the heavens); each one you beat
        teaches you its spell. Then the old giant each pantheon fought, then each god's own people, then the god: the last fight there is. Go in invited (a god's
        favour, your karma, or leave asked in Realms) or each realm's law weighs on you.
      </p>
      <ol className="life-pagoda" aria-label="The ascent">
        <li className={`life-floor top ${tier >= 6 ? "reached" : ""}`}>
          <span className="life-floor-jp" lang="ja" aria-hidden>
            神
          </span>
          <div className="life-floor-body">
            <h4>The gods themselves · rank {rankOf(GOD_POWER).name} and up</h4>
            <p className="faint">Beat both of a god's people (the two marks by its name; hover for who they are), then challenge the god: to the death, or until it yields.</p>
            <div className="life-hosts">
              {(Object.keys(PANTHEONS) as (keyof typeof PANTHEONS)[]).map((p) => (
                <ul key={p} className="life-host-col" aria-label={PANTHEONS[p].name}>
                  {GODS.filter((g) => g.pantheon === p).map((g) => {
                    const open = godOpens(life, g.id) === true;
                    const won = life.flags[`slain:${g.id}`] ? "slain" : life.flags[`yielded:${g.id}`] ? "yielded" : "";
                    return (
                      <li key={g.id} className={`life-host ${won} ${open ? "open" : ""}`}>
                        <strong>{g.name}</strong>
                        <span className="life-host-people">
                          {peopleOf(g.id).map((b) => (
                            <BeingChip key={b.id} life={life} b={b} a={find(`ascent:${b.id}`)} onAct={props.onAct} mini />
                          ))}
                        </span>
                        {won ? (
                          <span className={`life-chip ${won === "slain" ? "bad" : "good"}`}>{won === "slain" ? "Slain" : "Yielded"}</span>
                        ) : open ? (
                          <span className="life-host-acts">
                            <Act a={find(`god:yield:${g.id}`)} short="Yield" onAct={props.onAct} />
                            <Act a={find(`god:slay:${g.id}`)} short="Slay" tone="danger" onAct={props.onAct} />
                          </span>
                        ) : (
                          <span className="life-host-lock" title="Beat both of its people first" aria-hidden>
                            錠
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}
            </div>
          </div>
        </li>
        {[...floors].reverse().map((f) => (
          <li key={f.n} className={`life-floor ${tier >= f.n ? "reached" : ""}`}>
            <span className="life-floor-jp" lang="ja" aria-hidden>
              {f.jp}
            </span>
            <div className="life-floor-body">
              <h4>{f.name}</h4>
              <div className="life-floor-beings">
                {f.beings.map((b) => (
                  <BeingChip key={b.id} life={life} b={b} a={find(`ascent:${b.id}`)} onAct={props.onAct} />
                ))}
              </div>
            </div>
          </li>
        ))}
      </ol>
      <p className="faint">
        Beaten so far: {BEINGS.filter((b) => beaten(life, b.id)).length} of {BEINGS.length} beings, {GODS.filter((g) => life.flags[`slain:${g.id}`] || life.flags[`yielded:${g.id}`]).length} of{" "}
        {GODS.length} gods.
      </p>
    </div>
  );
}

const KIND_JP: Record<Spell["kind"], string> = { strike: "撃", drain: "吸", bind: "縛", hex: "呪", veil: "隠", ward: "守", mend: "癒", rouse: "昂" };

function Spellbook(props: { life: Life }) {
  const { life } = props;
  const book = spellsKnown(life);
  const speaking = activeGrimoires(life);
  const quiet = life.abilities.filter((a) => abilityDef(a.id)?.kind === "grimoire" && !speaking.includes(a.id));
  const groups = new Map<string, Spell[]>();
  for (const s of book) groups.set(s.of, [...(groups.get(s.of) ?? []), s]);
  return (
    <div className="life-spellbook">
      <p className="sub">
        Spells are cast in a fight in place of a blow: they cost breath and wait a few rounds between casts. A grimoire that speaks for you brings its god's three
        spells; demons, angels and giants you beat teach you theirs. In a realm you came to uninvited, spells it doesn't know fall silent.
      </p>
      {quiet.length > 0 && (
        <p className="notice warning">
          Quiet by the usual rule (one grimoire a life): {quiet.map((a) => abilityDef(a.id)?.name).join(", ")}. Beat its god, or make it yield, and it speaks too.
        </p>
      )}
      {book.length === 0 ? (
        <p className="faint">No spells yet. Earn a god's grimoire, or beat a higher being in the Ascent.</p>
      ) : (
        [...groups.entries()].map(([of, list]) => (
          <section key={of} className="life-spell-group">
            <h4>{GODS.find((g) => g.id === of)?.name ?? BEINGS.find((b) => b.id === of)?.name ?? of}</h4>
            <div className="life-spells">
              {list.map((s) => (
                <div key={s.id} className={`life-spell kind-${s.kind}`}>
                  <span className="life-spell-jp" lang="ja" aria-hidden>
                    {KIND_JP[s.kind]}
                  </span>
                  <div>
                    <strong>{s.name}</strong> <span className="faint">· {s.kind}</span>
                    <p className="faint">{spellText(s)}</p>
                    <p className="life-spell-blurb">{s.blurb}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
      <p className="faint">Learned from beings: {(life.spells ?? []).map((id) => spellDef(id)?.name).join(", ") || "none yet"}.</p>
    </div>
  );
}

function RealmsView(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, all } = props;
  const general = all.filter((a) => /^god:(own|binder|realm)/.test(a.id));
  return (
    <div className="life-realms">
      <p className="sub">
        Every realm has a law of its own. Invited, you fight there as you are. Uninvited, its law weighs on you: 20% less power, and spells from elsewhere fall silent.
        Earn an invitation, or ask leave (once a year; a better chance the more they like you).
      </p>
      <div className="life-realm-list">
        {REALMS.map((r) => {
          const ok = invited(life, r.id);
          const how = r.invite(life);
          return (
            <div key={r.id} className={`life-realm ${ok ? "invited" : ""}`} title={r.blurb}>
              <span className="life-realm-jp" lang="ja" aria-hidden>
                {r.jp}
              </span>
              <div>
                <strong>{r.name}</strong> <span className={`life-chip ${ok ? "good" : ""}`}>{ok ? "Invited" : "Uninvited"}</span>
                {!ok && how !== true && <p className="faint">Invited by: {how}.</p>}
              </div>
              {!ok && <Act a={all.find((a) => a.id === `realm:ask:${r.id}`)} short="Ask leave" onAct={props.onAct} />}
            </div>
          );
        })}
      </div>
      {general.length > 0 && (
        <>
          <h3>Visits, the First Binder and your own grimoire</h3>
          <Actions list={general} onAct={props.onAct} />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ jobs

export function JobsPanel(props: { life: Life; onAct: (id: string) => void }) {
  const { life } = props;
  const all = actions(life).filter((a) => a.id.startsWith("job:"));
  const cur = jobDef(life.job);
  const work = all.find((a) => a.id === "job:work");
  const quit = all.find((a) => a.id === "job:quit");
  const folk = folkOf(life);
  return (
    <section className="life-jobs" aria-label="Jobs">
      <h3>
        <span lang="ja" aria-hidden>
          職
        </span>{" "}
        Work
      </h3>
      {cur ? (
        <div className="life-job-now">
          <div className="life-job-head">
            <span className="life-job-jp" lang="ja" aria-hidden>
              {cur.jp}
            </span>
            <div>
              <strong>{jobTitle(life, cur.id)}</strong>
              <p className="faint">
                {wage(life, cur)} {world(life.world).currency} a year · {cur.perk}
              </p>
            </div>
          </div>
          <ol className="life-job-ranks" aria-label={`${cur.name} ranks`}>
            {JOB_RANKS.map((r, i) => (
              <li key={r.name} className={i === jobRank(jobXp(life, cur.id)) ? "on" : i < jobRank(jobXp(life, cur.id)) ? "done" : ""}>
                {r.name}
              </li>
            ))}
          </ol>
          <div className="life-job-xp" role="meter" aria-label={`${cur.name} skill`} aria-valuemin={0} aria-valuemax={JOB_RANKS.at(-1)!.at} aria-valuenow={Math.floor(jobXp(life, cur.id))}>
            <span style={{ width: `${Math.min(100, (jobXp(life, cur.id) / JOB_RANKS.at(-1)!.at) * 100)}%` }} />
          </div>
          {cur.id === "miner" || cur.id === "smith" || (life.flags.ore ?? 0) > 0 ? (
            <p className="faint">
              Ore {life.flags.ore ?? 0} · star-iron {life.flags.starIron ?? 0}
            </p>
          ) : null}
          <div className="life-god-acts">
            {work && (
              <button className="btn primary small" disabled={work.can !== true} title={work.can === true ? work.blurb : String(work.can)} onClick={() => props.onAct(work.id)}>
                {cur.work}
              </button>
            )}
            {quit && (
              <button className="btn small" onClick={() => props.onAct(quit.id)}>
                Quit
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="faint">No trade yet. Pick one from age 14: it pays a wage every year and more for each shift you put in.</p>
      )}
      <div className="life-job-list">
        {jobsIn(life.world).filter((j) => j.id !== life.job).map((j) => {
          const a = all.find((x) => x.id === `job:take:${j.id}`);
          const knack = folkJob(life, j.id);
          return (
            <button
              key={j.id}
              className="life-job"
              disabled={a?.can !== true}
              title={a ? (a.can === true ? a.blurb : String(a.can)) : j.blurb}
              aria-label={a?.label ?? j.name}
              onClick={() => a && props.onAct(a.id)}
            >
              <span className="life-job-jp" lang="ja" aria-hidden>
                {j.jp}
              </span>
              <span>{j.name}</span>
              {knack > 1 && <span className="life-chip good">+{Math.round((knack - 1) * 100)}%</span>}
              {jobXp(life, j.id) > 0 && <span className="faint">{JOB_RANKS[jobRank(jobXp(life, j.id))].name}</span>}
            </button>
          );
        })}
      </div>
      {folk.length > 0 && (
        <p className="faint">
          {folk.map((f) => `${f.name}: ${f.knack}`).join(" ")}
        </p>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ intrusion

/** The world's will, while you're an intruder in it. */
export function IntruderBanner(props: { life: Life; onAct?: (id: string) => void }) {
  const { life } = props;
  if (!isIntruder(life)) return null;
  const i = life.intruder!;
  const will = WILLS[life.world];
  const serve = props.onAct ? actions(life).find((a) => a.id === "wall:serve") : undefined;
  return (
    <div className="life-intruder" role="status">
      <span className="life-intruder-jp" lang="ja" aria-hidden>
        {will.jp}
      </span>
      <div>
        <strong>Intruder · {will.name}</strong>
        <p className="faint">
          You came in uninvited: a quarter of your power is held back{i.sealed.length ? `, and ${i.sealed.map((id) => abilityDef(id)?.name).join(", ")} is sealed` : ""}. It accepts
          you at {ACCEPT_AT}: a year at a time, faster if you're good, faster still if you serve it.
        </p>
        <div className="life-accept" role="meter" aria-label="Acceptance" aria-valuemin={0} aria-valuemax={ACCEPT_AT} aria-valuenow={i.accept}>
          <span style={{ width: `${(i.accept / ACCEPT_AT) * 100}%` }} />
        </div>
      </div>
      {serve && (
        <button className="btn small" disabled={serve.can !== true} title={serve.can === true ? serve.blurb : String(serve.can)} onClick={() => props.onAct!(serve.id)}>
          {serve.label}
        </button>
      )}
    </div>
  );
}
