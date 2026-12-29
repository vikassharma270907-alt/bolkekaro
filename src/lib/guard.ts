import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_CALLS_PER_WINDOW = 18;
const MAX_TRACKED_IPS = 500;
// In-memory per-instance rate-limit store; swap for a shared store (e.g. Redis/KV)
// in multi-instance production deployments.
const hitsByIp = new Map<string, { count: number; resetAt: number }>();
const pollHitsByIp = new Map<string, { count: number; resetAt: number }>();
const MAX_POLLS_PER_WINDOW = 60;

export const LIMITS = {
  maxAudioBytes: 2 * 1024 * 1024, // 2 MB (~15s webm/m4a/wav)
  maxDocBytes: 4 * 1024 * 1024, // 4 MB PDF/image for Document AI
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

function consumeRateLimit(
  store: Map<string, { count: number; resetAt: number }>,
  ip: string,
  limit: number,
  message: string
): void {
  const now = Date.now();
  const current = store.get(ip);

  if (!current || current.resetAt <= now) {
    if (current) {
      store.delete(ip);
    }
    if (store.size >= MAX_TRACKED_IPS) {
      for (const [k, v] of store) {
        if (v.resetAt <= now) store.delete(k);
      }
      while (store.size >= MAX_TRACKED_IPS) {
        const oldestIp = store.keys().next().value;
        if (oldestIp === undefined) break;
        store.delete(oldestIp);
      }
    }
    store.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return;
  }

  if (current.count >= limit) {
    throw new SarvamHttpError(429, message);
  }

  current.count += 1;
}

export function checkRateLimit(req: NextRequest): void {
  consumeRateLimit(
    hitsByIp,
    extractClientIp(req),
    MAX_CALLS_PER_WINDOW,
    "Rate limit reached (18 live calls per 10 min). Wait a bit or use Demo Sample mode."
  );
}

export function checkSameOrigin(req: NextRequest): void {
  // Only enforce same-origin checks when the request would spend the shared server key.
  if (req.headers.get("x-sarvam-key")?.trim()) {
    return;
  }

  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "cross-site") {
    throw new SarvamHttpError(403, "Cross-site requests are blocked when using the shared server key.");
  }

  const origin = req.headers.get("origin")?.trim();
  if (!origin) {
    return;
  }

  const trustForwarded =
    process.env.VERCEL === "1" ||
    Boolean(process.env.VERCEL_ENV) ||
    process.env.TRUST_X_FORWARDED_HOST === "1";
  const expectedHost = (
    trustForwarded
      ? req.headers.get("x-forwarded-host")?.split(",")[0] || req.headers.get("host") || ""
      : req.headers.get("host") || ""
  )
    .trim()
    .toLowerCase();

  if (!expectedHost) {
    return;
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    if (originHost !== expectedHost) {
      throw new SarvamHttpError(403, "Cross-origin requests are blocked when using the shared server key.");
    }
  } catch (err) {
    if (err instanceof SarvamHttpError) throw err;
    throw new SarvamHttpError(403, "Invalid Origin header.");
  }
}

const DOC_POLL_TOKEN_TTL_MS = 15 * 60 * 1000;

function deriveDocPollSecret(apiKey: string): Buffer {
  return createHash("sha256").update(`bolkekaro-doc-poll-v1:${apiKey}`).digest();
}

export function signDocPollToken(apiKey: string, jobId: string): string {
  const exp = Date.now() + DOC_POLL_TOKEN_TTL_MS;
  const payload = `${jobId}.${exp}`;
  const sig = createHmac("sha256", deriveDocPollSecret(apiKey)).update(payload).digest("base64url");
  return `${exp}.${sig}`;
}

export function verifyDocPollToken(apiKey: string, jobId: string, token: string): boolean {
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expRaw = token.slice(0, dot);
  const sigRaw = token.slice(dot + 1);
  if (!/^\d{10,16}$/.test(expRaw) || !/^[A-Za-z0-9_-]{20,86}$/.test(sigRaw)) {
    return false;
  }
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Date.now()) {
    return false;
  }
  const expectedSig = createHmac("sha256", deriveDocPollSecret(apiKey))
    .update(`${jobId}.${expRaw}`)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigRaw, "base64url");
  } catch {
    return false;
  }
  if (providedSig.byteLength !== expectedSig.byteLength) {
    return false;
  }
  return timingSafeEqual(providedSig, expectedSig);
}

export function checkDocPollRateLimit(req: NextRequest): void {
  consumeRateLimit(
    pollHitsByIp,
    extractClientIp(req),
    MAX_POLLS_PER_WINDOW,
    "Document polling limit reached (60 polls per 10 min). Wait a bit and retry."
  );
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
    return new SarvamHttpError(400, "Sarvam rejected the request parameters or file format.");
  }
  if (status === 404) {
    return new SarvamHttpError(404, "Requested Sarvam resource or job was not found.");
  }
  if (status === 409) {
    return new SarvamHttpError(409, "Sarvam could not complete this request due to a conflict. Try again.");
  }
  if (status === 413) {
    return new SarvamHttpError(
      413,
      "Uploaded file is too large for Sarvam. Keep audio under 2 MB and documents under 4 MB."
    );
  }
  if (status === 429) {
    return new SarvamHttpError(429, "Sarvam API rate limit reached. Try again in a moment.");
  }
  return new SarvamHttpError(502, `Sarvam API returned an unexpected status (${status}).`);
}

const ERROR_HEADERS = { "Cache-Control": "no-store" } as const;

export function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof SarvamHttpError) {
    return NextResponse.json({ error: err.safeMessage }, { status: err.status, headers: ERROR_HEADERS });
  }
  if (err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError")) {
    return NextResponse.json(
      { error: "Sarvam API timed out. Try again or use Demo Sample mode." },
      { status: 504, headers: ERROR_HEADERS }
    );
  }
  return NextResponse.json(
    { error: "Request failed before completing. Try again or switch to Demo Sample mode." },
    { status: 500, headers: ERROR_HEADERS }
  );
}
