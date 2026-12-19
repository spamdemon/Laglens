// "Spot the tactic": common pressure and manipulation tactics, so you can
// recognise them when they're used on you. Written by Kakusei, in plain words,
// for protecting yourself, never for using them on anyone.

export interface Tactic {
  id: string;
  name: string;
  /** What it is, in one line. */
  what: string;
}

export const TACTICS: Tactic[] = [
  { id: "gaslighting", name: "Gaslighting", what: "Making you doubt your own memory or sense of what happened." },
  { id: "love-bombing", name: "Love bombing", what: "Too much praise, attention or gifts too soon, so you feel you owe them." },
  { id: "guilt-trip", name: "Guilt-tripping", what: "Using guilt to make you do what they want." },
  { id: "foot-in-door", name: "Foot in the door", what: "A small yes first, then bigger asks that build on it." },
  { id: "false-urgency", name: "False urgency", what: "Rushing you with a deadline or 'only a few left' so you don't stop to think." },
  { id: "silent-treatment", name: "Silent treatment", what: "Going cold and silent to punish you until you give in." },
  { id: "triangulation", name: "Triangulation", what: "Bringing a third person in to make you jealous, insecure or outnumbered." },
  { id: "goalposts", name: "Moving the goalposts", what: "Changing what you have to do each time you do it." },
  { id: "isolation", name: "Isolation", what: "Pulling you away from the friends and family who would back you up." },
  { id: "reciprocity", name: "Favour trap", what: "A favour you didn't ask for, then an ask you feel you can't refuse." },
  { id: "bandwagon", name: "Bandwagon pressure", what: "'Everyone does it', so saying no feels like being left out." },
  { id: "darvo", name: "Turning the tables", what: "Deny it, attack you for raising it, and act like they're the one hurt." },
  { id: "hot-cold", name: "Hot and cold", what: "Warm one day, distant the next, so you keep chasing the warm days." },
  { id: "fake-authority", name: "False authority", what: "Claiming a title or a rule that isn't real, so you don't question them." },
  { id: "anchoring", name: "Anchoring", what: "Starting with an extreme number so the real one looks reasonable." },
  { id: "flattery", name: "Flattery before the ask", what: "Heavy praise right before a request, to lower your guard." },
];

export interface Scene {
  tactic: string;
  text: string;
  /** A calm way to answer it. */
  answer: string;
}

export const SCENES: Scene[] = [
  {
    tactic: "gaslighting",
    text: "You remind a friend they promised to pay you back. They say: \"I never said that. You always remember things wrong.\"",
    answer: "Trust your record, not their story. Check messages, and say calmly: \"I remember it differently, and here's what we agreed.\"",
  },
  {
    tactic: "love-bombing",
    text: "Someone you met last week says you're their best friend ever, buys you gifts every day, and asks you to spend every evening with them.",
    answer: "Slow it down. Real trust grows over time; you don't owe anyone for gifts you didn't ask for.",
  },
  {
    tactic: "guilt-trip",
    text: "You say you can't help this weekend. They answer: \"After everything I've done for you? I guess I'll just do it all alone, like always.\"",
    answer: "Acknowledge the feeling, keep your answer: \"I know it's a lot. I still can't this weekend. I could help on Tuesday.\"",
  },
  {
    tactic: "foot-in-door",
    text: "A classmate asks to copy one answer. Next day, the whole worksheet. The day after, they want you to write their essay.",
    answer: "Each new ask is a new decision. It's fine to say no now even if you said yes before.",
  },
  {
    tactic: "false-urgency",
    text: "A message says your account will be deleted in 10 minutes unless you send your password and a code right now.",
    answer: "Real services don't rush you for a password. Stop, don't reply, and check the account yourself through its real app or site.",
  },
  {
    tactic: "silent-treatment",
    text: "After you disagree with them, your partner stops speaking to you for three days, and only talks again once you apologise.",
    answer: "Silence used as punishment isn't a conversation. Say you're ready to talk when they are, without giving up your point to end it.",
  },
  {
    tactic: "triangulation",
    text: "In an argument, they say: \"Even Sam thinks you're being unreasonable. Everyone in the group agrees with me.\"",
    answer: "Keep it between the two of you: \"Let's talk about what you and I think. Sam can tell me himself.\"",
  },
  {
    tactic: "goalposts",
    text: "Your teammate said they'd stop complaining once you finished the slides. You finish them. Now they want a video too, or it doesn't count.",
    answer: "Point back to what was agreed. Write agreements down so the target stays where it was.",
  },
  {
    tactic: "isolation",
    text: "A new friend keeps saying your old friends are fake, gets upset when you see them, and wants you to only hang out with them.",
    answer: "People who care about you want you to have others too. Keep seeing the people who've been good to you.",
  },
  {
    tactic: "reciprocity",
    text: "A stranger at the station hands you a free bracelet, then says you have to give a donation for it because they gave you something.",
    answer: "A gift you didn't ask for doesn't create a debt. You can hand it back and walk on.",
  },
  {
    tactic: "bandwagon",
    text: "\"Come on, everyone in the server is buying the upgrade. You'll be the only one without it.\"",
    answer: "What everyone does isn't a reason. Ask yourself if you want it, at that price, if nobody were watching.",
  },
  {
    tactic: "darvo",
    text: "You tell someone they hurt you. They say it never happened, that you're attacking them, and that they're the real victim here.",
    answer: "Stay on the point: \"I'm not attacking you. I'm telling you what happened and how it felt.\" You don't have to win the argument to know what's true.",
  },
  {
    tactic: "hot-cold",
    text: "One week they text you all day and plan everything with you. The next they ignore you, then come back as if nothing happened.",
    answer: "Notice the pattern rather than chasing the good days. Steady people are steady; ask for what you need, plainly.",
  },
  {
    tactic: "fake-authority",
    text: "A caller says they're from \"Windows technical support\" and must log in to your PC right now to remove a virus.",
    answer: "Hang up. Real companies don't cold-call to fix your PC. Never let a caller install anything or take control.",
  },
  {
    tactic: "anchoring",
    text: "A seller asks 300 for a used game. When you hesitate, they say: \"Fine, for you, 120.\" It still costs more than a new copy.",
    answer: "Ignore the first number. Check what it's really worth before you decide what a fair price is.",
  },
  {
    tactic: "flattery",
    text: "\"You're honestly the smartest person I know, and so generous... so could you lend me your account for the weekend?\"",
    answer: "Enjoy the compliment, judge the request on its own: \"Thanks! But I don't share my account.\"",
  },
];

export const tactic = (id: string) => TACTICS.find((t) => t.id === id)!;
