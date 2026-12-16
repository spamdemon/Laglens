//! Places a finding can send the user to fix it.
//!
//! The UI only ever passes one of these enum values back, never a raw URI,
//! so the app cannot be tricked into launching arbitrary commands.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Shortcut {
    GameModeSettings,
    CaptureSettings,
    DisplaySettings,
    GraphicsSettings,
    PowerSettings,
    StartupApps,
    WindowsUpdate,
    StorageSettings,
    CoreIsolation,
    NvidiaDrivers,
    AmdDrivers,
    IntelDrivers,
    NetworkSettings,
    LocationSettings,
    /// Microsoft Store page of Apple Devices, which installs Apple's iPhone USB driver.
    AppleDevices,
    PhotosApp,
    /// Windows "Other users": where a parent adds a standard account for a child.
    OtherUsers,
    /// Microsoft Family Safety: screen time and app limits across devices.
    FamilySafety,
    /// Kakusei's latest release, for the portable version (which can't update itself).
    KakuseiDownload,
    /// Where Ask Kakusei users make and manage their API key.
    AnthropicConsole,
    WindowsSecurity,
    Firewall,
    InstalledApps,
    RemoteDesktop,
    /// Windows' VPN connections (Settings → Network & internet → VPN).
    VpnSettings,
    /// Settings → Bluetooth & devices, where a controller is paired.
    BluetoothSettings,
    /// Sony's PS Remote Play page for PC, with the download.
    PsRemotePlay,
    /// Sony's guide to pairing a DualSense with a PC.
    DualSensePairing,
    /// Epic's guide to Fortnite's best settings for competitive play.
    EpicFortniteGuide,
    /// ProSettings.net's guide to Fortnite's settings, from pro players' setups.
    ProSettingsFortnite,
    /// Roblox's announcement of its Maximum Frame Rate setting.
    RobloxFramerate,
    /// RetroArch's download page.
    RetroArchDownload,
    /// mGBA's download page (Game Boy, Game Boy Color, Game Boy Advance).
    MgbaDownload,
    /// melonDS's releases (Nintendo DS).
    MelonDsDownload,
    /// DuckStation's releases (PlayStation).
    DuckStationDownload,
    /// PCSX2's download page (PlayStation 2).
    Pcsx2Download,
    /// PPSSPP's download page (PSP).
    PpssppDownload,
    /// Dolphin's download page (GameCube, Wii).
    DolphinDownload,
    /// GB Studio's download page: make Game Boy games without code.
    GbStudio,
    /// Homebrew Hub: Game Boy homebrew shared by the people who made it.
    HomebrewHub,
    /// Free games made with GB Studio on itch.io.
    ItchGbStudio,
    /// Kakusei's legal notices: no warranty, trademarks, your own games and art.
    LegalNotices,
    /// The licenses of the libraries Kakusei is made with.
    ThirdPartyNotices,
    /// Kakusei's Terms of Use.
    TermsOfUse,
    /// Kakusei's Privacy notice.
    PrivacyNotice,
    SpotifyDashboard,
}

impl Shortcut {
    pub fn target(self) -> &'static str {
        match self {
            Shortcut::GameModeSettings => "ms-settings:gaming-gamemode",
            Shortcut::CaptureSettings => "ms-settings:gaming-gamedvr",
            Shortcut::DisplaySettings => "ms-settings:display-advanced",
            Shortcut::GraphicsSettings => "ms-settings:display-advancedgraphics",
            Shortcut::PowerSettings => "ms-settings:powersleep",
            Shortcut::StartupApps => "ms-settings:startupapps",
            Shortcut::WindowsUpdate => "ms-settings:windowsupdate",
            Shortcut::StorageSettings => "ms-settings:storagesense",
            Shortcut::CoreIsolation => "windowsdefender://coreisolation",
            Shortcut::NvidiaDrivers => "https://www.nvidia.com/en-us/software/nvidia-app/",
            Shortcut::AmdDrivers => "https://www.amd.com/en/support/download/drivers.html",
            Shortcut::IntelDrivers => {
                "https://www.intel.com/content/www/us/en/support/intel-driver-support-assistant.html"
            }
            Shortcut::NetworkSettings => "ms-settings:network-status",
            Shortcut::LocationSettings => "ms-settings:privacy-location",
            Shortcut::AppleDevices => "https://apps.microsoft.com/detail/9np83lwlpz9k",
            Shortcut::PhotosApp => "ms-photos:",
            Shortcut::OtherUsers => "ms-settings:otherusers",
            Shortcut::FamilySafety => "https://family.microsoft.com",
            Shortcut::KakuseiDownload => "https://github.com/spamdemon/Laglens/releases/latest",
            Shortcut::AnthropicConsole => "https://console.anthropic.com/settings/keys",
            Shortcut::WindowsSecurity => "windowsdefender:",
            Shortcut::Firewall => "windowsdefender://network",
            Shortcut::InstalledApps => "ms-settings:appsfeatures",
            Shortcut::RemoteDesktop => "ms-settings:remotedesktop",
            Shortcut::VpnSettings => "ms-settings:network-vpn",
            Shortcut::BluetoothSettings => "ms-settings:bluetooth",
            Shortcut::PsRemotePlay => "https://www.playstation.com/support/games/playstation-remote-play-on-pc-and-mac/",
            Shortcut::DualSensePairing => "https://www.playstation.com/support/hardware/pair-dualsense-controller-bluetooth/",
            Shortcut::EpicFortniteGuide => {
                "https://store.epicgames.com/news/fortnite-on-pc-best-settings-for-competitive-play-in-2026"
            }
            Shortcut::ProSettingsFortnite => "https://prosettings.net/guides/fortnite-options/",
            Shortcut::RobloxFramerate => "https://devforum.roblox.com/t/introducing-the-maximum-framerate-setting/2995965",
            Shortcut::RetroArchDownload => "https://www.retroarch.com/?page=platforms",
            Shortcut::MgbaDownload => "https://mgba.io/downloads.html",
            Shortcut::MelonDsDownload => "https://github.com/melonDS-emu/melonDS/releases",
            Shortcut::DuckStationDownload => "https://github.com/stenzek/duckstation/releases",
            Shortcut::Pcsx2Download => "https://pcsx2.net/downloads",
            Shortcut::PpssppDownload => "https://www.ppsspp.org/download/",
            Shortcut::DolphinDownload => "https://dolphin-emu.org/download/",
            Shortcut::GbStudio => "https://chrismaltby.itch.io/gb-studio",
            Shortcut::HomebrewHub => "https://hh.gbdev.io/",
            Shortcut::ItchGbStudio => "https://itch.io/games/free/made-with-gb-studio",
            Shortcut::LegalNotices => "https://github.com/spamdemon/Laglens/blob/main/LEGAL.md",
            Shortcut::ThirdPartyNotices => "https://github.com/spamdemon/Laglens/blob/main/THIRD-PARTY-NOTICES.md",
            Shortcut::TermsOfUse => "https://github.com/spamdemon/Laglens/blob/main/TERMS.md",
            Shortcut::PrivacyNotice => "https://github.com/spamdemon/Laglens/blob/main/PRIVACY.md",
            Shortcut::SpotifyDashboard => "https://developer.spotify.com/dashboard",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Shortcut::GameModeSettings => "Open Game Mode settings",
            Shortcut::CaptureSettings => "Open capture settings",
            Shortcut::DisplaySettings => "Open display settings",
            Shortcut::GraphicsSettings => "Open graphics settings",
            Shortcut::PowerSettings => "Open power settings",
            Shortcut::StartupApps => "Open startup apps",
            Shortcut::WindowsUpdate => "Open Windows Update",
            Shortcut::StorageSettings => "Open storage settings",
            Shortcut::CoreIsolation => "Open Core isolation",
            Shortcut::NvidiaDrivers => "Get NVIDIA drivers",
            Shortcut::AmdDrivers => "Get AMD drivers",
            Shortcut::IntelDrivers => "Get Intel drivers",
            Shortcut::NetworkSettings => "Open network settings",
            Shortcut::LocationSettings => "Open location settings",
            Shortcut::AppleDevices => "Get Apple Devices",
            Shortcut::PhotosApp => "Open Photos to import",
            Shortcut::OtherUsers => "Open account settings",
            Shortcut::FamilySafety => "Open Microsoft Family Safety",
            Shortcut::KakuseiDownload => "Download the new version",
            Shortcut::AnthropicConsole => "Open the Anthropic console",
            Shortcut::WindowsSecurity => "Open Windows Security",
            Shortcut::Firewall => "Open firewall settings",
            Shortcut::InstalledApps => "Open installed apps",
            Shortcut::RemoteDesktop => "Open Remote Desktop settings",
            Shortcut::VpnSettings => "Open VPN settings",
            Shortcut::BluetoothSettings => "Open Bluetooth settings",
            Shortcut::PsRemotePlay => "Get PS Remote Play",
            Shortcut::DualSensePairing => "Sony's pairing guide",
            Shortcut::EpicFortniteGuide => "Epic's competitive settings guide",
            Shortcut::ProSettingsFortnite => "ProSettings' Fortnite guide",
            Shortcut::RobloxFramerate => "Roblox's frame rate announcement",
            Shortcut::RetroArchDownload => "Get RetroArch",
            Shortcut::MgbaDownload => "Get mGBA",
            Shortcut::MelonDsDownload => "Get melonDS",
            Shortcut::DuckStationDownload => "Get DuckStation",
            Shortcut::Pcsx2Download => "Get PCSX2",
            Shortcut::PpssppDownload => "Get PPSSPP",
            Shortcut::DolphinDownload => "Get Dolphin",
            Shortcut::GbStudio => "Get GB Studio",
            Shortcut::HomebrewHub => "Homebrew Hub",
            Shortcut::ItchGbStudio => "Free GB Studio games on itch.io",
            Shortcut::LegalNotices => "Read the full legal notices",
            Shortcut::ThirdPartyNotices => "Third-party licenses",
            Shortcut::TermsOfUse => "Terms of Use",
            Shortcut::PrivacyNotice => "Privacy notice",
            Shortcut::SpotifyDashboard => "Open Spotify for Developers",
        }
    }

    /// Opens the settings page or web page. Windows only.
    pub fn open(self) -> Result<(), String> {
        open_uri(self.target())
    }
}

/// Opens a URI with its registered handler. Only for URIs this crate builds
/// itself (shortcut targets, map links), never one from the UI.
pub(crate) fn open_uri(uri: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        // explorer.exe hands ms-settings:, windowsdefender: and https:
        // URIs to their registered handler without a console window.
        std::process::Command::new("explorer.exe")
            .arg(uri)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open {uri}: {e}"))
    }
    #[cfg(not(windows))]
    {
        Err(format!("Opening '{uri}' only works on Windows."))
    }
}

/// Wire format for a shortcut: the id plus the button text, so the UI does
/// not need its own copy of the labels.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutRef {
    pub id: Shortcut,
    pub label: String,
}

impl From<Shortcut> for ShortcutRef {
    fn from(s: Shortcut) -> Self {
        ShortcutRef {
            id: s,
            label: s.label().to_string(),
        }
    }
}
