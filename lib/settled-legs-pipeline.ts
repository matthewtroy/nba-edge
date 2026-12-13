import type { PickLeg } from "./types.js";
import type { GradedProjectionLeg } from "./graded-leg.js";
import {
  appendSettledLegsJsonl,
  readAllSettledLegs,
} from "./settled-legs-store.js";
import { settledLegRecordFromGraded } from "./settled-leg-record.js";
import {
  fitSettledLegCalibration,
  formatSettledCalibrationTable,
  writeCalibrationLatestFile,
} from "./settled-leg-calibration.js";

export function recordsFromSlateGrade(
  slateDate: string,
  picks: PickLeg[],
  graded: GradedProjectionLeg[]
): import("./settled-leg-record.js").SettledLegRecord[] {
  const pickById = new Map(picks.map((p) => [p.id, p]));
  const out: import("./settled-leg-record.js").SettledLegRecord[] = [];
  for (const g of graded) {
    const row = settledLegRecordFromGraded(g, pickById.get(g.id));
    if (row) out.push(row);
  }
  return out;
}

export type SettledLegRecord = import("./settled-leg-record.js").SettledLegRecord;

export function appendAndRefitSettledLegCalibration(
  dataRoot: string,
  newRows: SettledLegRecord[]
): { appended: number; legCount: number; tableMarkdown: string } {
  const appended = appendSettledLegsJsonl(dataRoot, newRows);
  const all = readAllSettledLegs(dataRoot);
  const cal = fitSettledLegCalibration(all);
  writeCalibrationLatestFile(dataRoot, cal);
  return {
    appended,
    legCount: cal.legCount,
    tableMarkdown: formatSettledCalibrationTable(cal.table),
  };
}