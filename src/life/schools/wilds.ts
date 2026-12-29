// The Hunter's Wilds' twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const WILDS_SCHOOLS = schoolsOf("wilds", [
  ["strike", "boar-rush", "Boar Rush", "trouble", "Hunters who charge like the boar they hunt.", "Bounties pay", "Every beast in the wood wants to try you", "Charge a tree until it's the tree that gives."],
  ["guard", "bark-skin", "Bark Skin", "heavy", "Woodsmen who harden their aura like old bark.", "Beasts leave your camp alone", "Bark doesn't move quickly", "Stand in the woods all winter, and let the frost try you."],
  ["swift", "fox-trail", "Fox Trail", "open", "Trackers who move through the brush without a sound.", "The trails stay quiet, and the hunting's lucky", "A fox runs before it guards", "Cross the brush at night without breaking a twig."],
  ["edge", "falcon-talon", "Falcon Talon", "stamina", "Archers and knife-fighters who strike where the aura is thinnest.", "Your knife-work is wanted for runes and trophies", "Finding the thin spot takes all your aura", "Put an arrow through a falling leaf."],
  ["endure", "long-hunt", "Wolf's Long Hunt", "mood", "Hunters who chase their quarry for days without stopping.", "Long hunts only harden you", "The long hunts leave you hard to live with", "Follow a single track for three days without stopping."],
  ["sense", "owls-ear", "Owl's Ear", "trouble", "Trackers who hear aura move in the dark.", "You hear the game, and the danger, before anyone", "What you hear in the dark hears you too", "Sit in the dark wood all night and name every sound."],
  ["mend", "moss-poultice", "Moss Poultice", "upkeep", "Camp healers who pack a wound with moss and aura.", "Moss and aura close your wounds", "Good moss and bandages cost money", "Pack a wound with moss and keep it clean for a week."],
  ["awe", "pack-leader", "Pack Leader", "mood", "Hunters whose aura makes beasts and people fall in line.", "Hunting parties pay you to lead, and people warm to you", "Leading the pack leaves you apart from it", "Walk into a wolf pack and walk out at its head."],
  ["brink", "cornered-bear", "Cornered Bear", "worn", "A school whose students fight best when they're cornered.", "Wounds and poisons don't fester in you", "You're slow to heal, like a bear in its den", "Train with your back to a cliff."],
  ["bind", "snare-line", "Snare Line", "stamina", "Trappers who weave aura into snares.", "Thieves get caught in your snares", "Holding a snare of aura tires you", "Set a hundred snares in a day, and check them all by nightfall."],
  ["trade", "pelt-market", "Pelt Market", "trouble", "The traders of the wilds, who know a pelt's price at a glance.", "Every trade goes your way", "Not every hunter likes the price you set", "Price a hundred pelts by eye, and be right."],
  ["lore", "pathfinder-lodge", "Pathfinder Lodge", "mood", "Guides who map every trail and every beast in the wilds.", "The lodge's maps teach you", "Maps of where people died are grim reading", "Map a new trail every season, and every beast on it."],
]);

export const WILDS_SECRETS = secretsOf("wilds", [
  ["boar-with-talons", "Boar with Talons", "Boar Rush ending in a Falcon Talon: all of the charge, in the thinnest spot.", "The whole wood hears the impact"],
  ["the-bark-that-hunts", "The Bark That Hunts", "Bark Skin on a Wolf's Long Hunt: you wear them down, and nothing they do wears you.", "You can't stop until it's over"],
  ["the-fox-hears", "The Fox Hears", "Fox Trail by Owl's Ear: you hear where they'll strike and you're already gone.", "Your ears ring for hours"],
  ["moss-for-the-bear", "Moss for the Bear", "Moss Poultice on a Cornered Bear: the more you bleed, the faster it closes.", "It hurts like the first wound"],
  ["the-leaders-snare", "The Leader's Snare", "The Pack Leader's aura stops them; the snare line keeps them.", "The pack remembers"],
  ["the-lodge-ledger", "The Lodge Ledger", "Every pelt the market priced, on every trail the Lodge has mapped.", "Every page is somebody's last hunt"],
]);
