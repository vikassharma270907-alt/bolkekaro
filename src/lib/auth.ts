import { auth, currentUser } from "@clerk/nextjs/server";
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDbSessionUser, hasDatabase } from "./db";
import type { AuthUser } from "./types";

export function hasClerkConfigured(): boolean {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() ?? "";
  const sk = process.env.CLERK_SECRET_KEY?.trim() ?? "";
  return pk.startsWith("pk_") && sk.startsWith("sk_");
}

export const ANON_COOKIE_NAME = "bk_cid";
export const SESSION_COOKIE_NAME = "bk_session";
export const OAUTH_COOKIE_NAME = "bk_oauth";

export const ANON_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year
export const SESSION_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
export const OAUTH_COOKIE_MAX_AGE = 60 * 10; // 10 minutes

const CID_PATTERN = /^[0-9a-f-]{20,64}$/i;

const globalForAuth = globalThis as unknown as {
  bolkekaroDevSecret?: string;
};

function getExplicitSecret(): string | null {
  const s =
    process.env.AUTH_SESSION_SECRET?.trim() ||
    process.env.WINS_COOKIE_SECRET?.trim() ||
    "";
  return s.length >= 16 ? s : null;
}

export function hasSessionSecret(): boolean {
  return process.env.NODE_ENV !== "production" || getExplicitSecret() !== null;
}

export function hasGoogleOAuth(): boolean {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return false;
  if (clientId.includes("your_google_") || clientSecret.includes("your_google_")) return false;
  if (clientId.length <= 10 || clientSecret.length <= 8) return false;
  return hasSessionSecret();
}

function getSigningSecret(scope: string): Buffer {
  const explicit = getExplicitSecret();
  if (explicit) {
    return createHash("sha256").update(`bolkekaro-${scope}-v1:${explicit}`).digest();
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SESSION_SECRET (min 16 chars) is required in production.");
  }
  if (!globalForAuth.bolkekaroDevSecret) {
    globalForAuth.bolkekaroDevSecret = randomBytes(32).toString("hex");
  }
  return createHash("sha256")
    .update(`bolkekaro-${scope}-v1:${globalForAuth.bolkekaroDevSecret}`)
    .digest();
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function signPayload(payload: string, scope: string): string {
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const sig = createHmac("sha256", getSigningSecret(scope)).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySignedPayload(raw: string | undefined, scope: string): string | null {
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0) return null;
  const encoded = raw.slice(0, dot);
  const sigRaw = raw.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]{4,4096}$/.test(encoded) || !/^[A-Za-z0-9_-]{20,86}$/.test(sigRaw)) {
    return null;
  }
  const expected = createHmac("sha256", getSigningSecret(scope)).update(encoded).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(sigRaw, "base64url");
  } catch {
    return null;
  }
  if (provided.byteLength !== expected.byteLength) return null;
  if (!timingSafeEqual(provided, expected)) return null;
  try {
    return Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

export function isSecureRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  const protoHeader = req.headers.get("x-forwarded-proto");
  if (protoHeader) {
    const parts = protoHeader
      .split(",")
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    const rightmost = parts[parts.length - 1];
    if (rightmost) return rightmost === "https";
  }
  return req.url.startsWith("https://");
}

export function getPublicOrigin(req: NextRequest): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
        return parsed.origin;
      }
    } catch {
      // Fall through to platform env vars
    }
  }

  // Prefer trusted platform env vars over caller-influenced x-forwarded-host.
  const renderExternalUrl = process.env.RENDER_EXTERNAL_URL?.trim();
  if (renderExternalUrl) {
    try {
      const parsed = new URL(renderExternalUrl);
      if (parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fall through
    }
  }
  const vercelProdHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdHost && /^[A-Za-z0-9.-]+$/.test(vercelProdHost)) {
    return `https://${vercelProdHost}`;
  }
  const vercelHost = process.env.VERCEL_URL?.trim();
  if (vercelHost && /^[A-Za-z0-9.-]+$/.test(vercelHost)) {
    return `https://${vercelHost}`;
  }

  if (process.env.TRUST_X_FORWARDED_HOST === "1") {
    const host = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    if (host && /^[A-Za-z0-9.:-]+$/.test(host)) {
      const proto = isSecureRequest(req) ? "https" : "http";
      return `${proto}://${host}`;
    }
  }

  return req.nextUrl.origin;
}

export function sanitizeNextPath(raw: string | null): string {
  if (!raw) return "/";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return "/";
  }
  try {
    const parsed = new URL(trimmed, "http://internal.invalid");
    if (parsed.origin !== "http://internal.invalid") {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`.slice(0, 120) || "/";
  } catch {
    return "/";
  }
}

export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function generateOAuthState(): string {
  return randomBytes(24).toString("base64url");
}

export function signAnonClientId(clientId: string): string {
  const sig = createHmac("sha256", getSigningSecret("wins-cookie"))
    .update(clientId)
    .digest("base64url");
  return `${clientId}.${sig}`;
}

function verifyAnonHmac(cid: string, sigRaw: string, secret: Buffer): boolean {
  const expected = createHmac("sha256", secret).update(cid).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(sigRaw, "base64url");
  } catch {
    return false;
  }
  if (provided.byteLength !== expected.byteLength) return false;
  return timingSafeEqual(provided, expected);
}

export function verifyAnonClientId(raw: string | undefined): string | null {
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0) return null;
  const cid = raw.slice(0, dot);
  const sigRaw = raw.slice(dot + 1);
  if (!CID_PATTERN.test(cid) || !/^[A-Za-z0-9_-]{20,86}$/.test(sigRaw)) {
    return null;
  }
  if (verifyAnonHmac(cid, sigRaw, getSigningSecret("wins-cookie"))) {
    return cid;
  }
  // Backwards-compatibility: verify cookies signed before AUTH_SESSION_SECRET existed.
  const legacyMaterial =
    process.env.WINS_COOKIE_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.SARVAM_API_KEY?.trim() ||
    "";
  if (legacyMaterial) {
    const legacySecret = createHash("sha256")
      .update(`bolkekaro-wins-cookie-v1:${legacyMaterial}`)
      .digest();
    if (verifyAnonHmac(cid, sigRaw, legacySecret)) {
      return cid;
    }
  }
  return null;
}

export function attachAnonCookie(res: NextResponse, req: NextRequest, clientId: string): void {
  res.cookies.set({
    name: ANON_COOKIE_NAME,
    value: signAnonClientId(clientId),
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: ANON_COOKIE_MAX_AGE,
  });
}

export function createStatelessSessionCookie(user: AuthUser): string {
  const exp = Date.now() + SESSION_COOKIE_MAX_AGE * 1000;
  return signPayload(JSON.stringify({ user, exp }), "session-stateless");
}

export async function getSessionUser(req: NextRequest): Promise<AuthUser | null> {
  if (hasClerkConfigured()) {
    try {
      const { userId } = await auth();
      if (!userId) return null;
      const u = await currentUser();
      if (!u) return null;
      const email = u.primaryEmailAddress?.emailAddress ?? "";
      return {
        id: `clerk:${userId}`,
        email,
        name: u.fullName || u.firstName || email.split("@")[0] || "Builder",
        picture: u.imageUrl || null,
      };
    } catch {
      // Clerk is authoritative when configured; never fall back to legacy cookies.
      return null;
    }
  }

  const rawCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!rawCookie) return null;

  if (hasDatabase()) {
    const token = verifySignedPayload(rawCookie, "session-db");
    if (!token) return null;
    try {
      return await getDbSessionUser(hashToken(token));
    } catch {
      return null;
    }
  }

  const decoded = verifySignedPayload(rawCookie, "session-stateless");
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded) as { user?: AuthUser; exp?: number };
    if (!parsed.user || typeof parsed.exp !== "number" || parsed.exp < Date.now()) {
      return null;
    }
    if (!parsed.user.id || !parsed.user.email || !parsed.user.name) {
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}

export async function resolveOwnerContext(req: NextRequest): Promise<{
  ownerId: string;
  user: AuthUser | null;
  needsAnonCookie: boolean;
  anonClientId: string | null;
}> {
  const user = await getSessionUser(req);
  if (user) {
    return {
      ownerId: `user:${user.id}`,
      user,
      needsAnonCookie: false,
      anonClientId: null,
    };
  }
  const existing = verifyAnonClientId(req.cookies.get(ANON_COOKIE_NAME)?.value);
  if (existing) {
    return {
      ownerId: existing,
      user: null,
      needsAnonCookie: false,
      anonClientId: existing,
    };
  }
  const fresh = randomUUID();
  return {
    ownerId: fresh,
    user: null,
    needsAnonCookie: true,
    anonClientId: fresh,
  };
}

export function getExpectedHost(req: NextRequest): string {
  const trustForwardedHost =
    process.env.VERCEL === "1" ||
    Boolean(process.env.VERCEL_ENV) ||
    process.env.TRUST_X_FORWARDED_HOST === "1";
  const raw = trustForwardedHost
    ? req.headers.get("x-forwarded-host")?.split(",")[0] || req.headers.get("host") || ""
    : req.headers.get("host") || "";
  return raw.trim().toLowerCase();
}
