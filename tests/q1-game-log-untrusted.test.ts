import { describe, expect, it } from "vitest";
import {
  detectSuspectStats,
  stampSuspectStatsOnLog,
  statValueRespectingSuspect,
} from "../lib/game-log-suspect";
import { gradePickLeg } from "../lib/graded-leg";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "../lib/q1-game-log-data";
import type { PickLeg, PlayerGameLog } from "../lib/types";

describe("Q1 game-log trust gate", () => {
  it("flags Q1 suspect on ESPN rows with bogus q1Pts", () => {
    if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) return;
    const log: PlayerGameLog = {
      gameId: "401",
      date: "2026-12-11",
      minutes: 34,
      pts: 33,
      reb: 8,
      ast: 4,
      threes: 2,
      fga: 20,
      fta: 4,
      source: "espn",
      q1Pts: 0,
      q1Reb: 1,
      q1Ast: 0,
    };
    expect(detectSuspectStats(log)).toContain("q1pts");
    expect(statValueRespectingSuspect(stampSuspectStatsOnLog(log), "q1pts")).toBeNull();
  });

  it("grades q1 pick void when settle box has no q1", () => {
    const leg: PickLeg = {
      id: "x",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "P",
      headshotUrl: "",
      market: "q1pts",
      line: 5,
      probability: 0.6,
      fairPrice: 1.5,
      takeAt: 1.55,
      bestPrice: 1.8,
      tags: [],
      reasons: [],
    };
    const row = gradePickLeg(leg, "2026-12-11", {
      playerId: "p",
      minutes: 32,
      pts: 20,
      reb: 5,
      ast: 3,
      threes: 2,
    });
    expect(row?.result).toBe("void");
    expect(row?.actualValue).toBeNull();
  });
});