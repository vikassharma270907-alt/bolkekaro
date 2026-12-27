"use client";

import { useEffect, useRef, useState } from "react";
import { LANGUAGE_OPTIONS } from "@/lib/fixtures";
import type {
  ActionPayload,
  LocalizedAction,
  SarvamTranslateCode,
  SpeakResponse,
  SupportedLangCode,
  TranslateResponse,
} from "@/lib/types";

interface ActionCardProps {
  payload: ActionPayload;
  isLiveAvailable: boolean;
  byoKey: string;
  streak: number;
  onCompleteWin: () => void;
  onAnotherNote: () => void;
}

function formatTime(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function ActionCard({
  payload,
  isLiveAvailable,
  byoKey,
  streak,
  onCompleteWin,
  onAnotherNote,
}: ActionCardProps) {
  const [lang, setLang] = useState<SupportedLangCode>("en-HI");
  const [extraTranslations, setExtraTranslations] = useState<
    Partial<Record<SupportedLangCode, LocalizedAction>>
  >({});
  const [translating, setTranslating] = useState(false);
  const [translateNote, setTranslateNote] = useState("");

  const [timerSeconds, setTimerSeconds] = useState(120);
  const [timerRunning, setTimerRunning] = useState(false);
  const [doneFeedback, setDoneFeedback] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  const [speaking, setSpeaking] = useState(false);
  const [playingWave, setPlayingWave] = useState(false);
  const [nudgeNote, setNudgeNote] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLang("en-HI");
    setExtraTranslations({});
    setTranslateNote("");
    setTimerSeconds(120);
    setTimerRunning(false);
    setDoneFeedback("");
    setCopyStatus("");
    setNudgeNote("");
  }, [payload.id]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setDoneFeedback("2 minutes up! Ready to mark done?");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    return () => {
      if (waveTimerRef.current !== null) window.clearTimeout(waveTimerRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const current: LocalizedAction =
    extraTranslations[lang] || payload.translations[lang] || payload.translations["en-HI"];

  async function handleSelectLanguage(target: SupportedLangCode) {
    setLang(target);
    setTranslateNote("");

    // Already have curated or cached translation locally
    if (extraTranslations[target] || payload.translations[target] || target === "en-HI") {
      return;
    }

    if (!isLiveAvailable && !byoKey) {
      setTranslateNote("Add SARVAM_API_KEY to translate live output with mayura:v1.");
      return;
    }

    setTranslating(true);
    try {
      const base = payload.translations["en-HI"];
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...(byoKey ? { "x-sarvam-key": byoKey } : {}),
      };
      const res = await fetch("/api/translate", {
        method: "POST",
        headers,
        body: JSON.stringify({
          step: base.step,
          why: base.why,
          draft: base.draft,
          nudge: base.nudge,
          targetLanguageCode: target as SarvamTranslateCode,
        }),
      });
      const data = (await res.json()) as Partial<TranslateResponse> & { error?: string };
      if (!res.ok || !data.translatedStep) {
        setTranslateNote(data.error || "Translation failed; showing Hinglish original.");
        setLang("en-HI");
        return;
      }
      setExtraTranslations((prev) => ({
        ...prev,
        [target]: {
          step: data.translatedStep!,
          why: data.translatedWhy || base.why,
          draft: data.translatedDraft || base.draft,
          nudge: data.translatedNudge || base.nudge,
        },
      }));
      setTranslateNote(
        data.source === "cache" ? "Translated via mayura:v1 (cached, 0 credits)." : "Translated live via mayura:v1."
      );
    } catch {
      setTranslateNote("Network error translating; showing Hinglish original.");
      setLang("en-HI");
    } finally {
      setTranslating(false);
    }
  }

  async function handleCopyDraft() {
    try {
      await navigator.clipboard.writeText(current.draft);
      setCopyStatus("Copied");
    } catch {
      setCopyStatus("Select text & press Ctrl/Cmd+C");
    }
    window.setTimeout(() => setCopyStatus(""), 2400);
  }

  async function handlePlayNudge() {
    if (!isLiveAvailable && !byoKey) {
      setPlayingWave(true);
      setNudgeNote(
        "Simulated preview (0 credits). Add SARVAM_API_KEY (env or Judge BYO Key) for real bulbul:v4-flash audio."
      );
      if (waveTimerRef.current !== null) window.clearTimeout(waveTimerRef.current);
      waveTimerRef.current = window.setTimeout(() => setPlayingWave(false), 2400);
      return;
    }

    setSpeaking(true);
    setNudgeNote("Synthesizing audio with bulbul:v4-flash...");
    try {
      const ttsLang: SarvamTranslateCode = lang === "en-HI" ? "hi-IN" : lang;
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...(byoKey ? { "x-sarvam-key": byoKey } : {}),
      };
      const res = await fetch("/api/speak", {
        method: "POST",
        headers,
        body: JSON.stringify({
          text: current.nudge,
          languageCode: ttsLang,
        }),
      });
      const data = (await res.json()) as Partial<SpeakResponse> & { error?: string };
      if (!res.ok || !data.audioBase64) {
        setNudgeNote(data.error || "Could not generate audio.");
        return;
      }

      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(`data:${data.mimeType || "audio/mpeg"};base64,${data.audioBase64}`);
      audioRef.current = audio;
      setPlayingWave(true);
      audio.onended = () => setPlayingWave(false);
      audio.onerror = () => {
        setPlayingWave(false);
        setNudgeNote("Audio returned, but browser could not play it.");
      };
      await audio.play();
      setNudgeNote(
        `Playing ${data.model || "bulbul:v4-flash"} (${data.source === "cache" ? "cached, 0 credits" : "live"}).`
      );
    } catch {
      setPlayingWave(false);
      setNudgeNote("Audio request failed. Check your key or network and try again.");
    } finally {
      setSpeaking(false);
    }
  }

  const badgeText =
    payload.source === "live"
      ? "Live Sarvam"
      : payload.source === "cache"
        ? "Cached"
        : "Sample";
  const badgeClass = payload.source === "sample" ? "sample-tag" : "live-tag";

  return (
    <section aria-labelledby="actionHeading">
      <div className="screen-header">
        <div>
          <p className="eyebrow">Step 3 · Ready to start</p>
          <h1 id="actionHeading">Just do this one step</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onAnotherNote}>
          ← Another note
        </button>
      </div>

      <div className="lang-bar" aria-label="Translate output using mayura:v1">
        <span className="lang-label">
          <code>mayura:v1</code> <span className={badgeClass}>{badgeText}</span>
        </span>
        <div className="lang-pills" role="group" aria-label="Output language">
          {LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              className={`lang-pill${lang === opt.code ? " active" : ""}`}
              disabled={translating}
              onClick={() => void handleSelectLanguage(opt.code)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {translateNote ? (
        <p className="micro-note" role="status" aria-live="polite" style={{ marginBottom: 12 }}>
          {translateNote}
        </p>
      ) : null}

      <div className="action-grid">
        <article className="card focus-card">
          <div className="card-head">
            <span className="pill-green">{payload.routeBadge}</span>
            <span className="time-est">Under 2 min</span>
          </div>
          <h2 className="micro-step-title">{current.step}</h2>
          <p className="micro-step-why">{current.why}</p>

          <div className="timer-box">
            <div className="timer-readout" aria-live="off">
              {formatTime(timerSeconds)}
            </div>
            <div className="timer-controls">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  if (timerRunning) {
                    setTimerRunning(false);
                  } else {
                    if (timerSeconds <= 0) setTimerSeconds(120);
                    setTimerRunning(true);
                  }
                }}
              >
                {timerRunning
                  ? "Pause timer"
                  : timerSeconds === 0
                    ? "Restart 2-min timer"
                    : "Start 2-min timer"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerSeconds(120);
                  setDoneFeedback("");
                }}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="done-row">
            <button
              type="button"
              className="btn-complete"
              onClick={() => {
                setTimerRunning(false);
                onCompleteWin();
                setDoneFeedback(`Nice! Win #${streak + 1} logged (session only).`);
              }}
            >
              Mark done ✓
            </button>
            <span className="done-feedback" role="status" aria-live="polite">
              {doneFeedback}
            </span>
          </div>
        </article>

        <div className="side-stack">
          <article className="card">
            <div className="card-head">
              <h3>{payload.draftLabel}</h3>
              <span className={badgeClass}>{badgeText}</span>
            </div>
            <pre className="draft-text">{current.draft}</pre>
            <div className="draft-actions">
              <button type="button" className="btn-secondary" onClick={() => void handleCopyDraft()}>
                Copy draft
              </button>
              <span className="copy-status" role="status" aria-live="polite">
                {copyStatus}
              </span>
            </div>
          </article>

          <article className="card">
            <div className="card-head">
              <h3>Spoken nudge</h3>
              <span className="pipe-model-inline">
                <code>bulbul:v4-flash</code>
              </span>
            </div>
            <p className="nudge-quote">&ldquo;{current.nudge}&rdquo;</p>
            <div className="nudge-actions">
              <button
                type="button"
                className="btn-secondary"
                disabled={speaking}
                onClick={() => void handlePlayNudge()}
              >
                {speaking
                  ? "Generating audio..."
                  : isLiveAvailable || byoKey
                    ? "Play spoken nudge"
                    : "Play preview (simulated)"}
              </button>
              <div className={`wave${playingWave ? " playing" : ""}`} aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
            {nudgeNote ? (
              <p className="micro-note" role="status" aria-live="polite">
                {nudgeNote}
              </p>
            ) : (
              <p className="micro-note">
                Explicit <code>model: bulbul:v4-flash</code> + <code>language_code</code> + MP3 output.
              </p>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}
