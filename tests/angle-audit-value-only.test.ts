import { describe, expect, it } from "vitest";
import type { HistoryLeg, PickLeg } from "../lib/types";
import { summarizeValueOnlyEvidence } from "../lib/angle-history-mapper";
import { settledAngleRows } from "../lib/angle-history-mapper";

describe("audit value-only view", () => {
  it("buckets only EV≥8% priced legs", () => {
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
      probability: 0.55,
      fairPrice: 2,
      takeAt: 2.05,
      bestPrice: 2.2,
      tags: [],
      reasons: [{ type: "injury", text: "Star out → +3.0 reb" }],
    };
    const lowEv: PickLeg = { ...pick, id: "p2", playerId: "p2", probability: 0.2, bestPrice: 1.5 };
    const history: HistoryLeg[] = [
      { id: "p1", date: "2026-11-26", probability: 0.55, result: "hit" },
      { id: "p2", date: "2026-11-26", probability: 0.2, result: "miss" },
    ];
    const rows = settledAngleRows({
      date: "2026-11-26",
      historyLegs: history,
      picks: [pick, lowEv],
    });
    const vo = summarizeValueOnlyEvidence([pick, lowEv], rows);
    const totalVo =
      vo.ABSENCE.legs + vo.ROLE.legs + vo.MATCHUP_ONLY.legs + vo.PRICE_ONLY.legs;
    expect(totalVo).toBe(1);
  });
});