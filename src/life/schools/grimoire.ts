// The Tome Kingdom's twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const GRIMOIRE_SCHOOLS = schoolsOf("grimoire", [
  ["strike", "knights-charge", "Knight's Charge", "trouble", "Royal knights who put mana behind every swing.", "Knights' pay", "Rival orders want to test your swing", "Charge the practice post on horseback until it splits."],
  ["guard", "tower-shield", "Tower Shield Order", "heavy", "Shield-bearers of the kingdom's walls.", "Bandits leave your road alone", "A tower shield is heavy", "Hold the shield on the wall through a whole siege drill."],
  ["swift", "wind-page", "Wind-Page Dash", "open", "Messenger mages who read a wind spell off the page mid-stride.", "The roads stay quiet, and the wind brings luck", "Reading on the run leaves your guard behind", "Read a page while running the castle walls, and don't trip."],
  ["edge", "spellsword", "Spellsword Point", "stamina", "Spellswords who cut with a mana-sharpened edge.", "Your edge-work is wanted for enchanting", "Sharpening the edge takes mana every fight", "Sharpen a blade with mana until it cuts a falling feather."],
  ["endure", "frontier-guard", "Frontier Guard", "mood", "Frontier guards who hold a village with nothing but stubbornness and mana.", "Frontier winters only harden you", "The frontier's long winters weigh on you", "Stand watch on the frontier wall through a winter."],
  ["sense", "mana-sight", "Mana Sight Circle", "trouble", "Mages who see mana flowing like rivers.", "You see hidden mana, and what's coming", "Mana you can see can see you", "Watch the mana in a river until you can count its currents."],
  ["mend", "chapel-healers", "Chapel Healers", "upkeep", "Chapel healers who mend with soft mana and long prayers.", "Soft mana mends you", "Chapel tithes cost money", "Heal at the chapel every morning, and pray with every patient."],
  ["awe", "noble-bearing", "Noble House Bearing", "mood", "Noble houses whose mana is so thick it makes commoners kneel.", "Houses pay for your name, and people warm to you", "Nobility keeps you lonely", "Walk into a hall and let your mana fill it before you speak."],
  ["brink", "commoners-defiance", "Commoner's Defiance", "worn", "Commoners who learned to fight with less mana than anyone, and win anyway.", "Poisons and curses don't stick to you", "Fighting on an empty well never lets you mend fully", "Spar a noble with half your mana, and don't give up."],
  ["bind", "chain-script", "Chain-Script Circle", "stamina", "Mages who write chains of script around a foe.", "Thieves get chained at your door", "Writing chains drains your mana", "Write a chain of script around a running hare."],
  ["trade", "scribes-guild", "Scribes' Guild", "trouble", "The guild that binds tomes and sells blank pages.", "Bound tomes sell", "Unhappy mages come back for refunds", "Bind a tome a week, and sell every page."],
  ["lore", "royal-library", "Royal Library", "mood", "The kingdom's librarians, who've read a little of every tome.", "The library teaches you quickly", "The stacks swallow your days", "Read a page of a different tome every day."],
]);

export const GRIMOIRE_SECRETS = secretsOf("grimoire", [
  ["the-charging-point", "The Charging Point", "A Knight's Charge on a Spellsword Point: all the horse, all the mana, one edge.", "The order hears of it"],
  ["the-wall-that-winters", "The Wall That Winters", "The Tower Shield Order on Frontier Guard: a wall of mana and shield that holds all winter.", "You can't leave the wall while it stands"],
  ["the-wind-reads-the-river", "The Wind Reads the River", "Wind-Page Dash by Mana Sight: you read their mana mid-stride and run where it isn't.", "Your eyes ache after"],
  ["the-commoners-chapel", "The Commoner's Chapel", "Chapel Healers' soft mana on a Commoner's Defiance: the emptier your well, the faster it heals you.", "It feels like running dry"],
  ["the-noble-chain", "The Noble Chain", "Noble House Bearing makes them kneel; the Chain-Script keeps them there.", "The houses remember who you chained"],
  ["the-library-bound", "The Library Bound", "Every page the Scribes' Guild bound, and every one the Royal Library read, in one tome.", "It never finishes being written"],
]);
