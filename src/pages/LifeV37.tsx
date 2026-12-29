// Kakusei Life 0.37 UI: the Gods tab's "Below & above" view.
// - Your world's underworld, drawn going down: its gate, three floors with their keepers, the floors you've taken lit.
// - Your world's heaven, drawn going up: three tiers, the karma it asks for, the tiers you've climbed lit.
// - The god outside your world: its seal, what it is, whether you've beaten it, and what that opens (unmaking from
//   the top rung).
// - The crown: a seal for every world, lit for each one this soul has unmade (life by life); all ten makes it the
//   God of All Worlds.
import type { Life } from "../life/core";
import { type ActionView } from "../life/engine";
import { everUnmade, floorsOf, HEAVEN_KARMA, outerBeaten, outerGodOf, REALM_AGE, REALM_TIER, realmMult, realmOfWorld, type RealmKind } from "../life/realms";
import { WORLDS } from "../life/worlds/index";

function Act(props: { a?: ActionView; onAct: (id: string) => void; children: React.ReactNode }) {
  const a = props.a;
  if (!a) return null;
  return (
    <button className="btn small" disabled={a.can !== true} title={a.can === true ? a.blurb : String(a.can)} aria-label={a.label} onClick={() => props.onAct(a.id)}>
      {props.children}
      {a.cost ? ` · ${a.cost} AP` : ""}
    </button>
  );
}

function RealmCard(props: { life: Life; kind: RealmKind; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, kind } = props;
  const r = realmOfWorld(life.world, kind);
  const n = floorsOf(life, life.world, kind);
  const a = props.all.find((x) => x.id === `realm:${kind}`);
  const word = kind === "under" ? "Floor" : "Tier";
  // The underworld is read going down, the heaven going up: floor 1 sits at the top below, tier 1 at the bottom above.
  const rows = r.floors.map((f, i) => ({ f, i }));
  const shown = kind === "under" ? rows : [...rows].reverse();
  return (
    <section className={`life-wrealm ${kind} ${n >= 3 ? "ruled" : ""}`} aria-label={r.name}>
      <h4>
        <span className="life-wrealm-seal" lang="ja" aria-hidden>
          {r.jp}
        </span>
        <span>
          {r.name}
          <small className="faint">
            {kind === "under" ? "Underworld" : "Heaven"} · {n >= 3 ? (kind === "under" ? "you rule it" : "you stand at its top") : `${n} of 3`}
          </small>
        </span>
      </h4>
      <p className="faint">{r.gate}</p>
      <ol className="life-wrealm-floors" aria-label={`${r.name}: ${word.toLowerCase()}s`}>
        {shown.map(({ f, i }) => (
          <li key={f.name} className={i < n ? "done" : i === n ? "next" : ""} aria-current={i === n ? "step" : undefined}>
            <span className="life-wrealm-n">{i + 1}</span>
            <span className="life-wrealm-floor">
              <strong>{f.name}</strong> <span lang="ja">{f.jp}</span>
              <span className="faint">
                {i < n ? "Taken from " : "Kept by "}
                {f.keeper}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {n < 3 && (
        <Act a={a} onAct={props.onAct}>
          {kind === "under" ? `Go down to floor ${n + 1}` : `Climb to tier ${n + 1}`}
        </Act>
      )}
    </section>
  );
}

/** The Gods tab's view of your own world's underworld, heaven and outer god, and the crown. */
export function WorldRealmsView(props: { life: Life; all: ActionView[]; onAct: (id: string) => void }) {
  const { life, all } = props;
  const g = outerGodOf(life.world);
  const beat = outerBeaten(life, life.world);
  const ever = new Set(everUnmade(life));
  const crowned = !!life.flags.allGod || life.abilities.some((a) => a.id === "god-of-all-worlds");
  const mult = realmMult(life);
  return (
    <div className="life-wrealms">
      <p className="sub">
        Every world has its own place below and its own place above, and the living can walk them: from age {REALM_AGE} and power {REALM_TIER}, once a year each.
        The heaven lets in only karma {HEAVEN_KARMA} or more. Each floor or tier you take is ×1.02 to your power for this life; ruling the underworld makes its trials
        easier if you ever fall there, and climbing the heaven raises you one level higher if you rise.
        {mult > 1 && <strong> Now: ×{mult.toFixed(2)}.</strong>}
      </p>
      <div className="life-wrealm-pair">
        <RealmCard life={life} kind="under" all={all} onAct={props.onAct} />
        <RealmCard life={life} kind="heaven" all={all} onAct={props.onAct} />
      </div>
      <section className={`life-outer ${beat ? "beaten" : ""}`} aria-label="The god outside">
        <h4>
          <span className="life-outer-seal" lang="ja" aria-hidden>
            {g.jp}
          </span>
          <span>
            {g.name.charAt(0).toUpperCase() + g.name.slice(1)}
            <small className="faint">The god outside your world · {beat ? "beaten" : "waiting past the wall"}</small>
          </span>
        </h4>
        <p className="faint">{g.blurb}</p>
        {beat ? (
          <p>You beat it. Your world can't hold you past its top rung now: you can unmake it from there (×1.1 to your power while you live).</p>
        ) : (
          <Act a={all.find((x) => x.id === "realm:outer")} onAct={props.onAct}>
            Face it
          </Act>
        )}
      </section>
      <section className={`life-crown ${crowned ? "crowned" : ""}`} aria-label="God of All Worlds">
        <h4>
          <span lang="ja" aria-hidden>
            皇
          </span>{" "}
          {crowned ? "You are the God of All Worlds" : `Worlds unmade: ${ever.size} of ${WORLDS.length}`}
        </h4>
        <p className="faint">
          {crowned
            ? "Every world came apart into you, and you made them all again. They remember: each new life is born with it."
            : "Your soul keeps count of every world it has ever unmade, life by life. Unmake the last and you become the God of All Worlds, and every world grows back at once."}
        </p>
        <ol className="life-crown-seals" aria-label="Worlds">
          {WORLDS.map((w) => (
            <li key={w.id} className={ever.has(w.id) || crowned ? "on" : ""} title={`${w.name}: ${ever.has(w.id) ? "unmade" : crowned ? "made again" : "not yet"}`}>
              <span lang="ja" aria-hidden>
                {w.jp}
              </span>
              <span className="sr-only">
                {w.name}: {ever.has(w.id) ? "unmade" : crowned ? "made again" : "not yet"}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
