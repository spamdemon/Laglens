import { useEffect, useState, type ReactNode } from "react";
import { isDesktop, openShortcut, runScan } from "./api";
import type { Finding, ScanReport, Severity } from "./types";
import { ScoreRing } from "./components/ScoreRing";
import { FindingCard } from "./components/FindingCard";
import { SystemPanel } from "./components/SystemPanel";
import { Logo } from "./components/Logo";
import { UpdateBanner } from "./components/UpdateBanner";
import { getVersion } from "@tauri-apps/api/app";

type State =
  | { kind: "idle" }
  | { kind: "scanning" }
  | { kind: "done"; report: ScanReport }
  | { kind: "error"; message: string };

type Filter = "problems" | "tips" | "good";

const SCAN_STEPS = [
  "Measuring CPU load…",
  "Checking memory…",
  "Reading display settings…",
  "Checking graphics drivers…",
  "Looking at startup apps…",
];

export default function App() {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [toast, setToast] = useState<string | null>(null);
  const [version, setVersion] = useState<string>(__APP_VERSION__);

  useEffect(() => {
    if (isDesktop) getVersion().then(setVersion).catch(() => {});
  }, []);

  async function scan() {
    setState({ kind: "scanning" });
    try {
      setState({ kind: "done", report: await runScan() });
    } catch (e) {
      setState({ kind: "error", message: String(e) });
    }
  }

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  }

  async function onShortcut(f: Finding) {
    if (!f.shortcut) return;
    try {
      await openShortcut(f.shortcut.id);
    } catch (e) {
      notify(String(e).replace(/^Error: /, ""));
    }
  }

  async function copyReport(report: ScanReport) {
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      notify("Report copied — paste it when asking for help.");
    } catch {
      notify("Couldn't access the clipboard.");
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <Logo />
          <span className="brand-name">LagLens</span>
          <span className="version">v{version}</span>
        </div>
        {state.kind === "done" && (
          <div className="topbar-actions">
            <button className="btn ghost" onClick={() => copyReport(state.report)}>
              Copy report
            </button>
            <button className="btn primary" onClick={scan}>
              Scan again
            </button>
          </div>
        )}
      </header>

      <UpdateBanner />

      {!isDesktop && (
        <div className="preview-banner">
          Browser preview: this shows <strong>sample data</strong>, not your PC. Run the desktop app to scan for real.
        </div>
      )}

      <main>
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
        {state.kind === "done" && <Results report={state.report} onShortcut={onShortcut} />}
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function Hero({ onScan }: { onScan: () => void }) {
  return (
    <div className="hero">
      <div className="hero-mark">
        <Logo size={72} />
      </div>
      <h1>Find out why your PC lags</h1>
      <p className="muted hero-sub">
        LagLens checks the things that actually cause stutter and low FPS (refresh rate, RAM pressure, background
        hogs, drivers, power settings, startup apps) and explains each one in plain English.
      </p>
      <button className="btn primary big" onClick={onScan}>
        Scan my PC
      </button>
      <p className="fineprint">Read-only. This version never changes anything on your PC. Takes about 2 seconds.</p>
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

function Results({ report, onShortcut }: { report: ScanReport; onShortcut: (f: Finding) => void }) {
  const problems = report.findings.filter((f) => f.severity === "critical" || f.severity === "warning");
  const tips = report.findings.filter((f) => f.severity === "info");
  const good = report.findings.filter((f) => f.severity === "good");
  const [filter, setFilter] = useState<Filter>(problems.length ? "problems" : tips.length ? "tips" : "good");

  const shown = { problems, tips, good }[filter];

  const s = report.snapshot;
  const gpu = s.gpus.find((g) => g.vendor !== "virtual") ?? s.gpus[0];

  return (
    <div className="results">
      <section className="summary card">
        <ScoreRing score={report.score} />
        <div className="summary-text">
          <h1>{report.verdict}</h1>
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
            <Tab active={filter === "good"} onClick={() => setFilter("good")} n={good.length}>
              Looks good
            </Tab>
          </div>
          {shown.length === 0 ? (
            <div className="empty card">
              {filter === "problems" ? "No problems found. Nice." : "Nothing here."}
            </div>
          ) : (
            shown.map((f, i) => <FindingCard key={`${f.id}-${i}`} finding={f} onShortcut={onShortcut} />)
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
