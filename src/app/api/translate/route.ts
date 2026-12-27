import { NextRequest, NextResponse } from "next/server";
import { getCached, makeCacheKey, setCached } from "@/lib/cache";
import { checkRateLimit, LIMITS, resolveApiKey, SarvamHttpError, toErrorResponse } from "@/lib/guard";
import { translateText } from "@/lib/sarvam";
import type { SarvamTranslateCode, TranslateResponse } from "@/lib/types";

export const maxDuration = 30;

const ALLOWED_TARGETS = new Set<SarvamTranslateCode>([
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
      step?: unknown;
      why?: unknown;
      draft?: unknown;
      nudge?: unknown;
      targetLanguageCode?: unknown;
    };

    const target = typeof body.targetLanguageCode === "string" ? body.targetLanguageCode : "";
    if (!ALLOWED_TARGETS.has(target as SarvamTranslateCode)) {
      throw new SarvamHttpError(
        400,
        "Unsupported language code. Use hi-IN, en-IN, mr-IN, ta-IN, bn-IN, te-IN, gu-IN, kn-IN, ml-IN, pa-IN, or od-IN (not or-IN)."
      );
    }
    const targetLanguageCode = target as SarvamTranslateCode;

    const step = typeof body.step === "string" ? body.step.trim().slice(0, LIMITS.maxTranslateChars) : "";
    const why = typeof body.why === "string" ? body.why.trim().slice(0, LIMITS.maxTranslateChars) : "";
    const draft = typeof body.draft === "string" ? body.draft.trim().slice(0, LIMITS.maxTranslateChars) : "";
    const nudge = typeof body.nudge === "string" ? body.nudge.trim().slice(0, LIMITS.maxTranslateChars) : "";

    if (!step) {
      throw new SarvamHttpError(400, "Missing action text to translate.");
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Mayura v1 translation needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }

    const cacheKey = makeCacheKey("translate", apiKey, { step, why, draft, nudge, targetLanguageCode });
    const cached = getCached<Omit<TranslateResponse, "source">>(cacheKey);
    if (cached) {
      return NextResponse.json({ source: "cache", ...cached });
    }

    checkRateLimit(req);

    // Parallel calls for low latency; each individual call is capped at <=500 chars
    const [translatedStep, translatedWhy, translatedDraft, translatedNudge] = await Promise.all([
      translateText(apiKey, step, targetLanguageCode),
      why ? translateText(apiKey, why, targetLanguageCode) : Promise.resolve(""),
      draft ? translateText(apiKey, draft, targetLanguageCode) : Promise.resolve(""),
      nudge ? translateText(apiKey, nudge, targetLanguageCode) : Promise.resolve(""),
    ]);

    const payload: Omit<TranslateResponse, "source"> = {
      translatedStep,
      translatedWhy,
      translatedDraft,
      translatedNudge,
      targetLanguageCode,
    };

    setCached(cacheKey, payload);
    return NextResponse.json({ source: "live", ...payload });
  } catch (err) {
    return toErrorResponse(err);
  }
}
