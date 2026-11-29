import { describe, expect, it } from "vitest";
import { summarizeResultsByTier } from "../lib/results-tier";

describe("results by tier", () => {
  it("aggregates frozen leg and card tiers only", () => {
    const rows = summarizeResultsByTier({
      officialBets: [
        {
          slateDate: "2026-11-29",
          betType: "mainPlay",
          label: "Main Play",
          legIds: [],
          result: "won",
          profitUnits: 0.5,
          stakeUnits: 1,
          cardTier: "gold",
        },
      ],
      valueSingles: [
        {
          id: "a",
          slateDate: "2026-11-29",
          playerName: "P",
          market: "pts",
          line: 10,
          result: "won",
          price: 1.9,
          bookie: "Neds",
          fairPrice: 1.5,
          edgeVsFair: 0.2,
          probability: 0.6,
          legTier: "radiant",
        },
      ],
      gamesSgms: [],
    });
    const radiant = rows.find((r) => r.tier === "radiant");
    const bronze = rows.find((r) => r.tier === "bronze");
    expect(bronze?.label).toBe("Bronze");
    expect(radiant?.singles.won).toBe(1);
    expect(bronze?.bets.won).toBe(1);
  });
});