mod player;

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use kakusei_core::admin::{self, InstalledApp, Overview, ProblemsReport, SecurityReport};
use kakusei_core::apps::{self, RunningApp};
use kakusei_core::optimize::{self, OptimizeRequest, OptimizeResult, Plan};
use kakusei_core::assistant::{self, tools::KakuseiTools, AskEvent, AskResult, Chat, Effort};
use kakusei_core::changes::{self, ChangeRecord};
use kakusei_core::devices::{self, Dashboard, DeviceReport, DevicesStatus, EnrollRequest, SettingsUpdate};
use kakusei_core::cleanup::{self, CleanupRequest, CleanupResult, CleanupScan};
use kakusei_core::diskmap::{self, AnalysisRoot, DiskProgress, DiskReport};
use kakusei_core::family::{self, history::HistoryResult, FamilySettings, FamilyStatus};
use kakusei_core::fixes::{self, FixRequest};
use kakusei_core::network::{self, trace::RouteReport, vpn::VpnStatus, NetworkReport};
use kakusei_core::phone::checkin::{self, CheckIns};
use kakusei_core::phone::{device, PhoneProgress, PhoneReport, PhoneStatus};
use kakusei_core::reports::{self, ReportKind};
use kakusei_core::roblox::{
    self, library::Side, ActionResult, BanRequest, BanView, EntryList, EntryView, LibraryAction, Overview as GameOverview, PlayerView,
    RobloxStatus,
};
use kakusei_core::secret;
use kakusei_core::{ScanReport, Shortcut};
use tauri::ipc::Channel;
use tauri::{Manager, State};

/// Lets the UI stop a running disk analysis.
#[derive(Default)]
struct AnalyzeState {
    cancel: Arc<AtomicBool>,
}

/// Lets the UI stop counting an iPhone's photos and videos.
#[derive(Default)]
struct PhoneScanState {
    cancel: Arc<AtomicBool>,
}

/// The Ask Kakusei conversation (one at a time) and its Stop button.
#[derive(Default)]
struct AskState {
    chat: tauri::async_runtime::Mutex<Chat>,
    cancel: Arc<AtomicBool>,
}

/// Runs slow or disk-heavy work off the UI thread.
async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("Internal error: {e}"))?
}

/// Full read-only scan (samples CPU for ~1.5 s).
#[tauri::command]
async fn run_scan() -> Result<ScanReport, String> {
    blocking(|| Ok(kakusei_core::scan())).await
}

/// Opens a Windows settings page or driver site from a fixed list.
#[tauri::command]
fn open_shortcut(id: Shortcut) -> Result<(), String> {
    id.open()
}

/// True for the portable Kakusei.exe (run from any folder, no installer).
/// The installer always puts uninstall.exe next to the app.
#[tauri::command]
fn is_portable() -> bool {
    cfg!(windows)
        && std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(|dir| !dir.join("uninstall.exe").exists()))
            .unwrap_or(false)
}

/// Applies one of the fixed set of fixes and logs how to undo it.
#[tauri::command]
async fn apply_fix(request: FixRequest) -> Result<Vec<ChangeRecord>, String> {
    blocking(move || fixes::apply(&request)).await
}

#[tauri::command]
async fn list_changes() -> Result<Vec<ChangeRecord>, String> {
    blocking(changes::list).await
}

/// Undoes a logged change. What to restore is read from the log, not the UI.
#[tauri::command]
async fn undo_change(id: String) -> Result<ChangeRecord, String> {
    blocking(move || changes::undo(&id)).await
}

/// Deletes copies kept for undo whose time is up, then measures what can be cleaned.
#[tauri::command]
async fn cleanup_scan() -> Result<CleanupScan, String> {
    blocking(|| {
        cleanup::purge_expired();
        Ok(cleanup::scan())
    })
    .await
}

/// Cleans the chosen categories. Folders are recomputed here, never taken from the UI.
#[tauri::command]
async fn run_cleanup(request: CleanupRequest) -> Result<CleanupResult, String> {
    blocking(move || cleanup::run(&request)).await
}

/// "Free the space now": deletes every copy kept for undo (the UI asks first).
#[tauri::command]
async fn free_held_space() -> Result<u64, String> {
    blocking(cleanup::free_held).await
}

/// Background apps from Kakusei's fixed list that are running now.
#[tauri::command]
async fn running_apps() -> Result<Vec<RunningApp>, String> {
    blocking(|| Ok(apps::running())).await
}

/// Scans and builds the "Optimize everything" plan. Changes nothing.
#[tauri::command]
async fn optimize_plan() -> Result<Plan, String> {
    blocking(|| Ok(optimize::plan_now())).await
}

/// Applies the chosen plan steps; each is logged and can be undone.
#[tauri::command]
async fn run_optimize(request: OptimizeRequest) -> Result<OptimizeResult, String> {
    blocking(move || optimize::run(&request)).await
}

#[tauri::command]
async fn analysis_roots() -> Result<Vec<AnalysisRoot>, String> {
    blocking(|| Ok(diskmap::analysis_roots())).await
}

/// Read-only size analysis of a folder, streaming progress to the UI.
#[tauri::command]
async fn analyze_disk(
    path: String,
    on_progress: Channel<DiskProgress>,
    state: State<'_, AnalyzeState>,
) -> Result<DiskReport, String> {
    let cancel = state.cancel.clone();
    cancel.store(false, Ordering::Relaxed);
    blocking(move || {
        diskmap::analyze(Path::new(&path), &cancel, &mut |p| {
            let _ = on_progress.send(p.clone());
        })
    })
    .await
}

#[tauri::command]
fn cancel_analyze(state: State<'_, AnalyzeState>) {
    state.cancel.store(true, Ordering::Relaxed);
}

/// Shows a file or folder in Explorer. Never opens or runs it.
#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    diskmap::reveal(Path::new(&path))
}

// ---------------------------------------------------------------- iPhone

/// Is Apple's USB driver installed, and which iPhones are connected?
#[tauri::command]
async fn phone_status() -> Result<PhoneStatus, String> {
    blocking(|| Ok(device::status())).await
}

/// Shows "Trust This Computer?" on the iPhone and waits for the answer.
#[tauri::command]
async fn phone_pair(udid: String) -> Result<(), String> {
    blocking(move || device::pair(&udid)).await
}

/// Removes this PC's pairing with the iPhone.
#[tauri::command]
async fn phone_forget(udid: String) -> Result<(), String> {
    blocking(move || device::forget(&udid)).await
}

/// Read-only check-up of the iPhone, streaming progress to the UI.
#[tauri::command]
async fn phone_scan(
    udid: String,
    include_media: bool,
    on_progress: Channel<PhoneProgress>,
    state: State<'_, PhoneScanState>,
) -> Result<PhoneReport, String> {
    let cancel = state.cancel.clone();
    cancel.store(false, Ordering::Relaxed);
    blocking(move || {
        device::scan(&udid, include_media, &cancel, &mut |p| {
            let _ = on_progress.send(p);
        })
    })
    .await
}

#[tauri::command]
fn phone_cancel_scan(state: State<'_, PhoneScanState>) {
    state.cancel.store(true, Ordering::Relaxed);
}

/// Turns "Show this iPhone when on Wi-Fi" on or off.
#[tauri::command]
async fn phone_set_wifi(udid: String, on: bool) -> Result<(), String> {
    blocking(move || device::set_wifi_sync(&udid, on)).await
}

/// Check-ins the iPhone Shortcut saved to iCloud Drive.
#[tauri::command]
async fn phone_checkins() -> Result<CheckIns, String> {
    blocking(|| Ok(checkin::latest())).await
}

// ---------------------------------------------------------------- network

/// Pings the router and the internet for about 5 seconds.
#[tauri::command]
async fn network_check() -> Result<NetworkReport, String> {
    blocking(|| Ok(network::check())).await
}

/// Where on the way to a server the lag starts (about 3 seconds).
/// `target` is a host name or IPv4 address; none = Cloudflare.
#[tauri::command]
async fn route_check(target: Option<String>) -> Result<RouteReport, String> {
    blocking(move || network::trace::check(target.as_deref())).await
}

/// The VPNs on this PC and how ping compares with and without one.
#[tauri::command]
async fn vpn_status() -> Result<VpnStatus, String> {
    blocking(|| Ok(network::vpn::status())).await
}

/// Connects or disconnects one of Windows' own VPN connections (logged, undoable).
#[tauri::command]
async fn vpn_switch(name: String, on: bool) -> Result<ChangeRecord, String> {
    blocking(move || network::vpn::switch(&name, on)).await
}

// ---------------------------------------------------------------- playstation

/// PlayStation controllers connected to this PC, with their battery.
#[tauri::command]
async fn ps_controllers() -> Result<Vec<kakusei_core::playstation::Controller>, String> {
    blocking(|| Ok(kakusei_core::playstation::controllers())).await
}

/// Listens to a controller for a few seconds to see if a stick drifts (read-only).
#[tauri::command]
async fn ps_stick_test(index: usize) -> Result<kakusei_core::playstation::StickTest, String> {
    blocking(move || kakusei_core::playstation::stick_test(index)).await
}

/// Is this PC ready for PS Remote Play?
#[tauri::command]
async fn ps_remote_play() -> Result<kakusei_core::playstation::RemotePlayStatus, String> {
    blocking(|| Ok(kakusei_core::playstation::remote_play())).await
}

/// Opens Sony's PS Remote Play app (the one Windows lists as installed).
#[tauri::command]
fn ps_open_remote_play() -> Result<(), String> {
    kakusei_core::playstation::open_remote_play()
}

// ---------------------------------------------------------------- game settings

/// Fortnite's and Roblox's settings next to what the sources recommend (read-only).
#[tauri::command]
async fn game_settings() -> Result<Vec<kakusei_core::games::GameStatus>, String> {
    blocking(|| Ok(kakusei_core::games::statuses())).await
}

/// Changes the ticked settings in the game's own file while it's closed (logged, undoable).
#[tauri::command]
async fn game_settings_apply(game: kakusei_core::games::Game, ids: Vec<String>) -> Result<ChangeRecord, String> {
    blocking(move || kakusei_core::games::apply(game, &ids)).await
}

// ---------------------------------------------------------------- retro games

/// Your games folder, the emulators on this PC and GB Studio (read-only).
#[tauri::command]
async fn retro_status() -> Result<kakusei_core::retro::RetroStatus, String> {
    blocking(|| Ok(kakusei_core::retro::status())).await
}

/// Asks for the games folder with Windows' own folder picker.
#[tauri::command]
async fn retro_pick_library(app: tauri::AppHandle) -> Result<Option<kakusei_core::retro::RetroStatus>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Choose the folder with your game files").blocking_pick_folder()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(folder) = picked else { return Ok(None) };
    let path = folder.into_path().map_err(|e| format!("Couldn't use that folder: {e}"))?;
    blocking(move || kakusei_core::retro::choose_library(&path.to_string_lossy())).await.map(Some)
}

/// Forgets the games folder (its files aren't touched).
#[tauri::command]
async fn retro_forget_library() -> Result<kakusei_core::retro::RetroStatus, String> {
    blocking(kakusei_core::retro::forget_library).await
}

#[derive(serde::Serialize)]
struct AddedEmulator {
    status: kakusei_core::retro::RetroStatus,
    message: String,
}

/// Asks for an emulator's program with Windows' own file picker; Kakusei
/// only accepts the emulators it knows.
#[tauri::command]
async fn retro_add_emulator(app: tauri::AppHandle) -> Result<Option<AddedEmulator>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Choose the emulator's program").add_filter("Programs", &["exe"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::retro::add_emulator(&path.to_string_lossy()))
        .await
        .map(|(status, message)| Some(AddedEmulator { status, message }))
}

/// Starts a game from the games folder in the emulator that plays it.
#[tauri::command]
async fn retro_play(id: String) -> Result<String, String> {
    blocking(move || kakusei_core::retro::play(&id)).await
}

#[tauri::command]
fn retro_open_gb_studio() -> Result<(), String> {
    kakusei_core::retro::open_gb_studio()
}

/// Which version of the Terms of Use and Privacy notice was agreed to, and
/// whether Kakusei has to ask before anything else.
#[tauri::command]
fn terms_status() -> kakusei_core::terms::TermsStatus {
    kakusei_core::terms::status()
}

#[tauri::command]
fn terms_agree(version: u32) -> Result<kakusei_core::terms::TermsStatus, String> {
    kakusei_core::terms::agree(version)
}

/// Closes Kakusei (the terms weren't agreed to).
#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

/// The games open in Kakusei's game window right now (by title). An update
/// waits for them: the installer closes every Kakusei window.
#[tauri::command]
async fn retro_open_games() -> Result<Vec<String>, String> {
    blocking(|| Ok(kakusei_core::retro::player::open_games())).await
}

/// Starts a game in Kakusei's own player window (a second Kakusei process).
/// Waits a few seconds so a core that can't start the game can say why.
#[tauri::command]
async fn retro_play_window(app: tauri::AppHandle, id: String) -> Result<String, String> {
    use kakusei_core::retro::player;
    blocking(move || {
        let (ticket, title) = player::prepare(&id)?;
        let exe = std::env::current_exe().map_err(|e| format!("Couldn't start Kakusei's window: {e}"))?;
        // Its standard input and output carry the music player's song one way
        // and its Music menu the other (see `music_now`).
        let mut child = std::process::Command::new(exe)
            .arg("--player")
            .arg(&ticket)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .spawn()
            .map_err(|e| format!("Couldn't start Kakusei's window: {e}"))?;
        connect_music(&app, &mut child);
        let until = std::time::Instant::now() + std::time::Duration::from_secs(4);
        while std::time::Instant::now() < until {
            match child.try_wait() {
                Ok(Some(done)) if !done.success() => {
                    let why = player::error_file(&ticket);
                    let msg = std::fs::read_to_string(&why).unwrap_or_else(|_| "Kakusei's window closed before the game started.".into());
                    let _ = std::fs::remove_file(&why);
                    let _ = std::fs::remove_file(&ticket);
                    return Err(msg);
                }
                Ok(Some(_)) => return Ok(format!("{title} in Kakusei's window")),
                Ok(None) => std::thread::sleep(std::time::Duration::from_millis(100)),
                Err(_) => break,
            }
        }
        // Reap it when it closes.
        std::thread::spawn(move || child.wait());
        Ok(format!("{title} in Kakusei's window"))
    })
    .await
}

// ---------------------------------------------------------------- music

/// The song in the music player, and the game windows to tell about it.
static NOW_PLAYING: std::sync::Mutex<Option<kakusei_core::retro::controls::NowPlaying>> = std::sync::Mutex::new(None);
static GAME_WINDOWS: std::sync::Mutex<Vec<std::process::ChildStdin>> = std::sync::Mutex::new(Vec::new());

/// Tells a new game window the song, and passes its Music menu picks to the page.
fn connect_music(app: &tauri::AppHandle, child: &mut std::process::Child) {
    use kakusei_core::retro::controls;
    use std::io::{BufRead, Write};
    use tauri::Emitter;
    if let Some(mut stdin) = child.stdin.take() {
        let line = controls::now_playing_line(NOW_PLAYING.lock().ok().and_then(|n| n.clone()).as_ref());
        if stdin.write_all(line.as_bytes()).and_then(|_| stdin.flush()).is_ok() {
            if let Ok(mut w) = GAME_WINDOWS.lock() {
                w.push(stdin);
            }
        }
    }
    if let Some(out) = child.stdout.take() {
        let app = app.clone();
        std::thread::spawn(move || {
            for line in std::io::BufReader::new(out).lines() {
                let Ok(line) = line else { break };
                if let Some(cmd) = controls::parse_music_command(&line) {
                    let _ = app.emit("music-command", cmd);
                }
            }
        });
    }
}

/// The music player's song changed: game windows show it in their Music menu.
#[tauri::command]
fn music_now(title: Option<String>, playing: bool) {
    use kakusei_core::retro::controls::{now_playing_line, NowPlaying};
    use std::io::Write;
    let now = title.map(|title| NowPlaying { title, playing });
    let line = now_playing_line(now.as_ref());
    if let Ok(mut n) = NOW_PLAYING.lock() {
        *n = now;
    }
    if let Ok(mut w) = GAME_WINDOWS.lock() {
        // A window that's closed can't be written to: it's let go.
        w.retain_mut(|s| s.write_all(line.as_bytes()).and_then(|_| s.flush()).is_ok());
    }
}

/// Lets the page play the songs in the music folders, and nothing else there.
fn allow_music(app: &tauri::AppHandle) {
    for f in kakusei_core::music::folders() {
        let _ = app.asset_protocol_scope().allow_directory(&f, true);
    }
}

#[tauri::command]
async fn music_status() -> Result<kakusei_core::music::MusicStatus, String> {
    blocking(|| Ok(kakusei_core::music::status())).await
}

/// Picks a music folder and reads the songs in it.
#[tauri::command]
async fn music_add_folder(app: tauri::AppHandle) -> Result<Option<kakusei_core::music::MusicStatus>, String> {
    use tauri_plugin_dialog::DialogExt;
    let a = app.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || a.dialog().file().set_title("Choose the folder your music is in").blocking_pick_folder())
        .await
        .map_err(|e| format!("Internal error: {e}"))?;
    let Some(folder) = picked else { return Ok(None) };
    let path = folder.into_path().map_err(|e| format!("Couldn't use that folder: {e}"))?;
    let s = blocking(move || kakusei_core::music::add_folder(&path)).await?;
    allow_music(&app);
    Ok(Some(s))
}

#[tauri::command]
async fn music_remove_folder(path: String) -> Result<kakusei_core::music::MusicStatus, String> {
    blocking(move || kakusei_core::music::remove_folder(&path)).await
}

#[tauri::command]
async fn music_rescan(app: tauri::AppHandle) -> Result<kakusei_core::music::MusicStatus, String> {
    let s = blocking(kakusei_core::music::rescan).await?;
    allow_music(&app);
    Ok(s)
}

#[derive(serde::Serialize)]
struct NewPlaylist {
    status: kakusei_core::music::MusicStatus,
    id: String,
}

#[tauri::command]
async fn music_playlist_create(name: String, tracks: Vec<String>) -> Result<NewPlaylist, String> {
    blocking(move || kakusei_core::music::playlist_create(&name, &tracks).map(|(status, id)| NewPlaylist { status, id })).await
}

#[tauri::command]
async fn music_playlist_rename(id: String, name: String) -> Result<kakusei_core::music::MusicStatus, String> {
    blocking(move || kakusei_core::music::playlist_rename(&id, &name)).await
}

#[tauri::command]
async fn music_playlist_set(id: String, tracks: Vec<String>) -> Result<kakusei_core::music::MusicStatus, String> {
    blocking(move || kakusei_core::music::playlist_set(&id, &tracks)).await
}

#[tauri::command]
async fn music_playlist_delete(id: String) -> Result<kakusei_core::music::MusicStatus, String> {
    blocking(move || kakusei_core::music::playlist_delete(&id)).await
}

/// Saves a playlist as an .m3u8 file. Returns its name, or None if cancelled.
#[tauri::command]
async fn music_export_playlist(app: tauri::AppHandle, id: String, name: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let file_name = format!("{}.m3u8", name.trim().replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "-"));
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Save the playlist").set_file_name(&file_name).add_filter("Playlists", &["m3u8"]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    blocking(move || kakusei_core::music::export_m3u(&id, &path)).await.map(|_| Some(shown))
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportedPlaylist {
    status: kakusei_core::music::MusicStatus,
    name: String,
    missing: usize,
}

/// Reads an .m3u or .m3u8 playlist into a new playlist.
#[tauri::command]
async fn music_import_playlist(app: tauri::AppHandle) -> Result<Option<ImportedPlaylist>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Import a playlist").add_filter("Playlists", &["m3u8", "m3u"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::music::import_m3u(&path).map(|(status, name, missing)| ImportedPlaylist { status, name, missing })).await.map(Some)
}

// ---------------------------------------------------------------- spotify

#[tauri::command]
fn spotify_status() -> kakusei_core::spotify::SpotifyStatus {
    kakusei_core::spotify::status()
}

#[tauri::command]
fn spotify_set_client_id(id: String) -> Result<kakusei_core::spotify::SpotifyStatus, String> {
    kakusei_core::spotify::set_client_id(&id)
}

/// Opens Spotify's sign-in page in the browser and waits (up to 5 minutes) for it.
#[tauri::command]
async fn spotify_connect() -> Result<kakusei_core::spotify::SpotifyStatus, String> {
    blocking(|| kakusei_core::spotify::connect(kakusei_core::spotify::open_sign_in)).await
}

#[tauri::command]
async fn spotify_disconnect() -> Result<kakusei_core::spotify::SpotifyStatus, String> {
    blocking(kakusei_core::spotify::disconnect).await
}

#[tauri::command]
async fn spotify_playlists() -> Result<Vec<kakusei_core::spotify::SpotifyPlaylist>, String> {
    blocking(kakusei_core::spotify::playlists).await
}

#[tauri::command]
async fn spotify_playlist_tracks(id: String) -> Result<Vec<kakusei_core::spotify::SpotifyTrack>, String> {
    blocking(move || kakusei_core::spotify::playlist_tracks(&id)).await
}

#[tauri::command]
async fn spotify_search(q: String) -> Result<Vec<kakusei_core::spotify::SpotifyTrack>, String> {
    blocking(move || kakusei_core::spotify::search(&q)).await
}

#[tauri::command]
async fn spotify_create_playlist(name: String) -> Result<kakusei_core::spotify::SpotifyPlaylist, String> {
    blocking(move || kakusei_core::spotify::create_playlist(&name)).await
}

#[tauri::command]
async fn spotify_add_tracks(playlist: String, uris: Vec<String>) -> Result<(), String> {
    blocking(move || kakusei_core::spotify::add_tracks(&playlist, &uris)).await
}

#[tauri::command]
async fn spotify_remove_track(playlist: String, uri: String) -> Result<(), String> {
    blocking(move || kakusei_core::spotify::remove_track(&playlist, &uri)).await
}

#[tauri::command]
async fn spotify_now() -> Result<kakusei_core::spotify::SpotifyNow, String> {
    blocking(kakusei_core::spotify::now_playing).await
}

#[tauri::command]
async fn spotify_control(control: kakusei_core::spotify::Control) -> Result<kakusei_core::spotify::SpotifyNow, String> {
    blocking(move || kakusei_core::spotify::control(&control)).await
}

#[tauri::command]
fn spotify_open_playlist(id: String) -> Result<(), String> {
    kakusei_core::spotify::open_playlist(&id)
}

/// A game's cheats. Needs the admin password.
#[tauri::command]
async fn retro_cheats(password: String, id: String) -> Result<Vec<kakusei_core::retro::cheats::Cheat>, String> {
    blocking(move || kakusei_core::retro::cheats::list(&password, &id)).await
}

/// Replaces a game's cheats. Needs the admin password.
#[tauri::command]
async fn retro_set_cheats(
    password: String,
    id: String,
    cheats: Vec<kakusei_core::retro::cheats::CheatInput>,
) -> Result<Vec<kakusei_core::retro::cheats::Cheat>, String> {
    blocking(move || kakusei_core::retro::cheats::save(&password, &id, &cheats)).await
}

/// Asks for a libretro core file (a .dll the user already has) for Kakusei's window.
#[tauri::command]
async fn retro_add_core(app: tauri::AppHandle) -> Result<Option<AddedEmulator>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Choose a libretro core file").add_filter("libretro cores", &["dll"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::retro::add_emulator(&path.to_string_lossy()))
        .await
        .map(|(status, message)| Some(AddedEmulator { status, message }))
}

/// A game's patches. Needs the admin password.
#[tauri::command]
async fn retro_patches(password: String, id: String) -> Result<Vec<kakusei_core::retro::patches::Patch>, String> {
    blocking(move || kakusei_core::retro::patches::list(&password, &id)).await
}

/// Asks for an IPS, UPS or BPS file the user has and adds it to a game.
/// Checks the admin password before showing the picker.
#[tauri::command]
async fn retro_add_patch(
    app: tauri::AppHandle,
    password: String,
    id: String,
) -> Result<Option<Vec<kakusei_core::retro::patches::Patch>>, String> {
    use tauri_plugin_dialog::DialogExt;
    let check = password.clone();
    blocking(move || kakusei_core::owner::check(&check)).await?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Choose a patch file").add_filter("Patches", &["ips", "ups", "bps"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::retro::patches::add(&password, &id, &path)).await.map(Some)
}

/// Orders a game's patches, turns them on or off, removes the ones left out.
#[tauri::command]
async fn retro_set_patches(
    password: String,
    id: String,
    patches: Vec<kakusei_core::retro::patches::PatchState>,
) -> Result<Vec<kakusei_core::retro::patches::Patch>, String> {
    blocking(move || kakusei_core::retro::patches::set(&password, &id, &patches)).await
}

// ---------------------------------------------------------------- Creature maker

/// A Pokémon game's creatures and what the maker's pickers offer. Needs the admin password.
#[tauri::command]
async fn retro_creatures(password: String, id: String) -> Result<CreatureList, String> {
    use kakusei_core::retro::pokemon::creatures;
    blocking(move || creatures::list(&password, &id).map(|creatures| CreatureList { creatures, catalog: creatures::catalog() })).await
}

#[derive(serde::Serialize)]
struct CreatureList {
    creatures: Vec<kakusei_core::retro::pokemon::creatures::Creature>,
    catalog: kakusei_core::retro::pokemon::creatures::CreatureCatalog,
}

/// Adds a creature, or changes one. Needs the admin password.
#[tauri::command]
async fn retro_save_creature(
    password: String,
    id: String,
    creature: kakusei_core::retro::pokemon::creatures::Creature,
) -> Result<Vec<kakusei_core::retro::pokemon::creatures::Creature>, String> {
    blocking(move || kakusei_core::retro::pokemon::creatures::save(&password, &id, &creature)).await
}

/// Turns a game's creatures on or off, and removes the ones left out.
#[tauri::command]
async fn retro_set_creatures(
    password: String,
    id: String,
    creatures: Vec<kakusei_core::retro::pokemon::creatures::CreatureState>,
) -> Result<Vec<kakusei_core::retro::pokemon::creatures::Creature>, String> {
    blocking(move || kakusei_core::retro::pokemon::creatures::set(&password, &id, &creatures)).await
}

/// A 64×64 picture the user picks for a creature. Needs the admin password.
#[tauri::command]
async fn retro_creature_picture(
    app: tauri::AppHandle,
    password: String,
) -> Result<Option<kakusei_core::retro::pokemon::creatures::Picture>, String> {
    use tauri_plugin_dialog::DialogExt;
    let check = password.clone();
    blocking(move || kakusei_core::owner::check(&check)).await?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Choose a 64×64 picture").add_filter("PNG pictures", &["png"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::retro::pokemon::creatures::picture_file(&password, &path)).await.map(Some)
}

// ---------------------------------------------------------------- Pokémon saves

/// The party in a Pokémon game's save. Only reads.
#[tauri::command]
async fn pokemon_save(id: String) -> Result<kakusei_core::retro::pokemon::PokemonSave, String> {
    blocking(move || kakusei_core::retro::pokemon::view(&id)).await
}

/// The species, moves, items and natures the editor offers for a game.
#[tauri::command]
async fn pokemon_catalog(id: String) -> Result<kakusei_core::retro::pokemon::Catalog, String> {
    blocking(move || kakusei_core::retro::pokemon::catalog_for(&id)).await
}

/// Changes one party Pokémon. Needs the admin password; logged with undo.
#[tauri::command]
async fn pokemon_edit(
    password: String,
    id: String,
    slot: usize,
    edit: kakusei_core::retro::pokemon::MonEdit,
) -> Result<kakusei_core::retro::pokemon::PokemonSave, String> {
    blocking(move || kakusei_core::retro::pokemon::edit(&password, &id, slot, &edit)).await
}

/// Adds a Pokémon to the party. Needs the admin password; logged with undo.
#[tauri::command]
async fn pokemon_add(
    password: String,
    id: String,
    edit: kakusei_core::retro::pokemon::MonEdit,
) -> Result<kakusei_core::retro::pokemon::PokemonSave, String> {
    blocking(move || kakusei_core::retro::pokemon::add(&password, &id, &edit)).await
}

/// Replaces a game's save with a file the user picks. Needs the admin
/// password (checked before the picker opens); logged with undo.
#[tauri::command]
async fn pokemon_import(
    app: tauri::AppHandle,
    password: String,
    id: String,
) -> Result<Option<kakusei_core::retro::pokemon::PokemonSave>, String> {
    use tauri_plugin_dialog::DialogExt;
    let check = password.clone();
    blocking(move || kakusei_core::owner::check(&check)).await?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Choose the save to import").add_filter("Game saves", &["sav", "srm"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::retro::pokemon::import(&password, &id, &path.to_string_lossy())).await.map(Some)
}

/// Saves a copy of a game's save where the user picks.
#[tauri::command]
async fn pokemon_export(app: tauri::AppHandle, id: String, name: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let file_name = format!("{}.sav", name.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "-"));
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Save a copy of the save").set_file_name(&file_name).add_filter("Game saves", &["sav", "srm"]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::retro::pokemon::export(&id, &path.to_string_lossy())).await.map(Some)
}

/// Turns Kakusei's built-in emulator on or off. Needs the admin password;
/// logged in Changes.
#[tauri::command]
async fn retro_builtin_set(password: String, on: bool, own_games: bool) -> Result<kakusei_core::retro::RetroStatus, String> {
    blocking(move || kakusei_core::retro::builtin::set(&password, on, own_games).map(|_| kakusei_core::retro::status())).await
}

#[derive(serde::Serialize)]
struct SavesDone {
    saves: kakusei_core::retro::saves::GameSaves,
    message: String,
}

/// A game's saves and the backups Kakusei keeps of them. Only reads.
#[tauri::command]
async fn retro_saves(id: String) -> Result<kakusei_core::retro::saves::GameSaves, String> {
    blocking(move || kakusei_core::retro::saves::list(&id)).await
}

/// Backs up a game's saves now.
#[tauri::command]
async fn retro_back_up(id: String) -> Result<SavesDone, String> {
    blocking(move || kakusei_core::retro::saves::back_up_now(&id)).await.map(|(saves, message)| SavesDone { saves, message })
}

/// Backs up every game's save in the games folder.
#[tauri::command]
async fn retro_back_up_all() -> Result<String, String> {
    blocking(kakusei_core::retro::saves::back_up_all).await
}

/// Puts a backup back as the game's save; logged with undo.
#[tauri::command]
async fn retro_restore_save(id: String, key: String, version: String) -> Result<SavesDone, String> {
    blocking(move || kakusei_core::retro::saves::restore(&id, &key, &version)).await.map(|(saves, message)| SavesDone { saves, message })
}

/// Keeps a backup for good (optionally named), or stops keeping it.
#[tauri::command]
async fn retro_keep_backup(id: String, key: String, version: String, kept: bool, name: Option<String>) -> Result<SavesDone, String> {
    blocking(move || kakusei_core::retro::saves::set_kept(&id, &key, &version, kept, name.as_deref())).await.map(|(saves, message)| SavesDone { saves, message })
}

/// Saves a copy of a backup where the user picks.
#[tauri::command]
async fn retro_export_backup(app: tauri::AppHandle, id: String, key: String, version: String, name: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let file_name = format!("{}.sav", name.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "-"));
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Save a copy of the backup").set_file_name(&file_name).add_filter("Game saves", &["sav", "srm"]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::retro::saves::export(&id, &key, &version, &path.to_string_lossy())).await.map(Some)
}

// ---------------------------------------------------------------- diagnostics

/// Opens Kakusei's diagnostics form on GitHub with `title` filled in. The UI
/// has already copied the report for the user to paste.
#[tauri::command]
fn send_diagnostics(title: String) -> Result<(), String> {
    kakusei_core::diagnostics::open_issue(&title)
}

// ---------------------------------------------------------------- reports

/// Saves a scan as a compact .kakusei file and returns its path.
#[tauri::command]
async fn save_report(kind: ReportKind, label: String, report: serde_json::Value) -> Result<String, String> {
    blocking(move || reports::save(kind, &label, report).map(|p| p.display().to_string())).await
}

// ---------------------------------------------------------------- family

#[tauri::command]
async fn family_status() -> Result<FamilyStatus, String> {
    blocking(|| Ok(family::status())).await
}

/// Checks the family password without changing anything.
#[tauri::command]
async fn family_unlock(password: String) -> Result<(), String> {
    blocking(move || {
        let cfg = family::load()?.ok_or("Family controls aren't on.")?;
        family::verify_password(&cfg, &password)
    })
    .await
}

/// Each change below asks Windows for administrator approval.
#[tauri::command]
async fn family_turn_on(password: String, settings: FamilySettings) -> Result<FamilyStatus, String> {
    // The auto clicker follows Family's rule at once (its hotkeys are let go when it's off).
    let r = blocking(move || family::turn_on(&password, &settings)).await;
    let _ = blocking(|| Ok(clicker_engine::global().apply())).await;
    r
}

#[tauri::command]
async fn family_update(password: String, settings: FamilySettings) -> Result<FamilyStatus, String> {
    // The auto clicker follows Family's rule at once (its hotkeys are let go when it's off).
    let r = blocking(move || family::update(&password, &settings)).await;
    let _ = blocking(|| Ok(clicker_engine::global().apply())).await;
    r
}

#[tauri::command]
async fn family_change_password(old: String, new: String) -> Result<FamilyStatus, String> {
    blocking(move || family::change_password(&old, &new)).await
}

#[tauri::command]
async fn family_reset_password(new: String) -> Result<FamilyStatus, String> {
    blocking(move || family::reset_password(&new)).await
}

#[tauri::command]
async fn family_turn_off(password: String) -> Result<FamilyStatus, String> {
    // The auto clicker follows Family's rule at once (its hotkeys are let go when it's off).
    let r = blocking(move || family::turn_off(&password)).await;
    let _ = blocking(|| Ok(clicker_engine::global().apply())).await;
    r
}

#[tauri::command]
async fn family_history(password: String, days: u32) -> Result<HistoryResult, String> {
    blocking(move || family::history(&password, days)).await
}

// ---------------------------------------------------------------- Ask Kakusei

/// The saved API key, else ANTHROPIC_API_KEY from the environment.
fn api_key() -> Option<(String, &'static str)> {
    if let Some(k) = secret::load(assistant::KEY_SECRET).filter(|k| !k.trim().is_empty()) {
        return Some((k, "saved"));
    }
    std::env::var("ANTHROPIC_API_KEY").ok().filter(|k| !k.trim().is_empty()).map(|k| (k, "environment"))
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct AskStatus {
    has_key: bool,
    key_source: Option<&'static str>,
    /// The end of the key, so the user can tell which one it is.
    key_hint: Option<String>,
}

#[tauri::command]
async fn ask_status() -> Result<AskStatus, String> {
    blocking(|| {
        let key = api_key();
        Ok(AskStatus {
            has_key: key.is_some(),
            key_source: key.as_ref().map(|(_, s)| *s),
            key_hint: key.map(|(k, _)| {
                let k = k.trim();
                format!("…{}", &k[k.len().saturating_sub(4)..])
            }),
        })
    })
    .await
}

/// Checks the key with Anthropic, then saves it encrypted.
#[tauri::command]
async fn ask_set_key(key: String) -> Result<(), String> {
    let key = key.trim().to_string();
    if key.len() < 20 || key.chars().any(char::is_whitespace) {
        return Err("That doesn't look like an API key. Copy the whole key from console.anthropic.com.".into());
    }
    assistant::Client::new(key.clone())?.check_key().await?;
    blocking(move || secret::save(assistant::KEY_SECRET, &key)).await
}

#[tauri::command]
async fn ask_remove_key() -> Result<(), String> {
    blocking(|| secret::delete(assistant::KEY_SECRET)).await
}

/// Asks one question, streaming the answer. Claude may run read-only checks.
#[tauri::command]
async fn ask_send(
    question: String,
    effort: Effort,
    on_event: Channel<AskEvent>,
    state: State<'_, AskState>,
) -> Result<AskResult, String> {
    let (key, _) = blocking(|| Ok(api_key())).await?.ok_or("Add your Anthropic API key first.")?;
    let client = assistant::Client::new(key)?;
    let mut chat = state.chat.try_lock().map_err(|_| "Still answering your last question.".to_string())?;
    state.cancel.store(false, Ordering::Relaxed);
    let cancel = state.cancel.clone();
    chat.ask(&client, &question, effort, Arc::new(KakuseiTools), &cancel, &mut |e| {
        let _ = on_event.send(e);
    })
    .await
}

#[tauri::command]
fn ask_stop(state: State<'_, AskState>) {
    state.cancel.store(true, Ordering::Relaxed);
}

#[tauri::command]
async fn ask_new_chat(state: State<'_, AskState>) -> Result<(), String> {
    state.cancel.store(true, Ordering::Relaxed);
    *state.chat.lock().await = Chat::new();
    Ok(())
}

// ---------------------------------------------------------------- devices

fn this_exe() -> Option<String> {
    std::env::current_exe().ok().map(|p| p.display().to_string())
}

#[tauri::command]
async fn devices_status() -> Result<DevicesStatus, String> {
    blocking(|| Ok(devices::status(this_exe().as_deref()))).await
}

#[tauri::command]
fn devices_new_key() -> Result<String, String> {
    devices::new_key()
}

#[tauri::command]
async fn devices_enroll(request: EnrollRequest) -> Result<DevicesStatus, String> {
    blocking(move || devices::enroll(request, this_exe().as_deref())).await
}

#[tauri::command]
async fn devices_update(update: SettingsUpdate) -> Result<DevicesStatus, String> {
    blocking(move || devices::update_settings(update, this_exe().as_deref())).await
}

#[tauri::command]
async fn devices_repair_task() -> Result<DevicesStatus, String> {
    blocking(|| devices::repair_task(&this_exe().ok_or("Couldn't find Kakusei.exe.")?)).await
}

#[tauri::command]
async fn devices_checkin() -> Result<DeviceReport, String> {
    blocking(devices::checkin_now).await
}

#[tauri::command]
async fn devices_dashboard() -> Result<Dashboard, String> {
    blocking(|| Ok(devices::dashboard())).await
}

#[tauri::command]
async fn devices_remove(id: String) -> Result<Dashboard, String> {
    blocking(move || devices::remove_device(&id)).await
}

#[tauri::command]
async fn devices_change_key() -> Result<String, String> {
    blocking(devices::change_key).await
}

#[tauri::command]
async fn devices_reveal_key() -> Result<String, String> {
    blocking(devices::reveal_key).await
}

/// Opens a map at a device's last shared location (by device id, never a URL).
#[tauri::command]
async fn devices_open_map(id: String) -> Result<(), String> {
    blocking(move || devices::open_map(&id)).await
}

#[tauri::command]
async fn devices_leave() -> Result<DevicesStatus, String> {
    blocking(devices::leave).await
}

// ---------------------------------------------------------------- admin

#[tauri::command]
async fn admin_overview() -> Result<Overview, String> {
    blocking(|| Ok(admin::overview())).await
}

#[tauri::command]
async fn admin_problems(days: u32) -> Result<ProblemsReport, String> {
    blocking(move || admin::recent_problems(days)).await
}

#[tauri::command]
async fn admin_apps() -> Result<Vec<InstalledApp>, String> {
    blocking(admin::installed_apps).await
}

#[tauri::command]
async fn admin_security() -> Result<SecurityReport, String> {
    blocking(admin::security).await
}

/// Whether this copy has the owner's admin password built in.
#[tauri::command]
fn admin_owner() -> kakusei_core::owner::OwnerStatus {
    kakusei_core::owner::status()
}

/// Checks the owner's admin password without changing anything (admin mode).
#[tauri::command]
async fn admin_unlock(password: String) -> Result<(), String> {
    blocking(move || kakusei_core::owner::check(&password)).await
}

/// Makes an owner code for a new admin password, for the owner's GitHub
/// secret. Nothing is kept, and this copy's own password doesn't change.
#[tauri::command]
async fn admin_make_owner_code(password: String) -> Result<String, String> {
    blocking(move || kakusei_core::owner::make_code(&password)).await
}

// ---------------------------------------------------------------- roblox

#[tauri::command]
async fn roblox_status() -> Result<RobloxStatus, String> {
    blocking(|| Ok(roblox::status())).await
}

#[tauri::command]
async fn roblox_link(input: String) -> Result<RobloxStatus, String> {
    blocking(move || roblox::link_game(&input)).await
}

#[tauri::command]
async fn roblox_unlink() -> Result<RobloxStatus, String> {
    blocking(roblox::unlink).await
}

#[tauri::command]
async fn roblox_set_key(key: String) -> Result<RobloxStatus, String> {
    blocking(move || roblox::set_key(&key)).await
}

#[tauri::command]
async fn roblox_remove_key() -> Result<RobloxStatus, String> {
    blocking(roblox::remove_key).await
}

#[tauri::command]
async fn roblox_recheck() -> Result<RobloxStatus, String> {
    blocking(roblox::recheck).await
}

#[tauri::command]
async fn roblox_overview() -> Result<GameOverview, String> {
    blocking(roblox::overview).await
}

#[tauri::command]
async fn roblox_find_player(query: String) -> Result<PlayerView, String> {
    blocking(move || roblox::find_player(&query)).await
}

#[tauri::command]
async fn roblox_bans() -> Result<Vec<BanView>, String> {
    blocking(roblox::bans).await
}

#[tauri::command]
async fn roblox_ban(request: BanRequest) -> Result<ActionResult, String> {
    blocking(move || roblox::ban(request)).await
}

#[tauri::command]
async fn roblox_unban(user_id: u64) -> Result<ActionResult, String> {
    blocking(move || roblox::unban(user_id)).await
}

#[tauri::command]
async fn roblox_kick(user_id: u64, reason: String) -> Result<ActionResult, String> {
    blocking(move || roblox::kick(user_id, &reason)).await
}

#[tauri::command]
async fn roblox_announce(text: String) -> Result<ActionResult, String> {
    blocking(move || roblox::announce(&text)).await
}

#[tauri::command]
async fn roblox_restart_servers() -> Result<ActionResult, String> {
    blocking(roblox::restart_servers).await
}

#[tauri::command]
async fn roblox_data_stores() -> Result<Vec<String>, String> {
    blocking(roblox::data_stores).await
}

#[tauri::command]
async fn roblox_entries(store: String, prefix: String) -> Result<EntryList, String> {
    blocking(move || roblox::entries(&store, &prefix)).await
}

#[tauri::command]
async fn roblox_entry(store: String, id: String) -> Result<EntryView, String> {
    blocking(move || roblox::entry(&store, &id)).await
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SavedEntry {
    view: EntryView,
    change: ChangeRecord,
}

#[tauri::command]
async fn roblox_save_entry(store: String, id: String, value_json: String, etag: Option<String>) -> Result<SavedEntry, String> {
    blocking(move || roblox::save_entry(&store, &id, &value_json, etag).map(|(view, change)| SavedEntry { view, change })).await
}

/// Asks for the game's Rojo project folder with Windows' own folder picker.
#[tauri::command]
async fn roblox_pick_project(app: tauri::AppHandle) -> Result<Option<RobloxStatus>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Choose your game's Rojo project folder").blocking_pick_folder()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(folder) = picked else { return Ok(None) };
    let path = folder.into_path().map_err(|e| format!("Couldn't use that folder: {e}"))?;
    blocking(move || roblox::choose_project(&path.to_string_lossy())).await.map(Some)
}

#[tauri::command]
async fn roblox_choose_project(path: String) -> Result<RobloxStatus, String> {
    blocking(move || roblox::choose_project(&path)).await
}

#[tauri::command]
async fn roblox_install_library() -> Result<LibraryAction, String> {
    blocking(roblox::install_library).await
}

#[tauri::command]
async fn roblox_uninstall_library() -> Result<LibraryAction, String> {
    blocking(roblox::uninstall_library).await
}

#[tauri::command]
fn roblox_library_source(side: Side, name: String) -> Result<String, String> {
    roblox::library::source(side, &name).map(str::to_string).ok_or_else(|| "That isn't a library file.".into())
}

/// `Kakusei.exe --player <ticket>`: one game in Kakusei's player window.
pub fn run_player(ticket: &str) -> i32 {
    player::run(Path::new(ticket))
}

/// `Kakusei.exe --checkin` (the background task): check in, no window.
pub fn background_checkin() -> i32 {
    devices::background_checkin()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Kakusei's built-in emulator core (mGBA), built from mGBA's source by
/// scripts/build-mgba-core.sh and embedded when it was there at build time.
#[cfg(builtin_core)]
const BUILTIN_CORE: &[u8] = include_bytes!("../cores/mgba_libretro.dll");
#[cfg(not(builtin_core))]
const BUILTIN_CORE: &[u8] = &[];

// ---------------------------------------------------------------- looks

/// Kakusei's look: theme, colours, wallpaper.
#[tauri::command]
async fn looks_status() -> Result<kakusei_core::looks::LooksStatus, String> {
    blocking(|| Ok(kakusei_core::looks::status())).await
}

#[tauri::command]
async fn looks_save(look: kakusei_core::looks::Look) -> Result<kakusei_core::looks::LooksStatus, String> {
    blocking(move || kakusei_core::looks::save(look)).await
}

/// Kakusei's own look again (the user's own wallpapers stay in Recent).
#[tauri::command]
async fn looks_reset() -> Result<kakusei_core::looks::LooksStatus, String> {
    blocking(kakusei_core::looks::reset).await
}

/// Asks for a picture or video with Windows' own file picker and makes it the wallpaper.
#[tauri::command]
async fn looks_pick_wallpaper(app: tauri::AppHandle) -> Result<Option<kakusei_core::looks::LooksStatus>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut all: Vec<&str> = kakusei_core::looks::PICTURE_TYPES.to_vec();
        all.extend(kakusei_core::looks::VIDEO_TYPES);
        app.dialog()
            .file()
            .set_title("Choose a picture or video for the wallpaper")
            .add_filter("Pictures and videos", &all)
            .add_filter("Pictures", &kakusei_core::looks::PICTURE_TYPES)
            .add_filter("Videos", &kakusei_core::looks::VIDEO_TYPES)
            .blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::looks::use_wallpaper_file(&path)).await.map(Some)
}

/// One of the user's own wallpapers from Recent.
#[tauri::command]
async fn looks_use_recent(file: String) -> Result<kakusei_core::looks::LooksStatus, String> {
    blocking(move || kakusei_core::looks::use_recent(&file)).await
}

/// Saves the look to a look file wherever the user picks. Returns the file's name.
#[tauri::command]
async fn looks_export(app: tauri::AppHandle, name: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let file_name = format!("{}.kakusei-look", name.trim().replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "-"));
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Save the look").set_file_name(&file_name).add_filter("Kakusei looks", &["kakusei-look"]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    blocking(move || kakusei_core::looks::export(&path, &name)).await.map(|_| Some(shown))
}

#[derive(serde::Serialize)]
struct ImportedLook {
    status: kakusei_core::looks::LooksStatus,
    name: String,
}

/// Opens a look file someone made and makes it the look.
#[tauri::command]
async fn looks_import(app: tauri::AppHandle) -> Result<Option<ImportedLook>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Open a look").add_filter("Kakusei looks", &["kakusei-look"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || kakusei_core::looks::import(&path)).await.map(|(status, name)| Some(ImportedLook { status, name }))
}

// ---------------------------------------------------------------- chess

use kakusei_core::chess;

#[tauri::command]
async fn chess_load() -> Result<serde_json::Value, String> {
    blocking(|| Ok(serde_json::json!({ "game": chess::load_game(), "record": chess::record() }))).await
}

#[tauri::command]
async fn chess_save_game(game: chess::Game) -> Result<(), String> {
    blocking(move || chess::save_game(&game)).await
}

#[tauri::command]
async fn chess_clear_game() -> Result<(), String> {
    blocking(chess::clear_game).await
}

#[tauri::command]
async fn chess_finish(result: chess::Finished) -> Result<Vec<chess::Finished>, String> {
    blocking(move || chess::finish(result)).await
}

#[tauri::command]
async fn chess_clear_record() -> Result<(), String> {
    blocking(chess::clear_record).await
}

// ---------------------------------------------------------------- auto clicker

use kakusei_core::clicker;
use kakusei_core::clicker::engine::{self as clicker_engine, Mode as ClickerMode, Status as ClickerStatus};

/// The tiny always-on-top bar.
const BAR: &str = "clickbar";

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ClickerAll {
    settings: clicker::Settings,
    status: ClickerStatus,
    macros: Vec<clicker::Summary>,
    /// Family controls turned it off on this PC.
    blocked: bool,
}

fn clicker_all() -> ClickerAll {
    ClickerAll { settings: clicker::settings(), status: clicker_engine::global().status(), macros: clicker::list(), blocked: clicker::blocked() }
}

/// Opens the tiny bar (or shows it), at the top of the main screen, without
/// taking the game's place in front.
fn show_bar(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window(BAR) {
        let _ = w.show();
        return;
    }
    let app = app.clone();
    // Windows deadlocks building a webview on the thread that answers the page.
    std::thread::spawn(move || {
        let (w, h) = (420.0, 60.0);
        let mut b = tauri::WebviewWindowBuilder::new(&app, BAR, tauri::WebviewUrl::App("index.html".into()))
            .title("Kakusei bar")
            .inner_size(w, h)
            .resizable(false)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false);
        if let Ok(Some(m)) = app.primary_monitor() {
            let width = m.size().width as f64 / m.scale_factor();
            b = b.position(((width - w) / 2.0).max(0.0), 10.0);
        }
        let _ = b.build();
    });
}

/// Everything the Auto clicker page shows.
#[tauri::command]
async fn clicker_load() -> Result<ClickerAll, String> {
    blocking(|| Ok(clicker_all())).await
}

#[tauri::command]
async fn clicker_status() -> Result<ClickerStatus, String> {
    Ok(clicker_engine::global().status())
}

/// Turns the hotkeys and Roblox stay-awake on as the settings say, once the
/// page is up (so not before the Terms are agreed to).
#[tauri::command]
async fn clicker_wake() -> Result<Vec<String>, String> {
    blocking(|| Ok(clicker_engine::global().apply())).await
}

/// Saves the settings and puts the hotkeys and Roblox stay-awake in step.
#[tauri::command]
async fn clicker_save_settings(settings: clicker::Settings) -> Result<ClickerAll, String> {
    blocking(move || {
        clicker::save_settings(&settings)?;
        clicker_engine::global().apply();
        Ok(clicker_all())
    })
    .await
}

/// Starts clicking, after the wait for getting to the game.
#[tauri::command]
async fn clicker_click() -> Result<ClickerStatus, String> {
    blocking(|| clicker_engine::global().click(true)).await
}

#[tauri::command]
async fn clicker_record() -> Result<ClickerStatus, String> {
    blocking(|| clicker_engine::global().record()).await
}

/// Plays a recording (the chosen one if none), after the wait.
#[tauri::command]
async fn clicker_play(id: Option<String>) -> Result<ClickerStatus, String> {
    blocking(move || clicker_engine::global().play(id.as_deref(), true)).await
}

/// Stops whatever runs; a recording is kept.
#[tauri::command]
async fn clicker_stop() -> Result<ClickerStatus, String> {
    blocking(|| Ok(clicker_engine::global().stop())).await
}

/// Where the mouse is three seconds from now: the spot to click.
#[tauri::command]
async fn clicker_pick_spot() -> Result<clicker::Point, String> {
    blocking(|| {
        std::thread::sleep(std::time::Duration::from_secs(3));
        clicker_engine::global().spot()
    })
    .await
}

/// The spot under the mouse `wait` seconds from now (at most 10), and its
/// colour: a recording's colour wait.
#[tauri::command]
async fn clicker_colour_spot(wait: Option<u64>) -> Result<ClickerColour, String> {
    let wait = wait.unwrap_or(5).min(10);
    blocking(move || {
        std::thread::sleep(std::time::Duration::from_secs(wait));
        let (at, rgb) = clicker_engine::global().colour_spot()?;
        Ok(ClickerColour { at, rgb })
    })
    .await
}

#[derive(serde::Serialize)]
struct ClickerColour {
    at: clicker::Point,
    rgb: [u8; 3],
}

/// Whether a recording's spots follow the window it was made in.
#[tauri::command]
async fn clicker_follow(id: String, on: bool) -> Result<Vec<clicker::Summary>, String> {
    blocking(move || {
        clicker::set_follow(&id, on)?;
        Ok(clicker::list())
    })
    .await
}

/// A recording with its steps, to edit.
#[tauri::command]
async fn clicker_macro(id: String) -> Result<clicker::Macro, String> {
    blocking(move || clicker::load(&id).ok_or_else(|| "That recording doesn't exist.".to_string())).await
}

/// Saves an edited recording over the old one.
#[tauri::command]
async fn clicker_save_macro(recording: clicker::Macro) -> Result<Vec<clicker::Summary>, String> {
    blocking(move || {
        clicker::replace(&recording)?;
        Ok(clicker::list())
    })
    .await
}

#[tauri::command]
async fn clicker_rename(id: String, name: String) -> Result<Vec<clicker::Summary>, String> {
    blocking(move || {
        clicker::rename(&id, &name)?;
        Ok(clicker::list())
    })
    .await
}

/// Deletes a recording for good: the page asks first.
#[tauri::command]
async fn clicker_delete(id: String) -> Result<ClickerAll, String> {
    blocking(move || {
        clicker::delete(&id)?;
        Ok(clicker_all())
    })
    .await
}

/// Saves a recording as a .kakusei-macro file. Returns its name, or None if cancelled.
#[tauri::command]
async fn clicker_export(app: tauri::AppHandle, id: String, name: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let file_name = format!("{}.kakusei-macro", name.trim().replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "-"));
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Save the recording to a file").set_file_name(&file_name).add_filter("Kakusei recordings", &["kakusei-macro"]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    blocking(move || clicker::export(&id, &path)).await.map(|_| Some(shown))
}

/// Opens a .kakusei-macro file as a new recording, checked first. None if cancelled.
#[tauri::command]
async fn clicker_import(app: tauri::AppHandle) -> Result<Option<ClickerAll>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Open a recording").add_filter("Kakusei recordings", &["kakusei-macro"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || {
        clicker::import(&path)?;
        Ok(Some(clicker_all()))
    })
    .await
}

/// Shows or hides the tiny bar. It stays while recording.
#[tauri::command]
async fn clicker_bar(app: tauri::AppHandle, show: bool) -> Result<(), String> {
    if show {
        show_bar(&app);
    } else if let Some(w) = app.get_webview_window(BAR) {
        if clicker_engine::global().status().mode == ClickerMode::Recording {
            return Err("The bar stays while recording, so you can always see it's on.".into());
        }
        let _ = w.hide();
    }
    Ok(())
}

/// Starts auto-spin.
#[tauri::command]
async fn clicker_spin() -> Result<ClickerStatus, String> {
    blocking(|| clicker_engine::global().spin(true)).await
}

/// What the auto-spin boxes show now.
#[tauri::command]
async fn clicker_peek() -> Result<clicker_engine::Peek, String> {
    blocking(|| clicker_engine::global().peek()).await
}

const BOXPICK: &str = "boxpick";
/// Each see-through window gets a new label (since 0.35.2), so drawing again never waits on the last one closing.
static BOXPICK_N: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
/// The longest the see-through window lets clicks through to the game first, in seconds.
const BOXPICK_WAIT_MAX: u32 = 15;

fn is_boxpick(w: &tauri::WebviewWindow) -> bool {
    w.label().starts_with(BOXPICK)
}

/// Tells the main window the see-through window is done: a box, an error, or let go (neither).
fn box_done(app: &tauri::AppHandle, payload: serde_json::Value) {
    use tauri::Emitter;
    let _ = app.emit("clicker-picked", payload);
}

/// A box on the see-through window, in its own (CSS) pixels.
#[derive(Clone, Copy, Debug, serde::Serialize, serde::Deserialize)]
struct CssRect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

/// What the see-through window shows: the boxes and the spot as they are now.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct BoxView {
    name: Option<CssRect>,
    rarity: Option<CssRect>,
    spot: Option<CssRect>,
}

/// Puts a see-through window over every screen (Kakusei's own window steps
/// aside) to drag a box over the game, click its spin button, or see both.
/// With `wait`, clicks go through it to the game for that many seconds first,
/// so the game can be brought up (since 0.35.2).
#[tauri::command]
async fn clicker_box_pick(app: tauri::AppHandle, what: String, wait: Option<u32>) -> Result<(), String> {
    if !["name", "rarity", "spot", "show"].contains(&what.as_str()) {
        return Err("Nothing to pick there.".into());
    }
    if clicker::blocked() {
        return Err("Family controls turned the auto clicker off on this PC.".into());
    }
    if !clicker_engine::global().status().works_here {
        return Err("The auto clicker works on Windows.".into());
    }
    let wait = if what == "show" { 0 } else { wait.unwrap_or(0).min(BOXPICK_WAIT_MAX) };
    // A see-through window still open (pressed twice, or one that never got going) goes first.
    for w in app.webview_windows().into_values().filter(is_boxpick) {
        let _ = w.destroy();
    }
    let label = format!("{BOXPICK}-{}", BOXPICK_N.fetch_add(1, std::sync::atomic::Ordering::Relaxed));
    let screen = clicker_engine::global().screen();
    // Windows deadlocks building a webview on the thread that answers the page.
    std::thread::spawn(move || {
        let url = tauri::WebviewUrl::App(format!("index.html?pick={what}&wait={wait}").into());
        let built = tauri::WebviewWindowBuilder::new(&app, &label, url)
            .title("Kakusei: draw the box")
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .visible(false)
            .build();
        let w = match built {
            Ok(w) => w,
            Err(e) => return box_done(&app, serde_json::json!({ "error": format!("Couldn't open the see-through window ({e}). Try again.") })),
        };
        let _ = w.set_position(tauri::PhysicalPosition::new(screen.x, screen.y));
        let _ = w.set_size(tauri::PhysicalSize::new(screen.w.max(1) as u32, screen.h.max(1) as u32));
        // Clicks go through to the game while it's brought up; the page counts down, then takes them.
        if wait > 0 {
            let _ = w.set_ignore_cursor_events(true);
        }
        // The page shows the window once it has drawn (clicker_box_ready), so there's no blank
        // switch-over; if it hasn't in a few seconds, it's shown as it is.
        for _ in 0..40 {
            std::thread::sleep(std::time::Duration::from_millis(100));
            if w.is_visible().unwrap_or(true) {
                return;
            }
        }
        box_show(&app, &w, wait == 0);
    });
    Ok(())
}

/// Shows the see-through window and steps Kakusei's own window aside.
fn box_show(app: &tauri::AppHandle, w: &tauri::WebviewWindow, focus: bool) {
    if !w.is_visible().unwrap_or(false) {
        let _ = w.show();
        if let Some(main) = app.get_webview_window("main") {
            let _ = main.minimize();
        }
    }
    if focus {
        let _ = w.set_focus();
    }
}

/// From the see-through window, once it has drawn and at the end of its countdown:
/// `ready` takes the clicks to draw; not ready lets them through to the game again.
#[tauri::command]
async fn clicker_box_ready(app: tauri::AppHandle, window: tauri::WebviewWindow, ready: bool) -> Result<(), String> {
    if !is_boxpick(&window) {
        return Err("Only the see-through window can do that.".into());
    }
    window.set_ignore_cursor_events(!ready).map_err(|e| e.to_string())?;
    box_show(&app, &window, ready);
    Ok(())
}

/// Where the see-through window's (0, 0) is, and its scale.
fn box_frame(w: &tauri::WebviewWindow) -> Result<(f64, f64, f64), String> {
    let at = w.inner_position().map_err(|e| e.to_string())?;
    let scale = w.scale_factor().map_err(|e| e.to_string())?;
    Ok((at.x as f64, at.y as f64, scale))
}

#[tauri::command]
async fn clicker_box_view(window: tauri::WebviewWindow) -> Result<BoxView, String> {
    let (ox, oy, k) = box_frame(&window)?;
    let css = |r: clicker::Rect| CssRect { x: (r.x as f64 - ox) / k, y: (r.y as f64 - oy) / k, w: r.w as f64 / k, h: r.h as f64 / k };
    let s = clicker::settings().spin;
    Ok(BoxView { name: s.name_box.map(css), rarity: s.rarity_box.map(css), spot: s.at.map(|p| css(clicker::Rect { x: p.x, y: p.y, w: 0, h: 0 })) })
}

/// The box drawn (or the spot clicked) on the see-through window, or None
/// when it was let go. Saved to the auto-spin settings.
#[tauri::command]
async fn clicker_box_set(app: tauri::AppHandle, window: tauri::WebviewWindow, what: String, rect: Option<CssRect>) -> Result<(), String> {
    if !is_boxpick(&window) {
        return Err("Only the see-through window can do that.".into());
    }
    let frame = box_frame(&window);
    let _ = window.destroy();
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.set_focus();
    }
    // Let go: say so, so the page's buttons come back (before 0.35.2 they stayed waiting).
    let (Some(r), Ok((ox, oy, k))) = (rect, frame) else {
        box_done(&app, serde_json::json!({}));
        return Ok(());
    };
    let phys = |v: f64| v.round() as i32;
    let at = clicker::Point { x: phys(ox + r.x * k), y: phys(oy + r.y * k) };
    let result = blocking(move || {
        let mut s = clicker::settings();
        let rect = clicker::Rect { x: at.x, y: at.y, w: phys(r.w * k), h: phys(r.h * k) };
        match what.as_str() {
            "name" => s.spin.name_box = Some(rect),
            "rarity" => s.spin.rarity_box = Some(rect),
            "spot" => s.spin.at = Some(at),
            _ => return Ok(clicker_all()),
        }
        clicker::save_settings(&s)?;
        Ok(clicker_all())
    })
    .await;
    match result {
        Ok(all) => box_done(&app, serde_json::json!({ "all": all })),
        Err(e) => box_done(&app, serde_json::json!({ "error": e })),
    }
    Ok(())
}

// ---------------------------------------------------------------- life

use kakusei_core::life::{self, GraveEntry};

/// The lives set aside on the shelf (since 0.31).
#[tauri::command]
async fn life_shelf() -> Result<Vec<life::ShelfEntry>, String> {
    blocking(|| Ok(life::shelf())).await
}

#[tauri::command]
async fn life_set_aside() -> Result<Vec<life::ShelfEntry>, String> {
    blocking(life::set_aside).await
}

#[tauri::command]
async fn life_take_up(n: u32) -> Result<serde_json::Value, String> {
    blocking(move || life::take_up(n)).await
}

#[tauri::command]
async fn life_shelf_remove(n: u32) -> Result<Vec<life::ShelfEntry>, String> {
    blocking(move || life::remove_from_shelf(n)).await
}

/// Copies the life being played to a file the person picks. Returns the file's name, or None if they cancelled.
#[tauri::command]
async fn life_export(app: tauri::AppHandle, name: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let file_name = format!("{}.{}", name.trim().replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "-"), life::LIFE_FILE_EXT);
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Copy this life to a file").set_file_name(&file_name).add_filter("Kakusei lives", &[life::LIFE_FILE_EXT]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    blocking(move || life::export_life(&path)).await.map(|_| Some(shown))
}

/// Brings a life in from a file the person picks and sets it on the shelf. None if they cancelled.
#[tauri::command]
async fn life_import(app: tauri::AppHandle) -> Result<Option<Vec<life::ShelfEntry>>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Bring a life in from a file").add_filter("Kakusei lives", &[life::LIFE_FILE_EXT]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || life::import_life(&path)).await.map(Some)
}

#[tauri::command]
async fn life_load() -> Result<Option<serde_json::Value>, String> {
    blocking(|| Ok(life::load())).await
}

#[tauri::command]
async fn life_save(life: serde_json::Value) -> Result<(), String> {
    blocking(move || life::save(&life)).await
}

#[tauri::command]
async fn life_abandon() -> Result<(), String> {
    blocking(life::abandon).await
}

#[tauri::command]
async fn life_graveyard() -> Result<Vec<GraveEntry>, String> {
    blocking(|| Ok(life::graveyard())).await
}

#[tauri::command]
async fn life_bury(entry: GraveEntry) -> Result<Vec<GraveEntry>, String> {
    blocking(move || life::bury(entry)).await
}

#[tauri::command]
async fn life_clear_graveyard() -> Result<(), String> {
    blocking(life::clear_graveyard).await
}

#[tauri::command]
async fn life_legacy_load() -> Result<Option<serde_json::Value>, String> {
    blocking(|| Ok(life::load_legacy())).await
}

#[tauri::command]
async fn life_legacy_save(legacy: serde_json::Value) -> Result<(), String> {
    blocking(move || life::save_legacy(&legacy)).await
}

#[tauri::command]
async fn life_legacy_clear() -> Result<(), String> {
    blocking(life::clear_legacy).await
}

// ---------------------------------------------------------------- dojo

use kakusei_core::dojo::{self, DojoStatus, OwnText, Recorded, Session};

#[tauri::command]
async fn dojo_status(day: String) -> Result<DojoStatus, String> {
    blocking(move || dojo::status(&day)).await
}

#[tauri::command]
async fn dojo_record(session: Session) -> Result<Recorded, String> {
    blocking(move || dojo::record(session)).await
}

#[tauri::command]
async fn dojo_reset(day: String) -> Result<DojoStatus, String> {
    blocking(move || dojo::reset(&day)).await
}

#[tauri::command]
async fn dojo_texts() -> Result<Vec<OwnText>, String> {
    blocking(|| Ok(dojo::texts())).await
}

#[tauri::command]
async fn dojo_save_text(id: Option<String>, title: String, body: String) -> Result<Vec<OwnText>, String> {
    blocking(move || dojo::save_text(id.as_deref(), &title, &body)).await
}

#[tauri::command]
async fn dojo_delete_text(id: String) -> Result<Vec<OwnText>, String> {
    blocking(move || dojo::delete_text(&id)).await
}

// ---------------------------------------------------------------- books

use kakusei_core::books::share::{self as cowrite, Nearby, Role as ShareRole, ShareStatus};
use kakusei_core::books::{self, BookView, Goal, ImportResult, Library, Saved, VersionInfo};

/// A new chapter or note: its id and the book as it is now.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Added {
    id: String,
    book: BookView,
}

#[tauri::command]
async fn books_library(day: String) -> Result<Library, String> {
    blocking(move || books::library(&day)).await
}

#[tauri::command]
async fn books_create(title: String, author: String, day: String) -> Result<BookView, String> {
    blocking(move || books::create(&title, &author, &day)).await
}

#[tauri::command]
async fn books_open(id: String, day: String) -> Result<BookView, String> {
    blocking(move || books::open(&id, &day)).await
}

#[tauri::command]
async fn books_update(id: String, title: String, author: String, goal: Goal, day: String) -> Result<BookView, String> {
    blocking(move || books::update_book(&id, &title, &author, goal, &day)).await
}

#[tauri::command]
async fn books_delete(id: String, day: String) -> Result<Library, String> {
    blocking(move || books::delete_book(&id, &day)).await
}

#[tauri::command]
async fn books_restore(id: String, day: String) -> Result<Library, String> {
    blocking(move || books::restore_book(&id, &day)).await
}

/// Deletes a book in Trash for good. The page asks first.
#[tauri::command]
async fn books_purge(id: String, day: String) -> Result<Library, String> {
    blocking(move || books::purge_book(&id, &day)).await
}

#[tauri::command]
async fn books_chapter(id: String, chapter: String) -> Result<books::Chapter, String> {
    blocking(move || books::chapter(&id, &chapter)).await
}

#[tauri::command]
async fn books_add_chapter(id: String, title: String, after: Option<String>, day: String) -> Result<Added, String> {
    blocking(move || books::add_chapter(&id, &title, after.as_deref(), &day).map(|(id, book)| Added { id, book })).await
}

#[tauri::command]
async fn books_save_chapter(id: String, chapter: String, content: serde_json::Value, day: String) -> Result<Saved, String> {
    blocking(move || books::save_chapter(&id, &chapter, &content, &day)).await
}

#[tauri::command]
async fn books_update_chapter(id: String, chapter: String, title: String, synopsis: String, status: String, day: String) -> Result<BookView, String> {
    blocking(move || books::update_chapter(&id, &chapter, &title, &synopsis, &status, &day)).await
}

#[tauri::command]
async fn books_move_chapter(id: String, chapter: String, to: usize, day: String) -> Result<BookView, String> {
    blocking(move || books::move_chapter(&id, &chapter, to, &day)).await
}

#[tauri::command]
async fn books_delete_chapter(id: String, chapter: String, day: String) -> Result<BookView, String> {
    blocking(move || books::delete_chapter(&id, &chapter, &day)).await
}

#[tauri::command]
async fn books_restore_chapter(id: String, chapter: String, day: String) -> Result<BookView, String> {
    blocking(move || books::restore_chapter(&id, &chapter, &day)).await
}

#[tauri::command]
async fn books_save_note(id: String, note: Option<String>, kind: String, title: String, body: String, day: String) -> Result<Added, String> {
    blocking(move || books::save_note(&id, note.as_deref(), &kind, &title, &body, &day).map(|(id, book)| Added { id, book })).await
}

#[tauri::command]
async fn books_delete_note(id: String, note: String, day: String) -> Result<BookView, String> {
    blocking(move || books::delete_note(&id, &note, &day)).await
}

#[tauri::command]
async fn books_versions(id: String, chapter: String) -> Result<Vec<VersionInfo>, String> {
    blocking(move || books::versions(&id, &chapter)).await
}

#[tauri::command]
async fn books_save_version(id: String, chapter: String, label: String) -> Result<Vec<VersionInfo>, String> {
    blocking(move || books::save_version(&id, &chapter, &label)).await
}

#[tauri::command]
async fn books_version(id: String, chapter: String, at: u64) -> Result<serde_json::Value, String> {
    blocking(move || books::version(&id, &chapter, at)).await
}

#[tauri::command]
async fn books_restore_version(id: String, chapter: String, at: u64, day: String) -> Result<books::Chapter, String> {
    blocking(move || books::restore_version(&id, &chapter, at, &day)).await
}

/// Saves the book as a file where the user picks. Returns the file's name.
#[tauri::command]
async fn books_export(app: tauri::AppHandle, id: String, format: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let f = books::export::Format::parse(&format)?;
    let (name, bytes) = blocking(move || books::export(&id, &format)).await?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Save the book").set_file_name(&name).add_filter(f.label(), &[f.extension()]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    blocking(move || std::fs::write(&path, bytes).map_err(|e| format!("Couldn't save it: {e}"))).await?;
    Ok(Some(shown))
}

/// A new book from a co-written chapter kept when leaving.
#[tauri::command]
async fn books_create_from(title: String, author: String, content: serde_json::Value, day: String) -> Result<books::BookView, String> {
    blocking(move || books::create_from(&title, &author, &content, &day)).await
}

/// Imports a .txt, .md or .docx file: as a new book, or as chapters at the end of one.
#[tauri::command]
async fn books_import(app: tauri::AppHandle, id: Option<String>, day: String) -> Result<Option<ImportResult>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Import writing").add_filter("Writing", &["docx", "md", "markdown", "txt"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || {
        let size = std::fs::metadata(&path).map_err(|e| format!("Couldn't read it: {e}"))?.len();
        if size > books::import::MAX_FILE as u64 {
            return Err("That file is too big to import (the most is 32 MB).".into());
        }
        let bytes = std::fs::read(&path).map_err(|e| format!("Couldn't read it: {e}"))?;
        let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        books::import_file(id.as_deref(), &name, &bytes, &day).map(Some)
    })
    .await
}

// ---------------------------------------------------------------- co-writing

fn share_sink(app: tauri::AppHandle) -> cowrite::Sink {
    use tauri::Emitter;
    Arc::new(move |e| {
        let _ = app.emit("share", e);
    })
}

#[tauri::command]
fn share_status() -> ShareStatus {
    cowrite::status()
}

/// Starts sharing the open chapter on this network. Windows may ask to let Kakusei through its firewall.
#[tauri::command]
async fn share_host(app: tauri::AppHandle, name: String, title: String) -> Result<ShareStatus, String> {
    blocking(move || cowrite::host(&name, &title, share_sink(app))).await
}

#[tauri::command]
async fn share_join(app: tauri::AppHandle, address: String, code: String, name: String) -> Result<ShareStatus, String> {
    blocking(move || cowrite::join(&address, &code, &name, share_sink(app))).await
}

/// Looks for PCs sharing on this network for a few seconds.
#[tauri::command]
async fn share_nearby() -> Result<Vec<Nearby>, String> {
    blocking(|| cowrite::nearby(std::time::Duration::from_millis(2500))).await
}

#[tauri::command]
async fn share_set_role(peer: u32, role: ShareRole) -> Result<ShareStatus, String> {
    blocking(move || cowrite::set_role(peer, role)).await
}

#[tauri::command]
async fn share_remove(peer: u32) -> Result<ShareStatus, String> {
    blocking(move || cowrite::remove(peer)).await
}

/// Editor sync bytes (base64) to one person or everyone.
#[tauri::command]
async fn share_send(data: String, to: Option<u32>) -> Result<(), String> {
    blocking(move || cowrite::send(&data, to)).await
}

#[tauri::command]
async fn share_stop() -> ShareStatus {
    blocking(|| Ok(cowrite::stop())).await.unwrap_or_else(|_| cowrite::status())
}

// ---------------------------------------------------------------- journal

use kakusei_core::journal::{self, EntryInput, JournalStatus, JournalView};

/// The backup file the user picked to open, kept here so the page never hands Kakusei a path.
#[derive(Default)]
struct JournalState {
    picked: std::sync::Mutex<Option<std::path::PathBuf>>,
}

#[tauri::command]
fn journal_status() -> JournalStatus {
    journal::status()
}

#[tauri::command]
async fn journal_set_up(password: String) -> Result<journal::SetUp, String> {
    blocking(move || {
        let r = journal::set_up(&password);
        journal::wipe(password);
        r
    })
    .await
}

#[tauri::command]
async fn journal_unlock(password: String) -> Result<JournalView, String> {
    blocking(move || {
        let r = journal::unlock(&password);
        journal::wipe(password);
        r
    })
    .await
}

#[tauri::command]
async fn journal_recover(recovery_key: String, new_password: String) -> Result<JournalView, String> {
    blocking(move || {
        let r = journal::recover(&recovery_key, &new_password);
        journal::wipe(recovery_key);
        journal::wipe(new_password);
        r
    })
    .await
}

#[tauri::command]
fn journal_lock() {
    journal::lock();
}

#[tauri::command]
fn journal_touch() -> Result<(), String> {
    journal::touch()
}

#[tauri::command]
fn journal_view() -> Result<JournalView, String> {
    journal::view()
}

#[tauri::command]
async fn journal_save(entry: EntryInput) -> Result<journal::Entry, String> {
    blocking(move || journal::save_entry(entry)).await
}

#[tauri::command]
async fn journal_delete(id: String) -> Result<JournalView, String> {
    blocking(move || journal::delete_entry(&id)).await
}

#[tauri::command]
async fn journal_restore(id: String) -> Result<JournalView, String> {
    blocking(move || journal::restore_entry(&id)).await
}

#[tauri::command]
async fn journal_purge(id: String) -> Result<JournalView, String> {
    blocking(move || journal::purge_entry(&id)).await
}

#[tauri::command]
async fn journal_empty_trash() -> Result<JournalView, String> {
    blocking(journal::empty_trash).await
}

#[tauri::command]
async fn journal_settings(settings: journal::Settings) -> Result<JournalView, String> {
    blocking(move || journal::set_settings(settings)).await
}

#[tauri::command]
async fn journal_change_password(old: String, new: String) -> Result<JournalView, String> {
    blocking(move || {
        let r = journal::change_password(&old, &new);
        journal::wipe(old);
        journal::wipe(new);
        r
    })
    .await
}

#[tauri::command]
async fn journal_new_recovery_key() -> Result<String, String> {
    blocking(journal::new_recovery_key).await
}

/// Saves an encrypted copy of the journal wherever the user picks. Returns its name.
#[tauri::command]
async fn journal_export_backup(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    journal::touch()?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_title("Save an encrypted copy of your journal")
            .set_file_name("My journal.kakusei-journal")
            .add_filter("Kakusei journal backups", &["kakusei-journal"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    blocking(move || journal::export_backup(&path)).await.map(|_| Some(shown))
}

/// Picks a saved backup to open. Returns its name; the password comes next.
#[tauri::command]
async fn journal_pick_backup(app: tauri::AppHandle, state: State<'_, JournalState>) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    journal::touch()?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Open a journal backup").add_filter("Kakusei journal backups", &["kakusei-journal", "kj"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    *state.picked.lock().map_err(|_| "Internal error.".to_string())? = Some(path);
    Ok(Some(shown))
}

/// Brings in the entries from the backup just picked, or from an automatic backup by name.
#[tauri::command]
async fn journal_import_backup(state: State<'_, JournalState>, secret: String, automatic: Option<String>) -> Result<journal::Imported, String> {
    let path = match automatic {
        Some(name) => journal::backup_path(&name)?,
        None => state.picked.lock().map_err(|_| "Internal error.".to_string())?.clone().ok_or("Choose the backup first.")?,
    };
    blocking(move || {
        let r = journal::import_backup(&path, &secret);
        journal::wipe(secret);
        r
    })
    .await
}

/// Saves one entry as a plain-text (Markdown) file where the user picks. The page warns first: it isn't encrypted.
#[tauri::command]
async fn journal_export_entry(app: tauri::AppHandle, id: String) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let (file_name, text) = journal::entry_text(&id)?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Save this entry as a text file").set_file_name(&file_name).add_filter("Text", &["md", "txt"]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let shown = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    std::fs::write(&path, text).map_err(|e| format!("Couldn't save it: {e}"))?;
    Ok(Some(shown))
}

/// Starts over: the journal goes to the Recycle Bin, still encrypted.
#[tauri::command]
async fn journal_erase() -> Result<(), String> {
    blocking(journal::erase).await
}

/// Keeps the window out of screenshots, recordings and screen sharing while the journal is open.
#[tauri::command]
fn journal_protect(app: tauri::AppHandle, on: bool) -> Result<(), String> {
    let w = app.get_webview_window("main").ok_or("No main window.")?;
    w.set_content_protected(on).map_err(|e| format!("Couldn't change screen-capture protection: {e}"))
}

// ---------------------------------------------------------------- calendar

use kakusei_core::calendar::{self, EventInput, EventView, RangeView};

/// The calendar for the days `from..=to`. `journal`: also show what the
/// Journal keeps for it, when it's open (reminders look without it).
#[tauri::command]
async fn calendar_range(from: String, to: String, journal: bool) -> Result<RangeView, String> {
    blocking(move || calendar::range(&from, &to, journal)).await
}

#[tauri::command]
async fn calendar_event(id: String) -> Result<EventView, String> {
    blocking(move || calendar::event(&id)).await
}

#[tauri::command]
async fn calendar_save(event: EventInput) -> Result<EventView, String> {
    blocking(move || calendar::save(event)).await
}

#[tauri::command]
async fn calendar_delete(id: String) -> Result<(), String> {
    blocking(move || calendar::delete(&id)).await
}

#[tauri::command]
async fn calendar_restore(id: String) -> Result<(), String> {
    blocking(move || calendar::restore(&id)).await
}

/// Deletes from Trash for good: one event, or all of them.
#[tauri::command]
async fn calendar_purge(id: Option<String>) -> Result<usize, String> {
    blocking(move || calendar::purge(id.as_deref())).await
}

#[tauri::command]
async fn calendar_skip(id: String, day: String, skip: bool) -> Result<(), String> {
    blocking(move || calendar::skip_day(&id, &day, skip)).await
}

#[tauri::command]
async fn calendar_trash() -> Result<Vec<EventView>, String> {
    blocking(|| Ok(calendar::trash())).await
}

#[tauri::command]
async fn calendar_settings(settings: calendar::Settings) -> Result<calendar::Settings, String> {
    blocking(move || calendar::set_settings(settings)).await
}

/// Journal entries from this day in earlier years, while the Journal is open.
#[tauri::command]
async fn calendar_memories(day: String) -> Result<Vec<journal::DayMark>, String> {
    blocking(move || journal::on_this_day(&day)).await
}

/// Brings in an .ics file the user picks.
#[tauri::command]
async fn calendar_import(app: tauri::AppHandle) -> Result<Option<calendar::Imported>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Bring in a calendar").add_filter("Calendar files", &["ics", "ical", "ifb"]).blocking_pick_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    blocking(move || {
        let size = std::fs::metadata(&path).map_err(|e| format!("Couldn't read it: {e}"))?.len();
        if size > calendar::ics::MAX_FILE {
            return Err("That calendar file is too big (the most is 20 MB).".into());
        }
        let bytes = std::fs::read(&path).map_err(|e| format!("Couldn't read it: {e}"))?;
        let text = String::from_utf8_lossy(&bytes);
        calendar::import_ics(&text, &calendar::date::utc_to_local).map(Some)
    })
    .await
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct CalendarSaved {
    name: String,
    /// Private events aren't in the file.
    private_left_out: usize,
}

/// Saves the calendar as an .ics file where the user picks.
#[tauri::command]
async fn calendar_export(app: tauri::AppHandle) -> Result<Option<CalendarSaved>, String> {
    use tauri_plugin_dialog::DialogExt;
    let (text, private_left_out) = blocking(|| Ok(calendar::export_ics())).await?;
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title("Save the calendar").set_file_name("Kakusei calendar.ics").add_filter("Calendar file", &["ics"]).blocking_save_file()
    })
    .await
    .map_err(|e| format!("Internal error: {e}"))?;
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| format!("Couldn't use that file: {e}"))?;
    let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    blocking(move || std::fs::write(&path, text).map_err(|e| format!("Couldn't save it: {e}"))).await?;
    Ok(Some(CalendarSaved { name, private_left_out }))
}

/// A reminder as a Windows notification.
#[tauri::command]
fn calendar_notify(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    let title: String = title.chars().take(120).collect();
    let body: String = body.chars().take(300).collect();
    app.notification().builder().title(title).body(body).show().map_err(|e| format!("Couldn't show a notification: {e}"))
}

// ---------------------------------------------------------------- your data

/// What Kakusei keeps on this PC, grouped, with sizes.
#[tauri::command]
async fn your_data() -> Result<kakusei_core::yourdata::YourData, String> {
    blocking(|| Ok(kakusei_core::yourdata::overview())).await
}

/// Shows Kakusei's data folder in Explorer.
#[tauri::command]
fn your_data_show() -> Result<(), String> {
    let dir = changes::data_dir();
    std::fs::create_dir_all(&dir).map_err(|e| format!("Couldn't find Kakusei's folder: {e}"))?;
    diskmap::reveal(&dir)
}

/// Deletes everything Kakusei keeps on this PC. The UI then clears the
/// window's own storage and quits; if it can't, Kakusei closes anyway in a
/// few seconds so nothing is written back.
#[tauri::command]
async fn your_data_delete(app: tauri::AppHandle, confirm: String) -> Result<kakusei_core::yourdata::Deleted, String> {
    let done = blocking(move || kakusei_core::yourdata::delete_everything(&confirm)).await?;
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(6));
        app.exit(0);
    });
    Ok(done)
}

#[tauri::command]
fn your_data_quit(app: tauri::AppHandle) {
    app.exit(0);
}

pub fn run() {
    kakusei_core::retro::builtin::provide(BUILTIN_CORE);
    let builder = tauri::Builder::default();
    // A second Kakusei would scan, clean and change settings alongside the
    // first, each writing the same files: opening Kakusei again brings the
    // open one to the front instead. (Game windows and the check-in run as
    // their own processes before this and aren't counted.)
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // Opens where it was and as big, on a screen that's still there.
        .plugin(tauri_plugin_window_state::Builder::default().build());
    builder
        .manage(AnalyzeState::default())
        .manage(PhoneScanState::default())
        .manage(AskState::default())
        .manage(JournalState::default())
        .setup(|app| {
            // Self-updates: the UI calls check() on launch; updates are verified
            // against the public key in tauri.conf.json before installing.
            #[cfg(desktop)]
            {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                app.handle().plugin(tauri_plugin_process::init())?;
                app.handle().plugin(tauri_plugin_dialog::init())?;
                app.handle().plugin(tauri_plugin_notification::init())?;
            }
            #[cfg(not(desktop))]
            let _ = app;
            // The page shows the user's own wallpapers from the looks folder, and nothing else on disk.
            let _ = app.asset_protocol_scope().allow_directory(kakusei_core::looks::dir(), false);
            // And the songs in the music folders the user picked.
            allow_music(app.handle());
            // Cleaned files kept for undo are deleted for good once their days are up.
            std::thread::spawn(cleanup::purge_expired);
            // The auto clicker tells every window when something starts or
            // stops, and the tiny bar comes up while it runs (always while recording).
            let handle = app.handle().clone();
            let was = std::sync::Mutex::new(ClickerMode::Idle);
            clicker_engine::global().set_notify(std::sync::Arc::new(move |st: &ClickerStatus| {
                use tauri::Emitter;
                let _ = handle.emit("clicker", st);
                if st.mode == ClickerMode::Recording || (st.mode != ClickerMode::Idle && clicker::settings().bar) {
                    show_bar(&handle);
                }
                // Auto-spin got one: a Windows notification, if they want one.
                let mut was = was.lock().unwrap_or_else(|p| p.into_inner());
                if *was == ClickerMode::Spinning && st.mode == ClickerMode::Idle && st.spin.found.is_some() && clicker::settings().spin.notify {
                    use tauri_plugin_notification::NotificationExt;
                    let body = st.message.clone().unwrap_or_else(|| "Auto-spin got one on your list.".into());
                    let _ = handle.notification().builder().title("Kakusei auto-spin").body(body).show();
                }
                *was = st.mode;
            }));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            run_scan,
            open_shortcut,
            looks_status,
            looks_save,
            looks_reset,
            looks_pick_wallpaper,
            looks_use_recent,
            looks_export,
            looks_import,
            music_now,
            music_status,
            music_add_folder,
            music_remove_folder,
            music_rescan,
            music_playlist_create,
            music_playlist_rename,
            music_playlist_set,
            music_playlist_delete,
            music_export_playlist,
            music_import_playlist,
            spotify_status,
            spotify_set_client_id,
            spotify_connect,
            spotify_disconnect,
            spotify_playlists,
            spotify_playlist_tracks,
            spotify_search,
            spotify_create_playlist,
            spotify_add_tracks,
            spotify_remove_track,
            spotify_now,
            spotify_control,
            spotify_open_playlist,
            journal_status,
            journal_set_up,
            journal_unlock,
            journal_recover,
            journal_lock,
            journal_touch,
            journal_view,
            journal_save,
            journal_delete,
            journal_restore,
            journal_purge,
            journal_empty_trash,
            journal_settings,
            journal_change_password,
            journal_new_recovery_key,
            journal_export_backup,
            journal_pick_backup,
            journal_import_backup,
            journal_export_entry,
            journal_erase,
            journal_protect,
            calendar_range,
            calendar_event,
            calendar_save,
            calendar_delete,
            calendar_restore,
            calendar_purge,
            calendar_skip,
            calendar_trash,
            calendar_settings,
            calendar_memories,
            calendar_import,
            calendar_export,
            calendar_notify,
            your_data,
            your_data_show,
            your_data_delete,
            your_data_quit,
            chess_load,
            chess_save_game,
            chess_clear_game,
            chess_finish,
            chess_clear_record,
            clicker_load,
            clicker_status,
            clicker_wake,
            clicker_save_settings,
            clicker_click,
            clicker_record,
            clicker_play,
            clicker_stop,
            clicker_pick_spot,
            clicker_colour_spot,
            clicker_follow,
            clicker_macro,
            clicker_save_macro,
            clicker_rename,
            clicker_delete,
            clicker_export,
            clicker_import,
            clicker_bar,
            clicker_spin,
            clicker_peek,
            clicker_box_pick,
            clicker_box_ready,
            clicker_box_view,
            clicker_box_set,
            life_load,
            life_save,
            life_shelf,
            life_set_aside,
            life_take_up,
            life_shelf_remove,
            life_export,
            life_import,
            life_abandon,
            life_graveyard,
            life_bury,
            life_clear_graveyard,
            life_legacy_load,
            life_legacy_save,
            life_legacy_clear,
            dojo_status,
            dojo_record,
            dojo_reset,
            dojo_texts,
            dojo_save_text,
            dojo_delete_text,
            books_library,
            books_create,
            books_open,
            books_update,
            books_delete,
            books_restore,
            books_purge,
            books_chapter,
            books_add_chapter,
            books_save_chapter,
            books_update_chapter,
            books_move_chapter,
            books_delete_chapter,
            books_restore_chapter,
            books_save_note,
            books_delete_note,
            books_versions,
            books_save_version,
            books_version,
            books_restore_version,
            books_export,
            books_import,
            books_create_from,
            share_status,
            share_host,
            share_join,
            share_nearby,
            share_set_role,
            share_remove,
            share_send,
            share_stop,
            is_portable,
            apply_fix,
            list_changes,
            undo_change,
            cleanup_scan,
            run_cleanup,
            free_held_space,
            running_apps,
            optimize_plan,
            run_optimize,
            analysis_roots,
            analyze_disk,
            cancel_analyze,
            reveal_path,
            phone_status,
            phone_pair,
            phone_forget,
            phone_scan,
            phone_cancel_scan,
            phone_set_wifi,
            phone_checkins,
            network_check,
            route_check,
            vpn_status,
            vpn_switch,
            save_report,
            send_diagnostics,
            ps_controllers,
            ps_stick_test,
            ps_remote_play,
            ps_open_remote_play,
            game_settings,
            game_settings_apply,
            retro_status,
            retro_pick_library,
            retro_forget_library,
            retro_add_emulator,
            retro_play,
            retro_open_gb_studio,
            retro_play_window,
            retro_open_games,
            terms_status,
            terms_agree,
            quit_app,
            retro_cheats,
            retro_set_cheats,
            retro_add_core,
            retro_patches,
            retro_add_patch,
            retro_set_patches,
            retro_creatures,
            retro_save_creature,
            retro_set_creatures,
            retro_creature_picture,
            pokemon_save,
            pokemon_catalog,
            pokemon_edit,
            pokemon_add,
            pokemon_import,
            pokemon_export,
            retro_builtin_set,
            retro_saves,
            retro_back_up,
            retro_back_up_all,
            retro_restore_save,
            retro_keep_backup,
            retro_export_backup,
            family_status,
            family_unlock,
            family_turn_on,
            family_update,
            family_change_password,
            family_reset_password,
            family_turn_off,
            family_history,
            ask_status,
            ask_set_key,
            ask_remove_key,
            ask_send,
            ask_stop,
            ask_new_chat,
            devices_status,
            devices_new_key,
            devices_enroll,
            devices_update,
            devices_repair_task,
            devices_checkin,
            devices_dashboard,
            devices_remove,
            devices_change_key,
            devices_reveal_key,
            devices_open_map,
            devices_leave,
            admin_overview,
            admin_problems,
            admin_apps,
            admin_security,
            admin_owner,
            admin_unlock,
            admin_make_owner_code,
            roblox_status,
            roblox_link,
            roblox_unlink,
            roblox_set_key,
            roblox_remove_key,
            roblox_recheck,
            roblox_overview,
            roblox_find_player,
            roblox_bans,
            roblox_ban,
            roblox_unban,
            roblox_kick,
            roblox_announce,
            roblox_restart_servers,
            roblox_data_stores,
            roblox_entries,
            roblox_entry,
            roblox_save_entry,
            roblox_pick_project,
            roblox_choose_project,
            roblox_install_library,
            roblox_uninstall_library,
            roblox_library_source
        ])
        // Minimizing Kakusei locks the journal (unless the user turned that off).
        .on_window_event(|window, event| {
            use tauri::Emitter;
            // The tiny bar can't be closed while recording: the recording light stays in sight.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == BAR && clicker_engine::global().status().mode == ClickerMode::Recording {
                    api.prevent_close();
                }
            }
            // Kakusei closing: stop what runs (letting go of anything held) and close the bar too.
            if let tauri::WindowEvent::Destroyed = event {
                if window.label() == "main" {
                    clicker_engine::global().stop();
                    if let Some(bar) = window.app_handle().get_webview_window(BAR) {
                        let _ = bar.destroy();
                    }
                    if let Some(pick) = window.app_handle().get_webview_window(BOXPICK) {
                        let _ = pick.destroy();
                    }
                }
            }
            if let tauri::WindowEvent::Resized(_) = event {
                if window.label() == "main" && window.is_minimized().unwrap_or(false) && journal::hidden() {
                    let _ = window.emit("journal-locked", ());
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Kakusei");
}
