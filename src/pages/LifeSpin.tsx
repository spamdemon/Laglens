// Kakusei Life: the spin at the start of every life, and god mode for admins.
// Nine slots, each with a kanji: when you're born, your family, your people,
// your family name, a birth gift, your element affinities, and since 0.26 your
// talent, an inborn art of your world and your soul's affinity. A few re-spins
// come free with each birth; nobody can pay for one.
import { useState } from "react";
import { RARITY_NAME, type WorldId } from "../life/core";
import { eraOf, originsFor, world } from "../life/engine";
import { ELEM_MAX, ELEMENTS, gradeOf, OPEN_AT, type ElementId } from "../life/elements";
import { fixedRace, giftPool, settle, SLOTS, SOUL_RANGE, spinSlot, TALENTS, talentName, type Slot, type Spun } from "../life/spin";
import { times } from "../life/mult";
import { artsOf } from "../life/arts";
import { abilityDef } from "../life/skills";
import { nameRarity, NAME_RARITY_NAME } from "../life/names";
import { resolveRace } from "../life/races";

const sortedElements = (s: Spun) => ELEMENTS.map((e) => ({ e, n: s.elements[e.id] ?? 0 })).sort((a, b) => b.n - a.n);

/** What a slot shows: its value in words, a line below it, and a rarity for its colour. */
function slotText(worldId: WorldId, s: Spun, slot: Slot): { value: string; note?: string; rar?: string } {
  const w = world(worldId);
  if (slot === "year") {
    const era = eraOf(w, s.year);
    return { value: `Year ${s.year} of 1000`, note: era.name.replace(/^./, (c) => c.toUpperCase()) };
  }
  if (slot === "origin") {
    const o = w.origins.find((x) => x.id === s.origin);
    return { value: o?.name ?? s.origin, note: o?.blurb, rar: o?.unique ? "legendary" : o?.rarity };
  }
  if (slot === "race") {
    const r = resolveRace(w, s.race);
    return { value: r.name, note: r.blurb, rar: s.race.includes("+") ? "epic" : undefined };
  }
  if (slot === "family") {
    const rar = nameRarity(s.family);
    return { value: s.family, note: `${NAME_RARITY_NAME[rar]} family name`, rar };
  }
  if (slot === "gift") {
    const d = s.gift ? abilityDef(s.gift) : undefined;
    return d ? { value: d.name, note: `${RARITY_NAME[d.rarity]}: ${d.blurb}`, rar: d.rarity } : { value: "None", note: "Most people are born with no gift but their people's own." };
  }
  if (slot === "talent") {
    const t = s.talent ?? 100;
    return { value: `${talentName(t)} ${times(t / 100)}`, note: "Multiplies everything training gives your body, energy, control and mind.", rar: t >= 300 ? "legendary" : t >= 200 ? "epic" : t >= 150 ? "rare" : undefined };
  }
  if (slot === "art") {
    const d = s.art ? abilityDef(s.art) : undefined;
    return d
      ? { value: d.name, note: `${RARITY_NAME[d.rarity]} art of ${w.name}, yours from birth${d.mult ? `: up to ${times(d.mult)}` : ""}.`, rar: d.rarity }
      : { value: "None", note: `Most people learn ${w.name}'s arts from a master, if they ever do.` };
  }
  if (slot === "soul") {
    const n = s.soul ?? 40;
    return { value: `${n} of ${SOUL_RANGE[1]}`, note: "How readily your soul takes to soul arts: moving a soul, sealing, the roads to the Undying.", rar: n >= 64 ? "legendary" : n >= 52 ? "rare" : undefined };
  }
  const top = sortedElements(s).slice(0, 3);
  return {
    value: top.map(({ e, n }) => `${e.name} ${n}`).join(" · "),
    note: `Leading: ${top[0].e.name}, ${gradeOf(top[0].n).name}. ${top.filter((x) => x.n >= OPEN_AT).length} open of 12.`,
    rar: top[0].n >= 220 ? "legendary" : top[0].n >= 120 ? "rare" : undefined,
  };
}

/**
 * The spin panel. `held` slots were chosen with a legacy perk (the Era
 * Compass, the Lineage Thread) and don't spin.
 */
export function SpinPanel(props: { worldId: WorldId; spun: Spun; left: number; total: number; held: Slot[]; seed: number; onSpin: (s: Spun) => void; unlimited?: boolean }) {
  const { worldId, spun, unlimited } = props;
  // Admin mode: the re-spins never run out.
  const left = unlimited ? Infinity : props.left;
  const [flash, setFlash] = useState<Slot | null>(null);
  const [count, setCount] = useState(0);

  function again(slot: Slot) {
    if (left <= 0) return;
    setCount((n) => n + 1);
    setFlash(slot);
    props.onSpin(spinSlot(worldId, spun, slot, props.seed + count + 1));
    window.setTimeout(() => setFlash((f) => (f === slot ? null : f)), 700);
  }

  return (
    <div className="life-spin" aria-label="Your spin">
      <div className="life-spin-head">
        <span className="life-spin-seal" lang="ja" aria-hidden>
          運
        </span>
        <div>
          <h2>Your spin</h2>
          <p className="faint">
            {unlimited
              ? "Every life spins for its start. Admin mode is unlocked: spin any slot as often as you like."
              : `Every life spins for its start. Spin any slot again: ${left} of ${props.total} re-spins left for this birth.`}
          </p>
        </div>
        <span className={`life-spin-left ${left ? "" : "out"} ${unlimited ? "endless" : ""}`} aria-label={unlimited ? "Unlimited re-spins (admin)" : `${left} re-spins left`}>
          {unlimited ? "∞" : left}
        </span>
      </div>
      <ol className="life-slots">
        {SLOTS.map((slot) => {
          const t = slotText(worldId, spun, slot.id);
          const fixed = slot.id === "race" && !!fixedRace(worldId, spun.origin);
          const held = props.held.includes(slot.id);
          return (
            <li key={slot.id} className={`life-slot ${t.rar ? `rar-${t.rar}` : ""} ${flash === slot.id ? "spun" : ""}`}>
              <span className="life-slot-jp" lang="ja" aria-hidden>
                {slot.jp}
              </span>
              <div className="life-slot-body">
                <span className="life-label">{slot.label}</span>
                <strong className="life-slot-value">{t.value}</strong>
                {t.note && <span className="faint life-slot-note">{t.note}</span>}
                {slot.id === "elements" && (
                  <div className="life-slot-elems" aria-hidden>
                    {ELEMENTS.map((e) => {
                      const n = spun.elements[e.id] ?? 0;
                      return (
                        <span key={e.id} className={`life-elem-pip ${n >= OPEN_AT ? "open" : ""}`} title={`${e.name} ${n} (${gradeOf(n).name})`} style={{ ["--fill" as string]: `${Math.round((n / ELEM_MAX) * 100)}%` }}>
                          <span lang="ja">{e.jp}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
              {held ? (
                <span className="faint life-slot-held">Chosen</span>
              ) : fixed ? (
                <span className="faint life-slot-held" title="This family is always of one people">
                  Set by family
                </span>
              ) : (
                <button className="btn small" disabled={left <= 0} onClick={() => again(slot.id)} aria-label={`Spin ${slot.label.toLowerCase()} again`}>
                  Spin again
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {left <= 0 && <p className="faint">No re-spins left: this is the life you were dealt. The Turning Thread at the Serpent's stall adds one more to every birth.</p>}
    </div>
  );
}

/** God mode, for admins: every slot picked by hand. */
export function GodPanel(props: { worldId: WorldId; spun: Spun; onChange: (s: Spun) => void }) {
  const { worldId, spun } = props;
  const w = world(worldId);
  const set = (p: Partial<Spun>) => props.onChange(settle(worldId, { ...spun, ...p }));
  const origins = originsFor(w, spun.year);
  const gifts = giftPool(worldId).sort((a, b) => a.name.localeCompare(b.name));
  const fixed = fixedRace(worldId, spun.origin);
  const setElem = (id: ElementId, n: number) => props.onChange({ ...spun, elements: { ...spun.elements, [id]: n } });

  return (
    <div className="life-godmode" aria-label="God mode">
      <div className="life-spin-head">
        <span className="life-spin-seal god" lang="ja" aria-hidden>
          神
        </span>
        <div>
          <h2>God mode</h2>
          <p className="faint">Admin mode is unlocked, so every slot is yours to pick. Everyone else spins.</p>
        </div>
      </div>
      <div className="life-god-grid">
        <div className="life-field">
          <label htmlFor="god-year">
            Born in year {spun.year}: {eraOf(w, spun.year).name}
          </label>
          <input id="god-year" type="range" min={0} max={1000} value={spun.year} onChange={(e) => set({ year: Number(e.target.value) })} />
        </div>
        <div className="life-field">
          <label htmlFor="god-origin">Family</label>
          <select id="god-origin" value={spun.origin} onChange={(e) => set({ origin: e.target.value })}>
            {origins.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
                {o.unique ? " (rare)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="life-field">
          <label htmlFor="god-race">People</label>
          <select id="god-race" value={fixed ?? spun.race} disabled={!!fixed} onChange={(e) => set({ race: e.target.value })}>
            {w.races.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
            {spun.race.includes("+") && <option value={spun.race}>{resolveRace(w, spun.race).name}</option>}
          </select>
          {fixed && <p className="faint">This family is always of one people.</p>}
        </div>
        <div className="life-field">
          <label htmlFor="god-family">Family name</label>
          <input id="god-family" maxLength={30} value={spun.family} onChange={(e) => props.onChange({ ...spun, family: e.target.value })} />
          <p className="faint">{NAME_RARITY_NAME[nameRarity(spun.family)]} family name</p>
        </div>
        <div className="life-field">
          <label htmlFor="god-talent">Talent</label>
          <select id="god-talent" value={spun.talent ?? 100} onChange={(e) => set({ talent: Number(e.target.value) })}>
            {TALENTS.map((t) => (
              <option key={t.pct} value={t.pct}>
                {t.name} ({times(t.pct / 100)})
              </option>
            ))}
          </select>
        </div>
        <div className="life-field">
          <label htmlFor="god-art">Inborn art</label>
          <select id="god-art" value={spun.art ?? ""} onChange={(e) => set({ art: e.target.value })}>
            <option value="">None</option>
            {artsOf(worldId).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({RARITY_NAME[d.rarity]})
              </option>
            ))}
          </select>
        </div>
        <div className="life-field">
          <label htmlFor="god-soul">Soul affinity {spun.soul ?? 40}</label>
          <input id="god-soul" type="range" min={SOUL_RANGE[0]} max={SOUL_RANGE[1]} value={spun.soul ?? 40} onChange={(e) => set({ soul: Number(e.target.value) })} />
        </div>
        <div className="life-field">
          <label htmlFor="god-gift">Birth gift</label>
          <select id="god-gift" value={spun.gift} onChange={(e) => set({ gift: e.target.value })}>
            <option value="">None</option>
            {gifts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({RARITY_NAME[d.rarity]})
              </option>
            ))}
          </select>
        </div>
      </div>
      <h3>Elements</h3>
      <div className="life-god-elems">
        {ELEMENTS.map((e) => {
          const n = spun.elements[e.id] ?? 0;
          return (
            <label key={e.id} className="life-god-elem">
              <span lang="ja" aria-hidden>
                {e.jp}
              </span>
              <span>
                {e.name} {n} <span className="faint">{gradeOf(n).name}</span>
              </span>
              <input type="range" min={0} max={ELEM_MAX} step={5} value={n} aria-label={`${e.name} affinity`} onChange={(x) => setElem(e.id, Number(x.target.value))} />
            </label>
          );
        })}
      </div>
    </div>
  );
}
