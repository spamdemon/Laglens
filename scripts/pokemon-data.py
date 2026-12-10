#!/usr/bin/env python3
"""Builds crates/kakusei-core/src/retro/pokemon/data.rs, the tables the
Pokémon save editor needs: species (base stats, growth rate, learnsets),
moves (PP) and held items, for Red/Blue/Yellow and the Game Boy Advance games.

Numbers come from the pret disassemblies (github.com/pret/pokered and
github.com/pret/pokeemerald), which hold the exact values the games use.
English names come from PokeAPI's open data (github.com/PokeAPI/pokeapi,
data/v2/csv). Nothing here is downloaded at run time: run this by hand with
the three folders, and commit the result.

    python3 -I scripts/pokemon-data.py <pokered> <pokeemerald> <pokeapi-csv> > out.rs

<pokered> and <pokeemerald> are checkouts (or folders with the same file
layout); <pokeapi-csv> is PokeAPI's data/v2/csv folder.
"""

import csv
import os
import re
import sys


def read(*parts):
    with open(os.path.join(*parts), encoding="utf-8") as f:
        return f.read()


def english(path, key):
    out = {}
    with open(path, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["local_language_id"] == "9":
                out[int(row[key])] = row["name"]
    return out


def gen1(red):
    consts = re.findall(r"^\s*const (\w+)\s*;\s*\$([0-9A-F]+)", read(red, "constants/pokemon_constants.asm"), re.M)
    internal = {name: int(v, 16) for name, v in consts}
    dex_consts = re.findall(r"^\s*const (DEX_\w+)", read(red, "constants/pokedex_constants.asm"), re.M)
    dex_of = {name: i for i, name in enumerate(dex_consts)}  # const_def starts at 0 = NO_MON? checked below
    if dex_of.get("DEX_BULBASAUR") != 1:
        dex_of = {name: i + 1 for i, name in enumerate(dex_consts)}
    assert dex_of["DEX_BULBASAUR"] == 1 and dex_of["DEX_MEW"] == 151, "pokedex constants"

    order = re.findall(r"^\s*db (DEX_\w+|0)", read(red, "data/pokemon/dex_order.asm"), re.M)
    index_to_dex = {i + 1: (dex_of[d] if d != "0" else 0) for i, d in enumerate(order)}

    move_consts = re.findall(r"^\s*const (\w+)", read(red, "constants/move_constants.asm"), re.M)
    move_id = {name: i for i, name in enumerate(move_consts)}
    assert move_id["POUND"] == 1 and move_id["STRUGGLE"] == 165, "move constants"
    pp = {}
    for m in re.finditer(r"^\s*move (\w+),\s*\w+,\s*\d+,\s*\w+,\s*\d+,\s*(\d+)", read(red, "data/moves/moves.asm"), re.M):
        pp[move_id[m.group(1)]] = int(m.group(2))
    assert len(pp) == 165, len(pp)

    types = {}
    v = 0
    for line in read(red, "constants/type_constants.asm").splitlines():
        m = re.match(r"\s*const (\w+)", line)
        n = re.match(r"\s*const_next (\d+)", line)
        if m:
            types[m.group(1)] = v
            v += 1
        elif n:
            v = int(n.group(1))
    assert types["FIRE"] == 0x14 and types["PSYCHIC_TYPE"] == 0x18

    growth = {"GROWTH_MEDIUM_FAST": 0, "GROWTH_SLIGHTLY_FAST": 1, "GROWTH_SLIGHTLY_SLOW": 2, "GROWTH_MEDIUM_SLOW": 3, "GROWTH_FAST": 4, "GROWTH_SLOW": 5}
    species = {}
    for f in sorted(os.listdir(os.path.join(red, "data/pokemon/base_stats"))):
        t = read(red, "data/pokemon/base_stats", f)
        dex = dex_of[re.search(r"db (DEX_\w+)", t).group(1)]
        base = [int(x) for x in re.search(r"db\s+(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\s*\n\s*;\s*hp", t).groups()]
        t1, t2 = re.search(r"db (\w+), (\w+) ; type", t).groups()
        catch = int(re.search(r"db (\d+) ; catch rate", t).group(1))
        start = [move_id[x.strip()] for x in re.search(r"db ([\w, ]+) ; level 1 learnset", t).group(1).split(",")]
        g = growth[re.search(r"db (GROWTH_\w+) ; growth rate", t).group(1)]
        species[dex] = {"base": base, "types": [types[t1], types[t2]], "catch": catch, "start": start, "growth": g}
    assert len(species) == 151, len(species)

    # Learnsets, in internal-index order.
    evos = read(red, "data/pokemon/evos_moves.asm")
    labels = re.findall(r"^\s*dw (\w+)", evos.split("EvosMovesPointerTable:")[1].split("\n\n")[0], re.M)
    learn_by_label = {}
    for m in re.finditer(r"^(\w+EvosMoves):\n(.*?)(?=^\w+EvosMoves:|\Z)", evos, re.M | re.S):
        body = m.group(2)
        lines = [l.split(";")[0].strip() for l in body.splitlines()]
        lines = [l for l in lines if l.startswith("db")]
        i = lines.index("db 0")  # end of evolutions
        moves = []
        for l in lines[i + 1:]:
            if l == "db 0":
                break
            lvl, mv = [x.strip() for x in l[2:].split(",")]
            moves.append((int(lvl), move_id[mv]))
        learn_by_label[m.group(1)] = moves
    for i, label in enumerate(labels):
        dex = index_to_dex.get(i + 1, 0)
        if dex:
            species[dex]["learn"] = learn_by_label[label]
    for dex, s in species.items():
        s["index"] = next(i for i, d in index_to_dex.items() if d == dex)
        assert "learn" in s, dex
    assert species[1]["index"] == 0x99 and species[150]["index"] == 0x83, "internal indices"
    return species, pp


def gen3(em):
    sp_consts = dict((n, int(v)) for n, v in re.findall(r"#define SPECIES_(\w+) (\d+)\b", read(em, "include/constants/species.h")))
    dex_names = re.findall(r"^\s*NATIONAL_DEX_(\w+),", read(em, "include/constants/pokedex.h"), re.M)
    national = {name: i for i, name in enumerate(dex_names)}  # NATIONAL_DEX_NONE is 0
    assert national["BULBASAUR"] == 1 and national["DEOXYS"] == 386

    moves_h = dict((n, int(v)) for n, v in re.findall(r"#define MOVE_(\w+) (\d+)\b", read(em, "include/constants/moves.h")))
    pp = {}
    for m in re.finditer(r"\[MOVE_(\w+)\]\s*=\s*\{(.*?)\n    \}", read(em, "src/data/battle_moves.h"), re.S):
        p = re.search(r"\.pp = (\d+)", m.group(2))
        if p and m.group(1) in moves_h:
            pp[moves_h[m.group(1)]] = int(p.group(1))
    pp.pop(0, None)
    assert len(pp) == 354, len(pp)

    growth = {"GROWTH_MEDIUM_FAST": 0, "GROWTH_ERRATIC": 1, "GROWTH_FLUCTUATING": 2, "GROWTH_MEDIUM_SLOW": 3, "GROWTH_FAST": 4, "GROWTH_SLOW": 5}
    info = read(em, "src/data/pokemon/species_info.h")
    species = {}
    for m in re.finditer(r"\[SPECIES_(\w+)\]\s*=\s*\n\s*\{(.*?)\n    \}", info, re.S):
        name, body = m.group(1), m.group(2)
        if name not in national:
            continue
        get = lambda k: re.search(r"\." + k + r"\s*=\s*([^,\n]+),", body).group(1).strip()
        base = [int(get(k)) for k in ("baseHP", "baseAttack", "baseDefense", "baseSpeed", "baseSpAttack", "baseSpDefense")]
        g = get("genderRatio")
        pf = re.match(r"PERCENT_FEMALE\(([\d.]+)\)", g)
        gender = {"MON_MALE": 0, "MON_FEMALE": 254, "MON_GENDERLESS": 255}.get(g) if not pf else min(254, int(float(pf.group(1)) * 255 / 100))
        f = get("friendship")
        friendship = 70 if f == "STANDARD_FRIENDSHIP" else int(f)
        abilities = re.search(r"\.abilities = \{ABILITY_(\w+), ABILITY_(\w+)\}", body)
        two = abilities.group(2) != "NONE"
        species[national[name]] = {"index": sp_consts[name], "base": base, "growth": growth[get("growthRate")], "gender": gender, "friendship": friendship, "two": two, "name": name}
    assert len(species) == 386, len(species)
    assert species[252]["index"] == 277 and species[386]["index"] == 410
    assert not species[1]["two"] and species[25]["two"] is False and species[54]["two"]  # Psyduck: Damp, Cloud Nine

    sets = {}
    for m in re.finditer(r"static const u16 (\w+)\[\] = \{(.*?)\};", read(em, "src/data/pokemon/level_up_learnsets.h"), re.S):
        sets[m.group(1)] = [(int(l), moves_h[mv]) for l, mv in re.findall(r"LEVEL_UP_MOVE\(\s*(\d+), MOVE_(\w+)\)", m.group(2))]
    ptrs = dict(re.findall(r"\[SPECIES_(\w+)\] = (\w+),", read(em, "src/data/pokemon/level_up_learnset_pointers.h")))
    for dex, s in species.items():
        s["learn"] = sets[ptrs[s["name"]]]
    # An enum starting at ITEM_NONE = 0.
    enum = re.findall(r"^\s*ITEM_(\w+),", read(em, "include/constants/items.h"), re.M)
    assert enum[0] == "NONE" and enum.index("MASTER_BALL") == 1, enum[:3]
    items = {i: n for i, n in enumerate(enum)}
    return species, pp, items


def title(s):
    return s


def main():
    red, em, api = sys.argv[1:4]
    s1, pp1 = gen1(red)
    s3, pp3, items3 = gen3(em)
    chars1, chars3 = charmaps(red, em)
    species_names = english(os.path.join(api, "pokemon_species_names.csv"), "pokemon_species_id")
    move_names = english(os.path.join(api, "move_names.csv"), "move_id")
    item_names = english(os.path.join(api, "item_names.csv"), "item_id")
    gen3_items = {}
    with open(os.path.join(api, "item_game_indices.csv"), encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["generation_id"] == "3":
                idx = int(row["game_index"])
                if idx in items3 and int(row["item_id"]) in item_names:
                    gen3_items[idx] = item_names[int(row["item_id"])]
    # Spot checks: the two sources agree on the numbering.
    assert gen3_items[1] == "Master Ball" and gen3_items[68] == "Rare Candy" and gen3_items[200] == "Leftovers", (gen3_items.get(1), gen3_items.get(68), gen3_items.get(200))
    assert move_names[1] == "Pound" and move_names[354] == "Psycho Boost"
    assert species_names[25] == "Pikachu" and species_names[386] == "Deoxys"

    w = sys.stdout.write
    w("// Generated by scripts/pokemon-data.py from the pret disassemblies (numbers)\n")
    w("// and PokeAPI's open data (English names). Don't edit by hand.\n\n")
    w("use super::{Species1, Species3};\n\n")
    w("/// English species names by national Pokédex number (0 is unused).\n")
    w("pub static SPECIES_NAMES: [&str; 387] = [\"\"")
    for d in range(1, 387):
        w(", %s" % rust_str(species_names[d]))
    w("];\n\n")
    w("/// English move names by move id (0 is unused).\n")
    w("pub static MOVE_NAMES: [&str; 355] = [\"\"")
    for m in range(1, 355):
        w(", %s" % rust_str(move_names[m]))
    w("];\n\n")
    w("/// Base PP by move id, Red/Blue/Yellow (0 is unused).\n")
    w("pub static PP1: [u8; 166] = [0%s];\n\n" % "".join(", %d" % pp1[m] for m in range(1, 166)))
    w("/// Base PP by move id, Game Boy Advance games (0 is unused).\n")
    w("pub static PP3: [u8; 355] = [0%s];\n\n" % "".join(", %d" % pp3[m] for m in range(1, 355)))
    w("/// Held items of the Game Boy Advance games: (item id in the game, English name).\n")
    w("pub static ITEMS3: &[(u16, &str)] = &[\n")
    for i in sorted(gen3_items):
        w("    (%d, %s),\n" % (i, rust_str(gen3_items[i])))
    w("];\n\n")
    w("/// Characters of Red/Blue/Yellow's text by code (NUL = not a letter Kakusei shows).\n")
    w("pub static CHARS1: [char; 256] = [%s];\n\n" % ", ".join(rust_char(c) for c in chars1))
    w("/// Characters of the Game Boy Advance games' text by code (NUL = not a letter Kakusei shows).\n")
    w("pub static CHARS3: [char; 256] = [%s];\n\n" % ", ".join(rust_char(c) for c in chars3))
    w("/// Red/Blue/Yellow species by national Pokédex number (index 0 is Bulbasaur).\n")
    w("pub static GEN1: [Species1; 151] = [\n")
    for d in range(1, 152):
        s = s1[d]
        w("    Species1 { index: 0x%02X, base: %s, types: %s, catch_rate: %d, growth: %d, start: %s, learn: &%s },\n" % (
            s["index"], s["base"], s["types"], s["catch"], s["growth"], s["start"], "[" + ", ".join("(%d, %d)" % x for x in s["learn"]) + "]"))
    w("];\n\n")
    w("/// Game Boy Advance species by national Pokédex number (index 0 is Bulbasaur).\n")
    w("pub static GEN3: [Species3; 386] = [\n")
    for d in range(1, 387):
        s = s3[d]
        w("    Species3 { index: %d, base: %s, growth: %d, gender: %d, friendship: %d, two_abilities: %s, learn: &%s },\n" % (
            s["index"], s["base"], s["growth"], s["gender"], s["friendship"], "true" if s["two"] else "false", "[" + ", ".join("(%d, %d)" % x for x in s["learn"]) + "]"))
    w("];\n")


def charmaps(red, em):
    """Character tables: the first Latin character each code stands for."""
    def table(pairs, keep):
        t = ["\\0"] * 256
        for c, v in pairs:
            v = int(v, 16)
            if keep(c, v) and t[v] == "\\0":
                t[v] = c
        return t
    latin = lambda c: ord(c) < 0x2000 or c in "‘’“”…♂♀×"
    r = re.findall(r'charmap "(.)",\s*\$([0-9a-fA-F]{2})', read(red, "constants/charmap.asm"))
    # 0x50 ends a name; below 0x70 are control codes and tiles.
    t1 = table(r, lambda c, v: v >= 0x70 and v != 0x50 and latin(c) and c not in "┌─┐│└┘▲▷▶▼")
    e = re.findall(r"^'(.)'\s*=\s*([0-9A-F]{2})\s*$", read(em, "charmap.txt"), re.M)
    # 0xFF ends a name.
    t3 = table(e, lambda c, v: v != 0xFF and latin(c) and c != "▶")
    assert t1[0x80] == "A" and t1[0xF6] == "0" and t1[0x7F] == " " and t1[0xEF] == "♂"
    assert t3[0xBB] == "A" and t3[0xA1] == "0" and t3[0x00] == " " and t3[0xB5] == "♂" and t3[0xF4] == "ä"
    return t1, t3


def rust_char(c):
    if c == "\\0":
        return "'\\0'"
    return "'" + c.replace("\\", "\\\\").replace("'", "\\'") + "'"


def rust_str(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


if __name__ == "__main__":
    main()
