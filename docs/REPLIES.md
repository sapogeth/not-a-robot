# Replies that sound like a person

Rules before you copy anything:
- **Never paste a reply as written.** Change a word, add one real detail from their comment. Two identical replies in one thread look like a bot, which is a bad look for a bot-detector launch.
- **Reply to what they said, not to "engagement".** If you have nothing real to say, a like is better than "Thanks!".
- Short. One to two sentences. Lowercase is fine on X. No em dashes, no "Great question!", no "I'd love to hear", no hashtags, no emoji walls (one is fine).
- `{braces}` = fill in with something real. Never invent a number, a user or a result.
- Answer within the first 2 hours when you can. Those replies decide how far the post travels.

---

## A. Replies on your own launch post

### They share their score
- failed. {score}% lol. what did he say about you?
- {score}%?? i got {your_score}. ok i'm taking the appeal
- "{officer line they quoted}" is exactly the kind of thing he says. did the laugh check get you too?
- pass or not, that's a real result. he's unbearable though, right
- (if they passed) respect. he's never that nice to me

### "Is this actually detecting AI / bots?"
Be honest. This is the question that can hurt you if you dodge it.
- no, it's a parody. the score rates how you sound (expressive, scripted, did you do the thing). a good AI voice can pass. i ran 3 of them through it and they all did
- it can't tell humans from bots, and it says so on the page. the fun part is a machine commenting on your laugh in real time

### "How does it work / what's the stack?"
- speko voice agent runs the interview. after each answer the clip goes to their audio evaluator, which gives back probabilities, and the officer reads one out loud mid call. code's here: {github_url}
- (builder asking for detail) the tricky part was feeding scanner results back into a live call. i send them as a typed turn with sendChatMessage and the agent reacts. happy to write it up if useful

### "My mic didn't work / it errored"
- sorry about that. which browser / phone? chrome on desktop is the most reliable right now
- thanks for telling me. did it get past the checkbox or fail right away?
- (once you fix it) fixed, should work now if you want another shot

### "Is it recording me?"
- the app doesn't store audio. clips go to Speko for scoring and the call goes through their voice platform, which keeps transcripts per their data settings. it's stated on the page before the mic turns on

### "That's creepy / don't like the AI judging my voice"
- fair. it's a joke, not a verdict on anyone, and it only runs if you click the box. nothing happens until you do

### "Cool but what's the point?"
- mostly to see if a voice AI could be funny instead of helpful. also a test of how far audio evaluation can go beyond transcripts

### Troll / "this is dumb"
- you may be right. try it and tell me how he roasts you
- (or say nothing. you don't have to answer everything)

### Someone quote posts you with a joke
- ok that's better than my post
- {react to the specific joke in your own words}

---

## B. Replies to Bek and Speko (only if they engage)

- (Bek likes or replies) thanks bek. any feedback on the build is more useful to me than likes, so say if something broke
- (Bek asks a question) answer it fully and first, even before other replies
- (Speko reposts) appreciate it. the audio evaluations endpoint did the heavy lifting here, it's underrated

Don't tag them again in replies. They're already tagged on the post.

---

## C. Warm-up replies on other people's posts (Nov 29 – Dec 1)

Not scripts to paste: shapes. Each must name something specific from their post.

- **Someone ships a voice AI demo:** the {specific moment} is the part that sold it for me. what are you doing about latency on the first reply?
- **Someone shares a voice AI benchmark / opinion:** i saw something similar when {real thing you saw}. curious if you've tried {specific thing}
- **A builder asks for help:** short real answer from something you actually know, e.g. a Go streaming or React hook detail from your SDK work
- **A post about CAPTCHAs, bots or AI voices:** one honest sentence and no link. Do not promote your demo in other people's threads before launch. Link only if they ask

Aim: 3 to 5 a day, each worth reading on its own.

---

## D. LinkedIn comment replies

Same rules, slightly longer, still plain.

- (they share a score) {score}%, so you passed. the officer is harder on people who rehearse their answers. did yours come out scripted?
- (a recruiter / founder says it's clever) thanks. the part i care about is the scanner callout mid-call. that's the thing a transcript-only bot can't do
- (someone asks about the stack) voice agent on Speko, audio evaluation per answer, an LLM for the content score, TTS for the verdict. repo: {github_url}
- (a critical comment) fair point on {their specific point}. i'd rather hear it now than after launch

---

## E. Sending the link to people (not mass messages)

Only to people who would actually enjoy it, one at a time, written for them:

> hey {name}, made a silly thing, a voice captcha that interviews you and scores your laugh. 90 seconds, mic on. tell me your score? {url}?utm_source=dm&ref={name}

Ten messages like this to real friends is fine. A hundred is spam. Don't ask for likes or reposts.

---

## F. Follow-up posts that earn replies (days 2 and 3)

Only with real data:
- "an AI voice took the human test. it passed with {n}%. my own score: {x}%." (from `npm run experiment:ai`)
- "after {n} interviews, the most common classification is {label}." (from the logs)
- "best officer's note so far: '{real line}'" (ask the person for permission before posting their note)
