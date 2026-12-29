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
  createCoworkAgent,
  DEFAULT_COWORK_INSTRUCTIONS,
  getCoworkTurnOutput,
  getCoworkTurnStatus,
  listCoworkAgents,
  saveAndDeployCoworkAgent,
  sendCoworkTurn,
  startCoworkSession,
} from "@/lib/cowork";

export const maxDuration = 45;

const ID_PATTERN = /^[A-Za-z0-9_-]{4,120}$/;
const NAME_PATTERN = /^[A-Za-z0-9_-]{2,64}$/;
const MAX_MESSAGE_CHARS = 800;
const MAX_INSTRUCTIONS_CHARS = 2_000;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

type Body = {
  action?: unknown;
  name?: unknown;
  instructions?: unknown;
  agentId?: unknown;
  note?: unknown;
  sessionId?: unknown;
  message?: unknown;
};

function requireId(value: unknown, field: string): string {
  if (typeof value === "string" && ID_PATTERN.test(value.trim())) {
    return value.trim();
  }
  throw new SarvamHttpError(400, `Missing or invalid ${field}.`);
}

function requireCoworkWriteKey(req: NextRequest): string {
  const hasByoKey = Boolean(req.headers.get("x-sarvam-key")?.trim());
  const apiKey = resolveApiKey(req);
  if (!apiKey) {
    throw new SarvamHttpError(
      401,
      "Live Sarvam Cowork (Managed Agents) needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
    );
  }
  // Creating/deploying persistent agents on the shared server key requires explicit opt-in.
  if (!hasByoKey && process.env.ALLOW_SERVER_COWORK_WRITES !== "1") {
    throw new SarvamHttpError(
      403,
      "Cowork agent creation, deployment, and sessions require your own key in Judge BYO Key."
    );
  }
  return apiKey;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as Body;
    const action = typeof body.action === "string" ? body.action : "send-turn";

    checkSameOrigin(req);
    const apiKey = requireCoworkWriteKey(req);
    checkRateLimit(req);

    if (action === "create-agent") {
      const name =
        typeof body.name === "string" && body.name.trim()
          ? body.name.trim()
          : "bolkekaro-coach";
      if (!NAME_PATTERN.test(name)) {
        throw new SarvamHttpError(
          400,
          "name must be 2-64 chars using letters, numbers, hyphens, or underscores."
        );
      }
      const instructions =
        typeof body.instructions === "string" && body.instructions.trim()
          ? body.instructions.trim().slice(0, MAX_INSTRUCTIONS_CHARS)
          : DEFAULT_COWORK_INSTRUCTIONS;

      const result = await createCoworkAgent(apiKey, { name, instructions });
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
    }

    if (action === "deploy") {
      const agentId = requireId(body.agentId, "agentId");
      const note =
        typeof body.note === "string" && body.note.trim()
          ? body.note.trim().slice(0, 120)
          : undefined;
      const result = await saveAndDeployCoworkAgent(apiKey, { agentId, note });
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
    }

    if (action === "start-session") {
      const agentId = requireId(body.agentId, "agentId");
      const result = await startCoworkSession(apiKey, agentId);
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
    }

    if (action === "send-turn") {
      const sessionId = requireId(body.sessionId, "sessionId");
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!message || message.length > MAX_MESSAGE_CHARS) {
        throw new SarvamHttpError(
          400,
          `message is required and must be at most ${MAX_MESSAGE_CHARS} characters.`
        );
      }
      const result = await sendCoworkTurn(apiKey, { sessionId, message });
      return NextResponse.json({ source: "live", ...result }, { status: 202, headers: NO_STORE_HEADERS });
    }

    throw new SarvamHttpError(
      400,
      "Unknown Cowork action. Use 'create-agent', 'deploy', 'start-session', or 'send-turn'."
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action") ?? "agents";

    checkSameOrigin(req);
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      throw new SarvamHttpError(
        401,
        "Live Sarvam Cowork (Managed Agents) needs SARVAM_API_KEY (or paste yours in Judge BYO Key)."
      );
    }
    checkDocPollRateLimit(req);

    if (action === "agents") {
      const result = await listCoworkAgents(apiKey);
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
    }

    if (action === "status") {
      const sessionId = requireId(searchParams.get("sessionId"), "sessionId");
      const responseId = requireId(searchParams.get("responseId"), "responseId");
      const result = await getCoworkTurnStatus(apiKey, { sessionId, responseId });
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
    }

    if (action === "turn") {
      const sessionId = requireId(searchParams.get("sessionId"), "sessionId");
      const responseId = requireId(searchParams.get("responseId"), "responseId");
      const result = await getCoworkTurnOutput(apiKey, { sessionId, responseId });
      return NextResponse.json({ source: "live", ...result }, { headers: NO_STORE_HEADERS });
    }

    throw new SarvamHttpError(400, "Unknown Cowork GET action. Use 'agents', 'status', or 'turn'.");
  } catch (err) {
    return toErrorResponse(err);
  }
}
