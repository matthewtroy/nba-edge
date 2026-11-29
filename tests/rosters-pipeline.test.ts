import { describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import {
  playersFromEspnRosters,
  writeRostersFile,
  readRostersFile,
  enrichInjuriesWithRoster,
} from "../lib/rosters-file";
import { backfillGameLogCacheFromRosters } from "../lib/roster-cache-backfill";
import type { InjuryEntry } from "../lib/types";
import type { GameLogCacheFile } from "../lib/game-log-cache";

describe("rosters pipeline", () => {
  it("writes roster file and backfills cache meta", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rosters-"));
    const file = {
      updatedAt: new Date().toISOString(),
      slateDate: "2026-11-30",
      players: playersFromEspnRosters(
        [
          {
            teamId: "1",
            teamName: "Pelicans",
            athletes: [
              { id: "q1", displayName: "Derik Queen", position: { abbreviation: "C" } },
            ],
          },
        ],
        []
      ),
    };
    writeRostersFile(dir, file);
    expect(readRostersFile(dir)?.players).toHaveLength(1);

    const cache: GameLogCacheFile = {
      q1: {
        logs: [{ date: "2026-11-20", minutes: 20, pts: 10, reb: 5, ast: 1, gameId: "g1" }],
        playerName: "",
        position: "",
        teamId: "",
        version: 1,
      },
    };
    const n = backfillGameLogCacheFromRosters(cache, file);
    expect(n).toBe(1);
    expect(cache.q1!.playerName).toBe("Derik Queen");
    expect(cache.q1!.position).toBe("C");
    expect(cache.q1!.teamId).toBe("1");
  });

  it("matches injury to roster by normalized name+team", () => {
    const roster = {
      updatedAt: "",
      players: [
        {
          playerId: "99",
          name: "Jusuf Nurkic",
          teamId: "phx",
          teamName: "Suns",
          position: "C",
          status: "Active" as const,
        },
      ],
    };
    const inj: InjuryEntry = {
      playerId: "wrong",
      playerName: "Jusuf Nurkic",
      teamId: "phx",
      teamName: "Suns",
      gameId: "g",
      source: "espn",
      status: "Out",
      updatedAt: "2026-11-30T00:00:00.000Z",
    };
    const out = enrichInjuriesWithRoster([inj], roster);
    expect(out[0]!.playerId).toBe("99");
  });
});