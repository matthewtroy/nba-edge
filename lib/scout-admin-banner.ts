import {
  SCOUT_API_CREDITS_FLOOR,
  SCOUT_MONTHLY_CAP_CREDITS,
  type ScoutMetaFile,
} from "./scout-budget-ui.js";

/** Admin Home banner line for scout budget + global API floor. */
export function scoutBudgetAdminLine(
  meta: ScoutMetaFile | null | undefined,
  apiCreditsRemaining?: number
): string | null {
  if (!meta || meta.version !== 1) return null;
  const api = apiCreditsRemaining ?? meta.apiCreditsRemaining;
  const parts = [
    `Scout ${meta.creditsUsed}/${SCOUT_MONTHLY_CAP_CREDITS} credits this month`,
  ];
  if (api != null) {
    parts.push(`Odds API ${api} remaining (floor ${SCOUT_API_CREDITS_FLOOR})`);
  } else {
    parts.push(`Odds API remaining unknown (floor ${SCOUT_API_CREDITS_FLOOR})`);
  }
  if (meta.stopReason) {
    parts.push(`stopped: ${meta.stopReason}`);
  }
  return parts.join(" · ");
}