// Every world in Kakusei Life, in the order the start screen shows them.
import type { World } from "../core.ts";
import { clansOf } from "../clans.ts";
import { capital } from "./capital.ts";
import { grey } from "./grey.ts";
import { grimoire } from "./grimoire.ts";
import { heroes } from "./heroes.ts";
import { lantern } from "./lantern.ts";
import { sands } from "./sands.ts";
import { shore } from "./shore.ts";
import { tenka } from "./tenka.ts";
import { valleys } from "./valleys.ts";
import { wilds } from "./wilds.ts";

export const WORLDS: World[] = [valleys, shore, sands, tenka, grey, lantern, capital, wilds, grimoire, heroes];

// Each world's clans join its families once, after its own.
for (const w of WORLDS) if (!w.origins.some((o) => o.clanArt)) w.origins.push(...clansOf(w.id));
