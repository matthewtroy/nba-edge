import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import {
  MILESTONE_FAIR_PRICE_CAP,
  milestoneBlendedProbability,
  milestoneFairAndTake,
} from "../lib/milestone-fair-price";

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
  it("caps extreme fair prices below bookie range", () => {
    const mf = milestoneFairAndTake(0.002, true, 1.08);
    expect(mf.fairUnavailable).toBe(true);
    const ok = milestoneFairAndTake(0.12, true, 1.08);
    expect(ok.fair).toBeLessThanOrEqual(MILESTONE_FAIR_PRICE_CAP);
    expect(ok.fair).toBeGreaterThan(5);
  });

  it("blends model p with empirical DD rate when enough logs", () => {
    const logs = Array.from({ length: 10 }, (_, i) =>
      row({
        gameId: `g${i}`,
        pts: i < 2 ? 22 : 8,
        reb: i < 2 ? 12 : 4,
        ast: 3,
      })
    );
    const { p, sufficient } = milestoneBlendedProbability(0.04, logs, "dd");
    expect(sufficient).toBe(true);
    expect(p).toBeGreaterThan(0.04);
    expect(p).toBeLessThan(0.35);
  });
});