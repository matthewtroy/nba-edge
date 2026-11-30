import fs from "fs";
import path from "path";
import type { BacktestHistoryFile } from "./backtest-file.js";
import { loadRuntimeConfig, writeRuntimeConfig } from "./runtime-config.js";
import {
  armsSelectionFingerprintsDiffer,
  decideExperimentalCard,
  valueLegRoiSuspect,
  ODDS_COVERAGE_MIN,
  OFFICIAL_BETS_PER_SLATE_MAX,
  VALUE_LEG_ROI_SUSPECT,
} from "./backtest-failclosed.js";

export type RuntimeExperimentalCorrection = {
  experimentalCard: boolean;
  reason?: string;
  corrected: boolean;
};

function failClosedFromReport(report: BacktestHistoryFile): RuntimeExperimentalCorrection {
  const coverage = report.decision.oddsCoveragePct ?? 0;
  const armsDiffer =
    report.decision.armsDiffer ??
    armsSelectionFingerprintsDiffer(
      report.live.selectionByDate,
      report.experimental.selectionByDate
    );
  const maxBets = Math.max(
    report.live.maxOfficialBetsOnSlate,
    report.experimental.maxOfficialBetsOnSlate
  );
  const core = decideExperimentalCard({
    live: report.live,
    experimental: report.experimental,
    oddsCoveragePct: coverage,
    armsDiffer,
    maxOfficialBetsPerSlate: maxBets,
    suspectLiveValueRoi: valueLegRoiSuspect(report.live.valueLegRoi),
    suspectExpValueRoi: valueLegRoiSuspect(report.experimental.valueLegRoi),
  });
  return {
    experimentalCard: core.experimentalCard,
    reason: core.reason,
    corrected: core.experimentalCard !== report.decision.experimentalCard,
  };
}

/** Enforce fail-closed before writing runtime.json from a backtest. */
export function applyRuntimeExperimentalCorrection(
  dataRoot: string,
  report: BacktestHistoryFile
): RuntimeExperimentalCorrection {
  const next = failClosedFromReport(report);
  if (!next.experimentalCard && report.decision.experimentalCard) {
    report.decision.experimentalCard = false;
    report.decision.reason = next.reason ?? report.decision.reason;
  } else if (next.experimentalCard) {
    report.decision.experimentalCard = true;
    report.decision.reason = next.reason;
  } else {
    report.decision.experimentalCard = false;
    if (next.reason) report.decision.reason = next.reason;
  }
  return next;
}

export function correctRuntimeFromLatestBacktest(dataRoot: string): RuntimeExperimentalCorrection | null {
  const ptrPath = path.join(dataRoot, "evidence/backtest-latest.json");
  if (!fs.existsSync(ptrPath)) return null;
  const ptr = JSON.parse(fs.readFileSync(ptrPath, "utf8")) as { file?: string };
  if (!ptr.file) return null;
  const reportPath = path.join(dataRoot, "evidence", ptr.file);
  if (!fs.existsSync(reportPath)) return null;
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8")) as BacktestHistoryFile;
  const next = failClosedFromReport(report);
  const runtime = loadRuntimeConfig(dataRoot);
  const mustWrite =
    runtime?.experimentalCard !== next.experimentalCard ||
    (next.reason && runtime?.reason !== next.reason);
  if (mustWrite) {
    writeRuntimeConfig(dataRoot, {
      experimentalCard: next.experimentalCard,
      reason:
        next.reason ??
        `runtime guard: coverage≥${ODDS_COVERAGE_MIN * 100}% arms differ official≤${OFFICIAL_BETS_PER_SLATE_MAX} |roi|≤${VALUE_LEG_ROI_SUSPECT}`,
      updatedAt: new Date().toISOString(),
      backtestFrom: report.from,
      backtestTo: report.to,
    });
    return { ...next, corrected: true };
  }
  return { ...next, corrected: false };
}