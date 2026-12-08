//! Roblox: an admin panel for your own Roblox game, the Kakusei Luau library
//! that links the game back to it, and Roblox checks for this PC.
//!
//! Kakusei → game: Open Cloud with the owner's API key (bans, player data,
//! messages to live servers). Game → Kakusei: the library, installed into the
//! game's Rojo project, listens for those messages and reports live-server
//! stats to a memory store that the panel reads.
//!
//! Every change made here goes in the change log, and bans and player-data
//! edits can be undone from the Changes page.

pub mod cloud;
pub mod library;
pub mod pc;

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub use cloud::{BanEntry, Cloud, CloudError, Entry, Feature, GameInfo, LiveServer, Restriction, UserRef};

use crate::changes::{self, data_dir, now_unix, ChangeRecord, UndoData};

/// Name of the Open Cloud API key in [`crate::secret`].
pub const KEY_SECRET: &str = "roblox-api-key";
/// SafeData profiles count as "in a game" while their lock is younger than this.
const LOCK_FRESH_SECS: i64 = 300;
const MAX_ENTRY_BYTES: usize = 4_000_000;

/// The game Kakusei is linked to.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub universe_id: u64,
    pub place_id: u64,
    pub name: String,
    pub creator_id: u64,
    pub creator_name: String,
    pub creator_type: String,
    /// The game's Rojo project file, once the library was installed there.
    #[serde(default)]
    pub rojo_project: Option<String>,
    #[serde(default)]
    pub permissions: Option<Permissions>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AccessState {
    Yes,
    No,
    /// Can't be checked without doing it (sending a message, restarting).
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Access {
    pub state: AccessState,
    /// What to add to the key, when it's missing.
    pub needs: String,
}

/// What the API key can do for this game.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Permissions {
    pub bans: Access,
    pub player_data: Access,
    pub live_servers: Access,
    pub messages: Access,
    pub restart: Access,
    pub checked_unix: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RobloxStatus {
    pub link: Option<Link>,
    pub has_key: bool,
    pub key_hint: Option<String>,
    pub library: library::LibraryInfo,
    pub rojo: Option<library::RojoProject>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub game: GameInfo,
    /// None when the key can't read them (see `servers_error`).
    pub servers: Option<Vec<LiveServer>>,
    pub servers_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlayerView {
    pub user: UserRef,
    pub ban: Option<Restriction>,
    pub ban_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BanView {
    pub user: UserRef,
    pub updated: Option<String>,
    pub restriction: Restriction,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BanRequest {
    pub user_id: u64,
    /// None = permanent.
    pub duration_secs: Option<u64>,
    /// Shown to the player.
    pub display_reason: String,
    /// Only for you.
    pub private_reason: String,
    pub exclude_alt_accounts: bool,
    /// Also kick them from live servers now (needs the library and Messages).
    pub kick_now: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EntryList {
    pub ids: Vec<String>,
    /// More entries exist than were looked at.
    pub more: bool,
}

/// A data store entry, and whether a live server holds it right now.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EntryView {
    pub entry: Entry,
    pub in_game: Option<InGame>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InGame {
    pub job_id: String,
    pub since_secs: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionResult {
    pub change: ChangeRecord,
    /// Something that half-worked, e.g. banned but couldn't kick.
    pub note: Option<String>,
}

// ---------------------------------------------------------------- storage

fn link_path() -> PathBuf {
    data_dir().join("roblox.json")
}

pub fn load_link() -> Option<Link> {
    serde_json::from_str(&fs::read_to_string(link_path()).ok()?).ok()
}

fn save_link(l: &Link) -> Result<(), String> {
    let p = link_path();
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(|e| format!("Couldn't create {}: {e}", d.display()))?;
    }
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(l).unwrap_or_default()).map_err(|e| format!("Couldn't save {}: {e}", p.display()))?;
    fs::rename(&tmp, &p).map_err(|e| format!("Couldn't save {}: {e}", p.display()))
}

fn load_key() -> Option<String> {
    crate::secret::load(KEY_SECRET).filter(|k| !k.trim().is_empty())
}

fn linked() -> Result<Link, String> {
    load_link().ok_or_else(|| "Link your Roblox game first.".to_string())
}

fn cloud_for(universe: u64) -> Result<Cloud, String> {
    Cloud::with_bases(bases(), load_key(), universe)
}

#[cfg(not(test))]
fn bases() -> cloud::Bases {
    cloud::Bases::default()
}

/// Tests point every Roblox address at a local stand-in.
#[cfg(test)]
fn bases() -> cloud::Bases {
    std::env::var("KAKUSEI_ROBLOX_BASE").map(|b| cloud::Bases::all(&b)).unwrap_or_default()
}

/// Runs async Roblox calls from blocking code (its own thread and runtime).
fn block_on<T: Send + 'static>(fut: impl std::future::Future<Output = T> + Send + 'static) -> T {
    std::thread::spawn(move || tokio::runtime::Builder::new_current_thread().enable_all().build().expect("tokio runtime").block_on(fut))
        .join()
        .expect("Roblox request thread")
}

// ---------------------------------------------------------------- linking

/// A place id from a game link ("roblox.com/games/123/Name") or a bare number.
pub fn parse_place(input: &str) -> Result<u64, String> {
    let t = input.trim();
    let bad = || "Paste your game's link (like https://www.roblox.com/games/1234567/My-Game) or its place ID.".to_string();
    if let Ok(n) = t.parse::<u64>() {
        return (n > 0).then_some(n).ok_or_else(bad);
    }
    let lower = t.to_ascii_lowercase();
    let after = lower.split("/games/").nth(1).ok_or_else(bad)?;
    let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse::<u64>().ok().filter(|n| *n > 0).ok_or_else(bad)
}

fn key_hint(k: &str) -> String {
    let tail: String = k.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
    format!("…{tail}")
}

pub fn status() -> RobloxStatus {
    let link = load_link();
    let key = load_key();
    let rojo = link.as_ref().and_then(|l| l.rojo_project.as_deref()).and_then(|p| library::inspect(p).ok());
    RobloxStatus { has_key: key.is_some(), key_hint: key.as_deref().map(key_hint), link, library: library::info(), rojo }
}

/// Links Kakusei to the game a link or place id points at.
pub fn link_game(input: &str) -> Result<RobloxStatus, String> {
    let place = parse_place(input)?;
    let key = load_key();
    let (universe, game, perms) = block_on(async move {
        let public = Cloud::with_bases(bases(), None, 0)?;
        let universe = public.universe_of_place(place).await?;
        let cloud = Cloud::with_bases(bases(), key.clone(), universe)?;
        let game = cloud.game_info().await?;
        let perms = if key.is_some() { Some(probe(&cloud).await?) } else { None };
        Ok::<_, String>((universe, game, perms))
    })?;
    let previous = load_link();
    let l = Link {
        universe_id: universe,
        place_id: place,
        name: game.name,
        creator_id: game.creator_id,
        creator_name: game.creator_name,
        creator_type: game.creator_type,
        rojo_project: previous.and_then(|p| p.rojo_project),
        permissions: perms,
    };
    save_link(&l)?;
    Ok(status())
}

pub fn unlink() -> Result<RobloxStatus, String> {
    match fs::remove_file(link_path()) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(format!("Couldn't unlink: {e}")),
    }
    Ok(status())
}

fn access(r: Result<(), CloudError>, feature: Feature) -> Result<Access, String> {
    match r {
        Ok(()) => Ok(Access { state: AccessState::Yes, needs: String::new() }),
        Err(CloudError::BadKey) => Err(CloudError::BadKey.to_string()),
        Err(CloudError::Denied { .. }) => Ok(Access { state: AccessState::No, needs: feature.permission().into() }),
        // Rate limits or outages: don't claim either way.
        Err(_) => Ok(Access { state: AccessState::Unknown, needs: feature.permission().into() }),
    }
}

/// Checks what the key can do without changing anything.
async fn probe(c: &Cloud) -> Result<Permissions, String> {
    let bans = access(c.bans_page_probe().await, Feature::Bans)?;
    let data = access(c.data_stores_probe().await, Feature::PlayerData)?;
    let servers = access(c.live_servers().await.map(|_| ()), Feature::LiveServers)?;
    let unknown = |f: Feature| Access { state: AccessState::Unknown, needs: f.permission().into() };
    Ok(Permissions {
        bans,
        player_data: data,
        live_servers: servers,
        messages: unknown(Feature::Messages),
        restart: unknown(Feature::Restart),
        checked_unix: now_unix() as i64,
    })
}

impl Cloud {
    async fn bans_page_probe(&self) -> Result<(), CloudError> {
        self.restriction(1).await.map(|_| ())
    }

    async fn data_stores_probe(&self) -> Result<(), CloudError> {
        self.data_stores().await.map(|_| ())
    }
}

/// Saves the API key after checking Roblox accepts it for the linked game.
pub fn set_key(key: &str) -> Result<RobloxStatus, String> {
    let key = key.trim().to_string();
    if key.len() < 20 || key.chars().any(char::is_whitespace) {
        return Err("That doesn't look like a Roblox API key. Copy the whole key from Creator Dashboard → Open Cloud → API Keys.".into());
    }
    let mut l = linked()?;
    let universe = l.universe_id;
    let k = key.clone();
    let perms = block_on(async move { probe(&Cloud::with_bases(bases(), Some(k), universe)?).await })?;
    crate::secret::save(KEY_SECRET, &key)?;
    l.permissions = Some(perms);
    save_link(&l)?;
    Ok(status())
}

pub fn remove_key() -> Result<RobloxStatus, String> {
    crate::secret::delete(KEY_SECRET)?;
    if let Some(mut l) = load_link() {
        l.permissions = None;
        save_link(&l)?;
    }
    Ok(status())
}

/// Checks the key's permissions again (after changing them on Roblox).
pub fn recheck() -> Result<RobloxStatus, String> {
    let mut l = linked()?;
    if load_key().is_none() {
        return Err("Add a Roblox API key first.".into());
    }
    let universe = l.universe_id;
    l.permissions = Some(block_on(async move { probe(&cloud_for(universe)?).await })?);
    save_link(&l)?;
    Ok(status())
}

// ---------------------------------------------------------------- reading

pub fn overview() -> Result<Overview, String> {
    let l = linked()?;
    let has_key = load_key().is_some();
    block_on(async move {
        let c = cloud_for(l.universe_id)?;
        let game = c.game_info().await?;
        let (servers, servers_error) = if !has_key {
            (None, Some("Add an API key with Memory Store access to see live servers.".to_string()))
        } else {
            match c.live_servers().await {
                Ok(s) => (Some(s), None),
                Err(e) => (None, Some(e.to_string())),
            }
        };
        Ok(Overview { game, servers, servers_error })
    })
}

/// Finds a player by user name or user id, with their ban in this game.
pub fn find_player(query: &str) -> Result<PlayerView, String> {
    let l = linked()?;
    let q = query.trim().trim_start_matches('@').to_string();
    if q.is_empty() || q.len() > 40 || !q.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err("Type a Roblox user name or user ID.".into());
    }
    block_on(async move {
        let c = cloud_for(l.universe_id)?;
        let user = match q.parse::<u64>() {
            Ok(id) => c.users_by_id(&[id]).await?.into_iter().next().ok_or_else(|| format!("There's no Roblox player with ID {id}."))?,
            Err(_) => c.user_by_name(&q).await?,
        };
        let (ban, ban_error) = match c.restriction(user.id).await {
            Ok(b) => (b, None),
            Err(e) => (None, Some(e.to_string())),
        };
        Ok(PlayerView { user, ban, ban_error })
    })
}

pub fn bans() -> Result<Vec<BanView>, String> {
    let l = linked()?;
    block_on(async move {
        let c = cloud_for(l.universe_id)?;
        let list = c.bans().await?;
        let ids: Vec<u64> = list.iter().map(|b| b.user_id).collect();
        let mut names = Vec::new();
        for chunk in ids.chunks(100) {
            // Names are nice to have; ids still work without them.
            names.extend(c.users_by_id(chunk).await.unwrap_or_default());
        }
        Ok(list
            .into_iter()
            .map(|b| {
                let user = names.iter().find(|u| u.id == b.user_id).cloned().unwrap_or(UserRef {
                    id: b.user_id,
                    name: b.user_id.to_string(),
                    display_name: String::new(),
                });
                BanView { user, updated: b.updated, restriction: b.restriction }
            })
            .collect())
    })
}

pub fn data_stores() -> Result<Vec<String>, String> {
    let l = linked()?;
    block_on(async move { Ok(cloud_for(l.universe_id)?.data_stores().await?) })
}

fn check_store(store: &str) -> Result<(), String> {
    if store.is_empty() || store.len() > 50 {
        return Err("Pick a data store.".into());
    }
    Ok(())
}

fn check_entry_id(id: &str) -> Result<(), String> {
    if id.is_empty() || id.len() > 50 {
        return Err("Entry keys are 1 to 50 characters.".into());
    }
    Ok(())
}

pub fn entries(store: &str, prefix: &str) -> Result<EntryList, String> {
    check_store(store)?;
    let l = linked()?;
    let (store, prefix) = (store.to_string(), prefix.trim().to_string());
    block_on(async move {
        let (ids, more) = cloud_for(l.universe_id)?.entries(&store, &prefix).await?;
        Ok(EntryList { ids, more })
    })
}

/// Whether a Kakusei SafeData profile is held by a live server.
pub fn in_game(value: &Value, now: i64) -> Option<InGame> {
    let lock = value.get("lock")?;
    let job_id = lock.get("jobId")?.as_str()?.to_string();
    let time = lock.get("time")?.as_f64()? as i64;
    let age = now - time;
    (0..LOCK_FRESH_SECS).contains(&age.max(0)).then_some(InGame { job_id, since_secs: age.max(0) })
}

pub fn entry(store: &str, id: &str) -> Result<EntryView, String> {
    check_store(store)?;
    check_entry_id(id)?;
    let l = linked()?;
    let (store, id) = (store.to_string(), id.to_string());
    let entry = block_on(async move { Ok::<_, String>(cloud_for(l.universe_id)?.entry(&store, &id).await?) })?;
    let in_game = in_game(&entry.value, now_unix() as i64);
    Ok(EntryView { entry, in_game })
}

// ---------------------------------------------------------------- changing

fn log(title: String, detail: Option<String>, undo: Option<UndoData>) -> Result<ChangeRecord, String> {
    Ok(changes::record(vec![ChangeRecord::new(title, detail, undo)])?.remove(0))
}

fn who(u: &UserRef) -> String {
    if u.display_name.is_empty() || u.display_name == u.name {
        format!("@{}", u.name)
    } else {
        format!("{} (@{})", u.display_name, u.name)
    }
}

pub fn duration_text(secs: Option<u64>) -> String {
    match secs {
        None => "for good".into(),
        Some(s) if s % 86_400 == 0 => {
            let d = s / 86_400;
            format!("for {d} day{}", if d == 1 { "" } else { "s" })
        }
        Some(s) if s % 3600 == 0 => {
            let h = s / 3600;
            format!("for {h} hour{}", if h == 1 { "" } else { "s" })
        }
        Some(s) => format!("for {} minutes", s.div_ceil(60)),
    }
}

fn kick_message(user_id: u64, reason: &str) -> String {
    json!({ "userId": user_id, "reason": reason.chars().take(200).collect::<String>() }).to_string()
}

pub fn ban(req: BanRequest) -> Result<ActionResult, String> {
    let l = linked()?;
    if req.display_reason.trim().is_empty() {
        return Err("Write a reason the player will see.".into());
    }
    if req.display_reason.chars().count() > 400 || req.private_reason.chars().count() > 1000 {
        return Err("That reason is too long.".into());
    }
    if req.duration_secs == Some(0) {
        return Err("Pick how long the ban lasts.".into());
    }
    let r = Restriction {
        active: true,
        start_time: None,
        duration_secs: req.duration_secs,
        display_reason: req.display_reason.trim().to_string(),
        private_reason: req.private_reason.trim().to_string(),
        exclude_alt_accounts: req.exclude_alt_accounts,
        inherited: false,
    };
    let universe = l.universe_id;
    let (user, kick_err) = block_on({
        let r = r.clone();
        async move {
            let c = cloud_for(universe)?;
            let user = c.users_by_id(&[req.user_id]).await?.into_iter().next().ok_or("There's no Roblox player with that ID.")?;
            c.set_restriction(user.id, &r).await?;
            let kick_err = if req.kick_now { c.publish(cloud::TOPIC_KICK, &kick_message(user.id, &r.display_reason)).await.err() } else { None };
            Ok::<_, String>((user, kick_err))
        }
    })?;
    let change = log(
        format!("Banned {} from {} {}", who(&user), l.name, duration_text(r.duration_secs)),
        Some(format!("Reason shown: {}", r.display_reason)),
        Some(UndoData::RobloxRestriction { universe_id: universe, user_id: user.id, restriction: Restriction { active: false, ..r } }),
    )?;
    let note = kick_err.map(|e| format!("Banned, but couldn't kick them from live servers: {e}"));
    Ok(ActionResult { change, note })
}

pub fn unban(user_id: u64) -> Result<ActionResult, String> {
    let l = linked()?;
    let universe = l.universe_id;
    let (user, previous) = block_on(async move {
        let c = cloud_for(universe)?;
        let user = c.users_by_id(&[user_id]).await?.into_iter().next().ok_or("There's no Roblox player with that ID.")?;
        let previous = c.restriction(user.id).await?.ok_or(format!("{} isn't banned from this game.", who(&user)))?;
        if previous.inherited {
            return Err("That ban comes from a parent experience; lift it there.".to_string());
        }
        c.set_restriction(user.id, &Restriction { active: false, ..previous.clone() }).await?;
        Ok((user, previous))
    })?;
    let change = log(
        format!("Unbanned {} from {}", who(&user), l.name),
        Some(format!("They were banned {}: {}", duration_text(previous.duration_secs), previous.display_reason)),
        Some(UndoData::RobloxRestriction { universe_id: universe, user_id: user.id, restriction: previous }),
    )?;
    Ok(ActionResult { change, note: None })
}

/// Asks live servers (running the Kakusei library) to kick a player.
pub fn kick(user_id: u64, reason: &str) -> Result<ActionResult, String> {
    let l = linked()?;
    let reason = reason.trim().to_string();
    let universe = l.universe_id;
    let user = block_on({
        let reason = reason.clone();
        async move {
            let c = cloud_for(universe)?;
            let user = c.users_by_id(&[user_id]).await?.into_iter().next().ok_or("There's no Roblox player with that ID.")?;
            c.publish(cloud::TOPIC_KICK, &kick_message(user.id, &reason)).await?;
            Ok::<_, String>(user)
        }
    })?;
    let change = log(format!("Kicked {} from {}", who(&user), l.name), (!reason.is_empty()).then_some(format!("Reason: {reason}")), None)?;
    Ok(ActionResult { change, note: Some("Live servers running the Kakusei library kick them within a few seconds.".into()) })
}

/// Shows a message to everyone in every live server running the library.
pub fn announce(text: &str) -> Result<ActionResult, String> {
    let l = linked()?;
    let text = text.trim().to_string();
    if text.is_empty() {
        return Err("Write a message first.".into());
    }
    if text.chars().count() > 200 {
        return Err("Keep announcements to 200 characters.".into());
    }
    let universe = l.universe_id;
    let msg = json!({ "text": text, "from": "Kakusei" }).to_string();
    block_on(async move { Ok::<_, String>(cloud_for(universe)?.publish(cloud::TOPIC_ANNOUNCE, &msg).await?) })?;
    let change = log(format!("Announced in {}", l.name), Some(text), None)?;
    Ok(ActionResult { change, note: None })
}

pub fn restart_servers() -> Result<ActionResult, String> {
    let l = linked()?;
    let universe = l.universe_id;
    block_on(async move { Ok::<_, String>(cloud_for(universe)?.restart_servers().await?) })?;
    let change = log(
        format!("Restarted outdated servers of {}", l.name),
        Some("Servers running an older version shut down so players rejoin on the newest one.".into()),
        None,
    )?;
    Ok(ActionResult { change, note: None })
}

/// Replaces a data store entry. `etag` (from when it was opened) makes Roblox
/// refuse if the game changed it meanwhile.
pub fn save_entry(store: &str, id: &str, value_json: &str, etag: Option<String>) -> Result<(EntryView, ChangeRecord), String> {
    check_store(store)?;
    check_entry_id(id)?;
    if value_json.len() > MAX_ENTRY_BYTES {
        return Err("That's bigger than Roblox allows for one entry (4 MB).".into());
    }
    let value: Value = serde_json::from_str(value_json).map_err(|e| format!("That isn't valid JSON: {e}"))?;
    let l = linked()?;
    let universe = l.universe_id;
    let (store, id) = (store.to_string(), id.to_string());
    let (previous, saved) = block_on({
        let (store, id) = (store.clone(), id.clone());
        async move {
            let c = cloud_for(universe)?;
            let before = c.entry(&store, &id).await?;
            if let (Some(want), Some(have)) = (etag.as_deref(), before.etag.as_deref()) {
                if want != have {
                    return Err(CloudError::Conflict.to_string());
                }
            }
            let saved = c.set_entry(&store, &id, &value, before.etag.as_deref()).await?;
            Ok::<_, String>((before.value, saved))
        }
    })?;
    let change = log(
        format!("Changed {store} › {id} in {}", l.name),
        Some("Undo puts the previous value back.".into()),
        Some(UndoData::RobloxEntry { universe_id: universe, data_store: store, entry: id, previous, etag: saved.etag.clone() }),
    )?;
    let in_game = in_game(&saved.value, now_unix() as i64);
    Ok((EntryView { entry: saved, in_game }, change))
}

// ---------------------------------------------------------------- library

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryAction {
    pub status: RobloxStatus,
    /// What happened, in a sentence or two.
    pub message: String,
    pub change: Option<ChangeRecord>,
}

fn owner_of(l: &Link) -> library::Owner {
    match l.creator_type.as_str() {
        "Group" if l.creator_id > 0 => library::Owner::Group(l.creator_id),
        "User" if l.creator_id > 0 => library::Owner::User(l.creator_id),
        _ => library::Owner::Unknown,
    }
}

fn plural(n: usize, one: &str) -> String {
    format!("{n} {one}{}", if n == 1 { "" } else { "s" })
}

/// Remembers which Rojo project is the game's (without changing it).
pub fn choose_project(path: &str) -> Result<RobloxStatus, String> {
    let project = library::inspect(path)?;
    let mut l = linked()?;
    l.rojo_project = Some(project.project_file);
    save_link(&l)?;
    Ok(status())
}

/// Installs or updates the library in the game's Rojo project.
pub fn install_library() -> Result<LibraryAction, String> {
    let l = linked()?;
    let path = l.rojo_project.clone().ok_or("Choose your game's Rojo project first.")?;
    let before = library::inspect(&path)?.installed;
    let out = library::install(&path, owner_of(&l))?;
    if out.written.is_empty() {
        return Ok(LibraryAction { status: status(), message: "The library is already installed and up to date.".into(), change: None });
    }
    let verb = if before.is_some() { "Updated" } else { "Installed" };
    let mut detail = format!("{} written in the Kakusei folders.", plural(out.written.len(), "file"));
    if !out.backed_up.is_empty() {
        detail.push_str(&format!(" Your edited copies of {} were saved first.", plural(out.backed_up.len(), "file")));
    }
    detail.push_str(if before.is_some() { " Undo puts the previous version back." } else { " Undo removes them again." });
    let change = log(
        format!("{verb} the Kakusei library in {}", out.project.name),
        Some(detail.clone()),
        Some(UndoData::RobloxLibrary { written: out.written.clone(), backup_dir: out.backup_dir.clone() }),
    )?;
    let mut message = format!("{verb} the Kakusei library: {detail}");
    if out.skipped_client {
        message.push_str(" The player side was skipped because the project has no StarterPlayerScripts folder.");
    }
    message.push_str(" Sync with Rojo (rojo serve, or rojo build) and publish the game to put it live.");
    Ok(LibraryAction { status: status(), message, change: Some(change) })
}

pub fn uninstall_library() -> Result<LibraryAction, String> {
    let l = linked()?;
    let path = l.rojo_project.clone().ok_or("Choose your game's Rojo project first.")?;
    let out = library::uninstall(&path)?;
    if out.removed.is_empty() {
        return Ok(LibraryAction { status: status(), message: "The library isn't installed in that project.".into(), change: None });
    }
    let saved = out.backup_dir.as_ref().map(|d| format!(" Your Config and any files you edited were saved in {d}.")).unwrap_or_default();
    // The log keeps no folder path: it holds the Windows user name, and Ask Kakusei reads the log.
    let kept = if out.backup_dir.is_some() { " Your Config and any files you edited were backed up first." } else { "" };
    let change = log(format!("Removed the Kakusei library from {}", out.project.name), Some(format!("{} removed.{kept}", plural(out.removed.len(), "file"))), None)?;
    Ok(LibraryAction {
        status: status(),
        message: format!("Removed {}.{saved} Remember to take out any require() of SafeData or RemoteGuard in your own scripts.", plural(out.removed.len(), "file")),
        change: Some(change),
    })
}

// ---------------------------------------------------------------- undo

/// Undo for the change log: puts a player's ban back the way it was.
///
/// `r` is what undo puts back, and it is always the opposite of what Kakusei's
/// change left: undoing a ban lifts it, undoing an unban bans them again. If
/// the ban is no longer what Kakusei left (changed in Kakusei since, in Studio,
/// by another admin), undo refuses rather than overwrite the newer ban.
pub(crate) fn restore_restriction(universe: u64, user_id: u64, r: &Restriction) -> Result<(), String> {
    let r = r.clone();
    block_on(async move {
        let c = cloud_for(universe)?;
        let now = c.restriction(user_id).await?;
        let target = r.active.then_some(&r);
        let left = (!r.active).then(|| Restriction { active: true, ..r.clone() });
        if same_ban(now.as_ref(), target) {
            return Ok(()); // already so (a timed ban that has ended, say)
        }
        if !same_ban(now.as_ref(), left.as_ref()) {
            return Err("That player's ban changed after this (in Kakusei, in Studio or by another admin), so undoing it would replace the newer ban. Undo the newer change first, or change the ban in Players & bans.".to_string());
        }
        Ok(c.set_restriction(user_id, &r).await?)
    })
}

/// Whether two bans are the same ban (when each started aside). None = not banned.
fn same_ban(a: Option<&Restriction>, b: Option<&Restriction>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(a), Some(b)) => {
            a.duration_secs == b.duration_secs
                && a.display_reason == b.display_reason
                && a.private_reason == b.private_reason
                && a.exclude_alt_accounts == b.exclude_alt_accounts
        }
        _ => false,
    }
}

/// Undo for the change log: puts a data store entry's previous value back.
/// `etag` is the one Kakusei's save left: if anything saved the entry since
/// (usually the game, once the player played on), undo refuses, because
/// putting the old value back would wipe what was saved since.
pub(crate) fn restore_entry(universe: u64, store: &str, id: &str, previous: &Value, etag: Option<&str>) -> Result<(), String> {
    let (store, id, previous, etag) = (store.to_string(), id.to_string(), previous.clone(), etag.map(str::to_string));
    block_on(async move {
        let c = cloud_for(universe)?;
        let now = c.entry(&store, &id).await?;
        if etag.is_some() && now.etag != etag {
            return Err(format!(
                "{store} › {id} was saved again after this change (usually by the game, when the player played on), so undoing it would wipe what was saved since. Open it in Player data to change it by hand."
            ));
        }
        c.set_entry(&store, &id, &previous, now.etag.as_deref()).await?;
        Ok::<_, String>(())
    })
}

// ---------------------------------------------------------------- sample data

/// For the UI preview and tests.
pub fn sample_status() -> Value {
    json!({
        "link": {
            "universeId": 4_812_345_678u64, "placeId": 13_822_889_100u64, "name": "Sky Rush Obby",
            "creatorId": 1_234_567, "creatorName": "alex", "creatorType": "User",
            "rojoProject": "C:\\Users\\alex\\Projects\\SkyRush\\default.project.json",
            "permissions": {
                "bans": { "state": "yes", "needs": "" },
                "playerData": { "state": "yes", "needs": "" },
                "liveServers": { "state": "yes", "needs": "" },
                "messages": { "state": "unknown", "needs": Feature::Messages.permission() },
                "restart": { "state": "no", "needs": Feature::Restart.permission() },
                "checkedUnix": 1_796_677_200
            }
        },
        "hasKey": true,
        "keyHint": "…Qx7f",
        "library": library::info(),
        "rojo": sample_rojo(),
    })
}

pub fn sample_rojo() -> library::RojoProject {
    library::RojoProject {
        project_file: r"C:\Users\alex\Projects\SkyRush\default.project.json".into(),
        name: "SkyRush".into(),
        server_dir: Some(r"C:\Users\alex\Projects\SkyRush\src\server".into()),
        client_dir: Some(r"C:\Users\alex\Projects\SkyRush\src\client".into()),
        installed: Some(library::Installed {
            version: crate::VERSION.into(),
            up_to_date: true,
            files: library::FILES.len(),
            edited: vec![],
            missing: vec![],
        }),
        notes: vec![],
    }
}

/// Everything the browser preview shows, in one go.
pub fn sample_all(now: i64) -> Value {
    json!({
        "status": sample_status(),
        "overview": sample_overview(),
        "bans": sample_bans(),
        "dataStores": ["PlayerData", "Settings", "Leaderboard_Wins"],
        "entries": { "ids": ["Player_2201558901", "Player_3118004277", "Player_1550982214", "Player_904512377"], "more": false },
        "entry": sample_entry(now),
    })
}

pub fn sample_overview() -> Overview {
    Overview {
        game: GameInfo {
            universe_id: 4_812_345_678,
            root_place_id: 13_822_889_100,
            name: "Sky Rush Obby".into(),
            description: "Race through 120 floating stages. Collect gems, unlock trails, beat your friends.".into(),
            creator_id: 1_234_567,
            creator_name: "alex".into(),
            creator_type: "User".into(),
            playing: 37,
            visits: 182_406,
            max_players: 16,
            favorites: 3_912,
            created: "2025-03-14T18:22:05.000Z".into(),
            updated: "2026-12-06T21:40:11.000Z".into(),
        },
        servers: Some(vec![
            LiveServer { job_id: "5b0f2c1e-9a7d-4c3f-8f11-2d6a9e7b1c40".into(), players: 16, max_players: 16, server_fps: Some(59.8), avg_ping_ms: Some(74.0), avg_client_fps: Some(88.0), uptime_secs: Some(9_840), place_version: Some(212) },
            LiveServer { job_id: "a3c9e7d2-41b6-4f0e-9c58-7e2d1f6b8a93".into(), players: 14, max_players: 16, server_fps: Some(58.9), avg_ping_ms: Some(121.0), avg_client_fps: Some(47.0), uptime_secs: Some(3_110), place_version: Some(212) },
            LiveServer { job_id: "0e6d4b8a-7c21-4d93-b5f0-9a1e3c7d2f58".into(), players: 7, max_players: 16, server_fps: Some(41.2), avg_ping_ms: Some(96.0), avg_client_fps: Some(61.0), uptime_secs: Some(52_300), place_version: Some(209) },
        ]),
        servers_error: None,
    }
}

pub fn sample_bans() -> Vec<BanView> {
    let r = |start: &str, days: Option<u64>, shown: &str, private: &str| Restriction {
        active: true,
        start_time: Some(start.into()),
        duration_secs: days.map(|d| d * 86_400),
        display_reason: shown.into(),
        private_reason: private.into(),
        exclude_alt_accounts: false,
        inherited: false,
    };
    vec![
        BanView {
            user: UserRef { id: 2_201_558_903, name: "zoomzoom_99".into(), display_name: "ZoomZoom".into() },
            updated: Some("2026-12-05T16:02:00Z".into()),
            restriction: r("2026-12-05T16:02:00Z", None, "Exploiting (fly hacks)", "Flew over stages 40-80 in 12 seconds, reported by 3 players"),
        },
        BanView {
            user: UserRef { id: 3_118_004_277, name: "spammer_kid".into(), display_name: "spammer_kid".into() },
            updated: Some("2026-12-07T10:15:00Z".into()),
            restriction: r("2026-12-07T10:15:00Z", Some(3), "Spamming chat", ""),
        },
    ]
}

pub fn sample_entry(now: i64) -> EntryView {
    let value = json!({
        "version": 3,
        "data": { "coins": 1250, "gems": 48, "bestStage": 87, "trails": ["Rainbow", "Fire"], "settings": { "music": true } },
        "lock": { "jobId": "5b0f2c1e-9a7d-4c3f-8f11-2d6a9e7b1c40", "time": now - 40 },
        "meta": { "firstJoin": 1_741_970_000, "lastSave": now - 40, "saves": 312 }
    });
    EntryView {
        in_game: in_game(&value, now),
        entry: Entry {
            data_store: "PlayerData".into(),
            id: "Player_2201558901".into(),
            value,
            etag: Some("\"0x8DD1A2B3C4D5E6F\"".into()),
            revision_id: Some("08DD1A2B3C4D5E6F.0000000003.08DD1A2B3C4D5E6F.01".into()),
            // The game's last autosave, the same moment as the lock and lastSave.
            updated: Some(crate::reports::iso_utc(now - 40)),
            users: vec![2_201_558_901],
        },
    }
}

#[cfg(test)]
mod tests;
