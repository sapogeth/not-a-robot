import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PASS_THRESHOLD, classify } from "@/lib/scoring";
import { sign } from "@/lib/server/tokens";

// Share links. Two modes, chosen automatically:
//  1. Redis configured (Vercel Marketplace "Upstash Redis" sets KV_REST_API_*):
//     the result is stored and the link is /v/<7 chars>.
//  2. Otherwise: a compact, signed, stateless token (~200 chars) with everything inside.
// Label and pass/fail are derived from the score, so they are never stored.

export type SharedResult = {
  score: number;
  passed: boolean;
  label: string;
  line: string;
  quote?: string;
};

const redisUrl = () => (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, "");
const redisToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const redisOn = () => Boolean(redisUrl() && redisToken());

async function redis(command: string[]): Promise<unknown> {
  const res = await fetch(redisUrl(), {
    method: "POST",
    headers: { Authorization: `Bearer ${redisToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  return ((await res.json()) as { result: unknown }).result;
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function shortId(len = 7) {
  const bytes = randomBytes(len);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

function build(score: number, line: string, quote?: string): SharedResult {
  return { score, passed: score >= PASS_THRESHOLD, label: classify(score).label, line, quote };
}

const macOf = (body: string) =>
  createHmac("sha256", sign({ k: "share-mac" }) /* secret-derived key */)
    .update(body)
    .digest()
    .subarray(0, 9)
    .toString("base64url");

function compactToken(score: number, line: string, quote?: string): string {
  // Keep the stateless link short: shorter note, quote only if there is room.
  const l = line.slice(0, 110);
  const q = quote && l.length + quote.length < 150 ? quote.slice(0, 60) : "";
  const body = Buffer.from(JSON.stringify(q ? [score, l, q] : [score, l])).toString("base64url");
  return `${body}.${macOf(body)}`;
}

export async function saveShare(score: number, line: string, quote?: string): Promise<string> {
  if (redisOn()) {
    try {
      const id = shortId();
      await redis(["SET", `share:${id}`, JSON.stringify([score, line, quote ?? ""]), "EX", String(60 * 60 * 24 * 90), "NX"]);
      return id;
    } catch {
      /* fall back to the stateless token */
    }
  }
  return compactToken(score, line, quote);
}

export async function loadShare(idOrToken: string): Promise<SharedResult | null> {
  const value = decodeURIComponent(idOrToken);
  if (value.includes(".")) {
    const [body, mac] = value.split(".");
    if (!body || !mac) return null;
    const expected = Buffer.from(macOf(body));
    const given = Buffer.from(mac);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    try {
      const [score, line, quote] = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as [number, string, string?];
      if (typeof score !== "number" || typeof line !== "string") return null;
      return build(Math.max(0, Math.min(100, Math.round(score))), line.slice(0, 220), quote || undefined);
    } catch {
      return null;
    }
  }
  if (!redisOn() || !/^[A-Za-z0-9]{5,12}$/.test(value)) return null;
  try {
    const raw = await redis(["GET", `share:${value}`]);
    if (typeof raw !== "string") return null;
    const [score, line, quote] = JSON.parse(raw) as [number, string, string?];
    return build(score, line, quote || undefined);
  } catch {
    return null;
  }
}
