// Kakusei Life 0.34: seal anyone you beat, into your grimoire or into yourself.
//
// Two techniques of the seal arts, by where the one you beat goes:
//
// - Page-Binding 頁封: into your grimoire or tome, as a page. Needs a grimoire
//   (a god's, one you bound yourself, or a Tome Kingdom tome) and seal arts 30.
//   Each page: a little lasting power (more for one stronger than you were),
//   and against its own kind its page tells you how they move. A page is
//   quiet: it never breaks out. Pages: 1 + seal arts / 25, five at most.
// - Body-Binding 身封: into yourself. Needs seal arts 50. Its power runs in
//   your blood (more than a page's), it talks to you, and a demon or angel
//   sealed in you may offer you a pact. But every year it may try to break
//   out: a fight against it, at its strength next to yours, and if you lose,
//   it's out. In you: 1 + seal arts / 50, three at most.
//
// Higher beings (demons, angels, spirits) need 15 more seal arts; a god needs
// 90 either way. Sealing a person is a prison: karma −10; freeing anyone
// sealed gives karma back. Ask Kakusei gets counts only, never who.
import { clamp, type ActionDef, type Ctx, type Life, type Sealed, type Spoils } from "./core.ts";
import { abilityDef } from "./skills.ts";
import { LADDER } from "./ascent.ts";
import { GODS } from "./skills-divine.ts";
import { noteChron } from "./chronicle.ts";
import { remember } from "./natures.ts";

export const PAGE_ART = 30;
export const SELF_ART = 50;
export const BEING_ART = 15;
export const GOD_ART = 90;
/** The most a technique adds to your power, from everything sealed that way. */
export const PAGE_CAP = 0.12;
export const SELF_CAP = 0.2;

export type SealHow = "page" | "self";
export const HOW: Record<SealHow, { name: string; jp: string; into: string }> = {
  page: { name: "Page-Binding", jp: "頁封", into: "your grimoire" },
  self: { name: "Body-Binding", jp: "身封", into: "yourself" },
};

const art = (l: Life) => l.seals?.art ?? 0;
export const sealedOf = (l: Pick<Life, "sealed">, how?: SealHow) => (l.sealed ?? []).filter((s) => !how || s.how === how);

/** A grimoire to bind pages into: a god's, one you bound, or a Tome Kingdom tome. */
export const hasBook = (l: Life) => l.traits.includes("tome") || l.abilities.some((a) => abilityDef(a.id)?.kind === "grimoire");

/** How many fit: pages by seal arts / 25 (five at most), and in you by seal arts / 50 (three at most). */
export const roomFor = (l: Life, how: SealHow) => (how === "page" ? Math.min(5, 1 + Math.floor(art(l) / 25)) : Math.min(3, 1 + Math.floor(art(l) / 50)));

/** Whole words only: "the Brand Fiend" isn't the god Ra. */
const names = (foe: string, name: string) => new RegExp(`(^|[^a-z])${name.toLowerCase().replace(/[^a-z0-9 ]/g, "")}($|[^a-z])`).test(foe.toLowerCase());
export const beingOf = (foe: string) => LADDER.find((b) => names(foe, b.name));

/** What the one you beat was: a person, a beast, a higher being or a god. */
export function sealKind(sp: Pick<Spoils, "foe" | "animal" | "tags" | "kind">): Sealed["kind"] {
  const tags = sp.tags ?? [];
  if (GODS.some((g) => names(sp.foe, g.name))) return "god";
  if (sp.kind === "being" || tags.some((t) => t === "demon" || t === "spirit" || t === "divine") || beingOf(sp.foe)) return "being";
  if (sp.animal) return "beast";
  return "person";
}

/** Seal arts it takes, by technique and by what they are. */
export const artNeeded = (how: SealHow, kind: Sealed["kind"]) => (kind === "god" ? GOD_ART : (how === "page" ? PAGE_ART : SELF_ART) + (kind === "being" ? BEING_ART : 0));

/** Chance the seal closes: seal arts against how strong they were next to you. */
export const sealOdds = (l: Life, sp: Pick<Spoils, "power" | "yielded">, how: SealHow) =>
  Math.max(0.15, Math.min(0.95, 0.35 + (art(l) - (how === "page" ? PAGE_ART : SELF_ART)) / 100 + (sp.yielded ? 0.15 : 0) - Math.max(0, sp.power - 1) * 0.3 + (l.flags["try:seal"] ?? 0) * 0.08));

/** Why you can't seal them this way, or true. */
export function canSeal(l: Life, sp: Spoils, how: SealHow): true | string {
  if (/^the Last Hour$/i.test(sp.foe)) return "The Last Hour can't be sealed";
  if (/'s champion$/i.test(sp.foe)) return "A pact's champion belongs to the demon";
  const kind = sealKind(sp);
  const need = artNeeded(how, kind);
  if (how === "page" && !hasBook(l)) return "Needs a grimoire or a tome to bind them into";
  if (art(l) < need) return `Needs seal arts ${need}${kind === "god" ? " for a god" : kind === "being" ? " for a higher being" : ""}`;
  if (sealedOf(l, how).length >= roomFor(l, how)) return `${how === "page" ? "Your grimoire" : "You"} can hold no more (${roomFor(l, how)}): free one first, or raise your seal arts`;
  return true;
}

/** The lasting power one sealed adds: a page 2% to 5%, in you 3% to 10%, by how strong they were next to you. */
export const shareOf = (s: Pick<Sealed, "how" | "power">) => {
  const p = Math.max(0.3, Math.min(1.5, s.power));
  return Math.round((s.how === "page" ? 0.02 + 0.02 * p : 0.03 + 0.05 * p) * 1000) / 1000;
};

/** Everything sealed, as a ×: pages at most +12%, in you at most +20%. */
export function sealMult(l: Pick<Life, "sealed">): number {
  const sum = (how: SealHow) => sealedOf(l, how).reduce((n, s) => n + shareOf(s), 0);
  return 1 + Math.min(PAGE_CAP, sum("page")) + Math.min(SELF_CAP, sum("self"));
}

/** Pages know how their own kind moves: harder hits against them. */
export function sealedFx(l: Life, tags: string[]): { dealt: number; note?: string } {
  const knows = sealedOf(l, "page").filter((s) => s.tags.some((t) => tags.includes(t)));
  if (!knows.length) return { dealt: 0 };
  return { dealt: Math.min(0.15, 0.05 * knows.length), note: `${knows.length === 1 ? "A page of your grimoire knows" : `${knows.length} pages of your grimoire know`} how this kind moves.` };
}

/** Seals the one you beat, from the spoils. */
export function sealFromSpoils(c: Ctx, sp: Spoils, how: SealHow) {
  const { l } = c;
  const ok = canSeal(l, sp, how);
  if (ok !== true) return c.log(`You couldn't seal ${sp.foe}: ${ok.charAt(0).toLowerCase()}${ok.slice(1)}.`);
  const kind = sealKind(sp);
  const odds = sealOdds(l, sp, how);
  if (!c.chance(odds)) {
    l.flags["try:seal"] = (l.flags["try:seal"] ?? 0) + 1;
    const hit = c.int(6, 14);
    l.stats.health = clamp(l.stats.health - hit);
    c.log(`The seal didn't close: ${sp.foe} tore free and fled (health −${hit}). Each try teaches your hands a little.`, "bad");
    return;
  }
  delete l.flags["try:seal"];
  const who = sp.who ? l.people.find((p) => p.id === sp.who) : undefined;
  const s: Sealed = {
    id: `${how}-${l.age}-${(l.sealed ?? []).length}`,
    name: sp.foe,
    how,
    kind,
    power: Math.round(sp.power * 100) / 100,
    tags: [...new Set(sp.tags ?? [])].slice(0, 4),
    at: l.age,
    ...(beingOf(sp.foe) ? { being: beingOf(sp.foe)!.id } : {}),
  };
  l.sealed = [...(l.sealed ?? []), s];
  l.seals!.art = Math.min(100, l.seals!.art + 1);
  if (who) {
    who.alive = false;
    who.note = `sealed ${how === "page" ? "in your grimoire" : "inside you"} at ${l.age}`;
  }
  if (kind === "person") l.karma = (l.karma ?? 0) - 10;
  if (kind === "god") l.flags.taboo = (l.flags.taboo ?? 0) + 2;
  noteChron(l, `You sealed ${sp.foe} ${how === "page" ? "into your grimoire" : "inside yourself"}.`, "deed");
  const h = HOW[how];
  c.log(
    how === "page"
      ? `${h.name} (${h.jp}): ${sp.foe} became a page of your grimoire. Power +${Math.round(shareOf(s) * 100)}% while it's bound${kind === "person" ? " (karma −10: it's a prison)" : ""}.`
      : `${h.name} (${h.jp}): you sealed ${sp.foe} inside yourself. Its strength runs in your blood (power +${Math.round(shareOf(s) * 100)}%), and you can hear it${kind === "being" ? ". It has already started bargaining" : ""}. Keep your seals strong: it will try to get out.${kind === "person" ? " (karma −10: it's a prison)" : ""}`,
    "power",
  );
}

/** The chance a year that one sealed in you tries to break out. */
export const breakOdds = (l: Life, s: Sealed) => Math.max(0.01, Math.min(0.15, 0.03 + 0.05 * s.power - art(l) / 1000));

/** Each year: the ones sealed in you talk, and sometimes one tries to get out. */
export function sealedYear(c: Ctx, power: () => number) {
  const { l } = c;
  for (const s of sealedOf(l, "self")) {
    if (!l.alive || l.pending) return;
    if (c.chance(breakOdds(l, s))) {
      c.log(`${cap(s.name)} threw itself against the seal inside you.`, "bad");
      const r = c.fight({ name: s.name, rating: power() * Math.max(0.5, Math.min(1.4, s.power)) * (0.9 + c.rand() * 0.2), tags: s.tags, kind: s.kind === "person" ? undefined : "being" }, { lethal: 0.1, universal: true, title: `${cap(s.name)} breaks out` });
      if (!l.alive) return;
      if (r.won) {
        l.seals!.art = Math.min(100, l.seals!.art + 1);
        c.log(`You forced it back down and drew the seal tighter. (seal arts +1)`, "good");
      } else {
        l.sealed = (l.sealed ?? []).filter((x) => x.id !== s.id);
        l.stats.health = clamp(l.stats.health - 20);
        c.log(`It broke out and was gone before you could stand up. (health −20)`, "death");
        if (s.kind === "person") {
          const p = c.addPerson("rival", { age: l.age, bond: 0, tier: Math.max(1, c.tier()), note: `once sealed in you (${s.name})` });
          remember(l, p, "You sealed them inside you.", { grudge: 80, fear: 20 });
        }
      }
    } else if (c.chance(0.15)) c.log(`${cap(s.name)} talked to you all night from inside the seal. ${c.pick(["It knows things about you nobody should.", "It offered you its strength, at a price.", "It laughed when you asked it to be quiet."])}`);
  }
}

/** Freeing them: from your grimoire, or from yourself. */
export function sealActions(c: Ctx): ActionDef[] {
  const { l } = c;
  return sealedOf(l).map((s) => ({
    id: `sealed:free:${s.id}`,
    group: "undying",
    label: `Free ${s.name} from ${s.how === "page" ? "your grimoire" : "yourself"}`,
    blurb: `Sealed at ${s.at} by ${HOW[s.how].name}. Power −${Math.round(shareOf(s) * 100)}%.${s.kind === "person" ? " Karma +5." : " Karma +2."} ${s.kind === "being" || s.kind === "god" ? "It may not be grateful." : "They may remember what you did."}`,
    cost: 1,
    run: (c) => {
      l.sealed = (l.sealed ?? []).filter((x) => x.id !== s.id);
      l.karma = (l.karma ?? 0) + (s.kind === "person" ? 5 : 2);
      if (s.kind === "person") {
        const p = c.addPerson(c.chance(0.5) ? "friend" : "rival", { age: l.age, bond: 25, tier: Math.max(1, c.tier() - 1), note: `once sealed by you (${s.name})` });
        remember(l, p, "You sealed them, and then let them go.", { trust: 10, grudge: 30 });
        c.log(`You opened the seal and let ${s.name} go. They told you their name before they left: ${p.name}.`, "good");
      } else c.log(`You opened the seal and let ${s.name} go. It was gone before the ink dried.`, "good");
    },
  }));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
