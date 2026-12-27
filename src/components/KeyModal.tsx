"use client";

import { useEffect, useRef, useState } from "react";

interface KeyModalProps {
  open: boolean;
  isLiveAvailable: boolean;
  byoKey: string;
  onSaveKey: (key: string) => void;
  onClose: () => void;
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4 4l8 8M12 4l-8 8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a20.29 20.29 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a20.32 20.32 0 0 1-2.16 3.19M1 1l22 22"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function KeyModal({ open, isLiveAvailable, byoKey, onSaveKey, onClose }: KeyModalProps) {
  const [draftKey, setDraftKey] = useState(byoKey);
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState("");
  const modalRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraftKey(byoKey);
    if (!open) {
      setShowKey(false);
      setStatus("");
    }
  }, [byoKey, open]);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.setTimeout(() => inputRef.current?.focus(), 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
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
      <div className="modal-card" ref={modalRef}>
        <div className="modal-head">
          <div>
            <p className="eyebrow">Transparency &amp; Judge Setup</p>
            <h2 id="keyModalTitle">Bring your Sarvam API key</h2>
          </div>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Close dialog">
            <CloseIcon />
          </button>
        </div>

        <p className="modal-copy">
          Judges test hackathon apps with their own key. Set <code>SARVAM_API_KEY</code> in{" "}
          <code>.env.local</code> (recommended) or paste one below for this browser session. It
          stays in <strong>React memory only</strong> (never saved to localStorage, cookies, or
          logs) and clears on refresh.
        </p>

        <label htmlFor="judgeKeyInput" className="input-label">
          Session-only Sarvam API key (optional override)
        </label>
        <div className="key-row">
          <div className="key-input-wrap">
            <input
              ref={inputRef}
              type={showKey ? "text" : "password"}
              id="judgeKeyInput"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder="Paste key (session only)"
              autoComplete="off"
            />
            <button
              type="button"
              className="btn-eye"
              onClick={() => setShowKey((prev) => !prev)}
              aria-label={showKey ? "Hide key" : "Show key"}
            >
              <EyeIcon visible={showKey} />
            </button>
          </div>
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

        {byoKey ? (
          <div className="key-armed-bar">
            <span className="badge-ok">Session key armed (memory only)</span>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                onSaveKey("");
                setDraftKey("");
                setStatus(
                  isLiveAvailable
                    ? "Cleared session key. Using server SARVAM_API_KEY."
                    : "Cleared session key. Running in 0-credit Demo Sample mode."
                );
              }}
            >
              Clear key
            </button>
          </div>
        ) : null}

        {status ? (
          <p className="micro-note" role="status" aria-live="polite">
            {status}
          </p>
        ) : null}

        <div className="status-table-wrap">
          <table className="status-table">
            <thead>
              <tr>
                <th className="col-route">API Route</th>
                <th>Sarvam Model</th>
                <th>Current State</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="col-route" data-label="API Route">
                  <code>POST /api/transcribe</code>
                </td>
                <td data-label="Sarvam Model">
                  <span className="model-cell">
                    <code>saaras:v4</code> <span className="model-note">(codemix)</span>
                  </span>
                </td>
                <td data-label="Current State">
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Needs key"}
                  </span>
                </td>
              </tr>
              <tr>
                <td className="col-route" data-label="API Route">
                  <code>POST /api/unblock</code>
                </td>
                <td data-label="Sarvam Model">
                  <span className="model-cell model-pair">
                    <code>sarvam-prism</code>
                    <span className="model-sep"> + </span>
                    <code className="model-nowrap">sarvam-105b-conversations</code>
                  </span>
                </td>
                <td data-label="Current State">
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Sample fallback"}
                  </span>
                </td>
              </tr>
              <tr>
                <td className="col-route" data-label="API Route">
                  <code>POST /api/speak</code>
                </td>
                <td data-label="Sarvam Model">
                  <span className="model-cell">
                    <code>bulbul:v4-flash</code> <span className="model-note">(mp3)</span>
                  </span>
                </td>
                <td data-label="Current State">
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Simulated preview"}
                  </span>
                </td>
              </tr>
              <tr>
                <td className="col-route" data-label="API Route">
                  <code>POST /api/translate</code>
                </td>
                <td data-label="Sarvam Model">
                  <span className="model-cell">
                    <code>mayura:v1</code> <span className="model-note">(modern-colloquial)</span>
                  </span>
                </td>
                <td data-label="Current State">
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Curated samples"}
                  </span>
                </td>
              </tr>
              <tr>
                <td className="col-route" data-label="API Route">
                  <code>POST /api/dictate</code>
                </td>
                <td data-label="Sarvam Model">
                  <span className="model-cell">
                    <code>dictate-v1-2026-11-05</code> <span className="model-note">(clean)</span>
                  </span>
                </td>
                <td data-label="Current State">
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Needs key"}
                  </span>
                </td>
              </tr>
              <tr>
                <td className="col-route" data-label="API Route">
                  <code>POST /api/similar</code>
                </td>
                <td data-label="Sarvam Model">
                  <span className="model-cell">
                    <code>embeddinggemma-2</code> <span className="model-note">(Token Factory)</span>
                  </span>
                </td>
                <td data-label="Current State">
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Offline preview"}
                  </span>
                </td>
              </tr>
              <tr>
                <td className="col-route" data-label="API Route">
                  <code>POST /api/doc-parse</code>
                </td>
                <td data-label="Sarvam Model">
                  <span className="model-cell">
                    <code>sarvam-vision-v1</code> <span className="model-note">(Document AI)</span>
                  </span>
                </td>
                <td data-label="Current State">
                  <span className={isLiveAvailable || byoKey ? "badge-ok" : "badge-mock"}>
                    {isLiveAvailable || byoKey ? "Live ready" : "Needs key"}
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
