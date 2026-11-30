// Shared between server and browser: the questions we ask Speko's audio
// evaluator about every answer, and the deterministic formula that turns the
// calibrated probabilities into a "humanity" number. No model invents the score.

export type NoulAnswer = { type: "noul"; noul: number };
export type ChoiceAnswer = {
  type: "choice";
  choice: string;
  probabilities: Record<string, number>;
  confidence?: number;
};
export type ScoreAnswer = {
  type: "score";
  score: number;
  probabilities: Record<string, number>;
  confidence?: number;
  legend?: Record<string, string>;
};
export type EvalAnswers = Record<string, NoulAnswer | ChoiceAnswer | ScoreAnswer>;

export const EXPRESSIVENESS_LEVELS = [
  "flat, monotone, no emotion",
  "slightly expressive",
  "clearly expressive",
  "very animated, big emotion",
];

export const LAUGH_OPTIONS: Record<string, string | null> = {
  "no laugh": "the clip contains no laughter",
  "genuine laugh": "spontaneous, involuntary, natural-sounding laughter",
  "forced laugh": "deliberate, performed, fake-sounding laughter",
  other: "laugh-like sound that fits neither",
};

export const TONE_OPTIONS: Record<string, string | null> = {
  amused: null,
  angry: null,
  bored: null,
  calm: null,
  devastated: "deeply sad, grief-stricken",
  enthusiastic: null,
  nervous: null,
  "in love": "tender, romantic, adoring",
  terrified: "scared, panicked",
  overconfident: "cocky, boastful, smug",
  other: "none of these fit",
};

/** The question set sent with every clip (one request, billed once per clip). */
export function buildEvalQuestions() {
  return {
    scripted: {
      type: "noul",
      instructions:
        "Does the speaker sound like they are reading text aloud or reciting something rehearsed, rather than speaking spontaneously?",
    },
    hesitation: {
      type: "noul",
      instructions:
        "Does the speaker hesitate, pause to think, use filler sounds (um, uh, like) or correct themselves?",
    },
    complied: {
      type: "noul",
      instructions:
        "Given the officer's request described in the context, did the speaker actually do what was asked (for example: laugh when asked to laugh, sound furious when asked to sound furious, make a noise when asked for a noise)?",
    },
    expressiveness: {
      type: "score",
      instructions: "How emotionally expressive is the speaker's voice?",
      criteria: EXPRESSIVENESS_LEVELS,
    },
    laugh: {
      type: "choice",
      instructions: "Does the clip contain laughter, and if so, what kind?",
      criteria: LAUGH_OPTIONS,
    },
    tone: {
      type: "choice",
      instructions: "What is the dominant emotional tone of the speaker's voice?",
      criteria: TONE_OPTIONS,
    },
  } as const;
}

export type ClipSignals = {
  scripted: number; // P(reading / rehearsed)
  hesitation: number; // P(natural disfluency)
  complied: number; // P(did what the officer asked)
  expressiveness: number; // 0..1
  laugh: string; // most likely laugh class
  laughDetected: number; // P(any laughter in the clip)
  laughGenuine: number | null; // P(genuine | some laugh), null when no laugh
  tone: string;
  toneConfidence: number;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

export function extractSignals(answers: EvalAnswers): ClipSignals {
  const noul = (key: string) => {
    const a = answers[key];
    return a && a.type === "noul" ? clamp01(a.noul) : 0.5;
  };
  const expr = answers.expressiveness;
  const expressiveness =
    expr && expr.type === "score" ? clamp01(expr.score / (EXPRESSIVENESS_LEVELS.length - 1)) : 0.5;
  const laughAnswer = answers.laugh;
  let laugh = "no laugh";
  let laughGenuine: number | null = null;
  let laughDetected = 0;
  if (laughAnswer && laughAnswer.type === "choice") {
    laugh = laughAnswer.choice;
    laughDetected = clamp01(1 - (laughAnswer.probabilities["no laugh"] ?? 1));
    const g = laughAnswer.probabilities["genuine laugh"] ?? 0;
    const f = laughAnswer.probabilities["forced laugh"] ?? 0;
    if (g + f > 0.35) laughGenuine = clamp01(g / (g + f));
  }
  const toneAnswer = answers.tone;
  const tone = toneAnswer && toneAnswer.type === "choice" ? toneAnswer.choice : "other";
  const toneConfidence =
    toneAnswer && toneAnswer.type === "choice" ? clamp01(toneAnswer.probabilities[tone] ?? 0) : 0;

  return {
    scripted: noul("scripted"),
    hesitation: noul("hesitation"),
    complied: noul("complied"),
    expressiveness,
    laugh,
    laughDetected,
    laughGenuine,
    tone,
    toneConfidence,
  };
}

/**
 * Entertainment score for one answer, 0..100. It rates delivery (spontaneous,
 * expressive, did the thing asked), not whether anyone is actually human.
 */
export function clipHumanity(s: ClipSignals, laughRequested: boolean): number {
  const parts: Array<[number, number]> = [
    [1 - s.scripted, 0.26],
    [s.expressiveness, 0.28],
    [s.complied, 0.26],
    [s.hesitation, 0.2],
  ];
  if (laughRequested) {
    // Everyone laughs on command, so any laugh is already a partial credit; a
    // genuine-sounding one earns the rest. Authenticity must not dominate.
    parts.push([0.5 * s.laughDetected + 0.5 * (s.laughGenuine ?? 0), 0.4]);
  }
  const total = parts.reduce((acc, [v, w]) => acc + v * w, 0);
  const weight = parts.reduce((acc, [, w]) => acc + w, 0);
  return calibrate((total / weight) * 100);
}

/**
 * Calibration curve. The evaluator's raw delivery scores for ordinary people
 * speaking normally cluster around 45-60; a score meant to be a game needs
 * ordinary people to land mid-to-high, with real room above and below.
 */
const CURVE: Array<[number, number]> = [
  [0, 0],
  [30, 12],
  [45, 45],
  [55, 68],
  [70, 88],
  [100, 100],
];
export function calibrate(raw: number): number {
  const x = Math.max(0, Math.min(100, raw));
  for (let i = 1; i < CURVE.length; i++) {
    const [x1, y1] = CURVE[i];
    const [x0, y0] = CURVE[i - 1];
    if (x <= x1) return Math.round(y0 + ((x - x0) / (x1 - x0)) * (y1 - y0));
  }
  return 100;
}

export const pct = (n: number) => `${Math.round(clamp01(n) * 100)}%`;

/** The line the browser feeds back to the officer as a typed turn. */
export function scannerReport(s: ClipSignals, laughRequested: boolean, humanity: number): string {
  const bits: string[] = [];
  if (laughRequested || s.laughGenuine !== null) {
    if (s.laughGenuine === null) bits.push("no laughter detected");
    else bits.push(`laugh authenticity ${pct(s.laughGenuine)} (${pct(1 - s.laughGenuine)} forced)`);
  }
  bits.push(`emotional tone: ${s.tone} (${pct(s.toneConfidence)})`);
  bits.push(`expressiveness ${pct(s.expressiveness)}`);
  bits.push(`sounds scripted ${pct(s.scripted)}`);
  bits.push(`did what was asked ${pct(s.complied)}`);
  return `[SCANNER] Answer humanity ${humanity}/100. ${bits.join("; ")}.`;
}

// Intentionally fictional classifications.
export const VERDICT_CLASSES = [
  { id: "suspiciously-human", label: "Suspiciously Human", min: 85 },
  { id: "human-pending-review", label: "Human, Pending Review", min: 65 },
  { id: "humanity-questionable", label: "Humanity Questionable", min: 40 },
  { id: "please-explain", label: "Please Explain Yourself", min: 0 },
] as const;

export const PASS_THRESHOLD = 65;

export function classify(score: number) {
  return VERDICT_CLASSES.find((c) => score >= c.min) ?? VERDICT_CLASSES[VERDICT_CLASSES.length - 1];
}

/** Questions for the text evaluator (TypeSafe Jev), asked about the transcript. */
export function buildTextQuestions() {
  return {
    specific: {
      type: "noul",
      instructions: "Does the subject give concrete, oddly specific personal details rather than vague, generic statements?",
    },
    chatbot: {
      type: "noul",
      instructions: "Does the subject sound like a chatbot or a corporate LinkedIn post (hedging, buzzwords, over-polished, balanced both-sides takes)?",
    },
    funny: {
      type: "score",
      instructions: "How much humor, personality and distinct point of view do the subject's answers have?",
      criteria: ["bland", "mildly amusing", "funny", "very funny"],
    },
  } as const;
}

export type ContentDims = { specificity: number; personality: number; ai_speak: number };

export function textDims(answers: EvalAnswers): ContentDims | null {
  const sp = answers.specific;
  const bot = answers.chatbot;
  const fun = answers.funny;
  if (!sp || sp.type !== "noul" || !bot || bot.type !== "noul" || !fun || fun.type !== "score") return null;
  return {
    specificity: Math.round(clamp01(sp.noul) * 100),
    ai_speak: Math.round(clamp01(bot.noul) * 100),
    personality: Math.round(clamp01(fun.score / 3) * 100),
  };
}

/** Content score from the three dimensions (same weights for every reviewer). */
export const contentScoreOf = (d: ContentDims) => Math.round(0.45 * d.specificity + 0.35 * d.personality + 0.2 * (100 - d.ai_speak));
