# BolKeKaro

**Bol do. 2 minute mein shuru.**
Built for the **Sarvam Year-End Hackathon 2026** (Resolution 05: *Stop Procrastinating*).

- **Live Demo (Demo Sample mode / Judge BYO Key):** [https://bolkekaro.vercel.app](https://bolkekaro.vercel.app)
- **GitHub Repository:** [https://github.com/vikassharma270907-alt/bolkekaro](https://github.com/vikassharma270907-alt/bolkekaro)

Turn one messy spoken excuse, typed thought, or stuck PDF/photo into:
1. **Calibrated triage** (`sarvam-prism`: should you act now, blocker type, starting friction)
2. **One 2-minute micro-step + copy-ready draft** (`sarvam-105b-conversations`)
3. **A spoken voice nudge** (`bulbul:v4-flash`)
4. **Regional language switching** (`mayura:v1`: all 10 Indian languages `hi-IN`, `bn-IN`, `ta-IN`, `te-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `pa-IN`, `od-IN` + `en-IN` and Hinglish; note Odia uses `od-IN`, not `or-IN`)
5. **Clean voice polishing** (`dictate-v1-2026-11-05` via `POST /v2/dictate`: raw transcript vs clean message + vocabulary fixes)
6. **Semantic pattern matching** (`embeddinggemma-2` via Token Factory `POST /v2/embeddings`)
7. **Stuck PDF / photo parsing** (`sarvam-vision-v1` via Document AI `POST /doc-ai/v1/job/parse`)

All behind server-side Next.js Route Handlers with zero-credit **Demo Sample** mode and SHA-256 caching so judges can test instantaneously without burning credits.

## Architecture

```mermaid
flowchart LR
    U["Browser<br/>Voice / PDF / Photo / Text"] --> STT["/api/transcribe<br/>saaras:v4 (codemix)"]
    U --> DICT["/api/dictate<br/>dictate-v1-2026-11-05"]
    U --> DOC["/api/doc-parse<br/>sarvam-vision-v1 (Doc AI)"]
    U --> SIM["/api/similar<br/>embeddinggemma-2 (Token Factory)"]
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
