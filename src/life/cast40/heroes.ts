// Hero City's cast (0.38): the world before gifts, the glowing baby, the chaos, the age of
// heroes, the Ember Line, and the Number One getting old.
import { castOf } from "../cast40-kit.ts";

const K = castOf("heroes");

export const HEROES_CAST = [
  // Before Gifts (0–150)
  K("kenzo", "Kenzo Ariyoshi", "m", "honourable", 20, "steady", 2, "Bare Hands", "No gift: only judo, a badge and forty years of practice", "a police inspector in a world without gifts", "No powers. Just the law and a good pair of shoes."),
  K("michiko", "Michiko Saegusa", "f", "cunning", 60, "steady", 2, "Reporter's Eye", "No gift: just a reporter's eye for a lie", "a reporter who will write the first story about the glowing baby", "Something's going to happen. I can feel a story coming."),
  K("hideo", "Hideo Kanamura", "m", "kind", 95, "late", 2, "Steady Hands", "No gift: just a surgeon's hands", "the doctor who will deliver the glowing baby", "Strangest birth I'll ever see, I expect. I hope it's a happy one."),
  K("fumiko", "Fumiko Ishiguro", "f", "zealous", 130, "sudden@19", 4, "First Spark", "One of the first gifts in the world: a spark between her fingers at nineteen", "a student whose gift woke the year the glowing baby was born, and who hides it", "Don't tell anyone. They'll put me in a lab. They're doing that, you know."),
  // The Strange Dawn (150–300)
  K("hikaru", "Hikaru Asano", "m", "calm", 150, "endless", 9, "First Light", "The first gift: a light that grows a little every year he lives", "the glowing baby, the first person born with a gift", "Everyone stares. I've been stared at since the day I was born.", { fate: [96, "dimmed at last at ninety-six, and the whole city turned its lights off for him"] }),
  K("naoko", "Naoko Hirasawa", "f", "cruel", 185, "early", 6, "Glass Skin", "Skin that turns to glass and cuts whoever grabs her", "a gift-born girl who learned early that people fear her", "They're scared of me. Good. Scared means they leave me alone."),
  K("moku", "Moku Tanabe", "m", "kind", 205, "steady", 5, "Bark Body", "Shaped like a young tree: bark skin, roots for toes", "a shaped boy who works at a hospital for gift-born children", "I look strange. I'm used to it. Are you hurt?"),
  K("sachiyo", "Sachiyo Onodera", "f", "proud", 225, "steady", 5, "Voice of Command", "A voice that makes anyone pause for a second", "a politician who wants every gift registered", "Registration is for everyone's safety. Including yours."),
  K("ryuji", "Ryuji Kamata", "m", "reckless", 245, "sudden@16", 6, "Rocket Fist", "Fists that fire like rockets, once a minute", "a street kid who became the first vigilante", "Nobody else is doing anything. So I am."),
  K("etsuko", "Etsuko Mineyama", "f", "calm", 265, "late", 6, "Gift Reader", "Knows anyone's gift by touching their hand", "the scientist who named gifts and wrote the first book about them", "Give me your hand. Ah. Interesting. You'll want to sit down."),
  K("tatsuo", "Tatsuo Hamaguchi", "m", "greedy", 285, "steady", 5, "Copy Paste", "Copies any object he touches, once a day, badly", "a counterfeiter who prints money with his gift", "It's not forgery if I make a real one. Is it?"),
  // The Age of Chaos (300–500)
  K("gorou", "Gorou Wakabayashi", "m", "cruel", 305, "early", 7, "Bull Body", "Shaped like a bull: horns, strength and a temper", "a gang boss of the Age of Chaos", "No law fits me. So I'm the law.", { fate: [41, "was brought down at last by three vigilantes at once"] }),
  K("akemi", "Akemi Torigoe", "f", "honourable", 325, "steady", 7, "Unbreakable", "Can't be hurt for ten seconds at a time", "the vigilante who drafted the first hero law", "Somebody has to write the rules. Might as well be someone who follows them."),
  K("yasuo", "Yasuo Kiritani", "m", "cunning", 350, "steady", 6, "Slip", "Slips through any wall, once an hour", "a thief who robbed the first gift prison", "Walls are suggestions. Slow ones."),
  K("haruna", "Haruna Ozeki", "f", "kind", 375, "late", 6, "Mend", "Heals any wound by taking a little of its pain", "a nurse who healed villains and vigilantes alike in the chaos", "Whose side? Whoever's bleeding."),
  K("joji", "Joji Sakuraba", "m", "zealous", 400, "early", 7, "Purge Flame", "Fire that burns only people with gifts", "a giftless man given a gift that hunts gifts", "Gifts broke the world. I'll fix it.", { fate: [36, "burned himself out in the Riverside Riots"] }),
  K("mizuki", "Mizuki Uozumi", "f", "calm", 425, "endless", 6, "Gills", "Shaped with gills: she breathes water and swims like a fish", "a shaped harbour worker who pulls people out of the floods", "The river's high again. Stay on the roofs; I'll come."),
  K("tadashi", "Tadashi Hosoi", "m", "reckless", 455, "sudden@14", 7, "Overload", "Takes in any energy around him and throws it back doubled", "a teenage vigilante with no fear and no plan", "Plans are for people who expect to live."),
  K("kayoko", "Kayoko Nagamine", "f", "greedy", 480, "steady", 6, "Price Tag", "Sees the price anyone would take to betray anyone", "a broker who sells heroes to villains and villains to heroes", "Everyone has a price. Yours is lower than you'd think."),
  // The Age of Heroes (500–950)
  K("masaru", "Masaru Tenjo", "m", "proud", 505, "early", 8, "Thunder Step", "Every step he takes is a lightning strike", "the first Number One hero", "Number One. The first ever. Get my good side."),
  K("kiyoko", "Kiyoko Narumi", "f", "kind", 540, "steady", 6, "Comfort", "Calms anyone who can hear her voice", "a hero who works disasters, not fights", "Breathe with me. In. Out. You're going to be fine."),
  K("isamu", "Isamu Hokari", "m", "honourable", 575, "late", 8, "The Ember Line", "A gift passed from hand to hand, stronger in each", "the third holder of the Ember Line", "It was given to me. I'll give it to someone better. That's the deal."),
  K("saya", "Saya Mochizuki", "f", "cunning", 610, "steady", 7, "Shadow Copy", "Becomes the shadow of whoever's nearest and copies their gift", "a hero agency's spy inside the villain world", "I'm the villain's best friend. And yours."),
  K("daimon", "Daimon Ikuse", "m", "cruel", 650, "early", 8, "Fracture", "Cracks anything he touches: walls, bones, gifts", "the founder of the villain group called the Fracture", "Your heroes are cracks waiting to happen. I just help."),
  K("kota", "Kota Inukai", "m", "kind", 690, "steady", 6, "Hound Nose", "Shaped like a hound: a nose that finds anyone", "a shaped rescue hero who has found three thousand people in rubble", "Three thousand and twelve. You're three thousand and thirteen."),
  K("yuriko", "Yuriko Kashima", "f", "proud", 730, "early", 8, "Mirror Shield", "A shield that throws any attack back", "the first woman to be Number One", "Number One. Not 'woman Number One'. Number One."),
  K("kenichi", "Kenichi Hamada", "m", "greedy", 770, "steady", 6, "Sponsor's Shine", "Glows brighter the more cameras are on him", "a hero who loves the cameras more than the work", "Is that camera on? Hold on, let me rescue you again."),
  K("natsumi", "Natsumi Kaido", "f", "honourable", 820, "late", 9, "The Ember Line, Sixth", "The Ember Line in its sixth holder: strong enough to stop a train", "the sixth holder of the Ember Line, Number One for thirty years", "Thirty years at the top. I'm tired. Who's next?"),
  K("shuhei", "Shuhei Morino", "m", "zealous", 880, "early", 7, "Justice Edge", "A blade made of his own conviction", "a vigilante who thinks licensed heroes have gone soft", "Licences made heroes into businessmen. I'm not a business."),
  K("seiichi", "Seiichi Ogasawara", "m", "honourable", 895, "late", 9, "Unbowed", "Grows stronger the longer he stands without falling", "the Number One hero, getting old, and the villains know it", "I'm not as fast as I was. I'm still here. That's what matters."),
  // The Present (950–)
  K("kokoro", "Kokoro Natsukawa", "f", "reckless", 955, "sudden@14", 8, "The Ember Line, Ninth", "The Ember Line, handed to her at fourteen and far too big for her", "a giftless girl who was given the Ember Line", "I didn't have a gift. Now I have the biggest one. It hurts."),
  K("soma", "Soma Ishizaka", "m", "proud", 962, "early", 8, "Starburst", "Bursts of light from his palms that grow with his temper", "the academy's top student, who wants to be Number One", "Number One. That's the only number I count to."),
  K("yomi", "Yomi Utsugi", "f", "cruel", 970, "early", 8, "Decay", "Ages whatever she touches a year every second", "the Fracture's new mastermind", "The Number One is old. I'll make him older."),
  K("ganzo", "Ganzo Iwashita", "m", "kind", 980, "steady", 7, "Stone Shell", "Shaped with a stone shell he can curl up in, and curl others up in too", "a shaped student who wants to be the hero who protects", "I'm slow. I'm big. I can keep you safe."),
  K("nao", "Nao Kurosu", "f", "honourable", 990, "steady", 7, "Static Cloak", "A cloak of static that blinds cameras and stuns villains", "an unlicensed vigilante the papers call an urban legend", "No licence. No face. No problem."),
  K("wataru", "Wataru Kagiyama", "m", "cunning", 1002, "steady", 6, "Notebook", "Remembers every gift he's ever seen, and how to beat it", "a giftless boy whose hero notebooks beat the agencies' files", "Your gift has a weakness. Page forty-two."),
  K("kanoe", "Kanoe Asaka", "f", "zealous", 1015, "sudden@15", 8, "Second Ember", "A gift that woke like the Ember Line without anyone handing it on", "a girl whose gift woke like the Ember Line's spark", "Nobody gave it to me. It just came. Is that bad?"),
];
