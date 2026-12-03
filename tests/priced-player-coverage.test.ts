import { describe, expect, it } from "vitest";
import type { PlayerGameLog, SlateGame } from "../lib/types";
import {
  formatPricedCoverageLine,
  playersFromLogsWhenRosterMisses,
  pricedDropWarningLine,
  resolveSlateTeamId,
} from "../lib/priced-player-coverage";

function log(partial: Partial<PlayerGameLog> & { gameId: string; date: string }): PlayerGameLog {
  return {
    minutes: 30,
    pts: 18,
    reb: 6,
    ast: 4,
    threes: 1,
    source: "boxscore",
    ...partial,
  };
}

const slate: SlateGame[] = [
  {
    id: "g1",
    startTime: "2026-12-04T01:00Z",
    startTimeSydney: "2026-12-04T12:00",
    homeTeam: "Chicago Bulls",
    awayTeam: "Cleveland Cavaliers",
    homeTeamId: "4",
    awayTeamId: "5",
    homeB2B: false,
    awayB2B: false,
    status: "pre",
  },
];

describe("priced player coverage", () => {
  it("builds legs from game logs when the team roster fetch fails", () => {
    const logs = [0, 1, 2].map((i) =>
      log({ gameId: `b${i}`, date: `2026-11-2${i}`, teamId: "4" })
    );
    const { added, drops } = playersFromLogsWhenRosterMisses({
      cachePlayers: [
        {
          id: "4871145",
          name: "Josh Giddey",
          teamId: "4",
          logs,
        },
      ],
      alreadyNames: new Set(),
      pricedNames: new Set(["josh giddey"]),
      slate,
      injuries: [],
      onlyTeamIds: new Set(["4"]),
    });
    expect(drops).toEqual([]);
    expect(added).toHaveLength(1);
    expect(added[0]?.teamId).toBe("4");
    expect(added[0]?.gameLogs.length).toBeGreaterThanOrEqual(3);
  });

  it("maps a traded player onto the new team from the latest game log", () => {
    const resolved = resolveSlateTeamId({
      rosterTeamId: "21",
      logs: [
        log({ gameId: "old", date: "2026-11-01", teamId: "21" }),
        log({ gameId: "new", date: "2026-12-02", teamId: "4" }),
      ],
      slateTeamIds: new Set(["4", "5"]),
    });
    expect(resolved).toEqual({ teamId: "4", from: "latest-log" });
  });

  it("lists dropped priced players by name and reason", () => {
    const line = formatPricedCoverageLine(10, 8, [
      { name: "Josh Giddey", reason: "no projection" },
    ]);
    expect(line).toBe(
      "picks: 10 priced players → 8 with legs; dropped: Josh Giddey (no projection)"
    );
  });

  it("warns when more than 10% of priced players are dropped", () => {
    expect(pricedDropWarningLine(10, 1)).toBeNull();
    expect(pricedDropWarningLine(45, 5)).toBe(
      "::warning::picks: 5/45 priced players dropped (11%)"
    );
  });
});
