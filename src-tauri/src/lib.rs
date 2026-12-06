use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use kakusei_core::changes::{self, ChangeRecord};
use kakusei_core::cleanup::{self, CleanupRequest, CleanupResult, CleanupScan};
use kakusei_core::diskmap::{self, AnalysisRoot, DiskProgress, DiskReport};
use kakusei_core::fixes::{self, FixRequest};
use kakusei_core::{ScanReport, Shortcut};
use tauri::ipc::Channel;
use tauri::State;

/// Lets the UI stop a running disk analysis.
#[derive(Default)]
struct AnalyzeState {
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AnalyzeState::default())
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
            apply_fix,
            list_changes,
            undo_change,
            cleanup_scan,
            run_cleanup,
            analysis_roots,
            analyze_disk,
            cancel_analyze,
            reveal_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kakusei");
}
