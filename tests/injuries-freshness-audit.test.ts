import { describe, expect, it } from "vitest";
import {
  VIEWER_INJURIES_LAG_WARN_MS,
  injuriesBranchLagVsOfficialReport,
  maxInjuryRecencyMs,
} from "../lib/injuries-freshness-audit";
import type { InjuryEntry } from "../lib/types";

describe("injuries freshness audit", () => {
  it("max recency from reportTime", () => {
    const rows: InjuryEntry[] = [
      {
        playerId: "1",
        playerName: "A",
        teamId: "1",
        teamName: "T",
        gameId: "g",
        status: "Out",
        source: "NBA Official",
        updatedAt: "2026-12-08T08:00:00.000Z",
        reportTime: "2026-12-08T10:00:00.000Z",
      },
    ];
    expect(maxInjuryRecencyMs(rows)).toBe(Date.parse("2026-12-08T10:00:00.000Z"));
  });

  it("warns when NBA report time leads branch persist by more than 20 minutes", () => {
    const official = Date.parse("2026-12-08T12:00:00.000Z");
    const branchUpdated = official - VIEWER_INJURIES_LAG_WARN_MS - 60_000;
    const rows: InjuryEntry[] = [
      {
        playerId: "1",
        playerName: "A",
        teamId: "1",
        teamName: "T",
        gameId: "g",
        status: "Out",
        source: "ESPN",
        updatedAt: new Date(branchUpdated).toISOString(),
      },
      {
        playerId: "2",
        playerName: "B",
        teamId: "1",
        teamName: "T",
        gameId: "g",
        status: "Out",
        source: "NBA Official",
        updatedAt: new Date(branchUpdated).toISOString(),
        reportTime: new Date(official).toISOString(),
      },
    ];
    const lag = injuriesBranchLagVsOfficialReport({ entries: rows });
    expect(lag.warn).toBe(true);
    expect(lag.lagMinutes).toBeGreaterThan(20);
  });
});