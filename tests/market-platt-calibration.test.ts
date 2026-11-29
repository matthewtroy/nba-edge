import { describe, expect, it } from "vitest";
import type { HistoryLeg } from "../lib/types";
import { calibratedProbability, fitPlattForMarket } from "../lib/market-platt-calibration";

function leg(p: number, hit: boolean, market = "pts"): HistoryLeg {
  return {
    id: `x-${p}`,
    date: "2026-11-26",
    playerId: "p",
    market,
    line: 10,
    result: hit ? "hit" : "miss",
    probability: p,
  } as HistoryLeg;
}

describe("market Platt calibration", () => {
  it("fits slope with shrink when n≥8", () => {
    const legs = [
      ...Array.from({ length: 6 }, (_, i) => leg(0.7, true)),
      ...Array.from({ length: 6 }, (_, i) => leg(0.4, false)),
    ];
    const fit = fitPlattForMarket(legs, "pts");
    expect(fit).not.toBeNull();
    expect(fit!.n).toBe(12);
    expect(fit!.shrink).toBeGreaterThan(0);
    const adj = calibratedProbability(fit!, 0.65);
    expect(adj).toBeGreaterThan(0);
    expect(adj).toBeLessThan(1);
  });
});