import { describe, expect, it } from "vitest";
import { cardTierFromLegTiers, roundTierAverage } from "../lib/card-tier";
import type { LegTier } from "../lib/leg-tier";

describe("card-tier averaging", () => {
  it("rounds nearest with tie down", () => {
    expect(roundTierAverage(2.5)).toBe(2);
    expect(roundTierAverage(3.67)).toBe(4);
    expect(roundTierAverage(2.4)).toBe(2);
  });

  it("Radiant×2 + Diamond → Radiant", () => {
    const tiers: LegTier[] = ["radiant", "radiant", "diamond"];
    expect(cardTierFromLegTiers(tiers)).toBe("radiant");
  });

  it("Radiant + none → Bronze", () => {
    const tiers: LegTier[] = ["radiant", "none"];
    expect(cardTierFromLegTiers(tiers)).toBe("bronze");
  });

  it("all none legs → no card tier", () => {
    expect(cardTierFromLegTiers(["none", "none"])).toBeNull();
  });
});