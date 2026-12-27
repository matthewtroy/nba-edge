import type { Market } from "./types.js";
import type { RungBucket } from "./rung-bucket.js";
import type { SettledLegRecord } from "./settled-leg-record.js";
import {
  applySettledLegCellCalibration,
  fitSettledLegCalibration,
  type CalibrationLatestFile,
} from "./settled-leg-calibration.js";

export type CalibrationEvalGroup =
  | "pts_angle"
  | "reb_near_line"
  | "rung_2plus"
  | "all_core";

export type CalibrationSplit = "fit" | "holdout";

export type CalibrationGroupRow = {
  group: CalibrationEvalGroup;
  split: CalibrationSplit;
  n: number;
  hitRate: number;
  meanModelP: number;
  meanCalibratedP: number;
  gapModelPp: number;
  gapCalibratedPp: number;
};

const HOLDOUT_FIRST_SLATE = "2026-12-15";

export function splitSettledLegsByHoldoutDate(
  legs: SettledLegRecord[]
): { fit: SettledLegRecord[]; holdout: SettledLegRecord[] } {
  const fit: SettledLegRecord[] = [];
  const holdout: SettledLegRecord[] = [];
  for (const r of legs) {
    if (r.result === "void") continue;
    if (r.slateDate >= HOLDOUT_FIRST_SLATE) holdout.push(r);
    else fit.push(r);
  }
  return { fit, holdout };
}

export function settledLegEvalGroup(r: SettledLegRecord): CalibrationEvalGroup | null {
  if (r.market === "pts" && r.angle === "angle") return "pts_angle";
  if (r.market === "reb" && r.rungBucket === "<=0" && r.angle === "plain") {
    return "reb_near_line";
  }
  if (r.rungBucket === "+2" || r.rungBucket === "+3+") return "rung_2plus";
  return null;
}

function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function calibratedProbability(
  r: SettledLegRecord,
  file: CalibrationLatestFile | null
): number {
  if (!file?.cells?.length || file.disabledReason) return r.modelProbability;
  return applySettledLegCellCalibration(
    r.modelProbability,
    r.market as Market,
    r.rungBucket,
    r.angle,
    file
  );
}

function summarizeGroup(
  group: CalibrationEvalGroup,
  split: CalibrationSplit,
  rows: SettledLegRecord[],
  file: CalibrationLatestFile | null
): CalibrationGroupRow | null {
  const pool =
    group === "all_core"
      ? rows.filter((r) => r.market === "pts" || r.market === "reb" || r.market === "ast")
      : rows.filter((r) => settledLegEvalGroup(r) === group);
  const hits = pool.filter((r) => r.result === "hit");
  if (!pool.length) return null;
  const hitRate = hits.length / pool.length;
  const meanModelP = mean(pool.map((r) => r.modelProbability));
  const meanCalibratedP = mean(pool.map((r) => calibratedProbability(r, file)));
  return {
    group,
    split,
    n: pool.length,
    hitRate: Math.round(hitRate * 1000) / 1000,
    meanModelP: Math.round(meanModelP * 1000) / 1000,
    meanCalibratedP: Math.round(meanCalibratedP * 1000) / 1000,
    gapModelPp: Math.round((hitRate - meanModelP) * 1000) / 10,
    gapCalibratedPp: Math.round((hitRate - meanCalibratedP) * 1000) / 10,
  };
}

export function evaluateSettledCalibrationHoldout(
  legs: SettledLegRecord[],
  holdoutFirst = HOLDOUT_FIRST_SLATE
): {
  holdoutFirst: string;
  fitFile: CalibrationLatestFile;
  rows: CalibrationGroupRow[];
} {
  const fitPool: SettledLegRecord[] = [];
  const holdoutPool: SettledLegRecord[] = [];
  for (const r of legs) {
    if (r.result === "void") continue;
    if (r.slateDate >= holdoutFirst) holdoutPool.push(r);
    else fitPool.push(r);
  }
  const fitFile = fitSettledLegCalibration(fitPool);
  const groups: CalibrationEvalGroup[] = [
    "pts_angle",
    "reb_near_line",
    "rung_2plus",
    "all_core",
  ];
  const rows: CalibrationGroupRow[] = [];
  for (const g of groups) {
    const fitRow = summarizeGroup(g, "fit", fitPool, null);
    if (fitRow) rows.push(fitRow);
    const holdRow = summarizeGroup(g, "holdout", holdoutPool, fitFile);
    if (holdRow) rows.push(holdRow);
  }
  return { holdoutFirst, fitFile, rows };
}

export function formatCalibrationHoldoutTable(rows: CalibrationGroupRow[]): string {
  const lines = [
    "| Group | Split | n | Hit% | Mean model p | Gap (model) pp | Mean calibrated p | Gap (cal) pp |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const r of rows) {
    const showCal = r.split === "holdout";
    const calP = showCal ? `${(r.meanCalibratedP * 100).toFixed(1)}%` : "—";
    const calGap = showCal
      ? `${r.gapCalibratedPp >= 0 ? "+" : ""}${r.gapCalibratedPp.toFixed(1)}`
      : "—";
    lines.push(
      `| ${r.group} | ${r.split} | ${r.n} | ${(r.hitRate * 100).toFixed(1)}% | ${(r.meanModelP * 100).toFixed(1)}% | ${r.gapModelPp >= 0 ? "+" : ""}${r.gapModelPp.toFixed(1)} | ${calP} | ${calGap} |`
    );
  }
  return lines.join("\n");
}