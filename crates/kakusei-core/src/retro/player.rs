//! Kakusei's own player window: plays a game from the games folder with a
//! libretro emulator core that's already on this PC (one from RetroArch's
//! cores folder, or a core file the user picked).
//!
//! - Kakusei bundles no emulator and downloads none: the core is the user's.
//! - The player is its own process (`kakusei --player <ticket>`), so a core
//!   that crashes takes only the player down, never Kakusei.
//! - Saves go next to the game as `<game>.sav`, the file mGBA uses too, so a
//!   game can move between the two. Quick saves (F5/F8) stay in Kakusei's
//!   data folder.
//! - Cheats that are on (see `cheats`) are handed to the core at the start.
//!
//! This file is the part that can be tested anywhere: loading the core,
//! answering its questions, frames, sound, buttons, saves. The window, the
//! sound device and the keyboard live in the app (`src-tauri/src/player.rs`).

use std::collections::HashMap;
use std::ffi::{c_char, c_int, c_uint, c_void, CStr, CString};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use serde::{Deserialize, Serialize};

use super::{game_file, load_config, recognise, retroarch_core_dir, title_of, Config, EmulatorId, Kind, System};
use crate::changes::data_dir;
use crate::playstation::Reading;

/// Core file names end with this ("mgba_libretro.dll").
#[cfg(windows)]
pub const CORE_SUFFIX: &str = "_libretro.dll";
#[cfg(not(windows))]
pub const CORE_SUFFIX: &str = "_libretro.so";

/// The largest game file the window loads into memory.
const MAX_GAME: u64 = 128 * 1024 * 1024;

impl System {
    /// Whether Kakusei's window plays it. Only systems whose cores draw
    /// without a graphics card API (the window has no 3D).
    pub fn window_plays(self) -> bool {
        matches!(
            self,
            System::GameBoy
                | System::GameBoyColor
                | System::GameBoyAdvance
                | System::Nes
                | System::Snes
                | System::MegaDrive
                | System::MasterSystem
                | System::GameGear
        )
    }
}

// ---------------------------------------------------------------- buttons

/// Button bits, numbered like libretro's joypad ids.
pub mod button {
    pub const B: u16 = 1 << 0;
    pub const Y: u16 = 1 << 1;
    pub const SELECT: u16 = 1 << 2;
    pub const START: u16 = 1 << 3;
    pub const UP: u16 = 1 << 4;
    pub const DOWN: u16 = 1 << 5;
    pub const LEFT: u16 = 1 << 6;
    pub const RIGHT: u16 = 1 << 7;
    pub const A: u16 = 1 << 8;
    pub const X: u16 = 1 << 9;
    pub const L: u16 = 1 << 10;
    pub const R: u16 = 1 << 11;
}

/// An Xbox-style controller's buttons (XInput) as Nintendo buttons, by
/// position: the bottom face button is B, the right one A. The left stick
/// works as the D-pad.
pub fn xinput_buttons(w: u16, lx: i16, ly: i16) -> u16 {
    const DEAD: i16 = 12_000;
    let map: [(u16, u16); 12] = [
        (0x0001, button::UP),
        (0x0002, button::DOWN),
        (0x0004, button::LEFT),
        (0x0008, button::RIGHT),
        (0x0010, button::START),
        (0x0020, button::SELECT),
        (0x0100, button::L),
        (0x0200, button::R),
        (0x1000, button::B),
        (0x2000, button::A),
        (0x4000, button::Y),
        (0x8000, button::X),
    ];
    let mut b = map.iter().filter(|(x, _)| w & x != 0).fold(0, |acc, (_, n)| acc | n);
    if lx < -DEAD {
        b |= button::LEFT;
    }
    if lx > DEAD {
        b |= button::RIGHT;
    }
    if ly > DEAD {
        b |= button::UP;
    }
    if ly < -DEAD {
        b |= button::DOWN;
    }
    b
}

/// The buttons held on every connected Xbox-style controller.
#[cfg(windows)]
pub fn controller_buttons() -> u16 {
    use windows::Win32::UI::Input::XboxController::{XInputGetState, XINPUT_STATE};
    let mut b = 0;
    for i in 0..4u32 {
        let mut s = XINPUT_STATE::default();
        // SAFETY: `s` is a valid XINPUT_STATE for the call to fill.
        if unsafe { XInputGetState(i, &mut s) } == 0 {
            let g = s.Gamepad;
            b |= xinput_buttons(g.wButtons.0, g.sThumbLX, g.sThumbLY);
        }
    }
    b
}

#[cfg(not(windows))]
pub fn controller_buttons() -> u16 {
    0
}

/// A PlayStation controller's buttons as Nintendo buttons, by position like
/// `xinput_buttons`: cross (bottom) is B, circle (right) A, square Y and
/// triangle X; Options is Start and Create (Share on a PS4 controller)
/// Select. The left stick works as the D-pad.
pub fn playstation_buttons(r: &Reading) -> u16 {
    use crate::playstation::buttons as ps;
    // About the same share of the stick's travel as XInput's dead zone.
    const DEAD: u8 = 47;
    let [face, shoulders, _] = r.buttons;
    let mut b = match face & 0x0F {
        0 => button::UP,
        1 => button::UP | button::RIGHT,
        2 => button::RIGHT,
        3 => button::DOWN | button::RIGHT,
        4 => button::DOWN,
        5 => button::DOWN | button::LEFT,
        6 => button::LEFT,
        7 => button::UP | button::LEFT,
        _ => 0,
    };
    let map: [(u8, u8, u16); 8] = [
        (face, ps::SQUARE, button::Y),
        (face, ps::CROSS, button::B),
        (face, ps::CIRCLE, button::A),
        (face, ps::TRIANGLE, button::X),
        (shoulders, ps::L1, button::L),
        (shoulders, ps::R1, button::R),
        (shoulders, ps::CREATE, button::SELECT),
        (shoulders, ps::OPTIONS, button::START),
    ];
    b = map.iter().filter(|(byte, bit, _)| byte & bit != 0).fold(b, |acc, (_, _, n)| acc | n);
    if r.lx < 128 - DEAD {
        b |= button::LEFT;
    }
    if r.lx > 128 + DEAD {
        b |= button::RIGHT;
    }
    if r.ly < 128 - DEAD {
        b |= button::UP;
    }
    if r.ly > 128 + DEAD {
        b |= button::DOWN;
    }
    b
}

/// Every controller Kakusei's window can read: Xbox-style ones (XInput) and
/// PlayStation ones (read from what they send, as the PlayStation page does).
pub struct Controllers {
    playstation: crate::playstation::Watch,
}

impl Controllers {
    pub fn start() -> Controllers {
        Controllers { playstation: crate::playstation::Watch::start() }
    }

    /// The buttons held on all of them.
    pub fn buttons(&self) -> u16 {
        self.playstation.readings().iter().fold(controller_buttons(), |b, r| b | playstation_buttons(r))
    }
}

// ---------------------------------------------------------------- window

/// What Kakusei's window remembers from one game to the next: where it was,
/// how big it was for each screen size, full screen, and the sound.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct WindowPrefs {
    /// Its top-left corner on the desktop, in physical pixels.
    pub position: Option<(i32, i32)>,
    /// Its inside size in logical pixels, by the game's screen size ("240x160"),
    /// since a Game Boy game wants a different shape from a GBA one.
    pub sizes: std::collections::BTreeMap<String, (f64, f64)>,
    pub full_screen: bool,
    /// 0–100.
    pub volume: u8,
    pub muted: bool,
    /// Click for A, right-click for B, the wheel for up and down
    /// (`controls::mouse_button`).
    pub mouse_play: bool,
    /// The on-screen buttons under the game.
    pub buttons_bar: bool,
    /// The game waits while another window is in front.
    pub pause_in_background: bool,
    /// Holding A presses it again and again.
    pub turbo_a: bool,
    /// How many times faster fast forward runs (`controls::FAST_SPEEDS`).
    pub fast_speed: u8,
}

impl Default for WindowPrefs {
    fn default() -> Self {
        WindowPrefs {
            position: None,
            sizes: Default::default(),
            full_screen: false,
            volume: 100,
            muted: false,
            mouse_play: false,
            buttons_bar: false,
            pause_in_background: true,
            turbo_a: false,
            fast_speed: 3,
        }
    }
}

/// How much louder or quieter one press of + or − makes the game.
pub const VOLUME_STEP: i16 = 10;

impl WindowPrefs {
    fn path() -> PathBuf {
        data_dir().join("player").join("window.json")
    }

    /// What was saved, or the defaults when nothing was (or it can't be read).
    pub fn load() -> WindowPrefs {
        let mut p: WindowPrefs = fs::read(Self::path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        p.volume = p.volume.min(100);
        if !super::controls::FAST_SPEEDS.contains(&p.fast_speed) {
            p.fast_speed = 3;
        }
        p.sizes.retain(|_, (w, h)| w.is_finite() && h.is_finite() && *w >= 1.0 && *h >= 1.0);
        p
    }

    pub fn save(&self) -> Result<(), String> {
        let path = Self::path();
        let dir = path.parent().ok_or("No folder for the window's settings.")?;
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, serde_json::to_vec_pretty(self).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        fs::rename(&tmp, &path).map_err(|e| e.to_string())
    }

    /// The key `sizes` keeps a game's window size under.
    pub fn size_key(base_width: u32, base_height: u32) -> String {
        format!("{base_width}x{base_height}")
    }

    /// What the sound is multiplied by: nothing while muted, and quieter
    /// faster at the low end, the way ears hear it.
    pub fn gain(&self) -> f32 {
        if self.muted {
            0.0
        } else {
            (self.volume.min(100) as f32 / 100.0).powi(2)
        }
    }

    /// Turns the sound up (or down, for a negative step), unmuting it, and
    /// says how loud it is now.
    pub fn louder(&mut self, step: i16) -> String {
        self.muted = false;
        self.volume = (self.volume as i16 + step).clamp(0, 100) as u8;
        self.sound_note()
    }

    /// Mutes or unmutes, and says which.
    pub fn toggle_mute(&mut self) -> String {
        self.muted = !self.muted;
        self.sound_note()
    }

    fn sound_note(&self) -> String {
        if self.muted {
            "Muted (M turns the sound back on)".into()
        } else {
            format!("Volume {}%", self.volume)
        }
    }
}

/// Whether a window with its top-left corner at `at` would show enough of its
/// title bar on one of `screens` (x, y, width, height) to be dragged: a saved
/// place on a screen that's since been unplugged isn't used.
pub fn on_a_screen(at: (i32, i32), screens: &[(i32, i32, u32, u32)]) -> bool {
    // Windows draws an invisible border a few pixels outside the window.
    const BORDER: i32 = 16;
    screens.iter().any(|&(x, y, w, h)| {
        let (right, bottom) = (x.saturating_add(w as i32), y.saturating_add(h as i32));
        at.0 >= x - BORDER && at.0.saturating_add(160) <= right && at.1 >= y - BORDER && at.1.saturating_add(40) <= bottom
    })
}

// ---------------------------------------------------------------- libretro

#[repr(C)]
struct SystemInfo {
    library_name: *const c_char,
    library_version: *const c_char,
    valid_extensions: *const c_char,
    need_fullpath: bool,
    block_extract: bool,
}

#[repr(C)]
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Geometry {
    pub base_width: c_uint,
    pub base_height: c_uint,
    pub max_width: c_uint,
    pub max_height: c_uint,
    pub aspect_ratio: f32,
}

#[repr(C)]
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Timing {
    pub fps: f64,
    pub sample_rate: f64,
}

#[repr(C)]
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct AvInfo {
    pub geometry: Geometry,
    pub timing: Timing,
}

#[repr(C)]
struct GameInfo {
    path: *const c_char,
    data: *const c_void,
    size: usize,
    meta: *const c_char,
}

#[repr(C)]
struct Variable {
    key: *const c_char,
    value: *const c_char,
}

#[repr(C)]
struct Message {
    msg: *const c_char,
    frames: c_uint,
}

type EnvFn = extern "C" fn(c_uint, *mut c_void) -> bool;
type VideoFn = extern "C" fn(*const c_void, c_uint, c_uint, usize);
type SampleFn = extern "C" fn(i16, i16);
type BatchFn = extern "C" fn(*const i16, usize) -> usize;
type PollFn = extern "C" fn();
type StateFn = extern "C" fn(c_uint, c_uint, c_uint, c_uint) -> i16;

/// The core's functions.
#[derive(Clone, Copy)]
pub(crate) struct Api {
    init: unsafe extern "C" fn(),
    deinit: unsafe extern "C" fn(),
    api_version: unsafe extern "C" fn() -> c_uint,
    get_system_info: unsafe extern "C" fn(*mut SystemInfo),
    get_system_av_info: unsafe extern "C" fn(*mut AvInfo),
    set_environment: unsafe extern "C" fn(EnvFn),
    set_video_refresh: unsafe extern "C" fn(VideoFn),
    set_audio_sample: unsafe extern "C" fn(SampleFn),
    set_audio_sample_batch: unsafe extern "C" fn(BatchFn),
    set_input_poll: unsafe extern "C" fn(PollFn),
    set_input_state: unsafe extern "C" fn(StateFn),
    set_controller_port_device: unsafe extern "C" fn(c_uint, c_uint),
    reset: unsafe extern "C" fn(),
    run: unsafe extern "C" fn(),
    serialize_size: unsafe extern "C" fn() -> usize,
    serialize: unsafe extern "C" fn(*mut c_void, usize) -> bool,
    unserialize: unsafe extern "C" fn(*const c_void, usize) -> bool,
    cheat_reset: unsafe extern "C" fn(),
    cheat_set: unsafe extern "C" fn(c_uint, bool, *const c_char),
    load_game: unsafe extern "C" fn(*const GameInfo) -> bool,
    unload_game: unsafe extern "C" fn(),
    get_memory_data: unsafe extern "C" fn(c_uint) -> *mut c_void,
    get_memory_size: unsafe extern "C" fn(c_uint) -> usize,
}

impl Api {
    /// Looks up every function in a core file.
    ///
    /// # Safety
    /// Loading a library runs its start-up code; only call it on a core file
    /// Kakusei found or the user picked.
    unsafe fn load(path: &Path) -> Result<(libloading::Library, Api), String> {
        let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        let lib = libloading::Library::new(path).map_err(|e| format!("Couldn't open the core {name}: {e}"))?;
        macro_rules! sym {
            ($s:literal) => {
                *lib.get(concat!($s, "\0").as_bytes()).map_err(|_| format!("{name} isn't a libretro core (no {}).", $s))?
            };
        }
        let api = Api {
            init: sym!("retro_init"),
            deinit: sym!("retro_deinit"),
            api_version: sym!("retro_api_version"),
            get_system_info: sym!("retro_get_system_info"),
            get_system_av_info: sym!("retro_get_system_av_info"),
            set_environment: sym!("retro_set_environment"),
            set_video_refresh: sym!("retro_set_video_refresh"),
            set_audio_sample: sym!("retro_set_audio_sample"),
            set_audio_sample_batch: sym!("retro_set_audio_sample_batch"),
            set_input_poll: sym!("retro_set_input_poll"),
            set_input_state: sym!("retro_set_input_state"),
            set_controller_port_device: sym!("retro_set_controller_port_device"),
            reset: sym!("retro_reset"),
            run: sym!("retro_run"),
            serialize_size: sym!("retro_serialize_size"),
            serialize: sym!("retro_serialize"),
            unserialize: sym!("retro_unserialize"),
            cheat_reset: sym!("retro_cheat_reset"),
            cheat_set: sym!("retro_cheat_set"),
            load_game: sym!("retro_load_game"),
            unload_game: sym!("retro_unload_game"),
            get_memory_data: sym!("retro_get_memory_data"),
            get_memory_size: sym!("retro_get_memory_size"),
        };
        Ok((lib, api))
    }
}

// libretro constants (libretro.h).
const DEVICE_JOYPAD: c_uint = 1;
const JOYPAD_MASK: c_uint = 256;
const MEMORY_SAVE_RAM: c_uint = 0;
const FORMAT_0RGB1555: c_int = 0;
const FORMAT_XRGB8888: c_int = 1;
const FORMAT_RGB565: c_int = 2;

// ---------------------------------------------------------------- frontend state

/// What the core's callbacks read and write. libretro callbacks carry no
/// context, so there's one per process (the player runs one game).
struct Front {
    format: c_int,
    frame: Vec<u32>,
    width: u32,
    height: u32,
    audio: Vec<i16>,
    buttons: u16,
    system_dir: CString,
    save_dir: CString,
    variables: HashMap<String, CString>,
    av: Option<AvInfo>,
    shutdown: bool,
    message: Option<String>,
}

static FRONT: Mutex<Option<Front>> = Mutex::new(None);

fn front() -> MutexGuard<'static, Option<Front>> {
    FRONT.lock().unwrap_or_else(|e| e.into_inner())
}

fn with<R>(f: impl FnOnce(&mut Front) -> R) -> Option<R> {
    front().as_mut().map(f)
}

/// The default of each option a core lists ("Description; first|second").
fn option_defaults(vars: &[(String, String)]) -> HashMap<String, CString> {
    vars.iter()
        .filter_map(|(k, v)| {
            let choices = v.split_once("; ").map(|(_, c)| c)?;
            let first = choices.split('|').next()?;
            Some((k.clone(), CString::new(first).ok()?))
        })
        .collect()
}

/// Converts one frame to 0x00RRGGBB pixels.
fn convert(format: c_int, data: &[u8], width: usize, height: usize, pitch: usize, out: &mut Vec<u32>) {
    out.clear();
    out.reserve(width * height);
    for y in 0..height {
        let row = &data[y * pitch..];
        for x in 0..width {
            let px = match format {
                FORMAT_XRGB8888 => u32::from_le_bytes([row[x * 4], row[x * 4 + 1], row[x * 4 + 2], row[x * 4 + 3]]) & 0x00FF_FFFF,
                FORMAT_RGB565 => {
                    let p = u16::from_le_bytes([row[x * 2], row[x * 2 + 1]]) as u32;
                    let (r, g, b) = ((p >> 11) & 0x1F, (p >> 5) & 0x3F, p & 0x1F);
                    ((r << 3 | r >> 2) << 16) | ((g << 2 | g >> 4) << 8) | (b << 3 | b >> 2)
                }
                _ => {
                    let p = u16::from_le_bytes([row[x * 2], row[x * 2 + 1]]) as u32;
                    let (r, g, b) = ((p >> 10) & 0x1F, (p >> 5) & 0x1F, p & 0x1F);
                    ((r << 3 | r >> 2) << 16) | ((g << 3 | g >> 2) << 8) | (b << 3 | b >> 2)
                }
            };
            out.push(px);
        }
    }
}

extern "C" fn environment(cmd: c_uint, data: *mut c_void) -> bool {
    // Strip the "experimental" and "private" flags.
    let cmd = cmd & 0xFFFF;
    let mut guard = front();
    let Some(f) = guard.as_mut() else { return false };
    // SAFETY (whole match): libretro.h defines what `data` points to for each
    // command; every write below matches that type, after a null check.
    unsafe {
        match cmd {
            // GET_CAN_DUPE: a frame can repeat by passing no pixels.
            3 if !data.is_null() => *(data as *mut bool) = true,
            // SET_MESSAGE
            6 if !data.is_null() => {
                let m = &*(data as *const Message);
                if !m.msg.is_null() {
                    f.message = Some(CStr::from_ptr(m.msg).to_string_lossy().into_owned());
                }
            }
            // SHUTDOWN
            7 => f.shutdown = true,
            // SET_PERFORMANCE_LEVEL, SET_INPUT_DESCRIPTORS, SET_SUPPORT_NO_GAME,
            // SET_CONTROLLER_INFO, SET_MEMORY_MAPS: noted, nothing to do.
            8 | 11 | 18 | 35 | 36 => {}
            // GET_SYSTEM_DIRECTORY, GET_SAVE_DIRECTORY
            9 if !data.is_null() => *(data as *mut *const c_char) = f.system_dir.as_ptr(),
            31 if !data.is_null() => *(data as *mut *const c_char) = f.save_dir.as_ptr(),
            // SET_PIXEL_FORMAT
            10 if !data.is_null() => {
                let fmt = *(data as *const c_int);
                if !matches!(fmt, FORMAT_0RGB1555 | FORMAT_XRGB8888 | FORMAT_RGB565) {
                    return false;
                }
                f.format = fmt;
            }
            // GET_VARIABLE: the option's default, from SET_VARIABLES.
            15 if !data.is_null() => {
                let v = &mut *(data as *mut Variable);
                v.value = std::ptr::null();
                if v.key.is_null() {
                    return false;
                }
                let key = CStr::from_ptr(v.key).to_string_lossy();
                match f.variables.get(key.as_ref()) {
                    Some(val) => v.value = val.as_ptr(),
                    None => return false,
                }
            }
            // SET_VARIABLES: an array ending with a null key.
            16 if !data.is_null() => {
                let mut list = Vec::new();
                let mut p = data as *const Variable;
                while !(*p).key.is_null() {
                    let k = CStr::from_ptr((*p).key).to_string_lossy().into_owned();
                    let v = if (*p).value.is_null() { String::new() } else { CStr::from_ptr((*p).value).to_string_lossy().into_owned() };
                    list.push((k, v));
                    p = p.add(1);
                }
                f.variables = option_defaults(&list);
            }
            // GET_VARIABLE_UPDATE: options never change.
            17 if !data.is_null() => *(data as *mut bool) = false,
            // SET_SYSTEM_AV_INFO, SET_GEOMETRY
            32 if !data.is_null() => f.av = Some(*(data as *const AvInfo)),
            37 if !data.is_null() => {
                let g = *(data as *const Geometry);
                let mut av = f.av.unwrap_or_default();
                av.geometry.base_width = g.base_width;
                av.geometry.base_height = g.base_height;
                av.geometry.aspect_ratio = g.aspect_ratio;
                f.av = Some(av);
            }
            // GET_LANGUAGE: English.
            39 if !data.is_null() => *(data as *mut c_uint) = 0,
            // GET_AUDIO_VIDEO_ENABLE: both.
            47 if !data.is_null() => *(data as *mut c_int) = 3,
            // GET_INPUT_BITMASKS
            51 => {}
            // GET_CORE_OPTIONS_VERSION: 0, so cores list options with SET_VARIABLES.
            52 if !data.is_null() => *(data as *mut c_uint) = 0,
            // GET_MESSAGE_INTERFACE_VERSION
            59 if !data.is_null() => *(data as *mut c_uint) = 0,
            // GET_INPUT_MAX_USERS
            61 if !data.is_null() => *(data as *mut c_uint) = 1,
            _ => return false,
        }
    }
    true
}

extern "C" fn video_refresh(data: *const c_void, width: c_uint, height: c_uint, pitch: usize) {
    if data.is_null() || width == 0 || height == 0 {
        return; // the same frame again
    }
    with(|f| {
        let bpp = if f.format == FORMAT_XRGB8888 { 4 } else { 2 };
        let (w, h) = (width as usize, height as usize);
        if pitch < w * bpp {
            return;
        }
        let len = pitch * (h - 1) + w * bpp;
        // SAFETY: the core hands a frame of `height` rows `pitch` bytes apart.
        let bytes = unsafe { std::slice::from_raw_parts(data as *const u8, len) };
        let mut out = std::mem::take(&mut f.frame);
        convert(f.format, bytes, w, h, pitch, &mut out);
        f.frame = out;
        f.width = width;
        f.height = height;
    });
}

extern "C" fn audio_sample(left: i16, right: i16) {
    with(|f| f.audio.extend_from_slice(&[left, right]));
}

extern "C" fn audio_batch(data: *const i16, frames: usize) -> usize {
    if data.is_null() {
        return 0;
    }
    // SAFETY: `frames` stereo frames, two samples each.
    let s = unsafe { std::slice::from_raw_parts(data, frames * 2) };
    with(|f| f.audio.extend_from_slice(s));
    frames
}

extern "C" fn input_poll() {}

extern "C" fn input_state(port: c_uint, device: c_uint, _index: c_uint, id: c_uint) -> i16 {
    if port != 0 || (device & 0xFF) != DEVICE_JOYPAD {
        return 0;
    }
    let b = with(|f| f.buttons).unwrap_or(0);
    match id {
        JOYPAD_MASK => b as i16,
        0..=15 => ((b >> id) & 1) as i16,
        _ => 0,
    }
}

// ---------------------------------------------------------------- ticket

/// What the player process is told to run. Written by Kakusei, read once and
/// deleted by the player.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ticket {
    /// The game's id in the library ("GBA/Pokemon Emerald.gba"): its saves
    /// are backed up under it. Empty: no backups (tests).
    #[serde(default)]
    pub id: String,
    pub title: String,
    pub core: PathBuf,
    pub game: PathBuf,
    /// `<game>.sav`, next to the game.
    pub save: PathBuf,
    /// The quick-save file (F5/F8).
    pub state: PathBuf,
    /// For cores that look for a BIOS or other files of their own.
    pub system_dir: PathBuf,
    /// The cheat codes that are on, in the core's form.
    pub cheats: Vec<String>,
    /// Written while the game is open, so the save editor can tell.
    #[serde(default)]
    pub lock: Option<PathBuf>,
    /// Patches to apply in memory, in order (Kakusei's own copies).
    #[serde(default)]
    pub patches: Vec<PathBuf>,
    /// The user's creatures to put in the game, after the patches.
    #[serde(default)]
    pub creatures: Vec<super::pokemon::creatures::Creature>,
}

impl Ticket {
    /// Reads a ticket and deletes the file.
    pub fn take(path: &Path) -> Result<Ticket, String> {
        let text = fs::read_to_string(path).map_err(|e| format!("Couldn't read what to play: {e}"))?;
        let _ = fs::remove_file(path);
        serde_json::from_str(&text).map_err(|_| "What to play was unreadable. Press Play again.".to_string())
    }
}

/// Where the player writes why it stopped, for Kakusei to show.
pub fn error_file(ticket: &Path) -> PathBuf {
    ticket.with_extension("error")
}

/// The save file Kakusei's window (and mGBA) use for a game: `<game>.sav`.
pub(crate) fn save_path(game: &Path) -> PathBuf {
    game.with_extension("sav")
}

/// What Kakusei's window writes while a game is open.
#[derive(Serialize, Deserialize)]
struct OpenLock {
    pid: u32,
    save: PathBuf,
    /// What the window's title calls the game.
    #[serde(default)]
    title: String,
}

fn locks_dir() -> PathBuf {
    data_dir().join("player").join("open")
}

/// The games open in Kakusei's window right now. Clears locks left by
/// windows that are gone (crashed, or ended from Task Manager).
fn open_locks() -> Vec<OpenLock> {
    let Ok(list) = fs::read_dir(locks_dir()) else { return Vec::new() };
    let mut sys = sysinfo::System::new();
    let mut out = Vec::new();
    for f in list.flatten() {
        let Some(lock) = fs::read(f.path()).ok().and_then(|t| serde_json::from_slice::<OpenLock>(&t).ok()) else { continue };
        let pid = sysinfo::Pid::from_u32(lock.pid);
        sys.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[pid]), true);
        let alive = sys.process(pid).is_some_and(|p| p.name().to_string_lossy().to_lowercase().contains("kakusei"));
        if alive {
            out.push(lock);
        } else {
            let _ = fs::remove_file(f.path());
        }
    }
    out
}

fn same_file(a: &Path, b: &Path) -> bool {
    a == b || matches!((a.canonicalize(), b.canonicalize()), (Ok(x), Ok(y)) if x == y)
}

/// The game with this save is open in Kakusei's window right now.
pub(crate) fn is_open(save: &Path) -> bool {
    open_locks().iter().any(|l| same_file(&l.save, save))
}

/// The titles of the games open in Kakusei's window right now (an update
/// waits for them: it closes every Kakusei window).
pub fn open_games() -> Vec<String> {
    let mut t: Vec<String> = open_locks().into_iter().map(|l| if l.title.is_empty() { "A game".into() } else { l.title }).collect();
    t.sort();
    t.dedup();
    t
}

/// The app (other than Kakusei) that has this game file open, going by the
/// programs' command lines: an emulator Play started, or one opened by
/// double-clicking the game. One opened from an emulator's own menu can't
/// be told.
pub(crate) fn open_in_other_app(game: &Path) -> Option<String> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, UpdateKind};
    let want = game.to_string_lossy().to_lowercase();
    let full = game.canonicalize().ok().map(|p| p.to_string_lossy().to_lowercase());
    let mut sys = sysinfo::System::new();
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cmd(UpdateKind::Always));
    let mine = std::process::id();
    sys.processes().values().find_map(|p| {
        let name = p.name().to_string_lossy().to_string();
        if p.pid().as_u32() == mine || name.to_lowercase().contains("kakusei") {
            return None;
        }
        let has = p.cmd().iter().skip(1).any(|a| {
            let a = a.to_string_lossy().to_lowercase();
            a == want || full.as_deref() == Some(a.as_str())
        });
        has.then(|| app_label(&name))
    })
}

/// "mGBA" for mgba.exe, "RetroArch" for retroarch.exe; otherwise the
/// program's name without ".exe".
fn app_label(exe: &str) -> String {
    let exe = exe.rsplit(['/', '\\']).next().unwrap_or(exe);
    let base = exe.strip_suffix(".exe").or_else(|| exe.strip_suffix(".EXE")).unwrap_or(exe);
    match base.to_lowercase().as_str() {
        "mgba" | "mgba-qt" | "mgba-sdl" => "mGBA".into(),
        "retroarch" => "RetroArch".into(),
        "melonds" => "melonDS".into(),
        "duckstation-qt-x64-releaseltcg" | "duckstation" => "DuckStation".into(),
        "pcsx2-qt" | "pcsx2" => "PCSX2".into(),
        "ppssppwindows64" | "ppssppwindows" | "ppsspp" => "PPSSPP".into(),
        "dolphin" => "Dolphin".into(),
        _ => base.to_string(),
    }
}

/// A short, file-name-safe name for a game id (quick-save file names).
fn key_of(id: &str) -> String {
    use sha2::{Digest, Sha256};
    let h = Sha256::digest(id.as_bytes());
    h.iter().take(8).map(|b| format!("{b:02x}")).collect()
}

/// Core files the user picked, the built-in one (when an admin turned it on),
/// and RetroArch's cores folder, in that order of preference.
pub(crate) fn core_files(cfg: &Config, retroarch: Option<&Path>) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = cfg.cores.iter().map(PathBuf::from).filter(|p| p.is_file()).collect();
    out.extend(super::builtin::core_file(cfg));
    if let Some(exe) = retroarch {
        if let Ok(list) = fs::read_dir(retroarch_core_dir(exe)) {
            let mut found: Vec<PathBuf> = list
                .flatten()
                .map(|e| e.path())
                .filter(|p| p.file_name().is_some_and(|n| n.to_string_lossy().to_ascii_lowercase().ends_with(CORE_SUFFIX)))
                .collect();
            found.sort();
            out.extend(found);
        }
    }
    out
}

/// A core's short name ("mgba" for mgba_libretro.dll).
pub fn core_name(p: &Path) -> String {
    // Either slash: the sample PC's Windows paths are read on Linux in tests.
    let full = p.to_string_lossy().to_ascii_lowercase();
    let f = full.rsplit(['/', '\\']).next().unwrap_or_default();
    f.strip_suffix(CORE_SUFFIX).unwrap_or(f).to_string()
}

/// The core Kakusei's window uses for a system: the best one on this PC.
pub(crate) fn core_for(files: &[PathBuf], system: System) -> Option<PathBuf> {
    if !system.window_plays() {
        return None;
    }
    system.cores().iter().find_map(|want| files.iter().find(|f| core_name(f) == *want).cloned())
}

/// Gets a game ready for Kakusei's window: checks it, picks the core and
/// writes the ticket. Returns the ticket file and the game's title.
pub fn prepare(id: &str) -> Result<(PathBuf, String), String> {
    let cfg = load_config();
    let root = cfg.library.clone().ok_or("Choose your games folder first.")?;
    let file = game_file(Path::new(&root), id)?;
    let folders: Vec<String> = id.split('/').map(str::to_string).collect();
    let system = match recognise(&file, &folders[..folders.len() - 1]) {
        Kind::Game { system, zipped: false } => system,
        Kind::Game { zipped: true, .. } => return Err("Kakusei's window can't open .zip files yet. Unzip the game first.".into()),
        _ => return Err("Kakusei doesn't recognise that file as a game.".into()),
    };
    if !system.window_plays() {
        return Err(format!("Kakusei's window doesn't play {} games. Use Play in the emulator instead.", system.name()));
    }
    if fs::metadata(&file).map(|m| m.len()).unwrap_or(0) > MAX_GAME {
        return Err("That game file is too big for Kakusei's window.".into());
    }
    if let Some(app) = open_in_other_app(&file) {
        return Err(format!("{} is open in {app}. Close it there first, so the two don't save over each other.", title_of(&file)));
    }
    let emus = super::find_emulators(&cfg);
    let ra = emus.iter().find(|e| e.id == EmulatorId::RetroArch).map(|e| e.exe.as_path());
    let core = core_for(&core_files(&cfg, ra), system).ok_or_else(|| {
        format!(
            "Kakusei's window needs a {} core. Get one in RetroArch (Online Updater → Core Downloader → {}), or add a core file.{}",
            system.name(),
            system.core_download_name(),
            super::builtin::hint(system)
        )
    })?;
    let dir = data_dir().join("player");
    fs::create_dir_all(dir.join("states")).map_err(|e| format!("Couldn't get the player ready: {e}"))?;
    let _ = fs::create_dir_all(dir.join("system"));
    let title = title_of(&file);
    // A patched game saves (and quick-saves) apart from the unpatched one.
    let patches = super::patches::on_for(id);
    let names: Vec<String> = patches.iter().map(|(n, _)| n.clone()).collect();
    let (save, mut state_key) = if patches.is_empty() {
        (save_path(&file), key_of(id))
    } else {
        let files: Vec<String> = patches.iter().map(|(_, f)| f.to_string_lossy().to_string()).collect();
        (super::patches::save_path(&file, &names), format!("{}-{}", key_of(id), key_of(&files.join("|"))))
    };
    // Two windows on one save would each write over what the other saved.
    if is_open(&save) {
        return Err(format!("{title} is already open in Kakusei's window. Find it on the taskbar."));
    }
    // Creatures don't change the save (it only holds species numbers), but a
    // quick save holds the game's memory, so it's kept per set of creatures.
    let creatures = super::pokemon::creatures::on_for(id);
    if !creatures.is_empty() {
        state_key = format!("{state_key}-{}", key_of(&serde_json::to_string(&creatures).unwrap_or_default()));
    }
    let ticket = Ticket {
        id: id.to_string(),
        title: if names.is_empty() { title.clone() } else { format!("{title} [{}]", names.join(" + ")) },
        core,
        save,
        state: dir.join("states").join(format!("{state_key}.state")),
        system_dir: dir.join("system"),
        game: file,
        cheats: super::cheats::codes_on(id),
        lock: Some(locks_dir().join(format!("{state_key}.json"))),
        patches: patches.into_iter().map(|(_, f)| f).collect(),
        creatures,
    };
    let path = dir.join(format!("ticket-{}.json", uuid::Uuid::new_v4().simple()));
    fs::write(&path, serde_json::to_vec(&ticket).unwrap_or_default()).map_err(|e| format!("Couldn't get the player ready: {e}"))?;
    super::mark_played(id);
    Ok((path, title))
}

// ---------------------------------------------------------------- session

/// A game running in a core. One per process.
pub struct Session {
    api: Api,
    pub core_name: String,
    pub core_version: String,
    save: PathBuf,
    state: PathBuf,
    /// What's in the save file now, to write only when the game changed it.
    saved: Vec<u8>,
    /// Bytes past the core's save memory in the file (some emulators add a
    /// clock there); kept as they were.
    save_tail: Vec<u8>,
    _game: Vec<u8>,
    _paths: (CString, Option<CString>),
    _lib: Option<libloading::Library>,
    lock: Option<PathBuf>,
    /// The game's id, for save backups (none for a ticket without one).
    game_id: String,
    /// When a backup of the save was last kept.
    backed_up: std::time::Instant,
}

impl Session {
    /// Loads the ticket's core and starts its game.
    pub fn open(t: &Ticket) -> Result<Session, String> {
        // SAFETY: the ticket names a core file Kakusei found or the user picked.
        let (lib, api) = unsafe { Api::load(&t.core)? };
        Self::start(api, Some(lib), t)
    }

    pub(crate) fn start(api: Api, lib: Option<libloading::Library>, t: &Ticket) -> Result<Session, String> {
        {
            let mut g = front();
            if g.is_some() {
                return Err("A game is already running in this window.".into());
            }
            let cs = |p: &Path| CString::new(p.to_string_lossy().as_bytes()).unwrap_or_default();
            *g = Some(Front {
                format: FORMAT_0RGB1555,
                frame: Vec::new(),
                width: 0,
                height: 0,
                audio: Vec::new(),
                buttons: 0,
                system_dir: cs(&t.system_dir),
                save_dir: cs(t.save.parent().unwrap_or(Path::new("."))),
                variables: HashMap::new(),
                av: None,
                shutdown: false,
                message: None,
            });
        }
        let fail = |e: String| {
            *front() = None;
            e
        };
        // SAFETY: the libretro start-up order: environment first, then init.
        let info = unsafe {
            if (api.api_version)() != 1 {
                return Err(fail("That core is for a different libretro version.".into()));
            }
            (api.set_environment)(environment);
            (api.init)();
            (api.set_video_refresh)(video_refresh);
            (api.set_audio_sample)(audio_sample);
            (api.set_audio_sample_batch)(audio_batch);
            (api.set_input_poll)(input_poll);
            (api.set_input_state)(input_state);
            let mut si = SystemInfo {
                library_name: std::ptr::null(),
                library_version: std::ptr::null(),
                valid_extensions: std::ptr::null(),
                need_fullpath: false,
                block_extract: false,
            };
            (api.get_system_info)(&mut si);
            si
        };
        let text = |p: *const c_char| if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() };
        let core_name = text(info.library_name);
        let core_version = text(info.library_version);
        let path = CString::new(t.game.to_string_lossy().as_bytes()).map_err(|_| fail("The game's path has a character the core can't take.".into()))?;
        if info.need_fullpath && (!t.patches.is_empty() || !t.creatures.is_empty()) {
            unsafe { (api.deinit)() };
            return Err(fail(format!(
                "The {core_name} core opens the game from its file, so it can't play it with patches or creatures. Turn them off, or use another core."
            )));
        }
        let game = if info.need_fullpath {
            Vec::new()
        } else {
            match fs::read(&t.game)
                .map_err(|e| format!("Couldn't read the game: {e}"))
                .and_then(|g| super::patches::apply_all(g, &t.patches))
                .and_then(|g| super::pokemon::creatures::apply(g, &t.creatures))
            {
                Ok(d) => d,
                Err(e) => {
                    unsafe { (api.deinit)() };
                    return Err(fail(e));
                }
            }
        };
        let gi = GameInfo {
            path: path.as_ptr(),
            data: if game.is_empty() { std::ptr::null() } else { game.as_ptr() as *const c_void },
            size: game.len(),
            meta: std::ptr::null(),
        };
        // SAFETY: `gi` and what it points to outlive the call (kept in the session).
        if !unsafe { (api.load_game)(&gi) } {
            unsafe { (api.deinit)() };
            return Err(fail(format!("The {core_name} core couldn't start this game. It may need a different core, or the file may be damaged.")));
        }
        let mut av = AvInfo::default();
        unsafe {
            (api.get_system_av_info)(&mut av);
            (api.set_controller_port_device)(0, DEVICE_JOYPAD);
        }
        with(|f| {
            f.av.get_or_insert(av);
        });
        let mut s = Session {
            api,
            core_name,
            core_version,
            save: t.save.clone(),
            state: t.state.clone(),
            saved: Vec::new(),
            save_tail: Vec::new(),
            _game: game,
            _paths: (path, None),
            _lib: lib,
            lock: None,
            game_id: t.id.clone(),
            backed_up: std::time::Instant::now(),
        };
        if let Some(lock) = &t.lock {
            let open = OpenLock { pid: std::process::id(), save: t.save.clone(), title: t.title.clone() };
            if lock.parent().is_some_and(|d| fs::create_dir_all(d).is_ok()) && fs::write(lock, serde_json::to_vec(&open).unwrap_or_default()).is_ok() {
                s.lock = Some(lock.clone());
            }
        }
        s.back_up(super::saves::Reason::BeforePlaying);
        s.load_save();
        s.apply_cheats(&t.cheats);
        Ok(s)
    }

    fn sram(&mut self) -> Option<&mut [u8]> {
        // SAFETY: the core's save memory, valid while the game is loaded.
        unsafe {
            let p = (self.api.get_memory_data)(MEMORY_SAVE_RAM) as *mut u8;
            let n = (self.api.get_memory_size)(MEMORY_SAVE_RAM);
            (!p.is_null() && n > 0).then(|| std::slice::from_raw_parts_mut(p, n))
        }
    }

    fn load_save(&mut self) {
        let file = fs::read(&self.save).ok();
        let (tail, saved) = {
            let Some(mem) = self.sram() else { return };
            let mut tail = Vec::new();
            if let Some(file) = file {
                let n = file.len().min(mem.len());
                mem[..n].copy_from_slice(&file[..n]);
                tail = file.get(mem.len()..).map(<[u8]>::to_vec).unwrap_or_default();
            }
            (tail, mem.to_vec())
        };
        self.save_tail = tail;
        self.saved = saved;
    }

    /// Writes the save file if the game changed it. Returns whether it wrote.
    pub fn save_now(&mut self) -> Result<bool, String> {
        let Some(now) = self.sram().map(|m| m.to_vec()) else { return Ok(false) };
        if now == self.saved {
            return Ok(false);
        }
        let mut bytes = now.clone();
        bytes.extend_from_slice(&self.save_tail);
        let tmp = self.save.with_extension("sav.tmp");
        let fail = |e: std::io::Error| format!("Couldn't write the save: {e}");
        fs::write(&tmp, &bytes).map_err(fail)?;
        fs::rename(&tmp, &self.save).map_err(fail)?;
        self.saved = now;
        if self.backed_up.elapsed().as_secs() >= super::saves::WHILE_PLAYING_EVERY {
            self.back_up(super::saves::Reason::WhilePlaying);
        }
        Ok(true)
    }

    /// Keeps a copy of the save file (see `saves`). Never stops the game.
    fn back_up(&mut self, reason: super::saves::Reason) {
        if !self.game_id.is_empty() {
            let _ = super::saves::snapshot(&self.game_id, &self.save, reason);
            self.backed_up = std::time::Instant::now();
        }
    }

    fn apply_cheats(&mut self, codes: &[String]) {
        // SAFETY: plain calls; each code is a valid C string for the call.
        unsafe {
            (self.api.cheat_reset)();
            for (i, code) in codes.iter().enumerate() {
                if let Ok(c) = CString::new(code.as_str()) {
                    (self.api.cheat_set)(i as c_uint, true, c.as_ptr());
                }
            }
        }
    }

    /// Runs one frame with these buttons held.
    pub fn run_frame(&mut self, buttons: u16) {
        with(|f| f.buttons = buttons);
        // SAFETY: a game is loaded.
        unsafe { (self.api.run)() };
    }

    pub fn reset(&mut self) {
        unsafe { (self.api.reset)() };
    }

    /// The latest frame (0x00RRGGBB pixels), its width and height.
    pub fn with_frame<R>(&self, f: impl FnOnce(&[u32], u32, u32) -> R) -> R {
        let g = front();
        match g.as_ref() {
            Some(fr) => f(&fr.frame, fr.width, fr.height),
            None => f(&[], 0, 0),
        }
    }

    /// Takes the sound made since last time (stereo, interleaved).
    pub fn take_audio(&mut self, out: &mut Vec<i16>) {
        with(|f| {
            out.clear();
            std::mem::swap(out, &mut f.audio);
        });
    }

    pub fn av(&self) -> AvInfo {
        with(|f| f.av).flatten().unwrap_or_default()
    }

    /// The core asked to close.
    pub fn wants_to_quit(&self) -> bool {
        with(|f| f.shutdown).unwrap_or(true)
    }

    /// A message the core asked to show, once.
    pub fn take_message(&mut self) -> Option<String> {
        with(|f| f.message.take()).flatten()
    }

    /// Quick save (F5).
    pub fn save_state(&mut self) -> Result<(), String> {
        unsafe {
            let n = (self.api.serialize_size)();
            if n == 0 {
                return Err("This core can't make quick saves.".into());
            }
            let mut buf = vec![0u8; n];
            if !(self.api.serialize)(buf.as_mut_ptr() as *mut c_void, n) {
                return Err("The quick save didn't work.".into());
            }
            // The quick save before stays one step back (F7), so pressing F5
            // at the wrong moment doesn't lose it.
            let prev = self.previous_state();
            if self.state.is_file() {
                let _ = fs::rename(&self.state, &prev);
            }
            fs::write(&self.state, &buf).map_err(|e| format!("Couldn't write the quick save: {e}"))
        }
    }

    fn previous_state(&self) -> PathBuf {
        self.state.with_extension("prev.state")
    }

    /// Loads the quick save before the last one (F7).
    pub fn load_previous_state(&mut self) -> Result<(), String> {
        let buf = fs::read(self.previous_state()).map_err(|_| "There's no earlier quick save yet: F5 twice makes one.".to_string())?;
        if unsafe { (self.api.unserialize)(buf.as_ptr() as *const c_void, buf.len()) } {
            Ok(())
        } else {
            Err("That quick save doesn't fit this game or core.".into())
        }
    }

    /// Quick load (F8).
    pub fn load_state(&mut self) -> Result<(), String> {
        let buf = fs::read(&self.state).map_err(|_| "There's no quick save yet. Press F5 to make one.".to_string())?;
        if unsafe { (self.api.unserialize)(buf.as_ptr() as *const c_void, buf.len()) } {
            Ok(())
        } else {
            Err("That quick save doesn't fit this game or core.".into())
        }
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.save_now();
        self.back_up(super::saves::Reason::AfterPlaying);
        // SAFETY: the libretro shut-down order.
        unsafe {
            (self.api.unload_game)();
            (self.api.deinit)();
        }
        *front() = None;
        if let Some(lock) = &self.lock {
            let _ = fs::remove_file(lock);
        }
    }
}

// ---------------------------------------------------------------- picture and sound

/// Where the picture goes in a window: as big as fits, keeping its shape.
pub fn fit(w: u32, h: u32, aspect: f32, win_w: u32, win_h: u32) -> (u32, u32, u32, u32) {
    if w == 0 || h == 0 || win_w == 0 || win_h == 0 {
        return (0, 0, 0, 0);
    }
    let aspect = if aspect > 0.0 { aspect as f64 } else { w as f64 / h as f64 };
    let (mut dw, mut dh) = (win_w as f64, win_w as f64 / aspect);
    if dh > win_h as f64 {
        dh = win_h as f64;
        dw = win_h as f64 * aspect;
    }
    let (dw, dh) = (dw.round().max(1.0) as u32, dh.round().max(1.0) as u32);
    ((win_w - dw.min(win_w)) / 2, (win_h - dh.min(win_h)) / 2, dw.min(win_w), dh.min(win_h))
}

/// Draws `src` into a `win_w` × `win_h` buffer, scaled to fit, black around it.
pub fn draw(src: &[u32], w: u32, h: u32, aspect: f32, dst: &mut [u32], win_w: u32, win_h: u32) {
    dst.fill(0);
    let (x0, y0, dw, dh) = fit(w, h, aspect, win_w, win_h);
    if dw == 0 || src.len() < (w * h) as usize || dst.len() < (win_w * win_h) as usize {
        return;
    }
    for y in 0..dh {
        let sy = (y as u64 * h as u64 / dh as u64) as usize;
        let srow = &src[sy * w as usize..(sy + 1) * w as usize];
        let drow = &mut dst[((y0 + y) * win_w + x0) as usize..((y0 + y) * win_w + x0 + dw) as usize];
        for (x, d) in drow.iter_mut().enumerate() {
            *d = srow[x * w as usize / dw as usize];
        }
    }
}

/// Turns the core's sound into the sound card's rate: averages when going
/// down (Game Boy cores run at very high rates), blends when going up.
pub struct Resampler {
    in_rate: f64,
    out_rate: f64,
    phase: f64,
    prev: [f32; 2],
    acc: [f32; 2],
    n: u32,
}

impl Resampler {
    pub fn new(in_rate: f64, out_rate: f64) -> Resampler {
        Resampler { in_rate: in_rate.max(1.0), out_rate: out_rate.max(1.0), phase: 0.0, prev: [0.0; 2], acc: [0.0; 2], n: 0 }
    }

    /// `adjust` nudges the output rate (about 1.0) to keep the sound card's
    /// buffer from running dry or filling up.
    pub fn process(&mut self, input: &[i16], adjust: f64, out: &mut Vec<f32>) {
        let step = self.in_rate / (self.out_rate * adjust);
        for fr in input.chunks_exact(2) {
            let cur = [fr[0] as f32 / 32768.0, fr[1] as f32 / 32768.0];
            if step >= 1.0 {
                self.acc[0] += cur[0];
                self.acc[1] += cur[1];
                self.n += 1;
                self.phase += 1.0;
                if self.phase >= step {
                    self.phase -= step;
                    let n = self.n as f32;
                    out.extend_from_slice(&[self.acc[0] / n, self.acc[1] / n]);
                    self.acc = [0.0; 2];
                    self.n = 0;
                }
            } else {
                while self.phase < 1.0 {
                    let t = self.phase as f32;
                    out.extend_from_slice(&[self.prev[0] + (cur[0] - self.prev[0]) * t, self.prev[1] + (cur[1] - self.prev[1]) * t]);
                    self.phase += step;
                }
                self.phase -= 1.0;
                self.prev = cur;
            }
        }
    }
}

/// How much to nudge the sound rate for how full the sound card's buffer is.
pub fn rate_adjust(buffered: usize, target: usize) -> f64 {
    if target == 0 {
        return 1.0;
    }
    let off = (buffered as f64 - target as f64) / target as f64;
    1.0 - off.clamp(-1.0, 1.0) * 0.005
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU32, Ordering};

    // A tiny core written in Rust, standing in for a real one.
    static ENV: Mutex<Option<EnvFn>> = Mutex::new(None);
    static VIDEO: Mutex<Option<VideoFn>> = Mutex::new(None);
    static BATCH: Mutex<Option<BatchFn>> = Mutex::new(None);
    static STATE: Mutex<Option<StateFn>> = Mutex::new(None);
    static SRAM: Mutex<[u8; 16]> = Mutex::new([0; 16]);
    static CHEATS: Mutex<Vec<String>> = Mutex::new(Vec::new());
    static FRAMES: AtomicU32 = AtomicU32::new(0);
    static ONE: Mutex<()> = Mutex::new(());

    unsafe extern "C" fn t_init() {}
    unsafe extern "C" fn t_deinit() {}
    unsafe extern "C" fn t_api() -> c_uint {
        1
    }
    unsafe extern "C" fn t_info(i: *mut SystemInfo) {
        (*i).library_name = c"Test core".as_ptr();
        (*i).library_version = c"1.0".as_ptr();
        (*i).need_fullpath = false;
    }
    unsafe extern "C" fn t_av(a: *mut AvInfo) {
        *a = AvInfo {
            geometry: Geometry { base_width: 2, base_height: 2, max_width: 2, max_height: 2, aspect_ratio: 0.0 },
            timing: Timing { fps: 60.0, sample_rate: 32768.0 },
        };
    }
    unsafe extern "C" fn t_env(f: EnvFn) {
        *ENV.lock().unwrap() = Some(f);
        // Cores list their options here.
        let vars = [
            Variable { key: c"test_palette".as_ptr(), value: c"Palette; green|grey".as_ptr() },
            Variable { key: std::ptr::null(), value: std::ptr::null() },
        ];
        f(16, vars.as_ptr() as *mut c_void);
        let mut fmt: c_int = FORMAT_RGB565;
        f(10, &mut fmt as *mut c_int as *mut c_void);
    }
    unsafe extern "C" fn t_video(f: VideoFn) {
        *VIDEO.lock().unwrap() = Some(f);
    }
    unsafe extern "C" fn t_sample(_: SampleFn) {}
    unsafe extern "C" fn t_batch(f: BatchFn) {
        *BATCH.lock().unwrap() = Some(f);
    }
    unsafe extern "C" fn t_poll(_: PollFn) {}
    unsafe extern "C" fn t_state(f: StateFn) {
        *STATE.lock().unwrap() = Some(f);
    }
    unsafe extern "C" fn t_port(_: c_uint, _: c_uint) {}
    unsafe extern "C" fn t_reset() {}
    unsafe extern "C" fn t_run() {
        FRAMES.fetch_add(1, Ordering::SeqCst);
        // Reads an option, draws 2×2 RGB565 pixels (pitch 6: 2 bytes padding).
        let env = ENV.lock().unwrap().unwrap();
        let mut v = Variable { key: c"test_palette".as_ptr(), value: std::ptr::null() };
        assert!(env(15, &mut v as *mut Variable as *mut c_void));
        assert_eq!(CStr::from_ptr(v.value).to_str().unwrap(), "green");
        let px: [u16; 6] = [0xF800, 0x07E0, 0, 0x001F, 0xFFFF, 0];
        VIDEO.lock().unwrap().unwrap()(px.as_ptr() as *const c_void, 2, 2, 6);
        BATCH.lock().unwrap().unwrap()([100i16, -100, 200, -200].as_ptr(), 2);
        // The game writes the A button's state into its save memory.
        let a = STATE.lock().unwrap().unwrap()(0, DEVICE_JOYPAD, 0, 8);
        SRAM.lock().unwrap()[0] = a as u8;
    }
    unsafe extern "C" fn t_ssize() -> usize {
        4
    }
    unsafe extern "C" fn t_ser(d: *mut c_void, n: usize) -> bool {
        std::slice::from_raw_parts_mut(d as *mut u8, n).copy_from_slice(&[1, 2, 3, 4]);
        true
    }
    unsafe extern "C" fn t_unser(_: *const c_void, n: usize) -> bool {
        n == 4
    }
    unsafe extern "C" fn t_cheat_reset() {
        CHEATS.lock().unwrap().clear();
    }
    unsafe extern "C" fn t_cheat_set(_: c_uint, on: bool, code: *const c_char) {
        assert!(on);
        CHEATS.lock().unwrap().push(CStr::from_ptr(code).to_string_lossy().into_owned());
    }
    unsafe extern "C" fn t_load(g: *const GameInfo) -> bool {
        let g = &*g;
        !g.data.is_null() && g.size == 3
    }
    unsafe extern "C" fn t_unload() {}
    unsafe extern "C" fn t_mem(id: c_uint) -> *mut c_void {
        if id == MEMORY_SAVE_RAM {
            // The array lives in a static, so the pointer outlives the lock.
            SRAM.lock().unwrap().as_mut_ptr() as *mut c_void
        } else {
            std::ptr::null_mut()
        }
    }
    unsafe extern "C" fn t_msize(id: c_uint) -> usize {
        if id == MEMORY_SAVE_RAM {
            16
        } else {
            0
        }
    }

    fn test_api() -> Api {
        Api {
            init: t_init,
            deinit: t_deinit,
            api_version: t_api,
            get_system_info: t_info,
            get_system_av_info: t_av,
            set_environment: t_env,
            set_video_refresh: t_video,
            set_audio_sample: t_sample,
            set_audio_sample_batch: t_batch,
            set_input_poll: t_poll,
            set_input_state: t_state,
            set_controller_port_device: t_port,
            reset: t_reset,
            run: t_run,
            serialize_size: t_ssize,
            serialize: t_ser,
            unserialize: t_unser,
            cheat_reset: t_cheat_reset,
            cheat_set: t_cheat_set,
            load_game: t_load,
            unload_game: t_unload,
            get_memory_data: t_mem,
            get_memory_size: t_msize,
        }
    }

    #[test]
    fn knows_when_a_game_is_open_in_the_window() {
        crate::changes::tests::with_temp_data_dir(|| {
            let dir = tempfile::tempdir().unwrap();
            let save = dir.path().join("game.sav");
            assert!(!is_open(&save));
            fs::create_dir_all(locks_dir()).unwrap();
            // This test runs as kakusei_core-…, a Kakusei process that's alive.
            let mine = OpenLock { pid: std::process::id(), save: save.clone(), title: "Homebrew".into() };
            fs::write(locks_dir().join("a.json"), serde_json::to_vec(&mine).unwrap()).unwrap();
            assert!(is_open(&save));
            assert!(!is_open(&dir.path().join("other.sav")));
            assert_eq!(open_games(), vec!["Homebrew".to_string()]);
            // A lock left by a window that's gone is cleared.
            let gone = OpenLock { pid: u32::MAX - 1, save: save.clone(), title: String::new() };
            fs::write(locks_dir().join("a.json"), serde_json::to_vec(&gone).unwrap()).unwrap();
            assert!(!is_open(&save));
            assert!(!locks_dir().join("a.json").exists());
            assert!(open_games().is_empty());
        });
    }

    #[test]
    fn a_game_open_in_the_window_isnt_started_again() {
        crate::changes::tests::with_temp_data_dir(|| {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path().join("games");
            fs::create_dir_all(root.join("gb")).unwrap();
            let game = root.join("gb").join("Homebrew.gb");
            fs::write(&game, [1, 2, 3]).unwrap();
            let core = dir.path().join(format!("gambatte{CORE_SUFFIX}"));
            fs::write(&core, b"").unwrap();
            let cfg = Config { library: Some(root.to_string_lossy().into()), cores: vec![core.to_string_lossy().into()], ..Default::default() };
            super::super::save_config(&cfg).unwrap();
            assert!(prepare("gb/Homebrew.gb").is_ok());
            fs::create_dir_all(locks_dir()).unwrap();
            let mine = OpenLock { pid: std::process::id(), save: save_path(&game), title: "Homebrew".into() };
            fs::write(locks_dir().join("a.json"), serde_json::to_vec(&mine).unwrap()).unwrap();
            let err = prepare("gb/Homebrew.gb").unwrap_err();
            assert!(err.contains("already open in Kakusei's window"), "{err}");
            let err = super::super::play("gb/Homebrew.gb").unwrap_err();
            assert!(err.contains("open in Kakusei's window"), "{err}");
        });
    }

    #[test]
    fn other_emulators_are_named_plainly() {
        assert_eq!(app_label("mGBA.exe"), "mGBA");
        assert_eq!(app_label(r"C:\RetroArch\retroarch.exe"), "RetroArch");
        assert_eq!(app_label("/usr/bin/sleep"), "sleep");
    }

    #[cfg(unix)]
    #[test]
    fn sees_a_game_open_in_another_program() {
        let dir = tempfile::tempdir().unwrap();
        let game = dir.path().join("Open Elsewhere.gb");
        fs::write(&game, [1, 2, 3]).unwrap();
        let other = dir.path().join("Not Open.gb");
        fs::write(&other, [1, 2, 3]).unwrap();
        let mut child = std::process::Command::new("sh").args(["-c", "sleep 30; true", "sh"]).arg(&game).spawn().unwrap();
        let mut seen = None;
        for _ in 0..50 {
            seen = open_in_other_app(&game);
            if seen.is_some() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        let not = open_in_other_app(&other);
        child.kill().ok();
        child.wait().ok();
        assert_eq!(seen.as_deref(), Some("sh"));
        assert_eq!(not, None);
    }

    #[test]
    fn a_core_runs_with_its_save_cheats_buttons_picture_and_sound() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        crate::changes::tests::with_temp_data_dir(|| {
            let dir = tempfile::tempdir().unwrap();
            let game = dir.path().join("Homebrew.gb");
            fs::write(&game, [1, 2, 3]).unwrap();
            // An older save, plus 4 bytes past the save memory (an emulator's clock).
            let mut old = vec![7u8; 16];
            old.extend_from_slice(&[9, 9, 9, 9]);
            fs::write(game.with_extension("sav"), &old).unwrap();
            let t = Ticket {
                id: "Homebrew.gb".into(),
                title: "Homebrew".into(),
                core: dir.path().join("test_libretro.so"),
                game: game.clone(),
                save: game.with_extension("sav"),
                state: dir.path().join("q.state"),
                system_dir: dir.path().to_path_buf(),
                cheats: vec!["01FF16D0+01FF17D0".into()],
                lock: None,
                patches: Vec::new(),
                creatures: Vec::new(),
            };
            let mut s = Session::start(test_api(), None, &t).unwrap();
            assert_eq!(s.core_name, "Test core");
            assert_eq!(*CHEATS.lock().unwrap(), ["01FF16D0+01FF17D0"]);
            assert_eq!(SRAM.lock().unwrap()[1], 7, "the save was loaded into the game");
            assert_eq!(s.av().timing.sample_rate, 32768.0);
            // A second game in the same process is refused.
            assert!(Session::start(test_api(), None, &t).is_err());

            s.run_frame(button::A);
            s.with_frame(|px, w, h| {
                assert_eq!((w, h), (2, 2));
                assert_eq!(px, [0xFF0000, 0x00FF00, 0x0000FF, 0xFFFFFF]);
            });
            let mut snd = Vec::new();
            s.take_audio(&mut snd);
            assert_eq!(snd, [100, -100, 200, -200]);
            s.take_audio(&mut snd);
            assert!(snd.is_empty());

            assert!(s.save_now().unwrap(), "pressing A changed the save");
            let file = fs::read(game.with_extension("sav")).unwrap();
            assert_eq!(file[0], 1);
            assert_eq!(&file[16..], &[9, 9, 9, 9], "the clock bytes were kept");
            assert!(!s.save_now().unwrap(), "nothing new to write");

            assert!(s.load_state().is_err());
            s.save_state().unwrap();
            s.load_state().unwrap();
            assert!(s.load_previous_state().unwrap_err().contains("F5 twice"));
            s.save_state().unwrap();
            s.load_previous_state().unwrap();
            // A copy of the save was kept before playing; the one after differs.
            assert_eq!(super::super::saves::counts().get("Homebrew.gb"), Some(&1));
            drop(s);
            assert!(front().is_none());
            assert_eq!(super::super::saves::counts().get("Homebrew.gb"), Some(&2), "and one after");
        });
    }

    /// A tiny homebrew GBA program (no game data): set the screen to mode 3,
    /// paint every pixel red, then wait forever.
    fn red_screen_rom() -> Vec<u8> {
        let mut rom = vec![0u8; 0x200];
        let code: [(usize, u32); 12] = [
            (0x00, 0xEA00002E), // b 0xC0
            (0xC0, 0xE3A00301), // mov r0, #0x04000000 (display control)
            (0xC4, 0xE3A01B01), // mov r1, #0x400 (background 2 on)
            (0xC8, 0xE2811003), // add r1, r1, #3 (mode 3)
            (0xCC, 0xE1C010B0), // strh r1, [r0]
            (0xD0, 0xE3A00406), // mov r0, #0x06000000 (video memory)
            (0xD4, 0xE3A0101F), // mov r1, #0x1F (red)
            (0xD8, 0xE3A02C96), // mov r2, #38400 (240 × 160 pixels)
            (0xDC, 0xE0C010B2), // strh r1, [r0], #2
            (0xE0, 0xE2522001), // subs r2, r2, #1
            (0xE4, 0x1AFFFFFC), // bne 0xDC
            (0xE8, 0xEAFFFFFE), // b . (wait)
        ];
        for (at, word) in code {
            rom[at..at + 4].copy_from_slice(&word.to_le_bytes());
        }
        rom[0xA0..0xAB].copy_from_slice(b"KAKUSEITEST");
        rom[0xB2] = 0x96; // the header's fixed byte
        rom
    }

    /// The real mGBA core Kakusei builds in runs through this player: build
    /// it (scripts/build-mgba-core.sh, or the same source for Linux), then
    /// `KAKUSEI_TEST_MGBA_CORE=<core file> cargo test -p kakusei-core -- --ignored mgba`.
    #[test]
    #[ignore]
    fn the_built_in_mgba_core_runs_a_homebrew_program() {
        let Some(core) = std::env::var_os("KAKUSEI_TEST_MGBA_CORE") else {
            return;
        };
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = tempfile::tempdir().unwrap();
        let game = dir.path().join("Red.gba");
        fs::write(&game, red_screen_rom()).unwrap();
        let t = Ticket {
            id: String::new(),
            title: "Red".into(),
            core: PathBuf::from(core),
            game: game.clone(),
            save: game.with_extension("sav"),
            state: dir.path().join("q.state"),
            system_dir: dir.path().to_path_buf(),
            cheats: vec![],
            lock: None,
            patches: Vec::new(),
            creatures: Vec::new(),
        };
        let mut s = Session::open(&t).unwrap();
        assert_eq!(s.core_name, "mGBA");
        assert!(s.core_version.starts_with(super::super::builtin::MGBA_VERSION), "{}", s.core_version);
        for _ in 0..120 {
            s.run_frame(0);
        }
        s.with_frame(|px, w, h| {
            assert_eq!((w, h), (240, 160));
            assert!(px.iter().all(|&p| p == 0xFF0000), "the screen is red: {:06x}", px[0]);
        });
        s.save_state().unwrap();
        s.load_state().unwrap();
        drop(s);
        assert!(front().is_none());
    }

    #[test]
    fn a_game_the_core_refuses_is_an_error_and_frees_the_window() {
        let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
        let dir = tempfile::tempdir().unwrap();
        let game = dir.path().join("Big.gba");
        fs::write(&game, [0u8; 8]).unwrap();
        let t = Ticket {
            id: String::new(),
            title: "Big".into(),
            core: dir.path().join("x"),
            game: game.clone(),
            save: game.with_extension("sav"),
            state: dir.path().join("q.state"),
            system_dir: dir.path().to_path_buf(),
            cheats: vec![],
            lock: None,
            patches: Vec::new(),
            creatures: Vec::new(),
        };
        let e = Session::start(test_api(), None, &t).err().unwrap();
        assert!(e.contains("Test core core couldn't start"), "{e}");
        assert!(front().is_none());
    }

    #[test]
    fn xbox_buttons_map_by_position_and_the_stick_works_as_the_dpad() {
        assert_eq!(xinput_buttons(0x1000, 0, 0), button::B);
        assert_eq!(xinput_buttons(0x2000, 0, 0), button::A);
        assert_eq!(xinput_buttons(0x0010 | 0x0020, 0, 0), button::START | button::SELECT);
        assert_eq!(xinput_buttons(0, -30_000, 30_000), button::LEFT | button::UP);
        assert_eq!(xinput_buttons(0, 5_000, -5_000), 0, "inside the dead zone");
    }

    #[test]
    fn the_window_remembers_its_place_size_and_sound() {
        crate::changes::tests::with_temp_data_dir(|| {
            let mut p = WindowPrefs::load();
            assert_eq!(p, WindowPrefs::default(), "nothing saved yet");
            assert_eq!(p.gain(), 1.0);
            assert_eq!(p.louder(-VOLUME_STEP * 3), "Volume 70%");
            assert!((p.gain() - 0.49).abs() < 1e-6);
            assert_eq!(p.toggle_mute(), "Muted (M turns the sound back on)");
            assert_eq!(p.gain(), 0.0);
            assert_eq!(p.louder(VOLUME_STEP), "Volume 80%", "turning it up unmutes");
            assert_eq!(p.louder(VOLUME_STEP * 5), "Volume 100%", "no louder than 100%");
            p.toggle_mute();
            p.position = Some((-1900, 40));
            p.full_screen = true;
            p.sizes.insert(WindowPrefs::size_key(240, 160), (720.0, 480.0));
            p.save().unwrap();
            assert_eq!(WindowPrefs::load(), p);
            // Damaged or odd values don't get used.
            let path = WindowPrefs::path();
            fs::write(&path, r#"{"volume":250,"sizes":{"160x144":[0.0,-3.0]}}"#).unwrap();
            let odd = WindowPrefs::load();
            assert_eq!((odd.volume, odd.sizes.len()), (100, 0));
            // A file from before the mouse and menu settings: their defaults.
            assert!(odd.pause_in_background && !odd.mouse_play && !odd.buttons_bar && !odd.turbo_a);
            assert_eq!(odd.fast_speed, 3);
            fs::write(&path, r#"{"mousePlay":true,"buttonsBar":true,"pauseInBackground":false,"turboA":true,"fastSpeed":7}"#).unwrap();
            let set = WindowPrefs::load();
            assert!(set.mouse_play && set.buttons_bar && !set.pause_in_background && set.turbo_a);
            assert_eq!(set.fast_speed, 3, "only the speeds the menu offers");
            fs::write(&path, "not json").unwrap();
            assert_eq!(WindowPrefs::load(), WindowPrefs::default());
        });
    }

    #[test]
    fn a_saved_place_is_used_only_on_a_screen_that_is_still_there() {
        let screens = [(0, 0, 1920, 1080), (-1280, 0, 1280, 1024)];
        assert!(on_a_screen((100, 100), &screens));
        assert!(on_a_screen((-8, -8), &screens), "a maximized window's invisible border");
        assert!(on_a_screen((-1200, 300), &screens), "the left screen");
        assert!(!on_a_screen((2500, 100), &screens), "a screen that was unplugged");
        assert!(!on_a_screen((1850, 100), &screens), "too little of it on the screen to drag");
        assert!(!on_a_screen((100, 1070), &screens), "the title bar below the screen");
        assert!(!on_a_screen((100, 100), &[]));
    }

    #[test]
    fn playstation_buttons_map_by_position_on_usb_and_bluetooth() {
        use crate::playstation::{parse_report, Connection, Model};
        // A DualSense over USB: buttons from byte 8, the left stick at 1 and 2.
        let usb = |b0: u8, b1: u8, lx: u8, ly: u8| {
            let mut r = vec![0u8; 64];
            r[0] = 0x01;
            (r[1], r[2], r[3], r[4]) = (lx, ly, 128, 128);
            (r[8], r[9]) = (b0, b1);
            playstation_buttons(&parse_report(Model::DualSense, Connection::Usb, &r).unwrap())
        };
        assert_eq!(usb(0x08, 0, 128, 128), 0, "nothing pressed");
        assert_eq!(usb(0x28, 0, 128, 128), button::B, "cross, at the bottom");
        assert_eq!(usb(0x48, 0, 128, 128), button::A, "circle, on the right");
        assert_eq!(usb(0x18, 0, 128, 128), button::Y);
        assert_eq!(usb(0x88, 0, 128, 128), button::X);
        assert_eq!(usb(0x08, 0x20 | 0x10, 128, 128), button::START | button::SELECT, "Options and Create");
        assert_eq!(usb(0x08, 0x01 | 0x02, 128, 128), button::L | button::R);
        assert_eq!(usb(0x08, 0x04 | 0x08 | 0x40 | 0x80, 128, 128), 0, "L2, R2 and the stick clicks do nothing");
        assert_eq!(usb(0x00, 0, 128, 128), button::UP);
        assert_eq!(usb(0x03, 0, 128, 128), button::DOWN | button::RIGHT);
        assert_eq!(usb(0x07, 0, 128, 128), button::UP | button::LEFT);
        assert_eq!(usb(0x08, 0, 20, 240), button::LEFT | button::DOWN, "the left stick as the D-pad");
        assert_eq!(usb(0x08, 0, 150, 110), 0, "inside the dead zone");
        // Over Bluetooth, the full report starts a byte later.
        let mut bt = vec![0u8; 78];
        bt[0] = 0x31;
        (bt[2], bt[3], bt[9]) = (128, 128, 0x48);
        assert_eq!(playstation_buttons(&parse_report(Model::DualSense, Connection::Bluetooth, &bt).unwrap()), button::A);
        // The short Bluetooth report, and a DualShock 4 over USB: buttons from byte 5.
        let mut short = vec![0u8; 10];
        short[0] = 0x01;
        (short[1], short[2], short[5], short[6]) = (128, 128, 0x22, 0x20);
        assert_eq!(playstation_buttons(&parse_report(Model::DualSense, Connection::Bluetooth, &short).unwrap()), button::B | button::RIGHT | button::START);
        let mut ds4 = vec![0u8; 64];
        ds4[0] = 0x01;
        (ds4[1], ds4[2], ds4[5], ds4[6]) = (128, 128, 0x88, 0x10);
        assert_eq!(playstation_buttons(&parse_report(Model::DualShock4, Connection::Usb, &ds4).unwrap()), button::X | button::SELECT);
        // And over Bluetooth, two bytes later.
        let mut ds4bt = vec![0u8; 78];
        ds4bt[0] = 0x11;
        (ds4bt[3], ds4bt[4], ds4bt[7]) = (128, 128, 0x06);
        assert_eq!(playstation_buttons(&parse_report(Model::DualShock4, Connection::Bluetooth, &ds4bt).unwrap()), button::LEFT);
    }

    #[test]
    fn the_picture_fits_the_window_and_keeps_its_shape() {
        assert_eq!(fit(240, 160, 0.0, 960, 640), (0, 0, 960, 640));
        assert_eq!(fit(240, 160, 0.0, 1280, 640), (160, 0, 960, 640));
        assert_eq!(fit(160, 144, 10.0 / 9.0, 800, 800), (0, 40, 800, 720));
        let src = [1, 2, 3, 4];
        let mut dst = vec![9; 6 * 4];
        draw(&src, 2, 2, 0.0, &mut dst, 6, 4);
        assert_eq!(&dst[..6], &[0, 1, 1, 2, 2, 0]);
        assert_eq!(&dst[18..], &[0, 3, 3, 4, 4, 0]);
    }

    #[test]
    fn sound_is_resampled_to_the_sound_cards_rate() {
        for in_rate in [32_768.0, 2_097_152.0] {
            let mut r = Resampler::new(in_rate, 48_000.0);
            let input = vec![1000i16; (in_rate as usize / 10) * 2];
            let mut out = Vec::new();
            r.process(&input, 1.0, &mut out);
            let frames = out.len() / 2;
            assert!((4_790..=4_810).contains(&frames), "{in_rate}: {frames}");
            assert!(out[10..].iter().all(|s| (s - 1000.0 / 32768.0).abs() < 1e-4));
        }
        assert!(rate_adjust(200, 100) < 1.0 && rate_adjust(50, 100) > 1.0);
        assert_eq!(rate_adjust(100, 100), 1.0);
    }

    #[test]
    fn option_defaults_are_the_first_choice() {
        let d = option_defaults(&[("a".into(), "Thing; on|off".into()), ("bad".into(), "no choices".into())]);
        assert_eq!(d["a"].to_str().unwrap(), "on");
        assert!(!d.contains_key("bad"));
    }

    #[test]
    fn the_best_installed_core_is_picked() {
        let files: Vec<PathBuf> = ["vbam", "mgba", "gambatte"].iter().map(|c| PathBuf::from(format!("/cores/{c}{CORE_SUFFIX}"))).collect();
        assert_eq!(core_name(&core_for(&files, System::GameBoyAdvance).unwrap()), "mgba");
        assert_eq!(core_name(&core_for(&files, System::GameBoy).unwrap()), "gambatte");
        assert!(core_for(&files, System::Snes).is_none());
        assert!(core_for(&files, System::Ps1).is_none(), "the window has no 3D");
    }
}
