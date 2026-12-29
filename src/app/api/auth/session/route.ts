import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, hasClerkConfigured, hasGoogleOAuth } from "@/lib/auth";
import { hasDatabase } from "@/lib/db";

export const maxDuration = 10;

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  const clerkConfigured = hasClerkConfigured();
  return NextResponse.json(
    {
      clerkConfigured,
      oauthConfigured: clerkConfigured || hasGoogleOAuth(),
      databaseConfigured: hasDatabase(),
      user,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
