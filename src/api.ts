import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import { check, type Update } from "@tauri-apps/plugin-updater";
import type { Life } from "./life/core";
import type { GraveEntry } from "./life/engine";
import type { Legacy } from "./life/legacy";
import type {
  ChessFinished,
  ChessGame,
  ChessSaved,
  DataDeleted,
  LifeGrave,
  ShelfEntry,
  YourData,
  CalendarEventInput,
  CalendarEventView,
  CalendarImported,
  CalendarRange,
  CalendarSaved,
  CalendarSettings,
  JournalDayMark,
  BookFormat,
  BookGoal,
  BookImported,
  BookLibrary,
  BookView,
  ChapterDoc,
  ChapterSaved,
  ChapterStatus,
  DocNode,
  NoteKind,
  ShareEvent,
  ShareNearby,
  ShareRole,
  ShareStatus,
  VersionInfo,
  DojoRecorded,
  DojoSession,
  DojoStatus,
  OwnText,
  JournalEntry,
  JournalEntryInput,
  JournalImported,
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
  Cheat,
  TermsStatus,
  CheatInput,
  Patch,
  PatchState,
  Creature,
  CreatureList,
  CreaturePicture,
  CreatureState,
  PokemonCatalog,
  PokemonEdit,
  PokemonSave,
  RetroStatus,
  GameSaves,
  GameId,
  GameStatus,
  Controller,
  RemotePlayStatus,
  StickTest,
  BanRequest,
  BanView,
  EntryList,
  EntryView,
  GameOverview,
  LibraryAction,
  LibrarySide,
  PlayerView,
  RobloxActionResult,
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
  RouteReport,
  VpnStatus,
  PhoneProgress,
  PhoneReport,
  PhoneStatus,
  ReportKind,
  CleanupRequest,
  CleanupResult,
  CleanupScan,
  OptimizePlan,
  OptimizeRequest,
  OptimizeResult,
  RunningApp,
  DiskProgress,
  DiskReport,
  FixRequest,
  ScanReport,
  ShortcutId,
  BoxPickWhat,
  BoxView,
  ClickerAll,
  ClickRect,
  SpinPeek,
  ClickerSettings,
  ClickerStatus,
  ClickMacro,
  ClickMacroSummary,
  ClickPoint,
  Rgb,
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
  if (!isDesktop) throw new Error("The preview can't open other apps or pages. In the desktop app this opens it for you.");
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

/** Deletes every copy kept for undo; returns the bytes freed. */
export const freeHeldSpace = (): Promise<number> => (isDesktop ? call("free_held_space") : demo().then((d) => d.freeHeldSpace()));

export const runningApps = (): Promise<RunningApp[]> => (isDesktop ? call("running_apps") : demo().then((d) => d.runningApps()));

/** Scans and builds the "Optimize everything" plan. Changes nothing. */
export const optimizePlan = (): Promise<OptimizePlan> => (isDesktop ? call("optimize_plan") : demo().then((d) => d.optimizePlan()));

export const runOptimize = (request: OptimizeRequest): Promise<OptimizeResult> =>
  isDesktop ? call("run_optimize", { request }) : demo().then((d) => d.runOptimize(request));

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

/** Where the lag starts on the way to `target` (a host or IPv4 address; empty = Cloudflare). */
export const routeCheck = (target: string): Promise<RouteReport> =>
  isDesktop ? call("route_check", { target: target.trim() || null }) : demo().then((d) => d.routeCheck(target));

export const vpnStatus = (): Promise<VpnStatus> => (isDesktop ? call("vpn_status") : demo().then((d) => d.vpnStatus()));

/** Connects or disconnects one of Windows' own VPN connections; logged in Changes. */
export const vpnSwitch = (name: string, on: boolean): Promise<ChangeRecord> =>
  isDesktop ? call("vpn_switch", { name, on }) : demo().then((d) => d.vpnSwitch(name, on));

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

// ---------------------------------------------------------------- Ask Kakusei

export const askStatus = (): Promise<AskStatus> => (isDesktop ? call("ask_status") : demo().then((d) => d.askStatus()));

/** Checks the key with Anthropic, then saves it encrypted on this PC. */
export const askSetKey = (key: string): Promise<void> =>
  isDesktop ? call("ask_set_key", { key }) : demo().then((d) => d.askSetKey(key));

export const askRemoveKey = (): Promise<void> => (isDesktop ? call("ask_remove_key") : demo().then((d) => d.askRemoveKey()));

export async function askSend(question: string, effort: Effort, onEvent: (e: AskEvent) => void): Promise<AskResult> {
  if (!isDesktop) return demo().then((d) => d.askSend(question, effort, onEvent));
  const channel = new Channel<AskEvent>();
  channel.onmessage = onEvent;
  return call("ask_send", { question, effort, onEvent: channel });
}

export const askStop = (): Promise<void> => (isDesktop ? call("ask_stop") : demo().then((d) => d.askStop()));

export const askNewChat = (): Promise<void> => (isDesktop ? call("ask_new_chat") : demo().then((d) => d.askNewChat()));

// ---------------------------------------------------------------- devices

export const devicesStatus = (): Promise<DevicesStatus> =>
  isDesktop ? call("devices_status") : demo().then((d) => d.devicesStatus());

export const devicesNewKey = (): Promise<string> => (isDesktop ? call("devices_new_key") : demo().then((d) => d.devicesNewKey()));

export const devicesEnroll = (request: EnrollRequest): Promise<DevicesStatus> =>
  isDesktop ? call("devices_enroll", { request }) : demo().then((d) => d.devicesEnroll(request));

export const devicesUpdate = (update: SettingsUpdate): Promise<DevicesStatus> =>
  isDesktop ? call("devices_update", { update }) : demo().then((d) => d.devicesUpdate(update));

export const devicesRepairTask = (): Promise<DevicesStatus> =>
  isDesktop ? call("devices_repair_task") : demo().then((d) => d.devicesStatus());

export const devicesCheckin = (): Promise<DeviceReport> =>
  isDesktop ? call("devices_checkin") : demo().then((d) => d.devicesCheckin());

export const devicesDashboard = (): Promise<Dashboard> =>
  isDesktop ? call("devices_dashboard") : demo().then((d) => d.devicesDashboard());

export const devicesRemove = (id: string): Promise<Dashboard> =>
  isDesktop ? call("devices_remove", { id }) : demo().then((d) => d.devicesRemove(id));

export const devicesChangeKey = (): Promise<string> =>
  isDesktop ? call("devices_change_key") : demo().then((d) => d.devicesNewKey());

export const devicesRevealKey = (): Promise<string> =>
  isDesktop ? call("devices_reveal_key") : demo().then((d) => d.devicesRevealKey());

export const devicesOpenMap = (id: string): Promise<void> =>
  isDesktop ? call("devices_open_map", { id }) : demo().then((d) => d.devicesOpenMap(id));

export const devicesLeave = (): Promise<DevicesStatus> => (isDesktop ? call("devices_leave") : demo().then((d) => d.devicesLeave()));

// ---------------------------------------------------------------- admin

export const adminOverview = (): Promise<AdminOverview> =>
  isDesktop ? call("admin_overview") : demo().then((d) => d.adminOverview());

export const adminProblems = (days: number): Promise<ProblemsReport> =>
  isDesktop ? call("admin_problems", { days }) : demo().then((d) => d.adminProblems());

export const adminApps = (): Promise<InstalledApp[]> => (isDesktop ? call("admin_apps") : demo().then((d) => d.adminApps()));

export const adminSecurity = (): Promise<SecurityReport> =>
  isDesktop ? call("admin_security") : demo().then((d) => d.adminSecurity());

/** Admin mode: does this copy have the owner's admin password built in. */
export const adminOwner = (): Promise<OwnerStatus> => (isDesktop ? call("admin_owner") : demo().then((d) => d.adminOwner()));

/** Checks the owner's admin password without changing anything. */
export const adminUnlock = (password: string): Promise<void> =>
  isDesktop ? call("admin_unlock", { password }) : demo().then((d) => d.adminUnlock(password));

/** Makes an owner code for a new admin password (for the owner's GitHub secret). Nothing is kept. */
export const adminMakeOwnerCode = (password: string): Promise<string> =>
  isDesktop ? call("admin_make_owner_code", { password }) : demo().then((d) => d.adminMakeOwnerCode(password));

// ---------------------------------------------------------------- roblox

export const robloxStatus = (): Promise<RobloxStatus> => (isDesktop ? call("roblox_status") : demo().then((d) => d.robloxStatus()));

export const robloxLink = (input: string): Promise<RobloxStatus> =>
  isDesktop ? call("roblox_link", { input }) : demo().then((d) => d.robloxLink(input));

export const robloxUnlink = (): Promise<RobloxStatus> => (isDesktop ? call("roblox_unlink") : demo().then((d) => d.robloxUnlink()));

export const robloxSetKey = (key: string): Promise<RobloxStatus> =>
  isDesktop ? call("roblox_set_key", { key }) : demo().then((d) => d.robloxSetKey(key));

export const robloxRemoveKey = (): Promise<RobloxStatus> =>
  isDesktop ? call("roblox_remove_key") : demo().then((d) => d.robloxRemoveKey());

export const robloxRecheck = (): Promise<RobloxStatus> => (isDesktop ? call("roblox_recheck") : demo().then((d) => d.robloxStatus()));

export const robloxOverview = (): Promise<GameOverview> =>
  isDesktop ? call("roblox_overview") : demo().then((d) => d.robloxOverview());

export const robloxFindPlayer = (query: string): Promise<PlayerView> =>
  isDesktop ? call("roblox_find_player", { query }) : demo().then((d) => d.robloxFindPlayer(query));

export const robloxBans = (): Promise<BanView[]> => (isDesktop ? call("roblox_bans") : demo().then((d) => d.robloxBans()));

export const robloxBan = (request: BanRequest): Promise<RobloxActionResult> =>
  isDesktop ? call("roblox_ban", { request }) : demo().then((d) => d.robloxBan(request));

export const robloxUnban = (userId: number): Promise<RobloxActionResult> =>
  isDesktop ? call("roblox_unban", { userId }) : demo().then((d) => d.robloxUnban(userId));

export const robloxKick = (userId: number, reason: string): Promise<RobloxActionResult> =>
  isDesktop ? call("roblox_kick", { userId, reason }) : demo().then((d) => d.robloxKick(userId, reason));

export const robloxAnnounce = (text: string): Promise<RobloxActionResult> =>
  isDesktop ? call("roblox_announce", { text }) : demo().then((d) => d.robloxAnnounce(text));

export const robloxRestartServers = (): Promise<RobloxActionResult> =>
  isDesktop ? call("roblox_restart_servers") : demo().then((d) => d.robloxRestartServers());

export const robloxDataStores = (): Promise<string[]> =>
  isDesktop ? call("roblox_data_stores") : demo().then((d) => d.robloxDataStores());

export const robloxEntries = (store: string, prefix: string): Promise<EntryList> =>
  isDesktop ? call("roblox_entries", { store, prefix }) : demo().then((d) => d.robloxEntries(store, prefix));

export const robloxEntry = (store: string, id: string): Promise<EntryView> =>
  isDesktop ? call("roblox_entry", { store, id }) : demo().then((d) => d.robloxEntry(store, id));

export const robloxSaveEntry = (store: string, id: string, valueJson: string, etag: string | null): Promise<SavedEntry> =>
  isDesktop
    ? call("roblox_save_entry", { store, id, valueJson, etag })
    : demo().then((d) => d.robloxSaveEntry(store, id, valueJson, etag));

/** Opens Windows' folder picker; null when cancelled. */
export const robloxPickProject = (): Promise<RobloxStatus | null> =>
  isDesktop ? call("roblox_pick_project") : demo().then((d) => d.robloxChooseProject("SkyRush"));

export const robloxChooseProject = (path: string): Promise<RobloxStatus> =>
  isDesktop ? call("roblox_choose_project", { path }) : demo().then((d) => d.robloxChooseProject(path));

export const robloxInstallLibrary = (): Promise<LibraryAction> =>
  isDesktop ? call("roblox_install_library") : demo().then((d) => d.robloxInstallLibrary());

export const robloxUninstallLibrary = (): Promise<LibraryAction> =>
  isDesktop ? call("roblox_uninstall_library") : demo().then((d) => d.robloxUninstallLibrary());

export const robloxLibrarySource = (side: LibrarySide, name: string): Promise<string> =>
  isDesktop ? call("roblox_library_source", { side, name }) : demo().then((d) => d.robloxLibrarySource(side, name));

// ---------------------------------------------------------------- diagnostics

/** Opens the diagnostics form on Kakusei's GitHub page with `title` filled in.
 *  The report itself goes through the clipboard: the user pastes it and
 *  presses Submit on GitHub. The browser preview opens nothing (sample data). */
export const sendDiagnostics = (title: string): Promise<void> =>
  isDesktop ? call("send_diagnostics", { title }) : demo().then((d) => d.sendDiagnostics(title));

// ---------------------------------------------------------------- playstation

export const psControllers = (): Promise<Controller[]> => (isDesktop ? call("ps_controllers") : demo().then((d) => d.psControllers()));

/** Listens to a controller for 3 seconds while nobody touches it. Read-only. */
export const psStickTest = (index: number): Promise<StickTest> =>
  isDesktop ? call("ps_stick_test", { index }) : demo().then((d) => d.psStickTest(index));

export const psRemotePlay = (): Promise<RemotePlayStatus> => (isDesktop ? call("ps_remote_play") : demo().then((d) => d.psRemotePlay()));

/** Opens Sony's PS Remote Play app. The browser preview opens nothing. */
export const psOpenRemotePlay = (): Promise<void> =>
  isDesktop ? call("ps_open_remote_play") : demo().then((d) => d.psOpenRemotePlay());

// ---------------------------------------------------------------- game settings

/** Fortnite's and Roblox's settings next to what the sources recommend. Read-only. */
export const gameSettings = (): Promise<GameStatus[]> => (isDesktop ? call("game_settings") : demo().then((d) => d.gameSettings()));

/** Changes the ticked settings in the game's own file, only while it's closed.
 *  Logged in Changes with the old values for undo. */
export const gameSettingsApply = (game: GameId, ids: string[]): Promise<ChangeRecord> =>
  isDesktop ? call("game_settings_apply", { game, ids }) : demo().then((d) => d.gameSettingsApply(game, ids));

// ---------------------------------------------------------------- retro games

export const retroStatus = (): Promise<RetroStatus> => (isDesktop ? call("retro_status") : demo().then((d) => d.retroStatus()));

/** Windows' own folder picker; null when cancelled. */
export const retroPickLibrary = (): Promise<RetroStatus | null> =>
  isDesktop ? call("retro_pick_library") : demo().then((d) => d.retroPickLibrary());

export const retroForgetLibrary = (): Promise<RetroStatus> =>
  isDesktop ? call("retro_forget_library") : demo().then((d) => d.retroForgetLibrary());

/** Windows' own file picker for an emulator's program; null when cancelled
 *  (and in the browser preview, which has no file picker). */
export const retroAddEmulator = (): Promise<{ status: RetroStatus; message: string } | null> =>
  isDesktop ? call("retro_add_emulator") : demo().then((d) => d.retroAddEmulator());

/** Starts a game from the games folder; returns what started ("uCity in mGBA").
 *  The browser preview starts nothing. */
export const retroPlay = (id: string): Promise<string> => (isDesktop ? call("retro_play", { id }) : demo().then((d) => d.retroPlay(id)));

export const retroOpenGbStudio = (): Promise<void> =>
  isDesktop ? call("retro_open_gb_studio") : demo().then((d) => d.retroOpenGbStudio());

/** Plays a game in Kakusei's own window (with its cheats). Returns what started. */
export const retroPlayWindow = (id: string): Promise<string> =>
  isDesktop ? call("retro_play_window", { id }) : demo().then((d) => d.retroPlayWindow(id));

/** Which Terms of Use and Privacy notice were agreed to on this PC. */
export const termsStatus = (): Promise<TermsStatus> => (isDesktop ? call("terms_status") : demo().then((d) => d.termsStatus()));

/** Agrees to the terms at `version` (the one shown). */
export const termsAgree = (version: number): Promise<TermsStatus> =>
  isDesktop ? call("terms_agree", { version }) : demo().then((d) => d.termsAgree(version));

/** Closes Kakusei. The preview can't close itself, so it says so. */
export const quitApp = (): Promise<void> => (isDesktop ? call("quit_app") : Promise.reject(new Error("The preview can't close itself. In the app this closes Kakusei.")));

/** Titles of the games open in Kakusei's game window right now. */
/** A newer version the update banner can offer: what the updater plugin returns, or the preview's pretend one. */
export type AppUpdate = Pick<Update, "version" | "downloadAndInstall">;

/**
 * A newer, correctly signed version on GitHub Releases, if there is one. The
 * preview has none, unless it's opened with ?update (or ?update=game, with a
 * game open in the window) to show the update banner.
 */
export const checkForUpdate = (): Promise<AppUpdate | null> => (isDesktop ? check() : demo().then((d) => d.checkForUpdate()));

export const retroOpenGames = (): Promise<string[]> =>
  isDesktop ? call("retro_open_games") : demo().then((d) => d.retroOpenGames());

/** A libretro core file the user already has, for Kakusei's window. Null = no file picked. */
export const retroAddCore = (): Promise<{ status: RetroStatus; message: string } | null> =>
  isDesktop ? call("retro_add_core") : demo().then((d) => d.retroAddCore());

/** A game's cheats. Needs the admin password. */
export const retroCheats = (password: string, id: string): Promise<Cheat[]> =>
  isDesktop ? call("retro_cheats", { password, id }) : demo().then((d) => d.retroCheats(password, id));

/** Replaces a game's cheats. Needs the admin password. */
export const retroSetCheats = (password: string, id: string, cheats: CheatInput[]): Promise<Cheat[]> =>
  isDesktop ? call("retro_set_cheats", { password, id, cheats }) : demo().then((d) => d.retroSetCheats(password, id, cheats));

/** A game's patches. Needs the admin password. */
export const retroPatches = (password: string, id: string): Promise<Patch[]> =>
  isDesktop ? call("retro_patches", { password, id }) : demo().then((d) => d.retroPatches(password, id));

/** Adds a patch file the user picks. Null = no file picked. */
export const retroAddPatch = (password: string, id: string): Promise<Patch[] | null> =>
  isDesktop ? call("retro_add_patch", { password, id }) : demo().then((d) => d.retroAddPatch(password, id));

/** Orders, turns on or off, and removes (left out) a game's patches. */
export const retroSetPatches = (password: string, id: string, patches: PatchState[]): Promise<Patch[]> =>
  isDesktop ? call("retro_set_patches", { password, id, patches }) : demo().then((d) => d.retroSetPatches(password, id, patches));

// ---------------------------------------------------------------- Creature maker

/** A Pokémon game's creatures, and what the maker's pickers offer. Needs the admin password. */
export const retroCreatures = (password: string, id: string): Promise<CreatureList> =>
  isDesktop ? call("retro_creatures", { password, id }) : demo().then((d) => d.retroCreatures(password, id));

/** Adds a creature (empty id) or changes one. */
export const retroSaveCreature = (password: string, id: string, creature: Creature): Promise<Creature[]> =>
  isDesktop ? call("retro_save_creature", { password, id, creature }) : demo().then((d) => d.retroSaveCreature(password, id, creature));

/** Turns a game's creatures on or off, and removes (left out) the others. */
export const retroSetCreatures = (password: string, id: string, creatures: CreatureState[]): Promise<Creature[]> =>
  isDesktop ? call("retro_set_creatures", { password, id, creatures }) : demo().then((d) => d.retroSetCreatures(password, id, creatures));

/** A 64×64 picture the user picks. Null = no file picked. */
export const retroCreaturePicture = (password: string): Promise<CreaturePicture | null> =>
  isDesktop ? call("retro_creature_picture", { password }) : demo().then((d) => d.retroCreaturePicture(password));

// ---------------------------------------------------------------- Pokémon saves

/** The party in a Pokémon game's save. Only reads. */
export const pokemonSave = (id: string): Promise<PokemonSave> =>
  isDesktop ? call("pokemon_save", { id }) : demo().then((d) => d.pokemonSave(id));

export const pokemonCatalog = (id: string): Promise<PokemonCatalog> =>
  isDesktop ? call("pokemon_catalog", { id }) : demo().then((d) => d.pokemonCatalog(id));

/** Changes one party Pokémon. Needs the admin password; undoable in Changes. */
export const pokemonEdit = (password: string, id: string, slot: number, edit: PokemonEdit): Promise<PokemonSave> =>
  isDesktop ? call("pokemon_edit", { password, id, slot, edit }) : demo().then((d) => d.pokemonEdit(password, id, slot, edit));

/** Adds a Pokémon to the party. Needs the admin password; undoable in Changes. */
export const pokemonAdd = (password: string, id: string, edit: PokemonEdit): Promise<PokemonSave> =>
  isDesktop ? call("pokemon_add", { password, id, edit }) : demo().then((d) => d.pokemonAdd(password, id, edit));

/** Replaces the save with a file the user picks. Null = no file picked. */
export const pokemonImport = (password: string, id: string): Promise<PokemonSave | null> =>
  isDesktop ? call("pokemon_import", { password, id }) : demo().then((d) => d.pokemonImport(password, id));

/** Saves a copy of the save where the user picks. Null = cancelled. */
export const pokemonExport = (id: string, name: string): Promise<string | null> =>
  isDesktop ? call("pokemon_export", { id, name }) : demo().then((d) => d.pokemonExport(id, name));

// ---------------------------------------------------------------- built-in emulator and save backups

/** Turns Kakusei's built-in emulator on or off. Needs the admin password; logged in Changes. */
export const retroBuiltinSet = (password: string, on: boolean, ownGames: boolean): Promise<RetroStatus> =>
  isDesktop ? call("retro_builtin_set", { password, on, ownGames }) : demo().then((d) => d.retroBuiltinSet(password, on, ownGames));

/** A game's saves and the backups Kakusei keeps of them. Only reads. */
export const retroSaves = (id: string): Promise<GameSaves> => (isDesktop ? call("retro_saves", { id }) : demo().then((d) => d.retroSaves(id)));

/** Backs up a game's saves now. */
export const retroBackUp = (id: string): Promise<{ saves: GameSaves; message: string }> =>
  isDesktop ? call("retro_back_up", { id }) : demo().then((d) => d.retroBackUp(id));

/** Backs up every game's save in the games folder. */
export const retroBackUpAll = (): Promise<string> => (isDesktop ? call("retro_back_up_all") : demo().then((d) => d.retroBackUpAll()));

/** Puts a backup back as the game's save. Undoable in Changes. */
export const retroRestoreSave = (id: string, key: string, version: string): Promise<{ saves: GameSaves; message: string }> =>
  isDesktop ? call("retro_restore_save", { id, key, version }) : demo().then((d) => d.retroRestoreSave(id, key, version));

/** Keeps a backup for good (optionally named), or stops keeping it. */
export const retroKeepBackup = (id: string, key: string, version: string, kept: boolean, name: string | null): Promise<{ saves: GameSaves; message: string }> =>
  isDesktop ? call("retro_keep_backup", { id, key, version, kept, name }) : demo().then((d) => d.retroKeepBackup(id, key, version, kept, name));

/** Saves a copy of a backup where the user picks. Null = cancelled. */
export const retroExportBackup = (id: string, key: string, version: string, name: string): Promise<string | null> =>
  isDesktop ? call("retro_export_backup", { id, key, version, name }) : demo().then((d) => d.retroExportBackup(id, key, version, name));

// ---------------------------------------------------------------- looks

export const looksStatus = (): Promise<LooksStatus> => (isDesktop ? call("looks_status") : demo().then((d) => d.looksStatus()));
export const looksSave = (look: Look): Promise<LooksStatus> => (isDesktop ? call("looks_save", { look }) : demo().then((d) => d.looksSave(look)));
export const looksReset = (): Promise<LooksStatus> => (isDesktop ? call("looks_reset") : demo().then((d) => d.looksReset()));
/** Windows' own file picker for a picture or video; null when nothing was picked. */
export const looksPickWallpaper = (): Promise<LooksStatus | null> =>
  isDesktop ? call("looks_pick_wallpaper") : demo().then((d) => d.looksPickWallpaper());
export const looksUseRecent = (file: string): Promise<LooksStatus> =>
  isDesktop ? call("looks_use_recent", { file }) : demo().then((d) => d.looksUseRecent(file));
/** Saves the look to a file the user picks; the file's name, or null when cancelled. */
export const looksExport = (name: string): Promise<string | null> => (isDesktop ? call("looks_export", { name }) : demo().then((d) => d.looksExport(name)));
export const looksImport = (): Promise<{ status: LooksStatus; name: string } | null> =>
  isDesktop ? call("looks_import") : demo().then((d) => d.looksImport());
/** The address the page loads a wallpaper from: Kakusei's looks folder in the app, the picture itself in the preview. */
export const wallpaperUrl = (path: string): string => (isDesktop ? convertFileSrc(path) : path);

// ---------------------------------------------------------------- music

export const musicStatus = (): Promise<MusicStatus> => (isDesktop ? call("music_status") : demo().then((d) => d.musicStatus()));
/** Asks for a music folder and reads it; null if the user cancelled. */
export const musicAddFolder = (): Promise<MusicStatus | null> => (isDesktop ? call("music_add_folder") : demo().then((d) => d.musicAddFolder()));
export const musicRemoveFolder = (path: string): Promise<MusicStatus> =>
  isDesktop ? call("music_remove_folder", { path }) : demo().then((d) => d.musicRemoveFolder(path));
export const musicRescan = (): Promise<MusicStatus> => (isDesktop ? call("music_rescan") : demo().then((d) => d.musicRescan()));
export const musicPlaylistCreate = (name: string, tracks: string[]): Promise<{ status: MusicStatus; id: string }> =>
  isDesktop ? call("music_playlist_create", { name, tracks }) : demo().then((d) => d.musicPlaylistCreate(name, tracks));
export const musicPlaylistRename = (id: string, name: string): Promise<MusicStatus> =>
  isDesktop ? call("music_playlist_rename", { id, name }) : demo().then((d) => d.musicPlaylistRename(id, name));
export const musicPlaylistSet = (id: string, tracks: string[]): Promise<MusicStatus> =>
  isDesktop ? call("music_playlist_set", { id, tracks }) : demo().then((d) => d.musicPlaylistSet(id, tracks));
export const musicPlaylistDelete = (id: string): Promise<MusicStatus> =>
  isDesktop ? call("music_playlist_delete", { id }) : demo().then((d) => d.musicPlaylistDelete(id));
/** Saves a playlist as an .m3u8 file; its name, or null if cancelled. */
export const musicExportPlaylist = (id: string, name: string): Promise<string | null> =>
  isDesktop ? call("music_export_playlist", { id, name }) : demo().then((d) => d.musicExportPlaylist(id, name));
export const musicImportPlaylist = (): Promise<{ status: MusicStatus; name: string; missing: number } | null> =>
  isDesktop ? call("music_import_playlist") : demo().then((d) => d.musicImportPlaylist());
/** Tells game windows the song, for their Music menu. */
export const musicNow = (title: string | null, playing: boolean): Promise<void> =>
  isDesktop ? call("music_now", { title, playing }) : Promise.resolve();
/** Play/pause, next and previous picked in a game window's Music menu. */
export async function onMusicCommand(f: (cmd: "play-pause" | "next" | "previous") => void): Promise<() => void> {
  if (!isDesktop) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<"play-pause" | "next" | "previous">("music-command", (e) => f(e.payload));
}
/** The address the page plays a song from. */
export const trackUrl = (path: string): string => (isDesktop ? convertFileSrc(path) : path);

// ---------------------------------------------------------------- spotify

export const spotifyStatus = (): Promise<SpotifyStatus> => (isDesktop ? call("spotify_status") : demo().then((d) => d.spotifyStatus()));
export const spotifySetClientId = (id: string): Promise<SpotifyStatus> =>
  isDesktop ? call("spotify_set_client_id", { id }) : demo().then((d) => d.spotifySetClientId(id));
/** Opens Spotify's sign-in page in the browser and waits for it (up to 5 minutes). */
export const spotifyConnect = (): Promise<SpotifyStatus> => (isDesktop ? call("spotify_connect") : demo().then((d) => d.spotifyConnect()));
export const spotifyDisconnect = (): Promise<SpotifyStatus> => (isDesktop ? call("spotify_disconnect") : demo().then((d) => d.spotifyDisconnect()));
export const spotifyPlaylists = (): Promise<SpotifyPlaylist[]> => (isDesktop ? call("spotify_playlists") : demo().then((d) => d.spotifyPlaylists()));
export const spotifyPlaylistTracks = (id: string): Promise<SpotifyTrack[]> =>
  isDesktop ? call("spotify_playlist_tracks", { id }) : demo().then((d) => d.spotifyPlaylistTracks(id));
export const spotifySearch = (q: string): Promise<SpotifyTrack[]> => (isDesktop ? call("spotify_search", { q }) : demo().then((d) => d.spotifySearch(q)));
export const spotifyCreatePlaylist = (name: string): Promise<SpotifyPlaylist> =>
  isDesktop ? call("spotify_create_playlist", { name }) : demo().then((d) => d.spotifyCreatePlaylist(name));
export const spotifyAddTracks = (playlist: string, uris: string[]): Promise<void> =>
  isDesktop ? call("spotify_add_tracks", { playlist, uris }) : demo().then((d) => d.spotifyAddTracks(playlist, uris));
export const spotifyRemoveTrack = (playlist: string, uri: string): Promise<void> =>
  isDesktop ? call("spotify_remove_track", { playlist, uri }) : demo().then((d) => d.spotifyRemoveTrack(playlist, uri));
export const spotifyNow = (): Promise<SpotifyNow> => (isDesktop ? call("spotify_now") : demo().then((d) => d.spotifyNow()));
export const spotifyControl = (control: SpotifyControl): Promise<SpotifyNow> =>
  isDesktop ? call("spotify_control", { control }) : demo().then((d) => d.spotifyControl(control));
export const spotifyOpenPlaylist = (id: string): Promise<void> =>
  isDesktop ? call("spotify_open_playlist", { id }) : demo().then((d) => d.spotifyOpenPlaylist(id));

// ---------------------------------------------------------------- journal

export const journalStatus = (): Promise<JournalStatus> => (isDesktop ? call("journal_status") : demo().then((d) => d.journalStatus()));
export const journalSetUp = (password: string): Promise<JournalSetUp> =>
  isDesktop ? call("journal_set_up", { password }) : demo().then((d) => d.journalSetUp(password));
export const journalUnlock = (password: string): Promise<JournalView> =>
  isDesktop ? call("journal_unlock", { password }) : demo().then((d) => d.journalUnlock(password));
export const journalRecover = (recoveryKey: string, newPassword: string): Promise<JournalView> =>
  isDesktop ? call("journal_recover", { recoveryKey, newPassword }) : demo().then((d) => d.journalRecover(recoveryKey, newPassword));
export const journalLock = (): Promise<void> => (isDesktop ? call("journal_lock") : demo().then((d) => d.journalLock()));
export const journalTouch = (): Promise<void> => (isDesktop ? call("journal_touch") : demo().then((d) => d.journalTouch()));
export const journalView = (): Promise<JournalView> => (isDesktop ? call("journal_view") : demo().then((d) => d.journalView()));
export const journalSave = (entry: JournalEntryInput): Promise<JournalEntry> =>
  isDesktop ? call("journal_save", { entry }) : demo().then((d) => d.journalSave(entry));
export const journalDelete = (id: string): Promise<JournalView> => (isDesktop ? call("journal_delete", { id }) : demo().then((d) => d.journalDelete(id)));
export const journalRestore = (id: string): Promise<JournalView> => (isDesktop ? call("journal_restore", { id }) : demo().then((d) => d.journalRestore(id)));
export const journalPurge = (id: string): Promise<JournalView> => (isDesktop ? call("journal_purge", { id }) : demo().then((d) => d.journalPurge(id)));
export const journalEmptyTrash = (): Promise<JournalView> => (isDesktop ? call("journal_empty_trash") : demo().then((d) => d.journalEmptyTrash()));
export const journalSetSettings = (settings: JournalSettings): Promise<JournalView> =>
  isDesktop ? call("journal_settings", { settings }) : demo().then((d) => d.journalSetSettings(settings));
export const journalChangePassword = (old: string, next: string): Promise<JournalView> =>
  isDesktop ? call("journal_change_password", { old, new: next }) : demo().then((d) => d.journalChangePassword(old, next));
export const journalNewRecoveryKey = (): Promise<string> => (isDesktop ? call("journal_new_recovery_key") : demo().then((d) => d.journalNewRecoveryKey()));
/** Saves an encrypted copy where the user picks. Returns its name, or null if cancelled. */
export const journalExportBackup = (): Promise<string | null> => (isDesktop ? call("journal_export_backup") : demo().then((d) => d.journalExportBackup()));
/** Picks a saved backup to open. Returns its name, or null if cancelled. */
export const journalPickBackup = (): Promise<string | null> => (isDesktop ? call("journal_pick_backup") : demo().then((d) => d.journalPickBackup()));
/** Opens the backup just picked, or an automatic backup by name, with its password or recovery key. */
export const journalImportBackup = (secret: string, automatic: string | null): Promise<JournalImported> =>
  isDesktop ? call("journal_import_backup", { secret, automatic }) : demo().then((d) => d.journalImportBackup(secret, automatic));
/** Saves one entry as a plain-text file. Returns its name, or null if cancelled. */
export const journalExportEntry = (id: string): Promise<string | null> =>
  isDesktop ? call("journal_export_entry", { id }) : demo().then((d) => d.journalExportEntry(id));
export const journalErase = (): Promise<void> => (isDesktop ? call("journal_erase") : demo().then((d) => d.journalErase()));
/** Keeps Kakusei out of screenshots and screen sharing (desktop only; the preview can't). */
export const journalProtect = (on: boolean): Promise<void> => (isDesktop ? call("journal_protect", { on }) : Promise.resolve());
/** Kakusei was minimized and the journal locked itself. */
export async function onJournalLocked(f: () => void): Promise<() => void> {
  if (!isDesktop) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen("journal-locked", () => f());
}

// ---------------------------------------------------------------- Dojo

/** Today on the user's own clock, `YYYY-MM-DD`: the Dojo's days follow it. */
export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export const dojoStatus = (): Promise<DojoStatus> => (isDesktop ? call("dojo_status", { day: localDay() }) : demo().then((d) => d.dojoStatus(localDay())));
export const dojoRecord = (session: Omit<DojoSession, "day">): Promise<DojoRecorded> => {
  const s = { ...session, day: localDay() };
  return isDesktop ? call("dojo_record", { session: s }) : demo().then((d) => d.dojoRecord(s));
};
export const dojoReset = (): Promise<DojoStatus> => (isDesktop ? call("dojo_reset", { day: localDay() }) : demo().then((d) => d.dojoReset(localDay())));
export const dojoTexts = (): Promise<OwnText[]> => (isDesktop ? call("dojo_texts") : demo().then((d) => d.dojoTexts()));
export const dojoSaveText = (id: string | null, title: string, body: string): Promise<OwnText[]> =>
  isDesktop ? call("dojo_save_text", { id, title, body }) : demo().then((d) => d.dojoSaveText(id, title, body));
export const dojoDeleteText = (id: string): Promise<OwnText[]> =>
  isDesktop ? call("dojo_delete_text", { id }) : demo().then((d) => d.dojoDeleteText(id));

// ---------------------------------------------------------------- Kakusei Life

export const lifeLoad = (): Promise<Life | null> => (isDesktop ? call("life_load") : demo().then((d) => d.lifeLoad()));
// Chess (v0.34): the game in progress and the record of finished games.
export const chessLoad = (): Promise<ChessSaved> => (isDesktop ? call("chess_load") : demo().then((d) => d.chessLoad()));
export const chessSaveGame = (game: ChessGame): Promise<void> => (isDesktop ? call("chess_save_game", { game }) : demo().then((d) => d.chessSaveGame(game)));
export const chessClearGame = (): Promise<void> => (isDesktop ? call("chess_clear_game") : demo().then((d) => d.chessClearGame()));
export const chessFinish = (result: ChessFinished): Promise<ChessFinished[]> => (isDesktop ? call("chess_finish", { result }) : demo().then((d) => d.chessFinish(result)));
export const chessClearRecord = (): Promise<void> => (isDesktop ? call("chess_clear_record") : demo().then((d) => d.chessClearRecord()));
export const lifeSave = (life: Life): Promise<void> => (isDesktop ? call("life_save", { life }) : demo().then((d) => d.lifeSave(life)));
export const lifeAbandon = (): Promise<void> => (isDesktop ? call("life_abandon") : demo().then((d) => d.lifeAbandon()));
export const lifeGraveyard = (): Promise<LifeGrave[]> => (isDesktop ? call("life_graveyard") : demo().then((d) => d.lifeGraveyard()));
export const lifeBury = (entry: GraveEntry): Promise<LifeGrave[]> => (isDesktop ? call("life_bury", { entry }) : demo().then((d) => d.lifeBury(entry)));
export const lifeClearGraveyard = (): Promise<void> => (isDesktop ? call("life_clear_graveyard") : demo().then((d) => d.lifeClearGraveyard()));
export const lifeLegacyLoad = (): Promise<unknown | null> => (isDesktop ? call("life_legacy_load") : demo().then((d) => d.lifeLegacyLoad()));
export const lifeLegacySave = (legacy: Legacy): Promise<void> => (isDesktop ? call("life_legacy_save", { legacy }) : demo().then((d) => d.lifeLegacySave(legacy)));
export const lifeLegacyClear = (): Promise<void> => (isDesktop ? call("life_legacy_clear") : demo().then((d) => d.lifeLegacyClear()));
// Since 0.31: lives set aside on the shelf, and a life to a file and back.
export const lifeShelf = (): Promise<ShelfEntry[]> => (isDesktop ? call("life_shelf") : demo().then((d) => d.lifeShelf()));
export const lifeSetAside = (): Promise<ShelfEntry[]> => (isDesktop ? call("life_set_aside") : demo().then((d) => d.lifeSetAside()));
export const lifeTakeUp = (n: number): Promise<Life> => (isDesktop ? call("life_take_up", { n }) : demo().then((d) => d.lifeTakeUp(n)));
export const lifeShelfRemove = (n: number): Promise<ShelfEntry[]> => (isDesktop ? call("life_shelf_remove", { n }) : demo().then((d) => d.lifeShelfRemove(n)));
export const lifeExport = (name: string): Promise<string | null> => (isDesktop ? call("life_export", { name }) : demo().then((d) => d.lifeExport(name)));
export const lifeImport = (): Promise<ShelfEntry[] | null> => (isDesktop ? call("life_import") : demo().then((d) => d.lifeImport()));

// ---------------------------------------------------------------- Books

export const booksLibrary = (): Promise<BookLibrary> => (isDesktop ? call("books_library", { day: localDay() }) : demo().then((d) => d.booksLibrary(localDay())));
export const booksCreate = (title: string, author: string): Promise<BookView> =>
  isDesktop ? call("books_create", { title, author, day: localDay() }) : demo().then((d) => d.booksCreate(title, author, localDay()));
export const booksOpen = (id: string): Promise<BookView> => (isDesktop ? call("books_open", { id, day: localDay() }) : demo().then((d) => d.booksOpen(id, localDay())));
export const booksUpdate = (id: string, title: string, author: string, goal: BookGoal): Promise<BookView> =>
  isDesktop ? call("books_update", { id, title, author, goal, day: localDay() }) : demo().then((d) => d.booksUpdate(id, title, author, goal, localDay()));
export const booksDelete = (id: string): Promise<BookLibrary> => (isDesktop ? call("books_delete", { id, day: localDay() }) : demo().then((d) => d.booksDelete(id, localDay())));
export const booksRestore = (id: string): Promise<BookLibrary> => (isDesktop ? call("books_restore", { id, day: localDay() }) : demo().then((d) => d.booksRestore(id, localDay())));
export const booksPurge = (id: string): Promise<BookLibrary> => (isDesktop ? call("books_purge", { id, day: localDay() }) : demo().then((d) => d.booksPurge(id, localDay())));
export const booksChapter = (id: string, chapter: string): Promise<ChapterDoc> =>
  isDesktop ? call("books_chapter", { id, chapter }) : demo().then((d) => d.booksChapter(id, chapter));
export const booksAddChapter = (id: string, title: string, after: string | null): Promise<{ id: string; book: BookView }> =>
  isDesktop ? call("books_add_chapter", { id, title, after, day: localDay() }) : demo().then((d) => d.booksAddChapter(id, title, after, localDay()));
export const booksSaveChapter = (id: string, chapter: string, content: DocNode): Promise<ChapterSaved> =>
  isDesktop ? call("books_save_chapter", { id, chapter, content, day: localDay() }) : demo().then((d) => d.booksSaveChapter(id, chapter, content, localDay()));
export const booksUpdateChapter = (id: string, chapter: string, title: string, synopsis: string, status: ChapterStatus): Promise<BookView> =>
  isDesktop
    ? call("books_update_chapter", { id, chapter, title, synopsis, status, day: localDay() })
    : demo().then((d) => d.booksUpdateChapter(id, chapter, title, synopsis, status, localDay()));
export const booksMoveChapter = (id: string, chapter: string, to: number): Promise<BookView> =>
  isDesktop ? call("books_move_chapter", { id, chapter, to, day: localDay() }) : demo().then((d) => d.booksMoveChapter(id, chapter, to, localDay()));
export const booksDeleteChapter = (id: string, chapter: string): Promise<BookView> =>
  isDesktop ? call("books_delete_chapter", { id, chapter, day: localDay() }) : demo().then((d) => d.booksDeleteChapter(id, chapter, localDay()));
export const booksRestoreChapter = (id: string, chapter: string): Promise<BookView> =>
  isDesktop ? call("books_restore_chapter", { id, chapter, day: localDay() }) : demo().then((d) => d.booksRestoreChapter(id, chapter, localDay()));
export const booksSaveNote = (id: string, note: string | null, kind: NoteKind, title: string, body: string): Promise<{ id: string; book: BookView }> =>
  isDesktop ? call("books_save_note", { id, note, kind, title, body, day: localDay() }) : demo().then((d) => d.booksSaveNote(id, note, kind, title, body, localDay()));
export const booksDeleteNote = (id: string, note: string): Promise<BookView> =>
  isDesktop ? call("books_delete_note", { id, note, day: localDay() }) : demo().then((d) => d.booksDeleteNote(id, note, localDay()));
export const booksVersions = (id: string, chapter: string): Promise<VersionInfo[]> =>
  isDesktop ? call("books_versions", { id, chapter }) : demo().then((d) => d.booksVersions(id, chapter));
export const booksSaveVersion = (id: string, chapter: string, label: string): Promise<VersionInfo[]> =>
  isDesktop ? call("books_save_version", { id, chapter, label }) : demo().then((d) => d.booksSaveVersion(id, chapter, label));
export const booksVersion = (id: string, chapter: string, at: number): Promise<DocNode> =>
  isDesktop ? call("books_version", { id, chapter, at }) : demo().then((d) => d.booksVersion(id, chapter, at));
export const booksRestoreVersion = (id: string, chapter: string, at: number): Promise<ChapterDoc> =>
  isDesktop ? call("books_restore_version", { id, chapter, at, day: localDay() }) : demo().then((d) => d.booksRestoreVersion(id, chapter, at, localDay()));
/** Saves the book as a file where the user picks. Returns the file's name, or null if cancelled. */
export const booksExport = (id: string, format: BookFormat): Promise<string | null> =>
  isDesktop ? call("books_export", { id, format }) : demo().then((d) => d.booksExport(id, format));
/** Imports a .txt, .md or .docx file, as a new book (no id) or as chapters at the end of one. Null if cancelled. */
/** A new book from a co-written chapter (not counted as today's writing). */
export const booksCreateFrom = (title: string, author: string, content: DocNode): Promise<BookView> =>
  isDesktop ? call("books_create_from", { title, author, content, day: localDay() }) : demo().then((d) => d.booksCreateFrom(title, author, content, localDay()));
export const booksImport = (id: string | null): Promise<BookImported | null> =>
  isDesktop ? call("books_import", { id, day: localDay() }) : demo().then((d) => d.booksImport(id, localDay()));

// ---------------------------------------------------------------- co-writing

export const shareStatus = (): Promise<ShareStatus> => (isDesktop ? call("share_status") : demo().then((d) => d.shareStatus()));
/** Shares the open chapter on this network. Windows may ask to let Kakusei through its firewall. */
export const shareHost = (name: string, title: string): Promise<ShareStatus> =>
  isDesktop ? call("share_host", { name, title }) : demo().then((d) => d.shareHost(name, title));
export const shareJoin = (address: string, code: string, name: string): Promise<ShareStatus> =>
  isDesktop ? call("share_join", { address, code, name }) : demo().then((d) => d.shareJoin(address, code, name));
/** Looks for PCs sharing on this network for a few seconds. */
export const shareNearby = (): Promise<ShareNearby[]> => (isDesktop ? call("share_nearby") : demo().then((d) => d.shareNearby()));
export const shareSetRole = (peer: number, role: ShareRole): Promise<ShareStatus> =>
  isDesktop ? call("share_set_role", { peer, role }) : demo().then((d) => d.shareSetRole(peer, role));
export const shareRemove = (peer: number): Promise<ShareStatus> => (isDesktop ? call("share_remove", { peer }) : demo().then((d) => d.shareRemove(peer)));
/** Editor sync bytes (base64) to one person, or everyone when `to` is null. */
export const shareSend = (data: string, to: number | null): Promise<void> =>
  isDesktop ? call("share_send", { data, to }) : demo().then((d) => d.shareSend(data, to));
export const shareStop = (): Promise<ShareStatus> => (isDesktop ? call("share_stop") : demo().then((d) => d.shareStop()));
export async function onShare(f: (e: ShareEvent) => void): Promise<() => void> {
  if (!isDesktop) return demo().then((d) => d.onShareDemo(f));
  const { listen } = await import("@tauri-apps/api/event");
  return listen<ShareEvent>("share", (e) => f(e.payload));
}

// ---------------------------------------------------------------- calendar

/** The calendar for the days from..=to (YYYY-MM-DD). `journal`: also what the Journal keeps for it, when it's open. */
export const calendarRange = (from: string, to: string, journal = true): Promise<CalendarRange> =>
  isDesktop ? call("calendar_range", { from, to, journal }) : demo().then((d) => d.calendarRange(from, to, journal));
export const calendarEvent = (id: string): Promise<CalendarEventView> => (isDesktop ? call("calendar_event", { id }) : demo().then((d) => d.calendarEvent(id)));
export const calendarSave = (event: CalendarEventInput): Promise<CalendarEventView> =>
  isDesktop ? call("calendar_save", { event }) : demo().then((d) => d.calendarSave(event));
export const calendarDelete = (id: string): Promise<void> => (isDesktop ? call("calendar_delete", { id }) : demo().then((d) => d.calendarDelete(id)));
export const calendarRestore = (id: string): Promise<void> => (isDesktop ? call("calendar_restore", { id }) : demo().then((d) => d.calendarRestore(id)));
/** Deletes from Trash for good: one event, or (null) all of them. */
export const calendarPurge = (id: string | null): Promise<number> => (isDesktop ? call("calendar_purge", { id }) : demo().then((d) => d.calendarPurge(id)));
export const calendarSkip = (id: string, day: string, skip: boolean): Promise<void> =>
  isDesktop ? call("calendar_skip", { id, day, skip }) : demo().then((d) => d.calendarSkip(id, day, skip));
export const calendarTrash = (): Promise<CalendarEventView[]> => (isDesktop ? call("calendar_trash") : demo().then((d) => d.calendarTrash()));
export const calendarSetSettings = (settings: CalendarSettings): Promise<CalendarSettings> =>
  isDesktop ? call("calendar_settings", { settings }) : demo().then((d) => d.calendarSetSettings(settings));
/** Journal entries from this day in earlier years (the Journal must be open). */
export const calendarMemories = (day: string): Promise<JournalDayMark[]> => (isDesktop ? call("calendar_memories", { day }) : demo().then((d) => d.calendarMemories(day)));
export const calendarImport = (): Promise<CalendarImported | null> => (isDesktop ? call("calendar_import") : demo().then((d) => d.calendarImport()));
export const calendarExport = (): Promise<CalendarSaved | null> => (isDesktop ? call("calendar_export") : demo().then((d) => d.calendarExport()));
/** A reminder as a Windows notification (the browser preview shows none). */
export const calendarNotify = (title: string, body: string): Promise<void> => (isDesktop ? call("calendar_notify", { title, body }) : Promise.resolve());

// ---------------------------------------------------------------- your data

export const yourData = (): Promise<YourData> => (isDesktop ? call("your_data") : demo().then((d) => d.yourData()));
export const yourDataShow = (): Promise<void> =>
  isDesktop ? call("your_data_show") : Promise.reject(new Error("The preview has no folder to show. In the desktop app this opens it in Explorer."));
export const yourDataDelete = (confirm: string): Promise<DataDeleted> =>
  isDesktop ? call("your_data_delete", { confirm }) : demo().then((d) => d.yourDataDelete(confirm));
/** After deleting: the app quits; the preview starts over. */
export const yourDataQuit = (): Promise<void> => (isDesktop ? call("your_data_quit") : Promise.resolve(location.reload()));

// ---------------------------------------------------------------- auto clicker (v0.35)

export const clickerLoad = (): Promise<ClickerAll> => (isDesktop ? call("clicker_load") : demo().then((d) => d.clickerLoad()));
export const clickerStatus = (): Promise<ClickerStatus> => (isDesktop ? call("clicker_status") : demo().then((d) => d.clickerStatus()));
/** Turns the hotkeys and Roblox stay-awake on as saved; returns hotkey problems. */
export const clickerWake = (): Promise<string[]> => (isDesktop ? call("clicker_wake") : Promise.resolve([]));
export const clickerSaveSettings = (settings: ClickerSettings): Promise<ClickerAll> =>
  isDesktop ? call("clicker_save_settings", { settings }) : demo().then((d) => d.clickerSaveSettings(settings));
export const clickerClick = (): Promise<ClickerStatus> => (isDesktop ? call("clicker_click") : demo().then((d) => d.clickerClick()));
export const clickerRecord = (): Promise<ClickerStatus> => (isDesktop ? call("clicker_record") : demo().then((d) => d.clickerRecord()));
/** Plays a recording (the chosen one when none is given). */
export const clickerPlay = (id?: string): Promise<ClickerStatus> => (isDesktop ? call("clicker_play", { id: id ?? null }) : demo().then((d) => d.clickerPlay(id)));
export const clickerStop = (): Promise<ClickerStatus> => (isDesktop ? call("clicker_stop") : demo().then((d) => d.clickerStop()));
/** Where the mouse is three seconds from now. */
export const clickerPickSpot = (): Promise<ClickPoint> => (isDesktop ? call("clicker_pick_spot") : demo().then((d) => d.clickerPickSpot()));
/** The spot under the mouse `wait` seconds from now, and its colour (a recording's colour wait). */
export const clickerColourSpot = (wait = 5): Promise<{ at: ClickPoint; rgb: Rgb }> =>
  isDesktop ? call("clicker_colour_spot", { wait }) : demo().then((d) => d.clickerColourSpot());
/** Whether a recording's spots follow the window it was made in. */
export const clickerFollow = (id: string, on: boolean): Promise<ClickMacroSummary[]> =>
  isDesktop ? call("clicker_follow", { id, on }) : demo().then((d) => d.clickerFollow(id, on));
export const clickerMacro = (id: string): Promise<ClickMacro> => (isDesktop ? call("clicker_macro", { id }) : demo().then((d) => d.clickerMacro(id)));
export const clickerSaveMacro = (recording: ClickMacro): Promise<ClickMacroSummary[]> =>
  isDesktop ? call("clicker_save_macro", { recording }) : demo().then((d) => d.clickerSaveMacro(recording));
export const clickerRename = (id: string, name: string): Promise<ClickMacroSummary[]> =>
  isDesktop ? call("clicker_rename", { id, name }) : demo().then((d) => d.clickerRename(id, name));
/** Deletes for good: ask first. */
export const clickerDelete = (id: string): Promise<ClickerAll> => (isDesktop ? call("clicker_delete", { id }) : demo().then((d) => d.clickerDelete(id)));
/** Saves a .kakusei-macro file; the file's name, or null if cancelled. */
export const clickerExport = (id: string, name: string): Promise<string | null> =>
  isDesktop ? call("clicker_export", { id, name }) : demo().then((d) => d.clickerExport(id, name));
export const clickerImport = (): Promise<ClickerAll | null> => (isDesktop ? call("clicker_import") : demo().then((d) => d.clickerImport()));
/** Shows or hides the tiny always-on-top bar (the preview has none). */
export const clickerBar = (show: boolean): Promise<void> => (isDesktop ? call("clicker_bar", { show }) : Promise.resolve());
/** Every change in what the clicker is doing, in every window. */
export async function onClicker(f: (s: ClickerStatus) => void): Promise<() => void> {
  if (!isDesktop) return demo().then((d) => d.clickerListen(f));
  const { listen } = await import("@tauri-apps/api/event");
  return listen<ClickerStatus>("clicker", (e) => f(e.payload));
}
/** Starts auto-spin (since 0.35.1). */
export const clickerSpin = (): Promise<ClickerStatus> => (isDesktop ? call("clicker_spin") : demo().then((d) => d.clickerSpin()));
/** What the auto-spin boxes show now: what they read, their colour and a picture. */
export const clickerPeek = (): Promise<SpinPeek> => (isDesktop ? call("clicker_peek") : demo().then((d) => d.clickerPeek()));
/** Opens the see-through window over every screen, to draw a box, click the spin button, or see both. */
export const clickerBoxPick = (what: BoxPickWhat, wait = 0): Promise<void> =>
  isDesktop ? call("clicker_box_pick", { what, wait }) : demo().then((d) => d.clickerBoxPick(what));
/** In the see-through window (since 0.35.2): ready takes the clicks to draw; not ready lets them through to the game. */
export const clickerBoxReady = (ready: boolean): Promise<void> => (isDesktop ? call("clicker_box_ready", { ready }) : Promise.resolve());
/** In the see-through window: the boxes and spot as saved, in its pixels. */
export const clickerBoxView = (): Promise<BoxView> => (isDesktop ? call("clicker_box_view") : demo().then((d) => d.clickerBoxView()));
/** In the see-through window: the box drawn (or spot clicked), or null to let it go. Closes the window. */
export const clickerBoxSet = (what: BoxPickWhat, rect: ClickRect | null): Promise<void> =>
  isDesktop ? call("clicker_box_set", { what, rect }) : demo().then((d) => d.clickerBoxSet(what, rect));
/** When a box was drawn: the clicker as it is now, or what went wrong. */
export async function onClickerPicked(f: (r: { all?: ClickerAll; error?: string }) => void): Promise<() => void> {
  if (!isDesktop) return demo().then((d) => d.clickerPickedListen(f));
  const { listen } = await import("@tauri-apps/api/event");
  return listen<{ all?: ClickerAll; error?: string }>("clicker-picked", (e) => f(e.payload));
}
/** In the see-through window: how many seconds clicks go through to the game first, to bring it up (0 to 15). */
export const boxPickWait = (): number => {
  if (typeof location === "undefined") return 0;
  const n = Number(new URLSearchParams(location.search).get("wait") ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.min(15, Math.round(n))) : 0;
};
/** In the see-through window: what it's for. */
export const boxPickWhat = (): BoxPickWhat | null => {
  if (typeof location === "undefined") return null;
  const w = new URLSearchParams(location.search).get("pick");
  return w === "name" || w === "rarity" || w === "spot" || w === "show" ? w : null;
};
/** True in the tiny bar's window. */
export const inClickBar = (): boolean => {
  if (typeof location !== "undefined" && new URLSearchParams(location.search).has("bar")) return true;
  const w = (window as unknown as { __TAURI_INTERNALS__?: { metadata?: { currentWindow?: { label?: string } } } }).__TAURI_INTERNALS__;
  return w?.metadata?.currentWindow?.label === "clickbar";
};
