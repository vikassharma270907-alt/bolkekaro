import { NextRequest, NextResponse } from "next/server";
import { getCached, makeCacheKey, setCached } from "@/lib/cache";
import { checkRateLimit, resolveApiKey, SarvamHttpError, toErrorResponse } from "@/lib/guard";
import { createDubbingJob, startDubbingJob, getDubbingStatus, instantVoiceClone } from "@/lib/content-studio";
import type { DubbingJob } from "@/lib/content-studio";

export const maxDuration = 45;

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
  file?: unknown; // handled as multipart in a dedicated route; JSON route accepts metadata only
  languageCode?: unknown;
  speakerName?: unknown;
};

function asStringArray(value: unknown, fallback: string[]): string[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === "string").length > 0
      ? value.filter((v): v is string => typeof v === "string")
      : fallback;
  }
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  return fallback;
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      return handleVoiceClone(req);
    }

    const body = (await req.json().catch(() => ({}))) as Body;

    const action = typeof body.action === "string" ? body.action : "dub";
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
      const targetLangs = asStringArray(body.targetLangs, ["hi-IN", "ta-IN", "te-IN"]);
      const job = await createDubbingJob(apiKey, {
        srcLang,
        targetLangs,
        exportOptions: asStringArray(body.exportOptions, ["video", "audio", "srt"]) as any,
        voiceCloning: typeof body.voiceCloning === "boolean" ? body.voiceCloning : false,
        numSpeakers:
          typeof body.numSpeakers === "number" && body.numSpeakers > 0 ? body.numSpeakers : 1,
        disableWatermark: typeof body.disableWatermark === "boolean" ? body.disableWatermark : true,
        register:
          typeof body.register === "string"
            ? (body.register as "formal" | "common-indic" | "classic-colloquial" | "modern-colloquial" | "academic" | "auto")
            : "modern-colloquial",
        jobName:
          typeof body.jobName === "string" && body.jobName.trim()
            ? body.jobName.trim()
            : undefined,
      });
      const payload: Omit<DubbingJob, "status"> & { status: DubbingJob["status"] } = {
        jobId: job.jobId,
        uploadUrl: job.uploadUrl,
        targetLangs: job.targetLangs,
        status: "created",
      };
      return NextResponse.json({ source: "live", ...payload });
    }

    if (action === "start") {
      const jobId = typeof body.jobId === "string" && body.jobId.trim() ? body.jobId.trim() : "";
      if (!jobId) {
        throw new SarvamHttpError(400, "No jobId provided to start dubbing job.");
      }
      const result = await startDubbingJob(apiKey, jobId);
      return NextResponse.json({ source: "live", ...result });
    }

    throw new SarvamHttpError(400, "Unknown Content Studio action. Use 'dub' or 'start'.");
  } catch (err) {
    return toErrorResponse(err);
  }
}

async function handleVoiceClone(req: NextRequest): Promise<NextResponse> {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const languageCode = formData.get("languageCode");
    const speakerName = formData.get("speakerName");

    if (!(file instanceof File)) {
      throw new SarvamHttpError(400, "No voice sample file provided for voice cloning.");
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Content Studio voice cloning needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }

    checkRateLimit(req);

    const result = await instantVoiceClone(apiKey, {
      fileBlob: file as Blob,
      fileName: file.name || "voice-sample.wav",
      languageCode:
        typeof languageCode === "string" && languageCode.trim() ? languageCode.trim() : "en-IN",
      speakerName:
        typeof speakerName === "string" && speakerName.trim() ? speakerName.trim() : "BolKeKaro speaker",
    });

    return NextResponse.json({ source: "live", ...result });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action") ?? "status";
    const jobId = searchParams.get("jobId") ?? "";
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Content Studio status check needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }

    if (action === "status") {
      if (!jobId) {
        throw new SarvamHttpError(400, "No jobId provided for dubbing status check.");
      }
      const result = await getDubbingStatus(apiKey, jobId);
      return NextResponse.json({ source: "live", ...result });
    }

    throw new SarvamHttpError(400, "Unknown Content Studio status action.");
  } catch (err) {
    return toErrorResponse(err);
  }
}
