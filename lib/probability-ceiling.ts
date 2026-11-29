import type { PickLeg } from "./types.js";
import { regressedHitRateAtLine } from "./leg-tier.js";

export const MODEL_CAP_GAP_PP = 0.25;
export const MODEL_CAP_PULLBACK_PP = 0.15;

export function anchorHitRate(leg: PickLeg): number | null {
  const regressed = regressedHitRateAtLine(leg);
  const market = leg.marketProbability;
  if (regressed == null && market == null) return null;
  return Math.max(regressed ?? 0, market ?? 0);
}

/** Pull model p toward history/market when it exceeds anchor by >25pp. */
export function capModelProbability(modelP: number, leg: PickLeg): {
  probability: number;
  capped: boolean;
} {
  const anchor = anchorHitRate(leg);
  if (anchor == null || anchor <= 0.05) {
    return { probability: modelP, capped: false };
  }
  if (modelP <= anchor + MODEL_CAP_GAP_PP + 1e-9) {
    return { probability: modelP, capped: false };
  }
  const capped = Math.min(0.95, anchor + MODEL_CAP_PULLBACK_PP);
  return { probability: capped, capped: true };
}