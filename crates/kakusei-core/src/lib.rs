//! Kakusei core: a read-only scanner that explains why a PC feels slow.
//!
//! `scan()` = `collect()` (gather facts) + `analyze()` (turn facts into
//! findings). The Tauri app and the CLI are thin wrappers around this crate.

pub mod admin;
pub mod analyze;
pub mod apps;
pub mod assistant;
pub mod books;
pub mod calendar;
pub mod changes;
pub mod chess;
pub mod clicker;
pub mod cleanup;
pub mod collect;
pub mod devices;
pub mod diagnostics;
pub mod diskmap;
pub mod dojo;
pub mod family;
pub mod fixes;
pub mod games;
pub mod holding;
pub mod journal;
pub mod life;
pub mod looks;
pub mod music;
pub mod spotify;
pub mod network;
pub mod owner;
pub mod optimize;
pub mod phone;
pub mod playstation;
pub mod reports;
pub mod retro;
pub mod roblox;
pub(crate) mod platform;
pub mod sample;
pub mod secret;
pub mod shortcuts;
pub mod snapshot;
pub mod terms;
pub mod yourdata;

use std::collections::BTreeMap;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

pub use analyze::{Category, Finding, Severity};
pub use shortcuts::Shortcut;
pub use snapshot::SystemSnapshot;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanReport {
    pub app_version: String,
    pub score: u8,
    pub verdict: String,
    pub counts: BTreeMap<Severity, usize>,
    pub findings: Vec<Finding>,
    pub snapshot: SystemSnapshot,
    pub scan_duration_ms: u64,
}

/// Scan this machine. Blocks for ~2 seconds while CPU load is sampled.
pub fn scan() -> ScanReport {
    let started = Instant::now();
    let snapshot = collect::collect();
    report_for(snapshot, started.elapsed())
}

/// Build a report from an existing snapshot (used for demo data and tests).
pub fn report_for(snapshot: SystemSnapshot, duration: Duration) -> ScanReport {
    let findings = analyze::analyze(&snapshot);
    let score = analyze::score(&findings);
    let mut counts = BTreeMap::new();
    for sev in [
        Severity::Critical,
        Severity::Warning,
        Severity::Info,
        Severity::Good,
    ] {
        // Hardware limits are listed on their own, not as problems or tips.
        counts.insert(sev, findings.iter().filter(|f| f.severity == sev && !f.hardware).count());
    }
    ScanReport {
        app_version: VERSION.to_string(),
        score,
        verdict: analyze::verdict(score).to_string(),
        counts,
        findings,
        snapshot,
        scan_duration_ms: duration.as_millis() as u64,
    }
}
