// Books in the browser preview: sample books kept in memory, following the
// same rules as the Rust core (books/mod.rs). The sample story is original,
// written for Kakusei, with a few slips left in for the checker to find.
import type {
  BookFormat,
  BookGoal,
  BookImported,
  BookLibrary,
  BookNote,
  BookSummary,
  BookView,
  ChapterDoc,
  ChapterInfo,
  ChapterSaved,
  ChapterStatus,
  DocNode,
  NoteKind,
  VersionInfo,
} from "../types";
import { countWords } from "../writing/check";
import { canon } from "./canon";

interface StoredChapter extends ChapterInfo {
  content: DocNode;
  created: number;
}

interface Stored {
  id: string;
  title: string;
  author: string;
  created: number;
  updated: number;
  chapters: StoredChapter[];
  trash: StoredChapter[];
  notes: BookNote[];
  goal: BookGoal;
  days: Record<string, number>;
  deleted: number | null;
}

interface StoredVersion extends VersionInfo {
  content: DocNode;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nowSecs = () => Math.floor(Date.now() / 1000);
const AUTO_VERSION_EVERY = 15 * 60;
const VERSIONS_KEPT = 50;
const MAX_TITLE = 200;

let n = 0;
const newId = () => {
  n += 1;
  return (Date.now().toString(16) + n.toString(16).padStart(4, "0") + "a1b2c3d4e5f60718293a4b5c").slice(0, 32);
};

const dayNum = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
const dayFrom = (x: number) => new Date(x * 86_400_000).toISOString().slice(0, 10);
const prevDay = (d: string) => dayFrom(dayNum(d) - 1);

// ---------------------------------------------------------------- building text

type Part = string | { t: string; m: ("bold" | "italic" | "underline" | "strike")[] };

// The sample is typed the way the editor's smart typing leaves it: curly apostrophes.
const curly = (t: string) => t.replace(/'/g, "\u2019");

function runs(parts: Part[]): DocNode[] {
  return parts
    .map((p) => (typeof p === "string" ? { t: curly(p), m: [] } : { ...p, t: curly(p.t) }))
    .filter((p) => p.t)
    .map((p) => (p.m.length ? { type: "text", text: p.t, marks: p.m.map((type) => ({ type })) } : { type: "text", text: p.t }));
}

const para = (...parts: Part[]): DocNode => ({ type: "paragraph", content: runs(parts) });
const heading = (level: number, text: string): DocNode => ({ type: "heading", attrs: { level }, content: runs([text]) });
const rule = (): DocNode => ({ type: "horizontalRule" });
const doc = (...blocks: DocNode[]): DocNode => ({ type: "doc", content: blocks.length ? blocks : [{ type: "paragraph" }] });
const i = (t: string): Part => ({ t, m: ["italic"] });

function textOf(node: DocNode): string {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  const inner = (node.content ?? []).map(textOf);
  const block = ["doc", "blockquote", "bulletList", "orderedList", "listItem"].includes(node.type);
  return block ? inner.join("\n") : inner.join("");
}

const wordsIn = (content: DocNode) => countWords(textOf(content));

const CH1 = doc(
  para(
    "The last ferry out of Corran Quay left at a quarter past nine, and Ines Mareau had watched it go every night for eleven years. She knew its horn the way other people knew a kettle: one long note for ",
    i("all aboard"),
    ", two short ones for ",
    i("we're off"),
    ".",
  ),
  para("Tonight it gave three."),
  para(
    "She set down the lamp oil and stood very still at the top of the tower. Three meant someone had been left on the pier. In eleven years she had heard it only once before, the winter her brother didn't come home.",
  ),
  para("“Stay here,” she told the cat, who had no intention of going anywhere. Then she took the stairs two at a time."),
  para(
    "The quay was empty except for a boy in a coat too big for him, holding a lantern that wasn't lit. He looked about ten. He looked like he had been waiting alot longer than one ferry.",
  ),
  para("“You missed it,” Ines said."),
  para("“I didn't miss it.” He held the dark lantern out to her with both hands. “I was told to give you this.  They said you could of lit it.”"),
  rule(),
  para(
    "Later she would tell herself she should have asked who ",
    i("they"),
    " were. At the time, all she could think was that the lantern was warm, and it had no wick at all.",
  ),
);

const CH2 = doc(
  para(
    "Morning came in grey and sideways, the way it does on the coast in October. Ines found the boy asleep in the chair by the stove, the lantern in his lap, and decided that breakfast was a question for later.",
  ),
  para(
    "She climbed to the lamp room instead. The great lens turned on its bed of brass, catching what little light there was and folding it into something useful. Salt had dried on the outer glass overnight, a fine white lace she would have to scrape off by noon.",
  ),
  para("“Does it ever stop?” the boy asked from the doorway. She hadn't heard him on the stairs."),
  para("“Not while I'm here.”"),
  para("He considered that. “What happens when you're not?”"),
  para("It was, Ines thought, a very good question, and nobody had asked it in eleven years."),
);

const CH3 = doc(para("The tide went out further than it should have that afternoon. Far enough to show the old causeway, and the things the sea had been keeping on it."));

const STORY = doc(
  para(
    "The night bus had no number on the front, only a word nobody could read. Mara caught it anyway, because it was raining, and because the driver smiled like he'd been expecting her.",
  ),
  para("There were four other passengers. Each of them was holding a ticket for a stop she'd never heard of."),
);

const OLD = doc(heading(2, "Outline"), para("Act one: the quay. Act two: the causeway. Act three: who lights the lantern."));

function chapter(title: string, content: DocNode, status: ChapterStatus, synopsis: string, updated: number): StoredChapter {
  return { id: newId(), title, synopsis, status, content, words: wordsIn(content), created: updated - 86_400 * 20, updated, deleted: null };
}

let books: Stored[] | null = null;
const versions = new Map<string, StoredVersion[]>();

function sample(today: string): Stored[] {
  const now = nowSecs();
  const days: Record<string, number> = {};
  // A writing run of five days, a gap, and older work.
  const history = [312, 640, 455, 520, 280, 0, 0, 710, 390, 0, 260, 480];
  let d = today;
  for (const w of history) {
    if (w) days[d] = w;
    d = prevDay(d);
  }
  const c1 = chapter("The Last Ferry", CH1, "revised", "Ines hears the ferry sound three times and finds a boy on the quay with an unlit lantern.", now - 3600 * 2);
  const c2 = chapter("Salt on the Glass", CH2, "draft", "Morning in the lighthouse. The boy asks what happens when Ines isn't there.", now - 3600 * 26);
  const c3 = chapter("What the Tide Kept", CH3, "draft", "", now - 3600 * 50);
  const lantern: Stored = {
    id: "4c616e7465726e4b65657065720001aa",
    title: "The Lantern Keeper",
    author: "R. Vale",
    created: now - 86_400 * 40,
    updated: now - 3600 * 2,
    chapters: [c1, c2, c3],
    trash: [],
    notes: [
      { id: newId(), kind: "character", title: "Ines Mareau", body: "Keeper of the Corran light, 38. Lost her brother to the sea eleven winters ago. Practical, dry, talks to the cat more than to people.", updated: now - 86_400 * 3 },
      { id: newId(), kind: "character", title: "The boy", body: "About ten. Coat too big for him. Won't say his name yet (chapter 4?).", updated: now - 86_400 * 2 },
      { id: newId(), kind: "place", title: "Corran Quay", body: "Small harbour town. One ferry a night, at 9:15. The lighthouse stands at the end of the north pier; 112 steps.", updated: now - 86_400 * 6 },
      { id: newId(), kind: "research", title: "Lighthouse lenses", body: "The big lens turns on a bed of brass rollers or a bath of mercury. Keepers cleaned salt off the outer glass most mornings.", updated: now - 86_400 * 9 },
    ],
    goal: { dailyWords: 500, targetWords: 70_000, deadline: dayFrom(dayNum(today) + 160) },
    days,
    deleted: null,
  };
  versions.set(`${lantern.id}/${c1.id}`, [
    { at: now - 86_400 * 5, label: "First full draft", words: c1.words - 60, content: CH1 },
    { at: now - 86_400 * 2, label: "", words: c1.words - 12, content: CH1 },
  ]);
  const small: Stored = {
    id: "536d616c6c486f7572730000000002bb",
    title: "Small Hours",
    author: "R. Vale",
    created: now - 86_400 * 90,
    updated: now - 86_400 * 8,
    chapters: [chapter("Night Bus", STORY, "draft", "Short story.", now - 86_400 * 8)],
    trash: [],
    notes: [],
    goal: { dailyWords: 0, targetWords: 0, deadline: "" },
    days: { [dayFrom(dayNum(today) - 8)]: 64 },
    deleted: null,
  };
  const old: Stored = {
    id: "4f6c644f75746c696e650000000003cc",
    title: "Old outline",
    author: "",
    created: now - 86_400 * 200,
    updated: now - 86_400 * 4,
    chapters: [chapter("Notes", OLD, "draft", "", now - 86_400 * 100)],
    trash: [],
    notes: [],
    goal: { dailyWords: 0, targetWords: 0, deadline: "" },
    days: {},
    deleted: now - 86_400 * 4,
  };
  return [lantern, small, old];
}

const emptyLibrary = typeof location !== "undefined" && new URLSearchParams(location.search).get("books") === "empty";

function all(today: string): Stored[] {
  if (!books) books = emptyLibrary ? [] : sample(today);
  return books;
}

function find(id: string, today = dayFrom(Math.floor(Date.now() / 86_400_000))): Stored {
  const b = all(today).find((x) => x.id === id);
  if (!b) throw "That book doesn't exist.";
  return b;
}

function live(id: string): Stored {
  const b = find(id);
  if (b.deleted) throw "That book is in Trash. Restore it to change it.";
  return b;
}

function streak(days: Record<string, number>, today: string): number {
  let d = today;
  if ((days[d] ?? 0) <= 0) d = prevDay(d);
  let k = 0;
  while ((days[d] ?? 0) > 0) {
    k += 1;
    d = prevDay(d);
  }
  return k;
}

const total = (b: Stored) => b.chapters.reduce((s, c) => s + c.words, 0);
const info = ({ content: _c, created: _cr, ...c }: StoredChapter): ChapterInfo => ({ ...c });
const summary = (b: Stored): BookSummary => ({ id: b.id, title: b.title, author: b.author, words: total(b), chapters: b.chapters.length, updated: b.updated, deleted: b.deleted });

function view(b: Stored, today: string): BookView {
  const days: { day: string; words: number }[] = [];
  let d = today;
  for (let k = 0; k < 30; k++) {
    days.push({ day: d, words: b.days[d] ?? 0 });
    d = prevDay(d);
  }
  days.reverse();
  return {
    id: b.id,
    title: b.title,
    author: b.author,
    created: b.created,
    updated: b.updated,
    words: total(b),
    chapters: b.chapters.map(info),
    trash: b.trash.map(info),
    notes: b.notes.map((x) => ({ ...x })),
    goal: { ...b.goal },
    today: b.days[today] ?? 0,
    streak: streak(b.days, today),
    days,
  };
}

function cleanLine(s: string, what: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  if ([...t].length > MAX_TITLE) throw `The ${what} is too long (${MAX_TITLE} characters at most).`;
  return t;
}

function chapterOf(b: Stored, id: string): StoredChapter {
  const c = b.chapters.find((x) => x.id === id) ?? b.trash.find((x) => x.id === id);
  if (!c) throw "That chapter doesn't exist.";
  return c;
}

// ---------------------------------------------------------------- the library

export async function booksLibrary(day: string): Promise<BookLibrary> {
  await wait(120);
  const list = all(day);
  const days: Record<string, number> = {};
  for (const b of list) for (const [d, w] of Object.entries(b.days)) days[d] = (days[d] ?? 0) + w;
  const shelf = list.filter((b) => !b.deleted).map(summary).sort((a, b) => b.updated - a.updated);
  return {
    books: shelf,
    trash: list.filter((b) => b.deleted).map(summary).sort((a, b) => (b.deleted ?? 0) - (a.deleted ?? 0)),
    today: days[day] ?? 0,
    streak: streak(days, day),
    totalWords: shelf.reduce((s, b) => s + b.words, 0),
  };
}

export async function booksCreate(title: string, author: string, day: string): Promise<BookView> {
  await wait(150);
  const t = cleanLine(title, "title");
  const now = nowSecs();
  const b: Stored = {
    id: newId(),
    title: t || "Untitled book",
    author: cleanLine(author, "author's name"),
    created: now,
    updated: now,
    chapters: [chapter("Chapter 1", doc(), "draft", "", now)],
    trash: [],
    notes: [],
    goal: { dailyWords: 0, targetWords: 0, deadline: "" },
    days: {},
    deleted: null,
  };
  all(day).push(b);
  return view(b, day);
}

export async function booksOpen(id: string, day: string): Promise<BookView> {
  await wait(80);
  const b = find(id, day);
  if (b.deleted) throw "That book is in Trash. Restore it to open it.";
  return view(b, day);
}

function change<T>(id: string, day: string, f: (b: Stored) => T): [T, BookView] {
  const b = live(id);
  const out = f(b);
  b.updated = nowSecs();
  return [out, view(b, day)];
}

export async function booksUpdate(id: string, title: string, author: string, goal: BookGoal, day: string): Promise<BookView> {
  await wait(100);
  return change(id, day, (b) => {
    b.title = cleanLine(title, "title") || "Untitled book";
    b.author = cleanLine(author, "author's name");
    b.goal = { dailyWords: Math.max(0, Math.round(goal.dailyWords)), targetWords: Math.max(0, Math.round(goal.targetWords)), deadline: goal.deadline };
  })[1];
}

export async function booksDelete(id: string, day: string): Promise<BookLibrary> {
  live(id).deleted = nowSecs();
  return booksLibrary(day);
}

export async function booksRestore(id: string, day: string): Promise<BookLibrary> {
  find(id, day).deleted = null;
  return booksLibrary(day);
}

export async function booksPurge(id: string, day: string): Promise<BookLibrary> {
  const b = find(id, day);
  if (!b.deleted) throw "Move the book to Trash first.";
  books = all(day).filter((x) => x !== b);
  return booksLibrary(day);
}

// ---------------------------------------------------------------- chapters

export async function booksChapter(id: string, chapterId: string): Promise<ChapterDoc> {
  await wait(60);
  const c = chapterOf(find(id), chapterId);
  return { id: c.id, title: c.title, content: structuredClone(c.content), words: c.words, updated: c.updated };
}

export async function booksAddChapter(id: string, title: string, after: string | null, day: string): Promise<{ id: string; book: BookView }> {
  await wait(100);
  const [cid, book] = change(id, day, (b) => {
    const t = cleanLine(title, "chapter title") || `Chapter ${b.chapters.length + 1}`;
    const c = chapter(t, doc(), "draft", "", nowSecs());
    const at = after ? b.chapters.findIndex((x) => x.id === after) + 1 : b.chapters.length;
    b.chapters.splice(at > 0 ? at : b.chapters.length, 0, c);
    return c.id;
  });
  return { id: cid, book };
}

export async function booksSaveChapter(id: string, chapterId: string, content: DocNode, day: string): Promise<ChapterSaved> {
  await wait(60);
  const b = live(id);
  const c = chapterOf(b, chapterId);
  const words = wordsIn(content);
  if (canon(c.content) === canon(content)) {
    return { words, bookWords: total(b), today: b.days[day] ?? 0, updated: b.updated, versioned: false };
  }
  const now = nowSecs();
  const before = c.words;
  const old = c.content;
  c.content = structuredClone(content);
  c.words = words;
  c.updated = now;
  b.days[day] = (b.days[day] ?? 0) + (words - before);
  b.updated = now;
  const key = `${b.id}/${c.id}`;
  const list = versions.get(key) ?? [];
  const last = list[list.length - 1];
  const versioned = (!last || now - last.at >= AUTO_VERSION_EVERY) && before > 0;
  if (versioned) {
    list.push({ at: now, label: "", words: before, content: old });
    keep(list);
    versions.set(key, list);
  }
  return { words, bookWords: total(b), today: b.days[day], updated: now, versioned };
}

export async function booksUpdateChapter(id: string, chapterId: string, title: string, synopsis: string, status: ChapterStatus, day: string): Promise<BookView> {
  await wait(80);
  return change(id, day, (b) => {
    const c = chapterOf(b, chapterId);
    c.title = cleanLine(title, "chapter title") || "Untitled chapter";
    c.synopsis = synopsis.slice(0, 2000);
    c.status = status;
  })[1];
}

export async function booksMoveChapter(id: string, chapterId: string, to: number, day: string): Promise<BookView> {
  await wait(60);
  return change(id, day, (b) => {
    const from = b.chapters.findIndex((x) => x.id === chapterId);
    if (from < 0) throw "That chapter doesn't exist.";
    const [c] = b.chapters.splice(from, 1);
    b.chapters.splice(Math.min(to, b.chapters.length), 0, c);
  })[1];
}

export async function booksDeleteChapter(id: string, chapterId: string, day: string): Promise<BookView> {
  await wait(80);
  return change(id, day, (b) => {
    const at = b.chapters.findIndex((x) => x.id === chapterId);
    if (at < 0) throw "That chapter doesn't exist.";
    if (b.chapters.length === 1) throw "A book needs at least one chapter. Add another before deleting this one.";
    const [c] = b.chapters.splice(at, 1);
    c.deleted = nowSecs();
    b.trash.unshift(c);
  })[1];
}

export async function booksRestoreChapter(id: string, chapterId: string, day: string): Promise<BookView> {
  await wait(80);
  return change(id, day, (b) => {
    const at = b.trash.findIndex((x) => x.id === chapterId);
    if (at < 0) throw "That chapter isn't in Trash.";
    const [c] = b.trash.splice(at, 1);
    c.deleted = null;
    b.chapters.push(c);
  })[1];
}

// ---------------------------------------------------------------- notes

export async function booksSaveNote(id: string, note: string | null, kind: NoteKind, title: string, body: string, day: string): Promise<{ id: string; book: BookView }> {
  await wait(80);
  const [nid, book] = change(id, day, (b) => {
    const t = cleanLine(title, "note's name") || "Untitled";
    const now = nowSecs();
    if (note) {
      const x = b.notes.find((y) => y.id === note);
      if (!x) throw "That note doesn't exist.";
      Object.assign(x, { kind, title: t, body, updated: now });
      return note;
    }
    const x: BookNote = { id: newId(), kind, title: t, body, updated: now };
    b.notes.push(x);
    return x.id;
  });
  return { id: nid, book };
}

export async function booksDeleteNote(id: string, note: string, day: string): Promise<BookView> {
  await wait(60);
  return change(id, day, (b) => {
    const at = b.notes.findIndex((x) => x.id === note);
    if (at < 0) throw "That note doesn't exist.";
    b.notes.splice(at, 1);
  })[1];
}

// ---------------------------------------------------------------- versions

function keep(list: StoredVersion[]) {
  while (list.length > VERSIONS_KEPT) {
    const at = list.findIndex((x) => !x.label);
    list.splice(at < 0 ? 0 : at, 1);
  }
}

export async function booksVersions(id: string, chapterId: string): Promise<VersionInfo[]> {
  await wait(80);
  chapterOf(find(id), chapterId);
  return (versions.get(`${id}/${chapterId}`) ?? []).map(({ at, label, words }) => ({ at, label, words })).reverse();
}

export async function booksSaveVersion(id: string, chapterId: string, label: string): Promise<VersionInfo[]> {
  const c = chapterOf(find(id), chapterId);
  const key = `${id}/${chapterId}`;
  const list = versions.get(key) ?? [];
  const at = Math.max(nowSecs(), (list[list.length - 1]?.at ?? 0) + 1);
  list.push({ at, label: cleanLine(label, "version's name").slice(0, 80) || "Saved by hand", words: c.words, content: structuredClone(c.content) });
  keep(list);
  versions.set(key, list);
  return booksVersions(id, chapterId);
}

export async function booksVersion(id: string, chapterId: string, at: number): Promise<DocNode> {
  await wait(60);
  const v = (versions.get(`${id}/${chapterId}`) ?? []).find((x) => x.at === at);
  if (!v) throw "That version doesn't exist.";
  return structuredClone(v.content);
}

export async function booksRestoreVersion(id: string, chapterId: string, at: number, _day: string): Promise<ChapterDoc> {
  await wait(100);
  const b = find(id);
  const key = `${id}/${chapterId}`;
  const list = versions.get(key) ?? [];
  const old = list.find((x) => x.at === at);
  if (!old) throw "That version doesn't exist.";
  const c = chapterOf(b, chapterId);
  const now = Math.max(nowSecs(), (list[list.length - 1]?.at ?? 0) + 1);
  list.push({ at: now, label: "Before restoring", words: c.words, content: c.content });
  keep(list);
  versions.set(key, list);
  c.content = structuredClone(old.content);
  c.words = old.words;
  c.updated = now;
  b.updated = now;
  return { id: c.id, title: c.title, content: structuredClone(c.content), words: c.words, updated: c.updated };
}

export async function booksCreateFrom(title: string, author: string, content: DocNode, day: string): Promise<BookView> {
  const v = await booksCreate(title, author, day);
  const b = live(v.id);
  b.chapters = [chapter(cleanLine(title, "title") || "Chapter 1", structuredClone(content), "draft", "", nowSecs())];
  return view(b, day);
}

// ---------------------------------------------------------------- files

const EXT: Record<BookFormat, string> = { docx: "docx", epub: "epub", html: "html", md: "md", txt: "txt" };

/** Like the Rust side's file_name: what the save box suggests. */
export function bookFileName(title: string, f: BookFormat): string {
  const clean = title
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 80);
  return `${clean || "Untitled"}.${EXT[f]}`;
}

export async function booksExport(id: string, format: BookFormat): Promise<string | null> {
  await wait(500);
  return bookFileName(find(id).title, format);
}

/** The preview has no files to pick: it imports a short sample manuscript. */
export async function booksImport(id: string | null, day: string): Promise<BookImported | null> {
  await wait(600);
  const now = nowSecs();
  const chapters = [
    chapter("Arrival", doc(para("The train was late, which suited Tomas fine. Late trains have fewer people waiting for them.")), "draft", "", now),
    chapter("The Lodging House", doc(para("Mrs. Adair kept the keys on a ring as wide as a dinner plate, and she knew every one by its sound.")), "draft", "", now),
  ];
  const words = chapters.reduce((s, c) => s + c.words, 0);
  if (id) {
    const [, book] = change(id, day, (b) => {
      b.chapters.push(...chapters);
    });
    return { book, chapters: chapters.length, words };
  }
  const v = await booksCreate("The Lodging House", "", day);
  const b = live(v.id);
  b.chapters = chapters;
  return { book: view(b, day), chapters: chapters.length, words };
}

// Co-writing in the preview lives in its own file.
export { onShareDemo, shareHost, shareJoin, shareNearby, shareRemove, shareSend, shareSetRole, shareStatus, shareStop } from "./demoPeer";

/** Words written each day across the sample books, for the calendar (days from..=to with any). */
export function demoWordsByDay(from: string, to: string): { day: string; words: number }[] {
  const today = dayFrom(Math.floor(Date.now() / 86_400_000));
  const days: Record<string, number> = {};
  for (const b of all(today)) for (const [d, w] of Object.entries(b.days)) if (d >= from && d <= to) days[d] = (days[d] ?? 0) + w;
  return Object.entries(days)
    .filter(([, w]) => w > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, words]) => ({ day, words }));
}
