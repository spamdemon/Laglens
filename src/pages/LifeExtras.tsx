// Kakusei Life: the parts of the Life page added in 0.19: skills, the body,
// the world's towns, the Crossroads and its ladder, and the Codex.
import { useMemo, useState, type ReactElement } from "react";
import { RARITY_NAME, type Life, type Part, type World } from "../life/core";
import { actions, bestUniversal, universal, WORLDS, type ActionView } from "../life/engine";
import { abilityDef, activeRunes, fuseLevel, KIND_NAME, paceOf, RECIPES, runeDef, scaleOf, soloCap, soulSlots, stageOf } from "../life/skills";
import { karmaWord } from "../life/karma";
import { storyProgress } from "../life/story";
import { CONDITIONS, healthCap, PART_NAME, woundName } from "../life/body";
import { ALL_CHAMPIONS, rankOf, RANKS, SCALE, soulMult } from "../life/universe";
import { StyleChip } from "./LifeV36";
import { SkillBook } from "./LifeV39";
import { bodyRuneSlots, canVisit, placeOf, PLACES, SERVICE_NAME } from "../life/places";
import { codex, CODEX_CATS, relatedOf, searchCodex, type CodexCat, type CodexEntry } from "../life/codex";
import { crossroadsOpen, TITLES, xpNeed } from "../life/systems";
import { WILLS as WORLD_WILLS } from "../life/intrude";
import { IntruderBanner } from "./LifeV24";
import { WorldWays } from "./LifeV26";
import { townWay } from "../life/townways";

const fmt = (n: number) => Math.round(n).toLocaleString("en");

export function RankBadge(props: { power: number; small?: boolean }) {
  const r = rankOf(props.power);
  return (
    <span className={`life-rank rank-${r.id} ${props.small ? "small" : ""}`} title={`Universal rank ${r.name}: ${r.blurb} (${fmt(props.power)} universal power)`}>
      {r.name}
    </span>
  );
}

/** The one-line status strip: universal rank, title, soul and where you are. */
export function StatusStrip(props: { life: Life; w: World }) {
  const { life, w } = props;
  const u = life.alive ? universal(life) : bestUniversal(life);
  const title = TITLES.find((t) => t.id === life.title);
  const place = placeOf(life);
  return (
    <div className="life-status">
      <div className="life-status-rank">
        <RankBadge power={u} />
        <div>
          <strong>{fmt(u)}</strong> <span className="faint">universal power</span>
          <div className="faint">
            {w.name} ×{SCALE[w.id]}
            {life.soul?.lives ? ` · soul ×${soulMult(life).toFixed(2)} (${life.soul.lives} past ${life.soul.lives === 1 ? "life" : "lives"})` : ""}
          </div>
        </div>
      </div>
      {title && <div className="life-title">«{title.name}»</div>}
      <div className="faint">
        At {place.name} · {stageOf(life).name} · karma {(life.karma ?? 0) > 0 ? "+" : ""}
        {Math.round(life.karma ?? 0)} ({karmaWord(life.karma ?? 0)})
        {(life.branch ?? []).length ? ` · a what-if timeline` : ""}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ body

const PART_SHAPES: { part: Part; el: (cls: string, key: string) => ReactElement }[] = [
  { part: "head", el: (c, k) => <circle key={k} className={c} cx="40" cy="16" r="11" /> },
  { part: "eyes", el: (c, k) => <rect key={k} className={c} x="33" y="13" width="14" height="4" rx="2" /> },
  { part: "torso", el: (c, k) => <rect key={k} className={c} x="28" y="30" width="24" height="34" rx="6" /> },
  {
    part: "arms",
    el: (c, k) => (
      <g key={k} className={c}>
        <rect x="15" y="31" width="10" height="34" rx="5" />
        <rect x="55" y="31" width="10" height="34" rx="5" />
      </g>
    ),
  },
  {
    part: "legs",
    el: (c, k) => (
      <g key={k} className={c}>
        <rect x="29" y="66" width="10" height="38" rx="5" />
        <rect x="41" y="66" width="10" height="38" rx="5" />
      </g>
    ),
  },
];

export function BodyPanel(props: { life: Life }) {
  const { life } = props;
  const wounds = life.wounds ?? [];
  const conds = life.conditions ?? [];
  const worst = (p: Part) => {
    const ws = wounds.filter((w) => w.part === p && w.kind !== "scar");
    if (ws.some((w) => w.kind === "lost")) return "lost";
    const s = ws.filter((w) => w.heal > 0).reduce((m, w) => Math.max(m, w.sev), 0);
    return s ? `sev${s}` : wounds.some((w) => w.part === p && w.kind === "scar") ? "scar" : "ok";
  };
  const cap = healthCap(life);
  const live = wounds.filter((w) => w.kind !== "scar");
  return (
    <div className="life-body">
      <svg viewBox="0 0 80 106" className="life-figure" role="img" aria-label={live.length ? `Wounds: ${live.map(woundName).join(", ")}` : "No wounds"}>
        {PART_SHAPES.map((s) => (
          <g key={s.part}>
            <title>
              {PART_NAME[s.part]}: {wounds.filter((w) => w.part === s.part).map(woundName).join(", ") || "fine"}
            </title>
            {s.el(`part ${worst(s.part)}`, s.part)}
          </g>
        ))}
      </svg>
      <div className="life-body-text">
        {live.length === 0 && conds.length === 0 ? (
          <p className="faint">No wounds.</p>
        ) : (
          <ul>
            {live.map((w, i) => (
              <li key={i} className={`sev${w.kind === "lost" ? 3 : w.sev}`}>
                {woundName(w)}
                {w.heal > 0 ? <span className="faint"> · {w.heal}y</span> : w.kind === "lost" ? <span className="faint"> · for good</span> : null}
              </li>
            ))}
          </ul>
        )}
        {conds.length > 0 && (
          <div className="life-conds">
            {conds.map((c) => (
              <span key={c.id} className={`life-cond cond-${c.id}`} title={`${CONDITIONS[c.id].blurb} Cure: ${CONDITIONS[c.id].cure}`}>
                {CONDITIONS[c.id].name}
                {c.years > 0 ? ` ${c.years}y` : ""}
              </span>
            ))}
          </div>
        )}
        {cap < 100 && <p className="faint">Health can't go past {cap} until you heal.</p>}
        {wounds.some((w) => w.kind === "scar") && <p className="faint">Scars: {wounds.filter((w) => w.kind === "scar").length}</p>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ skills

/** Actions you can take now first; past `fold`, the ones you can't yet go in a fold. */
export function Actions(props: { list: ActionView[]; onAct: (id: string) => void; fold?: number; foldLabel?: string }) {
  const { list, fold = Infinity } = props;
  if (list.length > fold) {
    const now = list.filter((a) => a.can === true);
    const later = list.filter((a) => a.can !== true);
    return (
      <>
        {now.length > 0 ? <Actions list={now} onAct={props.onAct} /> : <p className="faint">Nothing you can do here yet.</p>}
        {later.length > 0 && (
          <details className="life-locked">
            <summary>
              {props.foldLabel ?? "Not yet"} ({later.length})
            </summary>
            <Actions list={later} onAct={props.onAct} />
          </details>
        )}
      </>
    );
  }
  return (
    <div className="life-actions">
      {list.map((a) => {
        const ok = a.can === true;
        return (
          <button key={a.id} className="life-action" data-action={a.id} disabled={!ok} onClick={() => props.onAct(a.id)} title={ok ? a.blurb : String(a.can)}>
            <span className="life-action-label">{a.label}</span>
            <span className="life-action-blurb">{ok ? a.blurb : a.can}</span>
            <span className="life-action-cost">{a.cost === 0 ? "free" : `${a.cost} time`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The Seven Lights and the Seven Shadows: what's held, and how close the rest are. */
function StoryMarks(props: { life: Life }) {
  const rows = storyProgress(props.life);
  const lights = rows.filter((r) => r.side === "light");
  const shadows = rows.filter((r) => r.side === "shadow");
  const held = (side: typeof lights) => side.filter((r) => r.held).length;
  return (
    <details className="life-story-marks">
      <summary>
        <h3>The Seven Lights and the Seven Shadows</h3>
        <span className="faint">
          Lights {held(lights)} of 7 · Shadows {held(shadows)} of 7
        </span>
      </summary>
      <p className="faint">What you keep choosing becomes part of you. Each Light has a Shadow it can't share a soul with. Hold three of one side for a set bonus, and all seven for a greater one.</p>
      <div className="life-story-cols">
        {[lights, shadows].map((side, i) => (
          <ul key={i} aria-label={i === 0 ? "The Seven Lights" : "The Seven Shadows"}>
            {side.map((r) => (
              <li key={r.id} className={r.held ? "held" : ""}>
                <strong>{r.name}</strong>
                <span className="faint">
                  {r.held ? "Yours" : r.count !== undefined ? `${r.how} (${r.count} of ${r.need})` : r.how}
                  {" · "}opposite: {abilityDef(r.opposite)!.name}
                </span>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </details>
  );
}

/** Since 0.34: whether skill descriptions start open (kept on this PC). Folded by default: one row a skill. */
const SKILLS_OPEN_KEY = "kakusei.life.skillsOpen";
type SkillSort = "rarity" | "level" | "name" | "practise";
const SKILL_SORTS: { id: SkillSort; label: string }[] = [
  { id: "rarity", label: "Rarity" },
  { id: "level", label: "Level" },
  { id: "name", label: "Name" },
  { id: "practise", label: "Can practise first" },
];

/** One skill as a row: name, level and Practise in reach; what it does folds open. */
function SkillRow(props: { life: Life; id: string; lv: number; xp: number; open: boolean; onToggle: () => void; practise?: ActionView; onAct: (id: string) => void }) {
  const { life, id, lv, practise } = props;
  const d = abilityDef(id);
  if (!d) return null;
  const pct = lv >= 10 ? 100 : Math.round((props.xp / xpNeed(id, lv)) * 100);
  const pace = paceOf(id, lv);
  const solo = soloCap(life, id);
  const sealed = id === "calamity-core" && (life.flags.seal ?? 0) > 0;
  const more = `skill-more-${id}`;
  const ok = practise?.can === true;
  return (
    <li className={`life-skill life-skill-row rar-${d.rarity} ${props.open ? "open" : ""}`} data-skill={id}>
      <div className="life-skill-top">
        <button type="button" className="life-skill-toggle" aria-expanded={props.open} aria-controls={more} onClick={props.onToggle}>
          <span className="life-skill-caret" aria-hidden="true">{props.open ? "▾" : "▸"}</span>
          <strong>{d.name}</strong>
          <span className="life-rarity">{RARITY_NAME[d.rarity]}</span>
          <span className="faint life-skill-meta">
            {KIND_NAME[d.kind]} · lv {lv}/10{sealed ? " · sealed" : ""}
            {lv < 10 && lv >= solo && <span className="life-needs-teacher"> · needs a teacher</span>}
          </span>
        </button>
        <div className="life-skill-xp" role="meter" aria-label={`${d.name} level ${lv}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <i style={{ width: `${pct}%` }} />
        </div>
        {practise && (
          <button
            type="button"
            className="life-skill-practise"
            data-action={practise.id}
            disabled={!ok}
            aria-label={practise.label}
            title={ok ? practise.blurb : String(practise.can)}
            onClick={() => props.onAct(practise.id)}
          >
            Practise <span className="faint">· {practise.cost === 0 ? "free" : `${practise.cost} time`}</span>
          </button>
        )}
      </div>
      {props.open && (
        <div className="life-skill-more" id={more}>
          <p className="life-skill-line">
            <b>Fight:</b> {d.combat}
          </p>
          <p className="life-skill-line">
            <b>Life:</b> {d.life}
          </p>
          <p className="life-skill-line limit">
            <b>Catch:</b> {d.limit}
          </p>
          {d.counter && (
            <p className="life-skill-line limit">
              <b>Beaten by:</b> {d.counter}
            </p>
          )}
          {pace.length > 0 && (
            <p className="life-skill-line pace">
              <b>Pace:</b> {pace.join(" · ")}
            </p>
          )}
          <p className="life-skill-line faint">
            {Math.round(scaleOf(lv) * 100)}% strength
            {practise ? ` · practise: ${ok ? practise.blurb : practise.can}` : ""}
          </p>
        </div>
      )}
    </li>
  );
}

export function SkillsTab(props: { life: Life; found?: string[]; onAct: (id: string) => void }) {
  const [view, setView] = useState<"mine" | "book">("mine");
  const switcher = (
    <div className="life-skills-view" role="group" aria-label="Skills view">
      <button type="button" className={view === "mine" ? "on" : ""} aria-pressed={view === "mine"} onClick={() => setView("mine")}>
        Yours
      </button>
      <button type="button" className={view === "book" ? "on" : ""} aria-pressed={view === "book"} onClick={() => setView("book")}>
        <span lang="ja" aria-hidden>
          技録
        </span>{" "}
        Skill Book
      </button>
    </div>
  );
  if (view === "book")
    return (
      <div className="life-skills">
        {switcher}
        <SkillBook life={props.life} found={props.found} />
      </div>
    );
  return <MySkills life={props.life} onAct={props.onAct} switcher={switcher} />;
}

function MySkills(props: { life: Life; onAct: (id: string) => void; switcher: ReactElement }) {
  const { life } = props;
  const all = actions(life).filter((a) => a.group === "skills");
  const owned = new Set(life.abilities.map((a) => a.id));
  const leads = RECIPES.filter((r) => (owned.has(r.a) || owned.has(r.b)) && !(owned.has(r.a) && owned.has(r.b)) && !owned.has(r.into));
  const runes = activeRunes(life);
  const practiseOf = new Map(all.filter((a) => a.id.startsWith("ab:")).map((a) => [a.id.slice(3), a]));
  const taught = all.filter((a) => /^(lesson|learnfrom|master):/.test(a.id));
  const breach = all.filter((a) => a.id.startsWith("breach:"));
  const special = all.filter((a) => !a.id.startsWith("ab:") && !a.id.startsWith("title:") && !taught.includes(a) && !breach.includes(a));
  const titles = all.filter((a) => a.id.startsWith("title:"));
  // Since 0.34 the list is compact: a row a skill, its Practise beside it, the descriptions folded unless you open them.
  const [openAll, setOpenAllState] = useState(() => {
    try {
      return localStorage.getItem(SKILLS_OPEN_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string>("all");
  const [sort, setSort] = useState<SkillSort>("rarity");
  const setOpenAll = (on: boolean) => {
    setOpenAllState(on);
    setOpened(new Set());
    setClosed(new Set());
    try {
      localStorage.setItem(SKILLS_OPEN_KEY, on ? "1" : "0");
    } catch {
      // Storage can be off.
    }
  };
  const isOpen = (id: string) => (openAll ? !closed.has(id) : opened.has(id));
  const toggle = (id: string) => {
    const flip = (set: Set<string>) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    };
    if (openAll) setClosed(flip);
    else setOpened(flip);
  };
  const kinds = [...new Set(life.abilities.map((a) => abilityDef(a.id)?.kind).filter((k): k is NonNullable<typeof k> => !!k))];
  const q = query.trim().toLowerCase();
  const canPractise = (id: string) => (practiseOf.get(id)?.can === true ? 1 : 0);
  const mine = life.abilities
    .filter((a) => {
      const d = abilityDef(a.id);
      if (!d) return false;
      if (kind !== "all" && d.kind !== kind) return false;
      return !q || `${d.name} ${d.combat} ${d.life} ${d.limit}`.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const da = abilityDef(a.id)!;
      const db = abilityDef(b.id)!;
      const byRarity = RARITY_ORDER.indexOf(db.rarity) - RARITY_ORDER.indexOf(da.rarity);
      if (sort === "level") return b.lv - a.lv || byRarity;
      if (sort === "name") return da.name.localeCompare(db.name);
      if (sort === "practise") return canPractise(b.id) - canPractise(a.id) || byRarity || b.lv - a.lv;
      return byRarity || b.lv - a.lv;
    });
  const practisable = [...practiseOf.values()].filter((a) => a.can === true).length;
  // A Practise whose skill isn't on the list (it shouldn't happen) still shows, below.
  const stray = [...practiseOf.entries()].filter(([id]) => !owned.has(id)).map(([, a]) => a);
  return (
    <div className="life-skills">
      {props.switcher}
      <p className="sub">
        {life.abilities.length} skills, traits, blessings and gifts{practisable ? `, ${practisable} you can practise now` : ""}. Each works in a fight and in everyday life, and
        has a catch. They grow with use and practice to level 10. Your soul can carry {soulSlots(life)} of them into your next life.
      </p>
      <div className="life-skill-tools" role="group" aria-label="Skill list">
        <input type="search" className="life-skill-search" placeholder="Find a skill" aria-label="Find a skill" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="all">Every kind</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {KIND_NAME[k]}
            </option>
          ))}
        </select>
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as SkillSort)}>
          {SKILL_SORTS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
        <button type="button" className="secondary" aria-pressed={openAll} onClick={() => setOpenAll(!openAll)}>
          {openAll ? "Fold all descriptions" : "Show all descriptions"}
        </button>
      </div>
      {mine.length ? (
        <ul className="life-skill-list" aria-label="Your skills">
          {mine.map((a) => (
            <SkillRow key={a.id} life={life} id={a.id} lv={a.lv} xp={a.xp} open={isOpen(a.id)} onToggle={() => toggle(a.id)} practise={practiseOf.get(a.id)} onAct={props.onAct} />
          ))}
        </ul>
      ) : (
        <p className="faint">{life.abilities.length ? "No skill matches." : "No skills yet."}</p>
      )}
      {special.length > 0 && (
        <>
          <h3>Fuse, evolve and awaken</h3>
          <Actions list={special} onAct={props.onAct} />
        </>
      )}
      {leads.length > 0 && (
        <p className="faint life-leads">
          Fusions you're halfway to:{" "}
          {leads
            .map((r) => `${abilityDef(r.a)!.name} + ${abilityDef(r.b)!.name} → ${abilityDef(r.into)!.name} (both level ${fuseLevel(r.into)})`)
            .join(" · ")}
        </p>
      )}
      {stray.length > 0 && (
        <>
          <h3>Practise</h3>
          <Actions list={stray} onAct={props.onAct} />
        </>
      )}
      {breach.length > 0 && (
        <>
          <h3>Breach</h3>
          <p className="faint">
            A Breach breaks one of the laws every life here follows. Nobody is born with one: study the seams of the world until you find one, open a single Breach, and
            grow it only by rehearsing it, at the price it names.
          </p>
          <Actions list={breach} onAct={props.onAct} />
        </>
      )}
      {taught.length > 0 && (
        <>
          <h3>Teachers</h3>
          <p className="faint">Rare skills only grow so far by practice alone: rare to level 7, epic to 5, legendary to 4, mythic to 3. A teacher who has mastered one can take you further.</p>
          <Actions list={taught} onAct={props.onAct} />
        </>
      )}
      <StoryMarks life={life} />
      <h3>Gear and runes</h3>
      <div className="life-gear">
        {(["weapon", "armor", "charm"] as const).map((slot) => {
          const g = life.gear.find((x) => x.slot === slot);
          return (
            <div key={slot} className={`life-gear-slot ${g ? `rar-${g.rarity}` : "none"}`}>
              <span className="faint">{slot === "armor" ? "Armour" : slot === "weapon" ? "Weapon" : "Charm"}</span>
              <strong>{g ? g.name : "None"}</strong>
              {g && (
                <span className="faint">
                  {RARITY_NAME[g.rarity]} · power {g.power} · runes {g.runes.length}/{g.slots}
                  {g.runes.length ? `: ${g.runes.map((r) => runeDef(r)?.name).join(", ")}` : ""}
                </span>
              )}
            </div>
          );
        })}
        <div className="life-gear-slot">
          <span className="faint">On your skin</span>
          <strong>
            {life.runes.length}/{bodyRuneSlots(life)} runes
          </strong>
          <span className="faint">{life.runes.map((r) => runeDef(r)?.name).join(", ") || "None yet: find an engraver."}</span>
        </div>
      </div>
      {runes.length > 0 && <p className="faint">Runes in effect: {runes.map((r) => `${r.def.name} (${r.on})`).join(", ")}.</p>}
      {titles.length > 0 && (
        <>
          <h3>Titles</h3>
          <Actions list={titles} onAct={props.onAct} />
        </>
      )}
    </div>
  );
}
const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary", "mythic", "unique"];

// ------------------------------------------------------------------ world

const SECTIONS: { name: string; test: (id: string) => boolean }[] = [
  { name: "Library", test: (id) => id.startsWith("read:") || id === "search" },
  { name: "Shop", test: (id) => id.startsWith("buy:") },
  { name: "Engraver", test: (id) => id.startsWith("engrave:") },
  { name: "Shrine", test: (id) => id === "pray" || id === "shrine-heal" },
  { name: "Trainer", test: (id) => id.startsWith("teach:") },
  { name: "Travel", test: (id) => id.startsWith("travel:") },
  { name: "Masters of this world's arts", test: (id) => id.startsWith("art:") },
];

export function WorldTab(props: { life: Life; w: World; onAct: (id: string) => void }) {
  const { life, w } = props;
  const here = placeOf(life);
  // The wild places' actions live on the Map tab.
  const all = actions(life).filter((a) => a.group === "world" && !a.id.startsWith("spot:"));
  // Since 0.30 every place has one thing only its world has.
  const own = all.find((a) => a.id === `town:${here.id}`);
  const way = townWay(w.id, here.id);
  return (
    <div className="life-world-tab">
      <WorldWays life={life} w={w} />
      <div className="life-here">
        <h3>{here.name}</h3>
        <p className="sub">{here.blurb}</p>
        {own && way && (
          <section className="life-own" aria-label={`Only in ${here.name}`}>
            <span className="life-own-jp" aria-hidden="true">
              {way.jp}
            </span>
            <div>
              <span className="life-own-kicker">Only here</span>
              <Actions list={[own]} onAct={props.onAct} />
            </div>
          </section>
        )}
        <div className="life-services">
          {here.services.map((s) => (
            <span key={s} className="life-chip">
              {SERVICE_NAME[s]}
            </span>
          ))}
          {here.services.includes("arena") && <span className="faint">The arena is on the Fight tab.</span>}
        </div>
      </div>
      <div className="life-map" aria-label={`Places in ${w.name}`}>
        {PLACES[w.id].map((p) => {
          const known = canVisit(life, p);
          return (
            <div key={p.id} className={`life-map-place ${p.id === here.id ? "here" : ""} ${known ? "" : "unknown"}`}>
              <strong>{known ? p.name : "???"}</strong>
              <span className="faint">{known ? p.services.map((s) => SERVICE_NAME[s]).join(" · ") : "Somewhere hidden. Search the libraries."}</span>
              {p.id === here.id && <span className="life-badge">You're here</span>}
            </div>
          );
        })}
      </div>
      {SECTIONS.map((s) => {
        const list = all.filter((a) => s.test(a.id));
        if (!list.length) return null;
        if (s.name === "Library") return <Library key={s.name} life={life} list={list} onAct={props.onAct} />;
        return (
          <div key={s.name}>
            <h3>
              {s.name} <span className="faint">({list.filter((a) => a.can === true).length} of {list.length} open to you)</span>
            </h3>
            <Actions list={list} onAct={props.onAct} fold={6} />
          </div>
        );
      })}
    </div>
  );
}

/** The library: books you've started on top, then each kind of book in its own fold. */
function Library(props: { life: Life; list: ActionView[]; onAct: (id: string) => void }) {
  const { life, list } = props;
  const started = list.filter((a) => a.id.startsWith("read:") && (life.read[a.id.slice(5)] ?? 0) > 0);
  const rest = list.filter((a) => !started.includes(a));
  const KINDS: { name: string; test: (id: string) => boolean }[] = [
    { name: "Hidden books", test: (id) => id.startsWith("read:b:h:") },
    { name: "Skill books", test: (id) => id.startsWith("read:b:s:") },
    { name: "Technique manuals", test: (id) => id.startsWith("read:b:t:") },
    { name: "Rune pattern books", test: (id) => id.startsWith("read:b:r:") },
  ];
  const search = rest.filter((a) => a.id === "search");
  return (
    <div className="life-library">
      <h3>
        Library <span className="faint">({list.filter((a) => a.id.startsWith("read:")).length} books)</span>
      </h3>
      <p className="faint">Read a little each time. Finish a book and you learn what it teaches. Some books are hidden, and some places are only in books.</p>
      {(started.length > 0 || search.length > 0) && <Actions list={[...started, ...search]} onAct={props.onAct} />}
      {KINDS.map((k) => {
        const books = rest.filter((a) => k.test(a.id));
        if (!books.length) return null;
        const open = books.filter((a) => a.can === true).length;
        return (
          <details key={k.name} className="life-shelf">
            <summary>
              {k.name} <span className="faint">({open} of {books.length} you can read)</span>
            </summary>
            <Actions list={books} onAct={props.onAct} fold={8} />
          </details>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ crossroads

export function CrossroadsTab(props: { life: Life; onAct: (id: string) => void }) {
  const { life } = props;
  const open = crossroadsOpen(life);
  const me = universal(life);
  // The Far Reaches have their own panel below.
  const all = actions(life).filter((a) => a.group === "crossroads" && !a.id.startsWith("reach:") && !a.id.startsWith("legend:"));
  const board = [
    ...ALL_CHAMPIONS().map((c) => ({ id: c.id, name: c.name, sub: `${c.title} · ${WORLDS.find((x) => x.id === c.id.split("-")[0])!.name}`, power: c.power, you: false, style: c.style })),
    { id: "you", name: `${life.name} ${life.family}`, sub: "You", power: me, you: true },
  ].sort((a, b) => b.power - a.power);
  const others = all.filter((a) => !a.id.startsWith("cross:echo:") && !a.id.startsWith("wall:") && !a.id.startsWith("unmake:"));
  const walls = WORLDS.filter((x) => x.id !== life.world).map((x) => ({
    w: x,
    guest: !!life.flags[`leave:${x.id}`] || !!life.flags[`accepted:${x.id}`],
    breach: all.find((a) => a.id === `wall:${x.id}`),
    ask: all.find((a) => a.id === `wall:ask:${x.id}`),
  }));
  const unmake = all.filter((a) => a.id.startsWith("unmake:"));
  return (
    <div className="life-cross">
      <p className="sub">
        The Crossroads sits between the ten worlds. Here everyone stands on one ladder: your power in your world times its scale, times your soul's weight. Fighters
        from every world meet, trade and test themselves against echoes of each world's champions.
      </p>
      {open !== true && <p className="notice warning">The way isn't open to you yet: {open}.</p>}
      <div className="life-ranks-key">
        {RANKS.map((r) => (
          <span key={r.id} className={`life-rank small rank-${r.id}`} title={`${r.blurb} From ${fmt(r.at)}.`}>
            {r.name}
          </span>
        ))}
      </div>
      {others.length > 0 && <Actions list={others} onAct={props.onAct} fold={open === true ? Infinity : 0} foldLabel="What waits there" />}
      <IntruderBanner life={life} onAct={props.onAct} />
      <h3>The world walls</h3>
      <p className="faint">
        From rank SSS you can tear through the wall into another world and live on there, your power counted on its ladder. Every world has a will: ask its leave
        first and you go in as a guest. Uninvited, it holds back a quarter of your power and seals your strongest gift until it accepts you.
      </p>
      <ol className="life-walls">
        {walls.map(({ w: x, guest, breach, ask }) => (
          <li key={x.id}>
            <span lang="ja" aria-hidden className="life-wall-jp" title={WORLD_WILLS[x.id].feel}>
              {WORLD_WILLS[x.id].jp}
            </span>
            <div className="life-wall-who">
              <strong>{x.name}</strong>
              <span className="faint">
                {WORLD_WILLS[x.id].name} · {guest ? "lets you in as a guest" : "you'd be an intruder"}
              </span>
            </div>
            {ask && !guest && (
              <button className="btn small" disabled={ask.can !== true} title={ask.can === true ? ask.blurb : String(ask.can)} aria-label={ask.label} onClick={() => props.onAct(ask.id)}>
                Ask leave
              </button>
            )}
            {breach && (
              <button
                className="btn small"
                disabled={breach.can !== true}
                title={breach.can === true ? breach.blurb : String(breach.can)}
                aria-label={breach.label}
                onClick={() => props.onAct(breach.id)}
              >
                Break through
              </button>
            )}
          </li>
        ))}
      </ol>
      {unmake.length > 0 && (
        <>
          <h3>Unmaking</h3>
          <p className="faint">
            Grow to twice your world's ceiling and it can't hold you. You can end it and take everything it was, at a terrible price. You'll be asked before anything
            happens.
          </p>
          <Actions list={unmake} onAct={props.onAct} />
        </>
      )}
      <h3>The ladder</h3>
      <ol className="life-ladder">
        {board.map((b) => {
          const a = all.find((x) => x.id === `cross:echo:${b.id}`);
          return (
            <li key={b.id} className={b.you ? "you" : ""}>
              <RankBadge power={b.power} small />
              <div className="life-ladder-who">
                <strong>{b.name}</strong>
                <span className="faint">{b.sub}</span>
                {"style" in b && b.style && <StyleChip style={b.style} />}
              </div>
              <span className="life-ladder-power">{fmt(b.power)}</span>
              {a && (
                <button className="btn small" disabled={a.can !== true} title={a.can === true ? a.blurb : String(a.can)} onClick={() => props.onAct(a.id)}>
                  {life.flags[`echo:${b.id}`] ? "Fight again" : "Challenge"}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ------------------------------------------------------------------ codex

const PAGE = 60;

const SAVED_KEY = "kakusei.life.codex.saved";
type CodexView = { cat: CodexCat | "All" | "Saved"; q: string; read?: string };

function loadSaved(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function CodexTab(props: { life: Life | null; open?: string }) {
  // Since 0.31 the broadsheet can open an article straight away.
  const [hist, setHist] = useState<CodexView[]>([{ cat: "All", q: "", ...(props.open ? { read: props.open } : {}) }]);
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(PAGE);
  const [saved, setSaved] = useState<string[]>(loadSaved);
  const view = hist[at];
  const { q, cat } = view;
  const entries = useMemo(() => codex(props.life), [props.life]);
  const hits = useMemo(
    () => (cat === "Saved" ? searchCodex(entries, q).filter((e) => saved.includes(e.id)) : searchCodex(entries, q, cat)),
    [entries, q, cat, saved],
  );
  const reading = view.read ? entries.find((e) => e.id === view.read) : undefined;
  // A new place to be: drop anything ahead of here, then step onto it.
  const go = (v: Partial<CodexView>) => {
    setHist((h) => [...h.slice(0, at + 1), { cat, q, ...v }]);
    setAt((n) => n + 1);
    setShown(PAGE);
  };
  // Typing changes the current place rather than adding one per key.
  const edit = (v: Partial<CodexView>) => {
    setHist((h) => h.map((x, i) => (i === at ? { ...x, ...v, read: undefined } : x)));
    setShown(PAGE);
  };
  const toggleSave = (id: string) =>
    setSaved((s) => {
      const next = s.includes(id) ? s.filter((x) => x !== id) : [...s, id];
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
      return next;
    });
  const browsing = !reading && cat === "All" && !q;
  return (
    <div className="life-codex">
      <div className="life-codex-bar">
        <button className="btn sm" aria-label="Back" title="Back" disabled={at === 0} onClick={() => (setAt(at - 1), setShown(PAGE))}>
          ←
        </button>
        <button className="btn sm" aria-label="Forward" title="Forward" disabled={at >= hist.length - 1} onClick={() => (setAt(at + 1), setShown(PAGE))}>
          →
        </button>
        <input type="search" aria-label="Search the Codex" placeholder={`Search ${entries.length} articles`} value={q} onChange={(e) => edit({ q: e.target.value })} />
        <select aria-label="Codex section" value={cat} onChange={(e) => go({ cat: e.target.value as CodexView["cat"], read: undefined })}>
          <option value="All">Everything</option>
          {CODEX_CATS.map((c) => (
            <option key={c} value={c}>
              {c} ({entries.filter((e) => e.cat === c).length})
            </option>
          ))}
          <option value="Saved">Saved ({saved.length})</option>
        </select>
      </div>
      {reading ? (
        <CodexArticle entry={reading} entries={entries} saved={saved.includes(reading.id)} onSave={() => toggleSave(reading.id)} onOpen={(id) => go({ read: id })} />
      ) : (
        <>
          <p className="faint">{hits.length === entries.length ? `${entries.length} articles.` : `${hits.length} of ${entries.length} articles.`}</p>
          {browsing && (
            <nav className="life-codex-folders" aria-label="Codex folders">
              {[...CODEX_CATS, "Saved" as const].map((c) => (
                <button key={c} className={`life-codex-folder ${c === "What's new" || c === "Questions" ? "hot" : ""}`} onClick={() => go({ cat: c })}>
                  <strong>{c}</strong>
                  <span className="faint">{c === "Saved" ? saved.length : entries.filter((e) => e.cat === c).length}</span>
                </button>
              ))}
            </nav>
          )}
          {cat === "Saved" && !hits.length && <p className="faint">Nothing saved yet. Open an article and choose Save.</p>}
          <div className="life-codex-list">
            {hits.slice(0, shown).map((e) => (
              <details key={e.id} className={`life-codex-entry ${e.rarity ? `rar-${e.rarity}` : ""} ${e.secret ? "secret" : ""}`} open={hits.length <= 3}>
                <summary>
                  <span className="life-skill-head">
                    <strong>{e.title}</strong>
                    {e.known && <span className="life-badge">Yours</span>}
                    {saved.includes(e.id) && <span className="life-badge saved">Saved</span>}
                  </span>
                  {e.sub && <span className="faint">{e.sub}</span>}
                </summary>
                {e.body.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
                {!e.secret && (
                  <button className="btn sm" onClick={() => go({ read: e.id })}>
                    Open article
                  </button>
                )}
              </details>
            ))}
          </div>
          {hits.length > shown && (
            <button className="btn" onClick={() => setShown((n) => n + PAGE)}>
              Show more ({hits.length - shown})
            </button>
          )}
        </>
      )}
    </div>
  );
}

function CodexArticle(props: { entry: CodexEntry; entries: CodexEntry[]; saved: boolean; onSave: () => void; onOpen: (id: string) => void }) {
  const e = props.entry;
  const rel = relatedOf(props.entries, e);
  const where = props.entries.filter((x) => x.cat === e.cat);
  const i = where.findIndex((x) => x.id === e.id);
  return (
    <article className={`life-codex-article ${e.rarity ? `rar-${e.rarity}` : ""}`} aria-label={e.title}>
      <p className="faint">
        {e.cat} · {i + 1} of {where.length}
      </p>
      <h3>
        {e.title} {e.known && <span className="life-badge">Yours</span>}
      </h3>
      {e.sub && <p className="faint">{e.sub}</p>}
      {e.body.map((p, k) => (
        <p key={k}>{p}</p>
      ))}
      <div className="life-codex-acts">
        <button className="btn sm" aria-pressed={props.saved} onClick={props.onSave}>
          {props.saved ? "Saved" : "Save"}
        </button>
        {i > 0 && (
          <button className="btn sm" onClick={() => props.onOpen(where[i - 1].id)}>
            Previous: {where[i - 1].title}
          </button>
        )}
        {i < where.length - 1 && (
          <button className="btn sm" onClick={() => props.onOpen(where[i + 1].id)}>
            Next: {where[i + 1].title}
          </button>
        )}
      </div>
      {rel.length > 0 && (
        <nav aria-label="Related articles" className="life-codex-related">
          <h4>Related</h4>
          {rel.map((r) => (
            <button key={r.id} className="life-codex-link" onClick={() => props.onOpen(r.id)}>
              {r.title}
              <span className="faint"> · {r.cat}</span>
            </button>
          ))}
        </nav>
      )}
    </article>
  );
}
