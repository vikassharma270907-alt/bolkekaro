export function getIstDayKey(date: Date = new Date()): string {
  // en-CA yields YYYY-MM-DD reliably in Node and modern browsers.
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function shiftDayKey(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Counts consecutive completed days ending today (or yesterday, so a streak
 * stays alive until midnight IST before today's win is logged).
 */
export function computeStreakDays(
  dayKeys: string[],
  todayKey: string = getIstDayKey()
): number {
  const uniqueDays = new Set(dayKeys.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)));
  if (uniqueDays.size === 0) return 0;

  let cursor = uniqueDays.has(todayKey) ? todayKey : shiftDayKey(todayKey, -1);
  if (!uniqueDays.has(cursor)) return 0;

  let streak = 0;
  while (uniqueDays.has(cursor)) {
    streak += 1;
    cursor = shiftDayKey(cursor, -1);
    if (streak > 3650) break;
  }
  return streak;
}
