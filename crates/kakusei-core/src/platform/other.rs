//! Non-Windows stubs: read nothing, change nothing.

use std::path::{Path, PathBuf};

use super::{DisplayMode, RawRegValue, StartupApproval, SystemSetting};
use crate::snapshot::StartupItem;

const ONLY_WINDOWS: &str = "This only works on Windows.";

pub fn hkcu_read(_path: &str, _name: &str) -> Option<RawRegValue> {
    None
}
pub fn hkcu_write(_path: &str, _name: &str, _value: &RawRegValue) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
pub fn hkcu_delete(_path: &str, _name: &str) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
pub fn active_power_scheme() -> Option<String> {
    None
}
pub fn set_power_scheme(_guid: &str) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
pub fn effective_power_mode() -> Result<String, String> {
    Err(ONLY_WINDOWS.into())
}
pub fn set_power_mode(_guid: &str) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
pub fn current_display_mode(_device: &str) -> Option<DisplayMode> {
    None
}
pub fn supported_refresh_rates(_device: &str, _w: u32, _h: u32) -> Vec<u32> {
    Vec::new()
}
pub fn set_display_mode(_device: &str, _mode: DisplayMode) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
pub fn startup_entries() -> Vec<(StartupItem, Option<StartupApproval>)> {
    Vec::new()
}
pub fn recycle_bin_usage() -> Option<(u64, u64)> {
    None
}
pub fn empty_recycle_bin() -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
pub fn steam_root() -> Option<PathBuf> {
    None
}
pub fn reveal(_path: &Path) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
pub fn get_system_setting(_s: SystemSetting) -> Option<Vec<i32>> {
    None
}
pub fn set_system_setting(_s: SystemSetting, _value: &[i32]) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
pub fn notify_setting_change(_area: &str) {}
pub fn close_windows(_pids: &[u32]) {}
pub fn launch_detached(_exe: &Path, _args: &[&str]) -> Result<(), String> {
    Err(ONLY_WINDOWS.into())
}
