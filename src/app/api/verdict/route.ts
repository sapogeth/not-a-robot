import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { PASS_THRESHOLD, classify } from "@/lib/scoring";
import { clientIp, rateLimit } from "@/lib/server/guard";
import { complete, synthesize } from "@/lib/server/speko";
import { GAME_TTL_MS, sign, verify, type GameToken, type ScanToken, type ShareToken } from "@/lib/server/tokens";

export const runtime = "nodejs";
export const maxDuration = 30;

const bodySchema = z.object({
  gameToken: z.string(),
  scanTokens: z.array(z.string()).max(8),
  transcript: z
    .array(z.object({ role: z.enum(["officer", "subject"]), text: z.string().max(1200) }))
    .max(60),
});

const JUDGE_SYSTEM = `You grade one transcript from a comedy voice game called "I'm Not a Robot".
An officer from the "Department of Human Verification" gave a subject four checks. You judge only the CONTENT of the subject's answers. Their voice was scored separately.

Score each from 0 to 100. Calibrate generously: 50 is a normal, ordinary human answer; 75+ is vivid or funny; go below 25 only for empty, one-word, refused or obviously generic text.
- specificity: concrete, personal, oddly specific details (high) vs vague, generic statements (low).
- personality: humor, opinions, weirdness, spontaneity, a distinct point of view (high) vs bland (low).
- ai_speak: how much the answers sound like a chatbot or a corporate LinkedIn post: hedging, "as an AI", balanced both-sides takes, buzzwords, over-polished phrasing (high = very bot-like).

Then write two verdict lines in the officer's voice. The officer is deadpan, bureaucratic and dry. Each line is at most 24 words, refers to one real thing the subject actually said or did, and never insults appearance, identity, accent or any group. No profanity. Never invent numbers.
- line_pass: grudgingly approves them as human.
- line_fail: flags them as a probable bot.

Also pick the subject's single funniest or most human quote (max 14 words, verbatim from the transcript, or "" if none).

Reply with only JSON: {"specificity":0,"personality":0,"ai_speak":0,"line_pass":"","line_fail":"","quote":""}`;

type Judge = {
  specificity: number;
  personality: number;
  ai_speak: number;
  line_pass: string;
  line_fail: string;
  quote: string;
};

function parseJudge(text: string): Judge | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  const end = text.lastIndexOf("}");
  // Repair a reply that was cut off before its closing brace.
  const candidate = end > start ? text.slice(start, end + 1) : `${text.slice(start).replace(/,\s*$/, "")}}`;
  try {
    const j = JSON.parse(candidate) as Partial<Judge>;
    const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : d);
    const s = (v: unknown, max: number) =>
      typeof v === "string"
        ? v
            .replace(/https?:\/\/\S+|www\.\S+|\b\S+\.(com|net|org|io|ai|dev|xyz)\b\S*/gi, "")
            .replace(/[<>]/g, "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, max)
        : "";
    return {
      specificity: n(j.specificity, 50),
      personality: n(j.personality, 50),
      ai_speak: n(j.ai_speak, 50),
      line_pass: s(j.line_pass, 220),
      line_fail: s(j.line_fail, 220),
      quote: s(j.quote, 120),
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const limit = rateLimit(`verdict:${clientIp(req)}`, 12, 60 * 60 * 1000);
  if (!limit.ok) return NextResponse.json({ error: "Processing queue is full. Try later." }, { status: 429 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid verdict request." }, { status: 400 });
  const { gameToken, scanTokens, transcript } = parsed.data;

  const game = verify<GameToken>(gameToken);
  if (!game || game.k !== "game" || Date.now() - game.iat > GAME_TTL_MS) {
    return NextResponse.json({ error: "This verification is invalid or has expired. Start a new one." }, { status: 401 });
  }

  // Only scans signed for this game count, and only one per check.
  const scans = new Map<number, ScanToken>();
  for (const t of scanTokens) {
    const s = verify<ScanToken>(t);
    if (s && s.k === "scan" && s.gid === game.gid && !scans.has(s.check)) scans.set(s.check, s);
  }
  const scanList = [...scans.values()].sort((a, b) => a.check - b.check);

  const subjectWords = transcript.filter((t) => t.role === "subject").map((t) => t.text).join(" ").trim();
  if (!subjectWords && scanList.length === 0) {
    return NextResponse.json({ error: "Nothing to verify: no answers were recorded." }, { status: 422 });
  }

  const transcriptText = transcript
    .map((t) => `${t.role === "officer" ? "OFFICER" : "SUBJECT"}: ${t.text}`)
    .join("\n")
    .slice(0, 9000);

  let judge: Judge | null = null;
  let llm: { provider?: string; model?: string } = {};
  try {
    const out = await complete({ system: JUDGE_SYSTEM, user: transcriptText, maxTokens: 1200, temperature: 0.6 });
    judge = parseJudge(out.text);
    llm = { provider: out.provider, model: out.model };
    if (!judge) console.error(JSON.stringify({ evt: "judge_unparsed", gid: game.gid, llm, head: out.text.slice(0, 400) }));
  } catch (err) {
    console.error(JSON.stringify({ evt: "judge_error", gid: game.gid, message: (err as Error).message }));
  }

  const contentScore = judge
    ? Math.round(0.45 * judge.specificity + 0.35 * judge.personality + 0.2 * (100 - judge.ai_speak))
    : null;

  let audioScore: number | null = null;
  if (scanList.length) {
    const weighted = scanList.reduce(
      (acc, s) => {
        return { sum: acc.sum + s.humanity, w: acc.w + 1 };
      },
      { sum: 0, w: 0 },
    );
    audioScore = Math.round(weighted.sum / weighted.w);
  }

  const score =
    audioScore !== null && contentScore !== null
      ? Math.round(0.6 * audioScore + 0.4 * contentScore)
      : (audioScore ?? contentScore ?? 0);
  const passed = score >= PASS_THRESHOLD;
  const verdictClass = classify(score);
  const line =
    (passed ? judge?.line_pass : judge?.line_fail) ||
    (passed ? "Against my better judgment, you appear to be a person." : "Your answers have been forwarded to the bot registry.");

  const share: ShareToken = {
    k: "share",
    gid: game.gid,
    score,
    passed,
    label: verdictClass.label,
    line,
    quote: judge?.quote || undefined,
    at: Date.now(),
  };

  const spoken = `${passed ? "Verified human." : "Bot suspected."} Humanity score: ${score} percent. ${line}`;
  let audio: string | null = null;
  try {
    const tts = await synthesize(spoken);
    audio = `data:${tts.mime};base64,${tts.audio.toString("base64")}`;
  } catch (err) {
    console.error(JSON.stringify({ evt: "tts_error", gid: game.gid, message: (err as Error).message }));
  }

  const laughScan = scanList.find((s) => s.laugh);
  const perCheck = game.checks.map((text, i) => {
    const sc = scanList.find((x) => x.check === i);
    return { n: i + 1, text, score: sc ? sc.humanity : null, laugh: !!sc?.laugh };
  });
  console.log(
    JSON.stringify({ evt: "verdict", gid: game.gid, sid: game.sid, score, passed, audioScore, contentScore, scans: scanList.length, llm }),
  );

  return NextResponse.json({
    score,
    passed,
    label: verdictClass.label,
    classId: verdictClass.id,
    line,
    quote: judge?.quote || null,
    breakdown: {
      voice: audioScore,
      content: contentScore,
      laughAuthenticity: laughScan?.signals.laughGenuine ?? null,
      scripted: scanList.length ? scanList.reduce((a, s) => a + s.signals.scripted, 0) / scanList.length : null,
      expressiveness: scanList.length ? scanList.reduce((a, s) => a + s.signals.expressiveness, 0) / scanList.length : null,
      aiSpeak: judge?.ai_speak ?? null,
      checksScanned: scanList.length,
    },
    perCheck,
    audio,
    shareToken: sign(share),
  });
}
