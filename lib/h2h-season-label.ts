/** ESPN season end-year for a game date (Oct–Dec → Y+1). */
export function espnSeasonYearForDate(ymd: string): number {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7));
  if (!Number.isFinite(y) || !Number.isFinite(m)) return y;
  return m >= 10 ? y + 1 : y;
}