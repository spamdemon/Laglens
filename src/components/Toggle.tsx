/** A labelled on/off switch with a line of help text. */
export function Toggle(props: { checked: boolean; onChange: (c: boolean) => void; label: string; help: string }) {
  return (
    <label className="toggle-row">
      <span>
        <strong>{props.label}</strong>
        <span className="sub">{props.help}</span>
      </span>
      <input type="checkbox" role="switch" className="switch" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
    </label>
  );
}
