# Strategy: why "I'm Not a Robot"

The assignment: build the most viral Speko use case you can, post it on X / LinkedIn with a video, and get organic engagement. Bek judges the build and the engagement.

The post is the product. The app is the evidence. So the concept was chosen post-first: hook, then video, then the minimum product that makes the video real.

## What the research says

**Verified market facts**
- AI21's *Human or Not?* (a 2-minute "is this a human or a bot?" chat game) drew **1.5M+ players and 10M+ conversations in about a month** in 2023, and people traded strategies on Reddit and X ([AI21](https://www.ai21.com/blog/human-or-not-results), [arXiv 2305.20010](https://arxiv.org/abs/2305.20010)). The "human or bot?" frame has proven pull with mainstream audiences, not just AI people.
- A UC Irvine study found **bots solve CAPTCHAs faster and more accurately than humans**: for distorted text, bots hit 99.8% accuracy while humans landed at 50–84% ([arXiv 2307.12108](https://arxiv.org/abs/2307.12108), covered by [New Scientist via UCI](https://ics.uci.edu/2023/08/10/new-scientist-bots-are-better-at-beating-are-you-a-robot-tests-than-humans-are/) and [Schneier](https://www.schneier.com/blog/archives/2023/08/bots-are-better-than-humans-at-solving-captchas.html)). That gives a one-line, factual news hook.
- Character.AI has offered voice calls since 2024 ([TechCrunch](https://techcrunch.com/2024/06/27/character-ai-now-allows-users-to-talk-with-avatars-over-calls)). 2026 complaints found online are about dropped calls, daily call caps and a paywall, but the sources are low-quality blogs (unverified).
- The two other Speko challenge posts we saw (an AI car salesman and an AI market seller, both "negotiate the price down") had about 20–30 views when captured. Negotiation is taken, and it hasn't shown traction.

**Verified Speko capabilities that matter** (from docs.speko.ai, read 2026-11-29)
- Managed cascade agents with per-session Liquid variables, `maxDurationSeconds`, session `metadata`, office `backgroundAudio`, `idleRePrompts`, always-on `end_call`, post-call `outcomes` and `extractionFields`.
- Browser SDK: `VoiceConversation`, `reconcileTranscript` and `sendChatMessage`. Per the docs, `sendChatMessage` is the one working path for typed turns, and browser-side `overrides` do nothing.
- **Router audio Evaluations** (`POST /v1/evaluations`, Gemini Decision 1): ask typed yes/no, choice or score questions about a WAV clip and get calibrated probabilities. It costs $0.105 per million input tokens, about $0.0001 per answer. Very few voice platforms let you ask *how* someone sounded. This is the differentiator.
- Voice Library search by free-text description, routed `/v1/complete` and `/v1/synthesize` with failover, and the Sessions API for reporting.
- Pricing: $0.09 per minute for cascade voice, so the $50 credit buys about 550 minutes, or about 350 ninety-second interviews.

**Hypotheses (to be tested by the launch)**
1. Failing a "prove you're human" test is inherently shareable: it combines identity, humor and a number.
2. A machine judging your *tone*, live ("your laugh came back 81% forced"), is the moment that makes people stop scrolling. Transcript-only chatbots can't produce it.
3. On LinkedIn, the self-aware twist that "sounding like a LinkedIn post lowers your humanity score" earns comments.

## Concept scoring

Weights: Hook / newsworthiness 20%, Organic viral potential 20%, First-3-second hook 15%, Speko technical showcase 15%, Participation 10%, Originality 10%, Feasibility by Dec 2 10%. Scores are 1–10.

| # | Concept | Hook | Viral | 3s | Speko | Particip. | Orig. | Feas. | **Weighted** |
|---|---|---|---|---|---|---|---|---|---|
| N1 | **I'm Not a Robot: voice CAPTCHA** (new) | 9 | 8 | 9 | 9 | 8 | 8 | 7 | **8.40** |
| N2 | Lie To Me: AI detective hears your alibi (new) | 8 | 8 | 8 | 9 | 8 | 7 | 7 | 7.95 |
| N3 | The Bouncer: talk your way into the club (new) | 6 | 7 | 7 | 8 | 8 | 6 | 8 | 7.05 |
| N4 | Say It Like You Mean It: apology sincerity judge (new) | 6 | 7 | 6 | 8 | 8 | 7 | 8 | 7.00 |
| 5 | Don't Say YES | 6 | 7 | 7 | 4 | 9 | 6 | 9 | 6.65 |
| 8 | Your Biggest Hater (calls you) | 6 | 6 | 7 | 7 | 6 | 5 | 6 | 6.20 |
| 13 | Wrong Number From History | 6 | 6 | 6 | 7 | 5 | 6 | 6 | 6.05 |
| 12 | The Impossible Restaurant | 5 | 6 | 6 | 7 | 5 | 6 | 6 | 5.85 |
| 7 | Grandma Has Opinions | 5 | 7 | 6 | 4 | 5 | 5 | 9 | 5.80 |
| 2 | Convince the AI | 5 | 6 | 5 | 5 | 7 | 4 | 9 | 5.70 |
| 1 | Anime Voiceverse | 5 | 6 | 6 | 6 | 6 | 3 | 6 | 5.50 |
| 9 | Unpopular Opinion Hotline | 5 | 5 | 5 | 6 | 6 | 4 | 7 | 5.35 |
| 6 | Human vs AI Debates | 5 | 5 | 4 | 5 | 6 | 3 | 8 | 5.05 |
| 3 | AI Investor from Heaven | 4 | 4 | 4 | 5 | 5 | 4 | 8 | 4.65 |
| 11 | Public Speaking Arena | 4 | 4 | 4 | 6 | 5 | 5 | 5 | 4.60 |
| 10 | Sales Call Simulator | 3 | 4 | 4 | 6 | 6 | 2 | 8 | 4.50 |
| 4 | AI Interviewer and Preparation | 3 | 3 | 3 | 6 | 5 | 2 | 8 | 4.05 |

## The top five, in detail

### 1. I'm Not a Robot: the voice CAPTCHA (chosen)
- **One line:** Click "I'm not a robot" and a deadpan bureaucrat interviews you by voice to decide if you're human; a voice scanner scores how you sound.
- **Audience:** Everyone who has ever clicked that box. Tech and AI people get the second layer.
- **News angle:** Bots beat humans at CAPTCHAs (UC Irvine), and AI voices are now convincing enough to fool people on calls. So what does "prove you're human" mean now?
- **Video hook:** A cursor clicks the checkbox. A voice: *"You clicked 'I'm not a robot.' Bold claim."*
- **Unexpected moment:** *"Laugh for me. A real one."* Then: *"Your laugh came back eighty-one percent forced."*
- **Participation:** Your own score, stamp and officer's note, shared as a case-file link with a personalised card. "Can you pass?"
- **Speko:** Cascade agent, Voice Library casting, per-session variables, audio Evaluations fed back into the live call, routed LLM judge, routed TTS verdict, ambience, idle re-prompts, end_call, outcomes and extraction, Sessions API.
- **Complexity:** Medium. The hard part is per-answer audio capture and feeding scanner results back into the call; both are built.
- **Risks:** The scanner-feedback path relies on `sendChatMessage`, which the docs describe as a LiveKit default, not a platform guarantee. Fallback: the UI meter still works and the officer moves on. Parallel mic capture may fail on some mobile browsers; the game degrades to content-only scoring.
- **Why it deserves attention:** It's instantly understood by non-AI people. It's funny when you fail. And it shows a Speko capability (judging tone) that a generic voice chatbot can't.

### 2. Lie To Me: an AI detective
- You give an alibi; the detective catches contradictions (LLM) and nervousness (audio eval). It has a strong hook, but "AI lie detector" invites justified pseudoscience criticism, and a funny demo depends on a good alibi improv. Kept as a follow-up mode.

### 3. The Bouncer
- Talk your way into a club; confidence is scored from your voice. Funny and relatable, but it's another persuasion game with a weaker news angle.

### 4. Say It Like You Mean It
- Apologize until the AI believes you, judged on sincerity. Good tone showcase, but close to the viral "coax your angry partner" format and the "AI girlfriend" genre, which we're avoiding.

### 5. Don't Say YES
- An AI tries to trick you into saying "yes". It has the best participation loop (a survival timer) but the weakest Speko showcase (prompt plus STT) and low originality.

## Why the others were rejected
- **Anime Voiceverse:** Using existing anime characters means unlicensed character IP and voice-alike risk in a public post tagged with a company. Character.AI already ships voice calls. The hook only lands with fans, and the video can't use the art. Speko would look like generic persona chat. The early scaffold lives in git history.
- **Interviewer, Sales simulator, Investor, Public speaking:** Useful but not shareable. Nobody reposts a practice tool on day one.
- **Grandma, Restaurant, History, Hotline, Debates:** Funny in theory, but the laugh depends on writing quality in a 30-second clip, and none showcases anything Speko-specific.
- **Your Biggest Hater (phone):** The "AI calls you" moment is strong, but outbound calls to user-entered numbers are an abuse vector (prank calls to third parties) and cost per minute on telephony.

## Decision
Build N1. Borrow N2's "the machine hears your nerves" moment as the scanner callout. Ship one excellent flow instead of modes.
