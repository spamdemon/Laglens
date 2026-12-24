// Kakusei Life: the clans you can be born into. Every world has its everyday
// families and its old ones; these are three more for each world, two common
// clans and one great clan, each with an art its children are born with. A clan
// is only ever born into or inherited: never sold, with no codes and no rolls.
// Every clan, art and name here is Kakusei's own.
import type { Origin, Rarity, WorldId } from "./core.ts";
import type { AbilityDef } from "./skills.ts";

interface ClanDef {
  id: string;
  name: string;
  blurb: string;
  great?: boolean;
  /** A little head start at birth. */
  start: Partial<Record<"body" | "spirit" | "control" | "mind" | "charm", number>> & { money?: number };
  art: Omit<AbilityDef, "id" | "kind" | "rarity" | "from">;
}

const art = (name: string, blurb: string, combat: string, life: string, fx: AbilityDef["fx"], lx: AbilityDef["lx"], limit = "None: it's a family habit more than a power.") => ({
  name,
  blurb,
  combat,
  life,
  fx,
  lx,
  limit,
});

const NONE = "Nothing in a fight.";
const NOTHING = "Nothing outside a fight.";

const DEFS: Record<WorldId, ClanDef[]> = {
  valleys: [
    {
      id: "mist",
      name: "Mistweaver clan",
      blurb: "Your clan breathes out a fog thick enough to hide a village, and walks through it by smell.",
      start: { control: 3 },
      art: art("Mistweaver's Breath", "A fog that hides you and no one else.", "6% more dodging.", "Fewer ambushes find you.", { dodge: 0.06 }, { safe: 0.05 }),
    },
    {
      id: "ink",
      name: "Inkhand clan",
      blurb: "Your clan writes seals faster than most people speak, and its children learn letters before words.",
      start: { mind: 3 },
      art: art("Ink in the Blood", "Seals come to your hand like handwriting.", NONE, "Reading is 10% quicker and you carve runes 15% better.", {}, { read: 0.1, craft: 0.15 }),
    },
    {
      id: "gate",
      name: "Gatewarden clan",
      great: true,
      blurb: "For nine hundred years your clan has held the valley's one gate. Not one of them has ever stepped back from it.",
      start: { body: 4, control: 2 },
      art: art(
        "The Unmoving Gate",
        "You stand where you're put.",
        "You take 8% less damage, fear can't touch you, and a ward of 8 soaks the first blows.",
        "Illness and curses take you 6% less often.",
        { taken: 0.08, steady: true, ward: 8, flee: -0.3 },
        { resist: 0.06 },
        "You can't bring yourself to run: much worse odds of getting away.",
      ),
    },
  ],
  shore: [
    {
      id: "lamp",
      name: "Lamplighter house",
      blurb: "Your family lights the shore-lamps that guide the newly dead across the water.",
      start: { spirit: 3 },
      art: art("Lamp of the Crossing", "You see by a light the dead can see too.", "You see through hiding 8% better.", "Illness and curses take you 8% less often.", { sense: 0.08 }, { resist: 0.08 }),
    },
    {
      id: "tide",
      name: "Tidecaller line",
      blurb: "Your family hears the spirit sea rise and fall in its sleep.",
      start: { spirit: 2, control: 2 },
      art: art("Tidecaller's Ear", "The tide fills you back up.", "1 health back each round.", "Spirit training gives 5% more.", { regen: 1 }, { gain: { spirit: 0.05 } }),
    },
    {
      id: "ferry",
      name: "Ferrywright house",
      great: true,
      blurb: "Your family has built every boat that carries the dead across the Pale Shore, and the dead remember who carried them.",
      start: { spirit: 4, money: 120 },
      art: art(
        "Owed by the Dead",
        "Half the spirits on the shore owe your family a crossing.",
        "Your presence weighs 10% more, and 8% of foes back down before it starts.",
        "6% more good fortune and 2 more money a year.",
        { presence: 0.1, talk: 0.08 },
        { luck: 0.06, money: 2 },
        "The dead also remember the ones your family turned away.",
      ),
    },
  ],
  sands: [
    {
      id: "star",
      name: "Star-reader house",
      blurb: "Your family maps the night sky from rooftop towers and reads fortunes for kings.",
      start: { mind: 3 },
      art: art("Star-Chart Memory", "You remember every star you've seen.", NONE, "Study gives 5% more, and 5% more good fortune.", {}, { gain: { mind: 0.05 }, luck: 0.05 }),
    },
    {
      id: "caravan",
      name: "Caravan-guard clan",
      blurb: "Your clan walks the caravans across the deep dunes and has buried more bandits than it can count.",
      start: { body: 3 },
      art: art("Dune-Hardened", "Sand, sun and bandits: you've had all three since you were small.", "You take 4% less damage and have 6 more stamina.", "Fewer ambushes on the road.", { taken: 0.04, stamina: 6 }, { safe: 0.04 }),
    },
    {
      id: "glass",
      name: "Glasswright dynasty",
      great: true,
      blurb: "Your family melts the desert into glass towers that drink the sun's motes.",
      start: { control: 3, mind: 2, money: 150 },
      art: art(
        "Sun-Glass Blood",
        "Light bends around you a little.",
        "A ward of 10 soaks the first blows, and 4% more critical hits.",
        "You carve runes 20% better, and 3 more money a year.",
        { ward: 10, crit: 0.04 },
        { craft: 0.2, money: 3 },
        "Glass towers are rich, and the rich have rivals.",
      ),
    },
  ],
  tenka: [
    {
      id: "crane",
      name: "Crane-step family",
      blurb: "Your family trains on poles above a river, one leg at a time.",
      start: { control: 3 },
      art: art("Crane Step", "Balance first, everything after.", "5% more dodging.", "Control training gives 4% more.", { dodge: 0.05 }, { gain: { control: 0.04 } }),
    },
    {
      id: "cloud",
      name: "Cloud-herder family",
      blurb: "Your family herds yaks on peaks so high the air is thin. Your lungs are huge.",
      start: { body: 3 },
      art: art("Thin-Air Lungs", "You never run out of breath.", "8 more stamina.", "Three more years of life, and you heal 5% faster.", { stamina: 8 }, { life: 3, heal: 0.05 }),
    },
    {
      id: "drum",
      name: "Thunder Drum clan",
      great: true,
      blurb: "Your clan's warriors fight to a drumbeat only they can hear, and it gets louder the closer they are to losing.",
      start: { body: 4, spirit: 2 },
      art: art(
        "The Inner Drum",
        "The worse it gets, the louder it plays.",
        "6% harder hits, 15% more below 30 health, and your presence weighs 8% more.",
        "Body training gives 4% more.",
        { dealt: 0.06, desperate: 0.15, presence: 0.08 },
        { gain: { body: 0.04 } },
        "You hear it at quiet dinners too.",
      ),
    },
  ],
  grey: [
    {
      id: "lock",
      name: "Locksmith family",
      blurb: "Your family can open anything, and has quietly opened the Bureau's vaults twice.",
      start: { control: 3 },
      art: art("Every Lock Has a Song", "You hear how things open.", "Your blows go through guards 5% more.", "Thieves can't get in, and shops give you 5% off.", { pierce: 0.05 }, { nothieves: true, discount: 0.05 }),
    },
    {
      id: "night",
      name: "Night-shift family",
      blurb: "Three generations of hospital night nurses. You learned to stitch before you learned to ride a bike.",
      start: { mind: 2, charm: 2 },
      art: art("Night-Shift Hands", "You know where everything goes back.", "1 health back each round.", "You heal 10% faster, and the people you love stay healthy longer.", { regen: 1 }, { heal: 0.1, care: 0.1 }),
    },
    {
      id: "wall",
      name: "Wall-builder line",
      great: true,
      blurb: "Your family built the grey wall around the old city, and its plans still hang in your kitchen.",
      start: { body: 4, mind: 2, money: 100 },
      art: art(
        "Wall-Builder's Blood",
        "You were raised behind the thickest wall in the world.",
        "You take 8% less damage, and a ward of 6 soaks the first blows.",
        "8% fewer ambushes, and 2 more money a year.",
        { taken: 0.08, ward: 6 },
        { safe: 0.08, money: 2 },
        "Things that want in, want in where your family lives.",
      ),
    },
  ],
  lantern: [
    {
      id: "wick",
      name: "Lanternwright family",
      blurb: "Your family makes the lanterns the Order carries at night. Their flame doesn't gutter, even in a demon's breath.",
      start: { control: 3 },
      art: art("Steady Flame", "A light that doesn't flinch, and neither do you.", "Fear can't touch you, and you see through hiding 6% better.", "A few fewer ambushes at night.", { steady: true, sense: 0.06 }, { safe: 0.03 }),
    },
    {
      id: "forge",
      name: "Blade-forge family",
      blurb: "Your family forges the Order's blades on the mountain and tests each one on a falling leaf.",
      start: { body: 3 },
      art: art("Forge-Born", "You know a good blade by its ring.", "Weapons hit 10% harder in your hands.", "You make and mend gear 12% better.", { weapon: 0.1 }, { craft: 0.12 }),
    },
    {
      id: "shrine",
      name: "Shrine-keeper line",
      great: true,
      blurb: "Your family has tended the mountain shrine since before the Order existed. Demons won't climb its steps.",
      start: { spirit: 4, control: 2 },
      art: art(
        "The Shrine Steps",
        "Something old and kind stands behind you.",
        "Against demons and the undead: 10% harder hits and 8% less taken.",
        "Illness, poison and curses take you 10% less often.",
        { vs: { tags: ["demon", "undead"], dealt: 0.1, taken: 0.08, note: "the shrine's old blessing" } },
        { resist: 0.1 },
        "Demons know your family's name, and hold a grudge.",
      ),
    },
  ],
  capital: [
    {
      id: "bell",
      name: "Bellringer clan",
      blurb: "Your clan's temple bells drive small curses out of a street. You hum the toll in your sleep.",
      start: { spirit: 3 },
      art: art("Bell-Toll Hum", "Small curses don't like the sound of you.", NONE, "Curses and illness take you 12% less often, and fewer things come for you.", {}, { resist: 0.12, safe: 0.04 }),
    },
    {
      id: "paper",
      name: "Paper-doll clan",
      blurb: "Your clan folds paper stand-ins that take a curse in your place, then burns them.",
      start: { control: 3 },
      art: art("Paper Stand-in", "Someone made of paper takes the first hit.", "A ward of 8 soaks the first blows.", "Curses take you 5% less often.", { ward: 8 }, { resist: 0.05 }),
    },
    {
      id: "salt",
      name: "Salt-road house",
      great: true,
      blurb: "Your family has carried purifying salt down the old road for a thousand years. Curses can smell it on you.",
      start: { spirit: 3, control: 2, money: 150 },
      art: art(
        "Salt in the Veins",
        "Curses taste you once and spit you out.",
        "Against curses and malice: 12% harder hits and 10% less taken.",
        "3 more money a year from the salt road.",
        { vs: { tags: ["curse", "malice"], dealt: 0.12, taken: 0.1, note: "the salt in your blood" } },
        { money: 3 },
        "Salt keeps things out. It keeps a few friends out too.",
      ),
    },
  ],
  wilds: [
    {
      id: "trap",
      name: "Trapper clan",
      blurb: "Your clan lays snares nobody else can see, and teaches its children to walk without a sound.",
      start: { control: 3 },
      art: art("Snare-Sense", "You always see the trap first.", "Your first attack can't miss.", "Fewer ambushes catch you.", { first: true }, { safe: 0.05 }),
    },
    {
      id: "tame",
      name: "Beast-tamer family",
      blurb: "Your family raises war hounds and riding elk, and animals trust you on sight.",
      start: { charm: 3 },
      art: art("Beast-Trust", "Animals calm down around you. So do some people.", "6% of foes back down, and your presence weighs 5% more.", "Bonds grow 6% faster.", { talk: 0.06, presence: 0.05 }, { bond: 0.06 }),
    },
    {
      id: "river",
      name: "River-pilot dynasty",
      great: true,
      blurb: "Your family guides boats down the rapids that drown everyone else, and owns half the river trade.",
      start: { body: 2, mind: 3, money: 150 },
      art: art(
        "Rapids Reader",
        "You read a fight like white water.",
        "6% more dodging and 5% more critical hits.",
        "3 more money a year, and 6% more good fortune.",
        { dodge: 0.06, crit: 0.05 },
        { money: 3, luck: 0.06 },
        "Everyone on the river owes your family, and some of them hate it.",
      ),
    },
  ],
  grimoire: [
    {
      id: "bind",
      name: "Bookbinder house",
      blurb: "Your family binds the kingdom's grimoires and knows how every page wants to be read.",
      start: { mind: 3 },
      art: art("Binder's Touch", "Books open for you a little easier.", NONE, "Reading is 12% quicker and techniques come 4% faster.", {}, { read: 0.12, tech: 0.04 }),
    },
    {
      id: "hedge",
      name: "Hedge-knight line",
      blurb: "Landless knights for six generations, each with a good sword and a bad horse.",
      start: { body: 3 },
      art: art("Hedge-Knight's Oath", "An oath and a sword are all the family has, and they're enough.", "4% harder hits, and weapons 6% harder again.", NOTHING, { dealt: 0.04, weapon: 0.06 }, {}),
    },
    {
      id: "clock",
      name: "Clockwright house",
      great: true,
      blurb: "Your family keeps the great clock in the capital's tower, and every one of them knows the time without looking.",
      start: { mind: 4, control: 2, money: 120 },
      art: art(
        "Tower-Clock Mind",
        "You count everything, always.",
        "Your first attack can't miss, and 5% more critical hits.",
        "Skills level 8% faster, and study gives 5% more.",
        { first: true, crit: 0.05 },
        { learn: 0.08, gain: { mind: 0.05 } },
        "You can't stand being late, or anyone who is.",
      ),
    },
  ],
  heroes: [
    {
      id: "rescue",
      name: "Rescue-crew family",
      blurb: "Your parents run into burning buildings for a living, and so did theirs.",
      start: { body: 3 },
      art: art("Into the Fire", "You run toward it.", "You take 5% less damage.", "The people you love stay healthy longer.", { taken: 0.05 }, { care: 0.1 }),
    },
    {
      id: "agency",
      name: "Sidekick-agency family",
      blurb: "Your family runs a small agency that backs up the big heroes, and knows everybody.",
      start: { charm: 3, money: 60 },
      art: art("Everybody Knows Us", "There's always someone who owes your family a favour.", NONE, "Bonds grow 8% faster, and 2 more money a year.", {}, { bond: 0.08, money: 2 }),
    },
    {
      id: "lab",
      name: "Gift-lab family",
      great: true,
      blurb: "Your family studies gifts for a living. You were measured, scanned and charted before you could walk.",
      start: { mind: 4, control: 2, money: 120 },
      art: art(
        "Charted From Birth",
        "You know exactly what your body can do, to the decimal.",
        "4% more critical hits.",
        "Skills level 10% faster; study gives 5% more and control training 4% more.",
        { crit: 0.04 },
        { learn: 0.1, gain: { mind: 0.05, control: 0.04 } },
        "Your family still wants to write down every time you use it.",
      ),
    },
  ],
};

/** The chance weight of a common clan, and of a great one, among a world's families. */
export const CLAN_WEIGHT = { common: 5, great: 1.5 };

export const clanArtId = (world: WorldId, id: string) => `clan-${world}-${id}`;
export const clanOriginId = (id: string) => `clan-${id}`;

/** Every clan's art, for the list of abilities. */
export const CLAN_ARTS: AbilityDef[] = (Object.entries(DEFS) as [WorldId, ClanDef[]][]).flatMap(([w, list]) =>
  list.map((d) => ({
    id: clanArtId(w, d.id),
    kind: "trait" as const,
    rarity: (d.great ? "epic" : "uncommon") as Rarity,
    from: ["origin" as const],
    ...d.art,
    combat: d.art.combat === NONE ? "Nothing in a fight." : d.art.combat,
    life: d.art.life === NOTHING ? "Nothing outside a fight." : d.art.life,
    worlds: [w],
  })),
);

/** The clans of a world, as families it can be born into. */
export function clansOf(world: WorldId): Origin[] {
  return (DEFS[world] ?? []).map((d) => ({
    id: clanOriginId(d.id),
    name: d.name,
    blurb: `${d.blurb} Born with ${d.art.name}.`,
    weight: d.great ? CLAN_WEIGHT.great : CLAN_WEIGHT.common,
    inherit: true,
    potential: d.great ? 1.1 : undefined,
    rarity: d.great ? "epic" : "rare",
    clanArt: clanArtId(world, d.id),
    apply: (c) => {
      for (const [k, n] of Object.entries(d.start)) {
        if (k === "money") c.l.money += n ?? 0;
        else c.add(k as "body", n ?? 0);
      }
      c.gainAb(clanArtId(world, d.id), "Born into the clan:");
    },
  }));
}

export const CLAN_COUNT = Object.values(DEFS).reduce((n, l) => n + l.length, 0);
