import { describe, expect, it } from "vitest";
import {
  aggregateH2hCalibrationBuckets,
  H2H_CALIBRATION_MIN_LEGS,
} from "../lib/h2h-calibration";

describe("h2h calibration buckets", () => {
  it("buckets legs with n≥3 display by h2h hit rate", () => {
    const legs = [
      {
        probability: 0.7,
        result: "won" as const,
        h2hSnapshot: {
          n: 3,
          nDisplay: 3,
          hits: 0,
          qualifyingSeasons: [2026],
          appliedWeight: 0.03,
          lineupDiscountedGames: 0,
        },
      },
      {
        probability: 0.72,
        result: "lost" as const,
        h2hSnapshot: {
          n: 4,
          nDisplay: 4,
          hits: 2,
          qualifyingSeasons: [2026],
          appliedWeight: 0.03,
          lineupDiscountedGames: 0,
        },
      },
    ];
    const rows = aggregateH2hCalibrationBuckets(legs);
    const low = rows.find((r) => r.bucket === "low");
    const mid = rows.find((r) => r.bucket === "mid");
    expect(low?.legs).toBe(1);
    expect(mid?.legs).toBe(1);
    expect(low?.legs).toBeLessThan(H2H_CALIBRATION_MIN_LEGS);
    expect(low?.note).toBe("not enough data");
    expect(low?.avgModelP).toBeNull();
  });
});