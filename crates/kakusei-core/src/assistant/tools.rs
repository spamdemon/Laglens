//! The read-only tools Ask Kakusei can use. None of them changes anything.

use serde_json::{json, Map, Value};

use super::ToolRunner;

/// Kakusei's own checks, as tools for Claude.
pub struct KakuseiTools;

struct Def {
    name: &'static str,
    label: &'static str,
    description: &'static str,
    schema: fn() -> Value,
}

fn no_input() -> Value {
    json!({ "type": "object", "properties": {}, "additionalProperties": false })
}

const DEFS: &[Def] = &[
    Def {
        name: "scan_pc",
        label: "Scanning your PC",
        description: "Runs Kakusei's read-only PC check-up (about 2 seconds) and returns the health score, hardware, \
                      Windows version, displays, power settings, disks, the busiest apps, and every finding with its \
                      severity and whether Kakusei has a one-click fix for it. Use for anything about this PC's speed, \
                      lag, FPS, memory, drivers, startup apps or settings.",
        schema: no_input,
    },
    Def {
        name: "check_network",
        label: "Checking your connection",
        description: "Pings the router and the internet for about 5 seconds and returns latency, jitter, packet loss, \
                      DNS time, the connection type (Wi-Fi details or Ethernet) and findings that say whether lag comes \
                      from Wi-Fi, the PC or the internet provider.",
        schema: no_input,
    },
    Def {
        name: "storage_overview",
        label: "Looking at storage",
        description: "Returns each drive's size and free space, and how much space each of Kakusei's clean-up \
                      categories could free (temp files, caches, Recycle Bin, old downloads...). Nothing is deleted.",
        schema: no_input,
    },
    Def {
        name: "list_devices",
        label: "Checking your devices",
        description: "Returns the user's devices tracked with Kakusei Devices (PCs that share the user's device key, plus \
                      iPhone check-ins): name, type, when each last checked in, OS, battery, free space, health score, \
                      network, and alerts such as offline devices or low disk space.",
        schema: no_input,
    },
    Def {
        name: "recent_problems",
        label: "Reading Windows' problem logs",
        description: "Reads this PC's Windows event logs for crashes, blue screens, unexpected shutdowns, app crashes, \
                      and driver, disk and update errors, grouped with counts and the most recent time of each.",
        schema: || {
            json!({
                "type": "object",
                "properties": { "days": { "type": "integer", "minimum": 1, "maximum": 30, "description": "How many days back to look. Default 7." } },
                "additionalProperties": false
            })
        },
    },
    Def {
        name: "installed_apps",
        label: "Listing installed apps",
        description: "Lists programs installed on this PC: name, publisher, version, install date and size. Optionally \
                      filtered by a word in the name or publisher.",
        schema: || {
            json!({
                "type": "object",
                "properties": { "search": { "type": "string", "description": "Only apps whose name or publisher contains this text." } },
                "additionalProperties": false
            })
        },
    },
    Def {
        name: "security_overview",
        label: "Checking security settings",
        description: "Returns Windows Security (antivirus, real-time protection, signature age), firewall, Windows \
                      Update (last update installed, restart pending), the user accounts on this PC and which are \
                      administrators, and which programs accept connections from the network.",
        schema: no_input,
    },
    Def {
        name: "change_history",
        label: "Reading Kakusei's change log",
        description: "Lists the changes Kakusei has made on this PC (fixes and clean-ups), when, and whether each can \
                      still be undone from the Changes page.",
        schema: no_input,
    },
];

impl ToolRunner for KakuseiTools {
    fn definitions(&self) -> Value {
        Value::Array(
            DEFS.iter()
                .map(|d| {
                    json!({
                        "name": d.name,
                        "description": d.description,
                        "input_schema": (d.schema)(),
                        "eager_input_streaming": true,
                    })
                })
                .collect(),
        )
    }

    fn label(&self, name: &str) -> String {
        DEFS.iter().find(|d| d.name == name).map(|d| d.label).unwrap_or("Looking something up").to_string()
    }

    fn run(&self, name: &str, input: &Value) -> Result<String, String> {
        let input = input.as_object().cloned().unwrap_or_default();
        let value = match name {
            "scan_pc" => compact_scan(&crate::scan()),
            "check_network" => compact_network(&crate::network::check()),
            "storage_overview" => storage(),
            "list_devices" => devices_for_claude(crate::devices::dashboard()),
            "recent_problems" => to_json(&crate::admin::recent_problems(days(&input)?)?),
            "installed_apps" => {
                let search = match input.get("search") {
                    None | Some(Value::Null) => None,
                    Some(Value::String(s)) => Some(s.to_lowercase()),
                    Some(_) => return Err("`search` must be text.".into()),
                };
                let apps: Vec<_> = crate::admin::installed_apps()?
                    .into_iter()
                    .filter(|a| {
                        search.as_deref().is_none_or(|s| {
                            a.name.to_lowercase().contains(s) || a.publisher.as_deref().unwrap_or("").to_lowercase().contains(s)
                        })
                    })
                    .collect();
                json!({ "count": apps.len(), "apps": apps })
            }
            "security_overview" => to_json(&crate::admin::security()?),
            "change_history" => to_json(&crate::changes::list()?),
            _ => return Err(format!("There's no tool called {name}.")),
        };
        serde_json::to_string(&value).map_err(|e| e.to_string())
    }
}

fn days(input: &Map<String, Value>) -> Result<u32, String> {
    match input.get("days") {
        None | Some(Value::Null) => Ok(7),
        Some(v) => v
            .as_u64()
            .filter(|d| (1..=30).contains(d))
            .map(|d| d as u32)
            .ok_or_else(|| "`days` must be a whole number from 1 to 30.".to_string()),
    }
}

fn to_json<T: serde::Serialize>(v: &T) -> Value {
    serde_json::to_value(v).unwrap_or(Value::Null)
}

/// Drops what Claude doesn't need (raw samples, UI wiring) to keep it short.
fn slim_findings(v: &mut Value) {
    if let Some(list) = v.get_mut("findings").and_then(Value::as_array_mut) {
        for f in list {
            if let Some(o) = f.as_object_mut() {
                let fixable = o.get("action").is_some_and(|a| !a.is_null());
                let shortcut = o.remove("shortcut").and_then(|s| s.get("label").cloned());
                o.remove("action");
                o.remove("id");
                o.insert("oneClickFixInKakusei".into(), Value::Bool(fixable));
                if let Some(s) = shortcut {
                    o.insert("settingsButton".into(), s);
                }
            }
        }
    }
}

fn strip_keys(v: &mut Value, keys: &[&str]) {
    match v {
        Value::Object(o) => {
            for k in keys {
                o.remove(*k);
            }
            for child in o.values_mut() {
                strip_keys(child, keys);
            }
        }
        Value::Array(a) => a.iter_mut().for_each(|c| strip_keys(c, keys)),
        _ => {}
    }
}

pub(crate) fn compact_scan(r: &crate::ScanReport) -> Value {
    let mut v = to_json(r);
    slim_findings(&mut v);
    if let Some(s) = v.get_mut("snapshot").and_then(Value::as_object_mut) {
        if let Some(p) = s.get_mut("processes").and_then(Value::as_array_mut) {
            p.truncate(12);
        }
        if let Some(items) = s.get_mut("startupItems").and_then(Value::as_array_mut) {
            for i in items {
                if let Some(o) = i.as_object_mut() {
                    o.remove("id");
                    o.remove("command");
                }
            }
        }
    }
    strip_keys(&mut v, &["collectedAtUnix", "scanDurationMs", "appVersion"]);
    v
}

pub(crate) fn compact_network(r: &crate::network::NetworkReport) -> Value {
    let mut v = to_json(r);
    slim_findings(&mut v);
    strip_keys(&mut v, &["samples", "scannedAtUnix", "scanDurationMs", "appVersion"]);
    v
}

/// The device list without exact locations: those stay on the Devices page
/// and aren't sent to Anthropic. Claude only learns whether one is shared.
fn devices_for_claude(d: crate::devices::Dashboard) -> Value {
    let mut v = to_json(&d);
    if let Some(list) = v.get_mut("devices").and_then(Value::as_array_mut) {
        for dev in list {
            if let Some(r) = dev.get_mut("report").and_then(Value::as_object_mut) {
                let has = r.remove("location").is_some_and(|l| !l.is_null());
                r.insert("locationOnDevicesPage".into(), Value::Bool(has));
                r.remove("publicIp");
            }
        }
    }
    v
}

fn storage() -> Value {
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let gb = |b: u64| (b as f64 / 1e9 * 10.0).round() / 10.0;
    let drives: Vec<Value> = disks
        .list()
        .iter()
        .filter(|d| d.total_space() > 0)
        .map(|d| {
            json!({
                "drive": d.mount_point().display().to_string(),
                "sizeGb": gb(d.total_space()),
                "freeGb": gb(d.available_space()),
                "freePercent": (d.available_space() as f64 / d.total_space() as f64 * 100.0).round(),
            })
        })
        .collect();
    let scan = crate::cleanup::scan();
    let mut cleanup = to_json(&scan);
    if let Some(cats) = cleanup.get_mut("categories").and_then(Value::as_array_mut) {
        for c in cats {
            if let Some(o) = c.as_object_mut() {
                if let Some(items) = o.get_mut("items").and_then(Value::as_array_mut) {
                    items.truncate(5);
                }
                o.remove("locations");
                o.remove("shortcut");
                o.remove("defaultSelected");
            }
        }
    }
    json!({ "drives": drives, "cleanup": cleanup })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn definitions_are_well_formed() {
        let defs = KakuseiTools.definitions();
        let list = defs.as_array().unwrap();
        assert_eq!(list.len(), DEFS.len());
        let mut names = std::collections::HashSet::new();
        for d in list {
            let name = d["name"].as_str().unwrap();
            assert!(names.insert(name), "duplicate tool {name}");
            assert!(name.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'));
            assert_eq!(d["input_schema"]["type"], "object");
            assert!(d["description"].as_str().unwrap().len() > 40);
        }
    }

    #[test]
    fn validates_inputs() {
        let empty = Map::new();
        assert_eq!(days(&empty), Ok(7));
        let mut m = Map::new();
        m.insert("days".into(), json!(3));
        assert_eq!(days(&m), Ok(3));
        for bad in [json!(0), json!(31), json!("7"), json!(2.5)] {
            m.insert("days".into(), bad);
            assert!(days(&m).is_err());
        }
        assert!(KakuseiTools.run("installed_apps", &json!({ "search": 5 })).is_err());
        assert!(KakuseiTools.run("format_disk", &json!({})).is_err());
    }

    #[test]
    fn compact_scan_drops_wiring_and_keeps_findings() {
        let r = crate::report_for(crate::sample::sample_snapshot(), std::time::Duration::from_millis(1));
        let v = compact_scan(&r);
        let f = &v["findings"][0];
        assert!(f.get("action").is_none() && f.get("id").is_none());
        assert!(f.get("oneClickFixInKakusei").is_some());
        assert!(v["snapshot"]["processes"].as_array().unwrap().len() <= 12);
        assert!(serde_json::to_string(&v).unwrap().len() < 24_000);
    }

    #[test]
    fn device_locations_are_not_sent_to_claude() {
        let d = crate::devices::sample_dashboard(1_800_000_000);
        assert!(d.devices.iter().any(|v| v.report.location.is_some()), "sample has a location to strip");
        let v = devices_for_claude(d);
        let text = v.to_string();
        assert!(!text.contains("\"lat\"") && !text.contains("47.6"), "{text}");
        assert!(!text.contains("203.0.113.42"), "the public IP address itself stays out");
        assert!(text.contains("\"locationOnDevicesPage\":true"));
    }
}
