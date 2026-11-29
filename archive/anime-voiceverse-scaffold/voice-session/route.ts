import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSpekoAgentId } from "@/lib/server-characters";

export const runtime = "nodejs";

const requestSchema = z.object({
  characterId: z.enum(["kakashi", "naruto", "sasuke"]),
  timeline: z.string().trim().min(1).max(80),
  mode: z.enum(["canon", "what-if"]),
  language: z.enum(["en", "ja"]),
});

export async function POST(request: NextRequest) {
  const apiKey = process.env.SPEKO_API_KEY;
  const baseUrl = (process.env.SPEKO_API_BASE_URL || "https://api.speko.dev").replace(/\/$/, "");

  if (!apiKey) {
    return NextResponse.json(
      { error: "Speko is not configured yet. Add SPEKO_API_KEY to .env.local." },
      { status: 503 },
    );
  }

  let body: z.infer<typeof requestSchema>;
  try {
    body = requestSchema.parse(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid voice-session request." }, { status: 400 });
  }

  const agentId = getSpekoAgentId(body.characterId);
  if (!agentId) {
    return NextResponse.json(
      { error: `No Speko agent is configured for ${body.characterId}. Add its agent ID to .env.local.` },
      { status: 503 },
    );
  }

  // These variables must match the placeholders in the managed agent's prompt.
  // Character-specific canon knowledge and TTS voice live on the Speko agent.
  const variables = {
    character_name: body.characterId === "kakashi" ? "Kakashi Hatake" : body.characterId === "naruto" ? "Naruto Uzumaki" : "Sasuke Uchiha",
    anime_title: "Naruto",
    timeline: body.timeline,
    conversation_mode: body.mode === "canon" ? "Canon" : "What If",
    conversation_language: body.language === "ja" ? "Japanese" : "English",
  };

  let upstream: Response;
  try {
    upstream = await fetch(`${baseUrl}/v1/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        mode: "cascade",
        agentId,
        intent: { language: body.language, optimizeFor: "quality" },
        variables,
      }),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "Could not reach Speko. Check the server connection and try again." }, { status: 502 });
  }

  const payload: unknown = await upstream.json().catch(() => null);
  if (!upstream.ok) {
    const detail = typeof payload === "object" && payload !== null && "error" in payload
      ? String((payload as { error: unknown }).error)
      : "Speko could not create a voice session.";
    return NextResponse.json({ error: detail }, { status: upstream.status });
  }

  if (typeof payload !== "object" || payload === null) {
    return NextResponse.json({ error: "Speko returned an invalid session response." }, { status: 502 });
  }

  const session = payload as Record<string, unknown>;
  if (typeof session.transportToken !== "string" || typeof session.transportUrl !== "string") {
    return NextResponse.json({ error: "Speko did not return browser transport credentials." }, { status: 502 });
  }

  // Only browser-safe, short-lived media credentials are returned.
  return NextResponse.json({
    transport: session.transport,
    transportToken: session.transportToken,
    transportUrl: session.transportUrl,
  });
}
