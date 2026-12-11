/** One line at the foot of a page that names other companies' products. */
export function TrademarkNote(props: { children: string }) {
  return <p className="trademark-note">{props.children} Kakusei is independent: not made, sponsored or endorsed by them.</p>;
}
