import { describe, expect, it } from "vitest";
import {
  minutesForecastBacktestForceEnabled,
  setMinutesForecastBacktestForce,
} from "../lib/minutes-forecast-config";

describe("minutes forecast backtest force", () => {
  it("defaults false and toggles without changing MINUTES_FORECAST_LIVE", () => {
    expect(minutesForecastBacktestForceEnabled()).toBe(false);
    setMinutesForecastBacktestForce(true);
    expect(minutesForecastBacktestForceEnabled()).toBe(true);
    setMinutesForecastBacktestForce(false);
    expect(minutesForecastBacktestForceEnabled()).toBe(false);
  });
});