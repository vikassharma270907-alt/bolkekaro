"use client";

import { useEffect, useRef } from "react";

interface FocusOverlayProps {
  open: boolean;
  microStep: string;
  why: string;
  timerDuration?: number;
  timerSeconds: number;
  timerRunning: boolean;
  isCompleted: boolean;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onMarkDone: () => void;
  onClose: () => void;
}

const FOCUS_RADIUS = 88;
const FOCUS_CIRCUMFERENCE = 2 * Math.PI * FOCUS_RADIUS;

function formatTime(sec: number): string {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function playCompletionChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25]; // Calm C5 -> E5 interval

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.6);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Browser blocked autoplay audio or Web Audio unavailable; fail quietly.
  }
}

export function FocusOverlay({
  open,
  microStep,
  why,
  timerDuration = 120,
  timerSeconds,
  timerRunning,
  isCompleted,
  onToggleTimer,
  onResetTimer,
  onMarkDone,
  onClose,
}: FocusOverlayProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCloseRef.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  const safeDuration = Math.max(1, timerDuration);
  const progress = Math.max(0, Math.min(1, timerSeconds / safeDuration));
  const dashOffset = FOCUS_CIRCUMFERENCE * (1 - progress);
  const ringColor = timerSeconds === 0 ? "var(--green)" : "var(--accent)";
  const durLabel = safeDuration === 30 ? "30 sec" : "2 min";
  const statusLabel =
    timerSeconds === 0
      ? `${durLabel} complete`
      : timerRunning
        ? "Stay with it"
        : timerSeconds < safeDuration
          ? "Paused"
          : "Ready";

  return (
    <div
      className="focus-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="focusOverlayHeading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="focus-overlay-card">
        <div className="focus-overlay-top">
          <span className="pill-green">Focus Mode · {durLabel}</span>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn-ghost"
            onClick={onClose}
            aria-label="Exit Focus Mode"
          >
            Exit (Esc)
          </button>
        </div>

        <h2 id="focusOverlayHeading" className="focus-overlay-title">
          {microStep}
        </h2>
        <p className="focus-overlay-why">{why}</p>

        <div className="focus-ring-wrap">
          <svg viewBox="0 0 212 212" width="212" height="212" aria-hidden="true">
            <circle
              cx="106"
              cy="106"
              r={FOCUS_RADIUS}
              fill="none"
              stroke="var(--accent-soft)"
              strokeWidth="10"
            />
            <circle
              cx="106"
              cy="106"
              r={FOCUS_RADIUS}
              fill="none"
              stroke={ringColor}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={FOCUS_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 106 106)"
              className="timer-ring-progress"
            />
          </svg>
          <div className="focus-ring-center">
            <span className="focus-ring-time" aria-live="off">
              {formatTime(timerSeconds)}
            </span>
            <span className="timer-sublabel">{statusLabel}</span>
          </div>
        </div>

        <div className="focus-overlay-actions">
          <button type="button" className="btn-primary" onClick={onToggleTimer}>
            {timerRunning
              ? "Pause"
              : timerSeconds === 0
                ? `Restart ${durLabel}`
                : timerSeconds < safeDuration
                  ? "Resume"
                  : "Start timer"}
          </button>
          <button type="button" className="btn-ghost" onClick={onResetTimer}>
            Reset
          </button>
          <button
            type="button"
            className={`btn-complete${isCompleted ? " done" : ""}`}
            disabled={isCompleted}
            onClick={() => {
              onMarkDone();
              onClose();
            }}
          >
            {isCompleted ? "Win logged" : "Mark done"}
          </button>
        </div>

        <p className="micro-note focus-overlay-note">
          One gentle chime plays when the ring hits 00:00. Zero distractions until then.
        </p>
      </div>
    </div>
  );
}
