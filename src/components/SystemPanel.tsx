import type { ReactNode } from "react";
import type { SystemSnapshot } from "../types";
import { bytes, duration, pct } from "../format";

export function SystemPanel({ snapshot: s }: { snapshot: SystemSnapshot }) {
  const memPct = s.memory.totalBytes ? (s.memory.usedBytes / s.memory.totalBytes) * 100 : 0;
  const startup = s.startupItems ?? [];
  const enabledStartup = startup.filter((i) => i.enabled).length;

  return (
    <aside className="system">
      <section className="card panel">
        <h4>This PC</h4>
        <dl className="kv">
          <dt>CPU</dt>
          <dd>
            {s.cpu.brand}
            <span className="sub">
              {s.cpu.physicalCores ? `${s.cpu.physicalCores} cores / ` : ""}
              {s.cpu.logicalCores} threads
            </span>
          </dd>
          {s.gpus.map((g) => (
            <FragmentKV key={g.name} k="GPU">
              {g.name}
              <span className="sub">
                {[g.vramBytes ? bytes(g.vramBytes) : null, g.driverDate ? `driver ${g.driverDate}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </FragmentKV>
          ))}
          <dt>{s.os.isWindows ? "Windows" : "OS"}</dt>
          <dd>{s.os.name}</dd>
          <dt>Uptime</dt>
          <dd>{duration(s.uptimeSecs)}</dd>
          {s.power && (
            <>
              <dt>Power</dt>
              <dd>
                {s.power.planName ?? "Unknown"}
                {s.power.onBattery ? <span className="sub">on battery</span> : null}
              </dd>
            </>
          )}
        </dl>
      </section>

      <section className="card panel">
        <h4>Usage right now</h4>
        <Meter label="CPU" value={s.cpu.usagePercent} text={pct(s.cpu.usagePercent)} />
        <Meter
          label="RAM"
          value={memPct}
          text={`${bytes(s.memory.usedBytes)} / ${bytes(s.memory.totalBytes)}`}
        />
        <RamBreakdown snapshot={s} />
        {s.disks.map((d) => {
          const used = d.totalBytes - d.availableBytes;
          return (
            <Meter
              key={d.mountPoint}
              label={`${d.mountPoint.replace(/\\$/, "")} ${d.kind === "unknown" ? "" : d.kind.toUpperCase()}`}
              value={(used / d.totalBytes) * 100}
              text={`${bytes(d.availableBytes)} free`}
            />
          );
        })}
      </section>

      {s.displays.length > 0 && (
        <section className="card panel">
          <h4>Displays</h4>
          <ul className="rows">
            {s.displays.map((d) => (
              <li key={d.device}>
                <span>
                  {d.width}×{d.height}
                  {d.isPrimary && <span className="sub">primary</span>}
                </span>
                <span className={d.maxHzAtResolution >= d.currentHz + 5 ? "bad" : "ok"}>
                  {d.currentHz} Hz <span className="sub">of {d.maxHzAtResolution}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card panel">
        <h4>Heaviest apps</h4>
        <table className="proc">
          <thead>
            <tr>
              <th>App</th>
              <th>CPU</th>
              <th>RAM</th>
            </tr>
          </thead>
          <tbody>
            {s.processes.slice(0, 8).map((p) => (
              <tr key={p.name}>
                <td title={p.name}>
                  {p.name}
                  {p.instances > 1 && <span className="sub">×{p.instances}</span>}
                </td>
                <td>{pct(p.cpuPercent)}</td>
                <td>{bytes(p.memoryBytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {s.startupItems && (
        <section className="card panel">
          <h4>
            Startup apps <span className="sub">{enabledStartup} on</span>
          </h4>
          <ul className="rows startup">
            {startup.map((i) => (
              <li key={`${i.source}-${i.name}`} title={i.command}>
                <span>{i.name}</span>
                <span className={i.enabled ? "tag on" : "tag off"}>{i.enabled ? "On" : "Off"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}

/** What the used RAM is: apps you can close vs Windows itself. */
function RamBreakdown({ snapshot: s }: { snapshot: SystemSnapshot }) {
  const m = s.memory;
  const apps = m.appsBytes ?? null;
  const windows = apps === null ? null : Math.max(0, m.usedBytes - apps);
  const lost = m.installedBytes ? m.installedBytes - m.totalBytes : 0;
  const showLost = m.installedBytes != null && lost >= 1024 ** 3 && lost >= m.installedBytes * 0.15;
  if (apps === null && !showLost) return null;
  return (
    <div className="ram-split">
      {apps !== null && windows !== null && (
        <p className="sub ram-legend" title="Windows itself always uses 2 to 3 GB or more; only your apps can be closed.">
          Windows {bytes(windows)} · your apps {bytes(apps)}
        </p>
      )}
      {showLost && (
        <p className="sub ram-lost">
          {bytes(m.installedBytes!)} installed, {bytes(m.totalBytes)} usable
        </p>
      )}
    </div>
  );
}

function FragmentKV({ k, children }: { k: string; children: ReactNode }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Meter({ label, value, text }: { label: string; value: number; text: string }) {
  const v = Math.max(0, Math.min(100, value));
  const tone = v >= 90 ? "critical" : v >= 80 ? "warning" : "ok";
  return (
    <div className="meter">
      <div className="meter-top">
        <span>{label}</span>
        <span className="sub">{text}</span>
      </div>
      <div className="bar">
        <div className={`fill tone-${tone}`} style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}
