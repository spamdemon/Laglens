// Kakusei Life: the start screen. Choose a world your soul has opened (the
// first life can go anywhere) and begin: born as usual, brought over from the
// Plain World after dying there, or a custom start (free in beta).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { RARITY_NAME, type WorldId } from "../life/core";
import { eraOf, newLife, originsFor, world, WORLDS, type Result } from "../life/engine";
import { bornInto, canChooseOrigin, canChooseYear, perksOf, type Legacy } from "../life/legacy";
import { CUSTOM_POINTS, customCost, customPicks, customPool, gateGifts, PLAIN_ENDS, PLAIN_LIVES } from "../life/starts";
import { abilityDef, rarityIndex } from "../life/skills";
import { raceExists } from "../life/races";
import { WorldMap } from "./LifeSoul";

type Mode = "born" | "isekai" | "custom";
const MODES: { id: Mode; label: string; blurb: string }[] = [
  { id: "born", label: "Be born", blurb: "Born into a family in the world you choose." },
  { id: "isekai", label: "From the Plain World", blurb: "You lived and died in a world like ours. A gate opens, and you're born again somewhere with power in it, remembering." },
  { id: "custom", label: "Custom start", blurb: "Choose your people (a hybrid if you like), your family and a few abilities. Free while Kakusei Life is in beta." },
];

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function StartScreen(props: { graveyard: ReactNode; legacy: Legacy; onBorn: (r: Result) => void }) {
  const g = props.legacy;
  const first = g.open.length === 0;
  const canBorn = bornInto(g);
  const openIds = first || g.boon === "choose" ? WORLDS.filter((w) => !g.unmade?.[w.id]).map((w) => w.id) : WORLDS.filter((w) => (canBorn.length ? canBorn : g.open).includes(w.id)).map((w) => w.id);
  const [mode, setMode] = useState<Mode>("born");
  const [worldId, setWorldId] = useState<WorldId>(openIds.includes("valleys") ? "valleys" : openIds[0]);
  const w = world(worldId);
  const pickYear = canChooseYear(g);
  const pickOrigin = canChooseOrigin(g) || mode === "custom";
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
  // Custom.
  const [race, setRace] = useState("");
  const [race2, setRace2] = useState("");
  const [picks, setPicks] = useState<string[]>([]);
  const [filter, setFilter] = useState("");

  const usedYear = pickYear && !anyYear ? year : undefined;
  const origins = originsFor(w, usedYear ?? 500);
  const era = eraOf(w, year);
  const picked = origins.find((o) => o.id === origin);
  const raceId = race2 ? `${race || w.races[0].id}+${race2}` : race;
  const raceOk = !raceId || raceExists(w.id, raceId);
  const pool = useMemo(() => customPool(w.id, raceId || w.races[0].id).sort((a, b) => rarityIndex(b.rarity) - rarityIndex(a.rarity) || a.name.localeCompare(b.name)), [w.id, raceId]);
  const chosen = customPicks(w.id, raceId || w.races[0].id, picks);
  const left = CUSTOM_POINTS - chosen.reduce((n, id) => n + customCost(id), 0);
  const others = WORLDS.filter((x) => openIds.includes(x.id));

  useEffect(() => {
    if (origin && !origins.some((o) => o.id === origin)) setOrigin("");
  }, [origin, origins]);
  useEffect(() => {
    if (!openIds.includes(worldId)) setWorldId(openIds[0]);
  }, [openIds, worldId]);

  function born() {
    const s = newSeed();
    const base = { seed: s, year: usedYear, gender, name: name.trim().slice(0, 40) || undefined, perks: perksOf(g) };
    if (mode === "isekai") {
      const wid = system && openIds.includes(system) ? system : openIds[s % openIds.length];
      props.onBorn(newLife({ ...base, world: wid, start: "isekai", isekai: { was, end, gift, gate: gateSeed } }));
    } else if (mode === "custom") {
      props.onBorn(newLife({ ...base, world: worldId, origin: origin || undefined, start: "custom", race: raceOk && raceId ? raceId : undefined, picks: chosen }));
    } else props.onBorn(newLife({ ...base, world: worldId, origin: pickOrigin && origin ? origin : undefined }));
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

      <section className="card life-start">
        <div className="tabs life-modes" role="tablist" aria-label="How to begin">
          {MODES.map((m) => (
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

        <div className="life-start-row">
          <div className="life-field life-year">
            {pickYear ? (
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
                  <input type="checkbox" checked={anyYear} onChange={(e) => setAnyYear(e.target.checked)} /> Any year, by chance
                </label>
              </>
            ) : (
              <>
                <span className="life-label">Born in a random year</span>
                <p className="faint">
                  Every soul drops into a random year of its world's thousand, and most land on a what-if branch of its history. Buy the Era Compass at the Coiled
                  Serpent's stall (between lives) to choose the year.
                </p>
              </>
            )}

            {mode === "custom" && (
              <div className="life-custom-race">
                <label htmlFor="life-race">People</label>
                <select id="life-race" value={race} onChange={(e) => setRace(e.target.value)}>
                  <option value="">Leave it to chance</option>
                  {w.races.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <label htmlFor="life-race2">Half of another people (a hybrid)</label>
                <select id="life-race2" value={race2} onChange={(e) => setRace2(e.target.value)}>
                  <option value="">None</option>
                  {others.flatMap((x) =>
                    x.races
                      .filter((r) => x.id !== w.id || r.id !== (race || w.races[0].id))
                      .map((r) => (
                        <option key={`${x.id}:${r.id}`} value={x.id === w.id ? r.id : `${x.id}:${r.id}`}>
                          {r.name}
                          {x.id === w.id ? "" : ` (${x.name})`}
                        </option>
                      )),
                  )}
                </select>
                {!raceOk && <p className="notice warning">That mix isn't a people anyone has heard of.</p>}
              </div>
            )}
          </div>

          <div className="life-field">
            {pickOrigin ? (
              <>
                <label htmlFor="life-origin">Born into</label>
                <select id="life-origin" value={origin} onChange={(e) => setOrigin(e.target.value)} disabled={anyYear && mode !== "custom"}>
                  <option value="">Leave it to chance</option>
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
              mode === "born" && <p className="faint">Your family is left to chance. The Lineage Thread at the stall lets you choose it.</p>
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
            <button className="btn primary life-born" onClick={born} disabled={mode === "custom" && !raceOk}>
              {mode === "isekai" ? "Step through the gate" : "Be born"}
            </button>
          </div>
        </div>

        {mode === "custom" && (
          <div className="life-custom">
            <h3>
              Abilities: {left} of {CUSTOM_POINTS} points left
            </h3>
            <p className="faint">
              Common and uncommon cost 1, rare 2, epic 3, legendary 5.{chosen.length ? ` Chosen: ${chosen.map((id) => abilityDef(id)!.name).join(", ")}.` : ""}
            </p>
            <input className="life-custom-filter" placeholder="Find an ability" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Find an ability" />
            <div className="life-custom-list">
              {pool
                .filter((d) => !filter || `${d.name} ${d.blurb}`.toLowerCase().includes(filter.toLowerCase()))
                .slice(0, 80)
                .map((d) => {
                  const on = chosen.includes(d.id);
                  const can = on || customCost(d.id) <= left;
                  return (
                    <button
                      key={d.id}
                      className={`life-custom-pick rar-${d.rarity} ${on ? "on" : ""}`}
                      aria-pressed={on}
                      disabled={!can}
                      title={`${d.combat} ${d.life} Catch: ${d.limit}`}
                      onClick={() => setPicks(on ? picks.filter((x) => x !== d.id) : [...chosen, d.id])}
                    >
                      <strong>{d.name}</strong> <span className="faint">{RARITY_NAME[d.rarity]} · {customCost(d.id)}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        <p className="faint life-own">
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
