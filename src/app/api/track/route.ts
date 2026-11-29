import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, rateLimit } from "@/lib/server/guard";

export const runtime = "nodejs";

// First-party event sink. Every event is one JSON log line (queryable in the
// host's log drain). If POSTHOG_KEY is set, events are forwarded to PostHog too.

const ALLOWED = new Set([
  "page_view",
  "checkbox_clicked",
  "mic_denied",
  "session_started",
  "first_officer_audio",
  "scan_completed",
  "scan_failed",
  "scanner_fed",
  "session_ended",
  "verdict_shown",
  "verdict_audio_played",
  "share_clicked",
  "retake_clicked",
  "share_page_view",
  "error",
]);

const schema = z.object({
  event: z.string().max(40),
  anonId: z.string().max(64),
  props: z.record(z.union([z.string().max(300), z.number(), z.boolean(), z.null()])).optional(),
});

export async function POST(req: NextRequest) {
  const limit = rateLimit(`track:${clientIp(req)}`, 300, 60 * 60 * 1000);
  if (!limit.ok) return new NextResponse(null, { status: 204 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !ALLOWED.has(parsed.data.event)) return new NextResponse(null, { status: 204 });
  const { event, anonId, props } = parsed.data;
  console.log(JSON.stringify({ evt: "track", event, anonId, ...props, ts: new Date().toISOString() }));

  const key = process.env.POSTHOG_KEY?.trim();
  if (key) {
    const host = (process.env.POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/$/, "");
    await fetch(`${host}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: key, event, distinct_id: anonId, properties: { ...props, $process_person_profile: false } }),
    }).catch(() => undefined);
  }
  return new NextResponse(null, { status: 204 });
}
