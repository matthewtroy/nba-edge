import { describe, expect, it } from "vitest";
import type { HistoryLeg, PickLeg } from "../lib/types";
import {
  evidenceBucketForClassification,
  settledAngleRows,
  summarizeEvidenceTable,
} from "../lib/angle-history-mapper";

describe("evidence table", () => {
  it("buckets ABSENCE vs price-only from fixtures", () => {
    const pick: PickLeg = {
      id: "p1",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p1",
      playerName: "Ben",
      headshotUrl: "",
      market: "reb",
      line: 6,
      probability: 0.52,
      fairPrice: 2,
      takeAt: 2.05,
      bestPrice: 2.1,
      tags: [],
      reasons: [{ type: "injury", text: "Star out → +3.0 reb" }],
    };
    const history: HistoryLeg = {
      id: "p1",
      date: "2026-11-26",
      probability: 0.52,
      result: "hit",
    };
    const rows = settledAngleRows({
      date: "2026-11-26",
      historyLegs: [history],
      picks: [pick],
    });
    expect(rows[0]?.matchedPick).toBe(true);
    const bucket = evidenceBucketForClassification(rows[0]!.classification);
    expect(["ABSENCE", "PRICE_ONLY"]).toContain(bucket);
    const table = summarizeEvidenceTable(rows);
    expect(table.combined.PRICE_ONLY.legs + table.combined.ABSENCE.legs).toBe(1);
  });
});