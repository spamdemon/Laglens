// Kakusei Life: the gods of the old myths, their favour, the grimoires only
// they can grant, the realms above the worlds, and the wall between worlds
// that the strongest can break. The gods follow the Greek, Norse and Egyptian
// myths as they were written down long ago, told with respect.
import { clamp, type ActionDef, type Ctx, type WorldId } from "./core.ts";
import { GODS, PANTHEONS, type GodDef } from "./skills-divine.ts";
import { abilityDef } from "./skills.ts";
import { rankIndex, RANKS, SCALE, soulMult } from "./universe.ts";
import { PLACES } from "./places.ts";
import { crossroadsOpen, gainAb } from "./systems.ts";
import { rating, world } from "./engine.ts";
import { WORLDS } from "./worlds/index.ts";
import { karma } from "./karma.ts";
import { ascentActions } from "./ascent.ts";
import { folkFavour } from "./folk.ts";
import { arrive, intrudeActions, WILLS } from "./intrude.ts";
import { hasChallenge } from "./challenges.ts";

export const godOf = (id: string) => GODS.find((g) => g.id === id);
export const favourOf = (l: { favour?: Record<string, number> }, id: string) => l.favour?.[id] ?? 0;

/** Favour at which a god blesses you, and at which they'd grant a grimoire to one who proves themselves. */
export const BLESS_AT = 30;
export const GRIMOIRE_AT = 60;
/** The gods share no more than this many blessings in one life. */
export const BLESSINGS_MAX = 3;
/** Universal rank needed to break the wall between worlds, and to fight a god or the First Binder to the death (both SSS). */
export const WALL_RANK = 8;
export const SLAY_RANK = 8;

const godBlessings = (c: Ctx) => c.l.abilities.filter((a) => abilityDef(a.id)?.from.includes("god") && abilityDef(a.id)?.kind === "blessing").length;
/** The grimoire the usual rule allows: one from a god's trial (not one won by beating a god, and not your own). */
const godGrimoire = (c: Ctx) =>
  c.l.abilities.find(
    (a) => abilityDef(a.id)?.kind === "grimoire" && a.id !== "own-grimoire" && !GODS.some((g) => g.grimoire === a.id && (c.l.flags[`slain:${g.id}`] || c.l.flags[`yielded:${g.id}`])),
  );

export function addFavour(c: Ctx, id: string, n: number) {
  const g = godOf(id);
  if (!g || n === 0) return;
  const l = c.l;
  l.favour ??= {};
  const before = favourOf(l, id);
  // Some peoples are dear to some gods: elves to all of them, dwarves to the smith and the thunderer.
  if (n > 0) n *= folkFavour(l, id);
  const after = clamp(Math.round((before + n) * 10) / 10, 0, 100);
  l.favour[id] = after;
  if (before < BLESS_AT && after >= BLESS_AT && godBlessings(c) < BLESSINGS_MAX && !c.ab(g.blessing))
    gainAb(c, g.blessing, `${g.name} has noticed you.`);
  if (before < GRIMOIRE_AT && after >= GRIMOIRE_AT) c.log(`${g.name}'s favour is warm on you now. A grimoire could be yours, if you go and prove yourself.`, "power");
}

/** What each kind of action does for which gods. */
const LIKES: [RegExp, Record<string, number>][] = [
  [/^train-body$/, { thor: 1, poseidon: 0.6 }],
  [/^train-energy$/, { ra: 1, isis: 0.6 }],
  [/^train-control$/, { odin: 0.5, athena: 0.4 }],
  [/^study$/, { athena: 1, thoth: 1, odin: 0.5 }],
  [/^read:/, { thoth: 1.5, odin: 1, athena: 0.6 }],
  [/^engrave:/, { hephaestus: 1.5, odin: 0.6 }],
  [/^buy:/, { hermes: 0.6, hephaestus: 0.8 }],
  [/^travel:/, { hermes: 1.5, poseidon: 1 }],
  [/^(spar|trouble|rival|arena|cross:duel)/, { thor: 0.8, set: 0.8, freyja: 0.4 }],
  [/^work$/, { zeus: 0.5, tyr: 0.6 }],
  [/^promote$/, { zeus: 2.5, tyr: 0.5 }],
  [/^person:.*:(time|child|propose)$/, { freyja: 1.2, isis: 0.6 }],
  [/^deed:(help|give)$/, { tyr: 1.2, anubis: 1, thor: 0.4 }],
  [/^deed:heal$/, { isis: 1.5, anubis: 1.2 }],
  [/^deed:steal$/, { loki: 2, hermes: 1 }],
  [/^deed:extort$/, { set: 1.5, loki: 0.6 }],
  [/^race-train$/, { osiris: 0.6 }],
];

/** After an action: the gods who care about it notice. */
export function favourFor(c: Ctx, actionId: string) {
  for (const [re, gods] of LIKES) if (re.test(actionId)) for (const [g, n] of Object.entries(gods)) addFavour(c, g, n);
}

/** Once a year: brushes with death and the dead you've lost. */
export function favourYear(c: Ctx) {
  const l = c.l;
  const brinks = l.flags.brinks ?? 0;
  const seen = l.flags.brinksSeen ?? 0;
  if (brinks > seen) {
    addFavour(c, "hades", 4 * (brinks - seen));
    addFavour(c, "hel", 2 * (brinks - seen));
    addFavour(c, "odin", brinks - seen);
    l.flags.brinksSeen = brinks;
  }
  const lost = l.people.filter((p) => !p.alive).length;
  const lostSeen = l.flags.lostSeen ?? 0;
  if (lost > lostSeen) {
    addFavour(c, "hel", 2 * (lost - lostSeen));
    addFavour(c, "anubis", lost - lostSeen);
    l.flags.lostSeen = lost;
  }
}

const atShrine = (c: Ctx) => PLACES[c.l.world].find((p) => p.id === c.l.place)?.services.includes("shrine") ?? false;
const uniNow = (c: Ctx) => rating(c.l, c.w) * SCALE[c.w.id] * soulMult(c.l);

/** Prayers, grimoire trials, the realms and your own grimoire: the Gods tab. */
export function divineActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  for (const g of GODS) {
    list.push({
      id: `god:pray:${g.id}`,
      group: "gods",
      label: `Pray to ${g.name}`,
      blurb: `${g.domain}. ${g.name} likes: ${g.likes.toLowerCase()}. At a shrine, or anywhere once the Crossroads is open to you.`,
      cost: 1,
      can: () => (l.age < 8 ? "From age 8" : c.flag(`prayed:${g.id}`) === c.year ? "Already this year" : atShrine(c) || crossroadsOpen(l) === true ? true : "At a shrine, or once the Crossroads is open"),
      run: (c) => {
        c.setFlag(`prayed:${g.id}`, c.year);
        addFavour(c, g.id, 4 + l.stats.charm / 40);
        c.log(`You prayed to ${g.name}. ${g.myth}`);
      },
    });
    list.push(grimoireTrial(c, g));
  }
  for (const [id, p] of Object.entries(PANTHEONS) as [GodDef["pantheon"], (typeof PANTHEONS)[GodDef["pantheon"]]][]) {
    const gods = GODS.filter((g) => g.pantheon === id);
    const best = gods.reduce((a, g) => (favourOf(l, g.id) > favourOf(l, a.id) ? g : a), gods[0]);
    list.push({
      id: `god:realm:${id}`,
      group: "gods",
      label: `Climb to ${p.realm}`,
      blurb: `${p.blurb} Needs 40 favour with one of ${p.name.toLowerCase()} and the Crossroads open. Once a life.`,
      cost: 2,
      can: () =>
        l.flags[`realm:${id}`] ? "You've been this life" : crossroadsOpen(l) !== true ? "The Crossroads isn't open to you yet" : favourOf(l, best.id) < 40 ? `Needs 40 favour with one of ${p.name.toLowerCase()}` : true,
      run: (c) => {
        l.flags[`realm:${id}`] = 1;
        for (const g of gods) addFavour(c, g.id, 6);
        c.log(`You climbed to ${p.realm}. ${best.name} met you there, and the others watched. You came down changed.`, "power");
        c.add("spirit", 2);
      },
    });
  }
  const slayable = (c: Ctx) => (crossroadsOpen(l) !== true ? "The Crossroads isn't open to you yet" : rankIndex(uniNow(c)) < SLAY_RANK ? `Needs rank ${RANKS[SLAY_RANK].name} now` : l.age < 18 ? "From age 18" : true);
  list.push({
    id: "god:binder",
    group: "gods",
    label: "Hunt the First Binder",
    blurb: "The First Binder made every grimoire there is, from the bark of the World Tree and the ink of a dead star. Kill them and the knack to bind grimoires passes to you. A fight to the death.",
    cost: 3,
    can: () => (c.ab("grimoire-binder") ? "You can already bind grimoires" : c.flag("binderTried") === c.year ? "Once a year" : slayable(c)),
    run: (c) => {
      c.setFlag("binderTried", c.year);
      const power = Math.max(RANKS[SLAY_RANK].at * 1.25, uniNow(c) * (1.1 + c.rand() * 0.2));
      const r = c.fight({ name: "the First Binder", rating: power, tags: ["divine", "spirit"] }, { lethal: 0.35, universal: true, title: "The First Binder" });
      if (r.won) {
        gainAb(c, "grimoire-binder", "The First Binder's last page turned to you.");
        karma(c, -5);
        c.log("The First Binder fell, and every grimoire in every world shivered at once.", "power");
      }
    },
  });
  list.push(...ascentActions(c));
  list.push({
    id: "god:own",
    group: "gods",
    label: "Write a grimoire of your own",
    blurb: "Only one who killed a god, or the First Binder, can bind a grimoire of their own.",
    cost: 2,
    can: () => (c.ab("own-grimoire") ? "You've written yours" : c.ab("grimoire-binder") ? true : "Kill a god or the First Binder first"),
    run: (c) => {
      gainAb(c, "own-grimoire", "You took what you'd won and wrote your own name on the first page.");
    },
  });
  for (const to of WORLDS) if (to.id !== l.world) list.push(wallBreak(c, to.id));
  list.push(...intrudeActions(c));
  return list;
}

function grimoireTrial(c: Ctx, g: GodDef): ActionDef {
  const { l } = c;
  const d = abilityDef(g.grimoire)!;
  return {
    id: `god:seek:${g.id}`,
    group: "gods",
    label: `Seek ${d.name} from ${g.name}`,
    blurb: `${d.blurb} Grimoires come only from the gods. Fight the god's avatar for it. By the usual rule one grimoire a life; beat a god, or make one yield, for more.`,
    cost: 2,
    // Since 0.33 a grimoire you hold can't be sought again (found in a playtest: Odin, who had yielded, kept handing
    // over the book he'd already given, a level each time).
    can: () =>
      l.abilities.some((a) => a.id === g.grimoire)
        ? `You already hold ${d.name}`
        : l.flags[`slain:${g.id}`]
          ? `${g.name} is dead: there's no one left to give it`
          : hasChallenge(l, "onebook") && l.abilities.some((a) => abilityDef(a.id)?.kind === "grimoire")
            ? "One Book: the first grimoire you hold is the only one"
            : godGrimoire(c)
        ? "One grimoire a life by the usual rule: beat a god or make one yield for more"
        : l.age < 16
          ? "From age 16"
          : favourOf(l, g.id) < GRIMOIRE_AT
            ? `Needs ${GRIMOIRE_AT} favour with ${g.name} (${Math.floor(favourOf(l, g.id))} now)`
            : crossroadsOpen(l) !== true
              ? "The Crossroads isn't open to you yet"
              : true,
    run: (c) => {
      const power = Math.max(400, uniNow(c) * (1.05 + c.rand() * 0.2));
      const r = c.fight({ name: `the avatar of ${g.name}`, rating: power, tags: ["divine"] }, { lethal: 0.1, universal: true, title: `${g.name}'s trial` });
      if (r.won) {
        gainAb(c, g.grimoire, `${g.name} put the grimoire in your hands.`);
        addFavour(c, g.id, 10);
      } else if (c.l.alive) {
        addFavour(c, g.id, -15);
        c.log(`${g.name}'s avatar beat you. The favour cooled; earn it back and try again.`, "bad");
      }
    },
  };
}

function wallBreak(c: Ctx, to: WorldId): ActionDef {
  const { l } = c;
  const target = world(to);
  return {
    id: `wall:${to}`,
    group: "crossroads",
    label: `Break through into ${target.name}`,
    blurb: `Tear the wall between worlds with raw power and live on in ${target.name}. Your power comes with you, judged by its ladder; your path and place stay behind. ${l.flags[`leave:${to}`] || l.flags[`accepted:${to}`] ? `${WILLS[to].name} lets you in as a guest.` : `Uninvited, ${WILLS[to].name} holds back a quarter of your power and seals your strongest gift until it accepts you: ask leave first.`} Needs rank ${RANKS[WALL_RANK].name}.`,
    cost: 4,
    can: () => (rankIndex(uniNow(c)) < WALL_RANK ? `Needs rank ${RANKS[WALL_RANK].name} now` : l.age < 16 ? "From age 16" : true),
    run: (c) => crossWorld(c, to),
  };
}

/** Moves this life into another world, keeping its power on the one ladder. */
export function crossWorld(c: Ctx, to: WorldId) {
  const l = c.l;
  const from = c.w;
  const before = rating(l, from) * SCALE[from.id];
  // Race ids are seen from the home world: write down which world they came from.
  l.race = l.race
    .split("+")
    .map((p) => {
      const q = p.includes(":") ? p : `${from.id}:${p}`;
      return q.startsWith(`${to}:`) ? q.slice(to.length + 1) : q;
    })
    .join("+");
  l.crossed = [...(l.crossed ?? []), from.id];
  l.world = to;
  c.w = world(to);
  l.place = PLACES[to][0].id;
  l.path = null;
  for (const p of l.people) p.world ??= from.id;
  l.foreign = 0;
  l.foreign = Math.round(Math.max(0, before / SCALE[to] - rating(l, c.w)));
  if (c.chance(0.4)) c.wound(2, "arms", "burn");
  gainAb(c, "wall-breaker", "The wall gave.");
  karma(c, 0);
  c.log(`You tore through the wall between ${from.name} and ${c.w.name}, and stepped out at ${PLACES[to][0].name}. Here, your power is judged by a new ladder.`, "power");
  arrive(c, to);
}
