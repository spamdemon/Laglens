//! `kakusei-cli` — run the scanner from a terminal.
//!
//!   kakusei-cli            scan this PC, print a readable report
//!   kakusei-cli --json     scan this PC, print the full report as JSON
//!   kakusei-cli --demo     use built-in sample data instead of scanning
//!   kakusei-cli network    check ping, jitter and packet loss (about 5 s)
//!   kakusei-cli route [host]  where on the way to a server the lag starts
//!   kakusei-cli vpn        the VPNs on this PC, and ping with and without one
//!   kakusei-cli playstation  PlayStation controllers and PS Remote Play readiness
//!   kakusei-cli playstation test  stick drift test on the first controller (3 s)
//!   kakusei-cli games      Fortnite's and Roblox's settings next to the pro-style ones (read-only)
//!   kakusei-cli retro      your games folder, the emulators on this PC and GB Studio (read-only)
//!   kakusei-cli phone      check a connected iPhone (read-only)
//!   kakusei-cli phone pair show "Trust This Computer?" on the iPhone
//!   kakusei-cli devices    list the devices tracked with your device key
//!   kakusei-cli admin      recent crashes, security check and installed apps
//!   Add --json to any of them for the full report, --demo for sample data,
//!   and --media to `phone` to also count photos and videos.

use std::time::Duration;

use std::sync::atomic::AtomicBool;

use kakusei_core::analyze::Finding;
use kakusei_core::phone::{device, PhoneStatus};
use kakusei_core::{analyze::fmt_bytes, network, phone, report_for, sample, scan, ScanReport, Severity};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "-h" || a == "--help") {
        println!("Usage: kakusei-cli [network | route [host] | vpn | playstation [test] | games | retro | phone [pair] | devices | admin] [--json] [--demo] [--media]");
        return;
    }
    let json = args.iter().any(|a| a == "--json");
    let demo = args.iter().any(|a| a == "--demo");
    match args.first().map(String::as_str) {
        Some("network") => return network_cmd(json, demo),
        Some("route") => std::process::exit(route_cmd(&args, json, demo)),
        Some("vpn") => return vpn_cmd(json, demo),
        Some("playstation") => std::process::exit(playstation_cmd(&args, json, demo)),
        Some("games") => return games_cmd(&args, json, demo),
        Some("retro") => return retro_cmd(&args, json, demo),
        Some("devices") => return devices_cmd(json, demo),
        Some("admin") => std::process::exit(admin_cmd(json, demo)),
        Some("roblox") => std::process::exit(roblox_cmd(json, demo)),
        Some("phone") => {
            let code = phone_cmd(&args, json, demo);
            std::process::exit(code);
        }
        _ => {}
    }

    if !json {
        eprintln!(
            "Kakusei {} — scanning (read-only, nothing is changed)…",
            kakusei_core::VERSION
        );
    }
    let report = if demo {
        report_for(sample::sample_snapshot(), Duration::ZERO)
    } else {
        scan()
    };

    if json {
        println!(
            "{}",
            serde_json::to_string_pretty(&report).expect("report serialises")
        );
    } else {
        print_text(&report);
    }
}

fn print_findings(findings: &[Finding]) {
    for f in findings {
        let tag = match f.severity {
            _ if f.hardware => "[HARDWARE]",
            Severity::Critical => "[FIX NOW]",
            Severity::Warning => "[WARNING]",
            Severity::Info => "[TIP]    ",
            Severity::Good => "[OK]     ",
        };
        println!("{tag} {}", f.title);
        if f.severity != Severity::Good {
            if !f.detail.is_empty() {
                println!("          {}", f.detail);
            }
            if let Some(fix) = &f.fix {
                println!("          → {fix}");
            }
            println!();
        }
    }
}

fn now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

fn devices_cmd(json: bool, demo: bool) {
    use kakusei_core::devices;
    let d = if demo { devices::sample_dashboard(now()) } else { devices::dashboard() };
    if json {
        println!("{}", serde_json::to_string_pretty(&d).expect("dashboard serialises"));
        return;
    }
    if !d.enrolled {
        println!("Devices isn't set up on this PC. Open Kakusei → Devices to start.");
    }
    for v in &d.devices {
        let r = &v.report;
        println!(
            "{}{}  ·  {:?}  ·  last check-in {} min ago  ·  health {}",
            r.name,
            if v.this_device { " (this PC)" } else { "" },
            v.presence,
            v.seen_ago_secs / 60,
            r.health_score.map(|s| s.to_string()).unwrap_or_else(|| "?".into())
        );
        match (&r.location, r.sharing.location) {
            (Some(l), _) => println!(
                "    Location: {:.5}, {:.5} (within {:.0} m, {} min ago)  {}",
                l.lat,
                l.lon,
                l.accuracy_m,
                (now() - l.at_unix).max(0) / 60,
                l.map_url().unwrap_or_default()
            ),
            (None, devices::LocationSharing::Off) => println!("    Location: not shared"),
            (None, devices::LocationSharing::Blocked) => println!("    Location: shared, but Windows location is off"),
            (None, _) => println!("    Location: shared, not known yet"),
        }
        for a in &v.alerts {
            println!("    {:?}: {}", a.level, a.text);
        }
    }
    if d.unreadable > 0 {
        println!("{} check-in file(s) in the folder aren't from your key.", d.unreadable);
    }
}

fn roblox_cmd(json: bool, demo: bool) -> i32 {
    use kakusei_core::roblox;
    if demo {
        let v = roblox::sample_all(now());
        if json {
            println!("{}", serde_json::to_string_pretty(&v).expect("roblox serialises"));
        } else {
            println!("Sample game: {}", v["status"]["link"]["name"].as_str().unwrap_or_default());
        }
        return 0;
    }
    let st = roblox::status();
    if json {
        println!("{}", serde_json::to_string_pretty(&st).expect("roblox serialises"));
        return 0;
    }
    match &st.link {
        Some(l) => println!("Linked game: {} (place {}, universe {})", l.name, l.place_id, l.universe_id),
        None => println!("No Roblox game linked. Link one on the Roblox page of the app."),
    }
    println!("API key: {}", st.key_hint.as_deref().unwrap_or("none"));
    match st.rojo.as_ref().and_then(|r| r.installed.as_ref()) {
        Some(i) => println!("Library: version {} ({} files){}", i.version, i.files, if i.up_to_date { "" } else { ", update available" }),
        None => println!("Library: not installed"),
    }
    if let Some(r) = kakusei_core::roblox::pc::collect().filter(|r| r.installed) {
        println!("Roblox on this PC: {}", r.player_exe.unwrap_or_default());
    }
    0
}

fn admin_cmd(json: bool, demo: bool) -> i32 {
    use kakusei_core::admin;
    let problems = if demo { Ok(admin::sample_problems(now())) } else { admin::recent_problems(7) };
    let security = if demo { Ok(admin::sample_security()) } else { admin::security() };
    let apps = if demo { Ok(admin::sample_apps()) } else { admin::installed_apps() };
    if json {
        let mut overview = admin::overview();
        if demo {
            overview = admin::Overview {
                computer_name: "GAMING-PC".into(),
                user: "alex".into(),
                windows: Some("Windows 11 Home 24H2".into()),
                build: Some("26100.2605".into()),
                installed_unix: Some(1_700_000_000),
                maker: Some("Micro-Star International Co., Ltd.".into()),
                model: Some("MS-7D25".into()),
                bios: Some("1.F0 (06/12/2025)".into()),
                uptime_secs: 3 * 86_400 + 4 * 3600,
                is_admin: Some(true),
            };
        }
        let v = serde_json::json!({
            "overview": overview,
            "problems": problems.as_ref().ok(),
            "security": security.as_ref().ok(),
            "apps": apps.as_ref().ok(),
        });
        println!("{}", serde_json::to_string_pretty(&v).expect("admin serialises"));
        return 0;
    }
    match problems {
        Ok(p) => {
            println!("Last {} days: {} blue screens, {} unexpected shutdowns, {} app crashes", p.days, p.blue_screens, p.unexpected_shutdowns, p.app_crashes);
            for g in p.groups.iter().take(15) {
                println!("  {:>4}×  {}", g.count, g.title);
            }
        }
        Err(e) => println!("Problems: {e}"),
    }
    match security {
        Ok(s) => {
            println!("Security:");
            for n in &s.notes {
                println!("  {:?}: {}", n.severity, n.text);
            }
        }
        Err(e) => println!("Security: {e}"),
    }
    match apps {
        Ok(a) => println!("{} apps installed", a.len()),
        Err(e) => println!("Apps: {e}"),
    }
    0
}

fn network_cmd(json: bool, demo: bool) {
    if !json {
        eprintln!("Kakusei {}: pinging your router and the internet for about 5 seconds…", kakusei_core::VERSION);
    }
    let r = if demo { network::sample_report() } else { network::check() };
    if json {
        println!("{}", serde_json::to_string_pretty(&r).expect("report serialises"));
        return;
    }
    println!();
    println!("  Score {}/100 — {}", r.score, r.verdict);
    for p in r.router.iter().chain(&r.internet) {
        println!(
            "  {:<12} {:>6.1} ms avg  {:>5.1} ms jitter  {:>3.0}% lost  ({}/{})",
            p.label, p.avg_ms, p.jitter_ms, p.loss_percent, p.received, p.sent
        );
    }
    println!();
    print_findings(&r.findings);
}

fn route_cmd(args: &[String], json: bool, demo: bool) -> i32 {
    let host = args.get(1).filter(|a| !a.starts_with("--")).map(String::as_str);
    let r = if demo {
        if args.iter().any(|a| a == "--vpn") {
            network::trace::sample_via_vpn(host.unwrap_or("Cloudflare"))
        } else {
            host.map(network::trace::sample_far).unwrap_or_else(network::trace::sample_report)
        }
    } else {
        if !json {
            eprintln!("Kakusei {}: following the route to {}…", kakusei_core::VERSION, host.unwrap_or("Cloudflare"));
        }
        match network::trace::check(host) {
            Ok(r) => r,
            Err(e) => {
                eprintln!("{e}");
                return 1;
            }
        }
    };
    if json {
        println!("{}", serde_json::to_string_pretty(&r).expect("report serialises"));
        return 0;
    }
    println!();
    for h in &r.hops {
        println!(
            "  {:>2}  {:<16} {:>8}  {:?}",
            h.n,
            h.address.as_deref().unwrap_or("*"),
            h.ms.map(|m| format!("{m:.0} ms")).unwrap_or_else(|| "-".into()),
            h.zone
        );
    }
    println!();
    println!("  {}", r.title);
    println!("  {}", r.detail);
    if !r.vpn_detail.is_empty() {
        println!("  {}", r.vpn_detail);
    }
    0
}

fn vpn_cmd(json: bool, demo: bool) {
    let s = if demo { network::vpn::sample_status() } else { network::vpn::status() };
    if json {
        println!("{}", serde_json::to_string_pretty(&s).expect("status serialises"));
        return;
    }
    println!();
    if s.connections.is_empty() && s.apps.is_empty() {
        println!("  No VPN found on this PC.");
    }
    for c in &s.connections {
        println!("  {:<24} Windows VPN  {}", c.name, if c.connected { "connected" } else { "off" });
    }
    for a in &s.apps {
        println!("  {:<24} app          {}", a.name, if a.connected { "connected" } else { "off" });
    }
    match &s.comparison {
        Some(c) => println!("\n  {}\n  {}", c.title, c.detail),
        None => println!("\n  Run `kakusei-cli network` with the VPN on and off to compare."),
    }
}

fn playstation_cmd(args: &[String], json: bool, demo: bool) -> i32 {
    use kakusei_core::playstation as ps;
    if args.get(1).map(String::as_str) == Some("test") {
        let t = if demo { ps::sample_test(0) } else { ps::stick_test(0) };
        return match t {
            Ok(t) if json => {
                println!("{}", serde_json::to_string_pretty(&t).expect("test serialises"));
                0
            }
            Ok(t) => {
                println!("\n  {}\n  {}", t.title, t.detail);
                for s in &t.sticks {
                    println!("  {:<12} {:>5.1}% off centre  {}", s.name, s.offset_percent, s.detail);
                }
                0
            }
            Err(e) => {
                eprintln!("{e}");
                1
            }
        };
    }
    let (pads, remote) = if demo { (ps::sample_controllers(), ps::sample_remote_play()) } else { (ps::controllers(), ps::remote_play()) };
    if json {
        let v = serde_json::json!({ "controllers": pads, "remotePlay": remote });
        println!("{}", serde_json::to_string_pretty(&v).expect("status serialises"));
        return 0;
    }
    println!();
    if pads.is_empty() {
        println!("  No PlayStation controller connected.");
    }
    for p in &pads {
        let battery = p.battery.map(|b| format!("{}%{}", b.percent, if b.charging { ", charging" } else { "" })).unwrap_or_else(|| "battery unknown".into());
        println!("  {:<16} {:?}  {battery}", p.model.name(), p.connection);
    }
    println!("\n  {}", remote.title);
    for c in &remote.checks {
        println!("  [{:?}] {}", c.state, c.title);
    }
    0
}

fn games_cmd(args: &[String], json: bool, demo: bool) {
    use kakusei_core::games;
    // `--hz N` with --demo: the sample with its screen set to N Hz.
    let hz = args.iter().position(|a| a == "--hz").and_then(|i| args.get(i + 1)).and_then(|v| v.parse().ok());
    let list = if demo { games::sample_statuses_at(hz) } else { games::statuses() };
    if json {
        println!("{}", serde_json::to_string_pretty(&list).expect("settings serialise"));
        return;
    }
    for g in &list {
        println!("\n  {}\n  {}", g.title, g.detail);
        for i in &g.items {
            let now = i.current.as_deref().unwrap_or("not saved yet");
            let mark = if i.can_apply { "→" } else { " " };
            println!("  {mark} {:<20} {now:<14} pro: {:<10} ({})", i.label, i.pro, i.source.label);
        }
        for m in &g.manual {
            println!("    in the game: {} → {} ({})", m.label, m.value, m.source.label);
        }
    }
}

fn retro_cmd(args: &[String], json: bool, demo: bool) {
    use kakusei_core::retro;
    // `--pokemon` with --demo: the save editor's sample (an Emerald party).
    if demo && args.iter().any(|a| a == "--pokemon") {
        println!("{}", serde_json::to_string_pretty(&retro::pokemon::sample()).expect("sample serialises"));
        return;
    }
    // `--creatures` with --demo: the creature maker's sample and pickers.
    if demo && args.iter().any(|a| a == "--creatures") {
        use retro::pokemon::creatures;
        let picture = creatures::picture(&creatures::sample_png()).expect("the sample picture is fine");
        let out = serde_json::json!({
            "catalog": creatures::catalog(),
            "creatures": [creatures::sample()],
            "picture": picture,
            "maxCreatures": creatures::MAX_CREATURES,
            "maxMoves": creatures::MAX_MOVES,
        });
        // Compact: the species' starting stats and moves make it long.
        println!("{}", serde_json::to_string(&out).expect("sample serialises"));
        return;
    }
    // `--empty` with --demo: the sample before a games folder is chosen.
    let s = match (demo, args.iter().any(|a| a == "--empty")) {
        (true, true) => retro::sample_status_empty(),
        (true, false) => retro::sample_status(),
        _ => retro::status(),
    };
    if json {
        println!("{}", serde_json::to_string_pretty(&s).expect("status serialises"));
        return;
    }
    println!("\n  {}\n  {}", s.title, s.detail);
    for sys in &s.systems {
        let with = sys.plays_with.clone().unwrap_or_else(|| "no emulator yet".into());
        let n = sys.games.len();
        println!("\n  {} ({n} game{}, plays with {with})", sys.name, if n == 1 { "" } else { "s" });
        for g in &sys.games {
            println!("    {}", g.title);
        }
        for n in &sys.notes {
            println!("    note: {n}");
        }
    }
    println!();
    for e in &s.emulators {
        let state = if e.found { format!("found{}", e.version.as_ref().map(|v| format!(" ({v})")).unwrap_or_default()) } else { "not found".into() };
        println!("  {:<12} {state:<16} {}", e.name, e.systems.join(", "));
    }
    println!("  {:<12} {}", "GB Studio", if s.gb_studio.installed { "installed" } else { "not installed" });
}

fn phone_cmd(args: &[String], json: bool, demo: bool) -> i32 {
    if demo {
        let r = phone::sample_report();
        if json {
            println!("{}", serde_json::to_string_pretty(&r).expect("report serialises"));
        } else {
            println!("  {} ({}) — {}/100, {}", r.phone.device.name, r.phone.device.model, r.score, r.verdict);
            print_findings(&r.findings);
        }
        return 0;
    }
    let phones = match device::status() {
        PhoneStatus::DriverMissing { help } => {
            eprintln!("{help}");
            return 2;
        }
        PhoneStatus::Ready { phones } => phones,
    };
    let Some(p) = phones.first() else {
        eprintln!("No iPhone found. Plug it in with a cable and unlock it.");
        return 2;
    };
    if args.get(1).map(String::as_str) == Some("pair") {
        eprintln!("Tap Trust on {} and enter your passcode…", p.name);
        return match device::pair(&p.udid) {
            Ok(()) => {
                eprintln!("Paired. Run `kakusei-cli phone` to check it.");
                0
            }
            Err(e) => {
                eprintln!("{e}");
                1
            }
        };
    }
    if !p.paired {
        eprintln!("{} doesn't trust this PC yet. Run `kakusei-cli phone pair` first.", p.name);
        return 2;
    }
    let media = args.iter().any(|a| a == "--media");
    eprintln!("Checking {} (read-only)…", p.name);
    let cancel = AtomicBool::new(false);
    match device::scan(&p.udid, media, &cancel, &mut |pr| {
        if !json {
            eprintln!("  {}{}", pr.step, if pr.files > 0 { format!(" ({} files)", pr.files) } else { String::new() });
        }
    }) {
        Ok(r) if json => {
            println!("{}", serde_json::to_string_pretty(&r).expect("report serialises"));
            0
        }
        Ok(r) => {
            println!();
            println!("  {} ({}, iOS {}) — {}/100, {}", r.phone.device.name, r.phone.device.model, r.phone.device.ios_version.as_deref().unwrap_or("?"), r.score, r.verdict);
            println!();
            print_findings(&r.findings);
            for u in &r.phone.unavailable {
                println!("  (couldn't read: {u})");
            }
            0
        }
        Err(e) => {
            eprintln!("{e}");
            1
        }
    }
}

fn print_text(r: &ScanReport) {
    let s = &r.snapshot;
    println!();
    println!("  Score {}/100 — {}", r.score, r.verdict);
    println!(
        "  {} · {} · {} RAM",
        s.os.name,
        s.cpu.brand,
        fmt_bytes(s.memory.total_bytes)
    );
    for g in &s.gpus {
        println!("  GPU: {}", g.name);
    }
    println!();

    for f in &r.findings {
        let tag = match f.severity {
            _ if f.hardware => "[HARDWARE]",
            Severity::Critical => "[FIX NOW]",
            Severity::Warning => "[WARNING]",
            Severity::Info => "[TIP]    ",
            Severity::Good => "[OK]     ",
        };
        println!("{tag} {}", f.title);
        if f.severity != Severity::Good {
            if !f.detail.is_empty() {
                println!("          {}", f.detail);
            }
            if let Some(fix) = &f.fix {
                println!("          → {fix}");
            }
            println!();
        }
    }

    if !s.collection_errors.is_empty() {
        println!();
        println!("Some checks could not run:");
        for e in &s.collection_errors {
            println!("  - {e}");
        }
    }
    println!();
    println!("Scan took {} ms.", r.scan_duration_ms);
}
