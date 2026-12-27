import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import { milestoneBlendedProbability, milestoneLegPricing } from "../lib/milestone-fair-price";

const row = (over: Partial<PlayerGameLog>): PlayerGameLog => ({
  date: "2026-12-01",
  gameId: over.gameId ?? "g",
  minutes: 32,
  pts: 12,
  reb: 11,
  ast: 4,
  threes: 1,
  ...over,
});

describe("milestone fair price", () => {
  it("insufficient sample: no fair price, explicit reason", () => {
    const mp = milestoneLegPricing(0.15, [row({})], "dd", 1.08);
    expect(mp.sufficient).toBe(false);
    expect(mp.fair).toBe(0);
    expect(mp.insufficientReason).toBe("Not enough data");
  });

  it("blends season projection with log DD rate when enough games", () => {
    const logs = Array.from({ length: 10 }, (_, i) =>
      row({
        gameId: `g${i}`,
        pts: i < 2 ? 22 : 8,
        reb: i < 2 ? 12 : 4,
        ast: 3,
      })
    );
    const season = 0.04;
    const { p, sufficient } = milestoneBlendedProbability(season, logs, "dd");
    expect(sufficient).toBe(true);
    expect(p).toBeGreaterThan(season);
    const mp = milestoneLegPricing(season, logs, "dd", 1.08);
    expect(mp.sufficient).toBe(true);
    expect(mp.fair).toBeGreaterThan(2);
    expect(mp.fair).toBeLessThan(50);
  });
});