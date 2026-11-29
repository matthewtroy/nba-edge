import { describe, expect, it } from "vitest";
import type { HistoryLeg, PickLeg } from "../lib/types";
import { matchHistoryToPick, settledAngleRows } from "../lib/angle-history-mapper";

const pick: PickLeg = {
  id: "99-pts-20",
  gameId: "401",
  team: "A",
  opponent: "B",
  playerId: "99",
  playerName: "Test",
  headshotUrl: "",
  market: "pts",
  line: 20,
  probability: 0.4,
  fairPrice: 2.5,
  takeAt: 2.55,
  tags: [],
  reasons: [{ type: "injury", text: "Star out → +3.0 pts" }],
};

describe("angle history mapper", () => {
  it("matches history leg by id", () => {
    const h: HistoryLeg = {
      id: "99-pts-20",
      date: "2026-11-26",
      probability: 0.4,
      result: "hit",
    };
    expect(matchHistoryToPick(h, [pick])?.id).toBe("99-pts-20");
  });

  it("classifies settled row when pick matches", () => {
    const h: HistoryLeg = {
      id: "99-pts-20",
      date: "2026-11-26",
      probability: 0.4,
      result: "miss",
    };
    const rows = settledAngleRows({
      date: "2026-11-26",
      historyLegs: [h],
      picks: [pick],
    });
    expect(rows[0]?.matchedPick).toBe(true);
    expect(rows[0]?.classification.angles.length).toBeGreaterThan(0);
  });
});