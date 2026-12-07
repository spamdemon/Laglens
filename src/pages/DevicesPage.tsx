import { useCallback, useEffect, useState } from "react";
import {
  devicesChangeKey,
  devicesCheckin,
  devicesDashboard,
  devicesEnroll,
  devicesLeave,
  devicesNewKey,
  devicesOpenMap,
  devicesRemove,
  devicesRepairTask,
  devicesRevealKey,
  devicesStatus,
  devicesUpdate,
  openShortcut,
} from "../api";
import type { Dashboard, DeviceLocation, DeviceReport, DevicesStatus, DeviceView } from "../types";
import { Modal } from "../components/Modal";
import { Toggle } from "../components/Toggle";
import { ago, errMsg, gb } from "../format";

const INTERVALS = [
  { m: 15, label: "Every 15 minutes" },
  { m: 30, label: "Every 30 minutes" },
  { m: 60, label: "Every hour" },
  { m: 180, label: "Every 3 hours" },
];

const LOCATION_HELP =
  "Devices with your key can see where this PC was at its last check-in and open it on a map. Uses Windows location (usually from nearby Wi-Fi), which Windows may ask you to allow; Windows shows a location icon when it's used.";

const PRESENCE = { online: "Online", late: "Late", offline: "Offline" } as const;

export function DevicesPage(props: { notify: (m: string) => void; active: boolean; onAsk: (q: string) => void }) {
  const { notify, active, onAsk } = props;
  const [status, setStatus] = useState<DevicesStatus | null>(null);
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"settings" | "key" | "leave" | "changeKey" | null>(null);
  const [shownKey, setShownKey] = useState<string | null>(null);
  const [removing, setRemoving] = useState<DeviceView | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([devicesStatus(), devicesDashboard()]);
      setStatus(s);
      setDash(d);
    } catch (e) {
      notify(errMsg(e));
    }
  }, [notify]);

  useEffect(() => {
    if (!active) return;
    load();
    const t = window.setInterval(() => devicesDashboard().then(setDash).catch(() => {}), 60_000);
    return () => window.clearInterval(t);
  }, [active, load]);

  async function run(label: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(label);
    try {
      await fn();
      if (done) notify(done);
      await load();
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  if (!status || !dash) return <div className="page" />;
  if (!status.enrolled) return <Setup status={status} dash={dash} notify={notify} onDone={load} />;

  const s = status.settings!;
  const online = dash.devices.filter((d) => d.presence === "online").length;
  const attention = dash.devices.filter((d) => d.alerts.some((a) => a.level !== "info")).length;

  return (
    <div className="page devices-page">
      <div className="page-head">
        <div>
          <h1>Your devices</h1>
          <p className="muted">
            {dash.devices.length} {dash.devices.length === 1 ? "device" : "devices"} · {online} online
            {attention > 0 ? ` · ${attention} need${attention === 1 ? "s" : ""} attention` : ""}
          </p>
        </div>
        <div className="head-actions">
          <button
            className="btn ghost"
            onClick={() =>
              onAsk(
                "Look at my tracked devices and tell me which ones need attention and what I should do about each, most urgent first.",
              )
            }
          >
            Ask Kakusei about them
          </button>
          <button className="btn primary" disabled={busy !== null} onClick={() => run("checkin", devicesCheckin, "Checked in.")}>
            {busy === "checkin" ? "Checking in…" : "Check in now"}
          </button>
        </div>
      </div>

      <section className="card this-device">
        <span className="status-dot" aria-hidden />
        <div className="grow">
          <strong>This PC is on your device list.</strong>{" "}
          <span className="muted">
            It reports {INTERVALS.find((i) => i.m === s.intervalMinutes)?.label.toLowerCase() ?? `every ${s.intervalMinutes} minutes`}
            {s.lastCheckinUnix ? ` · last check-in ${ago(s.lastCheckinUnix)}` : ""} · key {status.keyFingerprint}
            {s.shareLocation ? " · sharing its location" : ""}
          </span>
        </div>
        <button className="btn small ghost" onClick={() => setDialog("settings")}>
          Settings
        </button>
        <button
          className="btn small ghost"
          onClick={async () => {
            try {
              setShownKey(await devicesRevealKey());
              setDialog("key");
            } catch (e) {
              notify(errMsg(e));
            }
          }}
        >
          Add another device
        </button>
      </section>

      {s.lastError && <div className="card notice error">The last check-in failed: {s.lastError}</div>}
      {status.task.supported && (!status.task.registered || status.task.pointsElsewhere) && (
        <div className="card notice warning row-actions">
          <span className="grow">
            {status.task.pointsElsewhere
              ? "The background check-in still points to an older copy of Kakusei, so this PC may stop reporting."
              : "Background check-ins aren't set up, so this PC only reports while Kakusei is open."}
          </span>
          <button className="btn small" disabled={busy !== null} onClick={() => run("task", devicesRepairTask, "Background check-ins fixed.")}>
            Fix it
          </button>
        </div>
      )}

      <div className="device-grid">
        {dash.devices.map((d) => (
          <DeviceCard
            key={d.report.id}
            d={d}
            onAsk={() =>
              onAsk(`How is my device "${d.report.name}" doing? Does anything on it need fixing?`)
            }
            onRemove={() => setRemoving(d)}
            onMap={() => devicesOpenMap(d.report.id).catch((e) => notify(errMsg(e)))}
            onLocationSettings={() => openShortcut("locationSettings").catch((e) => notify(errMsg(e)))}
          />
        ))}
      </div>

      {dash.unreadable > 0 && (
        <p className="fineprint">
          {dash.unreadable} file{dash.unreadable === 1 ? "" : "s"} in {dash.folder} {dash.unreadable === 1 ? "isn't" : "aren't"} from
          your key, so {dash.unreadable === 1 ? "it's" : "they're"} ignored. Usually a device still using an old key.
        </p>
      )}

      <section className="card panel">
        <h4>iPhones</h4>
        {dash.phones.length === 0 ? (
          <p className="panel-text muted">
            iPhones report with the Kakusei Shortcut on the iPhone page (through iCloud Drive), not with the device key.
          </p>
        ) : (
          <ul className="phone-checkins">
            {dash.phones.map((p) => (
              <li key={`${p.device}-${p.file}`}>
                <strong>{p.device ?? "iPhone"}</strong>
                <span className="muted">
                  {[p.model, p.iosVersion ? `iOS ${p.iosVersion}` : null, p.batteryPercent != null ? `${p.batteryPercent}% battery${p.charging ? " (charging)" : ""}` : null, p.wifi ? `Wi-Fi "${p.wifi}"` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <span className="sub">{p.atUnix ? ago(p.atUnix) : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="fineprint">
        Check-ins are encrypted with your device key and saved in {dash.folder}. There's no Kakusei account or server. Devices
        only report: nothing can be done to a device from here.
      </p>

      {dialog === "settings" && (
        <SettingsDialog
          status={status}
          onClose={() => setDialog(null)}
          onSaved={(st) => {
            setStatus(st);
            setDialog(null);
            notify("Saved.");
            load();
          }}
          onChangeKey={() => setDialog("changeKey")}
          onLeave={() => setDialog("leave")}
        />
      )}

      {dialog === "key" && shownKey && (
        <Modal title="Add another device" onClose={() => setDialog(null)} footer={<button className="btn primary" onClick={() => setDialog(null)}>Done</button>}>
          <ol className="steps">
            <li>Install Kakusei on the other PC and open Devices.</li>
            <li>Choose <strong>I already have a key</strong> and enter this key:</li>
          </ol>
          <KeyBox value={shownKey} notify={notify} />
          <ol className="steps" start={3}>
            <li>Pick the same synced folder ({s.folder}). The folder must sync to that PC too.</li>
          </ol>
          <p className="fineprint">Anyone with this key can see your devices and add one. Keep it private, like a password.</p>
        </Modal>
      )}

      {dialog === "changeKey" && (
        <Modal
          title="Change the device key?"
          busy={busy !== null}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button
                className="btn primary danger"
                disabled={busy !== null}
                onClick={() =>
                  run("key", async () => {
                    setShownKey(await devicesChangeKey());
                    setDialog("key");
                  })
                }
              >
                {busy === "key" ? "Changing…" : "Change key"}
              </button>
            </>
          }
        >
          <p>
            Use this if a device you don't trust has your key, or one was lost or stolen. Kakusei makes a new key for this PC.
            Other devices drop off the list until you enter the new key on them.
          </p>
        </Modal>
      )}

      {dialog === "leave" && (
        <Modal
          title="Stop tracking this PC?"
          busy={busy !== null}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button
                className="btn primary danger"
                disabled={busy !== null}
                onClick={() =>
                  run("leave", async () => {
                    await devicesLeave();
                    setDialog(null);
                  }, "This PC is no longer tracked.")
                }
              >
                Stop tracking
              </button>
            </>
          }
        >
          <p>
            This PC leaves your device list, its background check-in is removed, and the key is deleted from this PC. Your other
            devices keep working.
          </p>
        </Modal>
      )}

      {removing && (
        <Modal
          title={`Remove ${removing.report.name}?`}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <button className="btn" onClick={() => setRemoving(null)}>
                Cancel
              </button>
              <button
                className="btn primary danger"
                onClick={() =>
                  run("remove", async () => {
                    setDash(await devicesRemove(removing.report.id));
                    setRemoving(null);
                  }, `${removing.report.name} removed.`)
                }
              >
                Remove
              </button>
            </>
          }
        >
          <p>
            It disappears from the list. If it still has your key it will come back the next time it checks in, flagged in red.
            To shut a device out for good, change your key.
          </p>
        </Modal>
      )}
    </div>
  );
}

function DeviceCard(props: {
  d: DeviceView;
  onAsk: () => void;
  onRemove: () => void;
  onMap: () => void;
  onLocationSettings: () => void;
}) {
  const { d, onAsk, onRemove, onMap } = props;
  const r = d.report;
  const freePct = r.diskTotalBytes ? (r.diskFreeBytes / r.diskTotalBytes) * 100 : null;
  return (
    <article className={`card device-card presence-${d.presence}`}>
      <div className="device-head">
        <DeviceIcon kind={r.kind} />
        <div className="grow">
          <h3>
            {r.name}
            {d.thisDevice && <span className="tag">This PC</span>}
          </h3>
          <span className="presence">
            <span className="dot" aria-hidden />
            {PRESENCE[d.presence]} · {d.seenAgoSecs < 90 ? "just now" : ago(r.atUnix)}
          </span>
        </div>
        {r.healthScore != null && (
          <div className={`health ${r.healthScore >= 80 ? "good" : r.healthScore >= 50 ? "warning" : "critical"}`} title="Health score from its last scan">
            {r.healthScore}
          </div>
        )}
      </div>
      {d.alerts.length > 0 && (
        <ul className="device-alerts">
          {d.alerts.map((a) => (
            <li key={a.text} className={`alert-${a.level}`}>
              {a.text}
            </li>
          ))}
        </ul>
      )}
      <dl className="device-facts">
        {r.batteryPercent != null && (
          <>
            <dt>Battery</dt>
            <dd>
              {r.batteryPercent}%{r.charging ? " · charging" : ""}
            </dd>
          </>
        )}
        <dt>Storage</dt>
        <dd>{freePct == null ? "?" : `${gb(r.diskFreeBytes)} free of ${gb(r.diskTotalBytes)}`}</dd>
        <dt>Memory</dt>
        <dd>
          {r.ramUsedPercent}% of {Math.round(r.ramTotalBytes / 1024 ** 3)} GB in use
        </dd>
        {r.network && (
          <>
            <dt>Network</dt>
            <dd>
              {r.network}
              {r.localIp ? ` · ${r.localIp}` : ""}
              {r.publicIp ? ` · public ${r.publicIp}` : ""}
            </dd>
          </>
        )}
        {r.topProblem && (
          <>
            <dt>Top issue</dt>
            <dd>{r.topProblem}</dd>
          </>
        )}
        <dt>System</dt>
        <dd>
          {r.os} · Kakusei {r.appVersion}
        </dd>
        <dt>Location</dt>
        <dd>
          <LocationText r={r} thisDevice={d.thisDevice} onLocationSettings={props.onLocationSettings} />
        </dd>
        <dt>Shares</dt>
        <dd className="perms">
          <Perm on>Health &amp; storage</Perm>
          <Perm on>Network</Perm>
          <Perm on={r.sharing.location !== "off"}>Location</Perm>
          <Perm on={r.sharing.publicIp}>Public IP</Perm>
        </dd>
      </dl>
      <div className="row-actions">
        <button className="btn small ghost" onClick={onAsk}>
          Ask about it
        </button>
        {r.location && (
          <button className="btn small ghost" onClick={onMap}>
            Open map
          </button>
        )}
        {!d.thisDevice && (
          <button className="btn small ghost push-right" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
    </article>
  );
}

function Perm({ on, children }: { on: boolean; children: string }) {
  return (
    <span className={`perm ${on ? "on" : "off"}`} title={on ? "Shared by this device" : "Not shared by this device"}>
      <span aria-hidden>{on ? "✓" : "✕"}</span> {children}
      {!on && <span className="sr-only"> (not shared)</span>}
    </span>
  );
}

const SOURCE: Record<DeviceLocation["source"], string> = {
  wifi: "from Wi-Fi",
  gps: "from GPS",
  cellular: "from mobile data",
  ipAddress: "rough, from its internet address",
  other: "",
};

function LocationText(props: { r: DeviceReport; thisDevice: boolean; onLocationSettings: () => void }) {
  const { r } = props;
  const l = r.location;
  if (l) {
    const stale = r.atUnix - l.atUnix > 15 * 60;
    return (
      <>
        {l.lat.toFixed(4)}, {l.lon.toFixed(4)}
        <span className="sub">
          {" "}
          within {l.accuracyM < 1000 ? `${Math.round(l.accuracyM)} m` : `${(l.accuracyM / 1000).toFixed(1)} km`}
          {SOURCE[l.source] ? `, ${SOURCE[l.source]}` : ""} · {stale ? "last known " : ""}
          {ago(l.atUnix)}
        </span>
      </>
    );
  }
  switch (r.sharing.location) {
    case "off":
      return <span className="muted">Not shared</span>;
    case "blocked":
      return (
        <>
          <span className="muted">Shared, but Windows location is off{props.thisDevice ? " on this PC" : ""}. </span>
          {props.thisDevice && (
            <button className="linkish" onClick={props.onLocationSettings}>
              Turn it on
            </button>
          )}
        </>
      );
    default:
      return <span className="muted">Shared, but Windows couldn't tell where it is yet</span>;
  }
}

function DeviceIcon({ kind }: { kind: "desktop" | "laptop" }) {
  return (
    <svg className="device-icon" viewBox="0 0 24 24" aria-hidden width="28" height="28">
      {kind === "laptop" ? (
        <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5V15H4zM2 17h20l-1 2H3z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      ) : (
        <path d="M3.5 4h17A1.5 1.5 0 0 1 22 5.5v10a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 15.5v-10A1.5 1.5 0 0 1 3.5 4zM9 21h6M12 17v4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      )}
    </svg>
  );
}

function KeyBox({ value, notify }: { value: string; notify: (m: string) => void }) {
  return (
    <div className="key-box">
      <code>{value}</code>
      <button
        className="btn small"
        onClick={() =>
          navigator.clipboard.writeText(value).then(
            () => notify("Key copied."),
            () => notify("Couldn't access the clipboard."),
          )
        }
      >
        Copy
      </button>
    </div>
  );
}

function Setup({ status, dash, notify, onDone }: { status: DevicesStatus; dash: Dashboard; notify: (m: string) => void; onDone: () => void }) {
  const [mode, setMode] = useState<"choose" | "new" | "join">("choose");
  const [key, setKey] = useState("");
  const [folder, setFolder] = useState(status.folderChoices[0]?.path ?? "");
  const [custom, setCustom] = useState(status.folderChoices.length === 0);
  const [name, setName] = useState(status.computerName);
  const [every, setEvery] = useState(30);
  const [publicIp, setPublicIp] = useState(false);
  const [shareLoc, setShareLoc] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(newKey: boolean) {
    setMode(newKey ? "new" : "join");
    setError(null);
    setKey(newKey ? await devicesNewKey() : "");
  }

  async function enroll() {
    setSaving(true);
    setError(null);
    try {
      await devicesEnroll({ key, folder, nickname: name.trim() || null, sharePublicIp: publicIp, shareLocation: shareLoc, intervalMinutes: every });
      notify("This PC is now on your device list.");
      onDone();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page devices-page">
      <div className="page-head">
        <div>
          <h1>Devices</h1>
          <p className="muted">
            Keep an eye on all your PCs from any of them: which are online, battery, storage, health and network, and where
            they are if they allow it. Each one reports through a folder you already sync between them, like OneDrive,
            encrypted with your own device key.
          </p>
        </div>
      </div>

      {mode === "choose" && (
        <div className="choice-grid">
          <button className="card choice" onClick={() => start(true)}>
            <strong>This is my first device</strong>
            <span className="muted">Make a device key here, then enter it on your other PCs.</span>
          </button>
          <button className="card choice" onClick={() => start(false)}>
            <strong>I already have a key</strong>
            <span className="muted">Add this PC to the device list you set up on another PC.</span>
          </button>
        </div>
      )}

      {mode !== "choose" && (
        <form
          className="card setup-form"
          onSubmit={(e) => {
            e.preventDefault();
            enroll();
          }}
        >
          <label className="field">
            <span className="field-label">{mode === "new" ? "Your device key" : "Enter your device key"}</span>
            {mode === "new" ? (
              <>
                <KeyBox value={key} notify={notify} />
                <span className="sub">
                  Save it somewhere safe, like a password manager. You'll enter it on each device. Anyone with it can see your
                  devices.
                </span>
              </>
            ) : (
              <input
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="KKS-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                spellCheck={false}
                autoComplete="off"
                autoFocus
              />
            )}
          </label>

          <div className="field">
            <span className="field-label">Synced folder</span>
            {status.folderChoices.length > 0 && (
              <div className="radio-list">
                {status.folderChoices.map((c) => (
                  <label key={c.path} className="radio-row">
                    <input type="radio" name="folder" checked={!custom && folder === c.path} onChange={() => (setCustom(false), setFolder(c.path))} />
                    <span>
                      <strong>{c.label}</strong> <span className="sub">{c.path}</span>
                    </span>
                  </label>
                ))}
                <label className="radio-row">
                  <input type="radio" name="folder" checked={custom} onChange={() => (setCustom(true), setFolder(""))} />
                  <span>
                    <strong>Another folder</strong>
                  </span>
                </label>
              </div>
            )}
            {custom && <input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="D:\Dropbox" spellCheck={false} />}
            <span className="sub">
              Use the same synced folder on every device. Kakusei makes a "Kakusei Devices" folder inside it.
              {status.folderChoices.length === 0 && " No OneDrive, iCloud Drive, Dropbox or Google Drive folder was found on this PC."}
            </span>
          </div>

          <label className="field">
            <span className="field-label">Name for this PC</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          </label>

          <label className="field">
            <span className="field-label">Check in</span>
            <select value={every} onChange={(e) => setEvery(Number(e.target.value))}>
              {INTERVALS.map((i) => (
                <option key={i.m} value={i.m}>
                  {i.label}
                </option>
              ))}
            </select>
            <span className="sub">A small background task does it, even when Kakusei is closed. You can see it in Task Scheduler.</span>
          </label>

          <div className="field">
            <span className="field-label">What this PC shares</span>
            <span className="sub">
              Health, storage, battery and network are always shared with devices that have your key. These two are up to
              you, and every device shows what this one allows.
            </span>
            <Toggle checked={shareLoc} onChange={setShareLoc} label="Share this PC's location" help={LOCATION_HELP} />
            <Toggle
              checked={publicIp}
              onChange={setPublicIp}
              label="Share this PC's public internet address"
              help="Also helps find a lost or stolen laptop. Kakusei asks api.ipify.org for it at each check-in."
            />
          </div>

          {error && <p className="form-error">{error}</p>}
          <div className="save-row">
            <button type="button" className="btn ghost" onClick={() => setMode("choose")}>
              Back
            </button>
            <button className="btn primary" disabled={saving || !key.trim() || !folder.trim()}>
              {saving ? "Setting up…" : "Start tracking this PC"}
            </button>
          </div>
          <p className="fineprint">
            This PC will show that it's being tracked on its Devices page, and you can stop any time. Devices only report;
            nothing can be done to them remotely.
          </p>
        </form>
      )}

      {dash.phones.length > 0 && (
        <p className="fineprint">
          {dash.phones.length} iPhone{dash.phones.length === 1 ? "" : "s"} already report{dash.phones.length === 1 ? "s" : ""} through the Kakusei Shortcut.
        </p>
      )}
    </div>
  );
}

function SettingsDialog(props: {
  status: DevicesStatus;
  onClose: () => void;
  onSaved: (s: DevicesStatus) => void;
  onChangeKey: () => void;
  onLeave: () => void;
}) {
  const s = props.status.settings!;
  const [name, setName] = useState(s.nickname ?? props.status.computerName);
  const [every, setEvery] = useState(s.intervalMinutes);
  const [publicIp, setPublicIp] = useState(s.sharePublicIp);
  const [shareLoc, setShareLoc] = useState(s.shareLocation);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      props.onSaved(
        await devicesUpdate({ nickname: name.trim() || null, sharePublicIp: publicIp, shareLocation: shareLoc, intervalMinutes: every }),
      );
    } catch (e) {
      setError(errMsg(e));
      setSaving(false);
    }
  }

  return (
    <Modal
      title="This PC on your device list"
      busy={saving}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      </label>
      <label className="field">
        <span className="field-label">Check in</span>
        <select value={every} onChange={(e) => setEvery(Number(e.target.value))}>
          {INTERVALS.map((i) => (
            <option key={i.m} value={i.m}>
              {i.label}
            </option>
          ))}
        </select>
      </label>
      <Toggle checked={shareLoc} onChange={setShareLoc} label="Share this PC's location" help={LOCATION_HELP} />
      <Toggle checked={publicIp} onChange={setPublicIp} label="Share public internet address" help="Asks api.ipify.org at each check-in." />
      {error && <p className="form-error">{error}</p>}
      <p className="fineprint">Synced folder: {s.folder}</p>
      <div className="danger-zone">
        <button className="btn small danger" onClick={props.onChangeKey}>
          Change key…
        </button>
        <button className="btn small danger" onClick={props.onLeave}>
          Stop tracking this PC…
        </button>
      </div>
    </Modal>
  );
}
