//! The PC's real mouse, keyboard, hotkeys, recording hooks and Roblox windows.
//!
//! Input goes in with SendInput, at absolute spots on the whole desktop.
//! The recording hooks are installed only between Record and Stop; they
//! ignore input a program sent (so a playback is never recorded) and anything
//! done in Kakusei's own windows (so its passwords never are). The hotkeys use
//! RegisterHotKey, which hears those keys and no others.

use std::ffi::c_void;
use std::sync::mpsc;
use std::sync::{Mutex, MutexGuard};
use std::thread::JoinHandle;
use std::time::Duration;

use windows::core::{BOOL, PWSTR};
use windows::Win32::Foundation::{CloseHandle, ERROR_ACCESS_DENIED, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::ClientToScreen;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED};
use windows::Win32::System::SystemInformation::GetTickCount;
use windows::Win32::System::Threading::{
    AttachThreadInput, GetCurrentProcessId, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetLastInputInfo, RegisterHotKey, SendInput, UnregisterHotKey, HOT_KEY_MODIFIERS, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE,
    KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_SCANCODE, LASTINPUTINFO, MOD_ALT, MOD_CONTROL,
    MOD_NOREPEAT, MOD_SHIFT, MOUSEEVENTF_ABSOLUTE, MOUSEEVENTF_HWHEEL, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP,
    MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_MOVE, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP,
    MOUSEEVENTF_VIRTUALDESK, MOUSEEVENTF_WHEEL, MOUSEINPUT, MOUSE_EVENT_FLAGS, VIRTUAL_KEY,
};
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, CallNextHookEx, EnumWindows, GetAncestor, GetClassNameW, GetClientRect, GetCursorPos, GetForegroundWindow, GetMessageW, PostMessageW, WM_NULL,
    GetSystemMetrics, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, PeekMessageW,
    PostThreadMessageW, SetForegroundWindow, SetWindowsHookExW, ShowWindow, UnhookWindowsHookEx, WindowFromPoint, GA_ROOT,
    KBDLLHOOKSTRUCT, LLKHF_EXTENDED, LLKHF_INJECTED, LLKHF_LOWER_IL_INJECTED, LLMHF_INJECTED, LLMHF_LOWER_IL_INJECTED, MSG,
    MSLLHOOKSTRUCT, PM_NOREMOVE, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SW_MINIMIZE,
    SW_RESTORE, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_HOTKEY, WM_KEYDOWN, WM_LBUTTONDOWN, WM_LBUTTONUP, WM_MBUTTONDOWN, WM_MBUTTONUP,
    WM_MOUSEHWHEEL, WM_MOUSEMOVE, WM_MOUSEWHEEL, WM_QUIT, WM_RBUTTONDOWN, WM_RBUTTONUP, WM_SYSKEYDOWN,
};

use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine;
use windows::Storage::Streams::DataWriter;
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits, ReleaseDC, SelectObject, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, CAPTUREBLT, DIB_RGB_COLORS, SRCCOPY,
};
use windows::Win32::System::Diagnostics::Debug::MessageBeep;
use windows::Win32::UI::WindowsAndMessaging::MB_ICONASTERISK;

use super::awake::{Nudge, Win};
use super::engine::{Input, Out, Platform};
use super::spin::{Eyes, Frame};
use super::{absolute, vk_of, Button, Hotkeys, Point, Raw, Rect, Taken, WinMark, APP_MAX, STEPS_MAX};

/// Marks the input Kakusei sends.
const MARK: usize = 0x4B41_4B55;
/// The recording hooks keep at most this many things (moves are thinned later).
const RAW_MAX: usize = STEPS_MAX * 4;
const ROBLOX_EXE: &str = "RobloxPlayerBeta.exe";

/// This PC.
pub struct Pc;

fn guard<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

fn screen() -> Rect {
    // SAFETY: plain reads of system metrics.
    unsafe {
        Rect {
            x: GetSystemMetrics(SM_XVIRTUALSCREEN),
            y: GetSystemMetrics(SM_YVIRTUALSCREEN),
            w: GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1),
            h: GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1),
        }
    }
}

fn cursor() -> Point {
    let mut p = POINT::default();
    // SAFETY: p is a valid out-pointer.
    let _ = unsafe { GetCursorPos(&mut p) };
    Point { x: p.x, y: p.y }
}

/// A window of Kakusei's own: the main window or the tiny bar. (Kakusei's
/// game windows are programs of their own, so they can be clicked.)
fn ours(hwnd: HWND) -> bool {
    if hwnd.0.is_null() {
        return false;
    }
    let mut pid = 0u32;
    // SAFETY: both take any window handle; pid is a valid out-pointer.
    unsafe {
        let root = GetAncestor(hwnd, GA_ROOT);
        GetWindowThreadProcessId(if root.0.is_null() { hwnd } else { root }, Some(&mut pid));
        pid == GetCurrentProcessId()
    }
}

fn ours_at(p: Point) -> bool {
    // SAFETY: takes any point.
    ours(unsafe { WindowFromPoint(POINT { x: p.x, y: p.y }) })
}

fn ours_in_front() -> bool {
    // SAFETY: no arguments.
    ours(unsafe { GetForegroundWindow() })
}

/// The top-level window a window belongs to.
fn root(w: HWND) -> HWND {
    // SAFETY: takes any window handle.
    let r = unsafe { GetAncestor(w, GA_ROOT) };
    if r.0.is_null() {
        w
    } else {
        r
    }
}

/// The inside of a window (without its frame), on the whole desktop. None
/// when it has none (minimized) or is gone.
fn inside(w: HWND) -> Option<Rect> {
    let mut r = RECT::default();
    let mut p = POINT::default();
    // SAFETY: both are valid out-pointers; a closed window makes the calls fail.
    unsafe {
        GetClientRect(w, &mut r).ok()?;
        if !ClientToScreen(w, &mut p).as_bool() {
            return None;
        }
    }
    let (cw, ch) = (r.right - r.left, r.bottom - r.top);
    (cw > 0 && ch > 0).then_some(Rect { x: p.x, y: p.y, w: cw, h: ch })
}

/// The file name of the program a window belongs to ("RobloxPlayerBeta.exe").
fn exe_of(hwnd: HWND) -> Option<String> {
    let mut pid = 0u32;
    // SAFETY: hwnd is a window handle; the process handle is closed before returning.
    unsafe {
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len).is_ok();
        let _ = CloseHandle(p);
        let full = ok.then(|| String::from_utf16_lossy(&buf[..len as usize]))?;
        full.rsplit(['\\', '/']).next().map(str::to_string).filter(|n| !n.is_empty())
    }
}

/// Windows won't let input into this window: it runs above Kakusei (as
/// administrator). Windows refuses even a message that does nothing, with
/// "access denied", which is what its documentation says it does then.
fn barred_window(w: HWND) -> bool {
    if w.0.is_null() || ours(w) {
        return false;
    }
    // SAFETY: WM_NULL does nothing; a closed window makes the call fail.
    match unsafe { PostMessageW(Some(w), WM_NULL, WPARAM(0), LPARAM(0)) } {
        Ok(()) => false,
        Err(e) => e.code() == ERROR_ACCESS_DENIED.to_hresult(),
    }
}

fn mouse(dx: i32, dy: i32, data: i32, flags: MOUSE_EVENT_FLAGS) -> INPUT {
    INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx, dy, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: MARK } } }
}

fn moved(p: Point, r: Rect) -> INPUT {
    let (x, y) = absolute(p, r);
    mouse(x, y, 0, MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK)
}

/// A key by its place on the keyboard (what games read), else by its code.
fn key(vk: u16, scan: u16, ext: bool, down: bool) -> INPUT {
    let mut flags = KEYBD_EVENT_FLAGS(0);
    if scan != 0 {
        flags |= KEYEVENTF_SCANCODE;
    }
    if ext {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    if !down {
        flags |= KEYEVENTF_KEYUP;
    }
    let ki = KEYBDINPUT { wVk: VIRTUAL_KEY(if scan == 0 { vk } else { 0 }), wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: MARK };
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki } }
}

fn button(b: Button, down: bool) -> MOUSE_EVENT_FLAGS {
    match (b, down) {
        (Button::Left, true) => MOUSEEVENTF_LEFTDOWN,
        (Button::Left, false) => MOUSEEVENTF_LEFTUP,
        (Button::Right, true) => MOUSEEVENTF_RIGHTDOWN,
        (Button::Right, false) => MOUSEEVENTF_RIGHTUP,
        (Button::Middle, true) => MOUSEEVENTF_MIDDLEDOWN,
        (Button::Middle, false) => MOUSEEVENTF_MIDDLEUP,
    }
}

fn send_all(inputs: &[INPUT]) -> Result<(), String> {
    if inputs.is_empty() {
        return Ok(());
    }
    // SAFETY: the slice is valid for the call, and the size is INPUT's.
    let n = unsafe { SendInput(inputs, std::mem::size_of::<INPUT>() as i32) };
    if (n as usize) < inputs.len() {
        return Err("Windows didn't take the input: the PC may be locked, or a Windows prompt is open.".into());
    }
    Ok(())
}

impl Input for Pc {
    fn send(&self, out: &[Out]) -> Result<bool, String> {
        let r = screen();
        let target = out.iter().rev().find_map(|o| if let Out::Move(p) = o { Some(*p) } else { None }).unwrap_or_else(cursor);
        let mouse_press = out.iter().any(|o| matches!(o, Out::Button { down: true, .. } | Out::Scroll { .. }));
        let key_press = out.iter().any(|o| matches!(o, Out::Key { down: true, .. }));
        // Never press anything in Kakusei itself (its buttons, its Journal).
        if (mouse_press && ours_at(target)) || (key_press && ours_in_front()) {
            return Ok(false);
        }
        let inputs: Vec<INPUT> = out
            .iter()
            .map(|o| match *o {
                Out::Move(p) => moved(p, r),
                Out::Button { b, down } => mouse(0, 0, 0, button(b, down)),
                Out::Scroll { d, h } => mouse(0, 0, d, if h { MOUSEEVENTF_HWHEEL } else { MOUSEEVENTF_WHEEL }),
                Out::Key { vk, scan, ext, down } => key(vk, scan, ext, down),
            })
            .collect();
        send_all(&inputs).map(|_| true)
    }
    fn cursor(&self) -> Point {
        cursor()
    }
    fn screen(&self) -> Rect {
        screen()
    }
    fn barred(&self, at: Option<Point>) -> bool {
        // SAFETY: both take anything.
        let w = unsafe {
            match at {
                Some(p) => WindowFromPoint(POINT { x: p.x, y: p.y }),
                None => GetForegroundWindow(),
            }
        };
        barred_window(w)
    }
}

// ---------------------------------------------------------------- recording

struct Rec {
    raw: Vec<Raw>,
    full: bool,
    /// The windows pressed into: (window, its inside at the first press, presses).
    wins: Vec<(isize, Rect, u32)>,
    start: u32,
    thread: u32,
    join: Option<JoinHandle<()>>,
}

static REC: Mutex<Option<Rec>> = Mutex::new(None);

/// Keeps what a hook saw, timed from the start of the recording.
fn keep(event: Raw, time: u32) {
    let mut g = guard(&REC);
    let Some(rec) = g.as_mut() else { return };
    if rec.raw.len() >= RAW_MAX {
        rec.full = true;
        return;
    }
    rec.raw.push(event.at(time.wrapping_sub(rec.start) as u64));
}

/// Windows' own desktop and taskbar: clicking them isn't working in an app.
const SHELL: [&str; 4] = ["Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Progman", "WorkerW"];

/// Counts a press into a window, so the recording knows which it was made in.
fn note_window(w: HWND) {
    if w.0.is_null() || ours(w) {
        return;
    }
    let w = root(w);
    let id = w.0 as isize;
    {
        let mut g = guard(&REC);
        let Some(rec) = g.as_mut() else { return };
        if let Some(e) = rec.wins.iter_mut().find(|e| e.0 == id) {
            e.2 += 1;
            return;
        }
        if rec.wins.len() >= 16 {
            return;
        }
    }
    // SAFETY: the buffer is ours.
    let class = text(|b| unsafe { GetClassNameW(w, b) });
    if SHELL.contains(&class.as_str()) {
        return;
    }
    if let (Some(r), Some(rec)) = (inside(w), guard(&REC).as_mut()) {
        rec.wins.push((id, r, 1));
    }
}

unsafe extern "system" fn mouse_hook(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        // SAFETY: for WH_MOUSE_LL with code >= 0, lparam points at an MSLLHOOKSTRUCT.
        let m = unsafe { &*(lparam.0 as *const MSLLHOOKSTRUCT) };
        let (x, y) = (m.pt.x, m.pt.y);
        if m.flags & (LLMHF_INJECTED | LLMHF_LOWER_IL_INJECTED) == 0 && !ours_at(Point { x, y }) {
            let d = (m.mouseData >> 16) as u16 as i16 as i32;
            let t = 0;
            let ev = match wparam.0 as u32 {
                WM_MOUSEMOVE => Some(Raw::Move { x, y, t }),
                WM_LBUTTONDOWN => Some(Raw::Down { b: Button::Left, x, y, t }),
                WM_LBUTTONUP => Some(Raw::Up { b: Button::Left, x, y, t }),
                WM_RBUTTONDOWN => Some(Raw::Down { b: Button::Right, x, y, t }),
                WM_RBUTTONUP => Some(Raw::Up { b: Button::Right, x, y, t }),
                WM_MBUTTONDOWN => Some(Raw::Down { b: Button::Middle, x, y, t }),
                WM_MBUTTONUP => Some(Raw::Up { b: Button::Middle, x, y, t }),
                WM_MOUSEWHEEL => Some(Raw::Scroll { d, h: false, t }),
                WM_MOUSEHWHEEL => Some(Raw::Scroll { d, h: true, t }),
                _ => None,
            };
            if let Some(ev) = ev {
                if matches!(ev, Raw::Down { .. }) {
                    // SAFETY: takes any point.
                    note_window(unsafe { WindowFromPoint(m.pt) });
                }
                keep(ev, m.time);
            }
        }
    }
    // SAFETY: the input goes on unchanged, as every hook must let it.
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

unsafe extern "system" fn key_hook(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        // SAFETY: for WH_KEYBOARD_LL with code >= 0, lparam points at a KBDLLHOOKSTRUCT.
        let k = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
        let injected = k.flags.0 & (LLKHF_INJECTED.0 | LLKHF_LOWER_IL_INJECTED.0) != 0;
        if !injected && !ours_in_front() {
            let down = matches!(wparam.0 as u32, WM_KEYDOWN | WM_SYSKEYDOWN);
            let (vk, scan, ext) = (k.vkCode as u16, k.scanCode as u16, k.flags.0 & LLKHF_EXTENDED.0 != 0);
            if down {
                // SAFETY: no arguments.
                note_window(unsafe { GetForegroundWindow() });
            }
            keep(Raw::Key { vk, scan, ext, down, t: 0 }, k.time);
        }
    }
    // SAFETY: the key goes on unchanged.
    unsafe { CallNextHookEx(None, code, wparam, lparam) }
}

/// The recording thread: hooks in, then a message loop until Stop.
fn record_thread(ready: mpsc::Sender<Result<u32, String>>) {
    let mut msg = MSG::default();
    // SAFETY: msg is a valid out-pointer; the hook procedures are plain functions
    // of this program that live as long as it does; both hooks come off before
    // the thread ends.
    unsafe {
        // Makes this thread's message queue, so Stop can be posted to it.
        let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE);
        let module = GetModuleHandleW(None).ok().map(HINSTANCE::from);
        let m = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_hook), module, 0);
        let k = SetWindowsHookExW(WH_KEYBOARD_LL, Some(key_hook), module, 0);
        if let (Ok(m), Ok(k)) = (&m, &k) {
            let _ = ready.send(Ok(GetCurrentThreadId()));
            while GetMessageW(&mut msg, None, 0, 0).0 > 0 {}
            let _ = UnhookWindowsHookEx(*m);
            let _ = UnhookWindowsHookEx(*k);
            return;
        }
        for h in [m, k].into_iter().flatten() {
            let _ = UnhookWindowsHookEx(h);
        }
    }
    let _ = ready.send(Err("Windows didn't let Kakusei record.".into()));
}

// ---------------------------------------------------------------- hotkeys

struct Hot {
    thread: u32,
    join: JoinHandle<()>,
}

static HOT: Mutex<Option<Hot>> = Mutex::new(None);

type HotList = Vec<(&'static str, HOT_KEY_MODIFIERS, u32, String)>;

fn hotkey_thread(list: HotList, ready: mpsc::Sender<(u32, Vec<String>)>) {
    let mut msg = MSG::default();
    let mut problems = vec![];
    let mut ids = vec![];
    // SAFETY: msg is a valid out-pointer; every hotkey registered here is
    // unregistered here, on the same thread.
    unsafe {
        let _ = PeekMessageW(&mut msg, None, 0, 0, PM_NOREMOVE);
        for (i, (_, mods, vk, label)) in list.iter().enumerate() {
            let id = i as i32 + 1;
            if RegisterHotKey(None, id, *mods | MOD_NOREPEAT, *vk).is_ok() {
                ids.push(id);
            } else {
                problems.push(label.clone());
            }
        }
        let _ = ready.send((GetCurrentThreadId(), problems));
        while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
            if msg.message == WM_HOTKEY {
                if let Some((what, ..)) = list.get(msg.wParam.0.wrapping_sub(1)) {
                    super::engine::global().hotkey(what);
                }
            }
        }
        for id in ids {
            let _ = UnregisterHotKey(None, id);
        }
    }
}

fn quit(thread: u32) {
    // SAFETY: posts WM_QUIT to a thread of ours that has a message queue.
    let _ = unsafe { PostThreadMessageW(thread, WM_QUIT, WPARAM(0), LPARAM(0)) };
}

// ---------------------------------------------------------------- Roblox

fn text(f: impl FnOnce(&mut [u16]) -> i32) -> String {
    let mut buf = [0u16; 64];
    let n = f(&mut buf).clamp(0, 64) as usize;
    String::from_utf16_lossy(&buf[..n])
}

/// The window belongs to the Roblox player (not Studio).
fn is_roblox(hwnd: HWND) -> bool {
    exe_of(hwnd).is_some_and(|n| n.eq_ignore_ascii_case(ROBLOX_EXE))
}

/// Every visible top-level window.
fn visible_windows() -> Vec<HWND> {
    unsafe extern "system" fn each(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // SAFETY: lparam is the Vec passed below, alive for the whole EnumWindows call.
        let found = unsafe { &mut *(lparam.0 as *mut Vec<HWND>) };
        // SAFETY: hwnd comes from EnumWindows.
        if unsafe { IsWindowVisible(hwnd) }.as_bool() {
            found.push(hwnd);
        }
        BOOL(1)
    }
    let mut found: Vec<HWND> = vec![];
    // SAFETY: the callback only uses `found` during the call.
    unsafe {
        let _ = EnumWindows(Some(each), LPARAM(&mut found as *mut Vec<HWND> as isize));
    }
    found
}

/// Makes a window the one in front. Windows lets only the app in front do
/// that, so Kakusei borrows its input for a moment.
fn bring_forward(w: HWND) -> bool {
    // SAFETY: plain window calls on handles that may be gone (they then fail).
    unsafe {
        let fg = GetForegroundWindow();
        if fg == w {
            return true;
        }
        let me = GetCurrentThreadId();
        let theirs = if fg.0.is_null() { 0 } else { GetWindowThreadProcessId(fg, None) };
        let attached = theirs != 0 && theirs != me && AttachThreadInput(me, theirs, true).as_bool();
        let _ = BringWindowToTop(w);
        let _ = SetForegroundWindow(w);
        if attached {
            let _ = AttachThreadInput(me, theirs, false);
        }
        GetForegroundWindow() == w
    }
}

fn pause(ms: u64) {
    std::thread::sleep(Duration::from_millis(ms));
}

/// The tiny input itself, to the window in front.
fn poke(w: HWND, how: Nudge) -> Result<(), String> {
    // SAFETY: no arguments.
    if unsafe { GetForegroundWindow() } != w {
        return Err("Roblox wasn't in front, so it wasn't nudged.".into());
    }
    match how {
        Nudge::Jump => {
            send_all(&[key(0x20, 0x39, false, true)])?;
            pause(60);
            send_all(&[key(0x20, 0x39, false, false)])
        }
        Nudge::Move => {
            let mut rect = RECT::default();
            // SAFETY: rect is a valid out-pointer.
            unsafe { GetWindowRect(w, &mut rect) }.map_err(|_| "Roblox closed.".to_string())?;
            let mid = Point { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 };
            let (was, r) = (cursor(), screen());
            for p in [mid, Point { x: mid.x + 3, y: mid.y }, mid] {
                send_all(&[moved(p, r)])?;
                pause(40);
            }
            send_all(&[moved(was, r)])
        }
    }
}

impl Platform for Pc {
    fn works(&self) -> bool {
        true
    }

    fn record_start(&self) -> Result<(), String> {
        {
            let mut g = guard(&REC);
            if g.is_some() {
                return Err("Kakusei is already recording.".into());
            }
            // SAFETY: no arguments.
            let start = unsafe { GetTickCount() };
            *g = Some(Rec { raw: Vec::new(), full: false, wins: Vec::new(), start, thread: 0, join: None });
        }
        let (tx, rx) = mpsc::channel();
        let join = std::thread::spawn(move || record_thread(tx));
        match rx.recv_timeout(Duration::from_secs(5)) {
            Ok(Ok(thread)) => {
                if let Some(rec) = guard(&REC).as_mut() {
                    rec.thread = thread;
                    rec.join = Some(join);
                }
                Ok(())
            }
            Ok(Err(e)) => {
                *guard(&REC) = None;
                let _ = join.join();
                Err(e)
            }
            Err(_) => {
                *guard(&REC) = None;
                Err("Windows didn't start the recording.".into())
            }
        }
    }

    fn record_stop(&self) -> Taken {
        let (thread, join) = match guard(&REC).as_mut() {
            Some(rec) => (rec.thread, rec.join.take()),
            None => return Taken::default(),
        };
        quit(thread);
        if let Some(j) = join {
            let _ = j.join();
        }
        let Some(rec) = guard(&REC).take() else { return Taken::default() };
        // The window most presses went into, by its program's name.
        let win = rec.wins.iter().max_by_key(|e| e.2).and_then(|&(id, rect, _)| {
            let app = exe_of(HWND(id as *mut c_void))?;
            (app.chars().count() <= APP_MAX).then_some(WinMark { app, rect })
        });
        Taken { raw: rec.raw, full: rec.full, win }
    }

    fn window_of(&self, app: &str) -> Option<(isize, Rect)> {
        // SAFETY: no arguments.
        let front = unsafe { GetForegroundWindow() };
        let mine: Vec<HWND> = visible_windows().into_iter().filter(|h| !ours(*h) && exe_of(*h).is_some_and(|n| n.eq_ignore_ascii_case(app))).collect();
        let area = |h: &HWND| inside(*h).map_or(0, |r| r.w as i64 * r.h as i64);
        let w = mine.iter().find(|h| **h == front).or_else(|| mine.iter().max_by_key(|h| area(h)))?;
        // A minimized window has no inside until it's brought back.
        Some((w.0 as isize, inside(*w).unwrap_or(Rect { x: 0, y: 0, w: 1, h: 1 })))
    }

    fn to_front(&self, id: isize) -> bool {
        let w = HWND(id as *mut c_void);
        // SAFETY: plain window calls; a closed window makes them fail.
        unsafe {
            if !IsWindow(Some(w)).as_bool() {
                return false;
            }
            if IsIconic(w).as_bool() {
                let _ = ShowWindow(w, SW_RESTORE);
            }
        }
        let ok = bring_forward(w);
        pause(150);
        ok
    }

    fn ours_at(&self, p: Point) -> bool {
        ours_at(p)
    }

    fn recorded(&self) -> usize {
        guard(&REC).as_ref().map_or(0, |r| r.raw.len())
    }

    fn hotkeys(&self, keys: Option<&Hotkeys>) -> Vec<String> {
        let old = guard(&HOT).take();
        if let Some(h) = old {
            quit(h.thread);
            let _ = h.join.join();
        }
        let Some(keys) = keys else { return vec![] };
        let list: HotList = keys
            .all()
            .iter()
            .filter_map(|(what, h)| {
                let mut mods = HOT_KEY_MODIFIERS(0);
                if h.ctrl {
                    mods |= MOD_CONTROL;
                }
                if h.alt {
                    mods |= MOD_ALT;
                }
                if h.shift {
                    mods |= MOD_SHIFT;
                }
                Some((*what, mods, vk_of(&h.key)? as u32, h.label()))
            })
            .collect();
        let (tx, rx) = mpsc::channel();
        let join = std::thread::spawn(move || hotkey_thread(list, tx));
        match rx.recv_timeout(Duration::from_secs(5)) {
            Ok((thread, problems)) => {
                *guard(&HOT) = Some(Hot { thread, join });
                problems
            }
            Err(_) => keys.all().iter().map(|(_, h)| h.label()).collect(),
        }
    }

    fn roblox(&self) -> Vec<Win> {
        let found: Vec<HWND> = visible_windows()
            .into_iter()
            .filter(|&hwnd| {
                // SAFETY: hwnd comes from EnumWindows; the buffers are ours.
                let (class, title) = unsafe { (text(|b| GetClassNameW(hwnd, b)), text(|b| GetWindowTextW(hwnd, b))) };
                class == "WINDOWSCLIENT" || title == "Roblox"
            })
            .collect();
        // SAFETY: no arguments.
        let front = unsafe { GetForegroundWindow() };
        found
            .into_iter()
            .filter(|h| is_roblox(*h))
            // SAFETY: h is a window handle.
            .map(|h| Win { id: h.0 as isize, front: h == front, minimized: unsafe { IsIconic(h) }.as_bool() })
            .collect()
    }

    fn idle_ms(&self) -> u64 {
        let mut li = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        // SAFETY: li is a valid, sized out-pointer.
        unsafe {
            if !GetLastInputInfo(&mut li).as_bool() {
                return 0;
            }
            GetTickCount().wrapping_sub(li.dwTime) as u64
        }
    }

    fn nudge(&self, id: isize, how: Nudge, switch: bool) -> Result<(), String> {
        let w = HWND(id as *mut c_void);
        // SAFETY: plain window calls; a closed window makes them fail, not misbehave.
        unsafe {
            if !IsWindow(Some(w)).as_bool() {
                return Err("Roblox closed.".into());
            }
            let before = GetForegroundWindow();
            let minimized = IsIconic(w).as_bool();
            if switch {
                if minimized {
                    let _ = ShowWindow(w, SW_RESTORE);
                }
                if !bring_forward(w) {
                    if minimized {
                        let _ = ShowWindow(w, SW_MINIMIZE);
                    }
                    return Err("Windows didn't let Kakusei bring Roblox to the front. It tries again in a minute.".into());
                }
                pause(250);
            }
            let done = poke(w, how);
            pause(100);
            if switch {
                if minimized {
                    let _ = ShowWindow(w, SW_MINIMIZE);
                }
                if !before.0.is_null() && before != w {
                    bring_forward(before);
                }
            }
            done
        }
    }

    fn no_sleep(&self, on: bool) {
        // SAFETY: sets this thread's own request; ES_CONTINUOUS alone clears it.
        unsafe {
            SetThreadExecutionState(if on { ES_CONTINUOUS | ES_SYSTEM_REQUIRED } else { ES_CONTINUOUS });
        }
    }
}

// ---------------------------------------------------------------- auto-spin's eyes

const NO_OCR: &str = "Windows can't read text on this PC yet: add a language with text recognition in Settings, Time & language, Language & region (English has it).";

/// Copies a box of the screen (every screen, as you see it).
fn grab(r: Rect) -> Result<Frame, String> {
    let (w, h) = (r.w.max(1), r.h.max(1));
    let mut px = vec![0u8; (w as usize) * (h as usize) * 4];
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            // Negative: top row first.
            biHeight: -h,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    // SAFETY: every handle made here is let go here; px holds w × h 32-bit
    // pixels, which is what GetDIBits writes for this header; the bitmap is
    // out of the DC when it's read, as GetDIBits needs.
    let ok = unsafe {
        let screen = GetDC(None);
        if screen.is_invalid() {
            return Err("Couldn't look at the screen.".into());
        }
        let mem = CreateCompatibleDC(Some(screen));
        let bmp = CreateCompatibleBitmap(screen, w, h);
        let old = SelectObject(mem, bmp.into());
        let copied = BitBlt(mem, 0, 0, w, h, Some(screen), r.x, r.y, SRCCOPY | CAPTUREBLT).is_ok();
        SelectObject(mem, old);
        let lines = GetDIBits(mem, bmp, 0, h as u32, Some(px.as_mut_ptr().cast::<c_void>()), &mut info, DIB_RGB_COLORS);
        let _ = DeleteObject(bmp.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        copied && lines == h
    };
    if !ok {
        return Err("Couldn't look at the screen: the PC may be locked.".into());
    }
    for p in px.chunks_exact_mut(4) {
        p[3] = 255;
    }
    Ok(Frame { w: w as u32, h: h as u32, px })
}

/// The longest side Windows reads in one go, on this PC.
fn read_max_side() -> u32 {
    OcrEngine::MaxImageDimension().unwrap_or(super::spin::READ_MAX_SIDE).max(64)
}

/// Windows' own text recognition, on this PC, of a box as it's given.
fn ocr_as_is(f: &Frame) -> Result<String, String> {
    if f.w == 0 || f.h == 0 || f.px.len() < (f.w * f.h * 4) as usize {
        return Ok(String::new());
    }
    let bad = |e: windows::core::Error| format!("Windows couldn't read the box: {}", e.message());
    let engine = OcrEngine::TryCreateFromUserProfileLanguages().map_err(|_| NO_OCR.to_string())?;
    let writer = DataWriter::new().map_err(bad)?;
    writer.WriteBytes(&f.px).map_err(bad)?;
    let buf = writer.DetachBuffer().map_err(bad)?;
    let bmp = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(&buf, BitmapPixelFormat::Bgra8, f.w as i32, f.h as i32, BitmapAlphaMode::Premultiplied).map_err(bad)?;
    let result = engine.RecognizeAsync(&bmp).map_err(bad)?.get().map_err(bad)?;
    Ok(result.Text().map_err(bad)?.to_string())
}

/// The box read as it is, smoothly enlarged (and never past what Windows can read).
fn ocr(f: &Frame) -> Result<String, String> {
    let max = read_max_side();
    ocr_as_is(&super::spin::scaled(f, super::spin::read_scale(f, max)))
}

impl Eyes for Pc {
    fn grab(&self, r: Rect) -> Result<Frame, String> {
        grab(r)
    }
    fn read(&self, f: &Frame) -> Result<String, String> {
        ocr(f)
    }
    /// As it is, and made easy to read (grey, dark on white): games draw letters
    /// light or dark, coloured or glowing, and one way reads them where the other slips.
    fn readings(&self, f: &Frame) -> Result<Vec<String>, String> {
        let easy = ocr_as_is(&super::spin::for_reading(f, read_max_side()))?;
        let plain = ocr(f)?;
        Ok(if easy.split_whitespace().eq(plain.split_whitespace()) { vec![easy] } else { vec![easy, plain] })
    }
    fn chime(&self) {
        // SAFETY: takes a plain flag.
        let _ = unsafe { MessageBeep(MB_ICONASTERISK) };
    }
}
