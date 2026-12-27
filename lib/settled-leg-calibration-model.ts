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

function nearLineRebCalibrationBump(
  modelP: number,
  market: Market,
  bucket: ReturnType<typeof rungBucketForLeg>,
  file: CalibrationLatestFile | null
): number {
  if (market !== "reb" || bucket !== "<=0" || !file?.table?.length) return modelP;
  const row = file.table.find(
    (r) =>
      r.market === "reb" &&
      r.rungBucket === "<=0" &&
      r.angle === "plain" &&
      r.n >= 150 &&
      r.gapPp > 0.5
  );
  if (!row) return modelP;
  const bump = Math.min(0.08, (row.gapPp / 100) * 0.45);
  return Math.min(1 - 1e-6, modelP + bump);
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
  let p = applySettledLegCellCalibration(modelP, market, bucket, angle, file);
  if (market === "pts" && angle === "angle") {
    const scale = injuryBoostScaleForMarket(market, repoRoot);
    p = Math.min(1 - 1e-6, Math.max(1e-6, (p - modelP) * scale + modelP));
  }
  p = nearLineRebCalibrationBump(p, market, bucket, file);
  return p;
}