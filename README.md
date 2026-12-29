# BolKeKaro

Speak your excuse in Hinglish or an Indian language, get one 2-minute micro-step plus a copy-ready draft.

- **Track:** Stop Procrastinating (Sarvam Year-End Hackathon 2026)
- **Live:** https://bolkekaro.onrender.com/ (Render, primary) · Backup if Render fails to load: https://bolkekaro.vercel.app/ (Vercel)
- **Demo video:** https://youtu.be/103sMzOc2kY
- **GitHub:** https://github.com/vikassharma270907-alt/bolkekaro

## Try in 30 seconds

1. Open the live demo at https://bolkekaro.onrender.com/ (backup mirror if Render fails to load: https://bolkekaro.vercel.app/).
2. Pick a **0-credit sample voice note** (`Exam prep block` is pre-selected; **Demo Sample** is a badge, not a button) and click **Break it down ->** — no API key needed.
3. Or click **Judge BYO Key** in the top bar, paste your key, and click **Use for session** (React memory only — never stored in `localStorage` or cookies; clears on refresh).
4. Speak or type one excuse (**Record voice (<=15s)**, toggle **Raw STT** / **Dictate ON** for **Dictate clean (<=15s)**, **Scan PDF/photo**, or **Match pattern**), then click **Break it down ->** -> **See my 2-minute step ->** (or **Skip to action ->**) to get your micro-step (**Start 2-min timer**, **Focus mode** with gentle completion chime, **Mark done** + downloadable PNG **Win Card**), ready draft (**Copy draft** or **Send on WhatsApp**), spoken nudge (**Play nudge** with a key, or **Preview** in Demo Sample mode), and the **Accountability Hub** drawer (**11/11 Sarvam products**).
5. Click the **done / streak pill** in the top bar to view your daily IST streak and completed wins log (persists in Postgres when `DATABASE_URL` is configured, with automatic `localStorage` fallback when unset).

## Sarvam AI Stack (11 products, 13 API contracts)

| Product | Route | Model / Service | Endpoint & Auth | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| Saaras | `POST /api/transcribe` | `saaras:v4` (`codemix`) | `api.sarvam.ai/speech-to-text` (`api-subscription-key`) | Converts `<=15s` voice excuses into code-mixed text with keyterm prompting |
| Dictate | `POST /api/dictate` | `dictate-v1-2026-11-05` | `api.sarvam.ai/v2/dictate` (`api-subscription-key`) | Polishes messy speech into clean text with vocabulary corrections (`or-IN` for Odia) |
| Document AI | `POST/GET /api/doc-parse` | `sarvam-vision-v1` | `api.sarvam.ai/doc-ai/v1/job/parse` (`api-subscription-key`) | Parses stuck PDFs, bills, or photos (`<=4 MB`) into text for instant 2-min triage |
| Token Factory | `POST /api/similar` | `embeddinggemma-2` | `api.sarvam.ai/v2/embeddings` (`api-subscription-key`) | Matches excuses semantically to starter patterns on demand |
| Sarvam Prism | `POST /api/unblock` (step 1) | `sarvam-prism` | `api.sarvam.ai/v2/systemone` (`api-subscription-key`) | Batched `noul` + `choice` + `score` procrastination triage in one call |
| Sarvam 105B | `POST /api/unblock` (step 2) | `sarvam-105b-conversations` | `api.sarvam.ai/v2/chat/completions` (`api-subscription-key`) | Generates 1 crisp 2-minute step, a ready draft, and a `<=160`-char spoken nudge |
| Bulbul | `POST /api/speak` | `bulbul:v4-flash` | `api.sarvam.ai/text-to-speech` (`api-subscription-key`) | Synthesizes MP3 spoken nudge with explicit `model`, `language_code`, and `speaker` |
| Mayura / Translate | `POST /api/translate` | `mayura:v1` | `api.sarvam.ai/translate` (`api-subscription-key`) | Switches output across 10 Indian languages + `en-IN` (`modern-colloquial`; Odia is `od-IN`) |
| Content Studio | `POST/GET /api/content-studio` | Dubbing + Voice Cloning | `api.sarvam.ai/dubbing/jobs` & `/voices/create` (`api-subscription-key`) | Creates/starts/polls multi-language dubs (`or-IN` for Odia) and instant voice clones (`od-IN` for Odia) |
| Voice Agents (Samvaad) | `POST/GET /api/voice-agents` | Deployments, Outbounds, Analytics | `apps.sarvam.ai/api/{app-authoring,outbounds,analytics}/...` (`X-API-Key`) | Deploys accountability agents (`CreateDeployment`), places instant calls (`/outbounds`, `OutboundRequest`), and reads aggregate PII-stripped analytics |
| Cowork / Managed Agents | `POST/GET /api/cowork` | Managed Agents REST API | `chat.sarvamclaw.sarvam.ai/{v2/agents,v1/conversations,v1/responses}` (`Authorization: Bearer` + `X-Panja-Origin: managed_agents`) | Creates/deploys persistent accountability coach agents and runs multi-turn check-in sessions (`stream: false`) |

## Architecture

```mermaid
flowchart LR
    U["Browser<br/>Voice / PDF / Photo / Text"] --> STT["/api/transcribe<br/>saaras:v4 (codemix)"]
    U --> DICT["/api/dictate<br/>dictate-v1-2026-11-05"]
    U --> DOC["/api/doc-parse<br/>sarvam-vision-v1 (Doc AI)"]
    U --> SIM["/api/similar<br/>embeddinggemma-2 (Token Factory)"]
    U --> CS["/api/content-studio<br/>dubbing + voice cloning"]
    U --> VA["/api/voice-agents<br/>deploy / outbounds / analytics"]
    U --> CW["/api/cowork<br/>Managed Agents sessions"]
    U --> UNB["/api/unblock"]
    STT --> UNB
    DICT --> UNB
    DOC --> UNB
    UNB --> PRISM["sarvam-prism<br/>POST /v2/systemone"]
    PRISM --> LLM["sarvam-105b-conversations<br/>POST /v2/chat/completions"]
    LLM --> UI["Action Card<br/>2-min Timer + Draft"]
    UI --> TTS["/api/speak<br/>bulbul:v4-flash (mp3)"]
    UI --> TR["/api/translate<br/>mayura:v1 (modern-colloquial)"]
```

## Authentication Differences Across Sarvam APIs

- **Model APIs & Content Studio (`api.sarvam.ai`):** `api-subscription-key: <key>`
- **Voice Agents (`apps.sarvam.ai`):** `X-API-Key: <key>` (workspace API key from Voice Agents Settings)
- **Cowork / Managed Agents (`chat.sarvamclaw.sarvam.ai`):** `Authorization: Bearer <key>` **plus** `X-Panja-Origin: managed_agents`
- **Odia code gotcha:** `od-IN` for STT, TTS, Translate, and Voice Cloning; `or-IN` for Realtime STT, Dictate, and Dubbing.

## Judge Setup (BYO `SARVAM_API_KEY`)

1. **Recommended (local / Vercel):**
   ```bash
   cp .env.example .env.local
   # Add your key to SARVAM_API_KEY in .env.local
   npm install
   npm run dev
   ```
2. **In-browser session override:** Click **Judge BYO Key** in the top bar and paste your key. It is stored strictly in **React memory only**, sent over HTTPS via `x-sarvam-key`, never written to `localStorage`, cookies, or logs, and cleared on refresh.
3. **Zero-credit preview:** Leave `SARVAM_API_KEY` empty to test the full 3-step UX with 3 curated Hinglish/Tanglish Demo Samples (`0` credits used).

## Database, Google OAuth 2.0 & Render Deployment

- **Optional Postgres (`DATABASE_URL`):** Auto-creates `wins`, `users`, `sessions` (SHA-256 hashed tokens), and `presets` tables inside a serialized `pg_advisory_xact_lock` transaction. Enforces 4 KB JSON caps, 200-win / 30-preset per-owner caps, strict TLS verification by default, and 5s timeouts.
- **Zero-crash offline fallback:** Leaving `DATABASE_URL` unset keeps Demo Sample mode, Vercel previews, and `next build` working with `localStorage` persistence and honest status badges (`Saved locally` vs `Synced to Postgres`).
- **Clerk Auth + Google Sign-In & Organizations (`/login`, `/sign-up`):** Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL=/login`, and `NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up` to enable instant **Google Sign-In**, dedicated sign-up, header auth controls (`Sign in`, `Sign up`, `OrganizationSwitcher`, `UserButton`), and optional Clerk Organizations (non-forced; wins and presets remain scoped to each individual user account rather than shared across an org). When unset, `/login` cleanly falls back to the built-in PKCE Google OAuth 2.0 flow and `/sign-up` redirects to `/login`.
- **Google OAuth 2.0 + PKCE fallback (`/login`):** Standard Authorization Code + `S256` PKCE flow via `/api/auth/google` and `/api/auth/google/callback` using Node's `node:crypto`. Verifies `state` with `timingSafeEqual`, checks `email_verified`, stores hashed DB sessions (`HttpOnly; SameSite=Lax; Secure`), and migrates anonymous `bk_cid` wins/presets on sign-in.
  - Create an OAuth 2.0 Web Client in [Google Cloud Console](https://console.cloud.google.com/apis/credentials) with these Authorized Redirect URIs:
    - `https://bolkekaro.vercel.app/api/auth/google/callback`
    - `https://bolkekaro.onrender.com/api/auth/google/callback`
    - `http://localhost:3000/api/auth/google/callback`
  - Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SESSION_SECRET`, and `APP_URL` on Render/Vercel. Without them, `/login` honestly shows setup instructions and lets users continue anonymously.
- **New Features:**
  - **Momentum Insights:** 14-day IST streak heatmap, total minutes started, top excuse patterns, and language breakdown inside the Momentum Log.
  - **Shrink-It-Again Check-In:** `POST /api/shrink` cuts a stuck step into a 30-second micro-step (`sarvam-105b-conversations` or offline Hinglish fallback) with a 30s timer.
  - **Custom Excuse Presets:** `GET/POST/DELETE /api/presets` saves up to 30 reusable excuses and draft notes (`Postgres` + `localStorage`).
  - **Judge Tour & Shortcuts:** 1-click walkthrough of all 11 Sarvam products plus safe Step 3 keyboard shortcuts (`Space` timer, `F` focus, `D` mark done, `Esc` close).
- **One-click Render Blueprint (`render.yaml`):**
  - Web service `bolkekaro` (Node runtime, `plan: free`, `region: oregon`, `npm ci --include=dev && npm run build`, binds `0.0.0.0:${PORT:-3000}`, health check `/api/status`).
  - Managed Postgres `bolkekaro-db` (`plan: free`, `region: oregon`), automatically wired to `DATABASE_URL` via `fromDatabase` over Render's private network.
  - Set `SARVAM_API_KEY`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET` in the Render dashboard (`AUTH_SESSION_SECRET` auto-generates via Blueprint).

## Verification

```bash
npm run typecheck      # Strict TypeScript check
npm run build          # Production Next.js build
npm run smoke          # Dry-run schema check across all 13 Sarvam contracts (0 credits)
SARVAM_API_KEY=... npm run smoke:live   # Live test: Prism, 105B, Bulbul, Embeddings, Mayura (add --audio=clip.wav for STT)
```

## Security & Credit Guards

- Zero `NEXT_PUBLIC_SARVAM_*` env vars.
- `checkSameOrigin` protects shared server keys on write and polling routes.
- SHA-256 in-memory LRU cache (max 100 entries) stops repeat clicks from re-billing.
- Bounded body caps: audio `<= 2 MB` (`/api/transcribe`, `/api/dictate`), document `<= 4 MB` (`/api/doc-parse`), voice clone sample `<= 10 MB` (`/api/content-studio`), excuse `<= 400` chars, TTS `<= 200` chars, translate `<= 500` chars, Cowork turn `<= 800` chars.
- Per-IP limits: 18 live generation calls per 10 min + 60 poll/read requests per 10 min.
- **High-impact BYO guards:** `/api/voice-agents` deployments/outbound calls require a caller-provided `x-sarvam-key` unless `ALLOW_SERVER_VOICE_CALLS=1` is set; `/api/cowork` agent creation/deployment/sessions require a caller-provided `x-sarvam-key` unless `ALLOW_SERVER_COWORK_WRITES=1` is set.
- Voice Agents analytics returns aggregate counts/average duration only and strips raw `user_contact` PII.
- Safe error mapping without echoing API keys or raw upstream headers.

## 2-Minute Demo Script

1. **0:00-0:15 (Hook):** "We always know what to do, we just freeze starting. BolKeKaro turns one messy Hinglish excuse into a 2-minute start."
2. **0:15-0:40 (Capture):** Pick the *Exam prep block* note (or record a 5s Hinglish excuse with `saaras:v4`).
3. **0:40-1:05 (Pipeline Trace):** Point at `sarvam-prism` calibrated triage (`86% act now`, friction `8 -> 2/10`) feeding `sarvam-105b-conversations`.
4. **1:05-1:35 (Action Card):** Start the 2-minute timer, copy the WhatsApp draft, hit `bulbul:v4-flash` spoken nudge, and flip to `Marathi · MR` or `Tamil · TA` via `mayura:v1`.
5. **1:35-1:55 (Judges):** Open **Judge BYO Key** to show zero-credit sample mode, SHA-256 caching, and memory-only BYO key support, plus the `/api/content-studio`, `/api/voice-agents`, and `/api/cowork` API routes.

## Known Limits

- Live API verification requires a valid `SARVAM_API_KEY`; without one, `/api/unblock` and `/api/similar` fall back to honest Demo Sample mode while `/api/transcribe`, `/api/dictate`, `/api/doc-parse`, `/api/speak`, `/api/translate`, `/api/content-studio`, `/api/voice-agents`, and `/api/cowork` return clear `401` notices.
- In the **Accountability Hub**, Cowork, Voice Agents, and Content Studio run in honest zero-credit preview mode until you paste your own key in **Judge BYO Key** (`x-sarvam-key` is never saved to `localStorage`).
- Completed wins persist to Postgres whenever `DATABASE_URL` is configured (or `localStorage` automatically when unset); win history is scoped to an anonymous per-browser `clientId` with no account login required.
