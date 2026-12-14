import { describe, expect, it } from "vitest";
import {
  GAME_LOG_CACHE_VERSION,
  cacheLogsFromRaw,
  cachePlayerMeta,
  type GameLogCacheFile,
} from "../lib/game-log-cache";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "../lib/q1-game-log-data";

describe("game-log-cache meta", () => {
  it("merges ESPN refresh into prior boxscore rows instead of wiping them", () => {
    const cache: GameLogCacheFile = {
      p1: {
        fetchedAt: "2026-12-09T01:00:00.000Z",
        headshot: "old",
        version: 5,
        logs: [
          {
            gameId: "box-only",
            date: "2026-11-20",
            minutes: 28,
            pts: 12,
            reb: 7,
            ast: 3,
            threes: 1,
            source: "boxscore",
            q1Pts: 4,
            q1Reb: 2,
            q1Ast: 1,
          },
          {
            gameId: "shared",
            date: "2026-11-22",
            minutes: 30,
            pts: 18,
            reb: 5,
            ast: 4,
            threes: 2,
            source: "boxscore",
            q1Pts: 5,
            q1Reb: 1,
            q1Ast: 2,
          },
        ],
      },
    };
    const labels = [
      "MIN",
      "FG",
      "FG%",
      "3PT",
      "3P%",
      "FT",
      "FT%",
      "REB",
      "AST",
      "BLK",
      "STL",
      "PF",
      "TO",
      "PTS",
    ];
    const names = [
      "minutes",
      "fieldGoalsMade-fieldGoalsAttempted",
      "fieldGoalPct",
      "threePointFieldGoalsMade-threePointFieldGoalsAttempted",
      "threePointPct",
      "freeThrowsMade-freeThrowsAttempted",
      "freeThrowPct",
      "totalRebounds",
      "assists",
      "blocks",
      "steals",
      "fouls",
      "turnovers",
      "points",
    ];
    const raw = {
      labels,
      names,
      seasonTypes: [
        {
          displayName: "Regular Season",
          categories: [
            {
              events: [
                {
                  eventId: "shared",
                  stats: [
                    "31",
                    "8-14",
                    "57.1",
                    "2-4",
                    "50.0",
                    "2-4",
                    "50.0",
                    "6",
                    "5",
                    "0",
                    "1",
                    "2",
                    "1",
                    "20",
                  ],
                },
                {
                  eventId: "espn-only",
                  stats: [
                    "24",
                    "4-8",
                    "50.0",
                    "1-3",
                    "33.3",
                    "1-2",
                    "50.0",
                    "4",
                    "2",
                    "0",
                    "0",
                    "1",
                    "1",
                    "10",
                  ],
                },
              ],
            },
          ],
        },
      ],
      events: {
        shared: {
          gameDate: "2026-11-22T00:00Z",
          homeTeamId: "ny",
          awayTeamId: "11",
          team: { id: "ny" },
          opponent: { id: "11", displayName: "Opp" },
          atVs: "vs",
        },
        "espn-only": {
          gameDate: "2026-11-24T00:00Z",
          homeTeamId: "ny",
          awayTeamId: "12",
          team: { id: "ny" },
          opponent: { id: "12", displayName: "Opp2" },
          atVs: "vs",
        },
      },
    };
    const logs = cacheLogsFromRaw(cache, "p1", raw, "new", new Date("2026-12-10T12:00:00Z"), "ny");
    expect(cache.p1?.version).toBe(GAME_LOG_CACHE_VERSION);
    expect(logs.some((g) => g.gameId === "box-only")).toBe(true);
    expect(logs.some((g) => g.gameId === "espn-only")).toBe(true);
    const shared = logs.find((g) => g.gameId === "shared");
    expect(shared?.source).toBe("espn");
    if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) {
      expect(shared?.q1Pts).toBe(5);
    } else {
      expect(shared?.q1Pts).toBeUndefined();
    }
    expect(shared?.pts).toBe(20);
  });

  it("stores playerName and position for unpriced roster players", () => {
    const cache: GameLogCacheFile = {
      "4600663": {
        fetchedAt: new Date().toISOString(),
        headshot: "",
        logs: [
          {
            gameId: "1",
            date: "2026-11-20",
            minutes: 22,
            pts: 8,
            reb: 5,
            ast: 1,
            threes: 0,
            source: "espn",
          },
        ],
        version: 4,
      },
      "5041935": {
        fetchedAt: new Date().toISOString(),
        headshot: "",
        logs: [
          {
            gameId: "2",
            date: "2026-11-21",
            minutes: 18,
            pts: 6,
            reb: 4,
            ast: 0,
            threes: 0,
            source: "espn",
          },
        ],
        version: 4,
      },
    };
    cachePlayerMeta(cache, "4600663", {
      playerName: "Zach Edey",
      position: "C",
      teamId: "29",
    });
    cachePlayerMeta(cache, "5041935", {
      playerName: "Ace Bailey",
      position: "PF",
      teamId: "29",
    });
    expect(cache["4600663"]?.playerName).toBe("Zach Edey");
    expect(cache["4600663"]?.position).toBe("C");
    expect(cache["5041935"]?.playerName).toBe("Ace Bailey");
    expect(cache["4600663"]?.version).toBe(GAME_LOG_CACHE_VERSION);
  });
});