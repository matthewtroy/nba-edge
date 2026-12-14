import { describe, expect, it } from "vitest";
import type { PickLeg } from "../lib/types";
import { displayTagsForBookie } from "../lib/value-at-bookie";
import { CHECK_PRICE_TAG, applyCheckPriceFlags } from "../lib/price-sanity";

describe("Check price tag", () => {
  it("flags when bookie price exceeds 1.6× median of other bookies", () => {
    const leg: PickLeg = {
      id: "1",
      gameId: "g",
      team: "T",
      opponent: "O",
      playerId: "p",
      playerName: "Star",
      headshotUrl: "",
      market: "pts",
      line: 25,
      probability: 0.5,
      fairPrice: 2,
      takeAt: 2.2,
      bookiePrices: { Sportsbet: 4.0, TAB: 2.0, PointsBet: 2.1, Betr: 1.95 },
      tags: [],
      reasons: [],
    };
    applyCheckPriceFlags([leg]);
    expect(leg.tags).toContain(CHECK_PRICE_TAG);
    const tags = displayTagsForBookie(leg, "Sportsbet");
    expect(tags).toContain(CHECK_PRICE_TAG);
  });
});
