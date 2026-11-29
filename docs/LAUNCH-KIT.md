# Launch kit

Everything needed to record, post and measure the launch. Placeholders in `{braces}` must be filled with **real numbers from your own recorded run**. Never use numbers that didn't happen.

Target: **Wed Dec 2, 2026**, X first at about 9:30am ET (14:30 UTC), LinkedIn about 2 hours later. Hard deadline: Dec 3.

---

## 0. Account and first words (do this before anything else)

Organic reach on X and LinkedIn is mostly decided by two things: who is posting, and the first line. Neither can be faked, so both need real prep.

### Account (Nov 29 – Dec 1, about 15 min a day)
- **Post from your main account**, the one with the most real followers and history. A brand-new account gets very little reach, and a dormant one looks like spam to the algorithm.
- **Profile must explain you in 3 seconds.** Photo of your face, a one-line bio ("I build voice AI. Go + TypeScript. Currently: making robots prove they're human."), the repo and demo link in the bio, the launch post pinned after it goes out.
- **Be visibly active for 3 days first.** Each day: 3–5 genuine replies on voice-AI and builder posts (add something specific, not "great post"), one small post of your own (a screenshot of Pruitt's best line, a build note). Reply to `@speko_ai` and `@beknabdik` posts when you really have something to say. This is also how Bek's audience first sees your name.
- **LinkedIn:** same idea. Comment thoughtfully on 3–5 posts a day from people in voice AI and growth, and make sure your headline and featured section show the project.
- **Don't** use engagement pods, buy followers, or ask strangers to like. It's against Bek's rules and it backfires.
- **Tell real people you know** (friends, classmates, colleagues) to try it before you post, so that 5–10 real interviews and shares already exist. Ask them to try it, not to like it.

### First words (the only part most people read)
X shows about the first 100 characters before "Show more", and a muted video shows its first frame. So the opening line has to work alone, with no context about Speko or AI.

Use a failure or a surprise, written as a human sentence. Rank by how well it stands alone:
1. **"I failed a test proving I'm human."** (primary: a universal fear, 6 words, a curiosity gap)
2. "A machine just rated my laugh. It said {laugh_pct}% fake." (use only a real number from your recording)
3. "Bots beat humans at CAPTCHAs now. So the checkbox interviews you."
4. "Google asks for traffic lights. Mine asks you to laugh."
5. Avoid: anything that starts with "I built", "Excited to share", or a Speko product description. Those read as ads.

Rules for the opening seconds of the video: the first frame is the checkbox with text over it; Pruitt's voice starts within 3 seconds (the clip is cut so the connection wait isn't in it); the laugh check is now always first, so the funniest moment lands before second 10.

### Timeline
- **Sun Nov 29 – Tue Dec 1:** account prep above. Record 3–5 takes on Dec 1. Rotate the Speko key and set the spend limit.
- **Wed Dec 2, 9:30am ET:** X post, then LinkedIn about 2 hours later (see section 4).
- **Dec 2, all day:** answer every reply within the first 2 hours. The first hour of replies matters most for reach.
- **Dec 3:** deadline day. Send Bek the links. Do not wait for this day to post.

---

## 1. Hooks (first 3 seconds)

| # | Hook (visual + line) | Curiosity | Surprise | Clarity | Emotion | Shareable |
|---|---|---|---|---|---|---|
| A | Cursor clicks **"I'm not a robot"**. Officer: *"You clicked 'I'm not a robot.' Bold claim."* Text: *the checkbox now interviews you* | 5 | 4 | 5 | 4 | 5 |
| B | Cold open on the result: *"Your laugh came back eighty-one percent forced."* Text: *an AI just rated my laugh* | 5 | 5 | 3 | 5 | 4 |
| C | Text only: *"I failed a test proving I'm human."* over the red BOT SUSPECTED stamp | 4 | 4 | 4 | 5 | 5 |
| D | *"Bots beat humans at CAPTCHAs now. So I replaced the checkbox."* (talking head) | 4 | 3 | 5 | 2 | 3 |
| E | *"POV: you click 'I'm not a robot' in 2026"* (meme format) | 4 | 4 | 4 | 3 | 4 |
| F | Officer: *"Laugh for me. A real one."* Hard cut to you, laughing awkwardly | 4 | 4 | 3 | 5 | 4 |

**Primary: A**, with B's line as the payoff at 0:12–0:18. A is understood by anyone on earth in under a second (everyone knows that checkbox), and the officer's line delivers the twist before second 3. **Backup for a second post or A/B on LinkedIn: C** (identity plus failure is the most commentable frame).

---

## 2. The video (vertical 9:16, 35–45 s)

| Time | Picture | Sound | On-screen text |
|---|---|---|---|
| 0.0–1.0 | Landing page, cursor or finger hits the checkbox | click | **the checkbox now interviews you** |
| 1.0–3.5 | Spinner, then the interview screen; officer card lights up | *"Department of Human Verification… You clicked 'I'm not a robot.' Bold claim."* | (app captions do the work) |
| 12–19 | Check two + your answer (keep it short and specific) → "Scanning." → number on the meter | your voice, office ambience, officer | — |
| 3.5–12 | **"Check one: Laugh for me. A real one."** You laugh (it will be forced, and that's the point). "Scanning." → officer reads the real laugh number. Meter drops red. Optional 1.2× zoom on the LAUGH chip | officer | **{laugh_pct}% forced** |
| 19–27 | Fast cuts: check three ("I AM NOT A ROBOT" in the requested emotion), check four (toe-stub noise) | you | — |
| 27–36 | Processing screen (1 s), then the **stamp thunk**, score, officer reads the verdict note aloud | officer TTS verdict | — |
| 36–42 | You look at camera, or text: *"I'm a human. Allegedly. Can you pass?"* + URL | — | **{short link}** |

### Recording instructions
1. **Desktop Chrome + wired headphones.** Headphones stop the officer's voice from leaking into your mic, which makes the scanner cleaner and the officer's captions more accurate.
2. Narrow the Chrome window to about 430 × 930 so the layout is phone-shaped (or record full screen and crop to 9:16 later).
3. Record with **OBS 30+** (macOS ScreenCaptureKit source captures Chrome's audio) plus your mic as a second track. Optional: a small round face-cam bubble in a corner. Real faces raise trust and watch time.
4. Do **3–5 real takes** (about $0.15 each). Pick the funniest *real* one. Never edit the numbers; the app shows exactly what the scanner returned.
5. Play it straight. The comedy comes from you trying earnestly and the officer being unimpressed.
6. Export 1080 × 1920, H.264, 30 fps, under 45 s. Keep the app's captions visible; most people watch muted.

### Editing
- Cut the dead air while "Scanning." runs (jump cuts), but keep one beat of silence before the laugh verdict.
- Burn in the first-frame text (row 0.0–1.0).
- Final frame: the stamp plus the URL, held for 2 seconds.
- If you send me the raw recording, I can do the cuts, text and export with ffmpeg here.

---

## 2b. The twist: an AI takes the same test

The experiment is built and has run (`npm run experiment:ai`, results in `experiments/`). It sends Speko TTS voices through the identical pipeline: same prompts, same 16 kHz WAV format, same scanner questions, same scoring formula.

**Run on Nov 29 (6 voices, same four answers written by an LLM):** all six passed, with final scores of 77 to 80 (voice 80 to 86, answers 72 to 76). The scanner did see differences in the laugh (its "genuine laugh" probability was 12% to 38% for the synthetic laughs), but the formula gives laughs only partial weight, so the AI still passed.

**What this means for the post:** the honest headline is not "the scanner catches AI". It is **"I built a CAPTCHA that tries to catch AI. AI passed it."** That is a real, slightly funny, slightly alarming result, and it is also true to what the page says (it is a parody, not a detector).

**Before using it publicly you need real human results under the same scoring.** The numbers from earlier human runs used an older formula and can't be compared. Do this:
1. Run 3 to 5 real interviews (you plus friends, with their consent) on the live site.
2. Pull each person's per-check scores from the logs (`"evt":"scan"` lines include the raw signals) or from the receipt screenshots.
3. Compare. Only then pick the video line that matches what happened:
   - AI scored higher than the humans: *"The AI got {x}%. I got {y}%."*
   - Similar: *"An AI and I got the same score."*
   - Humans scored higher: *"Real people beat the AI by {n} points."* (also fine)

Never write the reveal before you have the data.

**Video structure with the twist (35 to 45 s):**
| Time | Beat |
|---|---|
| 0 to 3 | Hook: the checkbox plus "I failed a test proving I'm human." |
| 3 to 12 | Real interrogation: "Laugh for me. A real one." Your laugh, Pruitt's reaction |
| 12 to 23 | The scanner: the real number appears and Pruitt reads it out |
| 23 to 33 | **The twist:** the same test, taken by an AI voice (screen recording of the experiment run). Show the real score |
| 33 to 42 | "Your humanity is under review. Can you pass?" plus the link |

Public caveat to state in the post or first reply: the score is entertainment. Accents, speech differences, shyness and microphones change it, and it says nothing about anyone's humanity.

---

## 3. Posts

### X (main post with video)

> Bots beat humans at CAPTCHAs now.
>
> So I replaced the checkbox with a 90-second voice interview. It doesn't just hear what you say. It scores how you sound.
>
> My laugh came back {laugh_pct}% fake. I got "{label}".
>
> Can you pass?
>
> built on @speko_ai · challenge from @beknabdik

**Reply 1 (link; X down-ranks links in the main post):**
> Take the test (mic on, 90 sec): {url}?utm_source=x&utm_medium=social&utm_campaign=launch

**Reply 2 (how it works, for builders):**
> How it works: a Speko voice agent runs the interview. After each answer, the clip goes to Speko's audio evaluator, which returns calibrated probabilities (scripted? is the laugh real? did you actually sound furious?). The officer gets those numbers mid-call and reads them back. Code: {github_url}

**Reply 3 (participation):**
> Post your score and your officer's note below. I'll reply to every case file.

### LinkedIn

> I failed a test proving I'm human.
>
> Context: researchers at UC Irvine found bots now solve CAPTCHAs faster and more accurately than people do. So I built the obvious replacement: the "I'm not a robot" checkbox now starts a 90-second voice interview with a very tired government officer.
>
> It's a joke. The tech underneath isn't:
> → A Speko voice agent runs the interview in real time
> → After every answer, Speko's audio evaluator scores *how* you sounded: is the laugh real, do you sound scripted, did you actually sound furious when asked
> → The officer gets those numbers mid-call and reads them back to you
> → Your answers lose points for sounding like a LinkedIn post. Yes, really.
>
> My score: {score}%. Classification: {label}. Officer's note: "{line}"
>
> Try it (90 seconds, mic on): {url}?utm_source=linkedin&utm_medium=social&utm_campaign=launch
>
> Post your score in the comments. I'll read every case file.
>
> Built in three days for a challenge from @Bek Abdik, on @Speko.

(Type the @ and pick the Speko company page and Bek's profile from LinkedIn's suggestions so they become real tags.)

### Email to Bek (when live)

> Hi Bek,
>
> It's live: "I'm Not a Robot", a voice CAPTCHA. The checkbox starts a 90-second voice interview, and Speko's audio evaluator scores *how* you sound after every answer. The officer reads the numbers back mid-call.
>
> X: {x_url}
> LinkedIn: {li_url}
> Try it: {url}
> Code: {github_url}
>
> Speko pieces: cascade agent + per-session variables, Router audio Evaluations fed back into the live call via sendChatMessage, routed /v1/complete judge, /v1/synthesize verdict, Voice Library casting, outcomes and extraction, Sessions API for reporting. I'll send the numbers after 72 hours.
>
> Best,
> Ilyas

---

## 4. Distribution (organic only)

| When | Where | What | Notes |
|---|---|---|---|
| Launch, 0h | X | Main post + 3 replies | Stay online for 2 hours and reply to everyone, in the officer's voice when it fits ("Case file received.") |
| +2h | LinkedIn | Post with native video | Reply to every comment in the first hour |
| +3h | Speko Discord (showcase channel, if one exists) | Short builder note + link | It's their community, so frame it as "built on your evaluations endpoint" |
| +4h | Hacker News | `Show HN: The CAPTCHA checkbox now interviews you by voice` | Link the site; first comment explains the scoring and states its limits honestly |
| Day 1–2 | r/InternetIsBeautiful | Site link | Fits the sub (free, no signup). Read the rules first; one post only |
| Sat Dec 5 | r/webdev *Showoff Saturday* | Builder angle | Saturday only |
| Day 2 | X + LinkedIn follow-up | "I made AI voices take the human test. Here's how they scored." | From `npm run experiment:ai`, with real results only |
| Day 3 | X | "After {n} interviews, the most common classification is {x}" | From real logs |

Rules: no engagement pods, no bought anything, no mass DMs. Telling a few friends who would actually enjoy it is fine; asking strangers for likes is not.

---

## 5. Measurement

**Product funnel** (first-party `/api/track` events, one JSON line each in the host logs, plus PostHog if `POSTHOG_KEY` is set):
`page_view` (by `utm_source` / `ref`) → `checkbox_clicked` → `session_started` (or `mic_denied`) → `first_officer_audio` (latency ms) → `scan_completed` (latency ms, humanity) → `session_ended` (reason, checks reached) → `verdict_shown` (score, passed) → `share_clicked` (channel) → `share_page_view` (viral loop).

**Voice quality and cost:** time to first officer audio, scan latency, `scan_failed` rate, sessions per completed verdict, minutes and estimated cost (`npm run report`, from the Speko Sessions API), and Speko's post-call `outcomes` (completed / abandoned / refused).

**Social:** views, likes, replies, reposts, quotes and link clicks per post. Screenshot X and LinkedIn analytics at 24h and 72h.

Keep social numbers and product numbers separate in the report. Likes are not users.

---

## 6. Growth report template (fill at 72h)

1. **Built:** …
2. **Hypothesis tested:** failing a humanity test plus a machine judging your tone is shareable.
3. **Published:** links, times.
4. **Organic engagement:** per platform, with screenshots.
5. **Tried the product:** visits → clicks → completed interviews → shares, by source.
6. **What users said:** real quotes, with permission for anything identifiable.
7. **Worked:** …
8. **Failed:** …
9. **Next test:** …
