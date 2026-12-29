// Kakusei Life: the Far Reaches (since 0.27). Past the Crossroads and past
// the gods' realms lie six realms where the laws of the ten worlds wear thin:
// time, space and weight, the seams of things, unmaking and hunger, the
// stars, and the margin where stories are written. Each is ranked above every
// world, and each has its Legends: people of Kakusei's own, each a master of a
// far school. Beat a Legend and you take their signature move; ask, and some
// will teach you. Every name here is Kakusei's own.
import type { ActionDef, Ctx, Foe, Life, WorldId } from "./core.ts";
import type { StyleId } from "./styles.ts";
import { styleOf } from "./styles.ts";
import { rankOf, SCALE, soulMult } from "./universe.ts";
import { crossroadsOpen } from "./systems.ts";
import { rating } from "./engine.ts";
import { learnMove, moveDef } from "./moves.ts";
import { riseTo, TIER_AT } from "./core.ts";

export interface Realm {
  id: string;
  name: string;
  jp: string;
  school: string;
  /** Universal power where this realm starts. */
  floor: number;
  blurb: string;
}

export interface Legend {
  id: string;
  name: string;
  title: string;
  realm: string;
  /** Universal power, against the realm's floor. */
  power: number;
  moves: string[];
  tags: string[];
  speed: number;
  blurb: string;
  /** Will teach someone who asks nicely, with the odds against them. */
  teaches: number;
  /** How they fight (styles.ts). Since 0.36. */
  style: StyleId;
}

export const FAR_REALMS: Realm[] = [
  { id: "hourglass", name: "Hourglass Harbour", jp: "砂時計港", school: "Time", floor: 20000, blurb: "A port where ships come in before they set out. Time runs in eddies here; the masters of the Held Second keep it." },
  { id: "folded", name: "The Folded Isles", jp: "折島", school: "Space and weight", floor: 30000, blurb: "Islands folded into each other like paper. Up, down, near and far are suggestions." },
  { id: "seam", name: "The Seam", jp: "綻び", school: "Endings", floor: 45000, blurb: "A grey country where you can see where everything comes apart, and who decides it." },
  { id: "ash", name: "The Ash Throne", jp: "灰の玉座", school: "Unmaking and hunger", floor: 70000, blurb: "The ruins of an empire that unmade itself. Its tyrant came back. Its hunger never left." },
  { id: "forge", name: "The Star-Forge", jp: "星鍛冶", school: "Stars", floor: 120000, blurb: "A forge at the heart of a dying star, worked by the ones who light new ones." },
  { id: "margin", name: "The Margin", jp: "余白", school: "Authority", floor: 250000, blurb: "The white space at the edge of every story. Whoever writes here writes everyone." },
];

/** Since 0.36 every Legend fights one way (styles.ts), and you can see how before you face them. */
const LEGEND_STYLE: Record<string, StyleId> = { ilse: "counter", orrin: "hunter", teodor: "fortress", mira: "trickster", gensai: "onslaught", kiri: "hunter", haru: "executioner", vael: "sovereign", tide: "storm", gorrum: "onslaught", aster: "storm", sovereign: "sovereign", yoru: "counter", shiori: "trickster", sole: "sovereign" };

const L = (id: string, name: string, title: string, realm: string, mult: number, moves: string[], tags: string[], speed: number, teaches: number, blurb: string): Legend => ({
  id,
  name,
  title,
  realm,
  power: Math.round(FAR_REALMS.find((r) => r.id === realm)!.floor * mult),
  moves,
  tags,
  speed,
  teaches,
  blurb,
  style: LEGEND_STYLE[id] ?? "sovereign",
});

/** The Legends: Kakusei's own masters of each far school. */
export const LEGENDS: Legend[] = [
  L("ilse", "Ilse Varn", "the Clockwarden", "hourglass", 1.1, ["held-second", "breath-back", "quickened-hour", "foreseen-hour"], ["time"], 1.2, 0.35, "Keeper of the harbour's hours. She stops the second, turns it back, or runs it fast, and she's never once been surprised."),
  L("orrin", "Lord Orrin", "of the Still Hour", "hourglass", 1.45, ["held-second", "years-catch-up", "knit-flesh", "gnash"], ["time", "regen", "flesh"], 1.3, 0.1, "A pale lord who drinks the stopped second. In the time he holds, he walks up to you and feeds."),
  L("teodor", "Teodor Kass", "the Ward Surgeon", "folded", 1.1, ["rearranging-ward", "place-swap", "cut-across", "severing-room"], ["space"], 1.1, 0.3, "Inside his ward he moves anything anywhere, you included, in pieces if he likes. He calls it surgery."),
  L("mira", "Mira Lightpalm", "who Takes the Weight", "folded", 1.0, ["weightless-touch", "well-pull", "heavy-hand"], ["gravity"], 1.15, 0.45, "One touch and you weigh nothing, and the ground lets go of you. She's kind. She's also very good."),
  L("gensai", "Gensai", "the Blind Monk", "folded", 1.5, ["heavy-hand", "well-pull", "falling-star"], ["gravity"], 0.95, 0.25, "Blind since birth, he feels where everything's heavy. When he's displeased, the sky comes down on it."),
  L("kiri", "Kiri", "of the Seams", "seam", 1.15, ["see-seams", "seam-cut", "cut-across"], ["death"], 1.25, 0.2, "She sees the lines where things come apart. Cut along one with anything, even a kitchen knife, and it does."),
  L("haru", "Haru Nagi", "the Quiet Boy", "seam", 1.4, ["feel-malice", "final-word"], ["death"], 1.0, 0.05, "A quiet boy who never fights. Anyone who means him harm, he feels; anyone he decides is finished, is."),
  L("vael", "Vael", "the Reborn Tyrant", "ash", 1.2, ["unmaking-gaze", "ruin-blade", "ninefold-ruin", "undying-body"], ["unmaking", "divine"], 1.15, 0.15, "The tyrant who unmade his own empire to end a war, and was born again two thousand years later, bored."),
  L("tide", "The Many-Mouthed Tide", "that Eats and Learns", "ash", 1.0, ["taste-take", "many-mouths", "knit-flesh"], ["hunger", "regen"], 1.05, 0.3, "A tide of something that tastes whatever it touches, and keeps what it tastes. It's friendly, which is worse."),
  L("gorrum", "Gorrum", "Eraser-Hand", "ash", 0.9, ["erasing-palm", "erase-gap", "erase-blow"], ["erasure"], 1.0, 0.5, "Whatever his right hand sweeps through is gone, and the space closes behind it. He isn't clever. He doesn't need to be."),
  L("aster", "Aster Vale", "the Star-Forger", "forge", 1.2, ["star-furnace", "nova-fist", "nebula-veil", "dying-star"], ["star"], 1.15, 0.3, "She hammers new stars out of old ones. Up close, she's as hot as one."),
  L("sovereign", "The Sovereign", "of the Last Light", "forge", 1.6, ["star-furnace", "dying-star", "falling-star", "wrath-heaven"], ["star", "divine"], 1.2, 0.08, "The last light of a universe that ended, still burning. It rules what the forge makes."),
  L("yoru", "Yoru", "the Boy Who Holds Back", "margin", 0.8, ["loosen-seal", "one-finger"], ["sealed"], 1.3, 0.2, "A schoolboy who seals his own strength so the world won't break. He'd rather go home. Loosen a seal and see."),
  L("shiori", "Grandmother Shiori", "the Margin-Writer", "margin", 1.3, ["margin-note", "page-rewritten", "last-page"], ["margin"], 1.2, 0.15, "She writes in the margins of stories. A note from her, and what happened didn't; a last page, and you're done."),
  L("sole", "The Sole One", "who Allows No Other", "margin", 1.8, ["unmaking-gaze", "ninefold-ruin", "undying-body", "final-word"], ["margin", "divine"], 1.25, 0.02, "A self so absolute it allows nothing else to be. Near it, your arts simply stop being true."),
];

export const legendDef = (id: string) => LEGENDS.find((x) => x.id === id);
export const realmOf = (id: string) => FAR_REALMS.find((x) => x.id === id);

/** Your power on the universal ladder, here and now. */
const uni = (l: Life, c: Ctx) => rating(l, c.w) * SCALE[c.w.id] * soulMult(l);

/** Every world and far realm by power: the most a world's own can reach, on the universal ladder. */
export function powerTable(): { id: string; name: string; power: number; rank: string; far: boolean }[] {
  const worlds = (Object.keys(SCALE) as WorldId[]).map((id) => ({ id, name: id, power: Math.round(SCALE[id] * TIER_AT[10]), rank: rankOf(SCALE[id] * TIER_AT[10]).name, far: false }));
  const far = FAR_REALMS.map((r) => ({ id: r.id, name: r.name, power: r.floor, rank: rankOf(r.floor).name, far: true }));
  return [...far, ...worlds].sort((a, b) => b.power - a.power);
}

/** Since 0.29 the Far Reaches open with your prime, one realm at a time: the age each realm lets you in. */
export const REACH_AGE = [21, 24, 27, 30, 35, 40];
/** Legends take challengers from this age (16 before 0.29). */
export const LEGEND_AGE = 20;

/** The least a Legend stands at against you, as a share of your universal power (plus up to 0.25 more). Since 0.29. */
export const LEGEND_RISE = 0.85;

function legendFoe(g: Legend): Foe {
  const big = g.power >= 100000;
  return {
    name: `${g.name}, ${g.title}`,
    rating: g.power,
    tags: g.tags,
    moves: g.moves,
    speed: g.speed,
    style: g.style,
    phase2: { note: `${g.name} stops holding back.`, heal: 25, boost: 1.1 },
    // Since 0.28 every Legend gets up once; the greatest twice.
    phases: [
      { note: `${g.name} gets up again. Not finished.`, heal: 45, boost: 1.12 },
      ...(big ? [{ note: `${g.name} rises a last time, and this time there's nothing held back.`, heal: 40, boost: 1.1 }] : []),
    ],
  };
}

/** The Far Reaches' actions (Crossroads tab). */
export function farActions(c: Ctx): ActionDef[] {
  const { l } = c;
  const list: ActionDef[] = [];
  const far = l.far ?? { realms: [], met: [] };
  const open = crossroadsOpen(l);
  FAR_REALMS.forEach((r, i) => {
    if (far.realms.includes(r.id)) return;
    const prev = FAR_REALMS[i - 1];
    list.push({
      id: `reach:enter:${r.id}`,
      group: "crossroads",
      label: `Go to ${r.name} (${r.jp})`,
      blurb: `${r.blurb} A far realm of ${r.school.toLowerCase()}, rank ${rankOf(r.floor).name}. You need half its power to get there and stay standing, and it opens from age ${REACH_AGE[i]}.`,
      cost: 1,
      can: () => {
        if (open !== true) return open;
        if (prev && !far.realms.includes(prev.id)) return `Reach ${prev.name} first`;
        if (l.age < REACH_AGE[i]) return `From age ${REACH_AGE[i]}: it doesn't open to the young`;
        const need = r.floor * 0.5;
        return uni(l, c) >= need ? true : `Needs ${Math.round(need).toLocaleString("en-GB")} universal power (you have ${Math.round(uni(l, c)).toLocaleString("en-GB")})`;
      },
      run: (cc) => {
        const f = (cc.l.far ??= { realms: [], met: [] });
        f.realms.push(r.id);
        cc.log(`You crossed into ${r.name}. ${r.blurb}`, "power");
      },
    });
  });
  for (const g of LEGENDS) {
    if (!far.realms.includes(g.realm)) continue;
    const beat = !!l.flags[`legend:${g.id}`];
    const sig = g.moves.find((m) => !(l.moves?.learned ?? []).includes(m));
    list.push({
      id: `legend:face:${g.id}`,
      group: "crossroads",
      label: `Face ${g.name}, ${g.title}`,
      blurb: `${g.blurb} Rank ${rankOf(g.power).name} (${g.power.toLocaleString("en-GB")}), and never much less than your match: a Legend rises to whoever comes. Fights ${styleOf(g.style)?.name.toLowerCase() ?? "its own way"} (${styleOf(g.style)?.how ?? ""}) with ${g.moves.map((m) => moveDef(m)?.name ?? m).join(", ")}.${sig ? ` Win and you take ${moveDef(sig)?.name ?? sig}.` : ""}`,
      cost: 2,
      can: () => {
        if (l.age < LEGEND_AGE) return `From age ${LEGEND_AGE}`;
        if (c.flag(`legendTry:${g.id}`) === c.year) return "Once a year";
        return true;
      },
      run: (cc) => {
        cc.setFlag(`legendTry:${g.id}`, cc.year);
        const f = (cc.l.far ??= { realms: [], met: [] });
        if (!f.met.includes(g.id)) f.met.push(g.id);
        // Since 0.29 a Legend rises to whoever comes: never less than 0.85× to 1.1× your universal power.
        const lf = legendFoe(g);
        riseTo(lf, uni(cc.l, cc) * (LEGEND_RISE + cc.rand() * 0.25));
        const rep = cc.fight(lf, { lethal: 0.3, universal: true, rounds: 10, terrain: "far", scenario: { kind: "boss" }, title: `Legend: ${g.name}, ${g.title}` });
        if (!rep.won) return;
        cc.l.flags[`legend:${g.id}`] = 1;
        cc.l.renown = Math.min(100, cc.l.renown + 5);
        const take = g.moves.find((m) => !(cc.l.moves?.learned ?? []).includes(m));
        if (take) {
          learnMove(cc.l, take);
          cc.log(`You beat ${g.name}, ${g.title}, and took ${moveDef(take)?.name ?? take} for yourself.`, "power");
        } else cc.log(`You beat ${g.name}, ${g.title}. There's nothing of theirs left you don't know.`, "power");
      },
    });
    if (sig)
      list.push({
        id: `legend:learn:${g.id}`,
        group: "crossroads",
        label: `Ask ${g.name} to teach you`,
        blurb: `${g.name} might teach you ${moveDef(sig)?.name ?? sig}. About ${Math.round(teachOdds(l, g) * 100)}% they say yes${beat ? " (you beat them: they respect that)" : ""}. Once a year.`,
        cost: 1,
        can: () => (c.flag(`legendAsk:${g.id}`) === c.year ? "Once a year" : l.age < 14 ? "From age 14" : true),
        run: (cc) => {
          cc.setFlag(`legendAsk:${g.id}`, cc.year);
          const f = (cc.l.far ??= { realms: [], met: [] });
          if (!f.met.includes(g.id)) f.met.push(g.id);
          if (cc.chance(teachOdds(cc.l, g))) {
            learnMove(cc.l, sig);
            cc.log(`${g.name} taught you ${moveDef(sig)?.name ?? sig}. It took the year. It was worth it.`, "power");
          } else cc.log(`${g.name} looked at you for a long time, and said no. Not yet.`, "bad");
        },
      });
  }
  return list;
}

function teachOdds(l: Life, g: Legend) {
  return Math.min(0.85, g.teaches + (l.flags[`legend:${g.id}`] ? 0.35 : 0) + Math.max(0, l.karma ?? 0) / 400 + l.stats.charm / 500);
}
