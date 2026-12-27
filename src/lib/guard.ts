import { NextRequest, NextResponse } from "next/server";

const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_CALLS_PER_WINDOW = 18;
const hitsByIp = new Map<string, { count: number; resetAt: number }>();

export const LIMITS = {
  maxAudioBytes: 2 * 1024 * 1024, // 2 MB (~15s webm/m4a/wav)
  maxExcuseChars: 400,
  maxTtsChars: 200,
  maxTranslateChars: 500,
} as const;

export class SarvamHttpError extends Error {
  status: number;
  safeMessage: string;

  constructor(status: number, safeMessage: string) {
    super(safeMessage);
    this.name = "SarvamHttpError";
    this.status = status;
    this.safeMessage = safeMessage;
  }
}

export function hasServerKey(): boolean {
  const key = process.env.SARVAM_API_KEY?.trim();
  return Boolean(key && key !== "your_sarvam_api_key_here");
}

export function resolveApiKey(req: NextRequest): string | null {
  const override = req.headers.get("x-sarvam-key")?.trim();
  if (override) {
    // Basic sanity check without echoing the key value
    if (override.length < 8 || override.length > 256 || /\s/.test(override)) {
      throw new SarvamHttpError(400, "Provided Sarvam API key format looks invalid.");
    }
    return override;
  }
  const serverKey = process.env.SARVAM_API_KEY?.trim();
  if (serverKey && serverKey !== "your_sarvam_api_key_here") {
    return serverKey;
  }
  return null;
}

export function checkRateLimit(req: NextRequest): void {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local";
  const now = Date.now();
  if (hitsByIp.size >= 500) {
    for (const [k, v] of hitsByIp) {
      if (v.resetAt <= now) hitsByIp.delete(k);
    }
  }
  const current = hitsByIp.get(ip);

  if (!current || current.resetAt <= now) {
    hitsByIp.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return;
  }

  if (current.count >= MAX_CALLS_PER_WINDOW) {
    throw new SarvamHttpError(
      429,
      "Rate limit reached (18 live calls per 10 min). Wait a bit or use Demo Sample mode."
    );
  }

  current.count += 1;
}

export function mapUpstreamStatus(status: number): SarvamHttpError {
  if (status === 401 || status === 403) {
    return new SarvamHttpError(
      403,
      "Invalid Sarvam API key. Switch to Demo Sample mode or check your key."
    );
  }
  if (status === 402) {
    return new SarvamHttpError(
      402,
      "Sarvam credits exhausted. Switch to Demo Sample mode or add your own key."
    );
  }
  if (status === 400) {
    return new SarvamHttpError(400, "Sarvam rejected the request parameters or audio format.");
  }
  if (status === 429) {
    return new SarvamHttpError(429, "Sarvam API rate limit reached. Try again in a moment.");
  }
  return new SarvamHttpError(502, `Sarvam API returned an unexpected status (${status}).`);
}

export function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof SarvamHttpError) {
    return NextResponse.json({ error: err.safeMessage }, { status: err.status });
  }
  if (err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return NextResponse.json(
      { error: "Sarvam API timed out after 15s. Try again or use Demo Sample mode." },
      { status: 504 }
    );
  }
  return NextResponse.json(
    { error: "Request failed before completing. Try again or switch to Demo Sample mode." },
    { status: 500 }
  );
}
