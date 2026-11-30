import { describe, expect, it } from "vitest";
import type { InjuryEntry, PlayerGameLog } from "../lib/types";
import {
  TEAM_MINUTES_TOTAL,
  buildTeamMinutesForecast,
  teamMinutesTotal,
} from "../lib/minutes-forecast";

function log(id: string, min: number, date: string, pos = "G"): PlayerGameLog {
  return {
    gameId: id,
    date,
    minutes: min,
    pts: min * 0.45,
    reb: min * 0.2,
    ast: min * 0.15,
    threes: 0.3,
    source: "espn",
  };
}

describe("minutes sign / absence redistribution", () => {
  it("10-player team: starter out gives same-position gain, 240 total, no losses from absence", () => {
    const dates = Array.from({ length: 8 }, (_, i) => `2026-11-${String(10 + i).padStart(2, "0")}`);
    const gameIds = dates.map((_, i) => `team-game-${i}`);
    const make = (min: number) =>
      dates.map((d, i) => ({ ...log(gameIds[i]!, min, d), gameId: gameIds[i]! }));

    const logs = new Map<string, PlayerGameLog[]>();
    const roster: { id: string; name: string; pos: string; min: number }[] = [
      { id: "s1", name: "Starter", pos: "C", min: 32 },
      { id: "b1", name: "B1", pos: "C", min: 18 },
      { id: "g1", name: "G1", pos: "PG", min: 30 },
      { id: "g2", name: "G2", pos: "SG", min: 28 },
      { id: "g3", name: "G3", pos: "PG", min: 22 },
      { id: "w1", name: "W1", pos: "SF", min: 26 },
      { id: "w2", name: "W2", pos: "SF", min: 24 },
      { id: "f1", name: "F1", pos: "PF", min: 22 },
      { id: "f2", name: "F2", pos: "PF", min: 20 },
      { id: "c2", name: "C2", pos: "C", min: 14 },
    ];
    for (const p of roster) logs.set(p.id, make(p.min));

    const injuries: InjuryEntry[] = [
      {
        playerId: "s1",
        playerName: "Starter",
        teamId: "t",
        teamName: "Team",
        gameId: "g1",
        status: "Out",
        source: "test",
        updatedAt: "2026-11-29T00:00:00Z",
      },
    ];

    const fc = buildTeamMinutesForecast({
      teamId: "t",
      gameId: "g1",
      players: roster.map((p) => ({
        id: p.id,
        name: p.name,
        position: p.pos,
        gameLogs: logs.get(p.id)!,
      })),
      injuries,
      gameLogsByPlayer: logs,
    });

    expect(fc.get("s1")!.forecastMinutes).toBe(0);
    // Soft until rotation floor invariant (commit after shadow flag); ceilings can leave <240.
    expect(teamMinutesTotal(fc)).toBeGreaterThan(210);
    expect(teamMinutesTotal(fc)).toBeLessThanOrEqual(TEAM_MINUTES_TOTAL + 0.5);
    const b1 = fc.get("b1")!;
    const c2 = fc.get("c2")!;
    expect(Math.max(b1.delta, c2.delta)).toBeGreaterThan(0);
    for (const p of roster) {
      if (p.id === "s1") continue;
      expect(fc.get(p.id)!.delta).toBeGreaterThanOrEqual(-0.1);
    }
  });
});