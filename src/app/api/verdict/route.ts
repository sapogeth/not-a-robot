import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { PASS_THRESHOLD, buildTextQuestions, classify, contentScoreOf, textDims, type ContentDims, type EvalAnswers } from "@/lib/scoring";
import { clientIp, rateLimit } from "@/lib/server/guard";
import { saveShare } from "@/lib/server/share";
import { complete, evaluateText, synthesize } from "@/lib/server/speko";
import { GAME_TTL_MS, verify, type GameToken, type ScanToken } from "@/lib/server/tokens";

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

  // Three independent reviewers read the transcript in parallel: a pinned LLM, Speko's auto-routed
  // LLM, and TypeSafe Jev. The content score is the mean of whoever answered, so one model's
  // extremes (or one outage) can't decide the result.
  const pinned = process.env.JUDGE_MODEL === undefined ? "openai:gpt-5.4-mini" : process.env.JUDGE_MODEL.trim();
  const judgeCall = (model?: string) => complete({ system: JUDGE_SYSTEM, user: transcriptText, maxTokens: 1200, temperature: 0.5, model });
  const [pinnedRes, autoRes, jevRes] = await Promise.allSettled([
    pinned ? judgeCall(pinned) : Promise.reject(new Error("pinned judge disabled")),
    judgeCall(),
    evaluateText({
      state: { game: "A comedy voice game: an officer interviews a subject. Judge only the subject's answers.", transcript: transcriptText.split("\n") },
      questions: buildTextQuestions(),
      idempotencyKey: `${game.gid}-text-${randomUUID()}`,
    }),
  ]);

  const dims: Array<{ source: string; d: ContentDims }> = [];
  let judge: Judge | null = null;
  let llm: { provider?: string; model?: string } = {};
  for (const r of [pinnedRes, autoRes]) {
    if (r.status !== "fulfilled") continue;
    const j = parseJudge(r.value.text);
    if (!j) {
      console.error(JSON.stringify({ evt: "judge_unparsed", gid: game.gid, model: r.value.model, head: r.value.text.slice(0, 200) }));
      continue;
    }
    dims.push({ source: r.value.model ?? "llm", d: { specificity: j.specificity, personality: j.personality, ai_speak: j.ai_speak } });
    if (!judge) {
      judge = j;
      llm = { provider: r.value.provider, model: r.value.model };
    }
  }
  if (jevRes.status === "fulfilled") {
    const d = textDims(jevRes.value.answers as EvalAnswers);
    if (d) dims.push({ source: jevRes.value.model ?? "jev", d });
  } else {
    console.error(JSON.stringify({ evt: "jev_error", gid: game.gid, message: (jevRes.reason as Error).message }));
  }
  // The same model can answer both LLM calls when Speko auto-routes to the pinned one; count it once.
  const seen = new Set<string>();
  const reviewers = dims.filter((x) => (seen.has(x.source) ? false : (seen.add(x.source), true)));
  const mean = (f: (d: ContentDims) => number) => reviewers.reduce((a, x) => a + f(x.d), 0) / reviewers.length;
  const avg: ContentDims | null = reviewers.length
    ? { specificity: mean((d) => d.specificity), personality: mean((d) => d.personality), ai_speak: mean((d) => d.ai_speak) }
    : null;
  const contentScore = avg ? contentScoreOf(avg) : null;
  const contentSources = reviewers.map((x) => x.source);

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

  const shareId = await saveShare(score, line, judge?.quote || undefined);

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
    JSON.stringify({ evt: "verdict", gid: game.gid, sid: game.sid, score, passed, audioScore, contentScore, scans: scanList.length, llm, reviewers: reviewers.map((x) => ({ m: x.source, ...x.d })) }),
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
      aiSpeak: avg ? Math.round(avg.ai_speak) : null,
      contentSources,
      checksScanned: scanList.length,
    },
    perCheck,
    audio,
    shareId,
  });
}
