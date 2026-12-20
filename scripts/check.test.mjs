// node --test scripts/ : Kakusei's offline punctuation and grammar check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { check, checkText, fixAll, smarten, JOURNAL_DEFAULTS } from "../src/writing/check.ts";

const rules = (t, o) => check(t, o).map((i) => i.rule);
const fixed = (t, o) => fixAll(t, check(t, o));

test("spacing", () => {
  assert.equal(fixed("It was  late ,and cold.", { categories: { typography: false } }), "It was late, and cold.");
  assert.equal(fixed("He left.Then she came ( slowly ) home."), "He left. Then she came (slowly) home.");
  // A space on the wrong side of a full stop moves in one fix (found in the Journal).
  assert.equal(fixed("We met Mo .We had fun.", { categories: { typography: false } }), "We met Mo. We had fun.");
  assert.equal(fixed("Really ?Yes.", { categories: { typography: false } }), "Really? Yes.");
  assert.deepEqual(rules("Visit https://example.com at 3:15 or 1,000 times. Wait ... what? Nice :)", { categories: { typography: false } }), []);
  assert.deepEqual(rules("The U.S.Army and J.R.R.Tolkien met."), []);
});

test("capitals, I and a/an", () => {
  assert.equal(fixed("the end. then i left, and i'm glad.", { categories: { typography: false } }), "The end. Then I left, and I'm glad.");
  assert.equal(fixed("She bought a apple and an car, an hour and a unicorn."), "She bought an apple and a car, an hour and a unicorn.");
  assert.deepEqual(rules("An FBI agent wore a UFO hat and an MRI badge with a one-time pass for a user."), []);
  assert.deepEqual(rules("Plan A is fine. I.e. the plan. Mr. smith? No: e.g. this. It costs 5 p.m. tonight."), []);
  assert.deepEqual(rules("My iPhone died... then it worked again.", { categories: { typography: false } }), []);
  assert.deepEqual(rules("a) first\n"), [], "a list marker isn't a sentence");
});

test("mixed-up words", () => {
  assert.equal(fixed("I could of gone, but its a long way and your welcome."), "I could have gone, but it's a long way and you're welcome.");
  assert.equal(fixed("Better then nothing. Whose going? It's own way."), "Better than nothing. Who's going? Its own way.");
  assert.deepEqual(rules("I would of course help. Your welcome mat is here. Its own way."), []);
  assert.equal(fixed("I'm use to it, we were suppose to go."), "I'm used to it, we were supposed to go.");
});

test("dialogue punctuation", () => {
  assert.equal(fixed("\u201cI'm done.\u201d she said.", { categories: { typography: false } }), "\u201cI'm done,\u201d she said.");
  assert.equal(fixed("\u201cI'm done,\u201d She said.", { categories: { typography: false } }), "\u201cI'm done,\u201d she said.");
  assert.deepEqual(rules("\u201cStop!\u201d he cried. \u201cI'm done.\u201d She left.", { categories: { typography: false } }), []);
});

test("end marks, quotes and brackets", () => {
  assert.equal(fixed("This is a whole sentence without an ending"), "This is a whole sentence without an ending.");
  assert.deepEqual(rules("Short fragment"), [], "short lines and fragments are fine");
  assert.deepEqual(rules("A heading that is long enough to count here", { kind: "heading" }), []);
  assert.deepEqual(rules("\u201cIt went on and on, all the way to the sea.", { categories: { typography: false } }), [], "dialogue can run into the next paragraph");
  assert.ok(rules("He said (quietly that he was leaving.").includes("unmatched"));
  assert.ok(rules("He said quietly) that he was leaving.").includes("unmatched"));
  assert.deepEqual(rules("1) first item"), []);
  assert.equal(fixed("Wait,, what?! No!!"), "Wait, what?! No!");
});

test("misspellings and apostrophes", () => {
  assert.equal(fixed("I dont recieve alot of mail, im sure."), "I don't receive a lot of mail, I'm sure.");
  assert.equal(fixed("Definately weird."), "Definitely weird.");
  assert.deepEqual(rules("Im Sommer. Lets go. Well, were they there?"), []);
});

test("style: repeated words, long sentences", () => {
  assert.equal(fixed("It was the the best."), "It was the best.");
  assert.deepEqual(rules("He had had enough. No no no!"), []);
  const long = Array.from({ length: 45 }, (_, i) => `word${i}`).join(" ") + ".";
  assert.ok(rules("Short one. " + long).includes("long"));
  assert.ok(!check("It was the the best.", { categories: JOURNAL_DEFAULTS }).some((i) => i.rule === "repeated"), "style is off in the journal by default");
});

test("typography", () => {
  assert.equal(smarten(`"Don't," she said -- 'it's the '90s'...`), "\u201cDon\u2019t,\u201d she said \u2014 \u2018it\u2019s the \u201990s\u2019\u2026");
  assert.equal(fixed(`He said "hi" -- then left...`), "He said \u201chi\u201d \u2014 then left\u2026");
  assert.ok(!check(`He said "hi".`, { categories: JOURNAL_DEFAULTS }).some((i) => i.category === "typography"));
});

test("ignoring and many lines", () => {
  const issues = check("i went home.");
  assert.equal(issues.length, 1);
  assert.deepEqual(check("i went home.", { ignore: [issues[0].key] }), []);
  const text = "first line here.\nsecond line ,here.";
  const all = checkText(text);
  assert.deepEqual(all.map((i) => text.slice(i.start, i.end)), ["f", "s", " ,"]);
  assert.equal(fixAll(text, all), "First line here.\nSecond line, here.");
  assert.deepEqual(check("   "), []);
});
