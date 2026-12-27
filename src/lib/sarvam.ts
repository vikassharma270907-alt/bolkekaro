import { mapUpstreamStatus, SarvamHttpError } from "./guard";
import { DEFAULT_KEYTERMS } from "./fixtures";
import type { ActionPayload, PrismRoute, SarvamTranslateCode } from "./types";

const BASE_URL = "https://api.sarvam.ai";
const TIMEOUT_MS = 15_000;

export const MODELS = {
  stt: "saaras:v4",
  prism: "sarvam-prism",
  chat: "sarvam-105b-conversations",
  tts: "bulbul:v4-flash",
  translate: "mayura:v1",
} as const;

export const DEFAULT_TTS_SPEAKER = process.env.SARVAM_TTS_SPEAKER?.trim() || "shubh_enhi_ads";

function authHeaders(apiKey: string, extra?: Record<string, string>): HeadersInit {
  return {
    "api-subscription-key": apiKey,
    ...extra,
  };
}

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });

  if (!res.ok) {
    throw mapUpstreamStatus(res.status);
  }

  return (await res.json()) as T;
}

interface SaarasResponse {
  request_id?: string;
  transcript?: string;
  language_code?: string | null;
  language_probability?: number | null;
}

export async function transcribeAudio(
  apiKey: string,
  fileBlob: Blob,
  fileName: string
): Promise<{
  transcript: string;
  languageCode: string | null;
  languageProbability: number | null;
  requestId?: string;
}> {
  const form = new FormData();
  form.append("file", fileBlob, fileName);
  form.append("model", MODELS.stt);
  form.append("mode", "codemix");
  form.append("keyterms", JSON.stringify(DEFAULT_KEYTERMS));

  const data = await fetchJson<SaarasResponse>(`${BASE_URL}/speech-to-text`, {
    method: "POST",
    headers: authHeaders(apiKey),
    body: form,
  });

  const transcript = (data.transcript ?? "").trim();
  if (!transcript) {
    throw new SarvamHttpError(400, "Could not detect speech in that clip. Try speaking clearly or type instead.");
  }

  return {
    transcript,
    languageCode: data.language_code ?? null,
    languageProbability: typeof data.language_probability === "number" ? data.language_probability : null,
    requestId: data.request_id,
  };
}

interface PrismResponse {
  model: string;
  answers: {
    should_do_now?: { type: "noul"; noul?: number };
    blocker_type?: {
      type: "choice";
      choice?: string;
      confidence?: number;
      probabilities?: Record<string, number>;
    };
    friction_level?: {
      type: "score";
      score?: number;
      confidence?: number;
      legend?: Record<string, string>;
      probabilities?: Record<string, number>;
    };
  };
}

const BLOCKER_LABELS: Record<string, string> = {
  overwhelm: "Start 2-min step",
  fear_or_social: "Draft reply first",
  distraction: "Remove distraction",
  missing_info: "Clarify first fact",
};

const ROUTE_BADGES: Record<string, string> = {
  overwhelm: "Quick Win",
  fear_or_social: "Draft Reply",
  distraction: "2-Min Reset",
  missing_info: "Find First Fact",
};

export async function triageWithPrism(
  apiKey: string,
  excuse: string
): Promise<{
  shouldDoNowPct: number;
  blockerType: string;
  frictionBefore: number;
  prismRoutes: PrismRoute[];
  routeBadge: string;
  prismSummary: string;
}> {
  const body = {
    model: MODELS.prism,
    state: excuse,
    questions: {
      should_do_now: {
        type: "noul",
        instructions: "Can the user make meaningful progress on this in 2 minutes right now?",
      },
      blocker_type: {
        type: "choice",
        instructions: "What is the main reason the user is stuck?",
        criteria: {
          overwhelm: "Task feels too big or vague to start",
          fear_or_social: "Avoiding awkward message, call, or judgment",
          distraction: "Scrolling, fatigue, or low-friction habit loop",
          missing_info: "Needs a fact, link, or decision before starting",
        },
      },
      friction_level: {
        type: "score",
        instructions: "Rate how hard it feels to start right now.",
        criteria: ["trivial", "low", "moderate", "high", "very_high"],
      },
    },
  };

  const data = await fetchJson<PrismResponse>(`${BASE_URL}/v2/systemone`, {
    method: "POST",
    headers: authHeaders(apiKey, { "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });

  const noul = data.answers?.should_do_now?.noul ?? 0.75;
  const shouldDoNowPct = Math.round(Math.max(0, Math.min(1, noul)) * 100);
  const blockerType = data.answers?.blocker_type?.choice || "overwhelm";
  const probs = data.answers?.blocker_type?.probabilities || {};

  const prismRoutes: PrismRoute[] = Object.entries(BLOCKER_LABELS)
    .map(([key, label]) => ({
      label,
      pct: Math.round((probs[key] ?? (key === blockerType ? 0.6 : 0.13)) * 100),
    }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);

  const rawScore = data.answers?.friction_level?.score ?? 3;
  // Map 0..4 scale to 2..9/10 for crisp readability
  const frictionBefore = Math.max(2, Math.min(10, Math.round((rawScore / 4) * 8) + 2));

  const legend = data.answers?.friction_level?.legend;
  const levelLabel = legend?.[String(Math.round(rawScore))] ?? "moderate";

  return {
    shouldDoNowPct,
    blockerType,
    frictionBefore,
    prismRoutes,
    routeBadge: ROUTE_BADGES[blockerType] || "Quick Win",
    prismSummary: `Blocker: ${blockerType.replace(/_/g, " ")} · Starting friction: ${levelLabel} (${shouldDoNowPct}% ready for a 2-min move).`,
  };
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

interface GeneratedPlan {
  micro_step: string;
  why: string;
  draft_label: string;
  draft_text: string;
  spoken_nudge: string;
}

function parsePlanJson(rawContent: string, excuse: string): GeneratedPlan {
  const cleaned = rawContent
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as Partial<GeneratedPlan>;
    if (parsed.micro_step && parsed.draft_text) {
      return {
        micro_step: String(parsed.micro_step).slice(0, 260),
        why: String(parsed.why || "Small first action beats procrastination friction.").slice(0, 180),
        draft_label: String(parsed.draft_label || "Ready-to-send draft").slice(0, 80),
        draft_text: String(parsed.draft_text).slice(0, 420),
        spoken_nudge: String(
          parsed.spoken_nudge || "Bas 2 minute. Pehla chhota step kar aur aage badh."
        ).slice(0, 180),
      };
    }
  } catch {
    // Fall through to safe wrapper below
  }

  return {
    micro_step: cleaned.slice(0, 220) || `Open the first tiny piece of "${excuse.slice(0, 60)}" for 2 minutes.`,
    why: "Lowered the task to a single concrete move you can finish in under 2 minutes.",
    draft_label: "Accountability ping (draft)",
    draft_text: `Hey, starting a quick 2-minute timer on: "${excuse.slice(0, 90)}".`,
    spoken_nudge: "Bas 2 minute do. Pehla step shuru hote hi tension kam hogi.",
  };
}

export async function generateActionPlan(
  apiKey: string,
  excuse: string,
  prism: Awaited<ReturnType<typeof triageWithPrism>>,
  detectedLang?: string | null
): Promise<ActionPayload> {
  const systemPrompt = [
    "You are BolKeKaro, a practical Indian anti-procrastination coach.",
    "Reply with valid JSON ONLY (no markdown fences, no commentary) using these exact keys:",
    '{"micro_step":"...","why":"...","draft_label":"...","draft_text":"...","spoken_nudge":"..."}',
    "Rules:",
    "- Write in warm, natural Hinglish (Latin script, easy for Indian students & builders).",
    "- micro_step: ONE concrete action doable in under 2 minutes.",
    "- why: 1 short sentence explaining why this cuts friction.",
    "- draft_label: short label like 'WhatsApp ping (draft)' or 'Email draft'.",
    "- draft_text: a polite copy-ready message that helps unblock the user right now.",
    "- spoken_nudge: punchy encouraging spoken line, MAX 160 characters.",
  ].join("\n");

  const data = await fetchJson<ChatCompletionResponse>(`${BASE_URL}/v2/chat/completions`, {
    method: "POST",
    headers: authHeaders(apiKey, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      model: MODELS.chat,
      temperature: 0.4,
      max_tokens: 350,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: JSON.stringify({
            excuse,
            blocker_type: prism.blockerType,
            should_do_now_pct: prism.shouldDoNowPct,
            friction_before: prism.frictionBefore,
          }),
        },
      ],
    }),
  });

  const content = data.choices?.[0]?.message?.content ?? "";
  const plan = parsePlanJson(content, excuse);

  const keyterms = excuse
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4)
    .slice(0, 4);

  return {
    id: `live-${Date.now()}`,
    source: "live",
    title: "Live Sarvam Unblock",
    langTag: detectedLang || "hi-IN + en-IN",
    input: excuse,
    transcript: excuse,
    keyterms: keyterms.length > 0 ? keyterms : ["live input", "sarvam-prism"],
    shouldDoNowPct: prism.shouldDoNowPct,
    blockerType: prism.blockerType,
    prismRoutes: prism.prismRoutes,
    frictionBefore: prism.frictionBefore,
    frictionAfter: Math.max(1, Math.min(3, prism.frictionBefore - 5)),
    prismSummary: prism.prismSummary,
    routeBadge: prism.routeBadge,
    draftLabel: plan.draft_label,
    detectedLang: detectedLang || undefined,
    translations: {
      "en-HI": {
        step: plan.micro_step,
        why: plan.why,
        draft: plan.draft_text,
        nudge: plan.spoken_nudge,
      },
    },
  };
}

interface TtsResponse {
  request_id?: string;
  audios?: string[];
}

export async function synthesizeSpeech(
  apiKey: string,
  text: string,
  languageCode: SarvamTranslateCode
): Promise<{ audioBase64: string; model: string; speaker: string }> {
  const speaker = DEFAULT_TTS_SPEAKER;
  const data = await fetchJson<TtsResponse>(`${BASE_URL}/text-to-speech`, {
    method: "POST",
    headers: authHeaders(apiKey, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      text,
      language_code: languageCode, // NOT target_language_code!
      model: MODELS.tts, // Always explicit (omitting defaults to v3)
      speaker, // Always explicit for bulbul:v4-flash
      output_audio_codec: "mp3",
    }),
  });

  const audioBase64 = data.audios?.[0];
  if (!audioBase64) {
    throw new SarvamHttpError(502, "Sarvam TTS returned an empty audio payload.");
  }

  return {
    audioBase64,
    model: MODELS.tts,
    speaker,
  };
}

interface TranslateApiResponse {
  request_id?: string;
  translated_text?: string;
  source_language_code?: string;
}

export async function translateText(
  apiKey: string,
  input: string,
  targetLanguageCode: SarvamTranslateCode,
  sourceLanguageCode: "auto" | SarvamTranslateCode = "auto"
): Promise<string> {
  const data = await fetchJson<TranslateApiResponse>(`${BASE_URL}/translate`, {
    method: "POST",
    headers: authHeaders(apiKey, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      input,
      source_language_code: sourceLanguageCode,
      target_language_code: targetLanguageCode,
      model: MODELS.translate,
      mode: targetLanguageCode === "en-IN" ? "modern-colloquial" : "modern-colloquial",
    }),
  });

  return (data.translated_text ?? input).trim();
}
