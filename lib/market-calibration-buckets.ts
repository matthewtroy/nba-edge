import type { HistoryLeg, Market } from "./types.js";
import { historyLegHit } from "./market-platt-calibration.js";

export const CALIBRATION_BUCKET_EDGES = [
  0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95,
] as const;

export type MarketCalibrationRow = {
  market: string;
  bucket: string;
  lo: number;
  hi: number;
  n: number;
  predictedMid: number;
  actualHitRate: number;
  gapPp: number;
};

const CORE_MARKETS: Market[] = ["pts", "reb", "ast", "3pm"];

function bucketLabel(lo: number, hi: number): string {
  return `${Math.round(lo * 100)}–${Math.round(hi * 100)}%`;
}

export function marketCalibrationTable(
  legs: HistoryLeg[],
  opts?: { since?: string; markets?: string[] }
): MarketCalibrationRow[] {
  const since = opts?.since ?? "2026-11-01";
  const markets = opts?.markets ?? [...CORE_MARKETS];
  const settled = legs.filter((l) => {
    if (l.date < since) return false;
    const y = historyLegHit(l);
    return y != null && l.probability > 0 && l.probability < 1 && l.market;
  });
  const rows: MarketCalibrationRow[] = [];
  for (const market of markets) {
    const marketLegs = settled.filter((l) => l.market === market);
    for (let i = 0; i < CALIBRATION_BUCKET_EDGES.length - 1; i++) {
      const lo = CALIBRATION_BUCKET_EDGES[i]!;
      const hi = CALIBRATION_BUCKET_EDGES[i + 1]!;
      const inBucket = marketLegs.filter(
        (l) => l.probability >= lo && l.probability < hi
      );
      if (!inBucket.length) continue;
      const hits = inBucket.filter((l) => historyLegHit(l) === 1).length;
      const actual = hits / inBucket.length;
      const mid = (lo + hi) / 2;
      rows.push({
        market,
        bucket: bucketLabel(lo, hi),
        lo,
        hi,
        n: inBucket.length,
        predictedMid: mid,
        actualHitRate: actual,
        gapPp: Math.round((actual - mid) * 1000) / 10,
      });
    }
  }
  return rows;
}

export function formatMarketCalibrationMarkdown(rows: MarketCalibrationRow[]): string {
  const lines = [
    "| Market | Bucket | n | Pred mid | Actual | Gap (pp) |",
    "| --- | --- | ---: | ---: | ---: | ---: |",
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.market} | ${r.bucket} | ${r.n} | ${(r.predictedMid * 100).toFixed(0)}% | ${(r.actualHitRate * 100).toFixed(1)}% | ${r.gapPp >= 0 ? "+" : ""}${r.gapPp.toFixed(1)} |`
    );
  }
  return lines.join("\n");
}

export function marketsOverCalibrated(
  rows: MarketCalibrationRow[],
  minGapPp = 10,
  minN = 12
): Set<string> {
  const hot = new Set<string>();
  for (const r of rows) {
    if (r.n < minN) continue;
    if (r.gapPp <= -minGapPp) hot.add(r.market);
  }
  return hot;
}