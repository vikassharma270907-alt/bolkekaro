import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, LIMITS, resolveApiKey, SarvamHttpError, toErrorResponse } from "@/lib/guard";
import { transcribeAudio } from "@/lib/sarvam";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  try {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live voice transcription needs SARVAM_API_KEY (or paste yours in Judge BYO Key). Pick a Demo Sample or type instead."
      );
    }

    checkRateLimit(req);

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof Blob) || file.size === 0) {
      throw new SarvamHttpError(400, "No audio recorded. Try holding record for at least 1 second.");
    }
    if (file.size > LIMITS.maxAudioBytes) {
      throw new SarvamHttpError(400, "Audio clip is over 2 MB (~15s). Keep it short and try again.");
    }

    const fileName = file instanceof File && file.name ? file.name : "excuse.webm";
    const result = await transcribeAudio(apiKey, file, fileName);

    return NextResponse.json({
      source: "live",
      ...result,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
