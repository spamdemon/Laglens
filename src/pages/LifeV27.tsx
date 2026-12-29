// Kakusei Life 0.27 screens: the turn-based battle (a hanging-scroll field of
// ink), the move loadout, the world map with its mission office, the power
// ranking of worlds and far realms, and the Far Reaches with their Legends.
import { livedText } from "../life/reckoning";
import { runReport } from "../life/report";
import { useMemo, useState } from "react";
import type { Life, World } from "../life/core";
import type { ActionView, Result } from "../life/engine";
import { actions, battleAct, battleAuto, takeSpoils, tier, tierCap, world, yearOf } from "../life/engine";
import { moveOf, READ_FLOOR, READ_SOFT, speedOf, statusText, TERRAIN, usable, type Battle, type BFighter } from "../life/battle";
import { autoMoves, BASICS, elementSpellsKnown, equipMoves, knownMoves, loadout, moveDef, moveLine, moveLv, moveXp, MOVE_LEVELS, saveSet, SCHOOL_NAME, SETS, slotsOf, STATUS, swapMove, carrySet, type Move } from "../life/moves";
import { mapOf, roadsOf, type Spot } from "../life/maps";
import { PACES, PACE_DEFAULT, THREAD_KINDS, threadsSeen } from "../life/threads";
import { THREADS } from "../life/threads-all";
import { boardOf, CHAIN_STEPS, MISSION_RANKS, OFFICES, RANK_NEED, RANK_PERKS, STIPEND, trialNeedAt } from "../life/missions";
import { FAR_REALMS, LEGENDS, powerTable } from "../life/legends";
import { StyleChip } from "./LifeV36";
import { pastWall, wallOf } from "../life/walls";
import { everUnmade, floorsBeaten, floorsOf, outerBeaten, realmMult } from "../life/realms";
import { WORLDS } from "../life/worlds/index";
import { milestoneOf, regimensOf, sessions } from "../life/regimens";
import { tomeAttr, writtenPages } from "../life/tomes";
import { ABILITIES, abilityDef } from "../life/skills";
import { STEPS } from "../life/schools";
import { activeSchools, heldStep, schoolRoom, schoolSummary } from "../life/schools-play";
import { GODS } from "../life/skills-divine";
import { NATURES, type NatureId } from "../life/natures";
import { absorbLevel, absorbOdds, bindBlock, canBind, digesting, TASTES } from "../life/spoils";
import { canSeal, HOW, sealKind, sealOdds, shareOf, type SealHow } from "../life/sealing";
import type { Ctx } from "../life/core";
import { CAST40, castMember, metThisLife, rosterOf } from "../life/cast40";
import { dockOf, PIN_MAX } from "../life/dock";

export const KIND: Record<Battle["kind"], [string, string]> = {
  duel: ["Duel", "一騎打ち"],
  ambush: ["Ambush", "奇襲"],
  defend: ["Defence", "護衛"],
  waves: ["Waves", "連戦"],
  boss: ["Boss", "大将"],
  spar: ["Spar", "稽古"],
  chase: ["Chase", "追跡"],
  firstblood: ["First blood", "一本勝負"],
  hold: ["Hold out", "籠城"],
};

/** A thin context for the battle helpers' read-only questions (what a move is, whether it can be used now). */
function viewCtx(life: Life, w: World): Ctx {
  return { l: life, w, year: yearOf(life), rand: () => 0.5, chance: () => false } as unknown as Ctx;
}

function Bar(props: { now: number; max: number; kind: "hp" | "sta"; label: string }) {
  const pct = Math.max(0, Math.min(100, (props.now / Math.max(1, props.max)) * 100));
  return (
    <div className={`life-bt-bar ${props.kind}`} role="meter" aria-label={props.label} aria-valuemin={0} aria-valuemax={props.max} aria-valuenow={Math.round(props.now)}>
      <span style={{ width: `${pct}%` }} />
      <b>{Math.max(0, Math.round(props.now))}</b>
    </div>
  );
}

function FighterCard(props: { f: BFighter; b: Battle; life: Life; w: World; picked?: boolean; onPick?: () => void }) {
  const { f, b, life, w } = props;
  const c = viewCtx(life, w);
  const intent = f.intent && b.read ? moveOf(c, f, f.intent.move) : undefined;
  const at = f.intent ? b.f.find((x) => x.id === f.intent!.target) : undefined;
  const charge = f.charge ? moveOf(c, f, f.charge.move) : undefined;
  return (
    <li className={`life-bt-fighter side-${f.side} ${f.out ? "out" : ""} ${props.picked ? "picked" : ""}`}>
      <button className="life-bt-pick" disabled={!props.onPick || f.out} onClick={props.onPick} aria-pressed={props.picked} aria-label={`Target ${f.name}`}>
        <span className="life-bt-name">
          {f.side === "me" ? "You" : f.name}
          {f.boss && <span className="life-bt-boss" lang="ja" title="A boss: it has more than one life">将</span>}
        </span>
        <span className="faint life-bt-power" title="Power in this fight, and speed">
          {Math.round(f.power).toLocaleString("en-GB")} · speed {Math.round(speedOf(f)).toLocaleString("en-GB")}
        </span>
      </button>
      <Bar now={f.hp} max={f.max} kind="hp" label={`${f.side === "me" ? "Your" : f.name + "'s"} health`} />
      {f.staMax > 0 && <Bar now={f.sta} max={f.staMax} kind="sta" label={`${f.side === "me" ? "Your" : f.name + "'s"} stamina`} />}
      {(f.st.length > 0 || f.ward > 0) && (
        <div className="life-bt-status">
          {f.ward > 0 && <span className="chip good" title="A ward soaks blows before your health does">Ward {Math.round(f.ward)}</span>}
          {f.st.map((s, i) => (
            <span key={i} className={`chip ${STATUS[s.id].good ? "good" : "bad"}`} title={STATUS[s.id].blurb}>
              {statusText({ ...f, st: [s] })[0]}
            </span>
          ))}
        </div>
      )}
      {charge && <p className="life-bt-charge">Winding up {charge.name}</p>}
      {intent && !charge && (
        <p className="life-bt-intent" title="You can read what they mean to do">
          Means to use {intent.name}
          {at && at.id !== f.id ? ` on ${at.side === "me" ? "you" : at.name}` : ""}
        </p>
      )}
    </li>
  );
}

/** The fight under way: both sides, the log, and your moves. */
export function BattleView(props: { life: Life; w: World; onResult: (r: Result) => void }) {
  const { life, w } = props;
  const b = life.battle!;
  const c = viewCtx(life, w);
  const me = b.f[0];
  const foes = b.f.filter((x) => x.side === "foe");
  const friends = b.f.filter((x) => x.side !== "foe");
  const [target, setTarget] = useState<string>(foes.find((x) => !x.out)?.id ?? "f0");
  const tgt = foes.find((x) => x.id === target && !x.out) ? target : (foes.find((x) => !x.out)?.id ?? "f0");
  const carried = [...me.moves.map((id) => moveOf(c, me, id)).filter((m): m is Move => !!m)];
  const basics = BASICS.filter((m) => m.id !== "flee");
  const stuck = me.st.some((s) => ["bound", "stopped", "stunned"].includes(s.id) && s.t > 0);
  const [k, kj] = KIND[b.kind];
  const terrain = b.terrain ? TERRAIN[b.terrain] : undefined;
  const moveBtn = (m: Move) => {
    const ok = usable(c, b, me, m);
    const lv = BASICS.includes(m) ? 0 : moveLv(life, m.id);
    // Since 0.29: used again and again in a row, a move gets read (softer and less sure next time).
    const h = m.power ? (me.habit?.[m.id] ?? 0) : 0;
    const soft = h ? Math.round((1 - Math.max(READ_FLOOR, 1 - READ_SOFT * h)) * 100) : 0;
    return (
      <button key={m.id} className={`life-bt-move school-${m.school} ${m.charge ? "charge" : ""} ${soft ? "read" : ""}`} disabled={ok !== true || stuck} title={`${m.blurb} ${moveLine(m)}${ok !== true ? ` (${ok})` : ""}`} onClick={() => props.onResult(battleAct(life, m.id, tgt))}>
        <span className="life-bt-move-jp" lang="ja" aria-hidden>
          {m.jp}
        </span>
        <span className="life-bt-move-name">{m.name}</span>
        <span className="life-bt-move-meta">
          {m.cost ? `${m.cost} sta` : "free"}
          {lv ? ` · ${lv >= 10 ? "覚醒" : `Lv ${lv}`}` : ""}
          {(me.cd[m.id] ?? 0) > 0 ? ` · ${me.cd[m.id]}t` : ""}
          {soft ? ` · read −${soft}%` : ""}
        </span>
      </button>
    );
  };
  return (
    <div className="life-battle" role="dialog" aria-modal="true" aria-label={b.title}>
      <div className="life-battle-scroll">
        <header className="life-bt-head">
          <span className="life-bt-seal" lang="ja" aria-hidden>
            戦
          </span>
          <div>
            <h2>{b.title}</h2>
            <p className="faint">
              {k} <span lang="ja">{kj}</span>
              {terrain ? ` · ${terrain.name}` : ""} · turn {b.turn} of {b.max}
              {b.waves.length > 0 ? ` · ${b.waves.length} more to come` : ""}
            </p>
          </div>
        </header>
        {terrain && <p className="life-bt-ground faint">{terrain.note}</p>}
        <div className="life-bt-field">
          <ul className="life-bt-side friends" aria-label="Your side">
            {friends.map((f) => (
              <FighterCard key={f.id} f={f} b={b} life={life} w={w} />
            ))}
          </ul>
          <div className="life-bt-maai" aria-hidden>
            <span lang="ja">間合</span>
          </div>
          <ul className="life-bt-side foes" aria-label="Their side">
            {foes.map((f) => (
              <FighterCard key={f.id} f={f} b={b} life={life} w={w} picked={f.id === tgt && foes.filter((x) => !x.out).length > 1} onPick={foes.filter((x) => !x.out).length > 1 ? () => setTarget(f.id) : undefined} />
            ))}
          </ul>
        </div>
        <ol className="life-bt-log" aria-live="polite">
          {b.log.slice(-9).map((x, i) => (
            <li key={`${b.log.length}-${i}`} className={`tone-${x.tone ?? "plain"}`}>
              {x.t > 0 && <span className="life-bt-turn">{x.t}</span>}
              {x.text}
            </li>
          ))}
          {/* Before the first move, after any word about the ground or who they are (0.28). */}
          {b.turn === 0 && <li className="faint">You face each other. Pick your first move.</li>}
        </ol>
        {!b.read && <p className="faint life-bt-hint">You can't read what they mean to do yet: use Read, or grow your fight sense (45), your senses (60) or your Will.</p>}
        {stuck && <p className="life-line tone-bad">You can't act this turn.</p>}
        {b.turn === 0 && (life.moves?.sets ?? []).some((x) => x.ids.length) && (
          <div className="life-bt-sets" role="group" aria-label="Switch moveset">
            <span className="faint">Before the first move, switch sets:</span>
            {(life.moves?.sets ?? []).map((x, i) =>
              x.ids.length ? (
                <button key={i} className="btn small" onClick={() => props.onResult({ life: carrySet(life, w, i), lines: [], fights: [] })} aria-label={`Fight with ${x.name}`}>
                  <span lang="ja" aria-hidden>
                    {"一二三"[i]}
                  </span>{" "}
                  {x.name}
                </button>
              ) : null,
            )}
          </div>
        )}
        <div className="life-bt-moves" aria-label="Your moves">
          {carried.length === 0 && <p className="faint">You carry no moves yet: master a technique to 10, learn a spell, or take one from a foe. The basics always work.</p>}
          {carried.map(moveBtn)}
        </div>
        <div className="life-bt-moves basics" aria-label="Basic moves">
          {basics.map(moveBtn)}
        </div>
        <footer className="life-bt-foot">
          <button className="btn" onClick={() => props.onResult(battleAct(life, stuck ? "strike" : "flee", tgt))} disabled={!!b.opts.spar && !stuck} title="Try to get away: faster foes cut you off">
            {stuck ? "Wait" : "Break away"}
          </button>
          <button className="btn primary" onClick={() => props.onResult(battleAuto(life))} title="Play the rest out with moves picked for you">
            Auto (play it out)
          </button>
        </footer>
      </div>
    </div>
  );
}

/** After a turn-based win: take a move, a skill, devour, spare or leave. */
export function SpoilsView(props: { life: Life; onResult: (r: Result) => void }) {
  const { life } = props;
  const sp = life.spoils!;
  const pick = (x: string) => props.onResult(takeSpoils(life, x));
  const nat = sp.nature && sp.nature in NATURES ? NATURES[sp.nature as NatureId] : undefined;
  const left = digesting(life);
  const lv = absorbLevel(sp.power);
  const taste = TASTES[sp.animal ? "beast" : ((sp.nature as NatureId) ?? "calm")];
  const hunger = life.flags.hunger ?? 0;
  return (
    <div className="life-battle" role="dialog" aria-modal="true" aria-label="After the fight">
      <div className="life-battle-scroll life-spoils">
        <header className="life-bt-head">
          <span className="life-bt-seal" lang="ja" aria-hidden>
            勝
          </span>
          <div>
            <h2>{sp.foe.charAt(0).toUpperCase() + sp.foe.slice(1)} is beaten</h2>
            <p className="faint">
              They were {sp.power >= 1 ? `${sp.power.toFixed(2)}× your power` : `${Math.round(sp.power * 100)}% of your power`}
              {nat ? `, and ${nat.name.toLowerCase()}` : ""}
              {sp.yielded ? ". They gave up" : ""}. What now?
            </p>
          </div>
        </header>
        <ul className="life-spoils-list">
          {sp.moves.map((id) => {
            // Found in a screenshot: the fight log said "Iron hide" and this said "Iron Hide". The move's own name, as in the fight.
            const name = moveDef(id)?.name ?? movesName(id);
            return (
              <li key={id}>
                <button className="btn" onClick={() => pick(`move:${id}`)}>
                  {sp.absorb ? "Take" : "Copy"} the move {name}
                </button>
                <span className="faint">{sp.absorb ? "Yours outright." : "From what you saw: the better your fight sense and eye, the better the odds."}</span>
              </li>
            );
          })}
          {sp.absorb &&
            sp.skills.map((id) => (
              <li key={id}>
                <button className="btn" disabled={left > 0} onClick={() => pick(`skill:${id}`)}>
                  Absorb {abilityDef(id)?.name ?? id}
                </button>
                <span className="faint">
                  {left > 0
                    ? `Still settling the last one (${left} year${left === 1 ? "" : "s"}).`
                    : `The skill itself at level ${lv}, if your soul takes it (${Math.round(absorbOdds(life) * 100)}%); otherwise level 1 and an echo of them. A year to settle. They live.`}
                </span>
              </li>
            ))}
          {sp.devour && (
            <li>
              <button className="btn danger" onClick={() => pick("devour")}>
                Devour them
              </button>
              <span className="faint">Raw power (a lasting ×), a full heal, and a taste of what they were: {taste.text.charAt(0).toLowerCase() + taste.text.slice(1)} Hunger +15 (now {hunger}). No skills. Karma −4.</span>
            </li>
          )}
          {!canBind(life, sp) && bindBlock(life, sp) && (
            <li>
              <button className="btn" disabled>
                Make them serve you
              </button>
              <span className="faint">{bindBlock(life, sp)}.</span>
            </li>
          )}
          {canBind(life, sp) && (
            <li>
              <button className="btn" onClick={() => pick("bind")}>
                Make them serve you
              </button>
              <span className="faint">A follower who serves out of fear. Neglect them and they'll go{nat?.id === "proud" || nat?.id === "cruel" ? ", and they'll hate you for it" : ""}.</span>
            </li>
          )}
          {(["page", "self"] as SealHow[]).map((how) => {
            // Since 0.34: seal anyone you beat, into your grimoire or into yourself (sealing.ts).
            const ok = canSeal(life, sp, how);
            const share = Math.round(shareOf({ how, power: sp.power }) * 100);
            const kind = sealKind(sp);
            return (
              <li key={how}>
                <button className="btn" disabled={ok !== true} onClick={() => pick(`seal:${how}`)}>
                  {how === "page" ? "Seal them into your grimoire" : "Seal them inside yourself"}
                </button>
                <span className="faint">
                  {ok !== true
                    ? `${HOW[how].name} (${HOW[how].jp}): ${ok}.`
                    : how === "page"
                      ? `${HOW[how].name} (${HOW[how].jp}): a page, power +${share}%, and it knows how its kind fights. Quiet: it never gets out. Chance ${Math.round(sealOdds(life, sp, how) * 100)}%.${kind === "person" ? " Karma −10." : ""}`
                      : `${HOW[how].name} (${HOW[how].jp}): its strength in your blood, power +${share}%, and its voice in your head${kind === "being" ? ", and its bargains" : ""}. It will try to get out. Chance ${Math.round(sealOdds(life, sp, how) * 100)}%.${kind === "person" ? " Karma −10." : ""}`}
                </span>
              </li>
            );
          })}
          {!sp.animal && (
            <li>
              <button className="btn" onClick={() => pick("ask")}>
                Ask what they know
              </button>
              <span className="faint">For their life: somewhere on your map you haven't found.</span>
            </li>
          )}
          <li>
            <button className="btn" onClick={() => pick("spare")}>
              Spare them
            </button>
            <span className="faint">Karma +1. They'll remember it{nat ? (nat.id === "proud" || nat.id === "cruel" ? ": being spared shames them" : nat.id === "kind" || nat.id === "honourable" ? ": they may come back as a friend" : "") : ""}.</span>
          </li>
          <li>
            <button className="btn" onClick={() => pick("finish")}>
              Finish them
            </button>
            <span className="faint">Karma −2. Someone who loved them may come looking for you.</span>
          </li>
          <li>
            <button className="btn" onClick={() => pick("leave")}>
              Leave
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}

const movesName = (id: string) =>
  id
    .split("-")
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
    .join(" ");

/** The Fight tab's loadout: what you carry into a fight, three movesets to keep, and whether you fight big fights yourself. */
export function MovesPanel(props: { life: Life; w: World; onLife: (l: Life) => void }) {
  const { life, w } = props;
  const known = useMemo(() => knownMoves(life, w), [life, w]);
  const carried = loadout(life, w);
  const slots = slotsOf(life);
  const manual = life.flags.manual === 1;
  const full = carried.length >= slots;
  // Since 0.29: with every slot full, pick a move and then the one it takes the place of.
  const [swapIn, setSwapIn] = useState<string | null>(null);
  const incoming = swapIn ? known.find((m) => m.id === swapIn) : undefined;
  const toggle = (id: string) => {
    const ids = carried.map((m) => m.id);
    if (!ids.includes(id) && full) {
      setSwapIn(swapIn === id ? null : id);
      return;
    }
    setSwapIn(null);
    props.onLife(equipMoves(life, w, ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  };
  const sets = life.moves?.sets ?? [];
  return (
    <section className="life-moves" aria-label="Moves">
      <div className="life-moves-head">
        <span className="life-growth-seal" lang="ja" aria-hidden>
          技
        </span>
        <div>
          <span className="life-label">Moves</span>
          <strong>
            {carried.length}/{slots} carried
          </strong>
        </div>
        <label className="life-moves-manual" title="On: real fights stop and wait for your moves each turn. Off: they play out on their own.">
          <input type="checkbox" checked={manual} onChange={(e) => props.onLife({ ...life, flags: { ...life.flags, manual: e.target.checked ? 1 : 0 } })} /> Fight turn by turn
        </label>
      </div>
      <ol className="life-moves-slots" aria-label="Your slots">
        {Array.from({ length: slots }, (_, i) => {
          const m = carried[i];
          return (
            <li key={i}>
              {m ? (
                <button
                  className={`life-moves-slot ${incoming ? "swap" : ""}`}
                  onClick={() => {
                    if (incoming) {
                      props.onLife(swapMove(life, w, m.id, incoming.id));
                      setSwapIn(null);
                    } else toggle(m.id);
                  }}
                  title={incoming ? `Put ${incoming.name} here instead of ${m.name}` : `Stop carrying ${m.name}`}
                  aria-label={incoming ? `Swap ${m.name} for ${incoming.name}` : `Slot ${i + 1}: ${m.name}`}
                >
                  <span lang="ja" aria-hidden>
                    {m.jp}
                  </span>
                  {m.name}
                </button>
              ) : (
                <span className="life-moves-slot vacant" aria-label={`Slot ${i + 1}: empty`}>
                  <span lang="ja" aria-hidden>
                    空
                  </span>
                  empty
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {incoming && (
        <p className="life-moves-swap" role="status">
          Every slot is full: click the move {incoming.name} should take the place of.{" "}
          <button className="btn small" onClick={() => setSwapIn(null)}>
            Cancel
          </button>
        </p>
      )}
      <div className="life-moves-sets" role="group" aria-label="Movesets">
        {Array.from({ length: SETS }, (_, i) => {
          const set = sets[i];
          const has = !!set?.ids.length;
          const on = has && set.ids.length === carried.length && set.ids.every((id, k) => carried[k]?.id === id);
          return (
            <div key={i} className={`life-moves-set ${on ? "on" : ""}`}>
              <span className="life-moves-set-jp" lang="ja" aria-hidden>
                {"一二三"[i]}
              </span>
              <div>
                <b>{has ? set.name : `Set ${i + 1}`}</b>
                <span className="faint">{has ? set.ids.map((id) => known.find((m) => m.id === id)?.name ?? id).join(", ") : "nothing kept here yet"}</span>
              </div>
              <div className="life-moves-set-btns">
                <button className="btn small" disabled={!has || on} onClick={() => props.onLife(carrySet(life, w, i))} aria-label={`Carry ${has ? set.name : `set ${i + 1}`}`}>
                  Carry
                </button>
                <button className="btn small" onClick={() => props.onLife(saveSet(life, w, i))} aria-label={`Keep what you carry as set ${i + 1}`} title="Keep the moves you carry now in this set">
                  Keep here
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="faint">
        Slots: 4, one more at fight sense 30, 60 and 90, and one for two awakened moves. Each use grows a move's mastery; at 10 it awakens (×1.87, and ×1.04 to your power). Foes read a move
        you use again and again in a row: it lands less often and softer until you use something else. Keep a set for each kind of fight, and switch before the first turn.{" "}
        {life.moves?.picked ? (
          <button className="btn small" onClick={() => props.onLife(autoMoves(life))}>
            Fill my slots for me
          </button>
        ) : (
          "Your best moves fill the slots until you pick."
        )}
      </p>
      {known.length === 0 ? (
        <p className="faint">No moves yet besides the basics. Master a technique to 10, learn a spell, explore the map for scrolls, beat a Legend, or copy a move from a foe you beat.</p>
      ) : (
        <ul className="life-moves-list">
          {known.map((m) => {
            const on = carried.some((x) => x.id === m.id);
            const lv = moveLv(life, m.id);
            const xp = moveXp(life, m.id);
            const next = MOVE_LEVELS[Math.min(9, lv)];
            return (
              <li key={m.id} className={`${on ? "on" : ""} ${swapIn === m.id ? "swapping" : ""}`}>
                <button
                  className="life-moves-toggle"
                  aria-pressed={on}
                  aria-label={`Carry ${m.name}`}
                  onClick={() => toggle(m.id)}
                  title={on ? "Stop carrying it" : full ? "Every slot is full: pick it, then the move it replaces" : "Carry it"}
                >
                  <span lang="ja" aria-hidden>
                    {m.jp}
                  </span>
                </button>
                <div>
                  <b>{m.name}</b> <span className="faint">{SCHOOL_NAME[m.school].name}</span>
                  <span className="life-moves-lv">{lv >= 10 ? "Awakened 覚醒" : `Mastery ${lv} (${xp}/${next})`}</span>
                  <p className="faint">{moveLine(m)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The world map: towns and wild places, roads, and what you can do at the one you pick. */
export function MapTab(props: { life: Life; w: World; onAct: (id: string) => void }) {
  const { life, w } = props;
  const spots = mapOf(w.id);
  const roads = roadsOf(w.id);
  const views = useMemo(() => actions(life), [life]);
  const [sel, setSel] = useState<string>(spots.find((s) => s.place === life.place)?.id ?? spots[0].id);
  const s = spots.find((x) => x.id === sel) ?? spots[0];
  const here = (x: Spot) => x.place === life.place;
  const hidden = (x: Spot) => x.kind === "town" && !views.some((v) => v.id === `travel:${x.place}`) && !here(x);
  const acts: ActionView[] = s.place ? views.filter((v) => v.id === `travel:${s.place}`) : views.filter((v) => v.id === `spot:explore:${s.id}` || v.id === `spot:hunt:${s.id}`);
  return (
    <div className="life-atlas-tab">
      <div className="life-atlas">
        <svg viewBox="0 0 100 100" role="img" aria-label={`Map of ${w.name}`}>
          <rect x="0" y="0" width="100" height="100" className="life-atlas-paper" />
          {roads.map(([a, b2]) => {
            const p = spots.find((x) => x.id === a)!;
            const q = spots.find((x) => x.id === b2)!;
            return <line key={`${a}|${b2}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className="life-atlas-road" />;
          })}
          {spots.map((x) => (
            <g key={x.id} className={`life-atlas-spot kind-${x.kind} d${x.danger} ${x.id === sel ? "sel" : ""} ${here(x) ? "here" : ""} ${hidden(x) ? "hidden" : ""}`} transform={`translate(${x.x} ${x.y})`} onClick={() => setSel(x.id)} role="button" tabIndex={0} aria-label={`${hidden(x) ? "A place you haven't found" : x.name}${here(x) ? " (you're here)" : ""}`} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSel(x.id)}>
              {/* A wider ring you can't see, so the dot and its name are easy to hit. */}
              <circle className="life-atlas-hit" r={5.2} cy={-1.2} />
              {x.kind === "town" ? <rect x="-2.6" y="-2.6" width="5.2" height="5.2" rx="0.8" /> : <circle r={1.6 + x.danger * 0.35} />}
              <text y={x.kind === "town" ? -4 : -3.4 - x.danger * 0.35} textAnchor="middle">
                {hidden(x) ? "?" : x.name.replace(/^The /, "")}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <div className="life-atlas-side">
        <h3>{hidden(s) ? "Somewhere you haven't found" : s.name}</h3>
        <p className="faint">
          {s.kind === "town" ? "Town" : `Danger ${s.danger} of 6 · ${TERRAIN[s.terrain]?.name ?? s.terrain}`}
          {here(s) ? " · you're here" : ""}
        </p>
        {!hidden(s) && <p>{s.blurb}</p>}
        {s.kind !== "town" && TERRAIN[s.terrain] && <p className="faint">In a fight: {TERRAIN[s.terrain].note}</p>}
        {s.finds?.length ? <p className="faint">Moves found here: {s.finds.map((id) => moveDef(id)?.name ?? movesName(id)).join(", ")}.</p> : null}
        <div className="life-actions">
          {acts.map((a) => (
            <button key={a.id} className="btn" disabled={a.can !== true} title={a.can === true ? a.blurb : a.can} onClick={() => props.onAct(a.id)}>
              {a.label}
              {a.cost ? <span className="faint"> · {a.cost} AP</span> : null}
            </button>
          ))}
          {acts.length === 0 && here(s) && <p className="faint">You're here. The World tab has what this town offers.</p>}
        </div>
      </div>
      <Office life={life} w={w} views={views} onAct={props.onAct} />
      <Ranking w={w} />
    </div>
  );
}

/** This world's mission office: your rank, the board, the trial. */
function Office(props: { life: Life; w: World; views: ActionView[]; onAct: (id: string) => void }) {
  const { life, w, views } = props;
  const o = OFFICES[w.id];
  const r = life.office?.[w.id] ?? { rank: 0, points: 0, done: 0, failed: 0 };
  const vc = viewCtx(life, w);
  const board = boardOf(vc);
  const next = r.rank + 1 < MISSION_RANKS.length ? r.rank + 1 : -1;
  const need = next > 0 ? trialNeedAt(tier(life, w), next) : 0;
  const trial = views.find((v) => v.id === "mission:trial");
  return (
    <section className="life-office" aria-label="Mission office">
      <header>
        <span className="life-office-rank" title="Your rank in this office">
          {MISSION_RANKS[r.rank]}
        </span>
        <div>
          <h3>
            {o.name} <span lang="ja">{o.jp}</span>
          </h3>
          <p className="faint">
            Rank {MISSION_RANKS[r.rank]} {o.member} · {r.points} points · {r.done} done, {r.failed} failed
            {next > 0 ? ` · rank ${MISSION_RANKS[next]} trial at ${need}` : " · the top rank"}
            {next > 0 && need < RANK_NEED[next] ? " (half: your deeds outgrew your rank)" : ""}
            {r.chains ? ` · ${r.chains} ${r.chains === 1 ? "lead" : "leads"} seen to the end` : ""}
          </p>
        </div>
      </header>
      {next > 0 && (
        <div className="life-bar-track" role="meter" aria-label="Points to the next rank trial" aria-valuemin={0} aria-valuemax={need} aria-valuenow={r.points}>
          <div className="life-bar-fill power" style={{ width: `${Math.min(100, (r.points / need) * 100)}%` }} />
        </div>
      )}
      {/* Since 0.29: what each rank brings, the ones you have marked. */}
      <ol className="life-office-perks" aria-label="What each rank brings">
        {RANK_PERKS.map((p, i) =>
          i === 0 ? null : (
            <li key={i} className={i <= r.rank ? "have" : i === next ? "next" : ""}>
              <b>{MISSION_RANKS[i]}</b> {p}
              {i === 4 || i === 6 ? ` (${STIPEND[i]} ${w.currency} a year)` : ""}
            </li>
          ),
        )}
      </ol>
      {r.chain && (
        <p className="life-office-lead" role="note">
          <span lang="ja" aria-hidden>
            糸
          </span>{" "}
          A lead: step {r.chain.step} of {CHAIN_STEPS} to {r.chain.boss}. It started with "{r.chain.from}". Fail a step before the last and the trail goes cold.
        </p>
      )}
      <ul className="life-office-board">
        {board.map((m) => {
          const v = views.find((x) => x.id === `mission:${m.id}`);
          return (
            <li key={m.id}>
              <span className={`life-office-tag r${m.rank} ${m.chain ? "lead" : ""}`}>{m.chain ? "糸" : MISSION_RANKS[m.rank]}</span>
              <div>
                <b>{m.title}</b>
                <p className="faint">
                  {m.blurb} {m.pay} {w.currency}, {m.points} points.
                </p>
              </div>
              <button className="btn small" disabled={v?.can !== true} title={v?.can === true ? `Take it (${v.cost} AP)` : (v?.can ?? "")} onClick={() => props.onAct(`mission:${m.id}`)}>
                {v?.can === "Done this year" ? "Done" : "Take"}
              </button>
            </li>
          );
        })}
      </ul>
      {trial && (
        <button className="btn primary" disabled={trial.can !== true} title={trial.can === true ? trial.blurb : trial.can} onClick={() => props.onAct("mission:trial")}>
          {trial.label}
        </button>
      )}
    </section>
  );
}

/** Every world and far realm by power. */
function Ranking(props: { w: World }) {
  const rows = powerTable();
  return (
    <section className="life-ranking" aria-label="Worlds by power">
      <h3>
        Worlds by power <span lang="ja">番付</span>
      </h3>
      <p className="faint">The most a world's own can reach on the universal ladder. The Far Reaches start where the worlds end.</p>
      <ol>
        {rows.map((x) => (
          <li key={x.id} className={`${x.far ? "far" : ""} ${x.id === props.w.id ? "here" : ""}`}>
            <span>{x.far ? x.name : world(x.id as World["id"]).name}</span>
            <b>{x.rank}</b>
            <span className="faint">{x.power.toLocaleString("en-GB")}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The Far Reaches, on the Crossroads tab: realms in order, and their Legends. */
export function FarReaches(props: { life: Life; onAct: (id: string) => void }) {
  const { life } = props;
  const views = useMemo(() => actions(life), [life]);
  const far = life.far ?? { realms: [], met: [] };
  return (
    <section className="life-far" aria-label="The Far Reaches">
      <h3>
        The Far Reaches <span lang="ja">彼方</span>
      </h3>
      <p className="faint">Six realms past the gods, each a far school: time, space and weight, endings, unmaking and hunger, the stars, and the margin. Beat a Legend to take a move; ask and some will teach.</p>
      <ol className="life-far-realms">
        {FAR_REALMS.map((r) => {
          const inside = far.realms.includes(r.id);
          const go = views.find((v) => v.id === `reach:enter:${r.id}`);
          return (
            <li key={r.id} className={inside ? "in" : ""}>
              <header>
                <span lang="ja" className="life-far-jp">
                  {r.jp}
                </span>
                <div>
                  <b>{r.name}</b>
                  <span className="faint">
                    {" "}
                    · {r.school} · from {r.floor.toLocaleString("en-GB")}
                  </span>
                </div>
                {!inside && go && (
                  <button className="btn small" disabled={go.can !== true} title={go.can === true ? go.blurb : go.can} onClick={() => props.onAct(go.id)}>
                    Go
                  </button>
                )}
              </header>
              {inside && (
                <ul>
                  {LEGENDS.filter((g) => g.realm === r.id).map((g) => {
                    const face = views.find((v) => v.id === `legend:face:${g.id}`);
                    const learn = views.find((v) => v.id === `legend:learn:${g.id}`);
                    return (
                      <li key={g.id}>
                        <div>
                          <b>
                            {g.name}, {g.title}
                          </b>
                          {life.flags[`legend:${g.id}`] ? <span className="chip good">Beaten</span> : null}
                          <p className="faint">{g.blurb}</p>
                          <StyleChip style={g.style} />
                          <p className="faint">Moves: {g.moves.map((m) => moveDef(m)?.name ?? m).join(", ")}</p>
                        </div>
                        <div className="row-actions">
                          {face && (
                            <button className="btn small" disabled={face.can !== true} title={face.can === true ? face.blurb : face.can} onClick={() => props.onAct(face.id)}>
                              Face (2 AP)
                            </button>
                          )}
                          {learn && (
                            <button className="btn small" disabled={learn.can !== true} title={learn.can === true ? learn.blurb : learn.can} onClick={() => props.onAct(learn.id)}>
                              Ask to learn
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Numbers for a playtest report: what happened this life, with no story text. */
/** Since 0.36: the world's wall and how far the life got with it, the regimens, the tome's pages and the element spells known. */
function wallLine(l: Life, w: World): string {
  const x = wallOf(l.world);
  const regs = regimensOf(l.world).map((r) => `${r.id} ${sessions(l, r.id)} (${milestoneOf(l, r.id)}/3)`).join(", ");
  const tome = tomeAttr(l);
  const wallText = x ? `wall at ${x.at}, ${pastWall(l) ? "past it" : `not past (tier ${tier(l, w)}, cap ${tierCap(l)})`}, tried ${l.flags.wallTries ?? 0}` : "no wall";
  const tomeText = tome ? `; tome ${tome} (${writtenPages(l).length} spells written, bound ${l.tomeBound ? l.tomeBound.join(", ") || "none" : "best"})` : "";
  return `Wall: ${wallText}; regimens: ${regs || "none"}${tomeText}; element spells known: ${elementSpellsKnown(l).length}`;
}

/** Since 0.37: the world's underworld and heaven (floors of 3), its outer god, and the count toward the crown. */
function realmLine(l: Life): string {
  const ever = everUnmade(l);
  return `Below & above: underworld ${floorsOf(l, l.world, "under")}/3, heaven ${floorsOf(l, l.world, "heaven")}/3, floors in all ${floorsBeaten(l)} (×${realmMult(l).toFixed(2)}); outer god ${outerBeaten(l, l.world) ? "beaten" : "not beaten"}; worlds unmade toward the crown ${ever.length} of ${WORLDS.length}${ever.length ? ` (${ever.join(", ")})` : ""}; God of All Worlds: ${l.flags.allGod ? "yes" : "no"}`;
}

export function playtestNotes(life: Life, graves: { age: number; cause: string; world: string }[], soul?: { shelf: number; embers: number; crest?: string; race?: boolean; threadsEver?: number; castEver?: number; bookEver?: number }): string {
  const w = world(life.world);
  const l = life;
  const office = Object.entries(l.office ?? {})
    .map(([id, r]) => `${id} rank ${MISSION_RANKS[r!.rank]} (${r!.points} pts, ${r!.done} done, ${r!.failed} failed)`)
    .join("; ");
  const xp = Object.entries(l.moves?.xp ?? {}).sort((a, b) => b[1] - a[1]);
  // Since 0.29: every move by uses (spells included), not just the top eight.
  const used = xp.map(([id, n]) => `${id} ×${n}`).join(", ");
  const known = knownMoves(l, w);
  const carried = loadout(l, w).map((m) => m.id);
  const gods = (k: string) => GODS.filter((g) => l.flags[`${k}:${g.id}`]).map((g) => g.id);
  const admin = ["god", "godhand", "spun"].filter((k) => l.flags[k]).map((k) => `${k} ${l.flags[k]}`);
  const office0 = Object.values(l.office ?? {}).reduce((n, r) => n + (r?.chains ?? 0), 0);
  return [
    `Kakusei Life playtest notes`,
    `App: Kakusei ${typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "?"}`,
    // Since 0.33 years lived are counted apart from the age (a new body on the Vessel road resets the age).
    `Life: age ${l.age} (${livedText(l)}), ${l.alive ? "alive" : `dead (${l.cause ?? "?"})`}, world ${w.id}, generation ${l.generation}, manual fights ${l.flags.manual === 1 ? "on" : "off"}`,
    `Admin: ${admin.length ? admin.join(", ") : "not used"}`,
    `Undying roads: ${l.undying?.roads.join(", ") || "none walked to the end"}`,
    `Gods slain: ${gods("slain").join(", ") || "none"}; gods yielded: ${gods("yielded").join(", ") || "none"}; grimoires: ${l.abilities.filter((a) => GODS.some((g) => g.grimoire === a.id)).map((a) => `${a.id} lv ${a.lv}`).join(", ") || "none"}`,
    `Curses on you: ${(l.curses ?? []).map((x) => `${x.id} (${x.left} y left, ${x.tries} tries)`).join(", ") || "none"}; ended: ${(l.cursesEnded ?? []).map((x) => `${x.id} ${x.how}`).join(", ") || "none"}`,
    `Fights: ${l.wins} won, ${l.losses} lost; forged ${l.flags.forged ?? 0}; feast ×${(l.flags.feast ?? 1).toFixed(2)}; hunts ${l.flags.hunts ?? 0}`,
    `Beaten by: ${(l.lostTo ?? []).map((x) => `${x.foe} at ${x.age}`).join("; ") || "nobody yet"}`,
    `Moves: ${known.length} known (${l.moves?.learned.length ?? 0} learned), ${carried.length}/${slotsOf(l)} carried (${carried.join(", ") || "none"}); sets kept: ${(l.moves?.sets ?? []).filter((x) => x.ids.length).length}`,
    `Move uses: ${used || "none"}`,
    `Missions: ${office || "none"}; leads seen to the end: ${office0}`,
    // Since 0.30: the order, the bloodline, the tome's pages and the towns' own doings.
    `Order: ${l.order ? `${l.order.id} rank ${l.order.rank + 1} of 5 (${l.order.merit} merit)` : "none"}; bloodline: ${l.line ? `${l.line.id} stage ${l.line.stage} of 3 (${l.line.wins} hard win${l.line.wins === 1 ? "" : "s"})` : "none"}; tome pages: ${l.flags.tomePages ?? 0}; knight exams sat: ${l.flags.examsSat ?? 0}; town doings: ${Object.keys(l.flags).filter((k) => k.startsWith("town:")).length}`,
    // Since 0.31: the shelf and the stall's new unlocks, as counts.
    scenesLine(l, soul?.threadsEver),
    ...(soul ? [`Shelf: ${soul.shelf} of 5 set aside; embers held: ${soul.embers}${l.flags.ember ? `, this life's ${l.flags.emberBurnt ? "burnt" : "unburnt"}` : ", none carried"}; crest: ${soul.crest ?? "plain"}; people chosen: ${soul.race ? "can" : "can't"}`] : []),
    `Far Reaches: ${(l.far?.realms ?? []).join(", ") || "none"}; legends beaten: ${LEGENDS.filter((g) => l.flags[`legend:${g.id}`]).length}`,
    `Breakthroughs ${l.flags.breaks ?? 0}, surges ${l.flags.surges ?? 0}, best tier ${l.best.tier}`,
    // Since 0.36: the wall, the world's own regimens, the tome and the element spells.
    wallLine(l, w),
    // Since 0.37: below, above and outside.
    realmLine(l),
    // Since 0.38: the cast of forty.
    castLine(l, soul?.castEver),
    // Since 0.39: schools, trials, secret arts and the Skill Book, as counts.
    schoolsLine(l, soul?.bookEver),
    // Since 0.40: the dock (action ids only, as the rest of the notes).
    dockLine(l),
    // Since 0.33: the run report, the rest of what the run did (ids and counts only).
    ...runReport(l),
    `Recent deaths: ${graves
      .slice(0, 5)
      .map((g) => `${g.world} age ${g.age}${g.cause ? ` (${g.cause})` : ""}`)
      .join("; ") || "none"}`,
  ].join("\n");
}

/** The 0.32 scenes in the playtest notes: how many came up, of which kind, the cast known, the pace. Ids and counts only. */
/** Since 0.38: the cast of forty met in this life, how they came, their fates, and the soul's count of all 400. */
function castLine(l: Life, ever?: number): string {
  const met = metThisLife(l);
  const here = rosterOf(l.world).filter((m) => met.includes(m.id)).length;
  const known = l.people.filter((p) => p.cast && castMember(p.cast));
  const roles = (["friend", "rival", "mentor", "follower"] as const).map((r) => `${r} ${known.filter((p) => p.role === r).length}`).join(", ");
  const fates = Object.keys(l.flags).filter((k) => k.startsWith("fate:")).length;
  const saved = Object.keys(l.flags).filter((k) => k.startsWith("saved:")).length;
  return `Cast of forty: met ${here} of 40 here (${known.length} of the new cast as people: ${roles}); fates come ${fates}, stood through ${saved}${ever !== undefined ? `; soul has met ${ever} of ${CAST40.length + 30}` : ""}`;
}

/** Since 0.40: what's on the dock: pins, the last action (Again) and the action watched, by id. */
function dockLine(l: Life): string {
  const d = dockOf(l);
  return `Dock (0.40): ${d.pins.length} of ${PIN_MAX} pinned${d.pins.length ? ` (${d.pins.join(", ")})` : ""}; Again ${d.last ?? "none yet"}; watching ${d.watch ?? "nothing"}`;
}

/** Since 0.39: how far this life has gone in the schools of its world, and the soul's count in the Skill Book. Counts only. */
function schoolsLine(l: Life, ever?: number): string {
  const s = schoolSummary(l);
  const here = activeSchools(l);
  const last = here.filter((x) => heldStep(l, x) === STEPS - 1).length;
  return `Schools (流): in ${here.length} of ${schoolRoom(l)} you can keep (${s.joined} joined this life); trials passed ${s.steps}; highest step ${s.top} of ${STEPS}; last steps held ${last}; secret arts held ${s.secrets}${ever !== undefined ? `; Skill Book: soul has held ${ever} of ${ABILITIES.length}` : ""}`;
}

function scenesLine(l: Life, ever?: number): string {
  const seen = threadsSeen(l.flags);
  const by = THREAD_KINDS.map((k) => `${k.id} ${seen.filter((id) => THREADS.find((t) => t.id === id)?.kind === k.id).length}`).join(", ");
  const cast = l.people.filter((p) => p.cast).length;
  const pace = PACES.find((p) => p.id === (l.flags.threadPace ?? PACE_DEFAULT))?.name ?? "Usual";
  return `Scenes: ${seen.length} this life (${by}); cast known ${cast}; pace ${pace}${ever !== undefined ? `; soul has met ${ever} of ${THREADS.length}` : ""}`;
}
