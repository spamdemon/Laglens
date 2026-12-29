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
  | "windows"
  | "battery"
  | "apps"
  | "security"
  | "network"
  | "roblox";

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
  | "intelDrivers"
  | "networkSettings"
  | "locationSettings"
  | "appleDevices"
  | "photosApp"
  | "otherUsers"
  | "familySafety"
  | "kakuseiDownload"
  | "anthropicConsole"
  | "spotifyDashboard"
  | "windowsSecurity"
  | "firewall"
  | "installedApps"
  | "remoteDesktop"
  | "vpnSettings"
  | "bluetoothSettings"
  | "psRemotePlay"
  | "dualSensePairing"
  | "epicFortniteGuide"
  | "proSettingsFortnite"
  | "robloxFramerate"
  | "retroArchDownload"
  | "mgbaDownload"
  | "melonDsDownload"
  | "duckStationDownload"
  | "pcsx2Download"
  | "ppssppDownload"
  | "dolphinDownload"
  | "gbStudio"
  | "homebrewHub"
  | "itchGbStudio"
  | "legalNotices"
  | "thirdPartyNotices"
  | "termsOfUse"
  | "privacyNotice";

export type FixRequest =
  | { type: "enableGameMode" }
  | { type: "disableBackgroundRecording" }
  | { type: "switchToBalancedPlan" }
  | { type: "setBestPerformanceMode" }
  | { type: "setRefreshRate"; device: string; hz: number }
  | { type: "disableStartupApps"; ids: string[] }
  | { type: "robloxHighPerformanceGpu" }
  | { type: "closeApps"; ids: string[] }
  | { type: "disableMouseAcceleration" }
  | { type: "turnOffAnimations" }
  | { type: "turnOffTransparency" }
  | { type: "turnOnStorageSense" }
  | { type: "turnOffKeyShortcuts" }
  | { type: "turnOnEndTask" };

export type Action =
  | { kind: "fix"; request: FixRequest; label: string; explain: string }
  | { kind: "chooseStartupApps"; label: string }
  | { kind: "openCleanup"; label: string }
  /** Open the background-app picker, with `app` ticked. */
  | { kind: "closeApps"; label: string; app: string | null };

export interface Finding {
  id: string;
  severity: Severity;
  category: Category;
  title: string;
  detail: string;
  fix: string | null;
  shortcut: { id: ShortcutId; label: string } | null;
  action: Action | null;
  /** A limit of the hardware itself: shown on its own, never costs points. */
  hardware?: boolean;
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
    /** RAM fitted in the PC (more than totalBytes when some is reserved). */
    installedBytes?: number | null;
    /** Used by open apps; the rest of usedBytes is Windows itself. */
    appsBytes?: number | null;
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
  /** Roblox on this PC (Windows only). */
  roblox?: RobloxPc | null;
  tweaks?: Tweaks | null;
}

export interface Tweaks {
  mouseAcceleration: boolean | null;
  animations: boolean | null;
  transparency: boolean | null;
  storageSense: boolean | null;
  keyShortcuts?: boolean | null;
  keyFeaturesInUse?: boolean | null;
  /** null: this Windows doesn't have it. */
  endTask?: boolean | null;
}

export interface RobloxPc {
  installed: boolean;
  launcher: string | null;
  playerExe: string | null;
  fpsCap: number | null;
  /** 0 = Automatic, 1 to 10 = set by hand. */
  graphicsQuality: number | null;
  /** 0 = Windows decides, 1 = power saving, 2 = high performance. */
  gpuPreference: number | null;
  logBytes: number;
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
  /** How to undo it; null when it can't be. Informational only: undo is by id. */
  undo: { type: string } | null;
  undoneAtUnix: number | null;
  /** Undo works until then (cleanups: when the kept copies are deleted). */
  undoUntilUnix?: number | null;
  /** Undo isn't possible any more (the kept copies are gone). */
  expired?: boolean;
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
  undoable: boolean;
  /** Programs (.exe names) that must be closed to clean it. */
  requiresClosed: string[];
}

export interface HeldSummary {
  bytes: number;
  files: number;
  batches: number;
  nextPurgeUnix: number | null;
}

export interface CleanupScan {
  categories: CleanupCategory[];
  totalBytes: number;
  /** Files earlier cleanups keep so they can be undone. */
  held: HeldSummary;
  /** False when the drive needs the space now. */
  holdRecommended: boolean;
}

export interface CleanupRequest {
  categories: string[];
  downloadIds: string[];
  keepForUndo: boolean;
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
  /** Part of freedBytes kept for undo; its space comes back later. */
  heldBytes: number;
  undoUntilUnix: number | null;
  changeId: string | null;
}

// ---------------------------------------------------------------- v0.6

export interface RunningApp {
  id: string;
  name: string;
  memoryBytes: number;
  processes: number;
  recommended: boolean;
  why: string;
  canReopen: boolean;
}

export type PlanStep =
  | { type: "closeApp"; id: string }
  | { type: "fix"; request: FixRequest }
  | { type: "startupApp"; id: string }
  | { type: "cleanup"; category: string };

export type PlanGroup = "apps" | "settings" | "startup" | "cleanup";

export interface PlanItem {
  step: PlanStep;
  group: PlanGroup;
  title: string;
  detail: string;
  selected: boolean;
  bytes: number | null;
  undoable: boolean;
}

export interface OptimizePlan {
  score: number;
  items: PlanItem[];
  manual: { title: string; fix: string | null; shortcut: { id: ShortcutId; label: string } | null }[];
  hardware: string[];
  keepForUndo: boolean;
}

export interface OptimizeRequest {
  steps: PlanStep[];
  keepForUndo: boolean;
}

export interface OptimizeResult {
  records: ChangeRecord[];
  cleanup: CleanupResult | null;
  errors: string[];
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

// ---------------------------------------------------------------- iPhone

export type PhoneLink = "usb" | "wifi";

export interface PhoneSummary {
  udid: string;
  name: string;
  model: string;
  iosVersion: string | null;
  link: PhoneLink;
  paired: boolean;
}

export type PhoneStatus = { status: "driverMissing"; help: string } | { status: "ready"; phones: PhoneSummary[] };

export interface PhoneInfo {
  udid: string;
  name: string;
  model: string;
  productType: string;
  iosVersion: string | null;
  build: string | null;
  serial: string | null;
  wifiAddress: string | null;
  bluetoothAddress: string | null;
  link: PhoneLink;
}

export interface PhoneBattery {
  levelPercent: number | null;
  charging: boolean | null;
  healthPercent: number | null;
  cycleCount: number | null;
  designCapacityMah: number | null;
  fullChargeCapacityMah: number | null;
  temperatureC: number | null;
}

export interface PhoneApp {
  id: string;
  name: string;
  version: string | null;
  appBytes: number;
  dataBytes: number;
}

export interface MediaSummary {
  photos: number;
  photoBytes: number;
  videos: number;
  videoBytes: number;
  largestVideos: { name: string; bytes: number; modifiedUnix: number | null }[];
  complete: boolean;
}

export interface CrashSummary {
  days: number;
  apps: { name: string; count: number; lastDay: string }[];
  restarts: number;
  lowMemory: number;
}

export interface PhoneSnapshot {
  device: PhoneInfo;
  storage: { totalBytes: number; freeBytes: number } | null;
  battery: PhoneBattery | null;
  apps: PhoneApp[] | null;
  media: MediaSummary | null;
  crashes: CrashSummary | null;
  security: { passcodeSet: boolean | null; wifiSync: boolean | null; backupEncrypted: boolean | null };
  unavailable: string[];
}

export interface PhoneReport {
  appVersion: string;
  scannedAtUnix: number;
  scanDurationMs: number;
  score: number;
  verdict: string;
  counts: Record<Severity, number>;
  findings: Finding[];
  phone: PhoneSnapshot;
}

export interface PhoneProgress {
  step: string;
  files: number;
}

export interface CheckIn {
  device: string | null;
  model: string | null;
  iosVersion: string | null;
  batteryPercent: number | null;
  charging: boolean | null;
  wifi: string | null;
  atUnix: number | null;
  file: string;
}

export interface CheckIns {
  folder: string | null;
  checkins: CheckIn[];
}

// ---------------------------------------------------------------- network

export interface PingStats {
  label: string;
  address: string;
  sent: number;
  received: number;
  lossPercent: number;
  minMs: number;
  avgMs: number;
  maxMs: number;
  jitterMs: number;
  spikes: number;
  samples: (number | null)[];
}

export interface NetworkReport {
  appVersion: string;
  scannedAtUnix: number;
  scanDurationMs: number;
  score: number;
  verdict: string;
  counts: Record<Severity, number>;
  findings: Finding[];
  method: "icmp" | "tcp";
  link: {
    kind: "wifi" | "ethernet" | "vpn" | "other";
    adapter: string;
    speedMbps: number | null;
    wifi: {
      ssid: string | null;
      signalPercent: number | null;
      rssiDbm: number | null;
      band: string | null;
      standard: string | null;
      rxMbps: number | null;
      txMbps: number | null;
    } | null;
    wifiDetailsHidden: boolean;
  } | null;
  router: PingStats | null;
  internet: PingStats[];
  dnsMs: number | null;
  /** Connection time to Roblox; null when not checked. */
  roblox?: PingStats | null;
}

export type RouteZone = "home" | "provider" | "vpn" | "internet";

export interface RouteHop {
  n: number;
  /** Null = this hop doesn't answer route checks (common, and harmless). */
  address: string | null;
  ms: number | null;
  zone: RouteZone;
}

export interface RouteReport {
  scannedAtUnix: number;
  target: string;
  address: string;
  hops: RouteHop[];
  reached: boolean;
  viaVpn: boolean;
  homeMs: number | null;
  providerMs: number | null;
  totalMs: number | null;
  spot: "home" | "provider" | "distance" | "vpnServer" | "nowhere" | "unknown";
  title: string;
  detail: string;
  vpn: "cantHelp" | "mightHelp" | "notNeeded" | "compare" | "unknown";
  vpnDetail: string;
}

export interface PingSummary {
  atUnix: number;
  via: string;
  pingMs: number;
  jitterMs: number;
  lossPercent: number;
  robloxMs?: number | null;
}

export interface VpnStatus {
  /** Windows' own VPN connections; Kakusei can switch these. */
  connections: { name: string; connected: boolean }[];
  /** VPN apps' adapters; switched in their own app. */
  apps: { name: string; adapter: string; connected: boolean }[];
  /** What carries the traffic right now, when it's a VPN. */
  active: string | null;
  withVpn: PingSummary | null;
  withoutVpn: PingSummary | null;
  comparison: { faster: "vpn" | "noVpn" | "same"; differenceMs: number; title: string; detail: string } | null;
}

export type ReportKind = "pc" | "phone" | "network";

// ---------------------------------------------------------------- family

export type YoutubeMode = "off" | "moderate" | "strict";

export interface FamilySettings {
  blockedSites: string[];
  blockPrivateBrowsing: boolean;
  keepHistory: boolean;
  safeSearch: boolean;
  youtube: YoutubeMode;
  blockLocation: boolean;
  blockNotifications: boolean;
  blockCameraMic: boolean;
  blockPopups: boolean;
  blockExtensions: boolean;
  blockInAllApps: boolean;
  /** Retro games Kakusei's window can play open only there (Kakusei's own rule). */
  retroWindowOnly: boolean;
  /** The auto clicker and recorder are off on this PC (Kakusei's own rule). */
  blockAutoClicker: boolean;
}

/** Admin mode: whether this copy has the owner's admin password built in. */
export interface OwnerStatus {
  builtIn: boolean;
  minPassword: number;
}

export interface FamilyStatus {
  supported: boolean;
  enabled: boolean;
  settings: FamilySettings | null;
  updatedAtUnix: number | null;
  accountIsAdmin: boolean | null;
  problems: string[];
  unmanagedBrowsers: string[];
  firefoxInstalled: boolean;
  siteGroups: { name: string; sites: string[] }[];
}

export interface HistoryEntry {
  browser: string;
  title: string;
  url: string;
  site: string;
  visitedUnix: number;
}

export interface HistoryResult {
  entries: HistoryEntry[];
  browsers: string[];
  unreadable: string[];
}

// ---------------------------------------------------------------- Ask Kakusei

export type Effort = "low" | "medium" | "high";

export interface AskStatus {
  hasKey: boolean;
  keySource: "saved" | "environment" | null;
  keyHint: string | null;
}

export type AskEvent =
  | { type: "thinking"; text: string }
  | { type: "text"; text: string }
  | { type: "tool"; id: string; name: string; label: string }
  | { type: "toolDone"; id: string; ok: boolean; ms: number }
  | { type: "fallback"; from: string; to: string }
  | { type: "round" };

export interface AskUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface AskResult {
  outcome: "done" | "refused" | "cutOff" | "stopped";
  message: string | null;
  usage: AskUsage;
  costUsd: number;
}

// ---------------------------------------------------------------- devices

export interface DeviceReport {
  id: string;
  name: string;
  computerName: string;
  user: string;
  kind: "desktop" | "laptop";
  os: string;
  appVersion: string;
  atUnix: number;
  intervalMinutes: number;
  uptimeSecs: number;
  cpu: string;
  ramTotalBytes: number;
  ramUsedPercent: number;
  diskTotalBytes: number;
  diskFreeBytes: number;
  batteryPercent: number | null;
  charging: boolean | null;
  network: string | null;
  localIp: string | null;
  publicIp: string | null;
  healthScore: number | null;
  problems: number;
  topProblem: string | null;
  /** Only when the device shares its location. */
  location: DeviceLocation | null;
  /** What the device chose to share. */
  sharing: DeviceSharing;
}

export interface DeviceLocation {
  lat: number;
  lon: number;
  /** Probably within this many meters. */
  accuracyM: number;
  atUnix: number;
  source: "wifi" | "gps" | "cellular" | "ipAddress" | "other";
}

/** off: not shared. on: shared. blocked: Windows location is off. unavailable: Windows couldn't tell. */
export type LocationSharing = "off" | "on" | "blocked" | "unavailable";

export interface DeviceSharing {
  location: LocationSharing;
  publicIp: boolean;
}

export interface DeviceAlert {
  level: "critical" | "warning" | "info";
  text: string;
}

export interface DeviceView {
  report: DeviceReport;
  thisDevice: boolean;
  presence: "online" | "late" | "offline";
  seenAgoSecs: number;
  alerts: DeviceAlert[];
}

export interface Dashboard {
  enrolled: boolean;
  folder: string | null;
  devices: DeviceView[];
  unreadable: number;
  phones: CheckIn[];
  phoneFolder: string | null;
}

export interface DeviceSettings {
  deviceId: string;
  folder: string;
  nickname: string | null;
  sharePublicIp: boolean;
  shareLocation: boolean;
  intervalMinutes: number;
  lastCheckinUnix: number | null;
  lastError: string | null;
  lastLocation: DeviceLocation | null;
}

export interface DevicesStatus {
  enrolled: boolean;
  deviceId: string | null;
  keyFingerprint: string | null;
  computerName: string;
  settings: DeviceSettings | null;
  folderChoices: { path: string; label: string }[];
  task: { supported: boolean; registered: boolean; pointsElsewhere: boolean };
}

export interface EnrollRequest {
  key: string;
  folder: string;
  nickname: string | null;
  sharePublicIp: boolean;
  shareLocation: boolean;
  intervalMinutes: number;
}

export interface SettingsUpdate {
  nickname: string | null;
  sharePublicIp: boolean;
  shareLocation: boolean;
  intervalMinutes: number;
}

// ---------------------------------------------------------------- admin

export interface AdminOverview {
  computerName: string;
  user: string;
  windows: string | null;
  build: string | null;
  installedUnix: number | null;
  maker: string | null;
  model: string | null;
  bios: string | null;
  uptimeSecs: number;
  isAdmin: boolean | null;
}

export interface ProblemGroup {
  title: string;
  explain: string;
  severity: Severity;
  count: number;
  lastUnix: number;
  source: string;
  eventId: number;
  example: string | null;
}

export interface ProblemsReport {
  days: number;
  blueScreens: number;
  unexpectedShutdowns: number;
  appCrashes: number;
  groups: ProblemGroup[];
}

export interface InstalledApp {
  name: string;
  publisher: string | null;
  version: string | null;
  installed: string | null;
  sizeBytes: number | null;
  allUsers: boolean;
}

export interface SecurityReport {
  defender: { antivirus: boolean | null; realtime: boolean | null; signatureAgeDays: number | null; tamper: boolean | null } | null;
  antivirusProducts: string[];
  firewall: { profile: string; enabled: boolean }[];
  lastUpdateDaysAgo: number | null;
  lastUpdateId: string | null;
  uacEnabled: boolean | null;
  accounts: { name: string; enabled: boolean; admin: boolean; lastLogonDaysAgo: number | null }[];
  openPorts: { port: number; process: string; reach: "anyNetwork" | "thisNetwork" | "thisPcOnly"; what: string | null }[];
  notes: { severity: Severity; text: string }[];
}

// ---------------------------------------------------------------- roblox

export type AccessState = "yes" | "no" | "unknown";
export interface Access {
  state: AccessState;
  /** What to add to the API key when it's missing. */
  needs: string;
}
export interface RobloxPermissions {
  bans: Access;
  playerData: Access;
  liveServers: Access;
  messages: Access;
  restart: Access;
  checkedUnix: number;
}
export interface RobloxLink {
  universeId: number;
  placeId: number;
  name: string;
  creatorId: number;
  creatorName: string;
  creatorType: string;
  rojoProject: string | null;
  permissions: RobloxPermissions | null;
}
export type LibrarySide = "server" | "client";
export interface LibraryFile {
  side: LibrarySide;
  name: string;
  about: string;
  lines: number;
  yours: boolean;
}
export interface LibraryInfo {
  version: string;
  files: LibraryFile[];
}
export interface LibraryInstalled {
  version: string;
  upToDate: boolean;
  files: number;
  edited: string[];
  missing: string[];
}
export interface RojoProject {
  projectFile: string;
  name: string;
  serverDir: string | null;
  clientDir: string | null;
  installed: LibraryInstalled | null;
  notes: string[];
}
export interface RobloxStatus {
  link: RobloxLink | null;
  hasKey: boolean;
  keyHint: string | null;
  library: LibraryInfo;
  rojo: RojoProject | null;
}
export interface GameInfo {
  universeId: number;
  rootPlaceId: number;
  name: string;
  description: string;
  creatorId: number;
  creatorName: string;
  creatorType: string;
  playing: number;
  visits: number;
  maxPlayers: number;
  favorites: number;
  created: string;
  updated: string;
}
export interface LiveServer {
  jobId: string;
  players: number;
  maxPlayers: number;
  serverFps: number | null;
  avgPingMs: number | null;
  avgClientFps: number | null;
  uptimeSecs: number | null;
  placeVersion: number | null;
}
export interface GameOverview {
  game: GameInfo;
  servers: LiveServer[] | null;
  serversError: string | null;
}
export interface RobloxUser {
  id: number;
  name: string;
  displayName: string;
}
export interface Restriction {
  active: boolean;
  startTime: string | null;
  /** null = permanent */
  durationSecs: number | null;
  displayReason: string;
  privateReason: string;
  excludeAltAccounts: boolean;
  inherited: boolean;
}
export interface PlayerView {
  user: RobloxUser;
  ban: Restriction | null;
  banError: string | null;
}
export interface BanView {
  user: RobloxUser;
  updated: string | null;
  restriction: Restriction;
}
export interface BanRequest {
  userId: number;
  durationSecs: number | null;
  displayReason: string;
  privateReason: string;
  excludeAltAccounts: boolean;
  kickNow: boolean;
}
export interface EntryList {
  ids: string[];
  more: boolean;
}
export interface DataEntry {
  dataStore: string;
  id: string;
  value: unknown;
  etag: string | null;
  revisionId: string | null;
  updated: string | null;
  users: number[];
}
export interface InGame {
  jobId: string;
  sinceSecs: number;
}
export interface EntryView {
  entry: DataEntry;
  inGame: InGame | null;
}
export interface RobloxActionResult {
  change: ChangeRecord;
  note: string | null;
}
export interface LibraryAction {
  status: RobloxStatus;
  message: string;
  change: ChangeRecord | null;
}
export interface SavedEntry {
  view: EntryView;
  change: ChangeRecord;
}

// ---------------------------------------------------------------- playstation

export type PadModel = "dualSense" | "dualSenseEdge" | "dualShock4";
export type PadConnection = "usb" | "bluetooth";

export interface PadBattery {
  percent: number;
  charging: boolean;
  full: boolean;
}

export interface Controller {
  model: PadModel;
  connection: PadConnection;
  battery: PadBattery | null;
  readable: boolean;
  note: string | null;
}

export type StickVerdict = "centred" | "slightlyOff" | "drifting";

export interface StickTest {
  controller: PadModel;
  samples: number;
  touched: boolean;
  sticks: { name: string; offsetPercent: number; wobblePercent: number; verdict: StickVerdict; detail: string }[];
  triggers: { name: string; restPercent: number; ok: boolean }[];
  title: string;
  detail: string;
}

export type CheckState = "good" | "warning" | "unknown";

export interface RemotePlayStatus {
  app: { version: string | null } | null;
  checks: { id: string; state: CheckState; title: string; detail: string }[];
  title: string;
}

// ---------------------------------------------------------------- game settings

export type GameId = "fortnite" | "roblox";

export type SettingSource = "epicGuide" | "proSettings" | "robloxFramerate";

export interface GameSettingItem {
  id: string;
  label: string;
  /** As the game shows it ("On", "Far", "60 FPS"); null = not in the file yet. */
  current: string | null;
  pro: string;
  reason: string;
  source: { id: SettingSource; label: string };
  canApply: boolean;
  note: string | null;
}

export interface GameManualStep {
  label: string;
  value: string;
  how: string;
  source: { id: SettingSource; label: string };
}

export interface GameStatus {
  game: GameId;
  name: string;
  found: boolean;
  running: boolean;
  readOnly: boolean;
  items: GameSettingItem[];
  manual: GameManualStep[];
  title: string;
  detail: string;
}

// ---------------------------------------------------------------- retro games

export type RetroSystem =
  | "gameBoy"
  | "gameBoyColor"
  | "gameBoyAdvance"
  | "nes"
  | "snes"
  | "n64"
  | "ds"
  | "megaDrive"
  | "masterSystem"
  | "gameGear"
  | "ps1"
  | "ps2"
  | "psp"
  | "gameCube"
  | "wii";

export type EmulatorId = "retroArch" | "mgba" | "melonDs" | "duckStation" | "pcsx2" | "ppsspp" | "dolphin";

export interface RetroGame {
  /** Its path inside the games folder; what Play is given. */
  id: string;
  title: string;
  sizeBytes: number;
  playsWith: string | null;
  note: string | null;
  /** Kakusei's own window can play it (a core is here and it isn't zipped). */
  window: boolean;
  /** Cheats that are on for it (the list itself needs the admin password). */
  cheatsOn: number;
  /** Patches that are on for it (the list itself needs the admin password). */
  patchesOn: number;
  /** Creatures that are on for it (the list itself needs the admin password). */
  creaturesOn: number;
  /** A Pokémon game the save editor knows. */
  pokemon: PokemonGame | null;
  /** Copies of its saves Kakusei keeps (Save backups). */
  backups: number;
  /** When Play last started it (Unix seconds), for "Recently played". */
  lastPlayed: number | null;
}

export interface RetroSystemView {
  system: RetroSystem;
  name: string;
  games: RetroGame[];
  playsWith: string | null;
  get: { id: EmulatorId; name: string } | null;
  notes: string[];
  /** Kakusei's window plays this system. */
  windowPlays: boolean;
  /** The core Kakusei's window uses for it ("mgba"), if there is one. */
  windowCore: string | null;
}

export interface EmulatorView {
  id: EmulatorId;
  name: string;
  found: boolean;
  foundBy: "installed" | "folder" | "picked" | null;
  version: string | null;
  systems: string[];
  note: string | null;
}

export interface RetroStatus {
  library: { path: string; name: string; games: number; unknown: string[]; truncated: boolean; missing: boolean } | null;
  systems: RetroSystemView[];
  emulators: EmulatorView[];
  gbStudio: { installed: boolean; version: string | null };
  /** This copy has the owner's admin password built in, so admin mode can be unlocked. */
  adminPassword: boolean;
  /** Family controls keep the games Kakusei's window plays in it. */
  windowOnly: boolean;
  /** Kakusei's built-in emulator (mGBA), which an admin turns on. */
  builtin: BuiltinEmulator;
  title: string;
  detail: string;
}

export interface BuiltinEmulator {
  /** This copy of Kakusei has the emulator built in. */
  available: boolean;
  /** An admin turned it on. */
  on: boolean;
  /** When it was turned on (Unix seconds). */
  onSince: number | null;
  /** mGBA's version ("0.10.5"). */
  version: string;
  /** The systems it plays. */
  systems: string[];
}

/** Why Kakusei kept a copy of a save. */
export type BackupReason = "beforePlaying" | "whilePlaying" | "afterPlaying" | "otherEmulator" | "beforeChange" | "beforeRestore" | "byHand";

/** One copy of a save that Kakusei keeps. */
export interface SaveBackup {
  id: string;
  /** When it was kept (Unix seconds). */
  at: number;
  size: number;
  sha: string;
  reason: BackupReason;
  /** The user chose to keep it: it isn't deleted to make room for newer copies. */
  kept: boolean;
  /** What the user called it ("Before the Elite Four"). */
  name?: string | null;
}

/** A save file and the copies Kakusei keeps of it. */
export interface SaveFileView {
  key: string;
  /** The save's file name. */
  name: string;
  /** "The game without patches", "With Emerald Plus", … */
  label: string;
  /** Kakusei's window uses this save when the game opens now. */
  current: boolean;
  exists: boolean;
  size: number;
  /** When the game last wrote it (Unix seconds). */
  modified: number | null;
  /** The save's SHA-256 now, to show which copy matches it. */
  sha: string | null;
  /** Newest first. */
  versions: SaveBackup[];
}

export interface GameSaves {
  id: string;
  title: string;
  saves: SaveFileView[];
  /** Copies kept for each save. */
  keep: number;
}

/** One cheat: a name and its code lines, cleaned up. */
export interface Cheat {
  name: string;
  lines: string[];
  on: boolean;
  /** "GameShark", "Game Genie", … */
  kind: string;
}

/** A patch file (IPS, UPS or BPS) the user added to a game. */
export interface Patch {
  id: string;
  /** From the file's name. */
  name: string;
  format: "IPS" | "UPS" | "BPS";
  sizeBytes: number;
  on: boolean;
  /** The file says which game it's for, and it's this one (UPS and BPS). */
  checked: boolean;
}

/** The patch list as the page sends it back: order, on or off; left out = removed. */
export interface PatchState {
  id: string;
  on: boolean;
}

/** A move a creature learns at a level. */
export interface LevelMove {
  level: number;
  move: number;
}

/** A creature the user made: it takes the place of a species in the game. */
export interface Creature {
  /** Empty for a new one. */
  id: string;
  name: string;
  /** The species it takes the place of (its index in the game). */
  replaces: number;
  types: [number, number];
  /** Base stats in the game's order: HP, Attack, Defense, Speed, Sp. Atk, Sp. Def. */
  stats: [number, number, number, number, number, number];
  abilities: [number, number];
  moves: LevelMove[];
  /** 64×64 PNG, base64. */
  front: string;
  /** 64×64 PNG, base64; null = the front, flipped. */
  back: string | null;
  on: boolean;
}

/** The creature list as the page sends it back: on or off; left out = removed. */
export interface CreatureState {
  id: string;
  on: boolean;
}

/** What the creature maker's pickers offer. */
export interface CreatureCatalog {
  species: PokemonNamed[];
  types: PokemonNamed[];
  abilities: PokemonNamed[];
  moves: PokemonNamed[];
  /** Each species' own base stats and level-up moves, to start from. */
  starts: { id: number; stats: Creature["stats"]; moves: LevelMove[] }[];
}

export interface CreatureList {
  creatures: Creature[];
  catalog: CreatureCatalog;
}

/** A picture the user picked, checked: 64×64, up to 15 colors. */
export interface CreaturePicture {
  png: string;
  colors: number;
}

/** What the cheats editor sends: the code as typed, one per line. */
export interface CheatInput {
  name: string;
  code: string;
  on: boolean;
}

// ---------------------------------------------------------------- Pokémon saves

export type PokemonGame = "red" | "blue" | "yellow" | "ruby" | "sapphire" | "emerald" | "fireRed" | "leafGreen";

export interface PokemonStat {
  name: string;
  value: number;
  /** IV (Game Boy Advance) or DV (Red/Blue/Yellow). */
  iv: number;
  /** EV (Game Boy Advance) or stat experience (Red/Blue/Yellow). */
  ev: number;
  /** Worked out from the others (HP's DV in Red/Blue/Yellow). */
  ivFixed: boolean;
}

export interface PokemonMove {
  id: number;
  name: string;
  pp: number;
  maxPp: number;
}

export interface PokemonMon {
  slot: number;
  /** National Pokédex number (0 = unknown). */
  species: number;
  speciesName: string;
  nickname: string;
  level: number;
  hp: number;
  egg: boolean;
  moves: PokemonMove[];
  stats: PokemonStat[];
  item: number | null;
  itemName: string | null;
  /** The Poké Ball it's in (Game Boy Advance only). */
  ball: number | null;
  ballName: string | null;
  nature: string | null;
  shiny: boolean | null;
  gender: string | null;
  editable: boolean;
}

export interface PokemonParty {
  trainer: string;
  trainerId: number;
  mons: PokemonMon[];
}

export interface PokemonSave {
  id: string;
  game: PokemonGame;
  gameName: string;
  generation: 1 | 3;
  saveFound: boolean;
  party: PokemonParty | null;
  /** Why the save can't be read, if it can't. */
  problem: string | null;
  /** Why it can't be changed right now (the game is open). */
  busy: string | null;
  adminPassword: boolean;
}

/** What to change; fields left out stay as they are. */
export interface PokemonEdit {
  species?: number;
  nickname?: string;
  level?: number;
  moves?: number[];
  ivs?: number[];
  evs?: number[];
  item?: number;
  nature?: number;
  shiny?: boolean;
  /** Game Boy Advance only: 1 to 12. */
  ball?: number;
}

export interface PokemonNamed {
  id: number;
  name: string;
}

export interface PokemonCatalog {
  generation: 1 | 3;
  species: PokemonNamed[];
  moves: PokemonNamed[];
  items: PokemonNamed[];
  natures: PokemonNamed[];
  /** Poké Balls (Game Boy Advance only). */
  balls: PokemonNamed[];
  stats: string[];
  maxIv: number;
  maxEv: number;
  maxEvTotal: number | null;
}

/** Which Terms of Use and Privacy notice were agreed to (TERMS.md, PRIVACY.md). */
export interface TermsStatus {
  version: number;
  date: string;
  /** The version agreed to before, if any. */
  agreed: number | null;
  /** Kakusei asks before anything else. */
  needed: boolean;
}

// ---------------------------------------------------------------- looks (v0.13)

export type ThemeId =
  | "kakusei"
  | "neon"
  | "sakura"
  | "awakening"
  | "midnight"
  | "terminal"
  | "crimson"
  | "lantern"
  | "enso"
  | "hologram"
  | "shrine"
  | "higanbana"
  | "momiji"
  | "redsun";
export type SceneId = "grid" | "petals" | "aura" | "stars" | "rain" | "aurora" | "eclipse" | "lanterns" | "enso" | "torii" | "higanbana" | "momiji" | "seigaiha";
/** How buttons look (v0.15). */
export type ButtonStyle = "solid" | "glass" | "outline" | "blade";
/** How panels look: plain, or glass with lit corners like a game's status window. */
export type PanelStyle = "plain" | "glass";
export type FontId = "kakusei" | "tech" | "classic" | "rounded" | "mono" | "mincho" | "study" | "clear" | "book";
/** The font for long reading (Journal, Life story, Ask answers): the app's own, or one picked for reading. */
export type ReadingFont = "app" | "study" | "clear" | "book" | "mincho";
export type Corners = "round" | "sharp" | "bevel";
export type WallpaperKind = "none" | "live" | "picture" | "video";

/** Kakusei's look: theme, colours, corners and wallpaper (looks\look.json). */
export interface Look {
  theme: ThemeId;
  /** `#rrggbb` */
  accent: string;
  accent2: string;
  corners: Corners;
  wallpaper: WallpaperKind;
  scene: SceneId;
  /** The user's own picture or video, a file name in the looks folder. */
  file: string | null;
  /** 0–85 % darker. */
  dim: number;
  /** 0–24 px. */
  blur: number;
  /** How solid panels are over the wallpaper, 40–100 %. */
  glass: number;
  motion: boolean;
  pauseInGame: boolean;
  pauseOnBattery: boolean;
  compact: boolean;
  buttons: ButtonStyle;
  panels: PanelStyle;
  font: FontId;
  /** v0.18: the font for long reading; "app" uses `font`. */
  reading: ReadingFont;
}

export interface RecentWallpaper {
  file: string;
  path: string;
  kind: "picture" | "video";
}

export interface LooksStatus {
  look: Look;
  /** The picture or video in use (a path on this PC; in the preview, a picture's address). */
  wallpaperPath: string | null;
  recent: RecentWallpaper[];
}

// ---------------------------------------------------------------- music

/** A song in the user's own music folders. */
export interface Track {
  id: string;
  /** Where it is on this PC (in the preview, a made-up song's address). */
  path: string;
  title: string;
  artist: string;
  album: string;
  /** Length in seconds; 0 when the file doesn't say. */
  secs: number;
  /** The music folder it's in. */
  folder: string;
  size: number;
  modified: number;
}

export interface Playlist {
  id: string;
  name: string;
  /** Song ids, in order. */
  tracks: string[];
  created: number;
}

export interface MusicFolder {
  path: string;
  name: string;
  tracks: number;
  /** Not there right now (a USB drive that's out, say). */
  missing: boolean;
}

export interface MusicStatus {
  folders: MusicFolder[];
  tracks: Track[];
  playlists: Playlist[];
  scanned: number;
  /** The library stopped at its most songs. */
  capped: boolean;
}

export interface SpotifyStatus {
  /** The user's own Spotify app's Client ID (not a secret). */
  clientId: string | null;
  connected: boolean;
  user: string | null;
  connectedAt: number;
  /** The address to put in the Spotify app's Redirect URIs. */
  redirectUri: string;
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  owner: string;
  tracks: number;
  image: string | null;
  /** The user's own (they can add songs to it). */
  mine: boolean;
}

export interface SpotifyTrack {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  secs: number;
  image: string | null;
}

export interface SpotifyNow {
  playing: boolean;
  track: SpotifyTrack | null;
  device: string | null;
  progressSecs: number;
}

export type SpotifyControl =
  | { kind: "resume" }
  | { kind: "pause" }
  | { kind: "next" }
  | { kind: "previous" }
  /** From one of its songs (a spotify:track: address), or from the top. */
  | { kind: "playlist"; id: string; from: string | null }
  | { kind: "track"; uri: string };

// ---------------------------------------------------------------- journal

export type JournalKind = "note" | "journal" | "dump";

export interface JournalEntry {
  id: string;
  kind: JournalKind;
  title: string;
  body: string;
  tags: string[];
  pinned: boolean;
  /** 1 (awful) to 5 (great). */
  mood: number | null;
  /** The day a journal entry is for, YYYY-MM-DD. */
  day: string | null;
  created: number;
  updated: number;
  /** In the Trash since then. */
  deleted: number | null;
}

/** An entry as the page sends it: new without an id. */
export interface JournalEntryInput {
  id: string | null;
  kind: JournalKind;
  title: string;
  body: string;
  tags: string[];
  pinned: boolean;
  mood: number | null;
  day: string | null;
}

export interface JournalSettings {
  /** Locks after this many idle minutes (0 = only by hand). */
  autoLockMinutes: number;
  lockWhenHidden: boolean;
  hideFromCapture: boolean;
  dailyBackups: boolean;
}

export interface JournalLogEvent {
  at: number;
  kind: "made" | "unlocked" | "wrong-password" | "recovered" | "password-changed" | "recovery-key-made" | "backup-saved" | "backup-opened" | "last-good-used";
}

export interface JournalBackup {
  name: string;
  day: string;
  size: number;
}

export interface JournalStatus {
  setUp: boolean;
  unlocked: boolean;
  /** Seconds before another password can be tried. */
  waitSecs: number;
  failedAttempts: number;
}

export interface JournalView {
  entries: JournalEntry[];
  settings: JournalSettings;
  /** Newest first. */
  log: JournalLogEvent[];
  backups: JournalBackup[];
  notice: string | null;
}

export interface JournalSetUp {
  recoveryKey: string;
  view: JournalView;
}

export interface JournalImported {
  view: JournalView;
  added: number;
  updated: number;
}

// ---------------------------------------------------------------- Dojo

export type DojoSkill = "typing" | "memory" | "focus" | "control" | "speed" | "logic" | "awareness";
export type DojoGameId =
  | "typing-passage"
  | "typing-sprint"
  | "typing-falling"
  | "memory-grid"
  | "focus-table"
  | "control-colors"
  | "speed-draw"
  | "logic-math"
  | "awareness-tactics";

/** A level: the level, and the XP into it out of the XP it takes. */
export interface DojoLevel {
  level: number;
  into: number;
  need: number;
}

export interface DojoPlayed {
  game: DojoGameId;
  score: number;
  accuracy: number | null;
  xp: number;
  at: number;
  day: string;
}

export interface DojoStatus extends DojoLevel {
  day: string;
  totalXp: number;
  title: string;
  skills: ({ id: DojoSkill; xp: number } & DojoLevel)[];
  games: { id: DojoGameId; skill: DojoSkill; best: number | null; plays: number; lowerIsBetter: boolean }[];
  daily: { game: DojoGameId; done: boolean }[];
  dailyBonus: number;
  dailyDone: boolean;
  streak: number;
  daysTrained: number;
  recent: DojoPlayed[];
}

/** What finishing a game earned. */
export interface DojoRecorded {
  status: DojoStatus;
  xp: number;
  bonus: number;
  newBest: boolean;
  skillLevelUp: number | null;
  levelUp: number | null;
}

export interface DojoSession {
  game: DojoGameId;
  score: number;
  accuracy?: number | null;
  day: string;
}

/** A text the user pasted in to practise typing. */
export interface OwnText {
  id: string;
  title: string;
  body: string;
  added: number;
}

// ---------------------------------------------------------------- Kakusei Life (v0.18)

/** A life set aside on the shelf (`life.rs`, since 0.31): who and where, never the story. */
export interface ShelfEntry {
  /** Its place on the shelf, 1 to 5. */
  n: number;
  name: string;
  family: string;
  world: string;
  age: number;
  alive: boolean;
  generation: number;
  /** When it was set aside, in seconds since 1970. */
  kept: number;
}

/** A life that ended, in the graveyard (`life.rs`). */
export interface LifeGrave {
  name: string;
  world: string;
  worldName: string;
  born: number;
  died: number;
  age: number;
  cause: string;
  tier: number;
  tierName: string;
  rank: string;
  renown: number;
  founded: string[];
  generation: number;
  /** When it was buried (Unix seconds). */
  at: number;
  /** Best power on the one ladder, its rank, title, best skills and the soul's past lives (0.19 on). */
  universal?: number;
  rankName?: string;
  title?: string;
  skills?: string[];
  soulLives?: number;
}

// ---------------------------------------------------------------- Books (v0.16)

/** A chapter's text in the editor's format (a small, checked subset). */
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

export type ChapterStatus = "draft" | "revised" | "done";
export type NoteKind = "character" | "place" | "research" | "other";
export type BookFormat = "docx" | "epub" | "html" | "md" | "txt";

export interface BookGoal {
  /** Words a day to aim for; 0 for none. */
  dailyWords: number;
  /** The whole book's length to aim for; 0 for none. */
  targetWords: number;
  /** `YYYY-MM-DD`, or empty. */
  deadline: string;
}

export interface BookSummary {
  id: string;
  title: string;
  author: string;
  words: number;
  chapters: number;
  updated: number;
  deleted: number | null;
}

export interface BookLibrary {
  books: BookSummary[];
  trash: BookSummary[];
  /** Words added today across all books (less when text was cut). */
  today: number;
  streak: number;
  totalWords: number;
}

export interface ChapterInfo {
  id: string;
  title: string;
  synopsis: string;
  status: ChapterStatus;
  words: number;
  updated: number;
  deleted: number | null;
}

export interface BookNote {
  id: string;
  kind: NoteKind;
  title: string;
  body: string;
  updated: number;
}

export interface BookView {
  id: string;
  title: string;
  author: string;
  created: number;
  updated: number;
  words: number;
  chapters: ChapterInfo[];
  trash: ChapterInfo[];
  notes: BookNote[];
  goal: BookGoal;
  today: number;
  streak: number;
  /** The last 30 days, oldest first. */
  days: { day: string; words: number }[];
}

export interface ChapterDoc {
  id: string;
  title: string;
  content: DocNode;
  words: number;
  updated: number;
}

export interface ChapterSaved {
  words: number;
  bookWords: number;
  today: number;
  updated: number;
  /** This save also kept a version (one every 15 minutes of writing). */
  versioned: boolean;
}

export interface VersionInfo {
  at: number;
  label: string;
  words: number;
}

export interface BookImported {
  book: BookView;
  chapters: number;
  words: number;
}

// ---------------------------------------------------------------- co-writing (v0.16)

export type ShareRole = "write" | "read";

export interface SharePeer {
  id: number;
  name: string;
  address: string;
  /** null while they wait for a yes or no. */
  role: ShareRole | null;
}

export interface ShareStatus {
  mode: "off" | "host" | "guest";
  code: string | null;
  /** Where others can join by hand, like `192.168.1.20:53211`. */
  addresses: string[];
  peers: SharePeer[];
  host: string | null;
  role: ShareRole | null;
  title: string | null;
}

export interface ShareNearby {
  name: string;
  address: string;
}

export type ShareEvent =
  | { kind: "request"; peer: number; name: string; address: string }
  | { kind: "joined"; peer: number; name: string; role: ShareRole }
  | { kind: "welcome"; host: string; role: ShareRole; title: string }
  | { kind: "role"; role: ShareRole }
  | { kind: "left"; peer: number; name: string }
  | { kind: "data"; peer: number; data: string }
  | { kind: "ended"; reason: string };

// ---------------------------------------------------------------- calendar (v0.17)

export type CalendarFreq = "daily" | "weekly" | "monthly" | "yearly";

export interface CalendarRepeat {
  freq: CalendarFreq;
  /** Every `interval` days, weeks, months or years. */
  interval: number;
  /** Weekly: 0 = Monday … 6 = Sunday (empty: the day it starts). */
  weekdays: number[];
  /** Monthly or yearly: "the 2nd Tuesday" (1–5) or "the last" (-1); null: the same date. */
  weekOfMonth: number | null;
  /** The last day it can start, YYYY-MM-DD. */
  until: string | null;
  count: number | null;
}

export interface CalendarEvent {
  id: string;
  title: string;
  allDay: boolean;
  /** YYYY-MM-DD for an all-day event, else YYYY-MM-DDTHH:MM. */
  start: string;
  /** The last day of an all-day event; else when it ends. */
  end: string;
  /** "" is the theme's accent colour. */
  colour: string;
  location: string;
  notes: string;
  repeat: CalendarRepeat | null;
  skip: string[];
  /** Minutes before (all-day: before 9:00 on the day). */
  reminders: number[];
  private: boolean;
  uid: string;
  created: number;
  updated: number;
  deleted: number | null;
}

export interface CalendarEventView extends CalendarEvent {
  /** A private event while the Journal is locked. */
  hidden: boolean;
}

export interface CalendarEventInput {
  id: string | null;
  title: string;
  allDay: boolean;
  start: string;
  end: string;
  colour: string;
  location: string;
  notes: string;
  repeat: CalendarRepeat | null;
  reminders: number[];
  private: boolean;
}

export interface CalendarOccurrence {
  eventId: string;
  start: string;
  end: string;
  allDay: boolean;
  title: string;
  colour: string;
  location: string;
  notes: string;
  private: boolean;
  hidden: boolean;
  repeats: boolean;
  reminders: number[];
}

export interface JournalDayMark {
  day: string;
  id: string;
  title: string;
  mood: number | null;
  words: number;
}

export interface CalendarJournalLayer {
  state: "none" | "locked" | "open" | "off";
  days: JournalDayMark[];
  hideFromCapture: boolean;
}

export interface CalendarSettings {
  /** 0 = Monday … 6 = Sunday; null: as Windows has it. */
  weekStart: number | null;
  showJournal: boolean;
  showBooks: boolean;
  defaultReminder: number | null;
  notifications: boolean;
  namesInNotifications: boolean;
}

export interface CalendarRange {
  from: string;
  to: string;
  occurrences: CalendarOccurrence[];
  journal: CalendarJournalLayer;
  books: { day: string; words: number }[];
  settings: CalendarSettings;
  trash: number;
  total: number;
  notice: string | null;
}

export interface CalendarImported {
  added: number;
  updated: number;
  skipped: number;
  simplified: number;
  full: boolean;
}

export interface CalendarSaved {
  name: string;
  privateLeftOut: number;
}

/** Opens the Journal on a day: its entry, or a new one. */
export interface JournalRequest {
  seq: number;
  day: string;
  /** A title for a new entry ("How did the dentist go?"). */
  title?: string;
  entryId?: string;
}

// ---------------------------------------------------------------- your data

export interface DataGroup {
  id: string;
  label: string;
  about: string;
  bytes: number;
  files: number;
}

export interface YourData {
  folder: string;
  totalBytes: number;
  totalFiles: number;
  groups: DataGroup[];
  familyOn: boolean;
  undoableChanges: number;
  heldFiles: number;
  heldBytes: number;
  deviceTracked: boolean;
  journal: boolean;
  legacyFolder: boolean;
}

export interface DataDeleted {
  bytes: number;
  files: number;
  left: string[];
}

// ---------------------------------------------------------------- chess (v0.34)

export type ChessSide = "r" | "p";
export interface ChessGame {
  /** "ai" against Kakusei, "two" for two players on this PC. */
  mode: "ai" | "two";
  /** 1 Foot soldier, 2 Samurai, 3 General, 4 Warlord. */
  level: number;
  /** The side the person plays against Kakusei (red moves first). */
  you: ChessSide;
  /** Every move from the start, in UCI (e2e4, e7e8q). */
  moves: string[];
  started: number;
}
export type ChessHow = "checkmate" | "stalemate" | "repetition" | "fifty" | "material" | "resigned";
export interface ChessFinished {
  mode: "ai" | "two";
  level: number;
  you: ChessSide;
  winner: ChessSide | "draw";
  how: ChessHow;
  plies: number;
  ended: number;
}
export interface ChessSaved {
  game: ChessGame | null;
  record: ChessFinished[];
}

// ---------------------------------------------------------------- auto clicker (v0.35)

export type ClickButton = "left" | "right" | "middle";
export interface ClickPoint {
  x: number;
  y: number;
}
export interface ClickRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** F1–F12, Pause, ScrollLock, Insert, Home, End, PageUp, PageDown, with Ctrl, Alt or Shift. */
export interface ClickHotkey {
  key: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
}
export interface ClickHotkeys {
  click: ClickHotkey;
  record: ClickHotkey;
  play: ClickHotkey;
  stop: ClickHotkey;
  /** Since 0.35.1. */
  spin: ClickHotkey;
}
export type RobloxNudge = "move" | "jump";
/** Auto-spin (since 0.35.1): how the spin button is pressed. */
export type SpinHow = "click" | "key" | "recording";
export type RarityBy = "text" | "colour";
export type Rgb = [number, number, number];
export interface ClickSpin {
  how: SpinHow;
  /** The spin button, for "click". */
  at: ClickPoint | null;
  /** A letter, a number, Space or Enter, for "key". */
  key: string;
  recording: string | null;
  /** How long after spinning the result can be read. */
  settleMs: number;
  /** Where the game shows what you got. */
  nameBox: ClickRect | null;
  keep: string[];
  rarityBox: ClickRect | null;
  rarityBy: RarityBy;
  rarities: string[];
  colour: Rgb | null;
  maxSpins: number;
  stuckStop: boolean;
  sound: boolean;
  notify: boolean;
}
/** One spin: what the boxes read. */
export interface SpinSeen {
  n: number;
  name: string | null;
  /** The rarity read, or for a colour: "Your colour" / "Another colour". */
  rarity: string | null;
  hit: string | null;
  changed: boolean;
  /** The box held still before it was read (since 0.35.2); false: it may have been read while still moving. */
  still: boolean;
}
export interface SpinStatus {
  spins: number;
  max: number;
  last: SpinSeen | null;
  history: SpinSeen[];
  tally: [string, number][];
  found: SpinSeen | null;
}
/** A box as it looks now. */
export interface BoxSeeing {
  text: string | null;
  colour: Rgb | null;
  share: number | null;
  /** A PNG data URL. */
  picture: string;
}
export interface SpinPeek {
  name: BoxSeeing | null;
  rarity: BoxSeeing | null;
}
/** The boxes and the spot, in the see-through window's own pixels. */
export interface BoxView {
  name: ClickRect | null;
  rarity: ClickRect | null;
  spot: ClickRect | null;
}
export type BoxPickWhat = "name" | "rarity" | "spot" | "show";
/** What the clicker presses (since 0.35.3). */
export type ClickPress = "button" | "key";
/** One of the spots clicked in turn (since 0.35.3). */
export interface ClickSpot {
  x: number;
  y: number;
  button: ClickButton;
  /** The wait after clicking here; null = the time between clicks. */
  waitMs: number | null;
}
/** The program a recording was made in, and where the inside of its window was. */
export interface ClickWinMark {
  app: string;
  rect: ClickRect;
}
export interface ClickerSettings {
  intervalMs: number;
  button: ClickButton;
  double: boolean;
  /** 0 = until stopped. */
  times: number;
  /** null = wherever the mouse is. */
  at: ClickPoint | null;
  jitterMs: number;
  holdMs: number;
  /** Seconds to wait after Start in Kakusei, to get to the game (hotkeys start at once). */
  delayS: number;
  hotkeysOn: boolean;
  hotkeys: ClickHotkeys;
  cornerStop: boolean;
  speed: number;
  /** 0 = on a loop until stopped. */
  loops: number;
  recordMoves: boolean;
  recordKeys: boolean;
  bar: boolean;
  /** The recording the Play hotkey plays. */
  current: string | null;
  robloxAwake: boolean;
  robloxEveryMin: number;
  robloxNudge: RobloxNudge;
  robloxSwitch: boolean;
  robloxNoSleep: boolean;
  spin: ClickSpin;
  version: number;
  /** Since 0.35.3. */
  press: ClickPress;
  /** One of the keys in rules.ts CLICK_KEYS. */
  key: string;
  holdDown: boolean;
  /** Stop after this many seconds; 0 = no time limit. */
  forS: number;
  inTurn: boolean;
  spots: ClickSpot[];
  mouseBack: boolean;
  /** Playing a recording, every press lasts at least this long. */
  pressMinMs: number;
}
/** One thing a recording does, `wait` ms after the last. */
export type ClickStep =
  | { t: "move"; x: number; y: number; wait: number }
  | { t: "down"; b: ClickButton; x: number; y: number; wait: number }
  | { t: "up"; b: ClickButton; x: number; y: number; wait: number }
  | { t: "scroll"; d: number; h: boolean; wait: number }
  | { t: "key"; vk: number; scan: number; ext: boolean; down: boolean; wait: number }
  /** Since 0.35.3: waits until the spot shows the colour (gone: until it doesn't), for at most `max` ms; then stops, or (go) goes on. */
  | { t: "look"; x: number; y: number; rgb: Rgb; gone: boolean; max: number; go: boolean; wait: number };
export interface ClickMacro {
  id: string;
  name: string;
  made: number;
  screen: ClickRect;
  steps: ClickStep[];
  plays: number;
  win: ClickWinMark | null;
  follow: boolean;
}
export interface ClickMacroSummary {
  id: string;
  name: string;
  made: number;
  steps: number;
  clicks: number;
  keys: number;
  ms: number;
  plays: number;
  /** The app it was made in (since 0.35.3), and whether it follows that app's window. */
  app: string | null;
  follow: boolean;
  looks: number;
}
export type ClickerMode = "idle" | "clicking" | "recording" | "playing" | "spinning";
export interface RobloxAwakeStatus {
  on: boolean;
  open: number;
  nudges: number;
  lastNudgeAgoMs: number | null;
  nextInMs: number | null;
  note: string | null;
}
export interface ClickerStatus {
  worksHere: boolean;
  mode: ClickerMode;
  startsInMs: number;
  clicks: number;
  /** Measured clicks a second (since 0.35.3): the last two seconds while clicking, the whole run after. */
  perSec: number | null;
  endsInMs: number | null;
  skipped: number;
  playing: string | null;
  step: number;
  steps: number;
  loopsDone: number;
  loops: number;
  recorded: number;
  message: string | null;
  saved: ClickMacroSummary | null;
  hotkeyProblems: string[];
  roblox: RobloxAwakeStatus;
  spin: SpinStatus;
}
export interface ClickerAll {
  settings: ClickerSettings;
  status: ClickerStatus;
  macros: ClickMacroSummary[];
  /** Family controls turned it off on this PC. */
  blocked: boolean;
}
