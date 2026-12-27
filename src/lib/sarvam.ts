import { SarvamAI, SarvamAIClient, SarvamAIError, SarvamAITimeoutError } from "sarvamai";
import { mapUpstreamStatus, SarvamHttpError } from "./guard";
import { DEFAULT_KEYTERMS } from "./fixtures";
import type { ActionPayload, PrismRoute, SarvamTranslateCode } from "./types";

const TIMEOUT_SECONDS = 15;

export const MODELS = {
  stt: "saaras:v4",
  prism: "sarvam-prism",
  chat: "sarvam-105b-conversations",
  tts: "bulbul:v4-flash",
  translate: "mayura:v1",
} as const;

const DEFAULT_TTS_SPEAKER_FALLBACK: SarvamAI.TextToSpeechSpeaker = "shubh_enhi_ads";
const VALID_TTS_SPEAKERS = new Set<string>(Object.values(SarvamAI.TextToSpeechSpeaker));

function resolveTtsSpeaker(raw: string | undefined): SarvamAI.TextToSpeechSpeaker {
  const candidate = raw?.trim();
  if (candidate && VALID_TTS_SPEAKERS.has(candidate)) {
    return candidate as SarvamAI.TextToSpeechSpeaker;
  }
  return DEFAULT_TTS_SPEAKER_FALLBACK;
}

export const DEFAULT_TTS_SPEAKER: SarvamAI.TextToSpeechSpeaker = resolveTtsSpeaker(
  process.env.SARVAM_TTS_SPEAKER
);

function createClient(apiKey: string): SarvamAIClient {
  return new SarvamAIClient({
    apiSubscriptionKey: apiKey,
    timeoutInSeconds: TIMEOUT_SECONDS,
    maxRetries: 0,
  });
}

async function withSdkErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof SarvamHttpError) {
      throw err;
    }
    if (err instanceof SarvamAITimeoutError) {
      throw new SarvamHttpError(504, "Sarvam API timed out after 15s. Try again or use Demo Sample mode.");
    }
    if (err instanceof SarvamAIError && typeof err.statusCode === "number") {
      throw mapUpstreamStatus(err.statusCode);
    }
    throw err;
  }
}

const ALLOWED_AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "audio/mp4": "mp4",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/flac": "flac",
  "audio/aac": "aac",
};

function sanitizeAudioUpload(rawType: string): { contentType: string; filename: string } {
  const baseType = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!baseType || baseType === "application/octet-stream") {
    return { contentType: "audio/webm", filename: "excuse.webm" };
  }
  if (!Object.hasOwn(ALLOWED_AUDIO_EXTENSIONS, baseType)) {
    throw new SarvamHttpError(
      400,
      "Unsupported audio format. Record or upload webm, mp4, m4a, ogg, wav, mp3, flac, or aac."
    );
  }
  return {
    contentType: baseType,
    filename: `excuse.${ALLOWED_AUDIO_EXTENSIONS[baseType]}`,
  };
}

export async function transcribeAudio(
  apiKey: string,
  fileBlob: Blob,
  _fileName?: string
): Promise<{
  transcript: string;
  languageCode: string | null;
  languageProbability: number | null;
  requestId?: string;
}> {
  const { contentType, filename } = sanitizeAudioUpload(fileBlob.type);
  const client = createClient(apiKey);
  const buffer = await fileBlob.arrayBuffer();

  const data = await withSdkErrors(() =>
    client.speechToText.transcribe({
      file: {
        data: buffer,
        filename,
        contentType,
      },
      model: MODELS.stt,
      mode: "codemix",
      keyterms: [...DEFAULT_KEYTERMS],
    })
  );

  const transcript = (data.transcript ?? "").trim();
  if (!transcript) {
    throw new SarvamHttpError(400, "Could not detect speech in that clip. Try speaking clearly or type instead.");
  }

  return {
    transcript,
    languageCode: data.language_code ?? null,
    languageProbability:
      typeof data.language_probability === "number" && Number.isFinite(data.language_probability)
        ? data.language_probability
        : null,
    requestId: data.request_id ?? undefined,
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
  const client = createClient(apiKey);

  const data = await withSdkErrors(() =>
    client.decisions.create({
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
    })
  );

  const shouldAns = data.answers?.should_do_now;
  const blockerAns = data.answers?.blocker_type;
  const frictionAns = data.answers?.friction_level;

  const noul =
    shouldAns?.type === "noul" &&
    typeof shouldAns.noul === "number" &&
    Number.isFinite(shouldAns.noul)
      ? shouldAns.noul
      : 0.75;
  const shouldDoNowPct = Math.round(Math.max(0, Math.min(1, noul)) * 100);
  const rawBlocker = blockerAns?.type === "choice" ? blockerAns.choice : undefined;
  const blockerType =
    rawBlocker && Object.hasOwn(BLOCKER_LABELS, rawBlocker) ? rawBlocker : "overwhelm";
  const probs = blockerAns?.type === "choice" ? blockerAns.probabilities || {} : {};

  const prismRoutes: PrismRoute[] = Object.entries(BLOCKER_LABELS)
    .map(([key, label]) => {
      const rawProb = Object.hasOwn(probs, key) ? probs[key] : undefined;
      const prob =
        typeof rawProb === "number" && Number.isFinite(rawProb)
          ? rawProb
          : key === blockerType
            ? 0.6
            : 0.13;
      return {
        label,
        pct: Math.round(prob * 100),
      };
    })
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);

  const rawScore =
    frictionAns?.type === "score" &&
    typeof frictionAns.score === "number" &&
    Number.isFinite(frictionAns.score)
      ? frictionAns.score
      : 3;
  // Map 0..4 scale to 2..9/10 for crisp readability
  const frictionBefore = Math.max(2, Math.min(10, Math.round((rawScore / 4) * 8) + 2));

  const legend = frictionAns?.type === "score" ? frictionAns.legend : undefined;
  const levelKey = String(Math.round(rawScore));
  const levelLabel = legend && Object.hasOwn(legend, levelKey) ? legend[levelKey] : "moderate";
  const routeBadge = Object.hasOwn(ROUTE_BADGES, blockerType) ? ROUTE_BADGES[blockerType] : "Quick Win";

  return {
    shouldDoNowPct,
    blockerType,
    frictionBefore,
    prismRoutes,
    routeBadge,
    prismSummary: `Blocker: ${blockerType.replace(/_/g, " ")} · Starting friction: ${levelLabel} (${shouldDoNowPct}% ready for a 2-min move).`,
  };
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
  const client = createClient(apiKey);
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

  const data = await withSdkErrors(() =>
    client.chat.completionsV2({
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
    })
  );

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

export async function synthesizeSpeech(
  apiKey: string,
  text: string,
  languageCode: SarvamTranslateCode
): Promise<{ audioBase64: string; model: string; speaker: string }> {
  const client = createClient(apiKey);
  const speaker = DEFAULT_TTS_SPEAKER;
  const data = await withSdkErrors(() =>
    client.textToSpeech.convert({
      text,
      language_code: languageCode, // NOT target_language_code!
      model: MODELS.tts, // Always explicit (omitting defaults to v3)
      speaker, // Always explicit for bulbul:v4-flash
      output_audio_codec: "mp3",
    })
  );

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

export async function translateText(
  apiKey: string,
  input: string,
  targetLanguageCode: SarvamTranslateCode,
  sourceLanguageCode: "auto" | SarvamTranslateCode = "auto"
): Promise<string> {
  const client = createClient(apiKey);
  const data = await withSdkErrors(() =>
    client.text.translate({
      input,
      source_language_code: sourceLanguageCode,
      target_language_code: targetLanguageCode,
      model: MODELS.translate,
      mode: "modern-colloquial",
    })
  );

  return (data.translated_text ?? input).trim();
}
