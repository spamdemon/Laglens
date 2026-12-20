// One open book: chapters, notes and goal on the left, the chapter in the
// middle, the punctuation and grammar suggestions on the right.
import type { Editor as TEditor } from "@tiptap/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Awareness } from "y-protocols/awareness";
import type * as Y from "yjs";
import {
  booksAddChapter,
  booksChapter,
  booksDelete,
  booksDeleteChapter,
  booksDeleteNote,
  booksExport,
  booksImport,
  booksMoveChapter,
  booksOpen,
  booksRestoreChapter,
  booksRestoreVersion,
  booksSaveChapter,
  booksSaveNote,
  booksSaveVersion,
  booksUpdate,
  booksUpdateChapter,
  booksVersion,
  booksVersions,
  shareHost,
  shareRemove,
  shareSetRole,
  shareStop,
} from "../api";
import { Modal } from "../components/Modal";
import { ago, errMsg } from "../format";
import type { BookFormat, BookNote, BookView, ChapterInfo, ChapterStatus, DocNode, NoteKind, ShareRole, ShareStatus, VersionInfo } from "../types";
import { CATEGORIES, type Category } from "../writing/check";
import { canon } from "./canon";
import { applyFound, current, type Found } from "./checkPlugin";
import { Hub } from "./cowrite";
import { BookEditor, chapterHTML, docFrom, FONTS, fixAllIn, fixLabel, type EditorPrefs } from "./Editor";
import { setWriterName, useCheckPrefs, useEditorPrefs, useShareEvents, writerName, type CheckPrefs } from "./prefs";
import { printBook } from "./print";
import { RequestBar, ShareDialog } from "./ShareDialogs";
import { colourFor } from "./sync";

const STATUS_LABEL: Record<ChapterStatus, string> = { draft: "Draft", revised: "Revised", done: "Done" };
const KIND_LABEL: Record<NoteKind, string> = { character: "Characters", place: "Places", research: "Research", other: "Other notes" };
const FORMATS: { id: BookFormat; label: string; hint: string }[] = [
  { id: "docx", label: "Word document (.docx)", hint: "Manuscript format: double spaced, a title page, each chapter on a new page" },
  { id: "epub", label: "E-book (.epub)", hint: "For e-readers and book stores" },
  { id: "html", label: "Web page (.html)", hint: "Opens in any browser" },
  { id: "md", label: "Markdown (.md)", hint: "Plain text with formatting marks" },
  { id: "txt", label: "Plain text (.txt)", hint: "Just the words" },
];

const n = (x: number) => x.toLocaleString();

interface Loaded {
  id: string;
  doc: Y.Doc;
  awareness: Awareness;
  /** The text as last saved, to skip saving when nothing changed. */
  saved: string;
}

type Dialog =
  | { kind: "share" }
  | { kind: "settings" }
  | { kind: "versions" }
  | { kind: "note"; note: BookNote | null }
  | { kind: "delete-chapter"; chapter: ChapterInfo }
  | { kind: "delete-book" };

export function BookScreen(props: {
  id: string;
  notify: (m: string) => void;
  onBack: (message?: string) => void;
  share: ShareStatus;
  refreshShare: () => Promise<void>;
}) {
  const { id, notify, share, refreshShare } = props;
  const [book, setBook] = useState<BookView | null>(null);
  const [chapterId, setChapterId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [words, setWords] = useState(0);
  const [saveState, setSaveState] = useState<"saved" | "unsaved" | "saving" | "error">("saved");
  const [savedAt, setSavedAt] = useState(0);
  const [side, setSide] = useState<"chapters" | "notes" | "goal">("chapters");
  const [panel, setPanel] = useState(() => localStorage.getItem("kakusei.books.panel") !== "off");
  const [found, setFound] = useState<Found[]>([]);
  const [prefs, setPrefs] = useEditorPrefs();
  const [check, setCheck] = useCheckPrefs();
  const [focus, setFocus] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [menu, setMenu] = useState<"export" | "looks" | null>(null);
  const [editor, setEditor] = useState<TEditor | null>(null);
  const [, tick] = useState(0);
  const pending = useRef<{ chapter: string; json: DocNode } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waitingSince = useRef<number | null>(null);
  const hub = useRef<Hub | null>(null);
  const hosting = share.mode === "host";
  const chapter = book?.chapters.find((c) => c.id === chapterId) ?? null;

  // "Saved 2 min ago" stays current.
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    waitingSince.current = null;
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    setSaveState("saving");
    try {
      const r = await booksSaveChapter(id, p.chapter, p.json);
      setSavedAt(r.updated);
      setSaveState(pending.current ? "unsaved" : "saved");
      setBook((b) =>
        b && {
          ...b,
          words: r.bookWords,
          today: r.today,
          updated: r.updated,
          chapters: b.chapters.map((c) => (c.id === p.chapter ? { ...c, words: r.words, updated: r.updated } : c)),
          days: b.days.map((d, i) => (i === b.days.length - 1 ? { ...d, words: r.today } : d)),
        },
      );
    } catch (e) {
      pending.current ??= p;
      setSaveState("error");
      notify(`Couldn't save the chapter: ${errMsg(e)}`);
    }
  }, [id, notify]);

  // Save before leaving the page or closing Kakusei.
  useEffect(() => {
    const before = () => void flush();
    window.addEventListener("beforeunload", before);
    return () => {
      window.removeEventListener("beforeunload", before);
      void flush();
    };
  }, [flush]);

  // Open the book.
  useEffect(() => {
    let live = true;
    booksOpen(id)
      .then((b) => {
        if (!live) return;
        setBook(b);
        const last = localStorage.getItem(`kakusei.books.last.${id}`);
        setChapterId(b.chapters.find((c) => c.id === last)?.id ?? b.chapters[0]?.id ?? null);
      })
      .catch((e) => props.onBack(`Couldn't open the book: ${errMsg(e)}`));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Load a chapter into a fresh shared document.
  const loadChapter = useCallback(
    async (cid: string) => {
      await flush();
      const c = await booksChapter(id, cid);
      const doc = docFrom(c.content);
      const awareness = new Awareness(doc);
      setLoaded((old) => {
        if (old) setTimeout(() => (old.awareness.destroy(), old.doc.destroy()), 0);
        return { id: c.id, doc, awareness, saved: canon(c.content) };
      });
      setWords(c.words);
      setSavedAt(c.updated);
      setSaveState("saved");
      setFound([]);
      localStorage.setItem(`kakusei.books.last.${id}`, c.id);
    },
    [id, flush],
  );

  useEffect(() => {
    if (chapterId && chapterId !== loaded?.id) loadChapter(chapterId).catch((e) => notify(`Couldn't open the chapter: ${errMsg(e)}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId]);

  useEffect(
    () => () => {
      if (loaded) setTimeout(() => (loaded.awareness.destroy(), loaded.doc.destroy()), 0);
    },
    // Only when the screen closes: chapter changes clean up in loadChapter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const onChange = useCallback(
    (json: DocNode, w: number) => {
      if (!loaded) return;
      setWords(w);
      // The editor's first look at the chapter isn't a change.
      const now = canon(json);
      if (now === loaded.saved && !pending.current) return;
      loaded.saved = now;
      pending.current = { chapter: loaded.id, json };
      setSaveState("unsaved");
      // Saves a moment after typing stops, and at least every 5 seconds
      // while someone keeps typing (co-writers can type without a pause).
      const at = Date.now();
      waitingSince.current ??= at;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, Math.max(0, Math.min(1200, waitingSince.current + 5000 - at)));
    },
    [loaded, flush],
  );

  async function act<T>(f: () => Promise<T>, failed: string): Promise<T | undefined> {
    try {
      return await f();
    } catch (e) {
      notify(`${failed}: ${errMsg(e)}`);
      return undefined;
    }
  }

  // ------------------------------------------------------------ chapters

  function pick(cid: string) {
    if (cid === chapterId) return;
    if (hosting) {
      notify("Stop co-writing to switch chapters: others are writing in this one.");
      return;
    }
    setChapterId(cid);
  }

  async function addChapter() {
    const r = await act(() => booksAddChapter(id, "", chapterId), "Couldn't add a chapter");
    if (!r) return;
    setBook(r.book);
    if (!hosting) setChapterId(r.id);
  }

  async function updateChapter(c: ChapterInfo, patch: Partial<Pick<ChapterInfo, "title" | "synopsis" | "status">>) {
    const next = { ...c, ...patch };
    if (next.title === c.title && next.synopsis === c.synopsis && next.status === c.status) return;
    const b = await act(() => booksUpdateChapter(id, c.id, next.title, next.synopsis, next.status), "Couldn't change the chapter");
    if (b) setBook(b);
  }

  async function move(c: ChapterInfo, by: number) {
    if (!book) return;
    const at = book.chapters.findIndex((x) => x.id === c.id) + by;
    if (at < 0 || at >= book.chapters.length) return;
    const b = await act(() => booksMoveChapter(id, c.id, at), "Couldn't move the chapter");
    if (b) setBook(b);
  }

  async function deleteChapter(c: ChapterInfo) {
    await flush();
    const b = await act(() => booksDeleteChapter(id, c.id), "Couldn't delete the chapter");
    if (!b) return;
    setBook(b);
    setDialog(null);
    if (c.id === chapterId) setChapterId(b.chapters[0]?.id ?? null);
    notify(`Moved “${c.title}” to the book's Trash. You can restore it for 30 days.`);
  }

  async function restoreChapter(c: ChapterInfo) {
    const b = await act(() => booksRestoreChapter(id, c.id), "Couldn't restore the chapter");
    if (!b) return;
    setBook(b);
    notify(`Restored “${c.title}” at the end of the book.`);
  }

  // ------------------------------------------------------------ files

  async function exportAs(f: BookFormat) {
    setMenu(null);
    await flush();
    const name = await act(() => booksExport(id, f), "Couldn't export the book");
    if (name) notify(`Saved “${name}”.`);
  }

  async function print() {
    setMenu(null);
    await flush();
    if (book) await act(() => printBook(book), "Couldn't print");
  }

  async function importInto() {
    setMenu(null);
    await flush();
    const r = await act(() => booksImport(id), "Couldn't import the file");
    if (!r) return;
    setBook(r.book);
    notify(`Added ${r.chapters} chapter${r.chapters === 1 ? "" : "s"} (${n(r.words)} words) at the end of the book.`);
  }

  // ------------------------------------------------------------ co-writing

  async function startSharing(name: string) {
    if (!loaded || !chapter) return;
    setWriterName(name);
    await flush();
    await shareHost(name, chapter.title);
    hub.current?.destroy();
    hub.current = new Hub(loaded.doc, loaded.awareness);
    await refreshShare();
  }

  async function stopSharing() {
    await shareStop();
    hub.current?.destroy();
    hub.current = null;
    await refreshShare();
    setDialog(null);
    notify("Stopped sharing. The chapter is saved in your book.");
  }

  async function setRole(peer: number, role: ShareRole) {
    await act(() => shareSetRole(peer, role), "Couldn't change that");
    await refreshShare();
  }

  async function remove(peer: number) {
    await act(() => shareRemove(peer), "Couldn't remove them");
    await refreshShare();
  }

  useShareEvents((e) => {
    const h = hub.current;
    if (!h) return;
    switch (e.kind) {
      case "request":
        refreshShare();
        notify(`${e.name} wants to co-write.`);
        break;
      case "joined":
        h.joinedPeer(e.peer);
        refreshShare();
        notify(`${e.name} joined: they can ${e.role === "write" ? "write" : "read"}.`);
        break;
      case "left":
        h.left(e.peer);
        refreshShare();
        notify(`${e.name} left.`);
        break;
      case "data":
        h.data(e.peer, e.data);
        break;
      case "ended":
        h.destroy();
        hub.current = null;
        refreshShare();
        notify(e.reason);
        break;
    }
  });

  // Leaving the book (not just the page) stops sharing.
  useEffect(
    () => () => {
      if (hub.current) {
        hub.current.destroy();
        hub.current = null;
        shareStop().then(refreshShare, () => {});
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // ------------------------------------------------------------ the check

  const checkSettings = useMemo(() => ({ on: check.on, options: { categories: check.categories, ignore: check.ignore } }), [check]);
  const ignore = useCallback(
    (key: string) => {
      setCheck({ ...check, ignore: [...new Set([...check.ignore, key])] });
    },
    [check, setCheck],
  );

  const user = useMemo(() => {
    const name = writerName() || "You";
    return { name, color: colourFor(name) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share.mode]);

  if (!book) return <div className="page books-page"><p className="sub">Opening the book…</p></div>;

  const joined = share.peers.filter((p) => p.role !== null).length;

  return (
    <div className={`page books-page book-open ${focus ? "book-focus" : ""}`}>
      <div className="page-head book-head">
        <div className="book-head-title">
          <button className="btn small ghost" onClick={() => (hosting ? notify("Stop co-writing before closing the book.") : props.onBack())} aria-label="Back to your books">
            ← Books
          </button>
          <div>
            <h1>{book.title}</h1>
            <p className="sub">
              {book.author ? `${book.author} · ` : ""}
              {n(book.words)} words · {book.chapters.length} chapter{book.chapters.length === 1 ? "" : "s"}
            </p>
          </div>
        </div>
        <div className="row-actions">
          <button className={`btn ${hosting ? "primary" : ""}`} onClick={() => setDialog({ kind: "share" })} disabled={!loaded}>
            {hosting ? `Co-writing · ${joined} joined` : "Co-write"}
          </button>
          <div className="menu-wrap">
            <button className="btn" aria-haspopup="menu" aria-expanded={menu === "export"} onClick={() => setMenu(menu === "export" ? null : "export")}>
              Export ▾
            </button>
            {menu === "export" && (
              <Menu onClose={() => setMenu(null)} label="Export">
                {FORMATS.map((f) => (
                  <button key={f.id} role="menuitem" onClick={() => exportAs(f.id)}>
                    <strong>{f.label}</strong>
                    <span className="sub">{f.hint}</span>
                  </button>
                ))}
                <button role="menuitem" onClick={print}>
                  <strong>Print or save as PDF…</strong>
                  <span className="sub">Choose “Microsoft Print to PDF” for a PDF</span>
                </button>
                <hr />
                <button role="menuitem" onClick={importInto}>
                  <strong>Import chapters from a file…</strong>
                  <span className="sub">Word, Markdown or text, added at the end</span>
                </button>
              </Menu>
            )}
          </div>
          <button className="btn" onClick={() => setDialog({ kind: "settings" })}>
            Book settings
          </button>
          <button className={`btn ${focus ? "primary" : ""}`} onClick={() => setFocus(!focus)} aria-pressed={focus} title="Hide everything but the page">
            Focus
          </button>
        </div>
      </div>

      <div className="book-layout">
        {!focus && (
          <aside className="book-side card">
            <div className="tabs" role="tablist" aria-label="Book">
              {(["chapters", "notes", "goal"] as const).map((t) => (
                <button key={t} role="tab" aria-selected={side === t} className={`tab ${side === t ? "active" : ""}`} onClick={() => setSide(t)}>
                  {t === "chapters" ? "Chapters" : t === "notes" ? "Notes" : "Goal"}
                </button>
              ))}
            </div>
            {side === "chapters" && (
              <Chapters
                book={book}
                current={chapterId}
                liveWords={words}
                locked={hosting}
                onPick={pick}
                onAdd={addChapter}
                onMove={move}
                onDelete={(c) => setDialog({ kind: "delete-chapter", chapter: c })}
                onRestore={restoreChapter}
              />
            )}
            {side === "notes" && <Notes notes={book.notes} onOpen={(note) => setDialog({ kind: "note", note })} />}
            {side === "goal" && <Goal book={book} onEdit={() => setDialog({ kind: "settings" })} />}
          </aside>
        )}

        <section className="book-main">
          {chapter && (
            <ChapterHead
              key={`head-${chapter.id}`}
              chapter={chapter}
              onChange={(patch) => updateChapter(chapter, patch)}
              onVersions={() => setDialog({ kind: "versions" })}
            />
          )}
          {hosting && <RequestBar peers={share.peers} onRole={setRole} onRemove={remove} />}
          {loaded ? (
            // Its own key: the chapter head next to it is keyed by the same chapter, and two
            // siblings with one key left an old chapter head on the page after switching.
            <BookEditor
              key={`editor-${loaded.id}`}
              doc={loaded.doc}
              awareness={loaded.awareness}
              user={user}
              editable
              placeholder="Start writing…"
              prefs={prefs}
              check={checkSettings}
              onIgnore={ignore}
              onChange={onChange}
              onFound={setFound}
              onReady={setEditor}
              label={chapter ? `Chapter: ${chapter.title}` : "Chapter"}
            />
          ) : (
            <p className="sub">Opening the chapter…</p>
          )}
          <div className="book-status" aria-live="polite">
            <span>
              <strong>{n(words)}</strong> words<span className="wide-only"> in this chapter</span>
            </span>
            <span>
              <strong>{n(book.today)}</strong> today{book.goal.dailyWords ? ` of ${n(book.goal.dailyWords)}` : ""}
            </span>
            <span className={`save-state ${saveState}`}>
              {saveState === "saving" || (saveState === "unsaved" && Date.now() / 1000 - savedAt < 8)
                ? // Saved a moment ago and more is coming (a co-writer typing without a pause): it's saving as it goes.
                  "Saving…"
                : saveState === "unsaved"
                  ? "Not saved yet"
                  : saveState === "error"
                    ? "Not saved: will try again"
                    : `Saved ${ago(savedAt)}`}
            </span>
            <span className="grow" />
            <div className="menu-wrap">
              <button className="btn small ghost" aria-haspopup="menu" aria-expanded={menu === "looks"} onClick={() => setMenu(menu === "looks" ? null : "looks")} title="How the page looks">
                Aa
              </button>
              {menu === "looks" && <LooksMenu prefs={prefs} setPrefs={setPrefs} onClose={() => setMenu(null)} />}
            </div>
            <button className={`btn small ${panel ? "primary" : ""}`} onClick={() => (localStorage.setItem("kakusei.books.panel", panel ? "off" : "on"), setPanel(!panel))} aria-pressed={panel}>
              {check.on ? `${found.length} suggestion${found.length === 1 ? "" : "s"}` : "Check is off"}
            </button>
          </div>
        </section>

        {panel && !focus && <CheckPanel found={found} editor={editor} check={check} setCheck={setCheck} onIgnore={ignore} />}
      </div>

      {dialog?.kind === "share" && chapter && (
        <ShareDialog status={share} chapter={chapter.title} onStart={startSharing} onStop={stopSharing} onRole={setRole} onRemove={remove} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "settings" && (
        <BookSettings
          book={book}
          onClose={() => setDialog(null)}
          onSave={async (title, author, goal) => {
            const b = await booksUpdate(id, title, author, goal);
            setBook(b);
            setDialog(null);
            notify("Saved the book's settings.");
          }}
          onDelete={() => setDialog({ kind: "delete-book" })}
        />
      )}
      {dialog?.kind === "delete-book" && (
        <Modal
          title={`Move “${book.title}” to Trash?`}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button
                className="btn primary danger"
                disabled={hosting}
                onClick={async () => {
                  await flush();
                  const ok = await act(() => booksDelete(id), "Couldn't delete the book");
                  if (ok) props.onBack(`Moved “${book.title}” to Trash. You can restore it for 30 days.`);
                }}
              >
                Move to Trash
              </button>
            </>
          }
        >
          <p>It stays in Trash for 30 days, then it's deleted for good. You can restore it from Books → Trash until then.</p>
          {hosting && <p className="form-error">Stop co-writing first.</p>}
        </Modal>
      )}
      {dialog?.kind === "delete-chapter" && (
        <Modal
          title={`Delete “${dialog.chapter.title}”?`}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button className="btn primary danger" onClick={() => deleteChapter(dialog.chapter)} disabled={hosting && dialog.chapter.id === chapterId}>
                Move to Trash
              </button>
            </>
          }
        >
          <p>
            It goes to the book's Trash ({n(dialog.chapter.words)} words). You can restore it for 30 days from the bottom of the chapter list.
          </p>
        </Modal>
      )}
      {dialog?.kind === "note" && (
        <NoteDialog
          note={dialog.note}
          onClose={() => setDialog(null)}
          onSave={async (kind, title, body) => {
            const r = await booksSaveNote(id, dialog.note?.id ?? null, kind, title, body);
            setBook(r.book);
            setDialog(null);
          }}
          onDelete={
            dialog.note
              ? async () => {
                  const b = await booksDeleteNote(id, dialog.note!.id);
                  setBook(b);
                  setDialog(null);
                  notify(`Deleted the note “${dialog.note!.title}”.`);
                }
              : undefined
          }
        />
      )}
      {dialog?.kind === "versions" && chapter && (
        <Versions
          bookId={id}
          chapter={chapter}
          locked={hosting}
          flush={flush}
          onClose={() => setDialog(null)}
          onRestored={async (label) => {
            setDialog(null);
            await loadChapter(chapter.id);
            const b = await booksOpen(id);
            setBook(b);
            notify(`Put back the version from ${label}. The text from before is kept as a version too.`);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the side

function Chapters(props: {
  book: BookView;
  current: string | null;
  liveWords: number;
  locked: boolean;
  onPick: (id: string) => void;
  onAdd: () => void;
  onMove: (c: ChapterInfo, by: number) => void;
  onDelete: (c: ChapterInfo) => void;
  onRestore: (c: ChapterInfo) => void;
}) {
  const [trash, setTrash] = useState(false);
  const { chapters } = props.book;
  return (
    <div className="book-chapters">
      <ol className="chapter-list" aria-label="Chapters">
        {chapters.map((c, i) => {
          const on = c.id === props.current;
          return (
            <li key={c.id} className={on ? "on" : ""}>
              <button className="chapter-pick" onClick={() => props.onPick(c.id)} aria-current={on ? "true" : undefined} disabled={props.locked && !on}>
                <span className={`status-dot ${c.status}`} title={STATUS_LABEL[c.status]} />
                <span className="chapter-name">{c.title}</span>
                <span className="chapter-words">{n(on ? props.liveWords : c.words)}</span>
              </button>
              {on && (
                <span className="chapter-tools">
                  <button className="tb" aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => props.onMove(c, -1)}>
                    ↑
                  </button>
                  <button className="tb" aria-label="Move down" title="Move down" disabled={i === chapters.length - 1} onClick={() => props.onMove(c, 1)}>
                    ↓
                  </button>
                  <button className="tb" aria-label="Delete chapter" title="Delete chapter" disabled={chapters.length === 1} onClick={() => props.onDelete(c)}>
                    ✕
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <button className="btn small" onClick={props.onAdd}>
        + Chapter
      </button>
      {props.book.trash.length > 0 && (
        <div className="chapter-trash">
          <button className="btn small ghost" onClick={() => setTrash(!trash)} aria-expanded={trash}>
            Trash ({props.book.trash.length}) {trash ? "▴" : "▾"}
          </button>
          {trash && (
            <ul>
              {props.book.trash.map((c) => (
                <li key={c.id}>
                  <span>
                    {c.title} <span className="sub">{n(c.words)} words</span>
                  </span>
                  <button className="btn small" onClick={() => props.onRestore(c)}>
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Notes(props: { notes: BookNote[]; onOpen: (n: BookNote | null) => void }) {
  const kinds: NoteKind[] = ["character", "place", "research", "other"];
  return (
    <div className="book-notes">
      {props.notes.length === 0 && <p className="sub">Characters, places and research for this book. Only you see them; they aren't in exports.</p>}
      {kinds.map((k) => {
        const list = props.notes.filter((x) => x.kind === k);
        if (!list.length) return null;
        return (
          <div key={k} className="note-group">
            <span className="field-label">{KIND_LABEL[k]}</span>
            {list.map((x) => (
              <button key={x.id} className="note-pick" onClick={() => props.onOpen(x)}>
                <strong>{x.title}</strong>
                <span className="sub">{x.body.slice(0, 90)}</span>
              </button>
            ))}
          </div>
        );
      })}
      <button className="btn small" onClick={() => props.onOpen(null)}>
        + Note
      </button>
    </div>
  );
}

function Goal(props: { book: BookView; onEdit: () => void }) {
  const { book } = props;
  const { goal } = book;
  const max = Math.max(goal.dailyWords, ...book.days.map((d) => d.words), 1);
  let need = 0;
  let left = 0;
  if (goal.targetWords && goal.deadline) {
    const daysLeft = Math.ceil((Date.parse(`${goal.deadline}T23:59:59`) - Date.now()) / 86_400_000);
    left = Math.max(0, goal.targetWords - book.words);
    need = daysLeft > 0 ? Math.ceil(left / daysLeft) : left;
  }
  return (
    <div className="book-goal">
      <div className="goal-ring" role="img" aria-label={`${book.today} words today${goal.dailyWords ? ` of ${goal.dailyWords}` : ""}`}>
        <strong>{n(book.today)}</strong>
        <span className="sub">{goal.dailyWords ? `of ${n(goal.dailyWords)} today` : "words today"}</span>
        {goal.dailyWords > 0 && (
          <span className="goal-bar">
            <span style={{ width: `${Math.min(100, (Math.max(0, book.today) / goal.dailyWords) * 100)}%` }} />
          </span>
        )}
      </div>
      <div className="stat-row">
        <span className="stat">
          <span className="stat-label">Streak</span>
          <strong>
            {book.streak} day{book.streak === 1 ? "" : "s"}
          </strong>
        </span>
        <span className="stat">
          <span className="stat-label">Book</span>
          <strong>{n(book.words)}</strong>
        </span>
      </div>
      {goal.targetWords > 0 && (
        <div className="goal-target">
          <span className="goal-bar">
            <span style={{ width: `${Math.min(100, (book.words / goal.targetWords) * 100)}%` }} />
          </span>
          <span className="sub">
            {n(book.words)} of {n(goal.targetWords)} words
            {goal.deadline ? ` · ${left > 0 ? `about ${n(need)} a day to finish by ${new Date(`${goal.deadline}T12:00:00`).toLocaleDateString()}` : "target reached"}` : ""}
          </span>
        </div>
      )}
      <div className="goal-chart" role="img" aria-label="Words written each day, the last 30 days">
        {book.days.map((d) => (
          <span key={d.day} title={`${d.day}: ${n(d.words)} words`} style={{ height: `${Math.max(2, (Math.max(0, d.words) / max) * 100)}%` }} className={d.words >= goal.dailyWords && goal.dailyWords > 0 ? "met" : ""} />
        ))}
      </div>
      <span className="sub small">The last 30 days</span>
      <button className="btn small" onClick={props.onEdit}>
        {goal.dailyWords || goal.targetWords ? "Change goal" : "Set a goal"}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- the chapter

function ChapterHead(props: {
  chapter: ChapterInfo;
  onChange: (patch: Partial<Pick<ChapterInfo, "title" | "synopsis" | "status">>) => void;
  onVersions: () => void;
}) {
  const { chapter } = props;
  const [title, setTitle] = useState(chapter.title);
  const [synopsis, setSynopsis] = useState(chapter.synopsis);
  const [showSyn, setShowSyn] = useState(!!chapter.synopsis);
  useEffect(() => setTitle(chapter.title), [chapter.title]);
  return (
    <div className="chapter-head">
      <div className="chapter-head-row">
        <input
          className="chapter-title"
          aria-label="Chapter title"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => props.onChange({ title })}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        <select aria-label="Chapter status" value={chapter.status} onChange={(e) => props.onChange({ status: e.target.value as ChapterStatus })}>
          {(Object.keys(STATUS_LABEL) as ChapterStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <button className="btn small ghost" onClick={() => setShowSyn(!showSyn)} aria-expanded={showSyn}>
          Synopsis
        </button>
        <button className="btn small ghost" onClick={props.onVersions}>
          Versions
        </button>
      </div>
      {showSyn && (
        <textarea
          className="chapter-synopsis"
          aria-label="Synopsis"
          rows={2}
          maxLength={2000}
          value={synopsis}
          placeholder="What happens in this chapter, for you (not in exports)"
          onChange={(e) => setSynopsis(e.target.value)}
          onBlur={() => props.onChange({ synopsis })}
        />
      )}
    </div>
  );
}

function Menu(props: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) props.onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("mousedown", away);
    window.addEventListener("keydown", key);
    ref.current?.querySelector<HTMLElement>("button")?.focus();
    return () => {
      window.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", key);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="menu card" role="menu" aria-label={props.label} ref={ref}>
      {props.children}
    </div>
  );
}

function LooksMenu(props: { prefs: EditorPrefs; setPrefs: (p: EditorPrefs) => void; onClose: () => void }) {
  const { prefs, setPrefs } = props;
  const set = (p: Partial<EditorPrefs>) => setPrefs({ ...prefs, ...p });
  return (
    <Menu label="Page" onClose={props.onClose}>
      <div className="looks-menu">
        <label className="field">
          <span className="field-label">Font</span>
          <select value={prefs.font} onChange={(e) => set({ font: e.target.value as EditorPrefs["font"] })}>
            {FONTS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Size · {prefs.size}px</span>
          <input type="range" min={14} max={26} value={prefs.size} onChange={(e) => set({ size: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span className="field-label">Line spacing</span>
          <select value={prefs.spacing} onChange={(e) => set({ spacing: Number(e.target.value) })}>
            <option value={1.4}>Tight</option>
            <option value={1.7}>Comfortable</option>
            <option value={2}>Double</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">Page width</span>
          <select value={prefs.width} onChange={(e) => set({ width: e.target.value as EditorPrefs["width"] })}>
            <option value="narrow">Narrow</option>
            <option value="medium">Medium</option>
            <option value="wide">Wide</option>
          </select>
        </label>
        <label className="toggle-row">
          <span>
            <strong>Smart typing</strong>
            <span className="sub">Curly quotes, — for --, … for ...</span>
          </span>
          <input type="checkbox" className="switch" checked={prefs.typography} onChange={(e) => set({ typography: e.target.checked })} />
        </label>
      </div>
    </Menu>
  );
}

// ---------------------------------------------------------------- suggestions

export function CheckPanel(props: {
  found: Found[];
  editor: TEditor | null;
  check: CheckPrefs;
  setCheck: (c: CheckPrefs) => void;
  onIgnore: (key: string) => void;
}) {
  const { editor, check, setCheck } = props;
  const [settings, setSettings] = useState(false);
  const [, redraw] = useState(0);
  const count = (c: Category) => props.found.filter((f) => f.issue.category === c && f.issue.fixes.length).length;
  const view = editor && !editor.isDestroyed ? editor.view : null;

  // Keep the quoted text in step with edits made since the last check.
  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const bump = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => redraw((x) => x + 1));
    };
    editor.on("update", bump);
    return () => {
      cancelAnimationFrame(frame);
      editor.off("update", bump);
    };
  }, [editor]);

  // Where an issue is now (null for a moment after edits, until re-checked).
  const at = (i: number, f: Found) => (view ? current(view, i, f.issue.key) : null);

  function context(f: Found | null): [string, string, string] {
    if (!view || !f) return ["", "", ""];
    const d = view.state.doc;
    const size = d.content.size;
    const part = (a: number, b: number) => (a < b ? d.textBetween(Math.max(0, a), Math.min(size, b), " ", " ") : "");
    return [part(f.from - 28, f.from), part(f.from, f.to), part(f.to, f.to + 28)];
  }

  function show(i: number, f: Found) {
    const now = at(i, f);
    if (!editor || !now) return;
    editor.chain().focus().setTextSelection({ from: now.from, to: Math.max(now.to, now.from) }).scrollIntoView().run();
  }

  function fix(i: number, f: Found, text: string) {
    const now = at(i, f);
    if (!editor || !now) return;
    applyFound(editor.view, now, text);
  }

  return (
    <aside className="check-panel card" aria-label="Suggestions">
      <div className="check-head">
        <strong>Suggestions</strong>
        <label className="check-on" title="Check punctuation and grammar as you write">
          <input type="checkbox" className="switch" checked={check.on} onChange={(e) => setCheck({ ...check, on: e.target.checked })} aria-label="Check as I write" />
        </label>
      </div>
      <p className="sub small">Checked on this PC as you write. Nothing is sent anywhere.</p>
      {check.on && (
        <>
          <div className="row-actions">
            {(["spacing", "typography"] as Category[]).map((c) =>
              count(c) ? (
                <button key={c} className="btn small" onClick={() => editor && fixAllIn(editor, [c])}>
                  Fix all {c} ({count(c)})
                </button>
              ) : null,
            )}
          </div>
          {props.found.length === 0 ? (
            <p className="empty small">Nothing to suggest. Nice.</p>
          ) : (
            <ul className="check-list">
              {props.found.slice(0, 200).map((f, i) => {
                const here = at(i, f);
                const [before, mid, after] = context(here);
                return (
                  <li key={`${f.issue.key}-${f.from}-${i}`} className={`chk-item chk-dot-${f.issue.category}`}>
                    <button className="chk-context" onClick={() => show(i, f)} title="Show it in the chapter" disabled={!here}>
                      {here ? (
                        <>
                          …{before}
                          <mark>{mid || "‸"}</mark>
                          {after}…
                        </>
                      ) : (
                        "Checking again…"
                      )}
                    </button>
                    <span className="chk-msg">{f.issue.message}</span>
                    <span className="row-actions">
                      {f.issue.fixes.slice(0, 2).map((x) => (
                        <button key={x} className="btn small primary" onClick={() => fix(i, f, x)} disabled={!here}>
                          {fixLabel(x)}
                        </button>
                      ))}
                      <button className="btn small ghost" onClick={() => props.onIgnore(f.issue.key)}>
                        Ignore
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <button className="btn small ghost" onClick={() => setSettings(!settings)} aria-expanded={settings}>
        What to check {settings ? "▴" : "▾"}
      </button>
      {settings && (
        <div className="check-settings">
          {CATEGORIES.map((c) => (
            <label key={c.id} className="toggle-row">
              <span>
                <strong>{c.label}</strong>
                <span className="sub">{c.hint}</span>
              </span>
              <input type="checkbox" className="switch" checked={check.categories[c.id]} onChange={(e) => setCheck({ ...check, categories: { ...check.categories, [c.id]: e.target.checked } })} />
            </label>
          ))}
          {check.ignore.length > 0 && (
            <button className="btn small" onClick={() => setCheck({ ...check, ignore: [] })}>
              Stop ignoring {check.ignore.length} thing{check.ignore.length === 1 ? "" : "s"}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------- dialogs

function BookSettings(props: {
  book: BookView;
  onClose: () => void;
  onSave: (title: string, author: string, goal: BookView["goal"]) => Promise<void>;
  onDelete: () => void;
}) {
  const { book } = props;
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [daily, setDaily] = useState(book.goal.dailyWords ? String(book.goal.dailyWords) : "");
  const [target, setTarget] = useState(book.goal.targetWords ? String(book.goal.targetWords) : "");
  const [deadline, setDeadline] = useState(book.goal.deadline);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const num = (s: string) => Math.max(0, Math.min(10_000_000, Math.round(Number(s.replace(/[^\d]/g, "")) || 0)));
  async function save() {
    setBusy(true);
    setError("");
    try {
      await props.onSave(title, author, { dailyWords: num(daily), targetWords: num(target), deadline });
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Book settings"
      onClose={props.onClose}
      busy={busy}
      footer={
        <>
          <button className="btn danger" onClick={props.onDelete} disabled={busy}>
            Move to Trash…
          </button>
          <span className="grow" />
          <button className="btn" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={busy}>
            Save
          </button>
        </>
      }
    >
      <div className="book-form">
        <label className="field">
          <span className="field-label">Title</span>
          <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} data-autofocus />
        </label>
        <label className="field">
          <span className="field-label">Author (on the title page)</span>
          <input value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} placeholder="Your name or pen name" />
        </label>
        <div className="book-form-row">
          <label className="field">
            <span className="field-label">Words a day</span>
            <input inputMode="numeric" value={daily} onChange={(e) => setDaily(e.target.value)} placeholder="Like 500" />
          </label>
          <label className="field">
            <span className="field-label">Book length</span>
            <input inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Like 70000" />
          </label>
          <label className="field">
            <span className="field-label">Finish by</span>
            <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </label>
        </div>
        <p className="sub small">Goals are just for you. Leave a box empty for no goal.</p>
      </div>
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}

function NoteDialog(props: { note: BookNote | null; onClose: () => void; onSave: (kind: NoteKind, title: string, body: string) => Promise<void>; onDelete?: () => Promise<void> }) {
  const [kind, setKind] = useState<NoteKind>(props.note?.kind ?? "character");
  const [title, setTitle] = useState(props.note?.title ?? "");
  const [body, setBody] = useState(props.note?.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(f: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await f();
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      title={props.note ? "Note" : "New note"}
      onClose={props.onClose}
      busy={busy}
      wide
      footer={
        <>
          {props.onDelete && (
            <button className="btn danger" disabled={busy} onClick={() => run(props.onDelete!)}>
              Delete
            </button>
          )}
          <span className="grow" />
          <button className="btn" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy} onClick={() => run(() => props.onSave(kind, title, body))}>
            Save
          </button>
        </>
      }
    >
      <div className="book-form">
        <div className="book-form-row">
          <label className="field">
            <span className="field-label">Name</span>
            <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Like a character's name" data-autofocus />
          </label>
          <label className="field">
            <span className="field-label">Kind</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as NoteKind)}>
              <option value="character">Character</option>
              <option value="place">Place</option>
              <option value="research">Research</option>
              <option value="other">Other</option>
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field-label">Note</span>
          <textarea className="note-body" rows={10} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Anything you want to remember" />
        </label>
      </div>
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}

function Versions(props: {
  bookId: string;
  chapter: ChapterInfo;
  locked: boolean;
  flush: () => Promise<void>;
  onClose: () => void;
  onRestored: (label: string) => Promise<void>;
}) {
  const [list, setList] = useState<VersionInfo[] | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [html, setHtml] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    props
      .flush()
      .then(() => booksVersions(props.bookId, props.chapter.id))
      .then(setList)
      .catch((e) => setError(errMsg(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (at === null) return;
    booksVersion(props.bookId, props.chapter.id, at)
      .then((d) => setHtml(chapterHTML(d)))
      .catch((e) => setError(errMsg(e)));
  }, [at, props.bookId, props.chapter.id]);

  const when = (v: VersionInfo) => new Date(v.at * 1000).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const picked = list?.find((v) => v.at === at);

  async function keep() {
    setBusy(true);
    setError("");
    try {
      await props.flush();
      setList(await booksSaveVersion(props.bookId, props.chapter.id, label));
      setLabel("");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!picked) return;
    setBusy(true);
    setError("");
    try {
      await props.flush();
      await booksRestoreVersion(props.bookId, props.chapter.id, picked.at);
      await props.onRestored(when(picked));
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Versions of “${props.chapter.title}”`}
      onClose={props.onClose}
      busy={busy}
      wide
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={busy}>
            Close
          </button>
          <button className="btn primary" disabled={busy || !picked || props.locked} onClick={restore} title={props.locked ? "Stop co-writing first" : undefined}>
            Put this version back
          </button>
        </>
      }
    >
      <div className="versions">
        <div className="versions-list">
          <div className="versions-keep">
            <input aria-label="Name for this version" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="Name it, like “Before the big edit”" />
            <button className="btn small" onClick={keep} disabled={busy}>
              Keep a version now
            </button>
          </div>
          <p className="sub small">Kakusei also keeps one by itself every 15 minutes of writing (the last 50; named ones are kept longest).</p>
          {list === null ? (
            <p className="sub">Loading…</p>
          ) : list.length === 0 ? (
            <p className="empty small">No versions yet.</p>
          ) : (
            <ul role="listbox" aria-label="Versions">
              {list.map((v) => (
                <li key={v.at}>
                  <button role="option" aria-selected={v.at === at} className={v.at === at ? "on" : ""} onClick={() => setAt(v.at)}>
                    <strong>{v.label || "Kept while writing"}</strong>
                    <span className="sub">
                      {when(v)} · {n(v.words)} words
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="versions-preview book-text" aria-label="Preview">
          {picked ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <p className="sub">Pick a version to read it.</p>}
        </div>
      </div>
      {props.locked && <p className="sub small">You can read versions while co-writing, and put one back once you stop.</p>}
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}
