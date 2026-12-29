// The Sand Kingdoms' twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const SANDS_SCHOOLS = schoolsOf("sands", [
  ["strike", "dune-hammer", "Dune Hammer", "trouble", "Caravan guards who hit like a sandstorm hits a tent.", "Caravans pay for a guard like you", "Raiders come to see who guards the caravan", "Pound a sack of wet sand until it's as hard as stone."],
  ["guard", "oasis-wall", "Oasis Wall", "heavy", "A mote-ward from the oldest oasis, raised like water rising out of sand.", "Raiders pass your tent by", "The ward roots you like a well", "Raise the ward around a spring and keep the sand out for a day."],
  ["swift", "mirage-run", "Mirage Run", "open", "Desert runners who move like heat on the horizon.", "The dune roads stay quiet, and fortune runs your way", "You run past your own guard", "Race the shadow of a dune from dawn until it's gone."],
  ["edge", "glass-formula", "Glass Formula", "stamina", "Formula-cutters who melt sand into blades of glass.", "Your glasswork is wanted for runes and lenses", "Melting sand with motes burns your breath", "Write the glass formula in the sand, then in the air, then in the blade."],
  ["endure", "camels-patience", "Camel's Patience", "mood", "Nomads who walk a week without water and fight at the end of it.", "The heat makes you harder", "It makes you dry and patient to a fault", "Walk the long road between oases on half a skin of water."],
  ["sense", "star-reading", "Star Reading", "trouble", "Navigators who read the motes in the air like stars.", "You find the wells, the ruins and the safe roads", "Some of what you find is guarded", "Name every star from dusk until dawn, then the motes between them."],
  ["mend", "palm-shade", "Palm Shade", "upkeep", "Oasis healers who cool a fever with water formulas.", "Cool water and formulas heal you", "Clean water is never cheap in the desert", "Cool a fever with your hands and a single cup of water."],
  ["awe", "sultans-court", "Sultan's Court", "mood", "Courtiers whose motes glitter like a crown when they speak.", "The court pays for your counsel, and people warm to you", "Court life is all smiles and no friends", "Hold a whole court silent with one sentence."],
  ["brink", "scorpions-last", "Scorpion's Last", "worn", "Exiles who strike hardest when they're dying, like the scorpion.", "Venom and curses barely touch you", "Your body never recovers from what you've drunk", "Take a little venom every day until it stops hurting."],
  ["bind", "sandglass", "Sandglass Bind", "stamina", "Binders who pour sand into a foe's motes until they slow to nothing.", "Thieves get stuck in your doorway", "Pouring the sand drains you", "Turn the hourglass with motes alone, a grain at a time."],
  ["trade", "caravan-ledger", "Caravan Ledger", "trouble", "The great trading houses' formulas for counting, weighing and haggling.", "Every deal goes your way", "Rival houses send their knives", "Weigh a caravan's goods by eye and be right to the grain."],
  ["lore", "academy-of-formulas", "Academy of Formulas", "mood", "The royal academy, where a formula can be argued over for a lifetime.", "Formulas and books open to you", "Endless argument wears you down", "Argue one formula with the masters until they're the ones who stop."],
]);

export const SANDS_SECRETS = secretsOf("sands", [
  ["sandstorm-glass", "Sandstorm Glass", "The Dune Hammer swung through the Glass Formula: a storm of blades melted out of the air.", "It leaves a glass desert behind"],
  ["the-oasis-never-dries", "The Oasis Never Dries", "Oasis Wall and Camel's Patience together: a ward that holds as long as you do, and you hold forever.", "You can't step out of it"],
  ["mirage-by-starlight", "Mirage by Starlight", "Mirage Run read by Star Reading: you move where the stars say they'll miss.", "It leaves you lost for hours"],
  ["venom-in-the-shade", "Venom in the Shade", "Palm Shade's cool water on the Scorpion's Last: the poison that should kill you heals you instead.", "It hurts like the sting every time"],
  ["the-sultans-hourglass", "The Sultan's Hourglass", "The Sultan's Court and the Sandglass Bind: one word and their time runs out.", "The court never forgets who spoke"],
  ["ledger-of-the-academy", "Ledger of the Academy", "The Caravan Ledger kept in the Academy's formulas: everything weighed, everything proven, everything paid.", "It takes a lifetime to check"],
]);
