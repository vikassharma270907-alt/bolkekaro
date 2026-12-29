import { SarvamHttpError } from "./guard";

const BASE_URLS = {
  deployments: "https://apps.sarvam.ai/api/app-authoring",
  instantOutbound: "https://apps.sarvam.ai/api/outbounds",
  analytics: "https://apps.sarvam.ai/api/analytics",
} as const;

const TIMEOUT_MS = 30_000;

function voiceAgentsHeaders(apiKey: string): HeadersInit {
  return {
    "X-API-Key": apiKey,
    "Content-Type": "application/json",
  };
}

function mapVoiceAgentsStatus(status: number): SarvamHttpError {
  if (status === 401 || status === 403) {
    return new SarvamHttpError(
      403,
      "Invalid Sarvam Voice Agents API key or missing org/workspace permission."
    );
  }
  if (status === 402) {
    return new SarvamHttpError(
      402,
      "Sarvam Voice Agents credits exhausted. Add credits or switch to Demo Sample mode."
    );
  }
  if (status === 400 || status === 422) {
    return new SarvamHttpError(
      status,
      "Sarvam Voice Agents rejected the request parameters. Verify IDs, version, and E.164 phone numbers."
    );
  }
  if (status === 404) {
    return new SarvamHttpError(404, "Requested Voice Agents resource was not found.");
  }
  if (status === 409) {
    return new SarvamHttpError(
      409,
      "Sarvam Voice Agents could not complete this request due to a conflict."
    );
  }
  if (status === 413) {
    return new SarvamHttpError(413, "Voice Agents request payload is too large.");
  }
  if (status === 429) {
    return new SarvamHttpError(429, "Sarvam Voice Agents rate limit reached. Try again in a moment.");
  }
  return new SarvamHttpError(502, `Sarvam Voice Agents API returned an unexpected status (${status}).`);
}

async function fetchVoiceAgents<T>(
  service: keyof typeof BASE_URLS,
  path: string,
  apiKey: string,
  init: RequestInit = {}
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${BASE_URLS[service]}${path}`, {
      ...init,
      headers: { ...voiceAgentsHeaders(apiKey), ...(init.headers as Record<string, string> | undefined) },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError")) {
      throw new SarvamHttpError(504, "Sarvam Voice Agents timed out after 30s. Try again.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw mapVoiceAgentsStatus(res.status);
  }

  const text = await res.text();
  if (!text) {
    return {} as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return {} as T;
  }
}

export interface VoiceAgentConnectionConfig {
  connectionId: string;
  agentPhoneNumber: string;
}

export interface VoiceAgentDeployInput {
  orgId: string;
  workspaceId: string;
  name: string;
  appId: string;
  appVersion: number;
  connectionConfigs: VoiceAgentConnectionConfig[];
  description?: string;
}

export interface VoiceAgentDeployResult {
  deploymentId: string;
  appId: string;
  appVersion: number;
  channelDirection: string;
  status: string;
}

/**
 * Creates a Voice Agents inbound deployment.
 * Official spec: POST https://apps.sarvam.ai/api/app-authoring/v1/orgs/{org_id}/workspaces/{workspace_id}/deployments
 */
export async function createVoiceAgentDeployment(
  apiKey: string,
  input: VoiceAgentDeployInput
): Promise<VoiceAgentDeployResult> {
  const path = `/v1/orgs/${encodeURIComponent(input.orgId)}/workspaces/${encodeURIComponent(
    input.workspaceId
  )}/deployments`;

  const body: Record<string, unknown> = {
    name: input.name,
    app_id: input.appId,
    app_version: input.appVersion,
    connection_configs: input.connectionConfigs.map((c) => ({
      connection_id: c.connectionId,
      agent_phone_number: c.agentPhoneNumber,
    })),
  };
  if (input.description) {
    body.description = input.description;
  }

  const data = await fetchVoiceAgents<{
    deployment_id?: string;
    app_id?: string;
    app_version?: number;
    channel_direction?: string;
    status?: string | null;
  }>("deployments", path, apiKey, {
    method: "POST",
    body: JSON.stringify(body),
  });

  if (!data.deployment_id || !data.app_id) {
    throw new SarvamHttpError(
      502,
      "Sarvam Voice Agents deployment returned no deployment_id or app_id."
    );
  }

  return {
    deploymentId: String(data.deployment_id),
    appId: String(data.app_id),
    appVersion: typeof data.app_version === "number" ? data.app_version : input.appVersion,
    channelDirection: String(data.channel_direction ?? "inbound"),
    status: String(data.status ?? "active"),
  };
}

export interface VoiceAgentOutboundInput {
  orgId: string;
  workspaceId: string;
  appId: string;
  appVersion: number;
  connectionId: string;
  agentPhoneNumber: string;
  userPhoneNumber: string;
  agentVariables?: Record<string, string | number | boolean>;
  initialBotMessage?: string;
}

export interface VoiceAgentOutboundResult {
  attemptId: string;
  status: string;
}

/**
 * Places a single instant outbound AI call.
 * Official spec: POST https://apps.sarvam.ai/api/outbounds/v1/orgs/{org_id}/workspaces/{workspace_id}/outbounds
 */
export async function placeInstantOutboundCall(
  apiKey: string,
  input: VoiceAgentOutboundInput
): Promise<VoiceAgentOutboundResult> {
  const path = `/v1/orgs/${encodeURIComponent(input.orgId)}/workspaces/${encodeURIComponent(
    input.workspaceId
  )}/outbounds`;

  const appConfig: Record<string, unknown> = {
    app_id: input.appId,
    app_version: input.appVersion,
    connection_config: {
      connection_id: input.connectionId,
      agent_phone_number: input.agentPhoneNumber,
    },
    app_type: "agent",
  };
  if (input.agentVariables) {
    appConfig.agent_variables = input.agentVariables;
  }
  if (input.initialBotMessage) {
    appConfig.app_overrides = {
      initial_bot_message: input.initialBotMessage,
    };
  }

  const data = await fetchVoiceAgents<{ attempt_id?: string }>(
    "instantOutbound",
    path,
    apiKey,
    {
      method: "POST",
      body: JSON.stringify({
        app_config: appConfig,
        user_config: {
          user_phone_number: input.userPhoneNumber,
        },
      }),
    }
  );

  if (!data.attempt_id) {
    throw new SarvamHttpError(502, "Sarvam Voice Agents outbound request returned no attempt_id.");
  }

  return { attemptId: String(data.attempt_id), status: "initiated" };
}

export interface VoiceAgentAnalyticsInput {
  orgId: string;
  workspaceId: string;
  appId: string;
  startDatetime: string;
  endDatetime: string;
  limit?: number;
  offset?: number;
}

export interface VoiceAgentAnalyticsResult {
  total: number;
  returned: number;
  avgDurationSec: number;
  limit: number;
  offset: number;
}

interface RawInteractionItem {
  duration_in_seconds?: number | null;
}

/**
 * Fetches aggregate interaction metrics for one agent (drops unmasked user_contact PII).
 * Official spec: GET https://apps.sarvam.ai/api/analytics/v1/{org_id}/{workspace_id}/{app_id}/interactions
 */
export async function getVoiceAgentAnalytics(
  apiKey: string,
  input: VoiceAgentAnalyticsInput
): Promise<VoiceAgentAnalyticsResult> {
  const query = new URLSearchParams({
    start_datetime: input.startDatetime,
    end_datetime: input.endDatetime,
    limit: String(input.limit ?? 20),
    offset: String(input.offset ?? 0),
    sort_by: "start_datetime",
    sort_order: "desc",
  });
  const path = `/v1/${encodeURIComponent(input.orgId)}/${encodeURIComponent(
    input.workspaceId
  )}/${encodeURIComponent(input.appId)}/interactions?${query.toString()}`;

  const data = await fetchVoiceAgents<{
    items?: RawInteractionItem[];
    total?: number;
    limit?: number;
    offset?: number;
  }>("analytics", path, apiKey);

  const items = Array.isArray(data.items) ? data.items : [];
  const totalDuration = items.reduce(
    (sum, item) => sum + (typeof item.duration_in_seconds === "number" ? item.duration_in_seconds : 0),
    0
  );

  return {
    total: typeof data.total === "number" ? data.total : items.length,
    returned: items.length,
    avgDurationSec: items.length > 0 ? Math.round((totalDuration / items.length) * 10) / 10 : 0,
    limit: typeof data.limit === "number" ? data.limit : input.limit ?? 20,
    offset: typeof data.offset === "number" ? data.offset : input.offset ?? 0,
  };
}
