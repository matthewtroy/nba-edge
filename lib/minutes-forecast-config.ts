/**
 * When false, live model projections / probs / picks / tiers / official / SGMs
 * and user-facing leg reasons skip minutes-forecast + role-adjusted projection
 * (pre-356aa48 path). Forecast still runs for admin, spot:check, minutes:validate, evidence.
 */
export const MINUTES_FORECAST_LIVE = false;

export function minutesForecastLiveEnabled(): boolean {
  return MINUTES_FORECAST_LIVE;
}
