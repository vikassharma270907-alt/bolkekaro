# BolKeKaro

Speak your excuse in Hinglish or an Indian language, get one 2-minute micro-step plus a copy-ready draft.

- **Track:** Stop Procrastinating (Sarvam Year-End Hackathon 2026)
- **Live:** https://bolkekaro.vercel.app/
- **Demo video:** https://youtu.be/103sMzOc2kY
- **GitHub:** https://github.com/vikassharma270907-alt/bolkekaro

## Try in 30 seconds

1. Open the live demo at https://bolkekaro.vercel.app/.
2. Pick a **0-credit sample voice note** (`Exam prep block` is pre-selected; **Demo Sample** is a badge, not a button) and click **Break it down →** — no API key needed.
3. Or click **Judge BYO Key** in the top bar, paste your key, and click **Use for session** (React memory only — never stored in `localStorage` or cookies; clears on refresh).
4. Speak or type one excuse (**Record voice (<=15s)**, toggle **Raw STT** / **Dictate ON** for **Dictate clean (<=15s)**, **Scan PDF/photo**, or **Match pattern**), then click **Break it down →** → **See my 2-minute step →** (or **Skip to action →**) to get your micro-step (**Start 2-min timer** / **Mark done**), ready draft (**Copy draft**), and spoken nudge (**Play nudge** with a key, or **Preview** in Demo Sample mode).

## Sarvam products used (11)

| Product | Where used | File/path in repo |
| :--- | :--- | :--- |
| `saaras:v4` (Speech-to-Text, `codemix`) | Converts `<=15s` voice excuses into code-mixed text with keyterms | `src/app/api/transcribe/route.ts`, `src/lib/sarvam.ts` |
| `dictate-v1-2026-11-05` (Dictate) | Polishes voice input into clean text with vocabulary corrections (**Dictate ON**) | `src/app/api/dictate/route.ts`, `src/lib/sarvam.ts` |
| `sarvam-vision-v1` (Document AI) | Parses stuck PDFs, bills, or photos (`<=4 MB`) into text (**Scan PDF/photo**) | `src/app/api/doc-parse/route.ts`, `src/lib/sarvam.ts` |
| `embeddinggemma-2` (Token Factory Embeddings) | Matches excuses semantically to starter patterns on demand (**Match pattern**) | `src/app/api/similar/route.ts`, `src/lib/sarvam.ts` |
| `sarvam-prism` (System One Decisions) | Batched `noul` + `choice` + `score` procrastination triage | `src/app/api/unblock/route.ts`, `src/lib/sarvam.ts` |
| `sarvam-105b-conversations` (Chat Completions v2) | Generates 1 two-minute micro-step, copy-ready draft, and `<=160`-char nudge | `src/app/api/unblock/route.ts`, `src/lib/sarvam.ts` |
| `bulbul:v4-flash` (Text-to-Speech) | Synthesizes MP3 spoken nudge with explicit `model`, `language_code`, and `speaker` | `src/app/api/speak/route.ts`, `src/lib/sarvam.ts` |
| `mayura:v1` (Translate) | Translates output across 10 Indian languages + `en-IN` (`modern-colloquial`; Odia is `od-IN`) | `src/app/api/translate/route.ts`, `src/lib/sarvam.ts` |
| `dubbing` (Content Studio) | Dubs a video/audio file into multiple Indian languages with export options | `src/app/api/content-studio/route.ts`, `src/lib/content-studio.ts` |
| `voice-agents` (Samvaad) | Deploys an AI calling agent and places instant outbound calls | `src/app/api/voice-agents/route.ts`, `src/lib/voice-agents.ts` |
| `cowork` (Agentic workspace) | Documented workflow: reusable agents with Connectors to Gmail/Slack/GitHub/Notion | `README.md` (integration pattern below) |

## Architecture

Input text / voice (`saaras:v4` or `dictate-v1-2026-11-05`) / PDF-photo (`sarvam-vision-v1`) -> Prism triage (`sarvam-prism`) -> 105B Conversations micro-step (`sarvam-105b-conversations`) -> Bulbul voice (`bulbul:v4-flash`) + Mayura translation (`mayura:v1`), plus on-demand Embeddings matching (`embeddinggemma-2`) on Step 1.

```mermaid
flowchart LR
    U["Browser<br/>Voice / PDF / Photo / Text / Video"] --> STT["/api/transcribe<br/>saaras:v4 (codemix)"]
    U --> DICT["/api/dictate<br/>dictate-v1-2026-11-05"]
    U --> DOC["/api/doc-parse<br/>sarvam-vision-v1 (Doc AI)"]
    U --> SIM["/api/similar<br/>embeddinggemma-2 (Token Factory)"]
    U --> CS["/api/content-studio<br/>dubbing / voice cloning"]
    U --> VA["/api/voice-agents<br/>deploy agent / place call"]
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

## Sarvam AI Stack (8 APIs)

| Route | Model | Endpoint | Purpose |
| :--- | :--- | :--- | :--- |
| `POST /api/transcribe` | `saaras:v4` (`codemix`) | `POST /speech-to-text` | Converts <=15s voice excuses into code-mixed text with keyterm prompting |
| `POST /api/dictate` | `dictate-v1-2026-11-05` | `POST /v2/dictate` | Polishes messy speech into a clean message with vocabulary corrections |
| `POST /api/doc-parse` | `sarvam-vision-v1` | `POST /doc-ai/v1/job/parse` | Parses stuck PDFs/bills/photos (<=4 MB) into text for instant 2-min triage |
| `POST /api/similar` | `embeddinggemma-2` | `POST /v2/embeddings` | Matches excuses semantically to starter patterns via Token Factory |
| `POST /api/unblock` (step 1) | `sarvam-prism` | `POST /v2/systemone` | Batched `noul` + `choice` + `score` triage in one call |
| `POST /api/unblock` (step 2) | `sarvam-105b-conversations` | `POST /v2/chat/completions` | Generates 1 crisp 2-minute step, a ready draft, and a <=160-char spoken nudge |
| `POST /api/speak` | `bulbul:v4-flash` | `POST /text-to-speech` | Speaks the nudge in MP3 using explicit `model`, `language_code`, and `speaker` |
| `POST /api/translate` | `mayura:v1` | `POST /translate` | Switches output across all 10 Indian languages (`hi-IN`, `bn-IN`, `ta-IN`, `te-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `pa-IN`, `od-IN`) + `en-IN` (`modern-colloquial`; Odia uses `od-IN`, not `or-IN`) |

All requests authenticate with the `api-subscription-key` header (never `Authorization: Bearer`).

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

## Verification

```bash
npm run typecheck      # Strict TypeScript check
npm run build          # Production Next.js build
npm run smoke          # Dry-run schema check across all 8 Sarvam contracts (0 credits)
SARVAM_API_KEY=... npm run smoke:live   # Live single-call test (add --audio=clip.wav for STT)
```

## Security & Credit Guards

- Zero `NEXT_PUBLIC_SARVAM_*` env vars.
- SHA-256 in-memory LRU cache (max 100 entries) stops repeat clicks from re-billing.
- Input caps: audio <= 2 MB (~15s for `/api/transcribe` and `/api/dictate`), document <= 4 MB (PDF/PNG/JPEG/WebP for `/api/doc-parse`), excuse <= 400 chars, TTS <= 200 chars, translate <= 500 chars.
- Per-IP limit: 18 live generation calls per 10 minutes (plus a separate 60 polls per 10 minutes cap for `GET /api/doc-parse?jobId=...`).
- Safe error mapping for `400`, `402` (out of credits), `403` (bad key), `404`, `409`, `413`, `429`, and `15s` timeouts without echoing keys or raw upstream headers.

## 2-Minute Demo Script

1. **0:00-0:15 (Hook):** "We always know what to do, we just freeze starting. BolKeKaro turns one messy Hinglish excuse into a 2-minute start."
2. **0:15-0:40 (Capture):** Pick the *Exam prep block* note (or record a 5s Hinglish excuse with `saaras:v4`).
3. **0:40-1:05 (Pipeline Trace):** Point at `sarvam-prism` calibrated triage (`86% act now`, friction `8 → 2/10`) feeding `sarvam-105b-conversations`.
4. **1:05-1:35 (Action Card):** Start the 2-minute timer, copy the WhatsApp draft, hit `bulbul:v4-flash` spoken nudge, and flip to `Marathi · MR` or `Tamil · TA` via `mayura:v1`.
5. **1:35-1:55 (Judges):** Open **Judge BYO Key** to show zero-credit sample mode, SHA-256 caching, and memory-only BYO key support.

## Known Limits

- Live API verification requires a valid `SARVAM_API_KEY`; without one, `/api/unblock` and `/api/similar` fall back to honest Demo Sample mode while `/api/transcribe`, `/api/dictate`, `/api/doc-parse`, `/api/speak`, and `/api/translate` return clear `401` notices.
- `done` streak counter and extra translations live in React session state (no database needed for the MVP).
