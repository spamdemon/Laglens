//! Red, Blue and Yellow saves (32 KB battery RAM).
//!
//! Layout from pret/pokered (ram/sram.asm, ram/wram.asm, macros/ram.asm,
//! engine/pokemon/experience.asm, home/move_mon.asm): the game data starts
//! at 0x2598 with the player's name and ends with a one-byte checksum at
//! 0x3523; the party is at 0x2F2C. Numbers are big-endian.

use super::data::{CHARS1, GEN1, MOVE_NAMES, PP1, SPECIES_NAMES};
use super::{Mon, MonEdit, MoveView, Party, Species1, Stat};

pub const SAVE_SIZE: usize = 0x8000;
const PLAYER_NAME: usize = 0x2598;
const PLAYER_ID: usize = 0x2605;
const PARTY: usize = 0x2F2C;
const MONS: usize = PARTY + 8;
const OT_NAMES: usize = MONS + 6 * MON;
const NICKNAMES: usize = OT_NAMES + 6 * NAME;
const CHECKSUM: usize = 0x3523;
const MON: usize = 44;
const NAME: usize = 11;
const END: u8 = 0x50;
const STATS: [&str; 5] = ["HP", "Attack", "Defense", "Speed", "Special"];

fn get16(b: &[u8], o: usize) -> u16 {
    u16::from_be_bytes([b[o], b[o + 1]])
}
fn put16(b: &mut [u8], o: usize, v: u16) {
    b[o..o + 2].copy_from_slice(&v.to_be_bytes());
}

pub fn checksum(b: &[u8]) -> u8 {
    !b[PLAYER_NAME..CHECKSUM].iter().fold(0u8, |s, &x| s.wrapping_add(x))
}

fn valid(b: &[u8]) -> Result<usize, String> {
    if b.len() < SAVE_SIZE {
        return Err(super::NOT_A_SAVE.into());
    }
    if checksum(b) != b[CHECKSUM] {
        return Err(super::NO_GAME_SAVED.into());
    }
    let count = b[PARTY] as usize;
    if count > 6 || b[PARTY + 1 + count] != 0xFF {
        return Err(super::NOT_A_SAVE.into());
    }
    Ok(count)
}

pub fn decode(bytes: &[u8]) -> String {
    bytes.iter().take_while(|&&c| c != END).map(|&c| if CHARS1[c as usize] == '\0' { '?' } else { CHARS1[c as usize] }).collect()
}

pub fn encode(text: &str) -> Result<[u8; NAME], String> {
    let mut out = [END; NAME];
    for (n, c) in text.chars().enumerate() {
        let code = CHARS1.iter().position(|&x| x == c && x != '\0').ok_or_else(|| super::bad_letter(c))?;
        if n == NAME - 1 {
            return Err(format!("Names can be {} letters at most.", NAME - 1));
        }
        out[n] = code as u8;
    }
    Ok(out)
}

fn by_index(index: u8) -> Option<(u16, &'static Species1)> {
    GEN1.iter().enumerate().find(|(_, s)| s.index == index).map(|(i, s)| (i as u16 + 1, s))
}

fn species(dex: u16) -> Result<&'static Species1, String> {
    if dex > 151 {
        return Err("Red, Blue and Yellow only have the first 151 Pokémon.".into());
    }
    GEN1.get((dex as usize).wrapping_sub(1)).ok_or_else(|| "Pick a Pokémon from the list.".to_string())
}

/// Experience needed for `level` (CalcExperience and GrowthRateTable).
pub fn exp_for(growth: u8, level: u8) -> u32 {
    let (a, b, c, d, e): (i64, i64, i64, i64, i64) = match growth {
        0 => (1, 1, 0, 0, 0),
        1 => (3, 4, 10, 0, 30),
        2 => (3, 4, 20, 0, 70),
        3 => (6, 5, -15, 100, 140),
        4 => (4, 5, 0, 0, 0),
        _ => (5, 4, 0, 0, 0),
    };
    let n = level as i64;
    (n * n * n * a / b + c * n * n + d * n - e).max(0) as u32
}

/// Max PP with PP Ups: each adds a fifth of the base, at most 7.
fn pp_for(mv: u8, ups: u8) -> u8 {
    let base = PP1.get(mv as usize).copied().unwrap_or(0);
    base + ups * (base / 5).min(7)
}

/// DVs as [HP, Attack, Defense, Speed, Special]; HP's comes from the others.
fn dvs(m: &[u8]) -> [u8; 5] {
    let (atk, def, spd, spc) = (m[0x1B] >> 4, m[0x1B] & 15, m[0x1C] >> 4, m[0x1C] & 15);
    [(atk & 1) << 3 | (def & 1) << 2 | (spd & 1) << 1 | (spc & 1), atk, def, spd, spc]
}

/// The stats the game works out (CalcStat): stat experience counts through
/// its square root, rounded up, a quarter of it.
fn stats(sp: &Species1, level: u8, dv: [u8; 5], stat_exp: [u16; 5]) -> [u16; 5] {
    let l = level as u32;
    std::array::from_fn(|i| {
        let x = stat_exp[i] as u32;
        let mut root = 1u32;
        while root < 255 && root * root < x {
            root += 1;
        }
        let n = ((sp.base[i] as u32 + dv[i] as u32) * 2 + root / 4) * l / 100;
        (if i == 0 { n + l + 10 } else { n + 5 }).min(999) as u16
    })
}

/// The game's name for a species, as a nickname ("MR.MIME").
fn default_name(dex: u16) -> String {
    SPECIES_NAMES[dex as usize].to_uppercase().replace('’', "'").replace(' ', "")
}

fn view(b: &[u8], slot: usize) -> Mon {
    let m = &b[MONS + slot * MON..MONS + (slot + 1) * MON];
    let found = by_index(m[0]);
    let dex = found.map(|(d, _)| d).unwrap_or(0);
    let dv = dvs(m);
    let moves = (0..4)
        .filter(|&i| m[8 + i] != 0)
        .map(|i| {
            let id = m[8 + i];
            MoveView {
                id: id as u16,
                name: MOVE_NAMES.get(id as usize).copied().unwrap_or("?").to_string(),
                pp: m[0x1D + i] & 0x3F,
                max_pp: pp_for(id, m[0x1D + i] >> 6),
            }
        })
        .collect();
    Mon {
        slot,
        species: dex,
        species_name: if dex > 0 { SPECIES_NAMES[dex as usize].to_string() } else { "Unknown".into() },
        nickname: decode(&b[NICKNAMES + slot * NAME..NICKNAMES + (slot + 1) * NAME]),
        level: m[0x21],
        hp: get16(m, 1),
        egg: false,
        moves,
        stats: (0..5).map(|i| Stat { name: STATS[i], value: get16(m, 0x22 + i * 2), iv: dv[i], ev: get16(m, 0x11 + i * 2), iv_fixed: i == 0 }).collect(),
        item: None,
        item_name: None,
        ball: None,
        ball_name: None,
        nature: None,
        shiny: None,
        gender: None,
        editable: found.is_some(),
    }
}

pub fn read(b: &[u8]) -> Result<Party, String> {
    let count = valid(b)?;
    Ok(Party { trainer: decode(&b[PLAYER_NAME..PLAYER_NAME + NAME]), trainer_id: get16(b, PLAYER_ID), mons: (0..count).map(|i| view(b, i)).collect() })
}

/// The moves a Pokémon knows at `level` (WriteMonMoves).
fn moves_at(sp: &Species1, level: u8) -> Vec<u8> {
    let mut moves: Vec<u8> = sp.start.iter().copied().filter(|&m| m != 0).collect();
    for &(l, mv) in sp.learn {
        if l > level {
            break;
        }
        if moves.contains(&mv) {
            continue;
        }
        if moves.len() == 4 {
            moves.remove(0);
        }
        moves.push(mv);
    }
    moves
}

fn apply(b: &mut [u8], slot: usize, e: &MonEdit) -> Result<Vec<String>, String> {
    if e.item.is_some_and(|i| i != 0) {
        return Err("Red, Blue and Yellow don't have held items.".into());
    }
    if e.nature.is_some() {
        return Err("Red, Blue and Yellow don't have natures.".into());
    }
    if e.shiny == Some(true) {
        return Err("Red, Blue and Yellow don't have shiny Pokémon.".into());
    }
    if e.ball.is_some() {
        return Err("Red, Blue and Yellow don't keep which Poké Ball a Pokémon is in.".into());
    }
    let at = MONS + slot * MON;
    let (old_dex, _) = by_index(b[at]).ok_or("Kakusei doesn't know that Pokémon's species, so it won't edit it.")?;
    let mut said = Vec::new();
    let dex = e.species.unwrap_or(old_dex);
    let sp = species(dex)?;
    let old_level = b[at + 0x21];
    let level = e.level.unwrap_or(old_level);
    if !(1..=100).contains(&level) {
        return Err("Levels go from 1 to 100.".into());
    }
    let nick_at = NICKNAMES + slot * NAME;
    let nickname_was_default = super::same_name(&decode(&b[nick_at..nick_at + NAME]), &default_name(old_dex));

    if dex != old_dex {
        b[at] = sp.index;
        b[PARTY + 1 + slot] = sp.index;
        b[at + 5] = sp.types[0];
        b[at + 6] = sp.types[1];
        b[at + 7] = sp.catch_rate;
        said.push(format!("{} → {}", SPECIES_NAMES[old_dex as usize], SPECIES_NAMES[dex as usize]));
    }
    if level != old_level {
        said.push(format!("level {old_level} → {level}"));
    }
    if dex != old_dex || level != old_level {
        let exp = exp_for(sp.growth, level).to_be_bytes();
        b[at + 0x0E..at + 0x11].copy_from_slice(&exp[1..]);
    }
    b[at + 3] = level;
    b[at + 0x21] = level;

    match e.nickname.as_deref().map(str::trim) {
        Some("") => b[nick_at..nick_at + NAME].copy_from_slice(&encode(&default_name(dex))?),
        Some(n) => {
            let new = encode(n)?;
            if new[..] != b[nick_at..nick_at + NAME] {
                said.push(format!("nickname {n}"));
            }
            b[nick_at..nick_at + NAME].copy_from_slice(&new);
        }
        None if nickname_was_default && dex != old_dex => b[nick_at..nick_at + NAME].copy_from_slice(&encode(&default_name(dex))?),
        None => {}
    }

    if let Some(moves) = &e.moves {
        let moves = super::check_moves(moves, PP1.len() - 1)?;
        for i in 0..4 {
            let new = moves.get(i).copied().unwrap_or(0) as u8;
            if b[at + 8 + i] != new {
                b[at + 8 + i] = new;
                b[at + 0x1D + i] = 0; // no PP Ups on a new move
            }
        }
        said.push(format!("moves {}", moves.iter().map(|&m| MOVE_NAMES[m as usize]).collect::<Vec<_>>().join(", ")));
    }
    if let Some(ivs) = &e.ivs {
        if ivs.len() != 5 || ivs[1..].iter().any(|&v| v > 15) {
            return Err("DVs are numbers from 0 to 15 (HP's comes from the other four).".into());
        }
        b[at + 0x1B] = ivs[1] << 4 | ivs[2];
        b[at + 0x1C] = ivs[3] << 4 | ivs[4];
        said.push("DVs".into());
    }
    if let Some(evs) = &e.evs {
        if evs.len() != 5 {
            return Err("Stat experience is 5 numbers from 0 to 65535.".into());
        }
        for (i, &v) in evs.iter().enumerate() {
            put16(b, at + 0x11 + i * 2, v);
        }
        said.push("stat experience".into());
    }

    // Full PP, the stats the game would work out, and a full heal.
    for i in 0..4 {
        let mv = b[at + 8 + i];
        let ups = b[at + 0x1D + i] >> 6;
        b[at + 0x1D + i] = if mv == 0 { 0 } else { ups << 6 | pp_for(mv, ups) };
    }
    let m = &b[at..at + MON];
    let stat_exp: [u16; 5] = std::array::from_fn(|i| get16(m, 0x11 + i * 2));
    let st = stats(sp, level, dvs(m), stat_exp);
    for (i, v) in st.iter().enumerate() {
        put16(b, at + 0x22 + i * 2, *v);
    }
    put16(b, at + 1, st[0]);
    b[at + 4] = 0;
    Ok(said)
}

pub fn edit(b: &mut [u8], slot: usize, e: &MonEdit) -> Result<(String, Vec<String>), String> {
    let count = valid(b)?;
    if slot >= count {
        return Err("That Pokémon isn't in the party any more. Press Check again.".into());
    }
    let name = decode(&b[NICKNAMES + slot * NAME..NICKNAMES + (slot + 1) * NAME]);
    let said = apply(b, slot, e)?;
    b[CHECKSUM] = checksum(b);
    Ok((name, said))
}

pub fn add(b: &mut [u8], e: &MonEdit) -> Result<(String, Vec<String>), String> {
    let count = valid(b)?;
    if count >= 6 {
        return Err("The party is full (6 Pokémon). Put one in the PC in the game first.".into());
    }
    let dex = e.species.ok_or("Pick which Pokémon to add.")?;
    let sp = species(dex)?;
    let level = e.level.unwrap_or(5);
    if !(1..=100).contains(&level) {
        return Err("Levels go from 1 to 100.".into());
    }
    let at = MONS + count * MON;
    b[at..at + MON].fill(0);
    b[at] = sp.index;
    b[at + 5] = sp.types[0];
    b[at + 6] = sp.types[1];
    b[at + 7] = sp.catch_rate;
    for (i, mv) in moves_at(sp, level).into_iter().enumerate() {
        b[at + 8 + i] = mv;
    }
    let id = get16(b, PLAYER_ID);
    put16(b, at + 0x0C, id);
    b[at + 0x0E..at + 0x11].copy_from_slice(&exp_for(sp.growth, level).to_be_bytes()[1..]);
    b[at + 0x1B] = 0xFF; // best DVs
    b[at + 0x1C] = 0xFF;
    b[at + 0x21] = level;
    let player: [u8; NAME] = b[PLAYER_NAME..PLAYER_NAME + NAME].try_into().unwrap_or([END; NAME]);
    b[OT_NAMES + count * NAME..OT_NAMES + (count + 1) * NAME].copy_from_slice(&player);
    b[NICKNAMES + count * NAME..NICKNAMES + (count + 1) * NAME].copy_from_slice(&encode(&default_name(dex))?);
    b[PARTY + 1 + count] = sp.index;
    b[PARTY + 2 + count] = 0xFF;
    b[PARTY] = count as u8 + 1;
    apply(b, count, &MonEdit { species: None, level: None, ..e.clone() })?;
    b[CHECKSUM] = checksum(b);
    Ok((SPECIES_NAMES[dex as usize].to_string(), vec![format!("level {level}")]))
}

pub fn check(b: &[u8]) -> Result<(), String> {
    valid(b).map(|_| ())
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn sample(party: &[(u16, u8)]) -> Vec<u8> {
        let mut b = vec![0u8; SAVE_SIZE];
        b[PLAYER_NAME..PLAYER_NAME + NAME].copy_from_slice(&encode("RED").unwrap());
        put16(&mut b, PLAYER_ID, 31337);
        b[PARTY + 1] = 0xFF;
        b[CHECKSUM] = checksum(&b);
        for &(dex, level) in party {
            add(&mut b, &MonEdit { species: Some(dex), level: Some(level), ivs: Some(vec![0, 9, 8, 7, 6]), ..Default::default() }).unwrap();
        }
        b
    }

    #[test]
    fn experience_and_stats_match_the_game() {
        assert_eq!([0, 3, 4, 5].map(|g| exp_for(g, 100)), [1_000_000, 1_059_860, 800_000, 1_250_000]);
        assert_eq!(exp_for(3, 1), 0, "Medium Slow goes below zero at level 1");
        assert_eq!(exp_for(3, 5), 135);
        // Mewtwo at 100 with the best DVs and full stat experience: the
        // well-known maximum stats of Red/Blue/Yellow.
        assert_eq!(stats(species(150).unwrap(), 100, [15; 5], [65535; 5]), [415, 318, 278, 358, 406]);
        // No stat experience adds nothing.
        assert_eq!(stats(species(25).unwrap(), 5, [0; 5], [0; 5]), [18, 10, 8, 14, 10]);
    }

    #[test]
    fn text_round_trips() {
        assert_eq!(decode(&encode("MR.MIME").unwrap()), "MR.MIME");
        assert_eq!(decode(&encode("Sparky♂").unwrap()), "Sparky♂");
        assert_eq!(default_name(83), "FARFETCH'D");
        assert_eq!(default_name(122), "MR.MIME");
        assert!(encode("TOOLONGNAME").is_err());
        assert!(encode("Ä").is_err());
    }

    #[test]
    fn reads_and_edits_a_party() {
        let mut b = sample(&[(4, 5), (25, 12)]);
        let p = read(&b).unwrap();
        assert_eq!((p.trainer.as_str(), p.trainer_id), ("RED", 31337));
        let m = &p.mons[0];
        assert_eq!((m.species_name.as_str(), m.nickname.as_str(), m.level), ("Charmander", "CHARMANDER", 5));
        assert_eq!(m.moves.iter().map(|m| (m.name.as_str(), m.pp)).collect::<Vec<_>>(), [("Scratch", 35), ("Growl", 40)]);
        // HP DV from the low bits of 9, 8, 7, 6 = 1, 0, 1, 0.
        assert_eq!(m.stats.iter().map(|s| s.iv).collect::<Vec<_>>(), [10, 9, 8, 7, 6]);

        let e = MonEdit { species: Some(6), level: Some(36), moves: Some(vec![53, 19, 15]), evs: Some(vec![1000, 0, 0, 0, 0]), ..Default::default() };
        let (name, said) = edit(&mut b, 0, &e).unwrap();
        assert_eq!(name, "CHARMANDER");
        assert_eq!(said[0], "Charmander → Charizard");
        assert_eq!(b[CHECKSUM], checksum(&b));
        let m = &read(&b).unwrap().mons[0];
        assert_eq!((m.species_name.as_str(), m.nickname.as_str(), m.level), ("Charizard", "CHARIZARD", 36));
        assert_eq!(m.moves.iter().map(|m| (m.name.as_str(), m.pp)).collect::<Vec<_>>(), [("Flamethrower", 15), ("Fly", 15), ("Cut", 30)]);
        assert_eq!(m.hp, m.stats[0].value);
        // The species list, types and exp follow the species.
        assert_eq!(b[PARTY + 1], 0xB4);
        assert_eq!(&b[MONS + 5..MONS + 7], &[20, 2]); // Fire, Flying
        assert_eq!(u32::from_be_bytes([0, b[MONS + 0x0E], b[MONS + 0x0F], b[MONS + 0x10]]), exp_for(3, 36));
        // A nickname stays when the species changes.
        edit(&mut b, 1, &MonEdit { nickname: Some("Sparky".into()), ..Default::default() }).unwrap();
        edit(&mut b, 1, &MonEdit { species: Some(26), ..Default::default() }).unwrap();
        assert_eq!(read(&b).unwrap().mons[1].nickname, "Sparky");

        let before = b.clone();
        for bad in [
            MonEdit { item: Some(200), ..Default::default() },
            MonEdit { nature: Some(1), ..Default::default() },
            MonEdit { shiny: Some(true), ..Default::default() },
            MonEdit { ball: Some(4), ..Default::default() },
            MonEdit { species: Some(152), ..Default::default() },
            MonEdit { moves: Some(vec![166]), ..Default::default() },
            MonEdit { ivs: Some(vec![0, 16, 0, 0, 0]), ..Default::default() },
        ] {
            let mut copy = b.clone();
            assert!(edit(&mut copy, 0, &bad).is_err(), "{bad:?}");
        }
        assert_eq!(b, before);
    }

    #[test]
    fn adds_until_the_party_is_full() {
        let mut b = sample(&[(1, 5)]);
        add(&mut b, &MonEdit { species: Some(150), level: Some(70), ..Default::default() }).unwrap();
        let p = read(&b).unwrap();
        let m = &p.mons[1];
        assert_eq!((m.species_name.as_str(), m.level), ("Mewtwo", 70));
        assert_eq!(m.stats.iter().map(|s| s.iv).collect::<Vec<_>>(), [15; 5]);
        assert_eq!(m.moves.len(), 4);
        assert_eq!(get16(&b, MONS + MON + 0x0C), 31337, "the player's own id, so it obeys");
        assert_eq!(decode(&b[OT_NAMES + NAME..OT_NAMES + 2 * NAME]), "RED");
        for _ in 0..4 {
            add(&mut b, &MonEdit { species: Some(25), ..Default::default() }).unwrap();
        }
        assert_eq!(&b[PARTY..PARTY + 8], &[6, 0x99, 0x83, 0x54, 0x54, 0x54, 0x54, 0xFF]);
        assert!(add(&mut b, &MonEdit { species: Some(25), ..Default::default() }).unwrap_err().contains("full"));
    }

    #[test]
    fn refuses_a_save_with_a_bad_checksum() {
        let mut b = sample(&[(1, 5)]);
        b[PARTY + 9] ^= 1;
        assert_eq!(read(&b).unwrap_err(), super::super::NO_GAME_SAVED);
    }
}
