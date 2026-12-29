// Kakusei Life 0.31 UI: the game menu, the shelf of lives set aside, the broadsheet and dev mode.
import { useState } from "react";
import { Modal } from "../components/Modal";
import { ago } from "../format";
import type { ShelfEntry } from "../types";
import type { Life, World, WorldId } from "../life/core";
import { NEWS } from "../life/codex";
import { actions, rating, tier, tierName, world, WORLDS } from "../life/engine";
import type { Legacy } from "../life/legacy";
import { knownMoves, loadout } from "../life/moves";
import { PACES, PACE_DEFAULT, threadsSeen } from "../life/threads";
import { PaceSetting } from "./LifeV32";
import { hasChallenge } from "../life/challenges";

/** Iron Soul (since 0.33): a life that can't go back can't be set aside, copied or swapped out. */
const IRON = "Iron Soul: this life can't be set aside, copied or swapped out";

/** How many lives the shelf holds (as `life.rs` says). */
export const SHELF_MAX = 5;

const version = () => (typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "?");
const worldName = (id: string) => (WORLDS.some((w) => w.id === id) ? world(id as WorldId).name : id);
const worldJp = (id: string) => (WORLDS.some((w) => w.id === id) ? world(id as WorldId).jp[0] : "?");

// ------------------------------------------------------------------ the shelf

/** The lives set aside, each to take up again or remove for good (removing asks first). */
export function ShelfList(props: { shelf: ShelfEntry[]; playing: Life | null; busy: boolean; onTakeUp: (n: number) => void; onRemove: (n: number) => void }) {
  const [removing, setRemoving] = useState<number | null>(null);
  if (!props.shelf.length) return <p className="faint">No lives on the shelf. Set one aside from the menu to play another and come back to it.</p>;
  return (
    <ul className="life-shelf">
      {props.shelf.map((e) => (
        <li key={e.n} className="life-shelf-row">
          <span className="life-sigil" lang="ja" aria-hidden>
            {worldJp(e.world)}
          </span>
          <div className="life-shelf-who">
            <strong>
              {e.name} {e.family}
            </strong>
            <span className="faint">
              {worldName(e.world)} · {e.alive ? `age ${e.age}` : `died at ${e.age}`}
              {e.generation > 1 ? ` · generation ${e.generation}` : ""} · set aside {ago(e.kept)}
            </span>
          </div>
          {removing === e.n ? (
            <div className="life-shelf-confirm" role="group" aria-label={`Remove ${e.name} ${e.family}`}>
              <span>
                Remove {e.name} for good? This can't be undone, and the life isn't put in the graveyard.
              </span>
              <button className="btn" onClick={() => setRemoving(null)}>
                Keep it
              </button>
              <button
                className="btn danger"
                disabled={props.busy}
                onClick={() => {
                  setRemoving(null);
                  props.onRemove(e.n);
                }}
              >
                Remove for good
              </button>
            </div>
          ) : (
            <div className="life-shelf-do">
              <button
                className="btn primary"
                disabled={props.busy || (!!props.playing && hasChallenge(props.playing, "ironsoul"))}
                title={props.playing ? (hasChallenge(props.playing, "ironsoul") ? IRON : `${props.playing.name} ${props.playing.family} goes on the shelf in its place`) : undefined}
                onClick={() => props.onTakeUp(e.n)}
              >
                {props.playing ? "Swap in" : "Take up"}
              </button>
              <button className="btn" disabled={props.busy} onClick={() => setRemoving(e.n)}>
                Remove
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------------ the menu

export interface MenuProps {
  life: Life | null;
  shelf: ShelfEntry[];
  busy: boolean;
  details: boolean;
  dev: boolean;
  /** How often the 0.32 scenes come (threads.ts PACES). */
  pace: number;
  onDetails: (on: boolean) => void;
  onDev: (on: boolean) => void;
  onPace: (n: number) => void;
  onClose: () => void;
  onSetAside: () => void;
  onTakeUp: (n: number) => void;
  onRemove: (n: number) => void;
  onExport: () => void;
  onImport: () => void;
  onNotes: () => void;
  /** Copies this life's birth code (since 0.35.2). */
  onCode: () => void;
  onNew: () => void;
  onBroadsheet: () => void;
}

/** Everything about the game in one place: Menu on the Life page, or Esc. */
export function GameMenu(props: MenuProps) {
  const { life, shelf } = props;
  const full = shelf.length >= SHELF_MAX;
  return (
    <Modal
      title="Menu"
      wide
      className="life-menu"
      busy={props.busy}
      onClose={props.onClose}
      footer={
        <button className="btn primary" onClick={props.onClose} data-autofocus>
          Back to the game
        </button>
      }
    >
      <div className="life-menu-grid">
        <section className="life-menu-part" aria-labelledby="menu-life">
          <h3 id="menu-life">
            <span lang="ja" aria-hidden>
              此生
            </span>{" "}
            This life
          </h3>
          {life ? (
            <>
              <p className="faint">
                {life.name} {life.family} · {worldName(life.world)} · {life.alive ? `age ${life.age}` : `died at ${life.age}`}
              </p>
              <div className="life-menu-buttons">
                <button
                  className="btn"
                  disabled={props.busy || full || hasChallenge(life, "ironsoul")}
                  title={hasChallenge(life, "ironsoul") ? IRON : full ? `The shelf is full (${SHELF_MAX} lives): remove one first` : undefined}
                  onClick={props.onSetAside}
                >
                  Set aside on the shelf
                </button>
                <button className="btn" disabled={props.busy || hasChallenge(life, "ironsoul")} title={hasChallenge(life, "ironsoul") ? IRON : undefined} onClick={props.onExport}>
                  Copy to a file
                </button>
                <button className="btn" onClick={props.onNotes}>
                  Copy playtest notes
                </button>
                <button className="btn" title="A short code for this world, year, history and challenges, for a friend to be born into the same world with their own spin" onClick={props.onCode}>
                  <span lang="ja">縁</span> Birth code
                </button>
                <button className="btn danger" disabled={props.busy} onClick={props.onNew}>
                  New life
                </button>
              </div>
              <p className="faint small">
                Set aside keeps this life as it is and starts you at a new birth; take it up again any time. A file copy is a .kakusei-life file you can bring in
                on another PC.
              </p>
            </>
          ) : (
            <p className="faint">No life being played: you're at a birth.</p>
          )}
        </section>

        <section className="life-menu-part" aria-labelledby="menu-shelf">
          <h3 id="menu-shelf">
            <span lang="ja" aria-hidden>
              棚
            </span>{" "}
            The shelf ({shelf.length} of {SHELF_MAX})
          </h3>
          <ShelfList shelf={shelf} playing={life?.alive ? life : null} busy={props.busy} onTakeUp={props.onTakeUp} onRemove={props.onRemove} />
          <div className="life-menu-buttons">
            <button className="btn" disabled={props.busy || full} title={full ? `The shelf is full (${SHELF_MAX} lives): remove one first` : undefined} onClick={props.onImport}>
              Bring in a life file
            </button>
          </div>
        </section>

        <section className="life-menu-part" aria-labelledby="menu-news">
          <h3 id="menu-news">
            <span lang="ja" aria-hidden>
              新報
            </span>{" "}
            News
          </h3>
          <p className="faint">What each update added, as a broadsheet, with where to find it.</p>
          <div className="life-menu-buttons">
            <button className="btn" onClick={props.onBroadsheet}>
              Read the broadsheet
            </button>
          </div>
        </section>

        <section className="life-menu-part" aria-labelledby="menu-settings">
          <h3 id="menu-settings">
            <span lang="ja" aria-hidden>
              設定
            </span>{" "}
            Settings
          </h3>
          <label className="check">
            <input type="checkbox" checked={props.details} onChange={(e) => props.onDetails(e.target.checked)} /> Show what each action does under its name
          </label>
          <label className="check">
            <input type="checkbox" checked={props.dev} onChange={(e) => props.onDev(e.target.checked)} /> Dev mode: show the numbers behind the game
          </label>
          <p className="faint small">Dev mode only reads: it shows numbers and action ids, and changes nothing in a life. It's kept on this PC.</p>
          <PaceSetting pace={props.pace} onPace={props.onPace} />
        </section>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ the broadsheet

/** Where each update's news can be found on the Life page (tab ids), newest first. */
const WHERE: Record<string, { tab: string; label: string }[]> = {
  "new:0.40": [{ tab: "train", label: "Train tab (pin 留, watch 待)" }],
  "new:0.39": [
    { tab: "train", label: "Train tab (Schools)" },
    { tab: "skills", label: "Skills tab (Skill Book)" },
  ],
  "new:0.38": [{ tab: "people", label: "People tab (The cast)" }],
  "new:0.35.2": [
    { tab: "menu", label: "Menu (Birth code)" },
    { tab: "skills", label: "Skills tab" },
  ],
  "new:0.34": [
    { tab: "undying", label: "Undying tab (Seals, the Last Hour)" },
    { tab: "path", label: "Path tab (Becomings)" },
    { tab: "skills", label: "Skills tab" },
  ],
  "new:0.33": [
    { tab: "gods", label: "Gods tab (Reckoning)" },
    { tab: "people", label: "People tab (Take in a child)" },
    { tab: "menu", label: "Menu (Copy playtest notes)" },
  ],
  "new:0.32": [
    { tab: "menu", label: "Menu (Settings)" },
    { tab: "soul", label: "Soul tab (Scenes met)" },
  ],
  "new:0.31": [
    { tab: "menu", label: "Menu" },
    { tab: "soul", label: "Soul tab (the stall)" },
  ],
  "new:0.30": [
    { tab: "world", label: "World tab" },
    { tab: "path", label: "Path tab" },
    { tab: "powers", label: "Powers tab" },
    { tab: "fight", label: "Fight tab" },
  ],
  "new:0.29": [
    { tab: "gods", label: "Gods tab (Curses)" },
    { tab: "fight", label: "Fight tab" },
    { tab: "map", label: "Map tab" },
  ],
  "new:0.28": [
    { tab: "people", label: "People tab" },
    { tab: "chronicle", label: "Chronicle tab" },
  ],
  "new:0.27": [
    { tab: "fight", label: "Fight tab" },
    { tab: "map", label: "Map tab" },
    { tab: "crossroads", label: "Crossroads tab" },
  ],
  "new:0.25": [{ tab: "undying", label: "Undying tab" }],
  "new:0.24": [{ tab: "gods", label: "Gods tab" }],
  "new:0.20": [{ tab: "soul", label: "Soul tab" }],
};

const headline = (title: string) => {
  const t = title.replace(/^[\d.]+:\s*/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const edition = (id: string) => id.replace(/^new:/, "");

/** The update log as a special edition: the newest update as the lead, the rest in columns. */
export function Broadsheet(props: { onClose: () => void; onGo: (tab: string) => void; onRead: (id: string) => void }) {
  const [lead, ...rest] = NEWS;
  const where = (id: string) =>
    (WHERE[id] ?? []).length > 0 && (
      <p className="life-paper-where">
        <span>Where to find it:</span>
        {WHERE[id].map((x) => (
          <button key={x.tab} className="life-paper-link" onClick={() => props.onGo(x.tab)}>
            {x.label}
          </button>
        ))}
      </p>
    );
  return (
    <Modal
      title="The Kakusei Broadsheet"
      wide
      className="life-paper"
      onClose={props.onClose}
      footer={
        <button className="btn primary" onClick={props.onClose} data-autofocus>
          Fold it up
        </button>
      }
    >
      <header className="life-paper-mast">
        <span className="life-paper-jp" lang="ja" aria-hidden>
          覚醒新報
        </span>
        <span className="life-paper-line">
          Special edition · Kakusei {version()} · {NEWS.length} updates in print
        </span>
      </header>
      <article className="life-paper-lead" aria-labelledby="paper-lead">
        <span className="life-paper-kicker">No. {edition(lead.id)} · Newest</span>
        <h3 id="paper-lead">{headline(lead.title)}</h3>
        <div className="life-paper-cols">
          {lead.body.map((b, i) => (
            <p key={i}>{b}</p>
          ))}
        </div>
        {where(lead.id)}
        <button className="life-paper-link" onClick={() => props.onRead(lead.id)}>
          Read it in the Codex
        </button>
      </article>
      <div className="life-paper-rest">
        {rest.map((e) => (
          <article key={e.id} className="life-paper-item" aria-labelledby={`paper-${e.id}`}>
            <span className="life-paper-kicker">No. {edition(e.id)}</span>
            <h4 id={`paper-${e.id}`}>{headline(e.title)}</h4>
            <p>{e.body[0]}</p>
            {where(e.id)}
            <button className="life-paper-link" onClick={() => props.onRead(e.id)}>
              More in the Codex ({e.body.length} {e.body.length === 1 ? "item" : "items"})
            </button>
          </article>
        ))}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ dev mode

/** The numbers behind the game, read-only: shown under the sheet while dev mode is on. */
export function DevPanel(props: { life: Life; w: World; legacy: Legacy; shelf: number; onCopy: (json: string) => void }) {
  const { life: l, w } = props;
  const all = actions(l);
  const can = all.filter((a) => a.can === true).length;
  const json = JSON.stringify(l);
  const r = rating(l, w);
  const t = tier(l, w);
  const rows: [string, string][] = [
    ["App", `Kakusei ${version()}`],
    ["Life id", l.id],
    ["Dice state", String(l.rng)],
    ["World", `${w.id} (${w.name})`],
    ["Age, year", `${l.age}, ${l.birthYear + l.age}`],
    ["Rating", `${Math.round(r * 10) / 10}`],
    ["Rank", `${t} (${tierName(w, t)})`],
    ["Points", `${l.ap} action, ${l.sp ?? 0} social`],
    ["Actions", `${can} of ${all.length} open`],
    ["Moves", `${loadout(l, w).length} carried, ${knownMoves(l, w).length} known`],
    ["Fight", l.battle ? `turn ${l.battle.turn} of ${l.battle.max}, ${l.battle.f.length} fighting, ${l.battle.waves.length} still to come` : "none"],
    ["Waiting on", l.pending ? `event ${l.pending.event}` : l.spoils ? "spoils" : "nothing"],
    ["Flags", String(Object.keys(l.flags).length)],
    ["Story lines", String(l.log.length)],
    ["Save size", `${(new TextEncoder().encode(json).length / 1024).toFixed(1)} KiB`],
    ["Soul", `${props.legacy.points} points, ${props.legacy.lives} lives, ${props.legacy.embers ?? 0} embers`],
    ["Shelf", `${props.shelf} of ${SHELF_MAX}`],
    ["Scenes", `${threadsSeen(l.flags).length} met this life, pace ${PACES.find((p) => p.id === (l.flags.threadPace ?? PACE_DEFAULT))?.name ?? "Usual"}`],
  ];
  return (
    <section className="card life-dev-panel" aria-label="Dev mode">
      <h3>
        Dev mode <span className="faint">reads only</span>
      </h3>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="faint small">Each action shows its id. Copy save JSON puts this life's whole save on your clipboard, story included; nothing is sent anywhere.</p>
      <button className="btn" onClick={() => props.onCopy(JSON.stringify(l, null, 2))}>
        Copy save JSON
      </button>
    </section>
  );
}
