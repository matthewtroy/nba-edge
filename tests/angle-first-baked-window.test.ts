import { describe, expect, it } from "vitest";
import type { PickLeg, PlayerGameLog } from "../lib/types";
import { buildAngleFirstContext } from "../lib/angle-first-official";
import { buildLegAngles } from "../lib/leg-angle";
import { recentFormAlreadyWithout } from "../lib/injury-measured-window";

describe("ABSENCE baked-in window", () => {
  it("recentFormAlreadyWithout when injured missed 3+ of beneficiary last 5", () => {
    const logs: PlayerGameLog[] = [
      { gameId: "g1", date: "2025-11-28", minutes: 30, pts: 10, reb: 8, ast: 2, threes: 1 },
      { gameId: "g2", date: "2025-11-26", minutes: 28, pts: 9, reb: 7, ast: 2, threes: 0 },
      { gameId: "g3", date: "2025-11-24", minutes: 32, pts: 12, reb: 9, ast: 1, threes: 2 },
      { gameId: "g4", date: "2025-11-22", minutes: 25, pts: 8, reb: 6, ast: 3, threes: 0 },
      { gameId: "g5", date: "2025-11-20", minutes: 30, pts: 11, reb: 8, ast: 2, threes: 1 },
    ];
    const injuredLogs: PlayerGameLog[] = [];
    const injuredIds = new Set(injuredLogs.map((g) => g.gameId));
    const logsByPlayer = new Map<string, PlayerGameLog[]>([
      ["ben", logs],
      ["star", injuredLogs],
    ]);
    expect(
      recentFormAlreadyWithout(logs, "star", injuredIds, logsByPlayer)
    ).toBe(true);
  });

  it("counts ABSENCE from reason when uplift is new tonight", () => {
    const leg: PickLeg = {
      id: "ben-reb-6",
      gameId: "g6",
      team: "NOP",
      opponent: "X",
      playerId: "ben",
      playerName: "Beneficiary",
      headshotUrl: "",
      market: "reb",
      line: 6,
      probability: 0.55,
      fairPrice: 1.9,
      takeAt: 1.95,
      tags: [],
      reasons: [{ type: "injury", text: "Star out → +3.0 reb" }],
    };
    const ctx = buildAngleFirstContext({ picks: [leg] });
    expect(buildLegAngles({ leg, ctx }).some((a) => a.kind === "ABSENCE")).toBe(true);
  });
});