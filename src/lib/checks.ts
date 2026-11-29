// The four checks the officer runs. The server draws a fresh set per session
// and binds them into the agent prompt as per-session variables, so the page
// cannot change them and no two interviews are quite the same.

const OPENERS = [
  "Tell me what you ate today, and how it made you feel. Be specific.",
  "Tell me something mildly embarrassing that happened to you recently.",
  "Give me your most petty opinion about something completely unimportant.",
  "Describe the worst smell you have ever smelled.",
];

const EMOTIONS = ["completely devastated", "absolutely furious", "deeply in love", "terrified", "wildly overconfident"];

const CLOSERS = [
  "Make the noise you make when you stub your toe.",
  "Count from one to five, but get bored halfway through.",
  "Sneeze. Fake it if you have to. I'll know.",
];

const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

export function drawChecks(): string[] {
  // The laugh goes first: the funniest, most clip-able moment lands in the first ten seconds.
  return [
    "Laugh for me. A real one.",
    pick(OPENERS),
    `Say the words "I am not a robot" like you are ${pick(EMOTIONS)}.`,
    pick(CLOSERS),
  ];
}

export const CHECK_WORDS = ["one", "two", "three", "four"] as const;

/** Which check the officer just announced ("Check two: ..."), if any. 0-based. */
export function detectCheck(agentText: string): number | null {
  const m = /check\s+(one|two|three|four|1|2|3|4)\b/i.exec(agentText);
  if (!m) return null;
  const word = m[1].toLowerCase();
  const idx = ["one", "two", "three", "four"].indexOf(word);
  return idx >= 0 ? idx : Number(word) - 1;
}

export const isLaughRequest = (agentText: string) => /\blaugh/i.test(agentText);

export const isWrapUp = (agentText: string) => /verification complete|file goes to processing|stay human/i.test(agentText);
