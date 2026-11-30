import "server-only";

// Thin server-side wrappers over the Speko REST surfaces this app uses.
// The API key never leaves this module; route handlers only see results.

const API_BASE = (process.env.SPEKO_API_BASE_URL || "https://api.speko.dev").replace(/\/$/, "");
const ROUTER_BASE = (process.env.SPEKO_ROUTER_BASE_URL || "https://router.speko.dev").replace(/\/$/, "");

export class SpekoError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

function apiKey(): string {
  const key = process.env.SPEKO_API_KEY?.trim();
  if (!key) throw new SpekoError("SPEKO_API_KEY is not configured on the server.", 503, "NOT_CONFIGURED");
  return key;
}

function routerKey(): string {
  return process.env.SPEKO_ROUTER_API_KEY?.trim() || apiKey();
}

async function readError(res: Response): Promise<SpekoError> {
  const body: unknown = await res.json().catch(() => null);
  let message = `Speko request failed (${res.status}).`;
  let code: string | undefined;
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const err = b.error;
    if (typeof err === "string") message = err;
    else if (err && typeof err === "object") {
      const e = err as Record<string, unknown>;
      if (typeof e.message === "string") message = e.message;
      if (typeof e.code === "string") code = e.code;
    }
    if (typeof b.code === "string") code = b.code;
  }
  return new SpekoError(message, res.status, code);
}

export type CascadeSession = {
  sessionId?: string;
  transport?: "livekit" | "daily";
  transportToken: string;
  transportUrl: string;
};

export async function createCascadeSession(input: {
  agentId: string;
  variables: Record<string, string>;
  metadata: Record<string, string>;
  maxDurationSeconds: number;
}): Promise<CascadeSession> {
  const res = await fetch(`${API_BASE}/v1/sessions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      mode: "cascade",
      agentId: input.agentId,
      variables: input.variables,
      metadata: input.metadata,
      maxDurationSeconds: input.maxDurationSeconds,
      ttlSeconds: 120,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw await readError(res);
  const s = (await res.json()) as Record<string, unknown>;
  const transportToken = (s.transportToken ?? s.conversationToken) as string | undefined;
  const transportUrl = (s.transportUrl ?? s.livekitUrl) as string | undefined;
  if (!transportToken || !transportUrl) {
    throw new SpekoError("Speko did not return browser transport credentials.", 502);
  }
  return {
    sessionId: typeof s.sessionId === "string" ? s.sessionId : undefined,
    transport: s.transport === "daily" ? "daily" : "livekit",
    transportToken,
    transportUrl,
  };
}

/** Router audio evaluation (Gemini Decision 1): calibrated answers about HOW a clip sounds. */
export async function evaluateClip(input: {
  wav: Blob;
  state: string;
  questions: Record<string, unknown>;
  idempotencyKey: string;
}): Promise<{ answers: Record<string, unknown>; model?: string; latencyMs: number }> {
  const form = new FormData();
  const request = {
    routing: { mode: "explicit", provider: "gemini", model: "gemini-decision-1" },
    state: input.state,
    questions: input.questions,
  };
  // Part order is load-bearing: request first, then audio.
  form.append("request", new Blob([JSON.stringify(request)], { type: "application/json" }), "request.json");
  form.append("audio", input.wav, "answer.wav");
  const started = Date.now();
  const res = await fetch(`${ROUTER_BASE}/v1/evaluations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${routerKey()}`, "Idempotency-Key": input.idempotencyKey },
    body: form,
    cache: "no-store",
  });
  if (!res.ok) throw await readError(res);
  const body = (await res.json()) as { answers?: Record<string, unknown>; model?: string };
  return { answers: body.answers ?? {}, model: body.model, latencyMs: Date.now() - started };
}

/** Routed single-turn LLM completion with failover. */
export async function complete(input: {
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  /** Pin one model, e.g. "openai:gpt-5.4-mini". Omit to let Speko route. */
  model?: string;
}): Promise<{ text: string; provider?: string; model?: string }> {
  const res = await fetch(`${API_BASE}/v1/complete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemPrompt: input.system,
      messages: [{ role: "user", content: input.user }],
      intent: { language: "en", optimizeFor: "latency" },
      temperature: input.temperature ?? 0.7,
      maxTokens: input.maxTokens ?? 400,
      reasoningEffort: "none",
      ...(input.model ? { constraints: { allowedProviders: { llm: [input.model] } } } : {}),
    }),
    cache: "no-store",
  });
  if (!res.ok) throw await readError(res);
  return parseCompletion(await res.text());
}

/**
 * /v1/complete answers as server-sent events (meta, delta…, done) even though
 * the one-shot docs show plain JSON. Accept both.
 */
export function parseCompletion(raw: string): { text: string; provider?: string; model?: string } {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    const body = JSON.parse(trimmed) as { text?: string; provider?: string; model?: string };
    return { text: body.text ?? "", provider: body.provider, model: body.model };
  }
  let text = "";
  let done: { text?: string; provider?: string; model?: string } | null = null;
  let meta: { provider?: string; model?: string } = {};
  for (const block of trimmed.split(/\n\n+/)) {
    const event = /^event:\s*(.+)$/m.exec(block)?.[1]?.trim();
    const data = block
      .split("\n")
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trim())
      .join("\n");
    if (!data) continue;
    try {
      const payload = JSON.parse(data);
      if (event === "delta" && typeof payload.text === "string") text += payload.text;
      else if (event === "meta") meta = payload;
      else if (event === "done") done = payload;
      else if (event === "error") throw new SpekoError(payload.message || "completion failed", 502, payload.code);
    } catch (e) {
      if (e instanceof SpekoError) throw e;
    }
  }
  return {
    text: done?.text ?? text,
    provider: done?.provider ?? meta.provider,
    model: done?.model ?? meta.model,
  };
}

/** Routed TTS in the officer's own voice. Returns browser-playable audio. */
export async function synthesize(text: string): Promise<{ audio: Buffer; mime: string; provider?: string }> {
  const voice = process.env.SPEKO_VOICE_ID?.trim() || undefined;
  const vendor = process.env.SPEKO_VOICE_VENDOR?.trim() || undefined;
  const res = await fetch(`${API_BASE}/v1/synthesize`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      intent: { language: "en-US", optimizeFor: "latency" },
      ...(voice ? { voice } : {}),
      ...(vendor ? { constraints: { allowedProviders: { tts: [vendor] } } } : {}),
    }),
    cache: "no-store",
  });
  if (!res.ok) throw await readError(res);
  const contentType = res.headers.get("content-type") || "application/octet-stream";
  const raw = Buffer.from(await res.arrayBuffer());
  const provider = res.headers.get("x-speko-provider") || undefined;
  // Some providers return raw PCM (e.g. audio/pcm;rate=24000). Wrap it so <audio> can play it.
  if (contentType.startsWith("audio/pcm") || contentType.includes("l16")) {
    const rate = Number(/rate=(\d+)/.exec(contentType)?.[1] || 24000);
    return { audio: pcm16ToWav(raw, rate), mime: "audio/wav", provider };
  }
  return { audio: raw, mime: contentType.split(";")[0], provider };
}

function pcm16ToWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** Router text evaluation (TypeSafe Jev): calibrated answers about a transcript. */
export async function evaluateText(input: {
  state: unknown;
  questions: Record<string, unknown>;
  idempotencyKey: string;
}): Promise<{ answers: Record<string, unknown>; model?: string; latencyMs: number }> {
  const started = Date.now();
  const res = await fetch(`${ROUTER_BASE}/v1/evaluations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${routerKey()}`, "Idempotency-Key": input.idempotencyKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      routing: { mode: "explicit", provider: "typesafe", model: "jev-1.13.0" },
      state: input.state,
      questions: input.questions,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw await readError(res);
  const body = (await res.json()) as { answers?: Record<string, unknown>; model?: string };
  return { answers: body.answers ?? {}, model: body.model, latencyMs: Date.now() - started };
}
