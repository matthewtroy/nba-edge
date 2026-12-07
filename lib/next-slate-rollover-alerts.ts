import fs from "fs";
import path from "path";
import type { DataIndexFile } from "./data-index.js";
import { sydneyDateString } from "./official-card-time.js";
import { pipelineSydneyDates, planScoreboardSlates } from "./slate-retention.js";
import { forwardSlateMetadataFromGames } from "./index-forward-scan.js";
import { slateAllFinal } from "./scout-slate-status.js";
import type { SlateGame } from "./types.js";
import { sydneyTipDate } from "./slate-today.js";

const ROLLOVER_GRACE_MS = 30 * 60_000;

function latestFinalObservedMs(slate: SlateGame[]): number | null {
  const fromFinalAt = slate
    .map((g) => Date.parse(g.finalAt ?? ""))
    .filter(Number.isFinite);
  if (fromFinalAt.length === slate.length && fromFinalAt.length) {
    return Math.max(...fromFinalAt);
  }
  const fromTip = slate
    .map((g) => Date.parse(g.startTime))
    .filter(Number.isFinite);
  if (!fromTip.length) return null;
  return Math.max(...fromTip) + 3 * 3_600_000;
}

export function expectedNextSlateFolderYmd(merged: SlateGame[], now: Date): string | null {
  const fromPlan = planScoreboardSlates(merged, now).tomorrow;
  if (fromPlan.length) return sydneyTipDate(fromPlan[0]!.startTime);
  return forwardSlateMetadataFromGames(merged, now)?.nextSlateDate ?? null;
}

export function nextSlateFolderExists(dataRoot: string, ymd: string): boolean {
  const dir = path.join(dataRoot, ymd);
  return fs.existsSync(path.join(dir, "slate.json"));
}

/** Viewer Sydney today/tomorrow ahead of index todayDate/tomorrowDate. */
export function indexDatesLagSydney(index: DataIndexFile | null, now: Date): boolean {
  if (!index) return false;
  const { todayYmd, tomorrowYmd } = pipelineSydneyDates(now);
  if (index.todayDate && index.todayDate < todayYmd) return true;
  if (index.tomorrowDate && index.tomorrowDate < tomorrowYmd) return true;
  return false;
}

export function indexTodayDateLagDays(index: DataIndexFile | null, now: Date): number {
  if (!index?.todayDate) return 0;
  const viewerToday = sydneyDateString(now);
  const a = Date.parse(`${index.todayDate}T12:00:00.000Z`);
  const b = Date.parse(`${viewerToday}T12:00:00.000Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

export function nextSlateRolloverAlertLines(input: {
  now: Date;
  dataRoot: string;
  index: DataIndexFile | null;
  priorSlate: SlateGame[];
  expectedNextFolder?: string | null;
}): string[] {
  const lines: string[] = [];
  const lagDays = indexTodayDateLagDays(input.index, input.now);
  if (lagDays > 1) {
    lines.push(
      `::error::index todayDate ${input.index?.todayDate ?? "?"} lags Sydney ${sydneyDateString(input.now)} by ${lagDays} days`
    );
  }

  if (!input.priorSlate.length || !slateAllFinal(input.priorSlate)) return lines;
  const folder = input.expectedNextFolder ?? null;
  if (!folder) return lines;

  const finalMs = latestFinalObservedMs(input.priorSlate);
  if (finalMs == null || input.now.getTime() - finalMs < ROLLOVER_GRACE_MS) return lines;
  if (nextSlateFolderExists(input.dataRoot, folder)) return lines;

  lines.push(
    `::error::prior slate final 30+ min · no folder public/data/${folder} (scout/publish expected)`
  );
  return lines;
}

/** When true, pipeline/run-live must run instead of tip-window sweep-only. */
export function stuckRolloverPipelineReason(input: {
  now: Date;
  dataRoot: string;
  index: DataIndexFile | null;
  priorSlate: SlateGame[];
}): string | null {
  const { todayYmd, tomorrowYmd } = pipelineSydneyDates(input.now);
  if (indexDatesLagSydney(input.index, input.now)) {
    return `index lags Sydney (index ${input.index?.todayDate}/${input.index?.tomorrowDate}, viewer ${todayYmd}/${tomorrowYmd})`;
  }
  if (!input.priorSlate.length || !slateAllFinal(input.priorSlate)) return null;
  const alertLines = nextSlateRolloverAlertLines({
    now: input.now,
    dataRoot: input.dataRoot,
    index: input.index,
    priorSlate: input.priorSlate,
    expectedNextFolder: tomorrowYmd,
  });
  if (alertLines.some((l) => l.includes(`no folder public/data/${tomorrowYmd}`))) {
    return `prior slate final, missing public/data/${tomorrowYmd}`;
  }
  return null;
}