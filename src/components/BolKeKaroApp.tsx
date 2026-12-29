"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionCard, type CompleteWinOutcome } from "@/components/ActionCard";
import { useClerkEnabled } from "@/components/AppAuthProvider";
import { AuthHeaderControls } from "@/components/AuthHeaderControls";
import { ExcuseInput } from "@/components/ExcuseInput";
import { JudgeTourModal } from "@/components/JudgeTourModal";
import { KeyModal } from "@/components/KeyModal";
import { PipelineTrace } from "@/components/PipelineTrace";
import { StreakHistoryDrawer } from "@/components/StreakHistoryDrawer";
import { DEMO_SAMPLES } from "@/lib/fixtures";
import { deletePresetWithSync, loadPresetsWithSync, savePresetWithSync } from "@/lib/presets";
import {
  getOrCreateClientId,
  loadWinsWithSync,
  persistWinWithSync,
  type SyncMode,
} from "@/lib/storage";
import { getIstDayKey } from "@/lib/streak";
import type { ActionPayload, AuthUser, PresetRecord, SupportedLangCode, WinRecord } from "@/lib/types";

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
  const clerkEnabled = useClerkEnabled();
  const [screen, setScreen] = useState<Screen>("capture");
  const [selectedSampleId, setSelectedSampleId] = useState<string>(DEMO_SAMPLES[0].id);
  const [customText, setCustomText] = useState("");
  const [activePayload, setActivePayload] = useState<ActionPayload>(DEMO_SAMPLES[0]);
  const [unlocked, setUnlocked] = useState(false);

  const [clientId, setClientId] = useState("");
  const [wins, setWins] = useState<WinRecord[]>([]);
  const [totalWins, setTotalWins] = useState(0);
  const [streakDays, setStreakDays] = useState(0);
  const [syncMode, setSyncMode] = useState<SyncMode>("local");
  const [savingWin, setSavingWin] = useState(false);
  const [todayKey, setTodayKey] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);

  const [presets, setPresets] = useState<PresetRecord[]>([]);
  const [presetsSyncMode, setPresetsSyncMode] = useState<SyncMode>("local");
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);

  const [isServerKeyConfigured, setIsServerKeyConfigured] = useState(false);
  const [isDbConfigured, setIsDbConfigured] = useState(false);
  const [byoKey, setByoKey] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const keyTriggerRef = useRef<HTMLButtonElement | null>(null);
  const historyTriggerRef = useRef<HTMLButtonElement | null>(null);
  const tourTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let syncGen = 0;
    let activeController: AbortController | null = null;

    function startAccountSync(resetFirst: boolean) {
      syncGen += 1;
      const gen = syncGen;
      if (activeController) activeController.abort();
      const controller = new AbortController();
      activeController = controller;

      const freshId = getOrCreateClientId();
      setClientId(freshId);
      if (resetFirst) {
        setWins([]);
        setTotalWins(0);
        setStreakDays(0);
        setPresets([]);
      }

      void loadWinsWithSync(freshId, { signal: controller.signal }).then((state) => {
        if (gen !== syncGen || controller.signal.aborted) return;
        setWins(state.wins);
        setTotalWins(state.totalWins);
        setStreakDays(state.streakDays);
        setSyncMode(state.syncMode);
      });

      void loadPresetsWithSync({ signal: controller.signal }).then((state) => {
        if (gen !== syncGen || controller.signal.aborted) return;
        setPresets(state.presets);
        setPresetsSyncMode(state.syncMode);
      });

      fetch("/api/auth/session", { cache: "no-store", signal: controller.signal })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { oauthConfigured?: boolean; user?: AuthUser | null } | null) => {
          if (gen !== syncGen || controller.signal.aborted) return;
          setOauthConfigured(Boolean(data?.oauthConfigured));
          setAuthUser(data?.user ?? null);
        })
        .catch(() => {
          // Stay cleanly anonymous if session check fails or aborts
        });
    }

    setTodayKey(getIstDayKey());
    startAccountSync(false);

    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            liveConfigured?: boolean;
            databaseConfigured?: boolean;
            oauthConfigured?: boolean;
          } | null
        ) => {
          if (data?.liveConfigured) setIsServerKeyConfigured(true);
          if (data?.databaseConfigured) setIsDbConfigured(true);
          if (data?.oauthConfigured) setOauthConfigured(true);
        }
      )
      .catch(() => {
        // Stay honestly in sample mode if status check fails
      });

    function onAuthChanged() {
      startAccountSync(true);
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        setTodayKey(getIstDayKey());
      }
    }
    window.addEventListener("bolkekaro:auth-changed", onAuthChanged);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      syncGen += 1;
      if (activeController) activeController.abort();
      window.removeEventListener("bolkekaro:auth-changed", onAuthChanged);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  const isLiveMode = isServerKeyConfigured || byoKey.length > 0;
  const activeCardKey = getActionCardKey(activePayload);
  const isActiveCardCompleted =
    todayKey.length > 0 && wins.some((w) => w.cardKey === activeCardKey && w.dayKey === todayKey);

  async function handleCompleteWin(details: {
    microStep: string;
    languageCode: SupportedLangCode;
  }): Promise<CompleteWinOutcome | null> {
    const freshToday = getIstDayKey();
    setTodayKey(freshToday);
    if (savingWin || wins.some((w) => w.cardKey === activeCardKey && w.dayKey === freshToday)) {
      return null;
    }

    const effectiveId = clientId || getOrCreateClientId();
    if (!clientId) setClientId(effectiveId);

    setSavingWin(true);
    try {
      const state = await persistWinWithSync(effectiveId, {
        cardKey: activeCardKey,
        excuseTitle: activePayload.title,
        microStep: details.microStep,
        languageCode: details.languageCode,
        source: activePayload.source,
      });
      setWins(state.wins);
      setTotalWins(state.totalWins);
      setStreakDays(state.streakDays);
      setSyncMode(state.syncMode);
      return {
        saved: true,
        syncMode: state.syncMode,
        totalWins: state.totalWins,
        duplicate: state.duplicate,
      };
    } finally {
      setSavingWin(false);
    }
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

  async function handleSavePreset(input: {
    title: string;
    excuseText: string;
    draftNote?: string;
  }) {
    const next = await savePresetWithSync(input);
    setPresets(next.presets);
    setPresetsSyncMode(next.syncMode);
  }

  async function handleDeletePreset(presetId: string) {
    const next = await deletePresetWithSync(presetId);
    setPresets(next.presets);
    setPresetsSyncMode(next.syncMode);
  }

  const handleCloseTour = useCallback(() => {
    setTourOpen(false);
    window.setTimeout(() => tourTriggerRef.current?.focus(), 0);
  }, []);

  const handleCloseHistory = useCallback(() => {
    setHistoryOpen(false);
    window.setTimeout(() => historyTriggerRef.current?.focus(), 0);
  }, []);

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
          <button
            ref={historyTriggerRef}
            type="button"
            className="streak-pill streak-pill-btn"
            onClick={() => setHistoryOpen(true)}
            title="View streak and completed 2-minute wins"
            aria-haspopup="dialog"
          >
            <span className="dot" aria-hidden="true" />
            <span>{totalWins}</span> done{streakDays > 0 ? ` · ${streakDays}d` : ""}
          </button>
          <span className={`mode-badge ${isLiveMode ? "live" : "sample"}`}>
            {isLiveMode ? "Live API ready" : "Demo Sample mode"}
          </span>
          <button
            ref={tourTriggerRef}
            type="button"
            className="btn-ghost"
            onClick={() => setTourOpen(true)}
            aria-haspopup="dialog"
          >
            Judge Tour
          </button>
          <button
            ref={keyTriggerRef}
            type="button"
            className="btn-ghost"
            onClick={() => setModalOpen(true)}
            aria-haspopup="dialog"
          >
            Judge BYO Key
          </button>
          {clerkEnabled ? (
            <AuthHeaderControls />
          ) : (
            <Link href="/login" className="btn-ghost topbar-login-link">
              {authUser ? authUser.name.split(" ")[0] : "Sign in"}
            </Link>
          )}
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
            presets={presets}
            presetsSyncMode={presetsSyncMode}
            onSavePreset={handleSavePreset}
            onDeletePreset={handleDeletePreset}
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
            streakDays={streakDays}
            totalWins={totalWins}
            syncMode={syncMode}
            isCompleted={isActiveCardCompleted}
            savingWin={savingWin}
            overlayOpen={modalOpen || historyOpen || tourOpen}
            onCompleteWin={handleCompleteWin}
            onOpenKeyModal={() => setModalOpen(true)}
            onAnotherNote={() => setScreen("capture")}
          />
        )}
      </main>

      <footer className="footer">
        <span>
          BolKeKaro · Next.js App Router ·{" "}
          {syncMode === "postgres"
            ? "Postgres synced"
            : isDbConfigured && syncMode === "offline"
              ? "DB unreachable (local backup)"
              : "Local history backup"}{" "}
          · Sarvam Year-End Hackathon 2026
        </span>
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

      <StreakHistoryDrawer
        open={historyOpen}
        wins={wins}
        totalWins={totalWins}
        streakDays={streakDays}
        syncMode={syncMode}
        onClose={handleCloseHistory}
      />

      <JudgeTourModal
        open={tourOpen}
        isLiveAvailable={isLiveMode}
        isDbConfigured={isDbConfigured}
        oauthConfigured={oauthConfigured}
        onSelectSampleAndClose={() => {
          setTourOpen(false);
          setSelectedSampleId(DEMO_SAMPLES[0].id);
          setCustomText("");
          setActivePayload(DEMO_SAMPLES[0]);
          setUnlocked(true);
          setScreen("action");
          window.scrollTo({ top: 0, behavior: "instant" });
        }}
        onOpenKeyModal={() => setModalOpen(true)}
        onClose={handleCloseTour}
      />
    </div>
  );
}
