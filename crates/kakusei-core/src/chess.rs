//! Kakusei Chess: the game in progress and the record of finished games.
//!
//! The rules and the one across the board live in the UI (`src/chess/`). This
//! keeps what's saved: a game as its moves from the start (UCI, like `e2e4`),
//! and the finished games, at most [`RECORD_MAX`], newest last. Ask Kakusei
//! sees counts only.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::changes::data_dir;

/// The most moves a saved game can have (a real game is far shorter).
pub const MOVES_MAX: usize = 1200;
/// The most finished games kept; the oldest go first.
pub const RECORD_MAX: usize = 500;
pub const LEVELS: std::ops::RangeInclusive<u8> = 1..=4;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    /// "ai" against Kakusei, or "two" for two players on this PC.
    pub mode: String,
    /// How strong Kakusei plays, 1 to 4 (kept for two-player games too).
    pub level: u8,
    /// The side the person plays against Kakusei: "r" (red, moves first) or "p" (purple).
    pub you: String,
    pub moves: Vec<String>,
    /// When it began, in seconds since 1970.
    #[serde(default)]
    pub started: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Finished {
    pub mode: String,
    pub level: u8,
    pub you: String,
    /// Who won: "r", "p", or "draw".
    pub winner: String,
    /// checkmate, stalemate, repetition, fifty, material or resigned.
    pub how: String,
    /// Moves played (half-moves).
    pub plies: u32,
    pub ended: u64,
}

const HOWS: [&str; 6] = ["checkmate", "stalemate", "repetition", "fifty", "material", "resigned"];

pub fn dir() -> PathBuf {
    data_dir().join("chess")
}
fn game_path() -> PathBuf {
    dir().join("game.json")
}
fn record_path() -> PathBuf {
    dir().join("record.json")
}

fn write_atomic(p: PathBuf, bytes: &[u8]) -> Result<(), String> {
    fs::create_dir_all(dir()).map_err(|e| format!("Couldn't save your chess game: {e}"))?;
    let tmp = p.with_extension("json.tmp");
    fs::write(&tmp, bytes).and_then(|_| fs::rename(&tmp, &p)).map_err(|e| format!("Couldn't save your chess game: {e}"))
}

/// A move in UCI: from square, to square, and a piece if a pawn promotes.
pub fn is_move(m: &str) -> bool {
    let b = m.as_bytes();
    let sq = |f: u8, r: u8| (b'a'..=b'h').contains(&f) && (b'1'..=b'8').contains(&r);
    match b.len() {
        4 => sq(b[0], b[1]) && sq(b[2], b[3]),
        5 => sq(b[0], b[1]) && sq(b[2], b[3]) && b"qrbn".contains(&b[4]),
        _ => false,
    }
}

fn side_ok(s: &str) -> bool {
    s == "r" || s == "p"
}

/// Checks a game can be saved. The UI checks each move is legal when it plays the game back.
pub fn check(g: &Game) -> Result<(), String> {
    if g.mode != "ai" && g.mode != "two" {
        return Err("That chess game has a mode Kakusei doesn't know.".into());
    }
    if !LEVELS.contains(&g.level) || !side_ok(&g.you) {
        return Err("That chess game's settings aren't right.".into());
    }
    if g.moves.len() > MOVES_MAX || !g.moves.iter().all(|m| is_move(m)) {
        return Err("That chess game's moves aren't right.".into());
    }
    Ok(())
}

fn check_finished(f: &Finished) -> Result<(), String> {
    if (f.mode != "ai" && f.mode != "two") || !LEVELS.contains(&f.level) || !side_ok(&f.you) {
        return Err("That finished game's settings aren't right.".into());
    }
    if !(side_ok(&f.winner) || f.winner == "draw") || !HOWS.contains(&f.how.as_str()) || f.plies as usize > MOVES_MAX {
        return Err("That finished game's result isn't right.".into());
    }
    let decisive = matches!(f.how.as_str(), "checkmate" | "resigned");
    if decisive == (f.winner == "draw") {
        return Err("That finished game's result doesn't match how it ended.".into());
    }
    Ok(())
}

/// The game in progress, if there is one that can be read.
pub fn load_game() -> Option<Game> {
    let bytes = fs::read(game_path()).ok()?;
    let g: Game = serde_json::from_slice(&bytes).ok()?;
    check(&g).ok().map(|_| g)
}

pub fn save_game(g: &Game) -> Result<(), String> {
    check(g)?;
    write_atomic(game_path(), &serde_json::to_vec(g).map_err(|e| e.to_string())?)
}

pub fn clear_game() -> Result<(), String> {
    match fs::remove_file(game_path()) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Couldn't clear the chess game: {e}")),
    }
}

/// The finished games, oldest first. Anything unreadable is left out.
pub fn record() -> Vec<Finished> {
    let Ok(bytes) = fs::read(record_path()) else { return Vec::new() };
    let all: Vec<serde_json::Value> = serde_json::from_slice(&bytes).unwrap_or_default();
    all.into_iter().filter_map(|v| serde_json::from_value::<Finished>(v).ok()).filter(|f| check_finished(f).is_ok()).collect()
}

/// Adds a finished game to the record and ends the game in progress. Returns the record.
pub fn finish(f: Finished) -> Result<Vec<Finished>, String> {
    check_finished(&f)?;
    let mut all = record();
    all.push(f);
    let over = all.len().saturating_sub(RECORD_MAX);
    all.drain(..over);
    write_atomic(record_path(), &serde_json::to_vec(&all).map_err(|e| e.to_string())?)?;
    clear_game()?;
    Ok(all)
}

pub fn clear_record() -> Result<(), String> {
    match fs::remove_file(record_path()) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Couldn't clear the chess record: {e}")),
    }
}

/// What Ask Kakusei sees: counts only. Never the moves of any game.
pub fn for_claude() -> serde_json::Value {
    let all = record();
    let vs = |level: u8, outcome: &str| {
        all.iter()
            .filter(|f| f.mode == "ai" && f.level == level)
            .filter(|f| match outcome {
                "won" => f.winner == f.you,
                "drawn" => f.winner == "draw",
                _ => f.winner != f.you && f.winner != "draw",
            })
            .count()
    };
    let levels: Vec<_> = LEVELS
        .map(|lv| serde_json::json!({ "level": lv, "won": vs(lv, "won"), "lost": vs(lv, "lost"), "drawn": vs(lv, "drawn") }))
        .collect();
    let two = all.iter().filter(|f| f.mode == "two").count();
    let game = load_game();
    serde_json::json!({
        "levels": "1 Foot soldier, 2 Samurai, 3 General, 4 Warlord",
        "againstKakusei": levels,
        "twoPlayerGames": two,
        "checkmates": all.iter().filter(|f| f.how == "checkmate").count(),
        "resigned": all.iter().filter(|f| f.how == "resigned").count(),
        "gameInProgress": game.as_ref().map(|g| serde_json::json!({ "mode": g.mode, "level": g.level, "youPlay": g.you, "movesPlayed": g.moves.len() })),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    fn game(moves: &[&str]) -> Game {
        Game { mode: "ai".into(), level: 3, you: "r".into(), moves: moves.iter().map(|m| m.to_string()).collect(), started: 1 }
    }
    fn done(winner: &str, how: &str, level: u8) -> Finished {
        Finished { mode: "ai".into(), level, you: "r".into(), winner: winner.into(), how: how.into(), plies: 40, ended: 2 }
    }

    #[test]
    fn moves_are_uci_and_games_are_checked() {
        assert!(is_move("e2e4") && is_move("e7e8q") && is_move("a1h8"));
        assert!(!is_move("e2e9") && !is_move("e7e8k") && !is_move("Nf3") && !is_move("e2e4q5") && !is_move(""));
        assert!(check(&game(&["e2e4", "e7e5"])).is_ok());
        assert!(check(&game(&["e2e4", "Nf6"])).is_err());
        assert!(check(&Game { level: 5, ..game(&[]) }).is_err());
        assert!(check(&Game { mode: "net".into(), ..game(&[]) }).is_err());
        assert!(check(&Game { you: "w".into(), ..game(&[]) }).is_err());
        let long = vec!["e2e4"; MOVES_MAX + 1];
        assert!(check(&game(&long)).is_err());
    }

    #[test]
    fn a_game_saves_loads_and_clears_and_finishing_it_records_it() {
        with_temp_data_dir(|| {
            assert_eq!(load_game(), None);
            let g = game(&["e2e4", "e7e5", "g1f3"]);
            save_game(&g).unwrap();
            assert_eq!(load_game(), Some(g));
            // A result that doesn't match how it ended is refused, and nothing changes.
            assert!(finish(done("draw", "checkmate", 3)).is_err());
            assert!(finish(done("r", "stalemate", 3)).is_err());
            assert!(load_game().is_some());
            let rec = finish(done("r", "checkmate", 3)).unwrap();
            assert_eq!(rec.len(), 1);
            assert_eq!(load_game(), None, "finishing ends the game in progress");
            // A broken file is read as nothing, not an error.
            fs::write(game_path(), b"{not json").unwrap();
            assert_eq!(load_game(), None);
            clear_record().unwrap();
            assert!(record().is_empty());
        });
    }

    #[test]
    fn the_record_keeps_the_newest_games() {
        with_temp_data_dir(|| {
            for i in 0..(RECORD_MAX + 3) {
                finish(Finished { ended: i as u64, ..done("p", "resigned", 1) }).unwrap();
            }
            let rec = record();
            assert_eq!(rec.len(), RECORD_MAX);
            assert_eq!(rec[0].ended, 3);
        });
    }

    #[test]
    fn ask_sees_counts_and_never_the_moves() {
        with_temp_data_dir(|| {
            finish(done("r", "checkmate", 4)).unwrap();
            finish(done("p", "checkmate", 4)).unwrap();
            finish(done("draw", "repetition", 2)).unwrap();
            finish(Finished { mode: "two".into(), ..done("p", "resigned", 2) }).unwrap();
            save_game(&game(&["d2d4", "g8f6"])).unwrap();
            let v = for_claude();
            let lv4 = &v["againstKakusei"][3];
            assert_eq!((lv4["won"].as_u64(), lv4["lost"].as_u64(), lv4["drawn"].as_u64()), (Some(1), Some(1), Some(0)));
            assert_eq!(v["againstKakusei"][1]["drawn"], 1);
            assert_eq!(v["twoPlayerGames"], 1);
            assert_eq!(v["checkmates"], 2);
            assert_eq!(v["gameInProgress"]["movesPlayed"], 2);
            let text = v.to_string();
            assert!(!text.contains("d2d4") && !text.contains("g8f6"), "{text}");
        });
    }
}
