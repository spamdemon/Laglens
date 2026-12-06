import type { Finding, Severity } from "../types";

const SEVERITY_LABEL: Record<Severity, string> = {
  critical: "Fix now",
  warning: "Warning",
  info: "Tip",
  good: "OK",
};

const CATEGORY_LABEL: Record<Finding["category"], string> = {
  display: "Display",
  cpu: "CPU",
  memory: "Memory",
  graphics: "Graphics",
  power: "Power",
  storage: "Storage",
  gaming: "Gaming",
  startup: "Startup",
  windows: "Windows",
};

export function FindingCard({ finding: f, onShortcut }: { finding: Finding; onShortcut: (f: Finding) => void }) {
  const compact = f.severity === "good";
  return (
    <article className={`finding card sev-${f.severity} ${compact ? "compact" : ""}`}>
      <div className="finding-head">
        <span className={`pill sev-${f.severity}`}>{SEVERITY_LABEL[f.severity]}</span>
        <span className="category">{CATEGORY_LABEL[f.category]}</span>
      </div>
      <h3>{f.title}</h3>
      {f.detail && <p className="detail">{f.detail}</p>}
      {(f.fix || f.shortcut) && (
        <div className="fix">
          {f.fix && (
            <p>
              <span className="fix-label">How to fix</span>
              {f.fix}
            </p>
          )}
          {f.shortcut && (
            <button className="btn small" onClick={() => onShortcut(f)}>
              {f.shortcut.label} →
            </button>
          )}
        </div>
      )}
    </article>
  );
}
