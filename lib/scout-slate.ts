import type { SlateGame } from "./types.js";
import {
  loadPersistedSlate,
  pipelineSydneyDates,
  planScoreboardSlates,
} from "./slate-retention.js";
import {
  filterSlateToNextSydney,
  slateTipDateFromGames,
} from "./slate-today.js";

export {
  isFinalSlateGame,
  slateAllFinal,
  slateLastTipMs,
} from "./scout-slate-status.js";

/**
 * Prior slate for scout window: live scoreboard today, else persisted Sydney today
 * (same source as CI `loadExternalTickContext` and run-live after scoreboard merge).
 */
export function resolveScoutPriorSlateGames(
  dataRoot: string,
  liveMerged: SlateGame[],
  now = new Date()
): SlateGame[] {
  const fromBoard = planScoreboardSlates(liveMerged, now).today;
  if (fromBoard.length) return fromBoard;
  const { todayYmd } = pipelineSydneyDates(now);
  return loadPersistedSlate(dataRoot, todayYmd);
}

/** Games on the Sydney calendar day wrapping up before the next slate opens. */
export function scoutPriorSlateGames(
  merged: SlateGame[],
  now = new Date(),
  dataRoot?: string
): SlateGame[] {
  if (dataRoot) return resolveScoutPriorSlateGames(dataRoot, merged, now);
  return planScoreboardSlates(merged, now).today;
}

export function scoutTargetSlateDate(merged: SlateGame[], now = new Date()): string | null {
  const next = filterSlateToNextSydney(merged, now);
  return slateTipDateFromGames(next);
}

export function scoutTargetSlateGames(merged: SlateGame[], now = new Date()): SlateGame[] {
  return filterSlateToNextSydney(merged, now);
}