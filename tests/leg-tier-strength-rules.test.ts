import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  LEG_TIER_STRENGTH_THRESHOLDS,
  classifyLegTier,
  legTierExplanationLine,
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
    probability: 0.5,
    modelProbability: 0.5,
    fairPrice: 2,
    takeAt: 2.16,
    tags: [],
    reasons: [],
    recentTenVsLine: Array(10).fill("hit") as ("hit" | "miss")[],
    ...over,
  };
}

function withStrength(l: PickLeg, score: number, play = "R3"): PickLeg {
  return {
    ...l,
    tags: [...l.tags.filter((t) => !t.startsWith(PLAYBOOK_TAG_PREFIX)), `${PLAYBOOK_TAG_PREFIX}${play}`],
    signals: {
      ...l.signals,
      context: { ...l.signals?.context, angleStrength: String(score) },
    },
  };
}

describe("strength-based leg tiers", () => {
  it("exports strength tier config", () => {
    expect(LEG_TIER_STRENGTH_THRESHOLDS.bronzeMinStrength).toBe(28);
    expect(LEG_TIER_STRENGTH_THRESHOLDS.cardMinPriceVsFair).toBe(-0.05);
    expect(LEG_TIER_STRENGTH_THRESHOLDS.radiantMinModelP).toBe(0.45);
  });

  it("no-angle high EV leg stays untiered", () => {
    const l = leg({
      fairPrice: 2,
      bestPrice: 2.5,
      bookiePrices: { Neds: 2.5 },
      modelProbability: 0.62,
      probability: 0.62,
    });
    expect(classifyLegTier(l, "Neds")).toBe("none");
  });

  it("72 strength @ 10% edge → Radiant", () => {
    const l = withStrength(
      leg({
        fairPrice: 2,
        bestPrice: 2.2,
        bookiePrices: { Neds: 2.2 },
        modelProbability: 0.48,
        probability: 0.48,
      }),
      72
    );
    expect(classifyLegTier(l, "Neds", { strengthScore: 72 })).toBe("radiant");
  });

  it("55 strength @ 9% edge → Diamond", () => {
    const l = withStrength(
      leg({
        fairPrice: 2,
        bestPrice: 2.18,
        bookiePrices: { Neds: 2.18 },
        modelProbability: 0.4,
        probability: 0.4,
      }),
      55
    );
    expect(classifyLegTier(l, "Neds", { strengthScore: 55 })).toBe("diamond");
  });

  it("40 strength at fair → Bronze", () => {
    const l = withStrength(
      leg({
        fairPrice: 2,
        bestPrice: 2.01,
        bookiePrices: { Neds: 2.01 },
        modelProbability: 0.38,
        probability: 0.38,
      }),
      40
    );
    expect(classifyLegTier(l, "Neds", { strengthScore: 40 })).toBe("bronze");
  });

  it("$6.50 price caps strength 80 at Bronze", () => {
    const l = withStrength(
      leg({
        fairPrice: 5.5,
        bestPrice: 6.5,
        bookiePrices: { Neds: 6.5 },
        modelProbability: 0.55,
        probability: 0.55,
      }),
      80
    );
    expect(classifyLegTier(l, "Neds", { strengthScore: 80 })).toBe("bronze");
  });

  it("leg tier explanation omits raw strength number", () => {
    const l = withStrength(leg({ bestPrice: 2.2, bookiePrices: { Neds: 2.2 }, fairPrice: 2 }), 72);
    const line = legTierExplanationLine("radiant", l, "Neds");
    expect(line).toMatch(/Radiant/);
    expect(line).not.toMatch(/\b72\b/);
  });
});

describe("angle board row", () => {
  it("does not render strength badge", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/AngleBoard.tsx"),
      "utf8"
    );
    expect(src).not.toMatch(/angle-strength/);
  });
});