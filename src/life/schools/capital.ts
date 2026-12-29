// The Cursed Capital's twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const CAPITAL_SCHOOLS = schoolsOf("capital", [
  ["strike", "grudge-fist", "Grudge Fist", "trouble", "Exorcists who load every punch with someone else's grudge.", "Exorcism jobs pay", "Every grudge you've carried knows your name", "Punch a cursed post until the grudge in it gives up."],
  ["guard", "paper-barrier", "Paper Barrier", "heavy", "Talisman masters who raise walls of paper that Malice can't cross.", "Curses pass your house by", "You have to stand still to keep the wall up", "Raise a paper wall around a candle in a storm."],
  ["swift", "alley-step", "Shadow Alley Step", "open", "Exorcists who move through the capital's alleys like a rumour.", "The alleys stay quiet, and fortune finds you", "Moving like a rumour leaves your guard behind", "Cross the old quarter by its alleys without being seen."],
  ["edge", "brush-blade", "Brush Blade", "stamina", "Calligraphers who cut with a single stroke of inked Malice.", "Your brushwork is wanted for talismans", "One stroke takes all your Malice", "Write one character a day, in a single stroke, without lifting the brush."],
  ["endure", "night-vigil", "Temple Night Vigil", "mood", "Monks who sit through a night of curses without moving.", "Nights of curses only toughen you", "The vigils leave you grim", "Sit in the cursed hall until dawn without moving."],
  ["sense", "omen-reading", "Omen Reading", "trouble", "Diviners who read Malice in the wind and the crows.", "You read luck in the crows, and danger in the wind", "Omens read you back", "Count the crows on the temple roof and say what they mean."],
  ["mend", "purifying-ink", "Purifying Ink", "upkeep", "Healers who draw the Malice out of a wound with ink and salt.", "The ink draws the hurt out of you", "Good ink and salt cost money", "Draw the Malice out of a bruise with a brush."],
  ["awe", "elders-bearing", "Clan Elder's Bearing", "mood", "Old clan heads whose Malice fills a hall without a word.", "Clans pay for your word, and people warm to you", "Old clan heads have few friends", "Sit at the head of the table and let nobody speak first."],
  ["brink", "cursed-survivor", "Cursed Survivor", "worn", "Those who lived through a curse, and fight like it.", "Curses and poisons find you hard to hold", "The curse left your body slow to mend", "Carry a cursed charm for a month, and don't let it win."],
  ["bind", "knotted-talisman", "Knotted Talisman", "stamina", "Binders who tie Malice into knots on a paper strip.", "Thieves get stuck at your gate", "Every knot drains your Malice", "Tie a hundred knots in a single paper strip without tearing it."],
  ["trade", "charm-guild", "Charm Shop Guild", "trouble", "The capital's charm-sellers, half of whose charms work.", "Charms sell", "Customers whose charms didn't work come back", "Make a charm that works, and sell ten that don't."],
  ["lore", "grudge-registry", "Grudge Registry", "mood", "Clerks who keep a register of every grudge in the capital.", "The registry's records teach you", "Reading grudges all day sours you", "Copy the day's grudges into the register, and remember them."],
]);

export const CAPITAL_SECRETS = secretsOf("capital", [
  ["the-grudge-stroke", "The Grudge Stroke", "A Grudge Fist written in one Brush Blade stroke: every grudge you've carried, in a line that cuts.", "Every grudge in the capital feels it"],
  ["the-vigil-wall", "The Vigil Wall", "A Paper Barrier held through a Temple Night Vigil: the wall lasts as long as you can sit.", "You can't stand until it falls"],
  ["the-rumour-of-crows", "The Rumour of Crows", "Shadow Alley Step read by the crows: you're where the omens said you'd be, and they weren't watching.", "The crows follow you for days"],
  ["ink-for-the-cursed", "Ink for the Cursed", "Purifying Ink on a Cursed Survivor: the curse in you becomes the ink that heals you.", "It tastes of old grudges"],
  ["the-elders-knot", "The Elder's Knot", "The Clan Elder's Bearing silences them; the Knotted Talisman keeps them silent.", "The clan remembers who you bound"],
  ["the-charm-that-works", "The Charm That Works", "Every charm the guild sold, checked against every grudge in the Registry: the one that actually works.", "Nobody believes you made it"],
]);
