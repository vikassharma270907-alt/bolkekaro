import { NextRequest, NextResponse } from "next/server";
import { getCached, makeCacheKey, setCached } from "@/lib/cache";
import {
  checkRateLimit,
  checkSameOrigin,
  LIMITS,
  resolveApiKey,
  SarvamHttpError,
  toErrorResponse,
} from "@/lib/guard";
import { findSimilarPatterns, matchSimilarPatternSample, MODELS } from "@/lib/sarvam";
import type { SimilarResponse } from "@/lib/types";

export const maxDuration = 20;
const MAX_JSON_BODY_BYTES = 16 * 1024;

async function readBoundedJson(req: NextRequest): Promise<Record<string, unknown>> {
  const contentLengthHeader = req.headers.get("content-length")?.trim();
  if (contentLengthHeader && /^\d+$/.test(contentLengthHeader)) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
      throw new SarvamHttpError(413, "Request payload is too large.");
    }
  }
  if (!req.body) return {};
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > MAX_JSON_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        throw new SarvamHttpError(413, "Request payload is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total === 0) return {};
  const raw = new TextDecoder().decode(Buffer.concat(chunks));
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new SarvamHttpError(400, "Invalid JSON payload.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type")?.trim() ?? "";
    if (!/^application\/json\b/i.test(contentType)) {
      throw new SarvamHttpError(415, "Content-Type must be application/json.");
    }

    const body = await readBoundedJson(req);
    const excuse = typeof body.excuse === "string" ? body.excuse.trim() : "";

    if (!excuse) {
      throw new SarvamHttpError(400, "Type or select an excuse first to match a starter pattern.");
    }
    if (excuse.length > LIMITS.maxExcuseChars) {
      throw new SarvamHttpError(400, `Keep it under ${LIMITS.maxExcuseChars} characters.`);
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      const matches = matchSimilarPatternSample(excuse);
      const payload: SimilarResponse = {
        source: "sample",
        model: `${MODELS.embeddings} (offline preview)`,
        topMatch: matches[0],
        matches,
      };
      return NextResponse.json(payload);
    }

    checkSameOrigin(req);

    const cacheKey = makeCacheKey("similar", apiKey, { excuse });
    const cached = getCached<SimilarResponse>(cacheKey);
    if (cached) {
      return NextResponse.json({ ...cached, source: "cache" });
    }

    checkRateLimit(req);

    const matches = await findSimilarPatterns(apiKey, excuse);
    const payload: SimilarResponse = {
      source: "live",
      model: MODELS.embeddings,
      topMatch: matches[0],
      matches,
    };

    setCached(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (err) {
    return toErrorResponse(err);
  }
}
