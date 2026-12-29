// The Hidden Valleys' twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const VALLEYS_SCHOOLS = schoolsOf("valleys", [
  ["strike", "stonefall", "Stonefall Fist", "trouble", "Short, crushing blows taught in a quarry above the river.", "Quarry and wall work pays", "Every hothead in the valley wants a round with you", "Break a stone a day with the edge of your hand, then with the flat of it."],
  ["guard", "moss-wall", "Moss Wall", "heavy", "Valley guards who swallow a blow the way moss swallows rain.", "Thieves skip your door", "You stand your ground even when you shouldn't", "Stand in the river until it stops moving you."],
  ["swift", "swallow-path", "Swallow Path", "open", "Messengers who cross three valleys before noon.", "The roads stay quiet for you", "Speed leaves your guard behind", "Run the ridge path at dawn and never touch the same stone twice."],
  ["edge", "needle-thread", "Needle Thread", "stamina", "Seam-cutters who find the gap in any armour and slip a blade through it.", "Your fine work is wanted for seal-tags and charms", "Every thread of Vein you push into the point tires you", "Thread a needle in the dark, then thread it with a blade."],
  ["endure", "deep-root", "Deep Root", "mood", "Terrace farmers who fight the way they work: long, slow and without stopping.", "Long days in the fields leave you stronger", "It makes you grim and stubborn", "Plough a terrace by hand, then the next one."],
  ["sense", "still-pond", "Still Pond", "trouble", "Watchers who feel a stranger's Vein from the next ridge.", "You find what's lost and see trouble coming", "What you notice notices you back", "Sit by the pond until you can count the fish by their ripples."],
  ["mend", "willow-salve", "Willow Salve", "upkeep", "Field healers who close a wound with a thread of Vein.", "Your body mends like a willow cut back to grow", "Herbs and bandages cost money", "Heal a cut on your own hand, then a stranger's."],
  ["awe", "hawk-banner", "Hawk Banner", "mood", "Clan heralds whose voice carries across a battlefield.", "Clans pay you to speak for them, and people warm to you", "Standing so tall is lonely", "Call the hawks down from the ridge with your voice alone."],
  ["brink", "cinder-oath", "Cinder Oath", "worn", "Survivors of burned valleys, who fight hardest with nothing left.", "Fevers and poisons don't take hold", "Your body heals slowly, as if it expects worse", "Fight every drill to the end, then one round more."],
  ["bind", "ivy-seal", "Ivy Seal", "stamina", "Seal-binders who tie a foe's Vein in knots of ivy.", "Thieves who try your house find themselves stuck", "Each binding drains you", "Tie knots without looking until your hands dream them."],
  ["trade", "tag-makers", "Tag-Makers' Hall", "trouble", "The guild that paints every seal-tag in the valleys.", "Your seal-tags sell well", "Rival makers send toughs to your door", "Paint a hundred tags, burn ninety-nine and keep the best."],
  ["lore", "echo-library", "Echo Library", "mood", "Scholars who copy every technique they've ever seen, mostly in ink.", "Old scrolls give up their secrets to you", "Long nights over old scrolls", "Copy a scroll in the morning and recite it at night."],
]);

export const VALLEYS_SECRETS = secretsOf("valleys", [
  ["landslide-needle", "Landslide Needle", "Stonefall's weight behind Needle Thread's point: one blow that brings the mountain down through a gap the width of a hair.", "The whole valley hears it"],
  ["rooted-moss", "Rooted Moss", "Moss Wall and Deep Root as one: a guard that grows back as fast as it's cut.", "You can't move while it holds"],
  ["swallow-on-the-pond", "Swallow on the Pond", "Swallow Path over Still Pond: you're gone before the ripple reaches you.", "It leaves you shaking after"],
  ["willow-from-cinders", "Willow from Cinders", "Willow Salve in the ashes of the Cinder Oath: the closer you burn to nothing, the faster you grow back.", "It feels like dying every time"],
  ["hawk-in-the-ivy", "Hawk in the Ivy", "Hawk Banner's call and Ivy Seal's knots: they freeze at your voice, and the ivy does the rest.", "Your voice is hoarse for days"],
  ["thousand-tag-scroll", "Thousand-Tag Scroll", "Every tag the Hall ever painted, copied into the Echo Library's one endless scroll.", "It takes a year to read once"],
]);
