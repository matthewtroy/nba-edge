import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import type { ResultsJson } from "../lib/results-types";
import { buildLiveRecordRecheck } from "../lib/live-record-recheck";
import { bestExactLineAuPriceExBet365 } from "../lib/best-line-bookie";
import type { PickLeg } from "../lib/types";

describe("live record exact-line recheck", () => {
  it("recomputes value single profit when recorded price used wrong rung", () => {
    const leg: PickLeg = {
      id: "x-pts-15",
      gameId: "g1",
      team: "A",
      opponent: "B",
      playerId: "x",
      playerName: "Test",
      headshotUrl: "",
      market: "pts",
      line: 15,
      probability: 0.5,
      fairPrice: 2,
      takeAt: 2.16,
      bestPrice: 3.9,
      bestBookie: "Sportsbet",
      bookiePrices: { Sportsbet: 1.67, TAB: 1.65 },
      tags: [],
      reasons: [],
    };
    const exact = bestExactLineAuPriceExBet365(leg)!.price;
    expect(exact).toBe(1.67);
    const dataRoot = path.join(import.meta.dirname, "..", "tests/fixtures/live-record-recheck");
    fs.mkdirSync(path.join(dataRoot, "2026-12-01"), { recursive: true });
    fs.writeFileSync(path.join(dataRoot, "2026-12-01", "picks.json"), JSON.stringify([leg]));
    fs.writeFileSync(
      path.join(dataRoot, "2026-12-01", "official-card.json"),
      JSON.stringify({ slateDate: "2026-12-01", multis: [], legSnapshots: {} })
    );
    const results: ResultsJson = {
      updatedAt: "2026-12-02T00:00:00.000Z",
      official: {
        record: { won: 0, lost: 0, void: 0, staked: 0, profit: 0, roi: null, bets: 0 },
        byBetType: {},
        last14d: [],
        bets: [],
        legs: [],
      },
      valueLegs: {
        record: { won: 1, lost: 0, void: 0, staked: 1, profit: 2.9, roi: 2.9, legs: 1, hitRate: 1, avgPrice: 3.9, beatMarket: null },
        byMarket: {},
        byEdgeBand: {},
        legs: [
          {
            id: leg.id,
            slateDate: "2026-12-01",
            playerName: leg.playerName,
            market: "pts",
            line: 15,
            result: "won",
            price: 3.9,
            bookie: "Sportsbet",
            fairPrice: 2,
            edgeVsFair: 0.95,
            probability: 0.5,
          },
        ],
      },
      model: { calibration: [], brierLive: null, brierShadow: null, tagHitRates: {} },
      gradedLegs: [],
    };
    const report = buildLiveRecordRecheck(dataRoot, results);
    expect(report.recorded.valueSinglesTotal).toBeCloseTo(2.9, 2);
    expect(report.exactLine.valueSinglesTotal).toBeCloseTo(0.67, 2);
    expect(report.profitDiffTotal).toBeLessThan(-2);
    expect(report.topPriceDiffs[0]?.priceDiff).toBeCloseTo(1.67 - 3.9, 2);
  });
});