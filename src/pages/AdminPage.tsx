import { useEffect, useMemo, useState, type ReactNode } from "react";
import { adminApps, adminOverview, adminProblems, adminSecurity, openShortcut } from "../api";
import type { AdminOverview, InstalledApp, ProblemsReport, SecurityReport, Severity, ShortcutId } from "../types";
import { ago, bytes, duration, errMsg } from "../format";
import { AdminMode } from "../components/AdminMode";

type Tab = "security" | "problems" | "apps" | "mode";
type Load<T> = { kind: "idle" } | { kind: "loading" } | { kind: "done"; value: T } | { kind: "error"; message: string };

const SEV: Record<Severity, string> = { critical: "Fix now", warning: "Warning", info: "Note", good: "OK" };
const REACH = { anyNetwork: "Any network", thisNetwork: "This network", thisPcOnly: "This PC only" } as const;

export function AdminPage(props: { notify: (m: string) => void; active: boolean; onAsk: (q: string) => void }) {
  const { notify, active, onAsk } = props;
  const [tab, setTab] = useState<Tab>("security");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [security, setSecurity] = useState<Load<SecurityReport>>({ kind: "idle" });
  const [problems, setProblems] = useState<Load<ProblemsReport>>({ kind: "idle" });
  const [days, setDays] = useState(7);
  const [apps, setApps] = useState<Load<InstalledApp[]>>({ kind: "idle" });

  useEffect(() => {
    if (active && !overview) adminOverview().then(setOverview).catch((e) => notify(errMsg(e)));
  }, [active, overview, notify]);

  async function load<T>(set: (l: Load<T>) => void, fn: () => Promise<T>) {
    set({ kind: "loading" });
    try {
      set({ kind: "done", value: await fn() });
    } catch (e) {
      set({ kind: "error", message: errMsg(e) });
    }
  }

  useEffect(() => {
    if (!active) return;
    if (tab === "security" && security.kind === "idle") load(setSecurity, adminSecurity);
    if (tab === "problems" && problems.kind === "idle") load(setProblems, () => adminProblems(days));
    if (tab === "apps" && apps.kind === "idle") load(setApps, adminApps);
  }, [active, tab, security.kind, problems.kind, apps.kind, days]);

  const open = (id: ShortcutId) => openShortcut(id).catch((e) => notify(errMsg(e)));

  return (
    <div className="page admin-page">
      <div className="page-head">
        <div>
          <h1>Admin</h1>
          <p className="muted">
            What an administrator checks: security, crashes and errors, and what's installed, which only read. Admin mode is where the
            owner's admin password unlocks Kakusei's admin features.
          </p>
        </div>
      </div>

      {overview && (
        <section className="card overview">
          <Fact label="PC">{overview.computerName}</Fact>
          <Fact label="Windows">
            {overview.windows ?? "?"}
            {overview.build && <span className="sub"> build {overview.build}</span>}
          </Fact>
          {(overview.maker || overview.model) && <Fact label="Made by">{[overview.maker, overview.model].filter(Boolean).join(" ")}</Fact>}
          {overview.bios && <Fact label="BIOS">{overview.bios}</Fact>}
          <Fact label="Running for">{duration(overview.uptimeSecs)}</Fact>
          {overview.installedUnix && <Fact label="Windows installed">{new Date(overview.installedUnix * 1000).toLocaleDateString()}</Fact>}
          <Fact label="Signed in as">
            {overview.user}
            {overview.isAdmin != null && <span className={`tag ${overview.isAdmin ? "on" : ""}`}>{overview.isAdmin ? "administrator" : "standard user"}</span>}
          </Fact>
        </section>
      )}

      <div className="tabs" role="tablist">
        {(
          [
            ["security", "Security check"],
            ["problems", "Crashes & errors"],
            ["apps", "Installed apps"],
            ["mode", "Admin mode"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "security" && (
        <Loaded load={security} waiting="Checking Windows Security, the firewall, updates and accounts…" retry={() => load(setSecurity, adminSecurity)}>
          {(r) => <SecurityView r={r} open={open} onAsk={onAsk} />}
        </Loaded>
      )}

      {tab === "problems" && (
        <>
          <div className="filter-row">
            <span className="muted">Look back</span>
            {[1, 7, 30].map((d) => (
              <button
                key={d}
                className={`chip-toggle ${days === d ? "on" : ""}`}
                aria-pressed={days === d}
                onClick={() => {
                  setDays(d);
                  load(setProblems, () => adminProblems(d));
                }}
              >
                {d === 1 ? "1 day" : `${d} days`}
              </button>
            ))}
          </div>
          <Loaded load={problems} waiting="Reading Windows' logs…" retry={() => load(setProblems, () => adminProblems(days))}>
            {(r) => <ProblemsView r={r} onAsk={onAsk} />}
          </Loaded>
        </>
      )}

      {tab === "apps" && (
        <Loaded load={apps} waiting="Listing installed apps…" retry={() => load(setApps, adminApps)}>
          {(list) => <AppsView apps={list} open={open} onAsk={onAsk} />}
        </Loaded>
      )}

      {tab === "mode" && <AdminMode notify={notify} active={active} />}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fact">
      <span className="stat-label">{label}</span>
      <span>{children}</span>
    </div>
  );
}

function Loaded<T>(props: { load: Load<T>; waiting: string; retry: () => void; children: (v: T) => ReactNode }) {
  const l = props.load;
  if (l.kind === "done") return <>{props.children(l.value)}</>;
  if (l.kind === "error")
    return (
      <div className="card notice error row-actions">
        <span className="grow">{l.message}</span>
        <button className="btn small" onClick={props.retry}>
          Try again
        </button>
      </div>
    );
  return (
    <div className="card loading-card" aria-live="polite">
      <div className="spinner small" aria-hidden />
      {props.waiting}
    </div>
  );
}

function SecurityView({ r, open, onAsk }: { r: SecurityReport; open: (id: ShortcutId) => void; onAsk: (q: string) => void }) {
  const exposed = r.openPorts.filter((p) => p.reach !== "thisPcOnly");
  return (
    <>
      <section className="card panel">
        <div className="panel-head">
          <h4>Summary</h4>
          <button className="btn small ghost" onClick={() => onAsk("Run a security check on my PC and explain anything I should fix, most important first.")}>
            Ask Kakusei about it
          </button>
        </div>
        <ul className="note-list">
          {r.notes.map((n) => (
            <li key={n.text}>
              <span className={`pill sev-${n.severity}`}>{SEV[n.severity]}</span>
              {n.text}
            </li>
          ))}
        </ul>
        <div className="fix-buttons">
          <button className="btn small ghost" onClick={() => open("windowsSecurity")}>
            Windows Security →
          </button>
          <button className="btn small ghost" onClick={() => open("firewall")}>
            Firewall →
          </button>
          <button className="btn small ghost" onClick={() => open("windowsUpdate")}>
            Windows Update →
          </button>
        </div>
      </section>

      <section className="card panel">
        <div className="panel-head">
          <h4>Accounts on this PC</h4>
          <button className="btn small ghost" onClick={() => open("otherUsers")}>
            Manage accounts →
          </button>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col">Type</th>
              <th scope="col">Status</th>
              <th scope="col">Last signed in</th>
            </tr>
          </thead>
          <tbody>
            {r.accounts.map((a) => (
              <tr key={a.name} className={a.enabled ? "" : "dim"}>
                <td>{a.name}</td>
                <td>{a.admin ? "Administrator" : "Standard"}</td>
                <td>{a.enabled ? "On" : "Off"}</td>
                <td>{a.lastLogonDaysAgo == null ? "Never" : a.lastLogonDaysAgo === 0 ? "Today" : `${a.lastLogonDaysAgo} days ago`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card panel">
        <div className="panel-head">
          <h4>Programs other devices can connect to</h4>
          {r.openPorts.some((p) => p.port === 3389 && p.reach !== "thisPcOnly") && (
            <button className="btn small ghost" onClick={() => open("remoteDesktop")}>
              Remote Desktop settings →
            </button>
          )}
        </div>
        {exposed.length === 0 ? (
          <p className="panel-text muted">Nothing on this PC accepts connections from other devices.</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Program</th>
                <th scope="col">What it is</th>
                <th scope="col">Port</th>
                <th scope="col">Reachable from</th>
              </tr>
            </thead>
            <tbody>
              {exposed.map((p) => (
                <tr key={`${p.port}-${p.process}`}>
                  <td>{p.process}</td>
                  <td>{p.what ?? <span className="muted">Not sure</span>}</td>
                  <td className="num">{p.port}</td>
                  <td>{REACH[p.reach]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="fineprint">
          The firewall still decides who can actually connect. {r.openPorts.length - exposed.length} more only accept
          connections from this PC itself.
        </p>
      </section>
    </>
  );
}

function ProblemsView({ r, onAsk }: { r: ProblemsReport; onAsk: (q: string) => void }) {
  const real = r.groups.filter((g) => g.severity !== "good");
  return (
    <>
      <section className="card summary-strip">
        <Big n={r.blueScreens} label="blue screens" bad />
        <Big n={r.unexpectedShutdowns} label="unexpected shutdowns" bad />
        <Big n={r.appCrashes} label="app crashes" />
        <button
          className="btn small ghost push-right"
          onClick={() =>
            onAsk(`Look at the crashes and errors on my PC from the last ${r.days} days. What's causing them, and what should I do first?`)
          }
        >
          Ask Kakusei what to do
        </button>
      </section>
      {real.length === 0 && <div className="empty card">No crashes or serious errors in the last {r.days === 1 ? "day" : `${r.days} days`}. Nice.</div>}
      <ul className="problem-list">
        {r.groups.map((g) => (
          <li key={`${g.source}-${g.eventId}-${g.title}`} className={`card problem sev-${g.severity}`}>
            <div className="problem-head">
              <span className={`pill sev-${g.severity}`}>{SEV[g.severity]}</span>
              <strong className="grow">{g.title}</strong>
              <span className="count-badge">{g.count}×</span>
              <span className="sub">last {ago(g.lastUnix)}</span>
            </div>
            <p className="detail">{g.explain}</p>
            {g.example && g.example !== g.explain && <p className="fineprint mono">{g.example}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

function Big({ n, label, bad }: { n: number; label: string; bad?: boolean }) {
  return (
    <div className={`big-count ${n > 0 && bad ? "bad" : ""}`}>
      <strong>{n}</strong>
      <span>{label}</span>
    </div>
  );
}

type Sort = "name" | "size" | "date";

function AppsView({ apps, open, onAsk }: { apps: InstalledApp[]; open: (id: ShortcutId) => void; onAsk: (q: string) => void }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("name");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = apps.filter((a) => !q || a.name.toLowerCase().includes(q) || (a.publisher ?? "").toLowerCase().includes(q));
    const by: Record<Sort, (a: InstalledApp, b: InstalledApp) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0),
      date: (a, b) => (b.installed ?? "").localeCompare(a.installed ?? ""),
    };
    return [...list].sort(by[sort]);
  }, [apps, query, sort]);
  const total = apps.reduce((n, a) => n + (a.sizeBytes ?? 0), 0);

  return (
    <section className="card panel">
      <div className="panel-head">
        <input className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search apps or publishers" aria-label="Search apps" />
        <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
          <option value="name">Name</option>
          <option value="size">Biggest first</option>
          <option value="date">Newest first</option>
        </select>
        <button className="btn small ghost" onClick={() => onAsk("Look at the apps installed on my PC. Is there anything I don't need, anything risky, or anything that might slow it down?")}>
          Ask Kakusei
        </button>
        <button className="btn small ghost" onClick={() => open("installedApps")}>
          Uninstall apps →
        </button>
      </div>
      <p className="fineprint">
        {apps.length} apps{total > 0 ? `, about ${bytes(total)} (as reported by their installers)` : ""}.
      </p>
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">App</th>
            <th scope="col">Publisher</th>
            <th scope="col">Version</th>
            <th scope="col">Installed</th>
            <th scope="col" className="num">
              Size
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((a) => (
            <tr key={`${a.name}-${a.version}`}>
              <td>{a.name}</td>
              <td className="muted">{a.publisher}</td>
              <td className="muted">{a.version}</td>
              <td className="muted">{a.installed}</td>
              <td className="num">{a.sizeBytes ? bytes(a.sizeBytes) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
