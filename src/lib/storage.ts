"use client";

import { computeStreakDays, getIstDayKey } from "@/lib/streak";
import type { WinRecord } from "@/lib/types";

const CLIENT_ID_STORAGE_KEY = "bolkekaro:clientId:v1";
const WINS_STORAGE_KEY = "bolkekaro:wins:v1";
const MAX_LOCAL_WINS = 50;

export type SyncMode = "postgres" | "local" | "offline";

export interface WinsState {
  wins: WinRecord[];
  totalWins: number;
  streakDays: number;
  syncMode: SyncMode;
}

function generateClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function getOrCreateClientId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY)?.trim();
    if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) {
      return existing;
    }
    const created = generateClientId();
    window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return generateClientId();
  }
}

export function loadLocalWins(): WinRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is WinRecord =>
          Boolean(item) &&
          typeof item.id === "string" &&
          typeof item.cardKey === "string" &&
          typeof item.excuseTitle === "string" &&
          typeof item.microStep === "string" &&
          typeof item.dayKey === "string" &&
          typeof item.completedAt === "string"
      )
      .slice(0, MAX_LOCAL_WINS);
  } catch {
    return [];
  }
}

export function saveLocalWins(wins: WinRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(WINS_STORAGE_KEY, JSON.stringify(wins.slice(0, MAX_LOCAL_WINS)));
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

export function summarizeWins(wins: WinRecord[]): { totalWins: number; streakDays: number } {
  return {
    totalWins: wins.length,
    streakDays: computeStreakDays(wins.map((w) => w.dayKey)),
  };
}

function mergeWinLists(primary: WinRecord[], secondary: WinRecord[]): WinRecord[] {
  const seen = new Set<string>();
  const merged: WinRecord[] = [];
  for (const w of [...primary, ...secondary]) {
    const dedupeKey = `${w.cardKey}::${w.dayKey}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    merged.push(w);
  }
  merged.sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt));
  return merged.slice(0, MAX_LOCAL_WINS);
}

export async function loadWinsWithSync(
  clientId: string,
  options?: { signal?: AbortSignal }
): Promise<WinsState> {
  const signal = options?.signal;
  const localWins = loadLocalWins();
  const localSummary = summarizeWins(localWins);

  if (!clientId) {
    return {
      wins: localWins,
      totalWins: localSummary.totalWins,
      streakDays: localSummary.streakDays,
      syncMode: "local",
    };
  }

  try {
    const res = await fetch("/api/wins", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    const data = (await res.json().catch(() => null)) as {
      mode?: string;
      wins?: WinRecord[];
      totalWins?: number;
      streakDays?: number;
    } | null;

    if (!res.ok || !data || data.mode !== "postgres") {
      return {
        wins: localWins,
        totalWins: localSummary.totalWins,
        streakDays: localSummary.streakDays,
        syncMode: res.ok ? "local" : "offline",
      };
    }

    if (signal?.aborted) {
      return {
        wins: [],
        totalWins: 0,
        streakDays: 0,
        syncMode: "local",
      };
    }

    const remoteWins = Array.isArray(data.wins) ? data.wins : [];
    const merged = mergeWinLists(remoteWins, localWins);
    saveLocalWins(merged);

    return {
      wins: merged,
      totalWins: Math.max(merged.length, Number(data.totalWins ?? 0)),
      streakDays: Math.max(
        computeStreakDays(merged.map((w) => w.dayKey)),
        Number(data.streakDays ?? 0)
      ),
      syncMode: "postgres",
    };
  } catch {
    return {
      wins: localWins,
      totalWins: localSummary.totalWins,
      streakDays: localSummary.streakDays,
      syncMode: "offline",
    };
  }
}

export async function persistWinWithSync(
  clientId: string,
  input: {
    cardKey: string;
    excuseTitle: string;
    microStep: string;
    languageCode: string;
    source: "live" | "sample" | "cache";
  }
): Promise<WinsState & { created: WinRecord; duplicate?: boolean }> {
  const now = new Date();
  const dayKey = getIstDayKey(now);
  const localWin: WinRecord = {
    id: generateClientId(),
    cardKey: input.cardKey.slice(0, 240),
    excuseTitle: input.excuseTitle.slice(0, 120),
    microStep: input.microStep.slice(0, 280),
    languageCode: input.languageCode,
    source: input.source,
    dayKey,
    completedAt: now.toISOString(),
  };

  const currentLocal = loadLocalWins();
  const nextLocal = mergeWinLists([localWin], currentLocal);
  saveLocalWins(nextLocal);
  const localSummary = summarizeWins(nextLocal);

  if (!clientId) {
    return {
      created: localWin,
      wins: nextLocal,
      totalWins: localSummary.totalWins,
      streakDays: localSummary.streakDays,
      syncMode: "local",
    };
  }

  try {
    const res = await fetch("/api/wins", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        cardKey: localWin.cardKey,
        excuseTitle: localWin.excuseTitle,
        microStep: localWin.microStep,
        languageCode: localWin.languageCode,
        source: localWin.source,
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      mode?: string;
      win?: WinRecord;
      totalWins?: number;
      streakDays?: number;
      duplicate?: boolean;
    } | null;

    if (!res.ok || !data || data.mode !== "postgres") {
      return {
        created: localWin,
        wins: nextLocal,
        totalWins: localSummary.totalWins,
        streakDays: localSummary.streakDays,
        syncMode: res.ok ? "local" : "offline",
      };
    }

    const authoritative = data.win ?? localWin;
    const synced = mergeWinLists([authoritative], currentLocal);
    saveLocalWins(synced);

    return {
      created: authoritative,
      duplicate: Boolean(data.duplicate),
      wins: synced,
      totalWins: Math.max(synced.length, Number(data.totalWins ?? 0)),
      streakDays: Math.max(
        computeStreakDays(synced.map((w) => w.dayKey)),
        Number(data.streakDays ?? 0)
      ),
      syncMode: "postgres",
    };
  } catch {
    return {
      created: localWin,
      wins: nextLocal,
      totalWins: localSummary.totalWins,
      streakDays: localSummary.streakDays,
      syncMode: "offline",
    };
  }
}
