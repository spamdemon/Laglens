//! Talking to Roblox: the public web APIs (game stats, user names) and Open
//! Cloud (bans, data stores, messages to live servers, memory stores), with
//! the owner's API key.
//!
//! Every request is built from parsed numbers and URL-encoded path segments,
//! never from text pasted into a URL, and errors come back as plain English
//! that says which permission the key is missing.

use std::time::Duration;

use reqwest::{Method, StatusCode, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const APIS: &str = "https://apis.roblox.com";
pub const GAMES: &str = "https://games.roblox.com";
pub const USERS: &str = "https://users.roblox.com";

/// MessagingService topics the Kakusei library listens to.
pub const TOPIC_ANNOUNCE: &str = "KakuseiAnnounce";
pub const TOPIC_KICK: &str = "KakuseiKick";
/// MemoryStore sorted map each live server reports its stats to.
pub const SERVERS_MAP: &str = "KakuseiServers";
/// Roblox's limit for one message.
pub const MAX_MESSAGE_BYTES: usize = 1024;

/// What the key is used for, to say which permission is missing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Feature {
    Bans,
    PlayerData,
    LiveServers,
    Messages,
    Restart,
}

impl Feature {
    /// Where to turn it on, in Creator Dashboard terms.
    pub fn permission(self) -> &'static str {
        match self {
            Feature::Bans => "User Restrictions: read and write (universe.user-restriction)",
            Feature::PlayerData => "Data Stores: list data stores, list, read and update entries (universe-datastores)",
            Feature::LiveServers => "Memory Store: read sorted maps (memory-store.sorted-map)",
            Feature::Messages => "Messaging Service: publish (universe-messaging-service)",
            Feature::Restart => "Universe: write (universe)",
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum CloudError {
    /// Roblox didn't accept the key at all.
    BadKey,
    /// The key works but can't do this (or not for this game).
    Denied { feature: Feature, roblox: String },
    NotFound(String),
    /// Someone else changed it since it was read.
    Conflict,
    RateLimited,
    Other(String),
}

impl std::fmt::Display for CloudError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            CloudError::BadKey => write!(
                f,
                "Roblox didn't accept the API key. Check it was copied completely and hasn't expired, or make a new one in Creator Dashboard → Open Cloud → API Keys."
            ),
            CloudError::Denied { feature, roblox } => {
                let ip = roblox.to_ascii_lowercase().contains("ip");
                write!(
                    f,
                    "The API key isn't allowed to do this{}. In Creator Dashboard → Open Cloud → API Keys, edit the key: add your game under {}.{}",
                    if roblox.is_empty() { String::new() } else { format!(" (Roblox said: {roblox})") },
                    feature.permission(),
                    if ip { " Also check \"Accepted IP Addresses\": add 0.0.0.0/0, or this PC's address." } else { "" }
                )
            }
            CloudError::NotFound(what) => write!(f, "{what}"),
            CloudError::Conflict => write!(f, "It changed since you opened it (maybe the game saved it). Reload it and try again."),
            CloudError::RateLimited => write!(f, "Roblox says too many requests. Wait a minute and try again."),
            CloudError::Other(m) => write!(f, "{m}"),
        }
    }
}

impl From<CloudError> for String {
    fn from(e: CloudError) -> String {
        e.to_string()
    }
}

/// Base addresses; tests point all three at a local stand-in.
#[derive(Debug, Clone)]
pub struct Bases {
    pub apis: String,
    pub games: String,
    pub users: String,
}

impl Default for Bases {
    fn default() -> Self {
        Bases { apis: APIS.into(), games: GAMES.into(), users: USERS.into() }
    }
}

impl Bases {
    pub fn all(base: &str) -> Bases {
        Bases { apis: base.into(), games: base.into(), users: base.into() }
    }
}

pub struct Cloud {
    http: reqwest::Client,
    bases: Bases,
    key: Option<String>,
    pub universe: u64,
}

// ---------------------------------------------------------------- wire types

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GameInfo {
    pub universe_id: u64,
    pub root_place_id: u64,
    pub name: String,
    pub description: String,
    pub creator_id: u64,
    pub creator_name: String,
    /// "User" or "Group".
    pub creator_type: String,
    pub playing: u64,
    pub visits: u64,
    pub max_players: u64,
    pub favorites: u64,
    pub created: String,
    pub updated: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UserRef {
    pub id: u64,
    pub name: String,
    pub display_name: String,
}

/// A ban (Roblox calls it a game join restriction).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Restriction {
    pub active: bool,
    pub start_time: Option<String>,
    /// None = permanent.
    pub duration_secs: Option<u64>,
    pub display_reason: String,
    pub private_reason: String,
    pub exclude_alt_accounts: bool,
    /// Banned from a parent experience rather than this one directly.
    pub inherited: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BanEntry {
    pub user_id: u64,
    pub updated: Option<String>,
    pub restriction: Restriction,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub data_store: String,
    pub id: String,
    pub value: Value,
    pub etag: Option<String>,
    pub revision_id: Option<String>,
    pub updated: Option<String>,
    /// User ids the game attached to the entry (SetAsync's userIds).
    pub users: Vec<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LiveServer {
    pub job_id: String,
    pub players: u64,
    pub max_players: u64,
    /// How smoothly the server itself runs (60 is perfect).
    pub server_fps: Option<f64>,
    pub avg_ping_ms: Option<f64>,
    /// Average frame rate players report (from the library's PerfTips).
    pub avg_client_fps: Option<f64>,
    pub uptime_secs: Option<u64>,
    pub place_version: Option<u64>,
}

// ---------------------------------------------------------------- helpers

/// The first list in an Open Cloud list reply, whatever its field is called.
pub(crate) fn first_list(v: &Value) -> Vec<Value> {
    if let Some(a) = v.as_array() {
        return a.clone();
    }
    v.as_object()
        .and_then(|o| o.iter().find(|(k, x)| x.is_array() && k.as_str() != "details").map(|(_, x)| x.as_array().cloned().unwrap_or_default()))
        .unwrap_or_default()
}

fn next_page(v: &Value) -> Option<String> {
    v.get("nextPageToken").and_then(Value::as_str).filter(|t| !t.is_empty()).map(str::to_string)
}

/// "86400s" / "1.5s" → seconds.
pub(crate) fn parse_duration(v: &Value) -> Option<u64> {
    let s = v.as_str()?.trim().strip_suffix('s')?;
    let secs: f64 = s.parse().ok()?;
    (secs.is_finite() && secs >= 0.0).then_some(secs.round() as u64)
}

/// "users/123" → 123.
fn user_from_path(v: &Value) -> Option<u64> {
    v.as_str()?.rsplit('/').next()?.parse().ok()
}

fn str_of(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or_default().to_string()
}

fn u64_of(v: &Value, k: &str) -> u64 {
    v.get(k).and_then(Value::as_u64).unwrap_or(0)
}

pub(crate) fn restriction_from(v: &Value) -> Restriction {
    let r = v.get("gameJoinRestriction").unwrap_or(&Value::Null);
    Restriction {
        active: r.get("active").and_then(Value::as_bool).unwrap_or(false),
        start_time: r.get("startTime").and_then(Value::as_str).map(str::to_string),
        duration_secs: r.get("duration").and_then(parse_duration),
        display_reason: str_of(r, "displayReason"),
        private_reason: str_of(r, "privateReason"),
        exclude_alt_accounts: r.get("excludeAltAccounts").and_then(Value::as_bool).unwrap_or(false),
        inherited: r.get("inherited").and_then(Value::as_bool).unwrap_or(false),
    }
}

/// The body Open Cloud wants to set a restriction.
pub(crate) fn restriction_body(r: &Restriction) -> Value {
    let mut g = json!({ "active": r.active });
    if r.active {
        g["displayReason"] = json!(r.display_reason);
        g["privateReason"] = json!(r.private_reason);
        g["excludeAltAccounts"] = json!(r.exclude_alt_accounts);
        if let Some(d) = r.duration_secs {
            g["duration"] = json!(format!("{d}s"));
        }
    }
    json!({ "gameJoinRestriction": g })
}

/// A live-server item from the memory store (its value may arrive as JSON or
/// as a JSON string).
pub(crate) fn live_server_from(item: &Value) -> Option<LiveServer> {
    let raw = item.get("value")?;
    let parsed;
    let v = match raw {
        Value::String(s) => {
            parsed = serde_json::from_str::<Value>(s).ok()?;
            &parsed
        }
        other => other,
    };
    let num = |k: &str| v.get(k).and_then(Value::as_f64).filter(|x| x.is_finite() && *x >= 0.0);
    let job_id = v.get("jobId").and_then(Value::as_str).map(str::to_string).or_else(|| item.get("id").and_then(Value::as_str).map(str::to_string))?;
    Some(LiveServer {
        job_id,
        players: num("players").unwrap_or(0.0) as u64,
        max_players: num("maxPlayers").unwrap_or(0.0) as u64,
        server_fps: num("serverFps"),
        avg_ping_ms: num("avgPingMs"),
        avg_client_fps: num("avgClientFps"),
        uptime_secs: num("uptime").map(|x| x as u64),
        place_version: num("placeVersion").map(|x| x as u64),
    })
}

fn roblox_message(body: &str) -> String {
    let v: Value = serde_json::from_str(body).unwrap_or(Value::Null);
    let m = v
        .get("message")
        .and_then(Value::as_str)
        .or_else(|| v.get("errors").and_then(|e| e.get(0)).and_then(|e| e.get("message")).and_then(Value::as_str))
        .or_else(|| v.get("error").and_then(Value::as_str))
        .unwrap_or("");
    m.chars().take(300).collect()
}

fn status_error(status: StatusCode, body: &str, feature: Option<Feature>, what: &str) -> CloudError {
    let msg = roblox_message(body);
    match status.as_u16() {
        401 => CloudError::BadKey,
        403 => match feature {
            Some(feature) => CloudError::Denied { feature, roblox: msg },
            None => CloudError::Other(format!("Roblox refused: {msg}")),
        },
        404 => CloudError::NotFound(format!("Roblox couldn't find {what}.")),
        409 | 412 => CloudError::Conflict,
        429 => CloudError::RateLimited,
        500..=599 => CloudError::Other("Roblox is having problems right now. Try again in a few minutes.".into()),
        code => CloudError::Other(format!("Roblox answered {code}{}", if msg.is_empty() { String::new() } else { format!(": {msg}") })),
    }
}

// ---------------------------------------------------------------- client

impl Cloud {
    pub fn new(key: Option<String>, universe: u64) -> Result<Cloud, String> {
        Cloud::with_bases(Bases::default(), key, universe)
    }

    pub fn with_bases(bases: Bases, key: Option<String>, universe: u64) -> Result<Cloud, String> {
        crate::assistant::ensure_tls();
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .user_agent(concat!("Kakusei/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|e| format!("Couldn't start the web client: {e}"))?;
        Ok(Cloud { http, bases, key: key.map(|k| k.trim().to_string()).filter(|k| !k.is_empty()), universe })
    }

    fn url(base: &str, segments: &[&str]) -> Result<Url, CloudError> {
        let mut url = Url::parse(base).map_err(|e| CloudError::Other(e.to_string()))?;
        {
            let mut p = url.path_segments_mut().map_err(|_| CloudError::Other("bad base address".into()))?;
            p.pop_if_empty();
            for s in segments {
                p.push(s);
            }
        }
        Ok(url)
    }

    /// `/cloud/v2/universes/{id}/...`
    fn v2(&self, rest: &[&str]) -> Result<Url, CloudError> {
        let u = self.universe.to_string();
        let mut segs = vec!["cloud", "v2", "universes", u.as_str()];
        segs.extend_from_slice(rest);
        Cloud::url(&self.bases.apis, &segs)
    }

    async fn send(&self, method: Method, url: Url, body: Option<Value>, feature: Option<Feature>, what: &str) -> Result<Value, CloudError> {
        let mut req = self.http.request(method, url);
        if let Some(f) = feature {
            let key = self.key.as_deref().ok_or_else(|| CloudError::Other(format!("Add a Roblox API key first (it needs {}).", f.permission())))?;
            req = req.header("x-api-key", key);
        }
        if let Some(b) = body {
            req = req.json(&b);
        }
        let resp = req.send().await.map_err(|e| {
            CloudError::Other(if e.is_timeout() {
                "Roblox took too long to answer. Check your internet connection and try again.".into()
            } else {
                "Couldn't reach Roblox. Check your internet connection.".into()
            })
        })?;
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            return Err(status_error(status, &text, feature, what));
        }
        if text.trim().is_empty() {
            return Ok(Value::Null);
        }
        serde_json::from_str(&text).map_err(|_| CloudError::Other("Roblox sent an answer Kakusei couldn't read.".into()))
    }

    // ------------------------------------------------------------ public APIs

    /// The game (universe) a place belongs to.
    pub async fn universe_of_place(&self, place_id: u64) -> Result<u64, CloudError> {
        let url = Cloud::url(&self.bases.apis, &["universes", "v1", "places", &place_id.to_string(), "universe"])?;
        let v = self.send(Method::GET, url, None, None, "that game").await?;
        v.get("universeId").and_then(Value::as_u64).ok_or_else(|| CloudError::NotFound("Roblox couldn't find that game.".into()))
    }

    pub async fn game_info(&self) -> Result<GameInfo, CloudError> {
        let mut url = Cloud::url(&self.bases.games, &["v1", "games"])?;
        url.query_pairs_mut().append_pair("universeIds", &self.universe.to_string());
        let v = self.send(Method::GET, url, None, None, "the game").await?;
        let g = first_list(&v).into_iter().next().ok_or_else(|| CloudError::NotFound("Roblox couldn't find that game.".into()))?;
        let creator = g.get("creator").cloned().unwrap_or(Value::Null);
        Ok(GameInfo {
            universe_id: u64_of(&g, "id"),
            root_place_id: u64_of(&g, "rootPlaceId"),
            name: str_of(&g, "name"),
            description: str_of(&g, "description").chars().take(1000).collect(),
            creator_id: u64_of(&creator, "id"),
            creator_name: str_of(&creator, "name"),
            creator_type: str_of(&creator, "type"),
            playing: u64_of(&g, "playing"),
            visits: u64_of(&g, "visits"),
            max_players: u64_of(&g, "maxPlayers"),
            favorites: u64_of(&g, "favoritedCount"),
            created: str_of(&g, "created"),
            updated: str_of(&g, "updated"),
        })
    }

    fn user_ref(v: &Value) -> Option<UserRef> {
        Some(UserRef { id: v.get("id")?.as_u64()?, name: str_of(v, "name"), display_name: str_of(v, "displayName") })
    }

    pub async fn user_by_name(&self, name: &str) -> Result<UserRef, CloudError> {
        let url = Cloud::url(&self.bases.users, &["v1", "usernames", "users"])?;
        let v = self.send(Method::POST, url, Some(json!({ "usernames": [name], "excludeBannedUsers": false })), None, "that player").await?;
        first_list(&v).iter().find_map(Cloud::user_ref).ok_or_else(|| CloudError::NotFound(format!("There's no Roblox player called \"{name}\".")))
    }

    pub async fn users_by_id(&self, ids: &[u64]) -> Result<Vec<UserRef>, CloudError> {
        if ids.is_empty() {
            return Ok(vec![]);
        }
        let url = Cloud::url(&self.bases.users, &["v1", "users"])?;
        let v = self.send(Method::POST, url, Some(json!({ "userIds": ids, "excludeBannedUsers": false })), None, "those players").await?;
        Ok(first_list(&v).iter().filter_map(Cloud::user_ref).collect())
    }

    // ------------------------------------------------------------ bans

    pub async fn bans(&self) -> Result<Vec<BanEntry>, CloudError> {
        let mut out = Vec::new();
        let mut token: Option<String> = None;
        for _ in 0..10 {
            let mut url = self.v2(&["user-restrictions"])?;
            url.query_pairs_mut().append_pair("maxPageSize", "100");
            if let Some(t) = &token {
                url.query_pairs_mut().append_pair("pageToken", t);
            }
            let v = self.send(Method::GET, url, None, Some(Feature::Bans), "the ban list").await?;
            for item in first_list(&v) {
                let Some(user_id) = item.get("user").and_then(user_from_path) else { continue };
                let restriction = restriction_from(&item);
                if restriction.active {
                    out.push(BanEntry { user_id, updated: item.get("updateTime").and_then(Value::as_str).map(str::to_string), restriction });
                }
            }
            token = next_page(&v);
            if token.is_none() {
                break;
            }
        }
        Ok(out)
    }

    /// The player's ban in this game, if any.
    pub async fn restriction(&self, user_id: u64) -> Result<Option<Restriction>, CloudError> {
        let url = self.v2(&["user-restrictions", &user_id.to_string()])?;
        match self.send(Method::GET, url, None, Some(Feature::Bans), "that player's ban").await {
            Ok(v) => Ok(Some(restriction_from(&v)).filter(|r| r.active)),
            Err(CloudError::NotFound(_)) => Ok(None),
            Err(e) => Err(e),
        }
    }

    pub async fn set_restriction(&self, user_id: u64, r: &Restriction) -> Result<(), CloudError> {
        let mut url = self.v2(&["user-restrictions", &user_id.to_string()])?;
        url.query_pairs_mut().append_pair("updateMask", "gameJoinRestriction");
        self.send(Method::PATCH, url, Some(restriction_body(r)), Some(Feature::Bans), "that player").await.map(|_| ())
    }

    // ------------------------------------------------------------ data stores

    pub async fn data_stores(&self) -> Result<Vec<String>, CloudError> {
        let mut out = Vec::new();
        let mut token: Option<String> = None;
        for _ in 0..5 {
            let mut url = self.v2(&["data-stores"])?;
            url.query_pairs_mut().append_pair("maxPageSize", "100");
            if let Some(t) = &token {
                url.query_pairs_mut().append_pair("pageToken", t);
            }
            let v = self.send(Method::GET, url, None, Some(Feature::PlayerData), "the data stores").await?;
            out.extend(first_list(&v).iter().map(|d| str_of(d, "id")).filter(|s| !s.is_empty()));
            token = next_page(&v);
            if token.is_none() {
                break;
            }
        }
        Ok(out)
    }

    /// Entry keys in a data store that start with `prefix` (first ~500 looked at).
    pub async fn entries(&self, store: &str, prefix: &str) -> Result<(Vec<String>, bool), CloudError> {
        let mut out = Vec::new();
        let mut token: Option<String> = None;
        let mut more = false;
        for _ in 0..5 {
            let mut url = self.v2(&["data-stores", store, "entries"])?;
            url.query_pairs_mut().append_pair("maxPageSize", "100");
            if let Some(t) = &token {
                url.query_pairs_mut().append_pair("pageToken", t);
            }
            let v = self.send(Method::GET, url, None, Some(Feature::PlayerData), "that data store").await?;
            out.extend(first_list(&v).iter().map(|e| str_of(e, "id")).filter(|id| !id.is_empty() && id.starts_with(prefix)));
            token = next_page(&v);
            more = token.is_some();
            if !more || out.len() >= 200 {
                break;
            }
        }
        Ok((out, more))
    }

    pub async fn entry(&self, store: &str, id: &str) -> Result<Entry, CloudError> {
        let url = self.v2(&["data-stores", store, "entries", id])?;
        let v = self.send(Method::GET, url, None, Some(Feature::PlayerData), &format!("\"{id}\" in {store}")).await?;
        Ok(Entry {
            data_store: store.to_string(),
            id: id.to_string(),
            value: v.get("value").cloned().unwrap_or(Value::Null),
            etag: v.get("etag").and_then(Value::as_str).map(str::to_string),
            revision_id: v.get("revisionId").and_then(Value::as_str).map(str::to_string),
            updated: v.get("revisionCreateTime").or_else(|| v.get("createTime")).and_then(Value::as_str).map(str::to_string),
            users: v.get("users").and_then(Value::as_array).map(|a| a.iter().filter_map(user_from_path).collect()).unwrap_or_default(),
        })
    }

    /// Replaces an entry's value. With `etag`, Roblox refuses if it changed since.
    pub async fn set_entry(&self, store: &str, id: &str, value: &Value, etag: Option<&str>) -> Result<Entry, CloudError> {
        let url = self.v2(&["data-stores", store, "entries", id])?;
        let mut body = json!({ "value": value });
        if let Some(e) = etag {
            body["etag"] = json!(e);
        }
        self.send(Method::PATCH, url, Some(body), Some(Feature::PlayerData), &format!("\"{id}\" in {store}")).await?;
        self.entry(store, id).await
    }

    // ------------------------------------------------------------ live servers

    pub async fn publish(&self, topic: &str, message: &str) -> Result<(), CloudError> {
        if message.len() > MAX_MESSAGE_BYTES {
            return Err(CloudError::Other("That message is too long for Roblox (1 KB at most).".into()));
        }
        let seg = format!("{}:publishMessage", self.universe);
        let url = Cloud::url(&self.bases.apis, &["cloud", "v2", "universes", &seg])?;
        self.send(Method::POST, url, Some(json!({ "topic": topic, "message": message })), Some(Feature::Messages), "the game").await.map(|_| ())
    }

    pub async fn live_servers(&self) -> Result<Vec<LiveServer>, CloudError> {
        let mut url = self.v2(&["memory-store", "sorted-maps", SERVERS_MAP, "items"])?;
        url.query_pairs_mut().append_pair("maxPageSize", "100");
        match self.send(Method::GET, url, None, Some(Feature::LiveServers), "the live servers").await {
            Ok(v) => Ok(first_list(&v).iter().filter_map(live_server_from).collect()),
            // No server has reported yet.
            Err(CloudError::NotFound(_)) => Ok(vec![]),
            Err(e) => Err(e),
        }
    }

    /// Restarts servers still running an older version of the game.
    pub async fn restart_servers(&self) -> Result<(), CloudError> {
        let seg = format!("{}:restartServers", self.universe);
        let url = Cloud::url(&self.bases.apis, &["cloud", "v2", "universes", &seg])?;
        self.send(Method::POST, url, Some(json!({})), Some(Feature::Restart), "the game").await.map(|_| ())
    }
}
