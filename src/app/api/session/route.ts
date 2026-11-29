import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CHECK_WORDS, drawChecks } from "@/lib/checks";
import { SESSION_MAX_SECONDS, SESSIONS_PER_IP_PER_HOUR, clientIp, rateLimit, takeDailySlot, voiceDisabled } from "@/lib/server/guard";
import { SpekoError, createCascadeSession } from "@/lib/server/speko";
import { sign, type GameToken } from "@/lib/server/tokens";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    ref: z.string().max(64).optional(),
    utmSource: z.string().max(64).optional(),
    utmMedium: z.string().max(64).optional(),
    utmCampaign: z.string().max(64).optional(),
  })
  .default({});

export async function POST(req: NextRequest) {
  if (voiceDisabled()) {
    return NextResponse.json(
      { error: "The Department is closed for the day (demo budget reached). Come back tomorrow.", code: "CLOSED" },
      { status: 503 },
    );
  }
  const agentId = process.env.SPEKO_AGENT_ID?.trim();
  if (!agentId) {
    return NextResponse.json({ error: "SPEKO_AGENT_ID is not configured. Run `npm run setup:agent`." }, { status: 503 });
  }

  const limit = rateLimit(`session:${clientIp(req)}`, SESSIONS_PER_IP_PER_HOUR, 60 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `Too many verification attempts. Try again in ${Math.ceil(limit.retryAfterS / 60)} min.`, code: "RATE_LIMITED" },
      { status: 429 },
    );
  }

  const slot = await takeDailySlot();
  if (!slot.ok) {
    console.log(JSON.stringify({ evt: "daily_cap_hit", used: slot.used }));
    return NextResponse.json(
      { error: "The Department has processed its daily quota of humans. Come back after midnight UTC.", code: "DAILY_CAP" },
      { status: 503 },
    );
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  const attribution = parsed.success ? parsed.data : {};

  const gid = randomUUID().slice(0, 12);
  const checks = drawChecks();
  const variables: Record<string, string> = { subject_id: gid.slice(0, 6).toUpperCase() };
  checks.forEach((c, i) => (variables[`check_${CHECK_WORDS[i]}`] = c));

  const metadata: Record<string, string> = { app: "not-a-robot", gid };
  if (attribution.ref) metadata.ref = attribution.ref;
  if (attribution.utmSource) metadata.utm_source = attribution.utmSource;
  if (attribution.utmMedium) metadata.utm_medium = attribution.utmMedium;
  if (attribution.utmCampaign) metadata.utm_campaign = attribution.utmCampaign;

  try {
    const session = await createCascadeSession({
      agentId,
      variables,
      metadata,
      maxDurationSeconds: SESSION_MAX_SECONDS,
    });
    const game: GameToken = { k: "game", gid, sid: session.sessionId, iat: Date.now(), checks };
    console.log(JSON.stringify({ evt: "session_minted", gid, sid: session.sessionId, ...metadata }));
    return NextResponse.json({
      transport: session.transport,
      transportToken: session.transportToken,
      transportUrl: session.transportUrl,
      gameToken: sign(game),
      gid,
      checks,
      maxSeconds: SESSION_MAX_SECONDS,
    });
  } catch (err) {
    const status = err instanceof SpekoError ? err.status : 502;
    const code = err instanceof SpekoError ? err.code : undefined;
    console.error(JSON.stringify({ evt: "session_error", status, code, message: (err as Error).message }));
    const friendly =
      status === 402
        ? "The Department ran out of budget for today. Come back tomorrow."
        : status === 429
          ? "Too many people are proving their humanity right now. Try again in a minute."
          : "Could not open a line to the Department. Try again.";
    return NextResponse.json({ error: friendly, code }, { status: status >= 400 && status < 600 ? status : 502 });
  }
}
