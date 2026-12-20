//! A chapter's text, as the editor saves it: a small, checked subset of the
//! editor's document format. Anything outside that subset is refused, so a
//! chapter only ever holds paragraphs, headings, quotes, lists, scene breaks
//! and bold, italic, underline and strikethrough text.

use serde_json::{json, Map, Value};

/// The most text one chapter may hold.
pub const MAX_CHARS: usize = 2_000_000;
const MAX_DEPTH: usize = 16;
const MAX_NODES: usize = 400_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Align {
    #[default]
    Left,
    Center,
    Right,
    Justify,
}

impl Align {
    fn parse(v: Option<&Value>) -> Align {
        match v.and_then(Value::as_str) {
            Some("center") => Align::Center,
            Some("right") => Align::Right,
            Some("justify") => Align::Justify,
            _ => Align::Left,
        }
    }

    pub fn name(self) -> Option<&'static str> {
        match self {
            Align::Left => None,
            Align::Center => Some("center"),
            Align::Right => Some("right"),
            Align::Justify => Some("justify"),
        }
    }
}

/// A piece of text with one look. A run whose text is exactly `"\n"` is a line break.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct Run {
    pub text: String,
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
    pub strike: bool,
}

impl Run {
    pub fn plain(text: &str) -> Run {
        Run { text: text.to_string(), ..Run::default() }
    }

    pub fn is_break(&self) -> bool {
        self.text == "\n"
    }

    fn same_look(&self, o: &Run) -> bool {
        self.bold == o.bold && self.italic == o.italic && self.underline == o.underline && self.strike == o.strike
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Block {
    Para { align: Align, runs: Vec<Run> },
    Heading { level: u8, align: Align, runs: Vec<Run> },
    Quote(Vec<Block>),
    Bullets(Vec<Vec<Block>>),
    Numbered { start: u32, items: Vec<Vec<Block>> },
    SceneBreak,
}

impl Block {
    pub fn para(text: &str) -> Block {
        Block::Para { align: Align::Left, runs: if text.is_empty() { vec![] } else { vec![Run::plain(text)] } }
    }
}

struct Budget {
    nodes: usize,
    chars: usize,
}

impl Budget {
    fn node(&mut self) -> Result<(), String> {
        self.nodes += 1;
        if self.nodes > MAX_NODES {
            return Err("This chapter is too big to keep. Split it into two chapters.".into());
        }
        Ok(())
    }
}

fn kind(v: &Value) -> &str {
    v.get("type").and_then(Value::as_str).unwrap_or("")
}

fn children(v: &Value) -> &[Value] {
    v.get("content").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

fn refuse(what: &str) -> String {
    let what: String = what.chars().filter(|c| !c.is_control()).take(40).collect();
    format!("This chapter has something Kakusei can't keep (\u{201c}{what}\u{201d}). Remove it and save again.")
}

/// Reads a saved or edited chapter, refusing anything outside the subset.
pub fn parse(doc: &Value) -> Result<Vec<Block>, String> {
    if kind(doc) != "doc" {
        return Err("That isn't a chapter Kakusei can read.".into());
    }
    let mut b = Budget { nodes: 0, chars: 0 };
    let blocks = blocks(children(doc), 0, &mut b)?;
    if b.chars > MAX_CHARS {
        return Err(format!("This chapter is too long: the most is {MAX_CHARS} characters. Split it into two chapters."));
    }
    Ok(blocks)
}

fn blocks(list: &[Value], depth: usize, b: &mut Budget) -> Result<Vec<Block>, String> {
    if depth > MAX_DEPTH {
        return Err("This chapter has lists or quotes nested too deeply.".into());
    }
    let mut out = Vec::with_capacity(list.len());
    for v in list {
        b.node()?;
        let attrs = v.get("attrs");
        let align = Align::parse(attrs.and_then(|a| a.get("textAlign")));
        out.push(match kind(v) {
            "paragraph" => Block::Para { align, runs: inline(children(v), b)? },
            "heading" => {
                let level = attrs.and_then(|a| a.get("level")).and_then(Value::as_u64).unwrap_or(1).clamp(1, 3) as u8;
                Block::Heading { level, align, runs: inline(children(v), b)? }
            }
            "blockquote" => Block::Quote(blocks(children(v), depth + 1, b)?),
            "bulletList" => Block::Bullets(items(children(v), depth + 1, b)?),
            "orderedList" => {
                let start = attrs.and_then(|a| a.get("start")).and_then(Value::as_u64).unwrap_or(1).clamp(1, 1_000_000) as u32;
                Block::Numbered { start, items: items(children(v), depth + 1, b)? }
            }
            "horizontalRule" => Block::SceneBreak,
            other => return Err(refuse(other)),
        });
    }
    Ok(out)
}

fn items(list: &[Value], depth: usize, b: &mut Budget) -> Result<Vec<Vec<Block>>, String> {
    list.iter()
        .map(|v| {
            b.node()?;
            if kind(v) != "listItem" {
                return Err(refuse(kind(v)));
            }
            blocks(children(v), depth + 1, b)
        })
        .collect()
}

fn inline(list: &[Value], b: &mut Budget) -> Result<Vec<Run>, String> {
    let mut runs: Vec<Run> = Vec::new();
    for v in list {
        b.node()?;
        let run = match kind(v) {
            "text" => {
                let text = v.get("text").and_then(Value::as_str).unwrap_or("");
                let text: String = text.chars().map(|c| if c == '\n' || c == '\r' { ' ' } else { c }).filter(|c| !c.is_control() || *c == '\t').collect();
                if text.is_empty() {
                    continue;
                }
                let mut r = Run { text, ..Run::default() };
                for m in v.get("marks").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[]) {
                    match kind(m) {
                        "bold" => r.bold = true,
                        "italic" => r.italic = true,
                        "underline" => r.underline = true,
                        "strike" => r.strike = true,
                        // Other marks (a link, say) are dropped; the text stays.
                        _ => {}
                    }
                }
                r
            }
            "hardBreak" => Run::plain("\n"),
            other => return Err(refuse(other)),
        };
        b.chars += run.text.chars().count();
        if b.chars > MAX_CHARS {
            return Err(format!("This chapter is too long: the most is {MAX_CHARS} characters. Split it into two chapters."));
        }
        push_run(&mut runs, run);
    }
    Ok(runs)
}

/// Adds a run, joining it to the last one when they look the same.
pub fn push_run(runs: &mut Vec<Run>, run: Run) {
    if run.text.is_empty() {
        return;
    }
    if let Some(last) = runs.last_mut() {
        if !last.is_break() && !run.is_break() && last.same_look(&run) {
            last.text.push_str(&run.text);
            return;
        }
    }
    runs.push(run);
}

// ---------------------------------------------------------------- back to the editor's format

pub fn to_json(list: &[Block]) -> Value {
    let mut content: Vec<Value> = list.iter().map(block_json).collect();
    if content.is_empty() {
        content.push(json!({"type": "paragraph"}));
    }
    json!({"type": "doc", "content": content})
}

pub fn empty() -> Value {
    to_json(&[])
}

fn with_align(mut node: Map<String, Value>, align: Align, extra: Option<(&str, Value)>) -> Value {
    let mut attrs = Map::new();
    if let Some((k, v)) = extra {
        attrs.insert(k.to_string(), v);
    }
    if let Some(a) = align.name() {
        attrs.insert("textAlign".into(), Value::from(a));
    }
    if !attrs.is_empty() {
        node.insert("attrs".into(), Value::Object(attrs));
    }
    Value::Object(node)
}

fn node(kind: &str, content: Vec<Value>) -> Map<String, Value> {
    let mut m = Map::new();
    m.insert("type".into(), Value::from(kind));
    if !content.is_empty() {
        m.insert("content".into(), Value::Array(content));
    }
    m
}

fn list_items(items: &[Vec<Block>]) -> Vec<Value> {
    items
        .iter()
        .map(|item| {
            let mut c: Vec<Value> = item.iter().map(block_json).collect();
            if c.is_empty() {
                c.push(json!({"type": "paragraph"}));
            }
            Value::Object(node("listItem", c))
        })
        .collect()
}

fn block_json(b: &Block) -> Value {
    match b {
        Block::Para { align, runs } => with_align(node("paragraph", runs_json(runs)), *align, None),
        Block::Heading { level, align, runs } => with_align(node("heading", runs_json(runs)), *align, Some(("level", Value::from(*level)))),
        Block::Quote(inner) => {
            let mut c: Vec<Value> = inner.iter().map(block_json).collect();
            if c.is_empty() {
                c.push(json!({"type": "paragraph"}));
            }
            Value::Object(node("blockquote", c))
        }
        Block::Bullets(items) => Value::Object(node("bulletList", list_items(items))),
        Block::Numbered { start, items } => with_align(node("orderedList", list_items(items)), Align::Left, Some(("start", Value::from(*start)))),
        Block::SceneBreak => json!({"type": "horizontalRule"}),
    }
}

fn runs_json(runs: &[Run]) -> Vec<Value> {
    runs.iter()
        .filter(|r| !r.text.is_empty())
        .map(|r| {
            if r.is_break() {
                return json!({"type": "hardBreak"});
            }
            let mut marks = Vec::new();
            for (on, name) in [(r.bold, "bold"), (r.italic, "italic"), (r.underline, "underline"), (r.strike, "strike")] {
                if on {
                    marks.push(json!({"type": name}));
                }
            }
            if marks.is_empty() {
                json!({"type": "text", "text": r.text})
            } else {
                json!({"type": "text", "text": r.text, "marks": marks})
            }
        })
        .collect()
}

// ---------------------------------------------------------------- text and counts

pub fn runs_text(runs: &[Run]) -> String {
    runs.iter().map(|r| r.text.as_str()).collect()
}

/// The chapter as plain text, one block per line.
pub fn plain_text(list: &[Block]) -> String {
    let mut out = String::new();
    for b in list {
        push_text(b, &mut out);
    }
    out
}

fn push_text(b: &Block, out: &mut String) {
    match b {
        Block::Para { runs, .. } | Block::Heading { runs, .. } => {
            out.push_str(&runs_text(runs));
            out.push('\n');
        }
        Block::Quote(inner) => inner.iter().for_each(|b| push_text(b, out)),
        Block::Bullets(items) | Block::Numbered { items, .. } => items.iter().flatten().for_each(|b| push_text(b, out)),
        Block::SceneBreak => out.push('\n'),
    }
}

/// Words the way a word processor counts them: runs of text between spaces
/// and dashes that hold at least one letter or digit.
pub fn count_words(text: &str) -> u32 {
    text.split(|c: char| c.is_whitespace() || c == '\u{2014}' || c == '\u{2013}')
        .filter(|w| w.chars().any(char::is_alphanumeric))
        .count() as u32
}

pub fn words(list: &[Block]) -> u32 {
    count_words(&plain_text(list))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_subset_and_round_trips() {
        let doc = json!({"type": "doc", "content": [
            {"type": "heading", "attrs": {"level": 2, "textAlign": "center"}, "content": [{"type": "text", "text": "One"}]},
            {"type": "paragraph", "content": [
                {"type": "text", "text": "It was "},
                {"type": "text", "text": "dark", "marks": [{"type": "bold"}, {"type": "italic"}]},
                {"type": "hardBreak"},
                {"type": "text", "text": "and cold.", "marks": [{"type": "link", "attrs": {"href": "https://example.com"}}]}
            ]},
            {"type": "horizontalRule"},
            {"type": "blockquote", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Quoted"}]}]},
            {"type": "bulletList", "content": [{"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "a"}]}]}]},
            {"type": "orderedList", "attrs": {"start": 3, "type": null}, "content": [{"type": "listItem", "content": [{"type": "paragraph"}]}]},
            {"type": "paragraph", "attrs": {"textAlign": null}}
        ]});
        let blocks = parse(&doc).unwrap();
        assert_eq!(blocks.len(), 7);
        assert_eq!(blocks[0], Block::Heading { level: 2, align: Align::Center, runs: vec![Run::plain("One")] });
        let Block::Para { runs, .. } = &blocks[1] else { panic!() };
        assert_eq!(runs.len(), 4);
        assert!(runs[1].bold && runs[1].italic);
        assert!(runs[2].is_break());
        assert_eq!(runs[3], Run::plain("and cold."), "the link is dropped, its text kept");
        // Back and forth gives the same blocks.
        assert_eq!(parse(&to_json(&blocks)).unwrap(), blocks);
        assert_eq!(words(&blocks), 8);
    }

    #[test]
    fn refuses_what_it_does_not_know() {
        for bad in [
            json!({"type": "doc", "content": [{"type": "image", "attrs": {"src": "file:///c:/x.png"}}]}),
            json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "mention"}]}]}),
            json!({"type": "doc", "content": [{"type": "bulletList", "content": [{"type": "paragraph"}]}]}),
            json!({"type": "paragraph"}),
        ] {
            assert!(parse(&bad).is_err(), "{bad}");
        }
        // Too deep.
        let mut v = json!({"type": "paragraph"});
        for _ in 0..40 {
            v = json!({"type": "blockquote", "content": [v]});
        }
        assert!(parse(&json!({"type": "doc", "content": [v]})).unwrap_err().contains("nested"));
        // Too long.
        let long = "x".repeat(MAX_CHARS + 1);
        assert!(parse(&json!({"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": long}]}]})).unwrap_err().contains("too long"));
    }

    #[test]
    fn counts_words_like_a_word_processor() {
        assert_eq!(count_words(""), 0);
        assert_eq!(count_words("  Hello,   world! "), 2);
        assert_eq!(count_words("well\u{2014}maybe \u{2014} not"), 3);
        assert_eq!(count_words("\u{201c}Don't,\u{201d} she said. * * *"), 3);
        assert_eq!(count_words("café naïve 42"), 3);
        assert_eq!(to_json(&[]), json!({"type": "doc", "content": [{"type": "paragraph"}]}));
    }
}
