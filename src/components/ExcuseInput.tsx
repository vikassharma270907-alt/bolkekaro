"use client";

import { useEffect, useRef, useState } from "react";
import { DEMO_SAMPLES } from "@/lib/fixtures";
import type { TranscribeResponse } from "@/lib/types";

interface ExcuseInputProps {
  selectedSampleId: string;
  customText: string;
  isLiveAvailable: boolean;
  byoKey: string;
  loading: boolean;
  errorMessage: string;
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

const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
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
  onSelectSample,
  onChangeCustomText,
  onSubmit,
}: ExcuseInputProps) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [micSeconds, setMicSeconds] = useState(0);
  const [micStatus, setMicStatus] = useState("");
  const [detectedLang, setDetectedLang] = useState<string | undefined>(undefined);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const tickRef = useRef<number | null>(null);
  const discardOnStopRef = useRef(false);
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);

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
    setMicStatus("Transcribing with saaras:v4 (codemix)...");
    try {
      const form = new FormData();
      form.append("file", blob, fileName);
      const headers: HeadersInit = byoKey ? { "x-sarvam-key": byoKey } : {};
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers,
        body: form,
      });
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
      setMicStatus("Network error during transcription. Try typing your excuse instead.");
    } finally {
      setTranscribing(false);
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
            onChange={(e) => onChangeCustomText(e.target.value)}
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
                disabled={transcribing || loading}
              >
                <MicIcon />
                {transcribing ? "Transcribing..." : "Record voice (<=15s)"}
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onSubmit(detectedLang)}
            disabled={loading || recording || transcribing}
          >
            {loading ? "Breaking it down..." : "Break it down →"}
          </button>
        </div>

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
      </div>

      <p className="footnote">
        5 Sarvam APIs: <code>saaras:v4</code>, <code>sarvam-prism</code>,{" "}
        <code>sarvam-105b-conversations</code>, <code>bulbul:v4-flash</code>, and{" "}
        <code>mayura:v1</code>. Keys stay strictly server-side.
      </p>
    </section>
  );
}
