import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import { repairPtsFromShotVolume } from "../lib/game-log-pts-repair";
import { detectSuspectStats } from "../lib/game-log-suspect";

describe("game log pts repair", () => {
  it("estimates pts from FGA/FTA when minutes present", () => {
    const log: PlayerGameLog = {
      date: "2026-11-22",
      gameId: "401",
      minutes: 35,
      pts: null,
      reb: 5,
      ast: 4,
      threes: 2,
      fga: 14,
      fta: 4,
    };
    expect(detectSuspectStats(log)).toContain("pts");
    const fixed = repairPtsFromShotVolume(log);
    expect(fixed?.pts).toBeGreaterThan(8);
    expect(detectSuspectStats(fixed!)).not.toContain("pts");
  });
});