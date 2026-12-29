// The Pale Shore's twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const SHORE_SCHOOLS = schoolsOf("shore", [
  ["strike", "breakwater", "Breakwater Cut", "trouble", "Shore wardens who cut like a wave hitting the wall.", "Gate-wardens' pay", "Lost souls and worse come to test you", "Cut the incoming waves at the pier's end until one stops."],
  ["guard", "seawall", "Seawall Stance", "heavy", "The oldest wardens' guard: a blade held low, like a wall against the tide.", "Spirits pass your home by", "You plant your feet like the wall itself", "Hold the stance on the seawall through a whole tide."],
  ["swift", "gull-step", "Gull Step", "open", "Couriers between the gates who blink from pier to pier.", "The pier roads stay quiet for you, and the tides favour you", "You leave your guard on the last pier", "Cross the harbour on the posts without wetting a foot."],
  ["edge", "driftglass", "Driftglass Edge", "stamina", "Blades honed on sea glass until they cut a soul clean.", "Wardens prize your blade-work", "Every honed cut pulls on your Soul Weight", "Hone a blade on driftglass every night for a year."],
  ["endure", "undertow", "Undertow Hold", "mood", "Wardens who hold the line through storms that last a week.", "The cold sea air only toughens you", "The grey weeks get into your heart", "Stand in the surf at the turn of the tide and don't give a step."],
  ["sense", "lighthouse", "Lighthouse Eye", "trouble", "Keepers who see a soul's weight through the fog.", "You spot wrecks worth salvage, and danger before it lands", "The lost are drawn to your light", "Keep the lamp lit through a fog and name every ship that passes."],
  ["mend", "tidepool", "Tidepool Rite", "upkeep", "Priests who wash a wound in salt water and Soul Weight.", "Salt and patience heal you", "The rite's salts and oils cost money", "Wash the wounded at the tidepools every morning."],
  ["awe", "captains-weight", "Captain's Weight", "mood", "Captains whose Soul Weight presses on a room like deep water.", "Crews follow you, and people warm to you", "Command keeps you apart", "Give an order on the deck in a gale, and be heard."],
  ["brink", "drowned-oath", "Drowned Oath", "worn", "Wardens who came back from the sea floor and never feared drowning again.", "Sickness and curses slide off you", "Your body never quite came back up", "Sink to the harbour floor and wait until you stop being afraid."],
  ["bind", "anchor-chain", "Anchor Chain", "stamina", "Binders who weigh a foe down with chains of Soul Weight.", "Raiders find your house hard to leave", "Holding the chain drags on you", "Haul an anchor up by hand, then let it pull you down."],
  ["trade", "ferry-guild", "Ferry Guild", "trouble", "The ferrymen, who charge the living and the dead alike.", "Fares and tolls come in", "Not every passenger wants to pay", "Row the crossing every day, whatever the weather."],
  ["lore", "tide-ledger", "Tide Ledger", "mood", "Clerks of the gates who weigh every soul that passes and write it down.", "The ledgers teach you quickly", "Reading the dead's accounts is grim work", "Copy a page of the ledger every day, and learn every name on it."],
]);

export const SHORE_SECRETS = secretsOf("shore", [
  ["wave-through-glass", "Wave Through Glass", "Breakwater's force through Driftglass's edge: a cut that crashes through anything and leaves it clean.", "The sea answers it, loudly"],
  ["the-seawall-endures", "The Seawall Endures", "Seawall Stance in the Undertow: the guard and the hold become one wall that never falls.", "You can't move while you're the wall"],
  ["gull-over-the-lamp", "Gull over the Lamp", "Gull Step by Lighthouse Eye's light: you're always where they aren't looking.", "Your eyes burn for hours"],
  ["salt-of-the-drowned", "Salt of the Drowned", "The Tidepool Rite on the Drowned Oath: wounds wash away the nearer you come to the floor.", "Every use tastes of seawater"],
  ["captain-in-chains", "Captain in Chains", "The Captain's Weight laid on with the Anchor Chain: they kneel, and they stay down.", "It weighs on you as much as them"],
  ["the-last-fare", "The Last Fare", "The Ferry Guild's toll written into the Tide Ledger: a price on everything, collected in full.", "Somebody always pays more than they owed"],
]);
