// Diagnostics: the scan as a report that Claude (or the developer) can work
// from. Two versions of it:
//
// - claudeReport: everything, for "Copy report for Claude".
// - issueReport: the same plus a machine-readable block, for "Send to the
//   developer", which goes into a public GitHub issue. The weekly summary
//   (scripts/weekly-diagnostics.mjs) reads that block.
//
// Both leave private details out: user names in folder paths, e-mail and
// network addresses, Wi-Fi and VPN connection names. Only free text goes
// through `scrub`; hardware and Windows versions are written from their own
// fields, so a version number is never mistaken for an address.

import type { ChangeRecord, Finding, ScanReport, Severity, VpnStatus } from "./types";

export interface DiagnosticsInput {
  scan: ScanReport;
  vpn?: VpnStatus | null;
  changes?: ChangeRecord[] | null;
}

/** Bumped when the machine-readable block changes shape. */
export const DIAGNOSTICS_VERSION = 1;

const SEV: Record<Severity, string> = { critical: "Fix now", warning: "Warning", info: "Tip", good: "Looks good" };
const GiB = 1024 ** 3;
const gb = (b: number) => `${(b / GiB).toFixed(b >= 10 * GiB ? 0 : 1)} GB`;

/** Removes user names from paths, e-mail addresses and IPv4 addresses. A
 *  user folder's name can have spaces ("C:\\Users\\Ryan Smith\\..."): it runs
 *  up to the next slash when one follows soon, otherwise up to the next space. */
export function scrub(text: string): string {
  return text
    .replace(/([A-Za-z]:[\\/]+Users[\\/]+)(?:[^\\/"':\n]{1,40}(?=[\\/])|[^\\/"'\s]+)/gi, "$1<you>")
    .replace(/(\/(?:home|Users)\/)(?:[^/"':\n]{1,40}(?=\/)|[^/"'\s]+)/g, "$1<you>")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<e-mail>")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "<address>");
}

function osLine(s: ScanReport): string {
  const o = s.snapshot.os;
  return o.kernel && !o.name.includes(o.kernel) ? `${o.name} (build ${o.kernel})` : o.name;
}

function systemDisk(s: ScanReport) {
  return s.snapshot.disks.find((d) => d.isSystem) ?? s.snapshot.disks[0] ?? null;
}

/** The machine-readable part: no free text at all. */
export function diagnosticsData(input: DiagnosticsInput) {
  const s = input.scan;
  const snap = s.snapshot;
  const sys = systemDisk(s);
  const net = input.vpn?.withoutVpn ?? input.vpn?.withVpn ?? null;
  return {
    v: DIAGNOSTICS_VERSION,
    app: s.appVersion,
    os: snap.os.name,
    build: snap.os.kernel || null,
    score: s.score,
    counts: s.counts,
    cpuThreads: snap.cpu.logicalCores,
    ramGb: Math.round((snap.memory.installedBytes ?? snap.memory.totalBytes) / GiB),
    ramUsedPercent: Math.round((snap.memory.usedBytes / Math.max(1, snap.memory.totalBytes)) * 100),
    gpu: snap.gpus[0]?.name ?? null,
    systemDrive: sys ? { kind: sys.kind, freeGb: Math.round(sys.availableBytes / GiB), sizeGb: Math.round(sys.totalBytes / GiB) } : null,
    laptop: snap.power?.hasBattery ?? null,
    // id, severity, whether Kakusei has a button for it, whether it's a hardware limit
    findings: s.findings.map((f) => [f.id, f.severity, f.action ? 1 : 0, f.hardware ? 1 : 0] as const),
    couldntRead: snap.collectionErrors.length,
    network: net
      ? { pingMs: Math.round(net.pingMs), jitterMs: Math.round(net.jitterMs), lossPercent: net.lossPercent, viaVpn: net === input.vpn?.withVpn }
      : null,
  };
}

function findingBlock(f: Finding): string {
  const lines = [`### ${SEV[f.severity]}: ${scrub(f.title)} (\`${f.id}\`)`, "", scrub(f.detail)];
  if (f.fix) lines.push("", `How to fix: ${scrub(f.fix)}`);
  if (f.action) lines.push("", `Kakusei can do it: "${f.action.label}" button`);
  else if (f.shortcut) lines.push("", `Kakusei links to: ${f.shortcut.label}`);
  if (f.hardware) lines.push("", "Hardware limit (not counted in the score).");
  return lines.join("\n");
}

function pcLines(s: ScanReport): string[] {
  const snap = s.snapshot;
  const m = snap.memory;
  const out = [`- Windows: ${osLine(s)}`];
  out.push(
    `- CPU: ${snap.cpu.brand} (${snap.cpu.physicalCores ?? "?"} cores, ${snap.cpu.logicalCores} threads), ${Math.round(snap.cpu.usagePercent)}% busy`,
  );
  const usable = m.installedBytes && m.installedBytes - m.totalBytes >= GiB ? ` (${gb(m.installedBytes)} installed)` : "";
  const split = m.appsBytes != null ? `: Windows ${gb(m.usedBytes - m.appsBytes)}, apps ${gb(m.appsBytes)}` : "";
  out.push(`- RAM: ${gb(m.totalBytes)} usable${usable}, ${Math.round((m.usedBytes / Math.max(1, m.totalBytes)) * 100)}% in use${split}`);
  for (const g of snap.gpus) {
    out.push(`- Graphics: ${g.name}${g.driverDate ? `, driver from ${g.driverDate}` : ""}${g.vramBytes ? `, ${gb(g.vramBytes)}` : ""}`);
  }
  for (const d of snap.displays) {
    out.push(`- Display: ${d.width}×${d.height} at ${d.currentHz} Hz (up to ${d.maxHzAtResolution} Hz)${d.isPrimary ? ", main" : ""}`);
  }
  for (const d of snap.disks) {
    out.push(`- Drive ${d.mountPoint.replace(/\\$/, "")} ${d.kind.toUpperCase()}: ${gb(d.availableBytes)} free of ${gb(d.totalBytes)}${d.isSystem ? " (Windows)" : ""}`);
  }
  const p = snap.power;
  if (p) {
    const parts = [p.planName && `plan "${p.planName}"`, p.powerMode && `mode ${p.powerMode}`, p.hasBattery ? (p.onBattery ? "on battery" : "plugged in") : "desktop"];
    out.push(`- Power: ${parts.filter(Boolean).join(", ")}`);
  }
  out.push(`- Up for ${Math.round(snap.uptimeSecs / 3600)} hours${snap.pendingReboot ? ", waiting for a restart" : ""}`);
  return out;
}

function settingsLines(s: ScanReport): string[] {
  const g = s.snapshot.gaming;
  const t = s.snapshot.tweaks;
  const yn = (v: boolean | null | undefined) => (v == null ? "unknown" : v ? "on" : "off");
  const out: string[] = [];
  if (g) out.push(`- Game Mode ${yn(g.gameModeEnabled)}, background recording ${yn(g.backgroundRecordingEnabled)}, hardware GPU scheduling ${yn(g.hagsEnabled)}`);
  if (t) {
    out.push(
      `- Mouse acceleration ${yn(t.mouseAcceleration)}, animations ${yn(t.animations)}, transparency ${yn(t.transparency)}, Storage Sense ${yn(t.storageSense)}`,
    );
    out.push(`- Sticky Keys pop-up shortcuts ${yn(t.keyShortcuts)}, End task in the taskbar ${t.endTask === null ? "not in this Windows" : yn(t.endTask)}`);
  }
  if (s.snapshot.memoryIntegrity != null) out.push(`- Memory Integrity ${yn(s.snapshot.memoryIntegrity)}`);
  const r = s.snapshot.roblox;
  if (r?.installed) {
    out.push(
      `- Roblox installed${r.launcher ? ` (with ${r.launcher})` : ""}: FPS cap ${r.fpsCap ?? "default"}, graphics ${r.graphicsQuality === 0 ? "automatic" : (r.graphicsQuality ?? "unknown")}`,
    );
  }
  return out;
}

function networkLines(vpn: VpnStatus | null | undefined): string[] {
  if (!vpn) return [];
  const out: string[] = [];
  const line = (label: string, p: NonNullable<VpnStatus["withVpn"]>) =>
    `- ${label}: ${Math.round(p.pingMs)} ms ping, ${Math.round(p.jitterMs)} ms jitter, ${p.lossPercent}% lost${p.robloxMs != null ? `, Roblox ${Math.round(p.robloxMs)} ms` : ""}`;
  if (vpn.withoutVpn) out.push(line("Last check without a VPN", vpn.withoutVpn));
  if (vpn.withVpn) out.push(line("Last check with a VPN", vpn.withVpn));
  if (vpn.comparison) out.push(`- ${vpn.comparison.title}`);
  const apps = vpn.apps.map((a) => a.name);
  if (vpn.connections.length || apps.length) {
    out.push(`- VPNs: ${[vpn.connections.length ? `${vpn.connections.length} Windows VPN connection(s)` : null, ...apps].filter(Boolean).join(", ")}`);
  }
  return out;
}

const date = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";

/** Everything, for pasting into Claude. */
export function claudeReport(input: DiagnosticsInput): string {
  const s = input.scan;
  const snap = s.snapshot;
  const shown = s.findings.filter((f) => f.severity !== "good");
  const good = s.findings.filter((f) => f.severity === "good");
  const out: string[] = [
    "# Kakusei report",
    "",
    `Kakusei ${s.appVersion} · scanned ${date(snap.collectedAtUnix)}`,
    "",
    "> For Claude: this is a read-only report from Kakusei, a free Windows PC optimizer (github.com/spamdemon/Laglens). " +
      "Each finding has an id, what Kakusei saw and how to fix it. Use it to explain in plain English what slows this PC down " +
      "and what to do first. If you're working on Kakusei itself, look for findings that don't match the numbers, problems " +
      "without a button, and anything under \"Couldn't read\". User names, paths, e-mail and network addresses were removed.",
    "",
    "## Summary",
    "",
    `- Score: ${s.score}/100: ${s.verdict}`,
    `- ${s.counts.critical ?? 0} to fix now, ${s.counts.warning ?? 0} warnings, ${s.counts.info ?? 0} tips, ${s.counts.good ?? 0} look good`,
    "",
    "## This PC",
    "",
    ...pcLines(s),
    "",
    "## Findings",
    "",
    ...(shown.length ? shown.map(findingBlock).flatMap((b) => [b, ""]) : ["Nothing to fix.", ""]),
  ];
  if (good.length) out.push("## Looks good", "", ...good.map((f) => `- ${scrub(f.title)} (\`${f.id}\`)`), "");
  out.push(
    "## Busiest apps",
    "",
    "| App | Copies | CPU | RAM |",
    "|---|---|---|---|",
    ...snap.processes.slice(0, 12).map((p) => `| ${scrub(p.name)} | ${p.instances} | ${p.cpuPercent.toFixed(1)}% | ${gb(p.memoryBytes)} |`),
    "",
  );
  const startup = snap.startupItems ?? [];
  if (startup.length) {
    out.push("## Startup apps", "", ...startup.map((i) => `- ${scrub(i.name)}: ${i.enabled ? "on" : "off"}, advice: ${i.advice} (${scrub(i.adviceReason)})`), "");
  }
  const settings = settingsLines(s);
  if (settings.length) out.push("## Settings Kakusei checks", "", ...settings, "");
  const net = networkLines(input.vpn);
  if (net.length) out.push("## Network", "", ...net, "");
  const changes = (input.changes ?? []).slice(0, 15);
  if (changes.length) {
    out.push(
      "## Recent changes Kakusei made",
      "",
      ...changes.map((c) => `- ${date(c.appliedAtUnix)}: ${scrub(c.title)}${c.undoneAtUnix ? " (undone)" : ""}`),
      "",
    );
  }
  if (snap.collectionErrors.length) out.push("## Couldn't read", "", ...snap.collectionErrors.map((e) => `- ${scrub(e)}`), "");
  return out.join("\n").trimEnd() + "\n";
}

/** GitHub's limit for an issue's text. */
export const ISSUE_MAX = 65_536;

/** The report for a GitHub issue: the full report plus the machine-readable
 *  block the weekly summary reads. */
export function issueReport(input: DiagnosticsInput): string {
  const data = "```json kakusei-diagnostics\n" + JSON.stringify(diagnosticsData(input)) + "\n```\n";
  const full = claudeReport(input);
  const room = ISSUE_MAX - data.length - 200;
  const text = full.length <= room ? full : full.slice(0, room) + "\n\n(The rest didn't fit in a GitHub issue.)\n";
  return `${text}\n${data}`;
}

export function issueTitle(s: ScanReport): string {
  return `[Diagnostics] Kakusei ${s.appVersion}, score ${s.score}, ${s.snapshot.os.name}`;
}
