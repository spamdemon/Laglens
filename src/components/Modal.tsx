import { useEffect, useRef, type ReactNode } from "react";

/** Accessible dialog: Esc closes (unless busy), focus moves inside. */
export function Modal(props: {
  title: string;
  children: ReactNode;
  footer: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  /** An extra class for the dialog, for a look of its own. */
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Latest props via refs, so the mount effect below runs exactly once.
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("[data-autofocus], .modal-footer .btn.primary")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !latest.current.busy) latest.current.onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !props.busy && props.onClose()}>
      <div className={`modal card ${props.wide ? "wide" : ""} ${props.className ?? ""}`} role="dialog" aria-modal="true" aria-label={props.title} ref={ref}>
        <h2 className="modal-title">{props.title}</h2>
        <div className="modal-body">{props.children}</div>
        <div className="modal-footer">{props.footer}</div>
      </div>
    </div>
  );
}
