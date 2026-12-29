// The Tome Kingdom's cast (0.38): the first Archmage's wars, the houses, the knight orders
// and the demons stirring behind the veil.
import { castOf } from "../cast40-kit.ts";

const K = castOf("grimoire");

export const GRIMOIRE_CAST = [
  // The Founding Wars (0–300)
  K("aurelian", "Aurelian Thorne", "m", "proud", 10, "steady", 9, "Sword-Light Tome", "A tome whose every page is a blade of light, the Last Page among them", "the first Archmage, who united the warring houses", "One kingdom. One crown. Many tomes. Kneel, or stand beside me.", { fate: [70, "laid down his tome and his crown on the same day"] }),
  K("elfrida", "Elfrida Morrow", "f", "cruel", 35, "early", 7, "Thorn Tome", "Thorn spells that grow through armour", "a warlord's mage of the Founding Wars", "Every house that kneels lives. The rest are mulch."),
  K("sylvaen", "Sylvaen", "f", "calm", 60, "endless", 8, "Leaf-Song Tome", "Spells sung, not read; the forest sings them back", "an elf loremaster who taught the first Archmage to read a tome", "Your kind reads tomes. Mine sings them. Listen.", { span: 420 }),
  K("borik", "Borik Stonehand", "m", "greedy", 90, "steady", 6, "Forge Tome", "Spells that heat metal until it sings", "a dwarf smith who forged the Crown's first armour, for a fortune", "The Crown wants armour. The Crown pays.", { span: 250 }),
  K("hild", "Hild Ravensey", "f", "honourable", 120, "late", 7, "Oath Tome", "Spells that bind a knight's word into their blade", "the first knight sworn to the Crown", "My word is my blade. Both are yours, my king."),
  K("grosh", "Grosh Ironjaw", "m", "reckless", 160, "early", 7, "War-Drum Tome", "Spells beaten on a drum that make every orc in earshot stronger", "an orc war-chief who fought the first Archmage, then joined him", "You beat me fair. So I follow you. That's orc law.", { span: 100 }),
  K("merrin", "Merrin Holt", "m", "kind", 200, "steady", 5, "Hearth Tome", "Spells of warmth and bread, and the will to keep going", "a village cook who kept an army fed through the Founding Wars", "Wars are won on full stomachs. Eat."),
  K("fizzwick", "Fizzwick Tallow", "m", "cunning", 235, "steady", 6, "Clockwork Tome", "Spells that wind up little brass helpers", "a gnome tinkerer whose clockwork spies won the last battle", "My little friends saw everything. They always do.", { span: 200 }),
  K("ottilie", "Ottilie Graves", "f", "zealous", 270, "early", 7, "Ash Tome", "Fire spells that burn the old houses' banners first", "a rebel mage who wanted no houses at all", "No houses. No crowns. Just people.", { fate: [33, "was burned on the pyre of the old banners"] }),
  // The Age of Houses (300–600)
  K("casimir", "Casimir Vellacourt", "m", "proud", 305, "steady", 7, "Gilded Tome", "Gold spells that make his house richer every year", "the head of the kingdom's richest noble house", "My house is the kingdom. The Crown just wears the hat."),
  K("isolde", "Isolde Brightwater", "f", "kind", 340, "late", 6, "Tide Tome", "Water spells that bring rain to dry fields", "a noble daughter who spends her house's gold on the edge villages", "The edge is starving. My father won't help. So I will."),
  K("aerinth", "Aerinth", "m", "calm", 370, "endless", 8, "Star Tome", "Spells written in starlight, read only at night", "an elf astronomer who has watched the houses rise and will watch them fall", "Your houses are very young. They'll learn.", { span: 420 }),
  K("wendel", "Wendel Pike", "m", "reckless", 400, "sudden@15", 6, "Late Wind Tome", "A tome of wind that came to a farm boy at fifteen, in a storm", "an edge-village boy whose tome came late and loud", "My tome came at fifteen! In a storm! Everyone saw!"),
  K("agna", "Agna Coalbright", "f", "honourable", 440, "steady", 6, "Stone Tome", "Spells that raise walls and hold mountains up", "a dwarf mine-warden who keeps the edge mines safe", "The mine's safe while I'm in it. Mind your heads.", { span: 250 }),
  K("gerrit", "Gerrit Halloway", "m", "cruel", 480, "early", 7, "Lash Tome", "Whip spells that sting to the bone", "a noble's knight who collects the edge's taxes with a whip", "The house wants its taxes. I want my fun."),
  K("mirela", "Mirela Dusk", "f", "cunning", 510, "steady", 7, "Shadow Tome", "Shadow spells that let her step into one shadow and out of another", "a spy who moves through every noble house unseen", "I've been in your house. I liked the curtains."),
  K("ulga", "Ulga Tuskbright", "f", "kind", 545, "late", 6, "Mending-Drum Tome", "Healing spells beaten on a small drum", "an orc healer who tends the edge villages the houses forget", "Orcs heal too. Sit still.", { span: 100 }),
  K("benedikt", "Benedikt Asch", "m", "zealous", 575, "early", 7, "Purity Tome", "Light spells that burn anything without a tome", "a noble zealot who hunts the null-born", "No tome, no soul. That's what the old books say.", { fate: [41, "was struck down by the first null-born knight"] }),
  // The Age of Knight Orders (600–950)
  K("leontyne", "Leontyne Rask", "f", "proud", 605, "steady", 8, "Lion-Fire Tome", "Fire spells that roar like lions", "the captain of the first knight order", "First order. First captain. Still the best."),
  K("ansel", "Ansel Graff", "m", "honourable", 630, "late", 7, "Blank Edge", "A blade of nothing that cuts spells in half", "the first null-born knight", "No tome. No mana. Still a knight."),
  K("perpetua", "Perpetua Lark", "f", "kind", 660, "steady", 6, "Song Tome", "Spells sung across a battlefield that lift every knight's courage", "an order's herald who sings the knights into battle", "Sing with me! Louder! The enemy should hear us coming!"),
  K("ivo", "Ivo Saltmarsh", "m", "greedy", 690, "steady", 6, "Ledger Tome", "Spells that count everything and find what's missing", "an order's quartermaster who knows the price of every war", "War costs. I know exactly how much."),
  K("wim", "Wim Tinsley", "m", "cunning", 720, "steady", 6, "Mirror Tome", "Spells that turn any surface into a mirror that talks", "a gnome spymaster for the Crown", "Every mirror in the kingdom tells me things. Smile.", { span: 200 }),
  K("hadrian", "Hadrian Volk", "m", "cruel", 750, "early", 8, "Iron Tome", "Iron spells that shape armour on his knights, whether they want it or not", "the captain of an order that never retreats", "We don't retreat. Anyone who tries gets an iron collar."),
  K("ilvaren", "Ilvaren", "f", "calm", 780, "endless", 8, "Root Tome", "Spells that grow from the forest's roots up through her", "an elf captain of a knight order, three hundred years in service", "Three hundred years. I've seen your orders come and go.", { span: 420 }),
  K("dagny", "Dagny Halvard", "f", "reckless", 810, "sudden@17", 8, "Lightning Tome", "A lightning tome that woke at seventeen and has never sat still", "a knight who breaks every rule and wins every fight", "Rules? I'll read them after I win."),
  K("clement", "Clement Ashgrove", "m", "honourable", 850, "late", 7, "Shield Tome", "Spells that raise a shield wall out of nothing", "a senior knight who has held the border fort for twenty years", "The border holds. It's held twenty years. It'll hold for you."),
  K("ophira", "Ophira Kell", "f", "zealous", 890, "early", 7, "Banishing Tome", "Spells that push demons back behind the veil", "a knight who hunts the demons slipping through the veil", "They're getting through. Nobody believes me. Come and see.", { fate: [44, "held the veil shut alone the night it first tore"] }),
  // The Present (950–)
  K("rowan", "Rowan Ferrell", "m", "reckless", 952, "early", 7, "Gale Tome", "A wind tome that makes him faster than any squire", "a commoner squire set on becoming Archmage", "Archmage. Me. A commoner. Watch."),
  K("mattie", "Mattie Corr", "f", "kind", 960, "sudden@15", 7, "Still Wave", "A wave of nothing that washes spells away", "a null-born girl from the edge who became a knight", "No tome. Didn't need one. Still don't."),
  K("aldous", "Aldous Revenhart", "m", "proud", 968, "steady", 8, "Royal Crown Tome", "A royal tome with the Crown's own seal on its cover", "a royal heir who wants to be Archmage before he's king", "Archmage first. King later. In that order."),
  K("sabine", "Sabine Orly", "f", "cunning", 975, "steady", 7, "Vellum Tome", "Spells that copy any spell written on paper", "an order's archivist who has read what the Last Page is", "I've read about the Last Page. Just read. That's all."),
  K("nerith", "Nerith", "f", "calm", 985, "endless", 8, "Moon Tome", "Spells of moonlight that heal elves and blind demons", "a young elf who left the forest to join a knight order", "The forest is boring. The orders are not.", { span: 420 }),
  K("torvald", "Torvald Deepbraid", "m", "honourable", 995, "late", 7, "Anvil Tome", "Spells that turn whatever he strikes into an anvil", "the first dwarf in a knight order", "A dwarf in a knight order! The first. Not the last.", { span: 250 }),
  K("celestine", "Celestine Morrow", "f", "cruel", 1005, "early", 8, "Whispered Tome", "Spells whispered to her by a demon behind the veil", "a noble daughter of an old warlord's line who listens to a demon", "It speaks to me. It says I'll be queen. Isn't that nice?"),
  K("krag", "Krag Emberhide", "m", "kind", 1015, "steady", 7, "Hearth-Drum Tome", "A drum tome that heals and hardens everyone near it", "an orc knight and cook who feeds his whole squad", "Eat first. Fight after. Orc rule.", { span: 100 }),
  K("fenwick", "Fenwick Gale", "m", "zealous", 1030, "sudden@16", 8, "Finished Tome", "A tome whose Last Page was already written, in his own hand", "a boy whose tome arrived with its Last Page done", "My tome came finished. Nobody knows what that means. Least of all me."),
];
