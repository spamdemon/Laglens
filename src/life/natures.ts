// Kakusei Life: what people are like, and what they remember (since 0.28).
//
// Everyone you meet has a nature: proud, craven, cunning, cruel, honourable,
// reckless, calm, greedy, zealous or kind. It changes how they fight (the
// proud never back down, the craven run, the cunning open with a dirty
// trick, the honourable bow first), whether talking or paying works on
// them, and what they do after you beat them or spare them.
//
// People also keep four feelings about you (trust, fear, respect and a
// grudge, 0 to 100 each) and a short memory of what you did to them, with
// the age it happened. A grudge brings them back; respect and trust bring
// them back as friends.
import type { Ctx, Foe, Life, Person } from "./core.ts";

export type NatureId = "proud" | "craven" | "cunning" | "cruel" | "honourable" | "reckless" | "calm" | "greedy" | "zealous" | "kind";

export interface Nature {
  id: NatureId;
  name: string;
  jp: string;
  /** What they're like, in a line. */
  blurb: string;
  /** How they fight, in a line (shown in a fight and in People). */
  fights: string;
  /** How likely words alone are to settle it, before your charm and presence. */
  talk: number;
  /** How likely money is to settle it. */
  pay: number;
  /** Below this much health (of 100) they try to run. 0: never. */
  flee: number;
  /** Their blows land this much harder, and they take this much more (×). */
  dealt: number;
  taken: number;
  /** How they open a fight. */
  opener?: "bow" | "trick" | "rush" | "taunt";
  /** Leanings when picking moves: big wind-ups, guarding, harm that lingers. */
  bias: { heavy?: number; guard?: number; dot?: number; ward?: number };
  /** Lines they say: meeting you, beating you, being beaten. */
  lines: { meet: string[]; win: string[]; lose: string[] };
  /** How being beaten by you changes how they feel (added). */
  beaten: Partial<Rel>;
}

export interface Rel {
  trust: number;
  fear: number;
  respect: number;
  grudge: number;
}

export interface Memory {
  age: number;
  what: string;
}

export const NATURES: Record<NatureId, Nature> = {
  proud: {
    id: "proud",
    name: "Proud",
    jp: "傲",
    blurb: "Would rather lose than be seen to back down.",
    fights: "Never runs or yields. Opens with a taunt, goes for big blows, hardly guards.",
    talk: 0.08,
    pay: 0.02,
    flee: 0,
    dealt: 1.08,
    taken: 1.04,
    opener: "taunt",
    bias: { heavy: 1.6, guard: 0.3 },
    lines: { meet: ["“You? Fine. Let's get this over with.”", "“Kneel now and I'll forget you said anything.”"], win: ["“Remember who did this to you.”"], lose: ["“This isn't over. Nothing is ever over.”"] },
    beaten: { respect: 12, grudge: 18 },
  },
  craven: {
    id: "craven",
    name: "Craven",
    jp: "怯",
    blurb: "Brave in a crowd, gone the moment it turns.",
    fights: "Runs when they're losing (under 40%). Corner them, or end it fast.",
    talk: 0.45,
    pay: 0.55,
    flee: 40,
    dealt: 0.95,
    taken: 1,
    bias: { guard: 1.4 },
    lines: { meet: ["“W-we don't have to do this, right?”", "“I've got friends, you know. Lots.”"], win: ["“Ha! Ha. I mean... stay down.”"], lose: ["“Don't! Please, I'll go, I'll go!”"] },
    beaten: { fear: 25 },
  },
  cunning: {
    id: "cunning",
    name: "Cunning",
    jp: "狡",
    blurb: "Never fights fair if they can help it.",
    fights: "Opens with a dirty trick (sand, a hidden blade, poison), and lies when you try to talk.",
    talk: 0.3,
    pay: 0.35,
    flee: 25,
    dealt: 1,
    taken: 1,
    opener: "trick",
    bias: { dot: 1.5 },
    lines: { meet: ["“Let's be friends. Closer. A little closer.”", "“I was hoping you'd come.”"], win: ["“Fair? Who said anything about fair?”"], lose: ["“Clever. Next time I'll be cleverer.”"] },
    beaten: { respect: 8, grudge: 10 },
  },
  cruel: {
    id: "cruel",
    name: "Cruel",
    jp: "酷",
    blurb: "Likes it when it hurts.",
    fights: "Goes for wounds that bleed and burn, and for whoever you're trying to keep alive.",
    talk: 0.05,
    pay: 0.15,
    flee: 15,
    dealt: 1.06,
    taken: 1,
    bias: { dot: 1.8, ward: 1.6 },
    lines: { meet: ["“Oh, good. I was bored.”", "“Scream a little. It helps.”"], win: ["“Again. Get up and let's go again.”"], lose: ["“I'll find the ones you love. I'll start with them.”"] },
    beaten: { fear: 10, grudge: 22 },
  },
  honourable: {
    id: "honourable",
    name: "Honourable",
    jp: "義",
    blurb: "Keeps their word, even to an enemy.",
    fights: "Bows before the first blow, never touches who you protect, and stops if you're down.",
    talk: 0.35,
    pay: 0.04,
    flee: 0,
    dealt: 1,
    taken: 0.98,
    opener: "bow",
    bias: { ward: 0 },
    lines: { meet: ["“Let it be clean, whatever happens.”", "“I'll give you my name. Give me yours.”"], win: ["“Get up when you're ready. I'll wait.”"], lose: ["“Well fought. I owe you that much.”"] },
    beaten: { respect: 28, trust: 10 },
  },
  reckless: {
    id: "reckless",
    name: "Reckless",
    jp: "猛",
    blurb: "All attack, no thought.",
    fights: "Rushes in, winds up big blows every chance, and never guards. Hits harder, takes more.",
    talk: 0.15,
    pay: 0.2,
    flee: 0,
    dealt: 1.14,
    taken: 1.12,
    opener: "rush",
    bias: { heavy: 2, guard: 0.1 },
    lines: { meet: ["“Ha! Finally!”", "“Less talking!”"], win: ["“Again! Again!”"], lose: ["“Ha... that was the best one yet.”"] },
    beaten: { respect: 18 },
  },
  calm: {
    id: "calm",
    name: "Calm",
    jp: "静",
    blurb: "Still water: you can't tell what's under it.",
    fights: "Guards when you wind up, answers blows, and is harder to hit.",
    talk: 0.3,
    pay: 0.12,
    flee: 20,
    dealt: 1,
    taken: 0.92,
    bias: { guard: 1.8 },
    lines: { meet: ["They only look at you, and wait.", "“Breathe first. Then we'll begin.”"], win: ["“You were angry. That was the whole of it.”"], lose: ["“I see. Thank you for showing me.”"] },
    beaten: { respect: 20 },
  },
  greedy: {
    id: "greedy",
    name: "Greedy",
    jp: "貪",
    blurb: "Everything has a price, and they know it.",
    fights: "Fights for pay, not pride: offers to stop when it's going badly, and takes money gladly.",
    talk: 0.25,
    pay: 0.8,
    flee: 35,
    dealt: 1,
    taken: 1,
    bias: {},
    lines: { meet: ["“Nothing personal. Somebody's paying.”", "“How much is your life worth? Roughly.”"], win: ["“I'll take the purse too, thanks.”"], lose: ["“All right, all right! Here, take it. Take it all.”"] },
    beaten: { fear: 15, respect: 5 },
  },
  zealous: {
    id: "zealous",
    name: "Zealous",
    jp: "狂",
    blurb: "Believes in something more than living.",
    fights: "Never runs, and fights harder the closer they are to falling.",
    talk: 0.1,
    pay: 0.03,
    flee: 0,
    dealt: 1.04,
    taken: 1,
    bias: { heavy: 1.2 },
    lines: { meet: ["“You stand in the way of what must be.”", "“I don't fear you. I don't fear anything.”"], win: ["“It was always going to end this way.”"], lose: ["“My cause outlives me.”"] },
    beaten: { grudge: 14, respect: 6 },
  },
  kind: {
    id: "kind",
    name: "Kind",
    jp: "慈",
    blurb: "Would much rather not hurt anyone.",
    fights: "Holds back, and won't finish you if you go down.",
    talk: 0.6,
    pay: 0.2,
    flee: 30,
    dealt: 0.88,
    taken: 1,
    bias: { guard: 1.2 },
    lines: { meet: ["“Is there really no other way?”", "“I'm sorry about this.”"], win: ["“Are you all right? Here, let me help.”"], lose: ["“You're stronger. I hope you're kind, too.”"] },
    beaten: { trust: 10, respect: 10 },
  },
};

export const NATURE_IDS = Object.keys(NATURES) as NatureId[];

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
};

/** A person's nature: kept on them, or worked out from who they are (lives from before 0.28). */
export function natureOf(p: { id?: string; name?: string; nature?: string }): NatureId {
  if (p.nature && p.nature in NATURES) return p.nature as NatureId;
  return NATURE_IDS[hash(p.id ?? p.name ?? "") % NATURE_IDS.length];
}

/** How a person feels about you now. Before 0.28 there was only a bond: trust starts from it. */
export function relOf(p: Person): Rel {
  return p.rel ?? { trust: Math.round(Math.max(0, Math.min(100, p.bond)) * 0.6), fear: 0, respect: 0, grudge: p.role === "rival" ? 25 : 0 };
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/**
 * Everyday things move feelings without a memory: time together builds trust,
 * training together respect. Trust follows the bond until something sets it
 * apart, so a trust-only nudge waits until then.
 */
export function feel(p: Person, d: Partial<Rel>) {
  if (!p.rel && Object.keys(d).every((k) => k === "trust")) return;
  const r = relOf(p);
  p.rel = { trust: clamp(r.trust + (d.trust ?? 0)), fear: clamp(r.fear + (d.fear ?? 0)), respect: clamp(r.respect + (d.respect ?? 0)), grudge: clamp(r.grudge + (d.grudge ?? 0)) };
}

/** Something you did to them, kept: feelings move, and it goes in their memory (the last eight). */
export function remember(l: Life, p: Person, what: string, d: Partial<Rel> = {}) {
  const r = { ...relOf(p) };
  for (const k of ["trust", "fear", "respect", "grudge"] as const) if (d[k]) r[k] = clamp(r[k] + d[k]!);
  p.rel = r;
  if (d.trust) p.bond = clamp(p.bond + d.trust / 2);
  p.mem = [...(p.mem ?? []), { age: l.age, what }].slice(-8);
}

/** What stands out most in how they feel, in a word, or nothing. */
export function feeling(p: Person): string | undefined {
  const r = relOf(p);
  const top = (["grudge", "fear", "respect", "trust"] as const).map((k) => [k, r[k]] as const).sort((a, b) => b[1] - a[1])[0];
  if (top[1] < 30) return undefined;
  return { grudge: "holds a grudge", fear: "afraid of you", respect: "respects you", trust: "trusts you" }[top[0]];
}

/** Gives a foe a nature, unless it's an animal, a being, or already has one. Worked out from who they are, not rolled, so nothing else in the life shifts. */
export function withNature(foe: Foe, id?: NatureId): Foe {
  if (foe.nature || foe.kind === "beast" || foe.kind === "mirror" || foe.kind === "being" || foe.kind === "god") return foe;
  return { ...foe, nature: id ?? NATURE_IDS[hash(`${foe.name}|${Math.round(foe.rating * 1000)}`) % NATURE_IDS.length] };
}

/** The foe for a person you know: their nature, and a line from what they remember. */
export function personFoe(p: Person, base: Foe): Foe {
  return { ...base, name: p.name, nature: natureOf(p), who: p.id };
}

/** What they say when it starts: a grudge or a debt speaks first, then their nature. */
export function greeting(name: string, p: Person | undefined, nature: NatureId): string {
  if (p) {
    const r = relOf(p);
    const last = p.mem?.[p.mem.length - 1];
    if (r.grudge >= 50 && last) return `“I haven't forgotten. Age ${last.age}: ${last.what.toLowerCase()}”`;
    if (r.respect >= 50) return "“You again. Good. I've been getting ready for you.”";
    if (r.fear >= 50) return "Their hands shake, but they don't run this time.";
  }
  const lines = NATURES[nature].lines.meet;
  return lines[hash(name) % lines.length];
}

/** The nature and feelings of whoever you just beat, after the fight (engine.ts calls this). */
export function afterFight(c: Ctx, foe: Foe, won: boolean) {
  if (!foe.who) return;
  const p = c.l.people.find((x) => x.id === foe.who);
  if (!p) return;
  const n = NATURES[natureOf(p)];
  if (won) remember(c.l, p, "You beat them in a fight.", n.beaten);
  else remember(c.l, p, "They beat you in a fight.", { respect: -6, fear: -10 });
}
