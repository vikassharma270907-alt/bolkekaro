"use client";

import type { SyncMode } from "@/lib/storage";
import type { PresetRecord } from "@/lib/types";

const PRESETS_STORAGE_KEY = "bolkekaro:presets:v1";
const MAX_LOCAL_PRESETS = 30;

export interface PresetsState {
  presets: PresetRecord[];
  syncMode: SyncMode;
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `preset-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function loadLocalPresets(): PresetRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (p): p is PresetRecord =>
          Boolean(p) &&
          typeof p.id === "string" &&
          typeof p.title === "string" &&
          typeof p.excuseText === "string"
      )
      .slice(0, MAX_LOCAL_PRESETS);
  } catch {
    return [];
  }
}

export function saveLocalPresets(presets: PresetRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      PRESETS_STORAGE_KEY,
      JSON.stringify(presets.slice(0, MAX_LOCAL_PRESETS))
    );
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

function mergePresets(remote: PresetRecord[], local: PresetRecord[]): {
  merged: PresetRecord[];
  hasLocalOnly: boolean;
} {
  const seenIds = new Set<string>();
  const seenContent = new Set<string>();
  const merged: PresetRecord[] = [];
  for (const p of remote) {
    seenIds.add(p.id);
    seenContent.add(`${p.title}::${p.excuseText}`);
    merged.push(p);
  }
  let hasLocalOnly = false;
  for (const p of local) {
    if (seenIds.has(p.id) || seenContent.has(`${p.title}::${p.excuseText}`)) continue;
    hasLocalOnly = true;
    merged.push(p);
  }
  return { merged: merged.slice(0, MAX_LOCAL_PRESETS), hasLocalOnly };
}

export async function loadPresetsWithSync(options?: {
  signal?: AbortSignal;
}): Promise<PresetsState> {
  const signal = options?.signal;
  const local = loadLocalPresets();
  try {
    const res = await fetch("/api/presets", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    const data = (await res.json().catch(() => null)) as {
      mode?: string;
      presets?: PresetRecord[];
    } | null;

    if (!res.ok || !data || data.mode !== "postgres") {
      return { presets: local, syncMode: res.ok ? "local" : "offline" };
    }
    if (signal?.aborted) {
      return { presets: [], syncMode: "local" };
    }
    const remote = Array.isArray(data.presets) ? data.presets : [];
    const { merged, hasLocalOnly } = mergePresets(remote, local);
    saveLocalPresets(merged);
    return { presets: merged, syncMode: hasLocalOnly ? "local" : "postgres" };
  } catch {
    return { presets: local, syncMode: "offline" };
  }
}

export async function savePresetWithSync(input: {
  title: string;
  excuseText: string;
  draftNote?: string;
}): Promise<PresetsState & { created: PresetRecord }> {
  const localPreset: PresetRecord = {
    id: generateId(),
    title: input.title.trim().slice(0, 60),
    excuseText: input.excuseText.trim().slice(0, 400),
    draftNote: input.draftNote?.trim().slice(0, 240) || undefined,
    createdAt: new Date().toISOString(),
  };

  const nextLocal = [localPreset, ...loadLocalPresets()].slice(0, MAX_LOCAL_PRESETS);
  saveLocalPresets(nextLocal);

  try {
    const res = await fetch("/api/presets", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: localPreset.title,
        excuseText: localPreset.excuseText,
        draftNote: localPreset.draftNote,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      mode?: string;
      preset?: PresetRecord;
    } | null;

    if (!res.ok || !data || data.mode !== "postgres" || !data.preset) {
      return {
        created: localPreset,
        presets: loadLocalPresets(),
        syncMode: res.ok ? "local" : "offline",
      };
    }

    // Re-read fresh local list so concurrent saves/deletes are never clobbered.
    const latest = loadLocalPresets();
    const stillPresent = latest.some((p) => p.id === localPreset.id);
    if (!stillPresent) {
      // User deleted optimistic preset while POST was in flight; remove server copy too.
      void fetch(`/api/presets?id=${encodeURIComponent(data.preset.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      }).catch(() => {});
      return { created: data.preset, presets: latest, syncMode: "postgres" };
    }

    const synced = latest
      .map((p) => (p.id === localPreset.id ? data.preset! : p))
      .slice(0, MAX_LOCAL_PRESETS);
    saveLocalPresets(synced);
    return { created: data.preset, presets: synced, syncMode: "postgres" };
  } catch {
    return { created: localPreset, presets: loadLocalPresets(), syncMode: "offline" };
  }
}

export async function deletePresetWithSync(presetId: string): Promise<PresetsState> {
  const prevLocal = loadLocalPresets();
  const nextLocal = prevLocal.filter((p) => p.id !== presetId);
  saveLocalPresets(nextLocal);

  try {
    const res = await fetch(`/api/presets?id=${encodeURIComponent(presetId)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    const data = (await res.json().catch(() => null)) as { mode?: string } | null;
    if (!res.ok) {
      // Roll back local list on server delete error so UI matches persisted state.
      saveLocalPresets(prevLocal);
      return { presets: prevLocal, syncMode: "offline" };
    }
    if (!data || data.mode !== "postgres") {
      return { presets: nextLocal, syncMode: "local" };
    }
    return { presets: nextLocal, syncMode: "postgres" };
  } catch {
    saveLocalPresets(prevLocal);
    return { presets: prevLocal, syncMode: "offline" };
  }
}
