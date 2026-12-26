/**
 * Where and how you're born (since 0.33). The start screen lets everyone choose, or leave both to chance: the
 * town you're born in (any town of the world that isn't hidden) and the circumstances of the birth, each with a
 * small, honest effect. Neither changes the family, clan, people, name or year you chose or spun.
 */
import { clamp, type Ctx, type WorldId } from "./core.ts";
import { PLACES, type Place } from "./places.ts";

export interface Birth {
  id: string;
  name: string;
  jp: string;
  blurb: string;
  /** What it does, in numbers, for the start screen. */
  does: string;
  apply: (c: Ctx) => void;
}

const gain = (c: Ctx, k: "body" | "mind" | "spirit" | "control" | "charm" | "mood", n: number) => {
  c.l.stats[k] = clamp(c.l.stats[k] + n);
};

export const BIRTHS: Birth[] = [
  {
    id: "quiet",
    name: "A quiet home",
    jp: "静",
    blurb: "Nothing happened the night you were born, and everyone was glad of it.",
    does: "Mood +10",
    apply: (c) => gain(c, "mood", 10),
  },
  {
    id: "storm",
    name: "In a storm",
    jp: "嵐",
    blurb: "Thunder shook the shutters all night, and you never cried once.",
    does: "Spirit +4, control +2",
    apply: (c) => {
      gain(c, "spirit", 4);
      gain(c, "control", 2);
    },
  },
  {
    id: "star",
    name: "Under a falling star",
    jp: "星",
    blurb: "A star came down over the hills as you came into the world. People still talk about it.",
    does: "Potential +0.05, renown +5",
    apply: (c) => {
      c.l.potential = Math.round((c.l.potential + 0.05) * 100) / 100;
      c.l.renown += 5;
    },
  },
  {
    id: "road",
    name: "On the road",
    jp: "道",
    blurb: "Born in a cart between two towns, and carried from one to the other.",
    does: "Charm +3, mind +2",
    apply: (c) => {
      gain(c, "charm", 3);
      gain(c, "mind", 2);
    },
  },
  {
    id: "war",
    name: "In wartime",
    jp: "戦",
    blurb: "You were born to the sound of drums, in a year everyone wants to forget.",
    does: "Body +4, mood −10",
    apply: (c) => {
      gain(c, "body", 4);
      gain(c, "mood", -10);
    },
  },
  {
    id: "temple",
    name: "In a temple",
    jp: "寺",
    blurb: "Your mother sheltered in a temple, and the priests sang you in.",
    does: "Karma +5, spirit +3",
    apply: (c) => {
      c.l.karma = (c.l.karma ?? 0) + 5;
      gain(c, "spirit", 3);
    },
  },
  {
    id: "doorstep",
    name: "Left on a doorstep",
    jp: "捨",
    blurb: "You were found on a doorstep at dawn, and the family that found you kept you.",
    does: "Body +2, mind +2, your parents' bond −15",
    apply: (c) => {
      gain(c, "body", 2);
      gain(c, "mind", 2);
      for (const p of c.l.people) if (p.role === "mother" || p.role === "father") p.bond = clamp(p.bond - 15);
    },
  },
  {
    id: "twin",
    name: "A twin",
    jp: "双",
    blurb: "You came second, a few minutes after someone who looks just like you.",
    does: "A twin, close to you",
    apply: (c) => {
      c.addPerson("sibling", { age: 0, bond: 85, note: "your twin" });
    },
  },
  {
    id: "loss",
    name: "Your mother died bringing you in",
    jp: "喪",
    blurb: "She held you once. You grew up with her name and not much else of her.",
    does: "Your mother is gone; spirit +5, mood −10",
    apply: (c) => {
      const m = c.l.people.find((p) => p.role === "mother");
      if (m) {
        m.alive = false;
        m.note = "died giving birth to you";
      }
      gain(c, "spirit", 5);
      gain(c, "mood", -10);
    },
  },
  {
    id: "hiding",
    name: "In hiding",
    jp: "隠",
    blurb: "Your family was in hiding when you were born, and learned to keep you quiet.",
    does: "Control +4",
    apply: (c) => gain(c, "control", 4),
  },
  {
    id: "feast",
    name: "Into a wealthy house",
    jp: "宴",
    blurb: "Born in the middle of a feast in a house with more rooms than people.",
    does: "Money +200, charm +2",
    apply: (c) => {
      c.l.money += 200;
      gain(c, "charm", 2);
    },
  },
  {
    id: "sickly",
    name: "Sickly but bright",
    jp: "弱",
    blurb: "Too small and too quiet, and nobody thought you'd live. You watched everything.",
    does: "Body −4, mind +6",
    apply: (c) => {
      gain(c, "body", -4);
      gain(c, "mind", 6);
    },
  },
  {
    // Since 0.34: the kinds of a world (becomings.ts) know you.
    id: "marked",
    name: "Marked",
    jp: "印",
    blurb: "Something old marked you the night you were born. Every world has a kind of its own, and a head who rules it; yours knows your name already.",
    does: "A third of the time you're born one of your world's kind; otherwise its head may call you from age 12, three times as often",
    apply: (c) => c.setFlag("marked", 1),
  },
];

export const birthDef = (id: string | undefined) => BIRTHS.find((b) => b.id === id);

/** The towns you can be born in: every town of the world that isn't hidden. */
export const birthPlaces = (w: WorldId): Place[] => PLACES[w].filter((p) => !p.hidden);

/** Born where and how (newLife): only towns and births that exist, else nothing changes. */
export function applyBirth(c: Ctx, where: string | undefined, how: string | undefined) {
  const { l } = c;
  const p = where ? birthPlaces(l.world).find((x) => x.id === where) : undefined;
  if (p) l.place = p.id;
  const b = birthDef(how);
  if (b) {
    l.birth = b.id;
    b.apply(c);
  }
  if (p || b) c.log(`${b ? `${b.name}${p ? "," : ""}` : "Born"}${p ? ` in ${p.name}` : ""}: ${b ? b.blurb : p!.blurb}`, "era");
}
