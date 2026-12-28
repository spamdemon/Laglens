import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { applyFix, familyStatus, isDesktop, openShortcut, runScan, saveReport, undoChange, clickerWake } from "./api";
import type { Action, ChangeRecord, FamilyStatus, Finding, FixRequest, JournalRequest, ScanReport, Severity } from "./types";
import { ScoreRing } from "./components/ScoreRing";
import { FindingCard } from "./components/FindingCard";
import { SystemPanel } from "./components/SystemPanel";
import { Logo } from "./components/Logo";
import { UpdateBanner, VersionChip } from "./components/UpdateBanner";
import { Modal } from "./components/Modal";
import { KeepChangesDialog } from "./components/KeepChangesDialog";
import { StartupPicker } from "./components/StartupPicker";
import { AppsPicker } from "./components/AppsPicker";
import { OptimizeDialog } from "./components/OptimizeDialog";
import { SendDiagnosticsDialog, copyClaudeReport } from "./components/SendDiagnosticsDialog";
import { LegalDialog } from "./components/LegalDialog";
import { YourDataDialog } from "./components/YourDataDialog";
import { CleanupPage } from "./pages/CleanupPage";
import { ChangesPage } from "./pages/ChangesPage";
import { NetworkPage } from "./pages/NetworkPage";
import { PhonePage } from "./pages/PhonePage";
import { FamilyPage } from "./pages/FamilyPage";
import { AskPage, type AskRequest } from "./pages/AskPage";
import { DevicesPage } from "./pages/DevicesPage";
import { AdminPage } from "./pages/AdminPage";
import { RobloxPage } from "./pages/RobloxPage";
import { PlayStationPage } from "./pages/PlayStationPage";
import { GameSettingsPage } from "./pages/GameSettingsPage";
import { RetroPage } from "./pages/RetroPage";
import { ClickerPage } from "./pages/ClickerPage";
import { LooksPage } from "./pages/LooksPage";
import { Icon } from "./components/Icons";
import { Wallpaper, useStill } from "./components/Wallpaper";
import { useLook } from "./useLook";
import { MusicPage } from "./pages/MusicPage";
import { JournalPage } from "./pages/JournalPage";
import { CalendarPage, type WriteRequest } from "./pages/CalendarPage";
import { Reminders } from "./calendar/Reminders";
import { DojoPage } from "./pages/DojoPage";
import { LifePage } from "./pages/LifePage";
// Books carries a large editor, so it loads only when opened.
const BooksPage = lazy(() => import("./pages/BooksPage"));
// Chess carries a 3D engine, so it loads only when opened.
const ChessPage = lazy(() => import("./pages/ChessPage"));
import { PlayerBar } from "./components/PlayerBar";
import { PlayerContext, usePlayerState } from "./usePlayer";
import { getVersion } from "@tauri-apps/api/app";
import { AdminProvider, useAdminSession } from "./admin";

type State =
  | { kind: "idle" }
  | { kind: "scanning" }
  | { kind: "done"; report: ScanReport }
  | { kind: "error"; message: string };

type Page = "ask" | "scan" | "clean" | "network" | "admin" | "playstation" | "games" | "retro" | "roblox" | "devices" | "phone" | "family" | "changes" | "looks" | "music" | "journal" | "calendar" | "books" | "dojo" | "life" | "chess" | "clicker";

const NAV: { group: string | null; items: { id: Page; label: string }[] }[] = [
  { group: null, items: [{ id: "ask", label: "Ask Kakusei" }] },
  {
    group: "This PC",
    items: [
      { id: "scan", label: "Scan" },
      { id: "clean", label: "Clean up" },
      { id: "network", label: "Network" },
      { id: "admin", label: "Admin" },
    ],
  },
  {
    group: "Games",
    items: [
      { id: "games", label: "Game settings" },
      { id: "playstation", label: "PlayStation" },
      { id: "retro", label: "Retro games" },
      { id: "clicker", label: "Auto clicker" },
    ],
  },
  { group: "Roblox", items: [{ id: "roblox", label: "My game" }] },
  {
    group: "Devices",
    items: [
      { id: "devices", label: "My devices" },
      { id: "phone", label: "iPhone" },
    ],
  },
  {
    group: "Safety",
    items: [
      { id: "family", label: "Family" },
      { id: "changes", label: "Changes" },
    ],
  },
  {
    group: "Make it yours",
    items: [
      { id: "looks", label: "Looks" },
      { id: "music", label: "Music" },
      { id: "journal", label: "Journal" },
      { id: "calendar", label: "Calendar" },
    ],
  },
  { group: "Write", items: [{ id: "books", label: "Books" }] },
  {
    group: "Train and play",
    items: [
      { id: "dojo", label: "Dojo" },
      { id: "life", label: "Life" },
      { id: "chess", label: "Chess" },
    ],
  },
];

/** The question "Ask about this" sends for a finding. */
function findingQuestion(f: Finding): string {
  return `My Kakusei check found this: "${f.title}". ${f.detail} What does it mean for me, and what should I do?`;
}
type Filter = "problems" | "tips" | "hardware" | "good";
type FixAction = Extract<Action, { kind: "fix" }>;

/** What the fix flow is showing right now. */
type Dialog =
  | { kind: "confirm"; action: FixAction }
  | { kind: "startup" }
  | { kind: "apps"; focus: string | null }
  | { kind: "keep"; record: ChangeRecord };

const SCAN_STEPS = [
  "Measuring CPU load…",
  "Checking memory…",
  "Reading display settings…",
  "Checking graphics drivers…",
  "Looking at startup apps…",
];

import { errMsg } from "./format";

/** Where the page the app was last on is remembered, to open on it next time. */
const LAST_PAGE = "kakusei.page";
const PAGES = new Set<string>(NAV.flatMap((g) => g.items.map((it) => it.id)));

function lastPage(): Page {
  try {
    const p = localStorage.getItem(LAST_PAGE);
    if (p && PAGES.has(p)) return p as Page;
  } catch {
    // Storage can be off; start on Scan.
  }
  return "scan";
}

/** How long a message stays up: longer ones longer, so there's time to read them. */
export const toastMs = (msg: string) => Math.min(10_000, 3600 + 45 * Math.max(0, msg.length - 60));

export default function App() {
  const [page, setPage] = useState<Page>(lastPage);
  const [visited, setVisited] = useState<Set<Page>>(() => new Set(["scan", lastPage()]));
  const [state, setState] = useState<State>({ kind: "idle" });
  /** Score of the first scan this session, for the before/after badge. */
  const [firstScore, setFirstScore] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [applying, setApplying] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [sending, setSending] = useState(false);
  /** Finished scans this session, so dialogs can tell a fresh score from a stale one. */
  const [scans, setScans] = useState(0);
  const [changesKey, setChangesKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [legal, setLegal] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  const [version, setVersion] = useState<string>(__APP_VERSION__);
  const [family, setFamily] = useState<FamilyStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [askRequest, setAskRequest] = useState<AskRequest | null>(null);
  /** The calendar asking the Journal for a day, and the other way round. */
  const [journalRequest, setJournalRequest] = useState<JournalRequest | null>(null);
  const [calendarRequest, setCalendarRequest] = useState<{ seq: number; day: string } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const lastReport = useRef<ScanReport | null>(null);
  const admin = useAdminSession();

  useEffect(() => {
    if (isDesktop) getVersion().then(setVersion).catch(() => {});
    familyStatus().then(setFamily).catch(() => {});
  }, []);

  const notify = useCallback((msg: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = window.setTimeout(() => setToast(null), toastMs(msg));
  }, []);
  // The auto clicker's hotkeys and Roblox stay-awake start once Kakusei is up (after the Terms).
  useEffect(() => {
    clickerWake()
      .then((taken) => taken.length && notify(`Another app already uses ${taken.join(", ")}: pick other auto clicker hotkeys on the Auto clicker page.`))
      .catch(() => {});
  }, [notify]);
  const look = useLook(notify);
  const still = useStill(look.status.look);
  const player = usePlayerState(notify);
  /** The pointer is on the message: keep it up until it leaves. */
  const holdToast = () => window.clearTimeout(toastTimer.current);
  const releaseToast = () => {
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2500);
  };
  const closeToast = () => {
    window.clearTimeout(toastTimer.current);
    setToast(null);
  };

  function go(p: Page) {
    setPage(p);
    setVisited((v) => (v.has(p) ? v : new Set(v).add(p)));
    try {
      localStorage.setItem(LAST_PAGE, p);
    } catch {
      // Not remembered this time; nothing else depends on it.
    }
  }

  const writeJournal = useCallback((r: WriteRequest) => {
    setJournalRequest((x) => ({ ...r, seq: (x?.seq ?? 0) + 1 }));
    setPage("journal");
    setVisited((v) => (v.has("journal") ? v : new Set(v).add("journal")));
  }, []);
  const openCalendar = useCallback((day: string) => {
    setCalendarRequest((x) => ({ day, seq: (x?.seq ?? 0) + 1 }));
    setPage("calendar");
    setVisited((v) => (v.has("calendar") ? v : new Set(v).add("calendar")));
  }, []);

  /** Opens Ask Kakusei and asks `question`. */
  const ask = useCallback((question: string) => {
    setAskRequest({ question, nonce: Date.now() });
    setPage("ask");
    setVisited((v) => (v.has("ask") ? v : new Set(v).add("ask")));
  }, []);

  function finishScan(report: ScanReport) {
    if (!lastReport.current) setFirstScore(report.score);
    lastReport.current = report;
    setState({ kind: "done", report });
    setScans((n) => n + 1);
  }

  async function scan() {
    setState({ kind: "scanning" });
    try {
      finishScan(await runScan());
    } catch (e) {
      setState({ kind: "error", message: errMsg(e) });
    }
  }

  /** Rescan in the background, keeping the current results on screen. */
  const refresh = useCallback(async () => {
    if (!lastReport.current) return;
    setRefreshing(true);
    try {
      finishScan(await runScan());
    } catch (e) {
      notify(`Couldn't rescan: ${errMsg(e)}`);
    } finally {
      setRefreshing(false);
    }
  }, [notify]);

  /** Something changed the PC (fix, undo, cleanup): update everything. */
  const changed = useCallback(() => {
    setChangesKey((k) => k + 1);
    refresh();
  }, [refresh]);

  /** A Roblox action was added to the change log (it doesn't touch this PC). */
  const logged = useCallback(() => setChangesKey((k) => k + 1), []);

  async function onShortcut(f: Finding) {
    if (!f.shortcut) return;
    try {
      await openShortcut(f.shortcut.id);
    } catch (e) {
      notify(errMsg(e));
    }
  }

  function onAction(f: Finding) {
    const a = f.action;
    if (!a) return;
    if (a.kind === "openCleanup") go("clean");
    else if (a.kind === "chooseStartupApps") setDialog({ kind: "startup" });
    else if (a.kind === "closeApps") setDialog({ kind: "apps", focus: a.app });
    else setDialog({ kind: "confirm", action: a });
  }

  async function apply(request: FixRequest) {
    setApplying(true);
    try {
      const records = await applyFix(request);
      if (request.type === "setRefreshRate" && records[0]) {
        // The screen may have gone black: ask, and switch back on its own.
        setDialog({ kind: "keep", record: records[0] });
        setChangesKey((k) => k + 1);
        return;
      }
      setDialog(null);
      notify(records.length === 1 ? `Done: ${records[0].title}.` : `Done: ${records.length} changes made.`);
      changed();
    } catch (e) {
      setDialog(null);
      notify(errMsg(e));
    } finally {
      setApplying(false);
    }
  }

  async function revertDisplay(record: ChangeRecord) {
    setDialog(null);
    try {
      await undoChange(record.id);
      notify("Switched back to your previous refresh rate.");
    } catch (e) {
      notify(`Couldn't switch back: ${errMsg(e)}`);
    }
    changed();
  }

  async function saveScan(report: ScanReport) {
    setSaving(true);
    try {
      notify(`Saved to ${await saveReport("pc", "scan", report)}`);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  async function copyReport(report: ScanReport) {
    try {
      await copyClaudeReport(report);
      notify("Report copied. Paste it into Claude to ask what to do, or to keep working on Kakusei.");
    } catch {
      notify("Couldn't access the clipboard.");
    }
  }

  const report = state.kind === "done" ? state.report : null;

  return (
    <AdminProvider value={admin}>
    <PlayerContext.Provider value={player}>
    <Wallpaper look={look.status.look} path={look.status.wallpaperPath} still={still} />
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <Logo />
          <span className="brand-name">Kakusei</span>
          <span className="brand-jp" lang="ja" title="kakusei: awakening">
            覚醒
          </span>
        </div>
        <nav className="side-nav" aria-label="Sections">
          {NAV.map((g) => (
            <div key={g.group ?? "top"} className="nav-group">
              {g.group && <span className="nav-group-label">{g.group}</span>}
              {g.items.map((it) => (
                <NavItem key={it.id} page={it.id} active={page === it.id} onClick={() => go(it.id)} accent={it.id === "ask"}>
                  <Icon name={it.id} />
                  {it.label}
                </NavItem>
              ))}
            </div>
          ))}
        </nav>
        {admin.password && (
          <div className="side-admin" role="status">
            <span className="status-dot" aria-hidden />
            <span>Admin unlocked</span>
            <button
              className="btn small ghost"
              onClick={() => {
                admin.lock();
                notify("Locked. The admin password is needed again for the built-in emulator, cheats, mods, creatures and the save editor.");
              }}
            >
              Lock
            </button>
          </div>
        )}
        <div className="side-foot">
          <VersionChip version={version} />
          <button className="side-legal" onClick={() => setLegal(true)}>
            Legal
          </button>
          <button className="side-legal" onClick={() => setDataOpen(true)}>
            Your data
          </button>
        </div>
      </aside>

      <div className="main-col">
      {page === "scan" && report && (
        <header className="topbar">
          <div className="topbar-actions">
            <button className="btn ghost" onClick={() => copyReport(report)}>
              Copy report for Claude
            </button>
            <button className="btn ghost" onClick={() => setSending(true)}>
              Send to the developer
            </button>
            <button className="btn ghost" onClick={() => saveScan(report)} disabled={saving}>
              {saving ? "Saving…" : "Save report"}
            </button>
            <button className="btn primary" onClick={scan} disabled={refreshing}>
              Scan again
            </button>
          </div>
        </header>
      )}

      <UpdateBanner />

      {family?.enabled && page !== "family" && (
        <div className="family-banner" role="status">
          <span className="status-dot" aria-hidden />
          Family controls are on for this PC. Browsers show "managed by your organization".
          <button className="linkish" onClick={() => go("family")}>
            See the rules
          </button>
        </div>
      )}

      {!isDesktop && (
        <div className="preview-banner">
          Browser preview: this shows <strong>sample data</strong>, not your PC, and nothing is changed. Run the desktop
          app to scan for real.
        </div>
      )}

      <main>
        {visited.has("ask") && (
          <div hidden={page !== "ask"} data-page="ask">
            <AskPage notify={notify} request={askRequest} />
          </div>
        )}
        <div hidden={page !== "scan"} data-page="scan">
          {state.kind === "idle" && <Hero onScan={scan} />}
          {state.kind === "scanning" && <Scanning />}
          {state.kind === "error" && (
            <div className="hero">
              <h1>Scan failed</h1>
              <p className="muted">{state.message}</p>
              <button className="btn primary big" onClick={scan}>
                Try again
              </button>
            </div>
          )}
          {report && (
            <Results
              report={report}
              firstScore={firstScore}
              refreshing={refreshing}
              busy={applying || dialog !== null || optimizing}
              onShortcut={onShortcut}
              onAction={onAction}
              onAsk={(f) => ask(findingQuestion(f))}
              onOptimize={() => setOptimizing(true)}
            />
          )}
        </div>
        {visited.has("clean") && (
          <div hidden={page !== "clean"} data-page="clean">
            <CleanupPage notify={notify} onChanged={changed} />
          </div>
        )}
        {visited.has("network") && (
          <div hidden={page !== "network"} data-page="network">
            <NetworkPage notify={notify} onAsk={(f) => ask(findingQuestion(f))} />
          </div>
        )}
        {visited.has("games") && (
          <div hidden={page !== "games"} data-page="games">
            <GameSettingsPage notify={notify} onChanged={changed} refreshKey={changesKey} />
          </div>
        )}
        {visited.has("retro") && (
          <div hidden={page !== "retro"} data-page="retro">
            <RetroPage notify={notify} active={page === "retro"} onLogged={logged} />
          </div>
        )}
        {visited.has("clicker") && (
          <div hidden={page !== "clicker"} data-page="clicker">
            <ClickerPage notify={notify} active={page === "clicker"} />
          </div>
        )}
        {visited.has("playstation") && (
          <div hidden={page !== "playstation"} data-page="playstation">
            <PlayStationPage notify={notify} />
          </div>
        )}
        {visited.has("admin") && (
          <div hidden={page !== "admin"} data-page="admin">
            <AdminPage notify={notify} active={page === "admin"} onAsk={ask} />
          </div>
        )}
        {visited.has("roblox") && (
          <div hidden={page !== "roblox"} data-page="roblox">
            <RobloxPage
              notify={notify}
              active={page === "roblox"}
              onAsk={ask}
              onLogged={logged}
              report={report}
              scanning={state.kind === "scanning" || refreshing}
              busy={applying || dialog !== null}
              onScan={report ? refresh : scan}
              onAction={onAction}
              onShortcut={onShortcut}
            />
          </div>
        )}
        {visited.has("devices") && (
          <div hidden={page !== "devices"} data-page="devices">
            <DevicesPage notify={notify} active={page === "devices"} onAsk={ask} />
          </div>
        )}
        {visited.has("phone") && (
          <div hidden={page !== "phone"} data-page="phone">
            <PhonePage notify={notify} active={page === "phone"} />
          </div>
        )}
        {visited.has("family") && (
          <div hidden={page !== "family"} data-page="family">
            <FamilyPage notify={notify} active={page === "family"} onStatus={setFamily} />
          </div>
        )}
        {visited.has("changes") && (
          <div hidden={page !== "changes"} data-page="changes">
            <ChangesPage notify={notify} onChanged={changed} refreshKey={changesKey} />
          </div>
        )}
        {visited.has("looks") && (
          <div hidden={page !== "looks"} data-page="looks">
            <LooksPage look={look} still={still} notify={notify} />
          </div>
        )}
        {visited.has("music") && (
          <div hidden={page !== "music"} data-page="music">
            <MusicPage notify={notify} />
          </div>
        )}
        {visited.has("journal") && (
          <div hidden={page !== "journal"} data-page="journal">
            <JournalPage notify={notify} active={page === "journal"} request={journalRequest} onOpenCalendar={openCalendar} />
          </div>
        )}
        {visited.has("calendar") && (
          <div hidden={page !== "calendar"} data-page="calendar">
            <CalendarPage notify={notify} active={page === "calendar"} request={calendarRequest} onWrite={writeJournal} onOpenJournal={() => go("journal")} />
          </div>
        )}
        {visited.has("books") && (
          <div hidden={page !== "books"} data-page="books">
            <Suspense fallback={<div className="page"><p className="sub">Opening Books…</p></div>}>
              <BooksPage notify={notify} active={page === "books"} />
            </Suspense>
          </div>
        )}
        {visited.has("dojo") && (
          <div hidden={page !== "dojo"} data-page="dojo">
            <DojoPage notify={notify} active={page === "dojo"} />
          </div>
        )}
        {visited.has("life") && (
          <div hidden={page !== "life"} data-page="life">
            <LifePage notify={notify} active={page === "life"} />
          </div>
        )}
        {visited.has("chess") && (
          <div hidden={page !== "chess"} data-page="chess">
            <Suspense fallback={<div className="page"><p className="sub">Setting up the board…</p></div>}>
              <ChessPage notify={notify} active={page === "chess"} />
            </Suspense>
          </div>
        )}
      </main>
      <PlayerBar onOpen={() => go("music")} />
      </div>

      {dialog?.kind === "confirm" && (
        <Modal
          title={`${dialog.action.label}?`}
          busy={applying}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={applying}>
                Cancel
              </button>
              <button className="btn primary" onClick={() => apply(dialog.action.request)} disabled={applying}>
                {applying ? "Applying…" : dialog.action.label}
              </button>
            </>
          }
        >
          <p>{dialog.action.explain}</p>
          <p className="muted">You can undo this any time from Changes.</p>
        </Modal>
      )}

      {dialog?.kind === "startup" && report && (
        <StartupPicker
          items={report.snapshot.startupItems ?? []}
          busy={applying}
          onCancel={() => setDialog(null)}
          onApply={(ids) => apply({ type: "disableStartupApps", ids })}
        />
      )}

      {dialog?.kind === "apps" && (
        <AppsPicker
          focus={dialog.focus}
          busy={applying}
          onCancel={() => setDialog(null)}
          onApply={(ids) => apply({ type: "closeApps", ids })}
        />
      )}

      {optimizing && (
        <OptimizeDialog
          score={report?.score ?? null}
          scans={scans}
          blocked={dialog !== null}
          notify={notify}
          onClose={() => setOptimizing(false)}
          onChanged={changed}
          onDisplayChange={(record) => {
            setChangesKey((k) => k + 1);
            setDialog({ kind: "keep", record });
          }}
        />
      )}

      {sending && report && <SendDiagnosticsDialog scan={report} notify={notify} onClose={() => setSending(false)} />}

      {dialog?.kind === "keep" && (
        <KeepChangesDialog
          title={dialog.record.title}
          onKeep={() => {
            setDialog(null);
            notify(`Done: ${dialog.record.title}.`);
            changed();
          }}
          onRevert={() => revertDisplay(dialog.record)}
        />
      )}

      {legal && <LegalDialog version={version} notify={notify} onClose={() => setLegal(false)} />}
      {dataOpen && <YourDataDialog notify={notify} onClose={() => setDataOpen(false)} onOpen={go} />}
      <Reminders onOpen={openCalendar} />
      {toast && (
        <div className="toast" role="status" onMouseEnter={holdToast} onMouseLeave={releaseToast}>
          {toast}
          <button className="toast-close" onClick={closeToast} aria-label="Close the message" title="Close">
            <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden>
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}
    </div>
    </PlayerContext.Provider>
    </AdminProvider>
  );
}

function NavItem(props: { page: string; active: boolean; onClick: () => void; children: ReactNode; accent?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  // The page that's open stays in sight in a sidebar that scrolls (a short window, or opening on the last page).
  useEffect(() => {
    const el = ref.current;
    const box = el?.closest(".sidebar");
    if (!props.active || !el || !box) return;
    // Scrolls the sidebar only, never the page.
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const bottom = Math.min(b.bottom, window.innerHeight);
    if (r.bottom > bottom) box.scrollTop += r.bottom - bottom + 12;
    else if (r.top < b.top) box.scrollTop -= b.top - r.top + 12;
  }, [props.active]);
  return (
    <button
      ref={ref}
      className={`nav-item ${props.active ? "active" : ""} ${props.accent ? "accent" : ""}`}
      data-page={props.page}
      aria-current={props.active ? "page" : undefined}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function Hero({ onScan }: { onScan: () => void }) {
  return (
    <div className="hero">
      <div className="hero-mark">
        <Logo size={72} />
      </div>
      <p className="eyebrow">
        <span lang="ja">覚醒</span> kakusei · awakening
      </p>
      <h1>Awaken your PC's true power</h1>
      <p className="muted hero-sub">
        Most laggy PCs aren't slow, they're held back. Kakusei finds what's actually causing stutter and low FPS
        (refresh rate, RAM pressure, background hogs, drivers, power settings, startup apps), explains each one in
        plain English, and fixes the ones it safely can.
      </p>
      <button className="btn primary big" onClick={onScan}>
        Scan my PC
      </button>
      <p className="fineprint">
        The scan only reads. Nothing changes until you click a fix, and every fix can be undone. Takes about 2 seconds.
      </p>
    </div>
  );
}

function Scanning() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setStep((s) => (s + 1) % SCAN_STEPS.length), 420);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="hero">
      <div className="spinner" aria-hidden />
      <h2>Scanning your PC</h2>
      <p className="muted" aria-live="polite">
        {SCAN_STEPS[step]}
      </p>
    </div>
  );
}

function Results(props: {
  report: ScanReport;
  firstScore: number | null;
  refreshing: boolean;
  busy: boolean;
  onShortcut: (f: Finding) => void;
  onAction: (f: Finding) => void;
  onAsk: (f: Finding) => void;
  onOptimize: () => void;
}) {
  const { report } = props;
  const problems = report.findings.filter((f) => !f.hardware && (f.severity === "critical" || f.severity === "warning"));
  const tips = report.findings.filter((f) => !f.hardware && f.severity === "info");
  const hardware = report.findings.filter((f) => f.hardware && f.severity !== "good");
  const good = report.findings.filter((f) => f.severity === "good");
  const [filter, setFilter] = useState<Filter>(problems.length ? "problems" : tips.length ? "tips" : "good");

  const shown = { problems, tips, hardware, good }[filter];
  const fixable = problems.filter((f) => f.action).length;

  const s = report.snapshot;
  const gpu = s.gpus.find((g) => g.vendor !== "virtual") ?? s.gpus[0];
  const delta = props.firstScore === null ? 0 : report.score - props.firstScore;

  return (
    <div className="results">
      <section className="summary card">
        <ScoreRing score={report.score} />
        <div className="summary-text">
          <div className="verdict-row">
            <h1>{report.verdict}</h1>
            {delta !== 0 && (
              <span className={`delta ${delta > 0 ? "up" : "down"}`} title={`Your first scan scored ${props.firstScore}`}>
                {delta > 0 ? "▲" : "▼"} {delta > 0 ? "+" : "−"}
                {Math.abs(delta)} since your first scan ({props.firstScore} → {report.score})
              </span>
            )}
            {props.refreshing && <span className="sub refreshing">Updating…</span>}
          </div>
          <p className="machine">
            {[s.cpu.brand, gpu?.name, `${Math.round(s.memory.totalBytes / 1024 ** 3)} GB RAM`, s.os.name]
              .filter(Boolean)
              .join("  ·  ")}
          </p>
          <div className="counts">
            <Count sev="critical" n={report.counts.critical} label="fix now" />
            <Count sev="warning" n={report.counts.warning} label="warnings" />
            <Count sev="info" n={report.counts.info} label="tips" />
            <Count sev="good" n={report.counts.good} label="look good" />
          </div>
          {fixable > 0 && (
            <p className="fixable-note">
              {fixable === 1 ? "1 problem" : `${fixable} problems`} can be fixed right here, and every fix can be undone.
            </p>
          )}
          {hardware.length > 0 && (
            <p className="sub hardware-note">
              Not counted in your score: {hardware.map((f) => f.title).join(", ")}. Only an upgrade changes{" "}
              {hardware.length === 1 ? "that" : "those"}, so you can still reach 100.
            </p>
          )}
          <div className="summary-actions">
            <button className="btn primary" onClick={props.onOptimize} disabled={props.busy}>
              Optimize everything
            </button>
            <span className="sub">One checklist of every fix, cleanup and tweak. All of it can be undone.</span>
          </div>
        </div>
      </section>

      <div className="grid">
        <section className="findings">
          <div className="tabs" role="tablist">
            <Tab active={filter === "problems"} onClick={() => setFilter("problems")} n={problems.length}>
              Problems
            </Tab>
            <Tab active={filter === "tips"} onClick={() => setFilter("tips")} n={tips.length}>
              Tips
            </Tab>
            {hardware.length > 0 && (
              <Tab active={filter === "hardware"} onClick={() => setFilter("hardware")} n={hardware.length}>
                Hardware
              </Tab>
            )}
            <Tab active={filter === "good"} onClick={() => setFilter("good")} n={good.length}>
              Looks good
            </Tab>
          </div>
          {shown.length === 0 ? (
            <div className="empty card">{filter === "problems" ? "No problems found. Nice." : "Nothing here."}</div>
          ) : (
            <>
              {filter === "hardware" && (
                <p className="muted tab-note">
                  These are limits of the parts in this PC, not settings. They never lower your score, so a PC with a
                  small amount of RAM or a hard drive can still reach 100.
                </p>
              )}
              {shown.map((f, i) => (
                <FindingCard
                  key={`${f.id}-${i}`}
                  finding={f}
                  busy={props.busy}
                  onShortcut={props.onShortcut}
                  onAction={props.onAction}
                  onAsk={props.onAsk}
                />
              ))}
            </>
          )}
          {s.collectionErrors.length > 0 && (
            <div className="card collect-errors">
              <strong>Some checks couldn't run</strong>
              <ul>
                {s.collectionErrors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
        <SystemPanel snapshot={s} />
      </div>
    </div>
  );
}

function Count({ sev, n, label }: { sev: Severity; n: number; label: string }) {
  return (
    <span className={`count sev-${sev} ${n === 0 ? "zero" : ""}`}>
      <span className="dot" />
      <strong>{n}</strong> {label}
    </span>
  );
}

function Tab(props: { active: boolean; onClick: () => void; n: number; children: ReactNode }) {
  return (
    <button role="tab" aria-selected={props.active} className={`tab ${props.active ? "active" : ""}`} onClick={props.onClick}>
      {props.children}
      <span className="tab-n">{props.n}</span>
    </button>
  );
}
