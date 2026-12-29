import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { attachAnonCookie, getExpectedHost, resolveOwnerContext } from "@/lib/auth";
import { hasDatabase, insertWinForClient, listWinsForClient } from "@/lib/db";
import { extractClientIp, SarvamHttpError, toErrorResponse } from "@/lib/guard";

export const maxDuration = 15;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const MAX_JSON_BYTES = 4 * 1024;
const LANG_PATTERN = /^(en-HI|[a-z]{2,3}-[A-Z]{2})$/;
const ALLOWED_SOURCES = new Set(["live", "sample", "cache"]);

// Separate rate-limit buckets so win logging never consumes Sarvam AI quota.
const WINS_WINDOW_MS = 10 * 60 * 1000;
const MAX_WINS_TRACKED_IPS = 500;
const winsReadHits = new Map<string, { count: number; resetAt: number }>();
const winsWriteHits = new Map<string, { count: number; resetAt: number }>();

type Body = {
  cardKey?: unknown;
  excuseTitle?: unknown;
  microStep?: unknown;
  languageCode?: unknown;
  source?: unknown;
};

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

    checkWinsLimit(winsReadHits, req, 60, "Win history read limit reached. Try again in a moment.");

    const ctx = await resolveOwnerContext(req);
    const result = await listWinsForClient(ctx.ownerId, 60);
    const res = NextResponse.json(
      { mode: "postgres", ...result },
      { headers: NO_STORE_HEADERS }
    );
    if (ctx.needsAnonCookie && ctx.anonClientId) {
      attachAnonCookie(res, req, ctx.anonClientId);
    }
    return res;
  } catch (err) {
    if (err instanceof SarvamHttpError) return toErrorResponse(err);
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

    checkWinsLimit(winsWriteHits, req, 30, "Too many win saves in 10 minutes. Wait a bit and retry.");

    const ctx = await resolveOwnerContext(req);
    const result = await insertWinForClient({
      id: randomUUID(),
      clientId: ctx.ownerId,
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
    if (ctx.needsAnonCookie && ctx.anonClientId) {
      attachAnonCookie(res, req, ctx.anonClientId);
    }
    return res;
  } catch (err) {
    if (err instanceof SarvamHttpError) return toErrorResponse(err);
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
