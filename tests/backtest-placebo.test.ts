import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import type { SettledAngleRow } from "../lib/angle-history-mapper";
import {
  baselineOverBuckets,
  medianDeVigMarketP,
  priceBucketLabel,
} from "../lib/backtest-placebo";

describe("backtest-placebo", () => {
  it("medianDeVigMarketP uses median implied", () => {
    const p = medianDeVigMarketP({ a: 2, b: 2.2, c: 1.9 });
    expect(p).toBeGreaterThan(0.3);
    expect(p).toBeLessThan(0.55);
  });

  it("baselineOverBuckets groups overs by price", () => {
    const picks: PickLeg[] = [
      {
        id: "1",
        gameId: "g",
        team: "A",
        opponent: "B",
        playerId: "p",
        playerName: "P",
        headshotUrl: "",
        market: "pts",
        line: 10,
        probability: 0.5,
        fairPrice: 2,
        takeAt: 2,
        bestPrice: 2.1,
        tags: [],
        reasons: [],
      },
    ];
    const rows: SettledAngleRow[] = [
      {
        id: "1",
        date: "2026-11-28",
        market: "pts",
        line: 10,
        result: "hit",
        modelP: 0.5,
        profitUnits: 1.1,
        classification: { officialOk: false, priceOnly: true, angles: [], peckingBlocked: false },
        matchedPick: true,
      },
    ];
    const buckets = baselineOverBuckets({ picks, rows });
    expect(buckets[0]!.bucket).toBe(priceBucketLabel(2.1));
    expect(buckets[0]!.roi).toBeCloseTo(1.1);
  });
});