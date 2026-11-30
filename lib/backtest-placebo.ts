import type { HistoryLeg, PickLeg } from "./types.js";
import { impliedFromDecimalPrice } from "./market-blend.js";
import type { BacktestArmMetrics } from "./backtest-file.js";
import {
  finalizeValueLegAccumulator,
  emptyValueLegAccumulator,
  accumulateValueLegRow,
  pickHasHistoricalOrPublishedPrice,
  settledAngleRows,
} from "./backtest-scoring.js";
import { loadOddsForOfflineSlate } from "./model-calibration-offline.js";
import { runOfflineSlate } from "./model-calibration-offline.js";
import type { GameLogCacheFile } from "./game-log-cache.js";
import type { InjuryEntry } from "./types.js";
import { buildPitLogsMap } from "./point-in-time-audit.js";

export type PlaceboCheckResult = {
  id: "market_as_model" | "shuffled_outcomes" | "calibration" | "baseline_buckets";
  pass: boolean;
  detail: string;
};

export type PlaceboSuite = {
  pass: boolean;
  checks: PlaceboCheckResult[];
};

const MARKET_BASELINE_ROI_MIN = -0.15;
const MARKET_BASELINE_ROI_MAX = -0.05;
const CALIBRATION_MAX_GAP = 0.05;

function median(values: number[]): number | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

/** Median de-vig implied probability across book prices for one prop key. */
export function medianDeVigMarketP(books: Record<string, number> | undefined): number | null {
  if (!books) return null;
  const implied = Object.values(books)
    .filter((p) => p > 1)
    .map((p) => impliedFromDecimalPrice(p));
  const m = median(implied);
  if (m == null) return null;
  const overround = implied.reduce((s, x) => s + x, 0);
  if (overround > 1.001) return Math.min(0.95, Math.max(0.05, m / overround));
  return Math.min(0.95, Math.max(0.05, m));
}

export type PriceBucketRow = {
  bucket: string;
  legs: number;
  hits: number;
  hitRate: number;
  roi: number;
  medianPrice: number;
};

export function priceBucketLabel(price: number): string {
  if (price < 1.5) return "<1.50";
  if (price < 2) return "1.50–1.99";
  if (price < 3) return "2.00–2.99";
  if (price < 5) return "3.00–4.99";
  if (price < 10) return "5.00–9.99";
  return "10.00+";
}

export function baselineOverBuckets(input: {
  picks: PickLeg[];
  rows: ReturnType<typeof settledAngleRows>;
}): PriceBucketRow[] {
  const byBucket = new Map<
    string,
    { legs: number; hits: number; roi: number; prices: number[] }
  >();
  const pickById = new Map(input.picks.map((p) => [p.id, p]));
  for (const row of input.rows) {
    if (row.result === "other" || !row.matchedPick) continue;
    const pick = pickById.get(row.id);
    if (!pick?.bestPrice || pick.bestPrice <= 1) continue;
    const label = priceBucketLabel(pick.bestPrice);
    const cur = byBucket.get(label) ?? { legs: 0, hits: 0, roi: 0, prices: [] };
    cur.legs += 1;
    cur.roi += row.profitUnits;
    if (row.result === "hit") cur.hits += 1;
    cur.prices.push(pick.bestPrice);
    byBucket.set(label, cur);
  }
  const order = ["<1.50", "1.50–1.99", "2.00–2.99", "3.00–4.99", "5.00–9.99", "10.00+"];
  return order
    .filter((b) => byBucket.has(b))
    .map((bucket) => {
      const c = byBucket.get(bucket)!;
      return {
        bucket,
        legs: c.legs,
        hits: c.hits,
        hitRate: c.legs ? c.hits / c.legs : 0,
        roi: c.legs ? c.roi / c.legs : 0,
        medianPrice: median(c.prices) ?? 0,
      };
    });
}

function marketAsModelCheck(input: {
  dates: string[];
  dataRoot: string;
  historyLegs: HistoryLeg[];
  cache: GameLogCacheFile;
  liveArm: BacktestArmMetrics;
}): PlaceboCheckResult {
  let valueLegsAtMarket = 0;
  let allStake = 0;
  let allProfit = 0;
  for (const date of input.dates) {
    const { picks, slate } = runOfflineSlate(date, input.cache, { dataRoot: input.dataRoot });
    const { allOddsMap } = loadOddsForOfflineSlate(date, input.dataRoot, picks);
    const rows = settledAngleRows({
      date,
      historyLegs: input.historyLegs,
      picks,
    });
    const pickById = new Map(picks.map((p) => [p.id, p]));
    for (const row of rows) {
      const pick = pickById.get(row.id);
      if (!pick || row.result === "other" || !row.matchedPick) continue;
      const priced = pickHasHistoricalOrPublishedPrice(
        pick,
        allOddsMap.size ? allOddsMap : null
      );
      if (!priced || !pick.bestPrice || pick.bestPrice <= 1) continue;
      const key = `${pick.playerName}|${pick.market}|${pick.line}`;
      const marketP = medianDeVigMarketP(allOddsMap.get(key)) ?? pick.marketProbability;
      if (marketP == null) continue;
      const ev = marketP * pick.bestPrice - 1;
      if (ev >= 0.08 - 1e-9) valueLegsAtMarket += 1;
      allStake += 1;
      allProfit += row.profitUnits;
    }
    void slate;
  }
  const allRoi = allStake ? allProfit / allStake : 0;
  const modelAllRoi =
    liveArmBucketsLegs(input.liveArm) > 0
      ? input.liveArm.buckets.allPriced.roi / Math.max(1, input.liveArm.buckets.allPriced.legs)
      : 0;
  const pass =
    valueLegsAtMarket <= Math.max(3, Math.floor(liveArmBucketsLegs(input.liveArm) * 0.02)) &&
    allRoi >= MARKET_BASELINE_ROI_MIN &&
    allRoi <= MARKET_BASELINE_ROI_MAX;
  return {
    id: "market_as_model",
    pass,
    detail:
      `value@market=${valueLegsAtMarket} allRoi=${allRoi.toFixed(3)} (want ${MARKET_BASELINE_ROI_MIN}…${MARKET_BASELINE_ROI_MAX}) modelAllRoi=${modelAllRoi.toFixed(3)}`,
  };
}

function liveArmBucketsLegs(m: BacktestArmMetrics): number {
  return m.buckets.allPriced.legs;
}

function calibrationCheck(liveArm: BacktestArmMetrics): PlaceboCheckResult {
  const b = liveArm.buckets.valueEv8;
  const gap = Math.abs(b.hitRate - b.avgModelP);
  const profitable = liveArm.valueLegRoi > 0.05;
  const pass = b.legs < 25 || gap <= CALIBRATION_MAX_GAP || !profitable;
  const tag = !pass ? "leakage flag" : profitable ? "ok" : "overconfidence (roi≤0)";
  return {
    id: "calibration",
    pass,
    detail: `value n=${b.legs} hit=${b.hitRate.toFixed(3)} avgP=${b.avgModelP.toFixed(3)} |Δ|=${gap.toFixed(3)} (max ${CALIBRATION_MAX_GAP}) roi=${liveArm.valueLegRoi.toFixed(3)} · ${tag}`,
  };
}

function baselineBucketsCheck(rows: PriceBucketRow[]): PlaceboCheckResult {
  const losers = rows.filter((r) => r.legs >= 10 && r.roi > -0.02);
  const pass = losers.length === 0;
  const worst = rows.reduce(
    (w, r) => (r.legs >= 10 && r.roi > w.roi ? r : w),
    rows[0] ?? { bucket: "—", legs: 0, hits: 0, hitRate: 0, roi: -1, medianPrice: 0 }
  );
  return {
    id: "baseline_buckets",
    pass,
    detail: pass
      ? `all n≥10 buckets ≤ market juice (worst ${worst.bucket} roi=${worst.roi.toFixed(3)})`
      : `suspicious buckets: ${losers.map((r) => `${r.bucket} roi=${r.roi.toFixed(3)}`).join(", ")}`,
  };
}

function shuffledOutcomesCheck(input: {
  dates: string[];
  dataRoot: string;
  historyLegs: HistoryLeg[];
  cache: GameLogCacheFile;
}): PlaceboCheckResult {
  const acc = emptyValueLegAccumulator();
  for (const date of input.dates) {
    const { picks } = runOfflineSlate(date, input.cache, {
      dataRoot: input.dataRoot,
      shufflePlayerLogs: true,
    });
    const { allOddsMap } = loadOddsForOfflineSlate(date, input.dataRoot, picks);
    const rows = settledAngleRows({ date, historyLegs: input.historyLegs, picks });
    const pickById = new Map(picks.map((p) => [p.id, p]));
    for (const row of rows) {
      const pick = pickById.get(row.id);
      const priced = pick
        ? pickHasHistoricalOrPublishedPrice(pick, allOddsMap.size ? allOddsMap : null)
        : false;
      accumulateValueLegRow(acc, row, pick, priced);
    }
  }
  const stats = finalizeValueLegAccumulator(acc);
  const pass = stats.legs < 10 || stats.roi <= 0;
  return {
    id: "shuffled_outcomes",
    pass,
    detail: `shuffled value legs=${stats.legs} roi=${stats.roi.toFixed(3)} (want ≤0)`,
  };
}

export function runBacktestPlacebos(input: {
  dates: string[];
  dataRoot: string;
  historyLegs: HistoryLeg[];
  cache: GameLogCacheFile;
  liveArm: BacktestArmMetrics;
  injuriesByDate?: Map<string, InjuryEntry[]>;
}): { suite: PlaceboSuite; baselineBuckets: PriceBucketRow[] } {
  const bucketRows: PriceBucketRow[] = [];
  for (const date of input.dates) {
    const { picks } = runOfflineSlate(date, input.cache, { dataRoot: input.dataRoot });
    const logsFromCache = new Map<string, import("./types.js").PlayerGameLog[]>();
    for (const [id, row] of Object.entries(input.cache)) {
      if (row?.logs?.length) logsFromCache.set(id, row.logs);
    }
    const pitLogs = buildPitLogsMap(logsFromCache, date);
    const rows = settledAngleRows({
      date,
      historyLegs: input.historyLegs,
      picks,
      injuries: input.injuriesByDate?.get(date),
      logsByPlayer: pitLogs,
    });
    bucketRows.push(...baselineOverBuckets({ picks, rows }));
  }
  const merged = mergeBaselineBuckets(bucketRows);

  const checks: PlaceboCheckResult[] = [
    marketAsModelCheck(input),
    shuffledOutcomesCheck(input),
    calibrationCheck(input.liveArm),
    baselineBucketsCheck(merged),
  ];
  const suite: PlaceboSuite = {
    pass: checks.every((c) => c.pass),
    checks,
  };
  return { suite, baselineBuckets: merged };
}

function mergeBaselineBuckets(rows: PriceBucketRow[]): PriceBucketRow[] {
  const acc = new Map<string, PriceBucketRow & { priceSum: number[] }>();
  for (const r of rows) {
    const cur = acc.get(r.bucket) ?? {
      bucket: r.bucket,
      legs: 0,
      hits: 0,
      hitRate: 0,
      roi: 0,
      medianPrice: 0,
      priceSum: [] as number[],
    };
    cur.legs += r.legs;
    cur.hits += r.hits;
    cur.roi += r.roi * r.legs;
    cur.priceSum.push(r.medianPrice);
    acc.set(r.bucket, cur);
  }
  return [...acc.values()].map((c) => ({
    bucket: c.bucket,
    legs: c.legs,
    hits: c.hits,
    hitRate: c.legs ? c.hits / c.legs : 0,
    roi: c.legs ? c.roi / c.legs : 0,
    medianPrice: median(c.priceSum) ?? 0,
  }));
}