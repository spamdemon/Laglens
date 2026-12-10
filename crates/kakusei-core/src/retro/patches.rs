//! Patches for games played in Kakusei's window: IPS, UPS and BPS files the
//! user already has (fan translations, hacks with new Pokémon, Poké Balls or
//! sprites).
//!
//! - Kakusei never downloads or links patches: the user adds a file.
//! - Seeing, adding, removing, ordering and turning patches on or off need
//!   the admin password, like cheats: a patch can change a game as much as a
//!   cheat can.
//! - Kakusei keeps its own copy of the file, so moving the original doesn't
//!   matter, and checks it when it's added: UPS and BPS files say which game
//!   they're for (a checksum of it), IPS files can't, so Kakusei only checks
//!   that they fit.
//! - Patches are applied in memory when the game starts, in the list's order.
//!   The game file never changes.
//! - A patched game keeps its own save next to the game,
//!   `<game> [<patch>].sav`, so the unpatched game's save is never touched
//!   (a hack's save rarely fits the original game anyway).

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::changes::data_dir;

/// Patches a game can have.
pub const MAX_PATCHES: usize = 10;
/// The largest patch file Kakusei takes.
const MAX_FILE: u64 = 64 * 1024 * 1024;
/// The largest game a patch can make (the window's own limit).
const MAX_OUT: u64 = 128 * 1024 * 1024;

const DAMAGED: &str = "The patch file is damaged or isn't finished.";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Format {
    #[serde(rename = "IPS")]
    Ips,
    #[serde(rename = "UPS")]
    Ups,
    #[serde(rename = "BPS")]
    Bps,
}

impl Format {
    pub fn detect(b: &[u8]) -> Option<Format> {
        if b.starts_with(b"PATCH") {
            Some(Format::Ips)
        } else if b.starts_with(b"UPS1") {
            Some(Format::Ups)
        } else if b.starts_with(b"BPS1") {
            Some(Format::Bps)
        } else {
            None
        }
    }

    fn ext(self) -> &'static str {
        match self {
            Format::Ips => "ips",
            Format::Ups => "ups",
            Format::Bps => "bps",
        }
    }
}

/// One patch on a game's list.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Patch {
    pub id: String,
    /// From the file's name, without its extension.
    pub name: String,
    pub format: Format,
    pub size_bytes: u64,
    pub on: bool,
    /// The file says which game it's for, and it's this one (UPS and BPS).
    pub checked: bool,
}

/// What the page sends back: the list in its new order, each on or off.
/// Patches left out are removed.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PatchState {
    pub id: String,
    pub on: bool,
}

// ---------------------------------------------------------------- formats

/// Applies one patch to `game`. Returns the patched game and whether the
/// patch checked that it's for this game.
pub fn apply(game: &[u8], patch: &[u8]) -> Result<(Vec<u8>, bool), String> {
    match Format::detect(patch) {
        Some(Format::Ips) => ips(game, patch).map(|g| (g, false)),
        Some(Format::Ups) => ups(game, patch).map(|g| (g, true)),
        Some(Format::Bps) => bps(game, patch).map(|g| (g, true)),
        None => Err("That isn't an IPS, UPS or BPS patch file.".into()),
    }
}

fn byte(p: &[u8], pos: &mut usize) -> Result<u8, String> {
    let b = *p.get(*pos).ok_or(DAMAGED)?;
    *pos += 1;
    Ok(b)
}

fn take<'a>(p: &'a [u8], pos: &mut usize, n: usize) -> Result<&'a [u8], String> {
    let end = pos.checked_add(n).filter(|&e| e <= p.len()).ok_or(DAMAGED)?;
    let s = &p[*pos..end];
    *pos = end;
    Ok(s)
}

/// The number encoding UPS and BPS share.
fn varint(p: &[u8], pos: &mut usize) -> Result<u64, String> {
    let mut data: u64 = 0;
    let mut shift: u64 = 1;
    loop {
        let x = byte(p, pos)? as u64;
        data = data.checked_add((x & 0x7F).checked_mul(shift).ok_or(DAMAGED)?).ok_or(DAMAGED)?;
        if x & 0x80 != 0 {
            return Ok(data);
        }
        shift = shift.checked_shl(7).filter(|&s| s <= 1 << 56).ok_or(DAMAGED)?;
        data = data.checked_add(shift).ok_or(DAMAGED)?;
    }
}

fn size(n: u64) -> Result<usize, String> {
    if n > MAX_OUT {
        return Err("The patch would make a game bigger than Kakusei's window can open.".into());
    }
    Ok(n as usize)
}

fn crc_at(p: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([p[at], p[at + 1], p[at + 2], p[at + 3]])
}

fn wrong_game() -> String {
    "This patch is for a different version of the game (its checksum doesn't match). Check the patch's notes for which version it needs.".into()
}

/// IPS: records of (offset, bytes) or (offset, run of one byte), then "EOF"
/// and an optional size to cut the game to.
fn ips(game: &[u8], p: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = game.to_vec();
    let mut pos = 5;
    loop {
        let o = take(p, &mut pos, 3)?;
        let offset = (o[0] as usize) << 16 | (o[1] as usize) << 8 | o[2] as usize;
        if offset == 0x454F46 {
            // "EOF", maybe followed by the size to cut to.
            if let Ok(t) = take(p, &mut pos, 3) {
                out.truncate((t[0] as usize) << 16 | (t[1] as usize) << 8 | t[2] as usize);
            }
            return Ok(out);
        }
        let s = take(p, &mut pos, 2)?;
        let len = (s[0] as usize) << 8 | s[1] as usize;
        let (data, run): (&[u8], Option<(usize, u8)>) = if len == 0 {
            let r = take(p, &mut pos, 3)?;
            (&[], Some(((r[0] as usize) << 8 | r[1] as usize, r[2])))
        } else {
            (take(p, &mut pos, len)?, None)
        };
        let n = run.map(|(n, _)| n).unwrap_or(len);
        let end = size((offset + n) as u64)?;
        if out.len() < end {
            out.resize(end, 0);
        }
        match run {
            Some((_, v)) => out[offset..end].fill(v),
            None => out[offset..end].copy_from_slice(data),
        }
    }
}

/// UPS: the game's and the result's sizes, then runs to skip and bytes to
/// XOR, then checksums of the game, the result and the patch.
fn ups(game: &[u8], p: &[u8]) -> Result<Vec<u8>, String> {
    if p.len() < 16 {
        return Err(DAMAGED.into());
    }
    let end = p.len() - 12;
    if crc32fast::hash(&p[..p.len() - 4]) != crc_at(p, p.len() - 4) {
        return Err(DAMAGED.into());
    }
    let mut pos = 4;
    let from = size(varint(p, &mut pos)?)?;
    let to = size(varint(p, &mut pos)?)?;
    if from != game.len() || crc32fast::hash(game) != crc_at(p, end) {
        return Err(wrong_game());
    }
    let mut out = game.to_vec();
    out.resize(to, 0);
    let mut at: usize = 0;
    while pos < end {
        at = at.checked_add(size(varint(p, &mut pos)?)?).ok_or(DAMAGED)?;
        loop {
            let x = byte(p, &mut pos)?;
            if pos > end {
                return Err(DAMAGED.into());
            }
            if let Some(b) = out.get_mut(at) {
                *b ^= x;
            }
            at += 1;
            if x == 0 {
                break;
            }
        }
    }
    if crc32fast::hash(&out) != crc_at(p, end + 4) {
        return Err(DAMAGED.into());
    }
    Ok(out)
}

/// BPS: the game's and the result's sizes, notes, then copy actions, then
/// checksums of the game, the result and the patch.
fn bps(game: &[u8], p: &[u8]) -> Result<Vec<u8>, String> {
    if p.len() < 16 {
        return Err(DAMAGED.into());
    }
    let end = p.len() - 12;
    if crc32fast::hash(&p[..p.len() - 4]) != crc_at(p, p.len() - 4) {
        return Err(DAMAGED.into());
    }
    let mut pos = 4;
    let from = size(varint(p, &mut pos)?)?;
    let to = size(varint(p, &mut pos)?)?;
    let notes = size(varint(p, &mut pos)?)?;
    take(p, &mut pos, notes)?;
    if from != game.len() || crc32fast::hash(game) != crc_at(p, end) {
        return Err(wrong_game());
    }
    let mut out: Vec<u8> = Vec::with_capacity(to);
    let (mut src_rel, mut out_rel): (i64, i64) = (0, 0);
    let signed = |d: u64| if d & 1 == 1 { -((d >> 1) as i64) } else { (d >> 1) as i64 };
    while pos < end {
        let d = varint(p, &mut pos)?;
        let len = size((d >> 2) + 1)?;
        if out.len() + len > to {
            return Err(DAMAGED.into());
        }
        match d & 3 {
            0 => {
                // Source read: the game's bytes at the same place.
                let at = out.len();
                out.extend_from_slice(game.get(at..at + len).ok_or(DAMAGED)?);
            }
            1 => out.extend_from_slice(take(p, &mut pos, len)?),
            2 => {
                src_rel += signed(varint(p, &mut pos)?);
                let at = usize::try_from(src_rel).map_err(|_| DAMAGED)?;
                out.extend_from_slice(game.get(at..at + len).ok_or(DAMAGED)?);
                src_rel += len as i64;
            }
            _ => {
                // Target copy: bytes already written (may overlap, byte by byte).
                out_rel += signed(varint(p, &mut pos)?);
                let from = usize::try_from(out_rel).map_err(|_| DAMAGED)?;
                for at in from..from + len {
                    let b = *out.get(at).ok_or(DAMAGED)?;
                    out.push(b);
                }
                out_rel += len as i64;
            }
        }
    }
    if pos != end || out.len() != to || crc32fast::hash(&out) != crc_at(p, end + 4) {
        return Err(DAMAGED.into());
    }
    Ok(out)
}

/// Applies patch files in order.
pub fn apply_all(game: Vec<u8>, files: &[PathBuf]) -> Result<Vec<u8>, String> {
    files.iter().try_fold(game, |g, f| {
        let p = fs::read(f).map_err(|_| "A patch file Kakusei kept is missing. Open Mods and add it again.".to_string())?;
        apply(&g, &p).map(|(g, _)| g)
    })
}

// ---------------------------------------------------------------- store

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Store {
    /// Game id (its path inside the games folder) → its patches, in order.
    games: BTreeMap<String, Vec<Patch>>,
}

fn store_path() -> PathBuf {
    data_dir().join("retro-patches.json")
}

fn files_dir() -> PathBuf {
    data_dir().join("retro-patches")
}

fn file_of(p: &Patch) -> PathBuf {
    files_dir().join(format!("{}.{}", p.id, p.format.ext()))
}

fn load() -> Store {
    fs::read_to_string(store_path()).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn save_store(s: &Store) -> Result<(), String> {
    let p = store_path();
    let fail = |e: std::io::Error| format!("Couldn't save the patches: {e}");
    if let Some(d) = p.parent() {
        fs::create_dir_all(d).map_err(fail)?;
    }
    let tmp = p.with_extension("tmp");
    fs::write(&tmp, serde_json::to_vec_pretty(s).unwrap_or_default()).map_err(fail)?;
    fs::rename(&tmp, &p).map_err(fail)
}

/// Every game's count of patches that are on (shown without the password).
pub fn on_counts() -> BTreeMap<String, usize> {
    load()
        .games
        .into_iter()
        .map(|(id, l)| (id, l.iter().filter(|p| p.on).count()))
        .filter(|(_, n)| *n > 0)
        .collect()
}

/// The patches that are on, in order: their names and Kakusei's copies.
pub fn on_for(id: &str) -> Vec<(String, PathBuf)> {
    load().games.get(id).map(|l| l.iter().filter(|p| p.on).map(|p| (p.name.clone(), file_of(p))).collect()).unwrap_or_default()
}

/// A game's patches. Needs the admin password.
pub fn list(password: &str, id: &str) -> Result<Vec<Patch>, String> {
    crate::family::check_admin(password)?;
    Ok(load().games.get(id).cloned().unwrap_or_default())
}

/// Adds a patch file to the end of a game's list, turned on. Needs the admin
/// password. The file is checked against the game (with the patches that are
/// already on applied first) before Kakusei keeps a copy.
pub fn add(password: &str, id: &str, from: &Path) -> Result<Vec<Patch>, String> {
    crate::family::check_admin(password)?;
    let system = super::game_system(id)?;
    if !system.window_plays() {
        return Err(format!("Patches work in Kakusei's window, which doesn't play {} games.", system.name()));
    }
    let game = super::game_path(id)?;
    add_for(id, &game, from)
}

fn add_for(id: &str, game: &Path, from: &Path) -> Result<Vec<Patch>, String> {
    let mut s = load();
    let list = s.games.get(id).cloned().unwrap_or_default();
    if list.len() >= MAX_PATCHES {
        return Err(format!("A game can have up to {MAX_PATCHES} patches. Remove one first."));
    }
    let len = fs::metadata(from).map_err(|_| "That file isn't there any more.".to_string())?.len();
    if len > MAX_FILE {
        return Err("That file is too big to be a patch.".into());
    }
    let bytes = fs::read(from).map_err(|e| format!("Couldn't read the patch: {e}"))?;
    let format = Format::detect(&bytes).ok_or("That isn't an IPS, UPS or BPS patch file.")?;
    let base = fs::read(game).map_err(|e| format!("Couldn't read the game: {e}"))?;
    let on: Vec<PathBuf> = list.iter().filter(|p| p.on).map(file_of).collect();
    let before = apply_all(base, &on)?;
    let (_, checked) = apply(&before, &bytes).map_err(|e| {
        if on.is_empty() {
            e
        } else {
            format!("{e} If it's for the game without your other patches, turn them off first and add it again.")
        }
    })?;
    let name = from.file_stem().map(|n| n.to_string_lossy().trim().to_string()).filter(|n| !n.is_empty()).unwrap_or_else(|| "Patch".into());
    let patch = Patch { id: uuid::Uuid::new_v4().simple().to_string(), name, format, size_bytes: len, on: true, checked };
    fs::create_dir_all(files_dir()).map_err(|e| format!("Couldn't keep a copy of the patch: {e}"))?;
    fs::write(file_of(&patch), &bytes).map_err(|e| format!("Couldn't keep a copy of the patch: {e}"))?;
    let mut list = list;
    list.push(patch);
    s.games.insert(id.to_string(), list.clone());
    save_store(&s)?;
    Ok(list)
}

/// Orders a game's patches, turns them on or off, and removes the ones left
/// out. Needs the admin password. Refused if the patches that would be on
/// don't fit together in that order.
pub fn set(password: &str, id: &str, states: &[PatchState]) -> Result<Vec<Patch>, String> {
    crate::family::check_admin(password)?;
    let game = super::game_path(id)?;
    set_for(id, &game, states)
}

fn set_for(id: &str, game: &Path, states: &[PatchState]) -> Result<Vec<Patch>, String> {
    let mut s = load();
    let old = s.games.get(id).cloned().unwrap_or_default();
    let mut next = Vec::new();
    for st in states {
        let mut p = old.iter().find(|p| p.id == st.id).cloned().ok_or("That patch isn't on the list any more. Open Mods again.")?;
        if next.iter().any(|q: &Patch| q.id == p.id) {
            return Err("A patch is on the list twice.".into());
        }
        p.on = st.on;
        next.push(p);
    }
    // The patches that would be on have to work together, in this order.
    let mut g = fs::read(game).map_err(|e| format!("Couldn't read the game: {e}"))?;
    let mut done: Vec<&str> = Vec::new();
    for p in next.iter().filter(|p| p.on) {
        let bytes = fs::read(file_of(p)).map_err(|_| format!("Kakusei's copy of {} is missing. Remove it and add it again.", p.name))?;
        g = match apply(&g, &bytes) {
            Ok((g, _)) => g,
            Err(e) if done.is_empty() => return Err(format!("{}: {e}", p.name)),
            Err(e) => return Err(format!("{} doesn't work after {}: {e} Turn one off or change the order.", p.name, done.join(", "))),
        };
        done.push(&p.name);
    }
    for p in old.iter().filter(|p| !next.iter().any(|q| q.id == p.id)) {
        let _ = fs::remove_file(file_of(p));
    }
    if next.is_empty() {
        s.games.remove(id);
    } else {
        s.games.insert(id.to_string(), next.clone());
    }
    save_store(&s)?;
    Ok(next)
}

/// Where a patched game saves: next to the game, named after its patches, so
/// the unpatched game's save stays as it is.
pub fn save_path(game: &Path, names: &[String]) -> PathBuf {
    let clean: String = names
        .join(" + ")
        .chars()
        .map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c })
        .collect();
    let clean: String = clean.trim().trim_end_matches('.').chars().take(60).collect();
    let stem = game.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    game.with_file_name(format!("{stem} [{clean}].sav"))
}

// ---------------------------------------------------------------- tests

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn game() -> Vec<u8> {
        (0..4096u32).map(|i| (i * 7 % 251) as u8).collect()
    }

    fn enc(mut n: u64, out: &mut Vec<u8>) {
        loop {
            let x = (n & 0x7F) as u8;
            n >>= 7;
            if n == 0 {
                out.push(0x80 | x);
                return;
            }
            out.push(x);
            n -= 1;
        }
    }

    fn footer(mut p: Vec<u8>, src: &[u8], dst: &[u8]) -> Vec<u8> {
        p.extend_from_slice(&crc32fast::hash(src).to_le_bytes());
        p.extend_from_slice(&crc32fast::hash(dst).to_le_bytes());
        let c = crc32fast::hash(&p);
        p.extend_from_slice(&c.to_le_bytes());
        p
    }

    /// A UPS patch from `src` to `dst` (same length), as patch tools make one.
    pub(crate) fn make_ups(src: &[u8], dst: &[u8]) -> Vec<u8> {
        let mut p = b"UPS1".to_vec();
        enc(src.len() as u64, &mut p);
        enc(dst.len() as u64, &mut p);
        let mut last = 0usize;
        let mut i = 0;
        while i < dst.len() {
            if src.get(i).copied().unwrap_or(0) == dst[i] {
                i += 1;
                continue;
            }
            enc((i - last) as u64, &mut p);
            while i < dst.len() && src.get(i).copied().unwrap_or(0) != dst[i] {
                p.push(src.get(i).copied().unwrap_or(0) ^ dst[i]);
                i += 1;
            }
            p.push(0);
            i += 1;
            last = i;
        }
        footer(p, src, dst)
    }

    #[test]
    fn numbers_decode_like_the_reference() {
        for n in [0u64, 1, 127, 128, 255, 16_511, 16_512, 1 << 30, 123_456_789] {
            let mut b = Vec::new();
            enc(n, &mut b);
            let mut pos = 0;
            assert_eq!(varint(&b, &mut pos).unwrap(), n);
            assert_eq!(pos, b.len());
        }
        assert!(varint(&[0x00, 0x00], &mut 0).is_err());
    }

    #[test]
    fn ips_writes_runs_grows_and_cuts() {
        let g = game();
        let mut p = b"PATCH".to_vec();
        p.extend_from_slice(&[0x00, 0x00, 0x10, 0x00, 0x03, 0xAA, 0xBB, 0xCC]); // 3 bytes at 0x10
        p.extend_from_slice(&[0x00, 0x00, 0x20, 0x00, 0x00, 0x00, 0x05, 0x77]); // run of 5 at 0x20
        p.extend_from_slice(&[0x00, 0x10, 0x00, 0x00, 0x02, 0x01, 0x02]); // past the end: grows
        p.extend_from_slice(b"EOF");
        let (out, checked) = apply(&g, &p).unwrap();
        assert!(!checked);
        assert_eq!(&out[0x10..0x13], [0xAA, 0xBB, 0xCC]);
        assert_eq!(&out[0x20..0x25], [0x77; 5]);
        assert_eq!(out.len(), 0x1002);
        assert_eq!(&out[0x1000..], [1, 2]);
        assert_eq!(out[0x13], g[0x13]);

        let mut cut = b"PATCH".to_vec();
        cut.extend_from_slice(b"EOF");
        cut.extend_from_slice(&[0x00, 0x08, 0x00]);
        assert_eq!(apply(&g, &cut).unwrap().0.len(), 0x800);
        assert!(apply(&g, b"PATCH\x00\x00\x10\x00").unwrap_err().contains("damaged"));
    }

    #[test]
    fn ups_checks_the_game_and_applies() {
        let g = game();
        let mut want = g.clone();
        want[5] ^= 0x55;
        want[6] = 9;
        want[3000] = 0;
        let p = make_ups(&g, &want);
        let (out, checked) = apply(&g, &p).unwrap();
        assert!(checked);
        assert_eq!(out, want);
        // Another version of the game: refused with why.
        let mut other = g.clone();
        other[100] ^= 1;
        assert!(apply(&other, &p).unwrap_err().contains("different version"));
        // A damaged patch file.
        let mut bad = p.clone();
        bad[8] ^= 1;
        assert!(apply(&g, &bad).unwrap_err().contains("damaged"));
    }

    #[test]
    fn bps_copies_from_the_game_the_patch_and_itself() {
        let g = game();
        // Target: game[0..8], "HI", "HIHIHI" copied from itself (overlapping),
        // then game[100..104].
        let mut want = g[0..8].to_vec();
        want.extend_from_slice(b"HIHIHIHI");
        want.extend_from_slice(&g[100..104]);
        let mut p = b"BPS1".to_vec();
        enc(g.len() as u64, &mut p);
        enc(want.len() as u64, &mut p);
        enc(0, &mut p); // no notes
        enc((8 - 1) << 2, &mut p); // source read 8
        enc(((2 - 1) << 2) | 1, &mut p); // target read 2
        p.extend_from_slice(b"HI");
        enc(((6 - 1) << 2) | 3, &mut p); // target copy 6 from 8
        enc(8 << 1, &mut p);
        enc(((4 - 1) << 2) | 2, &mut p); // source copy 4 from 100
        enc(100 << 1, &mut p);
        let p = footer(p, &g, &want);
        let (out, checked) = apply(&g, &p).unwrap();
        assert!(checked);
        assert_eq!(out, want);
        assert!(apply(&g[..4000], &p).unwrap_err().contains("different version"));
    }

    #[test]
    fn the_list_is_checked_kept_and_ordered() {
        crate::changes::tests::with_temp_data_dir(the_list_is_checked_kept_and_ordered_in)
    }

    fn the_list_is_checked_kept_and_ordered_in() {
        let dir = data_dir().join("patch-test");
        fs::create_dir_all(&dir).unwrap();
        let g = game();
        let game_path = dir.join("Game.gba");
        fs::write(&game_path, &g).unwrap();
        let id = "GBA/Game.gba";

        // A UPS patch made for the game, and a second one made for the patched game.
        let mut one = g.clone();
        one[10] = 0xEE;
        let mut two = one.clone();
        two[20] = 0xDD;
        let a = dir.join("Kaizo.ups");
        let b = dir.join("Skins.ups");
        fs::write(&a, make_ups(&g, &one)).unwrap();
        fs::write(&b, make_ups(&one, &two)).unwrap();
        let list = add_for(id, &game_path, &a).unwrap();
        assert_eq!((list[0].name.as_str(), list[0].format, list[0].on, list[0].checked), ("Kaizo", Format::Ups, true, true));
        let list = add_for(id, &game_path, &b).unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(on_counts().get(id), Some(&2));
        // Kakusei keeps its own copies: the originals can go.
        fs::remove_file(&a).unwrap();
        let on: Vec<PathBuf> = on_for(id).into_iter().map(|(_, p)| p).collect();
        assert_eq!(apply_all(g.clone(), &on).unwrap(), two);

        // Turning the first off breaks the second: refused, nothing changes.
        let ids: Vec<String> = list.iter().map(|p| p.id.clone()).collect();
        let e = set_for(id, &game_path, &[PatchState { id: ids[0].clone(), on: false }, PatchState { id: ids[1].clone(), on: true }]).unwrap_err();
        assert!(e.starts_with("Skins: "), "{e}");
        assert_eq!(on_counts().get(id), Some(&2));
        // The wrong order is refused too.
        let e = set_for(id, &game_path, &[PatchState { id: ids[1].clone(), on: true }, PatchState { id: ids[0].clone(), on: true }]).unwrap_err();
        assert!(e.contains("Skins"), "{e}");
        // Removing the second keeps the first, and deletes the copy.
        let kept = set_for(id, &game_path, &[PatchState { id: ids[0].clone(), on: true }]).unwrap();
        assert_eq!(kept.len(), 1);
        assert!(!files_dir().join(format!("{}.ups", ids[1])).exists());
        // Not a patch, or for another game.
        let junk = dir.join("notes.txt");
        fs::write(&junk, "hello").unwrap();
        assert!(add_for(id, &game_path, &junk).unwrap_err().contains("isn't an IPS"));
        fs::write(&b, make_ups(&two, &g)).unwrap();
        let e = add_for(id, &game_path, &b).unwrap_err();
        assert!(e.contains("different version") && e.contains("turn them off first"), "{e}");
        // Removing everything forgets the game.
        set_for(id, &game_path, &[]).unwrap();
        assert!(on_counts().is_empty());
    }

    #[test]
    fn a_patched_game_saves_to_its_own_file() {
        let g = Path::new("D:/Games/GBA/Pokemon Emerald.gba");
        assert_eq!(save_path(g, &["Kaizo".into()]), Path::new("D:/Games/GBA/Pokemon Emerald [Kaizo].sav"));
        assert_eq!(
            save_path(g, &["Fix: v1.2".into(), "Skins?".into()]),
            Path::new("D:/Games/GBA/Pokemon Emerald [Fix_ v1.2 + Skins_].sav")
        );
    }
}
