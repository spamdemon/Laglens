import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";

const SECONDS = 15;

/**
 * Shown after a display change, like Windows' own "Keep these display
 * settings?" prompt. If nobody clicks Keep (e.g. the screen went black),
 * the change is reverted automatically.
 */
export function KeepChangesDialog(props: { title: string; onKeep: () => void; onRevert: () => void }) {
  const [left, setLeft] = useState(SECONDS);
  const done = useRef(false);
  const { onRevert } = props;

  useEffect(() => {
    const t = window.setInterval(() => setLeft((s) => s - 1), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (left <= 0 && !done.current) {
      done.current = true;
      onRevert();
    }
  }, [left, onRevert]);

  const finish = (fn: () => void) => () => {
    if (done.current) return;
    done.current = true;
    fn();
  };

  return (
    <Modal
      title="Keep this refresh rate?"
      onClose={finish(props.onRevert)}
      footer={
        <>
          <button className="btn" onClick={finish(props.onRevert)}>
            Switch back
          </button>
          <button className="btn primary" onClick={finish(props.onKeep)} data-autofocus>
            Keep it
          </button>
        </>
      }
    >
      <p>{props.title}.</p>
      <p className="muted">
        If the screen looks wrong or flickers, wait and it switches back automatically in{" "}
        <strong className="countdown">{Math.max(left, 0)}</strong> seconds.
      </p>
      <div className="bar countdown-bar">
        <div className="fill tone-ok" style={{ width: `${(Math.max(left, 0) / SECONDS) * 100}%` }} />
      </div>
    </Modal>
  );
}
