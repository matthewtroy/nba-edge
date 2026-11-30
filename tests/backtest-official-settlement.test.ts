import { describe, expect, it } from "vitest";
import type { HistoryLeg, MultiBet, PickLeg } from "../lib/types";
import { officialCardSettlementForSlate } from "../lib/backtest-official-settlement";

function pick(id: string): PickLeg {
  return {
    id,
    gameId: "g1",
    team: "A",
    opponent: "B",
    playerId: id,
    playerName: id,
    headshotUrl: "",
    market: "pts",
    line: 20,
    probability: 0.6,
    fairPrice: 1.5,
    takeAt: 1.6,
    tags: [],
    reasons: [],
    bestPrice: 1.8,
    bestBookie: "TAB",
  };
}

describe("official card backtest settlement", () => {
  it("counts unsettled separately from 0u settled", () => {
    const multis: MultiBet[] = [
      {
        type: "mainPlay",
        label: "Main",
        legs: ["a", "b"],
        combinedProbability: 0.2,
        combinedFairPrice: 5,
        combinedTakeAt: 5.5,
        summary: "test",
        stakeUnits: 1,
        bestBookieTotal: 5,
      },
    ];
    const settlement = officialCardSettlementForSlate({
      date: "2026-11-16",
      multis,
      picks: [pick("a"), pick("b")],
      historyLegs: [],
    });
    expect(settlement.built).toBe(1);
    expect(settlement.unsettled).toBe(1);
    expect(settlement.settledBetCount).toBe(0);
    expect(settlement.units).toBe(0);
    expect(settlement.bets[0]?.status).toBe("unsettled");
    expect(settlement.bets[0]?.reason).toMatch(/no settled history/);
  });

  it("settles won multi from history legs", () => {
    const history: HistoryLeg[] = [
      {
        id: "a",
        date: "2026-11-16",
        playerId: "a",
        market: "pts",
        line: 20,
        result: "hit",
        probability: 0.6,
      },
      {
        id: "b",
        date: "2026-11-16",
        playerId: "b",
        market: "pts",
        line: 20,
        result: "hit",
        probability: 0.6,
      },
    ];
    const multis: MultiBet[] = [
      {
        type: "mainPlay",
        label: "Main",
        legs: ["a", "b"],
        combinedProbability: 0.2,
        combinedFairPrice: 5,
        combinedTakeAt: 5.5,
        summary: "test",
        stakeUnits: 1,
        bestBookieTotal: 5,
      },
    ];
    const settlement = officialCardSettlementForSlate({
      date: "2026-11-16",
      multis,
      picks: [pick("a"), pick("b")],
      historyLegs: history,
    });
    expect(settlement.unsettled).toBe(0);
    expect(settlement.settledBetCount).toBe(1);
    expect(settlement.bets[0]?.status).toBe("won");
    expect(settlement.units).toBe(4);
  });
});