import { describe, expect, it } from "vitest";
import type { PlayerGameLog } from "../lib/types";
import { logsForModelRates, perMinuteRates } from "../lib/baseline";
import {
  dedupePlayerGameLogsByGameId,
  modelRatesLogCount,
  stampLegacyLogSources,
} from "../lib/game-log-normalize";

function legacyRow(i: number): PlayerGameLog {
  return {
    gameId: `g${i}`,
    date: "2026-11-20",
    minutes: 32,
    pts: 18,
    reb: 5,
    ast: 4,
    threes: 2,
  };
}

describe("game log normalize", () => {
  it("treats missing source as espn for model rates", () => {
    const logs = [0, 1, 2, 3, 4].map(legacyRow);
    expect(modelRatesLogCount(logs)).toBe(5);
    const stamped = stampLegacyLogSources(logs);
    expect(stamped[0].source).toBe("espn");
    expect(perMinuteRates(stamped)).not.toBeNull();
  });

  it("dedupes by gameId", () => {
    const logs = [
      { ...legacyRow(0), gameId: "dup" },
      { ...legacyRow(1), gameId: "dup", pts: 99 },
    ];
    expect(dedupePlayerGameLogsByGameId(logs)).toHaveLength(1);
    expect(dedupePlayerGameLogsByGameId(logs)[0]?.pts).toBe(99);
  });

  it("merges espn and boxscore per game without dropping boxscore-only rows", () => {
    const logs = [0, 1, 2].map((i) => ({
      ...legacyRow(i),
      source: "boxscore" as const,
    }));
    expect(logsForModelRates(logs)).toHaveLength(3);
    const mixed = [
      ...logs,
      ...[0, 1, 2].map((i) => ({ ...legacyRow(i + 10), source: "espn" as const })),
    ];
    expect(logsForModelRates(mixed)).toHaveLength(6);
    expect(logsForModelRates(mixed).filter((g) => g.source === "boxscore")).toHaveLength(3);
    expect(logsForModelRates(mixed).filter((g) => g.source !== "boxscore")).toHaveLength(3);
  });
});