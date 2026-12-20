// Books: write books with chapters, notes and goals, check punctuation and
// grammar on this PC, and co-write with people on the same network.
// Loaded only when opened (the editor is large).
import "../books/books.css";
import type { Editor as TEditor } from "@tiptap/core";
import { yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { booksCreate, booksCreateFrom, booksImport, booksLibrary, booksPurge, booksRestore, shareJoin, shareStatus, shareStop } from "../api";
import { BookScreen, CheckPanel } from "../books/BookScreen";
import { GuestLink } from "../books/cowrite";
import { BookEditor } from "../books/Editor";
import type { Found } from "../books/checkPlugin";
import { setWriterName, useCheckPrefs, useEditorPrefs, useShareEvents, writerName } from "../books/prefs";
import { JoinDialog } from "../books/ShareDialogs";
import { colourFor } from "../books/sync";
import { Modal } from "../components/Modal";
import { ago, errMsg } from "../format";
import type { BookLibrary, BookSummary, DocNode, ShareStatus } from "../types";

const OFF: ShareStatus = { mode: "off", code: null, addresses: [], peers: [], host: null, role: null, title: null };
const n = (x: number) => x.toLocaleString();

export default function BooksPage(props: { notify: (m: string) => void; active: boolean }) {
  const { notify, active } = props;
  const [lib, setLib] = useState<BookLibrary | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [share, setShare] = useState<ShareStatus>(OFF);
  const [dialog, setDialog] = useState<"new" | "join" | { purge: BookSummary } | null>(null);
  const [synced, setSynced] = useState(false);
  const guest = useRef<GuestLink | null>(null);

  const refreshShare = useCallback(async () => {
    setShare(await shareStatus().catch(() => OFF));
  }, []);

  const load = useCallback(() => {
    booksLibrary()
      .then(setLib)
      .catch((e) => notify(`Couldn't open your books: ${errMsg(e)}`));
  }, [notify]);

  // Reload when shown, when a book closes and when co-writing ends (a kept copy).
  useEffect(() => {
    if (active && !open && share.mode === "off") load();
  }, [active, open, load, share.mode]);

  useEffect(() => {
    refreshShare();
  }, [refreshShare]);

  // ------------------------------------------------------------ joining

  function endGuest(message?: string) {
    guest.current?.destroy();
    guest.current = null;
    setSynced(false);
    refreshShare();
    if (message) notify(message);
  }

  useShareEvents((e) => {
    const g = guest.current;
    if (!g) return;
    switch (e.kind) {
      case "welcome":
        g.welcome();
        refreshShare();
        notify(`${e.host} let you in: you can ${e.role === "write" ? "write" : "read"}.`);
        break;
      case "role":
        refreshShare();
        notify(e.role === "write" ? "You can write now." : "You can read, but not write, now.");
        break;
      case "data":
        g.data(e.data);
        break;
      case "ended":
        endGuest(e.reason);
        break;
    }
  });

  async function join(address: string, code: string, name: string) {
    setWriterName(name);
    guest.current?.destroy();
    const g = new GuestLink(() => setSynced(true));
    guest.current = g;
    try {
      setShare(await shareJoin(address, code, name));
      setDialog(null);
    } catch (e) {
      g.destroy();
      guest.current = null;
      throw e;
    }
  }

  async function leave() {
    await shareStop().catch(() => {});
    endGuest("You left co-writing.");
  }

  // ------------------------------------------------------------ the library

  async function create(title: string, author: string) {
    const b = await booksCreate(title, author);
    try {
      localStorage.setItem("kakusei.books.author", author.trim());
    } catch {
      /* kept for this visit */
    }
    setDialog(null);
    setOpen(b.id);
  }

  async function importBook() {
    try {
      const r = await booksImport(null);
      if (!r) return;
      notify(`Imported “${r.book.title}”: ${r.chapters} chapter${r.chapters === 1 ? "" : "s"}, ${n(r.words)} words.`);
      setOpen(r.book.id);
    } catch (e) {
      notify(`Couldn't import the file: ${errMsg(e)}`);
    }
  }

  async function restore(b: BookSummary) {
    try {
      setLib(await booksRestore(b.id));
      notify(`Restored “${b.title}”.`);
    } catch (e) {
      notify(`Couldn't restore it: ${errMsg(e)}`);
    }
  }

  async function purge(b: BookSummary) {
    try {
      setLib(await booksPurge(b.id));
      setDialog(null);
      notify(`Deleted “${b.title}” for good.`);
    } catch (e) {
      notify(`Couldn't delete it: ${errMsg(e)}`);
    }
  }

  if (share.mode === "guest" || guest.current) {
    return <GuestScreen share={share} link={guest.current} synced={synced} notify={notify} onLeave={leave} />;
  }

  if (open) {
    return (
      <BookScreen
        key={open}
        id={open}
        notify={notify}
        share={share}
        refreshShare={refreshShare}
        onBack={(m) => {
          setOpen(null);
          if (m) notify(m);
        }}
      />
    );
  }

  return (
    <div className="page books-page">
      <div className="page-head">
        <div>
          <h1>Books</h1>
          <p className="sub">Write books chapter by chapter, with notes and goals. Punctuation and grammar are checked on this PC as you write: nothing is sent anywhere.</p>
        </div>
        <div className="row-actions">
          <button className="btn" onClick={() => setDialog("join")}>
            Join co-writing
          </button>
          <button className="btn" onClick={importBook}>
            Import a file
          </button>
          <button className="btn primary" onClick={() => setDialog("new")}>
            New book
          </button>
        </div>
      </div>

      {lib && (
        <section className="card books-stats stat-row">
          <span className="stat">
            <span className="stat-label">Words today</span>
            <strong>{n(lib.today)}</strong>
          </span>
          <span className="stat">
            <span className="stat-label">Writing streak</span>
            <strong>
              {lib.streak} day{lib.streak === 1 ? "" : "s"}
            </strong>
          </span>
          <span className="stat">
            <span className="stat-label">All your books</span>
            <strong>{n(lib.totalWords)} words</strong>
          </span>
        </section>
      )}

      {!lib ? (
        <p className="sub">Opening your books…</p>
      ) : lib.books.length === 0 ? (
        <section className="card empty books-empty">
          <strong>No books yet</strong>
          <p>Start one, or import a Word, Markdown or text file. Each chapter is saved as you write, with versions you can go back to.</p>
          <div className="row-actions">
            <button className="btn primary" onClick={() => setDialog("new")}>
              New book
            </button>
            <button className="btn" onClick={importBook}>
              Import a file
            </button>
          </div>
        </section>
      ) : (
        <div className="book-grid">
          {lib.books.map((b) => (
            <button key={b.id} className="book-card card" onClick={() => setOpen(b.id)} aria-label={`Open ${b.title}`}>
              <span className="book-cover" style={{ "--cover": colourFor(b.title) } as React.CSSProperties}>
                <span className="book-cover-title">{b.title}</span>
                {b.author && <span className="book-cover-author">{b.author}</span>}
              </span>
              <span className="book-card-info">
                <strong>{b.title}</strong>
                <span className="sub">
                  {n(b.words)} words · {b.chapters} chapter{b.chapters === 1 ? "" : "s"}
                </span>
                <span className="sub">Edited {ago(b.updated)}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {lib && lib.trash.length > 0 && (
        <section className="card books-trash">
          <h2>Trash</h2>
          <p className="sub small">Books here are deleted for good 30 days after you moved them.</p>
          <ul>
            {lib.trash.map((b) => (
              <li key={b.id}>
                <span>
                  <strong>{b.title}</strong> <span className="sub">{n(b.words)} words · moved {ago(b.deleted ?? b.updated)}</span>
                </span>
                <span className="row-actions">
                  <button className="btn small" onClick={() => restore(b)}>
                    Restore
                  </button>
                  <button className="btn small danger" onClick={() => setDialog({ purge: b })}>
                    Delete for good
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dialog === "new" && <NewBook onCreate={create} onClose={() => setDialog(null)} />}
      {dialog === "join" && <JoinDialog onJoin={join} onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === "object" && (
        <Modal
          title={`Delete “${dialog.purge.title}” for good?`}
          onClose={() => setDialog(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button className="btn primary danger" onClick={() => purge(dialog.purge)}>
                Delete for good
              </button>
            </>
          }
        >
          <p>This deletes the book, its chapters, notes and versions from this PC. It can't be undone. Export it first if you might want it later.</p>
        </Modal>
      )}
    </div>
  );
}

function NewBook(props: { onCreate: (title: string, author: string) => Promise<void>; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState(() => {
    try {
      return localStorage.getItem("kakusei.books.author") ?? "";
    } catch {
      return "";
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go() {
    setBusy(true);
    setError("");
    try {
      await props.onCreate(title, author);
    } catch (e) {
      setError(errMsg(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      title="New book"
      onClose={props.onClose}
      busy={busy}
      footer={
        <>
          <button className="btn" onClick={props.onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn primary" onClick={go} disabled={busy}>
            Start writing
          </button>
        </>
      }
    >
      <form
        className="book-form"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
      >
        <label className="field">
          <span className="field-label">Title</span>
          <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="You can change it later" data-autofocus />
        </label>
        <label className="field">
          <span className="field-label">Author</span>
          <input value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} placeholder="Your name or pen name (optional)" />
        </label>
        <p className="sub small">Books are saved in Kakusei's folder on this PC, as you write. They aren't encrypted like the Journal.</p>
      </form>
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}

// ---------------------------------------------------------------- joined

function GuestScreen(props: { share: ShareStatus; link: GuestLink | null; synced: boolean; notify: (m: string) => void; onLeave: () => Promise<void> }) {
  const { share, link, synced, notify } = props;
  const [prefs] = useEditorPrefs();
  const [check, setCheck] = useCheckPrefs();
  const [found, setFound] = useState<Found[]>([]);
  const [editor, setEditor] = useState<TEditor | null>(null);
  const [words, setWords] = useState(0);
  const [busy, setBusy] = useState(false);
  const user = useMemo(() => {
    const name = writerName() || "Guest";
    return { name, color: colourFor(name) };
  }, []);
  const checkSettings = useMemo(() => ({ on: check.on, options: { categories: check.categories, ignore: check.ignore } }), [check]);
  const waiting = share.role === null;
  const title = share.title ?? "Shared chapter";

  async function keepCopy() {
    if (!link) return;
    setBusy(true);
    try {
      const json = yXmlFragmentToProsemirrorJSON(link.doc.getXmlFragment("default")) as DocNode;
      await booksCreateFrom(title, share.host ?? "", json);
      notify(`Kept a copy in your books: “${title}”.`);
    } catch (e) {
      notify(`Couldn't keep a copy: ${errMsg(e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page books-page book-open guest">
      <div className="page-head book-head">
        <div>
          <h1>{waiting ? "Joining…" : title}</h1>
          <p className="sub">
            {waiting
              ? `Waiting for ${share.host ?? "the sharer"} to let you in.`
              : `Co-writing with ${share.host} · you can ${share.role === "write" ? "write" : "read"} · ${n(words)} words`}
          </p>
        </div>
        <div className="row-actions">
          {!waiting && (
            <button className="btn" onClick={keepCopy} disabled={busy || !synced}>
              Keep a copy
            </button>
          )}
          <button className="btn danger" onClick={props.onLeave}>
            {waiting ? "Cancel" : "Leave"}
          </button>
        </div>
      </div>
      {waiting ? (
        <section className="card empty">
          <strong>Asked to join</strong>
          <p>{share.host ?? "The sharer"} sees your name and chooses whether you can write or only read.</p>
        </section>
      ) : !synced || !link ? (
        <p className="sub">Getting the chapter…</p>
      ) : (
        <div className="book-layout">
          <section className="book-main">
            {share.role === "read" && <div className="share-requests">You can read along. {share.host} can let you write.</div>}
            <BookEditor
              doc={link.doc}
              awareness={link.awareness}
              user={user}
              editable={share.role === "write"}
              placeholder=""
              prefs={prefs}
              check={checkSettings}
              onIgnore={(key) => setCheck({ ...check, ignore: [...new Set([...check.ignore, key])] })}
              onChange={(_j, w) => setWords(w)}
              onFound={setFound}
              onReady={setEditor}
              label={`Shared chapter: ${title}`}
            />
            <div className="book-status">
              <span>The chapter is saved on {share.host}'s PC. Keep a copy to have it in your books too.</span>
            </div>
          </section>
          {share.role === "write" && (
            <CheckPanel found={found} editor={editor} check={check} setCheck={setCheck} onIgnore={(key) => setCheck({ ...check, ignore: [...new Set([...check.ignore, key])] })} />
          )}
        </div>
      )}
    </div>
  );
}
