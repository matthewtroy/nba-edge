import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog } from "../lib/types";
import {
  applyInjuryStatusMeta,
  missedGamesStreakStartIso,
  playerPlayedLastTeamGame,
  resolveStatusChangedAt,
} from "../lib/injury-status-meta";

function inj(
  playerId: string,
  status: InjuryEntry["status"],
  updatedAt: string,
  extra?: Partial<InjuryEntry>
): InjuryEntry {
  return {
    playerId,
    playerName: "Player",
    teamId: "10",
    teamName: "T",
    gameId: "g1",
    status,
    source: "NBA",
    updatedAt,
    ...extra,
  };
}

describe("injury status meta", () => {
  it("Curry streak: missed games sets streak start when no feed time", () => {
    const logs: PlayerGameLog[] = [
      { gameId: "g3", minutes: 0, pts: 0, reb: 0, ast: 0, threes: 0, date: "2026-11-29" },
      { gameId: "g2", minutes: 0, pts: 0, reb: 0, ast: 0, threes: 0, date: "2026-11-27" },
      { gameId: "g1", minutes: 32, pts: 20, reb: 4, ast: 6, threes: 3, date: "2026-11-25" },
    ];
    const teamGames = [
      { gameId: "g3", date: "2026-11-29" },
      { gameId: "g2", date: "2026-11-27" },
      { gameId: "g1", date: "2026-11-25" },
    ];
    const iso = missedGamesStreakStartIso(logs, teamGames);
    expect(iso).toBe(new Date("2026-11-27").toISOString());
  });

  it("Q → Out uses new source timestamp on change", () => {
    const prev = inj("curry", "Questionable", "2026-11-28T00:00:00.000Z", {
      statusChangedAt: "2026-11-28T00:00:00.000Z",
      firstObservedAt: "2026-11-27T00:00:00.000Z",
    });
    const next = inj("curry", "Out", "2026-11-28T08:00:00.000Z", {
      reportTime: "2026-11-28T08:00:00.000Z",
    });
    const at = resolveStatusChangedAt(next, prev, {
      sweepIso: "2026-11-28T09:00:00.000Z",
      firstObservedAt: "2026-11-27T00:00:00.000Z",
    });
    expect(at).toBe("2026-11-28T08:00:00.000Z");
  });

  it("no-change sweep keeps prior statusChangedAt", () => {
    const prev = inj("x", "Out", "2026-11-28T01:00:00.000Z", {
      statusChangedAt: "2026-11-28T01:00:00.000Z",
      firstObservedAt: "2026-11-28T01:00:00.000Z",
    });
    const next = inj("x", "Out", "2026-11-28T09:00:00.000Z", {
      reportTime: "2026-11-28T09:00:00.000Z",
    });
    const [row] = applyInjuryStatusMeta([prev], [next], {
      sweepIso: "2026-11-28T09:30:00.000Z",
      playerLogsById: new Map(),
      teamGamesByTeamId: new Map(),
    });
    expect(row?.statusChangedAt).toBe("2026-11-28T01:00:00.000Z");
  });

  it("new player who played last team game", () => {
    const logs: PlayerGameLog[] = [
      { gameId: "g2", minutes: 28, pts: 10, reb: 5, ast: 2, threes: 1, date: "2026-11-28" },
    ];
    const teamGames = [{ gameId: "g2", date: "2026-11-28" }];
    expect(playerPlayedLastTeamGame(logs, teamGames)).toBe(true);
  });
});