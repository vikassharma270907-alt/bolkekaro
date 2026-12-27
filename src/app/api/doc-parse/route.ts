import { NextRequest, NextResponse } from "next/server";
import {
  checkDocPollRateLimit,
  checkRateLimit,
  checkSameOrigin,
  LIMITS,
  resolveApiKey,
  SarvamHttpError,
  signDocPollToken,
  toErrorResponse,
  verifyDocPollToken,
} from "@/lib/guard";
import { parseDocumentJob, pollDocumentJob } from "@/lib/sarvam";

export const maxDuration = 45;

const MAX_MULTIPART_BODY_BYTES = LIMITS.maxDocBytes + 64 * 1024;
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{8,120}$/;

async function readBoundedBody(req: NextRequest, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const contentLengthHeader = req.headers.get("content-length")?.trim();
  if (contentLengthHeader && /^\d+$/.test(contentLengthHeader)) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new SarvamHttpError(413, "Document is too large. Keep it under 4 MB and try again.");
    }
  }

  if (!req.body) {
    throw new SarvamHttpError(400, "No document uploaded. Choose a PDF, PNG, JPEG, or WebP file.");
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
        throw new SarvamHttpError(413, "Document is too large. Keep it under 4 MB and try again.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new SarvamHttpError(400, "Uploaded file was empty.");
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
        "Document parsing needs SARVAM_API_KEY (or paste yours in Judge BYO Key). Try typing your task instead."
      );
    }

    checkSameOrigin(req);
    checkRateLimit(req);

    const contentEncoding = req.headers.get("content-encoding")?.trim();
    if (contentEncoding && contentEncoding.toLowerCase() !== "identity") {
      throw new SarvamHttpError(415, "Unsupported content encoding for document upload.");
    }

    const contentType = req.headers.get("content-type")?.trim() ?? "";
    if (!/^multipart\/form-data\b/i.test(contentType)) {
      throw new SarvamHttpError(400, "Document upload must use multipart/form-data.");
    }

    const bodyBytes = await readBoundedBody(req, MAX_MULTIPART_BODY_BYTES);
    let form: FormData;
    try {
      form = await new Response(bodyBytes, { headers: { "content-type": contentType } }).formData();
    } catch {
      throw new SarvamHttpError(400, "Could not parse document upload.");
    }

    const file = form.get("file");
    if (!(file instanceof Blob) || file.size === 0) {
      throw new SarvamHttpError(400, "No document uploaded. Choose a PDF, PNG, JPEG, or WebP file.");
    }
    if (file.size > LIMITS.maxDocBytes) {
      throw new SarvamHttpError(400, "Document is over 4 MB. Keep it smaller and try again.");
    }

    const fileName = file instanceof File ? file.name : undefined;
    const result = await parseDocumentJob(apiKey, file, fileName);
    const pollToken =
      result.status === "pending" || result.status === "running"
        ? signDocPollToken(apiKey, result.jobId)
        : undefined;
    return NextResponse.json(
      {
        source: "live",
        ...result,
        ...(pollToken ? { pollToken } : {}),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(401, "Document polling needs SARVAM_API_KEY (or Judge BYO Key).");
    }

    checkSameOrigin(req);
    checkDocPollRateLimit(req);

    const jobId = req.nextUrl.searchParams.get("jobId")?.trim() ?? "";
    if (!JOB_ID_PATTERN.test(jobId)) {
      throw new SarvamHttpError(400, "Invalid Document AI job ID.");
    }

    const pollToken = req.nextUrl.searchParams.get("pollToken")?.trim() ?? "";
    if (!pollToken || !verifyDocPollToken(apiKey, jobId, pollToken)) {
      throw new SarvamHttpError(403, "Invalid or expired Document AI poll token.");
    }

    const result = await pollDocumentJob(apiKey, jobId);
    return NextResponse.json(
      {
        source: "live",
        ...result,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
