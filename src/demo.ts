// Browser-preview stand-ins for the desktop commands. Nothing here touches
// a real PC; it only lets the UI be developed and demoed without Windows.

import demoReport from "./demo-report.json";
import demoPhone from "./demo-phone.json";
import demoNetwork from "./demo-network.json";
import demoDevices from "./demo-devices.json";
import demoAdmin from "./demo-admin.json";
import type {
  AdminOverview,
  AskEvent,
  AskResult,
  AskStatus,
  Dashboard,
  DeviceReport,
  DevicesStatus,
  Effort,
  EnrollRequest,
  InstalledApp,
  ProblemsReport,
  SecurityReport,
  SettingsUpdate,
  AnalysisRoot,
  ChangeRecord,
  CheckIns,
  FamilySettings,
  FamilyStatus,
  HistoryResult,
  NetworkReport,
  PhoneProgress,
  PhoneReport,
  PhoneStatus,
  ReportKind,
  CleanupRequest,
  CleanupResult,
  CleanupScan,
  DiskNode,
  DiskProgress,
  DiskReport,
  FixRequest,
  ScanReport,
  Severity,
} from "./types";

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- scan + fixes

const fixed = new Set<string>(); // finding ids "fixed" in this session
const changes: (ChangeRecord & { findingId: string })[] = [];
let nextId = 1;

function verdict(score: number) {
  if (score >= 90) return "Your PC is in great shape";
  if (score >= 70) return "A few things are holding your PC back";
  if (score >= 45) return "Several problems are slowing your PC down";
  return "Your PC has serious performance problems";
}

export async function scan(): Promise<ScanReport> {
  await wait(1500);
  const r = structuredClone(demoReport) as unknown as ScanReport;
  r.findings = r.findings.filter((f) => !fixed.has(f.id) || f.severity === "good");
  const counts = { critical: 0, warning: 0, info: 0, good: 0 } as Record<Severity, number>;
  r.findings.forEach((f) => counts[f.severity]++);
  r.counts = counts;
  r.score = Math.max(0, 100 - 22 * counts.critical - 9 * counts.warning);
  r.verdict = verdict(r.score);
  return r;
}

const FIX_INFO: Record<FixRequest["type"], [string, string]> = {
  enableGameMode: ["gaming.game-mode", "Turned on Game Mode"],
  disableBackgroundRecording: ["gaming.background-recording", "Turned off Xbox Game Bar background recording"],
  switchToBalancedPlan: ["power.plan", "Switched the power plan to Balanced"],
  setBestPerformanceMode: ["power.plan", "Set power mode to Best performance"],
  setRefreshRate: ["display.refresh-rate", "Changed refresh rate from 60 Hz to 165 Hz"],
  disableStartupApps: ["startup.count", "Stopped apps from starting with Windows"],
};

export async function applyFix(req: FixRequest): Promise<ChangeRecord[]> {
  await wait(400);
  const [findingId, title] = FIX_INFO[req.type];
  const titles =
    req.type === "disableStartupApps"
      ? req.ids.map((id) => `Stopped ${id.split(":")[1]} from starting with Windows`)
      : [title];
  fixed.add(findingId);
  return titles.map((t) => {
    const rec = {
      id: `c${nextId++}`,
      title: t,
      detail: null,
      appliedAtUnix: Math.floor(Date.now() / 1000),
      undo: { type: "demo" },
      undoneAtUnix: null,
      findingId,
    };
    changes.push(rec);
    return rec;
  });
}

export async function listChanges(): Promise<ChangeRecord[]> {
  return [...changes].reverse();
}

export async function undoChange(id: string): Promise<ChangeRecord> {
  await wait(300);
  const rec = changes.find((c) => c.id === id);
  if (!rec) throw new Error("That change isn't in the history any more.");
  if (!rec.undo) throw new Error("Cleanups can't be undone.");
  rec.undoneAtUnix = Math.floor(Date.now() / 1000);
  if (!changes.some((c) => c.findingId === rec.findingId && c.undo && !c.undoneAtUnix)) {
    fixed.delete(rec.findingId);
  }
  return rec;
}

// ---------------------------------------------------------------- cleanup

const cleaned = new Set<string>();
const trashedDownloads = new Set<string>();

const DEMO_CLEANUP: CleanupScan = {
  totalBytes: 0,
  categories: [
    cat("temp", "Temporary files", "Files apps left behind in your Temp folder. Only files older than a day are removed, so anything in use right now is left alone.", 3.4 * GB, 12840, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Temp"]),
    cat("browser-chrome", "Google Chrome cache", "Saved copies of websites. Pages may load a little slower the first time afterwards. You stay logged in; history, passwords and bookmarks aren't touched.", 1.9 * GB, 20311, "delete", false, "Close Google Chrome first.", ["C:\\Users\\you\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache", "C:\\Users\\you\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Code Cache"]),
    cat("browser-edge", "Microsoft Edge cache", "Saved copies of websites. Pages may load a little slower the first time afterwards. You stay logged in; history, passwords and bookmarks aren't touched.", 640 * MB, 5120, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\Cache"]),
    cat("crash-dumps", "App crash dumps", "Memory dumps saved when apps crashed. Only useful to developers.", 820 * MB, 6, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\CrashDumps"]),
    cat("error-reports", "Windows error reports", "Crash and problem reports Windows has already sent or no longer needs.", 96 * MB, 212, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Microsoft\\Windows\\WER\\ReportArchive"]),
    cat("steam", "Steam download leftovers", "Unfinished or paused game downloads and Steam's temporary files. A paused download starts again from the beginning. Installed games are not touched.", 4.2 * GB, 310, "delete", false, null, ["D:\\SteamLibrary\\steamapps\\downloading"]),
    cat("recycle-bin", "Recycle Bin", "Permanently deletes everything currently in the Recycle Bin.", 2.3 * GB, 148, "emptyRecycleBin", false, null, []),
    {
      ...cat("old-downloads", "Old installers and archives in Downloads", "Setup files and archives you downloaded more than 30 days ago. Pick the ones you don't need; they go to the Recycle Bin, so you can still get them back.", 0, 0, "recycleBin", false, null, ["C:\\Users\\you\\Downloads"]),
      items: [
        { id: "d1", name: "Win11_23H2_English_x64.iso", bytes: 6.6 * GB, ageDays: 402 },
        { id: "d2", name: "cyberpunk-mods-backup.zip", bytes: 2.1 * GB, ageDays: 95 },
        { id: "d3", name: "obs-studio-30.1-installer.exe", bytes: 140 * MB, ageDays: 300 },
        { id: "d4", name: "Battle.net-Setup.exe", bytes: 5 * MB, ageDays: 210 },
        { id: "d5", name: "DiscordSetup.exe", bytes: 98 * MB, ageDays: 64 },
      ],
    },
    {
      ...cat("windows-cleanup", "Windows Update leftovers and system files", "Old update files, Delivery Optimization cache and previous Windows versions can take many GB, but removing them needs admin rights. Windows' own cleanup does it safely.", 0, 0, "windowsTool", false, null, []),
      shortcut: { id: "storageSettings", label: "Open storage settings" },
    },
  ],
};

function cat(
  id: string,
  title: string,
  description: string,
  bytes: number,
  files: number,
  method: CleanupScan["categories"][number]["method"],
  defaultSelected: boolean,
  blocked: string | null,
  locations: string[],
): CleanupScan["categories"][number] {
  return { id, title, description, bytes: Math.round(bytes), files, method, defaultSelected, blocked, locations, items: [], shortcut: null };
}

export async function cleanupScan(): Promise<CleanupScan> {
  await wait(1200);
  const s = structuredClone(DEMO_CLEANUP);
  s.categories = s.categories
    .map((c) => {
      if (c.method === "recycleBin") {
        c.items = c.items.filter((i) => !trashedDownloads.has(i.id));
        c.bytes = c.items.reduce((a, i) => a + i.bytes, 0);
        c.files = c.items.length;
      }
      return c;
    })
    .filter((c) => c.method === "windowsTool" || (!cleaned.has(c.id) && c.bytes > 0));
  s.totalBytes = s.categories.filter((c) => !c.blocked).reduce((a, c) => a + c.bytes, 0);
  return s;
}

export async function runCleanup(req: CleanupRequest): Promise<CleanupResult> {
  await wait(1600);
  const result: CleanupResult = { freedBytes: 0, deletedFiles: 0, skippedFiles: 0, categories: [] };
  for (const id of req.categories) {
    const c = DEMO_CLEANUP.categories.find((x) => x.id === id);
    if (!c || c.blocked) continue;
    let freed = c.bytes;
    let files = c.files;
    let skipped = id === "temp" ? 37 : 0;
    if (c.method === "recycleBin") {
      const picked = c.items.filter((i) => req.downloadIds.includes(i.id));
      picked.forEach((i) => trashedDownloads.add(i.id));
      freed = picked.reduce((a, i) => a + i.bytes, 0);
      files = picked.length;
    } else {
      cleaned.add(id);
      if (skipped) freed -= 52 * MB;
      files -= skipped;
    }
    result.categories.push({ id, title: c.title, freedBytes: freed, deletedFiles: files, skippedFiles: skipped, error: null });
    result.freedBytes += freed;
    result.deletedFiles += files;
    result.skippedFiles += skipped;
  }
  changes.push({
    id: `c${nextId++}`,
    title: `Cleaned up ${(result.freedBytes / GB).toFixed(1)} GB`,
    detail: result.categories.map((c) => c.title).join(" · "),
    appliedAtUnix: Math.floor(Date.now() / 1000),
    undo: null,
    undoneAtUnix: null,
    findingId: "",
  });
  return result;
}

// ---------------------------------------------------------------- disk map

type Spec = [name: string, sizeGb: number, children?: Spec[]];

function build(spec: Spec, parent: string): DiskNode {
  const [name, sizeGb, kids = []] = spec;
  const path = parent ? `${parent}\\${name}` : name;
  const children = kids.map((k) => build(k, path)).sort((a, b) => b.bytes - a.bytes);
  const childBytes = children.reduce((a, c) => a + c.bytes, 0);
  const bytes = Math.max(Math.round(sizeGb * GB), childBytes);
  const own = Math.round((bytes - childBytes) * 0.3);
  return { name, path, bytes, files: Math.round(bytes / (2 * MB)), ownFilesBytes: own, otherBytes: bytes - childBytes - own, children };
}

const DEMO_TREE: Spec = [
  "C:",
  431,
  [
    ["Program Files (x86)", 152, [["Steam", 148, [["steamapps", 146, [["common", 141, [["Call of Duty HQ", 78], ["Cyberpunk 2077", 41], ["Counter-Strike 2", 33]]], ["shadercache", 3.1], ["downloading", 1.1]]]]], ["Microsoft", 2.4]]],
    ["Users", 168, [["you", 166, [["AppData", 58, [["Local", 49, [["Temp", 3.6], ["Google", 4.1], ["NVIDIA", 6.2], ["Packages", 12]]], ["Roaming", 8.6]]], ["Videos", 44, [["Captures", 39]]], ["Downloads", 23], ["Documents", 14], ["OneDrive", 9]]]]],
    ["Program Files", 46, [["NVIDIA Corporation", 2.2], ["Epic Games", 31, [["Fortnite", 30]]], ["Microsoft Office", 4.8]]],
    ["Windows", 29, [["WinSxS", 9.8], ["System32", 6.9], ["SoftwareDistribution", 3.9]]],
    ["pagefile.sys", 0],
  ],
];

export async function analysisRoots(): Promise<AnalysisRoot[]> {
  return [
    { label: "Drive C:", path: "C:\\" },
    { label: "Your user folder", path: "C:\\Users\\you" },
    { label: "Drive D:", path: "D:\\" },
  ];
}

let cancelled = false;

export async function analyzeDisk(path: string, onProgress: (p: DiskProgress) => void): Promise<DiskReport> {
  cancelled = false;
  const tree = build(DEMO_TREE, "");
  const paths = ["C:\\Program Files (x86)\\Steam\\steamapps\\common", "C:\\Users\\you\\AppData\\Local\\Packages", "C:\\Users\\you\\Videos\\Captures", "C:\\Windows\\WinSxS"];
  for (let i = 1; i <= 12 && !cancelled; i++) {
    await wait(180);
    onProgress({ files: i * 31_000, bytes: (i / 12) * tree.bytes, current: paths[i % paths.length] });
  }
  let root = tree;
  if (path !== "C:\\") {
    const find = (n: DiskNode): DiskNode | null => (n.path === path ? n : n.children.map(find).find(Boolean) ?? null);
    root = find(tree) ?? tree;
  }
  return {
    root,
    largestFiles: [
      { name: "pakchunk0-WindowsClient.pak", path: "C:\\Program Files\\Epic Games\\Fortnite\\FortniteGame\\Content\\Paks\\pakchunk0-WindowsClient.pak", bytes: 18.2 * GB },
      { name: "Win11_23H2_English_x64.iso", path: "C:\\Users\\you\\Downloads\\Win11_23H2_English_x64.iso", bytes: 6.6 * GB },
      { name: "Valorant 2024-03-02 21-14-55.mp4", path: "C:\\Users\\you\\Videos\\Captures\\Valorant 2024-03-02 21-14-55.mp4", bytes: 4.9 * GB },
      { name: "hiberfil.sys", path: "C:\\hiberfil.sys", bytes: 6.4 * GB },
      { name: "basegame_1.archive", path: "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Cyberpunk 2077\\archive\\pc\\content\\basegame_1.archive", bytes: 4.2 * GB },
    ].sort((a, b) => b.bytes - a.bytes),
    scannedFiles: 372_118,
    skippedFolders: 41,
    durationMs: 2200,
    cancelled,
  };
}

export async function cancelAnalyze() {
  cancelled = true;
}

// ---------------------------------------------------------------- iPhone

let paired = false;
let wifiSync = false;
let phoneCancelled = false;
const PHONE = { udid: "00008110-001A2B3C4D5E801E", name: "Sam's iPhone", model: "iPhone 13", iosVersion: "26.1" };

export async function phoneStatus(): Promise<PhoneStatus> {
  await wait(600);
  return { status: "ready", phones: [{ ...PHONE, link: "usb", paired }] };
}

export async function phonePair(_udid: string): Promise<void> {
  await wait(2200); // "Tap Trust on the iPhone…"
  paired = true;
}

export async function phoneForget(_udid: string): Promise<void> {
  await wait(300);
  paired = false;
}

export async function phoneScan(_udid: string, includeMedia: boolean, onProgress: (p: PhoneProgress) => void): Promise<PhoneReport> {
  phoneCancelled = false;
  for (const step of ["Reading phone details", "Checking the battery", "Measuring apps", "Reading crash reports"]) {
    onProgress({ step, files: 0 });
    await wait(450);
  }
  const r = structuredClone(demoPhone) as unknown as PhoneReport;
  if (includeMedia) {
    for (let files = 500; files <= 5000 && !phoneCancelled; files += 500) {
      onProgress({ step: "Counting photos and videos", files });
      await wait(160);
    }
    if (phoneCancelled && r.phone.media) r.phone.media.complete = false;
  } else {
    r.phone.media = null;
    r.findings = r.findings.filter((f) => f.id !== "phone.videos");
    r.counts.info -= 1;
  }
  r.phone.security.wifiSync = wifiSync;
  r.scannedAtUnix = Math.floor(Date.now() / 1000);
  return r;
}

export async function phoneCancelScan() {
  phoneCancelled = true;
}

export async function phoneSetWifi(_udid: string, on: boolean): Promise<void> {
  await wait(500);
  wifiSync = on;
}

export async function phoneCheckins(): Promise<CheckIns> {
  await wait(200);
  const now = Math.floor(Date.now() / 1000);
  const levels = [64, 71, 88, 35, 52, 90, 77];
  return {
    folder: "C:\\Users\\you\\iCloudDrive\\Kakusei",
    checkins: levels.map((b, i) => ({
      device: "Sam's iPhone",
      model: "iPhone",
      iosVersion: "26.1",
      batteryPercent: b,
      charging: i === 0,
      wifi: i % 3 === 1 ? null : "Home-WiFi",
      atUnix: now - i * 86_400 - 3_600 * (i + 1),
      file: `checkin-${i}.json`,
    })),
  };
}

// ---------------------------------------------------------------- network

export async function networkCheck(): Promise<NetworkReport> {
  await wait(4500);
  return { ...(structuredClone(demoNetwork) as unknown as NetworkReport), scannedAtUnix: Math.floor(Date.now() / 1000) };
}

export async function saveReport(kind: ReportKind, label: string): Promise<string> {
  await wait(200);
  const prefix = { pc: "PC", phone: "iPhone", network: "Network" }[kind];
  const slug = label.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report";
  return `C:\\Users\\you\\Documents\\Kakusei Reports\\${prefix}-${slug}-${new Date().toISOString().slice(0, 10)}.kakusei`;
}

// ---------------------------------------------------------------- family
// Preview only: the password is kept in memory, nothing is hashed or applied.

let family: { password: string; settings: FamilySettings; updatedAtUnix: number } | null = null;
let failures = 0;

const SITE_GROUPS = [
  { name: "Social media", sites: ["tiktok.com", "instagram.com", "snapchat.com", "facebook.com", "x.com", "twitter.com", "threads.net", "reddit.com", "tumblr.com"] },
  { name: "Video & streaming", sites: ["youtube.com", "twitch.tv", "kick.com", "netflix.com"] },
  { name: "Chat with strangers", sites: ["omegle.com", "ome.tv", "chatroulette.com", "discord.com"] },
];

function famStatus(): FamilyStatus {
  return {
    supported: true,
    enabled: family !== null,
    settings: family?.settings ?? null,
    updatedAtUnix: family?.updatedAtUnix ?? null,
    accountIsAdmin: false,
    problems: [],
    unmanagedBrowsers: ["Opera GX"],
    firefoxInstalled: true,
    siteGroups: SITE_GROUPS,
  };
}

function checkPassword(pw: string) {
  if (!family) throw new Error("Family controls aren't on.");
  if (failures >= 5) throw new Error("Too many wrong passwords. Try again in 30 seconds.");
  if (pw !== family.password) {
    failures++;
    throw new Error("That's not the admin password.");
  }
  failures = 0;
}

function cleanSites(sites: string[]): string[] {
  const out: string[] = [];
  for (const raw of sites) {
    let s = raw.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#:]/)[0];
    for (const p of ["*.", "www.", "m."]) if (s.startsWith(p) && s.slice(p.length).includes(".")) s = s.slice(p.length);
    if (!s) continue;
    if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(s)) throw new Error(`"${raw.trim()}" isn't a website address. Type it like tiktok.com.`);
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

function checkNewPassword(pw: string) {
  if (pw.length < 6) throw new Error("Use at least 6 characters for the admin password.");
  if (pw.trim() !== pw) throw new Error("The admin password can't start or end with a space.");
}

const adminApproval = () => wait(1200); // stands in for the Windows approval prompt

export async function familyStatus(): Promise<FamilyStatus> {
  await wait(150);
  return famStatus();
}

export async function familyUnlock(password: string): Promise<void> {
  await wait(250);
  checkPassword(password);
}

export async function familyTurnOn(password: string, settings: FamilySettings): Promise<FamilyStatus> {
  checkNewPassword(password);
  const s = { ...settings, blockedSites: cleanSites(settings.blockedSites) };
  await adminApproval();
  family = { password, settings: s, updatedAtUnix: Math.floor(Date.now() / 1000) };
  return famStatus();
}

export async function familyUpdate(password: string, settings: FamilySettings): Promise<FamilyStatus> {
  checkPassword(password);
  const s = { ...settings, blockedSites: cleanSites(settings.blockedSites) };
  await adminApproval();
  family = { password, settings: s, updatedAtUnix: Math.floor(Date.now() / 1000) };
  return famStatus();
}

export async function familyChangePassword(old: string, next: string): Promise<FamilyStatus> {
  checkPassword(old);
  checkNewPassword(next);
  await adminApproval();
  family!.password = next;
  return famStatus();
}

export async function familyResetPassword(next: string): Promise<FamilyStatus> {
  if (!family) throw new Error("Family controls aren't on.");
  checkNewPassword(next);
  await adminApproval();
  family.password = next;
  failures = 0;
  return famStatus();
}

export async function familyTurnOff(password: string): Promise<FamilyStatus> {
  checkPassword(password);
  await adminApproval();
  family = null;
  return famStatus();
}

export async function familyHistory(password: string, days: number): Promise<HistoryResult> {
  checkPassword(password);
  await wait(500);
  const now = Math.floor(Date.now() / 1000);
  const rows: [string, string, string, number][] = [
    ["Chrome", "Minecraft Wiki", "https://minecraft.wiki/w/Redstone_circuits", 12],
    ["Chrome", "YouTube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ", 25],
    ["Chrome", "Khan Academy: Fractions", "https://www.khanacademy.org/math/arithmetic/fraction-arithmetic", 61],
    ["Edge", "Roblox", "https://www.roblox.com/games/920587237/Adopt-Me", 140],
    ["Chrome", "Google Search: how to draw anime eyes", "https://www.google.com/search?q=how+to+draw+anime+eyes", 190],
    ["Chrome", "Discord", "https://discord.com/channels/@me", 260],
    ["Firefox", "BBC Bitesize: Science", "https://www.bbc.co.uk/bitesize/subjects/z6svr82", 1_500],
    ["Chrome", "Scratch: Imagine, Program, Share", "https://scratch.mit.edu/projects/editor", 1_720],
    ["Edge", "Coolmath Games", "https://www.coolmathgames.com/0-run-3", 2_900],
    ["Chrome", "Wikipedia: Volcano", "https://en.wikipedia.org/wiki/Volcano", 5_000],
  ];
  return {
    entries: rows
      .filter(([, , , minAgo]) => minAgo * 60 < days * 86_400)
      .map(([browser, title, url, minAgo]) => ({
        browser,
        title,
        url,
        site: new URL(url).hostname.replace(/^www\./, ""),
        visitedUnix: now - minAgo * 60,
      })),
    browsers: ["Chrome", "Edge", "Firefox"],
    unreadable: [],
  };
}

// ---------------------------------------------------------------- Ask Kakusei

let demoKey: string | null = null;
let askCancel = false;

export async function askStatus(): Promise<AskStatus> {
  return { hasKey: demoKey !== null, keySource: demoKey ? "saved" : null, keyHint: demoKey ? `…${demoKey.slice(-4)}` : null };
}

export async function askSetKey(key: string): Promise<void> {
  await wait(700);
  if (!key.trim().startsWith("sk-")) throw new Error("Anthropic didn't accept your API key. Check it, or make a new one at console.anthropic.com.");
  demoKey = key.trim();
}

export async function askRemoveKey(): Promise<void> {
  demoKey = null;
}

export async function askStop(): Promise<void> {
  askCancel = true;
}

export async function askNewChat(): Promise<void> {
  askCancel = true;
}

const DEMO_ANSWERS: { match: RegExp; tool?: [string, string]; thinking: string; answer: string }[] = [
  {
    match: /```|explain|what does|script|code|command/i,
    thinking:
      "The user pasted a PowerShell command. It downloads a file from a web address and runs it straight away, which is the risky part. I'll explain each piece and say whether it's safe.",
    answer: `**In short: this downloads a program from the internet and runs it immediately. Only run it if you completely trust where it came from.**

What each part does:

1. \`Invoke-WebRequest\` downloads whatever is at that web address and saves it as \`setup.exe\` in your Temp folder.
2. \`Start-Process\` then runs that file straight away. You won't get a chance to check it first.
3. \`-Verb RunAs\` asks for administrator rights, so the program can change anything on your PC.

**Is it safe?** It depends entirely on the website. If someone sent you this in a Discord message or a YouTube comment, don't run it: this is a common way to spread malware. If it came from the official site of an app you use, it's probably fine, but downloading the installer from that site yourself is safer.`,
  },
  {
    match: /device|laptop|track/i,
    tool: ["list_devices", "Checking your devices"],
    thinking: "I'll look at the device list: the school laptop is low on battery and disk, and the living room PC hasn't checked in for days.",
    answer: `You have **3 devices** on your list. Two need attention:

- **School laptop**: battery is at **12%** and not charging, and only **7%** of its disk is free. Plug it in, then open Kakusei on it → **Clean up** to free some space.
- **Living room PC**: hasn't checked in for **3 days**. It's probably switched off. If it's on, check its internet connection, and open Kakusei once so it updates (it's on an older version).

Your **Gaming PC** (this one) is healthy, with a score of 86.`,
  },
  {
    match: /.*/,
    tool: ["scan_pc", "Scanning your PC"],
    thinking:
      "The scan shows the main display running at 60 Hz on a 144 Hz monitor, RAM almost full, and Game Mode off. The refresh rate is the biggest visible difference.",
    answer: `I scanned your PC. Three things are holding it back, biggest first:

1. **Your monitor is running at 60 Hz, but it can do 144 Hz.** Games can't show more than 60 frames a second, however powerful your PC is. Fix: **Scan** page → *Switch to 144 Hz*.
2. **Your memory (RAM) is 88% full.** When it's that full, Windows has to keep swapping things to the disk, which causes stutter. Close Chrome tabs and Discord while gaming, or turn off apps you don't need at startup (Scan → *Choose startup apps*).
3. **Game Mode is off.** Turning it on tells Windows to put the game first. Fix: Scan → *Turn on Game Mode*.

Every fix in Kakusei can be undone from the **Changes** page.`,
  },
];

export async function askSend(question: string, _effort: Effort, onEvent: (e: AskEvent) => void): Promise<AskResult> {
  if (!demoKey) throw new Error("Add your Anthropic API key first.");
  askCancel = false;
  const script = DEMO_ANSWERS.find((a) => a.match.test(question))!;
  const usage = { inputTokens: 5200, outputTokens: 640, cacheReadTokens: 4100, cacheWriteTokens: 0 };
  const stopped = (): AskResult => ({ outcome: "stopped", message: "Stopped.", usage, costUsd: 0.004 });
  const stream = async (type: "thinking" | "text", text: string) => {
    for (let i = 0; i < text.length; i += 6) {
      if (askCancel) return false;
      onEvent({ type, text: text.slice(i, i + 6) });
      await wait(type === "thinking" ? 6 : 10);
    }
    return true;
  };
  await wait(500);
  if (!(await stream("thinking", script.thinking))) return stopped();
  if (script.tool) {
    onEvent({ type: "tool", id: "toolu_demo", name: script.tool[0], label: script.tool[1] });
    await wait(1400);
    onEvent({ type: "toolDone", id: "toolu_demo", ok: true, ms: 1400 });
    onEvent({ type: "round" });
  }
  if (!(await stream("text", script.answer))) return stopped();
  return { outcome: "done", message: null, usage, costUsd: 0.034 };
}

// ---------------------------------------------------------------- devices

let enrolled = true;
let shareLocation = false;
let sharePublicIp = false;

function freshDashboard(): Dashboard {
  const d = structuredClone(demoDevices) as unknown as Dashboard;
  const now = Math.floor(Date.now() / 1000);
  d.enrolled = enrolled;
  if (!enrolled) d.devices = [];
  d.devices.forEach((v) => {
    v.report.atUnix = now - v.seenAgoSecs;
    if (v.report.location) v.report.location.atUnix = now - v.seenAgoSecs - 40;
    if (v.thisDevice) {
      v.report.sharing = { location: shareLocation ? "on" : "off", publicIp: sharePublicIp };
      v.report.location = shareLocation ? { lat: 47.62051, lon: -122.34928, accuracyM: 40, atUnix: now - v.seenAgoSecs, source: "wifi" } : null;
      v.report.publicIp = sharePublicIp ? "198.51.100.7" : null;
    }
  });
  d.phones.forEach((p) => (p.atUnix = now - 50 * 60));
  return d;
}

export async function devicesStatus(): Promise<DevicesStatus> {
  const me = (demoDevices as unknown as Dashboard).devices[0].report;
  return {
    enrolled,
    deviceId: enrolled ? me.id : null,
    keyFingerprint: enrolled ? "4FA2-9C17" : null,
    computerName: "GAMING-PC",
    settings: enrolled
      ? {
          deviceId: me.id,
          folder: "C:\\Users\\alex\\OneDrive",
          nickname: "Gaming PC",
          sharePublicIp,
          shareLocation,
          intervalMinutes: 30,
          lastCheckinUnix: Math.floor(Date.now() / 1000) - 240,
          lastError: null,
          lastLocation: null,
        }
      : null,
    folderChoices: [
      { path: "C:\\Users\\alex\\OneDrive", label: "OneDrive" },
      { path: "C:\\Users\\alex\\iCloudDrive", label: "iCloud Drive" },
    ],
    task: { supported: true, registered: enrolled, pointsElsewhere: false },
  };
}

export async function devicesNewKey(): Promise<string> {
  const a = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const groups = Array.from({ length: 8 }, () => Array.from({ length: 4 }, () => a[Math.floor(Math.random() * 32)]).join(""));
  return `KKS-${groups.join("-")}`;
}

export async function devicesRevealKey(): Promise<string> {
  return "KKS-7Q2M-XK4B-9HTW-RE3N-5PDA-JC8V-YF6G-01SZ";
}

export async function devicesEnroll(req: EnrollRequest): Promise<DevicesStatus> {
  await wait(1800);
  if (req.key.replace(/[^0-9a-z]/gi, "").length !== 35) throw new Error("That isn't a complete device key.");
  enrolled = true;
  shareLocation = req.shareLocation;
  sharePublicIp = req.sharePublicIp;
  return devicesStatus();
}

export async function devicesUpdate(u: SettingsUpdate): Promise<DevicesStatus> {
  await wait(600);
  shareLocation = u.shareLocation;
  sharePublicIp = u.sharePublicIp;
  return devicesStatus();
}

export async function devicesOpenMap(id: string): Promise<void> {
  const l = freshDashboard().devices.find((v) => v.report.id === id)?.report.location;
  if (!l) throw new Error("That device isn't sharing its location.");
  window.open(`https://www.openstreetmap.org/?mlat=${l.lat.toFixed(5)}&mlon=${l.lon.toFixed(5)}&zoom=16`, "_blank", "noopener");
}

export async function devicesCheckin(): Promise<DeviceReport> {
  await wait(1800);
  return freshDashboard().devices[0].report;
}

export async function devicesDashboard(): Promise<Dashboard> {
  await wait(300);
  return freshDashboard();
}

export async function devicesRemove(id: string): Promise<Dashboard> {
  await wait(300);
  const d = freshDashboard();
  d.devices = d.devices.filter((v) => v.report.id !== id);
  return d;
}

export async function devicesLeave(): Promise<DevicesStatus> {
  await wait(500);
  enrolled = false;
  return devicesStatus();
}

// ---------------------------------------------------------------- admin

const admin = demoAdmin as unknown as {
  overview: AdminOverview;
  problems: ProblemsReport;
  security: SecurityReport;
  apps: InstalledApp[];
};

export async function adminOverview(): Promise<AdminOverview> {
  return admin.overview;
}

export async function adminProblems(): Promise<ProblemsReport> {
  await wait(900);
  const now = Math.floor(Date.now() / 1000);
  const p = structuredClone(admin.problems);
  const newest = Math.max(...p.groups.map((g) => g.lastUnix));
  p.groups.forEach((g) => (g.lastUnix = now - (newest - g.lastUnix) - 600));
  return p;
}

export async function adminApps(): Promise<InstalledApp[]> {
  await wait(300);
  return admin.apps;
}

export async function adminSecurity(): Promise<SecurityReport> {
  await wait(1100);
  return admin.security;
}
