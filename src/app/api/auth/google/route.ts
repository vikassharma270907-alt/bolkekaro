import { NextRequest, NextResponse } from "next/server";
import {
  generateOAuthState,
  generatePkcePair,
  getPublicOrigin,
  hasGoogleOAuth,
  isSecureRequest,
  OAUTH_COOKIE_MAX_AGE,
  OAUTH_COOKIE_NAME,
  sanitizeNextPath,
  signPayload,
} from "@/lib/auth";

export const maxDuration = 10;

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  if (!hasGoogleOAuth()) {
    return NextResponse.redirect(new URL("/login?error=unconfigured", origin));
  }

  const nextPath = sanitizeNextPath(req.nextUrl.searchParams.get("next"));
  const state = generateOAuthState();
  const { verifier, challenge } = generatePkcePair();
  const redirectUri = `${origin}/api/auth/google/callback`;

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  const res = NextResponse.redirect(authUrl.toString());
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set({
    name: OAUTH_COOKIE_NAME,
    value: signPayload(
      JSON.stringify({
        state,
        verifier,
        next: nextPath,
        exp: Date.now() + OAUTH_COOKIE_MAX_AGE * 1000,
      }),
      "oauth-state"
    ),
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: OAUTH_COOKIE_MAX_AGE,
  });
  return res;
}
