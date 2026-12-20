// The punctuation and grammar check inside the editor: underlines what it
// finds a moment after the writer stops typing, and opens a suggestion when
// an underline is clicked. Runs on this PC only.
import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { check, type CheckOptions, type Issue, type Kind } from "../writing/check";

/** An issue and where it is in the chapter. */
export interface Found {
  issue: Issue;
  from: number;
  to: number;
  /** The text found and the letter before it, to tell it's still there after edits. */
  text: string;
  prev: string;
}

export interface CheckSettings {
  on: boolean;
  options: CheckOptions;
}

interface State {
  decos: DecorationSet;
  found: Found[];
}

export const checkKey = new PluginKey<State>("kakusei-check");

const cache = new Map<string, Issue[]>();

function cached(text: string, kind: Kind, opts: CheckOptions): Issue[] {
  const key = `${kind}\u0000${JSON.stringify(opts.categories ?? {})}\u0000${text}`;
  let hit = cache.get(key);
  if (!hit) {
    if (cache.size > 4000) cache.clear();
    hit = check(text, { categories: opts.categories, kind });
    cache.set(key, hit);
  }
  if (!opts.ignore) return hit;
  const ignore = new Set(opts.ignore);
  return hit.filter((i) => !ignore.has(i.key) && !ignore.has(i.rule));
}

/** Every issue in the chapter, in order. */
export function scan(doc: PMNode, opts: CheckOptions): Found[] {
  const out: Found[] = [];
  doc.descendants((node, pos, parent) => {
    if (!node.isTextblock) return true;
    let text = "";
    node.forEach((child) => {
      text += child.isText ? (child.text ?? "") : child.type.name === "hardBreak" ? "\n" : "\ufffc";
    });
    const p = parent?.type.name;
    const kind: Kind = node.type.name === "heading" ? "heading" : p === "listItem" ? "list" : p === "blockquote" ? "quote" : "paragraph";
    for (const issue of cached(text, kind, opts)) {
      out.push({ issue, from: pos + 1 + issue.start, to: pos + 1 + issue.end, text: text.slice(issue.start, issue.end), prev: text.slice(Math.max(0, issue.start - 1), issue.start) });
    }
    return false;
  });
  return out;
}

function decorations(doc: PMNode, found: Found[]): DecorationSet {
  return DecorationSet.create(
    doc,
    found.map((f, i) => {
      // A missing mark at the very end underlines the last letter.
      const from = f.from === f.to ? Math.max(1, f.from - 1) : f.from;
      return Decoration.inline(from, Math.max(f.to, from + 1), { class: `chk chk-${f.issue.category}`, "data-chk": String(i) });
    }),
  );
}

const runners = new WeakMap<EditorView, () => void>();

/** Checks again now (after the settings change). */
export function recheck(view: EditorView) {
  runners.get(view)?.();
}

export function foundIn(view: EditorView): Found[] {
  return checkKey.getState(view.state)?.found ?? [];
}

/**
 * An issue where it is now. Edits since the last check move the issues
 * along (same order), so the index still finds it; null once re-checked.
 */
export function current(view: EditorView, index: number, key: string): Found | null {
  const f = foundIn(view)[index];
  return f && f.issue.key === key && stillThere(view.state.doc, f) ? f : null;
}

/** Someone may have typed right where an issue was (co-writing): then it waits for the next check. */
function stillThere(doc: PMNode, f: Found): boolean {
  const size = doc.content.size;
  if (f.from < 1 || f.to > size || f.from > f.to) return false;
  const text = (a: number, b: number) => doc.textBetween(a, b, "\n", "\ufffc");
  if (text(f.from, f.to) !== f.text) return false;
  return !f.prev || (f.from - 1 >= 1 && text(f.from - 1, f.from) === f.prev);
}

/** Puts a fix in, keeping the text's look. */
export function applyFound(view: EditorView, f: Found, fix: string) {
  if (!stillThere(view.state.doc, f)) return;
  view.dispatch(view.state.tr.insertText(fix, f.from, f.to));
}

/** Applies the first fix of each issue matching `which`, last first. */
export function applyAll(view: EditorView, which: (f: Found) => boolean): number {
  const list = scan(view.state.doc, settingsOf.get(view)?.().options ?? {}).filter((f) => f.issue.fixes.length && which(f));
  if (!list.length) return 0;
  let tr = view.state.tr;
  for (const f of [...list].sort((a, b) => b.from - a.from)) tr = tr.insertText(f.issue.fixes[0], f.from, f.to);
  view.dispatch(tr);
  return list.length;
}

const settingsOf = new WeakMap<EditorView, () => CheckSettings>();

export const Check = Extension.create<{
  settings: () => CheckSettings;
  onFound: (found: Found[]) => void;
  onPick: (f: Found, at: { left: number; top: number; bottom: number }, index: number) => void;
}>({
  name: "kakuseiCheck",

  addOptions() {
    return { settings: () => ({ on: false, options: {} }), onFound: () => {}, onPick: () => {} };
  },

  addProseMirrorPlugins() {
    const ext = this.options;
    return [
      new Plugin<State>({
        key: checkKey,
        state: {
          init: () => ({ decos: DecorationSet.empty, found: [] }),
          apply(tr, value) {
            const meta = tr.getMeta(checkKey) as State | undefined;
            if (meta) return meta;
            if (!tr.docChanged) return value;
            return {
              decos: value.decos.map(tr.mapping, tr.doc),
              found: value.found.map((f) => ({ ...f, from: tr.mapping.map(f.from), to: tr.mapping.map(f.to) })),
            };
          },
        },
        props: {
          decorations: (state) => checkKey.getState(state)?.decos,
          handleClick(view, pos, event) {
            const el = (event.target as HTMLElement | null)?.closest?.("[data-chk]");
            if (!el) return false;
            const found = checkKey.getState(view.state)?.found ?? [];
            let i = Number(el.getAttribute("data-chk"));
            if (!found[i]) i = found.findIndex((x) => pos >= x.from && pos <= Math.max(x.to, x.from + 1));
            const f = found[i];
            if (!f) return false;
            const r = el.getBoundingClientRect();
            ext.onPick(f, { left: r.left, top: r.top, bottom: r.bottom }, i);
            return false;
          },
        },
        view(view) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          // When the first edit since the last check came: re-checks at least
          // every 2.5 s even while someone keeps typing (co-writing).
          let since = 0;
          settingsOf.set(view, ext.settings);
          const run = () => {
            clearTimeout(timer);
            since = 0;
            if (view.isDestroyed) return;
            const s = ext.settings();
            const found = s.on ? scan(view.state.doc, s.options) : [];
            view.dispatch(view.state.tr.setMeta(checkKey, { decos: decorations(view.state.doc, found), found }).setMeta("addToHistory", false));
            ext.onFound(found);
          };
          runners.set(view, run);
          timer = setTimeout(run, 50);
          return {
            update(v, prev) {
              if (!v.state.doc.eq(prev.doc)) {
                const now = Date.now();
                since ||= now;
                clearTimeout(timer);
                timer = setTimeout(run, Math.max(0, Math.min(600, since + 2500 - now)));
              }
            },
            destroy() {
              clearTimeout(timer);
              runners.delete(view);
            },
          };
        },
      }),
    ];
  },
});
