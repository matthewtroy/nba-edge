import { describe, expect, it } from "vitest";
import {
  MINUTES_FORECAST_LIVE,
  minutesForecastLiveEnabled,
} from "../lib/minutes-forecast-config";

describe("MINUTES_FORECAST_LIVE shadow flag", () => {
  it("is false for tonight publish (pre-356aa48 live path)", () => {
    expect(MINUTES_FORECAST_LIVE).toBe(false);
    expect(minutesForecastLiveEnabled()).toBe(false);
  });
});