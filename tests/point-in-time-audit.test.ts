import { describe, expect, it } from "vitest";
import type { PlayerGameLog, SlateGame } from "../lib/types";
import {
  assertPointInTimeInputs,
  filterLogsPointInTime,
} from "../lib/point-in-time-audit";

describe("point-in-time audit", () => {
  it("filterLogsPointInTime drops on-slate game id even when date is before slate YMD", () => {
    const logs: PlayerGameLog[] = [
      {
        gameId: "target",
        date: "2026-11-27",
        minutes: 20,
        pts: 1,
        reb: 1,
        ast: 1,
        threes: 0,
        source: "espn",
      },
      {
        gameId: "older",
        date: "2026-11-25",
        minutes: 22,
        pts: 1,
        reb: 1,
        ast: 1,
        threes: 0,
        source: "espn",
      },
    ];
    const filtered = filterLogsPointInTime(logs, "2026-11-28", new Set(["target"]));
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.gameId).toBe("older");
  });

  it("filterLogsPointInTime drops game date on or after slate", () => {
    const logs: PlayerGameLog[] = [
      { gameId: "a", date: "2026-11-27", minutes: 20, pts: 1, reb: 1, ast: 1, threes: 0, source: "espn" },
      { gameId: "b", date: "2026-11-28", minutes: 22, pts: 1, reb: 1, ast: 1, threes: 0, source: "espn" },
    ];
    expect(filterLogsPointInTime(logs, "2026-11-28")).toHaveLength(1);
    expect(filterLogsPointInTime(logs, "2026-11-28")[0]!.gameId).toBe("a");
  });

  it("assertPointInTimeInputs fails when a log remains on slate date", () => {
    const slate: SlateGame[] = [
      {
        id: "g",
        startTime: "2026-11-28T00:00:00Z",
        homeTeam: "A",
        awayTeam: "B",
        homeTeamId: "1",
        awayTeamId: "2",
      },
    ];
    const logs = new Map<string, PlayerGameLog[]>([
      [
        "p1",
        [
          {
            gameId: "x",
            date: "2026-11-28",
            minutes: 10,
            pts: 1,
            reb: 1,
            ast: 1,
            threes: 0,
            source: "espn",
          },
        ],
      ],
    ]);
    const v = assertPointInTimeInputs({
      slateDate: "2026-11-28",
      slate,
      logsByPlayer: logs,
      injuries: [],
      picks: [],
    });
    expect(v.ok).toBe(false);
    expect(v.violations[0]).toMatch(/2026-11-28/);
  });
});