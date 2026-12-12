import { useEffect, useState } from "react";
import { isDesktop, openShortcut, psControllers, psOpenRemotePlay, psRemotePlay, psStickTest } from "../api";
import type { CheckState, Controller, PadModel, RemotePlayStatus, ShortcutId, StickTest, StickVerdict } from "../types";
import { errMsg } from "../format";
import { TrademarkNote } from "../components/TrademarkNote";

const MODEL: Record<PadModel, string> = { dualSense: "DualSense", dualSenseEdge: "DualSense Edge", dualShock4: "DualShock 4" };
const VERDICT: Record<StickVerdict, { label: string; sev: string }> = {
  centred: { label: "Centred", sev: "good" },
  slightlyOff: { label: "Slightly off", sev: "info" },
  drifting: { label: "Drifting", sev: "warning" },
};
const STATE: Record<CheckState, { label: string; sev: string }> = {
  good: { label: "OK", sev: "good" },
  warning: { label: "Fix", sev: "warning" },
  unknown: { label: "Check", sev: "info" },
};

type Test = { index: number; phase: "running" } | { index: number; phase: "done"; result: StickTest } | { index: number; phase: "error"; message: string };

/**
 * PlayStation: the PS5 or PS4 controller on this PC (battery, stick drift
 * test, using it in PC games) and PS Remote Play (is this PC ready, open the
 * app). Read-only: nothing is installed and the controller isn't changed.
 */
export function PlayStationPage({ notify }: { notify: (m: string) => void }) {
  const [pads, setPads] = useState<Controller[] | null>(null);
  const [remote, setRemote] = useState<RemotePlayStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [test, setTest] = useState<Test | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [p, r] = await Promise.all([psControllers(), psRemotePlay()]);
      setPads(p);
      setRemote(r);
      setTest((t) => (t && t.index < p.length ? t : null));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function runTest(index: number) {
    setTest({ index, phase: "running" });
    try {
      setTest({ index, phase: "done", result: await psStickTest(index) });
    } catch (e) {
      setTest({ index, phase: "error", message: errMsg(e) });
    }
  }

  async function shortcut(id: ShortcutId) {
    try {
      await openShortcut(id);
    } catch (e) {
      notify(errMsg(e));
    }
  }

  async function openApp() {
    try {
      await psOpenRemotePlay();
      notify(isDesktop ? "Opening PS Remote Play…" : "In the browser preview nothing opens. The desktop app opens PS Remote Play.");
    } catch (e) {
      notify(errMsg(e));
    }
  }

  return (
    <div className="page ps-page">
      <div className="page-head">
        <div>
          <h1>PlayStation</h1>
          <p className="muted">
            Your PS5 or PS4 controller on this PC, and playing your PS5 on this PC with PS Remote Play. Kakusei only reads:
            it doesn't install drivers or change anything on the controller.
          </p>
        </div>
        <div className="head-actions">
          <button className="btn primary" onClick={load} disabled={loading}>
            {loading ? "Checking…" : "Check again"}
          </button>
        </div>
      </div>

      {error && <div className="card notice error">{error}</div>}

      <section className="card panel" aria-labelledby="pads-title">
        <h4 id="pads-title">Controllers</h4>
        {pads === null && <p className="muted">Looking for controllers…</p>}
        {pads?.length === 0 && (
          <div className="ps-empty">
            <p>No PlayStation controller is connected. Plug it in with a USB cable, or pair it over Bluetooth:</p>
            <ol className="steps">
              <li>
                Hold the <strong>Create</strong> button, then also hold the <strong>PS</strong> button, until the light bar
                flashes twice.
              </li>
              <li>
                On this PC: Settings → Bluetooth &amp; devices → <strong>Add device</strong> → Bluetooth, and pick{" "}
                <strong>DualSense Wireless Controller</strong>.
              </li>
            </ol>
            <div className="row-actions">
              <button className="btn" onClick={() => shortcut("bluetoothSettings")}>
                Open Bluetooth settings
              </button>
              <button className="btn ghost" onClick={() => shortcut("dualSensePairing")}>
                Sony's pairing guide
              </button>
            </div>
          </div>
        )}
        {pads?.map((p, i) => (
          <div className="pad" key={i} aria-label={`${MODEL[p.model]} ${i + 1}`}>
            <div className="pad-head">
              <strong>{MODEL[p.model]}</strong>
              <span className="tag on">{p.connection === "usb" ? "USB cable" : "Bluetooth"}</span>
              <span className="pad-battery">
                {p.battery ? (
                  <>
                    <span className="bar" aria-hidden>
                      <span
                        className={`fill ${p.battery.percent <= 20 && !p.battery.charging ? "tone-critical" : "tone-ok"}`}
                        style={{ width: `${p.battery.percent}%` }}
                      />
                    </span>
                    <span>
                      Battery {p.battery.full ? "full" : `${p.battery.percent}%`}
                      {p.battery.charging ? ", charging" : ""}
                    </span>
                  </>
                ) : (
                  <span className="muted">Battery unknown</span>
                )}
              </span>
              <button className="btn" onClick={() => runTest(i)} disabled={test?.phase === "running"}>
                {test?.index === i && test.phase === "running" ? "Listening…" : "Test the sticks"}
              </button>
            </div>
            {p.note && <p className="muted small">{p.note}</p>}
            {test?.index === i && <TestResult test={test} />}
          </div>
        ))}
      </section>

      <section className="card panel" aria-labelledby="pc-games-title">
        <h4 id="pc-games-title">Using it in PC games</h4>
        <ul className="ps-notes">
          <li>Many PC games support the DualSense directly: plug it in and play.</li>
          <li>
            <strong>Steam</strong> makes it work in every Steam game, and in other games you add to Steam: Steam → Settings →
            Controller, and turn on Steam Input for PlayStation controllers. If a game's own DualSense features (adaptive
            triggers, haptics) stop working, turn Steam Input off for that game in its Properties → Controller.
          </li>
          <li>Haptics need the USB cable on PC, and a game that supports them.</li>
          <li>
            <strong>Kakusei's game window</strong> (Retro games) reads PS4 and PS5 controllers itself, over USB or Bluetooth: no
            Steam or driver needed. Cross is B and circle is A, where those buttons sit on a Nintendo controller.
          </li>
          <li>
            Kakusei doesn't suggest DS4Windows or the ViGEmBus driver it installs to make the controller look like an Xbox
            one: both are no longer maintained.
          </li>
        </ul>
      </section>

      <section className="card panel" aria-labelledby="remote-title">
        <h4 id="remote-title">PS Remote Play</h4>
        {remote === null && <p className="muted">Checking this PC…</p>}
        {remote && (
          <>
            <p className="ps-verdict">{remote.title}</p>
            <ul className="check-list">
              {remote.checks.map((c) => (
                <li key={c.id}>
                  <span className={`pill sev-${STATE[c.state].sev}`}>{STATE[c.state].label}</span>
                  <div>
                    <strong>{c.title}</strong>
                    <span className="sub">{c.detail}</span>
                  </div>
                </li>
              ))}
            </ul>
            <div className="row-actions">
              {remote.app ? (
                <button className="btn primary" onClick={openApp}>
                  Open PS Remote Play
                </button>
              ) : (
                <button className="btn primary" onClick={() => shortcut("psRemotePlay")}>
                  Get PS Remote Play
                </button>
              )}
            </div>
            <h5>On your PS5</h5>
            <ol className="steps">
              <li>
                Settings → System → Remote Play → turn on <strong>Enable Remote Play</strong>.
              </li>
              <li>
                To start it while the PS5 is in rest mode: Settings → System → Power Saving → Features Available in Rest Mode
                → turn on <strong>Stay Connected to the Internet</strong> and <strong>Enable Turning on PS5 from Network</strong>.
              </li>
            </ol>
          </>
        )}
      </section>
      <TrademarkNote>
        PlayStation, PS5, DualSense and PS Remote Play are trademarks of Sony Interactive Entertainment.
      </TrademarkNote>
    </div>
  );
}

function TestResult({ test }: { test: Test }) {
  if (test.phase === "running") {
    return (
      <div className="pad-test" aria-live="polite">
        <div className="spinner small" aria-hidden />
        Put the controller down and don't touch it for 3 seconds…
      </div>
    );
  }
  if (test.phase === "error") return <p className="error-text">{test.message}</p>;
  const t = test.result;
  return (
    <div className="pad-test done" aria-live="polite">
      <strong>{t.title}</strong>
      <p className="muted">{t.detail}</p>
      {!t.touched && t.sticks.length > 0 && (
        <table className="stick-table">
          <tbody>
            {t.sticks.map((s) => (
              <tr key={s.name}>
                <th scope="row">{s.name}</th>
                <td>
                  <span className={`pill sev-${VERDICT[s.verdict].sev}`}>{VERDICT[s.verdict].label}</span>
                </td>
                <td className="num">{s.offsetPercent.toFixed(1)}% off centre</td>
                <td className="muted">{s.detail}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">Triggers</th>
              <td colSpan={3} className="muted">
                {t.triggers.map((x) => `${x.name} ${x.restPercent.toFixed(0)}%`).join(", ")} at rest
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
