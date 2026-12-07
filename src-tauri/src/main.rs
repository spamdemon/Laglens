// Hide the extra console window in release builds on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // The Devices background task: check in and exit without opening a window.
    if std::env::args().skip(1).any(|a| a == "--checkin") {
        std::process::exit(kakusei_lib::background_checkin());
    }
    kakusei_lib::run()
}
