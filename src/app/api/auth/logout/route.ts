import { NextRequest, NextResponse } from "next/server";
import {
  getExpectedHost,
  hashToken,
  isSecureRequest,
  SESSION_COOKIE_NAME,
  verifySignedPayload,
} from "@/lib/auth";
import { deleteDbSession, hasDatabase } from "@/lib/db";

export const maxDuration = 10;

export async function POST(req: NextRequest) {
  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  const origin = req.headers.get("origin")?.trim();
  const expectedHost = getExpectedHost(req);

  if (fetchSite === "cross-site") {
    return NextResponse.json(
      { error: "Cross-site logout blocked." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (origin && expectedHost) {
    try {
      if (new URL(origin).host.toLowerCase() !== expectedHost) {
        return NextResponse.json(
          { error: "Cross-origin logout blocked." },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        );
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid Origin header." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  if (hasDatabase()) {
    const token = verifySignedPayload(req.cookies.get(SESSION_COOKIE_NAME)?.value, "session-db");
    if (token) {
      await deleteDbSession(hashToken(token)).catch(() => {});
    }
  }

  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: 0,
  });
  return res;
}
