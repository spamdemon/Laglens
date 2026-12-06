use laglens_core::{ScanReport, Shortcut};

/// Runs the full read-only scan off the UI thread (it samples CPU for ~1.5 s).
#[tauri::command]
async fn run_scan() -> Result<ScanReport, String> {
    tauri::async_runtime::spawn_blocking(laglens_core::scan)
        .await
        .map_err(|e| format!("Scan failed: {e}"))
}

/// Opens a Windows settings page or driver download page. Only the fixed
/// `Shortcut` values are accepted, never arbitrary paths or URLs.
#[tauri::command]
fn open_shortcut(id: Shortcut) -> Result<(), String> {
    id.open()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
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
        .invoke_handler(tauri::generate_handler![run_scan, open_shortcut])
        .run(tauri::generate_context!())
        .expect("error while running LagLens");
}
