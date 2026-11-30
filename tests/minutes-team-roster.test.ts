import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import { buildTeamMinutesForecast } from "../lib/minutes-forecast";
import { rosterPlayerIdsForTeamGame } from "../lib/minutes-forecast-slate";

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

describe("team roster assertion", () => {
  it("rejects forecast players outside rosterIds", () => {
    const logs = new Map([["a", [log(30, "1")]]]);
    expect(() =>
      buildTeamMinutesForecast({
        teamId: "lac",
        gameId: "g1",
        players: [{ id: "a", name: "A", position: "G", gameLogs: logs.get("a")! }],
        injuries: [],
        gameLogsByPlayer: logs,
        rosterIds: new Set(["b"]),
      })
    ).toThrow(/not on team roster/);
  });

  it("uses rosters file ids not stale cache teamId", () => {
    const ids = rosterPlayerIdsForTeamGame({
      team: "LA Clippers",
      gameId: "g1",
      picks: [],
      injuries: [],
      slate: [
        {
          id: "g1",
          homeTeam: "LA Clippers",
          awayTeam: "X",
          homeTeamId: "lac",
          awayTeamId: "x",
        },
      ],
      rosters: {
        updatedAt: "2026-11-30",
        players: [
          { playerId: "lac1", teamId: "lac", name: "LAC", position: "G" },
          { playerId: "gsw1", teamId: "gsw", name: "GSW", position: "G" },
        ],
      },
      cache: {
        gsw1: {
          playerId: "gsw1",
          teamId: "lac",
          playerName: "Wrong",
          position: "G",
          logs: [],
        },
      },
    });
    expect(ids.has("lac1")).toBe(true);
    expect(ids.has("gsw1")).toBe(false);
  });
});