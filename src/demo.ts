// Browser-preview stand-ins for the desktop commands. Nothing here touches
// a real PC; it only lets the UI be developed and demoed without Windows.

import { makeCalendarDemo } from "./calendar/demo";
import { clickerBlockedBy } from "./clicker/demo";
import demoReport from "./demo-report.json";
import demoPhone from "./demo-phone.json";
import demoNetwork from "./demo-network.json";
import demoRoute from "./demo-route.json";
import demoRouteFar from "./demo-route-far.json";
import demoRouteVpn from "./demo-route-vpn.json";
import demoVpn from "./demo-vpn.json";
import demoPlaystation from "./demo-playstation.json";
import demoPsTest from "./demo-ps-test.json";
import demoGames from "./demo-games.json";
import demoGames165 from "./demo-games-165.json";
import demoRetro from "./demo-retro.json";
import demoRetroEmpty from "./demo-retro-empty.json";
import demoPokemon from "./demo-pokemon.json";
import demoCreatures from "./demo-creatures.json";
import demoDevices from "./demo-devices.json";
import demoAdmin from "./demo-admin.json";
import demoRoblox from "./demo-roblox.json";
import { BUTTONS, DEFAULT_LOOK, FONTS, READING_FONTS, SCENES, THEMES, withTheme } from "./looks";
import type {
  DataDeleted,
  DataGroup,
  YourData,
  JournalEntry,
  JournalEntryInput,
  JournalImported,
  JournalLogEvent,
  JournalSettings,
  JournalSetUp,
  JournalStatus,
  JournalView,
  Look,
  LooksStatus,
  MusicStatus,
  SpotifyControl,
  SpotifyNow,
  SpotifyPlaylist,
  SpotifyStatus,
  SpotifyTrack,
  Track,
  BackupReason,
  TermsStatus,
  Cheat,
  CheatInput,
  GameSaves,
  SaveFileView,
  Creature,
  CreatureCatalog,
  CreatureList,
  CreaturePicture,
  CreatureState,
  Patch,
  PatchState,
  PokemonCatalog,
  PokemonEdit,
  PokemonMon,
  PokemonSave,
  RetroStatus,
  GameId,
  GameStatus,
  Controller,
  RemotePlayStatus,
  StickTest,
  BanRequest,
  BanView,
  EntryList,
  EntryView,
  InGame,
  GameOverview,
  LibraryAction,
  LibrarySide,
  PlayerView,
  RobloxActionResult,
  RobloxUser,
  RobloxStatus,
  SavedEntry,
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
  OwnerStatus,
  HistoryResult,
  NetworkReport,
  PingStats,
  RouteReport,
  VpnStatus,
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
  Finding,
  OptimizePlan,
  OptimizeRequest,
  OptimizeResult,
  PlanItem,
  RunningApp,
  ScanReport,
  Severity,
} from "./types";

const GB = 1024 ** 3;
const MB = 1024 ** 2;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- scan + fixes

const fixed = new Set<string>(); // finding ids "fixed" in this session
type DemoChange = ChangeRecord & { findingId: string; onUndo?: () => void; batch?: string };
const changes: DemoChange[] = [];
let nextId = 1;
const nowUnix = () => Math.floor(Date.now() / 1000);

function verdict(score: number) {
  if (score >= 90) return "Your PC is in great shape";
  if (score >= 70) return "A few things are holding your PC back";
  if (score >= 45) return "Several problems are slowing your PC down";
  return "Your PC has serious performance problems";
}

// Background apps the sample PC is running (matches demo-report.json's processes).
const DEMO_APPS: RunningApp[] = [
  { id: "chrome", name: "Google Chrome", memoryBytes: 4300 * MB, processes: 38, recommended: false, why: "Closes every window. Save anything you're typing first; tabs come back when you open it again if it's set to continue where you left off.", canReopen: true },
  { id: "discord", name: "Discord", memoryBytes: 890 * MB, processes: 7, recommended: true, why: "Chat app. Leaves any voice call you're in.", canReopen: true },
  { id: "steam", name: "Steam", memoryBytes: 760 * MB, processes: 9, recommended: false, why: "Don't close it while you're playing a Steam game. Paused downloads carry on when you open it again.", canReopen: true },
  { id: "spotify", name: "Spotify", memoryBytes: 540 * MB, processes: 6, recommended: true, why: "The music stops.", canReopen: true },
  { id: "icue", name: "Corsair iCUE", memoryBytes: 420 * MB, processes: 1, recommended: false, why: "Lighting and macros may go back to the default until you open it again.", canReopen: true },
  { id: "wallpaper-engine", name: "Wallpaper Engine", memoryBytes: 380 * MB, processes: 1, recommended: true, why: "Your normal wallpaper shows instead.", canReopen: true },
];
const APP_PROCESS: Record<string, string> = {
  chrome: "chrome.exe",
  discord: "Discord.exe",
  steam: "steamwebhelper.exe",
  spotify: "Spotify.exe",
  icue: "iCUE.exe",
  "wallpaper-engine": "wallpaper64.exe",
};
const closedApps = new Set<string>();
const disabledStartup = new Set<string>();
/** Space cleanups gave back, per drive ("C:"). Kept-for-undo files still take space until freed. */
const freedOn: Record<string, number> = {};

/** The demo PC's drives with the space cleanups gave back. */
function demoDisks(): ScanReport["snapshot"]["disks"] {
  return (demoReport as unknown as ScanReport).snapshot.disks.map((d) => {
    const extra = freedOn[d.mountPoint.slice(0, 2).toUpperCase()] ?? 0;
    return { ...d, availableBytes: Math.min(d.totalBytes, d.availableBytes + extra) };
  });
}

export async function runningApps(): Promise<RunningApp[]> {
  await wait(300);
  return DEMO_APPS.filter((a) => !closedApps.has(a.id)).map((a) => ({ ...a }));
}

function closedBytes() {
  return DEMO_APPS.filter((a) => closedApps.has(a.id)).reduce((n, a) => n + a.memoryBytes, 0);
}

export async function scan(): Promise<ScanReport> {
  await wait(1500);
  const r = structuredClone(demoReport) as unknown as ScanReport;
  const s = r.snapshot;
  // Closed apps free their RAM; turned-off startup apps show as off.
  const freed = closedBytes();
  s.memory.usedBytes -= freed;
  s.memory.availableBytes += freed;
  if (s.memory.appsBytes != null) s.memory.appsBytes -= freed;
  const closedNames = new Set([...closedApps].map((id) => APP_PROCESS[id].toLowerCase()));
  s.processes = s.processes.filter((p) => !closedNames.has(p.name.toLowerCase()));
  s.startupItems = s.startupItems?.map((i) => (disabledStartup.has(i.id) ? { ...i, enabled: false } : i)) ?? null;
  s.disks = demoDisks();
  if (s.roblox) s.roblox.fpsCap = robloxCap; // changed on the Game settings page
  const sys = s.disks.find((d) => d.isSystem);
  if (sys && sys.availableBytes / sys.totalBytes >= 0.1 && sys.availableBytes >= 15 * GB) {
    r.findings = r.findings.filter((f) => f.id !== "storage.system-full");
  }

  r.findings = r.findings.filter((f) => !fixed.has(f.id) || f.severity === "good");
  r.findings = r.findings.filter(
    (f) => !(f.id === "process.heavy" && f.action?.kind === "closeApps" && f.action.app && closedApps.has(f.action.app)),
  );
  const usedPct = (s.memory.usedBytes / s.memory.totalBytes) * 100;
  if (usedPct < 80) {
    r.findings = r.findings.map((f): Finding =>
      f.id === "memory.pressure"
        ? {
            ...f,
            severity: "good",
            title: `Plenty of free RAM (${Math.round(usedPct)}% used)`,
            detail: `${(s.memory.availableBytes / GB).toFixed(1)} GB free of ${(s.memory.totalBytes / GB).toFixed(1)} GB. Windows itself always uses 2 to 3 GB, so used RAM never gets close to zero; that's normal.`,
            fix: null,
            action: null,
          }
        : f,
    );
  }
  const counts = { critical: 0, warning: 0, info: 0, good: 0 } as Record<Severity, number>;
  r.findings.filter((f) => !f.hardware).forEach((f) => counts[f.severity]++);
  r.counts = counts;
  r.score = Math.max(0, 100 - 22 * counts.critical - 9 * counts.warning);
  r.verdict = verdict(r.score);
  return r;
}

const FIX_INFO: Record<Exclude<FixRequest["type"], "closeApps">, [string, string]> = {
  enableGameMode: ["gaming.game-mode", "Turned on Game Mode"],
  disableBackgroundRecording: ["gaming.background-recording", "Turned off Xbox Game Bar background recording"],
  switchToBalancedPlan: ["power.plan", "Switched the power plan to Balanced"],
  setBestPerformanceMode: ["power.plan", "Set power mode to Best performance"],
  setRefreshRate: ["display.refresh-rate", "Changed refresh rate from 60 Hz to 165 Hz"],
  disableStartupApps: ["startup.count", "Stopped apps from starting with Windows"],
  robloxHighPerformanceGpu: ["roblox.gpu", "Set Roblox to run on the graphics card"],
  disableMouseAcceleration: ["tweak.mouse-acceleration", "Turned off mouse acceleration"],
  turnOffAnimations: ["tweak.animations", "Turned off window animations"],
  turnOffTransparency: ["tweak.transparency", "Turned off transparency effects"],
  turnOnStorageSense: ["tweak.storage-sense", "Turned on Storage Sense"],
  turnOffKeyShortcuts: ["tweak.key-shortcuts", "Turned off the Sticky Keys and Filter Keys pop-ups"],
  turnOnEndTask: ["tweak.end-task", "Turned on End task in the taskbar"],
};

function log(title: string, detail: string | null, findingId: string, onUndo?: () => void, undo = true): DemoChange {
  const rec: DemoChange = {
    id: `c${nextId++}`,
    title,
    detail,
    appliedAtUnix: nowUnix(),
    undo: undo ? { type: "demo" } : null,
    undoneAtUnix: null,
    findingId,
    onUndo,
  };
  changes.push(rec);
  return rec;
}

export async function applyFix(req: FixRequest): Promise<ChangeRecord[]> {
  await wait(400);
  if (req.type === "closeApps") {
    const out: ChangeRecord[] = [];
    for (const id of req.ids) {
      const app = DEMO_APPS.find((a) => a.id === id);
      if (!app || closedApps.has(id)) continue;
      closedApps.add(id);
      out.push(
        log(`Closed ${app.name} (${(app.memoryBytes / GB).toFixed(1)} GB of RAM)`, "Undo opens it again.", "", () => {
          closedApps.delete(id);
        }),
      );
    }
    if (!out.length) throw new Error("Those apps are already closed.");
    return out;
  }
  const [findingId, title] = FIX_INFO[req.type];
  if (fixed.has(findingId) && req.type !== "disableStartupApps") throw new Error("That's already done.");
  if (req.type === "disableStartupApps") {
    fixed.add(findingId);
    return req.ids.map((id) => {
      disabledStartup.add(id);
      return log(`Stopped ${id.split(":")[1]} from starting with Windows`, "Same as Task Manager → Startup apps → Disable. The app itself isn't changed.", findingId, () => {
        disabledStartup.delete(id);
      });
    });
  }
  fixed.add(findingId);
  const rec = log(title, null, findingId);
  if (req.type === "setRefreshRate") rec.undo = { type: "displayMode" };
  return [rec];
}

export async function listChanges(): Promise<ChangeRecord[]> {
  return [...changes]
    .reverse()
    .map((c) => ({ ...c, expired: !!c.batch && !c.undoneAtUnix && !held.some((h) => h.batch === c.batch) }));
}

export async function undoChange(id: string): Promise<ChangeRecord> {
  await wait(300);
  const rec = changes.find((c) => c.id === id);
  if (!rec) throw new Error("That change isn't in the history any more.");
  if (!rec.undo) throw new Error("This cleanup deleted the files straight away, so it can't be undone.");
  if (rec.undoneAtUnix) throw new Error("That change was already undone.");
  if (rec.batch && !held.some((h) => h.batch === rec.batch)) {
    throw new Error(
      'The copies kept for undo were already deleted (after 3 days, or with "Free the space now"), so this cleanup can\'t be undone any more.',
    );
  }
  rec.onUndo?.(); // may refuse (the thing changed since); then it stays undoable
  rec.undoneAtUnix = nowUnix();
  if (rec.findingId && !changes.some((c) => c.findingId === rec.findingId && c.undo && !c.undoneAtUnix)) {
    fixed.delete(rec.findingId);
  }
  return rec;
}

// ---------------------------------------------------------------- cleanup

const cleaned = new Set<string>();
const trashedDownloads = new Set<string>();
/** Cleanups kept for undo: their categories come back when undone. */
const held: { batch: string; bytes: number; files: number; categories: string[]; expires: number; drives: Record<string, number> }[] = [];
const KEEP_DAYS = 3;

const DEMO_CLEANUP: CleanupScan = {
  totalBytes: 0,
  held: { bytes: 0, files: 0, batches: 0, nextPurgeUnix: null },
  holdRecommended: true,
  categories: [
    cat("temp", "Temporary files", "Files apps left behind in your Temp folder. Only files older than a day are removed, so anything in use right now is left alone.", 3.4 * GB, 12840, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Temp"]),
    cat("browser-chrome", "Google Chrome cache", "Saved copies of websites. Pages may load a little slower the first time afterwards. You stay logged in; history, passwords and bookmarks aren't touched.", 1.9 * GB, 20311, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Cache", "C:\\Users\\you\\AppData\\Local\\Google\\Chrome\\User Data\\Default\\Code Cache"], ["chrome.exe"]),
    cat("browser-edge", "Microsoft Edge cache", "Saved copies of websites. Pages may load a little slower the first time afterwards. You stay logged in; history, passwords and bookmarks aren't touched.", 640 * MB, 5120, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Microsoft\\Edge\\User Data\\Default\\Cache"], ["msedge.exe"]),
    cat("discord-cache", "Discord cache", "Pictures, videos and emoji Discord saved while you scrolled. It downloads them again when you look. You stay logged in and your messages are on Discord's servers.", 1.1 * GB, 8410, "delete", true, null, ["C:\\Users\\you\\AppData\\Roaming\\discord\\Cache", "C:\\Users\\you\\AppData\\Roaming\\discord\\Code Cache"], ["discord.exe"]),
    cat("steam-cache", "Steam web and image cache", "Steam's saved copies of store pages, friends-list pictures and game artwork. Steam downloads them again when it needs them. You stay signed in and games aren't touched.", 480 * MB, 15233, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Steam\\htmlcache\\Default\\Cache", "C:\\Program Files (x86)\\Steam\\appcache\\httpcache"], ["steam.exe", "steamwebhelper.exe"]),
    cat("web-cache", "Windows web cache", "Web pages and pictures saved by Windows and older apps (Disk Cleanup calls these Temporary Internet Files). Anything in use is left alone.", 210 * MB, 3302, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Microsoft\\Windows\\INetCache"]),
    cat("crash-dumps", "App crash dumps", "Memory dumps saved when apps crashed. Only useful to developers.", 820 * MB, 6, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\CrashDumps"]),
    cat("error-reports", "Windows error reports", "Crash and problem reports Windows has already sent or no longer needs.", 96 * MB, 212, "delete", true, null, ["C:\\Users\\you\\AppData\\Local\\Microsoft\\Windows\\WER\\ReportArchive"]),
    { ...cat("steam", "Steam download leftovers", "Unfinished or paused game downloads and Steam's temporary files. A paused download starts again from the beginning. Installed games are not touched.", 4.2 * GB, 310, "delete", false, null, ["D:\\SteamLibrary\\steamapps\\downloading"], ["steam.exe"]), undoable: false },
    { ...cat("recycle-bin", "Recycle Bin", "Permanently deletes everything currently in the Recycle Bin.", 2.3 * GB, 148, "emptyRecycleBin", false, null, []), undoable: false },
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
      undoable: false,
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
  requiresClosed: string[] = [],
): CleanupScan["categories"][number] {
  return { id, title, description, bytes: Math.round(bytes), files, method, defaultSelected, blocked, locations, items: [], shortcut: null, undoable: method !== "emptyRecycleBin", requiresClosed };
}

/** Which demo app keeps a cache in use. */
const CACHE_APP: Record<string, [string, string]> = {
  "browser-chrome": ["chrome", "Close Google Chrome first."],
  "discord-cache": ["discord", "Close Discord first."],
  "steam-cache": ["steam", "Close Steam first."],
  steam: ["steam", "Close Steam first."],
};

function demoCleanupNow(): CleanupScan {
  const s = structuredClone(DEMO_CLEANUP);
  s.categories = s.categories
    .map((c) => {
      if (c.method === "recycleBin") {
        c.items = c.items.filter((i) => !trashedDownloads.has(i.id));
        c.bytes = c.items.reduce((a, i) => a + i.bytes, 0);
        c.files = c.items.length;
      }
      const app = CACHE_APP[c.id];
      if (app && !closedApps.has(app[0])) {
        c.blocked = app[1];
        c.defaultSelected = false;
      }
      return c;
    })
    .filter((c) => c.method === "windowsTool" || (!cleaned.has(c.id) && c.bytes > 0));
  s.totalBytes = s.categories.filter((c) => !c.blocked).reduce((a, c) => a + c.bytes, 0);
  // Same rule as the desktop app: only keep files for undo when C: has room.
  const sys = demoDisks().find((d) => d.isSystem);
  s.holdRecommended = !sys || (sys.availableBytes >= 15 * GB && sys.availableBytes / sys.totalBytes >= 0.1);
  s.held = {
    bytes: held.reduce((a, h) => a + h.bytes, 0),
    files: held.reduce((a, h) => a + h.files, 0),
    batches: held.length,
    nextPurgeUnix: held.length ? Math.min(...held.map((h) => h.expires)) : null,
  };
  return s;
}

export async function cleanupScan(): Promise<CleanupScan> {
  await wait(1200);
  return demoCleanupNow();
}

const gb = (b: number) => (b >= GB ? `${(b / GB).toFixed(1)} GB` : `${Math.round(b / MB)} MB`);

export async function runCleanup(req: CleanupRequest): Promise<CleanupResult> {
  await wait(1600);
  const now = demoCleanupNow();
  const result: CleanupResult = { freedBytes: 0, deletedFiles: 0, skippedFiles: 0, categories: [], heldBytes: 0, undoUntilUnix: null, changeId: null };
  const heldCats: string[] = [];
  const heldDrives: Record<string, number> = {};
  let heldFiles = 0;
  const permanent: string[] = [];
  for (const id of req.categories) {
    const c = now.categories.find((x) => x.id === id);
    if (!c) continue;
    if (c.blocked) {
      result.categories.push({ id, title: c.title, freedBytes: 0, deletedFiles: 0, skippedFiles: 0, error: c.blocked });
      continue;
    }
    let freed = c.bytes;
    let files = c.files;
    const skipped = id === "temp" ? 37 : 0;
    if (c.method === "recycleBin") {
      const picked = c.items.filter((i) => req.downloadIds.includes(i.id));
      picked.forEach((i) => trashedDownloads.add(i.id));
      freed = picked.reduce((a, i) => a + i.bytes, 0);
      files = picked.length;
    } else {
      cleaned.add(id);
      if (skipped) freed -= 52 * MB;
      files -= skipped;
      const drive = (c.locations[0] ?? "C:").slice(0, 2).toUpperCase();
      if (c.method === "delete" && c.undoable && req.keepForUndo) {
        heldCats.push(id);
        result.heldBytes += freed;
        heldFiles += files;
        heldDrives[drive] = (heldDrives[drive] ?? 0) + freed;
      } else {
        permanent.push(c.title);
        freedOn[drive] = (freedOn[drive] ?? 0) + freed;
      }
    }
    result.categories.push({ id, title: c.title, freedBytes: freed, deletedFiles: files, skippedFiles: skipped, error: null });
    result.freedBytes += freed;
    result.deletedFiles += files;
    result.skippedFiles += skipped;
  }
  if (result.deletedFiles === 0) return result;
  let detail = result.categories.filter((c) => c.freedBytes > 0).map((c) => `${c.title}: ${gb(c.freedBytes)}`).join(" · ");
  const batch = heldCats.length ? `b${nextId}` : undefined;
  if (batch) {
    const expires = nowUnix() + KEEP_DAYS * 86400;
    held.push({ batch, bytes: result.heldBytes, files: heldFiles, categories: heldCats, expires, drives: heldDrives });
    result.undoUntilUnix = expires;
    detail += `. ${gb(result.heldBytes)} is kept for ${KEEP_DAYS} days so this can be undone; the space comes back after that.`;
    if (permanent.length) detail += ` Undo can't bring back: ${permanent.join(", ")}.`;
  }
  const rec = log(
    `Cleaned up ${gb(result.freedBytes)}`,
    detail,
    "",
    batch
      ? () => {
          const i = held.findIndex((h) => h.batch === batch);
          if (i >= 0) {
            held[i].categories.forEach((id) => cleaned.delete(id));
            held.splice(i, 1);
          }
        }
      : undefined,
    !!batch,
  );
  if (batch) {
    rec.batch = batch;
    rec.undoUntilUnix = result.undoUntilUnix;
  }
  result.changeId = rec.id;
  return result;
}

export async function freeHeldSpace(): Promise<number> {
  await wait(700);
  const bytes = held.reduce((a, h) => a + h.bytes, 0);
  if (held.length) {
    for (const h of held) for (const [d, n] of Object.entries(h.drives)) freedOn[d] = (freedOn[d] ?? 0) + n;
    held.splice(0, held.length);
    log(`Freed ${gb(bytes)} kept for undo`, "Deleted the copies earlier cleanups kept, so those cleanups can't be undone any more.", "", undefined, false);
  }
  return bytes;
}

// ---------------------------------------------------------------- optimize everything

/** Mirrors optimize::plan in the Rust core. */
export async function optimizePlan(): Promise<OptimizePlan> {
  const [report, clean, apps] = [await scan(), demoCleanupNow(), await runningApps()];
  const s = report.snapshot;
  const hasBattery = !!s.power?.hasBattery;
  const items: PlanItem[] = apps.map((a) => ({
    step: { type: "closeApp", id: a.id },
    group: "apps",
    title: `Close ${a.name}`,
    detail: a.why,
    selected: a.recommended,
    bytes: a.memoryBytes,
    undoable: a.canReopen,
  }));
  for (const f of report.findings) {
    const a = f.action;
    if (a?.kind !== "fix" || items.some((i) => i.step.type === "fix" && JSON.stringify(i.step.request) === JSON.stringify(a.request))) continue;
    const tip =
      a.request.type === "turnOffAnimations" ||
      a.request.type === "turnOffTransparency" ||
      a.request.type === "turnOffKeyShortcuts" ||
      a.request.type === "turnOnEndTask" ||
      (a.request.type === "setBestPerformanceMode" && !hasBattery);
    items.push({
      step: { type: "fix", request: a.request },
      group: "settings",
      title: a.label,
      detail: a.explain,
      selected: f.severity === "critical" || f.severity === "warning" || tip,
      bytes: null,
      undoable: true,
    });
  }
  for (const i of s.startupItems ?? []) {
    if (!i.enabled || !i.canToggle || i.advice === "keep") continue;
    items.push({
      step: { type: "startupApp", id: i.id },
      group: "startup",
      title: `Stop ${i.name} starting with Windows`,
      detail: i.adviceReason,
      selected: i.advice === "disable",
      bytes: null,
      undoable: true,
    });
  }
  const appOfExe: Record<string, string> = { "chrome.exe": "chrome", "discord.exe": "discord", "steam.exe": "steam", "steamwebhelper.exe": "steam", "msedge.exe": "edge" };
  for (const c of clean.categories) {
    if (!c.bytes || (c.method !== "delete" && c.method !== "emptyRecycleBin")) continue;
    let detail = c.description;
    let selected = c.defaultSelected;
    if (c.blocked) {
      const closers = c.requiresClosed
        .map((e) => appOfExe[e])
        .map((id) => items.find((i) => i.step.type === "closeApp" && i.step.id === id))
        .filter((i): i is PlanItem => !!i);
      if (!closers.length) continue;
      selected = c.method === "delete" && closers.every((i) => i.selected);
      detail += ` Cleaned after it's closed (${closers[0].title.replace(/^Close /, "")}).`;
    }
    if (c.method === "emptyRecycleBin") {
      selected = false;
      detail += " This one is permanent: it can't be undone.";
    }
    items.push({ step: { type: "cleanup", category: c.id }, group: "cleanup", title: c.title, detail, selected, bytes: c.bytes, undoable: c.undoable });
  }
  const fixableHere = (f: Finding) => f.action?.kind === "fix" || f.action?.kind === "closeApps" || f.action?.kind === "chooseStartupApps";
  return {
    score: report.score,
    items,
    manual: report.findings
      .filter((f) => !f.hardware && (f.severity === "critical" || f.severity === "warning") && !fixableHere(f))
      .map((f) => ({ title: f.title, fix: f.fix, shortcut: f.shortcut })),
    hardware: report.findings.filter((f) => f.hardware && f.severity !== "good").map((f) => f.title),
    keepForUndo: clean.holdRecommended,
  };
}

export async function runOptimize(req: OptimizeRequest): Promise<OptimizeResult> {
  const out: OptimizeResult = { records: [], cleanup: null, errors: [] };
  const attempt = async (r: FixRequest) => {
    try {
      out.records.push(...(await applyFix(r)));
    } catch (e) {
      out.errors.push(e instanceof Error ? e.message : String(e));
    }
  };
  const close = req.steps.flatMap((s) => (s.type === "closeApp" ? [s.id] : []));
  if (close.length) await attempt({ type: "closeApps", ids: close });
  const fixes = req.steps.flatMap((s) => (s.type === "fix" ? [s.request] : []));
  for (const r of fixes.filter((r) => r.type !== "setRefreshRate")) await attempt(r);
  const startup = req.steps.flatMap((s) => (s.type === "startupApp" ? [s.id] : []));
  if (startup.length) await attempt({ type: "disableStartupApps", ids: startup });
  const categories = req.steps.flatMap((s) => (s.type === "cleanup" ? [s.category] : []));
  if (categories.length) {
    out.cleanup = await runCleanup({ categories, downloadIds: [], keepForUndo: req.keepForUndo });
    out.errors.push(...out.cleanup.categories.filter((c) => c.error).map((c) => `${c.title}: ${c.error}`));
  }
  for (const r of fixes.filter((r) => r.type === "setRefreshRate")) await attempt(r);
  return out;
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

/** Windows VPN connections switched on in the preview. */
const vpnOn = new Set<string>();
const vpnState = structuredClone(demoVpn) as unknown as VpnStatus;
/** What a VPN adds to ping in the preview (the sample's with/without gap). */
const VPN_EXTRA_MS = 21;

export async function networkCheck(): Promise<NetworkReport> {
  await wait(4500);
  const r = { ...(structuredClone(demoNetwork) as unknown as NetworkReport), scannedAtUnix: nowUnix() };
  const vpn = [...vpnOn][0];
  if (!vpn) {
    vpnState.withoutVpn = { ...vpnState.withoutVpn!, atUnix: r.scannedAtUnix };
    return r;
  }
  // Through the demo VPN: the same line, a stop further away.
  r.link = { kind: "vpn", adapter: vpn, speedMbps: null, wifi: null, wifiDetailsHidden: false };
  const shift = (p: PingStats): PingStats => ({
    ...p,
    minMs: p.minMs + VPN_EXTRA_MS,
    avgMs: p.avgMs + VPN_EXTRA_MS,
    maxMs: p.maxMs + VPN_EXTRA_MS,
    samples: p.samples.map((v) => (v === null ? null : v + VPN_EXTRA_MS)),
  });
  r.internet = r.internet.map(shift);
  r.findings = [
    {
      id: "network.vpn",
      severity: "info",
      category: "network",
      title: "Your traffic goes through a VPN",
      detail: `${vpn} carries your connection. A VPN adds a stop on the way, which usually adds ping; sometimes it finds a shorter route.`,
      fix: "Check again with the VPN off: the VPN card on this page then shows which way is faster for you.",
      action: null,
      shortcut: null,
    } as Finding,
    ...r.findings.filter((f) => !f.id.startsWith("network.wifi")),
  ];
  const best = Math.min(...r.internet.map((p) => p.avgMs));
  vpnState.withVpn = { ...vpnState.withVpn!, atUnix: r.scannedAtUnix, via: vpn, pingMs: best };
  return r;
}

export async function routeCheck(target: string): Promise<RouteReport> {
  await wait(2500);
  const t = target.trim();
  const ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(t);
  const host = /^(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9-]{1,63}$/.test(t);
  if (t && !ip && !host) throw new Error("Enter a server name (like play.example.com) or an IPv4 address (like 1.1.1.1).");
  // With a demo VPN on, the route starts at the VPN server; otherwise the
  // sample route to Cloudflare, or the far-away game server under the typed name.
  const [base, sampleName] = vpnOn.size
    ? [demoRouteVpn, "Cloudflare"]
    : t
      ? [demoRouteFar, "game.example.com"]
      : [demoRoute, "Cloudflare"];
  const r = structuredClone(base) as unknown as RouteReport;
  if (!t) return { ...r, scannedAtUnix: nowUnix() };
  const swap = (text: string) => text.split(sampleName).join(t);
  return { ...r, scannedAtUnix: nowUnix(), target: t, address: ip ? t : "203.0.113.9", title: swap(r.title), detail: swap(r.detail) };
}

export async function vpnStatus(): Promise<VpnStatus> {
  await wait(250);
  const active = [...vpnOn][0] ?? null;
  return {
    ...structuredClone(vpnState),
    connections: vpnState.connections.map((c) => ({ ...c, connected: vpnOn.has(c.name) })),
    active,
  };
}

export async function vpnSwitch(name: string, on: boolean): Promise<ChangeRecord> {
  await wait(1200);
  if (!vpnState.connections.some((c) => c.name === name)) {
    throw new Error(`There's no VPN connection called "${name}" in Windows' VPN settings.`);
  }
  if (vpnOn.has(name) === on) throw new Error(`"${name}" is already ${on ? "connected" : "disconnected"}.`);
  const set = (v: boolean) => (v ? vpnOn.add(name) : vpnOn.delete(name));
  set(on);
  return on
    ? log(`Connected the VPN "${name}"`, "Undo disconnects it again.", "", () => set(false))
    : log(`Disconnected the VPN "${name}"`, "Undo connects it again with the sign-in Windows saved.", "", () => set(true));
}

export async function saveReport(kind: ReportKind, label: string): Promise<string> {
  await wait(200);
  const prefix = { pc: "PC", phone: "iPhone", network: "Network" }[kind];
  const slug = label.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "report";
  return `C:\\Users\\you\\Documents\\Kakusei Reports\\${prefix}-${slug}-${new Date().toISOString().slice(0, 10)}.kakusei`;
}

// ---------------------------------------------------------------- playstation
// The sample DualSense over Bluetooth; its left stick drifts to the right.

export async function psControllers(): Promise<Controller[]> {
  await wait(300);
  return structuredClone(demoPlaystation.controllers as Controller[]);
}

export async function psStickTest(index: number): Promise<StickTest> {
  await wait(1500);
  if (!demoPlaystation.controllers[index]) throw new Error("That controller isn't connected any more.");
  return structuredClone(demoPsTest as StickTest);
}

export async function psRemotePlay(): Promise<RemotePlayStatus> {
  await wait(400);
  return structuredClone(demoPlaystation.remotePlay as RemotePlayStatus);
}

export async function psOpenRemotePlay(): Promise<void> {
  await wait(150);
}

// ---------------------------------------------------------------- game settings
// The sample PC: Fortnite with VSync on and 75% 3D resolution; Roblox capped
// at 60 FPS, and the 165 Hz screen set to 60 Hz. Roblox's recommendation
// follows the screen, so it changes once Scan's refresh rate fix is applied.
// Undo in Changes puts the old values back.

const fortnite = structuredClone((demoGames as GameStatus[]).find((g) => g.game === "fortnite")!);
/** Roblox's saved Maximum Frame Rate. */
let robloxCap = 60;

function retitle(g: GameStatus) {
  const n = g.items.filter((i) => i.canApply).length;
  g.title = n ? `${n} setting${n === 1 ? "" : "s"} to change in ${g.name}` : `${g.name} already matches`;
  g.detail = n
    ? "Tick the ones you want. Each change is logged in Changes, and Undo puts the old values back."
    : "Every setting Kakusei can change is already where the sources recommend.";
}

/** Roblox as the desktop app would read it: the sample screen runs at 165 Hz once fixed. */
function robloxGame(): GameStatus {
  const hz = fixed.has("display.refresh-rate") ? 165 : 60;
  const g = structuredClone(((hz === 165 ? demoGames165 : demoGames) as GameStatus[]).find((x) => x.game === "roblox")!);
  const item = g.items[0];
  item.current = `${robloxCap} FPS`;
  item.canApply = robloxCap !== hz;
  retitle(g);
  return g;
}

export async function gameSettings(): Promise<GameStatus[]> {
  await wait(300);
  return [structuredClone(fortnite), robloxGame()];
}

export async function gameSettingsApply(game: GameId, ids: string[]): Promise<ChangeRecord> {
  await wait(400);
  const g = game === "fortnite" ? fortnite : robloxGame();
  const picked = g.items.filter((i) => ids.includes(i.id) && i.canApply);
  if (!picked.length) throw new Error(`${g.name} already has those settings.`);
  const title = `Pro-style settings for ${g.name}: ${picked.map((i) => i.label).join(", ")}`;
  const detail = `Changed in ${g.name}'s settings file while it was closed. Undo puts the old values back (close ${g.name} first).`;
  if (game === "roblox") {
    const old = robloxCap;
    robloxCap = parseInt(picked[0].pro, 10);
    return log(title, detail, "", () => {
      robloxCap = old;
    });
  }
  const old = picked.map((i) => ({ item: i, current: i.current }));
  for (const i of picked) {
    i.current = i.pro;
    i.canApply = false;
  }
  retitle(g);
  return log(title, detail, "", () => {
    for (const o of old) {
      o.item.current = o.current;
      o.item.canApply = true;
    }
    retitle(g);
  });
}

// ---------------------------------------------------------------- retro games
// The sample games folder is homebrew; mGBA and RetroArch (with a Game Boy and
// a SNES core) are installed. Nothing is ever started in the preview.

let retroFolder = false;

/** Cheats by game id. The sample has two on for Goodboy Galaxy (made-up codes). */
const retroCheatStore = new Map<string, Cheat[]>([
  [
    "GBA/Goodboy Galaxy (Demo).gba",
    [
      { name: "Infinite health", lines: ["3E2A41C8 0A6B12F0"], on: true, kind: "GameShark / Action Replay" },
      { name: "Max coins", lines: ["82025B34 03E7"], on: true, kind: "CodeBreaker" },
      { name: "Moon jump", lines: ["7A1C33E0 19F2B800"], on: false, kind: "GameShark / Action Replay" },
    ],
  ],
]);

/** Patches by game id. The sample has one on for Goodboy Galaxy (made up). */
const retroPatchStore = new Map<string, Patch[]>([
  ["GBA/Goodboy Galaxy (Demo).gba", [{ id: "p1", name: "Brighter colors", format: "IPS", sizeBytes: 3_214, on: true, checked: false }]],
]);
/** The files the preview "picks", in turn, when a patch is added (made up). */
const DEMO_PATCH_FILES: Omit<Patch, "id" | "on">[] = [
  { name: "Hard mode v1.2", format: "BPS", sizeBytes: 48_920, checked: true },
  { name: "New sprites", format: "UPS", sizeBytes: 211_455, checked: true },
  { name: "Fast text", format: "IPS", sizeBytes: 812, checked: false },
];
let demoPatchPick = 0;

function retroNow(): RetroStatus {
  const s = structuredClone((retroFolder ? demoRetro : demoRetroEmpty) as RetroStatus);
  s.adminPassword = demoOwner;
  s.windowOnly = family?.settings.retroWindowOnly ?? false;
  for (const sys of s.systems)
    for (const g of sys.games) {
      g.cheatsOn = (retroCheatStore.get(g.id) ?? []).filter((c) => c.on).length;
      g.patchesOn = (retroPatchStore.get(g.id) ?? []).filter((p) => p.on).length;
      g.creaturesOn = (retroCreatureStore.get(g.id) ?? []).filter((c) => c.on).length;
      g.backups = (demoSaveStore.get(g.id)?.saves ?? []).reduce((n, sv) => n + sv.versions.length, 0) || g.backups;
      g.lastPlayed = demoPlayed.get(g.id) ?? null;
    }
  s.builtin.on = builtinOnSince !== null;
  s.builtin.onSince = builtinOnSince;
  return s;
}

/** When Play last started each game: seeded like the sample, then set by Play. */
const demoPlayed = new Map<string, number>([
  ["GBA/Pokemon Emerald.gba", nowUnix() - 2 * 3600],
  ["Game Boy Color/Tobu Tobu Girl Deluxe.gbc", nowUnix() - 26 * 3600],
  ["Game Boy/uCity.gb", nowUnix() - 3 * 86_400],
]);

function retroGame(id: string) {
  for (const sys of (demoRetro as RetroStatus).systems) {
    const g = sys.games.find((x) => x.id === id);
    if (g) return { sys, g };
  }
  throw new Error("That game isn't in your games folder any more. Press Check again.");
}

/** The owner's admin password the preview has built in (`?noowner`: a copy built without one). */
export const DEMO_OWNER_PASSWORD = "owner-demo-1";
const demoOwner = !(typeof location !== "undefined" && new URLSearchParams(location.search).has("noowner"));
const NOT_SET =
  "Admin mode isn't set up in this copy of Kakusei. It unlocks only with the owner's admin password, and this copy was built without one.";
let ownerFailures = 0;

function checkAdmin(pw: string) {
  if (!demoOwner) throw new Error(NOT_SET);
  if (ownerFailures >= 5) throw new Error("Too many wrong passwords. Try again in 60 seconds.");
  if (pw !== DEMO_OWNER_PASSWORD) {
    ownerFailures++;
    throw new Error("That's not the admin password.");
  }
  ownerFailures = 0;
}

export async function adminOwner(): Promise<OwnerStatus> {
  return { builtIn: demoOwner, minPassword: 10 };
}

export async function adminUnlock(password: string): Promise<void> {
  await wait(250);
  checkAdmin(password);
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** `n` characters of base64 for `bits` bits, the spare bits at the end zero (as a real code has). */
const randomB64 = (n: number, bits: number) =>
  Array.from({ length: n }, (_, i) => {
    const spare = i === n - 1 ? n * 6 - bits : 0;
    return B64[(Math.floor(Math.random() * 64) >> spare) << spare];
  }).join("");

/** A made-up code in the shape of a real one: the preview hashes nothing. */
export async function adminMakeOwnerCode(password: string): Promise<string> {
  await wait(600);
  if ([...password].length < 10) throw new Error("Use at least 10 characters for the admin password: a few random words work well.");
  if (password.trim() !== password) throw new Error("The admin password can't start or end with a space.");
  return ["", "argon2id", "v=19", "m=65536,t=3,p=1", randomB64(22, 128), randomB64(43, 256)].join("$");
}

export async function retroStatus(): Promise<RetroStatus> {
  await wait(300);
  return retroNow();
}

export async function retroPickLibrary(): Promise<RetroStatus | null> {
  await wait(200);
  retroFolder = true;
  return retroNow();
}

export async function retroForgetLibrary(): Promise<RetroStatus> {
  await wait(150);
  retroFolder = false;
  return retroNow();
}

export async function retroAddEmulator(): Promise<null> {
  await wait(100);
  return null;
}

export async function retroAddCore(): Promise<null> {
  await wait(100);
  return null;
}

export async function retroPlay(id: string): Promise<string> {
  await wait(200);
  const { sys, g } = retroGame(id);
  if (family?.settings.retroWindowOnly && sys.windowPlays) {
    const what = g.window
      ? "Press Play to open it there."
      : `Kakusei's window needs a ${sys.name} core first: get one in RetroArch (Online Updater → Core Downloader), or add a core file.`;
    throw new Error(`Family controls keep ${sys.name} games in Kakusei's window, so only the cheats and mods added there are used. ${what}`);
  }
  if (!g.playsWith) throw new Error(`No emulator on this PC plays ${sys.name} games yet.`);
  demoPlayed.set(id, nowUnix());
  return `${g.title} in ${g.playsWith}`;
}

// ---------------------------------------------------------------- terms

/** The preview has agreed already, unless opened with ?terms (to see the first-run agreement). */
const TERMS_VERSION = 5;
const TERMS_DATE = "22 December 2026";
let demoTermsAgreed: number | null = typeof location !== "undefined" && new URLSearchParams(location.search).has("terms") ? null : TERMS_VERSION;

export async function termsStatus(): Promise<TermsStatus> {
  return { version: TERMS_VERSION, date: TERMS_DATE, agreed: demoTermsAgreed, needed: demoTermsAgreed !== TERMS_VERSION };
}

export async function termsAgree(version: number): Promise<TermsStatus> {
  await wait(150);
  if (version !== TERMS_VERSION) throw new Error("The terms changed while they were open. Read the new ones, then agree.");
  demoTermsAgreed = version;
  return termsStatus();
}

const demoUpdate = typeof location !== "undefined" ? new URLSearchParams(location.search).get("update") : null;

/** The browser preview opens no game windows, except Emerald's with ?update=game (to show the update banner waiting for it). */
export async function retroOpenGames(): Promise<string[]> {
  return demoUpdate === "game" ? ["Pokemon Emerald"] : [];
}

/** No update in the preview, unless it's opened with ?update. */
export async function checkForUpdate(): Promise<{ version: string; downloadAndInstall: () => Promise<void> } | null> {
  if (demoUpdate === null) return null;
  return {
    version: "0.99.0",
    downloadAndInstall: async () => {
      throw new Error("The preview can't update itself. In the app this downloads, checks and installs the new version.");
    },
  };
}

export async function retroPlayWindow(id: string): Promise<string> {
  await wait(200);
  const { sys, g } = retroGame(id);
  if (!sys.windowPlays) throw new Error(`Kakusei's window doesn't play ${sys.name} games. Play it in ${sys.playsWith ?? "an emulator"} instead.`);
  if (!g.window) throw new Error(`Kakusei's window needs a ${sys.name} core. Get one in RetroArch (Online Updater → Core Downloader), or add a core file.`);
  demoPlayed.set(id, nowUnix());
  return `${g.title} in Kakusei's window`;
}

/** Cheat lines the way Kakusei cleans them up (Game Boy, GBA; others loosely). */
function cheatLine(system: string, name: string, raw: string): [string, string] {
  const flat = raw.trim().toUpperCase().replace(/[\s-]/g, "");
  const hex = /^[0-9A-F]+$/.test(flat);
  const bad = (hint: string) => new Error(`"${raw.trim()}" isn't a ${name} code. ${hint}`);
  if (system === "gameBoy" || system === "gameBoyColor") {
    if (hex && flat.length === 8) return [flat, "GameShark"];
    if (hex && flat.length === 6) return [`${flat.slice(0, 3)}-${flat.slice(3)}`, "Game Genie"];
    if (hex && flat.length === 9) return [`${flat.slice(0, 3)}-${flat.slice(3, 6)}-${flat.slice(6)}`, "Game Genie"];
    throw bad("GameShark codes are 8 characters (01xxxxxx), Game Genie codes look like 123-456-789.");
  }
  if (system === "gameBoyAdvance") {
    if (hex && flat.length === 16) return [`${flat.slice(0, 8)} ${flat.slice(8)}`, "GameShark / Action Replay"];
    if (hex && flat.length === 12) return [`${flat.slice(0, 8)} ${flat.slice(8)}`, "CodeBreaker"];
    throw bad("GameShark and Action Replay codes are 8 + 8 characters, CodeBreaker codes 8 + 4.");
  }
  if (/^[0-9A-Z:]{6,12}$/.test(flat)) return [flat, "Game Genie"];
  throw bad("Check the code and try again.");
}

export async function retroCheats(password: string, id: string): Promise<Cheat[]> {
  await wait(150);
  checkAdmin(password);
  return structuredClone(retroCheatStore.get(id) ?? []);
}

export async function retroSetCheats(password: string, id: string, inputs: CheatInput[]): Promise<Cheat[]> {
  await wait(200);
  checkAdmin(password);
  const { sys } = retroGame(id);
  if (!sys.windowPlays) throw new Error(`Kakusei's window doesn't play ${sys.name} games, so it can't use cheats for them.`);
  if (inputs.length > 100) throw new Error("That's more than 100 cheats for one game.");
  const out: Cheat[] = inputs.map((c) => {
    const name = c.name.trim();
    if (!name) throw new Error("Give each cheat a name.");
    if (name.length > 60) throw new Error(`"${name.slice(0, 20)}…" is too long a name (60 characters at most).`);
    const lines = c.code.split(/[\n+]/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) throw new Error(`"${name}" has no code.`);
    const done = lines.map((l) => cheatLine(sys.system, sys.name, l));
    const kinds = new Set(done.map(([, k]) => k));
    if (kinds.size > 1) throw new Error(`"${name}" mixes ${[...kinds].join(" and ")} codes. Make one cheat for each.`);
    return { name, lines: done.map(([l]) => l), on: c.on, kind: done[0][1] };
  });
  if (out.length) retroCheatStore.set(id, out);
  else retroCheatStore.delete(id);
  return structuredClone(out);
}

export async function retroPatches(password: string, id: string): Promise<Patch[]> {
  await wait(150);
  checkAdmin(password);
  return structuredClone(retroPatchStore.get(id) ?? []);
}

export async function retroAddPatch(password: string, id: string): Promise<Patch[] | null> {
  await wait(250);
  checkAdmin(password);
  const { sys } = retroGame(id);
  if (!sys.windowPlays) throw new Error(`Patches work in Kakusei's window, which doesn't play ${sys.name} games.`);
  const list = retroPatchStore.get(id) ?? [];
  if (list.length >= 10) throw new Error("A game can have up to 10 patches. Remove one first.");
  const file = DEMO_PATCH_FILES[demoPatchPick++ % DEMO_PATCH_FILES.length];
  const next = [...list, { ...file, id: `p${Date.now()}${demoPatchPick}`, on: true }];
  retroPatchStore.set(id, next);
  return structuredClone(next);
}

export async function retroSetPatches(password: string, id: string, states: PatchState[]): Promise<Patch[]> {
  await wait(150);
  checkAdmin(password);
  const old = retroPatchStore.get(id) ?? [];
  const next = states.map((st) => {
    const p = old.find((x) => x.id === st.id);
    if (!p) throw new Error("That patch isn't on the list any more. Open Mods again.");
    return { ...p, on: st.on };
  });
  if (new Set(next.map((p) => p.id)).size !== next.length) throw new Error("A patch is on the list twice.");
  if (next.length) retroPatchStore.set(id, next);
  else retroPatchStore.delete(id);
  return structuredClone(next);
}

// Creatures: Pyrokit, an original sample made by the real maker (demo-creatures.json).

const creatureCat = demoCreatures.catalog as CreatureCatalog;
const retroCreatureStore = new Map<string, Creature[]>([["GBA/Pokemon Emerald.gba", structuredClone(demoCreatures.creatures) as Creature[]]]);

function creatureGame(id: string) {
  const { g } = retroGame(id);
  if (!g.pokemon || !["emerald", "fireRed", "leafGreen"].includes(g.pokemon))
    throw new Error("The creature maker works with Pokémon Emerald, FireRed and LeafGreen (English and European releases).");
}

/** The same checks as the real maker (creatures.rs `check`). */
function creatureCheck(c: Creature) {
  const n = [...c.name.trim()].length;
  if (n === 0 || n > 10) throw new Error("Give it a name of 10 letters at most.");
  if (!creatureCat.species.some((s) => s.id === c.replaces)) throw new Error("Pick the Pokémon it takes the place of.");
  if (c.types.some((t) => !creatureCat.types.some((x) => x.id === t))) throw new Error("Pick its types from the list.");
  if (c.stats.some((v) => !Number.isInteger(v) || v < 1 || v > 255)) throw new Error("Base stats go from 1 to 255.");
  if (!c.abilities[0] || c.abilities.some((a) => a !== 0 && !creatureCat.abilities.some((x) => x.id === a)))
    throw new Error("Pick its ability from the list.");
  if (c.moves.length < 1 || c.moves.length > demoCreatures.maxMoves) throw new Error(`Give it between 1 and ${demoCreatures.maxMoves} moves to learn.`);
  if (c.moves.some((m) => !creatureCat.moves.some((x) => x.id === m.move))) throw new Error("Pick each move from the list.");
  if (c.moves.some((m) => !Number.isInteger(m.level) || m.level < 1 || m.level > 100)) throw new Error("Moves are learned at levels 1 to 100.");
  if (!c.moves.some((m) => m.level === 1)) throw new Error("Give it at least one move it knows from level 1, or a newly caught one could have none.");
  if (!c.front) throw new Error("Pick a front picture.");
}

export async function retroCreatures(password: string, id: string): Promise<CreatureList> {
  await wait(200);
  checkAdmin(password);
  creatureGame(id);
  return { creatures: structuredClone(retroCreatureStore.get(id) ?? []), catalog: creatureCat };
}

export async function retroSaveCreature(password: string, id: string, creature: Creature): Promise<Creature[]> {
  await wait(300);
  checkAdmin(password);
  creatureGame(id);
  creatureCheck(creature);
  const list = structuredClone(retroCreatureStore.get(id) ?? []);
  const c: Creature = { ...structuredClone(creature), name: creature.name.trim(), moves: [...creature.moves].sort((a, b) => a.level - b.level) };
  const other = list.find((o) => o.replaces === c.replaces && o.id !== c.id);
  if (other)
    throw new Error(`${other.name} already takes the place of ${creatureCat.species.find((s) => s.id === c.replaces)!.name}. Pick another Pokémon.`);
  const at = c.id ? list.findIndex((o) => o.id === c.id) : -1;
  if (at >= 0) list[at] = c;
  else if (list.length >= demoCreatures.maxCreatures) throw new Error(`A game can have up to ${demoCreatures.maxCreatures} creatures. Remove one first.`);
  else list.push({ ...c, id: `c${Date.now()}` });
  retroCreatureStore.set(id, list);
  return structuredClone(list);
}

export async function retroSetCreatures(password: string, id: string, states: CreatureState[]): Promise<Creature[]> {
  await wait(150);
  checkAdmin(password);
  creatureGame(id);
  const old = retroCreatureStore.get(id) ?? [];
  const next = states.map((st) => {
    const c = old.find((x) => x.id === st.id);
    if (!c) throw new Error("That creature isn't on the list any more. Open Creatures again.");
    return { ...c, on: st.on };
  });
  if (new Set(next.map((c) => c.id)).size !== next.length) throw new Error("A creature is on the list twice.");
  if (next.length) retroCreatureStore.set(id, next);
  else retroCreatureStore.delete(id);
  return structuredClone(next);
}

/** The preview "picks" the sample picture (Kakusei's own fire fox). */
export async function retroCreaturePicture(password: string): Promise<CreaturePicture | null> {
  await wait(200);
  checkAdmin(password);
  return structuredClone(demoCreatures.picture);
}

// Pokémon saves: an Emerald party made by the real editor (demo-pokemon.json).

const POKEMON_ID = "GBA/Pokemon Emerald.gba";
let pokemonParty = structuredClone(demoPokemon.save.party) as NonNullable<PokemonSave["party"]>;
const pokemonCat = demoPokemon.catalog as PokemonCatalog;
const NATURES = pokemonCat.natures.map((n) => n.name);

function pokemonNow(): PokemonSave {
  return { ...(structuredClone(demoPokemon.save) as PokemonSave), party: structuredClone(pokemonParty), adminPassword: demoOwner };
}

function pokemonCheck(id: string) {
  if (id !== POKEMON_ID) throw new Error("Kakusei's Pokémon editor works with the English and European releases of Pokémon Red, Blue, Yellow, Ruby, Sapphire, Emerald, FireRed and LeafGreen. It doesn't recognise this game.");
}

const defaultName = (dex: number) => pokemonCat.species.find((s) => s.id === dex)!.name.toUpperCase().replace("’", "'");
const sameName = (a: string, b: string) => {
  const norm = (x: string) => x.replace(/[ .]/g, "").replace("’", "'").toUpperCase();
  return norm(a) === norm(b);
};

/** The game's stat formula (pokeemerald's CalculateMonStats). */
function pokemonStats(m: PokemonMon, natureName: string) {
  const base = demoPokemon.base[m.species];
  const ivs = m.stats.map((s) => s.iv);
  const evs = m.stats.map((s) => s.ev);
  const nature = NATURES.indexOf(natureName);
  const up = Math.floor(nature / 5) + 1;
  const down = (nature % 5) + 1;
  const calc = (i: number) => 2 * base[i] + ivs[i] + Math.floor(evs[i] / 4);
  m.stats.forEach((s, i) => {
    if (i === 0) {
      s.value = m.species === 292 ? 1 : Math.floor((calc(0) * m.level) / 100) + m.level + 10;
      return;
    }
    let n = Math.floor((calc(i) * m.level) / 100) + 5;
    if (up !== down && i === up) n = Math.floor((n * 110) / 100);
    if (up !== down && i === down) n = Math.floor((n * 90) / 100);
    s.value = n;
  });
  m.hp = m.stats[0].value;
}

function applyPokemon(m: PokemonMon, e: PokemonEdit): string[] {
  const said: string[] = [];
  const level = e.level ?? m.level;
  if (level < 1 || level > 100) throw new Error("Levels go from 1 to 100.");
  if (e.species !== undefined && !pokemonCat.species.some((s) => s.id === e.species)) throw new Error("Pick a Pokémon from the list.");
  if (e.moves) {
    const mv = e.moves.filter((x) => x);
    if (!mv.length || mv.length > 4) throw new Error("A Pokémon needs 1 to 4 moves.");
    if (new Set(mv).size !== mv.length) throw new Error("A Pokémon can't know the same move twice.");
  }
  if (e.ivs && (e.ivs.length !== 6 || e.ivs.some((v) => v < 0 || v > 31))) throw new Error("IVs are 6 numbers from 0 to 31.");
  if (e.evs) {
    if (e.evs.length !== 6 || e.evs.some((v) => v < 0 || v > 255)) throw new Error("EVs are 6 numbers from 0 to 255.");
    if (e.evs.reduce((a, b) => a + b, 0) > 510) throw new Error("EVs can add up to 510 at most.");
  }
  const nick = e.nickname?.trim();
  if (nick && (nick.length > 10 || !/^[A-Za-z0-9 .,!?\-'’♂♀/éÀ-ÿ]+$/.test(nick))) {
    throw new Error(nick.length > 10 ? "Names can be 10 letters at most." : `“${[...nick].find((c) => !/[A-Za-z0-9 .,!?\-'’♂♀/éÀ-ÿ]/.test(c))}” can't be used in a name in this game.`);
  }
  const wasDefault = sameName(m.nickname, defaultName(m.species));
  if (e.species !== undefined && e.species !== m.species) {
    said.push(`${m.speciesName} → ${pokemonCat.species.find((s) => s.id === e.species)!.name}`);
    m.species = e.species;
    m.speciesName = pokemonCat.species.find((s) => s.id === e.species)!.name;
    if (wasDefault && e.nickname === undefined) m.nickname = defaultName(m.species);
  }
  if (level !== m.level) said.push(`level ${m.level} → ${level}`);
  m.level = level;
  if (e.nickname !== undefined) {
    const n = nick || defaultName(m.species);
    if (nick && n !== m.nickname) said.push(`nickname ${n}`);
    m.nickname = n;
  }
  if (e.moves) {
    m.moves = e.moves
      .filter((x) => x)
      .map((id) => ({ id, name: pokemonCat.moves.find((x) => x.id === id)!.name, pp: demoPokemon.pp[id], maxPp: demoPokemon.pp[id] }));
    said.push(`moves ${m.moves.map((x) => x.name).join(", ")}`);
  }
  if (e.ivs) {
    m.stats.forEach((s, i) => (s.iv = e.ivs![i]));
    said.push("IVs");
  }
  if (e.evs) {
    m.stats.forEach((s, i) => (s.ev = e.evs![i]));
    said.push("EVs");
  }
  if (e.item !== undefined && e.item !== (m.item ?? 0)) {
    const it = pokemonCat.items.find((x) => x.id === e.item);
    if (e.item && !it) throw new Error("Pick a held item from the list.");
    m.item = e.item || null;
    m.itemName = it?.name ?? null;
    said.push(it ? `holds ${it.name}` : "holds nothing");
  }
  if (e.ball !== undefined && e.ball !== m.ball) {
    const ball = pokemonCat.balls.find((b) => b.id === e.ball);
    if (!ball) throw new Error("Pick a Poké Ball from the list.");
    m.ball = ball.id;
    m.ballName = ball.name;
    said.push(`in a ${ball.name}`);
  }
  if (e.nature !== undefined && NATURES[e.nature] !== m.nature) {
    m.nature = NATURES[e.nature];
    said.push(`${m.nature} nature`);
  }
  if (e.shiny !== undefined && e.shiny !== m.shiny) {
    m.shiny = e.shiny;
    said.push(e.shiny ? "shiny" : "not shiny");
  }
  m.moves.forEach((x) => (x.pp = x.maxPp));
  pokemonStats(m, m.nature!);
  return said;
}

const sentence = (said: string[]) => {
  const s = said.join(", ");
  return s ? s[0].toUpperCase() + s.slice(1) + "." : "Healed it.";
};

/** Logs a save change. Like the app, undo refuses once the save changed again. */
function pokemonLog(title: string, detail: string, before: typeof pokemonParty, saveBack?: () => void) {
  const after = JSON.stringify(pokemonParty);
  log(title, detail, "", () => {
    if (JSON.stringify(pokemonParty) !== after) {
      throw new Error(
        "The save has changed since (the game saved, or a newer change in this list), so undoing this would throw away newer progress. Undo the newer changes first, or leave it as it is.",
      );
    }
    pokemonParty = before;
    saveBack?.();
  });
}

export async function pokemonSave(id: string): Promise<PokemonSave> {
  await wait(150);
  pokemonCheck(id);
  return pokemonNow();
}

export async function pokemonCatalog(id: string): Promise<PokemonCatalog> {
  await wait(80);
  pokemonCheck(id);
  return structuredClone(pokemonCat);
}

export async function pokemonEdit(password: string, id: string, slot: number, edit: PokemonEdit): Promise<PokemonSave> {
  await wait(250);
  checkAdmin(password);
  pokemonCheck(id);
  const before = structuredClone(pokemonParty);
  const next = structuredClone(pokemonParty);
  const m = next.mons[slot];
  if (!m) throw new Error("That Pokémon isn't in the party any more. Press Check again.");
  const name = m.nickname;
  const said = applyPokemon(m, edit);
  pokemonParty = next;
  pokemonLog(`Changed ${name} in Pokémon Emerald`, sentence(said), before, demoSaveChanged(id));
  return pokemonNow();
}

export async function pokemonAdd(password: string, id: string, edit: PokemonEdit): Promise<PokemonSave> {
  await wait(250);
  checkAdmin(password);
  pokemonCheck(id);
  if (pokemonParty.mons.length >= 6) throw new Error("The party is full (6 Pokémon). Put one in the PC in the game first.");
  if (edit.species === undefined) throw new Error("Pick which Pokémon to add.");
  const sp = pokemonCat.species.find((s) => s.id === edit.species);
  if (!sp) throw new Error("Pick a Pokémon from the list.");
  const before = structuredClone(pokemonParty);
  const next = structuredClone(pokemonParty);
  const level = edit.level ?? 5;
  // The preview has no learnsets: a new Pokémon starts with Tackle and Growl.
  const m: PokemonMon = {
    slot: next.mons.length,
    species: sp.id,
    speciesName: sp.name,
    nickname: defaultName(sp.id),
    level,
    hp: 0,
    egg: false,
    moves: [33, 45].map((mv) => ({ id: mv, name: pokemonCat.moves.find((x) => x.id === mv)!.name, pp: demoPokemon.pp[mv], maxPp: demoPokemon.pp[mv] })),
    stats: pokemonCat.stats.map((name) => ({ name, value: 0, iv: 31, ev: 0, ivFixed: false })),
    item: null,
    itemName: null,
    ball: 4,
    ballName: "Poké Ball",
    nature: NATURES[(sp.id * 7) % 25],
    shiny: false,
    gender: null,
    editable: true,
  };
  applyPokemon(m, { ...edit, species: undefined, level: undefined });
  next.mons.push(m);
  pokemonParty = next;
  pokemonLog(`Added ${sp.name} to the party in Pokémon Emerald`, `Level ${level}.`, before, demoSaveChanged(id));
  return pokemonNow();
}

export async function pokemonImport(password: string, id: string): Promise<null> {
  await wait(100);
  checkAdmin(password);
  pokemonCheck(id);
  return null;
}

export async function pokemonExport(id: string, _name: string): Promise<null> {
  await wait(100);
  pokemonCheck(id);
  return null;
}

// ---------------------------------------------------------------- built-in emulator and save backups
// The sample copy has mGBA built in, off until an admin turns it on. Save
// backups are made up (Pokémon Emerald and uCity have some); the preview never
// touches files.

let builtinOnSince: number | null = null;

export async function retroBuiltinSet(password: string, on: boolean, ownGames: boolean): Promise<RetroStatus> {
  await wait(200);
  checkAdmin(password);
  if (on && !ownGames) throw new Error("Confirm that the games played here are your own (copied from your cartridges) or free homebrew first.");
  if ((builtinOnSince !== null) !== on) {
    if (on) {
      builtinOnSince = nowUnix();
      const v = (demoRetro as RetroStatus).builtin.version;
      log(
        "Turned on the built-in emulator",
        `mGBA ${v} now plays Game Boy, Game Boy Color and Game Boy Advance games in Kakusei's window. An admin confirmed the games played are their own or free homebrew.`,
        "",
        () => {
          builtinOnSince = null;
        },
      );
    } else {
      builtinOnSince = null;
      log("Turned off the built-in emulator", "Only an admin can turn it on again.", "", undefined, false);
    }
  }
  return retroNow();
}

const KEEP_BACKUPS = 30;
/** Copies of one save the player can keep for good, besides those. */
const KEPT_MAX = 50;
const REASON_SAID: Record<BackupReason, string> = {
  beforePlaying: "before playing",
  whilePlaying: "while playing",
  afterPlaying: "after playing",
  otherEmulator: "before playing in another emulator",
  beforeChange: "before the save editor changed it",
  beforeRestore: "before a backup was put back",
  byHand: "backed up by hand",
};
/** Saves by game id, made the first time a game's backups are asked for. */
const demoSaveStore = new Map<string, GameSaves>();
let demoSaveId = 1;
const demoSha = () => `demo-${demoSaveId++}`;

/** Hours ago and why (and a name, when the player kept it), newest first. */
const DEMO_BACKUPS: Record<string, { size: number; copies: ([number, BackupReason] | [number, BackupReason, string])[] }> = {
  "GBA/Pokemon Emerald.gba": {
    size: 131_072,
    copies: [
      [2, "afterPlaying"],
      [2.3, "whilePlaying"],
      [2.6, "whilePlaying"],
      [3, "beforePlaying"],
      [26, "beforeChange"],
      [27, "afterPlaying"],
      [28, "beforePlaying"],
      [50, "afterPlaying"],
      [51, "beforePlaying"],
      [98, "otherEmulator"],
      [120, "byHand", "Before the Elite Four"],
      [170, "beforePlaying"],
    ],
  },
  "Game Boy/uCity.gb": { size: 32_768, copies: [[5, "afterPlaying"], [6, "beforePlaying"], [75, "afterPlaying"]] },
};

function demoSavesFor(id: string): GameSaves {
  const have = demoSaveStore.get(id);
  if (have) return have;
  const { g } = retroGame(id);
  const file = id.split("/").pop()!;
  const stem = file.replace(/\.[^.]+$/, "");
  const seed = DEMO_BACKUPS[id];
  const now = nowUnix();
  const plain: SaveFileView = {
    key: `k${demoSaveId++}`,
    name: `${stem}.sav`,
    label: "The game without patches",
    current: true,
    exists: !!seed,
    size: seed?.size ?? 0,
    modified: seed ? now - Math.round(seed.copies[0][0] * 3600) : null,
    sha: null,
    versions: (seed?.copies ?? []).map(([h, reason, name]) => ({
      id: `v${demoSaveId++}`,
      at: now - Math.round(h * 3600),
      size: seed!.size,
      sha: demoSha(),
      reason,
      kept: !!name,
      name: name ?? null,
    })),
  };
  plain.sha = plain.versions[0]?.sha ?? null;
  const saves = [plain];
  const patches = (retroPatchStore.get(id) ?? []).filter((p) => p.on).map((p) => p.name);
  if (patches.length) {
    saves.push({
      key: `k${demoSaveId++}`,
      name: `${stem} [${patches.join(" + ")}].sav`,
      label: `With ${patches.join(" + ")}`,
      current: true,
      exists: true,
      size: 65_536,
      modified: now - 4 * 86_400,
      sha: demoSha(),
      versions: [],
    });
    // Like the app: a plain save that was never made is left out.
    if (!plain.exists) saves.shift();
  }
  const out: GameSaves = { id, title: g.title, saves, keep: KEEP_BACKUPS };
  demoSaveStore.set(id, out);
  return out;
}

/** Keeps a copy of a save unless the newest copy is the same; the oldest
 * copies the player didn't keep make room. */
function demoKeep(sv: SaveFileView, reason: BackupReason): boolean {
  if (!sv.exists || !sv.sha || sv.versions[0]?.sha === sv.sha) return false;
  sv.versions.unshift({ id: `v${demoSaveId++}`, at: nowUnix(), size: sv.size, sha: sv.sha, reason, kept: false, name: null });
  // Newest first, so the oldest unkept copy is the last one.
  while (sv.versions.filter((v) => !v.kept).length > KEEP_BACKUPS) {
    let i = sv.versions.length - 1;
    while (sv.versions[i].kept) i--;
    sv.versions.splice(i, 1);
  }
  return true;
}

/** The save editor changed a game's save: keep a copy first, like the app.
 * Returns what undo calls to put the save back. */
function demoSaveChanged(id: string): () => void {
  const sv = demoSavesFor(id).saves[0];
  demoKeep(sv, "beforeChange");
  const before = { sha: sv.sha, modified: sv.modified, exists: sv.exists };
  sv.exists = true;
  sv.sha = demoSha();
  sv.modified = nowUnix();
  return () => Object.assign(sv, before);
}

export async function retroSaves(id: string): Promise<GameSaves> {
  await wait(150);
  return structuredClone(demoSavesFor(id));
}

export async function retroBackUp(id: string): Promise<{ saves: GameSaves; message: string }> {
  await wait(200);
  const g = demoSavesFor(id);
  const current = g.saves.filter((sv) => sv.current);
  const made = current.map((sv) => demoKeep(sv, "byHand")).filter(Boolean).length;
  const message = !current.some((sv) => sv.exists)
    ? "There's no save yet. Play the game and save in it first."
    : made === 0
      ? "Already backed up: the newest copy is the same as the save."
      : "Backed up the save.";
  return { saves: structuredClone(g), message };
}

export async function retroBackUpAll(): Promise<string> {
  await wait(300);
  if (!retroFolder) throw new Error("Choose your games folder first.");
  let saves = 0;
  let made = 0;
  for (const sys of (demoRetro as RetroStatus).systems)
    for (const game of sys.games)
      for (const sv of demoSavesFor(game.id).saves.filter((x) => x.current && x.exists)) {
        saves++;
        if (demoKeep(sv, "byHand")) made++;
      }
  const n = (k: number) => (k === 1 ? "1 save" : `${k} saves`);
  if (saves === 0) return "No game has a save yet.";
  if (made === 0) return saves === 1 ? "The save was already backed up." : `All ${saves} saves were already backed up.`;
  return made === saves ? `Backed up ${n(made)}.` : `Backed up ${n(made)}; ${n(saves - made)} already backed up.`;
}

function demoBackup(id: string, key: string, version: string) {
  const sv = demoSavesFor(id).saves.find((x) => x.key === key);
  const v = sv?.versions.find((x) => x.id === version);
  if (!sv || !v) throw new Error("That backup isn't there any more.");
  return { sv, v };
}

export async function retroRestoreSave(id: string, key: string, version: string): Promise<{ saves: GameSaves; message: string }> {
  await wait(250);
  const { sv, v } = demoBackup(id, key, version);
  const g = demoSavesFor(id);
  if (sv.sha === v.sha) return { saves: structuredClone(g), message: "The save is already the same as that backup." };
  demoKeep(sv, "beforeRestore");
  const before = { sha: sv.sha, modified: sv.modified, exists: sv.exists };
  sv.sha = v.sha;
  sv.exists = true;
  sv.modified = nowUnix();
  log(
    `Put back a backup of the ${g.title} save`,
    `The copy kept ${REASON_SAID[v.reason]}. The save it replaced was kept too, so this can be undone.`,
    "",
    () => {
      if (sv.sha !== v.sha) {
        throw new Error(
          "The save has changed since (the game saved, or a newer change in this list), so undoing this would throw away newer progress. Undo the newer changes first, or leave it as it is.",
        );
      }
      Object.assign(sv, before);
    },
  );
  return { saves: structuredClone(g), message: "Put the backup back." };
}

export async function retroKeepBackup(
  id: string,
  key: string,
  version: string,
  kept: boolean,
  name: string | null,
): Promise<{ saves: GameSaves; message: string }> {
  await wait(150);
  const { sv, v } = demoBackup(id, key, version);
  const clean = [...(name ?? "")].filter((c) => !/\p{Cc}/u.test(c)).slice(0, 60).join("").trim() || null;
  if (kept && !v.kept && sv.versions.filter((x) => x.kept).length >= KEPT_MAX) {
    throw new Error(`You're keeping ${KEPT_MAX} copies of this save already. Stop keeping one first.`);
  }
  v.kept = kept;
  v.name = kept ? (clean ?? v.name ?? null) : null;
  const message = !kept
    ? `Not kept any more: like the other backups, it goes once there are ${KEEP_BACKUPS} newer ones.`
    : clean
      ? `Kept "${clean}" for good: it won't be deleted to make room for newer backups.`
      : "Kept for good: it won't be deleted to make room for newer backups.";
  return { saves: structuredClone(demoSavesFor(id)), message };
}

export async function retroExportBackup(id: string, key: string, version: string, _name: string): Promise<null> {
  await wait(100);
  demoBackup(id, key, version);
  return null;
}

export async function retroOpenGbStudio(): Promise<void> {
  await wait(100);
  throw new Error("GB Studio isn't installed. Get it from its page first.");
}

// ---------------------------------------------------------------- diagnostics

/** The preview doesn't open GitHub: its report is sample data, and a real
 *  issue made from it would only add noise to the weekly summary. */
export async function sendDiagnostics(title: string): Promise<void> {
  await wait(150);
  if (!title.trim()) throw new Error("The report needs a title.");
}

// ---------------------------------------------------------------- family
// Preview only: the password is kept in memory, nothing is hashed or applied.

// ?family starts with family controls on (password "family-demo").
let family: { password: string; settings: FamilySettings; updatedAtUnix: number } | null =
  typeof location !== "undefined" && new URLSearchParams(location.search).has("family")
    ? {
        password: "family-demo",
        settings: {
          blockedSites: [], blockPrivateBrowsing: true, keepHistory: true, safeSearch: true, youtube: "moderate", blockLocation: true,
          blockNotifications: true, blockCameraMic: false, blockPopups: true, blockExtensions: false, blockInAllApps: true, retroWindowOnly: false, blockAutoClicker: false,
        },
        updatedAtUnix: Math.floor(Date.now() / 1000) - 86_400,
      }
    : null;
clickerBlockedBy(() => !!family?.settings.blockAutoClicker);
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
    throw new Error("That's not the family password.");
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
  if (pw.length < 6) throw new Error("Use at least 6 characters for the family password.");
  if (pw.trim() !== pw) throw new Error("The family password can't start or end with a space.");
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
    match: /safedata|save|luau|script|coins/i,
    tool: ["roblox_library_code", "Reading the Kakusei Luau library"],
    thinking: "I'll read SafeData.luau so the example uses its real functions: SafeData.new, waitFor and onLoaded.",
    answer: `Use **SafeData**, which Kakusei installed in your game. It loads each player's data once, locks it so two servers can't both change it (that's how items get duplicated), saves every minute, when they leave and when the server shuts down.

1. In your Rojo project, make **src/server/Coins.server.luau** and paste:

\`\`\`lua
--!strict
local Players = game:GetService("Players")
local SafeData = require(script.Parent.Kakusei.SafeData)

local PlayerData = SafeData.new("PlayerData", { coins = 0 })

-- Give coins only from server code, never because a client asked.
local function giveCoins(player: Player, amount: number)
\tlocal data = PlayerData:get(player)
\tif data then
\t\tdata.coins += amount -- SafeData saves it for you
\tend
end

PlayerData:onLoaded(function(player, data)
\tprint(player.Name, "has", data.coins, "coins")
end)
\`\`\`

2. Sync with Rojo (\`rojo serve\`), then press Play in Studio. To test saving in Studio, turn on **Game Settings → Security → Enable Studio Access to API Services**.

If their data can't load (Roblox having problems), SafeData kicks them with a "please rejoin" message instead of letting them play with empty data that would then overwrite their real save.`,
  },
  {
    match: /roblox|game|server/i,
    tool: ["roblox_game", "Checking your Roblox game"],
    thinking: "One server shows 41 server FPS and is still on version 209; the other two are on 212 and run at 59-60 FPS. Ping is fine everywhere except one server at 121 ms.",
    answer: `I checked **Sky Rush Obby**. Most of it is running well; one server is the problem:

- **Server 0e6d4b8a runs at 41 FPS** (the others run at 59-60), and it's still on **version 209** of your game, from before your last two updates. A server below about 40 FPS feels laggy to everyone in it, however good their PC is.
- **Fix:** Roblox page → **Game** → *Restart outdated servers*. Its 7 players rejoin on the newest version, which has your latest fixes.
- One server has **121 ms** average ping. That's the players' own connections, not your game, so there's nothing to fix there.

If new servers also drop below 40 FPS, something in your scripts is too heavy. Tell me what runs every frame (RunService loops, lots of parts moving) and I'll help find it.`,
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

// ---------------------------------------------------------------- roblox

type RobloxDemo = {
  status: RobloxStatus;
  overview: GameOverview;
  bans: BanView[];
  dataStores: string[];
  entries: EntryList;
  entry: EntryView;
};
const rbx = structuredClone(demoRoblox) as unknown as RobloxDemo;
const rbxLink = structuredClone(rbx.status.link);
const rbxRojo = structuredClone(rbx.status.rojo);
const clone = <T,>(v: T): T => structuredClone(v);

function rbxLinked() {
  if (!rbx.status.link) throw new Error("Link your Roblox game first.");
  return rbx.status.link;
}

function rbxChange(title: string, detail: string | null, onUndo?: () => void): ChangeRecord {
  const rec = { id: `c${nextId++}`, title, detail, appliedAtUnix: nowUnix(), undo: onUndo ? { type: "demo" } : null, undoneAtUnix: null, findingId: "", onUndo };
  changes.push(rec);
  return rec;
}

function who(u: { name: string; displayName: string }) {
  return u.displayName && u.displayName !== u.name ? `${u.displayName} (@${u.name})` : `@${u.name}`;
}

export async function robloxStatus(): Promise<RobloxStatus> {
  await wait(120);
  return clone(rbx.status);
}

export async function robloxLink(input: string): Promise<RobloxStatus> {
  await wait(700);
  const t = input.trim();
  const id = /^\d+$/.test(t) ? Number(t) : Number(/\/games\/(\d+)/i.exec(t)?.[1] ?? NaN);
  if (!id) throw new Error("Paste your game's link (like https://www.roblox.com/games/1234567/My-Game) or its place ID.");
  rbx.status.link = { ...clone(rbxLink!), placeId: id, rojoProject: null, permissions: rbx.status.hasKey ? clone(rbxLink!.permissions) : null };
  return clone(rbx.status);
}

export async function robloxUnlink(): Promise<RobloxStatus> {
  rbx.status.link = null;
  rbx.status.rojo = null;
  return clone(rbx.status);
}

export async function robloxChooseProject(path: string): Promise<RobloxStatus> {
  await wait(400);
  const link = rbxLinked();
  // The folder with default.project.json in it, or that file.
  const dir = path.trim().replace(/[\\/]+$/, "").replace(/[\\/]default\.project\.json$/i, "");
  if (!dir) throw new Error("Choose the folder that has default.project.json in it.");
  const sep = dir.includes("\\") || !dir.includes("/") ? "\\" : "/";
  // The sample project's layout, in the folder chosen. Only the sample's own folder has the library already.
  const rojo = clone(rbxRojo!);
  rojo.name = dir.split(/[\\/]/).pop()!;
  rojo.projectFile = [dir, "default.project.json"].join(sep);
  rojo.serverDir = [dir, "src", "server"].join(sep);
  rojo.clientDir = [dir, "src", "client"].join(sep);
  if (rojo.name !== rbxRojo!.name) rojo.installed = null;
  link.rojoProject = rojo.projectFile;
  rbx.status.rojo = rojo;
  return clone(rbx.status);
}

export async function robloxSetKey(key: string): Promise<RobloxStatus> {
  await wait(800);
  if (key.trim().length < 20) throw new Error("That doesn't look like a Roblox API key. Copy the whole key from Creator Dashboard → Open Cloud → API Keys.");
  rbx.status.hasKey = true;
  rbx.status.keyHint = `…${key.trim().slice(-4)}`;
  if (rbx.status.link) rbx.status.link.permissions = clone(rbxLink!.permissions);
  return clone(rbx.status);
}

export async function robloxRemoveKey(): Promise<RobloxStatus> {
  rbx.status.hasKey = false;
  rbx.status.keyHint = null;
  if (rbx.status.link) rbx.status.link.permissions = null;
  return clone(rbx.status);
}

export async function robloxOverview(): Promise<GameOverview> {
  await wait(500);
  rbxLinked();
  const o = clone(rbx.overview);
  if (!rbx.status.hasKey) {
    o.servers = null;
    o.serversError = "Add an API key with Memory Store access to see live servers.";
  }
  return o;
}

// Every player the demo knows by ID, so an action on a player shows that
// player's name everywhere: the sample save's player and the banned players.
const rbxUsers = new Map<number, RobloxUser>([[2201558901, { id: 2201558901, name: "sky_runner_7", displayName: "sky_runner_7" }]]);
for (const b of rbx.bans) rbxUsers.set(b.user.id, clone(b.user));

export async function robloxFindPlayer(query: string): Promise<PlayerView> {
  await wait(400);
  rbxLinked();
  const q = query.trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{1,40}$/.test(q)) throw new Error("Type a Roblox user name or user ID.");
  const banned = rbx.bans.find((b) => b.user.name.toLowerCase() === q.toLowerCase() || String(b.user.id) === q);
  if (banned) {
    rbxUsers.set(banned.user.id, clone(banned.user));
    return { user: clone(banned.user), ban: clone(banned.restriction), banError: null };
  }
  let user: RobloxUser;
  if (/^\d+$/.test(q)) {
    user = rbxUsers.get(Number(q)) ?? { id: Number(q), name: `user_${q}`, displayName: `user_${q}` };
  } else {
    // A stable made-up ID per name, so finding them again by ID works.
    let id = 1_000_000_000;
    for (const c of q.toLowerCase()) id = (id * 31 + c.charCodeAt(0)) % 4_000_000_000;
    user = { id: id + 100_000_000, name: q, displayName: q };
  }
  rbxUsers.set(user.id, user);
  return { user: clone(user), ban: null, banError: null };
}

export async function robloxBans(): Promise<BanView[]> {
  await wait(300);
  rbxLinked();
  return clone(rbx.bans);
}

function durationText(secs: number | null) {
  if (secs == null) return "for good";
  if (secs % 86400 === 0) return `for ${secs / 86400} day${secs === 86400 ? "" : "s"}`;
  if (secs % 3600 === 0) return `for ${secs / 3600} hour${secs === 3600 ? "" : "s"}`;
  return `for ${Math.ceil(secs / 60)} minutes`;
}

const BAN_CHANGED =
  "That player's ban changed after this (in Kakusei, in Studio or by another admin), so undoing it would replace the newer ban. Undo the newer change first, or change the ban in Players & bans.";

export async function robloxBan(req: BanRequest): Promise<RobloxActionResult> {
  await wait(600);
  const link = rbxLinked();
  if (!req.displayReason.trim()) throw new Error("Write a reason the player will see.");
  const user = (await robloxFindPlayer(String(req.userId))).user;
  const view: BanView = {
    user,
    updated: new Date().toISOString(),
    restriction: {
      active: true,
      startTime: new Date().toISOString(),
      durationSecs: req.durationSecs,
      displayReason: req.displayReason.trim(),
      privateReason: req.privateReason.trim(),
      excludeAltAccounts: req.excludeAltAccounts,
      inherited: false,
    },
  };
  rbx.bans = [view, ...rbx.bans.filter((b) => b.user.id !== user.id)];
  if (req.kickNow) rbxLeave(user.id);
  const change = rbxChange(`Banned ${who(user)} from ${link.name} ${durationText(req.durationSecs)}`, `Reason shown: ${req.displayReason.trim()}`, () => {
    const now = rbx.bans.find((b) => b.user.id === user.id);
    if (now && now !== view) throw new Error(BAN_CHANGED);
    rbx.bans = rbx.bans.filter((b) => b !== view);
  });
  return { change, note: null };
}

export async function robloxUnban(userId: number): Promise<RobloxActionResult> {
  await wait(500);
  const link = rbxLinked();
  const ban = rbx.bans.find((b) => b.user.id === userId);
  if (!ban) throw new Error("They aren't banned from this game.");
  rbx.bans = rbx.bans.filter((b) => b.user.id !== userId);
  const change = rbxChange(`Unbanned ${who(ban.user)} from ${link.name}`, `They were banned ${durationText(ban.restriction.durationSecs)}: ${ban.restriction.displayReason}`, () => {
    const now = rbx.bans.find((b) => b.user.id === userId);
    if (now === ban) return;
    if (now) throw new Error(BAN_CHANGED);
    rbx.bans = [ban, ...rbx.bans];
  });
  return { change, note: null };
}

export async function robloxKick(userId: number, reason: string): Promise<RobloxActionResult> {
  await wait(500);
  const link = rbxLinked();
  const user = (await robloxFindPlayer(String(userId))).user;
  rbxLeave(user.id);
  const change = rbxChange(`Kicked ${who(user)} from ${link.name}`, reason.trim() ? `Reason: ${reason.trim()}` : null);
  return { change, note: "Live servers running the Kakusei library kick them within a few seconds." };
}

export async function robloxAnnounce(text: string): Promise<RobloxActionResult> {
  await wait(500);
  const link = rbxLinked();
  const t = text.trim();
  if (!t) throw new Error("Write a message first.");
  if (t.length > 200) throw new Error("Keep announcements to 200 characters.");
  return { change: rbxChange(`Announced in ${link.name}`, t), note: null };
}

export async function robloxRestartServers(): Promise<RobloxActionResult> {
  await wait(700);
  const link = rbxLinked();
  return { change: rbxChange(`Restarted outdated servers of ${link.name}`, "Servers running an older version shut down so players rejoin on the newest one."), note: null };
}

export async function robloxDataStores(): Promise<string[]> {
  await wait(300);
  rbxLinked();
  return clone(rbx.dataStores);
}

export async function robloxEntries(store: string, prefix: string): Promise<EntryList> {
  await wait(300);
  const ids = store === "PlayerData" ? rbx.entries.ids : store === "Settings" ? ["Global"] : ["Season_12"];
  return { ids: ids.filter((i) => i.startsWith(prefix.trim())), more: false };
}

// Saved data as the preview's game holds it: each entry's value, when it was
// last written and its etag. Only the sample player is in a live server.
type RbxStored = { value: unknown; updated: string; etag: string };
const rbxStored = new Map<string, RbxStored>();
const SAMPLE = rbx.entry.entry;
let rbxEtags = 0;

function rbxRead(store: string, id: string): RbxStored {
  const key = `${store}/${id}`;
  let s = rbxStored.get(key);
  if (!s) {
    const value = clone(SAMPLE.value) as { lock?: { time: number }; meta?: { lastSave: number } };
    if (store === SAMPLE.dataStore && id === SAMPLE.id) {
      // Their server saved them 40 seconds before the preview first showed it.
      const at = nowUnix() - (rbx.entry.inGame?.sinceSecs ?? 40);
      if (value.lock) value.lock.time = at;
      if (value.meta) value.meta.lastSave = at;
      s = { value, updated: new Date(at * 1000).toISOString(), etag: SAMPLE.etag ?? "" };
    } else {
      delete value.lock;
      s = { value, updated: SAMPLE.updated ?? "", etag: SAMPLE.etag ?? "" };
    }
    rbxStored.set(key, s);
  }
  return s;
}

function rbxWrite(store: string, id: string, value: unknown) {
  rbxStored.set(`${store}/${id}`, { value: clone(value), updated: new Date().toISOString(), etag: `"0x${Date.now().toString(16).toUpperCase()}.${++rbxEtags}"` });
}

// As in_game in roblox/mod.rs: a SafeData lock written in the last 5 minutes.
function rbxInGame(value: unknown): InGame | null {
  const lock = (value as { lock?: { jobId?: unknown; time?: unknown } } | null)?.lock;
  if (typeof lock?.jobId !== "string" || typeof lock.time !== "number") return null;
  const age = Math.max(0, nowUnix() - Math.trunc(lock.time));
  return age < 300 ? { jobId: lock.jobId, sinceSecs: age } : null;
}

// A kicked player's server saves them as they leave and lets go of their data (SafeData.write with release).
function rbxLeave(userId: number) {
  if (!SAMPLE.users.includes(userId)) return;
  const s = rbxRead(SAMPLE.dataStore, SAMPLE.id);
  if (!rbxInGame(s.value)) return;
  const value = clone(s.value) as { lock?: unknown; meta?: { lastSave: number; saves: number } };
  delete value.lock;
  if (value.meta) value.meta = { ...value.meta, lastSave: nowUnix(), saves: value.meta.saves + 1 };
  rbxWrite(SAMPLE.dataStore, SAMPLE.id, value);
}

export async function robloxEntry(store: string, id: string): Promise<EntryView> {
  await wait(300);
  const s = rbxRead(store, id);
  const v = clone(rbx.entry);
  const player = /^Player_(\d+)$/.exec(id);
  Object.assign(v.entry, { dataStore: store, id, value: clone(s.value), updated: s.updated, etag: s.etag, users: player ? [Number(player[1])] : [] });
  v.inGame = rbxInGame(s.value);
  return v;
}

export async function robloxSaveEntry(store: string, id: string, valueJson: string, etag: string | null): Promise<SavedEntry> {
  await wait(500);
  const link = rbxLinked();
  let value: unknown;
  try {
    value = JSON.parse(valueJson);
  } catch (e) {
    throw new Error(`That isn't valid JSON: ${errorText(e)}`);
  }
  // Roblox refuses a save whose etag is out of date, as it does for the app.
  const before = rbxRead(store, id);
  if (etag && etag !== before.etag) throw new Error("It changed since you opened it (maybe the game saved it). Reload it and try again.");
  rbxWrite(store, id, value);
  const left = rbxRead(store, id).etag;
  const change = rbxChange(`Changed ${store} › ${id} in ${link.name}`, "Undo puts the previous value back.", () => {
    if (rbxRead(store, id).etag !== left) {
      throw new Error(
        `${store} › ${id} was saved again after this change (usually by the game, when the player played on), so undoing it would wipe what was saved since. Open it in Player data to change it by hand.`,
      );
    }
    rbxWrite(store, id, before.value);
  });
  return { view: await robloxEntry(store, id), change };
}

function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

export async function robloxInstallLibrary(): Promise<LibraryAction> {
  await wait(700);
  const rojo = rbx.status.rojo;
  if (!rojo) throw new Error("Choose your game's Rojo project first.");
  const n = rbx.status.library.files.length;
  const was = rojo.installed;
  if (was?.upToDate) return { status: clone(rbx.status), message: "The library is already installed and up to date.", change: null };
  rojo.installed = { version: rbx.status.library.version, upToDate: true, files: n, edited: [], missing: [] };
  const change = rbxChange(`${was ? "Updated" : "Installed"} the Kakusei library in ${rojo.name}`, `${n} files written in the Kakusei folders. Undo removes them again.`, () => {
    rojo.installed = null;
  });
  return {
    status: clone(rbx.status),
    message: `${was ? "Updated" : "Installed"} the Kakusei library: ${n} files written in the Kakusei folders. Sync with Rojo (rojo serve, or rojo build) and publish the game to put it live.`,
    change,
  };
}

export async function robloxUninstallLibrary(): Promise<LibraryAction> {
  await wait(600);
  const rojo = rbx.status.rojo;
  if (!rojo?.installed) return { status: clone(rbx.status), message: "The library isn't installed in that project.", change: null };
  const n = rojo.installed.files;
  rojo.installed = null;
  return {
    status: clone(rbx.status),
    message: `Removed ${n} files. Your Config was saved in Kakusei's backup folder. Remember to take out any require() of SafeData or RemoteGuard in your own scripts.`,
    change: rbxChange(`Removed the Kakusei library from ${rojo.name}`, `${n} files removed.`),
  };
}

const LUAU = import.meta.glob("../crates/kakusei-core/roblox-lib/{server,client}/*.luau", { query: "?raw", import: "default" });

export async function robloxLibrarySource(side: LibrarySide, name: string): Promise<string> {
  const load = LUAU[`../crates/kakusei-core/roblox-lib/${side}/${name}`];
  if (!load) throw new Error("That isn't a library file.");
  return (await load()) as string;
}

// ---------------------------------------------------------------- looks

/** `?look=neon` opens the preview in that theme (for screenshots). */
const demoLookParam = typeof location !== "undefined" ? new URLSearchParams(location.search).get("look") : null;
let demoLooks: LooksStatus = {
  look: demoLookParam && demoLookParam in THEMES ? withTheme({ ...DEFAULT_LOOK }, demoLookParam as keyof typeof THEMES) : { ...DEFAULT_LOOK },
  wallpaperPath: null,
  recent: [],
};
const demoPictures = new Map<string, string>();

function demoLooksCopy(): LooksStatus {
  return structuredClone(demoLooks);
}

/** The same checks the app makes (looks.rs), so the preview can't keep what the app wouldn't. */
function demoCleanLook(l: Look): Look {
  const d = DEFAULT_LOOK;
  const hex = (c: string, f: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : f);
  const out: Look = {
    ...l,
    theme: l.theme in THEMES ? l.theme : d.theme,
    accent: hex(l.accent, d.accent),
    accent2: hex(l.accent2, d.accent2),
    corners: ["round", "sharp", "bevel"].includes(l.corners) ? l.corners : d.corners,
    scene: SCENES.some((x) => x.id === l.scene) ? l.scene : d.scene,
    buttons: BUTTONS.some((x) => x.id === l.buttons) ? l.buttons : d.buttons,
    panels: l.panels === "glass" ? "glass" : "plain",
    font: FONTS.some((x) => x.id === l.font) ? l.font : d.font,
    reading: READING_FONTS.some((x) => x.id === l.reading) ? l.reading : d.reading,
    wallpaper: ["none", "live", "picture", "video"].includes(l.wallpaper) ? l.wallpaper : d.wallpaper,
    file: l.file && demoPictures.has(l.file) ? l.file : null,
    dim: Math.min(85, Math.max(0, Math.round(l.dim))),
    blur: Math.min(24, Math.max(0, Math.round(l.blur))),
    glass: Math.min(100, Math.max(40, Math.round(l.glass))),
  };
  if ((out.wallpaper === "picture" || out.wallpaper === "video") && !out.file) out.wallpaper = "none";
  return out;
}

function demoLooksSet(look: Look): LooksStatus {
  const l = demoCleanLook(look);
  demoLooks = {
    look: l,
    wallpaperPath: l.file && (l.wallpaper === "picture" || l.wallpaper === "video") ? demoPictures.get(l.file)! : null,
    recent: demoLooks.recent,
  };
  return demoLooksCopy();
}

function demoRemember(file: string) {
  demoLooks.recent = [file, ...demoLooks.recent.filter((r) => r.file !== file).map((r) => r.file)]
    .slice(0, 6)
    .map((f) => ({ file: f, path: demoPictures.get(f)!, kind: "picture" as const }));
}

/** A picture to stand in for one of the user's own: drawn here, Kakusei's own art. */
function demoPicture(n: number): string {
  const c = document.createElement("canvas");
  c.width = 960;
  c.height = 600;
  const g = c.getContext("2d")!;
  const hues = [[280, 330], [200, 170], [20, 45]][n % 3];
  const sky = g.createLinearGradient(0, 0, 0, 600);
  sky.addColorStop(0, `hsl(${hues[0]}, 45%, 12%)`);
  sky.addColorStop(1, `hsl(${hues[1]}, 70%, 45%)`);
  g.fillStyle = sky;
  g.fillRect(0, 0, 960, 600);
  g.fillStyle = `hsl(${hues[1]}, 90%, 80%)`;
  g.beginPath();
  g.arc(640, 250, 90, 0, Math.PI * 2);
  g.fill();
  for (let k = 0; k < 3; k++) {
    g.fillStyle = `hsl(${hues[0]}, 35%, ${8 + k * 6}%)`;
    g.beginPath();
    g.moveTo(0, 600);
    for (let x = 0; x <= 960; x += 60) g.lineTo(x, 360 + k * 70 - Math.abs(Math.sin(x * 0.007 + k * 2)) * (140 - k * 30));
    g.lineTo(960, 600);
    g.fill();
  }
  return c.toDataURL("image/jpeg", 0.85);
}

export async function looksStatus(): Promise<LooksStatus> {
  return demoLooksCopy();
}

export async function looksSave(look: Look): Promise<LooksStatus> {
  const old = demoLooks.look.file;
  if (old && look.file !== old) demoRemember(old);
  return demoLooksSet(look);
}

export async function looksReset(): Promise<LooksStatus> {
  if (demoLooks.look.file) demoRemember(demoLooks.look.file);
  return demoLooksSet({ ...DEFAULT_LOOK });
}

export async function looksPickWallpaper(): Promise<LooksStatus> {
  await wait(150);
  const file = `wallpaper-${(demoPictures.size + 1).toString(16).padStart(16, "0")}.jpg`;
  demoPictures.set(file, demoPicture(demoPictures.size));
  if (demoLooks.look.file) demoRemember(demoLooks.look.file);
  demoRemember(file);
  return demoLooksSet({ ...demoLooks.look, wallpaper: "picture", file });
}

export async function looksUseRecent(file: string): Promise<LooksStatus> {
  if (!demoPictures.has(file)) throw new Error("That wallpaper isn't there any more.");
  if (demoLooks.look.file) demoRemember(demoLooks.look.file);
  demoRemember(file);
  return demoLooksSet({ ...demoLooks.look, wallpaper: "picture", file });
}

/** The preview has nowhere to save a file. */
export async function looksExport(_name: string): Promise<string | null> {
  await wait(100);
  throw new Error("The preview can't save files. In the app this saves a .kakusei-look file you can send to a friend.");
}

/** As if someone had sent a look file: "Night drive", a Neon look with a cut-corner style. */
export async function looksImport(): Promise<{ status: LooksStatus; name: string }> {
  await wait(150);
  const look = { ...withTheme(demoLooks.look, "neon"), accent: "#ff2bd6", accent2: "#00e5ff", wallpaper: "live" as const, scene: "grid" as const, dim: 20 };
  if (demoLooks.look.file) demoRemember(demoLooks.look.file);
  return { status: demoLooksSet({ ...look, file: null }), name: "Night drive" };
}

// ---------------------------------------------------------------- music

/**
 * Songs for the preview: short tunes made right here (Kakusei's own), as WAV
 * files in memory. Their "paths" are the addresses the page plays them from.
 */
const DEMO_SONGS: { title: string; artist: string; album: string; folder: string; seed: number; bpm: number; root: number; minor: boolean }[] = [
  { title: "Neon Drive", artist: "Kakusei Sound", album: "Night City", folder: "C:\\Users\\You\\Music", seed: 1, bpm: 118, root: 57, minor: true },
  { title: "Sakura Rain", artist: "Kakusei Sound", album: "Seasons", folder: "C:\\Users\\You\\Music", seed: 2, bpm: 84, root: 62, minor: false },
  { title: "Awakening", artist: "Kakusei Sound", album: "Power Up", folder: "C:\\Users\\You\\Music", seed: 3, bpm: 140, root: 55, minor: true },
  { title: "Midnight Signal", artist: "Lo-Fi Club", album: "After Hours", folder: "C:\\Users\\You\\Music", seed: 4, bpm: 76, root: 60, minor: true },
  { title: "Code Rain", artist: "Lo-Fi Club", album: "After Hours", folder: "C:\\Users\\You\\Music", seed: 5, bpm: 96, root: 53, minor: true },
  { title: "Aurora", artist: "Lo-Fi Club", album: "Seasons", folder: "C:\\Users\\You\\Music", seed: 6, bpm: 70, root: 64, minor: false },
  { title: "Pixel Dawn", artist: "8-Bit Heroes", album: "Save Point", folder: "C:\\Users\\You\\Music", seed: 7, bpm: 132, root: 60, minor: false },
  { title: "Last Save Point", artist: "8-Bit Heroes", album: "Save Point", folder: "C:\\Users\\You\\Music", seed: 8, bpm: 108, root: 57, minor: false },
];
const DEMO_MORE: typeof DEMO_SONGS = [
  { title: "Boss Rush", artist: "8-Bit Heroes", album: "Arcade", folder: "D:\\Soundtracks", seed: 9, bpm: 150, root: 52, minor: true },
  { title: "High Score", artist: "8-Bit Heroes", album: "Arcade", folder: "D:\\Soundtracks", seed: 10, bpm: 124, root: 59, minor: false },
  { title: "Continue?", artist: "8-Bit Heroes", album: "Arcade", folder: "D:\\Soundtracks", seed: 11, bpm: 90, root: 62, minor: true },
];
const DEMO_SONG_SECS = 32;

/** A little chiptune: square-wave melody over a bass line, as a WAV file. */
function demoSong(seed: number, bpm: number, root: number, minor: boolean): Blob {
  const rate = 16000;
  const n = rate * DEMO_SONG_SECS;
  const data = new Uint8Array(44 + n);
  const v = new DataView(data.buffer);
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, "data");
  v.setUint32(40, n, true);
  let a = seed * 7919;
  const rnd = () => ((a = (a * 1103515245 + 12345) & 0x7fffffff), a / 0x7fffffff);
  const scale = minor ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12];
  const step = (60 / bpm / 2) * rate;
  const melody = Array.from({ length: 16 }, () => (rnd() < 0.15 ? -1 : scale[Math.floor(rnd() * scale.length)]));
  const chords = [0, minor ? 8 : 5, minor ? 3 : 7, minor ? 10 : 9].map((c) => c - 12);
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  for (let i = 0; i < n; i++) {
    const s = Math.floor(i / step);
    const inStep = (i % step) / step;
    const note = melody[s % 16];
    const bar = Math.floor(s / 8) % 4;
    const t = i / rate;
    let x = 0;
    if (note >= 0) {
      const env = Math.max(0, 1 - inStep * 1.4);
      x += (Math.sin(2 * Math.PI * hz(root + 12 + note) * t) > 0 ? 1 : -1) * 0.16 * env;
    }
    const b = hz(root + chords[bar] - 12);
    x += (2 * Math.abs(2 * ((t * b) % 1) - 1) - 1) * 0.22;
    if (s % 4 === 0 && inStep < 0.12) x += (rnd() * 2 - 1) * 0.25 * (1 - inStep / 0.12);
    const fade = Math.min(1, t / 0.5, (DEMO_SONG_SECS - t) / 1.5);
    data[44 + i] = Math.max(0, Math.min(255, Math.round(128 + x * fade * 127)));
  }
  return new Blob([data], { type: "audio/wav" });
}

function demoTrack(d: (typeof DEMO_SONGS)[number]): Track {
  const path = typeof URL.createObjectURL === "function" ? URL.createObjectURL(demoSong(d.seed, d.bpm, d.root, d.minor)) : "";
  return { id: `demo-${d.seed}`, path, title: d.title, artist: d.artist, album: d.album, secs: DEMO_SONG_SECS, folder: d.folder, size: 16000 * DEMO_SONG_SECS, modified: 0 };
}

let demoMusicState: MusicStatus | null = null;

function demoMusic(): MusicStatus {
  if (!demoMusicState) {
    const tracks = DEMO_SONGS.map(demoTrack);
    demoMusicState = {
      folders: [{ path: "C:\\Users\\You\\Music", name: "Music", tracks: tracks.length, missing: false }],
      tracks,
      playlists: [
        { id: "pl-gaming", name: "Gaming", tracks: ["demo-3", "demo-1", "demo-7", "demo-5"], created: Math.floor(Date.now() / 1000) - 86400 * 3 },
        { id: "pl-chill", name: "Chill", tracks: ["demo-4", "demo-6", "demo-2"], created: Math.floor(Date.now() / 1000) - 86400 },
      ],
      scanned: Math.floor(Date.now() / 1000) - 3600,
      capped: false,
    };
  }
  return demoMusicState;
}

const demoMusicCopy = (): MusicStatus => structuredClone(demoMusic());
function demoFolderCounts() {
  const m = demoMusic();
  m.folders = m.folders.map((f) => ({ ...f, tracks: m.tracks.filter((t) => t.folder === f.path).length }));
}

export async function musicStatus(): Promise<MusicStatus> {
  return demoMusicCopy();
}

/** As if the user picked D:\Soundtracks. */
export async function musicAddFolder(): Promise<MusicStatus> {
  await wait(300);
  const m = demoMusic();
  if (m.folders.some((f) => f.path === "D:\\Soundtracks")) throw new Error("That's already in your music: it's in Soundtracks.");
  m.folders.push({ path: "D:\\Soundtracks", name: "Soundtracks", tracks: 0, missing: false });
  m.tracks.push(...DEMO_MORE.map(demoTrack));
  demoFolderCounts();
  m.scanned = Math.floor(Date.now() / 1000);
  return demoMusicCopy();
}

export async function musicRemoveFolder(path: string): Promise<MusicStatus> {
  const m = demoMusic();
  if (!m.folders.some((f) => f.path === path)) throw new Error("That folder isn't in your music.");
  m.folders = m.folders.filter((f) => f.path !== path);
  m.tracks = m.tracks.filter((t) => t.folder !== path);
  return demoMusicCopy();
}

export async function musicRescan(): Promise<MusicStatus> {
  await wait(400);
  demoMusic().scanned = Math.floor(Date.now() / 1000);
  return demoMusicCopy();
}

const demoKnown = (ids: string[]) => ids.filter((id) => demoMusic().tracks.some((t) => t.id === id)).slice(0, 5000);
function demoPlaylistName(name: string): string {
  const n = [...name].filter((c) => c >= " ").join("").slice(0, 60).trim();
  if (!n) throw new Error("Give the playlist a name.");
  return n;
}

export async function musicPlaylistCreate(name: string, tracks: string[]): Promise<{ status: MusicStatus; id: string }> {
  const m = demoMusic();
  const id = `pl-${Math.random().toString(16).slice(2, 14)}`;
  m.playlists.push({ id, name: demoPlaylistName(name), tracks: demoKnown(tracks), created: Math.floor(Date.now() / 1000) });
  return { status: demoMusicCopy(), id };
}

function demoPlaylist(id: string) {
  const p = demoMusic().playlists.find((p) => p.id === id);
  if (!p) throw new Error("That playlist isn't there any more.");
  return p;
}

export async function musicPlaylistRename(id: string, name: string): Promise<MusicStatus> {
  demoPlaylist(id).name = demoPlaylistName(name);
  return demoMusicCopy();
}

export async function musicPlaylistSet(id: string, tracks: string[]): Promise<MusicStatus> {
  const p = demoPlaylist(id);
  p.tracks = tracks.filter((t) => p.tracks.includes(t) || demoMusic().tracks.some((x) => x.id === t)).slice(0, 5000);
  return demoMusicCopy();
}

export async function musicPlaylistDelete(id: string): Promise<MusicStatus> {
  demoPlaylist(id);
  const m = demoMusic();
  m.playlists = m.playlists.filter((p) => p.id !== id);
  return demoMusicCopy();
}

export async function musicExportPlaylist(_id: string, _name: string): Promise<string | null> {
  await wait(100);
  throw new Error("The preview can't save files. In the app this saves an .m3u8 playlist that other music players open too.");
}

/** As if the user opened a playlist from another player: 3 of its 5 songs are in their music. */
export async function musicImportPlaylist(): Promise<{ status: MusicStatus; name: string; missing: number }> {
  await wait(200);
  const { status } = await musicPlaylistCreate("Road trip", ["demo-1", "demo-8", "demo-2"]);
  return { status, name: "Road trip", missing: 2 };
}

// ---------------------------------------------------------------- spotify
// Made-up songs and artists; nothing here is real Spotify data. `?spotify=connected` starts signed in.

const demoSpotifyParam = typeof location !== "undefined" ? new URLSearchParams(location.search).get("spotify") : null;
const DEMO_REDIRECT = "http://127.0.0.1:43821/callback";
const demoSpotify: { clientId: string | null; connected: boolean; connectedAt: number } =
  demoSpotifyParam === "connected"
    ? { clientId: "0a1b2c3d4e5f60718293a4b5c6d7e8f9", connected: true, connectedAt: Math.floor(Date.now() / 1000) - 3 * 86400 }
    : { clientId: null, connected: false, connectedAt: 0 };

function sTrack(n: number, name: string, artists: string, album: string, secs: number): SpotifyTrack {
  const id = `demo${String(n).padStart(18, "0")}`;
  return { id, uri: `spotify:track:${id}`, name, artists, album, secs, image: null };
}
const SPOTIFY_SONGS: SpotifyTrack[] = [
  sTrack(1, "Starlight Circuit", "Neon Harbor", "Night Shift", 214),
  sTrack(2, "Glass Keys", "Mira Vale", "Paper Moons", 187),
  sTrack(3, "Overclock", "The Frame Rates", "Low Latency", 201),
  sTrack(4, "Quiet Compile", "Lo Tide", "Desk Lamp", 168),
  sTrack(5, "Final Phase", "Iron Lantern", "Boss Rush", 243),
  sTrack(6, "Tiles in the Rain", "Mira Vale", "Paper Moons", 176),
  sTrack(7, "Respawn", "The Frame Rates", "Low Latency", 195),
  sTrack(8, "Soft Reset", "Lo Tide", "Desk Lamp", 152),
  sTrack(9, "Red Health Bar", "Iron Lantern", "Boss Rush", 229),
  sTrack(10, "Afterglow Avenue", "Neon Harbor", "Night Shift", 238),
  sTrack(11, "Save Point Café", "Lo Tide", "Desk Lamp", 161),
  sTrack(12, "Hyperdrive Lullaby", "Sora Kite", "Blue Orbit", 205),
  sTrack(13, "Pixel Sakura", "Sora Kite", "Blue Orbit", 189),
  sTrack(14, "Critical Hit", "Iron Lantern", "Boss Rush", 210),
];
const song = (n: number) => SPOTIFY_SONGS[n - 1];
let demoSpotifyLists: { p: SpotifyPlaylist; songs: SpotifyTrack[] }[] = [
  { p: { id: "demoPlaylist0000000001", name: "Late-night coding", owner: "Demo listener", tracks: 0, image: null, mine: true }, songs: [1, 4, 10, 2, 8, 12].map(song) },
  { p: { id: "demoPlaylist0000000002", name: "Boss fight energy", owner: "Demo listener", tracks: 0, image: null, mine: true }, songs: [5, 3, 9, 7, 14].map(song) },
  { p: { id: "demoPlaylist0000000003", name: "Loading screen lo-fi", owner: "Kai", tracks: 0, image: null, mine: false }, songs: [11, 4, 6, 13].map(song) },
];
let demoSpotifyPlay: { context: SpotifyTrack[]; index: number; playing: boolean; at: number; offset: number } | null = null;
let demoSpotifySeq = 3;

function demoSpotifyStatus(): SpotifyStatus {
  return {
    clientId: demoSpotify.clientId,
    connected: demoSpotify.connected,
    user: demoSpotify.connected ? "Demo listener" : null,
    connectedAt: demoSpotify.connectedAt,
    redirectUri: DEMO_REDIRECT,
  };
}
function demoSpotifyOn() {
  if (!demoSpotify.connected) throw new Error("Spotify isn't connected. Connect it first.");
}
function demoSpotifyList(id: string) {
  const l = demoSpotifyLists.find((x) => x.p.id === id);
  if (!l) throw new Error("Spotify doesn't have that playlist (any more).");
  return l;
}

export async function spotifyStatus(): Promise<SpotifyStatus> {
  return demoSpotifyStatus();
}

export async function spotifySetClientId(id: string): Promise<SpotifyStatus> {
  await wait(150);
  const clean = id.trim().toLowerCase();
  if (!/^[0-9a-z]{32}$/.test(clean)) throw new Error("That isn't a Client ID: it's 32 letters and numbers, on your Spotify app's Settings page.");
  if (clean !== demoSpotify.clientId) {
    demoSpotify.clientId = clean;
    demoSpotify.connected = false;
  }
  return demoSpotifyStatus();
}

/** In the app this opens Spotify's sign-in page in the browser; the preview says yes for you. */
export async function spotifyConnect(): Promise<SpotifyStatus> {
  if (!demoSpotify.clientId) throw new Error("Paste your Spotify app's Client ID first.");
  await wait(1200);
  demoSpotify.connected = true;
  demoSpotify.connectedAt = Math.floor(Date.now() / 1000);
  return demoSpotifyStatus();
}

export async function spotifyDisconnect(): Promise<SpotifyStatus> {
  await wait(150);
  demoSpotify.connected = false;
  demoSpotify.connectedAt = 0;
  demoSpotifyPlay = null;
  return demoSpotifyStatus();
}

export async function spotifyPlaylists(): Promise<SpotifyPlaylist[]> {
  demoSpotifyOn();
  await wait(250);
  return demoSpotifyLists.map((l) => ({ ...l.p, tracks: l.songs.length }));
}

export async function spotifyPlaylistTracks(id: string): Promise<SpotifyTrack[]> {
  demoSpotifyOn();
  await wait(200);
  return [...demoSpotifyList(id).songs];
}

export async function spotifySearch(q: string): Promise<SpotifyTrack[]> {
  demoSpotifyOn();
  await wait(250);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return SPOTIFY_SONGS.filter((t) => words.every((w) => `${t.name} ${t.artists} ${t.album}`.toLowerCase().includes(w))).slice(0, 10);
}

export async function spotifyCreatePlaylist(name: string): Promise<SpotifyPlaylist> {
  demoSpotifyOn();
  await wait(200);
  const clean = name.trim().slice(0, 100);
  if (!clean) throw new Error("Give the playlist a name.");
  demoSpotifySeq += 1;
  const p: SpotifyPlaylist = { id: `demoPlaylist${String(demoSpotifySeq).padStart(10, "0")}`, name: clean, owner: "Demo listener", tracks: 0, image: null, mine: true };
  demoSpotifyLists = [{ p, songs: [] }, ...demoSpotifyLists];
  return { ...p };
}

export async function spotifyAddTracks(playlist: string, uris: string[]): Promise<void> {
  demoSpotifyOn();
  await wait(150);
  const l = demoSpotifyList(playlist);
  if (!l.p.mine) throw new Error("That playlist is someone else's, so Spotify won't let you add to it.");
  for (const u of uris) {
    const t = SPOTIFY_SONGS.find((x) => x.uri === u);
    if (t) l.songs.push(t);
  }
}

export async function spotifyRemoveTrack(playlist: string, uri: string): Promise<void> {
  demoSpotifyOn();
  await wait(150);
  const l = demoSpotifyList(playlist);
  if (!l.p.mine) throw new Error("That playlist is someone else's, so Spotify won't let you change it.");
  l.songs = l.songs.filter((t) => t.uri !== uri);
}

function demoSpotifyNowState(): SpotifyNow {
  const p = demoSpotifyPlay;
  if (!p) return { playing: false, track: null, device: null, progressSecs: 0 };
  let track = p.context[p.index];
  let progress = p.offset + (p.playing ? (Date.now() - p.at) / 1000 : 0);
  // Moves on to the next song as Spotify would.
  while (track && progress >= track.secs) {
    progress -= track.secs;
    p.index = (p.index + 1) % p.context.length;
    track = p.context[p.index];
    p.at = Date.now() - progress * 1000;
    p.offset = 0;
  }
  return { playing: p.playing, track: track ?? null, device: "This PC", progressSecs: Math.floor(progress) };
}

export async function spotifyNow(): Promise<SpotifyNow> {
  demoSpotifyOn();
  return demoSpotifyNowState();
}

export async function spotifyControl(c: SpotifyControl): Promise<SpotifyNow> {
  demoSpotifyOn();
  await wait(200);
  const now = demoSpotifyNowState();
  const p = demoSpotifyPlay;
  const start = (context: SpotifyTrack[], index: number) => {
    demoSpotifyPlay = { context, index, playing: true, at: Date.now(), offset: 0 };
  };
  switch (c.kind) {
    case "playlist": {
      const songs = demoSpotifyList(c.id).songs;
      if (!songs.length) throw new Error("That playlist is empty.");
      start([...songs], Math.max(0, c.from ? songs.findIndex((t) => t.uri === c.from) : 0));
      break;
    }
    case "track": {
      const t = SPOTIFY_SONGS.find((x) => x.uri === c.uri);
      if (!t) throw new Error("That isn't a Spotify song.");
      start([t], 0);
      break;
    }
    case "pause":
      if (p) Object.assign(p, { playing: false, offset: now.progressSecs, at: Date.now() });
      break;
    case "resume":
      if (!p) throw new Error("Spotify isn't playing on any device. Open Spotify, play anything for a second, then try again.");
      Object.assign(p, { playing: true, at: Date.now() });
      break;
    case "next":
    case "previous":
      if (p) {
        p.index = (p.index + (c.kind === "next" ? 1 : p.context.length - 1)) % p.context.length;
        Object.assign(p, { playing: true, at: Date.now(), offset: 0 });
      }
      break;
  }
  return demoSpotifyNowState();
}

export async function spotifyOpenPlaylist(_id: string): Promise<void> {
  await wait(100);
  throw new Error("The preview can't open Spotify. In the app this opens the playlist in your Spotify app.");
}

// ---------------------------------------------------------------- journal
// Made-up entries. `?journal=new` starts with no journal; `?journal=open` starts unlocked.

/** The preview's journal password (the lock screen says so in the preview only). */
export const DEMO_JOURNAL_PASSWORD = "kakusei-demo";
const DEMO_RECOVERY = "7K2M-QH4D-9XRT-B3WN-F6PE-J8CV-2YAG-5ZS1";
const JOURNAL_LOCKED = "Your journal is locked. Unlock it to carry on.";
const demoJournalParam = typeof location !== "undefined" ? new URLSearchParams(location.search).get("journal") : null;

const pad2 = (n: number) => String(n).padStart(2, "0");
/** The local calendar day of a time, YYYY-MM-DD. */
function localDay(unix: number): string {
  const d = new Date(unix * 1000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
/** Noon (local) a number of days ago. */
function noonDaysAgo(days: number, hour = 12): number {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  d.setDate(d.getDate() - days);
  return Math.floor(d.getTime() / 1000);
}

const DEMO_DAYS: { title: string; body: string; mood: number; tags: string[] }[] = [
  { title: "Second boss, finally", body: "Beat the second boss after an hour of tries. Hands still a bit shaky. Going to bed early for once.", mood: 5, tags: ["games"] },
  { title: "Rainy Sunday", body: "Rained all day. Cleaned my desk and found three cables I'd been looking for since summer.", mood: 3, tags: [] },
  { title: "", body: "Long day. Need to start the science project this weekend, not next week. Writing it here so future me can't pretend he didn't know.", mood: 2, tags: ["school"] },
  { title: "Bridge glitch", body: "Played with Kai and Mo tonight. The bridge glitch launched all three of us into the sky at once. Couldn't breathe from laughing.", mood: 5, tags: ["games", "friends"] },
  { title: "", body: "Tired. Didn't do much. That's fine.", mood: 2, tags: [] },
  { title: "New way home", body: "Tried the back road on my bike. Twelve minutes faster and there's a dog at the corner house that waves its whole body at you.", mood: 4, tags: [] },
  { title: "Pancakes", body: "Made pancakes. The first one was a disaster, the rest were great. That's how it always goes, apparently.", mood: 4, tags: [] },
  { title: "", body: "Bad sleep, grumpy morning, better afternoon. Music helped.", mood: 3, tags: [] },
  { title: "Test back", body: "Got the maths test back. Better than I thought. Still don't get question 6.", mood: 4, tags: ["school"] },
  { title: "", body: "Argued with my brother about nothing. Said sorry later. He did too.", mood: 2, tags: ["family"] },
  { title: "Speedrun practice", body: "Shaved four seconds off the first level. The jump at the waterfall is the whole trick.", mood: 4, tags: ["games"] },
  { title: "", body: "Quiet day. Read for two hours and forgot my phone existed.", mood: 4, tags: [] },
];
/** Older days, so the list doesn't repeat the recent ones. */
const DEMO_OLDER: { title: string; body: string; mood: number; tags: string[] }[] = [
  { title: "Snow!", body: "First snow. Half the class was at the window instead of listening.", mood: 5, tags: ["school"] },
  { title: "", body: "Headache all afternoon. Early night.", mood: 2, tags: [] },
  { title: "New level", body: "Built a level with moving platforms. Mo said it was too hard, which means it's perfect.", mood: 4, tags: ["games", "friends"] },
  { title: "", body: "Normal day. Homework, dinner, one episode, bed.", mood: 3, tags: [] },
  { title: "Grandma's", body: "Visited Grandma. She still beats everyone at cards and pretends she doesn't keep score.", mood: 5, tags: ["family"] },
  { title: "", body: "Forgot my PE kit again. Lost my lunch money. Not the best.", mood: 2, tags: ["school"] },
  { title: "Fixed the lag", body: "Figured out why my games stuttered: the monitor was set to 60 Hz the whole time.", mood: 4, tags: ["pc", "games"] },
  { title: "", body: "Walked the long way home with headphones on. Needed that.", mood: 4, tags: [] },
  { title: "Group project", body: "Our group finally agreed on a topic. Volcanoes. Of course.", mood: 3, tags: ["school"] },
  { title: "", body: "Didn't feel like talking to anyone today.", mood: 2, tags: [] },
  { title: "Movie night", body: "Watched an old film with Dad. He knew every line.", mood: 4, tags: ["family"] },
  { title: "", body: "Tried drawing again. Hands are terrible. Eyes are good though.", mood: 3, tags: ["ideas"] },
  { title: "Tournament", body: "Came third out of sixteen. Lost the semi on the last round.", mood: 4, tags: ["games"] },
  { title: "", body: "Woke up before the alarm for once. Felt like cheating.", mood: 4, tags: [] },
];

function demoJournalEntries(): JournalEntry[] {
  const out: JournalEntry[] = [];
  let n = 0;
  const id = () => `demo${String(++n).padStart(8, "0")}`;
  // Journal entries over the last 12 weeks: every day lately, now and then before that.
  let k = 0;
  for (let ago = 0; ago < 84; ago++) {
    const written = ago < 7 || (ago * 7 + 3) % 5 < 3;
    if (!written) continue;
    const t = k < DEMO_DAYS.length ? DEMO_DAYS[(k * 5) % DEMO_DAYS.length] : DEMO_OLDER[(k - DEMO_DAYS.length) % DEMO_OLDER.length];
    k++;
    // Today's was written a little while ago, whatever the time is now.
    // Today's: half an hour ago, but never before midnight (just after midnight it would land on yesterday).
    const at = ago === 0 ? Math.max(noonDaysAgo(0, 0), Math.floor(Date.now() / 1000) - 1800) : noonDaysAgo(ago, 21);
    out.push({ id: id(), kind: "journal", title: t.title, body: t.body, tags: t.tags, pinned: false, mood: ago === 0 ? 4 : t.mood, day: localDay(at), created: at, updated: at + 300, deleted: null });
  }
  // On this day, a year ago.
  const yearAgo = noonDaysAgo(365, 20);
  out.push({
    id: id(), kind: "journal", title: "First day with the new PC", body: "Set up the new PC today. Everything is so fast. Promised myself I'd keep it clean this time.",
    tags: ["pc"], pinned: false, mood: 5, day: localDay(yearAgo), created: yearAgo, updated: yearAgo, deleted: null,
  });
  const note = (title: string, body: string, tags: string[], pinned: boolean, ago: number) => {
    const at = noonDaysAgo(ago, 17);
    out.push({ id: id(), kind: "note", title, body, tags, pinned, mood: null, day: null, created: at, updated: at + 3600, deleted: null });
  };
  note("Game ideas", "A puzzle game where the level is a clock and you turn time instead of walking.\n\n- Enemies that only move when you look away\n- Co-op: one player sees the map, the other plays blind\n- A boss that copies your last ten moves", ["ideas", "games"], true, 3);
  note("PC upgrade list", "1. More RAM (16 → 32 GB)\n2. A bigger SSD for games\n3. A headset with a better mic", ["pc"], false, 12);
  note("Things to remember", "Library books back on Friday.\nBring the charger to Mo's.\nSign up for the club before the 20th.", [], true, 1);
  const dump = (body: string, ago: number) => {
    const at = noonDaysAgo(ago, 23);
    out.push({ id: id(), kind: "dump", title: "", body, tags: [], pinned: false, mood: null, day: null, created: at, updated: at, deleted: null });
  };
  dump("can't sleep. thinking about the test, the trip, whether I left the light on in the garage... I didn't. ok. head empty now.", 2);
  dump("random: why do cats push things off tables. need: new mouse pad. idea: a lo-fi playlist just for homework", 9);
  const binned = noonDaysAgo(4, 15);
  out.push({ id: id(), kind: "note", title: "Old shopping list", body: "Milk, batteries (AA), tape", tags: [], pinned: false, mood: null, day: null, created: binned - 86_400 * 10, updated: binned - 86_400 * 10, deleted: binned });
  return out;
}

const demoJournal = {
  setUp: demoJournalParam !== "new",
  unlocked: demoJournalParam === "open",
  password: DEMO_JOURNAL_PASSWORD,
  recovery: DEMO_RECOVERY,
  touched: Date.now() / 1000,
  failures: [] as number[],
  entries: demoJournalParam === "new" ? ([] as JournalEntry[]) : demoJournalEntries(),
  settings: { autoLockMinutes: 5, lockWhenHidden: true, hideFromCapture: true, dailyBackups: true } as JournalSettings,
  log: [] as JournalLogEvent[],
  imported: false,
  seq: 1000,
};
if (demoJournal.setUp) {
  demoJournal.log = [
    { at: noonDaysAgo(400, 19), kind: "made" },
    { at: noonDaysAgo(2, 22) + 1800, kind: "wrong-password" },
    { at: noonDaysAgo(2, 22) + 1860, kind: "unlocked" },
    { at: noonDaysAgo(1, 21), kind: "unlocked" },
    { at: noonDaysAgo(1, 21) + 600, kind: "backup-saved" },
  ];
  if (demoJournal.unlocked) demoJournal.log.push({ at: Math.floor(Date.now() / 1000) - 60, kind: "unlocked" });
}

const nowSecs = () => Math.floor(Date.now() / 1000);
const journalWaitAfter = (n: number) => (n <= 2 ? 0 : n === 3 ? 5 : n === 4 ? 15 : n === 5 ? 30 : n === 6 ? 60 : n <= 9 ? 120 : 300);
function journalWaitNow(): number {
  const last = demoJournal.failures[demoJournal.failures.length - 1];
  return last === undefined ? 0 : Math.max(0, last + journalWaitAfter(demoJournal.failures.length) - nowSecs());
}
const secsText = (s: number) => (s < 60 ? `${s} second${s === 1 ? "" : "s"}` : `${Math.ceil(s / 60)} minute${Math.ceil(s / 60) === 1 ? "" : "s"}`);
function journalCheckWait() {
  const w = journalWaitNow();
  if (w > 0) throw new Error(`Too many wrong passwords. Wait ${secsText(w)} before trying again.`);
}
function journalFailure(): never {
  demoJournal.failures.push(nowSecs());
  const w = journalWaitAfter(demoJournal.failures.length);
  throw new Error(w > 0 ? `That isn't the journal password. Wait ${secsText(w)} before trying again.` : "That isn't the journal password.");
}
function journalOpen() {
  const s = demoJournal.settings;
  if (demoJournal.unlocked && s.autoLockMinutes > 0 && nowSecs() - demoJournal.touched > s.autoLockMinutes * 60) demoJournal.unlocked = false;
  if (!demoJournal.unlocked) throw new Error(JOURNAL_LOCKED);
  demoJournal.touched = nowSecs();
}
function journalLog(kind: JournalLogEvent["kind"]) {
  demoJournal.log.push({ at: nowSecs(), kind });
}
function demoBackups() {
  if (!demoJournal.settings.dailyBackups) return [];
  return [0, 1, 2, 3, 5, 6, 8].map((ago) => {
    const day = localDay(noonDaysAgo(ago));
    return { name: `journal-${day}.kj`, day, size: 48_000 - ago * 900 };
  });
}
function journalViewNow(notice: string | null = null): JournalView {
  return {
    entries: demoJournal.entries.map((e) => ({ ...e, tags: [...e.tags] })),
    settings: { ...demoJournal.settings },
    // Newest first, like the app; events in the same second keep their order (latest first).
    log: [...demoJournal.log].reverse().sort((a, b) => b.at - a.at),
    backups: demoBackups(),
    notice,
  };
}
function journalStart(kind: JournalLogEvent["kind"]): JournalView {
  const fails = demoJournal.failures.length;
  for (const at of demoJournal.failures) demoJournal.log.push({ at, kind: "wrong-password" });
  demoJournal.failures = [];
  journalLog(kind);
  demoJournal.unlocked = true;
  demoJournal.touched = nowSecs();
  const cutoff = nowSecs() - 30 * 86_400;
  demoJournal.entries = demoJournal.entries.filter((e) => e.deleted === null || e.deleted > cutoff);
  return journalViewNow(
    fails ? `${fails} wrong password${fails === 1 ? " was tried" : "s were tried"} since your journal was last unlocked. See When it was opened in Protection.` : null,
  );
}
function journalCheckPassword(pw: string) {
  if ([...pw].length < 8) throw new Error("Make the journal password at least 8 characters. A few words you'll remember work well.");
  if ([...pw].every((c) => c === pw[0])) throw new Error("That password is just one character again and again. Pick something harder to guess.");
}
const recoveryNorm = (k: string) => k.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
function demoRecoveryKey(): string {
  const A = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const chars = Array.from({ length: 32 }, () => A[Math.floor(Math.random() * 32)]);
  return chars.join("").match(/.{4}/g)!.join("-");
}

export async function journalStatus(): Promise<JournalStatus> {
  const s = demoJournal.settings;
  if (demoJournal.unlocked && s.autoLockMinutes > 0 && nowSecs() - demoJournal.touched > s.autoLockMinutes * 60) demoJournal.unlocked = false;
  return { setUp: demoJournal.setUp, unlocked: demoJournal.unlocked, waitSecs: journalWaitNow(), failedAttempts: demoJournal.failures.length };
}

export async function journalSetUp(password: string): Promise<JournalSetUp> {
  await wait(500);
  if (demoJournal.setUp) throw new Error("There's already a journal on this PC. Unlock it, or start over from the lock screen.");
  journalCheckPassword(password);
  demoJournal.setUp = true;
  demoJournal.password = password;
  demoJournal.recovery = demoRecoveryKey();
  demoJournal.entries = [];
  demoJournal.log = [];
  demoJournal.failures = [];
  journalLog("made");
  demoJournal.unlocked = true;
  demoJournal.touched = nowSecs();
  return { recoveryKey: demoJournal.recovery, view: journalViewNow() };
}

export async function journalUnlock(password: string): Promise<JournalView> {
  await wait(450);
  journalCheckWait();
  if (!demoJournal.setUp) throw new Error("There's no journal there.");
  if (password !== demoJournal.password) journalFailure();
  return journalStart("unlocked");
}

export async function journalRecover(recoveryKey: string, newPassword: string): Promise<JournalView> {
  await wait(450);
  journalCheckWait();
  journalCheckPassword(newPassword);
  if (recoveryNorm(recoveryKey).length !== 32) throw new Error("That isn't a recovery key: it's 32 letters and numbers in groups of 4.");
  if (recoveryNorm(recoveryKey) !== recoveryNorm(demoJournal.recovery)) {
    demoJournal.failures.push(nowSecs());
    throw new Error("That recovery key doesn't open this journal.");
  }
  demoJournal.password = newPassword;
  return journalStart("recovered");
}

export async function journalLock(): Promise<void> {
  demoJournal.unlocked = false;
}

export async function journalTouch(): Promise<void> {
  journalOpen();
}

export async function journalView(): Promise<JournalView> {
  journalOpen();
  return journalViewNow();
}

export async function journalSave(input: JournalEntryInput): Promise<JournalEntry> {
  await wait(60);
  if ([...input.title].length > 200) throw new Error("Keep the title under 200 characters.");
  if ([...input.body].length > 200_000) throw new Error("That entry is too long: the most is 200000 characters. Split it into two.");
  journalOpen();
  const tags: string[] = [];
  for (const raw of input.tags) {
    const t = raw.trim().replace(/^#+/, "").slice(0, 40).trim();
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) tags.push(t);
    if (tags.length === 20) break;
  }
  const now = nowSecs();
  if (input.id) {
    const e = demoJournal.entries.find((x) => x.id === input.id);
    if (!e) throw new Error("That entry isn't in the journal any more.");
    Object.assign(e, { kind: input.kind, title: input.title, body: input.body, tags, pinned: input.pinned, mood: input.mood, day: input.day ?? e.day, updated: now });
    return { ...e, tags: [...e.tags] };
  }
  const e: JournalEntry = {
    id: `demo${++demoJournal.seq}`,
    kind: input.kind,
    title: input.title,
    body: input.body,
    tags,
    pinned: input.pinned,
    mood: input.mood,
    day: input.day ?? (input.kind === "journal" ? localDay(now) : null),
    created: now,
    updated: now,
    deleted: null,
  };
  demoJournal.entries.push(e);
  return { ...e, tags: [...e.tags] };
}

function journalEntry(id: string): JournalEntry {
  journalOpen();
  const e = demoJournal.entries.find((x) => x.id === id);
  if (!e) throw new Error("That entry isn't in the journal any more.");
  return e;
}

export async function journalDelete(id: string): Promise<JournalView> {
  journalEntry(id).deleted = nowSecs();
  return journalViewNow();
}

export async function journalRestore(id: string): Promise<JournalView> {
  journalEntry(id).deleted = null;
  return journalViewNow();
}

export async function journalPurge(id: string): Promise<JournalView> {
  const e = journalEntry(id);
  if (e.deleted === null) throw new Error("Move it to the Trash first.");
  demoJournal.entries = demoJournal.entries.filter((x) => x.id !== id);
  return journalViewNow();
}

export async function journalEmptyTrash(): Promise<JournalView> {
  journalOpen();
  demoJournal.entries = demoJournal.entries.filter((x) => x.deleted === null);
  return journalViewNow();
}

export async function journalSetSettings(settings: JournalSettings): Promise<JournalView> {
  journalOpen();
  demoJournal.settings = { ...settings, autoLockMinutes: Math.min(240, settings.autoLockMinutes) };
  return journalViewNow();
}

export async function journalChangePassword(old: string, next: string): Promise<JournalView> {
  await wait(450);
  journalCheckPassword(next);
  journalCheckWait();
  journalOpen();
  if (old !== demoJournal.password) {
    try {
      journalFailure();
    } catch (e) {
      throw new Error(errText(e).replace("journal password", "current journal password"));
    }
  }
  demoJournal.password = next;
  journalLog("password-changed");
  return journalViewNow();
}
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function journalNewRecoveryKey(): Promise<string> {
  await wait(300);
  journalOpen();
  demoJournal.recovery = demoRecoveryKey();
  journalLog("recovery-key-made");
  return demoJournal.recovery;
}

export async function journalExportBackup(): Promise<string | null> {
  await wait(300);
  journalOpen();
  journalLog("backup-saved");
  return "My journal.kakusei-journal";
}

export async function journalPickBackup(): Promise<string | null> {
  journalOpen();
  return "My journal (summer).kakusei-journal";
}

export async function journalImportBackup(secret: string, automatic: string | null): Promise<JournalImported> {
  await wait(450);
  journalCheckWait();
  journalOpen();
  if (secret !== demoJournal.password && recoveryNorm(secret) !== recoveryNorm(demoJournal.recovery)) {
    try {
      journalFailure();
    } catch (e) {
      throw new Error(errText(e).replace("the journal password", "this backup's password or recovery key"));
    }
  }
  let added = 0;
  if (!automatic && !demoJournal.imported) {
    demoJournal.imported = true;
    const at = noonDaysAgo(150, 18);
    demoJournal.entries.push({
      id: `demo${++demoJournal.seq}`, kind: "note", title: "Summer trip packing list", body: "Sunscreen, the good headphones, charger, two books, the card game.",
      tags: ["trip"], pinned: false, mood: null, day: null, created: at, updated: at, deleted: null,
    });
    added = 1;
  }
  journalLog("backup-opened");
  return { view: journalViewNow(), added, updated: 0 };
}

export async function journalExportEntry(id: string): Promise<string | null> {
  const e = journalEntry(id);
  const title = e.title.trim() || e.body.split("\n")[0].slice(0, 60).trim() || "Journal entry";
  return `${title.replace(/[^\p{L}\p{N} -]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Journal entry"}.md`;
}

export async function journalErase(): Promise<void> {
  await wait(200);
  Object.assign(demoJournal, { setUp: false, unlocked: false, entries: [], log: [], failures: [], imported: false });
}

// The calendar (v0.17): sample events around today, in its own file. It sees
// the journal only as the real one does: entries while it's unlocked.
const calendarDemo = makeCalendarDemo({
  setUp: () => demoJournal.setUp,
  unlocked: () => {
    const st = demoJournal.settings;
    if (demoJournal.unlocked && st.autoLockMinutes > 0 && nowSecs() - demoJournal.touched > st.autoLockMinutes * 60) demoJournal.unlocked = false;
    return demoJournal.unlocked;
  },
  entries: () => {
    journalOpen();
    return demoJournal.entries;
  },
  hideFromCapture: () => demoJournal.settings.hideFromCapture,
});
export const {
  calendarRange,
  calendarEvent,
  calendarSave,
  calendarDelete,
  calendarRestore,
  calendarPurge,
  calendarSkip,
  calendarTrash,
  calendarSetSettings,
  calendarMemories,
  calendarImport,
  calendarExport,
} = calendarDemo;

// The Dojo (v0.15): sample progress and texts, in its own file.
export { dojoStatus, dojoRecord, dojoReset, dojoTexts, dojoSaveText, dojoDeleteText } from "./dojo/demo";
// Chess (v0.34): a sample record and a game under way, in its own file.
export { chessLoad, chessSaveGame, chessClearGame, chessFinish, chessClearRecord } from "./chess/demo";
export {
  clickerLoad,
  clickerStatus,
  clickerSaveSettings,
  clickerClick,
  clickerRecord,
  clickerPlay,
  clickerStop,
  clickerPickSpot,
  clickerMacro,
  clickerSaveMacro,
  clickerRename,
  clickerDelete,
  clickerExport,
  clickerImport,
  clickerListen,
  clickerSpin,
  clickerPeek,
  clickerBoxPick,
  clickerBoxView,
  clickerBoxSet,
  clickerPickedListen,
  clickerColourSpot,
  clickerFollow,
} from "./clicker/demo";
export { lifeLoad, lifeSave, lifeAbandon, lifeGraveyard, lifeBury, lifeClearGraveyard, lifeLegacyLoad, lifeLegacySave, lifeLegacyClear, lifeShelf, lifeSetAside, lifeTakeUp, lifeShelfRemove, lifeExport, lifeImport } from "./life/demo";

// Books and co-writing (v0.16): sample books and a pretend co-writer, in their own files.
export {
  booksLibrary,
  booksCreate,
  booksOpen,
  booksUpdate,
  booksDelete,
  booksRestore,
  booksPurge,
  booksChapter,
  booksAddChapter,
  booksSaveChapter,
  booksUpdateChapter,
  booksMoveChapter,
  booksDeleteChapter,
  booksRestoreChapter,
  booksSaveNote,
  booksDeleteNote,
  booksVersions,
  booksSaveVersion,
  booksVersion,
  booksRestoreVersion,
  booksExport,
  booksImport,
  booksCreateFrom,
  onShareDemo,
  shareHost,
  shareJoin,
  shareNearby,
  shareRemove,
  shareSend,
  shareSetRole,
  shareStatus,
  shareStop,
} from "./books/demo";

// ---------------------------------------------------------------- your data

export async function yourData(): Promise<YourData> {
  const groups: DataGroup[] = [
    { id: "games", label: "Games", about: "Retro game list, save backups, patches, creatures, cheats, the game window's settings, Roblox game link and its player-data backups.", bytes: 48_300_000, files: 212 },
    { id: "books", label: "Books", about: "Your books, chapters, notes, versions and the Books trash.", bytes: 2_840_000, files: 64 },
    { id: "journal", label: "Journal", about: "Your entries, moods and private calendar events, encrypted with your Journal password.", bytes: 1_210_000, files: 6 },
    { id: "looks", label: "Looks and music", about: "Themes, wallpapers and look files, your music library list (not the songs themselves) and the Spotify link.", bytes: 930_000, files: 14 },
    { id: "changes", label: "Changes and Clean up", about: "The list of changes Kakusei made to Windows with what's needed to undo them, and files from Clean up waiting in the holding folder.", bytes: 412_000 + held.reduce((n, h) => n + h.bytes, 0), files: 3 + held.reduce((n, h) => n + h.files, 0) },
    { id: "calendar", label: "Calendar", about: "Your events, repeats, reminders and their backups.", bytes: 96_000, files: 9 },
    { id: "dojo", label: "Dojo", about: "Typing and mind-training scores and your own practice texts.", bytes: 41_000, files: 3 },
    { id: "chess", label: "Chess", about: "Your chess game in progress and the record of games you finished.", bytes: 6_200, files: 2 },
    { id: "clicker", label: "Auto clicker", about: "The auto clicker's settings and your recordings of mouse and keys (encrypted so only your Windows account can read them).", bytes: 9_800, files: 3 },
    { id: "life", label: "Life game", about: "The life you're playing in Kakusei Life, its graveyard of lives that ended, and your soul's legacy (worlds opened, points and perks).", bytes: 98_000, files: 3 },
    { id: "settings", label: "Settings", about: "Your settings, the Terms you agreed to, network check history and what Kakusei last showed you.", bytes: 22_000, files: 4 },
    { id: "keys", label: "Saved keys", about: "API keys, the device key and the Spotify sign-in, encrypted so only your Windows account can read them.", bytes: 3_100, files: 3 },
    { id: "devices", label: "My devices", about: "This PC's My devices settings. The device key is with the saved keys.", bytes: 1_400, files: 1 },
  ].sort((a, b) => b.bytes - a.bytes);
  const undoable = (await listChanges()).filter((c) => c.undo && !c.undoneAtUnix && !c.expired).length;
  return {
    folder: "C:\\Users\\alex\\AppData\\Local\\Kakusei",
    totalBytes: groups.reduce((n, g) => n + g.bytes, 0),
    totalFiles: groups.reduce((n, g) => n + g.files, 0),
    groups,
    familyOn: family !== null,
    undoableChanges: undoable,
    heldFiles: held.reduce((n, h) => n + h.files, 0),
    heldBytes: held.reduce((n, h) => n + h.bytes, 0),
    deviceTracked: enrolled,
    journal: demoJournal.setUp,
    legacyFolder: false,
  };
}

export async function yourDataDelete(confirm: string): Promise<DataDeleted> {
  await wait(500);
  if (confirm.trim() !== "DELETE") throw new Error("Type DELETE to confirm.");
  if (family !== null) throw new Error("Family controls are on. Turn them off in Family first (it needs the family password), then delete your data.");
  const d = await yourData();
  return { bytes: d.totalBytes, files: d.totalFiles, left: [] };
}
