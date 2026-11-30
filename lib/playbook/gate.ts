import type { BacktestArmMetrics } from "../backtest-file.js";
import type { PriceBucketRow } from "../backtest-placebo.js";
import { priceBaselineRoiMap, weightedPriceBaselineRoi } from "../backtest-slice-baseline.js";

function allPricedRoi(arm: BacktestArmMetrics): number {
  return arm.buckets.allPriced.legs ? arm.buckets.allPriced.roi / arm.buckets.allPriced.legs : 0;
}

function deltaVsPriceBaseline(arm: BacktestArmMetrics, priceBase: Map<string, number>): number {
  const mix = new Map(Object.entries(arm.buckets.priceMixAllPriced));
  const base = weightedPriceBaselineRoi(mix, priceBase);
  return allPricedRoi(arm) - base;
}

export function decidePlaybookCardAdmin(input: {
  live: BacktestArmMetrics;
  playbook: BacktestArmMetrics;
  baselineBuckets: PriceBucketRow[];
}): { playbookCardAdmin: boolean; reason?: string } {
  const priceBase = priceBaselineRoiMap(input.baselineBuckets);
  const liveDelta = deltaVsPriceBaseline(input.live, priceBase);
  const playbookDelta = deltaVsPriceBaseline(input.playbook, priceBase);
  if (input.playbook.officialBets < 1) {
    return {
      playbookCardAdmin: false,
      reason: "PLAYBOOK built no official multis across backtest window",
    };
  }
  if (input.playbook.officialPnlUnits < input.live.officialPnlUnits - 1e-6) {
    return {
      playbookCardAdmin: false,
      reason: `PLAYBOOK official P&L ${input.playbook.officialPnlUnits.toFixed(2)}u below LIVE ${input.live.officialPnlUnits.toFixed(2)}u`,
    };
  }
  if (playbookDelta < liveDelta - 1e-6) {
    return {
      playbookCardAdmin: false,
      reason: `PLAYBOOK all-picks vs baseline Δ ${(playbookDelta * 100).toFixed(1)}pp below LIVE ${(liveDelta * 100).toFixed(1)}pp`,
    };
  }
  return { playbookCardAdmin: true };
}