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
        <article className="pipe-card" data-state="done">
          <div className="pipe-meta">
            <span className="pipe-index">01</span>
            <div>
              <h2>Speech to code-mixed text</h2>
              <p className="pipe-model">
                <code>saaras:v4</code> · mode: <code>codemix</code>{" "}
                <span className={badgeClass}>{sourceLabel}</span>
              </p>
            </div>
            <span className="pipe-status">Ready</span>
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

        <article className="pipe-card" data-state="done">
          <div className="pipe-meta">
            <span className="pipe-index">02</span>
            <div>
              <h2>Procrastination triage &amp; routing</h2>
              <p className="pipe-model">
                <code>sarvam-prism</code> · <code>POST /v2/systemone</code>{" "}
                <span className={badgeClass}>{sourceLabel}</span>
              </p>
            </div>
            <span className="pipe-status">Scored</span>
          </div>
          <div className="pipe-body">
            <div className="prism-grid">
              <div>
                <p className="mini-label">
                  Action route (<code>choice</code> · {payload.shouldDoNowPct}% act now)
                </p>
                <div className="bar-list">
                  {payload.prismRoutes.map((route) => (
                    <div key={route.label} className="bar-row">
                      <span>{route.label}</span>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${route.pct}%` }} />
                      </div>
                      <span className="bar-pct">{route.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="score-tile">
                <p className="mini-label">
                  Friction drop (<code>score</code>)
                </p>
                <p className="score-big">
                  <span>{payload.frictionBefore}</span>
                  <span className="score-arrow" aria-hidden="true">
                    →
                  </span>
                  <span className="score-good">{payload.frictionAfter}</span>
                  <span className="score-denom">/10</span>
                </p>
                <p className="score-note">{payload.prismSummary}</p>
              </div>
            </div>
          </div>
        </article>

        <article className="pipe-card" data-state="done">
          <div className="pipe-meta">
            <span className="pipe-index">03</span>
            <div>
              <h2>One 2-minute step + ready draft</h2>
              <p className="pipe-model">
                <code>sarvam-105b-conversations</code>{" "}
                <span className={badgeClass}>{sourceLabel}</span>
              </p>
            </div>
            <span className="pipe-status">Ready</span>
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
