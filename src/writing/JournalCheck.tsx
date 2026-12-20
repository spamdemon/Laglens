// The punctuation and grammar check under the Journal's writing box. Runs on
// this PC only. What you ignore is remembered only until Kakusei closes, so
// no words from the Journal are kept outside its encrypted vault.
import { useEffect, useMemo, useState, type RefObject } from "react";
import { applyFix, CATEGORIES, checkText, fixAll, JOURNAL_DEFAULTS, type Category, type Issue } from "./check";

const PREFS = "kakusei.journal.check";
// Ignored this session (they hold words from entries, so they aren't saved).
const ignored = new Set<string>();

interface Prefs {
  open: boolean;
  categories: Record<Category, boolean>;
}

function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS) ?? "{}");
    return { open: v.open !== false, categories: { ...JOURNAL_DEFAULTS, ...(v.categories ?? {}) } };
  } catch {
    return { open: true, categories: { ...JOURNAL_DEFAULTS } };
  }
}

function fixLabel(fix: string): string {
  if (fix === " ") return "One space";
  const t = fix.trim();
  if (!t) return "Fix spacing";
  return [...t].length <= 2 ? `Use ${t}` : `“${t}”`;
}

export function JournalCheck(props: { text: string; onChange: (text: string) => void; target: RefObject<HTMLTextAreaElement | null> }) {
  const [prefs, setPrefsState] = useState(loadPrefs);
  const [settings, setSettings] = useState(false);
  const [checked, setChecked] = useState(props.text);
  const [ignoreTick, bump] = useState(0);

  // Check a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => setChecked(props.text), 400);
    return () => clearTimeout(t);
  }, [props.text]);

  const issues = useMemo(
    () => (checked.length > 200_000 ? [] : checkText(checked, { categories: prefs.categories, kind: "paragraph" }).filter((i) => !ignored.has(i.key))),
    // `ignoreTick` changes when something is ignored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checked, prefs.categories, ignoreTick],
  );
  // Only offer fixes while the text is what was checked.
  const current = checked === props.text;
  const fixable = issues.filter((i) => i.fixes.length);

  function setPrefs(p: Prefs) {
    setPrefsState(p);
    try {
      localStorage.setItem(PREFS, JSON.stringify(p));
    } catch {
      /* kept for this visit */
    }
  }

  function change(text: string) {
    props.onChange(text);
    setChecked(text);
  }

  function show(i: Issue) {
    const el = props.target.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(i.start, Math.max(i.end, i.start));
  }

  const context = (i: Issue) => {
    const t = checked;
    const line = (a: number, b: number) => t.slice(a, b).replace(/\n/g, " ");
    return [line(Math.max(0, i.start - 26), i.start), line(i.start, i.end), line(i.end, i.end + 26)];
  };

  return (
    <div className="journal-check" aria-label="Punctuation and grammar">
      <div className="journal-check-head">
        <button className="btn small ghost" onClick={() => setPrefs({ ...prefs, open: !prefs.open })} aria-expanded={prefs.open}>
          {issues.length ? `${issues.length} suggestion${issues.length === 1 ? "" : "s"}` : "No suggestions"} {prefs.open ? "▴" : "▾"}
        </button>
        <span className="sub">Punctuation and grammar, checked on this PC</span>
        <span className="grow" />
        {prefs.open && fixable.length > 1 && (
          <button className="btn small" disabled={!current} onClick={() => change(fixAll(props.text, fixable))}>
            Fix all ({fixable.length})
          </button>
        )}
        {prefs.open && (
          <button className="btn small ghost" onClick={() => setSettings(!settings)} aria-expanded={settings}>
            What to check
          </button>
        )}
      </div>
      {prefs.open && settings && (
        <div className="journal-check-settings">
          {CATEGORIES.map((c) => (
            <label key={c.id} className="toggle-row">
              <span>
                <strong>{c.label}</strong>
                <span className="sub">{c.hint}</span>
              </span>
              <input
                type="checkbox"
                className="switch"
                checked={prefs.categories[c.id]}
                onChange={(e) => setPrefs({ ...prefs, categories: { ...prefs.categories, [c.id]: e.target.checked } })}
              />
            </label>
          ))}
          {ignored.size > 0 && (
            <button
              className="btn small"
              onClick={() => {
                ignored.clear();
                bump((x) => x + 1);
              }}
            >
              Stop ignoring {ignored.size} thing{ignored.size === 1 ? "" : "s"}
            </button>
          )}
        </div>
      )}
      {prefs.open && issues.length > 0 && (
        <ul className="journal-check-list">
          {issues.slice(0, 50).map((i) => {
            const [before, mid, after] = context(i);
            return (
              <li key={`${i.key}-${i.start}`} className={`chk-dot-${i.category}`}>
                <button className="chk-context" onClick={() => show(i)} title="Show it in the entry">
                  …{before}
                  <mark>{mid || "‸"}</mark>
                  {after}…
                </button>
                <span className="chk-msg">{i.message}</span>
                <span className="row-actions">
                  {i.fixes.slice(0, 2).map((f) => (
                    <button key={f} className="btn small primary" disabled={!current} onClick={() => change(applyFix(props.text, i, f))}>
                      {fixLabel(f)}
                    </button>
                  ))}
                  <button
                    className="btn small ghost"
                    onClick={() => {
                      ignored.add(i.key);
                      bump((x) => x + 1);
                    }}
                  >
                    Ignore
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
