import { SarvamHttpError } from "./guard";

const BASE_URLS = {
  deployments: "https://apps.sarvam.ai/api/app-authoring",
  instantOutbound: "https://apps.sarvam.ai/api/outbounds",
  analytics: "https://apps.sarvam.ai/api/analytics",
} as const;

function voiceAgentsHeaders(apiKey: string): HeadersInit {
  return {
    "X-API-Key": apiKey,
    "Content-Type": "application/json",
  };
}

async function fetchVoiceAgents<T>(
  service: keyof typeof BASE_URLS,
  path: string,
  apiKey: string,
  init: RequestInit = {}
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  let res: Response;
  try {
    res = await fetch(`${BASE_URLS[service]}${path}`, {
      ...init,
      headers: { ...voiceAgentsHeaders(apiKey), ...(init.headers as object || {}) },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && (err.name === "AbortError" || err.name === "TimeoutError")) {
      throw new SarvamHttpError(504, "Sarvam Voice Agents timed out after 60s. Try again.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw mapUpstreamStatus(res.status);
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

function mapUpstreamStatus(status: number): SarvamHttpError {
  if (status === 401 || status === 403) {
    return new SarvamHttpError(403, "Invalid Sarvam Voice Agents API key. Check your key and org/workspace access.");
  }
  if (status === 402) {
    return new SarvamHttpError(402, "Sarvam Voice Agents credits exhausted. Add credits or switch to Demo Sample mode.");
  }
  if (status === 400) {
    return new SarvamHttpError(400, "Sarvam Voice Agents rejected the request parameters.");
  }
  if (status === 404) {
    return new SarvamHttpError(404, "Requested Voice Agents resource was not found.");
  }
  if (status === 409) {
    return new SarvamHttpError(409, "Sarvam Voice Agents could not complete this request due to a conflict.");
  }
  if (status === 413) {
    return new SarvamHttpError(413, "Voice Agents request payload is too large.");
  }
  if (status === 429) {
    return new SarvamHttpError(429, "Sarvam Voice Agents rate limit reached. Try again in a moment.");
  }
  return new SarvamHttpError(502, `Sarvam Voice Agents API returned an unexpected status (${status}).`);
}

export interface VoiceAgentDeployInput {
  orgId: string;
  workspaceId: string;
  agentName: string;
  instruction: string;
  language: string;
  voice?: string;
}

export interface VoiceAgentDeployResult {
  appId: string;
  deploymentId: string;
  status: string;
}

export async function createVoiceAgentDeployment(
  apiKey: string,
  input: VoiceAgentDeployInput
): Promise<VoiceAgentDeployResult> {
  const path = `/v1/orgs/${encodeURIComponent(input.orgId)}/workspaces/${encodeURIComponent(
    input.workspaceId
  )}/deployments`;

  const data = await fetchVoiceAgents<{ app_id?: string; deployment_id?: string; status?: string; data?: any }>(
    "deployments",
    path,
    apiKey,
    {
      method: "POST",
      body: JSON.stringify({
        name: input.agentName,
        instruction: input.instruction,
        language: input.language,
        voice: input.voice ?? "shubh_enhi_ads",
        channel: "telephony",
      }),
    }
  );

  const appId = data.app_id ?? data.data?.app_id;
  const deploymentId = data.deployment_id ?? data.data?.deployment_id;
  const status = data.status ?? data.data?.status ?? "created";

  if (!appId || !deploymentId) {
    throw new SarvamHttpError(502, "Sarvam Voice Agents deployment was created but no app ID or deployment ID was returned.");
  }

  return { appId: String(appId), deploymentId: String(deploymentId), status: String(status) };
}

export interface VoiceAgentCallInput {
  orgId: string;
  workspaceId: string;
  appId: string;
  phoneNumber: string;
  callerId?: string;
}

export interface VoiceAgentCallResult {
  callId: string;
  status: string;
}

export async function placeInstantOutboundCall(
  apiKey: string,
  input: VoiceAgentCallInput
): Promise<VoiceAgentCallResult> {
  const path = `/v1/orgs/${encodeURIComponent(input.orgId)}/workspaces/${encodeURIComponent(
    input.workspaceId
  )}/calls`;

  const data = await fetchVoiceAgents<{ call_id?: string; callId?: string; status?: string; data?: any }>(
    "instantOutbound",
    path,
    apiKey,
    {
      method: "POST",
      body: JSON.stringify({
        app_id: input.appId,
        phone_number: input.phoneNumber,
        caller_id: input.callerId ?? undefined,
      }),
    }
  );

  const callId = data.call_id ?? data.callId ?? data.data?.call_id;
  const status = data.status ?? data.data?.status ?? "initiated";

  if (!callId) {
    throw new SarvamHttpError(502, "Sarvam Voice Agents call was placed but no call ID was returned.");
  }

  return { callId: String(callId), status: String(status) };
}

export interface VoiceAgentAnalyticsInput {
  orgId: string;
  workspaceId: string;
  appId?: string;
}

export interface VoiceAgentAnalyticsResult {
  totalCalls: number;
  completedCalls: number;
  avgDurationSec: number;
}

export async function getVoiceAgentAnalytics(
  apiKey: string,
  input: VoiceAgentAnalyticsInput
): Promise<VoiceAgentAnalyticsResult> {
  const appSegment = input.appId ? `/${encodeURIComponent(input.appId)}` : "";
  const path = `/v1/${encodeURIComponent(input.orgId)}/${encodeURIComponent(input.workspaceId)}${appSegment}/interactions`;

  const data = await fetchVoiceAgents<{
    total_calls?: number;
    completed_calls?: number;
    avg_duration_sec?: number;
    data?: any;
  }>("analytics", path, apiKey);

  return {
    totalCalls: data.total_calls ?? data.data?.total_calls ?? 0,
    completedCalls: data.completed_calls ?? data.data?.completed_calls ?? 0,
    avgDurationSec: data.avg_duration_sec ?? data.data?.avg_duration_sec ?? 0,
  };
}
