import type { SlateGame } from "./types.js";
import { planScoreboardSlates } from "./slate-retention.js";
import {
  filterSlateToNextSydney,
  slateTipDateFromGames,
} from "./slate-today.js";

export {
  isFinalSlateGame,
  slateAllFinal,
  slateLastTipMs,
} from "./scout-slate-status.js";

/** Games on the Sydney calendar day wrapping up before the next slate opens. */
export function scoutPriorSlateGames(merged: SlateGame[], now = new Date()): SlateGame[] {
  const plan = planScoreboardSlates(merged, now);
  return plan.today;
}

export function scoutTargetSlateDate(merged: SlateGame[], now = new Date()): string | null {
  const next = filterSlateToNextSydney(merged, now);
  return slateTipDateFromGames(next);
}

export function scoutTargetSlateGames(merged: SlateGame[], now = new Date()): SlateGame[] {
  return filterSlateToNextSydney(merged, now);
}