//! Kakusei Life: saves for the life game.
//!
//! The game itself (worlds, years, fights) runs in the app's UI, like the
//! Dojo's games. This keeps what it needs between visits: the life being
//! played, and a graveyard of lives that ended. A save is the game's own JSON,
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
        ..entry
    };
    let mut g = graveyard();
    g.insert(0, e);
    g.truncate(GRAVES_MAX);
    write_atomic(graves_path(), &serde_json::to_vec(&g).map_err(|e| e.to_string())?, "the graveyard")?;
    Ok(g)
}

/// Empties the graveyard. The life being played stays.
pub fn clear_graveyard() -> Result<(), String> {
    match fs::remove_file(graves_path()) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Couldn't clear the graveyard: {e}")),
        _ => Ok(()),
    }
}

/// Kakusei Life for Ask Kakusei: the life being played and the graveyard's
/// best. Game facts only; the life's story log isn't sent.
pub fn for_claude() -> serde_json::Value {
    let now = load().map(|l| {
        let n = |k: &str| l.get(k).cloned().unwrap_or(serde_json::Value::Null);
        let alive_people = l.get("people").and_then(|p| p.as_array()).map_or(0, |p| p.iter().filter(|x| x["alive"] == true).count());
        serde_json::json!({
            "world": n("world"),
            "name": n("name"),
            "age": n("age"),
            "bornInYear": n("birthYear"),
            "alive": n("alive"),
            "causeOfDeath": n("cause"),
            "bestTier": l.pointer("/best/tier").cloned().unwrap_or_default(),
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
        })
    });
    let g = graveyard();
    let mut best = g.clone();
    best.sort_by(|a, b| b.tier.cmp(&a.tier).then(b.renown.cmp(&a.renown)));
    serde_json::json!({
        "playing": now,
        "worlds": WORLDS,
        "livesEnded": g.len(),
        "bestLives": best.iter().take(5).map(|e| serde_json::json!({
            "name": e.name, "world": e.world_name, "age": e.age, "tier": e.tier_name, "rank": e.rank, "cause": e.cause,
        })).collect::<Vec<_>>(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn life(world: &str, name: &str) -> serde_json::Value {
        serde_json::json!({
            "v": 1, "id": "abc", "world": world, "name": name, "family": "Marrow", "age": 12, "birthYear": 950,
            "alive": true, "rng": 12345, "best": { "tier": 3, "rating": 70 }, "path": { "id": "village", "rank": 1, "since": 960 },
            "stats": { "body": 30, "spirit": 20 }, "techs": [{ "id": "flicker", "mastery": 40 }],
            "people": [{ "alive": true }, { "alive": false }], "will": { "awake": ["sense"] },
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
            let g = bury(weird).unwrap();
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
            assert_eq!(v["playing"]["bestTier"], 3);
            assert_eq!(v["playing"]["path"], "village");
            assert_eq!(v["playing"]["peopleAlive"], 1);
            assert_eq!(v["playing"]["willAwakened"][0], "sense");
            assert_eq!(v["livesEnded"], 2);
            assert_eq!(v["bestLives"][0]["name"], "Best One");
            let text = v.to_string();
            assert!(!text.contains("private-looking"), "{text}");
            assert!(!text.contains("rng"));
        });
    }
}
