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
    synthetic: {
      type: "noul",
      instructions:
        "Does this voice sound synthetic: AI-generated, text-to-speech or a voice clone, rather than a live human talking into a microphone?",
    },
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
  synthetic: number; // P(synthetic voice)
  scripted: number; // P(reading / rehearsed)
  hesitation: number; // P(natural disfluency)
  complied: number; // P(did what the officer asked)
  expressiveness: number; // 0..1
  laugh: string; // most likely laugh class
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
  if (laughAnswer && laughAnswer.type === "choice") {
    laugh = laughAnswer.choice;
    const g = laughAnswer.probabilities["genuine laugh"] ?? 0;
    const f = laughAnswer.probabilities["forced laugh"] ?? 0;
    if (g + f > 0.35) laughGenuine = clamp01(g / (g + f));
  }
  const toneAnswer = answers.tone;
  const tone = toneAnswer && toneAnswer.type === "choice" ? toneAnswer.choice : "other";
  const toneConfidence =
    toneAnswer && toneAnswer.type === "choice" ? clamp01(toneAnswer.probabilities[tone] ?? 0) : 0;

  return {
    synthetic: noul("synthetic"),
    scripted: noul("scripted"),
    hesitation: noul("hesitation"),
    complied: noul("complied"),
    expressiveness,
    laugh,
    laughGenuine,
    tone,
    toneConfidence,
  };
}

/**
 * Humanity of one answer, 0..100. Weights are deliberately strict: a live
 * human voice is necessary but not sufficient. You also have to sound
 * spontaneous, expressive and actually do the thing you were asked.
 */
export function clipHumanity(s: ClipSignals, laughRequested: boolean): number {
  const parts: Array<[number, number]> = [
    [1 - s.synthetic, 0.22],
    [1 - s.scripted, 0.2],
    [s.expressiveness, 0.24],
    [s.complied, 0.2],
    [s.hesitation, 0.14],
  ];
  if (laughRequested) {
    // On the laugh test, the authenticity of the laugh dominates.
    parts.push([s.laughGenuine ?? 0, 0.6]);
  }
  const total = parts.reduce((acc, [v, w]) => acc + v * w, 0);
  const weight = parts.reduce((acc, [, w]) => acc + w, 0);
  return Math.round((total / weight) * 100);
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
  bits.push(`synthetic-voice likelihood ${pct(s.synthetic)}`);
  bits.push(`did what was asked ${pct(s.complied)}`);
  return `[SCANNER] Answer humanity ${humanity}/100. ${bits.join("; ")}.`;
}

export const VERDICT_CLASSES = [
  { id: "certified-human", label: "Certified Human", min: 80 },
  { id: "probably-human", label: "Probably Human", min: 65 },
  { id: "suspiciously-polished", label: "Suspiciously Polished", min: 50 },
  { id: "customer-service-bot", label: "Customer Service Bot", min: 35 },
  { id: "npc", label: "Background NPC", min: 0 },
] as const;

export const PASS_THRESHOLD = 65;

export function classify(score: number) {
  return VERDICT_CLASSES.find((c) => score >= c.min) ?? VERDICT_CLASSES[VERDICT_CLASSES.length - 1];
}
