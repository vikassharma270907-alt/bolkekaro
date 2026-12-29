"use client";

import { useEffect, useRef, useState } from "react";
import type { ActionPayload, LocalizedAction } from "@/lib/types";

type HubTab = "cowork" | "voice" | "studio";

interface AccountabilityHubProps {
  payload: ActionPayload;
  current: LocalizedAction;
  byoKey: string;
  onOpenKeyModal: () => void;
}

const DUB_LANG_CHOICES = [
  { code: "hi-IN", label: "Hindi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
  { code: "mr-IN", label: "Marathi" },
  { code: "bn-IN", label: "Bengali" },
  { code: "or-IN", label: "Odia (or-IN)" },
] as const;

export function AccountabilityHub({
  payload,
  current,
  byoKey,
  onOpenKeyModal,
}: AccountabilityHubProps) {
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<HubTab>("cowork");

  // Cowork / Managed Agents state
  const [coworkMessage, setCoworkMessage] = useState(
    `Stuck on "${payload.title}". Step: ${current.step}`
  );
  const [coworkAgentId, setCoworkAgentId] = useState("");
  const [coworkSessionId, setCoworkSessionId] = useState("");
  const [coworkStatus, setCoworkStatus] = useState("");
  const [coworkReply, setCoworkReply] = useState("");
  const [coworkBusy, setCoworkBusy] = useState(false);

  // Voice Agents state
  const [vaOrgId, setVaOrgId] = useState("");
  const [vaWorkspaceId, setVaWorkspaceId] = useState("");
  const [vaAppId, setVaAppId] = useState("");
  const [vaAppVersion, setVaAppVersion] = useState("1");
  const [vaConnectionId, setVaConnectionId] = useState("");
  const [vaAgentPhone, setVaAgentPhone] = useState("+91");
  const [vaUserPhone, setVaUserPhone] = useState("+91");
  const [vaStatus, setVaStatus] = useState("");
  const [vaBusy, setVaBusy] = useState(false);

  // Content Studio state
  const [dubSrcLang, setDubSrcLang] = useState("en-IN");
  const [dubTargets, setDubTargets] = useState<string[]>(["hi-IN", "ta-IN", "te-IN"]);
  const [dubJobId, setDubJobId] = useState("");
  const [dubJobToken, setDubJobToken] = useState("");
  const [dubStatus, setDubStatus] = useState("");
  const [cloneName, setCloneName] = useState("BolKeKaro nudge");
  const [cloneLang, setCloneLang] = useState("en-IN");
  const [cloneFile, setCloneFile] = useState<File | null>(null);
  const [studioBusy, setStudioBusy] = useState(false);

  const mountedRef = useRef(true);
  const pollAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pollAbortRef.current?.abort();
    };
  }, []);

  const authHeaders: HeadersInit = byoKey ? { "x-sarvam-key": byoKey } : {};

  function toggleDubTarget(code: string) {
    setDubTargets((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code].slice(0, 6)
    );
  }

  async function handleListCoworkAgents() {
    setCoworkBusy(true);
    setCoworkStatus("Listing Managed Agents...");
    try {
      const res = await fetch("/api/cowork?action=agents", { headers: authHeaders });
      const data = (await res.json()) as {
        agents?: Array<{ id: string; name: string; status?: string }>;
        error?: string;
      };
      if (!res.ok) {
        setCoworkStatus(data.error || "Could not list agents.");
        return;
      }
      const list = data.agents ?? [];
      if (list.length > 0 && !coworkAgentId) {
        setCoworkAgentId(list[0].id);
      }
      setCoworkStatus(`Found ${list.length} agent(s).`);
    } catch {
      setCoworkStatus("Network error contacting /api/cowork.");
    } finally {
      setCoworkBusy(false);
    }
  }

  async function handleCreateAndDeployCoach() {
    setCoworkBusy(true);
    setCoworkStatus("Creating coach agent...");
    try {
      const createRes = await fetch("/api/cowork", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "create-agent",
          name: "bolkekaro-coach",
        }),
      });
      const created = (await createRes.json()) as { agentId?: string; error?: string };
      if (!createRes.ok || !created.agentId) {
        setCoworkStatus(created.error || "Agent creation failed.");
        return;
      }
      setCoworkAgentId(created.agentId);
      setCoworkStatus("Deploying coach version...");

      const deployRes = await fetch("/api/cowork", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "deploy",
          agentId: created.agentId,
          note: "BolKeKaro UI deploy",
        }),
      });
      const deployed = (await deployRes.json()) as { version?: number; error?: string };
      if (!deployRes.ok) {
        setCoworkStatus(deployed.error || "Deploy step failed.");
        return;
      }

      const sessionRes = await fetch("/api/cowork", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "start-session",
          agentId: created.agentId,
        }),
      });
      const session = (await sessionRes.json()) as { sessionId?: string; error?: string };
      if (!sessionRes.ok || !session.sessionId) {
        setCoworkStatus(session.error || "Session start failed.");
        return;
      }
      setCoworkSessionId(session.sessionId);
      setCoworkStatus(`Coach ready (v${deployed.version ?? 1}, session active).`);
    } catch {
      setCoworkStatus("Network error during Cowork setup.");
    } finally {
      setCoworkBusy(false);
    }
  }

  async function handleSendCoworkTurn() {
    if (!coworkSessionId.trim()) {
      setCoworkStatus("Create or enter a sessionId first.");
      return;
    }
    setCoworkBusy(true);
    setCoworkReply("");
    setCoworkStatus("Sending turn to Managed Agents...");
    try {
      const res = await fetch("/api/cowork", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "send-turn",
          sessionId: coworkSessionId.trim(),
          message: coworkMessage.trim(),
        }),
      });
      const data = (await res.json()) as { responseId?: string; error?: string };
      if (!res.ok || !data.responseId) {
        setCoworkStatus(data.error || "Turn failed.");
        return;
      }
      setCoworkStatus("Waiting for reply...");
      pollAbortRef.current?.abort();
      const pollController = new AbortController();
      pollAbortRef.current = pollController;

      for (let attempt = 0; attempt < 6; attempt += 1) {
        await new Promise((r) => window.setTimeout(r, 1500));
        if (!mountedRef.current || pollController.signal.aborted) return;

        const stRes = await fetch(
          `/api/cowork?action=status&sessionId=${encodeURIComponent(
            coworkSessionId.trim()
          )}&responseId=${encodeURIComponent(data.responseId)}`,
          { headers: authHeaders, signal: pollController.signal }
        );
        if (!stRes.ok) {
          const errBody = (await stRes.json().catch(() => ({}))) as { error?: string };
          if (mountedRef.current) {
            setCoworkStatus(errBody.error || `Status check failed (HTTP ${stRes.status}).`);
          }
          return;
        }
        const st = (await stRes.json()) as { status?: string };
        if (st.status === "completed") {
          const outRes = await fetch(
            `/api/cowork?action=turn&sessionId=${encodeURIComponent(
              coworkSessionId.trim()
            )}&responseId=${encodeURIComponent(data.responseId)}`,
            { headers: authHeaders, signal: pollController.signal }
          );
          if (!outRes.ok) {
            const errBody = (await outRes.json().catch(() => ({}))) as { error?: string };
            if (mountedRef.current) {
              setCoworkStatus(errBody.error || `Could not read turn reply (HTTP ${outRes.status}).`);
            }
            return;
          }
          const out = (await outRes.json()) as { reply?: string };
          if (mountedRef.current) {
            setCoworkReply(out.reply || "Completed with no text output.");
            setCoworkStatus("Reply received.");
          }
          return;
        }
        if (st.status === "failed") {
          if (mountedRef.current) setCoworkStatus("Managed Agents turn failed.");
          return;
        }
      }
      if (mountedRef.current) {
        setCoworkStatus(`Turn queued (${data.responseId}). Check again in a few seconds.`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (mountedRef.current) setCoworkStatus("Network error sending Cowork turn.");
    } finally {
      if (mountedRef.current) setCoworkBusy(false);
    }
  }

  async function handleVoiceAnalytics() {
    if (!vaOrgId.trim() || !vaWorkspaceId.trim() || !vaAppId.trim()) {
      setVaStatus("Enter orgId, workspaceId, and appId first.");
      return;
    }
    setVaBusy(true);
    setVaStatus("Reading PII-stripped analytics...");
    try {
      const q = new URLSearchParams({
        action: "analytics",
        orgId: vaOrgId.trim(),
        workspaceId: vaWorkspaceId.trim(),
        appId: vaAppId.trim(),
      });
      const res = await fetch(`/api/voice-agents?${q.toString()}`, { headers: authHeaders });
      const data = (await res.json()) as {
        total?: number;
        avgDurationSec?: number;
        error?: string;
      };
      if (!res.ok) {
        setVaStatus(data.error || "Analytics fetch failed.");
        return;
      }
      setVaStatus(
        `Total calls: ${data.total ?? 0}, avg duration: ${data.avgDurationSec ?? 0}s (PII stripped).`
      );
    } catch {
      setVaStatus("Network error calling /api/voice-agents.");
    } finally {
      setVaBusy(false);
    }
  }

  async function handleVoiceOutbound() {
    setVaBusy(true);
    setVaStatus("Placing outbound accountability call...");
    try {
      const res = await fetch("/api/voice-agents", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "call",
          orgId: vaOrgId.trim(),
          workspaceId: vaWorkspaceId.trim(),
          appId: vaAppId.trim(),
          appVersion: Number(vaAppVersion) || 1,
          connectionId: vaConnectionId.trim(),
          agentPhoneNumber: vaAgentPhone.trim(),
          userPhoneNumber: vaUserPhone.trim(),
          initialBotMessage: current.nudge.slice(0, 240),
        }),
      });
      const data = (await res.json()) as { attemptId?: string; error?: string };
      if (!res.ok) {
        setVaStatus(data.error || "Outbound call failed.");
        return;
      }
      setVaStatus(`Call initiated (attemptId: ${data.attemptId ?? "ok"}).`);
    } catch {
      setVaStatus("Network error calling /api/voice-agents.");
    } finally {
      setVaBusy(false);
    }
  }

  async function handleCreateDubJob() {
    setStudioBusy(true);
    setDubStatus("Creating dubbing job...");
    try {
      const res = await fetch("/api/content-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          action: "dub",
          srcLang: dubSrcLang,
          targetLangs: dubTargets,
          exportOptions: ["video", "audio", "srt"],
          register: "modern-colloquial",
          jobName: `bolkekaro-${payload.id}`.slice(0, 80),
        }),
      });
      const data = (await res.json()) as {
        jobId?: string;
        jobToken?: string;
        error?: string;
      };
      if (!res.ok || !data.jobId) {
        setDubStatus(data.error || "Could not create dubbing job.");
        return;
      }
      setDubJobId(data.jobId);
      setDubJobToken(data.jobToken || "");
      setDubStatus(`Dubbing job created: ${data.jobId} (signed poll token ready).`);
    } catch {
      setDubStatus("Network error calling /api/content-studio.");
    } finally {
      setStudioBusy(false);
    }
  }

  async function handleCheckDubStatus() {
    if (!dubJobId || !dubJobToken) return;
    setStudioBusy(true);
    setDubStatus("Checking job status...");
    try {
      const q = new URLSearchParams({ action: "status", jobId: dubJobId, jobToken: dubJobToken });
      const res = await fetch(`/api/content-studio?${q.toString()}`, { headers: authHeaders });
      const data = (await res.json()) as { status?: string; error?: string };
      if (!res.ok) {
        setDubStatus(data.error || "Status check failed.");
        return;
      }
      setDubStatus(`Job ${dubJobId} status: ${data.status ?? "unknown"}`);
    } catch {
      setDubStatus("Network error checking dubbing status.");
    } finally {
      setStudioBusy(false);
    }
  }

  async function handleVoiceCloneUpload() {
    if (!cloneFile || cloneFile.size === 0) {
      setDubStatus("Pick a non-empty WAV/MP3/M4A/WebM audio sample (<=10 MB) first.");
      return;
    }
    if (cloneFile.size > 10 * 1024 * 1024) {
      setDubStatus("Audio sample exceeds 10 MB limit.");
      return;
    }
    setStudioBusy(true);
    setDubStatus("Uploading voice clone sample...");
    try {
      const form = new FormData();
      form.append("file", cloneFile);
      form.append("languageCode", cloneLang);
      form.append("speakerName", cloneName.trim().slice(0, 64) || "BolKeKaro speaker");
      const res = await fetch("/api/content-studio", {
        method: "POST",
        headers: authHeaders,
        body: form,
      });
      const data = (await res.json()) as { speakerId?: string; status?: string; error?: string };
      if (!res.ok) {
        setDubStatus(data.error || "Voice clone failed.");
        return;
      }
      setDubStatus(`Voice clone created (speakerId: ${data.speakerId ?? "ok"}, ${data.status ?? "created"}).`);
    } catch {
      setDubStatus("Network error uploading voice sample.");
    } finally {
      setStudioBusy(false);
    }
  }

  const outboundPreviewJson = JSON.stringify(
    {
      app_config: {
        app_id: vaAppId || "app_demo",
        app_version: Number(vaAppVersion) || 1,
        connection_config: {
          connection_id: vaConnectionId || "conn_demo",
          agent_phone_number: vaAgentPhone || "+919876543210",
        },
        app_type: "agent",
        app_overrides: { initial_bot_message: current.nudge.slice(0, 240) },
      },
      user_config: { user_phone_number: vaUserPhone || "+919876543211" },
    },
    null,
    2
  );

  return (
    <section className="hub-card card" aria-label="Accountability Hub">
      <button
        type="button"
        className="hub-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <div className="hub-toggle-left">
          <span className="pill-green">11 / 11 Sarvam products</span>
          <strong>Accountability Hub</strong>
          <span className="hub-toggle-sub">
            Cowork coach, Voice Agents calls, Content Studio dubbing &amp; voice clone
          </span>
        </div>
        <span className="hub-chevron" aria-hidden="true">
          {expanded ? "Hide" : "Explore"}
        </span>
      </button>

      {expanded ? (
        <div className="hub-body">
          <div className="hub-tabs" role="tablist" aria-label="Accountability tools">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "cowork"}
              className={`lang-pill${tab === "cowork" ? " active" : ""}`}
              onClick={() => setTab("cowork")}
            >
              Cowork Coach
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "voice"}
              className={`lang-pill${tab === "voice" ? " active" : ""}`}
              onClick={() => setTab("voice")}
            >
              Voice Agents
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "studio"}
              className={`lang-pill${tab === "studio" ? " active" : ""}`}
              onClick={() => setTab("studio")}
            >
              Content Studio
            </button>
          </div>

          {!byoKey ? (
            <div className="hub-key-note">
              <span>
                <strong>0-credit preview mode.</strong> To run live calls for Cowork, Voice Agents,
                or Content Studio, paste your own key (stays in React memory only).
              </span>
              <button type="button" className="btn-ghost" onClick={onOpenKeyModal}>
                Add BYO Key
              </button>
            </div>
          ) : null}

          {tab === "cowork" ? (
            <div className="hub-panel" role="tabpanel">
              <p className="hub-desc">
                Uses <strong>Sarvam Managed Agents REST API</strong>{" "}
                (<code>chat.sarvamclaw.sarvam.ai</code>) with{" "}
                <code>Authorization: Bearer</code> + <code>X-Panja-Origin: managed_agents</code>.
              </p>

              <label className="input-label" htmlFor="coworkMsg">
                Accountability check-in prompt
              </label>
              <textarea
                id="coworkMsg"
                rows={2}
                maxLength={800}
                value={coworkMessage}
                onChange={(e) => setCoworkMessage(e.target.value)}
              />

              <div className="hub-grid-2">
                <div>
                  <label className="input-label" htmlFor="coworkAgentId">
                    Agent ID (optional)
                  </label>
                  <input
                    id="coworkAgentId"
                    className="hub-input"
                    value={coworkAgentId}
                    onChange={(e) => setCoworkAgentId(e.target.value)}
                    placeholder="Auto-filled on create or list"
                  />
                </div>
                <div>
                  <label className="input-label" htmlFor="coworkSessionId">
                    Session ID (optional)
                  </label>
                  <input
                    id="coworkSessionId"
                    className="hub-input"
                    value={coworkSessionId}
                    onChange={(e) => setCoworkSessionId(e.target.value)}
                    placeholder="Auto-filled when started"
                  />
                </div>
              </div>

              <div className="hub-actions">
                <button
                  type="button"
                  className="btn-tonal"
                  disabled={!byoKey || coworkBusy}
                  onClick={() => void handleListCoworkAgents()}
                >
                  List agents
                </button>
                <button
                  type="button"
                  className="btn-tonal"
                  disabled={!byoKey || coworkBusy}
                  onClick={() => void handleCreateAndDeployCoach()}
                >
                  Create &amp; start coach
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!byoKey || coworkBusy}
                  onClick={() => void handleSendCoworkTurn()}
                >
                  Send turn
                </button>
              </div>

              {coworkStatus ? <p className="micro-note">{coworkStatus}</p> : null}
              {coworkReply ? <pre className="hub-code">{coworkReply}</pre> : null}
              {!byoKey ? (
                <pre className="hub-code">
{`Preview (0 credits) — Coach plan for "${payload.title}"
1. Physical first step: ${current.step}
2. Ready draft: "${current.draft.slice(0, 120)}${current.draft.length > 120 ? "..." : ""}"
3. Check-in: "Reply 'done' when your 2-minute timer finishes."`}
                </pre>
              ) : null}
            </div>
          ) : null}

          {tab === "voice" ? (
            <div className="hub-panel" role="tabpanel">
              <p className="hub-desc">
                Uses <strong>Voice Agents (Samvaad)</strong> on{" "}
                <code>apps.sarvam.ai</code> with workspace <code>X-API-Key</code>. Outbound calls
                require your own key; analytics strips raw <code>user_contact</code> PII.
              </p>

              <div className="hub-grid-2">
                <div>
                  <label className="input-label" htmlFor="vaOrg">Org ID</label>
                  <input
                    id="vaOrg"
                    className="hub-input"
                    value={vaOrgId}
                    onChange={(e) => setVaOrgId(e.target.value)}
                    placeholder="org_..."
                  />
                </div>
                <div>
                  <label className="input-label" htmlFor="vaWs">Workspace ID</label>
                  <input
                    id="vaWs"
                    className="hub-input"
                    value={vaWorkspaceId}
                    onChange={(e) => setVaWorkspaceId(e.target.value)}
                    placeholder="ws_..."
                  />
                </div>
                <div>
                  <label className="input-label" htmlFor="vaApp">App ID</label>
                  <input
                    id="vaApp"
                    className="hub-input"
                    value={vaAppId}
                    onChange={(e) => setVaAppId(e.target.value)}
                    placeholder="app_..."
                  />
                </div>
                <div>
                  <label className="input-label" htmlFor="vaVer">App Version</label>
                  <input
                    id="vaVer"
                    className="hub-input"
                    inputMode="numeric"
                    value={vaAppVersion}
                    onChange={(e) => setVaAppVersion(e.target.value)}
                    placeholder="1"
                  />
                </div>
                <div>
                  <label className="input-label" htmlFor="vaConn">Connection ID</label>
                  <input
                    id="vaConn"
                    className="hub-input"
                    value={vaConnectionId}
                    onChange={(e) => setVaConnectionId(e.target.value)}
                    placeholder="conn_..."
                  />
                </div>
                <div>
                  <label className="input-label" htmlFor="vaAgentPhone">Agent Phone (E.164)</label>
                  <input
                    id="vaAgentPhone"
                    className="hub-input"
                    value={vaAgentPhone}
                    onChange={(e) => setVaAgentPhone(e.target.value)}
                    placeholder="+919876543210"
                  />
                </div>
                <div>
                  <label className="input-label" htmlFor="vaUserPhone">Your Phone (E.164)</label>
                  <input
                    id="vaUserPhone"
                    className="hub-input"
                    value={vaUserPhone}
                    onChange={(e) => setVaUserPhone(e.target.value)}
                    placeholder="+919876543211"
                  />
                </div>
              </div>

              <div className="hub-actions">
                <button
                  type="button"
                  className="btn-tonal"
                  disabled={!byoKey || vaBusy}
                  onClick={() => void handleVoiceAnalytics()}
                >
                  Fetch analytics
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!byoKey || vaBusy}
                  onClick={() => void handleVoiceOutbound()}
                >
                  Place call (BYO key)
                </button>
              </div>

              {vaStatus ? <p className="micro-note">{vaStatus}</p> : null}
              <p className="mini-label">OutboundRequest JSON preview (<code>/api/outbounds/v1/...</code>)</p>
              <pre className="hub-code">{outboundPreviewJson}</pre>
            </div>
          ) : null}

          {tab === "studio" ? (
            <div className="hub-panel" role="tabpanel">
              <p className="hub-desc">
                Uses <strong>Content Studio</strong> on <code>api.sarvam.ai</code> with{" "}
                <code>api-subscription-key</code>. Odia uses <code>or-IN</code> for dubbing and{" "}
                <code>od-IN</code> for voice cloning.
              </p>

              <div className="hub-subblock">
                <div className="card-head">
                  <h3>Multi-language dubbing job</h3>
                  <span className="sample-tag">POST /dubbing/jobs</span>
                </div>
                <div className="hub-inline-row">
                  <label className="input-label" htmlFor="dubSrc">Source</label>
                  <select
                    id="dubSrc"
                    className="hub-input hub-select-compact"
                    value={dubSrcLang}
                    onChange={(e) => setDubSrcLang(e.target.value)}
                  >
                    <option value="en-IN">en-IN</option>
                    <option value="hi-IN">hi-IN</option>
                    <option value="ta-IN">ta-IN</option>
                    <option value="or-IN">or-IN (Odia)</option>
                  </select>
                </div>
                <div className="chip-row hub-lang-picks">
                  {DUB_LANG_CHOICES.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      className={`lang-pill hub-chip-btn${dubTargets.includes(opt.code) ? " active" : ""}`}
                      aria-pressed={dubTargets.includes(opt.code)}
                      onClick={() => toggleDubTarget(opt.code)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="hub-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={!byoKey || studioBusy}
                    onClick={() => void handleCreateDubJob()}
                  >
                    Create dubbing job
                  </button>
                  {dubJobId ? (
                    <button
                      type="button"
                      className="btn-tonal"
                      disabled={!byoKey || studioBusy}
                      onClick={() => void handleCheckDubStatus()}
                    >
                      Check status
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="hub-subblock">
                <div className="card-head">
                  <h3>Instant voice clone</h3>
                  <span className="sample-tag">POST /voices/create</span>
                </div>
                <div className="hub-grid-2">
                  <div>
                    <label className="input-label" htmlFor="cloneName">Speaker name</label>
                    <input
                      id="cloneName"
                      className="hub-input"
                      maxLength={64}
                      value={cloneName}
                      onChange={(e) => setCloneName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="input-label" htmlFor="cloneLang">Language</label>
                    <select
                      id="cloneLang"
                      className="hub-input"
                      value={cloneLang}
                      onChange={(e) => setCloneLang(e.target.value)}
                    >
                      <option value="en-IN">English (en-IN)</option>
                      <option value="hi-IN">Hindi (hi-IN)</option>
                      <option value="ta-IN">Tamil (ta-IN)</option>
                      <option value="od-IN">Odia (od-IN)</option>
                    </select>
                  </div>
                </div>
                <input
                  type="file"
                  accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg,.flac"
                  className="hub-file"
                  aria-label="Upload voice sample under 10 MB"
                  onChange={(e) => setCloneFile(e.target.files?.[0] ?? null)}
                />
                <div className="hub-actions">
                  <button
                    type="button"
                    className="btn-tonal"
                    disabled={!byoKey || studioBusy || !cloneFile}
                    onClick={() => void handleVoiceCloneUpload()}
                  >
                    Upload &amp; clone (&lt;=10 MB)
                  </button>
                </div>
              </div>

              {dubStatus ? <p className="micro-note">{dubStatus}</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
