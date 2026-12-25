// Kakusei Life: the moves 0.30 brings, kept apart from moves.ts so the modules
// that grant them (orders.ts, bloodlines.ts) can name them without importing
// moves.ts back. Three new schools:
//
// - an order's art: taught when you reach its third rank (orders.ts),
// - a bloodline's stages: each stage of a waking bloodline is a move (bloodlines.ts),
// - a people's own move: every people's gift fights its own way (the move comes with the gift).
//
// Every name here is Kakusei's own.
import type { Move } from "./moves.ts";

const M = (m: Move) => m;

/** One per order, taught at its third rank. Keyed by the move id, `order-<order id>`. */
export const ORDER_MOVES: Move[] = [
  // The Hidden Valleys
  M({ id: "order-cedar-watch", name: "Cedar-fall Drop", jp: "杉落", school: "order", tier: 2, target: "foe", power: 1.3, quick: true, cost: 8, cd: 2, on: [["stunned", 1, 0, 0.35]], blurb: "Drop on them from above before they look up: it may leave them stunned." }),
  M({ id: "order-ink-house", name: "Binding Script", jp: "縛書", school: "order", tier: 2, target: "foe", power: 0.6, cost: 8, cd: 3, on: [["bound", 1, 0, 0.6]], blurb: "Write a seal on them mid-fight: it may hold them for a turn." }),
  M({ id: "order-river-couriers", name: "Courier's Slip", jp: "抜道", school: "order", tier: 2, target: "self", cost: 6, cd: 3, quick: true, self: [["elsewhere", 1], ["hasted", 2]], blurb: "Gone down a side path: nothing reaches you this turn, and you're quicker for two." }),
  // The Pale Shore
  M({ id: "order-warden-corps", name: "Warden's Weight", jp: "番圧", school: "order", tier: 2, target: "foes", power: 0.5, cost: 9, cd: 3, on: [["slowed", 2], ["hexed", 2, 0.15]], blurb: "Let your soul's weight fall on every foe: slower, and their blows do less." }),
  M({ id: "order-ferrymen", name: "Last Crossing", jp: "渡し", school: "order", tier: 2, target: "foe", power: 1.2, drain: 0.35, cost: 9, cd: 2, blurb: "Row them a little way toward the far shore: some of what they lose comes to you." }),
  M({ id: "order-retinue", name: "Court Blade", jp: "廷刃", school: "order", tier: 2, target: "foe", power: 1.4, acc: 0.12, cost: 8, cd: 1, blurb: "The formal cut of the great houses' guards: clean and hard to avoid." }),
  // The Sand Kingdoms
  M({ id: "order-caravan-league", name: "Sand Veil", jp: "砂幕", school: "order", tier: 2, target: "self", cost: 6, cd: 3, self: [["veil", 3, 0.2]], blurb: "Throw up a veil of sand the way caravans do in a raid: harder to hit for three turns." }),
  M({ id: "order-glass-scholars", name: "Noon Glare", jp: "眩光", school: "order", tier: 2, target: "foes", power: 0.6, cost: 8, cd: 3, on: [["stunned", 1, 0, 0.4]], blurb: "Catch the light in a pane of glass and throw it in their eyes." }),
  M({ id: "order-sun-guard", name: "Midday Lance", jp: "陽槍", school: "order", tier: 2, target: "foe", power: 1.6, pierce: true, cost: 10, cd: 2, blurb: "A lance of motes at noon strength, straight through a guard." }),
  // Tenka
  M({ id: "order-mountain-school", name: "Mountain-root Stance", jp: "根構", school: "order", tier: 2, target: "self", cost: 6, cd: 4, ward: 18, self: [["guard", 1]], blurb: "Root yourself like the mountain: a ward, and a guard this turn." }),
  M({ id: "order-crane-school", name: "Crane's Turn", jp: "鶴返", school: "order", tier: 2, target: "self", cost: 6, cd: 3, quick: true, self: [["counter", 2]], blurb: "Turn on one leg as they come: whoever hits you is struck back, for two turns." }),
  M({ id: "order-ring-brotherhood", name: "Ringside Rush", jp: "連撃", school: "order", tier: 2, target: "foe", power: 0.5, hits: 3, cost: 8, blurb: "Three blows before they've found their feet." }),
  // Grey City
  M({ id: "order-bureau", name: "Bureau Restraint", jp: "拘束", school: "order", tier: 2, target: "foe", power: 0.6, cost: 8, cd: 3, on: [["bound", 1, 0, 0.5]], blurb: "The Bureau's hold: by the book, and it may keep them still a turn." }),
  M({ id: "order-lamplit-mission", name: "Mission Lamp", jp: "灯癒", school: "order", tier: 2, target: "self", cost: 8, cd: 4, heal: 16, self: [["regen", 2, 4]], blurb: "The mission's lamp: health back now, and a little each turn." }),
  M({ id: "order-ring-syndicate", name: "Dirty Hook", jp: "汚手", school: "order", tier: 2, target: "foe", power: 1.2, cost: 7, cd: 1, on: [["hexed", 2, 0.2]], blurb: "A hook below the belt: their next blows do less." }),
  // The Lantern Mountains
  M({ id: "order-lantern-order", name: "Lantern-light Cut", jp: "灯斬", school: "order", tier: 2, target: "foe", power: 1.5, cost: 10, cd: 2, on: [["burn", 2, 5]], blurb: "A cut that leaves a line of lantern fire in it." }),
  M({ id: "order-bellforge", name: "Forge Strike", jp: "鍛撃", school: "order", tier: 2, target: "foe", power: 1.4, cost: 9, cd: 2, on: [["sundered", 2, 0.2]], blurb: "Hit like a hammer on hot steel: they take more from every blow after." }),
  M({ id: "order-night-guild", name: "Lantern Feint", jp: "灯虚", school: "order", tier: 2, target: "self", cost: 6, cd: 3, self: [["veil", 2, 0.2], ["keen", 1]], blurb: "Swing a lantern one way and come in the other: harder to hit, and your next move can't miss." }),
  // The Cursed Capital
  M({ id: "order-exorcist-college", name: "Exorcist's Seal", jp: "祓印", school: "order", tier: 2, target: "foe", power: 0.8, cost: 9, cd: 3, on: [["silenced", 2]], blurb: "Press a seal on them: their spells and far arts won't come for two turns." }),
  M({ id: "order-old-clans", name: "Clan Rite", jp: "家儀", school: "order", tier: 2, target: "self", cost: 6, cd: 4, self: [["roused", 3, 0.3]], blurb: "The old clans' rite before a fight: blows land 30% harder for three turns." }),
  M({ id: "order-alley-duelists", name: "Midnight Draw", jp: "夜抜", school: "order", tier: 2, target: "foe", power: 1.3, acc: 0.15, quick: true, cost: 8, cd: 2, blurb: "Draw before they've finished the challenge." }),
  // The Wilds
  M({ id: "order-hunters-guild", name: "Hunter's Mark", jp: "狩印", school: "order", tier: 2, target: "foe", power: 0.5, cost: 5, cd: 3, on: [["marked", 2]], blurb: "Mark your prey: the next blow on it can't miss and lands half again as hard." }),
  M({ id: "order-harbour-crews", name: "Net Throw", jp: "投網", school: "order", tier: 2, target: "foes", cost: 8, cd: 4, on: [["bound", 1, 0, 0.45], ["slowed", 2]], blurb: "A net over all of them: slowed, and some may not move at all." }),
  M({ id: "order-pit-fighters", name: "Pit Brawl", jp: "崖闘", school: "order", tier: 2, target: "foe", power: 1.5, cost: 9, cd: 2, self: [["roused", 2, 0.2]], blurb: "Fight like there's a cliff behind you: a hard blow, and harder ones after." }),
  // The Tome Kingdom: the knight squads
  M({ id: "order-ninth-bell", name: "Bell Toll", jp: "鐘鳴", school: "order", tier: 2, target: "foes", power: 0.6, cost: 9, cd: 3, on: [["stunned", 1, 0, 0.35]], blurb: "Ring your mana like the Ninth Bell: every foe shaken, some frozen a moment." }),
  M({ id: "order-quill-guard", name: "Margin Ward", jp: "余白", school: "order", tier: 2, target: "self", cost: 7, cd: 4, ward: 24, blurb: "Write a ward in the air around you, the way the library's guard does." }),
  M({ id: "order-iron-gate", name: "Gate Shut", jp: "閉門", school: "order", tier: 2, target: "self", cost: 7, cd: 4, quick: true, self: [["guard", 1], ["counter", 2]], blurb: "Shut like the border fortress: guarding this turn, and striking back for two." }),
  M({ id: "order-thorn-court", name: "Thorn Lash", jp: "茨鞭", school: "order", tier: 2, target: "foe", power: 1.2, cost: 8, cd: 1, on: [["bleed", 3, 4]], blurb: "A lash of thorned mana: it keeps them bleeding." }),
  M({ id: "order-long-road", name: "Road-Runner's Step", jp: "遠歩", school: "order", tier: 2, target: "self", cost: 6, cd: 3, quick: true, self: [["hasted", 3]], blurb: "The frontier rangers' pace: half again as quick for three turns." }),
  M({ id: "order-patchwork", name: "Patchwork Rush", jp: "継撃", school: "order", tier: 2, target: "foe", power: 0.45, hits: 4, cost: 9, blurb: "Four blows, each from a different thing somebody taught you." }),
  // Hero City
  M({ id: "order-guardian-agencies", name: "Rescue Dash", jp: "救走", school: "order", tier: 2, target: "self", cost: 6, cd: 3, quick: true, heal: 10, self: [["guard", 1]], blurb: "Get there first and cover whoever needs it: a guard this turn, and some health back." }),
  M({ id: "order-support-workshops", name: "Gadget Snare", jp: "捕具", school: "order", tier: 2, target: "foe", power: 0.4, cost: 8, cd: 3, on: [["bound", 1, 0, 0.6]], blurb: "A capture gadget from the workshop: it may hold them a turn." }),
  M({ id: "order-night-patrol", name: "Patrol Takedown", jp: "制圧", school: "order", tier: 2, target: "foe", power: 1.3, cost: 8, cd: 2, on: [["slowed", 2]], blurb: "The patrol's takedown: a hard blow that leaves them slow." }),
];

/** Each bloodline's three stages, keyed `line-<bloodline id>-<stage 1 to 3>`. */
export const LINE_MOVES: Move[] = [
  // Tenka: Star-reading Eyes
  M({ id: "line-star-eyes-1", name: "Star-reading Glance", jp: "星読", school: "blood", tier: 2, target: "self", cost: 5, cd: 3, quick: true, sight: true, self: [["foresight", 2]], blurb: "Your eyes read the next blow in the stars behind it: foresight for two turns." }),
  M({ id: "line-star-eyes-2", name: "Constellation Strike", jp: "星座", school: "blood", tier: 3, target: "foe", power: 1.5, sure: true, cost: 10, cd: 2, sight: true, blurb: "Strike along the line your eyes drew between their stars: it can't miss." }),
  M({ id: "line-star-eyes-3", name: "The Fixed Star", jp: "恒星", school: "blood", tier: 4, target: "foe", power: 2.2, sure: true, pierce: true, cost: 16, cd: 4, sight: true, on: [["marked", 2]], blurb: "See the one star in them that doesn't move, and strike it: through any guard, and they stay read." }),
  // The Hidden Valleys: Thread Eyes
  M({ id: "line-thread-eyes-1", name: "Thread Sight", jp: "糸視", school: "blood", tier: 2, target: "foe", cost: 5, cd: 3, sight: true, on: [["marked", 2]], blurb: "See the Vein threads that move them: the next blow on them can't miss." }),
  M({ id: "line-thread-eyes-2", name: "Thread Pull", jp: "糸引", school: "blood", tier: 3, target: "foe", power: 0.8, cost: 10, cd: 3, sight: true, on: [["bound", 1, 0, 0.6], ["slowed", 2]], blurb: "Pull the threads you see: slowed, and maybe held a turn." }),
  M({ id: "line-thread-eyes-3", name: "Every Thread Cut", jp: "断糸", school: "blood", tier: 4, target: "foe", power: 1.8, strip: true, cost: 16, cd: 4, sight: true, on: [["silenced", 2]], blurb: "Cut every thread at once: their buffs and wards come off, and their arts won't come for two turns." }),
  // The Pale Shore: the Ferryman's Gaze
  M({ id: "line-ferry-gaze-1", name: "Mooring Gaze", jp: "繋視", school: "blood", tier: 2, target: "foe", cost: 5, cd: 3, sight: true, on: [["slowed", 2]], blurb: "Look at where their soul is moored, and it drags: slowed for two turns." }),
  M({ id: "line-ferry-gaze-2", name: "Cast Off", jp: "解纜", school: "blood", tier: 3, target: "foe", power: 1.4, drain: 0.4, cost: 10, cd: 2, sight: true, blurb: "Loosen their mooring a little: what they lose drifts to you." }),
  M({ id: "line-ferry-gaze-3", name: "The Far Bank", jp: "彼岸", school: "blood", tier: 4, target: "foe", power: 1.2, cost: 16, cd: 5, sight: true, on: [["doom", 3, 30]], blurb: "Show them the far bank. In three turns they set out for it, whether they mean to or not." }),
  // The Sand Kingdoms: the Mirage Eye
  M({ id: "line-mirage-eye-1", name: "Heat Shimmer", jp: "陽炎", school: "blood", tier: 2, target: "self", cost: 5, cd: 3, self: [["veil", 2, 0.25]], blurb: "The air around you shimmers like noon sand: a quarter harder to hit for two turns." }),
  M({ id: "line-mirage-eye-2", name: "False Oasis", jp: "偽泉", school: "blood", tier: 3, target: "foe", power: 0.6, cost: 10, cd: 3, sight: true, on: [["turned", 1]], blurb: "Show them water where you are: their next blow lands on themselves." }),
  M({ id: "line-mirage-eye-3", name: "The City in the Air", jp: "蜃楼", school: "blood", tier: 4, target: "foes", power: 1.2, cost: 16, cd: 4, sight: true, self: [["veil", 3, 0.3]], on: [["stunned", 1, 0, 0.5]], blurb: "Raise a whole city of mirage around them: every foe struck and maybe frozen, and you hidden in it." }),
  // Grey City: Moth Eyes
  M({ id: "line-moth-eyes-1", name: "Dark-adapted", jp: "暗順", school: "blood", tier: 2, target: "self", cost: 4, cd: 3, quick: true, self: [["keen", 2]], blurb: "Your pupils open to the dark: your next moves can't miss." }),
  M({ id: "line-moth-eyes-2", name: "To the Weak Light", jp: "趨光", school: "blood", tier: 3, target: "foe", power: 1.5, cost: 10, cd: 2, on: [["bleed", 2, 5]], blurb: "Go straight for where they're weakest, the way a moth goes for a flame." }),
  M({ id: "line-moth-eyes-3", name: "Wing-dust", jp: "鱗粉", school: "blood", tier: 4, target: "foes", power: 0.9, cost: 16, cd: 4, on: [["hexed", 3, 0.25], ["poison", 3, 5]], blurb: "Dust from wings you don't have: every foe weakened and poisoned." }),
  // The Lantern Mountains: Lantern Eyes
  M({ id: "line-lantern-eyes-1", name: "Lit Eyes", jp: "灯眼", school: "blood", tier: 2, target: "foe", power: 0.8, cost: 5, cd: 2, sight: true, on: [["burn", 2, 4]], blurb: "Your eyes light like lanterns, and what they settle on starts to smoke." }),
  M({ id: "line-lantern-eyes-2", name: "Ghost-burning Look", jp: "焼霊", school: "blood", tier: 3, target: "foe", power: 1.6, pierce: true, cost: 10, cd: 2, sight: true, blurb: "A look that burns the ghost in a thing, not its skin: through any guard." }),
  M({ id: "line-lantern-eyes-3", name: "A Thousand Lanterns", jp: "千灯", school: "blood", tier: 4, target: "foes", power: 1.5, cost: 16, cd: 4, sight: true, on: [["burn", 3, 6]], self: [["regen", 3, 5]], blurb: "Every lantern on the mountain answers your eyes: fire on every foe, and their light mends you." }),
  // The Cursed Capital: Ledger Eyes
  M({ id: "line-ledger-eyes-1", name: "Reading the Ledger", jp: "読帳", school: "blood", tier: 2, target: "foe", cost: 5, cd: 3, sight: true, on: [["sundered", 2, 0.2]], blurb: "See the malice they owe written on them: they take more from every blow for two turns." }),
  M({ id: "line-ledger-eyes-2", name: "Interest Due", jp: "利子", school: "blood", tier: 3, target: "foe", power: 1.3, cost: 10, cd: 3, sight: true, on: [["poison", 3, 6]], blurb: "Call in the interest on their debt: it keeps working, and they can't heal." }),
  M({ id: "line-ledger-eyes-3", name: "The Debt Called In", jp: "取立", school: "blood", tier: 4, target: "foe", cost: 16, cd: 5, sight: true, sure: true, on: [["turned", 2]], blurb: "Call in every debt at once: their next two blows land on themselves." }),
  // The Wilds: the Tracker's Iris
  M({ id: "line-tracker-iris-1", name: "Fresh Trail", jp: "新跡", school: "blood", tier: 2, target: "foe", cost: 4, cd: 3, quick: true, on: [["marked", 2]], blurb: "Your iris catches their trail: the next blow on them can't miss." }),
  M({ id: "line-tracker-iris-2", name: "Run Down", jp: "追撃", school: "blood", tier: 3, target: "foe", power: 0.6, hits: 3, cost: 10, cd: 2, on: [["slowed", 2]], blurb: "Run them down: three blows, and they're slower for it." }),
  M({ id: "line-tracker-iris-3", name: "The Kill Line", jp: "必殺", school: "blood", tier: 4, target: "foe", power: 2.4, sure: true, cost: 16, cd: 4, blurb: "The one line through them your iris has been tracing all fight." }),
  // The Tome Kingdom: Page-sight
  M({ id: "line-page-sight-1", name: "Page-sight", jp: "頁視", school: "blood", tier: 2, target: "self", cost: 5, cd: 3, quick: true, self: [["foresight", 2]], blurb: "Read the spell on their tongue as it forms: foresight for two turns." }),
  M({ id: "line-page-sight-2", name: "Answering Verse", jp: "返詩", school: "blood", tier: 3, target: "foe", power: 1.1, cost: 10, cd: 3, sight: true, on: [["silenced", 1]], blurb: "Speak the verse that answers theirs: their next spell won't come." }),
  M({ id: "line-page-sight-3", name: "The Whole Book Read", jp: "読了", school: "blood", tier: 4, target: "foe", power: 1.6, cost: 16, cd: 4, sight: true, self: [["keen", 3]], on: [["silenced", 3]], blurb: "You've read them to the last page: nothing of theirs will come for three turns, and nothing of yours will miss." }),
  // Hero City: Weather Eyes
  M({ id: "line-weather-eyes-1", name: "Reading the Air", jp: "観天", school: "blood", tier: 2, target: "self", cost: 4, cd: 3, self: [["hasted", 2]], blurb: "Read the wind before it turns: quicker for two turns." }),
  M({ id: "line-weather-eyes-2", name: "Squall Line", jp: "驟雨", school: "blood", tier: 3, target: "foes", power: 0.8, cost: 10, cd: 3, on: [["slowed", 2]], blurb: "Call a squall across all of them: every foe struck and slowed." }),
  M({ id: "line-weather-eyes-3", name: "The Eye of the Storm", jp: "嵐眼", school: "blood", tier: 4, target: "foes", power: 1.8, charge: true, cost: 18, cd: 5, self: [["guard", 1]], blurb: "Stand still in the calm at the storm's middle while it tears through everyone else. It takes a turn to come." }),
];

/** A move for every people's gift. Keyed `people-<gift id>`. */
export const PEOPLE_MOVES: Move[] = [
  // A blow and not only a rousing: a turn spent on a 20% rousing alone gave back less than it cost, so the move
  // made every human's fights harder (found by the 0.24 climb test, since 0.30).
  M({ id: "people-human-spark", name: "One More Push", jp: "粘", school: "people", tier: 1, target: "foe", power: 1.15, cost: 5, cd: 3, self: [["roused", 2, 0.2]], blurb: "Humans don't have much but this: when it's going badly, push once more. A blow, and the next ones land 20% harder for two turns." }),
  M({ id: "people-brink-surge", name: "Back from the Brink", jp: "蘇", school: "people", tier: 2, target: "self", cost: 4, cd: 5, heal: 14, self: [["roused", 2, 0.25]], blurb: "Your people come back stronger from the edge: health back, and harder blows." }),
  M({ id: "people-regrowth", name: "Green Mending", jp: "再芽", school: "people", tier: 2, target: "self", cost: 6, cd: 4, self: [["regen", 3, 6]], blurb: "Wounds close like a cut stem: health back each turn for three turns." }),
  M({ id: "people-dune-legs", name: "Dune Stride", jp: "砂歩", school: "people", tier: 2, target: "self", cost: 4, cd: 3, quick: true, self: [["hasted", 2]], blurb: "Legs made for sand: half again as quick for two turns." }),
  M({ id: "people-soul-years", name: "Patient Soul", jp: "悠", school: "people", tier: 2, target: "self", cost: 4, cd: 4, ward: 16, blurb: "A soul with centuries in it doesn't hurry: a ward that soaks the next blows." }),
  M({ id: "people-predator-hunger", name: "Hunger Lunge", jp: "飢撃", school: "people", tier: 2, target: "foe", power: 1.2, drain: 0.4, cost: 7, cd: 2, blurb: "Lunge like you haven't eaten in a week: some of what they lose feeds you." }),
  M({ id: "people-elder-blood", name: "Old Mana Breath", jp: "古息", school: "people", tier: 2, target: "foe", power: 1.3, acc: 0.1, cost: 7, cd: 2, blurb: "Breathe out mana older than the kingdom: a bolt that rarely misses." }),
  M({ id: "people-stone-bones", name: "Granite Brace", jp: "岩構", school: "people", tier: 2, target: "self", cost: 5, cd: 4, ward: 20, self: [["guard", 1]], blurb: "Bones like the mountain: a ward, and a guard this turn." }),
  M({ id: "people-curse-blooded", name: "Blood Spite", jp: "血怨", school: "people", tier: 2, target: "foe", power: 0.9, cost: 7, cd: 3, on: [["hexed", 3, 0.2]], blurb: "The malice in your blood rubs off on them: their blows do a fifth less for three turns." }),
  M({ id: "people-wild-blood", name: "Wild Rush", jp: "野走", school: "people", tier: 2, target: "foe", power: 0.55, hits: 3, cost: 8, blurb: "Three blows from somewhere wild in you." }),
  M({ id: "people-shaped-body", name: "Reshape", jp: "変形", school: "people", tier: 2, target: "self", cost: 5, cd: 4, self: [["veil", 2, 0.2], ["roused", 2, 0.15]], blurb: "Change your body's shape mid-fight: harder to hit and harder-hitting for two turns." }),
  M({ id: "people-kin-bond", name: "Kin Call", jp: "族呼", school: "people", tier: 2, target: "self", cost: 4, cd: 5, heal: 12, self: [["guard", 1]], blurb: "Your kin feel you in trouble and lend you their strength: health back, and a guard." }),
  M({ id: "people-orc-blood", name: "Tusk Charge", jp: "牙突", school: "people", tier: 2, target: "foe", power: 1.6, cost: 9, cd: 2, on: [["stunned", 1, 0, 0.25]], blurb: "Head down and through them: a hard blow that may stun." }),
  M({ id: "people-gnome-wit", name: "Clever Trick", jp: "奇策", school: "people", tier: 2, target: "foe", cost: 4, cd: 3, on: [["marked", 1]], self: [["keen", 1]], blurb: "A small, nasty trick: your next blow on them can't miss." }),
  M({ id: "people-giant-frame", name: "Giant's Stamp", jp: "巨踏", school: "people", tier: 2, target: "foes", power: 0.9, cost: 9, cd: 3, on: [["slowed", 2]], blurb: "Stamp once and the ground throws everyone: every foe struck and slowed." }),
  M({ id: "people-sea-blood", name: "Undertow", jp: "引潮", school: "people", tier: 2, target: "foe", power: 1, cost: 7, cd: 3, on: [["slowed", 2], ["weightless", 1]], blurb: "Pull them like the tide: slower, and they can't brace for a turn." }),
  M({ id: "people-oni-horns", name: "Horn Rush", jp: "角突", school: "people", tier: 2, target: "foe", power: 1.5, pierce: true, cost: 9, cd: 2, blurb: "Horns first, straight through a guard." }),
  M({ id: "people-tengu-wings", name: "Wing Gust", jp: "羽風", school: "people", tier: 2, target: "foes", power: 0.7, cost: 7, cd: 3, self: [["hasted", 1]], blurb: "One beat of your wings throws a gale at all of them, and lifts you a step quicker." }),
  M({ id: "people-fox-tails", name: "Foxfire", jp: "狐火", school: "people", tier: 2, target: "foe", power: 1, cost: 7, cd: 2, on: [["burn", 2, 4]], self: [["veil", 1, 0.2]], blurb: "Blue fire from your tails, and a flicker that hides you a moment." }),
];

export const V30_MOVES: Move[] = [...ORDER_MOVES, ...LINE_MOVES, ...PEOPLE_MOVES];

/** Each people's gift brings its own move. */
export const PEOPLE_MOVE_OF: Record<string, string> = Object.fromEntries(PEOPLE_MOVES.map((m) => [m.id.slice("people-".length), m.id]));
