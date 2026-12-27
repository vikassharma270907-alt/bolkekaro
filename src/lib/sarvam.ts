import { SarvamAI, SarvamAIClient, SarvamAIError, SarvamAITimeoutError } from "sarvamai";
import { mapUpstreamStatus, SarvamHttpError } from "./guard";
import { DEFAULT_KEYTERMS } from "./fixtures";
import type {
  ActionPayload,
  DictateResponse,
  DocParseResponse,
  PrismRoute,
  SarvamTranslateCode,
  SimilarPatternMatch,
} from "./types";

const TIMEOUT_SECONDS = 15;
const EMBEDDINGS_URL = "https://api.sarvam.ai/v2/embeddings";

export const MODELS = {
  stt: "saaras:v4",
  dictate: "dictate-v1-2026-11-05",
  prism: "sarvam-prism",
  chat: "sarvam-105b-conversations",
  embeddings: "embeddinggemma-2",
  docAi: "sarvam-vision-v1",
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

function assertAudioMagicBytes(buffer: ArrayBuffer): void {
  const bytes = new Uint8Array(buffer, 0, Math.min(12, buffer.byteLength));
  if (bytes.length < 4) {
    throw new SarvamHttpError(400, "Audio clip is empty or corrupted.");
  }
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.slice(start, Math.min(end, bytes.length)));
  const isWebm = bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
  const isOgg = ascii(0, 4) === "OggS";
  const isWav = bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE";
  const isFlac = ascii(0, 4) === "fLaC";
  const isMp4 = bytes.length >= 8 && ascii(4, 8) === "ftyp";
  const isId3 = ascii(0, 3) === "ID3";
  const isMpegSync = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;

  if (!isWebm && !isOgg && !isWav && !isFlac && !isMp4 && !isId3 && !isMpegSync) {
    throw new SarvamHttpError(
      400,
      "File content does not look like supported audio (webm, mp4, m4a, ogg, wav, mp3, flac, or aac)."
    );
  }
}

function assertDocMagicBytes(buffer: ArrayBuffer, contentType: string): void {
  const bytes = new Uint8Array(buffer, 0, Math.min(12, buffer.byteLength));
  if (bytes.length < 4) {
    throw new SarvamHttpError(400, "Document file is empty or corrupted.");
  }
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.slice(start, Math.min(end, bytes.length)));
  const isPdf = bytes.length >= 5 && ascii(0, 5) === "%PDF-";
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp = bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";

  const ok =
    (contentType === "application/pdf" && isPdf) ||
    (contentType === "image/png" && isPng) ||
    (contentType === "image/jpeg" && isJpeg) ||
    (contentType === "image/webp" && isWebp);
  if (!ok) {
    throw new SarvamHttpError(
      400,
      "File content does not match its declared PDF/PNG/JPEG/WebP type."
    );
  }
}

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

export async function dictateAudio(
  apiKey: string,
  fileBlob: Blob
): Promise<Omit<DictateResponse, "source">> {
  const { contentType, filename } = sanitizeAudioUpload(fileBlob.type);
  const client = createClient(apiKey);
  const buffer = await fileBlob.arrayBuffer();
  assertAudioMagicBytes(buffer);

  const vocab = DEFAULT_KEYTERMS.slice(0, 20)
    .map((term) => term.trim().slice(0, 64))
    .filter(Boolean)
    .map((word) => ({ word }));

  const data = await withSdkErrors(() =>
    client.dictate.transcribe({
      file: {
        data: buffer,
        filename,
        contentType,
      },
      language_code: "auto",
      mode: "codemix",
      model: MODELS.dictate,
      style: {
        preset: "clean",
      },
      ...(vocab.length > 0 ? { vocabulary: vocab } : {}),
    })
  );

  const text = (data.text ?? data.transcript ?? "").trim();
  const transcript = (data.transcript ?? "").trim();
  if (!text && !transcript) {
    throw new SarvamHttpError(400, "Could not detect speech in that clip. Try speaking clearly or type instead.");
  }

  const corrections = Array.isArray(data.corrections)
    ? data.corrections.slice(0, 8).map((c) => ({
        heard: String(c.heard ?? ""),
        wrote: String(c.wrote ?? ""),
        source: typeof c.source === "string" ? c.source : undefined,
      }))
    : [];

  return {
    model: data.model || MODELS.dictate,
    transcript: transcript || text,
    text: text || transcript,
    languageCode: data.language_code ?? null,
    corrections,
    degraded: typeof data.degraded === "string" ? data.degraded : null,
    requestId: data.request_id ?? undefined,
  };
}

export const STARTER_PATTERNS: ReadonlyArray<{
  id: string;
  title: string;
  description: string;
  starter: string;
  keywords: readonly string[];
}> = [
  {
    id: "exam-dread",
    title: "Exam / Syllabus Dread",
    description: "Avoiding studying, exam prep, notes, assignments, coding lab, or opening a textbook or laptop.",
    starter: "Open just page 1 (or 1 question), write the title line, and stop after 2 minutes.",
    keywords: ["exam", "padhai", "study", "assignment", "syllabus", "notes", "laptop", "submit", "code", "project", "lab"],
  },
  {
    id: "awkward-reply",
    title: "Awkward Reply / Call",
    description: "Putting off texting or calling a client, professor, boss, teammate, parent, or landlord about a delay or money.",
    starter: "Paste a 1-sentence honest status line in drafts before worrying about the full conversation.",
    keywords: ["reply", "call", "client", "boss", "msg", "message", "whatsapp", "email", "mail", "professor", "sir", "maam", "sorry", "delay", "family", "mom", "dad"],
  },
  {
    id: "paperwork-form",
    title: "PDF / Bill / Form Friction",
    description: "Stuck on a scanned PDF, tax bill, college form, resume update, fee receipt, or document upload.",
    starter: "Extract only the deadline and first required field, then fill line 1 before leaving the tab.",
    keywords: ["pdf", "form", "bill", "invoice", "fee", "receipt", "resume", "cv", "document", "scan", "upload", "tax", "bank", "pan", "aadhaar"],
  },
  {
    id: "habit-reset",
    title: "Scroll / Fatigue Loop",
    description: "Doomscrolling reels, YouTube, feeling tired, sleepy, unfocused, or putting off gym and workout.",
    starter: "Put the phone face-down out of arm's reach, stand up for 20 seconds, and start the smallest rep.",
    keywords: ["scroll", "reels", "instagram", "youtube", "tired", "sleep", "neend", "gym", "workout", "run", "mann", "lazy", "mood", "focus", "phone"],
  },
];

function cosineDot(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i];
    const bv = b[i];
    if (typeof av !== "number" || typeof bv !== "number" || !Number.isFinite(av) || !Number.isFinite(bv)) {
      return 0;
    }
    sum += av * bv;
  }
  return Number.isFinite(sum) ? sum : 0;
}

export function matchSimilarPatternSample(excuse: string): SimilarPatternMatch[] {
  const normalized = excuse.toLowerCase();
  const tokens = normalized.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const scored = STARTER_PATTERNS.map((p) => {
    let hits = 0;
    for (const kw of p.keywords) {
      if (tokens.includes(kw) || normalized.includes(kw)) {
        hits += 1;
      }
    }
    const similarityPct = Math.min(92, hits === 0 ? 34 : 52 + hits * 11);
    return {
      id: p.id,
      title: p.title,
      starter: p.starter,
      similarityPct,
    };
  }).sort((a, b) => b.similarityPct - a.similarityPct);
  return scored.slice(0, 3);
}

export async function findSimilarPatterns(
  apiKey: string,
  excuse: string
): Promise<SimilarPatternMatch[]> {
  const inputs = [
    ...STARTER_PATTERNS.map((p) => `title: ${p.title} | text: ${p.description}`),
    `task: search result | query: ${excuse}`,
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_SECONDS * 1000);
  let res: Response;
  try {
    res = await fetch(EMBEDDINGS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model: MODELS.embeddings,
        input: inputs,
      }),
      redirect: "error",
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError")) {
      throw new SarvamHttpError(504, "Sarvam Token Factory embeddings timed out after 15s.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw mapUpstreamStatus(res.status);
  }

  const json = (await res.json()) as { data?: Array<{ embedding?: number[]; index?: number }> };
  const items = Array.isArray(json.data) ? [...json.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)) : [];
  if (items.length !== inputs.length) {
    throw new SarvamHttpError(502, "Token Factory embeddings returned an incomplete vector batch.");
  }

  const queryVec = items[items.length - 1]?.embedding;
  if (!Array.isArray(queryVec) || queryVec.length === 0) {
    throw new SarvamHttpError(502, "Token Factory embeddings returned an empty query vector.");
  }

  return STARTER_PATTERNS.map((p, idx) => {
    const docVec = items[idx]?.embedding;
    const rawSim = Array.isArray(docVec) ? cosineDot(queryVec, docVec) : 0;
    const safeSim = Number.isFinite(rawSim) ? rawSim : 0;
    const similarityPct = Math.round(Math.max(0, Math.min(1, safeSim)) * 100);
    return {
      id: p.id,
      title: p.title,
      starter: p.starter,
      similarityPct,
    };
  })
    .sort((a, b) => b.similarityPct - a.similarityPct)
    .slice(0, 3);
}

const ALLOWED_DOC_EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const DOC_EXT_TO_MIME: Record<string, { contentType: string; filename: string }> = {
  pdf: { contentType: "application/pdf", filename: "stuck-doc.pdf" },
  png: { contentType: "image/png", filename: "stuck-doc.png" },
  jpg: { contentType: "image/jpeg", filename: "stuck-doc.jpg" },
  jpeg: { contentType: "image/jpeg", filename: "stuck-doc.jpg" },
  webp: { contentType: "image/webp", filename: "stuck-doc.webp" },
};

function sanitizeDocUpload(
  rawType: string,
  fileName?: string
): { contentType: string; filename: string } {
  const baseType = rawType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (Object.hasOwn(ALLOWED_DOC_EXTENSIONS, baseType)) {
    return {
      contentType: baseType,
      filename: `stuck-doc.${ALLOWED_DOC_EXTENSIONS[baseType]}`,
    };
  }
  if (!baseType || baseType === "application/octet-stream") {
    const ext = fileName?.split(".").pop()?.trim().toLowerCase() ?? "";
    if (ext && Object.hasOwn(DOC_EXT_TO_MIME, ext)) {
      return DOC_EXT_TO_MIME[ext];
    }
  }
  throw new SarvamHttpError(
    400,
    "Unsupported file type. Upload a PDF, PNG, JPEG, or WebP photo (max 4 MB)."
  );
}

function stripHtmlTags(raw: string): string {
  const bounded = raw.length > 2000 ? raw.slice(0, 2000) : raw;
  let out = "";
  let inTag = false;
  for (let i = 0; i < bounded.length; i += 1) {
    const ch = bounded[i];
    if (ch === "<") {
      inTag = true;
      out += " ";
    } else if (ch === ">") {
      inTag = false;
    } else if (!inTag) {
      out += ch;
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

function extractTextFromParseResults(results: unknown): { text: string; pageCount: number } {
  if (!results || typeof results !== "object") {
    return { text: "", pageCount: 0 };
  }
  const r = results as {
    documents?: Array<{
      page_count?: number;
      pages?: Array<{
        blocks?: Array<{ text?: string; reading_order?: number }>;
      }>;
    }>;
  };
  const docs = Array.isArray(r.documents) ? r.documents : [];
  let pageCount = 0;
  let totalChars = 0;
  const parts: string[] = [];

  for (const doc of docs) {
    pageCount += typeof doc.page_count === "number" ? doc.page_count : 0;
    if (totalChars >= 1000) continue;
    const pages = Array.isArray(doc.pages) ? doc.pages : [];
    for (const page of pages) {
      if (totalChars >= 1000) break;
      const blocks = Array.isArray(page.blocks)
        ? [...page.blocks].sort((a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0))
        : [];
      for (const block of blocks) {
        if (totalChars >= 1000) break;
        if (typeof block.text === "string" && block.text.trim()) {
          const cleaned = stripHtmlTags(block.text);
          if (cleaned) {
            parts.push(cleaned);
            totalChars += cleaned.length + 1;
          }
        }
      }
    }
  }

  return {
    text: parts.join(" ").replace(/\s+/g, " ").trim(),
    pageCount,
  };
}

const DOC_TERMINAL_STATES = new Set(["completed", "partially_completed", "failed", "rejected"]);

export async function parseDocumentJob(
  apiKey: string,
  fileBlob: Blob,
  fileName?: string
): Promise<Omit<DocParseResponse, "source">> {
  const { contentType, filename } = sanitizeDocUpload(fileBlob.type, fileName);
  const client = createClient(apiKey);
  const buffer = await fileBlob.arrayBuffer();
  assertDocMagicBytes(buffer, contentType);
  const startedAt = Date.now();

  const job = await withSdkErrors(() =>
    client.docAi.parse({
      file: [{ data: buffer, filename, contentType }],
      language: "indic",
      output_format: "md",
      model: MODELS.docAi,
    })
  );

  // Bounded quick poll with strict elapsed-time budget (stays well inside Vercel maxDuration=45s)
  let latestStatus = job.status;
  if (!DOC_TERMINAL_STATES.has(latestStatus) && Date.now() - startedAt < 8_000) {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const st = await withSdkErrors(() => client.docAi.getStatus(job.job_id));
    latestStatus = st.status;
  }

  if (
    (latestStatus === "completed" || latestStatus === "partially_completed") &&
    Date.now() - startedAt < 28_000
  ) {
    const results = await withSdkErrors(() => client.docAi.getResults(job.job_id, { format: "json" }));
    const { text, pageCount } = extractTextFromParseResults(results);
    return {
      model: MODELS.docAi,
      jobId: job.job_id,
      status: latestStatus,
      extractedText: text.slice(0, 400),
      pageCount,
      message: text
        ? `Parsed ${pageCount || 1} page(s) with sarvam-vision-v1. Review and hit Break it down.`
        : "Document parsed, but no readable text was detected.",
    };
  }

  if (latestStatus === "completed" || latestStatus === "partially_completed") {
    return {
      model: MODELS.docAi,
      jobId: job.job_id,
      status: "running",
      message: "Finishing document extraction with sarvam-vision-v1...",
    };
  }

  if (latestStatus === "failed" || latestStatus === "rejected") {
    return {
      model: MODELS.docAi,
      jobId: job.job_id,
      status: latestStatus,
      message: "Sarvam Vision could not parse that document. Try a clearer image or shorter PDF.",
    };
  }

  return {
    model: MODELS.docAi,
    jobId: job.job_id,
    status: latestStatus === "running" ? "running" : "pending",
    message: "Still reading your document with sarvam-vision-v1...",
  };
}

export async function pollDocumentJob(
  apiKey: string,
  jobId: string
): Promise<Omit<DocParseResponse, "source">> {
  const client = createClient(apiKey);
  const st = await withSdkErrors(() => client.docAi.getStatus(jobId));
  const status = st.status;

  if (status === "completed" || status === "partially_completed") {
    const results = await withSdkErrors(() => client.docAi.getResults(jobId, { format: "json" }));
    const { text, pageCount } = extractTextFromParseResults(results);
    return {
      model: MODELS.docAi,
      jobId,
      status,
      extractedText: text.slice(0, 400),
      pageCount,
      message: text
        ? `Parsed ${pageCount || 1} page(s) with sarvam-vision-v1. Review and hit Break it down.`
        : "Document parsed, but no readable text was detected.",
    };
  }

  if (status === "failed" || status === "rejected") {
    return {
      model: MODELS.docAi,
      jobId,
      status,
      message: "Sarvam Vision could not parse that document. Try a clearer image or shorter PDF.",
    };
  }

  return {
    model: MODELS.docAi,
    jobId,
    status: status === "running" ? "running" : "pending",
    message: "Still reading your document with sarvam-vision-v1...",
  };
}
