import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  adminUnlock,
  isDesktop,
  pokemonAdd,
  pokemonCatalog,
  pokemonEdit,
  pokemonExport,
  pokemonImport,
  pokemonSave,
  retroAddPatch,
  retroCheats,
  retroCreaturePicture,
  retroCreatures,
  retroPatches,
  retroSaveCreature,
  retroSetCheats,
  retroSetCreatures,
  retroSetPatches,
} from "../api";
import type {
  CheatInput,
  Creature,
  CreatureCatalog,
  Patch,
  PatchState,
  PokemonCatalog,
  PokemonEdit,
  PokemonMon,
  PokemonSave,
  RetroGame,
  RetroSystemView,
} from "../types";
import { errMsg } from "../format";
import { Modal } from "./Modal";

/** What the lock says in a copy built without the owner's admin password. */
export function NoAdminMode(props: { what: string }) {
  const what = props.what.charAt(0).toLowerCase() + props.what.slice(1);
  return (
    <div className="notice retro-lock">
      <p>
        Admin mode is off: this copy of Kakusei was built without the owner's admin password, so {what} can't be unlocked. It can't
        be set up on this PC: only Kakusei's owner can, in the copies they publish.
      </p>
    </div>
  );
}

/** Below a password box: who has the password, and that it can't be reset here. */
export function AdminHelp() {
  return (
    <p className="muted small-text">
      Only Kakusei's owner, and the people they give it to, know the admin password. Don't know it? Ask the owner: it can't be reset
      or changed on this PC.
    </p>
  );
}

/**
 * Asks for the owner's admin password (admin mode) before cheats, mods,
 * creatures or a save can be changed. In a copy without one, says so.
 */
export function AdminUnlock(props: { hasPassword: boolean; what: string; onUnlock: (pw: string) => void }) {
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  if (!props.hasPassword) return <NoAdminMode what={props.what} />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setChecking(true);
    try {
      await adminUnlock(pw);
      setError(null);
      props.onUnlock(pw);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setChecking(false);
      setPw("");
    }
  }

  return (
    <form className="retro-lock" onSubmit={submit}>
      <p className="muted small-text">{props.what} are locked with the owner's admin password (admin mode).</p>
      <div className="unlock-row">
        <input
          type="password"
          placeholder="Admin password"
          aria-label="Admin password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          autoComplete="current-password"
          disabled={checking}
          data-autofocus
        />
        <button className="btn primary" type="submit" disabled={checking || !pw}>
          {checking ? "Checking…" : "Unlock"}
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
      <p className="muted small-text">One unlock is enough for all of Kakusei until it locks again after 10 minutes without use.</p>
      <AdminHelp />
    </form>
  );
}

/** Where a patched game saves (the same name Kakusei's window uses). */
function patchedSaveName(gameId: string, names: string[]) {
  const file = gameId.split(/[\\/]/).pop() ?? gameId;
  const stem = file.includes(".") ? file.slice(0, file.lastIndexOf(".")) : file;
  const clean = [...names.join(" + ")]
    .map((c) => (/\p{Cc}/u.test(c) || '<>:"/\\|?*'.includes(c) ? "_" : c))
    .join("")
    .trim()
    .replace(/\.+$/, "");
  return `${stem} [${[...clean].slice(0, 60).join("")}].sav`;
}

const kb = (n: number) => (n < 1024 ? `${n} bytes` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/**
 * A game's mods: patch files (IPS, UPS, BPS) the user has, applied in order
 * when the game opens in Kakusei's window. Needs the admin password. Every
 * change is saved at once (and checked: the patches that are on have to fit
 * together).
 */
export function ModsDialog(props: {
  game: RetroGame;
  password: string;
  onClose: () => void;
  onChanged: () => void;
  notify: (m: string) => void;
}) {
  const { game, password } = props;
  const [list, setList] = useState<Patch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    retroPatches(password, game.id)
      .then(setList)
      .catch((e) => setError(errMsg(e)));
  }, [password, game.id]);

  async function run(job: () => Promise<Patch[] | null>, done?: (l: Patch[]) => string, shown?: Patch[]) {
    const before = list;
    // Show the change straight away; put the list back if it's refused.
    if (shown) setList(shown);
    setBusy(true);
    setError(null);
    try {
      const l = await job();
      if (l) {
        setList(l);
        props.onChanged();
        if (done) props.notify(done(l));
      }
    } catch (e) {
      if (shown) setList(before);
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const states = (l: Patch[]): PatchState[] => l.map((p) => ({ id: p.id, on: p.on }));
  const change = (next: PatchState[], done?: (l: Patch[]) => string) =>
    run(
      () => retroSetPatches(password, game.id, next),
      done,
      list ? next.map((st) => ({ ...list.find((p) => p.id === st.id)!, on: st.on })) : undefined,
    );
  const toggle = (l: Patch[], i: number, on: boolean) => change(states(l).map((p, j) => (j === i ? { ...p, on } : p)));
  const move = (l: Patch[], i: number, by: number) => {
    const next = states(l);
    const [p] = next.splice(i, 1);
    next.splice(i + by, 0, p);
    change(next);
  };
  const remove = (l: Patch[], i: number) =>
    change(
      states(l).filter((_, j) => j !== i),
      () => `Removed ${l[i].name} from ${game.title}. Your own copy of the patch file is still where it was.`,
    );
  const add = () =>
    run(
      () => retroAddPatch(password, game.id),
      (l) => `Added ${l[l.length - 1].name} to ${game.title}. It's on: it changes the game the next time it opens in Kakusei's window.`,
    );

  const on = list?.filter((p) => p.on) ?? [];

  return (
    <Modal
      title={`Mods for ${game.title}`}
      wide
      busy={busy}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={add} disabled={busy || list === null || list.length >= 10}>
            Add a patch file…
          </button>
          <button className="btn primary" onClick={props.onClose} disabled={busy}>
            Done
          </button>
        </>
      }
    >
      <p className="muted small-text">
        Patches you have (IPS, UPS or BPS files: a translation, a fix, new sprites, new Pokémon or Poké Balls in a ROM hack) change
        the game each time it opens in Kakusei's window. Your game file stays as it is, and Kakusei keeps its own copy of each patch.
        They go on top to bottom. Kakusei doesn't download patches: use ones you made or were given.
      </p>
      {list === null && !error && <p className="muted">Loading the mods…</p>}
      {list && list.length === 0 && <p className="muted">No patches yet.</p>}
      {list && list.length > 0 && (
        <ol className="patch-list">
          {list.map((p, i) => (
            <li key={p.id} aria-label={p.name}>
              <div>
                <strong>{p.name}</strong>
                <span className="sub">
                  {p.format} · {kb(p.sizeBytes)} ·{" "}
                  {p.checked ? "made for this game (checked)" : "IPS files don't say which game they're for"}
                </span>
              </div>
              <div className="patch-actions">
                <label className="cheat-on">
                  <input type="checkbox" checked={p.on} disabled={busy} onChange={(e) => toggle(list, i, e.target.checked)} /> On
                </label>
                <button className="btn small ghost" onClick={() => move(list, i, -1)} disabled={busy || i === 0} aria-label={`Move ${p.name} up`}>
                  ↑
                </button>
                <button
                  className="btn small ghost"
                  onClick={() => move(list, i, 1)}
                  disabled={busy || i === list.length - 1}
                  aria-label={`Move ${p.name} down`}
                >
                  ↓
                </button>
                <button className="btn small ghost" onClick={() => remove(list, i)} disabled={busy} aria-label={`Remove ${p.name}`}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      {on.length > 0 && (
        <p className="muted small-text">
          With {on.length === 1 ? "this patch" : "these patches"} on, the game saves to <code>{patchedSaveName(game.id, on.map((p) => p.name))}</code>{" "}
          next to it, so the save of the game without patches stays as it is.
          {game.pokemon && " The Party editor changes the save of the game without patches."}
        </p>
      )}
      {list && list.length >= 10 && <p className="muted small-text">A game can have up to 10 patches.</p>}
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}

const GB = "GameShark codes (8 characters, like 010F2CD0) or Game Genie codes (like 00A-17B-C49).";
const SEGA8 = "Game Genie codes (like 00A-8BF-E62) or Pro Action Replay codes (8 characters).";
const CHEAT_HELP: Partial<Record<string, string>> = {
  gameBoy: GB,
  gameBoyColor: GB,
  gameBoyAdvance: "GameShark / Action Replay codes (8 + 8 characters) or CodeBreaker codes (8 + 4). A code can take several lines.",
  nes: "Game Genie codes (6 or 8 letters, like SXIOPO) or raw codes (like 0075:09).",
  snes: "Game Genie codes (like DD62-6DAD) or Pro Action Replay codes (8 characters).",
  megaDrive: "Game Genie codes (like ATBT-AA3A) or Pro Action Replay codes (like FFFE10:0063).",
  masterSystem: SEGA8,
  gameGear: SEGA8,
};

/** A game's cheats: names, codes, on or off. Needs the admin password. */
export function CheatsDialog(props: {
  game: RetroGame;
  system: RetroSystemView;
  password: string;
  onClose: () => void;
  onSaved: () => void;
  notify: (m: string) => void;
}) {
  const { game, system, password } = props;
  const [rows, setRows] = useState<CheatInput[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    retroCheats(password, game.id)
      .then((list) => setRows(list.map((c) => ({ name: c.name, code: c.lines.join("\n"), on: c.on }))))
      .catch((e) => setError(errMsg(e)));
  }, [password, game.id]);

  const set = (i: number, patch: Partial<CheatInput>) => setRows((r) => r && r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function save() {
    if (!rows) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await retroSetCheats(password, game.id, rows);
      const on = saved.filter((c) => c.on).length;
      props.notify(
        saved.length
          ? `Saved ${saved.length} cheat${saved.length === 1 ? "" : "s"} for ${game.title} (${on} on). They work when you play it in Kakusei's window.`
          : `${game.title} has no cheats now.`,
      );
      props.onSaved();
      props.onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={`Cheats for ${game.title}`}
      wide
      busy={saving}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={saving}>
            Cancel
          </button>
          <button className="btn primary" onClick={save} disabled={saving || rows === null}>
            {saving ? "Saving…" : "Save cheats"}
          </button>
        </>
      }
    >
      <p className="muted small-text">
        {CHEAT_HELP[system.system] ?? "Codes for this system, one per line."} Cheats only work in Kakusei's window, not in other
        emulators. Turn one off to keep it for later.
      </p>
      {rows === null && !error && <p className="muted">Loading the cheats…</p>}
      {rows && rows.length === 0 && <p className="muted">No cheats yet.</p>}
      {rows && (
        <ul className="cheat-list">
          {rows.map((c, i) => (
            <li key={i} aria-label={`Cheat ${i + 1}`}>
              <div className="cheat-head">
                <input
                  className="cheat-name"
                  aria-label="Cheat name"
                  placeholder="Name (like Infinite health)"
                  value={c.name}
                  maxLength={60}
                  onChange={(e) => set(i, { name: e.target.value })}
                />
                <label className="cheat-on">
                  <input type="checkbox" checked={c.on} onChange={(e) => set(i, { on: e.target.checked })} /> On
                </label>
                <button className="btn small ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`Remove ${c.name || "this cheat"}`}>
                  Remove
                </button>
              </div>
              <textarea
                aria-label="Code"
                className="cheat-code"
                rows={Math.min(6, Math.max(2, c.code.split("\n").length))}
                placeholder="Code, one per line"
                spellCheck={false}
                value={c.code}
                onChange={(e) => set(i, { code: e.target.value })}
              />
            </li>
          ))}
        </ul>
      )}
      {rows && (
        <button className="btn small" onClick={() => setRows([...rows, { name: "", code: "", on: true }])} disabled={rows.length >= 100}>
          Add a cheat
        </button>
      )}
      {error && <p className="form-error">{error}</p>}
    </Modal>
  );
}

// ---------------------------------------------------------------- Pokémon

type Mode = { kind: "list" } | { kind: "edit"; slot: number } | { kind: "add" } | { kind: "unlock"; then: Mode | "import" };

interface Form {
  species: number;
  nickname: string;
  level: number;
  moves: number[];
  ivs: number[];
  evs: number[];
  item: number;
  nature: number;
  shiny: boolean;
  ball: number;
}

function formOf(m: PokemonMon, cat: PokemonCatalog): Form {
  const moves = m.moves.map((x) => x.id);
  return {
    species: m.species,
    nickname: m.nickname,
    level: m.level,
    moves: [...moves, 0, 0, 0, 0].slice(0, 4),
    ivs: m.stats.map((s) => s.iv),
    evs: m.stats.map((s) => s.ev),
    item: m.item ?? 0,
    nature: Math.max(0, cat.natures.findIndex((n) => n.name === m.nature)),
    shiny: !!m.shiny,
    ball: m.ball ?? 4,
  };
}

/** Only what changed, so the change log says what was done. */
function diff(f: Form, m: PokemonMon, cat: PokemonCatalog, nickTouched: boolean): PokemonEdit {
  const old = formOf(m, cat);
  const e: PokemonEdit = {};
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (f.species !== old.species) e.species = f.species;
  if (nickTouched && f.nickname.trim() !== m.nickname) e.nickname = f.nickname.trim();
  if (f.level !== old.level) e.level = f.level;
  const moves = f.moves.filter((x) => x);
  if (!same(moves, old.moves.filter((x) => x))) e.moves = moves;
  if (!same(f.ivs, old.ivs)) e.ivs = f.ivs;
  if (!same(f.evs, old.evs)) e.evs = f.evs;
  if (cat.generation === 3) {
    if (f.item !== old.item) e.item = f.item;
    if (f.nature !== old.nature) e.nature = f.nature;
    if (f.shiny !== old.shiny) e.shiny = f.shiny;
    if (f.ball !== old.ball) e.ball = f.ball;
  }
  return e;
}

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo);

function MonCard(props: { m: PokemonMon; onEdit: () => void; disabled: boolean }) {
  const { m } = props;
  return (
    <li className="mon" aria-label={m.nickname}>
      <div className="mon-head">
        <div>
          <strong>
            {m.nickname}
            {m.shiny && (
              <span className="mon-shiny" title="Shiny">
                {" "}★
              </span>
            )}
          </strong>
          <span className="sub">
            {m.nickname.toUpperCase() !== m.speciesName.toUpperCase() ? `${m.speciesName} · ` : ""}Lv. {m.level}
            {m.gender ? ` · ${m.gender === "Female" ? "♀" : "♂"}` : ""}
            {m.nature ? ` · ${m.nature}` : ""}
            {m.itemName ? ` · holds ${m.itemName}` : ""}
            {m.ballName ? ` · ${m.ballName}` : ""}
          </span>
        </div>
        <button className="btn small" onClick={props.onEdit} disabled={props.disabled || !m.editable} aria-label={`Edit ${m.nickname}`}>
          Edit
        </button>
      </div>
      {m.editable ? (
        <>
          <p className="mon-moves">{m.moves.map((x) => `${x.name} ${x.pp}/${x.maxPp}`).join(" · ")}</p>
          <table className="mon-stats">
            <tbody>
              <tr>
                {m.stats.map((s) => (
                  <th key={s.name}>{s.name}</th>
                ))}
              </tr>
              <tr>
                {m.stats.map((s) => (
                  <td key={s.name}>{s.value}</td>
                ))}
              </tr>
            </tbody>
          </table>
        </>
      ) : (
        <p className="muted small-text">{m.egg ? "An Egg: hatch it in the game first." : "Kakusei can't read this one, so it leaves it alone."}</p>
      )}
    </li>
  );
}

function EditForm(props: {
  cat: PokemonCatalog;
  mon: PokemonMon | null;
  working: boolean;
  onCancel: () => void;
  onSave: (e: PokemonEdit) => void;
}) {
  const { cat, mon } = props;
  const gen = cat.generation;
  const blank: Form = {
    species: 25,
    nickname: "",
    level: 5,
    moves: [0, 0, 0, 0],
    ivs: cat.stats.map(() => cat.maxIv),
    evs: cat.stats.map(() => 0),
    item: 0,
    nature: -1,
    shiny: false,
    ball: 4,
  };
  const [f, setF] = useState<Form>(mon ? formOf(mon, cat) : blank);
  const [nickTouched, setNickTouched] = useState(false);
  const set = (patch: Partial<Form>) => setF((x) => ({ ...x, ...patch }));
  const evTotal = f.evs.reduce((a, b) => a + b, 0);
  const edit = mon ? diff(f, mon, cat, nickTouched) : null;
  const nothing = edit !== null && Object.keys(edit).length === 0;
  const tooMany = cat.maxEvTotal !== null && evTotal > cat.maxEvTotal;
  const moves = useMemo(() => cat.moves, [cat]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (mon) {
      props.onSave(edit!);
      return;
    }
    const add: PokemonEdit = { species: f.species, level: f.level };
    if (f.nickname.trim()) add.nickname = f.nickname.trim();
    const mv = f.moves.filter((x) => x);
    if (mv.length) add.moves = mv;
    if (f.ivs.some((v) => v !== cat.maxIv)) add.ivs = f.ivs;
    if (f.evs.some((v) => v)) add.evs = f.evs;
    if (gen === 3) {
      if (f.item) add.item = f.item;
      if (f.nature >= 0) add.nature = f.nature;
      if (f.shiny) add.shiny = true;
      if (f.ball !== 4) add.ball = f.ball;
    }
    props.onSave(add);
  }

  return (
    <form className="mon-form" onSubmit={submit} aria-label={mon ? `Edit ${mon.nickname}` : "Add a Pokémon"}>
      <div className="mon-grid">
        <label>
          Pokémon
          <select aria-label="Pokémon" value={f.species} onChange={(e) => set({ species: Number(e.target.value) })} data-autofocus>
            {cat.species.map((s) => (
              <option key={s.id} value={s.id}>
                #{String(s.id).padStart(3, "0")} {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Nickname
          <input
            aria-label="Nickname"
            value={f.nickname}
            maxLength={10}
            placeholder="Its species name"
            onChange={(e) => {
              setNickTouched(true);
              set({ nickname: e.target.value });
            }}
          />
        </label>
        <label>
          Level
          <input type="number" aria-label="Level" min={1} max={100} value={f.level} onChange={(e) => set({ level: clamp(Number(e.target.value), 1, 100) })} />
        </label>
        {gen === 3 && (
          <>
            <label>
              Held item
              <select aria-label="Held item" value={f.item} onChange={(e) => set({ item: Number(e.target.value) })}>
                <option value={0}>Nothing</option>
                {cat.items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nature
              <select aria-label="Nature" value={f.nature} onChange={(e) => set({ nature: Number(e.target.value) })}>
                {!mon && <option value={-1}>Random</option>}
                {cat.natures.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Poké Ball
              <select aria-label="Poké Ball" value={f.ball} onChange={(e) => set({ ball: Number(e.target.value) })}>
                {cat.balls.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
                {!cat.balls.some((b) => b.id === f.ball) && <option value={f.ball}>{mon?.ballName ?? `Ball ${f.ball}`}</option>}
              </select>
            </label>
            <label className="mon-check">
              <input type="checkbox" checked={f.shiny} onChange={(e) => set({ shiny: e.target.checked })} /> Shiny
            </label>
          </>
        )}
      </div>

      <fieldset>
        <legend>Moves{!mon && <span className="muted small-text"> (leave empty for the moves it knows at that level)</span>}</legend>
        <div className="mon-moves-grid">
          {f.moves.map((mv, i) => (
            <select key={i} aria-label={`Move ${i + 1}`} value={mv} onChange={(e) => set({ moves: f.moves.map((x, j) => (j === i ? Number(e.target.value) : x)) })}>
              <option value={0}>—</option>
              {moves.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>
          {gen === 1 ? "DVs (0–15) and stat experience (0–65535)" : `IVs (0–31) and EVs (0–255, ${cat.maxEvTotal} in all)`}
        </legend>
        <table className="mon-stat-edit">
          <tbody>
            <tr>
              <th />
              {cat.stats.map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
            <tr>
              <th>{gen === 1 ? "DV" : "IV"}</th>
              {f.ivs.map((v, i) => (
                <td key={i}>
                  <input
                    type="number"
                    aria-label={`${cat.stats[i]} ${gen === 1 ? "DV" : "IV"}`}
                    min={0}
                    max={cat.maxIv}
                    value={gen === 1 && i === 0 ? ((f.ivs[1] & 1) << 3) | ((f.ivs[2] & 1) << 2) | ((f.ivs[3] & 1) << 1) | (f.ivs[4] & 1) : v}
                    disabled={gen === 1 && i === 0}
                    title={gen === 1 && i === 0 ? "Worked out from the other four" : undefined}
                    onChange={(e) => set({ ivs: f.ivs.map((x, j) => (j === i ? clamp(Number(e.target.value), 0, cat.maxIv) : x)) })}
                  />
                </td>
              ))}
            </tr>
            <tr>
              <th>{gen === 1 ? "Stat exp." : "EV"}</th>
              {f.evs.map((v, i) => (
                <td key={i}>
                  <input
                    type="number"
                    aria-label={`${cat.stats[i]} ${gen === 1 ? "stat experience" : "EV"}`}
                    min={0}
                    max={cat.maxEv}
                    value={v}
                    onChange={(e) => set({ evs: f.evs.map((x, j) => (j === i ? clamp(Number(e.target.value), 0, cat.maxEv) : x)) })}
                  />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        {cat.maxEvTotal !== null && (
          <p className={`small-text ${tooMany ? "form-error" : "muted"}`}>
            EVs: {evTotal} of {cat.maxEvTotal}
          </p>
        )}
      </fieldset>

      <p className="muted small-text">Saving works out its stats the way the game does and heals it.</p>
      <div className="row-actions">
        <button type="button" className="btn ghost" onClick={props.onCancel} disabled={props.working}>
          Back
        </button>
        <button className="btn primary" type="submit" disabled={props.working || nothing || tooMany || f.moves.every((x) => x === 0 && !!mon)}>
          {props.working ? "Saving…" : mon ? "Save changes" : "Add to party"}
        </button>
      </div>
    </form>
  );
}

/** A Pokémon game's party: read freely, changed with the admin password. */
export function PokemonDialog(props: {
  game: RetroGame;
  password: string | null;
  hasPassword: boolean;
  onUnlock: (pw: string) => void;
  onClose: () => void;
  onChanged: () => void;
  notify: (m: string) => void;
}) {
  const { game, password, notify } = props;
  const [save, setSave] = useState<PokemonSave | null>(null);
  const [cat, setCat] = useState<PokemonCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: "list" });
  const [working, setWorking] = useState(false);

  async function load() {
    setError(null);
    try {
      const [s, c] = await Promise.all([pokemonSave(game.id), pokemonCatalog(game.id)]);
      setSave(s);
      setCat(c);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id]);

  const locked = (next: Mode | "import") => {
    if (password) return false;
    setMode({ kind: "unlock", then: next });
    return true;
  };

  async function act<T>(f: () => Promise<T>, done: (v: T) => void) {
    setWorking(true);
    setError(null);
    try {
      done(await f());
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setWorking(false);
    }
  }

  const saveEdit = (slot: number | null, e: PokemonEdit) =>
    act(
      () => (slot === null ? pokemonAdd(password!, game.id, e) : pokemonEdit(password!, game.id, slot, e)),
      (s) => {
        const before = slot === null ? null : save?.party?.mons[slot];
        setSave(s);
        setMode({ kind: "list" });
        const mons = s.party?.mons ?? [];
        notify(
          slot === null
            ? `Added ${mons[mons.length - 1]?.speciesName ?? "it"} to the party. Undo it in Changes.`
            : `Changed ${before?.nickname ?? "it"}. Undo it in Changes.`,
        );
        props.onChanged();
      },
    );

  const doImport = (pw: string) =>
    act(
      () => pokemonImport(pw, game.id),
      (s) => {
        if (s) {
          setSave(s);
          notify("Imported the save. The one it replaced was kept: undo it in Changes.");
          props.onChanged();
        } else if (!isDesktop) {
          notify("In the browser preview there's no file picker. The desktop app opens Windows' own, for a .sav or .srm file.");
        }
      },
    );

  const doExport = () =>
    act(
      () => pokemonExport(game.id, game.title),
      (msg) => {
        if (msg) notify(msg);
        else if (!isDesktop) notify("In the browser preview there's no file picker. The desktop app asks where to save the copy.");
      },
    );

  const party = save?.party;
  const blocked = !!save?.busy || working;
  const title = save ? `${save.gameName}: your party` : `${game.title}: your party`;

  return (
    <Modal
      title={title}
      wide
      busy={working}
      onClose={props.onClose}
      footer={
        mode.kind === "list" ? (
          <>
            <button className="btn ghost" onClick={doExport} disabled={working || !save?.saveFound}>
              Export a copy…
            </button>
            <button className="btn ghost" onClick={() => !locked("import") && doImport(password!)} disabled={blocked || !save}>
              Import a save…
            </button>
            <button
              className="btn"
              onClick={() => !locked({ kind: "add" }) && setMode({ kind: "add" })}
              disabled={blocked || !party || party.mons.length >= 6}
              title={party && party.mons.length >= 6 ? "The party is full" : undefined}
            >
              Add a Pokémon
            </button>
            <button className="btn primary" onClick={props.onClose} disabled={working}>
              Done
            </button>
          </>
        ) : (
          <span />
        )
      }
    >
      {error && <p className="form-error">{error}</p>}
      {!save && !error && <p className="muted">Reading the save…</p>}
      {save?.busy && <p className="notice warning">{save.busy}</p>}

      {mode.kind === "unlock" && (
        <>
          <AdminUnlock
            hasPassword={props.hasPassword}
            what="Changes to saves"
            onUnlock={(pw) => {
              props.onUnlock(pw);
              if (mode.then === "import") {
                setMode({ kind: "list" });
                doImport(pw);
              } else setMode(mode.then);
            }}
          />
          <button className="btn ghost small" onClick={() => setMode({ kind: "list" })}>
            Back
          </button>
        </>
      )}

      {mode.kind === "list" && save && (
        <>
          {!save.saveFound && (
            <p className="muted">
              There's no save for {save.gameName} yet. Play it in Kakusei's window or mGBA and save in the game, then come back. Or import
              a save you already have.
            </p>
          )}
          {save.problem && <p className="notice warning">{save.problem}</p>}
          {party && (
            <>
              <p className="muted small-text">
                Trainer {party.trainer} · ID {String(party.trainerId).padStart(5, "0")} · {party.mons.length} of 6 in the party
              </p>
              <ul className="mon-list">
                {party.mons.map((m) => (
                  <MonCard
                    key={m.slot}
                    m={m}
                    disabled={blocked}
                    onEdit={() => !locked({ kind: "edit", slot: m.slot }) && setMode({ kind: "edit", slot: m.slot })}
                  />
                ))}
              </ul>
              <p className="muted small-text">
                Every change keeps a copy of the save from before it. Undo it in Changes (newest first) until the game saves again. Close
                the game first: it would save over the change.
              </p>
            </>
          )}
        </>
      )}

      {mode.kind === "edit" && cat && party?.mons[mode.slot] && (
        <EditForm
          key={`edit-${mode.slot}`}
          cat={cat}
          mon={party.mons[mode.slot]}
          working={working}
          onCancel={() => setMode({ kind: "list" })}
          onSave={(e) => saveEdit(mode.slot, e)}
        />
      )}
      {mode.kind === "add" && cat && (
        <EditForm key="add" cat={cat} mon={null} working={working} onCancel={() => setMode({ kind: "list" })} onSave={(e) => saveEdit(null, e)} />
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- Creature maker

/** Base stats in the game's own order. */
const CREATURE_STATS = ["HP", "Attack", "Defense", "Speed", "Sp. Atk", "Sp. Def"];
const MAX_CREATURES = 20;
const MAX_CREATURE_MOVES = 20;
const png = (b64: string) => `data:image/png;base64,${b64}`;
const nameOf = (l: { id: number; name: string }[], id: number) => l.find((x) => x.id === id)?.name ?? "?";

function typesOf(c: Creature, cat: CreatureCatalog) {
  const [a, b] = c.types;
  return a === b ? nameOf(cat.types, a) : `${nameOf(cat.types, a)}/${nameOf(cat.types, b)}`;
}

/** The pictures side by side, drawn pixel for pixel. */
function CreaturePics(props: { c: Pick<Creature, "front" | "back" | "name"> }) {
  const { c } = props;
  if (!c.front) return <div className="creature-pic empty" aria-hidden="true" />;
  return (
    <div className="creature-pics">
      <img className="creature-pic" src={png(c.front)} alt={`${c.name || "Creature"}, front`} width={64} height={64} />
      <img
        className={`creature-pic${c.back ? "" : " flipped"}`}
        src={png(c.back ?? c.front)}
        alt={`${c.name || "Creature"}, back${c.back ? "" : " (the front, flipped)"}`}
        width={64}
        height={64}
      />
    </div>
  );
}

function CreatureForm(props: {
  cat: CreatureCatalog;
  start: Creature;
  taken: number[];
  password: string;
  working: boolean;
  onCancel: () => void;
  onSave: (c: Creature) => void;
}) {
  const { cat } = props;
  const [c, setC] = useState<Creature>(props.start);
  const [picError, setPicError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const set = (patch: Partial<Creature>) => setC((x) => ({ ...x, ...patch }));
  const total = c.stats.reduce((a, b) => a + b, 0);
  const startFrom = cat.starts.find((s) => s.id === c.replaces);
  const replacedName = nameOf(cat.species, c.replaces);
  const noLevel1 = !c.moves.some((m) => m.level === 1);

  async function pick(side: "front" | "back") {
    setPicking(true);
    setPicError(null);
    try {
      const p = await retroCreaturePicture(props.password);
      if (p) set(side === "front" ? { front: p.png } : { back: p.png });
    } catch (e) {
      setPicError(errMsg(e));
    } finally {
      setPicking(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    props.onSave(c);
  }

  const busy = props.working || picking;
  return (
    <form className="mon-form creature-form" onSubmit={submit} aria-label={props.start.id ? `Edit ${props.start.name}` : "Make a creature"}>
      <div className="creature-top">
        <CreaturePics c={c} />
        <div className="mon-grid">
          <label>
            Name
            <input aria-label="Name" value={c.name} maxLength={10} placeholder="Up to 10 letters" onChange={(e) => set({ name: e.target.value })} data-autofocus />
          </label>
          <label>
            Takes the place of
            <select aria-label="Takes the place of" value={c.replaces} onChange={(e) => set({ replaces: Number(e.target.value) })}>
              {c.replaces === 0 && <option value={0}>Pick a Pokémon…</option>}
              {cat.species.map((s) => (
                <option key={s.id} value={s.id} disabled={props.taken.includes(s.id)}>
                  {s.name}
                  {props.taken.includes(s.id) ? " (taken)" : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="creature-start">
            <button
              type="button"
              className="btn small"
              disabled={!startFrom || busy}
              onClick={() => startFrom && set({ stats: [...startFrom.stats] as Creature["stats"], moves: startFrom.moves.map((m) => ({ ...m })) })}
            >
              {startFrom ? `Start from ${replacedName}` : "Start from it"}
            </button>
            <span className="muted small-text">Copies its base stats and moves</span>
          </div>
        </div>
      </div>

      <fieldset>
        <legend>Pictures <span className="muted small-text">(64×64 PNG, up to 15 colors plus a see-through background)</span></legend>
        <div className="row-actions start">
          <button type="button" className="btn small" onClick={() => pick("front")} disabled={busy}>
            {c.front ? "Change the front…" : "Pick the front…"}
          </button>
          <button type="button" className="btn small" onClick={() => pick("back")} disabled={busy}>
            {c.back ? "Change the back…" : "Pick a back…"}
          </button>
          {c.back && (
            <button type="button" className="btn small ghost" onClick={() => set({ back: null })} disabled={busy}>
              Use the front, flipped
            </button>
          )}
        </div>
        <p className="muted small-text">
          Draw your own, or use art you have permission to use. Without a see-through background, the top-left color is taken as the
          background. Shiny colors and the party icon are made from the front.
        </p>
        {picError && <p className="form-error">{picError}</p>}
      </fieldset>

      <fieldset>
        <legend>Types and abilities</legend>
        <div className="mon-grid">
          <label>
            Type
            <select aria-label="Type" value={c.types[0]} onChange={(e) => set({ types: [Number(e.target.value), c.types[0] === c.types[1] ? Number(e.target.value) : c.types[1]] })}>
              {cat.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Second type
            <select aria-label="Second type" value={c.types[1] === c.types[0] ? -1 : c.types[1]} onChange={(e) => set({ types: [c.types[0], Number(e.target.value) < 0 ? c.types[0] : Number(e.target.value)] })}>
              <option value={-1}>None</option>
              {cat.types
                .filter((t) => t.id !== c.types[0])
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          <span />
          <label>
            Ability
            <select aria-label="Ability" value={c.abilities[0]} onChange={(e) => set({ abilities: [Number(e.target.value), c.abilities[1]] })}>
              {cat.abilities.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Second ability
            <select aria-label="Second ability" value={c.abilities[1]} onChange={(e) => set({ abilities: [c.abilities[0], Number(e.target.value)] })}>
              <option value={0}>None</option>
              {cat.abilities.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Base stats <span className="muted small-text">(1–255 each · total {total})</span></legend>
        <table className="mon-stat-edit">
          <tbody>
            <tr>
              {CREATURE_STATS.map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
            <tr>
              {c.stats.map((v, i) => (
                <td key={i}>
                  <input
                    type="number"
                    aria-label={`Base ${CREATURE_STATS[i]}`}
                    min={1}
                    max={255}
                    value={v}
                    onChange={(e) => set({ stats: c.stats.map((x, j) => (j === i ? clamp(Number(e.target.value), 1, 255) : x)) as Creature["stats"] })}
                  />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </fieldset>

      <fieldset>
        <legend>Moves it learns <span className="muted small-text">({c.moves.length} of {MAX_CREATURE_MOVES})</span></legend>
        <ul className="creature-moves">
          {c.moves.map((m, i) => (
            <li key={i}>
              <label>
                Level
                <input
                  type="number"
                  aria-label={`Move ${i + 1} level`}
                  min={1}
                  max={100}
                  value={m.level}
                  onChange={(e) => set({ moves: c.moves.map((x, j) => (j === i ? { ...x, level: clamp(Number(e.target.value), 1, 100) } : x)) })}
                />
              </label>
              <select aria-label={`Move ${i + 1}`} value={m.move} onChange={(e) => set({ moves: c.moves.map((x, j) => (j === i ? { ...x, move: Number(e.target.value) } : x)) })}>
                {cat.moves.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn small ghost"
                onClick={() => set({ moves: c.moves.filter((_, j) => j !== i) })}
                disabled={busy || c.moves.length <= 1}
                aria-label={`Remove move ${i + 1}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn small"
          onClick={() => set({ moves: [...c.moves, { level: Math.min(100, (c.moves.at(-1)?.level ?? 0) + 5), move: 33 }] })}
          disabled={busy || c.moves.length >= MAX_CREATURE_MOVES}
        >
          Add a move
        </button>
        {noLevel1 && <p className="form-error small-text">Give it at least one move it knows from level 1.</p>}
      </fieldset>

      <p className="muted small-text">
        It keeps {c.replaces ? `${replacedName}'s` : "the species'"} growth rate, gender ratio, evolutions, cry and Pokédex entry, and the Party editor
        still shows the species' own name. Turning the creature off brings {c.replaces ? replacedName : "the species"} back: saves keep only its number.
      </p>
      <div className="row-actions">
        <button type="button" className="btn ghost" onClick={props.onCancel} disabled={busy}>
          Back
        </button>
        <button className="btn primary" type="submit" disabled={busy || !c.front || !c.replaces || !c.name.trim() || noLevel1}>
          {props.working ? "Saving…" : "Save creature"}
        </button>
      </div>
    </form>
  );
}

/**
 * The creature maker: the user's own creatures, each taking the place of a
 * species while it's on. Changed with the admin password.
 */
export function CreaturesDialog(props: {
  game: RetroGame;
  password: string;
  onClose: () => void;
  onChanged: () => void;
  notify: (m: string) => void;
}) {
  const { game, password } = props;
  const [list, setList] = useState<Creature[] | null>(null);
  const [cat, setCat] = useState<CreatureCatalog | null>(null);
  const [editing, setEditing] = useState<Creature | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    retroCreatures(password, game.id)
      .then((r) => {
        setList(r.creatures);
        setCat(r.catalog);
      })
      .catch((e) => setError(errMsg(e)));
  }, [password, game.id]);

  async function run(job: () => Promise<Creature[]>, done: (l: Creature[]) => string, shown?: Creature[]) {
    const before = list;
    if (shown) setList(shown);
    setBusy(true);
    setError(null);
    try {
      const l = await job();
      setList(l);
      setEditing(null);
      props.onChanged();
      props.notify(done(l));
    } catch (e) {
      if (shown) setList(before);
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const change = (next: Creature[], done: () => string) =>
    run(() => retroSetCreatures(password, game.id, next.map((c) => ({ id: c.id, on: c.on }))), done, next);
  const save = (c: Creature) =>
    run(
      () => retroSaveCreature(password, game.id, c),
      () =>
        `Saved ${c.name.trim()}. It takes the place of ${nameOf(cat!.species, c.replaces)} the next time ${game.title} opens in Kakusei's window${c.on ? "" : ", once it's on"}.`,
    );
  const blank = (): Creature => ({
    id: "",
    name: "",
    replaces: 0,
    types: [0, 0],
    stats: [50, 50, 50, 50, 50, 50],
    abilities: [cat?.abilities[0]?.id ?? 1, 0],
    moves: [{ level: 1, move: 33 }],
    front: "",
    back: null,
    on: true,
  });

  return (
    <Modal
      title={editing ? (editing.id ? `Edit ${editing.name}` : "Make a creature") : `Creatures for ${game.title}`}
      wide
      busy={busy}
      onClose={props.onClose}
      footer={
        editing ? undefined : (
          <>
            <button className="btn" onClick={() => setEditing(blank())} disabled={busy || !list || !cat || list.length >= MAX_CREATURES}>
              Make a creature…
            </button>
            <button className="btn primary" onClick={props.onClose} disabled={busy}>
              Done
            </button>
          </>
        )
      }
    >
      {editing && cat && list ? (
        <>
          <CreatureForm
            cat={cat}
            start={editing}
            taken={list.filter((o) => o.id !== editing.id).map((o) => o.replaces)}
            password={password}
            working={busy}
            onCancel={() => {
              setEditing(null);
              setError(null);
            }}
            onSave={save}
          />
          {error && <p className="form-error">{error}</p>}
        </>
      ) : (
        <>
          <p className="muted small-text">
            Make your own creatures from your own pictures. Each one takes the place of a Pokémon in this game, with its own name, types, base
            stats, abilities and moves, each time the game opens in Kakusei's window. Your game file stays as it is. They go on after any mods,
            and work with the English and European releases of Emerald, FireRed and LeafGreen.
          </p>
          {list === null && !error && <p className="muted">Loading the creatures…</p>}
          {list && list.length === 0 && <p className="muted">No creatures yet.</p>}
          {list && cat && list.length > 0 && (
            <ul className="creature-list">
              {list.map((c, i) => (
                <li key={c.id} aria-label={c.name}>
                  <CreaturePics c={c} />
                  <div className="creature-info">
                    <strong>{c.name}</strong>
                    <span className="sub">
                      Takes the place of {nameOf(cat.species, c.replaces)} · {typesOf(c, cat)} · base stat total {c.stats.reduce((a, b) => a + b, 0)}
                    </span>
                    <span className="sub">
                      {nameOf(cat.abilities, c.abilities[0])}
                      {c.abilities[1] ? ` or ${nameOf(cat.abilities, c.abilities[1])}` : ""} · {c.moves.length} {c.moves.length === 1 ? "move" : "moves"}
                    </span>
                    <div className="patch-actions">
                      <label className="cheat-on">
                        <input
                          type="checkbox"
                          checked={c.on}
                          disabled={busy}
                          onChange={(e) =>
                            change(
                              list.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)),
                              () =>
                                e.target.checked
                                  ? `${c.name} is on: it takes the place of ${nameOf(cat.species, c.replaces)} the next time ${game.title} opens.`
                                  : `${c.name} is off: ${nameOf(cat.species, c.replaces)} is back the next time ${game.title} opens.`,
                            )
                          }
                        />{" "}
                        On
                      </label>
                      <button className="btn small ghost" onClick={() => setEditing(structuredClone(c))} disabled={busy} aria-label={`Edit ${c.name}`}>
                        Edit
                      </button>
                      <button
                        className="btn small ghost"
                        onClick={() =>
                          change(
                            list.filter((_, j) => j !== i),
                            () => `Removed ${c.name} from ${game.title}. ${nameOf(cat.species, c.replaces)} is back the next time it opens.`,
                          )
                        }
                        disabled={busy}
                        aria-label={`Remove ${c.name}`}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {list && list.length >= MAX_CREATURES && <p className="muted small-text">A game can have up to {MAX_CREATURES} creatures.</p>}
          <p className="muted small-text">
            Kakusei ships no Pokémon pictures and downloads none. Pokémon is a trademark of Nintendo, Creatures Inc. and GAME FREAK inc.;
            Kakusei isn't made or endorsed by them.
          </p>
          {error && <p className="form-error">{error}</p>}
        </>
      )}
    </Modal>
  );
}
