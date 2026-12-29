import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { attachAnonCookie, getExpectedHost, resolveOwnerContext } from "@/lib/auth";
import {
  deletePresetForOwner,
  hasDatabase,
  insertPresetForOwner,
  listPresetsForOwner,
} from "@/lib/db";
import { extractClientIp, SarvamHttpError, toErrorResponse } from "@/lib/guard";

export const maxDuration = 15;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;
const MAX_JSON_BYTES = 4 * 1024;
const ID_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;

const WINDOW_MS = 10 * 60 * 1000;
const presetReadHits = new Map<string, { count: number; resetAt: number }>();
const presetWriteHits = new Map<string, { count: number; resetAt: number }>();

function checkPresetLimit(
  store: Map<string, { count: number; resetAt: number }>,
  req: NextRequest,
  limit: number
): void {
  const ip = extractClientIp(req);
  const now = Date.now();
  const current = store.get(ip);
  if (!current || current.resetAt <= now) {
    if (current) store.delete(ip);
    if (store.size >= 500) {
      for (const [k, v] of store) {
        if (v.resetAt <= now) store.delete(k);
      }
      while (store.size >= 500) {
        const oldest = store.keys().next().value;
        if (oldest === undefined) break;
        store.delete(oldest);
      }
    }
    store.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  if (current.count >= limit) {
    throw new SarvamHttpError(429, "Too many preset requests. Wait a moment and retry.");
  }
  current.count += 1;
}

function assertSameOriginStrict(req: NextRequest, requireOrigin: boolean): void {
  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "cross-site") {
    throw new SarvamHttpError(403, "Cross-site requests are blocked for presets.");
  }
  const origin = req.headers.get("origin")?.trim();
  if (!origin) {
    if (requireOrigin && process.env.NODE_ENV === "production" && fetchSite !== "same-origin") {
      throw new SarvamHttpError(403, "Origin header is required.");
    }
    return;
  }
  const expectedHost = getExpectedHost(req);
  if (!expectedHost) return;
  try {
    if (new URL(origin).host.toLowerCase() !== expectedHost) {
      throw new SarvamHttpError(403, "Cross-origin requests are blocked for presets.");
    }
  } catch (err) {
    if (err instanceof SarvamHttpError) throw err;
    throw new SarvamHttpError(403, "Invalid Origin header.");
  }
}

async function readBoundedJson(req: NextRequest): Promise<Record<string, unknown>> {
  const len = req.headers.get("content-length")?.trim();
  if (len && /^\d+$/.test(len) && Number(len) > MAX_JSON_BYTES) {
    throw new SarvamHttpError(413, "Preset payload too large (max 4 KB).");
  }
  if (!req.body) throw new SarvamHttpError(400, "Missing request body.");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_JSON_BYTES) {
        await reader.cancel().catch(() => {});
        throw new SarvamHttpError(413, "Preset payload too large (max 4 KB).");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buf));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    throw new SarvamHttpError(400, "Invalid JSON payload.");
  }
}

export async function GET(req: NextRequest) {
  try {
    assertSameOriginStrict(req, false);
    if (!hasDatabase()) {
      return NextResponse.json({ mode: "local", presets: [] }, { headers: NO_STORE_HEADERS });
    }
    checkPresetLimit(presetReadHits, req, 60);

    const ctx = await resolveOwnerContext(req);
    const presets = await listPresetsForOwner(ctx.ownerId, 30);
    const res = NextResponse.json(
      { mode: "postgres", presets },
      { headers: NO_STORE_HEADERS }
    );
    if (ctx.needsAnonCookie && ctx.anonClientId) {
      attachAnonCookie(res, req, ctx.anonClientId);
    }
    return res;
  } catch (err) {
    if (err instanceof SarvamHttpError) return toErrorResponse(err);
    return NextResponse.json(
      { mode: "local", error: "Database unavailable. Presets stay saved locally." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOriginStrict(req, true);
    const body = await readBoundedJson(req);

    const title = typeof body.title === "string" ? body.title.trim().slice(0, 60) : "";
    const excuseText =
      typeof body.excuseText === "string" ? body.excuseText.trim().slice(0, 400) : "";
    const draftNote =
      typeof body.draftNote === "string" && body.draftNote.trim()
        ? body.draftNote.trim().slice(0, 240)
        : undefined;

    if (!title || !excuseText) {
      throw new SarvamHttpError(400, "Both title and excuseText are required.");
    }

    if (!hasDatabase()) {
      return NextResponse.json(
        { mode: "local", saved: false },
        { headers: NO_STORE_HEADERS }
      );
    }

    checkPresetLimit(presetWriteHits, req, 30);

    const ctx = await resolveOwnerContext(req);
    const preset = await insertPresetForOwner({
      id: randomUUID(),
      ownerId: ctx.ownerId,
      title,
      excuseText,
      draftNote,
    });

    const res = NextResponse.json(
      { mode: "postgres", saved: true, preset },
      { status: 201, headers: NO_STORE_HEADERS }
    );
    if (ctx.needsAnonCookie && ctx.anonClientId) {
      attachAnonCookie(res, req, ctx.anonClientId);
    }
    return res;
  } catch (err) {
    if (err instanceof SarvamHttpError) return toErrorResponse(err);
    return NextResponse.json(
      { mode: "local", saved: false, error: "Database unavailable. Preset saved locally." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    assertSameOriginStrict(req, true);
    const presetId = (req.nextUrl.searchParams.get("id") ?? "").trim();
    if (!ID_PATTERN.test(presetId)) {
      throw new SarvamHttpError(400, "Missing or invalid preset id.");
    }

    if (!hasDatabase()) {
      return NextResponse.json({ mode: "local", deleted: false }, { headers: NO_STORE_HEADERS });
    }
    checkPresetLimit(presetWriteHits, req, 30);

    const ctx = await resolveOwnerContext(req);
    const deleted = await deletePresetForOwner(ctx.ownerId, presetId);
    const res = NextResponse.json(
      { mode: "postgres", deleted },
      { headers: NO_STORE_HEADERS }
    );
    if (ctx.needsAnonCookie && ctx.anonClientId) {
      attachAnonCookie(res, req, ctx.anonClientId);
    }
    return res;
  } catch (err) {
    if (err instanceof SarvamHttpError) return toErrorResponse(err);
    return NextResponse.json(
      { mode: "local", error: "Database unavailable." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
