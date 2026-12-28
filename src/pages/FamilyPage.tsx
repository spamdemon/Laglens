import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  familyChangePassword,
  familyHistory,
  familyResetPassword,
  familyStatus,
  familyTurnOff,
  familyTurnOn,
  familyUnlock,
  familyUpdate,
  isDesktop,
  openShortcut,
} from "../api";
import type { FamilySettings, FamilyStatus, HistoryEntry, HistoryResult, ShortcutId, YoutubeMode } from "../types";
import { Modal } from "../components/Modal";
import { Toggle } from "../components/Toggle";
import { ago, errMsg } from "../format";
import { useAdminSession } from "../admin";

export const DEFAULT_SETTINGS: FamilySettings = {
  blockedSites: [],
  blockPrivateBrowsing: true,
  keepHistory: true,
  safeSearch: true,
  youtube: "moderate",
  blockLocation: true,
  blockNotifications: true,
  blockCameraMic: false,
  blockPopups: true,
  blockExtensions: false,
  blockInAllApps: true,
  retroWindowOnly: false,
  blockAutoClicker: false,
};

const APPROVAL_NOTE = "Windows will ask an administrator to approve. The prompt says “Windows PowerShell”: that's Kakusei applying the rules.";

type Tab = "rules" | "history" | "account";

/** Toasts for the settings links deep inside the page. */
const Notify = createContext<(m: string) => void>(() => {});

type Dialog =
  | { kind: "reset" }
  | { kind: "turnOff" }
  | { kind: "block"; site: string };

export function FamilyPage(props: { notify: (m: string) => void; active: boolean; onStatus: (s: FamilyStatus) => void }) {
  const { notify, active, onStatus } = props;
  const [status, setStatus] = useState<FamilyStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /**
   * The family password while it's unlocked here (it locks after 10 minutes
   * without use, or with Lock). It's this PC's own password, chosen by the
   * parent: not the owner's admin password, which doesn't open Family controls.
   */
  const admin = useAdminSession();
  const password = admin.password;
  const [tab, setTab] = useState<Tab>("rules");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [working, setWorking] = useState<string | null>(null);

  function update(s: FamilyStatus) {
    setStatus(s);
    onStatus(s);
  }

  useEffect(() => {
    if (!active) return;
    familyStatus()
      .then((s) => {
        update(s);
        setLoadError(null);
      })
      .catch((e) => setLoadError(errMsg(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // Locked (here, from the sidebar, or after a while without activity): back to the rules.
  useEffect(() => {
    if (!password) setTab("rules");
  }, [password]);

  function lock() {
    admin.lock();
  }

  /** Runs a change that needs Windows approval, showing progress and errors. */
  async function change(label: string, fn: () => Promise<FamilyStatus>, done: string): Promise<boolean> {
    setWorking(label);
    try {
      update(await fn());
      notify(done);
      return true;
    } catch (e) {
      notify(errMsg(e));
      return false;
    } finally {
      setWorking(null);
    }
  }

  return (
    <Notify.Provider value={notify}>
    <div className="page family">
      <div className="page-head">
        <div>
          <h1>Family controls</h1>
          <p className="muted">
            Block websites, keep browsing history from being deleted, turn on SafeSearch and lock down site permissions
            in Chrome, Edge, Brave and Firefox on this PC. Protected by a family password you choose, and Windows also asks a Windows
            administrator to approve each change, because the rules apply to every account on this PC.
          </p>
        </div>
        {password && (
          <div className="head-actions">
            <button className="btn ghost" onClick={lock}>
              Lock
            </button>
          </div>
        )}
      </div>

      {loadError && <div className="card notice error">{loadError}</div>}
      {!status && !loadError && (
        <div className="card loading-card">
          <div className="spinner small" aria-hidden />
          Checking Family controls…
        </div>
      )}

      {status && !status.supported && (
        <div className="card empty">Family controls work on Windows PCs. Open Kakusei on the Windows PC your child uses.</div>
      )}

      {working && (
        <div className="card loading-card approval" aria-live="polite">
          <div className="spinner small" aria-hidden />
          <span>
            {working}… <span className="sub">{APPROVAL_NOTE}</span>
          </span>
        </div>
      )}

      {status?.supported && status.problems.length > 0 && (
        <div className="card notice warning">
          {status.problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      )}

      {status?.supported && !status.enabled && (
        <Setup
          status={status}
          working={working !== null}
          onTurnOn={async (pw, s) => {
            const ok = await change("Turning on Family controls", () => familyTurnOn(pw, s), "Family controls are on.");
            if (ok) admin.unlock(pw);
          }}
        />
      )}

      {status?.supported && status.enabled && !password && (
        <Locked status={status} onUnlock={admin.unlock} onForgot={() => setDialog({ kind: "reset" })} />
      )}

      {status?.enabled && status.settings && password && (
        <>
          <div className="tabs" role="tablist">
            <TabButton active={tab === "rules"} onClick={() => setTab("rules")}>
              Rules
            </TabButton>
            <TabButton active={tab === "history"} onClick={() => setTab("history")}>
              History
            </TabButton>
            <TabButton active={tab === "account"} onClick={() => setTab("account")}>
              Password & more
            </TabButton>
          </div>
          <div hidden={tab !== "rules"}>
            <RulesEditor
              status={status}
              working={working !== null}
              onSave={(s) => change("Saving the rules", () => familyUpdate(password, s), "Rules saved.")}
            />
          </div>
          {tab === "history" && (
            <History
              password={password}
              blocked={status.settings.blockedSites}
              keepHistory={status.settings.keepHistory}
              blockPrivate={status.settings.blockPrivateBrowsing}
              onBlock={(site) => setDialog({ kind: "block", site })}
              notify={notify}
            />
          )}
          {tab === "account" && (
            <Account
              status={status}
              working={working !== null}
              onChangePassword={async (old, next) => {
                const ok = await change("Changing the family password", () => familyChangePassword(old, next), "Family password changed.");
                if (ok) admin.unlock(next);
                return ok;
              }}
              onTurnOff={() => setDialog({ kind: "turnOff" })}
            />
          )}
        </>
      )}

      {status?.supported && <Guides status={status} />}

      {dialog?.kind === "reset" && (
        <ResetDialog
          busy={working !== null}
          onClose={() => setDialog(null)}
          onReset={async (next) => {
            const ok = await change("Resetting the family password", () => familyResetPassword(next), "Family password reset.");
            if (ok) {
              setDialog(null);
              admin.unlock(next);
            }
          }}
        />
      )}

      {dialog?.kind === "turnOff" && password && (
        <Modal
          title="Turn off Family controls?"
          busy={working !== null}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={working !== null}>
                Cancel
              </button>
              <button
                className="btn primary danger"
                disabled={working !== null}
                onClick={async () => {
                  const ok = await change("Turning off Family controls", () => familyTurnOff(password), "Family controls are off.");
                  setDialog(null);
                  if (ok) lock();
                }}
              >
                {working ? "Waiting for approval…" : "Turn off"}
              </button>
            </>
          }
        >
          <p>Every rule is removed and browser settings go back exactly to how they were before.</p>
          <p className="muted">{APPROVAL_NOTE}</p>
        </Modal>
      )}

      {dialog?.kind === "block" && password && status?.settings && (
        <Modal
          title={`Block ${dialog.site}?`}
          busy={working !== null}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={working !== null}>
                Cancel
              </button>
              <button
                className="btn primary"
                disabled={working !== null}
                onClick={async () => {
                  const s = status.settings!;
                  await change(
                    `Blocking ${dialog.site}`,
                    () => familyUpdate(password, { ...s, blockedSites: [...s.blockedSites, dialog.site] }),
                    `${dialog.site} is blocked.`,
                  );
                  setDialog(null);
                }}
              >
                {working ? "Waiting for approval…" : "Block"}
              </button>
            </>
          }
        >
          <p>
            {dialog.site} and its subdomains stop loading in Chrome, Edge, Brave and Firefox
            {status.settings.blockInAllApps ? ", and in other apps on this PC" : ""}. Browsers that are open pick it up
            within a minute.
          </p>
          <p className="muted">{APPROVAL_NOTE}</p>
        </Modal>
      )}
    </div>
    </Notify.Provider>
  );
}

// ---------------------------------------------------------------- setup

function Setup(props: { status: FamilyStatus; working: boolean; onTurnOn: (pw: string, s: FamilySettings) => void }) {
  const [settings, setSettings] = useState<FamilySettings>(DEFAULT_SETTINGS);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(pw, confirm);
    if (problem) return setError(problem);
    setError(null);
    props.onTurnOn(pw, settings);
  }

  return (
    <form className="family-setup" onSubmit={submit}>
      <AccountWarnings status={props.status} />

      <section className="card panel">
        <h4>1. Choose the rules</h4>
        <RulesForm value={settings} onChange={setSettings} status={props.status} disabled={props.working} />
      </section>

      <section className="card panel">
        <h4>2. Set a family password</h4>
        <p className="panel-text muted">
          This PC's own password for Family controls: whoever knows it can change the rules, see the history and turn Family
          controls off. Keep it from anyone the rules are for, and don't use your Windows password. It isn't Kakusei's admin
          password (admin mode, which only Kakusei's owner gives out) and doesn't unlock it.
        </p>
        <div className="pw-grid">
          <label>
            Family password
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" disabled={props.working} />
          </label>
          <label>
            Type it again
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              disabled={props.working}
            />
          </label>
        </div>
        {error && <p className="form-error">{error}</p>}
      </section>

      <div className="setup-actions">
        <button className="btn primary big" type="submit" disabled={props.working}>
          {props.working ? "Waiting for approval…" : "Turn on Family controls"}
        </button>
        <p className="fineprint">{APPROVAL_NOTE}</p>
        <p className="fineprint">
          This is visible on purpose: browsers will say they're "managed by your organization", and Kakusei shows that
          Family controls are on. Talk to your child about the rules.
        </p>
      </div>
    </form>
  );
}

function passwordProblem(pw: string, confirm: string): string | null {
  if ([...pw].length < 6) return "Use at least 6 characters for the family password.";
  if (pw.trim() !== pw) return "The family password can't start or end with a space.";
  if (pw !== confirm) return "The two passwords don't match.";
  return null;
}

function AccountWarnings({ status }: { status: FamilyStatus }) {
  if (status.accountIsAdmin !== true && status.unmanagedBrowsers.length === 0) return null;
  return (
    <div className="card notice warning">
      {status.accountIsAdmin === true && (
        <p>
          <strong>This Windows account is an administrator.</strong> If your child uses it, they could approve their
          own changes. Rules apply to every account on this PC, so give your child a <em>standard</em> account and keep
          the administrator one for yourself.{" "}
          <ShortcutLink id="otherUsers">Open account settings</ShortcutLink>
        </p>
      )}
      {status.unmanagedBrowsers.length > 0 && (
        <p>
          <strong>{status.unmanagedBrowsers.join(", ")}</strong> can't be managed. Blocked sites are still blocked there
          {" "}(with "every app" on), but private windows and history clearing aren't. Consider uninstalling{" "}
          {status.unmanagedBrowsers.length === 1 ? "it" : "them"}.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- locked

function Locked(props: { status: FamilyStatus; onUnlock: (pw: string) => void; onForgot: () => void }) {
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const s = props.status.settings;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setChecking(true);
    try {
      await familyUnlock(pw);
      setError(null);
      props.onUnlock(pw);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setChecking(false);
      setPw("");
    }
  }

  return (
    <>
      <section className="card panel family-on">
        <div className="family-on-head">
          <span className="status-dot" aria-hidden />
          <div>
            <strong>Family controls are on</strong>
            <span className="sub">
              {props.status.updatedAtUnix ? `Last changed ${ago(props.status.updatedAtUnix)}` : ""}
            </span>
          </div>
        </div>
        {s && <RuleSummary s={s} />}
      </section>

      <form className="card panel unlock" onSubmit={submit}>
        <h4>Parent? Unlock to make changes</h4>
        <div className="unlock-row">
          <input
            type="password"
            placeholder="Family password"
            aria-label="Family password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            autoComplete="current-password"
            disabled={checking}
          />
          <button className="btn primary" type="submit" disabled={checking || !pw}>
            {checking ? "Checking…" : "Unlock"}
          </button>
        </div>
        {error && <p className="form-error">{error}</p>}
        <button type="button" className="linkish" onClick={props.onForgot}>
          Forgot the family password?
        </button>
      </form>
    </>
  );
}

/** Plain-language list of what's on, shown to everyone (nothing is hidden). */
function RuleSummary({ s }: { s: FamilySettings }) {
  const items: [string, ReactNode][] = [];
  if (s.blockedSites.length)
    items.push([
      "Blocked websites",
      <>
        {s.blockedSites.slice(0, 8).join(", ")}
        {s.blockedSites.length > 8 && ` and ${s.blockedSites.length - 8} more`}
        {s.blockInAllApps && <span className="sub">in every app</span>}
      </>,
    ]);
  if (s.blockPrivateBrowsing) items.push(["Private browsing", "Turned off (Incognito, InPrivate, private windows)"]);
  if (s.keepHistory) items.push(["Browsing history", "Can't be deleted"]);
  if (s.safeSearch) items.push(["Search", "SafeSearch on Google and Bing"]);
  if (s.youtube !== "off") items.push(["YouTube", s.youtube === "strict" ? "Strict Restricted Mode" : "Restricted Mode"]);
  const perms = [
    s.blockLocation && "location",
    s.blockNotifications && "notifications",
    s.blockCameraMic && "camera & microphone",
    s.blockPopups && "pop-ups",
  ].filter(Boolean);
  if (perms.length) items.push(["Sites can't use", perms.join(", ")]);
  if (s.blockExtensions) items.push(["Browser extensions", "Turned off"]);
  if (s.retroWindowOnly) items.push(["Retro games", "Only in Kakusei's window, with the cheats and mods you add"]);
  if (s.blockAutoClicker) items.push(["Auto clicker", "Off: no clicking, recording or playing back on this PC"]);
  if (items.length === 0) return <p className="panel-text muted">No rules are switched on.</p>;
  return (
    <dl className="kv wide rule-summary">
      {items.map(([k, v]) => (
        <div key={k} className="kv-pair">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ResetDialog(props: { busy: boolean; onClose: () => void; onReset: (pw: string) => void }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  function submit() {
    const problem = passwordProblem(pw, confirm);
    if (problem) return setError(problem);
    setError(null);
    props.onReset(pw);
  }
  return (
    <Modal
      title="Reset the family password"
      busy={props.busy}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={props.busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={submit} disabled={props.busy}>
            {props.busy ? "Waiting for approval…" : "Reset password"}
          </button>
        </>
      }
    >
      <p>
        A Windows administrator can set a new family password. The rules stay as they are.
      </p>
      <div className="pw-grid">
        <label>
          New family password
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" data-autofocus />
        </label>
        <label>
          Type it again
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </label>
      </div>
      {error && <p className="form-error">{error}</p>}
      <p className="fineprint">{APPROVAL_NOTE}</p>
    </Modal>
  );
}

// ---------------------------------------------------------------- rules

function RulesEditor(props: { status: FamilyStatus; working: boolean; onSave: (s: FamilySettings) => Promise<boolean> }) {
  const saved = props.status.settings!;
  const [draft, setDraft] = useState<FamilySettings>(saved);
  // Follow saved changes made elsewhere (e.g. "Block" from History).
  useEffect(() => setDraft(saved), [saved]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <section className="card panel">
      <AccountWarnings status={props.status} />
      <RulesForm value={draft} onChange={setDraft} status={props.status} disabled={props.working} />
      <div className="save-row">
        <button className="btn primary" disabled={!dirty || props.working} onClick={() => props.onSave(draft)}>
          {props.working ? "Waiting for approval…" : "Save changes"}
        </button>
        {dirty && (
          <button className="btn ghost" onClick={() => setDraft(saved)} disabled={props.working}>
            Discard
          </button>
        )}
        <span className="sub">{dirty ? "Unsaved changes" : "All changes saved"}</span>
      </div>
    </section>
  );
}

/** "https://www.TikTok.com/@x" → "tiktok.com" (the app checks it properly when saving). */
function tidySite(raw: string): string {
  let s = raw.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").split(/[/?#:]/)[0];
  for (const p of ["*.", "www.", "m."]) if (s.startsWith(p) && s.slice(p.length).includes(".")) s = s.slice(p.length);
  return s;
}

function RulesForm(props: { value: FamilySettings; onChange: (s: FamilySettings) => void; status: FamilyStatus; disabled: boolean }) {
  const { value: v, onChange, disabled } = props;
  const [input, setInput] = useState("");
  const set = <K extends keyof FamilySettings>(k: K, val: FamilySettings[K]) => onChange({ ...v, [k]: val });

  function addSites(text: string) {
    const add = text
      .split(/[\s,;]+/)
      .map(tidySite)
      .filter((s) => s && !v.blockedSites.includes(s));
    if (add.length) set("blockedSites", [...v.blockedSites, ...new Set(add)]);
    setInput("");
  }

  function toggleGroup(sites: string[]) {
    const all = sites.every((s) => v.blockedSites.includes(s));
    set("blockedSites", all ? v.blockedSites.filter((s) => !sites.includes(s)) : [...v.blockedSites, ...sites.filter((s) => !v.blockedSites.includes(s))]);
  }

  return (
    <div className="rules-form">
      <fieldset disabled={disabled}>
        <legend>Blocked websites</legend>
        <div className="site-input">
          <input
            placeholder="Type a website, like tiktok.com"
            aria-label="Website to block"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addSites(input);
              }
            }}
          />
          <button type="button" className="btn" onClick={() => addSites(input)} disabled={!input.trim()}>
            Block
          </button>
        </div>
        <div className="group-row">
          {props.status.siteGroups.map((g) => {
            const on = g.sites.every((s) => v.blockedSites.includes(s));
            return (
              <button
                type="button"
                key={g.name}
                className={`chip-toggle ${on ? "on" : ""}`}
                aria-pressed={on}
                onClick={() => toggleGroup(g.sites)}
                title={g.sites.join(", ")}
              >
                {on ? "✓ " : "+ "}
                {g.name}
              </button>
            );
          })}
        </div>
        {v.blockedSites.length > 0 ? (
          <ul className="chips" aria-label="Blocked websites">
            {v.blockedSites.map((s) => (
              <li key={s} className="chip">
                {s}
                <button type="button" aria-label={`Unblock ${s}`} onClick={() => set("blockedSites", v.blockedSites.filter((x) => x !== s))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="fineprint">No websites blocked yet. Subdomains are included: blocking youtube.com also blocks m.youtube.com.</p>
        )}
        <Toggle
          checked={v.blockInAllApps}
          onChange={(c) => set("blockInAllApps", c)}
          label="Block them in every app and browser"
          help="Also stops other browsers and apps from reaching these sites (uses the Windows hosts file)."
        />
      </fieldset>

      <fieldset disabled={disabled}>
        <legend>Browsing</legend>
        <Toggle
          checked={v.blockPrivateBrowsing}
          onChange={(c) => set("blockPrivateBrowsing", c)}
          label="Turn off private browsing"
          help="No Incognito, InPrivate, guest or private windows, so everything is recorded in history."
        />
        <Toggle
          checked={v.keepHistory}
          onChange={(c) => set("keepHistory", c)}
          label="Keep history: it can't be deleted"
          help="Turns off clearing browsing history in the browsers."
        />
        <Toggle checked={v.safeSearch} onChange={(c) => set("safeSearch", c)} label="SafeSearch on Google and Bing" help="Filters explicit results." />
        <label className="toggle-row select-row">
          <span>
            <strong>YouTube Restricted Mode</strong>
            <span className="sub">Hides videos flagged as mature, and their comments.</span>
          </span>
          <select value={v.youtube} onChange={(e) => set("youtube", e.target.value as YoutubeMode)}>
            <option value="off">Off</option>
            <option value="moderate">Moderate</option>
            <option value="strict">Strict</option>
          </select>
        </label>
      </fieldset>

      <fieldset disabled={disabled}>
        <legend>What websites can use</legend>
        <Toggle checked={v.blockLocation} onChange={(c) => set("blockLocation", c)} label="Block location" help="Sites can't ask where this PC is." />
        <Toggle
          checked={v.blockNotifications}
          onChange={(c) => set("blockNotifications", c)}
          label="Block notifications"
          help="Sites can't send pop-up notifications."
        />
        <Toggle
          checked={v.blockCameraMic}
          onChange={(c) => set("blockCameraMic", c)}
          label="Block camera & microphone"
          help="Stops video chat sites. Also stops school video calls in the browser."
        />
        <Toggle checked={v.blockPopups} onChange={(c) => set("blockPopups", c)} label="Block pop-ups" help="Stops pop-up windows and redirects." />
        <Toggle
          checked={v.blockExtensions}
          onChange={(c) => set("blockExtensions", c)}
          label="Turn off browser extensions"
          help="Blocks new ones and switches off ones already installed (VPN and proxy extensions can get around blocks)."
        />
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>Games</legend>
        <Toggle
          checked={v.retroWindowOnly}
          onChange={(c) => set("retroWindowOnly", c)}
          label="Retro games only in Kakusei's window"
          help="Games Kakusei's window plays (Game Boy, GBA, NES, SNES, Sega) don't open in other emulators from the Retro games page, so only the cheats and mods you add are used. An emulator opened on its own still has its own cheat menu: Kakusei can't change other apps."
        />
        <Toggle
          checked={v.blockAutoClicker}
          onChange={(c) => set("blockAutoClicker", c)}
          label="Turn off the auto clicker"
          help="Kakusei's auto clicker, recorder and Roblox stay-awake don't run on this PC, and their hotkeys are let go. This is Kakusei's own rule: other auto clickers aren't stopped."
        />
      </fieldset>
      {!props.status.firefoxInstalled && <p className="fineprint">Firefox isn't installed. If it's added later, Save again so it gets the rules too.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- history

function History(props: {
  password: string;
  blocked: string[];
  keepHistory: boolean;
  blockPrivate: boolean;
  onBlock: (site: string) => void;
  notify: (m: string) => void;
}) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<HistoryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const req = useRef(0);
  const { password } = props;

  useEffect(() => {
    const id = ++req.current;
    setLoading(true);
    familyHistory(password, days)
      .then((r) => {
        if (id !== req.current) return;
        setData(r);
        setError(null);
      })
      .catch((e) => id === req.current && setError(errMsg(e)))
      .finally(() => id === req.current && setLoading(false));
  }, [password, days]);

  const q = query.trim().toLowerCase();
  const entries = useMemo(
    () => (data?.entries ?? []).filter((e) => !q || e.title.toLowerCase().includes(q) || e.url.toLowerCase().includes(q)),
    [data, q],
  );
  const top = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) counts.set(e.site, (counts.get(e.site) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [entries]);
  const byDay = useMemo(() => {
    const groups: { day: string; items: HistoryEntry[] }[] = [];
    for (const e of entries) {
      const day = new Date(e.visitedUnix * 1000).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
      const last = groups[groups.length - 1];
      if (last && last.day === day) last.items.push(e);
      else groups.push({ day, items: [e] });
    }
    return groups;
  }, [entries]);

  const isBlocked = (site: string) => props.blocked.some((b) => site === b || site.endsWith(`.${b}`));

  return (
    <div className="history" style={{ opacity: loading && data ? 0.6 : 1 }}>
      <div className="filter-row">
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="How far back">
          <option value={1}>Last 24 hours</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>
        <input type="search" placeholder="Search history" aria-label="Search history" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {(!props.keepHistory || !props.blockPrivate) && (
        <p className="fineprint">
          {!props.blockPrivate ? "Private browsing is allowed, so private windows aren't recorded here. " : ""}
          {!props.keepHistory ? "History can still be cleared in the browser." : ""}
        </p>
      )}

      {error && <div className="card notice error">{error}</div>}
      {!data && !error && (
        <div className="card loading-card">
          <div className="spinner small" aria-hidden />
          Reading history…
        </div>
      )}

      {data && (
        <>
          {top.length > 0 && (
            <section className="card panel">
              <h4>Most visited</h4>
              <ul className="rows top-sites">
                {top.map(([site, n]) => (
                  <li key={site}>
                    <span>
                      {site} <span className="sub">{n} visit{n === 1 ? "" : "s"}</span>
                    </span>
                    {isBlocked(site) ? (
                      <span className="tag on">Blocked</span>
                    ) : (
                      <button className="btn small ghost" onClick={() => props.onBlock(site)}>
                        Block
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {entries.length === 0 ? (
            <div className="card empty">{q ? "Nothing matches that search." : "No browsing in this time."}</div>
          ) : (
            byDay.map((g) => (
              <section key={g.day} className="card panel">
                <h4>{g.day}</h4>
                <ul className="history-list">
                  {g.items.map((e, i) => (
                    <li key={`${e.url}-${e.visitedUnix}-${i}`}>
                      <time>{new Date(e.visitedUnix * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time>
                      <div className="history-text">
                        <span className="history-title">{e.title || e.site}</span>
                        <span className="sub" title={e.url}>
                          {e.site} · {e.browser}
                        </span>
                      </div>
                      {isBlocked(e.site) ? (
                        <span className="tag on">Blocked</span>
                      ) : (
                        <button className="btn small ghost" onClick={() => props.onBlock(e.site)}>
                          Block site
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
          <p className="fineprint">
            History of this Windows account in {data.browsers.length ? data.browsers.join(", ") : "no browsers yet"}
            {data.unreadable.length > 0 && `. Couldn't read ${data.unreadable.join(", ")}`}. To see another account's
            history, open Kakusei while signed in to that account.
          </p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- account

function Account(props: {
  status: FamilyStatus;
  working: boolean;
  onChangePassword: (old: string, next: string) => Promise<boolean>;
  onTurnOff: () => void;
}) {
  const [old, setOld] = useState("");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(pw, confirm);
    if (problem) return setError(problem);
    setError(null);
    if (await props.onChangePassword(old, pw)) {
      setOld("");
      setPw("");
      setConfirm("");
    }
  }

  return (
    <>
      <form className="card panel" onSubmit={submit}>
        <h4>Change the family password</h4>
        <p className="panel-text muted">
          Anyone you gave the old password to can't change the rules any more, until you give them the new one.
        </p>
        <div className="pw-grid three">
          <label>
            Current password
            <input type="password" value={old} onChange={(e) => setOld(e.target.value)} autoComplete="current-password" disabled={props.working} />
          </label>
          <label>
            New password
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" disabled={props.working} />
          </label>
          <label>
            Type it again
            <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" disabled={props.working} />
          </label>
        </div>
        {error && <p className="form-error">{error}</p>}
        <button className="btn" type="submit" disabled={props.working || !old || !pw}>
          Change password
        </button>
      </form>

      <section className="card panel">
        <h4>Turn off Family controls</h4>
        <p className="panel-text muted">Removes every rule and puts browser settings back exactly as they were.</p>
        <button className="btn danger" onClick={props.onTurnOff} disabled={props.working}>
          Turn off…
        </button>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- guides

function ShortcutLink({ id, children }: { id: ShortcutId; children: ReactNode }) {
  const notify = useContext(Notify);
  return (
    <button type="button" className="linkish" onClick={() => openShortcut(id).catch((e) => notify(errMsg(e)))}>
      {children}
    </button>
  );
}

function Guides({ status }: { status: FamilyStatus }) {
  return (
    <section className="card panel guides">
      <h4>Make it airtight</h4>
      <details>
        <summary>
          Give your child a standard Windows account
          {status.accountIsAdmin === true && <span className="tag warn">This account is an admin</span>}
        </summary>
        <p>
          Kakusei's rules cover every account on this PC, but a child with an administrator account can approve their own
          changes. In Settings → Accounts → Other users, add an account for your child and leave it as a{" "}
          <em>Standard user</em>. <ShortcutLink id="otherUsers">Open account settings</ShortcutLink>
        </p>
      </details>
      <details>
        <summary>Screen time and app limits</summary>
        <p>
          Microsoft Family Safety (free) adds daily screen time, app and game limits, and activity reports for Windows and
          Xbox, alongside Kakusei's browser rules.{" "}
          <ShortcutLink id="familySafety">Open Microsoft Family Safety</ShortcutLink>
        </p>
      </details>
      <details>
        <summary>Your child's iPhone</summary>
        <p>
          Apple doesn't let other apps control an iPhone, so use Screen Time, which is built in. On the child's iPhone (or
          from yours, with Family Sharing):
        </p>
        <ol className="steps">
          <li>
            Settings → <strong>Screen Time</strong> → turn it on and choose <em>This is My Child's iPhone</em>.
          </li>
          <li>
            Tap <strong>Lock Screen Time Settings</strong> and pick a Screen Time passcode that's different from the
            phone's passcode.
          </li>
          <li>
            <strong>Content & Privacy Restrictions</strong> → App Store, Media, Web, & Games → Web Content →{" "}
            <em>Limit Adult Websites</em>, and add sites under <em>Never Allow</em>.
          </li>
          <li>
            In Content & Privacy Restrictions, set <strong>Location Services</strong>, <strong>Passcode Changes</strong>{" "}
            and <strong>Account Changes</strong> to Don't Allow, and stop <strong>Deleting Apps</strong> in iTunes & App
            Store Purchases.
          </li>
          <li>
            Use <strong>Downtime</strong> and <strong>App Limits</strong> for bedtime and daily limits.
          </li>
        </ol>
        <p className="fineprint">The iPhone page in Kakusei can still read the phone's storage, battery and crashes.</p>
      </details>
      {!isDesktop && <p className="fineprint">Browser preview: nothing here changes a real PC.</p>}
    </section>
  );
}

function TabButton(props: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button role="tab" aria-selected={props.active} className={`tab ${props.active ? "active" : ""}`} onClick={props.onClick}>
      {props.children}
    </button>
  );
}
