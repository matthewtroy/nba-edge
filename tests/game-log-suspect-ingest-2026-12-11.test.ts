import { readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";
import {
  numOrNull,
  parseBoxscorePlayerLogs,
  q1FromPlaysOrNull,
} from "../scripts/espn-parse";
import { finalizeSuspectLogs, statValueRespectingSuspect } from "../lib/game-log-suspect";
import { validateAndRepairPlayerLogs } from "../lib/game-log-ingest";
import { hitRateAtLineLast10, q1HitRateLast10, statValue } from "../lib/leg-history";
import type { PlayerGameLog } from "../lib/types";
import { normalizeLogsForPlayer } from "../lib/game-log-normalize";
import { Q1_PER_QUARTER_GAME_LOGS_TRUSTED } from "../lib/q1-game-log-data";

const root = path.dirname(fileURLToPath(import.meta.url));

describe("boxscore missing pts → null", () => {
  it("numOrNull treats dash as null", () => {
    expect(numOrNull("-")).toBeNull();
    expect(numOrNull("18")).toBe(18);
  });

  it("Hart 2026-11-22 shape: 35 min, 7 FGA, pts missing → null pts", () => {
    const summary = JSON.parse(
      readFileSync(
        path.join(root, "fixtures/boxscore-hart-missing-pts-2026-11-22.json"),
        "utf8"
      )
    );
    const rows = parseBoxscorePlayerLogs(summary, [], {
      gameId: "401810999",
      date: "2026-11-22",
      homeTeamId: "18",
      awayTeamId: "23",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].log.pts).toBeNull();
    expect(rows[0].log.fga).toBe(7);
    expect(rows[0].log.minutes).toBe(35);
    const logs = finalizeSuspectLogs(rows.map((r) => r.log));
    expect(logs[0].suspectStats).toContain("pts");
    expect(logs[0].pts).toBeNull();
  });
});

describe("suspect pts excluded from pts L10", () => {
  it("does not count null/suspect pts as 0 in last-10 hit rate", () => {
    const good: PlayerGameLog[] = Array.from({ length: 9 }, (_, i) => ({
      gameId: `g${i}`,
      date: `2026-11-${String(30 - i).padStart(2, "0")}`,
      minutes: 32,
      pts: 12,
      reb: 5,
      ast: 4,
      threes: 1,
    }));
    const suspectGame: PlayerGameLog = {
      gameId: "bad",
      date: "2026-11-22",
      minutes: 35,
      pts: null,
      reb: 4,
      ast: 3,
      threes: 1,
      fga: 7,
      fta: 0,
      source: "boxscore",
      suspectStats: ["pts"],
    };
    const logs = normalizeLogsForPlayer([suspectGame, ...good]);
    const bad = logs.find((g) => g.gameId === "bad");
    expect(statValue(bad!, "pts")).toBeNull();
    const hr = hitRateAtLineLast10(logs, "pts", 10);
    expect(hr).not.toBe(0);
    expect(hr).toBeCloseTo(1, 1);
  });
});

describe("boxscore Q1 missing → null, excluded from Q1 L10", () => {
  it("q1FromPlaysOrNull drops all-zero Q1 when player played full game", () => {
    const q1 = q1FromPlaysOrNull([], "maxey1", {
      minutes: 34,
      pts: 28,
      fga: 12,
      fta: 4,
      source: "boxscore",
    });
    expect(q1).toBeUndefined();
  });

  it("Maxey-style q1pts line: bogus 0 Q1 on boxscore rows not in hit rate", async () => {
    const make = (i: number, q1Pts: number | undefined): PlayerGameLog => ({
      gameId: `g${i}`,
      date: `2026-12-${String(10 - i).padStart(2, "0")}`,
      minutes: 34,
      pts: 26,
      reb: 4,
      ast: 6,
      threes: 3,
      source: i === 0 ? "boxscore" : "espn",
      ...(q1Pts != null ? { q1Pts } : {}),
    });
    const logs = finalizeSuspectLogs([
      make(0, 0),
      ...[8, 9, 7, 8, 6, 9, 8, 7, 8].map((q1, j) => make(j + 1, q1)),
    ]);
    expect(logs[0].suspectStats).toContain("q1pts");
    expect(statValueRespectingSuspect(logs[0], "q1pts")).toBeNull();
    const countingZeroAsMiss = q1HitRateLast10(
      finalizeSuspectLogs(
        logs.map((g) =>
          g.gameId === "g0"
            ? { ...g, source: "espn" as const, q1Pts: 0, suspectStats: undefined }
            : g
        )
      ),
      "q1pts",
      3
    );
    const hrExcludingSuspect = q1HitRateLast10(logs, "q1pts", 3);
    if (Q1_PER_QUARTER_GAME_LOGS_TRUSTED) {
      expect(hrExcludingSuspect).toBe(1);
      expect(countingZeroAsMiss).toBeCloseTo(0.9, 1);
    } else {
      expect(hrExcludingSuspect).toBeNull();
      expect(countingZeroAsMiss).toBeNull();
    }
  });

  it("validateAndRepairPlayerLogs offline stamps suspects without network", async () => {
    const logs = await validateAndRepairPlayerLogs(
      "3062679",
      [
        {
          gameId: "401810999",
          date: "2026-11-22",
          minutes: 35,
          pts: 0,
          reb: 4,
          ast: 3,
          threes: 1,
          fga: 7,
          fta: 0,
          source: "boxscore",
        },
      ],
      { network: false }
    );
    expect(logs[0].suspectStats).toContain("pts");
    expect(logs[0].pts).toBeNull();
  });
});