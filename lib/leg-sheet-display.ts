/** Edge vs fair as a percentage (price / fair − 1) × 100. */
export function legSheetEdgeVsFairPercent(price: number, fairPrice: number): number {
  if (fairPrice <= 0) return 0;
  return ((price / fairPrice - 1) * 100);
}

export function formatLegSheetEdgePct(pct: number): string {
  const rounded = Math.round(pct * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}%`;
}

export function legSheetLastTenSummary(
  ticks: ("hit" | "miss" | "na")[],
  values?: (number | null)[]
): { hits: number; total: number; avg: number | null } {
  const shown = ticks.slice(0, 10);
  const hits = shown.filter((t) => t === "hit").length;
  const counted = shown.filter((t) => t !== "na").length;
  const total = counted > 0 ? counted : shown.length;
  const nums = (values ?? []).slice(0, shown.length).filter((v): v is number => v != null);
  const avg = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
  return { hits, total, avg };
}

export function formatLegSheetLastTenSummary(summary: {
  hits: number;
  total: number;
  avg: number | null;
}): string {
  const hitPart = `Hit ${summary.hits}/${summary.total}`;
  if (summary.avg == null) return hitPart;
  const avgStr = summary.avg % 1 === 0 ? String(summary.avg) : summary.avg.toFixed(1);
  return `${hitPart} · avg ${avgStr}`;
}