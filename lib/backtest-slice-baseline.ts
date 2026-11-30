import { priceBucketLabel, type PriceBucketRow } from "./backtest-placebo.js";

export type SlicePriceMix = Record<string, number>;

export function priceBaselineRoiMap(rows: PriceBucketRow[]): Map<string, number> {
  return new Map(rows.map((r) => [r.bucket, r.roi]));
}

/** Weighted market baseline ROI from a slice's price-bucket leg counts. */
export function weightedPriceBaselineRoi(
  countsByPriceBucket: Map<string, number>,
  priceBaselines: Map<string, number>
): number {
  let legs = 0;
  let weighted = 0;
  for (const [bucket, n] of countsByPriceBucket) {
    if (!n) continue;
    const base = priceBaselines.get(bucket);
    if (base == null) continue;
    legs += n;
    weighted += n * base;
  }
  return legs ? weighted / legs : 0;
}

export function bumpPriceBucketCount(
  acc: SlicePriceMix,
  price: number | undefined
): void {
  if (!price || price <= 1) return;
  const b = priceBucketLabel(price);
  acc[b] = (acc[b] ?? 0) + 1;
}