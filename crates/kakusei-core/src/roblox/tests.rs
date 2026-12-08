//! Roblox: the Open Cloud client against a local stand-in, the admin actions
//! and their undo, the library installer, and the Luau library's own tests in
//! a real Luau VM.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};

use super::cloud::*;
use super::library::{self, Owner};
use super::*;
use crate::changes::tests::with_temp_data_dir;

#[derive(Debug, Clone)]
struct Seen {
    method: String,
    path: String,
    headers: Vec<String>,
    body: Value,
}

impl Seen {
    fn header(&self, name: &str) -> Option<String> {
        let prefix = format!("{}:", name.to_ascii_lowercase());
        self.headers.iter().find(|h| h.to_ascii_lowercase().starts_with(&prefix)).map(|h| h[prefix.len()..].trim().to_string())
    }
}

/// Answers each request with the next scripted (status, body) and records it.
fn serve(replies: Vec<(u16, Value)>) -> (String, Arc<Mutex<Vec<Seen>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    std::thread::spawn(move || {
        for (status, body) in replies {
            let Ok((mut stream, _)) = listener.accept() else { return };
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut request = String::new();
            reader.read_line(&mut request).unwrap();
            let mut parts = request.split_whitespace();
            let method = parts.next().unwrap_or_default().to_string();
            let path = parts.next().unwrap_or_default().to_string();
            let mut headers = Vec::new();
            let mut len = 0usize;
            loop {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let line = line.trim_end().to_string();
                if line.is_empty() {
                    break;
                }
                if let Some(v) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                    len = v.trim().parse().unwrap();
                }
                headers.push(line);
            }
            let mut buf = vec![0; len];
            reader.read_exact(&mut buf).unwrap();
            log.lock().unwrap().push(Seen { method, path, headers, body: serde_json::from_slice(&buf).unwrap_or(Value::Null) });
            let text = if body.is_null() { String::new() } else { body.to_string() };
            let _ = write!(
                stream,
                "HTTP/1.1 {status} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{text}",
                text.len()
            );
        }
    });
    (base, seen)
}

/// Runs `f` with a temp data folder, Roblox pointed at `base`, a linked game
/// and (optionally) an API key.
fn with_game<T>(base: &str, key: Option<&str>, f: impl FnOnce() -> T) -> T {
    with_temp_data_dir(|| {
        std::env::set_var("KAKUSEI_ROBLOX_BASE", base);
        save_link(&Link {
            universe_id: 99,
            place_id: 1234,
            name: "Test Obby".into(),
            creator_id: 42,
            creator_name: "dev".into(),
            creator_type: "User".into(),
            rojo_project: None,
            permissions: None,
        })
        .unwrap();
        if let Some(k) = key {
            crate::secret::save(KEY_SECRET, k).unwrap();
        }
        let out = f();
        std::env::remove_var("KAKUSEI_ROBLOX_BASE");
        out
    })
}

const KEY: &str = "test-key-0123456789abcdef";

// ---------------------------------------------------------------- small parts

#[test]
fn parses_place_links_and_ids() {
    assert_eq!(parse_place("13822889100").unwrap(), 13822889100);
    assert_eq!(parse_place(" https://www.roblox.com/games/13822889100/Sky-Rush-Obby ").unwrap(), 13822889100);
    assert_eq!(parse_place("roblox.com/games/55?privateServerLinkCode=1").unwrap(), 55);
    for bad in ["", "0", "abc", "https://www.roblox.com/users/5/profile", "https://www.roblox.com/games/x"] {
        assert!(parse_place(bad).is_err(), "{bad}");
    }
}

#[test]
fn in_game_reads_fresh_locks_only() {
    let v = |t: i64| json!({ "data": {}, "lock": { "jobId": "abc", "time": t } });
    assert_eq!(in_game(&v(1000), 1060), Some(InGame { job_id: "abc".into(), since_secs: 60 }));
    assert_eq!(in_game(&v(1000), 1000 + LOCK_FRESH_SECS), None, "stale lock");
    assert_eq!(in_game(&json!({ "data": {} }), 5), None, "released");
    assert_eq!(in_game(&json!({ "lock": { "jobId": 5, "time": 1 } }), 5), None, "junk lock");
    assert!(sample_entry(5000).in_game.is_some());
}

#[test]
fn durations_read_naturally() {
    assert_eq!(duration_text(None), "for good");
    assert_eq!(duration_text(Some(86_400)), "for 1 day");
    assert_eq!(duration_text(Some(7 * 86_400)), "for 7 days");
    assert_eq!(duration_text(Some(7200)), "for 2 hours");
    assert_eq!(duration_text(Some(90)), "for 2 minutes");
}

#[test]
fn restrictions_round_trip_through_open_cloud_json() {
    let r = Restriction {
        active: true,
        start_time: None,
        duration_secs: Some(259_200),
        display_reason: "Spamming".into(),
        private_reason: "note".into(),
        exclude_alt_accounts: true,
        inherited: false,
    };
    let body = restriction_body(&r);
    assert_eq!(body["gameJoinRestriction"]["duration"], "259200s");
    assert_eq!(restriction_from(&body), r);
    let lift = restriction_body(&Restriction { active: false, ..r.clone() });
    assert_eq!(lift, json!({ "gameJoinRestriction": { "active": false } }), "lifting sends nothing else");
    let forever = restriction_body(&Restriction { duration_secs: None, ..r });
    assert!(forever["gameJoinRestriction"].get("duration").is_none());
    assert_eq!(parse_duration(&json!("1.5s")), Some(2));
    assert_eq!(parse_duration(&json!("-3s")), None);
    assert_eq!(parse_duration(&json!("3m")), None);
}

#[test]
fn reads_lists_and_live_servers_whatever_shape() {
    assert_eq!(first_list(&json!({ "dataStores": [1, 2], "nextPageToken": "" })).len(), 2);
    assert_eq!(first_list(&json!([1])).len(), 1);
    assert!(first_list(&json!({ "details": [1] })).is_empty());
    let as_text = json!({ "id": "job-a", "value": "{\"jobId\":\"job-a\",\"players\":3,\"serverFps\":59.5}" });
    let s = live_server_from(&as_text).unwrap();
    assert_eq!((s.players, s.server_fps), (3, Some(59.5)));
    let as_json = json!({ "id": "job-b", "value": { "players": -4, "avgPingMs": 80 } });
    let s = live_server_from(&as_json).unwrap();
    assert_eq!((s.job_id.as_str(), s.players, s.avg_ping_ms), ("job-b", 0, Some(80.0)), "negative numbers dropped, id from the item");
    assert!(live_server_from(&json!({ "value": "not json" })).is_none());
}

#[test]
fn errors_say_what_to_fix() {
    let denied = CloudError::Denied { feature: Feature::Bans, roblox: "Insufficient scope".into() }.to_string();
    assert!(denied.contains("User Restrictions"), "{denied}");
    assert!(!denied.contains("Accepted IP"), "{denied}");
    let ip = CloudError::Denied { feature: Feature::PlayerData, roblox: "Request IP not allowed".into() }.to_string();
    assert!(ip.contains("0.0.0.0/0"), "{ip}");
    assert!(CloudError::BadKey.to_string().contains("didn't accept the API key"));
}

// ---------------------------------------------------------------- against a stand-in

#[test]
fn linking_checks_what_the_key_can_do_and_sends_it_only_to_open_cloud() {
    let (base, seen) = serve(vec![
        (200, json!({ "universeId": 99 })),
        (200, json!({ "data": [{ "id": 99, "rootPlaceId": 1234, "name": "Test Obby", "description": "", "creator": { "id": 42, "name": "dev", "type": "User" }, "playing": 3, "visits": 10, "maxPlayers": 8 }] })),
        (404, json!({ "message": "not found" })),   // user 1 isn't banned: bans readable
        (403, json!({ "message": "Insufficient scope" })), // data stores
        (200, json!({ "sortedMapItems": [] })),     // live servers
    ]);
    let st = with_temp_data_dir(|| {
        std::env::set_var("KAKUSEI_ROBLOX_BASE", &base);
        crate::secret::save(KEY_SECRET, KEY).unwrap();
        let st = link_game("https://www.roblox.com/games/1234/Test-Obby").unwrap();
        std::env::remove_var("KAKUSEI_ROBLOX_BASE");
        st
    });
    let link = st.link.unwrap();
    assert_eq!((link.universe_id, link.name.as_str(), link.creator_id), (99, "Test Obby", 42));
    let p = link.permissions.unwrap();
    assert_eq!(p.bans.state, AccessState::Yes);
    assert_eq!(p.player_data.state, AccessState::No);
    assert!(p.player_data.needs.contains("Data Stores"));
    assert_eq!(p.live_servers.state, AccessState::Yes);
    assert_eq!(p.messages.state, AccessState::Unknown);

    let seen = seen.lock().unwrap();
    assert_eq!(seen[0].path, "/universes/v1/places/1234/universe");
    assert_eq!(seen[1].path, "/v1/games?universeIds=99");
    assert_eq!(seen[0].header("x-api-key"), None, "public APIs never get the key");
    assert_eq!(seen[1].header("x-api-key"), None);
    assert_eq!(seen[2].path, "/cloud/v2/universes/99/user-restrictions/1");
    assert_eq!(seen[2].header("x-api-key").as_deref(), Some(KEY));
    assert_eq!(seen[4].path, "/cloud/v2/universes/99/memory-store/sorted-maps/KakuseiServers/items?maxPageSize=100");
}

#[test]
fn a_rejected_key_is_not_saved() {
    let (base, _) = serve(vec![(401, json!({ "message": "Invalid API Key" }))]);
    with_game(&base, None, || {
        let err = set_key(KEY).unwrap_err();
        assert!(err.contains("didn't accept"), "{err}");
        assert!(!status().has_key);
        assert!(set_key("short").is_err(), "obviously not a key");
    });
}

#[test]
fn ban_kicks_and_undo_lifts_it() {
    let (base, seen) = serve(vec![
        (200, json!({ "data": [{ "id": 555, "name": "cheater", "displayName": "Cheater" }] })),
        (200, json!({})), // PATCH restriction
        (200, Value::Null), // publish kick
        // undo: the ban is still the one Kakusei set, so it's lifted
        (200, json!({ "gameJoinRestriction": { "active": true, "startTime": "2026-12-08T10:00:00Z", "duration": "259200s", "displayReason": "Fly hacks", "privateReason": "seen by 3 players", "excludeAltAccounts": true } })),
        (200, json!({})), // undo: PATCH inactive
    ]);
    with_game(&base, Some(KEY), || {
        let r = ban(BanRequest {
            user_id: 555,
            duration_secs: Some(3 * 86_400),
            display_reason: " Fly hacks ".into(),
            private_reason: "seen by 3 players".into(),
            exclude_alt_accounts: true,
            kick_now: true,
        })
        .unwrap();
        assert_eq!(r.change.title, "Banned Cheater (@cheater) from Test Obby for 3 days");
        assert!(r.note.is_none());
        crate::changes::undo(&r.change.id).unwrap();
    });
    let seen = seen.lock().unwrap();
    assert_eq!(seen[1].method, "PATCH");
    assert_eq!(seen[1].path, "/cloud/v2/universes/99/user-restrictions/555?updateMask=gameJoinRestriction");
    assert_eq!(seen[1].body["gameJoinRestriction"]["displayReason"], "Fly hacks");
    assert_eq!(seen[1].body["gameJoinRestriction"]["duration"], "259200s");
    assert_eq!(seen[1].body["gameJoinRestriction"]["excludeAltAccounts"], true);
    assert_eq!(seen[2].path, "/cloud/v2/universes/99:publishMessage");
    assert_eq!(seen[2].body["topic"], TOPIC_KICK);
    let msg: Value = serde_json::from_str(seen[2].body["message"].as_str().unwrap()).unwrap();
    assert_eq!(msg, json!({ "userId": 555, "reason": "Fly hacks" }));
    assert_eq!(seen[3].method, "GET", "undo checks the ban first");
    assert_eq!(seen[4].body, json!({ "gameJoinRestriction": { "active": false } }), "undo lifts the ban");
}

#[test]
fn ban_still_counts_when_the_kick_fails() {
    let (base, _) = serve(vec![
        (200, json!({ "data": [{ "id": 7, "name": "spam", "displayName": "spam" }] })),
        (200, json!({})),
        (403, json!({ "message": "Insufficient scope" })),
    ]);
    with_game(&base, Some(KEY), || {
        let r = ban(BanRequest { user_id: 7, duration_secs: None, display_reason: "Spam".into(), private_reason: String::new(), exclude_alt_accounts: false, kick_now: true }).unwrap();
        assert_eq!(r.change.title, "Banned @spam from Test Obby for good");
        assert!(r.note.unwrap().contains("Messaging Service"));
    });
}

#[test]
fn ban_needs_a_reason_and_a_duration() {
    with_game("http://127.0.0.1:9", Some(KEY), || {
        let req = |reason: &str, secs: Option<u64>| BanRequest {
            user_id: 1,
            duration_secs: secs,
            display_reason: reason.into(),
            private_reason: String::new(),
            exclude_alt_accounts: false,
            kick_now: false,
        };
        assert!(ban(req("  ", None)).is_err());
        assert!(ban(req("ok", Some(0))).is_err());
        assert!(ban(req(&"x".repeat(401), None)).is_err());
    });
}

#[test]
fn unban_remembers_the_ban_so_undo_puts_it_back() {
    let ban_json = json!({ "gameJoinRestriction": { "active": true, "duration": "86400s", "displayReason": "Rude", "privateReason": "", "excludeAltAccounts": false } });
    let (base, seen) = serve(vec![
        (200, json!({ "data": [{ "id": 8, "name": "kid", "displayName": "kid" }] })),
        (200, ban_json),
        (200, json!({})),
        (200, json!({ "gameJoinRestriction": { "active": false } })), // undo: still unbanned
        (200, json!({})),
    ]);
    with_game(&base, Some(KEY), || {
        let r = unban(8).unwrap();
        assert_eq!(r.change.title, "Unbanned @kid from Test Obby");
        crate::changes::undo(&r.change.id).unwrap();
    });
    let seen = seen.lock().unwrap();
    assert_eq!(seen[2].body, json!({ "gameJoinRestriction": { "active": false } }));
    assert_eq!(seen[4].body["gameJoinRestriction"]["displayReason"], "Rude", "undo re-bans with the old reason");
    assert_eq!(seen[4].body["gameJoinRestriction"]["active"], true);
}

#[test]
fn undo_leaves_a_ban_that_changed_since_alone() {
    let ban_json = |reason: &str| json!({ "gameJoinRestriction": { "active": true, "duration": "86400s", "displayReason": reason, "privateReason": "", "excludeAltAccounts": false } });
    let user = json!({ "data": [{ "id": 8, "name": "kid", "displayName": "kid" }] });

    // Unbanned in Kakusei, banned again since: undoing the unban would replace the newer ban.
    let (base, seen) = serve(vec![(200, user.clone()), (200, ban_json("Rude")), (200, json!({})), (200, ban_json("Rude again"))]);
    with_game(&base, Some(KEY), || {
        let r = unban(8).unwrap();
        let err = crate::changes::undo(&r.change.id).unwrap_err();
        assert!(err.contains("changed after this"), "{err}");
        assert!(crate::changes::list().unwrap()[0].undone_at_unix.is_none(), "can still be undone later");
    });
    assert_eq!(seen.lock().unwrap().len(), 4, "undo only looked");

    // Banned for a day in Kakusei, changed to a permanent ban since: undo mustn't lift it.
    let (base, seen) = serve(vec![
        (200, user.clone()),
        (200, json!({})),
        (200, json!({ "gameJoinRestriction": { "active": true, "displayReason": "Rude", "privateReason": "", "excludeAltAccounts": false } })),
    ]);
    with_game(&base, Some(KEY), || {
        let r = ban(BanRequest { user_id: 8, duration_secs: Some(86_400), display_reason: "Rude".into(), private_reason: String::new(), exclude_alt_accounts: false, kick_now: false }).unwrap();
        assert!(crate::changes::undo(&r.change.id).unwrap_err().contains("changed after this"));
    });
    assert_eq!(seen.lock().unwrap().len(), 3, "undo only looked");

    // Banned for a day, and the ban has already ended: nothing to lift, and the undo counts.
    let (base, seen) = serve(vec![(200, user), (200, json!({})), (404, json!({ "message": "not found" }))]);
    with_game(&base, Some(KEY), || {
        let r = ban(BanRequest { user_id: 8, duration_secs: Some(86_400), display_reason: "Rude".into(), private_reason: String::new(), exclude_alt_accounts: false, kick_now: false }).unwrap();
        crate::changes::undo(&r.change.id).unwrap();
    });
    assert_eq!(seen.lock().unwrap().len(), 3, "nothing written");
}

#[test]
fn entry_edits_check_the_etag_and_undo_restores() {
    let stored = json!({ "value": { "data": { "coins": 5 } }, "etag": "\"v1\"" });
    let (base, seen) = serve(vec![
        (200, stored.clone()),                                           // read before saving
        (200, json!({})),                                                // PATCH
        (200, json!({ "value": { "data": { "coins": 500 } }, "etag": "\"v2\"" })), // read back
        (200, json!({ "value": { "data": { "coins": 500 } }, "etag": "\"v2\"" })), // undo: still as saved
        (200, json!({})),                                                // undo PATCH
        (200, json!({ "value": { "data": { "coins": 5 } }, "etag": "\"v3\"" })),   // undo read back
        (200, json!({ "value": { "data": { "coins": 6 } }, "etag": "\"v9\"" })),   // changed by the game meanwhile
    ]);
    with_game(&base, Some(KEY), || {
        let (view, change) = save_entry("PlayerData", "Player_1", r#"{"data":{"coins":500}}"#, Some("\"v1\"".into())).unwrap();
        assert_eq!(view.entry.value["data"]["coins"], 500);
        assert_eq!(change.title, "Changed PlayerData › Player_1 in Test Obby");
        crate::changes::undo(&change.id).unwrap();
        let err = save_entry("PlayerData", "Player_1", r#"{"data":{}}"#, Some("\"v1\"".into())).unwrap_err();
        assert!(err.contains("changed since you opened it"), "{err}");
        assert!(save_entry("PlayerData", "Player_1", "{not json", None).unwrap_err().contains("valid JSON"));
    });
    let seen = seen.lock().unwrap();
    assert_eq!(seen.len(), 7, "nothing written after the etag mismatch");
    assert_eq!(seen[1].body, json!({ "value": { "data": { "coins": 500 } }, "etag": "\"v1\"" }));
    assert_eq!(seen[3].method, "GET", "undo checks the entry first");
    assert_eq!(seen[4].body, json!({ "value": { "data": { "coins": 5 } }, "etag": "\"v2\"" }), "undo writes the old value over the one it saved");
    assert_eq!(seen[0].path, "/cloud/v2/universes/99/data-stores/PlayerData/entries/Player_1");
}

#[test]
fn undo_leaves_an_entry_the_game_saved_since_alone() {
    // The player played on after the edit and the game saved them: undoing would wipe that progress.
    let (base, seen) = serve(vec![
        (200, json!({ "value": { "coins": 5 }, "etag": "\"v1\"" })),
        (200, json!({})),
        (200, json!({ "value": { "coins": 500 }, "etag": "\"v2\"" })),
        (200, json!({ "value": { "coins": 512 }, "etag": "\"v3\"" })),
    ]);
    with_game(&base, Some(KEY), || {
        let (_, change) = save_entry("PlayerData", "Player_1", r#"{"coins":500}"#, Some("\"v1\"".into())).unwrap();
        let err = crate::changes::undo(&change.id).unwrap_err();
        assert!(err.contains("saved again after this change"), "{err}");
        assert!(crate::changes::list().unwrap()[0].undone_at_unix.is_none());
    });
    assert_eq!(seen.lock().unwrap().len(), 4, "undo only looked");
}

#[test]
fn path_parts_are_encoded_not_pasted() {
    let (base, seen) = serve(vec![(404, json!({}))]);
    with_game(&base, Some(KEY), || {
        assert!(entry("Player Data", "a/../b?x=1").is_err());
    });
    assert_eq!(seen.lock().unwrap()[0].path, "/cloud/v2/universes/99/data-stores/Player%20Data/entries/a%2F..%2Fb%3Fx=1");
}

#[test]
fn announcements_are_checked_and_sent_as_json() {
    let (base, seen) = serve(vec![(200, Value::Null)]);
    with_game(&base, Some(KEY), || {
        assert!(announce("   ").is_err());
        assert!(announce(&"x".repeat(201)).is_err());
        let r = announce("Update in 5 \"minutes\"").unwrap();
        assert_eq!(r.change.title, "Announced in Test Obby");
        assert!(r.change.undo.is_none());
    });
    let seen = seen.lock().unwrap();
    assert_eq!(seen[0].body["topic"], TOPIC_ANNOUNCE);
    let msg: Value = serde_json::from_str(seen[0].body["message"].as_str().unwrap()).unwrap();
    assert_eq!(msg["text"], "Update in 5 \"minutes\"");
}

#[test]
fn overview_explains_missing_live_server_access() {
    let game = json!({ "data": [{ "id": 99, "name": "Test Obby", "creator": { "id": 42, "name": "dev", "type": "User" } }] });
    let (base, _) = serve(vec![(200, game.clone()), (403, json!({ "message": "Insufficient scope" })), (200, game)]);
    with_game(&base, Some(KEY), || {
        let o = overview().unwrap();
        assert!(o.servers.is_none());
        assert!(o.servers_error.unwrap().contains("Memory Store"));
    });
    with_game(&base, None, || {
        let o = overview().unwrap();
        assert!(o.servers_error.unwrap().contains("API key"));
    });
}

#[test]
fn players_are_looked_up_by_name_or_id() {
    let (base, seen) = serve(vec![(200, json!({ "data": [{ "id": 5, "name": "Alex", "displayName": "Al" }] })), (404, json!({}))]);
    with_game(&base, Some(KEY), || {
        let p = find_player("@Alex").unwrap();
        assert_eq!((p.user.id, p.ban), (5, None));
        assert!(find_player("a b").is_err());
        assert!(find_player("").is_err());
    });
    assert_eq!(seen.lock().unwrap()[0].body["usernames"], json!(["Alex"]));
}

#[test]
fn sample_data_parses() {
    let st: Value = sample_status();
    serde_json::from_value::<Link>(st["link"].clone()).unwrap();
    assert_eq!(sample_overview().servers.unwrap().len(), 3);
    assert_eq!(sample_bans().len(), 2);
}

#[test]
fn undo_data_round_trips() {
    let u = UndoData::RobloxEntry { universe_id: 1, data_store: "PlayerData".into(), entry: "Player_1".into(), previous: json!({ "a": [1, 2] }), etag: Some("\"v2\"".into()) };
    let text = serde_json::to_string(&u).unwrap();
    assert!(text.contains("\"type\":\"robloxEntry\""), "{text}");
    assert_eq!(serde_json::from_str::<UndoData>(&text).unwrap(), u);
    // Logs written by v0.5.0 have no etag.
    let old = r#"{"type":"robloxEntry","universeId":1,"dataStore":"PlayerData","entry":"Player_1","previous":{}}"#;
    assert!(matches!(serde_json::from_str::<UndoData>(old).unwrap(), UndoData::RobloxEntry { etag: None, .. }));
}

// ---------------------------------------------------------------- the library

fn rojo_project(dir: &std::path::Path, client: bool) -> String {
    let mut tree = json!({
        "$className": "DataModel",
        "ReplicatedStorage": { "Shared": { "$path": "src/shared" } },
        "ServerScriptService": { "Server": { "$path": "src/server" } },
    });
    if client {
        tree["StarterPlayer"] = json!({ "StarterPlayerScripts": { "Client": { "$path": "src/client" } } });
        std::fs::create_dir_all(dir.join("src/client")).unwrap();
    }
    std::fs::create_dir_all(dir.join("src/server")).unwrap();
    std::fs::create_dir_all(dir.join("src/shared")).unwrap();
    std::fs::write(dir.join("default.project.json"), json!({ "name": "SkyRush", "tree": tree }).to_string()).unwrap();
    dir.display().to_string()
}

#[test]
fn every_library_file_is_strict_and_marked() {
    for f in library::FILES {
        assert!(f.text.starts_with("--!strict\n"), "{} must start with --!strict", f.name);
        let marked = library::with_marker(f.text, f.yours);
        let m = library::marker(&marked).unwrap();
        assert_eq!(m.version, crate::VERSION);
        assert!(!m.edited, "{}", f.name);
        assert!(marked.starts_with("--!strict\n-- Kakusei library "), "{}", f.name);
        assert!(!library::marker(&marked.replace("\n", "\r\n")).unwrap().edited, "Windows line endings aren't edits");
        assert!(library::marker(&format!("{marked}-- my edit\n")).unwrap().edited);
    }
    assert!(library::marker("--!strict\nlocal x = 1\n").is_none(), "someone else's file");
}

#[test]
fn finds_rojo_folders_in_common_layouts() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = rojo_project(tmp.path(), true);
    let p = library::inspect(&dir).unwrap();
    assert_eq!(p.name, "SkyRush");
    assert!(p.server_dir.unwrap().ends_with("server"));
    assert!(p.client_dir.unwrap().ends_with("client"));
    assert!(p.installed.is_none());
    assert!(p.notes.is_empty());

    // ServerScriptService mapped straight to a folder, no client side.
    let tmp2 = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tmp2.path().join("server")).unwrap();
    let file = tmp2.path().join("game.project.json");
    std::fs::write(&file, json!({ "name": "G", "tree": { "ServerScriptService": { "$path": "server" } } }).to_string()).unwrap();
    let p = library::inspect(&file.display().to_string()).unwrap();
    assert!(p.server_dir.is_some());
    assert!(p.client_dir.is_none());
    assert_eq!(p.notes.len(), 1);

    assert!(library::inspect(&tmp2.path().join("nope").display().to_string()).is_err());
    std::fs::write(tmp2.path().join("bad.project.json"), "{").unwrap();
    assert!(library::inspect(&tmp2.path().join("bad.project.json").display().to_string()).unwrap_err().contains("valid JSON"));
}

#[test]
fn installs_updates_and_undoes_without_touching_other_files() {
    with_temp_data_dir(|| {
        let tmp = tempfile::tempdir().unwrap();
        let dir = rojo_project(tmp.path(), true);
        let mine = tmp.path().join("src/server/Main.server.luau");
        std::fs::write(&mine, "print('mine')").unwrap();

        let out = library::install(&dir, Owner::User(42)).unwrap();
        assert_eq!(out.written.len(), library::FILES.len());
        let config_path = tmp.path().join("src/server/Kakusei/Config.luau");
        let config = std::fs::read_to_string(&config_path).unwrap();
        assert!(config.contains("ownerUserId = 42,"), "owner filled in");
        assert!(tmp.path().join("src/client/Kakusei/PerfTips.luau").is_file());
        let installed = out.project.installed.unwrap();
        assert!(installed.up_to_date);
        assert_eq!(installed.files, library::FILES.len());

        // Installing again changes nothing.
        assert!(library::install(&dir, Owner::User(42)).unwrap().written.is_empty());

        // Your Config is kept; an edited library file is backed up, then replaced.
        std::fs::write(&config_path, config.replace("lowFps = 30", "lowFps = 45")).unwrap();
        let guard = tmp.path().join("src/server/Kakusei/RemoteGuard.luau");
        let edited = std::fs::read_to_string(&guard).unwrap() + "\n-- my change\n";
        std::fs::write(&guard, &edited).unwrap();
        assert_eq!(library::inspect(&dir).unwrap().installed.unwrap().edited, vec!["RemoteGuard.luau".to_string()]);
        let out = library::install(&dir, Owner::User(42)).unwrap();
        assert_eq!(out.written.len(), 1);
        assert_eq!(out.backed_up.len(), 1);
        assert!(std::fs::read_to_string(&config_path).unwrap().contains("lowFps = 45"), "Config kept");
        assert!(!std::fs::read_to_string(&guard).unwrap().contains("my change"), "library file replaced");

        // Undo puts the edited file back.
        library::undo_install(&out.written, out.backup_dir.as_deref()).unwrap();
        assert_eq!(std::fs::read_to_string(&guard).unwrap(), edited);

        assert_eq!(std::fs::read_to_string(&mine).unwrap(), "print('mine')", "your own scripts untouched");
    });
}

#[test]
fn a_new_app_version_with_the_same_luau_needs_no_update() {
    with_temp_data_dir(|| {
        let tmp = tempfile::tempdir().unwrap();
        let dir = rojo_project(tmp.path(), true);
        library::install(&dir, Owner::User(42)).unwrap();

        // Pretend every file was written by an older app release: same code, older version in the marker.
        let marked_by = format!("Kakusei library {}", crate::VERSION);
        for side in ["server", "client"] {
            for e in std::fs::read_dir(tmp.path().join("src").join(side).join("Kakusei")).unwrap() {
                let p = e.unwrap().path();
                let t = std::fs::read_to_string(&p).unwrap();
                assert!(t.contains(&marked_by), "{}", p.display());
                std::fs::write(&p, t.replace(&marked_by, "Kakusei library 0.0.1")).unwrap();
            }
        }
        let installed = library::inspect(&dir).unwrap().installed.unwrap();
        assert_eq!(installed.version, "0.0.1");
        assert!(installed.up_to_date, "the code is the same, so nothing to update");
        assert!(installed.edited.is_empty());
        assert!(library::install(&dir, Owner::User(42)).unwrap().written.is_empty(), "nothing rewritten");

        // Changed library code does need an update.
        let admins = tmp.path().join("src/server/Kakusei/Admins.luau");
        std::fs::write(&admins, library::with_marker("--!strict\n-- the older Admins module\nreturn {}\n", false)).unwrap();
        assert!(!library::inspect(&dir).unwrap().installed.unwrap().up_to_date);
    });
}

#[test]
fn undoing_an_update_puts_the_previous_version_back() {
    with_temp_data_dir(|| {
        let tmp = tempfile::tempdir().unwrap();
        let dir = rojo_project(tmp.path(), true);
        library::install(&dir, Owner::User(42)).unwrap();

        // An older version of a library file, never edited by the owner.
        let admins = tmp.path().join("src/server/Kakusei/Admins.luau");
        let older = library::with_marker("--!strict\n-- the older Admins module\nreturn {}\n", false);
        std::fs::write(&admins, &older).unwrap();
        assert!(library::inspect(&dir).unwrap().installed.unwrap().edited.is_empty(), "not an edit");

        let out = library::install(&dir, Owner::User(42)).unwrap();
        assert_eq!(out.written.len(), 1);
        assert!(out.backed_up.is_empty(), "backed_up lists only files the owner edited");

        library::undo_install(&out.written, out.backup_dir.as_deref()).unwrap();
        assert_eq!(std::fs::read_to_string(&admins).unwrap(), older, "the older version is back, not deleted");
        assert!(tmp.path().join("src/server/Kakusei/Start.server.luau").is_file(), "the rest of the library stays");
    });
}

#[test]
fn refuses_to_overwrite_files_it_did_not_write() {
    with_temp_data_dir(|| {
        let tmp = tempfile::tempdir().unwrap();
        let dir = rojo_project(tmp.path(), true);
        let theirs = tmp.path().join("src/server/Kakusei/SafeData.luau");
        std::fs::create_dir_all(theirs.parent().unwrap()).unwrap();
        std::fs::write(&theirs, "return {}").unwrap();
        let err = library::install(&dir, Owner::Unknown).unwrap_err();
        assert!(err.contains("Nothing was installed") && err.contains("SafeData.luau"), "{err}");
        assert_eq!(std::fs::read_dir(theirs.parent().unwrap()).unwrap().count(), 1, "nothing else written");
        assert_eq!(std::fs::read_to_string(&theirs).unwrap(), "return {}");
    });
}

#[test]
fn group_games_get_the_group_in_config() {
    with_temp_data_dir(|| {
        let tmp = tempfile::tempdir().unwrap();
        let dir = rojo_project(tmp.path(), false);
        let out = library::install(&dir, Owner::Group(777)).unwrap();
        assert!(out.skipped_client);
        let config = std::fs::read_to_string(tmp.path().join("src/server/Kakusei/Config.luau")).unwrap();
        assert!(config.contains("groupId = 777,") && config.contains("groupMinRank = 255,"));
        assert!(config.contains("ownerUserId = 0,"));
    });
}

#[test]
fn uninstall_saves_config_and_edits_then_cleans_up() {
    with_temp_data_dir(|| {
        let tmp = tempfile::tempdir().unwrap();
        let dir = rojo_project(tmp.path(), true);
        library::install(&dir, Owner::User(1)).unwrap();
        let out = library::uninstall(&dir).unwrap();
        assert_eq!(out.removed.len(), library::FILES.len());
        assert_eq!(out.backed_up.len(), 1, "Config saved");
        assert!(std::path::Path::new(&out.backup_dir.unwrap()).join("manifest.json").is_file());
        assert!(!tmp.path().join("src/server/Kakusei").exists(), "empty folder removed");
        assert!(tmp.path().join("src/server").exists());
        assert!(out.project.installed.is_none());
    });
}

#[test]
fn library_actions_are_logged_and_undoable() {
    with_game("http://127.0.0.1:9", None, || {
        let tmp = tempfile::tempdir().unwrap();
        let dir = rojo_project(tmp.path(), true);
        assert!(install_library().unwrap_err().contains("Rojo project"));
        let st = choose_project(&dir).unwrap();
        assert!(st.rojo.as_ref().unwrap().installed.is_none());
        let a = install_library().unwrap();
        assert!(a.message.starts_with("Installed the Kakusei library"), "{}", a.message);
        let change = a.change.unwrap();
        assert!(a.status.rojo.unwrap().installed.unwrap().up_to_date);
        assert!(install_library().unwrap().change.is_none(), "nothing to do");
        crate::changes::undo(&change.id).unwrap();
        assert!(!tmp.path().join("src/server/Kakusei").exists(), "undo removed it");
        assert!(uninstall_library().unwrap().change.is_none());
    });
}

// ---------------------------------------------------------------- Luau

#[test]
fn library_compiles_and_its_luau_tests_pass() {
    use mlua::{Compiler, Lua, Table};
    for f in library::FILES {
        if let Err(e) = Compiler::new().compile(f.text) {
            panic!("{} doesn't compile: {e}", f.name);
        }
    }
    let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("roblox-lib");
    let lua = Lua::new();
    let g = lua.globals();
    let r = root.clone();
    g.set("readfile", lua.create_function(move |_, p: String| std::fs::read_to_string(r.join(p)).map_err(mlua::Error::external)).unwrap()).unwrap();
    g.set(
        "loadchunk",
        lua.create_function(|lua, (src, name, env): (String, String, Table)| lua.load(src).set_name(name).set_environment(env).into_function()).unwrap(),
    )
    .unwrap();
    let output = Arc::new(Mutex::new(String::new()));
    let out = output.clone();
    g.set(
        "print",
        lua.create_function(move |_, args: mlua::MultiValue| {
            let line: Vec<String> = args.iter().map(|v| v.to_string().unwrap_or_default()).collect();
            out.lock().unwrap().push_str(&(line.join("\t") + "\n"));
            Ok(())
        })
        .unwrap(),
    )
    .unwrap();
    let spec = std::fs::read_to_string(root.join("tests/spec.luau")).unwrap();
    let result = lua.load(spec).set_name("tests/spec.luau").exec();
    let printed = output.lock().unwrap().clone();
    if let Err(e) = result {
        panic!("{printed}{e}");
    }
    assert!(printed.contains(" passed, 0 failed"), "{printed}");
}
