#!/usr/bin/env node
// Creates (or updates) the "Officer Pruitt" managed cascade agent on Speko.
//
//   npm run setup:agent                 # search the voice library, create/update the agent
//   npm run setup:agent -- --voices     # only list candidate voices
//   npm run setup:agent -- --voice cartesia:<voiceId>
//
// Reads SPEKO_API_KEY from .env.local and writes SPEKO_AGENT_ID, SPEKO_VOICE_ID
// and SPEKO_VOICE_VENDOR back into it. The key is never printed.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envPath = resolve(root, ".env.local");

function readEnv() {
  const env = {};
  if (!existsSync(envPath)) return env;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
  return env;
}

function writeEnv(updates) {
  let text = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
  for (const [k, v] of Object.entries(updates)) {
    const re = new RegExp(`^${k}=.*$`, "m");
    text = re.test(text) ? text.replace(re, `${k}=${v}`) : `${text.replace(/\n?$/, "\n")}${k}=${v}\n`;
  }
  writeFileSync(envPath, text);
}

const env = { ...readEnv(), ...process.env };
const KEY = env.SPEKO_API_KEY?.trim();
const BASE = (env.SPEKO_API_BASE_URL || "https://api.speko.dev").replace(/\/$/, "");
if (!KEY) {
  console.error("SPEKO_API_KEY is missing. Add it to .env.local (create one at https://platform.speko.ai/agents/keys).");
  process.exit(1);
}

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 600)}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

const args = process.argv.slice(2);
const listOnly = args.includes("--voices");
const voiceArg = args[args.indexOf("--voice") + 1];

async function pickVoice() {
  if (voiceArg && args.includes("--voice")) {
    const [vendor, ...rest] = voiceArg.split(":");
    return { vendor, voiceId: rest.join(":"), name: "(from --voice)" };
  }
  if (!listOnly && env.SPEKO_VOICE_ID && env.SPEKO_VOICE_VENDOR) {
    return { vendor: env.SPEKO_VOICE_VENDOR, voiceId: env.SPEKO_VOICE_ID, name: "(from .env.local)" };
  }
  const queries = [
    "dry deadpan middle-aged man, flat bureaucratic delivery, unimpressed government clerk, American",
    "calm authoritative male narrator, serious, measured, slightly gravelly",
  ];
  const seen = new Map();
  for (const description of queries) {
    const r = await api("POST", "/v1/voices/search", {
      description,
      filters: { language: "en", gender: "male", routerPinnable: true },
      topK: 8,
    });
    for (const v of r.results ?? []) if (!seen.has(`${v.vendor}:${v.voiceId}`)) seen.set(`${v.vendor}:${v.voiceId}`, v);
  }
  const voices = [...seen.values()];
  console.log(`\nVoice library candidates (${voices.length}):`);
  for (const v of voices) {
    console.log(`  ${v.vendor}:${v.voiceId}  ${v.name}  [${(v.styles || []).filter((s) => !s.startsWith("qa:")).slice(0, 4).join(", ")}]`);
    if (v.previewUrl) console.log(`      preview: ${v.previewUrl}`);
  }
  if (!voices.length) throw new Error("Voice search returned nothing.");
  return voices[0];
}

const prompt = readFileSync(resolve(root, "agent/officer-prompt.md"), "utf8");
const firstMessage =
  "Department of Human Verification, Officer Pruitt. You clicked \"I'm not a robot\". Bold claim. Four checks, no appeals. Check one: {{check_one}}";

async function main() {
  const voice = await pickVoice();
  if (listOnly) return;
  console.log(`\nUsing voice ${voice.vendor}:${voice.voiceId} ${voice.name}`);

  const agent = {
    name: "DHV · Officer Pruitt (I'm Not a Robot)",
    systemPrompt: prompt,
    firstMessage,
    voice: voice.voiceId,
    intent: { language: "en", optimizeFor: "latency" },
    llmOptions: { temperature: 0.8, maxTokens: 160 },
    stackPreferences: { allowedProviders: { tts: [voice.vendor] } },
    promptVariables: [
      { name: "subject_id", defaultValue: "000000", description: "Short case number shown to the subject." },
      { name: "check_one", defaultValue: "Tell me what you ate today, and how it made you feel.", description: "First check." },
      { name: "check_two", defaultValue: "Laugh for me. A real one.", description: "Second check." },
      { name: "check_three", defaultValue: 'Say the words "I am not a robot" like you are furious.', description: "Third check." },
      { name: "check_four", defaultValue: "Make the noise you make when you stub your toe.", description: "Fourth check." },
    ],
    backgroundAudio: { ambient: { clip: "office-ambience", volume: 2 } },
    idleRePrompts: {
      enabled: true,
      delayMs: 9000,
      maxPrompts: 2,
      messages: ["Silence is a very bot-like answer.", "Still here? Blink twice. Verbally."],
      hangupOnExhausted: true,
    },
    outcomes: [
      { name: "all_checks_done", description: "The subject reached and answered all four checks." },
      { name: "left_early", description: "The subject left or hung up before finishing the four checks." },
      { name: "refused_test", description: "The subject refused to take part or only trolled." },
    ],
    extractionFields: [
      { name: "checks_answered", type: "number", description: "How many of the four checks the subject actually attempted." },
      { name: "claimed_robot", type: "boolean", description: "Did the subject jokingly claim to be a robot or AI?" },
      { name: "funniest_moment", type: "string", description: "The single funniest thing the subject said or did, in under 15 words." },
    ],
  };

  let agentId = env.SPEKO_AGENT_ID?.trim();
  if (agentId) {
    try {
      await api("PATCH", `/v1/agents/${agentId}`, agent);
      console.log(`Updated agent ${agentId}`);
    } catch (e) {
      if (e.status !== 404) throw e;
      agentId = undefined;
    }
  }
  if (!agentId) {
    const created = await api("POST", "/v1/agents", agent);
    agentId = created.id ?? created.agent?.id;
    console.log(`Created agent ${agentId}`);
  }

  // If the update landed as a draft, ship it.
  try {
    const draft = await api("GET", `/v1/agents/${agentId}/draft`);
    if (draft && Object.keys(draft).length && !draft.raw) {
      await api("POST", `/v1/agents/${agentId}/deploy`, {});
      console.log("Deployed draft.");
    }
  } catch {
    /* no draft: changes are already live */
  }

  writeEnv({ SPEKO_AGENT_ID: agentId, SPEKO_VOICE_ID: voice.voiceId, SPEKO_VOICE_VENDOR: voice.vendor });
  console.log("Wrote SPEKO_AGENT_ID, SPEKO_VOICE_ID, SPEKO_VOICE_VENDOR to .env.local");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
