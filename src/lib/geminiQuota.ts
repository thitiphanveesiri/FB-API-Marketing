const dailyFallback = new Map<string, number>();
const minuteFallback = new Map<string, number[]>();

export function positiveLimit(value: string | undefined, fallback: number, ceiling: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, ceiling) : fallback;
}

/** Process-local fallback for development/Sheets mode. Production with DATABASE_URL uses db.ts atomic reservation. */
export function reserveFallbackGeminiSlot(userId: string, now = Date.now(), dailyLimit = 10, perMinuteLimit = 5): boolean {
  const day = new Date(now).toISOString().slice(0, 10);
  const dailyKey = day;
  const todayCount = dailyFallback.get(dailyKey) ?? 0;
  if (todayCount >= dailyLimit) return false;

  const minuteKey = `${day}:${userId}`;
  const recent = (minuteFallback.get(minuteKey) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= perMinuteLimit) return false;

  dailyFallback.set(dailyKey, todayCount + 1);
  minuteFallback.set(minuteKey, [...recent, now]);
  return true;
}

export function resetFallbackGeminiQuotaForTests(): void {
  dailyFallback.clear();
  minuteFallback.clear();
}
