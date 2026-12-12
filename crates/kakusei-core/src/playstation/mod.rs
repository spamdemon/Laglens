//! PlayStation on this PC: PS5 and PS4 controllers (what's connected, the
//! battery, a stick drift test) and PS Remote Play (is this PC ready to play
//! the PS5 on it, and opening Sony's app).
//!
//! Read-only. Kakusei reads the reports a controller sends anyway; it never
//! sends anything to it, never installs a driver and never pairs anything.
//! Kakusei's game window reads the buttons the same way (`Watch`).
//! It doesn't install software that makes a PlayStation controller look like
//! an Xbox one either: Steam does that for Steam games, and the old drivers
//! for it (ViGEmBus, DS4Windows) are no longer maintained.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

use crate::network::{vpn::PingSummary, LinkInfo, LinkKind};

#[cfg(windows)]
mod windows;

/// Sony's USB vendor id.
pub const SONY: u16 = 0x054C;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Model {
    DualSense,
    DualSenseEdge,
    DualShock4,
}

impl Model {
    pub fn from_product(product: u16) -> Option<Model> {
        match product {
            0x0CE6 => Some(Model::DualSense),
            0x0DF2 => Some(Model::DualSenseEdge),
            0x05C4 | 0x09CC => Some(Model::DualShock4),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Model::DualSense => "DualSense",
            Model::DualSenseEdge => "DualSense Edge",
            Model::DualShock4 => "DualShock 4",
        }
    }

    fn is_dualsense(self) -> bool {
        matches!(self, Model::DualSense | Model::DualSenseEdge)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Connection {
    Usb,
    Bluetooth,
}

/// Windows names a Bluetooth controller's device after the Bluetooth HID
/// service ("{00001124-0000-1000-8000-00805f9b34fb}"); a USB one after its
/// USB ids ("hid#vid_054c&pid_0ce6...").
pub fn connection_from_path(path: &str) -> Connection {
    let p = path.to_ascii_lowercase();
    if p.contains("00001124-0000-1000-8000-00805f9b34fb") || p.contains("bthenum") || p.contains("bthledevice") {
        Connection::Bluetooth
    } else {
        Connection::Usb
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Battery {
    pub percent: u8,
    pub charging: bool,
    pub full: bool,
}

/// One input report, decoded: sticks and triggers 0–255 (sticks rest near
/// 128; y grows downwards), the buttons, and the battery when the report
/// carries it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Reading {
    pub lx: u8,
    pub ly: u8,
    pub rx: u8,
    pub ry: u8,
    pub l2: u8,
    pub r2: u8,
    /// As the controller sends them (the same on a DualSense and a DualShock 4):
    /// the D-pad's direction in the low 4 bits of the first byte (0 up, then
    /// clockwise to 7; 8 when it's let go), then square, cross, circle and
    /// triangle; L1, R1, L2, R2, Create (Share), Options, L3, R3; PS and the
    /// touchpad's click.
    pub buttons: [u8; 3],
    pub battery: Option<Battery>,
}

/// The buttons of a controller nobody is touching.
pub const NO_BUTTONS: [u8; 3] = [8, 0, 0];

pub mod buttons {
    //! The bits of `Reading::buttons`.
    pub const SQUARE: u8 = 0x10;
    pub const CROSS: u8 = 0x20;
    pub const CIRCLE: u8 = 0x40;
    pub const TRIANGLE: u8 = 0x80;
    pub const L1: u8 = 0x01;
    pub const R1: u8 = 0x02;
    pub const CREATE: u8 = 0x10;
    pub const OPTIONS: u8 = 0x20;
}

/// Decodes an input report as Windows hands it over (report id first). The
/// layouts are the ones Linux's hid-playstation driver reads.
///
/// Over Bluetooth a controller starts with a short report (0x01: sticks,
/// buttons and triggers only) and sends the full one (0x31 DualSense, 0x11
/// DualShock 4) once a game or Steam asks for it, so the battery only shows
/// over Bluetooth while something like Steam is running.
pub fn parse_report(model: Model, connection: Connection, r: &[u8]) -> Option<Reading> {
    let at = |stick: usize, buttons: usize, l2: usize, r2: usize| Reading {
        lx: r[stick],
        ly: r[stick + 1],
        rx: r[stick + 2],
        ry: r[stick + 3],
        l2: r[l2],
        r2: r[r2],
        buttons: [r[buttons], r[buttons + 1], r[buttons + 2]],
        battery: None,
    };
    let id = *r.first()?;
    match (model.is_dualsense(), connection, id) {
        (true, Connection::Usb, 0x01) if r.len() >= 64 => Some(Reading { battery: dualsense_battery(r[53]), ..at(1, 8, 5, 6) }),
        (true, Connection::Bluetooth, 0x31) if r.len() >= 78 => Some(Reading { battery: dualsense_battery(r[54]), ..at(2, 9, 6, 7) }),
        (false, Connection::Usb, 0x01) if r.len() >= 64 => Some(Reading { battery: dualshock_battery(r[30]), ..at(1, 5, 8, 9) }),
        (false, Connection::Bluetooth, 0x11) if r.len() >= 78 => Some(Reading { battery: dualshock_battery(r[32]), ..at(3, 7, 10, 11) }),
        (_, Connection::Bluetooth, 0x01) if r.len() >= 10 => Some(at(1, 5, 8, 9)),
        _ => None,
    }
}

/// DualSense status byte: level in the low 4 bits (0–10), state in the high 4.
fn dualsense_battery(status: u8) -> Option<Battery> {
    let percent = ((status & 0x0F) as u16 * 10 + 5).min(100) as u8;
    match status >> 4 {
        0x0 => Some(Battery { percent, charging: false, full: false }),
        0x1 => Some(Battery { percent, charging: true, full: false }),
        0x2 => Some(Battery { percent: 100, charging: false, full: true }),
        _ => None, // charging error, too hot or cold
    }
}

/// DualShock 4 status byte: level in the low 4 bits, bit 4 = cable plugged in.
fn dualshock_battery(status: u8) -> Option<Battery> {
    let level = (status & 0x0F) as u16;
    if status & 0x10 == 0 {
        Some(Battery { percent: (level * 10 + 5).min(100) as u8, charging: false, full: false })
    } else if level < 10 {
        Some(Battery { percent: (level * 10 + 5) as u8, charging: true, full: false })
    } else if level <= 11 {
        Some(Battery { percent: 100, charging: false, full: true })
    } else {
        None
    }
}

// ---------------------------------------------------------------- controllers

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Controller {
    pub model: Model,
    pub connection: Connection,
    pub battery: Option<Battery>,
    /// Kakusei could read what it sends (another app can hide it).
    pub readable: bool,
    /// Why the battery isn't shown, when it isn't.
    pub note: Option<String>,
}

/// The note for a controller whose battery Kakusei couldn't read.
pub fn battery_note(readable: bool, connection: Connection) -> Option<String> {
    if !readable {
        Some("Another app is keeping it to itself (DS4Windows or HidHide can), so Kakusei can't read it.".into())
    } else if connection == Connection::Bluetooth {
        Some("Over Bluetooth the controller only reports its battery once a game or Steam asks for it. Plug in the USB cable, or open Steam, and check again.".into())
    } else {
        None
    }
}

/// PlayStation controllers connected to this PC.
pub fn controllers() -> Vec<Controller> {
    #[cfg(windows)]
    {
        windows::controllers()
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

/// The PlayStation controllers, read for as long as this lives (Kakusei's
/// game window keeps one): every one connected now, and any connected later.
/// Reading only, like the rest of this module.
pub struct Watch {
    stop: Arc<AtomicBool>,
    latest: Arc<Mutex<HashMap<String, Reading>>>,
}

impl Watch {
    pub fn start() -> Watch {
        let w = Watch { stop: Arc::new(AtomicBool::new(false)), latest: Arc::new(Mutex::new(HashMap::new())) };
        #[cfg(windows)]
        windows::watch(w.stop.clone(), w.latest.clone());
        w
    }

    /// What each controller sent last.
    pub fn readings(&self) -> Vec<Reading> {
        self.latest.lock().map(|m| m.values().copied().collect()).unwrap_or_default()
    }
}

impl Drop for Watch {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
    }
}

// ---------------------------------------------------------------- stick test

/// How long the stick test listens.
pub const TEST_SECONDS: f32 = 3.0;
/// A stick resting this far from the centre (in % of its full travel) is a little off.
const SLIGHTLY_OFF: f32 = 5.0;
/// ...and this far is drifting.
const DRIFTING: f32 = 12.0;
/// Further than this, someone was holding the stick.
const TOUCHED: f32 = 40.0;
/// A trigger reading more than this at rest is pressing itself.
const TRIGGER_REST: f32 = 5.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StickVerdict {
    Centred,
    SlightlyOff,
    Drifting,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickResult {
    pub name: String,
    /// How far from the centre it rests, in % of its full travel.
    pub offset_percent: f32,
    /// How much it wanders while resting, in %.
    pub wobble_percent: f32,
    pub verdict: StickVerdict,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TriggerResult {
    pub name: String,
    pub rest_percent: f32,
    pub ok: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickTest {
    pub controller: Model,
    pub samples: u32,
    /// Someone moved a stick or pressed a trigger during the test.
    pub touched: bool,
    pub sticks: Vec<StickResult>,
    pub triggers: Vec<TriggerResult>,
    pub title: String,
    pub detail: String,
}

fn axis(v: u8) -> f32 {
    (v as f32 - 127.5) / 127.5
}

/// Which way a stick leans ("to the right", "up and to the left").
fn direction(dx: f32, dy: f32) -> &'static str {
    let (h, v) = (dx.abs(), dy.abs());
    let horiz = if dx > 0.0 { "to the right" } else { "to the left" };
    let vert = if dy > 0.0 { "down" } else { "up" };
    if h > v * 2.0 {
        horiz
    } else if v > h * 2.0 {
        vert
    } else {
        match (dx > 0.0, dy > 0.0) {
            (true, true) => "down and to the right",
            (true, false) => "up and to the right",
            (false, true) => "down and to the left",
            (false, false) => "up and to the left",
        }
    }
}

fn stick(name: &str, points: &[(u8, u8)]) -> (StickResult, bool) {
    let n = points.len().max(1) as f32;
    let (mx, my) = points.iter().fold((0.0, 0.0), |(sx, sy), &(x, y)| (sx + axis(x), sy + axis(y)));
    let (mx, my) = (mx / n, my / n);
    let dist: Vec<f32> = points.iter().map(|&(x, y)| axis(x).hypot(axis(y)) * 100.0).collect();
    let max = dist.iter().cloned().fold(0.0, f32::max);
    let min = dist.iter().cloned().fold(f32::MAX, f32::min);
    let offset = (mx.hypot(my) * 100.0).min(100.0);
    let offset = (offset * 10.0).round() / 10.0;
    let wobble = (((max - min.min(max)) * 10.0).round() / 10.0).max(0.0);
    let verdict = if offset >= DRIFTING {
        StickVerdict::Drifting
    } else if offset >= SLIGHTLY_OFF {
        StickVerdict::SlightlyOff
    } else {
        StickVerdict::Centred
    };
    let lean = direction(mx, my);
    let detail = match verdict {
        StickVerdict::Centred => format!("Rests in the centre ({offset:.0}% off)."),
        StickVerdict::SlightlyOff => format!(
            "Rests {offset:.0}% {lean} of the centre. Games ignore small movements near the centre (the dead zone), so you usually won't notice."
        ),
        StickVerdict::Drifting => format!(
            "Rests {offset:.0}% {lean} of the centre, so games can move on their own. Raise the dead zone in the game's controller settings; if it gets worse, the stick needs repairing."
        ),
    };
    (StickResult { name: name.into(), offset_percent: offset, wobble_percent: wobble, verdict, detail }, max >= TOUCHED)
}

/// The test's result from what the controller sent while nobody touched it.
pub fn analyze_sticks(model: Model, readings: &[Reading]) -> StickTest {
    let samples = readings.len() as u32;
    if readings.is_empty() {
        return StickTest {
            controller: model,
            samples,
            touched: false,
            sticks: Vec::new(),
            triggers: Vec::new(),
            title: "The controller didn't send anything".into(),
            detail: "Press a button on it to wake it up, then test again.".into(),
        };
    }
    let left: Vec<(u8, u8)> = readings.iter().map(|r| (r.lx, r.ly)).collect();
    let right: Vec<(u8, u8)> = readings.iter().map(|r| (r.rx, r.ry)).collect();
    let (l, lt) = stick("Left stick", &left);
    let (r, rt) = stick("Right stick", &right);
    let n = readings.len() as f32;
    let trig = |name: &str, f: fn(&Reading) -> u8| {
        let avg = readings.iter().map(|r| f(r) as f32).sum::<f32>() / n / 255.0 * 100.0;
        let rest = (avg * 10.0).round() / 10.0;
        TriggerResult { name: name.into(), rest_percent: rest, ok: rest <= TRIGGER_REST }
    };
    let (l2, r2) = (trig("L2", |r| r.l2), trig("R2", |r| r.r2));
    let pressed = readings.iter().any(|r| r.l2 as f32 / 255.0 * 100.0 > TOUCHED || r.r2 as f32 / 255.0 * 100.0 > TOUCHED);
    let touched = lt || rt || pressed;
    let sticks = vec![l, r];
    let triggers = vec![l2, r2];

    let (title, detail) = if touched {
        (
            "A stick or trigger moved during the test".to_string(),
            "Put the controller down, let go of both sticks and the triggers, and test again.".to_string(),
        )
    } else {
        let bad: Vec<&StickResult> = sticks.iter().filter(|s| s.verdict == StickVerdict::Drifting).collect();
        let off: Vec<&StickResult> = sticks.iter().filter(|s| s.verdict == StickVerdict::SlightlyOff).collect();
        let stuck: Vec<&TriggerResult> = triggers.iter().filter(|t| !t.ok).collect();
        let title = match (bad.as_slice(), off.as_slice()) {
            ([one], _) => format!("The {} is drifting", one.name.to_lowercase()),
            ([_, _], _) => "Both sticks are drifting".into(),
            ([], [one]) => format!("The {} is slightly off centre", one.name.to_lowercase()),
            ([], [_, _]) => "Both sticks are slightly off centre".into(),
            _ if !stuck.is_empty() => format!("{} reads as pressed while you aren't touching it", stuck.iter().map(|t| t.name.as_str()).collect::<Vec<_>>().join(" and ")),
            _ => "No drift: both sticks rest in the centre".into(),
        };
        let mut detail = String::from(match (bad.is_empty(), off.is_empty()) {
            (false, _) => "Drift is wear inside the stick. Raising the dead zone in a game hides it; repairing or replacing the stick fixes it.",
            (true, false) => "A little off centre is normal wear, and games' dead zones usually hide it.",
            (true, true) => "Both sticks come back to the centre and stay there.",
        });
        for t in &stuck {
            detail.push_str(&format!(" {} rests at {:.0}% pressed, which some games count as pressing it.", t.name, t.rest_percent));
        }
        (title, detail)
    };
    StickTest { controller: model, samples, touched, sticks, triggers, title, detail }
}

/// Listens to the `index`th controller for a few seconds while nobody touches it.
pub fn stick_test(index: usize) -> Result<StickTest, String> {
    #[cfg(windows)]
    {
        windows::stick_test(index)
    }
    #[cfg(not(windows))]
    {
        let _ = index;
        Err("The controller test needs Windows.".into())
    }
}

// ---------------------------------------------------------------- remote play

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CheckState {
    Good,
    Warning,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub id: String,
    pub state: CheckState,
    pub title: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemotePlayApp {
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemotePlayStatus {
    pub app: Option<RemotePlayApp>,
    pub checks: Vec<Check>,
    pub title: String,
}

/// What readiness looks at: gathered by `remote_play()`, or made up for tests.
pub struct RemotePlayFacts<'a> {
    pub os: &'a str,
    pub cpu: &'a str,
    pub link: Option<&'a LinkInfo>,
    pub last_check: Option<&'a PingSummary>,
    pub controllers: &'a [Controller],
    pub app: Option<RemotePlayApp>,
}

/// The generation of an Intel Core i3/i5/i7/i9 from its model number
/// ("i5-7400" 7, "i7-12700K" 12, "i5-1135G7" 11). Core Ultra and the newer
/// "Core 5 120U" style count as 14 (newer than Sony's minimum either way).
pub fn intel_generation(brand: &str) -> Option<u32> {
    let b = brand.to_ascii_lowercase();
    if !b.contains("intel") {
        return None;
    }
    if b.contains("core(tm) ultra") || b.contains("core ultra") {
        return Some(14);
    }
    let digits = |s: &str| s.chars().take_while(|c| c.is_ascii_digit()).collect::<String>();
    if let Some(i) = ["i3-", "i5-", "i7-", "i9-"].iter().find_map(|p| b.find(p).map(|i| i + 3)) {
        let d = digits(&b[i..]);
        return match d.len() {
            5 => d[..2].parse().ok(),
            4 if d.starts_with('1') => d[..2].parse().ok(),
            4 => d[..1].parse().ok(),
            3 => Some(1),
            _ => None,
        };
    }
    // "Intel(R) Core(TM) 5 120U", "Intel Core 7 150U"
    let core = b.find("core(tm) ").map(|i| i + 9).or_else(|| b.find("core ").map(|i| i + 5))?;
    let rest = &b[core..];
    (rest.len() > 2 && matches!(&rest[..2], "3 " | "5 " | "7 " | "9 ") && rest[2..].starts_with(|c: char| c.is_ascii_digit())).then_some(14)
}

/// Is this PC ready for PS Remote Play? Sony's own requirements and advice:
/// Windows 10 (64-bit) or 11, a 7th generation Intel Core processor or
/// later, at least 5 Mbps up and down (15 Mbps for the best results), a cable
/// rather than Wi-Fi where possible, and the controller on a USB cable.
pub fn readiness(f: RemotePlayFacts) -> RemotePlayStatus {
    let mut checks = Vec::new();
    let mut add = |id: &str, state: CheckState, title: String, detail: String| checks.push(Check { id: id.into(), state, title, detail });

    match &f.app {
        Some(a) => add(
            "app",
            CheckState::Good,
            format!("PS Remote Play{} is installed", a.version.as_ref().map(|v| format!(" {v}")).unwrap_or_default()),
            "Open it, sign in with your PlayStation account and pick your PS5.".into(),
        ),
        None => add(
            "app",
            CheckState::Warning,
            "PS Remote Play isn't installed".into(),
            "Get it free from Sony's PS Remote Play page, then check again.".into(),
        ),
    }

    let windows_ok = f.os.contains("Windows 10") || f.os.contains("Windows 11");
    add(
        "windows",
        if windows_ok { CheckState::Good } else { CheckState::Warning },
        if windows_ok { format!("{} is supported", f.os) } else { format!("{} isn't on Sony's list", f.os) },
        "Sony supports Windows 10 (64-bit) and Windows 11.".into(),
    );

    match intel_generation(f.cpu) {
        Some(g) if g >= 7 => add("cpu", CheckState::Good, "The processor is new enough".into(), format!("{}: Sony asks for a 7th generation Intel Core or later.", f.cpu)),
        Some(_) => add(
            "cpu",
            CheckState::Warning,
            "The processor is older than Sony asks for".into(),
            format!("{}: Sony asks for a 7th generation Intel Core or later. It may still play, with more stutter.", f.cpu),
        ),
        None => add(
            "cpu",
            CheckState::Unknown,
            "Sony only lists Intel processors".into(),
            format!(
                "{}: Sony's list only names Intel Core processors (7th generation or later), so Kakusei can't say. Try it: if the picture stutters, lower the resolution in PS Remote Play's settings.",
                f.cpu
            ),
        ),
    }

    match f.link {
        Some(l) if l.kind == LinkKind::Ethernet => add(
            "connection",
            CheckState::Good,
            "Connected with a cable".into(),
            "A cable is what Sony recommends: it's faster and steadier than Wi-Fi. Connect the PS5 with a cable too if you can.".into(),
        ),
        Some(l) if l.kind == LinkKind::Wifi => {
            let band = l.wifi.as_ref().and_then(|w| w.band.clone());
            match band.as_deref() {
                Some("2.4 GHz") => add(
                    "connection",
                    CheckState::Warning,
                    "On 2.4 GHz Wi-Fi".into(),
                    "2.4 GHz is the slowest, busiest Wi-Fi band. Sony recommends a cable; otherwise move this PC to your router's 5 GHz network.".into(),
                ),
                Some(b) => add(
                    "connection",
                    CheckState::Good,
                    format!("On {b} Wi-Fi"),
                    "That works; Sony still recommends a cable for the steadiest picture, on the PS5 especially.".into(),
                ),
                None => add(
                    "connection",
                    CheckState::Unknown,
                    "On Wi-Fi".into(),
                    "Sony recommends a cable. Kakusei couldn't see which Wi-Fi band this is (Windows hides it while Location is off).".into(),
                ),
            }
        }
        Some(l) => add(
            "connection",
            CheckState::Unknown,
            format!("Connected through {}", l.adapter),
            "Sony recommends a cable to your router.".into(),
        ),
        None => add("connection", CheckState::Warning, "Not connected".into(), "Remote Play needs this PC on the internet or your home network.".into()),
    }

    match f.last_check {
        Some(p) if p.loss_percent >= 1.0 || p.jitter_ms >= 20.0 => add(
            "steady",
            CheckState::Warning,
            "Your connection isn't steady".into(),
            format!(
                "The last connection check lost {} of pings and jumped by {:.0} ms. Remote Play shows that as a blurry or frozen picture: see the Network page for why.",
                crate::network::pct(p.loss_percent),
                p.jitter_ms
            ),
        ),
        Some(p) => add(
            "steady",
            CheckState::Good,
            "Your connection is steady".into(),
            format!("The last connection check: {:.0} ms ping, {:.0} ms jitter, {} lost.", p.ping_ms, p.jitter_ms, crate::network::pct(p.loss_percent)),
        ),
        None => add("steady", CheckState::Unknown, "Run a connection check".into(), "Check my connection on the Network page shows whether it's steady enough.".into()),
    }

    add(
        "speed",
        CheckState::Unknown,
        "Speed: at least 5 Mbps, 15 for the best picture".into(),
        "Kakusei doesn't measure speed. Sony asks for at least 5 Mbps up and down, and 15 Mbps for the best results; away from home, your home connection's upload speed counts too. If the picture is blurry, lower the resolution in PS Remote Play's settings.".into(),
    );

    match f.controllers.iter().find(|c| c.model.is_dualsense()).or(f.controllers.first()) {
        Some(c) if c.connection == Connection::Usb => {
            add("controller", CheckState::Good, format!("{} connected with a cable", c.model.name()), "That's how Sony's guide connects it.".into())
        }
        Some(c) => add(
            "controller",
            CheckState::Good,
            format!("{} connected over Bluetooth", c.model.name()),
            "Sony's guide connects the controller with a USB cable; use one if PS Remote Play doesn't see it.".into(),
        ),
        None => add(
            "controller",
            CheckState::Warning,
            "No controller connected".into(),
            "Connect your DualSense with a USB cable before you start PS Remote Play.".into(),
        ),
    }

    let warnings = checks.iter().filter(|c| c.state == CheckState::Warning).count();
    let title = match warnings {
        0 => "This PC is ready for PS Remote Play".to_string(),
        1 => "One thing to sort out for PS Remote Play".to_string(),
        n => format!("{n} things to sort out for PS Remote Play"),
    };
    RemotePlayStatus { app: f.app, checks, title }
}

/// Readiness of this PC right now.
pub fn remote_play() -> RemotePlayStatus {
    use sysinfo::{CpuRefreshKind, RefreshKind, System};
    let sys = System::new_with_specifics(RefreshKind::nothing().with_cpu(CpuRefreshKind::nothing()));
    let cpu = sys.cpus().first().map(|c| c.brand().trim().to_string()).filter(|b| !b.is_empty()).unwrap_or_else(|| "Unknown processor".into());
    let os = System::long_os_version().unwrap_or_else(|| "Unknown OS".into());
    let link = crate::network::current_link();
    let last = crate::network::vpn::last_checks();
    let pads = controllers();
    readiness(RemotePlayFacts {
        os: &os,
        cpu: &cpu,
        link: link.as_ref(),
        last_check: last.without_vpn.as_ref().or(last.with_vpn.as_ref()),
        controllers: &pads,
        app: remote_play_app(),
    })
}

/// PS Remote Play, if it's installed.
pub fn remote_play_app() -> Option<RemotePlayApp> {
    #[cfg(windows)]
    {
        windows::remote_play_app().map(|(app, _)| app)
    }
    #[cfg(not(windows))]
    {
        None
    }
}

/// Opens PS Remote Play. The program is the one Windows lists as installed,
/// never a path from the UI.
pub fn open_remote_play() -> Result<(), String> {
    #[cfg(windows)]
    {
        windows::open_remote_play()
    }
    #[cfg(not(windows))]
    {
        Err("PS Remote Play is a Windows app.".into())
    }
}

// ---------------------------------------------------------------- samples

pub fn sample_controllers() -> Vec<Controller> {
    vec![Controller {
        model: Model::DualSense,
        connection: Connection::Bluetooth,
        battery: Some(Battery { percent: 65, charging: false, full: false }),
        readable: true,
        note: None,
    }]
}

/// The left stick drifts to the right; the right one is fine.
pub fn sample_test(index: usize) -> Result<StickTest, String> {
    let pads = sample_controllers();
    let pad = pads.get(index).ok_or("That controller isn't connected any more.")?;
    let readings: Vec<Reading> = (0..300)
        .map(|i| {
            let w = (i % 5) as u8;
            Reading { lx: 145 + w, ly: 120, rx: 127 + (i % 2) as u8, ry: 128, l2: 0, r2: 2, buttons: NO_BUTTONS, battery: pad.battery }
        })
        .collect();
    Ok(analyze_sticks(pad.model, &readings))
}

pub fn sample_remote_play() -> RemotePlayStatus {
    let snap = crate::sample::sample_snapshot();
    let net = crate::network::sample_report();
    let last = crate::network::vpn::summarize(&net);
    readiness(RemotePlayFacts {
        os: &snap.os.name,
        cpu: &snap.cpu.brand,
        link: net.link.as_ref(),
        last_check: last.as_ref(),
        controllers: &sample_controllers(),
        app: Some(RemotePlayApp { version: Some("8.5.0".into()) }),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn usb_dualsense(lx: u8, ly: u8, status: u8) -> Vec<u8> {
        let mut r = vec![0u8; 64];
        r[0] = 0x01;
        (r[1], r[2], r[3], r[4]) = (lx, ly, 128, 128);
        r[53] = status;
        r
    }

    #[test]
    fn models_and_connections() {
        assert_eq!(Model::from_product(0x0CE6), Some(Model::DualSense));
        assert_eq!(Model::from_product(0x0DF2), Some(Model::DualSenseEdge));
        assert_eq!(Model::from_product(0x09CC), Some(Model::DualShock4));
        assert_eq!(Model::from_product(0x0268), None); // PS3 controller
        assert_eq!(connection_from_path(r"\\?\hid#vid_054c&pid_0ce6&mi_03#7&1b2c&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}"), Connection::Usb);
        assert_eq!(
            connection_from_path(r"\\?\HID#{00001124-0000-1000-8000-00805f9b34fb}_VID&0002054c_PID&0ce6#9&2a&0&0000#{4d1e55b2-f16f-11cf-88cb-001111000030}"),
            Connection::Bluetooth
        );
    }

    #[test]
    fn dualsense_reports() {
        // USB: 75% (level 7), discharging.
        let r = parse_report(Model::DualSense, Connection::Usb, &usb_dualsense(130, 125, 0x07)).unwrap();
        assert_eq!((r.lx, r.ly, r.rx, r.ry), (130, 125, 128, 128));
        assert_eq!(r.battery, Some(Battery { percent: 75, charging: false, full: false }));
        // Charging at 35%, full, and a charging error.
        let bat = |s| parse_report(Model::DualSense, Connection::Usb, &usb_dualsense(128, 128, s)).unwrap().battery;
        assert_eq!(bat(0x13), Some(Battery { percent: 35, charging: true, full: false }));
        assert_eq!(bat(0x2A), Some(Battery { percent: 100, charging: false, full: true }));
        assert_eq!(bat(0xF0), None);
        // Bluetooth full report: everything one byte later.
        let mut bt = vec![0u8; 78];
        bt[0] = 0x31;
        (bt[2], bt[3], bt[4], bt[5], bt[6], bt[7]) = (100, 128, 128, 128, 0, 255);
        bt[54] = 0x05;
        let r = parse_report(Model::DualSense, Connection::Bluetooth, &bt).unwrap();
        assert_eq!((r.lx, r.l2, r.r2), (100, 0, 255));
        assert_eq!(r.battery.unwrap().percent, 55);
        // Bluetooth short report (padded to the full length by Windows): sticks, no battery.
        let mut short = vec![0u8; 78];
        short[0] = 0x01;
        (short[1], short[8]) = (90, 40);
        let r = parse_report(Model::DualSense, Connection::Bluetooth, &short).unwrap();
        assert_eq!((r.lx, r.l2, r.battery), (90, 40, None));
        // Too short, or an output report id: nothing.
        assert!(parse_report(Model::DualSense, Connection::Usb, &[0x01, 1, 2]).is_none());
        assert!(parse_report(Model::DualSense, Connection::Usb, &[0x02; 64]).is_none());
    }

    #[test]
    fn dualshock_reports() {
        let mut r = vec![0u8; 64];
        r[0] = 0x01;
        r[30] = 0x08; // 85%, no cable
        assert_eq!(parse_report(Model::DualShock4, Connection::Usb, &r).unwrap().battery, Some(Battery { percent: 85, charging: false, full: false }));
        r[30] = 0x1B; // cable, full
        assert_eq!(parse_report(Model::DualShock4, Connection::Usb, &r).unwrap().battery, Some(Battery { percent: 100, charging: false, full: true }));
        r[30] = 0x14; // cable, charging at 45%
        assert_eq!(parse_report(Model::DualShock4, Connection::Usb, &r).unwrap().battery, Some(Battery { percent: 45, charging: true, full: false }));
        let mut bt = vec![0u8; 78];
        bt[0] = 0x11;
        (bt[3], bt[10]) = (77, 200);
        bt[32] = 0x03;
        let p = parse_report(Model::DualShock4, Connection::Bluetooth, &bt).unwrap();
        assert_eq!((p.lx, p.l2, p.battery.unwrap().percent), (77, 200, 35));
    }

    fn rest(lx: u8, ly: u8, rx: u8, ry: u8) -> Vec<Reading> {
        (0..100).map(|_| Reading { lx, ly, rx, ry, l2: 0, r2: 0, buttons: NO_BUTTONS, battery: None }).collect()
    }

    #[test]
    fn centred_sticks_pass() {
        let t = analyze_sticks(Model::DualSense, &rest(128, 127, 128, 128));
        assert!(!t.touched);
        assert_eq!(t.title, "No drift: both sticks rest in the centre");
        assert!(t.sticks.iter().all(|s| s.verdict == StickVerdict::Centred && s.offset_percent < 1.0));
        assert!(t.triggers.iter().all(|t| t.ok));
    }

    #[test]
    fn drift_is_measured_and_named() {
        // Left stick resting 20 steps right of centre: 16%.
        let t = analyze_sticks(Model::DualSense, &rest(148, 128, 128, 135));
        assert_eq!(t.title, "The left stick is drifting");
        assert_eq!(t.sticks[0].verdict, StickVerdict::Drifting);
        assert!(t.sticks[0].detail.starts_with("Rests 16% to the right of the centre"), "{}", t.sticks[0].detail);
        // Right stick 7 steps down: 5.9%, slightly off.
        assert_eq!(t.sticks[1].verdict, StickVerdict::SlightlyOff);
        assert!(t.sticks[1].detail.contains("down"));
        // Both off, diagonally.
        let t = analyze_sticks(Model::DualSense, &rest(112, 112, 145, 145));
        assert_eq!(t.title, "Both sticks are drifting");
        assert!(t.sticks[0].detail.contains("up and to the left"));
    }

    #[test]
    fn touching_a_stick_or_a_trigger_means_test_again() {
        let mut r = rest(128, 128, 128, 128);
        r[50].lx = 255;
        let t = analyze_sticks(Model::DualSense, &r);
        assert!(t.touched);
        assert_eq!(t.title, "A stick or trigger moved during the test");
        let mut r = rest(128, 128, 128, 128);
        r[10].r2 = 250;
        assert!(analyze_sticks(Model::DualSense, &r).touched);
        // A trigger resting a little pressed isn't touching.
        let r: Vec<Reading> = rest(128, 128, 128, 128).into_iter().map(|x| Reading { l2: 30, ..x }).collect();
        let t = analyze_sticks(Model::DualSense, &r);
        assert!(!t.touched);
        assert_eq!(t.title, "L2 reads as pressed while you aren't touching it");
        assert!(t.detail.contains("L2 rests at 12% pressed"));
        assert_eq!(analyze_sticks(Model::DualSense, &[]).title, "The controller didn't send anything");
    }

    #[test]
    fn intel_generations() {
        for (brand, gen) in [
            ("Intel(R) Core(TM) i5-7400 CPU @ 3.00GHz", Some(7)),
            ("Intel(R) Core(TM) i7-6700K CPU @ 4.00GHz", Some(6)),
            ("12th Gen Intel(R) Core(TM) i7-12700K", Some(12)),
            ("Intel(R) Core(TM) i5-1135G7 @ 2.40GHz", Some(11)),
            ("Intel(R) Core(TM) i7-1065G7 CPU @ 1.30GHz", Some(10)),
            ("Intel(R) Core(TM) i5 CPU 750 @ 2.67GHz", None),
            ("Intel(R) Core(TM) i5-750", Some(1)),
            ("Intel(R) Core(TM) Ultra 7 155H", Some(14)),
            ("Intel(R) Core(TM) 5 120U", Some(14)),
            ("Intel(R) Celeron(R) N4020 CPU @ 1.10GHz", None),
            ("AMD Ryzen 5 5600X 6-Core Processor", None),
        ] {
            assert_eq!(intel_generation(brand), gen, "{brand}");
        }
    }

    fn facts<'a>(link: Option<&'a LinkInfo>, pads: &'a [Controller], last: Option<&'a PingSummary>) -> RemotePlayFacts<'a> {
        RemotePlayFacts {
            os: "Windows 11 Home 24H2",
            cpu: "Intel(R) Core(TM) i5-8400 CPU @ 2.80GHz",
            link,
            last_check: last,
            controllers: pads,
            app: Some(RemotePlayApp { version: Some("8.5.0".into()) }),
        }
    }

    #[test]
    fn ready_on_a_cable() {
        let link = LinkInfo { kind: LinkKind::Ethernet, adapter: "Ethernet".into(), speed_mbps: Some(1000), wifi: None, wifi_details_hidden: false };
        let pads = vec![Controller { model: Model::DualSense, connection: Connection::Usb, battery: None, readable: true, note: None }];
        let last = PingSummary { at_unix: 0, via: "Ethernet".into(), ping_ms: 14.0, jitter_ms: 2.0, loss_percent: 0.0, roblox_ms: None };
        let s = readiness(facts(Some(&link), &pads, Some(&last)));
        assert_eq!(s.title, "This PC is ready for PS Remote Play");
        let state = |id: &str| s.checks.iter().find(|c| c.id == id).unwrap().state;
        assert_eq!(state("app"), CheckState::Good);
        assert_eq!(state("cpu"), CheckState::Good);
        assert_eq!(state("connection"), CheckState::Good);
        assert_eq!(state("steady"), CheckState::Good);
        assert_eq!(state("speed"), CheckState::Unknown);
        assert_eq!(state("controller"), CheckState::Good);
    }

    #[test]
    fn what_to_sort_out() {
        let s = sample_remote_play();
        // The sample PC: AMD processor, 2.4 GHz Wi-Fi, a lossy connection, DualSense over Bluetooth.
        let check = |id: &str| s.checks.iter().find(|c| c.id == id).unwrap().clone();
        assert_eq!(check("cpu").state, CheckState::Unknown);
        assert_eq!(check("connection").title, "On 2.4 GHz Wi-Fi");
        assert_eq!(check("connection").state, CheckState::Warning);
        assert_eq!(check("controller").title, "DualSense connected over Bluetooth");
        assert_eq!(s.title, format!("{} things to sort out for PS Remote Play", s.checks.iter().filter(|c| c.state == CheckState::Warning).count()));
        let none = readiness(RemotePlayFacts { app: None, controllers: &[], ..facts(None, &[], None) });
        assert_eq!(none.checks[0].title, "PS Remote Play isn't installed");
        assert!(none.checks.iter().any(|c| c.title == "No controller connected"));
        assert!(none.checks.iter().any(|c| c.title == "Run a connection check"));
    }

    #[test]
    fn sample_test_finds_the_drift() {
        let t = sample_test(0).unwrap();
        assert_eq!(t.title, "The left stick is drifting");
        assert!(sample_test(3).is_err());
    }
}
