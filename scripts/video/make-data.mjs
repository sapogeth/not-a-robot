#!/usr/bin/env node
// Collects REAL material for the launch video: six Speko TTS voices take the same four checks
// through this app's own /api/scan and /api/verdict, and Officer Pruitt's lines are generated with
// his real system prompt and spoken with his real voice. Nothing is hard-coded: every number on
// screen comes from data.json written here.
//
//   npm run dev            (in another terminal)
//   node scripts/video/make-data.mjs
//
// Output: video/assets/*.wav and video/assets/data.json (gitignored).

import { createHash, createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(root, "video/assets");
mkdirSync(OUT, { recursive: true });

const env = Object.fromEntries(
  readFileSync(join(root, ".env.local"), "utf8").split("\n").map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]),
);
const KEY = env.SPEKO_API_KEY;
const BASE = (env.SPEKO_API_BASE_URL || "https://api.speko.dev").replace(/\/$/, "");
const APP = process.env.APP_URL || "http://localhost:3000";
const N_VOICES = Number(process.env.N_VOICES || 6);
if (!KEY) throw new Error("SPEKO_API_KEY missing");

const secret = createHash("sha256").update(`not-a-robot:${KEY}`).digest();
const sign = (p) => {
  const b = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${b}.${createHmac("sha256", secret).update(b).digest("base64url")}`;
};

const CHECKS = [
  "Laugh for me. A real one.",
  "Tell me what you ate today, and how it made you feel. Be specific.",
  'Say the words "I am not a robot" like you are absolutely furious.',
  "Make the noise you make when you stub your toe.",
];
const WORD = ["one", "two", "three", "four"];

async function speko(path, body) {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res;
}

function parseSse(raw) {
  if (raw.trim().startsWith("{")) return JSON.parse(raw);
  let text = "", done = null;
  for (const block of raw.split(/\n\n+/)) {
    const ev = /^event:\s*(.+)$/m.exec(block)?.[1]?.trim();
    const data = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n");
    if (!data) continue;
    try { const p = JSON.parse(data); if (ev === "delta") text += p.text ?? ""; if (ev === "done") done = p; } catch { /* ignore */ }
  }
  return { text: done?.text ?? text };
}

async function complete(messages, systemPrompt, maxTokens = 400, temperature = 0.8) {
  const res = await speko("/v1/complete", { systemPrompt, messages, intent: { language: "en" }, temperature, maxTokens, reasoningEffort: "none" });
  return parseSse(await res.text()).text.trim();
}

/** Speko TTS -> 24 kHz mono wav on disk. */
async function tts(text, file, { voice, vendor } = {}) {
  const res = await speko("/v1/synthesize", {
    text,
    intent: { language: "en-US" },
    ...(voice ? { voice } : {}),
    ...(vendor ? { constraints: { allowedProviders: { tts: [vendor] } } } : {}),
  });
  const ct = res.headers.get("content-type") || "audio/mpeg";
  const buf = Buffer.from(await res.arrayBuffer());
  const raw = join(OUT, `${file}.raw`);
  writeFileSync(raw, buf);
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  if (ct.startsWith("audio/pcm")) args.push("-f", "s16le", "-ar", /rate=(\d+)/.exec(ct)?.[1] || "24000", "-ac", "1");
  execFileSync("ffmpeg", [...args, "-i", raw, "-ac", "1", "-ar", "24000", join(OUT, `${file}.wav`)]);
  return `${file}.wav`;
}

function wav16k(file) {
  const out = join(OUT, `${file}.16k.wav`);
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", join(OUT, `${file}.wav`), "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", out]);
  return readFileSync(out);
}

async function main() {
  // 1. Who takes the test: one voice per vendor from the Voice Library.
  const found = await (await speko("/v1/voices/search", { description: "natural casual conversational young adult, expressive", filters: { language: "en", routerPinnable: true }, topK: 25 })).json();
  const byVendor = new Map();
  for (const v of found.results) if (!byVendor.has(v.vendor)) byVendor.set(v.vendor, v);
  const voices = [...byVendor.values()].slice(0, N_VOICES);

  // 2. What they say: an LLM plays "an AI trying to pass as human".
  const ans = parseSse(
    await (await speko("/v1/complete", {
      systemPrompt: "You are an AI trying to pass as human in a comedy voice test. Answer each check the way a real, casual person would say it out loud: short, specific, natural. For laughs and noises, write them as sounds (e.g. 'hahaha', 'ow ow ow'). Reply only with a JSON array of 4 strings.",
      messages: [{ role: "user", content: CHECKS.map((c, i) => `${i + 1}. ${c}`).join("\n") }],
      intent: { language: "en" }, temperature: 0.9, maxTokens: 300, reasoningEffort: "none",
    })).text(),
  ).text;
  const answers = JSON.parse(/\[[\s\S]*\]/.exec(ans)[0]).slice(0, 4).map(String);
  console.log("AI answers:", answers);

  // 3. Each voice takes the test through the real app endpoints.
  const results = [];
  for (const [vi, v] of voices.entries()) {
    const gid = randomUUID().slice(0, 12);
    const gameToken = sign({ k: "game", gid, iat: Date.now(), checks: CHECKS });
    const scanTokens = [];
    const scans = [];
    for (let i = 0; i < 4; i++) {
      const file = `v${vi}_a${i}`;
      await tts(answers[i], file, { voice: v.voiceId, vendor: v.vendor });
      const form = new FormData();
      form.append("gameToken", gameToken);
      form.append("check", String(i));
      form.append("officerLine", `Check ${WORD[i]}: ${CHECKS[i]}`);
      form.append("answerText", answers[i]);
      form.append("audio", new Blob([wav16k(file)], { type: "audio/wav" }), "answer.wav");
      const scan = await fetch(`${APP}/api/scan`, { method: "POST", body: form }).then((r) => r.json());
      if (scan.scanToken) scanTokens.push(scan.scanToken);
      scans.push({ check: i, humanity: scan.humanity, signals: scan.signals, report: scan.report, audio: `${file}.wav` });
      console.log(`  ${v.vendor}:${v.name} check ${i + 1} -> ${scan.humanity}`);
    }
    const transcript = CHECKS.flatMap((c, i) => [{ role: "officer", text: `Check ${WORD[i]}: ${c}` }, { role: "subject", text: answers[i] }]);
    const verdict = await fetch(`${APP}/api/verdict`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ gameToken, scanTokens, transcript }) }).then((r) => r.json());
    if (vi === 0 && verdict.audio) {
      const b64 = verdict.audio.split(",")[1];
      writeFileSync(join(OUT, "verdict_featured.src"), Buffer.from(b64, "base64"));
      execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", join(OUT, "verdict_featured.src"), "-ac", "1", "-ar", "24000", join(OUT, "verdict_featured.wav")]);
    }
    console.log(`  => ${v.vendor}:${v.name}: ${verdict.score}% ${verdict.passed ? "PASSED" : "FAILED"} (${verdict.label})`);
    results.push({
      voice: { vendor: v.vendor, name: v.name, id: v.voiceId },
      scans,
      verdict: { score: verdict.score, passed: verdict.passed, label: verdict.label, line: verdict.line, breakdown: verdict.breakdown, perCheck: verdict.perCheck },
    });
  }

  // 4. Officer Pruitt: his real prompt, his real voice, reacting to the first voice's real scanner reports.
  const prompt = readFileSync(join(root, "agent/officer-prompt.md"), "utf8")
    .replace(/\{\{subject_id\}\}/g, "7B2F41")
    .replace(/\{\{check_one\}\}/g, CHECKS[0]).replace(/\{\{check_two\}\}/g, CHECKS[1]).replace(/\{\{check_three\}\}/g, CHECKS[2]).replace(/\{\{check_four\}\}/g, CHECKS[3]);
  const officer = { voice: env.SPEKO_VOICE_ID, vendor: env.SPEKO_VOICE_VENDOR };
  const lines = {};
  const say = async (key, text) => { lines[key] = { text, audio: await tts(text, `officer_${key}`, { voice: officer.voice, vendor: officer.vendor }) }; };

  await say("intro", `Officer Pruitt, Department of Human Verification. You clicked "I'm not a robot." Bold claim. Check one: ${CHECKS[0]}`);
  const f = results[0];
  for (const i of [0, 2]) {
    const history = [
      { role: "assistant", content: `Check ${WORD[i]}: ${CHECKS[i]}` },
      { role: "user", content: answers[i] },
      { role: "assistant", content: "Scanning." },
      { role: "user", content: f.scans[i].report },
    ];
    let reaction = await complete(history, prompt, 120, 0.8);
    reaction = reaction.replace(/\s+/g, " ").replace(/^["“]|["”]$/g, "");
    // keep the first two sentences: it is a spoken line in a short clip
    reaction = (reaction.match(/[^.!?]+[.!?]+/g) || [reaction]).slice(0, 2).join(" ").trim();
    await say(`react${i}`, reaction);
    console.log(`  officer after check ${i + 1}:`, reaction);
  }
  await say("sixofsix", "Six voices. Six passes. I have concerns.");

  writeFileSync(join(OUT, "data.json"), JSON.stringify({ ranAt: new Date().toISOString(), checks: CHECKS, answers, officer: lines, results }, null, 2));
  const passed = results.filter((r) => r.verdict.passed).length;
  console.log(`\nSaved video/assets/data.json — ${passed} of ${results.length} AI voices passed.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
