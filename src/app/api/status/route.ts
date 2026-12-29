import { NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { hasServerKey } from "@/lib/guard";
import { MODELS } from "@/lib/sarvam";

export const maxDuration = 10;

export async function GET() {
  return NextResponse.json(
    {
      liveConfigured: hasServerKey(),
      databaseConfigured: hasDatabase(),
      models: MODELS,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
