//! "Optimize everything": one plan of every change Kakusei can make on this
//! PC (closing background apps, settings, startup apps, cleanup), with the
//! safe ones ticked, applied in one go. Each change is logged and can be
//! undone on its own, the same as when it's made from its own button.
//!
//! What Kakusei can't do for you (update a driver, restart) is listed with
//! the steps, so it's clear what's left between the score and 100.

use serde::{Deserialize, Serialize};

use crate::analyze::{Finding, Severity};
use crate::apps::{self, RunningApp};
use crate::changes::ChangeRecord;
use crate::cleanup::{self, CleanupMethod, CleanupRequest, CleanupResult, CleanupScan};
use crate::fixes::{self, Action, FixRequest};
use crate::shortcuts::ShortcutRef;
use crate::snapshot::StartupAdvice;
use crate::ScanReport;

/// One change in the plan. The UI sends back only these; each is checked
/// again when it runs (catalog app ids, startup ids, cleanup category ids).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Step {
    #[serde(rename_all = "camelCase")]
    CloseApp { id: String },
    #[serde(rename_all = "camelCase")]
    Fix { request: FixRequest },
    #[serde(rename_all = "camelCase")]
    StartupApp { id: String },
    #[serde(rename_all = "camelCase")]
    Cleanup { category: String },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Group {
    /// Close background apps (frees RAM now).
    Apps,
    /// Windows settings.
    Settings,
    /// Stop apps starting with Windows (frees RAM after the next restart).
    Startup,
    /// Free up space.
    Cleanup,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanItem {
    pub step: Step,
    pub group: Group,
    pub title: String,
    pub detail: String,
    /// Ticked to start with.
    pub selected: bool,
    /// RAM (apps) or disk space (cleanup) it frees.
    pub bytes: Option<u64>,
    /// Undo in Changes can reverse it (cleanups: when their files are kept).
    pub undoable: bool,
}

/// A problem only the user can fix (update a driver, restart).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualItem {
    pub title: String,
    pub fix: Option<String>,
    pub shortcut: Option<ShortcutRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub score: u8,
    pub items: Vec<PlanItem>,
    pub manual: Vec<ManualItem>,
    /// Titles of hardware limits: shown, never counted.
    pub hardware: Vec<String>,
    /// Keep cleaned files for undo (false when the drive needs the space now).
    pub keep_for_undo: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizeRequest {
    pub steps: Vec<Step>,
    pub keep_for_undo: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizeResult {
    /// Every logged change, in the order made (the cleanup's is in `cleanup`).
    pub records: Vec<ChangeRecord>,
    pub cleanup: Option<CleanupResult>,
    /// Steps that didn't work, in plain words. The rest still ran.
    pub errors: Vec<String>,
}

/// Info-level fixes worth ticking for everyone. The rest are offered unticked.
fn tick_tip(req: &FixRequest, has_battery: bool) -> bool {
    match req {
        FixRequest::TurnOffAnimations
        | FixRequest::TurnOffTransparency
        | FixRequest::TurnOffKeyShortcuts
        | FixRequest::TurnOnEndTask => true,
        FixRequest::SetBestPerformanceMode => !has_battery,
        _ => false,
    }
}

/// Builds the plan from a scan, a cleanup scan and the running apps. Pure.
pub fn plan(report: &ScanReport, clean: &CleanupScan, running: &[RunningApp]) -> Plan {
    let s = &report.snapshot;
    let has_battery = s.power.as_ref().is_some_and(|p| p.has_battery);
    let mut items = Vec::new();

    for a in running {
        items.push(PlanItem {
            step: Step::CloseApp { id: a.id.clone() },
            group: Group::Apps,
            title: format!("Close {}", a.name),
            detail: a.why.clone(),
            selected: a.recommended,
            bytes: Some(a.memory_bytes),
            undoable: a.can_reopen,
        });
    }

    for f in &report.findings {
        let Some(Action::Fix { request, label, explain }) = &f.action else { continue };
        if items.iter().any(|i: &PlanItem| matches!(&i.step, Step::Fix { request: r } if r == request)) {
            continue;
        }
        let selected = matches!(f.severity, Severity::Critical | Severity::Warning) || tick_tip(request, has_battery);
        items.push(PlanItem {
            step: Step::Fix { request: request.clone() },
            group: Group::Settings,
            title: label.clone(),
            detail: explain.clone(),
            selected,
            bytes: None,
            undoable: true,
        });
    }

    for i in s.startup_items.iter().flatten() {
        if !i.enabled || !i.can_toggle || i.advice == StartupAdvice::Keep {
            continue;
        }
        items.push(PlanItem {
            step: Step::StartupApp { id: i.id.clone() },
            group: Group::Startup,
            title: format!("Stop {} starting with Windows", i.name),
            detail: i.advice_reason.clone(),
            selected: i.advice == StartupAdvice::Disable,
            bytes: None,
            undoable: true,
        });
    }

    for c in &clean.categories {
        if c.bytes == 0 || !matches!(c.method, CleanupMethod::Delete | CleanupMethod::EmptyRecycleBin) {
            continue;
        }
        let mut detail = c.description.clone();
        let mut selected = c.default_selected;
        if c.blocked.is_some() {
            // Cleanable once Kakusei has closed the app that's using it.
            let closers: Vec<&PlanItem> = c
                .requires_closed
                .iter()
                .filter_map(|exe| apps::app_id(exe))
                .filter_map(|id| items.iter().find(|i| matches!(&i.step, Step::CloseApp { id: x } if x == id)))
                .collect();
            if closers.is_empty() {
                continue;
            }
            selected = c.method == CleanupMethod::Delete && closers.iter().all(|i| i.selected);
            detail.push_str(&format!(" Cleaned after it's closed ({}).", closers[0].title.trim_start_matches("Close ")));
        }
        if c.method == CleanupMethod::EmptyRecycleBin {
            selected = false;
            detail.push_str(" This one is permanent: it can't be undone.");
        }
        items.push(PlanItem {
            step: Step::Cleanup { category: c.id.clone() },
            group: Group::Cleanup,
            title: c.title.clone(),
            detail,
            selected,
            bytes: Some(c.bytes),
            // Whether it *can* be undone when its files are kept; the
            // plan's `keep_for_undo` says whether keeping is suggested.
            undoable: c.undoable,
        });
    }

    // A nearly full drive stays on the list even though cleanup is in the
    // plan: caches alone rarely free enough, so it needs "What's using space".
    let fixable_here = |f: &Finding| matches!(f.action, Some(Action::Fix { .. } | Action::CloseApps { .. } | Action::ChooseStartupApps { .. }));
    let manual = report
        .findings
        .iter()
        .filter(|f| !f.hardware && matches!(f.severity, Severity::Critical | Severity::Warning) && !fixable_here(f))
        .map(|f| ManualItem { title: f.title.clone(), fix: f.fix.clone(), shortcut: f.shortcut.clone() })
        .collect();
    let hardware = report
        .findings
        .iter()
        .filter(|f| f.hardware && f.severity != Severity::Good)
        .map(|f| f.title.clone())
        .collect();

    Plan { score: report.score, items, manual, hardware, keep_for_undo: clean.hold_recommended }
}

/// Builds the plan for this PC right now (a scan takes about 2 seconds).
pub fn plan_now() -> Plan {
    plan(&crate::scan(), &cleanup::scan(), &apps::running())
}

/// Applies the chosen steps: apps first (which frees their caches for the
/// cleanup), then settings, startup apps and the cleanup, and the refresh
/// rate last, since the UI asks to keep it. A step that fails doesn't stop
/// the others.
pub fn run(req: &OptimizeRequest) -> Result<OptimizeResult, String> {
    if !cfg!(windows) {
        return Err("Optimizing only works on Windows.".into());
    }
    let mut out = OptimizeResult::default();
    let note = |r: Result<Vec<ChangeRecord>, String>, out: &mut OptimizeResult| match r {
        Ok(recs) => out.records.extend(recs),
        Err(e) => out.errors.push(e),
    };

    let close: Vec<String> = ids(req, |s| match s {
        Step::CloseApp { id } => Some(id.clone()),
        _ => None,
    });
    if !close.is_empty() {
        note(fixes::apply(&FixRequest::CloseApps { ids: close }), &mut out);
    }

    let settings: Vec<&FixRequest> = req
        .steps
        .iter()
        .filter_map(|s| match s {
            Step::Fix { request } => Some(request),
            _ => None,
        })
        .collect();
    let (display, other): (Vec<&FixRequest>, Vec<&FixRequest>) =
        settings.into_iter().partition(|r| matches!(r, FixRequest::SetRefreshRate { .. }));
    for r in other {
        note(fixes::apply(r), &mut out);
    }

    let startup = ids(req, |s| match s {
        Step::StartupApp { id } => Some(id.clone()),
        _ => None,
    });
    if !startup.is_empty() {
        note(fixes::apply(&FixRequest::DisableStartupApps { ids: startup }), &mut out);
    }

    let categories = ids(req, |s| match s {
        Step::Cleanup { category } => Some(category.clone()),
        _ => None,
    });
    if !categories.is_empty() {
        match cleanup::run(&CleanupRequest { categories, download_ids: Vec::new(), keep_for_undo: req.keep_for_undo }) {
            Ok(r) => {
                out.errors.extend(r.categories.iter().filter_map(|c| c.error.as_ref().map(|e| format!("{}: {e}", c.title))));
                out.cleanup = Some(r);
            }
            Err(e) => out.errors.push(e),
        }
    }

    for r in display {
        note(fixes::apply(r), &mut out);
    }
    Ok(out)
}

fn ids(req: &OptimizeRequest, pick: impl Fn(&Step) -> Option<String>) -> Vec<String> {
    let mut v: Vec<String> = req.steps.iter().filter_map(pick).collect();
    v.dedup();
    v
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cleanup::CleanupCategory;
    use crate::holding::HeldSummary;
    use crate::sample::sample_snapshot;

    fn category(id: &str, method: CleanupMethod, bytes: u64, blocked: Option<&str>, requires: &[&str]) -> CleanupCategory {
        CleanupCategory {
            id: id.into(),
            title: id.into(),
            description: "desc.".into(),
            bytes,
            files: 1,
            method,
            default_selected: method == CleanupMethod::Delete,
            blocked: blocked.map(Into::into),
            locations: vec![],
            items: vec![],
            shortcut: None,
            undoable: method != CleanupMethod::EmptyRecycleBin,
            requires_closed: requires.iter().map(|s| s.to_string()).collect(),
        }
    }

    fn running(id: &str, recommended: bool) -> RunningApp {
        RunningApp {
            id: id.into(),
            name: id.into(),
            memory_bytes: 100,
            processes: 1,
            recommended,
            why: "why".into(),
            can_reopen: true,
        }
    }

    fn sample_plan() -> Plan {
        let report = crate::report_for(sample_snapshot(), std::time::Duration::ZERO);
        let clean = CleanupScan {
            categories: vec![
                category("temp", CleanupMethod::Delete, 500, None, &[]),
                category("discord-cache", CleanupMethod::Delete, 300, Some("Close Discord first."), &["discord.exe"]),
                category("browser-edge", CleanupMethod::Delete, 200, Some("Close Microsoft Edge first."), &["msedge.exe"]),
                category("vpn-cache", CleanupMethod::Delete, 200, Some("Close X first."), &["unknown.exe"]),
                category("recycle-bin", CleanupMethod::EmptyRecycleBin, 900, None, &[]),
                category("old-downloads", CleanupMethod::RecycleBin, 900, None, &[]),
                category("empty", CleanupMethod::Delete, 0, None, &[]),
            ],
            total_bytes: 0,
            held: HeldSummary::default(),
            hold_recommended: true,
        };
        plan(&report, &clean, &[running("discord", true), running("edge", false)])
    }

    fn item<'a>(p: &'a Plan, step: &Step) -> Option<&'a PlanItem> {
        p.items.iter().find(|i| &i.step == step)
    }

    #[test]
    fn ticks_the_safe_steps_and_offers_the_rest() {
        let p = sample_plan();
        let fix = |r: FixRequest| item(&p, &Step::Fix { request: r });
        assert!(fix(FixRequest::DisableBackgroundRecording).unwrap().selected, "warnings are ticked");
        assert!(fix(FixRequest::SetRefreshRate { device: r"\\.\DISPLAY1".into(), hz: 165 }).unwrap().selected);
        assert!(fix(FixRequest::SetBestPerformanceMode).unwrap().selected, "a desktop: best performance is fine");
        assert!(!fix(FixRequest::DisableMouseAcceleration).unwrap().selected, "a matter of taste: offered, not ticked");
        assert!(!fix(FixRequest::TurnOnStorageSense).unwrap().selected);

        assert!(item(&p, &Step::CloseApp { id: "discord".into() }).unwrap().selected);
        assert!(!item(&p, &Step::CloseApp { id: "edge".into() }).unwrap().selected, "browsers aren't ticked");

        let startup = |id: &str| item(&p, &Step::StartupApp { id: id.into() });
        assert!(startup("hkcu-run:Discord").unwrap().selected);
        assert!(!startup("hkcu-run:iCUE").unwrap().selected, "your call: offered, not ticked");
        assert!(startup("hkcu-run:RtkAudUService").is_none(), "keep-on apps aren't offered");
        assert!(startup("hkcu-run:Ubisoft Connect").is_none(), "already off");
    }

    #[test]
    fn cleanup_steps_follow_the_apps_that_block_them() {
        let p = sample_plan();
        let clean = |id: &str| item(&p, &Step::Cleanup { category: id.into() });
        assert!(clean("temp").unwrap().selected);
        let d = clean("discord-cache").unwrap();
        assert!(d.selected && d.detail.contains("after it's closed"), "Discord is closed first, then cleaned");
        assert!(!clean("browser-edge").unwrap().selected, "Edge isn't ticked to close, so neither is its cache");
        assert!(clean("vpn-cache").is_none(), "blocked by something Kakusei can't close");
        let bin = clean("recycle-bin").unwrap();
        assert!(!bin.selected && !bin.undoable, "permanent: offered, never ticked");
        assert!(clean("old-downloads").is_none(), "personal files are chosen on the Clean up page");
        assert!(clean("empty").is_none());
    }

    #[test]
    fn says_what_only_you_can_do_and_what_is_hardware() {
        let p = sample_plan();
        assert!(p.manual.iter().any(|m| m.title.contains("driver")), "{:?}", p.manual);
        assert!(!p.manual.iter().any(|m| m.title.contains("RAM")), "RAM is covered by closing apps");
        assert!(p.manual.iter().any(|m| m.title.contains("almost full")), "cleanup alone may not fix a full drive");
        assert_eq!(p.hardware, ["D: is a hard drive"], "the games drive is an HDD: shown, not counted");
        assert!(p.keep_for_undo);
    }

    #[test]
    fn steps_round_trip_as_tagged_json() {
        let s = Step::Fix { request: FixRequest::EnableGameMode };
        let json = serde_json::to_string(&s).unwrap();
        assert_eq!(json, r#"{"type":"fix","request":{"type":"enableGameMode"}}"#);
        assert_eq!(serde_json::from_str::<Step>(&json).unwrap(), s);
    }

    #[cfg(not(windows))]
    #[test]
    fn running_refuses_off_windows() {
        assert!(run(&OptimizeRequest { steps: vec![], keep_for_undo: true }).is_err());
    }
}
