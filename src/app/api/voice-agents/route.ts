import { NextRequest, NextResponse } from "next/server";
import {
  checkDocPollRateLimit,
  checkRateLimit,
  checkSameOrigin,
  resolveApiKey,
  SarvamHttpError,
  toErrorResponse,
} from "@/lib/guard";
import {
  createVoiceAgentDeployment,
  getVoiceAgentAnalytics,
  placeInstantOutboundCall,
} from "@/lib/voice-agents";

export const maxDuration = 45;

const ID_PATTERN = /^[A-Za-z0-9_-]{1,120}$/;
const DEPLOYMENT_NAME_PATTERN = /^[\w\- ]{1,50}$/;
const E164_PATTERN = /^\+[1-9]\d{6,14}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

type Body = {
  action?: unknown;
  orgId?: unknown;
  workspaceId?: unknown;
  name?: unknown;
  description?: unknown;
  appId?: unknown;
  appVersion?: unknown;
  connectionId?: unknown;
  agentPhoneNumber?: unknown;
  userPhoneNumber?: unknown;
  agentVariables?: unknown;
  initialBotMessage?: unknown;
};

function requireId(value: unknown, field: string): string {
  if (typeof value === "string" && ID_PATTERN.test(value.trim())) {
    return value.trim();
  }
  throw new SarvamHttpError(400, `Missing or invalid ${field}.`);
}

function requirePhone(value: unknown, field: string): string {
  if (typeof value === "string" && E164_PATTERN.test(value.trim())) {
    return value.trim();
  }
  throw new SarvamHttpError(400, `${field} must be a valid E.164 phone number (e.g. +919876543210).`);
}

function requireAppVersion(value: unknown): number {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
    return value;
  }
  throw new SarvamHttpError(400, "appVersion must be a positive integer.");
}

function sanitizeAgentVariables(
  raw: unknown
): Record<string, string | number | boolean> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const out: Record<string, string | number | boolean> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 20);
  for (const [k, v] of entries) {
    if (!/^[A-Za-z0-9_]{1,64}$/.test(k)) continue;
    if (typeof v === "string") {
      out[k] = v.slice(0, 300);
    } else if (typeof v === "number" && Number.isFinite(v)) {
      out[k] = v;
    } else if (typeof v === "boolean") {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function requireVoiceAgentsKey(req: NextRequest): string {
  const hasByoKey = Boolean(req.headers.get("x-sarvam-key")?.trim());
  const apiKey = resolveApiKey(req);
  if (!apiKey) {
    throw new SarvamHttpError(
      401,
      "Live Sarvam Voice Agents needs a Voice Agents API key in Judge BYO Key (or SARVAM_API_KEY)."
    );
  }
  // Prevent anonymous callers from triggering real outbound calls or deployments on the shared server key.
  if (!hasByoKey && process.env.ALLOW_SERVER_VOICE_CALLS !== "1") {
    throw new SarvamHttpError(
      403,
      "Voice Agents deployments and outbound calls require your own key in Judge BYO Key."
    );
  }
  return apiKey;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Body;
    const action = typeof body.action === "string" ? body.action : "deploy";

    const orgId = requireId(body.orgId, "orgId");
    const workspaceId = requireId(body.workspaceId, "workspaceId");

    checkSameOrigin(req);
    const apiKey = requireVoiceAgentsKey(req);
    checkRateLimit(req);

    if (action === "deploy") {
      const appId = requireId(body.appId, "appId");
      const appVersion = requireAppVersion(body.appVersion);
      const connectionId = requireId(body.connectionId, "connectionId");
      const agentPhoneNumber = requirePhone(body.agentPhoneNumber, "agentPhoneNumber");
      const rawName =
        typeof body.name === "string" && body.name.trim()
          ? body.name.trim()
          : "BolKeKaro Accountability";
      if (!DEPLOYMENT_NAME_PATTERN.test(rawName)) {
        throw new SarvamHttpError(
          400,
          "name must be 1-50 chars using letters, numbers, spaces, hyphens, or underscores."
        );
      }
      const description =
        typeof body.description === "string" && body.description.trim()
          ? body.description.trim().slice(0, 150)
          : undefined;

      const result = await createVoiceAgentDeployment(apiKey, {
        orgId,
        workspaceId,
        name: rawName,
        appId,
        appVersion,
        connectionConfigs: [{ connectionId, agentPhoneNumber }],
        description,
      });
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
    }

    if (action === "call") {
      const appId = requireId(body.appId, "appId");
      const appVersion = requireAppVersion(body.appVersion);
      const connectionId = requireId(body.connectionId, "connectionId");
      const agentPhoneNumber = requirePhone(body.agentPhoneNumber, "agentPhoneNumber");
      const userPhoneNumber = requirePhone(body.userPhoneNumber, "userPhoneNumber");
      const initialBotMessage =
        typeof body.initialBotMessage === "string" && body.initialBotMessage.trim()
          ? body.initialBotMessage.trim().slice(0, 240)
          : undefined;

      const result = await placeInstantOutboundCall(apiKey, {
        orgId,
        workspaceId,
        appId,
        appVersion,
        connectionId,
        agentPhoneNumber,
        userPhoneNumber,
        agentVariables: sanitizeAgentVariables(body.agentVariables),
        initialBotMessage,
      });
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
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
    if (action !== "analytics") {
      throw new SarvamHttpError(400, "Unknown Voice Agents GET action. Use 'analytics'.");
    }

    const orgId = requireId(searchParams.get("orgId"), "orgId");
    const workspaceId = requireId(searchParams.get("workspaceId"), "workspaceId");
    const appId = requireId(searchParams.get("appId"), "appId");

    const now = new Date();
    const defaultStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const defaultEnd = now.toISOString();
    const startDatetime = searchParams.get("startDatetime")?.trim() || defaultStart;
    const endDatetime = searchParams.get("endDatetime")?.trim() || defaultEnd;

    if (!ISO_DATE_PATTERN.test(startDatetime) || !ISO_DATE_PATTERN.test(endDatetime)) {
      throw new SarvamHttpError(400, "startDatetime and endDatetime must be ISO 8601 timestamps.");
    }
    if (Date.parse(endDatetime) <= Date.parse(startDatetime)) {
      throw new SarvamHttpError(400, "endDatetime must be later than startDatetime.");
    }

    const rawLimit = Number(searchParams.get("limit") ?? "20");
    const rawOffset = Number(searchParams.get("offset") ?? "0");
    const limit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 100 ? rawLimit : 20;
    const offset = Number.isInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

    checkSameOrigin(req);
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Sarvam Voice Agents analytics needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }
    checkDocPollRateLimit(req);

    const result = await getVoiceAgentAnalytics(apiKey, {
      orgId,
      workspaceId,
      appId,
      startDatetime,
      endDatetime,
      limit,
      offset,
    });
    return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    return toErrorResponse(err);
  }
}
