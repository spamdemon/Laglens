import { useState } from "react";
import { Modal } from "./Modal";
import type { StartupAdvice, StartupItem } from "../types";

const ADVICE: Record<StartupAdvice, { label: string; className: string }> = {
  disable: { label: "Safe to turn off", className: "advice-disable" },
  optional: { label: "Your call", className: "advice-optional" },
  keep: { label: "Keep on", className: "advice-keep" },
};

const ORDER: StartupAdvice[] = ["disable", "optional", "keep"];

export function StartupPicker(props: {
  items: StartupItem[];
  busy: boolean;
  onCancel: () => void;
  onApply: (ids: string[]) => void;
}) {
  const enabled = props.items.filter((i) => i.enabled);
  const sorted = [...enabled].sort(
    (a, b) => ORDER.indexOf(a.advice) - ORDER.indexOf(b.advice) || a.name.localeCompare(b.name),
  );
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(enabled.filter((i) => i.canToggle && i.advice === "disable").map((i) => i.id)),
  );

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Modal
      title="Choose apps to stop starting with Windows"
      wide
      busy={props.busy}
      onClose={props.onCancel}
      footer={
        <>
          <span className="muted footer-note">Apps stay installed. You can undo this in Changes.</span>
          <button className="btn" onClick={props.onCancel} disabled={props.busy}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={picked.size === 0 || props.busy}
            onClick={() => props.onApply([...picked])}
          >
            {props.busy ? "Turning off…" : `Turn off ${picked.size} app${picked.size === 1 ? "" : "s"}`}
          </button>
        </>
      }
    >
      <p className="muted">
        This is the same as switching them off in Task Manager. They'll still open when you start them yourself, and
        game launchers still open when you launch one of their games.
      </p>
      <ul className="pick-list">
        {sorted.map((i) => (
          <li key={i.id} className={!i.canToggle ? "disabled" : ""}>
            <label>
              <input
                type="checkbox"
                checked={picked.has(i.id)}
                disabled={!i.canToggle || props.busy}
                onChange={() => toggle(i.id)}
              />
              <span className="pick-main">
                <span className="pick-title">
                  {i.name}
                  <span className={`advice ${ADVICE[i.advice].className}`}>{ADVICE[i.advice].label}</span>
                </span>
                <span className="pick-sub">
                  {i.canToggle ? i.adviceReason : "Installed for all users; needs admin to turn off. Use Task Manager → Startup apps."}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
