import { useEffect, useState } from "react";
import { Modal } from "./Modal";
import { openShortcut, optimizePlan, runOptimize, undoChange } from "../api";
import { bytes, errMsg, untilDay } from "../format";
import type { ChangeRecord, OptimizePlan, OptimizeResult, PlanGroup, PlanItem } from "../types";

const GROUPS: { id: PlanGroup; title: string; note: string }[] = [
  { id: "apps", title: "Close background apps", note: "Frees RAM now. Undo opens them again." },
  { id: "settings", title: "Settings", note: "Each one is put back exactly as it was if you undo it." },
  { id: "startup", title: "Startup apps", note: "Stops them opening with Windows. They stay installed." },
  { id: "cleanup", title: "Clean up", note: "Caches and leftovers apps recreate when they need them." },
];

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "plan"; plan: OptimizePlan }
  | { kind: "running"; plan: OptimizePlan }
  | { kind: "done"; plan: OptimizePlan; result: OptimizeResult; undone: boolean };

const key = (i: PlanItem) => JSON.stringify(i.step);

/**
 * Optimize everything: one checklist of every fix Kakusei can make, safe
 * ones ticked, run in one go. Everything it does lands in Changes.
 */
export function OptimizeDialog(props: {
  /** The latest score, to show before → after once the rescan lands. */
  score: number | null;
  /** Scans finished so far: the score is fresh once this goes up after the run. */
  scans: number;
  /** Another dialog is on top (the refresh-rate prompt). */
  blocked: boolean;
  notify: (m: string) => void;
  onClose: () => void;
  /** The run changed the PC: rescan and reload Changes. */
  onChanged: () => void;
  /** A refresh-rate change needs the "Keep this?" prompt. */
  onDisplayChange: (record: ChangeRecord) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [keep, setKeep] = useState(true);
  const [undoing, setUndoing] = useState(false);
  const [scansAtRun, setScansAtRun] = useState(0);

  useEffect(() => {
    optimizePlan()
      .then((plan) => {
        setPicked(new Set(plan.items.filter((i) => i.selected).map(key)));
        setKeep(plan.keepForUndo);
        setPhase({ kind: "plan", plan });
      })
      .catch((e) => setPhase({ kind: "error", message: errMsg(e) }));
  }, []);

  const busy = phase.kind === "running" || undoing || props.blocked;
  const toggle = (k: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  async function go(plan: OptimizePlan) {
    const chosen = plan.items.filter((i) => picked.has(key(i)));
    setPhase({ kind: "running", plan });
    try {
      const result = await runOptimize({ steps: chosen.map((i) => i.step), keepForUndo: keep });
      setScansAtRun(props.scans);
      setPhase({ kind: "done", plan, result, undone: false });
      const display = result.records.find((r) => r.undo?.type === "displayMode" && !r.undoneAtUnix);
      if (display) props.onDisplayChange(display);
      else props.onChanged();
    } catch (e) {
      setPhase({ kind: "plan", plan });
      props.notify(errMsg(e));
    }
  }

  async function undoAll(result: OptimizeResult, plan: OptimizePlan) {
    setUndoing(true);
    const held = result.cleanup && result.cleanup.heldBytes > 0 ? result.cleanup.changeId : null;
    const ids = [...result.records.map((r) => r.id), ...(held ? [held] : [])];
    const failed: string[] = [];
    for (const id of ids.reverse()) {
      try {
        await undoChange(id);
      } catch (e) {
        failed.push(errMsg(e));
      }
    }
    setUndoing(false);
    setPhase({ kind: "done", plan, result, undone: true });
    props.notify(failed.length ? `Undid what it could. ${failed[0]}` : "Undone: everything is back the way it was.");
    props.onChanged();
  }

  if (phase.kind === "loading" || phase.kind === "error") {
    return (
      <Modal
        title="Optimize everything"
        onClose={props.onClose}
        footer={
          <button className="btn" onClick={props.onClose}>
            Close
          </button>
        }
      >
        {phase.kind === "loading" ? (
          <p className="muted loading-line">
            <span className="spinner small" aria-hidden /> Working out what can be done on this PC…
          </p>
        ) : (
          <p className="error-text">{phase.message}</p>
        )}
      </Modal>
    );
  }

  if (phase.kind === "done") {
    const { result, plan, undone } = phase;
    const freedRam = plan.items
      .filter((i) => i.group === "apps" && picked.has(key(i)))
      .reduce((n, i) => n + (i.bytes ?? 0), 0);
    const made = result.records.length + (result.cleanup && result.cleanup.deletedFiles > 0 ? 1 : 0);
    return (
      <Modal
        title={undone ? "Undone" : "Optimized"}
        wide
        busy={busy}
        onClose={props.onClose}
        footer={
          <>
            {!undone && made > 0 && (
              <button className="btn" onClick={() => undoAll(result, plan)} disabled={busy}>
                {undoing ? "Undoing…" : "Undo all of it"}
              </button>
            )}
            <button className="btn primary" onClick={props.onClose} disabled={busy}>
              Done
            </button>
          </>
        }
      >
        {undone ? (
          <p>
            Everything this run changed has been put back, and closed apps were opened again.
            {result.cleanup && result.cleanup.freedBytes > 0 && result.cleanup.heldBytes === 0 &&
              " The cleanup stays done: its files were deleted straight away."}
          </p>
        ) : (
          <>
            <div className="opt-stats">
              <Stat big={String(made)} label={made === 1 ? "change made" : "changes made"} />
              {freedRam > 0 && <Stat big={bytes(freedRam)} label="of RAM freed" />}
              {result.cleanup && result.cleanup.freedBytes > 0 && (
                <Stat big={bytes(result.cleanup.freedBytes)} label="of space cleaned" />
              )}
              <Stat
                big={props.score === null || props.scans <= scansAtRun ? `${plan.score} → …` : `${plan.score} → ${props.score}`}
                label="score"
              />
            </div>
            {result.cleanup && result.cleanup.heldBytes > 0 && result.cleanup.undoUntilUnix && (
              <p className="muted">
                The cleaned files are kept until {untilDay(result.cleanup.undoUntilUnix)} so you can undo, then deleted
                for good.
              </p>
            )}
            {result.cleanup && result.cleanup.freedBytes > 0 && result.cleanup.heldBytes === 0 && (
              <p className="muted">The cleaned files were deleted straight away, so undo can't bring those back.</p>
            )}
            {result.errors.length > 0 && (
              <div className="opt-errors">
                <strong>Some things couldn't be done</strong>
                <ul>
                  {result.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="muted">Each change is in Changes, where you can undo it on its own.</p>
          </>
        )}
      </Modal>
    );
  }

  const { plan } = phase;
  const chosen = plan.items.filter((i) => picked.has(key(i)));
  const cleanupChosen = chosen.filter((i) => i.group === "cleanup");
  // Things no undo can bring back, whatever "keep" says (the Recycle Bin, other drives).
  const permanent = chosen.filter((i) => !i.undoable);
  const ram = chosen.filter((i) => i.group === "apps").reduce((n, i) => n + (i.bytes ?? 0), 0);
  const space = cleanupChosen.reduce((n, i) => n + (i.bytes ?? 0), 0);

  return (
    <Modal
      title="Optimize everything"
      wide
      busy={busy}
      onClose={props.onClose}
      footer={
        <>
          <span className="muted footer-note">
            {[ram ? `${bytes(ram)} RAM` : null, space ? `${bytes(space)} space` : null].filter(Boolean).join(" · ")}
          </span>
          <button className="btn" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={() => go(plan)} disabled={busy || chosen.length === 0}>
            {phase.kind === "running" ? "Optimizing…" : `Optimize (${chosen.length})`}
          </button>
        </>
      }
    >
      <p className="muted">
        Everything Kakusei can do for this PC, in one go. The ticked ones are safe for most people; untick anything you
        want to keep. Every change shows up in Changes, where you can undo it.
      </p>
      {plan.items.length === 0 && <div className="empty card">Nothing left to optimize. Nice.</div>}
      {GROUPS.map((g) => {
        const items = plan.items.filter((i) => i.group === g.id);
        if (!items.length) return null;
        return (
          <section key={g.id} className="opt-group">
            <h3>
              {g.title} <span className="sub">{g.note}</span>
            </h3>
            <ul className="pick-list">
              {items.map((i) => (
                <li key={key(i)}>
                  <label>
                    <input type="checkbox" checked={picked.has(key(i))} disabled={busy} onChange={() => toggle(key(i))} />
                    <span className="pick-main">
                      <span className="pick-title">
                        {i.title}
                        {i.bytes != null && i.bytes > 0 && <span className="pick-size">{bytes(i.bytes)}</span>}
                        {!i.undoable && <span className="tag off">Can't be undone</span>}
                      </span>
                      <span className="pick-sub">{i.detail}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {cleanupChosen.length > 0 && (
        <label className="check-row">
          <input type="checkbox" checked={keep} onChange={() => setKeep((k) => !k)} disabled={busy} />
          <span>
            <strong>Keep cleaned files for 3 days so I can undo</strong>
            <span className="sub">
              {keep
                ? "They move to a hidden Kakusei folder on the same drive and are deleted for good after 3 days."
                : "Deleted straight away: the space comes back now, but the cleanup can't be undone."}
            </span>
          </span>
        </label>
      )}
      {permanent.length > 0 && (
        <p className="muted">Can't be undone: {permanent.map((i) => i.title).join(", ")}.</p>
      )}
      {plan.manual.length > 0 && (
        <section className="opt-group">
          <h3>
            Do these yourself <span className="sub">Kakusei can't safely change them for you</span>
          </h3>
          <ul className="manual-list">
            {plan.manual.map((m) => (
              <li key={m.title}>
                <strong>{m.title}</strong>
                {m.fix && <span className="sub">{m.fix}</span>}
                {m.shortcut && (
                  <button
                    className="btn small"
                    onClick={() => openShortcut(m.shortcut!.id).catch((e) => props.notify(errMsg(e)))}
                  >
                    {m.shortcut.label} →
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {plan.hardware.length > 0 && (
        <section className="opt-group">
          <h3>
            Hardware limits <span className="sub">Only an upgrade changes these, so they don't cost points</span>
          </h3>
          <ul className="hw-list">
            {plan.hardware.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </section>
      )}
    </Modal>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <div className="opt-stat">
      <strong>{big}</strong>
      <span className="sub">{label}</span>
    </div>
  );
}
