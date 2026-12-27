import type { Market, PickLeg } from "./types.js";
import { rungBucketForLeg } from "./rung-bucket.js";
import {
  applySettledLegCellCalibration,
  injuryAngleBoostScale,
  readCalibrationLatestFile,
  type CalibrationLatestFile,
} from "./settled-leg-calibration.js";
import { settledLegAngleKey, type SettledLegAngleKey } from "./settled-leg-record.js";

let cached: CalibrationLatestFile | null | undefined;
let cachedRoot: string | null = null;

export function resetSettledLegCalibrationCache(): void {
  cached = undefined;
  cachedRoot = null;
}

/** @param repoRoot repository root containing `public/data/`. */
export function settledLegCalibrationForModel(repoRoot?: string): CalibrationLatestFile | null {
  const base = repoRoot ?? process.cwd();
  if (cached !== undefined && cachedRoot === base) return cached;
  cachedRoot = base;
  cached = readCalibrationLatestFile(base);
  if (cached?.disabledReason) {
    console.warn(`settled-leg calibration: ${cached.disabledReason}`);
  }
  return cached;
}

export function injuryBoostScaleForMarket(market: Market, repoRoot?: string): number {
  return injuryAngleBoostScale(market, settledLegCalibrationForModel(repoRoot));
}

export function applySettledLegModelCalibration(
  modelP: number,
  market: Market,
  legCtx: Pick<PickLeg, "market" | "line" | "seasonAvg" | "tags" | "reasons" | "playerId"> &
    Partial<PickLeg>,
  repoRoot?: string
): number {
  const bucket = rungBucketForLeg(legCtx as PickLeg);
  const angle: SettledLegAngleKey = settledLegAngleKey(legCtx as PickLeg);
  const file = settledLegCalibrationForModel(repoRoot);
  return applySettledLegCellCalibration(modelP, market, bucket, angle, file);
}