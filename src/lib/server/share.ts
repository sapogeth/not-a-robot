import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PASS_THRESHOLD, classify } from "@/lib/scoring";
import { redis, redisOn } from "@/lib/server/redis";
import { sign } from "@/lib/server/tokens";

// Share links, shortest first:
//  1. Redis configured: the full result is stored; the link is /v/<7 chars> (about 30 chars total).
//  2. No Redis: a tiny signed token that carries only the score, /v/74-aB3xK9mQz1 (about 45 chars).
//     The personal note then isn't on the page (it still travels in the post text).

export type SharedResult = {
  score: number;
  passed: boolean;
  label: string;
  line: string;
  quote?: string;
  generic?: boolean; // true when the link carries only the score (no stored note)
};

const STOCK_PASS = "Against my better judgment, the subject appears to be a person.";
const STOCK_FAIL = "The subject's file has been forwarded to the bot registry.";

const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function randomId(len: number) {
  return Array.from(randomBytes(len), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

function build(score: number, line: string, quote?: string, generic = false): SharedResult {
  const passed = score >= PASS_THRESHOLD;
  return { score, passed, label: classify(score).label, line: line || (passed ? STOCK_PASS : STOCK_FAIL), quote, generic };
}

const macOf = (body: string) =>
  createHmac("sha256", sign({ k: "share-mac" }) /* secret-derived key */)
    .update(body)
    .digest("base64url")
    .replace(/[-_]/g, "x")
    .slice(0, 6);

/** "74-" + 4 random chars + 6 mac chars. The nonce makes every link unique for attribution. */
function scoreToken(score: number): string {
  const nonce = randomId(4);
  return `${score}-${nonce}${macOf(`${score}.${nonce}`)}`;
}

export async function saveShare(score: number, line: string, quote?: string): Promise<string> {
  if (redisOn()) {
    try {
      const id = randomId(7);
      await redis(["SET", `share:${id}`, JSON.stringify([score, line, quote ?? ""]), "EX", String(60 * 60 * 24 * 90), "NX"]);
      return id;
    } catch {
      /* fall back to the score-only token */
    }
  }
  return scoreToken(score);
}

export async function loadShare(idOrToken: string): Promise<SharedResult | null> {
  const value = decodeURIComponent(idOrToken);

  const t = /^(\d{1,3})-([A-Za-z0-9]{4})([A-Za-z0-9]{6})$/.exec(value);
  if (t) {
    const score = Number(t[1]);
    if (score > 100) return null;
    const expected = Buffer.from(macOf(`${score}.${t[2]}`));
    const given = Buffer.from(t[3]);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    return build(score, "", undefined, true);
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
