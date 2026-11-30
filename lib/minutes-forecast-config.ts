/**
 * When false, live model projections / probs / picks / tiers / official / SGMs
 * and user-facing leg reasons skip minutes-forecast + role-adjusted projection
 * (pre-356aa48 path). Forecast still runs for admin, spot:check, minutes:validate, evidence.
 */
export const MINUTES_FORECAST_LIVE = false;

let minutesForecastOverride: boolean | null = null;
/** Backtest EXPERIMENTAL only: apply role/minutes forecast even without injury list gating. */
let minutesForecastBacktestForce = false;

export function setMinutesForecastLiveOverride(v: boolean | null): void {
  minutesForecastOverride = v;
}

export function setMinutesForecastBacktestForce(v: boolean): void {
  minutesForecastBacktestForce = v;
}

export function minutesForecastBacktestForceEnabled(): boolean {
  return minutesForecastBacktestForce;
}

export function minutesForecastLiveEnabled(): boolean {
  return minutesForecastOverride ?? MINUTES_FORECAST_LIVE;
}
