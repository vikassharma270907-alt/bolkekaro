import { SarvamAI, SarvamAIClient, SarvamAIError, SarvamAITimeoutError } from "sarvamai";
import { mapUpstreamStatus, SarvamHttpError } from "./guard";

const TIMEOUT_SECONDS = 30;

function createClient(apiKey: string): SarvamAIClient {
  return new SarvamAIClient({
    apiSubscriptionKey: apiKey,
    timeoutInSeconds: TIMEOUT_SECONDS,
    maxRetries: 0,
  });
}

async function withSdkErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof SarvamHttpError) {
      throw err;
    }
    if (err instanceof SarvamAITimeoutError) {
      throw new SarvamHttpError(
        504,
        "Sarvam Content Studio timed out after 30s. Try again or use Demo Sample mode."
      );
    }
    if (err instanceof SarvamAIError && typeof err.statusCode === "number") {
      throw mapUpstreamStatus(err.statusCode);
    }
    throw err;
  }
}

export const CONTENT_STUDIO_MODELS = {
  dubbing: "dubbing",
  voiceCloning: "voice-cloning",
  textToSpeech: "bulbul:v4-flash",
  speechToText: "saaras:v4",
} as const;

export const ALLOWED_DUB_EXPORTS = new Set(["video", "audio", "srt", "vtt"]);
export const ALLOWED_DUB_REGISTERS = new Set([
  "formal",
  "common-indic",
  "classic-colloquial",
  "modern-colloquial",
  "academic",
  "auto",
]);

export interface DubbingJob {
  jobId: string;
  uploadUrl: string;
  targetLangs: string[];
  status: "created" | "uploaded" | "started" | "completed" | "failed";
}

// NOTE: Odia is `or-IN` for Dubbing / Dictate / Realtime STT, but `od-IN` for Voice Cloning / STT / TTS / Translate.
export async function createDubbingJob(
  apiKey: string,
  input: {
    srcLang: string;
    targetLangs: string[];
    exportOptions?: ("video" | "audio" | "srt")[];
    voiceCloning?: boolean;
    numSpeakers?: number;
    disableWatermark?: boolean;
    register?:
      | "formal"
      | "common-indic"
      | "classic-colloquial"
      | "modern-colloquial"
      | "academic"
      | "auto";
    jobName?: string;
  }
): Promise<DubbingJob> {
  const client = createClient(apiKey);

  const data = (await withSdkErrors(() =>
    client.dubbing.create({
      src_lang: input.srcLang as SarvamAI.DubbingSourceLanguage,
      target_langs: input.targetLangs as SarvamAI.DubbingLanguage[],
      export_options: input.exportOptions ?? ["video", "audio", "srt"],
      voice_cloning: input.voiceCloning ?? false,
      num_speakers: input.numSpeakers ?? 1,
      disable_watermark: input.disableWatermark ?? true,
      register: input.register as SarvamAI.DubbingRegister,
      job_name: input.jobName ?? `bolkekaro-${Date.now()}`,
    })
  )) as { data?: { job_id?: string; upload_url?: string }; job_id?: string; upload_url?: string };

  const jobId = data.data?.job_id ?? data.job_id;
  const uploadUrl = data.data?.upload_url ?? data.upload_url;

  if (!jobId || !uploadUrl) {
    throw new SarvamHttpError(
      502,
      "Content Studio dubbing job was created but no job ID or upload URL was returned."
    );
  }

  let parsedUploadUrl: URL;
  try {
    parsedUploadUrl = new URL(String(uploadUrl));
  } catch {
    throw new SarvamHttpError(502, "Content Studio returned an invalid upload URL.");
  }
  if (parsedUploadUrl.protocol !== "https:") {
    throw new SarvamHttpError(502, "Content Studio returned a non-HTTPS upload URL.");
  }

  return {
    jobId: String(jobId),
    uploadUrl: parsedUploadUrl.toString(),
    targetLangs: input.targetLangs,
    status: "created",
  };
}

export async function startDubbingJob(
  apiKey: string,
  jobId: string
): Promise<{ jobId: string; status: string }> {
  const client = createClient(apiKey);

  const data = (await withSdkErrors(() => client.dubbing.start(jobId))) as {
    data?: { status?: string };
    status?: string;
  };
  const status = data?.data?.status ?? data?.status ?? "unknown";

  return { jobId, status: String(status) };
}

export async function getDubbingStatus(
  apiKey: string,
  jobId: string
): Promise<{ jobId: string; status: string }> {
  const client = createClient(apiKey);

  const data = (await withSdkErrors(() => client.dubbing.getLiveStatus(jobId))) as {
    data?: { status?: string };
    status?: string;
  };
  const status = data?.data?.status ?? data?.status ?? "unknown";

  return { jobId, status: String(status) };
}

export async function instantVoiceClone(
  apiKey: string,
  input: {
    fileBlob: Blob;
    languageCode: string;
    speakerName: string;
  }
): Promise<{ speakerId: string; status: string }> {
  const client = createClient(apiKey);

  // Calls POST https://api.sarvam.ai/voices/create with `api-subscription-key` header.
  const data = (await withSdkErrors(() =>
    client.voiceCloning.createVoice({
      file: input.fileBlob as unknown as File,
      name: input.speakerName,
      language: input.languageCode,
      remove_background_noise: true,
    })
  )) as { id?: string; voice_id?: string; status?: string; data?: { id?: string; status?: string } };

  const speakerId = data.id ?? data.voice_id ?? data.data?.id;
  const status = data.status ?? data.data?.status ?? "created";

  if (!speakerId) {
    throw new SarvamHttpError(502, "Content Studio voice cloning returned no speaker ID.");
  }

  return { speakerId: String(speakerId), status: String(status) };
}
