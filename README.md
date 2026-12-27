# BolKeKaro

**Bol do. 2 minute mein shuru.**
Built for the **Sarvam Year-End Hackathon 2026** (Resolution 05: *Stop Procrastinating*).

- **Live Demo (Demo Sample mode / Judge BYO Key):** [https://bolkekaro.vercel.app](https://bolkekaro.vercel.app)
- **GitHub Repository:** [https://github.com/vikassharma270907-alt/bolkekaro](https://github.com/vikassharma270907-alt/bolkekaro)

Turn one messy spoken or typed Hinglish excuse into:
1. **Calibrated triage** (`sarvam-prism`: should you act now, blocker type, starting friction)
2. **One 2-minute micro-step + copy-ready draft** (`sarvam-105b-conversations`)
3. **A spoken voice nudge** (`bulbul:v4-flash`)
4. **Regional language switching** (`mayura:v1`: all 10 Indian languages `hi-IN`, `bn-IN`, `ta-IN`, `te-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `mr-IN`, `pa-IN`, `od-IN` + `en-IN` and Hinglish; note Odia uses `od-IN`, not `or-IN`)

All behind server-side Next.js Route Handlers with zero-credit **Demo Sample** mode and SHA-256 caching so judges can test instantaneously without burning credits.

## Architecture

```mermaid
flowchart LR
    U["Browser<br/>Voice (<=15s) or Text"] --> STT["/api/transcribe<br/>saaras:v4 (codemix)"]
    U --> UNB["/api/unblock"]
    STT --> UNB
    UNB --> PRISM["sarvam-prism<br/>POST /v2/systemone"]
    PRISM --> LLM["sarvam-105b-conversations<br/>POST /v2/chat/completions"]
    LLM --> UI["Action Card<br/>2-min Timer + Draft"]
    UI --> TTS["/api/speak<br/>bulbul:v4-flash (mp3)"]
    UI --> TR["/api/translate<br/>mayura:v1 (modern-colloquial)"]
```

## Sarvam AI Stack

| Route | Model | Endpoint | Purpose |
| :--- | :--- | :--- | :--- |
| `POST /api/transcribe` | `saaras:v4` (`codemix`) | `POST /speech-to-text` | Converts <=15s voice excuses into code-mixed text with keyterm prompting |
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
npm run smoke          # Dry-run schema check across all 5 Sarvam contracts (0 credits)
SARVAM_API_KEY=... npm run smoke:live   # Live single-call test (add --audio=clip.wav for STT)
```

## Security & Credit Guards

- Zero `NEXT_PUBLIC_SARVAM_*` env vars.
- SHA-256 in-memory LRU cache (max 100 entries) stops repeat clicks from re-billing.
- Input caps: audio <= 2 MB (~15s), excuse <= 400 chars, TTS <= 200 chars, translate <= 500 chars.
- Per-IP limit: 18 live calls per 10 minutes.
- Safe error mapping for `400`, `402` (out of credits), `403` (bad key), `429`, and `15s` timeouts without echoing keys or raw upstream headers.

## 2-Minute Demo Script

1. **0:00-0:15 (Hook):** "We always know what to do, we just freeze starting. BolKeKaro turns one messy Hinglish excuse into a 2-minute start."
2. **0:15-0:40 (Capture):** Pick the *Exam prep block* note (or record a 5s Hinglish excuse with `saaras:v4`).
3. **0:40-1:05 (Pipeline Trace):** Point at `sarvam-prism` calibrated triage (`86% act now`, friction `8 → 2/10`) feeding `sarvam-105b-conversations`.
4. **1:05-1:35 (Action Card):** Start the 2-minute timer, copy the WhatsApp draft, hit `bulbul:v4-flash` spoken nudge, and flip to `Marathi · MR` or `Tamil · TA` via `mayura:v1`.
5. **1:35-1:55 (Judges):** Open **Judge BYO Key** to show zero-credit sample mode, SHA-256 caching, and memory-only BYO key support.

## Known Limits

- Live API verification requires a valid `SARVAM_API_KEY`; without one, `/api/unblock` falls back to honest Demo Sample mode while `/api/transcribe`, `/api/speak`, and `/api/translate` return clear `401` notices.
- `done` streak counter and extra translations live in React session state (no database needed for the MVP).
