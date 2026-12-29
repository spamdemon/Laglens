// Kakusei Life: the Codex. Everything in the game, written up and searchable:
// worlds and their power, peoples, every skill with its uses and catch,
// fusions, runes, places, champions, ranks, the body and titles. Hidden books
// stay a question mark until you find them. Articles link to related ones;
// there's a What's new and a Questions section.
import { PIN_MAX } from "./dock.ts";
import { RARITY_NAME, type Life, type Rarity, type WorldId } from "./core.ts";
import { ABILITIES, abilityDef, EVOLUTIONS, fuseLevel, KIND_NAME, RECIPES, RUNES, SOURCE_NAME } from "./skills.ts";
import { CONDITIONS, KIND_NAME as WOUND_NAME } from "./body.ts";
import { ALL_CHAMPIONS, ceiling, RANKS, rankOf, SCALE } from "./universe.ts";
import { bloodOf } from "./races.ts";
import { booksOf, PLACES, SERVICE_NAME } from "./places.ts";
import { TITLES } from "./systems.ts";
import { WORLDS } from "./worlds/index.ts";
import { FORM_AGE, FORMS, formFits } from "./forms.ts";
import { HOUSE_ODDS, HOUSES, NAME_GIFTS, NAME_RARITIES, NAME_RARITY_NAME, nameRarity } from "./names.ts";
import { BEING_RISE, BEING_STEP, BEINGS, GOD_AGE, GOD_POWER, REALMS } from "./ascent.ts";
import { SPELLS, spellText } from "./spells.ts";
import { JOB_RANKS, JOBS } from "./jobs.ts";
import { folkByKey } from "./folk.ts";
import { ACCEPT_AT, WILLS } from "./intrude.ts";
import { GODS } from "./skills-divine.ts";
import { AFF_GRADES, DAYS, HIDE_ART, HIDE_IN, HIDE_MIND, KNOTS, LAST_HOUR, PACT_CAP, PRISONS, ROADS, SEAL_CAP, SEAL_MASTERS, SPIRIT_GRADES, SPIRIT_NAME, UNENDING_AT, WARDENS } from "./undying.ts";
import { BEING_ART, GOD_ART, HOW, PAGE_ART, PAGE_CAP, SELF_ART, SELF_CAP } from "./sealing.ts";
import { DEATHLESS_AT } from "./deathless.ts";
import { BREAK_MULT, BREAK_NAME, breakNeed, FORM_MULT, PEOPLE_GROWTH, POINT_CAP, SURGE_MAX, times } from "./mult.ts";
import { BUDGET, BUDGET_SLACK, spends } from "./budget.ts";
import { TALENTS } from "./spin.ts";
import { ART_AGE, ART_TRIES, artsOf, FEE, INBORN_ODDS } from "./arts.ts";
import { RIVAL_TRAITS } from "./rivals.ts";
import { WALLS } from "./walls.ts";
import { ELEMENT_MOVES, SPELL_GRADES } from "./elemspells.ts";
import { ELEMENTS, GRADES } from "./elements.ts";
import { PAGE_AT, SLOTS_MAX, TOME_SHAPES } from "./tomes.ts";
import { MILESTONES, REGIMEN_EDGE, REGIMENS } from "./regimens.ts";
import { STYLES } from "./styles.ts";
import { FLOOR_EDGE, HEAVEN_KARMA, HEAVENS, OUTER_AGE, OUTER_GODS, REALM_AGE, REALM_TIER, UNDERWORLDS } from "./realms.ts";
import { WALKED_EDGE } from "./legacy.ts";
import { SCENARIOS, TIME_FLOW, WORLD_JOBS } from "./worldways.ts";
import { CHAIN_STEPS, LEAD_ODDS, MISSION_RANKS, MISSION_RISE, OFFICES, RANK_NEED, RANK_PERKS, STIPEND } from "./missions.ts";
import { CURSES, isGodCurse } from "./curse-defs.ts";
import { PRICE } from "./skills-price.ts";
import { READ_CAP, READ_ODDS, READ_SOFT, RISE_EDGE } from "./battle.ts";
import { BLOW_CAP, BLOW_FLOOR, DODGE_CAP, MEND_CAP, WARD_CAP } from "./core.ts";
import { FAR_REALMS, LEGEND_AGE, LEGENDS, REACH_AGE } from "./legends.ts";
import { NATURES } from "./natures.ts";
import { CAST40, FATE_BOND, castOfWorld } from "./cast40.ts";
import { encounterList } from "./encounters.ts";
import { QUIRKS, STAGES } from "./chronicle.ts";
import { TOWN_ODDS, TOWN_WAYS, townGives, townTestName } from "./townways.ts";
import { HEAD_RISE, ORDER_AGE, ORDER_ART_RANK, ORDER_MERIT, ORDER_TIER, ordersOf, rankName } from "./orders.ts";
import { BLOODLINES, LINE_WEIGHT, WAKE_BRINK, WAKE_GRIEF, WAKE_LEVEL, WAKE_MATCH, WAKE_TIER, WAKE_WINS } from "./bloodlines.ts";
import { PAGE_EDGE, PAGE_MAX } from "./tomeking.ts";
import { PEOPLE_MOVES } from "./moves-v30.ts";
import { PAGE_CHANCE } from "./v30.ts";
import { CRESTS, EMBERS_MAX, PERKS } from "./legacy.ts";
import { BREAK_SCENES, CAST_GAP, PACES, PACE_DEFAULT, THREAD_KINDS } from "./threads.ts";
import { THREADS } from "./threads-all.ts";
import { CHALLENGES, CRUEL } from "./challenges.ts";
import { BIRTHS } from "./origins.ts";
import { SEEKERS } from "./reckoning.ts";
import { CAST } from "./threads-cast.ts";
import { SCHOOLS, SECRETS, STEPS, schoolsIn, stepId, stepOf, secretId } from "./schools.ts";
import { CATCH_NAME, SECRET_STAMINA, STEP_NAMES, WAYS, WAY_NAME, WAY_STAT } from "./schools-kit.ts";
import { SCHOOL_AGE, SCHOOL_MAX, SCHOOL_MAX_MIND, SCHOOL_OFFERS, TRIALS, riseLevel } from "./schools-play.ts";
import { BECOMINGS, CHALLENGE_TIER, HEAD_EDGE, HEAD_MULT, MARKED_BORN, PRICE_FX, RANK_MULT, RISE_MERIT, RISE_TIER, rankName as kindRank } from "./becomings.ts";

export type CodexCat =
  | "Worlds"
  | "Peoples"
  | "Evolutions"
  | "Skills"
  | "Fusions"
  | "Runes"
  | "Places"
  | "Books"
  | "Champions"
  | "Ranks"
  | "Body"
  | "Titles"
  | "Names"
  | "Clans"
  | "Ascent"
  | "Spells"
  | "Jobs"
  | "Undying"
  | "Growth"
  | "Ways"
  | "Fights"
  | "What's new"
  | "Questions";
export const CODEX_CATS: CodexCat[] = ["Worlds", "Peoples", "Evolutions", "Skills", "Fusions", "Runes", "Places", "Books", "Champions", "Ranks", "Body", "Titles", "Names", "Clans", "Ascent", "Spells", "Jobs", "Undying", "Growth", "Ways", "Fights", "What's new", "Questions"];

export interface CodexEntry {
  id: string;
  cat: CodexCat;
  title: string;
  sub?: string;
  rarity?: Rarity;
  body: string[];
  /** You have it, or have been there. */
  known?: boolean;
  /** Not found yet: shown as a question mark. */
  secret?: boolean;
  /** Ids of related articles. */
  related?: string[];
}

let base: CodexEntry[] | undefined;

function build(): CodexEntry[] {
  const out: CodexEntry[] = [];
  for (const w of WORLDS) {
    const c = ceiling(w.id);
    out.push({
      id: `world:${w.id}`,
      cat: "Worlds",
      title: w.name,
      sub: `${w.energy.name} · ${w.genre}`,
      body: [
        w.blurb,
        `${w.energy.name}: ${w.energy.blurb}`,
        `Ranks, weakest to strongest: ${w.tiers.join(", ")}${w.divine ? `, then ${w.divine}` : ""}.`,
        `On the one ladder: this world's scale is ×${SCALE[w.id]}. Its strongest reach ${rankOf(c.top).name}; its gods, ${rankOf(c.divine).name}.`,
        `How it hurts and heals: ${w.body.rule}`,
      ],
      related: [`clans:${w.id}`, ...w.races.map((r) => `race:${w.id}/${r.id}`), ...PLACES[w.id].filter((p) => !p.hidden).slice(0, 3).map((p) => `place:${w.id}:${p.id}`)],
    });
    const total = w.origins.reduce((n, o) => n + o.weight, 0);
    const pctOf = (o: { weight: number }) => {
      const p = (o.weight / total) * 100;
      return `${p >= 10 ? Math.round(p) : Math.round(p * 10) / 10}%`;
    };
    out.push({
      id: `clans:${w.id}`,
      cat: "Clans",
      title: `Families of ${w.name}`,
      sub: `${w.origins.length} families to be born into · ${w.origins.filter((o) => o.clanArt).length} clans`,
      body: [
        "Who you're born to is spun at birth. Clans and old families pass to your children; the great clans are rarer, with stronger arts. No family is ever sold: there are no codes and no rolls.",
        ...w.origins.map((o) => {
          const art = o.clanArt ? abilityDef(o.clanArt) : undefined;
          const when = o.years ? ` From year ${o.years[0]} to ${o.years[1]}.` : "";
          return `${o.name} (${pctOf(o)}${o.rarity === "epic" ? ", a great clan" : o.clanArt ? ", a clan" : ""})${o.inherit ? ", passed down" : ""}: ${o.blurb.replace(/ Born with .*$/, "")}${art ? ` Art: ${art.name}. ${art.combat !== "Nothing in a fight." ? `${art.combat} ` : ""}${art.life !== "Nothing outside a fight." ? art.life : ""}` : ""}${when}`;
        }),
      ],
      related: [`world:${w.id}`, ...w.origins.filter((o) => o.clanArt).map((o) => `skill:${o.clanArt}`)],
    });
    for (const r of w.races) {
      const blood = bloodOf(w.id, r.id);
      const gift = abilityDef(blood.gift);
      out.push({
        id: `race:${w.id}/${r.id}`,
        cat: "Peoples",
        title: r.name === "Human" ? `Human (${w.name})` : r.name,
        sub: `${w.name} · lives about ${r.lifespan} years`,
        body: [
          r.blurb || "Ordinary people, and the most adaptable.",
          gift ? `Born with ${gift.name}: ${gift.combat} ${gift.life}` : "",
          `Race training: ${blood.train}`,
          ...folkLines(`${w.id}/${r.id}`),
          blood.awaken ? `Wakes into ${abilityDef(blood.awaken.into)?.name} at level 10 (${blood.awaken.needs}).` : "",
          "A child of two peoples is a hybrid: both gifts, plus Hybrid Vigor; parents from two worlds add Twin Currents.",
          `Evolves from age ${FORM_AGE[1]} into ${FORMS.filter((f) => f.stage === 1 && !f.of.includes("hybrid") && formFits({ world: w.id, race: r.id }, f)).map((f) => f.name).join(" or ")}.`,
        ].filter(Boolean),
        related: [
          `world:${w.id}`,
          `skill:${blood.gift}`,
          ...(blood.awaken ? [`skill:${blood.awaken.into}`] : []),
          ...FORMS.filter((f) => f.stage === 1 && !f.of.includes("hybrid") && formFits({ world: w.id, race: r.id }, f)).map((f) => `form:${f.id}`),
        ],
      });
    }
  }
  for (const d of ABILITIES) {
    out.push({
      id: `skill:${d.id}`,
      cat: "Skills",
      title: d.name,
      sub: `${RARITY_NAME[d.rarity]} ${KIND_NAME[d.kind].toLowerCase()}`,
      rarity: d.rarity,
      body: [
        d.blurb,
        `In a fight: ${d.combat}`,
        `In life: ${d.life}`,
        `Catch: ${d.limit}`,
        d.counter ? `Beaten by: ${d.counter}` : "",
        d.cost?.stamina ? `Costs ${d.cost.stamina} stamina a fight.` : "",
        d.cost?.life ? `Costs about ${d.cost.life} years of life each fight.` : "",
        `Comes from: ${d.from.map((f) => SOURCE_NAME[f]).join("; ")}.`,
        d.train ? `Practise: ${d.train}` : "",
        d.inherit ? "Children are born with it." : d.kind === "race" || d.kind === "blessing" ? "Stays with this life only." : "The soul can carry it into the next life.",
      ].filter(Boolean),
      related: [
        ...RECIPES.filter((r) => r.a === d.id || r.b === d.id || r.into === d.id).map((r) => `fuse:${r.a}+${r.b}`),
        ...EVOLUTIONS.filter((e) => e.from === d.id || e.into === d.id).map((e) => `evolve:${e.from}`),
        ...(d.from.includes("form") ? [`form:${d.id}`] : []),
        ...schoolLinks(d.id),
      ],
    });
  }
  for (const r of RECIPES) {
    const a = abilityDef(r.a)!;
    const b = abilityDef(r.b)!;
    const into = abilityDef(r.into)!;
    out.push({
      id: `fuse:${r.a}+${r.b}`,
      cat: "Fusions",
      title: `${a.name} + ${b.name} → ${into.name}`,
      sub: RARITY_NAME[into.rarity],
      rarity: into.rarity,
      body: [`Both at level ${fuseLevel(r.into)} or more. Both are used up; it can fail and cost a level of each.`, `${into.name}: ${into.blurb}`],
      related: [`skill:${r.a}`, `skill:${r.b}`, `skill:${r.into}`],
    });
  }
  for (const e of EVOLUTIONS) {
    const into = abilityDef(e.into)!;
    out.push({ id: `evolve:${e.from}`, cat: "Fusions", title: `${abilityDef(e.from)!.name} ⇒ ${into.name}`, sub: "Evolution", rarity: into.rarity, body: [`At level 10, with: ${e.needs}.`, `${into.name}: ${into.blurb}`], related: [`skill:${e.from}`, `skill:${e.into}`] });
  }
  for (const r of RUNES)
    out.push({
      id: `rune:${r.id}`,
      cat: "Runes",
      title: r.name,
      sub: `${RARITY_NAME[r.rarity]} rune${r.weapon ? " (weapons only)" : ""}`,
      rarity: r.rarity,
      body: [`In a fight: ${r.combat}`, `In life: ${r.life}`, `Catch: ${r.limit}`, "Engraved by an engraver for a fee, or by your own hand with Rune Carver and its pattern book."],
    });
  for (const w of WORLDS)
    for (const p of PLACES[w.id])
      out.push({
        id: `place:${w.id}:${p.id}`,
        cat: "Places",
        title: p.name,
        sub: `${w.name}${p.hidden ? " · hidden" : ""}`,
        body: [p.blurb, `Here: ${p.services.map((s) => SERVICE_NAME[s]).join(", ")}.`, p.hidden ? "Found by searching libraries, or open to anyone at rank 6." : ""].filter(Boolean),
        related: [`world:${w.id}`],
      });
  for (const w of WORLDS)
    for (const b of booksOf(w)) {
      if (b.kind !== "hidden") continue;
      const d = abilityDef(b.gives)!;
      out.push({ id: `book:${b.id}`, cat: "Books", title: b.title, sub: `${w.name} · ${RARITY_NAME[b.rarity]}`, rarity: b.rarity, body: [`A hidden book. It teaches ${d.name}: ${d.blurb}`], related: [`skill:${d.id}`] });
    }
  for (const ch of ALL_CHAMPIONS()) {
    const w = WORLDS.find((x) => x.id === ch.id.split("-")[0])!;
    out.push({
      id: `champ:${ch.id}`,
      cat: "Champions",
      title: ch.name,
      sub: `${ch.title} · ${w.name} · rank ${rankOf(ch.power).name}`,
      body: [ch.blurb, `Universal power ${ch.power.toLocaleString("en")}.`, `Skills: ${ch.abilities.map((a) => abilityDef(a)?.name).join(", ")}.`, "Met as an echo at the Crossroads."],
      related: [`world:${w.id}`, `rank:${rankOf(ch.power).id}`, ...ch.abilities.map((a) => `skill:${a}`)],
    });
  }
  for (const r of RANKS) out.push({ id: `rank:${r.id}`, cat: "Ranks", title: `Rank ${r.name}`, sub: `from ${r.at.toLocaleString("en")} universal power`, body: [r.blurb] });
  out.push({
    id: "rank:how",
    cat: "Ranks",
    title: "How the one ladder works",
    body: [
      "Every world rates power its own way. Universal power is your rating in your world times that world's scale, times your soul's weight from past lives.",
      `World scales: ${(Object.keys(SCALE) as WorldId[]).map((w) => `${WORLDS.find((x) => x.id === w)!.name} ×${SCALE[w]}`).join(", ")}.`,
      "Fights at home use your world's ladder; fights at the Crossroads use the one ladder.",
    ],
  });
  for (const [k, n] of Object.entries(WOUND_NAME)) out.push({ id: `wound:${k}`, cat: "Body", title: n, sub: "Wound", body: [woundText(k)] });
  for (const [k, c] of Object.entries(CONDITIONS)) out.push({ id: `cond:${k}`, cat: "Body", title: c.name, sub: "Condition", body: [c.blurb, `Cure: ${c.cure}`] });
  out.push({
    id: "body:stamina",
    cat: "Body",
    title: "Stamina",
    sub: "In fights",
    body: ["Every round costs stamina; big techniques cost more. Out of breath, you hit softer and dodge worse.", "Body, Breathing and skills like Deep Well or Bottomless Lungs raise it."],
  });
  for (const t of TITLES) out.push({ id: `title:${t.id}`, cat: "Titles", title: `«${t.name}»`, body: [t.blurb] });
  for (const f of FORMS) {
    const peoples = f.of.includes("hybrid")
      ? "Any hybrid"
      : WORLDS.flatMap((w) => w.races.filter((r) => formFits({ world: w.id, race: r.id }, f)).map((r) => (r.name === "Human" ? `Human (${w.name})` : r.name))).join(", ");
    const next = FORMS.filter((g) => g.after === f.id);
    const prev = f.after ? FORMS.find((g) => g.id === f.after) : undefined;
    out.push({
      id: `form:${f.id}`,
      cat: "Evolutions",
      title: f.name,
      sub: `${f.stage === 1 ? "First" : f.stage === 2 ? "Second" : "Deathless"} form · ${peoples.length > 60 ? `${peoples.slice(0, 57)}...` : peoples}`,
      rarity: f.stage === 1 ? "rare" : f.stage === 2 ? "epic" : "legendary",
      body: [
        f.blurb,
        `In a fight: ${f.combat}`,
        `In life: ${f.life}`,
        `Catch: ${f.limit}`,
        `Needs: ${f.needs}, from age ${FORM_AGE[f.stage]}.`,
        f.stage === 3
          ? "Grows out of either of your people's second forms. It ends the Blood road to the Undying: old age can't take you and the years stop wearing you down, but no more children are born to you."
          : prev
            ? `Grows out of ${prev.name}.`
            : `Grows into ${next.map((g) => g.name).join(" or ")}.`,
        `For: ${peoples}. One first form a life, and only its own second form after it. A form stays with this life.`,
      ],
      related: [
        ...(prev ? [`form:${prev.id}`] : []),
        ...next.map((g) => `form:${g.id}`),
        ...WORLDS.flatMap((w) => w.races.filter((r) => !f.of.includes("hybrid") && formFits({ world: w.id, race: r.id }, f)).map((r) => `race:${w.id}/${r.id}`)),
      ],
    });
  }
  for (const r of NAME_RARITIES) {
    const houses = Object.entries(HOUSES)
      .filter(() => r === "epic" || r === "legendary" || r === "mythic")
      .map(([wid, h]) => `${h[r as "epic" | "legendary" | "mythic"]} (${WORLDS.find((x) => x.id === wid)!.name})`);
    const everyday = WORLDS.flatMap((w) => w.names.family.filter((n) => nameRarity(n) === r));
    out.push({
      id: `names:${r}`,
      cat: "Names",
      title: `${NAME_RARITY_NAME[r]} family names`,
      sub: r === "common" || r === "uncommon" || r === "rare" ? "Everyday names" : `About ${HOUSE_ODDS[r] * 100}% of births in each world`,
      rarity: r,
      body: [
        houses.length ? `The old houses: ${houses.join(", ")}.` : `For example: ${everyday.slice(0, 8).join(", ")}.`,
        `Gifts a ${NAME_RARITY_NAME[r].toLowerCase()} name can give: ${NAME_GIFTS[r].map((g) => `${g.name} (${g.life !== "Nothing outside a fight." ? g.life : g.combat})`).join("; ")}`,
        "A name's gift never changes, and children are born with it. Names are never sold: there are no codes and no rolls.",
      ],
      related: [...NAME_GIFTS[r].map((g) => `skill:${g.id}`), "faq:names"],
    });
  }
  out.push(...ascentEntries(), ...undyingEntries(), ...growthEntries(), ...waysEntries(), ...battleEntries(), ...peopleEntries(), ...v30Entries(), ...v31Entries(), ...v32Entries(), ...v33Entries(), ...NEWS, ...FAQ);
  return out;
}

/** Since 0.26: power grows by multiplying, and what multiplies it. */
function growthEntries(): CodexEntry[] {
  const peopleName = (key: string) => {
    const [wid, rid] = key.split("/");
    if (wid === "*") return "Humans (every world)";
    const w = WORLDS.find((x) => x.id === wid);
    return `${w?.races.find((r) => r.id === rid)?.name ?? rid} (${w?.name ?? wid})`;
  };
  return [
    {
      id: "growth:times",
      cat: "Growth",
      title: "Growing by ×, not by +",
      sub: "How power grows · 倍",
      body: [
        "Your stats top out at 100, but your power doesn't stop there. Everything that makes you stronger in a lasting way multiplies your power instead of adding a few percent: your people, your breakthroughs, coming back from the brink, your form and your arts. The sheet's Growth card shows each of them and the product.",
        "Multipliers stack: a ×1.3 people with three ×1.2 breakthroughs and a ×1.6 form is ×1.3 × 1.2 × 1.2 × 1.2 × 1.6, about ×3.6. So training in a hard world never leaves you stuck at the top.",
        "A world's ceiling still holds until you've broken it; past it, growth multiplies what you have.",
      ],
      related: ["growth:breaks", "growth:surges", "growth:peoples", "growth:talent", "growth:cap"],
    },
    {
      id: "growth:talent",
      cat: "Growth",
      title: "Talent",
      sub: "A spin slot · 才",
      body: [
        "Talent multiplies everything training gives your body, energy, control and mind. You spin it at birth, like your family and your gift.",
        ...TALENTS.map((t) => `${t.name}: ${times(t.pct / 100)} (${t.weight} in 100 births).`),
        "Talent never changes in a life. It speeds training; it doesn't raise a ceiling.",
      ],
      related: ["growth:times", "faq:spin"],
    },
    {
      id: "growth:breaks",
      cat: "Growth",
      title: "Breakthroughs",
      sub: "Training never stops paying · 破",
      body: [
        `From 16, a third of every training session fills the breakthrough bar, and all of it once that stat is at its peak. The first breakthrough needs ${breakNeed(0)}, then ${breakNeed(1)}, ${breakNeed(2)} and so on.`,
        ...WORLDS.map((w) => `${w.name}: ${BREAK_NAME[w.id]}, ${times(BREAK_MULT[w.id])} each.`),
        "There's no limit to how many you can have.",
      ],
      related: ["growth:times"],
    },
    {
      id: "growth:surges",
      cat: "Growth",
      title: "Back from the brink",
      sub: "Surges · 甦",
      body: [
        `Come back from a real fight with almost nothing left (not a spar) and you come back stronger: each surge multiplies your power by your people's surge, up to ${SURGE_MAX} surges a life.`,
        "Since 0.33 only a fight against someone near your strength counts, and most peoples surge ×1.01; the peoples built for it far more, the star-born most of all (see Peoples' growth). It's never worth dying for: lethal fights stay lethal.",
      ],
      related: ["growth:peoples", "growth:times"],
    },
    {
      id: "growth:peoples",
      cat: "Growth",
      title: "Peoples' growth",
      sub: "What each people is born with",
      body: [
        "Every people multiplies its power from birth, and surges by its own amount. Peoples not listed are ×1, surging ×1.01. A hybrid takes the middle of its two peoples.",
        ...PEOPLE_GROWTH.map((g) => `${peopleName(g.key)}: ${times(g.x)}, surge ${times(1 + g.surge)}. ${g.why}`),
        `A people's forms multiply on top: first form ${times(FORM_MULT[1])}, second ${times(FORM_MULT[2])}, deathless third ${times(FORM_MULT[3])} (the highest you have counts).`,
        "Since 0.34 every people is on one budget (see One budget), and the numbers above came out of it.",
      ],
      related: ["growth:budget", "growth:surges", "growth:times"],
    },
    {
      id: "growth:budget",
      cat: "Growth",
      title: "One budget",
      sub: "Every people spends the same · 均",
      body: [
        `Since 0.34 every people spends the same budget, ${BUDGET} points (give or take ${BUDGET_SLACK}), in its own way. Before, each people's edge was set on its own: a bot that plays the same careful life for every people found the Star-born growing nearly twice as fast as humans while Souls, Tengu and Merfolk fell behind.`,
        "Growth: ×1.25 costs 10. Surges: ×1.05 a surge costs 5. Years: four times a human's span costs 3. Gifts: what the race gift and its awakening do. Choice: every first or second form past two of each to choose from costs 1.5 (humans have four of each, every other people three).",
        "So a people that lives for centuries grows a little more slowly, and one that burns brightest lives hard and not long. Humans grow ×1.15 since 0.34 (they were ×1, the weakest people in every world) and choose between the most forms.",
        ...spends().map((p) => `${p.name}: ${p.total} (growth ${p.grow}, surges ${p.surge}, years ${p.years}, gifts ${p.gifts}, choice ${p.choice}).`),
        "Also since 0.34: presence from a form (\"your presence weighs 20% more\") counts as 20 points of presence in a fight, and healing \"20% faster\" gives 6 more health a year (a rest gives 30). Both used to add a fifth of a point, which did nothing.",
        "More forms since 0.34: every people has a third road (a first form and the second form after it) and a second deathless form, and humans a fourth road. Each form's page says what opens it.",
      ],
      related: ["growth:peoples", "form:f-wayworn", "form:f3-ever-wanderer"],
    },
    {
      id: "growth:arts",
      cat: "Growth",
      title: "Each world's arts",
      sub: "Three in every world · 技",
      body: [
        `Every world has three arts of its own: one that multiplies your power (half its × at level 1, all of it at level 10), one that guards or mends, and one that senses. A world's art used in another world keeps its home world's strength.`,
        `Born with one: a spin can land on one (about 3 births in 10), and an unspun life has a ${Math.round(INBORN_ODDS * 100)}% chance.`,
        `Learn one: from ${ART_AGE}, seek a master on the World tab. It costs 2 actions and a fee (${FEE.rare} for rare, ${FEE.epic} for epic, ${FEE.legendary} for legendary); a failed try makes the next likelier, and by try ${ART_TRIES} the master always takes you on. Some of each world's stories teach one too.`,
        ...WORLDS.map((w) => `${w.name}: ${artsOf(w.id).map((a) => `${a.name}${a.mult ? ` (up to ${times(a.mult)})` : ""}`).join(", ")}.`),
      ],
      related: ["growth:times", "ways:sense"],
    },
    {
      id: "growth:cap",
      cat: "Growth",
      title: `Never more than ${POINT_CAP} points`,
      sub: "Action and social points · 限",
      body: [
        `However many skills, perks and titles add action points or social points, you never have more than ${POINT_CAP} of either in a year. Free training sessions are capped at ${POINT_CAP} too.`,
      ],
      related: ["faq:pace"],
    },
  ];
}

/** Since 0.26: each world's own time, stories, trades and rivals, and sensing. */
/** A school step's neighbours and the schools page (since 0.39). */
function schoolLinks(id: string): string[] {
  const st = stepOf(id);
  if (!st) return id.startsWith("secret-") ? ["ways:schools"] : [];
  return [...(st.n > 0 ? [`skill:${stepId(st.school, st.n - 1)}`] : []), ...(st.n < STEPS - 1 ? [`skill:${stepId(st.school, st.n + 1)}`] : []), "ways:schools"];
}

function waysEntries(): CodexEntry[] {
  const out: CodexEntry[] = WORLDS.map((w) => {
    const flow = TIME_FLOW[w.id];
    const story = SCENARIOS.filter((x) => x.world === w.id);
    const jobs = WORLD_JOBS.filter((j) => j.worlds.includes(w.id));
    return {
      id: `ways:${w.id}`,
      cat: "Ways" as const,
      title: `${w.name}: its ways`,
      sub: `${flow.name} · 時`,
      body: [
        `${flow.blurb} ${flow.rate === 1 ? "A year here is a year anywhere." : `A year here ages you ${times(flow.rate)}, so a lifetime here lasts ${times(1 / flow.rate)} as long.`}`,
        ...story.map((x) => `Its story, ${x.name}: ${x.blurb} Three parts, years apart; each choice changes what comes next.`),
        `Its own trades: ${jobs.map((j) => `${j.name} (${j.blurb.replace(/\.$/, "")})`).join("; ")}.`,
        `Its arts: ${artsOf(w.id).map((a) => a.name).join(", ")}.`,
      ],
      related: [`world:${w.id}`, "growth:arts", "ways:rivals"],
    };
  });
  out.push(
    {
      id: "ways:rivals",
      cat: "Ways",
      title: "Rivals",
      sub: "They grow when you do · 敵",
      body: [
        "Now and then someone strong takes notice of you and becomes your rival: their own age, their own trait, sometimes their own art. They train while you do, and they keep pace: a rival is never far behind you or far ahead for long.",
        "A rival can awaken: one sudden jump in power. If they're within your sensing reach you feel it, and how far away they were.",
        "Face a rival from the Fight tab. Beat them and they come closer, wanting another go.",
        ...RIVAL_TRAITS.map((t) => `${t.name}: ${t.blurb} (grows ${times(t.growth)} a year while young)`),
      ],
      related: ["ways:sense"],
    },
    // Since 0.34: every world's kind to become, and its head.
    {
      id: "ways:becomings",
      cat: "Ways",
      title: "Becomings",
      sub: "A world's own kind, and its head · 成 · since 0.34",
      body: [
        "Every world has a kind of its own to become, the way that world's story tells it, and a head who rules it: a person you can meet, serve, live beside, defy, or face. Each kind has four ranks under its head.",
        `Ways in. The head calls you, in person (from 16 at tier 4, or from 12 if you were born Marked or are already of the kind): kneel, refuse (the kind tests you for five years), or ask for a year. The world's own turning (a Lantern demon's blood, the Black Lamp's dark motes) makes you the head's at once. Or you're born to it: the Marked birth does it ${Math.round(MARKED_BORN * 100)}% of the time, and now and then a life is born to it by chance.`,
        `Living with them: summons (go and win for merit and favour; stay home and the head notices), an audience a year (favour, and once a gift of the head's own power), and three scenes of the head's own story. Stand by them for merit, or keep something for yourself: every secret you keep makes the head 5% weaker if you ever face them. Out of favour, the head sends someone; a head whose blood is in you can burn you from inside.`,
        `Rising: a rank trial against the one whose seat you want, with merit ${RISE_MERIT.slice(1).join(", ")} and tier ${RISE_TIER.slice(1).join(", ")} for the second, third and fourth ranks. Growth by rank: ${RANK_MULT.map((m) => `×${m}`).join(", ")}; the head ×${HEAD_MULT}. Every rank has its price: ${PRICE_FX.join("; ")}.`,
        `Facing the head: from the last rank, or from outside at tier ${CHALLENGE_TIER}. The head fights at your own strength and up to ${Math.round((HEAD_EDGE[1] - 1) * 100)}% more. Win and take the power (you're the head of your kind: tribute and hunters every year, and someone of the last rank may want your seat), or end it (karma; a world's kind whose head made every one of them dies with the head, you among them if you're one). Lose and you may die; one of them who loses is thrown down a rank.`,
        "Or break with the head: keep what you became and your rank, but no more summons or ranks, and the head hunts you.",
      ],
      related: BECOMINGS.map((b) => `becoming:${b.world}`),
    },
    ...BECOMINGS.map((b) => ({
      id: `becoming:${b.world}`,
      cat: "Ways" as const,
      title: b.kind[0].toUpperCase() + b.kind.slice(1),
      sub: `${b.jp} · ${WORLDS.find((w) => w.id === b.world)!.name} · ${b.lord.name}, ${b.lord.title} (${b.lord.jp})`,
      body: [
        b.call,
        `Ranks: ${b.ranks.join(", ")}; then ${kindRank(b, 4).replace(/^The /, "the ")}.`,
        ...b.ranks.map((r, i) => `${r}: ${b.price[i]}`),
        `${b.bound ? "Every one of the kind is the head's: the world's own turning makes you theirs at once. " : ""}${b.endsKind ? "When the head dies, every one of the kind dies with them." : ""}`.trim() || `Born to it: ${b.born}`,
      ],
      related: ["ways:becomings", `world:${b.world}`],
    })),
    // Since 0.36: every world's wall and the one way past it, element spells by grade, the Tome Kingdom's grimoire,
    // each world's own training, and how the great ones fight.
    {
      id: "ways:walls",
      cat: "Ways",
      title: "The wall",
      sub: "Each world's limit, and the one way past · 壁 · since 0.36",
      body: [
        "Every world has a wall: a rung on its ladder of ten that power there can't climb past, the way its own story tells it. Climbing to the wall is training. Getting past it takes the one way that world allows, and each way has its price. The Powers tab shows your world's ladder, where the wall stands, and the way past.",
        "Seek the way from the wall card once a year, from one rung below the wall. Some ways are a trial you can fail (and feel it), some a question you can say no to, and some only open once something else is done. Being divine, or a skill that knows no ceiling, carries you past every wall.",
        ...WALLS.map((x) => `${WORLDS.find((w) => w.id === x.world)!.name}: the wall at power ${x.at}. ${x.wall} The way past: ${x.way.name} (${x.way.jp}). ${x.way.how} Its price: ${x.way.price}`),
      ],
      related: ["ways:becomings", "growth:cap"],
    },
    {
      id: "growth:elemspells",
      cat: "Growth",
      title: "Element spells",
      sub: "Five spells to every element · 属 · since 0.36",
      body: [
        `Every element you've opened teaches its own spells as its grade rises: one at ${SPELL_GRADES.map((g) => `${GRADES[g].name} (${GRADES[g].at})`).join(", ")}. They're moves: carry them in your slots like any other. The Sovereign spell is so big it can be cast only once a fight. Until you pick your moves yourself on the Fight tab, spells fill at most half your slots, so your world's own arts still come along.`,
        "The Train tab lists each open element's five spells under the Elements panel: the ones you know lit, the rest by the grade that teaches them.",
        ...ELEMENTS.map((e) => `${e.name} (${e.jp}): ${ELEMENT_MOVES.filter((m) => m.el === e.id).map((m) => `${m.name} ${m.jp}`).join(", ")}.`),
      ],
      related: ["fight:moves"],
    },
    {
      id: "ways:tomes",
      cat: "Ways",
      title: "Your grimoire",
      sub: "The Tome Kingdom's tome, by its attribute · 書 · since 0.36",
      body: [
        "In the Tome Kingdom your tome is one of eleven, by your attribute: Fire, Water, Wind, Earth, Lightning, Light, Shadow, Plant, Ice and Steel, and the null-born's blank. Each has its own cover and its own seven spells, one page at a time.",
        `Pages open as your tome writes itself: the first spell from ${PAGE_AT[0]} pages written, then at ${PAGE_AT.slice(1).join(", ")}. The seventh, the Last Page, opens only past the kingdom's wall, and only once a fight.`,
        `Spell slots: a tome casts from its bound pages, on top of your moves, in every fight. One slot to start, one more at power 4, 6 and 8, one for the Last Page and one for gilt edges (a four-star tome), up to ${SLOTS_MAX}. Bind the pages you want from the Powers tab; until you choose, the slots hold your strongest pages. A full tome drops one choice when you bind another.`,
        ...Object.values(TOME_SHAPES).map((t) => `${t.attr} (${t.jp}): ${t.cover} On it, ${t.mark}.`),
      ],
      related: ["ways:tome", "world:grimoire", "ways:walls"],
    },
    {
      id: "growth:regimens",
      cat: "Growth",
      title: "Your world's own training",
      sub: "Three regimens to every world · 修 · since 0.36",
      body: [
        `Every world trains its own way: three regimens each, the way its people really train. A session is 1 AP. At ${MILESTONES.join(", ")} sessions a scene comes, each with a gift, and the third gives a title and grows your power in that world ×${REGIMEN_EDGE} for good (each regimen you finish there, again).`,
        "Some regimens ask something of you first: an age, a tome, a hungry body, or the very thing a demon can't do. The Train tab shows your world's three, a bar to the next scene, and what the scene gives.",
        ...REGIMENS.map((r) => `${WORLDS.find((w) => w.id === r.world)!.name}: ${r.name} (${r.jp}), from ${r.from}. ${r.blurb} Finished: ${r.title}.`),
      ],
      related: ["growth:times"],
    },
    {
      id: "fight:styles",
      cat: "Fights",
      title: "How the great ones fight",
      sub: "Playstyles · 型 · since 0.36",
      body: [
        "Legends and champions don't fight like everyone else. Each has a style: what they reach for, a little of their body, and sometimes a change when they're hurt. Each has a moveset of their own, too, from their world and its elements. The Far Reaches and the Crossroads ladder show both, with how to answer it.",
        ...Object.values(STYLES).map((x) => `${x.name} (${x.jp}): ${x.how} Answer: ${x.answer}${x.low ? ` ${x.low.note}` : ""}`),
        `The Legends: ${LEGENDS.map((g) => `${g.name}, ${STYLES[g.style].name.toLowerCase()}`).join("; ")}.`,
      ],
      related: ["fight:far", "fight:moves"],
    },
    // Since 0.37: every world's own underworld and heaven, its outer god, and the God of All Worlds.
    {
      id: "ways:below",
      cat: "Ways",
      title: "Below and above",
      sub: "Every world's underworld and heaven, walked alive · 冥 · since 0.37",
      body: [
        `Every world has its own place below and its own place above, the same ones its judge sends the dead to. The living can walk them: from age ${REALM_AGE} and power ${REALM_TIER}, from the Gods tab (Below & above), once a year each. Each has three floors (or tiers), each kept by someone who decides whether you go on.`,
        `Each floor or tier you take is ×${FLOOR_EDGE} to your power for the rest of this life. Rule an underworld (all three floors) and you know the way out: if you ever fall there when you die, every trial is ${Math.round(WALKED_EDGE * 100)}% easier. Stand at the top of a heaven and its keeper knows you: if you rise there, you rise one level higher. Ruling either opens the road to the god outside your world.`,
        `The heavens let in only the good: karma ${HEAVEN_KARMA} or more. Losing below can kill you; losing above almost never does. Their keepers come at about your strength, a little more each floor, and the last one fights on when hurt.`,
        ...UNDERWORLDS.map((r) => `${WORLDS.find((w) => w.id === r.world)!.name}, below: ${r.name} (${r.jp}). ${r.gate} ${r.floors.map((f, i) => `Floor ${i + 1}, ${f.name} (${f.jp}), kept by ${f.keeper}: ${f.blurb}`).join(" ")}`),
        ...HEAVENS.map((r) => `${WORLDS.find((w) => w.id === r.world)!.name}, above: ${r.name} (${r.jp}). ${r.gate} ${r.floors.map((f, i) => `Tier ${i + 1}, ${f.name} (${f.jp}), kept by ${f.keeper}: ${f.blurb}`).join(" ")}`),
      ],
      related: ["ways:outer", "ways:allgod", "ways:walls"],
    },
    {
      id: "ways:outer",
      cat: "Ways",
      title: "The god outside",
      sub: "Each world's own outer god · 外 · since 0.37",
      body: [
        `Past every world's wall waits something the world's own gods are afraid of: its outer god. It looks at you only once you're past the wall, from age ${OUTER_AGE}, and have ruled your world's underworld or stood at the top of its heaven. You can face it once a year, from the Gods tab (Below & above).`,
        "It's the hardest fight in its world: faster than you, about as strong as you, and when it's hurt it stops watching and steps in. Losing rarely kills you; it looks away, and you can try again next year.",
        "Beat it and the world can't hold you any more: you can unmake it from its top rung, not twice past it, and you're ×1.1 stronger while you live, with the Outer Mark (a mythic trait).",
        ...OUTER_GODS.map((g) => `${WORLDS.find((w) => w.id === g.world)!.name}: ${g.name} (${g.jp}). ${g.blurb} "${g.words}"`),
      ],
      related: ["ways:below", "ways:allgod", "ways:walls"],
    },
    {
      id: "ways:allgod",
      cat: "Ways",
      title: "God of All Worlds",
      sub: "Unmake every world, life by life · 皇 · since 0.37",
      body: [
        `Your soul keeps count of every world it has ever unmade, in any life, until it's crowned. Unmake the last of all ${WORLDS.length} and you become the God of All Worlds: there's nothing left outside you, so you make every world again, as it was, with you in all of them. Every world grows back at once, and you stay in the one you were standing in.`,
        "Unmaking the last world needs no world to step out to. Every other rule of unmaking still holds: the question first, the karma, the people you had there.",
        "The God of All Worlds is a mythic, soul-bound trait: more presence, power and ward in a fight, faster learning, more luck and a little healing in life, and a little less joy, because nothing surprises you. Every later life is born with it, a level higher for every crown. Then the count starts again.",
        "The Gods tab (Below & above) shows a seal for every world, lit for each one your soul has unmade.",
      ],
      related: ["ways:outer", "ways:below"],
    },
    // Since 0.38: the cast of forty in every world.
    {
      id: "ways:cast",
      cat: "Ways",
      title: "The cast of forty",
      sub: "Forty people of every world, in their own years · 縁 · since 0.38",
      body: [
        `Every world has forty people of its own: ${CAST40.length + CAST.length} in all. ${CAST40.length / WORLDS.length} of each world's forty live in their own years of its history, from its first era to now; you meet them only if your life crosses theirs. The three of 0.32 turn up in any age.`,
        `From age 8, in a year when one of them is grown and alive, you may cross paths (more often with more scenes in the menu's pace). They say who they are and what their power does, and you choose: a friend, a rival to duel, a teacher if they're 15 or more years older, someone to take under your wing if they're 10 or more younger, or walk on. Each can be met once a life.`,
        "Each has a power of their own, and it grows the way theirs does: some bloom early and fade, some grow steadily, some are late bloomers, some wake all at once at a given age, and some never stop growing. The people you know of the cast rise with it, year by year, and the log says so. The long-lived (spirits, elves, oni, star-born and others) grow and age on a longer clock.",
        `Some have a fate the world's history has waiting. If you know them and still care (bond ${FATE_BOND} or more) when it comes, you can stand with them: win, and history waits, with karma for it; lose, and it happens with you beside them. Otherwise it happens as it always did.`,
        "The People tab's The cast (縁) lays out your world's forty era by era: the ones you've met with their power and how it grows, the ones around now as a rumour, and the rest as someone of their era. It counts how many you've met in this world and how many of all of them your soul has met across its lives.",
        ...WORLDS.map((w) => `${w.name}: ${castOfWorld(w.id).length} in their own years, ${w.eras.map((e) => `${castOfWorld(w.id).filter((m) => m.born >= e.from && m.born < (w.eras[w.eras.indexOf(e) + 1]?.from ?? Infinity)).length} of ${e.name}`).join(", ")}.`),
      ],
      related: ["people:natures", "people:memory"],
    },
    // Since 0.39: the schools of every world (流) and their secret arts.
    {
      id: "ways:schools",
      cat: "Ways",
      title: "Schools of the worlds",
      sub: `${SCHOOLS.length} schools, ${STEPS} steps each, and ${SECRETS.length} secret arts · 流 · since 0.39`,
      body: [
        `Every world has ${WAYS.length} schools of its own, one for each way to fight and live: ${WAYS.map((w) => WAY_NAME[w]).join(", ")}. Each teaches ${STEPS} steps, from common to legendary, and its steps are learned nowhere else: no book, trainer or teacher has them, and no foe uses them.`,
        `From age ${SCHOOL_AGE}, ${SCHOOL_OFFERS} of your world's schools take students in your town each year (which ones changes with the town and the year). Join one a year from the Train tab's Schools (1 action point); you start on its first step at level 1. You can be in ${SCHOOL_MAX} at once, ${SCHOOL_MAX + 1} with Mind ${SCHOOL_MAX_MIND}.`,
        "Train in a school's hall (1 action point) to grow its step to level 10, past what you could reach alone, and its own stat a little. A school's hall is in its world: in another world you keep the step but can't train or take a trial.",
        `At level 10 its master tests you in a spar that nobody dies in (2 action points). The trial for ${TRIALS.map((t, n) => `step ${n + 2} asks age ${t.age}, ${t.stat} in the school's stat and power ${t.tier} of 10`).join("; for ")}. Win and the next step takes the old one's place, starting at level ${TRIALS.map((_, n) => riseLevel(n)).join(", ")} in turn, so it's never weaker than the step it replaces. Lose and you can try again next year.`,
        `Each way leans on a stat: ${WAYS.map((w) => `${WAY_NAME[w]} on ${WAY_STAT[w]}`).join(", ")}. Each school has a catch, and it grows with the step: it ${[...new Set(SCHOOLS.map((x) => x.catch))].map((c) => CATCH_NAME[c]).join(", or ")}. The Skill Book shows each step's numbers.`,
        `Secret arts: each world has ${SECRETS.length / WORLDS.length}, each made by fusing the last steps of two of its schools, both at level ${fuseLevel(secretId(SECRETS[0]))} or more. A secret art is mythic: both ways at full strength, with neither school's catch, but it costs ${SECRET_STAMINA} stamina each fight. Like any fusion, it can fail and cost a level of each.`,
        ...WORLDS.map((w) => `${w.name}: ${schoolsIn(w.id).map((x) => x.name).join(", ")}. Its steps are ${STEP_NAMES[w.id].join(", ")}. Secret arts: ${SECRETS.filter((x) => x.world === w.id).map((x) => x.name).join(", ")}.`),
        "The Skills tab's Skill Book (技録) lists every ability in every world, with how to get it and what it leads to, and counts how many your soul has ever held.",
      ],
      related: ["ways:skillbook", ...SCHOOLS.filter((x) => x.world === "tenka").slice(0, 3).map((x) => `skill:${stepId(x, 0)}`)],
    },
    {
      id: "ways:skillbook",
      cat: "Ways",
      title: "The Skill Book",
      sub: `Every ability in every world · 技録 · since 0.39`,
      body: [
        `The Skills tab's Skill Book lists all ${ABILITIES.length} abilities: rarest first, forty at a time. Search by name or words, and filter by world, kind, rarity, where it comes from, and whether this life holds it, your soul has found it, or not yet.`,
        "Open one to read what it does in a fight and in life, its catch, how to get it (the school and trial, the two skills that fuse into it, what it evolves from, and its other sources) and what it leads to.",
        "It counts how many your soul has held across every life, and how many this life holds now. Each ability is a page of the Codex too.",
      ],
      related: ["ways:schools"],
    },
    {
      id: "ways:dock",
      cat: "Ways",
      title: "The dock: pins, Again, Find and keys",
      sub: `What you do most, from every tab · 留 再 探 待 · since 0.40`,
      body: [
        `Every action has a small strip beside it: 留 pins it under Age up, where it stays on every tab and with the life (up to ${PIN_MAX}). Click a pin to do it; × takes it off.`,
        "Again (再) does the last action you took once more, wherever you are. R does the same.",
        "Find (探, or /) searches every action in every tab by its name, what it does and why it's locked, and says which tab it's on and what it costs. Do it from there, go to its tab, pin it, or watch it. Enter does the first match you can do.",
        "A locked action has a second mark, 待: watch it, and the dock shows what it still needs. The moment it opens you're told, and it's no longer watched. One at a time.",
        "Keys: Y ages up a year, R again, 1 to 9 and 0 the first ten tabs, / finds, ? lists them, Esc is the menu. They do nothing while you type or while a question, a fight or the menu is open.",
      ],
      related: ["ways:skillbook"],
    },
    {
      id: "ways:sense",
      cat: "Ways",
      title: "Sensing",
      sub: "How far you feel · 感",
      body: [
        "You feel what happens around you to a radius in metres: wider with your control, your keenest sense, your eye, a sensing art, and most of all an awakened sensing Will.",
        "Your town has a size too: bigger the more it has. When your reach covers the town you feel every awakening in it; less, and only the ones close to you. Within reach you can read a rival's power; outside it, only guess.",
      ],
      related: ["ways:rivals", "growth:arts"],
    },
  );
  return out;
}

/** What a folklore people is good at, for its Peoples article. */
function folkLines(key: string): string[] {
  const f = folkByKey(key);
  if (!f) return [];
  const jobs = Object.entries(f.jobs).map(([id, m]) => `${JOBS.find((j) => j.id === id)?.name ?? id} ${Math.round((m - 1) * 100)}% faster`);
  const gods = Object.entries(f.gods).map(([id, m]) => `${id === "*" ? "every god" : (GODS.find((g) => g.id === id)?.name ?? id)} ${Math.round((m - 1) * 100)}% more favour`);
  const elems = Object.entries(f.elements).map(([e, n]) => `${e[0].toUpperCase()}${e.slice(1)} +${n}`);
  return [
    `${f.name} (${f.jp}): ${f.knack}`,
    jobs.length ? `Trades: ${jobs.join(", ")}.` : "",
    gods.length ? `Gods: ${gods.join(", ")}.` : "",
    elems.length ? `Born with ${elems.join(", ")}.` : "",
  ].filter(Boolean);
}

/** The higher beings, the realms, the worlds' wills, every spell and every trade. */
function ascentEntries(): CodexEntry[] {
  const out: CodexEntry[] = [];
  const KIND: Record<string, string> = { demon: "Demon", angel: "Angel", giant: "Old giant", host: "A god's people" };
  for (const b of BEINGS) {
    const god = b.god ? GODS.find((g) => g.id === b.god) : undefined;
    out.push({
      id: `being:${b.id}`,
      cat: "Ascent",
      title: b.name,
      sub: `${KIND[b.kind]} · rank ${rankOf(b.power).name} · ${REALMS.find((r) => r.id === b.realm)?.name}`,
      body: [
        b.blurb,
        b.kind === "host" ? `${god?.name}'s people. Beat both of a god's people to challenge the god; a god you make yield sends them to fight beside you.` : `Floor ${b.tier} of the ascent. Beat it and it teaches you its spell.`,
        `Power about ${b.power.toLocaleString("en")} on the one ladder. You can face it from 40% of that.`,
      ],
      related: [...(b.kind === "host" ? [] : b.spells.map((x) => `spell:${x}`)), `realm:${b.realm}`, "faq:ascent"],
    });
  }
  for (const r of REALMS) {
    out.push({
      id: `realm:${r.id}`,
      cat: "Ascent",
      title: r.name,
      sub: `Realm`,
      body: [r.blurb, "Invited, you fight there as you are. Uninvited, its law weighs on you: 20% less power, and spells from elsewhere fall silent. Ask leave once a year from the Gods tab's Realms view."],
      related: ["faq:intrusion", "faq:ascent"],
    });
  }
  for (const w of WORLDS) {
    const will = WILLS[w.id];
    out.push({
      id: `will:${w.id}`,
      cat: "Ascent",
      title: will.name,
      sub: `The will of ${w.name} (${will.jp})`,
      body: [
        will.feel,
        `Break into ${w.name} uninvited and ${will.name} holds back a quarter of your power and seals your strongest gift. It accepts you at ${ACCEPT_AT}: one a year, one more if your karma is 20 or more (none at -40 or less), and up to three more each year you serve it: ${will.serve.toLowerCase()}.`,
        "Ask its leave first at the Crossroads and you go in as a guest.",
      ],
      related: [`world:${w.id}`, "faq:intrusion"],
    });
  }
  for (const x of SPELLS) {
    const god = GODS.find((g) => g.id === x.of);
    const being = BEINGS.find((b) => b.id === x.of);
    out.push({
      id: `spell:${x.id}`,
      cat: "Spells",
      title: x.name,
      sub: `${x.kind} · ${god ? `${god.name}'s grimoire` : `taught by ${being?.name}`}`,
      body: [x.blurb, spellText(x), god ? `Cast by anyone whose ${god.name} grimoire speaks for them, and by ${god.name} in a fight.` : `Beat ${being?.name} in the ascent to learn it.`],
      related: [god ? `skill:${god.grimoire}` : `being:${x.of}`, "faq:spells"],
    });
  }
  for (const j of JOBS) {
    out.push({
      id: `job:${j.id}`,
      cat: "Jobs",
      title: j.name,
      sub: `${j.jp} · from age 14${j.worlds ? ` · only in ${WORLDS.find((w) => w.id === j.worlds![0])?.name}` : ""}`,
      body: [
        `${j.blurb} ${j.perk}`,
        `Ranks: ${JOB_RANKS.map((r) => `${r.name} (${r.at})`).join(", ")}. A Grandmaster ${j.name.toLowerCase()} is called ${j.title}.`,
        `Pay rises with rank and with your ${j.stat}. ${GODS.find((g) => g.id === j.god)?.name}'s favour helps you learn it, and some peoples learn it faster.`,
      ],
      related: ["faq:jobs"],
    });
  }
  out.push({
    id: "ascent:gods",
    cat: "Ascent",
    title: "The gods as the last fight",
    sub: `rank ${rankOf(GOD_POWER).name} and up`,
    body: [
      "A god fights at full strength: three spells of its own, a second phase when it's hurt, and power that grows with yours. Uninvited into its realm, you'll all but never win.",
      "To the death: you're a god-slayer, its grimoire speaks for you on top of any other, and its pantheon never forgives you. Until it yields: its favour goes to 100, its grimoire is yours, and its people fight beside you.",
    ],
    related: ["faq:ascent", "faq:grimoire"],
  });
  return out;
}

/** The roads to the Undying, the Grudgebound, the seal arts, pacts and the old prisons. */
/** 0.27: fights turn by turn, moves, the mission offices, the map and the Far Reaches. */
function battleEntries(): CodexEntry[] {
  const out: CodexEntry[] = [
    {
      id: "fight:turns",
      cat: "Fights",
      title: "Fights turn by turn",
      sub: "戦 · since 0.27",
      body: [
        "A real fight stops and waits for you: pick a move and a target each turn. The quicker side goes first; someone twice as fast as you strikes twice. Heavy and far moves wind up first, and everyone can see them coming, so guard, dodge or hit first. Auto plays the rest of it out with the moves it would pick.",
        "Kinds of fight: a duel (one on one), an ambush (they start keen), a defence (keep someone alive; they're on the field and foes go for them), waves (more come when the first fall) and bosses, who get up again once or twice, stronger, and show what they really are at half health.",
        "The ground counts: a forest hides you, water feeds water arts, a shrine helps holy ones, the dark helps shadows, the far realms bend every law. Statuses: bleeding, burning, poison, stun, bound, stopped (in time), marked, guarded, warded, hasted, keen, foresight and more, each with turns left on it.",
        "Reading: with foresight, fight sense 45, senses 60 or an awakened Will you see what each foe means to do next. Use Read to mark a foe: your next blows land surer and harder.",
        "Subdue pins a foe under a third of their strength and takes them alive (captures want this). Break away tries to flee: a faster foe makes it harder.",
        "Turn it off on the Fight tab (Fight turn by turn) and fights play out at once, as before 0.27.",
      ],
      related: ["fight:match", "fight:moves", "fight:spoils"],
    },
    {
      id: "fight:match",
      cat: "Fights",
      title: "Fights at your match",
      sub: "互角 · since 0.29",
      body: [
        `No one blow takes more than ${BLOW_CAP} from someone at the striker's strength. A stronger striker hits for more (all of it from about twice as strong), and even a weaker one lands at least ${BLOW_FLOOR}. Gods and bosses keep their own limit. Before 0.29 a grown life could stop the moment and end a fight at its own strength with one perfect hit, before the foe moved.`,
        `Skills stack only so far: at the start of a fight, dodge from skills, senses, gear and Will counts up to ${Math.round(DODGE_CAP * 100)}%, mending up to ${MEND_CAP} a turn, and wards up to ${WARD_CAP}. Damage, toughness and perfect hits still grow with you.`,
        `Some foes rise to meet you. A mission's foe is sized to you by its rank: from about ${Math.round(MISSION_RISE[0] * 100)}% of you at F to about ${Math.round(MISSION_RISE[6] * 100)}% at S. Beings on the ascent are never much weaker than ${Math.round((BEING_RISE + BEING_STEP) * 100)}% of you on the first floor, and from about ${Math.round((BEING_RISE + 5 * BEING_STEP) * 100)}% at the top: the climb gets steeper. Someone who came for you on purpose (a challenger, an assassin, a test, a grudge), an examiner, a lead's boss and a Legend rise the same way.`,
        `Whoever rises to meet you came ready: ${RISE_EDGE >= 1 ? "all" : `${Math.round(RISE_EDGE * 100)}%`} of your toughness, the edge in your blows, your perfect hits, dodge, mending and wards, and your opening doesn't catch them. They're talked out of it a third as often.`,
        "Ordinary people in your world don't rise: outgrow them and they're easy. The fights that test you are the ones that come for you, the missions you take and the climb.",
      ],
      related: ["fight:turns", "fight:moves", "fight:office", "ascent:gods"],
    },
    {
      id: "fight:moves",
      cat: "Fights",
      title: "Moves",
      sub: "技 · your moveset",
      body: [
        "Everyone has the basics: Strike, Heavy blow, Guard, Gather yourself (catch your breath), Read them, Subdue and Break away. Every skill, technique, spell, art and form you have gives moves of its own, in its world's power: ki blasts, spells from your grimoire, cursed arts, seals, beast forms and more.",
        "Slots: you carry 4 moves, one more at fight sense 30, 60 and 90, and one more once two moves have awakened (8 at most). The basics don't take a slot. Equip them on the Fight tab, or let the game fill them with your best. With every slot full, pick a move and then the slot it should take (since 0.29).",
        "Three movesets (since 0.29): keep what you carry as set one, two or three (Keep here), and carry a set with one click. Before the first move of a fight you can switch to another set from the fight itself.",
        `Read moves (since 0.29): use the same move again and again in a row and the foe learns it. From the second use in a row each one lands ${Math.round(READ_ODDS * 100)}% less often (up to ${Math.round(READ_CAP * 100)}%) and ${Math.round(READ_SOFT * 100)}% softer; the move's button says how much. Using anything else lets it fade. It works on them too: a foe who keeps using one move gets easier to read.`,
        "Moves level up as you use them (more against stronger foes): 10 levels, each a little stronger; at level 10 a move awakens and hits much harder.",
        "The far schools: time (slow, stop, rewind), space (step anywhere, fold a blow back), gravity (crush, float), erasure (wipe out a buff or a move), seams (cut along where things come apart), endings (the last page), unmaking (undo what was done), the margin (rewrite a turn), star-forging and the divine. They're taught by the Legends in the Far Reaches, and some come with a world's rarest skills.",
      ],
      related: ["fight:turns", "fight:match", "fight:far"],
    },
    {
      id: "fight:spoils",
      cat: "Fights",
      title: "What you take from a fight",
      sub: "戦利 · spoils",
      body: [
        "After a real win you choose. Take a move you saw: sure if you can absorb, otherwise a chance by your fight sense and eye.",
        "Absorb a skill of theirs (if you can absorb): at level 1, 2 or 3 by how strong they were (under 70% of you, under 120%, or more), if your soul takes it cleanly (50% plus a little for each point of soul affinity, 30% to 95%); otherwise at level 1 with an echo of them in you. It takes a year to settle, and you can't absorb another until it has. They live.",
        "Devour them (with a devourer's skill, or after you take them alive): ×1.04 to ×1.12 on your growth from feasting, up to ×4 in all, full health, karma −4, and a taste of what they were by their nature (a proud foe's pride, a calm one's stillness, a beast's strength). No skills. Each feast feeds a hunger (+15): from 60 it gnaws at you, from 90 it can take you for a night, and someone close may see. It fades by 6 a year.",
        "Make them serve you (not an animal, and not someone proud or zealous unless they gave up): a follower out of fear. Ask what they know: somewhere on your map you haven't found. Spare them (karma +1): the kind and the honourable may come back as friends, the proud and the cruel hold it against you. Finish them (karma −2): someone who loved them may come looking. Or leave.",
        "Growth from fighting: feasting, and being forged by a hard fight (a win against someone a quarter stronger than you, or a boss: ×1.03 each, up to 30), and moves you've awakened (×1.04 each, up to 15). The Growth card shows it as Battle.",
      ],
      related: ["fight:turns", "growth:times", "people:natures"],
    },
    {
      id: "fight:office",
      cat: "Fights",
      title: "Mission offices",
      sub: "任務 · ranks F to S",
      body: [
        "Every world has an office that hands out missions: " + Object.values(OFFICES).map((o) => o.name).join(", ") + ".",
        "Its board has four missions a year around your rank: hunts, escorts (keep someone alive), purges (waves), captures (take them alive with Subdue), duels, investigations and retrievals. Each pays money and office points; a failed one costs 2 points.",
        "Every mission asks how you go about it (since 0.29): three ways, each leaning on a stat (charm, senses, mind, body or Will) with its odds shown. Get it right and they start hurt, fewer come, or you strike first; get it wrong and they're waiting for you. You can talk a wanted man into giving up. Sometimes a bounty-taker from another office wants the same job.",
        `Leads: a finished mission has a ${Math.round(LEAD_ODDS * 100)}% chance to leave a name. It goes on the board as a chain of ${CHAIN_STEPS} steps (find where they meet, break up their people, face the one behind it, who fights near your strength and gets up once). Fail before the last step and the trail goes cold.`,
        `Ranks: ${MISSION_RANKS.map((r, i) => `${r} (${RANK_NEED[i]} points)`).join(", ")}. With the points, take the rank trial: a written part (mind, and the missions you've done) and a fight with an examiner who fights near your strength and gets up once. One try a year. Since 0.29 a mission's foes are sized to you by its rank, from about ${Math.round(MISSION_RISE[0] * 100)}% of you at F to about ${Math.round(MISSION_RISE[6] * 100)}% at S, and come ready for you (see Fights at your match). When your deeds outgrow your rank (your tier two past the examiner's), the trial needs only half the points. You can take missions up to one rank above yours. Find them on the Map tab.`,
        `What each rank brings: ${RANK_PERKS.slice(1).map((p, i) => `${MISSION_RANKS[i + 1]}, ${p.charAt(0).toLowerCase()}${p.slice(1).replace(/\.$/, "")}`).join("; ")}. The stipend is ${STIPEND[4]} a year at B, ${STIPEND[5]} at A and ${STIPEND[6]} at S.`,
      ],
      related: ["fight:map", "fight:moves"],
    },
    {
      id: "gods:curses",
      cat: "Fights",
      title: "Curses",
      sub: "祟 · from the myths · since 0.29",
      body: [
        "Lose to a god and live, and it may curse you with one of its own from the old stories: Zeus's eagle, Sisyphus's boulder, Arachne's loom, Loki's venom, Gleipnir, Set scattering you in fourteen pieces. A curse-caster in a world can lay a smaller one, and a killing done in cold blood can leave a dying word.",
        "Every curse has a severity from one to five, a bite (less health, slower training, points lost, something that happens every year) and a number of years. Live through it and it ends; or break it on the Gods tab, once a year, by its own way: a trial fight, a price, people who care for you, giving back what was taken, gathering what was scattered.",
        "Either way it leaves a skill of its own: at its severity if you live it through, at twice that if you break it. A god's curse leaves a stronger skill and is harder to break; a mortal one is easier. Breaking any curse teaches Curse-Breaker, which makes the next one easier.",
        ...CURSES.map((d) => `${d.name} (${d.jp}): ${isGodCurse(d) ? `from ${d.by.join(" or ")}` : "a curse-caster's"}, severity ${d.sev}, ${d.years} years. ${d.myth}`),
      ],
      related: ["fight:turns"],
    },
    {
      id: "fight:map",
      cat: "Fights",
      title: "The map",
      sub: "図 · every world",
      body: [
        "Each world has a map: its towns, and five wilds of its own, from a road with bandits (danger 1) to a place no one comes back from (danger 6). Roads join each place to its nearest.",
        "Explore a wild to find money, a move scroll, a hidden place, fight sense, or an ambush on its own ground. Hunt there for a fight on that ground, for money and renown. The dangerous ones open at 15.",
      ],
      related: ["fight:office", "fight:turns"],
    },
    {
      id: "fight:far",
      cat: "Fights",
      title: "The Far Reaches",
      sub: "遠境 · beyond the ten worlds",
      body: [
        "Past the Crossroads lie six far realms where the ten worlds' laws wear thin, one after another: " + FAR_REALMS.map((r) => `${r.name} (${r.school.toLowerCase()}, rank ${rankOf(r.floor).name})`).join(", ") + ". You need half a realm's power to get there and stay standing.",
        "In each live Legends, masters of its school. Face one (once a year, a long fight to the death) and win to learn a move of theirs; or ask them to teach you, by chance. The Legends: " + LEGENDS.map((g) => g.name).join(", ") + ".",
        "Every world and realm is ranked by power on the Map tab: the most a world's own can reach, on the one ladder. Past Beyond, the ranks go on: Heaven-Splitter, Star-Eater, Law-Breaker and Outside the Story.",
      ],
      related: ["fight:moves", "ascent:gods"],
    },
  ];
  return out;
}

/** 0.28: people with a nature and a memory, encounters with a way in, life's chapters, the Chronicle and grandparents. */
function peopleEntries(): CodexEntry[] {
  const kinds: Record<string, string> = { duel: "a duel", ambush: "an ambush", defend: "a defence", waves: "waves", boss: "a boss", firstblood: "to first blood", beast: "a hunt", chase: "a chase", hold: "holding a place" };
  return [
    {
      id: "people:natures",
      cat: "Ways",
      title: "Natures",
      sub: "性 · everyone has one · since 0.28",
      body: [
        "Everyone you meet, and everyone you fight who isn't an animal, has a nature, fixed for life. It decides how they fight (what they open with, whether they guard, run, yield or pay), what talking does, and how they take what you do.",
        ...Object.values(NATURES).map((n) => `${n.name} (${n.jp}): ${n.blurb} ${n.fights}`),
      ],
      related: ["people:memory", "fight:encounters"],
    },
    {
      id: "people:memory",
      cat: "Ways",
      title: "How people feel about you",
      sub: "心 · trust, respect, fear and grudge",
      body: [
        "Four feelings, from 0 to 100, on everyone's card on the People tab: trust (follows your bond until something sets it apart), respect, fear and grudge. Time together builds trust; training together builds respect; beating them, sparing them, binding them, or killing someone they loved moves the rest, each by their nature.",
        "They remember: the last eight things you did to them are kept, and the strongest feeling shows by their name (trusting, respecting, afraid, grudging). A grudge makes talking them down harder, and a strong one sends them looking for you.",
      ],
      related: ["people:natures"],
    },
    {
      id: "fight:encounters",
      cat: "Fights",
      title: "Encounters",
      sub: "遭 · a way in · since 0.28",
      body: [
        "Going looking for a fight, and trouble that finds you, now starts with an encounter: who they are, their nature, how strong they are next to you, who's with them, what's at stake and the ground, and then you choose how to go in. Each way says what it does under it.",
        "The ways: fight head on; make it a formal duel (by the rules: nobody runs, nobody helps, and the honourable respect it); talk them down (a chance by their nature, your charm and any grudge); get close unseen (a chance by your stealth and senses: you strike first); pay them off (some natures take money); draw them onto ground that suits you; cut them off; scout first; say you're sorry (to someone with a grudge); or walk away, which costs nothing, except in a challenge (renown −2) or a dawn duel (renown −4).",
        ...encounterList().map((e) => `${e.title} (${e.jp}): ${kinds[e.kind] ?? e.kind}, from age ${e.from}${e.lethal ? ", can be to the death" : ""}.`),
      ],
      related: ["people:natures", "fight:turns", "fight:spoils"],
    },
    {
      id: "life:chronicle",
      cat: "Ways",
      title: "Chapters and the Chronicle",
      sub: "記 · five chapters of a life",
      body: [
        "A life has five chapters, by how far along your people's span you are: " + STAGES.map((st) => `${st.roman}. ${st.name} (${st.jp}): ${st.opens}`).join(" ") + " A new chapter starts with its heading in the story.",
        "The Chronicle tab keeps what mattered, chapter by chapter: what you did and who came and went (weddings, children, the family you lost, how each encounter went, what you did with the beaten) in bold, deaths and kills in red, and growing stronger more quietly. It keeps the newest 160 moments; chapter starts and deaths always stay.",
      ],
      related: ["life:ancestors"],
    },
    {
      id: "life:ancestors",
      cat: "Ways",
      title: "Your grandparents",
      sub: "祖 · four, above your parents",
      body: [
        "Every life has four grandparents, on the Chronicle tab above your parents: their names, their trades, and what each passed down, given once, at the start of the life. What can come down: " + QUIRKS.map((q) => `${q.name} (${q.does})`).join("; ") + ".",
      ],
      related: ["life:chronicle"],
    },
  ];
}

/** Since 0.30: towns of their own, orders, bloodlines, the Tome Kingdom's exam and pages, a move for every people. */
/** Since 0.31: the stall's whole list, the shelf and life files, and the menu. */
function v32Entries(): CodexEntry[] {
  const count = (k: string) => THREADS.filter((t) => t.kind === k).length;
  return [
    {
      id: "life:threads",
      cat: "Growth",
      title: "Scenes of a life",
      sub: `縁 · ${THREADS.length} scenes · since 0.32`,
      body: [
        "Some years bring a scene: a moment with a question and two or three answers. A fever in the night, a house on fire next door, a stranger who says you're training wrong, a cast member come back after years. They come from their own pool, after the year's usual events, and only when nothing else is waiting on you, so missions, exams and fights aren't crowded out.",
        ...THREAD_KINDS.map((k) => `${k.name} (${k.jp}): ${count(k.id)}. ${k.blurb}`),
        "An answer that shows a percent and a stat is a chance, better the higher that stat (at 40 it's the odds as written). One marked \"a fight\" is a real fight, turn by turn if you play them that way. Every other answer does just what it says.",
        `A breakthrough's scene comes at the end of the year you reach your breakthrough number ${BREAK_SCENES.join(", ")} (later only if something else is waiting on you), one each a life, of whichever world you're in. Each of the cast has three scenes, at least ${CAST_GAP} years apart; how you meet them decides who they are to you (a friend, a rival or a teacher), and walking away ends their story for that life.`,
        "Scenes never change what you chose for a life: your people, family, name, look, world, start, clan or bloodline. An answer only moves small numbers (a stat, mood, health, money, karma, renown, a skill, a bond) or brings someone new into your life.",
        `How often: Menu, Settings, Scenes of a life: ${[...PACES].reverse().map((p) => `${p.name}${p.chance ? ` (about ${Math.round(p.chance * 100)}% of years)` : ""}`).join(", ")}. ${PACES[PACE_DEFAULT].name} is the default. The Soul tab counts the scenes your soul has met, in every life.`,
      ],
      related: ["life:cast", "faq:scenes", "new:0.32"],
    },
    {
      id: "life:cast",
      cat: "Growth",
      title: "The cast",
      sub: `縁 · ${CAST.length} people of Kakusei's own · since 0.32`,
      body: [
        "Three people in every world whom you may meet in a life, and meet again. Their scenes are in their world only.",
        ...WORLDS.map((w) => `${w.name}: ${CAST.filter((m) => m.world === w.id).map((m) => `${m.name}, ${m.note.charAt(0).toLowerCase()}${m.note.slice(1)}`).join("; ")}.`),
      ],
      related: ["life:threads"],
    },
  ];
}

function v31Entries(): CodexEntry[] {
  const price = (c: number[]) => (c.length > 1 && c.some((x) => x !== c[0]) ? `${c.join(", ")} points` : `${c[0]} points${c.length > 1 ? " each" : ""}`);
  return [
    {
      id: "growth:stall",
      cat: "Growth",
      title: "The Coiled Serpent's stall",
      sub: "店 · legacy points only",
      body: [
        "Between lives, after the judge, a serpent eating its own tail keeps a stall. Everything on it costs legacy points, which only living earns: a judged life, its feats and its ambitions. Nothing here is sold for money, nothing comes from a draw, and nothing is given for coming back each day.",
        ...PERKS.map((p) => `${p.name} (${price(p.cost)}${p.max > 1 && p.max < 99 ? `, up to ${p.max}` : ""}): ${p.blurb}`),
        `Lacquer Crests open these frames in turn: ${CRESTS.map((c) => `${c.name} (${c.jp})`).join(", ")}. Choose one under the stall; the crest on your sheet wears it.`,
        `A Last Ember flares once a life, the first time you'd die of anything but old age, and leaves you at 1 health. The soul holds up to ${EMBERS_MAX}; a life that burns its ember uses one up when it is judged.`,
      ],
      related: ["life:shelf", "faq:carry"],
    },
    {
      id: "life:shelf",
      cat: "Growth",
      title: "The shelf, life files and the menu",
      sub: "棚 · since 0.31",
      body: [
        "Menu (or Esc) gathers everything about the game: this life, the shelf, the broadsheet and settings.",
        "Set aside on the shelf keeps the life you're playing exactly as it is and takes you to a new birth. The shelf holds 5 lives; take one up again any time, and a life you're playing swaps places with it, so no life is ever in two places. Removing a life from the shelf asks first and can't be undone; it doesn't go to the graveyard.",
        "Copy to a file saves the life you're playing as a .kakusei-life file; Bring in a life file checks one and puts it on the shelf, so a life can move to another PC.",
        "The broadsheet prints what each update added, newest first, with links to where to find it and to its Codex article.",
        "Dev mode (in the menu's settings, kept on this PC) shows the numbers behind the game: the app version, the life's id and dice, its rating and rank, points, actions open, the fight, the save's size and each action's id. It only reads; Copy save JSON puts the save on your clipboard and sends nothing anywhere.",
      ],
      related: ["growth:stall", "new:0.31"],
    },
  ];
}

function v30Entries(): CodexEntry[] {
  const pc = (n: number) => `${Math.round(n * 100)}%`;
  const out: CodexEntry[] = WORLDS.map((w) => ({
    id: `ways:towns:${w.id}`,
    cat: "Ways" as const,
    title: `${w.name}: what only its towns do`,
    sub: "町 · since 0.30",
    body: TOWN_WAYS.filter((t) => t.world === w.id).map((t) => {
      const place = PLACES[w.id]?.find((p) => p.id === t.place)?.name ?? t.place;
      return `${place}: ${t.name} (${t.jp}). ${t.blurb} Weighs your ${townTestName(t.test, w.energy.name).toLowerCase()}; gives ${townGives(t, w.energy.name, w.currency)}. From age ${t.age}, once a year.`;
    }),
    related: [`ways:${w.id}`, "ways:orders", `world:${w.id}`],
  }));
  out.push({
    id: "ways:towns",
    cat: "Ways",
    title: "Towns of their own",
    sub: "町 · since 0.30",
    body: [
      `Every place in every world has one doing nobody else has (${TOWN_WAYS.length} in all): it's on the World tab, under the place, on a votive plaque. Each weighs one stat or sense, from about ${pc(TOWN_ODDS(0))} to ${pc(TOWN_ODDS(200))}, and can be done once a year.`,
      "Done well, it gives what the place is known for: a stat, a sense, money, health, a better mood, karma, practice at a world art, a friend or merit with your order. Done badly, a third of it, and sometimes a scrape.",
    ],
    related: ["ways:orders", ...WORLDS.map((w) => `ways:towns:${w.id}`).slice(0, 3)],
  });
  out.push({
    id: "ways:orders",
    cat: "Ways",
    title: "Orders",
    sub: "団 · since 0.30",
    body: [
      `Every world has orders you can join from ${ORDER_AGE}: schools, guilds, corps, houses and crews. Each has a test that weighs one stat (once a year; the Tome Kingdom's squads take theirs through the knight exam), an edge that grows with your rank, and an order it's at odds with. You serve one at a time and can leave whenever you like; you keep what it taught you.`,
      `Five ranks. Merit raises you: ${ORDER_MERIT[1]} merit for the second, ${ORDER_MERIT[2]} for the third (and rank ${ORDER_TIER[2]} in your world), ${ORDER_MERIT[3]} for the fourth (and rank ${ORDER_TIER[3]}). A mission you win is 1 merit, more at higher mission ranks; serving the order is 3 (1 if it goes badly); some town doings serve it too.`,
      `The ${["first", "second", "third", "fourth", "top"][ORDER_ART_RANK]} rank teaches the order's own art, a move only it teaches. The top seat isn't given: with ${ORDER_MERIT[4]} merit, rank ${ORDER_TIER[4]} in your world and age 20, challenge the head to a formal duel. The head fights at ${pc(HEAD_RISE[0])} to ${pc(HEAD_RISE[1])} of you and comes back harder halfway.`,
      ...WORLDS.map((w) => `${w.name}: ${ordersOf(w.id).map((o) => `${o.name} (${o.jp}, ${o.kind}; ${rankName(o, 0).toLowerCase()} to ${rankName(o, 4).toLowerCase()}; edge: ${o.perk.words})`).join("; ")}.`),
    ],
    related: ["ways:tome", "ways:towns", "fight:office"],
  });
  out.push({
    id: "ways:tome",
    cat: "Ways",
    title: "The Tome Kingdom's squads, exam and pages",
    sub: "頁 · since 0.30",
    body: [
      "The kingdom's six knight squads don't take anyone by asking. From 15, once a year, sit the knight exam: a casting (Mana, or bare strength for the null-born), a sparring duel with an examiner, and the captains' questions (Mind and Charm). Each squad stands up for the ones it wants, by the score and the trial it cares about; you choose among them.",
      "If none stands up for you, the Patchwork (継組) will: the sixth squad, of the turned-down, who learn faster than anyone and take the jobs nobody wanted. Anyone another order of the kingdom turned down can go to them.",
      `A tome writes itself. Win a fight you could have lost (${pc(PAGE_CHANCE)} of the time), do your squad proud or take your squad's seat, and your tome writes a new page by itself: up to ${PAGE_MAX}, each ${pc(PAGE_EDGE)} more to its arts in a fight.`,
      "The null-born bind their tome out of blank pages at the Chapter-well. The blank does something after all: its edge cuts the writing of a spell in two (Blank edge), its emptiness comes off it in a wave (Still wave), and at last it spreads over the skin so a spell finds nothing to read (Unread mantle).",
    ],
    related: ["ways:orders", "world:grimoire", "ways:grimoire", "ways:tomes"],
  });
  out.push({
    id: "clans:bloodlines",
    cat: "Clans",
    title: "Bloodlines that wake",
    sub: "血 · since 0.30",
    rarity: "legendary",
    body: [
      `Every world has one old family whose blood carries more than a clan art, asleep until something wakes it, in three stages. Being born to one is rare (weight ${LINE_WEIGHT}, half a great clan's), and children are born with it asleep too. Each stage is a move, and more Spirit and Control.`,
      `The first stage can wake from age 6: in a fight you could lose (${pc(WAKE_MATCH)}), or on the brink of death (${pc(WAKE_BRINK)}). The second wakes in grief, when someone close dies (${pc(WAKE_GRIEF)}), or after ${WAKE_WINS} hard wins. The last wakes at rank ${WAKE_TIER} in your world, once you've used the second stage to level ${WAKE_LEVEL}.`,
      ...BLOODLINES.map((b) => `${WORLDS.find((w) => w.id === b.world)?.name}: ${b.family}, ${b.name} (${b.jp}). ${b.blurb} Stages: ${b.stages.join(", ")}.`),
    ],
    related: ["fight:moves", "ways:orders"],
  });
  out.push({
    id: "fight:people",
    cat: "Fights",
    title: "A move for every people",
    sub: "族 · since 0.30",
    body: [
      "Every people's gift brings its own move, in your moves from birth: what a people's body or blood does in a fight.",
      ...PEOPLE_MOVES.map((m) => `${m.name} (${m.jp}): ${m.blurb}`),
    ],
    related: ["fight:moves", "clans:bloodlines"],
  });
  return out;
}

function undyingEntries(): CodexEntry[] {
  const out: CodexEntry[] = ROADS.map((r) => ({
    id: `road:${r.id}`,
    cat: "Undying" as const,
    title: r.name,
    sub: `Road to the Undying · ${r.jp}`,
    body: [r.blurb, ...r.steps.map((s, i) => `Step ${i + 1}: ${s.label}.`), `Once you reach its end: ${r.gift}`, `Price: ${r.price}`],
    related: ["undying:last-hour", "undying:side", "road:days", ...(r.id === "spirit" ? ["undying:spirit"] : r.id === "hidden" || r.id === "vessel" ? ["undying:seals"] : r.id === "pact" ? ["undying:pacts"] : [])],
  }));
  // Since 0.34: the Last Hour, the roads side by side, and sealing anyone you beat.
  out.push(
    {
      id: "undying:last-hour",
      cat: "Undying",
      title: `${LAST_HOUR.name.charAt(0).toUpperCase()}${LAST_HOUR.name.slice(1)}`,
      sub: `Where every road ends · ${LAST_HOUR.jp}`,
      body: [
        "Since 0.34 no road makes you one of the Undying the moment its last step is done. Death comes to see if you're ready: a fight at your own strength, up to 15% more. Face it from the Undying tab, once a year. Win and you cross; lose and it passes you by until next year. It can kill you (one time in ten).",
        "One road at a time. Crossing onto a new road lets the one you were on go, and a death you hid goes back into your body. Lives that walked several roads before 0.34 keep them.",
        "Mortal lives (a challenge) never cross.",
      ],
      related: ["undying:side", "faq:undying"],
    },
    {
      id: "undying:side",
      cat: "Undying",
      title: "The roads side by side",
      sub: "What each gives, what each costs · 比",
      body: [
        ...ROADS.map((r) => `${r.name} (${r.jp}): ${r.steps.length} steps. Gives: ${r.gift} Costs: ${r.price}`),
        "Since 0.34: the Hidden road asks seal arts " + HIDE_ART + " and Mind " + HIDE_MIND + " (it was 60 and 50), the Vessel road ends at your first body (it was two), the Blood road takes a tenth of your body training, and a pact never adds more than +" + Math.round(PACT_CAP * 100) + "% power.",
      ],
      related: ["undying:last-hour", "undying:pacts", "undying:sealing"],
    },
    {
      id: "undying:sealing",
      cat: "Undying",
      title: "Sealing anyone you beat",
      sub: `${HOW.page.name} ${HOW.page.jp} · ${HOW.self.name} ${HOW.self.jp}`,
      body: [
        "Since 0.34, after any fight you win, you can seal the one you beat: a person, a beast, a demon, an angel, even a god. Which technique you use decides where they go.",
        `${HOW.page.name} (${HOW.page.jp}): into your grimoire or tome, as a page. Needs a grimoire (a god's, one you bound, or a Tome Kingdom tome) and seal arts ${PAGE_ART}. Each page adds 2% to 5% to your power (more for one who was stronger than you), at most +${Math.round(PAGE_CAP * 100)}% from all your pages, and in a fight against its own kind it tells you how they move (5% harder hits a page). A page never gets out. Room: one page, and one more for every 25 seal arts (five at most).`,
        `${HOW.self.name} (${HOW.self.jp}): into yourself. Needs seal arts ${SELF_ART}. Each one adds 3% to 10% to your power, at most +${Math.round(SELF_CAP * 100)}%, and you hear it. A demon or angel sealed in you offers you a pact on terms you choose. But each year one may throw itself at the seal (more often the stronger it is, less the better your seals): beat it back and your seals grow; lose and it's out, and a person you sealed comes back as a rival. Room: one, and one more for every 50 seal arts (three at most).`,
        `Higher beings need ${BEING_ART} more seal arts; a god needs ${GOD_ART} either way, and sealing one is a taboo (+2). Sealing a person is a prison: karma −10. The seal is a chance (seal arts against how strong they were; better if they gave up), and every miss makes the next likelier. Free anyone you sealed from the Undying tab: karma +5 for a person, +2 for anything else.`,
      ],
      related: ["undying:seals", "undying:pacts"],
    },
  );
  out.push(
    { id: "road:days", cat: "Undying", title: DAYS.name, sub: `A vow · ${DAYS.jp}`, body: [DAYS.blurb, DAYS.gift, "While the vow holds, no road to the Undying opens and no pact or contract can be taken. You can break it (karma −5)."], related: ["faq:undying"] },
    {
      id: "undying:spirit",
      cat: "Undying",
      title: `The ${SPIRIT_NAME}`,
      sub: "A vengeful spirit, after the onryō of the Japanese tales",
      body: [
        "A soul that dies with a grudge (sworn with the grudge-vow, or a violent death with karma −25 or worse) can refuse the judge, once a life, and linger.",
        ...SPIRIT_GRADES.map((g) => `${g.name} (${g.jp}, dread ${g.at}): ${g.blurb}`),
        "A spirit doesn't age or wither. It haunts, feeds on fear, watches over people it loved, or possesses a living body and lives again in it. Its karma sinks a point a year, and exorcists come for it: lose to one before the Unending Grudge and you're exorcised and judged. Letting go sends you to the judge with karma +10.",
      ],
      related: ["road:spirit", "faq:linger"],
    },
    {
      id: "undying:seals",
      cat: "Undying",
      title: "The seal arts",
      sub: "Seals that lock power away",
      body: [
        `Nobody learns them alone. From age 12 with Control 30, find the seal master in your world, or read the seal books in a library (Mind 40). Books take you to ${SEAL_CAP.books}; practice alone only to ${SEAL_CAP.practice}; past ${SEAL_CAP.books} only a master teaches, all the way to ${SEAL_CAP.master}. Whether a master takes you on is up to chance and your soul affinity; how fast you learn depends on it too.`,
        ...Object.entries(SEAL_MASTERS).map(([w, m]) => `${WORLDS.find((x) => x.id === w)?.name ?? w}: ${m.name}, in ${PLACES[w as keyof typeof PLACES].find((p) => p.id === m.place)?.name ?? m.place}.`),
        "From 20, a seal can lock 10% to 18% of a foe's power away at the start of a fight, more often against demons and spirits.",
        "From 40, bind a demon or angel you beat on the ascent into a talisman: each one you carry (six at most) adds 3% harder hits and a ward of 2. And break open the old prisons: one in every world.",
        `From 50 (with Mind 60), learn to move your soul: from a demon of the third floor or deeper you've beaten, or from the forbidden pages in your world's hidden library. From ${HIDE_ART} (with Mind ${HIDE_MIND}), hide your death outside your body.`,
        `From ${PAGE_ART}, with a grimoire, seal anyone you beat into it as a page; from ${SELF_ART}, into yourself (see Sealing anyone you beat).`,
        "None of it is sure. Binding a being, hiding your death, moving your soul, and learning to: each has a chance from your soul affinity and seal arts, shown on the action, and every failed try makes the next a little likelier.",
        ...HIDE_IN.map((h) => `Hide it in ${h.name}: hidden ${h.safe}/100. ${h.blurb}`),
      ],
      related: ["road:hidden", "road:vessel", "undying:affinity", "undying:wardens"],
    },
    {
      id: "undying:affinity",
      cat: "Undying",
      title: "Soul affinity",
      sub: "How readily a soul lets go, holds a seal and is heard · 魂",
      body: [
        "Every soul is born with one, from about 8 to 72. Skills that touch the soul (spirits, seals, fate, rebirth and the like) add 3 or more each, up to 25; Spirit adds a point for every 8, up to 12; an old soul adds one for every two lives before, up to 10.",
        ...AFF_GRADES.map((g) => `${g.name} (${g.jp}): ${g.at} and up.`),
        "It sets the chance of every undying art, and how fast you learn the seal arts. The Undying tab shows yours and where it comes from.",
      ],
      related: ["undying:seals", "faq:undying"],
    },
    {
      id: "undying:wardens",
      cat: "Undying",
      title: "The wardens",
      sub: "Those who keep the old rules · 守",
      body: [
        "Every world has people who keep its oldest rules. Take a body (+2 taboo), free what was sealed (+2), make a demon's pact (+1), learn a demon's art (+1), or hide your death (+1), and they hear of it.",
        "From taboo 2 they come, a chance each year of 6% a point (half at most). They don't come alone: one at first, two from taboo 3, three from 6, four from 9, all at once, each one making the fight half as hard again.",
        "Beat them and the taboo drops by 2, and they'll be fewer next time. Lose and they take a fine of three tenths of your money, and the taboo drops by 1. They can kill you.",
        ...Object.entries(WARDENS).map(([w, x]) => `${WORLDS.find((y) => y.id === w)?.name ?? w}: ${x.name} (${x.jp}).`),
      ],
      related: ["road:vessel", "road:pact", "undying:seals"],
    },
    {
      id: "undying:pacts",
      cat: "Undying",
      title: "Pacts and contracts",
      sub: `A red cord or a white one, ${KNOTS} knots`,
      body: [
        "Beat a demon or an angel on the ascent, or seal one inside yourself, and it offers you a bond. One at a time; breaking one keeps every being away for ten years.",
        "Since 0.34 you choose the terms. Power: twice its base power at once, and a tithe every year (a demon takes 5% of your money and 3 health; an angel asks a tenth of your money for the poor). Years: its base power, more with every knot, and the knots lead to your death kept (the Pact road) or sixty more years. A blade: no power of its own, but it fights beside you in every fight that matters (a higher being, a god, a Legend, the Last Hour, anyone who came for you), for the same tithe.",
        `A demon's pact: base power +7.5% (first floor) to +15% (fourth), +3% a knot; 10% less health while it holds. On the terms of years, win a pact duel a year to tie a knot; with all ${KNOTS}, face the Last Hour and the demon holds your death. However you take it, when you finally fall your soul skips the judge and goes down to the hells, a level deeper for every four knots.`,
        `An angel's contract (karma +10): base power +3% to +6%, +1% a knot, karma +1 a year. On the terms of years, do its errand once a year to tie a knot; with all ${KNOTS} it keeps you sixty more years.`,
        `Whatever the terms, a pact or contract never adds more than +${Math.round(PACT_CAP * 100)}% to your power.`,
      ],
      related: ["road:pact", "faq:pact", "undying:sealing"],
    },
  );
  for (const p of PRISONS)
    out.push({
      id: `prison:${p.id}`,
      cat: "Undying",
      title: p.name,
      sub: `An old prison · ${WORLDS.find((w) => w.id === p.world)?.name}`,
      body: [p.blurb, `Inside: ${p.inside}.`, "Break the seal (seal arts 40, from age 16) and its guard fights you. Win, and choose: let it out (karma −15, spirit +8, and it follows you if your team has room) or seal it deeper (karma +10, seal arts +10)."],
      related: ["undying:seals"],
    });
  return out;
}

/** Since 0.33: the world fights back, challenges, where and how you're born, years lived. */
function v33Entries(): CodexEntry[] {
  return [
    {
      id: "life:reckoning",
      cat: "Fights",
      title: "The world fights back",
      sub: "報 · since 0.33 · the Gods tab's Reckoning",
      body: [
        "Grow strong enough and it stops being only you who picks the fights. From 16, at most one of these comes for you a year, the worst first. Each is a real fight that can kill you, turn by turn if you play them that way. The Gods tab's Reckoning view shows each one's odds this year and why.",
        "Wrath (怒): kill a god and its pantheon remembers. Each pantheon you've killed a god of sends someone after you: 5% a year, 3% more for every god of it you've killed and 3% more each time it has come. Half that if a god of it yielded to you. It sends a god of it still standing, a little stronger each time, or once none are left, the people who served the gods you killed. Beat them and it's quiet for 6 to 10 years; lose and it's quiet for 3, and a god who beat you leaves its curse.",
        `Struck first (雷): from ${GOD_AGE}, once your power reaches ${(GOD_POWER * 0.8).toLocaleString("en")} (80% of where the gods stand), a god who isn't fond of you may come down unasked to put you down before you climb higher: 4% a year and more the stronger you are, 15% at most. Win and none come for 8 to 12 years; lose and you carry its curse.`,
        `Sensed from beyond (聴): you ring out past your world's edge for power past your world's ceiling, a soul from another world, gods slain, more than one grimoire, each road to the Undying you've walked, each world unmade and each of the Far Reaches you've walked. At 2 or more you're heard: up to 12% a year. What comes is one of ${SEEKERS.length} watchers of Kakusei's own (${SEEKERS.map((x) => x.name.replace(/^(the|a) /, "")).join(", ")}), or someone from a Far Reach you've walked.`,
        "Challengers (挑): from renown 150, people who've heard of you come to your door, more of them for a long win streak: up to 20% a year.",
        "Veil your power (the Gods tab's Reckoning or the Crossroads tab; needs control 40, from 16): you're sensed at a third of the score, struck at by gods at 40% of the odds, and wrath and challengers come less often, but your renown stops growing while you're veiled. Drop the veil whenever you like.",
        "Every god you kill or who yields makes the rest warier: they fight you 5% stronger for each, up to ×1.6.",
        "Careless deaths: train on under 15 health and it can kill you (6% each time, and health −3 when it doesn't). Your body warns you once, under 25.",
      ],
      related: ["ascent:gods", "gods:curses", "life:challenges", "faq:veil", "new:0.33"],
    },
    {
      id: "life:challenges",
      cat: "Growth",
      title: "Challenges",
      sub: `誓い · ${CHALLENGES.length} vows for a life · since 0.33`,
      body: [
        "On the start screen, take any of these vows for the life you're starting. They hold for that life and for an heir who plays it on, and show as seals on its sheet; a new life starts free of them. Each one makes the life harder; none gives anything back but the doing of it.",
        ...CHALLENGES.map((x) => `${x.name} (${x.jp}): ${x.id === "cruel" ? `Everyone you fight is ×${CRUEL} stronger.` : x.blurb}`),
      ],
      related: ["life:reckoning", "life:births"],
    },
    {
      id: "life:births",
      cat: "Growth",
      title: "Where and how you're born",
      sub: `生 · ${BIRTHS.length} ways to come into the world · since 0.33`,
      body: [
        "On the start screen, choose the town you're born in (any place of your world that isn't hidden) and how you came into the world, or leave both to chance. On an isekai start the town is the ordinary world's to choose, not yours.",
        ...BIRTHS.map((b) => `${b.name} (${b.jp}): ${b.does}.`),
      ],
      related: ["life:challenges"],
    },
    {
      id: "life:lived",
      cat: "Growth",
      title: "Years lived",
      sub: "歳 · since 0.33",
      body: [
        "Your age is your body's. Years lived is your life's: every year you've played, through every body you've taken on the Vessel road and every year the Undying kept you. The sheet shows both when they differ, and the playtest notes say which.",
        "A life saved before 0.33 never counted them, so it starts from an estimate: the age, plus the years of every body you left behind, shown as \"at least\".",
        "Every tenth year lived, the life notes where it stands (power, money, renown, fights, skills, people, health and karma) for the playtest notes' history.",
      ],
      related: ["undying:affinity"],
    },
  ];
}

/** What's new in Kakusei Life, newest first. */
/** What's new in each update, newest first (the Codex's "What's new", and the broadsheet since 0.31). */
export const NEWS: CodexEntry[] = [
  {
    id: "new:0.40",
    cat: "What's new",
    title: "0.40: everything in reach, and ten bots that played to the end",
    sub: "Newest",
    body: [
      `Pins (留): up to ${PIN_MAX} actions from any tab, kept under Age up and with the life. Again (再) does your last action once more.`,
      "Find anything to do (探, or /): every action in every tab, with its tab, what it costs and why it's locked. Watch a locked one (待) and you're told the moment it opens.",
      "Keys: Y ages up, R again, 1 to 9 and 0 for tabs, ? lists them. Everyday training now comes first on the Train tab, and the story's lines run the full width again.",
      "Ten goal bots, one in every world, each played three lives to that world's end game. What they found is fixed: a power needed above your world's wall now says the wall is in the way and the one way past it, and in Grey City, the Lantern Era and Hero City, whose own top is below rank SS, power 10 of 10 there opens the Blood road and the deathless forms.",
    ],
    related: ["ways:dock", "ways:walls"],
  },
  {
    id: "new:0.39",
    cat: "What's new",
    title: "0.39: schools of every world",
    body: [
      `${SCHOOLS.length} schools (流), ${SCHOOLS.length / WORLDS.length} in every world, one for each way to fight and live. Each teaches ${STEPS} steps from common to legendary: ${SCHOOLS.length * STEPS} new skills, learned nowhere else.`,
      `Join from age ${SCHOOL_AGE}: ${SCHOOL_OFFERS} take students in your town each year, and you can keep ${SCHOOL_MAX}, or ${SCHOOL_MAX + 1} with a sharp mind. Train in the hall past what you'd reach alone.`,
      "Trials: at level 10 the school's master tests you in a spar. Win and the next step takes the old one's place, never weaker than it.",
      `${SECRETS.length} secret arts, mythic, six in every world: fuse the last steps of two of its schools into one art with both ways at full strength.`,
      `The Skills tab's Skill Book (技録): all ${ABILITIES.length} abilities in every world, with filters, how to get each, what it leads to, and how many your soul has held.`,
    ],
    related: ["ways:schools", "ways:skillbook"],
  },
  {
    id: "new:0.38",
    cat: "What's new",
    title: "0.38: a cast of forty in every world",
    body: [
      `${CAST40.length} new people of the worlds' own (${CAST40.length / WORLDS.length} a world), with the three of 0.32 making forty to a world and ${CAST40.length + CAST.length} in all. Each lives in their own years of the world's history: you meet them only if your life crosses theirs.`,
      "Each has a power of their own and a way it grows: early, steady, late, waking all at once, or never stopping. The people of the cast you know rise with it, year by year.",
      "Their place in history: some have a fate waiting. Stand with them when it comes, and history can wait.",
      "Meet them your way: a friend, a rival, a teacher, someone under your wing, or walk on, by your ages and theirs.",
      "The People tab's The cast (縁): your world's forty era by era, met and not, and how many your soul has met across its lives.",
    ],
    related: ["ways:cast"],
  },
  {
    id: "new:0.37",
    cat: "What's new",
    title: "0.37: below, above and outside",
    body: [
      `Every world's underworld (冥): ${UNDERWORLDS.map((r) => r.name).join(", ")}. Walk it alive from age ${REALM_AGE}, three floors down, each kept by someone of that world. Rule it and you know the way out if you ever fall there when you die.`,
      `Every world's heaven (天): ${HEAVENS.map((r) => r.name).join(", ")}. Three tiers up, open only to karma ${HEAVEN_KARMA} or more; stand at the top and you rise one level higher when you die. Every floor or tier is ×${FLOOR_EDGE} to your power for the life.`,
      `Each world's own outer god (外): ${OUTER_GODS.map((g) => g.name).join(", ")}. It waits past the wall for one who rules below or above. Beat it and you can unmake its world from the top rung.`,
      `The God of All Worlds (皇): your soul counts every world it has ever unmade, life by life. Unmake the last of ${WORLDS.length} and you make them all again, and every life after is born a god of all of them.`,
      "The Gods tab's Below & above shows your world's underworld going down and its heaven going up, the god outside, and a seal for every world you've unmade.",
    ],
    related: ["ways:below", "ways:outer", "ways:allgod"],
  },
  {
    id: "new:0.36",
    cat: "What's new",
    title: "0.36: worlds true to themselves",
    body: [
      `Every world's wall (壁): a rung on its ladder its power can't climb past, and the one way past it its own story tells, at a price. ${WALLS.map((x) => `${WORLDS.find((w) => w.id === x.world)!.name} at ${x.at}`).join(", ")}. The Powers tab shows the ladder, the wall and the way; seek it once a year from one rung below.`,
      `Element spells by grade (属): every open element teaches five spells, one at each grade from Awake to Sovereign, ${ELEMENT_MOVES.length} in all. Carry them like any move.`,
      "The Tome Kingdom's grimoire (書): your tome is one of eleven by attribute, with its own cover and seven spells, one page at a time, the Last Page past the wall. Bind the pages you cast from into your spell slots on the Powers tab.",
      `Your world's own training (修): ${REGIMENS.length} regimens, three to a world, the way its people train. Three scenes on the way, a title at the end, and ×${REGIMEN_EDGE} power in that world for each one finished.`,
      "How the great ones fight (型): every Legend and champion has a style (eight in all, from Onslaught to Sovereign) and a moveset of their own, shown with how to answer it. They fight that way, too.",
    ],
    related: ["ways:walls", "growth:elemspells", "ways:tomes", "growth:regimens", "fight:styles"],
  },
  {
    id: "new:0.35.2",
    cat: "What's new",
    title: "0.35.2: livelier early years, powers with a price, and birth codes",
    body: [
      "A critic bot played many lives the way a curious player does and counted what makes a life-sim dull: years where nothing new happens, the same line over and over, choices that change nothing, a list that jumps by dozens at once, things that tease and never open. What it found was fixed, and a test now holds the game to its numbers.",
      "Livelier early years: a baby can play, explore, hear stories and copy the grown-ups, and three small questions come once in the first years (a first gift, lost at the market, the night sky). No life goes past 6 without a question of its own.",
      "Less of the same: robberies, hunger, thieves, lost children, rank-ups, close calls and old masters' hunters are told several ways; a pact's yearly tithe is still paid every year but told only now and then; Light and Shadow marks no longer swap places every year; and what's locked for a long while folds under Not yet.",
      `Powers with a price (価): ${PRICE.length} skills where the cost is the point, from Empty Bowl and Ground Ear to the Ember Pledge, Kindled Past and the Unkept Promise. Each works in a fight and in life, has a catch you feel, and says what beats it: every skill that knows its counter shows "Beaten by" on its card.`,
      "Birth codes (縁): Birth code at the top of the Life page (or in the Menu) copies a short code for this world, year, what-if history and challenges. A friend enters it on the start screen and is born into the same version of that world, with their own spin, their own dice and their own legacy. Nothing goes online, and a code never carries a spin.",
      "Fixes the bots found: a scene's foe is named (a blank stood where the name goes), rank names take \"an\" (\"an Ember\"), beating an echo again teaches like a spar, a small child's doings leave the list once outgrown, and in Grey City a hunger-born child is fed by the family until 13 (the hunger used to climb with nothing a child could do, and bit twice).",
    ],
    related: ["skill:ember-pledge", "life:challenges", "new:0.34"],
  },
  {
    id: "new:0.34",
    cat: "What's new",
    title: "0.34: every people on one budget, seal anyone you beat, and becoming a world's own kind",
    body: [
      `One budget: every people spends the same ${BUDGET} points its own way (growth, surges, years, gifts and the choice of forms), so none grows twice as fast as another. Humans grow ×1.15, every people has a third road of forms and a second deathless form, and humans a fourth road.`,
      `Seal anyone you beat, a person, a beast, a demon, an angel, even a god: into your grimoire as a page, or into yourself, where it may fight to get out. A demon or angel sealed in you offers a pact on terms you choose, and a pact never adds more than +${Math.round(PACT_CAP * 100)}%.`,
      `${LAST_HOUR.name.charAt(0).toUpperCase()}${LAST_HOUR.name.slice(1)}: no road makes you one of the Undying the moment its last step is done. Death comes to see if you're ready, once a year, and you walk one road at a time.`,
      `Becomings: each of the ${BECOMINGS.length} worlds has its own kind to become, the way its story tells it, and a head who rules it. Be called or born to it, live with the head through summons, audiences and scenes, rise through four ranks, then face the head and take the power or end it, or break away.`,
      "A compact Skills tab: a skill is one row with its own Practise button, what it does folds away, and you can find, filter and sort, so there's far less scrolling to train.",
      "Elsewhere in Kakusei: Chess, with Kakusei's own armoured 3D pieces in red and purple, four levels and two players; and every page now wears its own seal in Life's ink.",
    ],
    related: ["growth:budget", "undying:sealing", "undying:last-hour", "ways:becomings", "undying:side"],
  },
  {
    id: "new:0.33",
    cat: "What's new",
    title: "0.33: the world fights back, challenges, and where and how you're born",
    body: [
      "The world fights back: kill a god and its pantheon sends someone after you; grow too strong and a god strikes first; ring out past your world's edge and something from beyond comes to see why; get famous and challengers come to your door. The Gods tab's Reckoning shows every one's odds and why, and you can veil your power to be harder to find.",
      `Challenges: ${CHALLENGES.length} vows for a life (${CHALLENGES.map((x) => x.name).join(", ")}), chosen on the start screen and shown as seals on the sheet.`,
      `Where and how you're born: pick your town and one of ${BIRTHS.length} births, from a quiet home to a falling star, or leave them to chance.`,
      "Years lived are counted apart from your age, through every body you take; a life from before starts from an estimate. Copy playtest notes now tells nearly everything about the run: how it started, every multiplier on your power, your stats, skills and people by kind, every fight by kind, how the world fought back, places, and a line for every tenth year.",
      "Fixes: coming back from the brink only counts against someone near your strength, and most peoples surge ×1.01 (12 at most); an easy win (two tiers or more below you) teaches your skills no more than a loss; a being bound to serve you serves once; a god you've killed has no grimoire to give and one you hold can't be sought again; a beaten echo only teaches what you don't have yet; anyone grown can take in a child, and the Blood road says why it stops yours. A bug-hunting bot now plays hundreds of lives in every world before each update.",
    ],
    related: ["life:reckoning", "life:challenges", "life:births", "life:lived", "faq:kids", "faq:veil"],
  },
  {
    id: "new:0.32",
    cat: "What's new",
    title: `0.32: ${THREADS.length} scenes of a life, a cast of ${CAST.length} and how often they come`,
    body: [
      `Scenes of a life: ${THREADS.length} questions of Kakusei's own, each with two or three answers, some a chance by a stat and some a real fight.`,
      `Of the worlds (12 in each), of a life's stages (childhood to the elder years) and of each people (${THREADS.filter((t) => t.kind === "people").length}): the night fever, the den under the roots, the merfolk's tide that calls them home, the rock face that makes a dwarf's ears ring.`,
      `Breakthroughs get a scene of their own, your first, third and sixth, and the people you know get ${THREADS.filter((t) => t.kind === "bond").length} scenes of their own: parents, siblings, friends, teachers, rivals, loves, children and followers.`,
      `The cast: ${CAST.length} people, 3 in every world, each met and met again in 3 scenes over the years. How you meet them decides who they are to you.`,
      "They never change what you chose: people, family, name, world, start, clan. Menu, Settings sets how often they come (Many, Usual, Few or Off), and the Soul tab counts the ones your soul has met.",
    ],
    related: ["life:threads", "life:cast", "faq:scenes"],
  },
  {
    id: "new:0.31",
    cat: "What's new",
    title: "0.31: a shelf of lives, life files, the menu, the broadsheet and dev mode",
    body: [
      "The shelf: set the life you're playing aside and start another, up to 5, and take any of them up again. A life you're playing swaps places with the one you take up.",
      "A life to a file and back: copy the life you're playing to a .kakusei-life file, and bring one in (checked first) onto the shelf, on this PC or another.",
      "The menu, on the Life page or with Esc: this life, the shelf, files, Copy playtest notes, New life, the broadsheet and settings in one place.",
      "The broadsheet: every update's news as a special edition, with links to where to find it and to the Codex. Dev mode shows the numbers behind the game and each action's id, and changes nothing.",
      `Four new things at the stall, for legacy points only: People's Thread (choose your people), Wanderer's Bundle (starter gear), the Last Ember (once a life, a death that leaves you at 1 health; hold up to ${EMBERS_MAX}) and Lacquer Crests (${CRESTS.length} frames for your sheet's crest). No money, no draws, no daily rewards.`,
    ],
    related: ["life:shelf", "growth:stall"],
  },
  {
    id: "new:0.30",
    cat: "What's new",
    title: "0.30: worlds of their own: towns, orders, bloodlines and the Tome Kingdom's squads",
    body: [
      `Every place has a doing only it has (${TOWN_WAYS.length} in all), once a year with odds by a stat or a sense: on the World tab, under the place.`,
      `Every world has orders to join from ${ORDER_AGE}, with five ranks by merit (missions you win, its service, its town doings), its own art at the third rank, and the top seat taken from its head in a duel above your match. On the Path tab.`,
      "Every world has one rare family whose blood wakes in three stages, eyes in most worlds, each stage a move: a fight you could lose or the brink of death wakes the first, grief or hard wins the second, and the last comes at rank 7.",
      "The Tome Kingdom: a knight exam of three trials, six squads that bid for you, the Patchwork for the turned-down, a tome that writes its own pages, and the null-born's blank tome rewritten as Kakusei's own.",
      "Every people's gift brings its own move, and the Powers tab shows your world's whole tree of arts: learned, within reach, or locked and why.",
      "Copy playtest notes now says your order and rank, your bloodline's stage, your tome's pages, the knight exams you sat and the town doings you've done.",
    ],
    related: ["ways:towns", "ways:orders", "clans:bloodlines", "ways:tome", "fight:people"],
  },
  {
    id: "new:0.29",
    cat: "What's new",
    title: "0.29: curses from the myths, fights you can lose, your own movesets, missions that matter",
    body: [
      "Lose to a god and live, and you may carry its curse from the old stories: 19 from the Greek, Norse and Egyptian myths and 4 from curse-casters, each with its own bite, years and way to break it. Live it through or break it, and it leaves a skill sized by how bad it was. See them on the Gods tab, under Curses.",
      `Fights aren't sure wins any more: a foe learns a move you keep using in a row (it lands less often and softer until you change it up); no one blow at your match takes more than ${BLOW_CAP}, so nothing ends in the opening; skills stack only so far; and whoever rises to meet you (missions by rank, beings on the ascent, someone who came for you, examiners, Legends) brings your edge with them.`,
      `Growth at the pace of a life: the gods answer from age ${GOD_AGE}, Legends from ${LEGEND_AGE}, and the far realms open one at a time from age ${REACH_AGE[0]} to ${REACH_AGE[REACH_AGE.length - 1]}.`,
      "A moveset you can really change: click a move to swap it into a slot, keep three movesets, and switch sets before a fight's first move.",
      "Missions ask how you go about them, leave leads that build to whoever is behind it, and each rank brings something: better pay, a medic, a move from the archive, a stipend, a fifth posting. The trial opens early when your deeds outgrow your rank. Copy playtest notes now says much more.",
    ],
    related: ["gods:curses", "fight:match", "fight:moves", "fight:office"],
  },
  {
    id: "new:0.28",
    cat: "What's new",
    title: "0.28: people with a nature, encounters with a way in, and the Chronicle",
    body: [
      "Everyone has one of ten natures that decides how they fight, talk and take what you do, and four feelings about you (trust, respect, fear, grudge) that what you do together moves. They remember the last eight things you did to them.",
      "Twelve encounters, from a challenge in the street to an assassin at the inn and a beast taking the livestock. Each shows who, how strong, the stakes and the ground, and you choose the way in: fight, a formal duel, talk, sneak, pay, the ground, or walk away.",
      "What you do with the beaten really differs now: absorb a skill at level 1 to 3 (it takes a year to settle), devour them for a taste of what they were (and a hunger that grows), make them serve you, ask what they know, spare them or finish them. The report of the fight comes first.",
      "Five chapters of a life, and a Chronicle tab that keeps what mattered in each, with four grandparents above your parents who each passed something down.",
      "Gods now stand at 0.9 to 1.2 times your power with a signature move each, are as hard to hurt as you are, hit with half your skills' edge, find you however well you dodge and won't be held or stopped; no blow takes more than 40 from either of you (or from a Legend), and near a god your wounds close at half speed; no god, Legend or mirror can be talked out of a fight. Every Legend gets up once more (the greatest twice), and the deathless form is a trial every three years whose failures can kill, with its odds shown. Animals have the skills of a body, not a family's.",
    ],
    related: ["people:natures", "people:memory", "fight:encounters", "fight:spoils", "life:chronicle", "life:ancestors"],
  },
  {
    id: "new:0.27",
    cat: "What's new",
    title: "0.27: fights turn by turn, moves, missions, maps and the Far Reaches",
    body: [
      "Real fights are turn by turn now: pick a move and a target each turn, with speed, wind-ups you can see coming, statuses, the ground, bosses that get up again, defences and waves. Auto plays the rest out. Turn it off on the Fight tab.",
      "A moveset you equip: the basics, and moves from every skill, spell, art and form you have, in your world's power. Moves level up as you use them and awaken at level 10. Far schools: time, space, weight, erasing, seams, endings and more.",
      "After a win, choose: take a move, absorb a skill, devour them (growth by feasting, at a price), spare them or leave them. Hard wins forge you. The Growth card has a sixth part: Battle.",
      "A map of every world with five wilds to explore and hunt in, and a mission office with ranks F to S, a board of four missions a year and a rank trial.",
      "The Far Reaches: six realms past the Crossroads, ranked above every world, with fifteen Legends to face or learn from. New ranks past Beyond. The gods are always at least your match now, and get up twice.",
    ],
    related: ["fight:turns", "fight:moves", "fight:spoils", "fight:office", "fight:map", "fight:far"],
  },
  {
    id: "new:0.26",
    cat: "What's new",
    title: "0.26: growth by ×, rivals, and each world's own ways",
    body: [
      "Power grows by multiplying: your people, breakthroughs (training fills the bar, all of it once a stat tops out), coming back from the brink, your form and your arts. Stats still top out at 100; power doesn't. The sheet's Growth card shows each multiplier.",
      `Three more slots to spin: talent (${times(0.8)} to ${times(3)} on everything training gives), an inborn art of your world, and your soul affinity. God mode picks them too.`,
      "Every world has its own flow of time (a year on the Pale Shore wears you like half a year), its own three-part story with choices, two trades of its own, and three arts you can be born with or learn from a master.",
      "Rivals: strong people with their own age, trait and art, who grow while you do. Your sensing reach shows how far around you that you can feel, and you feel it when someone in town awakens.",
      "The Cursed Capital's healing art, Malice turned back, can now be learned from the academy doctor in its story (and, rarely, on the brink), with a second art, run backwards, for those who master it.",
      `However much adds to them, never more than ${POINT_CAP} action or social points a year.`,
    ],
    related: ["growth:times", "growth:talent", "ways:rivals", "ways:sense", "ways:capital", "faq:stuck"],
  },
  {
    id: "new:0.25.1",
    cat: "What's new",
    title: "0.25.1: more clans, admin tools, and a steadier game",
    body: [
      `Thirty new clans to be born into, three in every world: two clans and a rarer great clan, each with an art its children are born with. They come from the spin like any family, and pass down. Each world's Codex page under Clans lists every family and its odds.`,
      "Admin mode (the owner's admin password) now spins without limit, and adds God's hand to a life: refill points, heal, +1,000 money, +10 to every stat, clear taboo, show hidden places. Each use is written in the life.",
      "Steadier: a sweep that plays hundreds of random lives in every world found nothing broken, and now runs with every check, along with old saves and damaged legacy files.",
      "The Codex no longer calls 0.24 the newest.",
    ],
    related: ["clans:tenka", "clans:valleys", "faq:undying"],
  },
  {
    id: "new:0.25",
    cat: "What's new",
    title: "0.25: the roads to the Undying",
    body: [
      "Immortality as the last goal: five roads on the new Undying tab, each with its price, or a vow to live out your days.",
      `Every people has a deathless last form, from age 40 once you've stood at rank SS (${DEATHLESS_AT.toLocaleString("en")}); in a world whose own top is below SS (Grey City, the Lantern Era, Hero City), power 10 of 10 there does instead.`,
      `Die with a grudge and linger as a ${SPIRIT_NAME}: haunt, possess, and grow your dread to ${UNENDING_AT} to become the Unending Grudge.`,
      "Take another body: a rival's, a follower's, or one you grew.",
      "The seal arts, talismans, the old prisons, a hidden death, and pacts with demons and contracts with angels.",
      "Nothing undying learns itself: the seal arts come from a seal master in one town of each world, or a library's seal books; moving a soul from a beaten demon or a hidden library's forbidden pages.",
      "Every undying art is a chance, from your soul affinity (born, then raised by soul skills, Spirit and past lives) and your seal arts. A failed try makes the next likelier.",
      "Break the old taboos and each world's wardens come for you, more of them at once the more you've broken.",
    ],
    related: ["faq:undying", "faq:linger", "faq:pact", "undying:seals", "undying:affinity", "undying:wardens"],
  },
  {
    id: "new:0.24",
    cat: "What's new",
    title: "0.24: the ascent, the peoples of the old stories, and work",
    body: [
      "The gods are the last fights there are. Before them come the higher beings: four floors of demons and angels, then the old giant each pantheon fought, then each god's own people. Every one you beat teaches you its spell. A god fights with three spells and a second phase; beat it to the death, or until it yields.",
      "Spells: a grimoire that speaks for you brings its god's three spells into every fight, cast in place of a blow for breath, with a wait between casts. Gods and higher beings cast theirs at you.",
      "One grimoire a life by the usual rule. A god you beat or make yield gives its grimoire on top.",
      "Realms and worlds have laws. Go in uninvited and you lose a fifth of your power in a realm, or a quarter in a world (with your strongest gift sealed) until its will accepts you. Ask leave first, at the Crossroads or in the Gods tab.",
      "New peoples to spin: dwarves (born miners), elves (every god likes them), orcs, gnomes, giantkin, merfolk, oni, tengu and fox folk, each with gifts, awakenings and four evolutions.",
      "Work: ten trades with five ranks each, from Apprentice to a Grandmaster's title. Miners dig ore and star-iron; smiths forge it into gear.",
      "A tidier page: Age +1 year, the points and the focus stay pinned at the top while you scroll; actions show their names only (tick Details to see what each does); the body folds away.",
    ],
    related: ["faq:ascent", "faq:spells", "faq:grimoire", "faq:intrusion", "faq:jobs", "faq:folk", "ascent:gods"],
  },
  {
    id: "new:0.23",
    cat: "What's new",
    title: "0.23: the spin, elements and ambitions",
    body: [
      "Every life spins for its start: when you're born, your family, your people, your family name, a birth gift and your elements. Three re-spins are free with every birth, and the Turning Thread at the stall adds one more (bought with legacy points earned in play; spins are never sold). In admin mode, god mode picks every slot by hand.",
      "Twelve elements, each with a score from 0 to 600 and a grade from Dormant to Sovereign. Below 60 an element is locked: try to open it once a year from age 10. An open element trains, speeds the skills of its kind, and your leading one adds weight to every blow.",
      "Notices: every action, choice and year shows what it changed in exact numbers, and the Story tab keeps a timeline of the last 60.",
      "Ambitions: from age 12, set your heart on one big goal. Fulfilling it pays legacy points, a title and a good mood. You can change it every five years.",
      "Feats kept by your soul from life to life (2 legacy points each, once), and the collection: every skill, trait and gift your soul has ever held.",
    ],
    related: ["faq:spin", "faq:god", "faq:elements", "faq:notices", "faq:ambition", "faq:feats"],
  },
  {
    id: "new:0.22",
    cat: "What's new",
    title: "0.22: teachers, Breaches and your team",
    body: [
      "Rare skills only grow so far alone (rare to level 7, epic to 5, legendary to 4, mythical to 3). Teachers, town trainers and masters you go looking for take them further, and teachers can teach skills you don't have yet.",
      "Breaches: seven powers that each break one of the game's laws. Study the seams of the world once its rules have bent for you, open one Breach a life, and grow it only by rehearsing it, at a price.",
      "Your team: a foe you clearly outclass may kneel and ask to follow you, and with a name, admirers ask too. Followers fight beside you, can be drilled, sent on jobs or let go, and leave if their loyalty fades.",
      "Unmaking: grow to twice your world's ceiling and you can end it, after a question, for its ash and its best champion's art. It costs most of your karma and everyone you had there, and the world stays closed to your soul for 3 lives. (Since 0.37, beating the god outside a world lets you unmake it from its top rung, and unmaking every world makes you the God of All Worlds.)",
      "Pace skills give more action or social points, free training sessions or faster learning. Skill cards show the numbers.",
    ],
    related: ["faq:teacher", "faq:breach", "faq:team", "faq:unmake", "faq:pace"],
  },
  {
    id: "new:0.21",
    cat: "What's new",
    title: "0.21: the basics",
    body: [
      "Every people can evolve twice in a life, hybrids too: a first form from age 15 and a second from 25.",
      "The Codex has related links, back and forward, saved articles, What's new and Questions.",
      "Anomaly skills (glitches in your own story) and the Seven Lights and Seven Shadows, with a bonus for holding a set.",
      "Family names with a rarity and a small gift, passed down to your children.",
      "An advisor skill that slowly grows a mind of its own; skills far above your rank strain you; and a beaten foe's skill can be devoured or absorbed.",
      "Points by age: 1 action point as a small child, 2 from 6, 4 from 13 and 6 from 18, with separate social points for people. Both show as numbers.",
      "Fair fights: strangers come from the world, not from your level, so a bandit stays a bandit. Speed decides who strikes first, and a faster foe's blow worth more than your whole body kills.",
    ],
    related: ["faq:evolve", "faq:names", "faq:strain", "faq:strength", "faq:speed"],
  },
  {
    id: "new:0.20",
    cat: "What's new",
    title: "0.20: the soul's road",
    body: [
      "Worlds open one by one as your souls do great things; each birth drops you in a random era, sometimes on a what-if timeline.",
      "Karma, the judge, and each world's afterlife; trials if you fall, boons if you rise.",
      "The legacy stall, passing traits to kin, the time loop, the old gods and their grimoires, and breaking the world walls.",
      "Start from the Plain World and step through a gate, or make a custom start.",
    ],
    related: ["faq:worlds", "faq:death", "faq:loop"],
  },
  {
    id: "new:0.19",
    cat: "What's new",
    title: "0.19: skills and the one ladder",
    body: [
      "Skills with rarities, fighting and everyday uses and a catch; fusing and evolving them.",
      "The one ladder of universal power, the Crossroads and its champions.",
      "Wounds, conditions and stamina; peoples, hybrids and bloodlines; towns, libraries, hidden books, runes and the Codex.",
    ],
    related: ["rank:how", "faq:fuse", "faq:hybrid"],
  },
  {
    id: "new:0.18",
    cat: "What's new",
    title: "0.18: Kakusei Life",
    body: ["A life, year by year, in one of ten worlds with its own power: train, fight, love, grow old, and leave something behind."],
    related: ["faq:stronger"],
  },
];

/** Questions people ask, with the answers. */
const FAQ: CodexEntry[] = (
  [
    ["kids", "Why can't I have children?", "You need a partner or spouse, and a body that can: the Blood road stops your blood quickening, and the card says so. Anyone grown can take in a child instead (People, from 20, once every three years): they take your name and can carry your life on.", ["life:lived"]],
    ["veil", "Gods and stranger things keep coming for me. Can I hide?", "Veil your power on the Gods tab's Reckoning (control 40, from 16): you're much harder to sense or strike at, but your renown stops growing while you're veiled. The same view shows what's coming and why.", ["life:reckoning"]],
    ["lived", "Why are my age and my years lived different?", "Your age is your body's; years lived count every year of the life, through every body you've taken. A life from before 0.33 starts from an estimate.", ["life:lived"]],
    ["scenes", "Can I have fewer of the questions some years bring, or none?", "Yes: Menu, Settings, Scenes of a life: Many, Usual (the default), Few or Off. That's the 0.32 scenes only; the world's usual events still come. It's kept on this PC and changes nothing you chose for a life.", ["life:threads"]],
    ["stronger", "How do I get stronger?", "Train your body, spirit, control and mind; practise shared skills; learn and master techniques; win fights. Your world's ranks are on the Story tab and the one ladder is on the Crossroads.", ["rank:how"]],
    ["cap", "Why won't my rank go up?", "A young body is capped: the cap lifts as you grow up. Prodigies lift it sooner. Training still counts while you're capped, and it shows once the cap lifts.", []],
    ["worlds", "How do other worlds open?", "Each world opens to your soul when a life does something great near it: the roads on the world map say what. Your first soul can be born anywhere.", []],
    ["death", "What happens when I die?", "You face the judge. Your karma decides: rise and choose a boon, return as you are, or fall and face trials. Then you earn legacy points for the stall.", []],
    ["carry", "What does my soul keep?", "Skills your soul slots can carry, your karma, legacy points and what you bought at the stall. Race gifts, evolutions, blessings and family gifts stay with the life.", []],
    ["hybrid", "How do hybrids work?", "A child of two peoples gets both gifts and Hybrid Vigor; parents from two worlds add Twin Currents. Hybrids can take a hybrid evolution or one of either people's.", ["form:f-braided-blood"]],
    ["evolve", "How do I evolve my people?", "From age 15, the Skills tab offers your people's first forms once you meet their needs; take one. From age 25 the second form that grows out of it opens. One first form a life.", []],
    ["fuse", "How do I fuse skills?", "Get both skills to the level the fusion asks; the Skills tab offers it. Both are used up, and it can fail and cost a level of each.", []],
    ["books", "Where are the hidden books?", "In libraries, if you search them, or open to anyone at rank 6. Until you find one it's a question mark here.", []],
    ["loop", "What is the time loop?", "An anchor lets you go back to an earlier year of this life. You can hold three; the legacy stall sells them.", []],
    ["names", "What is a family name for?", "Every family name has a rarity, from common to mythical, and a small gift that its children are born with. You keep it when you marry, and pass it down. It can't be bought.", []],
    ["strain", "Why does a skill hurt me?", "A legendary skill strains you below rank 4, a mythical one below 6 and a unique one below 8: fights tire you faster, you hit softer and you heal slower. Raise your rank, or train your mind: every 25 Mind bears one step of it. Your people's, your name's and the gods' gifts never strain you.", []],
    ["strength", "How do you judge whether someone is strong?", "Everyone, you included, has a power rating on their world's ladder: body, energy, control, mind, skills, techniques and gear all count. The rating gives a tier, 1 to 10 (11 is divine). Strangers come from the world itself: most people are tier 1 to 3, a few are 4 to 6, and only a handful in a whole age reach 8 or more. Nobody is made to match you: if you're a god, a bandit is still a bandit, and most will think better of it. Named people (champions, rivals, examiners, those sent after you, bosses) have their own strength.", ["faq:speed", "rank:how"]],
    ["speed", "Why did they hit first?", "Power isn't speed. Quick feet, sharp senses and Will: Sense make you faster; heavy armour slows you. A foe faster than you strikes first, and one twice as fast strikes twice. If a faster foe lands a blow worth more than your whole body's health, you die, however lucky you are: only a skill that saves you from a killing blow helps then. Sparring partners pull that punch.", ["faq:strength"]],
    ["teacher", "Why won't my skill grow?", "Rare skills only grow so far by practice, fights and time alone: rare to level 7, epic to 5, legendary to 4, mythical to 3. The card says \"needs a teacher\" when you get there. A teacher who knows the skill can take you as far as they can go (it says how far on their card); town trainers go to 7. If nobody you know can teach it, the Skills tab lets you look for a master, once a year: bigger places and more renown help. Unique powers can't be taught, so they grow alone all the way. Since 0.33 a win over someone two tiers or more below you teaches the skills you used no more than a loss does.", ["faq:breach"]],
    ["breach", "What is a Breach?", "A Breach is a power that breaks one of the laws every life here follows: the top of your world's ladder, who strikes first, death, the length of a year, energy, needing a teacher, or how much your soul can carry. Nobody is born with one. Once you've seen the world's rules bend (nearly dying, breaking out of a world, a time loop, a crack in your story, or tier 7), you can study the seams of the world on the Skills tab. At 100% you open one Breach, one a life, and it grows only by rehearsing it, at the price it names.", ["faq:teacher"]],
    ["team", "How do I get followers?", "Beat someone you clearly outclass, fairly, and they may kneel and ask to follow you. With renown 15 or more, admirers ask too, once a year. You can lead 2, more with charm and presence. Followers fight beside you in real fights (not spars), can be drilled stronger or sent on jobs for money, and leave if you ignore them for years. One who leaves angry may take money with them.", ["faq:strength"]],
    ["unmake", "Can I unmake a world?", "Only once you've grown to twice its ceiling, or to its top rung once you've beaten the god outside it (since 0.37). The Crossroads tab offers it, and you're asked before anything happens. It costs most of your karma and everyone you had in that world, and the world stays closed to your soul for 3 lives before it grows back. You keep its ash (a soul-bound trait every later life is born with), its best champion's art and a heavier soul, and you step out into a neighbouring world. Unmake every world, life by life, and you become the God of All Worlds.", ["faq:worlds", "ways:allgod"]],
    ["spin", "How does the spin work?", "Every new life spins nine slots: the year you're born, your family, your people, your family name, a birth gift, your twelve elements, your talent, an inborn art of your world (most get none) and your soul affinity. Each slot can be spun again on its own, three times a birth for free, one more for each Turning Thread bought at the stall (up to three). The Era Compass and the Lineage Thread let you choose the year and the family instead. Spins can't be bought with money, and nothing here ever asks for any.", ["faq:god", "faq:elements"]],
    ["god", "What is god mode?", "With admin mode unlocked (the owner's admin password), the start screen offers god mode: pick the year, family, people, family name, birth gift, talent, inborn art, soul affinity, every element and up to twelve abilities by hand, with no points. Everyone else spins. Admin mode is checked in the app, like the rest of admin mode; a save file edited by hand could always change a life.", ["faq:spin"]],
    ["elements", "What are elements for?", "Fire, Water, Thunder, Wind, Earth, Frost, Wood, Metal, Light, Shadow, Void and Star. Each has a score up to 600 and a grade: Dormant, Faint (25), Awake (60), Keen (120), Radiant (220), Peerless (360) and Sovereign (600). At 60 or more an element is open: train it on the Train tab, and skills of its kind level up to 50% faster at the top. Below 60 it's locked: from age 10 you can try to open one a year (spirit helps). Your leading open element adds up to 20% weight to every blow.", ["faq:spin"]],
    ["notices", "Where do I see exactly what changed?", "After each action, choice or year, a notice shows each number that moved (health, stats, trainings, elements, money, karma, renown) and any new skill, level, technique or tier. The Story tab's Timeline keeps the last 60.", []],
    ["ambition", "What is an ambition?", "One big goal for this life, chosen on the Story tab from age 12: reach tier 8, hold 5,000 money, lead six followers, top a path, bring a skill to level 10, live to 90, raise three children, finish eight books, raise an element to Peerless, karma +60, renown 80, or break into another world. Fulfil it for legacy points, a title and a good mood, then choose another. You can change your ambition every five years.", ["faq:feats"]],
    ["feats", "What are feats and the collection?", "Feats are deeds your soul keeps from life to life: first win, tier 10, Sovereign element, three ambitions in one life and more. Each pays 2 legacy points once, when the life that earned it is judged. The collection counts every skill, trait, gift and blessing your soul has ever held; both are on the Soul tab.", ["faq:ambition"]],
    ["pace", "How do I get more points or train faster?", "Pace skills: Early Riser and Long Day add action points, Open Door and Hearthkeeper add social points, Many Hands adds both, Drill Book and Drillmaster give free training sessions, and Quick Study makes skills level faster. Each has a catch. Look for them in libraries, with town trainers and teachers. The Pace line on a skill card gives the numbers. However many add up, a year never has more than 30 action points or 30 social points.", ["faq:teacher", "growth:cap"]],
    ["ascent", "How do I fight a god?", "From age 16, once the Crossroads is open to you, the Gods tab's Ascent view shows the climb: beat a demon or an angel on each of four floors, then one of the old giants, then both of a god's own people, then the god itself. You can face a being once a year, from 40% of its power. Go in invited (the god's favour, your karma, or leave asked in Realms) or each realm's law weighs on you.", ["ascent:gods", "faq:intrusion"]],
    ["grimoire", "Why is my second grimoire quiet?", "By the usual rule, one grimoire speaks for you a life: your strongest, besides any you won from a god. Beat a god or make it yield and its grimoire speaks on top. Quiet grimoires stay in your skills and come back if the one that speaks is lost.", ["faq:ascent"]],
    ["spells", "How do spells work?", "In a fight you cast in place of a blow, when it helps: a heal when you're hurt, a ward or a veil at the start, a hex or a bind against someone stronger, a strike otherwise. Each costs breath and waits a few rounds; some only once a fight. Strikes, drains and binds can miss unless they never miss. The Spellbook view lists yours with exact numbers.", ["faq:grimoire"]],
    ["intrusion", "Why is my power held back?", "You went into a world or realm uninvited. A realm's law takes 20% and silences other gods' spells while you're there. A world's will takes 25% and seals your strongest gift until it accepts you (10 points: one a year, more if you're good, more if you serve it). Ask leave first and you go in as a guest.", ["faq:ascent"]],
    ["stuck", "My stats are at 100. Can I still get stronger?", "Yes. Power grows by multiplying, not adding: from 16, training fills the breakthrough bar (all of it once a stat tops out), and each breakthrough multiplies your power. Coming back from the brink, your people's forms and each world's arts multiply it too. The Growth card on the sheet shows them all.", ["growth:times", "growth:breaks"]],
    ["jobs", "How do jobs work?", "From age 14, pick a trade on the Path tab. It pays every year, and each shift you put in (an action point) teaches you the trade and brings what it brings: ore, gear, pelts, books, friends. Five ranks, Apprentice to Grandmaster, each paying more; your people and the trade's god can make you learn faster. Leaving keeps what you learned. Every world also has two trades of its own, found only there.", ["ways:tenka"]],
    ["folk", "What can the new peoples do?", "Each is born with a gift and grows into an awakening and four evolutions. Dwarves mine faster, never get caught in a cave-in and bring up more ore; elves win every god's favour faster; orcs grow fiercer with every win; gnomes tinker; giantkin hit like landslides; merfolk sing to the sea; oni and tengu are Tenka's and the Valleys' old folk; fox folk grow tails as they age. Read each people's page under Peoples.", []],
    ["undying", "Can I become immortal?", "Yes, by one of five roads on the Undying tab: your people's deathless form, lingering as a Grudgebound, taking new bodies, hiding your death, or a demon's pact. Each has a price written on its card, and a road can be walked while you're one of the Undying by another. Or vow to live out your days, for a calmer life and more legacy. You can still be killed on every road but the Hidden one.", ["road:blood", "road:spirit", "road:vessel", "road:hidden", "road:pact", "road:days"]],
    ["linger", "Why can't I linger after I die?", "Only a soul with a grudge lingers: swear the grudge-vow on the Undying tab while you live (from 16, with karma −25 or worse, ten fights lost or someone you loved gone), or die by violence with karma −25 or worse. It happens once a life, never while a demon's pact holds your soul, and never after the judge has seen you.", ["undying:spirit"]],
    ["pact", "Should I take a demon's pact?", "It makes you stronger at once and, with ten knots, keeps you from old age. But you lose a tenth of your health while it holds, and when you die your soul goes to the hells without a judgment. An angel's contract is weaker and costs nothing.", ["undying:pacts"]],
    ["free", "Do I have to pay for anything?", "No. Kakusei Life is free: there is no shop for real money, no passes and no codes. Legacy points are earned by living.", []],
    ["private", "Does my story leave my PC?", "No. Your lives are saved in Kakusei's life folder on this PC. Ask Kakusei can read your power and rank, never your story log.", []],
  ] as [string, string, string, string[]][]
).map(([id, q, a, related]) => ({ id: `faq:${id}`, cat: "Questions" as const, title: q, body: [a], related }));

/** The articles an article links to, as this life sees them. */
export function relatedOf(entries: CodexEntry[], e: CodexEntry): CodexEntry[] {
  const by = new Map(entries.map((x) => [x.id, x]));
  return [...new Set(e.related ?? [])].map((id) => by.get(id)).filter((x): x is CodexEntry => !!x && x.id !== e.id);
}

function woundText(k: string): string {
  const t: Record<string, string> = {
    bruise: "Gone by the end of the year.",
    strain: "A pulled muscle or a torn tendon: a year or two.",
    cut: "Heals in a year or two; deep ones bleed.",
    burn: "Slow to heal and can scar.",
    fracture: "A broken bone: one to three years.",
    deep: "A deep wound: up to four years, and it can scar.",
    lost: "A lost arm, leg or eye: permanent, unless something regrows it.",
    scar: "Healed. Only a mark now.",
  };
  return `${t[k] ?? ""} Wounds to arms weaken your blows, to legs your footwork, to the chest your health.`;
}

/** The Codex as this life sees it: what's yours marked, and hidden books hidden until found. */
export function codex(l?: Life | null): CodexEntry[] {
  base ??= build();
  if (!l) return base.map((e) => (e.cat === "Books" ? secret(e) : e));
  const owned = new Set(l.abilities?.map((a) => a.id) ?? []);
  const found = new Set(l.found ?? []);
  return base.map((e) => {
    if (e.cat === "Books") return found.has(e.id.slice(5)) ? { ...e, known: true } : secret(e);
    if (e.cat === "Skills") return owned.has(e.id.slice(6)) ? { ...e, known: true } : e;
    if (e.cat === "Places") return e.id === `place:${l.world}:${l.place}` ? { ...e, known: true } : e;
    if (e.cat === "Titles") return l.titles?.includes(e.id.slice(6)) ? { ...e, known: true } : e;
    if (e.cat === "Worlds") return e.id === `world:${l.world}` ? { ...e, known: true } : e;
    if (e.cat === "Evolutions") return owned.has(e.id.slice(5)) ? { ...e, known: true } : e;
    return e;
  });
}

function secret(e: CodexEntry): CodexEntry {
  return { ...e, title: "A hidden book", body: ["Somewhere in one of the worlds. Search the libraries."], sub: e.sub?.split(" · ")[0], secret: true };
}

export function searchCodex(entries: CodexEntry[], q: string, cat?: CodexCat | "All"): CodexEntry[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => (!cat || cat === "All" || e.cat === cat) && words.every((w) => `${e.title} ${e.sub ?? ""} ${e.body.join(" ")}`.toLowerCase().includes(w)));
}
