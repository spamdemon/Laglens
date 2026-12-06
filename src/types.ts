// Mirrors the serde types in crates/laglens-core. Keep in sync when the Rust side changes.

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

export interface Finding {
  id: string;
  severity: Severity;
  category: Category;
  title: string;
  detail: string;
  fix: string | null;
  shortcut: { id: ShortcutId; label: string } | null;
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

export interface StartupItem {
  name: string;
  command: string;
  source: string;
  enabled: boolean;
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
