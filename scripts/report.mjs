#!/usr/bin/env node
// Pulls real usage numbers from Speko for the growth report: sessions started
// against the officer agent, their durations and attribution metadata, plus
// the org credit balance. Prints a summary and writes experiments/report-<ts>.json.
//   node scripts/report.mjs [--since 2026-12-01]

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  readFileSync(resolve(root, ".env.local"), "utf8")
    .split("\n")
    .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const KEY = env.SPEKO_API_KEY;
const AGENT = env.SPEKO_AGENT_ID;
const BASE = (env.SPEKO_API_BASE_URL || "https://api.speko.dev").replace(/\/$/, "");
const sinceArg = process.argv[process.argv.indexOf("--since") + 1];
const since = process.argv.includes("--since") ? new Date(sinceArg) : new Date(Date.now() - 7 * 864e5);

async function get(path) {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${KEY}` } });
  if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

const sessions = [];
let cursor;
for (let page = 0; page < 40; page++) {
  const q = new URLSearchParams({ agent: AGENT, limit: "100" });
  if (cursor) q.set("cursor", cursor);
  const r = await get(`/v1/sessions?${q}`);
  const items = r.sessions ?? r.data ?? r.items ?? [];
  sessions.push(...items);
  cursor = r.nextCursor ?? r.next_cursor ?? r.cursor;
  const oldest = items.at(-1)?.createdAt ?? items.at(-1)?.created_at;
  if (!cursor || !items.length || (oldest && new Date(oldest) < since)) break;
}
const inRange = sessions.filter((s) => new Date(s.createdAt ?? s.created_at ?? 0) >= since);
const dur = (s) => Number(s.durationSeconds ?? s.duration_seconds ?? s.durationMs / 1000 ?? 0) || 0;
const durations = inRange.map(dur).filter((d) => d > 0).sort((a, b) => a - b);
const bySource = {};
for (const s of inRange) {
  const src = s.metadata?.utm_source || s.metadata?.ref || "direct";
  bySource[src] = (bySource[src] || 0) + 1;
}
let credits = null;
try {
  credits = await get("/v1/credits");
} catch {
  /* not all orgs expose it */
}
const summary = {
  since: since.toISOString(),
  sessions: inRange.length,
  withAudio: durations.length,
  medianSeconds: durations.length ? durations[Math.floor(durations.length / 2)] : null,
  totalMinutes: Math.round((durations.reduce((a, b) => a + b, 0) / 60) * 10) / 10,
  estCascadeCostUsd: Math.round((durations.reduce((a, b) => a + b, 0) / 60) * 0.09 * 100) / 100,
  bySource,
  credits,
};
console.log(JSON.stringify(summary, null, 2));
const dir = resolve(root, "experiments");
if (!existsSync(dir)) mkdirSync(dir);
writeFileSync(resolve(dir, `report-${Date.now()}.json`), JSON.stringify({ summary, sessions: inRange }, null, 2));
