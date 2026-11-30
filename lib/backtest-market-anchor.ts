import { clampProbability, impliedFromDecimalPrice } from "./market-blend.js";
import { medianDeVigMarketP, priceBucketLabel } from "./backtest-placebo.js";
import type { HistoryLeg, PickLeg } from "./types.js";
import { pickHasHistoricalOrPublishedPrice, settledAngleRows } from "./backtest-scoring.js";
import { loadOddsForOfflineSlate, runOfflineSlate } from "./model-calibration-offline.js";
import type { GameLogCacheFile } from "./game-log-cache.js";
import {
  applyBacktestExperimentalArm,
  applyBacktestLiveArm,
  clearBacktestArmOverrides,
} from "./backtest-arm-overrides.js";

export type AnchorWeightMap = Record<string, number>;

export type AnchorEvalRow = {
  arm: "LIVE" | "EXPERIMENTAL" | "ANCHORED";
  valueLegs: number;
  hitRate: number;
  roi: number;
};

function anchorProbability(modelP: number, marketP: number, w: number): number {
  return clampProbability(w * modelP + (1 - w) * marketP);
}

const applyLiveArm = applyBacktestLiveArm;
const applyExperimentalArm = applyBacktestExperimentalArm;
const clearArms = clearBacktestArmOverrides;

type ValueObs = {
  bucket: string;
  hit: boolean;
  profit: number;
  modelP: number;
  marketP: number;
  price: number;
};

function collectValueObservations(input: {
  dates: string[];
  dataRoot: string;
  historyLegs: HistoryLeg[];
  cache: GameLogCacheFile;
  arm: "LIVE" | "EXPERIMENTAL";
}): ValueObs[] {
  if (input.arm === "LIVE") applyLiveArm();
  else applyExperimentalArm();
  const out: ValueObs[] = [];
  try {
    for (const date of input.dates) {
      const { picks } = runOfflineSlate(date, input.cache, { dataRoot: input.dataRoot });
      const { allOddsMap } = loadOddsForOfflineSlate(date, input.dataRoot, picks);
      const rows = settledAngleRows({ date, historyLegs: input.historyLegs, picks });
      const pickById = new Map(picks.map((p) => [p.id, p]));
      for (const row of rows) {
        const pick = pickById.get(row.id);
        if (!pick || row.result === "other" || !row.matchedPick) continue;
        const priced = pickHasHistoricalOrPublishedPrice(
          pick,
          allOddsMap.size ? allOddsMap : null
        );
        if (!priced || !pick.bestPrice || pick.bestPrice <= 1) continue;
        const ev = pick.probability * pick.bestPrice - 1;
        if (ev < 0.08 - 1e-9) continue;
        const key = `${pick.playerName}|${pick.market}|${pick.line}`;
        const marketP =
          medianDeVigMarketP(allOddsMap.get(key)) ??
          pick.marketProbability ??
          impliedFromDecimalPrice(pick.bestPrice);
        out.push({
          bucket: priceBucketLabel(pick.bestPrice),
          hit: row.result === "hit",
          profit: row.profitUnits,
          modelP: pick.probability,
          marketP,
          price: pick.bestPrice,
        });
      }
    }
  } finally {
    clearArms();
  }
  return out;
}

/** Grid-search w∈[0,1] per price bucket to minimize |hitRate − mean(anchor p)| on train value legs. */
export function fitAnchorWeights(trainObs: ValueObs[]): AnchorWeightMap {
  const buckets = new Set(trainObs.map((o) => o.bucket));
  const weights: AnchorWeightMap = {};
  for (const bucket of buckets) {
    const rows = trainObs.filter((o) => o.bucket === bucket);
    if (rows.length < 5) {
      weights[bucket] = 0.6;
      continue;
    }
    let bestW = 0.6;
    let bestErr = Infinity;
    for (let i = 0; i <= 20; i++) {
      const w = i / 20;
      let pSum = 0;
      let hits = 0;
      for (const r of rows) {
        pSum += anchorProbability(r.modelP, r.marketP, w);
        if (r.hit) hits += 1;
      }
      const hitRate = hits / rows.length;
      const avgP = pSum / rows.length;
      const err = Math.abs(hitRate - avgP);
      if (err < bestErr) {
        bestErr = err;
        bestW = w;
      }
    }
    weights[bucket] = bestW;
  }
  return weights;
}

function valueStatsFromRows(
  rows: ValueObs[],
  weights: AnchorWeightMap | null,
  arm: AnchorEvalRow["arm"]
): AnchorEvalRow {
  let legs = 0;
  let hits = 0;
  let profit = 0;
  for (const r of rows) {
    const w = weights?.[r.bucket] ?? 0.6;
  const p =
      arm === "ANCHORED" ? anchorProbability(r.modelP, r.marketP, w) : r.modelP;
    const ev = p * r.price - 1;
    if (ev < 0.08 - 1e-9) continue;
    legs += 1;
    profit += r.profit;
    if (r.hit) hits += 1;
  }
  return {
    arm,
    valueLegs: legs,
    hitRate: legs ? hits / legs : 0,
    roi: legs ? profit / legs : 0,
  };
}

export function walkForwardAnchorEval(input: {
  trainDates: string[];
  evalDates: string[];
  dataRoot: string;
  historyLegs: HistoryLeg[];
  cache: GameLogCacheFile;
}): { weights: AnchorWeightMap; train: AnchorEvalRow[]; eval: AnchorEvalRow[] } {
  const trainLive = collectValueObservations({ ...input, dates: input.trainDates, arm: "LIVE" });
  const trainExp = collectValueObservations({
    ...input,
    dates: input.trainDates,
    arm: "EXPERIMENTAL",
  });
  const weights = fitAnchorWeights([...trainLive, ...trainExp]);
  const evalLive = collectValueObservations({ ...input, dates: input.evalDates, arm: "LIVE" });
  const evalExp = collectValueObservations({
    ...input,
    dates: input.evalDates,
    arm: "EXPERIMENTAL",
  });
  return {
    weights,
    train: [
      valueStatsFromRows(trainLive, null, "LIVE"),
      valueStatsFromRows(trainExp, null, "EXPERIMENTAL"),
      valueStatsFromRows(trainExp, weights, "ANCHORED"),
    ],
    eval: [
      valueStatsFromRows(evalLive, null, "LIVE"),
      valueStatsFromRows(evalExp, null, "EXPERIMENTAL"),
      valueStatsFromRows(evalExp, weights, "ANCHORED"),
    ],
  };
}

export function expProbabilityDiffCount(input: {
  dates: string[];
  dataRoot: string;
  cache: GameLogCacheFile;
  minAbsPp?: number;
}): { differingLegs: number; sample: number } {
  const minPp = input.minAbsPp ?? 0.003;
  applyLiveArm();
  const liveById = new Map<string, number>();
  try {
    for (const date of input.dates) {
      const { picks } = runOfflineSlate(date, input.cache, { dataRoot: input.dataRoot });
      for (const p of picks) liveById.set(`${date}:${p.id}`, p.probability);
    }
  } finally {
    clearArms();
  }
  applyExperimentalArm();
  let differing = 0;
  let sample = 0;
  try {
    for (const date of input.dates) {
      const { picks } = runOfflineSlate(date, input.cache, { dataRoot: input.dataRoot });
      for (const p of picks) {
        const live = liveById.get(`${date}:${p.id}`);
        if (live == null) continue;
        sample += 1;
        if (Math.abs(p.probability - live) >= minPp) differing += 1;
      }
    }
  } finally {
    clearArms();
  }
  return { differingLegs: differing, sample };
}
