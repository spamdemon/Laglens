// Typing packs: teachings from old books of strategy and conduct, all long in
// the public domain, told in Kakusei's own words (not copied from any modern
// translation). Plain keyboard characters only, so every one can be typed.

export interface Pack {
  id: string;
  name: string;
  /** Who and when, for the card. */
  source: string;
  blurb: string;
  passages: { title: string; text: string }[];
}

export const PACKS: Pack[] = [
  {
    id: "five-rings",
    name: "The Five Rings",
    source: "After Miyamoto Musashi, 1645",
    blurb: "A swordsman's rules for training and for seeing clearly.",
    passages: [
      { title: "Think honestly", text: "Think honestly. The lies you tell yourself are the first opening you give away." },
      { title: "The way is in training", text: "The way is found in training. Practise every day, until the practice becomes part of who you are." },
      { title: "Know every art", text: "Get to know every art, not only your own. Each one teaches something the others cannot." },
      { title: "Know other trades", text: "Learn how other trades do their work. The carpenter, the merchant and the farmer each know a piece of the way." },
      { title: "Gain and loss", text: "Learn to tell gain from loss. Before you chase something, ask what it will really cost you." },
      { title: "Judgment", text: "Train your judgment until you can sense the right move before you can explain why it is right." },
      { title: "What cannot be seen", text: "Look for what cannot be seen at first glance: the intention behind the move, the pattern behind the noise." },
      { title: "Small things", text: "Pay attention to small things. A fight, like a day, is often won or lost quietly in the details." },
      { title: "Nothing useless", text: "Do nothing that is of no use. Every wasted motion is time and strength you will not get back." },
      { title: "Earth", text: "Earth: build on solid ground. Know the basics so well that you never have to think about them." },
      { title: "Water", text: "Water: be like water. It takes the shape of any cup it is poured into, and still it wears down stone." },
      { title: "Fire", text: "Fire: in the heat of the moment, timing is everything. Move when the other side's rhythm breaks." },
      { title: "Wind", text: "Wind: study how others fight and train, so that none of their habits can surprise you." },
      { title: "Void", text: "Void: when the training is complete, let go of the forms and act as the moment asks, without hesitation." },
    ],
  },
  {
    id: "art-of-war",
    name: "The Art of War",
    source: "After Sun Tzu, around 500 BC",
    blurb: "Strategy: knowing yourself, reading the ground, choosing your moment.",
    passages: [
      { title: "Know both sides", text: "Know the other side and know yourself, and a hundred contests hold no fear for you." },
      { title: "Win without fighting", text: "The greatest victory is the one that needs no battle at all." },
      { title: "Won before", text: "Contests are won before they begin. Plan while it is calm, so you can act clearly when it is not." },
      { title: "Opportunity", text: "In the middle of confusion there is also opportunity, for the one who stays calm enough to see it." },
      { title: "Like water", text: "Water shapes its course to the ground it flows over. Shape your plan to the situation you are really in." },
      { title: "When to act", text: "The side that knows when to act, and when not to, is the side that wins." },
      { title: "Speed", text: "Speed matters. Move on what the other side has not prepared for, and do not linger where you are expected." },
      { title: "Lead with care", text: "Look after the people who follow you as you would your own family, and they will stand with you in hard places." },
      { title: "Anger", text: "Never act out of anger. Anger passes, but a choice made in anger can stay with you for good." },
      { title: "Weak points", text: "Do not push where the other side is strongest. Find where they are weak, and put your strength there." },
    ],
  },
  {
    id: "meditations",
    name: "Meditations",
    source: "After Marcus Aurelius, around 170 AD",
    blurb: "An emperor's notes to himself on staying steady.",
    passages: [
      { title: "Your mind", text: "You have power over your mind, not over what happens outside it. Understand this, and you will find your strength." },
      { title: "Be one", text: "Stop arguing about what a good person should be like. Be one." },
      { title: "The morning", text: "When you wake, remind yourself: today I may meet people who are rude or ungrateful. They cannot damage my mind unless I let them." },
      { title: "The obstacle", text: "What stands in the way becomes the way. The obstacle is also the path forward." },
      { title: "Little is needed", text: "Very little is needed for a good life. Most of it is already within you, in the way you think." },
      { title: "Right and true", text: "If it is not right, do not do it. If it is not true, do not say it." },
      { title: "Your thoughts", text: "Your life takes on the colour of your thoughts. Choose them with care." },
      { title: "The best answer", text: "The best answer to someone who wrongs you is to refuse to become like them." },
      { title: "Now", text: "Do each thing as if it were the last thing you will do: without hurry, without pretending, with all of your attention." },
    ],
  },
  {
    id: "handbook",
    name: "The Handbook",
    source: "After Epictetus, around 125 AD",
    blurb: "A teacher's short guide to what is and isn't up to you.",
    passages: [
      { title: "Up to us", text: "Some things are up to us and some are not. Our choices, opinions and efforts are ours. What others think and do is not." },
      { title: "Views", text: "People are not troubled by things themselves, but by the views they take of them." },
      { title: "As they happen", text: "Do not demand that things happen as you wish. Wish for them to happen as they do, and you will be at peace." },
      { title: "Looking foolish", text: "If you want to improve, be willing to look foolish for a while. Every expert was once a beginner." },
      { title: "Criticism", text: "When someone criticises you, ask if it is true. If it is, learn from it. If it is not, it does not touch you." },
      { title: "Decide first", text: "First decide who you want to be. Then do what that person would do." },
      { title: "Show it", text: "Do not explain your principles. Live by them, and let that be the explanation." },
      { title: "Small things first", text: "Practise on small things first: a spilled drink, a lost coin. Say to yourself, this is the price of a calm mind." },
      { title: "Free", text: "No one is free who cannot master themselves." },
    ],
  },
  {
    id: "bushido",
    name: "The Samurai Virtues",
    source: "After the code of bushido",
    blurb: "Seven virtues a warrior lived by, and the self-control under them.",
    passages: [
      { title: "Gi: rectitude", text: "Gi, rectitude: decide what is right, and then do it, without wavering." },
      { title: "Yu: courage", text: "Yu, courage: real courage is doing what is right, not rushing into danger to be seen." },
      { title: "Jin: benevolence", text: "Jin, benevolence: the stronger you become, the gentler you can afford to be." },
      { title: "Rei: respect", text: "Rei, respect: courtesy is care for how others feel, not only good manners." },
      { title: "Makoto: honesty", text: "Makoto, honesty: when you have said you will do it, it is as good as done. Your word needs no oath." },
      { title: "Meiyo: honour", text: "Meiyo, honour: honour is not handed to you by others. It lives in the choices you make when no one is watching." },
      { title: "Chugi: loyalty", text: "Chugi, loyalty: stand by the people and the duties you have chosen, in good times and hard ones." },
      { title: "Self-control", text: "Self-control: master your temper before you try to master anything else. A calm mind sees further." },
    ],
  },
];

/** Words to type in a sprint or catch as they fall: from the pack's passages, without punctuation. */
export function wordsOf(texts: string[], minLength = 2): string[] {
  const words = texts
    .join(" ")
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, ""))
    .filter((w) => w.length >= minLength && /^[a-z0-9']+$/.test(w));
  return words;
}

/** A long text cut into parts of about `size` letters, at the end of a sentence where there is one. */
export function partsOf(text: string, size = 320): string[] {
  const flat = text.replace(/\s*\n+\s*/g, " ").trim();
  const parts: string[] = [];
  let rest = flat;
  while (rest.length > size * 1.3) {
    const window = rest.slice(0, size + 60);
    const stop = Math.max(window.lastIndexOf(". "), window.lastIndexOf("! "), window.lastIndexOf("? "));
    const cut = stop > size * 0.5 ? stop + 1 : window.lastIndexOf(" ") > 0 ? window.lastIndexOf(" ") : size;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
