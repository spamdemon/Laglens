import { useEffect, useState } from "react";
import { isDesktop, openShortcut, vpnStatus, vpnSwitch } from "../api";
import type { PingSummary, VpnStatus } from "../types";
import { ago, errMsg } from "../format";

const ms = (v: number) => `${Math.round(v)} ms`;

/**
 * The VPNs on this PC: which one carries the traffic, switching Windows' own
 * VPN connections (logged in Changes), and ping with and without a VPN.
 * `version` goes up after each network check so the comparison refreshes.
 */
export function VpnCard({ version, notify }: { version: number; notify: (m: string) => void }) {
  const [status, setStatus] = useState<VpnStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [switched, setSwitched] = useState(false);

  async function load() {
    try {
      setStatus(await vpnStatus());
      setError(null);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  useEffect(() => {
    load();
    setSwitched(false);
  }, [version]);

  async function toggle(name: string, on: boolean) {
    setBusy(name);
    try {
      await vpnSwitch(name, on);
      notify(`${on ? "Connected" : "Disconnected"} "${name}". You can undo it in Changes.`);
      setSwitched(true);
      await load();
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function openSettings() {
    try {
      await openShortcut("vpnSettings");
    } catch (e) {
      notify(errMsg(e));
    }
  }

  const none = status && status.connections.length === 0 && status.apps.length === 0;

  return (
    <section className="card panel vpn-card" aria-labelledby="vpn-title">
      <h4 id="vpn-title">
        VPN
        {isDesktop && (
          <button className="linkish" onClick={openSettings}>
            Open VPN settings
          </button>
        )}
      </h4>
      {error && <p className="form-error">{error}</p>}
      {!status && !error && <p className="muted">Looking for VPNs…</p>}
      {status && (
        <>
          <p className="panel-text">
            {status.active ? (
              <>
                Your traffic goes through <strong>{status.active}</strong> right now.
              </>
            ) : none ? (
              "There's no VPN on this PC. VPN connections you add in Windows' settings show up here, and so do VPN apps."
            ) : (
              "No VPN is on right now: your traffic goes straight out."
            )}
          </p>

          {!none && (
            <ul className="vpn-list">
              {status.connections.map((c) => (
                <li key={`w-${c.name}`}>
                  <div>
                    <strong>{c.name}</strong>
                    <span className="sub">Windows VPN connection</span>
                  </div>
                  <span className={`tag ${c.connected ? "on" : "off"}`}>{c.connected ? "Connected" : "Off"}</span>
                  <button
                    className="btn small"
                    disabled={busy !== null}
                    onClick={() => toggle(c.name, !c.connected)}
                    aria-label={`${c.connected ? "Disconnect" : "Connect"} ${c.name}`}
                  >
                    {busy === c.name ? (c.connected ? "Disconnecting…" : "Connecting…") : c.connected ? "Disconnect" : "Connect"}
                  </button>
                </li>
              ))}
              {status.apps.map((a) => (
                <li key={`a-${a.name}`}>
                  <div>
                    <strong>{a.name}</strong>
                    <span className="sub">VPN app · switch it on or off in the app</span>
                  </div>
                  <span className={`tag ${a.connected ? "on" : "off"}`}>{a.connected ? "Connected" : "Off"}</span>
                </li>
              ))}
            </ul>
          )}
          {switched && <p className="fineprint">Check your connection again to see what the change did to ping.</p>}

          <Comparison status={status} />
        </>
      )}
    </section>
  );
}

function Comparison({ status: s }: { status: VpnStatus }) {
  const line = (label: string, p: PingSummary) => (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <strong>{ms(p.pingMs)}</strong>
      <span className="sub">
        {p.via} · {ago(p.atUnix)}
      </span>
    </div>
  );
  if (s.comparison && s.withVpn && s.withoutVpn) {
    return (
      <div className={`vpn-compare faster-${s.comparison.faster}`}>
        <h3>{s.comparison.title}</h3>
        <p>{s.comparison.detail}</p>
        <div className="stat-row">
          {line("With a VPN", s.withVpn)}
          {line("Without", s.withoutVpn)}
        </div>
      </div>
    );
  }
  const one = s.withVpn ?? s.withoutVpn;
  return (
    <div className="vpn-compare">
      <p className="muted">
        {one
          ? `Your last check was ${s.withVpn ? "with" : "without"} a VPN (${ms(one.pingMs)}). Check your connection ${s.withVpn ? "with it off" : "with a VPN on"} too, and Kakusei shows which is faster.`
          : "Check your connection with a VPN on and with it off, and Kakusei shows which is faster for you."}
      </p>
    </div>
  );
}
