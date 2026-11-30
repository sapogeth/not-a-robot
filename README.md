# I'm Not a Robot: the voice CAPTCHA

> Bots now beat humans at CAPTCHAs ([UC Irvine, 2023](https://arxiv.org/abs/2307.12108)). So the checkbox now interviews you.

You click **"I'm not a robot"**. Instead of picking traffic lights, a deadpan officer from the fictional *Department of Human Verification* calls you by voice and runs four checks: *laugh for me, a real one*; *say "I am not a robot" like you're furious*; *make the noise you make when you stub your toe*. After every answer, a voice scanner scores **how you sounded**, not just what you said. The officer reads the numbers back to you mid-call ("Your laugh came back eighty-one percent forced"). You leave with a humanity score, a verdict stamp and a shareable case file.

It is a comedy game. It cannot actually tell humans from bots, and the page says so.

## How it works

```
Browser                               Next.js (Vercel)                      Speko
───────                               ────────────────                      ─────
click checkbox ─────────────────────▶ POST /api/session ─────────────────▶ POST /v1/sessions (cascade, agentId,
                                      draws 4 checks, signs a game token     per-session variables, maxDuration,
◀──── transport token only ──────────                                        attribution metadata)
VoiceConversation.create() ◀════════════════ WebRTC audio (STT → LLM → TTS) ═════════ Officer Pruitt agent
                                                                             (office ambience, idle re-prompts,
parallel mic capture (AudioWorklet)                                           end_call, outcomes + extraction)
officer stops talking → clip starts
officer starts talking → clip ends ──▶ POST /api/scan ─────────────────────▶ router: POST /v1/evaluations
                                      deterministic humanity formula         (Gemini Decision 1 on the WAV:
◀──── signals + signed scan token ───                                         scripted? laugh real? did it comply?
sendChatMessage("[SCANNER] …") ═══════════════════════════════════════════▶  tone? did what was asked?)
officer reacts to the numbers out loud
                                      POST /api/verdict ───────────────────▶ POST /v1/complete (judges answers)
call ends ─────────────────────────▶ verifies scan tokens, scores,  ──────▶ POST /v1/synthesize (officer voice
◀──── score, stamp, note, audio ─────  signs a share token                    reads the verdict)
share /v/<token>  ───────────────────▶ OG card rendered from the signed token
```

### Speko capabilities used, and why each one

| Capability | Where | Why it matters here |
|---|---|---|
| Managed cascade voice agent (`POST /v1/agents`, `POST /v1/sessions`) | `scripts/setup-agent.mjs`, `api/session` | The officer's real-time voice conversation. |
| Voice Library search (`POST /v1/voices/search`) | `setup-agent.mjs` | Casting a "dry, deadpan bureaucrat" voice by description. |
| Per-session variables (Liquid) | `api/session`, `agent/officer-prompt.md` | Each interview gets a fresh set of checks that page JS cannot alter. |
| `maxDurationSeconds`, session `metadata` | `api/session` | Hard cost cap per call; UTM/referral attribution stored on every Speko session. |
| `backgroundAudio` (office ambience), `idleRePrompts` | agent config | The officer sounds like an office and nudges silent users ("Silence is a very bot-like answer"). The always-on `end_call` tool lets him hang up himself. |
| Post-call `outcomes` + `extractionFields` | agent config | Completed / abandoned / refused, plus `funniest_moment`, without extra code. |
| Browser SDK `@spekoai/client` (`VoiceConversation`, `reconcileTranscript`, `sendChatMessage`) | `components/not-a-robot.tsx` | WebRTC voice, live captions, and feeding scanner results back into the live call. |
| **Router audio Evaluations** (`POST /v1/evaluations`, Gemini Decision 1) | `api/scan`, `lib/scoring.ts` | The core mechanic: calibrated probabilities about *how* each answer sounded. About $0.0001 per answer. |
| Routed LLM `/v1/complete` with failover, one call pinned (`JUDGE_MODEL`, default `openai:gpt-5.4-mini`) and one auto-routed | `api/verdict` | Two LLMs judge answer content (specificity, personality, chatbot-speak) and one writes the officer's note. |
| **Router text Evaluations** (`POST /v1/evaluations`, TypeSafe Jev) | `api/verdict` | A third, independent reviewer of the transcript. The content score is the mean of all reviewers, so one model's extremes or outage can't decide it. |
| Routed TTS `/v1/synthesize` | `api/verdict` | The verdict is read aloud in the same officer voice. |
| Sessions API (`GET /v1/sessions?agent=`) | `scripts/report.mjs` | Real usage metrics for the growth report. |

### Scoring (no single model invents the number)

Each answer is sent to Speko's audio evaluator with seven typed questions (`lib/scoring.ts`). The humanity of one answer is a fixed weighted formula over the returned probabilities: not scripted (26%), expressiveness (28%), did what was asked (26%), natural hesitation (20%). On the laugh check, laugh authenticity adds a dominant 60% weight. The final score is `0.6 × voice + 0.4 × answers`, where *answers* comes from the LLM's 0–100 ratings. 65+ passes.

Every scan result is HMAC-signed by the server, and the verdict endpoint only counts signed scans for that game. Share links carry a signed result, so case files can't be edited.

## Run it

Requires Node 20.9+, a Speko account and API key.

```bash
npm install
cp .env.example .env.local        # then paste SPEKO_API_KEY into .env.local
npm run setup:agent               # casts a voice and creates the officer agent
npm run dev                       # http://localhost:3000
```

`npm run setup:agent -- --voices` lists the candidate voices with preview URLs. `--voice vendor:voiceId` pins one.

### Cost controls

- `$0.09/min` cascade voice. Measured on real interviews (108 to 141 s): **$0.16 to $0.21 each**, so $50 of credit is about 250 interviews. Evaluations cost about $0.0001 per answer.
- `DAILY_SESSION_CAP` (default 150) closes the Department for the day once reached; counted in Redis if configured, else per instance.
- Every session has `maxDurationSeconds` (default 150).
- Per-IP limits on sessions (4/h), scans and verdicts.
- `VOICE_DISABLED=1` closes the Department instantly.
- Set an org monthly spend limit in the Speko dashboard as the final wall.

### Experiments and reporting

```bash
npm run experiment:ai     # Speko TTS voices take the test through the same pipeline
npm run report            # sessions, minutes, cost and sources from the Speko Sessions API
```

## Privacy

Answer clips go from the browser to this app's server and on to Speko for evaluation; this app does not store audio. Speko keeps session transcripts and recordings according to the workspace's data settings ([Manage your data](https://docs.speko.ai/manage-your-data)). The landing page states this before the microphone is requested.

## Project layout

```
agent/officer-prompt.md          the officer's system prompt (per-session variables)
scripts/setup-agent.mjs          voice casting + agent create/update via the Speko API
scripts/ai-takes-the-test.mjs    "can an AI voice pass?" experiment
scripts/report.mjs               usage report from the Speko Sessions API
src/app/api/session              mints the Speko voice session
src/app/api/scan                 audio evaluation of one answer
src/app/api/verdict              content judgment, final score, spoken verdict
src/app/api/card                 social card image
src/app/v/[token]                shareable case file
src/components/not-a-robot.tsx   the game
src/lib/answer-recorder.ts       per-answer mic clips (AudioWorklet → 16 kHz WAV)
src/lib/scoring.ts               evaluation questions and the scoring formula
docs/                            strategy, launch kit, growth report
```
