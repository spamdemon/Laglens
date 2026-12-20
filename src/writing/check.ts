// Kakusei's punctuation and grammar check: runs on the PC, nothing is sent
// anywhere. English rules only; spelling of other words is left to the
// editor's own spell checker. Each rule is careful to stay quiet when it
// isn't sure: a writer's style (fragments, dialogue, "?!") isn't an error.
//
// Self-contained on purpose (no imports), so `node --test` can run it.

export type Category = "grammar" | "punctuation" | "spacing" | "spelling" | "typography" | "style";

export interface Issue {
  /** Where the problem is in the text: [start, end). */
  start: number;
  end: number;
  rule: string;
  category: Category;
  message: string;
  /** Replacements for text[start..end], best first. Empty when only the writer can fix it. */
  fixes: string[];
  /** For "ignore this": the rule and the words it found. */
  key: string;
}

export type Kind = "paragraph" | "heading" | "list" | "quote";

export interface CheckOptions {
  categories?: Partial<Record<Category, boolean>>;
  kind?: Kind;
  /** Issue keys the writer chose to ignore. */
  ignore?: ReadonlySet<string> | readonly string[];
}

export const CATEGORIES: { id: Category; label: string; hint: string }[] = [
  { id: "grammar", label: "Grammar", hint: "Capital letters, a/an, I, mixed-up words like 'could of'" },
  { id: "punctuation", label: "Punctuation", hint: "End marks, dialogue commas, unmatched quotes and brackets" },
  { id: "spacing", label: "Spacing", hint: "Double spaces, spaces before or missing after punctuation" },
  { id: "spelling", label: "Common misspellings", hint: "Words like 'recieve', 'alot', 'dont'" },
  { id: "typography", label: "Typography", hint: "Curly quotes, em dashes, ellipses" },
  { id: "style", label: "Style", hint: "Very long sentences, repeated words, '!!'" },
];

export const BOOK_DEFAULTS: Record<Category, boolean> = { grammar: true, punctuation: true, spacing: true, spelling: true, typography: true, style: true };
export const JOURNAL_DEFAULTS: Record<Category, boolean> = { grammar: true, punctuation: true, spacing: true, spelling: true, typography: false, style: false };

// ---------------------------------------------------------------- helpers

const isLetter = (c: string | undefined) => !!c && /\p{L}/u.test(c);
const isUpper = (c: string | undefined) => !!c && /\p{Lu}/u.test(c);
const isLower = (c: string | undefined) => !!c && /\p{Ll}/u.test(c);
const isSpace = (c: string | undefined) => !!c && /\s/u.test(c);
const isDigit = (c: string | undefined) => !!c && c >= "0" && c <= "9";

/** Keeps the first letter's case: ("Alot", "a lot") → "A lot". */
function matchCase(found: string, fix: string): string {
  if (found.length > 1 && found === found.toUpperCase() && /\p{L}{2}/u.test(found)) return fix.toUpperCase();
  if (isUpper(found[0])) return fix[0].toUpperCase() + fix.slice(1);
  return fix;
}

const ABBREVIATIONS = new Set(
  "e.g i.e etc vs mr mrs ms dr st jr sr prof inc ltd co a.m p.m approx no vol fig al cf ca ft oz lb mt gen col capt lt sgt rev dept est min max misc op p pp ch sec".split(" "),
);

/** Words written with a small first letter on purpose. */
const LOWER_START = /^(iPhone|iPad|iPod|iOS|iMac|iCloud|iTunes|eBay|eBook|e-mail|macOS|npm|x)$/;

const TAG_VERBS = "said|asked|replied|whispered|shouted|yelled|muttered|murmured|called|cried|answered|added|explained|continued|began|insisted|snapped|admitted|agreed|lied|sighed|laughed|grinned|smiled|hissed|growled|breathed|repeated|whimpered|stammered|mumbled|demanded|told|warned|offered|promised|suggested|corrected|joked|teased|pleaded|begged|wondered|thought";
const PRONOUNS = "he|she|they|we|you|it";

// ---------------------------------------------------------------- word lists

const MISSPELLINGS: Record<string, string> = {
  alot: "a lot", definately: "definitely", definatly: "definitely", seperate: "separate", seperately: "separately", occured: "occurred", occurence: "occurrence",
  recieve: "receive", recieved: "received", untill: "until", wich: "which", beleive: "believe", beleived: "believed", goverment: "government",
  tommorow: "tomorrow", tommorrow: "tomorrow", tomorow: "tomorrow", accomodate: "accommodate", acheive: "achieve", acheived: "achieved", arguement: "argument",
  begining: "beginning", calender: "calendar", comming: "coming", concious: "conscious", embarass: "embarrass", embarassed: "embarrassed",
  existance: "existence", foward: "forward", freind: "friend", freinds: "friends", gaurd: "guard", happend: "happened", immediatly: "immediately",
  independant: "independent", knowlege: "knowledge", neccessary: "necessary", necesary: "necessary", noticable: "noticeable", occassion: "occasion",
  persue: "pursue", posession: "possession", publically: "publicly", realy: "really", reccomend: "recommend", recomend: "recommend",
  relevent: "relevant", remeber: "remember", succesful: "successful", sucessful: "successful", suprise: "surprise", suprised: "surprised",
  tounge: "tongue", truely: "truly", wierd: "weird", writting: "writing", thier: "their", teh: "the", becuase: "because", becasue: "because",
  dissapoint: "disappoint", dissapointed: "disappointed", dilemna: "dilemma", wether: "whether", wierdly: "weirdly", basicly: "basically",
  finaly: "finally", beggining: "beginning", belive: "believe", buisness: "business", commited: "committed", completly: "completely",
  enviroment: "environment", excercise: "exercise", familar: "familiar", grammer: "grammar", harrass: "harass", hieght: "height",
  interupt: "interrupt", libary: "library", lisence: "license", mispell: "misspell", neice: "niece", peice: "piece", reciept: "receipt",
  rythm: "rhythm", sieze: "seize", vaccuum: "vacuum", akward: "awkward", apparantly: "apparently",
  aquire: "acquire", cemetary: "cemetery", collegue: "colleague", concensus: "consensus", fourty: "forty", greatful: "grateful",
  guage: "gauge", heros: "heroes", ignorence: "ignorance", jist: "gist", liason: "liaison", millenium: "millennium",
  miniscule: "minuscule", mischevious: "mischievous", pharoah: "pharaoh", playwrite: "playwright", privelege: "privilege",
  questionaire: "questionnaire", recieving: "receiving", sargent: "sergeant", supercede: "supersede", threshhold: "threshold",
  irregardless: "regardless",
};

const CONTRACTIONS: Record<string, string> = {
  dont: "don't", doesnt: "doesn't", didnt: "didn't", cant: "can't", isnt: "isn't", wasnt: "wasn't", werent: "weren't", arent: "aren't",
  havent: "haven't", hasnt: "hasn't", hadnt: "hadn't", shouldnt: "shouldn't", couldnt: "couldn't", wouldnt: "wouldn't", mustnt: "mustn't",
  neednt: "needn't", im: "I'm", ive: "I've", youre: "you're", theyre: "they're", thats: "that's", whats: "what's", wheres: "where's",
  theres: "there's", heres: "here's", whos: "who's", shes: "she's", youve: "you've", weve: "we've", theyve: "they've", youll: "you'll",
  theyll: "they'll", itll: "it'll", thatll: "that'll", wouldve: "would've", couldve: "could've", shouldve: "should've", aint: "ain't",
};

/** Doubled words that are fine ("had had", "that that"). */
const DOUBLES_OK = new Set("had that bye ha no yes very really knock tut blah so ho la na hey yeah oh ah well bang boom go there".split(" "));

// ---------------------------------------------------------------- a/an

function startsWithVowelSound(word: string): boolean | null {
  const w = word.replace(/^[^\p{L}\p{N}]+/u, "");
  if (!w) return null;
  if (isDigit(w[0])) {
    // "an 8", "an 11", "an 18"; others take "a".
    return /^(8|11|18)(\D|$)/.test(w) || /^8\d*/.test(w);
  }
  const lower = w.toLowerCase();
  // Initialisms said letter by letter.
  if (w.length >= 2 && w === w.toUpperCase() && /^[A-Z]+$/.test(w)) {
    return "AEFHILMNORSX".includes(w[0]);
  }
  if (/^(hour|honest|honor|honour|heir)/.test(lower)) return true;
  if (/^(uni|use|usu|uti|uto|ura|ure|uri|euro|eu|ewe|one|once|ufo|ute|uv)/.test(lower) || lower === "u") return false;
  return "aeiou".includes(lower[0]);
}

// ---------------------------------------------------------------- the rules

type Push = (start: number, end: number, rule: string, category: Category, message: string, fixes: string[]) => void;

function spacing(t: string, push: Push) {
  for (const m of t.matchAll(/(?<=\S) {2,}(?=\S)/g)) {
    push(m.index, m.index + m[0].length, "double-space", "spacing", "Use one space here.", [" "]);
  }
  for (const m of t.matchAll(/( +)([,;:!?.])/g)) {
    const before = t[m.index - 1];
    const after = t[m.index + m[0].length];
    if (!before || isSpace(before)) continue;
    // Not an ellipsis, a smiley, a decimal (".5") or a list of marks.
    if (m[2] === "." && (after === "." || isDigit(after))) continue;
    if ((m[2] === ":" || m[2] === ";") && after && /[)(DPpO3/\\|]/.test(after)) continue;
    if (after && /[.!?]/.test(after) && m[2] !== ".") continue;
    // "late ,and" becomes "late, and" and "Mo .we" "Mo. we" in one go.
    const fix = isLetter(after) ? `${m[2]} ` : m[2];
    push(m.index, m.index + m[0].length, "space-before", "spacing", `No space before "${m[2]}".`, [fix]);
  }
  for (const m of t.matchAll(/[,;:](?=\p{L})/gu)) {
    const before = t[m.index - 1];
    if (!before || isSpace(before)) continue;
    // "http://", times and ratios are left alone; so are words like "e.g.,i".
    const word = t.slice(t.lastIndexOf(" ", m.index) + 1, m.index);
    if (/[/@]|:\/\/|^\d+$/.test(word)) continue;
    push(m.index, m.index + 1, "space-after", "spacing", `Add a space after "${m[0]}".`, [`${m[0]} `]);
  }
  for (const m of t.matchAll(/[.!?](?=\p{Lu}\p{Ll})/gu)) {
    const start = t.lastIndexOf(" ", m.index) + 1;
    const word = t.slice(start, m.index);
    // "U.S.Army", "J.R.R.Tolkien", "example.Com": abbreviations and names, not two sentences.
    if (m[0] === "." && (word.length < 2 || word.includes(".") || !isLower(word[word.length - 1]))) continue;
    if (/[/@]/.test(word)) continue;
    push(m.index, m.index + 1, "space-after", "spacing", `Add a space after "${m[0]}".`, [`${m[0]} `]);
  }
  for (const m of t.matchAll(/([(\[]) +(?=\S)/g)) {
    push(m.index, m.index + m[0].length, "space-inside", "spacing", `No space after "${m[1]}".`, [m[1]]);
  }
  for (const m of t.matchAll(/(?<=\S) +([)\]])/g)) {
    push(m.index, m.index + m[0].length, "space-inside", "spacing", `No space before "${m[1]}".`, [m[1]]);
  }
}

function sentenceStarts(t: string): number[] {
  const starts: number[] = [];
  // The paragraph's first word, after any opening quotes or brackets.
  const first = t.search(/[\p{L}\p{N}]/u);
  if (first >= 0 && /^[\s"'“‘(\[*_]*$/u.test(t.slice(0, first))) starts.push(first);
  for (const m of t.matchAll(/([.!?]+)(\s+)(["“‘(]?)(?=\p{L})/gu)) {
    const mark = m[1];
    if (mark.length >= 2 && mark.startsWith(".")) continue; // "..." can run on in lower case
    if (mark === ".") {
      const wordStart = Math.max(t.lastIndexOf(" ", m.index), t.lastIndexOf("\n", m.index)) + 1;
      const word = t.slice(wordStart, m.index).replace(/^["“‘(]+/u, "").toLowerCase();
      if (ABBREVIATIONS.has(word) || ABBREVIATIONS.has(word.replace(/\./g, "")) || word.includes(".") || /^\d+$/.test(word) || word.length === 1) continue;
    }
    starts.push(m.index + m[0].length);
  }
  return starts;
}

function grammar(t: string, kind: Kind | undefined, push: Push) {
  // A sentence starts with a capital letter.
  const starts = sentenceStarts(t);
  for (const at of starts) {
    const word = t.slice(at).match(/^[\p{L}\p{N}'’.:/@-]+/u)?.[0] ?? "";
    if (!isLower(word[0]) || LOWER_START.test(word.replace(/[.,]$/, "")) || /[\p{Lu}]/u.test(word.slice(1)) || /:\/\/|^www\.|@/.test(word)) continue;
    // A list item like "a) first" isn't a sentence.
    if (at === 0 && /^\p{L}[).]\s/u.test(t)) continue;
    if (kind === "list" && at === 0) continue;
    push(at, at + 1, "capital", "grammar", "Start the sentence with a capital letter.", [word[0].toUpperCase()]);
  }
  // "i" on its own is "I".
  for (const m of t.matchAll(/(?<=^|[\s"“‘(—-])i(?=$|[\s'’,.!?;:)"”—-])/gu)) {
    if (t.slice(m.index, m.index + 3) === "i.e" || (m.index === 0 && /^i[.)]\s/.test(t)) || starts.includes(m.index)) continue;
    push(m.index, m.index + 1, "i", "grammar", 'Write "I" as a capital letter.', ["I"]);
  }
  // Mixed-up words.
  const swaps: [RegExp, string, string][] = [
    [/\b(could|would|should|must|might) of\b(?! course)/giu, "$1 have", 'Use "have" here, not "of".'],
    [/\b(better|more|less|rather|other|fewer|greater|bigger|smaller|older|younger|taller|shorter|faster|slower|worse|larger|higher|lower|stronger|weaker|easier|harder|sooner|later) then\b/giu, "$1 than", 'For comparisons, use "than".'],
    [/\bwhose (going|coming|been|doing|there|here|next|ready|in charge|that|this)\b/giu, "who's $1", '"Who\'s" means "who is" or "who has".'],
    [/\bits (a|an|the|not|been|going|getting|time to|okay|ok|true|over|so|very|really|too|like|just|me|you|him|her|all right|raining|late|fine)\b/giu, "it's $1", '"It\'s" means "it is" or "it has"; "its" is for ownership.'],
    [/\bit's own\b/giu, "its own", '"Its" (no apostrophe) is for ownership.'],
    [/\byour welcome(?=[.!,]|\s*$)/giu, "you're welcome", '"You\'re welcome" means "you are welcome".'],
    [/\b(get|got|getting|be|been|am|is|are|was|were|i'm|im) use to\b/giu, "$1 used to", 'It\'s "used to" here.'],
    [/\bsuppose to\b/giu, "supposed to", 'It\'s "supposed to".'],
    [/\bfor all intensive purposes\b/giu, "for all intents and purposes", 'The phrase is "for all intents and purposes".'],
    [/\b(could|would|should)n't of\b/giu, "$1n't have", 'Use "have" here, not "of".'],
  ];
  for (const [re, fix, message] of swaps) {
    for (const m of t.matchAll(re)) {
      const replaced = m[0].replace(new RegExp(re.source, re.flags.replace("g", "")), fix);
      push(m.index, m.index + m[0].length, "word-choice", "grammar", message, [matchCase(m[0], replaced)]);
    }
  }
  // a / an.
  for (const m of t.matchAll(/(?<![\p{L}'’-])(a|an|A|An|AN)\s+([\p{L}\p{N}][\p{L}\p{N}'’-]*)/gu)) {
    const [, article, next] = m;
    if (article === "A" && m.index > 0 && !/[\s"“(]/.test(t[m.index - 1])) continue;
    // "Plan A is", "vitamin A": a capital A after a word that isn't the sentence start is a name.
    if (article === "A" && m.index > 0 && !starts.includes(m.index)) continue;
    const vowel = startsWithVowelSound(next);
    if (vowel === null) continue;
    const isAn = article.toLowerCase() === "an";
    if (vowel && !isAn) push(m.index, m.index + article.length, "a-an", "grammar", `Use "an" before "${next}".`, [matchCase(article, "an")]);
    if (!vowel && isAn) push(m.index, m.index + article.length, "a-an", "grammar", `Use "a" before "${next}".`, [matchCase(article, "a")]);
  }
}

function punctuation(t: string, kind: Kind | undefined, push: Push) {
  // Dialogue: '"Done." she said' takes a comma.
  for (const m of t.matchAll(new RegExp(`\\.(["”])\\s+(?=(?:${PRONOUNS})\\s+(?:${TAG_VERBS})\\b|(?:${TAG_VERBS})\\s)`, "gu"))) {
    push(m.index, m.index + 1, "dialogue", "punctuation", "Dialogue followed by a tag (\"she said\") ends with a comma inside the quote.", [","]);
  }
  // '"Done," She said' takes a small letter.
  for (const m of t.matchAll(new RegExp(`[,](["”])\\s+(He|She|They|We|You|It)(?=\\s+(?:${TAG_VERBS})\\b)`, "gu"))) {
    const at = m.index + m[0].length - m[2].length;
    push(at, at + 1, "dialogue", "punctuation", "After a comma, the dialogue tag carries on the sentence in lower case.", [m[2][0].toLowerCase()]);
  }
  // Doubled marks.
  for (const m of t.matchAll(/([,;:])\1+/g)) {
    push(m.index, m.index + m[0].length, "doubled", "punctuation", `One "${m[1]}" is enough.`, [m[1]]);
  }
  for (const m of t.matchAll(/(?<!\.)\.\.(?!\.)/g)) {
    push(m.index, m.index + 2, "doubled", "punctuation", 'Two dots: use one, or three for an ellipsis.', [".", "…"]);
  }
  // Quotes and brackets that don't match.
  const straight = [...t.matchAll(/"/g)];
  if (straight.length % 2 === 1) {
    const last = straight[straight.length - 1].index;
    push(last, last + 1, "unmatched", "punctuation", "This quote mark isn't closed (or opened).", []);
  }
  let open = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "“") open++;
    if (t[i] === "”") {
      if (open === 0) push(i, i + 1, "unmatched", "punctuation", "This closing quote mark has no opening one.", []);
      else open--;
    }
  }
  for (const [o, c] of [["(", ")"], ["[", "]"]] as const) {
    const stack: number[] = [];
    for (let i = 0; i < t.length; i++) {
      if (t[i] === o) stack.push(i);
      if (t[i] === c) {
        // "a)" and "1)" at the start are list markers.
        if (stack.length === 0) {
          const smiley = c === ")" && /[:;=]-?$/.test(t.slice(Math.max(0, i - 2), i));
          if (!smiley && !(i <= 3 && /^[\p{L}\p{N}]+$/u.test(t.slice(0, i)))) push(i, i + 1, "unmatched", "punctuation", `This "${c}" has no "${o}".`, []);
        } else stack.pop();
      }
    }
    for (const i of stack) push(i, i + 1, "unmatched", "punctuation", `This "${o}" isn't closed.`, []);
  }
  // A full sentence ends with a mark.
  if (kind !== "heading" && kind !== "list") {
    const trimmed = t.replace(/\s+$/u, "");
    const words = trimmed.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
    const listy = /^\s*([-*•]|\d+[.)])\s/u.test(t);
    const end = trimmed.length;
    const last = trimmed[end - 1];
    if (words.length >= 6 && !listy && isUpper(trimmed.match(/[\p{L}]/u)?.[0])) {
      if (isLetter(last) || isDigit(last)) {
        push(end, end, "end-mark", "punctuation", "End the sentence with a full stop, question mark or exclamation mark.", ["."]);
      } else if ((last === "”" || last === '"') && (isLetter(trimmed[end - 2]) || isDigit(trimmed[end - 2]))) {
        push(end - 1, end, "end-mark", "punctuation", "End what's said with a mark inside the quote.", [`.${last}`]);
      }
    }
  }
}

function spelling(t: string, push: Push) {
  for (const m of t.matchAll(/(?<![\p{L}'’-])\p{L}+(?![\p{L}'’-])/gu)) {
    const lower = m[0].toLowerCase();
    const fix = MISSPELLINGS[lower];
    if (fix) {
      const message = lower === "irregardless" ? 'Use "regardless".' : `Did you mean "${fix}"?`;
      push(m.index, m.index + m[0].length, "spelling", "spelling", message, [matchCase(m[0], fix)]);
      continue;
    }
    const c = CONTRACTIONS[lower];
    // "Im" is also a short name; only fix it when it's clearly "I'm".
    if (c && !(lower === "im" && m[0] !== "im") && !(lower === "cant" && t.slice(m.index + 4, m.index + 5) === "-")) {
      push(m.index, m.index + m[0].length, "apostrophe", "spelling", `Add the apostrophe: "${c}".`, [lower === "im" || lower === "ive" ? c : matchCase(m[0], c)]);
    }
  }
}

function style(t: string, push: Push) {
  for (const m of t.matchAll(/\b(\p{L}+)(\s+)\1\b/giu)) {
    const w = m[1].toLowerCase();
    if (DOUBLES_OK.has(w) || m[2].includes("\n")) continue;
    push(m.index, m.index + m[0].length, "repeated", "style", `"${m[1]}" twice in a row.`, [m[1]]);
  }
  for (const m of t.matchAll(/!{2,}|\?{2,}|[!?]{3,}/g)) {
    push(m.index, m.index + m[0].length, "marks", "style", "One mark is enough in prose.", [m[0][0] === "?" && m[0].includes("!") ? "?!" : m[0][0]]);
  }
  // Very long sentences.
  let start = 0;
  for (const m of [...t.matchAll(/[.!?…]+["”’)]*(?=\s|$)/gu), { index: t.length, 0: "" } as unknown as RegExpMatchArray]) {
    const end = (m.index ?? t.length) + m[0].length;
    const sentence = t.slice(start, end);
    const words = sentence.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    if (words > 40) {
      const lead = sentence.length - sentence.trimStart().length;
      push(start + lead, end, "long", "style", `This sentence is ${words} words long. Think about splitting it.`, []);
    }
    start = end;
  }
}

function typography(t: string, push: Push) {
  for (const m of t.matchAll(/--+/g)) {
    push(m.index, m.index + m[0].length, "dash", "typography", "Use an em dash (—).", ["—"]);
  }
  for (const m of t.matchAll(/(?<!\.)\.\.\.(?!\.)/g)) {
    push(m.index, m.index + 3, "ellipsis", "typography", "Use an ellipsis character (…).", ["…"]);
  }
  for (const m of t.matchAll(/["']/g)) {
    const curly = curlyFor(t, m.index);
    push(m.index, m.index + 1, "quotes", "typography", m[0] === '"' ? "Use a curly quote mark." : "Use a curly apostrophe.", [curly]);
  }
}

/** The curly mark for the straight quote at `i`. */
function curlyFor(t: string, i: number): string {
  const c = t[i];
  const before = t[i - 1];
  const after = t[i + 1];
  const opening = !before || isSpace(before) || /[(\[{“‘—–-]/.test(before);
  if (c === '"') return opening ? "“" : "”";
  // Apostrophes inside or after words, and in "'90s", "'em", "'tis", "'cause".
  if (!opening) return "’";
  if (/^'(\d\d|em\b|tis\b|twas\b|cause\b|til\b|n\b)/i.test(t.slice(i))) return "’";
  return after && !isSpace(after) ? "‘" : "’";
}

/** All straight quotes, "--" and "..." in a text made typographic. */
export function smarten(t: string): string {
  let out = "";
  for (let i = 0; i < t.length; i++) out += t[i] === '"' || t[i] === "'" ? curlyFor(t, i) : t[i];
  return out.replace(/(?<!\.)\.\.\.(?!\.)/g, "…").replace(/--+/g, "—");
}

// ---------------------------------------------------------------- checking

function enabled(opts: CheckOptions | undefined, c: Category): boolean {
  return opts?.categories?.[c] ?? BOOK_DEFAULTS[c];
}

/** Checks one paragraph (or heading, or list item). */
export function check(text: string, opts?: CheckOptions): Issue[] {
  const issues: Issue[] = [];
  const ignore = opts?.ignore ? new Set(opts.ignore) : null;
  const push: Push = (start, end, rule, category, message, fixes) => {
    if (!enabled(opts, category)) return;
    const key = `${rule}:${text.slice(start, end).toLowerCase()}`;
    if (ignore?.has(key) || ignore?.has(rule)) return;
    issues.push({ start, end, rule, category, message, fixes, key });
  };
  if (!text.trim()) return issues;
  spacing(text, push);
  grammar(text, opts?.kind, push);
  punctuation(text, opts?.kind, push);
  spelling(text, push);
  style(text, push);
  typography(text, push);
  // Earliest first; where two fixes overlap, the more important one stays.
  // Notes without a fix (a long sentence, an unclosed quote) never clash.
  const rank: Record<Category, number> = { spelling: 0, grammar: 1, punctuation: 2, spacing: 3, style: 4, typography: 5 };
  issues.sort((a, b) => a.start - b.start || rank[a.category] - rank[b.category]);
  const kept: Issue[] = [];
  for (const i of issues) {
    const clash = i.fixes.length === 0 ? undefined : kept.find((k) => k.fixes.length > 0 && i.start < Math.max(k.end, k.start + 1) && k.start < Math.max(i.end, i.start + 1));
    if (!clash) kept.push(i);
    else if (rank[i.category] < rank[clash.category]) kept.splice(kept.indexOf(clash), 1, i);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** Checks text with several lines (a journal entry): each line is a paragraph. */
export function checkText(text: string, opts?: CheckOptions): Issue[] {
  const out: Issue[] = [];
  let at = 0;
  for (const line of text.split("\n")) {
    const kind: Kind | undefined = /^\s*([-*•]|\d+[.)])\s/.test(line) ? "list" : /^\s*#/.test(line) ? "heading" : opts?.kind;
    for (const i of check(line, { ...opts, kind })) out.push({ ...i, start: i.start + at, end: i.end + at });
    at += line.length + 1;
  }
  return out;
}

export function applyFix(text: string, issue: Issue, fix: string): string {
  return text.slice(0, issue.start) + fix + text.slice(issue.end);
}

/** Applies the first fix of each issue (last first, so places stay right). */
export function fixAll(text: string, issues: Issue[]): string {
  let out = text;
  for (const i of [...issues].sort((a, b) => b.start - a.start)) {
    if (i.fixes.length) out = applyFix(out, i, i.fixes[0]);
  }
  return out;
}

/** Words the way a word processor counts them (the same as Kakusei's Rust side). */
export function countWords(text: string): number {
  return text.split(/[\s\u2014\u2013]+/u).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
