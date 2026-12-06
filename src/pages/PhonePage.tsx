import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  openShortcut,
  phoneCancelScan,
  phoneCheckins,
  phoneForget,
  phonePair,
  phoneScan,
  phoneSetWifi,
  phoneStatus,
  saveReport,
} from "../api";
import type { CheckIns, Finding, PhoneReport, PhoneStatus, PhoneSummary } from "../types";
import { ScoreRing } from "../components/ScoreRing";
import { FindingCard } from "../components/FindingCard";
import { Modal } from "../components/Modal";
import { ago, errMsg, gb } from "../format";

type Scan =
  | { kind: "none" }
  | { kind: "running"; udid: string; step: string; files: number; media: boolean }
  | { kind: "done"; report: PhoneReport }
  | { kind: "error"; message: string };

type Dialog = { kind: "pair"; phone: PhoneSummary } | { kind: "forget"; phone: PhoneSummary } | { kind: "shortcut" };

export function PhonePage({ notify, active }: { notify: (m: string) => void; active: boolean }) {
  const [status, setStatus] = useState<PhoneStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [scan, setScan] = useState<Scan>({ kind: "none" });
  const [includeMedia, setIncludeMedia] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [checkins, setCheckins] = useState<CheckIns | null>(null);
  const loading = useRef(false);

  const refresh = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      setStatus(await phoneStatus());
      setStatusError(null);
    } catch (e) {
      setStatusError(errMsg(e));
    } finally {
      loading.current = false;
    }
  }, []);

  // Look for phones while this page is open; plugging one in shows it within a few seconds.
  useEffect(() => {
    if (!active) return;
    refresh();
    phoneCheckins().then(setCheckins).catch(() => {});
    const t = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 4000);
    return () => window.clearInterval(t);
  }, [active, refresh]);

  const phones = status?.status === "ready" ? status.phones : [];
  const report = scan.kind === "done" ? scan.report : null;

  async function pair(p: PhoneSummary) {
    setDialog({ kind: "pair", phone: p });
    try {
      await phonePair(p.udid);
      notify(`Connected to ${p.name}.`);
      await refresh();
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setDialog(null);
    }
  }

  async function forget(p: PhoneSummary) {
    setBusy("forget");
    try {
      await phoneForget(p.udid);
      if (report?.phone.device.udid === p.udid) setScan({ kind: "none" });
      notify(`${p.name} is forgotten on this PC.`);
      await refresh();
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
      setDialog(null);
    }
  }

  async function runScan(p: PhoneSummary) {
    setScan({ kind: "running", udid: p.udid, step: "Connecting", files: 0, media: includeMedia });
    try {
      const r = await phoneScan(p.udid, includeMedia, (pr) =>
        setScan((s) => (s.kind === "running" ? { ...s, step: pr.step, files: pr.files } : s)),
      );
      setScan({ kind: "done", report: r });
    } catch (e) {
      setScan({ kind: "error", message: errMsg(e) });
    }
  }

  async function setWifi(on: boolean) {
    if (!report) return;
    setBusy("wifi");
    try {
      await phoneSetWifi(report.phone.device.udid, on);
      setScan({
        kind: "done",
        report: { ...report, phone: { ...report.phone, security: { ...report.phone.security, wifiSync: on } } },
      });
      notify(on ? "Wi-Fi sync is on. Scan this iPhone without the cable when it's on the same Wi-Fi." : "Wi-Fi sync is off.");
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function save(r: PhoneReport) {
    setBusy("save");
    try {
      notify(`Saved to ${await saveReport("phone", r.phone.device.name, r)}`);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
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

  const scanning = scan.kind === "running";

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>iPhone</h1>
          <p className="muted">
            Check your iPhone's storage, battery health, apps and crashes from this PC. Read-only: Kakusei never
            changes, deletes or uploads anything on the phone, and only works with a phone you've unlocked and trusted.
          </p>
        </div>
        <div className="head-actions">
          {report && (
            <button className="btn ghost" onClick={() => save(report)} disabled={busy !== null}>
              {busy === "save" ? "Saving…" : "Save report"}
            </button>
          )}
        </div>
      </div>

      {statusError && <div className="card notice error">{statusError}</div>}
      {!status && !statusError && (
        <div className="card loading-card">
          <div className="spinner small" aria-hidden />
          Looking for iPhones…
        </div>
      )}

      {status?.status === "driverMissing" && (
        <div className="card panel setup-card">
          <h3>One-time setup: install Apple Devices</h3>
          <p className="muted">{status.help}</p>
          <div className="row-actions">
            <button className="btn primary" onClick={() => openShortcut("appleDevices").catch((e) => notify(errMsg(e)))}>
              Get Apple Devices
            </button>
            <button className="btn ghost" onClick={refresh}>
              Check again
            </button>
          </div>
        </div>
      )}

      {status?.status === "ready" && phones.length === 0 && (
        <div className="card empty">
          <strong>No iPhone found.</strong>
          <p className="muted">Plug your iPhone into this PC with a cable and unlock it. It shows up here on its own.</p>
        </div>
      )}

      {phones.map((p) => (
        <section key={p.udid} className="card phone-row">
          <div className="phone-icon" aria-hidden>
            <span />
          </div>
          <div className="phone-text">
            <strong>{p.name}</strong>
            <span className="sub">
              {[p.model, p.iosVersion ? `iOS ${p.iosVersion}` : null].filter(Boolean).join(" · ")}
            </span>
          </div>
          <span className={`tag ${p.link === "wifi" ? "wifi" : ""}`}>{p.link === "wifi" ? "Wi-Fi" : "USB"}</span>
          {!p.paired ? (
            p.link === "usb" ? (
              <button className="btn primary" onClick={() => pair(p)} disabled={dialog !== null || scanning}>
                Connect
              </button>
            ) : (
              <span className="sub">Plug in with a cable to connect the first time</span>
            )
          ) : (
            <div className="phone-actions">
              <label className="check">
                <input type="checkbox" checked={includeMedia} onChange={(e) => setIncludeMedia(e.target.checked)} disabled={scanning} />
                Count photos & videos <span className="sub">slower</span>
              </label>
              <button className="btn primary" onClick={() => runScan(p)} disabled={scanning}>
                {report?.phone.device.udid === p.udid ? "Scan again" : "Scan iPhone"}
              </button>
              <button className="btn ghost small" onClick={() => setDialog({ kind: "forget", phone: p })} disabled={scanning}>
                Forget
              </button>
            </div>
          )}
        </section>
      ))}

      {scan.kind === "running" && (
        <div className="card loading-card" aria-live="polite">
          <div className="spinner small" aria-hidden />
          <span>
            {scan.step}…{scan.files > 0 && <span className="sub">{scan.files.toLocaleString()} files</span>}
          </span>
          {scan.media && (
            <button className="btn small ghost push-right" onClick={() => phoneCancelScan()}>
              Stop counting
            </button>
          )}
        </div>
      )}
      {scan.kind === "error" && <div className="card notice error">{scan.message}</div>}

      {report && <PhoneResults report={report} busy={busy} onShortcut={onShortcut} onWifi={setWifi} />}

      <CheckinCard data={checkins} onSetup={() => setDialog({ kind: "shortcut" })} />

      {dialog?.kind === "pair" && (
        <Modal title="Tap Trust on your iPhone" busy onClose={() => {}} footer={<span className="sub">Waiting for the iPhone…</span>}>
          <div className="pair-steps">
            <div className="spinner" aria-hidden />
            <ol>
              <li>Unlock {dialog.phone.name}.</li>
              <li>
                Tap <strong>Trust</strong> on "Trust This Computer?"
              </li>
              <li>Enter your iPhone passcode.</li>
            </ol>
          </div>
          <p className="fineprint">No prompt? Unplug the cable, plug it back in and unlock the phone.</p>
        </Modal>
      )}

      {dialog?.kind === "forget" && (
        <Modal
          title={`Forget ${dialog.phone.name}?`}
          busy={busy === "forget"}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)} disabled={busy === "forget"}>
                Cancel
              </button>
              <button className="btn primary" onClick={() => forget(dialog.phone)} disabled={busy === "forget"}>
                {busy === "forget" ? "Forgetting…" : "Forget"}
              </button>
            </>
          }
        >
          <p>This PC deletes its pairing with the iPhone, so it can't read the phone until you tap Trust again.</p>
          <p className="muted">
            To make the iPhone forget every computer too: Settings → General → Transfer or Reset iPhone → Reset → Reset
            Location & Privacy.
          </p>
        </Modal>
      )}

      {dialog?.kind === "shortcut" && <ShortcutSteps onClose={() => setDialog(null)} />}
    </div>
  );
}

function PhoneResults(props: {
  report: PhoneReport;
  busy: string | null;
  onShortcut: (f: Finding) => void;
  onWifi: (on: boolean) => void;
}) {
  const { report } = props;
  const p = report.phone;
  const d = p.device;
  const [allApps, setAllApps] = useState(false);
  const used = p.storage ? p.storage.totalBytes - p.storage.freeBytes : 0;
  const usedPct = p.storage && p.storage.totalBytes ? (used / p.storage.totalBytes) * 100 : 0;
  const apps = p.apps ?? [];
  const shownApps = allApps ? apps : apps.slice(0, 8);
  const biggestApp = Math.max(1, ...apps.map((a) => a.appBytes + a.dataBytes));

  return (
    <>
      <section className="summary card">
        <ScoreRing score={report.score} />
        <div className="summary-text">
          <h1>{report.verdict}</h1>
          <p className="machine">
            {[d.name, d.model, d.iosVersion ? `iOS ${d.iosVersion}` : null, d.link === "wifi" ? "over Wi-Fi" : "over USB"]
              .filter(Boolean)
              .join("  ·  ")}
          </p>
          <div className="counts">
            <span className={`count sev-critical ${report.counts.critical ? "" : "zero"}`}>
              <span className="dot" />
              <strong>{report.counts.critical}</strong> fix now
            </span>
            <span className={`count sev-warning ${report.counts.warning ? "" : "zero"}`}>
              <span className="dot" />
              <strong>{report.counts.warning}</strong> warnings
            </span>
            <span className={`count sev-info ${report.counts.info ? "" : "zero"}`}>
              <span className="dot" />
              <strong>{report.counts.info}</strong> tips
            </span>
            <span className={`count sev-good ${report.counts.good ? "" : "zero"}`}>
              <span className="dot" />
              <strong>{report.counts.good}</strong> look good
            </span>
          </div>
        </div>
      </section>

      <div className="grid">
        <section className="findings">
          {report.findings.map((f, i) => (
            <FindingCard key={`${f.id}-${i}`} finding={f} busy={false} onShortcut={props.onShortcut} onAction={() => {}} />
          ))}
          {p.unavailable.length > 0 && (
            <div className="card collect-errors">
              <strong>Some checks couldn't run</strong>
              <ul>
                {p.unavailable.map((u) => (
                  <li key={u}>{u}</li>
                ))}
              </ul>
            </div>
          )}

          {apps.length > 0 && (
            <section className="card panel">
              <h4>
                Biggest apps <span className="sub">app + its data</span>
              </h4>
              <ul className="size-list">
                {shownApps.map((a) => (
                  <li key={a.id}>
                    <div className="size-top">
                      <span>{a.name}</span>
                      <span className="muted">{gb(a.appBytes + a.dataBytes)}</span>
                    </div>
                    <div className="bar" title={`App ${gb(a.appBytes)}, data ${gb(a.dataBytes)}`}>
                      <div className="fill tone-ok" style={{ width: `${((a.appBytes + a.dataBytes) / biggestApp) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              {apps.length > 8 && (
                <button className="linkish" onClick={() => setAllApps((v) => !v)}>
                  {allApps ? "Show fewer" : `Show all ${apps.length} apps`}
                </button>
              )}
            </section>
          )}

          {p.media && p.media.largestVideos.length > 0 && (
            <section className="card panel">
              <h4>
                Largest videos{" "}
                <span className="sub">
                  {p.media.videos.toLocaleString()} videos, {p.media.photos.toLocaleString()} photos
                  {!p.media.complete && " (counting stopped early)"}
                </span>
              </h4>
              <ul className="rows">
                {p.media.largestVideos.map((v) => (
                  <li key={v.name}>
                    <span>{v.name}</span>
                    <span className="muted">
                      {gb(v.bytes)}
                      {v.modifiedUnix ? ` · ${new Date(v.modifiedUnix * 1000).toLocaleDateString()}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="fineprint">Copy them to this PC with the Photos app, then delete them on the iPhone to free space.</p>
            </section>
          )}

          {p.crashes && (p.crashes.apps.length > 0 || p.crashes.restarts > 0) && (
            <section className="card panel">
              <h4>
                Crashes <span className="sub">last {p.crashes.days} days</span>
              </h4>
              <ul className="rows">
                {p.crashes.apps.map((c) => (
                  <li key={c.name}>
                    <span>{c.name}</span>
                    <span className="muted">
                      {c.count}× · last {c.lastDay}
                    </span>
                  </li>
                ))}
                {p.crashes.restarts > 0 && (
                  <li>
                    <span>The iPhone restarted on its own</span>
                    <span className="muted">{p.crashes.restarts}×</span>
                  </li>
                )}
              </ul>
            </section>
          )}
        </section>

        <aside className="system">
          {p.storage && (
            <section className="card panel">
              <h4>Storage</h4>
              <div className="meter">
                <div className="meter-top">
                  <span>{gb(used)} used</span>
                  <span className="muted">{gb(p.storage.freeBytes)} free of {gb(p.storage.totalBytes)}</span>
                </div>
                <div className="bar">
                  <div className={`fill ${usedPct >= 95 ? "tone-critical" : usedPct >= 85 ? "tone-warning" : "tone-ok"}`} style={{ width: `${usedPct}%` }} />
                </div>
              </div>
            </section>
          )}

          {p.battery && (
            <section className="card panel">
              <h4>Battery</h4>
              <dl className="kv wide">
                {p.battery.levelPercent !== null && (
                  <KV k="Charge">
                    {p.battery.levelPercent}%{p.battery.charging ? <span className="sub">charging</span> : null}
                  </KV>
                )}
                {p.battery.healthPercent !== null && (
                  <KV k="Health">
                    {p.battery.healthPercent}%
                    {p.battery.fullChargeCapacityMah && p.battery.designCapacityMah ? (
                      <span className="sub">
                        {p.battery.fullChargeCapacityMah} of {p.battery.designCapacityMah} mAh
                      </span>
                    ) : null}
                  </KV>
                )}
                {p.battery.cycleCount !== null && <KV k="Cycles">{p.battery.cycleCount}</KV>}
                {p.battery.temperatureC !== null && <KV k="Temp">{p.battery.temperatureC.toFixed(1)} °C</KV>}
              </dl>
            </section>
          )}

          <section className="card panel">
            <h4>Wi-Fi sync</h4>
            <p className="panel-text">
              {p.security.wifiSync
                ? "On: Kakusei can scan this iPhone over your Wi-Fi, no cable needed."
                : "Turn on to scan this iPhone over your home Wi-Fi without the cable."}
            </p>
            {p.security.wifiSync !== null && (
              <button className="btn small" onClick={() => props.onWifi(!p.security.wifiSync)} disabled={props.busy !== null}>
                {props.busy === "wifi" ? "Saving…" : p.security.wifiSync ? "Turn off" : "Turn on"}
              </button>
            )}
          </section>

          <section className="card panel">
            <h4>About this iPhone</h4>
            <dl className="kv wide">
              <KV k="Model">
                {d.model}
                <span className="sub">{d.productType}</span>
              </KV>
              {d.iosVersion && (
                <KV k="iOS">
                  {d.iosVersion}
                  {d.build && <span className="sub">build {d.build}</span>}
                </KV>
              )}
              {d.serial && <KV k="Serial">{d.serial}</KV>}
              {d.wifiAddress && <KV k="Wi-Fi">{d.wifiAddress}</KV>}
              {d.bluetoothAddress && <KV k="Bluetooth">{d.bluetoothAddress}</KV>}
              <KV k="Passcode">{p.security.passcodeSet === null ? "Unknown" : p.security.passcodeSet ? "Set" : "Not set"}</KV>
            </dl>
          </section>
        </aside>
      </div>
    </>
  );
}

function KV({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{children}</dd>
    </>
  );
}

function CheckinCard({ data, onSetup }: { data: CheckIns | null; onSetup: () => void }) {
  const list = data?.checkins ?? [];
  const latest = list[0];
  return (
    <section className="card panel">
      <h4>
        Check-ins from anywhere
        <button className="linkish" onClick={onSetup}>
          {list.length ? "How it works" : "Set it up"}
        </button>
      </h4>
      {!data ? (
        <p className="panel-text muted">Loading…</p>
      ) : list.length === 0 ? (
        <p className="panel-text muted">
          Away from this PC? A free Apple Shortcut on the iPhone can save a tiny check-in (battery, charging, Wi-Fi) to
          iCloud Drive, and Kakusei shows it here. {data.folder ? "" : "Needs iCloud for Windows with iCloud Drive turned on."}
        </p>
      ) : (
        <>
          {latest && (
            <p className="panel-text">
              <strong>{latest.device ?? "iPhone"}</strong>{" "}
              {latest.atUnix ? `checked in ${ago(latest.atUnix)}` : "checked in"}
              {latest.batteryPercent !== null && ` · ${latest.batteryPercent}% battery${latest.charging ? ", charging" : ""}`}
              {latest.wifi ? ` · on "${latest.wifi}"` : latest.wifi === null ? " · not on Wi-Fi" : ""}
            </p>
          )}
          <div className="checkin-bars" role="list" aria-label="Battery at recent check-ins, newest first">
            {list.slice(0, 14).map((c) => (
              <div
                key={c.file}
                role="listitem"
                className="checkin-bar"
                title={`${c.atUnix ? new Date(c.atUnix * 1000).toLocaleString() : c.file}: ${c.batteryPercent ?? "?"}%`}
              >
                <div style={{ height: `${c.batteryPercent ?? 0}%` }} />
                <span>{c.batteryPercent ?? "?"}</span>
              </div>
            ))}
          </div>
          {data.folder && <p className="fineprint">Reading {data.folder}</p>}
        </>
      )}
    </section>
  );
}

const TEMPLATE =
  '{"kakusei":"checkin","device":"[Device Name]","model":"[Device Model]","ios":"[System Version]","battery":"[Battery Level]","charging":"[Is Charging]","wifi":"[Network Name]","date":"[Formatted Date]"}';

function ShortcutSteps({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal
      title="Build the Kakusei check-in Shortcut"
      wide
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <p className="muted">
        Takes about 3 minutes in the Shortcuts app on the iPhone. Nothing to install, and only you can see the files: they
        stay in your own iCloud Drive.
      </p>
      <ol className="steps">
        <li>
          Open <strong>Shortcuts</strong>, tap <strong>+</strong> and name it <em>Kakusei check-in</em>.
        </li>
        <li>
          Add <strong>Get Battery Level</strong>, <strong>Is Charging</strong>, <strong>Get Network Details</strong>{" "}
          (Wi-Fi → Network Name) and <strong>Current Date</strong>.
        </li>
        <li>
          Add <strong>Format Date</strong>: Date Format <em>ISO 8601</em>, include time.
        </li>
        <li>
          Add <strong>Text</strong> and type this, replacing each [ ] with the matching blue variable (Device Name, Device
          Model and System Version come from <em>Device Details</em>):
          <pre className="code">{TEMPLATE}</pre>
          <button
            className="btn small"
            onClick={() =>
              navigator.clipboard.writeText(TEMPLATE).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? "Copied" : "Copy text"}
          </button>
        </li>
        <li>
          Add a second <strong>Format Date</strong> on Current Date with Custom format <em>yyyyMMdd-HHmm</em>, then{" "}
          <strong>Set Name</strong> of the Text to <em>checkin-[that date].json</em>. (A separate date keeps colons out of
          the file name, which Windows can't sync.)
        </li>
        <li>
          Add <strong>Save File</strong>: turn off <em>Ask Where to Save</em>, choose <em>iCloud Drive/Kakusei</em>.
        </li>
        <li>
          Optional: in <strong>Automation</strong>, add <em>Time of Day</em> (for example 9 pm, daily), choose{" "}
          <em>Run Immediately</em> and pick this Shortcut.
        </li>
      </ol>
      <p className="fineprint">
        On this PC, install iCloud for Windows and turn on iCloud Drive. Check-ins appear here a minute or two after the
        phone saves them.
      </p>
    </Modal>
  );
}
