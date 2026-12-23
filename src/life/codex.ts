// Kakusei Life: the Codex. Everything in the game, written up and searchable:
// worlds and their power, peoples, every skill with its uses and catch,
// fusions, runes, places, champions, ranks, the body and titles. Hidden books
// stay a question mark until you find them.
import { RARITY_NAME, type Life, type Rarity, type WorldId } from "./core.ts";
import { ABILITIES, abilityDef, EVOLUTIONS, fuseLevel, KIND_NAME, RECIPES, RUNES, SOURCE_NAME } from "./skills.ts";
import { CONDITIONS, KIND_NAME as WOUND_NAME } from "./body.ts";
import { ALL_CHAMPIONS, ceiling, RANKS, rankOf, SCALE } from "./universe.ts";
import { bloodOf } from "./races.ts";
import { booksOf, PLACES, SERVICE_NAME } from "./places.ts";
import { TITLES } from "./systems.ts";
import { WORLDS } from "./worlds/index.ts";

export type CodexCat = "Worlds" | "Peoples" | "Skills" | "Fusions" | "Runes" | "Places" | "Books" | "Champions" | "Ranks" | "Body" | "Titles";
export const CODEX_CATS: CodexCat[] = ["Worlds", "Peoples", "Skills", "Fusions", "Runes", "Places", "Books", "Champions", "Ranks", "Body", "Titles"];

export interface CodexEntry {
  id: string;
  cat: CodexCat;
  title: string;
  sub?: string;
  rarity?: Rarity;
  body: string[];
  /** You have it, or have been there. */
  known?: boolean;
  /** Not found yet: shown as a question mark. */
  secret?: boolean;
}

let base: CodexEntry[] | undefined;

function build(): CodexEntry[] {
  const out: CodexEntry[] = [];
  for (const w of WORLDS) {
    const c = ceiling(w.id);
    out.push({
      id: `world:${w.id}`,
      cat: "Worlds",
      title: w.name,
      sub: `${w.energy.name} · ${w.genre}`,
      body: [
        w.blurb,
        `${w.energy.name}: ${w.energy.blurb}`,
        `Ranks, weakest to strongest: ${w.tiers.join(", ")}${w.divine ? `, then ${w.divine}` : ""}.`,
        `On the one ladder: this world's scale is ×${SCALE[w.id]}. Its strongest reach ${rankOf(c.top).name}; its gods, ${rankOf(c.divine).name}.`,
        `How it hurts and heals: ${w.body.rule}`,
      ],
    });
    for (const r of w.races) {
      const blood = bloodOf(w.id, r.id);
      const gift = abilityDef(blood.gift);
      out.push({
        id: `race:${w.id}/${r.id}`,
        cat: "Peoples",
        title: r.name === "Human" ? `Human (${w.name})` : r.name,
        sub: `${w.name} · lives about ${r.lifespan} years`,
        body: [
          r.blurb || "Ordinary people, and the most adaptable.",
          gift ? `Born with ${gift.name}: ${gift.combat} ${gift.life}` : "",
          `Race training: ${blood.train}`,
          blood.awaken ? `Wakes into ${abilityDef(blood.awaken.into)?.name} at level 10 (${blood.awaken.needs}).` : "",
          "A child of two peoples is a hybrid: both gifts, plus Hybrid Vigor; parents from two worlds add Twin Currents.",
        ].filter(Boolean),
      });
    }
  }
  for (const d of ABILITIES) {
    out.push({
      id: `skill:${d.id}`,
      cat: "Skills",
      title: d.name,
      sub: `${RARITY_NAME[d.rarity]} ${KIND_NAME[d.kind].toLowerCase()}`,
      rarity: d.rarity,
      body: [
        d.blurb,
        `In a fight: ${d.combat}`,
        `In life: ${d.life}`,
        `Catch: ${d.limit}`,
        d.cost?.stamina ? `Costs ${d.cost.stamina} stamina a fight.` : "",
        d.cost?.life ? `Costs about ${d.cost.life} years of life each fight.` : "",
        `Comes from: ${d.from.map((f) => SOURCE_NAME[f]).join("; ")}.`,
        d.train ? `Practise: ${d.train}` : "",
        d.inherit ? "Children are born with it." : d.kind === "race" || d.kind === "blessing" ? "Stays with this life only." : "The soul can carry it into the next life.",
      ].filter(Boolean),
    });
  }
  for (const r of RECIPES) {
    const a = abilityDef(r.a)!;
    const b = abilityDef(r.b)!;
    const into = abilityDef(r.into)!;
    out.push({
      id: `fuse:${r.a}+${r.b}`,
      cat: "Fusions",
      title: `${a.name} + ${b.name} → ${into.name}`,
      sub: RARITY_NAME[into.rarity],
      rarity: into.rarity,
      body: [`Both at level ${fuseLevel(r.into)} or more. Both are used up; it can fail and cost a level of each.`, `${into.name}: ${into.blurb}`],
    });
  }
  for (const e of EVOLUTIONS) {
    const into = abilityDef(e.into)!;
    out.push({ id: `evolve:${e.from}`, cat: "Fusions", title: `${abilityDef(e.from)!.name} ⇒ ${into.name}`, sub: "Evolution", rarity: into.rarity, body: [`At level 10, with: ${e.needs}.`, `${into.name}: ${into.blurb}`] });
  }
  for (const r of RUNES)
    out.push({
      id: `rune:${r.id}`,
      cat: "Runes",
      title: r.name,
      sub: `${RARITY_NAME[r.rarity]} rune${r.weapon ? " (weapons only)" : ""}`,
      rarity: r.rarity,
      body: [`In a fight: ${r.combat}`, `In life: ${r.life}`, `Catch: ${r.limit}`, "Engraved by an engraver for a fee, or by your own hand with Rune Carver and its pattern book."],
    });
  for (const w of WORLDS)
    for (const p of PLACES[w.id])
      out.push({
        id: `place:${w.id}:${p.id}`,
        cat: "Places",
        title: p.name,
        sub: `${w.name}${p.hidden ? " · hidden" : ""}`,
        body: [p.blurb, `Here: ${p.services.map((s) => SERVICE_NAME[s]).join(", ")}.`, p.hidden ? "Found by searching libraries, or open to anyone at rank 6." : ""].filter(Boolean),
      });
  for (const w of WORLDS)
    for (const b of booksOf(w)) {
      if (b.kind !== "hidden") continue;
      const d = abilityDef(b.gives)!;
      out.push({ id: `book:${b.id}`, cat: "Books", title: b.title, sub: `${w.name} · ${RARITY_NAME[b.rarity]}`, rarity: b.rarity, body: [`A hidden book. It teaches ${d.name}: ${d.blurb}`] });
    }
  for (const ch of ALL_CHAMPIONS()) {
    const w = WORLDS.find((x) => x.id === ch.id.split("-")[0])!;
    out.push({
      id: `champ:${ch.id}`,
      cat: "Champions",
      title: ch.name,
      sub: `${ch.title} · ${w.name} · rank ${rankOf(ch.power).name}`,
      body: [ch.blurb, `Universal power ${ch.power.toLocaleString("en")}.`, `Skills: ${ch.abilities.map((a) => abilityDef(a)?.name).join(", ")}.`, "Met as an echo at the Crossroads."],
    });
  }
  for (const r of RANKS) out.push({ id: `rank:${r.id}`, cat: "Ranks", title: `Rank ${r.name}`, sub: `from ${r.at.toLocaleString("en")} universal power`, body: [r.blurb] });
  out.push({
    id: "rank:how",
    cat: "Ranks",
    title: "How the one ladder works",
    body: [
      "Every world rates power its own way. Universal power is your rating in your world times that world's scale, times your soul's weight from past lives.",
      `World scales: ${(Object.keys(SCALE) as WorldId[]).map((w) => `${WORLDS.find((x) => x.id === w)!.name} ×${SCALE[w]}`).join(", ")}.`,
      "Fights at home use your world's ladder; fights at the Crossroads use the one ladder.",
    ],
  });
  for (const [k, n] of Object.entries(WOUND_NAME)) out.push({ id: `wound:${k}`, cat: "Body", title: n, sub: "Wound", body: [woundText(k)] });
  for (const [k, c] of Object.entries(CONDITIONS)) out.push({ id: `cond:${k}`, cat: "Body", title: c.name, sub: "Condition", body: [c.blurb, `Cure: ${c.cure}`] });
  out.push({
    id: "body:stamina",
    cat: "Body",
    title: "Stamina",
    sub: "In fights",
    body: ["Every round costs stamina; big techniques cost more. Out of breath, you hit softer and dodge worse.", "Body, Breathing and skills like Deep Well or Bottomless Lungs raise it."],
  });
  for (const t of TITLES) out.push({ id: `title:${t.id}`, cat: "Titles", title: `«${t.name}»`, body: [t.blurb] });
  return out;
}

function woundText(k: string): string {
  const t: Record<string, string> = {
    bruise: "Gone by the end of the year.",
    strain: "A pulled muscle or a torn tendon: a year or two.",
    cut: "Heals in a year or two; deep ones bleed.",
    burn: "Slow to heal and can scar.",
    fracture: "A broken bone: one to three years.",
    deep: "A deep wound: up to four years, and it can scar.",
    lost: "A lost arm, leg or eye: permanent, unless something regrows it.",
    scar: "Healed. Only a mark now.",
  };
  return `${t[k] ?? ""} Wounds to arms weaken your blows, to legs your footwork, to the chest your health.`;
}

/** The Codex as this life sees it: what's yours marked, and hidden books hidden until found. */
export function codex(l?: Life | null): CodexEntry[] {
  base ??= build();
  if (!l) return base.map((e) => (e.cat === "Books" ? secret(e) : e));
  const owned = new Set(l.abilities?.map((a) => a.id) ?? []);
  const found = new Set(l.found ?? []);
  return base.map((e) => {
    if (e.cat === "Books") return found.has(e.id.slice(5)) ? { ...e, known: true } : secret(e);
    if (e.cat === "Skills") return owned.has(e.id.slice(6)) ? { ...e, known: true } : e;
    if (e.cat === "Places") return e.id === `place:${l.world}:${l.place}` ? { ...e, known: true } : e;
    if (e.cat === "Titles") return l.titles?.includes(e.id.slice(6)) ? { ...e, known: true } : e;
    if (e.cat === "Worlds") return e.id === `world:${l.world}` ? { ...e, known: true } : e;
    return e;
  });
}

function secret(e: CodexEntry): CodexEntry {
  return { ...e, title: "A hidden book", body: ["Somewhere in one of the worlds. Search the libraries."], sub: e.sub?.split(" · ")[0], secret: true };
}

export function searchCodex(entries: CodexEntry[], q: string, cat?: CodexCat | "All"): CodexEntry[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => (!cat || cat === "All" || e.cat === cat) && words.every((w) => `${e.title} ${e.sub ?? ""} ${e.body.join(" ")}`.toLowerCase().includes(w)));
}
