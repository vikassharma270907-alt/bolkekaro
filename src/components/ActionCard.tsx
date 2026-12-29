"use client";

import { useEffect, useRef, useState } from "react";
import { AccountabilityHub } from "@/components/AccountabilityHub";
import { FocusOverlay, playCompletionChime } from "@/components/FocusOverlay";
import {
  EXTRA_LANGUAGE_OPTIONS,
  LANGUAGE_OPTIONS,
  PRIMARY_LANGUAGE_OPTIONS,
} from "@/lib/fixtures";
import type { SyncMode } from "@/lib/storage";
import {
  copyWinCardPromiseToClipboard,
  downloadWinCard,
  renderWinCardBlob,
} from "@/lib/win-card";
import type {
  ActionPayload,
  LocalizedAction,
  SarvamTranslateCode,
  ShrinkResponse,
  SpeakResponse,
  SupportedLangCode,
  TranslateResponse,
} from "@/lib/types";

export interface CompleteWinOutcome {
  saved: boolean;
  syncMode: SyncMode;
  totalWins: number;
  duplicate?: boolean;
}

interface ActionCardProps {
  payload: ActionPayload;
  isLiveAvailable: boolean;
  byoKey: string;
  streakDays: number;
  totalWins: number;
  syncMode: SyncMode;
  isCompleted: boolean;
  savingWin: boolean;
  overlayOpen?: boolean;
  onCompleteWin: (details: {
    microStep: string;
    languageCode: SupportedLangCode;
  }) => Promise<CompleteWinOutcome | null>;
  onOpenKeyModal: () => void;
  onAnotherNote: () => void;
}

const WAVE_BARS = [28, 48, 72, 42, 88, 60, 100, 70, 52, 86, 46, 66, 38, 26];
const RING_RADIUS = 44;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatTime(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function MessageIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M4 2.8v10.4a.6.6 0 0 0 .9.52l8.5-5.2a.6.6 0 0 0 0-1.04L4.9 2.28A.6.6 0 0 0 4 2.8Z" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="3" y="3" width="10" height="10" rx="2" />
    </svg>
  );
}

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="2" />
      <path
        d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3 8.5L6.5 12L13 4.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ActionCard({
  payload,
  isLiveAvailable,
  byoKey,
  streakDays,
  totalWins,
  syncMode,
  isCompleted,
  savingWin,
  overlayOpen = false,
  onCompleteWin,
  onOpenKeyModal,
  onAnotherNote,
}: ActionCardProps) {
  const [lang, setLang] = useState<SupportedLangCode>("en-HI");
  const [extraTranslations, setExtraTranslations] = useState<
    Partial<Record<SupportedLangCode, LocalizedAction>>
  >({});
  const [translating, setTranslating] = useState(false);
  const [translateNote, setTranslateNote] = useState("");

  const [timerDuration, setTimerDuration] = useState(120);
  const [timerSeconds, setTimerSeconds] = useState(120);
  const [timerRunning, setTimerRunning] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [doneFeedback, setDoneFeedback] = useState("");
  const [shrunkStep, setShrunkStep] = useState<string | null>(null);
  const [shrunkWhy, setShrunkWhy] = useState<string | null>(null);
  const [shrinkCount, setShrinkCount] = useState(0);
  const [shrinking, setShrinking] = useState(false);
  const [shrinkNote, setShrinkNote] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [cardStatus, setCardStatus] = useState("");
  const [cardBusy, setCardBusy] = useState(false);

  const [speaking, setSpeaking] = useState(false);
  const [playingWave, setPlayingWave] = useState(false);
  const [nudgeNote, setNudgeNote] = useState("");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const focusTriggerRef = useRef<HTMLButtonElement | null>(null);
  const waveTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const chimePlayedRef = useRef(false);
  const translateAbortRef = useRef<AbortController | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);
  const shrinkAbortRef = useRef<AbortController | null>(null);
  const translateSeqRef = useRef(0);
  const speakSeqRef = useRef(0);
  const shrinkSeqRef = useRef(0);
  const timerDurationRef = useRef(120);
  timerDurationRef.current = timerDuration;

  useEffect(() => {
    translateAbortRef.current?.abort();
    speakAbortRef.current?.abort();
    shrinkAbortRef.current?.abort();
    translateSeqRef.current += 1;
    speakSeqRef.current += 1;
    shrinkSeqRef.current += 1;

    if (waveTimerRef.current !== null) {
      window.clearTimeout(waveTimerRef.current);
      waveTimerRef.current = null;
    }
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    chimePlayedRef.current = false;
    setLang("en-HI");
    setExtraTranslations({});
    setTranslating(false);
    setTranslateNote("");
    setSpeaking(false);
    setTimerDuration(120);
    setTimerSeconds(120);
    setTimerRunning(false);
    setFocusOpen(false);
    setDoneFeedback("");
    setShrunkStep(null);
    setShrunkWhy(null);
    setShrinkCount(0);
    setShrinking(false);
    setShrinkNote("");
    setCopied(false);
    setCopyStatus("");
    setCardStatus("");
    setPlayingWave(false);
    setNudgeNote("");
  }, [payload.id, payload.input, payload.source]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (timerSeconds > 0) {
      chimePlayedRef.current = false;
      return;
    }
    if (chimePlayedRef.current) return;
    chimePlayedRef.current = true;
    setTimerRunning(false);
    setDoneFeedback(
      timerDurationRef.current === 30
        ? "30 seconds up! Ready to mark done?"
        : "2 minutes up! Ready to mark done?"
    );
    playCompletionChime();
  }, [timerSeconds]);

  useEffect(() => {
    return () => {
      translateAbortRef.current?.abort();
      speakAbortRef.current?.abort();
      shrinkAbortRef.current?.abort();
      if (waveTimerRef.current !== null) window.clearTimeout(waveTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const current: LocalizedAction =
    extraTranslations[lang] || payload.translations[lang] || payload.translations["en-HI"];
  const displayedStep = shrunkStep ?? current.step;
  const displayedWhy = shrunkWhy ?? current.why;

  async function handleSelectLanguage(target: SupportedLangCode) {
    setTranslateNote("");

    if (extraTranslations[target] || payload.translations[target] || target === "en-HI") {
      setLang(target);
      shrinkAbortRef.current?.abort();
      shrinkSeqRef.current += 1;
      setShrunkStep(null);
      setShrunkWhy(null);
      setShrinkNote("");
      setTimerDuration(120);
      setTimerSeconds(120);
      setTimerRunning(false);
      return;
    }

    if (!isLiveAvailable && !byoKey) {
      const label = LANGUAGE_OPTIONS.find((o) => o.code === target)?.label || target;
      setTranslateNote(`Live ${label} needs SARVAM_API_KEY.`);
      return;
    }

    const prevLang = lang;
    translateAbortRef.current?.abort();
    const controller = new AbortController();
    translateAbortRef.current = controller;
    const seq = ++translateSeqRef.current;

    setLang(target);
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
        signal: controller.signal,
        body: JSON.stringify({
          step: base.step,
          why: base.why,
          draft: base.draft,
          nudge: base.nudge,
          targetLanguageCode: target as SarvamTranslateCode,
        }),
      });
      const data = (await res.json()) as Partial<TranslateResponse> & { error?: string };
      if (seq !== translateSeqRef.current) return;
      if (!res.ok || !data.translatedStep) {
        setTranslateNote(data.error || "Translation failed; keeping previous language.");
        setLang(prevLang);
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
      shrinkAbortRef.current?.abort();
      shrinkSeqRef.current += 1;
      setShrunkStep(null);
      setShrunkWhy(null);
      setShrinkNote("");
      setTimerDuration(120);
      setTimerSeconds(120);
      setTimerRunning(false);
      setTranslateNote(
        data.source === "cache"
          ? "Translated via mayura:v1 (cached, 0 credits)."
          : "Translated live via mayura:v1."
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq !== translateSeqRef.current) return;
      setTranslateNote("Network error translating; keeping previous language.");
      setLang(prevLang);
    } finally {
      if (seq === translateSeqRef.current) setTranslating(false);
    }
  }

  async function handleCopyDraft() {
    try {
      await navigator.clipboard.writeText(current.draft);
      setCopied(true);
      setCopyStatus("Draft copied to clipboard.");
    } catch {
      setCopied(false);
      setCopyStatus("Select text and press Ctrl/Cmd+C.");
    }
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      setCopyStatus("");
    }, 2400);
  }

  async function handlePlayNudge() {
    if (playingWave) {
      if (waveTimerRef.current !== null) {
        window.clearTimeout(waveTimerRef.current);
        waveTimerRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setPlayingWave(false);
      setNudgeNote("Playback stopped.");
      return;
    }

    if (!isLiveAvailable && !byoKey) {
      setPlayingWave(true);
      setNudgeNote(
        "Simulated preview (0 credits). Add SARVAM_API_KEY (env or Judge BYO Key) for real bulbul:v4-flash audio."
      );
      if (waveTimerRef.current !== null) window.clearTimeout(waveTimerRef.current);
      waveTimerRef.current = window.setTimeout(() => setPlayingWave(false), 2400);
      return;
    }

    speakAbortRef.current?.abort();
    const controller = new AbortController();
    speakAbortRef.current = controller;
    const seq = ++speakSeqRef.current;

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
        signal: controller.signal,
        body: JSON.stringify({
          text: current.nudge,
          languageCode: ttsLang,
        }),
      });
      const data = (await res.json()) as Partial<SpeakResponse> & { error?: string };
      if (seq !== speakSeqRef.current) return;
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
      if (seq !== speakSeqRef.current) {
        audio.pause();
        return;
      }
      setNudgeNote(
        `Playing ${data.model || "bulbul:v4-flash"} (${data.source === "cache" ? "cached, 0 credits" : "live"}).`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq !== speakSeqRef.current) return;
      setPlayingWave(false);
      setNudgeNote("Audio request failed. Check your key or network and try again.");
    } finally {
      if (seq === speakSeqRef.current) setSpeaking(false);
    }
  }

  function handleToggleTimer() {
    if (timerRunning) {
      setTimerRunning(false);
    } else {
      if (timerSeconds <= 0) setTimerSeconds(timerDuration);
      setTimerRunning(true);
    }
  }

  function handleResetTimer() {
    setTimerRunning(false);
    setTimerSeconds(timerDuration);
    setDoneFeedback("");
  }

  function handleCloseFocusOverlay() {
    setFocusOpen(false);
    window.setTimeout(() => focusTriggerRef.current?.focus(), 0);
  }

  async function handleShrinkStep() {
    shrinkAbortRef.current?.abort();
    const controller = new AbortController();
    shrinkAbortRef.current = controller;
    const seq = ++shrinkSeqRef.current;

    const nextAttempt = shrinkCount + 1;
    setShrinking(true);
    setShrinkNote("Cutting this into a 30-second start...");
    try {
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...(byoKey ? { "x-sarvam-key": byoKey } : {}),
      };
      const res = await fetch("/api/shrink", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          currentStep: displayedStep,
          excuseTitle: payload.title,
          attempt: nextAttempt,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<ShrinkResponse> & {
        error?: string;
      };
      if (seq !== shrinkSeqRef.current || controller.signal.aborted) return;
      if (!res.ok || !data.smallerStep) {
        setShrinkNote(data.error || "Could not shrink further right now.");
        return;
      }
      setShrunkStep(data.smallerStep);
      setShrunkWhy(data.why || "Cut down to a 30-second entry move.");
      setShrinkCount(nextAttempt);
      setTimerDuration(30);
      setTimerSeconds(30);
      setTimerRunning(false);
      chimePlayedRef.current = false;
      setShrinkNote(
        data.source === "live"
          ? "Shrunk via sarvam-105b-conversations (30s timer ready)."
          : data.source === "cache"
            ? "Shrunk via sarvam-105b-conversations (cached, 0 credits)."
            : "Shrunk offline to a 30-second step (0 credits)."
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq !== shrinkSeqRef.current) return;
      setShrinkNote("Network error shrinking step. Try again.");
    } finally {
      if (seq === shrinkSeqRef.current) setShrinking(false);
    }
  }

  async function handleTriggerComplete() {
    if (isCompleted || savingWin) return;
    setTimerRunning(false);
    setDoneFeedback("Saving win...");
    const outcome = await onCompleteWin({ microStep: displayedStep, languageCode: lang });
    if (!outcome) {
      setDoneFeedback("");
      return;
    }
    const where =
      outcome.syncMode === "postgres"
        ? "Synced to Postgres"
        : outcome.syncMode === "offline"
          ? "Saved locally (DB unreachable)"
          : "Saved locally on this device";
    setDoneFeedback(
      outcome.duplicate
        ? `Win already logged today (${where}).`
        : `Nice! Win #${outcome.totalWins} logged (${where}).`
    );
  }

  const shortcutHandlersRef = useRef({
    toggleTimer: handleToggleTimer,
    openFocus: () => setFocusOpen(true),
    markDone: () => void handleTriggerComplete(),
    blocked: overlayOpen || focusOpen,
  });
  shortcutHandlersRef.current = {
    toggleTimer: handleToggleTimer,
    openFocus: () => setFocusOpen(true),
    markDone: () => void handleTriggerComplete(),
    blocked: overlayOpen || focusOpen,
  };

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        shortcutHandlersRef.current.blocked ||
        e.repeat ||
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        target?.closest?.(
          "input, textarea, select, button, a, [role='button'], [contenteditable='true']"
        )
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        shortcutHandlersRef.current.toggleTimer();
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        shortcutHandlersRef.current.openFocus();
      } else if (e.key === "d" || e.key === "D") {
        e.preventDefault();
        shortcutHandlersRef.current.markDone();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleExportWinCard(mode: "download" | "copy") {
    setCardBusy(true);
    setCardStatus("");
    try {
      const langLabel = LANGUAGE_OPTIONS.find((o) => o.code === lang)?.label || lang;
      const makeBlob = () =>
        renderWinCardBlob({
          excuseTitle: payload.title,
          microStep: displayedStep,
          languageLabel: langLabel,
          streakDays: Math.max(1, streakDays),
          totalWins: Math.max(1, totalWins),
          source: payload.source,
        });

      if (mode === "copy") {
        // Call clipboard.write synchronously with a Blob Promise so Safari keeps user activation.
        const ok = await copyWinCardPromiseToClipboard(makeBlob);
        setCardStatus(ok ? "Win Card copied to clipboard." : "Clipboard blocked; use Download PNG.");
        return;
      }

      const blob = await makeBlob();
      if (!blob) {
        setCardStatus("Could not generate Win Card in this browser.");
        return;
      }
      downloadWinCard(blob, `bolkekaro-win-${totalWins || 1}.png`);
      setCardStatus("PNG Win Card downloaded.");
    } catch {
      setCardStatus("Could not generate Win Card right now.");
    } finally {
      setCardBusy(false);
    }
  }

  const badgeText =
    payload.source === "live"
      ? "Live Sarvam"
      : payload.source === "cache"
        ? "Cached"
        : "Sample";
  const badgeClass = payload.source === "sample" ? "sample-tag" : "live-tag";
  const waHref = `https://wa.me/?text=${encodeURIComponent(current.draft)}`;

  const progress = Math.max(0, Math.min(1, timerSeconds / Math.max(1, timerDuration)));
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);
  const ringColor = timerSeconds === 0 ? "var(--green)" : "var(--accent)";
  const timerSubLabel =
    timerSeconds === 0 ? "Time up" : timerRunning ? "Focusing" : timerSeconds < timerDuration ? "Paused" : "Ready";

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
        <div className="lang-segmented" role="group" aria-label="Output language">
          {PRIMARY_LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              className={`lang-pill${lang === opt.code ? " active" : ""}`}
              aria-pressed={lang === opt.code}
              disabled={translating}
              onClick={() => void handleSelectLanguage(opt.code)}
            >
              {opt.label}
            </button>
          ))}
          <select
            className={`lang-pill lang-select${EXTRA_LANGUAGE_OPTIONS.some((o) => o.code === lang) ? " active" : ""}`}
            aria-label="More Indian languages"
            value={EXTRA_LANGUAGE_OPTIONS.some((o) => o.code === lang) ? lang : ""}
            disabled={translating}
            onChange={(e) => {
              const code = e.target.value as SupportedLangCode;
              if (code) void handleSelectLanguage(code);
            }}
          >
            <option value="">+7 languages</option>
            {EXTRA_LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        {translateNote ? (
          <span className="micro-note lang-status" role="status" aria-live="polite">
            {translateNote}
          </span>
        ) : null}
      </div>

      <div className="action-grid">
        <article className="card focus-card">
          <div className="card-head">
            <span className="pill-green">
              {shrunkStep ? "Shrunk · 30s start" : payload.routeBadge}
            </span>
            <span className="time-est">{timerDuration === 30 ? "Under 30 sec" : "Under 2 min"}</span>
          </div>
          <h2 className="micro-step-title">{displayedStep}</h2>
          <p className="micro-step-why">{displayedWhy}</p>

          <div className="timer-box">
            <div className="timer-ring-wrap">
              <svg
                viewBox="0 0 104 104"
                width="104"
                height="104"
                className="timer-ring-svg"
                aria-hidden="true"
              >
                <circle
                  cx="52"
                  cy="52"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--accent-soft)"
                  strokeWidth="6"
                />
                {Array.from({ length: 12 }).map((_, i) => (
                  <line
                    key={i}
                    x1="52"
                    y1="2"
                    x2="52"
                    y2="5.5"
                    stroke="var(--border-strong)"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    transform={`rotate(${i * 30} 52 52)`}
                  />
                ))}
                <circle
                  cx="52"
                  cy="52"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90 52 52)"
                  className="timer-ring-progress"
                />
              </svg>
              <div className="timer-ring-center">
                <span className="timer-readout" aria-live="off">
                  {formatTime(timerSeconds)}
                </span>
                <span className="timer-sublabel">{timerSubLabel}</span>
              </div>
            </div>

            <div className="timer-controls">
              <button
                type="button"
                className="btn-primary"
                onClick={handleToggleTimer}
              >
                {timerRunning
                  ? "Pause timer"
                  : timerSeconds === 0
                    ? timerDuration === 30
                      ? "Restart 30s timer"
                      : "Restart 2-min timer"
                    : timerDuration === 30
                      ? "Start 30s timer"
                      : "Start 2-min timer"}
              </button>
              <button
                ref={focusTriggerRef}
                type="button"
                className="btn-tonal"
                onClick={() => setFocusOpen(true)}
              >
                Focus mode
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={handleResetTimer}
              >
                Reset
              </button>
            </div>
          </div>

          <div className={`checkin-row${timerSeconds === 0 && !isCompleted ? " urgent" : ""}`}>
            <span className="checkin-label">
              {timerSeconds === 0 && !isCompleted
                ? "Did you start? Still stuck?"
                : "Still feeling stuck starting?"}
            </span>
            <button
              type="button"
              className="btn-ghost checkin-btn"
              disabled={shrinking || shrinkCount >= 3}
              onClick={() => void handleShrinkStep()}
            >
              {shrinking ? "Shrinking..." : shrinkCount >= 3 ? "As tiny as it gets" : "Cut it in half (30s)"}
            </button>
            {shrinkNote ? (
              <span className="micro-note checkin-note" role="status" aria-live="polite">
                {shrinkNote}
              </span>
            ) : null}
          </div>

          <p className="shortcut-hint" aria-hidden="true">
            Shortcuts: <kbd>Space</kbd> timer · <kbd>F</kbd> focus · <kbd>D</kbd> mark done
          </p>

          <div className="done-row">
            <button
              type="button"
              className={`btn-complete${isCompleted ? " done" : ""}`}
              disabled={isCompleted || savingWin}
              onClick={() => void handleTriggerComplete()}
            >
              <CheckIcon />
              {savingWin ? "Saving..." : isCompleted ? "Win logged" : "Mark done"}
            </button>
            <span className="done-feedback" role="status" aria-live="polite">
              {doneFeedback ||
                (isCompleted
                  ? `Win already logged (${syncMode === "postgres" ? "Postgres" : "local"}).`
                  : "")}
            </span>
          </div>

          {isCompleted ? (
            <div className="win-card-row">
              <button
                type="button"
                className="btn-tonal"
                disabled={cardBusy}
                onClick={() => void handleExportWinCard("download")}
              >
                {cardBusy ? "Rendering..." : "Download Win Card (PNG)"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={cardBusy}
                onClick={() => void handleExportWinCard("copy")}
              >
                Copy image
              </button>
              {cardStatus ? (
                <span className="micro-note win-card-note" role="status" aria-live="polite">
                  {cardStatus}
                </span>
              ) : null}
            </div>
          ) : null}
        </article>

        <div className="side-stack">
          <article className="card">
            <div className="card-head">
              <h3>
                <MessageIcon />
                {payload.draftLabel}
              </h3>
              <span className={badgeClass}>{badgeText}</span>
            </div>
            <pre className="draft-text">{current.draft}</pre>
            <div className="draft-actions">
              <button
                type="button"
                className={`btn-tonal${copied ? " copied" : ""}`}
                onClick={() => void handleCopyDraft()}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? "Copied" : "Copy draft"}
              </button>
              <a
                className="btn-whatsapp"
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageIcon />
                Send on WhatsApp
              </a>
            </div>
            <span className="sr-only" role="status" aria-live="polite">
              {copyStatus}
            </span>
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
                className="btn-tonal"
                disabled={speaking || translating}
                onClick={() => void handlePlayNudge()}
              >
                {playingWave ? <StopIcon /> : <PlayIcon />}
                {speaking
                  ? "Generating..."
                  : playingWave
                    ? "Stop"
                    : isLiveAvailable || byoKey
                      ? "Play nudge"
                      : "Preview"}
              </button>
              <div className={`wave-well${playingWave ? " playing" : ""}`} aria-hidden="true">
                {WAVE_BARS.map((h, i) => (
                  <span
                    key={i}
                    style={{
                      height: `${h}%`,
                      animationDelay: `${(i % 7) * 0.09}s`,
                    }}
                  />
                ))}
              </div>
            </div>
            {nudgeNote ? (
              <p className="micro-note" role="status" aria-live="polite">
                {nudgeNote}
              </p>
            ) : (
              <p className="micro-note">
                Explicit <code>model: bulbul:v4-flash</code> + <code>language_code</code> + MP3.
              </p>
            )}
          </article>
        </div>
      </div>

      <AccountabilityHub
        key={`${payload.id}::${payload.source}::${payload.input}`}
        payload={payload}
        current={current}
        byoKey={byoKey}
        onOpenKeyModal={onOpenKeyModal}
      />

      <FocusOverlay
        open={focusOpen}
        microStep={displayedStep}
        why={displayedWhy}
        timerDuration={timerDuration}
        timerSeconds={timerSeconds}
        timerRunning={timerRunning}
        isCompleted={isCompleted}
        onToggleTimer={handleToggleTimer}
        onResetTimer={handleResetTimer}
        onMarkDone={() => void handleTriggerComplete()}
        onClose={handleCloseFocusOverlay}
      />
    </section>
  );
}
