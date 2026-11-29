import "server-only";
import type { NextRequest } from "next/server";

// Budget and abuse guards for a public demo running on $50 of credit.
// In-memory counters are per serverless instance, so they are a speed bump,
// not a wall. The hard walls are: maxDurationSeconds on every session, the
// VOICE_DISABLED kill switch, and the org-level spend limit in the Speko dashboard.

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterS: number } {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    }
    return { ok: true, retryAfterS: 0 };
  }
  if (b.count >= limit) return { ok: false, retryAfterS: Math.ceil((b.resetAt - now) / 1000) };
  b.count += 1;
  return { ok: true, retryAfterS: 0 };
}

export function voiceDisabled(): boolean {
  return process.env.VOICE_DISABLED === "1" || process.env.VOICE_DISABLED === "true";
}

export const SESSION_MAX_SECONDS = Number(process.env.SESSION_MAX_SECONDS || 150);
export const SESSIONS_PER_IP_PER_HOUR = Number(process.env.SESSIONS_PER_IP_PER_HOUR || 4);
