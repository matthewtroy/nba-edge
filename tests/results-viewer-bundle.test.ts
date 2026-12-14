import { describe, expect, it } from "vitest";
import type { ResultsSlice } from "../lib/results-types";
import { buildResultsViewerFiles, mergeResultsViewerFiles } from "../lib/results-viewer-bundle";

describe("results viewer bundle", () => {
  it("splits and merges graded legs and picksTab legs", () => {
    const slice: ResultsSlice = {
      updatedAt: "2026-01-01T00:00:00Z",
      official: {
        record: {
          won: 1,
          lost: 0,
          void: 0,
          staked: 1,
          profit: 0.5,
          roi: 0.5,
          bets: 1,
        },
        byBetType: {},
        last14d: [],
        bets: [
          {
            slateDate: "2026-01-01",
            bookie: "Sportsbet",
            publishedCombinedPrice: 2,
            stakeUnits: 1,
            result: "won",
            profitUnits: 0.5,
            legIds: ["a"],
            legLabels: ["x"],
            recordSystem: "main",
          },
        ],
        legs: [],
      },
      valueLegs: {
        record: {
          won: 0,
          lost: 0,
          void: 0,
          staked: 0,
          profit: 0,
          roi: null,
          legs: 0,
          hitRate: null,
          avgPrice: null,
          beatMarket: null,
        },
        byMarket: {},
        byEdgeBand: {},
        byAngle: {},
        byPriceBand: {},
        legs: [],
      },
      model: {
        calibration: [],
        brierLive: null,
        brierShadow: null,
        tagHitRates: {},
      },
      gradedLegs: [{ id: "g1", slateDate: "2026-01-01", result: "won" } as ResultsSlice["gradedLegs"][0]],
      picksTab: {
        record: {
          won: 1,
          lost: 0,
          void: 0,
          staked: 1,
          profit: 1,
          roi: 1,
          legs: 1,
          hitRate: 1,
          avgPrice: 2,
          beatClosePct: null,
          avgLegClv: null,
        },
        byAngleKind: {},
        byMarket: {},
        byPriceBand: {},
        byRung: {},
        legs: [{ id: "L1", slateDate: "2026-01-01", result: "won", price: 2, playerName: "P", market: "pts", line: 10 } as never],
      },
    };
    const { summary, details } = buildResultsViewerFiles(slice);
    expect(summary.gradedLegs).toBeUndefined();
    expect(summary.picksTab?.legs).toBeUndefined();
    expect(details.gradedLegs).toHaveLength(1);
    expect(details.picksTabLegs).toHaveLength(1);
    const merged = mergeResultsViewerFiles(summary, details);
    expect(merged.gradedLegs).toHaveLength(1);
    expect(merged.picksTab?.legs).toHaveLength(1);
    expect(JSON.stringify(summary).length).toBeLessThan(JSON.stringify(slice).length);
  });
});