import { NextRequest, NextResponse } from "next/server";
import { SarvamAIClient } from "sarvamai";
import { getCached, makeCacheKey, setCached } from "@/lib/cache";
import {
  checkRateLimit,
  checkSameOrigin,
  mapUpstreamStatus,
  resolveApiKey,
  SarvamHttpError,
  toErrorResponse,
} from "@/lib/guard";
import { MODELS } from "@/lib/sarvam";
import type { ShrinkResponse } from "@/lib/types";

export const maxDuration = 20;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const MAX_STEP_CHARS = 280;
const MAX_JSON_BYTES = 4 * 1024;

async function readBoundedJson(req: NextRequest): Promise<Record<string, unknown>> {
  const len = req.headers.get("content-length")?.trim();
  if (len && /^\d+$/.test(len) && Number(len) > MAX_JSON_BYTES) {
    throw new SarvamHttpError(413, "Request payload is too large (max 4 KB).");
  }
  if (!req.body) {
    throw new SarvamHttpError(400, "Missing request body.");
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_JSON_BYTES) {
        await reader.cancel().catch(() => {});
        throw new SarvamHttpError(413, "Request payload is too large (max 4 KB).");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buf));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    throw new SarvamHttpError(400, "Invalid JSON payload.");
  }
}

function offlineShrink(currentStep: string, attempt: number): ShrinkResponse {
  const shortTopic = currentStep
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 6)
    .join(" ");

  if (attempt >= 2) {
    return {
      source: "sample",
      smallerStep: `Sirf 1 deep breath lo, aur "${shortTopic}" wali screen ya notebook sirf khol kar 10 second dekho.`,
      why: "Sabse chhota entry point: zero pressure, bas shuruaat ki aadat.",
      seconds: 30,
    };
  }

  return {
    source: "sample",
    smallerStep: `Poora "${shortTopic}" mat karo — sirf 1 line, 1 file, ya 1 heading khol kar rakh do.`,
    why: "Kaam aadha nahi, 1/4th kar diya taaki dimaag resist na kare.",
    seconds: 30,
  };
}

export async function POST(req: NextRequest) {
  try {
    checkSameOrigin(req);

    const body = (await readBoundedJson(req)) as {
      currentStep?: unknown;
      excuseTitle?: unknown;
      attempt?: unknown;
    };

    const currentStep =
      typeof body.currentStep === "string" ? body.currentStep.trim().slice(0, MAX_STEP_CHARS) : "";
    const excuseTitle =
      typeof body.excuseTitle === "string" ? body.excuseTitle.trim().slice(0, 120) : "";
    const attempt =
      typeof body.attempt === "number" && Number.isFinite(body.attempt)
        ? Math.max(1, Math.min(5, Math.floor(body.attempt)))
        : 1;

    if (!currentStep) {
      throw new SarvamHttpError(400, "currentStep is required to shrink the task.");
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return NextResponse.json(offlineShrink(currentStep, attempt), { headers: NO_STORE_HEADERS });
    }

    const cacheKey = makeCacheKey("shrink", apiKey, { currentStep, excuseTitle, attempt });
    const cached = getCached<ShrinkResponse>(cacheKey);
    if (cached) {
      return NextResponse.json({ ...cached, source: "cache" }, { headers: NO_STORE_HEADERS });
    }

    checkRateLimit(req);

    const client = new SarvamAIClient({
      apiSubscriptionKey: apiKey,
      timeoutInSeconds: 15,
      maxRetries: 0,
    });

    let raw = "";
    try {
      const data = await client.chat.completionsV2({
        model: MODELS.chat,
        temperature: 0.4,
        max_tokens: 140,
        messages: [
          {
            role: "system",
            content:
              'You are BolKeKaro, a calm Hinglish accountability coach. Reply with valid JSON ONLY: {"smaller_step":"...","why":"..."}. Cut the given step down to ONE ridiculously tiny physical action doable in 30 seconds (max 150 chars).',
          },
          {
            role: "user",
            content: JSON.stringify({ excuseTitle, stuckOnStep: currentStep, shrinkRound: attempt }),
          },
        ],
      });
      raw = String(data.choices?.[0]?.message?.content ?? "");
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode;
      if (typeof status === "number") throw mapUpstreamStatus(status);
      return NextResponse.json(offlineShrink(currentStep, attempt), { headers: NO_STORE_HEADERS });
    }

    let payload: ShrinkResponse = { ...offlineShrink(currentStep, attempt), source: "live" };
    try {
      const cleaned = raw
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
      const parsed = JSON.parse(cleaned) as { smaller_step?: string; why?: string };
      if (parsed.smaller_step) {
        payload = {
          source: "live",
          smallerStep: String(parsed.smaller_step).trim().slice(0, 180),
          why: String(parsed.why || "Cut into a 30-second physical start.").trim().slice(0, 140),
          seconds: 30,
        };
      }
    } catch {
      // Keep clean fallback text wrapped as live response only if non-empty raw exists
      if (raw.trim()) {
        payload = {
          source: "live",
          smallerStep: raw.trim().slice(0, 160),
          why: "Cut into a 30-second physical start.",
          seconds: 30,
        };
      }
    }

    setCached(cacheKey, payload);
    return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
  } catch (err) {
    return toErrorResponse(err);
  }
}
