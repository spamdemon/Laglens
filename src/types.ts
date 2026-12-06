// Mirrors the serde types in crates/kakusei-core. Keep in sync when the Rust side changes.

export type Severity = "critical" | "warning" | "info" | "good";
export type Category =
  | "display"
  | "cpu"
  | "memory"
  | "graphics"
  | "power"
  | "storage"
  | "gaming"
  | "startup"
  | "windows";

export type ShortcutId =
  | "gameModeSettings"
  | "captureSettings"
  | "displaySettings"
  | "graphicsSettings"
  | "powerSettings"
  | "startupApps"
  | "windowsUpdate"
  | "storageSettings"
  | "coreIsolation"
  | "nvidiaDrivers"
  | "amdDrivers"
  | "intelDrivers";

export type FixRequest =
  | { type: "enableGameMode" }
  | { type: "disableBackgroundRecording" }
  | { type: "switchToBalancedPlan" }
  | { type: "setBestPerformanceMode" }
  | { type: "setRefreshRate"; device: string; hz: number }
  | { type: "disableStartupApps"; ids: string[] };

export type Action =
  | { kind: "fix"; request: FixRequest; label: string; explain: string }
  | { kind: "chooseStartupApps"; label: string }
  | { kind: "openCleanup"; label: string };

export interface Finding {
  id: string;
  severity: Severity;
  category: Category;
  title: string;
  detail: string;
  fix: string | null;
  shortcut: { id: ShortcutId; label: string } | null;
  action: Action | null;
}

export interface ProcessGroup {
  name: string;
  instances: number;
  cpuPercent: number;
  memoryBytes: number;
}

export interface DiskInfo {
  name: string;
  mountPoint: string;
  kind: "ssd" | "hdd" | "unknown";
  totalBytes: number;
  availableBytes: number;
  isSystem: boolean;
}

export interface GpuInfo {
  name: string;
  vendor: string;
  driverVersion: string | null;
  driverDate: string | null;
  vramBytes: number | null;
}

export interface DisplayInfo {
  device: string;
  adapter: string;
  width: number;
  height: number;
  currentHz: number;
  maxHzAtResolution: number;
  isPrimary: boolean;
}

export type StartupAdvice = "disable" | "optional" | "keep";

export interface StartupItem {
  id: string;
  name: string;
  command: string;
  source: string;
  enabled: boolean;
  canToggle: boolean;
  advice: StartupAdvice;
  adviceReason: string;
}

export interface SystemSnapshot {
  collectedAtUnix: number;
  os: { name: string; version: string; kernel: string; isWindows: boolean };
  uptimeSecs: number;
  cpu: {
    brand: string;
    physicalCores: number | null;
    logicalCores: number;
    usagePercent: number;
    frequencyMhz: number;
  };
  memory: {
    totalBytes: number;
    usedBytes: number;
    availableBytes: number;
    swapTotalBytes: number;
    swapUsedBytes: number;
  };
  disks: DiskInfo[];
  processes: ProcessGroup[];
  gpus: GpuInfo[];
  displays: DisplayInfo[];
  power: {
    planName: string | null;
    planKind: string;
    powerMode: string | null;
    hasBattery: boolean;
    onBattery: boolean | null;
    batteryPercent: number | null;
  } | null;
  gaming: {
    gameModeEnabled: boolean | null;
    backgroundRecordingEnabled: boolean | null;
    hagsEnabled: boolean | null;
  } | null;
  startupItems: StartupItem[] | null;
  pendingReboot: boolean | null;
  memoryIntegrity: boolean | null;
  collectionErrors: string[];
}

export interface ScanReport {
  appVersion: string;
  score: number;
  verdict: string;
  counts: Record<Severity, number>;
  findings: Finding[];
  snapshot: SystemSnapshot;
  scanDurationMs: number;
}

// ---------------------------------------------------------------- v0.2

export interface ChangeRecord {
  id: string;
  title: string;
  detail: string | null;
  appliedAtUnix: number;
  /** How to undo it; null for cleanups. Informational only: undo is by id. */
  undo: { type: string } | null;
  undoneAtUnix: number | null;
}

export type CleanupMethod = "delete" | "recycleBin" | "emptyRecycleBin" | "windowsTool";

export interface CleanupItem {
  id: string;
  name: string;
  bytes: number;
  ageDays: number;
}

export interface CleanupCategory {
  id: string;
  title: string;
  description: string;
  bytes: number;
  files: number;
  method: CleanupMethod;
  defaultSelected: boolean;
  blocked: string | null;
  locations: string[];
  items: CleanupItem[];
  shortcut: { id: ShortcutId; label: string } | null;
}

export interface CleanupScan {
  categories: CleanupCategory[];
  totalBytes: number;
}

export interface CleanupRequest {
  categories: string[];
  downloadIds: string[];
}

export interface CategoryResult {
  id: string;
  title: string;
  freedBytes: number;
  deletedFiles: number;
  skippedFiles: number;
  error: string | null;
}

export interface CleanupResult {
  freedBytes: number;
  deletedFiles: number;
  skippedFiles: number;
  categories: CategoryResult[];
}

export interface DiskNode {
  name: string;
  path: string;
  bytes: number;
  files: number;
  ownFilesBytes: number;
  children: DiskNode[];
  otherBytes: number;
}

export interface DiskReport {
  root: DiskNode;
  largestFiles: { name: string; path: string; bytes: number }[];
  scannedFiles: number;
  skippedFolders: number;
  durationMs: number;
  cancelled: boolean;
}

export interface DiskProgress {
  files: number;
  bytes: number;
  current: string;
}

export interface AnalysisRoot {
  label: string;
  path: string;
}
