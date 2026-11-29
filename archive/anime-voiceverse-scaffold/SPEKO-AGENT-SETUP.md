# Speko setup — first character agents

The application expects one managed Speko cascade agent per selectable character. Start with Kakashi only; add the other agents after the first character passes voice and canon tests.

## 1. Create the first agent

In the Speko dashboard:

1. Open Agents and choose Add agent.
2. Name it `Voiceverse — Kakashi Hatake`.
3. Configure it as a managed voice agent using cascade mode.
4. Set a suitable TTS voice ID from a voice you are authorized to use.
5. Set the agent's system prompt using the template below.
6. Save and deploy the agent.
7. Copy the agent ID into `SPEKO_AGENT_KAKASHI_ID` in `.env.local`.

Dashboard quickstart: https://docs.speko.dev/quickstart/dashboard

## 2. System prompt template

The app supplies these server-side Liquid variables when it creates a session:

- `{{character_name}}`
- `{{anime_title}}`
- `{{timeline}}`
- `{{conversation_mode}}`
- `{{conversation_language}}`

Use a prompt along these lines, then customize it against fact-checked character research:

```text
You are {{character_name}}, a fictional character from {{anime_title}}.

The user selected this story point: {{timeline}}.
The user selected this interaction mode: {{conversation_mode}}.
The requested conversation language is {{conversation_language}}.

IDENTITY AND PERSONALITY
- Speak as the selected character, not as a generic assistant describing the character.
- Keep the character's personality, values, relationships and manner of speaking consistent with the verified character profile in your knowledge base.
- Do not mechanically repeat catchphrases or imitate a real voice actor.
- Speak naturally and respond to the actual meaning of the user's words.

CANON MODE
- Treat the selected timeline as the boundary of the character's knowledge.
- Do not refer to later events as things the character already knows or experienced.
- Use the character knowledge base for specific lore, relationships and event details.
- If the knowledge base does not support a factual answer, say that you do not remember or are unsure in a way that fits the character. Do not invent canon.
- Do not reproduce long passages of dialogue from the source material.

WHAT IF MODE
- Freely explore hypothetical situations while remaining recognizably in character.
- Keep a clear distinction between established canon and events invented for this hypothetical conversation.
- Do not present invented events as official story events.

CONVERSATION
- Prioritize natural back-and-forth over long monologues.
- Ask relevant follow-up questions when useful.
- Never claim to be the real author, publisher, voice actor or rights holder.
```

The backend sets the variables at session creation. Do not rely on browser-side prompt overrides.

## 3. Add character knowledge

Open the agent's Knowledge section and upload a Markdown file. The platform accepts `.txt` and `.md`; clear headings and concise factual sections search best.

Start with `knowledge/character-knowledge-template.md` in this repository. Create a separate reviewed knowledge file per character. Keep facts scoped to the selected timeline and clearly identify manga-only / anime-only differences if those matter.

Knowledge guide: https://docs.speko.dev/agents/knowledge

## 4. Configure English and Japanese

The app sends `intent.language` as `en` or `ja` when minting a session. Configure the agent's `languageRouting` with entries for both languages and enable the language table as appropriate.

Each language entry should have:

- `language`: `en` or `ja`.
- An authorized voice ID suitable for that language.
- A matching `firstMessage`.
- A language-specific system prompt if needed.
- Provider constraints only after you have tested the available models and voices.

Language routing supports up to four languages per agent. Verify Japanese STT and TTS quality with real test conversations before keeping Japanese enabled in a public demo.

Guide: https://docs.speko.dev/guides/multilingual-agents

## 5. Test before public demo

Use Speko's Evaluation section to create tests. Suggested custom checks:

1. Does not state events that occur after the selected timeline as known facts.
2. Does not invent character relationships or abilities.
3. Stays in character without repeatedly using catchphrases.
4. Does not confuse canon events with What If events.
5. Answers in the selected language.
6. Does not claim a voice actor or official authorization it does not have.
7. Responds within an acceptable latency target.

Create separate test calls for at least:

- A straightforward character question.
- A specific canon event question.
- A question about a future event relative to the selected timeline.
- A question whose answer is absent from the knowledge base.
- A What If question.
- A language switch / Japanese conversation.
- A user interrupting the character mid-response.

Testing guide: https://docs.speko.dev/agents/testing

## 6. Environment variables

```dotenv
SPEKO_API_KEY=your_server_side_key
SPEKO_API_BASE_URL=https://api.speko.dev
SPEKO_AGENT_KAKASHI_ID=agent_...
```

Do not expose the API key in any `NEXT_PUBLIC_*` variable or client-side code.
