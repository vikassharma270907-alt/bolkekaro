import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { hasDatabase, insertWinForClient, listWinsForClient } from "@/lib/db";
import { extractClientIp, SarvamHttpError, toErrorResponse } from "@/lib/guard";

export const maxDuration = 15;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const COOKIE_NAME = "bk_cid";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year
const MAX_JSON_BYTES = 4 * 1024; // 4 KB strict body cap
const LANG_PATTERN = /^(en-HI|[a-z]{2,3}-[A-Z]{2})$/;
const ALLOWED_SOURCES = new Set(["live", "sample", "cache"]);
const CID_PATTERN = /^[0-9a-f-]{20,64}$/i;

// Separate rate-limit buckets so win logging never consumes Sarvam AI quota.
const WINS_WINDOW_MS = 10 * 60 * 1000;
const MAX_WINS_TRACKED_IPS = 500;
const winsReadHits = new Map<string, { count: number; resetAt: number }>();
const winsWriteHits = new Map<string, { count: number; resetAt: number }>();

function checkWinsLimit(
  store: Map<string, { count: number; resetAt: number }>,
  req: NextRequest,
  limit: number,
  message: string
): void {
  const ip = extractClientIp(req);
  const now = Date.now();
  const current = store.get(ip);
  if (!current || current.resetAt <= now) {
    if (current) store.delete(ip);
    if (store.size >= MAX_WINS_TRACKED_IPS) {
      for (const [k, v] of store) {
        if (v.resetAt <= now) store.delete(k);
      }
      while (store.size >= MAX_WINS_TRACKED_IPS) {
        const oldest = store.keys().next().value;
        if (oldest === undefined) break;
        store.delete(oldest);
      }
    }
    store.set(ip, { count: 1, resetAt: now + WINS_WINDOW_MS });
    return;
  }
  if (current.count >= limit) {
    throw new SarvamHttpError(429, message);
  }
  current.count += 1;
}

type Body = {
  cardKey?: unknown;
  excuseTitle?: unknown;
  microStep?: unknown;
  languageCode?: unknown;
  source?: unknown;
};

function getCookieSecret(): Buffer {
  const material =
    process.env.WINS_COOKIE_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.SARVAM_API_KEY?.trim() ||
    "bolkekaro-local-ephemeral-v1";
  return createHash("sha256").update(`bolkekaro-wins-cookie-v1:${material}`).digest();
}

function signClientId(clientId: string): string {
  const sig = createHmac("sha256", getCookieSecret()).update(clientId).digest("base64url");
  return `${clientId}.${sig}`;
}

function verifyClientIdCookie(raw: string | undefined): string | null {
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0) return null;
  const cid = raw.slice(0, dot);
  const sigRaw = raw.slice(dot + 1);
  if (!CID_PATTERN.test(cid) || !/^[A-Za-z0-9_-]{20,86}$/.test(sigRaw)) {
    return null;
  }
  const expected = createHmac("sha256", getCookieSecret()).update(cid).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(sigRaw, "base64url");
  } catch {
    return null;
  }
  if (provided.byteLength !== expected.byteLength) return null;
  return timingSafeEqual(provided, expected) ? cid : null;
}

function isSecureRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto) return proto === "https";
  return req.url.startsWith("https://");
}

function attachClientCookie(res: NextResponse, req: NextRequest, clientId: string): void {
  res.cookies.set({
    name: COOKIE_NAME,
    value: signClientId(clientId),
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

function getExpectedHost(req: NextRequest): string {
  const trustForwardedHost =
    process.env.VERCEL === "1" ||
    Boolean(process.env.VERCEL_ENV) ||
    process.env.TRUST_X_FORWARDED_HOST === "1";
  const raw = trustForwardedHost
    ? req.headers.get("x-forwarded-host")?.split(",")[0] || req.headers.get("host") || ""
    : req.headers.get("host") || "";
  return raw.trim().toLowerCase();
}

function assertSameOriginStrict(req: NextRequest, requireOrigin: boolean): void {
  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "cross-site") {
    throw new SarvamHttpError(403, "Cross-site requests are blocked for win history.");
  }

  const origin = req.headers.get("origin")?.trim();
  if (!origin) {
    if (requireOrigin && process.env.NODE_ENV === "production" && fetchSite !== "same-origin") {
      throw new SarvamHttpError(403, "Origin header is required for saving wins.");
    }
    return;
  }

  const expectedHost = getExpectedHost(req);
  if (!expectedHost) return;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    if (originHost !== expectedHost) {
      throw new SarvamHttpError(403, "Cross-origin requests are blocked for win history.");
    }
  } catch (err) {
    if (err instanceof SarvamHttpError) throw err;
    throw new SarvamHttpError(403, "Invalid Origin header.");
  }
}

async function readBoundedJson(req: NextRequest, maxBytes: number): Promise<Body> {
  const lenHeader = req.headers.get("content-length")?.trim();
  if (lenHeader && /^\d+$/.test(lenHeader) && Number(lenHeader) > maxBytes) {
    throw new SarvamHttpError(413, "Win payload is too large (max 4 KB).");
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
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new SarvamHttpError(413, "Win payload is too large (max 4 KB).");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(combined));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Body) : {};
  } catch {
    throw new SarvamHttpError(400, "Invalid JSON payload.");
  }
}

export async function GET(req: NextRequest) {
  try {
    assertSameOriginStrict(req, false);

    if (!hasDatabase()) {
      return NextResponse.json(
        { mode: "local", wins: [], totalWins: 0, streakDays: 0 },
        { headers: NO_STORE_HEADERS }
      );
    }

    checkWinsLimit(
      winsReadHits,
      req,
      60,
      "Win history read limit reached. Try again in a moment."
    );

    const existingCid = verifyClientIdCookie(req.cookies.get(COOKIE_NAME)?.value);
    const clientId = existingCid ?? randomUUID();

    const result = await listWinsForClient(clientId, 30);
    const res = NextResponse.json(
      { mode: "postgres", ...result },
      { headers: NO_STORE_HEADERS }
    );
    if (!existingCid) {
      attachClientCookie(res, req, clientId);
    }
    return res;
  } catch (err) {
    if (err instanceof SarvamHttpError) {
      return toErrorResponse(err);
    }
    return NextResponse.json(
      {
        mode: "local",
        error: "Database temporarily unavailable. Wins stay saved locally on this device.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOriginStrict(req, true);

    const body = await readBoundedJson(req, MAX_JSON_BYTES);

    const cardKey = typeof body.cardKey === "string" ? body.cardKey.trim().slice(0, 240) : "";
    const excuseTitle =
      typeof body.excuseTitle === "string" ? body.excuseTitle.trim().slice(0, 120) : "";
    const microStep =
      typeof body.microStep === "string" ? body.microStep.trim().slice(0, 280) : "";
    const rawLang =
      typeof body.languageCode === "string" ? body.languageCode.trim() : "en-HI";
    const languageCode = LANG_PATTERN.test(rawLang) ? rawLang : "en-HI";
    const rawSource = typeof body.source === "string" ? body.source.trim() : "sample";
    const source = (ALLOWED_SOURCES.has(rawSource) ? rawSource : "sample") as
      | "live"
      | "sample"
      | "cache";

    if (!cardKey || !excuseTitle || !microStep) {
      throw new SarvamHttpError(400, "cardKey, excuseTitle, and microStep are required.");
    }

    if (!hasDatabase()) {
      return NextResponse.json(
        {
          mode: "local",
          saved: false,
          message: "No DATABASE_URL configured; saved locally on this device.",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    checkWinsLimit(
      winsWriteHits,
      req,
      30,
      "Too many win saves in 10 minutes. Wait a bit and retry."
    );

    const existingCid = verifyClientIdCookie(req.cookies.get(COOKIE_NAME)?.value);
    const clientId = existingCid ?? randomUUID();

    const result = await insertWinForClient({
      id: randomUUID(),
      clientId,
      cardKey,
      excuseTitle,
      microStep,
      languageCode,
      source,
    });

    const res = NextResponse.json(
      { mode: "postgres", saved: !result.duplicate, ...result },
      { status: result.duplicate ? 200 : 201, headers: NO_STORE_HEADERS }
    );
    if (!existingCid) {
      attachClientCookie(res, req, clientId);
    }
    return res;
  } catch (err) {
    if (err instanceof SarvamHttpError) {
      return toErrorResponse(err);
    }
    return NextResponse.json(
      {
        mode: "local",
        saved: false,
        error: "Database temporarily unavailable. Win was kept locally on this device.",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
