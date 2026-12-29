//! Kakusei Life: saves for the life game.
//!
//! The game itself (worlds, years, fights) runs in the app's UI, like the
//! Dojo's games. This keeps what it needs between visits: the life being
//! played, a graveyard of lives that ended, and the soul's legacy (the worlds
//! it has opened, its points, perks and karma). A save is the game's own JSON,
//! checked for shape and size before it's written, so a broken or huge file
//! can't be stored or loaded back.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::changes::data_dir;

/// The worlds the game knows, in the order the start screen shows them.
pub const WORLDS: [&str; 10] = ["valleys", "shore", "sands", "tenka", "grey", "lantern", "capital", "wilds", "grimoire", "heroes"];
/// A save bigger than this is refused (the game trims its log long before).
pub const SAVE_MAX: usize = 4 * 1024 * 1024;
/// The graveyard keeps this many lives, dropping the oldest.
pub const GRAVES_MAX: usize = 500;
/// The save format this version writes and reads.
pub const SAVE_VERSION: u64 = 1;
/// A legacy bigger than this is refused (it holds a few lists and one item).
pub const LEGACY_MAX: usize = 256 * 1024;

/// A life that ended, as the graveyard shows it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraveEntry {
    pub name: String,
    pub world: String,
    pub world_name: String,
    pub born: i64,
    pub died: i64,
    pub age: u32,
    pub cause: String,
    pub tier: u32,
    pub tier_name: String,
    #[serde(default)]
    pub rank: String,
    #[serde(default)]
    pub renown: i64,
    /// Techniques this life invented and mastered.
    #[serde(default)]
    pub founded: Vec<String>,
    #[serde(default = "one")]
    pub generation: u32,
    /// When it was buried (Unix seconds). Set here, not by the game.
    #[serde(default)]
    pub at: u64,
    /// Best power on the ladder every world shares, and its rank ("S", "Cataclysm"...).
    #[serde(default)]
    pub universal: u64,
    #[serde(default)]
    pub rank_name: String,
    /// The title the life wore, if any.
    #[serde(default)]
    pub title: String,
    /// Its three best skills, by name.
    #[serde(default)]
    pub skills: Vec<String>,
    /// How many lives the soul had lived before this one.
    #[serde(default)]
    pub soul_lives: u32,
}

fn one() -> u32 {
    1
}

pub fn dir() -> PathBuf {
    data_dir().join("life")
}

fn save_path() -> PathBuf {
    dir().join("life.json")
}

fn graves_path() -> PathBuf {
    dir().join("graveyard.json")
}

fn legacy_path() -> PathBuf {
    dir().join("legacy.json")
}

fn write_atomic(p: PathBuf, bytes: &[u8], what: &str) -> Result<(), String> {
    fs::create_dir_all(dir()).map_err(|e| format!("Couldn't save {what}: {e}"))?;
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, bytes).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save {what}: {e}"))
}

/// Checks a save is a life this version can play: the right version, a known
/// world, a name, an age and a seed. Returns why not.
pub fn check(life: &serde_json::Value) -> Result<(), String> {
    let o = life.as_object().ok_or("That save isn't a life.")?;
    if o.get("v").and_then(|v| v.as_u64()) != Some(SAVE_VERSION) {
        return Err("That save is from a different version of Kakusei Life.".into());
    }
    let world = o.get("world").and_then(|v| v.as_str()).unwrap_or("");
    if !WORLDS.contains(&world) {
        return Err("That save is from a world Kakusei Life doesn't know.".into());
    }
    let name = o.get("name").and_then(|v| v.as_str()).unwrap_or("");
    if name.trim().is_empty() || name.chars().count() > 40 {
        return Err("That save's name isn't right.".into());
    }
    if !o.get("age").and_then(|v| v.as_u64()).is_some_and(|a| a <= 5000) {
        return Err("That save's age isn't right.".into());
    }
    if !o.get("rng").is_some_and(|v| v.is_u64()) || !o.get("alive").is_some_and(|v| v.is_boolean()) {
        return Err("That save is missing parts.".into());
    }
    Ok(())
}

/// The life being played, if there is one and it can still be played.
pub fn load() -> Option<serde_json::Value> {
    let bytes = fs::read(save_path()).ok()?;
    if bytes.len() > SAVE_MAX {
        return None;
    }
    let v: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    check(&v).ok().map(|_| v)
}

/// Stores the life being played, in place of the last one.
pub fn save(life: &serde_json::Value) -> Result<(), String> {
    check(life)?;
    let bytes = serde_json::to_vec(life).map_err(|e| e.to_string())?;
    if bytes.len() > SAVE_MAX {
        return Err("That life is too big to save.".into());
    }
    write_atomic(save_path(), &bytes, "your life")
}

/// Ends the saved life without burying it (a new life replaces it).
pub fn abandon() -> Result<(), String> {
    match fs::remove_file(save_path()) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Couldn't end that life: {e}")),
        _ => Ok(()),
    }
}

/// The graveyard, newest first.
pub fn graveyard() -> Vec<GraveEntry> {
    let mut g: Vec<GraveEntry> = fs::read(graves_path()).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    g.truncate(GRAVES_MAX);
    g
}

fn clip(s: &str, n: usize) -> String {
    s.chars().filter(|c| !c.is_control()).take(n).collect()
}

/// Puts a life that ended in the graveyard. Returns the graveyard.
pub fn bury(entry: GraveEntry) -> Result<Vec<GraveEntry>, String> {
    if !WORLDS.contains(&entry.world.as_str()) {
        return Err("That life is from a world Kakusei Life doesn't know.".into());
    }
    if entry.name.trim().is_empty() {
        return Err("A grave needs a name.".into());
    }
    let e = GraveEntry {
        name: clip(&entry.name, 80),
        world_name: clip(&entry.world_name, 60),
        cause: clip(&entry.cause, 200),
        tier: entry.tier.min(11),
        tier_name: clip(&entry.tier_name, 60),
        rank: clip(&entry.rank, 120),
        founded: entry.founded.iter().take(20).map(|f| clip(f, 80)).collect(),
        age: entry.age.min(5000),
        generation: entry.generation.clamp(1, 10_000),
        at: crate::changes::now_unix(),
        universal: entry.universal.min(1_000_000_000),
        rank_name: clip(&entry.rank_name, 20),
        title: clip(&entry.title, 60),
        skills: entry.skills.iter().take(3).map(|f| clip(f, 60)).collect(),
        soul_lives: entry.soul_lives.min(100_000),
        ..entry
    };
    let mut g = graveyard();
    g.insert(0, e);
    g.truncate(GRAVES_MAX);
    write_atomic(graves_path(), &serde_json::to_vec(&g).map_err(|e| e.to_string())?, "the graveyard")?;
    Ok(g)
}

/// Empties the graveyard. The life being played stays.
/// Checks a legacy is one this version can use: version 1, only known
/// worlds, and points and karma in range. Returns why not.
pub fn check_legacy(g: &serde_json::Value) -> Result<(), String> {
    let o = g.as_object().ok_or("That legacy isn't right.")?;
    if o.get("v").and_then(|v| v.as_u64()) != Some(1) {
        return Err("That legacy is from a different version of Kakusei Life.".into());
    }
    let open = o.get("open").and_then(|v| v.as_array()).ok_or("That legacy is missing its worlds.")?;
    if open.len() > WORLDS.len() || !open.iter().all(|w| w.as_str().is_some_and(|w| WORLDS.contains(&w))) {
        return Err("That legacy has a world Kakusei Life doesn't know.".into());
    }
    if !o.get("points").and_then(|v| v.as_f64()).is_some_and(|p| (0.0..=1e6).contains(&p)) {
        return Err("That legacy's points aren't right.".into());
    }
    if !o.get("karma").and_then(|v| v.as_f64()).is_some_and(|k| (-100.0..=100.0).contains(&k)) {
        return Err("That legacy's karma isn't right.".into());
    }
    if !o.get("loops").and_then(|v| v.as_u64()).is_some_and(|n| n <= 3) {
        return Err("That legacy's time loops aren't right.".into());
    }
    Ok(())
}

/// The soul's legacy, if it has one that can be used.
pub fn load_legacy() -> Option<serde_json::Value> {
    let bytes = fs::read(legacy_path()).ok()?;
    if bytes.len() > LEGACY_MAX {
        return None;
    }
    let v: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
    check_legacy(&v).ok().map(|_| v)
}

/// Stores the soul's legacy, in place of the last one.
pub fn save_legacy(g: &serde_json::Value) -> Result<(), String> {
    check_legacy(g)?;
    let bytes = serde_json::to_vec(g).map_err(|e| e.to_string())?;
    if bytes.len() > LEGACY_MAX {
        return Err("That legacy is too big to save.".into());
    }
    write_atomic(legacy_path(), &bytes, "your legacy")
}

/// Starts the soul over: no worlds open, no points, no perks.
pub fn clear_legacy() -> Result<(), String> {
    match fs::remove_file(legacy_path()) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Couldn't clear the legacy: {e}")),
        _ => Ok(()),
    }
}

pub fn clear_graveyard() -> Result<(), String> {
    match fs::remove_file(graves_path()) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Couldn't clear the graveyard: {e}")),
        _ => Ok(()),
    }
}

// ------------------------------------------------------------------ the shelf (since 0.31)
//
// Lives set aside to play another: each a whole save in `life/shelf/<n>.json`,
// checked like the life being played. Taking one up moves it back to
// `life.json` (the life being played is set aside in its place), so a life is
// never in two places at once. A life can also go to a file and come back.

/// How many lives can be set aside at once.
pub const SHELF_MAX: u32 = 5;
/// What a life file ends in.
pub const LIFE_FILE_EXT: &str = "kakusei-life";

/// A life set aside, as the shelf shows it: no story, just who and where.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShelfEntry {
    /// Its place on the shelf, 1 to SHELF_MAX.
    pub n: u32,
    pub name: String,
    pub family: String,
    pub world: String,
    pub age: u64,
    pub alive: bool,
    pub generation: u64,
    /// When it was set aside (seconds since 1970).
    pub kept: u64,
}

fn shelf_dir() -> PathBuf {
    dir().join("shelf")
}

fn shelf_path(n: u32) -> PathBuf {
    shelf_dir().join(format!("{n}.json"))
}

fn read_life(p: &std::path::Path) -> Result<serde_json::Value, String> {
    let bytes = fs::read(p).map_err(|e| format!("Couldn't read that life: {e}"))?;
    if bytes.len() > SAVE_MAX {
        return Err("That life is too big to open.".into());
    }
    let v: serde_json::Value = serde_json::from_slice(&bytes).map_err(|_| "That file isn't a life.".to_string())?;
    check(&v)?;
    Ok(v)
}

fn entry(n: u32, v: &serde_json::Value, kept: u64) -> ShelfEntry {
    ShelfEntry {
        n,
        name: v["name"].as_str().unwrap_or("").to_string(),
        family: v["family"].as_str().unwrap_or("").to_string(),
        world: v["world"].as_str().unwrap_or("").to_string(),
        age: v["age"].as_u64().unwrap_or(0),
        alive: v["alive"].as_bool().unwrap_or(false),
        generation: v["generation"].as_u64().unwrap_or(1),
        kept,
    }
}

/// The lives set aside, by their place on the shelf. One that can't be read is left out.
pub fn shelf() -> Vec<ShelfEntry> {
    (1..=SHELF_MAX)
        .filter_map(|n| {
            let p = shelf_path(n);
            let kept = fs::metadata(&p).ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
            read_life(&p).ok().map(|v| entry(n, &v, kept))
        })
        .collect()
}

fn free_place() -> Result<u32, String> {
    (1..=SHELF_MAX)
        .find(|n| !shelf_path(*n).exists())
        .ok_or_else(|| format!("The shelf is full ({SHELF_MAX} lives): remove one first."))
}

fn put_on_shelf(n: u32, life: &serde_json::Value) -> Result<(), String> {
    check(life)?;
    let bytes = serde_json::to_vec(life).map_err(|e| e.to_string())?;
    if bytes.len() > SAVE_MAX {
        return Err("That life is too big to keep.".into());
    }
    fs::create_dir_all(shelf_dir()).map_err(|e| format!("Couldn't keep that life: {e}"))?;
    let p = shelf_path(n);
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, &bytes).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't keep that life: {e}"))
}

/// Sets the life being played aside, on the first free place. Nothing is being played after.
pub fn set_aside() -> Result<Vec<ShelfEntry>, String> {
    let life = load().ok_or("There's no life being played to set aside.")?;
    let n = free_place()?;
    put_on_shelf(n, &life)?;
    abandon()?;
    Ok(shelf())
}

/// Takes a life off the shelf to play it. The life being played, if any, takes its place on the shelf.
pub fn take_up(n: u32) -> Result<serde_json::Value, String> {
    if !(1..=SHELF_MAX).contains(&n) {
        return Err("There's no such place on the shelf.".into());
    }
    let picked = read_life(&shelf_path(n))?;
    match load() {
        Some(now) => put_on_shelf(n, &now)?,
        None => fs::remove_file(shelf_path(n)).map_err(|e| format!("Couldn't take that life up: {e}"))?,
    }
    save(&picked)?;
    Ok(picked)
}

/// Removes a life from the shelf for good (the UI asks first: it can't be undone).
pub fn remove_from_shelf(n: u32) -> Result<Vec<ShelfEntry>, String> {
    if !(1..=SHELF_MAX).contains(&n) {
        return Err("There's no such place on the shelf.".into());
    }
    match fs::remove_file(shelf_path(n)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Couldn't remove that life: {e}")),
        _ => Ok(shelf()),
    }
}

/// Writes the life being played to a file the person chose (a copy: it goes on being played).
pub fn export_life(path: &std::path::Path) -> Result<(), String> {
    let life = load().ok_or("There's no life being played to copy.")?;
    let bytes = serde_json::to_vec_pretty(&life).map_err(|e| e.to_string())?;
    fs::write(path, bytes).map_err(|e| format!("Couldn't write that file: {e}"))
}

/// Brings a life in from a file, checked like any save, and sets it on the shelf.
pub fn import_life(path: &std::path::Path) -> Result<Vec<ShelfEntry>, String> {
    let life = read_life(path)?;
    let n = free_place()?;
    put_on_shelf(n, &life)?;
    Ok(shelf())
}

/// Kakusei Life for Ask Kakusei: the life being played and the graveyard's
/// best. Game facts only; the life's story log isn't sent.
/// A Grudgebound's grade by its dread (0-100), as the game names them.
fn spirit_grade(dread: f64) -> &'static str {
    if dread >= 90.0 {
        "The Unending Grudge"
    } else if dread >= 50.0 {
        "Grudge-Lord"
    } else if dread >= 25.0 {
        "Haunt"
    } else {
        "Wisp"
    }
}

/// A person's nature, as the game works it out (natures.ts): kept on them, or from their id.
fn nature_of(p: &serde_json::Value) -> String {
    const NATURES: [&str; 10] = ["proud", "craven", "cunning", "cruel", "honourable", "reckless", "calm", "greedy", "zealous", "kind"];
    if let Some(n) = p.get("nature").and_then(|n| n.as_str()).filter(|n| NATURES.contains(n)) {
        return n.to_string();
    }
    let key = p.get("id").and_then(|x| x.as_str()).or_else(|| p.get("name").and_then(|x| x.as_str())).unwrap_or("");
    let mut h: u32 = 2166136261;
    for u in key.encode_utf16() {
        h = (h ^ u as u32).wrapping_mul(16777619);
    }
    NATURES[(h % 10) as usize].to_string()
}

/// How a person mostly feels about you, if strongly (natures.ts `feeling`; before 0.28 only a bond).
fn feeling_of(p: &serde_json::Value) -> Option<&'static str> {
    let bond = p.get("bond").and_then(|x| x.as_f64()).unwrap_or(0.0).clamp(0.0, 100.0);
    let get = |k: &str| match p.get("rel") {
        Some(rel) => rel.get(k).and_then(|x| x.as_f64()).unwrap_or(0.0),
        None => match k {
            "trust" => (bond * 0.6).round(),
            "grudge" if p["role"] == "rival" => 25.0,
            _ => 0.0,
        },
    };
    let all = [("grudging", get("grudge")), ("afraid", get("fear")), ("respecting", get("respect")), ("trusting", get("trust"))];
    let top = all.iter().fold(all[0], |a, b| if b.1 > a.1 { *b } else { a });
    (top.1 >= 30.0).then_some(top.0)
}

pub fn for_claude() -> serde_json::Value {
    let now = load().map(|l| {
        let n = |k: &str| l.get(k).cloned().unwrap_or(serde_json::Value::Null);
        let alive_people = l.get("people").and_then(|p| p.as_array()).map_or(0, |p| p.iter().filter(|x| x["alive"] == true).count());
        // Followers by count only: their names stay out.
        let followers = l.get("people").and_then(|p| p.as_array()).map_or(0, |p| p.iter().filter(|x| x["alive"] == true && x["role"] == "follower").count());
        let flags = l.get("flags").and_then(|f| f.as_object());
        let unmade: Vec<String> = flags.map_or(Vec::new(), |f| f.keys().filter_map(|k| k.strip_prefix("unmade:").map(str::to_string)).collect());
        let ambitions_done: Vec<String> = flags.map_or(Vec::new(), |f| f.keys().filter_map(|k| k.strip_prefix("amb:").map(str::to_string)).collect());
        // Element affinities as numbers, strongest first; and which are open.
        let elements = l.get("elem").and_then(|e| e.as_object()).map(|e| {
            let mut v: Vec<(&String, f64)> = e.iter().filter_map(|(k, x)| x.as_f64().map(|x| (k, x))).collect();
            v.sort_by(|a, b| b.1.total_cmp(&a.1));
            v.into_iter().take(12).map(|(k, x)| serde_json::json!({ "element": k, "score": x })).collect::<Vec<_>>()
        });
        let mut v = serde_json::json!({
            "world": n("world"),
            "name": n("name"),
            "familyName": n("family"),
            "age": n("age"),
            "actionPointsLeft": n("ap"),
            "socialPointsLeft": n("sp"),
            "bornInYear": n("birthYear"),
            "alive": n("alive"),
            "causeOfDeath": n("cause"),
            "bestTier": l.pointer("/best/tier").cloned().unwrap_or_default(),
            "bestUniversalPower": l.pointer("/best/universal").cloned().unwrap_or_default(),
            "race": n("race"),
            "place": n("place"),
            "title": n("title"),
            "abilities": l.get("abilities").and_then(|t| t.as_array()).map(|t| t.iter().take(60).map(|x| serde_json::json!({ "id": x["id"], "level": x["lv"] })).collect::<Vec<_>>()),
            "wounds": l.get("wounds").and_then(|t| t.as_array()).map(|t| t.iter().take(20).map(|x| serde_json::json!({ "part": x["part"], "kind": x["kind"], "yearsToHeal": x["heal"] })).collect::<Vec<_>>()),
            "conditions": l.get("conditions").and_then(|t| t.as_array()).map(|t| t.iter().take(10).map(|x| x["id"].clone()).collect::<Vec<_>>()),
            "gear": l.get("gear").and_then(|t| t.as_array()).map(|t| t.iter().take(3).map(|x| serde_json::json!({ "slot": x["slot"], "name": x["name"], "rarity": x["rarity"] })).collect::<Vec<_>>()),
            "soulLives": l.pointer("/soul/lives").cloned().unwrap_or_default(),
            "path": l.pointer("/path/id").cloned().unwrap_or_default(),
            "pathRank": l.pointer("/path/rank").cloned().unwrap_or_default(),
            "stats": n("stats"),
            "skills": n("skills"),
            "willAwakened": l.pointer("/will/awake").cloned().unwrap_or_default(),
            "techniques": l.get("techs").and_then(|t| t.as_array()).map(|t| t.iter().map(|x| serde_json::json!({ "id": x["id"], "mastery": x["mastery"] })).collect::<Vec<_>>()),
            "renown": n("renown"),
            "wins": n("wins"),
            "losses": n("losses"),
            "generation": n("generation"),
            "peopleAlive": alive_people,
            "followers": followers,
            "seamsStudiedPercent": flags.and_then(|f| f.get("seams")).cloned().unwrap_or_default(),
            "worldsUnmadeThisLife": unmade,
            "karma": n("karma"),
            "start": n("start"),
            "whatIfTwists": n("branch"),
            "worldsBrokenOutOf": n("crossed"),
            "godFavour": l.get("favour").and_then(|f| f.as_object()).map(|f| {
                let mut v: Vec<(&String, f64)> = f.iter().filter_map(|(k, x)| x.as_f64().map(|x| (k, x))).collect();
                v.sort_by(|a, b| b.1.total_cmp(&a.1));
                v.into_iter().take(5).map(|(k, x)| serde_json::json!({ "god": k, "favour": x })).collect::<Vec<_>>()
            }),
            "judgment": l.pointer("/after/verdict").cloned().unwrap_or_default(),
            "loopMoments": l.get("anchors").and_then(|a| a.as_array()).map(|a| a.iter().map(|x| x["age"].clone()).collect::<Vec<_>>()),
        });
        // Since 0.23 (a second object: one json! this big hits the macro's limit).
        let more = serde_json::json!({
            "elements": elements,
            "elementsOpenedByTrying": n("elemOpen"),
            "spunStart": flags.and_then(|f| f.get("spun")).is_some(),
            "godModeStart": flags.and_then(|f| f.get("god")).is_some(),
            "ambition": l.pointer("/ambition/id").cloned().unwrap_or_default(),
            "ambitionSince": l.pointer("/ambition/since").cloned().unwrap_or_default(),
            "ambitionsFulfilled": ambitions_done,
            "noticesKept": l.get("notices").and_then(|x| x.as_array()).map_or(0, |x| x.len()),
        });
        if let (Some(o), serde_json::Value::Object(m)) = (v.as_object_mut(), more) {
            o.extend(m);
        }
        // Since 0.24: the ascent, spells, intrusion and work.
        let with = |p: &str| -> Vec<String> { flags.map_or(Vec::new(), |f| f.keys().filter_map(|k| k.strip_prefix(p).map(str::to_string)).collect()) };
        let ascent = serde_json::json!({
            "beingsBeaten": with("beat:"),
            "godsYielded": with("yielded:"),
            "godsSlain": with("slain:"),
            "spellsLearned": n("spells"),
            "realmsAndWorldsGivingLeave": with("leave:"),
            "worldsThatAcceptedYou": with("accepted:"),
            "intruder": l.get("intruder").filter(|x| x.is_object()).map(|x| serde_json::json!({ "world": x["world"], "acceptance": x["accept"], "acceptedAt": 10, "sealedAbilities": x["sealed"] })),
            "job": n("job"),
            "jobSkill": n("jobs"),
            "ore": flags.and_then(|f| f.get("ore")).cloned().unwrap_or_default(),
            "starIron": flags.and_then(|f| f.get("starIron")).cloned().unwrap_or_default(),
        });
        if let (Some(o), serde_json::Value::Object(m)) = (v.as_object_mut(), ascent) {
            o.extend(m);
        }
        // Since 0.25: the roads to the Undying. Where a death is hidden stays out: only how safe it is.
        let spirit = l.get("spirit").filter(|s| s.is_object() && s.get("ended").is_none_or(|e| e.is_null()));
        let sealed = {
            let all = l.get("sealed").and_then(|s| s.as_array()).map(|a| a.as_slice()).unwrap_or_default();
            let count = |key: &str, val: &str| all.iter().filter(|s| s.get(key).and_then(|x| x.as_str()) == Some(val)).count();
            serde_json::json!({
                "inGrimoire": count("how", "page"),
                "inYou": count("how", "self"),
                "people": count("kind", "person"),
                "beasts": count("kind", "beast"),
                "beings": count("kind", "being"),
                "gods": count("kind", "god"),
            })
        };
        let undying = serde_json::json!({
            "undyingRoads": l.pointer("/undying/roads").cloned().unwrap_or_else(|| serde_json::json!([])),
            "grudgebound": spirit.map(|s| {
                let dread = s["dread"].as_f64().unwrap_or(0.0);
                serde_json::json!({ "grade": spirit_grade(dread), "dread": s["dread"], "since": s["since"] })
            }),
            "bodiesWorn": l.pointer("/vessel/bodies").cloned().unwrap_or_else(|| serde_json::json!(0)),
            "hiddenDeath": l.get("hidden").filter(|h| h.is_object()).map(|h| serde_json::json!({ "safe": h["safe"] })),
            // Since 0.34 a pact has terms (power, years or a blade); one from before 0.34 is on the terms of years.
            "pact": l.get("pact").filter(|p| p.is_object()).map(|p| {
                serde_json::json!({ "kind": p["kind"], "with": p["with"], "knots": p["knots"], "of": 10, "terms": p.get("terms").filter(|t| t.is_string()).cloned().unwrap_or_else(|| serde_json::json!("years")) })
            }),
            // Since 0.34: a road walked to its end waits for the Last Hour (which road only).
            "lastHourWaiting": flags.and_then(|f| f.keys().find_map(|k| k.strip_prefix("cross:").map(|r| r.to_string()))),
            // Since 0.34: those you sealed, as counts only: never who they were.
            "sealed": sealed,
            // Since 0.34: one of a world's kinds (which world, the rank, how you came to it); never the head's name.
            "becoming": l.get("becoming").filter(|b| b.is_object()).map(|b| {
                let rank = b["rank"].as_u64().unwrap_or(0);
                serde_json::json!({ "world": b["world"], "rank": rank.min(4), "of": 4, "head": rank >= 4, "how": b["how"], "broke": b["rogue"] == true })
            }),
            "headsEnded": flags.map_or(0, |f| f.keys().filter(|k| k.starts_with("lord:ended:")).count()),
            "headsTaken": flags.map_or(0, |f| f.keys().filter(|k| k.starts_with("lord:taken:")).count()),
            "seals": l.get("seals").filter(|s| s.is_object()).map(|s| {
                serde_json::json!({
                    "mastery": s["art"],
                    "talismans": s["talismans"].as_array().map_or(0, |t| t.len()),
                    "prisonsOpened": s["opened"],
                    "taught": flags.is_some_and(|f| f.contains_key("seal:taught")),
                })
            }),
            "soulMovingLearned": flags.is_some_and(|f| f.contains_key("art:vessel")),
            "bornSoulAffinity": l.get("soulAff").cloned(),
            "taboo": flags.and_then(|f| f.get("taboo")).and_then(|t| t.as_f64()).unwrap_or(0.0),
            "vowToLiveOutDays": flags.is_some_and(|f| f.contains_key("vow:days")),
            "grudgeVow": flags.is_some_and(|f| f.contains_key("vow:grudge")),
        });
        if let (Some(o), serde_json::Value::Object(m)) = (v.as_object_mut(), undying) {
            o.extend(m);
        }
        // Since 0.25.1: the family (or clan) the life was born into, and how often an admin's
        // God's hand has touched it.
        v["bornInto"] = n("origin");
        v["godsHandUsed"] = serde_json::json!(flags.and_then(|f| f.get("godhand")).and_then(|n| n.as_f64()).unwrap_or(0.0));
        // Since 0.26: what multiplies the life's power, its talent, the world's arts it holds,
        // its rivals (traits, ages and power only, never names), what it has sensed, and how far
        // it has come in its world's story.
        let flag = |k: &str| flags.and_then(|f| f.get(k)).and_then(|n| n.as_f64()).unwrap_or(0.0);
        v["breakthroughs"] = serde_json::json!(flag("breaks"));
        v["breakthroughBar"] = serde_json::json!(flag("breakBar"));
        v["brinkSurges"] = serde_json::json!(flag("surges"));
        v["talentPercent"] = serde_json::json!(flags.and_then(|f| f.get("talent")).and_then(|n| n.as_f64()).unwrap_or(100.0));
        v["worldArts"] = serde_json::json!(l["abilities"]
            .as_array()
            .map(|a| a.iter().filter_map(|x| x["id"].as_str()).filter(|id| id.starts_with("art-")).collect::<Vec<_>>())
            .unwrap_or_default());
        v["rivals"] = serde_json::json!(l["people"]
            .as_array()
            .map(|p| {
                p.iter()
                    .filter(|x| x["role"] == "rival" && x["alive"] == true && x["power"].is_number())
                    .map(|x| serde_json::json!({ "trait": x["trait"], "age": x["age"], "power": x["power"], "metresAway": x["dist"] }))
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default());
        v["rivalsBeaten"] = serde_json::json!(flag("rivalWins"));
        v["awakeningsSensed"] = serde_json::json!(flag("sensed"));
        v["storyParts"] = serde_json::json!(flags
            .map(|f| {
                f.iter()
                    .filter(|(k, _)| k.starts_with("sc:") && k.matches(':').count() == 1)
                    .map(|(k, n)| (k[3..].to_string(), n.clone()))
                    .collect::<serde_json::Map<_, _>>()
            })
            .unwrap_or_default());
        // Since 0.27: fights turn by turn, the moves carried and their mastery, the mission
        // offices, the far realms and their Legends, and what fighting multiplies power by.
        // A fight under way or spoils waiting show only that they are there: the foe in them can
        // be a rival, and rival names stay out.
        let move_xp = l.pointer("/moves/xp").and_then(|x| x.as_object());
        let awakened = move_xp.map_or(0, |x| x.values().filter(|n| n.as_f64().unwrap_or(0.0) >= 150.0).count());
        v["fightsTurnByTurn"] = serde_json::json!(flag("manual") == 1.0);
        v["inAFight"] = serde_json::json!(l.get("battle").is_some_and(|b| b.is_object()));
        v["spoilsWaiting"] = serde_json::json!(l.get("spoils").is_some_and(|b| b.is_object()));
        v["movesCarried"] = l.pointer("/moves/eq").cloned().unwrap_or_else(|| serde_json::json!([]));
        v["movesLearned"] = serde_json::json!(l.pointer("/moves/learned").and_then(|x| x.as_array()).map_or(0, |x| x.len()));
        v["moveUses"] = serde_json::json!(move_xp.cloned().unwrap_or_default());
        v["movesAwakened"] = serde_json::json!(awakened);
        v["missionOffices"] = serde_json::json!(l
            .get("office")
            .and_then(|o| o.as_object())
            .map(|o| {
                o.iter()
                    .map(|(w, r)| (w.clone(), serde_json::json!({ "rank": r["rank"], "points": r["points"], "done": r["done"], "failed": r["failed"] })))
                    .collect::<serde_json::Map<_, _>>()
            })
            .unwrap_or_default());
        v["farRealmsReached"] = l.pointer("/far/realms").cloned().unwrap_or_else(|| serde_json::json!([]));
        v["legendsBeaten"] = serde_json::json!(with("legend:"));
        let feast = flag("feast").clamp(1.0, 4.0);
        let forged = flag("forged").min(30.0);
        v["battleGrowth"] = serde_json::json!({
            "feast": feast,
            "forged": forged,
            "awakened": awakened,
            "times": feast * 1.03_f64.powf(forged) * 1.04_f64.powi(awakened.min(15) as i32),
        });
        // Since 0.28: people's natures and how they feel about you, the chapter of the life, the
        // Chronicle, what the grandparents passed down, hunger and absorbing, and an encounter
        // waiting for an answer. Counts only: no names, no memory text, no Chronicle text, no foe.
        let people = l.get("people").and_then(|p| p.as_array()).cloned().unwrap_or_default();
        let living: Vec<&serde_json::Value> = people.iter().filter(|x| x["alive"] == true).collect();
        let mut natures = serde_json::Map::new();
        let mut feelings = serde_json::Map::new();
        for p in &living {
            let k = nature_of(p);
            let n = natures.get(&k).and_then(|n| n.as_u64()).unwrap_or(0) + 1;
            natures.insert(k, serde_json::json!(n));
            if let Some(f) = feeling_of(p) {
                let n = feelings.get(f).and_then(|n| n.as_u64()).unwrap_or(0) + 1;
                feelings.insert(f.to_string(), serde_json::json!(n));
            }
        }
        v["peopleByNature"] = serde_json::Value::Object(natures);
        v["peopleFeeling"] = serde_json::Value::Object(feelings);
        v["memoriesKept"] = serde_json::json!(people.iter().map(|p| p.get("mem").and_then(|m| m.as_array()).map_or(0, |m| m.len())).sum::<usize>());
        let stage = flag("stage").clamp(0.0, 4.0) as usize;
        let chapter = ["Childhood", "Youth", "Prime", "Elder years", "Twilight"][stage];
        v["chapter"] = serde_json::json!({ "number": stage + 1, "name": chapter });
        let chron = l.get("chron").and_then(|c| c.as_array()).cloned().unwrap_or_default();
        v["chronicle"] = serde_json::json!({
            "moments": chron.iter().filter(|e| e["kind"] != "chapter").count(),
            "deaths": chron.iter().filter(|e| e["kind"] == "death").count(),
            "chapters": chron.iter().filter(|e| e["kind"] == "chapter").count(),
        });
        v["grandparentsPassedDown"] = serde_json::json!(flag("anc") == 1.0);
        v["hunger"] = serde_json::json!(flag("hunger").clamp(0.0, 100.0));
        v["absorbSettlingYears"] = serde_json::json!(flag("digest").max(0.0));
        v["echoes"] = serde_json::json!(flag("echoes").max(0.0));
        v["tastesDevoured"] = serde_json::json!(flags.map_or(0, |f| f.keys().filter(|k| k.starts_with("taste:")).count()));
        v["encounterWaiting"] = serde_json::json!(l.pointer("/pending/event").and_then(|e| e.as_str()) == Some("encounter"));
        // Since 0.29: curses by id and count (never their story text), the movesets kept, and the
        // mission office's leads: whether one is under way and how many were seen through. Who is
        // behind a lead, and who beat you, stay out.
        let curses = l.get("curses").and_then(|c| c.as_array()).cloned().unwrap_or_default();
        let ended = l.get("cursesEnded").and_then(|c| c.as_array()).cloned().unwrap_or_default();
        v["curses"] = serde_json::json!({
            "on": curses.iter().filter_map(|c| c["id"].as_str()).collect::<Vec<_>>(),
            "fromGods": curses.iter().filter(|c| c["by"].is_string() && c["by"] != "mortal").count(),
            "broken": ended.iter().filter(|c| c["how"] == "broke").count(),
            "livedThrough": ended.iter().filter(|c| c["how"] == "lived").count(),
        });
        v["movesetsKept"] = serde_json::json!(l
            .pointer("/moves/sets")
            .and_then(|s| s.as_array())
            .map_or(0, |s| s.iter().filter(|x| x["ids"].as_array().is_some_and(|i| !i.is_empty())).count()));
        let offices = l.get("office").and_then(|o| o.as_object());
        v["missionLeadUnderWay"] = serde_json::json!(offices.is_some_and(|o| o.values().any(|r| r.get("chain").is_some_and(|c| c.is_object()))));
        v["missionLeadsSeenThrough"] = serde_json::json!(offices.map_or(0, |o| o.values().map(|r| r["chains"].as_u64().unwrap_or(0)).sum::<u64>()));
        // Since 0.30: the order served (its id, rank and merit), the bloodline (its id and how far
        // it has woken), the pages a tome has written and how many towns' own doings were done:
        // ids and counts only.
        v["order"] = l.get("order").filter(|o| o.is_object()).map_or(serde_json::Value::Null, |o| {
            serde_json::json!({ "id": o["id"], "rank": o["rank"], "merit": o["merit"] })
        });
        v["bloodline"] = l.get("line").filter(|o| o.is_object()).map_or(serde_json::Value::Null, |b| {
            serde_json::json!({ "id": b["id"], "stage": b["stage"] })
        });
        v["tomePages"] = serde_json::json!(flags.and_then(|f| f.get("tomePages")).and_then(|n| n.as_u64()).unwrap_or(0));
        v["townDoingsDone"] = serde_json::json!(flags.map_or(0, |f| f.keys().filter(|k| k.starts_with("town:")).count()));
        // Since 0.32: how many scenes of a life (threads) came up, and how many of the cast you know: counts, never
        // what a scene said or who they are.
        v["threadsMet"] = serde_json::json!(flags.map_or(0, |f| f.keys().filter(|k| k.starts_with("e:th:")).count()));
        v["castKnown"] = serde_json::json!(l.get("people").and_then(|p| p.as_array()).map_or(0, |p| p.iter().filter(|x| x["cast"].is_string()).count()));
        // Since 0.33: years lived (a body swap resets the age, not these), the challenges and the way of birth (ids),
        // how the world fought back (counts by pantheon and kind, never who came), the fight tally by kind and the
        // win streak, and how many children were taken in: counts and ids only.
        v["yearsLived"] = l.get("lived").cloned().unwrap_or(serde_json::Value::Null);
        v["yearsLivedEstimated"] = serde_json::json!(l.get("lived").is_none() || flag("livedEst") == 1.0);
        v["challenges"] = l.get("challenges").filter(|c| c.is_array()).cloned().unwrap_or_else(|| serde_json::json!([]));
        v["birth"] = l.get("birth").filter(|b| b.is_string()).cloned().unwrap_or(serde_json::Value::Null);
        v["reckoning"] = l.get("reckon").filter(|r| r.is_object()).map_or(serde_json::Value::Null, |r| {
            let pair = |k: &str| serde_json::json!({ "won": r[k]["won"].as_u64().unwrap_or(0), "lost": r[k]["lost"].as_u64().unwrap_or(0) });
            let wrath: serde_json::Map<String, serde_json::Value> = r["wrath"]
                .as_object()
                .map(|w| {
                    w.iter()
                        .map(|(p, x)| (p.clone(), serde_json::json!({ "times": x["heat"].as_u64().unwrap_or(0), "won": x["won"].as_u64().unwrap_or(0), "lost": x["lost"].as_u64().unwrap_or(0) })))
                        .collect()
                })
                .unwrap_or_default();
            serde_json::json!({ "wrath": wrath, "godsStruckFirst": pair("struck"), "sensedFromBeyond": pair("sensed"), "challengers": pair("drawn"), "veiled": r["veil"] == true })
        });
        v["fightTally"] = l.get("tally").filter(|t| t.is_object()).cloned().unwrap_or_else(|| serde_json::json!({}));
        v["winStreak"] = serde_json::json!({ "now": flag("streak").max(0.0), "best": flag("bestStreak").max(0.0) });
        v["childrenTakenIn"] = serde_json::json!(l.get("people").and_then(|p| p.as_array()).map_or(0, |p| p.iter().filter(|x| x["role"] == "child" && x["note"] == "taken in").count()));
        // Since 0.36: the world's wall (its rung, whether the life is past it, the tries), each of the world's own
        // regimens (sessions and scenes reached), and the Tome Kingdom's tome (its attribute, pages written, pages
        // chosen for its slots): ids and counts only.
        let traits: Vec<&str> = l.get("traits").and_then(|t| t.as_array()).map(|t| t.iter().filter_map(|x| x.as_str()).collect()).unwrap_or_default();
        let has = |t: &str| traits.contains(&t);
        let garden = l.get("techs").and_then(|t| t.as_array()).and_then(|t| t.iter().find(|x| x["id"] == "garden")).and_then(|x| x["mastery"].as_f64()).unwrap_or(0.0);
        let world = l.get("world").and_then(|w| w.as_str()).unwrap_or("");
        let wall: Option<(u32, bool)> = match world {
            "valleys" => Some((8, has("hermit-vein"))),
            "shore" => Some((7, has("true-release"))),
            "sands" => Some((6, has("relic"))),
            "tenka" => Some((9, has("god-ki"))),
            "grey" => Some((7, has("mantle"))),
            "lantern" => Some((9, has("demon"))),
            "capital" => Some((8, garden >= 30.0)),
            "wilds" => Some((8, has("life-vow"))),
            "grimoire" => Some((8, has("last-page"))),
            "heroes" => Some((9, has("ember"))),
            _ => None,
        };
        let beyond = has("divine") || l.get("abilities").and_then(|a| a.as_array()).is_some_and(|a| a.iter().any(|x| x["id"] == "unceilinged"));
        v["wall"] = wall.map_or(serde_json::Value::Null, |(at, past)| serde_json::json!({ "rung": at, "of": 10, "past": past || beyond, "tries": flag("wallTries").max(0.0) }));
        let mut regimens: Vec<serde_json::Value> = flags
            .map(|f| {
                f.iter()
                    .filter_map(|(k, x)| k.strip_prefix("reg:").and_then(|r| r.strip_suffix(":n")).map(|id| (id, x)))
                    .map(|(id, x)| serde_json::json!({ "id": id, "sessions": x.as_f64().unwrap_or(0.0), "scenes": f.get(&format!("reg:{id}:m")).and_then(|m| m.as_f64()).unwrap_or(0.0), "of": 3 }))
                    .collect()
            })
            .unwrap_or_default();
        regimens.sort_by(|a, b| a["id"].as_str().cmp(&b["id"].as_str()));
        v["regimens"] = serde_json::json!(regimens);
        v["regimensFinished"] = serde_json::json!(flags.map_or(0, |f| f.iter().filter(|(k, x)| k.starts_with("reg:") && k.ends_with(":m") && x.as_f64().unwrap_or(0.0) >= 3.0).count()));
        v["tome"] = if has("tome") {
            let attr = if has("null-blade") && flag("noEnergy") == 1.0 { serde_json::json!("Null") } else { l.pointer("/affinity/0").cloned().unwrap_or(serde_json::Value::Null) };
            serde_json::json!({
                "attribute": attr,
                "pagesWritten": flag("tomePages").clamp(0.0, 12.0),
                "of": 12,
                "pagesChosen": l.get("tomeBound").and_then(|b| b.as_array()).map(|b| b.iter().take(6).cloned().collect::<Vec<_>>()),
                "lastPage": has("last-page"),
            })
        } else {
            serde_json::Value::Null
        };
        // Since 0.37: the world's own underworld and heaven walked alive (floors of 3), whether its outer god is
        // beaten, how many worlds the soul has unmade toward the God of All Worlds, and whether this life is that god.
        let ever: std::collections::BTreeSet<&str> = flags.map_or_else(std::collections::BTreeSet::new, |f| {
            f.keys().filter_map(|k| k.strip_prefix("ever:").or_else(|| k.strip_prefix("unmade:"))).collect()
        });
        let all_god = flag("allGod") > 0.0 || l.get("abilities").and_then(|a| a.as_array()).is_some_and(|a| a.iter().any(|x| x["id"] == "god-of-all-worlds"));
        v["realms"] = serde_json::json!({
            "underworldFloors": flag(&format!("realm:{world}:under")).clamp(0.0, 3.0),
            "heavenTiers": flag(&format!("realm:{world}:heaven")).clamp(0.0, 3.0),
            "of": 3,
            "outerGodBeaten": flag(&format!("outer:{world}")) > 0.0,
            "worldsUnmadeTowardCrown": ever.len(),
            "godOfAllWorlds": all_god,
        });
        // Since 0.38: the cast of forty, as counts only (never their names): how many of this world's forty this life
        // has crossed paths with, how many are among its people now, and whose fates came and how many it stood through.
        let count = |p: &str| flags.map_or(0, |f| f.keys().filter(|k| k.starts_with(p)).count());
        v["cast"] = serde_json::json!({
            "metThisLife": count("met:") + count("cast:"),
            "ofForty": 40,
            "amongYourPeople": l.get("people").and_then(|p| p.as_array()).map_or(0, |p| p.iter().filter(|x| x["alive"] == true && x["cast"].is_string()).count()),
            "fatesCome": count("fate:"),
            "fatesStoodThrough": count("saved:"),
        });
        // Since 0.39: the schools of the world (流), as counts: schools joined, trials passed, steps and secret arts held.
        let held = |p: &str| l.get("abilities").and_then(|a| a.as_array()).map_or(0, |a| a.iter().filter(|x| x["id"].as_str().is_some_and(|id| id.starts_with(p))).count());
        v["schools"] = serde_json::json!({
            "joinedThisLife": count("school:"),
            "trialsPassed": flags.and_then(|f| f.get("schoolSteps")).and_then(|n| n.as_u64()).unwrap_or(0),
            "schoolStepsHeld": held("sch-"),
            "secretArtsHeld": held("secret-"),
            "schoolsInAll": 120,
            "secretArtsInAll": 60,
        });
        // Since 0.40: the dock under Age up, as counts only (an action's id can name a person the life knows).
        let dock = l.get("dock");
        v["dock"] = serde_json::json!({
            "pinned": dock.and_then(|d| d["pins"].as_array()).map_or(0, |p| p.len()),
            "pinsMax": 8,
            "againSet": dock.is_some_and(|d| d["last"].is_string()),
            "watching": dock.is_some_and(|d| d["watch"].is_string()),
        });
        v
    });
    let legacy = load_legacy().map(|g| {
        serde_json::json!({
            "openWorlds": g["open"],
            "legacyPoints": g["points"],
            "soulKarma": g["karma"],
            "livesCounted": g["lives"],
            "timeLoopCharges": g["loops"],
            "perks": g["bought"],
            "unmadeWorldsLivesToRegrow": g.get("unmade").cloned().unwrap_or_default(),
            "worldsEverUnmade": g.get("ash").cloned().unwrap_or_default(),
            "worldsUnmadeTowardCrown": g.get("unmadeEver").and_then(|u| u.as_array()).map_or(0, |u| u.len()),
            "timesCrowned": g.get("crowned").cloned().unwrap_or(serde_json::json!(0)),
            "feats": g.get("feats").and_then(|f| f.as_object()).map(|f| f.keys().cloned().collect::<Vec<_>>()),
            "collectionCount": g.get("found").and_then(|f| f.as_array()).map_or(0, |f| f.len()),
            "threadsEverMet": g.get("threads").and_then(|f| f.as_array()).map_or(0, |f| f.len()),
            "castEverMet": g.get("castMet").and_then(|f| f.as_array()).map_or(0, |f| f.len()),
            "castOfAll": 400,
            "abilitiesInAll": 1186,
            "recentJudgments": g.get("verdicts").and_then(|v| v.as_array()).map(|v| v.iter().rev().take(5).map(|x| serde_json::json!({ "world": x["world"], "verdict": x["verdict"], "points": x["points"] })).collect::<Vec<_>>()),
        })
    });
    let g = graveyard();
    let mut best = g.clone();
    best.sort_by(|a, b| b.tier.cmp(&a.tier).then(b.renown.cmp(&a.renown)));
    serde_json::json!({
        "playing": now,
        "legacy": legacy,
        "worlds": WORLDS,
        "livesEnded": g.len(),
        // Since 0.31: how many lives are set aside on the shelf (a count: not who they are).
        "livesSetAside": shelf().len(),
        "bestLives": best.iter().take(5).map(|e| serde_json::json!({
            "name": e.name, "world": e.world_name, "age": e.age, "tier": e.tier_name, "rank": e.rank, "cause": e.cause,
            "universalPower": e.universal, "universalRank": e.rank_name, "title": e.title, "bestSkills": e.skills,
        })).collect::<Vec<_>>(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn life(world: &str, name: &str) -> serde_json::Value {
        serde_json::json!({
            "v": 1, "id": "abc", "world": world, "name": name, "family": "Marrow", "age": 12, "birthYear": 950, "ap": 2, "sp": 1,
            "alive": true, "rng": 12345, "best": { "tier": 3, "rating": 70 }, "path": { "id": "village", "rank": 1, "since": 960 },
            "stats": { "body": 30, "spirit": 20 }, "techs": [{ "id": "flicker", "mastery": 40 }],
            "people": [{ "alive": true }, { "alive": false }], "will": { "awake": ["sense"] },
            "abilities": [{ "id": "spell-eater", "lv": 4, "xp": 3 }], "wounds": [{ "part": "arms", "kind": "cut", "sev": 1, "heal": 1 }],
            "soul": { "lives": 2, "power": 30 },
            "log": [{ "text": "A private-looking story line", "age": 3 }],
        })
    }

    fn grave(name: &str, tier: u32) -> GraveEntry {
        GraveEntry {
            name: name.into(),
            world: "tenka".into(),
            world_name: "Tenka, Under-Heaven".into(),
            born: 900,
            died: 970,
            age: 70,
            cause: "old age, at last.".into(),
            tier,
            tier_name: "Master".into(),
            rank: String::new(),
            renown: 10,
            founded: vec![],
            generation: 1,
            at: 0,
            universal: 2400,
            rank_name: "SS".into(),
            title: "First Win".into(),
            skills: vec!["Fate Thread".into()],
            soul_lives: 1,
        }
    }

    #[test]
    fn saves_round_trip_and_bad_saves_are_refused() {
        with_temp_data_dir(|| {
            assert!(load().is_none());
            let l = life("valleys", "Hana");
            save(&l).unwrap();
            assert_eq!(load().unwrap(), l);

            for (bad, why) in [
                (serde_json::json!([1, 2]), "isn't a life"),
                (serde_json::json!({ "v": 2, "world": "valleys" }), "different version"),
                (life("narnia", "Hana"), "doesn't know"),
                (life("valleys", " "), "name"),
                (life("valleys", &"x".repeat(41)), "name"),
            ] {
                assert!(save(&bad).unwrap_err().contains(why), "{bad}");
            }
            let mut no_seed = life("valleys", "Hana");
            no_seed.as_object_mut().unwrap().remove("rng");
            assert!(save(&no_seed).unwrap_err().contains("missing"));
            // The good save is still there.
            assert_eq!(load().unwrap(), l);

            let mut huge = life("valleys", "Hana");
            huge["log"] = serde_json::json!("x".repeat(SAVE_MAX));
            assert!(save(&huge).unwrap_err().contains("too big"));

            // A broken file on disk loads as no life, not a crash.
            fs::write(save_path(), b"{ not json").unwrap();
            assert!(load().is_none());

            abandon().unwrap();
            abandon().unwrap();
            assert!(load().is_none());
        });
    }

    #[test]
    fn the_graveyard_keeps_the_newest_and_cleans_what_it_stores() {
        with_temp_data_dir(|| {
            assert!(graveyard().is_empty());
            let mut weird = grave("Ren\u{7}\nTakeda", 14);
            weird.cause = "c".repeat(500);
            weird.generation = 0;
            weird.skills = vec!["a".into(), "b".into(), "c".into(), "d".into()];
            weird.rank_name = "\u{7}S".repeat(30);
            let g = bury(weird).unwrap();
            assert_eq!(g[0].skills.len(), 3);
            assert_eq!(g[0].rank_name.chars().count(), 20);
            assert!(!g[0].rank_name.contains('\u{7}'));
            assert_eq!(g[0].name, "RenTakeda");
            assert_eq!(g[0].tier, 11);
            assert_eq!(g[0].cause.len(), 200);
            assert_eq!(g[0].generation, 1);
            assert!(g[0].at > 0);

            let mut far = grave("Ana", 2);
            far.world = "narnia".into();
            assert!(bury(far).is_err());
            assert!(bury(grave("  ", 2)).is_err());

            for i in 0..GRAVES_MAX + 5 {
                bury(grave(&format!("Life {i}"), 1)).unwrap();
            }
            let g = graveyard();
            assert_eq!(g.len(), GRAVES_MAX);
            assert_eq!(g[0].name, format!("Life {}", GRAVES_MAX + 4));

            // Clearing the graveyard leaves the life being played.
            save(&life("heroes", "Kenta")).unwrap();
            clear_graveyard().unwrap();
            assert!(graveyard().is_empty());
            assert!(load().is_some());
        });
    }

    #[test]
    fn graves_from_before_the_one_ladder_still_read() {
        let old = r#"{"name":"Rin","world":"valleys","worldName":"The Hidden Valleys","born":1,"died":70,"age":69,"cause":"x","tier":5,"tierName":"Blade"}"#;
        let g: GraveEntry = serde_json::from_str(old).unwrap();
        assert_eq!(g.universal, 0);
        assert!(g.rank_name.is_empty() && g.skills.is_empty());
        assert_eq!(g.generation, 1);
    }

    #[test]
    fn ask_gets_game_facts_but_not_the_story() {
        with_temp_data_dir(|| {
            let v = for_claude();
            assert!(v["playing"].is_null());
            assert_eq!(v["livesEnded"], 0);

            save(&life("valleys", "Hana")).unwrap();
            bury(grave("Old One", 4)).unwrap();
            bury(grave("Best One", 9)).unwrap();
            let v = for_claude();
            assert_eq!(v["playing"]["name"], "Hana");
            assert_eq!(v["playing"]["familyName"], "Marrow");
            assert_eq!(v["playing"]["actionPointsLeft"], 2);
            assert_eq!(v["playing"]["socialPointsLeft"], 1);
            assert_eq!(v["playing"]["bestTier"], 3);
            assert_eq!(v["playing"]["path"], "village");
            assert_eq!(v["playing"]["peopleAlive"], 1);
            assert_eq!(v["playing"]["willAwakened"][0], "sense");
            assert_eq!(v["livesEnded"], 2);
            assert_eq!(v["bestLives"][0]["name"], "Best One");
            assert_eq!(v["bestLives"][0]["universalRank"], "SS");
            assert_eq!(v["playing"]["abilities"][0]["id"], "spell-eater");
            assert_eq!(v["playing"]["wounds"][0]["part"], "arms");
            assert_eq!(v["playing"]["soulLives"], 2);
            let text = v.to_string();
            assert!(!text.contains("private-looking"), "{text}");
            assert!(!text.contains("rng"));
        });
    }

    fn legacy() -> serde_json::Value {
        serde_json::json!({
            "v": 1, "open": ["valleys", "lantern"], "points": 42, "earned": 60, "bought": { "compass": 1 },
            "karma": 18, "loops": 1, "lives": 3, "settled": ["life-a", "life-b"],
            "verdicts": [{ "name": "Hana Marrow", "world": "valleys", "verdict": "rise", "points": 30 }],
        })
    }

    #[test]
    fn the_legacy_saves_loads_and_clears() {
        with_temp_data_dir(|| {
            assert!(load_legacy().is_none());
            save_legacy(&legacy()).unwrap();
            assert_eq!(load_legacy().unwrap()["points"], 42);
            assert_eq!(load_legacy().unwrap()["open"][1], "lantern");
            clear_legacy().unwrap();
            assert!(load_legacy().is_none());
            clear_legacy().unwrap();
        });
    }

    #[test]
    fn a_broken_legacy_is_refused() {
        with_temp_data_dir(|| {
            let mut g = legacy();
            g["open"] = serde_json::json!(["valleys", "atlantis"]);
            assert!(save_legacy(&g).unwrap_err().contains("doesn't know"));
            let mut g = legacy();
            g["points"] = serde_json::json!(-5);
            assert!(save_legacy(&g).is_err());
            let mut g = legacy();
            g["karma"] = serde_json::json!(140);
            assert!(save_legacy(&g).is_err());
            let mut g = legacy();
            g["loops"] = serde_json::json!(9);
            assert!(save_legacy(&g).is_err());
            let mut g = legacy();
            g["v"] = serde_json::json!(2);
            assert!(save_legacy(&g).is_err());
            let mut g = legacy();
            g["junk"] = serde_json::json!("x".repeat(LEGACY_MAX));
            assert!(save_legacy(&g).unwrap_err().contains("too big"));
            // A file written by hand that's broken isn't loaded.
            fs::create_dir_all(dir()).unwrap();
            fs::write(legacy_path(), b"{\"v\":1,\"open\":[\"nowhere\"],\"points\":1,\"karma\":0,\"loops\":0}").unwrap();
            assert!(load_legacy().is_none());
        });
    }

    #[test]
    fn ask_gets_the_legacy_and_karma_but_not_loop_snapshots() {
        with_temp_data_dir(|| {
            let mut l = life("valleys", "Hana");
            l["karma"] = serde_json::json!(31);
            l["branch"] = serde_json::json!(["valleys/no-war"]);
            l["favour"] = serde_json::json!({ "thor": 12, "athena": 44, "loki": 3 });
            l["anchors"] = serde_json::json!([{ "age": 6, "year": 956, "at": "{\"secretSnapshot\":true}" }]);
            save(&l).unwrap();
            save_legacy(&legacy()).unwrap();
            let v = for_claude();
            assert_eq!(v["playing"]["karma"], 31);
            assert_eq!(v["playing"]["whatIfTwists"][0], "valleys/no-war");
            assert_eq!(v["playing"]["godFavour"][0]["god"], "athena");
            assert_eq!(v["playing"]["loopMoments"][0], 6);
            assert_eq!(v["legacy"]["legacyPoints"], 42);
            assert_eq!(v["legacy"]["openWorlds"][0], "valleys");
            assert_eq!(v["legacy"]["recentJudgments"][0]["verdict"], "rise");
            let text = v.to_string();
            assert!(!text.contains("secretSnapshot"), "{text}");
            assert!(!text.contains("Hana Marrow"), "judgment names stay out: {text}");
        });
    }

    #[test]
    fn ask_sees_the_team_by_count_the_seams_and_unmade_worlds() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Rin");
            l["people"] = serde_json::json!([
                { "alive": true, "role": "follower", "name": "Secret Follower" },
                { "alive": true, "role": "follower", "name": "Other Follower" },
                { "alive": false, "role": "follower", "name": "Gone Follower" },
                { "alive": true, "role": "mother", "name": "Mum" }
            ]);
            l["flags"] = serde_json::json!({ "seams": 64, "unmade:sands": 1, "brinks": 1 });
            save(&l).unwrap();
            let mut g = legacy();
            g["unmade"] = serde_json::json!({ "sands": 3 });
            g["ash"] = serde_json::json!(1);
            save_legacy(&g).unwrap();
            let v = for_claude();
            assert_eq!(v["playing"]["followers"], 2);
            assert_eq!(v["playing"]["seamsStudiedPercent"], 64);
            assert_eq!(v["playing"]["worldsUnmadeThisLife"][0], "sands");
            assert_eq!(v["legacy"]["unmadeWorldsLivesToRegrow"]["sands"], 3);
            assert_eq!(v["legacy"]["worldsEverUnmade"], 1);
            let text = v.to_string();
            assert!(!text.contains("Secret Follower"), "followers' names stay out: {text}");
        });
    }

    #[test]
    fn ask_sees_elements_ambitions_feats_and_the_collection_but_not_notice_text() {
        with_temp_data_dir(|| {
            let mut l = life("grimoire", "Mira");
            l["elem"] = serde_json::json!({ "fire": 40, "star": 250, "water": 75 });
            l["elemOpen"] = serde_json::json!(["fire"]);
            l["ambition"] = serde_json::json!({ "id": "fortune", "since": 14 });
            l["flags"] = serde_json::json!({ "spun": 1, "amb:summit": 1, "godhand": 3, "breaks": 2, "breakBar": 40.5, "surges": 1, "talent": 150, "sensed": 3, "rivalWins": 1, "sc:shrine-box": 2, "sc:shrine-box:at": 19 });
            l["abilities"] = serde_json::json!([{ "id": "art-capital-outflow", "lv": 2, "xp": 0 }, { "id": "iron-gut", "lv": 1, "xp": 0 }]);
            l["people"] = serde_json::json!([{ "id": "p1", "name": "A Secret Name", "role": "rival", "alive": true, "age": 30, "trait": "prodigy", "power": 480, "dist": 900 }]);
            l["origin"] = serde_json::json!("clan-clock");
            l["notices"] = serde_json::json!([{ "age": 12, "year": 962, "title": "You chose: A private-looking notice", "parts": [["Mood", 3]], "levels": [] }]);
            save(&l).unwrap();
            let mut g = legacy();
            g["feats"] = serde_json::json!({ "first-win": 1, "rising": 2 });
            g["found"] = serde_json::json!(["soft-step", "flame-touch", "iron-heart"]);
            save_legacy(&g).unwrap();
            let v = for_claude();
            assert_eq!(v["playing"]["elements"][0]["element"], "star");
            assert_eq!(v["playing"]["elements"][0]["score"], 250.0);
            assert_eq!(v["playing"]["elementsOpenedByTrying"][0], "fire");
            assert_eq!(v["playing"]["spunStart"], true);
            assert_eq!(v["playing"]["godModeStart"], false);
            assert_eq!(v["playing"]["godsHandUsed"], 3.0);
            assert_eq!(v["playing"]["breakthroughs"], 2.0);
            assert_eq!(v["playing"]["breakthroughBar"], 40.5);
            assert_eq!(v["playing"]["brinkSurges"], 1.0);
            assert_eq!(v["playing"]["talentPercent"], 150.0);
            assert_eq!(v["playing"]["worldArts"], serde_json::json!(["art-capital-outflow"]));
            assert_eq!(v["playing"]["rivals"][0]["trait"], "prodigy");
            assert_eq!(v["playing"]["rivals"][0]["power"], 480);
            assert_eq!(v["playing"]["rivalsBeaten"], 1.0);
            assert_eq!(v["playing"]["awakeningsSensed"], 3.0);
            assert_eq!(v["playing"]["storyParts"], serde_json::json!({ "shrine-box": 2 }));
            assert!(!v.to_string().contains("A Secret Name"), "rival names stay out of Ask");
            assert_eq!(v["playing"]["bornInto"], "clan-clock");
            assert_eq!(v["playing"]["ambition"], "fortune");
            assert_eq!(v["playing"]["ambitionsFulfilled"][0], "summit");
            assert_eq!(v["playing"]["noticesKept"], 1);
            assert_eq!(v["legacy"]["feats"].as_array().unwrap().len(), 2);
            assert_eq!(v["legacy"]["collectionCount"], 3);
            let text = v.to_string();
            assert!(!text.contains("private-looking notice"), "notice text stays out: {text}");
        });
    }

    #[test]
    fn ask_sees_moves_offices_far_realms_and_battle_growth_but_no_foe_names() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            l["flags"] = serde_json::json!({ "manual": 1, "feast": 1.5, "forged": 2, "legend:hour-keeper": 1 });
            l["moves"] = serde_json::json!({ "eq": ["strike-tech", "folded-step"], "learned": ["folded-step"], "xp": { "folded-step": 160, "strike-tech": 12 } });
            l["office"] = serde_json::json!({ "tenka": { "rank": 2, "points": 75, "done": 9, "failed": 1, "year": 990, "taken": ["m1"] } });
            l["far"] = serde_json::json!({ "realms": ["hourglass"], "met": ["hour-keeper"] });
            l["battle"] = serde_json::json!({ "title": "Fight: A Secret Rival", "fighters": [{ "name": "A Secret Rival" }] });
            l["spoils"] = serde_json::json!({ "foe": "A Secret Rival", "moves": [], "skills": [] });
            save(&l).unwrap();
            let v = for_claude();
            let p = &v["playing"];
            assert_eq!(p["fightsTurnByTurn"], true);
            assert_eq!(p["inAFight"], true);
            assert_eq!(p["spoilsWaiting"], true);
            assert_eq!(p["movesCarried"], serde_json::json!(["strike-tech", "folded-step"]));
            assert_eq!(p["movesLearned"], 1);
            assert_eq!(p["moveUses"]["folded-step"], 160);
            assert_eq!(p["movesAwakened"], 1);
            assert_eq!(p["missionOffices"]["tenka"], serde_json::json!({ "rank": 2, "points": 75, "done": 9, "failed": 1 }));
            assert_eq!(p["farRealmsReached"], serde_json::json!(["hourglass"]));
            assert_eq!(p["legendsBeaten"], serde_json::json!(["hour-keeper"]));
            assert_eq!(p["battleGrowth"]["feast"], 1.5);
            assert_eq!(p["battleGrowth"]["awakened"], 1);
            let times = p["battleGrowth"]["times"].as_f64().unwrap();
            assert!((times - 1.5 * 1.03_f64.powi(2) * 1.04).abs() < 1e-9, "{times}");
            let text = v.to_string();
            assert!(!text.contains("A Secret Rival"), "names in a fight stay out of Ask: {text}");
        });
    }

    #[test]
    fn ask_sees_natures_feelings_chapters_and_the_chronicle_as_counts_only() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            l["flags"] = serde_json::json!({ "stage": 2, "anc": 1, "hunger": 30, "digest": 1, "echoes": 1, "taste:proud": 2 });
            l["people"] = serde_json::json!([
                { "id": "p1-1", "name": "Hidden Mother Name", "role": "mother", "alive": true, "bond": 80, "nature": "kind", "mem": [{ "age": 9, "what": "A private memory" }] },
                { "id": "p2-2", "name": "Hidden Rival Name", "role": "rival", "alive": true, "bond": 10, "nature": "proud", "rel": { "trust": 0, "fear": 0, "respect": 10, "grudge": 70 }, "mem": [{ "age": 20, "what": "You beat them" }, { "age": 21, "what": "Again" }] },
                { "id": "p3-3", "name": "Gone", "role": "friend", "alive": false, "bond": 50 }
            ]);
            l["chron"] = serde_json::json!([
                { "age": 0, "stage": 0, "text": "Childhood begins.", "kind": "chapter" },
                { "age": 12, "stage": 0, "text": "A secret chronicle line", "kind": "power" },
                { "age": 14, "stage": 1, "text": "Youth begins.", "kind": "chapter" },
                { "age": 15, "stage": 1, "text": "You killed someone", "kind": "death" }
            ]);
            l["pending"] = serde_json::json!({ "event": "encounter", "text": "Hidden Rival Name blocks your way", "options": [], "data": { "foe": "{\"name\":\"Hidden Rival Name\"}" } });
            save(&l).unwrap();
            let v = for_claude();
            let p = &v["playing"];
            assert_eq!(p["peopleByNature"], serde_json::json!({ "kind": 1, "proud": 1 }));
            assert_eq!(p["peopleFeeling"], serde_json::json!({ "trusting": 1, "grudging": 1 }));
            assert_eq!(p["memoriesKept"], 3);
            assert_eq!(p["chapter"], serde_json::json!({ "number": 3, "name": "Prime" }));
            assert_eq!(p["chronicle"], serde_json::json!({ "moments": 2, "deaths": 1, "chapters": 2 }));
            assert_eq!(p["grandparentsPassedDown"], true);
            assert_eq!(p["hunger"], 30.0);
            assert_eq!(p["absorbSettlingYears"], 1.0);
            assert_eq!(p["tastesDevoured"], 1);
            assert_eq!(p["encounterWaiting"], true);
            let text = v.to_string();
            for secret in ["Hidden Mother Name", "Hidden Rival Name", "A private memory", "A secret chronicle line", "You killed someone"] {
                assert!(!text.contains(secret), "{secret} stays out of Ask: {text}");
            }
        });
    }

    #[test]
    fn ask_sees_curses_movesets_and_leads_as_ids_and_counts_only() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            l["curses"] = serde_json::json!([
                { "id": "eagle", "by": "zeus", "since": 20, "left": 11, "tries": 1 },
                { "id": "evil-eye", "by": "mortal", "since": 21, "left": 2, "tries": 0 }
            ]);
            l["cursesEnded"] = serde_json::json!([{ "id": "ring", "by": "loki", "how": "lived", "age": 19 }, { "id": "knot", "by": "mortal", "how": "broke", "age": 18 }]);
            l["moves"] = serde_json::json!({ "eq": ["a"], "learned": [], "xp": {}, "sets": [{ "name": "My Secret Set Name", "ids": ["a", "b"] }, { "name": "", "ids": [] }] });
            l["office"] = serde_json::json!({ "tenka": { "rank": 3, "points": 140, "done": 20, "failed": 2, "chains": 2, "chain": { "step": 2, "boss": "Hidden Boss Name", "rank": 4, "from": "A secret mission title" } } });
            l["lostTo"] = serde_json::json!([{ "foe": "Hidden Foe Name", "age": 20 }]);
            save(&l).unwrap();
            let v = for_claude();
            let p = &v["playing"];
            assert_eq!(p["curses"], serde_json::json!({ "on": ["eagle", "evil-eye"], "fromGods": 1, "broken": 1, "livedThrough": 1 }));
            assert_eq!(p["movesetsKept"], 1);
            assert_eq!(p["missionLeadUnderWay"], true);
            assert_eq!(p["missionLeadsSeenThrough"], 2);
            let text = v.to_string();
            for secret in ["My Secret Set Name", "Hidden Boss Name", "A secret mission title", "Hidden Foe Name"] {
                assert!(!text.contains(secret), "{secret} stays out of Ask: {text}");
            }
        });
    }

    #[test]
    fn ask_sees_the_order_bloodline_pages_and_towns_as_ids_and_counts() {
        with_temp_data_dir(|| {
            let mut l = life("grimoire", "Aoi");
            l["order"] = serde_json::json!({ "id": "patchwork", "rank": 2, "merit": 19, "joined": 516 });
            l["line"] = serde_json::json!({ "id": "page-sight", "stage": 1, "wins": 2 });
            l["flags"]["tomePages"] = serde_json::json!(4);
            l["flags"]["town:grimoire/market-town"] = serde_json::json!(516);
            l["flags"]["town:grimoire/barracks"] = serde_json::json!(517);
            save(&l).unwrap();
            let p = &for_claude()["playing"];
            assert_eq!(p["order"], serde_json::json!({ "id": "patchwork", "rank": 2, "merit": 19 }));
            assert_eq!(p["bloodline"], serde_json::json!({ "id": "page-sight", "stage": 1 }));
            assert_eq!(p["tomePages"], 4);
            assert_eq!(p["townDoingsDone"], 2);
        });
    }

    #[test]
    fn ask_sees_years_lived_challenges_and_how_the_world_fought_back_as_counts() {
        with_temp_data_dir(|| {
            let mut l = life("grimoire", "Aoi");
            l["age"] = serde_json::json!(21);
            l["lived"] = serde_json::json!(452);
            l["challenges"] = serde_json::json!(["solo", "hunted"]);
            l["birth"] = serde_json::json!("storm");
            l["reckon"] = serde_json::json!({
                "wrath": { "greek": { "heat": 3, "quiet": 460, "won": 2, "lost": 1 } },
                "struck": { "won": 1, "lost": 0, "quiet": 0 },
                "sensed": { "won": 0, "lost": 1, "quiet": 456 },
                "drawn": { "won": 4, "lost": 0, "quiet": 0 },
                "veil": true
            });
            l["tally"] = serde_json::json!({ "won:god": 3, "lost:god": 1, "bound": 2 });
            l["flags"]["streak"] = serde_json::json!(7);
            l["flags"]["bestStreak"] = serde_json::json!(31);
            l["people"] = serde_json::json!([{ "alive": true, "name": "Secret Child", "role": "child", "note": "taken in" }]);
            l["log"] = serde_json::json!([{ "age": 20, "text": "The Grey Assessor came for you", "tone": "bad" }]);
            save(&l).unwrap();
            let v = for_claude();
            let p = &v["playing"];
            assert_eq!(p["yearsLived"], 452);
            assert_eq!(p["yearsLivedEstimated"], false);
            assert_eq!(p["challenges"], serde_json::json!(["solo", "hunted"]));
            assert_eq!(p["birth"], "storm");
            assert_eq!(p["reckoning"]["wrath"]["greek"], serde_json::json!({ "times": 3, "won": 2, "lost": 1 }));
            assert_eq!(p["reckoning"]["godsStruckFirst"], serde_json::json!({ "won": 1, "lost": 0 }));
            assert_eq!(p["reckoning"]["sensedFromBeyond"]["lost"], 1);
            assert_eq!(p["reckoning"]["challengers"]["won"], 4);
            assert_eq!(p["reckoning"]["veiled"], true);
            assert_eq!(p["fightTally"]["won:god"], 3);
            assert_eq!(p["winStreak"], serde_json::json!({ "now": 7.0, "best": 31.0 }));
            assert_eq!(p["childrenTakenIn"], 1);
            let text = v.to_string();
            for secret in ["Secret Child", "Grey Assessor"] {
                assert!(!text.contains(secret), "{secret} stays out of Ask: {text}");
            }
            // An old save never counted the years: Ask is told it's an estimate.
            let mut old = life("tenka", "Ren");
            old["age"] = serde_json::json!(40);
            save(&old).unwrap();
            assert_eq!(for_claude()["playing"]["yearsLivedEstimated"], true);
        });
    }

    #[test]
    fn ask_sees_how_many_scenes_came_up_and_not_what_they_said() {
        with_temp_data_dir(|| {
            let mut l = life("valleys", "Aoi");
            l["flags"]["e:th:valleys:cast-suzume-1"] = serde_json::json!(1);
            l["flags"]["e:th:stage-bully"] = serde_json::json!(1);
            l["flags"]["cast:suzume"] = serde_json::json!(1);
            l["people"] = serde_json::json!([
                { "alive": true, "name": "Secret Cast Name", "role": "rival", "cast": "suzume", "note": "A secret cast note" },
                { "alive": true, "name": "Someone Else", "role": "friend" }
            ]);
            l["log"] = serde_json::json!([{ "age": 9, "text": "A secret scene line", "tone": "plain" }]);
            save(&l).unwrap();
            let v = for_claude();
            assert_eq!(v["playing"]["threadsMet"], 2);
            assert_eq!(v["playing"]["castKnown"], 1);
            let text = v.to_string();
            for secret in ["Secret Cast Name", "A secret cast note", "A secret scene line", "suzume"] {
                assert!(!text.contains(secret), "{secret} stays out of Ask: {text}");
            }
        });
    }

    #[test]
    fn nature_of_matches_the_game() {
        // natures.ts works a nature out with FNV-1a over the id; these were checked against it.
        let n = |id: &str| nature_of(&serde_json::json!({ "id": id }));
        assert_eq!(n("p1-123456"), "calm");
        assert_eq!(n("p7-42"), "greedy");
        assert_eq!(nature_of(&serde_json::json!({ "id": "x", "nature": "calm" })), "calm");
    }

    #[test]
    fn ask_sees_the_ascent_spells_intrusion_and_work() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            l["flags"] = serde_json::json!({ "beat:cinder-imp": 1, "yielded:zeus": 1, "slain:loki": 1, "leave:hells": 1, "accepted:valleys": 1, "ore": 6, "starIron": 1 });
            l["spells"] = serde_json::json!(["sp-ember-spit"]);
            l["intruder"] = serde_json::json!({ "world": "tenka", "since": 980, "accept": 3, "sealed": ["wall-breaker"] });
            l["job"] = serde_json::json!("miner");
            l["jobs"] = serde_json::json!({ "miner": 55 });
            save(&l).unwrap();
            let v = for_claude();
            let p = &v["playing"];
            assert_eq!(p["beingsBeaten"][0], "cinder-imp");
            assert_eq!(p["godsYielded"][0], "zeus");
            assert_eq!(p["godsSlain"][0], "loki");
            assert_eq!(p["spellsLearned"][0], "sp-ember-spit");
            assert_eq!(p["realmsAndWorldsGivingLeave"][0], "hells");
            assert_eq!(p["worldsThatAcceptedYou"][0], "valleys");
            assert_eq!(p["intruder"]["world"], "tenka");
            assert_eq!(p["intruder"]["acceptance"], 3);
            assert_eq!(p["job"], "miner");
            assert_eq!(p["jobSkill"]["miner"], 55);
            assert_eq!(p["ore"], 6);
            // What came before is still there.
            assert_eq!(p["world"], "tenka");
            assert!(p.get("elements").is_some());
        });
    }

    #[test]
    fn ask_sees_the_undying_but_not_where_a_death_is_hidden() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            l["flags"] = serde_json::json!({ "vow:grudge": 20, "seal:taught": 1, "art:vessel": 1, "taboo": 5 });
            l["soulAff"] = serde_json::json!(47);
            l["undying"] = serde_json::json!({ "roads": ["hidden", "vessel"], "since": 40 });
            l["spirit"] = serde_json::json!({ "since": 41, "dread": 55 });
            l["vessel"] = serde_json::json!({ "bodies": 2, "since": 22 });
            l["hidden"] = serde_json::json!({ "in": "needle", "safe": 70, "since": 40 });
            l["pact"] = serde_json::json!({ "with": "brand-fiend", "kind": "pact", "knots": 4, "since": 35 });
            l["seals"] = serde_json::json!({ "art": 64, "talismans": ["cinder-imp", "lamp-herald"], "opened": ["bell-falls"] });
            save(&l).unwrap();
            let v = for_claude();
            let p = &v["playing"];
            assert_eq!(p["undyingRoads"][1], "vessel");
            assert_eq!(p["grudgebound"]["grade"], "Grudge-Lord");
            assert_eq!(p["grudgebound"]["dread"], 55);
            assert_eq!(p["bodiesWorn"], 2);
            assert_eq!(p["hiddenDeath"]["safe"], 70);
            assert_eq!(p["seals"]["taught"], true);
            assert_eq!(p["soulMovingLearned"], true);
            assert_eq!(p["bornSoulAffinity"], 47);
            assert_eq!(p["taboo"], 5.0);
            assert_eq!(p["pact"]["knots"], 4);
            assert_eq!(p["pact"]["kind"], "pact");
            assert_eq!(p["seals"]["mastery"], 64);
            assert_eq!(p["seals"]["talismans"], 2);
            assert_eq!(p["seals"]["prisonsOpened"][0], "bell-falls");
            assert_eq!(p["grudgeVow"], true);
            assert_eq!(p["vowToLiveOutDays"], false);
            assert!(!v.to_string().contains("needle"), "where a death is hidden stays out");
            assert_eq!(p["pact"]["terms"], "years", "a pact from before 0.34 is on the terms of years");
            assert!(p["lastHourWaiting"].is_null());
            assert_eq!(p["sealed"]["inYou"], 0);
            // Since 0.34: sealed counts, the pact's terms and the Last Hour; never who was sealed.
            l["pact"] = serde_json::json!({ "with": "sealed:self-1", "kind": "pact", "knots": 0, "since": 35, "terms": "blade", "name": "Brand Fiend", "tier": 3 });
            l["flags"]["cross:pact"] = serde_json::json!(41);
            l["sealed"] = serde_json::json!([
                { "id": "self-1", "name": "the Brand Fiend", "how": "self", "kind": "being", "power": 1.1, "tags": ["demon"], "at": 30 },
                { "id": "page-1", "name": "Haruto Ise", "how": "page", "kind": "person", "power": 0.8, "tags": [], "at": 31 },
                { "id": "page-2", "name": "a grey wolf", "how": "page", "kind": "beast", "power": 0.4, "tags": [], "at": 32 }
            ]);
            save(&l).unwrap();
            let v = for_claude();
            let p = &v["playing"];
            assert_eq!(p["pact"]["terms"], "blade");
            assert_eq!(p["lastHourWaiting"], "pact");
            assert_eq!(p["sealed"]["inGrimoire"], 2);
            assert_eq!(p["sealed"]["inYou"], 1);
            assert_eq!(p["sealed"]["people"], 1);
            assert_eq!(p["sealed"]["beings"], 1);
            assert!(!v.to_string().contains("Haruto"), "who you sealed stays out");
            assert!(p["becoming"].is_null());
            assert_eq!(p["headsEnded"], 0);
            // Since 0.34: a world's kind, by rank and how; never the head's name.
            l["becoming"] = serde_json::json!({ "world": "lantern", "rank": 2, "how": "called", "since": 17, "merit": 2, "favour": 42, "scene": 1 });
            l["people"] = serde_json::json!([{ "id": "p9", "name": "Sōen", "role": "lord", "alive": true, "age": 1000, "bond": 45, "note": "the Twilight King" }]);
            l["flags"]["lord:ended:grey"] = serde_json::json!(1);
            save(&l).unwrap();
            let v = for_claude();
            let p = &v["playing"];
            assert_eq!(p["becoming"]["world"], "lantern");
            assert_eq!(p["becoming"]["rank"], 2);
            assert_eq!(p["becoming"]["how"], "called");
            assert_eq!(p["becoming"]["head"], false);
            assert_eq!(p["headsEnded"], 1);
            assert!(!v.to_string().contains("Sōen") && !v.to_string().contains("Twilight King"), "the head's name stays out");
            assert!(!v.to_string().contains("grey wolf"));
            // A spirit that was exorcised or let go is no longer a Grudgebound.
            l["spirit"] = serde_json::json!({ "since": 41, "dread": 55, "ended": 50 });
            save(&l).unwrap();
            assert!(for_claude()["playing"]["grudgebound"].is_null());
        });
    }

    #[test]
    fn ask_sees_the_wall_the_regimens_and_the_tome_as_ids_and_counts() {
        with_temp_data_dir(|| {
            let mut l = life("grimoire", "Mira");
            l["traits"] = serde_json::json!(["tome"]);
            l["affinity"] = serde_json::json!(["Fire", "Wind"]);
            l["flags"] = serde_json::json!({ "tomePages": 8, "wallTries": 1, "reg:grimoire-read:n": 16, "reg:grimoire-read:m": 2, "reg:grimoire-body:n": 30, "reg:grimoire-body:m": 3 });
            l["tomeBound"] = serde_json::json!(["tome-fire-1", "tome-fire-5"]);
            save(&l).unwrap();
            let p = &for_claude()["playing"];
            assert_eq!(p["wall"]["rung"], 8);
            assert_eq!(p["wall"]["past"], false);
            assert_eq!(p["wall"]["tries"], 1.0);
            assert_eq!(p["regimens"][0]["id"], "grimoire-body");
            assert_eq!(p["regimens"][1]["sessions"], 16.0);
            assert_eq!(p["regimens"][1]["scenes"], 2.0);
            assert_eq!(p["regimensFinished"], 1);
            assert_eq!(p["tome"]["attribute"], "Fire");
            assert_eq!(p["tome"]["pagesWritten"], 8.0);
            assert_eq!(p["tome"]["pagesChosen"][1], "tome-fire-5");
            assert_eq!(p["tome"]["lastPage"], false);
            // Past the wall by its way, or by being divine; no tome without the trait.
            l["traits"] = serde_json::json!(["tome", "last-page"]);
            save(&l).unwrap();
            assert_eq!(for_claude()["playing"]["wall"]["past"], true);
            let mut t = life("tenka", "Aoi");
            t["traits"] = serde_json::json!(["divine"]);
            save(&t).unwrap();
            let p = &for_claude()["playing"];
            assert_eq!(p["wall"]["rung"], 9);
            assert_eq!(p["wall"]["past"], true);
            assert!(p["tome"].is_null());
            assert_eq!(p["regimens"], serde_json::json!([]));
        });
    }

    #[test]
    fn ask_sees_the_world_below_and_above_and_the_crown_as_counts() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            l["flags"] = serde_json::json!({ "realm:tenka:under": 3, "realm:tenka:heaven": 1, "realm:sands:under": 2, "outer:tenka": 990, "ever:grey": 1, "ever:sands": 1, "unmade:valleys": 1 });
            save(&l).unwrap();
            let r = &for_claude()["playing"]["realms"];
            assert_eq!(r["underworldFloors"], 3.0);
            assert_eq!(r["heavenTiers"], 1.0);
            assert_eq!(r["outerGodBeaten"], true);
            assert_eq!(r["worldsUnmadeTowardCrown"], 3);
            assert_eq!(r["godOfAllWorlds"], false);
            // Another world's floors don't count for this one, and nothing yet means zeroes.
            save(&life("sands", "Rin")).unwrap();
            let r = &for_claude()["playing"]["realms"];
            assert_eq!((r["underworldFloors"].clone(), r["outerGodBeaten"].clone(), r["worldsUnmadeTowardCrown"].clone()), (serde_json::json!(0.0), serde_json::json!(false), serde_json::json!(0)));
            let mut g = life("heroes", "Ai");
            g["flags"] = serde_json::json!({ "allGod": 1040 });
            save(&g).unwrap();
            assert_eq!(for_claude()["playing"]["realms"]["godOfAllWorlds"], true);
        });
    }

    #[test]
    fn ask_sees_the_schools_as_counts() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            l["flags"] = serde_json::json!({ "school:tenka-mountain-fist": 973, "school:tenka-falling-leaf": 970, "schoolYear": 973, "schoolSteps": 3, "trial:tenka-mountain-fist": 979 });
            l["abilities"] = serde_json::json!([
                { "id": "sch-tenka-mountain-fist-2", "lv": 10, "xp": 0 },
                { "id": "sch-tenka-falling-leaf-3", "lv": 6, "xp": 14 },
                { "id": "secret-tenka-mountain-on-a-point", "lv": 1, "xp": 0 },
                { "id": "danger-sense", "lv": 4, "xp": 0 },
            ]);
            save(&l).unwrap();
            let all = for_claude();
            let s = &all["playing"]["schools"];
            // schoolYear and schoolSteps are counters, not schools.
            assert_eq!(s["joinedThisLife"], 2);
            assert_eq!(s["trialsPassed"], 3);
            assert_eq!((s["schoolStepsHeld"].clone(), s["secretArtsHeld"].clone()), (serde_json::json!(2), serde_json::json!(1)));
            assert_eq!((s["schoolsInAll"].clone(), s["secretArtsInAll"].clone()), (serde_json::json!(120), serde_json::json!(60)));
        });
    }

    #[test]
    fn ask_sees_the_dock_as_counts_and_never_which_actions() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            save(&l).unwrap();
            let d = &for_claude()["playing"]["dock"];
            assert_eq!((d["pinned"].clone(), d["pinsMax"].clone(), d["againSet"].clone(), d["watching"].clone()), (serde_json::json!(0), serde_json::json!(8), serde_json::json!(false), serde_json::json!(false)));
            l["dock"] = serde_json::json!({ "pins": ["train-body", "talk:p7"], "last": "talk:p7", "watch": "spar:p7" });
            save(&l).unwrap();
            let all = for_claude();
            let d = &all["playing"]["dock"];
            assert_eq!((d["pinned"].clone(), d["againSet"].clone(), d["watching"].clone()), (serde_json::json!(2), serde_json::json!(true), serde_json::json!(true)));
            assert!(!all.to_string().contains("p7"), "no action id reaches Ask");
        });
    }

    #[test]
    fn ask_sees_the_cast_of_forty_as_counts_and_never_their_names() {
        with_temp_data_dir(|| {
            let mut l = life("tenka", "Aoi");
            l["flags"] = serde_json::json!({ "met:tenka-ryn": 977, "met:tenka-tenmei": 979, "cast:lanshui": 2, "castYear:lanshui": 975, "fate:tenka-hibana": 1, "saved:tenka-hibana": 1 });
            l["people"] = serde_json::json!([
                { "id": "p1", "name": "Ryn Valcor", "role": "friend", "alive": true, "cast": "tenka-ryn", "bond": 60, "age": 19, "gender": "m" },
                { "id": "p2", "name": "Sora Tenmei", "role": "rival", "alive": false, "cast": "tenka-tenmei", "bond": 40, "age": 27, "gender": "f" },
                { "id": "p3", "name": "Mother", "role": "mother", "alive": true, "bond": 80, "age": 44, "gender": "f" },
            ]);
            save(&l).unwrap();
            let mut g = legacy();
            g["castMet"] = serde_json::json!(["tenka-nire", "valleys-ane", "suzume"]);
            save_legacy(&g).unwrap();
            let all = for_claude();
            let c = &all["playing"]["cast"];
            // castYear: is a 0.32 scene's clock, not a meeting.
            assert_eq!((c["metThisLife"].clone(), c["ofForty"].clone()), (serde_json::json!(3), serde_json::json!(40)));
            assert_eq!(c["amongYourPeople"], 1);
            assert_eq!((c["fatesCome"].clone(), c["fatesStoodThrough"].clone()), (serde_json::json!(1), serde_json::json!(1)));
            assert_eq!((all["legacy"]["castEverMet"].clone(), all["legacy"]["castOfAll"].clone()), (serde_json::json!(3), serde_json::json!(400)));
            let text = all.to_string();
            for name in ["Ryn Valcor", "Sora Tenmei", "tenka-ryn", "tenka-nire"] {
                assert!(!text.contains(name), "Ask must not see {name}");
            }
        });
    }

    #[test]
    fn spirit_grades_follow_dread() {
        assert_eq!(spirit_grade(0.0), "Wisp");
        assert_eq!(spirit_grade(25.0), "Haunt");
        assert_eq!(spirit_grade(89.0), "Grudge-Lord");
        assert_eq!(spirit_grade(90.0), "The Unending Grudge");
    }

    #[test]
    fn ask_says_nothing_of_intrusion_for_a_life_that_was_invited() {
        with_temp_data_dir(|| {
            save(&life("valleys", "Rin")).unwrap();
            let v = for_claude();
            assert!(v["playing"]["intruder"].is_null());
            assert_eq!(v["playing"]["undyingRoads"].as_array().unwrap().len(), 0);
            assert!(v["playing"]["pact"].is_null() && v["playing"]["hiddenDeath"].is_null() && v["playing"]["grudgebound"].is_null());
            assert_eq!(v["playing"]["godsYielded"].as_array().unwrap().len(), 0);
        });
    }

    #[test]
    fn a_life_set_aside_comes_back_and_is_never_in_two_places() {
        with_temp_data_dir(|| {
            assert!(set_aside().is_err(), "nothing is being played");
            save(&life("tenka", "Aoi")).unwrap();
            let s = set_aside().unwrap();
            assert_eq!(s.len(), 1);
            assert_eq!((s[0].n, s[0].name.as_str(), s[0].world.as_str(), s[0].age, s[0].alive), (1, "Aoi", "tenka", 12, true));
            assert!(load().is_none(), "set aside, it isn't being played");
            // Another life, then take the first back up: the second takes its place on the shelf.
            save(&life("grey", "Ren")).unwrap();
            let back = take_up(1).unwrap();
            assert_eq!(back["name"], "Aoi");
            assert_eq!(load().unwrap()["name"], "Aoi");
            let s = shelf();
            assert_eq!(s.len(), 1);
            assert_eq!((s[0].n, s[0].name.as_str()), (1, "Ren"));
            // Taken up with nothing being played, the place is left empty.
            abandon().unwrap();
            take_up(1).unwrap();
            assert!(shelf().is_empty());
            assert_eq!(load().unwrap()["name"], "Ren");
            assert!(take_up(1).is_err());
            assert!(take_up(0).is_err() && take_up(SHELF_MAX + 1).is_err());
        });
    }

    #[test]
    fn the_shelf_holds_five_and_removes_for_good() {
        with_temp_data_dir(|| {
            for i in 0..SHELF_MAX {
                save(&life("valleys", &format!("Life {i}"))).unwrap();
                set_aside().unwrap();
            }
            save(&life("valleys", "One too many")).unwrap();
            assert!(set_aside().unwrap_err().contains("full"));
            assert_eq!(load().unwrap()["name"], "One too many", "a full shelf leaves the life being played");
            let s = remove_from_shelf(3).unwrap();
            assert_eq!(s.iter().map(|e| e.n).collect::<Vec<_>>(), vec![1, 2, 4, 5]);
            assert_eq!(set_aside().unwrap().iter().find(|e| e.n == 3).unwrap().name, "One too many");
            // A broken file on the shelf is left out, not shown.
            fs::write(shelf_dir().join("2.json"), b"{not a life").unwrap();
            assert_eq!(shelf().len(), 4);
            assert_eq!(for_claude()["livesSetAside"], 4);
        });
    }

    #[test]
    fn a_life_goes_to_a_file_and_comes_back_checked() {
        with_temp_data_dir(|| {
            let file = data_dir().join(format!("aoi.{LIFE_FILE_EXT}"));
            assert!(export_life(&file).is_err(), "nothing to copy");
            save(&life("sands", "Aoi")).unwrap();
            export_life(&file).unwrap();
            assert_eq!(load().unwrap()["name"], "Aoi", "a copy: still being played");
            let s = import_life(&file).unwrap();
            assert_eq!((s[0].name.as_str(), s[0].world.as_str()), ("Aoi", "sands"));
            // Not a life, another version, or a world it doesn't know: refused, and nothing kept.
            let bad = data_dir().join("bad.kakusei-life");
            fs::write(&bad, b"hello").unwrap();
            assert_eq!(import_life(&bad).unwrap_err(), "That file isn't a life.");
            let mut old = life("sands", "Old");
            old["v"] = serde_json::json!(0);
            fs::write(&bad, serde_json::to_vec(&old).unwrap()).unwrap();
            assert!(import_life(&bad).unwrap_err().contains("different version"));
            let mut far = life("sands", "Far");
            far["world"] = serde_json::json!("nowhere");
            fs::write(&bad, serde_json::to_vec(&far).unwrap()).unwrap();
            assert!(import_life(&bad).is_err());
            fs::write(&bad, vec![b' '; SAVE_MAX + 1]).unwrap();
            assert!(import_life(&bad).unwrap_err().contains("too big"));
            assert_eq!(shelf().len(), 1);
        });
    }
}
