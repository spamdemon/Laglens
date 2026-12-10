//! Ruby, Sapphire, Emerald, FireRed and LeafGreen saves (128 KB flash).
//!
//! Layout from pret/pokeemerald (include/global.h, include/pokemon.h,
//! src/save.c, src/pokemon.c): two save slots of 14 sections of 4 KB.
//! Each section ends with its id, a checksum, a signature and the save
//! counter; the game loads the valid slot with the higher counter. The
//! party sits in section 1. Each Pokémon's 48 bytes of game data are split
//! into four parts whose order comes from its personality value, and are
//! XORed with personality ^ trainer id.

use super::data::{CHARS3, GEN3, ITEMS3, MOVE_NAMES, PP3, SPECIES_NAMES};
use super::{Game, Mon, MonEdit, MoveView, Party, Rng, Species3, Stat};

const SECTION: usize = 0x1000;
const SLOT: usize = 14 * SECTION;
pub const SAVE_SIZE: usize = 2 * SLOT + 4 * SECTION; // 128 KB
const SIGNATURE: u32 = 0x0801_2025;
/// How many bytes of each section the checksum covers, by section id (the
/// largest of the five games; the game zero-fills the rest of a section).
const SIZES: [usize; 14] = [3884, 3968, 3968, 3968, 3848, 3968, 3968, 3968, 3968, 3968, 3968, 3968, 3968, 2000];
const MON: usize = 100;
const EOS: u8 = 0xFF;
const STATS: [&str; 6] = ["HP", "Attack", "Defense", "Speed", "Sp. Atk", "Sp. Def"];
pub const NATURES: [&str; 25] = [
    "Hardy", "Lonely", "Brave", "Adamant", "Naughty", "Bold", "Docile", "Relaxed", "Impish", "Lax", "Timid", "Hasty", "Serious", "Jolly", "Naive",
    "Modest", "Mild", "Quiet", "Bashful", "Rash", "Calm", "Gentle", "Sassy", "Careful", "Quirky",
];

/// The Poké Balls, by ball id 1 to 12 (the same as their item numbers).
pub const BALLS: [&str; 12] = [
    "Master Ball", "Ultra Ball", "Great Ball", "Poké Ball", "Safari Ball", "Net Ball",
    "Dive Ball", "Nest Ball", "Repeat Ball", "Timer Ball", "Luxury Ball", "Premier Ball",
];

/// The ball a Pokémon is in: bits 11 to 14 of the origin word.
fn ball_of(misc: &[u8; 12]) -> u8 {
    ((get16(misc, 2) >> 11) & 0xF) as u8
}

fn ball_name(ball: u8) -> String {
    match ball {
        1..=12 => BALLS[ball as usize - 1].to_string(),
        _ => format!("Ball {ball}"),
    }
}

/// For personality % 24: where each part (growth, moves, EVs, misc) sits.
const ORDER: [[usize; 4]; 24] = [
    [0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 3, 1, 2], [0, 2, 3, 1], [0, 3, 2, 1],
    [1, 0, 2, 3], [1, 0, 3, 2], [2, 0, 1, 3], [3, 0, 1, 2], [2, 0, 3, 1], [3, 0, 2, 1],
    [1, 2, 0, 3], [1, 3, 0, 2], [2, 1, 0, 3], [3, 1, 0, 2], [2, 3, 0, 1], [3, 2, 0, 1],
    [1, 2, 3, 0], [1, 3, 2, 0], [2, 1, 3, 0], [3, 1, 2, 0], [2, 3, 1, 0], [3, 2, 1, 0],
];
const MEW: u16 = 151;
const DEOXYS: u16 = 386;
const SHEDINJA: u16 = 292;
const SPECIES_EGG: u16 = 412;

fn get16(b: &[u8], o: usize) -> u16 {
    u16::from_le_bytes([b[o], b[o + 1]])
}
fn get32(b: &[u8], o: usize) -> u32 {
    u32::from_le_bytes([b[o], b[o + 1], b[o + 2], b[o + 3]])
}
fn put16(b: &mut [u8], o: usize, v: u16) {
    b[o..o + 2].copy_from_slice(&v.to_le_bytes());
}
fn put32(b: &mut [u8], o: usize, v: u32) {
    b[o..o + 4].copy_from_slice(&v.to_le_bytes());
}

pub fn checksum(data: &[u8]) -> u16 {
    let sum = data.chunks_exact(4).fold(0u32, |s, w| s.wrapping_add(u32::from_le_bytes([w[0], w[1], w[2], w[3]])));
    ((sum >> 16) as u16).wrapping_add(sum as u16)
}

/// One valid save slot: where each section id sits, and its counter.
#[derive(Debug, Clone, Copy)]
struct Slot {
    sections: [usize; 14],
    counter: u32,
}

fn slot(b: &[u8], base: usize) -> Option<Slot> {
    let mut sections = [usize::MAX; 14];
    let mut counter = None;
    for i in 0..14 {
        let off = base + i * SECTION;
        let id = get16(b, off + 0xFF4) as usize;
        if id >= 14 || sections[id] != usize::MAX || get32(b, off + 0xFF8) != SIGNATURE {
            return None;
        }
        if checksum(&b[off..off + SIZES[id]]) != get16(b, off + 0xFF6) {
            return None;
        }
        let c = get32(b, off + 0xFFC);
        if counter.is_some_and(|x| x != c) {
            return None;
        }
        counter = Some(c);
        sections[id] = off;
    }
    Some(Slot { sections, counter: counter? })
}

/// The slot the game loads.
fn current(b: &[u8]) -> Result<Slot, String> {
    if b.len() < SAVE_SIZE {
        return Err(super::NOT_A_SAVE.into());
    }
    match (slot(b, 0), slot(b, SLOT)) {
        (Some(a), Some(c)) => Ok(if (a.counter == u32::MAX && c.counter == 0) || (c.counter > a.counter && !(c.counter == u32::MAX && a.counter == 0)) { c } else { a }),
        (Some(a), None) => Ok(a),
        (None, Some(c)) => Ok(c),
        (None, None) => Err(super::NO_GAME_SAVED.into()),
    }
}

/// Where the party count sits in section 1 (the party follows it).
fn party_at(game: Game) -> usize {
    if matches!(game, Game::FireRed | Game::LeafGreen) { 0x34 } else { 0x234 }
}

/// FireRed and LeafGreen write 1 at 0xAC of section 0; the others don't.
fn matches_game(b: &[u8], s: &Slot, game: Game) -> bool {
    let frlg = get32(b, s.sections[0] + 0xAC) == 1;
    frlg == matches!(game, Game::FireRed | Game::LeafGreen)
}

pub fn decode(bytes: &[u8]) -> String {
    bytes.iter().take_while(|&&c| c != EOS).map(|&c| if CHARS3[c as usize] == '\0' { '?' } else { CHARS3[c as usize] }).collect()
}

pub fn encode(text: &str, len: usize) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(len);
    for c in text.chars() {
        let c = if c == '\'' { '’' } else { c };
        let code = CHARS3.iter().position(|&x| x == c && x != '\0').ok_or_else(|| super::bad_letter(c))?;
        out.push(code as u8);
    }
    if out.len() > len {
        return Err(format!("Names can be {len} letters at most."));
    }
    out.resize(len, EOS);
    Ok(out)
}

fn species_by_index(index: u16) -> Option<(u16, &'static Species3)> {
    GEN3.iter().enumerate().find(|(_, s)| s.index == index).map(|(i, s)| (i as u16 + 1, s))
}

fn species(dex: u16) -> Result<&'static Species3, String> {
    GEN3.get((dex as usize).wrapping_sub(1)).ok_or_else(|| "Pick a Pokémon from the list.".to_string())
}

/// Experience needed for `level` (gExperienceTables in pokeemerald).
pub fn exp_for(growth: u8, level: u8) -> u32 {
    let n = level as i64;
    if n <= 1 {
        return n as u32;
    }
    let cube = n * n * n;
    let v = match growth {
        0 => cube,
        1 => match n {
            ..=50 => (100 - n) * cube / 50,
            51..=68 => (150 - n) * cube / 100,
            69..=98 => ((1911 - 10 * n) / 3) * cube / 500,
            _ => (160 - n) * cube / 100,
        },
        2 => match n {
            ..=15 => ((n + 1) / 3 + 24) * cube / 50,
            16..=36 => (n + 14) * cube / 50,
            _ => ((n / 2) + 32) * cube / 50,
        },
        3 => (6 * cube) / 5 - 15 * n * n + 100 * n - 140,
        4 => (4 * cube) / 5,
        _ => (5 * cube) / 4,
    };
    v.max(0) as u32
}

fn pp_for(mv: u16, bonuses: u8, slot: usize) -> u8 {
    let base = PP3.get(mv as usize).copied().unwrap_or(0) as u32;
    let ups = ((bonuses >> (2 * slot)) & 3) as u32;
    (base + base * 20 * ups / 100) as u8
}

fn is_shiny(ot: u32, pid: u32) -> bool {
    ((ot & 0xFFFF) ^ (ot >> 16) ^ (pid & 0xFFFF) ^ (pid >> 16)) < 8
}

/// None = genderless; Some(true) = female.
fn female(sp: &Species3, pid: u32) -> Option<bool> {
    match sp.gender {
        255 => None,
        254 => Some(true),
        0 => Some(false),
        r => Some(((pid & 0xFF) as u8) < r),
    }
}

/// A personality value with this nature and shininess for trainer `ot`,
/// keeping the gender when the species has a choice.
fn find_pid(ot: u32, nature: u8, shiny: bool, sp: &Species3, want_female: Option<bool>, rng: &mut Rng) -> u32 {
    let x = (ot & 0xFFFF) ^ (ot >> 16);
    let ok = |pid: u32| pid % 25 == nature as u32 && (want_female.is_none() || female(sp, pid) == want_female || matches!(sp.gender, 0 | 254 | 255));
    loop {
        if shiny {
            let lo = rng.next() & 0xFFFF;
            for k in 0..8 {
                let pid = ((x ^ lo ^ k) << 16) | lo;
                if ok(pid) {
                    return pid;
                }
            }
        } else {
            let pid = rng.next();
            if ok(pid) && !is_shiny(ot, pid) {
                return pid;
            }
        }
    }
}

/// The four decrypted parts of a Pokémon, by kind: growth, moves, EVs, misc.
type Parts = [[u8; 12]; 4];

fn decrypt(m: &[u8]) -> Option<Parts> {
    let pid = get32(m, 0);
    let key = pid ^ get32(m, 4);
    let mut plain = [0u8; 48];
    for i in 0..12 {
        put32(&mut plain, i * 4, get32(m, 0x20 + i * 4) ^ key);
    }
    let sum = (0..24).fold(0u16, |s, i| s.wrapping_add(get16(&plain, i * 2)));
    if sum != get16(m, 0x1C) {
        return None;
    }
    let order = ORDER[(pid % 24) as usize];
    let mut parts = [[0u8; 12]; 4];
    for (kind, part) in parts.iter_mut().enumerate() {
        part.copy_from_slice(&plain[order[kind] * 12..order[kind] * 12 + 12]);
    }
    Some(parts)
}

fn encrypt(m: &mut [u8], parts: &Parts) {
    let pid = get32(m, 0);
    let key = pid ^ get32(m, 4);
    let order = ORDER[(pid % 24) as usize];
    let mut plain = [0u8; 48];
    for (kind, part) in parts.iter().enumerate() {
        plain[order[kind] * 12..order[kind] * 12 + 12].copy_from_slice(part);
    }
    let sum = (0..24).fold(0u16, |s, i| s.wrapping_add(get16(&plain, i * 2)));
    put16(m, 0x1C, sum);
    for i in 0..12 {
        put32(m, 0x20 + i * 4, get32(&plain, i * 4) ^ key);
    }
}

fn ivs_of(misc: &[u8; 12]) -> [u8; 6] {
    let v = get32(misc, 4);
    std::array::from_fn(|i| ((v >> (5 * i)) & 31) as u8)
}

fn stats(dex: u16, sp: &Species3, level: u8, ivs: [u8; 6], evs: [u8; 6], nature: u8) -> [u16; 6] {
    let l = level as u32;
    let calc = |i: usize| 2 * sp.base[i] as u32 + ivs[i] as u32 + evs[i] as u32 / 4;
    let up = (nature / 5) as usize + 1;
    let down = (nature % 5) as usize + 1;
    std::array::from_fn(|i| {
        if i == 0 {
            return if dex == SHEDINJA { 1 } else { (calc(0) * l / 100 + l + 10) as u16 };
        }
        let n = calc(i) * l / 100 + 5;
        (if up == down {
            n
        } else if i == up {
            n * 110 / 100
        } else if i == down {
            n * 90 / 100
        } else {
            n
        }) as u16
    })
}

/// The game's name for a species, as a nickname ("MR. MIME").
fn default_name(dex: u16) -> String {
    SPECIES_NAMES[dex as usize].to_uppercase().replace('’', "'")
}

fn view(slot: usize, m: &[u8]) -> Mon {
    let pid = get32(m, 0);
    let ot = get32(m, 4);
    let nickname = decode(&m[8..18]);
    let flags = m[0x13];
    let Some(parts) = decrypt(m).filter(|_| flags & 1 == 0) else {
        return Mon::broken(slot, "Bad Egg");
    };
    let [growth, attacks, evs, misc] = parts;
    let index = get16(&growth, 0);
    let egg = flags & 4 != 0 || index == SPECIES_EGG;
    let found = species_by_index(index);
    let (dex, sp) = match found {
        Some((d, s)) => (d, Some(s)),
        None => (0, None),
    };
    let level = m[0x54];
    let ivs = ivs_of(&misc);
    let bonuses = growth[8];
    let moves = (0..4)
        .filter_map(|i| {
            let id = get16(&attacks, i * 2);
            (id != 0).then(|| MoveView {
                id,
                name: MOVE_NAMES.get(id as usize).copied().unwrap_or("?").to_string(),
                pp: attacks[8 + i],
                max_pp: pp_for(id, bonuses, i),
            })
        })
        .collect();
    let stored = [get16(m, 0x58), get16(m, 0x5A), get16(m, 0x5C), get16(m, 0x5E), get16(m, 0x60), get16(m, 0x62)];
    let item = get16(&growth, 2);
    let ball = ball_of(&misc);
    Mon {
        slot,
        species: dex,
        species_name: if egg { "Egg".into() } else { SPECIES_NAMES.get(dex as usize).filter(|_| dex > 0).copied().unwrap_or("Unknown").into() },
        nickname,
        level,
        hp: get16(m, 0x56),
        egg,
        moves,
        stats: (0..6).map(|i| Stat { name: STATS[i], value: stored[i], iv: ivs[i], ev: evs[i] as u16, iv_fixed: false }).collect(),
        item: (item != 0).then_some(item),
        item_name: (item != 0).then(|| ITEMS3.iter().find(|(i, _)| *i == item).map(|(_, n)| n.to_string()).unwrap_or_else(|| format!("Item {item}"))),
        ball: (!egg).then_some(ball),
        ball_name: (!egg).then(|| ball_name(ball)),
        nature: Some(NATURES[(pid % 25) as usize].to_string()),
        shiny: Some(is_shiny(ot, pid)),
        gender: sp.and_then(|s| female(s, pid)).map(|f| if f { "Female" } else { "Male" }.to_string()),
        editable: !egg && sp.is_some(),
    }
}

pub fn read(game: Game, b: &[u8]) -> Result<Party, String> {
    let s = current(b)?;
    if !matches_game(b, &s, game) {
        return Err(super::OTHER_GAME.into());
    }
    let trainer = &b[s.sections[0]..];
    let sec1 = s.sections[1];
    let at = party_at(game);
    let count = b[sec1 + at] as usize;
    if count > 6 {
        return Err(super::NOT_A_SAVE.into());
    }
    let mons = (0..count).map(|i| view(i, &b[sec1 + at + 4 + i * MON..sec1 + at + 4 + (i + 1) * MON])).collect();
    Ok(Party { trainer: decode(&trainer[0..8]), trainer_id: get16(trainer, 0x0A), mons })
}

/// Applies `e` to one party Pokémon (100 bytes). Returns what changed.
fn apply(m: &mut [u8], e: &MonEdit, rng: &mut Rng) -> Result<Vec<String>, String> {
    if m[0x13] & 1 != 0 {
        return Err("That's a Bad Egg: its data is damaged, so Kakusei won't edit it.".into());
    }
    let mut parts = decrypt(m).ok_or("That Pokémon's data is damaged (its checksum is off), so Kakusei won't edit it.")?;
    let index = get16(&parts[0], 0);
    if m[0x13] & 4 != 0 || index == SPECIES_EGG || get32(&parts[3], 4) & (1 << 30) != 0 {
        return Err("That's an Egg. Hatch it first, then edit it.".into());
    }
    let (old_dex, old_sp) = species_by_index(index).ok_or("Kakusei doesn't know that Pokémon's species, so it won't edit it.")?;
    let mut said = Vec::new();
    let pid = get32(m, 0);
    let ot = get32(m, 4);

    let dex = e.species.unwrap_or(old_dex);
    let sp = species(dex)?;
    let level = e.level.unwrap_or(m[0x54]);
    if !(1..=100).contains(&level) {
        return Err("Levels go from 1 to 100.".into());
    }
    let nickname_was_default = super::same_name(&decode(&m[8..18]), &default_name(old_dex));

    if dex != old_dex {
        put16(&mut parts[0], 0, sp.index);
        said.push(format!("{} → {}", SPECIES_NAMES[old_dex as usize], SPECIES_NAMES[dex as usize]));
        if !sp.two_abilities {
            let v = get32(&parts[3], 4) & !(1 << 31);
            put32(&mut parts[3], 4, v);
        }
        if dex == MEW || dex == DEOXYS {
            // The "obedient" ribbon bit: without it these two disobey in battle.
            let v = get32(&parts[3], 8) | (1 << 31);
            put32(&mut parts[3], 8, v);
        }
    }
    if level != m[0x54] {
        said.push(format!("level {} → {level}", m[0x54]));
    }
    if dex != old_dex || level != m[0x54] || old_sp.growth != sp.growth {
        put32(&mut parts[0], 4, exp_for(sp.growth, level));
    }

    match e.nickname.as_deref().map(str::trim) {
        Some("") => m[8..18].copy_from_slice(&encode(&default_name(dex), 10)?),
        Some(n) => {
            let new = encode(n, 10)?;
            if new[..] != m[8..18] {
                said.push(format!("nickname {n}"));
            }
            m[8..18].copy_from_slice(&new);
        }
        None if nickname_was_default && dex != old_dex => m[8..18].copy_from_slice(&encode(&default_name(dex), 10)?),
        None => {}
    }

    if let Some(moves) = &e.moves {
        let moves = super::check_moves(moves, MOVE_NAMES.len() - 1)?;
        let mut bonuses = parts[0][8];
        for i in 0..4 {
            let new = moves.get(i).copied().unwrap_or(0);
            if get16(&parts[1], i * 2) != new {
                put16(&mut parts[1], i * 2, new);
                bonuses &= !(3 << (2 * i));
            }
        }
        parts[0][8] = bonuses;
        said.push(format!("moves {}", moves.iter().map(|&m| MOVE_NAMES[m as usize]).collect::<Vec<_>>().join(", ")));
    }

    if let Some(ivs) = &e.ivs {
        if ivs.len() != 6 || ivs.iter().any(|&v| v > 31) {
            return Err("IVs are 6 numbers from 0 to 31.".into());
        }
        let keep = get32(&parts[3], 4) & (3 << 30);
        let v = ivs.iter().enumerate().fold(keep, |acc, (i, &iv)| acc | ((iv as u32) << (5 * i)));
        put32(&mut parts[3], 4, v);
        said.push("IVs".into());
    }
    if let Some(evs) = &e.evs {
        if evs.len() != 6 || evs.iter().any(|&v| v > 255) {
            return Err("EVs are 6 numbers from 0 to 255.".into());
        }
        if evs.iter().map(|&v| v as u32).sum::<u32>() > 510 {
            return Err("EVs can add up to 510 at most.".into());
        }
        for (i, &v) in evs.iter().enumerate() {
            parts[2][i] = v as u8;
        }
        said.push("EVs".into());
    }
    if let Some(item) = e.item {
        if item != 0 && !super::holdable(item) {
            return Err("Pick a held item from the list.".into());
        }
        if item != get16(&parts[0], 2) {
            put16(&mut parts[0], 2, item);
            said.push(match ITEMS3.iter().find(|(i, _)| *i == item) {
                Some((_, n)) => format!("holds {n}"),
                None => "holds nothing".into(),
            });
        }
    }

    if let Some(ball) = e.ball {
        if !(1..=12).contains(&ball) {
            return Err("Pick a Poké Ball from the list.".into());
        }
        if ball != ball_of(&parts[3]) {
            let origin = get16(&parts[3], 2) & !(0xF << 11) | (ball as u16) << 11;
            put16(&mut parts[3], 2, origin);
            said.push(format!("in a {}", BALLS[ball as usize - 1]));
        }
    }

    // Nature and shininess both come from the personality value.
    let nature = e.nature.unwrap_or((pid % 25) as u8);
    if nature >= 25 {
        return Err("Pick a nature from the list.".into());
    }
    let shiny = e.shiny.unwrap_or(is_shiny(ot, pid));
    if nature as u32 != pid % 25 || shiny != is_shiny(ot, pid) {
        let new = find_pid(ot, nature, shiny, sp, female(old_sp, pid), rng);
        put32(m, 0, new);
        if nature as u32 != pid % 25 {
            said.push(format!("{} nature", NATURES[nature as usize]));
        }
        if shiny != is_shiny(ot, pid) {
            said.push(if shiny { "shiny".into() } else { "not shiny".into() });
        }
    }

    // Full PP, then the stats the game would work out, and a full heal.
    for i in 0..4 {
        let mv = get16(&parts[1], i * 2);
        parts[1][8 + i] = if mv == 0 { 0 } else { pp_for(mv, parts[0][8], i) };
    }
    let mut evs = [0u8; 6];
    evs.copy_from_slice(&parts[2][..6]);
    let st = stats(dex, sp, level, ivs_of(&parts[3]), evs, (get32(m, 0) % 25) as u8);
    put32(m, 0x50, 0);
    m[0x54] = level;
    put16(m, 0x56, st[0]);
    for (i, v) in st.iter().enumerate() {
        put16(m, 0x58 + i * 2, *v);
    }
    encrypt(m, &parts);
    Ok(said)
}

/// The moves a Pokémon of `dex` caught at `level` knows (GiveMonInitialMoveset).
fn moves_at(sp: &Species3, level: u8) -> Vec<u16> {
    let mut moves: Vec<u16> = Vec::new();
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

/// A new Pokémon for this trainer: met in a fateful encounter, in a Poké Ball.
fn fresh(game: Game, b: &[u8], s: &Slot, dex: u16, level: u8, language: u8, rng: &mut Rng) -> Result<[u8; MON], String> {
    let sp = species(dex)?;
    if !(1..=100).contains(&level) {
        return Err("Levels go from 1 to 100.".into());
    }
    let trainer = &b[s.sections[0]..s.sections[0] + 0x10];
    let ot = get32(trainer, 0x0A);
    let mut m = [0u8; MON];
    let nature = (rng.next() % 25) as u8;
    let pid = find_pid(ot, nature, false, sp, None, rng);
    put32(&mut m, 0, pid);
    put32(&mut m, 4, ot);
    m[8..18].copy_from_slice(&encode(&default_name(dex), 10)?);
    m[0x12] = language;
    m[0x13] = 0x02; // has a species
    m[0x14..0x1B].copy_from_slice(&trainer[0..7]);
    let mut parts: Parts = [[0; 12]; 4];
    put16(&mut parts[0], 0, sp.index);
    put32(&mut parts[0], 4, exp_for(sp.growth, level));
    parts[0][9] = sp.friendship;
    for (i, mv) in moves_at(sp, level).into_iter().enumerate() {
        put16(&mut parts[1], i * 2, mv);
    }
    let version: u16 = match game {
        Game::Sapphire => 1,
        Game::Ruby => 2,
        Game::Emerald => 3,
        Game::FireRed => 4,
        _ => 5,
    };
    parts[3][1] = 0xFF; // met location: fateful encounter
    put16(&mut parts[3], 2, level as u16 & 0x7F | version << 7 | 4 << 11 | ((trainer[8] as u16 & 1) << 15));
    let ability = if sp.two_abilities { pid & 1 } else { 0 };
    put32(&mut parts[3], 4, (0..6).fold(ability << 31, |acc, i| acc | (31 << (5 * i))));
    if dex == MEW || dex == DEOXYS {
        put32(&mut parts[3], 8, 1 << 31);
    }
    m[0x54] = level;
    m[0x55] = 0xFF; // no mail
    encrypt(&mut m, &parts);
    Ok(m)
}

fn write_back(b: &mut [u8], s: &Slot) {
    let off = s.sections[1];
    let sum = checksum(&b[off..off + SIZES[1]]);
    put16(b, off + 0xFF6, sum);
}

pub fn edit(game: Game, b: &mut [u8], slot: usize, e: &MonEdit, rng: &mut Rng) -> Result<(String, Vec<String>), String> {
    let s = current(b)?;
    if !matches_game(b, &s, game) {
        return Err(super::OTHER_GAME.into());
    }
    let at = s.sections[1] + party_at(game);
    let count = b[at] as usize;
    if slot >= count.min(6) {
        return Err("That Pokémon isn't in the party any more. Press Check again.".into());
    }
    let m = &mut b[at + 4 + slot * MON..at + 4 + (slot + 1) * MON];
    let name = decode(&m[8..18]);
    let said = apply(m, e, rng)?;
    write_back(b, &s);
    Ok((name, said))
}

pub fn add(game: Game, b: &mut [u8], e: &MonEdit, rng: &mut Rng) -> Result<(String, Vec<String>), String> {
    let s = current(b)?;
    if !matches_game(b, &s, game) {
        return Err(super::OTHER_GAME.into());
    }
    let at = s.sections[1] + party_at(game);
    let count = b[at] as usize;
    if count >= 6 {
        return Err("The party is full (6 Pokémon). Put one in the PC in the game first.".into());
    }
    let dex = e.species.ok_or("Pick which Pokémon to add.")?;
    let level = e.level.unwrap_or(5);
    let language = if count > 0 { b[at + 4 + 0x12] } else { 2 };
    let mut m = fresh(game, b, &s, dex, level, language, rng)?;
    let rest = MonEdit { species: None, level: None, ..e.clone() };
    apply(&mut m, &rest, rng)?;
    b[at + 4 + count * MON..at + 4 + (count + 1) * MON].copy_from_slice(&m);
    b[at] = count as u8 + 1;
    write_back(b, &s);
    let said = vec![format!("level {level}")];
    Ok((SPECIES_NAMES[dex as usize].to_string(), said))
}

/// A save with a trainer and an empty party, as a game would write it: an
/// older save in slot A, the current one in slot B with its sections rotated.
/// For tests and the browser preview's sample.
pub fn blank(game: Game, trainer: &str, ot: u32) -> Vec<u8> {
    let mut b = vec![0xFFu8; SAVE_SIZE];
    let frlg = matches!(game, Game::FireRed | Game::LeafGreen);
    for (base, counter, rot) in [(0, 4u32, 0usize), (SLOT, 5u32, 3usize)] {
        for i in 0..14 {
            let off = base + i * SECTION;
            let id = (i + rot) % 14;
            b[off..off + SECTION].fill(0);
            if id == 0 {
                b[off..off + 8].copy_from_slice(&encode(trainer, 8).unwrap_or_else(|_| vec![EOS; 8]));
                b[off + 8] = 1;
                put32(&mut b, off + 0x0A, ot);
                put32(&mut b, off + 0xAC, if frlg { 1 } else { 0xDEAD_BEEF });
            }
            put16(&mut b, off + 0xFF4, id as u16);
            put32(&mut b, off + 0xFF8, SIGNATURE);
            put32(&mut b, off + 0xFFC, counter);
            let sum = checksum(&b[off..off + SIZES[id]]);
            put16(&mut b, off + 0xFF6, sum);
        }
    }
    b
}

/// Checks that `b` is a save of `game` the editor can read.
pub fn check(game: Game, b: &[u8]) -> Result<(), String> {
    read(game, b).map(|_| ())
}

#[cfg(test)]
pub mod tests {
    use super::*;

    /// A save with a trainer and party, in slot B, sections rotated.
    pub fn sample(game: Game, party: &[(u16, u8)]) -> Vec<u8> {
        let mut b = blank(game, "MAY", 0x1234_5678);
        let mut rng = Rng(7);
        for &(dex, level) in party {
            add(game, &mut b, &MonEdit { species: Some(dex), level: Some(level), ..Default::default() }, &mut rng).unwrap();
        }
        b
    }

    #[test]
    fn experience_tables_match_the_game() {
        // gExperienceTables at level 100 and a few spot values.
        assert_eq!([0, 1, 2, 3, 4, 5].map(|g| exp_for(g, 100)), [1_000_000, 600_000, 1_640_000, 1_059_860, 800_000, 1_250_000]);
        assert_eq!([0, 1, 2, 3, 4, 5].map(|g| exp_for(g, 1)), [1; 6]);
        assert_eq!(exp_for(3, 2), 9);
        assert_eq!(exp_for(1, 60), 194_400); // (150 - 60) * 60³ / 100
        assert_eq!(exp_for(2, 10), 540); // (11/3 + 24) * 1000 / 50
    }

    #[test]
    fn stats_match_the_games_formula() {
        // Bulbasaur at level 50, 31 IVs, no EVs, Modest (+Sp. Atk −Atk).
        let sp = species(1).unwrap();
        let st = stats(1, sp, 50, [31; 6], [0; 6], 15);
        assert_eq!(st, [120, 62, 69, 65, 93, 85]);
        assert_eq!(stats(SHEDINJA, species(SHEDINJA).unwrap(), 50, [31; 6], [252; 6], 0)[0], 1);
    }

    #[test]
    fn text_round_trips() {
        assert_eq!(decode(&encode("Mr. Mime", 10).unwrap()), "Mr. Mime");
        assert_eq!(decode(&encode("FARFETCH'D", 10).unwrap()), "FARFETCH’D");
        assert_eq!(decode(&encode("Nidoran♀", 10).unwrap()), "Nidoran♀");
        assert!(encode("ELEVENCHARS", 10).is_err());
        assert!(encode("ピカ", 10).is_err());
    }

    #[test]
    fn reads_the_newer_slot_and_checks_the_game() {
        let b = sample(Game::Emerald, &[(258, 5), (25, 12)]);
        let p = read(Game::Emerald, &b).unwrap();
        assert_eq!(p.trainer, "MAY");
        assert_eq!(p.trainer_id, 0x5678);
        assert_eq!(p.mons.len(), 2);
        assert_eq!(p.mons[0].species_name, "Mudkip");
        assert_eq!(p.mons[0].nickname, "MUDKIP");
        assert_eq!(p.mons[0].moves.iter().map(|m| m.name.as_str()).collect::<Vec<_>>(), ["Tackle", "Growl"]);
        assert_eq!(p.mons[1].level, 12);
        assert_eq!(p.mons[1].hp, p.mons[1].stats[0].value);
        assert_eq!(read(Game::FireRed, &b).unwrap_err(), super::super::OTHER_GAME);
        let fr = sample(Game::FireRed, &[(4, 5)]);
        assert_eq!(read(Game::FireRed, &fr).unwrap().mons[0].species_name, "Charmander");
        assert!(read(Game::Emerald, &vec![0xFF; SAVE_SIZE]).unwrap_err().contains("no saved game"));
    }

    #[test]
    fn edits_keep_the_save_valid() {
        let mut b = sample(Game::Emerald, &[(258, 5), (25, 12)]);
        let mut rng = Rng(42);
        let e = MonEdit {
            species: Some(260),
            level: Some(50),
            moves: Some(vec![57, 89, 58]),
            ivs: Some(vec![31, 31, 31, 31, 31, 31]),
            evs: Some(vec![252, 252, 0, 0, 0, 6]),
            item: Some(200),
            nature: Some(3),
            shiny: Some(true),
            ..Default::default()
        };
        let (name, said) = edit(Game::Emerald, &mut b, 0, &e, &mut rng).unwrap();
        assert_eq!(name, "MUDKIP");
        assert!(said.contains(&"Mudkip → Swampert".to_string()), "{said:?}");
        let p = read(Game::Emerald, &b).unwrap();
        let m = &p.mons[0];
        assert_eq!((m.species_name.as_str(), m.nickname.as_str(), m.level), ("Swampert", "SWAMPERT", 50));
        assert_eq!(m.nature.as_deref(), Some("Adamant"));
        assert_eq!(m.shiny, Some(true));
        assert_eq!(m.item_name.as_deref(), Some("Leftovers"));
        assert_eq!(m.moves.iter().map(|m| (m.name.as_str(), m.pp)).collect::<Vec<_>>(), [("Surf", 15), ("Earthquake", 10), ("Ice Beam", 10)]);
        // Swampert 100/110/90/60/85/90, level 50, Adamant: +Atk −SpA.
        assert_eq!(m.stats.iter().map(|s| s.value).collect::<Vec<_>>(), [207, 178, 110, 80, 94, 111]);
        assert_eq!(m.hp, 207);
        // Exp matches Medium Slow at 50.
        let s = current(&b).unwrap();
        let raw = &b[s.sections[1] + 0x238..s.sections[1] + 0x238 + MON];
        let parts = decrypt(raw).unwrap();
        assert_eq!(get32(&parts[0], 4), exp_for(3, 50));
        // The other slot and the other party member weren't touched.
        assert_eq!(p.mons[1].species_name, "Pikachu");

        // Bad values are refused and leave the save alone.
        let before = b.clone();
        for bad in [
            MonEdit { level: Some(101), ..Default::default() },
            MonEdit { evs: Some(vec![255, 255, 255, 0, 0, 0]), ..Default::default() },
            MonEdit { moves: Some(vec![57, 57]), ..Default::default() },
            MonEdit { moves: Some(vec![]), ..Default::default() },
            MonEdit { nickname: Some("ピカチュウ".into()), ..Default::default() },
            MonEdit { item: Some(9999), ..Default::default() },
            MonEdit { species: Some(387), ..Default::default() },
        ] {
            assert!(edit(Game::Emerald, &mut b, 0, &bad, &mut rng).is_err(), "{bad:?}");
            assert_eq!(b, before);
        }
        assert!(edit(Game::Emerald, &mut b, 2, &MonEdit::default(), &mut rng).is_err());
    }

    #[test]
    fn nature_and_shiny_keep_the_gender() {
        let mut b = sample(Game::Emerald, &[(25, 12)]);
        let mut rng = Rng(9);
        let g = read(Game::Emerald, &b).unwrap().mons[0].gender.clone();
        for n in 0..25 {
            edit(Game::Emerald, &mut b, 0, &MonEdit { nature: Some(n), shiny: Some(n % 2 == 0), ..Default::default() }, &mut rng).unwrap();
            let m = &read(Game::Emerald, &b).unwrap().mons[0];
            assert_eq!(m.nature.as_deref(), Some(NATURES[n as usize]));
            assert_eq!(m.shiny, Some(n % 2 == 0));
            assert_eq!(m.gender, g);
        }
    }

    #[test]
    fn changes_the_poke_ball_and_nothing_else_in_the_origin() {
        let mut b = sample(Game::Emerald, &[(25, 12)]);
        let mut rng = Rng(5);
        let m = &read(Game::Emerald, &b).unwrap().mons[0];
        assert_eq!((m.ball, m.ball_name.as_deref()), (Some(4), Some("Poké Ball")));
        let s = current(&b).unwrap();
        let at = s.sections[1] + 0x238;
        let origin = |b: &[u8]| get16(&decrypt(&b[at..at + MON]).unwrap()[3], 2);
        let before = origin(&b);
        let (_, said) = edit(Game::Emerald, &mut b, 0, &MonEdit { ball: Some(11), ..Default::default() }, &mut rng).unwrap();
        assert_eq!(said, ["in a Luxury Ball"]);
        let m = &read(Game::Emerald, &b).unwrap().mons[0];
        assert_eq!((m.ball, m.ball_name.as_deref()), (Some(11), Some("Luxury Ball")));
        // Met level, game and the trainer's gender stay as they were.
        assert_eq!(origin(&b) & !(0xF << 11), before & !(0xF << 11));
        // The same ball again changes nothing; 0 and 13 aren't balls.
        let (_, said) = edit(Game::Emerald, &mut b, 0, &MonEdit { ball: Some(11), ..Default::default() }, &mut rng).unwrap();
        assert!(said.is_empty(), "{said:?}");
        let keep = b.clone();
        for bad in [0, 13] {
            assert!(edit(Game::Emerald, &mut b, 0, &MonEdit { ball: Some(bad), ..Default::default() }, &mut rng).unwrap_err().contains("Poké Ball"));
            assert_eq!(b, keep);
        }
        // A new Pokémon can come in any ball.
        add(Game::Emerald, &mut b, &MonEdit { species: Some(151), ball: Some(1), ..Default::default() }, &mut rng).unwrap();
        assert_eq!(read(Game::Emerald, &b).unwrap().mons[1].ball_name.as_deref(), Some("Master Ball"));
    }

    #[test]
    fn adds_to_the_party() {
        let mut b = sample(Game::LeafGreen, &[(1, 5)]);
        let mut rng = Rng(3);
        add(Game::LeafGreen, &mut b, &MonEdit { species: Some(151), level: Some(30), ..Default::default() }, &mut rng).unwrap();
        let p = read(Game::LeafGreen, &b).unwrap();
        assert_eq!(p.mons.len(), 2);
        let mew = &p.mons[1];
        assert_eq!((mew.species_name.as_str(), mew.level, mew.nickname.as_str()), ("Mew", 30, "MEW"));
        assert_eq!(mew.stats.iter().map(|s| s.iv).collect::<Vec<_>>(), [31; 6]);
        assert_eq!(mew.moves.len(), 4);
        assert_eq!(mew.shiny, Some(false));
        // Mew gets the bit that makes it obey, and the trainer's own id.
        let s = current(&b).unwrap();
        let raw = &b[s.sections[1] + 0x38 + MON..s.sections[1] + 0x38 + 2 * MON];
        assert_eq!(get32(raw, 4), 0x1234_5678);
        assert_eq!(get32(&decrypt(raw).unwrap()[3], 8) >> 31, 1);
        for _ in 0..4 {
            add(Game::LeafGreen, &mut b, &MonEdit { species: Some(25), ..Default::default() }, &mut rng).unwrap();
        }
        assert!(add(Game::LeafGreen, &mut b, &MonEdit { species: Some(25), ..Default::default() }, &mut rng).unwrap_err().contains("full"));
    }

    #[test]
    fn eggs_and_damaged_pokemon_are_left_alone() {
        let mut b = sample(Game::Ruby, &[(258, 5)]);
        let s = current(&b).unwrap();
        let at = s.sections[1] + 0x238;
        b[at + 4 + 0x30] ^= 0xFF; // corrupt the encrypted data
        write_back(&mut b, &s);
        let p = read(Game::Ruby, &b).unwrap();
        assert!(!p.mons[0].editable);
        assert!(edit(Game::Ruby, &mut b, 0, &MonEdit::default(), &mut Rng(1)).unwrap_err().contains("damaged"));
    }
}
