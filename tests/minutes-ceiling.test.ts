import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import { forecastMinuteCeiling } from "../lib/minutes-ceiling";
import { buildTeamMinutesForecast, teamMinutesTotal } from "../lib/minutes-forecast";

function log(min: number, id: string): PlayerGameLog {
  return {
    gameId: id,
    date: "2026-11-20",
    minutes: min,
    pts: 10,
    reb: 5,
    ast: 2,
    threes: 1,
    source: "espn",
  };
}

describe("minutes ceiling", () => {
  it("caps beneficiary below season max + 2 and absolute 40", () => {
    const reedLogs = Array.from({ length: 12 }, (_, i) => log(24, `r${i}`));
    const robinsonLogs = Array.from({ length: 12 }, (_, i) => log(18, `w${i}`));
    const wingLogs = Array.from({ length: 12 }, (_, i) => log(22, `g${i}`));
    const logs = new Map<string, PlayerGameLog[]>([
      ["reed", reedLogs],
      ["robinson", robinsonLogs],
      ["wing", wingLogs],
    ]);
    const fc = buildTeamMinutesForecast({
      teamId: "det",
      gameId: "g1",
      players: [
        { id: "reed", name: "Reed", position: "C", gameLogs: reedLogs },
        { id: "robinson", name: "Robinson", position: "SF", gameLogs: robinsonLogs },
        { id: "wing", name: "Wing", position: "SF", gameLogs: wingLogs },
      ],
      injuries: [
        {
          playerId: "robinson",
          playerName: "Robinson",
          teamId: "det",
          teamName: "Detroit Pistons",
          gameId: "g1",
          status: "Out",
          source: "test",
          updatedAt: "2026-11-30T00:00:00Z",
        },
      ],
      gameLogsByPlayer: logs,
    });
    const reed = fc.get("reed")!;
    const wing = fc.get("wing")!;
    expect(reed.forecastMinutes).toBeLessThanOrEqual(26);
    expect(wing.forecastMinutes).toBeGreaterThanOrEqual(22);
    expect(wing.delta).toBeGreaterThan(0);
    expect(reed.delta).toBeLessThan(4);
    expect(teamMinutesTotal(fc)).toBeLessThanOrEqual(240.5);
  });

  it("soft cap uses p90 + 4", () => {
    const logs = Array.from({ length: 10 }, (_, i) => log(30 + (i % 3), `g${i}`));
    const capOne = forecastMinuteCeiling(logs, 0);
    const capTwo = forecastMinuteCeiling(logs, 2);
    expect(capOne).toBeLessThanOrEqual(40);
    expect(capTwo).toBeLessThanOrEqual(40);
    expect(capTwo).toBeGreaterThanOrEqual(capOne);
  });
});