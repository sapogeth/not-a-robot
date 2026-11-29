import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { buildEvalQuestions, clipHumanity, extractSignals, scannerReport, type EvalAnswers } from "@/lib/scoring";
import { clientIp, rateLimit } from "@/lib/server/guard";
import { SpekoError, evaluateClip } from "@/lib/server/speko";
import { GAME_TTL_MS, sign, verify, type GameToken, type ScanToken } from "@/lib/server/tokens";

export const runtime = "nodejs";

const MAX_WAV_BYTES = 2 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const limit = rateLimit(`scan:${clientIp(req)}`, 40, 60 * 60 * 1000);
  if (!limit.ok) return NextResponse.json({ error: "Scanner overheated. Slow down." }, { status: 429 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const game = verify<GameToken>(form.get("gameToken"));
  if (!game || game.k !== "game" || Date.now() - game.iat > GAME_TTL_MS) {
    return NextResponse.json({ error: "This verification is invalid or has expired." }, { status: 401 });
  }

  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size < 2000 || audio.size > MAX_WAV_BYTES) {
    return NextResponse.json({ error: "Clip missing or the wrong size." }, { status: 400 });
  }
  const check = Math.max(0, Math.min(3, Number(form.get("check") ?? 0) || 0));
  const officerLine = String(form.get("officerLine") ?? "").slice(0, 400);
  const answerText = String(form.get("answerText") ?? "").slice(0, 600);
  // Decided from the server-drawn (signed) check list, not from page-supplied text.
  const laughRequested = /\blaugh/i.test(game.checks[check] ?? "");

  const state =
    `A comedic voice game: an officer interviews the speaker to decide whether they are human. ` +
    `The officer just said: "${officerLine || game.checks[check]}". ` +
    `This clip is the speaker's reply` +
    (answerText ? ` (speech-to-text heard: "${answerText}").` : ".");

  try {
    const result = await evaluateClip({
      wav: audio,
      state,
      questions: buildEvalQuestions(),
      idempotencyKey: `${game.gid}-${check}-${randomUUID()}`,
    });
    const signals = extractSignals(result.answers as EvalAnswers);
    const humanity = clipHumanity(signals, laughRequested);
    const report = scannerReport(signals, laughRequested, humanity);
    const token: ScanToken = {
      k: "scan",
      gid: game.gid,
      check,
      humanity,
      laugh: laughRequested,
      signals: {
        scripted: signals.scripted,
        expressiveness: signals.expressiveness,
        complied: signals.complied,
        laughGenuine: signals.laughGenuine,
        tone: signals.tone,
      },
    };
    console.log(JSON.stringify({ evt: "scan", gid: game.gid, check, humanity, laugh: laughRequested, ms: result.latencyMs, bytes: audio.size, sig: { scr: +signals.scripted.toFixed(2), exp: +signals.expressiveness.toFixed(2), comp: +signals.complied.toFixed(2), hes: +signals.hesitation.toFixed(2), ld: +signals.laughDetected.toFixed(2), lg: signals.laughGenuine === null ? null : +signals.laughGenuine.toFixed(2), tone: signals.tone } }));
    return NextResponse.json({ check, humanity, signals, report, laughRequested, scanToken: sign(token), latencyMs: result.latencyMs });
  } catch (err) {
    const status = err instanceof SpekoError ? err.status : 502;
    console.error(JSON.stringify({ evt: "scan_error", gid: game.gid, status, message: (err as Error).message }));
    return NextResponse.json({ error: "Scan inconclusive.", report: "[SCANNER] Scan inconclusive." }, { status: 502 });
  }
}
