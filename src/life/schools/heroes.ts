// Hero City's twelve schools and six secret arts (0.39). Every name is Kakusei's own.
import { schoolsOf, secretsOf } from "../schools-kit.ts";

export const HEROES_SCHOOLS = schoolsOf("heroes", [
  ["strike", "haymaker", "Haymaker Agency", "trouble", "An agency of heavy hitters who end fights in one punch.", "Hero pay", "Every villain in the city wants to take your punch", "Punch the heavy bag at the agency until the chain snaps."],
  ["guard", "riot-shield", "Riot Shield Unit", "heavy", "The city's riot unit, who stand between the crowd and the blast.", "Muggers skip your street", "Riot gear is heavy", "Hold the line in the drill while the others throw everything at it."],
  ["swift", "rush-hour", "Rush Hour Runners", "open", "Couriers who cross the city in rush hour faster than the trains.", "The streets stay quiet for you, and fortune runs with you", "You run past your own guard", "Beat the train across the city at rush hour."],
  ["edge", "pinpoint", "Pinpoint Agency", "stamina", "Specialists who stop a villain with one exact hit.", "Your fine gear-work is wanted at the workshop", "Finding the exact spot takes all your focus", "Hit a coin thrown in the air, every time."],
  ["endure", "graveyard-shift", "Graveyard Shift", "mood", "Patrol heroes who walk the city all night, every night.", "Night patrols only harden you", "The graveyard shift wears on you", "Walk the night patrol for a month and never skip a block."],
  ["sense", "dispatch-desk", "Dispatch Desk", "trouble", "Dispatchers who hear trouble before it's called in.", "You hear what's going wrong, and where luck is", "Trouble you hear coming comes to you", "Listen to the city's radio all night and say where it'll happen next."],
  ["mend", "field-medics", "Field Medics", "upkeep", "Rescue medics who patch heroes up between fights.", "Medics' tricks patch you up", "Medical kits cost money", "Patch up a hero between rounds, every round."],
  ["awe", "poster-school", "Poster Hero School", "mood", "Image coaches who teach heroes to stand like a poster.", "Sponsors pay for your face, and people warm to you", "Being a poster is lonely", "Stand like the poster on the agency wall until the crowd stops to look."],
  ["brink", "comeback-kids", "Comeback Kids", "worn", "A gym for heroes who get back up after every knockdown.", "Sickness and poisons don't keep you down", "All those knockdowns add up", "Get knocked down a hundred times, and get up a hundred and one."],
  ["bind", "capture-tape", "Capture Tape Squad", "stamina", "Capture specialists who take villains alive.", "Thieves end up taped to your door", "Every capture takes it out of you", "Tape a running dummy to a lamppost in one go."],
  ["trade", "support-workshop", "Support Workshop", "trouble", "Support engineers who build heroes' gear.", "Hero gear sells", "Heroes whose gear broke come to complain", "Build a gadget a week, and test it on yourself."],
  ["lore", "villain-files", "Villain Files", "mood", "Analysts who keep a file on every villain in the city.", "The files teach you quickly", "A file on every villain is grim reading", "Read a villain's file every night, and find their weak spot."],
]);

export const HEROES_SECRETS = secretsOf("heroes", [
  ["the-one-exact-punch", "The One Exact Punch", "The Haymaker's whole punch on the Pinpoint Agency's one spot: it's over before the cameras catch it.", "The news replays it for weeks"],
  ["the-shield-that-works-nights", "The Shield That Works Nights", "The Riot Shield Unit on the Graveyard Shift: the line holds all night, every night.", "You can't leave the line"],
  ["rush-hour-dispatch", "Rush Hour Dispatch", "Rush Hour Runners on the Dispatch Desk's call: you're there before the call goes out.", "Your phone never stops ringing"],
  ["the-comeback-kit", "The Comeback Kit", "Field Medics' tricks on a Comeback Kid: every knockdown patches you up a little more.", "It still hurts every time"],
  ["the-poster-arrest", "The Poster Arrest", "The Poster Hero's stand freezes them; the capture tape does the rest.", "The cameras love it, and so do the villains' lawyers"],
  ["the-file-on-everything", "The File on Everything", "Every gadget the workshop built and every file the analysts kept: a counter for every villain.", "Someone always wants the file"],
]);
