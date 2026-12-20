// Print a book, or save it as a PDF with Windows' "Microsoft Print to PDF".
import { booksChapter } from "../api";
import type { BookView } from "../types";
import { chapterHTML } from "./Editor";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

const CSS = `
@page { margin: 2.5cm 2.2cm; }
html { font-family: "EB Garamond", Georgia, "Times New Roman", serif; font-size: 12pt; line-height: 1.6; color: #111; background: #fff; }
body { margin: 0; }
.title-page { height: 85vh; display: flex; flex-direction: column; justify-content: center; text-align: center; break-after: page; }
.title-page h1 { font-size: 28pt; font-weight: 600; margin: 0 0 12pt; }
.title-page p { font-size: 14pt; margin: 0; }
.chapter { break-before: page; }
.chapter > h1.ch { font-size: 18pt; text-align: center; font-weight: 600; margin: 3cm 0 1.2cm; }
.chapter h1 { font-size: 15pt; } .chapter h2 { font-size: 13.5pt; } .chapter h3 { font-size: 12pt; }
p { margin: 0; text-indent: 1.5em; orphans: 2; widows: 2; }
h1 + p, h2 + p, h3 + p, hr + p, blockquote p, li p { text-indent: 0; }
blockquote { margin: 0.6em 2em; font-style: italic; }
hr { border: 0; text-align: center; margin: 1em 0; }
hr::after { content: "*   *   *"; white-space: pre; }
`;

export async function printBook(book: BookView): Promise<void> {
  const chapters = await Promise.all(book.chapters.map((c) => booksChapter(book.id, c.id)));
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(book.title)}</title><style>${CSS}</style></head><body>
<section class="title-page"><h1>${esc(book.title)}</h1>${book.author.trim() ? `<p>by ${esc(book.author.trim())}</p>` : ""}</section>
${chapters.map((c) => `<section class="chapter"><h1 class="ch">${esc(c.title)}</h1>${chapterHTML(c.content)}</section>`).join("\n")}
</body></html>`;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const w = frame.contentWindow;
  const d = frame.contentDocument;
  if (!w || !d) {
    frame.remove();
    throw new Error("Printing isn't available here.");
  }
  d.open();
  d.write(html);
  d.close();
  await new Promise((r) => setTimeout(r, 150));
  w.focus();
  w.print();
  setTimeout(() => frame.remove(), 60_000);
}
