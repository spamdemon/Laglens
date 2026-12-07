use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use kakusei_core::changes::{self, ChangeRecord};
use kakusei_core::cleanup::{self, CleanupRequest, CleanupResult, CleanupScan};
use kakusei_core::diskmap::{self, AnalysisRoot, DiskProgress, DiskReport};
use kakusei_core::family::{self, history::HistoryResult, FamilySettings, FamilyStatus};
use kakusei_core::fixes::{self, FixRequest};
use kakusei_core::network::{self, NetworkReport};
use kakusei_core::phone::checkin::{self, CheckIns};
use kakusei_core::phone::{device, PhoneProgress, PhoneReport, PhoneStatus};
use kakusei_core::reports::{self, ReportKind};
use kakusei_core::{ScanReport, Shortcut};
use tauri::ipc::Channel;
use tauri::State;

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

#[tauri::command]
async fn cleanup_scan() -> Result<CleanupScan, String> {
    blocking(|| Ok(cleanup::scan())).await
}

/// Cleans the chosen categories. Folders are recomputed here, never taken from the UI.
#[tauri::command]
async fn run_cleanup(request: CleanupRequest) -> Result<CleanupResult, String> {
    blocking(move || cleanup::run(&request)).await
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

/// Checks the admin password without changing anything.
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
    blocking(move || family::turn_on(&password, &settings)).await
}

#[tauri::command]
async fn family_update(password: String, settings: FamilySettings) -> Result<FamilyStatus, String> {
    blocking(move || family::update(&password, &settings)).await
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
    blocking(move || family::turn_off(&password)).await
}

#[tauri::command]
async fn family_history(password: String, days: u32) -> Result<HistoryResult, String> {
    blocking(move || family::history(&password, days)).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AnalyzeState::default())
        .manage(PhoneScanState::default())
        .setup(|app| {
            // Self-updates: the UI calls check() on launch; updates are verified
            // against the public key in tauri.conf.json before installing.
            #[cfg(desktop)]
            {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                app.handle().plugin(tauri_plugin_process::init())?;
            }
            #[cfg(not(desktop))]
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            run_scan,
            open_shortcut,
            is_portable,
            apply_fix,
            list_changes,
            undo_change,
            cleanup_scan,
            run_cleanup,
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
            save_report,
            family_status,
            family_unlock,
            family_turn_on,
            family_update,
            family_change_password,
            family_reset_password,
            family_turn_off,
            family_history
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kakusei");
}
