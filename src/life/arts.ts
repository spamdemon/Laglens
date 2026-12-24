// Kakusei Life: each world's own arts (since 0.26). Three a world, true to how
// its power works: one that works like a form (it multiplies all your power,
// like a world's scale does), one that guards or mends, and one that senses.
// A life can be born with one (the Inborn art spin), or seek out a master of
// it once old enough; a master isn't sure to take you on, but every try gets
// you closer. Every name here is Kakusei's own.
import type { ActionDef, Ctx, WorldId } from "./core.ts";
import type { AbilityDef } from "./skills.ts";

type Art = Omit<AbilityDef, "kind" | "from" | "worlds"> & { from?: AbilityDef["from"] };

/** Oldest age the arts can be sought from, and what a master asks. */
export const ART_AGE = 12;
export const FEE = { epic: 120, legendary: 260, rare: 60 } as const;

const DEFS: Record<WorldId, Art[]> = {
  tenka: [
    {
      id: "art-tenka-heaven", name: "Heaven-Splitting Ki", rarity: "legendary", mult: 2,
      blurb: "Every channel of Ki in you opens at once: for a few breaths you're many times yourself.",
      combat: "Multiplies all your power: ×1.5 at level 1, ×2 at level 10.", life: "Nothing outside a fight.",
      limit: "Burns 25 stamina a fight.", cost: { stamina: 25 }, train: "Stand under a waterfall and push Ki out through every pore until you black out.",
    },
    {
      id: "art-tenka-iron", name: "Iron Meridians", rarity: "epic", mult: 1.3,
      blurb: "Ki packed into your channels until they ring like struck iron.",
      combat: "Multiplies all your power: ×1.15 at level 1, ×1.3 at level 10. You take 6% less.", life: "Your body trains 10% faster.",
      limit: "Your mind trains 5% slower: it's all in the body.", fx: { taken: 0.06 }, lx: { gain: { body: 0.1, mind: -0.05 } },
      train: "Have someone strike your channels with a rod until they stop bruising.",
    },
    {
      id: "art-tenka-sight", name: "Ki Sight", rarity: "rare",
      blurb: "You feel every fighter's Ki like heat on your skin.",
      combat: "8% more dodging.", life: "You sense 400 m further (at level 10).",
      limit: "A crowd's Ki is so loud it gives you headaches.", fx: { dodge: 0.08 }, lx: { sense: 400 },
      train: "Meditate blindfolded in the market until you can tell every fighter by their Ki.",
    },
  ],
  valleys: [
    {
      id: "art-valleys-torrent", name: "Vein Torrent", rarity: "epic", mult: 1.6,
      blurb: "You let your Vein run all at once instead of a little at a time.",
      combat: "Multiplies all your power: ×1.3 at level 1, ×1.6 at level 10.", life: "Nothing outside a fight.",
      limit: "Burns 20 stamina a fight.", cost: { stamina: 20 }, train: "Run your Vein until your fingertips bleed, then a little more.",
    },
    {
      id: "art-valleys-mountain", name: "Borrowed Mountain", rarity: "legendary", mult: 1.4,
      blurb: "Stand still long enough and the mountain's Vein flows into yours.",
      combat: "Multiplies all your power: ×1.2 at level 1, ×1.4 at level 10. You heal 2 a round.", life: "Mood +2 a year.",
      limit: "Needs a moment of stillness: does nothing in an ambush.", fx: { regen: 2, duel: true }, lx: { mood: 2 },
      train: "Sit on a peak until birds land on you.",
    },
    {
      id: "art-valleys-reading", name: "Vein Reading", rarity: "rare",
      blurb: "You feel other people's Vein through the ground.",
      combat: "You see through hiding and illusions.", life: "You sense 300 m further (at level 10).",
      limit: "Hard to switch off: you never sleep well in a crowd.", fx: { sense: 0.5 }, lx: { sense: 300 },
      train: "Lie on the ground and count the people walking past without looking.",
    },
  ],
  shore: [
    {
      id: "art-shore-weight", name: "Full Weight", rarity: "legendary", mult: 1.7,
      blurb: "You let your soul's whole weight fall on the world at once.",
      combat: "Multiplies all your power: ×1.35 at level 1, ×1.7 at level 10. Foes 8% likelier to freeze.", life: "Nothing outside a fight.",
      limit: "Burns 22 stamina a fight.", cost: { stamina: 22 }, fx: { presence: 0.08 },
      train: "Carry a stone soul-anchor up the shore's endless stair.",
    },
    {
      id: "art-shore-tide", name: "Tideless Step", rarity: "epic",
      blurb: "You move between one wave and the next.",
      combat: "12% more dodging.", life: "Nothing outside a fight.", limit: "Halved in heavy armour.", fx: { dodge: 0.12, light: true },
      train: "Cross the tide flats without getting your feet wet.",
    },
    {
      id: "art-shore-hearing", name: "Soul Hearing", rarity: "rare",
      blurb: "Every soul hums. You learned to listen.",
      combat: "You see through hiding and illusions.", life: "You sense 500 m further (at level 10).",
      limit: "The dead hum too, and they never stop.", fx: { sense: 0.5 }, lx: { sense: 500 },
      train: "Sit with the souls waiting for the ferry and learn each one's note.",
    },
  ],
  sands: [
    {
      id: "art-sands-tempest", name: "Mote Tempest", rarity: "epic", mult: 1.4,
      blurb: "Every mote in the air answers you at once.",
      combat: "Multiplies all your power: ×1.2 at level 1, ×1.4 at level 10.", life: "Nothing outside a fight.",
      limit: "Burns 18 stamina a fight.", cost: { stamina: 18 }, train: "Stand in a sandstorm and hold every grain still.",
    },
    {
      id: "art-sands-glass", name: "Glass Skin", rarity: "epic",
      blurb: "Motes fused into a skin of glass.",
      combat: "You take 12% less.", life: "Nothing outside a fight.", limit: "Shatters against blunt blows: hammers hurt you more.", fx: { taken: 0.12 },
      train: "Bake in the noon sun and fuse the motes on your arms.",
    },
    {
      id: "art-sands-compass", name: "Mote Compass", rarity: "rare",
      blurb: "Motes drift toward power. You feel which way.",
      combat: "5% more dodging.", life: "You sense 350 m further (at level 10). You never get lost.",
      limit: "Strong magic drags the motes off true.", fx: { dodge: 0.05 }, lx: { sense: 350 },
      train: "Walk the dunes at night with your eyes shut, following the motes home.",
    },
  ],
  grey: [
    {
      id: "art-grey-second", name: "Second Bloom", rarity: "epic", mult: 1.6,
      blurb: "Your Bloodbloom flowers a second time, wild and hungry.",
      combat: "Multiplies all your power: ×1.3 at level 1, ×1.6 at level 10. 10% of what you deal heals you.", life: "Mood −2 a year: the hunger never quite leaves.",
      limit: "Burns 20 stamina a fight.", cost: { stamina: 20 }, fx: { drain: 0.1 }, lx: { mood: -2 },
      train: "Starve yourself a week, then let the bloom open.",
    },
    {
      id: "art-grey-graft", name: "Graft Armour", rarity: "epic",
      blurb: "Bloom grown into plates over your ribs.",
      combat: "You take 12% less.", life: "Nothing outside a fight.", limit: "Heavy: 5% less dodging.", fx: { taken: 0.12, dodge: -0.05 },
      train: "Let the Bureau's doctors graft the bloom where it wants to grow.",
    },
    {
      id: "art-grey-scent", name: "Hunger Scent", rarity: "rare",
      blurb: "You smell the bloom in other people's blood.",
      combat: "You see through hiding and illusions.", life: "You sense 350 m further (at level 10).",
      limit: "Blood smells like dinner.", fx: { sense: 0.5 }, lx: { sense: 350 },
      train: "Walk the underground with a Bureau tracker and name every hungry one by smell.",
    },
  ],
  lantern: [
    {
      id: "art-lantern-pulse", name: "Red Pulse", rarity: "epic", mult: 1.4,
      blurb: "Your heart races until your blood runs hot as lamp oil.",
      combat: "Multiplies all your power: ×1.2 at level 1, ×1.4 at level 10.", life: "Nothing outside a fight.",
      limit: "Burns 18 stamina a fight.", cost: { stamina: 18 }, train: "Breathe through the long night without once letting your heart slow.",
    },
    {
      id: "art-lantern-still", name: "Lantern-Still Breath", rarity: "epic",
      blurb: "A breath so calm it slows your own bleeding.",
      combat: "You heal 3 a round, and bleeding can't take hold.", life: "Health +3 a year.", limit: "Does nothing in an ambush.", fx: { regen: 3, nobleed: true, duel: true }, lx: { heal: 3 },
      train: "Hold a candle flame still with your breath for an hour.",
    },
    {
      id: "art-lantern-listen", name: "Breath Listening", rarity: "rare",
      blurb: "You hear demons breathe through walls.",
      combat: "8% harder hits against demons.", life: "You sense 300 m further (at level 10).",
      limit: "Silence frightens you now.", fx: { vs: { tags: ["demon"], dealt: 0.08, note: "You heard where it would be." } }, lx: { sense: 300 },
      train: "Keep watch on the lantern wall and count the breaths in the dark.",
    },
  ],
  capital: [
    {
      id: "art-capital-overflow", name: "Malice Overflow", rarity: "epic", mult: 1.5,
      blurb: "You stop holding your Malice back and let it pour.",
      combat: "Multiplies all your power: ×1.25 at level 1, ×1.5 at level 10.", life: "Mood −1 a year.",
      limit: "Burns 20 stamina a fight.", cost: { stamina: 20 }, lx: { mood: -1 }, train: "Remember the worst day of your life every morning, and pour it into your fists.",
    },
    {
      id: "art-capital-outflow", name: "Turned Outflow", rarity: "legendary",
      blurb: "Malice run backwards through someone else: it mends them, not only you.",
      combat: "You heal 4 a round once below 40.", life: "Your family's health holds longer, and your own wounds heal faster.",
      limit: "Needs Turned malice at 60% to learn.", fx: { rally: 4 }, lx: { care: 0.2, heal: 4 },
      train: "Turn your malice backwards inside a wounded friend's hand, very slowly.",
    },
    {
      id: "art-capital-sight", name: "Malice Sight", rarity: "rare",
      blurb: "You see Malice the way others see smoke.",
      combat: "You see through hiding and illusions.", life: "You sense 450 m further (at level 10).",
      limit: "The city never stops smoking.", fx: { sense: 0.5 }, lx: { sense: 450 },
      train: "Stare at the city from the academy roof until the curses glow.",
    },
  ],
  wilds: [
    {
      id: "art-wilds-charge", name: "Aura Overcharge", rarity: "epic", mult: 1.5,
      blurb: "You pull your whole aura into one place and let it burst.",
      combat: "Multiplies all your power: ×1.25 at level 1, ×1.5 at level 10.", life: "Nothing outside a fight.",
      limit: "Burns 20 stamina a fight.", cost: { stamina: 20 }, train: "Fill a cup with aura until the water spills, then until it boils.",
    },
    {
      id: "art-wilds-shell", name: "Shell of Aura", rarity: "epic",
      blurb: "A shell of aura held tight to your skin.",
      combat: "A shield that soaks 10 damage.", life: "Nothing outside a fight.", limit: "Burns 8 stamina a fight.", fx: { ward: 10 }, cost: { stamina: 8 },
      train: "Have a beast tamer's pet bite you until it can't.",
    },
    {
      id: "art-wilds-feelers", name: "Aura Feelers", rarity: "rare",
      blurb: "Your aura spreads thin around you like a web.",
      combat: "6% more dodging.", life: "You sense 400 m further (at level 10).",
      limit: "Anyone who feels it knows where you are.", fx: { dodge: 0.06 }, lx: { sense: 400 },
      train: "Spread your aura through the forest and count the birds in it.",
    },
  ],
  grimoire: [
    {
      id: "art-grimoire-heart", name: "Spellheart Surge", rarity: "epic", mult: 1.5,
      blurb: "Your mana floods out of its vessel all at once.",
      combat: "Multiplies all your power: ×1.25 at level 1, ×1.5 at level 10.", life: "Nothing outside a fight.",
      limit: "Burns 20 stamina a fight.", cost: { stamina: 20 }, train: "Cast until your vessel runs dry, then cast one more.",
    },
    {
      id: "art-grimoire-skin", name: "Mana Skin", rarity: "epic",
      blurb: "Mana pressed into a skin that turns blades.",
      combat: "A shield that soaks 12 damage.", life: "Nothing outside a fight.", limit: "Burns 10 stamina a fight.", fx: { ward: 12 }, cost: { stamina: 10 },
      train: "Have a knight order's squires take swings at you.",
    },
    {
      id: "art-grimoire-sight", name: "Mana Sight", rarity: "rare",
      blurb: "You see mana pool and flow like water.",
      combat: "You see through hiding and illusions.", life: "You sense 400 m further (at level 10).",
      limit: "Bright magic hurts your eyes.", fx: { sense: 0.5 }, lx: { sense: 400 },
      train: "Read a grimoire by the light of its own mana.",
    },
  ],
  heroes: [
    {
      id: "art-heroes-dial", name: "Past the Dial", rarity: "epic", mult: 1.6,
      blurb: "You turn your gift past the point your body was built for.",
      combat: "Multiplies all your power: ×1.3 at level 1, ×1.6 at level 10.", life: "Nothing outside a fight.",
      limit: "Burns 22 stamina a fight.", cost: { stamina: 22 }, train: "Use your gift at full until something in you cracks, and heal, and do it again.",
    },
    {
      id: "art-heroes-nerve", name: "Steel Nerve", rarity: "epic",
      blurb: "Hero school taught you not to flinch.",
      combat: "Fear can't freeze you, and you hit 6% harder.", life: "Mood never falls below 25.", limit: "You're slow to back down, even when you should.", fx: { steady: true, dealt: 0.06 }, lx: { floor: 25 },
      train: "Stand in the way of a villain's charge in the training hall a hundred times.",
    },
    {
      id: "art-heroes-radar", name: "Gift Radar", rarity: "rare",
      blurb: "Every gift gives off a buzz. You feel it.",
      combat: "5% more dodging.", life: "You sense 350 m further (at level 10).",
      limit: "Hero City buzzes all night.", fx: { dodge: 0.05 }, lx: { sense: 350 },
      train: "Patrol with a support hero's tracker until you don't need it.",
    },
  ],
};

/** Every world's own arts, as skills. */
export const WORLD_ARTS: AbilityDef[] = (Object.entries(DEFS) as [WorldId, Art[]][]).flatMap(([w, list]) =>
  list.map((a) => ({ kind: "skill" as const, from: ["inborn" as const, "art" as const], worlds: [w], ...a })),
);

/** The arts of a world. */
export const artsOf = (w: WorldId) => WORLD_ARTS.filter((a) => a.worlds?.[0] === w);

/** How often a life that didn't spin is born with an art anyway. */
export const INBORN_ODDS = 0.04;
/** An inborn art from a roll: the rarer, the less often. */
export function pickInborn(w: WorldId, roll: number): string {
  const weight: Record<string, number> = { rare: 6, epic: 3, legendary: 1 };
  const pool = artsOf(w);
  const total = pool.reduce((n, a) => n + (weight[a.rarity] ?? 1), 0);
  let at = roll * total;
  for (const a of pool) if ((at -= weight[a.rarity] ?? 1) < 0) return a.id;
  return pool[pool.length - 1]?.id ?? "";
}

/** Tries it takes at most to be taken on by a master: every refusal brings you closer. */
export const ART_TRIES = 4;

/** Seeking out a master of this world's arts: World tab actions ("Masters"). */
export function artActions(c: Ctx): ActionDef[] {
  const { l, w } = c;
  const list: ActionDef[] = [];
  for (const a of artsOf(w.id)) {
    if (l.abilities.some((x) => x.id === a.id)) continue;
    const fee = FEE[a.rarity as keyof typeof FEE] ?? 100;
    const tries = l.flags[`artTry:${a.id}`] ?? 0;
    const odds = Math.min(1, 0.25 + tries / ART_TRIES + (l.flags.talent ?? 100) / 1000);
    list.push({
      id: `art:${a.id}`,
      group: "world",
      label: `Seek a master of ${a.name}`,
      blurb: `${a.blurb} ${a.combat} The master asks ${fee} ${w.currency}; ${Math.round(odds * 100)}% they take you on${tries ? ` (you've asked ${tries} time${tries === 1 ? "" : "s"})` : ""}.`,
      cost: 2,
      can: () => {
        if (l.age < ART_AGE) return `From age ${ART_AGE}`;
        if (l.money < fee) return `Needs ${fee} ${w.currency}`;
        if (a.id === "art-capital-outflow" && c.mastery("turned") < 60) return "Needs Turned malice at 60%";
        return true;
      },
      run: (c) => {
        l.money -= fee;
        if (c.chance(odds)) {
          delete l.flags[`artTry:${a.id}`];
          c.gainAb(a.id, `A master of ${a.name} took you on:`);
        } else {
          l.flags[`artTry:${a.id}`] = tries + 1;
          c.log(`The master of ${a.name} turned you away this time, but remembers your face.`);
        }
      },
    });
  }
  return list;
}
