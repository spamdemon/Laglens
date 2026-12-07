import { Channel, invoke } from "@tauri-apps/api/core";
import type {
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
  DiskProgress,
  DiskReport,
  FixRequest,
  ScanReport,
  ShortcutId,
} from "./types";

/** True inside the desktop app; false in a plain browser (`npm run dev`). */
export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Tauri rejects with the Rust error string; turn it into a readable message. */
async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw new Error(typeof e === "string" ? e : String(e));
  }
}

// In a browser, everything below uses ./demo.ts sample data instead (loaded
// lazily, so the desktop app never ships it in its main bundle).
const demo = () => import("./demo");

export const runScan = (): Promise<ScanReport> => (isDesktop ? call("run_scan") : demo().then((d) => d.scan()));

/** The portable Kakusei.exe can't install updates itself; it links to the download instead. */
export const isPortable = (): Promise<boolean> => (isDesktop ? call<boolean>("is_portable") : Promise.resolve(false));

export async function openShortcut(id: ShortcutId): Promise<void> {
  if (!isDesktop) throw new Error("Settings shortcuts only work in the desktop app.");
  await call("open_shortcut", { id });
}

export const applyFix = (request: FixRequest): Promise<ChangeRecord[]> =>
  isDesktop ? call("apply_fix", { request }) : demo().then((d) => d.applyFix(request));

export const listChanges = (): Promise<ChangeRecord[]> => (isDesktop ? call("list_changes") : demo().then((d) => d.listChanges()));

export const undoChange = (id: string): Promise<ChangeRecord> =>
  isDesktop ? call("undo_change", { id }) : demo().then((d) => d.undoChange(id));

export const cleanupScan = (): Promise<CleanupScan> => (isDesktop ? call("cleanup_scan") : demo().then((d) => d.cleanupScan()));

export const runCleanup = (request: CleanupRequest): Promise<CleanupResult> =>
  isDesktop ? call("run_cleanup", { request }) : demo().then((d) => d.runCleanup(request));

export const analysisRoots = (): Promise<AnalysisRoot[]> =>
  isDesktop ? call("analysis_roots") : demo().then((d) => d.analysisRoots());

export async function analyzeDisk(path: string, onProgress: (p: DiskProgress) => void): Promise<DiskReport> {
  if (!isDesktop) return demo().then((d) => d.analyzeDisk(path, onProgress));
  const channel = new Channel<DiskProgress>();
  channel.onmessage = onProgress;
  return call("analyze_disk", { path, onProgress: channel });
}

export const cancelAnalyze = (): Promise<void> => (isDesktop ? call("cancel_analyze") : demo().then((d) => d.cancelAnalyze()));

export async function revealPath(path: string): Promise<void> {
  if (!isDesktop) throw new Error("Showing files in Explorer only works in the desktop app.");
  await call("reveal_path", { path });
}

// ---------------------------------------------------------------- iPhone

export const phoneStatus = (): Promise<PhoneStatus> => (isDesktop ? call("phone_status") : demo().then((d) => d.phoneStatus()));

export const phonePair = (udid: string): Promise<void> =>
  isDesktop ? call("phone_pair", { udid }) : demo().then((d) => d.phonePair(udid));

export const phoneForget = (udid: string): Promise<void> =>
  isDesktop ? call("phone_forget", { udid }) : demo().then((d) => d.phoneForget(udid));

export async function phoneScan(
  udid: string,
  includeMedia: boolean,
  onProgress: (p: PhoneProgress) => void,
): Promise<PhoneReport> {
  if (!isDesktop) return demo().then((d) => d.phoneScan(udid, includeMedia, onProgress));
  const channel = new Channel<PhoneProgress>();
  channel.onmessage = onProgress;
  return call("phone_scan", { udid, includeMedia, onProgress: channel });
}

export const phoneCancelScan = (): Promise<void> =>
  isDesktop ? call("phone_cancel_scan") : demo().then((d) => d.phoneCancelScan());

export const phoneSetWifi = (udid: string, on: boolean): Promise<void> =>
  isDesktop ? call("phone_set_wifi", { udid, on }) : demo().then((d) => d.phoneSetWifi(udid, on));

export const phoneCheckins = (): Promise<CheckIns> => (isDesktop ? call("phone_checkins") : demo().then((d) => d.phoneCheckins()));

// ---------------------------------------------------------------- network

export const networkCheck = (): Promise<NetworkReport> => (isDesktop ? call("network_check") : demo().then((d) => d.networkCheck()));

// ---------------------------------------------------------------- reports

/** Saves a compact .kakusei report file; resolves to its path. */
export const saveReport = (kind: ReportKind, label: string, report: unknown): Promise<string> =>
  isDesktop ? call("save_report", { kind, label, report }) : demo().then((d) => d.saveReport(kind, label));

// ---------------------------------------------------------------- family

export const familyStatus = (): Promise<FamilyStatus> => (isDesktop ? call("family_status") : demo().then((d) => d.familyStatus()));

export const familyUnlock = (password: string): Promise<void> =>
  isDesktop ? call("family_unlock", { password }) : demo().then((d) => d.familyUnlock(password));

export const familyTurnOn = (password: string, settings: FamilySettings): Promise<FamilyStatus> =>
  isDesktop ? call("family_turn_on", { password, settings }) : demo().then((d) => d.familyTurnOn(password, settings));

export const familyUpdate = (password: string, settings: FamilySettings): Promise<FamilyStatus> =>
  isDesktop ? call("family_update", { password, settings }) : demo().then((d) => d.familyUpdate(password, settings));

export const familyChangePassword = (old: string, next: string): Promise<FamilyStatus> =>
  isDesktop ? call("family_change_password", { old, new: next }) : demo().then((d) => d.familyChangePassword(old, next));

export const familyResetPassword = (next: string): Promise<FamilyStatus> =>
  isDesktop ? call("family_reset_password", { new: next }) : demo().then((d) => d.familyResetPassword(next));

export const familyTurnOff = (password: string): Promise<FamilyStatus> =>
  isDesktop ? call("family_turn_off", { password }) : demo().then((d) => d.familyTurnOff(password));

export const familyHistory = (password: string, days: number): Promise<HistoryResult> =>
  isDesktop ? call("family_history", { password, days }) : demo().then((d) => d.familyHistory(password, days));
