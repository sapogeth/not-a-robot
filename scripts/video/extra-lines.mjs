#!/usr/bin/env node
// Short versions of lines that already exist in video/assets/data.json, spoken in Pruitt's voice.
// The numbers come from data.json; nothing is invented.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(root, "video/assets");
const env = Object.fromEntries(readFileSync(join(root, ".env.local"), "utf8").split("\n").map((l) => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
const BASE = (env.SPEKO_API_BASE_URL || "https://api.speko.dev").replace(/\/$/, "");
const data = JSON.parse(readFileSync(join(OUT, "data.json"), "utf8"));
const f = data.results[0];

const words = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve","thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"];
const tens = ["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"];
const say = (n) => (n < 20 ? words[n] : tens[Math.floor(n / 10)] + (n % 10 ? "-" + words[n % 10] : ""));

const lines = {
  intro_short: `You clicked "I'm not a robot." Bold claim. Check one: laugh for me. A real one.`,
  react2_short: data.officer.react2.text.split(/[.!?]\s/)[0].replace(/\s+/g, " ").trim() + ".",
  verdict_short: `${f.verdict.passed ? "Verified human." : "Bot suspected."} Humanity score: ${say(f.verdict.score)} percent.`,
};
for (const [key, text] of Object.entries(lines)) {
  const res = await fetch(`${BASE}/v1/synthesize`, { method: "POST", headers: { Authorization: `Bearer ${env.SPEKO_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text, intent: { language: "en-US" }, voice: env.SPEKO_VOICE_ID, constraints: { allowedProviders: { tts: [env.SPEKO_VOICE_VENDOR] } } }) });
  if (!res.ok) throw new Error(`${key}: ${res.status} ${await res.text()}`);
  const ct = res.headers.get("content-type") || "";
  writeFileSync(join(OUT, `x_${key}.raw`), Buffer.from(await res.arrayBuffer()));
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  if (ct.startsWith("audio/pcm")) args.push("-f", "s16le", "-ar", /rate=(\d+)/.exec(ct)?.[1] || "24000", "-ac", "1");
  execFileSync("ffmpeg", [...args, "-i", join(OUT, `x_${key}.raw`), "-ac", "1", "-ar", "24000", join(OUT, `x_${key}.wav`)]);
  data.officer[key] = { text, audio: `x_${key}.wav` };
  console.log(key, "->", text);
}
writeFileSync(join(OUT, "data.json"), JSON.stringify(data, null, 2));
