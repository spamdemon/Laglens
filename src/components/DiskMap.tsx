import { useEffect, useState } from "react";
import { analysisRoots, analyzeDisk, cancelAnalyze, revealPath } from "../api";
import { bytes } from "../format";
import type { AnalysisRoot, DiskNode, DiskProgress, DiskReport } from "../types";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** "What's using space": read-only folder sizes with drill-down. */
export function DiskMap({ notify }: { notify: (m: string) => void }) {
  const [roots, setRoots] = useState<AnalysisRoot[]>([]);
  const [root, setRoot] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<DiskProgress | null>(null);
  const [report, setReport] = useState<DiskReport | null>(null);
  const [stack, setStack] = useState<DiskNode[]>([]);

  useEffect(() => {
    analysisRoots()
      .then((r) => {
        setRoots(r);
        // Default to the Windows drive if present, else the first option.
        setRoot((r.find((x) => /^[Cc]:\\?$/.test(x.path)) ?? r[0])?.path ?? "");
      })
      .catch((e) => notify(errMsg(e)));
  }, [notify]);

  async function analyze() {
    setRunning(true);
    setReport(null);
    setProgress(null);
    try {
      const r = await analyzeDisk(root, setProgress);
      setReport(r);
      setStack([r.root]);
    } catch (e) {
      notify(errMsg(e));
    } finally {
      setRunning(false);
    }
  }

  const reveal = (path: string) => revealPath(path).catch((e) => notify(errMsg(e)));
  const current = stack[stack.length - 1];

  return (
    <section className="card disk-map">
      <div className="disk-head">
        <div>
          <h2>What's using space</h2>
          <p className="muted">
            Finds the biggest folders and files. Read-only: use "Show" to open them in Explorer and decide yourself.
          </p>
        </div>
        <div className="disk-controls">
          <select value={root} onChange={(e) => setRoot(e.target.value)} disabled={running} aria-label="Where to look">
            {roots.map((r) => (
              <option key={r.path} value={r.path}>
                {r.label}
              </option>
            ))}
          </select>
          {running ? (
            <button className="btn" onClick={() => cancelAnalyze()}>
              Stop
            </button>
          ) : (
            <button className="btn primary" onClick={analyze} disabled={!root}>
              Analyze
            </button>
          )}
        </div>
      </div>

      {running && (
        <div className="disk-progress">
          <div className="spinner small" aria-hidden />
          <div>
            <strong>
              {progress ? `${progress.files.toLocaleString()} files · ${bytes(progress.bytes)}` : "Starting…"}
            </strong>
            <div className="sub ellipsis">{progress?.current}</div>
          </div>
        </div>
      )}

      {report && current && (
        <>
          <nav className="crumbs" aria-label="Folder path">
            {stack.map((n, i) => (
              <span key={n.path}>
                {i > 0 && <span className="crumb-sep">›</span>}
                <button className="linkish" disabled={i === stack.length - 1} onClick={() => setStack(stack.slice(0, i + 1))}>
                  {n.name}
                </button>
              </span>
            ))}
            <span className="sub">
              {bytes(current.bytes)}
              {report.cancelled && " · stopped early, sizes are partial"}
            </span>
          </nav>

          <ul className="disk-rows">
            {current.children.map((c) => (
              <DiskRow
                key={c.path}
                name={c.name}
                size={c.bytes}
                total={current.bytes}
                onOpen={c.children.length > 0 || c.otherBytes > 0 ? () => setStack([...stack, c]) : undefined}
                onReveal={() => reveal(c.path)}
              />
            ))}
            {current.ownFilesBytes > 0 && (
              <DiskRow name="Files in this folder" size={current.ownFilesBytes} total={current.bytes} muted onReveal={() => reveal(current.path)} />
            )}
            {current.otherBytes > 0 && (
              <DiskRow name="Smaller folders" size={current.otherBytes} total={current.bytes} muted />
            )}
          </ul>

          {stack.length === 1 && report.largestFiles.length > 0 && (
            <>
              <h3 className="sub-head">Largest files</h3>
              <ul className="disk-rows files">
                {report.largestFiles.slice(0, 12).map((f) => (
                  <li key={f.path}>
                    <span className="disk-name" title={f.path}>
                      {f.name}
                      <span className="sub ellipsis">{f.path}</span>
                    </span>
                    <span className="disk-size">{bytes(f.bytes)}</span>
                    <button className="btn small ghost" onClick={() => reveal(f.path)}>
                      Show
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="fineprint">
            Scanned {report.scannedFiles.toLocaleString()} files in {(report.durationMs / 1000).toFixed(1)} s
            {report.skippedFolders > 0 && ` · ${report.skippedFolders} protected system folders skipped`}. Online-only
            OneDrive files don't count, since they don't use disk space.
          </p>
        </>
      )}
    </section>
  );
}

function DiskRow(props: {
  name: string;
  size: number;
  total: number;
  muted?: boolean;
  onOpen?: () => void;
  onReveal?: () => void;
}) {
  const pct = props.total ? (props.size / props.total) * 100 : 0;
  return (
    <li className={props.muted ? "muted-row" : ""}>
      {props.onOpen ? (
        <button className="disk-name linkish" onClick={props.onOpen}>
          {props.name} <span className="chev">›</span>
        </button>
      ) : (
        <span className="disk-name">{props.name}</span>
      )}
      <span className="disk-bar">
        <span className="bar">
          <span className="fill tone-ok" style={{ width: `${Math.max(pct, 0.5)}%` }} />
        </span>
      </span>
      <span className="disk-size">
        {bytes(props.size)} <span className="sub">{pct >= 1 ? `${Math.round(pct)}%` : "<1%"}</span>
      </span>
      {props.onReveal ? (
        <button className="btn small ghost" onClick={props.onReveal}>
          Show
        </button>
      ) : (
        <span />
      )}
    </li>
  );
}
