import { describe, expect, it } from "vitest";
import { scoutBudgetAdminLine } from "../lib/scout-admin-banner";

describe("scout admin banner", () => {
  it("shows scout used/cap and API remaining", () => {
    const line = scoutBudgetAdminLine(
      {
        version: 1,
        month: "2026-12",
        creditsUsed: 240,
        pullCount: 3,
        apiCreditsRemaining: 5200,
      },
      5200
    );
    expect(line).toMatch(/Scout 240\/6000/);
    expect(line).toMatch(/Odds API 5200/);
  });
});