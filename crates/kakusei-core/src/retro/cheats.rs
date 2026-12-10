//! Cheat codes for games played in Kakusei's own window.
//!
//! - The list is locked with Kakusei's admin password (the one Family
//!   controls set): seeing it, adding, changing or turning cheats on and off
//!   all check the password here, not just in the page.
//! - Cheats are Kakusei's own setting, stored in its data folder. They never
//!   touch the game file or its save; the player hands the codes that are on
//!   to the emulator core when the game starts.
//! - Only Kakusei's window applies them: mGBA keeps its own cheats file next
//!   to the game, outside the lock, so Kakusei doesn't write one.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use super::System;
use crate::changes::data_dir;

const MAX_CHEATS: usize = 100;
const MAX_LINES: usize = 64;
const MAX_NAME: usize = 60;

/// One cheat: a name and the code lines that make it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Cheat {
    pub name: String,
    /// One code per line, cleaned up ("01FF16D0", "ABC-DEF-GHI").
    pub lines: Vec<String>,
    pub on: bool,
    /// What kind of code it is ("GameShark", "Game Genie").
    pub kind: String,
}

/// What the page sends: a name, the code as typed (one per line), on or off.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheatInput {
    pub name: String,
    pub code: String,
    pub on: bool,
}

fn is_hex(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_hexdigit())
}

fn only(s: &str, alphabet: &str) -> bool {
    !s.is_empty() && s.chars().all(|c| alphabet.contains(c))
}

/// Cleans up one line of code for `system`, and says what kind it is.
fn check_line(system: System, line: &str) -> Result<(String, &'static str), String> {
    let up = line.trim().to_ascii_uppercase();
    let flat: String = up.chars().filter(|c| !c.is_whitespace() && *c != '-').collect();
    let bad = |hint: &str| Err(format!("\"{}\" isn't a {} code. {hint}", line.trim(), system.name()));
    match system {
        System::GameBoy | System::GameBoyColor => match flat.len() {
            8 if is_hex(&flat) => Ok((flat, "GameShark")),
            6 if is_hex(&flat) => Ok((format!("{}-{}", &flat[..3], &flat[3..]), "Game Genie")),
            9 if is_hex(&flat) => Ok((format!("{}-{}-{}", &flat[..3], &flat[3..6], &flat[6..]), "Game Genie")),
            _ => bad("GameShark codes are 8 characters (01xxxxxx), Game Genie codes look like 123-456-789."),
        },
        System::GameBoyAdvance => match flat.len() {
            16 if is_hex(&flat) => Ok((format!("{} {}", &flat[..8], &flat[8..]), "GameShark / Action Replay")),
            12 if is_hex(&flat) => Ok((format!("{} {}", &flat[..8], &flat[8..]), "CodeBreaker")),
            _ => bad("GameShark and Action Replay codes are 8 + 8 characters, CodeBreaker codes 8 + 4."),
        },
        System::Nes => {
            if (flat.len() == 6 || flat.len() == 8) && only(&flat, "APZLGITYEOXUKSVN") {
                Ok((flat, "Game Genie"))
            } else if let Some((addr, val)) = up.split_once(':').filter(|(a, _)| !a.contains('?')) {
                match (addr.trim(), val.trim()) {
                    (a, v) if a.len() == 4 && v.len() == 2 && is_hex(a) && is_hex(v) => Ok((format!("{a}:{v}"), "Raw")),
                    _ => bad("Game Genie codes are 6 or 8 letters; raw codes look like 0075:09."),
                }
            } else {
                bad("Game Genie codes are 6 or 8 letters; raw codes look like 0075:09.")
            }
        }
        System::Snes => {
            if up.contains('-') && flat.len() == 8 && is_hex(&flat) {
                Ok((format!("{}-{}", &flat[..4], &flat[4..]), "Game Genie"))
            } else if flat.len() == 8 && is_hex(&flat) {
                Ok((flat, "Pro Action Replay"))
            } else {
                bad("Game Genie codes look like DD62-6DAD, Pro Action Replay codes are 8 characters.")
            }
        }
        System::MegaDrive => {
            if flat.len() == 8 && only(&flat, "ABCDEFGHJKLMNPRSTVWXYZ0123456789") && !up.contains(':') {
                Ok((format!("{}-{}", &flat[..4], &flat[4..]), "Game Genie"))
            } else if let Some((a, v)) = up.split_once(':') {
                match (a.trim(), v.trim()) {
                    (a, v) if a.len() == 6 && v.len() == 4 && is_hex(a) && is_hex(v) => Ok((format!("{a}:{v}"), "Pro Action Replay")),
                    _ => bad("Game Genie codes look like ATBT-AA3A, Pro Action Replay codes like FFFE10:0063."),
                }
            } else {
                bad("Game Genie codes look like ATBT-AA3A, Pro Action Replay codes like FFFE10:0063.")
            }
        }
        System::MasterSystem | System::GameGear => match flat.len() {
            6 if is_hex(&flat) => Ok((format!("{}-{}", &flat[..3], &flat[3..]), "Game Genie")),
            9 if is_hex(&flat) => Ok((format!("{}-{}-{}", &flat[..3], &flat[3..6], &flat[6..]), "Game Genie")),
            8 if is_hex(&flat) => Ok((flat, "Pro Action Replay")),
            _ => bad("Game Genie codes look like 00A-8BF-E62, Pro Action Replay codes are 8 characters."),
        },
        _ => Err(format!("Kakusei's window doesn't play {} games, so it can't use cheats for them.", system.name())),
    }
}

/// Checks a cheat as typed and cleans it up.
pub fn check(system: System, input: &CheatInput) -> Result<Cheat, String> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err("Give the cheat a name.".into());
    }
    if name.chars().count() > MAX_NAME {
        return Err(format!("Keep cheat names under {MAX_NAME} characters."));
    }
    let typed: Vec<&str> = input.code.lines().flat_map(|l| l.split('+')).map(str::trim).filter(|l| !l.is_empty()).collect();
    if typed.is_empty() {
        return Err(format!("\"{name}\" has no code."));
    }
    if typed.len() > MAX_LINES {
        return Err(format!("\"{name}\" has more than {MAX_LINES} lines of code."));
    }
    let mut lines = Vec::new();
    let mut kinds: Vec<&str> = Vec::new();
    for l in typed {
        let (clean, kind) = check_line(system, l).map_err(|e| format!("{name}: {e}"))?;
        lines.push(clean);
        if !kinds.contains(&kind) {
            kinds.push(kind);
        }
    }
    if kinds.len() > 1 {
        return Err(format!("{name}: use one kind of code per cheat ({}).", kinds.join(" and ")));
    }
    Ok(Cheat { name: name.to_string(), lines, on: input.on, kind: kinds[0].to_string() })
}

/// The code the emulator core is given: the lines joined with "+", the
/// libretro way (the mGBA and Gambatte cores split on it).
pub fn core_code(c: &Cheat) -> String {
    c.lines.join("+")
}

// ---------------------------------------------------------------- store

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Store {
    /// Game id (its path inside the games folder) → its cheats.
    games: BTreeMap<String, Vec<Cheat>>,
}

fn store_path() -> PathBuf {
    data_dir().join("retro-cheats.json")
}

fn load() -> Store {
    fs::read_to_string(store_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_store(s: &Store) -> Result<(), String> {
    let p = store_path();
    let fail = |e: std::io::Error| format!("Couldn't save the cheats: {e}");
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(fail)?;
    }
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(s).unwrap_or_default()).map_err(fail)?;
    fs::rename(&tmp, &p).map_err(fail)
}

/// How many cheats are on for a game (shown without the password).
pub fn on_count(id: &str) -> usize {
    load().games.get(id).map(|l| l.iter().filter(|c| c.on).count()).unwrap_or(0)
}

/// Every game's count of cheats that are on.
pub fn on_counts() -> BTreeMap<String, usize> {
    load()
        .games
        .into_iter()
        .map(|(id, l)| (id, l.iter().filter(|c| c.on).count()))
        .filter(|(_, n)| *n > 0)
        .collect()
}

/// The codes the player applies when the game starts: only the cheats that are on.
pub fn codes_on(id: &str) -> Vec<String> {
    load().games.get(id).map(|l| l.iter().filter(|c| c.on).map(core_code).collect()).unwrap_or_default()
}

/// A game's cheats. Needs the admin password.
pub fn list(password: &str, id: &str) -> Result<Vec<Cheat>, String> {
    crate::family::check_admin(password)?;
    Ok(load().games.get(id).cloned().unwrap_or_default())
}

/// Replaces a game's cheats. Needs the admin password; every code is checked
/// for the game's system first, and nothing is saved if one is wrong.
pub fn save(password: &str, id: &str, inputs: &[CheatInput]) -> Result<Vec<Cheat>, String> {
    crate::family::check_admin(password)?;
    let system = super::game_system(id)?;
    store_for(id, system, inputs)
}

fn store_for(id: &str, system: System, inputs: &[CheatInput]) -> Result<Vec<Cheat>, String> {
    if inputs.len() > MAX_CHEATS {
        return Err(format!("A game can have up to {MAX_CHEATS} cheats."));
    }
    let cheats = inputs.iter().map(|i| check(system, i)).collect::<Result<Vec<_>, _>>()?;
    let mut s = load();
    if cheats.is_empty() {
        s.games.remove(id);
    } else {
        s.games.insert(id.to_string(), cheats.clone());
    }
    save_store(&s)?;
    Ok(cheats)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(name: &str, code: &str) -> CheatInput {
        CheatInput { name: name.into(), code: code.into(), on: true }
    }

    #[test]
    fn game_boy_codes_are_cleaned_up_and_named() {
        let c = check(System::GameBoy, &input("Infinite money", " 019947d3\n01 99 48 d3 ")).unwrap();
        assert_eq!(c.lines, ["019947D3", "019948D3"]);
        assert_eq!(c.kind, "GameShark");
        assert_eq!(core_code(&c), "019947D3+019948D3");

        let g = check(System::GameBoyColor, &input("Walk through walls", "00a8bfe62")).unwrap();
        assert_eq!(g.lines, ["00A-8BF-E62"]);
        assert_eq!(g.kind, "Game Genie");

        // A "+" in what was typed counts as a new line, like in RetroArch's files.
        let p = check(System::GameBoy, &input("Two", "010138CD+010139CD")).unwrap();
        assert_eq!(p.lines.len(), 2);
    }

    #[test]
    fn gba_codes_keep_the_space_the_core_splits_on() {
        let gs = check(System::GameBoyAdvance, &input("Master Ball", "82025840 0001\n82025842 0001")).unwrap();
        assert_eq!(gs.kind, "CodeBreaker");
        assert_eq!(core_code(&gs), "82025840 0001+82025842 0001");

        let ar = check(System::GameBoyAdvance, &input("Rare candies", "8a3f2c1b9e0d7a65")).unwrap();
        assert_eq!(ar.lines, ["8A3F2C1B 9E0D7A65"]);
        assert_eq!(ar.kind, "GameShark / Action Replay");
    }

    #[test]
    fn wrong_codes_are_refused_with_the_line_and_a_hint() {
        let e = check(System::GameBoyAdvance, &input("Oops", "1234")).unwrap_err();
        assert!(e.contains("\"1234\"") && e.contains("CodeBreaker"), "{e}");
        let e = check(System::GameBoy, &input("Oops", "ZZZZZZZZ")).unwrap_err();
        assert!(e.contains("Game Genie"), "{e}");
        let e = check(System::GameBoyAdvance, &input("Mixed", "82025840 0001\n8A3F2C1B9E0D7A65")).unwrap_err();
        assert!(e.contains("one kind of code"), "{e}");
        assert!(check(System::GameBoy, &input("  ", "01FF16D0")).is_err());
        assert!(check(System::GameBoy, &input("Empty", " \n ")).is_err());
        let e = check(System::Ps2, &input("PS2", "01FF16D0")).unwrap_err();
        assert!(e.contains("doesn't play"), "{e}");
    }

    #[test]
    fn other_systems_take_their_usual_code_shapes() {
        assert_eq!(check(System::Nes, &input("a", "sxiopo")).unwrap().kind, "Game Genie");
        assert_eq!(check(System::Nes, &input("a", "0075:09")).unwrap().lines, ["0075:09"]);
        assert_eq!(check(System::Snes, &input("a", "dd62-6dad")).unwrap().lines, ["DD62-6DAD"]);
        assert_eq!(check(System::Snes, &input("a", "7E0DBF63")).unwrap().kind, "Pro Action Replay");
        assert_eq!(check(System::MegaDrive, &input("a", "ATBT-AA3A")).unwrap().kind, "Game Genie");
        assert_eq!(check(System::MegaDrive, &input("a", "FFFE10:0063")).unwrap().kind, "Pro Action Replay");
        assert_eq!(check(System::GameGear, &input("a", "00A-8BF-E62")).unwrap().kind, "Game Genie");
    }
}
