//! Bringing writing in from a file: plain text, Markdown or a Word document.
//! Chapter headings start new chapters; everything else becomes paragraphs.

use super::doc::{push_run, Align, Block, Run};
use super::zip;

/// The most a file to import may be.
pub const MAX_FILE: usize = 32 * 1024 * 1024;

pub struct Imported {
    /// A title the file gives itself (a Markdown title, say), if any.
    pub title: Option<String>,
    pub chapters: Vec<(String, Vec<Block>)>,
}

pub fn import(name: &str, bytes: &[u8]) -> Result<Imported, String> {
    if bytes.len() > MAX_FILE {
        return Err("That file is too big to import (the most is 32 MB).".into());
    }
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    let stem = name.rsplit_once('.').map(|(s, _)| s).unwrap_or(name);
    let stem = stem.rsplit(['/', '\\']).next().unwrap_or(stem).trim();
    let fallback = if stem.is_empty() { "Chapter 1".to_string() } else { stem.chars().take(200).collect() };
    let mut out = match ext.as_str() {
        "txt" | "text" => text(&decode(bytes), &fallback),
        "md" | "markdown" => markdown(&decode(bytes), &fallback),
        "docx" => word(bytes, &fallback)?,
        _ => return Err("Kakusei can import .txt, .md and .docx files.".into()),
    };
    out.chapters.retain(|(t, b)| !b.is_empty() || !t.is_empty());
    if out.chapters.is_empty() {
        return Err("There's no writing in that file.".into());
    }
    Ok(out)
}

/// Text in UTF-8 or UTF-16 (with its mark), with line endings made `\n`.
fn decode(bytes: &[u8]) -> String {
    let s = if let Some(rest) = bytes.strip_prefix(&[0xff, 0xfe]) {
        String::from_utf16_lossy(&rest.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect::<Vec<_>>())
    } else if let Some(rest) = bytes.strip_prefix(&[0xfe, 0xff]) {
        String::from_utf16_lossy(&rest.chunks_exact(2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect::<Vec<_>>())
    } else {
        String::from_utf8_lossy(bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(bytes)).into_owned()
    };
    s.replace("\r\n", "\n").replace('\r', "\n")
}

/// "Chapter 3", "CHAPTER THREE: The Road", "Part II", "Prologue", "Epilogue".
fn is_chapter_heading(line: &str) -> bool {
    let t = line.trim();
    if t.is_empty() || t.chars().count() > 80 || t.ends_with(['.', ',', ';']) {
        return false;
    }
    let mut words = t.split_whitespace().map(|w| w.trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase());
    let first = words.next().unwrap_or_default();
    match first.as_str() {
        "prologue" | "epilogue" | "interlude" | "afterword" | "foreword" => t.chars().count() <= 60,
        "chapter" | "part" => match words.next() {
            None => true,
            Some(n) => {
                const NUMBERS: [&str; 30] = [
                    "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
                    "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety", "hundred",
                    "first", "last",
                ];
                n.chars().all(|c| c.is_ascii_digit())
                    || (!n.is_empty() && n.chars().all(|c| "ivxlcdm".contains(c)))
                    || NUMBERS.iter().any(|w| n.starts_with(w))
            }
        },
        _ => false,
    }
}

/// A line of only `*`, `#`, `~`, `-` or `_` (at least three, spaces allowed).
fn is_scene_break(line: &str) -> bool {
    let t: String = line.chars().filter(|c| !c.is_whitespace()).collect();
    (t.chars().count() >= 3 && t.chars().all(|c| "*#~-_\u{2022}".contains(c))) || t == "#"
}

struct Chapters {
    title: Option<String>,
    list: Vec<(String, Vec<Block>)>,
    fallback: String,
}

impl Chapters {
    fn new(fallback: &str) -> Chapters {
        Chapters { title: None, list: Vec::new(), fallback: fallback.to_string() }
    }

    fn start(&mut self, title: &str) {
        self.list.push((title.trim().chars().take(200).collect(), Vec::new()));
    }

    fn push(&mut self, b: Block) {
        if self.list.is_empty() {
            let f = self.fallback.clone();
            self.start(&f);
        }
        if let Some((_, blocks)) = self.list.last_mut() {
            blocks.push(b);
        }
    }

    fn done(self) -> Imported {
        Imported { title: self.title, chapters: self.list }
    }
}

// ---------------------------------------------------------------- plain text

fn text(s: &str, fallback: &str) -> Imported {
    let mut ch = Chapters::new(fallback);
    // With blank lines between paragraphs, lines inside one are wrapped text;
    // without any, every line is its own paragraph.
    let blank_separated = s.lines().any(|l| l.trim().is_empty()) && s.lines().filter(|l| !l.trim().is_empty()).count() > 1;
    let mut para: Vec<&str> = Vec::new();
    let flush = |para: &mut Vec<&str>, ch: &mut Chapters| {
        if !para.is_empty() {
            let t = para.iter().map(|l| l.trim()).collect::<Vec<_>>().join(" ");
            ch.push(Block::para(&t));
            para.clear();
        }
    };
    for line in s.lines() {
        if line.trim().is_empty() {
            flush(&mut para, &mut ch);
        } else if is_chapter_heading(line) {
            flush(&mut para, &mut ch);
            ch.start(line);
        } else if is_scene_break(line) {
            flush(&mut para, &mut ch);
            ch.push(Block::SceneBreak);
        } else {
            para.push(line);
            if !blank_separated {
                flush(&mut para, &mut ch);
            }
        }
    }
    flush(&mut para, &mut ch);
    ch.done()
}

// ---------------------------------------------------------------- Markdown

fn heading_level(line: &str) -> Option<(usize, &str)> {
    let t = line.trim_start();
    let n = t.chars().take_while(|c| *c == '#').count();
    if (1..=6).contains(&n) && t[n..].starts_with(' ') {
        Some((n, t[n..].trim().trim_end_matches('#').trim()))
    } else {
        None
    }
}

fn list_marker(line: &str) -> Option<(Option<u32>, &str)> {
    let t = line.trim_start();
    for m in ["- ", "* ", "+ "] {
        if let Some(rest) = t.strip_prefix(m) {
            return Some((None, rest));
        }
    }
    let digits: String = t.chars().take_while(char::is_ascii_digit).collect();
    if !digits.is_empty() && digits.len() <= 9 {
        if let Some(rest) = t[digits.len()..].strip_prefix(". ").or_else(|| t[digits.len()..].strip_prefix(") ")) {
            return Some((digits.parse().ok(), rest));
        }
    }
    None
}

fn markdown(s: &str, fallback: &str) -> Imported {
    let lines: Vec<&str> = s.lines().collect();
    // Chapters are the smallest heading level used more than once (or used at all).
    let levels: Vec<usize> = lines.iter().filter_map(|l| heading_level(l).map(|(n, _)| n)).collect();
    let used_twice = (1..=6).find(|n| levels.iter().filter(|l| *l == n).count() > 1);
    let chapter_level = used_twice.or_else(|| levels.iter().min().copied()).unwrap_or(0);

    let mut ch = Chapters::new(fallback);
    let mut para: Vec<String> = Vec::new();
    let mut quote: Vec<String> = Vec::new();
    let mut list: Option<(Option<u32>, Vec<Vec<Block>>)> = None;

    fn flush(para: &mut Vec<String>, quote: &mut Vec<String>, list: &mut Option<(Option<u32>, Vec<Vec<Block>>)>, ch: &mut Chapters) {
        if !para.is_empty() {
            ch.push(Block::Para { align: Align::Left, runs: md_inline(&para.join("\n")) });
            para.clear();
        }
        if !quote.is_empty() {
            let inner = markdown(&quote.join("\n"), "");
            let blocks: Vec<Block> = inner.chapters.into_iter().flat_map(|(t, b)| {
                let mut v = Vec::new();
                if !t.is_empty() {
                    v.push(Block::para(&t));
                }
                v.extend(b);
                v
            }).collect();
            ch.push(Block::Quote(blocks));
            quote.clear();
        }
        if let Some((start, items)) = list.take() {
            ch.push(match start {
                Some(s) => Block::Numbered { start: s.max(1), items },
                None => Block::Bullets(items),
            });
        }
    }

    for line in lines {
        let t = line.trim();
        if t.is_empty() {
            flush(&mut para, &mut quote, &mut list, &mut ch);
            continue;
        }
        if let Some(rest) = t.strip_prefix('>') {
            if !para.is_empty() || list.is_some() {
                let mut q = std::mem::take(&mut quote);
                flush(&mut para, &mut q, &mut list, &mut ch);
            }
            quote.push(rest.strip_prefix(' ').unwrap_or(rest).to_string());
            continue;
        }
        if !quote.is_empty() {
            flush(&mut para, &mut quote, &mut list, &mut ch);
        }
        if let Some((n, title)) = heading_level(t) {
            flush(&mut para, &mut quote, &mut list, &mut ch);
            if n < chapter_level {
                if ch.title.is_none() {
                    ch.title = Some(title.chars().take(200).collect());
                }
            } else if n == chapter_level {
                ch.start(&md_plain(title));
            } else {
                let level = (n - chapter_level).clamp(1, 3) as u8 + 1;
                ch.push(Block::Heading { level: level.min(3), align: Align::Left, runs: md_inline(title) });
            }
            continue;
        }
        if is_scene_break(t) {
            flush(&mut para, &mut quote, &mut list, &mut ch);
            ch.push(Block::SceneBreak);
            continue;
        }
        if let Some((num, rest)) = list_marker(line) {
            if !para.is_empty() {
                let mut p = std::mem::take(&mut para);
                if list.is_none() {
                    flush(&mut p, &mut quote, &mut list, &mut ch);
                } else {
                    para = p;
                }
            }
            if list.as_ref().is_some_and(|(s, _)| s.is_some() != num.is_some()) {
                flush(&mut para, &mut quote, &mut list, &mut ch);
            }
            let entry = list.get_or_insert((num, Vec::new()));
            entry.1.push(vec![Block::Para { align: Align::Left, runs: md_inline(rest) }]);
            continue;
        }
        if let Some((_, items)) = list.as_mut() {
            // A wrapped line of the last item.
            if let Some(Block::Para { runs, .. }) = items.last_mut().and_then(|i| i.last_mut()) {
                push_run(runs, Run::plain(" "));
                for r in md_inline(t) {
                    push_run(runs, r);
                }
                continue;
            }
        }
        para.push(line.to_string());
    }
    flush(&mut para, &mut quote, &mut list, &mut ch);
    ch.done()
}

/// A heading's text without its Markdown marks.
fn md_plain(s: &str) -> String {
    md_inline(s).iter().map(|r| r.text.as_str()).collect::<String>().replace('\n', " ")
}

/// Bold, italic, strikethrough and underline in a paragraph's Markdown.
/// Wrapped lines join with a space; a line ending in two spaces or `\` breaks.
fn md_inline(s: &str) -> Vec<Run> {
    let mut joined = String::new();
    let lines: Vec<&str> = s.lines().collect();
    for (i, l) in lines.iter().enumerate() {
        let last = i + 1 == lines.len();
        if !last && (l.ends_with("  ") || l.ends_with('\\')) {
            joined.push_str(l.trim_end().trim_end_matches('\\'));
            joined.push('\n');
        } else {
            joined.push_str(l.trim());
            if !last {
                joined.push(' ');
            }
        }
    }
    let chars: Vec<char> = joined.trim().chars().collect();
    let mut runs = Vec::new();
    let (mut bold, mut italic, mut strike, mut underline) = (false, false, false, false);
    let mut cur = String::new();
    let mut i = 0;
    let emit = |cur: &mut String, runs: &mut Vec<Run>, b: bool, it: bool, st: bool, u: bool| {
        if !cur.is_empty() {
            push_run(runs, Run { text: std::mem::take(cur), bold: b, italic: it, strike: st, underline: u });
        }
    };
    while i < chars.len() {
        let c = chars[i];
        let next = chars.get(i + 1).copied();
        let rest: String = chars[i..chars.len().min(i + 4)].iter().collect();
        if c == '\\' && next.is_some_and(|n| n.is_ascii_punctuation()) {
            cur.push(next.unwrap_or(c));
            i += 2;
            continue;
        }
        if c == '\n' {
            emit(&mut cur, &mut runs, bold, italic, strike, underline);
            push_run(&mut runs, Run::plain("\n"));
            i += 1;
            continue;
        }
        if (c == '*' || c == '_') && next == Some(c) {
            emit(&mut cur, &mut runs, bold, italic, strike, underline);
            bold = !bold;
            i += 2;
            continue;
        }
        let word_inside = c == '_' && i > 0 && chars[i - 1].is_alphanumeric() && next.is_some_and(char::is_alphanumeric);
        if (c == '*' || c == '_') && !word_inside && (italic || next.is_some_and(|n| !n.is_whitespace())) {
            emit(&mut cur, &mut runs, bold, italic, strike, underline);
            italic = !italic;
            i += 1;
            continue;
        }
        if c == '~' && next == Some('~') {
            emit(&mut cur, &mut runs, bold, italic, strike, underline);
            strike = !strike;
            i += 2;
            continue;
        }
        if rest.starts_with("<u>") || rest.starts_with("</u>") {
            emit(&mut cur, &mut runs, bold, italic, strike, underline);
            underline = rest.starts_with("<u>");
            i += if underline { 3 } else { 4 };
            continue;
        }
        cur.push(c);
        i += 1;
    }
    emit(&mut cur, &mut runs, bold, italic, strike, underline);
    runs
}

// ---------------------------------------------------------------- Word

fn attr<'a>(tag: &'a str, name: &str) -> Option<&'a str> {
    let key = format!("{name}=\"");
    let at = tag.find(&key)? + key.len();
    tag[at..].split('"').next()
}

fn unescape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        rest = &rest[at..];
        let Some(end) = rest.find(';').filter(|e| *e <= 10) else {
            out.push('&');
            rest = &rest[1..];
            continue;
        };
        let ent = &rest[1..end];
        let c = match ent {
            "amp" => Some('&'),
            "lt" => Some('<'),
            "gt" => Some('>'),
            "quot" => Some('"'),
            "apos" => Some('\''),
            _ if ent.starts_with("#x") => u32::from_str_radix(&ent[2..], 16).ok().and_then(char::from_u32),
            _ if ent.starts_with('#') => ent[1..].parse().ok().and_then(char::from_u32),
            _ => None,
        };
        match c {
            Some(c) => {
                out.push(c);
                rest = &rest[end + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// Whether a `<w:b/>`-style switch is on: present, and not `w:val="0"` or `"false"`.
fn switch_on(props: &str, tag: &str) -> bool {
    let mut from = 0;
    while let Some(at) = props[from..].find(tag) {
        let start = from + at;
        let after = props[start + tag.len()..].chars().next();
        if matches!(after, Some('/') | Some(' ') | Some('>')) {
            let end = props[start..].find('>').map(|e| start + e).unwrap_or(props.len());
            let t = &props[start..end];
            return !matches!(attr(t, "w:val"), Some("0") | Some("false") | Some("none"));
        }
        from = start + tag.len();
    }
    false
}

fn word(bytes: &[u8], fallback: &str) -> Result<Imported, String> {
    let xml = zip::read(bytes, "word/document.xml")?.ok_or("That isn't a Word document Kakusei can read.")?;
    let xml = String::from_utf8_lossy(&xml);
    let mut ch = Chapters::new(fallback);
    let mut list_open: Option<Vec<Vec<Block>>> = None;
    let mut rest: &str = &xml;
    while let Some(at) = rest.find("<w:p") {
        let after = rest[at + 4..].chars().next();
        if !matches!(after, Some('>') | Some(' ') | Some('/')) {
            rest = &rest[at + 4..];
            continue;
        }
        let tag_end = rest[at..].find('>').map(|e| at + e).unwrap_or(rest.len());
        if rest[..tag_end].ends_with('/') {
            rest = &rest[tag_end..];
            continue;
        }
        let end = rest[at..].find("</w:p>").map(|e| at + e).unwrap_or(rest.len());
        let p = &rest[at..end];
        rest = &rest[(end + 6).min(rest.len())..];

        let props = p.find("<w:pPr>").and_then(|s| p[s..].find("</w:pPr>").map(|e| &p[s..s + e])).unwrap_or("");
        let style = props.find("<w:pStyle").and_then(|s| attr(&props[s..], "w:val")).unwrap_or("Normal").to_string();
        let align = match props.find("<w:jc").and_then(|s| attr(&props[s..], "w:val")) {
            Some("center") => Align::Center,
            Some("right") | Some("end") => Align::Right,
            Some("both") | Some("distribute") => Align::Justify,
            _ => Align::Left,
        };
        let listed = props.contains("<w:numPr>") || style.starts_with("List");

        let mut runs = Vec::new();
        let mut r_rest = p;
        while let Some(rs) = r_rest.find("<w:r") {
            let next = r_rest[rs + 4..].chars().next();
            if !matches!(next, Some('>') | Some(' ')) {
                r_rest = &r_rest[rs + 4..];
                continue;
            }
            let re = r_rest[rs..].find("</w:r>").map(|e| rs + e).unwrap_or(r_rest.len());
            let r = &r_rest[rs..re];
            r_rest = &r_rest[(re + 6).min(r_rest.len())..];
            let rpr = r.find("<w:rPr>").and_then(|s| r[s..].find("</w:rPr>").map(|e| &r[s..s + e])).unwrap_or("");
            let look = Run {
                text: String::new(),
                bold: switch_on(rpr, "<w:b"),
                italic: switch_on(rpr, "<w:i"),
                underline: switch_on(rpr, "<w:u"),
                strike: switch_on(rpr, "<w:strike"),
            };
            // Text, tabs and line breaks, in order.
            let mut t_rest = r;
            while let Some(ts) = t_rest.find('<') {
                let tag_end = t_rest[ts..].find('>').map(|e| ts + e).unwrap_or(t_rest.len() - 1);
                let tag = &t_rest[ts..=tag_end.min(t_rest.len() - 1)];
                if tag.starts_with("<w:t>") || tag.starts_with("<w:t ") {
                    let close = t_rest[tag_end..].find("</w:t>").map(|e| tag_end + e).unwrap_or(t_rest.len());
                    let text = unescape(&t_rest[tag_end + 1..close]);
                    push_run(&mut runs, Run { text, ..look.clone() });
                    t_rest = &t_rest[close..];
                    continue;
                }
                if tag.starts_with("<w:tab") && !tag.starts_with("<w:tabs") {
                    push_run(&mut runs, Run { text: " ".into(), ..look.clone() });
                } else if tag.starts_with("<w:br") && !tag.contains("w:type=\"page\"") {
                    push_run(&mut runs, Run::plain("\n"));
                }
                t_rest = &t_rest[tag_end + 1..];
            }
        }
        // Drop line breaks at the ends.
        while runs.first().is_some_and(Run::is_break) {
            runs.remove(0);
        }
        while runs.last().is_some_and(Run::is_break) {
            runs.pop();
        }
        let text: String = runs.iter().map(|r| r.text.as_str()).collect();
        let lower = style.to_ascii_lowercase();

        if !listed {
            if let Some(items) = list_open.take() {
                ch.push(Block::Bullets(items));
            }
        }
        if lower == "title" {
            if ch.title.is_none() && !text.trim().is_empty() {
                ch.title = Some(text.trim().chars().take(200).collect());
            }
        } else if lower == "subtitle" {
            // "by A. Writer", "About 80,000 words": the title page, not the story.
        } else if lower == "heading1" || lower == "heading 1" {
            if !text.trim().is_empty() {
                ch.start(&text);
            }
        } else if lower.starts_with("heading") {
            let level = lower.trim_start_matches("heading").trim().parse::<u8>().unwrap_or(2).clamp(2, 3);
            ch.push(Block::Heading { level, align, runs });
        } else if is_scene_break(&text) || text.trim() == "*\u{a0}\u{a0}\u{a0}*\u{a0}\u{a0}\u{a0}*" {
            ch.push(Block::SceneBreak);
        } else if listed {
            let text_runs = strip_marker(runs);
            list_open.get_or_insert_with(Vec::new).push(vec![Block::Para { align, runs: text_runs }]);
        } else if lower.contains("quote") {
            ch.push(Block::Quote(vec![Block::Para { align, runs }]));
        } else if !text.trim().is_empty() {
            ch.push(Block::Para { align, runs });
        }
    }
    if let Some(items) = list_open.take() {
        ch.push(Block::Bullets(items));
    }
    Ok(ch.done())
}

/// Drops a typed list marker ("•", "3.") from the start of a list item.
fn strip_marker(mut runs: Vec<Run>) -> Vec<Run> {
    if let Some(first) = runs.first_mut() {
        let t = first.text.trim_start();
        let cut = if let Some(r) = t.strip_prefix('\u{2022}') {
            Some(r)
        } else {
            let digits = t.chars().take_while(char::is_ascii_digit).count();
            if digits > 0 { t[digits..].strip_prefix('.') } else { None }
        };
        if let Some(r) = cut {
            first.text = r.trim_start().to_string();
        }
    }
    runs.retain(|r| !r.text.is_empty());
    runs
}

#[cfg(test)]
mod tests {
    use super::super::doc::{runs_text, Block};
    use super::super::export::{export, Format, Manuscript};
    use super::*;

    fn texts(blocks: &[Block]) -> Vec<String> {
        blocks
            .iter()
            .map(|b| match b {
                Block::Para { runs, .. } | Block::Heading { runs, .. } => runs_text(runs),
                Block::SceneBreak => "***".into(),
                Block::Quote(_) => "quote".into(),
                Block::Bullets(i) => format!("bullets {}", i.len()),
                Block::Numbered { items, .. } => format!("numbered {}", items.len()),
            })
            .collect()
    }

    #[test]
    fn plain_text_with_chapters() {
        assert!(is_chapter_heading("Part II") && is_chapter_heading("CHAPTER") && is_chapter_heading("Chapter Twenty-One"));
        assert!(!is_chapter_heading("Part of me wanted to stay") && !is_chapter_heading("Chapter and verse, she said"));
        let t = "Chapter 1\r\n\r\nIt was a dark\r\nand stormy night.\r\n\r\nThen it rained.\r\n\r\n* * *\r\n\r\nCHAPTER TWO: Morning\r\n\r\nSun.\r\n";
        let i = import("draft.txt", t.as_bytes()).unwrap();
        assert_eq!(i.chapters.len(), 2);
        assert_eq!(i.chapters[0].0, "Chapter 1");
        assert_eq!(texts(&i.chapters[0].1), vec!["It was a dark and stormy night.", "Then it rained.", "***"]);
        assert_eq!(i.chapters[1].0, "CHAPTER TWO: Morning");
        // One line per paragraph, no blank lines, no chapter headings: one chapter named after the file.
        let i = import("C:\\x\\notes.txt", "First line.\nSecond line.".as_bytes()).unwrap();
        assert_eq!(i.chapters.len(), 1);
        assert_eq!(i.chapters[0].0, "notes");
        assert_eq!(texts(&i.chapters[0].1), vec!["First line.", "Second line."]);
        // UTF-16 with its mark.
        let mut u16 = vec![0xff, 0xfe];
        for c in "Caf\u{e9}".encode_utf16() {
            u16.extend_from_slice(&c.to_le_bytes());
        }
        assert_eq!(texts(&import("a.txt", &u16).unwrap().chapters[0].1), vec!["Caf\u{e9}"]);
        assert!(import("a.txt", b"  \n ").is_err());
        assert!(import("a.pdf", b"x").is_err());
    }

    #[test]
    fn markdown_with_title_chapters_and_marks() {
        let md = "# My Book\n\n## One\n\nIt was **very** *dark* and ~~cold~~ <u>wet</u>.\nStill dark.\n\n> A quote\n> goes on.\n\n- a\n- b\n\n1. x\n2. y\n\n***\n\n### A scene\n\n## Two\n\nsnake_case_word and \\*stars\\*\n";
        let i = import("book.md", md.as_bytes()).unwrap();
        assert_eq!(i.title.as_deref(), Some("My Book"));
        assert_eq!(i.chapters.iter().map(|c| c.0.as_str()).collect::<Vec<_>>(), vec!["One", "Two"]);
        let one = &i.chapters[0].1;
        assert_eq!(texts(one), vec!["It was very dark and cold wet. Still dark.", "quote", "bullets 2", "numbered 2", "***", "A scene"]);
        let Block::Para { runs, .. } = &one[0] else { panic!() };
        assert!(runs.iter().any(|r| r.text == "very" && r.bold));
        assert!(runs.iter().any(|r| r.text == "dark" && r.italic));
        assert!(runs.iter().any(|r| r.text == "cold" && r.strike));
        assert!(runs.iter().any(|r| r.text == "wet" && r.underline));
        assert!(matches!(one[5], Block::Heading { level: 2, .. }));
        assert_eq!(texts(&i.chapters[1].1), vec!["snake_case_word and *stars*"]);
    }

    #[test]
    fn word_files_round_trip() {
        let m = Manuscript {
            id: "a".repeat(32),
            title: "Night & Day".into(),
            author: "Me".into(),
            updated: 0,
            chapters: vec![
                ("One".into(), vec![
                    Block::Para { align: Align::Left, runs: vec![Run::plain("Plain "), Run { text: "bold".into(), bold: true, ..Run::default() }, Run::plain("\n"), Run::plain("next <line>")] },
                    Block::SceneBreak,
                    Block::Bullets(vec![vec![Block::para("item")]]),
                    Block::Quote(vec![Block::para("quoted")]),
                ]),
                ("Two".into(), vec![Block::Heading { level: 1, align: Align::Center, runs: vec![Run::plain("Sub")] }, Block::para("End.")]),
            ],
        };
        let docx = export(&m, Format::Docx);
        let i = import("Night.docx", &docx).unwrap();
        assert_eq!(i.title.as_deref(), Some("Night & Day"));
        assert_eq!(i.chapters.iter().map(|c| c.0.as_str()).collect::<Vec<_>>(), vec!["One", "Two"]);
        assert_eq!(texts(&i.chapters[0].1), vec!["Plain bold\nnext <line>", "***", "bullets 1", "quote"]);
        let Block::Para { runs, .. } = &i.chapters[0].1[0] else { panic!() };
        assert!(runs[1].bold && runs[1].text == "bold");
        assert!(runs[2].is_break());
        let Block::Bullets(items) = &i.chapters[0].1[2] else { panic!() };
        assert_eq!(texts(&items[0]), vec!["item"]);
        assert_eq!(texts(&i.chapters[1].1), vec!["Sub", "End."]);
        assert!(import("x.docx", b"PK not really").is_err());
    }

    #[test]
    fn word_switches_and_entities() {
        assert!(switch_on("<w:b/>", "<w:b"));
        assert!(!switch_on("<w:b w:val=\"0\"/>", "<w:b"));
        assert!(!switch_on("<w:bCs/>", "<w:b"));
        assert!(switch_on("<w:bCs/><w:b w:val=\"true\"/>", "<w:b"));
        assert_eq!(unescape("a &amp; b &lt;c&gt; &#233; &#x41; &bogus; &"), "a & b <c> \u{e9} A &bogus; &");
    }
}
