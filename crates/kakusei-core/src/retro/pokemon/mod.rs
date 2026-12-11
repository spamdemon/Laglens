//! Pokémon save editor for the user's own saves of Red, Blue and Yellow, and
//! Ruby, Sapphire, Emerald, FireRed and LeafGreen (English and European
//! releases). It reads the party from the `.sav` next to the game (the file
//! Kakusei's window and mGBA use), and with Kakusei's admin password changes
//! a Pokémon (species, level, nickname, moves, IVs and EVs, held item,
//! nature, shiny), adds one to the party, or imports a whole save.
//!
//! Every change keeps a copy of the save from before it in Kakusei's data
//! folder and is logged with undo. Undo refuses once the game has saved
//! again, so it never throws away newer progress. Nothing is edited while the
//! game is open in Kakusei's window or mGBA is running: they'd save over it.
//!
//! The layouts and numbers come from the pret disassemblies
//! (github.com/pret/pokered, github.com/pret/pokeemerald), the English names
//! from PokeAPI's open data; `data.rs` is made by scripts/pokemon-data.py.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::changes::{self, data_dir, ChangeRecord, UndoData};

#[rustfmt::skip]
#[allow(clippy::all)]
mod data;
pub mod creatures;
mod gen1;
mod gen3;

/// A Red/Blue/Yellow species: its index in the game, base stats (HP,
/// Attack, Defense, Speed, Special), types, catch rate, growth rate, the
/// moves it starts with and the ones it learns by level.
pub struct Species1 {
    pub index: u8,
    pub base: [u8; 5],
    pub types: [u8; 2],
    pub catch_rate: u8,
    pub growth: u8,
    pub start: [u8; 4],
    pub learn: &'static [(u8, u8)],
}

/// A Game Boy Advance species: its index in the game, base stats (HP,
/// Attack, Defense, Speed, Sp. Atk, Sp. Def), growth rate, gender ratio
/// (0 male, 254 female, 255 none, else the female threshold), base
/// friendship, whether it has a second ability, and its level-up moves.
pub struct Species3 {
    pub index: u16,
    pub base: [u8; 6],
    pub growth: u8,
    pub gender: u8,
    pub friendship: u8,
    pub two_abilities: bool,
    pub learn: &'static [(u8, u16)],
}

pub(crate) const NO_GAME_SAVED: &str =
    "There's no saved game in this file yet, or the game wouldn't load it either. Save in the game first, then press Check again.";
pub(crate) const NOT_A_SAVE: &str = "This doesn't look like a save of this game.";
pub(crate) const OTHER_GAME: &str = "This save is from a different Pokémon game than the one it's next to.";
const UNSUPPORTED: &str = "Kakusei's Pokémon editor works with the English and European releases of Pokémon Red, Blue, Yellow, Ruby, Sapphire, Emerald, FireRed and LeafGreen. It doesn't recognise this game.";
const STRUGGLE: u16 = 165;

fn bad_letter(c: char) -> String {
    format!("“{c}” can't be used in a name in this game.")
}

/// Two names are the same apart from case, spaces, dots and the apostrophe's shape.
fn same_name(a: &str, b: &str) -> bool {
    let norm = |s: &str| s.chars().filter(|c| !matches!(c, ' ' | '.')).map(|c| if c == '’' { '\'' } else { c }).collect::<String>().to_uppercase();
    norm(a) == norm(b)
}

fn check_moves(moves: &[u16], max: usize) -> Result<Vec<u16>, String> {
    let moves: Vec<u16> = moves.iter().copied().filter(|&m| m != 0).collect();
    if moves.is_empty() || moves.len() > 4 {
        return Err("A Pokémon needs 1 to 4 moves.".into());
    }
    if moves.iter().any(|&m| m as usize > max) {
        return Err("Pick moves from the list.".into());
    }
    if moves.contains(&STRUGGLE) {
        return Err("Struggle can't be one of a Pokémon's moves.".into());
    }
    if (1..moves.len()).any(|i| moves[..i].contains(&moves[i])) {
        return Err("A Pokémon can't know the same move twice.".into());
    }
    Ok(moves)
}

/// Items a Pokémon can hold in the Game Boy Advance games: not Mail (it
/// needs a letter) or key items and HMs.
fn holdable(id: u16) -> bool {
    ((1..=258).contains(&id) && !(121..=132).contains(&id)) || (289..=338).contains(&id)
}

/// Small random numbers for personality values (xorshift64*).
pub(crate) struct Rng(pub(crate) u64);

impl Rng {
    fn new() -> Rng {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(1);
        Rng(t ^ uuid::Uuid::new_v4().as_u64_pair().0 | 1)
    }
    fn next(&mut self) -> u32 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        (self.0.wrapping_mul(0x2545_F491_4F6C_DD1D) >> 32) as u32
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Game {
    Red,
    Blue,
    Yellow,
    Ruby,
    Sapphire,
    Emerald,
    FireRed,
    LeafGreen,
}

impl Game {
    pub fn name(self) -> &'static str {
        match self {
            Game::Red => "Pokémon Red",
            Game::Blue => "Pokémon Blue",
            Game::Yellow => "Pokémon Yellow",
            Game::Ruby => "Pokémon Ruby",
            Game::Sapphire => "Pokémon Sapphire",
            Game::Emerald => "Pokémon Emerald",
            Game::FireRed => "Pokémon FireRed",
            Game::LeafGreen => "Pokémon LeafGreen",
        }
    }

    pub fn generation(self) -> u8 {
        if matches!(self, Game::Red | Game::Blue | Game::Yellow) { 1 } else { 3 }
    }

    fn save_size(self) -> usize {
        if self.generation() == 1 { gen1::SAVE_SIZE } else { gen3::SAVE_SIZE }
    }

    /// The game from its header (the first 0x150 bytes of the file).
    /// Japanese releases are left out: their saves are laid out differently.
    pub fn detect(h: &[u8]) -> Option<Game> {
        if h.len() < 0x150 {
            return None;
        }
        // Game Boy Advance: fixed byte 0x96 at 0xB2, game code at 0xAC.
        if h[0xB2] == 0x96 {
            let code = &h[0xAC..0xB0];
            if !matches!(code[3], b'E' | b'D' | b'F' | b'I' | b'S') {
                return None;
            }
            return match &code[..3] {
                b"AXV" => Some(Game::Ruby),
                b"AXP" => Some(Game::Sapphire),
                b"BPE" => Some(Game::Emerald),
                b"BPR" => Some(Game::FireRed),
                b"BPG" => Some(Game::LeafGreen),
                _ => None,
            };
        }
        // Game Boy: title at 0x134, destination at 0x14A (0 = Japan).
        if h[0x14A] == 0 {
            return None;
        }
        let title: Vec<u8> = h[0x134..0x143].iter().copied().take_while(|&c| c != 0).collect();
        match &title[..] {
            b"POKEMON RED" => Some(Game::Red),
            b"POKEMON BLUE" => Some(Game::Blue),
            b"POKEMON YELLOW" => Some(Game::Yellow),
            _ => None,
        }
    }

    /// The game a file in the games folder is, from its header.
    pub fn of_file(path: &Path) -> Option<Game> {
        use std::io::Read;
        let mut h = [0u8; 0x150];
        fs::File::open(path).ok()?.read_exact(&mut h).ok()?;
        Game::detect(&h)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stat {
    pub name: &'static str,
    /// What the game shows now.
    pub value: u16,
    /// IV (Game Boy Advance) or DV (Red/Blue/Yellow).
    pub iv: u8,
    /// EV (Game Boy Advance) or stat experience (Red/Blue/Yellow).
    pub ev: u16,
    /// Worked out from the others (HP's DV), not set on its own.
    pub iv_fixed: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveView {
    pub id: u16,
    pub name: String,
    pub pp: u8,
    pub max_pp: u8,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mon {
    pub slot: usize,
    /// National Pokédex number (0 = unknown).
    pub species: u16,
    pub species_name: String,
    pub nickname: String,
    pub level: u8,
    pub hp: u16,
    pub egg: bool,
    pub moves: Vec<MoveView>,
    pub stats: Vec<Stat>,
    pub item: Option<u16>,
    pub item_name: Option<String>,
    /// The Poké Ball it's in (Game Boy Advance only; ids 1 to 12, or a
    /// patch's own ball above that).
    pub ball: Option<u8>,
    pub ball_name: Option<String>,
    pub nature: Option<String>,
    pub shiny: Option<bool>,
    pub gender: Option<String>,
    /// Kakusei can edit it (not an Egg, not damaged).
    pub editable: bool,
}

impl Mon {
    fn broken(slot: usize, name: &str) -> Mon {
        Mon {
            slot,
            species: 0,
            species_name: name.to_string(),
            nickname: name.to_string(),
            level: 0,
            hp: 0,
            egg: false,
            moves: Vec::new(),
            stats: Vec::new(),
            item: None,
            item_name: None,
            ball: None,
            ball_name: None,
            nature: None,
            shiny: None,
            gender: None,
            editable: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Party {
    pub trainer: String,
    /// The trainer ID the game shows.
    pub trainer_id: u16,
    pub mons: Vec<Mon>,
}

/// What to change. Fields left out stay as they are.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MonEdit {
    /// National Pokédex number.
    pub species: Option<u16>,
    /// Empty = the species' own name.
    pub nickname: Option<String>,
    pub level: Option<u8>,
    /// Move ids, 1 to 4.
    pub moves: Option<Vec<u16>>,
    /// One per stat, in the game's order (Red/Blue/Yellow: HP's is ignored).
    pub ivs: Option<Vec<u8>>,
    pub evs: Option<Vec<u16>>,
    /// Game Boy Advance only; 0 = nothing.
    pub item: Option<u16>,
    /// Game Boy Advance only; 0 to 24 (Hardy … Quirky).
    pub nature: Option<u8>,
    /// Game Boy Advance only.
    pub shiny: Option<bool>,
    /// Game Boy Advance only; 1 to 12 (Master Ball … Premier Ball).
    pub ball: Option<u8>,
}

fn read_bytes(game: Game, b: &[u8]) -> Result<Party, String> {
    if game.generation() == 1 { gen1::read(b) } else { gen3::read(game, b) }
}

fn edit_bytes(game: Game, b: &mut [u8], slot: usize, e: &MonEdit, rng: &mut Rng) -> Result<(String, Vec<String>), String> {
    if game.generation() == 1 { gen1::edit(b, slot, e) } else { gen3::edit(game, b, slot, e, rng) }
}

fn add_bytes(game: Game, b: &mut [u8], e: &MonEdit, rng: &mut Rng) -> Result<(String, Vec<String>), String> {
    if game.generation() == 1 { gen1::add(b, e) } else { gen3::add(game, b, e, rng) }
}

fn check_bytes(game: Game, b: &[u8]) -> Result<(), String> {
    if game.generation() == 1 { gen1::check(b) } else { gen3::check(game, b) }
}

/// The save editor's page for one game.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PokemonSave {
    pub id: String,
    pub game: Game,
    pub game_name: String,
    pub generation: u8,
    /// There's a save file next to the game.
    pub save_found: bool,
    pub party: Option<Party>,
    /// Why the save can't be read, if it can't.
    pub problem: Option<String>,
    /// Why it can't be changed right now (the game is open).
    pub busy: Option<String>,
    /// There's an admin password, so changes can be unlocked.
    pub admin_password: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Named {
    pub id: u16,
    pub name: &'static str,
}

/// Everything the editor's pickers offer for one game.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub generation: u8,
    pub species: Vec<Named>,
    pub moves: Vec<Named>,
    pub items: Vec<Named>,
    pub natures: Vec<Named>,
    /// The Poké Balls a Pokémon can be in (Game Boy Advance only).
    pub balls: Vec<Named>,
    pub stats: Vec<&'static str>,
    pub max_iv: u8,
    pub max_ev: u16,
    pub max_ev_total: Option<u16>,
}

pub fn catalog(game: Game) -> Catalog {
    let named = |names: &[&'static str], max: usize| names.iter().enumerate().skip(1).take(max).map(|(i, &n)| Named { id: i as u16, name: n }).collect::<Vec<_>>();
    let mut moves = named(&data::MOVE_NAMES, if game.generation() == 1 { 165 } else { 354 });
    moves.retain(|m| m.id != STRUGGLE);
    moves.sort_by_key(|m| m.name);
    let mut species = named(&data::SPECIES_NAMES, if game.generation() == 1 { 151 } else { 386 });
    species.sort_by_key(|s| s.id);
    if game.generation() == 1 {
        Catalog {
            generation: 1,
            species,
            moves,
            items: Vec::new(),
            natures: Vec::new(),
            balls: Vec::new(),
            stats: vec!["HP", "Attack", "Defense", "Speed", "Special"],
            max_iv: 15,
            max_ev: 65535,
            max_ev_total: None,
        }
    } else {
        let mut items: Vec<Named> = data::ITEMS3.iter().filter(|(i, _)| holdable(*i)).map(|&(id, name)| Named { id, name }).collect();
        items.sort_by_key(|i| i.name);
        Catalog {
            generation: 3,
            species,
            moves,
            items,
            natures: gen3::NATURES.iter().enumerate().map(|(i, &n)| Named { id: i as u16, name: n }).collect(),
            balls: gen3::BALLS.iter().enumerate().map(|(i, &n)| Named { id: i as u16 + 1, name: n }).collect(),
            stats: vec!["HP", "Attack", "Defense", "Speed", "Sp. Atk", "Sp. Def"],
            max_iv: 31,
            max_ev: 255,
            max_ev_total: Some(510),
        }
    }
}

/// The browser preview's sample: an Emerald party made with the same code
/// that edits real saves, the catalog, and base stats and PP (so the preview
/// can work out stats and PP after an edit).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sample {
    pub save: PokemonSave,
    pub catalog: Catalog,
    pub base: Vec<[u8; 6]>,
    /// Base PP by move id.
    pub pp: Vec<u8>,
}

/// A sample party member: dex number, level, nickname, moves, IVs, item,
/// nature, shiny, ball.
type SampleMon = (u16, u8, &'static str, [u16; 4], [u8; 6], u16, u8, bool, u8);

pub fn sample() -> Sample {
    let game = Game::Emerald;
    let mut b = gen3::blank(game, "MAY", 0x0D2C_5F31);
    let mut rng = Rng(2026);
    let party: [SampleMon; 4] = [
        (260, 38, "", [57, 341, 182, 58], [24, 31, 18, 9, 27, 30], 200, 3, false, 4),
        (25, 24, "Sparky", [85, 98, 86, 21], [31, 12, 20, 31, 28, 15], 0, 10, false, 12),
        (282, 33, "", [94, 104, 347, 100], [11, 4, 25, 22, 31, 26], 0, 15, false, 3),
        (334, 35, "Cumulus", [337, 225, 219, 63], [20, 26, 30, 17, 8, 22], 0, 2, true, 11),
    ];
    for (dex, level, nick, moves, ivs, item, nature, shiny, ball) in party {
        let _ = add_bytes(game, &mut b, &MonEdit { species: Some(dex), level: Some(level), ..Default::default() }, &mut rng);
        let slot = read_bytes(game, &b).map(|p| p.mons.len().saturating_sub(1)).unwrap_or(0);
        let e = MonEdit {
            nickname: (!nick.is_empty()).then(|| nick.to_string()),
            moves: Some(moves.to_vec()),
            ivs: Some(ivs.to_vec()),
            evs: Some(vec![12, 40, 8, 20, 30, 10]),
            item: Some(item),
            nature: Some(nature),
            shiny: Some(shiny),
            ball: Some(ball),
            ..Default::default()
        };
        let _ = edit_bytes(game, &mut b, slot, &e, &mut rng);
    }
    let party = read_bytes(game, &b).ok();
    let save = PokemonSave {
        id: "GBA/Pokemon Emerald.gba".into(),
        game,
        game_name: game.name().into(),
        generation: 3,
        save_found: true,
        party,
        problem: None,
        busy: None,
        admin_password: true,
    };
    let mut base = vec![[0u8; 6]];
    base.extend(data::GEN3.iter().map(|s| s.base));
    Sample { save, catalog: catalog(game), base, pp: data::PP3.to_vec() }
}

// ---------------------------------------------------------------- files

/// The game and its save for a game in the games folder.
fn locate(id: &str) -> Result<(Game, PathBuf), String> {
    let root = super::load_config().library.ok_or("Choose your games folder first.")?;
    let file = super::game_file(Path::new(&root), id)?;
    let game = Game::of_file(&file).ok_or(UNSUPPORTED)?;
    Ok((game, super::player::save_path(&file)))
}

fn sha_hex(b: &[u8]) -> String {
    Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect()
}

fn write_atomic(path: &Path, b: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension("sav.kakusei-tmp");
    fs::write(&tmp, b).map_err(|e| format!("Couldn't write the save: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Couldn't write the save: {e}")
    })
}

/// Why the save can't be changed right now, if it can't.
pub(crate) fn busy(save: &Path) -> Option<String> {
    if super::player::is_open(save) {
        return Some("The game is open in Kakusei's window. Close it first, so it doesn't save over the change.".into());
    }
    let mut sys = sysinfo::System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    if sys.processes().values().any(|p| p.name().to_string_lossy().to_lowercase().starts_with("mgba")) {
        return Some("mGBA is open. Close it first: it keeps the save open and would write over the change.".into());
    }
    None
}

fn page(id: &str, game: Game, save: &Path) -> PokemonSave {
    let bytes = fs::read(save).ok();
    let (party, problem) = match &bytes {
        None => (None, None),
        Some(b) => match read_bytes(game, b) {
            Ok(p) => (Some(p), None),
            Err(e) => (None, Some(e)),
        },
    };
    PokemonSave {
        id: id.to_string(),
        game,
        game_name: game.name().to_string(),
        generation: game.generation(),
        save_found: bytes.is_some(),
        party,
        problem,
        busy: busy(save),
        admin_password: matches!(crate::family::load(), Ok(Some(_))),
    }
}

/// The party in a game's save. Needs no password: it only reads.
pub fn view(id: &str) -> Result<PokemonSave, String> {
    let (game, save) = locate(id)?;
    Ok(page(id, game, &save))
}

pub fn catalog_for(id: &str) -> Result<Catalog, String> {
    Ok(catalog(locate(id)?.0))
}

/// Writes `after` over the save, keeping a copy of `before`, and logs it.
pub(crate) fn commit(save: &Path, before: Option<&[u8]>, after: &[u8], title: String, detail: String) -> Result<(), String> {
    let backup = match before {
        Some(b) => {
            let dir = data_dir().join("pokemon").join("backups");
            fs::create_dir_all(&dir).map_err(|e| format!("Couldn't keep a copy of the save: {e}"))?;
            let p = dir.join(format!("{}.sav", uuid::Uuid::new_v4().simple()));
            fs::write(&p, b).map_err(|e| format!("Couldn't keep a copy of the save: {e}"))?;
            Some(p.to_string_lossy().into_owned())
        }
        None => None,
    };
    write_atomic(save, after)?;
    let undo = UndoData::GameSave { save: save.to_string_lossy().into_owned(), backup, after_sha: sha_hex(after) };
    changes::record(vec![ChangeRecord::new(title, Some(detail), Some(undo))])?;
    Ok(())
}

fn change(game: Game, save: &Path, f: impl FnOnce(&mut Vec<u8>) -> Result<(String, String), String>) -> Result<(), String> {
    if let Some(why) = busy(save) {
        return Err(why);
    }
    let before = fs::read(save).map_err(|_| format!("There's no save for {} yet. Play it and save in the game first.", game.name()))?;
    let mut after = before.clone();
    let (title, detail) = f(&mut after)?;
    commit(save, Some(&before), &after, title, detail)
}

fn sentence(said: &[String]) -> String {
    let mut s = said.join(", ");
    if let Some(first) = s.get(..1) {
        s = first.to_uppercase() + &s[1..];
    }
    s + "."
}

fn edit_file(game: Game, save: &Path, slot: usize, e: &MonEdit) -> Result<(), String> {
    change(game, save, |b| {
        let (name, said) = edit_bytes(game, b, slot, e, &mut Rng::new())?;
        Ok((format!("Changed {name} in {}", game.name()), if said.is_empty() { "Healed it.".into() } else { sentence(&said) }))
    })
}

fn add_file(game: Game, save: &Path, e: &MonEdit) -> Result<(), String> {
    change(game, save, |b| {
        let (name, said) = add_bytes(game, b, e, &mut Rng::new())?;
        Ok((format!("Added {name} to the party in {}", game.name()), sentence(&said)))
    })
}

fn import_file(game: Game, save: &Path, from: &Path) -> Result<(), String> {
    if let Some(why) = busy(save) {
        return Err(why);
    }
    let meta = fs::metadata(from).map_err(|_| "That file can't be opened.".to_string())?;
    // A save, maybe with a few bytes of clock data after it.
    if !meta.is_file() || meta.len() < game.save_size() as u64 || meta.len() > game.save_size() as u64 + 0x100 {
        return Err(format!("That isn't a {} save: the size is wrong.", game.name()));
    }
    let new = fs::read(from).map_err(|e| format!("That file can't be read: {e}"))?;
    check_bytes(game, &new).map_err(|e| format!("That file can't be imported. {e}"))?;
    let before = fs::read(save).ok();
    if before.as_deref() == Some(&new[..]) {
        return Err("That's the same save the game already has.".into());
    }
    let name = from.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    commit(save, before.as_deref(), &new, format!("Imported a save into {}", game.name()), format!("From {name}. The save it replaced was kept, so this can be undone."))
}

pub fn edit(password: &str, id: &str, slot: usize, e: &MonEdit) -> Result<PokemonSave, String> {
    crate::family::check_admin(password)?;
    let (game, save) = locate(id)?;
    let _ = super::saves::snapshot(id, &save, super::saves::Reason::BeforeChange);
    edit_file(game, &save, slot, e)?;
    Ok(page(id, game, &save))
}

pub fn add(password: &str, id: &str, e: &MonEdit) -> Result<PokemonSave, String> {
    crate::family::check_admin(password)?;
    let (game, save) = locate(id)?;
    let _ = super::saves::snapshot(id, &save, super::saves::Reason::BeforeChange);
    add_file(game, &save, e)?;
    Ok(page(id, game, &save))
}

/// Replaces the game's save with a file the user picked (a backup, or a save
/// from another emulator).
pub fn import(password: &str, id: &str, from: &str) -> Result<PokemonSave, String> {
    crate::family::check_admin(password)?;
    let (game, save) = locate(id)?;
    let _ = super::saves::snapshot(id, &save, super::saves::Reason::BeforeChange);
    import_file(game, &save, Path::new(from))?;
    Ok(page(id, game, &save))
}

/// Copies the game's save to a file the user picked. Only reads the save.
pub fn export(id: &str, to: &str) -> Result<String, String> {
    let (game, save) = locate(id)?;
    let b = fs::read(&save).map_err(|_| format!("There's no save for {} yet.", game.name()))?;
    let to = Path::new(to);
    if to == save {
        return Err("Pick a different place to save the copy.".into());
    }
    fs::write(to, b).map_err(|e| format!("Couldn't save the copy: {e}"))?;
    Ok(format!("Saved a copy of the {} save.", game.name()))
}

/// Undo: puts the save back as it was, unless it has changed since (the game
/// saved, or a newer change from Kakusei).
pub(crate) fn restore(save: &str, backup: Option<&str>, after_sha: &str) -> Result<(), String> {
    let save = Path::new(save);
    if let Some(why) = busy(save) {
        return Err(why);
    }
    match fs::read(save) {
        Ok(now) if sha_hex(&now) != after_sha => {
            return Err("The save has changed since (the game saved, or a newer change in this list), so undoing this would throw away newer progress. Undo the newer changes first, or leave it as it is.".into());
        }
        Err(_) if backup.is_some() => return Err("The save isn't there any more, so there's nothing to undo.".into()),
        _ => {}
    }
    match backup {
        Some(b) => {
            let old = fs::read(b).map_err(|_| "The copy of the save from before this change is gone, so it can't be undone.".to_string())?;
            write_atomic(save, &old)
        }
        None => fs::remove_file(save).or_else(|e| if e.kind() == std::io::ErrorKind::NotFound { Ok(()) } else { Err(format!("Couldn't remove the imported save: {e}")) }),
    }
}

/// Undo is possible while the copy from before is there.
pub(crate) fn backup_exists(backup: Option<&str>) -> bool {
    backup.is_none_or(|b| Path::new(b).is_file())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::changes::tests::with_temp_data_dir;

    #[test]
    fn detects_the_games_from_their_headers() {
        let mut gba = vec![0u8; 0x150];
        gba[0xB2] = 0x96;
        for (code, game) in [(b"BPEE", Some(Game::Emerald)), (b"AXVE", Some(Game::Ruby)), (b"BPRD", Some(Game::FireRed)), (b"BPEJ", None), (b"ZZZE", None)] {
            gba[0xAC..0xB0].copy_from_slice(code);
            assert_eq!(Game::detect(&gba), game, "{code:?}");
        }
        let mut gb = vec![0u8; 0x150];
        gb[0x14A] = 1;
        gb[0x143] = 0x80; // Game Boy Color flag after the title
        for (title, game) in [(&b"POKEMON YELLOW"[..], Some(Game::Yellow)), (b"POKEMON RED", Some(Game::Red)), (b"TETRIS", None)] {
            gb[0x134..0x143].fill(0);
            gb[0x134..0x134 + title.len()].copy_from_slice(title);
            assert_eq!(Game::detect(&gb), game);
        }
        gb[0x14A] = 0;
        assert_eq!(Game::detect(&gb), None, "Japanese releases aren't supported");
        assert_eq!(Game::detect(&gb[..0x100]), None);
    }

    #[test]
    fn names_and_moves_are_checked() {
        assert!(same_name("Mr.Mime", "MR. MIME"));
        assert!(same_name("FARFETCH’D", "farfetch'd"));
        assert!(!same_name("Sparky", "PIKACHU"));
        assert_eq!(check_moves(&[0, 57, 0, 89], 354).unwrap(), [57, 89]);
        assert!(check_moves(&[1, 2, 3, 4, 5], 354).is_err());
        assert!(check_moves(&[STRUGGLE], 354).is_err());
        assert!(check_moves(&[355], 354).is_err());
        assert!(holdable(200) && holdable(289) && !holdable(121) && !holdable(259) && !holdable(339));
    }

    #[test]
    fn catalog_lists_what_each_game_has() {
        let c = catalog(Game::Red);
        assert_eq!((c.species.len(), c.moves.len(), c.items.len(), c.max_iv), (151, 164, 0, 15));
        let c = catalog(Game::Emerald);
        assert_eq!((c.species.len(), c.moves.len(), c.natures.len(), c.max_iv), (386, 353, 25, 31));
        assert!(c.items.iter().any(|i| i.name == "Leftovers") && !c.items.iter().any(|i| i.name.ends_with("Mail")));
        assert_eq!(c.species[0].name, "Bulbasaur");
    }

    #[test]
    fn the_preview_sample_is_a_real_party() {
        let s = sample();
        let p = s.save.party.unwrap();
        assert_eq!(p.mons.iter().map(|m| m.nickname.as_str()).collect::<Vec<_>>(), ["SWAMPERT", "Sparky", "GARDEVOIR", "Cumulus"]);
        assert_eq!(p.mons[0].item_name.as_deref(), Some("Leftovers"));
        assert_eq!(p.mons[3].shiny, Some(true));
        assert_eq!(p.mons[1].moves[0].name, "Thunderbolt");
        assert_eq!(s.base.len(), 387);
    }

    #[test]
    fn edits_are_logged_and_undo_puts_the_save_back() {
        with_temp_data_dir(|| {
            let dir = tempfile::tempdir().unwrap();
            let save = dir.path().join("emerald.sav");
            let original = gen3::tests::sample(Game::Emerald, &[(258, 5)]);
            fs::write(&save, &original).unwrap();

            edit_file(Game::Emerald, &save, 0, &MonEdit { level: Some(40), ..Default::default() }).unwrap();
            let after = fs::read(&save).unwrap();
            assert_eq!(read_bytes(Game::Emerald, &after).unwrap().mons[0].level, 40);
            let log = changes::list().unwrap();
            let rec = &log[0];
            assert_eq!(rec.title, "Changed MUDKIP in Pokémon Emerald");
            assert_eq!(rec.detail.as_deref(), Some("Level 5 → 40."));

            changes::undo(&rec.id).unwrap();
            assert_eq!(fs::read(&save).unwrap(), original);

            // Once the game saves again, undo leaves the newer save alone.
            add_file(Game::Emerald, &save, &MonEdit { species: Some(25), ..Default::default() }).unwrap();
            let id = changes::list().unwrap()[0].id.clone();
            let mut played = fs::read(&save).unwrap();
            played[0x10] ^= 1;
            fs::write(&save, &played).unwrap();
            assert!(changes::undo(&id).unwrap_err().contains("changed since"));
            assert_eq!(fs::read(&save).unwrap(), played);

            // Nothing is changed (or logged) when the edit is refused.
            let n = changes::list().unwrap().len();
            fs::write(&save, &original).unwrap();
            assert!(edit_file(Game::Emerald, &save, 0, &MonEdit { level: Some(0), ..Default::default() }).is_err());
            assert_eq!(fs::read(&save).unwrap(), original);
            assert_eq!(changes::list().unwrap().len(), n);
        });
    }

    #[test]
    fn imports_a_save_and_undo_removes_it() {
        with_temp_data_dir(|| {
            let dir = tempfile::tempdir().unwrap();
            let save = dir.path().join("red.sav");
            let from = dir.path().join("backup.sav");
            let mut other = gen1::tests::sample(&[(7, 9)]);
            other.extend_from_slice(&[0; 16]); // clock bytes some emulators add
            fs::write(&from, &other).unwrap();

            // A file that isn't a save of this game is refused.
            let junk = dir.path().join("junk.sav");
            fs::write(&junk, vec![0u8; 0x8000]).unwrap();
            assert!(import_file(Game::Red, &save, &junk).unwrap_err().contains("can't be imported"));
            fs::write(&junk, vec![0u8; 100]).unwrap();
            assert!(import_file(Game::Red, &save, &junk).unwrap_err().contains("size"));
            assert!(import_file(Game::Emerald, &save, &from).is_err());

            import_file(Game::Red, &save, &from).unwrap();
            assert_eq!(read_bytes(Game::Red, &fs::read(&save).unwrap()).unwrap().mons[0].species_name, "Squirtle");
            assert!(import_file(Game::Red, &save, &from).unwrap_err().contains("same save"));
            let rec = changes::list().unwrap()[0].clone();
            assert_eq!(rec.title, "Imported a save into Pokémon Red");
            changes::undo(&rec.id).unwrap();
            assert!(!save.exists(), "there was no save before, so undo takes the imported one away");
        });
    }
}
