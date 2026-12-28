import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, resolveApiKey, SarvamHttpError, toErrorResponse } from "@/lib/guard";
import {
  createVoiceAgentDeployment,
  placeInstantOutboundCall,
  getVoiceAgentAnalytics,
} from "@/lib/voice-agents";

export const maxDuration = 45;

type Body = {
  action?: unknown;
  orgId?: unknown;
  workspaceId?: unknown;
  agentName?: unknown;
  instruction?: unknown;
  language?: unknown;
  voice?: unknown;
  appId?: unknown;
  phoneNumber?: unknown;
  callerId?: unknown;
};

function requireString(value: unknown, field: string): string {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  throw new SarvamHttpError(400, `Missing or invalid ${field}.`);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Body;
    const action = typeof body.action === "string" ? body.action : "deploy";

    const orgId = requireString(body.orgId, "orgId");
    const workspaceId = requireString(body.workspaceId, "workspaceId");

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Sarvam Voice Agents needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }

    checkRateLimit(req);

    if (action === "deploy") {
      const instruction = requireString(body.instruction, "instruction");
      const language = requireString(body.language, "language");
      const agentName =
        typeof body.agentName === "string" && body.agentName.trim()
          ? body.agentName.trim()
          : "BolKeKaro Voice Agent";

      const result = await createVoiceAgentDeployment(apiKey, {
        orgId,
        workspaceId,
        agentName,
        instruction,
        language,
        voice: typeof body.voice === "string" ? body.voice : undefined,
      });
      return NextResponse.json({ source: "live", ...result });
    }

    if (action === "call") {
      const appId = requireString(body.appId, "appId");
      const phoneNumber = requireString(body.phoneNumber, "phoneNumber");

      const result = await placeInstantOutboundCall(apiKey, {
        orgId,
        workspaceId,
        appId,
        phoneNumber,
        callerId: typeof body.callerId === "string" ? body.callerId : undefined,
      });
      return NextResponse.json({ source: "live", ...result });
    }

    throw new SarvamHttpError(400, "Unknown Voice Agents action. Use 'deploy' or 'call'.");
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action") ?? "analytics";
    const orgId = searchParams.get("orgId") ?? "";
    const workspaceId = searchParams.get("workspaceId") ?? "";
    const appId = searchParams.get("appId") ?? undefined;

    if (!orgId || !workspaceId) {
      throw new SarvamHttpError(400, "orgId and workspaceId are required for Voice Agents analytics.");
    }

    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Sarvam Voice Agents analytics needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }

    if (action === "analytics") {
      const result = await getVoiceAgentAnalytics(apiKey, {
        orgId,
        workspaceId,
        appId: appId || undefined,
      });
      return NextResponse.json({ source: "live", ...result });
    }

    throw new SarvamHttpError(400, "Unknown Voice Agents GET action. Use 'analytics'.");
  } catch (err) {
    return toErrorResponse(err);
  }
}
