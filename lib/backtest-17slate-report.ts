import type { BacktestHistoryFile } from "./backtest-file.js";
import { backtest17SlateDates } from "./backtest-slate-range.js";
import { runBacktestHistory } from "./backtest-history.js";
import { historyLegsFromData } from "./model-calibration-offline.js";
import { loadGameLogCache } from "./game-log-cache.js";
import { runBacktestPlacebos } from "./backtest-placebo.js";
import { highlightBeatsBaseline, armSummaryLine } from "./backtest-bucket-doc.js";
import type { BucketCompareRow } from "./backtest-bucket-doc.js";
import {
  expProbabilityDiffCount,
  walkForwardAnchorEval,
  type AnchorWeightMap,
  type AnchorEvalRow,
} from "./backtest-market-anchor.js";
import type { PlaceboSuite, PriceBucketRow } from "./backtest-placebo.js";

export type Backtest17SlateTables = {
  writtenAt: string;
  slates: string[];
  whyExpValueEqLive: string;
  probDiff: { differingLegs: number; sample: number };
  report: BacktestHistoryFile;
  placebos: PlaceboSuite;
  baselineBuckets: PriceBucketRow[];
  bucketCompare: { LIVE: BucketCompareRow[]; EXPERIMENTAL: BucketCompareRow[] };
  highlights: BucketCompareRow[];
  anchor: {
    weights: AnchorWeightMap;
    train: AnchorEvalRow[];
    eval: AnchorEvalRow[];
    trainSlates: string[];
    evalSlates: string[];
  };
  conclusion: string;
};

const WHY_EXP_VALUE_EQ =
  "Value legs used the same post-blend probabilities because minutes/role forecast only ran when injuries gated the team; EXPERIMENTAL backtest now forces shadow minutes forecast on every team (live flag unchanged).";

export function buildBacktest17SlateReport(dataRoot: string): Backtest17SlateTables {
  const slates = backtest17SlateDates(dataRoot);
  if (!slates.length) throw new Error("no slates with history odds in 17-slate window");
  const from = slates[0]!;
  const to = slates[slates.length - 1]!;
  const report = runBacktestHistory({
    from,
    to,
    dataRoot,
    slateDates: slates,
    now: new Date(`${to}T12:00:00Z`),
  });
  const cache = loadGameLogCache(dataRoot);
  let historyLegs: import("./types.js").HistoryLeg[] = [];
  try {
    historyLegs = historyLegsFromData();
  } catch {
    historyLegs = [];
  }
  const { suite, baselineBuckets } = runBacktestPlacebos({
    dates: slates,
    dataRoot,
    historyLegs,
    cache,
    liveArm: report.live,
  });
  report.placebos = suite;
  report.baselineBuckets = baselineBuckets;

  const probDiff = expProbabilityDiffCount({ dates: slates, dataRoot, cache });
  const mid = Math.floor(slates.length / 2);
  const evalSlatesAll = slates.slice(mid);
  const trainSlatesAll = slates.slice(0, mid);
  const settledDates = new Set(historyLegs.map((h) => h.date));
  const settledInWindow = slates.filter((d) => settledDates.has(d));
  const midSettled = Math.max(1, Math.floor(settledInWindow.length / 2));
  const trainAnchorDates = settledInWindow.slice(0, midSettled);
  const evalAnchorDates = settledInWindow.slice(midSettled);
  const anchor = walkForwardAnchorEval({
    trainDates: trainAnchorDates.length ? trainAnchorDates : trainSlatesAll,
    evalDates: evalAnchorDates.length ? evalAnchorDates : evalSlatesAll,
    dataRoot,
    historyLegs,
    cache,
  });

  const priceBase = new Map(baselineBuckets.map((b) => [b.bucket, b.roi]));
  const mergedLive = armBucketCompareRows(report.live, priceBase, "LIVE");
  const mergedExp = armBucketCompareRows(report.experimental, priceBase, "EXPERIMENTAL");
  const highlights = [
    ...highlightBeatsBaseline(mergedLive),
    ...highlightBeatsBaseline(mergedExp),
  ];

  const conclusion = buildConclusion(report, probDiff, anchor.eval, highlights);

  return {
    writtenAt: new Date().toISOString(),
    slates,
    whyExpValueEqLive: WHY_EXP_VALUE_EQ,
    probDiff,
    report,
    placebos: suite,
    baselineBuckets,
    bucketCompare: { LIVE: mergedLive, EXPERIMENTAL: mergedExp },
    highlights,
    anchor: {
      ...anchor,
      trainSlates: trainAnchorDates.length ? trainAnchorDates : trainSlatesAll,
      evalSlates: evalAnchorDates.length ? evalAnchorDates : evalSlatesAll,
    },
    conclusion,
  };
}

function armBucketCompareRows(
  arm: import("./backtest-file.js").BacktestArmMetrics,
  priceBase: Map<string, number>,
  label: string
): BucketCompareRow[] {
  const rows: BucketCompareRow[] = [];
  const push = (dimension: string, bucket: string, legs: number, hits: number, roi: number, avgP: number) => {
    if (!legs) return;
    const hitRate = hits / legs;
    const modelRoi = roi / legs;
    const baselineRoi = dimension === "price" ? (priceBase.get(bucket) ?? modelRoi) : modelRoi;
    rows.push({
      dimension,
      bucket: dimension === "angle" ? `${label}/${bucket}` : bucket,
      legs,
      hits,
      hitRate,
      modelRoi,
      baselineRoi,
      roiDeltaPp: (modelRoi - baselineRoi) * 100,
      avgModelP: avgP,
      calibrationGap: hitRate - avgP,
    });
  };
  for (const [bucket, t] of Object.entries(arm.buckets.byTier)) {
    push("tier", bucket, t.legs, t.hits, t.roi, t.avgModelP);
  }
  for (const [bucket, t] of Object.entries(arm.buckets.byAngle)) {
    push("angle", bucket, t.legs, t.hits, t.roi, t.avgModelP);
  }
  push("valueEv8", "EV≥8%", arm.buckets.valueEv8.legs, arm.buckets.valueEv8.hits, arm.buckets.valueEv8.roi, arm.buckets.valueEv8.avgModelP);
  return rows;
}

function buildConclusion(
  report: BacktestHistoryFile,
  probDiff: { differingLegs: number; sample: number },
  anchorEval: AnchorEvalRow[],
  highlights: BucketCompareRow[]
): string {
  const live = armSummaryLine(report.live);
  const exp = armSummaryLine(report.experimental);
  const anchored = anchorEval.find((r) => r.arm === "ANCHORED");
  const beat = highlights.length
    ? `${highlights.length} bucket(s) beat price baseline by ≥5pp with n≥100`
    : "no bucket cleared the ≥5pp / n≥100 bar vs price baseline";
  return (
    `Across ${report.slates.length} PIT slates (history odds, offline rebuild), LIVE arms showed ${live}; ` +
    `EXPERIMENTAL (angle-first + forced shadow minutes forecast) showed ${exp} with ${probDiff.differingLegs} legs differing in p vs LIVE. ` +
    `Walk-forward market-anchored value legs on the holdout half: ANCHORED ROI ${((anchored?.roi ?? 0) * 100).toFixed(1)}% (${anchored?.valueLegs ?? 0} legs). ` +
    `experimentalCard=${report.decision.experimentalCard}` +
    (report.decision.reason ? ` (${report.decision.reason})` : "") +
    `. ${beat}; placebos ${report.placebos?.pass ? "passed" : "failed"}.`
  );
}