import type { PickLeg } from "./types.js";

export const DEFAULT_MIN_EDGE_FAIR = 1.08;

export function fairAndTakeFromProbability(
  p: number,
  minEdge = DEFAULT_MIN_EDGE_FAIR
): { fair: number; takeAt: number } {
  const clamped = Math.max(0.001, Math.min(0.999, p));
  const fair = Math.round((1 / clamped) * 100) / 100;
  const takeAt = Math.round(fair * minEdge * 100) / 100;
  return { fair, takeAt };
}

export function syncLegFairTakeAt(leg: PickLeg, minEdge = DEFAULT_MIN_EDGE_FAIR): void {
  const { fair, takeAt } = fairAndTakeFromProbability(leg.probability, minEdge);
  leg.fairPrice = fair;
  leg.takeAt = takeAt;
}

export function syncFairTakeAtForPicks(picks: PickLeg[], minEdge = DEFAULT_MIN_EDGE_FAIR): void {
  for (const leg of picks) syncLegFairTakeAt(leg, minEdge);
}