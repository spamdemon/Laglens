// node --test scripts/
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIssue, plain, readData, summarize, summaryTitle } from "./weekly-diagnostics.mjs";

const block = (data) => "```json kakusei-diagnostics\n" + JSON.stringify(data) + "\n```";

const data = (over = {}) => ({
  v: 1,
  app: "0.7.0",
  os: "Windows 11 Home 24H2",
  build: "26100",
  score: 62,
  counts: { critical: 1, warning: 2, info: 1, good: 5 },
  cpuThreads: 12,
  ramGb: 16,
  ramUsedPercent: 71,
  gpu: "NVIDIA GeForce RTX 3060",
  systemDrive: { kind: "ssd", freeGb: 41, sizeGb: 476 },
  laptop: false,
  findings: [
    ["memory.pressure", "critical", 1, 0],
    ["startup.heavy", "warning", 1, 0],
    ["gpu.driver_old", "warning", 0, 0],
    ["power.plan", "good", 0, 0],
  ],
  couldntRead: 0,
  network: { pingMs: 18, jitterMs: 3, lossPercent: 0, viaVpn: false },
  ...over,
});

// The body GitHub writes for an issue made with the diagnostics form.
const form = (report, what = "_No response_") => `### Report\n\n${report}\n\n### What happened? (optional)\n\n${what}`;

const report = (d) =>
  [
    "# Kakusei report",
    "",
    "## Findings",
    "",
    "### Fix now: Memory is nearly full (`memory.pressure`)",
    "",
    "### Warning: 9 apps start with Windows (`startup.heavy`)",
    "",
    "### Warning: Graphics driver is 14 months old (`gpu.driver_old`)",
    "",
    block(d),
  ].join("\n");

const issue = (number, d, what, user = number) => ({
  number,
  user: { id: user },
  created_at: "2026-12-08T10:00:00Z",
  body: form(d === null ? "I pasted nothing useful" : report(d), what),
});

test("reads the block Kakusei writes", () => {
  const d = readData(report(data()));
  assert.equal(d.app, "0.7.0");
  assert.equal(d.score, 62);
  assert.equal(d.pingMs, 18);
  assert.deepEqual(d.findings[0], { id: "memory.pressure", severity: "critical", button: true, hardware: false });
  assert.equal(d.findings.length, 4);
});

test("rejects blocks that aren't Kakusei's", () => {
  assert.equal(readData("no block here"), null);
  assert.equal(readData("```json kakusei-diagnostics\n{not json\n```"), null);
  assert.equal(readData(block({ ...data(), v: 99 })), null);
  assert.equal(readData(block({ ...data(), score: 400 })), null);
  assert.equal(readData(block({ ...data(), findings: "lots" })), null);
});

test("drops odd values instead of trusting them", () => {
  const d = readData(
    block(
      data({
        app: "0.7.0 <img src=x>",
        os: "Windows\u0000 11",
        findings: [["ok.id", "warning", 1, 0], ["bad id with spaces", "warning", 1, 0], ["x", "nuclear", 1, 0], "nope"],
        network: { pingMs: -5, lossPercent: 3, viaVpn: "yes" },
      }),
    ),
  );
  assert.equal(d.app, "unknown");
  assert.equal(d.os, "Windows  11");
  assert.deepEqual(d.findings.map((f) => f.id), ["ok.id"]);
  assert.equal(d.pingMs, null);
  assert.equal(d.lossPercent, 3);
  assert.equal(d.viaVpn, false);
});

test("reads the form: titles, comment, and Windows line endings", () => {
  const r = parseIssue({ ...issue(5, data(), "Roblox stutters every few seconds"), body: issue(5, data(), "Roblox stutters every few seconds").body.replace(/\n/g, "\r\n") });
  assert.equal(r.number, 5);
  assert.equal(r.data.score, 62);
  assert.equal(r.titles.get("startup.heavy"), "9 apps start with Windows");
  assert.equal(r.comment, "Roblox stutters every few seconds");
  assert.equal(parseIssue(issue(6, data())).comment, null);
});

test("plain text can't mention, link or format", () => {
  const t = plain("hi @someone see [this](https://x.example) | <b>bold</b> `code`");
  assert.ok(!/@[a-z]/.test(t), t);
  assert.ok(!t.includes("](") || t.includes("\\]("), t);
  assert.ok(t.includes("\\|") && t.includes("\\<b\\>") && t.includes("\\`"), t);
  assert.equal(plain("a".repeat(200), 10).length, 10);
});

test("the summary adds up", () => {
  const from = new Date("2026-12-01T09:23:00Z");
  const to = new Date("2026-12-08T09:23:00Z");
  const reports = [
    issue(10, data()),
    issue(11, data({ score: 80, findings: [["startup.heavy", "warning", 1, 0], ["ram.small", "warning", 0, 1]], couldntRead: 2 }), "Fortnite drops to 30 fps @devs ```rm -rf```"),
    issue(12, data({ app: "0.6.0", score: 41, os: "Windows 10 Pro 22H2", ramGb: 8, systemDrive: { kind: "hdd", freeGb: 9, sizeGb: 931 }, laptop: true, network: { pingMs: 40, jitterMs: 9, lossPercent: 2.5, viaVpn: true } })),
    issue(13, null, "Here is my report", 10),
  ].map(parseIssue);
  const s = summarize(reports, from, to, "spamdemon/Laglens");

  assert.match(s, /\*\*4 reports\*\* from 3 people, 2026-12-01 to 2026-12-08/);
  assert.match(s, /Average 61, median 62, lowest 41, highest 80/);
  assert.match(s, /\| 0\.7\.0 \| 2 \| 71 \|/);
  assert.match(s, /\| 0\.6\.0 \| 1 \| 41 \|/);
  // startup.heavy is in all three readable reports, memory.pressure and the driver in two.
  assert.match(s, /\| 9 apps start with Windows \(`startup\.heavy`\) \| 3 \| 100% \| Warning \| yes \|/);
  assert.match(s, /\| Memory is nearly full \(`memory\.pressure`\) \| 2 \| 67% \| Fix now \| yes \|/);
  assert.match(s, /\| `ram\.small` \| 1 \| 33% \| Warning \| hardware \|/);
  // The driver has no button and isn't hardware; small RAM is hardware, so it's not a "no button" problem.
  const noButton = s.slice(s.indexOf("## No button yet"), s.indexOf("## Couldn't read"));
  assert.match(noButton, /Graphics driver is 14 months old \(`gpu\.driver_old`\): 2 reports \(67%\)/);
  assert.doesNotMatch(noButton, /ram\.small/);
  assert.match(s, /1 of 3 reports \(33%\) say Kakusei couldn't read something: #11/);
  assert.match(s, /RAM: 9 to 16 GB: 2, 8 GB or less: 1/);
  assert.match(s, /hard disk \(not an SSD\): 1 of 3; under 20 GB free: 1/);
  assert.match(s, /median ping 18 ms, packet loss of 1% or more in 1, through a VPN in 1/);
  assert.match(s, /## Reports Kakusei couldn't read\n\n#13:/);
  // Comments are quoted as code: no mention, and a fence inside can't break out.
  assert.match(s, /#11 \(Kakusei 0\.7\.0, score 80\):\n\n```text\nFortnite drops to 30 fps @devs '''rm -rf'''\n```/);
  assert.match(s, /#13:\n\n```text\nHere is my report\n```/);
  assert.match(s, /## Reports\n\n#10, #11, #12, #13/);
  assert.equal(summaryTitle(4, from, to), "Diagnostics summary 2026-12-01 to 2026-12-08: 4 reports");
});

test("a problem listed twice in one report counts once, at its worst", () => {
  const d = data({ findings: [["process.heavy", "info", 0, 0], ["process.heavy", "warning", 1, 0]] });
  const s = summarize([parseIssue(issue(1, d))], new Date("2026-12-01"), new Date("2026-12-08"));
  assert.match(s, /\| `process\.heavy` \| 1 \| 100% \| Warning \| yes \|/);
});

test("a week with only good reports", () => {
  const r = parseIssue(issue(1, data({ findings: [["power.plan", "good", 0, 0]] })));
  const s = summarize([r], new Date("2026-12-01"), new Date("2026-12-08"));
  assert.match(s, /\*\*1 report\*\* from 1 person/);
  assert.match(s, /None: every report looked good\./);
  assert.doesNotMatch(s, /## No button yet/);
  assert.doesNotMatch(s, /## What people wrote/);
});
