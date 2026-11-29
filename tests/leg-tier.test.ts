import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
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
  it("uses take-at for Q1 EV price", () => {
    const q1 = leg({ market: "q1pts", takeAt: 1.65, fairPrice: 1.4 });
    expect(tierEvPrice(q1)).toBe(1.65);
  });

  it("Radiant when p≥0.6 and EV≥0.15", () => {
    const l = leg({
      modelProbability: 0.68,
      probability: 0.68,
      bestPrice: 1.9,
      bookiePrices: { Neds: 1.9 },
      recentTenVsLine: Array(10).fill("hit") as ("hit" | "miss")[],
    });
    expect(legTierEv(l, "Neds")!).toBeGreaterThanOrEqual(0.15);
    expect(classifyLegTier(l, "Neds")).toBe("radiant");
  });

  it("Diamond when p≥0.5 and EV≥0.10", () => {
    const l = leg({
      modelProbability: 0.55,
      probability: 0.55,
      bestPrice: 2.05,
      bookiePrices: { Neds: 2.05 },
      recentTenVsLine: Array(10).fill("hit") as ("hit" | "miss")[],
    });
    expect(classifyLegTier(l, "Neds")).toBe("diamond");
  });

  it("Gold via high p low EV path", () => {
    const l = leg({
      modelProbability: 0.75,
      probability: 0.75,
      bestPrice: 1.38,
      bookiePrices: { Neds: 1.38 },
      recentTenVsLine: Array(10).fill("hit") as ("hit" | "miss")[],
    });
    const ev = legTierEv(l, "Neds")!;
    expect(ev).toBeGreaterThanOrEqual(0.03);
    expect(ev).toBeLessThan(0.08);
    expect(classifyLegTier(l, "Neds")).toBe("gold");
  });

  it("Bronze when edge passes but EV tier misses", () => {
    const l = leg({
      modelProbability: 0.45,
      probability: 0.45,
      fairPrice: 2.2,
      takeAt: 2.38,
      bestPrice: 2.39,
      bookiePrices: { Neds: 2.39 },
      recentTenVsLine: undefined,
    });
    expect(legTierEv(l, "Neds")!).toBeLessThan(0.08);
    expect(classifyLegTier(l, "Neds")).toBe("bronze");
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