"use client";

import { useEffect, useRef, useState } from "react";
import { DEMO_SAMPLES } from "@/lib/fixtures";
import type { SyncMode } from "@/lib/storage";
import type {
  DictateResponse,
  DocParseResponse,
  PresetRecord,
  SimilarResponse,
  TranscribeResponse,
} from "@/lib/types";

interface ExcuseInputProps {
  selectedSampleId: string;
  customText: string;
  isLiveAvailable: boolean;
  byoKey: string;
  loading: boolean;
  errorMessage: string;
  presets: PresetRecord[];
  presetsSyncMode: SyncMode;
  onSavePreset: (input: { title: string; excuseText: string; draftNote?: string }) => Promise<void>;
  onDeletePreset: (id: string) => Promise<void>;
  onSelectSample: (id: string) => void;
  onChangeCustomText: (value: string) => void;
  onSubmit: (detectedLang?: string) => void;
}

function MicIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" strokeWidth="2" />
      <path
        d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function DocIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M14 2v6h6M8 13h8M8 17h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SparkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const MAX_DOC_BYTES = 4 * 1024 * 1024;
const PREFERRED_AUDIO_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

function pickAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  return PREFERRED_AUDIO_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
}

function audioExtension(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a")) return "mp4";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("wav")) return "wav";
  return "webm";
}

function stopStreamTracks(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}

export function ExcuseInput({
  selectedSampleId,
  customText,
  isLiveAvailable,
  byoKey,
  loading,
  errorMessage,
  presets,
  presetsSyncMode,
  onSavePreset,
  onDeletePreset,
  onSelectSample,
  onChangeCustomText,
  onSubmit,
}: ExcuseInputProps) {
  const [presetFormOpen, setPresetFormOpen] = useState(false);
  const [presetTitle, setPresetTitle] = useState("");
  const [presetDraftNote, setPresetDraftNote] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetStatus, setPresetStatus] = useState("");
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceMode, setVoiceMode] = useState<"stt" | "dictate">("stt");
  const [parsingDoc, setParsingDoc] = useState(false);
  const [matchingPattern, setMatchingPattern] = useState(false);
  const [similarResult, setSimilarResult] = useState<SimilarResponse | null>(null);
  const [micSeconds, setMicSeconds] = useState(0);
  const [micStatus, setMicStatus] = useState("");
  const [detectedLang, setDetectedLang] = useState<string | undefined>(undefined);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const tickRef = useRef<number | null>(null);
  const discardOnStopRef = useRef(false);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const customTextRef = useRef(customText);
  const selectedSampleRef = useRef(selectedSampleId);

  useEffect(() => {
    customTextRef.current = customText;
  }, [customText]);

  useEffect(() => {
    selectedSampleRef.current = selectedSampleId;
  }, [selectedSampleId]);

  useEffect(() => {
    discardOnStopRef.current = false;
    return () => {
      discardOnStopRef.current = true;
      if (tickRef.current !== null) {
        window.clearInterval(tickRef.current);
        tickRef.current = null;
      }
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore recorder shutdown errors during unmount
        }
      }
      stopStreamTracks(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  async function uploadAudio(blob: Blob, fileName: string) {
    if (blob.size > MAX_AUDIO_BYTES) {
      setMicStatus("Audio clip is over 2 MB (~15s). Keep it shorter and try again.");
      return;
    }
    setTranscribing(true);
    const useDictate = voiceMode === "dictate";
    setMicStatus(
      useDictate
        ? "Polishing voice note with dictate-v1-2026-11-05..."
        : "Transcribing with saaras:v4 (codemix)..."
    );
    try {
      const form = new FormData();
      form.append("file", blob, fileName);
      const headers: HeadersInit = byoKey ? { "x-sarvam-key": byoKey } : {};
      const endpoint = useDictate ? "/api/dictate" : "/api/transcribe";
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: form,
      });

      if (useDictate) {
        const data = (await res.json()) as Partial<DictateResponse> & { error?: string };
        const finished = (data.text || data.transcript || "").trim();
        if (!res.ok || !finished) {
          setMicStatus(data.error || "Could not dictate audio. Try typing your excuse instead.");
          return;
        }
        onChangeCustomText(finished.slice(0, 400));
        setDetectedLang(data.languageCode ?? undefined);
        const fixes = data.corrections?.length ?? 0;
        setMicStatus(
          `Dictated (${data.languageCode || "auto"}${fixes ? `, ${fixes} ${fixes === 1 ? "term fix" : "term fixes"}` : ""}). Review or hit Break it down.`
        );
        return;
      }

      const data = (await res.json()) as Partial<TranscribeResponse> & { error?: string };
      if (!res.ok || !data.transcript) {
        setMicStatus(data.error || "Could not transcribe audio. Try typing your excuse instead.");
        return;
      }
      onChangeCustomText(data.transcript);
      setDetectedLang(data.languageCode ?? undefined);
      setMicStatus(
        data.languageCode
          ? `Transcribed (${data.languageCode}). Review or hit Break it down.`
          : "Transcribed. Review or hit Break it down."
      );
    } catch {
      setMicStatus("Network error during audio upload. Try typing your excuse instead.");
    } finally {
      setTranscribing(false);
    }
  }

  async function handleDocUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!isLiveAvailable && !byoKey) {
      setMicStatus(
        "Document AI (sarvam-vision-v1) needs SARVAM_API_KEY (server env or Judge BYO Key)."
      );
      return;
    }
    if (file.size > MAX_DOC_BYTES) {
      setMicStatus("Document is over 4 MB. Upload a smaller PDF or photo.");
      return;
    }

    const startedText = customTextRef.current;
    const startedSample = selectedSampleRef.current;
    setParsingDoc(true);
    setMicStatus("Scanning document with sarvam-vision-v1 (Document AI)...");
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      const headers: HeadersInit = byoKey ? { "x-sarvam-key": byoKey } : {};
      const res = await fetch("/api/doc-parse", { method: "POST", headers, body: form });
      let data = (await res.json()) as Partial<DocParseResponse> & { error?: string };
      if (discardOnStopRef.current) return;
      if (!res.ok || !data.jobId) {
        setMicStatus(data.error || "Could not parse document. Try a clearer image or PDF.");
        return;
      }

      const jobId = data.jobId;
      const pollToken = data.pollToken;
      for (let i = 0; i < 6 && (data.status === "pending" || data.status === "running"); i += 1) {
        if (!pollToken) {
          setMicStatus("Document AI job started without a poll token. Retry scanning.");
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 3000));
        if (discardOnStopRef.current) return;
        const pollRes = await fetch(
          `/api/doc-parse?jobId=${encodeURIComponent(jobId)}&pollToken=${encodeURIComponent(pollToken)}`,
          { headers }
        );
        const pollJson = (await pollRes.json().catch(() => ({}))) as Partial<DocParseResponse> & {
          error?: string;
        };
        if (discardOnStopRef.current) return;
        if (!pollRes.ok) {
          setMicStatus(pollJson.error || "Could not check Document AI job status. Try again.");
          return;
        }
        data = pollJson;
      }

      if (discardOnStopRef.current) return;
      if (data.status === "pending" || data.status === "running") {
        setMicStatus(
          "Document AI is taking longer than expected. Try a smaller 1-page PDF/photo or retry shortly."
        );
        return;
      }

      if (data.extractedText) {
        const unchanged =
          customTextRef.current === startedText && selectedSampleRef.current === startedSample;
        if (unchanged) {
          onChangeCustomText(data.extractedText.slice(0, 400));
          setDetectedLang(undefined);
          setSimilarResult(null);
          setMicStatus(data.message || "Document scan finished.");
        } else {
          setMicStatus("Document scan finished, kept your newer edits intact.");
        }
        return;
      }
      setMicStatus(data.message || "Document scan finished.");
    } catch {
      if (!discardOnStopRef.current) {
        setMicStatus("Network error while calling Document AI. Try again or type instead.");
      }
    } finally {
      if (!discardOnStopRef.current) {
        setParsingDoc(false);
      }
    }
  }

  async function handleMatchPattern() {
    const activeSample = DEMO_SAMPLES.find((s) => s.id === selectedSampleId);
    const query = customText.trim() || activeSample?.input || "";
    if (!query) return;

    setMatchingPattern(true);
    try {
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...(byoKey ? { "x-sarvam-key": byoKey } : {}),
      };
      const res = await fetch("/api/similar", {
        method: "POST",
        headers,
        body: JSON.stringify({ excuse: query }),
      });
      const data = (await res.json()) as Partial<SimilarResponse> & { error?: string };
      if (!res.ok || !data.topMatch) {
        setMicStatus(data.error || "Could not match similar pattern.");
        return;
      }
      setSimilarResult(data as SimilarResponse);
    } catch {
      setMicStatus("Network error calling Token Factory embeddings.");
    } finally {
      setMatchingPattern(false);
    }
  }

  async function handleToggleMic() {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }

    if (!isLiveAvailable && !byoKey) {
      setMicStatus(
        "Live voice needs SARVAM_API_KEY (server env or Judge BYO Key). Pick a 0-credit sample or type above."
      );
      return;
    }

    if (
      typeof window === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicStatus("This browser does not support audio recording. Pick a sample or type instead.");
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      if (discardOnStopRef.current) {
        stopStreamTracks(stream);
        streamRef.current = null;
        return;
      }

      const preferredType = pickAudioMimeType();
      const recorder = preferredType
        ? new MediaRecorder(stream, { mimeType: preferredType })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorderRef.current = recorder;

      const cleanupRecorder = () => {
        stopStreamTracks(stream);
        if (streamRef.current === stream) streamRef.current = null;
        if (tickRef.current !== null) {
          window.clearInterval(tickRef.current);
          tickRef.current = null;
        }
        setRecording(false);
      };

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onerror = () => {
        cleanupRecorder();
        if (!discardOnStopRef.current) {
          setMicStatus("Recording failed. Try again or type your excuse above.");
        }
      };

      recorder.onstop = () => {
        cleanupRecorder();
        if (discardOnStopRef.current) return;
        const mimeType = recorder.mimeType || preferredType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size > 0) {
          void uploadAudio(blob, `excuse.${audioExtension(mimeType)}`);
        } else {
          setMicStatus("Empty clip captured. Try holding record for 2 seconds.");
        }
      };

      discardOnStopRef.current = false;
      setMicSeconds(0);
      setMicStatus("Recording... max 15s (click Stop to transcribe).");
      setRecording(true);
      recorder.start();

      tickRef.current = window.setInterval(() => {
        setMicSeconds((prev) => {
          const next = prev + 1;
          if (next >= 15 && recorderRef.current?.state === "recording") {
            recorderRef.current.stop();
          }
          return next;
        });
      }, 1000);
    } catch {
      stopStreamTracks(stream);
      if (streamRef.current === stream) streamRef.current = null;
      if (tickRef.current !== null) {
        window.clearInterval(tickRef.current);
        tickRef.current = null;
      }
      setRecording(false);
      setMicStatus("Microphone permission denied. Pick a sample note or type your excuse above.");
    }
  }

  function handleRadioKeyDown(e: React.KeyboardEvent, idx: number) {
    let nextIdx = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (idx + 1) % DEMO_SAMPLES.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (idx - 1 + DEMO_SAMPLES.length) % DEMO_SAMPLES.length;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = DEMO_SAMPLES[nextIdx];
      onSelectSample(target.id);
      setDetectedLang(undefined);
      setSimilarResult(null);
      setMicStatus("");
      radioRefs.current[nextIdx]?.focus();
    }
  }

  return (
    <section aria-labelledby="captureHeading">
      <div className="hero">
        <p className="eyebrow">Sarvam Year-End Hackathon · Resolution 05</p>
        <h1 id="captureHeading">
          Bol do. <em>2 minute</em> mein shuru.
        </h1>
        <p className="lede">
          Pick or speak a messy excuse and get <strong>one tiny first step</strong>, a ready draft,
          and a spoken nudge.
        </p>
      </div>

      <div className="card capture-card">
        <div className="card-head">
          <h2>Pick a 0-credit sample voice note</h2>
          <span className="sample-tag">Demo Sample</span>
        </div>

        <div className="sample-list" role="radiogroup" aria-label="Sample voice notes">
          {DEMO_SAMPLES.map((item, idx) => {
            const selected = customText.trim().length === 0 && item.id === selectedSampleId;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  radioRefs.current[idx] = el;
                }}
                type="button"
                className={`sample-item${selected ? " selected" : ""}`}
                role="radio"
                aria-checked={selected}
                tabIndex={selected || (customText.trim().length > 0 && idx === 0) ? 0 : -1}
                onKeyDown={(e) => handleRadioKeyDown(e, idx)}
                onClick={() => {
                  onSelectSample(item.id);
                  setDetectedLang(undefined);
                  setSimilarResult(null);
                  setMicStatus("");
                }}
              >
                <div className="sample-item-top">
                  <span className="sample-radio" aria-hidden="true">
                    <span className="sample-radio-dot" />
                  </span>
                  <span className="sample-item-title">{item.title}</span>
                  <span className="sample-item-lang">{item.langTag}</span>
                </div>
                <p className="sample-item-quote">&ldquo;{item.input}&rdquo;</p>
              </button>
            );
          })}
        </div>

        <div className="divider">
          <span>or speak / type your own messy excuse</span>
        </div>

        <div className="textarea-wrap">
          <label htmlFor="customInput" className="sr-only">
            Type a messy task you are procrastinating on
          </label>
          <textarea
            id="customInput"
            rows={2}
            maxLength={400}
            value={customText}
            onChange={(e) => {
              onChangeCustomText(e.target.value);
              setSimilarResult(null);
            }}
            placeholder='e.g. "Kal assignment submit karna hai, laptop kholne ka bilkul mann nahi kar raha..."'
          />
          {customText.length > 0 ? (
            <span className="char-count" aria-hidden="true">
              {customText.length}/400
            </span>
          ) : null}
        </div>

        <div className="capture-footer">
          <div className="mic-group">
            {recording ? (
              <button type="button" className="rec-capsule" onClick={handleToggleMic}>
                <span className="rec-dot" aria-hidden="true" />
                <span className="rec-bars" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <span>Stop ({15 - micSeconds}s left)</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-mic"
                onClick={handleToggleMic}
                disabled={transcribing || parsingDoc || loading}
              >
                <MicIcon />
                {transcribing
                  ? voiceMode === "dictate"
                    ? "Polishing..."
                    : "Transcribing..."
                  : voiceMode === "dictate"
                    ? "Dictate clean (<=15s)"
                    : "Record voice (<=15s)"}
              </button>
            )}
            <button
              type="button"
              className={`voice-mode-toggle${voiceMode === "dictate" ? " active" : ""}`}
              onClick={() => setVoiceMode((m) => (m === "stt" ? "dictate" : "stt"))}
              disabled={recording || transcribing}
              title="Toggle between raw Saaras STT and clean Dictate"
              aria-pressed={voiceMode === "dictate"}
            >
              {voiceMode === "dictate" ? "Dictate ON" : "Raw STT"}
            </button>
            <input
              ref={docInputRef}
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(e) => void handleDocUpload(e)}
            />
            <button
              type="button"
              className="btn-tool-chip"
              onClick={() => docInputRef.current?.click()}
              disabled={parsingDoc || recording || loading}
              title="Parse a stuck PDF, bill, or photo with Sarvam Vision (Document AI)"
            >
              <DocIcon />
              {parsingDoc ? "Scanning..." : "Scan PDF/photo"}
            </button>
            <button
              type="button"
              className="btn-tool-chip"
              onClick={() => void handleMatchPattern()}
              disabled={matchingPattern || loading}
              title="Match your excuse via Token Factory embeddinggemma-2"
            >
              <SparkIcon />
              {matchingPattern ? "Matching..." : "Match pattern"}
            </button>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onSubmit(detectedLang)}
            disabled={loading || recording || transcribing || parsingDoc}
          >
            {loading ? "Breaking it down..." : "Break it down →"}
          </button>
        </div>

        {similarResult ? (
          <div className="similar-box" role="status" aria-live="polite">
            <div className="similar-top">
              <strong>{similarResult.topMatch.title}</strong>
              <span className="similar-badge">
                {similarResult.topMatch.similarityPct}% match ·{" "}
                {similarResult.source === "sample" ? "offline preview" : similarResult.model}
              </span>
            </div>
            <p className="similar-tip">{similarResult.topMatch.starter}</p>
          </div>
        ) : null}

        {micStatus ? (
          <p className="micro-note" role="status" aria-live="polite">
            {micStatus}
          </p>
        ) : null}

        {errorMessage ? (
          <p className="error-banner" role="alert">
            {errorMessage}
          </p>
        ) : null}

        <div className="presets-section">
          <div className="presets-head">
            <span className="presets-title">
              <strong>My saved presets</strong>{" "}
              <span className="similar-badge">
                {presets.length}/30 ·{" "}
                {presetsSyncMode === "postgres" ? "Synced" : "Saved locally"}
              </span>
            </span>
            <button
              type="button"
              className="btn-ghost preset-toggle-btn"
              onClick={() => {
                setPresetFormOpen((prev) => !prev);
                setPresetStatus("");
              }}
            >
              {presetFormOpen ? "Cancel" : "+ Save preset"}
            </button>
          </div>

          {presetFormOpen ? (
            <div className="preset-form">
              <div className="hub-grid-2">
                <div>
                  <label htmlFor="presetTitleInput" className="input-label">
                    Preset title
                  </label>
                  <input
                    id="presetTitleInput"
                    className="hub-input"
                    maxLength={60}
                    value={presetTitle}
                    onChange={(e) => setPresetTitle(e.target.value)}
                    placeholder="e.g. Lab report dread"
                  />
                </div>
                <div>
                  <label htmlFor="presetDraftInput" className="input-label">
                    Saved draft note (optional)
                  </label>
                  <input
                    id="presetDraftInput"
                    className="hub-input"
                    maxLength={240}
                    value={presetDraftNote}
                    onChange={(e) => setPresetDraftNote(e.target.value)}
                    placeholder="Short reminder or partner ping"
                  />
                </div>
              </div>
              <div className="hub-actions">
                <button
                  type="button"
                  className="btn-tonal"
                  disabled={savingPreset}
                  onClick={() => {
                    const activeSample = DEMO_SAMPLES.find((s) => s.id === selectedSampleId);
                    const text = customText.trim() || activeSample?.input || "";
                    const title = presetTitle.trim();
                    if (!title || !text) {
                      setPresetStatus("Enter a preset title and pick or type an excuse first.");
                      return;
                    }
                    setSavingPreset(true);
                    void onSavePreset({
                      title,
                      excuseText: text,
                      draftNote: presetDraftNote.trim() || undefined,
                    })
                      .then(() => {
                        setPresetTitle("");
                        setPresetDraftNote("");
                        setPresetFormOpen(false);
                        setPresetStatus("Preset saved.");
                      })
                      .finally(() => setSavingPreset(false));
                  }}
                >
                  {savingPreset ? "Saving..." : "Save current excuse"}
                </button>
              </div>
            </div>
          ) : null}

          {presetStatus ? (
            <p className="micro-note" role="status" aria-live="polite">
              {presetStatus}
            </p>
          ) : null}

          {presets.length > 0 ? (
            <div className="preset-list" role="list" aria-label="Saved excuse presets">
              {presets.map((p) => (
                <div key={p.id} className="preset-chip" role="listitem">
                  <button
                    type="button"
                    className="preset-chip-use"
                    title={p.draftNote ? `${p.excuseText} — Note: ${p.draftNote}` : p.excuseText}
                    onClick={() => {
                      onChangeCustomText(p.excuseText);
                      setSimilarResult(null);
                      setDetectedLang(undefined);
                      setMicStatus(`Loaded preset "${p.title}".`);
                    }}
                  >
                    <strong>{p.title}</strong>
                  </button>
                  <button
                    type="button"
                    className="preset-chip-del"
                    aria-label={`Delete preset ${p.title}`}
                    onClick={() => void onDeletePreset(p.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <p className="footnote">
        11 Sarvam AI products: <code>saaras:v4</code>, <code>dictate-v1</code>,{" "}
        <code>sarvam-prism</code>, <code>sarvam-105b-conversations</code>,{" "}
        <code>embeddinggemma-2</code>, <code>sarvam-vision-v1</code>, <code>bulbul:v4-flash</code>,{" "}
        <code>mayura:v1</code>, Content Studio, Voice Agents, and Cowork (Managed Agents). Keys stay
        strictly server-side.
      </p>
    </section>
  );
}
