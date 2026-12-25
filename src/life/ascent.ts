// Kakusei Life: the ascent. The gods are the last fight there is. Before them
// come the higher beings: demons out of the worlds' hells and angels out of
// their heavens, four tiers of each, then the old giants each pantheon fought
// before it ruled, then each god's own people (the hound at the gate, the
// Valkyries, the scorpions). Beat a god and you take its grimoire; make it
// yield and it gives it to you and its people fight beside you. Either way
// that grimoire is yours on top of the one the usual rule allows.
//
// Every one of them lives in a realm, and a realm has laws. Go in invited (a
// god's favour, your karma, or leave you asked for) and you fight as you are.
// Go in uninvited and the realm weighs on you: less power, and the spells of
// other gods fall silent there.
//
// The demons' and angels' ranks are Kakusei's own; no named religious figure
// appears. The giants and each god's people are from the Greek, Norse and
// Egyptian myths as they were written down long ago.
import { riseTo, type ActionDef, type Ctx, type FightOpts, type Foe, type Life } from "./core.ts";
import { GODS, PANTHEONS, type GodDef } from "./skills-divine.ts";
import { abilityDef } from "./skills.ts";
import { rankOf, SCALE, soulMult } from "./universe.ts";
import { crossroadsOpen, gainAb } from "./systems.ts";
import { rating } from "./engine.ts";
import { karma } from "./karma.ts";
import { spellDef, spellsOfGod } from "./spells.ts";
import { signatureOf } from "./moves.ts";
import { godCurse } from "./curses.ts";
import { godsWary } from "./reckoning.ts";

export type Pantheon = GodDef["pantheon"];
export type RealmId = "hells" | "heavens" | "jotunheim" | "tartarus" | "chaos" | Pantheon;

export interface Realm {
  id: RealmId;
  name: string;
  jp: string;
  blurb: string;
  /** Who's let in without asking: true, or what it would take. */
  invite: (l: Life) => true | string;
  /** Odds a request for leave is granted. */
  askOdds: (l: Life) => number;
  /** Spells that fall silent here for one who came uninvited. */
  silences: (spellOf: string) => boolean;
}

const fav = (l: Life, id: string) => l.favour?.[id] ?? 0;
const karmaOf = (l: Life) => l.karma ?? 0;
const godsOf = (p: Pantheon) => GODS.filter((g) => g.pantheon === p);
const pantheonOfSpell = (of: string) => GODS.find((g) => g.id === of)?.pantheon;
const ANGEL_SPELLS = ["lamp-herald", "wing-warden", "dawn-arbiter", "high-seraph"];
const DEMON_SPELLS = ["cinder-imp", "brand-fiend", "chain-marquis", "pit-sovereign"];

export const REALMS: Realm[] = [
  {
    id: "hells",
    name: "The hells",
    jp: "獄",
    blurb: "Every world's hell, where the demons are. The gods of the dead can let you in, and the wicked are let in anyway.",
    invite: (l) =>
      ["hades", "hel", "anubis", "osiris"].some((g) => fav(l, g) >= 40) || karmaOf(l) <= -40 ? true : "40 favour with a god of the dead, or karma −40 or lower",
    askOdds: (l) => 0.2 + Math.max(0, -karmaOf(l)) / 300,
    silences: (of) => ANGEL_SPELLS.includes(of),
  },
  {
    id: "heavens",
    name: "The heavens",
    jp: "天",
    blurb: "Every world's heaven, where the angels keep watch. The good are let in, and so are the sky gods' favourites.",
    invite: (l) => (karmaOf(l) >= 40 || ["zeus", "odin", "ra"].some((g) => fav(l, g) >= 40) ? true : "Karma 40 or more, or 40 favour with Zeus, Odin or Ra"),
    askOdds: (l) => 0.2 + Math.max(0, karmaOf(l)) / 250,
    silences: (of) => DEMON_SPELLS.includes(of),
  },
  {
    id: "jotunheim",
    name: "Jötunheim",
    jp: "巨",
    blurb: "The land of the giants, past the edge of the gods' world. Loki was born of giants and can bring you.",
    invite: (l) => (fav(l, "loki") >= 40 || /(^|\+|:)giant/.test(l.race) ? true : "40 favour with Loki, or giant blood"),
    askOdds: () => 0.25,
    silences: (of) => pantheonOfSpell(of) === "norse",
  },
  {
    id: "tartarus",
    name: "Tartarus",
    jp: "淵",
    blurb: "The pit under the underworld where the old Titans were chained. It's Hades's to open.",
    invite: (l) => (fav(l, "hades") >= 40 ? true : "40 favour with Hades"),
    askOdds: () => 0.2,
    silences: (of) => pantheonOfSpell(of) === "greek",
  },
  {
    id: "chaos",
    name: "The coils of chaos",
    jp: "混",
    blurb: "The dark the sun-boat sails through each night, where the great serpent waits. Ra and Set fight it there, and either can bring you.",
    invite: (l) => (fav(l, "ra") >= 40 || fav(l, "set") >= 40 ? true : "40 favour with Ra or Set"),
    askOdds: () => 0.2,
    silences: (of) => pantheonOfSpell(of) === "egyptian",
  },
  ...(["greek", "norse", "egyptian"] as Pantheon[]).map(
    (p): Realm => ({
      id: p,
      name: PANTHEONS[p].realm,
      jp: p === "greek" ? "峰" : p === "norse" ? "樹" : "冥",
      blurb: PANTHEONS[p].blurb,
      invite: (l) => (godsOf(p).some((g) => fav(l, g.id) >= 40 || l.flags[`yielded:${g.id}`]) ? true : `40 favour with one of ${PANTHEONS[p].name.replace(/^The /, "the ")}`),
      askOdds: (l) => 0.2 + Math.max(...godsOf(p).map((g) => fav(l, g.id))) / 200,
      silences: (of) => {
        const q = pantheonOfSpell(of);
        return q !== undefined && q !== p;
      },
    }),
  ),
];

export const realmOf = (id: RealmId) => REALMS.find((r) => r.id === id)!;
/** "The hells" as it reads mid-sentence. */
const lower = (s: string) => s.replace(/^The /, "the ").replace(/^A /, "a ");
/** A being as it reads mid-sentence: "the Cinder Imp", "a Titan in Tartarus", "Cerberus". */
const called = (b: { name: string; kind: string }) => (b.kind !== "host" && !/^(The|A) /.test(b.name) ? `the ${b.name}` : lower(b.name));
export const realmIn = (id: RealmId) => lower(realmOf(id).name);

/** In a realm by right: invited, or given leave this life. */
export const invited = (l: Life, id: RealmId) => !!l.flags[`leave:${id}`] || realmOf(id).invite(l) === true;

export interface Being {
  id: string;
  name: string;
  jp: string;
  kind: "demon" | "angel" | "giant" | "host";
  /** 1 to 4 for demons and angels, 5 for the giants, 6 for a god's people. */
  tier: number;
  realm: RealmId;
  /** Universal power. */
  power: number;
  blurb: string;
  tags: string[];
  spells: string[];
  /** The god whose people these are. */
  god?: string;
  /** The pantheon whose old enemy this giant is. */
  pantheon?: Pantheon;
}

export const LADDER: Being[] = [
  { id: "cinder-imp", name: "Cinder Imp", jp: "燼", kind: "demon", tier: 1, realm: "hells", power: 600, blurb: "The smallest thing in any hell, and it still spits fire.", tags: ["demon", "flesh"], spells: ["sp-ember-spit"] },
  { id: "lamp-herald", name: "Lamp Herald", jp: "灯", kind: "angel", tier: 1, realm: "heavens", power: 600, blurb: "A heaven's messenger, carrying a lamp that shows what you are.", tags: ["spirit"], spells: ["sp-lamp"] },
  { id: "brand-fiend", name: "Brand Fiend", jp: "烙", kind: "demon", tier: 2, realm: "hells", power: 1250, blurb: "It keeps a hell's branding irons hot, and likes its work.", tags: ["demon", "flesh"], spells: ["sp-brand-lash"] },
  { id: "wing-warden", name: "Wing Warden", jp: "翼", kind: "angel", tier: 2, realm: "heavens", power: 1250, blurb: "A heaven's gate-guard, with wings that turn blades.", tags: ["spirit", "armored"], spells: ["sp-wingward"] },
  { id: "chain-marquis", name: "Chain Marquis", jp: "鎖", kind: "demon", tier: 3, realm: "hells", power: 2500, blurb: "A lord of a hell's lower floors, wrapped in the chains of everyone it holds.", tags: ["demon", "curse"], spells: ["sp-hell-chain"] },
  { id: "dawn-arbiter", name: "Dawn Arbiter", jp: "暁", kind: "angel", tier: 3, realm: "heavens", power: 2500, blurb: "It weighs souls at a heaven's door, and its judgment falls like morning.", tags: ["spirit"], spells: ["sp-dawn-verdict"] },
  { id: "pit-sovereign", name: "Pit Sovereign", jp: "淵", kind: "demon", tier: 4, realm: "hells", power: 5000, blurb: "Ruler of the deepest pit of a hell. Its hunger never ends.", tags: ["demon", "flesh", "regen"], spells: ["sp-pit-hunger"] },
  { id: "high-seraph", name: "High Seraph", jp: "熾", kind: "angel", tier: 4, realm: "heavens", power: 5000, blurb: "The highest of a heaven's host, wreathed in fire that mends.", tags: ["spirit"], spells: ["sp-burning-halo"] },
  { id: "frost-giant", name: "Frost Giant of Jötunheim", jp: "霜", kind: "giant", tier: 5, realm: "jotunheim", pantheon: "norse", power: 9000, blurb: "One of the giants of ice and stone the Norse gods have fought since the first days.", tags: ["flesh", "armored"], spells: ["sp-rime"] },
  { id: "chained-titan", name: "A Titan in Tartarus", jp: "泰", kind: "giant", tier: 5, realm: "tartarus", pantheon: "greek", power: 9000, blurb: "One of the old Titans the Olympians threw down and chained in the pit.", tags: ["flesh"], spells: ["sp-titan-heave"] },
  { id: "chaos-serpent", name: "The Chaos Serpent", jp: "蛇", kind: "giant", tier: 5, realm: "chaos", pantheon: "egyptian", power: 9000, blurb: "The great serpent of the dark that tries to swallow the sun every night.", tags: ["beast", "poison"], spells: ["sp-swallow-light"] },
];

/** Each god's own people, from its myths: beat both to stand before the god. */
const HOSTS: Record<string, [string, string, string[], string, number[]][]> = {
  zeus: [["cyclopes", "The Cyclopes of the forge", ["flesh", "armored"], "The one-eyed smiths who forge Zeus's thunderbolts.", [0]], ["eagle", "The Eagle of Zeus", ["beast"], "The great eagle that carries his bolts.", [2]]],
  hades: [["cerberus", "Cerberus", ["beast"], "The three-headed hound at the gate of the dead.", [1]], ["furies", "The Furies", ["spirit", "curse"], "The avengers who hound the guilty.", [2]]],
  athena: [["owl", "The Owl of Athena", ["beast"], "Her owl, that sees everything in the dark.", [0]], ["gorgon", "The Gorgon's Gaze", ["curse"], "The Gorgon's head on her shield, still turning the living to stone.", [2]]],
  poseidon: [["triton", "Triton", ["flesh"], "Poseidon's son, who calms or raises the sea with a conch.", [2]], ["charybdis", "Charybdis", ["beast"], "The whirlpool that swallows ships.", [1]]],
  hermes: [["shades", "The shades on the road", ["spirit"], "The dead he leads down, who turn on anyone who blocks the way.", [1]], ["serpents", "The herald's serpents", ["beast", "poison"], "The two snakes twined on his staff.", [2]]],
  hephaestus: [["talos", "Talos, the bronze giant", ["armored"], "The bronze man he made to guard an island.", [2]], ["maids", "The golden handmaidens", ["armored"], "The maids of gold he made to help him at the forge.", [0]]],
  odin: [["valkyries", "The Valkyries", ["spirit"], "The choosers of the slain, who carry the best of the dead to his hall.", [0]], ["wolves", "Geri and Freki", ["beast"], "Odin's two wolves, who eat from his table.", [1]]],
  thor: [["thjalfi", "Thjalfi the swift", ["flesh"], "Thor's servant, the fastest runner among men.", [2]], ["goats", "Tanngrisnir and Tanngnjóstr", ["beast"], "The goats that pull his chariot.", [0]]],
  freyja: [["boar", "Hildisvíni the battle-boar", ["beast"], "Her golden-bristled boar.", [2]], ["cats", "The cats of her chariot", ["beast"], "The great cats that pull her chariot.", [0]]],
  tyr: [["sworn", "The oath-sworn", ["flesh"], "Warriors who swore by Týr and keep their oaths to the death.", [2]], ["thing", "The war-band of the Thing", ["flesh", "armored"], "The guard of the assembly where Týr's law is spoken.", [0]]],
  hel: [["garmr", "Garmr, the hound of her gate", ["beast"], "The blood-stained hound at the mouth of Hel's realm.", [2]], ["dead", "The restless dead of her hall", ["spirit"], "Those who died in their beds, and came to her.", [1]]],
  loki: [["fenrir", "Fenrir", ["beast"], "Loki's son, the great wolf the gods could only bind by a trick.", [1]], ["serpent", "Jörmungandr", ["beast", "poison"], "Loki's son, the serpent that circles the world.", [2]]],
  ra: [["crew", "The crew of the sun-boat", ["spirit"], "The gods who row the sun across the sky and through the night.", [0]], ["sekhmet", "Sekhmet, the raging Eye", ["beast"], "Ra's eye sent out as a lioness, who nearly ate the world.", [1]]],
  osiris: [["judges", "The forty-two judges", ["spirit"], "The judges of the hall of the dead, one for each wrong.", [2]], ["blessed", "The blessed dead", ["spirit"], "The dead who passed the weighing and live in the Field of Reeds.", [0]]],
  anubis: [["ammit", "Ammit the Devourer", ["beast"], "She eats the hearts that fail the weighing.", [0]], ["jackals", "The jackal guard", ["beast"], "The jackals who walk the roads of the dead.", [2]]],
  isis: [["scorpions", "The seven scorpions", ["beast", "poison"], "The seven who walked with her and stung for her.", [2]], ["kites", "The kite-winged mourners", ["spirit"], "The kites who cried over the dead god and found him.", [1]]],
  thoth: [["baboons", "The baboons of dawn", ["beast"], "Who greet the sun each morning and serve the god of writing.", [2]], ["scribes", "The ibis scribes", ["spirit"], "Who write down every verdict of the dead.", [0]]],
  set: [["storm", "The storm of the red land", ["spirit"], "The desert's own storm, which is Set's.", [0]], ["beasts", "The Set-beasts", ["beast"], "The strange red animals that are his.", [1]]],
};

export const PEOPLE: Being[] = GODS.flatMap((g) =>
  (HOSTS[g.id] ?? []).map(
    ([id, name, tags, blurb, sp], i): Being => ({
      id: `${g.id}-${id}`,
      name,
      jp: "眷",
      kind: "host",
      tier: 6,
      realm: g.pantheon,
      power: i === 0 ? 11000 : 13000,
      blurb,
      tags,
      spells: sp.map((n) => spellsOfGod(g.id)[n]?.id).filter((x): x is string => !!x),
      god: g.id,
    }),
  ),
);

export const BEINGS: Being[] = [...LADDER, ...PEOPLE];
export const beingOf = (id: string) => BEINGS.find((b) => b.id === id);
export const peopleOf = (god: string) => PEOPLE.filter((b) => b.god === god);
export const beaten = (l: Life, id: string) => !!l.flags[`beat:${id}`];

/** A god's own fight: the last one. */
export const GOD_POWER = 16000;
/** Since 0.29 the gods take challengers from this age (the Crossroads' 16 before). */
export const GOD_AGE = 21;
/** Since 0.29: the least share of your power a being on the ascent meets you at, before BEING_STEP a floor. */
export const BEING_RISE = 0.5;
/** Since 0.29: how much closer to your match each floor of the ascent rises (tiers 1 to 5). */
export const BEING_STEP = 0.08;

const uniNow = (l: Life, c: Ctx) => rating(l, c.w) * SCALE[c.w.id] * soulMult(l);

/** Can this being be faced now? */
export function opens(l: Life, b: Being): true | string {
  if (b.tier >= 2 && b.tier <= 4 && !LADDER.some((x) => x.tier === b.tier - 1 && beaten(l, x.id))) return `Beat a tier ${b.tier - 1} demon or angel first`;
  if (b.tier === 5 && !LADDER.some((x) => x.tier === 4 && beaten(l, x.id))) return "Beat a Pit Sovereign or a High Seraph first";
  if (b.kind === "host") {
    const giant = LADDER.find((x) => x.tier === 5 && x.pantheon === GODS.find((g) => g.id === b.god)?.pantheon)!;
    if (!beaten(l, giant.id)) return `Beat ${giant.name.replace(/^A /, "a ")} first`;
  }
  return true;
}

/** Can this god be faced now? Both of its people beaten. */
export function godOpens(l: Life, god: string): true | string {
  const left = peopleOf(god).filter((b) => !beaten(l, b.id));
  return left.length ? `Beat ${left.map(called).join(" and ")} first` : true;
}

/** How far up the ladder you are: 0 to 6 (6 means you've beaten one of a god's people). */
export function ascentTier(l: Life): number {
  return Math.max(0, ...BEINGS.filter((b) => beaten(l, b.id)).map((b) => b.tier));
}

/** The burden of fighting somewhere you weren't invited. */
export function burdenFor(l: Life, realm: RealmId): FightOpts["burden"] | undefined {
  if (invited(l, realm)) return undefined;
  const r = realmOf(realm);
  const sealed = [...new Set((l.spells ?? []).concat(GODS.flatMap((g) => spellsOfGod(g.id).map((x) => x.id))))].filter((id) => {
    const d = spellDef(id);
    return d && r.silences(d.of);
  });
  return { mult: 0.8, note: `You came to ${lower(r.name)} uninvited. Its law weighs on you: 20% less power, and spells it doesn't know are silent here.`, sealed };
}

const shared = (c: Ctx): true | string =>
  c.l.age < 16 ? "From age 16" : crossroadsOpen(c.l) !== true ? "The Crossroads isn't open to you yet" : true;

/** Too far above you for now: under 40% of its power, it would only kill you. */
const within = (c: Ctx, power: number): true | string => {
  const me = uniNow(c.l, c);
  return me >= power * 0.4 ? true : `It's rank ${rankOf(power).name}; you're rank ${rankOf(me).name}. Grow first`;
};

function beingFight(c: Ctx, b: Being) {
  const { l } = c;
  // Until 0.29 a being was only as strong as it was, so you outgrew it. Now it rises to whoever climbs (never much
  // weaker than 58% of you on the first floor, near your match at the top) and, having risen, brings your edge (Foe.rose).
  // It rises to the you who stands there: uninvited, the realm's weight already costs you (found by the v0.24 climb
  // test, where an uninvited hero met beings risen to their full power and then fought at 80% of it).
  const burden = burdenFor(l, b.realm);
  const rise = uniNow(l, c) * (burden?.mult ?? 1) * (BEING_RISE + b.tier * BEING_STEP + c.rand() * 0.15);
  const foe: Foe = riseTo({ name: called(b), rating: b.power * (0.9 + c.rand() * 0.2), tags: b.tags, spells: b.spells, speed: b.kind === "angel" ? 1.1 : 1 }, rise);
  const r = c.fight(foe, { lethal: b.tier >= 5 ? 0.3 : 0.2, universal: true, rounds: 8, title: `${b.name} · ${realmOf(b.realm).name}`, burden });
  if (!r.won || !l.alive) {
    if (l.alive) c.log(`${b.name} threw you back out of ${realmIn(b.realm)}.`, "bad");
    return;
  }
  l.flags[`beat:${b.id}`] = c.year;
  l.renown += 2 * b.tier;
  if (b.kind === "demon") karma(c, 2);
  if (b.kind === "host" && b.god) l.favour = { ...(l.favour ?? {}), [b.god]: Math.max(0, (l.favour?.[b.god] ?? 0) - 5) };
  // Demons, angels and giants teach the spell they beat you with; a god's people only serve it.
  const learned = b.kind === "host" ? [] : b.spells.filter((s) => !(l.spells ?? []).includes(s));
  if (learned.length) l.spells = [...(l.spells ?? []), ...learned];
  c.log(
    `You beat ${foe.name} in ${realmIn(b.realm)}.${learned.length ? ` You learned its spell: ${learned.map((s) => spellDef(s)?.name).join(", ")}.` : ""}${b.kind === "host" ? ` ${GODS.find((g) => g.id === b.god)?.name} felt it.` : ""}`,
    "power",
  );
}

/** The ladder, each realm's leave and the gods' own fights: the Gods tab's ascent. */
export function ascentActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  for (const b of BEINGS) {
    list.push({
      id: `ascent:${b.id}`,
      group: "gods",
      label: `Face ${called(b)}`,
      blurb: `${b.blurb} Rank ${rankOf(b.power).name}, in ${realmIn(b.realm)}${invited(l, b.realm) ? " (you're invited)" : " (uninvited: 20% less power there)"}.${b.kind === "host" ? "" : ` Beat it to learn ${b.spells.map((s) => spellDef(s)?.name).join(", ")}.`}`,
      cost: 2,
      can: () => {
        const ok = shared(c);
        if (ok !== true) return ok;
        if (beaten(l, b.id)) return "Already beaten this life";
        if (c.flag(`asc:${b.id}`) === c.year) return "Once a year";
        const open = opens(l, b);
        if (open !== true) return open;
        return within(c, b.power);
      },
      run: (c) => {
        c.setFlag(`asc:${b.id}`, c.year);
        beingFight(c, b);
      },
    });
  }
  for (const r of REALMS)
    list.push({
      id: `realm:ask:${r.id}`,
      group: "gods",
      label: `Ask leave to enter ${r.name}`,
      blurb: `${r.blurb} Going in uninvited, its law weighs on you. Ask first: about ${Math.round(Math.min(0.9, r.askOdds(l)) * 100)}% it says yes. Once a year.`,
      cost: 1,
      can: () => {
        const ok = shared(c);
        if (ok !== true) return ok;
        if (invited(l, r.id)) return "You're welcome there already";
        return c.flag(`ask:${r.id}`) === c.year ? "Once a year" : true;
      },
      run: (c) => {
        c.setFlag(`ask:${r.id}`, c.year);
        if (c.chance(Math.min(0.9, r.askOdds(l)))) {
          l.flags[`leave:${r.id}`] = 1;
          c.log(`You asked, and ${lower(r.name)} let you in. Its law won't weigh on you this life.`, "good");
        } else c.log(`You asked, and ${lower(r.name)} stayed shut. Ask again next year, or earn an invitation.`, "bad");
      },
    });
  for (const g of GODS) {
    const gate = (): true | string => {
      const ok = shared(c);
      if (ok !== true) return ok;
      if (l.flags[`slain:${g.id}`]) return "Already slain";
      if (l.flags[`yielded:${g.id}`]) return `${g.name} has yielded to you`;
      if (c.flag("godTried") === c.year) return "One god a year";
      if (l.age < GOD_AGE) return `From age ${GOD_AGE}: the gods don't answer the young`;
      const open = godOpens(l, g.id);
      if (open !== true) return open;
      return within(c, GOD_POWER);
    };
    const godFoe = (): Foe => ({
      name: g.name,
      // A god is never weaker than a god, and since 0.28 about your match (0.9× to 1.2×, up from 0.75× to 1.05×), with a second wind at half, a second life and their own signature: the last fight is never easy.
      // Since 0.33 every god you've slain or made yield makes the rest warier: ×1.05 each, ×1.6 at most (reckoning.ts).
      rating: Math.max(GOD_POWER * 1.25, uniNow(l, c) * (0.9 + c.rand() * 0.3)) * godsWary(l),
      tags: ["divine"],
      spells: spellsOfGod(g.id).map((x) => x.id),
      speed: 1.15,
      moves: ["sacred-precinct", "wrath-heaven", "smite", ...(signatureOf(g.id) ? [signatureOf(g.id)!] : [])],
      phase2: { note: `${g.name} stops holding back: ${g.domain.toLowerCase()}, all of it, at once.`, heal: 30, boost: 1.1 },
      // Turn by turn, a god gets up once more.
      phases: [{ note: `${g.name} falls, and rises again, wearing their true shape. This is the end, one way or the other.`, heal: 40, boost: 1.08 }],
    });
    const burden = (yieldFight: boolean): FightOpts["burden"] => {
      const b = burdenFor(l, g.pantheon);
      if (!yieldFight) return b;
      return {
        mult: (b?.mult ?? 1) * 0.9,
        note: `${b ? `${b.note} ` : ""}You hold back to make ${g.name} yield, not to kill: 10% less.`,
        sealed: b?.sealed ?? [],
      };
    };
    list.push({
      id: `god:slay:${g.id}`,
      group: "gods",
      label: `Challenge ${g.name} to the death`,
      blurb: `The last fight there is: ${g.name} themself, with every spell of their grimoire and a second phase. Win and you're a god-slayer; ${g.name}'s grimoire is yours on top of any other, and ${PANTHEONS[g.pantheon].name.replace(/^The /, "the ")} never forgive you. Rank ${rankOf(GOD_POWER).name} or more.`,
      cost: 3,
      can: gate,
      run: (c) => {
        c.setFlag("godTried", c.year);
        const r = c.fight(godFoe(), { lethal: 0.4, universal: true, rounds: 10, title: `${g.name}, to the death`, burden: burden(false) });
        // Lose to a god and live, and they curse you from their own myth (curses.ts, since 0.29).
        if (!r.won && l.alive) godCurse(c, g.id);
        if (!r.won || !l.alive) return;
        l.flags[`slain:${g.id}`] = 1;
        gainAb(c, "god-slayer", `${g.name} fell.`);
        gainAb(c, "grimoire-binder", "Whatever made the gods able to bind books passed to you.");
        if (!c.ab(g.grimoire)) gainAb(c, g.grimoire, `You took ${abilityDef(g.grimoire)?.name} from ${g.name}'s hands.`);
        l.abilities = l.abilities.filter((a) => a.id !== g.blessing);
        for (const x of godsOf(g.pantheon)) {
          l.favour ??= {};
          l.favour[x.id] = x.id === g.id ? 0 : Math.max(0, (l.favour[x.id] ?? 0) - 40);
        }
        karma(c, g.id === "set" || g.id === "loki" ? -4 : -12);
        c.log(`You killed ${g.name}. ${PANTHEONS[g.pantheon].name} will never forgive it.`, "power");
      },
    });
    list.push({
      id: `god:yield:${g.id}`,
      group: "gods",
      label: `Make ${g.name} yield`,
      blurb: `Beat ${g.name} without killing them: you hold back (10% less), they don't. Win and ${g.name} yields: their grimoire on top of any other, their favour for good, and their people fight beside you.`,
      cost: 3,
      can: gate,
      run: (c) => {
        c.setFlag("godTried", c.year);
        const r = c.fight(godFoe(), { lethal: 0.15, universal: true, rounds: 10, title: `${g.name}, until they yield`, burden: burden(true) });
        if (!r.won && l.alive) godCurse(c, g.id);
        if (!r.won || !l.alive) return;
        l.flags[`yielded:${g.id}`] = 1;
        l.favour = { ...(l.favour ?? {}), [g.id]: 100 };
        if (!c.ab(g.grimoire)) gainAb(c, g.grimoire, `${g.name} put ${abilityDef(g.grimoire)?.name} in your hands.`);
        karma(c, 3);
        c.log(`${g.name} yielded. ${peopleOf(g.id).map((b) => b.name.replace(/^The /, "the ")).join(" and ")} will fight beside you now.`, "power");
      },
    });
  }
  return list;
}

/** Gods who yielded to you: their people fight beside you (up to five). */
export const yieldedGods = (l: Life) => GODS.filter((g) => l.flags[`yielded:${g.id}`]);

