//! Saving a book as a file: Word (standard manuscript format), EPUB e-book,
//! web page, Markdown and plain text. All made here, on the PC.

use super::doc::{plain_text, runs_text, words, Align, Block, Run};
use super::zip;

/// A book ready to save: its details and its chapters in order.
pub struct Manuscript {
    pub id: String,
    pub title: String,
    pub author: String,
    pub updated: u64,
    pub chapters: Vec<(String, Vec<Block>)>,
}

impl Manuscript {
    pub fn words(&self) -> u32 {
        self.chapters.iter().map(|(_, b)| words(b)).sum()
    }

    fn title(&self) -> &str {
        if self.title.trim().is_empty() {
            "Untitled"
        } else {
            self.title.trim()
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Docx,
    Epub,
    Html,
    Markdown,
    Text,
}

impl Format {
    pub fn parse(s: &str) -> Result<Format, String> {
        Ok(match s {
            "docx" => Format::Docx,
            "epub" => Format::Epub,
            "html" => Format::Html,
            "md" => Format::Markdown,
            "txt" => Format::Text,
            _ => return Err("Kakusei can't save books in that format.".into()),
        })
    }

    pub fn extension(self) -> &'static str {
        match self {
            Format::Docx => "docx",
            Format::Epub => "epub",
            Format::Html => "html",
            Format::Markdown => "md",
            Format::Text => "txt",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Format::Docx => "Word document",
            Format::Epub => "EPUB e-book",
            Format::Html => "Web page",
            Format::Markdown => "Markdown",
            Format::Text => "Plain text",
        }
    }
}

pub fn export(m: &Manuscript, f: Format) -> Vec<u8> {
    match f {
        Format::Docx => docx(m),
        Format::Epub => epub(m),
        Format::Html => html(m).into_bytes(),
        Format::Markdown => markdown(m).into_bytes(),
        Format::Text => text(m).into_bytes(),
    }
}

/// A file name for the book: its title, without characters Windows refuses.
pub fn file_name(title: &str, f: Format) -> String {
    let clean: String = title.chars().map(|c| if "<>:\"/\\|?*".contains(c) || c.is_control() { ' ' } else { c }).collect();
    let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    let clean = clean.trim_matches('.').chars().take(80).collect::<String>();
    format!("{}.{}", if clean.is_empty() { "Untitled".to_string() } else { clean }, f.extension())
}

// ---------------------------------------------------------------- plain text

fn text(m: &Manuscript) -> String {
    let mut out = format!("{}\n", m.title());
    if !m.author.trim().is_empty() {
        out.push_str(&format!("by {}\n", m.author.trim()));
    }
    for (title, blocks) in &m.chapters {
        out.push_str(&format!("\n\n\n{}\n\n", title.trim()));
        text_blocks(blocks, "", &mut out);
    }
    out.replace('\n', "\r\n")
}

fn text_blocks(blocks: &[Block], indent: &str, out: &mut String) {
    for b in blocks {
        match b {
            Block::Para { runs, .. } | Block::Heading { runs, .. } => {
                let t = runs_text(runs).replace('\n', &format!("\n{indent}"));
                out.push_str(&format!("{indent}{t}\n\n"));
            }
            Block::Quote(inner) => text_blocks(inner, &format!("{indent}    "), out),
            Block::Bullets(items) => {
                for item in items {
                    let t = plain_text(item);
                    out.push_str(&format!("{indent}- {}\n", t.trim_end().replace('\n', &format!("\n{indent}  "))));
                }
                out.push('\n');
            }
            Block::Numbered { start, items } => {
                for (i, item) in items.iter().enumerate() {
                    let t = plain_text(item);
                    out.push_str(&format!("{indent}{}. {}\n", *start as usize + i, t.trim_end().replace('\n', &format!("\n{indent}   "))));
                }
                out.push('\n');
            }
            Block::SceneBreak => out.push_str(&format!("{indent}* * *\n\n")),
        }
    }
}

// ---------------------------------------------------------------- Markdown

fn markdown(m: &Manuscript) -> String {
    let mut out = format!("# {}\n\n", md_escape(m.title()));
    if !m.author.trim().is_empty() {
        out.push_str(&format!("*by {}*\n\n", md_escape(m.author.trim())));
    }
    for (title, blocks) in &m.chapters {
        out.push_str(&format!("## {}\n\n", md_escape(title.trim())));
        md_blocks(blocks, "", &mut out);
    }
    out
}

fn md_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if "\\`*_[]<>~#|".contains(c) {
            out.push('\\');
        }
        out.push(c);
    }
    // A line that would start a list or a numbered item.
    if out.starts_with(['-', '+']) || out.split_once(". ").is_some_and(|(n, _)| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit())) {
        out.insert(0, '\\');
    }
    out
}

fn md_runs(runs: &[Run], prefix: &str) -> String {
    let mut out = String::new();
    for r in runs {
        if r.is_break() {
            out.push_str(&format!("\\\n{prefix}"));
            continue;
        }
        let body = md_escape(&r.text);
        let trimmed = body.trim();
        if trimmed.is_empty() || !(r.bold || r.italic || r.strike || r.underline) {
            out.push_str(&body);
            continue;
        }
        let lead = &body[..body.len() - body.trim_start().len()];
        let tail = &body[body.trim_end().len()..];
        let mut t = trimmed.to_string();
        if r.underline {
            t = format!("<u>{t}</u>");
        }
        if r.strike {
            t = format!("~~{t}~~");
        }
        if r.italic {
            t = format!("*{t}*");
        }
        if r.bold {
            t = format!("**{t}**");
        }
        out.push_str(&format!("{lead}{t}{tail}"));
    }
    out
}

fn md_blocks(blocks: &[Block], prefix: &str, out: &mut String) {
    for b in blocks {
        match b {
            Block::Para { runs, .. } => {
                if runs.is_empty() {
                    continue;
                }
                out.push_str(&format!("{prefix}{}\n{prefix}\n", md_runs(runs, prefix)));
            }
            Block::Heading { level, runs, .. } => {
                out.push_str(&format!("{prefix}{} {}\n{prefix}\n", "#".repeat(*level as usize + 2), md_runs(runs, prefix)));
            }
            Block::Quote(inner) => md_blocks(inner, &format!("{prefix}> "), out),
            Block::Bullets(items) => md_items(items, None, prefix, out),
            Block::Numbered { start, items } => md_items(items, Some(*start), prefix, out),
            Block::SceneBreak => out.push_str(&format!("{prefix}* * *\n{prefix}\n")),
        }
    }
}

fn md_items(items: &[Vec<Block>], start: Option<u32>, prefix: &str, out: &mut String) {
    for (i, item) in items.iter().enumerate() {
        let marker = match start {
            Some(s) => format!("{}. ", s as usize + i),
            None => "- ".to_string(),
        };
        let inner_prefix = format!("{prefix}{}", " ".repeat(marker.len()));
        let mut body = String::new();
        md_blocks(item, &inner_prefix, &mut body);
        let body = body.trim_end().trim_start_matches(inner_prefix.as_str()).to_string();
        out.push_str(&format!("{prefix}{marker}{body}\n"));
    }
    out.push_str(&format!("{prefix}\n"));
}

// ---------------------------------------------------------------- web page and e-book pages

/// Escapes text for HTML and XML alike, dropping characters XML can't hold.
pub fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\t' => out.push(' '),
            c if c.is_control() => {}
            '\u{fffe}' | '\u{ffff}' => {}
            c => out.push(c),
        }
    }
    out
}

fn html_runs(runs: &[Run]) -> String {
    let mut out = String::new();
    for r in runs {
        if r.is_break() {
            out.push_str("<br/>");
            continue;
        }
        let mut t = esc(&r.text);
        if r.underline {
            t = format!("<u>{t}</u>");
        }
        if r.strike {
            t = format!("<s>{t}</s>");
        }
        if r.italic {
            t = format!("<em>{t}</em>");
        }
        if r.bold {
            t = format!("<strong>{t}</strong>");
        }
        out.push_str(&t);
    }
    out
}

fn align_attr(a: Align) -> String {
    a.name().map(|n| format!(" style=\"text-align: {n}\"")).unwrap_or_default()
}

fn html_blocks(blocks: &[Block], out: &mut String) {
    for b in blocks {
        match b {
            Block::Para { align, runs } => out.push_str(&format!("<p{}>{}</p>\n", align_attr(*align), html_runs(runs))),
            Block::Heading { level, align, runs } => {
                let h = (*level as usize + 1).min(6);
                out.push_str(&format!("<h{h}{}>{}</h{h}>\n", align_attr(*align), html_runs(runs)));
            }
            Block::Quote(inner) => {
                out.push_str("<blockquote>\n");
                html_blocks(inner, out);
                out.push_str("</blockquote>\n");
            }
            Block::Bullets(items) => {
                out.push_str("<ul>\n");
                for item in items {
                    out.push_str("<li>");
                    html_blocks(item, out);
                    out.push_str("</li>\n");
                }
                out.push_str("</ul>\n");
            }
            Block::Numbered { start, items } => {
                out.push_str(&if *start == 1 { "<ol>\n".to_string() } else { format!("<ol start=\"{start}\">\n") });
                for item in items {
                    out.push_str("<li>");
                    html_blocks(item, out);
                    out.push_str("</li>\n");
                }
                out.push_str("</ol>\n");
            }
            Block::SceneBreak => out.push_str("<hr class=\"scene\"/>\n"),
        }
    }
}

const BOOK_CSS: &str = "body { font-family: Georgia, 'Times New Roman', serif; line-height: 1.6; margin: 0 auto; max-width: 38em; padding: 2em 1.2em; color: #1b1b1b; }
h1 { text-align: center; font-size: 2em; margin: 2em 0 0.2em; }
.author { text-align: center; font-style: italic; margin: 0 0 4em; }
h2 { text-align: center; margin: 3em 0 1.5em; page-break-before: always; break-before: page; }
h3, h4 { margin: 1.6em 0 0.6em; }
p { margin: 0; text-indent: 1.5em; }
h2 + p, h3 + p, h4 + p, hr + p, blockquote p, li p { text-indent: 0; }
blockquote { margin: 1em 2em; font-style: italic; }
hr.scene { border: 0; text-align: center; margin: 1.5em 0; }
hr.scene::after { content: '* * *'; letter-spacing: 0.5em; }
";

fn html(m: &Manuscript) -> String {
    let mut out = format!(
        "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\"/>\n<title>{}</title>\n<style>\n{BOOK_CSS}</style>\n</head>\n<body>\n<h1>{}</h1>\n",
        esc(m.title()),
        esc(m.title())
    );
    if !m.author.trim().is_empty() {
        out.push_str(&format!("<p class=\"author\">by {}</p>\n", esc(m.author.trim())));
    }
    for (title, blocks) in &m.chapters {
        out.push_str(&format!("<h2>{}</h2>\n", esc(title.trim())));
        html_blocks(blocks, &mut out);
    }
    out.push_str("</body>\n</html>\n");
    out
}

// ---------------------------------------------------------------- EPUB

/// The book's id as a UUID (`8-4-4-4-12`), for the e-book's identifier.
fn uuid_of(id: &str) -> String {
    let hex: String = id.chars().filter(char::is_ascii_hexdigit).chain(std::iter::repeat('0')).take(32).collect();
    format!("{}-{}-{}-{}-{}", &hex[0..8], &hex[8..12], &hex[12..16], &hex[16..20], &hex[20..32])
}

fn iso_time(unix: u64) -> String {
    let (y, mo, d) = crate::reports::civil((unix / 86_400) as i64);
    let s = unix % 86_400;
    format!("{y:04}-{mo:02}-{d:02}T{:02}:{:02}:{:02}Z", s / 3600, s / 60 % 60, s % 60)
}

fn xhtml_page(title: &str, body: &str) -> String {
    format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!DOCTYPE html>\n<html xmlns=\"http://www.w3.org/1999/xhtml\" xmlns:epub=\"http://www.idpf.org/2007/ops\" lang=\"en\" xml:lang=\"en\">\n<head>\n<meta charset=\"utf-8\"/>\n<title>{}</title>\n<link rel=\"stylesheet\" type=\"text/css\" href=\"style.css\"/>\n</head>\n<body>\n{body}</body>\n</html>\n",
        esc(title)
    )
}

fn epub(m: &Manuscript) -> Vec<u8> {
    let title = esc(m.title());
    let author = esc(m.author.trim());
    let mut z = zip::Writer::new();
    // The type comes first and stored, as the EPUB rules say.
    z.add("mimetype", b"application/epub+zip");
    z.add(
        "META-INF/container.xml",
        b"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<container version=\"1.0\" xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\">\n<rootfiles><rootfile full-path=\"OEBPS/content.opf\" media-type=\"application/oebps-package+xml\"/></rootfiles>\n</container>\n",
    );
    z.add("OEBPS/style.css", format!("{BOOK_CSS}h1.chapter {{ text-align: center; font-size: 1.5em; margin: 2em 0 1.5em; }}\nh1.chapter + p {{ text-indent: 0; }}\n").as_bytes());

    let mut title_body = format!("<section epub:type=\"titlepage\">\n<h1>{title}</h1>\n");
    if !author.is_empty() {
        title_body.push_str(&format!("<p class=\"author\">by {author}</p>\n"));
    }
    title_body.push_str("</section>\n");
    z.add("OEBPS/title.xhtml", xhtml_page(m.title(), &title_body).as_bytes());

    let mut manifest = String::new();
    let mut spine = String::new();
    let mut toc = String::new();
    for (i, (ch_title, blocks)) in m.chapters.iter().enumerate() {
        let n = i + 1;
        let mut body = format!("<section epub:type=\"chapter\">\n<h1 class=\"chapter\">{}</h1>\n", esc(ch_title.trim()));
        html_blocks(blocks, &mut body);
        body.push_str("</section>\n");
        z.add(&format!("OEBPS/chapter-{n}.xhtml"), xhtml_page(ch_title.trim(), &body).as_bytes());
        manifest.push_str(&format!("<item id=\"c{n}\" href=\"chapter-{n}.xhtml\" media-type=\"application/xhtml+xml\"/>\n"));
        spine.push_str(&format!("<itemref idref=\"c{n}\"/>\n"));
        toc.push_str(&format!("<li><a href=\"chapter-{n}.xhtml\">{}</a></li>\n", esc(ch_title.trim())));
    }
    let nav = format!("<nav epub:type=\"toc\" id=\"toc\">\n<h1>Contents</h1>\n<ol>\n{toc}</ol>\n</nav>\n");
    z.add("OEBPS/nav.xhtml", xhtml_page("Contents", &nav).as_bytes());

    let creator = if author.is_empty() { String::new() } else { format!("<dc:creator>{author}</dc:creator>\n") };
    let opf = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<package xmlns=\"http://www.idpf.org/2007/opf\" version=\"3.0\" unique-identifier=\"bookid\" xml:lang=\"en\">\n<metadata xmlns:dc=\"http://purl.org/dc/elements/1.1/\">\n<dc:identifier id=\"bookid\">urn:uuid:{}</dc:identifier>\n<dc:title>{title}</dc:title>\n{creator}<dc:language>en</dc:language>\n<meta property=\"dcterms:modified\">{}</meta>\n</metadata>\n<manifest>\n<item id=\"nav\" href=\"nav.xhtml\" media-type=\"application/xhtml+xml\" properties=\"nav\"/>\n<item id=\"css\" href=\"style.css\" media-type=\"text/css\"/>\n<item id=\"title\" href=\"title.xhtml\" media-type=\"application/xhtml+xml\"/>\n{manifest}</manifest>\n<spine>\n<itemref idref=\"title\"/>\n{spine}</spine>\n</package>\n",
        uuid_of(&m.id),
        iso_time(m.updated)
    );
    z.add("OEBPS/content.opf", opf.as_bytes());
    z.finish()
}

// ---------------------------------------------------------------- Word

fn w_runs(runs: &[Run], prefix: &str) -> String {
    let mut out = String::new();
    if !prefix.is_empty() {
        out.push_str(&format!("<w:r><w:t xml:space=\"preserve\">{}</w:t></w:r>", esc(prefix)));
    }
    for r in runs {
        if r.is_break() {
            out.push_str("<w:r><w:br/></w:r>");
            continue;
        }
        let mut props = String::new();
        if r.bold {
            props.push_str("<w:b/>");
        }
        if r.italic {
            props.push_str("<w:i/>");
        }
        if r.strike {
            props.push_str("<w:strike/>");
        }
        if r.underline {
            props.push_str("<w:u w:val=\"single\"/>");
        }
        let props = if props.is_empty() { props } else { format!("<w:rPr>{props}</w:rPr>") };
        out.push_str(&format!("<w:r>{props}<w:t xml:space=\"preserve\">{}</w:t></w:r>", esc(&r.text)));
    }
    out
}

fn w_para(style: &str, align: Align, indent: Option<u32>, body: &str) -> String {
    let mut props = format!("<w:pStyle w:val=\"{style}\"/>");
    if let Some(left) = indent {
        props.push_str(&format!("<w:ind w:left=\"{left}\" w:hanging=\"360\"/>"));
    }
    match align {
        Align::Left => {}
        Align::Center => props.push_str("<w:jc w:val=\"center\"/>"),
        Align::Right => props.push_str("<w:jc w:val=\"right\"/>"),
        Align::Justify => props.push_str("<w:jc w:val=\"both\"/>"),
    }
    format!("<w:p><w:pPr>{props}</w:pPr>{body}</w:p>\n")
}

fn w_blocks(blocks: &[Block], quote: bool, level: u32, out: &mut String) {
    for b in blocks {
        match b {
            Block::Para { align, runs } => out.push_str(&w_para(if quote { "Quote" } else { "Normal" }, *align, None, &w_runs(runs, ""))),
            Block::Heading { level: h, align, runs } => out.push_str(&w_para(&format!("Heading{}", (*h + 1).min(3)), *align, None, &w_runs(runs, ""))),
            Block::Quote(inner) => w_blocks(inner, true, level, out),
            Block::Bullets(items) => w_items(items, None, level, out),
            Block::Numbered { start, items } => w_items(items, Some(*start), level, out),
            Block::SceneBreak => out.push_str(&w_para("SceneBreak", Align::Center, None, &w_runs(&[Run::plain("*\u{a0}\u{a0}\u{a0}*\u{a0}\u{a0}\u{a0}*")], ""))),
        }
    }
}

fn w_items(items: &[Vec<Block>], start: Option<u32>, level: u32, out: &mut String) {
    let indent = 720 * (level + 1);
    for (i, item) in items.iter().enumerate() {
        let marker = match start {
            Some(s) => format!("{}.\t", s as usize + i),
            None => "\u{2022}\t".to_string(),
        };
        let mut first = true;
        for b in item {
            match b {
                Block::Para { align, runs } | Block::Heading { align, runs, .. } => {
                    let prefix = if first { marker.as_str() } else { "" };
                    let body = w_runs(runs, "");
                    let lead = if prefix.is_empty() { String::new() } else { format!("<w:r><w:t xml:space=\"preserve\">{}</w:t></w:r><w:r><w:tab/></w:r>", esc(prefix.trim_end_matches('\t'))) };
                    out.push_str(&w_para("ListText", *align, Some(indent), &format!("{lead}{body}")));
                    first = false;
                }
                Block::Bullets(inner) => w_items(inner, None, level + 1, out),
                Block::Numbered { start, items } => w_items(items, Some(*start), level + 1, out),
                other => w_blocks(std::slice::from_ref(other), false, level + 1, out),
            }
        }
    }
}

const STYLES: &str = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults>
<w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="480" w:lineRule="auto"/></w:pPr></w:pPrDefault>
</w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:firstLine="720"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Subtitle"/><w:qFormat/><w:pPr><w:spacing w:before="4320"/><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pageBreakBefore/><w:spacing w:before="2880" w:after="480"/><w:ind w:firstLine="0"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:ind w:firstLine="0"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:ind w:firstLine="0"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:left="720" w:right="720" w:firstLine="0"/></w:pPr><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="SceneBreak"><w:name w:val="Scene Break"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="ListText"><w:name w:val="List Text"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:style>
</w:styles>
"#;

fn docx(m: &Manuscript) -> Vec<u8> {
    let mut body = String::new();
    body.push_str(&w_para("Title", Align::Center, None, &w_runs(&[Run::plain(m.title())], "")));
    if !m.author.trim().is_empty() {
        body.push_str(&w_para("Subtitle", Align::Center, None, &w_runs(&[Run::plain(&format!("by {}", m.author.trim()))], "")));
    }
    let words = m.words();
    let rounded = if words < 1000 { words.div_ceil(100) * 100 } else { words.div_ceil(1000) * 1000 };
    body.push_str(&w_para("Subtitle", Align::Center, None, &w_runs(&[Run::plain(&format!("About {} words", group(rounded.max(100))))], "")));
    for (title, blocks) in &m.chapters {
        body.push_str(&w_para("Heading1", Align::Center, None, &w_runs(&[Run::plain(title.trim())], "")));
        w_blocks(blocks, false, 0, &mut body);
    }
    let document = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<w:document xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"><w:body>\n{body}<w:sectPr><w:pgSz w:w=\"12240\" w:h=\"15840\"/><w:pgMar w:top=\"1440\" w:right=\"1440\" w:bottom=\"1440\" w:left=\"1440\" w:header=\"720\" w:footer=\"720\" w:gutter=\"0\"/></w:sectPr></w:body></w:document>\n"
    );
    let creator = if m.author.trim().is_empty() { String::new() } else { format!("<dc:creator>{}</dc:creator>", esc(m.author.trim())) };
    let core = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<cp:coreProperties xmlns:cp=\"http://schemas.openxmlformats.org/package/2006/metadata/core-properties\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:dcterms=\"http://purl.org/dc/terms/\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\"><dc:title>{}</dc:title>{creator}<dcterms:modified xsi:type=\"dcterms:W3CDTF\">{}</dcterms:modified></cp:coreProperties>\n",
        esc(m.title()),
        iso_time(m.updated)
    );
    let mut z = zip::Writer::new();
    z.add(
        "[Content_Types].xml",
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>
"#,
    );
    z.add(
        "_rels/.rels",
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>
"#,
    );
    z.add(
        "word/_rels/document.xml.rels",
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>
"#,
    );
    z.add("word/document.xml", document.as_bytes());
    z.add("word/styles.xml", STYLES.as_bytes());
    z.add("docProps/core.xml", core.as_bytes());
    z.finish()
}

/// 12345 → "12,345".
pub fn group(n: u32) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(c);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::super::doc::Block;
    use super::*;

    fn sample() -> Manuscript {
        let bold = Run { text: "bold".into(), bold: true, ..Run::default() };
        Manuscript {
            id: "0123456789abcdef0123456789abcdef".into(),
            title: "The <Lantern> & Co".into(),
            author: "A. Writer".into(),
            updated: 1_800_000_000,
            chapters: vec![
                (
                    "One".into(),
                    vec![
                        Block::Para { align: Align::Left, runs: vec![Run::plain("It was "), bold, Run::plain(" and *odd*.")] },
                        Block::SceneBreak,
                        Block::Quote(vec![Block::para("A quote.")]),
                        Block::Bullets(vec![vec![Block::para("first")], vec![Block::para("second")]]),
                        Block::Numbered { start: 3, items: vec![vec![Block::para("third")]] },
                    ],
                ),
                ("Two".into(), vec![Block::Heading { level: 1, align: Align::Center, runs: vec![Run::plain("Later")] }, Block::para("The end.")]),
            ],
        }
    }

    #[test]
    fn text_and_markdown() {
        let m = sample();
        let t = String::from_utf8(export(&m, Format::Text)).unwrap();
        assert!(t.starts_with("The <Lantern> & Co\r\nby A. Writer\r\n"));
        assert!(t.contains("It was bold and *odd*.\r\n\r\n* * *\r\n\r\n    A quote.\r\n"));
        assert!(t.contains("- first\r\n- second\r\n"));
        assert!(t.contains("3. third"));
        let md = String::from_utf8(export(&m, Format::Markdown)).unwrap();
        assert!(md.starts_with("# The \\<Lantern\\> & Co\n\n*by A. Writer*\n\n## One\n\n"));
        assert!(md.contains("It was **bold** and \\*odd\\*.\n"));
        assert!(md.contains("> A quote.\n"));
        assert!(md.contains("- first\n- second\n"));
        assert!(md.contains("3. third\n"));
        assert!(md.contains("### Later"));
    }

    #[test]
    fn web_page_escapes_everything() {
        let h = String::from_utf8(export(&sample(), Format::Html)).unwrap();
        assert!(h.contains("<title>The &lt;Lantern&gt; &amp; Co</title>"));
        assert!(h.contains("<p>It was <strong>bold</strong> and *odd*.</p>"));
        assert!(h.contains("<hr class=\"scene\"/>"));
        assert!(h.contains("<ol start=\"3\">"));
        assert!(!h.contains("<Lantern>"));
        assert_eq!(esc("a\u{0}b\u{7}c\"<"), "abc&quot;&lt;");
    }

    #[test]
    fn epub_has_the_parts_readers_need() {
        let e = export(&sample(), Format::Epub);
        assert_eq!(&e[30..38], b"mimetype");
        let opf = String::from_utf8(zip::read(&e, "OEBPS/content.opf").unwrap().unwrap()).unwrap();
        assert!(opf.contains("urn:uuid:01234567-89ab-cdef-0123-456789abcdef"));
        assert!(opf.contains("<dc:title>The &lt;Lantern&gt; &amp; Co</dc:title>"));
        assert!(opf.contains("<meta property=\"dcterms:modified\">2027-01-15T08:00:00Z</meta>"));
        assert!(opf.contains("href=\"chapter-2.xhtml\""));
        let nav = String::from_utf8(zip::read(&e, "OEBPS/nav.xhtml").unwrap().unwrap()).unwrap();
        assert!(nav.contains("<a href=\"chapter-1.xhtml\">One</a>"));
        let c1 = String::from_utf8(zip::read(&e, "OEBPS/chapter-1.xhtml").unwrap().unwrap()).unwrap();
        assert!(c1.contains("<h1 class=\"chapter\">One</h1>"));
        assert!(zip::read(&e, "META-INF/container.xml").unwrap().is_some());
    }

    #[test]
    fn word_file_in_manuscript_format() {
        let d = export(&sample(), Format::Docx);
        let doc = String::from_utf8(zip::read(&d, "word/document.xml").unwrap().unwrap()).unwrap();
        assert!(doc.contains("<w:pStyle w:val=\"Title\"/><w:jc w:val=\"center\"/></w:pPr><w:r><w:t xml:space=\"preserve\">The &lt;Lantern&gt; &amp; Co</w:t>"));
        assert!(doc.contains("About 100 words"));
        assert!(doc.contains("<w:rPr><w:b/></w:rPr><w:t xml:space=\"preserve\">bold</w:t>"));
        assert!(doc.contains("<w:pStyle w:val=\"Heading1\"/>"));
        assert!(doc.contains("<w:pStyle w:val=\"Heading2\"/>"), "a heading inside a chapter sits one level down");
        assert!(doc.contains("<w:pStyle w:val=\"Quote\"/>"));
        assert!(doc.contains("3.</w:t></w:r><w:r><w:tab/></w:r>"));
        let styles = String::from_utf8(zip::read(&d, "word/styles.xml").unwrap().unwrap()).unwrap();
        assert!(styles.contains("w:line=\"480\""), "double spaced");
        assert!(zip::read(&d, "[Content_Types].xml").unwrap().is_some());
    }

    #[test]
    fn file_names_and_numbers() {
        assert_eq!(file_name("My: Book?", Format::Docx), "My Book.docx");
        assert_eq!(file_name("  ...  ", Format::Epub), "Untitled.epub");
        assert_eq!(group(1234567), "1,234,567");
        assert_eq!(group(999), "999");
        assert!(Format::parse("exe").is_err());
    }
}
