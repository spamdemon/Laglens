//! Retro games: play your own game files (ROMs and disc images you copied
//! from games you own, or homebrew made to share) in emulators you install,
//! and make your own Game Boy games with GB Studio.
//!
//! - Kakusei never downloads games, BIOS files or emulators. It links to each
//!   emulator's official site and to places where homebrew is shared freely.
//! - Reading the games folder is read-only: file names, sizes and a few bytes
//!   of a disc's header to tell a PS2 disc from a PSP one.
//! - Play starts the emulator Kakusei found with the game file. Only files
//!   inside the chosen games folder, and only emulators Kakusei found itself
//!   (or the user picked and Kakusei recognised), are ever started.

use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::changes::data_dir;
use crate::shortcuts::Shortcut;

pub mod builtin;
pub mod cheats;
pub mod controls;
pub mod patches;
pub mod player;
pub mod pokemon;
pub mod saves;
#[cfg(windows)]
mod windows;

// ---------------------------------------------------------------- systems

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum System {
    GameBoy,
    GameBoyColor,
    GameBoyAdvance,
    Nes,
    Snes,
    N64,
    Ds,
    MegaDrive,
    MasterSystem,
    GameGear,
    Ps1,
    Ps2,
    Psp,
    GameCube,
    Wii,
}

impl System {
    pub const ALL: [System; 15] = [
        System::GameBoy,
        System::GameBoyColor,
        System::GameBoyAdvance,
        System::Nes,
        System::Snes,
        System::N64,
        System::Ds,
        System::MegaDrive,
        System::MasterSystem,
        System::GameGear,
        System::Ps1,
        System::Ps2,
        System::Psp,
        System::GameCube,
        System::Wii,
    ];

    pub fn name(self) -> &'static str {
        match self {
            System::GameBoy => "Game Boy",
            System::GameBoyColor => "Game Boy Color",
            System::GameBoyAdvance => "Game Boy Advance",
            System::Nes => "NES",
            System::Snes => "Super NES",
            System::N64 => "Nintendo 64",
            System::Ds => "Nintendo DS",
            System::MegaDrive => "Mega Drive / Genesis",
            System::MasterSystem => "Master System",
            System::GameGear => "Game Gear",
            System::Ps1 => "PlayStation",
            System::Ps2 => "PlayStation 2",
            System::Psp => "PSP",
            System::GameCube => "GameCube",
            System::Wii => "Wii",
        }
    }

    /// RetroArch cores that play it, best first (file names without `_libretro.dll`).
    fn cores(self) -> &'static [&'static str] {
        match self {
            System::GameBoy | System::GameBoyColor => &["gambatte", "sameboy", "gearboy", "mgba"],
            System::GameBoyAdvance => &["mgba", "vbam", "vba_next", "gpsp"],
            System::Nes => &["mesen", "nestopia", "fceumm", "quicknes"],
            System::Snes => &["snes9x", "bsnes", "mesen-s"],
            System::N64 => &["mupen64plus_next", "parallel_n64"],
            System::Ds => &["melonds", "melondsds", "desmume"],
            System::MegaDrive => &["genesis_plus_gx", "picodrive"],
            System::MasterSystem | System::GameGear => &["genesis_plus_gx", "gearsystem", "picodrive"],
            System::Ps1 => &["swanstation", "mednafen_psx_hw", "mednafen_psx", "pcsx_rearmed"],
            System::Ps2 => &[],
            System::Psp => &["ppsspp"],
            System::GameCube | System::Wii => &["dolphin"],
        }
    }

    /// The emulator Kakusei suggests getting for it.
    fn suggested(self) -> EmulatorId {
        match self {
            System::GameBoy | System::GameBoyColor | System::GameBoyAdvance => EmulatorId::Mgba,
            System::Ds => EmulatorId::MelonDs,
            System::Ps1 => EmulatorId::DuckStation,
            System::Ps2 => EmulatorId::Pcsx2,
            System::Psp => EmulatorId::Ppsspp,
            System::GameCube | System::Wii => EmulatorId::Dolphin,
            _ => EmulatorId::RetroArch,
        }
    }

    /// What it needs besides the emulator, if anything.
    fn needs(self) -> Option<&'static str> {
        match self {
            System::Ps1 => Some("Needs a BIOS file copied from your own PlayStation. Kakusei never provides BIOS files."),
            System::Ps2 => Some("Needs a BIOS file copied from your own PlayStation 2. Kakusei never provides BIOS files."),
            _ => None,
        }
    }

    /// The core RetroArch's Core Downloader lists for it.
    fn core_download_name(self) -> &'static str {
        match self {
            System::GameBoy | System::GameBoyColor => "Nintendo - Game Boy / Color (Gambatte)",
            System::GameBoyAdvance => "Nintendo - Game Boy Advance (mGBA)",
            System::Nes => "Nintendo - NES / Famicom (Mesen)",
            System::Snes => "Nintendo - SNES / SFC (Snes9x - Current)",
            System::N64 => "Nintendo - Nintendo 64 (Mupen64Plus-Next)",
            System::Ds => "Nintendo - DS (melonDS DS)",
            System::MegaDrive | System::MasterSystem | System::GameGear => "Sega - MS/GG/MD/CD (Genesis Plus GX)",
            System::Ps1 => "Sony - PlayStation (SwanStation)",
            System::Psp => "Sony - PlayStation Portable (PPSSPP)",
            System::GameCube | System::Wii => "Nintendo - GameCube / Wii (Dolphin)",
            System::Ps2 => "",
        }
    }
}

/// Folder names that say which system the files in them are for.
fn hint(folder: &str) -> Option<Option<System>> {
    let n: String = folder.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_ascii_lowercase();
    let s = match n.as_str() {
        "gb" | "gameboy" | "dmg" => System::GameBoy,
        "gbc" | "gameboycolor" => System::GameBoyColor,
        "gba" | "gameboyadvance" => System::GameBoyAdvance,
        "nes" | "famicom" | "nintendoentertainmentsystem" => System::Nes,
        "snes" | "sfc" | "supernintendo" | "superfamicom" | "supernes" => System::Snes,
        "n64" | "nintendo64" => System::N64,
        "nds" | "ds" | "nintendods" => System::Ds,
        "genesis" | "megadrive" | "md" | "segagenesis" | "segamegadrive" => System::MegaDrive,
        "mastersystem" | "sms" | "segamastersystem" => System::MasterSystem,
        "gamegear" | "gg" | "segagamegear" => System::GameGear,
        "psx" | "ps1" | "playstation" | "playstation1" => System::Ps1,
        "ps2" | "playstation2" => System::Ps2,
        "psp" | "playstationportable" => System::Psp,
        "gamecube" | "gc" | "ngc" | "gcn" => System::GameCube,
        "wii" => System::Wii,
        // Systems Kakusei doesn't place: their discs look like PlayStation ones.
        "saturn" | "segasaturn" | "segacd" | "megacd" | "pcengine" | "pcenginecd" | "turbografx" | "turbografx16" | "tg16"
        | "3do" | "dreamcast" | "dc" | "neogeo" | "neogeocd" | "xbox" | "ps3" | "playstation3" | "switch" | "wiiu" | "3ds" => {
            return Some(None)
        }
        _ => return None,
    };
    Some(Some(s))
}

/// A cartridge game's system, from its file extension.
fn by_extension(ext: &str) -> Option<System> {
    Some(match ext {
        "gb" => System::GameBoy,
        "gbc" => System::GameBoyColor,
        "gba" => System::GameBoyAdvance,
        "nes" | "fds" => System::Nes,
        "sfc" | "smc" => System::Snes,
        "n64" | "z64" | "v64" => System::N64,
        "nds" => System::Ds,
        "md" | "gen" | "smd" => System::MegaDrive,
        "sms" => System::MasterSystem,
        "gg" => System::GameGear,
        "cso" => System::Psp,
        "gcm" => System::GameCube,
        "wbfs" => System::Wii,
        _ => return None,
    })
}

// ---------------------------------------------------------------- reading files

fn read_at(f: &mut fs::File, at: u64, len: usize) -> Option<Vec<u8>> {
    f.seek(SeekFrom::Start(at)).ok()?;
    let mut buf = vec![0; len];
    let n = f.read(&mut buf).ok()?;
    buf.truncate(n);
    Some(buf)
}

/// An ISO 9660 disc's system: PSP, PS2 or PS1 (from SYSTEM.CNF), GameCube or Wii.
fn iso_system(f: &mut fs::File, size: u64) -> Option<System> {
    let head = read_at(f, 0, 0x20)?;
    if head.len() >= 0x20 && head[0x1C..0x20] == [0xC2, 0x33, 0x9F, 0x3D] {
        return Some(System::GameCube);
    }
    if head.len() >= 0x1C && head[0x18..0x1C] == [0x5D, 0x1C, 0x9E, 0xA3] {
        return Some(System::Wii);
    }
    // The primary volume descriptor at sector 16.
    let pvd = read_at(f, 0x8000, 0xBE)?;
    if pvd.len() < 0xBE || &pvd[1..6] != b"CD001" {
        return None;
    }
    let system_id = String::from_utf8_lossy(&pvd[8..40]).trim().to_string();
    if system_id.starts_with("PSP GAME") {
        return Some(System::Psp);
    }
    if !system_id.starts_with("PLAYSTATION") {
        return None;
    }
    // SYSTEM.CNF says BOOT2 on a PS2 disc and BOOT on a PS1 disc.
    let root = &pvd[156..190];
    let lba = u32::from_le_bytes([root[2], root[3], root[4], root[5]]) as u64;
    let len = (u32::from_le_bytes([root[10], root[11], root[12], root[13]]) as usize).min(16 * 2048);
    if let Some(dir) = read_at(f, lba * 2048, len) {
        let mut i = 0;
        while i < dir.len() {
            let rec = dir[i] as usize;
            if rec == 0 {
                i = (i / 2048 + 1) * 2048; // records don't cross sectors
                continue;
            }
            if i + 33 > dir.len() || i + rec > dir.len() {
                break;
            }
            let name_len = dir[i + 32] as usize;
            let name = dir.get(i + 33..i + 33 + name_len).unwrap_or_default();
            if name.eq_ignore_ascii_case(b"SYSTEM.CNF;1") {
                let at = u32::from_le_bytes([dir[i + 2], dir[i + 3], dir[i + 4], dir[i + 5]]) as u64;
                let cnf = read_at(f, at * 2048, 64).unwrap_or_default();
                let text = String::from_utf8_lossy(&cnf).to_ascii_uppercase();
                if text.trim_start().starts_with("BOOT2") {
                    return Some(System::Ps2);
                }
                if text.trim_start().starts_with("BOOT") {
                    return Some(System::Ps1);
                }
                break;
            }
            i += rec;
        }
    }
    Some(if size > 900 * 1024 * 1024 { System::Ps2 } else { System::Ps1 })
}

/// A Dolphin RVZ or WIA file: its header says GameCube (1) or Wii (2).
fn rvz_system(f: &mut fs::File) -> Option<System> {
    let h = read_at(f, 0, 0x4C)?;
    if h.len() < 0x4C || !(h.starts_with(b"RVZ\x01") || h.starts_with(b"WIA\x01")) {
        return None;
    }
    match u32::from_be_bytes([h[0x48], h[0x49], h[0x4A], h[0x4B]]) {
        1 => Some(System::GameCube),
        2 => Some(System::Wii),
        _ => None,
    }
}

/// A CHD disc image (v5): a DVD is a PS2 game, a CD most likely a PS1 one.
fn chd_system(f: &mut fs::File) -> Option<System> {
    let h = read_at(f, 0, 0x38)?;
    if h.len() < 0x38 || !h.starts_with(b"MComprHD") || u32::from_be_bytes([h[12], h[13], h[14], h[15]]) != 5 {
        return None;
    }
    let meta = u64::from_be_bytes(h[0x30..0x38].try_into().ok()?);
    let tag = read_at(f, meta, 4)?;
    match tag.as_slice() {
        b"DVD " => Some(System::Ps2),
        b"CHT2" | b"CHTR" | b"CHCD" => Some(System::Ps1),
        _ => None,
    }
}

/// The first file's extension inside a .zip.
fn zip_inner_extension(f: &mut fs::File) -> Option<String> {
    let h = read_at(f, 0, 30 + 260)?;
    if h.len() < 30 || !h.starts_with(b"PK\x03\x04") {
        return None;
    }
    let name_len = u16::from_le_bytes([h[26], h[27]]) as usize;
    let name = String::from_utf8_lossy(h.get(30..30 + name_len)?).to_string();
    Path::new(&name).extension().map(|e| e.to_string_lossy().to_ascii_lowercase())
}

/// What a file in the games folder is. `folders` are its folders inside the
/// games folder, outermost first.
enum Kind {
    Game { system: System, zipped: bool },
    /// A disc image or archive Kakusei couldn't place.
    Unknown,
    /// Not a game file (saves, pictures, the .bin tracks of a .cue).
    Other,
}

fn recognise(path: &Path, folders: &[String]) -> Kind {
    let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let ext = path.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    let hinted = folders.iter().rev().find_map(|f| hint(f));
    if hinted == Some(None) {
        return Kind::Other; // a system Kakusei doesn't place
    }
    let folder = hinted.flatten();
    let game = |system: System, zipped| Kind::Game { system, zipped };
    if let Some(s) = by_extension(&ext) {
        return game(s, false);
    }
    let size = fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    let open = || fs::File::open(path).ok();
    match ext.as_str() {
        "iso" => match open().and_then(|mut f| iso_system(&mut f, size)).or(folder) {
            Some(s) => game(s, false),
            None => Kind::Unknown,
        },
        "rvz" | "wia" | "ciso" | "gcz" => match open().and_then(|mut f| rvz_system(&mut f)).or(folder) {
            Some(s @ (System::GameCube | System::Wii)) => game(s, false),
            _ => game(System::GameCube, false),
        },
        "chd" => match folder.or_else(|| open().and_then(|mut f| chd_system(&mut f))) {
            Some(s) => game(s, false),
            None => Kind::Unknown,
        },
        "cue" => game(folder.unwrap_or(System::Ps1), false),
        "pbp" if name.eq_ignore_ascii_case("EBOOT.PBP") => game(System::Psp, false),
        "pbp" => game(folder.unwrap_or(System::Ps1), false),
        "bin" if folder == Some(System::MegaDrive) => game(System::MegaDrive, false),
        "zip" => match open().and_then(|mut f| zip_inner_extension(&mut f)).and_then(|e| by_extension(&e)).or(folder) {
            Some(s) => game(s, true),
            None => Kind::Unknown,
        },
        "7z" => match folder {
            Some(s) => game(s, true),
            None => Kind::Unknown,
        },
        _ => Kind::Other,
    }
}

/// "Tobu_Tobu_Girl_Deluxe (World).gbc" → "Tobu Tobu Girl Deluxe (World)".
fn title_of(path: &Path) -> String {
    let stem = path.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let t = stem.replace('_', " ");
    let t = t.trim();
    if t.eq_ignore_ascii_case("EBOOT") {
        // A PSP homebrew's folder is its name.
        return path.parent().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| t.to_string());
    }
    t.to_string()
}

/// A game file found in the games folder.
#[derive(Debug, Clone, PartialEq)]
pub struct FoundGame {
    /// Its path inside the games folder, with forward slashes.
    pub rel: String,
    pub title: String,
    pub system: System,
    pub size: u64,
    pub zipped: bool,
}

/// What reading the games folder found.
#[derive(Debug, Clone, Default)]
pub struct Library {
    pub games: Vec<FoundGame>,
    /// Disc images and archives Kakusei couldn't place (file names).
    pub unknown: Vec<String>,
    /// Stopped early: more files than Kakusei reads.
    pub truncated: bool,
}

const MAX_DEPTH: usize = 5;
const MAX_FILES: usize = 20_000;
const MAX_GAMES: usize = 3_000;

/// Reads the games folder: names, sizes and a few header bytes. Read-only.
pub fn scan_library(root: &Path) -> Library {
    let mut lib = Library::default();
    let mut seen = 0usize;
    let mut stack = vec![(root.to_path_buf(), Vec::<String>::new())];
    while let Some((dir, folders)) = stack.pop() {
        let Ok(list) = fs::read_dir(&dir) else { continue };
        let mut entries: Vec<_> = list.flatten().collect();
        entries.sort_by_key(|e| e.file_name());
        for e in entries {
            seen += 1;
            if seen > MAX_FILES || lib.games.len() >= MAX_GAMES {
                lib.truncated = true;
                break;
            }
            let name = e.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name.starts_with('$') {
                continue;
            }
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_dir() {
                if folders.len() < MAX_DEPTH {
                    let mut f = folders.clone();
                    f.push(name);
                    stack.push((e.path(), f));
                }
                continue;
            }
            if !ft.is_file() {
                continue;
            }
            let path = e.path();
            match recognise(&path, &folders) {
                Kind::Game { system, zipped } => {
                    let rel = folders.iter().cloned().chain([name]).collect::<Vec<_>>().join("/");
                    lib.games.push(FoundGame {
                        rel,
                        title: title_of(&path),
                        system,
                        size: e.metadata().map(|m| m.len()).unwrap_or(0),
                        zipped,
                    });
                }
                Kind::Unknown => lib.unknown.push(name),
                Kind::Other => {}
            }
        }
    }
    // A .cue and the .pbp/.chd copy of the same game are one game, not two.
    lib.games.sort_by(|a, b| (a.system, a.title.to_lowercase(), &a.rel).cmp(&(b.system, b.title.to_lowercase(), &b.rel)));
    lib.games.dedup_by(|b, a| a.system == b.system && a.title.eq_ignore_ascii_case(&b.title) && parent(&a.rel) == parent(&b.rel));
    lib
}

fn parent(rel: &str) -> &str {
    rel.rsplit_once('/').map(|(p, _)| p).unwrap_or("")
}

// ---------------------------------------------------------------- emulators

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EmulatorId {
    RetroArch,
    Mgba,
    MelonDs,
    DuckStation,
    Pcsx2,
    Ppsspp,
    Dolphin,
}

impl EmulatorId {
    pub const ALL: [EmulatorId; 7] = [
        EmulatorId::Mgba,
        EmulatorId::MelonDs,
        EmulatorId::DuckStation,
        EmulatorId::Pcsx2,
        EmulatorId::Ppsspp,
        EmulatorId::Dolphin,
        EmulatorId::RetroArch,
    ];

    pub fn name(self) -> &'static str {
        match self {
            EmulatorId::RetroArch => "RetroArch",
            EmulatorId::Mgba => "mGBA",
            EmulatorId::MelonDs => "melonDS",
            EmulatorId::DuckStation => "DuckStation",
            EmulatorId::Pcsx2 => "PCSX2",
            EmulatorId::Ppsspp => "PPSSPP",
            EmulatorId::Dolphin => "Dolphin",
        }
    }

    /// The systems it plays by itself (RetroArch: through its cores).
    pub fn systems(self) -> &'static [System] {
        match self {
            EmulatorId::RetroArch => &[],
            EmulatorId::Mgba => &[System::GameBoy, System::GameBoyColor, System::GameBoyAdvance],
            EmulatorId::MelonDs => &[System::Ds],
            EmulatorId::DuckStation => &[System::Ps1],
            EmulatorId::Pcsx2 => &[System::Ps2],
            EmulatorId::Ppsspp => &[System::Psp],
            EmulatorId::Dolphin => &[System::GameCube, System::Wii],
        }
    }

    /// Whether its program file is called `file` (lower case).
    fn is_program(self, file: &str) -> bool {
        if !file.ends_with(".exe") || file.contains("updater") || file.contains("uninst") {
            return false;
        }
        match self {
            EmulatorId::RetroArch => file == "retroarch.exe",
            EmulatorId::Mgba => file == "mgba.exe",
            EmulatorId::MelonDs => file == "melonds.exe",
            EmulatorId::DuckStation => file.starts_with("duckstation-qt") || file == "duckstation.exe",
            EmulatorId::Pcsx2 => file.starts_with("pcsx2"),
            EmulatorId::Ppsspp => file.starts_with("ppssppwindows"),
            EmulatorId::Dolphin => file == "dolphin.exe",
        }
    }

    /// Which emulator a program file is.
    fn of_program(file: &str) -> Option<EmulatorId> {
        let f = file.to_ascii_lowercase();
        Self::ALL.into_iter().find(|e| e.is_program(&f))
    }

    pub fn download(self) -> Shortcut {
        match self {
            EmulatorId::RetroArch => Shortcut::RetroArchDownload,
            EmulatorId::Mgba => Shortcut::MgbaDownload,
            EmulatorId::MelonDs => Shortcut::MelonDsDownload,
            EmulatorId::DuckStation => Shortcut::DuckStationDownload,
            EmulatorId::Pcsx2 => Shortcut::Pcsx2Download,
            EmulatorId::Ppsspp => Shortcut::PpssppDownload,
            EmulatorId::Dolphin => Shortcut::DolphinDownload,
        }
    }

    fn opens_zip(self) -> bool {
        matches!(self, EmulatorId::RetroArch | EmulatorId::Mgba | EmulatorId::MelonDs)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FoundBy {
    /// Windows lists it as installed.
    Installed,
    /// Its program is in a folder Kakusei looks in.
    Folder,
    /// The user picked its program.
    Picked,
}

/// An emulator on this PC.
#[derive(Debug, Clone)]
pub struct FoundEmulator {
    pub id: EmulatorId,
    pub exe: PathBuf,
    pub version: Option<String>,
    pub found_by: FoundBy,
    /// RetroArch's installed cores (file names without `_libretro.dll`).
    pub cores: Vec<String>,
}

impl FoundEmulator {
    fn plays(&self, s: System) -> bool {
        match self.id {
            EmulatorId::RetroArch => self.core_for(s).is_some(),
            id => id.systems().contains(&s),
        }
    }

    fn core_for(&self, s: System) -> Option<&str> {
        s.cores().iter().find(|c| self.cores.iter().any(|have| have == *c)).copied()
    }
}

/// RetroArch's installed cores (file names without `_libretro.dll`).
fn retroarch_cores(exe: &Path) -> Vec<String> {
    let mut cores: Vec<String> = fs::read_dir(retroarch_core_dir(exe))
        .map(|l| {
            l.flatten()
                .filter_map(|e| e.file_name().to_string_lossy().to_ascii_lowercase().strip_suffix("_libretro.dll").map(str::to_string))
                .collect()
        })
        .unwrap_or_default();
    cores.sort();
    cores
}

/// Emulator programs in `dir` and its folders, `depth` levels down.
fn programs_in(dir: &Path, depth: usize, out: &mut Vec<(EmulatorId, PathBuf)>) {
    let Ok(list) = fs::read_dir(dir) else { return };
    for e in list.flatten() {
        let Ok(ft) = e.file_type() else { continue };
        let name = e.file_name().to_string_lossy().to_string();
        if ft.is_dir() && depth > 0 && !name.starts_with('.') && !name.starts_with('$') {
            programs_in(&e.path(), depth - 1, out);
        } else if ft.is_file() {
            if let Some(id) = EmulatorId::of_program(&name) {
                out.push((id, e.path()));
            }
        }
    }
}

fn found(id: EmulatorId, exe: PathBuf, version: Option<String>, found_by: FoundBy) -> FoundEmulator {
    let cores = if id == EmulatorId::RetroArch { retroarch_cores(&exe) } else { Vec::new() };
    FoundEmulator { id, exe, version, found_by, cores }
}

/// Every emulator Kakusei can find: picked by the user, installed, or in the
/// usual folders (and the games folder). One of each; the user's pick wins.
pub fn find_emulators(cfg: &Config) -> Vec<FoundEmulator> {
    let mut out: Vec<FoundEmulator> = Vec::new();
    let add = |e: FoundEmulator, out: &mut Vec<FoundEmulator>| {
        if !out.iter().any(|o| o.id == e.id) && e.exe.is_file() {
            out.push(e);
        }
    };
    for p in &cfg.picked {
        let p = PathBuf::from(p);
        if let Some(id) = p.file_name().and_then(|n| EmulatorId::of_program(&n.to_string_lossy())) {
            add(found(id, p, None, FoundBy::Picked), &mut out);
        }
    }
    #[cfg(windows)]
    {
        for (id, exe, version) in windows::installed() {
            add(found(id, exe, version, FoundBy::Installed), &mut out);
        }
    }
    let mut places: Vec<(PathBuf, usize)> = Vec::new();
    if let Some(lib) = &cfg.library {
        places.push((PathBuf::from(lib), 3));
    }
    if let Some(home) = dirs::home_dir() {
        for d in ["Desktop", "Downloads", "Documents"] {
            places.push((home.join(d), 2));
        }
    }
    if let Some(local) = dirs::data_local_dir() {
        places.push((local.join("Programs"), 2));
    }
    #[cfg(windows)]
    {
        for d in [r"C:\RetroArch-Win64", r"C:\RetroArch", r"C:\Emulators", r"C:\Program Files", r"C:\Program Files (x86)\Steam\steamapps\common\RetroArch"] {
            places.push((PathBuf::from(d), 2));
        }
    }
    let mut programs = Vec::new();
    for (dir, depth) in places {
        programs_in(&dir, depth, &mut programs);
    }
    for (id, exe) in programs {
        add(found(id, exe, None, FoundBy::Folder), &mut out);
    }
    out
}

// ---------------------------------------------------------------- GB Studio

/// GB Studio, if it's installed: its version and program.
pub fn gb_studio() -> Option<(Option<String>, PathBuf)> {
    #[cfg(windows)]
    {
        windows::gb_studio()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

pub fn open_gb_studio() -> Result<(), String> {
    let (_, exe) = gb_studio().ok_or("GB Studio isn't installed. Get it from its page first.")?;
    std::process::Command::new(&exe)
        .current_dir(exe.parent().unwrap_or(Path::new(".")))
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Couldn't open GB Studio: {e}"))
}

// ---------------------------------------------------------------- settings

/// Kakusei's own settings for this page (not a change to the PC).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    pub library: Option<String>,
    /// Emulator programs the user picked.
    #[serde(default)]
    pub picked: Vec<String>,
    /// libretro core files the user picked, for Kakusei's window.
    #[serde(default)]
    pub cores: Vec<String>,
    /// When an admin turned on the built-in emulator (None: off).
    #[serde(default)]
    pub builtin_on_since: Option<u64>,
    /// Game id → when Play last started it (the newest `PLAYED_KEPT`).
    #[serde(default)]
    pub played: std::collections::BTreeMap<String, u64>,
}

/// How many games "Recently played" remembers.
const PLAYED_KEPT: usize = 50;

/// Notes that Play started `id` just now, for "Recently played". Best effort:
/// a game still starts when the note can't be saved.
pub(crate) fn mark_played(id: &str) {
    let mut c = load_config();
    c.played.insert(id.to_string(), crate::changes::now_unix());
    while c.played.len() > PLAYED_KEPT {
        let Some(oldest) = c.played.iter().min_by_key(|(_, at)| **at).map(|(k, _)| k.clone()) else { break };
        c.played.remove(&oldest);
    }
    let _ = save_config(&c);
}

fn config_path() -> PathBuf {
    data_dir().join("retro.json")
}

pub fn load_config() -> Config {
    fs::read_to_string(config_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_config(c: &Config) -> Result<(), String> {
    let p = config_path();
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(|e| format!("Couldn't save Kakusei's settings: {e}"))?;
    }
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(c).unwrap_or_default()).map_err(|e| format!("Couldn't save Kakusei's settings: {e}"))?;
    fs::rename(&tmp, &p).map_err(|e| format!("Couldn't save Kakusei's settings: {e}"))
}

/// Sets the games folder.
pub fn choose_library(path: &str) -> Result<RetroStatus, String> {
    let p = Path::new(path);
    if !p.is_dir() {
        return Err("That folder doesn't exist any more.".into());
    }
    let mut c = load_config();
    c.library = Some(p.to_string_lossy().to_string());
    save_config(&c)?;
    Ok(status())
}

/// Forgets the games folder (the files in it aren't touched).
pub fn forget_library() -> Result<RetroStatus, String> {
    let mut c = load_config();
    c.library = None;
    save_config(&c)?;
    Ok(status())
}

/// Adds an emulator program the user picked, if Kakusei recognises it.
pub fn add_emulator(path: &str) -> Result<(RetroStatus, String), String> {
    let p = Path::new(path);
    let file = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    if file.to_ascii_lowercase().ends_with(player::CORE_SUFFIX) {
        return add_core(p, &file);
    }
    let id = EmulatorId::of_program(&file).ok_or_else(|| {
        format!(
            "{file} isn't one of the emulators Kakusei knows ({}), or a libretro core file (name{}).",
            EmulatorId::ALL.iter().map(|e| e.name()).collect::<Vec<_>>().join(", "),
            player::CORE_SUFFIX
        )
    })?;
    if !p.is_file() {
        return Err("That file doesn't exist any more.".into());
    }
    let mut c = load_config();
    // One program per emulator: the new pick replaces an older one.
    c.picked.retain(|q| Path::new(q).file_name().and_then(|n| EmulatorId::of_program(&n.to_string_lossy())) != Some(id));
    c.picked.push(p.to_string_lossy().to_string());
    save_config(&c)?;
    Ok((status(), format!("Added {}.", id.name())))
}

/// Adds a libretro core file for Kakusei's window, if it's for a system the window plays.
fn add_core(p: &Path, file: &str) -> Result<(RetroStatus, String), String> {
    let name = player::core_name(p);
    let systems: Vec<&str> = System::ALL.into_iter().filter(|s| s.window_plays() && s.cores().contains(&name.as_str())).map(|s| s.name()).collect();
    if systems.is_empty() {
        return Err(format!("{file} isn't a core Kakusei's window uses. It uses cores for Game Boy, NES, SNES and Sega games, like mgba{}.", player::CORE_SUFFIX));
    }
    if !p.is_file() {
        return Err("That file doesn't exist any more.".into());
    }
    let mut c = load_config();
    c.cores.retain(|q| player::core_name(Path::new(q)) != name);
    c.cores.push(p.to_string_lossy().to_string());
    save_config(&c)?;
    Ok((status(), format!("Added the {name} core: Kakusei's window can play {} games with it.", systems.join(", "))))
}

// ---------------------------------------------------------------- status

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmulatorView {
    pub id: EmulatorId,
    pub name: String,
    pub found: bool,
    pub found_by: Option<FoundBy>,
    pub version: Option<String>,
    /// What it plays on this PC (RetroArch: with its installed cores).
    pub systems: Vec<String>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameView {
    /// Its path inside the games folder; what Play is given.
    pub id: String,
    pub title: String,
    pub size_bytes: u64,
    /// The emulator Play uses, if one can play it.
    pub plays_with: Option<String>,
    pub note: Option<String>,
    /// Kakusei's own window can play it (a core is here and it isn't zipped).
    pub window: bool,
    /// Cheats that are on for it (the list itself needs the admin password).
    pub cheats_on: usize,
    /// Patches that are on for it (the list itself needs the admin password).
    pub patches_on: usize,
    /// Creatures that are on for it (the list itself needs the admin password).
    pub creatures_on: usize,
    /// A Pokémon game the save editor knows.
    pub pokemon: Option<pokemon::Game>,
    /// Copies of its saves Kakusei keeps (Save backups).
    pub backups: usize,
    /// When Play last started it (unix seconds), for "Recently played".
    pub last_played: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemView {
    pub system: System,
    pub name: String,
    pub games: Vec<GameView>,
    /// The emulator its games play with on this PC.
    pub plays_with: Option<String>,
    /// The emulator to get when none can play them.
    pub get: Option<EmulatorRef>,
    /// What to do or know: a missing RetroArch core, a BIOS.
    pub notes: Vec<String>,
    /// Kakusei's window plays this system (it has no 3D).
    pub window_plays: bool,
    /// The core Kakusei's window uses for it ("mgba"), if there is one.
    pub window_core: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmulatorRef {
    pub id: EmulatorId,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryView {
    pub path: String,
    pub name: String,
    pub games: usize,
    /// Disc images and archives Kakusei couldn't place (file names).
    pub unknown: Vec<String>,
    pub truncated: bool,
    pub missing: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GbStudioView {
    pub installed: bool,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RetroStatus {
    pub library: Option<LibraryView>,
    pub systems: Vec<SystemView>,
    pub emulators: Vec<EmulatorView>,
    pub gb_studio: GbStudioView,
    /// This copy has the owner's admin password built in (`owner.rs`), so
    /// cheats, mods, creatures and save editing can be unlocked.
    pub admin_password: bool,
    /// Family controls keep the games Kakusei's window can play in it: Play
    /// doesn't open them in other emulators.
    pub window_only: bool,
    /// The built-in emulator (mGBA), which an admin turns on.
    pub builtin: builtin::BuiltinStatus,
    pub title: String,
    pub detail: String,
}

/// What Kakusei's window has to work with.
#[derive(Debug, Clone, Default)]
pub struct WindowFacts {
    /// Core files: picked by the user and in RetroArch's cores folder.
    pub cores: Vec<PathBuf>,
    /// Game id → cheats that are on.
    pub cheats_on: std::collections::BTreeMap<String, usize>,
    /// Game id → patches that are on.
    pub patches_on: std::collections::BTreeMap<String, usize>,
    /// Game id → creatures that are on.
    pub creatures_on: std::collections::BTreeMap<String, usize>,
    /// Game id → the Pokémon game it is (from its header).
    pub pokemon: std::collections::BTreeMap<String, pokemon::Game>,
    /// Game id → copies of its saves Kakusei keeps.
    pub backups: std::collections::BTreeMap<String, usize>,
    /// Game id → when Play last started it.
    pub played: std::collections::BTreeMap<String, u64>,
}

/// The emulator Play uses for a game: the system's own emulator first, then RetroArch.
fn pick(emus: &[FoundEmulator], system: System, zipped: bool) -> Option<&FoundEmulator> {
    let can = |e: &&FoundEmulator| e.plays(system) && (!zipped || e.id.opens_zip());
    emus.iter().filter(|e| e.id != EmulatorId::RetroArch).find(can).or_else(|| emus.iter().find(can))
}

fn plays_label(e: &FoundEmulator, s: System) -> String {
    match (e.id, e.core_for(s)) {
        (EmulatorId::RetroArch, Some(core)) => format!("RetroArch ({core})"),
        (id, _) => id.name().to_string(),
    }
}

/// Builds the page from what was found; `library` is the games folder and what's in it.
pub fn status_from(library: Option<(String, Option<Library>)>, emus: &[FoundEmulator], gb: Option<Option<String>>, window: &WindowFacts) -> RetroStatus {
    let retroarch = emus.iter().find(|e| e.id == EmulatorId::RetroArch);
    let mut systems: Vec<SystemView> = Vec::new();
    let mut lib_view = None;
    if let Some((path, lib)) = &library {
        let name = Path::new(path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| path.clone());
        let lib = lib.clone().unwrap_or_default();
        for s in System::ALL {
            let mut games: Vec<&FoundGame> = lib.games.iter().filter(|g| g.system == s).collect();
            games.sort_by_key(|g| g.title.to_lowercase());
            if games.is_empty() {
                continue;
            }
            let main = pick(emus, s, false);
            let window_core = player::core_for(&window.cores, s).map(|c| player::core_name(&c));
            let mut notes = Vec::new();
            if main.is_none() {
                if let (Some(ra), false) = (retroarch, s.cores().is_empty()) {
                    if !ra.plays(s) {
                        notes.push(format!(
                            "RetroArch can play these once it has a {} core: in RetroArch, Main Menu → Online Updater → Core Downloader → {}.",
                            s.name(),
                            s.core_download_name()
                        ));
                    }
                }
            }
            if let Some(n) = s.needs() {
                notes.push(n.into());
            }
            let views = games
                .iter()
                .map(|g| {
                    let e = pick(emus, s, g.zipped);
                    let note = match (e, g.zipped, main) {
                        (None, true, Some(m)) => Some(format!("Unzip it first: {} can't open .zip files.", m.id.name())),
                        _ => None,
                    };
                    GameView {
                        id: g.rel.clone(),
                        title: g.title.clone(),
                        size_bytes: g.size,
                        plays_with: e.map(|e| plays_label(e, s)),
                        note,
                        window: window_core.is_some() && !g.zipped,
                        cheats_on: window.cheats_on.get(&g.rel).copied().unwrap_or(0),
                        patches_on: window.patches_on.get(&g.rel).copied().unwrap_or(0),
                        creatures_on: window.creatures_on.get(&g.rel).copied().unwrap_or(0),
                        pokemon: window.pokemon.get(&g.rel).copied(),
                        backups: window.backups.get(&g.rel).copied().unwrap_or(0),
                        last_played: window.played.get(&g.rel).copied(),
                    }
                })
                .collect();
            // The emulator to get, unless it's here and only lacks a core.
            let get = (main.is_none() && !emus.iter().any(|e| e.id == s.suggested())).then(|| {
                let id = s.suggested();
                EmulatorRef { id, name: id.name().into() }
            });
            systems.push(SystemView {
                system: s,
                name: s.name().into(),
                games: views,
                plays_with: main.map(|e| plays_label(e, s)),
                get,
                notes,
                window_plays: s.window_plays(),
                window_core,
            });
        }
        lib_view = Some(LibraryView {
            path: path.clone(),
            name,
            games: lib.games.len(),
            unknown: lib.unknown.iter().take(20).cloned().collect(),
            truncated: lib.truncated,
            missing: library.as_ref().is_some_and(|(_, l)| l.is_none()),
        });
    }

    let emulators = EmulatorId::ALL
        .into_iter()
        .map(|id| {
            let e = emus.iter().find(|e| e.id == id);
            let systems: Vec<String> = match e {
                Some(e) if id == EmulatorId::RetroArch => System::ALL.into_iter().filter(|s| e.plays(*s)).map(|s| s.name().to_string()).collect(),
                _ => id.systems().iter().map(|s| s.name().to_string()).collect(),
            };
            let note = match (id, e) {
                (EmulatorId::RetroArch, Some(e)) if e.cores.is_empty() => {
                    Some("No cores yet: in RetroArch, Main Menu → Online Updater → Core Downloader.".to_string())
                }
                (EmulatorId::RetroArch, None) => Some("Plays many systems through cores you add in it.".to_string()),
                (EmulatorId::DuckStation, _) => Some("Needs a BIOS from your own PlayStation.".to_string()),
                (EmulatorId::Pcsx2, _) => Some("Needs a BIOS from your own PlayStation 2.".to_string()),
                _ => None,
            };
            EmulatorView {
                id,
                name: id.name().into(),
                found: e.is_some(),
                found_by: e.map(|e| e.found_by),
                version: e.and_then(|e| e.version.clone()),
                systems,
                note,
            }
        })
        .collect();

    let total: usize = systems.iter().map(|s| s.games.len()).sum();
    let playable: usize = systems.iter().flat_map(|s| &s.games).filter(|g| g.plays_with.is_some() || g.window).count();
    let (title, detail) = match &lib_view {
        None => (
            "Choose your games folder".to_string(),
            "Point Kakusei at the folder with your own game files: ROMs and disc images you copied from games you own, or homebrew made to share. Kakusei never downloads games.".to_string(),
        ),
        Some(l) if l.missing => (format!("Can't open {}", l.name), "The games folder was moved, renamed or is on a drive that isn't connected. Choose it again.".to_string()),
        Some(l) if total == 0 => (
            format!("No games found in {}", l.name),
            "Kakusei looks for Game Boy, NES, SNES, N64, DS, Sega, PlayStation, PSP, GameCube and Wii game files, up to 5 folders deep.".to_string(),
        ),
        Some(_) if playable == total => (
            format!("{total} game{} ready to play", if total == 1 { "" } else { "s" }),
            "Press Play to start a game in its emulator.".to_string(),
        ),
        Some(_) => (
            format!("{playable} of {total} games ready to play"),
            "The rest need an emulator (or a RetroArch core): each system below says which to get.".to_string(),
        ),
    };
    RetroStatus {
        library: lib_view,
        systems,
        emulators,
        gb_studio: GbStudioView { installed: gb.is_some(), version: gb.flatten() },
        admin_password: false,
        window_only: false,
        builtin: builtin::BuiltinStatus::default(),
        title,
        detail,
    }
}

pub fn status() -> RetroStatus {
    let cfg = load_config();
    let emus = find_emulators(&cfg);
    let library = cfg.library.clone().map(|p| {
        let path = Path::new(&p);
        let lib = path.is_dir().then(|| scan_library(path));
        (p, lib)
    });
    let ra = emus.iter().find(|e| e.id == EmulatorId::RetroArch).map(|e| e.exe.clone());
    // Pokémon games, from the header of each Game Boy and GBA game.
    let pokemon = library
        .as_ref()
        .and_then(|(root, lib)| lib.as_ref().map(|l| (root, l)))
        .map(|(root, lib)| {
            lib.games
                .iter()
                .filter(|g| !g.zipped && matches!(g.system, System::GameBoy | System::GameBoyColor | System::GameBoyAdvance))
                .filter_map(|g| game_file(Path::new(root), &g.rel).ok().and_then(|f| pokemon::Game::of_file(&f)).map(|p| (g.rel.clone(), p)))
                .collect()
        })
        .unwrap_or_default();
    let window = WindowFacts {
        cores: player::core_files(&cfg, ra.as_deref()),
        cheats_on: cheats::on_counts(),
        patches_on: patches::on_counts(),
        creatures_on: pokemon::creatures::on_counts(),
        pokemon,
        backups: saves::counts(),
        played: cfg.played.clone(),
    };
    let mut s = status_from(library, &emus, gb_studio().map(|(v, _)| v), &window);
    let family = crate::family::load().ok().flatten();
    s.admin_password = crate::owner::is_set();
    s.window_only = family.is_some_and(|f| f.settings.retro_window_only);
    s.builtin = builtin::status();
    s
}

/// Family controls' rule: the games Kakusei's window can play only open there.
fn window_only() -> bool {
    crate::family::load().ok().flatten().is_some_and(|f| f.settings.retro_window_only)
}

/// Why Play may not open a game in another emulator: Family controls keep
/// the systems Kakusei's window plays in it.
fn kept_in_window(system: System, rule: bool, has_core: bool, zipped: bool) -> Result<(), String> {
    if !rule || !system.window_plays() {
        return Ok(());
    }
    let what = if zipped {
        "Kakusei's window can't open .zip files yet: unzip the game first.".to_string()
    } else if !has_core {
        format!(
            "Kakusei's window needs a {} core first: get one in RetroArch (Online Updater → Core Downloader → {}), or add a core file.{}",
            system.name(),
            system.core_download_name(),
            builtin::hint(system)
        )
    } else {
        "Press Play to open it there.".to_string()
    };
    Err(format!(
        "Family controls keep {} games in Kakusei's window, so only the cheats and mods added there are used. {what}",
        system.name()
    ))
}

// ---------------------------------------------------------------- play

/// The command line that starts `game` in `emu`.
fn command_for(emu: &FoundEmulator, system: System, game: &Path) -> Result<Vec<std::ffi::OsString>, String> {
    let g = game.as_os_str().to_owned();
    Ok(match emu.id {
        EmulatorId::RetroArch => {
            let core = emu.core_for(system).ok_or("RetroArch has no core for this game.")?;
            let dir = retroarch_core_dir(&emu.exe);
            let file = dir.join(format!("{core}_libretro.dll"));
            vec!["-L".into(), file.into_os_string(), g]
        }
        EmulatorId::Dolphin => vec!["-e".into(), g],
        _ => vec![g],
    })
}

/// The folder RetroArch's config names for its cores (":" = next to RetroArch).
fn retroarch_core_dir(exe: &Path) -> PathBuf {
    let base = exe.parent().unwrap_or(Path::new(""));
    if let Ok(cfg) = fs::read_to_string(base.join("retroarch.cfg")) {
        for line in cfg.lines() {
            if let Some((k, v)) = line.split_once('=') {
                if k.trim() == "libretro_directory" {
                    let v = v.trim().trim_matches('"');
                    if let Some(r) = v.strip_prefix(':') {
                        return base.join(r.trim_start_matches(['\\', '/']));
                    }
                    if !v.is_empty() {
                        return PathBuf::from(v);
                    }
                }
            }
        }
    }
    base.join("cores")
}

/// The game file for `id`, only if it's inside the games folder.
fn game_file(root: &Path, id: &str) -> Result<PathBuf, String> {
    let gone = || "That game isn't in your games folder any more. Press Check again.".to_string();
    if id.split('/').any(|p| p == ".." || p.is_empty()) || id.contains('\\') || id.contains(':') {
        return Err(gone());
    }
    let real_root = root.canonicalize().map_err(|_| "Your games folder can't be opened. Choose it again.".to_string())?;
    let file = id.split('/').fold(root.to_path_buf(), |p, part| p.join(part));
    let real = file.canonicalize().map_err(|_| gone())?;
    if !real.starts_with(&real_root) || !real.is_file() {
        return Err(gone());
    }
    // Emulators get the plain path: some can't open Windows' \\?\ form.
    Ok(file)
}

/// The game file for `id` in the games folder.
pub(crate) fn game_path(id: &str) -> Result<PathBuf, String> {
    let root = load_config().library.ok_or("Choose your games folder first.")?;
    game_file(Path::new(&root), id)
}

/// Which system a game in the games folder is for.
pub(crate) fn game_system(id: &str) -> Result<System, String> {
    let root = load_config().library.ok_or("Choose your games folder first.")?;
    let file = game_file(Path::new(&root), id)?;
    let folders: Vec<String> = id.split('/').map(str::to_string).collect();
    match recognise(&file, &folders[..folders.len() - 1]) {
        Kind::Game { system, .. } => Ok(system),
        _ => Err("Kakusei doesn't recognise that file as a game.".into()),
    }
}

/// Starts a game from the games folder in the emulator that plays it.
/// Returns what was started ("Tobu Tobu Girl Deluxe in mGBA").
pub fn play(id: &str) -> Result<String, String> {
    let cfg = load_config();
    let root = cfg.library.clone().ok_or("Choose your games folder first.")?;
    let file = game_file(Path::new(&root), id)?;
    let folders: Vec<String> = id.split('/').map(str::to_string).collect();
    let folders = &folders[..folders.len() - 1];
    let (system, zipped) = match recognise(&file, folders) {
        Kind::Game { system, zipped } => (system, zipped),
        _ => return Err("Kakusei doesn't recognise that file as a game.".into()),
    };
    // Both would write the same save, each over what the other saved.
    if player::is_open(&player::save_path(&file)) {
        return Err(format!(
            "{} is open in Kakusei's window. Close it there first, so the two don't save over each other.",
            title_of(&file)
        ));
    }
    let emus = find_emulators(&cfg);
    if window_only() {
        let ra = emus.iter().find(|e| e.id == EmulatorId::RetroArch).map(|e| e.exe.as_path());
        let has_core = player::core_for(&player::core_files(&cfg, ra), system).is_some();
        kept_in_window(system, true, has_core, zipped)?;
    }
    let emu = pick(&emus, system, zipped).ok_or_else(|| format!("No emulator on this PC plays {} games yet.", system.name()))?;
    let args = command_for(emu, system, &file)?;
    // Another emulator writes the save next to the game; keep a copy first.
    let _ = saves::snapshot(id, &player::save_path(&file), saves::Reason::OtherEmulator);
    std::process::Command::new(&emu.exe)
        .args(args)
        .current_dir(emu.exe.parent().unwrap_or(Path::new(".")))
        .spawn()
        .map_err(|e| format!("Couldn't start {}: {e}", emu.id.name()))?;
    mark_played(id);
    Ok(format!("{} in {}", title_of(&file), plays_label(emu, system)))
}

// ---------------------------------------------------------------- samples

/// The sample PC: a games folder of homebrew, mGBA installed, RetroArch with
/// a Game Boy and a SNES core but no NES core, and GB Studio not installed.
pub fn sample_status() -> RetroStatus {
    let g = |rel: &str, system, size| FoundGame {
        rel: rel.into(),
        title: title_of(Path::new(rel)),
        system,
        size,
        zipped: false,
    };
    let lib = Library {
        games: vec![
            g("Game Boy/uCity.gb", System::GameBoy, 1_048_576),
            g("Game Boy/My First Game.gb", System::GameBoy, 524_288),
            g("Game Boy Color/Tobu Tobu Girl Deluxe.gbc", System::GameBoyColor, 1_048_576),
            g("Game Boy Color/Infinity.gbc", System::GameBoyColor, 4_194_304),
            g("GBA/Goodboy Galaxy (Demo).gba", System::GameBoyAdvance, 16_777_216),
            g("GBA/Pokemon Emerald.gba", System::GameBoyAdvance, 16_777_216),
            g("NES/Micro Mages.nes", System::Nes, 40_976),
            g("NES/Alter Ego.nes", System::Nes, 40_976),
        ],
        unknown: vec!["backup.7z".into()],
        truncated: false,
    };
    let emus = vec![
        FoundEmulator {
            id: EmulatorId::Mgba,
            exe: PathBuf::from(r"C:\Program Files\mGBA\mGBA.exe"),
            version: Some("0.10.5".into()),
            found_by: FoundBy::Installed,
            cores: Vec::new(),
        },
        FoundEmulator {
            id: EmulatorId::RetroArch,
            exe: PathBuf::from(r"C:\RetroArch-Win64\retroarch.exe"),
            version: Some("1.21.0".into()),
            found_by: FoundBy::Installed,
            cores: vec!["gambatte".into(), "mgba".into(), "snes9x".into()],
        },
    ];
    let core = |c: &str| PathBuf::from(format!(r"C:\RetroArch-Win64\cores\{c}{}", player::CORE_SUFFIX));
    let window = WindowFacts {
        cores: vec![core("gambatte"), core("mgba"), core("snes9x")],
        cheats_on: [("GBA/Goodboy Galaxy (Demo).gba".to_string(), 2)].into_iter().collect(),
        patches_on: [("GBA/Goodboy Galaxy (Demo).gba".to_string(), 1)].into_iter().collect(),
        creatures_on: [("GBA/Pokemon Emerald.gba".to_string(), 1)].into_iter().collect(),
        pokemon: [("GBA/Pokemon Emerald.gba".to_string(), pokemon::Game::Emerald)].into_iter().collect(),
        backups: [("GBA/Pokemon Emerald.gba".to_string(), 12), ("Game Boy/uCity.gb".to_string(), 3)].into_iter().collect(),
        played: {
            let now = crate::changes::now_unix();
            [
                ("GBA/Pokemon Emerald.gba".to_string(), now - 2 * 3600),
                ("Game Boy Color/Tobu Tobu Girl Deluxe.gbc".to_string(), now - 26 * 3600),
                ("Game Boy/uCity.gb".to_string(), now - 3 * 86_400),
            ]
            .into_iter()
            .collect()
        },
    };
    let mut s = status_from(Some((r"D:\Games\Retro".into(), Some(lib))), &emus, None, &window);
    s.admin_password = true;
    s.builtin = builtin::BuiltinStatus { available: true, ..builtin::status_of(&Config::default()) };
    s
}

/// The sample before a games folder is chosen.
pub fn sample_status_empty() -> RetroStatus {
    let mut s = sample_status();
    let fresh = status_from(None, &[], None, &WindowFacts::default());
    s.library = None;
    s.systems = Vec::new();
    s.title = fresh.title;
    s.detail = fresh.detail;
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write(dir: &Path, rel: &str, bytes: &[u8]) -> PathBuf {
        let p = dir.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(&p, bytes).unwrap();
        p
    }

    /// An ISO 9660 image whose SYSTEM.CNF starts with `cnf`.
    fn iso(system_id: &str, cnf: &str) -> Vec<u8> {
        let mut d = vec![0u8; 24 * 2048];
        let pvd = 16 * 2048;
        d[pvd] = 1;
        d[pvd + 1..pvd + 6].copy_from_slice(b"CD001");
        let sid = format!("{system_id:<32}");
        d[pvd + 8..pvd + 40].copy_from_slice(sid.as_bytes());
        // Root directory record: extent at sector 20, one sector long.
        let root = pvd + 156;
        d[root] = 34;
        d[root + 2..root + 6].copy_from_slice(&20u32.to_le_bytes());
        d[root + 10..root + 14].copy_from_slice(&2048u32.to_le_bytes());
        // In it: SYSTEM.CNF;1 at sector 22.
        let rec = 20 * 2048;
        let name = b"SYSTEM.CNF;1";
        d[rec] = (33 + name.len() + 1) as u8;
        d[rec + 2..rec + 6].copy_from_slice(&22u32.to_le_bytes());
        d[rec + 32] = name.len() as u8;
        d[rec + 33..rec + 33 + name.len()].copy_from_slice(name);
        d[22 * 2048..22 * 2048 + cnf.len()].copy_from_slice(cnf.as_bytes());
        d
    }

    #[test]
    fn recently_played_keeps_the_newest_50_and_shows_on_each_game() {
        crate::changes::tests::with_temp_data_dir(|| {
            let lib = tempfile::tempdir().unwrap();
            write(lib.path(), "Game Boy/uCity.gb", &[0; 512]);
            write(lib.path(), "Game Boy/My First Game.gb", &[0; 512]);
            let mut c = Config { library: Some(lib.path().to_string_lossy().to_string()), ..Config::default() };
            c.played = (1..=PLAYED_KEPT as u64).map(|i| (format!("old/{i:02}.gb"), i)).collect();
            save_config(&c).unwrap();
            mark_played("Game Boy/uCity.gb");
            let played = load_config().played;
            assert_eq!(played.len(), PLAYED_KEPT);
            assert!(!played.contains_key("old/01.gb"), "the oldest goes");
            assert!(played["Game Boy/uCity.gb"] >= crate::changes::now_unix() - 5);
            let games: Vec<GameView> = status().systems.into_iter().flat_map(|s| s.games).collect();
            let at = |t: &str| games.iter().find(|g| g.title == t).unwrap().last_played;
            assert!(at("uCity").is_some());
            assert_eq!(at("My First Game"), None);
        });
    }

    #[test]
    fn discs_are_told_apart_by_their_headers() {
        let t = tempfile::tempdir().unwrap();
        let sys = |rel: &str, bytes: &[u8]| match recognise(&write(t.path(), rel, bytes), &[]) {
            Kind::Game { system, .. } => Some(system),
            _ => None,
        };
        assert_eq!(sys("a.iso", &iso("PLAYSTATION", "BOOT2 = cdrom0:\\SLUS_200.62;1")), Some(System::Ps2));
        assert_eq!(sys("b.iso", &iso("PLAYSTATION", "BOOT = cdrom:\\SCUS_944.26;1")), Some(System::Ps1));
        assert_eq!(sys("c.iso", &iso("PSP GAME", "")), Some(System::Psp));
        let mut gc = vec![0u8; 0x40];
        gc[0x1C..0x20].copy_from_slice(&[0xC2, 0x33, 0x9F, 0x3D]);
        assert_eq!(sys("d.iso", &gc), Some(System::GameCube));
        let mut wii = vec![0u8; 0x40];
        wii[0x18..0x1C].copy_from_slice(&[0x5D, 0x1C, 0x9E, 0xA3]);
        assert_eq!(sys("e.iso", &wii), Some(System::Wii));
        let mut rvz = b"RVZ\x01".to_vec();
        rvz.resize(0x4C, 0);
        rvz[0x48..0x4C].copy_from_slice(&2u32.to_be_bytes());
        assert_eq!(sys("f.rvz", &rvz), Some(System::Wii));
        let mut chd = b"MComprHD".to_vec();
        chd.resize(0x80, 0);
        chd[12..16].copy_from_slice(&5u32.to_be_bytes());
        chd[0x30..0x38].copy_from_slice(&0x7Cu64.to_be_bytes());
        chd[0x7C..0x80].copy_from_slice(b"DVD ");
        assert_eq!(sys("g.chd", &chd), Some(System::Ps2));
        // An ISO Kakusei can't place is listed as unknown, not guessed.
        assert!(matches!(recognise(&write(t.path(), "h.iso", &[0u8; 100]), &[]), Kind::Unknown));
    }

    #[test]
    fn the_games_folder_is_read_and_grouped() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path();
        write(root, "Game Boy/uCity.gb", &[0; 32]);
        write(root, "gba/Goodboy_Galaxy.gba", &[0; 64]);
        write(root, "psx/Spyro/Spyro.cue", b"FILE \"Spyro.bin\" BINARY");
        write(root, "psx/Spyro/Spyro.bin", &[0; 16]);
        write(root, "psx/Spyro/Spyro.chd", &[0; 16]); // the same game twice: listed once
        write(root, "Saturn/Nights.cue", b""); // a system Kakusei doesn't place
        write(root, "Genesis/Sonic.bin", &[0; 16]); // .bin counts in a Genesis folder
        write(root, "saves/uCity.sav", &[0; 8]);
        write(root, "PSP/Homebrew/EBOOT.PBP", &[0; 8]);
        let mut zip = b"PK\x03\x04".to_vec();
        zip.extend_from_slice(&[0; 22]);
        zip.extend_from_slice(&(9u16).to_le_bytes());
        zip.extend_from_slice(&[0, 0]);
        zip.extend_from_slice(b"Alter.nes");
        write(root, "Alter Ego.zip", &zip);
        write(root, "backup.7z", &[0; 8]);
        write(root, ".hidden/x.gb", &[0; 8]);
        let lib = scan_library(root);
        let got: Vec<(&str, System, bool)> = lib.games.iter().map(|g| (g.rel.as_str(), g.system, g.zipped)).collect();
        assert_eq!(
            got,
            vec![
                ("Game Boy/uCity.gb", System::GameBoy, false),
                ("gba/Goodboy_Galaxy.gba", System::GameBoyAdvance, false),
                ("Alter Ego.zip", System::Nes, true),
                ("Genesis/Sonic.bin", System::MegaDrive, false),
                ("psx/Spyro/Spyro.chd", System::Ps1, false),
                ("PSP/Homebrew/EBOOT.PBP", System::Psp, false),
            ]
        );
        assert_eq!(lib.games[1].title, "Goodboy Galaxy");
        assert_eq!(lib.games[5].title, "Homebrew");
        assert_eq!(lib.unknown, vec!["backup.7z".to_string()]);
    }

    #[test]
    fn play_only_starts_files_inside_the_games_folder() {
        let t = tempfile::tempdir().unwrap();
        let root = t.path().join("games");
        write(&root, "gb/a.gb", &[0; 8]);
        write(t.path(), "outside.gb", &[0; 8]);
        assert!(game_file(&root, "gb/a.gb").is_ok());
        for bad in ["../outside.gb", "gb/../../outside.gb", "gb\\a.gb", "C:/Windows/notepad.exe", "/etc/passwd", "gb/missing.gb", "gb"] {
            assert!(game_file(&root, bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn emulators_are_recognised_by_their_program_only() {
        assert_eq!(EmulatorId::of_program("mGBA.exe"), Some(EmulatorId::Mgba));
        assert_eq!(EmulatorId::of_program("duckstation-qt-x64-ReleaseLTCG.exe"), Some(EmulatorId::DuckStation));
        assert_eq!(EmulatorId::of_program("pcsx2-qt.exe"), Some(EmulatorId::Pcsx2));
        assert_eq!(EmulatorId::of_program("PPSSPPWindows64.exe"), Some(EmulatorId::Ppsspp));
        assert_eq!(EmulatorId::of_program("Dolphin.exe"), Some(EmulatorId::Dolphin));
        assert_eq!(EmulatorId::of_program("retroarch.exe"), Some(EmulatorId::RetroArch));
        assert_eq!(EmulatorId::of_program("Updater.exe"), None);
        assert_eq!(EmulatorId::of_program("pcsx2-updater.exe"), None);
        assert_eq!(EmulatorId::of_program("cmd.exe"), None);
        assert_eq!(EmulatorId::of_program("mGBA.exe.lnk"), None);
    }

    #[test]
    fn retroarch_cores_and_command_lines() {
        let t = tempfile::tempdir().unwrap();
        let exe = write(t.path(), "RetroArch/retroarch.exe", b"");
        write(t.path(), "RetroArch/mycores/gambatte_libretro.dll", b"");
        write(t.path(), "RetroArch/retroarch.cfg", b"libretro_directory = \":\\mycores\"\n");
        let ra = found(EmulatorId::RetroArch, exe.clone(), None, FoundBy::Folder);
        assert_eq!(ra.cores, vec!["gambatte".to_string()]);
        assert!(ra.plays(System::GameBoyColor) && !ra.plays(System::Nes));
        let args = command_for(&ra, System::GameBoy, Path::new("x.gb")).unwrap();
        assert_eq!(args[0], "-L");
        assert!(args[1].to_string_lossy().replace('\\', "/").ends_with("mycores/gambatte_libretro.dll"), "{args:?}");
        let dolphin = FoundEmulator { id: EmulatorId::Dolphin, exe, version: None, found_by: FoundBy::Picked, cores: vec![] };
        assert_eq!(command_for(&dolphin, System::Wii, Path::new("w.rvz")).unwrap(), vec!["-e", "w.rvz"]);
    }

    #[test]
    fn family_controls_keep_window_games_in_the_window() {
        // Off, or a system the window doesn't play: other emulators are fine.
        assert!(kept_in_window(System::GameBoyAdvance, false, true, false).is_ok());
        assert!(kept_in_window(System::Ps2, true, false, false).is_ok());
        // On: Play in mGBA is refused, with what to do instead.
        let e = kept_in_window(System::GameBoyAdvance, true, true, false).unwrap_err();
        assert!(e.starts_with("Family controls keep Game Boy Advance games in Kakusei's window") && e.ends_with("Press Play to open it there."), "{e}");
        let e = kept_in_window(System::Nes, true, false, false).unwrap_err();
        assert!(e.contains("needs a NES core first"), "{e}");
        let e = kept_in_window(System::GameBoy, true, true, true).unwrap_err();
        assert!(e.contains("unzip the game first"), "{e}");
    }

    #[test]
    fn sample_page() {
        let s = sample_status();
        assert_eq!(s.title, "6 of 8 games ready to play");
        let by = |n: &str| s.systems.iter().find(|x| x.name == n).unwrap();
        assert_eq!(by("Game Boy").plays_with.as_deref(), Some("mGBA"), "the system's own emulator before RetroArch");
        assert_eq!(by("Game Boy").games[0].title, "My First Game", "sorted by title");
        let nes = by("NES");
        assert!(nes.plays_with.is_none());
        assert!(nes.get.is_none(), "RetroArch is here; it only lacks a core");
        assert!(nes.notes[0].contains("Nintendo - NES / Famicom (Mesen)"), "{:?}", nes.notes);
        let ra = s.emulators.iter().find(|e| e.id == EmulatorId::RetroArch).unwrap();
        assert_eq!(ra.systems, vec!["Game Boy", "Game Boy Color", "Game Boy Advance", "Super NES"]);
        // Kakusei's window: RetroArch's cores, nothing for NES.
        assert_eq!(by("Game Boy").window_core.as_deref(), Some("gambatte"));
        assert_eq!(by("Game Boy Advance").window_core.as_deref(), Some("mgba"));
        assert!(by("Game Boy Advance").games[0].window);
        assert_eq!(by("Game Boy Advance").games[0].cheats_on, 2);
        let emerald = &by("Game Boy Advance").games[1];
        assert_eq!((emerald.title.as_str(), emerald.pokemon), ("Pokemon Emerald", Some(pokemon::Game::Emerald)));
        assert_eq!(by("Game Boy Advance").games[0].pokemon, None);
        assert!(nes.window_plays && nes.window_core.is_none() && !nes.games[0].window);
        assert!(s.admin_password);
        assert!(s.emulators.iter().find(|e| e.id == EmulatorId::DuckStation).is_some_and(|e| !e.found));
        assert!(!s.gb_studio.installed);
        assert_eq!(s.library.as_ref().unwrap().unknown, vec!["backup.7z"]);
        assert_eq!(sample_status_empty().title, "Choose your games folder");
    }
}
