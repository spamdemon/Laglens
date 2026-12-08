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
  battery: "Battery",
  apps: "Apps",
  security: "Security",
  network: "Network",
  roblox: "Roblox",
};

export function FindingCard(props: {
  finding: Finding;
  busy: boolean;
  onShortcut: (f: Finding) => void;
  onAction: (f: Finding) => void;
  /** "Ask about this" in Ask Kakusei; hidden when not given. */
  onAsk?: (f: Finding) => void;
}) {
  const { finding: f, onShortcut, onAction, onAsk, busy } = props;
  const compact = f.severity === "good";
  return (
    <article className={`finding card sev-${f.severity} ${compact ? "compact" : ""}`}>
      <div className="finding-head">
        <span className={`pill sev-${f.severity}`}>{SEVERITY_LABEL[f.severity]}</span>
        {f.hardware && f.severity !== "good" && (
          <span className="pill hardware" title="A limit of the hardware itself. It never lowers your score.">
            Hardware
          </span>
        )}
        <span className="category">{CATEGORY_LABEL[f.category]}</span>
      </div>
      <h3>{f.title}</h3>
      {f.detail && <p className="detail">{f.detail}</p>}
      {onAsk && !compact && (
        <button className="ask-link" onClick={() => onAsk(f)}>
          Ask about this
        </button>
      )}
      {(f.fix || f.shortcut || f.action) && (
        <div className="fix">
          {f.fix && (
            <p>
              <span className="fix-label">How to fix</span>
              {f.fix}
            </p>
          )}
          <div className="fix-buttons">
            {f.shortcut && (
              <button className={`btn small ${f.action ? "ghost" : ""}`} onClick={() => onShortcut(f)}>
                {f.shortcut.label} →
              </button>
            )}
            {f.action && (
              <button className="btn small primary" onClick={() => onAction(f)} disabled={busy}>
                {f.action.label}
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
