// Hide the extra console window in release builds on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The Devices background task: check in and exit without opening a window.
    if std::env::args().skip(1).any(|a| a == "--checkin") {
        std::process::exit(kakusei_lib::background_checkin());
    }
    // Kakusei's player window: play one game, then exit.
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(i) = args.iter().position(|a| a == "--player") {
        let ticket = args.get(i + 1).cloned().unwrap_or_default();
        std::process::exit(kakusei_lib::run_player(&ticket));
    }
    kakusei_lib::run()
}
