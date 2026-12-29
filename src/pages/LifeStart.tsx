// Kakusei Life: the start screen. Choose a world your soul has opened (the
// first life can go anywhere) and begin: spin for your start and be born, or
// be brought over from the Plain World after dying there. In admin mode (the
// owner's password) god mode picks every slot by hand.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useAdmin } from "../admin";
import { RARITY_NAME, type WorldId } from "../life/core";
import { eraOf, newLife, originsFor, world, WORLDS, type Result } from "../life/engine";
import { bornInto, canChooseOrigin, canChoosePeople, canChooseYear, perksOf, type Legacy } from "../life/legacy";
import { customPool, gateGifts, GOD_PICKS, godPicks, PLAIN_ENDS, PLAIN_LIVES } from "../life/starts";
import { abilityDef, rarityIndex } from "../life/skills";
import { settle, spinAll, spinsFor, type Slot, type Spun } from "../life/spin";
import { WorldMap } from "./LifeSoul";
import { GodPanel, SpinPanel } from "./LifeSpin";
import { BIRTHS, birthDef, birthPlaces } from "../life/origins";
import { CHALLENGES } from "../life/challenges";
import { readCode } from "../life/en";

type Mode = "born" | "isekai" | "god";
const MODES: { id: Mode; label: string; blurb: string }[] = [
  { id: "born", label: "Spin and be born", blurb: "Spin for your start: when you're born, your family, your people, your family name, a birth gift and your elements. Re-spin any slot a few times, then be born." },
  { id: "isekai", label: "From the Plain World", blurb: "You lived and died in a world like ours. A gate opens, and you're born again somewhere with power in it, remembering." },
  { id: "god", label: "God mode (admin)", blurb: "Admin mode is unlocked: pick every slot and up to twelve abilities by hand, with no points." },
];

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function StartScreen(props: { graveyard: ReactNode; legacy: Legacy; onBorn: (r: Result) => void; shelf?: ReactNode }) {
  const g = props.legacy;
  const first = g.open.length === 0;
  const canBorn = bornInto(g);
  const openIds = first || g.boon === "choose" ? WORLDS.filter((w) => !g.unmade?.[w.id]).map((w) => w.id) : WORLDS.filter((w) => (canBorn.length ? canBorn : g.open).includes(w.id)).map((w) => w.id);
  const admin = useAdmin();
  const god = !!admin.password;
  const [modeWanted, setMode] = useState<Mode>("born");
  // God mode closes the moment admin mode locks.
  const mode: Mode = modeWanted === "god" && !god ? "born" : modeWanted;
  const [worldId, setWorldId] = useState<WorldId>(openIds.includes("valleys") ? "valleys" : openIds[0]);
  const w = world(worldId);
  const pickYear = canChooseYear(g);
  const pickOrigin = canChooseOrigin(g) && mode === "born";
  // People's Thread (since 0.31): choose your people in a normal birth.
  const pickPeople = canChoosePeople(g) && mode === "born";
  const [people, setPeople] = useState("");
  const [year, setYear] = useState(975);
  const [anyYear, setAnyYear] = useState(false);
  const [origin, setOrigin] = useState("");
  const [gender, setGender] = useState<"f" | "m">("f");
  const [name, setName] = useState("");
  // The Plain World.
  const [gateSeed] = useState(newSeed);
  const gifts = useMemo(() => gateGifts(gateSeed), [gateSeed]);
  const [was, setWas] = useState(PLAIN_LIVES[0].id);
  const [end, setEnd] = useState(PLAIN_ENDS[0].id);
  const [gift, setGift] = useState(gifts[0] ?? "");
  /** The Voice asks which power system to start in; "" leaves it to chance. */
  const [system, setSystem] = useState<WorldId | "">("");
  // The spin: one seed per birth, so switching worlds and back shows the same spin.
  const [spinSeed] = useState(newSeed);
  const [spins, setSpins] = useState<Partial<Record<WorldId, Spun>>>({});
  const [used, setUsed] = useState(0);
  const total = spinsFor(g.bought);
  // God mode.
  const [godSpins, setGodSpins] = useState<Partial<Record<WorldId, Spun>>>({});
  const [picks, setPicks] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  // Since 0.33: where and how you're born (left to chance unless chosen), and the challenges you take on.
  const [where, setWhere] = useState("");
  const [how, setHow] = useState("");
  const [vows, setVows] = useState<string[]>([]);

  // Since 0.35.2: a friend's birth code (縁) sets the world, the year, its history and the challenges; the spin stays yours.
  const [codeText, setCodeText] = useState("");
  const read = mode === "born" && codeText.trim() ? readCode(codeText, openIds) : undefined;
  const parsed = typeof read === "object" ? read : undefined;
  const code = parsed && parsed.world === worldId ? parsed : undefined;
  const usedYear = code ? code.year : pickYear && !anyYear ? year : undefined;
  const era = eraOf(w, year);
  const baseSpin = spins[worldId] ?? spinAll(worldId, spinSeed);
  const origins = originsFor(w, usedYear ?? baseSpin.year);
  const picked = origins.find((o) => o.id === origin);
  // A year or a family chosen with a perk overrides the spin; the rest follows.
  const peoples = w.races;
  const chosenPeople = pickPeople && peoples.some((r) => r.id === people) ? people : "";
  const spun = settle(worldId, {
    ...baseSpin,
    ...(usedYear !== undefined ? { year: usedYear } : {}),
    ...(pickOrigin && origin ? { origin } : {}),
    ...(chosenPeople ? { race: chosenPeople } : {}),
  });
  const held: Slot[] = [
    ...(usedYear !== undefined ? (["year"] as const) : []),
    ...(pickOrigin && origin ? (["origin"] as const) : []),
    ...(chosenPeople ? (["race"] as const) : []),
  ];
  const godSpun = godSpins[worldId] ?? baseSpin;
  const pool = useMemo(() => customPool(w.id, godSpun.race).sort((a, b) => rarityIndex(b.rarity) - rarityIndex(a.rarity) || a.name.localeCompare(b.name)), [w.id, godSpun.race]);
  const chosen = godPicks(w.id, godSpun.race, picks);

  useEffect(() => {
    if (origin && !origins.some((o) => o.id === origin)) setOrigin("");
  }, [origin, origins]);
  useEffect(() => {
    if (!openIds.includes(worldId)) setWorldId(openIds[0]);
  }, [openIds, worldId]);
  const places = birthPlaces(w.id);
  useEffect(() => {
    if (where && !places.some((p) => p.id === where)) setWhere("");
  }, [where, places]);
  const vow = (id: string) => setVows((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  // A code that reads right takes you to its world and sets its challenges (you can still add more).
  const codeKey = parsed ? `${parsed.world}|${parsed.vows.join()}` : "";
  useEffect(() => {
    if (!parsed) return;
    setWorldId(parsed.world);
    setVows(parsed.vows);
  }, [codeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  function born() {
    const s = newSeed();
    const base = { seed: s, year: usedYear, gender, name: name.trim().slice(0, 40) || undefined, perks: perksOf(g), how: how || undefined, challenges: vows };
    if (mode === "isekai") {
      const wid = system && openIds.includes(system) ? system : openIds[s % openIds.length];
      props.onBorn(newLife({ ...base, world: wid, start: "isekai", isekai: { was, end, gift, gate: gateSeed } }));
    } else if (mode === "god" && god) {
      const sp = { ...godSpun, family: godSpun.family.trim() || baseSpin.family };
      props.onBorn(newLife({ ...base, where: where || undefined, year: sp.year, world: worldId, origin: sp.origin, start: "custom", race: sp.race, picks: chosen, god: true, spun: sp }));
    } else props.onBorn(newLife({ ...base, where: where || undefined, world: worldId, origin: spun.origin, spun, ...(code ? { branch: code.branch } : {}) }));
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Life</h1>
          <p className="sub">
            Be born in one of ten worlds and live a whole life: train its power your own way, fight, love, rise and die. Then face that world's judge, and carry on as
            your child or be born again. Kept on this PC; nothing here changes your PC.
          </p>
        </div>
      </div>

      {props.shelf}
      <section className="card life-start">
        <div className="tabs life-modes" role="tablist" aria-label="How to begin">
          {MODES.filter((m) => m.id !== "god" || god).map((m) => (
            <button key={m.id} role="tab" aria-selected={mode === m.id} className={`tab ${mode === m.id ? "active" : ""}`} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <p className="faint">{MODES.find((m) => m.id === mode)!.blurb}</p>

        {mode === "isekai" ? (
          <div className="life-plain">
            <div className="life-field">
              <label htmlFor="life-was">Who you were</label>
              <select id="life-was" value={was} onChange={(e) => setWas(e.target.value)}>
                {PLAIN_LIVES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <p className="faint">
                {PLAIN_LIVES.find((p) => p.id === was)!.blurb} You keep: {PLAIN_LIVES.find((p) => p.id === was)!.gives}.
              </p>
            </div>
            <div className="life-field">
              <label htmlFor="life-end">How it ended</label>
              <select id="life-end" value={end} onChange={(e) => setEnd(e.target.value)}>
                {PLAIN_ENDS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.text}
                  </option>
                ))}
              </select>
              <p className="faint">Starting karma: {PLAIN_ENDS.find((p) => p.id === end)!.karma}.</p>
            </div>
            <div className="life-field">
              <span className="life-label">The gate offers one gift</span>
              <div className="life-gifts" role="radiogroup" aria-label="The gate's gift">
                {gifts.map((id) => {
                  const d = abilityDef(id)!;
                  return (
                    <button key={id} role="radio" aria-checked={gift === id} className={`life-gift rar-${d.rarity} ${gift === id ? "on" : ""}`} onClick={() => setGift(id)}>
                      <strong>{d.name}</strong>
                      <span className="faint">{RARITY_NAME[d.rarity]}</span>
                      <span>{d.blurb}</span>
                    </button>
                  );
                })}
              </div>
              <p className="faint">You also get Otherworld Memory.</p>
            </div>
            <div className="life-field">
              <label htmlFor="life-system">The Voice asks: which power system do you want to start with?</label>
              <select id="life-system" value={system} onChange={(e) => setSystem(e.target.value as WorldId | "")}>
                <option value="">Let the Voice choose (by chance)</option>
                {openIds.map((id) => (
                  <option key={id} value={id}>
                    {world(id).energy.name}, in {world(id).name}
                  </option>
                ))}
              </select>
              <p className="faint">
                {system ? world(system).energy.blurb : `Any of the ${openIds.length} ${openIds.length === 1 ? "world" : "worlds"} your soul can reach.`}
              </p>
            </div>
          </div>
        ) : null}

        {mode !== "isekai" && (
          <>
            <h2>{first ? "Choose your soul's first world" : "Choose a world"}</h2>
            {!first && (
              <p className="faint">
                {openIds.length} of {WORLDS.length} worlds are open to your soul. Do the deed on a road (on the map) to open the next.
              </p>
            )}
            <div className="life-worlds" role="radiogroup" aria-label="World">
              {WORLDS.map((x) => {
                const locked = !openIds.includes(x.id);
                return (
                  <button
                    key={x.id}
                    role="radio"
                    aria-checked={x.id === worldId}
                    disabled={locked}
                    title={locked ? "Locked: open a road to it in an earlier life" : undefined}
                    className={`life-world ${x.id === worldId ? "on" : ""} ${locked ? "locked" : ""}`}
                    onClick={() => setWorldId(x.id)}
                  >
                    <span className="life-world-jp" lang="ja" aria-hidden>
                      {x.jp}
                    </span>
                    <strong>{x.name}</strong>
                    <span className="faint">{locked ? "Locked" : x.genre}</span>
                    <span className="life-world-energy">{x.energy.name}</span>
                  </button>
                );
              })}
            </div>
            {!first && (
              <details className="life-map-fold">
                <summary>World map</summary>
                <WorldMap open={g.open} pick={worldId} onPick={setWorldId} unmade={g.unmade} />
              </details>
            )}
            <div className="life-world-about">
              <p>{w.blurb}</p>
              <p className="sub">
                <strong>{w.energy.name}:</strong> {w.energy.blurb}
              </p>
              <p className="faint">
                {w.energy.ease >= 1.3 ? "Quick to learn." : w.energy.ease >= 1 ? "Steady to learn." : "Slow to learn: every step must be solid."} Health and damage: {w.body.rule}
              </p>
            </div>
          </>
        )}

        {mode === "born" && (
          <div className="life-code">
            <label htmlFor="life-code-in">
              <span lang="ja">縁</span> A friend's birth code
            </label>
            <input
              id="life-code-in"
              value={codeText}
              onChange={(e) => setCodeText(e.target.value.slice(0, 40))}
              placeholder="tenka-975-0-0-ab"
              spellCheck={false}
              autoComplete="off"
            />
            <p className={`faint small ${typeof read === "string" ? "bad" : ""}`} role="status">
              {parsed && !code
                ? `That code is for ${WORLDS.find((x) => x.id === parsed.world)!.name}: pick it again above to use the code.`
                : code
                ? `Born into the same ${WORLDS.find((x) => x.id === code.world)!.name}, in year ${code.year}, ${code.branch.length ? `on its what-if history (${code.branch.length} ${code.branch.length === 1 ? "twist" : "twists"})` : "on the history everyone knows"}${code.vows.length ? `, with ${code.vows.length === 1 ? "its challenge" : `its ${code.vows.length} challenges`}` : ""}. Your spin, your dice and your legacy stay your own.`
                : typeof read === "string"
                  ? read
                  : "A code from a friend's life (its Birth code button) puts you in the same version of their world: same year, same history, same challenges. Nothing goes online."}
            </p>
          </div>
        )}

        {mode === "born" && (
          <SpinPanel
            worldId={worldId}
            spun={spun}
            left={Math.max(0, total - used)}
            total={total}
            unlimited={god}
            held={held}
            seed={spinSeed + used * 7919}
            onSpin={(next) => {
              setUsed((n) => n + 1);
              setSpins((m) => ({ ...m, [worldId]: next }));
            }}
          />
        )}

        {mode === "god" && god && (
          <>
            <GodPanel worldId={worldId} spun={godSpun} onChange={(next) => setGodSpins((m) => ({ ...m, [worldId]: next }))} />
            <div className="life-custom">
              <h3>
                Abilities: {chosen.length} of {GOD_PICKS}
              </h3>
              <p className="faint">Any of this people's abilities, with no points.{chosen.length ? ` Chosen: ${chosen.map((id) => abilityDef(id)!.name).join(", ")}.` : ""}</p>
              <input className="life-custom-filter" placeholder="Find an ability" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Find an ability" />
              <div className="life-custom-list">
                {pool
                  .filter((d) => !filter || `${d.name} ${d.blurb}`.toLowerCase().includes(filter.toLowerCase()))
                  .slice(0, 120)
                  .map((d) => {
                    const on = chosen.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        className={`life-custom-pick rar-${d.rarity} ${on ? "on" : ""}`}
                        aria-pressed={on}
                        disabled={!on && chosen.length >= GOD_PICKS}
                        title={`${d.combat} ${d.life} Catch: ${d.limit}`}
                        onClick={() => setPicks(on ? picks.filter((x) => x !== d.id) : [...chosen, d.id])}
                      >
                        <strong>{d.name}</strong> <span className="faint">{RARITY_NAME[d.rarity]}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          </>
        )}

        <div className="life-start-row life-birth-row">
          <div className="life-field">
            {mode !== "isekai" && (
              <>
                <label htmlFor="life-where">Where you're born</label>
                <select id="life-where" value={where} onChange={(e) => setWhere(e.target.value)}>
                  <option value="">Leave it to chance</option>
                  {places.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <p className="faint">{places.find((p) => p.id === where)?.blurb ?? `Any open place in ${w.name}; the hidden ones have to be found.`}</p>
              </>
            )}
            <label htmlFor="life-how">How you're born</label>
            <select id="life-how" value={how} onChange={(e) => setHow(e.target.value)}>
              <option value="">Leave it to chance</option>
              {BIRTHS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.jp} {b.name}
                </option>
              ))}
            </select>
            <p className="faint">{birthDef(how) ? `${birthDef(how)!.blurb} ${birthDef(how)!.does}` : "An ordinary birth, or whatever chance brings."}</p>
          </div>
          <div className="life-field">
            <span className="life-label">Challenges 誓い</span>
            <div className="life-vows" role="group" aria-label="Challenges">
              {CHALLENGES.map((x) => {
                const on = vows.includes(x.id);
                return (
                  <button key={x.id} type="button" className={`life-vow ${on ? "on" : ""}`} aria-pressed={on} onClick={() => vow(x.id)} title={x.blurb}>
                    <span className="life-vow-seal" aria-hidden="true">
                      {x.jp}
                    </span>
                    <span className="life-vow-text">
                      <strong>{x.name}</strong>
                      <span>{x.blurb}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="faint life-vow-count">
              {vows.length ? `${vows.length} vow${vows.length === 1 ? "" : "s"} sworn: kept for this whole life and carried to an heir.` : "None sworn: a life as it comes. Each one is kept for the whole life."}
            </p>
          </div>
        </div>

        <div className="life-start-row">
          <div className="life-field life-year">
            {mode === "god" ? (
              <p className="faint">God mode: pick the year, the family and everything else below.</p>
            ) : pickYear ? (
              <>
                <label htmlFor="life-year">
                  Born in year {anyYear ? "?" : year} of 1000{anyYear ? " (any)" : `: ${era.name}`}
                </label>
                <input id="life-year" type="range" min={0} max={1000} step={1} value={year} disabled={anyYear} onChange={(e) => setYear(Number(e.target.value))} />
                <div className="life-eras">
                  {w.eras.map((e, i) => {
                    const to = w.eras[i + 1]?.from ?? 1001;
                    const on = !anyYear && year >= e.from && year < to;
                    return (
                      <button key={e.from} className={`life-era ${on ? "on" : ""}`} style={{ flexGrow: to - e.from }} onClick={() => setYear(Math.min(1000, e.from + Math.round((to - e.from) / 2)))} title={e.blurb}>
                        {e.name.replace(/^the /, "")}
                      </button>
                    );
                  })}
                </div>
                {!anyYear && <p className="faint">{era.blurb}</p>}
                <label className="check">
                  <input type="checkbox" checked={anyYear} onChange={(e) => setAnyYear(e.target.checked)} /> Spin the year instead
                </label>
              </>
            ) : (
              <>
                <span className="life-label">Your year is spun</span>
                <p className="faint">
                  Every soul drops into a spun year of its world's thousand, and most land on a what-if branch of its history. Buy the Era Compass at the Coiled
                  Serpent's stall (between lives) to choose the year.
                </p>
              </>
            )}

          </div>

          <div className="life-field">
            {pickOrigin ? (
              <>
                <label htmlFor="life-origin">Born into</label>
                <select id="life-origin" value={origin} onChange={(e) => setOrigin(e.target.value)}>
                  <option value="">Leave it to the spin</option>
                  {origins.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                      {o.unique ? " (rare)" : ""}
                    </option>
                  ))}
                </select>
                <p className="faint">{picked ? picked.blurb : "Rare families are rare: most people are born ordinary."}</p>
                {picked?.unique && (
                  <p className="life-unique">
                    <strong>Only they can train:</strong> {picked.unique}
                  </p>
                )}
              </>
            ) : (
              mode === "born" && <p className="faint">Your family is spun. The Lineage Thread at the stall lets you choose it.</p>
            )}
            {pickPeople && (
              <>
                <label htmlFor="life-people">Your people</label>
                <select id="life-people" value={chosenPeople} onChange={(e) => setPeople(e.target.value)}>
                  <option value="">Leave it to the spin</option>
                  {peoples.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <p className="faint">
                  {chosenPeople && spun.race !== chosenPeople
                    ? `The family you chose is always born ${peoples.find((r) => r.id === spun.race)?.name ?? "as its own people"}, so it decides.`
                    : (peoples.find((r) => r.id === chosenPeople)?.blurb ?? "People's Thread: any people this world is home to.")}
                </p>
              </>
            )}

            <label htmlFor="life-name">Name</label>
            <input id="life-name" maxLength={40} placeholder="Leave blank for a name from this world" value={name} onChange={(e) => setName(e.target.value)} />
            <div className="life-gender" role="radiogroup" aria-label="Born a">
              {(["f", "m"] as const).map((x) => (
                <label key={x} className="check">
                  <input type="radio" name="life-gender" checked={gender === x} onChange={() => setGender(x)} /> {x === "f" ? "Girl" : "Boy"}
                </label>
              ))}
            </div>
            <button className="btn primary life-born" onClick={born}>
              {mode === "isekai" ? "Step through the gate" : mode === "god" ? "Be born (god mode)" : "Be born"}
            </button>
          </div>
        </div>

        <p className="faint life-own-note">
          These worlds, their people and their powers are Kakusei's own, inspired by kinds of stories (shinobi, soul guardians, desert magic and more), not taken from
          any series. The gods are the ones of the old Greek, Norse and Egyptian myths.
        </p>
      </section>

      {props.graveyard && (
        <section className="card life-start-graves">
          <h2>Lives that ended</h2>
          {props.graveyard}
        </section>
      )}
    </>
  );
}
