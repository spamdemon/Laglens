//! `kakusei-cli` — run the scanner from a terminal.
//!
//!   kakusei-cli            scan this PC, print a readable report
//!   kakusei-cli --json     scan this PC, print the full report as JSON
//!   kakusei-cli --demo     use built-in sample data instead of scanning
//!   kakusei-cli network    check ping, jitter and packet loss (about 5 s)
//!   kakusei-cli phone      check a connected iPhone (read-only)
//!   kakusei-cli phone pair show "Trust This Computer?" on the iPhone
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
        println!("Usage: kakusei-cli [network | phone [pair]] [--json] [--demo] [--media]");
        return;
    }
    let json = args.iter().any(|a| a == "--json");
    let demo = args.iter().any(|a| a == "--demo");
    match args.first().map(String::as_str) {
        Some("network") => return network_cmd(json, demo),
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
