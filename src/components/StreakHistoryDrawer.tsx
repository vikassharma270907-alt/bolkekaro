"use client";

import { useEffect, useRef } from "react";
import { MomentumInsights } from "@/components/MomentumInsights";
import type { SyncMode } from "@/lib/storage";
import type { WinRecord } from "@/lib/types";

interface StreakHistoryDrawerProps {
  open: boolean;
  wins: WinRecord[];
  totalWins: number;
  streakDays: number;
  syncMode: SyncMode;
  onClose: () => void;
}

function formatCompletedAt(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export function StreakHistoryDrawer({
  open,
  wins,
  totalWins,
  streakDays,
  syncMode,
  onClose,
}: StreakHistoryDrawerProps) {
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

  const badgeText =
    syncMode === "postgres"
      ? "Synced to Postgres"
      : syncMode === "offline"
        ? "Offline backup (local)"
        : "Saved locally";
  const badgeClass = syncMode === "postgres" ? "badge-ok" : "badge-mock";

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="historyHeading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card history-modal">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Momentum log</p>
            <h2 id="historyHeading">Streak &amp; completed wins</h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="btn-close"
            onClick={onClose}
            aria-label="Close history"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M3.5 3.5l9 9M12.5 3.5l-9 9"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div className="history-stats">
          <div className="history-stat-tile">
            <strong>{streakDays}d</strong>
            <span>Daily streak (IST)</span>
          </div>
          <div className="history-stat-tile">
            <strong>{totalWins}</strong>
            <span>Total wins logged</span>
          </div>
          <div className="history-stat-tile sync-tile">
            <span className={badgeClass}>{badgeText}</span>
            <span>
              {syncMode === "postgres"
                ? "Private anonymous device ID"
                : "No DB required; stays on this browser"}
            </span>
          </div>
        </div>

        <MomentumInsights wins={wins} />

        {wins.length === 0 ? (
          <div className="history-empty">
            <p>No wins logged yet. Pick an excuse, run the 2-minute timer, and hit Mark done.</p>
          </div>
        ) : (
          <ul className="history-list" aria-label="Completed wins">
            {wins.map((w) => (
              <li key={w.id} className="history-item">
                <div className="history-item-top">
                  <strong>{w.excuseTitle}</strong>
                  <span className="history-time">{formatCompletedAt(w.completedAt)} IST</span>
                </div>
                <p className="history-step">{w.microStep}</p>
                <div className="chip-row">
                  <span className="chip">{w.languageCode}</span>
                  <span className="chip">{w.source === "live" ? "Live Sarvam" : w.source === "cache" ? "Cached" : "Sample"}</span>
                  <span className="chip">{w.dayKey}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
