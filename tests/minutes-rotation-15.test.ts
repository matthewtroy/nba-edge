import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog } from "../lib/types";
import { buildTeamMinutesForecast, teamMinutesTotal } from "../lib/minutes-forecast";

function mkLogs(min: number, n = 10, prefix = "g"): PlayerGameLog[] {
  return Array.from({ length: n }, (_, i) => ({
    gameId: `${prefix}${i}`,
    date: `2026-11-${String(i + 1).padStart(2, "0")}`,
    minutes: min,
    pts: min * 0.5,
    reb: min * 0.2,
    ast: min * 0.15,
    threes: 0.5,
    source: "espn" as const,
  }));
}

describe("15-man rotation absence", () => {
  it("same-position rotation gains; none below baseline when starter out", () => {
    const players = [
      ...["a", "b", "c", "d", "e", "f", "g", "h", "i"].map((id, i) => ({
        id,
        name: id.toUpperCase(),
        position: i < 2 ? "C" : i < 5 ? "PF" : "SG",
        gameLogs: mkLogs(i < 3 ? 28 - i : 6, 10, id),
      })),
      { id: "star", name: "Star", position: "C", gameLogs: mkLogs(32, 10, "s") },
    ];
    const logs = new Map(players.map((p) => [p.id, p.gameLogs]));
    const injuries: InjuryEntry[] = [
      {
        playerId: "star",
        playerName: "Star",
        teamId: "t",
        teamName: "Team",
        gameId: "game1",
        status: "Out",
        source: "test",
        updatedAt: "2026-11-30T00:00:00Z",
      },
    ];
    const fc = buildTeamMinutesForecast({
      teamId: "t",
      gameId: "game1",
      players,
      injuries,
      gameLogsByPlayer: logs,
    });
    expect(teamMinutesTotal(fc)).toBeLessThanOrEqual(240.5);
    const benef = [...fc.values()].filter((f) => f.situation === "absence_beneficiary");
    expect(benef.length).toBeGreaterThan(0);
    for (const f of benef) {
      expect(f.delta).toBeGreaterThan(0.2);
    }
    for (const f of fc.values()) {
      if (f.pPlayTonight > 0.5 && f.playerId !== "star") {
        expect(f.forecastMinutes).toBeGreaterThanOrEqual(f.baselineMinutes - 0.1);
      }
    }
  });
});