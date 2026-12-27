"use client";

import type { ActionPayload } from "@/lib/types";

interface PipelineTraceProps {
  payload: ActionPayload;
  onBack: () => void;
  onContinue: () => void;
}

export function PipelineTrace({ payload, onBack, onContinue }: PipelineTraceProps) {
  const localized = payload.translations["en-HI"];
  const sourceLabel =
    payload.source === "live"
      ? "Live Sarvam"
      : payload.source === "cache"
        ? "Cached (0 credit)"
        : "Demo Sample";
  const badgeClass = payload.source === "sample" ? "sample-tag" : "live-tag";
  const maxPct = Math.max(...payload.prismRoutes.map((r) => r.pct));
  const frictionDelta = payload.frictionBefore - payload.frictionAfter;

  return (
    <section aria-labelledby="pipelineHeading">
      <div className="screen-header">
        <div>
          <p className="eyebrow">Step 2 · Pipeline Trace</p>
          <h1 id="pipelineHeading">Turning excuse into action</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={onContinue}>
          Skip to action →
        </button>
      </div>

      <div className="pipeline-stack">
        <article className="pipe-card" data-state="done" style={{ animationDelay: "0ms" }}>
          <div className="pipe-meta">
            <span className="pipe-index">01</span>
            <div className="pipe-meta-text">
              <h2>Speech to code-mixed text</h2>
              <p className="pipe-model">
                <code>saaras:v4</code> · mode: <code>codemix</code>
              </p>
            </div>
            <div className="pipe-badges">
              <span className={badgeClass}>{sourceLabel}</span>
              <span className="pipe-status">Ready</span>
            </div>
          </div>
          <div className="pipe-body">
            <p className="transcript-box">&ldquo;{payload.transcript}&rdquo;</p>
            <div className="chip-row">
              {payload.keyterms.map((term) => (
                <span key={term} className="chip">
                  {term}
                </span>
              ))}
            </div>
          </div>
        </article>

        <article className="pipe-card" data-state="done" style={{ animationDelay: "90ms" }}>
          <div className="pipe-meta">
            <span className="pipe-index">02</span>
            <div className="pipe-meta-text">
              <h2>Procrastination triage &amp; routing</h2>
              <p className="pipe-model">
                <code>sarvam-prism</code> · <code>POST /v2/systemone</code>
              </p>
            </div>
            <div className="pipe-badges">
              <span className={badgeClass}>{sourceLabel}</span>
              <span className="pipe-status">Scored</span>
            </div>
          </div>
          <div className="pipe-body">
            <div className="prism-grid">
              <div>
                <p className="mini-label">
                  Action route (<code>choice</code> · {payload.shouldDoNowPct}% act now)
                </p>
                <div className="bar-list">
                  {payload.prismRoutes.map((route, idx) => {
                    const isWinner = route.pct === maxPct && idx === 0;
                    return (
                      <div key={route.label} className={`bar-row${isWinner ? " winner" : ""}`}>
                        <span>{route.label}</span>
                        <div className="bar-track">
                          <div
                            className={`bar-fill${isWinner ? "" : " secondary"}`}
                            style={{ width: `${route.pct}%` }}
                          />
                        </div>
                        <span className="bar-pct">{route.pct}%</span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="score-tile">
                <p className="mini-label">
                  Friction drop (<code>score</code>)
                </p>
                <p className="score-row">
                  <span className="score-before">{payload.frictionBefore}</span>
                  <span className="score-arrow" aria-hidden="true">
                    →
                  </span>
                  <span className="score-good">
                    {payload.frictionAfter}
                    <span className="score-denom">/10</span>
                  </span>
                  {frictionDelta > 0 ? (
                    <span className="delta-chip">−{frictionDelta} pts</span>
                  ) : null}
                </p>
                <p className="score-note">{payload.prismSummary}</p>
              </div>
            </div>
          </div>
        </article>

        <article className="pipe-card" data-state="done" style={{ animationDelay: "180ms" }}>
          <div className="pipe-meta">
            <span className="pipe-index">03</span>
            <div className="pipe-meta-text">
              <h2>One 2-minute step + ready draft</h2>
              <p className="pipe-model">
                <code>sarvam-105b-conversations</code>
              </p>
            </div>
            <div className="pipe-badges">
              <span className={badgeClass}>{sourceLabel}</span>
              <span className="pipe-status">Ready</span>
            </div>
          </div>
          <div className="pipe-body">
            <p className="preview-step-label">First micro-step</p>
            <p className="preview-step-text">{localized.step}</p>
          </div>
        </article>
      </div>

      <div className="action-bar">
        <button type="button" className="btn-ghost" onClick={onBack}>
          ← Change note
        </button>
        <button type="button" className="btn-primary" onClick={onContinue}>
          See my 2-minute step →
        </button>
      </div>
    </section>
  );
}
