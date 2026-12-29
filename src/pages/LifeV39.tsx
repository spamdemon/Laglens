// Kakusei Life 0.39 UI.
// - The Train tab's schools hall (流): your world's twelve schools, the ones you're in with their step and level, the
//   three taking students in your town this year, and Join, Train and Trial right on each school.
// - The Skills tab's Skill Book (技録): every ability in the game, searchable and filtered by world, kind, rarity, where
//   it comes from and whether you or your soul have held it, with how to earn each one. Forty at a time.
import { useMemo, useState } from "react";
import { RARITY_NAME, RARITIES, type Life, type WorldId } from "../life/core";
import { WORLDS, type ActionView } from "../life/engine";
import { fuseLevel, KIND_NAME, type AbilityDef, type Source } from "../life/skills";
import { CATCH_NAME, STEP_NAMES, WAY_NAME, WAY_SEAL } from "../life/schools-kit";
import { schoolsIn, SECRETS, secretFor, secretId, STEPS, stepId } from "../life/schools";
import { activeSchools, heldStep, joined, offers, schoolRoom } from "../life/schools-play";
import { placeOf } from "../life/places";
import { BOOK_ALL, BOOK_PAGE, bookEntries, howToGet, leadsTo, SOURCE_SHORT, type BookFilter, type BookShow } from "../life/skillbook";

function ActButton(props: { a?: ActionView; onAct: (id: string) => void; children: React.ReactNode; tone?: string }) {
  const a = props.a;
  if (!a) return null;
  return (
    <button
      type="button"
      className={`btn small ${props.tone ?? ""}`}
      data-action={a.id}
      disabled={a.can !== true}
      title={a.can === true ? a.blurb : String(a.can)}
      aria-label={a.label}
      onClick={() => props.onAct(a.id)}
    >
      {props.children}
      {a.cost ? ` · ${a.cost} AP` : ""}
    </button>
  );
}

/** The Train tab's schools: yours first, then the ones taking students this year, then the rest folded. */
export function SchoolHall(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, all } = props;
  if (life.spirit) return null;
  const w = WORLDS.find((x) => x.id === life.world)!;
  const mine = new Set(joined(life).map((s) => s.id));
  const open = new Set(offers(life).map((s) => s.id));
  const here = schoolsIn(life.world);
  const held = here.filter((s) => mine.has(s.id));
  const taking = here.filter((s) => !mine.has(s.id) && open.has(s.id));
  const rest = here.filter((s) => !mine.has(s.id) && !open.has(s.id));
  const joinOf = (id: string) => all.find((a) => a.id === `school:join:${id}`);
  // Every school's Join waits on the same thing (your age, this year's join, room), so the hall says it once.
  const why = taking.map((s) => joinOf(s.id)?.can).find((x) => x !== undefined && x !== true);
  const away = activeSchools(life).filter((s) => s.world !== life.world);
  const row = (s: (typeof here)[number]) => {
    const n = heldStep(life, s);
    const a = n === undefined ? undefined : life.abilities.find((x) => x.id === stepId(s, n));
    const status =
      n !== undefined && a
        ? `${STEP_NAMES[s.world][n]} · step ${n + 1} of ${STEPS} · level ${a.lv}/10`
        : mine.has(s.id)
          ? "Finished: its last step went into a secret art"
          : open.has(s.id)
            ? `Taking students in ${placeOf(life).name} this year`
            : "Not taking students here this year";
    return (
      <li key={s.id} className={`life-school ${n !== undefined ? "mine" : ""} ${open.has(s.id) && !mine.has(s.id) ? "open" : ""}`} data-school={s.id}>
        <span className="life-school-seal" lang="ja" aria-hidden>
          {WAY_SEAL[s.way]}
        </span>
        <div className="life-school-body">
          <strong>{s.name}</strong>
          <span className="faint">
            {" "}
            · {WAY_NAME[s.way]} · {CATCH_NAME[s.catch]}
          </span>
          <p className="faint life-school-blurb">{s.blurb}</p>
          <p className="life-school-status">{status}</p>
          <p className="faint life-school-pair">
            Secret art: {secretFor(s).secret.name}, with {secretFor(s).partner.name}.
          </p>
          {n !== undefined && (
            <ol className="life-school-steps" aria-label={`Steps of ${s.name}`}>
              {STEP_NAMES[s.world].map((name, i) => (
                <li key={name} className={i < n ? "done" : i === n ? "on" : ""} aria-current={i === n ? "step" : undefined}>
                  {name}
                </li>
              ))}
            </ol>
          )}
          {n === undefined && open.has(s.id) && !mine.has(s.id) && (
            <div className="life-hall-acts">
              <ActButton a={joinOf(s.id)} onAct={props.onAct} tone="primary">
                Join
              </ActButton>
            </div>
          )}
          {n !== undefined && (
            <div className="life-hall-acts">
              <ActButton a={all.find((x) => x.id === `school:train:${s.id}`)} onAct={props.onAct} tone="primary">
                Train
              </ActButton>
              <ActButton a={all.find((x) => x.id === `school:rise:${s.id}`)} onAct={props.onAct}>
                Trial for {n < STEPS - 1 ? STEP_NAMES[s.world][n + 1] : "the next step"}
              </ActButton>
            </div>
          )}
        </div>
      </li>
    );
  };
  return (
    <section className="life-hall life-schools" aria-label="Schools">
      <h3>
        <span lang="ja" aria-hidden>
          流
        </span>{" "}
        Schools of {w.name}
      </h3>
      <p className="faint">
        Twelve schools, one for each way to fight and live. Each has five steps, from common to legendary, and a catch. Three take students in your town each year. You're
        in {activeSchools(life).length} of the {schoolRoom(life)} you can keep. Train in a school's hall to take its step past what you'd reach alone; at level 10 its master
        tests you for the next. Each school pairs with one other: their last steps, both at level {fuseLevel(secretId(SECRETS[0]))}, fuse into one of this world's six
        secret arts.
      </p>
      {held.length > 0 && <ul className="life-school-list" aria-label="Your schools">{held.map(row)}</ul>}
      {away.length > 0 && <p className="faint">Your schools in other worlds: {away.map((s) => s.name).join(", ")}. Their halls are there.</p>}
      {taking.length > 0 && (
        <>
          <h4>Taking students this year</h4>
          {why && <p className="faint life-school-why">Joining: {String(why)}.</p>}
          <ul className="life-school-list" aria-label="Taking students this year">
            {taking.map(row)}
          </ul>
        </>
      )}
      {rest.length > 0 && (
        <details className="life-school-rest">
          <summary>The other {rest.length} schools</summary>
          <ul className="life-school-list" aria-label="The other schools">
            {rest.map(row)}
          </ul>
        </details>
      )}
    </section>
  );
}

const SHOWS: { id: BookShow; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "held", label: "Held now" },
  { id: "found", label: "Your soul has held" },
  { id: "missing", label: "Not found yet" },
];
const KINDS = ["skill", "trait", "blessing", "seal", "race", "grimoire", "breach"] as AbilityDef["kind"][];

/** One entry of the Skill Book: a row, and what it does and how to earn it when opened. */
function BookRow(props: { d: AbilityDef; lv?: number; found: boolean; open: boolean; onToggle: () => void }) {
  const { d } = props;
  const more = `book-more-${d.id}`;
  const where = d.worlds?.length ? d.worlds.map((w) => WORLDS.find((x) => x.id === w)?.name ?? w).join(", ") : "Any world";
  return (
    <li className={`life-skill life-skill-row life-book-row rar-${d.rarity} ${props.open ? "open" : ""} ${props.found ? "found" : "unfound"}`} data-book={d.id}>
      <div className="life-skill-top">
        <button type="button" className="life-skill-toggle" aria-expanded={props.open} aria-controls={more} onClick={props.onToggle}>
          <span className="life-skill-caret" aria-hidden="true">
            {props.open ? "▾" : "▸"}
          </span>
          <strong>{d.name}</strong>
          <span className="life-rarity">{RARITY_NAME[d.rarity]}</span>
          <span className="faint life-skill-meta">
            {KIND_NAME[d.kind]} · {where}
          </span>
          <span className={`life-book-mark ${props.lv !== undefined ? "held" : props.found ? "found" : ""}`}>
            {props.lv !== undefined ? `Yours · lv ${props.lv}` : props.found ? "Found" : "Not yet"}
          </span>
        </button>
      </div>
      {props.open && (
        <div className="life-skill-more" id={more}>
          <p className="life-skill-line faint">{d.blurb}</p>
          <p className="life-skill-line">
            <b>Fight:</b> {d.combat}
          </p>
          <p className="life-skill-line">
            <b>Life:</b> {d.life}
          </p>
          <p className="life-skill-line limit">
            <b>Catch:</b> {d.limit}
          </p>
          <p className="life-skill-line">
            <b>How to get it:</b> {howToGet(d.id).join(" ")}
          </p>
          {leadsTo(d.id).length > 0 && (
            <p className="life-skill-line faint">
              <b>Leads to:</b> {leadsTo(d.id).join(" ")}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

/** The Skill Book (技録): every ability, how to earn it, and the soul's count. */
export function SkillBook(props: { life: Life; found?: string[] }) {
  const { life } = props;
  const [f, setF] = useState<BookFilter>(BOOK_ALL);
  const [shown, setShown] = useState(BOOK_PAGE);
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const set = (patch: Partial<BookFilter>) => {
    setF((x) => ({ ...x, ...patch }));
    setShown(BOOK_PAGE);
  };
  const r = useMemo(() => bookEntries(f, life, props.found), [f, life, props.found]);
  const lvOf = new Map(life.abilities.map((a) => [a.id, a.lv]));
  const ever = new Set([...(props.found ?? []), ...lvOf.keys()]);
  const sources = Object.keys(SOURCE_SHORT) as Source[];
  const toggle = (id: string) =>
    setOpened((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <section className="life-book" aria-label="Skill Book">
      <p className="life-book-count">
        <span lang="ja" aria-hidden>
          技録
        </span>{" "}
        {r.total} abilities in every world. Your soul has held {r.everFound} of them; this life holds {life.abilities.length}.
      </p>
      <div className="life-skill-tools" role="group" aria-label="Skill Book filters">
        <input type="search" className="life-skill-search" placeholder="Find an ability" aria-label="Find an ability" value={f.q} onChange={(e) => set({ q: e.target.value })} />
        <select aria-label="World" value={f.world} onChange={(e) => set({ world: e.target.value as WorldId | "any" | "all" })}>
          <option value="all">Every world</option>
          <option value="any">Not tied to a world</option>
          {WORLDS.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <select aria-label="Kind" value={f.kind} onChange={(e) => set({ kind: e.target.value as BookFilter["kind"] })}>
          <option value="all">Every kind</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_NAME[k]}
            </option>
          ))}
        </select>
        <select aria-label="Rarity" value={f.rarity} onChange={(e) => set({ rarity: e.target.value as BookFilter["rarity"] })}>
          <option value="all">Every rarity</option>
          {RARITIES.map((x) => (
            <option key={x} value={x}>
              {RARITY_NAME[x]}
            </option>
          ))}
        </select>
        <select aria-label="Comes from" value={f.source} onChange={(e) => set({ source: e.target.value as BookFilter["source"] })}>
          <option value="all">From anywhere</option>
          {sources.map((s) => (
            <option key={s} value={s}>
              {SOURCE_SHORT[s]}
            </option>
          ))}
        </select>
        <select aria-label="Show" value={f.show} onChange={(e) => set({ show: e.target.value as BookShow })}>
          {SHOWS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
        {JSON.stringify(f) !== JSON.stringify(BOOK_ALL) && (
          <button type="button" className="secondary" onClick={() => set(BOOK_ALL)}>
            Clear filters
          </button>
        )}
      </div>
      <p className="faint life-book-match">
        {r.list.length === 1 ? "1 match" : `${r.list.length} matches`} · {r.found} of them found{r.list.length > shown ? ` · showing ${shown}` : ""}
      </p>
      {r.list.length ? (
        <ul className="life-skill-list" aria-label="Skill Book entries">
          {r.list.slice(0, shown).map((d) => (
            <BookRow key={d.id} d={d} lv={lvOf.get(d.id)} found={ever.has(d.id)} open={opened.has(d.id)} onToggle={() => toggle(d.id)} />
          ))}
        </ul>
      ) : (
        <p className="faint">Nothing matches.</p>
      )}
      {r.list.length > shown && (
        <button type="button" className="secondary life-book-more" onClick={() => setShown((n) => n + BOOK_PAGE)}>
          Show {Math.min(BOOK_PAGE, r.list.length - shown)} more
        </button>
      )}
    </section>
  );
}
