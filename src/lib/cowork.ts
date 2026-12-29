import { randomUUID } from "node:crypto";
import { SarvamHttpError } from "./guard";

/**
 * Sarvam Managed Agents (Cowork API platform).
 * Official docs: https://docs.sarvam.ai/managed-agents/sdks/rest-api
 * IMPORTANT: Uses `Authorization: Bearer <key>` + `X-Panja-Origin: managed_agents`
 * (NOT `api-subscription-key`).
 */
export const COWORK_BASE_URL = "https://chat.sarvamclaw.sarvam.ai";
const TIMEOUT_MS = 30_000;

export const DEFAULT_COWORK_INSTRUCTIONS =
  "You are BolKeKaro Cowork, a calm Hinglish accountability partner. When a user shares an excuse or feels stuck, reply with: (1) one 2-minute physical first step, (2) one short copy-ready message draft if a person is involved, and (3) one encouraging check-in question. Keep replies concise and practical.";

function coworkHeaders(apiKey: string): HeadersInit {
  return {
    Authorization: `Bearer ${apiKey}`,
    "X-Panja-Origin": "managed_agents",
    "Content-Type": "application/json",
  };
}

function mapCoworkStatus(status: number, code?: string): SarvamHttpError {
  if (status === 401 || code === "CHAT_UNAUTHORIZED") {
    return new SarvamHttpError(
      403,
      "Invalid Sarvam Managed Agents API key. Check your key or use Demo Sample mode."
    );
  }
  if (status === 403 || code === "CHAT_FORBIDDEN") {
    return new SarvamHttpError(403, "API key is not authorized for this Cowork agent or session.");
  }
  if (status === 402 || code === "CHAT_QUOTA_EXCEEDED") {
    return new SarvamHttpError(402, "Sarvam Managed Agents quota or credits exhausted.");
  }
  if (status === 400 || status === 413 || status === 422 || code === "CHAT_VALIDATION") {
    return new SarvamHttpError(400, "Sarvam Managed Agents rejected the request parameters.");
  }
  if (status === 404 || code === "CHAT_NOT_FOUND") {
    return new SarvamHttpError(404, "Requested Cowork agent, session, or turn was not found.");
  }
  if (status === 409 || code === "CHAT_CONFLICT") {
    return new SarvamHttpError(409, "Cowork conflict (for example, agent not deployed yet).");
  }
  if (status === 429 || code === "CHAT_RATE_LIMIT") {
    return new SarvamHttpError(429, "Sarvam Managed Agents rate limit reached. Try again shortly.");
  }
  return new SarvamHttpError(502, `Sarvam Managed Agents returned an unexpected status (${status}).`);
}

async function fetchCowork<T>(path: string, apiKey: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${COWORK_BASE_URL}${path}`, {
      ...init,
      headers: {
        ...coworkHeaders(apiKey),
        ...(init.headers as Record<string, string> | undefined),
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError")) {
      throw new SarvamHttpError(504, "Sarvam Managed Agents timed out after 30s. Try again.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = {};
    }
  }

  if (!res.ok) {
    const errObj = json.error as { code?: string } | undefined;
    throw mapCoworkStatus(res.status, errObj?.code);
  }

  return json as T;
}

export async function listCoworkAgents(
  apiKey: string,
  limit = 20
): Promise<{ agents: Array<{ id: string; name: string; status?: string }>; total: number }> {
  const data = await fetchCowork<{
    data?: Array<{ id?: string; name?: string; status?: string }>;
    total?: number;
  }>(`/v2/agents?limit=${encodeURIComponent(String(limit))}&offset=0`, apiKey);

  const raw = Array.isArray(data.data) ? data.data : [];
  return {
    agents: raw
      .filter((a) => typeof a.id === "string" && typeof a.name === "string")
      .map((a) => ({ id: String(a.id), name: String(a.name), status: a.status })),
    total: typeof data.total === "number" ? data.total : raw.length,
  };
}

export async function createCoworkAgent(
  apiKey: string,
  input: { name: string; instructions: string }
): Promise<{ agentId: string; name: string }> {
  const data = await fetchCowork<{ id?: string; name?: string }>("/v2/agents", apiKey, {
    method: "POST",
    body: JSON.stringify({
      name: input.name,
      instructions: input.instructions,
    }),
  });
  if (!data.id) {
    throw new SarvamHttpError(502, "Sarvam Managed Agents created no agent id.");
  }
  return { agentId: String(data.id), name: String(data.name ?? input.name) };
}

export async function saveAndDeployCoworkAgent(
  apiKey: string,
  input: { agentId: string; note?: string }
): Promise<{ agentId: string; version: number; status: string }> {
  const saved = await fetchCowork<{ version?: number }>(
    `/v2/agents/${encodeURIComponent(input.agentId)}/versions`,
    apiKey,
    {
      method: "POST",
      body: JSON.stringify({ note: input.note ?? "BolKeKaro accountability version" }),
    }
  );
  const version = typeof saved.version === "number" && saved.version >= 1 ? saved.version : 1;

  await fetchCowork<Record<string, unknown>>(
    `/v2/agents/${encodeURIComponent(input.agentId)}/deploy`,
    apiKey,
    {
      method: "POST",
      body: JSON.stringify({ version }),
    }
  );

  return { agentId: input.agentId, version, status: "deployed" };
}

export async function startCoworkSession(
  apiKey: string,
  agentId: string
): Promise<{ sessionId: string; agentId: string }> {
  const data = await fetchCowork<{ id?: string }>("/v1/conversations", apiKey, {
    method: "POST",
    body: JSON.stringify({ agentId }),
  });
  if (!data.id) {
    throw new SarvamHttpError(502, "Sarvam Managed Agents returned no session id.");
  }
  return { sessionId: String(data.id), agentId };
}

export async function sendCoworkTurn(
  apiKey: string,
  input: { sessionId: string; message: string }
): Promise<{ sessionId: string; responseId: string; status: string }> {
  const data = await fetchCowork<{ responseId?: string; status?: string }>("/v1/responses", apiKey, {
    method: "POST",
    body: JSON.stringify({
      id: input.sessionId,
      stream: false,
      message: {
        id: randomUUID(),
        role: "user",
        parts: [{ type: "text", text: input.message }],
      },
    }),
  });
  if (!data.responseId) {
    throw new SarvamHttpError(502, "Sarvam Managed Agents returned no responseId.");
  }
  return {
    sessionId: input.sessionId,
    responseId: String(data.responseId),
    status: String(data.status ?? "in_progress"),
  };
}

export async function getCoworkTurnStatus(
  apiKey: string,
  input: { sessionId: string; responseId: string }
): Promise<{ sessionId: string; responseId: string; status: string }> {
  const data = await fetchCowork<{ status?: string }>(
    `/v1/conversations/${encodeURIComponent(input.sessionId)}/responses/${encodeURIComponent(
      input.responseId
    )}/status`,
    apiKey
  );
  return {
    sessionId: input.sessionId,
    responseId: input.responseId,
    status: String(data.status ?? "unknown"),
  };
}

export async function getCoworkTurnOutput(
  apiKey: string,
  input: { sessionId: string; responseId: string }
): Promise<{ sessionId: string; responseId: string; status: string; reply: string }> {
  const data = await fetchCowork<{
    status?: string;
    output?: Array<{ parts?: Array<{ type?: string; text?: string }> }>;
  }>(
    `/v1/conversations/${encodeURIComponent(input.sessionId)}/responses/${encodeURIComponent(
      input.responseId
    )}`,
    apiKey
  );

  const chunks: string[] = [];
  for (const msg of data.output ?? []) {
    for (const part of msg.parts ?? []) {
      if (part.type === "text" && typeof part.text === "string") {
        chunks.push(part.text);
      }
    }
  }

  return {
    sessionId: input.sessionId,
    responseId: input.responseId,
    status: String(data.status ?? "completed"),
    reply: chunks.join("\n").trim(),
  };
}
