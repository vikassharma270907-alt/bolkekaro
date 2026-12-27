"use client";

import { useEffect, useRef, useState } from "react";
import { ActionCard } from "@/components/ActionCard";
import { ExcuseInput } from "@/components/ExcuseInput";
import { KeyModal } from "@/components/KeyModal";
import { PipelineTrace } from "@/components/PipelineTrace";
import { DEMO_SAMPLES } from "@/lib/fixtures";
import type { ActionPayload } from "@/lib/types";

type Screen = "capture" | "pipeline" | "action";

function getActionCardKey(payload: ActionPayload): string {
  return `${payload.id}::${payload.source}::${payload.input}`;
}

function StepCheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M2.5 6.2L4.9 8.6L9.5 3.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BolKeKaroApp() {
  const [screen, setScreen] = useState<Screen>("capture");
  const [selectedSampleId, setSelectedSampleId] = useState<string>(DEMO_SAMPLES[0].id);
  const [customText, setCustomText] = useState("");
  const [activePayload, setActivePayload] = useState<ActionPayload>(DEMO_SAMPLES[0]);
  const [unlocked, setUnlocked] = useState(false);

  const [streak, setStreak] = useState(0);
  const [completedCardKeys, setCompletedCardKeys] = useState<string[]>([]);
  const [isServerKeyConfigured, setIsServerKeyConfigured] = useState(false);
  const [byoKey, setByoKey] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const keyTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { liveConfigured?: boolean } | null) => {
        if (data?.liveConfigured) setIsServerKeyConfigured(true);
      })
      .catch(() => {
        // Stay honestly in sample mode if status check fails
      });
  }, []);

  const isLiveMode = isServerKeyConfigured || byoKey.length > 0;
  const activeCardKey = getActionCardKey(activePayload);
  const isActiveCardCompleted = completedCardKeys.includes(activeCardKey);

  function handleCompleteWin() {
    if (isActiveCardCompleted) return;
    setCompletedCardKeys((prev) =>
      prev.includes(activeCardKey) ? prev : [...prev, activeCardKey]
    );
    setStreak((prev) => prev + 1);
  }

  async function handleSubmit(detectedLang?: string) {
    setErrorMessage("");
    setLoading(true);
    try {
      const trimmed = customText.trim();
      const body =
        trimmed.length > 0 ? { excuse: trimmed, detectedLang } : { sampleId: selectedSampleId };
      const headers: HeadersInit = {
        "Content-Type": "application/json",
        ...(byoKey ? { "x-sarvam-key": byoKey } : {}),
      };
      const res = await fetch("/api/unblock", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as Partial<ActionPayload> & { error?: string };
      if (!res.ok || !data.translations?.["en-HI"]) {
        setErrorMessage(
          data.error || "Could not break down that excuse. Try again or pick a sample."
        );
        return;
      }
      setActivePayload(data as ActionPayload);
      setUnlocked(true);
      setScreen("pipeline");
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch {
      setErrorMessage("Network error calling /api/unblock. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleCloseModal() {
    setModalOpen(false);
    window.setTimeout(() => keyTriggerRef.current?.focus(), 0);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button
          type="button"
          className="brand"
          onClick={() => setScreen("capture")}
          aria-label="BolKeKaro home"
        >
          <span className="brand-mark" aria-hidden="true">
            BK
          </span>
          <span className="brand-text">
            <strong>BolKeKaro</strong>
            <small>Resolution 05 · Stop Procrastinating</small>
          </span>
        </button>

        <div className="topbar-actions">
          <span className="streak-pill" title="Completed 2-minute wins in this session">
            <span className="dot" aria-hidden="true" />
            <span>{streak}</span> done
          </span>
          <span className={`mode-badge ${isLiveMode ? "live" : "sample"}`}>
            {isLiveMode ? "Live API ready" : "Demo Sample mode"}
          </span>
          <button
            ref={keyTriggerRef}
            type="button"
            className="btn-ghost"
            onClick={() => setModalOpen(true)}
            aria-haspopup="dialog"
          >
            Judge BYO Key
          </button>
        </div>
      </header>

      <nav className="stepper" aria-label="BolKeKaro steps">
        <button
          type="button"
          className={`step${screen === "capture" ? " active" : " done"}`}
          aria-current={screen === "capture" ? "step" : undefined}
          onClick={() => setScreen("capture")}
        >
          <span className="step-num">{screen === "capture" ? "1" : <StepCheckIcon />}</span>
          <span>Capture</span>
        </button>
        <span
          className={`step-line${screen !== "capture" ? " done" : ""}`}
          aria-hidden="true"
        />
        <button
          type="button"
          className={`step${screen === "pipeline" ? " active" : screen === "action" ? " done" : ""}`}
          aria-current={screen === "pipeline" ? "step" : undefined}
          disabled={!unlocked}
          onClick={() => setScreen("pipeline")}
        >
          <span className="step-num">{screen === "action" ? <StepCheckIcon /> : "2"}</span>
          <span>
            <span className="step-label-full">Sarvam pipeline</span>
            <span className="step-label-short">Pipeline</span>
          </span>
        </button>
        <span
          className={`step-line${screen === "action" ? " done" : ""}`}
          aria-hidden="true"
        />
        <button
          type="button"
          className={`step${screen === "action" ? " active" : ""}`}
          aria-current={screen === "action" ? "step" : undefined}
          disabled={!unlocked}
          onClick={() => setScreen("action")}
        >
          <span className="step-num">3</span>
          <span>
            <span className="step-label-full">2-min action</span>
            <span className="step-label-short">Action</span>
          </span>
        </button>
      </nav>

      <main className="stage">
        {screen === "capture" ? (
          <ExcuseInput
            selectedSampleId={selectedSampleId}
            customText={customText}
            isLiveAvailable={isServerKeyConfigured}
            byoKey={byoKey}
            loading={loading}
            errorMessage={errorMessage}
            onSelectSample={(id) => {
              setSelectedSampleId(id);
              setCustomText("");
              setErrorMessage("");
            }}
            onChangeCustomText={(val) => {
              setCustomText(val);
              setErrorMessage("");
            }}
            onSubmit={(lang) => void handleSubmit(lang)}
          />
        ) : screen === "pipeline" ? (
          <PipelineTrace
            payload={activePayload}
            onBack={() => setScreen("capture")}
            onContinue={() => {
              setScreen("action");
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
          />
        ) : (
          <ActionCard
            payload={activePayload}
            isLiveAvailable={isServerKeyConfigured}
            byoKey={byoKey}
            streak={streak}
            isCompleted={isActiveCardCompleted}
            onCompleteWin={handleCompleteWin}
            onAnotherNote={() => setScreen("capture")}
          />
        )}
      </main>

      <footer className="footer">
        <span>BolKeKaro · Next.js App Router · Sarvam Year-End Hackathon 2026</span>
        <button type="button" className="link-btn" onClick={() => setModalOpen(true)}>
          Inspect Sample vs Live &amp; Judge Key
        </button>
      </footer>

      <KeyModal
        open={modalOpen}
        isLiveAvailable={isServerKeyConfigured}
        byoKey={byoKey}
        onSaveKey={setByoKey}
        onClose={handleCloseModal}
      />
    </div>
  );
}
