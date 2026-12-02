import { SCOUT_API_CREDITS_FLOOR } from "./scout-budget-ui.js";

/** Pre-tip odds pulls respect the API remaining floor; scout monthly cap does not apply. */
export function pretipPullAllowed(
  apiRemaining: number | undefined,
  pullCredits: number
): boolean {
  if (pullCredits <= 0) return true;
  if (apiRemaining == null) return true;
  return apiRemaining - pullCredits >= SCOUT_API_CREDITS_FLOOR;
}