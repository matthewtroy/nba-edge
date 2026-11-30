import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog } from "../lib/types";
import { buildTeamMinutesForecast } from "../lib/minutes-forecast";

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

describe("rotation minute floor", () => {
  it("never zeros an available rotation player when teammates are out", () => {
    const mk = (min: number) => Array.from({ length: 10 }, (_, i) => log(min, `g${i}`));
    const logs = new Map<string, PlayerGameLog[]>([
      ["star", mk(32)],
      ["queen", mk(20)],
      ["wing", mk(30)],
      ["guard", mk(28)],
    ]);
    const injuries: InjuryEntry[] = [
      {
        playerId: "star",
        playerName: "Star",
        teamId: "t",
        teamName: "Team",
        gameId: "g1",
        status: "Out",
        source: "test",
        updatedAt: "2026-11-30T00:00:00Z",
      },
    ];
    const fc = buildTeamMinutesForecast({
      teamId: "t",
      gameId: "g1",
      players: [
        { id: "star", name: "Star", position: "F", gameLogs: logs.get("star")! },
        { id: "queen", name: "Queen", position: "C", gameLogs: logs.get("queen")! },
        { id: "wing", name: "Wing", position: "SF", gameLogs: logs.get("wing")! },
        { id: "guard", name: "Guard", position: "PG", gameLogs: logs.get("guard")! },
      ],
      injuries,
      gameLogsByPlayer: logs,
    });
    const queen = fc.get("queen")!;
    expect(queen.pPlayTonight).toBeGreaterThan(0.5);
    expect(queen.forecastMinutes).toBeGreaterThanOrEqual(0.5 * queen.baselineMinutes);
    expect(queen.forecastMinutes).toBeGreaterThan(0.5);
  });
});