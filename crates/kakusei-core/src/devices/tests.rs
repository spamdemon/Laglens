use super::*;

fn report(id: &str, name: &str, at: i64) -> DeviceReport {
    let mut r = sample_dashboard(at).devices.remove(0).report;
    r.id = id.to_string();
    r.name = name.to_string();
    r.at_unix = at;
    r
}

fn settings(folder: &Path, me: &str) -> Settings {
    Settings {
        device_id: me.to_string(),
        folder: folder.display().to_string(),
        nickname: None,
        share_public_ip: false,
        share_location: false,
        interval_minutes: 30,
        last_checkin_unix: None,
        last_error: None,
        last_location: None,
        known: BTreeMap::new(),
        removed: BTreeMap::new(),
    }
}

const A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const C: &str = "cccccccccccccccccccccccccccccccc";

#[test]
fn only_devices_with_the_key_are_listed() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = share_dir(&tmp.path().display().to_string());
    let key = DeviceKey::generate().unwrap();
    let other = DeviceKey::generate().unwrap();
    write_checkin(&dir, &key, &report(A, "Desk", 1000)).unwrap();
    write_checkin(&dir, &key, &report(B, "Laptop", 1000)).unwrap();
    write_checkin(&dir, &other, &report(C, "Stranger", 1000)).unwrap();
    fs::write(dir.join("junk.kdev"), b"not json").unwrap();
    fs::write(dir.join("notes.txt"), b"ignored").unwrap();

    let (list, unreadable) = read_checkins(&dir, &key);
    assert_eq!(list.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(), ["Desk", "Laptop"]);
    assert_eq!(unreadable, 2);
    let text = fs::read_to_string(dir.join(format!("{A}.kdev"))).unwrap();
    assert!(!text.contains("Desk"), "check-ins are encrypted");
}

#[test]
fn a_check_in_cant_be_passed_off_as_another_device() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().join(SUBFOLDER);
    let key = DeviceKey::generate().unwrap();
    write_checkin(&dir, &key, &report(A, "Desk", 1000)).unwrap();
    // Renamed to B's file name: the sealed id no longer matches.
    fs::rename(dir.join(format!("{A}.kdev")), dir.join(format!("{B}.kdev"))).unwrap();
    assert_eq!(read_checkins(&dir, &key), (vec![], 1));
    // Claims to be B inside, but was sealed for A.
    write_checkin(&dir, &key, &report(A, "Desk", 1000)).unwrap();
    let mut v: Value = serde_json::from_slice(&fs::read(dir.join(format!("{A}.kdev"))).unwrap()).unwrap();
    v["id"] = Value::String(B.into());
    fs::remove_file(dir.join(format!("{B}.kdev"))).unwrap();
    fs::write(dir.join(format!("{B}.kdev")), serde_json::to_vec(&v).unwrap()).unwrap();
    let (list, bad) = read_checkins(&dir, &key);
    assert_eq!(list.len(), 1);
    assert_eq!(list[0].id, A);
    assert_eq!(bad, 1);
}

#[test]
fn presence_follows_the_check_in_interval() {
    assert_eq!(presence(60, 30), Presence::Online);
    assert_eq!(presence(45 * 60 + 300, 30), Presence::Online);
    assert_eq!(presence(2 * 3600, 30), Presence::Late);
    assert_eq!(presence(5 * 3600, 30), Presence::Offline);
    assert_eq!(presence(5 * 3600, 180), Presence::Late);
}

#[test]
fn alerts_name_what_needs_attention() {
    let now = 10_000_000;
    let mut r = report(B, "Laptop", now);
    r.disk_total_bytes = 100;
    r.disk_free_bytes = 4;
    r.battery_percent = Some(9);
    r.charging = Some(false);
    r.health_score = Some(40);
    r.app_version = "0.1.0".into();
    let a = alerts_for(&r, Presence::Offline, 2 * 86_400, Some(now - 3600), now, true);
    let text: Vec<&str> = a.iter().map(|a| a.text.as_str()).collect();
    assert_eq!(a[0].level, AlertLevel::Critical);
    assert!(text.iter().any(|t| t.contains("removed it")));
    assert!(text.iter().any(|t| t.contains("2 days")));
    assert!(text.iter().any(|t| t.contains("4% free")));
    assert!(text.iter().any(|t| t.contains("Battery at 9%")));
    assert!(text.iter().any(|t| t.contains("Health score 40")));
    assert!(text.iter().any(|t| t.contains("older Kakusei")));
    assert!(text.iter().any(|t| t.starts_with("New")));
    assert!(a.windows(2).all(|w| w[0].level <= w[1].level));

    let healthy = report(A, "Desk", now);
    assert!(alerts_for(&healthy, Presence::Online, 60, Some(0), now, false).is_empty());
}

#[test]
fn dashboard_marks_new_removed_and_returning_devices() {
    let tmp = tempfile::tempdir().unwrap();
    let mut s = settings(tmp.path(), A);
    let dir = share_dir(&s.folder);
    let key = DeviceKey::generate().unwrap();
    let now = 50_000_000;
    write_checkin(&dir, &key, &report(A, "Desk", now - 60)).unwrap();
    write_checkin(&dir, &key, &report(B, "Laptop", now - 60)).unwrap();
    s.known.insert(A.into(), 0);

    let d = build_dashboard(&mut s, &key, now);
    assert_eq!(d.devices.len(), 2);
    assert!(d.devices[0].this_device, "this PC first");
    let laptop = d.devices.iter().find(|v| v.report.id == B).unwrap();
    assert!(laptop.alerts.iter().any(|a| a.text.starts_with("New")));
    assert_eq!(s.known.get(B), Some(&now));

    // A day later it isn't new any more.
    let d = build_dashboard(&mut s, &key, now + 2 * 86_400);
    let laptop = d.devices.iter().find(|v| v.report.id == B).unwrap();
    assert!(!laptop.alerts.iter().any(|a| a.text.starts_with("New")));

    // Removed: hidden while its last check-in is older than the removal...
    s.removed.insert(B.into(), now);
    assert_eq!(build_dashboard(&mut s, &key, now + 10).devices.len(), 1);
    // ...and back, flagged, when it checks in again.
    write_checkin(&dir, &key, &report(B, "Laptop", now + 100)).unwrap();
    let d = build_dashboard(&mut s, &key, now + 120);
    let laptop = d.devices.iter().find(|v| v.report.id == B).unwrap();
    assert_eq!(laptop.alerts[0].level, AlertLevel::Critical);
}

#[test]
fn sample_dashboard_is_consistent() {
    let d = sample_dashboard(1_800_000_000);
    assert_eq!(d.devices.len(), 3);
    assert!(d.devices[0].this_device);
    assert!(d.devices.iter().all(|v| valid_id(&v.report.id)));
    assert!(d.devices.iter().any(|v| v.presence == Presence::Offline));
}

#[test]
fn settings_are_validated() {
    assert!(check_interval(30).is_ok());
    assert!(check_interval(1).is_err());
    assert_eq!(clean_nickname(Some("  ".into())).unwrap(), None);
    assert_eq!(clean_nickname(Some(" Desk ".into())).unwrap().as_deref(), Some("Desk"));
    assert!(clean_nickname(Some("x".repeat(41))).is_err());
    assert!(valid_id(A));
    assert!(!valid_id("../../../../etc/passwd"));
    assert!(!valid_id(&A.to_uppercase()));
}

#[test]
fn location_is_only_what_the_device_shared_and_must_be_real() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = share_dir(&tmp.path().display().to_string());
    let key = DeviceKey::generate().unwrap();
    let spot = Location { lat: 51.5, lon: -0.12, accuracy_m: 30.0, at_unix: 1000, source: LocationSource::Wifi };
    let mut good = report(A, "Laptop", 1000);
    good.location = Some(spot.clone());
    good.sharing.location = LocationSharing::On;
    let mut bad = report(B, "Desk", 1000);
    bad.location = Some(Location { lat: 123.0, ..spot.clone() });
    bad.sharing.location = LocationSharing::On;
    write_checkin(&dir, &key, &good).unwrap();
    write_checkin(&dir, &key, &bad).unwrap();
    let (list, _) = read_checkins(&dir, &key);
    let by = |id: &str| list.iter().find(|r| r.id == id).unwrap().clone();
    assert_eq!(by(A).location, Some(spot));
    assert_eq!(by(B).location, None, "impossible coordinates are dropped");
}

#[test]
fn check_ins_from_before_location_sharing_still_read() {
    let mut v = serde_json::to_value(report(A, "Old", 1000)).unwrap();
    let o = v.as_object_mut().unwrap();
    o.remove("location");
    o.remove("sharing");
    let r: DeviceReport = serde_json::from_value(v).unwrap();
    assert_eq!(r.sharing, Sharing::default());
    assert_eq!(r.sharing.location, LocationSharing::Off);
    assert_eq!(r.location, None);

    let mut s = serde_json::to_value(settings(Path::new("C:/x"), A)).unwrap();
    s.as_object_mut().unwrap().remove("shareLocation");
    s.as_object_mut().unwrap().remove("lastLocation");
    let s: Settings = serde_json::from_value(s).unwrap();
    assert!(!s.share_location, "location stays off for devices set up earlier");
}

#[test]
fn blocked_location_is_flagged() {
    let mut r = report(A, "Laptop", 1000);
    r.sharing.location = LocationSharing::Blocked;
    let alerts = alerts_for(&r, Presence::Online, 60, None, 1060, false);
    assert!(alerts.iter().any(|a| a.text.contains("Windows location is turned off")), "{alerts:?}");
    r.sharing.location = LocationSharing::Off;
    let alerts = alerts_for(&r, Presence::Online, 60, None, 1060, false);
    assert!(!alerts.iter().any(|a| a.text.contains("location")), "not sharing is not a problem: {alerts:?}");
}
