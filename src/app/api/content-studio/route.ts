import { NextRequest, NextResponse } from "next/server";
import {
  checkDocPollRateLimit,
  checkRateLimit,
  checkSameOrigin,
  resolveApiKey,
  SarvamHttpError,
  signDocPollToken,
  toErrorResponse,
  verifyDocPollToken,
} from "@/lib/guard";
import {
  ALLOWED_DUB_EXPORTS,
  ALLOWED_DUB_REGISTERS,
  createDubbingJob,
  getDubbingStatus,
  instantVoiceClone,
  startDubbingJob,
} from "@/lib/content-studio";
import type { DubbingJob } from "@/lib/content-studio";

export const maxDuration = 45;

const MAX_VOICE_CLONE_BYTES = 10 * 1024 * 1024; // 10 MB sample cap (Sarvam allows up to 50 MB)
const MAX_MULTIPART_BODY_BYTES = MAX_VOICE_CLONE_BYTES + 64 * 1024;
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{4,120}$/;
const LANG_CODE_PATTERN = /^[a-z]{2,3}-[A-Z]{2}$/;
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/webm",
  "audio/ogg",
  "audio/flac",
  "application/octet-stream",
]);

type DubRegister =
  | "formal"
  | "common-indic"
  | "classic-colloquial"
  | "modern-colloquial"
  | "academic"
  | "auto";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

type Body = {
  action?: unknown;
  srcLang?: unknown;
  targetLangs?: unknown;
  exportOptions?: unknown;
  voiceCloning?: unknown;
  numSpeakers?: unknown;
  disableWatermark?: unknown;
  register?: unknown;
  jobName?: unknown;
  jobId?: unknown;
  jobToken?: unknown;
};

function asStringArray(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) {
    const clean = value.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    return clean.length > 0 ? clean.map((v) => v.trim()) : fallback;
  }
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  return fallback;
}

async function readBoundedBody(req: NextRequest, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const contentLengthHeader = req.headers.get("content-length")?.trim();
  if (contentLengthHeader && /^\d+$/.test(contentLengthHeader)) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new SarvamHttpError(413, "Voice sample is too large. Keep it under 10 MB.");
    }
  }

  if (!req.body) {
    throw new SarvamHttpError(400, "No voice sample file provided for voice cloning.");
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new SarvamHttpError(413, "Voice sample is too large. Keep it under 10 MB.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new SarvamHttpError(400, "Uploaded voice sample was empty.");
  }

  const combined = new Uint8Array(new ArrayBuffer(totalBytes));
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";

    if (/^multipart\/form-data\b/i.test(contentType.trim())) {
      return handleVoiceClone(req, contentType);
    }

    const body = (await req.json().catch(() => ({}))) as Body;
    const action = typeof body.action === "string" ? body.action : "dub";

    checkSameOrigin(req);
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Content Studio dubbing needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }
    checkRateLimit(req);

    if (action === "dub") {
      const srcLang =
        typeof body.srcLang === "string" && body.srcLang.trim() ? body.srcLang.trim() : "en-IN";
      if (!LANG_CODE_PATTERN.test(srcLang)) {
        throw new SarvamHttpError(400, "Invalid srcLang BCP-47 code (e.g. en-IN, hi-IN, or-IN).");
      }

      const targetLangs = asStringArray(body.targetLangs, ["hi-IN", "ta-IN", "te-IN"]).slice(0, 12);
      if (!targetLangs.every((code) => LANG_CODE_PATTERN.test(code))) {
        throw new SarvamHttpError(400, "Invalid targetLangs entry. Use BCP-47 codes (Odia is or-IN for dubbing).");
      }

      const exportOptions = asStringArray(body.exportOptions, ["video", "audio", "srt"]).filter((opt) =>
        ALLOWED_DUB_EXPORTS.has(opt)
      ) as ("video" | "audio" | "srt")[];
      if (exportOptions.length === 0) {
        throw new SarvamHttpError(400, "exportOptions must include at least one of video, audio, srt.");
      }

      const rawRegister = typeof body.register === "string" ? body.register.trim() : "modern-colloquial";
      const register: DubRegister = ALLOWED_DUB_REGISTERS.has(rawRegister)
        ? (rawRegister as DubRegister)
        : "modern-colloquial";

      const numSpeakers =
        typeof body.numSpeakers === "number" &&
        Number.isInteger(body.numSpeakers) &&
        body.numSpeakers >= 1 &&
        body.numSpeakers <= 10
          ? body.numSpeakers
          : 1;

      const job = await createDubbingJob(apiKey, {
        srcLang,
        targetLangs,
        exportOptions,
        voiceCloning: typeof body.voiceCloning === "boolean" ? body.voiceCloning : false,
        numSpeakers,
        disableWatermark: typeof body.disableWatermark === "boolean" ? body.disableWatermark : true,
        register,
        jobName:
          typeof body.jobName === "string" && body.jobName.trim()
            ? body.jobName.trim().slice(0, 80)
            : undefined,
      });

      const payload: DubbingJob & { jobToken: string } = {
        jobId: job.jobId,
        uploadUrl: job.uploadUrl,
        targetLangs: job.targetLangs,
        status: "created",
        jobToken: signDocPollToken(apiKey, job.jobId),
      };
      return NextResponse.json({ source: "live", ...payload }, { headers: NO_STORE_HEADERS });
    }

    if (action === "start") {
      const jobId = typeof body.jobId === "string" ? body.jobId.trim() : "";
      const jobToken = typeof body.jobToken === "string" ? body.jobToken.trim() : "";
      if (!JOB_ID_PATTERN.test(jobId)) {
        throw new SarvamHttpError(400, "Missing or invalid jobId to start dubbing job.");
      }
      if (!verifyDocPollToken(apiKey, jobId, jobToken)) {
        throw new SarvamHttpError(403, "Invalid or expired dubbing jobToken for this jobId.");
      }
      const result = await startDubbingJob(apiKey, jobId);
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
    }

    throw new SarvamHttpError(400, "Unknown Content Studio action. Use 'dub' or 'start'.");
  } catch (err) {
    return toErrorResponse(err);
  }
}

async function handleVoiceClone(req: NextRequest, contentType: string): Promise<NextResponse> {
  try {
    checkSameOrigin(req);

    // Check auth and rate limit BEFORE buffering multipart upload body (prevents unauthenticated DoS).
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Content Studio voice cloning needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }
    checkRateLimit(req);

    const contentEncoding = req.headers.get("content-encoding")?.trim();
    if (contentEncoding && contentEncoding.toLowerCase() !== "identity") {
      throw new SarvamHttpError(415, "Unsupported content encoding for voice sample upload.");
    }

    const bodyBytes = await readBoundedBody(req, MAX_MULTIPART_BODY_BYTES);
    let formData: FormData;
    try {
      formData = await new Response(bodyBytes, {
        headers: { "content-type": contentType },
      }).formData();
    } catch {
      throw new SarvamHttpError(400, "Malformed multipart form data for voice cloning.");
    }

    const file = formData.get("file");
    const languageCode = formData.get("languageCode");
    const speakerName = formData.get("speakerName");

    if (!(file instanceof File) || file.size === 0) {
      throw new SarvamHttpError(400, "No voice sample file provided for voice cloning.");
    }
    if (file.size > MAX_VOICE_CLONE_BYTES) {
      throw new SarvamHttpError(413, "Voice sample is too large. Keep it under 10 MB.");
    }
    const mime = (file.type || "application/octet-stream").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIMES.has(mime)) {
      throw new SarvamHttpError(400, "Unsupported audio format. Upload WAV, MP3, M4A, WebM, OGG, or FLAC.");
    }

    const cleanLang =
      typeof languageCode === "string" && languageCode.trim() ? languageCode.trim() : "en-IN";
    if (!LANG_CODE_PATTERN.test(cleanLang)) {
      throw new SarvamHttpError(400, "Invalid languageCode BCP-47 value (Odia is od-IN for voice cloning).");
    }

    const result = await instantVoiceClone(apiKey, {
      fileBlob: file as Blob,
      languageCode: cleanLang,
      speakerName:
        typeof speakerName === "string" && speakerName.trim()
          ? speakerName.trim().slice(0, 64)
          : "BolKeKaro speaker",
    });

    return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action") ?? "status";
    if (action !== "status") {
      throw new SarvamHttpError(400, "Unknown Content Studio status action.");
    }

    const jobId = (searchParams.get("jobId") ?? "").trim();
    const jobToken = (searchParams.get("jobToken") ?? "").trim();
    if (!JOB_ID_PATTERN.test(jobId)) {
      throw new SarvamHttpError(400, "Missing or invalid jobId for dubbing status check.");
    }

    checkSameOrigin(req);
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Content Studio status check needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }
    checkDocPollRateLimit(req);

    if (!verifyDocPollToken(apiKey, jobId, jobToken)) {
      throw new SarvamHttpError(403, "Invalid or expired dubbing jobToken for this jobId.");
    }

    const result = await getDubbingStatus(apiKey, jobId);
    return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    return toErrorResponse(err);
  }
}
