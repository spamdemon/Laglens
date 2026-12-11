//! Creature maker: the user's own creatures in Pokémon Emerald, FireRed and
//! LeafGreen (the English and European releases), played in Kakusei's window.
//!
//! - A creature takes the place of a species the user picks, everywhere in
//!   the game (in the wild, with trainers, in the party and boxes): its name,
//!   types, base stats, abilities, the moves it learns by level, and its
//!   pictures (front, back, shiny colors and party icon). Everything else
//!   stays that species' (growth rate, gender ratio, evolutions, cry,
//!   Pokédex entry), so saves keep working: a save only holds species
//!   numbers, and the experience a level needs doesn't change.
//! - Kakusei ships no Pokémon art. Pictures are the user's own: 64×64 PNGs
//!   with up to 15 colors and a see-through background.
//! - Applied in memory each time the game opens in Kakusei's window, after
//!   the patches: the game file never changes. New data goes after the end
//!   of the game (a GBA game can be up to 32 MB) and the tables point to it.
//! - The tables are found by their shape and by data every release has
//!   (Bulbasaur's stats and moves, the icon palette list), as laid out in
//!   the pret decompilations (pokeemerald, pokefirered). If one isn't found
//!   (another release, or a patch moved it), nothing changes and Kakusei
//!   says so.
//! - Seeing, making, changing and turning creatures on or off need the admin
//!   password, like cheats and mods.

use std::collections::BTreeMap;
use std::fs;
use std::io::Cursor;
use std::path::PathBuf;

use base64::Engine;
use serde::{Deserialize, Serialize};

use super::data::{GEN3, MOVE_NAMES, SPECIES_NAMES};
use super::{gen3, Game, Named};
use crate::changes::data_dir;

/// Creatures one game can have.
pub const MAX_CREATURES: usize = 20;
/// Moves a creature can learn by level (the games' own lists are about this long).
pub const MAX_MOVES: usize = 20;
/// Rows in the species tables (with Unown's forms and the egg).
const ROWS: usize = 440;
/// Pictures are 64×64.
const PIC: usize = 64;
/// The biggest GBA game.
const ROM_MAX: usize = 32 * 1024 * 1024;
/// Where the game is in the GBA's memory.
const ROM: u32 = 0x0800_0000;
/// The biggest picture file Kakusei reads.
pub const MAX_PICTURE: u64 = 1024 * 1024;
/// The last species index (Chimecho); 252–276 are unused placeholders.
const LAST_SPECIES: u16 = 411;
/// The species list's own name for species 0, in every language.
const QUESTION_MARKS: u8 = 0xAC;

pub static TYPES: [&str; 18] = [
    "Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel", "???", "Fire", "Water", "Grass", "Electric", "Psychic",
    "Ice", "Dragon", "Dark",
];
/// The ??? type: the games keep it for Curse; no Pokémon has it.
const MYSTERY: u8 = 9;

pub static ABILITIES: [&str; 78] = [
    "", "Stench", "Drizzle", "Speed Boost", "Battle Armor", "Sturdy", "Damp", "Limber", "Sand Veil", "Static", "Volt Absorb", "Water Absorb",
    "Oblivious", "Cloud Nine", "Compound Eyes", "Insomnia", "Color Change", "Immunity", "Flash Fire", "Shield Dust", "Own Tempo",
    "Suction Cups", "Intimidate", "Shadow Tag", "Rough Skin", "Wonder Guard", "Levitate", "Effect Spore", "Synchronize", "Clear Body",
    "Natural Cure", "Lightning Rod", "Serene Grace", "Swift Swim", "Chlorophyll", "Illuminate", "Trace", "Huge Power", "Poison Point",
    "Inner Focus", "Magma Armor", "Water Veil", "Magnet Pull", "Soundproof", "Rain Dish", "Sand Stream", "Pressure", "Thick Fat",
    "Early Bird", "Flame Body", "Run Away", "Keen Eye", "Hyper Cutter", "Pickup", "Truant", "Hustle", "Cute Charm", "Plus", "Minus",
    "Forecast", "Sticky Hold", "Shed Skin", "Guts", "Marvel Scale", "Liquid Ooze", "Overgrow", "Blaze", "Torrent", "Swarm", "Rock Head",
    "Drought", "Arena Trap", "Vital Spirit", "White Smoke", "Pure Power", "Shell Armor", "Cacophony", "Air Lock",
];

/// A move it learns at a level.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LevelMove {
    pub level: u8,
    #[serde(rename = "move")]
    pub id: u16,
}

/// A creature the user made.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Creature {
    /// Empty for a new one.
    #[serde(default)]
    pub id: String,
    pub name: String,
    /// The species (its index in the game) it takes the place of.
    pub replaces: u16,
    pub types: [u8; 2],
    /// Base stats in the game's order: HP, Attack, Defense, Speed, Sp. Atk, Sp. Def.
    pub stats: [u8; 6],
    /// The second is 0 for none.
    pub abilities: [u8; 2],
    pub moves: Vec<LevelMove>,
    /// The front picture: a PNG, base64.
    pub front: String,
    /// The back picture; none = the front one, flipped.
    #[serde(default)]
    pub back: Option<String>,
    #[serde(default = "yes")]
    pub on: bool,
}

fn yes() -> bool {
    true
}

/// The list as the page sends it back: on or off; left out = removed.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreatureState {
    pub id: String,
    pub on: bool,
}

/// What the maker's pickers offer.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatureCatalog {
    /// Species it can take the place of, by their index in the game.
    pub species: Vec<Named>,
    pub types: Vec<Named>,
    pub abilities: Vec<Named>,
    pub moves: Vec<Named>,
    /// Each species' own base stats and level-up moves, to start a creature
    /// from the one it takes the place of.
    pub starts: Vec<Start>,
}

/// A species' base stats (game order) and level-up moves (up to the maker's limit).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    pub id: u16,
    pub stats: [u8; 6],
    pub moves: Vec<LevelMove>,
}

/// A species' own stats and moves. Learnsets longer than the maker's limit
/// keep every level-1 move and then the earliest others.
pub fn start_of(index: u16) -> Option<Start> {
    let s = GEN3.iter().find(|s| s.index == index)?;
    let mut moves: Vec<LevelMove> = Vec::new();
    for &(level, id) in s.learn {
        if moves.len() < MAX_MOVES && !moves.iter().any(|m| m.id == id) {
            moves.push(LevelMove { level, id });
        }
    }
    Some(Start { id: index, stats: s.base, moves })
}

/// A picture the user picked, checked.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Picture {
    /// The PNG, base64.
    pub png: String,
    /// Its colors, without the see-through background.
    pub colors: usize,
}

pub fn catalog() -> CreatureCatalog {
    let mut species: Vec<Named> = GEN3.iter().enumerate().map(|(i, s)| Named { id: s.index, name: SPECIES_NAMES[i + 1] }).collect();
    species.sort_by_key(|n| n.name);
    CreatureCatalog {
        species,
        types: TYPES.iter().enumerate().filter(|(i, _)| *i as u8 != MYSTERY).map(|(i, &n)| Named { id: i as u16, name: n }).collect(),
        abilities: ABILITIES.iter().enumerate().skip(1).map(|(i, &n)| Named { id: i as u16, name: n }).collect(),
        moves: MOVE_NAMES.iter().enumerate().skip(1).filter(|(i, _)| *i != 165).map(|(i, &n)| Named { id: i as u16, name: n }).collect(),
        starts: GEN3.iter().filter_map(|s| start_of(s.index)).collect(),
    }
}

/// The name of the species with this index.
pub fn species_name(index: u16) -> Option<&'static str> {
    GEN3.iter().position(|s| s.index == index).map(|i| SPECIES_NAMES[i + 1])
}

// ---------------------------------------------------------------- pictures

/// A 64×64 picture: each pixel's color (5 bits a channel), or None if see-through.
struct Pic(Vec<Option<[u8; 3]>>);

fn b64() -> base64::engine::GeneralPurpose {
    base64::engine::general_purpose::STANDARD
}

fn read_png(bytes: &[u8]) -> Result<Pic, String> {
    let not = || "That isn't a PNG picture Kakusei can read. Save it as a PNG in your paint app.".to_string();
    let mut d = png::Decoder::new(Cursor::new(bytes));
    d.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16 | png::Transformations::ALPHA);
    let mut r = d.read_info().map_err(|_| not())?;
    let (w, h) = (r.info().width as usize, r.info().height as usize);
    if (w, h) != (PIC, PIC) {
        return Err(format!("The picture is {w}×{h}. Pokémon pictures are 64×64: draw yours on a 64×64 canvas."));
    }
    let had_alpha = matches!(r.info().color_type, png::ColorType::Rgba | png::ColorType::GrayscaleAlpha) || r.info().trns.is_some();
    let mut buf = vec![0; r.output_buffer_size().ok_or_else(not)?];
    let out = r.next_frame(&mut buf).map_err(|_| not())?;
    let px: Vec<[u8; 4]> = match out.color_type {
        png::ColorType::Rgba => buf.chunks(4).take(PIC * PIC).map(|c| [c[0], c[1], c[2], c[3]]).collect(),
        png::ColorType::GrayscaleAlpha => buf.chunks(2).take(PIC * PIC).map(|c| [c[0], c[0], c[0], c[1]]).collect(),
        _ => return Err(not()),
    };
    // Without see-through pixels, the top-left pixel's color is the background.
    let bg = (!had_alpha).then(|| px[0]);
    Ok(Pic(px
        .iter()
        .map(|&p| {
            let clear = p[3] < 128 || bg.is_some_and(|b| b[..3] == p[..3]);
            (!clear).then_some([p[0] >> 3, p[1] >> 3, p[2] >> 3])
        })
        .collect()))
}

fn decode(png_b64: &str) -> Result<Pic, String> {
    let bytes = b64().decode(png_b64).map_err(|_| "A picture is damaged. Pick it again.".to_string())?;
    read_png(&bytes)
}

fn colors_of<'a>(pics: impl Iterator<Item = &'a Pic>) -> Vec<[u8; 3]> {
    let mut out: Vec<[u8; 3]> = Vec::new();
    for p in pics {
        for c in p.0.iter().flatten() {
            if !out.contains(c) {
                out.push(*c);
            }
        }
    }
    out
}

/// Checks a picture the user picked: 64×64, up to 15 colors, not empty.
pub fn picture(bytes: &[u8]) -> Result<Picture, String> {
    let pic = read_png(bytes)?;
    let colors = colors_of(std::iter::once(&pic)).len();
    if colors == 0 {
        return Err("The picture is empty: everything in it is see-through.".into());
    }
    if colors > 15 {
        return Err(format!(
            "The picture has {colors} colors. Game Boy Advance pictures have 15 at most, plus the see-through background: reduce the colors in your paint app (for example, save it as a 16-color PNG)."
        ));
    }
    Ok(Picture { png: b64().encode(bytes), colors })
}

/// Reads and checks a picture file the user picked. Needs the admin password.
pub fn picture_file(password: &str, path: &std::path::Path) -> Result<Picture, String> {
    crate::family::check_admin(password)?;
    let size = fs::metadata(path).map_err(|e| format!("Couldn't read the picture: {e}"))?.len();
    if size > MAX_PICTURE {
        return Err("That file is too big for a 64×64 picture. Pick a PNG under 1 MB.".into());
    }
    picture(&fs::read(path).map_err(|e| format!("Couldn't read the picture: {e}"))?)
}

/// A creature's pictures, ready for the game: palette indexes (0 = see-through).
struct Sprite {
    colors: Vec<[u8; 3]>,
    front: Vec<u8>,
    back: Vec<u8>,
}

fn sprite(c: &Creature) -> Result<Sprite, String> {
    let front = decode(&c.front)?;
    let back = match &c.back {
        Some(b) => decode(b)?,
        // No back picture: the front one, flipped.
        None => Pic((0..PIC * PIC).map(|i| front.0[(i / PIC) * PIC + PIC - 1 - i % PIC]).collect()),
    };
    let colors = colors_of([&front, &back].into_iter());
    if colors.is_empty() {
        return Err("The front picture is empty: everything in it is see-through.".into());
    }
    if colors.len() > 15 {
        return Err(format!(
            "The front and back pictures use {} colors together. They share one palette of 15 colors (plus the see-through background): use the same colors in both.",
            colors.len()
        ));
    }
    let index = |p: &Pic| p.0.iter().map(|c| c.map(|c| colors.iter().position(|&x| x == c).unwrap() as u8 + 1).unwrap_or(0)).collect();
    Ok(Sprite { front: index(&front), back: index(&back), colors })
}

/// 4 bits a pixel in 8×8 tiles, row by row: the GBA's picture format.
fn tiles(ix: &[u8], w: usize, h: usize) -> Vec<u8> {
    let mut out = Vec::with_capacity(w * h / 2);
    for ty in 0..h / 8 {
        for tx in 0..w / 8 {
            for y in 0..8 {
                for x in (0..8).step_by(2) {
                    let at = (ty * 8 + y) * w + tx * 8 + x;
                    out.push(ix[at] | (ix[at + 1] << 4));
                }
            }
        }
    }
    out
}

fn bgr555(c: [u8; 3]) -> u16 {
    c[0] as u16 | (c[1] as u16) << 5 | (c[2] as u16) << 10
}

fn rgb_of(v: u16) -> [u8; 3] {
    [(v & 31) as u8, ((v >> 5) & 31) as u8, ((v >> 10) & 31) as u8]
}

/// 16 colors, 2 bytes each; color 0 is the see-through one.
fn palette(colors: &[[u8; 3]]) -> Vec<u8> {
    let mut out = vec![0u8; 32];
    for (i, &c) in colors.iter().enumerate() {
        out[(i + 1) * 2..(i + 1) * 2 + 2].copy_from_slice(&bgr555(c).to_le_bytes());
    }
    out
}

/// The shiny colors: each color's red, green and blue turned round.
fn shiny(colors: &[[u8; 3]]) -> Vec<[u8; 3]> {
    colors.iter().map(|c| [c[2], c[0], c[1]]).collect()
}

/// Where the picture is in its 64×64 frame: the size of the drawn part
/// (in 8-pixel steps, width << 4 | height) and the empty rows under it.
fn coords(ix: &[u8]) -> [u8; 2] {
    let drawn: Vec<(usize, usize)> = (0..PIC * PIC).filter(|&i| ix[i] != 0).map(|i| (i % PIC, i / PIC)).collect();
    let (l, r) = (drawn.iter().map(|p| p.0).min().unwrap_or(0), drawn.iter().map(|p| p.0).max().unwrap_or(PIC - 1));
    let (t, b) = (drawn.iter().map(|p| p.1).min().unwrap_or(0), drawn.iter().map(|p| p.1).max().unwrap_or(PIC - 1));
    let w = (r - l + 1).div_ceil(8) as u8;
    let h = (b - t + 1).div_ceil(8) as u8;
    [w << 4 | h, (PIC - 1 - b) as u8]
}

/// The party icon: the front picture made to fit 32×32, in whichever of the
/// game's three icon palettes is closest; two frames (the second a pixel
/// higher, so it bobs). Returns the tiles and the palette's number.
fn icon(s: &Sprite, palettes: &[[u16; 16]; 3]) -> (Vec<u8>, u8) {
    let ix = &s.front;
    let drawn: Vec<usize> = (0..PIC * PIC).filter(|&i| ix[i] != 0).collect();
    let l = drawn.iter().map(|i| i % PIC).min().unwrap_or(0);
    let r = drawn.iter().map(|i| i % PIC).max().unwrap_or(PIC - 1);
    let t = drawn.iter().map(|i| i / PIC).min().unwrap_or(0);
    let b = drawn.iter().map(|i| i / PIC).max().unwrap_or(PIC - 1);
    let (w, h) = (r - l + 1, b - t + 1);
    // Halve it when it doesn't fit in 30×30.
    let step = if w.max(h) > 30 { 2 } else { 1 };
    let (sw, sh) = (w.div_ceil(step), h.div_ceil(step));
    let (ox, oy) = ((32 - sw) / 2, if sh < 32 { 31 - sh } else { 0 });
    let mut small = vec![0u8; 32 * 32];
    for y in 0..sh {
        for x in 0..sw {
            small[(oy + y) * 32 + ox + x] = ix[(t + y * step) * PIC + l + x * step];
        }
    }
    // The icon palette closest to the picture's colors, weighted by how much each is used.
    let dist = |a: [u8; 3], b: [u8; 3]| (0..3).map(|i| (a[i] as i32 - b[i] as i32).pow(2)).sum::<i32>();
    let nearest = |c: [u8; 3], p: &[u16; 16]| (1..16).min_by_key(|&j| dist(c, rgb_of(p[j]))).unwrap() as u8;
    let used: Vec<usize> = (1..=s.colors.len()).map(|k| small.iter().filter(|&&v| v as usize == k).count()).collect();
    let pal = (0..3)
        .min_by_key(|&p| s.colors.iter().zip(&used).map(|(&c, &n)| dist(c, rgb_of(palettes[p][nearest(c, &palettes[p]) as usize])) as i64 * n as i64).sum::<i64>())
        .unwrap();
    let map: Vec<u8> = std::iter::once(0).chain(s.colors.iter().map(|&c| nearest(c, &palettes[pal]))).collect();
    let frame1: Vec<u8> = small.iter().map(|&v| map[v as usize]).collect();
    let mut frame2 = vec![0u8; 32 * 32];
    frame2[..32 * 31].copy_from_slice(&frame1[32..]);
    let both: Vec<u8> = frame1.into_iter().chain(frame2).collect();
    (tiles(&both, 32, 64), pal as u8)
}

/// LZ77 the way the GBA's BIOS unpacks it (type 0x10). Kakusei only writes
/// plain bytes (no back-references): bigger, but always right.
fn lz77(data: &[u8]) -> Vec<u8> {
    let n = data.len();
    let mut out = vec![0x10, n as u8, (n >> 8) as u8, (n >> 16) as u8];
    for chunk in data.chunks(8) {
        out.push(0);
        out.extend_from_slice(chunk);
    }
    out
}

/// Unpacks LZ77 data, to check what the tests wrote.
#[cfg(test)]
fn unlz77(b: &[u8]) -> Option<Vec<u8>> {
    if b.first() != Some(&0x10) || b.len() < 4 {
        return None;
    }
    let n = b[1] as usize | (b[2] as usize) << 8 | (b[3] as usize) << 16;
    let mut out = Vec::with_capacity(n);
    let mut i = 4;
    while out.len() < n {
        let flags = *b.get(i)?;
        i += 1;
        for bit in (0..8).rev() {
            if out.len() >= n {
                break;
            }
            if flags >> bit & 1 == 0 {
                out.push(*b.get(i)?);
                i += 1;
            } else {
                let (x, y) = (*b.get(i)? as usize, *b.get(i + 1)? as usize);
                i += 2;
                let (len, disp) = ((x >> 4) + 3, ((x & 15) << 8 | y) + 1);
                for _ in 0..len {
                    let c = *out.get(out.len().checked_sub(disp)?)?;
                    out.push(c);
                }
            }
        }
    }
    Some(out)
}

// ---------------------------------------------------------------- the game's tables

fn get16(b: &[u8], o: usize) -> Option<u16> {
    b.get(o..o + 2).map(|s| u16::from_le_bytes([s[0], s[1]]))
}

fn get32(b: &[u8], o: usize) -> Option<u32> {
    b.get(o..o + 4).map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

fn put32(b: &mut [u8], o: usize, v: u32) {
    b[o..o + 4].copy_from_slice(&v.to_le_bytes());
}

/// A pointer into the game, as a position in the file.
fn ptr(rom: &[u8], at: usize) -> Option<usize> {
    let v = get32(rom, at)?;
    let off = v.checked_sub(ROM)? as usize;
    (v < ROM + ROM_MAX as u32 && off < rom.len()).then_some(off)
}

fn find_all(hay: &[u8], needle: &[u8]) -> Vec<usize> {
    let mut out = Vec::new();
    if needle.is_empty() || hay.len() < needle.len() {
        return out;
    }
    let mut i = 0;
    while i + needle.len() <= hay.len() {
        match hay[i..hay.len() - needle.len() + 1].iter().position(|&b| b == needle[0]) {
            Some(p) => {
                i += p;
                if &hay[i..i + needle.len()] == needle {
                    out.push(i);
                }
                i += 1;
            }
            None => break,
        }
    }
    out
}

/// Where the species tables are in one game.
#[derive(Debug, PartialEq)]
struct Tables {
    names: usize,
    stats: usize,
    stats_size: usize,
    learnsets: usize,
    /// Tables with the front picture; true = two frames (Emerald's animated one).
    fronts: Vec<(usize, bool)>,
    back: usize,
    /// Start and row size.
    front_coords: (usize, usize),
    back_coords: (usize, usize),
    palettes: usize,
    shiny: usize,
    icons: usize,
    icon_palettes: usize,
    icon_colors: [[u16; 16]; 3],
}

/// Bulbasaur, Ivysaur and Venusaur: base stats, types, catch rate and
/// experience (gSpeciesInfo in pokeemerald and pokefirered).
const STATS: [[u8; 10]; 3] = [[45, 49, 49, 45, 65, 65, 12, 3, 45, 64], [60, 62, 63, 60, 80, 80, 12, 3, 45, 141], [80, 82, 83, 80, 100, 100, 12, 3, 45, 208]];
/// Bulbasaur's level-up moves (sBulbasaurLevelUpLearnset), both games.
const BULBASAUR_MOVES: [(u16, u16); 11] = [(1, 33), (4, 45), (7, 73), (10, 22), (15, 77), (15, 79), (20, 75), (25, 230), (32, 74), (39, 235), (46, 76)];
/// The first 64 of gMonIconPaletteIndices (the same in both games).
const ICON_PALETTE_INDEXES: [u8; 64] = [
    0, 1, 1, 1, 0, 0, 0, 0, 2, 2, 1, 1, 0, 1, 2, 2, 0, 0, 0, 2, 1, 0, 0, 2, 2, 2, 0, 2, 2, 2, 2, 2, 2, 2, 2, 0, 0, 2, 1, 0, 0, 2, 2, 1, 0, 0, 0, 0, 0, 2, 2, 2,
    1, 1, 1, 2, 1, 2, 0, 0, 0, 0, 0, 2,
];
/// The icon palettes' sprite tags (POKE_ICON_BASE_PAL_TAG).
const ICON_PAL_TAG: u16 = 56000;
/// Shiny palettes' tags are the species' plus this (SPECIES_SHINY_TAG).
const SHINY_TAG: u16 = 500;
/// Bulbasaur and Ivysaur's names in each language's species list.
const NAMES: [[&str; 2]; 3] = [["BULBASAUR", "IVYSAUR"], ["BULBIZARRE", "HERBIZARRE"], ["BISASAM", "BISAKNOSP"]];

const NOT_FOUND: &str = "Kakusei couldn't find where this game keeps its Pokémon";

fn learnset_bytes(moves: &[(u16, u16)]) -> Vec<u8> {
    moves.iter().flat_map(|&(l, m)| (l << 9 | m).to_le_bytes()).chain([0xFF, 0xFF]).collect()
}

/// A table of `ROWS` 8-byte rows: a pointer to packed data, then two
/// numbers `row(i)` says. True if every row matches.
fn table_at(rom: &[u8], t: usize, row: &dyn Fn(usize) -> (u16, u16)) -> bool {
    (0..ROWS).all(|i| {
        let (a, b) = row(i);
        let at = t + i * 8;
        get16(rom, at + 4) == Some(a) && get16(rom, at + 6) == Some(b) && ptr(rom, at).is_some_and(|p| rom.get(p) == Some(&0x10))
    })
}

/// Every table that matches `row`, found quickly by its first two rows.
fn tables(rom: &[u8], row: &dyn Fn(usize) -> (u16, u16)) -> Vec<usize> {
    let (a0, b0) = row(0);
    let (a1, b1) = row(1);
    (0..rom.len().saturating_sub(ROWS * 8))
        .step_by(4)
        .filter(|&t| get16(rom, t + 4) == Some(a0) && get16(rom, t + 6) == Some(b0) && get16(rom, t + 12) == Some(a1) && get16(rom, t + 14) == Some(b1))
        .filter(|&t| table_at(rom, t, row))
        .collect()
}

/// The picture positions table just before a picture table: rows of
/// {size, empty rows under it}, 4 bytes each (or 2).
fn coords_before(rom: &[u8], table: usize) -> Option<(usize, usize)> {
    [4usize, 2].into_iter().find_map(|stride| {
        let start = table.checked_sub(ROWS * stride)?;
        let ok = rom.get(start..start + 2) == Some(&[0x88, 0][..])
            && (0..ROWS).all(|i| {
                let at = start + i * stride;
                let (s, y) = (rom[at], rom[at + 1]);
                (1..=8).contains(&(s >> 4)) && (1..=8).contains(&(s & 15)) && y < 64 && (stride == 2 || rom[at + 2..at + 4] == [0, 0])
            });
        ok.then_some((start, stride))
    })
}

fn find(rom: &[u8]) -> Result<Tables, String> {
    let miss = |what: &str| format!("{NOT_FOUND} ({what}). The creature maker works with the English and European releases of Emerald, FireRed and LeafGreen, without patches that move things around.");

    // Names: 11 bytes each, species 0 is "??????????".
    let names = NAMES
        .iter()
        .find_map(|[a, b]| {
            let a = [gen3::encode(a, a.len()).ok()?, vec![0xFF]].concat();
            let b = [gen3::encode(b, b.len()).ok()?, vec![0xFF]].concat();
            find_all(rom, &a).into_iter().find(|&p| p >= 11 && rom[p + 11..].starts_with(&b) && rom[p - 11] == QUESTION_MARKS).map(|p| p - 11)
        })
        .ok_or_else(|| miss("their names"))?;

    // Base stats: species 0 is all zeros.
    let (stats, stats_size) = find_all(rom, &STATS[0])
        .into_iter()
        .find_map(|p| {
            [28usize, 26].into_iter().find_map(|s| {
                let ok = p >= s && rom[p + s..].starts_with(&STATS[1]) && rom[p + 2 * s..].starts_with(&STATS[2]) && rom[p - s..p].iter().all(|&b| b == 0);
                ok.then(|| (p - s, s))
            })
        })
        .ok_or_else(|| miss("their base stats"))?;

    // Level-up moves: a list of pointers; species 0 and 1 both point to Bulbasaur's.
    let learnsets = find_all(rom, &learnset_bytes(&BULBASAUR_MOVES))
        .into_iter()
        .find_map(|q| {
            let at = (ROM + q as u32).to_le_bytes();
            find_all(rom, &at).into_iter().find(|&t| t % 4 == 0 && get32(rom, t + 4) == get32(rom, t) && ptr(rom, t + 8).is_some())
        })
        .ok_or_else(|| miss("the moves they learn"))?;

    // Pictures: rows of {data, 0x800, species}. FireRed and LeafGreen have a
    // front and a back table; Emerald a still front, a back and an animated
    // front (two frames) table.
    let sheets = tables(rom, &|i| (0x800, i as u16));
    let frames = |t: usize| ptr(rom, t + 8).and_then(|p| rom.get(p + 1..p + 4)).map(|h| h[0] as usize | (h[1] as usize) << 8 | (h[2] as usize) << 16);
    let single: Vec<usize> = sheets.iter().copied().filter(|&t| frames(t) == Some(0x800)).collect();
    let double: Vec<usize> = sheets.iter().copied().filter(|&t| frames(t) == Some(0x1000)).collect();
    if single.len() != 2 || double.len() > 1 {
        return Err(miss("their pictures"));
    }
    let fronts: Vec<(usize, bool)> = std::iter::once((single[0], false)).chain(double.iter().map(|&t| (t, true))).collect();
    let back = single[1];
    let front_coords = coords_before(rom, single[0]).ok_or_else(|| miss("where their pictures sit"))?;
    let back_coords = coords_before(rom, back).ok_or_else(|| miss("where their pictures sit"))?;

    // Colors: rows of {data, species, 0}, and the shiny ones' {data, species + 500, 0}.
    let one = |v: Vec<usize>, what| if v.len() == 1 { Ok(v[0]) } else { Err(miss(what)) };
    let palettes = one(tables(rom, &|i| (i as u16, 0)), "their colors")?;
    let shiny = one(tables(rom, &|i| (i as u16 + SHINY_TAG, 0)), "their shiny colors")?;

    // Party icons: pointers, then each one's palette number, then the palettes.
    let icon_palettes = find_all(rom, &ICON_PALETTE_INDEXES)
        .into_iter()
        .find(|&k| k % 4 == 0 && k >= ROWS * 4 && (0..ROWS).all(|i| ptr(rom, k - ROWS * 4 + i * 4).is_some()))
        .ok_or_else(|| miss("their party icons"))?;
    let icons = icon_palettes - ROWS * 4;
    let pal_table = (icon_palettes + ROWS).next_multiple_of(4);
    let mut icon_colors = [[0u16; 16]; 3];
    for (i, colors) in icon_colors.iter_mut().enumerate() {
        let at = pal_table + i * 8;
        let p = ptr(rom, at).filter(|_| get16(rom, at + 4) == Some(ICON_PAL_TAG + i as u16)).ok_or_else(|| miss("their party icons' colors"))?;
        for (j, c) in colors.iter_mut().enumerate() {
            *c = get16(rom, p + j * 2).ok_or_else(|| miss("their party icons' colors"))?;
        }
    }

    Ok(Tables { names, stats, stats_size, learnsets, fronts, back, front_coords, back_coords, palettes, shiny, icons, icon_palettes, icon_colors })
}

/// Puts `data` after the end of the game; returns its address.
fn append(rom: &mut Vec<u8>, data: &[u8]) -> Result<u32, String> {
    let at = rom.len().next_multiple_of(4);
    if at + data.len() > ROM_MAX {
        return Err("With these creatures the game would be bigger than 32 MB, the most a Game Boy Advance game can be. Turn some off.".into());
    }
    rom.resize(at, 0xFF);
    rom.extend_from_slice(data);
    Ok(ROM + at as u32)
}

/// Checks a creature before it's kept.
pub fn check(c: &Creature) -> Result<(), String> {
    let n = c.name.trim().chars().count();
    if n == 0 || n > 10 {
        return Err("Give it a name of 10 letters at most.".into());
    }
    gen3::encode(c.name.trim(), 10)?;
    if species_name(c.replaces).is_none() || c.replaces > LAST_SPECIES {
        return Err("Pick the Pokémon it takes the place of.".into());
    }
    if c.types.iter().any(|&t| t as usize >= TYPES.len() || t == MYSTERY) {
        return Err("Pick its types from the list.".into());
    }
    if c.stats.contains(&0) {
        return Err("Base stats go from 1 to 255.".into());
    }
    if c.abilities[0] == 0 || c.abilities.iter().any(|&a| a as usize >= ABILITIES.len()) {
        return Err("Pick its ability from the list.".into());
    }
    if c.moves.is_empty() || c.moves.len() > MAX_MOVES {
        return Err(format!("Give it between 1 and {MAX_MOVES} moves to learn."));
    }
    if c.moves.iter().any(|m| m.id == 0 || m.id == 165 || m.id as usize >= MOVE_NAMES.len()) {
        return Err("Pick each move from the list.".into());
    }
    if c.moves.iter().any(|m| m.level == 0 || m.level > 100) {
        return Err("Moves are learned at levels 1 to 100.".into());
    }
    if !c.moves.iter().any(|m| m.level == 1) {
        return Err("Give it at least one move it knows from level 1, or a newly caught one could have none.".into());
    }
    sprite(c).map(|_| ())
}

/// Writes one creature into the game.
fn write(rom: &mut Vec<u8>, t: &Tables, c: &Creature) -> Result<(), String> {
    check(c)?;
    let sp = c.replaces as usize;
    let s = sprite(c)?;

    let name = gen3::encode(c.name.trim(), 10)?;
    let at = t.names + sp * 11;
    rom[at..at + 10].copy_from_slice(&name);
    rom[at + 10] = 0xFF;

    let at = t.stats + sp * t.stats_size;
    rom[at..at + 6].copy_from_slice(&c.stats);
    rom[at + 6..at + 8].copy_from_slice(&c.types);
    rom[at + 0x16..at + 0x18].copy_from_slice(&c.abilities);

    let mut moves: Vec<(u16, u16)> = c.moves.iter().map(|m| (m.level as u16, m.id)).collect();
    moves.sort_by_key(|m| m.0);
    let p = append(rom, &learnset_bytes(&moves))?;
    put32(rom, t.learnsets + sp * 4, p);

    let front = tiles(&s.front, PIC, PIC);
    for &(table, two) in &t.fronts {
        let data = if two { front.repeat(2) } else { front.clone() };
        let p = append(rom, &lz77(&data))?;
        put32(rom, table + sp * 8, p);
    }
    let p = append(rom, &lz77(&tiles(&s.back, PIC, PIC)))?;
    put32(rom, t.back + sp * 8, p);
    let p = append(rom, &lz77(&palette(&s.colors)))?;
    put32(rom, t.palettes + sp * 8, p);
    let p = append(rom, &lz77(&palette(&shiny(&s.colors))))?;
    put32(rom, t.shiny + sp * 8, p);

    for (table, ix) in [(t.front_coords, &s.front), (t.back_coords, &s.back)] {
        let at = table.0 + sp * table.1;
        rom[at..at + 2].copy_from_slice(&coords(ix));
    }

    let (icon, pal) = icon(&s, &t.icon_colors);
    let p = append(rom, &icon)?;
    put32(rom, t.icons + sp * 4, p);
    rom[t.icon_palettes + sp] = pal;
    Ok(())
}

/// Puts creatures into a game (in memory). Nothing changes if there are none.
pub fn apply(mut rom: Vec<u8>, creatures: &[Creature]) -> Result<Vec<u8>, String> {
    if creatures.is_empty() {
        return Ok(rom);
    }
    let t = find(&rom)?;
    for c in creatures {
        write(&mut rom, &t, c).map_err(|e| format!("{}: {e}", c.name.trim()))?;
    }
    Ok(rom)
}

// ---------------------------------------------------------------- store

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Store {
    /// Game id (its path inside the games folder) → its creatures.
    games: BTreeMap<String, Vec<Creature>>,
}

fn store_path() -> PathBuf {
    data_dir().join("retro-creatures.json")
}

fn load() -> Store {
    fs::read_to_string(store_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_store(s: &Store) -> Result<(), String> {
    let p = store_path();
    let fail = |e: std::io::Error| format!("Couldn't save the creatures: {e}");
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(fail)?;
    }
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(s).unwrap_or_default()).map_err(fail)?;
    fs::rename(&tmp, &p).map_err(fail)
}

/// Every game's count of creatures that are on (shown without the password).
pub fn on_counts() -> BTreeMap<String, usize> {
    load()
        .games
        .into_iter()
        .map(|(id, l)| (id, l.iter().filter(|c| c.on).count()))
        .filter(|(_, n)| *n > 0)
        .collect()
}

/// The creatures that are on for a game.
pub fn on_for(id: &str) -> Vec<Creature> {
    load().games.get(id).map(|l| l.iter().filter(|c| c.on).cloned().collect()).unwrap_or_default()
}

/// Whether the creature maker works with this game.
pub fn supports(game: Game) -> bool {
    matches!(game, Game::Emerald | Game::FireRed | Game::LeafGreen)
}

/// The game a game id is, if the maker works with it.
fn game_of(id: &str) -> Result<PathBuf, String> {
    let path = crate::retro::game_path(id)?;
    match Game::of_file(&path) {
        Some(g) if supports(g) => Ok(path),
        _ => Err("The creature maker works with Pokémon Emerald, FireRed and LeafGreen (English and European releases).".into()),
    }
}

/// A game's creatures. Needs the admin password.
pub fn list(password: &str, id: &str) -> Result<Vec<Creature>, String> {
    crate::family::check_admin(password)?;
    Ok(load().games.get(id).cloned().unwrap_or_default())
}

/// The game with its patches and these creatures on: refused if they don't fit.
fn try_on(game: &std::path::Path, id: &str, creatures: &[Creature]) -> Result<(), String> {
    let on: Vec<Creature> = creatures.iter().filter(|c| c.on).cloned().collect();
    if on.is_empty() {
        return Ok(());
    }
    let rom = fs::read(game).map_err(|e| format!("Couldn't read the game: {e}"))?;
    let patches: Vec<PathBuf> = crate::retro::patches::on_for(id).into_iter().map(|(_, f)| f).collect();
    let rom = crate::retro::patches::apply_all(rom, &patches)?;
    apply(rom, &on).map(|_| ())
}

/// Adds a creature, or changes one (same id). Needs the admin password.
pub fn save(password: &str, id: &str, c: &Creature) -> Result<Vec<Creature>, String> {
    crate::family::check_admin(password)?;
    let game = game_of(id)?;
    save_for(id, &game, c)
}

fn save_for(id: &str, game: &std::path::Path, c: &Creature) -> Result<Vec<Creature>, String> {
    check(c)?;
    let mut s = load();
    let mut list = s.games.get(id).cloned().unwrap_or_default();
    let mut c = c.clone();
    c.name = c.name.trim().to_string();
    c.moves.sort_by_key(|m| m.level);
    if let Some(other) = list.iter().find(|o| o.replaces == c.replaces && o.id != c.id) {
        return Err(format!("{} already takes the place of {}. Pick another Pokémon.", other.name, species_name(c.replaces).unwrap_or("it")));
    }
    match list.iter().position(|o| !c.id.is_empty() && o.id == c.id) {
        Some(i) => list[i] = c,
        None if list.len() >= MAX_CREATURES => return Err(format!("A game can have up to {MAX_CREATURES} creatures. Remove one first.")),
        None => {
            c.id = uuid::Uuid::new_v4().simple().to_string();
            list.push(c);
        }
    }
    try_on(game, id, &list)?;
    s.games.insert(id.to_string(), list.clone());
    save_store(&s)?;
    Ok(list)
}

/// Turns a game's creatures on or off, and removes the ones left out.
/// Needs the admin password.
pub fn set(password: &str, id: &str, states: &[CreatureState]) -> Result<Vec<Creature>, String> {
    crate::family::check_admin(password)?;
    let game = game_of(id)?;
    set_for(id, &game, states)
}

fn set_for(id: &str, game: &std::path::Path, states: &[CreatureState]) -> Result<Vec<Creature>, String> {
    let mut s = load();
    let old = s.games.get(id).cloned().unwrap_or_default();
    let mut next: Vec<Creature> = Vec::new();
    for st in states {
        let mut c = old.iter().find(|c| c.id == st.id).cloned().ok_or("That creature isn't on the list any more. Open Creatures again.")?;
        if next.iter().any(|o| o.id == c.id) {
            return Err("A creature is on the list twice.".into());
        }
        c.on = st.on;
        next.push(c);
    }
    try_on(game, id, &next)?;
    if next.is_empty() {
        s.games.remove(id);
    } else {
        s.games.insert(id.to_string(), next.clone());
    }
    save_store(&s)?;
    Ok(next)
}

// ---------------------------------------------------------------- sample

/// An original sample creature (a little fire fox Kakusei draws itself) for
/// the browser preview and the screenshots.
pub fn sample_png() -> Vec<u8> {
    const OUTLINE: [u8; 4] = [72, 32, 24, 255];
    const ORANGE: [u8; 4] = [240, 128, 48, 255];
    const LIGHT: [u8; 4] = [248, 176, 96, 255];
    const CREAM: [u8; 4] = [248, 232, 184, 255];
    const RED: [u8; 4] = [216, 56, 40, 255];
    const YELLOW: [u8; 4] = [248, 216, 72, 255];
    const EYE: [u8; 4] = [32, 32, 48, 255];
    const WHITE: [u8; 4] = [248, 248, 248, 255];
    let mut px = vec![[0u8; 4]; PIC * PIC];
    let inside = |x: f32, y: f32, cx: f32, cy: f32, rx: f32, ry: f32| ((x - cx) / rx).powi(2) + ((y - cy) / ry).powi(2) <= 1.0;
    for y in 0..PIC {
        for x in 0..PIC {
            let (fx, fy) = (x as f32 + 0.5, y as f32 + 0.5);
            let mut c = None;
            // Tail: a flame to the right.
            if inside(fx, fy, 47.0, 36.0, 8.0, 11.0) {
                c = Some(if inside(fx, fy, 47.0, 38.0, 4.0, 6.0) { YELLOW } else { RED });
            }
            // Body, feet, head and ears.
            if inside(fx, fy, 30.0, 44.0, 14.0, 11.0) || inside(fx, fy, 23.0, 55.0, 4.0, 3.0) || inside(fx, fy, 37.0, 55.0, 4.0, 3.0) {
                c = Some(ORANGE);
            }
            if inside(fx, fy, 30.0, 46.0, 8.0, 7.0) {
                c = Some(CREAM);
            }
            let ear = |ex: f32| fy > 12.0 && fy < 24.0 && (fx - ex).abs() < (fy - 12.0) * 0.45;
            if ear(21.0) || ear(39.0) {
                c = Some(if ear(21.0) && (fx - 21.0).abs() < (fy - 14.0) * 0.25 || ear(39.0) && (fx - 39.0).abs() < (fy - 14.0) * 0.25 { RED } else { ORANGE });
            }
            if inside(fx, fy, 30.0, 27.0, 12.0, 10.0) {
                c = Some(if fy < 22.0 { LIGHT } else { ORANGE });
            }
            if inside(fx, fy, 30.0, 32.0, 5.0, 3.0) {
                c = Some(CREAM);
            }
            for ex in [25.0, 35.0] {
                if inside(fx, fy, ex, 26.0, 2.0, 3.0) {
                    c = Some(if inside(fx, fy, ex - 0.5, 25.0, 0.8, 1.0) { WHITE } else { EYE });
                }
            }
            if let Some(c) = c {
                px[y * PIC + x] = c;
            }
        }
    }
    // A dark outline around everything.
    let filled: Vec<bool> = px.iter().map(|p| p[3] > 0).collect();
    for y in 0..PIC {
        for x in 0..PIC {
            let edge = [(0i32, 1i32), (0, -1), (1, 0), (-1, 0)].iter().any(|&(dx, dy)| {
                let (nx, ny) = (x as i32 + dx, y as i32 + dy);
                !(0..PIC as i32).contains(&nx) || !(0..PIC as i32).contains(&ny) || !filled[ny as usize * PIC + nx as usize]
            });
            if filled[y * PIC + x] && edge {
                px[y * PIC + x] = OUTLINE;
            }
        }
    }
    let mut out = Vec::new();
    let mut e = png::Encoder::new(&mut out, PIC as u32, PIC as u32);
    e.set_color(png::ColorType::Rgba);
    e.set_depth(png::BitDepth::Eight);
    let mut w = e.write_header().expect("png header");
    w.write_image_data(&px.concat()).expect("png data");
    w.finish().expect("png end");
    out
}

/// The sample creature: it takes Zigzagoon's place.
pub fn sample() -> Creature {
    let m = |level: u8, name: &str| LevelMove { level, id: MOVE_NAMES.iter().position(|&n| n == name).expect("move") as u16 };
    Creature {
        id: "sample".into(),
        name: "Pyrokit".into(),
        replaces: GEN3[262].index,
        types: [10, 0],
        stats: [55, 70, 50, 85, 60, 50],
        abilities: [66, 50],
        moves: vec![
            m(1, "Tackle"),
            m(1, "Growl"),
            m(5, "Ember"),
            m(9, "Quick Attack"),
            m(13, "Bite"),
            m(17, "Flame Wheel"),
            m(21, "Headbutt"),
            m(25, "Agility"),
            m(29, "Crunch"),
            m(33, "Flamethrower"),
        ],
        front: b64().encode(sample_png()),
        back: None,
        on: true,
    }
}

// ---------------------------------------------------------------- tests

#[cfg(test)]
mod tests {
    use super::*;

    /// A made-up game laid out the way Emerald (or FireRed, `emerald` false)
    /// is: the same tables, in the same order, with the same rows the finder
    /// looks for. It's 2 MB of filler, not a real game.
    pub(crate) fn fake_game(emerald: bool) -> Vec<u8> {
        let mut rom = vec![0u8; 2 * 1024 * 1024];
        for (i, b) in rom.iter_mut().enumerate() {
            *b = (i * 31 % 251) as u8 | 1;
        }
        let mut at = 0x1000usize;
        let mut place = |rom: &mut Vec<u8>, data: &[u8]| -> usize {
            at = at.next_multiple_of(4);
            rom[at..at + data.len()].copy_from_slice(data);
            let p = at;
            at += data.len();
            p
        };
        // Pictures and palettes the tables point to.
        let pic1 = place(&mut rom, &lz77(&vec![0x11; 0x800]));
        let pic2 = place(&mut rom, &lz77(&vec![0x22; 0x1000]));
        let pal = place(&mut rom, &lz77(&[0x33; 32]));
        let icon = place(&mut rom, &[0x44; 0x400]);
        let ptr_to = |p: usize| (ROM + p as u32).to_le_bytes();
        let sheet = |p: usize, tag: &dyn Fn(usize) -> (u16, u16)| -> Vec<u8> {
            (0..ROWS).flat_map(|i| [ptr_to(p).to_vec(), tag(i).0.to_le_bytes().to_vec(), tag(i).1.to_le_bytes().to_vec()].concat()).collect()
        };
        let coords: Vec<u8> = (0..ROWS).flat_map(|i| if i == 0 { [0x88, 0, 0, 0] } else { [0x45, 14, 0, 0] }).collect();
        // Front (still) and back, with their positions just before them.
        place(&mut rom, &coords);
        place(&mut rom, &sheet(pic1, &|i| (0x800, i as u16)));
        place(&mut rom, &coords);
        place(&mut rom, &sheet(pic1, &|i| (0x800, i as u16)));
        place(&mut rom, &sheet(pal, &|i| (i as u16, 0)));
        place(&mut rom, &sheet(pal, &|i| (i as u16 + SHINY_TAG, 0)));
        if emerald {
            place(&mut rom, &[7; 40]);
            place(&mut rom, &sheet(pic2, &|i| (0x800, i as u16)));
        }
        // Names.
        let mut names = vec![0u8; ROWS * 11];
        let mut name = |i: usize, n: &str| {
            let e = gen3::encode(n, 10).unwrap();
            names[i * 11..i * 11 + 10].copy_from_slice(&e);
            names[i * 11 + 10] = 0xFF;
        };
        name(0, "??????????");
        name(1, "BULBASAUR");
        name(2, "IVYSAUR");
        for i in 3..ROWS {
            name(i, "MON");
        }
        place(&mut rom, &names);
        // Base stats.
        let mut stats = vec![0u8; ROWS * 28];
        for (i, s) in STATS.iter().enumerate() {
            stats[(i + 1) * 28..(i + 1) * 28 + 10].copy_from_slice(s);
        }
        for i in 4..ROWS {
            stats[i * 28] = 50;
        }
        place(&mut rom, &stats);
        // Level-up moves.
        let bulba = place(&mut rom, &learnset_bytes(&BULBASAUR_MOVES));
        let other = place(&mut rom, &learnset_bytes(&[(1, 33)]));
        let lists: Vec<u8> = (0..ROWS).flat_map(|i| ptr_to(if i < 2 { bulba } else { other })).collect();
        place(&mut rom, &lists);
        // The icon palettes' colors, the icons, each one's palette number, then the palettes.
        let colors: Vec<u8> = (0..48u16).flat_map(|i| bgr555([(i % 16 * 2) as u8, (i / 16 * 10) as u8, 31 - (i % 16 * 2) as u8]).to_le_bytes()).collect();
        let cp = place(&mut rom, &colors);
        let icons: Vec<u8> = (0..ROWS).flat_map(|_| ptr_to(icon)).collect();
        place(&mut rom, &icons);
        let idx: Vec<u8> = (0..ROWS).map(|i| ICON_PALETTE_INDEXES.get(i).copied().unwrap_or(0)).collect();
        place(&mut rom, &idx);
        let pal_table: Vec<u8> =
            (0..6).flat_map(|i: usize| [ptr_to(cp + (i % 3) * 32).to_vec(), (ICON_PAL_TAG + i as u16).to_le_bytes().to_vec(), vec![0, 0]].concat()).collect();
        place(&mut rom, &pal_table);
        rom
    }

    #[test]
    fn pictures_are_read_checked_and_turned_into_tiles() {
        let p = picture(&sample_png()).unwrap();
        assert_eq!(p.colors, 8);
        let s = sprite(&sample()).unwrap();
        assert_eq!(s.colors.len(), 8);
        assert_eq!(s.front.len(), 64 * 64);
        // The back is the front, flipped.
        assert_eq!(s.back[10 * 64 + 63 - 20], s.front[10 * 64 + 20]);
        // Tiles: 64 of 32 bytes; the first pixel pair of the first row is the low then high nibble.
        let t = tiles(&s.front, 64, 64);
        assert_eq!(t.len(), 0x800);
        // Each row's pixels are its row number: a tile is 8 rows of 4 bytes,
        // tiles go left to right, then down.
        let ix: Vec<u8> = (0..64 * 64).map(|i| (i / 64 % 16) as u8).collect();
        let t = tiles(&ix, 64, 64);
        assert_eq!(&t[..8], &[0, 0, 0, 0, 0x11, 0x11, 0x11, 0x11]);
        assert_eq!(&t[32..36], &[0, 0, 0, 0], "the second tile starts at row 0 again");
        assert_eq!(t[8 * 32], 0x88, "the ninth tile is the second row of tiles");
        let ix: Vec<u8> = (0..64 * 64).map(|i| (i % 2) as u8 * 5).collect();
        assert_eq!(tiles(&ix, 64, 64)[0], 0x50, "left pixel in the low half");
        // Where it sits: feet at row 57, so 6 empty rows under it.
        assert_eq!(coords(&s.front)[1], 6);

        // Too big, too many colors, not a PNG.
        let mut big = Vec::new();
        {
            let mut e = png::Encoder::new(&mut big, 96, 96);
            e.set_color(png::ColorType::Rgb);
            let mut w = e.write_header().unwrap();
            w.write_image_data(&vec![9; 96 * 96 * 3]).unwrap();
        }
        assert!(picture(&big).unwrap_err().contains("96×96"));
        let mut many = Vec::new();
        {
            let mut e = png::Encoder::new(&mut many, 64, 64);
            e.set_color(png::ColorType::Rgb);
            let mut w = e.write_header().unwrap();
            let data: Vec<u8> = (0..64 * 64).flat_map(|i| [(i % 20 * 12) as u8, 0, 0]).collect();
            w.write_image_data(&data).unwrap();
        }
        assert!(picture(&many).unwrap_err().contains("has 19 colors"), "the top-left color is the background");
        assert!(picture(b"not a png").unwrap_err().contains("isn't a PNG"));
    }

    #[test]
    fn lz77_unpacks_to_what_went_in() {
        let data: Vec<u8> = (0..0x803).map(|i| (i * 7) as u8).collect();
        let packed = lz77(&data);
        assert_eq!(&packed[..4], &[0x10, 0x03, 0x08, 0x00]);
        assert_eq!(unlz77(&packed).unwrap(), data);
        // A real back-reference (as the games' own data has): "abc" then copy 6 from 3 back.
        assert_eq!(unlz77(&[0x10, 9, 0, 0, 0b0001_0000, b'a', b'b', b'c', 0x30, 0x02]).unwrap(), b"abcabcabc");
    }

    #[test]
    fn creatures_are_checked() {
        let ok = sample();
        assert!(check(&ok).is_ok());
        let bad = |f: &dyn Fn(&mut Creature)| {
            let mut c = sample();
            f(&mut c);
            check(&c).unwrap_err()
        };
        assert!(bad(&|c| c.name = "Twelve chars".into()).contains("10 letters"));
        assert!(bad(&|c| c.replaces = 260).contains("takes the place of"), "252–276 are unused");
        assert!(bad(&|c| c.types = [9, 0]).contains("types"));
        assert!(bad(&|c| c.stats[2] = 0).contains("1 to 255"));
        assert!(bad(&|c| c.abilities = [0, 66]).contains("ability"));
        assert!(bad(&|c| c.moves.retain(|m| m.level > 1)).contains("level 1"));
        assert!(bad(&|c| c.moves[3].id = 400).contains("each move"));
        assert_eq!(species_name(ok.replaces), Some("Zigzagoon"));
    }

    #[test]
    fn finds_the_tables_in_emerald_and_firered() {
        for emerald in [true, false] {
            let rom = fake_game(emerald);
            let t = find(&rom).unwrap();
            assert_eq!(t.stats_size, 28);
            assert_eq!(t.fronts.len(), if emerald { 2 } else { 1 });
            assert_eq!(t.fronts.iter().filter(|f| f.1).count(), if emerald { 1 } else { 0 });
            assert!(t.back > t.fronts[0].0);
            assert_eq!(t.front_coords, (t.fronts[0].0 - ROWS * 4, 4));
            assert_eq!(t.back_coords, (t.back - ROWS * 4, 4));
            assert_eq!(rgb_of(t.icon_colors[1][3]), [6, 10, 25]);
            assert_eq!(gen3::decode(&rom[t.names + 11..t.names + 22]), "BULBASAUR");
        }
        // Something else entirely: nothing found, with what's missing.
        let e = find(&vec![0u8; 1 << 20]).unwrap_err();
        assert!(e.contains("couldn't find") && e.contains("their names"), "{e}");
    }

    #[test]
    fn a_creature_takes_a_species_place() {
        for emerald in [true, false] {
            let before = fake_game(emerald);
            let c = sample();
            let rom = apply(before.clone(), std::slice::from_ref(&c)).unwrap();
            let t = find(&rom).expect("the tables are still found after");
            let sp = c.replaces as usize;
            assert!(rom.len() > before.len() && rom.len().is_multiple_of(4), "new data goes after the end");
            // Inside the game, only this species' rows change.
            let mine: Vec<std::ops::Range<usize>> = [
                (t.names + sp * 11, 11),
                (t.stats + sp * 28, 8),
                (t.stats + sp * 28 + 0x16, 2),
                (t.learnsets + sp * 4, 4),
                (t.back + sp * 8, 4),
                (t.palettes + sp * 8, 4),
                (t.shiny + sp * 8, 4),
                (t.front_coords.0 + sp * 4, 2),
                (t.back_coords.0 + sp * 4, 2),
                (t.icons + sp * 4, 4),
                (t.icon_palettes + sp, 1),
            ]
            .into_iter()
            .chain(t.fronts.iter().map(|f| (f.0 + sp * 8, 4)))
            .map(|(a, n)| a..a + n)
            .collect();
            let changed: Vec<usize> = (0..before.len()).filter(|&i| rom[i] != before[i]).collect();
            assert!(!changed.is_empty());
            assert!(changed.iter().all(|i| mine.iter().any(|r| r.contains(i))), "only the creature's rows change");

            assert_eq!(gen3::decode(&rom[t.names + sp * 11..t.names + sp * 11 + 11]), "Pyrokit");
            let st = t.stats + sp * 28;
            assert_eq!(&rom[st..st + 8], &[55, 70, 50, 85, 60, 50, 10, 0]);
            assert_eq!(&rom[st + 0x16..st + 0x18], &[66, 50]);
            assert_eq!(rom[st + 0x13], before[st + 0x13], "growth rate kept");

            let l = ptr(&rom, t.learnsets + sp * 4).unwrap();
            assert!(l >= before.len());
            assert_eq!(get16(&rom, l), Some(1 << 9 | 33));
            assert_eq!(get16(&rom, l + 20), Some(0xFFFF));

            let s = sprite(&c).unwrap();
            for &(table, two) in &t.fronts {
                let data = unlz77(&rom[ptr(&rom, table + sp * 8).unwrap()..]).unwrap();
                assert_eq!(data.len(), if two { 0x1000 } else { 0x800 });
                assert_eq!(&data[..0x800], &tiles(&s.front, 64, 64)[..]);
                assert_eq!(get16(&rom, table + sp * 8 + 6), Some(sp as u16), "the row keeps its tag");
            }
            let back = unlz77(&rom[ptr(&rom, t.back + sp * 8).unwrap()..]).unwrap();
            assert_eq!(back, tiles(&s.back, 64, 64));
            let pal = unlz77(&rom[ptr(&rom, t.palettes + sp * 8).unwrap()..]).unwrap();
            assert_eq!(pal.len(), 32);
            assert_eq!(get16(&pal, 2), Some(bgr555(s.colors[0])));
            let sh = unlz77(&rom[ptr(&rom, t.shiny + sp * 8).unwrap()..]).unwrap();
            assert_ne!(sh, pal);
            assert_eq!(&rom[t.front_coords.0 + sp * 4..][..2], &coords(&s.front));

            let icon = ptr(&rom, t.icons + sp * 4).unwrap();
            assert!(rom[icon..icon + 0x400].iter().any(|&b| b != 0));
            assert!(rom[t.icon_palettes + sp] < 3);
            // Other species are left alone.
            assert_eq!(ptr(&rom, t.icons + 4), ptr(&before, t.icons + 4));
            assert_eq!(&rom[t.stats + 28..t.stats + 56], &before[t.stats + 28..t.stats + 56]);
        }
        // Without creatures the game isn't touched; a bad one is refused with its name.
        let rom = fake_game(true);
        assert_eq!(apply(rom.clone(), &[]).unwrap(), rom);
        let mut bad = sample();
        bad.moves.clear();
        assert!(apply(rom, &[bad]).unwrap_err().starts_with("Pyrokit: "));
    }

    #[test]
    fn the_list_is_checked_and_kept() {
        crate::changes::tests::with_temp_data_dir(|| {
            let dir = data_dir();
            fs::create_dir_all(&dir).unwrap();
            let game = dir.join("Emerald.gba");
            fs::write(&game, fake_game(true)).unwrap();
            let id = "GBA/Pokemon Emerald.gba";
            let mut c = sample();
            c.id.clear();
            let list = save_for(id, &game, &c).unwrap();
            assert_eq!(list.len(), 1);
            assert_eq!(list[0].id.len(), 32);
            assert_eq!(on_counts().get(id), Some(&1));

            // Same species twice: refused.
            let e = save_for(id, &game, &c).unwrap_err();
            assert_eq!(e, "Pyrokit already takes the place of Zigzagoon. Pick another Pokémon.");
            // A change keeps its id; another species is a second creature.
            let mut changed = list[0].clone();
            changed.stats[0] = 99;
            let list = save_for(id, &game, &changed).unwrap();
            assert_eq!((list.len(), list[0].stats[0]), (1, 99));
            let mut second = sample();
            second.id.clear();
            second.name = "Tidepup".into();
            second.replaces = GEN3[263].index;
            let list = save_for(id, &game, &second).unwrap();
            assert_eq!(list.len(), 2);

            // Off, then removed.
            let states = vec![CreatureState { id: list[0].id.clone(), on: false }, CreatureState { id: list[1].id.clone(), on: true }];
            set_for(id, &game, &states).unwrap();
            assert_eq!(on_for(id).iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), ["Tidepup"]);
            set_for(id, &game, &states[1..]).unwrap();
            assert_eq!(load().games[id].len(), 1);
            set_for(id, &game, &[]).unwrap();
            assert!(!load().games.contains_key(id));

            // A game the finder can't read: refused before anything is kept.
            fs::write(&game, vec![0u8; 1 << 20]).unwrap();
            assert!(save_for(id, &game, &c).unwrap_err().contains("couldn't find"));
            assert!(on_counts().is_empty());
        });
    }

    #[test]
    fn the_catalog_lists_real_species_only() {
        let cat = catalog();
        assert_eq!(cat.species.len(), 386);
        assert!(cat.species.iter().all(|s| s.id <= LAST_SPECIES && !(252..=276).contains(&s.id)));
        assert_eq!(cat.types.len(), 17);
        assert_eq!(cat.abilities.len(), 77);
        assert!(!cat.moves.iter().any(|m| m.name == "Struggle"));
        // A creature can start from any species it takes the place of, and
        // what it starts with passes the checks.
        assert_eq!(cat.starts.len(), 386);
        let bulbasaur = cat.starts.iter().find(|s| s.id == 1).unwrap();
        assert_eq!(bulbasaur.stats, [45, 49, 49, 45, 65, 65]);
        assert_eq!(bulbasaur.moves.iter().map(|m| (m.level as u16, m.id)).collect::<Vec<_>>(), BULBASAUR_MOVES);
        let mut c = sample();
        for st in &cat.starts {
            c.replaces = st.id;
            c.stats = st.stats;
            c.moves = st.moves.clone();
            assert!(check(&c).is_ok(), "{}: {:?}", species_name(st.id).unwrap(), check(&c));
        }
    }
}
