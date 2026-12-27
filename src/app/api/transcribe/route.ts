import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, LIMITS, resolveApiKey, SarvamHttpError, toErrorResponse } from "@/lib/guard";
import { transcribeAudio } from "@/lib/sarvam";

export const maxDuration = 30;

// Allow small multipart framing overhead above the audio file cap
const MAX_MULTIPART_BODY_BYTES = LIMITS.maxAudioBytes + 64 * 1024;

async function readBoundedBody(req: NextRequest, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const contentLengthHeader = req.headers.get("content-length")?.trim();
  if (contentLengthHeader && /^\d+$/.test(contentLengthHeader)) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new SarvamHttpError(413, "Audio upload is too large. Keep it under 2 MB (~15s) and try again.");
    }
  }

  if (!req.body) {
    throw new SarvamHttpError(400, "No audio recorded. Try holding record for at least 1 second.");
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
        throw new SarvamHttpError(413, "Audio upload is too large. Keep it under 2 MB (~15s) and try again.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new SarvamHttpError(400, "No audio recorded. Try holding record for at least 1 second.");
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
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live voice transcription needs SARVAM_API_KEY (or paste yours in Judge BYO Key). Pick a Demo Sample or type instead."
      );
    }

    checkRateLimit(req);

    const contentEncoding = req.headers.get("content-encoding")?.trim();
    if (contentEncoding && contentEncoding.toLowerCase() !== "identity") {
      throw new SarvamHttpError(415, "Unsupported content encoding for audio upload.");
    }

    const contentType = req.headers.get("content-type")?.trim() ?? "";
    if (!/^multipart\/form-data\b/i.test(contentType)) {
      throw new SarvamHttpError(400, "Audio upload must use multipart/form-data.");
    }

    const bodyBytes = await readBoundedBody(req, MAX_MULTIPART_BODY_BYTES);
    let form: FormData;
    try {
      form = await new Response(bodyBytes, { headers: { "content-type": contentType } }).formData();
    } catch {
      throw new SarvamHttpError(400, "Could not parse audio upload.");
    }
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
