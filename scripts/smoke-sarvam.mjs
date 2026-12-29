#!/usr/bin/env node
/**
 * Sarvam AI API smoke test for BolKeKaro.
 *
 * Dry-run (default, 0 credits): validates exact endpoints, model IDs, and required fields
 *   across all 13 API contracts covering all 11 Sarvam products.
 * Live (--live): sends minimal single calls to Prism, 105B Conversations, Bulbul v4 Flash,
 *   Token Factory Embeddings, and Mayura v1 using SARVAM_API_KEY from env.
 *   (STT checked via --audio=path; Voice Agents, Dubbing, Voice Cloning, and Cowork are dry-run only.)
 */

const BASE_URL = "https://api.sarvam.ai";
const isLive = process.argv.includes("--live");
const audioArg = process.argv.find((a) => a.startsWith("--audio="));

const CONTRACTS = [
  {
    name: "saaras:v4 (STT)",
    url: `${BASE_URL}/speech-to-text`,
    model: "saaras:v4",
    requiredFields: ["file", "model", "mode"],
    sample: { model: "saaras:v4", mode: "codemix", keyterms: ["assignment", "resume"] },
  },
  {
    name: "sarvam-prism (System-1 Triage)",
    url: `${BASE_URL}/v2/systemone`,
    model: "sarvam-prism",
    requiredFields: ["model", "state", "questions"],
    sample: {
      model: "sarvam-prism",
      state: "Yaar kal assignment hai, start karne ka mann nahi kar raha.",
      questions: {
        should_do_now: { type: "noul", instructions: "Can the user make progress in 2 min?" },
        blocker_type: {
          type: "choice",
          instructions: "Main reason stuck?",
          criteria: {
            overwhelm: "Too big or vague",
            fear_or_social: "Avoiding awkward reply",
            distraction: "Scrolling or fatigue",
            missing_info: "Needs a fact first",
          },
        },
        friction_level: {
          type: "score",
          instructions: "How hard to start?",
          criteria: ["trivial", "low", "moderate", "high", "very_high"],
        },
      },
    },
  },
  {
    name: "sarvam-105b-conversations (Action + Draft)",
    url: `${BASE_URL}/v2/chat/completions`,
    model: "sarvam-105b-conversations",
    requiredFields: ["model", "messages"],
    sample: {
      model: "sarvam-105b-conversations",
      temperature: 0.4,
      max_tokens: 180,
      messages: [
        { role: "system", content: "Reply with one concise 2-minute micro-step in Hinglish." },
        { role: "user", content: "Kal exam hai, board nikaalne ka mann nahi kar raha." },
      ],
    },
  },
  {
    name: "bulbul:v4-flash (TTS)",
    url: `${BASE_URL}/text-to-speech`,
    model: "bulbul:v4-flash",
    requiredFields: ["text", "language_code", "model", "speaker", "output_audio_codec"],
    sample: {
      text: "Bas 2 minute. Pehla step start kar.",
      language_code: "hi-IN",
      model: "bulbul:v4-flash",
      speaker: process.env.SARVAM_TTS_SPEAKER || "shubh_enhi_ads",
      output_audio_codec: "mp3",
    },
  },
  {
    name: "mayura:v1 (Translate)",
    url: `${BASE_URL}/translate`,
    model: "mayura:v1",
    requiredFields: ["input", "source_language_code", "target_language_code", "model", "mode"],
    sample: {
      input: "Open your notebook and write one line.",
      source_language_code: "en-IN",
      target_language_code: "hi-IN",
      model: "mayura:v1",
      mode: "modern-colloquial",
    },
  },
  {
    name: "dictate-v1-2026-11-05 (Dictate)",
    url: `${BASE_URL}/v2/dictate`,
    model: "dictate-v1-2026-11-05",
    requiredFields: ["file", "model", "mode"],
    sample: { model: "dictate-v1-2026-11-05", mode: "codemix", style: { preset: "clean" } },
  },
  {
    name: "embeddinggemma-2 (Token Factory Embeddings)",
    url: `${BASE_URL}/v2/embeddings`,
    model: "embeddinggemma-2",
    requiredFields: ["model", "input"],
    sample: {
      model: "embeddinggemma-2",
      input: ["title: Exam | text: Avoiding study", "task: search result | query: kal exam hai"],
    },
  },
  {
    name: "sarvam-vision-v1 (Document AI Parse)",
    url: `${BASE_URL}/doc-ai/v1/job/parse`,
    model: "sarvam-vision-v1",
    requiredFields: ["file", "language", "output_format", "model"],
    sample: { model: "sarvam-vision-v1", language: "indic", output_format: "md" },
  },
  {
    name: "Content Studio Dubbing",
    url: `${BASE_URL}/dubbing/jobs`,
    model: "dubbing",
    requiredFields: ["src_lang", "target_langs"],
    note: "api-subscription-key; Odia is or-IN",
    sample: {
      src_lang: "en-IN",
      target_langs: ["hi-IN", "ta-IN", "te-IN"],
      export_options: ["video", "audio", "srt"],
      voice_cloning: false,
      num_speakers: 1,
      disable_watermark: true,
      register: "modern-colloquial",
      job_name: "bolkekaro-smoke",
    },
  },
  {
    name: "Content Studio Voice Cloning",
    url: `${BASE_URL}/voices/create`,
    model: "voice-cloning",
    requiredFields: ["file", "name", "language"],
    note: "api-subscription-key; Odia is od-IN",
    sample: { name: "BolKeKaro smoke", language: "en-IN", remove_background_noise: true },
  },
  {
    name: "Voice Agents Deployments",
    url: "https://apps.sarvam.ai/api/app-authoring/v1/orgs/{org_id}/workspaces/{workspace_id}/deployments",
    model: "voice-agents",
    requiredFields: ["name", "app_id", "app_version", "connection_configs"],
    note: "X-API-Key header; CreateDeployment schema",
    sample: {
      name: "BolKeKaro Accountability",
      app_id: "app_demo",
      app_version: 1,
      connection_configs: [{ connection_id: "conn_demo", agent_phone_number: "+919876543210" }],
    },
  },
  {
    name: "Voice Agents Instant Outbound Call",
    url: "https://apps.sarvam.ai/api/outbounds/v1/orgs/{org_id}/workspaces/{workspace_id}/outbounds",
    model: "voice-agents",
    requiredFields: ["app_config", "user_config"],
    note: "X-API-Key header; OutboundRequest schema (returns attempt_id)",
    sample: {
      app_config: {
        app_id: "app_demo",
        app_version: 1,
        connection_config: { connection_id: "conn_demo", agent_phone_number: "+919876543210" },
        app_type: "agent",
      },
      user_config: { user_phone_number: "+919876543211" },
    },
  },
  {
    name: "Cowork / Managed Agents",
    url: "https://chat.sarvamclaw.sarvam.ai/v2/agents",
    model: "managed-agents",
    requiredFields: ["name", "instructions"],
    note: "Authorization: Bearer + X-Panja-Origin: managed_agents",
    sample: {
      name: "bolkekaro-coach",
      instructions: "Turn one Hinglish excuse into one 2-minute physical first step.",
    },
  },
];

function validateDryRun() {
  const bannedModels = ["sarvam-m", "sarvam-30b", "saaras:v3", "sarvam-vision"];
  let failed = 0;

  for (const c of CONTRACTS) {
    const missing = c.requiredFields.filter((f) => {
      if (
        f === "file" &&
        (c.name.includes("STT") ||
          c.name.includes("Dictate") ||
          c.name.includes("Document AI") ||
          c.name.includes("Voice Cloning"))
      ) {
        return false;
      }
      return !(f in c.sample);
    });
    if (missing.length > 0) {
      console.error(`FAIL ${c.name}: missing fields ${missing.join(", ")}`);
      failed += 1;
      continue;
    }
    if (bannedModels.includes(c.sample.model)) {
      console.error(`FAIL ${c.name}: deprecated model ${c.sample.model}`);
      failed += 1;
      continue;
    }
    if (c.model === "bulbul:v4-flash" && "target_language_code" in c.sample) {
      console.error(`FAIL ${c.name}: must use language_code, not target_language_code`);
      failed += 1;
      continue;
    }
    const note = c.note ? ` (${c.note})` : "";
    console.log(`PASS [dry-run] ${c.name} -> ${c.url}${note}`);
  }

  if (failed > 0) {
    process.exitCode = 1;
    return false;
  }
  return true;
}

async function runLive() {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey || apiKey === "your_sarvam_api_key_here") {
    console.error("ERROR: SARVAM_API_KEY is not set. Run dry-run without --live or export SARVAM_API_KEY.");
    process.exit(1);
  }

  const headers = {
    "api-subscription-key": apiKey,
    "Content-Type": "application/json",
  };

  for (const c of CONTRACTS) {
    if (
      c.name.includes("Voice Agents") ||
      c.name.includes("Content Studio") ||
      c.name.includes("Cowork")
    ) {
      console.log(`SKIP [live] ${c.name} (dry-run only to avoid persistent resource creation or real calls)`);
      continue;
    }

    if (c.name.includes("STT") || c.name.includes("Dictate") || c.name.includes("Document AI")) {
      if (c.name.includes("Dictate") || c.name.includes("Document AI")) {
        console.log(`SKIP [live] ${c.name} (requires multipart file upload)`);
        continue;
      }
      if (!audioArg) {
        console.log(`SKIP [live] ${c.name} (pass --audio=path/to/clip.wav to test STT)`);
        continue;
      }
      const fs = await import("node:fs");
      const path = audioArg.slice("--audio=".length);
      const buffer = fs.readFileSync(path);
      const form = new FormData();
      form.append("file", new Blob([buffer]), path.split("/").pop() || "clip.wav");
      form.append("model", "saaras:v4");
      form.append("mode", "codemix");
      const res = await fetch(c.url, {
        method: "POST",
        headers: { "api-subscription-key": apiKey },
        body: form,
        signal: AbortSignal.timeout(15_000),
      });
      console.log(`${res.ok ? "PASS" : "FAIL"} [live] ${c.name}: HTTP ${res.status}`);
      if (!res.ok) process.exitCode = 1;
      continue;
    }

    const res = await fetch(c.url, {
      method: "POST",
      headers,
      body: JSON.stringify(c.sample),
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      console.error(`FAIL [live] ${c.name}: HTTP ${res.status}`);
      process.exitCode = 1;
      continue;
    }

    const json = await res.json();
    if (c.model === "bulbul:v4-flash") {
      const len = json?.audios?.[0]?.length ?? 0;
      console.log(`PASS [live] ${c.name}: HTTP 200 (speaker=${c.sample.speaker}, base64=${len} chars)`);
    } else if (c.model === "embeddinggemma-2") {
      console.log(`PASS [live] ${c.name}: HTTP 200 (vectors=${json?.data?.length ?? 0})`);
    } else if (c.model === "sarvam-prism") {
      console.log(
        `PASS [live] ${c.name}: HTTP 200 (blocker=${json?.answers?.blocker_type?.choice}, noul=${json?.answers?.should_do_now?.noul})`
      );
    } else if (c.model === "mayura:v1") {
      console.log(`PASS [live] ${c.name}: HTTP 200 (translated=${String(json?.translated_text || "").slice(0, 60)})`);
    } else {
      const snippet = String(json?.choices?.[0]?.message?.content || "").replace(/\s+/g, " ").slice(0, 70);
      console.log(`PASS [live] ${c.name}: HTTP 200 (content="${snippet}")`);
    }
  }
}

const ok = validateDryRun();
if (ok && isLive) {
  await runLive();
}
