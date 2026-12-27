"use client";

import { useEffect, useState } from "react";

interface KeyModalProps {
  open: boolean;
  isLiveAvailable: boolean;
  byoKey: string;
  onSaveKey: (key: string) => void;
  onClose: () => void;
}

export function KeyModal({ open, isLiveAvailable, byoKey, onSaveKey, onClose }: KeyModalProps) {
  const [draftKey, setDraftKey] = useState(byoKey);
  const [status, setStatus] = useState("");

  useEffect(() => {
    setDraftKey(byoKey);
  }, [byoKey, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Transparency &amp; Judge Setup</p>
            <h2 id="keyModalTitle">
              Judge BYO <code>SARVAM_API_KEY</code>
            </h2>
          </div>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Close dialog">
            ×
          </button>
        </div>

        <p className="modal-copy">
          Judges test hackathon apps with their own Sarvam API key. Set{" "}
          <code>SARVAM_API_KEY</code> in <code>.env.local</code> (recommended) or paste one below
          for this browser session. It stays in <strong>React memory only</strong> (never saved to
          localStorage, cookies, or logs) and is cleared on refresh.
        </p>

        <label htmlFor="judgeKeyInput" className="input-label">
          Session-only Sarvam API key (optional override)
        </label>
        <div className="key-row">
          <input
            type="password"
            id="judgeKeyInput"
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            placeholder="Paste key for live calls (cleared on refresh)"
            autoComplete="off"
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              const trimmed = draftKey.trim();
              if (!trimmed) {
                onSaveKey("");
                setStatus(
                  isLiveAvailable
                    ? "Cleared session key. Using server SARVAM_API_KEY."
                    : "Cleared session key. Running in 0-credit Demo Sample mode."
                );
                return;
              }
              if (trimmed.length < 8 || /\s/.test(trimmed)) {
                setStatus("Key format looks invalid (too short or contains spaces).");
                return;
              }
              onSaveKey(trimmed);
              setStatus("Session key armed in memory only. Live API calls enabled.");
            }}
          >
            Use for session
          </button>
        </div>

        {status ? (
          <p className="micro-note" role="status" aria-live="polite">
            {status}
          </p>
        ) : null}

        <div className="status-table-wrap">
          <table className="status-table">
            <thead>
              <tr>
                <th>API Route</th>
                <th>Sarvam Model</th>
                <th>Current State</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>POST /api/transcribe</code>
                </td>
                <td>
                  <code>saaras:v4</code> (<code>codemix</code>)
                </td>
                <td>
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Needs key"}
                  </span>
                </td>
              </tr>
              <tr>
                <td>
                  <code>POST /api/unblock</code>
                </td>
                <td>
                  <code>sarvam-prism</code> + <code>sarvam-105b-conversations</code>
                </td>
                <td>
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Sample fallback"}
                  </span>
                </td>
              </tr>
              <tr>
                <td>
                  <code>POST /api/speak</code>
                </td>
                <td>
                  <code>bulbul:v4-flash</code> (<code>mp3</code>)
                </td>
                <td>
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Simulated preview"}
                  </span>
                </td>
              </tr>
              <tr>
                <td>
                  <code>POST /api/translate</code>
                </td>
                <td>
                  <code>mayura:v1</code> (<code>modern-colloquial</code>)
                </td>
                <td>
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Curated samples"}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
