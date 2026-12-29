import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ANON_COOKIE_NAME,
  createStatelessSessionCookie,
  getPublicOrigin,
  hasGoogleOAuth,
  hashToken,
  isSecureRequest,
  OAUTH_COOKIE_NAME,
  sanitizeNextPath,
  SESSION_COOKIE_MAX_AGE,
  SESSION_COOKIE_NAME,
  signPayload,
  verifyAnonClientId,
  verifySignedPayload,
} from "@/lib/auth";
import {
  createDbSession,
  hasDatabase,
  migrateAnonDataToUser,
  upsertGoogleUser,
} from "@/lib/db";

export const maxDuration = 20;

const TIMEOUT_MS = 10_000;

interface OAuthStatePayload {
  state: string;
  verifier: string;
  next: string;
  exp: number;
}

function failRedirect(req: NextRequest, origin: string, code: string): NextResponse {
  const res = NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(code)}`, origin));
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set({
    name: OAUTH_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    maxAge: 0,
    path: "/",
  });
  return res;
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.byteLength !== bufB.byteLength) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  if (!hasGoogleOAuth()) {
    return failRedirect(req, origin, "unconfigured");
  }

  const oauthError = req.nextUrl.searchParams.get("error");
  if (oauthError) {
    return failRedirect(req, origin, oauthError === "access_denied" ? "cancelled" : "oauth_error");
  }

  const code = req.nextUrl.searchParams.get("code")?.trim() || "";
  const state = req.nextUrl.searchParams.get("state")?.trim() || "";
  if (!code || !state) {
    return failRedirect(req, origin, "missing_code");
  }

  const rawOauth = verifySignedPayload(req.cookies.get(OAUTH_COOKIE_NAME)?.value, "oauth-state");
  if (!rawOauth) {
    return failRedirect(req, origin, "invalid_state");
  }

  let stored: OAuthStatePayload;
  try {
    stored = JSON.parse(rawOauth) as OAuthStatePayload;
  } catch {
    return failRedirect(req, origin, "invalid_state");
  }

  if (
    !stored.state ||
    !stored.verifier ||
    typeof stored.exp !== "number" ||
    stored.exp < Date.now() ||
    !safeEqualString(stored.state, state)
  ) {
    return failRedirect(req, origin, "invalid_state");
  }

  const redirectUri = `${origin}/api/auth/google/callback`;

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: stored.verifier,
      }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!tokenRes.ok) {
      return failRedirect(req, origin, "token_exchange_failed");
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    const accessToken = tokenJson.access_token;
    if (!accessToken) {
      return failRedirect(req, origin, "token_exchange_failed");
    }

    const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!profileRes.ok) {
      return failRedirect(req, origin, "profile_fetch_failed");
    }

    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email || profile.email_verified !== true) {
      return failRedirect(req, origin, "email_unverified");
    }

    let safePicture: string | null = null;
    if (typeof profile.picture === "string" && profile.picture.trim()) {
      try {
        const picUrl = new URL(profile.picture.trim());
        if (picUrl.protocol === "https:") {
          safePicture = picUrl.toString().slice(0, 400);
        }
      } catch {
        safePicture = null;
      }
    }

    const cleanName = (profile.name || profile.email.split("@")[0] || "Builder")
      .trim()
      .slice(0, 80);
    const cleanEmail = profile.email.trim().toLowerCase().slice(0, 160);

    const user = await upsertGoogleUser({
      id: randomUUID(),
      googleSub: profile.sub.slice(0, 128),
      email: cleanEmail,
      name: cleanName,
      picture: safePicture,
    });

    let sessionCookieValue: string;
    let migratedAnon = false;
    if (hasDatabase()) {
      const sessionToken = randomBytes(32).toString("base64url");
      await createDbSession(hashToken(sessionToken), user.id, SESSION_COOKIE_MAX_AGE);
      sessionCookieValue = signPayload(sessionToken, "session-db");

      const anonCid = verifyAnonClientId(req.cookies.get(ANON_COOKIE_NAME)?.value);
      if (anonCid) {
        await migrateAnonDataToUser(anonCid, user.id)
          .then(() => {
            migratedAnon = true;
          })
          .catch(() => {
            // Keep login working even if optional migration hits a transient conflict.
          });
      }
    } else {
      sessionCookieValue = createStatelessSessionCookie(user);
    }

    const secure = isSecureRequest(req);
    const targetPath = sanitizeNextPath(stored.next);
    const res = NextResponse.redirect(new URL(targetPath, origin));
    res.headers.set("Cache-Control", "no-store");
    res.cookies.set({
      name: OAUTH_COOKIE_NAME,
      value: "",
      httpOnly: true,
      sameSite: "lax",
      secure,
      maxAge: 0,
      path: "/",
    });
    if (migratedAnon) {
      res.cookies.set({
        name: ANON_COOKIE_NAME,
        value: "",
        httpOnly: true,
        sameSite: "lax",
        secure,
        maxAge: 0,
        path: "/",
      });
    }
    res.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: sessionCookieValue,
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: SESSION_COOKIE_MAX_AGE,
    });
    return res;
  } catch {
    return failRedirect(req, origin, "oauth_failed");
  }
}
