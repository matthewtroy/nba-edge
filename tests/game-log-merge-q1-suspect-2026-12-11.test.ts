import { describe, expect, it } from "vitest";
import {
  logsForAbsenceSplits,
  logsForModelRates,
  mergePlayerGameLogsPreferEspn,
} from "../lib/baseline";
import { detectSuspectStats } from "../lib/game-log-suspect";
import { withoutGamesForSingleAbsent } from "../lib/absence-angle-engine";
import type { PlayerGameLog } from "../lib/types";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "../lib/q1-game-log-data";

function seasonRow(
  i: number,
  source: "espn" | "boxscore",
  gameId?: string
): PlayerGameLog {
  return {
    gameId: gameId ?? `g-${source}-${i}`,
    date: `2026-11-${String(28 - (i % 20)).padStart(2, "0")}`,
    minutes: 32,
    pts: 14,
    reb: 5,
    ast: 4,
    threes: 2,
    source,
  };
}

describe("per-game merge — never drop boxscore-only games", () => {
  it("2 espn + 15 boxscore unique games keeps count 17", () => {
    const espn = [seasonRow(0, "espn"), seasonRow(1, "espn")];
    const box = Array.from({ length: 15 }, (_, i) => seasonRow(i, "boxscore"));
    expect(mergePlayerGameLogsPreferEspn([...espn, ...box])).toHaveLength(17);
    expect(logsForModelRates([...espn, ...box])).toHaveLength(17);
    const rates = logsForModelRates([...espn, ...box]);
    expect(rates.filter((g) => g.source !== "boxscore")).toHaveLength(2);
    expect(rates.filter((g) => g.source === "boxscore")).toHaveLength(15);
  });

  it("overlapping gameId prefers espn and enriches Q1 from boxscore", () => {
    const espn: PlayerGameLog = {
      gameId: "401",
      date: "2026-11-20",
      minutes: 34,
      pts: 18,
      reb: 6,
      ast: 5,
      threes: 2,
      source: "espn",
    };
    const box: PlayerGameLog = {
      gameId: "401",
      date: "2026-11-20",
      minutes: 34,
      pts: 0,
      reb: 6,
      ast: 5,
      threes: 2,
      q1Pts: 6,
      q1Reb: 2,
      q1Ast: 1,
      source: "boxscore",
    };
    const out = mergePlayerGameLogsPreferEspn([espn, box])[0]!;
    expect(out.source).toBe("espn");
    expect(out.pts).toBe(18);
    if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) {
      expect(out.q1Pts).toBe(6);
    } else {
      expect(out.q1Pts).toBeUndefined();
    }
  });

  it("Anunoby-out sample keeps boxscore season rows in absence splits", () => {
    const teammateGameId = "401810777";
    const teammateLogs: PlayerGameLog[] = [
      ...Array.from({ length: 3 }, (_, i) => seasonRow(i, "espn")),
      ...Array.from({ length: 12 }, (_, i) => seasonRow(i, "boxscore")),
      { ...seasonRow(0, "boxscore", teammateGameId), pts: 16, ast: 7 },
    ];
    const absentId = "3934719";
    const absentLogs: PlayerGameLog[] = [
      {
        ...seasonRow(0, "boxscore", teammateGameId),
        minutes: 0,
        pts: 0,
        reb: 0,
        ast: 0,
        threes: 0,
      },
    ];
    const logsByPlayer = new Map<string, PlayerGameLog[]>([[absentId, absentLogs]]);
    const withoutGames = withoutGamesForSingleAbsent(
      teammateLogs,
      absentId,
      logsByPlayer
    );
    expect(logsForAbsenceSplits(teammateLogs)).toHaveLength(16);
    expect(withoutGames.some((g) => g.gameId === teammateGameId)).toBe(true);
    expect(withoutGames.some((g) => g.source === "boxscore")).toBe(true);
  });
});

describe("Q1 suspect — single zero reb/ast not suspect", () => {
  it("q1Reb 0 alone is not suspect when other Q1 stats are present", () => {
    const log: PlayerGameLog = {
      gameId: "g1",
      date: "2026-11-20",
      minutes: 34,
      pts: 22,
      reb: 8,
      ast: 6,
      threes: 2,
      fga: 10,
      fta: 2,
      q1Pts: 8,
      q1Reb: 0,
      q1Ast: 3,
      source: "boxscore",
    };
    const stats = detectSuspectStats(log);
    if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) {
      expect(stats).not.toContain("q1reb");
      expect(stats).not.toContain("q1ast");
    } else {
      expect(stats).toContain("q1pts");
      expect(stats).toContain("q1reb");
      expect(stats).toContain("q1ast");
    }
  });

  it("all three Q1 zero with pts>=8 flags all Q1 suspects", () => {
    const log: PlayerGameLog = {
      gameId: "g2",
      date: "2026-11-19",
      minutes: 36,
      pts: 24,
      reb: 7,
      ast: 5,
      threes: 3,
      fga: 12,
      fta: 4,
      q1Pts: 0,
      q1Reb: 0,
      q1Ast: 0,
      source: "boxscore",
    };
    const stats = detectSuspectStats(log);
    expect(stats).toContain("q1pts");
    expect(stats).toContain("q1reb");
    expect(stats).toContain("q1ast");
  });
});