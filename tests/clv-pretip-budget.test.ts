import { describe, expect, it } from "vitest";
import { pretipPullAllowed } from "../lib/clv-pretip-budget";
import { SCOUT_API_CREDITS_FLOOR } from "../lib/scout-budget-ui";

describe("pretipPullAllowed", () => {
  it("allows pull when remaining unknown", () => {
    expect(pretipPullAllowed(undefined, 12)).toBe(true);
  });

  it("respects 3000 credit floor but not scout monthly cap", () => {
    expect(pretipPullAllowed(SCOUT_API_CREDITS_FLOOR + 10, 10)).toBe(true);
    expect(pretipPullAllowed(SCOUT_API_CREDITS_FLOOR + 5, 10)).toBe(false);
  });
});