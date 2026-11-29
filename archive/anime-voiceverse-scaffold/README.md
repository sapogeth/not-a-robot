# Anime Voiceverse

A voice-first anime character conversation prototype built with Next.js and Speko's managed cascade voice agents.

## Current MVP scope

- One anime universe: Naruto (starter catalogue; replace or expand as licensing and content allow).
- Three character slots: Kakashi Hatake, Naruto Uzumaki and Sasuke Uchiha.
- Per-character Speko managed agent IDs, voices, prompts and knowledge bases.
- Story timeline selector.
- Canon and What If conversation modes.
- English and Japanese session language selection.
- Browser voice conversation through `@spekoai/client`.
- Server-side session creation. The long-lived Speko API key is never sent to the browser.
- Live transcript, connection state, mute and end-session controls.

This is a starting scaffold, not a deployed or connected product. It requires a Speko workspace, configured managed agents, and environment variables before voice sessions can work.

## Requirements

- Node.js 20.9+ (Node 22 recommended).
- npm 10+.
- A Speko account with an API key and managed cascade agents.

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

Fill `.env.local` with your server-side Speko API key and the managed agent IDs. Never prefix the Speko key with `NEXT_PUBLIC_`.

## Connect Speko

Read [`docs/SPEKO-AGENT-SETUP.md`](docs/SPEKO-AGENT-SETUP.md) before testing voice. Each selectable character must map to a real Speko agent ID. The UI can render without configured agents, but the server will return a clear configuration error when a user starts a session.

## Project structure

```text
src/
  app/
    api/voice-session/route.ts   # Server-side Speko session minting
    globals.css                 # Visual system
    layout.tsx
    page.tsx
  components/
    voiceverse-app.tsx           # Character picker and live conversation UI
  lib/
    catalog.ts                   # Anime / character catalogue
    server-characters.ts         # Server-only environment-to-agent mapping
docs/
  SPEKO-AGENT-SETUP.md
knowledge/
  character-knowledge-template.md
  kakashi-hatake.md              # starter canon notes with official source links
```

## Important Speko integration details

- The app uses `POST https://api.speko.dev/v1/sessions` with `mode: "cascade"` and a persisted `agentId`.
- The backend forwards only `transport`, `transportToken` and `transportUrl` to the browser.
- The browser connects with `VoiceConversation.create()` from `@spekoai/client`.
- Per-session variables set the selected story timeline and conversation mode. These variables must be present in the managed agent's prompt template.
- The `intent.language` is set server-side so Speko can select the appropriate language route. Configure `languageRouting` on the agent for the languages you expose in the UI.
- The browser SDK's `ConversationOverrides` are not used; the current docs state that they do not change agent behaviour. Session configuration belongs on the server.

## Prototype limitations / next work

1. Replace the abstract portrait placeholders with properly licensed artwork.
2. Configure and test each character's voice and Japanese / English language routes.
3. Review and expand `knowledge/kakashi-hatake.md`, then prepare fact-checked, original canon summaries for each character and timeline. Do not upload copied episode scripts or manga chapters.
4. Add persistent conversation memory only after the first voice loop is reliable.
5. Add rate limits and abuse controls before public distribution.
6. Add consent and deletion controls before storing transcripts or recordings.
7. Complete IP and voice-rights review before public or commercial release using existing anime identities.

## Commands

```bash
npm run dev
npm run typecheck
npm run lint
npm run build
```
