// The book editor: formatting, the punctuation and grammar check, and live
// cursors when co-writing. The text lives in a shared document (Yjs) so the
// same editor works alone or with others on the same network.
import "@fontsource/eb-garamond/latin-400-italic.css";
import "@fontsource/eb-garamond/latin-600-italic.css";
import { generateHTML, getSchema, type Editor as TEditor } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import { TextAlign } from "@tiptap/extension-text-align";
import { Typography } from "@tiptap/extension-typography";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { prosemirrorJSONToYXmlFragment } from "@tiptap/y-tiptap";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import type { DocNode } from "../types";
import { CATEGORIES, countWords, type Category, type CheckOptions } from "../writing/check";
import { applyAll, applyFound, Check, current, recheck, type Found } from "./checkPlugin";

/** The formatting a chapter can hold: the same subset Kakusei's Rust side keeps. */
export function bookExtensions() {
  return [
    StarterKit.configure({
      undoRedo: false,
      code: false,
      codeBlock: false,
      link: false,
      trailingNode: false,
      heading: { levels: [1, 2, 3] },
    }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
  ];
}

let schemaCache: ReturnType<typeof getSchema> | null = null;
const schema = () => (schemaCache ??= getSchema(bookExtensions()));

/** A shared document holding a chapter's text, ready for the editor. */
export function docFrom(content: DocNode): Y.Doc {
  const doc = new Y.Doc();
  try {
    prosemirrorJSONToYXmlFragment(schema(), content, doc.getXmlFragment("default"));
  } catch {
    /* an empty chapter */
  }
  return doc;
}

export function chapterHTML(content: DocNode): string {
  try {
    return generateHTML(content, bookExtensions());
  } catch {
    return "";
  }
}

export interface EditorPrefs {
  font: "garamond" | "georgia" | "clean" | "typewriter" | "literata" | "lexend" | "atkinson" | "mincho";
  size: number;
  spacing: number;
  width: "narrow" | "medium" | "wide";
  typography: boolean;
}

export const DEFAULT_PREFS: EditorPrefs = { font: "garamond", size: 19, spacing: 1.7, width: "medium", typography: true };

export const FONTS: { id: EditorPrefs["font"]; label: string; css: string }[] = [
  { id: "garamond", label: "Book (Garamond)", css: '"EB Garamond", Garamond, Georgia, serif' },
  { id: "georgia", label: "Georgia", css: 'Georgia, "Times New Roman", serif' },
  { id: "clean", label: "Clean (Nunito)", css: 'Nunito, "Segoe UI", sans-serif' },
  { id: "typewriter", label: "Typewriter", css: '"JetBrains Mono", "Cascadia Mono", Consolas, monospace' },
  { id: "literata", label: "Literata (reading serif)", css: 'Literata, Georgia, serif' },
  { id: "lexend", label: "Study (Lexend)", css: 'Lexend, "Segoe UI", sans-serif' },
  { id: "atkinson", label: "Clear (Atkinson Hyperlegible)", css: '"Atkinson Hyperlegible", "Segoe UI", sans-serif' },
  { id: "mincho", label: "Mincho (Shippori)", css: '"Shippori Mincho", "Yu Mincho", Georgia, serif' },
];

const WIDTHS = { narrow: "34em", medium: "40em", wide: "52em" };

/** The words on a fix's button. */
export function fixLabel(fix: string): string {
  if (fix === " ") return "One space";
  const t = fix.trim();
  if (!t) return "Fix spacing";
  return [...t].length <= 2 ? `Use ${t}` : `“${t}”`;
}

export interface Picked {
  found: Found;
  index: number;
  left: number;
  top: number;
}

export function BookEditor(props: {
  doc: Y.Doc;
  awareness: Awareness;
  user: { name: string; color: string };
  editable: boolean;
  placeholder: string;
  prefs: EditorPrefs;
  check: { on: boolean; options: CheckOptions };
  onIgnore: (key: string) => void;
  onChange?: (json: DocNode, words: number) => void;
  onFound?: (found: Found[]) => void;
  onReady?: (e: TEditor | null) => void;
  label: string;
}) {
  const { doc, awareness } = props;
  // The latest props, for the editor's callbacks (made once per editor).
  const latest = useRef(props);
  latest.current = props;
  const [picked, setPicked] = useState<Picked | null>(null);

  const editor = useEditor(
    {
      extensions: [
        ...bookExtensions(),
        ...(props.prefs.typography ? [Typography] : []),
        Placeholder.configure({ placeholder: () => latest.current.placeholder }),
        Collaboration.configure({ document: doc, field: "default" }),
        CollaborationCaret.configure({ provider: { awareness }, user: props.user }),
        Check.configure({
          settings: () => latest.current.check,
          onFound: (f) => latest.current.onFound?.(f),
          onPick: (found, at, index) => setPicked({ found, index, left: at.left, top: at.bottom + 6 }),
        }),
      ],
      editable: props.editable,
      // Made after the first render, not during it: the first sync with the shared text and the first check call
      // the page back (onChange, onFound), and that mustn't happen while React is rendering.
      immediatelyRender: false,
      editorProps: {
        attributes: { class: "book-text", spellcheck: "true", lang: "en", "aria-label": props.label, "aria-multiline": "true", role: "textbox" },
      },
      onUpdate: ({ editor }) => {
        const words = countWords(editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n", "\n"));
        latest.current.onChange?.(editor.getJSON() as DocNode, words);
      },
    },
    [doc, awareness, props.prefs.typography],
  );

  useEffect(() => {
    editor?.setEditable(props.editable);
  }, [editor, props.editable]);
  useEffect(() => {
    props.onReady?.(editor ?? null);
    return () => props.onReady?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);
  // Checking turned on or off, or its settings changed.
  const checkKey = JSON.stringify(props.check);
  useEffect(() => {
    if (editor && !editor.isDestroyed) recheck(editor.view);
  }, [editor, checkKey]);
  // The writer's name or colour changed.
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.commands.updateUser(props.user);
  }, [editor, props.user.name, props.user.color]);

  const style = {
    "--book-font": FONTS.find((f) => f.id === props.prefs.font)?.css,
    "--book-size": `${props.prefs.size}px`,
    "--book-spacing": String(props.prefs.spacing),
    "--book-width": WIDTHS[props.prefs.width],
  } as CSSProperties;

  return (
    <div className="book-editor" style={style}>
      {editor && props.editable && <Toolbar editor={editor} />}
      <div className="book-page">
        <EditorContent editor={editor} />
      </div>
      {picked && editor && (
        <Suggestion
          picked={picked}
          editable={props.editable}
          onFix={(fix) => {
            // Where it is now: others may have typed since it was clicked.
            const now = current(editor.view, picked.index, picked.found.issue.key);
            if (now) applyFound(editor.view, now, fix);
            setPicked(null);
            editor.commands.focus();
          }}
          onIgnore={() => {
            props.onIgnore(picked.found.issue.key);
            setPicked(null);
          }}
          onClose={() => setPicked(null)}
        />
      )}
    </div>
  );
}

function Suggestion(props: { picked: Picked; editable: boolean; onFix: (fix: string) => void; onIgnore: () => void; onClose: () => void }) {
  const { issue } = props.picked.found;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) props.onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    const t = setTimeout(() => window.addEventListener("mousedown", away), 0);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", key);
    };
  }, [props]);
  const left = Math.max(8, Math.min(props.picked.left, window.innerWidth - 320));
  return (
    <div className="chk-pop card" role="dialog" aria-label="Suggestion" ref={ref} style={{ left, top: props.picked.top }}>
      <div className={`chk-pop-cat chk-dot-${issue.category}`}>{CATEGORIES.find((c) => c.id === issue.category)?.label}</div>
      <p>{issue.message}</p>
      <div className="row-actions">
        {props.editable &&
          issue.fixes.map((f) => (
            <button key={f} className="btn primary small" onClick={() => props.onFix(f)}>
              {fixLabel(f)}
            </button>
          ))}
        <button className="btn small" onClick={props.onIgnore}>
          Ignore
        </button>
      </div>
    </div>
  );
}

function Toolbar({ editor }: { editor: TEditor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      quote: e.isActive("blockquote"),
      bullets: e.isActive("bulletList"),
      numbers: e.isActive("orderedList"),
      h: e.isActive("heading", { level: 1 }) ? "1" : e.isActive("heading", { level: 2 }) ? "2" : e.isActive("heading", { level: 3 }) ? "3" : "p",
      align: (["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left",
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const c = () => editor.chain().focus();
  const B = (p: { on?: boolean; label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) => (
    <button
      type="button"
      className={`tb ${p.on ? "on" : ""}`}
      aria-label={p.label}
      title={p.label}
      aria-pressed={p.on === undefined ? undefined : p.on}
      disabled={p.disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={p.onClick}
    >
      {p.children}
    </button>
  );
  return (
    <div className="book-toolbar" role="toolbar" aria-label="Formatting">
      <B label="Undo (Ctrl+Z)" onClick={() => c().undo().run()} disabled={!s.undo}>
        ↶
      </B>
      <B label="Redo (Ctrl+Y)" onClick={() => c().redo().run()} disabled={!s.redo}>
        ↷
      </B>
      <span className="tb-sep" />
      <select
        className="tb-select"
        aria-label="Paragraph style"
        value={s.h}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "p") c().setParagraph().run();
          else c().setHeading({ level: Number(v) as 1 | 2 | 3 }).run();
        }}
      >
        <option value="p">Paragraph</option>
        <option value="1">Heading 1</option>
        <option value="2">Heading 2</option>
        <option value="3">Heading 3</option>
      </select>
      <span className="tb-sep" />
      <B label="Bold (Ctrl+B)" on={s.bold} onClick={() => c().toggleBold().run()}>
        <b>B</b>
      </B>
      <B label="Italic (Ctrl+I)" on={s.italic} onClick={() => c().toggleItalic().run()}>
        <i>I</i>
      </B>
      <B label="Underline (Ctrl+U)" on={s.underline} onClick={() => c().toggleUnderline().run()}>
        <u>U</u>
      </B>
      <B label="Strikethrough" on={s.strike} onClick={() => c().toggleStrike().run()}>
        <s>S</s>
      </B>
      <span className="tb-sep" />
      <B label="Quote" on={s.quote} onClick={() => c().toggleBlockquote().run()}>
        ❝
      </B>
      <B label="Bulleted list" on={s.bullets} onClick={() => c().toggleBulletList().run()}>
        •≡
      </B>
      <B label="Numbered list" on={s.numbers} onClick={() => c().toggleOrderedList().run()}>
        1≡
      </B>
      <span className="tb-sep" />
      <span className="tb-align-buttons">
        {ALIGN.map(([a, icon, label]) => (
          <B key={a} label={label} on={s.align === a} onClick={() => c().setTextAlign(a).run()}>
            {icon}
          </B>
        ))}
      </span>
      {/* In a narrower window the four buttons become one menu, so the toolbar stays on one row. */}
      <select className="tb-select tb-align-select" aria-label="Alignment" title="Alignment" value={s.align} onChange={(e) => c().setTextAlign(e.target.value).run()}>
        {ALIGN.map(([a, icon, , short]) => (
          <option key={a} value={a}>
            {icon} {short}
          </option>
        ))}
      </select>
      <span className="tb-sep" />
      <B label="Scene break" onClick={() => c().setHorizontalRule().run()}>
        ⁂
      </B>
    </div>
  );
}

const ALIGN = [
  ["left", "⇤", "Align left", "Left"],
  ["center", "↔", "Align center", "Center"],
  ["right", "⇥", "Align right", "Right"],
  ["justify", "☰", "Align both sides", "Justify"],
] as const;

/** Fixes every issue of some kinds in the chapter at once (spacing, typography). */
export function fixAllIn(editor: TEditor, categories: Category[]): number {
  return applyAll(editor.view, (f) => categories.includes(f.issue.category));
}
