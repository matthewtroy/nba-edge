import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import {
  applyCheckPriceFlags,
  bookiePriceSources,
  CHECK_PRICE_TAG,
  dropStaleBookiePrices,
  isLoneBookieBeyondSecondHighestRung,
  medianOtherBookiePrice,
  priceExceedsMedianOthers,
} from "../lib/price-sanity";
import { qualifiesCardBuilderLeg } from "../lib/builder-leg-eligibility";
import { R1_RATE_TAG } from "../lib/r1-rate";

function leg(partial: Partial<PickLeg> & Pick<PickLeg, "id" | "line">): PickLeg {
  return {
    gameId: "g1",
    team: "T",
    opponent: "O",
    playerId: "p1",
    playerName: "Star",
    headshotUrl: "",
    market: "pts",
    probability: 0.5,
    fairPrice: 2,
    takeAt: 2.2,
    tags: [],
    reasons: [],
    ...partial,
  };
}

describe("price sanity", () => {
  it("collapses identical Ladbrokes+Neds into one median source", () => {
    const sources = bookiePriceSources({
      Ladbrokes: 1.9,
      Neds: 1.9,
      Sportsbet: 2.0,
      TAB: 1.85,
    });
    expect(sources.some((s) => s.source === "Ladbrokes/Neds")).toBe(true);
    expect(sources.filter((s) => s.source === "Ladbrokes" || s.source === "Neds")).toHaveLength(0);
    const mid = medianOtherBookiePrice(
      { Ladbrokes: 1.9, Neds: 1.9, Sportsbet: 2.0, TAB: 1.85 },
      "Sportsbet"
    );
    // others: Lad/Neds 1.9, TAB 1.85 → median 1.875
    expect(mid).toBeCloseTo(1.875, 5);
  });

  it("flags price > 1.6× median of other bookies", () => {
    const prices = { Sportsbet: 4.0, TAB: 2.0, PointsBet: 2.1, Betr: 1.9 };
    expect(priceExceedsMedianOthers(prices, "Sportsbet", 4.0)).toBe(true);
    expect(priceExceedsMedianOthers(prices, "TAB", 2.0)).toBe(false);
  });

  it("flags lone bookie beyond 2nd-highest rung others offer", () => {
    const catalog = [
      leg({ id: "a", line: 20, bookiePrices: { Sportsbet: 1.8, TAB: 1.75 } }),
      leg({ id: "b", line: 25, bookiePrices: { Sportsbet: 2.2, TAB: 2.1 } }),
      leg({ id: "c", line: 30, bookiePrices: { Sportsbet: 3.5 } }),
    ];
    expect(isLoneBookieBeyondSecondHighestRung(catalog[2]!, catalog)).toBe(true);
    expect(isLoneBookieBeyondSecondHighestRung(catalog[1]!, catalog)).toBe(false);
  });

  it("applyCheckPriceFlags stamps tag and card builders reject it", () => {
    const picks = [
      leg({
        id: "outlier",
        line: 25,
        bookiePrices: { Sportsbet: 5.0, TAB: 2.0, PointsBet: 2.1 },
        tags: [R1_RATE_TAG],
        bestPrice: 5.0,
        bestBookie: "Sportsbet",
      }),
      leg({
        id: "ok",
        line: 20,
        bookiePrices: { Sportsbet: 1.9, TAB: 1.85, PointsBet: 1.88 },
        tags: [R1_RATE_TAG],
        bestPrice: 1.9,
        bestBookie: "Sportsbet",
      }),
    ];
    expect(applyCheckPriceFlags(picks)).toBeGreaterThanOrEqual(1);
    expect(picks[0]!.tags).toContain(CHECK_PRICE_TAG);
    expect(qualifiesCardBuilderLeg(picks[0]!, "Sportsbet")).toBe(false);
  });

  it("dropStaleBookiePrices removes refreshed bookie missing from latest", () => {
    const prior = new Map([
      ["star|pts|25", { Sportsbet: 3.0, TAB: 2.0 }],
      ["star|pts|30", { Sportsbet: 5.0 }],
    ]);
    const latest = new Map([["star|pts|25", { TAB: 2.05 }]]);
    const merged = new Map(prior);
    merged.set("star|pts|25", { TAB: 2.05 });
    const out = dropStaleBookiePrices(merged, latest, new Set(["Sportsbet", "TAB"]));
    expect(out.get("star|pts|25")).toEqual({ TAB: 2.05 });
    expect(out.has("star|pts|30")).toBe(false);
  });
});
