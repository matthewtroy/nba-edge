import { describe, expect, it } from "vitest";
import { scoutBudgetAdminLine, scoutPipelineStatusLine } from "../lib/scout-admin-banner";
import type { SlateGame } from "../lib/types";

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
    expect(line).toMatch(/Scout 240\/7200/);
    expect(line).toMatch(/Odds API 5200/);
  });

  it("formats scouting pipeline status for target slate", () => {
    const prior: SlateGame[] = [
      {
        id: "g1",
        startTime: "2026-12-02T08:00:00.000Z",
        startTimeSydney: "7:00 pm",
        homeTeam: "H",
        awayTeam: "A",
        homeTeamId: "1",
        awayTeamId: "2",
        homeB2B: false,
        awayB2B: false,
        status: "final",
      },
    ];
    const line = scoutPipelineStatusLine({
      targetSlateDate: "2026-12-03",
      meta: {
        version: 1,
        month: "2026-12",
        creditsUsed: 80,
        pullCount: 1,
        pullSlotsTargetSlateDate: "2026-12-03",
        pullSlotsToday: ["first"],
        scoutOpenedAt: "2026-12-02T08:31:00.000Z",
        scoutOpenReason: "last game final",
      },
      priorSlate: prior,
      now: new Date("2026-12-02T09:00:00.000Z"),
    });
    expect(line).toMatch(/Scouting 3 Dec/);
    expect(line).toMatch(/pulls 1\/3/);
    expect(line).toMatch(/last game final/);
  });
});