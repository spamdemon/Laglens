//! Background apps that can be closed to free RAM, and opened again.
//!
//! Only apps on a fixed list are ever offered or closed: chat apps, game
//! launchers, cloud sync, RGB tools, browsers. Windows itself, drivers,
//! security software, games and anything unknown are never touched.
//! Closing asks each window to close first (like clicking X), and only
//! ends what's left after a few seconds. Undo starts the app again.

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

use crate::analyze::fmt_bytes;
use crate::changes::{ChangeRecord, UndoData};
use crate::platform;

struct CatalogApp {
    id: &'static str,
    name: &'static str,
    /// Lower-case process names; the first is the one that's opened again.
    exes: &'static [&'static str],
    /// Ticked by default in the picker.
    recommended: bool,
    /// What closing it means, in a sentence.
    why: &'static str,
    /// An argument that makes the app quit properly, run on its own exe.
    quit_arg: Option<&'static str>,
}

const fn app(
    id: &'static str,
    name: &'static str,
    exes: &'static [&'static str],
    recommended: bool,
    why: &'static str,
) -> CatalogApp {
    CatalogApp { id, name, exes, recommended, why, quit_arg: None }
}

const BROWSER: &str = "Closes every window. Save anything you're typing first; tabs come back when you open it again \
                       if it's set to continue where you left off.";
const LAUNCHER: &str = "Game launcher. It opens again by itself when you start one of its games.";
const CHAT: &str = "You won't get messages or calls until you open it again.";
const RGB: &str = "Lighting and macros may go back to the default until you open it again.";
const SYNC: &str = "Files stop syncing until you open it again.";

const CATALOG: &[CatalogApp] = &[
    app("discord", "Discord", &["discord.exe", "discordptb.exe", "discordcanary.exe"], true, "Chat app. Leaves any voice call you're in."),
    app("spotify", "Spotify", &["spotify.exe"], true, "The music stops."),
    CatalogApp {
        quit_arg: Some("-shutdown"),
        ..app(
            "steam",
            "Steam",
            &["steam.exe", "steamwebhelper.exe"],
            false,
            "Don't close it while you're playing a Steam game. Paused downloads carry on when you open it again.",
        )
    },
    app("epic", "Epic Games Launcher", &["epicgameslauncher.exe", "epicwebhelper.exe"], true, LAUNCHER),
    app("ea", "EA app", &["eadesktop.exe"], true, LAUNCHER),
    app("battlenet", "Battle.net", &["battle.net.exe"], true, LAUNCHER),
    app("ubisoft", "Ubisoft Connect", &["upc.exe", "ubisoftconnect.exe", "uplaywebcore.exe"], true, LAUNCHER),
    app("gog", "GOG Galaxy", &["galaxyclient.exe", "galaxyclient helper.exe"], true, LAUNCHER),
    app(
        "riot",
        "Riot Client",
        &["riotclientservices.exe", "riotclientux.exe", "riotclientuxrender.exe"],
        false,
        "Don't close it while you're playing a Riot game.",
    ),
    app("teams", "Microsoft Teams", &["ms-teams.exe", "teams.exe"], false, CHAT),
    app("slack", "Slack", &["slack.exe"], false, CHAT),
    app("zoom", "Zoom", &["zoom.exe"], false, "Leaves any meeting you're in."),
    app("skype", "Skype", &["skype.exe"], false, CHAT),
    app("whatsapp", "WhatsApp", &["whatsapp.exe", "whatsapp.root.exe"], false, CHAT),
    app("telegram", "Telegram", &["telegram.exe"], false, CHAT),
    app("onedrive", "OneDrive", &["onedrive.exe"], false, SYNC),
    app("dropbox", "Dropbox", &["dropbox.exe"], false, SYNC),
    app("googledrive", "Google Drive", &["googledrivefs.exe"], false, SYNC),
    app("wallpaper-engine", "Wallpaper Engine", &["wallpaper64.exe", "wallpaper32.exe"], true, "Your normal wallpaper shows instead."),
    app(
        "adobe",
        "Adobe Creative Cloud",
        &["creative cloud.exe", "adobe desktop service.exe", "ccxprocess.exe", "coresync.exe", "acrotray.exe", "adobecollabsync.exe"],
        true,
        "Adobe's background helpers. Adobe apps start them again when you open one.",
    ),
    app("icue", "Corsair iCUE", &["icue.exe"], false, RGB),
    app("razer", "Razer Synapse", &["razer synapse 3.exe", "razercentral.exe", "razer central.exe", "razerappengine.exe"], false, RGB),
    app("lghub", "Logitech G HUB", &["lghub.exe", "lghub_agent.exe", "lghub_system_tray.exe"], false, RGB),
    app("signalrgb", "SignalRGB", &["signalrgb.exe"], false, RGB),
    app("phone-link", "Phone Link", &["phoneexperiencehost.exe"], false, "Phone notifications stop showing on the PC until you open it again."),
    app("chrome", "Google Chrome", &["chrome.exe"], false, BROWSER),
    app("edge", "Microsoft Edge", &["msedge.exe"], false, BROWSER),
    app("firefox", "Firefox", &["firefox.exe"], false, BROWSER),
    app("opera", "Opera", &["opera.exe"], false, BROWSER),
    app("brave", "Brave", &["brave.exe"], false, BROWSER),
    app("vivaldi", "Vivaldi", &["vivaldi.exe"], false, BROWSER),
];

fn find(id: &str) -> Option<&'static CatalogApp> {
    CATALOG.iter().find(|a| a.id == id)
}

fn owner(process_name: &str) -> Option<&'static CatalogApp> {
    let lower = process_name.to_ascii_lowercase();
    CATALOG.iter().find(|a| a.exes.contains(&lower.as_str()))
}

/// The id of the closable app a process belongs to, if any.
pub fn app_id(process_name: &str) -> Option<&'static str> {
    owner(process_name).map(|a| a.id)
}

/// Parts of Windows, drivers and security software: what "Windows itself"
/// is made of in the RAM breakdown. Never offered for closing.
const WINDOWS_PROCESSES: &[&str] = &[
    "system", "registry", "secure system", "smss.exe", "csrss.exe", "wininit.exe", "winlogon.exe", "services.exe",
    "lsass.exe", "lsaiso.exe", "svchost.exe", "dwm.exe", "explorer.exe", "fontdrvhost.exe", "sihost.exe",
    "taskhostw.exe", "ctfmon.exe", "searchhost.exe", "searchapp.exe", "searchindexer.exe", "searchprotocolhost.exe",
    "searchfilterhost.exe", "startmenuexperiencehost.exe", "runtimebroker.exe", "shellexperiencehost.exe",
    "shellhost.exe", "textinputhost.exe", "applicationframehost.exe", "systemsettings.exe", "lockapp.exe",
    "securityhealthservice.exe", "securityhealthsystray.exe", "msmpeng.exe", "nissrv.exe", "mpdefendercoreservice.exe",
    "smartscreen.exe", "spoolsv.exe", "audiodg.exe", "conhost.exe", "dllhost.exe", "wmiprvse.exe", "sgrmbroker.exe",
    "widgets.exe", "widgetservice.exe", "msedgewebview2.exe", "wudfhost.exe", "dashost.exe", "useroobebroker.exe",
    "crossdeviceresume.exe", "msmpengcp.exe", "memcompression", "memory compression", "igfxem.exe", "igfxcuiservice.exe",
    "nvcontainer.exe", "nvdisplay.container.exe", "atieclxx.exe", "atiesrxx.exe", "amdrsserv.exe", "rtkauduservice64.exe",
    "wlanext.exe", "unsecapp.exe", "taskmgr.exe", "mousocoreworker.exe", "tiworker.exe", "trustedinstaller.exe",
];

pub fn is_windows_process(name: &str) -> bool {
    WINDOWS_PROCESSES.contains(&name.to_ascii_lowercase().as_str())
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunningApp {
    pub id: String,
    pub name: String,
    pub memory_bytes: u64,
    pub processes: usize,
    pub recommended: bool,
    pub why: String,
    /// Undo can open it again (false for Microsoft Store apps, which
    /// Windows doesn't let other programs start by path).
    pub can_reopen: bool,
}

/// One running process, as `group` needs it.
pub(crate) struct Proc {
    pub name: String,
    pub memory: u64,
    pub exe: Option<PathBuf>,
}

/// Store apps live under WindowsApps, where they can't be started by path.
fn reopenable(exe: &Path) -> bool {
    !exe.to_string_lossy().to_ascii_lowercase().contains(r"\windowsapps\")
}

/// Adds processes up into the catalog apps they belong to, biggest first.
pub(crate) fn group(procs: &[Proc]) -> Vec<RunningApp> {
    let mut out: Vec<RunningApp> = Vec::new();
    for p in procs {
        let Some(app) = owner(&p.name) else { continue };
        let main = p.name.eq_ignore_ascii_case(app.exes[0]);
        let entry = match out.iter_mut().find(|a| a.id == app.id) {
            Some(e) => e,
            None => {
                out.push(RunningApp {
                    id: app.id.into(),
                    name: app.name.into(),
                    memory_bytes: 0,
                    processes: 0,
                    recommended: app.recommended,
                    why: app.why.into(),
                    can_reopen: false,
                });
                out.last_mut().expect("just pushed")
            }
        };
        entry.memory_bytes += p.memory;
        entry.processes += 1;
        if main {
            entry.can_reopen |= p.exe.as_deref().is_some_and(reopenable);
        }
    }
    out.sort_by_key(|a| std::cmp::Reverse(a.memory_bytes));
    out
}

fn snapshot() -> (sysinfo::System, Vec<Proc>) {
    let mut sys = sysinfo::System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let procs = sys
        .processes()
        .values()
        .map(|p| Proc {
            name: p.name().to_string_lossy().into_owned(),
            memory: p.memory(),
            exe: p.exe().map(Path::to_path_buf),
        })
        .collect();
    (sys, procs)
}

/// Catalog apps running right now. Empty off Windows.
pub fn running() -> Vec<RunningApp> {
    if !cfg!(windows) {
        return Vec::new();
    }
    group(&snapshot().1)
}

/// Closes catalog apps by id. Each closed app is one undoable change.
pub fn close(ids: &[String]) -> Result<Vec<ChangeRecord>, String> {
    if !cfg!(windows) {
        return Err("Closing apps only works on Windows.".into());
    }
    let (mut sys, _) = snapshot();
    let me = sysinfo::get_current_pid().ok();
    let mut out = Vec::new();
    let mut errors = Vec::new();
    for id in ids {
        let Some(app) = find(id) else {
            errors.push(format!("{id} isn't an app Kakusei closes"));
            continue;
        };
        let procs: Vec<&sysinfo::Process> = sys
            .processes()
            .values()
            .filter(|p| Some(p.pid()) != me && owner(&p.name().to_string_lossy()).is_some_and(|o| o.id == app.id))
            .collect();
        if procs.is_empty() {
            continue; // already closed
        }
        let bytes: u64 = procs.iter().map(|p| p.memory()).sum();
        let exe = procs
            .iter()
            .find(|p| p.name().to_string_lossy().eq_ignore_ascii_case(app.exes[0]))
            .and_then(|p| p.exe().map(Path::to_path_buf));
        let pids: Vec<sysinfo::Pid> = procs.iter().map(|p| p.pid()).collect();

        if let (Some(arg), Some(exe)) = (app.quit_arg, &exe) {
            let _ = platform::launch_detached(exe, &[arg]);
        } else {
            platform::close_windows(&pids.iter().map(|p| p.as_u32()).collect::<Vec<_>>());
        }
        let mut left = wait_for_exit(&mut sys, &pids, Duration::from_secs(if app.quit_arg.is_some() { 8 } else { 3 }));
        if !left.is_empty() {
            // Tray apps only hide their window; end what's still running.
            for pid in &left {
                if let Some(p) = sys.process(*pid) {
                    p.kill();
                }
            }
            left = wait_for_exit(&mut sys, &left, Duration::from_secs(3));
        }
        if left.len() == pids.len() {
            errors.push(format!("{} didn't close (it may be running as administrator; close it yourself)", app.name));
            continue;
        }
        let undo = exe.filter(|e| reopenable(e)).map(|e| UndoData::ReopenApp { app: app.id.into(), exe: e.to_string_lossy().into_owned() });
        let detail = if undo.is_some() {
            "Undo opens it again.".to_string()
        } else {
            "Open it from the Start menu when you want it again.".to_string()
        };
        out.push(ChangeRecord::new(format!("Closed {} ({} of RAM)", app.name, fmt_bytes(bytes)), Some(detail), undo));
    }
    if out.is_empty() && !errors.is_empty() {
        return Err(errors.join("; "));
    }
    Ok(out)
}

/// Waits until the processes have exited; returns the ones still running.
fn wait_for_exit(sys: &mut sysinfo::System, pids: &[sysinfo::Pid], within: Duration) -> Vec<sysinfo::Pid> {
    let start = Instant::now();
    loop {
        sys.refresh_processes(sysinfo::ProcessesToUpdate::Some(pids), true);
        let left: Vec<sysinfo::Pid> = pids.iter().copied().filter(|p| sys.process(*p).is_some()).collect();
        if left.is_empty() || start.elapsed() >= within {
            return left;
        }
        std::thread::sleep(Duration::from_millis(250));
    }
}

/// Undo for a closed app: starts it again. Only a catalog app's own main
/// program can be started this way, whatever the change log says.
pub fn reopen(id: &str, exe: &str) -> Result<(), String> {
    let app = find(id).ok_or("That isn't an app Kakusei closes.")?;
    let path = Path::new(exe);
    let name = path.file_name().map(|n| n.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    if name != app.exes[0] || !path.is_absolute() || !reopenable(path) {
        return Err(format!("Kakusei can't open {} for you. Open it from the Start menu.", app.name));
    }
    if !path.is_file() {
        return Err(format!("{} isn't there any more (it may have updated). Open it from the Start menu.", app.name));
    }
    platform::launch_detached(path, &[])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(name: &str, mb: u64, exe: Option<&str>) -> Proc {
        Proc { name: name.into(), memory: mb * 1024 * 1024, exe: exe.map(PathBuf::from) }
    }

    #[test]
    fn groups_processes_into_known_apps_only() {
        let apps = group(&[
            p("Discord.exe", 200, Some(r"C:\Users\a\AppData\Local\Discord\app-1.0.9\Discord.exe")),
            p("Discord.exe", 150, None),
            p("chrome.exe", 900, Some(r"C:\Program Files\Google\Chrome\Application\chrome.exe")),
            p("svchost.exe", 2000, None),
            p("RobloxPlayerBeta.exe", 800, None),
            p("MsMpEng.exe", 300, None),
            p("Kakusei.exe", 90, None),
            p("WhatsApp.exe", 250, Some(r"C:\Program Files\WindowsApps\5319275A.WhatsApp\WhatsApp.exe")),
        ]);
        let ids: Vec<&str> = apps.iter().map(|a| a.id.as_str()).collect();
        assert_eq!(ids, ["chrome", "discord", "whatsapp"], "biggest first; games, Windows and security never listed");
        let discord = &apps[1];
        assert_eq!((discord.processes, discord.memory_bytes), (2, 350 * 1024 * 1024));
        assert!(discord.recommended && discord.can_reopen);
        assert!(!apps[0].recommended, "browsers are never ticked for you");
        assert!(!apps[2].can_reopen, "Store apps can't be started by path");
    }

    #[test]
    fn windows_processes_are_recognised() {
        assert!(is_windows_process("svchost.exe"));
        assert!(is_windows_process("MsMpEng.exe"));
        assert!(!is_windows_process("chrome.exe"));
        for a in CATALOG {
            for e in a.exes {
                assert!(!is_windows_process(e), "{e} is both an app and part of Windows");
                assert_eq!(*e, e.to_ascii_lowercase(), "catalog names are lower-case");
            }
        }
    }

    #[test]
    fn reopen_only_starts_the_apps_own_program() {
        assert!(reopen("discord", r"C:\Windows\System32\cmd.exe").is_err());
        assert!(reopen("nope", r"C:\x\Discord.exe").is_err());
        assert!(reopen("discord", "Discord.exe").is_err(), "relative paths refused");
        assert!(reopen("whatsapp", r"C:\Program Files\WindowsApps\x\WhatsApp.exe").is_err());
    }

    #[cfg(not(windows))]
    #[test]
    fn closing_refuses_off_windows() {
        assert!(close(&["discord".into()]).is_err());
        assert!(running().is_empty());
    }
}
