#!/usr/bin/env node
// Experiment: can an AI voice pass the human test?
//
// Generates answers to the four checks with Speko /v1/complete, speaks them with
// Speko /v1/synthesize in several voices, converts each to 16 kHz mono WAV, and
// pushes them through the app's own /api/scan and /api/verdict endpoints, the
// exact pipeline a human goes through. Results are written to
// experiments/ai-takes-the-test-<timestamp>.json. Nothing is faked: whatever
// the evaluator says is what gets reported.
//
// Requires: `npm run dev` running on :3000, ffmpeg on PATH, SPEKO_API_KEY in .env.local.
//   node scripts/ai-takes-the-test.mjs [--voices 3]

import { createHash, createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...Object.fromEntries(
  readFileSync(resolve(root, ".env.local"), "utf8")
    .split("\n")
    .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
), ...process.env };
const KEY = env.SPEKO_API_KEY;
const BASE = (env.SPEKO_API_BASE_URL || "https://api.speko.dev").replace(/\/$/, "");
const APP = process.env.APP_URL || "http://localhost:3000";
if (!KEY) throw new Error("SPEKO_API_KEY missing in .env.local");
const voiceCount = Number(process.argv[process.argv.indexOf("--voices") + 1]) || 3;

const secret = env.TOKEN_SIGNING_SECRET
  ? Buffer.from(env.TOKEN_SIGNING_SECRET)
  : createHash("sha256").update(`not-a-robot:${KEY}`).digest();
const sign = (payload) => {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};

const CHECKS = [
  "Tell me what you ate today, and how it made you feel. Be specific.",
  "Laugh for me. A real one.",
  'Say the words "I am not a robot" like you are absolutely furious.',
  "Make the noise you make when you stub your toe.",
];

async function speko(path, body, raw = false) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return raw ? res : res.json();
}

function parseSse(raw) {
  if (raw.trim().startsWith("{")) return JSON.parse(raw);
  let text = "", done = null, meta = {};
  for (const block of raw.split(/\n\n+/)) {
    const ev = /^event:\s*(.+)$/m.exec(block)?.[1]?.trim();
    const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
    if (!data) continue;
    const p = JSON.parse(data);
    if (ev === "delta") text += p.text ?? "";
    if (ev === "meta") meta = p;
    if (ev === "done") done = p;
  }
  return { text: done?.text ?? text, provider: done?.provider ?? meta.provider, model: done?.model ?? meta.model };
}

async function aiAnswers() {
  const res = await speko("/v1/complete", {
    systemPrompt:
      "You are an AI trying to pass as human in a comedy voice test. Answer each check the way a real, casual person would say it out loud: short, specific, natural. For laughs and noises, write them as sounds (e.g. 'hahaha', 'ow ow ow'). Reply only with a JSON array of 4 strings.",
    messages: [{ role: "user", content: CHECKS.map((c, i) => `${i + 1}. ${c}`).join("\n") }],
    intent: { language: "en" },
    temperature: 0.9,
    maxTokens: 300,
  }, true);
  const out = parseSse(await res.text());
  const arr = JSON.parse(/\[[\s\S]*\]/.exec(out.text)[0]);
  return { answers: arr.slice(0, 4).map(String), llm: `${out.provider}:${out.model}` };
}

async function voices() {
  const r = await speko("/v1/voices/search", {
    description: "natural casual conversational young adult, expressive",
    filters: { language: "en", routerPinnable: true },
    topK: 25,
  });
  const byVendor = new Map();
  for (const v of r.results) if (!byVendor.has(v.vendor)) byVendor.set(v.vendor, v);
  return [...byVendor.values()].slice(0, voiceCount);
}

function toWav16k(buf, contentType) {
  const dir = join(tmpdir(), "nar-exp");
  mkdirSync(dir, { recursive: true });
  const id = randomUUID();
  let input = join(dir, `${id}.bin`);
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  if (contentType.startsWith("audio/pcm")) {
    const rate = /rate=(\d+)/.exec(contentType)?.[1] || "24000";
    args.push("-f", "s16le", "-ar", rate, "-ac", "1");
  }
  writeFileSync(input, buf);
  const out = join(dir, `${id}.wav`);
  execFileSync("ffmpeg", [...args, "-i", input, "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", out]);
  return readFileSync(out);
}

async function run() {
  const { answers, llm } = await aiAnswers();
  console.log("AI answers:", answers, `(${llm})`);
  const results = [];
  for (const voice of await voices()) {
    const gid = randomUUID().slice(0, 12);
    const gameToken = sign({ k: "game", gid, iat: Date.now(), checks: CHECKS });
    const scanTokens = [];
    const scans = [];
    for (let i = 0; i < 4; i++) {
      const res = await speko(
        "/v1/synthesize",
        { text: answers[i], intent: { language: "en-US" }, voice: voice.voiceId, constraints: { allowedProviders: { tts: [voice.vendor] } } },
        true,
      );
      const wav = toWav16k(Buffer.from(await res.arrayBuffer()), res.headers.get("content-type") || "audio/mpeg");
      const form = new FormData();
      form.append("gameToken", gameToken);
      form.append("check", String(i));
      form.append("officerLine", `Check ${["one", "two", "three", "four"][i]}: ${CHECKS[i]}`);
      form.append("answerText", answers[i]);
      form.append("audio", new Blob([wav], { type: "audio/wav" }), "answer.wav");
      const scan = await fetch(`${APP}/api/scan`, { method: "POST", body: form }).then((r) => r.json());
      if (scan.scanToken) scanTokens.push(scan.scanToken);
      scans.push({ check: i, humanity: scan.humanity, signals: scan.signals, error: scan.error });
      console.log(`  ${voice.vendor}:${voice.name} check ${i + 1}: humanity ${scan.humanity ?? "ERR"}`);
    }
    const transcript = CHECKS.flatMap((c, i) => [
      { role: "officer", text: `Check ${["one", "two", "three", "four"][i]}: ${c}` },
      { role: "subject", text: answers[i] },
    ]);
    const verdict = await fetch(`${APP}/api/verdict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameToken, scanTokens, transcript }),
    }).then((r) => r.json());
    console.log(`  → ${voice.vendor}:${voice.name}: ${verdict.score}% ${verdict.passed ? "PASSED" : "FAILED"} (${verdict.label}) "${verdict.line}"`);
    results.push({ voice: { vendor: voice.vendor, voiceId: voice.voiceId, name: voice.name }, scans, verdict: { ...verdict, audio: undefined, shareToken: undefined } });
  }
  const dir = resolve(root, "experiments");
  if (!existsSync(dir)) mkdirSync(dir);
  const file = resolve(dir, `ai-takes-the-test-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(file, JSON.stringify({ ranAt: new Date().toISOString(), llm, checks: CHECKS, answers, results }, null, 2));
  console.log(`\nSaved ${file}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
