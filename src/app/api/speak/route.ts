import { NextRequest, NextResponse } from "next/server";
import { getCached, makeCacheKey, setCached } from "@/lib/cache";
import { checkRateLimit, LIMITS, resolveApiKey, SarvamHttpError, toErrorResponse } from "@/lib/guard";
import { synthesizeSpeech } from "@/lib/sarvam";
import type { SarvamTranslateCode, SpeakResponse } from "@/lib/types";

export const maxDuration = 30;

const ALLOWED_TTS_LANGS = new Set<SarvamTranslateCode>([
  "hi-IN",
  "en-IN",
  "mr-IN",
  "ta-IN",
  "bn-IN",
  "te-IN",
  "gu-IN",
  "kn-IN",
  "ml-IN",
  "pa-IN",
  "od-IN",
]);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      text?: unknown;
      languageCode?: unknown;
    };

    const rawText = typeof body.text === "string" ? body.text.trim() : "";
    if (!rawText) {
      throw new SarvamHttpError(400, "No text provided for spoken nudge.");
    }
    const text = rawText.slice(0, LIMITS.maxTtsChars);

    const requestedLang = typeof body.languageCode === "string" ? body.languageCode : "hi-IN";
    const languageCode: SarvamTranslateCode = ALLOWED_TTS_LANGS.has(requestedLang as SarvamTranslateCode)
      ? (requestedLang as SarvamTranslateCode)
      : "hi-IN";

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Bulbul v4 Flash voice needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }

    const cacheKey = makeCacheKey("speak", apiKey, { text, languageCode });
    const cached = getCached<Omit<SpeakResponse, "source">>(cacheKey);
    if (cached) {
      return NextResponse.json({ source: "cache", ...cached });
    }

    checkRateLimit(req);

    const audio = await synthesizeSpeech(apiKey, text, languageCode);
    const payload = {
      audioBase64: audio.audioBase64,
      mimeType: "audio/mpeg",
      model: audio.model,
      speaker: audio.speaker,
    };

    setCached(cacheKey, payload);
    return NextResponse.json({ source: "live", ...payload });
  } catch (err) {
    return toErrorResponse(err);
  }
}
