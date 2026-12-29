// The Hunter's Wilds' cast (0.38): ruin-divers, the Guild, the aura thieves of the Phantom
// Years and the hunters mapping past the edge.
import { castOf } from "../cast40-kit.ts";

const K = castOf("wilds");

export const WILDS_CAST = [
  // The Age of Ruins (0–400)
  K("odra", "Odra Vane", "f", "greedy", 12, "early", 6, "Treasure Sense", "Feels the pull of anything valuable through stone", "a ruin-diver who has emptied twenty tombs", "Twenty tombs. The twenty-first's the big one. Want in?"),
  K("kessar", "Kessar Thorn", "m", "cruel", 40, "early", 7, "Breaker's Fist", "Aura poured into his fists until stone breaks like bread", "a warlord of the ruins who takes what he likes", "No law out here. Just me.", { fate: [38, "was buried when a ruin he was looting fell on him"] }),
  K("meda", "Meda Fallow", "f", "kind", 70, "late", 5, "Bone-Knit Hands", "Aura that knits a broken bone in a night", "a healer who walks between the ruin camps", "Broken? Lie down. I'll have you walking by morning."),
  K("tavin", "Tavin Quarry", "m", "calm", 110, "steady", 6, "Lantern Key", "Makes a lantern of aura that opens any door it's held to", "a ruin scholar who reads the old civilisations' locks", "Every lock was made by someone. Find the someone."),
  K("brannoch", "Brannoch", "m", "honourable", 150, "late", 7, "Giant's Hold", "Holds his aura so tight it's a second skin of iron", "a giantkin who guards the road between two ruin cities", "Pass in peace or don't pass. Your choice.", { span: 200 }),
  K("ysolde", "Ysolde Kerrin", "f", "cunning", 190, "steady", 6, "Map Strings", "Aura threads strung across a ruin that tell her where everything moves", "a trap-maker who lays threads across the ruins", "Don't step there. Or there. Actually, don't step."),
  K("ruka", "Ruka Brindle", "f", "reckless", 230, "sudden@12", 7, "Beast Surge", "Her aura surges like a beast's when she's cornered", "a wildfolk girl raised by wolves in the deep forest", "Smell like a city. Bad smell. Who are you?", { span: 90 }),
  K("halder", "Halder Crane", "m", "proud", 270, "steady", 7, "Hundred-Pace Shot", "Throws aura like an arrow a hundred paces, and never misses", "the best shot in the ruins", "I don't miss. Name a target."),
  K("sefa", "Sefa Wyn", "f", "zealous", 310, "early", 6, "Ash Aura", "Turns her aura into ash that blinds", "a priestess of a ruined temple who wants the old gods back", "The old ones are sleeping in the ruins. I'll wake them."),
  K("corvin", "Corvin Ashby", "m", "greedy", 360, "steady", 6, "Coin Press", "Makes coins of aura that last a day; he spends them fast", "a ruin merchant who pays in money that disappears", "Pay you? Of course. Today. Spend it quick."),
  // The Guild's Founding (400–800)
  K("aldis", "Aldis Hartwell", "f", "honourable", 405, "steady", 7, "Guild Charter", "Her aura holds an oath so strong no hunter breaks it", "the hunter who founded the Guild and wrote its licence", "A licence means something. I'll make sure it does."),
  K("pip", "Pip Garrow", "m", "reckless", 430, "early", 6, "Surge Sprint", "Surges aura into his legs and outruns horses", "the Guild's first messenger, who runs the licence exam", "Catch me and you pass. Nobody's caught me yet."),
  K("imra", "Imra Solace", "f", "calm", 460, "endless", 8, "Temple Flow", "Aura that flows so evenly no weakness ever shows", "the first master of the aura temple", "Flow. Not force. Flow. Again."),
  K("durgan", "Durgan Hollis", "m", "cruel", 500, "early", 7, "Needle Point", "All his aura in a single point, through any guard", "a bounty hunter who brings his bounties back in pieces", "Alive or dead, the poster says. I don't read the small print."),
  K("lenna", "Lenna Moor", "f", "kind", 535, "late", 5, "Warm Hands", "Hands that warm and heal anyone she holds", "the Guild's first innkeeper, who feeds hunters between hunts", "Eat. Hunting's for tomorrow."),
  K("vael", "Vael Sorrow", "m", "calm", 570, "early", 8, "Assassin's Step", "Walks without a sound, a shadow or a flicker of aura", "the heir of an assassin family who wants out", "My family kills for money. I'd like to do anything else."),
  K("bettany", "Bettany Sallow", "f", "cunning", 610, "steady", 6, "Contract Sight", "Sees the terms of every promise a person has made", "a Guild clerk who knows every contract ever signed", "You promised your mother something once. I can see it."),
  K("hask", "Hask", "m", "kind", 650, "late", 7, "Mountain Hold", "Holds so still he becomes part of the mountain", "a giantkin hunter who guards the Guild's mountain hall", "Small one. Welcome. Mind my feet.", { span: 200 }),
  K("oren", "Oren Vasse", "m", "proud", 690, "early", 7, "Comet Shot", "A burning bolt of aura that arcs like a comet", "a triple-star hunter who wants his name on the Guild hall", "Triple star at thirty. They'll carve my name in gold."),
  K("talia", "Talia Brand", "f", "zealous", 740, "steady", 7, "Chain of Law", "Conjures chains that bind anyone who breaks the Guild's law", "the Guild's enforcer, who hunts rogue hunters", "Break the Guild's law and I come. I always come."),
  // The Phantom Years (800–950)
  K("silas", "Silas Grieve", "m", "cruel", 805, "early", 8, "Stolen Ledger", "Steals another's aura art and keeps it in a ledger", "the leader of the aura thieves of the Phantom Years", "Your art is beautiful. It'll look better in my ledger."),
  K("mora", "Mora Fenn", "f", "cunning", 820, "steady", 7, "Puppet Strings", "Threads that move a body like a puppet", "an aura thief who never fights in her own body", "That's not me you're fighting. I'm three streets away.", { fate: [40, "was caught in her own strings when the gang fell"] }),
  K("joss", "Joss Calder", "m", "honourable", 840, "late", 7, "Bell-Iron Body", "A body hardened by aura until it rings like a bell", "a hunter sworn to bring the aura thieves to justice", "They stole my brother's art. I'll take it back."),
  K("anwen", "Anwen Tarry", "f", "kind", 860, "steady", 6, "Hearth Haven", "An aura field that shelters everyone inside it from harm", "a Guild healer in the cities the thieves raided", "Inside the circle. Quick. They won't get in."),
  K("ruel", "Ruel Dace", "m", "reckless", 880, "sudden@13", 7, "Thunder Aura", "Aura that crackles like lightning when he's excited", "a street boy who joined the thieves, then betrayed them", "They taught me everything. Then I taught them a lesson."),
  K("ashka", "Ashka Moon", "f", "calm", 895, "endless", 7, "Forest Hide", "Hides her aura so well even animals forget she's there", "a wildfolk scout who tracks the thieves into the forests", "They went into my forest. That was a mistake.", { span: 90 }),
  K("hollen", "Hollen Grey", "m", "greedy", 910, "steady", 6, "Auction Gavel", "A gavel of aura that sells whatever it strikes to the highest bidder", "an auctioneer who sells what the thieves steal", "Going once, going twice... I don't ask where things come from."),
  K("kira", "Kira Venn", "f", "zealous", 925, "early", 7, "Vengeance Bolt", "A bolt of aura that grows stronger the more it's hated", "a hunter whose family the thieves killed", "I have a list. You're not on it. Yet."),
  K("bram", "Bram Tolliver", "m", "proud", 940, "late", 8, "Last Word", "Whatever he says last in a fight comes true for a breath", "the triple-star hunter who ended the Phantom Years", "Last word: 'Over.' And it was."),
  // The Present (950–)
  K("nell", "Nell Hart", "f", "reckless", 952, "early", 7, "Edge Sense", "Feels the edge of the map like a cliff, and where it might give", "a young hunter who wants to map the lands beyond the edge", "There's a whole world past the edge. I'm going to see it."),
  K("teodor", "Teodor Lusk", "m", "calm", 962, "late", 7, "Temple Point", "The temple's oldest art: all aura in one point, without strain", "the aura temple's master in the present", "Point. Not push. Point. Again."),
  K("sable", "Sable Vire", "f", "cruel", 970, "early", 8, "Silent Wire", "A wire of aura that cuts without a sound", "the assassin family's best, who has never failed a job", "Nobody's hired me for you. Yet. Smile."),
  K("ollo", "Ollo", "m", "kind", 980, "steady", 7, "Gentle Hold", "Holds anything without breaking it: an egg, a heart", "a young giantkin who wants to be a hunter", "I'm big. I'm careful. Can I come?", { span: 200 }),
  K("marta", "Marta Reyne", "f", "honourable", 990, "steady", 7, "Guild Seal", "A seal that makes any hunter's licence tell the truth", "the Guild's chairwoman in the present", "A licence is a promise. Keep yours."),
  K("fennick", "Fennick Dray", "m", "cunning", 1000, "steady", 6, "Rumour Web", "Threads that carry a rumour across a city in an hour", "a rumour-seller who always knows first", "Heard about the edge? Course you haven't. Five coins."),
  K("tegan", "Tegan Burr", "f", "zealous", 1012, "sudden@14", 7, "Wild Surge", "A wildfolk surge that makes her a beast for a minute", "a wildfolk girl who wants her people's forests left alone", "The maps will bring people. People will bring axes. Not here.", { span: 90 }),
  K("cade", "Cade Merrin", "m", "greedy", 1025, "early", 7, "Lucky Coin", "A coin of aura that lands the way he needs, once a day", "a gambler who joined the edge expedition to win a bet", "I bet a man I'd see the edge. A bet's a bet."),
];
