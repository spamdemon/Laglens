// Kakusei Life: a life game across ten original worlds, each with its own power,
// training and 1000 years of history. The game runs here (src/life/); the life
// being played and the graveyard are kept by the Rust core (life.rs).
import { livedOf, livedText } from "../life/reckoning";
import { challengeDef } from "../life/challenges";
import { lifeCode } from "../life/en";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  lifeAbandon,
  lifeBury,
  lifeClearGraveyard,
  lifeExport,
  lifeGraveyard,
  lifeImport,
  lifeLegacyLoad,
  lifeLegacySave,
  lifeLoad,
  lifeSave,
  lifeSetAside,
  lifeShelf,
  lifeShelfRemove,
  lifeTakeUp,
} from "../api";
import { Modal } from "../components/Modal";
import { SENSES, SKILLS, WILLS, type FightReport, type Life, type LogLine, type Notice, type World, type WorldId } from "../life/core";
import {
  act,
  actions,
  ageUp,
  isSocial,
  freeLeft,
  freeSessions,
  choose,
  continueAs,
  eraOf,
  grave,
  longLocked,
  originOf,
  originsFor,
  raceOf,
  reading,
  reincarnate,
  roleName,
  setFocus,
  skipYears,
  techDef,
  tier,
  tierName,
  world,
  yearOf,
  WORLDS,
  type ActionView,
  type Result,
} from "../life/engine";
import { ago, errMsg } from "../format";
import { BodyPanel, CodexTab, CrossroadsTab, RankBadge, SkillsTab, StatusStrip, WorldTab } from "./LifeExtras";
import { abilityDef, strainers, strainOf } from "../life/skills";
import { teachNote } from "../life/teach";
import { soulCarry, upgrade } from "../life/systems";
import type { LifeGrave, ShelfEntry } from "../types";
import {
  afterBirth,
  bornInto,
  canChooseOrigin,
  canChoosePeople,
  canChooseYear,
  emptyLegacy,
  fixLegacy,
  opened,
  perksOf,
  pointsFor,
  settleLife,
  type Legacy,
} from "../life/legacy";
import { StartScreen } from "./LifeStart";
import { newFeats, settleSoulBook } from "../life/soulbook";
import { collection, FEAT_POINTS } from "../life/ambitions";
import { formsOf } from "../life/forms";
import { NAME_RARITY_NAME, nameGift, nameRarity } from "../life/names";
import { Afterlife, LifeRoad, PassDown, Shop, SoulTab } from "./LifeSoul";
import { AmbitionCard, ElementsPanel, FeatsPanel, NoticeCard, Timeline } from "./LifeV23";
import { threadsMet, ThreadsPanel, ThreadTag } from "./LifeV32";
import { PACES, PACE_DEFAULT } from "../life/threads";
import { AgeDock, GodsTab, IntruderBanner, JobsPanel } from "./LifeV24";
import { LingerChoice, UndyingTab } from "./LifeV25";
import { GodHand } from "./LifeAdmin";
import { GrowthCard } from "./LifeV26";
import { BattleView, FarReaches, MapTab, MovesPanel, playtestNotes, SpoilsView } from "./LifeV27";
import { Chronicle, EncounterView, PersonHeart } from "./LifeV28";
import { BloodlineCard, OrderHall, WorldTree } from "./LifeV30";
import { Broadsheet, DevPanel, GameMenu, ShelfList, SHELF_MAX } from "./LifeV31";
import { BecomingHall } from "./LifeV34";
import { GrimoirePanel, RegimenCards, SpellLadder, WallCard } from "./LifeV36";
import { CastRoster, castCounts } from "./LifeV38";
import { SchoolHall } from "./LifeV39";
import { ActionFinder, DockCtx, DockStrip, DockToggles, KeysHelp, useDockRow, useLifeKeys } from "./LifeV40";
import { dockOf, remember, toggleWatch, togglePin, viewOf, watchOpened } from "../life/dock";
import { useAdmin } from "../admin";
import { ghost, SPIRIT_NAME } from "../life/undying";
import { jobTitle } from "../life/jobs";
import { WILLS as WORLD_WILLS } from "../life/intrude";

type Tab = "story" | "chronicle" | "train" | "skills" | "powers" | "fight" | "world" | "map" | "crossroads" | "gods" | "undying" | "soul" | "people" | "path" | "codex" | "graveyard";
/** Each tab with a kanji of Kakusei's own choosing (shown, not read out: the label is the name). */
const TABS: { id: Tab; label: string; jp: string }[] = [
  { id: "story", label: "Story", jp: "語" },
  { id: "chronicle", label: "Chronicle", jp: "記" },
  { id: "train", label: "Train", jp: "鍛" },
  { id: "skills", label: "Skills", jp: "技" },
  { id: "powers", label: "Powers", jp: "力" },
  { id: "fight", label: "Fight", jp: "戦" },
  { id: "world", label: "World", jp: "界" },
  { id: "map", label: "Map", jp: "図" },
  { id: "crossroads", label: "Crossroads", jp: "辻" },
  { id: "gods", label: "Gods", jp: "神" },
  { id: "undying", label: "Undying", jp: "永" },
  { id: "soul", label: "Soul", jp: "魂" },
  { id: "people", label: "People", jp: "絆" },
  { id: "path", label: "Path", jp: "道" },
  { id: "codex", label: "Codex", jp: "鑑" },
  { id: "graveyard", label: "Graveyard", jp: "墓" },
];
/** The tabs a life has: after death only what can still be looked at; a Grudgebound has no body (no fighting for pay, no paths, no crossing worlds). */
const tabsOf = (life: Life) =>
  !life.alive
    ? TABS.filter((t) => ["story", "chronicle", "skills", "powers", "soul", "people", "codex", "graveyard"].includes(t.id))
    : ghost(life)
      ? TABS.filter((t) => ["story", "chronicle", "train", "skills", "powers", "undying", "soul", "people", "codex", "graveyard"].includes(t.id))
      : TABS;
const TAB_KEY = "kakusei.life.tab";
/** Turn-based fights on, once: new lives, and lives from before 0.27 (the Fight tab switches it off). */
const withTurns = (l: Life): Life => (l.flags.turns ? l : { ...l, flags: { ...l.flags, manual: 1, turns: 1 } });
/** Show every action's description under its name (off: names only, the description on hover). */
const DETAILS_KEY = "kakusei.life.details";
/** Dev mode (since 0.31): the numbers behind the game, read-only, kept on this PC. */
const DEV_KEY = "kakusei.life.dev";
/** How often the 0.32 scenes come (threads.ts PACES), kept on this PC and written into the life before each year. */
const PACE_KEY = "kakusei.life.threadPace";
const paceKept = () => {
  const n = Number(localStorage.getItem(PACE_KEY));
  return localStorage.getItem(PACE_KEY) !== null && PACES.some((p) => p.id === n) ? n : PACE_DEFAULT;
};
const keep = (key: string, on: boolean) => {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // Storage can be off.
  }
};
/** Lines of what just happened shown before "Show all": the first (what happened) and the newest. */
const LATEST_SHOWN = 5;
/** How many years of the story show before "Show earlier years". */
const YEARS_SHOWN = 30;

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const round = (n: number) => Math.round(n);

export function LifePage(props: { notify: (msg: string) => void; active: boolean }) {
  const { notify, active } = props;
  /** undefined while loading; null on the start screen. */
  const [life, setLife] = useState<Life | null | undefined>(undefined);
  const [graves, setGraves] = useState<LifeGrave[]>([]);
  const [legacy, setLegacy] = useState<Legacy>(emptyLegacy);
  // God's hand shows only while admin mode is unlocked.
  const isAdmin = !!useAdmin().password;
  const [tab, setTabState] = useState<Tab>(() => (localStorage.getItem(TAB_KEY) as Tab) || "story");
  const [latest, setLatest] = useState<LogLine[]>([]);
  /** The notice of the last thing done, when it changed something. */
  const [note, setNote] = useState<Notice | null>(null);
  const [storyView, setStoryView] = useState<"story" | "timeline">("story");
  const [fights, setFights] = useState<FightReport[]>([]);
  const [confirm, setConfirm] = useState<"new" | "clear" | null>(null);
  const [details, setDetailsState] = useState(() => localStorage.getItem(DETAILS_KEY) === "1");
  const [allLatest, setAllLatest] = useState(false);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  // Since 0.31: the shelf, the menu, the broadsheet and dev mode.
  const [shelf, setShelf] = useState<ShelfEntry[]>([]);
  const [menu, setMenu] = useState(false);
  const [paper, setPaper] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dev, setDevState] = useState(() => localStorage.getItem(DEV_KEY) === "1");
  const [pace, setPaceState] = useState(paceKept);
  const [codexOpen, setCodexOpen] = useState<string | undefined>(undefined);
  // Since 0.40: Find anything to do (/) and the keys (?).
  const [finder, setFinder] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);

  const setDetails = (on: boolean) => {
    setDetailsState(on);
    keep(DETAILS_KEY, on);
  };
  const setDev = (on: boolean) => {
    setDevState(on);
    keep(DEV_KEY, on);
  };
  const setPace = (n: number) => {
    setPaceState(n);
    try {
      localStorage.setItem(PACE_KEY, String(n));
    } catch {
      // Storage can be off.
    }
  };
  /** The life with the pace chosen in the menu, for the years about to pass. */
  const withPace = (l: Life): Life => (l.flags.threadPace === pace ? l : { ...l, flags: { ...l.flags, threadPace: pace } });

  const setTab = (t: Tab) => {
    setTabState(t);
    if (t !== "codex") setCodexOpen(undefined);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      // Storage can be off.
    }
  };

  // Esc opens the menu, unless a window is already open or you're typing.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      setMenu(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  // Since 0.40: Y ages up, R does it again, 1-9 and 0 switch tabs, / finds, ? lists the keys (LifeV40.tsx).
  useLifeKeys(active && !!life, {
    age: () => life && life.alive && !life.pending && apply(ageUp(withPace(life))),
    again: () => {
      const a = life ? viewOf(life, dockOf(life).last) : undefined;
      if (life && a && a.can === true && !life.pending) doAct(a.id);
    },
    tab: (n) => {
      const t = life ? tabsOf(life)[n] : undefined;
      if (t) setTab(t.id);
    },
    find: () => life && life.alive && setFinder(true),
    keys: () => setKeysOpen(true),
  });

  useEffect(() => {
    if (!active || life !== undefined) return;
    Promise.all([lifeLoad(), lifeGraveyard(), lifeLegacyLoad(), lifeShelf().catch(() => [] as ShelfEntry[])])
      .then(([l, g, saved, sh]) => {
        setShelf(sh);
        const known = WORLDS.map((x) => x.id);
        let soul = fixLegacy(saved, known);
        // A soul from before 0.20: the worlds it has already lived in are open.
        if (!saved && (g.length || l)) soul = { ...soul, open: [...new Set([...g.map((x) => x.world as WorldId), ...(l ? [l.world] : [])])].filter((x) => known.includes(x)) };
        setLegacy(soul);
        // Since 0.27 real fights are fought turn by turn; a life from before gets it switched on once.
        setLife(l ? withTurns(upgrade(l)) : l);
        setGraves(g);
      })
      .catch((e) => {
        notify(`Couldn't open Kakusei Life: ${errMsg(e)}`);
        setLife(null);
      });
  }, [active, life, notify]);

  /** Keeps the soul's legacy, here and on disk. */
  function keepLegacy(g: Legacy, msg?: string) {
    setLegacy(g);
    lifeLegacySave(g)
      .then(() => msg && notify(msg))
      .catch((e) => notify(`Couldn't save your legacy: ${errMsg(e)}`));
  }

  // A judged life is counted once: its points, its karma and the worlds it opened.
  useEffect(() => {
    if (!life || life.alive || !life.after?.done || legacy.settled.includes(life.id)) return;
    const feats = newFeats(legacy, life);
    keepLegacy(
      settleSoulBook(settleLife(legacy, life), life),
      `${life.name}'s life earned ${pointsFor(life) + feats.length * FEAT_POINTS} legacy points${feats.length ? `, with ${feats.length} new ${feats.length === 1 ? "feat" : "feats"}` : ""}.`,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [life, legacy]);

  /** Shows a result, buries a life that just ended, opens roads, and saves. */
  function apply(r: Result, opts: { showFights?: boolean; append?: boolean } = {}) {
    // A life born of another (a child, a rebirth) fights turn by turn too, unless you switch it off.
    let next = withTurns(r.life);
    const roads = opened(next, legacy.open);
    if (roads.length) {
      const was = legacy.open.length;
      keepLegacy({ ...legacy, open: [...legacy.open, ...roads] }, was ? `A road opened: ${roads.map((x) => world(x).name).join(", ")} ${roads.length === 1 ? "is" : "are"} open to your soul.` : undefined);
    }
    if (!next.alive && !next.flags.buried) {
      next = { ...next, flags: { ...next.flags, buried: 1 } };
      lifeBury(grave(next))
        .then(setGraves)
        .catch((e) => notify(`Couldn't add ${next.name} to the graveyard: ${errMsg(e)}`));
    }
    // Since 0.40: the action you watched just opened. Say so, and stop watching it.
    const freed = life ? watchOpened(life, next) : undefined;
    if (freed) {
      next = toggleWatch(next, freed.id);
      r = { ...r, lines: [{ age: next.age, year: yearOf(next), text: `「待」 ${freed.label} is open now: you were watching for it.`, tone: "power" }, ...r.lines] };
      notify(`${freed.label} is open now.`);
    }
    const was = life?.notices?.at(-1);
    const now = next.notices?.at(-1);
    setNote(now && JSON.stringify(now) !== JSON.stringify(was) ? now : null);
    setLife(next);
    // A turn of a fight says nothing new here, and what you take from it adds to how it went.
    if (opts.append) setLatest((was) => [...was, ...r.lines]);
    else if (!(life?.battle && r.life.battle && !r.lines.length)) setLatest(r.lines);
    setAllLatest(false);
    if (opts.showFights !== false && r.fights.length) setFights(r.fights.slice(-4));
    saving.current = saving.current.then(() => lifeSave(next).catch((e) => notify(`Couldn't save your life: ${errMsg(e)}`)));
  }

  /** An action, remembered for Again (0.40). */
  function doAct(id: string) {
    if (!life) return;
    const r = act(life, id);
    apply({ ...r, life: remember(life, r.life, id) });
  }

  /** A change to the life that isn't a deed (a pin, a watch): kept and saved, and what just happened stays on screen. */
  function keepLife(next: Life) {
    setLife(next);
    saving.current = saving.current.then(() => lifeSave(next).catch((e) => notify(`Couldn't save your life: ${errMsg(e)}`)));
  }

  async function startOver() {
    try {
      await saving.current;
      await lifeAbandon();
      setLife(null);
      setLatest([]);
      setConfirm(null);
    } catch (e) {
      notify(`Couldn't end that life: ${errMsg(e)}`);
    }
  }

  /** Runs one shelf or file step, after any save still on its way. */
  async function shelfStep(what: string, step: () => Promise<void>) {
    setBusy(true);
    try {
      await saving.current;
      await step();
    } catch (e) {
      notify(`Couldn't ${what}: ${errMsg(e)}`);
    } finally {
      setBusy(false);
    }
  }
  const setAside = () =>
    shelfStep("set this life aside", async () => {
      if (!life) return;
      const who = `${life.name} ${life.family}`.trim();
      setShelf(await lifeSetAside());
      setLife(null);
      setLatest([]);
      setMenu(false);
      notify(`${who} is on the shelf. Take the life up again from the menu or here.`);
    });
  const takeUp = (n: number) =>
    shelfStep("take that life up", async () => {
      const was = life?.alive ? `${life.name} ${life.family}`.trim() : "";
      const picked = await lifeTakeUp(n);
      setShelf(await lifeShelf());
      setLife(withTurns(upgrade(picked)));
      setLatest([]);
      setNote(null);
      setFights([]);
      setMenu(false);
      notify(`Back to ${picked.name} ${picked.family}`.trim() + (was ? `. ${was} is on the shelf.` : "."));
    });
  const removeShelved = (n: number) =>
    shelfStep("remove that life", async () => {
      const who = shelf.find((x) => x.n === n);
      setShelf(await lifeShelfRemove(n));
      notify(`${who ? `${who.name} ${who.family}`.trim() : "That life"} was removed from the shelf.`);
    });
  const exportLife = () =>
    shelfStep("copy this life to a file", async () => {
      if (!life) return;
      const path = await lifeExport(`${life.name} ${life.family}`.trim());
      if (path) notify(`Copied ${life.name} to ${path.split(/[\\/]/).pop()}.`);
    });
  const importLife = () =>
    shelfStep("bring in that life", async () => {
      const before = new Set(shelf.map((x) => x.n));
      const next = await lifeImport();
      if (!next) return;
      setShelf(next);
      const got = next.find((x) => !before.has(x.n));
      notify(`${got ? `${got.name} ${got.family}`.trim() : "The life"} is on the shelf now: take it up to play.`);
    });
  // Since 0.35.2: the birth code (縁) shares this world, year, history and vows, never the spin.
  const copyCode = () => {
    if (!life) return;
    const code = lifeCode(life);
    navigator.clipboard
      .writeText(code)
      .then(() => notify(`Birth code copied: ${code}. A friend enters it on the start screen to be born into this same ${world(life.world).name}, with their own spin.`))
      .catch((e) => notify(`Couldn't copy: ${errMsg(e)}`));
  };
  const copyNotes = () =>
    life &&
    navigator.clipboard
      .writeText(playtestNotes(withPace(life), graves, { shelf: shelf.length, embers: legacy.embers ?? 0, crest: legacy.crest, race: canChoosePeople(legacy), threadsEver: threadsMet(legacy, life).size, castEver: castCounts(life, legacy).all, bookEver: collection(legacy.found, life).length }))
      .then(() => notify("Playtest notes copied."))
      .catch((e) => notify(`Couldn't copy: ${errMsg(e)}`));
  /** The broadsheet's "where to find it": a tab, the menu, or a Codex article. */
  const goTo = (where: string, read?: string) => {
    setPaper(false);
    if (where === "menu") return setMenu(true);
    if (!life) return notify("Be born or take up a life first, then the broadsheet can take you there.");
    setMenu(false);
    if (read) {
      setCodexOpen(read);
      setTabState("codex");
    } else setTab(where as Tab);
  };
  const menuView = menu && (
    <GameMenu
      life={life ?? null}
      shelf={shelf}
      busy={busy}
      details={details}
      dev={dev}
      pace={pace}
      onDetails={setDetails}
      onDev={setDev}
      onPace={setPace}
      onClose={() => setMenu(false)}
      onSetAside={setAside}
      onTakeUp={takeUp}
      onRemove={removeShelved}
      onExport={exportLife}
      onImport={importLife}
      onNotes={copyNotes}
      onCode={copyCode}
      onNew={() => {
        setMenu(false);
        if (life?.alive) setConfirm("new");
        else startOver();
      }}
      onBroadsheet={() => {
        setMenu(false);
        setPaper(true);
      }}
    />
  );
  const paperView = paper && <Broadsheet onClose={() => setPaper(false)} onGo={(t) => goTo(t)} onRead={(id) => goTo("codex", id)} />;

  async function clearGraves() {
    try {
      await lifeClearGraveyard();
      setGraves([]);
      setConfirm(null);
      notify("The graveyard is empty.");
    } catch (e) {
      notify(`Couldn't clear the graveyard: ${errMsg(e)}`);
    }
  }

  if (life === undefined)
    return (
      <div className="page life-page">
        <div className="page-head">
          <div>
            <h1>Life</h1>
            <p className="sub">Opening Kakusei Life…</p>
          </div>
        </div>
      </div>
    );

  if (life === null)
    return (
      <div className="page life-page">
        {menuView}
        {paperView}
        <StartScreen
          shelf={
            <section className="card life-shelf-card" aria-label="Lives on the shelf">
              <div className="life-shelf-head">
                <h2>
                  <span lang="ja" aria-hidden>
                    棚
                  </span>{" "}
                  The shelf ({shelf.length} of {SHELF_MAX})
                </h2>
                <div className="row-actions">
                  <button className="btn" disabled={busy || shelf.length >= SHELF_MAX} onClick={importLife}>
                    Bring in a life file
                  </button>
                  <button className="btn" onClick={() => setPaper(true)}>
                    Read the broadsheet
                  </button>
                  <button className="btn" onClick={() => setMenu(true)} title="Or press Esc">
                    Menu
                  </button>
                </div>
              </div>
              {shelf.length > 0 ? (
                <ShelfList shelf={shelf} playing={null} busy={busy} onTakeUp={takeUp} onRemove={removeShelved} />
              ) : (
                <p className="faint">Lives you set aside wait here to be taken up again, up to {SHELF_MAX}. Set one aside from the menu while you play.</p>
              )}
            </section>
          }
          graveyard={graves.length > 0 ? <Graveyard graves={graves.slice(0, 5)} /> : null}
          legacy={legacy}
          onBorn={(r) => {
            setTab("story");
            if (legacy.heirloom || legacy.boon) keepLegacy(afterBirth(legacy));
            apply({ ...r, life: withTurns(r.life) });
          }}
        />
      </div>
    );

  const w = world(life.world);
  // After death there's nothing left to do: only what can still be looked at.
  // A Grudgebound has no body: no fighting for pay, no paths, no crossing worlds; its own deeds are on the Undying tab.
  const tabs = tabsOf(life);
  const shownTab = tabs.some((t) => t.id === tab) ? tab : ghost(life) ? "undying" : "story";
  const pinAct = (id: string) => {
    const next = togglePin(life, id);
    if (next === life) notify("The dock holds 8 pins: take one off first.");
    else keepLife(next);
  };
  const watchAct = (id: string) => keepLife(toggleWatch(life, id));
  const dock = dockOf(life);
  return (
    <DockCtx.Provider value={life.alive ? { pins: dock.pins, watch: dock.watch, onPin: pinAct, onWatch: watchAct } : null}>
    <div className={`page life-page ${details ? "" : "life-compact"} ${ghost(life) ? "life-ghost" : ""} ${dev ? "life-dev" : ""}`}>
      {menuView}
      {paperView}
      <div className="page-head">
        <div>
          <h1>Life</h1>
          <p className="sub">
            {life.name} {life.family} · {w.name} <span lang="ja">{w.jp}</span> · {w.energy.name}
            {life.generation > 1 ? ` · generation ${life.generation}` : ""}
          </p>
        </div>
        <div className="row-actions">
          <button className="btn" title="Copies this life's numbers (fights, moves, missions, deaths), no story text, to paste into a playtest report" onClick={copyNotes}>
            Copy playtest notes
          </button>
          <button className="btn" title="Copies a short code for this world, year, history and challenges. A friend enters it on the start screen to be born into the same world, with their own spin." onClick={copyCode}>
            <span lang="ja">縁</span> Birth code
          </button>
          <button className="btn" onClick={() => (life.alive ? setConfirm("new") : startOver())}>
            New life
          </button>
          <button className="btn primary" onClick={() => setMenu(true)} title="The shelf, files, the broadsheet and settings. Or press Esc.">
            Menu
          </button>
        </div>
      </div>

      <AgeDock
        life={life}
        details={details}
        onDetails={setDetails}
        onAge={() => apply(ageUp(withPace(life)))}
        onSkip={() => apply(skipYears(withPace(life), 5), { showFights: false })}
        onFocus={(f) => apply({ life: setFocus(life, f), lines: [], fights: [] })}
      >
        <DockStrip life={life} tabs={tabs} onAct={doAct} onPin={pinAct} onWatch={watchAct} onFind={() => setFinder(true)} onKeys={() => setKeysOpen(true)} />
      </AgeDock>
      {finder && life.alive && (
        <ActionFinder
          life={life}
          tabs={tabs}
          onAct={(id) => {
            setFinder(false);
            doAct(id);
          }}
          onTab={(id) => {
            setFinder(false);
            setTab(id as Tab);
          }}
          onPin={pinAct}
          onWatch={watchAct}
          onClose={() => setFinder(false)}
        />
      )}
      {keysOpen && <KeysHelp tabs={tabs} onClose={() => setKeysOpen(false)} />}
      <div className="life-grid">
        <Sheet life={life} w={w} crest={legacy.crest} />
        <div className="life-main">
          {dev && <DevPanel life={withPace(life)} w={w} legacy={legacy} shelf={shelf.length} onCopy={(json) => navigator.clipboard.writeText(json).then(() => notify("Save JSON copied.")).catch((e) => notify(`Couldn't copy: ${errMsg(e)}`))} />}
          {!life.alive ? (
            <Death
              life={life}
              w={w}
              legacy={legacy}
              onResult={(r, used) => {
                if (used && (legacy.heirloom || legacy.boon)) keepLegacy(afterBirth(legacy));
                apply(r);
                // A soul that lingers goes straight to what it can do now.
                if (ghost(r.life)) setTab("undying");
              }}
              onLife={(l) => apply({ life: l, lines: [], fights: [] })}
              onLoop={(r) => {
                keepLegacy({ ...legacy, loops: Math.max(0, legacy.loops - 1) }, `Back to age ${r.life.age}.`);
                apply(r);
              }}
              onLegacy={keepLegacy}
              onNew={startOver}
            />
          ) : (
            (latest.length > 0 || note) && (
              <section className="card life-latest" aria-live="polite">
                {(allLatest || latest.length <= LATEST_SHOWN ? latest : [latest[0], ...latest.slice(-(LATEST_SHOWN - 1))]).map((x, i) => (
                  <p key={i} className={`life-line tone-${x.tone}`}>
                    {x.text}
                  </p>
                ))}
                {latest.length > LATEST_SHOWN && (
                  <button className="btn small life-latest-more" onClick={() => setAllLatest(!allLatest)}>
                    {allLatest ? "Show less" : `Show all ${latest.length} lines (${latest.length - LATEST_SHOWN} more)`}
                  </button>
                )}
                {note && <NoticeCard n={note} />}
              </section>
            )
          )}
          {life.alive && <IntruderBanner life={life} />}
          {life.alive && isAdmin && <GodHand life={life} onResult={(r) => apply(r, { showFights: false })} />}
          <section className="card life-tabs">
            <div className="tabs" role="tablist" aria-label="Life">
              {tabs.map((t) => (
                <button key={t.id} role="tab" aria-selected={shownTab === t.id} className={`tab ${shownTab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
                  <span className="life-tab-jp" lang="ja" aria-hidden>
                    {t.jp}
                  </span>
                  {t.label}
                </button>
              ))}
            </div>
            <div className="life-tab-body">
              <span className="life-watermark" lang="ja" aria-hidden>
                {TABS.find((t) => t.id === shownTab)?.jp}
              </span>
              {shownTab === "story" && (
                <>
                  <LifeRoad life={life} w={w} />
                  <AmbitionCard life={life} w={w} onAct={(id) => doAct(id)} />
                  <div className="tabs life-story-view" role="tablist" aria-label="Story view">
                    {(["story", "timeline"] as const).map((v) => (
                      <button key={v} role="tab" aria-selected={storyView === v} className={`tab ${storyView === v ? "active" : ""}`} onClick={() => setStoryView(v)}>
                        {v === "story" ? "Year by year" : "Timeline of notices"}
                      </button>
                    ))}
                  </div>
                  {storyView === "story" ? <Story life={life} /> : <Timeline life={life} />}
                </>
              )}
              {shownTab === "gods" && <GodsTab life={life} onAct={(id) => doAct(id)} />}
              {shownTab === "undying" && <UndyingTab life={life} onAct={(id) => doAct(id)} />}
              {shownTab === "soul" && (
                <>
                  <SoulTab life={life} legacy={legacy} />
                  <FeatsPanel life={life} legacy={legacy} />
                  <ThreadsPanel life={life} legacy={legacy} />
                </>
              )}
              {shownTab === "train" && (
                <>
                  {/* Since 0.40 the everyday training comes first: it was under four panels, a long scroll down every year. */}
                  <ActionList life={life} group="train" filter={(a) => !a.id.startsWith("elem:") && !a.id.startsWith("reg:") && !a.id.startsWith("school:")} onAct={(id) => doAct(id)} />
                  <ElementsPanel life={life} onAct={(id) => doAct(id)} />
                  <SpellLadder life={life} />
                  <RegimenCards life={life} all={actions(life)} onAct={(id) => doAct(id)} />
                  <SchoolHall life={life} all={actions(life)} onAct={(id) => doAct(id)} />
                </>
              )}
              {shownTab === "skills" && <SkillsTab life={life} found={legacy.found} onAct={(id) => doAct(id)} />}
              {shownTab === "world" && <WorldTab life={life} w={w} onAct={(id) => doAct(id)} />}
              {shownTab === "crossroads" && (
                <>
                  <CrossroadsTab life={life} onAct={(id) => doAct(id)} />
                  <FarReaches life={life} onAct={(id) => doAct(id)} />
                </>
              )}
              {shownTab === "map" && <MapTab life={life} w={w} onAct={(id) => doAct(id)} />}
              {shownTab === "codex" && <CodexTab key={codexOpen ?? "codex"} life={life} open={codexOpen} />}
              {shownTab === "powers" && <Powers life={life} w={w} onAct={(id) => doAct(id)} onLife={(l) => apply({ life: l, lines: [], fights: [] })} />}
              {shownTab === "fight" && (
                <>
                  <p className="sub">
                    {life.wins} won, {life.losses} lost. {w.body.rule}
                  </p>
                  <MovesPanel life={life} w={w} onLife={(l) => apply({ life: l, lines: [], fights: [] })} />
                  <ActionList life={life} group="fight" filter={(a) => !a.id.startsWith("spot:")} onAct={(id) => doAct(id)} />
                </>
              )}
              {shownTab === "people" && <People life={life} legacy={legacy} onAct={(id) => doAct(id)} />}
              {shownTab === "chronicle" && <Chronicle life={life} w={w} />}
              {shownTab === "path" && <PathTab life={life} w={w} onAct={(id) => doAct(id)} />}
              {shownTab === "graveyard" && <Graveyard graves={graves} onClear={() => setConfirm("clear")} />}
            </div>
          </section>
        </div>
      </div>

      {/* How the fight went comes before what follows from it (a beaten foe asking to follow, say). */}
      {life.pending?.event === "encounter" && !life.battle && !life.spoils && fights.length === 0 && <EncounterView life={life} w={w} onChoose={(id) => apply(choose(life, id))} />}
      {life.pending && life.pending.event !== "encounter" && (fights.length === 0 || life.battle || life.spoils) && (
        <Modal title={`Age ${life.age} · year ${yearOf(life)}`} onClose={() => {}} footer={null}>
          <ThreadTag event={life.pending.event} />
          <p className="life-choice-text">{life.pending.text}</p>
          <div className="life-choices">
            {life.pending.options.map((o, i) => (
              <button key={o.id} className={`btn ${i === 0 ? "primary" : ""}`} data-autofocus={i === 0 ? "" : undefined} onClick={() => apply(choose(life, o.id))}>
                {o.label}
              </button>
            ))}
          </div>
        </Modal>
      )}

      {life.battle && <BattleView life={life} w={w} onResult={(r) => apply(r)} />}
      {/* Found in a run: the spoils came up before the report of the fight they came from. What happened first, then what to do about it. */}
      {!life.battle && life.spoils && fights.length === 0 && <SpoilsView life={life} onResult={(r) => apply(r, { append: true })} />}
      {!life.battle && fights.length > 0 && <FightView w={w} report={fights[0]} more={fights.length - 1} onNext={() => setFights((f) => f.slice(1))} />}

      {confirm === "new" && (
        <Modal
          title="Start a new life?"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirm(null)}>
                Keep playing
              </button>
              <button className="btn danger" onClick={startOver}>
                End this life
              </button>
            </>
          }
        >
          <p>
            {life.name}'s life ends here, at {life.age}, and isn't put in the graveyard. This can't be undone.
          </p>
        </Modal>
      )}
      {confirm === "clear" && (
        <Modal
          title="Clear the graveyard?"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirm(null)}>
                Keep it
              </button>
              <button className="btn danger" onClick={clearGraves}>
                Clear {graves.length} {graves.length === 1 ? "grave" : "graves"}
              </button>
            </>
          }
        >
          <p>Every life in the graveyard is forgotten. The life you're playing stays. This can't be undone.</p>
        </Modal>
      )}
    </div>
    </DockCtx.Provider>
  );
}

// ------------------------------------------------------------------ start

// ------------------------------------------------------------------ the sheet

/** Points left this year, as a number and as dots. */
function Bar(props: { label: string; value: number; tone?: string; title?: string }) {
  const v = Math.max(0, Math.min(100, props.value));
  return (
    <div className="life-bar" title={props.title}>
      <span>{props.label}</span>
      <div className="life-bar-track" role="meter" aria-label={props.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={round(v)}>
        <div className={`life-bar-fill ${props.tone ?? ""}`} style={{ width: `${v}%` }} />
      </div>
      <b>{round(v)}</b>
    </div>
  );
}

function Sheet(props: { life: Life; w: World; crest?: string }) {
  const { life, w } = props;
  const y = yearOf(life);
  const era = eraOf(w, y);
  const t = tier(life, w);
  const race = raceOf(life, w);
  const origin = originOf(life, w);
  const path = life.path ? w.paths.find((p) => p.id === life.path!.id) : undefined;
  const noEnergy = !!life.flags.noEnergy;
  return (
    <aside className="card life-sheet ink-frame">
      <span className="life-vertical" lang="ja" aria-hidden>
        {w.jp}
      </span>
      <div className="life-who">
        <div className={`life-sigil ${props.crest ? `crest-${props.crest}` : ""}`} aria-hidden lang="ja">
          {w.jp[0]}
        </div>
        <div>
          <h2>
            {life.name} {life.family}
            {life.family && (
              <span className={`life-name-rarity rar-${nameRarity(life.family)}`} title={`Family gift: ${nameGift(life.family)?.name ?? "none"}`}>
                {NAME_RARITY_NAME[nameRarity(life.family)]} name
              </span>
            )}
          </h2>
          <p className="sub">
            {!life.alive
              ? `Died at ${life.age}`
              : ghost(life)
                ? `${SPIRIT_NAME} since age ${life.spirit!.since}${life.age > life.spirit!.since ? ` (${life.age - life.spirit!.since} ${life.age - life.spirit!.since === 1 ? "year" : "years"} lingering)` : ""}`
                : `${life.gender === "f" ? "Girl" : "Boy"}${life.age >= 18 ? (life.gender === "f" ? " (woman)" : " (man)") : ""}, age ${life.age}`}
            {w.races.length > 1 || formsOf(life).length ? ` · ${race.name}` : ""}
            {formsOf(life).length ? ` · ${formsOf(life).at(-1)!.name}` : ""}
            {livedOf(life) !== life.age ? ` · ${livedText(life)}` : ""}
          </p>
          {(life.challenges ?? []).length > 0 && (
            <div className="life-vow-badges" role="group" aria-label="Challenges">
              {(life.challenges ?? []).map((id) => {
                const x = challengeDef(id);
                return x ? (
                  <span key={id} className="life-vow-badge" role="img" aria-label={`${x.name}: ${x.blurb}`} title={`${x.name}: ${x.blurb}`}>
                    {x.jp}
                  </span>
                ) : null;
              })}
            </div>
          )}
        </div>
      </div>
      <StatusStrip life={life} w={w} />
      <dl className="life-facts">
        <div>
          <dt>Year</dt>
          <dd>
            {y}, {era.name}
          </dd>
        </div>
        <div>
          <dt>Power</dt>
          <dd>
            {tierName(w, t)} <span className="faint">({t > 10 ? "beyond 10" : `${t}/10`})</span>
          </dd>
        </div>
        {w.reading && (
          <div>
            <dt>Reading</dt>
            <dd>{reading(life, w)}</dd>
          </div>
        )}
        <div>
          <dt>Path</dt>
          <dd>{path ? `${path.ranks[life.path!.rank].name}, ${path.name}` : "None yet"}</dd>
        </div>
        {life.job && (
          <div>
            <dt>Work</dt>
            <dd>{jobTitle(life, life.job)}</dd>
          </div>
        )}
        {life.intruder && life.intruder.world === life.world && (
          <div>
            <dt>Here</dt>
            <dd className="tone-bad">
              Intruder ({WORLD_WILLS[life.world].name}, {life.intruder.accept}/10)
            </dd>
          </div>
        )}
        <div>
          <dt>Born into</dt>
          <dd>{origin.name}</dd>
        </div>
        <div>
          <dt>{w.energy.affinityName}</dt>
          <dd>{life.affinity.length ? life.affinity.join(", ") : noEnergy ? "None: no power at all" : "Not known yet"}</dd>
        </div>
        <div>
          <dt>Money</dt>
          <dd>
            {round(life.money).toLocaleString()} {w.currency}
          </dd>
        </div>
      </dl>
      <div className="life-bars">
        <Bar label="Health" value={life.stats.health} tone={life.stats.health < 35 ? "low" : "good"} />
        <Bar label="Mood" value={life.stats.mood} tone="warm" />
        <Bar label="Body" value={life.stats.body} />
        <Bar label={w.energy.name} value={noEnergy ? 0 : life.stats.spirit} title={noEnergy ? "You were born without it." : undefined} />
        <Bar label="Control" value={life.stats.control} />
        <Bar label="Mind" value={life.stats.mind} />
        <Bar label="Charm" value={life.stats.charm} />
      </div>
      {life.alive && <GrowthCard life={life} w={w} />}
      {life.alive && (
        <details className="life-body-fold" open={(life.wounds ?? []).some((x) => x.kind !== "scar") || (life.conditions ?? []).length > 0}>
          <summary>
            Body <span className="faint">· {(life.wounds ?? []).filter((x) => x.kind !== "scar").length || "no"} wounds</span>
          </summary>
          <BodyPanel life={life} />
        </details>
      )}
      {life.alive && (
        <>
          {freeSessions(life) > 0 && (
            <p className="life-free faint" role="status">
              <b>Free training</b> {freeLeft(life, yearOf(life))} of {freeSessions(life)} left this year: training or skill practice that costs no action points.
            </p>
          )}
          {strainOf(life) > 0 && (
            <p className="life-strain" role="status">
              <b>Strain {strainOf(life)}</b> {strainers(life).map((x) => abilityDef(x.id)?.name).join(", ")} {strainers(life).length === 1 ? "is" : "are"} beyond your rank: fights
              tire you faster and you heal slower. Raise your rank, or train your mind (every 25 Mind bears one step).
            </p>
          )}
        </>
      )}
    </aside>
  );
}

// ------------------------------------------------------------------ tabs

function Story(props: { life: Life }) {
  const [shown, setShown] = useState(YEARS_SHOWN);
  const years = useMemo(() => {
    const by = new Map<number, LogLine[]>();
    for (const x of props.life.log) by.set(x.age, [...(by.get(x.age) ?? []), x]);
    return [...by.entries()].sort((a, b) => b[0] - a[0]);
  }, [props.life.log]);
  return (
    <div className="life-story">
      {years.slice(0, shown).map(([age, lines]) => (
        <div key={age} className="life-year-block">
          <h3>
            Age {age} <span className="faint">· year {lines[0].year}</span>
          </h3>
          {lines.map((x, i) => (
            <p key={i} className={`life-line tone-${x.tone}`}>
              {x.text}
            </p>
          ))}
        </div>
      ))}
      {years.length > shown && (
        <button className="btn" onClick={() => setShown((n) => n + YEARS_SHOWN)}>
          Show earlier years ({years.length - shown} more)
        </button>
      )}
      {props.life.past && props.life.past.length > 0 && <p className="faint">Past lives: {props.life.past.join(" · ")}</p>}
    </div>
  );
}

function ActionButton(props: { a: ActionView; onAct: (id: string) => void }) {
  const { a } = props;
  const ok = a.can === true;
  const row = useDockRow(a.id);
  const button = (
    <button className="life-action" data-action={a.id} disabled={!ok} onClick={() => props.onAct(a.id)} title={ok ? a.blurb : a.can === true ? "" : a.can}>
      <span className="life-action-label">{a.label}</span>
      <span className="life-action-blurb">{ok ? a.blurb : a.can}</span>
      <span className="life-action-cost">{a.cost === 0 ? "free" : `${a.cost} ${isSocial(a) ? "social" : a.cost === 1 ? "action" : "actions"}`}</span>
    </button>
  );
  if (!row) return button;
  // Since 0.40: pin it to the dock, or watch it while it's locked.
  return (
    <div className={`life-act${row.pinned ? " pinned" : ""}${row.watched ? " watched" : ""}`}>
      {button}
      <DockToggles a={a} />
    </div>
  );
}

function ActionList(props: { life: Life; group: ActionView["group"]; onAct: (id: string) => void; filter?: (a: ActionView) => boolean; lockedLabel?: string }) {
  const all = actions(props.life).filter((a) => a.group === props.group && (props.filter ? props.filter(a) : true));
  // Things you could never do yet go in a fold, so what you can do stays near the top.
  const hidden = longLocked;
  const shown = all.filter((a) => !hidden(a));
  const locked = all.filter(hidden);
  if (!all.length) return <p className="faint">Nothing here yet.</p>;
  return (
    <>
      <div className="life-actions">
        {shown.map((a) => (
          <ActionButton key={a.id} a={a} onAct={props.onAct} />
        ))}
      </div>
      {locked.length > 0 && (
        <details className="life-locked">
          <summary>
            {props.lockedLabel ?? "Locked"} ({locked.length})
          </summary>
          <div className="life-actions">
            {locked.map((a) => (
              <ActionButton key={a.id} a={a} onAct={props.onAct} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

function Powers(props: { life: Life; w: World; onAct: (id: string) => void; onLife: (l: Life) => void }) {
  const { life, w } = props;
  const all = actions(life);
  const t = tier(life, w);
  return (
    <div className="life-powers">
      <p className="sub">
        <strong>{w.energy.name}.</strong> {w.energy.blurb}
      </p>
      <h3>Techniques</h3>
      {life.techs.length === 0 ? (
        <p className="faint">None yet.</p>
      ) : (
        <div className="life-techs">
          {life.techs.map((t) => {
            const d = techDef(w, t.id);
            return (
              <div key={t.id} className="life-tech" title={d?.blurb}>
                <Bar label={d?.name ?? t.id} value={t.mastery} tone={t.mastery >= 100 ? "power" : ""} />
                {t.founded && <span className="life-badge">You invented it</span>}
              </div>
            );
          })}
        </div>
      )}
      <WallCard life={life} w={w} tier={t} all={all} onAct={props.onAct} />
      <GrimoirePanel life={life} tier={t} onLife={props.onLife} />
      <ActionList life={life} group="powers" filter={(a) => a.id !== "way:seek"} onAct={props.onAct} lockedLabel="Not yet" />
      <BloodlineCard life={life} />
      <WorldTree life={life} w={w} all={all} />

      <div className="life-powers-grid">
        <div>
          <h3>Will</h3>
          {WILLS.map((x) => (
            <div key={x.id} title={x.blurb}>
              <Bar label={`${x.name.replace("Will: ", "")}${life.will.awake.includes(x.id) ? "" : " (asleep)"}`} value={life.will[x.id]} tone={life.will.awake.includes(x.id) ? "power" : "dim"} />
            </div>
          ))}
          <Bar label="Presence" value={life.presence} title="Bloodlust and the weight of your stare. Weaker foes flinch, or run." />
        </div>
        <div>
          <h3>Skills</h3>
          {SKILLS.map((s) => (
            <Bar key={s.id} label={s.name} value={life.skills[s.id]} title={s.blurb} />
          ))}
        </div>
        <div>
          <h3>Senses</h3>
          {SENSES.map((s) => (
            <Bar key={s.id} label={s.name} value={life.senses[s.id]} title={s.blurb} />
          ))}
        </div>
      </div>
    </div>
  );
}

function People(props: { life: Life; legacy: Legacy; onAct: (id: string) => void }) {
  const { life } = props;
  // Since 0.38: your people, or the cast of forty on your world's timeline.
  const [view, setView] = useState<"yours" | "cast">("yours");
  const all = actions(life).filter((a) => a.group === "people");
  const forPerson = (id: string) => all.filter((a) => a.id.startsWith(`person:${id}:`));
  const general = all.filter((a) => !a.id.startsWith("person:"));
  const order = ["mother", "father", "spouse", "partner", "child", "sibling", "lord", "mentor", "follower", "friend", "rival"];
  const people = [...life.people].sort((a, b) => Number(b.alive) - Number(a.alive) || order.indexOf(a.role) - order.indexOf(b.role));
  const tabs = (
    <div className="tabs life-subtabs" role="tablist" aria-label="People">
      {(
        [
          ["yours", "Your people", "絆"],
          ["cast", "The cast", "縁"],
        ] as const
      ).map(([id, label, jp]) => (
        <button key={id} role="tab" aria-selected={view === id} className={`tab ${view === id ? "active" : ""}`} onClick={() => setView(id)}>
          <span className="life-tab-jp" lang="ja" aria-hidden>
            {jp}
          </span>
          {label}
        </button>
      ))}
    </div>
  );
  if (view === "cast")
    return (
      <div className="life-people">
        {tabs}
        <CastRoster life={life} legacy={props.legacy} />
      </div>
    );
  return (
    <div className="life-people">
      {tabs}
      <div className="life-actions">
        {general.map((a) => (
          <ActionButton key={a.id} a={a} onAct={props.onAct} />
        ))}
      </div>
      <div className="life-people-list">
      {people.map((p) => (
        <div key={p.id} className={`life-person ${p.alive ? "" : "gone"}`}>
          <div className="life-person-head">
            <strong>{p.name}</strong>
            <span className="faint">
              {roleName(p)}
              {p.note ? ` (${p.note})` : ""} · {p.alive ? `age ${p.age}` : "died"}
              {p.alive && teachNote(p) ? ` · ${teachNote(p)}` : ""}
              {p.race && p.race !== "human" ? ` · ${raceOf({ ...life, race: p.race, world: p.world ?? life.world }, world(p.world ?? life.world)).name}` : ""}
              {p.world && p.world !== life.world ? ` · from ${world(p.world).name}` : ""}
            </span>
          </div>
          {p.alive && <Bar label="Bond" value={p.bond} tone="warm" />}
          {p.alive && <PersonHeart p={p} />}
          {p.alive && (
            <div className="life-person-actions">
              {forPerson(p.id).map((a) => (
                <button key={a.id} className="btn small" disabled={a.can !== true} title={a.can === true ? a.blurb : a.can} onClick={() => props.onAct(a.id)}>
                  {a.label.replace(` ${p.name}`, "").replace(` with`, "")}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      </div>
    </div>
  );
}

function PathTab(props: { life: Life; w: World; onAct: (id: string) => void }) {
  const { life, w } = props;
  const path = life.path ? w.paths.find((p) => p.id === life.path!.id) : undefined;
  return (
    <div className="life-path">
      {path ? (
        <div className="life-path-now">
          <h3>{path.name}</h3>
          <p className="sub">{path.blurb}</p>
          <ol className="life-ranks">
            {path.ranks.map((r, i) => (
              <li key={r.name} className={i === life.path!.rank ? "on" : i < life.path!.rank ? "done" : ""}>
                {r.name} <span className="faint">· {tierName(w, r.tier)}</span>
              </li>
            ))}
          </ol>
          <p className="faint">
            Since year {life.path!.since}. Renown {round(life.renown)}.
          </p>
        </div>
      ) : (
        <p className="sub">No path yet. Join one to earn a rank and pay; each world has its own.</p>
      )}
      <OrderHall life={life} w={w} all={actions(life)} onAct={props.onAct} />
      <BecomingHall life={life} w={w} all={actions(life)} onAct={props.onAct} />
      <JobsPanel life={life} onAct={props.onAct} />
      <p className="faint">Missions and rank trials are on the Map tab, at this world's mission office.</p>
      <ActionList life={life} group="path" filter={(a) => !a.id.startsWith("ambition:") && !a.id.startsWith("job:") && !a.id.startsWith("mission:") && !a.id.startsWith("order-") && a.id !== "knight-exam"} onAct={props.onAct} />
    </div>
  );
}

function Graveyard(props: { graves: LifeGrave[]; onClear?: () => void }) {
  if (!props.graves.length) return <p className="faint">No lives have ended yet.</p>;
  return (
    <div className="life-graves">
      {props.graves.map((g, i) => (
        <div key={`${g.at}-${i}`} className="life-grave">
          <div className="life-grave-head">
            <strong>{g.name}</strong>
            <span className="faint">
              {g.worldName} · {g.born}–{g.died} · age {g.age}
              {g.generation > 1 ? ` · generation ${g.generation}` : ""}
            </span>
          </div>
          <p>
            {g.rankName && g.universal !== undefined && <RankBadge power={g.universal} small />} {g.tierName}
            {g.rank ? ` · ${g.rank}` : ""}
            {g.title ? ` · «${g.title}»` : ""}. Died: {g.cause}
          </p>
          {g.skills && g.skills.length > 0 && <p className="faint">Best skills: {g.skills.join(", ")}.</p>}
          {g.founded.length > 0 && <p className="faint">Invented {g.founded.join(", ")}.</p>}
          <p className="faint">Buried {ago(g.at)}</p>
        </div>
      ))}
      {props.onClear && (
        <button className="btn" onClick={props.onClear}>
          Clear the graveyard
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ fights and death

function FightView(props: { w: World; report: FightReport; more: number; onNext: () => void }) {
  const r = props.report;
  const outcome = r.died ? "You died." : r.won ? "You won." : r.fled ? "It ended without a winner." : "You lost.";
  return (
    <Modal
      title={r.title}
      onClose={props.onNext}
      footer={
        <button className="btn primary" onClick={props.onNext}>
          {props.more > 0 ? `Next fight (${props.more})` : "OK"}
        </button>
      }
    >
      <p className="sub">
        Against {r.foe}
        {r.ranks ? (
          <>
            {" "}
            · your rank <b>{r.ranks.me}</b>, theirs <b>{r.ranks.foe}</b>
          </>
        ) : (
          ` · ${tierName(props.w, r.foeTier)}`
        )}
      </p>
      {/* How it ended comes first: a fight played turn by turn can run to twenty rounds and more. */}
      <p className={`life-outcome ${r.won ? "won" : r.died ? "died" : "lost"}`}>
        {outcome} {r.hpLost > 0 && !r.died ? `(−${round(r.hpLost)} health)` : ""}
      </p>
      {(r.foeSkills?.length || r.foeTags?.length) && (
        <p className="faint">
          {r.foeSkills?.length ? `Their skills: ${r.foeSkills.join(", ")}. ` : ""}
          {r.foeTags?.length ? `Their power: ${r.foeTags.join(", ")}.` : ""}
        </p>
      )}
      <ol className="life-rounds">
        {r.rounds.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ol>
      {r.notes.map((n, i) => (
        <p key={i} className="life-line tone-power">
          {n}
        </p>
      ))}
      {r.hurt && r.hurt.length > 0 && <p className="life-line tone-bad">Hurt: {r.hurt.join(", ")}.</p>}
    </Modal>
  );
}

function Death(props: {
  life: Life;
  w: World;
  legacy: Legacy;
  onResult: (r: Result, usedPerks?: boolean) => void;
  onLife: (l: Life) => void;
  onLoop: (r: Result) => void;
  onLegacy: (g: Legacy, msg?: string) => void;
  onNew: () => void;
}) {
  const { life, w, legacy } = props;
  const kids = life.people.filter((p) => p.role === "child" && p.alive);
  // The "choose your door" boon opens every world for the next birth.
  // An unmade world can't be born into until it grows back.
  const born = bornInto(legacy);
  const open = (legacy.boon === "choose" ? WORLDS : WORLDS.filter((x) => (born.length ? born : legacy.open).includes(x.id))).filter((x) => !legacy.unmade?.[x.id] || !born.length);
  const [to, setTo] = useState<WorldId>((open.find((x) => x.id !== life.world) ?? open[0] ?? WORLDS[0]).id);
  const [year, setYear] = useState(500);
  const [origin, setOrigin] = useState("");
  const g = grave(life);
  const carry = soulCarry({ ...life, flags: { ...life.flags, vessel: Math.max(life.flags.vessel ?? 0, perksOf(legacy).vessel ?? 0) } });
  const judged = !!life.after?.done;
  const pickYear = canChooseYear(legacy);
  const pickOrigin = canChooseOrigin(legacy);
  // People's Thread (since 0.31).
  const pickPeople = canChoosePeople(legacy);
  const [people, setPeople] = useState("");
  const origins = originsFor(world(to), year);
  return (
    <section className="card life-death">
      <h2>
        {life.name} {life.family}, {life.birthYear}–{yearOf(life)}
      </h2>
      <p className="life-line tone-death">Died at {life.age}: {life.cause}</p>
      <p className="sub">
        Reached {g.tierName}
        {g.rank ? `, ${g.rank}` : ""}. Renown {round(life.renown)}. {life.wins} fights won, {life.losses} lost.
        {g.founded.length ? ` Invented ${g.founded.join(", ")}.` : ""}
      </p>
      <LingerChoice life={life} onResult={(r) => props.onResult(r, false)} />
      <Afterlife life={life} legacy={legacy} onLife={props.onLife} onLoop={props.onLoop} />
      <PassDown life={life} onLife={props.onLife} />
      {judged ? (
        <>
          <div className="life-death-options">
            <div>
              <h3>Carry on as your child</h3>
              {kids.length ? (
                kids.map((k) => (
                  <button
                    key={k.id}
                    className="btn primary"
                    onClick={() => {
                      const r = continueAs(life, k.id, perksOf(legacy));
                      if (r) props.onResult(r);
                    }}
                  >
                    {k.name}, {k.age}
                  </button>
                ))
              ) : (
                <p className="faint">No children to carry on.</p>
              )}
            </div>
            <div>
              <h3>Be born again</h3>
              <p className="faint">Your Will, some skill and your senses come with you, scaled to the new world. Your old power doesn't.</p>
              {carry.keep.length > 0 && (
                <p className="faint">
                  Your soul carries: {carry.keep.map((k) => `${abilityDef(k.id)?.name} (lv ${k.lv})`).join(", ")}. Soul weight after this life: ×{(1 + carry.soul.power / 200).toFixed(2)}.
                </p>
              )}
              <select aria-label="World to be born in" value={to} onChange={(e) => setTo(e.target.value as WorldId)}>
                {open.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              {pickYear ? (
                <label className="life-inline">
                  Year <input type="number" min={0} max={1000} value={year} aria-label="Year to be born in" onChange={(e) => setYear(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))} />
                </label>
              ) : (
                <p className="faint">Born in a random year: the Era Compass at the stall lets you choose.</p>
              )}
              {pickPeople && (
                <select aria-label="Your people" value={world(to).races.some((r) => r.id === people) ? people : ""} onChange={(e) => setPeople(e.target.value)}>
                  <option value="">Any people (chance)</option>
                  {world(to).races.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
              {pickOrigin && (
                <select aria-label="Born into" value={origin} onChange={(e) => setOrigin(e.target.value)}>
                  <option value="">Leave it to chance</option>
                  {origins.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                className="btn"
                onClick={() =>
                  props.onResult(
                    reincarnate(life, to, seed(), {
                      perks: perksOf(legacy),
                      year: pickYear ? year : undefined,
                      origin: pickOrigin && origin ? origin : undefined,
                      race: pickPeople && world(to).races.some((r) => r.id === people) ? people : undefined,
                    }),
                    true,
                  )
                }
              >
                Be born again in {world(to).name}
              </button>
            </div>
            <div>
              <h3>Start fresh</h3>
              <button className="btn" onClick={props.onNew}>
                New life
              </button>
            </div>
          </div>
          <Shop legacy={legacy} life={life} onLegacy={props.onLegacy} />
        </>
      ) : (
        <p className="faint">Face the judge to carry on: your child, another birth and the stall wait on the other side.</p>
      )}
      <p className="faint">{w.name} remembers: this life is in the graveyard.</p>
    </section>
  );
}
