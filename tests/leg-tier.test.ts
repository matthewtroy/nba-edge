import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  LEG_TIER_THRESHOLDS,
  classifyLegTier,
  legTierEv,
  regressedHitRateAtLine,
  tierEffectiveProbability,
  tierEvPrice,
} from "../lib/leg-tier";

function leg(over: Partial<PickLeg> = {}): PickLeg {
  return {
    id: "test",
    gameId: "g1",
    team: "A",
    opponent: "B",
    playerId: "p1",
    playerName: "Player",
    headshotUrl: "",
    market: "pts",
    line: 10,
    probability: 0.65,
    modelProbability: 0.72,
    fairPrice: 1.45,
    takeAt: 1.57,
    tags: [],
    reasons: [],
    bookiePrices: { Neds: 1.82 },
    bestPrice: 1.82,
    bestBookie: "Neds",
    recentTenVsLine: ["hit", "hit", "hit", "hit", "hit", "hit", "hit", "miss", "miss", "miss"],
    ...over,
  };
}

describe("leg-tier regression and min p", () => {
  it("regresses L10 hit rate toward 0.5", () => {
    const rate = regressedHitRateAtLine(leg());
    expect(rate).not.toBeNull();
    expect(rate!).toBeGreaterThan(0.5);
    expect(rate!).toBeLessThan(0.72);
  });

  it("tier p is min(model, regressed) when sample exists", () => {
    const pHigh = leg({ modelProbability: 0.85, probability: 0.85 });
    expect(tierEffectiveProbability(pHigh)).toBeLessThan(0.85);
    const pLow = leg({ modelProbability: 0.4, probability: 0.4 });
    expect(tierEffectiveProbability(pLow)).toBe(0.4);
  });
});

describe("leg-tier EV and thresholds", () => {
  it("exports v2 threshold config", () => {
    expect(LEG_TIER_THRESHOLDS.radiant).toEqual({ minP: 0.55, minEv: 0.1 });
    expect(LEG_TIER_THRESHOLDS.diamond).toEqual({ minP: 0.45, minEv: 0.07 });
    expect(LEG_TIER_THRESHOLDS.bronze).toEqual({ minP: 0.33, minEv: 0.04 });
  });

  it("uses take-at for Q1 EV price", () => {
    const q1 = leg({ market: "q1pts", takeAt: 1.65, fairPrice: 1.4 });
    expect(tierEvPrice(q1)).toBe(1.65);
  });

  it("Radiant when p≥0.55 and EV≥0.10", () => {
    const l = leg({
      modelProbability: 0.62,
      probability: 0.62,
      bestPrice: 1.82,
      bookiePrices: { Neds: 1.82 },
      recentTenVsLine: Array(10).fill("hit") as ("hit" | "miss")[],
    });
    expect(legTierEv(l, "Neds")!).toBeGreaterThanOrEqual(0.1);
    expect(classifyLegTier(l, "Neds")).toBe("radiant");
  });

  it("Diamond when p≥0.45 and EV≥0.07", () => {
    const l = leg({
      modelProbability: 0.5,
      probability: 0.5,
      bestPrice: 2.14,
      bookiePrices: { Neds: 2.14 },
      recentTenVsLine: Array(10).fill("hit") as ("hit" | "miss")[],
    });
    expect(classifyLegTier(l, "Neds")).toBe("diamond");
  });

  it("Bronze when p≥0.33 and EV≥0.04", () => {
    const l = leg({
      modelProbability: 0.38,
      probability: 0.38,
      bestPrice: 2.74,
      bookiePrices: { Neds: 2.74 },
      recentTenVsLine: undefined,
    });
    const ev = legTierEv(l, "Neds")!;
    expect(ev).toBeGreaterThanOrEqual(0.04);
    expect(classifyLegTier(l, "Neds")).toBe("bronze");
  });

  it("none when EV below Bronze gate", () => {
    const l = leg({
      modelProbability: 0.4,
      probability: 0.4,
      fairPrice: 2.5,
      takeAt: 2.55,
      bestPrice: 2.56,
      bookiePrices: { Neds: 2.56 },
      recentTenVsLine: undefined,
    });
    expect(legTierEv(l, "Neds")!).toBeLessThan(0.04);
    expect(classifyLegTier(l, "Neds")).toBe("none");
  });

  it("none without edge or thresholds", () => {
    const l = leg({
      modelProbability: 0.35,
      probability: 0.35,
      fairPrice: 2.86,
      takeAt: 3.09,
      bestPrice: 1.2,
      bookiePrices: { Neds: 1.2 },
    });
    expect(classifyLegTier(l, "Neds")).toBe("none");
  });
});