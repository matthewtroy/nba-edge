import { describe, expect, it } from "vitest";
import { applyContextAdjustments } from "../lib/context";

describe("blowout from spread", () => {
  it("flags blowoutRisk at |spread| ≥ 9", () => {
    const out = applyContextAdjustments(
      { pts: 20, reb: 5, ast: 5, threes: 2, minutes: 32 },
      { spread: -9 }
    );
    expect(out.blowoutRisk).toBe(true);
  });

  it("no blowout below 9", () => {
    const out = applyContextAdjustments(
      { pts: 20, reb: 5, ast: 5, threes: 2, minutes: 32 },
      { spread: -8.5 }
    );
    expect(out.blowoutRisk).toBe(false);
  });
});