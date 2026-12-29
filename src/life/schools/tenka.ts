// Tenka's twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const TENKA_SCHOOLS = schoolsOf("tenka", [
  ["strike", "mountain-fist", "Mountain Fist", "stamina", "Tournament brawlers who punch like a falling mountain.", "Prize fights pay", "Every punch takes the ki of a mountain", "Punch the waterfall until it splits around your fist."],
  ["guard", "bronze-bell", "Bronze Bell", "heavy", "Temple monks who ring like a bell when struck, and never move.", "Bandits don't bother a bell", "You stand like a bell, and move like one", "Let your brothers strike you a hundred times without stepping back."],
  ["swift", "falling-leaf", "Falling Leaf Step", "open", "Masters who move between the raindrops.", "The roads stay quiet, and luck falls your way", "Moving like a leaf leaves your guard behind", "Walk across the temple yard in the rain and stay dry."],
  ["edge", "hundred-points", "Hundred Points Palm", "stamina", "Healers turned fighters who know every point where ki can be stopped.", "You can carve runes along ki lines", "Finding the point takes all your focus", "Learn the hundred points on a wooden doll, then on a moving one."],
  ["endure", "iron-ox", "Iron Ox", "mood", "Peasant fighters who train behind the plough and never tire.", "Hard work only makes you stronger", "It makes you stubborn as an ox", "Pull the plough yourself, with the ox riding."],
  ["sense", "listening-ki", "Listening Ki", "trouble", "Blindfolded masters who hear ki move.", "You hear trouble coming, and fortune too", "What you hear, hears you", "Spar blindfolded until the blindfold doesn't matter."],
  ["mend", "cloud-hand", "Cloud Hand Healing", "upkeep", "Temple healers who smooth a wound's ki like clouds.", "Your ki smooths your wounds", "Herbs and incense cost money", "Smooth a bruise with your palm until it's gone."],
  ["awe", "emperors-gaze", "Emperor's Gaze", "mood", "The imperial guard's school, whose ki makes a crowd kneel.", "Lords pay for your presence, and people warm to you", "A gaze that makes people kneel keeps them away", "Stare down a charging bull until it stops."],
  ["brink", "broken-spear", "Broken Spear", "worn", "Veterans of lost wars who fight best when everything's broken.", "Wounds that would sicken others don't", "Old wounds never fully close", "Train with a broken spear, a broken arm, or both."],
  ["bind", "spider-silk", "Spider Silk Hands", "stamina", "Grapplers who wrap a foe's ki in threads they can't see.", "Thieves get tangled at your door", "Holding the threads takes all your ki", "Catch a falling silk thread between two fingers, a hundred times."],
  ["trade", "smiths-ki", "Smith's Ki", "trouble", "Smiths who hammer ki into the steel of tournament weapons.", "Tournament fighters buy your blades", "Fighters you armed come back to test them on you", "Fold a blade a thousand times with ki in every blow."],
  ["lore", "scroll-hall", "Scroll Hall", "mood", "Hermit scholars who've written down every style ever seen in a tournament.", "Every style's scroll is open to you", "Years in the hall make you old before your time", "Watch every bout of the tournament and write down every move."],
]);

export const TENKA_SECRETS = secretsOf("tenka", [
  ["mountain-on-a-point", "Mountain on a Point", "The Mountain Fist landed on one of the hundred points: the whole mountain, through one finger.", "The ground shakes for a mile"],
  ["the-bell-and-the-ox", "The Bell and the Ox", "Bronze Bell and Iron Ox as one body: struck a thousand times, still ringing, still ploughing.", "You can't stop once you start"],
  ["leaf-that-listens", "The Leaf That Listens", "Falling Leaf Step guided by Listening Ki: you move before their ki has finished deciding.", "It leaves your ears ringing"],
  ["cloud-over-the-broken-spear", "Cloud over the Broken Spear", "Cloud Hand Healing on the Broken Spear: the more of you that's broken, the faster it mends.", "Every use opens an old wound first"],
  ["the-emperors-web", "The Emperor's Web", "The Emperor's Gaze holds them, and the silk threads finish it.", "Your eyes ache for a day"],
  ["the-thousand-blade-scroll", "The Thousand-Blade Scroll", "Every blade the smiths folded, and every style the Scroll Hall wrote down, in one hand.", "It takes a lifetime to finish reading"],
]);
