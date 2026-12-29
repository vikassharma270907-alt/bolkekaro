import { NextResponse } from "next/server";
import { hasClerkConfigured, hasGoogleOAuth } from "@/lib/auth";
import { hasDatabase } from "@/lib/db";
import { hasServerKey } from "@/lib/guard";
import { MODELS } from "@/lib/sarvam";

export const maxDuration = 10;

export async function GET() {
  const clerkConfigured = hasClerkConfigured();
  return NextResponse.json(
    {
      liveConfigured: hasServerKey(),
      databaseConfigured: hasDatabase(),
      clerkConfigured,
      oauthConfigured: clerkConfigured || hasGoogleOAuth(),
      models: MODELS,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
