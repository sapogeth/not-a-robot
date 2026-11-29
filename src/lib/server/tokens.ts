import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

// Stateless, tamper-evident tokens. The game runs on serverless functions with
// no database, so every piece of state that matters for the verdict travels
// with the browser but is signed by the server.

function secret(): Buffer {
  const explicit = process.env.TOKEN_SIGNING_SECRET?.trim();
  if (explicit) return Buffer.from(explicit);
  const key = process.env.SPEKO_API_KEY?.trim();
  if (!key) throw new Error("No signing secret available.");
  // Derived, never equal to the API key itself.
  return createHash("sha256").update(`not-a-robot:${key}`).digest();
}

const b64url = (buf: Buffer) => buf.toString("base64url");

export function sign<T extends object>(payload: T): string {
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const mac = b64url(createHmac("sha256", secret()).update(body).digest());
  return `${body}.${mac}`;
}

export function verify<T>(token: unknown): T | null {
  if (typeof token !== "string" || token.length > 8000) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", secret()).update(body).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export type GameToken = {
  k: "game";
  gid: string; // our game id
  sid?: string; // Speko session id
  iat: number;
  checks: string[];
};

export type ScanToken = {
  k: "scan";
  gid: string;
  check: number;
  humanity: number;
  laugh: boolean;
  signals: {
    synthetic: number;
    scripted: number;
    expressiveness: number;
    complied: number;
    laughGenuine: number | null;
    tone: string;
  };
};

export type ShareToken = {
  k: "share";
  gid: string;
  score: number;
  passed: boolean;
  label: string;
  line: string;
  quote?: string;
  at: number;
};

export const GAME_TTL_MS = 15 * 60 * 1000;
