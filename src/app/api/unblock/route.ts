import { NextRequest, NextResponse } from "next/server";
import { getCached, makeCacheKey, setCached } from "@/lib/cache";
import { buildSampleCustomPayload, DEMO_SAMPLES } from "@/lib/fixtures";
import { checkRateLimit, LIMITS, resolveApiKey, SarvamHttpError, toErrorResponse } from "@/lib/guard";
import { generateActionPlan, triageWithPrism } from "@/lib/sarvam";
import type { ActionPayload } from "@/lib/types";

export const maxDuration = 30;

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

    const cacheKey = makeCacheKey("unblock", { excuse });
    const cached = getCached<ActionPayload>(cacheKey);
    if (cached) {
      return NextResponse.json({ ...cached, source: "cache" });
    }

    checkRateLimit(req);

    const detectedLang = typeof body.detectedLang === "string" ? body.detectedLang.trim() : null;
    const prism = await triageWithPrism(apiKey, excuse);
    const payload = await generateActionPlan(apiKey, excuse, prism, detectedLang);

    setCached(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (err) {
    return toErrorResponse(err);
  }
}
