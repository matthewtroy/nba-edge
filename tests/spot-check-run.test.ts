import { describe, expect, it } from "vitest";
import type { InjuryEntry, PickLeg, SlateGame } from "../lib/types";
import type { GameLogCacheFile } from "../lib/game-log-cache";
import { runSpotChecks } from "../lib/spot-check-run";
import type { MissedAnglesFile } from "../lib/missed-angles";

const slate: SlateGame[] = [
  {
    id: "g1",
    homeTeam: "Pelicans",
    awayTeam: "Lakers",
    homeTeamId: "nop",
    awayTeamId: "lal",
    startTime: "2026-11-30T23:00:00.000Z",
    status: "scheduled",
  },
  {
    id: "401910053",
    homeTeam: "Utah Jazz",
    awayTeam: "Memphis Grizzlies",
    homeTeamId: "uta",
    awayTeamId: "mem",
    startTime: "2026-11-30T23:00:00.000Z",
    status: "scheduled",
  },
];

describe("spot-check-run", () => {
  it("passes nurkic when not in feed", () => {
    const picks: PickLeg[] = [
      {
        id: "p1",
        gameId: "g1",
        team: "Pelicans",
        opponent: "Lakers",
        playerId: "q",
        playerName: "Derik Queen",
        market: "reb",
        line: 8,
        probability: 0.55,
        fairPrice: 1.9,
        takeAt: 1.01,
        tags: [],
      },
    ];
    const mkLog = (id: string, min: number, date: string) => ({
      gameId: id,
      date,
      minutes: min,
      pts: 12,
      reb: 10,
      ast: 9,
      threes: 0,
      source: "espn" as const,
    });
    const nurkLogs = [
      ...Array.from({ length: 19 }, (_, i) =>
        mkLog(`miss${i}`, 0, `2026-11-${String(10 + i).padStart(2, "0")}`)
      ),
      ...Array.from({ length: 8 }, (_, i) =>
        mkLog(`old${i}`, 34, `2026-10-${String(22 + i).padStart(2, "0")}`)
      ),
    ];
    const jazzLogs = Array.from({ length: 8 }, (_, i) =>
      mkLog(`j${i}`, 28 - i, `2026-11-${String(20 + i).padStart(2, "0")}`)
    );
    const cache: GameLogCacheFile = {
      "3102530": {
        playerId: "3102530",
        teamId: "uta",
        playerName: "Jusuf Nurkic",
        position: "C",
        logs: nurkLogs,
      },
      "uta-g1": {
        playerId: "uta-g1",
        teamId: "uta",
        playerName: "Jazz Guard",
        position: "PG",
        logs: jazzLogs,
      },
      "uta-f1": {
        playerId: "uta-f1",
        teamId: "uta",
        playerName: "Jazz Wing",
        position: "SF",
        logs: jazzLogs,
      },
    };
    const injuries: InjuryEntry[] = [];
    const r = runSpotChecks({
      slateDate: "2026-11-30",
      picks,
      slate,
      injuries,
      cache,
    });
    const missed: MissedAnglesFile = {
      entries: [
        {
          slateDate: "2026-11-30",
          playerId: "3102530",
          playerName: "Jusuf Nurkic",
          gameId: "401910053",
          angles: ["return-ramp", "hub-passer"],
          note: "19-game absence",
        },
      ],
    };
    const r2 = runSpotChecks({
      slateDate: "2026-11-30",
      picks,
      slate,
      injuries,
      cache,
      missedAngles: missed,
      rosters: {
        updatedAt: "2026-11-30",
        players: [
          {
            playerId: "3102530",
            teamId: "uta",
            name: "Jusuf Nurkic",
            position: "C",
          },
          { playerId: "uta-g1", teamId: "uta", name: "Jazz Guard", position: "PG" },
          { playerId: "uta-f1", teamId: "uta", name: "Jazz Wing", position: "SF" },
        ],
      },
    });
    expect(r2.checks.nurkic_not_in_feed.pass).toBe(true);
    expect(r.checks).toHaveProperty("queen_reb_zion");
    expect(Object.keys(r.checks)).toHaveLength(8);
  });
});