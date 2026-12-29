import { getIstDayKey } from "./streak";
import type { WinRecord } from "./types";

export interface HeatmapDay {
  dayKey: string;
  label: string;
  count: number;
  level: 0 | 1 | 2 | 3;
}

export interface BreakdownItem {
  label: string;
  count: number;
  pct: number;
}

export interface MomentumInsightsData {
  totalMinutesStarted: number;
  activeDays14: number;
  heatmap14: HeatmapDay[];
  topExcuses: BreakdownItem[];
  languages: BreakdownItem[];
}

function shiftDayKey(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shortDayLabel(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(dt);
}

function toBreakdown(map: Map<string, number>, maxItems = 4): BreakdownItem[] {
  const total = Array.from(map.values()).reduce((sum, n) => sum + n, 0);
  if (total === 0) return [];
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxItems)
    .map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / total) * 100),
    }));
}

export function computeMomentumInsights(
  wins: WinRecord[],
  todayKey: string = getIstDayKey()
): MomentumInsightsData {
  const byDay = new Map<string, number>();
  const byExcuse = new Map<string, number>();
  const byLang = new Map<string, number>();

  for (const w of wins) {
    byDay.set(w.dayKey, (byDay.get(w.dayKey) ?? 0) + 1);
    const excuse = (w.excuseTitle || "Custom excuse").trim();
    byExcuse.set(excuse, (byExcuse.get(excuse) ?? 0) + 1);
    const lang = (w.languageCode || "en-HI").trim();
    byLang.set(lang, (byLang.get(lang) ?? 0) + 1);
  }

  const heatmap14: HeatmapDay[] = [];
  let activeDays14 = 0;
  for (let i = 13; i >= 0; i -= 1) {
    const dayKey = shiftDayKey(todayKey, -i);
    const count = byDay.get(dayKey) ?? 0;
    if (count > 0) activeDays14 += 1;
    const level: 0 | 1 | 2 | 3 = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;
    heatmap14.push({
      dayKey,
      label: shortDayLabel(dayKey),
      count,
      level,
    });
  }

  return {
    totalMinutesStarted: wins.length * 2,
    activeDays14,
    heatmap14,
    topExcuses: toBreakdown(byExcuse, 4),
    languages: toBreakdown(byLang, 4),
  };
}
