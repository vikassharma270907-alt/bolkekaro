import { NextRequest, NextResponse } from "next/server";

const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_CALLS_PER_WINDOW = 18;
const MAX_TRACKED_IPS = 500;
// In-memory per-instance rate-limit store; swap for a shared store (e.g. Redis/KV)
// in multi-instance production deployments.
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

function parseIpHop(value: string | null, pick: "leftmost" | "rightmost"): string | null {
  if (!value) return null;
  const parts = value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  return pick === "leftmost" ? parts[0] : parts[parts.length - 1];
}

export function extractClientIp(req: Pick<Request, "headers">): string {
  const candidates: Array<{ value: string | null; pick: "leftmost" | "rightmost" }> = [];
  if (process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV)) {
    candidates.push({ value: req.headers.get("x-vercel-forwarded-for"), pick: "leftmost" });
  }
  if (process.env.TRUST_CF_CONNECTING_IP === "1") {
    candidates.push({ value: req.headers.get("cf-connecting-ip"), pick: "leftmost" });
  }
  candidates.push(
    { value: req.headers.get("x-real-ip"), pick: "rightmost" },
    { value: req.headers.get("x-forwarded-for"), pick: "rightmost" }
  );

  for (const { value, pick } of candidates) {
    const ip = parseIpHop(value, pick);
    if (ip) {
      return ip;
    }
  }
  return "local";
}

export function checkRateLimit(req: NextRequest): void {
  const ip = extractClientIp(req);
  const now = Date.now();
  const current = hitsByIp.get(ip);

  if (!current || current.resetAt <= now) {
    if (current) {
      hitsByIp.delete(ip);
    }
    if (hitsByIp.size >= MAX_TRACKED_IPS) {
      for (const [k, v] of hitsByIp) {
        if (v.resetAt <= now) hitsByIp.delete(k);
      }
      while (hitsByIp.size >= MAX_TRACKED_IPS) {
        const oldestIp = hitsByIp.keys().next().value;
        if (oldestIp === undefined) break;
        hitsByIp.delete(oldestIp);
      }
    }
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
