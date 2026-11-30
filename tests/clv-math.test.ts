import { describe, expect, it } from "vitest";
import { betClvFromLegRatios, legBeatClose, legClvRatio } from "../lib/clv-math";

describe("CLV maths", () => {
  it("leg CLV = published/closing − 1", () => {
    expect(legClvRatio(2.1, 1.85)).toBeCloseTo(2.1 / 1.85 - 1, 5);
    expect(legClvRatio(2.4, 2.1)).toBeCloseTo(0.142857, 3);
    expect(((legClvRatio(2.4, 2.1)! * 100).toFixed(1))).toBe("14.3");
  });

  it("bet CLV is product of price ratios minus 1", () => {
    expect(betClvFromLegRatios([2.1 / 1.85, 1.5 / 1.4])).toBeCloseTo(
      (2.1 / 1.85) * (1.5 / 1.4) - 1,
      5
    );
  });

  it("beat close when published above closing", () => {
    expect(legBeatClose(2.1, 1.85)).toBe(true);
    expect(legBeatClose(1.8, 1.9)).toBe(false);
  });
});