//! One-click fixes. Each one records the exact previous state in the change
//! log before returning, so every fix can be undone from the Changes tab.

use serde::{Deserialize, Serialize};

use crate::changes::{self, ChangeRecord, UndoData};
use crate::platform::{self, DisplayMode, RawRegValue, SystemSetting};
use crate::snapshot::StartupAdvice;

pub const BALANCED_PLAN: &str = "381b4222-f694-41f0-9685-ff5bb260df2e";
pub const BEST_PERFORMANCE_MODE: &str = "ded574b5-45a0-4f42-8737-46345c09c238";

const GAME_BAR_KEY: &str = r"Software\Microsoft\GameBar";
const GAME_DVR_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\GameDVR";
pub const PERSONALIZE_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
pub const STORAGE_POLICY_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\StorageSense\Parameters\StoragePolicy";
/// Windows 11 23H2+: Settings → System → For developers → End task.
pub const END_TASK_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced\TaskbarDeveloperSettings";

/// A change the UI can ask for. Deliberately a closed list: the UI can't
/// name arbitrary registry keys, files or commands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum FixRequest {
    EnableGameMode,
    DisableBackgroundRecording,
    SwitchToBalancedPlan,
    SetBestPerformanceMode,
    #[serde(rename_all = "camelCase")]
    SetRefreshRate { device: String, hz: u32 },
    #[serde(rename_all = "camelCase")]
    DisableStartupApps { ids: Vec<String> },
    /// Windows' graphics choice for the installed Roblox player. The path
    /// is found here, never taken from the UI.
    RobloxHighPerformanceGpu,
    /// Closes background apps from `apps`' fixed list, by id.
    #[serde(rename_all = "camelCase")]
    CloseApps { ids: Vec<String> },
    /// Mouse "Enhance pointer precision" off.
    DisableMouseAcceleration,
    /// Window and menu animations off.
    TurnOffAnimations,
    /// Transparency effects off.
    TurnOffTransparency,
    /// Storage Sense on: Windows clears temporary files by itself.
    TurnOnStorageSense,
    /// The Sticky / Filter / Toggle Keys keyboard shortcuts off (the
    /// features themselves stay available in Settings).
    TurnOffKeyShortcuts,
    /// "End task" in the taskbar's right-click menu (Windows 11 23H2+).
    TurnOnEndTask,
}

/// What a finding offers the user, beyond reading about it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Action {
    /// Apply a fix after a confirmation that shows `explain`.
    #[serde(rename_all = "camelCase")]
    Fix { request: FixRequest, label: String, explain: String },
    /// Open the startup-app picker.
    #[serde(rename_all = "camelCase")]
    ChooseStartupApps { label: String },
    /// Switch to the Clean up tab.
    #[serde(rename_all = "camelCase")]
    OpenCleanup { label: String },
    /// Open the background-app picker (`app`: an app to tick).
    #[serde(rename_all = "camelCase")]
    CloseApps { label: String, app: Option<String> },
}

pub fn apply(req: &FixRequest) -> Result<Vec<ChangeRecord>, String> {
    if !cfg!(windows) {
        return Err("Fixes only work on Windows.".into());
    }
    let applied = match req {
        FixRequest::EnableGameMode => vec![set_hkcu(
            GAME_BAR_KEY,
            "AutoGameModeEnabled",
            RawRegValue::dword(1),
            "Turned on Game Mode",
            "Game Mode is already on.",
        )?],
        FixRequest::DisableBackgroundRecording => vec![set_hkcu(
            GAME_DVR_KEY,
            "HistoricalCaptureEnabled",
            RawRegValue::dword(0),
            "Turned off Xbox Game Bar background recording",
            "Background recording is already off.",
        )?],
        FixRequest::SwitchToBalancedPlan => vec![switch_to_balanced()?],
        FixRequest::SetBestPerformanceMode => vec![best_performance_mode()?],
        FixRequest::SetRefreshRate { device, hz } => vec![set_refresh_rate(device, *hz)?],
        FixRequest::DisableStartupApps { ids } => disable_startup_apps(ids)?,
        FixRequest::RobloxHighPerformanceGpu => vec![roblox_high_performance_gpu()?],
        FixRequest::CloseApps { ids } => crate::apps::close(ids)?,
        FixRequest::DisableMouseAcceleration => vec![set_system(
            SystemSetting::MouseAcceleration,
            |_| vec![0, 0, 0],
            "Turned off mouse acceleration",
            "The same hand movement now always moves the pointer the same distance. Same as Mouse settings → Enhance pointer precision.",
            "Mouse acceleration is already off.",
        )?],
        FixRequest::TurnOffAnimations => vec![set_system(
            SystemSetting::Animations,
            |_| vec![0],
            "Turned off window animations",
            "Same as Settings → Accessibility → Visual effects → Animation effects.",
            "Animations are already off.",
        )?],
        FixRequest::TurnOffTransparency => {
            let rec = set_hkcu(
                PERSONALIZE_KEY,
                "EnableTransparency",
                RawRegValue::dword(0),
                "Turned off transparency effects",
                "Transparency is already off.",
            )?;
            platform::notify_setting_change("ImmersiveColorSet");
            vec![rec]
        }
        FixRequest::TurnOnStorageSense => {
            let mut rec = set_hkcu(
                STORAGE_POLICY_KEY,
                "01",
                RawRegValue::dword(1),
                "Turned on Storage Sense",
                "Storage Sense is already on.",
            )?;
            rec.detail = Some("Windows now clears temporary files by itself. Change what it removes in Settings → System → Storage → Storage Sense.".into());
            vec![rec]
        }
        FixRequest::TurnOffKeyShortcuts => vec![set_system(
            SystemSetting::KeyShortcuts,
            |now| now.iter().map(|f| f & !platform::KEY_SHORTCUT_BIT).collect(),
            "Turned off the Sticky Keys and Filter Keys pop-ups",
            "Pressing Shift five times, or holding Shift or Num Lock, no longer opens a pop-up over your game. The features themselves are still in Settings → Accessibility → Keyboard.",
            "Those keyboard shortcuts are already off.",
        )?],
        FixRequest::TurnOnEndTask => {
            let mut rec = set_hkcu(
                END_TASK_KEY,
                "TaskbarEndTask",
                RawRegValue::dword(1),
                "Turned on End task in the taskbar",
                "End task is already on.",
            )?;
            platform::notify_setting_change("TraySettings");
            rec.detail = Some("Right-click a frozen app or game on the taskbar and choose End task. Same as Settings → System → For developers → End task.".into());
            vec![rec]
        }
    };
    changes::record(applied)
}

/// Changes a SystemParametersInfo setting to `value(current)`, keeping the
/// current value for undo.
fn set_system(
    setting: SystemSetting,
    value: impl FnOnce(&[i32]) -> Vec<i32>,
    title: &str,
    detail: &str,
    already: &str,
) -> Result<ChangeRecord, String> {
    let previous = platform::get_system_setting(setting).ok_or("Couldn't read the current setting.")?;
    let value = value(&previous);
    let on = |v: &[i32]| match setting {
        SystemSetting::MouseAcceleration => v.get(2).is_some_and(|a| *a != 0),
        SystemSetting::Animations => v.first().is_some_and(|a| *a != 0),
        SystemSetting::KeyShortcuts => v.iter().any(|f| f & platform::KEY_SHORTCUT_BIT != 0),
    };
    if on(&previous) == on(&value) {
        return Err(already.into());
    }
    platform::set_system_setting(setting, &value)?;
    Ok(ChangeRecord::new(title, Some(detail.into()), Some(UndoData::SystemSetting { setting, previous })))
}

fn set_hkcu(
    path: &str,
    name: &str,
    value: RawRegValue,
    title: &str,
    already: &str,
) -> Result<ChangeRecord, String> {
    let previous = platform::hkcu_read(path, name);
    if previous.as_ref() == Some(&value) {
        return Err(already.into());
    }
    platform::hkcu_write(path, name, &value)?;
    Ok(ChangeRecord::new(
        title,
        None,
        Some(UndoData::HkcuValue { path: path.into(), name: name.into(), previous }),
    ))
}

fn roblox_high_performance_gpu() -> Result<ChangeRecord, String> {
    use crate::roblox::pc::{gpu_preference, player_exe, with_high_performance, USER_GPU_PREFS};
    let exe = player_exe().ok_or("Roblox isn't installed for this Windows user.")?;
    let previous = platform::hkcu_read(USER_GPU_PREFS, &exe);
    let text = previous.as_ref().and_then(RawRegValue::as_string);
    if text.as_deref().and_then(gpu_preference) == Some(2) {
        return Err("Roblox is already set to use high-performance graphics.".into());
    }
    let value = RawRegValue::string(&with_high_performance(text.as_deref()));
    platform::hkcu_write(USER_GPU_PREFS, &exe, &value)?;
    Ok(ChangeRecord::new(
        "Set Roblox to run on the graphics card",
        Some("Takes effect the next time Roblox starts. Same as Settings → Display → Graphics → Roblox → High performance.".into()),
        Some(UndoData::HkcuValue { path: USER_GPU_PREFS.into(), name: exe, previous }),
    ))
}

fn switch_to_balanced() -> Result<ChangeRecord, String> {
    let previous = platform::active_power_scheme().ok_or("Couldn't read the current power plan.")?;
    if previous.eq_ignore_ascii_case(BALANCED_PLAN) {
        return Err("The Balanced plan is already active.".into());
    }
    platform::set_power_scheme(BALANCED_PLAN)?;
    Ok(ChangeRecord::new(
        "Switched the power plan to Balanced",
        None,
        Some(UndoData::PowerScheme { guid: previous }),
    ))
}

fn best_performance_mode() -> Result<ChangeRecord, String> {
    let previous = platform::effective_power_mode()?;
    if previous.eq_ignore_ascii_case(BEST_PERFORMANCE_MODE) {
        return Err("Power mode is already Best performance.".into());
    }
    platform::set_power_mode(BEST_PERFORMANCE_MODE)?;
    Ok(ChangeRecord::new(
        "Set power mode to Best performance",
        Some("Uses a little more power and heat in exchange for faster CPU boost.".into()),
        Some(UndoData::PowerMode { guid: previous }),
    ))
}

fn set_refresh_rate(device: &str, hz: u32) -> Result<ChangeRecord, String> {
    let current = platform::current_display_mode(device).ok_or("That display isn't connected any more.")?;
    if current.hz == hz {
        return Err(format!("The display is already running at {hz} Hz."));
    }
    let rates = platform::supported_refresh_rates(device, current.width, current.height);
    if !rates.contains(&hz) {
        return Err(format!(
            "{hz} Hz isn't available at {}×{} on this display.",
            current.width, current.height
        ));
    }
    platform::set_display_mode(device, DisplayMode { hz, ..current })?;
    Ok(ChangeRecord::new(
        format!("Changed refresh rate from {} Hz to {hz} Hz", current.hz),
        Some(format!("{device} at {}×{}", current.width, current.height)),
        Some(UndoData::DisplayMode {
            device: device.into(),
            width: current.width,
            height: current.height,
            hz: current.hz,
        }),
    ))
}

fn disable_startup_apps(ids: &[String]) -> Result<Vec<ChangeRecord>, String> {
    let entries = platform::startup_entries();
    let mut out = Vec::new();
    let mut errors = Vec::new();
    for id in ids {
        let Some((item, approval)) = entries.iter().find(|(i, _)| &i.id == id) else {
            errors.push(format!("{id} is no longer a startup app"));
            continue;
        };
        let Some(approval) = approval else {
            errors.push(format!("{} needs admin rights to turn off (use Task Manager)", item.name));
            continue;
        };
        if !item.enabled {
            continue;
        }
        let previous = platform::hkcu_read(&approval.hkcu_path, &approval.value_name);
        match platform::hkcu_write(
            &approval.hkcu_path,
            &approval.value_name,
            &RawRegValue::binary(disabled_marker(changes::now_unix())),
        ) {
            Ok(()) => out.push(ChangeRecord::new(
                format!("Stopped {} from starting with Windows", item.name),
                Some("Same as Task Manager → Startup apps → Disable. The app itself isn't changed.".into()),
                Some(UndoData::HkcuValue {
                    path: approval.hkcu_path.clone(),
                    name: approval.value_name.clone(),
                    previous,
                }),
            )),
            Err(e) => errors.push(format!("{}: {e}", item.name)),
        }
    }
    if out.is_empty() && !errors.is_empty() {
        return Err(errors.join("; "));
    }
    Ok(out)
}

/// The StartupApproved value Task Manager writes when you disable an app:
/// 0x03 then the time it was disabled as a FILETIME, then padding.
fn disabled_marker(unix: u64) -> Vec<u8> {
    let filetime = (unix + 11_644_473_600) * 10_000_000;
    let mut v = vec![0x03, 0, 0, 0];
    v.extend_from_slice(&filetime.to_le_bytes());
    v
}

// ---------------------------------------------------------------- advice

const KEEP: &[(&[&str], &str)] = &[
    (
        &["securityhealth", "windows defender", "avast", "avg", "norton", "mcafee", "bitdefender", "kaspersky", "\\eset\\", "malwarebytes", "sophos", "webroot"],
        "Security software: keep it on.",
    ),
    (
        &["realtek", "rtkaud", "nahimic", "dolby", "waves", "maxxaudio", "sonic studio"],
        "Audio driver helper: without it, sound features or volume keys can stop working.",
    ),
    (
        &["synaptics", "elantech", "etdctrl", "touchpad", "wacom", "pentablet"],
        "Touchpad or pen driver: needed for gestures and settings.",
    ),
    (&["ctfmon", "bluetooth", "btserver", "igfx", "hotkey"], "Part of Windows or a hardware driver."),
];

const DISABLE: &[(&[&str], &str)] = &[
    (&["discord"], "Chat app. Open it when you want to chat."),
    (&["spotify"], "Music app. Open it when you want music."),
    (
        &["steam", "epicgames", "eadesktop", "ea app", "origin", "battle.net", "ubisoft", "uplay", "galaxyclient", "riot client"],
        "Game launcher. It opens by itself when you start one of its games.",
    ),
    (&["teams", "skype", "zoom", "slack", "whatsapp", "telegram", "messenger"], "Chat or meeting app. Open it when you need it."),
    (&["adobe", "creative cloud", "acrotray", "ccxprocess"], "Adobe background helper. Adobe apps work fine without it."),
    (&["browser assistant", "microsoftedgeautolaunch", "edge auto"], "Browser pre-loader. Only makes the browser open a second faster."),
    (&["itunes", "jusched", "java update", "ccleaner", "cortex"], "Updater or helper that doesn't need to run all the time."),
];

const OPTIONAL: &[(&[&str], &str)] = &[
    (
        &["icue", "synapse", "razer", "armoury", "lghub", "g hub", "signalrgb", "openrgb", "msi center", "nzxt", "steelseries"],
        "RGB/peripheral software: lighting and macros won't load until you open it. Many devices can save a profile to onboard memory.",
    ),
    (&["onedrive", "dropbox", "google drive", "googledrivefs", "icloud"], "Cloud sync: files won't sync until you open it."),
    (&["wallpaper"], "Animated wallpaper won't show until you open it, but saves GPU power."),
    (&["nvidia", "radeon", "amd software", "msi afterburner", "rivatuner"], "GPU tool: overlays, fan curves or overclocks won't apply until you open it."),
];

/// Classifies a startup entry. Unknown apps get no recommendation.
pub fn startup_advice(name: &str, command: &str) -> (StartupAdvice, &'static str) {
    let hay = format!("{} {}", name, command).to_ascii_lowercase();
    let hit = |list: &'static [(&[&str], &str)]| {
        list.iter()
            .find(|(needles, _)| needles.iter().any(|n| hay.contains(n)))
            .map(|(_, why)| *why)
    };
    if let Some(why) = hit(KEEP) {
        (StartupAdvice::Keep, why)
    } else if let Some(why) = hit(DISABLE) {
        (StartupAdvice::Disable, why)
    } else if let Some(why) = hit(OPTIONAL) {
        (StartupAdvice::Optional, why)
    } else {
        (StartupAdvice::Optional, "Not one we recognise. Look it up before turning it off.")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn disabled_marker_matches_task_manager_format() {
        let m = disabled_marker(0);
        assert_eq!(m.len(), 12);
        assert_eq!(m[0], 0x03, "odd first byte = disabled");
        assert_eq!(u64::from_le_bytes(m[4..12].try_into().unwrap()), 116_444_736_000_000_000);
    }

    #[test]
    fn advice_classifies_common_apps() {
        assert_eq!(startup_advice("Discord", r"C:\Users\x\Discord\Update.exe").0, StartupAdvice::Disable);
        assert_eq!(startup_advice("Steam", r"C:\Program Files (x86)\Steam\steam.exe -silent").0, StartupAdvice::Disable);
        assert_eq!(startup_advice("SecurityHealth", r"%windir%\system32\SecurityHealthSystray.exe").0, StartupAdvice::Keep);
        assert_eq!(startup_advice("RtkAudUService", r"C:\Windows\System32\RtkAudUService64.exe").0, StartupAdvice::Keep);
        assert_eq!(startup_advice("iCUE", r"C:\Program Files\Corsair\iCUE.exe").0, StartupAdvice::Optional);
        assert_eq!(startup_advice("SomethingWeird", r"C:\x\y.exe").0, StartupAdvice::Optional);
        // Short patterns must not match inside other words.
        assert_ne!(startup_advice("PasswordReset", r"C:\Tools\reset.exe").0, StartupAdvice::Keep);
        assert_eq!(startup_advice("ESET", r"C:\Program Files\ESET\ESET Security\ecmds.exe").0, StartupAdvice::Keep);
    }

    #[test]
    fn requests_serialise_as_tagged_json() {
        let r = FixRequest::SetRefreshRate { device: r"\\.\DISPLAY1".into(), hz: 165 };
        let json = serde_json::to_string(&r).unwrap();
        assert_eq!(json, r#"{"type":"setRefreshRate","device":"\\\\.\\DISPLAY1","hz":165}"#);
        assert_eq!(serde_json::from_str::<FixRequest>(&json).unwrap(), r);
        assert_eq!(serde_json::to_string(&FixRequest::EnableGameMode).unwrap(), r#"{"type":"enableGameMode"}"#);
    }

    #[cfg(not(windows))]
    #[test]
    fn fixes_refuse_off_windows() {
        assert!(apply(&FixRequest::EnableGameMode).is_err());
    }
}
