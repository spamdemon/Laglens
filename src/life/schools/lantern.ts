// The Lantern Era's twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const LANTERN_SCHOOLS = schoolsOf("lantern", [
  ["strike", "dawn-steel-cut", "Dawn-Steel Cut", "trouble", "Swordsmen who cut like the first light hitting the hills.", "Villages pay for a sword like yours", "What lives in the dark comes looking for you", "Cut at the first light every morning, one stroke only."],
  ["guard", "wisteria-fence", "Wisteria Fence", "heavy", "Guards who keep a village behind a fence of steel and flowers.", "The night passes your house by", "You hold the fence like a post holds it", "Stand at the village gate from dusk until dawn, sword raised."],
  ["swift", "moth-step", "Moth Step", "open", "Night-runners who move like moths between the lanterns.", "Night roads stay quiet for you, and luck finds you", "You never stay where your guard is", "Run from lantern to lantern down the long street before each goes out."],
  ["edge", "wick-point", "Lantern-Wick Point", "stamina", "Swordswomen who thrust as fine as a lantern wick.", "Your fine steel-work is wanted for charms", "A thrust that fine takes all your breath", "Thrust at a candle flame until it splits without going out."],
  ["endure", "long-night-watch", "Long Night Watch", "mood", "Watchmen who stay awake from dusk to dawn every night of their lives.", "Long nights only harden you", "The dark hours weigh on you", "Keep the watch every night for a month without sleeping through."],
  ["sense", "ember-sight", "Ember Sight", "trouble", "Fire-keepers who see a demon's heat through walls.", "You see what's hidden in the dark, and the danger first", "What you can see in the dark can see you", "Find the warm coal in a cold hearth with your eyes shut."],
  ["mend", "lantern-remedy", "Paper Lantern Remedy", "upkeep", "Village doctors who heal by lantern light with herbs and breath.", "Lamplight and herbs heal you", "Oil and herbs cost money", "Sit up with the sick by lamplight until they wake."],
  ["awe", "shrine-bell", "Shrine Bell Voice", "mood", "Shrine keepers whose voice rings like a bell the demons fear.", "Shrines pay for your voice, and people warm to you", "A voice like that leaves you apart", "Ring the shrine bell with your voice alone."],
  ["brink", "ashen-village", "Ashen Village Oath", "worn", "Survivors of burned villages, who fight best when the last light is going out.", "Poisons and fevers pass you by", "Your body never forgot the fire", "Fight in the ashes until the dawn comes up."],
  ["bind", "gate-rope", "Rope of the Gate", "stamina", "Gatekeepers who bind demons with sacred rope until dawn.", "Thieves get tied up in your gate", "Holding the rope till dawn drains you", "Tie the sacred knot a thousand times, in the dark."],
  ["trade", "kiln-guild", "Kiln Guild", "trouble", "Kiln-makers who fire dawn-steel and paper lanterns alike.", "Your steel and lanterns sell", "Your kiln's fire draws the wrong kind of moth", "Keep the kiln's fire the same heat for three days."],
  ["lore", "demon-almanac", "Demon Almanac", "mood", "Scholars who write down every demon's habits, night by night.", "The almanacs teach you quickly", "Reading about demons all night is grim", "Write down every sound the night makes, and what made it."],
]);

export const LANTERN_SECRETS = secretsOf("lantern", [
  ["dawn-through-the-wick", "Dawn Through the Wick", "Dawn-Steel Cut through the Lantern-Wick Point: a thrust so fine and so bright it's the morning itself.", "Things in the dark know you did it"],
  ["the-fence-that-keeps-watch", "The Fence That Keeps Watch", "Wisteria Fence and the Long Night Watch: a guard that never sleeps, and never falls before dawn.", "You can't leave the gate"],
  ["moth-in-the-ember", "Moth in the Ember", "Moth Step by Ember Sight: you dart to wherever the heat isn't.", "Your eyes burn after"],
  ["lantern-in-the-ashes", "Lantern in the Ashes", "The Paper Lantern Remedy lit in an Ashen Village: the darker it gets, the faster you heal.", "It feels like the fire again"],
  ["the-bell-and-the-rope", "The Bell and the Rope", "The Shrine Bell Voice stops them; the Rope of the Gate holds them until dawn.", "Your voice is gone by morning"],
  ["the-almanac-kiln", "The Almanac Kiln", "Every demon in the Almanac, and the steel the Kiln Guild fired for each.", "A page for every one you've met"],
]);
