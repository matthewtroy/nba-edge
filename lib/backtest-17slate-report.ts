import type { BacktestHistoryFile } from "./backtest-file.js";
import { backtest17SlateDates } from "./backtest-slate-range.js";
import { runBacktestHistory } from "./backtest-history.js";
import { historyLegsFromData, fromDataBranch } from "./model-calibration-offline.js";
import { loadGameLogCache, gameLogCachePath, type GameLogCacheFile } from "./game-log-cache.js";
import fs from "fs";
import { runBacktestPlacebos } from "./backtest-placebo.js";
import { highlightBeatsBaseline, armSummaryLine } from "./backtest-bucket-doc.js";
import type { BucketCompareRow } from "./backtest-bucket-doc.js";
import {
  expProbabilityDiffCount,
  walkForwardAnchorEval,
  type AnchorWeightMap,
  type AnchorEvalRow,
} from "./backtest-market-anchor.js";
import {
  priceBaselineRoiMap,
  weightedPriceBaselineRoi,
} from "./backtest-slice-baseline.js";
import type { LegTier } from "./leg-tier.js";
import type { PlaceboSuite, PriceBucketRow } from "./backtest-placebo.js";
import { decidePlaybookCardAdmin } from "./playbook/gate.js";
import {
  accumulatePlaybookLegMetrics,
  type PlaybookPlayRow,
} from "./playbook/backtest-by-play.js";
import {
  applyBacktestPlaybookArm,
  clearBacktestArmOverrides,
} from "./backtest-arm-overrides.js";
import { runOfflineSlate } from "./model-calibration-offline.js";
import { settledAngleRows } from "./angle-history-mapper.js";
import { pitInjurySnapshotForSlate } from "./backtest-pit-injuries.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";

export type Backtest17SlateTables = {
  writtenAt: string;
  slates: string[];
  whyExpValueEqLive: string;
  probDiff: { differingLegs: number; sample: number };
  report: BacktestHistoryFile;
  placebos: PlaceboSuite;
  baselineBuckets: PriceBucketRow[];
  bucketCompare: {
    LIVE: BucketCompareRow[];
    EXPERIMENTAL: BucketCompareRow[];
    PLAYBOOK: BucketCompareRow[];
  };
  playbookPlays: PlaybookPlayRow[];
  playbookGate: { playbookCardAdmin: boolean; reason?: string };
  playbookInjuryCoverage: import("./backtest-pit-injuries.js").PlaybookInjuryCoverageRow[];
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

function loadGameLogCacheOrBranch(dataRoot: string): GameLogCacheFile {
  const p = gameLogCachePath(dataRoot);
  if (!fs.existsSync(p)) {
    return JSON.parse(fromDataBranch("public/data/game-log-cache.json")) as GameLogCacheFile;
  }
  return loadGameLogCache(dataRoot);
}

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
  const cache = loadGameLogCacheOrBranch(dataRoot);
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

  const priceBase = priceBaselineRoiMap(baselineBuckets);
  const mergedLive = armBucketCompareRows(report.live, priceBase, "LIVE");
  const mergedExp = armBucketCompareRows(report.experimental, priceBase, "EXPERIMENTAL");
  const mergedPlaybook = report.playbook
    ? armBucketCompareRows(report.playbook, priceBase, "PLAYBOOK")
    : [];
  const highlights = [
    ...highlightBeatsBaseline(mergedLive),
    ...highlightBeatsBaseline(mergedExp),
    ...highlightBeatsBaseline(mergedPlaybook),
  ];

  const playbookPlays = buildPlaybookPlayMetricsAcrossSlates({
    slates,
    dataRoot,
    historyLegs,
    cache,
    baselineBuckets,
  });
  const gateEval =
    report.playbook != null
      ? decidePlaybookCardAdmin({
          live: report.live,
          playbook: report.playbook,
          baselineBuckets,
        })
      : { playbookCardAdmin: false, reason: "no PLAYBOOK arm" };
  const playbookGate = {
    playbookCardAdmin: false,
    reason: gateEval.reason ? `${gateEval.reason} (gate held off)` : "playbookCardAdmin held false for backtest",
  };
  report.playbookDecision = playbookGate;
  report.decision.playbookCardAdmin = false;

  const conclusion = buildConclusion(report, probDiff, anchor.eval, highlights, playbookGate);

  return {
    writtenAt: new Date().toISOString(),
    slates,
    whyExpValueEqLive: WHY_EXP_VALUE_EQ,
    probDiff,
    report,
    placebos: suite,
    baselineBuckets,
    bucketCompare: {
      LIVE: mergedLive,
      EXPERIMENTAL: mergedExp,
      PLAYBOOK: mergedPlaybook,
    },
    playbookPlays,
    playbookGate,
    playbookInjuryCoverage: report.playbookInjuryCoverage ?? [],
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
  const push = (
    dimension: string,
    bucket: string,
    legs: number,
    hits: number,
    roi: number,
    avgP: number,
    priceMix: Record<string, number>
  ) => {
    if (!legs) return;
    const hitRate = hits / legs;
    const modelRoi = roi / legs;
    let baselineRoi: number;
    if (dimension === "price") {
      baselineRoi = priceBase.get(bucket) ?? modelRoi;
    } else if (dimension === "market") {
      baselineRoi = weightedPriceBaselineRoi(new Map(Object.entries(priceMix)), priceBase);
    } else {
      const w = weightedPriceBaselineRoi(new Map(Object.entries(priceMix)), priceBase);
      baselineRoi = Object.keys(priceMix).length ? w : modelRoi;
    }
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
  const mix = arm.buckets;
  for (const [bucket, t] of Object.entries(mix.byTier)) {
    push(
      "tier",
      bucket,
      t.legs,
      t.hits,
      t.roi,
      t.avgModelP,
      mix.priceMixByTier[bucket as LegTier] ?? {}
    );
  }
  for (const [bucket, t] of Object.entries(mix.byAngle)) {
    push(
      "angle",
      bucket,
      t.legs,
      t.hits,
      t.roi,
      t.avgModelP,
      mix.priceMixByAngle[bucket as keyof typeof mix.priceMixByAngle] ?? {}
    );
  }
  push(
    "valueEv8",
    "EV≥8%",
    mix.valueEv8.legs,
    mix.valueEv8.hits,
    mix.valueEv8.roi,
    mix.valueEv8.avgModelP,
    mix.priceMixValueEv8
  );
  push(
    "allPriced",
    "all priced",
    mix.allPriced.legs,
    mix.allPriced.hits,
    mix.allPriced.roi,
    mix.allPriced.avgModelP,
    mix.priceMixAllPriced
  );
  return rows;
}

function buildPlaybookPlayMetricsAcrossSlates(input: {
  slates: string[];
  dataRoot: string;
  historyLegs: import("./types.js").HistoryLeg[];
  cache: import("./game-log-cache.js").GameLogCacheFile;
  baselineBuckets: PriceBucketRow[];
}): PlaybookPlayRow[] {
  const acc = new Map<string, PlaybookPlayRow>();
  applyBacktestPlaybookArm();
  try {
    for (const date of input.slates) {
      const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, date);
      if (!pit.ok) continue;
      const { picks } = runOfflineSlate(date, input.cache, {
        dataRoot: input.dataRoot,
        injuries: pit.injuries,
      });
      const rows = settledAngleRows({
        date,
        historyLegs: input.historyLegs,
        picks,
      });
      const slateRows = accumulatePlaybookLegMetrics({
        picks,
        rows,
        baselineBuckets: input.baselineBuckets,
      });
      for (const r of slateRows) {
        const cur = acc.get(r.play) ?? { ...r, legs: 0, hits: 0, roi: 0, avgP: 0 };
        const legs = cur.legs + r.legs;
        const hits = cur.hits + r.hits;
        const roi = cur.roi + r.roi * r.legs;
        const pSum = cur.avgP * cur.legs + r.avgP * r.legs;
        acc.set(r.play, {
          ...r,
          legs,
          hits,
          hitRate: legs ? hits / legs : 0,
          avgP: legs ? pSum / legs : 0,
          roi: legs ? roi / legs : 0,
          baselineRoi: r.baselineRoi,
          roiDeltaPp: legs ? ((roi / legs - r.baselineRoi) * 100) : 0,
        });
      }
    }
  } finally {
    clearBacktestArmOverrides();
  }
  return [...acc.values()].sort((a, b) => a.play.localeCompare(b.play));
}

function buildConclusion(
  report: BacktestHistoryFile,
  probDiff: { differingLegs: number; sample: number },
  anchorEval: AnchorEvalRow[],
  highlights: BucketCompareRow[],
  playbookGate: { playbookCardAdmin: boolean; reason?: string }
): string {
  const live = armSummaryLine(report.live);
  const exp = armSummaryLine(report.experimental);
  const anchored = anchorEval.find((r) => r.arm === "ANCHORED");
  const beat = highlights.length
    ? `${highlights.length} bucket(s) beat price baseline by ≥5pp with n≥100`
    : "no bucket cleared the ≥5pp / n≥100 bar vs price baseline";
  const pb = report.playbook ? armSummaryLine(report.playbook) : "n/a";
  return (
    `Across ${report.slates.length} PIT slates (history odds, offline rebuild), LIVE arms showed ${live}; ` +
    `EXPERIMENTAL (angle-first + forced shadow minutes forecast) showed ${exp} with ${probDiff.differingLegs} legs differing in p vs LIVE. ` +
    `PLAYBOOK (situation-first card) showed ${pb}. ` +
    `playbookCardAdmin=${playbookGate.playbookCardAdmin}` +
    (playbookGate.reason ? ` (${playbookGate.reason})` : "") +
    `. ` +
    `Walk-forward market-anchored value legs on the holdout half: ANCHORED ROI ${((anchored?.roi ?? 0) * 100).toFixed(1)}% (${anchored?.valueLegs ?? 0} legs). ` +
    `experimentalCard=${report.decision.experimentalCard}` +
    (report.decision.reason ? ` (${report.decision.reason})` : "") +
    `. ${beat}; placebos ${report.placebos?.pass ? "passed" : "failed"}.`
  );
}