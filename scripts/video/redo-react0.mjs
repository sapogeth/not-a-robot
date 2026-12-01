#!/usr/bin/env node
// Regenerates Pruitt's reaction to the laugh so he quotes the number that is on screen (the answer's
// humanity score), not a different metric. Same real prompt, same real scanner report, same voice;
// the only addition is a one-time "director's note" for this clip. Updates video/assets/data.json.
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
const post = (path, body) => fetch(`${BASE}${path}`, { method: "POST", headers: { Authorization: `Bearer ${env.SPEKO_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });

const prompt = readFileSync(join(root, "agent/officer-prompt.md"), "utf8")
  .replace(/\{\{subject_id\}\}/g, "7B2F41").replace(/\{\{check_one\}\}/g, data.checks[0]).replace(/\{\{check_two\}\}/g, data.checks[1])
  .replace(/\{\{check_three\}\}/g, data.checks[2]).replace(/\{\{check_four\}\}/g, data.checks[3]);
const humanity = f.scans[0].humanity;
const note = `\n(Director's note for this take only: quote ONLY the "Answer humanity" number, exactly as written (${humanity}), then one dry remark about the laugh. Do not say any other number.)`;
const res = await post("/v1/complete", {
  systemPrompt: prompt,
  messages: [
    { role: "assistant", content: `Check one: ${data.checks[0]}` },
    { role: "user", content: data.answers[0] },
    { role: "assistant", content: "Scanning." },
    { role: "user", content: f.scans[0].report + note },
  ],
  intent: { language: "en" }, temperature: 0.8, maxTokens: 120, reasoningEffort: "none",
});
const raw = await res.text();
let text = "";
for (const blk of raw.split(/\n\n+/)) { const ev = /^event:\s*(.+)$/m.exec(blk)?.[1]?.trim(); const d = blk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("\n"); if (ev === "done" && d) text = JSON.parse(d).text; }
text = text.replace(/\s+/g, " ").replace(/^["“]|["”]$/g, "").trim();
text = (text.match(/[^.!?]+[.!?]+/g) || [text]).slice(0, 2).join(" ").trim();
console.log("new line:", text);
const nums = text.match(/[A-Za-z-]+/g).join(" ");
if (!/eighty-one/i.test(nums)) { console.error("The line does not quote", humanity, "- rerun."); process.exit(2); }

const tts = await post("/v1/synthesize", { text, intent: { language: "en-US" }, voice: env.SPEKO_VOICE_ID, constraints: { allowedProviders: { tts: [env.SPEKO_VOICE_VENDOR] } } });
const ct = tts.headers.get("content-type") || "";
writeFileSync(join(OUT, "officer_react0b.raw"), Buffer.from(await tts.arrayBuffer()));
const args = ["-hide_banner", "-loglevel", "error", "-y"];
if (ct.startsWith("audio/pcm")) args.push("-f", "s16le", "-ar", /rate=(\d+)/.exec(ct)?.[1] || "24000", "-ac", "1");
execFileSync("ffmpeg", [...args, "-i", join(OUT, "officer_react0b.raw"), "-ac", "1", "-ar", "24000", join(OUT, "officer_react0b.wav")]);
data.officer.react0_orig = data.officer.react0;
data.officer.react0 = { text, audio: "officer_react0b.wav" };
writeFileSync(join(OUT, "data.json"), JSON.stringify(data, null, 2));
console.log("saved; answer humanity on screen =", humanity);
