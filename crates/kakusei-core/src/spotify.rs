//! Spotify, through the user's own Spotify app: their playlists, search, new
//! playlists and adding songs, and controlling what Spotify plays (Spotify
//! plays it; Kakusei never downloads or records anything from Spotify, which
//! its terms don't allow).
//!
//! Spotify only lets an app in "development" (personal) mode be used by the
//! person who made it and a few people they add, so each user makes their own
//! free app at developer.spotify.com and gives Kakusei its Client ID. Signing
//! in is Spotify's own page in the browser (PKCE: no app secret), answered on
//! `http://127.0.0.1:43821/callback`, which only this PC can reach. The
//! sign-in that lets Kakusei stay connected (the refresh token) is kept with
//! `secret.rs` (DPAPI) and never logged or shown; Disconnect deletes it.
//!
//! Spotify moved some addresses in 2026 (a playlist's songs are `/items`, not
//! `/tracks`; new playlists go to `/me/playlists`). Kakusei tries the new
//! address first and the old one when Spotify says it isn't there.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::changes::{data_dir, now_unix};

pub const REDIRECT_PORT: u16 = 43821;
pub const SCOPES: &str = "playlist-read-private playlist-read-collaborative playlist-modify-private playlist-modify-public user-read-playback-state user-modify-playback-state user-read-currently-playing";
const SECRET: &str = "spotify-refresh";
/// How long Kakusei waits for the browser sign-in.
const SIGN_IN_WAIT: Duration = Duration::from_secs(300);

pub fn redirect_uri() -> String {
    format!("http://127.0.0.1:{REDIRECT_PORT}/callback")
}

#[derive(Debug, Clone)]
struct Bases {
    accounts: String,
    api: String,
}

#[cfg(not(test))]
fn bases() -> Bases {
    Bases { accounts: "https://accounts.spotify.com".into(), api: "https://api.spotify.com/v1".into() }
}

/// Tests point Spotify at a local stand-in.
#[cfg(test)]
fn bases() -> Bases {
    let b = std::env::var("KAKUSEI_SPOTIFY_BASE").unwrap_or_else(|_| "http://127.0.0.1:9".into());
    Bases { accounts: b.clone(), api: format!("{b}/v1") }
}

// ---------------------------------------------------------------- settings

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Config {
    client_id: String,
    /// The Spotify account's name, as Spotify gave it at sign-in.
    user: Option<String>,
    user_id: Option<String>,
    connected_at: u64,
}

fn config_path() -> std::path::PathBuf {
    data_dir().join("spotify").join("config.json")
}

fn read_config() -> Config {
    std::fs::read(config_path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn write_config(c: &Config) -> Result<(), String> {
    let p = config_path();
    std::fs::create_dir_all(p.parent().unwrap()).map_err(|e| format!("Couldn't save the Spotify settings: {e}"))?;
    std::fs::write(&p, serde_json::to_vec_pretty(c).map_err(|e| e.to_string())?).map_err(|e| format!("Couldn't save the Spotify settings: {e}"))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyStatus {
    /// The user's own Spotify app's Client ID (not a secret).
    pub client_id: Option<String>,
    pub connected: bool,
    pub user: Option<String>,
    pub connected_at: u64,
    /// The address to put in the Spotify app's Redirect URIs.
    pub redirect_uri: String,
}

pub fn status() -> SpotifyStatus {
    let c = read_config();
    let connected = !c.client_id.is_empty() && crate::secret::load(SECRET).is_some();
    SpotifyStatus {
        client_id: (!c.client_id.is_empty()).then(|| c.client_id.clone()),
        connected,
        user: if connected { c.user } else { None },
        connected_at: if connected { c.connected_at } else { 0 },
        redirect_uri: redirect_uri(),
    }
}

/// A Spotify Client ID: 32 letters and digits (Spotify's are hex).
pub fn check_client_id(id: &str) -> Result<String, String> {
    let id = id.trim();
    if id.len() == 32 && id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        Ok(id.to_ascii_lowercase())
    } else {
        Err("That doesn't look like a Client ID: it's 32 letters and numbers, on your Spotify app's Settings page.".into())
    }
}

/// Saves the Client ID of the user's own Spotify app. A different one signs out.
pub fn set_client_id(id: &str) -> Result<SpotifyStatus, String> {
    let id = check_client_id(id)?;
    let mut c = read_config();
    if c.client_id != id {
        let _ = crate::secret::delete(SECRET);
        clear_token();
        c = Config { client_id: id, ..Default::default() };
        write_config(&c)?;
    }
    Ok(status())
}

/// Signs Kakusei out of Spotify on this PC: the saved sign-in is deleted.
/// (The user can also remove Kakusei's access in their Spotify account.)
pub fn disconnect() -> Result<SpotifyStatus, String> {
    crate::secret::delete(SECRET)?;
    clear_token();
    let mut c = read_config();
    c.user = None;
    c.user_id = None;
    c.connected_at = 0;
    write_config(&c)?;
    Ok(status())
}

// ---------------------------------------------------------------- signing in

pub(crate) struct Pkce {
    pub verifier: String,
    pub challenge: String,
    pub state: String,
}

fn random_text(n: usize) -> String {
    // 64 characters, so each random byte picks one evenly.
    const CHARS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut buf = vec![0u8; n];
    ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut buf).expect("random bytes");
    buf.iter().map(|b| CHARS[(*b as usize) % 64] as char).collect()
}

pub(crate) fn challenge_of(verifier: &str) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

pub(crate) fn pkce() -> Pkce {
    let verifier = random_text(64);
    Pkce { challenge: challenge_of(&verifier), verifier, state: random_text(24) }
}

/// `s` for a URL's query: letters, digits and `-._~` as they are, the rest %XX.
fn enc(s: &str) -> String {
    s.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

fn dec(s: &str) -> String {
    let b = s.as_bytes();
    let hex = |c: u8| (c as char).to_digit(16).map(|d| d as u8);
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match (b[i], b.get(i + 1).copied().and_then(hex), b.get(i + 2).copied().and_then(hex)) {
            (b'%', Some(h), Some(l)) => {
                out.push(h << 4 | l);
                i += 3;
                continue;
            }
            (b'+', _, _) => out.push(b' '),
            (c, _, _) => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub(crate) fn authorize_url(client_id: &str, p: &Pkce) -> String {
    format!(
        "https://accounts.spotify.com/authorize?client_id={}&response_type=code&redirect_uri={}&code_challenge_method=S256&code_challenge={}&state={}&scope={}",
        enc(client_id),
        enc(&redirect_uri()),
        enc(&p.challenge),
        enc(&p.state),
        enc(SCOPES)
    )
}

/// What the browser brought back to the callback.
#[derive(Debug, PartialEq)]
pub(crate) enum Callback {
    Code(String),
    Refused(String),
    /// Not the callback (a browser asking for an icon, say).
    Other,
}

pub(crate) fn parse_callback(request_line: &str, state: &str) -> Result<Callback, String> {
    let mut parts = request_line.split_whitespace();
    let (Some("GET"), Some(target)) = (parts.next(), parts.next()) else { return Ok(Callback::Other) };
    let Some(query) = target.strip_prefix("/callback?") else { return Ok(Callback::Other) };
    let mut code = None;
    let mut error = None;
    let mut got_state = None;
    for pair in query.split('&') {
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        match k {
            "code" => code = Some(dec(v)),
            "error" => error = Some(dec(v)),
            "state" => got_state = Some(dec(v)),
            _ => {}
        }
    }
    if got_state.as_deref() != Some(state) {
        return Err("That sign-in didn't come from this Kakusei. Press Connect to try again.".into());
    }
    if let Some(e) = error {
        return Ok(Callback::Refused(if e == "access_denied" { "You chose not to let Kakusei in on Spotify's page.".into() } else { format!("Spotify said: {e}") }));
    }
    code.filter(|c| !c.is_empty()).map(Callback::Code).ok_or_else(|| "Spotify didn't send a sign-in code.".into())
}

const PAGE_OK: &str = "<!doctype html><meta charset=utf-8><title>Kakusei</title><body style=\"font-family:system-ui;background:#0a0d13;color:#e7ecf3;display:grid;place-items:center;height:90vh\"><div><h1>Kakusei is connected to Spotify</h1><p>You can close this tab and go back to Kakusei.</p></div>";
const PAGE_NO: &str = "<!doctype html><meta charset=utf-8><title>Kakusei</title><body style=\"font-family:system-ui;background:#0a0d13;color:#e7ecf3;display:grid;place-items:center;height:90vh\"><div><h1>Kakusei isn't connected</h1><p>Go back to Kakusei to see why, and try again.</p></div>";

fn answer(s: &mut TcpStream, status: &str, body: &str) {
    let _ = write!(s, "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\n\r\n{body}", body.len());
    let _ = s.flush();
}

/// Waits for the browser to come back with a sign-in code.
pub(crate) fn wait_for_code(listener: &TcpListener, state: &str, wait: Duration) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let until = Instant::now() + wait;
    while Instant::now() < until {
        match listener.accept() {
            Ok((mut s, _)) => {
                let _ = s.set_nonblocking(false);
                let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
                let mut buf = vec![0u8; 8192];
                let mut n = 0;
                while n < buf.len() {
                    match s.read(&mut buf[n..]) {
                        Ok(0) => break,
                        Ok(k) => {
                            n += k;
                            if buf[..n].windows(4).any(|w| w == b"\r\n\r\n") {
                                break;
                            }
                        }
                        Err(_) => break,
                    }
                }
                let head = String::from_utf8_lossy(&buf[..n]);
                let line = head.lines().next().unwrap_or("");
                match parse_callback(line, state) {
                    Ok(Callback::Code(c)) => {
                        answer(&mut s, "200 OK", PAGE_OK);
                        return Ok(c);
                    }
                    Ok(Callback::Refused(why)) => {
                        answer(&mut s, "200 OK", PAGE_NO);
                        return Err(why);
                    }
                    Ok(Callback::Other) => answer(&mut s, "404 Not Found", ""),
                    Err(e) => {
                        answer(&mut s, "400 Bad Request", PAGE_NO);
                        return Err(e);
                    }
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(100)),
            Err(e) => return Err(format!("Couldn't wait for Spotify: {e}")),
        }
    }
    Err("Spotify's sign-in wasn't finished in 5 minutes. Press Connect to try again.".into())
}

/// Signs in: opens Spotify's page in the browser (with `open`) and waits for
/// the answer. Blocks for up to five minutes.
pub fn connect(open: impl FnOnce(&str) -> Result<(), String>) -> Result<SpotifyStatus, String> {
    let c = read_config();
    if c.client_id.is_empty() {
        return Err("Add your Spotify app's Client ID first.".into());
    }
    let listener = TcpListener::bind(("127.0.0.1", REDIRECT_PORT)).map_err(|_| {
        format!("Kakusei couldn't listen on 127.0.0.1:{REDIRECT_PORT} for Spotify's answer: another program is using it, or a sign-in is already waiting. Close it and try again.")
    })?;
    let p = pkce();
    open(&authorize_url(&c.client_id, &p))?;
    let code = wait_for_code(&listener, &p.state, SIGN_IN_WAIT)?;
    drop(listener);
    finish_sign_in(&c.client_id, &code, &p.verifier)
}

fn finish_sign_in(client_id: &str, code: &str, verifier: &str) -> Result<SpotifyStatus, String> {
    let form = vec![
        ("grant_type", "authorization_code".to_string()),
        ("code", code.to_string()),
        ("redirect_uri", redirect_uri()),
        ("client_id", client_id.to_string()),
        ("code_verifier", verifier.to_string()),
    ];
    let t = token_request(form)?;
    let refresh = t.refresh.ok_or("Spotify didn't send a sign-in Kakusei can keep. Try again.")?;
    crate::secret::save(SECRET, &refresh)?;
    set_token(t.access, t.expires_in);
    let me = api(Method::Get, "/me", None).ok();
    let mut c = read_config();
    c.user = me.as_ref().and_then(|m| m["display_name"].as_str().or(m["id"].as_str())).map(str::to_string);
    c.user_id = me.as_ref().and_then(|m| m["id"].as_str()).map(str::to_string);
    c.connected_at = now_unix();
    write_config(&c)?;
    Ok(status())
}

// ---------------------------------------------------------------- talking to Spotify

struct Token {
    access: String,
    until: Instant,
}

static TOKEN: Mutex<Option<Token>> = Mutex::new(None);

fn set_token(access: String, expires_in: u64) {
    if let Ok(mut t) = TOKEN.lock() {
        *t = Some(Token { access, until: Instant::now() + Duration::from_secs(expires_in.clamp(60, 7200)) });
    }
}

fn clear_token() {
    if let Ok(mut t) = TOKEN.lock() {
        *t = None;
    }
}

struct Tokens {
    access: String,
    refresh: Option<String>,
    expires_in: u64,
}

fn runtime<T: Send + 'static>(fut: impl std::future::Future<Output = T> + Send + 'static) -> T {
    std::thread::spawn(move || tokio::runtime::Builder::new_current_thread().enable_all().build().expect("tokio runtime").block_on(fut))
        .join()
        .expect("Spotify request thread")
}

fn http() -> Result<reqwest::Client, String> {
    crate::assistant::ensure_tls();
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .user_agent(concat!("Kakusei/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|e| format!("Couldn't start the web client: {e}"))
}

fn unreachable(e: &reqwest::Error) -> String {
    if e.is_timeout() {
        "Spotify took too long to answer. Check your internet connection and try again.".into()
    } else {
        "Couldn't reach Spotify. Check your internet connection and try again.".into()
    }
}

fn token_request(form: Vec<(&'static str, String)>) -> Result<Tokens, String> {
    let url = format!("{}/api/token", bases().accounts);
    let (code, body) = runtime(async move {
        let c = http()?;
        let body = form.iter().map(|(k, v)| format!("{k}={}", enc(v))).collect::<Vec<_>>().join("&");
        let r = c.post(url).header("Content-Type", "application/x-www-form-urlencoded").body(body).send().await.map_err(|e| unreachable(&e))?;
        let code = r.status().as_u16();
        let body: Value = r.json().await.unwrap_or(Value::Null);
        Ok::<_, String>((code, body))
    })?;
    if code == 400 && body["error"] == "invalid_grant" {
        return Err("invalid_grant".into());
    }
    if !(200..300).contains(&code) {
        let why = body["error_description"].as_str().or(body["error"].as_str()).unwrap_or("no reason given");
        return Err(format!("Spotify didn't sign Kakusei in ({code}: {why}). Check the Client ID and that the Redirect URI is {}.", redirect_uri()));
    }
    let access = body["access_token"].as_str().ok_or("Spotify's answer had no sign-in in it.")?.to_string();
    Ok(Tokens { access, refresh: body["refresh_token"].as_str().map(str::to_string), expires_in: body["expires_in"].as_u64().unwrap_or(3600) })
}

/// A sign-in that works now, renewed with the saved one when it's run out.
fn access_token(force_new: bool) -> Result<String, String> {
    if !force_new {
        if let Ok(t) = TOKEN.lock() {
            if let Some(t) = t.as_ref().filter(|t| t.until > Instant::now() + Duration::from_secs(30)) {
                return Ok(t.access.clone());
            }
        }
    }
    let c = read_config();
    let refresh = crate::secret::load(SECRET).filter(|_| !c.client_id.is_empty()).ok_or("Connect Kakusei to Spotify first.")?;
    match token_request(vec![("grant_type", "refresh_token".into()), ("refresh_token", refresh), ("client_id", c.client_id.clone())]) {
        Ok(t) => {
            // Spotify may hand out a new one to keep; the old one then stops working.
            if let Some(r) = &t.refresh {
                crate::secret::save(SECRET, r)?;
            }
            set_token(t.access.clone(), t.expires_in);
            Ok(t.access)
        }
        Err(e) if e == "invalid_grant" => {
            let _ = crate::secret::delete(SECRET);
            clear_token();
            Err("Spotify signed Kakusei out (the access was removed or ran out). Press Connect to sign in again.".into())
        }
        Err(e) => Err(e),
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Method {
    Get,
    Post,
    Put,
    Delete,
}

/// Spotify said this address isn't there (to try the older one).
const NOT_THERE: &str = "\u{1}not-there";

fn api(method: Method, path: &str, body: Option<Value>) -> Result<Value, String> {
    let mut retried = false;
    loop {
        let token = access_token(retried)?;
        let url = format!("{}{}", bases().api, path);
        let b = body.clone();
        let (code, retry_after, v) = runtime(async move {
            let c = http()?;
            let rb = match method {
                Method::Get => c.get(url),
                Method::Post => c.post(url),
                Method::Put => c.put(url),
                Method::Delete => c.delete(url),
            };
            let rb = rb.bearer_auth(token);
            let rb = match b {
                Some(b) => rb.json(&b),
                None if method != Method::Get => rb.header("Content-Length", "0"),
                None => rb,
            };
            let r = rb.send().await.map_err(|e| unreachable(&e))?;
            let code = r.status().as_u16();
            let retry = r.headers().get("retry-after").and_then(|h| h.to_str().ok()).and_then(|s| s.parse::<u64>().ok());
            let text = r.text().await.unwrap_or_default();
            Ok::<_, String>((code, retry, serde_json::from_str::<Value>(&text).unwrap_or(Value::Null)))
        })?;
        match code {
            200..=299 => return Ok(v),
            401 if !retried => {
                retried = true;
                clear_token();
            }
            401 => return Err("Spotify signed Kakusei out. Press Connect to sign in again.".into()),
            404 | 405 if v["error"]["reason"].as_str() != Some("NO_ACTIVE_DEVICE") => return Err(NOT_THERE.into()),
            429 => return Err(format!("Spotify says to slow down. Try again in {} seconds.", retry_after.unwrap_or(30))),
            _ => return Err(spotify_error(code, &v)),
        }
    }
}

/// Spotify's refusals, said plainly.
pub(crate) fn spotify_error(code: u16, v: &Value) -> String {
    let reason = v["error"]["reason"].as_str().unwrap_or("");
    let msg = v["error"]["message"].as_str().unwrap_or("");
    match (code, reason) {
        (_, "NO_ACTIVE_DEVICE") => "Spotify isn't open anywhere. Open Spotify on this PC or your phone, play something for a second, then try again.".into(),
        (_, "PREMIUM_REQUIRED") => "Controlling what Spotify plays needs Spotify Premium.".into(),
        (403, _) if msg.to_lowercase().contains("user may not be registered") || msg.to_lowercase().contains("not registered") => {
            "Spotify says this account isn't one of your Spotify app's users. In your app on developer.spotify.com, open User Management and add your Spotify email.".into()
        }
        (403, _) => format!("Spotify didn't allow that{}.", if msg.is_empty() { String::new() } else { format!(": {msg}") }),
        _ => format!("Spotify couldn't do that ({code}{}).", if msg.is_empty() { String::new() } else { format!(": {msg}") }),
    }
}

/// The newer address, then the older one if Spotify says the newer isn't there.
fn api_either(method: Method, new: &str, old: &str, body: Option<Value>, old_body: Option<Value>) -> Result<Value, String> {
    match api(method, new, body) {
        Err(e) if e == NOT_THERE => api(method, old, old_body).map_err(|e| if e == NOT_THERE { "Spotify says that isn't there any more.".into() } else { e }),
        other => other,
    }
}

fn plain(r: Result<Value, String>) -> Result<Value, String> {
    r.map_err(|e| if e == NOT_THERE { "Spotify says that isn't there any more.".into() } else { e })
}

// ---------------------------------------------------------------- what Kakusei shows

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyPlaylist {
    pub id: String,
    pub name: String,
    pub owner: String,
    pub tracks: u32,
    pub image: Option<String>,
    /// The user's own (they can add songs to it).
    pub mine: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyTrack {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub artists: String,
    pub album: String,
    pub secs: u32,
    pub image: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyNow {
    pub playing: bool,
    pub track: Option<SpotifyTrack>,
    pub device: Option<String>,
    pub progress_secs: u32,
}

/// A picture Spotify serves (only https, only from Spotify's picture hosts).
fn image(v: &Value) -> Option<String> {
    let arr = v.as_array()?;
    // The smallest that's at least 64 pixels wide, or the last.
    let mut best: Option<&Value> = None;
    for i in arr {
        let w = i["width"].as_u64().unwrap_or(0);
        if w >= 64 && best.is_none_or(|b| w < b["width"].as_u64().unwrap_or(u64::MAX)) {
            best = Some(i);
        }
    }
    let url = best.or(arr.last())?["url"].as_str()?;
    let host = url.strip_prefix("https://")?.split('/').next()?;
    (host == "i.scdn.co" || host == "mosaic.scdn.co" || host.ends_with(".spotifycdn.com")).then(|| url.to_string())
}

/// Spotify ids: letters and digits.
pub fn check_id(id: &str) -> Result<&str, String> {
    if !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        Ok(id)
    } else {
        Err("That isn't a Spotify id.".into())
    }
}

fn check_track_uri(uri: &str) -> Result<&str, String> {
    let id = uri.strip_prefix("spotify:track:").ok_or("That isn't a Spotify song.")?;
    check_id(id).map(|_| uri)
}

pub(crate) fn parse_playlist(p: &Value, me: Option<&str>) -> Option<SpotifyPlaylist> {
    let id = p["id"].as_str()?;
    check_id(id).ok()?;
    // Spotify renamed a playlist's "tracks" to "items" in 2026.
    let total = p["items"]["total"].as_u64().or(p["tracks"]["total"].as_u64()).unwrap_or(0);
    let owner_id = p["owner"]["id"].as_str();
    Some(SpotifyPlaylist {
        id: id.into(),
        name: p["name"].as_str().unwrap_or("Untitled").chars().take(100).collect(),
        owner: p["owner"]["display_name"].as_str().or(owner_id).unwrap_or("").chars().take(60).collect(),
        tracks: total.min(u32::MAX as u64) as u32,
        image: image(&p["images"]),
        mine: me.is_some() && owner_id == me || p["collaborative"].as_bool() == Some(true),
    })
}

pub(crate) fn parse_track(t: &Value) -> Option<SpotifyTrack> {
    if t["type"].as_str().is_some_and(|k| k != "track") {
        return None; // podcast episodes aren't songs
    }
    let id = t["id"].as_str()?;
    check_id(id).ok()?;
    let artists = t["artists"].as_array().map(|a| a.iter().filter_map(|x| x["name"].as_str()).collect::<Vec<_>>().join(", ")).unwrap_or_default();
    Some(SpotifyTrack {
        id: id.into(),
        uri: format!("spotify:track:{id}"),
        name: t["name"].as_str().unwrap_or("").chars().take(200).collect(),
        artists: artists.chars().take(200).collect(),
        album: t["album"]["name"].as_str().unwrap_or("").chars().take(200).collect(),
        secs: (t["duration_ms"].as_u64().unwrap_or(0) / 1000).min(u32::MAX as u64) as u32,
        image: image(&t["album"]["images"]),
    })
}

/// A playlist's song list: each entry has the song under "item" (2026) or "track".
pub(crate) fn parse_entries(v: &Value) -> Vec<SpotifyTrack> {
    v["items"].as_array().map(|a| a.iter().filter_map(|e| parse_track(if e["item"].is_object() { &e["item"] } else { &e["track"] })).collect()).unwrap_or_default()
}

/// "https://api.spotify.com/v1/me/playlists?offset=50" as "/me/playlists?offset=50", only Spotify's own.
fn next_path(v: &Value) -> Option<String> {
    let next = v["next"].as_str()?;
    next.strip_prefix(&bases().api).map(str::to_string)
}

fn my_id() -> Option<String> {
    read_config().user_id
}

pub fn playlists() -> Result<Vec<SpotifyPlaylist>, String> {
    let me = my_id();
    let mut out = Vec::new();
    let mut path = Some("/me/playlists?limit=50".to_string());
    for _ in 0..4 {
        let Some(p) = path.take() else { break };
        let v = plain(api(Method::Get, &p, None))?;
        out.extend(v["items"].as_array().into_iter().flatten().filter_map(|p| parse_playlist(p, me.as_deref())));
        path = next_path(&v);
    }
    Ok(out)
}

pub fn playlist_tracks(id: &str) -> Result<Vec<SpotifyTrack>, String> {
    let id = check_id(id)?;
    let mut out = Vec::new();
    let mut path = Some(format!("/playlists/{id}/items?limit=100"));
    let mut old = false;
    for _ in 0..5 {
        let Some(p) = path.take() else { break };
        let v = match api(Method::Get, &p, None) {
            Err(e) if e == NOT_THERE && !old && out.is_empty() => {
                old = true;
                plain(api(Method::Get, &format!("/playlists/{id}/tracks?limit=100"), None))?
            }
            r => plain(r)?,
        };
        out.extend(parse_entries(&v));
        path = next_path(&v);
    }
    Ok(out)
}

pub fn search(q: &str) -> Result<Vec<SpotifyTrack>, String> {
    let q: String = q.trim().chars().take(100).collect();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let v = plain(api(Method::Get, &format!("/search?type=track&limit=10&q={}", enc(&q)), None))?;
    Ok(v["tracks"]["items"].as_array().into_iter().flatten().filter_map(parse_track).collect())
}

pub fn create_playlist(name: &str) -> Result<SpotifyPlaylist, String> {
    let name: String = name.chars().filter(|c| !c.is_control()).take(100).collect();
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the playlist a name.".into());
    }
    let body = json!({ "name": name, "public": false, "description": "Made in Kakusei" });
    let me = my_id().unwrap_or_default();
    let v = api_either(Method::Post, "/me/playlists", &format!("/users/{}/playlists", enc(&me)), Some(body.clone()), Some(body))?;
    parse_playlist(&v, my_id().as_deref()).map(|p| SpotifyPlaylist { mine: true, ..p }).ok_or("Spotify made the playlist but didn't say which it is. Look in Spotify.".into())
}

pub fn add_tracks(playlist: &str, uris: &[String]) -> Result<(), String> {
    let id = check_id(playlist)?;
    let uris: Vec<&str> = uris.iter().map(|u| check_track_uri(u)).collect::<Result<_, _>>()?;
    if uris.is_empty() || uris.len() > 100 {
        return Err("Add between 1 and 100 songs at a time.".into());
    }
    let body = json!({ "uris": uris });
    api_either(Method::Post, &format!("/playlists/{id}/items"), &format!("/playlists/{id}/tracks"), Some(body.clone()), Some(body)).map(|_| ())
}

pub fn remove_track(playlist: &str, uri: &str) -> Result<(), String> {
    let id = check_id(playlist)?;
    let uri = check_track_uri(uri)?;
    api_either(
        Method::Delete,
        &format!("/playlists/{id}/items"),
        &format!("/playlists/{id}/tracks"),
        Some(json!({ "items": [{ "uri": uri }] })),
        Some(json!({ "tracks": [{ "uri": uri }] })),
    )
    .map(|_| ())
}

pub fn now_playing() -> Result<SpotifyNow, String> {
    let v = plain(api(Method::Get, "/me/player", None))?;
    if v.is_null() {
        return Ok(SpotifyNow { playing: false, track: None, device: None, progress_secs: 0 });
    }
    Ok(SpotifyNow {
        playing: v["is_playing"].as_bool().unwrap_or(false),
        track: parse_track(&v["item"]),
        device: v["device"]["name"].as_str().map(|s| s.chars().take(60).collect()),
        progress_secs: (v["progress_ms"].as_u64().unwrap_or(0) / 1000) as u32,
    })
}

/// What to ask Spotify to play.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Control {
    Resume,
    Pause,
    Next,
    Previous,
    /// A playlist, from one of its songs (a `spotify:track:` address), or from the top.
    Playlist {
        id: String,
        #[serde(default)]
        from: Option<String>,
    },
    Track { uri: String },
}

pub fn control(c: &Control) -> Result<SpotifyNow, String> {
    match c {
        Control::Resume => plain(api(Method::Put, "/me/player/play", None))?,
        Control::Pause => plain(api(Method::Put, "/me/player/pause", None))?,
        Control::Next => plain(api(Method::Post, "/me/player/next", None))?,
        Control::Previous => plain(api(Method::Post, "/me/player/previous", None))?,
        Control::Playlist { id, from } => {
            let id = check_id(id)?;
            // By the song's address, not its place: the list Kakusei shows leaves out podcast episodes.
            let offset = match from {
                Some(uri) => json!({ "uri": check_track_uri(uri)? }),
                None => json!({ "position": 0 }),
            };
            plain(api(Method::Put, "/me/player/play", Some(json!({ "context_uri": format!("spotify:playlist:{id}"), "offset": offset }))))?
        }
        Control::Track { uri } => plain(api(Method::Put, "/me/player/play", Some(json!({ "uris": [check_track_uri(uri)?] }))))?,
    };
    // Spotify takes a moment to switch.
    std::thread::sleep(Duration::from_millis(350));
    now_playing()
}

/// Opens a playlist in the Spotify app (or Spotify's site when the app isn't there).
pub fn open_playlist(id: &str) -> Result<(), String> {
    let id = check_id(id)?;
    crate::shortcuts::open_uri(&format!("spotify:playlist:{id}"))
}

/// Opens Spotify's sign-in page in the browser (an address this module made).
pub fn open_sign_in(url: &str) -> Result<(), String> {
    if !url.starts_with("https://accounts.spotify.com/authorize?") {
        return Err("Not Spotify's sign-in page.".into());
    }
    crate::shortcuts::open_uri(url)
}

/// For Ask Kakusei: whether Spotify is connected and the playlists' names, nothing else.
pub fn summary() -> Value {
    let s = status();
    if !s.connected {
        return json!({ "connected": false, "clientIdSaved": s.client_id.is_some() });
    }
    match playlists() {
        Ok(p) => json!({ "connected": true, "playlists": p.iter().map(|p| json!({ "name": p.name, "songs": p.tracks, "mine": p.mine })).collect::<Vec<_>>() }),
        Err(e) => json!({ "connected": true, "error": e }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex as StdMutex};

    #[test]
    fn pkce_matches_the_standard() {
        // RFC 7636, appendix B.
        assert_eq!(challenge_of("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        let a = pkce();
        let b = pkce();
        assert_eq!(a.verifier.len(), 64);
        assert_ne!(a.verifier, b.verifier);
        assert_ne!(a.state, b.state);
        assert!(a.verifier.bytes().all(|c| c.is_ascii_alphanumeric() || b"-._~".contains(&c)));
        let url = authorize_url("0123456789abcdef0123456789abcdef", &a);
        assert!(url.starts_with("https://accounts.spotify.com/authorize?client_id=0123456789abcdef0123456789abcdef&response_type=code"));
        assert!(url.contains("redirect_uri=http%3A%2F%2F127.0.0.1%3A43821%2Fcallback"));
        assert!(url.contains(&format!("code_challenge={}", a.challenge)) && url.contains("code_challenge_method=S256"));
        assert!(url.contains("scope=playlist-read-private%20"));
        assert!(!url.contains(&a.verifier), "the verifier never leaves this PC until the exchange");
    }

    #[test]
    fn the_page_s_buttons_are_understood() {
        let c: Control = serde_json::from_value(json!({ "kind": "playlist", "id": "37i9dQZF1DXcBWIGoYBM5M", "from": "spotify:track:4uLU6hMCjMI75M1A2tKUQC" })).unwrap();
        assert!(matches!(c, Control::Playlist { from: Some(ref u), .. } if u == "spotify:track:4uLU6hMCjMI75M1A2tKUQC"));
        let c: Control = serde_json::from_value(json!({ "kind": "playlist", "id": "37i9dQZF1DXcBWIGoYBM5M", "from": null })).unwrap();
        assert!(matches!(c, Control::Playlist { from: None, .. }));
        assert!(matches!(serde_json::from_value::<Control>(json!({ "kind": "pause" })).unwrap(), Control::Pause));
        assert!(serde_json::from_value::<Control>(json!({ "kind": "delete-everything" })).is_err());
        // A song address from the page is checked before it goes anywhere.
        assert!(check_track_uri("spotify:track:../../me").is_err());
        assert!(check_track_uri("spotify:episode:4uLU6hMCjMI75M1A2tKUQC").is_err());
    }

    #[test]
    fn client_ids_are_checked() {
        assert_eq!(check_client_id(" 0123456789ABCDEF0123456789abcdef ").unwrap(), "0123456789abcdef0123456789abcdef");
        assert!(check_client_id("short").is_err());
        assert!(check_client_id("0123456789abcdef0123456789abcde!").is_err());
    }

    #[test]
    fn the_callback_is_read_carefully() {
        assert_eq!(parse_callback("GET /callback?code=AQB%2Fx&state=s1 HTTP/1.1", "s1").unwrap(), Callback::Code("AQB/x".into()));
        assert!(matches!(parse_callback("GET /callback?error=access_denied&state=s1 HTTP/1.1", "s1").unwrap(), Callback::Refused(w) if w.contains("chose not")));
        assert!(parse_callback("GET /callback?code=x&state=other HTTP/1.1", "s1").unwrap_err().contains("didn't come from this Kakusei"));
        assert!(parse_callback("GET /callback?code=x HTTP/1.1", "s1").is_err());
        assert_eq!(parse_callback("GET /favicon.ico HTTP/1.1", "s1").unwrap(), Callback::Other);
        assert_eq!(parse_callback("POST /callback?code=x&state=s1 HTTP/1.1", "s1").unwrap(), Callback::Other);
        assert_eq!(dec("a%20b+c%2"), "a b c%2");
    }

    #[test]
    fn the_browser_comes_back_to_kakusei() {
        let l = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = l.local_addr().unwrap().port();
        let browser = std::thread::spawn(move || {
            let get = |path: &str| {
                let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
                write!(s, "GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").unwrap();
                let mut out = String::new();
                let _ = s.read_to_string(&mut out);
                out
            };
            let icon = get("/favicon.ico");
            let page = get("/callback?code=abc123&state=st");
            (icon, page)
        });
        let code = wait_for_code(&l, "st", Duration::from_secs(5)).unwrap();
        let (icon, page) = browser.join().unwrap();
        assert_eq!(code, "abc123");
        assert!(icon.starts_with("HTTP/1.1 404"));
        assert!(page.starts_with("HTTP/1.1 200") && page.contains("connected to Spotify"));
    }

    #[test]
    fn spotify_answers_in_both_shapes_are_read() {
        let old = json!({ "id": "abc", "name": "Old", "owner": { "id": "me", "display_name": "Me" }, "tracks": { "total": 7 }, "images": [{ "url": "https://i.scdn.co/image/x", "width": 300 }, { "url": "https://i.scdn.co/image/y", "width": 64 }] });
        let new = json!({ "id": "def", "name": "New", "owner": { "id": "them" }, "items": { "total": 3 }, "images": [{ "url": "https://evil.example/x.png", "width": 300 }] });
        let a = parse_playlist(&old, Some("me")).unwrap();
        assert_eq!((a.tracks, a.mine, a.image.as_deref()), (7, true, Some("https://i.scdn.co/image/y")));
        let b = parse_playlist(&new, Some("me")).unwrap();
        assert_eq!((b.tracks, b.mine, b.image, b.owner.as_str()), (3, false, None, "them"));
        assert!(parse_playlist(&json!({ "id": "../x" }), None).is_none());

        let song = json!({ "type": "track", "id": "t1", "name": "Song", "artists": [{ "name": "A" }, { "name": "B" }], "album": { "name": "Al", "images": [] }, "duration_ms": 183500 });
        let episode = json!({ "type": "episode", "id": "e1", "name": "Pod" });
        let list = json!({ "items": [{ "item": song.clone() }, { "track": song }, { "item": episode }, { "track": null }] });
        let t = parse_entries(&list);
        assert_eq!(t.len(), 2);
        assert_eq!((t[0].uri.as_str(), t[0].artists.as_str(), t[0].secs), ("spotify:track:t1", "A, B", 183));
        assert!(check_track_uri("spotify:track:t1").is_ok() && check_track_uri("spotify:playlist:x").is_err() && check_track_uri("spotify:track:../x").is_err());
    }

    #[test]
    fn refusals_are_said_plainly() {
        assert!(spotify_error(404, &json!({ "error": { "status": 404, "reason": "NO_ACTIVE_DEVICE" } })).contains("Open Spotify"));
        assert!(spotify_error(403, &json!({ "error": { "status": 403, "reason": "PREMIUM_REQUIRED" } })).contains("Premium"));
        assert!(spotify_error(403, &json!({ "error": { "status": 403, "message": "User may not be registered." } })).contains("User Management"));
        assert!(spotify_error(500, &Value::Null).contains("500"));
    }

    /// A stand-in for Spotify: answers by method and path, and keeps what it was asked.
    fn stand_in(answer: impl Fn(&str, &str, &str) -> (u16, String) + Send + 'static) -> (String, Arc<StdMutex<Vec<String>>>) {
        let l = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let base = format!("http://127.0.0.1:{}", l.local_addr().unwrap().port());
        let seen = Arc::new(StdMutex::new(Vec::new()));
        let log = seen.clone();
        std::thread::spawn(move || {
            for s in l.incoming() {
                let Ok(mut s) = s else { break };
                let mut buf = Vec::new();
                let mut tmp = [0u8; 4096];
                let (head, body) = loop {
                    let n = s.read(&mut tmp).unwrap_or(0);
                    if n == 0 {
                        break (String::new(), String::new());
                    }
                    buf.extend_from_slice(&tmp[..n]);
                    if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                        let head = String::from_utf8_lossy(&buf[..i]).to_string();
                        let len = head.lines().find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap_or(0))).unwrap_or(0);
                        while buf.len() < i + 4 + len {
                            let n = s.read(&mut tmp).unwrap_or(0);
                            if n == 0 {
                                break;
                            }
                            buf.extend_from_slice(&tmp[..n]);
                        }
                        break (head, String::from_utf8_lossy(&buf[i + 4..]).to_string());
                    }
                };
                let mut first = head.lines().next().unwrap_or("").split_whitespace();
                let (m, p) = (first.next().unwrap_or("").to_string(), first.next().unwrap_or("").to_string());
                let auth = head.lines().find(|l| l.to_ascii_lowercase().starts_with("authorization:")).unwrap_or("").to_string();
                log.lock().unwrap().push(format!("{m} {p} {}", if p.starts_with("/v1") { auth.split_whitespace().last().unwrap_or("").to_string() } else { body.clone() }));
                let (code, out) = answer(&m, &p, &body);
                let _ = write!(s, "HTTP/1.1 {code} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{out}", out.len());
            }
        });
        (base, seen)
    }

    #[test]
    fn signs_in_renews_and_falls_back_to_older_addresses() {
        crate::changes::tests::with_temp_data_dir(|| {
            let n401 = Arc::new(StdMutex::new(0));
            let n = n401.clone();
            let (base, seen) = stand_in(move |m, p, body| match (m, p) {
                ("POST", "/api/token") if body.contains("grant_type=authorization_code") => (200, r#"{"access_token":"A1","refresh_token":"R1","expires_in":3600}"#.into()),
                ("POST", "/api/token") if body.contains("refresh_token=R1") => (200, r#"{"access_token":"A2","refresh_token":"R2","expires_in":3600}"#.into()),
                ("POST", "/api/token") => (400, r#"{"error":"invalid_grant"}"#.into()),
                ("GET", "/v1/me") => (200, r#"{"id":"me","display_name":"Sam"}"#.into()),
                ("GET", "/v1/me/playlists?limit=50") => {
                    let mut k = n.lock().unwrap();
                    *k += 1;
                    if *k == 1 {
                        (401, r#"{"error":{"status":401,"message":"expired"}}"#.into())
                    } else {
                        (200, r#"{"items":[{"id":"p1","name":"Mine","owner":{"id":"me"},"items":{"total":2}}],"next":null}"#.into())
                    }
                }
                ("GET", "/v1/playlists/p1/items?limit=100") => (404, r#"{"error":{"status":404,"message":"not found"}}"#.into()),
                ("GET", "/v1/playlists/p1/tracks?limit=100") => (200, r#"{"items":[{"track":{"type":"track","id":"t1","name":"One","artists":[],"album":{"name":""},"duration_ms":1000}}],"next":null}"#.into()),
                ("POST", "/v1/me/playlists") => (201, r#"{"id":"p2","name":"Kakusei mix","owner":{"id":"me"},"items":{"total":0}}"#.into()),
                ("POST", "/v1/playlists/p2/items") => (201, r#"{"snapshot_id":"s"}"#.into()),
                ("PUT", "/v1/me/player/pause") => (404, r#"{"error":{"status":404,"message":"No active device","reason":"NO_ACTIVE_DEVICE"}}"#.into()),
                _ => (404, "{}".into()),
            });
            std::env::set_var("KAKUSEI_SPOTIFY_BASE", &base);
            clear_token();

            assert!(connect(|_| Ok(())).unwrap_err().contains("Client ID"));
            set_client_id("0123456789abcdef0123456789abcdef").unwrap();
            let s = finish_sign_in("0123456789abcdef0123456789abcdef", "code1", "verifier1").unwrap();
            assert!(s.connected);
            assert_eq!(s.user.as_deref(), Some("Sam"));
            assert_eq!(crate::secret::load(SECRET).as_deref(), Some("R1"));
            let log = seen.lock().unwrap().clone();
            assert!(log[0].contains("code_verifier=verifier1") && log[0].contains("client_id=0123456789abcdef0123456789abcdef"));
            assert!(!log[0].contains("client_secret"), "no app secret with PKCE");

            // The sign-in ran out: renewed once, the new one kept.
            let p = playlists().unwrap();
            assert_eq!((p.len(), p[0].mine, p[0].tracks), (1, true, 2));
            assert_eq!(crate::secret::load(SECRET).as_deref(), Some("R2"));
            assert!(seen.lock().unwrap().iter().any(|l| l == "GET /v1/me/playlists?limit=50 A2"));

            // /items isn't there: /tracks is.
            let t = playlist_tracks("p1").unwrap();
            assert_eq!(t[0].uri, "spotify:track:t1");

            let made = create_playlist(" Kakusei mix ").unwrap();
            assert_eq!(made.id, "p2");
            add_tracks("p2", &["spotify:track:t1".into()]).unwrap();
            assert!(add_tracks("p2", &["https://evil".into()]).is_err());
            assert!(control(&Control::Pause).unwrap_err().contains("Open Spotify"));

            // Spotify took the access back: signed out, and the saved sign-in is deleted.
            crate::secret::save(SECRET, "gone").unwrap();
            clear_token();
            assert!(playlists().unwrap_err().contains("signed Kakusei out"));
            assert!(crate::secret::load(SECRET).is_none());
            assert!(!status().connected);

            let s = disconnect().unwrap();
            assert!(!s.connected && s.client_id.is_some());
            std::env::remove_var("KAKUSEI_SPOTIFY_BASE");
        });
    }
}
