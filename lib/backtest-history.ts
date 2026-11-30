import fs from "fs";
import path from "path";
import type { HistoryLeg, InjuryEntry, PickLeg } from "./types.js";
import { resolveBackfillRange } from "./backfill-history-range.js";
import { setExperimentalCardRuntimeOverride } from "./experimental-card-config.js";
import { setAngleFirstOfficialOverride } from "./angle-first-config.js";
import { setMinutesForecastLiveOverride } from "./minutes-forecast-config.js";
import { historyLegsFromData, runOfflineSlate } from "./model-calibration-offline.js";
import { loadGameLogCache } from "./game-log-cache.js";
import { buildMinutesValidateReport } from "./minutes-validate-report.js";
import { loadOddsForOfflineSlate } from "./model-calibration-offline.js";
import { buildPitLogsMap, assertPointInTimeInputs } from "./point-in-time-audit.js";
import { readHistoryInjuries } from "./history-odds-map.js";
import { atomicWriteJsonSync } from "./atomic-json.js";
import { writeRuntimeConfig } from "./runtime-config.js";
import type { BacktestArmMetrics, BacktestHistoryFile, BacktestLatestPointer } from "./backtest-file.js";
import { BACKTEST_LATEST_POINTER } from "./backtest-file.js";
import {
  decideExperimentalCard,
  armsSelectionFingerprintsDiffer,
  valueLegRoiSuspect,
} from "./backtest-failclosed.js";
import {
  accumulateSlateBucketMetrics,
  accumulateValueLegRow,
  countOfficialCardBets,
  emptyBacktestBucketViews,
  emptyValueLegAccumulator,
  finalizeBacktestBucketViews,
  finalizeValueLegAccumulator,
  officialCardPnlFromHistory,
  officialCardSelectionFingerprint,
  oddsCoverageForDates,
  pickHasHistoricalOrPublishedPrice,
  settledAngleRows,
} from "./backtest-scoring.js";
import { applyRuntimeExperimentalCorrection } from "./correct-runtime-experimental.js";

function clearArmOverrides(): void {
  setExperimentalCardRuntimeOverride(null);
  setAngleFirstOfficialOverride(null);
  setMinutesForecastLiveOverride(null);
}

function applyLiveArm(): void {
  clearArmOverrides();
  setExperimentalCardRuntimeOverride(false);
  setAngleFirstOfficialOverride(false);
  setMinutesForecastLiveOverride(false);
}

function applyExperimentalArm(): void {
  clearArmOverrides();
  setExperimentalCardRuntimeOverride(true);
  setAngleFirstOfficialOverride(true);
  setMinutesForecastLiveOverride(true);
}

function runArmForRange(
  label: "LIVE" | "EXPERIMENTAL",
  dates: string[],
  dataRoot: string,
  historyLegs: HistoryLeg[]
): BacktestArmMetrics {
  if (label === "LIVE") applyLiveArm();
  else applyExperimentalArm();

  try {
    const cache = loadGameLogCache(dataRoot);
    const valueAcc = emptyValueLegAccumulator();
    let maeOverallSum = 0;
    let maeOverallN = 0;
    let maeBenSum = 0;
    let maeBenN = 0;
    let officialUnits = 0;
    let officialBets = 0;
    let maxOfficialOnSlate = 0;
    const selectionByDate: Record<string, string> = {};
    const buckets = emptyBacktestBucketViews();

    for (const date of dates) {
      try {
        const { picks, multis, slate } = runOfflineSlate(date, cache, { dataRoot });
        const injuries =
          (readHistoryInjuries<InjuryEntry[]>(dataRoot, date) as InjuryEntry[] | null) ??
          (JSON.parse(
            fs.existsSync(path.join(dataRoot, date, "injuries.json"))
              ? fs.readFileSync(path.join(dataRoot, date, "injuries.json"), "utf8")
              : "[]"
          ) as InjuryEntry[]);
        const logsFromCache = new Map<string, import("./types.js").PlayerGameLog[]>();
        for (const [id, row] of Object.entries(cache)) {
          if (row?.logs?.length) logsFromCache.set(id, row.logs);
        }
        const pitLogs = buildPitLogsMap(logsFromCache, date);
        assertPointInTimeInputs({ slateDate: date, slate, logsByPlayer: pitLogs, injuries, picks });

        selectionByDate[date] = officialCardSelectionFingerprint(multis);
        const slateBets = countOfficialCardBets(multis);
        maxOfficialOnSlate = Math.max(maxOfficialOnSlate, slateBets);

        const cardPnl = officialCardPnlFromHistory({ date, multis, picks, historyLegs });
        officialUnits += cardPnl.units;
        officialBets += cardPnl.bets;

        const { allOddsMap } = loadOddsForOfflineSlate(date, dataRoot, picks);
        const rows = settledAngleRows({
          date,
          historyLegs,
          picks,
          injuries,
          logsByPlayer: pitLogs,
          playerMeta: new Map(),
        });
        const pickById = new Map(picks.map((p) => [p.id, p]));
        for (const row of rows) {
          const pick = pickById.get(row.id);
          const priced = pick
            ? pickHasHistoricalOrPublishedPrice(pick, allOddsMap.size ? allOddsMap : null)
            : false;
          accumulateValueLegRow(valueAcc, row, pick, priced);
        }

        accumulateSlateBucketMetrics({
          views: buckets,
          multis,
          picks,
          rows,
          allOddsMap: allOddsMap.size ? allOddsMap : null,
          injuries,
          logsByPlayer: pitLogs,
        });

        const maeReport = buildMinutesValidateReport({
          slateDate: date,
          picks,
          slate,
          injuries,
          cache,
        });
        if (maeReport.withActual) {
          maeOverallSum += maeReport.maeOverall * maeReport.withActual;
          maeOverallN += maeReport.withActual;
        }
        if (maeReport.maeBeneficiaries > 0) {
          maeBenSum += maeReport.maeBeneficiaries;
          maeBenN += 1;
        }
      } catch (e) {
        console.warn(`backtest ${label} slate ${date}:`, e instanceof Error ? e.message : e);
      }
    }

    finalizeBacktestBucketViews(buckets);
    const valueStats = finalizeValueLegAccumulator(valueAcc);

    return {
      label,
      valueLegRoi: valueStats.roi,
      valueLegHitRate: valueStats.hitRate,
      valueLegSample: valueStats.legs,
      unpricedExcluded: valueStats.unpricedExcluded,
      officialPnlUnits: officialUnits,
      officialBets,
      maeOverall: maeOverallN ? maeOverallSum / maeOverallN : 0,
      maeBeneficiaries: maeBenN ? maeBenSum / maeBenN : 0,
      maxOfficialBetsOnSlate: maxOfficialOnSlate,
      selectionByDate,
      buckets,
    };
  } finally {
    clearArmOverrides();
  }
}

export { decideExperimentalCard };

export function runBacktestHistory(input: {
  from: string;
  to?: string;
  dataRoot: string;
  now?: Date;
  /** When set, only these slate YYYY-MM-DD keys are evaluated (inclusive list, not a range). */
  slateDates?: string[];
}): BacktestHistoryFile {
  const range = resolveBackfillRange({ from: input.from, to: input.to, now: input.now });
  if ("error" in range) throw new Error(range.error);
  const dates = input.slateDates?.length ? input.slateDates : range.dates;
  let historyLegs: HistoryLeg[] = [];
  try {
    historyLegs = historyLegsFromData();
  } catch {
    const local = path.join(input.dataRoot, "history.json");
    if (fs.existsSync(local)) {
      const h = JSON.parse(fs.readFileSync(local, "utf8")) as { legs: HistoryLeg[] };
      historyLegs = h.legs;
    }
  }
  const live = runArmForRange("LIVE", dates, input.dataRoot, historyLegs);
  const experimental = runArmForRange("EXPERIMENTAL", dates, input.dataRoot, historyLegs);
  const coverage = oddsCoverageForDates(dates, input.dataRoot);
  const armsDiffer = armsSelectionFingerprintsDiffer(
    live.selectionByDate,
    experimental.selectionByDate
  );
  const decisionCore = decideExperimentalCard({
    live,
    experimental,
    oddsCoveragePct: coverage.pct,
    armsDiffer,
    maxOfficialBetsPerSlate: Math.max(
      live.maxOfficialBetsOnSlate,
      experimental.maxOfficialBetsOnSlate
    ),
    suspectLiveValueRoi: valueLegRoiSuspect(live.valueLegRoi),
    suspectExpValueRoi: valueLegRoiSuspect(experimental.valueLegRoi),
  });
  const file: BacktestHistoryFile = {
    from: range.from,
    to: range.to,
    writtenAt: new Date().toISOString(),
    slates: dates,
    live,
    experimental,
    decision: {
      ...decisionCore,
      oddsCoveragePct: coverage.pct,
      armsDiffer,
      gamesCovered: coverage.gamesCovered,
      gamesTotal: coverage.gamesTotal,
    },
    combined: {},
    note: "Value ROI uses priced legs at EV≥8%; official metrics from rebuilt card multis.",
  };
  return file;
}

export function persistBacktestResults(dataRoot: string, report: BacktestHistoryFile): {
  reportPath: string;
  pointerPath: string;
  runtimePath: string;
} {
  const corrected = applyRuntimeExperimentalCorrection(dataRoot, report);
  const name = `backtest-${report.from}-${report.to}.json`;
  const evidenceDir = path.join(dataRoot, "evidence");
  fs.mkdirSync(evidenceDir, { recursive: true });
  const reportPath = path.join(evidenceDir, name);
  atomicWriteJsonSync(reportPath, report);
  const pointer: BacktestLatestPointer = {
    file: name,
    writtenAt: report.writtenAt,
    from: report.from,
    to: report.to,
  };
  const pointerPath = path.join(dataRoot, BACKTEST_LATEST_POINTER);
  atomicWriteJsonSync(pointerPath, pointer);
  const runtimePath = writeRuntimeConfig(dataRoot, {
    experimentalCard: corrected.experimentalCard,
    reason: corrected.reason,
    updatedAt: report.writtenAt,
    backtestFrom: report.from,
    backtestTo: report.to,
  });
  return { reportPath, pointerPath, runtimePath };
}