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
import type { PlaybookPlayRow } from "./playbook/backtest-by-play.js";
import { detectPlaybookSituations } from "./playbook/detect.js";
import {
  accumulatePlaybookSlateMetrics,
  finalizeByRule,
  finalizeByMarket,
  finalizeByPriceBand,
  mergeAccMaps,
  mergeStringAccMaps,
  playbookWindowHalves,
  type PlaybookSliceRow,
  type PlaybookSlateCoverageRow,
  type PlaybookMetricAcc,
} from "./playbook/backtest-report-metrics.js";
import type { PlaybookPlayId } from "./playbook/types.js";
import {
  applyBacktestPlaybookArm,
  applyBacktestLiveArm,
  clearBacktestArmOverrides,
} from "./backtest-arm-overrides.js";
import { runOfflineSlate } from "./model-calibration-offline.js";
import { settledRowsForSlatePicks } from "./angle-history-mapper.js";
import { readHistoryInjuries } from "./history-odds-map.js";
import { pitInjurySnapshotForSlate } from "./backtest-pit-injuries.js";
import { BACKTEST_REPO_ROOT } from "./backtest-data-read.js";
import { auditPlaybookDetectionForSlate, type PlaybookDetectionAuditRow } from "./playbook/detection-audit.js";
import { probabilityLadderViolations, type LadderViolation } from "./model-probability-ladder.js";
import { checkModelSanity } from "./model-sanity.js";
import { buildMinutesValidateReport } from "./minutes-validate-report.js";
import { logsForModelRates, perMinuteRates, projectedMinutes } from "./baseline.js";
import { readHistoryOddsMap } from "./history-odds-map.js";
import type { OfficialSettlementSlateRow } from "./backtest-official-settlement.js";
import {
  applyPlaybookTagsOffline,
  playbookPickPoolForSlate,
  rosterIdsByTeamOnSlate,
} from "./playbook-offline-pool.js";
import {
  collectNoQualifyingRungExamples,
  type NoQualifyingRungExample,
} from "./playbook/no-qualifying-rung-audit.js";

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
  playbookByRuleMarket: PlaybookSliceRow[];
  playbookByRulePriceBand: PlaybookSliceRow[];
  playbookPlaysEarly: PlaybookPlayRow[];
  playbookPlaysLate: PlaybookPlayRow[];
  playbookSlateCoverage: PlaybookSlateCoverageRow[];
  playbookGate: { playbookCardAdmin: boolean; reason?: string };
  playbookInjuryCoverage: import("./backtest-pit-injuries.js").PlaybookInjuryCoverageRow[];
  officialSettlement: OfficialSettlementSlateRow[];
  playbookDetectionAudit: PlaybookDetectionAuditRow[];
  noQualifyingRungExamples: NoQualifyingRungExample[];
  modelSanityBySlate: { slateDate: string; failed: number; checked: number; examples: string[] }[];
  probabilityLadder: LadderViolation[];
  ladderViolationsBySlate: { slateDate: string; violations: LadderViolation[] }[];
  earlyLateSplit: {
    early: { slates: string[]; liveRoi: number; playbookRoi: number };
    late: { slates: string[]; liveRoi: number; playbookRoi: number };
  };
  playbookWindowHalves: { early: string[]; late: string[] };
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

  const playbookRollup = buildPlaybookPlayMetricsAcrossSlates({
    slates,
    dataRoot,
    historyLegs,
    cache,
    baselineBuckets,
  });
  const playbookDetectionAudit = collectPlaybookDetectionAudit(slates, dataRoot, cache);
  const noQualifyingRungExamples = collectNoQualifyingRungAudit(slates, dataRoot, cache);
  const modelSanityBySlate = collectModelSanity(slates, dataRoot, cache);
  const ladderViolationsBySlate = collectLadderViolationsBySlate(slates, dataRoot, cache);
  const probabilityLadder = ladderViolationsBySlate.flatMap((s) => s.violations);
  const windowHalves = playbookWindowHalves(slates);
  const earlyLateSplit = earlyLatePlaybookSplit(windowHalves, playbookRollup);
  const officialSettlement = report.live.officialSettlementBySlate ?? [];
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
    playbookPlays: playbookRollup.byRule,
    playbookByRuleMarket: playbookRollup.byRuleMarket,
    playbookByRulePriceBand: playbookRollup.byRulePriceBand,
    playbookPlaysEarly: playbookRollup.byRuleEarly,
    playbookPlaysLate: playbookRollup.byRuleLate,
    playbookSlateCoverage: playbookRollup.perSlate,
    playbookWindowHalves: windowHalves,
    playbookGate,
    playbookInjuryCoverage: report.playbookInjuryCoverage ?? [],
    officialSettlement,
    playbookDetectionAudit,
    noQualifyingRungExamples,
    modelSanityBySlate,
    probabilityLadder,
    ladderViolationsBySlate,
    earlyLateSplit,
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

function collectNoQualifyingRungAudit(
  slates: string[],
  dataRoot: string,
  cache: import("./game-log-cache.js").GameLogCacheFile
): NoQualifyingRungExample[] {
  const out: NoQualifyingRungExample[] = [];
  applyBacktestPlaybookArm();
  try {
    for (const date of slates) {
      if (out.length >= 10) break;
      const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, date);
      if (!pit.ok) continue;
      const pool = playbookPickPoolForSlate({
        slateDate: date,
        cache,
        dataRoot,
        rootDir: BACKTEST_REPO_ROOT,
        injuries: pit.injuries,
      });
      const logs = new Map<string, import("./types.js").PlayerGameLog[]>();
      for (const [id, row] of Object.entries(cache)) {
        if (row?.logs?.length) logs.set(id, row.logs);
      }
      const picks = applyPlaybookTagsOffline({
        picks: pool.picks,
        injuries: pit.injuries,
        logsByPlayer: logs,
        slate: pool.slate,
        rootDir: BACKTEST_REPO_ROOT,
      });
      const historyOdds = readHistoryOddsMap(dataRoot, date);
      out.push(
        ...collectNoQualifyingRungExamples({
          slateDate: date,
          picks,
          historyOdds,
          max: 10 - out.length,
        })
      );
    }
  } finally {
    clearBacktestArmOverrides();
  }
  return out;
}

function collectPlaybookDetectionAudit(
  slates: string[],
  dataRoot: string,
  cache: import("./game-log-cache.js").GameLogCacheFile
): PlaybookDetectionAuditRow[] {
  const rows: PlaybookDetectionAuditRow[] = [];
  applyBacktestPlaybookArm();
  try {
    for (const date of slates) {
      const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, date);
      if (!pit.ok) continue;
      const pool = playbookPickPoolForSlate({
        slateDate: date,
        cache,
        dataRoot,
        rootDir: BACKTEST_REPO_ROOT,
        injuries: pit.injuries,
      });
      const logs = new Map<string, import("./types.js").PlayerGameLog[]>();
      for (const [id, row] of Object.entries(cache)) {
        if (row?.logs?.length) logs.set(id, row.logs);
      }
      const picks = applyPlaybookTagsOffline({
        picks: pool.picks,
        injuries: pit.injuries,
        logsByPlayer: logs,
        slate: pool.slate,
        rootDir: BACKTEST_REPO_ROOT,
      });
      const rosterIdsByTeam = rosterIdsByTeamOnSlate(pool.slate, BACKTEST_REPO_ROOT);
      rows.push(
        ...auditPlaybookDetectionForSlate({
          slateDate: date,
          injuries: pit.injuries,
          picks,
          logsByPlayer: logs,
          slate: pool.slate,
          rosterIdsByTeam,
        })
      );
    }
  } finally {
    clearBacktestArmOverrides();
  }
  return rows;
}

function collectModelSanity(
  slates: string[],
  dataRoot: string,
  cache: import("./game-log-cache.js").GameLogCacheFile
): { slateDate: string; failed: number; checked: number; examples: string[] }[] {
  const out: { slateDate: string; failed: number; checked: number; examples: string[] }[] = [];
  applyBacktestLiveArm();
  try {
    for (const date of slates) {
      const { picks, slate } = runOfflineSlate(date, cache, { dataRoot });
      const injuries =
        readHistoryInjuries<import("./types.js").InjuryEntry[]>(dataRoot, date) ?? [];
      const report = buildMinutesValidateReport({
        slateDate: date,
        picks,
        slate,
        injuries,
        cache,
      });
      const sanityPlayers = picks.slice(0, 200).map((p) => {
        const logs = logsForModelRates(cache[p.playerId]?.logs ?? []);
        const mins = p.projectedMinutes ?? projectedMinutes(logs);
        const rates = perMinuteRates(logs);
        return {
          playerName: p.playerName,
          gameLogs: cache[p.playerId]?.logs ?? [],
          projected: {
            pts: rates ? rates.pts * mins : 0,
            reb: rates ? rates.reb * mins : 0,
            ast: rates ? rates.ast * mins : 0,
            threes: rates ? rates.threes * mins : 0,
            minutes: mins,
          },
        };
      });
      const sanity = checkModelSanity(sanityPlayers);
      out.push({
        slateDate: date,
        failed: sanity.failed,
        checked: sanity.checked,
        examples: sanity.examples,
      });
      void report;
    }
  } finally {
    clearBacktestArmOverrides();
  }
  return out;
}

function collectLadderViolationsBySlate(
  slates: string[],
  dataRoot: string,
  cache: import("./game-log-cache.js").GameLogCacheFile
): { slateDate: string; violations: LadderViolation[] }[] {
  const out: { slateDate: string; violations: LadderViolation[] }[] = [];
  applyBacktestLiveArm();
  try {
    for (const date of slates) {
      const { picks } = runOfflineSlate(date, cache, { dataRoot });
      const violations = probabilityLadderViolations(picks);
      if (violations.length) out.push({ slateDate: date, violations });
    }
  } finally {
    clearBacktestArmOverrides();
  }
  return out;
}

function earlyLatePlaybookSplit(
  halves: { early: string[]; late: string[] },
  rollup: ReturnType<typeof buildPlaybookPlayMetricsAcrossSlates>
): Backtest17SlateTables["earlyLateSplit"] {
  const earlyRoi =
    rollup.byRuleEarly.reduce((s, r) => s + r.roi * r.legs, 0) /
    Math.max(
      1,
      rollup.byRuleEarly.reduce((s, r) => s + r.legs, 0)
    );
  const lateRoi =
    rollup.byRuleLate.reduce((s, r) => s + r.roi * r.legs, 0) /
    Math.max(1, rollup.byRuleLate.reduce((s, r) => s + r.legs, 0));
  return {
    early: { slates: halves.early, liveRoi: 0, playbookRoi: earlyRoi },
    late: { slates: halves.late, liveRoi: 0, playbookRoi: lateRoi },
  };
}

function buildPlaybookPlayMetricsAcrossSlates(input: {
  slates: string[];
  dataRoot: string;
  historyLegs: import("./types.js").HistoryLeg[];
  cache: import("./game-log-cache.js").GameLogCacheFile;
  baselineBuckets: PriceBucketRow[];
}) {
  const halves = playbookWindowHalves(input.slates);
  const allRule = new Map<PlaybookPlayId, PlaybookMetricAcc>();
  const earlyRule = new Map<PlaybookPlayId, PlaybookMetricAcc>();
  const lateRule = new Map<PlaybookPlayId, PlaybookMetricAcc>();
  const allMarket = new Map<string, PlaybookMetricAcc>();
  const allBand = new Map<string, PlaybookMetricAcc>();
  const perSlate: PlaybookSlateCoverageRow[] = [];

  applyBacktestPlaybookArm();
  try {
    for (const date of input.slates) {
      const pit = pitInjurySnapshotForSlate(BACKTEST_REPO_ROOT, date);
      if (!pit.ok) continue;
      const pool = playbookPickPoolForSlate({
        slateDate: date,
        cache: input.cache,
        dataRoot: input.dataRoot,
        rootDir: BACKTEST_REPO_ROOT,
        injuries: pit.injuries,
      });
      const logsByPlayer = new Map(
        Object.entries(input.cache)
          .filter(([, v]) => v?.logs?.length)
          .map(([k, v]) => [k, v!.logs])
      );
      const rosterIdsByTeam = rosterIdsByTeamOnSlate(pool.slate, BACKTEST_REPO_ROOT);
      const picks = applyPlaybookTagsOffline({
        picks: pool.picks,
        injuries: pit.injuries,
        logsByPlayer,
        slate: pool.slate,
        rootDir: BACKTEST_REPO_ROOT,
      });
      const situationsFound = detectPlaybookSituations({
        injuries: pit.injuries,
        picks,
        logsByPlayer,
        slate: pool.slate,
        rosterIdsByTeam,
      }).length;
      const rows = settledRowsForSlatePicks({
        date,
        historyLegs: input.historyLegs,
        picks,
        injuries: pit.injuries,
        logsByPlayer,
      });
      const historyOdds = readHistoryOddsMap(input.dataRoot, date);
      const slateMetrics = accumulatePlaybookSlateMetrics({
        picks,
        rows,
        baselineBuckets: input.baselineBuckets,
        historyOdds,
      });
      perSlate.push({
        slateDate: date,
        situationsFound,
        legsTagged: slateMetrics.legsTagged,
        legsPriced: slateMetrics.legsPriced,
        legsScored: slateMetrics.legsScored,
        noQualifyingRungGroups: slateMetrics.noQualifyingRungGroups,
      });
      mergeAccMaps(allRule, slateMetrics.byRule);
      mergeStringAccMaps(allMarket, slateMetrics.byMarket);
      mergeStringAccMaps(allBand, slateMetrics.byBand);
      if (halves.early.includes(date)) mergeAccMaps(earlyRule, slateMetrics.byRule);
      if (halves.late.includes(date)) mergeAccMaps(lateRule, slateMetrics.byRule);
    }
  } finally {
    clearBacktestArmOverrides();
  }

  return {
    byRule: finalizeByRule(allRule, input.baselineBuckets),
    byRuleMarket: finalizeByMarket(allMarket, input.baselineBuckets),
    byRulePriceBand: finalizeByPriceBand(allBand, input.baselineBuckets),
    byRuleEarly: finalizeByRule(earlyRule, input.baselineBuckets),
    byRuleLate: finalizeByRule(lateRule, input.baselineBuckets),
    perSlate,
  };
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