import fs from "fs";
import path from "path";
import type { HistoryLeg, InjuryEntry, PickLeg } from "./types.js";
import { resolveBackfillRange } from "./backfill-history-range.js";
import { setExperimentalCardRuntimeOverride } from "./experimental-card-config.js";
import { setAngleFirstOfficialOverride } from "./angle-first-config.js";
import { setMinutesForecastLiveOverride } from "./minutes-forecast-config.js";
import {
  historyLegsFromData,
  runOfflineSlate,
} from "./model-calibration-offline.js";
import { loadGameLogCache } from "./game-log-cache.js";
import { buildMinutesValidateReport } from "./minutes-validate-report.js";
import { settledAngleRows, summarizeValueOnlyEvidence } from "./angle-history-mapper.js";
import { buildPitLogsMap, assertPointInTimeInputs } from "./point-in-time-audit.js";
import { readHistoryInjuries } from "./history-odds-map.js";
import { atomicWriteJsonSync } from "./atomic-json.js";
import { writeRuntimeConfig } from "./runtime-config.js";
import type { BacktestArmMetrics, BacktestHistoryFile, BacktestLatestPointer } from "./backtest-file.js";
import { BACKTEST_LATEST_POINTER } from "./backtest-file.js";

const MAE_OVERALL_MAX = 5.5;
const MAE_BENEFICIARIES_MAX = 7.0;

function clearArmOverrides(): void {
  setExperimentalCardRuntimeOverride(null);
  setAngleFirstOfficialOverride(null);
  setMinutesForecastLiveOverride(null);
}

function applyLiveArm(): void {
  clearArmOverrides();
  setExperimentalCardRuntimeOverride(false);
}

function applyExperimentalArm(): void {
  clearArmOverrides();
  setExperimentalCardRuntimeOverride(true);
  setAngleFirstOfficialOverride(true);
  setMinutesForecastLiveOverride(true);
}

function officialPnlFromHistory(legs: HistoryLeg[], dates: string[]): { units: number; bets: number } {
  let units = 0;
  let bets = 0;
  for (const leg of legs) {
    if (!dates.includes(leg.date)) continue;
    const win = leg.result === "won" || leg.result === "hit";
    const loss = leg.result === "lost" || leg.result === "miss";
    if (!win && !loss) continue;
    bets += 1;
    units += win ? 1 : -1;
  }
  return { units, bets };
}

function runArmForRange(
  label: "LIVE" | "EXPERIMENTAL",
  dates: string[],
  dataRoot: string,
  historyLegs: HistoryLeg[]
): BacktestArmMetrics {
  if (label === "LIVE") applyLiveArm();
  else applyExperimentalArm();

  const cache = loadGameLogCache(dataRoot);
  let valueLegs = 0;
  let valueHits = 0;
  let valueRoiSum = 0;
  let maeOverallSum = 0;
  let maeOverallN = 0;
  let maeBenSum = 0;
  let maeBenN = 0;

  for (const date of dates) {
    try {
      const { picks, slate } = runOfflineSlate(date, cache, { dataRoot });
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

      const rows = settledAngleRows({
        date,
        historyLegs,
        picks,
        injuries,
        logsByPlayer: pitLogs,
        playerMeta: new Map(),
      });
      const vo = summarizeValueOnlyEvidence(picks, rows);
      for (const b of Object.values(vo)) {
        valueLegs += b.legs;
        valueHits += b.hits;
        valueRoiSum += b.roi;
      }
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

  clearArmOverrides();
  const valueStats = {
    roi: valueLegs ? valueRoiSum / valueLegs : 0,
    hits: valueHits,
    legs: valueLegs,
  };
  const official = officialPnlFromHistory(historyLegs, dates);
  return {
    label,
    valueLegRoi: valueStats.roi,
    valueLegHitRate: valueStats.legs ? valueStats.hits / valueStats.legs : 0,
    valueLegSample: valueStats.legs,
    officialPnlUnits: official.units,
    officialBets: official.bets,
    maeOverall: maeOverallN ? maeOverallSum / maeOverallN : 0,
    maeBeneficiaries: maeBenN ? maeBenSum / maeBenN : 0,
  };
}

/** One-SE allowance on a rate/mean difference (conservative floor). */
function oneSeAllowance(sample: number, scale = 1): number {
  const n = Math.max(sample, 2);
  return Math.max(0.01, scale / Math.sqrt(n));
}

export function decideExperimentalCard(
  live: BacktestArmMetrics,
  exp: BacktestArmMetrics
): { experimentalCard: boolean; reason?: string } {
  const maeOk =
    exp.maeOverall <= MAE_OVERALL_MAX && exp.maeBeneficiaries <= MAE_BENEFICIARIES_MAX;
  if (!maeOk) {
    return {
      experimentalCard: false,
      reason: `EXPERIMENTAL MAE out of band (overall ${exp.maeOverall.toFixed(2)}, ben ${exp.maeBeneficiaries.toFixed(2)}; targets ≤${MAE_OVERALL_MAX}/${MAE_BENEFICIARIES_MAX})`,
    };
  }
  const roiSe = oneSeAllowance(Math.max(live.valueLegSample, exp.valueLegSample));
  const pnlSe = oneSeAllowance(Math.max(live.officialBets, exp.officialBets), 2);
  if (exp.valueLegRoi < live.valueLegRoi - roiSe) {
    return {
      experimentalCard: false,
      reason: `EXPERIMENTAL value ROI ${exp.valueLegRoi.toFixed(3)} worse than LIVE ${live.valueLegRoi.toFixed(3)} by more than one SE (${roiSe.toFixed(3)})`,
    };
  }
  if (exp.officialPnlUnits < live.officialPnlUnits - pnlSe) {
    return {
      experimentalCard: false,
      reason: `EXPERIMENTAL official P&L ${exp.officialPnlUnits.toFixed(1)}u worse than LIVE ${live.officialPnlUnits.toFixed(1)}u by more than one SE (${pnlSe.toFixed(2)})`,
    };
  }
  return { experimentalCard: true };
}

export function runBacktestHistory(input: {
  from: string;
  to?: string;
  dataRoot: string;
  now?: Date;
}): BacktestHistoryFile {
  const range = resolveBackfillRange({ from: input.from, to: input.to, now: input.now });
  if ("error" in range) throw new Error(range.error);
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
  const live = runArmForRange("LIVE", range.dates, input.dataRoot, historyLegs);
  const experimental = runArmForRange("EXPERIMENTAL", range.dates, input.dataRoot, historyLegs);
  const decision = decideExperimentalCard(live, experimental);
  const file: BacktestHistoryFile = {
    from: range.from,
    to: range.to,
    writtenAt: new Date().toISOString(),
    slates: range.dates,
    live,
    experimental,
    decision,
    combined: {},
  };
  return file;
}

export function persistBacktestResults(dataRoot: string, report: BacktestHistoryFile): {
  reportPath: string;
  pointerPath: string;
  runtimePath: string;
} {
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
    experimentalCard: report.decision.experimentalCard,
    reason: report.decision.reason,
    updatedAt: report.writtenAt,
    backtestFrom: report.from,
    backtestTo: report.to,
  });
  return { reportPath, pointerPath, runtimePath };
}