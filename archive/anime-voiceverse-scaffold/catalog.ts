export type ConversationMode = "canon" | "what-if";
export type ConversationLanguage = "en" | "ja";

export type Character = {
  id: string;
  name: string;
  title: string;
  animeId: string;
  animeName: string;
  description: string;
  personality: string;
  accent: string;
  color: string;
  initials: string;
  timelineOptions: string[];
  availability: "prototype" | "coming-soon";
};

export const animeCatalog = [
  {
    id: "naruto",
    name: "Naruto",
    subtitle: "Shinobi · Hidden Leaf Village",
    description: "Explore the shinobi world and meet the people who shaped it.",
    gradient: "naruto",
  },
] as const;

// The first pass uses one universe and three character slots. Configure a
// corresponding managed Speko agent for each character before enabling it.
export const characters: Character[] = [
  {
    id: "kakashi",
    name: "Kakashi Hatake",
    title: "The Copy Ninja",
    animeId: "naruto",
    animeName: "Naruto",
    description: "Calm, observant and dryly humorous. He rarely reveals everything he is thinking.",
    personality: "Composed · Witty · Analytical",
    accent: "Voice configured in Speko",
    color: "kakashi",
    initials: "KH",
    timelineOptions: ["Part I — Team 7 and the Land of Waves", "Shippuden — before the Pain assault", "After the Pain assault", "Fourth Great Ninja War", "Post-war — Sixth Hokage"],
    availability: "prototype",
  },
  {
    id: "naruto",
    name: "Naruto Uzumaki",
    title: "The Seventh Hokage",
    animeId: "naruto",
    animeName: "Naruto",
    description: "Energetic, determined and compassionate, with an instinct to believe in people.",
    personality: "Energetic · Determined · Warm",
    accent: "Voice configured in Speko",
    color: "naruto",
    initials: "NU",
    timelineOptions: ["Part I — Team 7 and the Land of Waves", "Shippuden", "Fourth Great Ninja War", "Post-war"],
    availability: "prototype",
  },
  {
    id: "sasuke",
    name: "Sasuke Uchiha",
    title: "The Last Uchiha",
    animeId: "naruto",
    animeName: "Naruto",
    description: "Reserved, sharp and introspective. Trust is earned, not given.",
    personality: "Reserved · Intense · Independent",
    accent: "Voice configured in Speko",
    color: "sasuke",
    initials: "SU",
    timelineOptions: ["Part I — Team 7 and the Land of Waves", "Shippuden", "Fourth Great Ninja War", "Post-war"],
    availability: "prototype",
  },
];

export const defaultCharacterId = "kakashi";
