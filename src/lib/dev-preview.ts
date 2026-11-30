// Development-only placeholder data for visual QA of the interview and verdict
// screens (?preview=interview|processing|verdict). Loaded only when
// NODE_ENV === "development"; the dynamic import is dead code in production.
import type { ConversationMessage } from "@spekoai/client";
import type { ClipSignals } from "@/lib/scoring";
import type { Scan, Verdict } from "@/components/not-a-robot";

export function devPreview() {
  const signals = (o: Partial<ClipSignals>): ClipSignals => ({
    scripted: 0.12,
    hesitation: 0.6,
    complied: 0.9,
    expressiveness: 0.55,
    laugh: "no laugh",
    laughDetected: 0,
    laughGenuine: null,
    tone: "amused",
    toneConfidence: 0.6,
    ...o,
  });
  const checks = [
    "Tell me what you ate today, and how it made you feel. Be specific.",
    "Laugh for me. A real one.",
    'Say the words "I am not a robot" like you are absolutely furious.',
    "Make the noise you make when you stub your toe.",
  ];
  const scans: Record<number, Scan> = {
    0: { check: 0, humanity: 71, signals: signals({}), report: "", laughRequested: false, scanToken: "" },
    1: {
      check: 1,
      humanity: 38,
      signals: signals({ laugh: "forced laugh", laughDetected: 0.9, laughGenuine: 0.19, tone: "nervous", scripted: 0.41 }),
      report: "",
      laughRequested: true,
      scanToken: "",
    },
  };
  const turns: ConversationMessage[] = [
    { source: "agent", text: "Check two: Laugh for me. A real one.", isFinal: true, segmentId: "a1" },
    { source: "user", text: "Ha. Ha ha. Haha.", isFinal: true, segmentId: "u1" },
    { source: "agent", text: "Scanning.", isFinal: true, segmentId: "a2" },
    { source: "agent", text: "Your laugh came back eighty-one percent forced. Check three: say I am not a robot like you are furious.", isFinal: true, segmentId: "a3" },
  ];
  const verdict: Verdict = {
    score: 47,
    passed: false,
    label: "Customer Service Bot",
    line: "Your laugh had the warmth of a hold message. Forwarding your file to the bot registry.",
    quote: "I had oatmeal and honestly it betrayed me",
    breakdown: { voice: 52, content: 41, laughAuthenticity: 0.19, scripted: 0.31, expressiveness: 0.48, aiSpeak: 62, contentSources: ["gpt-5.4-mini", "gemma-4-31b", "jev-1.13.0"], checksScanned: 4 },
    perCheck: checks.map((text, i) => ({ n: i + 1, text, score: [49, 49, 61, 54][i], laugh: i === 1 })),
    audio: null,
    shareId: "preview",
  };
  return { checks, scans, turns, verdict };
}

