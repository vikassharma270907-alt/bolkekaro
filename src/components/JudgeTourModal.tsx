"use client";

import { useEffect, useRef } from "react";

interface JudgeTourModalProps {
  open: boolean;
  isLiveAvailable: boolean;
  isDbConfigured: boolean;
  oauthConfigured: boolean;
  onSelectSampleAndClose: () => void;
  onOpenKeyModal: () => void;
  onClose: () => void;
}

const PRODUCTS = [
  { name: "Saaras STT", route: "/api/transcribe", model: "saaras:v4", auth: "api-subscription-key" },
  { name: "Dictate", route: "/api/dictate", model: "dictate-v1-2026-11-05", auth: "api-subscription-key" },
  { name: "Document AI", route: "/api/doc-parse", model: "sarvam-vision-v1", auth: "api-subscription-key" },
  { name: "Token Factory", route: "/api/similar", model: "embeddinggemma-2", auth: "api-subscription-key" },
  { name: "Sarvam Prism", route: "/api/unblock", model: "sarvam-prism", auth: "api-subscription-key" },
  { name: "Sarvam 105B", route: "/api/unblock + /api/shrink", model: "sarvam-105b-conversations", auth: "api-subscription-key" },
  { name: "Bulbul TTS", route: "/api/speak", model: "bulbul:v4-flash", auth: "api-subscription-key" },
  { name: "Mayura Translate", route: "/api/translate", model: "mayura:v1", auth: "api-subscription-key" },
  { name: "Content Studio", route: "/api/content-studio", model: "dubbing + voice clone", auth: "api-subscription-key" },
  { name: "Voice Agents", route: "/api/voice-agents", model: "deploy / outbounds / analytics", auth: "X-API-Key" },
  { name: "Cowork / Managed Agents", route: "/api/cowork", model: "chat.sarvamclaw.sarvam.ai", auth: "Bearer + X-Panja-Origin" },
] as const;

export function JudgeTourModal({
  open,
  isLiveAvailable,
  isDbConfigured,
  oauthConfigured,
  onSelectSampleAndClose,
  onOpenKeyModal,
  onClose,
}: JudgeTourModalProps) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCloseRef.current();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="judgeTourHeading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card judge-tour-modal">
        <div className="modal-head">
          <div>
            <p className="eyebrow">Judge Tour · 11 / 11 Sarvam Products</p>
            <h2 id="judgeTourHeading">How to test BolKeKaro in 60 seconds</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="btn-close"
            onClick={onClose}
            aria-label="Close Judge Tour"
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

        <div className="tour-status-row">
          <span className={isLiveAvailable ? "badge-ok" : "badge-mock"}>
            Sarvam API: {isLiveAvailable ? "Server key ready" : "0-credit Sample mode"}
          </span>
          <span className={isDbConfigured ? "badge-ok" : "badge-mock"}>
            Postgres: {isDbConfigured ? "Connected" : "localStorage fallback"}
          </span>
          <span className={oauthConfigured ? "badge-ok" : "badge-mock"}>
            Google OAuth: {oauthConfigured ? "Configured" : "Setup pending"}
          </span>
        </div>

        <ol className="tour-steps">
          <li>
            <strong>Step 1 (Capture):</strong> Run a 0-credit sample, save your own preset, scan a
            PDF/photo, or record audio (with key).
          </li>
          <li>
            <strong>Step 2 (Pipeline):</strong> Inspect calibrated <code>sarvam-prism</code> triage
            feeding <code>sarvam-105b-conversations</code>.
          </li>
          <li>
            <strong>Step 3 (Action + Hub):</strong> Try the 2-min timer, <strong>Focus Mode</strong>,
            <strong>Shrink to 30s</strong> check-in, PNG <strong>Win Card</strong>,{" "}
            <strong>Send on WhatsApp</strong>, and the <strong>Accountability Hub</strong>.
          </li>
        </ol>

        <div className="shortcut-bar" aria-label="Keyboard shortcuts on Step 3">
          <span className="shortcut-chip">
            <kbd>Space</kbd> Timer
          </span>
          <span className="shortcut-chip">
            <kbd>F</kbd> Focus Mode
          </span>
          <span className="shortcut-chip">
            <kbd>D</kbd> Mark done
          </span>
          <span className="shortcut-chip">
            <kbd>Esc</kbd> Close modal
          </span>
        </div>

        <div className="status-table-wrap tour-table-scroll">
          <table className="status-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Route</th>
                <th>Auth</th>
              </tr>
            </thead>
            <tbody>
              {PRODUCTS.map((p) => (
                <tr key={p.name}>
                  <td data-label="Product">
                    <strong>{p.name}</strong>
                  </td>
                  <td data-label="Route">
                    <code>{p.route}</code>
                  </td>
                  <td data-label="Auth">
                    <code>{p.auth}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="tour-actions">
          <button type="button" className="btn-primary" onClick={onSelectSampleAndClose}>
            Jump to 0-credit demo →
          </button>
          <button
            type="button"
            className="btn-tonal"
            onClick={() => {
              onClose();
              onOpenKeyModal();
            }}
          >
            Paste BYO Sarvam Key
          </button>
        </div>
      </div>
    </div>
  );
}
