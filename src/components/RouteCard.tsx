import { useState } from "react";
import { routeCheck } from "../api";
import type { RouteReport, RouteZone } from "../types";
import { errMsg } from "../format";

type State = { kind: "idle" } | { kind: "running"; target: string } | { kind: "done"; report: RouteReport } | { kind: "error"; message: string };

const ZONE: Record<RouteZone, string> = { home: "Your home", provider: "Your provider", vpn: "VPN", internet: "Rest of the way" };

const VPN_LABEL: Record<RouteReport["vpn"], string | null> = {
  cantHelp: "A VPN can't help",
  mightHelp: "A gaming VPN might help",
  notNeeded: "No VPN needed",
  compare: "Compare with it off",
  unknown: null,
};

const ms = (v: number) => `${Math.round(v)} ms`;

/** Route check: where on the way to a server the lag starts. */
export function RouteCard() {
  const [target, setTarget] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const report = state.kind === "done" ? state.report : null;

  async function run() {
    const t = target.trim();
    setState({ kind: "running", target: t || "Cloudflare" });
    try {
      setState({ kind: "done", report: await routeCheck(t) });
    } catch (e) {
      setState({ kind: "error", message: errMsg(e) });
    }
  }

  return (
    <section className="card panel route-card" aria-labelledby="route-title">
      <h4 id="route-title">Where does the lag start?</h4>
      <p className="panel-text">
        Follows the route to a server and times each part of the way: your home, your internet provider and the rest.
        Then it says whether a gaming VPN could help. Takes about 3 seconds; nothing is changed.
      </p>
      <form
        className="site-input"
        onSubmit={(e) => {
          e.preventDefault();
          if (state.kind !== "running") run();
        }}
      >
        <input
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="Cloudflare (1.1.1.1), or a game server's name or address"
          aria-label="Server to check the route to"
          spellCheck={false}
          maxLength={253}
        />
        <button className="btn primary" type="submit" disabled={state.kind === "running"}>
          {state.kind === "running" ? "Checking…" : report ? "Check again" : "Check the route"}
        </button>
      </form>
      <p className="fineprint">Some games show the server's address in their network or performance stats.</p>

      {state.kind === "running" && (
        <p className="loading-line muted" aria-live="polite">
          <span className="spinner small" aria-hidden /> Following the route to {state.target}…
        </p>
      )}
      {state.kind === "error" && <p className="form-error">{state.message}</p>}

      {report && (
        <div className="route-result" aria-live="polite">
          <h3 className={`route-verdict spot-${report.spot}`}>{report.title}</h3>
          <p className="route-detail">{report.detail}</p>
          <Parts report={report} />
          {VPN_LABEL[report.vpn] && (
            <div className={`route-vpn vpn-${report.vpn}`}>
              <span className="pill">{VPN_LABEL[report.vpn]}</span>
              <p>{report.vpnDetail}</p>
            </div>
          )}
          <details className="route-hops">
            <summary>
              Show all {report.hops.length} hops to {report.target} ({report.address})
            </summary>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Answered from</th>
                  <th>Time</th>
                  <th>Part</th>
                </tr>
              </thead>
              <tbody>
                {report.hops.map((h) => (
                  <tr key={h.n}>
                    <td>{h.n}</td>
                    <td>{h.address ?? <span className="muted">No answer (normal for some routers)</span>}</td>
                    <td>{h.ms === null ? "—" : ms(h.ms)}</td>
                    <td>{ZONE[h.zone]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="fineprint">
              Routers answer route checks last, so one hop can look slow while the ones after it are fast. Each part is
              judged by the fastest time from there on.
            </p>
          </details>
        </div>
      )}
    </section>
  );
}

/** Home → provider → rest of the way, each with the time it adds. */
function Parts({ report: r }: { report: RouteReport }) {
  const total = r.totalMs ?? 0;
  if (total <= 0) return null;
  const parts: { label: string; added: number; zone: RouteZone }[] = [];
  let before = 0;
  if (r.homeMs !== null) {
    parts.push({ label: r.viaVpn ? "To the VPN server" : "Your home", added: r.homeMs, zone: r.viaVpn ? "vpn" : "home" });
    before = r.homeMs;
  }
  if (r.providerMs !== null && !r.viaVpn) {
    parts.push({ label: "Your provider", added: Math.max(0, r.providerMs - before), zone: "provider" });
    before = r.providerMs;
  }
  parts.push({ label: "Rest of the way", added: Math.max(0, total - before), zone: "internet" });
  const sum = parts.reduce((a, p) => a + p.added, 0) || 1;
  return (
    <div className="route-parts">
      <div className="route-bar" aria-hidden>
        {parts.map((p) => (
          <span key={p.label} className={`zone-${p.zone}`} style={{ flexGrow: Math.max(p.added / sum, 0.04) }} />
        ))}
      </div>
      <div className="route-legend">
        {parts.map((p) => (
          <div key={p.label} className="stat">
            <span className="stat-label">
              <i className={`dot zone-${p.zone}`} aria-hidden /> {p.label}
            </span>
            <strong>+{ms(p.added)}</strong>
          </div>
        ))}
        <div className="stat">
          <span className="stat-label">In total</span>
          <strong>{ms(total)}</strong>
        </div>
      </div>
    </div>
  );
}
