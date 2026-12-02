import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  LEG_TIER_STRENGTH_THRESHOLDS,
  classifyLegTier,
  legTierEv,
  regressedHitRateAtLine,
  tierEffectiveProbability,
  tierEvPrice,
} from "../lib/leg-tier";
import { PLAYBOOK_TAG_PREFIX } from "../lib/playbook/apply";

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
    tags: [`${PLAYBOOK_TAG_PREFIX}R3`],
    reasons: [],
    bookiePrices: { Neds: 1.82 },
    bestPrice: 1.82,
    bestBookie: "Neds",
    signals: { context: { angleStrength: "55" } },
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

describe("leg-tier EV helpers", () => {
  it("exports strength tier config", () => {
    expect(LEG_TIER_STRENGTH_THRESHOLDS.bronzeMinStrength).toBe(35);
  });

  it("uses take-at for Q1 EV price", () => {
    const q1 = leg({ market: "q1pts", takeAt: 1.65, fairPrice: 1.4 });
    expect(tierEvPrice(q1)).toBe(1.65);
  });

  it("legTierEv unchanged for diagnostics", () => {
    const l = leg({ modelProbability: 0.62, probability: 0.62, bestPrice: 1.82 });
    expect(legTierEv(l, "Neds")!).toBeGreaterThan(0);
  });

  it("none without playbook rule", () => {
    const l = leg({ tags: [] });
    expect(classifyLegTier(l, "Neds")).toBe("none");
  });

  it("none when price below fair", () => {
    const l = leg({
      fairPrice: 2.2,
      bestPrice: 2.1,
      bookiePrices: { Neds: 2.1 },
      signals: { context: { angleStrength: "80" } },
    });
    expect(classifyLegTier(l, "Neds")).toBe("none");
  });
});