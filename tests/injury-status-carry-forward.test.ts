import { describe, expect, it } from "vitest";
import {
  applyInjuryStatusCarryForward,
  clampUnconfirmedInjuryUpgrade,
} from "../lib/injury-status-carry-forward";
import { AWAITING_OFFICIAL_REPORT_FLAG } from "../lib/injury-admin-flags";
import { injuryAlertsSinceLock } from "../lib/injury-alerts";
import type { InjuryEntry } from "../lib/types";

describe("injury status carry-forward", () => {
  it("keeps Out when ESPN drops the row before a new official report", () => {
    const previous: InjuryEntry[] = [
      {
        playerId: "1",
        playerName: "Player A",
        teamId: "10",
        teamName: "T",
        gameId: "g",
        status: "Out",
        source: "ESPN",
        updatedAt: "2026-12-22T10:00:00.000Z",
      },
    ];
    const out = applyInjuryStatusCarryForward(previous, [], "2026-12-23T10:00:00.000Z");
    expect(out).toHaveLength(1);
    expect(out[0]?.status).toBe("Out");
    expect(out[0]?.adminFlags).toContain(AWAITING_OFFICIAL_REPORT_FLAG);
  });

  it("allows explicit NBA Official upgrade", () => {
    const prev: InjuryEntry = {
      playerId: "1",
      playerName: "Player A",
      teamId: "10",
      teamName: "T",
      gameId: "g",
      status: "Out",
      source: "ESPN",
      updatedAt: "2026-12-22T10:00:00.000Z",
    };
    const official: InjuryEntry = {
      ...prev,
      status: "Available",
      source: "NBA Official",
      updatedAt: "2026-12-23T10:00:00.000Z",
    };
    expect(clampUnconfirmedInjuryUpgrade(official, prev).status).toBe("Available");
  });

  it("blocks ESPN-only Questionable upgrade from Out", () => {
    const prev: InjuryEntry = {
      playerId: "1",
      playerName: "Player A",
      teamId: "10",
      teamName: "T",
      gameId: "g",
      status: "Out",
      source: "NBA Official",
      updatedAt: "2026-12-22T10:00:00.000Z",
    };
    const espn: InjuryEntry = {
      ...prev,
      status: "Questionable",
      source: "ESPN",
      updatedAt: "2026-12-23T10:00:00.000Z",
    };
    const clamped = clampUnconfirmedInjuryUpgrade(espn, prev);
    expect(clamped.status).toBe("Out");
    expect(clamped.adminFlags).toContain(AWAITING_OFFICIAL_REPORT_FLAG);
  });

  it("does not emit upgrade alerts for awaiting-report rows", () => {
    const locked: InjuryEntry[] = [
      {
        playerId: "1",
        playerName: "Player A",
        teamId: "10",
        teamName: "T",
        gameId: "g",
        status: "Out",
        source: "NBA Official",
        updatedAt: "2026-12-22T10:00:00.000Z",
      },
    ];
    const current: InjuryEntry[] = [
      {
        ...locked[0]!,
        status: "Questionable",
        source: "ESPN",
        adminFlags: [AWAITING_OFFICIAL_REPORT_FLAG],
      },
    ];
    expect(injuryAlertsSinceLock(locked, current)).toEqual([]);
  });
});