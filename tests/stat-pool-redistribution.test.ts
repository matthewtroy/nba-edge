import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog, PlayerProfile } from "../lib/types";
import { perMinuteRates, projectedMinutes, type ProjectedStats } from "../lib/baseline";
import { applyCombinedAbsentStatPools, POOL_THRESH_REB } from "../lib/stat-pool-redistribution";

function mkLogs(reb: number, min = 24): PlayerGameLog[] {
  return Array.from({ length: 10 }, (_, i) => ({
    gameId: `g${i}`,
    date: `2026-11-${String(i + 1).padStart(2, "0")}`,
    minutes: min,
    pts: 10,
    reb,
    ast: 2,
    threes: 0.5,
    source: "espn" as const,
  }));
}

describe("stat pool redistribution", () => {
  it("pools reb without co-absence history when combined absent reb exceeds threshold", () => {
    const outs: InjuryEntry[] = [
      {
        playerId: "e1",
        playerName: "Edey",
        teamId: "m",
        teamName: "MEM",
        status: "Out",
        source: "t",
        updatedAt: "2026-11-29T00:00:00Z",
      },
      {
        playerId: "e2",
        playerName: "Boozer",
        teamId: "m",
        teamName: "MEM",
        status: "Out",
        source: "t",
        updatedAt: "2026-11-29T00:00:00Z",
      },
    ];
    const players: PlayerProfile[] = [
      { id: "e1", name: "Edey", position: "C", teamId: "m", teamName: "MEM", gameLogs: mkLogs(12), gameId: "g", opponent: "x" },
      { id: "e2", name: "Boozer", position: "C", teamId: "m", teamName: "MEM", gameLogs: mkLogs(8), gameId: "g", opponent: "x" },
      {
        id: "cow",
        name: "Coward",
        position: "PF",
        teamId: "m",
        teamName: "MEM",
        gameLogs: Array.from({ length: 10 }, (_, i) => ({
          ...mkLogs(5)[0]!,
          gameId: `cow${i}`,
          date: `2026-11-${String(i + 1).padStart(2, "0")}`,
        })),
        gameId: "g",
        opponent: "x",
      },
    ];
    const logs = new Map(players.map((p) => [p.id, p.gameLogs]));
    const rates = new Map(
      players.map((p) => [p.id, perMinuteRates(p.gameLogs)!])
    );
    const adjusted = new Map<string, ProjectedStats>();
    for (const p of players) {
      const mins = projectedMinutes(p.gameLogs);
      const r = rates.get(p.id)!;
      adjusted.set(p.id, {
        pts: r.pts * mins,
        reb: r.reb * mins,
        ast: r.ast * mins,
        threes: r.threes * mins,
        minutes: mins,
      });
    }
    const reasons = new Map<string, string[]>();
    const angles = applyCombinedAbsentStatPools({
      players,
      injuries: outs,
      adjusted,
      rates,
      gameLogsByPlayer: logs,
      reasons,
    });
    expect(POOL_THRESH_REB).toBe(8);
    const cow = adjusted.get("cow")!;
    expect(cow.reb).toBeGreaterThan(rates.get("cow")!.reb * cow.minutes);
    expect(angles.some((a) => /Edey.*Boozer|redistribute/i.test(a.text))).toBe(true);
  });
});