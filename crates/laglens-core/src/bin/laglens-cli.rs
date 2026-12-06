//! `laglens-cli` — run the scanner from a terminal.
//!
//!   laglens-cli            scan this PC, print a readable report
//!   laglens-cli --json     scan this PC, print the full report as JSON
//!   laglens-cli --demo     use built-in sample data instead of scanning

use std::time::Duration;

use laglens_core::{analyze::fmt_bytes, report_for, sample, scan, ScanReport, Severity};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "-h" || a == "--help") {
        println!("Usage: laglens-cli [--json] [--demo]");
        return;
    }
    let json = args.iter().any(|a| a == "--json");
    let demo = args.iter().any(|a| a == "--demo");

    if !json {
        eprintln!(
            "LagLens {} — scanning (read-only, nothing is changed)…",
            laglens_core::VERSION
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
