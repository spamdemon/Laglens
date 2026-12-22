import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import {
  isDesktop,
  journalChangePassword,
  journalDelete,
  journalEmptyTrash,
  journalErase,
  journalExportBackup,
  journalExportEntry,
  journalImportBackup,
  journalLock,
  journalNewRecoveryKey,
  journalPickBackup,
  journalPurge,
  journalRecover,
  journalRestore,
  journalSave,
  journalSetSettings,
  journalSetUp,
  journalStatus,
  journalTouch,
  journalUnlock,
  journalView,
  onJournalLocked,
  calendarRange,
} from "../api";
import "../calendar/calendar.css";
import { announce, CALENDAR_CHANGED, JOURNAL_LOCKED, JOURNAL_OPENED, setCaptureProtection } from "../protect";
import { parseWhen, timeLabel, now as clockNow, stamp } from "../calendar/dates";
import { Modal } from "../components/Modal";
import { Toggle } from "../components/Toggle";
import { ago, bytes, errMsg } from "../format";

/** A file size: KB under a megabyte. */
const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : b < 10 * 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : bytes(b));
import type { CalendarOccurrence, JournalEntry, JournalEntryInput, JournalKind, JournalLogEvent, JournalRequest, JournalSettings, JournalStatus, JournalView } from "../types";
import { JournalCheck } from "../writing/JournalCheck";

const LOCKED = /journal is locked/i;
const MIN_PASSWORD = 8;

// ---------------------------------------------------------------- days

const pad2 = (n: number) => String(n).padStart(2, "0");
/** The local calendar day, YYYY-MM-DD. */
export function dayOf(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
const today = () => dayOf(new Date());
function parseDay(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return dayOf(d);
}
/** "Today", "Yesterday", or "Mon 14 Dec" (with the year when it isn't this year). */
function dayLabel(day: string): string {
  if (day === today()) return "Today";
  if (day === addDays(today(), -1)) return "Yesterday";
  const d = parseDay(day);
  const thisYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }) });
}
const entryDay = (e: JournalEntry) => e.day ?? dayOf(new Date(e.created * 1000));
/** When an entry sorts: journal entries by their day, others by when they last changed. */
const when = (e: JournalEntry) => (e.kind === "journal" && e.day ? parseDay(e.day).getTime() / 1000 + (e.created % 86_400) / 1e6 : e.updated);

// ---------------------------------------------------------------- moods and kinds

export const MOODS: { n: number; face: string; label: string }[] = [
  { n: 1, face: "😣", label: "Awful" },
  { n: 2, face: "🙁", label: "Bad" },
  { n: 3, face: "😐", label: "Okay" },
  { n: 4, face: "🙂", label: "Good" },
  { n: 5, face: "😄", label: "Great" },
];
const moodOf = (n: number | null) => MOODS.find((m) => m.n === n);
const KINDS: { kind: JournalKind; label: string; plural: string }[] = [
  { kind: "journal", label: "Journal", plural: "Journal" },
  { kind: "note", label: "Note", plural: "Notes" },
  { kind: "dump", label: "Dump", plural: "Dumps" },
];

function entryName(e: { title: string; body: string; kind: JournalKind }): string {
  const t = e.title.trim();
  if (t) return t;
  const first = e.body.trim().split("\n")[0]?.trim() ?? "";
  if (first) return first.length > 70 ? `${first.slice(0, 70)}…` : first;
  return e.kind === "journal" ? "Untitled entry" : e.kind === "note" ? "Untitled note" : "Empty dump";
}
const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** A rough guide to how hard a password is to guess. */
export function strength(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  const len = [...pw].length;
  if (!len) return { score: 0, label: "" };
  if (len < MIN_PASSWORD) return { score: 0, label: `Too short: at least ${MIN_PASSWORD} characters` };
  if (/^(password|qwerty|letmein|iloveyou|12345678|abc12345|kakusei)/i.test(pw) || [...pw].every((c) => c === pw[0])) return { score: 1, label: "Easy to guess" };
  const variety = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9\s]/].filter((r) => r.test(pw)).length;
  const multiWord = pw.trim().split(/\s+/).length >= 3;
  const pts = len + variety * 2 + (multiWord ? 6 : 0);
  if (pts >= 24) return { score: 3, label: "Strong" };
  if (pts >= 16) return { score: 2, label: "Okay. Longer is stronger." };
  return { score: 1, label: "Weak. Try a few words together." };
}

const LOG_TEXT: Record<JournalLogEvent["kind"], string> = {
  made: "Journal made",
  unlocked: "Opened with the password",
  "wrong-password": "Wrong password tried",
  recovered: "Opened with the recovery key, and a new password set",
  "password-changed": "Password changed",
  "recovery-key-made": "New recovery key made (the old one stopped working)",
  "backup-saved": "Encrypted copy saved",
  "backup-opened": "Entries brought in from a backup",
  "last-good-used": "The journal file failed its check; the last good copy was opened",
};

// ---------------------------------------------------------------- the page

type Tab = "write" | "memories" | "protection";

/** The journal: notes, journal entries and quick dumps, locked with its own password. */
export function JournalPage(props: {
  notify: (msg: string) => void;
  active: boolean;
  /** Open a day's entry (or a new one), from the calendar. */
  request?: JournalRequest | null;
  onOpenCalendar?: (day: string) => void;
}) {
  const { notify, active } = props;
  /** The last request from the calendar already opened. */
  const handled = useRef(0);
  const [status, setStatus] = useState<JournalStatus | null>(null);
  const [view, setView] = useState<JournalView | null>(null);
  /** The recovery key to show once, right after set-up. */
  const [recovery, setRecovery] = useState<string | null>(null);
  /** Why it locked, for the lock screen. */
  const [lockedWhy, setLockedWhy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const flushRef = useRef<(() => Promise<void>) | null>(null);

  const showLocked = useCallback((why: string | null) => {
    setView(null);
    setLockedWhy(why);
    announce(JOURNAL_LOCKED);
    journalStatus().then(setStatus).catch(() => {});
  }, []);

  /** Runs a journal command; a journal that locked meanwhile shows the lock screen. */
  const run = useCallback(
    async <T,>(f: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await f();
      } catch (e) {
        const m = errMsg(e);
        if (LOCKED.test(m)) showLocked("It locked itself after a while without use.");
        else notify(m);
        return undefined;
      }
    },
    [notify, showLocked],
  );

  useEffect(() => {
    if (!active) return;
    journalStatus()
      .then(async (st) => {
        setStatus(st);
        if (st.unlocked) setView(await journalView());
        else setView(null);
      })
      .catch((e) => (LOCKED.test(errMsg(e)) ? showLocked(null) : notify(`Couldn't open the journal: ${errMsg(e)}`)));
  }, [active, notify, showLocked]);

  /** Locks now: saves what's being typed first. */
  const lockNow = useCallback(
    async (why: string | null) => {
      try {
        await flushRef.current?.();
      } catch {
        // Already locked; nothing more to save.
      }
      await journalLock().catch(() => {});
      showLocked(why);
    },
    [showLocked],
  );

  // Leaving the page saves what's being typed; locked from the calendar, it shows its lock screen.
  useEffect(() => {
    if (!active) flushRef.current?.().catch(() => {});
  }, [active]);
  useEffect(() => {
    const locked = () => setView(null);
    window.addEventListener(JOURNAL_LOCKED, locked);
    return () => window.removeEventListener(JOURNAL_LOCKED, locked);
  }, []);

  // Out of screenshots, recordings and screen sharing while it's on screen.
  const hideFromCapture = view ? view.settings.hideFromCapture : true;
  useEffect(() => {
    setCaptureProtection("journal", active && hideFromCapture);
  }, [active, hideFromCapture]);
  useEffect(() => () => setCaptureProtection("journal", false), []);

  // Minimizing Kakusei locks it (the desktop app says when).
  useEffect(() => {
    let off: (() => void) | undefined;
    let gone = false;
    onJournalLocked(() => showLocked("It locked when Kakusei was minimized.")).then((u) => (gone ? u() : (off = u)));
    return () => {
      gone = true;
      off?.();
    };
  }, [showLocked]);

  // Locks itself: idle too long, Kakusei hidden, or the PC slept.
  const settings = view?.settings;
  const autoLock = settings?.autoLockMinutes ?? 0;
  const lockWhenHidden = settings?.lockWhenHidden ?? false;
  const open = !!view;
  useEffect(() => {
    if (!open) return;
    let last = Date.now();
    let tick = Date.now();
    let touched = Date.now();
    const activity = () => {
      last = Date.now();
      if (Date.now() - touched > 15_000) {
        touched = Date.now();
        journalTouch().catch((e) => LOCKED.test(errMsg(e)) && showLocked("It locked itself after a while without use."));
      }
    };
    const events = ["keydown", "pointerdown", "pointermove", "wheel"] as const;
    if (active) events.forEach((ev) => window.addEventListener(ev, activity, { passive: true }));
    const timer = window.setInterval(() => {
      const now = Date.now();
      const gap = now - tick;
      tick = now;
      if (gap > 90_000) void lockNow("It locked because the PC went to sleep.");
      else if (autoLock > 0 && now - last > autoLock * 60_000) void lockNow(`It locked itself after ${autoLock} minute${autoLock === 1 ? "" : "s"} without use.`);
    }, 5_000);
    const onHidden = () => {
      if (document.hidden && lockWhenHidden) void lockNow("It locked when Kakusei was hidden.");
    };
    document.addEventListener("visibilitychange", onHidden);
    const onKey = (e: KeyboardEvent) => {
      if (active && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        void lockNow(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, activity));
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, active, autoLock, lockWhenHidden, lockNow, showLocked]);

  function opened(v: JournalView) {
    setView(v);
    setLockedWhy(null);
    setNotice(v.notice);
    announce(JOURNAL_OPENED);
    journalStatus().then(setStatus).catch(() => {});
  }

  if (!status) return <p className="muted">Opening your journal…</p>;

  return (
    <div className="journal-page">
      {recovery ? (
        <RecoveryKeyCard
          recoveryKey={recovery}
          notify={notify}
          onDone={() => setRecovery(null)}
        />
      ) : !status.setUp ? (
        <SetUp
          onMade={(key, v) => {
            setStatus({ setUp: true, unlocked: true, waitSecs: 0, failedAttempts: 0 });
            setView(v);
            setRecovery(key);
          }}
        />
      ) : !view ? (
        <LockScreen
          status={status}
          why={props.request && props.request.seq !== handled.current ? `Unlock it to write about ${dayLabel(props.request.day)}.` : lockedWhy}
          notify={notify}
          onOpened={opened}
          onStatus={setStatus}
          onErased={() => {
            setStatus({ setUp: false, unlocked: false, waitSecs: 0, failedAttempts: 0 });
            setLockedWhy(null);
            notify("The journal went to the Recycle Bin, still encrypted. You can make a new one.");
          }}
        />
      ) : (
        <OpenJournal
          view={view}
          setView={setView}
          run={run}
          notify={notify}
          notice={notice}
          onDismissNotice={() => setNotice(null)}
          onLock={() => lockNow(null)}
          request={props.request ?? null}
          handled={handled}
          onOpenCalendar={props.onOpenCalendar}
          onErased={() => {
            setView(null);
            setStatus({ setUp: false, unlocked: false, waitSecs: 0, failedAttempts: 0 });
            notify("The journal went to the Recycle Bin, still encrypted. You can make a new one.");
          }}
          flushRef={flushRef}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- set up

function PasswordMeter(props: { password: string }) {
  const s = strength(props.password);
  if (!props.password) return null;
  return (
    <div className={`pw-meter s${s.score}`} aria-live="polite">
      <div className="pw-bars" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={i <= s.score ? "on" : ""} />
        ))}
      </div>
      <span>{s.label}</span>
    </div>
  );
}

function SetUp(props: { onMade: (recoveryKey: string, v: JournalView) => void }) {
  const [pw, setPw] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function make() {
    setError(null);
    if ([...pw].length < MIN_PASSWORD) return setError(`Make the journal password at least ${MIN_PASSWORD} characters. A few words you'll remember work well.`);
    if (pw !== again) return setError("The two passwords don't match.");
    setBusy(true);
    try {
      const r = await journalSetUp(pw);
      setPw("");
      setAgain("");
      props.onMade(r.recoveryKey, r.view);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="journal-start">
      <div className="page-head">
        <div>
          <h1>Journal</h1>
          <p className="muted">Notes, a diary and a place to dump whatever's in your head. Locked with its own password, and only you have it.</p>
        </div>
      </div>
      <div className="journal-setup">
        <section className="card journal-setup-form">
          <h2>Make your journal</h2>
          <p className="muted">Pick a journal password. It isn't the admin password, and nobody else's password opens it, including the admin's.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void make();
            }}
          >
            <label className="field">
              <span className="field-label">Journal password</span>
              <input type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" data-autofocus autoFocus />
            </label>
            <PasswordMeter password={pw} />
            <label className="field">
              <span className="field-label">Type it again</span>
              <input type={show ? "text" : "password"} value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
            </label>
            <label className="check">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show the password
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="btn primary" type="submit" disabled={busy}>
              {busy ? "Making it…" : "Make my journal"}
            </button>
          </form>
        </section>
        <section className="card journal-promise">
          <h2>How it's kept safe</h2>
          <ul className="journal-checks">
            <li>Encrypted on this PC with your password. The file is unreadable without it.</li>
            <li>Wrong passwords make the next try wait longer, and every try is listed for you.</li>
            <li>Locks itself when you leave it, and Kakusei forgets the key and your words when it does.</li>
            <li>Hidden from screenshots and screen sharing while it's open.</li>
            <li>Ask Kakusei can't read it, and it's never in reports or diagnostics.</li>
            <li>An encrypted backup each day, and a Trash that keeps things 30 days.</li>
          </ul>
          <p className="sub">
            Next you'll get a recovery key: the only way in if you forget the password. There's no back door, so keep it somewhere safe.
          </p>
        </section>
      </div>
    </div>
  );
}

function RecoveryKeyBody(props: { recoveryKey: string; fresh: boolean; notify: (m: string) => void; kept: boolean; setKept: (k: boolean) => void }) {
  return (
    <>
      <p className="muted">
        If you forget the journal password, this key is the only way in. Write it down on paper or keep it in a password manager, somewhere other than this
        PC. Kakusei shows it only now{props.fresh ? ", and the old key has stopped working" : ""}.
      </p>
      <code className="recovery-key" aria-label="Recovery key">
        {props.recoveryKey}
      </code>
      <div className="row-actions">
        <button
          className="btn small"
          onClick={() =>
            navigator.clipboard
              .writeText(props.recoveryKey)
              .then(() => props.notify("Copied. Paste it somewhere safe, then copy something else so it's not left on the clipboard."))
              .catch(() => props.notify("Couldn't copy it. Write it down instead."))
          }
        >
          Copy
        </button>
      </div>
      <label className="check">
        <input type="checkbox" checked={props.kept} onChange={(e) => props.setKept(e.target.checked)} /> I've saved my recovery key somewhere safe
      </label>
    </>
  );
}

/** Right after set-up: the recovery key, before the journal opens. */
function RecoveryKeyCard(props: { recoveryKey: string; notify: (m: string) => void; onDone: () => void }) {
  const [kept, setKept] = useState(false);
  return (
    <section className="card journal-recovery" aria-labelledby="recovery-title">
      <h2 id="recovery-title">Your journal is ready. Now save your recovery key</h2>
      <RecoveryKeyBody recoveryKey={props.recoveryKey} fresh={false} notify={props.notify} kept={kept} setKept={setKept} />
      <button className="btn primary" disabled={!kept} onClick={props.onDone}>
        Open my journal
      </button>
    </section>
  );
}

function NewKeyDialog(props: { recoveryKey: string; notify: (m: string) => void; onDone: () => void }) {
  const [kept, setKept] = useState(false);
  return (
    <Modal
      title="Your new recovery key"
      onClose={() => kept && props.onDone()}
      footer={
        <button className="btn primary" disabled={!kept} onClick={props.onDone}>
          Done
        </button>
      }
    >
      <div className="journal-recovery in-dialog">
        <RecoveryKeyBody recoveryKey={props.recoveryKey} fresh notify={props.notify} kept={kept} setKept={setKept} />
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- locked

function LockScreen(props: {
  status: JournalStatus;
  why: string | null;
  notify: (m: string) => void;
  onOpened: (v: JournalView) => void;
  onStatus: (s: JournalStatus) => void;
  onErased: () => void;
}) {
  const { status, onStatus } = props;
  const [mode, setMode] = useState<"password" | "recovery">("password");
  const [pw, setPw] = useState("");
  const [key, setKey] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [erase, setErase] = useState(false);
  const [waitLeft, setWaitLeft] = useState(status.waitSecs);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setWaitLeft(status.waitSecs), [status]);
  useEffect(() => {
    if (waitLeft <= 0) return;
    const t = window.setTimeout(() => setWaitLeft((w) => w - 1), 1000);
    return () => window.clearTimeout(t);
  }, [waitLeft]);
  useEffect(() => {
    if (waitLeft === 0) inputRef.current?.focus();
  }, [waitLeft, mode]);

  async function attempt(f: () => Promise<JournalView>) {
    setError(null);
    setBusy(true);
    try {
      const v = await f();
      setPw("");
      setKey("");
      setNext("");
      setAgain("");
      props.onOpened(v);
    } catch (e) {
      setError(errMsg(e));
      setPw("");
      journalStatus().then(onStatus).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="journal-lock">
      <section className="card journal-lock-card">
        <div className="lock-mark" aria-hidden>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <h1>Your journal is locked</h1>
        {props.why && <p className="muted lock-why">{props.why}</p>}
        {mode === "password" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (pw) void attempt(() => journalUnlock(pw));
            }}
          >
            <label className="field">
              <span className="field-label">Journal password</span>
              <input ref={inputRef} type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" disabled={waitLeft > 0} autoFocus />
            </label>
            {!isDesktop && <p className="sub preview-hint">In this preview the password is {"kakusei-demo"}.</p>}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {waitLeft > 0 && (
              <p className="lock-wait" role="status">
                Try again in <span className="countdown">{waitLeft}</span> s
              </p>
            )}
            <button className="btn primary" type="submit" disabled={busy || !pw || waitLeft > 0}>
              {busy ? "Unlocking…" : "Unlock"}
            </button>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              if ([...next].length < MIN_PASSWORD) return setError(`Make the new password at least ${MIN_PASSWORD} characters.`);
              if (next !== again) return setError("The two new passwords don't match.");
              void attempt(() => journalRecover(key, next));
            }}
          >
            <p className="muted">Your recovery key opens the journal, and you pick a new password. The old password stops working.</p>
            <label className="field">
              <span className="field-label">Recovery key</span>
              <input ref={inputRef} className="mono" value={key} onChange={(e) => setKey(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX" autoComplete="off" spellCheck={false} disabled={waitLeft > 0} />
            </label>
            <label className="field">
              <span className="field-label">New journal password</span>
              <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
            </label>
            <PasswordMeter password={next} />
            <label className="field">
              <span className="field-label">Type it again</span>
              <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {waitLeft > 0 && (
              <p className="lock-wait" role="status">
                Try again in <span className="countdown">{waitLeft}</span> s
              </p>
            )}
            <button className="btn primary" type="submit" disabled={busy || !key || !next || waitLeft > 0}>
              {busy ? "Opening…" : "Open and set the new password"}
            </button>
          </form>
        )}
        <div className="lock-links">
          <button
            className="linkish"
            onClick={() => {
              setMode(mode === "password" ? "recovery" : "password");
              setError(null);
            }}
          >
            {mode === "password" ? "Forgot it? Use your recovery key" : "Use the password instead"}
          </button>
          <button className="linkish danger-link" onClick={() => setErase(true)}>
            Start over…
          </button>
        </div>
        {status.failedAttempts > 0 && !error && (
          <p className="sub lock-tries">
            {status.failedAttempts} wrong password{status.failedAttempts === 1 ? "" : "s"} since it was last opened.
          </p>
        )}
      </section>
      {erase && <EraseDialog onClose={() => setErase(false)} onErased={props.onErased} notify={props.notify} />}
    </div>
  );
}

function EraseDialog(props: { onClose: () => void; onErased: () => void; notify: (m: string) => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="Start over with a new journal?"
      busy={busy}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={busy}>
            Keep my journal
          </button>
          <button
            className="btn primary danger"
            disabled={busy || typed.trim().toUpperCase() !== "ERASE"}
            onClick={async () => {
              setBusy(true);
              try {
                await journalErase();
                props.onClose();
                props.onErased();
              } catch (e) {
                props.notify(errMsg(e));
                setBusy(false);
              }
            }}
          >
            Erase the journal
          </button>
        </>
      }
    >
      <p>
        The journal and its automatic backups go to the Recycle Bin, still encrypted. Without the password or recovery key, nobody can read them, not even
        you. Then you can make a new journal.
      </p>
      <label className="field">
        <span className="field-label">Type ERASE to confirm</span>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-autofocus />
      </label>
    </Modal>
  );
}

// ---------------------------------------------------------------- open

type Filter = "all" | JournalKind | "pinned" | "trash";
/** What's in the editor: an entry (once saved it has an id) under a key that stays the same while it's open. */
type Selected = { key: string; id: string | null; template: JournalEntryInput };
type Run = <T>(f: () => Promise<T>) => Promise<T | undefined>;

function inputOf(e: JournalEntry): JournalEntryInput {
  return { id: e.id, kind: e.kind, title: e.title, body: e.body, tags: [...e.tags], pinned: e.pinned, mood: e.mood, day: e.day };
}
let selSeq = 0;
const selectEntry = (e: JournalEntry): Selected => ({ key: `e${++selSeq}`, id: e.id, template: inputOf(e) });

function OpenJournal(props: {
  view: JournalView;
  setView: (f: JournalView | ((v: JournalView | null) => JournalView | null)) => void;
  run: Run;
  notify: (m: string) => void;
  notice: string | null;
  onDismissNotice: () => void;
  onLock: () => void;
  onErased: () => void;
  flushRef: MutableRefObject<(() => Promise<void>) | null>;
  request: JournalRequest | null;
  handled: MutableRefObject<number>;
  onOpenCalendar?: (day: string) => void;
}) {
  const { view, setView, run, notify } = props;
  const [tab, setTab] = useState<Tab>("write");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Selected | null>(null);
  const [dump, setDump] = useState("");
  const [showN, setShowN] = useState(150);
  const [confirm, setConfirm] = useState<{ kind: "export"; e: JournalEntry } | { kind: "purge"; e: JournalEntry } | { kind: "empty" } | null>(null);

  const live = useMemo(() => view.entries.filter((e) => e.deleted === null), [view.entries]);
  const trash = useMemo(() => view.entries.filter((e) => e.deleted !== null), [view.entries]);
  const count = (f: Filter) =>
    f === "all" ? live.length : f === "trash" ? trash.length : f === "pinned" ? live.filter((e) => e.pinned).length : live.filter((e) => e.kind === f).length;

  const list = useMemo(() => {
    const base = filter === "trash" ? trash : filter === "all" ? live : filter === "pinned" ? live.filter((e) => e.pinned) : live.filter((e) => e.kind === filter);
    const q = search.trim().toLowerCase();
    const tag = q.startsWith("#") ? q.slice(1) : null;
    const found = q
      ? base.filter((e) => (tag !== null ? e.tags.some((t) => t.toLowerCase().startsWith(tag)) : `${e.title}\n${e.body}\n${e.tags.join(" ")}`.toLowerCase().includes(q)))
      : base;
    return [...found].sort((a, b) => (filter !== "trash" && a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : when(b) - when(a)));
  }, [filter, live, trash, search]);

  const merge = useCallback(
    (e: JournalEntry) =>
      setView((v) => {
        if (!v) return v;
        const i = v.entries.findIndex((x) => x.id === e.id);
        const entries = i >= 0 ? v.entries.map((x) => (x.id === e.id ? e : x)) : [...v.entries, e];
        return { ...v, entries };
      }),
    [setView],
  );

  async function openNew(kind: JournalKind) {
    await props.flushRef.current?.();
    setTab("write");
    if (kind === "journal") {
      const existing = live.find((e) => e.kind === "journal" && e.day === today());
      if (existing) {
        setSelected(selectEntry(existing));
        if (filter !== "all" && filter !== "journal") setFilter("all");
        return;
      }
    }
    if (filter === "trash" || (filter !== "all" && filter !== "pinned" && filter !== kind)) setFilter("all");
    setSelected({ key: `n${++selSeq}`, id: null, template: { id: null, kind, title: "", body: "", tags: [], pinned: false, mood: null, day: kind === "journal" ? today() : null } });
  }

  /** A day's journal entry, or a new one for it (with a title, when one's given). */
  async function openDay(day: string, title?: string, entryId?: string) {
    await props.flushRef.current?.();
    setTab("write");
    setSearch("");
    setFilter("all");
    // Writing about an event opens its own entry (one with that title on that day, else a new one).
    const target =
      (entryId ? live.find((e) => e.id === entryId) : undefined) ??
      live.find((e) => e.kind === "journal" && e.day === day && (title === undefined || e.title.trim() === title.trim()));
    if (target) {
      setSelected(selectEntry(target));
      return;
    }
    setSelected({ key: `n${++selSeq}`, id: null, template: { id: null, kind: "journal", title: title ?? "", body: "", tags: [], pinned: false, mood: null, day } });
  }

  const request = props.request;
  useEffect(() => {
    if (!request || request.seq === props.handled.current) return;
    props.handled.current = request.seq;
    void openDay(request.day, request.title, request.entryId);
    // Only a new request opens a day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  async function saveDump() {
    const body = dump.trim();
    if (!body) return;
    const e = await run(() => journalSave({ id: null, kind: "dump", title: "", body, tags: [], pinned: false, mood: null, day: null }));
    if (e) {
      merge(e);
      setDump("");
      notify("Dumped. It's in Dumps, encrypted.");
    }
  }

  const current = selected?.id ? view.entries.find((e) => e.id === selected.id) : undefined;

  return (
    <div className="journal-open">
      <div className="page-head">
        <div>
          <h1>Journal</h1>
          <p className="muted journal-safe">
            <span className="status-dot" aria-hidden /> Unlocked · encrypted on this PC · locks itself{" "}
            {view.settings.autoLockMinutes > 0 ? `after ${view.settings.autoLockMinutes} min without use` : "only when you lock it"}
          </p>
        </div>
        <div className="head-actions">
          <button className="btn small primary" onClick={() => void openNew("journal")}>
            Today's entry
          </button>
          <button className="btn small" onClick={() => void openNew("note")}>
            New note
          </button>
          <button className="btn small ghost" onClick={props.onLock} title="Ctrl+L">
            Lock
          </button>
        </div>
      </div>

      {props.notice && (
        <div className="notice warning card journal-notice" role="alert">
          <p>{props.notice}</p>
          <button className="btn small ghost" onClick={props.onDismissNotice}>
            OK
          </button>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Journal">
        {(
          [
            ["write", "Write"],
            ["memories", "Memories"],
            ["protection", "Protection"],
          ] as const
        ).map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "write" && (
        <>
          <TodayPlans onOpenCalendar={props.onOpenCalendar} onWrite={(title) => void openDay(today(), title)} />
          <form
            className="card journal-dump"
            onSubmit={(e) => {
              e.preventDefault();
              void saveDump();
            }}
          >
            <textarea
              aria-label="Quick dump"
              placeholder="Dump it here: whatever's on your mind, no title needed. Ctrl+Enter saves."
              value={dump}
              onChange={(e) => setDump(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void saveDump();
                }
              }}
              rows={2}
            />
            <button className="btn small" type="submit" disabled={!dump.trim()}>
              Dump it
            </button>
          </form>

          <div className="journal-layout">
            <aside className="card journal-side">
              <input type="search" className="music-search journal-search" placeholder="Search, or #tag" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search the journal" />
              <div className="journal-filters" role="group" aria-label="Show">
                {(["all", "journal", "note", "dump", "pinned", "trash"] as Filter[]).map((f) => (
                  <button
                    key={f}
                    className={`chip-toggle ${filter === f ? "on" : ""}`}
                    aria-pressed={filter === f}
                    onClick={() => {
                      setFilter(f);
                      setShowN(150);
                    }}
                  >
                    {f === "all" ? "All" : f === "pinned" ? "Pinned" : f === "trash" ? "Trash" : KINDS.find((k) => k.kind === f)!.plural} <span className="tab-n">{count(f)}</span>
                  </button>
                ))}
              </div>
              {filter === "trash" && (
                <div className="journal-trash-head">
                  <span className="sub">Kept 30 days, then deleted for good.</span>
                  {trash.length > 0 && (
                    <button className="linkish" onClick={() => setConfirm({ kind: "empty" })}>
                      Empty the Trash
                    </button>
                  )}
                </div>
              )}
              <ul className="journal-list" aria-label="Entries">
                {list.length === 0 && (
                  <li className="sub journal-none">
                    {search ? "Nothing matches." : filter === "trash" ? "The Trash is empty." : view.entries.length === 0 ? "Nothing yet. Start with today's entry, or dump a thought above." : "Nothing here yet."}
                  </li>
                )}
                {list.slice(0, showN).map((e) => (
                  <li key={e.id}>
                    <button
                      className={`journal-item ${selected?.id === e.id ? "active" : ""}`}
                      aria-current={selected?.id === e.id ? "true" : undefined}
                      onClick={async () => {
                        await props.flushRef.current?.();
                        setSelected(selectEntry(e));
                      }}
                    >
                      <span className="journal-item-top">
                        <span className={`kind-dot k-${e.kind}`} aria-hidden />
                        <span className="journal-item-title">{entryName(e)}</span>
                        {e.pinned && (
                          <span className="pin" title="Pinned" aria-label="Pinned">
                            ★
                          </span>
                        )}
                        {e.mood && <span title={moodOf(e.mood)?.label}>{moodOf(e.mood)?.face}</span>}
                      </span>
                      <span className="journal-item-sub">
                        {e.kind === "journal" ? dayLabel(entryDay(e)) : `${KINDS.find((k) => k.kind === e.kind)!.label} · ${ago(e.updated)}`}
                        {e.tags.length > 0 && ` · ${e.tags.map((t) => `#${t}`).join(" ")}`}
                      </span>
                    </button>
                  </li>
                ))}
                {list.length > showN && (
                  <li>
                    <button className="linkish journal-more" onClick={() => setShowN((n) => n + 150)}>
                      Show {Math.min(150, list.length - showN)} more
                    </button>
                  </li>
                )}
              </ul>
            </aside>

            <section className="card journal-main">
              {selected && (current || !selected.id) ? (
                current?.deleted ? (
                  <TrashedEntry
                    e={current}
                    onRestore={async () => {
                      const v = await run(() => journalRestore(current.id));
                      if (v) {
                        setView(v);
                        notify(`Put back: "${entryName(current)}".`);
                      }
                    }}
                    onPurge={() => setConfirm({ kind: "purge", e: current })}
                  />
                ) : (
                  <Editor
                    key={selected.key}
                    template={selected.template}
                    allTags={[...new Set(live.flatMap((e) => e.tags))]}
                    run={run}
                    flushRef={props.flushRef}
                    onSaved={(e) => {
                      merge(e);
                      setSelected((s) => (s && s.key === selected.key ? { ...s, id: e.id } : s));
                    }}
                    onTrash={async (id) => {
                      const v = await run(() => journalDelete(id));
                      if (v) {
                        setView(v);
                        setSelected(null);
                        notify("Moved to the Trash. It's kept there 30 days.");
                      }
                    }}
                    onDiscard={() => setSelected(null)}
                    onExport={(id) => {
                      const e = view.entries.find((x) => x.id === id);
                      if (e) setConfirm({ kind: "export", e });
                    }}
                  />
                )
              ) : (
                <div className="journal-blank">
                  <p className="journal-blank-big">{greeting()}</p>
                  <p className="muted">Pick an entry, or start something new. Everything saves by itself, encrypted, as you type.</p>
                  <div className="row-actions">
                    <button className="btn primary" onClick={() => void openNew("journal")}>
                      Write today's entry
                    </button>
                    <button className="btn" onClick={() => void openNew("note")}>
                      New note
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {tab === "memories" && (
        <Memories
          entries={live}
          onOpen={(e) => {
            setTab("write");
            setFilter("all");
            setSearch("");
            setSelected(selectEntry(e));
          }}
          onToday={() => void openNew("journal")}
        />
      )}

      {tab === "protection" && (
        <Protection view={view} setView={setView} run={run} notify={notify} onErased={props.onErased} />
      )}

      {confirm?.kind === "export" && (
        <Modal
          title="Save this entry as a text file?"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={async () => {
                  const e = confirm.e;
                  setConfirm(null);
                  const name = await run(() => journalExportEntry(e.id));
                  if (name) notify(`Saved ${name}. Remember it isn't encrypted.`);
                }}
              >
                Save as text…
              </button>
            </>
          }
        >
          <p>
            "{entryName(confirm.e)}" will be saved as a plain text file where you choose. <strong>That file isn't encrypted</strong>: anyone who can open it can
            read it. The entry stays in your journal too.
          </p>
        </Modal>
      )}
      {confirm?.kind === "purge" && (
        <Modal
          title="Delete it for good?"
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setConfirm(null)}>
                Keep it
              </button>
              <button
                className="btn primary danger"
                onClick={async () => {
                  const e = confirm.e;
                  setConfirm(null);
                  const v = await run(() => journalPurge(e.id));
                  if (v) {
                    setView(v);
                    setSelected(null);
                    notify(`Deleted "${entryName(e)}" for good.`);
                  }
                }}
              >
                Delete for good
              </button>
            </>
          }
        >
          <p>
            "{entryName(confirm.e)}" will be gone from the journal. Backups made before today still have it.
          </p>
        </Modal>
      )}
      {confirm?.kind === "empty" && (
        <Modal
          title={`Empty the Trash (${trash.length})?`}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button
                className="btn primary danger"
                onClick={async () => {
                  const n = trash.length;
                  setConfirm(null);
                  const v = await run(journalEmptyTrash);
                  if (v) {
                    setView(v);
                    setSelected(null);
                    notify(`Deleted ${n} ${n === 1 ? "entry" : "entries"} for good.`);
                  }
                }}
              >
                Delete them for good
              </button>
            </>
          }
        >
          <p>Everything in the Trash will be gone from the journal. Backups made before today still have them.</p>
        </Modal>
      )}
    </div>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? "Up late?" : h < 12 ? "Good morning." : h < 18 ? "Good afternoon." : "Good evening.";
}

function TrashedEntry(props: { e: JournalEntry; onRestore: () => void; onPurge: () => void }) {
  const { e } = props;
  return (
    <div className="journal-trashed">
      <p className="sub">In the Trash since {ago(e.deleted ?? 0)}. It's deleted for good after 30 days.</p>
      <h2>{entryName(e)}</h2>
      <pre className="journal-read">{e.body}</pre>
      <div className="row-actions">
        <button className="btn primary" onClick={props.onRestore}>
          Put it back
        </button>
        <button className="btn danger" onClick={props.onPurge}>
          Delete for good…
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- editor

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: number } | { kind: "error"; msg: string };

function Editor(props: {
  template: JournalEntryInput;
  allTags: string[];
  run: Run;
  flushRef: MutableRefObject<(() => Promise<void>) | null>;
  onSaved: (e: JournalEntry) => void;
  onTrash: (id: string) => void;
  onDiscard: () => void;
  onExport: (id: string) => void;
}) {
  const [draft, setDraftState] = useState<JournalEntryInput>(props.template);
  const [tagText, setTagText] = useState(props.template.tags.join(", "));
  const [save, setSave] = useState<SaveState>(props.template.id ? { kind: "saved", at: Date.now() } : { kind: "idle" });
  const draftRef = useRef(draft);
  const dirty = useRef(false);
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<number | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const flush = useCallback(async (): Promise<void> => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    while (inFlight.current) await inFlight.current;
    if (!dirty.current) return;
    const d = draftRef.current;
    // Nothing written yet: nothing to keep.
    if (!d.id && !d.title.trim() && !d.body.trim()) return;
    dirty.current = false;
    setSave({ kind: "saving" });
    const p = (async () => {
      try {
        const saved = await journalSave(d);
        if (!draftRef.current.id) draftRef.current = { ...draftRef.current, id: saved.id };
        setDraftState((x) => (x.id ? x : { ...x, id: saved.id }));
        latest.current.onSaved(saved);
        setSave({ kind: "saved", at: Date.now() });
      } catch (e) {
        dirty.current = true;
        const msg = errMsg(e);
        setSave({ kind: "error", msg });
        if (LOCKED.test(msg)) throw e;
      }
    })();
    inFlight.current = p.finally(() => (inFlight.current = null)).catch(() => {});
    await p;
  }, []);

  useEffect(() => {
    props.flushRef.current = flush;
    return () => {
      // Leaving this entry: save what's left.
      void flush().catch(() => {});
      if (props.flushRef.current === flush) props.flushRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flush]);

  useEffect(() => {
    if (!props.template.id) bodyRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setDraft(change: Partial<JournalEntryInput>) {
    const next = { ...draftRef.current, ...change };
    draftRef.current = next;
    setDraftState(next);
    dirty.current = true;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void latest.current.run(flush);
    }, 800);
  }

  const parseTags = (s: string) =>
    s
      .split(",")
      .map((t) => t.trim().replace(/^#+/, ""))
      .filter(Boolean);

  const d = draft;
  return (
    <div className="journal-editor">
      <div className="journal-editor-top">
        <div className="kind-seg" role="group" aria-label="Kind">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              className={d.kind === k.kind ? "on" : ""}
              aria-pressed={d.kind === k.kind}
              onClick={() => setDraft({ kind: k.kind, day: k.kind === "journal" ? (d.day ?? today()) : d.day })}
            >
              {k.label}
            </button>
          ))}
        </div>
        {d.kind === "journal" && (
          <label className="journal-day">
            <span className="sr-only">Day</span>
            <input type="date" value={d.day ?? today()} max={today()} onChange={(e) => e.target.value && setDraft({ day: e.target.value })} />
          </label>
        )}
        <span className="grow" />
        <span className={`save-state ${save.kind}`} role="status" aria-live="polite">
          {save.kind === "saving" ? "Saving…" : save.kind === "saved" ? "Saved · encrypted" : save.kind === "error" ? `Not saved: ${save.msg}` : "Not saved yet"}
        </span>
        <button
          className={`icon-btn ${d.pinned ? "on" : ""}`}
          aria-pressed={d.pinned}
          title={d.pinned ? "Pinned to the top" : "Pin to the top"}
          aria-label="Pin"
          onClick={() => setDraft({ pinned: !d.pinned })}
        >
          ★
        </button>
      </div>
      <input className="journal-title" value={d.title} onChange={(e) => setDraft({ title: e.target.value })} placeholder={d.kind === "dump" ? "Title (optional)" : "Title"} aria-label="Title" maxLength={200} />
      {d.kind === "journal" && (
        <div className="moods" role="group" aria-label="Mood">
          <span className="sub">How was it?</span>
          {MOODS.map((m) => (
            <button key={m.n} className={`mood m${m.n} ${d.mood === m.n ? "on" : ""}`} aria-pressed={d.mood === m.n} aria-label={m.label} title={m.label} onClick={() => setDraft({ mood: d.mood === m.n ? null : m.n })}>
              {m.face}
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={bodyRef}
        className="journal-body"
        aria-label="Entry"
        value={d.body}
        onChange={(e) => setDraft({ body: e.target.value })}
        placeholder={d.kind === "journal" ? "What happened today? How did it feel?" : d.kind === "dump" ? "Empty your head here." : "Write anything."}
      />
      <JournalCheck text={d.body} onChange={(body) => setDraft({ body })} target={bodyRef} />
      <div className="journal-editor-foot">
        <label className="journal-tags">
          <span className="sub">Tags</span>
          <input
            value={tagText}
            list="journal-tags"
            placeholder="school, ideas, games"
            onChange={(e) => {
              setTagText(e.target.value);
              setDraft({ tags: parseTags(e.target.value) });
            }}
            aria-label="Tags, separated by commas"
          />
          <datalist id="journal-tags">
            {props.allTags.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <span className="sub">{words(d.body)} words</span>
        <span className="grow" />
        {d.id ? (
          <>
            <button className="btn small ghost" onClick={() => void flush().then(() => d.id && props.onExport(d.id)).catch(() => {})}>
              Save as text…
            </button>
            <button className="btn small ghost danger" onClick={() => void flush().then(() => d.id && props.onTrash(d.id)).catch(() => {})}>
              Move to Trash
            </button>
          </>
        ) : (
          <button
            className="btn small ghost"
            onClick={() => {
              dirty.current = false;
              props.onDiscard();
            }}
          >
            Discard
          </button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- memories

/** Days written in a row, up to today (or yesterday, if today isn't written yet). */
export function streakOf(days: Set<string>, from = today()): number {
  let d = days.has(from) ? from : addDays(from, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Today on the calendar, to write about. Private events show their names here: the journal is open. */
function TodayPlans(props: { onOpenCalendar?: (day: string) => void; onWrite: (title: string) => void }) {
  const [events, setEvents] = useState<CalendarOccurrence[] | null>(null);
  useEffect(() => {
    let gone = false;
    const load = () =>
      calendarRange(today(), today(), true)
        .then((r) => !gone && setEvents(r.occurrences))
        .catch(() => !gone && setEvents([]));
    load();
    window.addEventListener(CALENDAR_CHANGED, load);
    return () => {
      gone = true;
      window.removeEventListener(CALENDAR_CHANGED, load);
    };
  }, []);
  if (events === null) return null;
  const n = clockNow();
  const over = (o: CalendarOccurrence) => {
    const e = parseWhen(o.end);
    return !!e && (o.allDay ? e.day < n.day : stamp(e.day, e.min ?? 0) <= stamp(n.day, n.min));
  };
  return (
    <div className="card journal-today" aria-label="Today on your calendar">
      <span className="journal-today-label">Today</span>
      {events.length === 0 && <span className="muted">Nothing on your calendar.</span>}
      <ul className="journal-today-list">
        {events.map((o) => {
          const s = parseWhen(o.start);
          return (
            <li key={`${o.eventId}-${o.start}`} className={over(o) ? "done" : ""}>
              <span className={`cal-swatch c-${o.colour || "accent"}`} aria-hidden />
              <span className="journal-today-time">{o.allDay || !s || s.min === null || s.day < n.day ? "All day" : timeLabel(s.min)}</span>
              <span className="journal-today-title">{o.title}</span>
              {over(o) && (
                <button className="linkish" onClick={() => props.onWrite(o.title)} title={`Write about ${o.title}`}>
                  Write about it
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {props.onOpenCalendar && (
        <button className="btn small ghost" onClick={() => props.onOpenCalendar?.(fmtToday())}>
          Open the calendar
        </button>
      )}
    </div>
  );
}

const fmtToday = () => today();

function Memories(props: { entries: JournalEntry[]; onOpen: (e: JournalEntry) => void; onToday: () => void }) {
  const journal = props.entries.filter((e) => e.kind === "journal");
  const byDay = new Map<string, JournalEntry[]>();
  for (const e of journal) {
    const d = entryDay(e);
    byDay.set(d, [...(byDay.get(d) ?? []), e]);
  }
  const days = new Set(byDay.keys());
  const streak = streakOf(days);
  // Each run, counted back from its last day.
  let longest = 0;
  for (const d of days) if (!days.has(addDays(d, 1))) longest = Math.max(longest, streakOf(days, d));
  const t = today();
  const dayMood = (d: string) => {
    const es = byDay.get(d);
    const withMood = es?.filter((e) => e.mood !== null).sort((a, b) => b.updated - a.updated)[0];
    return withMood?.mood ?? null;
  };

  // 12 weeks, Monday first, ending this week.
  const weeks: string[][] = [];
  const end = parseDay(t);
  const dow = (end.getDay() + 6) % 7;
  const start = addDays(t, -dow - 7 * 11);
  for (let w = 0; w < 12; w++) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)));

  const monthAgo = (() => {
    const d = parseDay(t);
    d.setMonth(d.getMonth() - 1);
    return dayOf(d);
  })();
  const yearAgo = (() => {
    const d = parseDay(t);
    d.setFullYear(d.getFullYear() - 1);
    return dayOf(d);
  })();
  const looks = [
    { label: "A week ago", day: addDays(t, -7) },
    { label: "A month ago", day: monthAgo },
    { label: "A year ago", day: yearAgo },
  ].map((x) => ({ ...x, entries: byDay.get(x.day) ?? [] }));

  const last30 = journal.filter((e) => entryDay(e) > addDays(t, -30) && e.mood !== null);
  const moodCounts = MOODS.map((m) => ({ ...m, n30: last30.filter((e) => e.mood === m.n).length }));
  const most = Math.max(1, ...moodCounts.map((m) => m.n30));
  const totalWords = props.entries.reduce((a, e) => a + words(e.body), 0);

  return (
    <div className="journal-memories">
      <div className="memory-stats">
        <div className="card stat-card">
          <span className="stat-big">{streak}</span>
          <span className="sub">day{streak === 1 ? "" : "s"} in a row{days.has(t) ? "" : streak ? ", write today to keep it going" : ""}</span>
        </div>
        <div className="card stat-card">
          <span className="stat-big">{longest}</span>
          <span className="sub">longest run</span>
        </div>
        <div className="card stat-card">
          <span className="stat-big">{days.size}</span>
          <span className="sub">days written</span>
        </div>
        <div className="card stat-card">
          <span className="stat-big">{totalWords.toLocaleString()}</span>
          <span className="sub">words in all</span>
        </div>
      </div>

      <div className="memory-grid">
        <section className="card memory-cal">
          <h2>The last 12 weeks</h2>
          <div className="cal" role="grid" aria-label="Days written in the last 12 weeks">
            <div className="cal-days" aria-hidden>
              {["Mon", "", "Wed", "", "Fri", "", "Sun"].map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            {weeks.map((w, wi) => (
              <div className="cal-week" key={wi} role="row">
                {w.map((d) => {
                  const written = days.has(d);
                  const m = dayMood(d);
                  const future = d > t;
                  const label = `${dayLabel(d)}: ${written ? `written${m ? `, ${moodOf(m)?.label.toLowerCase()}` : ""}` : future ? "still to come" : "not written"}`;
                  return (
                    <button
                      key={d}
                      role="gridcell"
                      className={`cal-day ${written ? `on ${m ? `m${m}` : ""}` : ""} ${future ? "future" : ""} ${d === t ? "today" : ""}`}
                      title={label}
                      aria-label={label}
                      disabled={!written}
                      onClick={() => {
                        const e = byDay.get(d)?.[0];
                        if (e) props.onOpen(e);
                      }}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="cal-key" aria-hidden>
            {MOODS.map((m) => (
              <span key={m.n}>
                <i className={`cal-day on m${m.n}`} /> {m.label}
              </span>
            ))}
            <span>
              <i className="cal-day on" /> No mood
            </span>
          </div>
        </section>

        <section className="card memory-moods">
          <h2>Moods, last 30 days</h2>
          {last30.length === 0 ? (
            <p className="sub">Pick a mood on your journal entries to see them here.</p>
          ) : (
            <ul className="mood-bars">
              {moodCounts.map((m) => (
                <li key={m.n}>
                  <span className="mood-face" aria-hidden>
                    {m.face}
                  </span>
                  <span className="mood-name">{m.label}</span>
                  <span className="mood-bar">
                    <span className={`m${m.n}`} style={{ width: `${(m.n30 / most) * 100}%` }} />
                  </span>
                  <span className="mood-n">{m.n30}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card memory-back">
        <h2>On this day</h2>
        <div className="back-cols">
          {looks.map((l) => (
            <div key={l.label} className="back-col">
              <h3>{l.label}</h3>
              <span className="sub">{dayLabel(l.day)}</span>
              {l.entries.length === 0 ? (
                <p className="sub">Nothing written.</p>
              ) : (
                l.entries.map((e) => (
                  <button key={e.id} className="back-entry" onClick={() => props.onOpen(e)}>
                    {e.title.trim() ? (
                      <strong>
                        {moodOf(e.mood)?.face} {e.title}
                      </strong>
                    ) : (
                      e.mood && <strong aria-label={moodOf(e.mood)?.label}>{moodOf(e.mood)?.face}</strong>
                    )}
                    <span>{e.body.length > 140 ? `${e.body.slice(0, 140)}…` : e.body}</span>
                  </button>
                ))
              )}
            </div>
          ))}
        </div>
        {!days.has(t) && (
          <button className="btn small primary" onClick={props.onToday}>
            Write today's entry
          </button>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- protection

function Protection(props: {
  view: JournalView;
  setView: (v: JournalView) => void;
  run: Run;
  notify: (m: string) => void;
  onErased: () => void;
}) {
  const { view, setView, run, notify } = props;
  const [dialog, setDialog] = useState<
    | { kind: "password" }
    | { kind: "recovery" }
    | { kind: "open"; automatic: string | null; name: string }
    | { kind: "erase" }
    | { kind: "newkey"; key: string }
    | null
  >(null);
  const [allLog, setAllLog] = useState(false);
  const s = view.settings;

  /** The log after something that only returns a name or key. */
  async function refresh() {
    const v = await run(journalView);
    if (v) setView(v);
  }

  async function set(change: Partial<JournalSettings>) {
    const v = await run(() => journalSetSettings({ ...s, ...change }));
    if (v) setView(v);
  }

  const wrong = view.log.filter((l) => l.kind === "wrong-password").length;
  const log = allLog ? view.log : view.log.slice(0, 12);

  return (
    <div className="journal-protection">
      <div className="protect-grid">
        <section className="card protect-card">
          <h2>How your journal is protected</h2>
          <ul className="journal-checks">
            <li>
              <strong>Encrypted on this PC.</strong> ChaCha20-Poly1305, with a key made from your password by Argon2id, which makes every guess slow and
              memory-hungry. The file is unreadable without the password or recovery key.
            </li>
            <li>
              <strong>Only you.</strong> The admin password doesn't open it, Ask Kakusei can't read it, and it's never in reports, diagnostics or anything
              Kakusei sends.
            </li>
            <li>
              <strong>Guessing is slowed down.</strong> After 3 wrong passwords each try waits longer, up to 5 minutes, and every try is listed below.
            </li>
            <li>
              <strong>Changes are caught.</strong> If anyone edits the file outside Kakusei, it fails its check and Kakusei opens the last good copy instead.
            </li>
            <li>
              <strong>It locks itself</strong> and wipes the key and your writing from Kakusei's memory when it does.
            </li>
            <li>
              <strong>Hidden from screen capture.</strong> While it's open, screenshots, recordings and screen sharing show Kakusei's window blank (Windows 10
              version 2004 or later).
            </li>
          </ul>
        </section>
        <section className="card protect-card limits">
          <h2>What no app can promise</h2>
          <ul>
            <li>Forget the password and lose the recovery key, and nobody can open it: not Kakusei, not us. There's no back door.</li>
            <li>
              Malware already running on your PC (a keylogger, say) can see what you type while the journal is open. Keep Windows and your antivirus up to
              date, and lock the journal when you step away.
            </li>
            <li>A short or common password can still be guessed by someone who copies the file. A long one, like a few random words, can't in practice.</li>
            <li>A text file you save from an entry isn't encrypted, and neither is anything you copy out of the journal.</li>
          </ul>
        </section>
      </div>

      <section className="card protect-card">
        <h2>Settings</h2>
        <label className="toggle-row">
          <span>
            <strong>Lock after</strong>
            <span className="sub">Without typing or clicking in the journal.</span>
          </span>
          <select value={s.autoLockMinutes} onChange={(e) => void set({ autoLockMinutes: Number(e.target.value) })} aria-label="Lock after">
            {[1, 2, 5, 10, 15, 30, 60].map((m) => (
              <option key={m} value={m}>
                {m} minute{m === 1 ? "" : "s"}
              </option>
            ))}
            <option value={0}>Only when I lock it</option>
          </select>
        </label>
        <Toggle checked={s.lockWhenHidden} onChange={(c) => void set({ lockWhenHidden: c })} label="Lock when Kakusei is minimized" help="Minimize Kakusei and the journal locks." />
        <Toggle
          checked={s.hideFromCapture}
          onChange={(c) => void set({ hideFromCapture: c })}
          label="Hide from screenshots and screen sharing"
          help="While the journal page is showing. Turn it off to take a screenshot of it yourself."
        />
        <Toggle
          checked={s.dailyBackups}
          onChange={(c) => void set({ dailyBackups: c })}
          label="Encrypted backup each day"
          help="The first time you open it each day. The last 7 are kept, locked like the journal."
        />
      </section>

      <div className="protect-grid">
        <section className="card protect-card">
          <h2>When it was opened</h2>
          {wrong > 0 && (
            <p className="journal-wrong">
              {wrong} wrong password{wrong === 1 ? "" : "s"} in this list. If that wasn't you, change your password.
            </p>
          )}
          <ul className="access-log">
            {log.map((l, i) => (
              <li key={`${l.at}-${i}`} className={l.kind === "wrong-password" || l.kind === "last-good-used" ? "warn" : ""}>
                <span>{LOG_TEXT[l.kind] ?? l.kind}</span>
                <span className="sub" title={new Date(l.at * 1000).toLocaleString()}>
                  {ago(l.at)}
                </span>
              </li>
            ))}
          </ul>
          {view.log.length > 12 && (
            <button className="linkish" onClick={() => setAllLog((a) => !a)}>
              {allLog ? "Show fewer" : `Show all ${view.log.length}`}
            </button>
          )}
        </section>

        <section className="card protect-card">
          <h2>Backups</h2>
          {view.backups.length === 0 ? (
            <p className="sub">{s.dailyBackups ? "The first one is made the next time you open the journal on a new day." : "Daily backups are off."}</p>
          ) : (
            <ul className="journal-backups">
              {view.backups.map((b) => (
                <li key={b.name}>
                  <span>
                    {dayLabel(b.day)} <span className="sub">{size(b.size)}</span>
                  </span>
                  <button className="linkish" onClick={() => setDialog({ kind: "open", automatic: b.name, name: `the backup from ${dayLabel(b.day).toLowerCase()}` })}>
                    Bring back entries…
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="row-actions">
            <button
              className="btn small"
              onClick={async () => {
                const name = await run(journalExportBackup);
                if (name) {
                  notify(`Saved ${name}. It's encrypted: it opens with your journal password or recovery key.`);
                  await refresh();
                }
              }}
            >
              Save an encrypted copy…
            </button>
            <button
              className="btn small ghost"
              onClick={async () => {
                const name = await run(journalPickBackup);
                if (name) setDialog({ kind: "open", automatic: null, name });
              }}
            >
              Open a backup file…
            </button>
          </div>
        </section>
      </div>

      <section className="card protect-card">
        <h2>Password and recovery key</h2>
        <div className="row-actions">
          <button className="btn small" onClick={() => setDialog({ kind: "password" })}>
            Change password…
          </button>
          <button className="btn small" onClick={() => setDialog({ kind: "recovery" })}>
            Make a new recovery key…
          </button>
          <span className="grow" />
          <button className="btn small ghost danger" onClick={() => setDialog({ kind: "erase" })}>
            Erase the journal…
          </button>
        </div>
      </section>

      {dialog?.kind === "password" && (
        <ChangePassword
          onClose={() => setDialog(null)}
          onChanged={(v) => {
            setView(v);
            setDialog(null);
            notify("Password changed. Use the new one from now on; the recovery key still works.");
          }}
        />
      )}
      {dialog?.kind === "recovery" && (
        <Modal
          title="Make a new recovery key?"
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={async () => {
                  setDialog(null);
                  const k = await run(journalNewRecoveryKey);
                  if (k) {
                    setDialog({ kind: "newkey", key: k });
                    await refresh();
                  }
                }}
              >
                Make a new key
              </button>
            </>
          }
        >
          <p>The old recovery key stops working, here and in Kakusei's automatic backups. Do this if you lost it or think someone saw it.</p>
        </Modal>
      )}
      {dialog?.kind === "open" && (
        <OpenBackup
          automatic={dialog.automatic}
          name={dialog.name}
          onClose={() => setDialog(null)}
          onOpened={(r) => {
            setView(r.view);
            setDialog(null);
            notify(
              r.added || r.updated
                ? `Brought back ${r.added} entr${r.added === 1 ? "y" : "ies"}${r.updated ? ` and ${r.updated} older version${r.updated === 1 ? "" : "s"} that changed` : ""}.`
                : "Nothing to bring back: everything in that backup is already here.",
            );
          }}
        />
      )}
      {dialog?.kind === "erase" && <EraseDialog onClose={() => setDialog(null)} onErased={props.onErased} notify={notify} />}
      {dialog?.kind === "newkey" && <NewKeyDialog recoveryKey={dialog.key} notify={notify} onDone={() => setDialog(null)} />}
    </div>
  );
}

function ChangePassword(props: { onClose: () => void; onChanged: (v: JournalView) => void }) {
  const [old, setOld] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setError(null);
    if ([...next].length < MIN_PASSWORD) return setError(`Make the new password at least ${MIN_PASSWORD} characters.`);
    if (next !== again) return setError("The two new passwords don't match.");
    setBusy(true);
    try {
      props.onChanged(await journalChangePassword(old, next));
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Change the journal password"
      busy={busy}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => void go()} disabled={busy || !old || !next}>
            {busy ? "Changing…" : "Change password"}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        <label className="field">
          <span className="field-label">Current password</span>
          <input type="password" value={old} onChange={(e) => setOld(e.target.value)} autoComplete="current-password" data-autofocus />
        </label>
        <label className="field">
          <span className="field-label">New password</span>
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </label>
        <PasswordMeter password={next} />
        <label className="field">
          <span className="field-label">Type it again</span>
          <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
        </label>
        <p className="sub">Kakusei's automatic backups switch to the new password too. Copies you saved yourself keep the password they had.</p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function OpenBackup(props: { automatic: string | null; name: string; onClose: () => void; onOpened: (r: { view: JournalView; added: number; updated: number }) => void }) {
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setError(null);
    setBusy(true);
    try {
      props.onOpened(await journalImportBackup(secret, props.automatic));
    } catch (e) {
      setError(errMsg(e));
      setSecret("");
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Bring back entries from ${props.automatic ? props.name : `"${props.name}"`}`}
      busy={busy}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => void go()} disabled={busy || !secret}>
            {busy ? "Opening…" : "Bring them back"}
          </button>
        </>
      }
    >
      <p className="muted">
        Entries in the backup that aren't in your journal come back, and ones that changed since are left as they are here. Nothing is deleted.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (secret) void go();
        }}
      >
        <label className="field">
          <span className="field-label">{props.automatic ? "Your journal password" : "The backup's journal password or recovery key"}</span>
          <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" data-autofocus />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
