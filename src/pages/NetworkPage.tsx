import { useState } from "react";
import { networkCheck, openShortcut, saveReport } from "../api";
import type { Finding, NetworkReport, PingStats } from "../types";
import { ScoreRing } from "../components/ScoreRing";
import { FindingCard } from "../components/FindingCard";
import { PingChart } from "../components/PingChart";
import { RouteCard } from "../components/RouteCard";
import { VpnCard } from "../components/VpnCard";
import { errMsg, lossPct } from "../format";

type State = { kind: "idle" } | { kind: "running" } | { kind: "done"; report: NetworkReport } | { kind: "error"; message: string };

const ms = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v)} ms`;

export function NetworkPage({ notify, onAsk }: { notify: (m: string) => void; onAsk?: (f: Finding) => void }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [saving, setSaving] = useState(false);
  /** Goes up after each check, so the VPN card picks up the new numbers. */
  const [checks, setChecks] = useState(0);
  const report = state.kind === "done" ? state.report : null;

  async function run() {
    setState({ kind: "running" });
    try {
      setState({ kind: "done", report: await networkCheck() });
    } catch (e) {
      setState({ kind: "error", message: errMsg(e) });
    } finally {
      setChecks((n) => n + 1);
    }
  }

  async function save(r: NetworkReport) {
    setSaving(true);
    try {
      const path = await saveReport("network", r.link?.wifi?.ssid ?? r.link?.adapter ?? "connection", r);
      notify(`Saved to ${path}`);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  async function onShortcut(f: Finding) {
    if (!f.shortcut) return;
    try {
      await openShortcut(f.shortcut.id);
    } catch (e) {
      notify(errMsg(e));
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Network lag check</h1>
          <p className="muted">
            Pings your router and the internet for a few seconds to tell whether lag comes from your Wi-Fi, your PC or
            your internet provider. Close big downloads first for a fair result.
          </p>
        </div>
        <div className="head-actions">
          {report && (
            <button className="btn ghost" onClick={() => save(report)} disabled={saving}>
              {saving ? "Saving…" : "Save report"}
            </button>
          )}
          {state.kind !== "idle" && (
            <button className="btn primary" onClick={run} disabled={state.kind === "running"}>
              {state.kind === "running" ? "Checking…" : "Check again"}
            </button>
          )}
        </div>
      </div>

      {state.kind === "idle" && (
        <div className="card start-card">
          <p>Takes about 5 seconds. Nothing is changed.</p>
          <button className="btn primary big" onClick={run}>
            Check my connection
          </button>
        </div>
      )}

      {state.kind === "running" && (
        <div className="card loading-card" aria-live="polite">
          <div className="spinner small" aria-hidden />
          Pinging your router and the internet…
        </div>
      )}

      {state.kind === "error" && <div className="card notice error">{state.message}</div>}

      {report && (
        <>
          <section className="summary card">
            <ScoreRing score={report.score} />
            <div className="summary-text">
              <h1>{report.verdict}</h1>
              <p className="machine">{linkLine(report)}</p>
              <div className="stat-row">
                {report.router && <Stat label="Router" stats={report.router} />}
                {report.internet[0] && <Stat label="Internet" stats={bestOf(report.internet)} />}
                {report.dnsMs !== null && (
                  <div className="stat">
                    <span className="stat-label">DNS lookup</span>
                    <strong>{ms(report.dnsMs)}</strong>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="card panel">
            <h4>Ping during the check</h4>
            <PingChart series={[report.router, bestOf(report.internet)].filter((s): s is PingStats => !!s && s.samples.length > 0)} />
            {report.method === "tcp" && (
              <p className="fineprint">
                Timed with web connections instead of pings, so numbers run a little higher than in games.
              </p>
            )}
          </section>

          <div className="findings">
            {report.findings.map((f, i) => (
              <FindingCard key={`${f.id}-${i}`} finding={f} busy={false} onShortcut={onShortcut} onAction={() => {}} onAsk={onAsk} />
            ))}
          </div>
        </>
      )}

      <div className="network-tools">
        <RouteCard />
        <VpnCard version={checks} notify={notify} />
      </div>
    </div>
  );
}

/** The internet target that answered best, for the headline numbers and chart. */
function bestOf(targets: PingStats[]): PingStats {
  return [...targets].sort((a, b) => b.received - a.received || a.avgMs - b.avgMs)[0];
}

function linkLine(r: NetworkReport): string {
  const l = r.link;
  if (!l) return "Connection type unknown";
  if (l.kind === "wifi") {
    const w = l.wifi;
    const parts = [
      w?.ssid ? `Wi-Fi "${w.ssid}"` : "Wi-Fi",
      w?.band,
      w?.standard,
      w?.signalPercent != null ? `${w.signalPercent}% signal` : null,
      l.speedMbps ? `${l.speedMbps} Mbps link` : null,
    ];
    if (l.wifiDetailsHidden) parts.push("(turn on Location to see Wi-Fi details)");
    return parts.filter(Boolean).join("  ·  ");
  }
  const kind = { ethernet: "Ethernet cable", vpn: "VPN", other: "Network" }[l.kind];
  return [kind, l.adapter, l.speedMbps ? `${l.speedMbps >= 1000 ? `${l.speedMbps / 1000} Gbps` : `${l.speedMbps} Mbps`}` : null]
    .filter(Boolean)
    .join("  ·  ");
}

function Stat({ label, stats }: { label: string; stats: PingStats }) {
  const lost = stats.received === 0;
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <strong>{lost ? "No reply" : ms(stats.avgMs)}</strong>
      {!lost && (
        <span className="sub">
          ±{ms(stats.jitterMs)} jitter{stats.lossPercent > 0 ? ` · ${lossPct(stats.lossPercent)} lost` : ""}
        </span>
      )}
    </div>
  );
}
