import { NextRequest, NextResponse } from "next/server";
import { getCached, makeCacheKey, setCached } from "@/lib/cache";
import { buildSampleCustomPayload, DEMO_SAMPLES } from "@/lib/fixtures";
import { checkRateLimit, LIMITS, resolveApiKey, SarvamHttpError, toErrorResponse } from "@/lib/guard";
import { generateActionPlan, triageWithPrism } from "@/lib/sarvam";
import type { ActionPayload } from "@/lib/types";

export const maxDuration = 30;

const MAX_DETECTED_LANG_CHARS = 24;
const BCP47_TAG_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

function normalizeDetectedLang(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_DETECTED_LANG_CHARS) return null;
  if (trimmed.toLowerCase() === "unknown") return "unknown";

  const parts = trimmed.split(/\s*\+\s*/);
  if (parts.length < 1 || parts.length > 2) return null;
  if (!parts.every((part) => BCP47_TAG_PATTERN.test(part))) return null;

  const normalized = parts.join(" + ");
  return normalized.length <= MAX_DETECTED_LANG_CHARS ? normalized : null;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      excuse?: unknown;
      sampleId?: unknown;
      detectedLang?: unknown;
    };

    const sampleId = typeof body.sampleId === "string" ? body.sampleId.trim() : "";
    if (sampleId) {
      const sample = DEMO_SAMPLES.find((s) => s.id === sampleId);
      if (sample) {
        return NextResponse.json(sample);
      }
    }

    const excuse = typeof body.excuse === "string" ? body.excuse.trim() : "";
    if (!excuse) {
      throw new SarvamHttpError(400, "Please type an excuse or pick one of the 3 sample notes.");
    }
    if (excuse.length > LIMITS.maxExcuseChars) {
      throw new SarvamHttpError(400, `Keep it under ${LIMITS.maxExcuseChars} characters.`);
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      // Honest zero-credit fallback when no key is configured
      return NextResponse.json(buildSampleCustomPayload(excuse));
    }

    const detectedLang = normalizeDetectedLang(body.detectedLang);

    const cacheKey = makeCacheKey("unblock", apiKey, { excuse, detectedLang });
    const cached = getCached<ActionPayload>(cacheKey);
    if (cached) {
      return NextResponse.json({ ...cached, source: "cache" });
    }

    checkRateLimit(req);

    const prism = await triageWithPrism(apiKey, excuse);
    const payload = await generateActionPlan(apiKey, excuse, prism, detectedLang);

    setCached(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (err) {
    return toErrorResponse(err);
  }
}
