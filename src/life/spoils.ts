// Kakusei Life: what you do with someone you beat (since 0.28 each choice
// is its own thing, not two names for one).
//
// - Copy or take a move you saw them use.
// - Absorb a skill: the skill itself, at about their level, but it takes a
//   year to settle (one at a time), and if your soul doesn't take to it
//   well, something of them comes with it (an echo).
// - Devour them: raw power (a lasting ×), a taste of what they were (their
//   nature leaves a mark on your body or mind), a full heal, and hunger,
//   which grows each time and has to be fed or it starts to feed on you.
//   It gives no skills unless you have a devourer's skill.
// - Bind them to serve you (if they yielded, are craven or greedy, or your
//   presence is crushing): a follower who serves out of fear.
// - Ask what they know: a place on your map, the way to a hidden place.
// - Spare them: they remember it; some come back later as friends, the
//   proud and cruel as rivals with a grudge.
// - Finish them: their family or friends may come looking for you.
// - Seal them (since 0.34, sealing.ts): into your grimoire as a page, or into
//   yourself.
import { clamp, isAnimal, type Ctx, type Life, type Person, type Spoils } from "./core.ts";
import { healthCap } from "./body.ts";
import { abilityDef } from "./skills.ts";
import { learnMove, moveDef } from "./moves.ts";
import { mapOf } from "./maps.ts";
import { NATURES, natureOf, remember, type NatureId } from "./natures.ts";
import { noteChron } from "./chronicle.ts";
import { hasChallenge } from "./challenges.ts";
import { teamMax, teamOf } from "./team.ts";
import { sealFromSpoils } from "./sealing.ts";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What devouring someone of each nature leaves in you: a little of what they were. */
export const TASTES: Record<NatureId | "beast", { text: string; apply: (l: Life) => void }> = {
  proud: { text: "Their pride: presence +3.", apply: (l) => (l.presence = clamp(l.presence + 3)) },
  craven: { text: "Their nerves: you're quicker to see danger (fight sense +3).", apply: (l) => (l.skills.fightiq = Math.min(100, l.skills.fightiq + 3)) },
  cunning: { text: "Their tricks: mind +2, fight sense +1.", apply: (l) => ((l.stats.mind = clamp(l.stats.mind + 2)), (l.skills.fightiq = Math.min(100, l.skills.fightiq + 1))) },
  cruel: { text: "Their cruelty: body +2, and your karma sinks a little more (−1).", apply: (l) => ((l.stats.body = clamp(l.stats.body + 2)), (l.karma = (l.karma ?? 0) - 1)) },
  honourable: { text: "Their resolve, which sits badly in you: control +2, mood −4.", apply: (l) => ((l.stats.control = clamp(l.stats.control + 2)), (l.stats.mood = clamp(l.stats.mood - 4))) },
  reckless: { text: "Their fire: body +3.", apply: (l) => (l.stats.body = clamp(l.stats.body + 3)) },
  calm: { text: "Their stillness: control +3.", apply: (l) => (l.stats.control = clamp(l.stats.control + 3)) },
  greedy: { text: "Their hunger for more: the next feast feeds you more.", apply: (l) => (l.flags.feast = Math.round(Math.min(4, (l.flags.feast ?? 1) * 1.01) * 1000) / 1000) },
  zealous: { text: "Their certainty: spirit +3.", apply: (l) => (l.stats.spirit = clamp(l.stats.spirit + 3)) },
  kind: { text: "Their kindness, which you'll never get back out: mood −8, charm +2.", apply: (l) => ((l.stats.mood = clamp(l.stats.mood - 8)), (l.stats.charm = clamp(l.stats.charm + 2))) },
  beast: { text: "Its strength: body +3.", apply: (l) => (l.stats.body = clamp(l.stats.body + 3)) },
};

/** The level a skill you absorb starts at: about where they had it. */
export const absorbLevel = (power: number) => (power >= 1.2 ? 3 : power >= 0.7 ? 2 : 1);

/** How likely your soul is to take a skill cleanly. */
export const absorbOdds = (l: Life) => Math.max(0.3, Math.min(0.95, 0.5 + (l.soulAff ?? 50) / 200));

/** Whether you could make them serve you. */
export function canBind(l: Life, sp: Pick<Spoils, "nature" | "yielded" | "animal" | "foe">): boolean {
  if (sp.animal || bindBlock(l, sp)) return false;
  return !!sp.yielded || sp.nature === "craven" || sp.nature === "greedy" || l.presence >= 50;
}

/** A named one ("the Pit Sovereign", a god's people, a demon come to collect): bound once a life at most. */
const bindKey = (foe: string) => `bound:${foe.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 48)}`;
const named = (foe: string) => /^the /i.test(foe);

/**
 * Why they can't be made to serve, when a rule says no (since 0.33). Found in a playtest: the demon of a broken pact,
 * and every champion it sent to the pact duels, could be bound again and again, past a full team.
 */
export function bindBlock(l: Life, sp: Pick<Spoils, "foe" | "animal">): string | undefined {
  if (sp.animal) return undefined;
  if (hasChallenge(l, "solo")) return "Alone: no followers this life";
  if (teamOf(l).length >= teamMax(l)) return `Your team is full (${teamMax(l)})`;
  if (/'s champion$/i.test(sp.foe)) return "A pact's champion belongs to the demon, not to you";
  if (/^the Last Hour$/i.test(sp.foe)) return "Death serves no one";
  if (named(sp.foe) && l.flags[bindKey(sp.foe)]) return `${sp.foe.replace(/^the /, "The ")} has served you once already this life`;
  return undefined;
}

/** Years still to go before an absorbed skill settles (0: free to absorb another). */
export const digesting = (l: Life) => l.flags.digest ?? 0;

/** Each year: an absorbed skill settles, hunger fades a little, and hunger that's grown too big bites. */
export function spoilsYear(c: Ctx) {
  const { l } = c;
  if (l.flags.digest) l.flags.digest = Math.max(0, l.flags.digest - 1);
  // Grey City's hunger-born and half-born keep their own hunger (worlds/grey.ts) on the same count, and devouring
  // feeds it. Before 0.35.2 this bit them twice, a ghoul child of six included (found by the critic bot).
  if (l.world === "grey" && (l.origin === "hungerborn" || l.origin === "half")) return;
  const h = l.flags.hunger ?? 0;
  if (!h) return;
  if (h >= 90 && c.chance(0.5)) {
    const near = l.people.filter((p) => p.alive && p.bond > 20 && ["friend", "partner", "sibling", "follower"].includes(p.role));
    const p = near.length ? c.pick(near) : undefined;
    l.karma = (l.karma ?? 0) - 3;
    if (p) {
      p.bond = clamp(p.bond - 25);
      remember(l, p, "They saw what the hunger does to you.", { fear: 30, trust: -20 });
    }
    c.log(`The hunger took you for a night. ${p ? `${p.name} saw what you did, and won't look at you the same way.` : "You woke far from home, and didn't ask yourself why."} (karma −3)`, "bad");
  } else if (h >= 60) {
    l.stats.mood = clamp(l.stats.mood - 6);
    c.log("The hunger gnaws at you. Food doesn't touch it (mood −6).", "bad");
  }
  l.flags.hunger = Math.max(0, h - 6);
}

/** Does what you chose with the one you beat. */
export function takeSpoilsIn(c: Ctx, sp: Spoils, choice: string) {
  const { l } = c;
  const [kind, id] = choice.split(":");
  // What you did with the beaten goes in the Chronicle (0.28).
  const deed: Record<string, string> = { devour: `You devoured ${sp.foe}.`, bind: `${cap(sp.foe)} came to serve you.`, spare: `You spared ${sp.foe}.`, finish: `You finished ${sp.foe}.` };
  if (deed[kind] && (kind !== "bind" || canBind(l, sp)) && (kind !== "devour" || sp.devour)) noteChron(l, deed[kind], kind === "finish" ? "death" : "deed");
  const who = sp.who ? l.people.find((p) => p.id === sp.who) : undefined;
  const nat = (sp.nature as NatureId | undefined) ?? (who ? natureOf(who) : undefined);
  if (kind === "move" && sp.moves.includes(id)) {
    const m = moveDef(id);
    const odds = sp.absorb ? 1 : Math.min(0.6, 0.12 + l.skills.fightiq / 250 + l.skills.eye / 300);
    if (c.chance(odds)) {
      learnMove(l, id);
      c.log(sp.absorb ? `You took ${m?.name ?? id} from ${sp.foe} and made it yours.` : `You'd watched ${sp.foe} use ${m?.name ?? id} closely enough to copy it.`, "power");
    } else c.log(`You tried to work out how ${sp.foe} did ${m?.name ?? id}. It wouldn't come.`);
  } else if (kind === "skill" && sp.skills.includes(id) && sp.absorb) {
    const left = digesting(l);
    if (left > 0) {
      c.log(`You're still settling the last thing you took (${left} year${left === 1 ? "" : "s"} more). It won't hold a second.`);
      return;
    }
    const lv = absorbLevel(sp.power);
    const name = abilityDef(id)?.name ?? id;
    l.flags.digest = 1;
    if (c.chance(absorbOdds(l))) {
      c.gainAb(id, `absorbed from ${sp.foe}`, lv);
      c.log(`You absorbed ${name} from ${sp.foe}, at level ${lv}: where they had it. It needs a year to settle before you can take another.`, "power");
    } else {
      c.gainAb(id, `absorbed from ${sp.foe}`, 1);
      l.flags.echoes = (l.flags.echoes ?? 0) + 1;
      l.stats.mood = clamp(l.stats.mood - 6);
      c.log(`Your soul didn't take ${name} cleanly: it came in at level 1, and something of ${sp.foe} came with it. Sometimes you catch yourself thinking like ${nat ? `someone ${NATURES[nat].name.toLowerCase()}` : "them"} (an echo; mood −6).`, "bad");
    }
  } else if (kind === "devour" && sp.devour) {
    const ratio = Math.max(0.3, Math.min(3, sp.power));
    const was = l.flags.feast ?? 1;
    l.flags.feast = Math.round(Math.min(4, was * (1 + 0.04 * ratio)) * 1000) / 1000;
    // Fully healed, as far as your wounds let you be (body.ts healthCap).
    l.stats.health = healthCap(l);
    l.karma = (l.karma ?? 0) - 4;
    const tk: NatureId | "beast" = sp.animal ? "beast" : (nat ?? "calm");
    const taste = TASTES[tk];
    taste.apply(l);
    l.flags[`taste:${tk}`] = (l.flags[`taste:${tk}`] ?? 0) + 1;
    l.flags.hunger = Math.min(100, (l.flags.hunger ?? 0) + 15);
    // Only a devourer's own skill pulls a skill out of what it eats.
    const eater = l.abilities.some((a) => ["devourer", "abyssal-maw"].includes(a.id));
    const best = eater ? sp.skills[0] : undefined;
    if (best) c.gainAb(best, `devoured from ${sp.foe}`, 3);
    if (who) {
      who.alive = false;
      who.note = `devoured at ${l.age}`;
    }
    c.log(
      `You devoured ${sp.foe}. Power ×${was.toFixed(2)} → ×${l.flags.feast.toFixed(2)} from feasting${best ? `, and ${abilityDef(best)?.name ?? best} at level 3` : ""}. ${taste.text} ${l.stats.health >= 100 ? "Fully healed." : `Healed as far as your wounds allow (${l.stats.health}).`} Hunger ${l.flags.hunger}/100. It stains you (karma −4).`,
      "death",
    );
  } else if (kind === "bind" && canBind(l, sp)) {
    if (named(sp.foe)) l.flags[bindKey(sp.foe)] = 1;
    l.tally = { ...(l.tally ?? {}), bound: (l.tally?.bound ?? 0) + 1 };
    const p = c.addPerson("follower", { age: c.int(17, 50), bond: 30, tier: Math.max(1, c.tier() - 1), note: `bound after a fight (once ${sp.foe})`, ...(nat ? { nature: nat } : {}) });
    remember(l, p, "You beat them and made them serve you.", { fear: 60, grudge: nat === "proud" || nat === "cruel" ? 30 : 5 });
    c.log(`${sp.foe} kneels. They'll serve you as ${p.name}, out of fear more than loyalty: keep them close, or they'll go.`, "power");
  } else if (kind === "seal" && (id === "page" || id === "self")) {
    // Since 0.34: seal them into your grimoire or into yourself (sealing.ts).
    sealFromSpoils(c, sp, id);
  } else if (kind === "ask" && !sp.animal) {
    const unseen = mapOf(c.w.id).filter((s) => !l.found.includes(`spot:${s.id}`));
    if (unseen.length && c.chance(0.85)) {
      const s = c.pick(unseen);
      l.found.push(`spot:${s.id}`);
      c.log(`To keep their life, ${sp.foe} told you about ${s.name}. It's on your map now.`, "good");
    } else c.log(`${sp.foe} didn't know anything you didn't.`);
  } else if (kind === "spare") {
    l.karma = (l.karma ?? 0) + 1;
    const how: Partial<Record<NatureId, Partial<Record<"trust" | "fear" | "respect" | "grudge", number>>>> = {
      honourable: { respect: 20, trust: 15 },
      kind: { trust: 25, respect: 10 },
      calm: { respect: 18, trust: 8 },
      proud: { grudge: 15, respect: 10 },
      cruel: { grudge: 18 },
      zealous: { grudge: 10, respect: 6 },
      craven: { fear: 15, trust: 6 },
      greedy: { fear: 10, trust: 4 },
      cunning: { respect: 6 },
      reckless: { respect: 15 },
    };
    const d = nat ? (how[nat] ?? {}) : { trust: 10 };
    if (who) remember(l, who, "You beat them and let them go.", d);
    else if (!sp.animal && sp.power >= 0.6 && c.chance(0.45)) {
      // Someone worth remembering: they tell you their name, and you may see them again.
      const role = (d.grudge ?? 0) >= 15 ? "rival" : "friend";
      const p = c.addPerson(role, { age: l.age + c.int(-5, 12), bond: role === "rival" ? 25 : 45, tier: Math.max(1, c.tier() - 1), note: `once ${sp.foe}`, ...(nat ? { nature: nat } : {}) });
      remember(l, p, "You beat them and let them go.", d);
      c.log(`You let ${sp.foe} go. Before they left they told you their name: ${p.name}. ${role === "rival" ? "Being spared shamed them. They'll be back." : "You may see them again."} (karma +1)`, "good");
      return;
    }
    c.log(`You let ${sp.foe} go (karma +1).`, "good");
  } else if (kind === "finish") {
    l.karma = (l.karma ?? 0) - 2;
    if (who) {
      who.alive = false;
      who.note = `killed by you at ${l.age}`;
      c.log(`You finished ${sp.foe} (karma −2).`, "death");
      return;
    }
    if (!sp.animal && c.chance(0.3)) {
      // Someone saw, or someone loved them.
      const kinN: NatureId = c.pick(["proud", "zealous", "cruel", "calm"]);
      const p = c.addPerson("rival", { age: l.age + c.int(-6, 6), bond: 10, tier: Math.max(1, c.tier()), note: `family of ${sp.foe}`, nature: kinN });
      remember(l, p, `You killed ${sp.foe}, who was family to them.`, { grudge: 70 });
      c.log(`You finished ${sp.foe} (karma −2). Somewhere, ${p.name}, who was family to them, swears to find you.`, "death");
      return;
    }
    c.log(`You finished ${sp.foe} (karma −2).`, "death");
  } else c.log(`You left ${sp.foe} where they fell.`);
}

/** What a beaten foe can still give, given who they were. */
export function spoilsExtras(foe: { nature?: string; who?: string; name: string; kind?: string; tags?: string[] }, yielded: boolean): Pick<Spoils, "nature" | "who" | "yielded" | "animal" | "tags" | "kind"> {
  return {
    ...(foe.nature ? { nature: foe.nature } : {}),
    ...(foe.tags?.length ? { tags: foe.tags.slice(0, 6) } : {}),
    ...(foe.kind ? { kind: foe.kind } : {}),
    ...(foe.who ? { who: foe.who } : {}),
    ...(yielded ? { yielded: true } : {}),
    ...(isAnimal(foe) ? { animal: true } : {}),
  };
}

export type { Person };
