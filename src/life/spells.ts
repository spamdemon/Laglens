// Kakusei Life: spells. Grimoires and the higher beings don't only make you
// stronger: they give you spells you cast in a fight, in place of a blow.
// Each god has three, drawn from what the old myths say they did; demons,
// angels and the old giants have one each, and a soul that beats one learns
// it. Spells cost breath, wait a few rounds between casts, and the foes who
// know them cast them back at you. Spell names are Kakusei's own, after the
// myths' own objects and deeds (Gungnir, the golden net, the scales).
import type { Ctx, FightState, Life } from "./core.ts";
import { GODS } from "./skills-divine.ts";
import { activeGrimoires } from "./skills.ts";

export type SpellKind = "strike" | "drain" | "bind" | "hex" | "veil" | "ward" | "mend" | "rouse";

export interface Spell {
  id: string;
  name: string;
  /** A god's id, or a higher being's. */
  of: string;
  kind: SpellKind;
  /**
   * strike and drain: times a normal blow. bind: rounds the foe can't act.
   * hex: how much less the foe's blows do (0.2 is 20%). veil: harder to hit.
   * ward: damage soaked. mend: health back. rouse: how much harder your blows land.
   */
  power: number;
  /** Breath (stamina) it costs. */
  cost: number;
  /** Rounds before it can be cast again. */
  cd: number;
  /** It can't miss. */
  sure?: boolean;
  blurb: string;
}

const s = (id: string, name: string, of: string, kind: SpellKind, power: number, cost: number, cd: number, blurb: string, sure?: boolean): Spell => ({
  id,
  name,
  of,
  kind,
  power,
  cost,
  cd,
  blurb,
  ...(sure ? { sure } : {}),
});

/** Three spells for every god, from their myths. */
export const GOD_SPELLS: Spell[] = [
  s("sp-zeus-bolt", "Thunderbolt", "zeus", "strike", 2.2, 14, 3, "The bolt the Cyclopes forged, thrown from the heights.", true),
  s("sp-zeus-clap", "Sky-Father's Clap", "zeus", "bind", 1, 10, 3, "Thunder so close the foe forgets how to move."),
  s("sp-zeus-eagle", "Eagle's Stoop", "zeus", "strike", 1.5, 8, 2, "You drop on them like Zeus's eagle."),
  s("sp-hades-helm", "Helm of Unseeing", "hades", "veil", 0.15, 8, 99, "The helm that makes its wearer unseen."),
  s("sp-hades-grip", "Grip of the Dead", "hades", "drain", 1.3, 10, 2, "Cold hands from below take their strength and give it to you."),
  s("sp-hades-toll", "The Ferry Toll", "hades", "hex", 0.25, 9, 99, "Every blow they throw now costs them, as the dead pay to cross."),
  s("sp-athena-owl", "Owl's Foresight", "athena", "veil", 0.12, 7, 99, "You see each move a breath before it comes."),
  s("sp-athena-spear", "Spear of Counsel", "athena", "strike", 1.7, 10, 2, "A thrust planned three moves ago.", true),
  s("sp-athena-aegis", "Aegis Wall", "athena", "ward", 30, 10, 3, "The goatskin shield with the Gorgon's face on it."),
  s("sp-poseidon-trident", "Trident Thrust", "poseidon", "strike", 1.9, 12, 2, "Three points, driven like a breaking wave."),
  s("sp-poseidon-quake", "Earth-Shaker", "poseidon", "bind", 1, 10, 3, "The ground bucks under them."),
  s("sp-poseidon-tide", "Tidal Wall", "poseidon", "ward", 25, 9, 3, "A wall of sea between you and the blow."),
  s("sp-hermes-step", "Winged Step", "hermes", "veil", 0.18, 7, 99, "The sandals that carry a god between worlds."),
  s("sp-hermes-wand", "Wand of Sleep", "hermes", "bind", 2, 12, 4, "The wand that lulled hundred-eyed Argus to sleep."),
  s("sp-hermes-quick", "Quicksilver Strike", "hermes", "strike", 1.4, 6, 1, "A blow before they see you move.", true),
  s("sp-heph-fire", "Forge-Fire", "hephaestus", "strike", 1.8, 11, 2, "The fire under the mountain, in your hands."),
  s("sp-heph-net", "The Golden Net", "hephaestus", "bind", 1, 9, 3, "The fine gold net he wove to catch the faithless."),
  s("sp-heph-bronze", "Bronze Skin", "hephaestus", "ward", 35, 12, 4, "Your skin rings like a bronze bell."),
  s("sp-odin-spear", "Gungnir's Flight", "odin", "strike", 2.0, 13, 3, "The spear that never misses its mark.", true),
  s("sp-odin-ravens", "The Ravens' Word", "odin", "veil", 0.12, 7, 99, "Thought and Memory tell you where the blow will fall."),
  s("sp-odin-galdr", "Galdr of Binding", "odin", "bind", 1, 10, 3, "A chanted charm that holds their limbs."),
  s("sp-thor-hammer", "Mjölnir's Return", "thor", "strike", 2.4, 16, 3, "The hammer that always comes back to the hand."),
  s("sp-thor-peal", "Thunder Peal", "thor", "bind", 1, 10, 3, "Thunder rolls and the foe stands dazed."),
  s("sp-thor-belt", "Belt of Strength", "thor", "rouse", 0.3, 10, 99, "The belt that doubles a god's strength."),
  s("sp-freyja-cloak", "Falcon Cloak", "freyja", "veil", 0.15, 8, 99, "You go up in feathers and come down where they aren't looking."),
  s("sp-freyja-seidr", "Seiðr", "freyja", "hex", 0.2, 9, 99, "The old craft of fate-weaving, turned on their arms."),
  s("sp-freyja-chooser", "Chooser of the Slain", "freyja", "strike", 1.8, 11, 2, "The blow of one who chooses who falls."),
  s("sp-tyr-oath", "Oath-Bind", "tyr", "bind", 2, 13, 4, "A promise they're held to, like the wolf in its fetter."),
  s("sp-tyr-rune", "War-Rune", "tyr", "rouse", 0.2, 8, 99, "His rune, cut twice on the hilt for victory."),
  s("sp-tyr-hand", "The Sword Hand", "tyr", "strike", 1.6, 9, 2, "One hand is enough.", true),
  s("sp-hel-half", "Half-Death", "hel", "hex", 0.3, 11, 99, "Half of them goes cold and slow."),
  s("sp-hel-bed", "Bed of Sickness", "hel", "drain", 1.2, 9, 2, "Their strength drains into you like a fever breaking."),
  s("sp-hel-gate", "Hel's Gate", "hel", "bind", 1, 10, 3, "The gate of her hall shuts on them for a moment."),
  s("sp-loki-shape", "Shape-Change", "loki", "veil", 0.2, 8, 99, "A fly, a mare, a salmon: never where they strike."),
  s("sp-loki-dart", "Mistletoe Dart", "loki", "strike", 1.6, 9, 2, "The one thing nobody thought to guard against.", true),
  s("sp-loki-net", "The First Net", "loki", "bind", 1, 9, 3, "He made the first fishing net; it still catches things."),
  s("sp-ra-barque", "Barque of the Sun", "ra", "ward", 30, 10, 3, "The sun-boat's light stands around you."),
  s("sp-ra-eye", "Eye of Ra", "ra", "strike", 2.3, 15, 3, "The fierce eye of the sun, sent out against his enemies."),
  s("sp-ra-noon", "Noon Blaze", "ra", "hex", 0.2, 8, 99, "They fight half-blind in the glare."),
  s("sp-osiris-green", "Green Return", "osiris", "mend", 30, 10, 3, "Like the grain each year, you grow back."),
  s("sp-osiris-flail", "Crook and Flail", "osiris", "strike", 1.6, 9, 2, "The shepherd's crook hooks, the flail falls."),
  s("sp-osiris-weigh", "The Judging Hall", "osiris", "hex", 0.2, 8, 99, "Their deeds weigh on their arms."),
  s("sp-anubis-scales", "Scales of Ma'at", "anubis", "hex", 0.25, 9, 99, "Their heart on the scale against a feather; it's heavy."),
  s("sp-anubis-jackal", "Jackal's Path", "anubis", "veil", 0.12, 7, 99, "The guide of the dead knows every way through."),
  s("sp-anubis-wrap", "Embalmer's Wrap", "anubis", "bind", 1, 9, 3, "Linen bands wind round their arms."),
  s("sp-isis-words", "Words of Power", "isis", "mend", 35, 12, 4, "The magic that put a broken god back together."),
  s("sp-isis-kite", "Kite's Wings", "isis", "veil", 0.12, 7, 99, "Her kite's wings fold round you."),
  s("sp-isis-scorpions", "The Seven Scorpions", "isis", "strike", 1.5, 9, 2, "The seven that walked beside her and stung for her."),
  s("sp-thoth-writ", "The Written Word", "thoth", "hex", 0.2, 8, 99, "What's written of them is so: weaker."),
  s("sp-thoth-moon", "Moon-Ledger", "thoth", "mend", 25, 9, 3, "He reckons the days back into you."),
  s("sp-thoth-ibis", "Ibis Strike", "thoth", "strike", 1.5, 8, 2, "A quick, exact beak.", true),
  s("sp-set-storm", "Red Storm", "set", "strike", 2.0, 13, 3, "The red desert rises and hits like a wall."),
  s("sp-set-sand", "Sandblind", "set", "hex", 0.25, 9, 99, "Grit in every eye but yours."),
  s("sp-set-spear", "Serpent-Spear", "set", "strike", 1.7, 10, 2, "The spear he drives into the great serpent every night."),
];

/** One spell for each higher being: beat it and your soul learns the spell. */
export const BEING_SPELLS: Spell[] = [
  s("sp-ember-spit", "Ember Spit", "cinder-imp", "strike", 1.3, 6, 2, "A gob of hell-fire."),
  s("sp-lamp", "Lamp of Judgment", "lamp-herald", "hex", 0.15, 7, 99, "A lamp held up to them: they falter in its light."),
  s("sp-brand-lash", "Brand-Lash", "brand-fiend", "strike", 1.6, 9, 2, "A whip of red-hot iron."),
  s("sp-wingward", "Wingward", "wing-warden", "ward", 25, 9, 3, "Wings fold round you and take the blow."),
  s("sp-hell-chain", "Hell-Chain", "chain-marquis", "bind", 1, 10, 3, "A chain from the pit, looped round them."),
  s("sp-dawn-verdict", "Dawn Verdict", "dawn-arbiter", "strike", 1.8, 11, 2, "Judgment, as sure as morning.", true),
  s("sp-pit-hunger", "Pit's Hunger", "pit-sovereign", "drain", 1.6, 12, 3, "The pit eats their strength and gives it to you."),
  s("sp-burning-halo", "Burning Halo", "high-seraph", "mend", 35, 12, 4, "A ring of fire over your head mends what it touches."),
  s("sp-rime", "Rime Avalanche", "frost-giant", "strike", 2.0, 13, 3, "A mountainside of ice, thrown."),
  s("sp-titan-heave", "Titan's Heave", "chained-titan", "strike", 2.2, 14, 3, "The strength that once held up the sky."),
  s("sp-swallow-light", "Swallow the Light", "chaos-serpent", "hex", 0.3, 11, 99, "The serpent swallows the light, and they fight in the dark."),
];

export const SPELLS: Spell[] = [...GOD_SPELLS, ...BEING_SPELLS];
export const spellDef = (id: string) => SPELLS.find((x) => x.id === id);
export const spellsOfGod = (god: string) => GOD_SPELLS.filter((x) => x.of === god);

/** A spell in plain numbers, for the page and the Codex. */
export function spellText(x: Spell): string {
  const what =
    x.kind === "strike"
      ? `a blow worth ${x.power}× yours${x.sure ? " that can't miss" : ""}`
      : x.kind === "drain"
        ? `a blow worth ${x.power}× yours that heals you for half of it`
        : x.kind === "bind"
          ? `the foe can't act for ${x.power} round${x.power === 1 ? "" : "s"}${x.sure ? "" : " (if it lands)"}`
          : x.kind === "hex"
            ? `the foe's blows do ${Math.round(x.power * 100)}% less for the rest of the fight`
            : x.kind === "veil"
              ? `${Math.round(x.power * 100)}% harder to hit for the rest of the fight`
              : x.kind === "ward"
                ? `soaks the next ${x.power} damage`
                : x.kind === "mend"
                  ? `${x.power} health back`
                  : `your blows land ${Math.round(x.power * 100)}% harder for the rest of the fight`;
  return `${what[0].toUpperCase()}${what.slice(1)}. ${x.cost} breath${x.cd >= 99 ? ", once a fight" : `, then ${x.cd} round${x.cd === 1 ? "" : "s"} before the next cast`}.`;
}

/** Spells you know: your grimoires' and the ones you took from higher beings. */
export function spellsKnown(l: Life): Spell[] {
  const out: Spell[] = [];
  const speaking = activeGrimoires(l);
  for (const g of GODS) if (speaking.includes(g.grimoire)) out.push(...spellsOfGod(g.id));
  for (const id of l.spells ?? []) {
    const d = spellDef(id);
    if (d && !out.includes(d)) out.push(d);
  }
  return out;
}

/** A spell is cast at the strength of the grimoire it's from: level 1 is 85%, level 10 is 130%. */
export function spellPower(l: Life, x: Spell): number {
  const g = GODS.find((g) => g.id === x.of);
  const lv = g ? (l.abilities.find((a) => a.id === g.grimoire)?.lv ?? 1) : 5;
  return 0.8 + lv * 0.05;
}

/** Picks the spell worth casting now, or none: mend when low, guard early, hold a stronger foe, hit otherwise. */
export function pickSpell(st: FightState, book: Spell[], round: number): Spell | undefined {
  const ready = book.filter((x) => (st.cds?.[x.id] ?? 0) <= 0 && st.stamina >= x.cost && !(x.cd >= 99 && st.cast?.includes(x.id)));
  if (!ready.length) return undefined;
  const of = (k: SpellKind) => ready.filter((x) => x.kind === k).sort((a, b) => b.power - a.power)[0];
  const stronger = st.foe > st.me;
  if (st.hp < 45 && of("mend")) return of("mend");
  if (round === 0 && of("ward")) return of("ward");
  if (round === 0 && of("veil")) return of("veil");
  if (round <= 1 && stronger && of("hex")) return of("hex");
  if (round <= 1 && of("rouse")) return of("rouse");
  if (st.foeStun <= 0 && stronger && of("bind")) return of("bind");
  if (st.hp < 60 && of("drain")) return of("drain");
  return of("strike") ?? of("drain");
}

/** Marks a spell cast: its breath, its wait, once-a-fight spells used up. */
export function spend(st: FightState, x: Spell) {
  st.stamina -= x.cost;
  st.cds = { ...(st.cds ?? {}), [x.id]: x.cd };
  st.cast = [...(st.cast ?? []), x.id];
}

/** A round passes: every spell waits one less round. */
export function tickSpells(st: FightState) {
  if (st.cds) for (const k of Object.keys(st.cds)) st.cds[k] = Math.max(0, st.cds[k] - 1);
  if (st.foeCds) for (const k of Object.keys(st.foeCds)) st.foeCds[k] = Math.max(0, st.foeCds[k] - 1);
}

/** The foe's turn to cast, if it knows a spell that's ready and feels like it. */
export function foeSpell(c: Ctx, st: FightState, ids: string[] | undefined): Spell | undefined {
  if (!ids?.length) return undefined;
  const ready = ids.map(spellDef).filter((x): x is Spell => !!x && (st.foeCds?.[x.id] ?? 0) <= 0 && !(x.cd >= 99 && st.foeCast?.includes(x.id)));
  if (!ready.length || !c.chance(0.45)) return undefined;
  const mend = ready.find((x) => x.kind === "mend");
  const x = st.foeHp < 45 && mend ? mend : ready[Math.floor(c.rand() * ready.length)];
  st.foeCds = { ...(st.foeCds ?? {}), [x.id]: x.cd };
  st.foeCast = [...(st.foeCast ?? []), x.id];
  return x;
}
