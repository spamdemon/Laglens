// Grey City's twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const GREY_SCHOOLS = schoolsOf("grey", [
  ["strike", "gutter-bloom", "Gutter Bloom", "trouble", "Back-alley fighters who let the bloom out for one blow only.", "Back-room fights pay", "The alleys remember your face", "Hit the bag in the boiler room until the bloom comes out on its own."],
  ["guard", "shell-ward", "Shell Ward", "heavy", "Bureau officers who grow a shell of bone under the coat.", "Muggers pick someone else", "The shell weighs you down", "Wear the shell under your coat for a whole shift."],
  ["swift", "rooftop-run", "Rooftop Run", "open", "Couriers of the lower wards who never touch the street.", "The streets stay quiet for you, and you find your luck up high", "You never look down, or behind you", "Cross the ward on the rooftops before the tram does."],
  ["edge", "scalpel-bloom", "Scalpel Bloom", "stamina", "Bureau surgeons who cut with a single bloomed petal.", "Your fine bloom-work is wanted for relics", "Holding a petal that sharp burns your hunger", "Cut a sheet of paper into a hundred strips with one petal."],
  ["endure", "night-shift", "Night-Shift Body", "mood", "Factory workers who learned to live on no sleep and less food.", "Long shifts only harden you", "The grey hours get into your head", "Work a double shift and train at the end of it."],
  ["sense", "hunger-nose", "Hunger Nose", "trouble", "Trackers who smell bloodbloom three streets away.", "You smell what's hidden, and the danger before it comes", "Whatever you smell can smell you too", "Find a drop of blood in a crowded market, by smell."],
  ["mend", "clinic-stitch", "Clinic Stitch", "upkeep", "Back-street clinics that stitch a wound with threads of bloom.", "Your bloom stitches you up", "Thread and silence cost money in the lower wards", "Stitch a wound with bloom thread, and keep your hand steady."],
  ["awe", "ward-mask", "Mask of the Ward", "mood", "Ward bosses whose mask alone ends an argument.", "The ward pays you to keep the peace, and people warm to you", "Nobody sees the face behind the mask", "Walk into a fight in the mask and end it without a word."],
  ["brink", "starved-bloom", "Starved Bloom", "worn", "A school of the starving, whose bloom grows wild near the end.", "Hunger and sickness don't take you", "Your body heals like it's always starving", "Fast until the bloom moves on its own, then train."],
  ["bind", "coil-snare", "Coil Snare", "stamina", "Snare-makers who wrap a foe in coils of bloom.", "Thieves get caught on your stairs", "Every coil drinks your strength", "Tie a coil around a running rat."],
  ["trade", "relic-smithy", "Relic Smithy", "trouble", "Smiths who forge relic blades from what's left of the bloomed.", "Relic blades sell for a fortune", "Not everyone likes what your blades are made of", "Forge a relic blade from a husk, and give it a name."],
  ["lore", "bureau-archive", "Bureau Archive", "mood", "Archivists of every bloom ever recorded, kept in grey filing cabinets.", "Every case file is open to you", "The files are full of the dead", "File a hundred cases, and remember every one."],
]);

export const GREY_SECRETS = secretsOf("grey", [
  ["one-petal-one-blow", "One Petal, One Blow", "Gutter Bloom's one blow on Scalpel Bloom's one petal: it doesn't miss, and it doesn't stop.", "The hunger after is terrible"],
  ["the-shell-that-works-nights", "The Shell That Works Nights", "Shell Ward on a Night-Shift Body: the shell grows back between every blow, all night.", "You can't sleep for a week after"],
  ["rooftop-scent", "Rooftop Scent", "Rooftop Run led by the Hunger Nose: you're across the city before they've picked up yours.", "The smells stay with you for hours"],
  ["the-starving-stitch", "The Starving Stitch", "Clinic Stitch on Starved Bloom: the hungrier you are, the faster the threads close you up.", "It leaves you ravenous"],
  ["the-mask-and-the-coil", "The Mask and the Coil", "The Mask of the Ward freezes them, and the coils keep them frozen.", "The mask is hard to take off after"],
  ["the-relic-file", "The Relic File", "Every relic the smithy forged, filed in the Bureau Archive with its maker, its husk and its price.", "Some files are better left closed"],
]);
